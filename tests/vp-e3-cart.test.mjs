import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import vm from "node:vm"
import { createRequire } from "node:module"
import { fileURLToPath } from "node:url"
import ts from "typescript"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const nativeRequire = createRequire(import.meta.url)
function load(file, mocks = {}) {
  const output = ts.transpileModule(fs.readFileSync(path.join(root, file), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      ...(file.endsWith(".tsx") ? { jsx: ts.JsxEmit.ReactJSX } : {}),
      esModuleInterop: true },
    fileName: file,
  }).outputText
  const moduleRecord = { exports: {} }
  vm.runInNewContext(output, {
    module: moduleRecord, exports: moduleRecord.exports, console, crypto,
    require(name) { return name in mocks ? mocks[name] : nativeRequire(name) },
  }, { filename: file })
  return moduleRecord.exports
}
const structural = load("src/lib/public-product-variants.ts")
const pricing = load("src/lib/public-pricing.ts", {
  "@/lib/public-product-variants": structural,
})
const model = load("src/lib/cart-model.ts", {
  "@/lib/public-product-variants": structural, "@/lib/public-pricing": pricing,
})
const separation = load("src/lib/checkout-separation.ts", { "@/lib/cart-model": model })
const storage = load("src/lib/cart-storage.ts", { "@/lib/cart-model": model })
let publicClient
const reconciliation = load("src/lib/cart-reconciliation.ts", {
  "@/lib/cart-model": model, "@/lib/public-pricing": pricing,
  "@/lib/supabase-browser": { createSupabaseBrowserClient: () => publicClient },
})
const cart = load("src/lib/store.ts", {
  "@/lib/cart-model": model, "@/lib/cart-storage": storage,
  "@/lib/cart-reconciliation": reconciliation,
  "@/lib/public-pricing": pricing,
})
const id = {
  product: "11111111-1111-4111-8111-111111111111",
  other: "22222222-2222-4222-8222-222222222222",
  variant: "33333333-3333-4333-8333-333333333333",
  variant2: "44444444-4444-4444-8444-444444444444",
  axis: "55555555-5555-4555-8555-555555555555",
  value: "66666666-6666-4666-8666-666666666666",
  value2: "77777777-7777-4777-8777-777777777777",
}
function ordinary(price = 1200, stock = 10, productId = id.product) {
  const kobo = pricing.parsePublicNaira(price)
  return { id: productId, name: "Synthetic ordinary", price, stock,
    variant_mode: "none", available_stock: stock, has_in_stock_combination: false,
    catalogue_min_amount_kobo: kobo, catalogue_max_amount_kobo: kobo, images: [],
    vendor_id: id.other, description: null, category: null, is_active: true,
    created_at: "2026-01-01T00:00:00Z" }
}
function projection(first = 120000, second = 140000, firstStock = 10, secondStock = 10) {
  return { product_id: id.product, variant_mode: "size",
    axes: [{ id: id.axis, label: "Size", position: 1, values: [
      { id: id.value, label: "Small", position: 0, swatch_hex: null },
      { id: id.value2, label: "Large", position: 1, swatch_hex: null },
    ] }],
    combinations: [
      { variant_id: id.variant, stock: firstStock, unit_amount_kobo: first,
        selections: [{ axis_id: id.axis, value_id: id.value }] },
      { variant_id: id.variant2, stock: secondStock, unit_amount_kobo: second,
        selections: [{ axis_id: id.axis, value_id: id.value2 }] },
    ] }
}
function variantProduct(p = projection()) {
  const available = p.combinations.filter((x) => x.stock > 0)
  const prices = available.map((x) => x.unit_amount_kobo)
  return { ...ordinary(1000, 0), variant_mode: "size",
    available_stock: p.combinations.reduce((sum, x) => sum + x.stock, 0),
    has_in_stock_combination: available.length > 0,
    catalogue_min_amount_kobo: prices.length ? Math.min(...prices) : null,
    catalogue_max_amount_kobo: prices.length ? Math.max(...prices) : null }
}
function memory(initial = null) {
  let value = initial
  let writes = 0
  let failWrite = false
  return { raw: {
    getItem() { return value },
    setItem(_name, next) { if (failWrite) throw new Error("quota"); value = next; writes++ },
    removeItem() { value = null },
  }, get value() { return value }, get writes() { return writes },
  fail() { failWrite = true } }
}
async function storeWithMemory(initial = null) {
  const mem = memory(initial)
  const controller = storage.createCartPersistStorage({ getStorage: () => mem.raw })
  const store = cart.createCartStore({ controller, skipHydration: true })
  await store.persist.rehydrate()
  return { mem, store, controller }
}
function snapshot(product, quantity = 1) {
  return model.buildOrdinaryCartItem({ product, quantity })
}
function observation(amount, stock = 10) {
  return async (items) => new Map(items.map((item) =>
    [item.cartLineId, { status: "current", unit_amount_kobo: amount, stock }]))
}

test("VP-E3.1 diagnostic: automatic refresh preserves mixed corrupt v2 bytes", async () => {
  const item = snapshot(ordinary())
  const original = JSON.stringify({ state: { items: [item, { broken: true }] }, version: 2 })
  const { mem, store, controller } = await storeWithMemory(original)
  assert.equal(controller.health.getSnapshot().status, "corrupt")
  assert.equal(store.getState().items.length, 1)
  await store.getState().refreshPrices(observation(120000))
  assert.equal(mem.value, original)
  assert.equal(controller.health.getSnapshot().status, "corrupt")
})

test("VP-E3.1 diagnostic: mixed legacy records retain original bytes", async () => {
  const item = snapshot(ordinary())
  const { unit_amount_kobo: _money, price_status: _status, ...v1 } = item
  void _money; void _status
  for (const [version, valid] of [[0, { product: ordinary(), quantity: 1 }], [1, v1]]) {
    const original = JSON.stringify({ state: { items: [valid, { broken: true }] }, version })
    const { mem, store, controller } = await storeWithMemory(original)
    assert.equal(store.getState().items.length, 1)
    assert.equal(controller.health.getSnapshot().status, "corrupt")
    assert.equal(mem.value, original)
  }
})

test("VP-E3.1 diagnostic: same-money addition respects verified stock", async () => {
  const { store } = await storeWithMemory()
  const original = snapshot(ordinary(1200, 10))
  assert.equal(store.getState().addItem(original), "applied")
  await store.getState().refreshPrices(observation(120000, 1))
  assert.notEqual(store.getState().addItem(original), "applied")
  assert.equal(store.getState().items[0].stock_snapshot, 1)
  assert.equal(store.getState().items[0].quantity, 1)
})

test("VP-E3.1 diagnostic: newer unchanged refresh supersedes conflicting addition", async () => {
  const { store } = await storeWithMemory()
  const item = snapshot(ordinary(1200))
  store.getState().addItem(item)
  await store.getState().refreshPrices(observation(120000))
  let resolveOld
  const old = new Promise((resolve) => { resolveOld = resolve })
  const pending = store.getState().resolveConflictingAddition(
    snapshot(ordinary(1400)), () => old)
  assert.equal(await store.getState().refreshPrices(observation(120000), true), "unchanged")
  resolveOld(new Map([[item.cartLineId, { status: "current", unit_amount_kobo: 140000, stock: 10 }]]))
  assert.equal(await pending, "verification-required")
  assert.equal(store.getState().items[0].unit_amount_kobo, 120000)
  assert.equal(store.getState().items[0].quantity, 1)
})

test("VP-E3.1 diagnostic: quantity reduction clears obsolete low-stock warning", async () => {
  const { store } = await storeWithMemory()
  const item = snapshot(ordinary(1200, 10), 3)
  store.getState().addItem(item)
  await store.getState().refreshPrices(observation(120000, 2))
  assert.equal(store.getState().items[0].availability, "low_stock")
  store.getState().updateQuantity(item.cartLineId, 2)
  assert.equal(store.getState().items[0].availability, "available")
})

test("VP-E3.1 protected v2 storage survives automatic, opening and manual reads", async () => {
  const item = snapshot(ordinary())
  const raw = JSON.stringify({ version: 2, state: { items: [item, { broken: true }] } })
  const { store, mem, controller } = await storeWithMemory(raw)
  const visibility = cart.createCartVisibilityStore()
  visibility.getState().setCartOpen(true)
  assert.equal(await store.getState().refreshPrices(observation(140000)), "failed")
  assert.equal(await store.getState().refreshPrices(observation(140000), true), "failed")
  assert.equal(mem.value, raw)
  assert.equal(controller.health.getSnapshot().status, "corrupt")
  assert.equal(store.getState().removeItem(item.cartLineId), "applied")
  assert.equal(JSON.parse(mem.value).version, storage.CART_PERSISTENCE_VERSION)
  assert.equal(JSON.parse(mem.value).state.items.length, 0)
  assert.equal(controller.health.getSnapshot().status, "healthy")
})

test("VP-E3.1 corrupt bytes arriving during an automatic read cannot be overwritten", async () => {
  const { store, mem, controller } = await storeWithMemory()
  const item = snapshot(ordinary())
  store.getState().addItem(item)
  let finish
  const pending = store.getState().refreshPrices(() => new Promise((resolve) => { finish = resolve }))
  const corrupt = JSON.stringify({ version: 2, state: { items: [item, { broken: true }] } })
  mem.raw.setItem(storage.CART_STORAGE_KEY, corrupt)
  finish(new Map([[item.cartLineId, { status: "current", unit_amount_kobo: 140000, stock: 10 }]]))
  assert.equal(await pending, "stale")
  assert.equal(mem.value, corrupt)
  assert.equal(controller.health.getSnapshot().status, "corrupt")
})

test("VP-E3.1 delayed customer add does not repair newly corrupt bytes", async () => {
  const { store, mem, controller } = await storeWithMemory()
  const item = snapshot(ordinary())
  store.getState().addItem(item)
  let finish
  const pending = store.getState().resolveConflictingAddition(snapshot(ordinary(1400)),
    () => new Promise((resolve) => { finish = resolve }))
  const corrupt = JSON.stringify({ version: 2, state: { items: [item, { broken: true }] } })
  mem.raw.setItem(storage.CART_STORAGE_KEY, corrupt)
  finish(new Map([[item.cartLineId, { status: "current", unit_amount_kobo: 140000, stock: 10 }]]))
  assert.equal(await pending, "verification-required")
  assert.equal(mem.value, corrupt)
  assert.equal(controller.health.getSnapshot().status, "corrupt")
  assert.equal(store.getState().items[0].quantity, 1)
})

test("VP-E3.1 legacy migration preserves lossy quantity and conflicting variants", async () => {
  const base = snapshot(ordinary())
  const { unit_amount_kobo: _money, price_status: _status, ...ordinaryV1 } = base
  void _money; void _status
  const v = model.buildVariantCartItem({ product: variantProduct(), projection: projection(),
    variantId: id.variant, quantity: 1 })
  const { unit_amount_kobo: _variantMoney, price_status: _variantStatus, ...variantV1 } = v
  void _variantMoney; void _variantStatus
  const cases = [
    { version: 0, items: [{ product: ordinary(), quantity: 120 }] },
    { version: 1, items: [{ ...ordinaryV1, quantity: 120 }] },
    { version: 1, items: [{ ...ordinaryV1, quantity: 60 }, { ...ordinaryV1, quantity: 60 }] },
    { version: 1, items: [variantV1, { ...variantV1, variant: { ...variantV1.variant,
      selected_options: [{ ...variantV1.variant.selected_options[0], value_id: id.value2 }] } }] },
  ]
  for (const { version, items } of cases) {
    const raw = JSON.stringify({ version, state: { items } })
    const { store, mem, controller } = await storeWithMemory(raw)
    assert.equal(controller.health.getSnapshot().status, "corrupt")
    assert.equal(mem.value, raw)
    assert.equal(store.getState().items.length, 1)
  }
  const lossless = JSON.stringify({ version: 1, state: { items: [
    ordinaryV1, { ...ordinaryV1, quantity: 2 }, variantV1,
  ] } })
  const valid = await storeWithMemory(lossless)
  assert.equal(valid.controller.health.getSnapshot().status, "healthy")
  assert.equal(JSON.parse(valid.mem.value).version, 1)
  assert.equal(valid.store.getState().items[0].quantity, 3)
  assert.equal(valid.store.getState().items.length, 2)
})

test("VP-E3.1 same-money stock conflicts verify both ordinary and exact variant", async () => {
  const p = projection()
  const variant = model.buildVariantCartItem({ product: variantProduct(p), projection: p,
    variantId: id.variant, quantity: 1 })
  for (const item of [snapshot(ordinary()), variant]) {
    for (const [verifiedStock, expected] of [[1, "invalid"], [10, "applied"]]) {
      const { store } = await storeWithMemory()
      assert.equal(store.getState().addItem(item), "applied")
      await store.getState().refreshPrices(observation(item.unit_amount_kobo, verifiedStock))
      const stale = item.kind === "ordinary" ? { ...item, stock_snapshot: 5 }
        : { ...item, variant: { ...item.variant, stock_snapshot: 5 } }
      assert.equal(store.getState().addItem(stale), "verification-required")
      assert.equal(await store.getState().resolveConflictingAddition(stale,
        observation(item.unit_amount_kobo, verifiedStock)), expected)
      assert.equal(store.getState().items[0].quantity, expected === "applied" ? 2 : 1)
      assert.equal(store.getState().items[0].kind === "ordinary"
        ? store.getState().items[0].stock_snapshot
        : store.getState().items[0].variant.stock_snapshot, verifiedStock)
    }
  }
})

test("VP-E3.1 shared read order and cancellation reject superseded additions", async () => {
  const item = snapshot(ordinary())
  const incoming = snapshot(ordinary(1400))
  const { store } = await storeWithMemory()
  store.getState().addItem(item)
  let finishRefresh
  const oldRefresh = store.getState().refreshPrices(() =>
    new Promise((resolve) => { finishRefresh = resolve }))
  assert.equal(await store.getState().resolveConflictingAddition(incoming,
    observation(140000)), "applied")
  finishRefresh(new Map([[item.cartLineId, { status: "current", unit_amount_kobo: 90000, stock: 10 }]]))
  assert.equal(await oldRefresh, "stale")
  assert.equal(store.getState().items[0].unit_amount_kobo, 140000)
  let finishConflict
  const pending = store.getState().resolveConflictingAddition(item, () =>
    new Promise((resolve) => { finishConflict = resolve }))
  store.getState().cancelPriceRefresh()
  finishConflict(new Map([[item.cartLineId, { status: "current", unit_amount_kobo: 120000, stock: 10 }]]))
  assert.equal(await pending, "verification-required")
  assert.equal(store.getState().items[0].quantity, 2)
})

test("VP-E3.1 changed eligibility and quantity edits cancel pending additions", async () => {
  const { store } = await storeWithMemory()
  const item = snapshot(ordinary())
  store.getState().addItem(item)
  let finish
  let eligible = true
  const pending = store.getState().resolveConflictingAddition(snapshot(ordinary(1400)),
    () => new Promise((resolve) => { finish = resolve }), () => eligible)
  eligible = false
  finish(new Map([[item.cartLineId, { status: "current", unit_amount_kobo: 140000, stock: 10 }]]))
  assert.equal(await pending, "verification-required")
  assert.equal(store.getState().items[0].quantity, 1)
  const second = store.getState().resolveConflictingAddition(snapshot(ordinary(1400)),
    () => new Promise((resolve) => { finish = resolve }))
  store.getState().updateQuantity(item.cartLineId, 2)
  finish(new Map([[item.cartLineId, { status: "current", unit_amount_kobo: 140000, stock: 10 }]]))
  assert.equal(await second, "verification-required")
  assert.equal(store.getState().items[0].quantity, 2)
})

test("VP-E3.1 matching verified stock merges without another public read", async () => {
  const { store } = await storeWithMemory()
  const item = snapshot(ordinary())
  store.getState().addItem(item)
  await store.getState().refreshPrices(observation(120000, 10))
  assert.equal(store.getState().addItem(item), "applied")
  assert.equal(store.getState().items[0].quantity, 2)
  assert.equal(store.getState().items[0].stock_snapshot, 10)
})

test("VP-E3.1 overlapping conflicts and failed newer reads never replay quantity", async () => {
  const { store } = await storeWithMemory()
  const item = snapshot(ordinary())
  store.getState().addItem(item)
  let finishOld
  const old = store.getState().resolveConflictingAddition(snapshot(ordinary(1400)),
    () => new Promise((resolve) => { finishOld = resolve }))
  let finishNew
  const newer = store.getState().resolveConflictingAddition(snapshot(ordinary(900)),
    () => new Promise((resolve) => { finishNew = resolve }))
  finishNew(new Map([[item.cartLineId, { status: "current", unit_amount_kobo: 90000, stock: 10 }]]))
  assert.equal(await newer, "applied")
  finishOld(new Map([[item.cartLineId, { status: "current", unit_amount_kobo: 140000, stock: 10 }]]))
  assert.equal(await old, "verification-required")
  assert.equal(store.getState().items[0].quantity, 2)
  let finishLater
  const pending = store.getState().resolveConflictingAddition(snapshot(ordinary(1400)),
    () => new Promise((resolve) => { finishLater = resolve }))
  assert.equal(await store.getState().refreshPrices(async () => { throw Error("offline") }, true), "applied")
  finishLater(new Map([[item.cartLineId, { status: "current", unit_amount_kobo: 140000, stock: 10 }]]))
  assert.equal(await pending, "verification-required")
  assert.equal(store.getState().items[0].quantity, 2)
  assert.equal(store.getState().items[0].availability, "retry")
})

test("VP-E3.1 low-stock reduction keeps unverified and unavailable states closed", async () => {
  const { store } = await storeWithMemory()
  const item = snapshot(ordinary(1200, 10), 3)
  store.getState().addItem(item)
  await store.getState().refreshPrices(observation(120000, 2))
  assert.equal(store.getState().updateQuantity(item.cartLineId, 2), "applied")
  assert.equal(store.getState().items[0].availability, "available")
  assert.equal(store.getState().items[0].unit_amount_kobo, 120000)
  await store.getState().refreshPrices(async () => new Map([
    [item.cartLineId, { status: "unavailable" }],
  ]))
  assert.equal(store.getState().updateQuantity(item.cartLineId, 1), "applied")
  assert.equal(store.getState().items[0].availability, "unavailable")
  assert.equal(store.getState().items[0].price_status, "unavailable")
  assert.equal(store.getState().totalPrice().reason, "UNVERIFIED")
})

test("VP-E3.1 hydration, clear and remove-readd invalidate pending additions", async () => {
  const item = snapshot(ordinary())
  for (const mutate of [
    async (store) => store.getState().clearCart(),
    async (store) => { store.getState().removeItem(item.cartLineId); store.getState().addItem(item) },
    async (store) => store.persist.rehydrate(),
  ]) {
    const { store } = await storeWithMemory()
    store.getState().addItem(item)
    let finish
    const pending = store.getState().resolveConflictingAddition(snapshot(ordinary(1400)),
      () => new Promise((resolve) => { finish = resolve }))
    await mutate(store)
    finish(new Map([[item.cartLineId, { status: "current", unit_amount_kobo: 140000, stock: 10 }]]))
    assert.equal(await pending, "verification-required")
    assert.ok(store.getState().items.length <= 1)
    assert.ok(store.getState().items.every((line) => line.quantity === 1))
  }
})

test("ordinary builder uses exact public money and actual quantity capacity", () => {
  assert.equal(snapshot(ordinary(0.01))?.unit_amount_kobo, 1)
  assert.equal(snapshot(ordinary(200000000), 2)?.unit_amount_kobo, 20000000000)
  assert.equal(snapshot(ordinary(9999999999.99))?.unit_amount_kobo, 999999999999)
  assert.equal(snapshot(ordinary(9999999999.99), 2), null)
  assert.equal(snapshot(ordinary(0)), null)
  assert.equal(snapshot(ordinary(-1)), null)
  assert.equal(snapshot(ordinary(1), 0), null)
  assert.equal(snapshot(ordinary(1), 100), null)
  assert.equal(snapshot(ordinary(1, 99), 99)?.quantity, 99)
})

test("variant builder uses exact custom combination money and identity", () => {
  const p = projection(90000, 120000)
  const product = variantProduct(p)
  const first = model.buildVariantCartItem({ product, projection: p, variantId: id.variant, quantity: 1 })
  const second = model.buildVariantCartItem({ product, projection: p, variantId: id.variant2, quantity: 2 })
  assert.equal(first?.unit_amount_kobo, 90000)
  assert.equal(second?.unit_amount_kobo, 120000)
  assert.notEqual(first?.cartLineId, second?.cartLineId)
  assert.equal(first?.product.price, 1000)
  assert.equal(first?.variant.selected_options[0].value_label, "Small")
})

test("version 0 and 1 migrate identities without inventing variant money", async () => {
  const legacy = { product: ordinary(0), quantity: 2 }
  const v0 = await storeWithMemory(JSON.stringify({ state: { items: [legacy] }, version: 0 }))
  assert.equal(v0.store.getState().items[0].unit_amount_kobo, null)
  assert.equal(v0.store.getState().items[0].quantity, 2)
  assert.equal(JSON.parse(v0.mem.value).version, 0)
  const variant = model.buildVariantCartItem({ product: variantProduct(), projection: projection(),
    variantId: id.variant, quantity: 3 })
  const { unit_amount_kobo: _money, price_status: _status, ...old } = variant
  void _money; void _status
  const v1 = await storeWithMemory(JSON.stringify({ state: { items: [old] }, version: 1 }))
  assert.equal(v1.store.getState().items[0].cartLineId, variant.cartLineId)
  assert.equal(v1.store.getState().items[0].unit_amount_kobo, null)
  assert.equal(v1.store.getState().items[0].quantity, 3)
})

test("new format reload downgrades money to last known evidence", async () => {
  const first = await storeWithMemory()
  assert.equal(first.store.getState().addItem(snapshot(ordinary())), "applied")
  const second = await storeWithMemory(first.mem.value)
  assert.equal(second.store.getState().items[0].unit_amount_kobo, 120000)
  assert.equal(second.store.getState().items[0].price_status, "unverified")
  assert.equal(cart.calculateCartTotal(second.store.getState().items).valid, false)
})

test("automatic increase and decrease update exact totals and storage", async () => {
  const { store, mem } = await storeWithMemory()
  const item = snapshot(ordinary(), 2)
  assert.equal(store.getState().addItem(item), "applied")
  const originalWrites = mem.writes
  assert.equal(await store.getState().refreshPrices(observation(140000)), "applied")
  assert.equal(store.getState().items[0].unit_amount_kobo, 140000)
  assert.equal(store.getState().items[0].price_change_from_kobo, 120000)
  assert.equal(cart.calculateCartTotal(store.getState().items).totalKobo, 280000n)
  assert.equal(mem.writes, originalWrites + 1)
  assert.equal(await store.getState().refreshPrices(observation(140000)), "applied")
  assert.equal(mem.writes, originalWrites + 1)
  assert.equal(store.getState().items[0].price_change_from_kobo, undefined)
  await store.getState().refreshPrices(observation(90000))
  assert.equal(cart.calculateCartTotal(store.getState().items).totalKobo, 180000n)
})

test("price increase can exceed limit and deliberate reduction recovers", async () => {
  const { store } = await storeWithMemory()
  const item = snapshot(ordinary(4000000000), 2)
  assert.equal(store.getState().addItem(item), "applied")
  await store.getState().refreshPrices(observation(600000000000))
  assert.equal(store.getState().items[0].unit_amount_kobo, 600000000000)
  assert.equal(cart.calculateCartTotal(store.getState().items).reason, "OVER_LIMIT")
  assert.equal(store.getState().updateQuantity(item.cartLineId, 1), "applied")
  assert.equal(cart.calculateCartTotal(store.getState().items).valid, true)
})

test("automatic price increase can exceed aggregate capacity and targeted removal recovers", async () => {
  const { store } = await storeWithMemory()
  const first = snapshot(ordinary(5000000000))
  const second = snapshot(ordinary(4000000000, 10, id.other))
  assert.equal(store.getState().addItem(first), "applied")
  assert.equal(store.getState().addItem(second), "applied")
  await store.getState().refreshPrices(async (items) => new Map(items.map((item) =>
    [item.cartLineId, { status: "current",
      unit_amount_kobo: item.cartLineId === first.cartLineId ? 700000000000 : 400000000000,
      stock: 10 }])))
  assert.equal(store.getState().totalPrice().reason, "OVER_LIMIT")
  assert.equal(store.getState().items[0].unit_amount_kobo, 700000000000)
  assert.equal(store.getState().removeItem(second.cartLineId), "applied")
  assert.equal(store.getState().totalPrice().valid, true)
})

test("conflicting same identity reads fresh price before merging", async () => {
  const { store } = await storeWithMemory()
  const old = snapshot(ordinary(1200))
  assert.equal(store.getState().addItem(old), "applied")
  const current = snapshot(ordinary(1400))
  assert.equal(store.getState().addItem(current), "verification-required")
  assert.equal(store.getState().items[0].quantity, 1)
  assert.equal(await store.getState().resolveConflictingAddition(current, observation(140000)), "applied")
  assert.equal(store.getState().items[0].quantity, 2)
  assert.equal(store.getState().items[0].unit_amount_kobo, 140000)
  assert.equal(await store.getState().resolveConflictingAddition(old, async () => { throw Error("offline") }),
    "verification-required")
  assert.equal(store.getState().items[0].quantity, 2)
})

test("same identity price decrease merges at freshly verified amount", async () => {
  const { store } = await storeWithMemory()
  const old = snapshot(ordinary(1400))
  const newEvidence = snapshot(ordinary(900))
  store.getState().addItem(old)
  assert.equal(store.getState().addItem(newEvidence), "verification-required")
  assert.equal(await store.getState().resolveConflictingAddition(newEvidence,
    observation(90000)), "applied")
  assert.equal(store.getState().items[0].quantity, 2)
  assert.equal(store.getState().totalPrice().totalKobo, 180000n)
})

test("fresh price still reconciles when an additional quantity is rejected", async () => {
  const { store } = await storeWithMemory()
  const old = snapshot(ordinary(1200))
  store.getState().addItem(old)
  const incoming = snapshot(ordinary(1400))
  assert.equal(await store.getState().resolveConflictingAddition(incoming,
    observation(140000, 1)), "invalid")
  assert.equal(store.getState().items[0].quantity, 1)
  assert.equal(store.getState().items[0].unit_amount_kobo, 140000)
  assert.equal(store.getState().totalPrice().totalKobo, 140000n)
})

test("older read cannot overwrite newer verification or resurrect clear", async () => {
  const { store } = await storeWithMemory()
  store.getState().addItem(snapshot(ordinary()))
  let resolveOld
  const old = new Promise((resolve) => { resolveOld = resolve })
  const first = store.getState().refreshPrices(() => old)
  await store.getState().refreshPrices(observation(140000), true)
  resolveOld(new Map([[store.getState().items[0].cartLineId,
    { status: "current", unit_amount_kobo: 90000, stock: 10 }]]))
  assert.equal(await first, "stale")
  assert.equal(store.getState().items[0].unit_amount_kobo, 140000)
  const second = new Promise((resolve) => { resolveOld = resolve })
  const pending = store.getState().refreshPrices(() => second)
  store.getState().clearCart()
  resolveOld(new Map())
  assert.equal(await pending, "stale")
  assert.equal(store.getState().items.length, 0)
})

test("failed reconciliation write leaves original bytes and blocks checkout", async () => {
  const { store, mem, controller } = await storeWithMemory()
  store.getState().addItem(snapshot(ordinary()))
  const original = mem.value
  mem.fail()
  assert.equal(await store.getState().refreshPrices(observation(140000)), "failed")
  assert.equal(mem.value, original)
  assert.equal(store.getState().items[0].unit_amount_kobo, 140000)
  assert.equal(controller.health.getSnapshot().status, "unavailable")
  assert.equal(cart.evaluateOrdinaryCartCheckout(store.getState().items, true, "unavailable").eligible, false)
})

test("public reconciliation groups one parent and validates exact variant money", async () => {
  const p = projection(90000, 120000)
  const product = variantProduct(p)
  const items = [id.variant, id.variant2].map((variantId) =>
    model.buildVariantCartItem({ product, projection: p, variantId, quantity: 1 }))
  let productReads = 0, rpcReads = 0
  publicClient = {
    from(name) { assert.equal(name, "public_storefront_products"); productReads++
      return { select() { return { async in() { return { data: [product], error: null } } } } } },
    async rpc(name, args) { assert.equal(name, "get_public_product_variant_projection")
      assert.equal(args.p_product_id, id.product); rpcReads++
      return { data: p, error: null } },
  }
  const result = await reconciliation.readCurrentCartPrices(items)
  assert.equal(result.get(items[0].cartLineId).unit_amount_kobo, 90000)
  assert.equal(result.get(items[1].cartLineId).unit_amount_kobo, 120000)
  assert.equal(productReads, 1)
  assert.equal(rpcReads, 1)
})

test("pricing-aware lines enter only the reviewed checkout producer", async () => {
  const { store } = await storeWithMemory()
  store.getState().addItem(snapshot(ordinary()))
  const result = cart.evaluateOrdinaryCartCheckout(store.getState().items, true, "healthy")
  assert.equal(result.eligible, true)
  const modalSource = fs.readFileSync(path.join(root, "src/components/checkout-modal.tsx"), "utf8")
  assert.doesNotMatch(modalSource, /obtainCheckoutAttempt\(|savePendingCheckout\(/u)
  assert.match(modalSource, /prepareReviewedAttempt\(/u)
  assert.match(modalSource, /submitPreparedReviewedAttempt\(/u)
})

test("actual aggregate ceiling accepts the exact sum and rejects one kobo more", async () => {
  const { store, mem } = await storeWithMemory()
  const high = snapshot(ordinary(9999999999.98))
  const oneKobo = snapshot(ordinary(0.01, 10, id.other))
  assert.equal(store.getState().addItem(high), "applied")
  assert.equal(store.getState().addItem(oneKobo), "applied")
  assert.equal(store.getState().totalPrice().totalKobo, 999999999999n)
  const bytes = mem.value
  assert.equal(store.getState().addItem(oneKobo), "invalid")
  assert.equal(mem.value, bytes)
  assert.equal(store.getState().items.length, 2)
})

test("malformed version-2 money remains an unresolved recoverable identity", async () => {
  const base = snapshot(ordinary())
  for (const bad of ["120000", 0, -1, 1.5, Number.MAX_SAFE_INTEGER]) {
    const raw = JSON.stringify({ version: 2, state: {
      items: [{ ...base, unit_amount_kobo: bad, price_status: "current" }] } })
    const { store, mem } = await storeWithMemory(raw)
    assert.equal(store.getState().items.length, 1)
    assert.equal(store.getState().items[0].cartLineId, base.cartLineId)
    assert.equal(store.getState().items[0].unit_amount_kobo, null)
    assert.equal(store.getState().totalPrice().valid, false)
    assert.equal(mem.value, raw)
  }
})

test("duplicate exact identity preserves recoverable quantity without duplicate lines", async () => {
  const base = snapshot(ordinary())
  const raw = JSON.stringify({ version: 2, state: { items: [
    { ...base, quantity: 2, price_status: "unverified" },
    { ...base, quantity: 3, unit_amount_kobo: 140000, price_status: "unverified" },
  ] } })
  const { store, mem, controller } = await storeWithMemory(raw)
  assert.equal(store.getState().items.length, 1)
  assert.equal(store.getState().items[0].quantity, 5)
  assert.equal(store.getState().items[0].unit_amount_kobo, null)
  assert.equal(mem.value, raw)
  assert.equal(controller.health.getSnapshot().status, "corrupt")
})

test("malformed supported items keep original bytes and report corruption", async () => {
  const raw = JSON.stringify({ version: 2, state: { items: [{ no_identity: true }] } })
  const { store, mem, controller } = await storeWithMemory(raw)
  assert.equal(store.getState().items.length, 0)
  assert.equal(mem.value, raw)
  assert.equal(controller.health.getSnapshot().status, "corrupt")
})

test("wholly irrecoverable version-0 and version-1 carts are not migrated to empty bytes", async () => {
  for (const version of [0, 1]) {
    const raw = JSON.stringify({ version, state: { items: [{ no_identity: true }] } })
    const { store, mem, controller } = await storeWithMemory(raw)
    assert.equal(store.getState().items.length, 0)
    assert.equal(mem.value, raw)
    assert.equal(mem.writes, 0)
    assert.equal(controller.health.getSnapshot().status, "corrupt")
  }
})

test("migration defers writes and failed deliberate upgrade preserves version-1 bytes", async () => {
  const line = snapshot(ordinary())
  const { unit_amount_kobo: _amount, price_status: _status, ...legacy } = line
  void _amount; void _status
  const raw = JSON.stringify({ version: 1, state: { items: [legacy] } })
  const mem = memory(raw)
  mem.fail()
  const controller = storage.createCartPersistStorage({ getStorage: () => mem.raw })
  const store = cart.createCartStore({ controller, skipHydration: true })
  await store.persist.rehydrate()
  assert.equal(mem.value, raw)
  assert.equal(controller.health.getSnapshot().status, "healthy")
  assert.equal(store.getState().items[0].cartLineId, line.cartLineId)
  assert.equal(store.getState().removeItem(line.cartLineId), "persistence-failed")
  assert.equal(mem.value, raw)
  assert.equal(controller.health.getSnapshot().status, "unavailable")
})

test("price change below stock and stock reduction stay visible but cannot pay", async () => {
  const { store } = await storeWithMemory()
  const item = snapshot(ordinary(), 3)
  store.getState().addItem(item)
  await store.getState().refreshPrices(observation(140000, 2))
  assert.equal(store.getState().items[0].unit_amount_kobo, 140000)
  assert.equal(store.getState().items[0].quantity, 3)
  assert.equal(store.getState().items[0].availability, "low_stock")
  assert.equal(store.getState().totalPrice().reason, "UNVERIFIED")
  assert.equal(store.getState().updateQuantity(item.cartLineId, 2), "applied")
  assert.equal(store.getState().totalPrice().valid, true)
})

test("temporary read failure preserves last known money and manual retry recovers", async () => {
  const { store } = await storeWithMemory()
  store.getState().addItem(snapshot(ordinary()))
  await store.getState().refreshPrices(async () => { throw Error("offline") })
  assert.equal(store.getState().items[0].unit_amount_kobo, 120000)
  assert.equal(store.getState().items[0].availability, "retry")
  assert.equal(store.getState().totalPrice().reason, "UNVERIFIED")
  await store.getState().refreshPrices(observation(90000), true)
  assert.equal(store.getState().items[0].unit_amount_kobo, 90000)
  assert.equal(store.getState().totalPrice().valid, true)
})

test("removal and re-add during a read never accepts the older response", async () => {
  const { store } = await storeWithMemory()
  const item = snapshot(ordinary())
  store.getState().addItem(item)
  let release
  const delayed = new Promise((resolve) => { release = resolve })
  const pending = store.getState().refreshPrices(() => delayed)
  store.getState().removeItem(item.cartLineId)
  store.getState().addItem(snapshot(ordinary(1400)))
  release(new Map([[item.cartLineId, { status: "current",
    unit_amount_kobo: 90000, stock: 10 }]]))
  assert.equal(await pending, "stale")
  assert.equal(store.getState().items[0].unit_amount_kobo, 140000)
})

test("hydration and component disposal invalidate delayed price observations", async () => {
  const { store } = await storeWithMemory()
  store.getState().addItem(snapshot(ordinary()))
  let release
  const pendingRead = new Promise((resolve) => { release = resolve })
  const pending = store.getState().refreshPrices(() => pendingRead)
  await store.persist.rehydrate()
  release(new Map([[store.getState().items[0].cartLineId,
    { status: "current", unit_amount_kobo: 90000, stock: 10 }]]))
  assert.equal(await pending, "stale")
  assert.equal(store.getState().items[0].unit_amount_kobo, 120000)
  const nextRead = new Promise((resolve) => { release = resolve })
  const next = store.getState().refreshPrices(() => nextRead)
  store.getState().cancelPriceRefresh()
  release(new Map())
  assert.equal(await next, "stale")
})

test("older failed read cannot invalidate newer successful money", async () => {
  const { store } = await storeWithMemory()
  store.getState().addItem(snapshot(ordinary()))
  let rejectOld
  const old = new Promise((_resolve, reject) => { rejectOld = reject })
  const pending = store.getState().refreshPrices(() => old)
  await store.getState().refreshPrices(observation(140000), true)
  rejectOld(Error("old network failure"))
  assert.equal(await pending, "stale")
  assert.equal(store.getState().items[0].unit_amount_kobo, 140000)
  assert.equal(store.getState().items[0].price_status, "current")
})

test("public reader distinguishes mode change, removal and transport error", async () => {
  const p = projection()
  const item = model.buildVariantCartItem({ product: variantProduct(p),
    projection: p, variantId: id.variant, quantity: 1 })
  let rpcReads = 0
  publicClient = { from() { return { select() { return {
    async in() { return { data: [ordinary()], error: null } } } } } },
    async rpc() { rpcReads++; return { data: p, error: null } } }
  let result = await reconciliation.readCurrentCartPrices([item])
  assert.equal(result.get(item.cartLineId).status, "unavailable")
  assert.equal(rpcReads, 0)
  publicClient = { from() { return { select() { return {
    async in() { return { data: [], error: null } } } } } },
    async rpc() { throw Error("must not call") } }
  result = await reconciliation.readCurrentCartPrices([item])
  assert.equal(result.get(item.cartLineId).status, "unavailable")
  publicClient = { from() { return { select() { return {
    async in() { throw Error("transport") } } } } },
    async rpc() { throw Error("must not call") } }
  result = await reconciliation.readCurrentCartPrices([item])
  assert.equal(result.get(item.cartLineId).status, "retry")
})

test("public reader rejects contradictory rows and never substitutes a replacement variant", async () => {
  const oldProjection = projection()
  const item = model.buildVariantCartItem({ product: variantProduct(oldProjection),
    projection: oldProjection, variantId: id.variant, quantity: 1 })
  const replacement = projection()
  replacement.combinations = replacement.combinations.filter((value) => value.variant_id !== id.variant)
  const replacementProduct = variantProduct(replacement)
  publicClient = { from() { return { select() { return {
    async in() { return { data: [replacementProduct], error: null } } } } } },
    async rpc() { return { data: replacement, error: null } } }
  let result = await reconciliation.readCurrentCartPrices([item])
  assert.equal(result.get(item.cartLineId).status, "unavailable")
  publicClient = { from() { return { select() { return {
    async in() { return { data: [variantProduct(oldProjection)], error: null } } } } } },
    async rpc() { return { data: replacement, error: null } } }
  result = await reconciliation.readCurrentCartPrices([item])
  assert.equal(result.get(item.cartLineId).status, "retry")
})

test("actual cart sidebar renders exact money and an inline automatic price notice", async () => {
  const { store } = await storeWithMemory()
  store.getState().addItem(snapshot(ordinary(), 2))
  await store.getState().refreshPrices(observation(140025))
  const jsx = (type, props) => ({ type, props: props ?? {} })
  const components = { Sheet: "sheet", SheetContent: "sheet-content",
    SheetDescription: "sheet-description", SheetHeader: "sheet-header",
    SheetTitle: "sheet-title" }
  const runtimeStore = {
    ...cart,
    useCartStore: (selector) => selector(store.getState()),
    useCartVisibilityStore: (selector) => selector({ isCartOpen: true, setCartOpen() {} }),
    getCartHydrationSnapshot: () => true,
    getServerCartHydrationSnapshot: () => false,
    getCartPersistenceSnapshot: () => ({ status: "healthy" }),
    getServerCartPersistenceSnapshot: () => ({ status: "unchecked" }),
    subscribeToCartHydration: () => () => {},
    subscribeToCartPersistence: () => () => {},
  }
  const sidebar = load("src/components/cart-sidebar.tsx", {
    react: { useState: (value) => [value, () => {}], useMemo: (fn) => fn(),
      useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(), useEffect() {} },
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "fragment" },
    "lucide-react": { Loader2: "icon", Minus: "icon", Plus: "icon",
      ShoppingBag: "icon", Trash2: "icon", X: "icon" },
    "@/components/checkout-modal": { CheckoutModal: "checkout-modal" },
    "@/components/basket-vendors": { useBasketVendors: () => ({}) },
    "@/lib/basket-presentation": load("src/lib/basket-presentation.ts"),
    "@/components/product-image": { ProductImage: "product-image" },
    "@/components/ui/button": { Button: "button" },
    "@/components/ui/separator": { Separator: "separator" },
    "@/components/ui/sheet": components,
    "@/lib/supabase-browser": { createSupabaseBrowserClient: () => ({}) },
    "@/lib/checkout-separation": separation,
    "@/lib/public-pricing": pricing,
    "@/lib/store": runtimeStore,
    "@/lib/utils": { getProductImage: () => "/placeholder" },
  })
  const tree = sidebar.CartSidebar({ variantCheckoutEnabled: false })
  function textContent(node) {
    if (Array.isArray(node)) return node.map(textContent).join("")
    if (typeof node === "string" || typeof node === "number") return String(node)
    return node && typeof node === "object" ? textContent(node.props?.children) : ""
  }
  const copy = textContent(tree)
  assert.match(copy, /₦1,400\.25/u)
  assert.match(copy, /Line subtotal\s*₦2,800\.50/u)
  assert.match(copy, /Price updated from ₦1,200/u)
  assert.doesNotMatch(copy, /Accept updated price|Reject price change/u)
})
