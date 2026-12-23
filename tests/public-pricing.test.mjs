import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import vm from "node:vm"
import ts from "typescript"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const read = (name) => fs.readFileSync(path.join(root, name), "utf8").replace(/\r\n/gu, "\n")
const url = (source) => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`
const compile = (name) => ts.transpileModule(read(name), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText
const structuralUrl = url(compile("src/lib/public-product-variants.ts"))
const pricing = await import(url(compile("src/lib/public-pricing.ts")
  .replace("@/lib/public-product-variants", structuralUrl)))
const migration = read("supabase/migrations/20261209204708_add_public_variant_pricing_projection.sql")
const predecessor = read("supabase/migrations/20261106105539_add_public_product_variant_projection.sql")

function loadCommonJs(source, mocks = {}) {
  const output = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText
  const loaded = { exports: {} }
  vm.runInNewContext(output, {
    module: loaded, exports: loaded.exports,
    require(name) {
      if (name in mocks) return mocks[name]
      throw new Error(`Unexpected module: ${name}`)
    },
  })
  return loaded.exports
}
const structural = loadCommonJs(read("src/lib/public-product-variants.ts"))
const cartModel = loadCommonJs(read("src/lib/cart-model.ts"), {
  "@/lib/public-product-variants": structural,
  "@/lib/public-pricing": pricing,
})
const jsx = (type, props) => ({ type, props: props ?? {} })

function deferred() {
  let resolve
  const promise = new Promise((settle) => { resolve = settle })
  return { promise, resolve }
}

function cardAction(product) {
  const added = [], toasts = []
  const outcome = deferred()
  const card = loadCommonJs(`${read("src/components/product-card.tsx")}\nexport { OrdinaryProductCardAction as testAction }`, {
    "react/jsx-runtime": { jsx, jsxs: jsx },
    react: { useMemo: (factory) => factory(), useRef: (current) => ({ current }),
      useLayoutEffect: (effect) => { effect() } },
    "framer-motion": { motion: { div: "motion.div" } },
    "lucide-react": { MapPin: "map-pin", Plus: "plus" },
    "next/link": { __esModule: true, default: "link" },
    "@/components/product-image": { ProductImage: "product-image" },
    "@/components/ui/button": { Button: "button" },
    "@/components/ui/use-toast": { toast: (value) => toasts.push(value) },
    "@/lib/cart-model": cartModel,
    "@/lib/public-pricing": pricing,
    "@/lib/storefront-availability": { getStockAvailabilityLabel: () => "In Stock",
      getStorefrontAvailableStock: (value) => value.stock },
    "@/lib/store": { useCartStore: (selector) => selector({ resolveConflictingAddition: () => "invalid", addItem: (item) => {
      added.push(item)
      return outcome.promise
    } }) },
    "@/lib/utils": { cn: (...values) => values.filter(Boolean).join(" "),
      getProductImage: () => "/placeholder.jpg" },
  })
  const button = card.testAction({ product })
  return {
    button, added, toasts,
    async settleAdd(result) {
      outcome.resolve(result)
      // The ordinary applied/not_ready paths have one await. Its continuation
      // is queued before this barrier, even though onClick returns no promise.
      await new Promise((resolve) => queueMicrotask(resolve))
    },
  }
}

const productId = "11111111-1111-4111-8111-111111111111"
const axisId = "22222222-2222-4222-8222-222222222222"
const valueA = "33333333-3333-4333-8333-333333333333"
const valueB = "44444444-4444-4444-8444-444444444444"
const variantA = "55555555-5555-4555-8555-555555555555"
const variantB = "66666666-6666-4666-8666-666666666666"

function storefront(overrides = {}) {
  return {
    variant_mode: "none", price: 85, stock: 4, available_stock: 4,
    has_in_stock_combination: false,
    catalogue_min_amount_kobo: 8500, catalogue_max_amount_kobo: 8500,
    ...overrides,
  }
}

function projection(mode = "size") {
  return {
    product_id: productId, variant_mode: mode,
    axes: [{ id: axisId, label: mode === "colour" ? "Colour" : "Size", position: 1,
      values: [
        { id: valueA, label: "Small", position: 0, swatch_hex: null },
        { id: valueB, label: "Large", position: 1, swatch_hex: null },
      ] }],
    combinations: [
      { variant_id: variantA, stock: 3, unit_amount_kobo: 15000,
        selections: [{ axis_id: axisId, value_id: valueA }] },
      { variant_id: variantB, stock: 0, unit_amount_kobo: 7500,
        selections: [{ axis_id: axisId, value_id: valueB }] },
    ],
  }
}

test("exact public money parser accepts PostgreSQL representations and bounds", () => {
  for (const [value, expected] of [[1, 1], ["1", 1], [999999999999, 999999999999]]) {
    assert.equal(pricing.parsePublicKobo(value), expected)
  }
  for (const value of [0, -1, 1.5, 1e12, Infinity, NaN, true, "", " ", "01", "1.5", "1e2"]) {
    assert.equal(pricing.parsePublicKobo(value), null, String(value))
  }
  for (const [value, expected] of [["0.01", 1], ["1500.50", 150050], [9999999999.99, 999999999999]]) {
    assert.equal(pricing.parsePublicNaira(value), expected)
  }
  for (const value of [0, -1, true, "", " ", "1.001", "1e3", "10000000000", Infinity]) {
    assert.equal(pricing.parsePublicNaira(value), null, String(value))
  }
  assert.equal(pricing.parsePublicNaira("0", true), 0)
})

test("ordinary and variant catalogue prices fail closed and preserve fractional kobo", () => {
  assert.equal(pricing.cataloguePriceLabel(storefront()), "₦85")
  assert.equal(pricing.cataloguePriceLabel(storefront({ price: 1500.5,
    catalogue_min_amount_kobo: "150050", catalogue_max_amount_kobo: "150050" })), "₦1,500.50")
  assert.equal(pricing.cataloguePriceLabel(storefront({ stock: 0, available_stock: 0 })), "₦85")
  assert.equal(pricing.cataloguePriceLabel(storefront({ price: null })), "Price unavailable")
  assert.equal(pricing.cataloguePriceLabel(storefront({ catalogue_min_amount_kobo: null })), "Price unavailable")
  const variant = storefront({ variant_mode: "size", stock: 0, available_stock: 3,
    has_in_stock_combination: true, catalogue_min_amount_kobo: 15000,
    catalogue_max_amount_kobo: 30000 })
  assert.equal(pricing.cataloguePriceLabel(variant), "From ₦150")
  assert.equal(pricing.cataloguePriceLabel({ ...variant, catalogue_max_amount_kobo: 15000 }), "₦150")
  for (const mode of ["size", "colour", "size_colour", "options"]) {
    assert.equal(pricing.cataloguePriceLabel({ ...variant, variant_mode: mode }), "From ₦150")
  }
  assert.equal(pricing.cataloguePriceLabel({ ...variant, stock: 1 }), "Price unavailable")
  assert.equal(pricing.cataloguePriceLabel({ ...variant, catalogue_min_amount_kobo: null,
    catalogue_max_amount_kobo: null }), "Price unavailable")
  assert.equal(pricing.cataloguePriceLabel({ ...variant, available_stock: 0,
    has_in_stock_combination: false, catalogue_min_amount_kobo: null,
    catalogue_max_amount_kobo: null }), "Out of stock")
  for (const malformed of [
    { catalogue_min_amount_kobo: 30000, catalogue_max_amount_kobo: 15000 },
    { catalogue_min_amount_kobo: 0 },
    { catalogue_max_amount_kobo: undefined },
    { catalogue_min_amount_kobo: "" },
    { catalogue_min_amount_kobo: true },
  ]) assert.equal(pricing.cataloguePriceLabel({ ...variant, ...malformed }), "Price unavailable")
})

test("available variant prices require a valid parent under the checkout monetary contract", () => {
  const variant = storefront({ variant_mode: "options", price: 0, stock: 0,
    available_stock: 2, has_in_stock_combination: true,
    catalogue_min_amount_kobo: 100000, catalogue_max_amount_kobo: 120000 })
  for (const price of [0, -1, undefined, null, Infinity, NaN, 1.001, 10000000000]) {
    assert.equal(pricing.cataloguePriceLabel({ ...variant, price }), "Price unavailable", String(price))
  }
  for (const price of [0.01, 9999999999.99]) {
    assert.equal(pricing.cataloguePriceLabel({ ...variant, price }), "From ₦1,000", String(price))
  }
  assert.equal(pricing.cataloguePriceLabel({ ...variant, price: 0, available_stock: 0,
    has_in_stock_combination: false, catalogue_min_amount_kobo: null,
    catalogue_max_amount_kobo: null }), "Out of stock")
})

test("variant price labels use available bounds for inherited, custom, and mixed prices", () => {
  const variant = storefront({ variant_mode: "size", price: 200, stock: 0,
    available_stock: 5, has_in_stock_combination: true })
  for (const [min, max, expected] of [
    [20000, 20000, "₦200"], // inherited or explicit equal custom
    [10000, 30000, "From ₦100"], // mixed, custom below and above base
    [10000, 12000, "From ₦100"], // all custom
    [20000, 30000, "From ₦200"], // cheaper combination sold out
    [1, 1, "₦0.01"],
    [999999999999, 999999999999, "₦9,999,999,999.99"],
  ]) {
    assert.equal(pricing.cataloguePriceLabel({ ...variant,
      catalogue_min_amount_kobo: min, catalogue_max_amount_kobo: max }), expected)
  }
  assert.equal(pricing.cataloguePriceLabel({ ...variant, available_stock: 0,
    has_in_stock_combination: false, catalogue_min_amount_kobo: null,
    catalogue_max_amount_kobo: null }), "Out of stock")
})

test("ordinary card blocks invalid public money in both disabled state and direct callback", async () => {
  const base = { id: productId, name: "Test", images: [], variant_mode: "none",
    stock: 1, available_stock: 1, has_in_stock_combination: false,
    price: 100, catalogue_min_amount_kobo: 10000, catalogue_max_amount_kobo: 10000 }
  const invalid = [
    { price: 0, catalogue_min_amount_kobo: null, catalogue_max_amount_kobo: null },
    { catalogue_min_amount_kobo: null, catalogue_max_amount_kobo: null },
    { catalogue_min_amount_kobo: 9000 },
    { catalogue_max_amount_kobo: 9000 },
    { stock: 0, available_stock: 0 },
    { price: -1, catalogue_min_amount_kobo: null, catalogue_max_amount_kobo: null },
  ]
  assert.equal(cartModel.buildOrdinaryCartItem({ product: { ...base, ...invalid[0] }, quantity: 1 }), null)
  for (const override of invalid) {
    const action = cardAction({ ...base, ...override })
    assert.equal(action.button.props.disabled, true, JSON.stringify(override))
    action.button.props.onClick({ preventDefault() {}, stopPropagation() {} })
    assert.equal(action.added.length, 0, JSON.stringify(override))
  }
  const missing = { ...base }
  delete missing.catalogue_min_amount_kobo
  delete missing.catalogue_max_amount_kobo
  const missingAction = cardAction(missing)
  assert.equal(missingAction.button.props.disabled, true)
  missingAction.button.props.onClick({ preventDefault() {}, stopPropagation() {} })
  assert.equal(missingAction.added.length, 0)
  const valid = cardAction(base)
  assert.equal(valid.button.props.disabled, false)
  assert.equal(valid.button.props.onClick({ preventDefault() {}, stopPropagation() {} }), undefined)
  assert.equal(valid.added.length, 1)
  assert.equal(valid.added[0].cartLineId, `ordinary:${productId}`)
  assert.equal(valid.toasts.length, 0)
  await valid.settleAdd("applied")
  assert.equal(valid.toasts.length, 0)
  const failed = cardAction(base)
  assert.equal(failed.button.props.onClick({ preventDefault() {}, stopPropagation() {} }), undefined)
  assert.equal(failed.added.length, 1)
  assert.equal(failed.toasts.length, 0)
  await failed.settleAdd("not_ready")
  assert.equal(failed.toasts.length, 1)
  assert.equal(failed.toasts[0].title, "Cart not updated")
  assert.equal(failed.toasts[0].variant, "destructive")
  assert.equal(failed.toasts[0].description, "Your saved cart is not ready for safe changes yet.")
  const changed = { ...base }
  const stale = cardAction(changed)
  changed.price = 0
  stale.button.props.onClick({ preventDefault() {}, stopPropagation() {} })
  assert.equal(stale.added.length, 0)
})

test("priced projection validates exact identities and keeps old selector structure separate", () => {
  for (const mode of ["size", "colour"]) {
    const input = projection(mode)
    const parsed = pricing.parsePricedPublicVariantProjection(input, productId)
    assert.equal(parsed?.combinations[0].variant_id, variantA)
    assert.equal(parsed?.combinations[0].unit_amount_kobo, 15000)
    assert.equal(parsed?.combinations[1].unit_amount_kobo, 7500)
    assert.equal(pricing.stripPublicCombinationPrices(input).combinations[0].unit_amount_kobo, undefined)
  }
  const missing = projection()
  delete missing.combinations[0].unit_amount_kobo
  assert.equal(pricing.parsePricedPublicVariantProjection(missing, productId), null)
  const uppercase = projection()
  uppercase.combinations[0].variant_id = variantA.toUpperCase()
  assert.equal(pricing.parsePricedPublicVariantProjection(uppercase, productId)?.combinations[0].variant_id, variantA)
  const invalid = projection()
  invalid.combinations[0].unit_amount_kobo = 0
  assert.equal(pricing.parsePricedPublicVariantProjection(invalid, productId), null)
  const unavailable = projection()
  unavailable.combinations[0].unit_amount_kobo = null
  assert.equal(pricing.parsePricedPublicVariantProjection(unavailable, productId), null)
  const duplicate = projection()
  duplicate.combinations[1].variant_id = variantA
  assert.equal(pricing.parsePricedPublicVariantProjection(duplicate, productId), null)
  const wrongProduct = projection()
  assert.equal(pricing.parsePricedPublicVariantProjection(wrongProduct, variantA), null)
})

test("migration pins predecessor and only replaces public read projections", () => {
  const oldBody = /as \$function\$(.*?)\$function\$;/su.exec(predecessor)[1]
  const oldHash = createHash("md5").update(oldBody).digest("hex")
  assert.ok(migration.includes(oldHash))
  assert.match(migration, /begin;[\s\S]*do \$preflight\$[\s\S]*do \$postcondition\$[\s\S]*commit;/u)
  assert.match(migration, /create or replace function public\.get_public_product_variant_projection\(/u)
  assert.match(migration, /create or replace view public\.public_storefront_products\s+with \(security_invoker = true, security_barrier = true\)/u)
  assert.match(migration, /'unit_amount_kobo', case[\s\S]*coalesce\(variant\.price_override, variant\.base_price\)/u)
  const amountCase = /'unit_amount_kobo', case([\s\S]*?)end,/u.exec(migration)?.[1]
  assert.ok(amountCase)
  assert.match(amountCase, /variant\.base_price > 0[\s\S]*variant\.base_price <= 9999999999\.99[\s\S]*variant\.base_price \* 100 = pg_catalog\.trunc\(variant\.base_price \* 100\)[\s\S]*coalesce\(variant\.price_override, variant\.base_price\) > 0/u)
  assert.match(amountCase, /else null::bigint/u)
  assert.match(migration, /pg_catalog\.count\(\*\) filter \(where \(item\.value ->> 'stock'\)::integer > 0\) as available_count/u)
  assert.match(migration, /pg_catalog\.count\(item\.value ->> 'unit_amount_kobo'\) filter/u)
  assert.match(migration, /summary\.available_count = summary\.valid_price_count/u)
  assert.match(migration, /item\.value ->> 'stock'\)::integer > 0/u)
  assert.match(migration, /and public\.is_vendor_active\(product\.vendor_id\)/u)
  assert.match(migration, /variant\.vendor_id = product\.vendor_id/u)
  assert.match(migration, /identity\.combination_signature/u)
  const newBody = /as \$function\$(.*?)\$function\$;/su.exec(migration)[1]
  assert.ok(migration.includes(createHash("md5").update(newBody).digest("hex")))
  assert.equal((migration.match(/pg_catalog\.aclexplode\(c\.relacl\)/gu) ?? []).length, 8)
  assert.equal((migration.match(/private option relation % gained/gu) ?? []).length, 2)
  assert.equal((migration.match(/price writing (?:is active|postcondition failed)/gu) ?? []).length, 2)
  assert.doesNotMatch(migration, /\b(?:insert|update|delete)\s+(?:into\s+|from\s+)?public\./iu)
  assert.doesNotMatch(migration, /\bgrant\s+(?:select|insert|update|delete)\s+on\s+public\./iu)
})

test("all active card loaders share the projection fields without per-card pricing calls", () => {
  const catalogue = read("src/lib/catalogue.ts")
  const detail = read("src/lib/product-detail.ts")
  const home = read("src/app/(store)/page.tsx")
  const card = read("src/components/product-card.tsx")
  for (const name of ["catalogue_min_amount_kobo", "catalogue_max_amount_kobo"]) {
    assert.ok(catalogue.includes(name))
  }
  for (const loader of [catalogue, detail]) {
    assert.match(loader, /\.select\(PUBLIC_STOREFRONT_PRODUCT_FIELDS\)/u)
  }
  assert.match(home, /getCatalogue\(selection, vendors\)/u)
  assert.match(home, /getCatalogue\(parseCatalogueParams\(\{\}\), vendors\)/u)
  assert.match(card, /cataloguePriceLabel\(product\)/u)
  assert.match(card, /product\.variant_mode === "none"[\s\S]*OrdinaryProductCardAction/u)
  assert.match(card, /Select Options/u)
  assert.doesNotMatch(catalogue, /\.rpc\(/u)
  assert.doesNotMatch(card, /\.rpc\(/u)
  assert.match(detail, /parsePricedPublicVariantProjection\(projectionResult\.data, product\.id\)/u)
  assert.match(detail, /isPricedDetailSnapshotConsistent\(product, parsed\)/u)
})
