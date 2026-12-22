-- VP-E1 local additive public read contract. Predecessor D3-A1 function MD5: 130c3e4a4f06290fe089bbf889d46dcc
begin;
set local lock_timeout = '10s';
set local statement_timeout = '120s';

do $preflight$
declare
  function_oid oid;
  view_definition text;
  role_name text;
  relation_name text;
  service_role_select_expected boolean;
begin
  function_oid := pg_catalog.to_regprocedure('public.get_public_product_variant_projection(uuid)');
  if function_oid is null or not exists (
    select 1 from pg_catalog.pg_proc as p
    join pg_catalog.pg_language as l on l.oid = p.prolang
    where p.oid = function_oid and l.lanname = 'sql'
      and p.prosecdef and p.provolatile = 's'
      and p.prorettype = 'jsonb'::pg_catalog.regtype
      and p.proconfig is not distinct from array['search_path=""']::text[]
      and pg_catalog.pg_get_userbyid(p.proowner) = 'postgres'
      and pg_catalog.md5(pg_catalog.replace(p.prosrc, pg_catalog.chr(13)||pg_catalog.chr(10), pg_catalog.chr(10))) = '130c3e4a4f06290fe089bbf889d46dcc'
  ) then raise exception 'VP-E1: accepted public RPC predecessor changed.'; end if;
  if pg_catalog.to_regclass('public.public_storefront_products') is null
    or not exists (
      select 1 from pg_catalog.pg_class as c
      where c.oid = 'public.public_storefront_products'::pg_catalog.regclass
        and c.relkind = 'v'
        and c.reloptions @> array['security_invoker=true','security_barrier=true']::text[]
        and pg_catalog.pg_get_userbyid(c.relowner) = 'postgres'
    ) or (
      select pg_catalog.array_agg(a.attname::text order by a.attnum)
      from pg_catalog.pg_attribute as a
      where a.attrelid = 'public.public_storefront_products'::pg_catalog.regclass
        and a.attnum > 0 and not a.attisdropped
    ) is distinct from array[
      'id','vendor_id','name','description','price','stock','category','images',
      'is_active','created_at','variant_mode','available_stock','has_in_stock_combination'
    ]::text[]
  then raise exception 'VP-E1: accepted storefront view predecessor changed.'; end if;
  view_definition := pg_catalog.pg_get_viewdef('public.public_storefront_products'::pg_catalog.regclass, true);
  if pg_catalog.strpos(view_definition, 'get_public_product_variant_projection') = 0
    or pg_catalog.strpos(view_definition, 'is_vendor_active') = 0
    or pg_catalog.strpos(view_definition, 'has_in_stock_combination') = 0
    or pg_catalog.strpos(view_definition, 'available_stock') = 0
    or pg_catalog.strpos(view_definition, 'product.price') = 0
    or pg_catalog.strpos(view_definition, 'product.stock') = 0
    or pg_catalog.strpos(view_definition, 'product.is_active') = 0
    or pg_catalog.strpos(view_definition, 'combinations') = 0
  then raise exception 'VP-E1: storefront view definition changed.'; end if;
  if not pg_catalog.has_table_privilege('anon','public.public_storefront_products','SELECT')
    or not pg_catalog.has_table_privilege('authenticated','public.public_storefront_products','SELECT')
    or pg_catalog.has_table_privilege('public','public.public_storefront_products','SELECT')
    or pg_catalog.has_table_privilege('service_role','public.public_storefront_products','SELECT')
    or not pg_catalog.has_function_privilege('anon',function_oid,'EXECUTE')
    or not pg_catalog.has_function_privilege('authenticated',function_oid,'EXECUTE')
    or pg_catalog.has_function_privilege('public',function_oid,'EXECUTE')
    or pg_catalog.has_function_privilege('service_role',function_oid,'EXECUTE')
    or pg_catalog.has_table_privilege('public','public.public_storefront_products','INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    or pg_catalog.has_table_privilege('anon','public.public_storefront_products','INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    or pg_catalog.has_table_privilege('authenticated','public.public_storefront_products','INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    or pg_catalog.has_table_privilege('service_role','public.public_storefront_products','INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    or pg_catalog.has_any_column_privilege('public','public.public_storefront_products','SELECT,INSERT,UPDATE,REFERENCES')
    or pg_catalog.has_any_column_privilege('anon','public.public_storefront_products','INSERT,UPDATE,REFERENCES')
    or pg_catalog.has_any_column_privilege('authenticated','public.public_storefront_products','INSERT,UPDATE,REFERENCES')
    or pg_catalog.has_any_column_privilege('service_role','public.public_storefront_products','SELECT,INSERT,UPDATE,REFERENCES')
  then raise exception 'VP-E1: public read ACL changed.'; end if;
  if exists (
    select 1 from pg_catalog.pg_class as c
    cross join lateral pg_catalog.aclexplode(c.relacl) as acl
    where c.oid = 'public.public_storefront_products'::pg_catalog.regclass
      and (acl.grantee = 0
        or coalesce(pg_catalog.pg_get_userbyid(acl.grantee), '') not in ('postgres','anon','authenticated')
        or (pg_catalog.pg_get_userbyid(acl.grantee) in ('anon','authenticated')
          and (acl.privilege_type <> 'SELECT' or acl.is_grantable)))
  ) or exists (
    select 1 from (values ('anon'),('authenticated')) as expected(role_name)
    where not exists (
      select 1 from pg_catalog.pg_class as c
      cross join lateral pg_catalog.aclexplode(c.relacl) as acl
      where c.oid = 'public.public_storefront_products'::pg_catalog.regclass
        and acl.grantee = expected.role_name::pg_catalog.regrole
        and acl.privilege_type = 'SELECT' and not acl.is_grantable
    )
  ) or exists (
    select 1 from pg_catalog.pg_proc as p
    cross join lateral pg_catalog.aclexplode(p.proacl) as acl
    where p.oid = function_oid and acl.privilege_type = 'EXECUTE'
      and (acl.grantee = 0
        or coalesce(pg_catalog.pg_get_userbyid(acl.grantee), '') not in ('postgres','anon','authenticated')
        or (pg_catalog.pg_get_userbyid(acl.grantee) in ('anon','authenticated') and acl.is_grantable))
  ) or exists (
    select 1 from (values ('anon'),('authenticated')) as expected(role_name)
    where not exists (
      select 1 from pg_catalog.pg_proc as p
      cross join lateral pg_catalog.aclexplode(p.proacl) as acl
      where p.oid = function_oid
        and acl.grantee = expected.role_name::pg_catalog.regrole
        and acl.privilege_type = 'EXECUTE' and not acl.is_grantable
    )
  ) or exists (
    select 1 from pg_catalog.pg_attribute as a
    cross join lateral pg_catalog.aclexplode(a.attacl) as acl
    where a.attrelid = 'public.public_storefront_products'::pg_catalog.regclass
      and a.attnum > 0 and not a.attisdropped
  ) then raise exception 'VP-E1: unexpected public read grant.'; end if;
  foreach relation_name in array array[
    'product_option_axes','product_option_values',
    'product_variant_option_values','product_variant_combination_identities'
  ]::text[] loop
    service_role_select_expected := relation_name in
      ('product_variant_option_values','product_variant_combination_identities');
    if pg_catalog.has_table_privilege('public','public.' || relation_name,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      or pg_catalog.has_table_privilege('anon','public.' || relation_name,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      or pg_catalog.has_table_privilege('authenticated','public.' || relation_name,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      or pg_catalog.has_table_privilege('service_role','public.' || relation_name,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      or pg_catalog.has_table_privilege('service_role','public.' || relation_name,'SELECT')
        is distinct from service_role_select_expected
      or pg_catalog.has_any_column_privilege('public','public.' || relation_name,'SELECT,INSERT,UPDATE,REFERENCES')
      or pg_catalog.has_any_column_privilege('anon','public.' || relation_name,'SELECT,INSERT,UPDATE,REFERENCES')
      or pg_catalog.has_any_column_privilege('authenticated','public.' || relation_name,'SELECT,INSERT,UPDATE,REFERENCES')
      or pg_catalog.has_any_column_privilege('service_role','public.' || relation_name,
        case when service_role_select_expected then 'INSERT,UPDATE,REFERENCES'
          else 'SELECT,INSERT,UPDATE,REFERENCES' end)
      or exists (
        select 1 from pg_catalog.pg_class as c
        cross join lateral pg_catalog.aclexplode(c.relacl) as acl
        where c.oid = pg_catalog.to_regclass('public.' || relation_name)
          and (acl.grantee = 0
            or coalesce(pg_catalog.pg_get_userbyid(acl.grantee), '') not in ('postgres','service_role')
            or (pg_catalog.pg_get_userbyid(acl.grantee) = 'service_role'
              and (not service_role_select_expected or acl.privilege_type <> 'SELECT' or acl.is_grantable)))
      )
      or exists (
        select 1 from pg_catalog.pg_attribute as a
        cross join lateral pg_catalog.aclexplode(a.attacl) as acl
        where a.attrelid = pg_catalog.to_regclass('public.' || relation_name)
          and a.attnum > 0 and not a.attisdropped
      )
      or (service_role_select_expected and not exists (
        select 1 from pg_catalog.pg_class as c
        cross join lateral pg_catalog.aclexplode(c.relacl) as acl
        where c.oid = pg_catalog.to_regclass('public.' || relation_name)
          and acl.grantee = 'service_role'::pg_catalog.regrole
          and acl.privilege_type = 'SELECT' and not acl.is_grantable
      ))
    then raise exception 'VP-E1: private option relation % gained authority.', relation_name; end if;
  end loop;
  if not exists (
    select 1 from pg_catalog.pg_attribute as a
    where a.attrelid = 'public.product_variants'::pg_catalog.regclass
      and a.attname = 'price_override' and a.atttypid = 'numeric'::pg_catalog.regtype
      and a.atttypmod = -1 and not a.atthasdef
      and a.attnum > 0 and not a.attisdropped and not a.attnotnull
  ) or not exists (
    select 1 from pg_catalog.pg_constraint as c
    where c.conrelid = 'public.product_variants'::pg_catalog.regclass
      and c.conname = 'product_variants_price_override_valid_check' and c.convalidated
      and pg_catalog.strpos(pg_catalog.pg_get_constraintdef(c.oid, true), '9999999999.99') > 0
      and pg_catalog.strpos(pg_catalog.pg_get_constraintdef(c.oid, true), 'trunc(') > 0
  ) then raise exception 'VP-E1: accepted override schema missing.'; end if;
  if not exists (
    select 1 from pg_catalog.pg_attribute as a
    where a.attrelid = 'public.products'::pg_catalog.regclass
      and a.attname = 'price' and a.attnum > 0 and not a.attisdropped
      and pg_catalog.format_type(a.atttypid, a.atttypmod) = 'numeric(12,2)'
  ) or not exists (
    select 1 from pg_catalog.pg_attribute as a
    where a.attrelid = 'public.public_storefront_products'::pg_catalog.regclass
      and a.attname = 'available_stock' and a.atttypid = 'bigint'::pg_catalog.regtype
  ) or not exists (
    select 1 from pg_catalog.pg_attribute as a
    where a.attrelid = 'public.public_storefront_products'::pg_catalog.regclass
      and a.attname = 'has_in_stock_combination' and a.atttypid = 'boolean'::pg_catalog.regtype
  ) then raise exception 'VP-E1: product money or availability type changed.'; end if;
  foreach role_name in array array['public','anon','authenticated','service_role']::text[] loop
    if pg_catalog.has_function_privilege(role_name,'public.update_vendor_product_variant_price(uuid,numeric,numeric)','EXECUTE')
      or pg_catalog.has_column_privilege(role_name,'public.product_variants','price_override','UPDATE')
      or pg_catalog.has_column_privilege(role_name,'public.product_variants','price_override','INSERT')
    then raise exception 'VP-E1: price writing is active.'; end if;
  end loop;
end
$preflight$;

create or replace function public.get_public_product_variant_projection(
  p_product_id uuid
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
with eligible_product as materialized (
  select
    product.id,
    product.vendor_id,
    product.variant_mode,
    product.price
  from public.products as product
  where $1 is not null
    and product.id = $1
    and product.is_active = true
    and product.variant_mode in ('size', 'colour', 'size_colour', 'options')
    and public.is_vendor_active(product.vendor_id)
),
eligible_variants as materialized (
  select
    variant.id,
    variant.product_id,
    variant.vendor_id,
    variant.size,
    variant.colour,
    variant.size_normalized,
    variant.colour_normalized,
    variant.stock,
    variant.price_override,
    product.price as base_price,
    product.variant_mode
  from eligible_product as product
  join public.product_variants as variant
    on variant.product_id = product.id
   and variant.vendor_id = product.vendor_id
  where variant.is_active = true
    and (
      (
        product.variant_mode = 'size'
        and variant.size_normalized is not null
        and variant.colour_normalized is null
      ) or (
        product.variant_mode = 'colour'
        and variant.size_normalized is null
        and variant.colour_normalized is not null
      ) or (
        product.variant_mode = 'size_colour'
        and variant.size_normalized is not null
        and variant.colour_normalized is not null
      ) or (
        product.variant_mode = 'options'
        and variant.size is null
        and variant.colour is null
        and (
          select pg_catalog.count(*)
          from public.product_option_axes as axis
          where axis.product_id = product.id
            and axis.vendor_id = product.vendor_id
        ) between 1 and 3
        and (
          select pg_catalog.count(*)
          from public.product_variant_option_values as assignment
          where assignment.variant_id = variant.id
            and assignment.product_id = product.id
            and assignment.vendor_id = product.vendor_id
        ) = (
          select pg_catalog.count(*)
          from public.product_option_axes as axis
          where axis.product_id = product.id
            and axis.vendor_id = product.vendor_id
        )
        and not exists (
          select 1
          from public.product_variant_option_values as assignment
          left join public.product_option_axes as axis
            on axis.id = assignment.axis_id
           and axis.product_id = assignment.product_id
           and axis.vendor_id = assignment.vendor_id
          left join public.product_option_values as value
            on value.id = assignment.value_id
           and value.axis_id = assignment.axis_id
           and value.product_id = assignment.product_id
           and value.vendor_id = assignment.vendor_id
          where assignment.variant_id = variant.id
            and assignment.product_id = product.id
            and assignment.vendor_id = product.vendor_id
            and (axis.id is null or value.id is null)
        )
        and exists (
          select 1
          from public.product_variant_combination_identities as identity
          where identity.variant_id = variant.id
            and identity.product_id = product.id
            and identity.combination_signature = (
              select pg_catalog.string_agg(
                assignment.axis_id::text || '=' || assignment.value_id::text,
                '|' order by assignment.axis_id
              )
              from public.product_variant_option_values as assignment
              where assignment.variant_id = variant.id
                and assignment.product_id = product.id
                and assignment.vendor_id = product.vendor_id
            )
        )
      )
    )
),
legacy_value_seed as (
  select
    variant.product_id,
    'size'::text as axis_key,
    pg_catalog.md5(
      'marketa:d3-a1:legacy-axis:v1|product='
        || variant.product_id::text
        || '|axis=size'
    )::uuid::text as axis_id,
    'Size'::text as axis_label,
    1::integer as axis_position,
    variant.size_normalized as normalized_value,
    pg_catalog.btrim(variant.size) as display_label
  from eligible_variants as variant
  where variant.variant_mode in ('size', 'size_colour')
  union all
  select
    variant.product_id,
    'colour'::text,
    pg_catalog.md5(
      'marketa:d3-a1:legacy-axis:v1|product='
        || variant.product_id::text
        || '|axis=colour'
    )::uuid::text,
    'Colour'::text,
    case when variant.variant_mode = 'size_colour' then 2 else 1 end,
    variant.colour_normalized,
    pg_catalog.btrim(variant.colour)
  from eligible_variants as variant
  where variant.variant_mode in ('colour', 'size_colour')
),
legacy_value_catalog as (
  select
    seed.product_id,
    seed.axis_key,
    seed.axis_id,
    seed.axis_label,
    seed.axis_position,
    pg_catalog.md5(
      'marketa:d3-a1:legacy-value:v1|product='
        || seed.product_id::text
        || '|axis=' || seed.axis_key
        || '|value_bytes=' || pg_catalog.octet_length(seed.normalized_value)::text
        || '|value=' || seed.normalized_value
    )::uuid::text as value_id,
    pg_catalog.min(seed.display_label) as display_label,
    (
      pg_catalog.dense_rank() over (
        partition by seed.axis_id order by seed.normalized_value
      ) - 1
    )::integer as value_position,
    null::text as swatch_hex,
    seed.normalized_value
  from legacy_value_seed as seed
  group by
    seed.product_id,
    seed.axis_key,
    seed.axis_id,
    seed.axis_label,
    seed.axis_position,
    seed.normalized_value
),
generalized_value_catalog as (
  select distinct
    axis.id::text as axis_id,
    pg_catalog.btrim(axis.display_name) as axis_label,
    axis.position::integer as axis_position,
    value.id::text as value_id,
    pg_catalog.btrim(value.display_label) as display_label,
    value.sort_order as value_position,
    value.swatch_hex
  from eligible_variants as variant
  join public.product_variant_option_values as assignment
    on assignment.variant_id = variant.id
   and assignment.product_id = variant.product_id
   and assignment.vendor_id = variant.vendor_id
  join public.product_option_axes as axis
    on axis.id = assignment.axis_id
   and axis.product_id = assignment.product_id
   and axis.vendor_id = assignment.vendor_id
  join public.product_option_values as value
    on value.id = assignment.value_id
   and value.axis_id = assignment.axis_id
   and value.product_id = assignment.product_id
   and value.vendor_id = assignment.vendor_id
  where variant.variant_mode = 'options'
),
value_catalog as (
  select
    legacy.axis_id,
    legacy.axis_label,
    legacy.axis_position,
    legacy.value_id,
    legacy.display_label,
    legacy.value_position,
    legacy.swatch_hex
  from legacy_value_catalog as legacy
  union all
  select
    generalized.axis_id,
    generalized.axis_label,
    generalized.axis_position,
    generalized.value_id,
    generalized.display_label,
    generalized.value_position,
    generalized.swatch_hex
  from generalized_value_catalog as generalized
),
legacy_selection_links as (
  select
    variant.id as variant_id,
    catalog.axis_id,
    catalog.axis_position,
    catalog.value_id
  from eligible_variants as variant
  join legacy_value_catalog as catalog
    on catalog.product_id = variant.product_id
   and (
      (
        catalog.axis_key = 'size'
        and catalog.normalized_value = variant.size_normalized
      ) or (
        catalog.axis_key = 'colour'
        and catalog.normalized_value = variant.colour_normalized
      )
    )
  where variant.variant_mode in ('size', 'colour', 'size_colour')
),
generalized_selection_links as (
  select
    variant.id as variant_id,
    assignment.axis_id::text as axis_id,
    axis.position::integer as axis_position,
    assignment.value_id::text as value_id
  from eligible_variants as variant
  join public.product_variant_option_values as assignment
    on assignment.variant_id = variant.id
   and assignment.product_id = variant.product_id
   and assignment.vendor_id = variant.vendor_id
  join public.product_option_axes as axis
    on axis.id = assignment.axis_id
   and axis.product_id = assignment.product_id
   and axis.vendor_id = assignment.vendor_id
  where variant.variant_mode = 'options'
),
selection_links as (
  select * from legacy_selection_links
  union all
  select * from generalized_selection_links
),
axis_catalog as (
  select distinct
    value.axis_id,
    value.axis_label,
    value.axis_position
  from value_catalog as value
)
select pg_catalog.jsonb_build_object(
  'product_id', product.id,
  'variant_mode', product.variant_mode,
  'axes', (
    select pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', axis.axis_id,
        'label', axis.axis_label,
        'position', axis.axis_position,
        'values', (
          select pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
              'id', value.value_id,
              'label', value.display_label,
              'position', value.value_position,
              'swatch_hex', value.swatch_hex
            ) order by value.value_position, value.value_id
          )
          from value_catalog as value
          where value.axis_id = axis.axis_id
        )
      ) order by axis.axis_position, axis.axis_id
    )
    from axis_catalog as axis
  ),
  'combinations', (
    select pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'variant_id', variant.id,
        'stock', variant.stock,
        'unit_amount_kobo', case
          when variant.base_price > 0
            and variant.base_price <= 9999999999.99
            and variant.base_price * 100 = pg_catalog.trunc(variant.base_price * 100)
            and coalesce(variant.price_override, variant.base_price) > 0
            and coalesce(variant.price_override, variant.base_price) <= 9999999999.99
            and coalesce(variant.price_override, variant.base_price) * 100
              = pg_catalog.trunc(coalesce(variant.price_override, variant.base_price) * 100)
          then (coalesce(variant.price_override, variant.base_price) * 100)::bigint
          else null::bigint
        end,
        'selections', (
          select pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
              'axis_id', selection.axis_id,
              'value_id', selection.value_id
            ) order by selection.axis_position, selection.axis_id
          )
          from selection_links as selection
          where selection.variant_id = variant.id
        )
      ) order by variant.id
    )
    from eligible_variants as variant
  )
)
from eligible_product as product
where exists (select 1 from eligible_variants)
  and not exists (
    select 1
    from eligible_variants as variant
    where (
      select pg_catalog.count(*)
      from selection_links as selection
      where selection.variant_id = variant.id
    ) is distinct from (
      select pg_catalog.count(*) from axis_catalog
    )
  )
$function$;

create or replace view public.public_storefront_products
with (security_invoker = true, security_barrier = true)
as
select
  product.id,
  product.vendor_id,
  product.name,
  product.description,
  product.price,
  product.stock,
  product.category,
  product.images,
  product.is_active,
  product.created_at,
  product.variant_mode,
  case when product.variant_mode = 'none' then product.stock::bigint
    else coalesce(summary.total_stock, 0::numeric)::bigint end as available_stock,
  case when product.variant_mode = 'none' then false
    else coalesce(summary.has_stock, false) end as has_in_stock_combination,
  case when product.variant_mode = 'none' then
    case when product.price > 0 and product.price <= 9999999999.99
      and product.price * 100 = pg_catalog.trunc(product.price * 100)
    then (product.price * 100)::bigint else null::bigint end
    when summary.available_count > 0 and summary.available_count = summary.valid_price_count
    then summary.min_kobo else null::bigint end as catalogue_min_amount_kobo,
  case when product.variant_mode = 'none' then
    case when product.price > 0 and product.price <= 9999999999.99
      and product.price * 100 = pg_catalog.trunc(product.price * 100)
    then (product.price * 100)::bigint else null::bigint end
    when summary.available_count > 0 and summary.available_count = summary.valid_price_count
    then summary.max_kobo else null::bigint end as catalogue_max_amount_kobo
from public.products as product
left join lateral (
  select public.get_public_product_variant_projection(product.id) as payload
) as projection on product.variant_mode <> 'none'
left join lateral (
  select
    pg_catalog.sum((item.value ->> 'stock')::bigint) as total_stock,
    pg_catalog.bool_or((item.value ->> 'stock')::integer > 0) as has_stock,
    pg_catalog.count(*) filter (where (item.value ->> 'stock')::integer > 0) as available_count,
    pg_catalog.count(item.value ->> 'unit_amount_kobo') filter (
      where (item.value ->> 'stock')::integer > 0
    ) as valid_price_count,
    pg_catalog.min((item.value ->> 'unit_amount_kobo')::bigint) filter (
      where (item.value ->> 'stock')::integer > 0
    ) as min_kobo,
    pg_catalog.max((item.value ->> 'unit_amount_kobo')::bigint) filter (
      where (item.value ->> 'stock')::integer > 0
    ) as max_kobo
  from pg_catalog.jsonb_array_elements(
    coalesce(projection.payload -> 'combinations', '[]'::jsonb)
  ) as item(value)
) as summary on product.variant_mode <> 'none'
where product.is_active = true
  and public.is_vendor_active(product.vendor_id);

do $postcondition$
declare
  role_name text;
  relation_name text;
  service_role_select_expected boolean;
begin
  if (
    select pg_catalog.array_agg(a.attname::text order by a.attnum)
    from pg_catalog.pg_attribute as a
    where a.attrelid = 'public.public_storefront_products'::pg_catalog.regclass
      and a.attnum > 0 and not a.attisdropped
  ) is distinct from array[
    'id','vendor_id','name','description','price','stock','category','images',
    'is_active','created_at','variant_mode','available_stock','has_in_stock_combination',
    'catalogue_min_amount_kobo','catalogue_max_amount_kobo'
  ]::text[] or not exists (
    select 1 from pg_catalog.pg_class as c
    where c.oid = 'public.public_storefront_products'::pg_catalog.regclass
      and c.relkind = 'v'
      and c.reloptions @> array['security_invoker=true','security_barrier=true']::text[]
      and pg_catalog.pg_get_userbyid(c.relowner) = 'postgres'
  ) then raise exception 'VP-E1: storefront view postcondition failed.'; end if;
  if exists (
    select 1 from pg_catalog.pg_attribute as a
    where a.attrelid = 'public.public_storefront_products'::pg_catalog.regclass
      and a.attname in ('catalogue_min_amount_kobo','catalogue_max_amount_kobo')
      and (a.atttypid <> 'bigint'::pg_catalog.regtype or a.attnotnull)
  ) then raise exception 'VP-E1: storefront money type incorrect.'; end if;
  if not exists (
    select 1 from pg_catalog.pg_proc as p
    join pg_catalog.pg_language as l on l.oid = p.prolang
    where p.oid = 'public.get_public_product_variant_projection(uuid)'::pg_catalog.regprocedure
      and l.lanname = 'sql' and p.prosecdef and p.provolatile = 's'
      and p.prorettype = 'jsonb'::pg_catalog.regtype
      and p.proconfig is not distinct from array['search_path=""']::text[]
      and pg_catalog.pg_get_userbyid(p.proowner) = 'postgres'
      and pg_catalog.md5(pg_catalog.replace(p.prosrc, pg_catalog.chr(13)||pg_catalog.chr(10), pg_catalog.chr(10))) = '64135824722a893b5fe07f651a56f8a4'
  ) then raise exception 'VP-E1: public RPC postcondition failed.'; end if;
  if not pg_catalog.has_table_privilege('anon','public.public_storefront_products','SELECT')
    or not pg_catalog.has_table_privilege('authenticated','public.public_storefront_products','SELECT')
    or pg_catalog.has_table_privilege('public','public.public_storefront_products','SELECT')
    or pg_catalog.has_table_privilege('service_role','public.public_storefront_products','SELECT')
    or not pg_catalog.has_function_privilege('anon','public.get_public_product_variant_projection(uuid)','EXECUTE')
    or not pg_catalog.has_function_privilege('authenticated','public.get_public_product_variant_projection(uuid)','EXECUTE')
    or pg_catalog.has_function_privilege('public','public.get_public_product_variant_projection(uuid)','EXECUTE')
    or pg_catalog.has_function_privilege('service_role','public.get_public_product_variant_projection(uuid)','EXECUTE')
    or pg_catalog.has_table_privilege('public','public.public_storefront_products','INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    or pg_catalog.has_table_privilege('anon','public.public_storefront_products','INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    or pg_catalog.has_table_privilege('authenticated','public.public_storefront_products','INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    or pg_catalog.has_table_privilege('service_role','public.public_storefront_products','INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
    or pg_catalog.has_any_column_privilege('public','public.public_storefront_products','SELECT,INSERT,UPDATE,REFERENCES')
    or pg_catalog.has_any_column_privilege('anon','public.public_storefront_products','INSERT,UPDATE,REFERENCES')
    or pg_catalog.has_any_column_privilege('authenticated','public.public_storefront_products','INSERT,UPDATE,REFERENCES')
    or pg_catalog.has_any_column_privilege('service_role','public.public_storefront_products','SELECT,INSERT,UPDATE,REFERENCES')
  then raise exception 'VP-E1: public read ACL postcondition failed.'; end if;
  if exists (
    select 1 from pg_catalog.pg_class as c
    cross join lateral pg_catalog.aclexplode(c.relacl) as acl
    where c.oid = 'public.public_storefront_products'::pg_catalog.regclass
      and (acl.grantee = 0
        or coalesce(pg_catalog.pg_get_userbyid(acl.grantee), '') not in ('postgres','anon','authenticated')
        or (pg_catalog.pg_get_userbyid(acl.grantee) in ('anon','authenticated')
          and (acl.privilege_type <> 'SELECT' or acl.is_grantable)))
  ) or exists (
    select 1 from (values ('anon'),('authenticated')) as expected(role_name)
    where not exists (
      select 1 from pg_catalog.pg_class as c
      cross join lateral pg_catalog.aclexplode(c.relacl) as acl
      where c.oid = 'public.public_storefront_products'::pg_catalog.regclass
        and acl.grantee = expected.role_name::pg_catalog.regrole
        and acl.privilege_type = 'SELECT' and not acl.is_grantable
    )
  ) or exists (
    select 1 from pg_catalog.pg_proc as p
    cross join lateral pg_catalog.aclexplode(p.proacl) as acl
    where p.oid = 'public.get_public_product_variant_projection(uuid)'::pg_catalog.regprocedure
      and acl.privilege_type = 'EXECUTE'
      and (acl.grantee = 0
        or coalesce(pg_catalog.pg_get_userbyid(acl.grantee), '') not in ('postgres','anon','authenticated')
        or (pg_catalog.pg_get_userbyid(acl.grantee) in ('anon','authenticated') and acl.is_grantable))
  ) or exists (
    select 1 from (values ('anon'),('authenticated')) as expected(role_name)
    where not exists (
      select 1 from pg_catalog.pg_proc as p
      cross join lateral pg_catalog.aclexplode(p.proacl) as acl
      where p.oid = 'public.get_public_product_variant_projection(uuid)'::pg_catalog.regprocedure
        and acl.grantee = expected.role_name::pg_catalog.regrole
        and acl.privilege_type = 'EXECUTE' and not acl.is_grantable
    )
  ) or exists (
    select 1 from pg_catalog.pg_attribute as a
    cross join lateral pg_catalog.aclexplode(a.attacl) as acl
    where a.attrelid = 'public.public_storefront_products'::pg_catalog.regclass
      and a.attnum > 0 and not a.attisdropped
  ) then raise exception 'VP-E1: unexpected public read postcondition grant.'; end if;
  foreach relation_name in array array[
    'product_option_axes','product_option_values',
    'product_variant_option_values','product_variant_combination_identities'
  ]::text[] loop
    service_role_select_expected := relation_name in
      ('product_variant_option_values','product_variant_combination_identities');
    if pg_catalog.has_table_privilege('public','public.' || relation_name,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      or pg_catalog.has_table_privilege('anon','public.' || relation_name,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      or pg_catalog.has_table_privilege('authenticated','public.' || relation_name,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      or pg_catalog.has_table_privilege('service_role','public.' || relation_name,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      or pg_catalog.has_table_privilege('service_role','public.' || relation_name,'SELECT')
        is distinct from service_role_select_expected
      or pg_catalog.has_any_column_privilege('public','public.' || relation_name,'SELECT,INSERT,UPDATE,REFERENCES')
      or pg_catalog.has_any_column_privilege('anon','public.' || relation_name,'SELECT,INSERT,UPDATE,REFERENCES')
      or pg_catalog.has_any_column_privilege('authenticated','public.' || relation_name,'SELECT,INSERT,UPDATE,REFERENCES')
      or pg_catalog.has_any_column_privilege('service_role','public.' || relation_name,
        case when service_role_select_expected then 'INSERT,UPDATE,REFERENCES'
          else 'SELECT,INSERT,UPDATE,REFERENCES' end)
      or exists (
        select 1 from pg_catalog.pg_class as c
        cross join lateral pg_catalog.aclexplode(c.relacl) as acl
        where c.oid = pg_catalog.to_regclass('public.' || relation_name)
          and (acl.grantee = 0
            or coalesce(pg_catalog.pg_get_userbyid(acl.grantee), '') not in ('postgres','service_role')
            or (pg_catalog.pg_get_userbyid(acl.grantee) = 'service_role'
              and (not service_role_select_expected or acl.privilege_type <> 'SELECT' or acl.is_grantable)))
      )
      or exists (
        select 1 from pg_catalog.pg_attribute as a
        cross join lateral pg_catalog.aclexplode(a.attacl) as acl
        where a.attrelid = pg_catalog.to_regclass('public.' || relation_name)
          and a.attnum > 0 and not a.attisdropped
      )
      or (service_role_select_expected and not exists (
        select 1 from pg_catalog.pg_class as c
        cross join lateral pg_catalog.aclexplode(c.relacl) as acl
        where c.oid = pg_catalog.to_regclass('public.' || relation_name)
          and acl.grantee = 'service_role'::pg_catalog.regrole
          and acl.privilege_type = 'SELECT' and not acl.is_grantable
      ))
    then raise exception 'VP-E1: private option relation % gained postcondition authority.', relation_name; end if;
  end loop;
  foreach role_name in array array['public','anon','authenticated','service_role']::text[] loop
    if pg_catalog.has_function_privilege(role_name,'public.update_vendor_product_variant_price(uuid,numeric,numeric)','EXECUTE')
      or pg_catalog.has_column_privilege(role_name,'public.product_variants','price_override','UPDATE')
      or pg_catalog.has_column_privilege(role_name,'public.product_variants','price_override','INSERT')
    then raise exception 'VP-E1: price writing postcondition failed.'; end if;
  end loop;
end
$postcondition$;
commit;
