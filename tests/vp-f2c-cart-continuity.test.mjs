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
function load(file, mocks = {}, globals = {}) {
  const output = ts.transpileModule(fs.readFileSync(path.join(root, file), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
      esModuleInterop: true, jsx: ts.JsxEmit.ReactJS }, fileName: file,
  }).outputText
  const moduleRecord = { exports: {} }
  vm.runInNewContext(output, { module: moduleRecord, exports: moduleRecord.exports,
    console, URL, Date, BigInt, crypto, require(name) {
      return name in mocks ? mocks[name] : nativeRequire(name)
    }, ...globals }, { filename: file })
  return moduleRecord.exports
}
const structural = load("src/lib/public-product-variants.ts")
const pricing = load("src/lib/public-pricing.ts", { "@/lib/public-product-variants": structural })
const model = load("src/lib/cart-model.ts", {
  "@/lib/public-product-variants": structural, "@/lib/public-pricing": pricing,
})
const separation = load("src/lib/checkout-separation.ts", { "@/lib/cart-model": model })
const reviewed = load("src/lib/reviewed-checkout.ts", {
  "@/lib/cart-model": model, "@/lib/checkout-separation": separation,
})
const destination = load("src/lib/paystack-destination.ts")
const legacy = load("src/lib/payment-recovery.ts", { "@/lib/checkout-separation": separation })
const recovery = load("src/lib/reviewed-recovery.ts", {
  "@/lib/cart-model": model, "@/lib/reviewed-checkout": reviewed,
  "@/lib/payment-recovery": legacy, "@/lib/paystack-destination": destination,
})
const cleanup = load("src/lib/reviewed-payment-cleanup.ts", { "@/lib/reviewed-recovery": recovery })
const flow = load("src/lib/reviewed-checkout-flow.ts", {
  "@/lib/reviewed-recovery": recovery, "@/lib/reviewed-checkout": reviewed,
  "@/lib/paystack-destination": destination,
})
const cartStorage = load("src/lib/cart-storage.ts", { "@/lib/cart-model": model })
const reconciliation = load("src/lib/cart-reconciliation.ts", {
  "@/lib/cart-model": model, "@/lib/public-pricing": pricing,
  "@/lib/supabase-browser": { createSupabaseBrowserClient() { throw Error("synthetic only") } },
})
const cart = load("src/lib/store.ts", {
  "@/lib/cart-model": model, "@/lib/public-pricing": pricing,
  "@/lib/cart-storage": cartStorage, "@/lib/cart-reconciliation": reconciliation,
})
const id = {
  product: "11111111-1111-4111-8111-111111111111",
  vendor: "22222222-2222-4222-8222-222222222222",
  account: "55555555-5555-4555-8555-555555555555",
  attempt: "66666666-6666-4666-8666-666666666666",
  order: "77777777-7777-4777-8777-777777777777",
}
function memory() {
  const values = new Map()
  let readFailed = false
  let writeFailed = false
  let removeFailed = false
  return { values, getItem(key) { if (readFailed) throw Error("read failed"); return values.get(key) ?? null },
    setItem(key, value) { if (writeFailed) throw Error("write failed"); values.set(key, value) },
    removeItem(key) { if (removeFailed) throw Error("remove failed"); values.delete(key) },
    failRead(value = true) { readFailed = value },
    failWrite(value = true) { writeFailed = value },
    failRemove(value = true) { removeFailed = value } }
}
function line() {
  return model.buildOrdinaryCartItem({ product: { id: id.product,
    name: "Test", price: 1200.01, stock: 10, variant_mode: "none",
    available_stock: 10, has_in_stock_combination: false,
    catalogue_min_amount_kobo: 120001, catalogue_max_amount_kobo: 120001,
    images: [], vendor_id: id.vendor }, quantity: 1 })
}
async function runtime(storage) {
  const controller = cartStorage.createCartPersistStorage({ getStorage: () => storage })
  const store = cart.createCartStore({ controller, skipHydration: true })
  await store.persist.rehydrate()
  return store
}
async function initializedFixture() {
  const cartStorageValue = memory()
  const original = await runtime(cartStorageValue)
  assert.equal(original.getState().addItem(line()), "applied")
  await original.getState().refreshPrices(async (items) => new Map(items.map((item) =>
    [item.cartLineId, { status: "current", unit_amount_kobo: 120001, stock: 10 }])), true)
  const items = original.getState().items
  const snapshot = reviewed.createReviewedCheckoutSnapshot({ items, hydrated: true,
    storage_status: "healthy", variant_checkout_enabled: true,
    cart_continuity_id: original.getState().cart_continuity_id,
    verification: original.getState().getReviewedVerification(), account_id: id.account,
    shipping_address: { address: "12 Market Road", city: "Lagos", state: "Lagos" } })
  assert.equal(snapshot.ok, true)
  const recoveryStorage = memory()
  const prepared = recovery.prepareReviewedAttempt({ snapshot: snapshot.snapshot,
    account_id: id.account, attempt_id: id.attempt, reviewed_storage: recoveryStorage,
    legacy_storage: memory(), now: () => "2026-12-11T00:00:00.000Z" })
  assert.equal(prepared.status, "prepared")
  const submitted = { ...prepared.record, state: "submitted" }
  const outcome = recovery.validateReviewedSuccess({ ok: true, data: {
    order_id: id.order, reference: "ref_123",
    authorization_url: "https://checkout.paystack.com/abc",
    checkout_attempt_id: id.attempt, reused: false,
    total_amount_kobo: submitted.expected_total_amount_kobo } }, submitted)
  assert.ok(outcome)
  const initialized = { ...submitted, state: "initialized", outcome }
  recoveryStorage.setItem(recovery.REVIEWED_RECOVERY_KEY, JSON.stringify(initialized))
  return { cartStorageValue, recoveryStorage, initialized, original }
}
function settle(fixture, store) {
  let clears = 0
  const fingerprint = () => {
    const saved = store.readCartForAutomaticCleanup()
    if (!saved) return null
    const current = separation.prepareCheckoutSeparation(store.getState().items, true)
    const persisted = separation.prepareCheckoutSeparation(saved, true)
    return current.fingerprint === persisted.fingerprint ? current.fingerprint : null
  }
  const result = cleanup.settleReviewedConfirmedCart({ storage: fixture.recoveryStorage,
    record: fixture.initialized, account_id: id.account, order_id: id.order,
    reference: "ref_123", cart_ready: () => true, current_fingerprint: fingerprint,
    current_continuity: () => store.readPersistedCartContinuity()?.cart_continuity_id ?? null,
    clear_cart: () => { clears++; return store.clearCartUnderWriteLock(
      fixture.initialized.cart_continuity_id) }, is_current: () => true })
  return { result, clears }
}

test("corrected A: identical replacement before return is retained", async () => {
  const fixture = await initializedFixture()
  assert.equal(fixture.original.getState().clearCart(), "applied")
  assert.equal(fixture.original.getState().addItem(line()), "applied")
  const result = settle(fixture, fixture.original)
  assert.equal(result.result, "retained_cart")
  assert.equal(result.clears, 0)
})

test("corrected B: a fresh runtime retains an identical replacement after restart", async () => {
  const fixture = await initializedFixture()
  assert.equal(fixture.original.getState().clearCart(), "applied")
  assert.equal(fixture.original.getState().addItem(line()), "applied")
  const restarted = await runtime(fixture.cartStorageValue)
  const result = settle(fixture, restarted)
  assert.equal(result.result, "retained_cart")
  assert.equal(result.clears, 0)
})

test("corrected C: pending confirmed cleanup retains an identical replacement", async () => {
  const fixture = await initializedFixture()
  const confirmed = { ...fixture.initialized, state: "confirmed", cleanup: { status: "pending" } }
  delete confirmed.outcome
  confirmed.order_id = id.order
  confirmed.reference = "ref_123"
  fixture.recoveryStorage.setItem(recovery.REVIEWED_RECOVERY_KEY, JSON.stringify(confirmed))
  fixture.initialized = confirmed
  assert.equal(fixture.original.getState().clearCart(), "applied")
  assert.equal(fixture.original.getState().addItem(line()), "applied")
  const result = settle(fixture, await runtime(fixture.cartStorageValue))
  assert.equal(result.result, "retained_cart")
  assert.equal(result.clears, 0)
})

test("original persisted cart clears once, including after a healthy reload", async () => {
  for (const restart of [false, true]) {
    const fixture = await initializedFixture()
    const current = restart ? await runtime(fixture.cartStorageValue) : fixture.original
    assert.equal(current.getState().cart_continuity_id,
      fixture.initialized.cart_continuity_id)
    const result = settle(fixture, current)
    assert.deepEqual(result, { result: "cleared", clears: 1 })
    assert.equal(current.getState().items.length, 0)
    assert.equal(recovery.readReviewedRecovery(fixture.recoveryStorage).status, "missing")
  }
})

test("cart continuity rotates on deliberate edits and survives metadata refresh", async () => {
  const storage = memory()
  const store = await runtime(storage)
  assert.equal(store.getState().cart_continuity_id, null)
  assert.equal(store.getState().addItem(line()), "applied")
  const a = store.getState().cart_continuity_id
  assert.ok(model.validCartContinuity(a))
  assert.equal((await runtime(storage)).getState().cart_continuity_id, a)
  const reader = async (items) => new Map(items.map((item) => [item.cartLineId,
    { status: "current", unit_amount_kobo: 120002, stock: 9 }]))
  await store.getState().refreshPrices(reader, true)
  assert.equal(store.getState().cart_continuity_id, a)
  assert.equal(store.getState().updateQuantity(line().cartLineId, 1), "applied")
  assert.equal(store.getState().cart_continuity_id, a)
  assert.equal(store.getState().updateQuantity(line().cartLineId, 2), "applied")
  const b = store.getState().cart_continuity_id
  assert.notEqual(b, a)
  assert.equal(store.getState().updateQuantity(line().cartLineId, 1), "applied")
  const c = store.getState().cart_continuity_id
  assert.notEqual(c, a)
  assert.notEqual(c, b)
  assert.equal(store.getState().removeItem(line().cartLineId), "applied")
  const d = store.getState().cart_continuity_id
  assert.notEqual(d, c)
  assert.equal(store.getState().addItem(line()), "applied")
  const e = store.getState().cart_continuity_id
  assert.notEqual(e, a)
  assert.notEqual(e, d)
  assert.equal(store.getState().clearCart(), "applied")
  const f = store.getState().cart_continuity_id
  assert.notEqual(f, e)
  assert.equal(store.getState().clearCart(), "applied")
  assert.equal(store.getState().cart_continuity_id, f)
})

test("a rejected conflicting addition can refresh price and stock without rotating continuity", async () => {
  const shared = memory()
  const store = await runtime(shared)
  assert.equal(store.getState().addItem(line()), "applied")
  const originalId = store.getState().cart_continuity_id
  const result = await store.getState().resolveConflictingAddition(line(), async (items) =>
    new Map(items.map((item) => [item.cartLineId,
      { status: "current", unit_amount_kobo: 130001, stock: 1 }])))
  assert.equal(result, "invalid")
  assert.equal(store.getState().items[0].unit_amount_kobo, 130001)
  assert.equal(store.getState().items[0].quantity, 1)
  assert.equal(store.getState().cart_continuity_id, originalId)
  assert.equal((await runtime(shared)).getState().cart_continuity_id, originalId)
})

test("old attempt and malformed continuity never gain current cart cleanup authority", async () => {
  const fixture = await initializedFixture()
  const old = { ...fixture.initialized }
  delete old.cart_continuity_id
  fixture.recoveryStorage.setItem(recovery.REVIEWED_RECOVERY_KEY, JSON.stringify(old))
  fixture.initialized = old
  assert.equal(recovery.readReviewedRecovery(fixture.recoveryStorage).status, "valid")
  assert.deepEqual(settle(fixture, fixture.original),
    { result: "retained_cart", clears: 0 })
  assert.equal(recovery.validateReviewedRecoveryRecord({ ...old,
    cart_continuity_id: "malformed" }), null)
})

test("older submitted evidence remains replayable without adopting a new continuity ID", async () => {
  const fixture = await initializedFixture()
  const old = { ...fixture.initialized, state: "submitted" }
  delete old.outcome
  delete old.cart_continuity_id
  fixture.recoveryStorage.setItem(recovery.REVIEWED_RECOVERY_KEY, JSON.stringify(old))
  assert.equal(recovery.readReviewedRecovery(fixture.recoveryStorage).status, "valid")
  const result = await flow.recoverReviewedAttempt({ storage: fixture.recoveryStorage,
    record: old, account_id: id.account, transport: async () => ({ status: 200,
      body: { ok: true, data: { order_id: id.order, reference: "ref_123",
        authorization_url: "https://checkout.paystack.com/abc",
        checkout_attempt_id: id.attempt, reused: false,
        total_amount_kobo: old.expected_total_amount_kobo } } }) })
  assert.equal(result.status, "initialized")
  assert.equal(recovery.readReviewedRecovery(fixture.recoveryStorage).record.cart_continuity_id,
    undefined)
})

test("continuity is immutable across recovery transitions", async () => {
  const fixture = await initializedFixture()
  const saved = fixture.initialized
  assert.ok(model.validCartContinuity(saved.cart_continuity_id))
  const { outcome: _outcome, ...base } = saved
  void _outcome
  assert.equal(recovery.transitionReviewedRecovery(fixture.recoveryStorage, saved,
    { ...base, state: "confirmed", order_id: id.order,
      reference: "ref_123", cleanup: { status: "pending" },
      cart_continuity_id: crypto.randomUUID() }), "invalid")
  assert.equal(recovery.readReviewedRecovery(fixture.recoveryStorage).record.cart_continuity_id,
    saved.cart_continuity_id)
})

function cartLocks() {
  let held = false
  return { get held() { return held }, async request(name, options, action) {
    assert.equal(name, "marketa-cart:write-v1")
    assert.equal(options.mode, "exclusive")
    assert.equal(options.ifAvailable, true)
    if (held) return action(null)
    held = true
    try { return await action({ name }) } finally { held = false }
  } }
}

async function browserRuntime(storage, locks) {
  const globals = { window: { localStorage: storage }, navigator: { locks }, crypto }
  const adapter = load("src/lib/cart-storage.ts", { "@/lib/cart-model": model }, globals)
  const runtimeModule = load("src/lib/store.ts", {
    "@/lib/cart-model": model, "@/lib/public-pricing": pricing,
    "@/lib/cart-storage": adapter, "@/lib/cart-reconciliation": reconciliation,
  }, globals)
  const controller = adapter.createCartPersistStorage({ getStorage: () => storage })
  const store = runtimeModule.createCartStore({ controller, skipHydration: true })
  await store.persist.rehydrate()
  return { adapter, store }
}

test(
  "stale corrupt repair cannot erase newer healthy cart",
  async () => {
    const shared = memory()
    shared.setItem("marketa-cart", "{bad")

    const locks = cartLocks()
    const a = await browserRuntime(shared, locks)
    const b = await browserRuntime(shared, locks)

    assert.equal(
      await a.store.getState().addItem(line()),
      "applied"
    )

    const saved = shared.getItem("marketa-cart")

    const result =
      await b.store.getState().clearCart()

    assert.equal(result, "blocked")

    assert.equal(
      shared.getItem("marketa-cart"),
      saved,
      `stale repair returned ${result}`
    )
  }
)

test("stale repairs through remove, quantity, clear, and conflicting add preserve replacement", async () => {
  for (const action of ["remove", "quantity", "clear", "conflicting-add"]) {
    const shared = memory()
    shared.setItem("marketa-cart", JSON.stringify({ version: 3, state: {
      items: [line(), { invalid: true }], cart_continuity_id: null } }))
    const locks = cartLocks()
    const a = await browserRuntime(shared, locks)
    const b = await browserRuntime(shared, locks)
    assert.equal(b.store.getState().items.length, 1)
    assert.equal(await a.store.getState().clearCart(), "applied")
    const saved = shared.getItem("marketa-cart")
    const current = b.store.getState().items[0]
    const result = action === "remove"
      ? await b.store.getState().removeItem(current.cartLineId)
      : action === "quantity"
        ? await b.store.getState().updateQuantity(current.cartLineId, 0)
        : action === "clear"
          ? await b.store.getState().clearCart()
          : await b.store.getState().resolveConflictingAddition(line(), async () =>
            new Map([[current.cartLineId,
              { status: "current", unit_amount_kobo: 120001, stock: 10 }]]))
    assert.equal(result, "blocked", action)
    assert.equal(shared.getItem("marketa-cart"), saved, action)
    assert.equal(JSON.parse(saved).state.items.length, 0)
  }
})

test("stale corrupt addition cannot replace a repaired cart; fresh action can edit", async () => {
  const shared = memory()
  shared.setItem("marketa-cart", "{bad")
  const locks = cartLocks()
  const a = await browserRuntime(shared, locks)
  const b = await browserRuntime(shared, locks)
  assert.equal(await a.store.getState().addItem(line()), "applied")
  const saved = shared.getItem("marketa-cart")
  assert.equal(await b.store.getState().addItem(line()), "blocked")
  assert.equal(shared.getItem("marketa-cart"), saved)
  assert.equal(JSON.parse(saved).state.items.length, 1)
  await b.store.persist.rehydrate()
  assert.equal(b.store.getState().items.length, 1)
  assert.equal(await b.store.getState().addItem(line()), "verification-required")
  const current = b.store.getState().items[0]
  assert.equal(await b.store.getState().removeItem(current.cartLineId), "applied")
  assert.equal(JSON.parse(shared.getItem("marketa-cart")).state.items.length, 0)
  assert.equal(await b.store.getState().addItem(line()), "applied")
  assert.equal(JSON.parse(shared.getItem("marketa-cart")).state.items.length, 1)
})

test("changed corrupt bytes cannot authorize a stale repair", async () => {
  const shared = memory()
  shared.setItem("marketa-cart", "{bad")
  const tab = await browserRuntime(shared, cartLocks())
  shared.setItem("marketa-cart", "{different")
  assert.equal(tab.store.readPersistedCartContinuity(), null)
  assert.equal(await tab.store.getState().clearCart(), "blocked")
  assert.equal(shared.getItem("marketa-cart"), "{different")
  await tab.store.persist.rehydrate()
  assert.equal(await tab.store.getState().clearCart(), "applied")
  assert.ok(model.validCartContinuity(
    JSON.parse(shared.getItem("marketa-cart")).state.cart_continuity_id))
})

test("unchanged corrupt bytes permit deliberate repair with continuity", async () => {
  const shared = memory()
  shared.setItem("marketa-cart", "{bad")
  const tab = await browserRuntime(shared, cartLocks())
  assert.equal(shared.getItem("marketa-cart"), "{bad")
  assert.equal(await tab.store.getState().addItem(line()), "applied")
  const saved = JSON.parse(shared.getItem("marketa-cart"))
  assert.equal(saved.version, 3)
  assert.equal(saved.state.items.length, 1)
  assert.ok(model.validCartContinuity(saved.state.cart_continuity_id))
})

test("repair cannot proceed when storage read fails under the cart lock", async () => {
  const shared = memory()
  shared.setItem("marketa-cart", "{bad")
  const tab = await browserRuntime(shared, cartLocks())
  shared.failRead()
  assert.equal(await tab.store.getState().clearCart(), "blocked")
  assert.equal(tab.store.getState().items.length, 0)
  assert.equal(tab.store.getState().getReviewedVerification(), null)
  assert.equal(tab.store.persist.hasHydrated(), true)
  assert.equal(tab.store.getState().cart_continuity_id, null)
  shared.failRead(false)
  assert.equal(shared.getItem("marketa-cart"), "{bad")
})

test("future version appearing before repair protects the exact bytes", async () => {
  const shared = memory()
  shared.setItem("marketa-cart", "{bad")
  const tab = await browserRuntime(shared, cartLocks())
  const future = JSON.stringify({ version: 4, state: { items: [line()] } })
  shared.setItem("marketa-cart", future)
  assert.equal(await tab.store.getState().clearCart(), "blocked")
  await tab.store.persist.rehydrate()
  assert.equal(shared.getItem("marketa-cart"), future)
  assert.equal(await tab.store.getState().clearCart(), "blocked")
})

test("cart lock contention never queues a corrupt repair", async () => {
  const shared = memory()
  shared.setItem("marketa-cart", "{bad")
  const locks = cartLocks()
  const tab = await browserRuntime(shared, locks)
  let release
  const pending = new Promise((resolve) => { release = resolve })
  const held = tab.adapter.withCartWriteLock(async () => { await pending })
  await Promise.resolve()
  assert.equal(await tab.store.getState().addItem(line()), "blocked")
  assert.equal(shared.getItem("marketa-cart"), "{bad")
  release()
  await held
  assert.equal(shared.getItem("marketa-cart"), "{bad")
})

test("failed corrupt repair persistence does not report success or authorize checkout", async () => {
  const shared = memory()
  shared.setItem("marketa-cart", "{bad")
  const tab = await browserRuntime(shared, cartLocks())
  shared.failWrite()
  assert.equal(await tab.store.getState().addItem(line()), "persistence-failed")
  shared.failWrite(false)
  assert.equal(shared.getItem("marketa-cart"), "{bad")
  assert.equal(tab.store.getState().getReviewedVerification(), null)
  assert.equal(tab.store.readPersistedCartContinuity(), null)
  assert.notEqual(tab.store.getState().cart_continuity_id, null)
  assert.equal(tab.store.getState().items.length, 1)
})

test("automatic price refresh cannot claim corrupt repair authority", async () => {
  const shared = memory()
  shared.setItem("marketa-cart", "{bad")
  const tab = await browserRuntime(shared, cartLocks())
  assert.equal(await tab.store.getState().refreshPrices(async () => new Map(), true), "failed")
  assert.equal(shared.getItem("marketa-cart"), "{bad")
  assert.equal(tab.store.getState().cart_continuity_id, null)
})

test("independent browser runtimes reject stale cart writes and preserve replacement identity", async () => {
  const shared = memory()
  const original = await runtime(shared)
  assert.equal(original.getState().addItem(line()), "applied")
  const initial = original.getState().cart_continuity_id
  const locks = cartLocks()
  const tabA = await browserRuntime(shared, locks)
  const tabB = await browserRuntime(shared, locks)
  assert.equal(await tabA.store.getState().clearCart(), "applied")
  assert.equal(await tabA.store.getState().addItem(line()), "applied")
  const replacement = tabA.store.getState().cart_continuity_id
  assert.notEqual(replacement, initial)
  assert.equal(await tabB.store.getState().removeItem(line().cartLineId), "blocked")
  assert.equal((await runtime(shared)).getState().cart_continuity_id, replacement)
})

test("price refresh cannot overwrite another tab's replacement cart", async () => {
  const shared = memory()
  const original = await runtime(shared)
  assert.equal(original.getState().addItem(line()), "applied")
  const locks = cartLocks()
  const tabA = await browserRuntime(shared, locks)
  const tabB = await browserRuntime(shared, locks)
  let release
  const observed = new Promise((resolve) => { release = resolve })
  const refreshing = tabA.store.getState().refreshPrices(async (items) => {
    await observed
    return new Map(items.map((item) => [item.cartLineId,
      { status: "current", unit_amount_kobo: 120002, stock: 8 }]))
  }, true)
  assert.equal(await tabB.store.getState().clearCart(), "applied")
  assert.equal(await tabB.store.getState().addItem(line()), "applied")
  const replacement = tabB.store.getState().cart_continuity_id
  release()
  assert.equal(await refreshing, "stale")
  assert.equal((await runtime(shared)).getState().cart_continuity_id, replacement)
})

test("cart lock prevents mutation during confirmed clear and never queues it", async () => {
  const fixture = await initializedFixture()
  const locks = cartLocks()
  const tabA = await browserRuntime(fixture.cartStorageValue, locks)
  const tabB = await browserRuntime(fixture.cartStorageValue, locks)
  let release
  const pending = new Promise((resolve) => { release = resolve })
  const clearing = tabA.adapter.withCartWriteLock(async () => {
    await pending
    return settle(fixture, tabA.store)
  })
  await Promise.resolve()
  assert.equal(locks.held, true)
  assert.equal(await tabB.store.getState().removeItem(line().cartLineId), "blocked")
  release()
  assert.deepEqual((await clearing).value, { result: "cleared", clears: 1 })
  assert.equal(await tabB.store.getState().removeItem(line().cartLineId), "blocked")
  assert.equal(recovery.readReviewedRecovery(fixture.recoveryStorage).status, "missing")
})

test("unsupported and rejected cart locks leave persisted cart unchanged", async () => {
  for (const locks of [undefined, { request: async () => { throw Error("denied") } }]) {
    const shared = memory()
    const initial = await runtime(shared)
    assert.equal(initial.getState().addItem(line()), "applied")
    const before = shared.getItem(cartStorage.CART_STORAGE_KEY)
    const tab = await browserRuntime(shared, locks)
    assert.equal(await tab.store.getState().clearCart(), "blocked")
    assert.equal(shared.getItem(cartStorage.CART_STORAGE_KEY), before)
  }
})

test("version-2 cart retains items until a coordinated future-purchase baseline is written", async () => {
  const shared = memory()
  const originalRaw = JSON.stringify({ state: { items: [line()] }, version: 2 })
  shared.setItem(cartStorage.CART_STORAGE_KEY, originalRaw)
  const store = await runtime(shared)
  assert.equal(store.getState().items.length, 1)
  assert.equal(store.getState().cart_continuity_id, null)
  assert.equal(shared.getItem(cartStorage.CART_STORAGE_KEY), originalRaw)
  assert.equal(store.getState().ensureCartContinuity(), "applied")
  const saved = JSON.parse(shared.getItem(cartStorage.CART_STORAGE_KEY))
  assert.equal(saved.version, 3)
  assert.ok(model.validCartContinuity(saved.state.cart_continuity_id))
  assert.equal(saved.state.items.length, 1)
  assert.equal((await runtime(shared)).getState().cart_continuity_id,
    saved.state.cart_continuity_id)
})

test("missing or corrupt current continuity retains cart and protects bytes", async () => {
  const fixture = await initializedFixture()
  const saved = JSON.parse(fixture.cartStorageValue.getItem(cartStorage.CART_STORAGE_KEY))
  saved.state.cart_continuity_id = null
  fixture.cartStorageValue.setItem(cartStorage.CART_STORAGE_KEY, JSON.stringify(saved))
  const reloaded = await runtime(fixture.cartStorageValue)
  assert.deepEqual(settle(fixture, reloaded), { result: "retained_cart", clears: 0 })
  const raw = JSON.stringify({ version: 3, state: { items: [line()] } })
  const broken = memory()
  broken.setItem(cartStorage.CART_STORAGE_KEY, raw)
  const store = await runtime(broken)
  assert.equal(store.getState().ensureCartContinuity(), "blocked")
  assert.equal(broken.getItem(cartStorage.CART_STORAGE_KEY), raw)
  assert.equal(store.getState().clearCart(), "applied")
  const repaired = JSON.parse(broken.getItem(cartStorage.CART_STORAGE_KEY))
  assert.deepEqual(repaired.state.items, [])
  assert.ok(model.validCartContinuity(repaired.state.cart_continuity_id))
})

test("failed continuity persistence cannot authorize a new reviewed payment", async () => {
  const shared = memory()
  const store = await runtime(shared)
  shared.failWrite()
  assert.equal(store.getState().addItem(line()), "persistence-failed")
  assert.equal(shared.getItem(cartStorage.CART_STORAGE_KEY), null)
  assert.equal(store.getState().getReviewedVerification(), null)
  assert.equal(store.readPersistedCartContinuity(), null)
  const created = reviewed.createReviewedCheckoutSnapshot({ items: store.getState().items,
    hydrated: true, storage_status: "unavailable", variant_checkout_enabled: true,
    verification: null, cart_continuity_id: store.getState().cart_continuity_id,
    account_id: id.account, shipping_address: { address: "12 Market Road", city: "Lagos", state: "Lagos" } })
  assert.equal(created.ok, false)
})

test("price-only reconciliation keeps original continuity eligible for confirmed cleanup", async () => {
  const fixture = await initializedFixture()
  const originalId = fixture.original.getState().cart_continuity_id
  await fixture.original.getState().refreshPrices(async (items) => new Map(items.map((item) =>
    [item.cartLineId, { status: "current", unit_amount_kobo: 120002, stock: 8 }])), true)
  assert.equal(fixture.original.getState().cart_continuity_id, originalId)
  assert.deepEqual(settle(fixture, fixture.original), { result: "cleared", clears: 1 })
})

test("failed cart clear leaves uncertain evidence and cannot clear twice", async () => {
  const fixture = await initializedFixture()
  fixture.cartStorageValue.failWrite()
  assert.deepEqual(settle(fixture, fixture.original), { result: "uncertain", clears: 1 })
  const current = recovery.readReviewedRecovery(fixture.recoveryStorage)
  assert.equal(current.record.cleanup.status, "uncertain")
  fixture.initialized = current.record
  fixture.cartStorageValue.failWrite(false)
  assert.deepEqual(settle(fixture, fixture.original), { result: "uncertain", clears: 0 })
})

test("failed terminal retirement cannot trigger a second destructive clear", async () => {
  const fixture = await initializedFixture()
  fixture.recoveryStorage.failRemove()
  assert.deepEqual(settle(fixture, fixture.original),
    { result: "cleared_unretired", clears: 1 })
  const current = recovery.readReviewedRecovery(fixture.recoveryStorage)
  assert.equal(current.record.cleanup.status, "completed")
  fixture.initialized = current.record
  fixture.recoveryStorage.failRemove(false)
  assert.deepEqual(settle(fixture, fixture.original),
    { result: "retired_only", clears: 0 })
})
