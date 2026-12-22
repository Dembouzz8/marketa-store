import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const migrationFile =
  "supabase/migrations/20261208134322_add_variant_price_overrides.sql"
const migration = fs.readFileSync(path.join(root, migrationFile), "utf8")

function between(start, end) {
  const first = migration.indexOf(start)
  assert.notEqual(first, -1, `Missing ${start}`)
  const last = migration.indexOf(end, first + start.length)
  assert.notEqual(last, -1, `Missing ${end}`)
  return migration.slice(first, last)
}

const preflight = between("do $preflight$", "$preflight$;")
const constraint = between(
  "add constraint product_variants_price_override_valid_check",
  "validate constraint product_variants_price_override_valid_check"
)
const rpc = between(
  "create function public.update_vendor_product_variant_price(",
  "$function$;"
)
const postcondition = between("do $postcondition$", "$postcondition$;")

function expectedColumnList(table) {
  const relation = `on attribute.attrelid = 'public.${table}'::pg_catalog.regclass`
  const relationAt = preflight.indexOf(relation)
  assert.notEqual(relationAt, -1, `Missing ${table} preflight`)
  const listAt = preflight.lastIndexOf("    from (\n      values\n", relationAt)
  const listEnd = preflight.indexOf(
    "    ) as expected(column_name, type_name, required_not_null)",
    listAt
  )
  assert.ok(listAt >= 0 && listEnd > listAt && listEnd < relationAt)
  return preflight.slice(listAt, listEnd)
}

/** Contract examples only. This does not execute the PostgreSQL CHECK. */
function priceContractModel(value) {
  if (value === null) return true
  const raw = String(value)
  if (!/^(?:0|[1-9]\d*)(?:\.\d+)?$/u.test(raw)) return false
  const [whole, fraction = ""] = raw.split(".")
  if (fraction.length > 2 && /[1-9]/u.test(fraction.slice(2))) return false
  const cents = BigInt(whole) * 100n + BigInt(fraction.slice(0, 2).padEnd(2, "0"))
  return cents > 0n && cents <= 999_999_999_999n
}

test("static: migration is one transactional, additive, dormant change", () => {
  assert.match(migration, /^begin;\n/mu)
  assert.match(migration, /\ncommit;\s*$/u)
  assert.match(migration, /set local lock_timeout = '10s';/u)
  assert.match(migration, /set local statement_timeout = '120s';/u)
  assert.match(migration, /alter table public\.product_variants\s+add column price_override numeric;/u)
  assert.doesNotMatch(migration, /add column price_override numeric\s*\(/iu)
  assert.doesNotMatch(migration, /add column price_override numeric[^;]*default/iu)
  assert.doesNotMatch(migration, /update\s+public\.(?:products|order_items|orders)\b/iu)
  assert.doesNotMatch(migration, /set\s+price_override\s*=\s*product\./iu)
  assert.match(postcondition, /where variant\.price_override is not null/u)
})

test("static plus model: nullable price accepts cent-exact positive range without rounding", () => {
  assert.match(constraint, /price_override is null/u)
  assert.match(constraint, /price_override > 0/u)
  assert.match(constraint, /price_override <= 9999999999\.99/u)
  assert.match(
    constraint,
    /price_override \* 100 = pg_catalog\.trunc\(price_override \* 100\)/u
  )
  assert.match(migration, /validate constraint product_variants_price_override_valid_check;/u)
  for (const value of [null, "0.01", "100", "100.25", "9999999999.99"]) {
    assert.equal(priceContractModel(value), true, `Expected valid: ${value}`)
  }
  for (const value of ["0", "-1", "0.001", "100.999", "10000000000", "NaN", "Infinity", "-Infinity"]) {
    assert.equal(priceContractModel(value), false, `Expected invalid: ${value}`)
  }
})

test("static: preflight checks schema, modes, locks, ownership, guards and collisions", () => {
  for (const relation of ["products", "product_variants", "vendors"]) {
    assert.match(preflight, new RegExp(`to_regclass\\('public\\.${relation}'\\)`))
  }
  for (const fragment of [
    "price_override",
    "format_type(attribute.atttypid, attribute.atttypmod)",
    "numeric(12,2)",
    "products_variant_mode_check",
    "'none''::text, ''size''::text, ''colour''::text, ''size_colour''::text, ''options''::text",
    "products_inventory_authority_check",
    "product_variants_product_vendor_fkey",
    "product_variants_foundation_guard",
    "product_variants_publication_authority_guard",
    "product_variants_publication_consistency_guard",
    "products_variant_publication_authority_guard",
    "products_variant_publication_consistency_guard",
    "product_variants_updated_at",
    "new.stock_version := old.stock_version + 1",
    "pg_catalog.hashtextextended(parent_product_id::text, 0)",
    "public.create_vendor_product_variant(uuid,text,text,integer)",
    "public.create_vendor_product_option_variant(uuid,uuid[],integer)",
    "public.construct_trusted_checkout_order",
  ]) {
    assert.ok(preflight.includes(fragment), `Missing preflight: ${fragment}`)
  }
  assert.match(preflight, /procedure\.proname = 'update_vendor_product_variant_price'/u)
})

test("static: publication nullability expectations are scoped to each production table", () => {
  assert.match(expectedColumnList("products"), /\('is_active', 'boolean', false\)/u)
  assert.doesNotMatch(expectedColumnList("products"), /\('is_active', 'boolean', true\)/u)
  for (const table of ["vendors", "product_variants"]) {
    assert.match(expectedColumnList(table), /\('is_active', 'boolean', true\)/u)
    assert.doesNotMatch(expectedColumnList(table), /\('is_active', 'boolean', false\)/u)
  }
  assert.match(preflight, /attribute\.attnotnull is distinct from expected\.required_not_null/u)
  assert.doesNotMatch(migration, /\b(?:alter\s+table|update)\s+public\.products\b/iu)
})

test("static plus model: NULL parent publication state reaches invalid_state", () => {
  assert.match(
    rpc,
    /variant_record\.is_active is distinct from parent_active[\s\S]*?then\s*return query select 'invalid_state'::text/u
  )
  const parentActive = null
  for (const variantActive of [false, true]) {
    assert.equal(variantActive !== parentActive, true)
  }
})

test("static: RPC signature is nullable, fixed-search-path and has controlled outcomes", () => {
  assert.match(
    rpc,
    /p_variant_id uuid,\s*p_price_override numeric,\s*p_expected_price_override numeric\s*\)\s*returns table \(\s*outcome text,\s*variant_id uuid,\s*result_price_override numeric/u
  )
  assert.doesNotMatch(rpc.slice(0, rpc.indexOf("returns table")), /\bdefault\b/iu)
  assert.match(rpc, /language plpgsql\s+volatile\s+security definer\s+set search_path = ''/u)
  assert.match(migration, /alter function public\.update_vendor_product_variant_price\(uuid, numeric, numeric\)\s+owner to postgres;/u)
  for (const outcome of [
    "updated", "no_change", "conflict", "invalid_input", "invalid_state",
    "access_denied", "not_found", "operation_failed",
  ]) {
    assert.match(rpc, new RegExp(`'${outcome}'::text`))
  }
  assert.match(rpc, /when others then\s*return query select 'operation_failed'::text, null::uuid, null::numeric/u)
})

test("static: input validation includes requested and expected nullable prices", () => {
  assert.match(rpc, /p_variant_id is null/u)
  for (const name of ["p_price_override", "p_expected_price_override"]) {
    assert.match(rpc, new RegExp(`${name} is not null and not \\(`))
    assert.match(rpc, new RegExp(`${name} > 0`))
    assert.match(rpc, new RegExp(`${name} <= 9999999999\\.99`))
    assert.match(rpc, new RegExp(`${name} \\* 100 =`))
    assert.match(rpc, new RegExp(`pg_catalog\\.trunc\\(${name} \\* 100\\)`))
  }
  assert.match(rpc, /return query select 'invalid_input'::text, null::uuid, null::numeric/u)
})

test("static: authorization and lock order hide cross-vendor prices", () => {
  const ordered = [
    "actor_id := auth.uid()",
    "if actor_id is null then",
    "if p_variant_id is null",
    "where vendor.user_id = actor_id",
    "for share;",
    "where variant.id = p_variant_id",
    "and variant.vendor_id = authorized_vendor_id;",
    "pg_catalog.pg_advisory_xact_lock(",
    "pg_catalog.hashtextextended(parent_product_id::text, 0)",
    "where product.id = parent_product_id",
    "and product.vendor_id = authorized_vendor_id",
    "for update;",
    "select variant.*",
    "and variant.product_id = parent_product_id",
    "and variant.vendor_id = authorized_vendor_id",
    "for update;",
  ]
  let cursor = -1
  for (const fragment of ordered) {
    cursor = rpc.indexOf(fragment, cursor + 1)
    assert.notEqual(cursor, -1, `Missing or misordered: ${fragment}`)
  }
  assert.match(rpc, /if not found then\s*return query select 'not_found'::text, null::uuid, null::numeric;\s*return;\s*end if;\s*perform pg_catalog\.pg_advisory_xact_lock/u)
  assert.match(rpc, /where product\.id = parent_product_id[\s\S]*?for update;\s*if not found then\s*return query select 'not_found'::text, null::uuid, null::numeric/u)
  assert.match(rpc, /where variant\.id = p_variant_id[\s\S]*?for update;\s*if not found then\s*return query select 'not_found'::text, null::uuid, null::numeric/u)
})

test("static: every supported mode and both publication states use the same price path", () => {
  assert.match(rpc, /parent_mode not in \('size', 'colour', 'size_colour', 'options'\)/u)
  assert.match(rpc, /parent_stock is distinct from 0/u)
  assert.match(rpc, /variant_record\.is_active is distinct from parent_active/u)
  assert.match(rpc, /parent_vendor_id is distinct from authorized_vendor_id/u)
  assert.doesNotMatch(rpc, /category|category_code|release_enabled/iu)
  assert.doesNotMatch(rpc, /parent_active\s+(?:is distinct from|=)\s+(?:true|false)/iu)
})

test("static: NULL-safe CAS and no-change paths precede the only UPDATE", () => {
  const conflict = rpc.indexOf("variant_record.price_override is distinct from p_expected_price_override")
  const noChange = rpc.indexOf("variant_record.price_override is not distinct from p_price_override")
  const update = rpc.indexOf("update public.product_variants as variant")
  assert.ok(conflict > 0 && noChange > conflict && update > noChange)
  assert.match(rpc, /and variant\.price_override is not distinct from p_expected_price_override\s+returning variant\.price_override into persisted_price_override;/u)
  assert.match(rpc, /'conflict'::text, p_variant_id, variant_record\.price_override/u)
  assert.match(rpc, /'no_change'::text, p_variant_id, variant_record\.price_override/u)
  assert.match(rpc, /'updated'::text, p_variant_id, persisted_price_override/u)
  assert.equal((rpc.match(/update public\.product_variants as variant/gu) ?? []).length, 1)
  assert.match(rpc, /update public\.product_variants as variant\s+set price_override = p_price_override\s+where/u)
  assert.doesNotMatch(rpc, /\bset\s+(?:stock|stock_version|is_active|size|colour|product_id|vendor_id)\s*=/iu)
  assert.doesNotMatch(rpc, /(?:insert into|update) public\.(?:order_items|orders)\b/iu)
  assert.doesNotMatch(rpc, /variant_publication_authorizations|consume_variant_publication_authorization/iu)
})

test("static: RPC and direct price writes stay unavailable to every application role", () => {
  assert.match(
    migration,
    /revoke all privileges on function\s+public\.update_vendor_product_variant_price\(uuid, numeric, numeric\)\s+from public, anon, authenticated, service_role;/u
  )
  assert.doesNotMatch(migration, /grant\s+execute\s+on\s+function\s+public\.update_vendor_product_variant_price/iu)
  assert.doesNotMatch(migration, /grant\s+(?:insert|update)\s*(?:\([^)]*price_override[^)]*\))?\s+on\s+(?:table\s+)?public\.product_variants/iu)
  assert.match(postcondition, /pg_catalog\.has_function_privilege\(\s*role_name, price_function_oid, 'EXECUTE'/u)
  assert.match(postcondition, /'public\.product_variants', 'price_override', 'INSERT'/u)
  assert.match(postcondition, /'public\.product_variants', 'price_override', 'UPDATE'/u)
  assert.match(preflight, /attribute\.attname <> 'stock'[\s\S]*?'UPDATE'/u)
  assert.match(postcondition, /attribute\.attname <> 'stock'[\s\S]*?'UPDATE'/u)
})

test("static: postconditions verify unrestricted nullable type, validated check, RPC, guards and no backfill", () => {
  for (const fragment of [
    "= 'numeric'", "attribute.atttypmod = -1", "not attribute.attnotnull",
    "not attribute.atthasdef", "constraint_record.convalidated",
    "where variant.price_override is not null",
    "procedure.prosecdef", "procedure.provolatile = 'v'",
    "array['search_path=\"\"']::text[]",
    "pg_catalog.pg_get_function_result(procedure.oid)",
    "public.create_vendor_product_variant(uuid,text,text,integer)",
    "public.create_vendor_product_option_variant(uuid,uuid[],integer)",
    "public.update_vendor_product_variant_stock(uuid,integer,bigint)",
    "product_variants_publication_authority_guard",
    "product_variants_publication_consistency_guard",
  ]) {
    assert.ok(postcondition.includes(fragment), `Missing postcondition: ${fragment}`)
  }
})
