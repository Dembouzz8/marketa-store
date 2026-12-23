import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import vm from "node:vm"
import ts from "typescript"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const read = (file) => fs.readFileSync(path.join(root, file), "utf8")
const jsx = (type, props, key) => ({ type, props: props ?? {}, key })
const runtime = { jsx, jsxs: jsx, Fragment: "fragment" }
function load(file, mocks = {}) {
  const output = ts.transpileModule(read(file), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } }).outputText
  const loaded = { exports: {} }
  vm.runInNewContext(output, {
    module: loaded, exports: loaded.exports, console,
    require(name) {
      if (name in mocks) return mocks[name]
      throw new Error(`Unexpected module ${name} in ${file}`)
    },
  }, { filename: file })
  return loaded.exports
}
const structural = load("src/lib/public-product-variants.ts")
const pricing = load("src/lib/public-pricing.ts", {
  "@/lib/public-product-variants": structural,
})
const selection = load("src/lib/product-variant-selection.ts")
const cartModel = load("src/lib/cart-model.ts", {
  "@/lib/public-product-variants": structural,
  "@/lib/public-pricing": pricing,
})
const ids = {
  product: "11111111-1111-4111-8111-111111111111",
  other: "11111111-1111-4111-8111-111111111112",
  vendor: "22222222-2222-4222-8222-222222222222",
  storage: "33333333-3333-4333-8333-333333333333",
  colour: "44444444-4444-4444-8444-444444444444",
  finish: "55555555-5555-4555-8555-555555555555",
  a: "66666666-6666-4666-8666-666666666661",
  b: "66666666-6666-4666-8666-666666666662",
  black: "77777777-7777-4777-8777-777777777771",
  white: "77777777-7777-4777-8777-777777777772",
  matte: "88888888-8888-4888-8888-888888888881",
  gloss: "88888888-8888-4888-8888-888888888882",
  v1: "99999999-9999-4999-8999-999999999991",
  v2: "99999999-9999-4999-8999-999999999992",
  v3: "99999999-9999-4999-8999-999999999993",
  v4: "99999999-9999-4999-8999-999999999994",
}
const axis = (id, label, position, values) => ({ id, label, position,
  values: values.map(([valueId, valueLabel], index) => ({ id: valueId,
    label: valueLabel, position: index,
    swatch_hex: label === "Colour" ? (index === 0 ? "#000000" : "#FFFFFF") : null })) })
const combination = (variantId, stock, price, values) => ({ variant_id: variantId,
  stock, unit_amount_kobo: price,
  selections: values.map(([axisId, valueId]) => ({ axis_id: axisId, value_id: valueId })) })
function twoAxis() {
  return { product_id: ids.product, variant_mode: "options",
    axes: [axis(ids.storage, "Storage", 1, [[ids.a, "128 GB"], [ids.b, "256 GB"]]),
      axis(ids.colour, "Colour", 2, [[ids.black, "Black"], [ids.white, "White"]])],
    combinations: [
      combination(ids.v1, 3, 100000, [[ids.storage, ids.a], [ids.colour, ids.black]]),
      combination(ids.v2, 2, 105000, [[ids.storage, ids.a], [ids.colour, ids.white]]),
      combination(ids.v3, 4, 120000, [[ids.storage, ids.b], [ids.colour, ids.black]]),
      combination(ids.v4, 5, 130000, [[ids.storage, ids.b], [ids.colour, ids.white]]),
    ] }
}
function oneAxis(mode = "size", prices = [100000, 120000]) {
  const label = mode === "colour" ? "Colour" : "Size"
  const values = mode === "colour"
    ? [[ids.black, "Black"], [ids.white, "White"]]
    : [[ids.a, "Small"], [ids.b, "Large"]]
  const axisId = mode === "colour" ? ids.colour : ids.storage
  return { product_id: ids.product, variant_mode: mode,
    axes: [axis(axisId, label, 1, values)],
    combinations: [combination(ids.v1, 3, prices[0], [[axisId, values[0][0]]]),
      combination(ids.v2, 2, prices[1], [[axisId, values[1][0]]])] }
}
function threeAxis() {
  const raw = twoAxis()
  raw.axes.push(axis(ids.finish, "Finish", 3,
    [[ids.matte, "Matte"], [ids.gloss, "Gloss"]]))
  raw.combinations = [
    combination(ids.v1, 3, 100000, [[ids.storage, ids.a], [ids.colour, ids.black], [ids.finish, ids.matte]]),
    combination(ids.v2, 2, 130000, [[ids.storage, ids.b], [ids.colour, ids.white], [ids.finish, ids.gloss]]),
  ]
  return raw
}
function productFor(raw = twoAxis(), overrides = {}) {
  const available = raw.combinations.filter((item) => item.stock > 0)
  const amounts = available.map((item) => item.unit_amount_kobo).filter((amount) => typeof amount === "number")
  return { id: raw.product_id, vendor_id: ids.vendor, name: "Test product",
    description: "Description", category: null, images: [], is_active: true,
    created_at: "2026-12-01", variant_mode: raw.variant_mode, price: 1000,
    stock: 0, available_stock: available.reduce((sum, item) => sum + item.stock, 0),
    has_in_stock_combination: available.length > 0,
    catalogue_min_amount_kobo: available.length ? Math.min(...amounts) : null,
    catalogue_max_amount_kobo: available.length ? Math.max(...amounts) : null,
    ...overrides }
}
const parsed = (raw) => pricing.parsePricedPublicVariantProjection(raw, raw.product_id)
const label = (price) => price.kind === "invalid" ? "Price unavailable"
  : price.kind === "out-of-stock" ? "Out of stock"
    : `${price.kind === "ranged" ? "From " : ""}${pricing.formatPublicKobo(price.minKobo)}`
const clone = (value) => JSON.parse(JSON.stringify(value))

test("initial, partial and exact prices follow explicit basic and universal combinations", () => {
  for (const mode of ["size", "colour"]) {
    const projection = parsed(oneAxis(mode))
    assert.ok(projection)
    assert.equal(label(pricing.getPricedSelectionPrice(projection, {})), "From ₦1,000")
    const axisId = projection.axes[0].id
    const valueId = projection.axes[0].values[1].id
    const selected = selection.reconcileVariantSelection(projection, {}, axisId, valueId)
    assert.equal(selection.resolveSelectedVariant(projection, selected)?.variant_id, ids.v2)
    assert.equal(label(pricing.getPricedSelectionPrice(projection, selected)), "₦1,200")
  }
  const projection = parsed(twoAxis())
  assert.ok(projection)
  assert.equal(label(pricing.getPricedSelectionPrice(projection, {})), "From ₦1,000")
  const storage = selection.reconcileVariantSelection(projection, {}, ids.storage, ids.b)
  assert.equal(label(pricing.getPricedSelectionPrice(projection, storage)), "From ₦1,200")
  const white = selection.reconcileVariantSelection(projection, storage, ids.colour, ids.white)
  assert.equal(selection.resolveSelectedVariant(projection, white)?.variant_id, ids.v4)
  assert.equal(label(pricing.getPricedSelectionPrice(projection, white)), "₦1,300")
  const changed = selection.reconcileVariantSelection(projection, white, ids.storage, ids.a)
  assert.equal(label(pricing.getPricedSelectionPrice(projection, changed)), "₦1,050")
  const reverse = selection.reconcileVariantSelection(projection, {}, ids.colour, ids.black)
  const complete = selection.reconcileVariantSelection(projection, reverse, ids.storage, ids.a)
  assert.equal(selection.resolveSelectedVariant(projection, complete)?.variant_id, ids.v1)
  assert.equal(label(pricing.getPricedSelectionPrice(projection, complete)), "₦1,000")
})

test("priced summaries cover inherited, custom, equal, fractional and boundary money", () => {
  for (const [prices, expected] of [
    [[100000, 100000], "₦1,000"],
    [[120000, 130000], "From ₦1,200"],
    [[80000, 90000], "From ₦800"],
    [[100000, 120000], "From ₦1,000"],
    [[1, 100050], "From ₦0.01"],
    [[999999999999, 999999999999], "₦9,999,999,999.99"],
  ]) {
    const raw = oneAxis("size", prices)
    const projection = parsed(raw)
    assert.ok(projection)
    assert.equal(label(pricing.getPricedSelectionPrice(projection, {})), expected)
  }
  assert.equal(pricing.formatPublicKobo(100050), "₦1,000.50")
  const equal = parsed(oneAxis("size", [100000, 100000]))
  assert.equal(pricing.getPricedSelectionPrice(equal, {}).kind, "fixed")
  assert.equal(selection.resolveSelectedVariant(equal, {}), null)
})

test("sparse three-axis options and reverse selection never invent combinations", () => {
  const raw = threeAxis()
  const projection = parsed(raw)
  assert.ok(projection)
  let selected = selection.reconcileVariantSelection(projection, {}, ids.finish, ids.gloss)
  assert.equal(label(pricing.getPricedSelectionPrice(projection, selected)), "₦1,300")
  assert.equal(selection.resolveSelectedVariant(projection, selected), null)
  selected = selection.reconcileVariantSelection(projection, selected, ids.colour, ids.white)
  selected = selection.reconcileVariantSelection(projection, selected, ids.storage, ids.b)
  assert.equal(selection.resolveSelectedVariant(projection, selected)?.variant_id, ids.v2)
  assert.equal(label(pricing.getPricedSelectionPrice(projection, selected)), "₦1,300")
  assert.equal(pricing.getPricedSelectionPrice(projection, { [ids.storage]: ids.a,
    [ids.colour]: ids.white }).kind, "invalid")
  assert.equal(pricing.getPricedSelectionPrice(projection, { [ids.other]: ids.a }).kind, "invalid")
  assert.equal(pricing.getPricedSelectionPrice(projection, { [ids.storage]: ids.white }).kind, "invalid")
  assert.equal(pricing.isPricedDetailSnapshotConsistent(productFor(raw), projection), true)
  assert.equal(pricing.isPricedDetailSnapshotConsistent(productFor(raw, { category: "Fashion" }), projection), true)
})

test("sold-out and malformed money fail closed without losing physical availability", () => {
  const cheapestSoldOut = oneAxis("size", [100000, 120000])
  cheapestSoldOut.combinations[0].stock = 0
  const projection = parsed(cheapestSoldOut)
  assert.equal(label(pricing.getPricedSelectionPrice(projection, {})), "₦1,200")
  assert.equal(pricing.isPricedDetailSnapshotConsistent(productFor(cheapestSoldOut), projection), true)
  const soldOut = clone(cheapestSoldOut)
  soldOut.combinations[1].stock = 0
  soldOut.combinations[0].unit_amount_kobo = null
  assert.equal(label(pricing.getPricedSelectionPrice(parsed(soldOut), {})), "Out of stock")
  assert.equal(pricing.isPricedDetailSnapshotConsistent(productFor(soldOut), parsed(soldOut)), true)
  for (const invalid of [undefined, null, 0, -1, 1.5, 1000000000000, Infinity, NaN]) {
    const raw = oneAxis()
    if (invalid === undefined) delete raw.combinations[0].unit_amount_kobo
    else raw.combinations[0].unit_amount_kobo = invalid
    assert.equal(parsed(raw), null, String(invalid))
  }
  const duplicate = oneAxis()
  duplicate.combinations[1].variant_id = ids.v1
  assert.equal(parsed(duplicate), null)
  const duplicateIdentity = oneAxis()
  duplicateIdentity.combinations[1].selections = duplicateIdentity.combinations[0].selections
  assert.equal(parsed(duplicateIdentity), null)
  const wrongProduct = oneAxis()
  wrongProduct.product_id = ids.other
  assert.equal(pricing.parsePricedPublicVariantProjection(wrongProduct, ids.product), null)
  const wrongMode = oneAxis()
  wrongMode.variant_mode = "colour"
  assert.equal(parsed(wrongMode), null)
  const product = productFor(oneAxis())
  const valid = parsed(oneAxis())
  for (const override of [{ price: 0 }, { price: -1 }, { price: null },
    { price: 10000000000 }, { available_stock: 99 },
    { catalogue_min_amount_kobo: 90000 }, { catalogue_max_amount_kobo: 130000 },
    { variant_mode: "colour" }, { id: ids.other }]) {
    assert.equal(pricing.isPricedDetailSnapshotConsistent({ ...product, ...override }, valid), false,
      JSON.stringify(override))
  }
})

function hooks() {
  let states = [], refs = [], effects = [], memos = []
  let stateIndex = 0, refIndex = 0, effectIndex = 0, memoIndex = 0
  let stateWrites = 0
  const sameDeps = (first, second) => Array.isArray(first) && Array.isArray(second)
    && first.length === second.length
    && first.every((value, index) => Object.is(value, second[index]))
  return {
    begin() { stateIndex = 0; refIndex = 0; effectIndex = 0; memoIndex = 0 },
    useState(initial) {
      const index = stateIndex++
      if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial
      return [states[index], (value) => {
        const next = typeof value === "function" ? value(states[index]) : value
        if (!Object.is(states[index], next)) stateWrites += 1
        states[index] = next
      }]
    },
    useRef(initial) {
      const index = refIndex++
      if (!(index in refs)) refs[index] = { current: initial }
      return refs[index]
    },
    useMemo(factory, deps) {
      const index = memoIndex++
      if (!memos[index] || !sameDeps(deps, memos[index].deps)) {
        memos[index] = { deps, value: factory() }
      }
      return memos[index].value
    },
    useLayoutEffect(callback, deps) {
      const index = effectIndex++
      const prior = effects[index]
      if (!prior || !sameDeps(deps, prior.deps)) {
        prior?.cleanup?.()
        effects[index] = { deps, cleanup: callback() }
      }
    },
    unmount() { effects.forEach((effect) => effect?.cleanup?.()); effects = [] },
    remount() {
      this.unmount()
      states = []; refs = []; memos = []
      this.begin()
    },
    writes() { return stateWrites },
  }
}
function nodes(tree, predicate, found = []) {
  if (Array.isArray(tree)) { tree.forEach((item) => nodes(item, predicate, found)); return found }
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
function componentHarness() {
  const react = hooks(), added = [], toasts = []
  let mountedType = null, mountedKey = null
  const store = { useCartStore: (selector) => selector({ addItem(item) {
    added.push(item)
    return "applied"
  } }) }
  const shared = { react, "react/jsx-runtime": runtime,
    "lucide-react": { Minus: "minus-icon", Plus: "plus-icon" },
    "@/components/ui/button": { Button: "button" },
    "@/components/product-purchase-presentation": {
      ProductSubtotal: "product-subtotal", ProductPayNote: "pay-note", ProductStickyAction: "sticky-action",
    },
    "@/lib/cart-model": cartModel,
    "@/lib/public-pricing": pricing,
    "@/lib/product-variant-selection": selection,
    "@/lib/store": store,
    "@/lib/utils": { cn: (...values) => values.filter(Boolean).join(" ") },
  }
  const selector = load("src/components/product-variant-selector.tsx", shared)
  const actions = load("src/components/product-actions.tsx", {
    ...shared, "@/components/product-variant-selector": selector,
    "@/components/ui/use-toast": { toast: (value) => toasts.push(value) },
  })
  function render(product, projection, cartEnabled = true, checkoutEnabled = true) {
    const wrapper = actions.ProductActions({ product, variantProjection: projection,
      variantCartEnabled: cartEnabled, variantCheckoutEnabled: checkoutEnabled,
      children: jsx("section", { children: "DESCRIPTION" }) })
    const actionNode = nodes(wrapper, (node) => node.type === selector.ProductVariantSelector
      || typeof node.type === "function" && node.type.name === "OrdinaryProductActions")[0]
    assert.ok(actionNode)
    if (mountedType && (mountedType !== actionNode.type || mountedKey !== actionNode.key)) {
      react.remount()
    }
    mountedType = actionNode.type
    mountedKey = actionNode.key
    react.begin()
    return actionNode.type(actionNode.props)
  }
  return { render, added, toasts, writes: react.writes, unmount() {
    react.remount()
    mountedType = null
    mountedKey = null
  } }
}
const mainPrice = (tree) => content(nodes(tree, (node) => node.type === "p"
  && String(node.props?.className ?? "").includes("rd-price"))[0]).split(" to ")[0]
const optionButton = (tree, label) => nodes(tree, (node) => node.type === "button"
  && node.props?.["aria-pressed"] !== undefined && content(node).includes(label))[0]
const cartButton = (tree) => nodes(tree, (node) => node.type === "button"
  && content(node).includes("Add to basket"))[0]

test("mocked React memo cache respects hook position, Object.is and dependency length", () => {
  const react = hooks()
  react.begin()
  assert.equal(react.useMemo(() => "first", [1, NaN]), "first")
  assert.equal(react.useMemo(() => "second", [1]), "second")
  react.begin()
  assert.equal(react.useMemo(() => "changed", [1, NaN]), "first")
  assert.equal(react.useMemo(() => "changed", [1, 2]), "changed")
  react.begin()
  assert.equal(react.useMemo(() => "shorter", [1]), "shorter")
  assert.equal(react.useMemo(() => "third", [1, 2]), "changed")
})

test("actual detail selector updates its one main unit price with reconciled selection", () => {
  const raw = twoAxis(), product = productFor(raw), projection = parsed(raw)
  const app = componentHarness()
  let tree = app.render(product, projection)
  assert.equal(mainPrice(tree), "From ₦1,000")
  assert.equal(content(nodes(tree, node => node.type === "p" && node.props.className === "rd-price")[0]), "From ₦1,000 to ₦1,300")
  assert.equal(nodes(tree, node => node.type === "product-subtotal")[0].props.unitKobo, null)
  assert.equal(content(tree).includes("DESCRIPTION"), true)
  optionButton(tree, "256 GB").props.onClick()
  tree = app.render(product, projection)
  assert.equal(mainPrice(tree), "From ₦1,200")
  assert.equal(cartButton(tree).props.disabled, true)
  optionButton(tree, "White").props.onClick()
  tree = app.render(product, projection)
  assert.equal(mainPrice(tree), "₦1,300")
  assert.equal(nodes(tree, node => node.type === "product-subtotal")[0].props.unitKobo, 130000)
  assert.equal(cartButton(tree).props.disabled, false)
  cartButton(tree).props.onClick()
  assert.equal(app.added.length, 1)
  assert.equal(app.added[0].unit_amount_kobo, 130000)
  optionButton(tree, "128 GB").props.onClick()
  tree = app.render(product, projection)
  assert.equal(mainPrice(tree), "₦1,050")
  optionButton(tree, "Black").props.onClick()
  tree = app.render(product, projection)
  assert.equal(mainPrice(tree), "₦1,000")
  assert.equal(cartButton(tree).props.disabled, false)
  cartButton(tree).props.onClick()
  assert.equal(app.added.length, 2)
  assert.equal(app.added[1].product.price, 1000)
  assert.equal(app.added[1].unit_amount_kobo, 100000)
  assert.equal(app.added[1].variant.variant_id, ids.v1)
  assert.equal(app.toasts.length, 0)
})

test("actual three-axis and equal-price controls keep incomplete selections non-purchasable", () => {
  const raw = threeAxis(), product = productFor(raw), projection = parsed(raw)
  const app = componentHarness()
  let tree = app.render(product, projection)
  optionButton(tree, "Gloss").props.onClick()
  tree = app.render(product, projection)
  assert.equal(mainPrice(tree), "₦1,300")
  assert.equal(cartButton(tree).props.disabled, true)
  optionButton(tree, "White").props.onClick()
  tree = app.render(product, projection)
  assert.equal(cartButton(tree).props.disabled, true)
  optionButton(tree, "256 GB").props.onClick()
  tree = app.render(product, projection)
  assert.equal(mainPrice(tree), "₦1,300")
  assert.equal(cartButton(tree).props.disabled, false)
  cartButton(tree).props.onClick()
  assert.equal(app.added[0].unit_amount_kobo, 130000)
  const equalRaw = oneAxis("size", [100000, 100000])
  const equalApp = componentHarness()
  tree = equalApp.render(productFor(equalRaw), parsed(equalRaw))
  assert.equal(mainPrice(tree), "₦1,000")
  assert.equal(cartButton(tree).props.disabled, true)
  optionButton(tree, "Small").props.onClick()
  tree = equalApp.render(productFor(equalRaw), parsed(equalRaw))
  assert.equal(cartButton(tree).props.disabled, false)
})

test("sold-out options stay disabled and custom prices below base enter exact cart money", () => {
  const raw = oneAxis("size", [80000, 100000])
  raw.combinations[1].stock = 0
  const product = productFor(raw), projection = parsed(raw)
  const app = componentHarness()
  let tree = app.render(product, projection)
  assert.equal(mainPrice(tree), "₦800")
  assert.equal(optionButton(tree, "Large").props.disabled, true)
  optionButton(tree, "Small").props.onClick()
  tree = app.render(product, projection)
  assert.equal(mainPrice(tree), "₦800")
  assert.equal(cartButton(tree).props.disabled, false)
  cartButton(tree).props.onClick()
  assert.equal(app.added.length, 1)
  assert.equal(app.added[0].unit_amount_kobo, 80000)
  const out = clone(raw)
  out.combinations[0].stock = 0
  tree = app.render(productFor(out), parsed(out))
  assert.equal(mainPrice(tree), "Out of stock")
  assert.equal(cartButton(tree).props.disabled, true)
  const updated = clone(oneAxis("size", [100000, 120000]))
  const stockApp = componentHarness()
  let stockTree = stockApp.render(productFor(updated), parsed(updated))
  optionButton(stockTree, "Small").props.onClick()
  stockTree = stockApp.render(productFor(updated), parsed(updated))
  assert.equal(mainPrice(stockTree), "₦1,000")
  updated.combinations[0].stock = 0
  stockTree = stockApp.render(productFor(updated), parsed(updated))
  assert.equal(mainPrice(stockTree), "₦1,200")
  assert.equal(cartButton(stockTree).props.disabled, true)
})

test("stale callbacks, changed projections and route changes cannot add old selections", () => {
  const raw = twoAxis(), product = productFor(raw), projection = parsed(raw)
  const app = componentHarness()
  let tree = app.render(product, projection)
  optionButton(tree, "128 GB").props.onClick()
  tree = app.render(product, projection)
  optionButton(tree, "Black").props.onClick()
  tree = app.render(product, projection)
  const staleAdd = cartButton(tree).props.onClick
  optionButton(tree, "256 GB").props.onClick()
  staleAdd()
  assert.equal(app.added.length, 0)
  tree = app.render(product, projection)
  assert.equal(mainPrice(tree), "₦1,200")
  const updatedRaw = clone(raw)
  updatedRaw.combinations[2].unit_amount_kobo = 125000
  const updatedProduct = productFor(updatedRaw)
  const updatedProjection = parsed(updatedRaw)
  tree = app.render(updatedProduct, updatedProjection)
  assert.equal(mainPrice(tree), "₦1,250")
  staleAdd()
  assert.equal(app.added.length, 0)
  const removed = clone(updatedRaw)
  removed.combinations.splice(2, 1)
  tree = app.render(productFor(removed), parsed(removed))
  assert.equal(mainPrice(tree), `From ${pricing.formatPublicKobo(100000)}`)
  assert.equal(cartButton(tree).props.disabled, true)
  app.unmount()
  staleAdd()
  assert.equal(app.added.length, 0)
  const next = clone(twoAxis())
  next.product_id = ids.other
  const nextProduct = productFor(next)
  const nextApp = componentHarness()
  assert.equal(mainPrice(nextApp.render(nextProduct, parsed(next))), "From ₦1,000")
})

test("detail controls fail closed on conflicting reads, invalid money and cart ceiling", () => {
  const raw = oneAxis(), product = productFor(raw), projection = parsed(raw)
  const app = componentHarness()
  let tree = app.render(product, projection)
  assert.equal(mainPrice(tree), "From ₦1,000")
  tree = app.render({ ...product, catalogue_min_amount_kobo: 90000 }, projection)
  assert.equal(mainPrice(tree), "Price unavailable")
  assert.equal(content(tree).includes("Options are temporarily unavailable"), true)
  const disabledPurchase = nodes(tree, (node) => typeof node.type === "function")[0]
  assert.equal(nodes(disabledPurchase.type(disabledPurchase.props),
    (node) => node.type === "button" && node.props?.disabled)[0]?.props.disabled, true)
  tree = app.render({ ...product, price: 0 }, projection)
  assert.equal(mainPrice(tree), "Price unavailable")
  assert.equal(app.added.length, 0)
  const expensive = oneAxis("size", [20000000000, 20000000000])
  const expensiveProduct = productFor(expensive, { price: 200000000 })
  tree = app.render(expensiveProduct, parsed(expensive))
  optionButton(tree, "Small").props.onClick()
  tree = app.render(expensiveProduct, parsed(expensive))
  assert.equal(mainPrice(tree), "₦200,000,000")
  assert.equal(cartButton(tree).props.disabled, false)
  cartButton(tree).props.onClick()
  assert.equal(app.added.length, 1)
  assert.equal(app.added[0].unit_amount_kobo, 20000000000)
})

test("ordinary detail keeps unit pricing, quantity, identity and invalid-price guard", () => {
  const product = { ...productFor(oneAxis()), variant_mode: "none", price: 1000,
    stock: 3, available_stock: 3, has_in_stock_combination: false,
    catalogue_min_amount_kobo: 100000, catalogue_max_amount_kobo: 100000 }
  const app = componentHarness()
  let tree = app.render(product, null)
  assert.equal(mainPrice(tree), "₦1,000")
  assert.equal(cartButton(tree).props.disabled, false)
  nodes(tree, (node) => node.props?.["aria-label"] === "Increase quantity")[0].props.onClick()
  tree = app.render(product, null)
  assert.equal(mainPrice(tree), "₦1,000")
  assert.equal(nodes(tree, node => node.type === "product-subtotal")[0].props.quantity, 2)
  assert.equal(nodes(tree, node => node.type === "product-subtotal")[0].props.unitKobo, 100000)
  cartButton(tree).props.onClick()
  assert.equal(app.added[0].quantity, 2)
  assert.equal(app.added[0].cartLineId, `ordinary:${ids.product}`)
  tree = app.render({ ...product, price: 0, catalogue_min_amount_kobo: null,
    catalogue_max_amount_kobo: null }, null)
  assert.equal(mainPrice(tree), "Price unavailable")
  assert.equal(cartButton(tree).props.disabled, true)
  cartButton(tree).props.onClick()
  assert.equal(app.added.length, 1)
})

test("invalidated variant choice does not resurrect when stock returns", () => {
  const raw = oneAxis("size", [100000, 120000])
  const app = componentHarness()
  let tree = app.render(productFor(raw), parsed(raw))
  optionButton(tree, "Small").props.onClick()
  tree = app.render(productFor(raw), parsed(raw))
  assert.equal(cartButton(tree).props.disabled, false)

  const unavailable = clone(raw)
  unavailable.combinations[0].stock = 0
  tree = app.render(productFor(unavailable), parsed(unavailable))
  assert.equal(cartButton(tree).props.disabled, true)
  assert.equal(mainPrice(tree), pricing.formatPublicKobo(120000))

  tree = app.render(productFor(raw), parsed(raw))
  assert.equal(optionButton(tree, "Small").props["aria-pressed"], false)
  assert.equal(cartButton(tree).props.disabled, true)
})

test("captured variant action cannot survive cart gate change with memoized inputs", () => {
  const raw = oneAxis("size", [100000, 120000])
  const product = productFor(raw), projection = parsed(raw)
  const app = componentHarness()
  let tree = app.render(product, projection, true)
  optionButton(tree, "Small").props.onClick()
  tree = app.render(product, projection, true)
  const oldAdd = cartButton(tree).props.onClick
  assert.equal(cartButton(tree).props.disabled, false)
  tree = app.render(product, projection, false)
  assert.equal(mainPrice(tree), pricing.formatPublicKobo(100000))
  oldAdd()
  assert.equal(app.added.length, 0)
})

test("captured ordinary action cannot purchase after product money becomes invalid", () => {
  const ordinary = { ...productFor(oneAxis()), variant_mode: "none", price: 1000,
    stock: 3, available_stock: 3, has_in_stock_combination: false,
    catalogue_min_amount_kobo: 100000, catalogue_max_amount_kobo: 100000 }
  const app = componentHarness()
  let tree = app.render(ordinary, null)
  const oldAdd = cartButton(tree).props.onClick
  tree = app.render({ ...ordinary, price: 0, catalogue_min_amount_kobo: null,
    catalogue_max_amount_kobo: null }, null)
  assert.equal(mainPrice(tree), "Price unavailable")
  assert.equal(cartButton(tree).props.disabled, true)
  oldAdd()
  assert.equal(app.added.length, 0)
})

test("removed, replaced and temporarily unavailable variant identities stay cleared", () => {
  const raw = oneAxis("size", [100000, 120000])
  const app = componentHarness()
  let tree = app.render(productFor(raw), parsed(raw))
  optionButton(tree, "Small").props.onClick()
  tree = app.render(productFor(raw), parsed(raw))
  assert.equal(cartButton(tree).props.disabled, false)

  const replaced = clone(raw)
  replaced.combinations[0].variant_id = ids.v3
  tree = app.render(productFor(replaced), parsed(replaced))
  assert.equal(optionButton(tree, "Small").props["aria-pressed"], false)
  assert.equal(cartButton(tree).props.disabled, true)
  tree = app.render(productFor(raw), parsed(raw))
  assert.equal(cartButton(tree).props.disabled, true)

  optionButton(tree, "Small").props.onClick()
  tree = app.render(productFor(raw), parsed(raw))
  const removed = clone(raw)
  removed.combinations.shift()
  removed.axes[0].values.shift()
  tree = app.render(productFor(removed), parsed(removed))
  assert.equal(cartButton(tree).props.disabled, true)
  tree = app.render(productFor(raw), parsed(raw))
  assert.equal(optionButton(tree, "Small").props["aria-pressed"], false)
  assert.equal(cartButton(tree).props.disabled, true)

  optionButton(tree, "Small").props.onClick()
  tree = app.render(productFor(raw), parsed(raw))
  tree = app.render(productFor(raw), null)
  assert.equal(mainPrice(tree), "Price unavailable")
  tree = app.render(productFor(raw), parsed(raw))
  assert.equal(cartButton(tree).props.disabled, true)
})

test("partial selections survive price updates, but changed axes and modes clear choices", () => {
  const raw = twoAxis(), app = componentHarness()
  let tree = app.render(productFor(raw), parsed(raw))
  optionButton(tree, "128 GB").props.onClick()
  tree = app.render(productFor(raw), parsed(raw))
  const updated = clone(raw)
  updated.combinations[0].unit_amount_kobo = 110000
  tree = app.render(productFor(updated), parsed(updated))
  assert.equal(optionButton(tree, "128 GB").props["aria-pressed"], true)
  assert.equal(mainPrice(tree), `From ${pricing.formatPublicKobo(105000)}`)
  const changedAxis = clone(updated)
  changedAxis.axes[0].id = ids.finish
  for (const variant of changedAxis.combinations) variant.selections[0].axis_id = ids.finish
  tree = app.render(productFor(changedAxis), parsed(changedAxis))
  assert.equal(cartButton(tree).props.disabled, true)
  tree = app.render(productFor(updated), parsed(updated))
  assert.equal(optionButton(tree, "128 GB").props["aria-pressed"], false)

  const basic = oneAxis(), basicApp = componentHarness()
  tree = basicApp.render(productFor(basic), parsed(basic))
  optionButton(tree, "Small").props.onClick()
  tree = basicApp.render(productFor(basic), parsed(basic))
  const ordinary = { ...productFor(basic), variant_mode: "none", stock: 2,
    available_stock: 2, has_in_stock_combination: false,
    catalogue_min_amount_kobo: 100000, catalogue_max_amount_kobo: 100000 }
  basicApp.render(ordinary, null)
  tree = basicApp.render(productFor(basic), parsed(basic))
  assert.equal(cartButton(tree).props.disabled, true)
})

test("variant callbacks expire across gate cycles, checkout gate changes and unmount", () => {
  const raw = oneAxis(), product = productFor(raw), projection = parsed(raw)
  const app = componentHarness()
  let tree = app.render(product, projection, true, true)
  const oldOption = optionButton(tree, "Small").props.onClick
  oldOption()
  tree = app.render(product, projection, true, true)
  const oldAdd = cartButton(tree).props.onClick
  const oldIncrease = nodes(tree, (node) =>
    node.props?.["aria-label"] === "Increase variant quantity")[0].props.onClick

  tree = app.render(product, projection, false, true)
  oldAdd(); oldOption(); oldIncrease()
  assert.equal(app.added.length, 0)
  tree = app.render(product, projection, true, true)
  oldAdd()
  assert.equal(app.added.length, 0)
  assert.equal(cartButton(tree).props.disabled, false)

  const beforeCheckoutChange = cartButton(tree).props.onClick
  tree = app.render(product, projection, true, false)
  beforeCheckoutChange()
  assert.equal(app.added.length, 0)
  cartButton(tree).props.onClick()
  assert.equal(app.added.length, 1)
  app.unmount()
  cartButton(tree).props.onClick()
  assert.equal(app.added.length, 1)
})

test("ordinary callbacks expire across price, stock, quantity and product cycles", () => {
  const base = { ...productFor(oneAxis()), variant_mode: "none", price: 1000,
    stock: 3, available_stock: 3, has_in_stock_combination: false,
    catalogue_min_amount_kobo: 100000, catalogue_max_amount_kobo: 100000 }
  const app = componentHarness()
  let tree = app.render(base, null)
  const firstAdd = cartButton(tree).props.onClick
  const oldIncrease = nodes(tree, (node) =>
    node.props?.["aria-label"] === "Increase quantity")[0].props.onClick
  oldIncrease()
  firstAdd()
  assert.equal(app.added.length, 0)
  tree = app.render(base, null)
  const quantityTwoAdd = cartButton(tree).props.onClick
  const higher = { ...base, price: 1200, catalogue_min_amount_kobo: 120000,
    catalogue_max_amount_kobo: 120000 }
  tree = app.render(higher, null)
  quantityTwoAdd(); oldIncrease()
  assert.equal(app.added.length, 0)
  cartButton(tree).props.onClick()
  assert.equal(app.added.at(-1).product.price, 1200)
  assert.equal(app.added.at(-1).quantity, 2)

  const beforeStock = cartButton(tree).props.onClick
  const lowerStock = { ...higher, stock: 1, available_stock: 1 }
  tree = app.render(lowerStock, null)
  assert.equal(content(nodes(tree, (node) => node.props?.["aria-live"] === "polite"
    && node.type === "span")[0]), "1")
  beforeStock()
  assert.equal(app.added.length, 1)
  cartButton(tree).props.onClick()
  assert.equal(app.added.at(-1).quantity, 1)

  const beforeSoldOut = cartButton(tree).props.onClick
  tree = app.render({ ...lowerStock, stock: 0, available_stock: 0 }, null)
  beforeSoldOut()
  assert.equal(app.added.length, 2)
  tree = app.render(base, null)
  firstAdd()
  assert.equal(app.added.length, 2)
  const other = { ...base, id: ids.other }
  tree = app.render(other, null)
  cartButton(tree).props.onClick()
  assert.equal(app.added.at(-1).cartLineId, `ordinary:${ids.other}`)
  const lastAdd = cartButton(tree).props.onClick
  app.unmount()
  lastAdd()
  assert.equal(app.added.length, 3)
})

test("stable rerenders do not keep reconciling selection or quantity state", () => {
  const raw = oneAxis(), product = productFor(raw), projection = parsed(raw)
  const app = componentHarness()
  let tree = app.render(product, projection)
  optionButton(tree, "Small").props.onClick()
  tree = app.render(product, projection)
  const writes = app.writes()
  for (let index = 0; index < 4; index += 1) {
    tree = app.render(product, projection)
    assert.equal(cartButton(tree).props.disabled, false)
  }
  assert.equal(app.writes(), writes)
})

test("actual detail loader requests one priced projection and rejects inconsistent rows", async () => {
  const raw = oneAxis(), product = productFor(raw)
  let selectedProduct = product, selectedProjection = raw, rpcCount = 0
  const supabase = {
    from(name) {
      assert.equal(name, "public_storefront_products")
      return { select() { return this }, eq() { return this }, neq() { return this },
        order() { return this }, not() { return this },
        maybeSingle: async () => ({ data: selectedProduct, error: null }),
        limit: async () => ({ data: [], error: null }) }
    },
    async rpc(name, args) {
      assert.equal(name, "get_public_product_variant_projection")
      assert.equal(args.p_product_id, ids.product)
      rpcCount += 1
      return { data: selectedProjection, error: null }
    },
  }
  const detail = load("src/lib/product-detail.ts", {
    "@/lib/catalogue": { getActiveVendors: async () => [{ id: ids.vendor, name: "Vendor" }],
      PUBLIC_STOREFRONT_PRODUCT_FIELDS: "public-fields" },
    "@/lib/public-pricing": pricing,
    "@/lib/storefront": { STORE_CATEGORIES: [], categoryMatchesSlug: () => false,
      getCategoryDatabaseValues: () => [] },
    "@/lib/supabase": { supabase },
  })
  assert.equal((await detail.getProductDetail(ids.product)).variantProjection?.combinations[0].unit_amount_kobo, 100000)
  assert.equal(rpcCount, 1)
  selectedProduct = { ...product, catalogue_min_amount_kobo: 90000 }
  assert.equal((await detail.getProductDetail(ids.product)).variantProjection, null)
  assert.equal(rpcCount, 2)
  selectedProduct = product
  selectedProjection = clone(raw)
  delete selectedProjection.combinations[0].unit_amount_kobo
  assert.equal((await detail.getProductDetail(ids.product)).variantProjection, null)
  selectedProduct = { ...product, variant_mode: "none", stock: 2, available_stock: 2,
    has_in_stock_combination: false, catalogue_min_amount_kobo: 100000,
    catalogue_max_amount_kobo: 100000 }
  assert.equal((await detail.getProductDetail(ids.product)).variantProjection, null)
  assert.equal(rpcCount, 3)
})

test("server page hands one main price area to the selection owner", () => {
  const page = read("src/app/(store)/products/[id]/page.tsx")
  assert.match(page, /<ProductActions[\s\S]*rd-product-description[\s\S]*<\/ProductActions>/u)
  assert.doesNotMatch(page, /formatNaira\(product\.price\)/u)
  assert.match(page, /<ProductGallery product=\{product\}/u)
  assert.match(page, /<RecommendationSection title="You may also like"/u)
})

test("display subtotal uses resolved kobo without rounding or a base-price fallback", () => {
  const { ProductSubtotal } = load("src/components/product-purchase-presentation.tsx", {
    "react/jsx-runtime": runtime,
    "lucide-react": { LockKeyhole: "lock", ShoppingBasket: "basket" },
    "@/lib/public-pricing": pricing,
  })
  assert.equal(content(ProductSubtotal({ unitKobo: 150005, quantity: 3 })), "Subtotal for 3 items₦4,500.15")
  assert.equal(content(ProductSubtotal({ unitKobo: null, quantity: 1 })), "Subtotal for 1 itemChoose options first")
  assert.equal(content(ProductSubtotal({ unitKobo: null, quantity: 1, pendingLabel: "Price unavailable" })), "Subtotal for 1 itemPrice unavailable")
  assert.equal(content(ProductSubtotal({ unitKobo: Number.MAX_SAFE_INTEGER, quantity: 99 })), "Subtotal for 99 itemsChoose options first")
})
