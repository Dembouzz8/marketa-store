-- VP-C2: require reviewed line prices against locked trusted prices while
-- preserving legacy attempt recovery and the existing financial authority.
begin;
set transaction isolation level repeatable read;
set local lock_timeout = '10s';
set local statement_timeout = '120s';

do $preflight$
declare
  constructor_record record;
  constructor_definition text;
  role_name text;
begin
  if pg_catalog.current_setting('server_version_num')::integer < 170000 then
    raise exception 'VP-C2 preflight: PostgreSQL 17 or newer is required.';
  end if;

  if pg_catalog.to_regclass('public.products') is null
    or pg_catalog.to_regclass('public.product_variants') is null
    or pg_catalog.to_regclass('public.vendors') is null
    or pg_catalog.to_regclass('public.orders') is null
    or pg_catalog.to_regclass('public.order_items') is null
    or pg_catalog.to_regclass('public.checkout_attempts') is null
    or pg_catalog.to_regclass(
      'marketa_private.trusted_order_item_insert_authorizations'
    ) is null
    or pg_catalog.to_regprocedure(
      'public.validate_order_item_variant_options_snapshot(jsonb)'
    ) is null
    or pg_catalog.to_regprocedure(
      'public.guard_foundation_order_item_variant()'
    ) is null
    or pg_catalog.to_regprocedure(
      'public.update_vendor_product_variant_price(uuid,numeric,numeric)'
    ) is null
  then
    raise exception 'VP-C2 preflight: required trusted checkout or VP-B1 dependency is missing.';
  end if;

  if exists (
    select 1
    from (
      values
        ('public.products'::text, 'price'::text, 'numeric(12,2)'::text, true),
        ('public.products', 'is_active', 'boolean', false),
        ('public.vendors', 'is_active', 'boolean', true),
        ('public.product_variants', 'is_active', 'boolean', true),
        ('public.product_variants', 'price_override', 'numeric', false),
        ('public.order_items', 'unit_price', 'numeric(12,2)', null),
        ('public.order_items', 'subtotal', 'numeric(12,2)', null),
        ('public.order_items', 'unit_amount_kobo', 'bigint', null),
        ('public.order_items', 'gross_amount_kobo', 'bigint', null),
        ('public.order_items', 'platform_fee_bps', 'integer', null),
        ('public.order_items', 'platform_fee_amount_kobo', 'bigint', null),
        ('public.order_items', 'vendor_net_amount_kobo', 'bigint', null),
        ('public.orders', 'total_amount', 'numeric(12,2)', null),
        ('public.orders', 'total_amount_kobo', 'bigint', null)
    ) as required(relation_name, column_name, type_name, required_not_null)
    left join pg_catalog.pg_attribute as attribute
      on attribute.attrelid = required.relation_name::pg_catalog.regclass
     and attribute.attname = required.column_name
     and attribute.attnum > 0
     and not attribute.attisdropped
    where attribute.attname is null
      or pg_catalog.format_type(attribute.atttypid, attribute.atttypmod)
        is distinct from required.type_name
      or (
        required.required_not_null is not null
        and attribute.attnotnull is distinct from required.required_not_null
      )
  ) then
    raise exception 'VP-C2 preflight: monetary or publication column contract changed.';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_attribute as attribute
    where attribute.attrelid = 'public.product_variants'::pg_catalog.regclass
      and attribute.attname = 'price_override'
      and attribute.atttypmod = -1
      and not attribute.atthasdef
  ) or not exists (
    select 1
    from pg_catalog.pg_constraint as constraint_record
    where constraint_record.conrelid =
      'public.product_variants'::pg_catalog.regclass
      and constraint_record.conname =
        'product_variants_price_override_valid_check'
      and constraint_record.contype = 'c'
      and constraint_record.convalidated
      and pg_catalog.strpos(
        pg_catalog.pg_get_constraintdef(constraint_record.oid, true),
        'price_override IS NULL'
      ) > 0
      and pg_catalog.strpos(
        pg_catalog.pg_get_constraintdef(constraint_record.oid, true),
        '9999999999.99'
      ) > 0
      and pg_catalog.strpos(
        pg_catalog.pg_get_constraintdef(constraint_record.oid, true),
        'trunc('
      ) > 0
  ) then
    raise exception 'VP-C2 preflight: validated VP-B1 price override is missing.';
  end if;

  select procedure.oid, procedure.proacl, procedure.prosecdef,
    procedure.provolatile, procedure.proconfig, procedure.prosrc,
    pg_catalog.pg_get_userbyid(procedure.proowner) as owner_name,
    pg_catalog.pg_get_function_result(procedure.oid) as result_contract
  into constructor_record
  from pg_catalog.pg_proc as procedure
  where procedure.oid = pg_catalog.to_regprocedure(
    'public.construct_trusted_checkout_order(uuid,uuid,text,text,text,jsonb,text,timestamp with time zone,jsonb)'
  );

  if not found then
    raise exception 'VP-C2 preflight: trusted constructor is missing.';
  end if;

  if constructor_record.owner_name is distinct from 'postgres'
    or constructor_record.prosecdef is distinct from true
    or constructor_record.provolatile is distinct from 'v'
    or constructor_record.proconfig is distinct from
      array['search_path=""']::text[]
    or constructor_record.result_contract is distinct from
      'TABLE(construction_outcome text, constructed_order_id uuid, constructed_total_amount_kobo bigint, constructed_item_count integer)'
    or constructor_record.proacl is null
  then
    raise exception 'VP-C2 preflight: trusted constructor signature or security changed.';
  end if;

  if not pg_catalog.has_function_privilege(
    'service_role', constructor_record.oid, 'EXECUTE'
  ) then
    raise exception 'VP-C2 preflight: trusted constructor service grant is missing.';
  end if;

  foreach role_name in array array[
    'public', 'anon', 'authenticated', 'service_role'
  ]::text[] loop
    if role_name <> 'service_role' and pg_catalog.has_function_privilege(
      role_name, constructor_record.oid, 'EXECUTE'
    ) then
      raise exception 'VP-C2 preflight: trusted constructor client grant widened.';
    end if;
    if pg_catalog.has_function_privilege(
      role_name,
      'public.update_vendor_product_variant_price(uuid,numeric,numeric)',
      'EXECUTE'
    ) or pg_catalog.has_column_privilege(
      role_name, 'public.product_variants', 'price_override', 'UPDATE'
    ) or pg_catalog.has_column_privilege(
      role_name, 'public.product_variants', 'price_override', 'INSERT'
    ) then
      raise exception 'VP-C2 preflight: VP-B1 price writing is not dormant.';
    end if;
  end loop;

  if not exists (
    select 1
    from pg_catalog.pg_trigger as trigger_record
    where trigger_record.tgrelid = 'public.order_items'::pg_catalog.regclass
      and trigger_record.tgname = 'order_items_foundation_variant_guard'
      and trigger_record.tgenabled = 'O'
      and not trigger_record.tgisinternal
      and trigger_record.tgfoid = pg_catalog.to_regprocedure(
        'public.guard_foundation_order_item_variant()'
      )
  ) or not exists (
    select 1
    from pg_catalog.pg_constraint as constraint_record
    where constraint_record.conrelid = 'public.orders'::pg_catalog.regclass
      and constraint_record.conname = 'orders_financial_snapshot_bundle_check'
      and constraint_record.convalidated
  ) or not exists (
    select 1
    from pg_catalog.pg_constraint as constraint_record
    where constraint_record.conrelid = 'public.order_items'::pg_catalog.regclass
      and constraint_record.conname =
        'order_items_financial_snapshot_bundle_check'
      and constraint_record.convalidated
  ) then
    raise exception 'VP-C2 preflight: protected insertion or financial guards changed.';
  end if;

  select pg_catalog.pg_get_functiondef(constructor_record.oid)
  into constructor_definition;
  if pg_catalog.md5(pg_catalog.replace(constructor_record.prosrc, E'\r\n', E'\n'))
      is distinct from 'd6bff54a67645fd28aa3d71c8917b761'
    or pg_catalog.strpos(constructor_definition,
      'unit_amount_kobo := (effective_unit_price * 100)::bigint') = 0
    or pg_catalog.strpos(constructor_definition,
      '''unit_price'', effective_unit_price::text') = 0
  then
    raise exception 'VP-C2 preflight: trusted constructor definition differs from the reviewed production contract.';
  end if;

  if exists (
    select 1 from pg_catalog.pg_attribute as attribute
    where attribute.attrelid = 'public.checkout_attempts'::pg_catalog.regclass
      and attribute.attname = 'reviewed_price_contract_version'
      and attribute.attnum > 0 and not attribute.attisdropped
  ) then
    raise exception 'VP-C2 preflight: attempt contract version already exists.';
  end if;

  if pg_catalog.to_regprocedure(
    'marketa_private.guard_checkout_attempt_reviewed_version()'
  ) is not null or exists (
    select 1
    from pg_catalog.pg_trigger as trigger_record
    where trigger_record.tgrelid =
      'public.checkout_attempts'::pg_catalog.regclass
      and trigger_record.tgname =
        'checkout_attempts_reviewed_version_immutable'
  ) then
    raise exception 'VP-C2 preflight: reviewed-version guard name is occupied.';
  end if;

  if not pg_catalog.has_table_privilege(
    'service_role', 'public.checkout_attempts', 'SELECT'
  ) or not pg_catalog.has_table_privilege(
    'service_role', 'public.checkout_attempts', 'INSERT'
  ) or not pg_catalog.has_table_privilege(
    'service_role', 'public.checkout_attempts', 'UPDATE'
  ) or pg_catalog.has_table_privilege(
    'anon', 'public.checkout_attempts', 'SELECT, INSERT, UPDATE'
  ) or pg_catalog.has_table_privilege(
    'authenticated', 'public.checkout_attempts', 'SELECT, INSERT, UPDATE'
  ) or exists (
    select 1
    from pg_catalog.pg_class as relation
    cross join lateral pg_catalog.aclexplode(
      coalesce(
        relation.relacl,
        pg_catalog.acldefault('r', relation.relowner)
      )
    ) as privilege_record
    where relation.oid = 'public.checkout_attempts'::pg_catalog.regclass
      and privilege_record.grantee = 0
  ) then
    raise exception 'VP-C2 preflight: private checkout-attempt permissions changed.';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_constraint as constraint_record
    where constraint_record.conrelid =
      'public.checkout_attempts'::pg_catalog.regclass
      and constraint_record.conname =
        'checkout_attempts_request_fingerprint_check'
      and constraint_record.contype = 'c'
      and constraint_record.convalidated
      and pg_catalog.strpos(
        pg_catalog.pg_get_constraintdef(constraint_record.oid, true),
        '[0-9a-f]{64}'
      ) > 0
  ) or not exists (
    select 1 from pg_catalog.pg_class as relation
    where relation.oid = 'public.checkout_attempts'::pg_catalog.regclass
      and relation.relrowsecurity
  ) then
    raise exception 'VP-C2 preflight: checkout-attempt fingerprint or RLS changed.';
  end if;

  perform pg_catalog.set_config(
    'marketa.vp_c2.constructor_oid', constructor_record.oid::text, true
  );
  perform pg_catalog.set_config(
    'marketa.vp_c2.constructor_acl', constructor_record.proacl::text, true
  );
end
$preflight$;

alter table public.checkout_attempts
  add column reviewed_price_contract_version smallint,
  add constraint checkout_attempts_reviewed_price_contract_version_check
    check (reviewed_price_contract_version = 1);

comment on column public.checkout_attempts.reviewed_price_contract_version is
  'NULL denotes legacy identity-only checkout; 1 denotes reviewed-price construction.';

create function marketa_private.guard_checkout_attempt_reviewed_version()
returns trigger
language plpgsql
volatile
security invoker
set search_path = ''
as $guard$
begin
  if new.reviewed_price_contract_version is distinct from
    old.reviewed_price_contract_version
  then
    raise exception using
      errcode = '23514',
      message = 'Checkout attempt reviewed-price contract version is immutable.';
  end if;

  return new;
end
$guard$;

alter function marketa_private.guard_checkout_attempt_reviewed_version()
  owner to postgres;

revoke all privileges on function
  marketa_private.guard_checkout_attempt_reviewed_version()
  from public, anon, authenticated, service_role;

create trigger checkout_attempts_reviewed_version_immutable
before update on public.checkout_attempts
for each row
execute function marketa_private.guard_checkout_attempt_reviewed_version();

create or replace function public.construct_trusted_checkout_order(
  p_checkout_attempt_id uuid,
  p_customer_id uuid,
  p_customer_email text,
  p_customer_name text,
  p_customer_phone text,
  p_shipping_address jsonb,
  p_request_fingerprint text,
  p_expires_at timestamptz,
  p_items jsonb
)
returns table (
  construction_outcome text,
  constructed_order_id uuid,
  constructed_total_amount_kobo bigint,
  constructed_item_count integer
)
language plpgsql
volatile
security definer
set search_path = ''
as $function$
declare
  normalized_items jsonb;
  prepared_items jsonb := '[]'::jsonb;
  input_item_count integer;
  normalized_item_count integer;
  locked_product_count integer;
  locked_variant_count integer;
  expected_variant_count integer;
  item_record record;
  product_record record;
  variant_record record;
  existing_record record;
  new_order_id uuid;
  total_kobo numeric := 0;
  effective_unit_price numeric;
  unit_amount_kobo bigint;
  gross_amount_kobo bigint;
  fee_bps integer;
  fee_amount_kobo bigint;
  vendor_net_kobo bigint;
  size_snapshot text;
  colour_snapshot text;
  options_snapshot jsonb;
  options_array jsonb;
  persisted_signature text;
  computed_signature text;
  axis_count integer;
  assignment_count integer;
  authorization_count integer;
  pricing_aware boolean := false;
  raw_item jsonb;
  reviewed_numeric numeric;
begin
  if p_checkout_attempt_id is null
    or p_customer_id is null
    or p_customer_email is null
    or pg_catalog.char_length(pg_catalog.btrim(p_customer_email))
      not between 3 and 320
    or p_customer_name is null
    or pg_catalog.char_length(pg_catalog.btrim(p_customer_name))
      not between 1 and 120
    or p_customer_phone is null
    or pg_catalog.char_length(pg_catalog.btrim(p_customer_phone))
      not between 1 and 32
    or p_request_fingerprint is null
    or p_request_fingerprint !~ '^[0-9a-f]{64}$'
    or p_expires_at is null
    or p_expires_at <= pg_catalog.statement_timestamp()
    or pg_catalog.jsonb_typeof(p_shipping_address) is distinct from 'object'
    or not (p_shipping_address ?& array['address', 'city', 'state']::text[])
    or (p_shipping_address - array['address', 'city', 'state']::text[])
      is distinct from '{}'::jsonb
    or pg_catalog.jsonb_typeof(p_shipping_address -> 'address')
      is distinct from 'string'
    or pg_catalog.jsonb_typeof(p_shipping_address -> 'city')
      is distinct from 'string'
    or pg_catalog.jsonb_typeof(p_shipping_address -> 'state')
      is distinct from 'string'
    or pg_catalog.char_length(pg_catalog.btrim(p_shipping_address ->> 'address'))
      not between 5 and 300
    or pg_catalog.char_length(pg_catalog.btrim(p_shipping_address ->> 'city'))
      not between 2 and 100
    or pg_catalog.char_length(pg_catalog.btrim(p_shipping_address ->> 'state'))
      not between 2 and 100
    or pg_catalog.jsonb_typeof(p_items) is distinct from 'array'
  then
    raise exception using
      errcode = '22023',
      message = 'Trusted checkout input is invalid.';
  end if;

  if pg_catalog.jsonb_array_length(p_items) not between 1 and 50 then
    raise exception using
      errcode = '22023',
      message = 'Trusted checkout input is invalid.';
  end if;

  if exists (
    select 1
    from pg_catalog.jsonb_array_elements(p_items) as item(value)
    where pg_catalog.jsonb_typeof(item.value) is distinct from 'object'
  ) then
    raise exception using
      errcode = '22023',
      message = 'Trusted checkout items are invalid.';
  end if;

  if exists (
    select 1
    from pg_catalog.jsonb_array_elements(p_items) as item(value)
    where not (item.value ?& array['product_id', 'quantity']::text[])
      or (item.value - array[
        'product_id', 'product_variant_id', 'quantity',
        'reviewed_unit_amount_kobo'
      ]::text[]) is distinct from '{}'::jsonb
      or pg_catalog.jsonb_typeof(item.value -> 'product_id')
        is distinct from 'string'
      or (item.value ->> 'product_id') !~
        '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
      or pg_catalog.jsonb_typeof(item.value -> 'quantity')
        is distinct from 'number'
      or (item.value ->> 'quantity') !~ '^([1-9]|[1-9][0-9])$'
      or (
        item.value ? 'product_variant_id'
        and item.value -> 'product_variant_id' <> 'null'::jsonb
        and (
          pg_catalog.jsonb_typeof(item.value -> 'product_variant_id')
            is distinct from 'string'
          or (item.value ->> 'product_variant_id') !~
            '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
        )
      )
  ) then
    raise exception using
      errcode = '22023',
      message = 'Trusted checkout items are invalid.';
  end if;

  -- Shape checks above make subsequent identity and quantity casts bounded.
  -- JSONB numeric values are PostgreSQL numeric values; check range and
  -- integrality before any bigint conversion. 100.0 is accepted as 100.
  for raw_item in
    select item.value
    from pg_catalog.jsonb_array_elements(p_items) as item(value)
  loop
    if raw_item ? 'reviewed_unit_amount_kobo' then
      pricing_aware := true;
    end if;
  end loop;

  for raw_item in
    select item.value
    from pg_catalog.jsonb_array_elements(p_items) as item(value)
  loop
    if (raw_item ? 'reviewed_unit_amount_kobo') is distinct from pricing_aware
    then
      raise exception using
        errcode = '22023',
        message = 'Trusted checkout reviewed prices are invalid.';
    end if;

    if pricing_aware then
      if pg_catalog.jsonb_typeof(raw_item -> 'reviewed_unit_amount_kobo')
        is distinct from 'number'
      then
        raise exception using
          errcode = '22023',
          message = 'Trusted checkout reviewed prices are invalid.';
      end if;

      reviewed_numeric := (raw_item ->> 'reviewed_unit_amount_kobo')::numeric;
      if reviewed_numeric < 1
        or reviewed_numeric > 999999999999
        or reviewed_numeric is distinct from pg_catalog.trunc(reviewed_numeric)
      then
        raise exception using
          errcode = '22023',
          message = 'Trusted checkout reviewed prices are invalid.';
      end if;
    end if;
  end loop;

  if pricing_aware and exists (
    select 1
    from pg_catalog.jsonb_array_elements(p_items) as item(value)
    group by
      (item.value ->> 'product_id')::uuid,
      (item.value ->> 'product_variant_id')::uuid
    having pg_catalog.count(distinct
      (item.value ->> 'reviewed_unit_amount_kobo')::numeric
    ) > 1
  ) then
    raise exception using
      errcode = '22023',
      message = 'Duplicate checkout lines disagree on reviewed price.';
  end if;

  input_item_count := pg_catalog.jsonb_array_length(p_items);

  select pg_catalog.jsonb_agg(
    pg_catalog.jsonb_build_object(
      'product_id', requested.product_id::text,
      'product_variant_id', requested.product_variant_id::text,
      'quantity', requested.quantity
    ) || case when pricing_aware then
      pg_catalog.jsonb_build_object(
        'reviewed_unit_amount_kobo', requested.reviewed_unit_amount_kobo
      )
    else '{}'::jsonb end
    order by requested.product_id, requested.product_variant_id nulls first
  )
  into normalized_items
  from (
    select
      (item.value ->> 'product_id')::uuid as product_id,
      case
        when not (item.value ? 'product_variant_id')
          or item.value -> 'product_variant_id' = 'null'::jsonb
        then null
        else (item.value ->> 'product_variant_id')::uuid
      end as product_variant_id,
      pg_catalog.sum((item.value ->> 'quantity')::integer)::integer
        as quantity,
      case when pricing_aware then
        pg_catalog.min((item.value ->> 'reviewed_unit_amount_kobo')::numeric)::bigint
      else null end as reviewed_unit_amount_kobo
    from pg_catalog.jsonb_array_elements(p_items) as item(value)
    group by
      (item.value ->> 'product_id')::uuid,
      case
        when not (item.value ? 'product_variant_id')
          or item.value -> 'product_variant_id' = 'null'::jsonb
        then null
        else (item.value ->> 'product_variant_id')::uuid
      end
  ) as requested;

  if normalized_items is null or exists (
    select 1
    from pg_catalog.jsonb_array_elements(normalized_items) as item(value)
    where (item.value ->> 'quantity')::integer not between 1 and 99
  ) then
    raise exception using
      errcode = '22023',
      message = 'Combined checkout quantity is invalid.';
  end if;

  normalized_item_count := pg_catalog.jsonb_array_length(normalized_items);

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'marketa-checkout-attempt:' || p_checkout_attempt_id::text,
      0
    )
  );

  select
    customer_order.id,
    customer_order.customer_id,
    customer_order.customer_email,
    customer_order.customer_name,
    customer_order.customer_phone,
    customer_order.shipping_address,
    customer_order.status,
    customer_order.total_amount_kobo,
    customer_order.financial_contract_version,
    attempt.request_fingerprint,
    attempt.reviewed_price_contract_version,
    attempt.expires_at,
    (
      select pg_catalog.count(*)::integer
      from public.order_items as existing_item
      where existing_item.order_id = customer_order.id
    ) as item_count
  into existing_record
  from public.checkout_attempts as attempt
  join public.orders as customer_order
    on customer_order.id = attempt.order_id
   and customer_order.checkout_attempt_id = attempt.checkout_attempt_id
  where attempt.checkout_attempt_id = p_checkout_attempt_id;

  if found then
    if existing_record.customer_id is distinct from p_customer_id
      or existing_record.customer_email is distinct from
        pg_catalog.lower(pg_catalog.btrim(p_customer_email))
      or existing_record.customer_name is distinct from
        pg_catalog.btrim(p_customer_name)
      or existing_record.customer_phone is distinct from
        pg_catalog.btrim(p_customer_phone)
      or existing_record.shipping_address is distinct from p_shipping_address
      or existing_record.request_fingerprint is distinct from
        p_request_fingerprint
      or coalesce(existing_record.reviewed_price_contract_version, 0)
        is distinct from (case when pricing_aware then 1 else 0 end)
      or existing_record.status is distinct from 'pending'
      or existing_record.financial_contract_version is distinct from 2
      or existing_record.total_amount_kobo is null
      or existing_record.item_count is distinct from normalized_item_count
      or exists (
        select 1
        from (
          (
            select
              (item.value ->> 'product_id')::uuid as product_id,
              (item.value ->> 'product_variant_id')::uuid
                as product_variant_id,
              (item.value ->> 'quantity')::integer as quantity
            from pg_catalog.jsonb_array_elements(normalized_items)
              as item(value)
            except
            select
              existing_item.product_id,
              existing_item.product_variant_id,
              pg_catalog.sum(existing_item.quantity)::integer as quantity
            from public.order_items as existing_item
            where existing_item.order_id = existing_record.id
            group by
              existing_item.product_id,
              existing_item.product_variant_id
          )
          union all
          (
            select
              existing_item.product_id,
              existing_item.product_variant_id,
              pg_catalog.sum(existing_item.quantity)::integer as quantity
            from public.order_items as existing_item
            where existing_item.order_id = existing_record.id
            group by
              existing_item.product_id,
              existing_item.product_variant_id
            except
            select
              (item.value ->> 'product_id')::uuid as product_id,
              (item.value ->> 'product_variant_id')::uuid
                as product_variant_id,
              (item.value ->> 'quantity')::integer as quantity
            from pg_catalog.jsonb_array_elements(normalized_items)
              as item(value)
          )
        ) as item_difference
      )
      or (pricing_aware and exists (
        select 1
        from pg_catalog.jsonb_array_elements(normalized_items) as item(value)
        left join public.order_items as existing_item
          on existing_item.order_id = existing_record.id
         and existing_item.product_id = (item.value ->> 'product_id')::uuid
         and existing_item.product_variant_id is not distinct from
           (item.value ->> 'product_variant_id')::uuid
        where existing_item.order_id is null
          or existing_item.unit_amount_kobo is distinct from
            (item.value ->> 'reviewed_unit_amount_kobo')::bigint
      ))
      or (pricing_aware and exists (
        select 1
        from public.order_items as existing_item
        where existing_item.order_id = existing_record.id
          and (existing_item.gross_amount_kobo is null
            or existing_item.unit_amount_kobo is null
            or existing_item.gross_amount_kobo is distinct from
              existing_item.unit_amount_kobo::numeric
                * existing_item.quantity::numeric)
      ))
      or (pricing_aware and existing_record.total_amount_kobo is distinct from (
        select pg_catalog.sum(existing_item.gross_amount_kobo::numeric)
        from public.order_items as existing_item
        where existing_item.order_id = existing_record.id
      ))
    then
      raise exception using
        errcode = '23505',
        message = 'Checkout attempt conflicts with existing construction.';
    end if;

    if existing_record.expires_at is null
      or existing_record.expires_at <= pg_catalog.statement_timestamp()
    then
      raise exception using
        errcode = '23514',
        message = 'Checkout attempt has expired.';
    end if;

    return query select
      'already_constructed'::text,
      existing_record.id,
      existing_record.total_amount_kobo,
      existing_record.item_count;
    return;
  end if;

  if exists (
    select 1
    from public.orders as customer_order
    where customer_order.checkout_attempt_id = p_checkout_attempt_id
  ) then
    raise exception using
      errcode = '23514',
      message = 'Checkout attempt requires reconciliation.';
  end if;

  perform vendor.id
  from public.vendors as vendor
  join (
    select distinct product.vendor_id
    from pg_catalog.jsonb_array_elements(normalized_items) as item(value)
    join public.products as product
      on product.id = (item.value ->> 'product_id')::uuid
  ) as required_vendor
    on required_vendor.vendor_id = vendor.id
  order by vendor.id
  for share of vendor;

  if exists (
    select 1
    from pg_catalog.jsonb_array_elements(normalized_items) as item(value)
    join public.products as product
      on product.id = (item.value ->> 'product_id')::uuid
    left join public.vendors as vendor on vendor.id = product.vendor_id
    where vendor.id is null or vendor.is_active is distinct from true
  ) then
    raise exception using
      errcode = '23514',
      message = 'A checkout vendor is unavailable.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock_shared(
    pg_catalog.hashtextextended(requested.product_id::text, 0)
  )
  from (
    select distinct (item.value ->> 'product_id')::uuid as product_id
    from pg_catalog.jsonb_array_elements(normalized_items) as item(value)
    order by product_id
  ) as requested;

  perform product.id
  from public.products as product
  join (
    select distinct (item.value ->> 'product_id')::uuid as product_id
    from pg_catalog.jsonb_array_elements(normalized_items) as item(value)
  ) as requested on requested.product_id = product.id
  order by product.id
  for share of product;
  get diagnostics locked_product_count = row_count;

  if locked_product_count is distinct from (
    select pg_catalog.count(distinct (item.value ->> 'product_id'))::integer
    from pg_catalog.jsonb_array_elements(normalized_items) as item(value)
  ) then
    raise exception using
      errcode = '23514',
      message = 'A checkout product is unavailable.';
  end if;

  select pg_catalog.count(*)::integer
  into expected_variant_count
  from pg_catalog.jsonb_array_elements(normalized_items) as item(value)
  where item.value ->> 'product_variant_id' is not null;

  perform variant.id
  from public.product_variants as variant
  join (
    select distinct
      (item.value ->> 'product_variant_id')::uuid as variant_id,
      (item.value ->> 'product_id')::uuid as product_id
    from pg_catalog.jsonb_array_elements(normalized_items) as item(value)
    where item.value ->> 'product_variant_id' is not null
  ) as requested
    on requested.variant_id = variant.id
   and requested.product_id = variant.product_id
  order by variant.id
  for share of variant;
  get diagnostics locked_variant_count = row_count;

  if locked_variant_count is distinct from expected_variant_count then
    raise exception using
      errcode = '23514',
      message = 'A checkout variant is unavailable.';
  end if;

  for item_record in
    select
      (item.value ->> 'product_id')::uuid as product_id,
      (item.value ->> 'product_variant_id')::uuid as product_variant_id,
      (item.value ->> 'quantity')::integer as quantity,
      (item.value ->> 'reviewed_unit_amount_kobo')::bigint
        as reviewed_unit_amount_kobo
    from pg_catalog.jsonb_array_elements(normalized_items) as item(value)
    order by
      (item.value ->> 'product_id')::uuid,
      (item.value ->> 'product_variant_id')::uuid nulls first
  loop
    effective_unit_price := null;

    select
      product.id,
      product.vendor_id,
      product.price,
      product.stock,
      product.is_active,
      product.variant_mode,
      vendor.platform_fee_pct,
      vendor.is_active as vendor_is_active
    into product_record
    from public.products as product
    join public.vendors as vendor on vendor.id = product.vendor_id
    where product.id = item_record.product_id;

    if not found
      or product_record.is_active is distinct from true
      or product_record.vendor_is_active is distinct from true
      or product_record.price is null
      or product_record.price <= 0
      or product_record.price > 9999999999.99
      or product_record.price * 100
        is distinct from pg_catalog.trunc(product_record.price * 100)
      or product_record.platform_fee_pct is null
      or product_record.platform_fee_pct not between 0 and 100
      or product_record.platform_fee_pct * 100 is distinct from
        pg_catalog.trunc(product_record.platform_fee_pct * 100)
    then
      raise exception using
        errcode = '23514',
        message = 'A checkout product is unavailable.';
    end if;

    size_snapshot := null;
    colour_snapshot := null;
    options_snapshot := null;

    if item_record.product_variant_id is null then
      if product_record.variant_mode is distinct from 'none'
        or product_record.stock < item_record.quantity
      then
        raise exception using
          errcode = '23514',
          message = 'Ordinary checkout inventory is unavailable.';
      end if;
      effective_unit_price := product_record.price;
    else
      if product_record.variant_mode = 'none' then
        raise exception using
          errcode = '23514',
          message = 'Variant checkout requires a variant product.';
      end if;

      select variant.*
      into variant_record
      from public.product_variants as variant
      where variant.id = item_record.product_variant_id
        and variant.product_id = item_record.product_id
        and variant.vendor_id = product_record.vendor_id;

      if not found
        or variant_record.is_active is distinct from true
        or variant_record.stock < item_record.quantity
      then
        raise exception using
          errcode = '23514',
          message = 'Variant checkout inventory is unavailable.';
      end if;

      if product_record.variant_mode = 'size' then
        if variant_record.size_normalized is null
          or variant_record.colour_normalized is not null
        then
          raise exception using
            errcode = '23514',
            message = 'Legacy size variant identity is invalid.';
        end if;
        size_snapshot := pg_catalog.btrim(variant_record.size);
      elsif product_record.variant_mode = 'colour' then
        if variant_record.size_normalized is not null
          or variant_record.colour_normalized is null
        then
          raise exception using
            errcode = '23514',
            message = 'Legacy colour variant identity is invalid.';
        end if;
        colour_snapshot := pg_catalog.btrim(variant_record.colour);
      elsif product_record.variant_mode = 'size_colour' then
        if variant_record.size_normalized is null
          or variant_record.colour_normalized is null
        then
          raise exception using
            errcode = '23514',
            message = 'Legacy size-colour variant identity is invalid.';
        end if;
        size_snapshot := pg_catalog.btrim(variant_record.size);
        colour_snapshot := pg_catalog.btrim(variant_record.colour);
      elsif product_record.variant_mode = 'options' then
        select pg_catalog.count(*)::integer
        into axis_count
        from public.product_option_axes as axis
        where axis.product_id = item_record.product_id
          and axis.vendor_id = product_record.vendor_id;

        select
          pg_catalog.count(*)::integer,
          pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
              'axis_id', axis.id::text,
              'axis_position', axis.position,
              'axis_display_name', axis.display_name,
              'option_code', axis.option_code,
              'value_kind', definition.value_kind,
              'value_id', option_value.id::text,
              'value_display_label', option_value.display_label,
              'numeric_value', case
                when option_value.numeric_value is null then null
                else option_value.numeric_value::text
              end,
              'unit_code', axis.unit_code,
              'unit_name', unit.name,
              'unit_symbol', unit.symbol,
              'size_system_code', axis.size_system_code,
              'size_system_name', size_system.name
            ) order by axis.position
          ),
          pg_catalog.string_agg(
            assignment.axis_id::text || '=' || assignment.value_id::text,
            '|' order by assignment.axis_id
          )
        into assignment_count, options_array, computed_signature
        from public.product_variant_option_values as assignment
        join public.product_option_axes as axis
          on axis.id = assignment.axis_id
         and axis.product_id = assignment.product_id
         and axis.vendor_id = assignment.vendor_id
        join public.product_option_values as option_value
          on option_value.id = assignment.value_id
         and option_value.axis_id = assignment.axis_id
         and option_value.product_id = assignment.product_id
         and option_value.vendor_id = assignment.vendor_id
        join public.option_definitions as definition
          on definition.code = axis.option_code
        left join public.option_units as unit
          on unit.code = axis.unit_code
        left join public.option_size_systems as size_system
          on size_system.code = axis.size_system_code
        where assignment.variant_id = item_record.product_variant_id
          and assignment.product_id = item_record.product_id
          and assignment.vendor_id = product_record.vendor_id;

        select identity.combination_signature
        into persisted_signature
        from public.product_variant_combination_identities as identity
        where identity.variant_id = item_record.product_variant_id
          and identity.product_id = item_record.product_id;

        if axis_count not between 1 and 3
          or assignment_count is distinct from axis_count
          or persisted_signature is null
          or persisted_signature is distinct from computed_signature
          or options_array is null
        then
          raise exception using
            errcode = '23514',
            message = 'Generalized variant identity is incomplete.';
        end if;

        options_snapshot := pg_catalog.jsonb_build_object(
          'schema_version', 1,
          'variant_id', item_record.product_variant_id::text,
          'product_id', item_record.product_id::text,
          'vendor_id', product_record.vendor_id::text,
          'combination_signature', persisted_signature,
          'options', options_array
        );

        if public.validate_order_item_variant_options_snapshot(
          options_snapshot
        ) is distinct from true then
          raise exception using
            errcode = '23514',
            message = 'Generalized variant snapshot is invalid.';
        end if;
      else
        raise exception using
          errcode = '23514',
          message = 'Product variant mode is unsupported.';
      end if;
      effective_unit_price := coalesce(
        variant_record.price_override,
        product_record.price
      );
      if not pricing_aware and variant_record.price_override is not null then
        raise exception using
          errcode = '22023',
          message = 'Reviewed checkout price is required for this variant.';
      end if;
    end if;

    if effective_unit_price is null
      or effective_unit_price <= 0
      or effective_unit_price > 9999999999.99
      or effective_unit_price * 100 is distinct from
        pg_catalog.trunc(effective_unit_price * 100)
    then
      raise exception using
        errcode = '23514',
        message = 'A checkout price is unavailable.';
    end if;

    unit_amount_kobo := (effective_unit_price * 100)::bigint;
    if pricing_aware
      and item_record.reviewed_unit_amount_kobo is distinct from unit_amount_kobo
    then
      raise exception using
        errcode = 'PZ201',
        message = 'Reviewed checkout price is stale.';
    end if;
    gross_amount_kobo := unit_amount_kobo * item_record.quantity::bigint;
    fee_bps := (product_record.platform_fee_pct * 100)::integer;
    fee_amount_kobo := pg_catalog.round(
      gross_amount_kobo::numeric * fee_bps::numeric / 10000
    )::bigint;
    vendor_net_kobo := gross_amount_kobo - fee_amount_kobo;
    total_kobo := total_kobo + gross_amount_kobo;

    prepared_items := prepared_items || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'line_identity', item_record.product_id::text || ':' || coalesce(
          item_record.product_variant_id::text,
          'ordinary'
        ),
        'product_id', item_record.product_id::text,
        'vendor_id', product_record.vendor_id::text,
        'quantity', item_record.quantity,
        'unit_price', effective_unit_price::text,
        'subtotal', (gross_amount_kobo::numeric / 100)::text,
        'unit_amount_kobo', unit_amount_kobo,
        'gross_amount_kobo', gross_amount_kobo,
        'platform_fee_bps', fee_bps,
        'platform_fee_amount_kobo', fee_amount_kobo,
        'vendor_net_amount_kobo', vendor_net_kobo,
        'product_variant_id', item_record.product_variant_id::text,
        'variant_size_snapshot', size_snapshot,
        'variant_colour_snapshot', colour_snapshot,
        'variant_options_snapshot', options_snapshot
      )
    );
  end loop;

  if total_kobo <= 0 or total_kobo > 999999999999 then
    raise exception using
      errcode = '22003',
      message = 'Checkout total is outside the supported money range.';
  end if;

  insert into public.orders (
    checkout_attempt_id,
    customer_id,
    customer_name,
    customer_email,
    customer_phone,
    status,
    total_amount,
    total_amount_kobo,
    currency,
    financial_contract_version,
    idempotency_key,
    shipping_address
  ) values (
    p_checkout_attempt_id,
    p_customer_id,
    pg_catalog.btrim(p_customer_name),
    pg_catalog.lower(pg_catalog.btrim(p_customer_email)),
    pg_catalog.btrim(p_customer_phone),
    'pending',
    total_kobo / 100,
    total_kobo::bigint,
    'NGN',
    2,
    'CHECKOUT-' || p_checkout_attempt_id::text,
    p_shipping_address
  )
  returning id into new_order_id;

  insert into public.checkout_attempts (
    checkout_attempt_id,
    order_id,
    request_fingerprint,
    reviewed_price_contract_version,
    payment_reference,
    payment_authorization_url,
    expires_at
  ) values (
    p_checkout_attempt_id,
    new_order_id,
    p_request_fingerprint,
    case when pricing_aware then 1 else null end,
    null,
    null,
    p_expires_at
  );

  for item_record in
    select item.value
    from pg_catalog.jsonb_array_elements(prepared_items) as item(value)
    order by item.value ->> 'line_identity'
  loop
    if item_record.value ->> 'product_variant_id' is not null then
      insert into marketa_private.trusted_order_item_insert_authorizations (
      transaction_id,
      backend_pid,
      order_id,
      line_identity,
      product_id,
      vendor_id,
      quantity,
      unit_price,
      subtotal,
      unit_amount_kobo,
      gross_amount_kobo,
      platform_fee_bps,
      platform_fee_amount_kobo,
      vendor_net_amount_kobo,
      currency,
      financial_contract_version,
      product_variant_id,
      variant_size_snapshot,
      variant_colour_snapshot,
      variant_options_snapshot
      ) values (
        pg_catalog.txid_current(),
        pg_catalog.pg_backend_pid(),
        new_order_id,
        item_record.value ->> 'line_identity',
        (item_record.value ->> 'product_id')::uuid,
        (item_record.value ->> 'vendor_id')::uuid,
        (item_record.value ->> 'quantity')::integer,
        (item_record.value ->> 'unit_price')::numeric,
        (item_record.value ->> 'subtotal')::numeric,
        (item_record.value ->> 'unit_amount_kobo')::bigint,
        (item_record.value ->> 'gross_amount_kobo')::bigint,
        (item_record.value ->> 'platform_fee_bps')::integer,
        (item_record.value ->> 'platform_fee_amount_kobo')::bigint,
        (item_record.value ->> 'vendor_net_amount_kobo')::bigint,
        'NGN',
        2,
        (item_record.value ->> 'product_variant_id')::uuid,
        item_record.value ->> 'variant_size_snapshot',
        item_record.value ->> 'variant_colour_snapshot',
        case
          when item_record.value -> 'variant_options_snapshot' = 'null'::jsonb
          then null
          else item_record.value -> 'variant_options_snapshot'
        end
      );
    end if;

    insert into public.order_items (
      order_id,
      product_id,
      vendor_id,
      quantity,
      unit_price,
      subtotal,
      unit_amount_kobo,
      gross_amount_kobo,
      platform_fee_bps,
      platform_fee_amount_kobo,
      vendor_net_amount_kobo,
      currency,
      financial_contract_version,
      product_variant_id,
      variant_size_snapshot,
      variant_colour_snapshot,
      variant_options_snapshot
    ) values (
      new_order_id,
      (item_record.value ->> 'product_id')::uuid,
      (item_record.value ->> 'vendor_id')::uuid,
      (item_record.value ->> 'quantity')::integer,
      (item_record.value ->> 'unit_price')::numeric,
      (item_record.value ->> 'subtotal')::numeric,
      (item_record.value ->> 'unit_amount_kobo')::bigint,
      (item_record.value ->> 'gross_amount_kobo')::bigint,
      (item_record.value ->> 'platform_fee_bps')::integer,
      (item_record.value ->> 'platform_fee_amount_kobo')::bigint,
      (item_record.value ->> 'vendor_net_amount_kobo')::bigint,
      'NGN',
      2,
      (item_record.value ->> 'product_variant_id')::uuid,
      item_record.value ->> 'variant_size_snapshot',
      item_record.value ->> 'variant_colour_snapshot',
      case
        when item_record.value -> 'variant_options_snapshot' = 'null'::jsonb
        then null
        else item_record.value -> 'variant_options_snapshot'
      end
    );
  end loop;

  select pg_catalog.count(*)::integer
  into authorization_count
  from marketa_private.trusted_order_item_insert_authorizations
    as auth_row
  where auth_row.transaction_id = pg_catalog.txid_current()
    and auth_row.backend_pid = pg_catalog.pg_backend_pid()
    and auth_row.order_id = new_order_id;

  if authorization_count <> 0 then
    raise exception using
      errcode = '23514',
      message = 'Trusted order-item authorization was not fully consumed.';
  end if;

  return query select
    'constructed'::text,
    new_order_id,
    total_kobo::bigint,
    normalized_item_count;
end
$function$;

do $postcondition$
declare
  constructor_record record;
  constructor_definition text;
  guard_record record;
  role_name text;
begin
  select procedure.oid, procedure.proacl, procedure.prosecdef,
    procedure.provolatile, procedure.proconfig, procedure.prosrc,
    pg_catalog.pg_get_userbyid(procedure.proowner) as owner_name,
    pg_catalog.pg_get_function_result(procedure.oid) as result_contract
  into constructor_record
  from pg_catalog.pg_proc as procedure
  where procedure.oid = pg_catalog.to_regprocedure(
    'public.construct_trusted_checkout_order(uuid,uuid,text,text,text,jsonb,text,timestamp with time zone,jsonb)'
  );

  if not found then
    raise exception 'VP-C2 postcondition: trusted constructor is missing.';
  end if;

  if constructor_record.oid::text is distinct from
      pg_catalog.current_setting('marketa.vp_c2.constructor_oid', true)
    or constructor_record.proacl::text is distinct from
      pg_catalog.current_setting('marketa.vp_c2.constructor_acl', true)
    or constructor_record.owner_name is distinct from 'postgres'
    or constructor_record.prosecdef is distinct from true
    or constructor_record.provolatile is distinct from 'v'
    or constructor_record.proconfig is distinct from
      array['search_path=""']::text[]
    or constructor_record.result_contract is distinct from
      'TABLE(construction_outcome text, constructed_order_id uuid, constructed_total_amount_kobo bigint, constructed_item_count integer)'
    or not pg_catalog.has_function_privilege(
      'service_role', constructor_record.oid, 'EXECUTE'
    )
  then
    raise exception 'VP-C2 postcondition: constructor identity, contract, or authority changed.';
  end if;

  foreach role_name in array array[
    'public', 'anon', 'authenticated', 'service_role'
  ]::text[] loop
    if role_name <> 'service_role' and pg_catalog.has_function_privilege(
      role_name, constructor_record.oid, 'EXECUTE'
    ) then
      raise exception 'VP-C2 postcondition: client checkout execution widened.';
    end if;
    if pg_catalog.has_function_privilege(
      role_name,
      'public.update_vendor_product_variant_price(uuid,numeric,numeric)',
      'EXECUTE'
    ) or pg_catalog.has_column_privilege(
      role_name, 'public.product_variants', 'price_override', 'UPDATE'
    ) or pg_catalog.has_column_privilege(
      role_name, 'public.product_variants', 'price_override', 'INSERT'
    ) then
      raise exception 'VP-C2 postcondition: VP-B1 price writing is not dormant.';
    end if;
  end loop;

  select procedure.oid, procedure.prosecdef, procedure.provolatile,
    procedure.proconfig, procedure.prorettype, procedure.pronargs,
    pg_catalog.pg_get_userbyid(procedure.proowner) as owner_name,
    language.lanname as language_name
  into guard_record
  from pg_catalog.pg_proc as procedure
  join pg_catalog.pg_language as language
    on language.oid = procedure.prolang
  where procedure.oid = pg_catalog.to_regprocedure(
    'marketa_private.guard_checkout_attempt_reviewed_version()'
  );

  if not found then
    raise exception 'VP-C2 postcondition: reviewed-version guard function is missing.';
  end if;

  if guard_record.owner_name is distinct from 'postgres'
    or guard_record.prosecdef is distinct from false
    or guard_record.provolatile is distinct from 'v'
    or guard_record.proconfig is distinct from
      array['search_path=""']::text[]
    or guard_record.prorettype is distinct from
      'pg_catalog.trigger'::pg_catalog.regtype
    or guard_record.pronargs is distinct from 0
    or guard_record.language_name is distinct from 'plpgsql'
    or pg_catalog.strpos(
      pg_catalog.pg_get_functiondef(guard_record.oid),
      'new.reviewed_price_contract_version is distinct from'
    ) = 0
  then
    raise exception 'VP-C2 postcondition: reviewed-version guard function is incorrect.';
  end if;

  foreach role_name in array array[
    'public', 'anon', 'authenticated', 'service_role'
  ]::text[] loop
    if pg_catalog.has_function_privilege(
      role_name, guard_record.oid, 'EXECUTE'
    ) then
      raise exception 'VP-C2 postcondition: reviewed-version guard execution widened.';
    end if;
  end loop;

  if not exists (
    select 1
    from pg_catalog.pg_trigger as trigger_record
    where trigger_record.tgrelid =
      'public.checkout_attempts'::pg_catalog.regclass
      and trigger_record.tgname =
        'checkout_attempts_reviewed_version_immutable'
      and trigger_record.tgfoid = guard_record.oid
      and trigger_record.tgenabled = 'O'
      and not trigger_record.tgisinternal
      and trigger_record.tgtype = 19
      and pg_catalog.cardinality(trigger_record.tgattr) = 0
      and trigger_record.tgqual is null
  ) then
    raise exception 'VP-C2 postcondition: reviewed-version update trigger is incorrect.';
  end if;

  if pg_catalog.has_table_privilege(
    'anon', 'public.checkout_attempts', 'SELECT, INSERT, UPDATE'
  ) or pg_catalog.has_table_privilege(
    'authenticated', 'public.checkout_attempts', 'SELECT, INSERT, UPDATE'
  ) or exists (
    select 1
    from pg_catalog.pg_class as relation
    cross join lateral pg_catalog.aclexplode(
      coalesce(relation.relacl, pg_catalog.acldefault('r', relation.relowner))
    ) as privilege_record
    where relation.oid = 'public.checkout_attempts'::pg_catalog.regclass
      and privilege_record.grantee = 0
  ) then
    raise exception 'VP-C2 postcondition: private checkout-attempt access widened.';
  end if;

  select pg_catalog.pg_get_functiondef(constructor_record.oid)
  into constructor_definition;
  if pg_catalog.md5(pg_catalog.replace(constructor_record.prosrc, E'\r\n', E'\n'))
      is distinct from '485917ffd73f9c65c09a407b48d22887'
    or pg_catalog.strpos(constructor_definition,
      'effective_unit_price := null') = 0
    or pg_catalog.strpos(constructor_definition,
      'effective_unit_price := product_record.price') = 0
    or pg_catalog.strpos(constructor_definition,
      'variant_record.price_override') = 0
    or pg_catalog.strpos(constructor_definition,
      'unit_amount_kobo := (effective_unit_price * 100)::bigint') = 0
    or pg_catalog.strpos(constructor_definition,
      '''unit_price'', effective_unit_price::text') = 0
    or pg_catalog.strpos(constructor_definition,
      'unit_amount_kobo := (product_record.price * 100)::bigint') > 0
    or pg_catalog.strpos(constructor_definition,
      '''unit_price'', product_record.price::text') > 0
    or pg_catalog.strpos(constructor_definition,
      '''already_constructed''::text') = 0
    or pg_catalog.strpos(constructor_definition,
      'for share of product') = 0
    or pg_catalog.strpos(constructor_definition,
      'for share of variant') = 0
    or pg_catalog.strpos(constructor_definition,
      'total_kobo > 999999999999') = 0
    or pg_catalog.strpos(constructor_definition,
      'Reviewed checkout price is stale.') = 0
    or pg_catalog.strpos(constructor_definition,
      'existing_item.unit_amount_kobo is distinct from') = 0
    or pg_catalog.strpos(constructor_definition,
      'variant_record.price_override is not null') = 0
  then
    raise exception 'VP-C2 postcondition: effective pricing, replay, or lock contract is incomplete.';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_constraint as constraint_record
    where constraint_record.conrelid =
      'public.product_variants'::pg_catalog.regclass
      and constraint_record.conname =
        'product_variants_price_override_valid_check'
      and constraint_record.convalidated
  ) or not exists (
    select 1
    from pg_catalog.pg_constraint as constraint_record
    where constraint_record.conrelid = 'public.orders'::pg_catalog.regclass
      and constraint_record.conname = 'orders_financial_snapshot_bundle_check'
      and constraint_record.convalidated
  ) or not exists (
    select 1
    from pg_catalog.pg_constraint as constraint_record
    where constraint_record.conrelid = 'public.order_items'::pg_catalog.regclass
      and constraint_record.conname =
        'order_items_financial_snapshot_bundle_check'
      and constraint_record.convalidated
  ) or not exists (
    select 1
    from pg_catalog.pg_attribute as attribute
    where attribute.attrelid = 'public.checkout_attempts'::pg_catalog.regclass
      and attribute.attname = 'reviewed_price_contract_version'
      and attribute.attnum > 0
      and not attribute.attisdropped
      and not attribute.attnotnull
      and not attribute.atthasdef
      and pg_catalog.format_type(attribute.atttypid, attribute.atttypmod)
        = 'smallint'
  ) or not exists (
    select 1
    from pg_catalog.pg_constraint as constraint_record
    where constraint_record.conrelid =
      'public.checkout_attempts'::pg_catalog.regclass
      and constraint_record.conname =
        'checkout_attempts_reviewed_price_contract_version_check'
      and constraint_record.contype = 'c'
      and constraint_record.convalidated
  ) or not exists (
    select 1 from pg_catalog.pg_class as relation
    where relation.oid = 'public.checkout_attempts'::pg_catalog.regclass
      and relation.relrowsecurity
  ) or not exists (
    select 1
    from pg_catalog.pg_trigger as trigger_record
    where trigger_record.tgrelid = 'public.order_items'::pg_catalog.regclass
      and trigger_record.tgname = 'order_items_foundation_variant_guard'
      and trigger_record.tgenabled = 'O'
      and trigger_record.tgfoid = pg_catalog.to_regprocedure(
        'public.guard_foundation_order_item_variant()'
      )
  ) then
    raise exception 'VP-C2 postcondition: pricing or purchase guards changed.';
  end if;
end
$postcondition$;

commit;
