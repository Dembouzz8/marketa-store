import assert from "node:assert/strict"
import fs from "node:fs"
import { randomUUID } from "node:crypto"
import test from "node:test"
import vm from "node:vm"
import ts from "typescript"

const read = (file) => fs.readFileSync(file, "utf8")
const productId = "11111111-1111-4111-8111-111111111111"
const vendorId = "22222222-2222-4222-8222-222222222222"
const variantId = "33333333-3333-4333-8333-333333333333"
const priceFile = "src/lib/vendor/variant-pricing.ts"
const adapterFile = "src/lib/vendor/variant-price-update.ts"
const editorFile = "src/components/vendor/variant-price-editor.tsx"
const managerFile = "src/components/vendor/product-variants-manager.tsx"
const formFile = "src/components/vendor/product-form.tsx"
const editPage = "src/app/vendor/products/[id]/edit/page.tsx"

function jsx(type, props) { return { type, props: props ?? {} } }
const runtime = { jsx, jsxs: jsx, Fragment: "fragment" }
function nodes(tree, predicate, result = []) {
  if (Array.isArray(tree)) { tree.forEach((child) => nodes(child, predicate, result)); return result }
  if (!tree || typeof tree !== "object") return result
  if (predicate(tree)) result.push(tree)
  nodes(tree.props?.children, predicate, result)
  return result
}
function textContent(tree) {
  if (Array.isArray(tree)) return tree.map(textContent).join("")
  if (typeof tree === "string" || typeof tree === "number") return String(tree)
  return tree && typeof tree === "object" ? textContent(tree.props?.children) : ""
}
function statefulReact() {
  const values = [], refs = [], effects = []
  let stateIndex = 0, refIndex = 0, effectIndex = 0
  let pendingPromise = null
  return {
    begin() { stateIndex = 0; refIndex = 0; effectIndex = 0 },
    flush() { for (const entry of effects) if (entry.pending) { entry.pending = false; entry.callback() } },
    pending: () => pendingPromise,
    useEffect(callback, deps) {
      const index = effectIndex++
      const previous = effects[index]
      if (!previous || deps.some((value, depIndex) => !Object.is(value, previous.deps[depIndex]))) {
        effects[index] = { callback, deps, pending: true }
      }
    },
    useMemo: (factory) => factory(),
    useLayoutEffect(callback) { callback() },
    useState(initial) {
      const index = stateIndex++
      if (!(index in values)) values[index] = typeof initial === "function" ? initial() : initial
      return [values[index], (next) => { values[index] = typeof next === "function" ? next(values[index]) : next }]
    },
    useRef(initial) {
      const index = refIndex++
      refs[index] ??= { current: initial }
      return refs[index]
    },
    useTransition() { return [false, (callback) => { pendingPromise = callback() }] },
  }
}
function load(file, mocks = {}) {
  const output = ts.transpileModule(read(file), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText
  const loadedModule = { exports: {} }
  vm.runInNewContext(output, {
    module: loadedModule, exports: loadedModule.exports, process, console,
    crypto: { randomUUID },
    URL: { createObjectURL: () => "blob:test-image", revokeObjectURL() {} },
    require(name) {
      if (name in mocks) return mocks[name]
      throw new Error(`Unexpected module ${name} in ${file}`)
    },
  }, { filename: file })
  return loadedModule.exports
}
const pricing = load(priceFile)
const adapter = load(adapterFile, { "@/lib/vendor/variant-pricing": pricing })
const product = (extra = {}) => ({ id: productId, vendor_id: vendorId, name: "Test product",
  description: "Description", price: 100, stock: 0, category: "Fashion",
  category_code: "fashion", images: [], is_active: false, variant_mode: "size",
  stock_version: 0, created_at: "2026-01-01", ...extra })
const variant = (extra = {}) => ({ id: variantId, product_id: productId, vendor_id: vendorId,
  size: "M", colour: null, size_normalized: "m", colour_normalized: null,
  stock: 5, stock_version: 2, is_active: false, price_override: null,
  created_at: "2026-01-01", updated_at: "2026-01-01", ...extra })

test("Basic reads use explicit price field and strict parser; options manager reuses the editor", () => {
  const page = read(editPage), manager = read(managerFile)
  assert.match(page, /price_override/)
  assert.match(page, /parsePricedBasicVariants\(variantsResponse\.data/)
  assert.match(manager, /price_override/)
  assert.match(manager, /parsePricedBasicVariants\(variantResponse\.data/)
  assert.match(manager, /updateVendorVariantPrice\(supabase, variant\.id, expected, desired\)/)
  assert.match(read("src/components/vendor/product-options-manager.tsx"), /VariantPriceEditor/)
  assert.equal(pricing.parsePricedBasicVariants([variant()], productId, vendorId)[0].price_override, null)
  assert.equal(pricing.parsePricedBasicVariants([variant({ price_override: 100 })], productId, vendorId)[0].price_override, 100)
  assert.equal(pricing.parsePricedBasicVariants([variant(), variant()], productId, vendorId), null)
  assert.equal(pricing.parsePricedBasicVariants([variant({ vendor_id: productId })], productId, vendorId), null)
  const missing = variant(); delete missing.price_override
  assert.equal(pricing.parsePricedBasicVariants([missing], productId, vendorId), null)
})

test("VP-F2D Basic disables price UI and rejects retained callbacks after capability changes", async () => {
  const h = managerHarness({ currentVariants: [variant({ price_override: 125 })] })
  const editorBefore = h.editors()[0]
  assert.equal(editorBefore.props.priceWritesEnabled, true)
  h.setPriceWritesEnabled(false)
  const editorAfter = h.editors()[0]
  assert.equal(editorAfter.props.priceWritesEnabled, false)
  assert.equal(editorAfter.props.priceOverride, 125)
  assert.equal(await editorBefore.props.onSave(
    pricing.parseVendorPriceChoice("custom", "130"),
    pricing.parseStoredPriceOverride({ price_override: 125 })
  ), "rejected")
  assert.equal(h.calls.rpc.length, 0)

  const react = statefulReact()
  const Editor = load(editorFile, {
    react, "react/jsx-runtime": runtime,
    "@/components/ui/button": { Button: "button" },
    "@/components/ui/input": { Input: "input" },
    "@/lib/utils": { formatNaira: (value) => `NGN ${value}` },
    "@/lib/vendor/variant-pricing": pricing,
  }).VariantPriceEditor
  const props = { ...editorAfter.props }
  const render = () => { react.begin(); return Editor(props) }
  const tree = render()
  assert.match(textContent(tree), /Custom price/)
  assert.match(textContent(tree), /not available yet/)
  assert.equal(nodes(tree, (node) => node.type === "button" && textContent(node) === "Save price").length, 0)
  assert.equal(nodes(tree, (node) => node.props?.["aria-label"]?.startsWith("Edit price")).length, 0)
  assert.equal(nodes(tree, (node) => node.props?.inputMode === "decimal").length, 0)
  props.priceOverride = null
  assert.match(textContent(render()), /Inherits base price/)
  assert.match(textContent(h.render()), /Edit stock/)
  assert.match(textContent(h.render()), /Add combination/)
  const page = read(editPage)
  assert.match(page, /process\.env\.VENDOR_VARIANT_PRICE_WRITES_ENABLED === "true"/u)
  assert.match(page, /priceWritesEnabled=\{priceWritesEnabled\}/u)
  assert.equal([undefined, "false", "TRUE", "1", "malformed"].some((value) => value === "true"), false)
})

test("shared editor separates inherited, custom and unsaved draft with explicit save", async () => {
  const react = statefulReact()
  const editor = load(editorFile, {
    react, "react/jsx-runtime": runtime,
    "@/components/ui/button": { Button: "button" },
    "@/components/ui/input": { Input: "input" },
    "@/lib/utils": { formatNaira: (value) => `NGN ${value}` },
    "@/lib/vendor/variant-pricing": pricing,
  }).VariantPriceEditor
  const choices = []
  const props = { variantId, parentPrice: 100, priceOverride: null,
    disabled: false, baselineReady: true, pending: false, priceWritesEnabled: true,
    onSave: async (choice) => { choices.push(choice); return "saved" } }
  const render = () => { react.begin(); return editor(props) }
  let tree = render()
  assert.match(textContent(tree), /Selling price: NGN 100/)
  assert.match(textContent(tree), /Inherits base price/)
  nodes(tree, (node) => node.props?.["aria-label"] === `Edit price for combination ${variantId}`)[0].props.onClick()
  tree = render()
  assert.match(textContent(tree), /Inherit base product price/)
  nodes(tree, (node) => node.props?.type === "radio")[1].props.onChange()
  tree = render()
  assert.equal(nodes(tree, (node) => node.props?.inputMode === "decimal").length, 1)
  nodes(tree, (node) => node.props?.inputMode === "decimal")[0].props.onChange({ target: { value: "" } })
  tree = render()
  await nodes(tree, (node) => node.type === "button" && textContent(node) === "Save price")[0].props.onClick()
  tree = render()
  assert.match(textContent(tree), /Enter a price/)
  assert.equal(choices.length, 0)
  nodes(tree, (node) => node.props?.inputMode === "decimal")[0].props.onChange({ target: { value: "100.00" } })
  tree = render()
  await nodes(tree, (node) => node.type === "button" && textContent(node) === "Save price")[0].props.onClick()
  assert.equal(choices.length, 1)
  assert.equal(choices[0].mode, "custom")
  assert.equal(choices[0].price.kobo, 10000)
  props.priceOverride = 100
  tree = render()
  assert.match(textContent(tree), /Custom price/)
  nodes(tree, (node) => node.props?.["aria-label"] === `Edit price for combination ${variantId}`)[0].props.onClick()
  tree = render()
  nodes(tree, (node) => node.props?.type === "radio")[0].props.onChange()
  tree = render()
  nodes(tree, (node) => node.type === "button" && textContent(node) === "Cancel")[0].props.onClick()
  assert.equal(choices.length, 1)
})

function managerHarness({ currentProduct = product(), currentVariants = [variant()], rpcResult,
  refreshedVariants = currentVariants, refreshedProduct = currentProduct, readError = null,
  variantReadResponse, productReadResponse, initialLoadFailed = false } = {}) {
  const react = statefulReact(), calls = { rpc: [], selects: [] }
  let nextVariants = refreshedVariants
  let propProduct = currentProduct, propVariants = currentVariants, propLoadFailed = initialLoadFailed
  let priceWritesEnabled = true
  const client = {
    rpc: async (name, args) => { calls.rpc.push({ name, args }); return (typeof rpcResult === "function"
      ? rpcResult(name, args) : rpcResult) ?? { data: [{
      outcome: "updated", variant_id: args.p_variant_id, result_price_override: args.p_price_override,
    }], error: null } },
    from(table) {
      return { select(fields) {
        calls.selects.push({ table, fields })
        const result = table === "products"
          ? productReadResponse === undefined ? { data: refreshedProduct, error: readError }
            : typeof productReadResponse === "function" ? productReadResponse() : productReadResponse
          : variantReadResponse === undefined ? { data: nextVariants, error: readError }
            : typeof variantReadResponse === "function" ? variantReadResponse() : variantReadResponse
        const chain = {
          eq() { return chain }, order() { return Promise.resolve(result) },
          maybeSingle() { return Promise.resolve(result) },
        }
        return chain
      } }
    },
  }
  const manager = load(managerFile, {
    react, "react/jsx-runtime": runtime,
    "next/navigation": { useRouter: () => ({ refresh() {} }) },
    "lucide-react": new Proxy({}, { get: () => "icon" }),
    "@/components/ui/button": { Button: "button" },
    "@/components/ui/input": { Input: "input" },
    "@/components/vendor/variant-price-editor": { VariantPriceEditor: "price-editor" },
    "@/lib/supabase-browser": { createSupabaseBrowserClient: () => client },
    "@/lib/utils": { cn: (...parts) => parts.filter(Boolean).join(" ") },
    "@/lib/vendor/variant-price-update": adapter,
    "@/lib/vendor/variant-pricing": pricing,
  }).ProductVariantsManager
  const render = () => { react.begin(); return manager({ product: propProduct,
    initialVariants: propVariants, initialLoadFailed: propLoadFailed, priceWritesEnabled }) }
  const editors = () => nodes(render(), (node) => node.type === "price-editor")
  const save = (choice, id = variantId) => {
    const editor = editors().find((node) => node.props.variantId === id)
    return editor.props.onSave(choice, pricing.parseStoredPriceOverride({ price_override: editor.props.priceOverride }))
  }
  return { react, calls, render, editors, save,
    setRefreshedVariants: (rows) => { nextVariants = rows },
    setProp: (value) => { propProduct = value },
    setIncomingVariants: (value) => { propVariants = value },
    setIncomingLoadFailed: (value) => { propLoadFailed = value },
    setPriceWritesEnabled: (value) => { priceWritesEnabled = value },
  }
}

function deferred() {
  let resolve
  return { promise: new Promise((done) => { resolve = done }), resolve: (value) => resolve(value) }
}

test("diagnostic: Basic route price returning to verified value supersedes older read", async () => {
  const deferred = () => {
    let resolve
    return { promise: new Promise((done) => { resolve = done }), resolve: (value) => resolve(value) }
  }
  const variants = [deferred(), deferred()], parents = [deferred(), deferred()]
  let variantIndex = 0, parentIndex = 0
  const h = managerHarness({
    variantReadResponse: () => variants[variantIndex++].promise,
    productReadResponse: () => parents[parentIndex++].promise,
  })
  h.render(); h.react.flush()
  h.setProp(product({ price: 110 })); h.render(); h.react.flush()
  await Promise.resolve()
  h.setProp(product({ price: 100 })); h.render(); h.react.flush()
  variants[0].resolve({ data: [variant({ price_override: 110 })], error: null })
  parents[0].resolve({ data: product({ price: 110 }), error: null })
  await new Promise((resolve) => setImmediate(resolve))
  assert.notEqual(h.editors()[0].props.parentPrice, 110)
  assert.equal(h.editors()[0].props.baselineReady, false)
  variants[1].resolve({ data: [variant()], error: null })
  parents[1].resolve({ data: product({ price: 100 }), error: null })
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(h.editors()[0].props.parentPrice, 100)
  assert.equal(h.editors()[0].props.baselineReady, true)
})

test("older failed Basic route read cannot invalidate newer verified pricing", async () => {
  const oldVariants = deferred(), oldParent = deferred()
  let variantReads = 0, parentReads = 0
  const h = managerHarness({
    variantReadResponse: () => ++variantReads === 1 ? oldVariants.promise
      : { data: [variant({ price_override: 140 })], error: null },
    productReadResponse: () => ++parentReads === 1 ? oldParent.promise
      : { data: product({ price: 120 }), error: null },
  })
  h.render(); h.react.flush()
  h.setProp(product({ price: 110 })); h.render(); h.react.flush()
  await Promise.resolve()
  h.setProp(product({ price: 120 })); h.render(); h.react.flush()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(h.editors()[0].props.priceOverride, 140)
  assert.equal(h.editors()[0].props.baselineReady, true)
  oldVariants.resolve({ data: null, error: { message: "obsolete read failed" } })
  oldParent.resolve({ data: null, error: { message: "obsolete read failed" } })
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(h.editors()[0].props.parentPrice, 120)
  assert.equal(h.editors()[0].props.baselineReady, true)
  assert.equal(variantReads, 2)
})

test("latest failed Basic route verification blocks pricing without a refresh loop", async () => {
  let variantReads = 0
  const h = managerHarness({ variantReadResponse: () => {
    variantReads++
    return { data: null, error: null }
  } })
  h.render(); h.react.flush()
  h.setProp(product({ price: 110 })); h.render(); h.react.flush()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(h.editors()[0].props.baselineReady, false)
  assert.equal(h.editors()[0].props.disabled, true)
  h.render(); h.react.flush(); h.render(); h.react.flush()
  assert.equal(variantReads, 1)
})

test("Basic route refresh during confirmed price save retains confirmation", async () => {
  const oldVariants = deferred(), oldParent = deferred(), mutation = deferred()
  let variantReads = 0, parentReads = 0
  const h = managerHarness({
    rpcResult: () => mutation.promise,
    variantReadResponse: () => ++variantReads === 1 ? oldVariants.promise
      : { data: [variant({ price_override: 125 })], error: null },
    productReadResponse: () => ++parentReads === 1 ? oldParent.promise
      : { data: product({ price: 110 }), error: null },
  })
  h.render(); h.react.flush()
  const save = h.save(pricing.parseVendorPriceChoice("custom", "125"))
  h.setProp(product({ price: 110 })); h.render(); h.react.flush()
  await Promise.resolve()
  mutation.resolve({ data: [{ outcome: "updated", variant_id: variantId,
    result_price_override: 125 }], error: null })
  assert.equal(await save, "saved")
  oldVariants.resolve({ data: null, error: { message: "old read failed" } })
  oldParent.resolve({ data: null, error: { message: "old read failed" } })
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(h.editors()[0].props.priceOverride, 125)
  assert.equal(h.editors()[0].props.parentPrice, 110)
  assert.equal(h.editors()[0].props.baselineReady, true)
  assert.match(textContent(h.render()), /Combination price saved/)
  assert.equal(h.calls.rpc.filter((call) => call.name === "update_vendor_product_variant_price").length, 1)
})

test("Basic incoming combination rows refresh unchanged parent and reject stale callbacks", async () => {
  const latest = [variant({ price_override: 150 })]
  const h = managerHarness({ currentVariants: [variant({ price_override: 100 })],
    refreshedVariants: latest })
  const callback = h.editors()[0].props.onSave
  h.react.flush()
  h.setIncomingVariants(latest)
  h.render(); h.react.flush()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(h.editors()[0].props.priceOverride, 150)
  assert.equal(await callback(pricing.parseVendorPriceChoice("custom", "130"),
    pricing.parseStoredPriceOverride({ price_override: 100 })), "review")
  assert.equal(h.calls.rpc.length, 0)
  h.setRefreshedVariants([])
  h.setIncomingVariants([])
  h.render(); h.react.flush()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(h.editors().length, 0)
  assert.equal(await callback(pricing.parseVendorPriceChoice("custom", "130"),
    pricing.parseStoredPriceOverride({ price_override: 100 })), "rejected")
})

test("Basic incoming load failure blocks stale prices and late reads", async () => {
  const h = managerHarness()
  const callback = h.editors()[0].props.onSave
  h.react.flush()
  h.setIncomingLoadFailed(true)
  h.render(); h.react.flush()
  await Promise.resolve()
  assert.ok(h.editors().length === 0 || h.editors()[0].props.disabled)
  assert.equal(await callback(pricing.parseVendorPriceChoice("custom", "125"),
    { valid: true, price: null }), "rejected")
  assert.equal(h.calls.rpc.length, 0)
})

test("all Basic modes allow draft and published price edits independently of stock", () => {
  for (const mode of ["size", "colour", "size_colour"]) for (const active of [false, true]) {
    const row = variant({ is_active: active, size: mode === "colour" ? null : "M",
      colour: mode === "size" ? null : "Red" })
    const harness = managerHarness({ currentProduct: product({ variant_mode: mode, is_active: active }),
      currentVariants: [row] })
    assert.equal(harness.editors()[0].props.disabled, false)
    assert.match(textContent(harness.render()), /Edit stock/)
  }
  const multiple = managerHarness({ currentVariants: [variant(), variant({
    id: "44444444-4444-4444-8444-444444444444", size: "L", size_normalized: "l",
  })] })
  assert.equal(multiple.editors().length, 2)
  const ineligible = managerHarness({ currentProduct: product({ stock: 1 }) })
  assert.equal(ineligible.editors()[0].props.disabled, true)
})

test("confirmed price save uses exact nullable CAS and owned parent/variant refresh", async () => {
  const harness = managerHarness({ refreshedVariants: [variant({ price_override: 125 })],
    refreshedProduct: product({ price: 110 }) })
  const choice = pricing.parseVendorPriceChoice("custom", "125")
  assert.equal(await harness.save(choice), "saved")
  assert.equal(harness.calls.rpc.length, 1)
  assert.deepEqual({ ...harness.calls.rpc[0].args }, {
    p_variant_id: variantId, p_price_override: 125, p_expected_price_override: null,
  })
  assert.equal(harness.calls.selects.length, 2)
  assert.match(harness.calls.selects.find((call) => call.table === "product_variants").fields, /price_override/)
  assert.equal(harness.editors()[0].props.priceOverride, 125)
  assert.equal(harness.editors()[0].props.parentPrice, 110)
  assert.match(textContent(harness.render()), /Combination price saved/)
})

test("conflict with NULL result and uncertain transport reconcile read-only once", async () => {
  const choice = pricing.parseVendorPriceChoice("custom", "125")
  for (const rpcResult of [
    { data: [{ outcome: "conflict", variant_id: variantId, result_price_override: null }], error: null },
    { data: null, error: { message: "transport" } },
  ]) {
    const harness = managerHarness({ rpcResult, refreshedVariants: [variant({ price_override: 150 })] })
    assert.equal(await harness.save(choice), "review")
    assert.equal(harness.calls.rpc.length, 1)
    assert.equal(harness.editors()[0].props.priceOverride, 150)
    assert.equal(harness.editors()[0].props.baselineReady, true)
    assert.match(textContent(harness.render()), /Review/)
  }
})

test("confirmed mutation followed by failed refresh retains last confirmed value but blocks another save", async () => {
  const harness = managerHarness({ readError: { message: "read failed" } })
  assert.equal(await harness.save(pricing.parseVendorPriceChoice("custom", "125")), "saved")
  assert.equal(harness.editors()[0].props.priceOverride, 125)
  assert.equal(harness.editors()[0].props.baselineReady, false)
  assert.equal(harness.editors()[0].props.disabled, true)
  assert.equal(await harness.save(pricing.parseVendorPriceChoice("custom", "130")), "rejected")
  assert.equal(harness.calls.rpc.length, 1)
  assert.match(textContent(harness.render()), /save was confirmed/)
})

test("Basic malformed refresh envelopes fail closed without replaying a confirmed price save", async () => {
  const malformed = [null, {}, { data: null }, { data: null, error: null },
    { data: [], error: { message: "failed" } }]
  for (const response of malformed) for (const table of ["products", "product_variants"]) {
    const h = managerHarness(table === "products"
      ? { productReadResponse: response }
      : { variantReadResponse: response })
    assert.equal(await h.save(pricing.parseVendorPriceChoice("custom", "125")), "saved")
    assert.equal(h.editors()[0].props.baselineReady, false)
    assert.equal(h.editors()[0].props.disabled, true)
    assert.equal(await h.save(pricing.parseVendorPriceChoice("custom", "130")), "rejected")
    assert.equal(h.calls.rpc.length, 1)
  }
})

test("Basic stock save followed by a malformed refresh blocks price editing", async () => {
  for (const response of [null, {}, { data: null }, { data: [], error: { message: "failed" } }]) {
    const h = managerHarness({ variantReadResponse: response,
      rpcResult: (name, args) => {
        assert.equal(name, "update_vendor_product_variant_stock")
        return { data: [{ outcome: "updated", variant_id: args.p_variant_id,
          result_stock_version: 3 }], error: null }
      } })
    nodes(h.render(), (node) => node.type === "button" && textContent(node) === "Edit stock")[0].props.onClick()
    nodes(h.render(), (node) => node.props?.["aria-label"] === "Variant stock")[0].props.onChange({ target: { value: "6" } })
    await nodes(h.render(), (node) => node.type === "button" && textContent(node) === "Save stock")[0].props.onClick()
    assert.equal(h.calls.rpc.length, 1)
    assert.equal(h.editors()[0].props.baselineReady, false)
    assert.equal(h.editors()[0].props.disabled, true)
  }
})

test("reset to inheritance and no-change preserve exact nullable RPC arguments", async () => {
  const original = variant({ price_override: 125 })
  const reset = managerHarness({ currentVariants: [original],
    refreshedVariants: [variant({ price_override: null })] })
  assert.equal(await reset.save(pricing.parseVendorPriceChoice("inherit")), "saved")
  assert.deepEqual({ ...reset.calls.rpc[0].args }, {
    p_variant_id: variantId, p_price_override: null, p_expected_price_override: 125,
  })
  assert.equal(reset.editors()[0].props.priceOverride, null)
  const noChange = managerHarness({ currentVariants: [original],
    rpcResult: { data: [{ outcome: "no_change", variant_id: variantId,
      result_price_override: 125 }], error: null } })
  assert.equal(await noChange.save(pricing.parseVendorPriceChoice("custom", "125.00")), "saved")
  assert.equal(noChange.calls.rpc.length, 1)
  assert.match(textContent(noChange.render()), /Price is unchanged/)
})

test("an in-flight price RPC blocks a repeated submission", async () => {
  let resolveRpc
  const waiting = new Promise((resolve) => { resolveRpc = resolve })
  const harness = managerHarness({ rpcResult: waiting,
    refreshedVariants: [variant({ price_override: 125 })] })
  const choice = pricing.parseVendorPriceChoice("custom", "125")
  const first = harness.save(choice)
  assert.equal(await harness.save(choice), "rejected")
  assert.equal(harness.calls.rpc.length, 1)
  resolveRpc({ data: [{ outcome: "updated", variant_id: variantId,
    result_price_override: 125 }], error: null })
  assert.equal(await first, "saved")
  assert.equal(harness.calls.rpc.length, 1)
})

test("base product form uses exact text, omits unchanged price, and applies price CAS", async () => {
  const source = read(formFile)
  assert.match(source, /parseVendorPriceText\(price\)/)
  assert.match(source, /type="text"[\s\S]*inputMode="decimal"/)
  assert.match(source, /priceChanged \? \{ price: intendedPrice\.naira \} : \{\}/)
  assert.match(source, /update\.eq\("price", oldPrice!\.naira\)/)
  assert.match(source, /\.select\("id, vendor_id, price"\)\.maybeSingle\(\)/)
  assert.match(source, /uploadedImageUrls\.current\.get\(item\.id\)/)
})

function formHarness({ existing = product(), returned = product(), fresh = product(),
  updateError = null, freshError = null, freshThrows = false,
  onSuccessThrows = false } = {}) {
  const react = statefulReact()
  const calls = { updates: [], filters: [], inserts: [], uploads: [], reads: 0, success: 0 }
  const client = {
    storage: { from() { return {
      async upload(path, file) { calls.uploads.push({ path, file }); return { error: null } },
      getPublicUrl(path) { return { data: { publicUrl: `https://images.example/${path}` } } },
    } } },
    from(table) {
      assert.equal(table, "products")
      return {
        update(payload) {
          calls.updates.push(payload)
          const chain = {
            eq(field, value) { calls.filters.push([field, value]); return chain },
            select() { return chain },
            async maybeSingle() { return typeof returned === "function"
              ? returned() : { data: returned, error: updateError } },
          }
          return chain
        },
        select() {
          calls.reads++
          const chain = { eq() { return chain }, async maybeSingle() {
            if (freshThrows) throw new Error("read failed")
            return typeof fresh === "function" ? fresh() : { data: fresh, error: freshError }
          } }
          return chain
        },
        async insert(payload) { calls.inserts.push(payload); return { error: null } },
      }
    },
  }
  const form = load(formFile, {
    react, "react/jsx-runtime": runtime,
    "lucide-react": new Proxy({}, { get: () => "icon" }),
    "@/components/ui/button": { Button: "button" },
    "@/components/ui/input": { Input: "input" },
    "@/components/ui/use-toast": { toast() {} },
    "@/lib/supabase-browser": { createSupabaseBrowserClient: () => client },
    "@/lib/storefront": { categoryMatchesSlug: () => true },
    "@/lib/utils": { cn: (...parts) => parts.filter(Boolean).join(" "),
      formatNaira: (value) => `NGN ${value}` },
    "@/lib/vendor-categories": { resolveVendorCategoryCode: () => existing ? "fashion" : null },
    "@/lib/vendor/variant-pricing": pricing,
  }).ProductForm
  const props = { product: existing, vendorId,
    categoryOptions: [{ code: "fashion", name: "Fashion", sort_order: 0 }],
    onSuccess: async () => { calls.success++; if (onSuccessThrows) throw new Error("navigation failed") } }
  const render = () => { react.begin(); return form(props) }
  const setPrice = (text) => nodes(render(), (node) => node.props?.inputMode === "decimal")[0]
    .props.onChange({ target: { value: text } })
  const submit = async () => {
    nodes(render(), (node) => node.type === "form")[0].props.onSubmit({ preventDefault() {} })
    if (react.pending()) await react.pending()
  }
  return { react, calls, render, setPrice, submit }
}

test("executed existing form omits numerically unchanged price and verifies current returned price", async () => {
  const h = formHarness({ returned: product({ price: 110 }) })
  h.setPrice("100.00")
  await h.submit()
  assert.equal(h.calls.updates.length, 1)
  assert.equal("price" in h.calls.updates[0], false)
  assert.equal(h.calls.success, 1)
  assert.deepEqual(h.calls.filters, [["id", productId], ["vendor_id", vendorId]])
})

test("executed existing form applies old-price predicate and preserves a conflicted draft", async () => {
  const changed = formHarness({ returned: product({ price: 125 }) })
  changed.setPrice("125.00")
  await changed.submit()
  assert.equal(changed.calls.updates[0].price, 125)
  assert.deepEqual(changed.calls.filters, [["id", productId], ["vendor_id", vendorId], ["price", 100]])
  assert.equal(changed.calls.success, 1)

  const conflicted = formHarness({ returned: null, fresh: product({ price: 150 }) })
  conflicted.setPrice("125")
  await conflicted.submit()
  assert.equal(conflicted.calls.success, 0)
  assert.equal(conflicted.calls.reads, 1)
  assert.equal(conflicted.calls.updates.length, 1)
  assert.match(textContent(conflicted.render()), /Current stored price: NGN 150/)
  assert.equal(nodes(conflicted.render(), (node) => node.props?.inputMode === "decimal")[0].props.value, "125")
})

test("executed form rejects invalid base-price text before any write", async () => {
  const h = formHarness()
  for (const bad of ["", "0", "-1", "1.001", "1e3", "1,000", "10000000000"]) {
    h.setPrice(bad)
    await h.submit()
    assert.match(textContent(h.render()), /Enter an exact price/)
  }
  assert.equal(h.calls.updates.length, 0)
  assert.equal(h.calls.inserts.length, 0)
})

test("executed new-product form accepts exact one-kobo and maximum prices", async () => {
  for (const priceText of ["0.01", "9999999999.99"]) {
    const h = formHarness({ existing: null })
    const setLabel = (label, value) => {
      const target = nodes(h.render(), (node) => node.type === "label" && textContent(node).includes(label))[0]
      nodes(target, (node) => node.type === "input")[0].props.onChange({ target: { value } })
    }
    setLabel("Product Name", "A valid product")
    setLabel("Stock Quantity", "0")
    const category = nodes(h.render(), (node) => node.type === "select" && node.props?.id === "product-category")[0]
    category.props.onChange({ target: { value: "fashion" } })
    h.setPrice(priceText)
    await h.submit()
    assert.equal(h.calls.inserts.length, 1)
    assert.equal(h.calls.inserts[0].price, Number(priceText))
    assert.equal(h.calls.success, 1)
  }
})

test("regression: an untouched base price stays unchanged after a newer-price reconciliation", async () => {
  const h = formHarness({ returned: null, fresh: product({ price: 150 }) })
  await h.submit()
  await h.submit()
  assert.equal(h.calls.updates.length, 2)
  assert.equal("price" in h.calls.updates[0], false)
  assert.equal("price" in h.calls.updates[1], false)
  assert.equal(nodes(h.render(), (node) => node.props?.inputMode === "decimal")[0].props.value, "150")
})

test("regression: failed owned reconciliation blocks direct repeat submission", async () => {
  const h = formHarness({ returned: null, fresh: null })
  h.setPrice("125")
  await h.submit()
  await h.submit()
  assert.equal(h.calls.updates.length, 1)
  assert.equal(nodes(h.render(), (node) => node.type === "button" && node.props?.type === "submit")[0].props.disabled, true)
})

test("regression: an open combination draft cannot silently use a refreshed expected override", async () => {
  const otherId = "44444444-4444-4444-8444-444444444444"
  const h = managerHarness({
    currentVariants: [variant(), variant({ id: otherId, size: "L", size_normalized: "l", price_override: 100 })],
    refreshedVariants: [variant({ price_override: 120 }), variant({ id: otherId, size: "L", size_normalized: "l", price_override: 150 })],
  })
  const react = statefulReact()
  const editor = load(editorFile, {
    react, "react/jsx-runtime": runtime,
    "@/components/ui/button": { Button: "button" },
    "@/components/ui/input": { Input: "input" },
    "@/lib/utils": { formatNaira: (value) => `NGN ${value}` },
    "@/lib/vendor/variant-pricing": pricing,
  }).VariantPriceEditor
  const render = () => { react.begin(); return editor(h.editors().find((node) => node.props.variantId === otherId).props) }
  let tree = render()
  nodes(tree, (node) => node.props?.["aria-label"] === `Edit price for combination ${otherId}`)[0].props.onClick()
  tree = render()
  nodes(tree, (node) => node.props?.type === "radio")[1].props.onChange()
  tree = render()
  nodes(tree, (node) => node.props?.inputMode === "decimal")[0].props.onChange({ target: { value: "130" } })
  await h.save(pricing.parseVendorPriceChoice("custom", "120"))
  tree = render()
  assert.equal(nodes(tree, (node) => node.props?.inputMode === "decimal")[0].props.value, "130")
  const save = nodes(tree, (node) => node.type === "button" && textContent(node) === "Save price")[0]
  if (!save.props.disabled) await save.props.onClick()
  assert.equal(h.calls.rpc.length, 1)
  assert.match(textContent(render()), /Review|changed/i)
})

test("failed owned reads of every shape block later product writes and retain the draft", async () => {
  const failures = [
    { fresh: null },
    { freshError: { message: "transport" } },
    { freshThrows: true },
    { fresh: () => undefined },
    { fresh: () => ({ data: product() }) },
    { fresh: { id: productId, vendor_id: productId, price: 100 } },
    { fresh: { id: vendorId, vendor_id: vendorId, price: 100 } },
    { fresh: { id: productId, vendor_id: vendorId } },
    { fresh: { id: productId, vendor_id: vendorId, price: "1.001" } },
  ]
  for (const failure of failures) {
    const h = formHarness({ returned: null, ...failure })
    h.setPrice("125")
    await h.submit()
    assert.equal(nodes(h.render(), (node) => node.props?.inputMode === "decimal")[0].props.value, "125")
    assert.equal(nodes(h.render(), (node) => node.type === "button" && node.props?.type === "submit")[0].props.disabled, true)
    await h.submit()
    assert.equal(h.calls.updates.length, 1)
    assert.equal(h.calls.reads, 1)
    assert.match(textContent(h.render()), /Reload before trying again/)
  }
})

test("a product reload provides a fresh verified baseline after failed reconciliation", async () => {
  const failed = formHarness({ returned: null, fresh: null })
  failed.setPrice("125")
  await failed.submit()
  await failed.submit()
  assert.equal(failed.calls.updates.length, 1)

  const reloaded = formHarness({ existing: product({ price: 150 }), returned: product({ price: 125 }) })
  reloaded.setPrice("125")
  await reloaded.submit()
  assert.equal(reloaded.calls.updates.length, 1)
  assert.deepEqual(reloaded.calls.filters, [["id", productId], ["vendor_id", vendorId], ["price", 150]])
})

test("base-price conflict keeps deliberate draft until explicit review; returning to stored price omits price", async () => {
  const h = formHarness({ returned: null, fresh: product({ price: 150 }) })
  h.setPrice("125")
  await h.submit()
  assert.equal(h.calls.updates.length, 1)
  assert.equal(h.calls.updates[0].price, 125)
  assert.equal(nodes(h.render(), (node) => node.props?.inputMode === "decimal")[0].props.value, "125")
  await h.submit()
  assert.equal(h.calls.updates.length, 1)
  nodes(h.render(), (node) => node.type === "button" && textContent(node) === "Review current price and keep my draft")[0].props.onClick()
  h.setPrice("150.00")
  await h.submit()
  assert.equal(h.calls.updates.length, 2)
  assert.equal("price" in h.calls.updates[1], false)
})

test("pending form price input cannot replace the submitted intent", async () => {
  let releaseUpdate
  const waitForUpdate = new Promise((resolve) => { releaseUpdate = resolve })
  const h = formHarness({ returned: () => waitForUpdate })
  h.setPrice("125")
  nodes(h.render(), (node) => node.type === "form")[0].props.onSubmit({ preventDefault() {} })
  const priceInput = nodes(h.render(), (node) => node.props?.inputMode === "decimal")[0]
  assert.equal(priceInput.props.disabled, true)
  priceInput.props.onChange({ target: { value: "175" } })
  assert.equal(nodes(h.render(), (node) => node.props?.inputMode === "decimal")[0].props.value, "125")
  releaseUpdate({ data: product({ price: 125 }), error: null })
  await h.react.pending()
  assert.equal(h.calls.updates[0].price, 125)
})

test("confirmed product save and failed navigation report success without replay", async () => {
  const h = formHarness({ onSuccessThrows: true })
  await h.submit()
  assert.match(textContent(h.render()), /Product saved, but navigation did not finish/)
  assert.equal(nodes(h.render(), (node) => node.type === "button" && node.props?.type === "submit")[0].props.disabled, true)
  await h.submit()
  assert.equal(h.calls.updates.length, 1)
})

test("conflict review retains a successful image upload reference", async () => {
  const h = formHarness({ returned: null, fresh: product({ price: 150 }) })
  const fileInput = nodes(h.render(), (node) => node.props?.type === "file")[0]
  fileInput.props.onChange({ target: { files: [{ type: "image/png", size: 10, name: "sample.png" }], value: "sample.png" } })
  h.setPrice("125")
  await h.submit()
  assert.equal(h.calls.uploads.length, 1)
  nodes(h.render(), (node) => node.type === "button" && textContent(node) === "Review current price and keep my draft")[0].props.onClick()
  await h.submit()
  assert.equal(h.calls.uploads.length, 1)
  assert.equal(h.calls.updates[0].images[0], h.calls.updates[1].images[0])
  assert.deepEqual(h.calls.filters.slice(-3), [["id", productId], ["vendor_id", vendorId], ["price", 150]])
})

function openPriceEditor(initialOverride, initialParent = 100, result = "saved") {
  const react = statefulReact(), calls = []
  const editor = load(editorFile, {
    react, "react/jsx-runtime": runtime,
    "@/components/ui/button": { Button: "button" },
    "@/components/ui/input": { Input: "input" },
    "@/lib/utils": { formatNaira: (value) => `NGN ${value}` },
    "@/lib/vendor/variant-pricing": pricing,
  }).VariantPriceEditor
  const props = { variantId, parentPrice: initialParent, priceOverride: initialOverride,
    disabled: false, baselineReady: true, pending: false, priceWritesEnabled: true,
    onSave: async (choice, expected) => { calls.push({ choice, expected }); return result } }
  const render = () => { react.begin(); return editor(props) }
  nodes(render(), (node) => node.props?.["aria-label"] === `Edit price for combination ${variantId}`)[0].props.onClick()
  const save = async () => {
    const button = nodes(render(), (node) => node.type === "button" && textContent(node) === "Save price")[0]
    if (!button.props.disabled) await button.props.onClick()
  }
  const review = () => nodes(render(), (node) => node.type === "button" &&
    textContent(node) === "Review latest price and keep my draft")[0].props.onClick()
  return { props, calls, render, save, review }
}

test("shared editor preserves custom and NULL baselines across concurrent changes", async () => {
  for (const [original, latest] of [[100, 150], [null, 150], [100, null]]) {
    const h = openPriceEditor(original)
    nodes(h.render(), (node) => node.props?.type === "radio")[1].props.onChange()
    nodes(h.render(), (node) => node.props?.inputMode === "decimal")[0].props.onChange({ target: { value: "130" } })
    h.props.priceOverride = latest
    assert.equal(nodes(h.render(), (node) => node.props?.inputMode === "decimal")[0].props.value, "130")
    await h.save()
    assert.equal(h.calls.length, 0)
    assert.match(textContent(h.render()), /Latest verified price/)
    h.review()
    await h.save()
    assert.equal(h.calls.length, 1)
    assert.equal(h.calls[0].expected.price?.naira ?? null, latest)
    assert.equal(h.calls[0].choice.price.naira, 130)
  }
})

test("inherited draft protects explicit NULL and parent-only changes leave override baseline intact", async () => {
  const inherited = openPriceEditor(null)
  inherited.props.priceOverride = 100
  await inherited.save()
  assert.equal(inherited.calls.length, 0)
  inherited.review()
  await inherited.save()
  assert.equal(inherited.calls[0].choice.mode, "inherit")
  assert.equal(inherited.calls[0].expected.price.naira, 100)

  const parentOnly = openPriceEditor(100)
  parentOnly.props.parentPrice = 150
  await parentOnly.save()
  assert.equal(parentOnly.calls.length, 1)
  assert.equal(parentOnly.calls[0].expected.price.naira, 100)
  assert.equal(parentOnly.calls[0].choice.mode, "custom")
})

test("uncertain editor outcome requires explicit review even when refreshed override is unchanged", async () => {
  const h = openPriceEditor(100, 100, "review")
  nodes(h.render(), (node) => node.props?.type === "radio")[1].props.onChange()
  nodes(h.render(), (node) => node.props?.inputMode === "decimal")[0].props.onChange({ target: { value: "130" } })
  await h.save()
  await h.save()
  assert.equal(h.calls.length, 1)
  h.props.baselineReady = false
  assert.equal(nodes(h.render(), (node) => node.type === "button" && textContent(node) === "Save price")[0].props.disabled, true)
  h.props.baselineReady = true
  h.review()
  await h.save()
  assert.equal(h.calls.length, 2)
})

test("manager rejects a stale expected override and a deleted combination after sibling refresh", async () => {
  const otherId = "44444444-4444-4444-8444-444444444444"
  const original = variant({ id: otherId, size: "L", size_normalized: "l", price_override: 100 })
  const h = managerHarness({ currentVariants: [variant(), original],
    refreshedVariants: [variant({ price_override: 120 }), { ...original, price_override: 150 }] })
  const stale = h.editors().find((node) => node.props.variantId === otherId).props.onSave
  const oldExpected = pricing.parseStoredPriceOverride(original)
  await h.save(pricing.parseVendorPriceChoice("custom", "120"))
  assert.equal(await stale(pricing.parseVendorPriceChoice("custom", "130"), oldExpected), "review")
  assert.equal(h.calls.rpc.length, 1)

  const deleted = managerHarness({ currentVariants: [variant(), original],
    refreshedVariants: [variant({ price_override: 120 })] })
  const deletedCallback = deleted.editors().find((node) => node.props.variantId === otherId).props.onSave
  await deleted.save(pricing.parseVendorPriceChoice("custom", "120"))
  assert.equal(deleted.editors().some((node) => node.props.variantId === otherId), false)
  assert.equal(await deletedCallback(pricing.parseVendorPriceChoice("custom", "130"), oldExpected), "rejected")
  assert.equal(deleted.calls.rpc.length, 1)
})

test("manager refuses malformed editor expected prices before RPC", async () => {
  const h = managerHarness({ currentVariants: [variant({ price_override: 100 })] })
  const save = h.editors()[0].props.onSave
  const desired = pricing.parseVendorPriceChoice("custom", "130")
  for (const expected of [{ valid: true, price: { kobo: 10000, naira: 101 } },
    { valid: true, price: { kobo: 10000.5, naira: 100 } }, { valid: false }]) {
    assert.equal(await save(desired, expected), "rejected")
  }
  assert.equal(h.calls.rpc.length, 0)
})

test("actual editor and manager require fresh conflict review before a second price RPC", async () => {
  const h = managerHarness({ currentVariants: [variant({ price_override: 100 })],
    refreshedVariants: [variant({ price_override: 150 })],
    rpcResult: (_name, args) => ({ data: [{
      outcome: args.p_expected_price_override === 100 ? "conflict" : "updated",
      variant_id: variantId,
      result_price_override: args.p_expected_price_override === 100 ? 150 : args.p_price_override,
    }], error: null }) })
  const react = statefulReact()
  const editor = load(editorFile, {
    react, "react/jsx-runtime": runtime,
    "@/components/ui/button": { Button: "button" },
    "@/components/ui/input": { Input: "input" },
    "@/lib/utils": { formatNaira: (value) => `NGN ${value}` },
    "@/lib/vendor/variant-pricing": pricing,
  }).VariantPriceEditor
  const render = () => { react.begin(); return editor(h.editors()[0].props) }
  nodes(render(), (node) => node.props?.["aria-label"] === `Edit price for combination ${variantId}`)[0].props.onClick()
  nodes(render(), (node) => node.props?.type === "radio")[1].props.onChange()
  nodes(render(), (node) => node.props?.inputMode === "decimal")[0].props.onChange({ target: { value: "130" } })
  await nodes(render(), (node) => node.type === "button" && textContent(node) === "Save price")[0].props.onClick()
  assert.equal(h.calls.rpc.length, 1)
  assert.equal(h.calls.rpc[0].args.p_expected_price_override, 100)
  assert.equal(nodes(render(), (node) => node.props?.inputMode === "decimal")[0].props.value, "130")
  assert.match(textContent(render()), /Latest verified price: NGN 150/)
  assert.equal(nodes(render(), (node) => node.type === "button" && textContent(node) === "Save price")[0].props.disabled, true)
  nodes(render(), (node) => node.type === "button" &&
    textContent(node) === "Review latest price and keep my draft")[0].props.onClick()
  h.setRefreshedVariants([variant({ price_override: 130 })])
  await nodes(render(), (node) => node.type === "button" && textContent(node) === "Save price")[0].props.onClick()
  assert.equal(h.calls.rpc.length, 2)
  assert.equal(h.calls.rpc[1].args.p_expected_price_override, 150)
  assert.equal(h.calls.rpc[1].args.p_price_override, 130)
  assert.equal(h.editors()[0].props.priceOverride, 130)
})
