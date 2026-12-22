-- VP-D1: add one vendor-owned combination price field to the existing
-- configuration read RPC. Price writing remains dormant.
begin;
set local lock_timeout = '10s';
set local statement_timeout = '120s';

do $preflight$
declare
  function_oid oid;
  role_name text;
begin
  if pg_catalog.to_regclass('public.product_variants') is null
    or pg_catalog.to_regclass('public.products') is null
    or pg_catalog.to_regclass('public.vendors') is null
    or pg_catalog.to_regclass('public.product_option_axes') is null
    or pg_catalog.to_regclass('public.product_option_values') is null
    or pg_catalog.to_regclass('public.product_variant_option_values') is null
    or pg_catalog.to_regprocedure('auth.uid()') is null
    or pg_catalog.to_regprocedure('public.create_vendor_product_option_variant(uuid,uuid[],integer)') is null
    or pg_catalog.to_regprocedure('public.update_vendor_product_variant_stock(uuid,integer,bigint)') is null
    or pg_catalog.to_regprocedure('public.set_vendor_product_variant_publication(uuid,boolean)') is null
    or pg_catalog.to_regprocedure('public.update_vendor_product_variant_price(uuid,numeric,numeric)') is null
    or not exists (
      select 1 from pg_catalog.pg_trigger as t
      where t.tgrelid = 'public.product_variants'::pg_catalog.regclass
        and t.tgname = 'product_variants_publication_authority_guard'
        and t.tgenabled = 'O' and not t.tgisinternal
    )
  then
    raise exception 'VP-D1 preflight: vendor pricing dependencies are missing.';
  end if;

  if not exists (
    select 1 from pg_catalog.pg_attribute as a
    where a.attrelid = 'public.product_variants'::pg_catalog.regclass
      and a.attname = 'price_override' and a.attnum > 0
      and not a.attisdropped and a.atttypid = 'numeric'::pg_catalog.regtype
      and a.atttypmod = -1 and not a.attnotnull and not a.atthasdef
  ) or not exists (
    select 1 from pg_catalog.pg_constraint as c
    where c.conrelid = 'public.product_variants'::pg_catalog.regclass
      and c.conname = 'product_variants_price_override_valid_check'
      and c.contype = 'c' and c.convalidated
      and pg_catalog.strpos(pg_catalog.pg_get_constraintdef(c.oid, true), 'price_override IS NULL') > 0
      and pg_catalog.strpos(pg_catalog.pg_get_constraintdef(c.oid, true), '9999999999.99') > 0
      and pg_catalog.strpos(pg_catalog.pg_get_constraintdef(c.oid, true), 'trunc(') > 0
  ) then
    raise exception 'VP-D1 preflight: validated override column contract changed.';
  end if;

  select p.oid into function_oid
  from pg_catalog.pg_proc as p
  join pg_catalog.pg_language as l on l.oid = p.prolang
  where p.oid = pg_catalog.to_regprocedure('public.get_vendor_product_option_configuration(uuid)')
    and l.lanname = 'plpgsql'
    and p.prosecdef and p.provolatile = 'v'
    and p.proconfig is not distinct from array['search_path=""']::text[]
    and pg_catalog.pg_get_userbyid(p.proowner) = 'postgres'
    and pg_catalog.pg_get_function_result(p.oid) = 'TABLE(outcome text, configuration jsonb)'
    and pg_catalog.md5(pg_catalog.replace(p.prosrc, pg_catalog.chr(13) || pg_catalog.chr(10), pg_catalog.chr(10))) = '3616664daa80e7cde91b97cab5746440';
  if function_oid is null then
    raise exception 'VP-D1 preflight: vendor configuration RPC differs from accepted source or metadata.';
  end if;
  perform pg_catalog.set_config('marketa.vpd1_read_function_oid', function_oid::text, true);

  if not pg_catalog.has_function_privilege('authenticated', function_oid, 'EXECUTE') then
    raise exception 'VP-D1 preflight: vendor configuration read grant is missing.';
  end if;
  if not exists (
    select 1 from pg_catalog.pg_proc as p
    where p.oid = 'public.update_vendor_product_variant_price(uuid,numeric,numeric)'::pg_catalog.regprocedure
      and p.prosecdef and p.provolatile = 'v'
      and p.proconfig is not distinct from array['search_path=""']::text[]
      and pg_catalog.pg_get_userbyid(p.proowner) = 'postgres'
      and pg_catalog.pg_get_function_result(p.oid) =
        'TABLE(outcome text, variant_id uuid, result_price_override numeric)'
  ) then
    raise exception 'VP-D1 preflight: dormant price RPC metadata changed.';
  end if;
  foreach role_name in array array['public','anon','service_role']::text[] loop
    if pg_catalog.has_function_privilege(role_name, function_oid, 'EXECUTE') then
      raise exception 'VP-D1 preflight: vendor configuration read ACL widened.';
    end if;
  end loop;
  foreach role_name in array array['public','anon','authenticated','service_role']::text[] loop
    if pg_catalog.has_function_privilege(role_name, 'public.update_vendor_product_variant_price(uuid,numeric,numeric)'::pg_catalog.regprocedure, 'EXECUTE')
      or pg_catalog.has_column_privilege(role_name, 'public.product_variants', 'price_override', 'INSERT')
      or pg_catalog.has_column_privilege(role_name, 'public.product_variants', 'price_override', 'UPDATE')
    then
      raise exception 'VP-D1 preflight: dormant price writer or direct price authority changed.';
    end if;
  end loop;
end
$preflight$;
create or replace function public.get_vendor_product_option_configuration(
  p_product_id uuid
)
returns table (
  outcome text,
  configuration jsonb
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  actor_id uuid;
  authorized_vendor_id uuid;
  product_record public.products%rowtype;
begin
  actor_id := auth.uid();
  if actor_id is null then
    return query select 'access_denied'::text, null::jsonb;
    return;
  end if;

  if p_product_id is null then
    return query select 'invalid_input'::text, null::jsonb;
    return;
  end if;

  select vendor.id
  into authorized_vendor_id
  from public.vendors as vendor
  where vendor.user_id = actor_id and vendor.is_active = true
  for share;

  if not found then
    return query select 'access_denied'::text, null::jsonb;
    return;
  end if;

  perform pg_catalog.pg_advisory_xact_lock_shared(
    pg_catalog.hashtextextended(p_product_id::text, 0)
  );

  select product.*
  into product_record
  from public.products as product
  where product.id = p_product_id
    and product.vendor_id = authorized_vendor_id;

  if not found then
    return query select 'not_found'::text, null::jsonb;
    return;
  end if;

  return query
  select 'ok'::text, pg_catalog.jsonb_build_object(
    'product_id', product_record.id,
    'category_code', product_record.category_code,
    'variant_mode', product_record.variant_mode,
    'is_active', product_record.is_active,
    'parent_stock', product_record.stock,
    'axes', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', axis.id,
        'option_code', axis.option_code,
        'display_name', axis.display_name,
        'position', axis.position,
        'unit_code', axis.unit_code,
        'size_system_code', axis.size_system_code,
        'values', coalesce((
          select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'id', value.id,
            'display_label', value.display_label,
            'numeric_value', value.numeric_value,
            'swatch_hex', value.swatch_hex,
            'sort_order', value.sort_order
          ) order by value.sort_order, value.id)
          from public.product_option_values as value
          where value.axis_id = axis.id
            and value.product_id = product_record.id
            and value.vendor_id = authorized_vendor_id
        ), '[]'::jsonb)
      ) order by axis.position, axis.id)
      from public.product_option_axes as axis
      where axis.product_id = product_record.id
        and axis.vendor_id = authorized_vendor_id
    ), '[]'::jsonb),
    'variants', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', variant.id,
        'stock', variant.stock,
        'price_override', variant.price_override,
        'stock_version', variant.stock_version,
        'is_active', variant.is_active,
        'selected_value_ids', coalesce((
          select pg_catalog.jsonb_agg(assignment.value_id order by assignment.axis_id)
          from public.product_variant_option_values as assignment
          where assignment.variant_id = variant.id
            and assignment.product_id = product_record.id
            and assignment.vendor_id = authorized_vendor_id
        ), '[]'::jsonb)
      ) order by variant.created_at, variant.id)
      from public.product_variants as variant
      where variant.product_id = product_record.id
        and variant.vendor_id = authorized_vendor_id
    ), '[]'::jsonb)
  );
end
$function$;
do $postcondition$
declare
  function_oid oid;
  role_name text;
begin
  select p.oid into function_oid
  from pg_catalog.pg_proc as p
  join pg_catalog.pg_language as l on l.oid = p.prolang
  where p.oid = pg_catalog.to_regprocedure('public.get_vendor_product_option_configuration(uuid)')
    and p.oid::text = pg_catalog.current_setting('marketa.vpd1_read_function_oid')
    and l.lanname = 'plpgsql'
    and p.prosecdef and p.provolatile = 'v'
    and p.proconfig is not distinct from array['search_path=""']::text[]
    and pg_catalog.pg_get_userbyid(p.proowner) = 'postgres'
    and pg_catalog.pg_get_function_result(p.oid) = 'TABLE(outcome text, configuration jsonb)'
    and pg_catalog.md5(pg_catalog.replace(p.prosrc, pg_catalog.chr(13) || pg_catalog.chr(10), pg_catalog.chr(10))) = '59a9edef4531e1ad357dcfbafc46b484';
  if function_oid is null then
    raise exception 'VP-D1 postcondition: function OID, security metadata or full body changed.';
  end if;
  if not pg_catalog.has_function_privilege('authenticated', function_oid, 'EXECUTE') then
    raise exception 'VP-D1 postcondition: vendor configuration read grant lost.';
  end if;
  foreach role_name in array array['public','anon','service_role']::text[] loop
    if pg_catalog.has_function_privilege(role_name, function_oid, 'EXECUTE') then
      raise exception 'VP-D1 postcondition: vendor configuration read ACL widened.';
    end if;
  end loop;
  foreach role_name in array array['public','anon','authenticated','service_role']::text[] loop
    if pg_catalog.has_function_privilege(role_name, 'public.update_vendor_product_variant_price(uuid,numeric,numeric)'::pg_catalog.regprocedure, 'EXECUTE')
      or pg_catalog.has_column_privilege(role_name, 'public.product_variants', 'price_override', 'INSERT')
      or pg_catalog.has_column_privilege(role_name, 'public.product_variants', 'price_override', 'UPDATE')
    then
      raise exception 'VP-D1 postcondition: dormant price writer or direct price authority changed.';
    end if;
  end loop;
end
$postcondition$;

commit;
