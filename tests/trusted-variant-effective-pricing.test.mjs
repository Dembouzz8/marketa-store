import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const historicalPath = "supabase/migrations/20261105084924_add_trusted_variant_order_construction.sql"
const migrationPath = "supabase/migrations/20261208155223_add_trusted_variant_effective_pricing.sql"
const historical = fs.readFileSync(path.join(root, historicalPath), "utf8").replace(/\r\n/gu, "\n")
const migration = fs.readFileSync(path.join(root, migrationPath), "utf8").replace(/\r\n/gu, "\n")

function section(source, start, end) {
  const begin = source.indexOf(start)
  assert.notEqual(begin, -1, `Missing ${start}`)
  const finish = source.indexOf(end, begin + start.length)
  assert.notEqual(finish, -1, `Missing ${end}`)
  return source.slice(begin, finish + end.length)
}

function replaceOnce(source, before, after) {
  assert.equal(source.split(before).length, 2, `Expected one occurrence of ${before}`)
  return source.replace(before, after)
}

const originalFunction = section(
  historical,
  "create function public.construct_trusted_checkout_order(",
  "$function$;"
)
const replacementFunction = section(
  migration,
  "create or replace function public.construct_trusted_checkout_order(",
  "$function$;"
)
const preflight = section(migration, "do $preflight$", "$preflight$;")
const postcondition = section(migration, "do $postcondition$", "$postcondition$;")

const maxKobo = 999_999_999_999n

/** Pure price model, independent of PostgreSQL execution. */
function parsePrice(value) {
  if (typeof value !== "string" || !/^(?:0|[1-9]\d*)(?:\.\d+)?$/u.test(value)) return null
  const [whole, decimals = ""] = value.split(".")
  if (decimals.length > 2 && /[1-9]/u.test(decimals.slice(2))) return null
  const kobo = BigInt(whole) * 100n + BigInt(decimals.slice(0, 2).padEnd(2, "0"))
  return kobo >= 1n && kobo <= maxKobo ? kobo : null
}

function effectiveKobo(parentPrice, selectedOverride) {
  if (parsePrice(parentPrice) === null) return null
  return parsePrice(selectedOverride ?? parentPrice)
}

function snapshot(unitKobo, quantity, feeBps) {
  const gross = unitKobo * BigInt(quantity)
  const fee = (gross * BigInt(feeBps) + 5_000n) / 10_000n
  return {
    unit_price: `${unitKobo / 100n}.${String(unitKobo % 100n).padStart(2, "0")}`,
    unit_amount_kobo: unitKobo,
    gross_amount_kobo: gross,
    platform_fee_bps: feeBps,
    platform_fee_amount_kobo: fee,
    vendor_net_amount_kobo: gross - fee,
    subtotal_kobo: gross,
  }
}

test("static: one transactional, ordered constructor replacement without business DML", () => {
  assert.match(migration, /^-- VP-C1:[^\n]*\n--[^\n]*\nbegin;\n/u)
  assert.match(migration, /set transaction isolation level repeatable read;/u)
  assert.match(migration, /\ncommit;\s*$/u)
  assert.equal((migration.match(/create or replace function public\.construct_trusted_checkout_order\(/gu) ?? []).length, 1)
  assert.doesNotMatch(migration.slice(0, migration.indexOf("create or replace function")), /\b(?:insert into|update|delete from) public\.(?:orders|order_items|products|product_variants)\b/iu)
  assert.doesNotMatch(migration.slice(migration.indexOf("$function$;")), /\b(?:insert into|update|delete from) public\.(?:orders|order_items|products|product_variants)\b/iu)
  assert.doesNotMatch(migration, /^(?:grant|revoke|alter table|drop function|create table)\b/imu)
})

test("static: preflight pins accepted VP-B1, nullable product state and production constructor fingerprint", () => {
  assert.match(preflight, /price_override', 'numeric', false/u)
  assert.match(preflight, /'public\.products', 'is_active', 'boolean', false/u)
  assert.match(preflight, /'public\.vendors', 'is_active', 'boolean', true/u)
  assert.match(preflight, /'public\.product_variants', 'is_active', 'boolean', true/u)
  assert.match(preflight, /product_variants_price_override_valid_check/u)
  assert.match(preflight, /constraint_record\.convalidated/u)
  assert.match(preflight, /8aee5f537944751cd6dce2cb17a81290/u)
  assert.match(preflight, /update_vendor_product_variant_price\(uuid,numeric,numeric\)/u)
  assert.match(preflight, /orders_financial_snapshot_bundle_check/u)
  assert.match(preflight, /order_items_financial_snapshot_bundle_check/u)
  assert.match(preflight, /trusted_order_item_insert_authorizations/u)
  assert.match(preflight, /order_items_foundation_variant_guard/u)
})

test("static: replacement body has only the reviewed price-resolution edits", () => {
  let expected = replaceOnce(
    originalFunction,
    "create function public.construct_trusted_checkout_order(",
    "create or replace function public.construct_trusted_checkout_order("
  )
  expected = replaceOnce(expected, "  total_kobo numeric := 0;\n", "  total_kobo numeric := 0;\n  effective_unit_price numeric;\n")
  expected = replaceOnce(expected, "  loop\n    select\n      product.id,", "  loop\n    effective_unit_price := null;\n\n    select\n      product.id,")
  expected = replaceOnce(expected, "      or product_record.price <= 0\n", "      or product_record.price <= 0\n      or product_record.price > 9999999999.99\n")
  expected = replaceOnce(
    expected,
    "          message = 'Ordinary checkout inventory is unavailable.';\n      end if;\n    else",
    "          message = 'Ordinary checkout inventory is unavailable.';\n      end if;\n      effective_unit_price := product_record.price;\n    else"
  )
  expected = replaceOnce(
    expected,
    "          message = 'Product variant mode is unsupported.';\n      end if;\n    end if;",
    "          message = 'Product variant mode is unsupported.';\n      end if;\n      effective_unit_price := coalesce(\n        variant_record.price_override,\n        product_record.price\n      );\n    end if;"
  )
  expected = replaceOnce(
    expected,
    "    unit_amount_kobo := (product_record.price * 100)::bigint;",
    "    if effective_unit_price is null\n      or effective_unit_price <= 0\n      or effective_unit_price > 9999999999.99\n      or effective_unit_price * 100 is distinct from\n        pg_catalog.trunc(effective_unit_price * 100)\n    then\n      raise exception using\n        errcode = '23514',\n        message = 'A checkout price is unavailable.';\n    end if;\n\n    unit_amount_kobo := (effective_unit_price * 100)::bigint;"
  )
  expected = replaceOnce(expected, "'unit_price', product_record.price::text", "'unit_price', effective_unit_price::text")
  assert.equal(replacementFunction, expected)
})

test("static: replay returns stored money before locks or fresh price resolution", () => {
  const replay = replacementFunction.indexOf("'already_constructed'::text")
  const vendors = replacementFunction.indexOf("perform vendor.id")
  const products = replacementFunction.indexOf("for share of product")
  const variants = replacementFunction.indexOf("for share of variant")
  const price = replacementFunction.indexOf("effective_unit_price := null")
  assert.ok(replay > 0 && replay < vendors && vendors < products && products < variants && variants < price)
  assert.match(replacementFunction, /existing_record\.total_amount_kobo,\s*existing_record\.item_count/u)
  assert.match(replacementFunction, /item\.value - array\[\s*'product_id', 'product_variant_id', 'quantity'\s*\]::text\[\]/u)
  assert.doesNotMatch(replacementFunction, /reviewed_price|stale_price|price_version/iu)
})

test("static: exact owned variant and complete option identity precede effective price", () => {
  const owned = replacementFunction.indexOf("and variant.vendor_id = product_record.vendor_id")
  const active = replacementFunction.indexOf("variant_record.is_active is distinct from true")
  const options = replacementFunction.indexOf("public.validate_order_item_variant_options_snapshot(")
  const resolved = replacementFunction.indexOf("variant_record.price_override")
  assert.ok(owned > 0 && owned < active && active < options && options < resolved)
  assert.match(replacementFunction, /variant_record\.stock < item_record\.quantity/u)
  assert.match(replacementFunction, /if not found\s+or variant_record\.is_active is distinct from true\s+or variant_record\.stock < item_record\.quantity/u)
  assert.match(replacementFunction, /where variant\.id = item_record\.product_variant_id\s+and variant\.product_id = item_record\.product_id\s+and variant\.vendor_id = product_record\.vendor_id/u)
  assert.match(replacementFunction, /if product_record\.variant_mode = 'none' then\s+raise exception using\s+errcode = '23514',\s+message = 'Variant checkout requires a variant product\.'/u)
  assert.match(replacementFunction, /axis_count not between 1 and 3/u)
  assert.match(replacementFunction, /persisted_signature is distinct from computed_signature/u)
  assert.doesNotMatch(replacementFunction, /category_code|option_price|axis_price/iu)
})

test("static: effective price drives both unit snapshots and existing downstream arithmetic", () => {
  const resolved = replacementFunction.indexOf("effective_unit_price := coalesce(")
  const validated = replacementFunction.indexOf("if effective_unit_price is null")
  const kobo = replacementFunction.indexOf("unit_amount_kobo := (effective_unit_price * 100)::bigint")
  const prepared = replacementFunction.indexOf("'unit_price', effective_unit_price::text")
  assert.ok(resolved > 0 && resolved < validated && validated < kobo && kobo < prepared)
  assert.match(replacementFunction, /gross_amount_kobo := unit_amount_kobo \* item_record\.quantity::bigint/u)
  assert.match(replacementFunction, /fee_bps := \(product_record\.platform_fee_pct \* 100\)::integer/u)
  assert.match(replacementFunction, /pg_catalog\.round\(\s*gross_amount_kobo::numeric \* fee_bps::numeric \/ 10000/u)
  assert.match(replacementFunction, /vendor_net_kobo := gross_amount_kobo - fee_amount_kobo/u)
  assert.match(replacementFunction, /total_kobo := total_kobo \+ gross_amount_kobo/u)
  assert.match(replacementFunction, /total_kobo > 999999999999/u)
  assert.match(replacementFunction, /product_record\.price > 9999999999\.99/u)
  assert.match(replacementFunction, /effective_unit_price > 9999999999\.99/u)
  assert.match(replacementFunction, /pg_catalog\.trunc\(effective_unit_price \* 100\)/u)
  assert.doesNotMatch(replacementFunction, /unit_amount_kobo := \(product_record\.price \* 100\)::bigint/u)
  assert.doesNotMatch(replacementFunction, /'unit_price', product_record\.price::text/u)
})

test("pure model: ordinary, legacy and one-to-three-axis option combinations resolve independently", () => {
  assert.equal(effectiveKobo("50000", null), 5_000_000n)
  for (const mode of ["size", "colour", "size_colour", "options"]) {
    assert.equal(effectiveKobo("50000", "65000"), 6_500_000n, mode)
    assert.equal(effectiveKobo("50000", null), 5_000_000n, mode)
    assert.equal(effectiveKobo("50000", "45000"), 4_500_000n, mode)
  }
  for (const axes of [1, 2, 3]) {
    const selected = { id: `combination-${axes}`, axisCount: axes, priceOverride: `${axes * 100}.25` }
    assert.equal(effectiveKobo("50000", selected.priceOverride), BigInt(axes * 10000 + 25))
  }
  assert.deepEqual(
    ["65000", "45000", null].map((override) => effectiveKobo("50000", override)),
    [6_500_000n, 4_500_000n, 5_000_000n]
  )
})

test("pure model: exact cent range rejects malformed, nonfinite and invalid parent values", () => {
  for (const value of ["0.01", "100", "100.25", "9999999999.99"]) {
    assert.notEqual(parsePrice(value), null, value)
  }
  for (const value of [null, "0", "-1", "0.001", "100.999", "10000000000", "NaN", "Infinity", "-Infinity"]) {
    assert.equal(parsePrice(value), null, String(value))
  }
  assert.equal(effectiveKobo("0", "65000"), null)
  assert.equal(effectiveKobo("NaN", "65000"), null)
  assert.equal(effectiveKobo("50000", "0.001"), null)
})

test("pure model: effective-price financial snapshots preserve fees, totals and line isolation", () => {
  assert.deepEqual(snapshot(effectiveKobo("50000", "65000"), 2, 500), {
    unit_price: "65000.00",
    unit_amount_kobo: 6_500_000n,
    gross_amount_kobo: 13_000_000n,
    platform_fee_bps: 500,
    platform_fee_amount_kobo: 650_000n,
    vendor_net_amount_kobo: 12_350_000n,
    subtotal_kobo: 13_000_000n,
  })
  const lines = [
    snapshot(effectiveKobo("100", null), 1, 500),
    snapshot(effectiveKobo("50000", "65000"), 2, 500),
    snapshot(effectiveKobo("50000", "45000"), 1, 750),
    snapshot(effectiveKobo("200", null), 3, 300),
  ]
  assert.deepEqual(lines.map((line) => line.unit_amount_kobo), [10_000n, 6_500_000n, 4_500_000n, 20_000n])
  const total = lines.reduce((sum, line) => sum + line.gross_amount_kobo, 0n)
  assert.equal(total, 17_570_000n)
  assert.ok(total <= maxKobo)
  assert.ok(snapshot(maxKobo, 2, 500).gross_amount_kobo > maxKobo)
})

test("static: constructor ACL, identity, purchase guard and dormant writer survive replacement", () => {
  assert.match(preflight, /constructor_record\.proacl/u)
  assert.match(postcondition, /marketa\.vp_c1\.constructor_oid/u)
  assert.match(postcondition, /marketa\.vp_c1\.constructor_acl/u)
  assert.match(postcondition, /procedure\.prosecdef/u)
  assert.match(postcondition, /array\['search_path=""'\]::text\[\]/u)
  assert.match(postcondition, /'service_role', constructor_record\.oid, 'EXECUTE'/u)
  for (const role of ["public", "anon", "authenticated", "service_role"]) {
    assert.match(preflight, new RegExp(`'${role}'`, "u"))
  }
  assert.match(postcondition, /product_variants_price_override_valid_check/u)
  assert.match(postcondition, /order_items_foundation_variant_guard/u)
  assert.match(postcondition, /update_vendor_product_variant_price\(uuid,numeric,numeric\)/u)
})
