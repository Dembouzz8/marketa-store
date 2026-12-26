import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import fs from "node:fs"
import test from "node:test"
import vm from "node:vm"
import ts from "typescript"

const read = (path) => fs.readFileSync(path, "utf8").replace(/\r\n/g, "\n")
const helperSource = read("src/lib/vendor/variant-pricing.ts")
const adapterSource = read("src/lib/vendor/variant-price-update.ts")
const migration = read("supabase/migrations/20261209102623_add_vendor_variant_price_read_contract.sql")
const predecessor = read("supabase/migrations/20261101211734_add_generalized_vendor_option_management.sql")
const b1 = read("supabase/migrations/20261208134322_add_variant_price_overrides.sql")
const types = read("src/types/index.ts")
const uuid = "11111111-1111-4111-8111-111111111111"
const productId = "22222222-2222-4222-8222-222222222222"
const vendorId = "33333333-3333-4333-8333-333333333333"

function load(source, file, mocks = {}) {
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const compiledModule = { exports: {} }
  vm.runInNewContext(output, {
    module: compiledModule,
    exports: compiledModule.exports,
    require(name) {
      if (name in mocks) return mocks[name]
      throw new Error(`Unexpected import ${name}`)
    },
  }, { filename: file })
  return compiledModule.exports
}
const pricing = load(helperSource, "variant-pricing.ts")
const adapter = load(adapterSource, "variant-price-update.ts", {
  "@/lib/vendor/variant-pricing": pricing,
})

function sourceFunction(sql, declaration) {
  const start = sql.indexOf(declaration)
  assert.notEqual(start, -1)
  const end = sql.indexOf("$function$;", start)
  assert.notEqual(end, -1)
  return sql.slice(start, end + "$function$;".length)
}

test("exact text prices, explicit inheritance, and bounds", () => {
  const cases = [
    ["0.01", 1], ["100", 10000], ["100.0", 10000],
    ["100.00", 10000], ["000100.00", 10000],
    [" 100.00 ", 10000], ["9999999999.99", 999999999999],
  ]
  for (const [input, kobo] of cases) {
    const parsed = pricing.parseVendorPriceText(input)
    assert.equal(parsed.kobo, kobo)
    assert.equal(pricing.vendorPriceToRpcNumeric(parsed), kobo / 100)
    assert.equal(pricing.parseStoredPriceOverride({ price_override: parsed.naira }).price.kobo, kobo)
  }
  for (const value of ["", " ", "0", "0.00", "-1", "+1", "1.001", "1e3", "1,000", "1 000", "1,00", ".01", "100.", "10000000000", "Infinity", "NaN"]) {
    assert.equal(pricing.parseVendorPriceText(value), null, value)
    assert.equal(pricing.parseVendorPriceChoice("custom", value), null, value)
  }
  assert.equal(pricing.parseVendorPriceChoice("inherit", "").price, null)
  assert.equal(pricing.parseStoredPriceOverride({}).valid, false)
  assert.equal(pricing.parseStoredPriceOverride({ price_override: null }).valid, true)
  for (const value of [0, -1, 1.001, Number.POSITIVE_INFINITY, "1e3", " 1", "9999999999.999", {}]) {
    assert.equal(pricing.parseStoredPriceOverride({ price_override: value }).valid, false)
  }
})

test("effective price retains explicit equal-to-parent override and fails closed", () => {
  const resolve = (parent, price_override) => pricing.resolveVendorCombinationPrice(parent, { price_override })
  assert.equal(resolve(100, null).effective.kobo, 10000)
  assert.equal(resolve(120, null).effective.kobo, 12000)
  for (const amount of [80, 100, 150]) {
    assert.equal(resolve(100, amount).effective.kobo, amount * 100)
    assert.equal(resolve(120, amount).effective.kobo, amount * 100)
    assert.equal(resolve(100, amount).source, "custom")
  }
  assert.equal(pricing.resolveVendorCombinationPrice(100, {}).valid, false)
  assert.equal(resolve(100, 0).valid, false)
  assert.equal(resolve(0, null).valid, false)
})

test("basic and option pricing overlays reject missing or malformed monetary fields", () => {
  const basic = { id: uuid, product_id: productId, vendor_id: vendorId, size: "M", colour: null,
    size_normalized: "m", colour_normalized: null, stock: 2, stock_version: 5,
    is_active: true, created_at: "2026-01-01", updated_at: "2026-01-01", price_override: null }
  assert.equal(pricing.parsePricedBasicVariants([basic], productId, vendorId)[0].price_override, null)
  assert.equal(pricing.parsePricedBasicVariants([{ ...basic, price_override: 0.01 }], productId, vendorId)[0].price_override, 0.01)
  assert.equal(pricing.parsePricedBasicVariants([{ ...basic, vendor_id: uuid }], productId, vendorId), null)
  assert.equal(pricing.parsePricedBasicVariants([{ ...basic, price_override: "oops" }], productId, vendorId), null)
  const withoutPrice = { ...basic }; delete withoutPrice.price_override
  assert.equal(pricing.parsePricedBasicVariants([withoutPrice], productId, vendorId), null)
  assert.equal(pricing.parsePricedBasicVariants([basic, { ...basic, id: uuid.toUpperCase() }], productId, vendorId), null)
  assert.equal(pricing.parsePricedBasicVariants([{ ...basic, stock_version: -1 }], productId, vendorId), null)

  const config = { product_id: productId, category_code: "fashion", variant_mode: "options", is_active: true,
    parent_stock: 0, axes: [{ id: uuid, values: [] }], variants: [{ id: uuid, stock: 2, stock_version: 5, is_active: true, selected_value_ids: [uuid] }] }
  const raw = { ...config, variants: [{ ...config.variants[0], price_override: null }] }
  assert.equal(pricing.attachPricedOptionVariants(config, raw).variants[0].price_override, null)
  raw.variants[0].price_override = 35.5
  assert.equal(pricing.attachPricedOptionVariants(config, raw).variants[0].price_override, 35.5)
  delete raw.variants[0].price_override
  assert.equal(pricing.attachPricedOptionVariants(config, raw), null)
  raw.variants[0].price_override = 35.5
  raw.variants[0].id = vendorId
  assert.equal(pricing.attachPricedOptionVariants(config, raw), null)
  raw.variants[0].id = uuid
  raw.variants[0].stock_version = 6
  assert.equal(pricing.attachPricedOptionVariants(config, raw), null)
})

function clientFor(data, error = null) {
  const calls = []
  return { calls, rpc: async (name, args) => { calls.push({ name, args }); return { data, error } } }
}
const stored = (value) => pricing.parseStoredPriceOverride({ price_override: value })
const custom = (value) => pricing.parseVendorPriceChoice("custom", String(value))
const row = (outcome, result_price_override, variant_id = uuid) => ({ outcome, variant_id, result_price_override })

test("adapter submits exact nullable CAS arguments and confirms only matching success", async () => {
  assert.match(uuid, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
  for (const [expected, desired, result, want] of [
    [null, custom(30000), row("updated", 30000), [30000, null]],
    [30000, custom(35000), row("updated", 35000), [35000, 30000]],
    [35000, pricing.parseVendorPriceChoice("inherit"), row("updated", null), [null, 35000]],
    [100, custom(100), row("no_change", 100), [100, 100]],
  ]) {
    assert.equal(stored(expected).valid, true)
    if (desired.mode === "custom") assert.notEqual(pricing.vendorPriceToRpcNumeric(desired.price), null)
    const client = clientFor([result])
    const response = await adapter.updateVendorVariantPrice(client, uuid, stored(expected), desired)
    assert.equal(client.calls.length, 1, JSON.stringify({ expected, desired, response }))
    assert.equal(response.status, "confirmed", JSON.stringify({ expected, desired, response }))
    assert.equal(client.calls.length, 1)
    assert.equal(client.calls[0].name, "update_vendor_product_variant_price")
    assert.deepEqual({ ...client.calls[0].args }, {
      p_variant_id: uuid, p_price_override: want[0], p_expected_price_override: want[1],
    })
  }
})

test("conflict keeps draft separate; controlled failures and uncertainty are distinct", async () => {
  const desired = custom(32000)
  const conflict = await adapter.updateVendorVariantPrice(clientFor([row("conflict", 35000)]), uuid, stored(30000), desired)
  assert.equal(conflict.status, "conflict", JSON.stringify({ desired, conflict }))
  assert.equal(conflict.storedPriceOverride, 35000)
  assert.equal(conflict.desired, desired)
  for (const outcome of ["invalid_input", "access_denied", "not_found", "operation_failed", "invalid_state"]) {
    const id = outcome === "invalid_state" ? uuid : null
    const result = await adapter.updateVendorVariantPrice(clientFor([row(outcome, null, id)]), uuid, stored(null), desired)
    assert.equal(result.status, "rejected", outcome)
    assert.equal(result.outcome, outcome)
  }
  for (const data of [null, [], [row("unknown", null)], [row("updated", 30000)], [row("updated", 32000, productId)],
    [row("no_change", 32000)],
    [{ outcome: "updated", variant_id: uuid }], [row("conflict", "bad")], [row("invalid_state", null, null)]]) {
    assert.equal((await adapter.updateVendorVariantPrice(clientFor(data), uuid, stored(null), desired)).status, "uncertain")
  }
  assert.equal((await adapter.updateVendorVariantPrice(clientFor([row("updated", 32000)], { code: "42501" }), uuid, stored(null), desired)).status, "uncertain")
  let attempts = 0
  const thrown = { rpc: async () => { attempts++; throw Error("transport") } }
  assert.equal((await adapter.updateVendorVariantPrice(thrown, uuid, stored(null), desired)).status, "uncertain")
  assert.equal(attempts, 1)
})

test("malformed runtime price objects and modes are controlled without an RPC", async () => {
  for (const bad of [null, undefined, 1, "5", [], {}, { kobo: 100 },
    { naira: 1 }, { kobo: NaN, naira: 1 }, { kobo: 100, naira: Infinity },
    { kobo: 101, naira: 1 }, { kobo: 100.5, naira: 1.005 }]) {
    assert.equal(pricing.vendorPriceToRpcNumeric(bad), null)
    if (bad !== null) {
      const expectedClient = clientFor([row("updated", 1)])
      assert.equal((await adapter.updateVendorVariantPrice(expectedClient, uuid,
        { valid: true, price: bad }, custom(1))).outcome, "invalid_input")
      assert.equal(expectedClient.calls.length, 0)
    }
    const desiredClient = clientFor([row("updated", 1)])
    assert.equal((await adapter.updateVendorVariantPrice(desiredClient, uuid,
      stored(null), { mode: "custom", price: bad })).outcome, "invalid_input")
    assert.equal(desiredClient.calls.length, 0)
  }
  for (const bad of [null, undefined, [], {}, { mode: "inherit" },
    { mode: "inherit", price: custom(1).price }, { mode: "custom", price: null },
    { mode: "other", price: null }]) {
    const client = clientFor([])
    assert.equal((await adapter.updateVendorVariantPrice(client, uuid, stored(null), bad)).outcome, "invalid_input")
    assert.equal(client.calls.length, 0)
  }
})

test("malformed RPC envelopes remain uncertain without automatic retry", async () => {
  for (const response of [null, undefined, [], 1, {}, { data: [row("updated", 1)] },
    { error: null }, { data: null, error: null },
    { data: [row("unknown", null)], error: null }]) {
    let calls = 0
    const client = { rpc: async () => { calls++; return response } }
    assert.equal((await adapter.updateVendorVariantPrice(client, uuid, stored(null), custom(1))).status, "uncertain")
    assert.equal(calls, 1)
  }
  const conflict = await adapter.updateVendorVariantPrice(clientFor([row("conflict", null)]), uuid, stored(1), custom(2))
  assert.equal(conflict.status, "conflict")
  assert.equal(conflict.storedPriceOverride, null)
})

test("replacement is a one-field change to the full latest RPC body", () => {
  const oldFunction = sourceFunction(predecessor, "create function public.get_vendor_product_option_configuration(")
  const newFunction = sourceFunction(migration, "create or replace function public.get_vendor_product_option_configuration(")
  const expected = oldFunction.replace("create function", "create or replace function")
    .replace("        'stock', variant.stock,", "        'stock', variant.stock,\n        'price_override', variant.price_override,")
  assert.equal(newFunction, expected)
  const body = (definition) => definition.slice(
    definition.indexOf("as $function$") + "as $function$".length,
    definition.lastIndexOf("$function$;")
  )
  for (const definition of [oldFunction, newFunction]) {
    const digest = createHash("md5").update(body(definition)).digest("hex")
    assert.match(migration, new RegExp(digest))
  }
  assert.match(migration, /pg_catalog\.md5\(pg_catalog\.replace\(p\.prosrc/)
  assert.match(migration, /p\.oid::text = pg_catalog\.current_setting\('marketa\.vpd1_read_function_oid'\)/)
  assert.match(migration, /has_function_privilege\('authenticated', function_oid, 'EXECUTE'\)/)
  assert.doesNotMatch(migration, /grant execute|grant (select|update|insert)/i)
  assert.match(migration, /'price_override', variant\.price_override/)
  assert.match(migration, /begin;[\s\S]*commit;/)
})

test("accepted sources, signatures, and dormant authority remain protected", () => {
  // VP-F5B corrected the migration before application; VP-F5A.1 added the accepted checkout pause gate.
  // These are the byte hashes in the reviewed 3b081c4 release and its unchanged descendants.
  const hashes = [
    ["supabase/migrations/20261208134322_add_variant_price_overrides.sql", "81f7fe75093548cfb3673a101b238772b31ff93f0b75729a0d50a837893a52ba"],
    ["supabase/migrations/20261208155223_add_trusted_variant_effective_pricing.sql", "f7c94781d2f5359bf558471c9616604646c70d0a9617fa868c0df790c164275f"],
    ["supabase/migrations/20261208202113_add_trusted_checkout_reviewed_price_protection.sql", "fceb3efed3937a604001b97e5f46b134c0b725dd6a277058d321d33c93159a32"],
    ["supabase/functions/handle-checkout/index.ts", "c7df456d2e741d98e559a7327b95bed440b9c896e6d55aec2b02073aa7fbb53a"],
  ]
  for (const [file, hash] of hashes) {
    assert.equal(createHash("sha256").update(fs.readFileSync(file)).digest("hex"), hash)
  }
  assert.match(b1, /create function public\.update_vendor_product_variant_price\(\s*p_variant_id uuid,\s*p_price_override numeric,\s*p_expected_price_override numeric/)
  assert.match(b1, /revoke all privileges on function[\s\S]*public\.update_vendor_product_variant_price\(uuid, numeric, numeric\)/)
  assert.match(types, /interface PricedProductVariant extends ProductVariant[\s\S]*price_override: number \| null/)
  assert.match(types, /interface PricedVendorProductOptionVariant extends VendorProductOptionVariant[\s\S]*price_override: number \| null/)
  assert.match(types, /ReviewedCheckoutRequestItem/)
  assert.match(types, /PRICE_CHANGED/)
  assert.match(types, /REVIEWED_PRICE_REQUIRED/)
  assert.match(types, /total_amount_kobo/)
  assert.doesNotMatch(adapterSource, /\.from\("product_variants"\)|service_role|stock_version/)
})
