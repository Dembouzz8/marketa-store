-- VP-B1: dormant, per-combination selling-price authority.
-- Checkout still uses products.price; no application role can execute the new RPC.

begin;

set local lock_timeout = '10s';
set local statement_timeout = '120s';

do $preflight$
declare
  role_name text;
  stock_function_definition text;
  foundation_function_definition text;
begin
  if pg_catalog.current_setting('server_version_num')::integer < 170000 then
    raise exception 'VP-B1 preflight: PostgreSQL 17 or newer is required.';
  end if;

  if pg_catalog.to_regclass('public.products') is null
    or pg_catalog.to_regclass('public.product_variants') is null
    or pg_catalog.to_regclass('public.vendors') is null
    or pg_catalog.to_regclass('public.orders') is null
    or pg_catalog.to_regclass('public.order_items') is null
    or pg_catalog.to_regclass('public.product_option_axes') is null
    or pg_catalog.to_regclass('public.product_option_values') is null
    or pg_catalog.to_regclass('public.product_variant_option_values') is null
    or pg_catalog.to_regclass(
      'public.product_variant_combination_identities'
    ) is null
  then
    raise exception 'VP-B1 preflight: required product or vendor table is missing.';
  end if;

  if pg_catalog.to_regprocedure('auth.uid()') is null
    or pg_catalog.to_regprocedure(
      'public.enforce_product_variant_foundation()'
    ) is null
    or pg_catalog.to_regprocedure(
      'public.update_vendor_product_variant_stock(uuid,integer,bigint)'
    ) is null
    or pg_catalog.to_regprocedure(
      'public.create_vendor_product_variant(uuid,text,text,integer)'
    ) is null
    or pg_catalog.to_regprocedure(
      'public.create_vendor_product_option_variant(uuid,uuid[],integer)'
    ) is null
    or pg_catalog.to_regprocedure(
      'public.construct_trusted_checkout_order(uuid,uuid,text,text,text,jsonb,text,timestamp with time zone,jsonb)'
    ) is null
  then
    raise exception 'VP-B1 preflight: required authorization or variant function is missing.';
  end if;

  if exists (
    select 1
    from pg_catalog.pg_attribute as attribute
    where attribute.attrelid = 'public.product_variants'::pg_catalog.regclass
      and attribute.attname = 'price_override'
      and attribute.attnum > 0
      and not attribute.attisdropped
  ) or exists (
    select 1
    from pg_catalog.pg_constraint as constraint_record
    where constraint_record.conrelid =
      'public.product_variants'::pg_catalog.regclass
      and constraint_record.conname = 'product_variants_price_override_valid_check'
  ) or exists (
    select 1
    from pg_catalog.pg_proc as procedure
    join pg_catalog.pg_namespace as namespace
      on namespace.oid = procedure.pronamespace
    where namespace.nspname = 'public'
      and procedure.proname = 'update_vendor_product_variant_price'
  ) then
    raise exception 'VP-B1 preflight: price column, constraint, or RPC already exists.';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_attribute as attribute
    where attribute.attrelid = 'public.products'::pg_catalog.regclass
      and attribute.attname = 'price'
      and pg_catalog.format_type(attribute.atttypid, attribute.atttypmod)
        = 'numeric(12,2)'
      and attribute.attnotnull
  ) or exists (
    select 1
    from (
      values
        ('id'::text, 'uuid'::text, true),
        ('user_id', 'uuid', true),
        ('is_active', 'boolean', true)
    ) as expected(column_name, type_name, required_not_null)
    left join pg_catalog.pg_attribute as attribute
      on attribute.attrelid = 'public.vendors'::pg_catalog.regclass
     and attribute.attname = expected.column_name
     and attribute.attnum > 0
     and not attribute.attisdropped
    where attribute.attname is null
      or pg_catalog.format_type(attribute.atttypid, attribute.atttypmod)
        is distinct from expected.type_name
      or attribute.attnotnull is distinct from expected.required_not_null
  ) or exists (
    select 1
    from (
      values
        ('id'::text, 'uuid'::text, true),
        ('vendor_id', 'uuid', true),
        ('variant_mode', 'text', true),
        ('stock', 'integer', true),
        ('is_active', 'boolean', false)
    ) as expected(column_name, type_name, required_not_null)
    left join pg_catalog.pg_attribute as attribute
      on attribute.attrelid = 'public.products'::pg_catalog.regclass
     and attribute.attname = expected.column_name
     and attribute.attnum > 0
     and not attribute.attisdropped
    where attribute.attname is null
      or pg_catalog.format_type(attribute.atttypid, attribute.atttypmod)
        is distinct from expected.type_name
      or attribute.attnotnull is distinct from expected.required_not_null
  ) or exists (
    select 1
    from (
      values
        ('id'::text, 'uuid'::text, true),
        ('product_id', 'uuid', true),
        ('vendor_id', 'uuid', true),
        ('stock', 'integer', true),
        ('stock_version', 'bigint', true),
        ('is_active', 'boolean', true),
        ('updated_at', 'timestamp with time zone', true)
    ) as expected(column_name, type_name, required_not_null)
    left join pg_catalog.pg_attribute as attribute
      on attribute.attrelid = 'public.product_variants'::pg_catalog.regclass
     and attribute.attname = expected.column_name
     and attribute.attnum > 0
     and not attribute.attisdropped
    where attribute.attname is null
      or pg_catalog.format_type(attribute.atttypid, attribute.atttypmod)
        is distinct from expected.type_name
      or attribute.attnotnull is distinct from expected.required_not_null
  ) or exists (
    select 1
    from (
      values
        ('unit_price'::text, 'numeric(12,2)'::text),
        ('subtotal', 'numeric(12,2)'),
        ('unit_amount_kobo', 'bigint'),
        ('gross_amount_kobo', 'bigint')
    ) as expected(column_name, type_name)
    left join pg_catalog.pg_attribute as attribute
      on attribute.attrelid = 'public.order_items'::pg_catalog.regclass
     and attribute.attname = expected.column_name
     and attribute.attnum > 0
     and not attribute.attisdropped
    where attribute.attname is null
      or pg_catalog.format_type(attribute.atttypid, attribute.atttypmod)
        is distinct from expected.type_name
  ) or exists (
    select 1
    from (
      values
        ('total_amount'::text, 'numeric(12,2)'::text),
        ('total_amount_kobo', 'bigint')
    ) as expected(column_name, type_name)
    left join pg_catalog.pg_attribute as attribute
      on attribute.attrelid = 'public.orders'::pg_catalog.regclass
     and attribute.attname = expected.column_name
     and attribute.attnum > 0
     and not attribute.attisdropped
    where attribute.attname is null
      or pg_catalog.format_type(attribute.atttypid, attribute.atttypmod)
        is distinct from expected.type_name
  ) then
    raise exception 'VP-B1 preflight: product, variant, or monetary column contract changed.';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_constraint as constraint_record
    where constraint_record.conrelid = 'public.products'::pg_catalog.regclass
      and constraint_record.conname = 'products_variant_mode_check'
      and constraint_record.convalidated
      and pg_catalog.pg_get_constraintdef(constraint_record.oid, true)
        = 'CHECK (variant_mode = ANY (ARRAY[''none''::text, ''size''::text, ''colour''::text, ''size_colour''::text, ''options''::text]))'
  ) or not exists (
    select 1
    from pg_catalog.pg_constraint as constraint_record
    where constraint_record.conrelid = 'public.products'::pg_catalog.regclass
      and constraint_record.conname = 'products_inventory_authority_check'
      and constraint_record.convalidated
      and pg_catalog.pg_get_constraintdef(constraint_record.oid, true)
        = 'CHECK (variant_mode = ''none''::text OR stock = 0)'
  ) or not exists (
    select 1
    from pg_catalog.pg_constraint as constraint_record
    where constraint_record.conrelid =
      'public.product_variants'::pg_catalog.regclass
      and constraint_record.conname = 'product_variants_product_vendor_fkey'
      and constraint_record.contype = 'f'
      and constraint_record.convalidated
      and constraint_record.confrelid = 'public.products'::pg_catalog.regclass
  ) then
    raise exception 'VP-B1 preflight: variant mode, inventory, or ownership guard changed.';
  end if;

  if (
    select pg_catalog.count(*)
    from pg_catalog.pg_trigger as trigger_record
    where not trigger_record.tgisinternal
      and trigger_record.tgenabled = 'O'
      and (
        trigger_record.tgrelid = 'public.product_variants'::pg_catalog.regclass
        and trigger_record.tgname in (
          'product_variants_foundation_guard',
          'product_variants_publication_authority_guard',
          'product_variants_publication_consistency_guard',
          'product_variants_updated_at'
        )
        or trigger_record.tgrelid = 'public.products'::pg_catalog.regclass
        and trigger_record.tgname in (
          'products_variant_publication_authority_guard',
          'products_variant_publication_consistency_guard'
        )
      )
  ) <> 6 or not exists (
    select 1
    from pg_catalog.pg_trigger as trigger_record
    where trigger_record.tgrelid = 'public.product_variants'::pg_catalog.regclass
      and trigger_record.tgname = 'product_variants_publication_consistency_guard'
      and trigger_record.tgdeferrable
      and trigger_record.tginitdeferred
  ) or not exists (
    select 1
    from pg_catalog.pg_trigger as trigger_record
    where trigger_record.tgrelid = 'public.products'::pg_catalog.regclass
      and trigger_record.tgname = 'products_variant_publication_consistency_guard'
      and trigger_record.tgdeferrable
      and trigger_record.tginitdeferred
  ) or (
    select pg_catalog.count(*)
    from pg_catalog.pg_trigger as trigger_record
    where trigger_record.tgname =
      'b_variant_publication_live_structure_guard'
      and trigger_record.tgrelid in (
        'public.product_option_axes'::pg_catalog.regclass,
        'public.product_option_values'::pg_catalog.regclass,
        'public.product_variant_option_values'::pg_catalog.regclass,
        'public.product_variant_combination_identities'::pg_catalog.regclass
      )
      and not trigger_record.tgisinternal
      and trigger_record.tgenabled = 'O'
      and trigger_record.tgfoid = pg_catalog.to_regprocedure(
        'marketa_private.enforce_live_option_structure_immutability()'
      )
  ) <> 4
  then
    raise exception 'VP-B1 preflight: stock, timestamp, or D5 publication triggers changed.';
  end if;

  select pg_catalog.pg_get_functiondef(procedure.oid)
  into foundation_function_definition
  from pg_catalog.pg_proc as procedure
  where procedure.oid =
    'public.enforce_product_variant_foundation()'::pg_catalog.regprocedure;

  select pg_catalog.pg_get_functiondef(procedure.oid)
  into stock_function_definition
  from pg_catalog.pg_proc as procedure
  where procedure.oid =
    'public.update_vendor_product_variant_stock(uuid,integer,bigint)'::pg_catalog.regprocedure;

  if pg_catalog.strpos(foundation_function_definition,
      'new.stock_version := old.stock_version + 1') = 0
    or pg_catalog.strpos(foundation_function_definition,
      'new.stock_version is distinct from old.stock_version') = 0
    or pg_catalog.strpos(stock_function_definition,
      'pg_catalog.hashtextextended(parent_product_id::text, 0)') = 0
    or pg_catalog.strpos(stock_function_definition,
      'where vendor.user_id = actor_id') = 0
  then
    raise exception 'VP-B1 preflight: stock-version or vendor lock authority changed.';
  end if;

  foreach role_name in array array[
    'public', 'anon', 'authenticated', 'service_role'
  ]::text[] loop
    if not pg_catalog.has_table_privilege(
      role_name, 'public.product_variants', 'SELECT'
    ) and role_name <> 'public' then
      raise exception 'VP-B1 preflight: variant read grant changed for %.', role_name;
    end if;

    if pg_catalog.has_table_privilege(
      role_name, 'public.product_variants', 'INSERT,UPDATE,DELETE'
    ) or pg_catalog.has_any_column_privilege(
      role_name, 'public.product_variants', 'INSERT'
    ) then
      raise exception 'VP-B1 preflight: variant write authority widened for %.', role_name;
    end if;

    if role_name = 'service_role' then
      if not pg_catalog.has_column_privilege(
        role_name, 'public.product_variants', 'stock', 'UPDATE'
      ) or exists (
        select 1
        from pg_catalog.pg_attribute as attribute
        where attribute.attrelid = 'public.product_variants'::pg_catalog.regclass
          and attribute.attnum > 0
          and not attribute.attisdropped
          and attribute.attname <> 'stock'
          and pg_catalog.has_column_privilege(
            role_name, 'public.product_variants', attribute.attname, 'UPDATE'
          )
      ) then
        raise exception 'VP-B1 preflight: service stock-only authority changed.';
      end if;
    elsif pg_catalog.has_any_column_privilege(
      role_name, 'public.product_variants', 'UPDATE'
    ) then
      raise exception 'VP-B1 preflight: direct variant UPDATE authority widened for %.', role_name;
    end if;
  end loop;
end
$preflight$;

alter table public.product_variants
  add column price_override numeric;

alter table public.product_variants
  add constraint product_variants_price_override_valid_check
  check (
    price_override is null
    or (
      price_override > 0
      and price_override <= 9999999999.99
      and price_override * 100 = pg_catalog.trunc(price_override * 100)
    )
  ) not valid;

alter table public.product_variants
  validate constraint product_variants_price_override_valid_check;

create function public.update_vendor_product_variant_price(
  p_variant_id uuid,
  p_price_override numeric,
  p_expected_price_override numeric
)
returns table (
  outcome text,
  variant_id uuid,
  result_price_override numeric
)
language plpgsql
volatile
security definer
set search_path = ''
as $function$
declare
  actor_id uuid;
  authorized_vendor_id uuid;
  parent_product_id uuid;
  parent_mode text;
  parent_active boolean;
  parent_stock integer;
  parent_vendor_id uuid;
  variant_record public.product_variants%rowtype;
  persisted_price_override numeric;
begin
  actor_id := auth.uid();
  if actor_id is null then
    return query select 'access_denied'::text, null::uuid, null::numeric;
    return;
  end if;

  if p_variant_id is null
    or (p_price_override is not null and not (
      p_price_override > 0
      and p_price_override <= 9999999999.99
      and p_price_override * 100 = pg_catalog.trunc(p_price_override * 100)
    ))
    or (p_expected_price_override is not null and not (
      p_expected_price_override > 0
      and p_expected_price_override <= 9999999999.99
      and p_expected_price_override * 100 =
        pg_catalog.trunc(p_expected_price_override * 100)
    ))
  then
    return query select 'invalid_input'::text, null::uuid, null::numeric;
    return;
  end if;

  select vendor.id
  into authorized_vendor_id
  from public.vendors as vendor
  where vendor.user_id = actor_id
    and vendor.is_active = true
  for share;

  if not found then
    return query select 'access_denied'::text, null::uuid, null::numeric;
    return;
  end if;

  select variant.product_id
  into parent_product_id
  from public.product_variants as variant
  where variant.id = p_variant_id
    and variant.vendor_id = authorized_vendor_id;

  if not found then
    return query select 'not_found'::text, null::uuid, null::numeric;
    return;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(parent_product_id::text, 0)
  );

  select product.variant_mode, product.is_active, product.stock, product.vendor_id
  into parent_mode, parent_active, parent_stock, parent_vendor_id
  from public.products as product
  where product.id = parent_product_id
    and product.vendor_id = authorized_vendor_id
  for update;

  if not found then
    return query select 'not_found'::text, null::uuid, null::numeric;
    return;
  end if;

  select variant.*
  into variant_record
  from public.product_variants as variant
  where variant.id = p_variant_id
    and variant.product_id = parent_product_id
    and variant.vendor_id = authorized_vendor_id
  for update;

  if not found then
    return query select 'not_found'::text, null::uuid, null::numeric;
    return;
  end if;

  if parent_mode is null
    or parent_mode not in ('size', 'colour', 'size_colour', 'options')
    or parent_stock is distinct from 0
    or variant_record.is_active is distinct from parent_active
    or parent_vendor_id is distinct from authorized_vendor_id
    or variant_record.product_id is distinct from parent_product_id
    or variant_record.vendor_id is distinct from authorized_vendor_id
  then
    return query select 'invalid_state'::text, p_variant_id, null::numeric;
    return;
  end if;

  if variant_record.price_override is distinct from p_expected_price_override then
    return query select
      'conflict'::text, p_variant_id, variant_record.price_override;
    return;
  end if;

  if variant_record.price_override is not distinct from p_price_override then
    return query select
      'no_change'::text, p_variant_id, variant_record.price_override;
    return;
  end if;

  update public.product_variants as variant
  set price_override = p_price_override
  where variant.id = p_variant_id
    and variant.product_id = parent_product_id
    and variant.vendor_id = authorized_vendor_id
    and variant.price_override is not distinct from p_expected_price_override
  returning variant.price_override into persisted_price_override;

  if not found then
    return query select 'conflict'::text, p_variant_id, null::numeric;
    return;
  end if;

  return query select 'updated'::text, p_variant_id, persisted_price_override;
exception
  when check_violation or numeric_value_out_of_range then
    return query select 'invalid_input'::text, null::uuid, null::numeric;
  when others then
    return query select 'operation_failed'::text, null::uuid, null::numeric;
end
$function$;

alter function public.update_vendor_product_variant_price(uuid, numeric, numeric)
  owner to postgres;

revoke all privileges on function
  public.update_vendor_product_variant_price(uuid, numeric, numeric)
  from public, anon, authenticated, service_role;

do $postcondition$
declare
  role_name text;
  price_function_oid oid;
begin
  if not exists (
    select 1
    from pg_catalog.pg_attribute as attribute
    where attribute.attrelid = 'public.product_variants'::pg_catalog.regclass
      and attribute.attname = 'price_override'
      and attribute.attnum > 0
      and not attribute.attisdropped
      and pg_catalog.format_type(attribute.atttypid, attribute.atttypmod)
        = 'numeric'
      and attribute.atttypmod = -1
      and not attribute.attnotnull
      and not attribute.atthasdef
      and attribute.attgenerated = ''
  ) or not exists (
    select 1
    from pg_catalog.pg_constraint as constraint_record
    where constraint_record.conrelid =
      'public.product_variants'::pg_catalog.regclass
      and constraint_record.conname = 'product_variants_price_override_valid_check'
      and constraint_record.contype = 'c'
      and constraint_record.convalidated
  ) then
    raise exception 'VP-B1 postcondition: nullable unrestricted price constraint is incomplete.';
  end if;

  if exists (
    select 1
    from public.product_variants as variant
    where variant.price_override is not null
  ) then
    raise exception 'VP-B1 postcondition: existing combinations were repriced.';
  end if;

  select procedure.oid
  into price_function_oid
  from pg_catalog.pg_proc as procedure
  where procedure.oid = pg_catalog.to_regprocedure(
      'public.update_vendor_product_variant_price(uuid,numeric,numeric)'
    )
    and procedure.prosecdef
    and procedure.provolatile = 'v'
    and procedure.proconfig is not distinct from
      array['search_path=""']::text[]
    and pg_catalog.pg_get_userbyid(procedure.proowner) = 'postgres'
    and pg_catalog.pg_get_function_result(procedure.oid) =
      'TABLE(outcome text, variant_id uuid, result_price_override numeric)';

  if price_function_oid is null then
    raise exception 'VP-B1 postcondition: price RPC signature or security is incorrect.';
  end if;

  foreach role_name in array array[
    'public', 'anon', 'authenticated', 'service_role'
  ]::text[] loop
    if pg_catalog.has_function_privilege(
      role_name, price_function_oid, 'EXECUTE'
    ) or pg_catalog.has_table_privilege(
      role_name, 'public.product_variants', 'INSERT,UPDATE,DELETE'
    ) or pg_catalog.has_column_privilege(
      role_name, 'public.product_variants', 'price_override', 'INSERT'
    ) or pg_catalog.has_column_privilege(
      role_name, 'public.product_variants', 'price_override', 'UPDATE'
    ) then
      raise exception 'VP-B1 postcondition: application price authority leaked to %.',
        role_name;
    end if;
  end loop;

  if not pg_catalog.has_column_privilege(
    'service_role', 'public.product_variants', 'stock', 'UPDATE'
  ) or exists (
    select 1
    from pg_catalog.pg_attribute as attribute
    where attribute.attrelid = 'public.product_variants'::pg_catalog.regclass
      and attribute.attnum > 0
      and not attribute.attisdropped
      and attribute.attname <> 'stock'
      and pg_catalog.has_column_privilege(
        'service_role', 'public.product_variants', attribute.attname, 'UPDATE'
      )
  ) then
    raise exception 'VP-B1 postcondition: service stock-only authority changed.';
  end if;

  if pg_catalog.to_regprocedure(
      'public.create_vendor_product_variant(uuid,text,text,integer)'
    ) is null
    or pg_catalog.to_regprocedure(
      'public.create_vendor_product_option_variant(uuid,uuid[],integer)'
    ) is null
    or pg_catalog.to_regprocedure(
      'public.update_vendor_product_variant_stock(uuid,integer,bigint)'
    ) is null
    or (
      select pg_catalog.count(*)
      from pg_catalog.pg_trigger as trigger_record
      where not trigger_record.tgisinternal
        and trigger_record.tgenabled = 'O'
        and (
          trigger_record.tgrelid = 'public.product_variants'::pg_catalog.regclass
          and trigger_record.tgname in (
            'product_variants_foundation_guard',
            'product_variants_publication_authority_guard',
            'product_variants_publication_consistency_guard',
            'product_variants_updated_at'
          )
          or trigger_record.tgrelid = 'public.products'::pg_catalog.regclass
          and trigger_record.tgname in (
            'products_variant_publication_authority_guard',
            'products_variant_publication_consistency_guard'
          )
        )
    ) <> 6 or (
      select pg_catalog.count(*)
      from pg_catalog.pg_trigger as trigger_record
      where trigger_record.tgname =
        'b_variant_publication_live_structure_guard'
        and trigger_record.tgrelid in (
          'public.product_option_axes'::pg_catalog.regclass,
          'public.product_option_values'::pg_catalog.regclass,
          'public.product_variant_option_values'::pg_catalog.regclass,
          'public.product_variant_combination_identities'::pg_catalog.regclass
        )
        and not trigger_record.tgisinternal
        and trigger_record.tgenabled = 'O'
        and trigger_record.tgfoid = pg_catalog.to_regprocedure(
          'marketa_private.enforce_live_option_structure_immutability()'
        )
    ) <> 4
  then
    raise exception 'VP-B1 postcondition: protected variant functions or guards changed.';
  end if;
end
$postcondition$;

commit;
