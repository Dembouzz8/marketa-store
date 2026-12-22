import assert from "node:assert/strict"
import fs from "node:fs"
import { randomUUID } from "node:crypto"
import test from "node:test"
import vm from "node:vm"
import ts from "typescript"

const root = process.cwd()
const read = (file) => fs.readFileSync(`${root}/${file}`, "utf8")
const productId = "11111111-1111-4111-8111-111111111111"
const vendorId = "22222222-2222-4222-8222-222222222222"
const variantId = "33333333-3333-4333-8333-333333333333"
const axisIds = ["44444444-4444-4444-8444-444444444444", "55555555-5555-4555-8555-555555555555", "66666666-6666-4666-8666-666666666666"]
const valueIds = ["77777777-7777-4777-8777-777777777777", "88888888-8888-4888-8888-888888888888", "99999999-9999-4999-8999-999999999999"]
const managerFile = "src/components/vendor/product-options-manager.tsx"
const jsx = (type, props, key) => ({ type, props: props ?? {}, key })
const runtime = { jsx, jsxs: jsx, Fragment: "fragment" }
function nodes(tree, predicate, found = []) {
  if (Array.isArray(tree)) { tree.forEach((child) => nodes(child, predicate, found)); return found }
  if (!tree || typeof tree !== "object") return found
  if (predicate(tree)) found.push(tree)
  nodes(tree.props?.children, predicate, found)
  return found
}
function content(tree) {
  if (Array.isArray(tree)) return tree.map(content).join("")
  if (typeof tree === "string" || typeof tree === "number") return String(tree)
  return tree && typeof tree === "object" ? content(tree.props?.children) : ""
}
function reactState() {
  const states = [], refs = [], effects = []
  let stateIndex = 0, refIndex = 0, effectIndex = 0
  return {
    begin() { stateIndex = 0; refIndex = 0; effectIndex = 0 },
    flush() { for (const entry of effects) if (entry.pending) { entry.pending = false; entry.callback() } },
    useMemo: (factory) => factory(),
    useLayoutEffect(callback) { callback() },
    useState(initial) {
      const i = stateIndex++
      if (!(i in states)) states[i] = typeof initial === "function" ? initial() : initial
      return [states[i], (value) => { states[i] = typeof value === "function" ? value(states[i]) : value }]
    },
    useRef(initial) {
      const i = refIndex++
      refs[i] ??= { current: initial }
      return refs[i]
    },
    useEffect(callback, deps) {
      const i = effectIndex++
      const previous = effects[i]
      if (!previous || deps.some((value, index) => !Object.is(value, previous.deps[index]))) {
        effects[i] = { callback, deps, pending: true }
      }
    },
  }
}
function load(file, mocks = {}) {
  const output = ts.transpileModule(read(file), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText
  const loadedModule = { exports: {} }
  vm.runInNewContext(output, {
    module: loadedModule, exports: loadedModule.exports, process, console, crypto: { randomUUID },
    require(name) {
      if (name in mocks) return mocks[name]
      throw new Error(`Unexpected module ${name} in ${file}`)
    },
  }, { filename: file })
  return loadedModule.exports
}
const pricing = load("src/lib/vendor/variant-pricing.ts")
const adapter = load("src/lib/vendor/variant-price-update.ts", { "@/lib/vendor/variant-pricing": pricing })
const product = (extra = {}) => ({ id: productId, vendor_id: vendorId, name: "Options product",
  description: null, price: 100, stock: 0, category: "Home & Kitchen", category_code: "home-and-kitchen",
  images: [], is_active: false, variant_mode: "options", stock_version: 0,
  created_at: "2026-12-01", ...extra })
const configuration = ({ axisCount = 1, active = false, override = null, extra = {} } = {}) => ({
  product_id: productId, category_code: "home-and-kitchen", variant_mode: "options", is_active: active,
  parent_stock: 0,
  axes: axisIds.slice(0, axisCount).map((id, index) => ({ id, option_code: ["size", "colour", "material"][index],
    display_name: ["Size", "Colour", "Material"][index], position: index + 1,
    unit_code: null, size_system_code: index === 0 ? "manufacturer_unspecified" : null, values: [{ id: valueIds[index],
      display_label: ["M", "Red", "Cotton"][index], numeric_value: null,
      swatch_hex: null, sort_order: 0 }] })),
  variants: [{ id: variantId, stock: 5, stock_version: 2, is_active: active,
    selected_value_ids: valueIds.slice(0, axisCount), price_override: override }], ...extra,
})

test("VP-F2D Universal keeps price readable and rejects retained callbacks when disabled", async () => {
  const h = harness({ initialConfig: configuration({ override: 125 }) })
  const oldEditor = h.editors()[0]
  assert.equal(oldEditor.props.priceWritesEnabled, true)
  h.setPriceWritesEnabled(false)
  const currentEditor = h.editors()[0]
  assert.equal(currentEditor.props.priceWritesEnabled, false)
  assert.equal(currentEditor.props.priceOverride, 125)
  assert.equal(await oldEditor.props.onSave(
    pricing.parseVendorPriceChoice("custom", "130"),
    pricing.parseStoredPriceOverride({ price_override: 125 })
  ), "rejected")
  assert.equal(h.calls.rpc.filter((call) => call.name === "update_vendor_product_variant_price").length, 0)
  assert.match(content(h.render()), /Create combination/)
})
const reference = [{ outcome: "ok", reference_data: {
  categories: [{ code: "home-and-kitchen", name: "Home & Kitchen", sort_order: 0 }],
  options: ["size", "colour", "material"].map((code, sort_order) => ({ code,
    name: code, value_kind: code === "colour" ? "colour" : "label", dimension_code: null, requires_unit: false,
    requires_size_system: code === "size", sort_order })),
  units: [], size_systems: [{ code: "manufacturer_unspecified", name: "Manufacturer", sort_order: 0 }],
  templates: ["size", "colour", "material"].map((option_code, sort_order) => ({
    category_code: "home-and-kitchen", option_code, sort_order, default_unit_code: null,
    default_size_system_code: option_code === "size" ? "manufacturer_unspecified" : null,
  })),
} }]
const rows = (config) => [{ outcome: "ok", configuration: config }]
function deferred() {
  let resolve
  return { promise: new Promise((done) => { resolve = done }), resolve: (value) => resolve(value) }
}

function harness({ initialProduct = product(), initialConfig = configuration(), initialReferenceRows = reference,
  nextProduct = initialProduct, nextConfig = initialConfig, priceResult, stockResult,
  createResult, configRead,
  parentRead, initialLoadFailed = false } = {}) {
  const react = reactState(), calls = { rpc: [], selects: [], refresh: 0 }
  let currentConfig = nextConfig, currentParent = nextProduct
  let propConfigRows = rows(initialConfig), propReferenceRows = initialReferenceRows
  let propLoadFailed = initialLoadFailed
  const client = {
    rpc: async (name, args) => {
      calls.rpc.push({ name, args })
      if (name === "get_vendor_product_option_configuration") {
        return typeof configRead === "function" ? configRead() : { data: rows(currentConfig), error: null }
      }
      if (name === "get_vendor_option_reference_data") return { data: initialReferenceRows, error: null }
      if (name === "update_vendor_product_variant_price") {
        return typeof priceResult === "function" ? priceResult(args) : priceResult ?? {
          data: [{ outcome: args.p_expected_price_override === args.p_price_override ? "no_change" : "updated",
            variant_id: args.p_variant_id, result_price_override: args.p_price_override }], error: null,
        }
      }
      if (name === "update_vendor_product_variant_stock") return typeof stockResult === "function"
        ? stockResult(args) : stockResult ?? {
          data: [{ outcome: "updated", variant_id: args.p_variant_id, result_stock_version: 3 }], error: null,
        }
      if (name === "create_vendor_product_option_variant") return typeof createResult === "function"
        ? createResult(args) : createResult ?? {
          data: [{ outcome: "created", variant_id: variantId, result_stock_version: 0 }], error: null,
        }
      throw new Error(`Unexpected RPC ${name}`)
    },
    from(table) {
      assert.equal(table, "products")
      return { select(fields) {
        calls.selects.push(fields)
        const chain = { eq() { return chain }, maybeSingle() {
          return Promise.resolve(typeof parentRead === "function" ? parentRead() :
            { data: currentParent, error: null })
        } }
        return chain
      } }
    },
  }
  const Manager = load(managerFile, {
    react, "react/jsx-runtime": runtime,
    "next/navigation": { useRouter: () => ({ refresh() { calls.refresh++ } }) },
    "lucide-react": new Proxy({}, { get: () => "icon" }),
    "@/components/ui/button": { Button: "button" },
    "@/components/ui/input": { Input: "input" },
    "@/components/ui/dialog": Object.fromEntries(["Dialog", "DialogContent", "DialogDescription",
      "DialogFooter", "DialogHeader", "DialogTitle"].map((name) => [name, name])),
    "@/components/vendor/variant-price-editor": { VariantPriceEditor: "price-editor" },
    "@/lib/supabase-browser": { createSupabaseBrowserClient: () => client },
    "@/lib/utils": { cn: (...parts) => parts.filter(Boolean).join(" ") },
    "@/lib/vendor-categories": { resolveVendorCategoryCode: (p, categories) =>
      categories.some((category) => category.code === p.category_code) ? p.category_code : null },
    "@/lib/vendor/variant-price-update": adapter,
    "@/lib/vendor/variant-pricing": pricing,
  }).ProductOptionsManager
  let propProduct = initialProduct
  let priceWritesEnabled = true
  const render = () => { react.begin(); return Manager({ product: propProduct,
    initialReferenceRows: propReferenceRows, initialConfigurationRows: propConfigRows,
    initialLoadFailed: propLoadFailed, priceWritesEnabled }) }
  const editors = () => nodes(render(), (node) => node.type === "price-editor")
  const save = (choice, expected) => {
    const editor = editors()[0]
    assert.ok(editor)
    return editor.props.onSave(choice, expected ?? pricing.parseStoredPriceOverride({ price_override: editor.props.priceOverride }))
  }
  return { react, calls, render, editors, save,
    setConfig: (value) => { currentConfig = value }, setParent: (value) => { currentParent = value },
    setProp: (value) => { propProduct = value },
    setIncomingConfig: (value) => { propConfigRows = rows(value) },
    setIncomingReference: (value) => { propReferenceRows = value },
    setIncomingLoadFailed: (value) => { propLoadFailed = value },
    setPriceWritesEnabled: (value) => { priceWritesEnabled = value },
    reload: () => nodes(render(), (node) => node.type === "button" && content(node).includes("Reload"))[0]?.props.onClick(),
  }
}

test("diagnostic: unresolved selected identity never enables price or a stale save", async () => {
  const broken = configuration()
  broken.variants[0].selected_value_ids = [productId]
  const initial = harness({ initialConfig: broken })
  assert.equal(initial.editors().filter((editor) => !editor.props.disabled).length, 0)
  const h = harness()
  const staleSave = h.editors()[0].props.onSave
  h.react.flush()
  h.setIncomingConfig(broken)
  h.render(); h.react.flush()
  assert.equal(await staleSave(pricing.parseVendorPriceChoice("custom", "125"),
    { valid: true, price: null }), "rejected")
  assert.equal(h.calls.rpc.filter((call) => call.name === "update_vendor_product_variant_price").length, 0)
})

test("diagnostic: a route price returning to the verified value supersedes a pending older read", async () => {
  const deferred = () => {
    let resolve
    return { promise: new Promise((done) => { resolve = done }), resolve: (value) => resolve(value) }
  }
  const configReads = [deferred(), deferred()], parentReads = [deferred(), deferred()]
  let configIndex = 0, parentIndex = 0
  const h = harness({ configRead: () => configReads[configIndex++].promise,
    parentRead: () => parentReads[parentIndex++].promise })
  h.render(); h.react.flush()
  h.setProp(product({ price: 110 })); h.render(); h.react.flush()
  await Promise.resolve()
  h.setProp(product({ price: 100 })); h.render(); h.react.flush()
  configReads[0].resolve({ data: rows(configuration({ override: 110 })), error: null })
  parentReads[0].resolve({ data: product({ price: 110 }), error: null })
  await new Promise((resolve) => setImmediate(resolve))
  assert.notEqual(h.editors()[0].props.parentPrice, 110)
  assert.equal(h.editors()[0].props.baselineReady, false)
  configReads[1].resolve({ data: rows(configuration()), error: null })
  parentReads[1].resolve({ data: product({ price: 100 }), error: null })
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(h.editors()[0].props.parentPrice, 100)
  assert.equal(h.editors()[0].props.baselineReady, true)
})

test("pricing identity rejects unknown, duplicate, missing, and ambiguous option selections", () => {
  const cases = [
    (c) => { c.variants[0].selected_value_ids = [productId] },
    (c) => { c.variants[0].selected_value_ids = [valueIds[0], valueIds[0]] },
    (c) => { c.variants[0].selected_value_ids = [valueIds[0]] },
    (c) => {
      c.axes[0].values.push({ ...c.axes[0].values[0], id: productId, display_label: "L" })
      c.variants[0].selected_value_ids = [valueIds[0], productId]
    },
    (c) => { c.axes[1].values[0].id = valueIds[0].toUpperCase() },
    (c) => { c.axes[1].id = axisIds[0].toUpperCase() },
    (c) => { c.axes[1].option_code = c.axes[0].option_code },
    (c) => { c.axes[1].position = c.axes[0].position },
    (c) => { c.axes[1].values[0].display_label = "  " },
    (c) => { c.variants.push({ ...c.variants[0], id: variantId.toUpperCase() }) },
    (c) => { c.variants.push({ ...c.variants[0], id: productId }) },
  ]
  for (const mutate of cases) {
    const c = configuration({ axisCount: 2 }); mutate(c)
    const h = harness({ initialConfig: c })
    assert.equal(h.editors().filter((editor) => editor.props.baselineReady && !editor.props.disabled).length, 0)
    assert.match(content(h.render()), /price.*unavailable|prices are unavailable|data could not be loaded safely/i)
  }
  const reversed = configuration({ axisCount: 2 })
  reversed.variants[0].selected_value_ids.reverse()
  const valid = harness({ initialConfig: reversed })
  assert.equal(valid.editors()[0].props.disabled, false)
  assert.match(content(valid.render()), /M.*Red/)
  const equivalent = configuration({ axisCount: 2 })
  equivalent.variants[0].selected_value_ids[0] = valueIds[0].toUpperCase()
  assert.equal(harness({ initialConfig: equivalent }).editors()[0].props.disabled, false)
  const empty = configuration({ axisCount: 0, extra: { variants: [] } })
  assert.equal(harness({ initialConfig: empty }).editors().length, 0)
  const noAxes = configuration({ axisCount: 0 })
  assert.equal(harness({ initialConfig: noAxes }).editors().length, 0)
})

test("changed incoming configuration refreshes prices and removes stale combinations", async () => {
  const h = harness({ initialConfig: configuration({ override: 100 }),
    nextConfig: configuration({ override: 150 }) })
  const callback = h.editors()[0].props.onSave
  h.react.flush()
  h.setIncomingConfig(configuration({ override: 150 }))
  h.render(); h.react.flush()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(h.editors()[0].props.priceOverride, 150)
  assert.equal(await callback(pricing.parseVendorPriceChoice("custom", "130"),
    pricing.parseStoredPriceOverride({ price_override: 100 })), "review")
  assert.equal(h.calls.rpc.filter((call) => call.name === "update_vendor_product_variant_price").length, 0)
  h.setConfig(configuration({ extra: { variants: [] } }))
  h.setIncomingConfig(configuration({ extra: { variants: [] } }))
  h.render(); h.react.flush()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(h.editors().length, 0)
  assert.equal(await callback(pricing.parseVendorPriceChoice("custom", "130"),
    pricing.parseStoredPriceOverride({ price_override: 100 })), "rejected")
})

test("incoming option load or reference failure invalidates pricing without an empty-success interpretation", async () => {
  for (const change of [
    (h) => h.setIncomingLoadFailed(true),
    (h) => h.setIncomingReference(null),
    (h) => h.setIncomingConfig(null),
  ]) {
    const h = harness()
    const callback = h.editors()[0].props.onSave
    h.react.flush()
    change(h)
    h.render(); h.react.flush()
    await Promise.resolve()
    assert.ok(h.editors().length === 0 || h.editors()[0].props.disabled)
    assert.equal(await callback(pricing.parseVendorPriceChoice("custom", "125"),
      { valid: true, price: null }), "rejected")
    assert.equal(h.calls.rpc.filter((call) => call.name === "update_vendor_product_variant_price").length, 0)
  }
})

test("one to three option axes expose only explicit combination prices and inherit correctly", () => {
  for (const axisCount of [1, 2, 3]) for (const override of [null, 100, 125]) {
    const h = harness({ initialConfig: configuration({ axisCount, override }) })
    assert.equal(h.editors().length, 1)
    const editor = h.editors()[0]
    assert.equal(editor.props.parentPrice, 100)
    assert.equal(editor.props.priceOverride, override)
    assert.equal(editor.props.baselineReady, true)
    assert.equal(editor.props.disabled, false)
  }
  assert.equal(harness({ initialConfig: configuration({ extra: { variants: [] } }) }).editors().length, 0)
})

test("pricing is independent of approved Fashion, Electronics and Home option templates", () => {
  for (const [category_code, category, optionCodes] of [
    ["fashion", "Fashion", ["size", "colour", "waist"]],
    ["electronics", "Electronics", ["colour", "storage", "capacity"]],
    ["home-and-kitchen", "Home & Kitchen", ["size", "colour", "material"]],
  ]) {
    const config = configuration({ axisCount: 3, override: 125 })
    config.category_code = category_code
    config.axes.forEach((axis, index) => {
      const code = optionCodes[index]
      axis.option_code = code; axis.display_name = code
      axis.unit_code = code === "waist" ? "cm" : code === "storage" ? "gb" : null
      axis.size_system_code = code === "size" ? "manufacturer_unspecified" : null
      axis.values[0].numeric_value = code === "waist" ? 30 : code === "storage" ? 128 : null
    })
    const ref = [{ outcome: "ok", reference_data: {
      categories: [{ code: category_code, name: category, sort_order: 0 }],
      options: optionCodes.map((code, sort_order) => ({ code, name: code,
        value_kind: code === "colour" ? "colour" : ["waist", "storage"].includes(code) ? "measurement" : "label",
        dimension_code: code === "waist" ? "length" : code === "storage" ? "digital_storage" : null,
        requires_unit: ["waist", "storage"].includes(code), requires_size_system: code === "size",
        sort_order })),
      units: [{ code: "cm", name: "Centimetre", symbol: "cm", dimension_code: "length", sort_order: 0 },
        { code: "gb", name: "Gigabyte", symbol: "GB", dimension_code: "digital_storage", sort_order: 1 }],
      size_systems: [{ code: "manufacturer_unspecified", name: "Manufacturer", sort_order: 0 }],
      templates: optionCodes.map((option_code, sort_order) => ({
        category_code, option_code, sort_order,
        default_unit_code: option_code === "waist" ? "cm" : option_code === "storage" ? "gb" : null,
        default_size_system_code: option_code === "size" ? "manufacturer_unspecified" : null,
      })),
    } }]
    const h = harness({ initialProduct: product({ category_code, category }), initialConfig: config,
      initialReferenceRows: ref })
    assert.equal(h.editors().length, 1)
    assert.equal(h.editors()[0].props.priceOverride, 125)
    assert.equal(h.editors()[0].props.disabled, false)
  }
})

test("shared overlay rejects mismatched raw identity, inventory and selected values", () => {
  const parsed = configuration({ axisCount: 2 })
  for (const mutate of [
    (raw) => { raw.product_id = vendorId },
    (raw) => { raw.category_code = "fashion" },
    (raw) => { raw.variant_mode = "size" },
    (raw) => { raw.is_active = true },
    (raw) => { raw.parent_stock = 1 },
    (raw) => { raw.variants[0].id = productId },
    (raw) => { raw.variants[0].stock = 9 },
    (raw) => { raw.variants[0].stock_version = 3 },
    (raw) => { raw.variants[0].is_active = true },
    (raw) => { raw.variants[0].selected_value_ids.reverse() },
    (raw) => { delete raw.variants[0].price_override },
  ]) {
    const raw = structuredClone(parsed); mutate(raw)
    assert.equal(pricing.attachPricedOptionVariants(parsed, raw), null)
  }
  const attached = pricing.attachPricedOptionVariants(parsed,
    configuration({ axisCount: 2, override: 125 }))
  assert.equal(attached.variants[0].price_override, 125)
  assert.equal(attached.variants[0].stock_version, 2)
  assert.equal(attached.axes.length, 2)
})

test("effective price uses only persisted parent and explicit nullable override", () => {
  for (const [parent, override, effective, source] of [
    [100, null, 100, "inherited"], [100, 125, 125, "custom"],
    [100, 75, 75, "custom"], [100, 100, 100, "custom"],
    [140, null, 140, "inherited"],
  ]) {
    const result = pricing.resolveVendorCombinationPrice(parent, { price_override: override })
    assert.equal(result.valid, true)
    assert.equal(result.effective.naira, effective)
    assert.equal(result.source, source)
  }
  assert.equal(pricing.resolveVendorCombinationPrice(100, {}).valid, false)
  assert.equal(pricing.resolveVendorCombinationPrice(0, { price_override: null }).valid, false)
})

test("malformed option price fields and duplicate identities block price editing", () => {
  const mutations = [
    (c) => { delete c.variants[0].price_override },
    (c) => { c.variants[0].price_override = "bad" },
    (c) => { c.variants[0].price_override = 0 },
    (c) => { c.variants.push({ ...c.variants[0], id: variantId.toUpperCase() }) },
    (c) => { c.parent_stock = 1 },
    (c) => { c.category_code = "other" },
  ]
  for (const mutate of mutations) {
    const c = configuration(); mutate(c)
    const h = harness({ initialConfig: c })
    assert.ok(h.editors().length === 0 || h.editors().every((editor) => editor.props.disabled || !editor.props.baselineReady))
    assert.equal(h.calls.rpc.length, 0)
  }
  const nonzeroParent = harness({ initialProduct: product({ stock: 1 }) })
  assert.ok(nonzeroParent.editors().length === 0 || nonzeroParent.editors()[0].props.disabled)
  assert.equal(harness({ initialLoadFailed: true }).editors().length, 0)
})

test("draft and published saves use exact nullable CAS then refresh owner and price", async () => {
  for (const active of [false, true]) {
    const h = harness({ initialProduct: product({ is_active: active }),
      initialConfig: configuration({ active }), nextConfig: configuration({ active, override: 125 }),
      nextProduct: product({ is_active: active, price: 110 }) })
    assert.equal(await h.save(pricing.parseVendorPriceChoice("custom", "125")), "saved")
    assert.deepEqual({ ...h.calls.rpc.find((c) => c.name === "update_vendor_product_variant_price").args }, {
      p_variant_id: variantId, p_price_override: 125, p_expected_price_override: null,
    })
    assert.equal(h.editors()[0].props.priceOverride, 125)
    assert.equal(h.editors()[0].props.parentPrice, 110)
    assert.match(h.calls.selects[0], /vendor_id, price/)
  }
  const reset = harness({ initialConfig: configuration({ override: 125 }),
    nextConfig: configuration({ override: null }) })
  assert.equal(await reset.save(pricing.parseVendorPriceChoice("inherit")), "saved")
  assert.deepEqual({ ...reset.calls.rpc.find((c) => c.name === "update_vendor_product_variant_price").args }, {
    p_variant_id: variantId, p_price_override: null, p_expected_price_override: 125,
  })
  assert.equal(reset.editors()[0].props.priceOverride, null)
  assert.equal(reset.editors()[0].props.baselineReady, true)
})

test("no-change and controlled rejection retain the verified option price", async () => {
  const noChange = harness({ initialConfig: configuration({ override: 125 }),
    priceResult: { data: [{ outcome: "no_change", variant_id: variantId,
      result_price_override: 125 }], error: null } })
  assert.equal(await noChange.save(pricing.parseVendorPriceChoice("custom", "125")), "saved")
  assert.equal(noChange.editors()[0].props.priceOverride, 125)
  assert.match(content(noChange.render()), /Price is unchanged/)
  const rejected = harness({ priceResult: { data: [{ outcome: "invalid_state",
    variant_id: variantId, result_price_override: null }], error: null } })
  assert.equal(await rejected.save(pricing.parseVendorPriceChoice("custom", "125")), "rejected")
  assert.equal(rejected.calls.rpc.filter((c) => c.name === "get_vendor_product_option_configuration").length, 0)
  assert.equal(rejected.editors()[0].props.priceOverride, null)
  assert.match(content(rejected.render()), /not eligible/)
})

test("zero-stock combination can edit price; mixed publication state fails closed", async () => {
  const zero = configuration()
  zero.variants[0].stock = 0
  const h = harness({ initialConfig: zero })
  assert.equal(h.editors()[0].props.disabled, false)
  const mixed = configuration()
  mixed.variants[0].is_active = true
  const m = harness({ initialConfig: mixed })
  assert.equal(m.editors()[0].props.disabled, true)
  assert.equal(await m.save(pricing.parseVendorPriceChoice("custom", "125")), "rejected")
  assert.equal(m.calls.rpc.length, 0)
})

test("conflict and uncertain results reconcile once and retain a review state", async () => {
  for (const result of [
    { data: [{ outcome: "conflict", variant_id: variantId, result_price_override: 150 }], error: null },
    { data: null, error: { message: "transport" } },
    { data: [{ outcome: "updated", variant_id: productId, result_price_override: 125 }], error: null },
  ]) {
    const h = harness({ priceResult: result, nextConfig: configuration({ override: 150 }) })
    assert.equal(await h.save(pricing.parseVendorPriceChoice("custom", "125")), "review")
    assert.equal(h.calls.rpc.filter((c) => c.name === "update_vendor_product_variant_price").length, 1)
    assert.equal(h.calls.rpc.filter((c) => c.name === "get_vendor_product_option_configuration").length, 1)
    assert.equal(h.editors()[0].props.priceOverride, 150)
    assert.match(content(h.render()), /Review|uncertain/)
  }
})

test("failed or malformed parent/configuration envelopes keep last confirmed price and block replay", async () => {
  for (const bad of [null, {}, { data: null }, { data: null, error: { message: "failed" } },
    { data: null, error: null }]) {
    const h = harness({ configRead: () => bad })
    assert.equal(await h.save(pricing.parseVendorPriceChoice("custom", "125")), "saved")
    assert.equal(h.editors()[0].props.priceOverride, 125)
    assert.equal(h.editors()[0].props.disabled, true)
    assert.equal(await h.save(pricing.parseVendorPriceChoice("custom", "130")), "rejected")
    assert.equal(h.calls.rpc.filter((c) => c.name === "update_vendor_product_variant_price").length, 1)
  }
  const wrongOwner = harness({ parentRead: () => ({ data: product({ vendor_id: productId }), error: null }) })
  assert.equal(await wrongOwner.save(pricing.parseVendorPriceChoice("custom", "125")), "saved")
  assert.equal(wrongOwner.editors()[0].props.disabled, true)
})

test("stored baseline change blocks stale draft before RPC and deleted combination blocks callback", async () => {
  const h = harness({ nextConfig: configuration({ override: 150 }) })
  const stale = h.editors()[0].props.onSave
  await h.reload()
  assert.equal(await stale(pricing.parseVendorPriceChoice("custom", "125"), { valid: true, price: null }), "review")
  assert.equal(h.calls.rpc.filter((c) => c.name === "update_vendor_product_variant_price").length, 0)
  const deleted = harness({ nextConfig: configuration({ extra: { variants: [] } }) })
  const callback = deleted.editors()[0].props.onSave
  await deleted.reload()
  assert.equal(await callback(pricing.parseVendorPriceChoice("custom", "125"), { valid: true, price: null }), "rejected")
})

test("actual shared editor retains a draft through stock refresh and requires explicit review", async () => {
  const afterStock = configuration({ override: 150 })
  afterStock.variants[0].stock = 6
  afterStock.variants[0].stock_version = 3
  const h = harness({ nextConfig: afterStock })
  const editorReact = reactState()
  const Editor = load("src/components/vendor/variant-price-editor.tsx", {
    react: editorReact, "react/jsx-runtime": runtime,
    "@/components/ui/button": { Button: "button" },
    "@/components/ui/input": { Input: "input" },
    "@/lib/utils": { formatNaira: (amount) => `NGN ${amount}` },
    "@/lib/vendor/variant-pricing": pricing,
  }).VariantPriceEditor
  const renderEditor = () => { editorReact.begin(); return Editor(h.editors()[0].props) }
  nodes(renderEditor(), (n) => n.props?.["aria-label"] === `Edit price for combination ${variantId}`)[0].props.onClick()
  nodes(renderEditor(), (n) => n.props?.type === "radio")[1].props.onChange()
  nodes(renderEditor(), (n) => n.props?.inputMode === "decimal")[0].props.onChange({ target: { value: "130" } })
  nodes(h.render(), (n) => n.type === "button" && content(n).includes("Edit stock"))[0].props.onClick()
  nodes(h.render(), (n) => n.props?.["aria-label"] === "Stock for M")[0].props.onChange({ target: { value: "6" } })
  await nodes(h.render(), (n) => n.type === "button" && content(n).includes("Save stock"))[0].props.onClick()
  assert.equal(nodes(renderEditor(), (n) => n.props?.inputMode === "decimal")[0].props.value, "130")
  assert.match(content(renderEditor()), /Latest verified price: NGN 150/)
  await nodes(renderEditor(), (n) => n.type === "button" && content(n) === "Save price")[0].props.onClick()
  assert.equal(h.calls.rpc.filter((call) => call.name === "update_vendor_product_variant_price").length, 0)
  nodes(renderEditor(), (n) => n.type === "button" &&
    content(n) === "Review latest price and keep my draft")[0].props.onClick()
  h.setConfig(configuration({ override: 130 }))
  await nodes(renderEditor(), (n) => n.type === "button" && content(n) === "Save price")[0].props.onClick()
  const priceCalls = h.calls.rpc.filter((call) => call.name === "update_vendor_product_variant_price")
  assert.equal(priceCalls.length, 1)
  assert.equal(priceCalls[0].args.p_expected_price_override, 150)
  assert.equal(priceCalls[0].args.p_price_override, 130)
})

test("immediate operation lock prevents duplicate price RPC while a save is in flight", async () => {
  let finish
  const pending = new Promise((resolve) => { finish = resolve })
  const h = harness({ priceResult: () => pending, nextConfig: configuration({ override: 125 }) })
  const choice = pricing.parseVendorPriceChoice("custom", "125")
  const first = h.save(choice)
  assert.equal(await h.save(choice), "rejected")
  finish({ data: [{ outcome: "updated", variant_id: variantId, result_price_override: 125 }], error: null })
  assert.equal(await first, "saved")
  assert.equal(h.calls.rpc.filter((c) => c.name === "update_vendor_product_variant_price").length, 1)
})

test("route prop price refresh uses persisted parent and leaves editor mounted", async () => {
  const h = harness({ nextProduct: product({ price: 140 }) })
  const before = h.editors()[0]
  h.react.flush()
  h.setProp(product({ price: 140 }))
  h.render(); h.react.flush()
  await new Promise((resolve) => setImmediate(resolve))
  const after = h.editors()[0]
  assert.equal(after.props.parentPrice, 140)
  assert.equal(after.props.baselineReady, true)
  assert.equal(before.type, after.type)
  assert.equal(h.calls.rpc.filter((c) => c.name === "get_vendor_product_option_configuration").length, 1)
})

test("a late older refresh cannot overwrite newer verified parent and option prices", async () => {
  const deferred = () => {
    let resolve
    return { promise: new Promise((done) => { resolve = done }), resolve: (value) => resolve(value) }
  }
  const configReads = [deferred(), deferred()], parentReads = [deferred(), deferred()]
  let configIndex = 0, parentIndex = 0
  const h = harness({
    configRead: () => configReads[configIndex++].promise,
    parentRead: () => parentReads[parentIndex++].promise,
  })
  h.render(); h.react.flush()
  h.setProp(product({ price: 110 })); h.render(); h.react.flush()
  await Promise.resolve()
  h.setProp(product({ price: 120 })); h.render(); h.react.flush()
  configReads[1].resolve({ data: rows(configuration({ override: 130 })), error: null })
  parentReads[1].resolve({ data: product({ price: 120 }), error: null })
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(h.editors()[0].props.parentPrice, 120)
  assert.equal(h.editors()[0].props.priceOverride, 130)
  configReads[0].resolve({ data: rows(configuration({ override: 110 })), error: null })
  parentReads[0].resolve({ data: product({ price: 110 }), error: null })
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(h.editors()[0].props.parentPrice, 120)
  assert.equal(h.editors()[0].props.priceOverride, 130)
})

test("an older failed route read cannot invalidate a newer verified option price", async () => {
  const firstConfig = deferred(), firstParent = deferred()
  let configReads = 0, parentReads = 0
  const h = harness({
    configRead: () => ++configReads === 1 ? firstConfig.promise
      : { data: rows(configuration({ override: 140 })), error: null },
    parentRead: () => ++parentReads === 1 ? firstParent.promise
      : { data: product({ price: 120 }), error: null },
  })
  h.render(); h.react.flush()
  h.setProp(product({ price: 110 })); h.render(); h.react.flush()
  await Promise.resolve()
  h.setProp(product({ price: 120 })); h.render(); h.react.flush()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(h.editors()[0].props.priceOverride, 140)
  assert.equal(h.editors()[0].props.baselineReady, true)
  firstConfig.resolve({ data: null, error: { message: "old read failed" } })
  firstParent.resolve({ data: null, error: { message: "old read failed" } })
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(h.editors()[0].props.parentPrice, 120)
  assert.equal(h.editors()[0].props.baselineReady, true)
  assert.equal(configReads, 2)
})

test("latest failed route verification blocks pricing without a render refresh loop", async () => {
  let reads = 0
  const h = harness({ configRead: () => { reads++; return { data: null, error: null } } })
  h.render(); h.react.flush()
  h.setProp(product({ price: 110 })); h.render(); h.react.flush()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(h.editors()[0].props.baselineReady, false)
  assert.equal(h.editors()[0].props.disabled, true)
  h.render(); h.react.flush(); h.render(); h.react.flush()
  assert.equal(reads, 1)
})

test("route refresh during a confirmed option price save keeps confirmation and ignores an old read", async () => {
  const oldConfig = deferred(), oldParent = deferred(), mutation = deferred()
  let configReads = 0, parentReads = 0
  const h = harness({
    priceResult: () => mutation.promise,
    configRead: () => ++configReads === 1 ? oldConfig.promise
      : { data: rows(configuration({ override: 125 })), error: null },
    parentRead: () => ++parentReads === 1 ? oldParent.promise
      : { data: product({ price: 110 }), error: null },
  })
  h.render(); h.react.flush()
  const save = h.save(pricing.parseVendorPriceChoice("custom", "125"))
  h.setProp(product({ price: 110 })); h.render(); h.react.flush()
  await Promise.resolve()
  mutation.resolve({ data: [{ outcome: "updated", variant_id: variantId,
    result_price_override: 125 }], error: null })
  assert.equal(await save, "saved")
  oldConfig.resolve({ data: null, error: { message: "old read failed" } })
  oldParent.resolve({ data: null, error: { message: "old read failed" } })
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(h.editors()[0].props.priceOverride, 125)
  assert.equal(h.editors()[0].props.parentPrice, 110)
  assert.equal(h.editors()[0].props.baselineReady, true)
  assert.equal(h.calls.rpc.filter((call) => call.name === "update_vendor_product_variant_price").length, 1)
})

test("route refresh during stock and structural operations retains confirmed outcomes", async () => {
  const stockMutation = deferred()
  const afterStock = configuration()
  afterStock.variants[0].stock = 6
  afterStock.variants[0].stock_version = 3
  const stock = harness({ stockResult: () => stockMutation.promise,
    nextConfig: afterStock, nextProduct: product({ price: 110 }) })
  stock.render(); stock.react.flush()
  nodes(stock.render(), (node) => node.type === "button" && content(node).includes("Edit stock"))[0].props.onClick()
  nodes(stock.render(), (node) => node.props?.["aria-label"] === "Stock for M")[0].props.onChange({ target: { value: "6" } })
  const stockSave = nodes(stock.render(), (node) => node.type === "button" &&
    content(node).includes("Save stock"))[0].props.onClick()
  stock.setProp(product({ price: 110 })); stock.render(); stock.react.flush()
  await Promise.resolve()
  stockMutation.resolve({ data: [{ outcome: "updated", variant_id: variantId,
    result_stock_version: 3 }], error: null })
  await stockSave
  assert.match(content(stock.render()), /Variant stock updated/)
  assert.equal(stock.editors()[0].props.parentPrice, 110)
  assert.equal(stock.calls.rpc.filter((call) => call.name === "update_vendor_product_variant_stock").length, 1)

  const createMutation = deferred()
  const empty = configuration({ extra: { variants: [] } })
  const created = harness({ initialConfig: empty, nextConfig: configuration(),
    nextProduct: product({ price: 110 }), createResult: () => createMutation.promise })
  created.render(); created.react.flush()
  const form = nodes(created.render(), (node) => node.type === "form" &&
    content(node).includes("Create combination"))[0]
  nodes(form, (node) => node.type === "select")[0].props.onChange({ target: { value: valueIds[0] } })
  const createForm = nodes(created.render(), (node) => node.type === "form" &&
    content(node).includes("Create combination"))[0]
  const creation = createForm.props.onSubmit({ preventDefault() {} })
  created.setProp(product({ price: 110 })); created.render(); created.react.flush()
  await Promise.resolve()
  createMutation.resolve({ data: [{ outcome: "created", variant_id: variantId,
    result_stock_version: 0 }], error: null })
  await creation
  assert.match(content(created.render()), /Draft option combination created/)
  assert.equal(created.editors().length, 1)
  assert.equal(created.calls.rpc.filter((call) => call.name === "create_vendor_product_option_variant").length, 1)
})
