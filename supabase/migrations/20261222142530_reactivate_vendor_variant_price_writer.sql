-- VP-F6: forward-only reactivation after the verified containment migration.
-- The function retains its ownership, authorization, CAS, and price checks.
begin;
set transaction isolation level repeatable read;
set local lock_timeout = '10s';
set local statement_timeout = '120s';

do $preflight$
declare
  writer record;
  variant_acl text;
  price_column_acl text;
begin
  if pg_catalog.current_setting('server_version_num')::integer < 170000
    or pg_catalog.to_regprocedure(
      'public.update_vendor_product_variant_price(uuid,numeric,numeric)'
    ) is null
    or pg_catalog.to_regprocedure(
      'public.construct_trusted_checkout_order(uuid,uuid,text,text,text,jsonb,text,timestamp with time zone,jsonb)'
    ) is null
    or pg_catalog.to_regclass('public.product_variants') is null
    or pg_catalog.to_regclass('public.vendors') is null
  then
    raise exception 'VP-F6 preflight: required reviewed pricing schema is missing.';
  end if;

  if (
    select pg_catalog.md5(pg_catalog.replace(prosrc, E'\r\n', E'\n'))
    from pg_catalog.pg_proc
    where oid = 'public.construct_trusted_checkout_order(uuid,uuid,text,text,text,jsonb,text,timestamp with time zone,jsonb)'::pg_catalog.regprocedure
  ) is distinct from '6deaafa130934222bb382654f2b6c32b'
  then
    raise exception 'VP-F6 preflight: mandatory reviewed checkout predecessor changed.';
  end if;

  select procedure.oid, procedure.proacl, procedure.prosrc,
    procedure.prosecdef, procedure.provolatile, procedure.proconfig,
    procedure.proisstrict, procedure.proleakproof, procedure.proparallel,
    procedure.prokind, procedure.pronargs,
    pg_catalog.pg_get_userbyid(procedure.proowner) as owner_name,
    pg_catalog.pg_get_function_result(procedure.oid) as result_contract,
    language.lanname as language_name
  into writer
  from pg_catalog.pg_proc as procedure
  join pg_catalog.pg_language as language on language.oid = procedure.prolang
  where procedure.oid = 'public.update_vendor_product_variant_price(uuid,numeric,numeric)'::pg_catalog.regprocedure;

  if not found
    or writer.owner_name is distinct from 'postgres'
    or writer.language_name is distinct from 'plpgsql'
    or writer.prokind is distinct from 'f'
    or writer.prosecdef is distinct from true
    or writer.provolatile is distinct from 'v'
    or writer.proisstrict is distinct from false
    or writer.proleakproof is distinct from false
    or writer.proparallel is distinct from 'u'
    or writer.proconfig is distinct from array['search_path=""']::text[]
    or writer.pronargs is distinct from 3
    or writer.result_contract is distinct from
      'TABLE(outcome text, variant_id uuid, result_price_override numeric)'
    or pg_catalog.md5(pg_catalog.replace(writer.prosrc, E'\r\n', E'\n'))
      is distinct from '2421dc6d682e5bd3a51b9b350a7e93ff'
    or pg_catalog.md5(pg_catalog.pg_get_functiondef(writer.oid))
      is distinct from 'b1b1a3800948907702931c7b5065f452'
    or writer.proacl::text is distinct from '{postgres=X/postgres}'
  then
    raise exception 'VP-F6 preflight: vendor writer definition, metadata, or dormant ACL changed.';
  end if;

  if pg_catalog.strpos(writer.prosrc, 'actor_id := auth.uid()') = 0
    or pg_catalog.strpos(writer.prosrc, 'vendor.user_id = actor_id') = 0
    or pg_catalog.strpos(writer.prosrc, 'vendor.is_active = true') = 0
    or pg_catalog.strpos(writer.prosrc, 'variant.vendor_id = authorized_vendor_id') = 0
    or pg_catalog.strpos(writer.prosrc, 'variant_record.price_override is distinct from p_expected_price_override') = 0
    or pg_catalog.strpos(writer.prosrc, 'p_price_override * 100 = pg_catalog.trunc') = 0
  then
    raise exception 'VP-F6 preflight: vendor ownership, price, or CAS guard changed.';
  end if;

  select relation.relacl::text, attribute.attacl::text
  into variant_acl, price_column_acl
  from pg_catalog.pg_class as relation
  join pg_catalog.pg_attribute as attribute
    on attribute.attrelid = relation.oid
  where relation.oid = 'public.product_variants'::pg_catalog.regclass
    and attribute.attname = 'price_override'
    and attribute.attnum > 0 and not attribute.attisdropped;

  if not found
    or variant_acl is distinct from
      '{postgres=arwdDxtm/postgres,anon=r/postgres,authenticated=r/postgres,service_role=r/postgres}'
    or price_column_acl is not null
  then
    raise exception 'VP-F6 preflight: direct variant table privileges changed.';
  end if;

  if pg_catalog.has_function_privilege('authenticated', writer.oid, 'EXECUTE')
    or pg_catalog.has_function_privilege('anon', writer.oid, 'EXECUTE')
    or pg_catalog.has_function_privilege('service_role', writer.oid, 'EXECUTE')
    or exists (
      select 1 from pg_catalog.aclexplode(writer.proacl) as acl
      where acl.grantee = 0 and acl.privilege_type = 'EXECUTE'
    )
    or pg_catalog.has_column_privilege(
      'authenticated', 'public.product_variants', 'price_override', 'UPDATE')
    or pg_catalog.has_column_privilege(
      'authenticated', 'public.product_variants', 'price_override', 'INSERT')
  then
    raise exception 'VP-F6 preflight: unexpected writer or direct price authority.';
  end if;
end
$preflight$;

grant execute on function
  public.update_vendor_product_variant_price(uuid, numeric, numeric)
  to authenticated;

do $postcondition$
declare
  writer record;
  variant_acl text;
  price_column_acl text;
begin
  select procedure.oid, procedure.proacl, procedure.prosrc,
    procedure.prosecdef, procedure.provolatile, procedure.proconfig,
    pg_catalog.pg_get_userbyid(procedure.proowner) as owner_name
  into writer
  from pg_catalog.pg_proc as procedure
  where procedure.oid = 'public.update_vendor_product_variant_price(uuid,numeric,numeric)'::pg_catalog.regprocedure;

  if not found
    or writer.owner_name is distinct from 'postgres'
    or writer.prosecdef is distinct from true
    or writer.provolatile is distinct from 'v'
    or writer.proconfig is distinct from array['search_path=""']::text[]
    or pg_catalog.md5(pg_catalog.replace(writer.prosrc, E'\r\n', E'\n'))
      is distinct from '2421dc6d682e5bd3a51b9b350a7e93ff'
    or pg_catalog.md5(pg_catalog.pg_get_functiondef(writer.oid))
      is distinct from 'b1b1a3800948907702931c7b5065f452'
  then
    raise exception 'VP-F6 postcondition: writer definition or security changed.';
  end if;

  if not pg_catalog.has_function_privilege('authenticated', writer.oid, 'EXECUTE')
    or pg_catalog.has_function_privilege('anon', writer.oid, 'EXECUTE')
    or pg_catalog.has_function_privilege('service_role', writer.oid, 'EXECUTE')
    or exists (
      select 1 from pg_catalog.aclexplode(writer.proacl) as acl
      where acl.grantee = 0 and acl.privilege_type = 'EXECUTE'
    )
    or (
      select pg_catalog.count(*)
      from pg_catalog.aclexplode(writer.proacl) as acl
      where acl.privilege_type = 'EXECUTE'
    ) <> 2
    or not exists (
      select 1 from pg_catalog.aclexplode(writer.proacl) as acl
      where acl.grantee = 'authenticated'::pg_catalog.regrole
        and acl.grantor = 'postgres'::pg_catalog.regrole
        and acl.privilege_type = 'EXECUTE' and not acl.is_grantable
    )
  then
    raise exception 'VP-F6 postcondition: writer execution ACL is not authenticated-only.';
  end if;

  select relation.relacl::text, attribute.attacl::text
  into variant_acl, price_column_acl
  from pg_catalog.pg_class as relation
  join pg_catalog.pg_attribute as attribute
    on attribute.attrelid = relation.oid
  where relation.oid = 'public.product_variants'::pg_catalog.regclass
    and attribute.attname = 'price_override'
    and attribute.attnum > 0 and not attribute.attisdropped;

  if not found
    or variant_acl is distinct from
      '{postgres=arwdDxtm/postgres,anon=r/postgres,authenticated=r/postgres,service_role=r/postgres}'
    or price_column_acl is not null
    or pg_catalog.has_column_privilege(
      'authenticated', 'public.product_variants', 'price_override', 'UPDATE')
    or pg_catalog.has_column_privilege(
      'authenticated', 'public.product_variants', 'price_override', 'INSERT')
    or pg_catalog.has_column_privilege(
      'anon', 'public.product_variants', 'price_override', 'UPDATE')
    or pg_catalog.has_column_privilege(
      'service_role', 'public.product_variants', 'price_override', 'UPDATE')
  then
    raise exception 'VP-F6 postcondition: direct variant price writes widened.';
  end if;

  if (
    select pg_catalog.md5(pg_catalog.replace(prosrc, E'\r\n', E'\n'))
    from pg_catalog.pg_proc
    where oid = 'public.construct_trusted_checkout_order(uuid,uuid,text,text,text,jsonb,text,timestamp with time zone,jsonb)'::pg_catalog.regprocedure
  ) is distinct from '6deaafa130934222bb382654f2b6c32b'
  then
    raise exception 'VP-F6 postcondition: reviewed checkout constructor changed.';
  end if;
end
$postcondition$;

commit;
