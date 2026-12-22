-- VP-F6 containment: live vendor fixtures were unavailable for required verification.
-- Revoke only the newly activated RPC grant; preserve existing pricing data.
begin;
set transaction isolation level repeatable read;
set local lock_timeout = '10s';
set local statement_timeout = '120s';

do $preflight$
declare
  writer pg_catalog.pg_proc%rowtype;
begin
  select * into writer
  from pg_catalog.pg_proc
  where oid = 'public.update_vendor_product_variant_price(uuid,numeric,numeric)'::pg_catalog.regprocedure;

  if not found
    or pg_catalog.pg_get_userbyid(writer.proowner) is distinct from 'postgres'
    or writer.prosecdef is distinct from true
    or writer.proconfig is distinct from array['search_path=""']::text[]
    or pg_catalog.md5(pg_catalog.replace(writer.prosrc, E'\r\n', E'\n'))
      is distinct from '2421dc6d682e5bd3a51b9b350a7e93ff'
    or pg_catalog.md5(pg_catalog.pg_get_functiondef(writer.oid))
      is distinct from 'b1b1a3800948907702931c7b5065f452'
    or writer.proacl::text is distinct from '{postgres=X/postgres,authenticated=X/postgres}'
    or not pg_catalog.has_function_privilege('authenticated', writer.oid, 'EXECUTE')
    or pg_catalog.has_function_privilege('anon', writer.oid, 'EXECUTE')
    or pg_catalog.has_function_privilege('service_role', writer.oid, 'EXECUTE')
  then
    raise exception 'VP-F6 containment preflight: expected activated writer changed.';
  end if;
end
$preflight$;

revoke execute on function
  public.update_vendor_product_variant_price(uuid, numeric, numeric)
  from authenticated;

do $postcondition$
declare
  writer pg_catalog.pg_proc%rowtype;
begin
  select * into writer
  from pg_catalog.pg_proc
  where oid = 'public.update_vendor_product_variant_price(uuid,numeric,numeric)'::pg_catalog.regprocedure;

  if not found
    or writer.proacl::text is distinct from '{postgres=X/postgres}'
    or pg_catalog.has_function_privilege('authenticated', writer.oid, 'EXECUTE')
    or pg_catalog.has_function_privilege('anon', writer.oid, 'EXECUTE')
    or pg_catalog.has_function_privilege('service_role', writer.oid, 'EXECUTE')
    or exists (
      select 1 from pg_catalog.aclexplode(writer.proacl) as acl
      where acl.grantee = 0 and acl.privilege_type = 'EXECUTE'
    )
    or pg_catalog.md5(pg_catalog.replace(writer.prosrc, E'\r\n', E'\n'))
      is distinct from '2421dc6d682e5bd3a51b9b350a7e93ff'
    or pg_catalog.md5(pg_catalog.pg_get_functiondef(writer.oid))
      is distinct from 'b1b1a3800948907702931c7b5065f452'
    or pg_catalog.has_column_privilege(
      'authenticated', 'public.product_variants', 'price_override', 'UPDATE')
  then
    raise exception 'VP-F6 containment postcondition: writer authority remains open.';
  end if;
end
$postcondition$;

commit;
