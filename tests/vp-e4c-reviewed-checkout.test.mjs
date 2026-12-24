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
      esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX }, fileName: file,
  }).outputText
  const moduleRecord = { exports: {} }
  vm.runInNewContext(output, {
    module: moduleRecord, exports: moduleRecord.exports, console, URL, Date, BigInt, crypto,
    require(name) { return name in mocks ? mocks[name] : nativeRequire(name) },
    ...globals,
  }, { filename: file })
  return moduleRecord.exports
}
const structural = load("src/lib/public-product-variants.ts")
const pricing = load("src/lib/public-pricing.ts", { "@/lib/public-product-variants": structural })
const model = load("src/lib/cart-model.ts", {
  "@/lib/public-product-variants": structural, "@/lib/public-pricing": pricing,
})
const separation = load("src/lib/checkout-separation.ts", { "@/lib/cart-model": model })
const legacy = load("src/lib/payment-recovery.ts", { "@/lib/checkout-separation": separation })
const reviewed = load("src/lib/reviewed-checkout.ts", {
  "@/lib/cart-model": model, "@/lib/checkout-separation": separation,
})
const destination = load("src/lib/paystack-destination.ts")
const coordination = load("src/lib/reviewed-checkout-coordination.ts", {}, {
  navigator: { locks: { request: async (_name, _options, action) => action({ name: _name }) } },
})
const recovery = load("src/lib/reviewed-recovery.ts", {
  "@/lib/cart-model": model, "@/lib/payment-recovery": legacy,
  "@/lib/reviewed-checkout": reviewed, "@/lib/paystack-destination": destination,
})
const storageLib = load("src/lib/cart-storage.ts", { "@/lib/cart-model": model })
const reconciliation = load("src/lib/cart-reconciliation.ts", {
  "@/lib/cart-model": model, "@/lib/public-pricing": pricing,
  "@/lib/supabase-browser": { createSupabaseBrowserClient() { throw new Error("synthetic only") } },
})
const cart = load("src/lib/store.ts", {
  "@/lib/cart-model": model, "@/lib/public-pricing": pricing,
  "@/lib/cart-storage": storageLib, "@/lib/cart-reconciliation": reconciliation,
})

const id = {
  product: "11111111-1111-4111-8111-111111111111",
  product2: "22222222-2222-4222-8222-222222222222",
  variant: "33333333-3333-4333-8333-333333333333",
  variant2: "44444444-4444-4444-8444-444444444444",
  account: "55555555-5555-4555-8555-555555555555",
  attempt: "66666666-6666-4666-8666-666666666666",
  continuity: "88888888-8888-4888-8888-888888888888",
  order: "77777777-7777-4777-8777-777777777777",
}
const shipping = { address: "12 Market Road", city: "Lagos", state: "Lagos" }
function item(productId = id.product, amount = 120001, quantity = 1) {
  return { kind: "ordinary", cartLineId: `ordinary:${productId}`,
    product: { id: productId, name: "Test item", price: 1200.01, images: [] },
    quantity, stock_snapshot: 99, unit_amount_kobo: amount, price_status: "current",
    availability: "available" }
}
function variant(variantId = id.variant, amount = 90001, quantity = 1) {
  return { kind: "variant", cartLineId: `variant:${id.product}:${variantId}`,
    product: { id: id.product, name: "Selected item", price: 1200.01, images: [] },
    quantity, unit_amount_kobo: amount, price_status: "current", availability: "available",
    variant: { product_id: id.product, variant_id: variantId, variant_mode: "size",
      stock_snapshot: 99, selected_options: [{ axis_id: id.product2, value_id: variantId,
        axis_label: "Size", value_label: "Large" }] } }
}
function snapshot(items = [item()], overrides = {}) {
  const verification = { serial: 1, cart_content: reviewed.reviewedCartContent(items) }
  return reviewed.createReviewedCheckoutSnapshot({ items, hydrated: true, storage_status: "healthy",
    variant_checkout_enabled: true, verification, account_id: id.account, shipping_address: shipping,
    cart_continuity_id: id.continuity,
    ...overrides })
}
function memory(initial = {}) {
  const values = new Map(Object.entries(initial))
  let failRead = false; let failWrite = false; let failRemove = false
  return { values, getItem(key) { if (failRead) throw Error("read"); return values.get(key) ?? null },
    setItem(key, value) { if (failWrite) throw Error("write"); values.set(key, value) },
    removeItem(key) { if (failRemove) throw Error("remove"); values.delete(key) },
    failRead() { failRead = true }, failWrite() { failWrite = true },
    failRemove() { failRemove = true }, allowRemove() { failRemove = false } }
}
function prepare(source = snapshot(), reviewedStorage = memory(), legacyStorage = memory()) {
  assert.equal(source.ok, true)
  return recovery.prepareReviewedAttempt({ snapshot: source.snapshot, account_id: id.account,
    attempt_id: id.attempt, reviewed_storage: reviewedStorage, legacy_storage: legacyStorage,
    now: () => "2026-12-11T00:00:00.000Z" })
}
function success(record, total = record.expected_total_amount_kobo) {
  return { ok: true, data: { order_id: id.order, reference: "ref_123",
    authorization_url: "https://checkout.paystack.com/abc", checkout_attempt_id: id.attempt,
    reused: false, total_amount_kobo: total } }
}

const flow = load("src/lib/reviewed-checkout-flow.ts", {
  "@/lib/reviewed-recovery": recovery, "@/lib/reviewed-checkout": reviewed,
  "@/lib/paystack-destination": destination,
})
const cleanup = load("src/lib/reviewed-payment-cleanup.ts", {
  "@/lib/reviewed-recovery": recovery,
})

test("Paystack redirect destination uses the exact documented hosted origin", () => {
  for (const value of ["https://checkout.paystack.com/abc",
    "https://checkout.paystack.com/abc?x=1"]) {
    assert.equal(flow.allowedPaystackAuthorizationUrl(value), true, value)
  }
  for (const value of ["http://checkout.paystack.com/abc", "javascript:alert(1)",
    "https://checkout.paystack.com.evil.example/abc", "https://paystack.com.evil.example/abc",
    "https://evil.example/paystack.com", "https://checkout.paystack.com:444/abc",
    "https://user:pass@checkout.paystack.com/abc", "https://checkout.paystack.com./abc",
    "https://checkout.paystack.com/abc\n", " https://checkout.paystack.com/abc", null]) {
    assert.equal(flow.allowedPaystackAuthorizationUrl(value), false, String(value))
  }
})

test("reviewed snapshot renders exact ordinary and variant money in its request", () => {
  for (const lines of [
    [item(id.product, 1, 1)],
    [variant(id.variant, 120001, 1)],
    [variant(id.variant, 140025, 2)],
    [variant(id.variant, 90001, 3)],
    [variant(id.variant, 120001, 99)],
    [variant(id.variant, 120001), variant(id.variant2, 90001)],
    [item(id.product2, 120001), variant(id.variant, 90001)],
  ]) {
    const result = snapshot(lines)
    assert.equal(result.ok, true)
    const request = reviewed.buildReviewedCheckoutPayload(result.snapshot, id.attempt)
    assert.equal(request.items.length, lines.length)
    assert.equal(Object.keys(request).sort().join(","), "checkout_attempt_id,items,shipping_address")
    assert.equal(result.snapshot.total_amount_kobo,
      result.snapshot.lines.reduce((sum, line) => sum + line.subtotal_amount_kobo, 0))
    for (const line of result.snapshot.lines) {
      const sent = request.items.find((candidate) => candidate.product_id === line.product_id &&
        candidate.product_variant_id === line.product_variant_id)
      assert.equal(sent.reviewed_unit_amount_kobo, line.unit_amount_kobo)
      assert.equal(sent.quantity, line.quantity)
      assert.equal(line.subtotal_amount_kobo, line.quantity * line.unit_amount_kobo)
      if (line.product_variant_id) assert.equal(sent.product_variant_id, line.product_variant_id)
    }
  }
  assert.equal(snapshot([item(id.product, 999999999999, 1)]).ok, true)
  assert.equal(snapshot([item(id.product, 999999999999, 2)]).ok, false)
})

test("prepared attempt resumes only the identical current reviewed request", async () => {
  const store = memory()
  const source = snapshot([variant(id.variant, 90001)])
  const prepared = prepare(source, store).record
  assert.equal(flow.preparedMatchesSnapshot(prepared, source.snapshot), true)
  assert.equal(flow.preparedMatchesSnapshot(prepared, snapshot([variant(id.variant, 90002)]).snapshot), false)
  let calls = 0
  const transport = async (request) => {
    calls++
    assert.equal(request.items[0].reviewed_unit_amount_kobo, 90001)
    assert.equal(recovery.readReviewedRecovery(store).record.state, "submitted")
    return { status: 200, body: success(prepared) }
  }
  assert.equal((await flow.submitPreparedReviewedAttempt({ storage: store, record: prepared,
    snapshot: source.snapshot, account_id: id.account, transport, can_continue: () => false })).status, "cancelled")
  assert.equal(calls, 0)
  assert.equal(recovery.readReviewedRecovery(store).record.state, "prepared")
  const result = await flow.submitPreparedReviewedAttempt({ storage: store, record: prepared,
    snapshot: source.snapshot, account_id: id.account, transport, can_continue: () => true })
  assert.equal(result.status, "initialized")
  assert.equal(calls, 1)
  assert.equal(recovery.readReviewedRecovery(store).record.state, "initialized")
})

test("first submission of a saved prepared attempt can conclusively reject stale prices", async () => {
  const store = memory()
  const source = snapshot([variant(id.variant, 90001)])
  const prepared = prepare(source, store).record
  let calls = 0
  const result = await flow.submitPreparedReviewedAttempt({ storage: store, record: prepared,
    snapshot: source.snapshot, account_id: id.account, can_continue: () => true,
    transport: async (request) => {
      calls++
      assert.equal(request.checkout_attempt_id, prepared.checkout_attempt_id)
      assert.equal(recovery.readReviewedRecovery(store).record.state, "submitted")
      return { status: 409, body: { ok: false, error: { code: "PRICE_CHANGED",
        message: "One or more product prices have changed. Review the updated prices before continuing." } } }
    } })
  assert.equal(calls, 1)
  assert.equal(result.status, "price_changed")
  assert.equal(result.record.state, "rejected")
  assert.equal(recovery.readReviewedRecovery(store).record.state, "rejected")
})

test("first exact pause response retires only the fresh submission and preserves cart", async () => {
  const store = memory()
  const source = snapshot([variant(id.variant, 90001)])
  const prepared = prepare(source, store).record
  let calls = 0
  const pause = { status: 503, body: { ok: false, error: { code: "CHECKOUT_PAUSED",
    message: "Checkout is temporarily paused. Please try again later." } } }
  const result = await flow.submitPreparedReviewedAttempt({ storage: store, record: prepared,
    snapshot: source.snapshot, account_id: id.account, can_continue: () => true,
    transport: async () => { calls++; return pause } })
  assert.equal(result.status, "checkout_paused")
  assert.equal(calls, 1)
  assert.equal(recovery.readReviewedRecovery(store).record.state, "rejected")
  assert.equal(recovery.retireRejectedReviewedAttempt(store, result.record), "saved")
  assert.equal(recovery.readReviewedRecovery(store).status, "missing")
  const submitted = { ...prepared, state: "submitted" }
  store.setItem(recovery.REVIEWED_RECOVERY_KEY, JSON.stringify(submitted))
  const historical = await flow.recoverReviewedAttempt({ storage: store, record: submitted,
    account_id: id.account, transport: async () => { calls++; return pause } })
  assert.equal(historical.status, "uncertain")
  assert.equal(recovery.readReviewedRecovery(store).record.state, "submitted")
  assert.equal(calls, 2)
})

test("exact submitted replay preserves old money and a stale replay error keeps uncertainty", async () => {
  const store = memory()
  const prepared = prepare(snapshot([item(id.product, 120001, 2)]), store).record
  const submitted = { ...prepared, state: "submitted" }
  assert.equal(recovery.transitionReviewedRecovery(store, prepared, submitted), "saved")
  const stale = await flow.recoverReviewedAttempt({ storage: store, record: submitted,
    account_id: id.account, transport: async (request) => {
      assert.equal(request.items[0].reviewed_unit_amount_kobo, 120001)
      assert.equal(request.items[0].quantity, 2)
      return { status: 409, body: { ok: false, error: { code: "PRICE_CHANGED",
        message: "One or more product prices have changed. Review the updated prices before continuing." } } }
    } })
  assert.equal(stale.status, "uncertain")
  assert.equal(recovery.readReviewedRecovery(store).record.state, "submitted")
  const result = await flow.recoverReviewedAttempt({ storage: store, record: submitted,
    account_id: id.account, transport: async (request) => {
      assert.equal(request.items[0].reviewed_unit_amount_kobo, 120001)
      return { status: 200, body: success(submitted, 240002) }
    } })
  assert.equal(result.status, "initialized")
  assert.equal(result.record.outcome.total_amount_kobo, 240002)
})

test("initialized recovery cannot replace identity, URL or trusted amount", async () => {
  const store = memory()
  const prepared = prepare(snapshot(), store).record
  const submitted = { ...prepared, state: "submitted" }
  assert.equal(recovery.transitionReviewedRecovery(store, prepared, submitted), "saved")
  const initialized = { ...submitted, state: "initialized",
    outcome: recovery.validateReviewedSuccess(success(submitted), submitted) }
  assert.equal(recovery.transitionReviewedRecovery(store, submitted, initialized), "saved")
  for (const edit of [
    (r) => { r.data.order_id = id.product2 },
    (r) => { r.data.reference = "other" },
    (r) => { r.data.authorization_url = "https://checkout.paystack.com/other" },
    (r) => { r.data.total_amount_kobo++ },
    (r) => { r.data.authorization_url = "https://checkout.paystack.com.evil.example/abc" },
  ]) {
    const response = success(initialized); edit(response)
    const result = await flow.recoverReviewedAttempt({ storage: store, record: initialized,
      account_id: id.account, transport: async () => ({ status: 200, body: response }) })
    assert.equal(result.status, "uncertain")
    assert.equal(recovery.readReviewedRecovery(store).record.state, "initialized")
  }
  const replay = success(initialized); replay.data.reused = true
  const good = await flow.recoverReviewedAttempt({ storage: store, record: initialized,
    account_id: id.account, transport: async () => ({ status: 200, body: replay }) })
  assert.equal(good.status, "initialized")
  assert.equal(good.authorization_url, initialized.outcome.authorization_url)
})

test("prepared and confirmed retirement compares exact state, account and bytes", () => {
  const store = memory()
  const prepared = prepare(snapshot(), store).record
  assert.equal(recovery.retirePreparedReviewedAttempt(store, prepared, id.product2), "invalid")
  assert.equal(recovery.retirePreparedReviewedAttempt(store, prepared, id.account), "saved")
  assert.equal(recovery.readReviewedRecovery(store).status, "missing")
  store.setItem(recovery.REVIEWED_RECOVERY_KEY, JSON.stringify({ ...prepared, state: "submitted" }))
  assert.equal(recovery.retirePreparedReviewedAttempt(store, prepared, id.account), "mismatch")
  assert.equal(recovery.readReviewedRecovery(store).record.state, "submitted")
})

test("confirmed reviewed cleanup clears only the matching healthy cart", () => {
  const store = memory()
  const prepared = prepare(snapshot(), store).record
  const submitted = { ...prepared, state: "submitted" }
  const initialized = { ...submitted, state: "initialized",
    outcome: recovery.validateReviewedSuccess(success(submitted), submitted) }
  store.setItem(recovery.REVIEWED_RECOVERY_KEY, JSON.stringify(initialized))
  let clears = 0
  const input = { storage: store, record: initialized, account_id: id.account,
    order_id: id.order, reference: "ref_123", cart_ready: () => true,
    current_fingerprint: () => prepared.identity_only_cart_fingerprint,
    current_continuity: () => prepared.cart_continuity_id,
    clear_cart: () => { clears++; return "applied" }, is_current: () => true }
  assert.equal(cleanup.settleReviewedConfirmedCart({ ...input, account_id: id.product2 }), "mismatch")
  assert.equal(cleanup.settleReviewedConfirmedCart({ ...input, reference: "wrong" }), "mismatch")
  assert.equal(clears, 0)
  assert.equal(cleanup.settleReviewedConfirmedCart(input), "cleared")
  assert.equal(clears, 1)
  assert.equal(recovery.readReviewedRecovery(store).status, "missing")
  assert.equal(cleanup.settleReviewedConfirmedCart(input), "mismatch")
  const changed = memory({ [recovery.REVIEWED_RECOVERY_KEY]: JSON.stringify(initialized) })
  assert.equal(cleanup.settleReviewedConfirmedCart({ ...input, storage: changed,
    current_fingerprint: () => "[]" }), "retained_cart")
  assert.equal(recovery.readReviewedRecovery(changed).status, "missing")
  const failed = memory({ [recovery.REVIEWED_RECOVERY_KEY]: JSON.stringify(initialized) })
  assert.equal(cleanup.settleReviewedConfirmedCart({ ...input, storage: failed,
    clear_cart: () => "persistence-failed" }), "uncertain")
  assert.equal(recovery.readReviewedRecovery(failed).record.state, "confirmed")
  assert.equal(recovery.readReviewedRecovery(failed).record.cleanup.status, "uncertain")
})

test("actual cart verification signal invalidates and republishes Pay evidence", async () => {
  const values = memory()
  const controller = storageLib.createCartPersistStorage({ getStorage: () => values })
  const active = cart.createCartStore({ controller, skipHydration: true })
  const notices = []
  active.subscribeReviewedVerification(() => notices.push(active.getReviewedVerificationRevision()))
  await active.persist.rehydrate()
  const line = model.buildOrdinaryCartItem({ product: { id: id.product,
    name: "Test", price: 1200.01, stock: 10, variant_mode: "none",
    available_stock: 10, has_in_stock_combination: false,
    catalogue_min_amount_kobo: 120001, catalogue_max_amount_kobo: 120001,
    images: [], vendor_id: id.product2 }, quantity: 1 })
  assert.equal(active.getState().addItem(line), "applied")
  const reader = async (items) => new Map(items.map((item) => [item.cartLineId,
    { status: "current", unit_amount_kobo: 120001, stock: 10 }]))
  assert.ok(["applied", "unchanged"].includes(await active.getState().refreshPrices(reader, true)))
  const first = active.getState().getReviewedVerification()
  assert.ok(first)
  assert.equal(await active.getState().refreshPrices(reader, true), "unchanged")
  assert.ok(active.getState().getReviewedVerification().serial > first.serial)
  active.getState().cancelPriceRefresh()
  assert.equal(active.getState().getReviewedVerification(), null)
  assert.ok(notices.length >= 4)
  assert.ok(notices.every((value, index) => index === 0 || value > notices[index - 1]))
})

function textContent(node) {
  if (Array.isArray(node)) return node.map(textContent).join("")
  if (typeof node === "string" || typeof node === "number") return String(node)
  return node && typeof node === "object" ? textContent(node.props?.children) : ""
}
function findNode(node, predicate) {
  if (Array.isArray(node)) return node.map((item) => findNode(item, predicate)).find(Boolean)
  if (!node || typeof node !== "object") return null
  if (predicate(node)) return node
  return findNode(node.props?.children, predicate)
}

async function renderedCheckoutHarness(options = {}) {
  const values = memory()
  const controller = storageLib.createCartPersistStorage({ getStorage: () => values })
  const active = cart.createCartStore({ controller, skipHydration: true })
  await active.persist.rehydrate()
  const line = model.buildOrdinaryCartItem({ product: { id: id.product,
    name: "Test", price: 1200.01, stock: 10, variant_mode: "none",
    available_stock: 10, has_in_stock_combination: false,
    catalogue_min_amount_kobo: 120001, catalogue_max_amount_kobo: 120001,
    images: [], vendor_id: id.product2 }, quantity: 1 })
  assert.equal(active.getState().addItem(line), "applied")
  await active.getState().refreshPrices(async (items) => new Map(items.map((item) => [item.cartLineId,
    { status: "current", unit_amount_kobo: 120001, stock: 10 }])), true)
  const syntheticContinuity = active.getState().cart_continuity_id
  const fixture = options.lines?.length ? snapshot(options.lines,
    { cart_continuity_id: syntheticContinuity }).snapshot : null
  const savedRecord = options.savedRecord?.state === "prepared" && options.lines?.length
    ? { ...options.savedRecord, cart_continuity_id: syntheticContinuity }
    : options.savedRecord
  let syntheticVerified = !options.unverified
  let syntheticRevision = fixture?.verification.serial ?? 0
  let refreshCalls = 0
  const modalStore = options.lines ? {
    getState: () => ({ items: options.lines, cart_continuity_id: syntheticContinuity,
      ensureCartContinuity: () => "applied",
      getReviewedVerification: () => syntheticVerified ? fixture?.verification ?? null : null,
      refreshPrices: async () => {
        refreshCalls++
        const result = options.refreshPromise && refreshCalls >= (options.delayRefreshAfter ?? 1)
          ? await options.refreshPromise : options.refreshResult ?? "unchanged"
        if (result === "unchanged" || result === "applied") {
          syntheticVerified = true
          syntheticRevision++
        }
        return result
      }, cancelPriceRefresh() {} }),
    persist: { hasHydrated: () => true },
    readPersistedCartContinuity: () => ({ items: options.lines,
      cart_continuity_id: syntheticContinuity }),
    getReviewedVerificationRevision: () => syntheticRevision,
  } : active
  const reviewedStore = memory()
  const legacyStore = memory()
  if (options.reviewedRaw !== undefined) reviewedStore.setItem(recovery.REVIEWED_RECOVERY_KEY, options.reviewedRaw)
  if (savedRecord) reviewedStore.setItem(recovery.REVIEWED_RECOVERY_KEY, JSON.stringify(savedRecord))
  if (options.legacyRaw !== undefined) legacyStore.setItem(legacy.CHECKOUT_ATTEMPT_STORAGE_KEY, options.legacyRaw)
  if (options.legacyPendingRaw !== undefined) legacyStore.setItem(legacy.PENDING_CHECKOUT_STORAGE_KEY,
    options.legacyPendingRaw)
  if (options.failReviewedWrite) reviewedStore.failWrite()
  let fetchCalls = 0
  const requests = []
  const destinations = []
  let hookIndex = 0
  let stateIndex = 0
  const hookSlots = []
  const stateSlotIndexes = []
  const effectSlots = []
  let mounted = true
  const states = new Map([
    [0, 3], [1, { shipping_address: options.initialShipping ?? shipping }], [9, id.account],
    [11, savedRecord ? { status: "valid", record: savedRecord } : { status: "missing" }],
    [12, { status: "none" }],
  ])
  const jsx = (type, props) => ({ type, props: props ?? {} })
  const sameDeps = (left, right) => left && right && left.length === right.length &&
    left.every((value, index) => Object.is(value, right[index]))
  const syntheticReact = {
    useState(initial) {
      const index = hookIndex++
      const seedIndex = stateIndex++
      stateSlotIndexes[seedIndex] = index
      if (!(index in hookSlots)) hookSlots[index] = states.has(seedIndex) ? states.get(seedIndex) :
        typeof initial === "function" ? initial() : initial
      return [hookSlots[index], (next) => {
        hookSlots[index] = typeof next === "function" ? next(hookSlots[index]) : next
      }]
    },
    useRef(initial) {
      const index = hookIndex++
      if (!(index in hookSlots)) hookSlots[index] = { current: initial }
      return hookSlots[index]
    },
    useMemo(factory, deps) {
      const index = hookIndex++
      if (!(index in hookSlots) || !sameDeps(hookSlots[index].deps, deps))
        hookSlots[index] = { value: factory(), deps }
      return hookSlots[index].value
    },
    useEffect(callback, deps) { registerEffect(callback, deps) },
    useLayoutEffect(callback, deps) {
      if (options.effects) registerEffect(callback, deps)
      else { hookIndex++; callback() }
    },
    useSyncExternalStore(_subscribe, getSnapshot) { hookIndex++; return getSnapshot() },
  }
  function registerEffect(callback, deps) {
    const index = hookIndex++
    if (!options.effects) return
    const previous = effectSlots[index]
    if (!previous || !sameDeps(previous.deps, deps))
      effectSlots[index] = { callback, deps, cleanup: previous?.cleanup, pending: true }
  }
  function flushEffects() {
    for (const effect of effectSlots) {
      if (!effect?.pending) continue
      effect.cleanup?.()
      effect.cleanup = effect.callback() ?? undefined
      effect.pending = false
    }
  }
  const runtimeStore = {
    ...cart,
    useCartStore: Object.assign((selector) => selector(modalStore.getState()), modalStore),
    getCartHydrationSnapshot: () => true, getServerCartHydrationSnapshot: () => false,
    getCartPersistenceSnapshot: () => ({ status: "healthy" }),
    getServerCartPersistenceSnapshot: () => ({ status: "unchecked" }),
    subscribeToCartHydration: () => () => {}, subscribeToCartPersistence: () => () => {},
    subscribeToReviewedVerification: () => () => {},
    getReviewedVerificationRevision: () => modalStore.getReviewedVerificationRevision(),
    getServerReviewedVerificationRevision: () => 0,
  }
  let currentUser = { id: id.account }
  const authListeners = new Set()
  const supabase = { auth: {
    getSession: async () => ({ data: { session: { user: currentUser, access_token: "synthetic-token" } }, error: null }),
    getUser: async () => options.getUser ? options.getUser(currentUser) :
      ({ data: { user: currentUser }, error: null }),
    onAuthStateChange: (listener) => {
      authListeners.add(listener)
      return { data: { subscription: { unsubscribe: () => authListeners.delete(listener) } } }
    },
  }, from(table) {
    if (table === "customer_addresses") {
      return { select: () => ({ eq: (_column, ownerId) => ({
        order() { return this },
        then(resolve) { return Promise.resolve(options.addresses ? options.addresses(ownerId) :
          { data: [], error: null }).then(resolve) },
      }) }) }
    }
    return { select: () => ({ eq: () => ({ maybeSingle: async () => options.profile ?? ({
      data: { full_name: "Test Customer", phone: "08000000000" }, error: null,
    }) }) }) }
  } }
  const runtimeCoordination = options.locks === undefined ? coordination :
    load("src/lib/reviewed-checkout-coordination.ts", {}, { navigator: { locks: options.locks } })
  const windowListeners = new Map()
  const component = load("src/components/checkout-modal.tsx", {
    react: syntheticReact,
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "fragment" },
    "lucide-react": new Proxy({}, { get: () => "icon" }),
    "@/components/basket-vendors": { useBasketVendors: () => ({}) },
    "@/components/checkout-account-details": { CheckoutAccountDetails: "account-details" },
    "@/components/product-image": { ProductImage: "img" },
    "@/lib/basket-presentation": load("src/lib/basket-presentation.ts"),
    "@/components/ui/button": { Button: "button" },
    "@/components/ui/dialog": { Dialog: "dialog", DialogContent: "content",
      DialogDescription: "description", DialogHeader: "header", DialogTitle: "title" },
    "@/components/ui/input": { Input: "input" }, "@/components/ui/label": { Label: "label" },
    "@/components/ui/scroll-area": { ScrollArea: "scroll" },
    "@/components/ui/separator": { Separator: "separator" },
    "@/lib/public-pricing": pricing, "@/lib/payment-recovery": {
      ...legacy, getPaymentStatus: options.statusPromise
        ? async () => typeof options.statusPromise === "function"
          ? options.statusPromise() : options.statusPromise : legacy.getPaymentStatus,
    },
    "@/lib/reviewed-checkout": reviewed, "@/lib/reviewed-checkout-flow": flow,
    "@/lib/cart-storage": { withCartWriteLock: async (action) =>
      ({ status: "acquired", value: await action() }) },
    "@/lib/reviewed-recovery": recovery,
    "@/lib/reviewed-checkout-coordination": runtimeCoordination,
    "@/lib/nigerian-states": { NIGERIAN_STATES: ["Lagos"] },
    "@/lib/supabase-browser": { createSupabaseBrowserClient: () => supabase },
    "@/lib/store": runtimeStore, "@/lib/utils": { cn: (...values) => values.filter(Boolean).join(" "), getProductImage: images => images[0] ?? "fixture.png" },
  }, {
    window: { localStorage: reviewedStore, sessionStorage: legacyStore,
      addEventListener(name, listener) { windowListeners.set(name, listener) },
      removeEventListener(name, listener) { if (windowListeners.get(name) === listener) windowListeners.delete(name) },
      location: { assign: (url) => destinations.push(url) } },
    process: { env: { NEXT_PUBLIC_CHECKOUT_WEBHOOK_URL: "https://synthetic.example/handle-checkout" } },
    crypto: { randomUUID: () => id.attempt },
    fetch: async (_url, fetchOptions) => { fetchCalls++; const request = JSON.parse(fetchOptions.body)
      requests.push(request)
      assert.equal(Object.keys(request).sort().join(","), "checkout_attempt_id,items,shipping_address")
      if (options.switchAfterFetch) currentUser = { id: id.product2 }
      if (options.throwTransport) throw Error("synthetic timeout")
      return { status: options.status ?? 200,
        json: async () => options.responsePromise ? await options.responsePromise : options.response ?? success({ expected_total_amount_kobo:
          options.savedRecord?.expected_total_amount_kobo ?? fixture?.total_amount_kobo ?? 120001 }) } },
    URLSearchParams, AbortController, queueMicrotask,
  })
  let currentOpen = true
  let currentEntry = id.account
  let currentGate = Boolean(options.lines?.some((line) => line.kind === "variant"))
  let tree
  function render(props = {}) {
    if (!mounted) throw Error("unmounted")
    currentOpen = props.open ?? currentOpen
    currentEntry = props.entryAccountId === undefined ? currentEntry : props.entryAccountId
    currentGate = props.variantCheckoutEnabled ?? currentGate
    hookIndex = 0
    stateIndex = 0
    tree = component.CheckoutModal({ open: currentOpen, onOpenChange(next) { currentOpen = next },
      variantCheckoutEnabled: currentGate,
      entryAccountId: currentEntry })
    flushEffects()
    return tree
  }
  render()
  const pay = findNode(tree, (node) => node.type === "button" &&
    typeof node.props?.onClick === "function" && /^Pay /.test(textContent(node)))
  const recoveryButton = findNode(tree, (node) => node.type === "button" &&
    typeof node.props?.onClick === "function" && textContent(node).includes("Recover original checkout"))
  const dialog = findNode(tree, (node) => node.type === "dialog")
  if (!options.savedRecord) assert.ok(pay)
  return { pay, recoveryButton, dialog, active, reviewedStore, legacyStore, destinations,
    requests, tree, getFetchCalls: () => fetchCalls,
    getRefreshCalls: () => refreshCalls, render,
    mutateLines(next) { options.lines = next; syntheticRevision++ },
    bumpVerification() { syntheticRevision++ },
    emitAuth(user) { currentUser = user; for (const listener of authListeners)
      listener("SIGNED_IN", user ? { user } : null) },
    emitStorage(key = recovery.REVIEWED_RECOVERY_KEY) { windowListeners.get("storage")?.({ key }) },
    unmount() { mounted = false; for (const effect of effectSlots) effect?.cleanup?.() },
    states: hookSlots, stateByIndex: (index) => hookSlots[stateSlotIndexes[index]] }
}

test("mocked modal Pay callback submits the displayed reviewed amount once", async () => {
  const harness = await renderedCheckoutHarness()
  assert.match(textContent(harness.pay), /Pay .*1,200\.01/u)
  await Promise.all([harness.pay.props.onClick(), harness.pay.props.onClick()])
  assert.equal(harness.getFetchCalls(), 1)
  assert.equal(recovery.readReviewedRecovery(harness.reviewedStore).record.state, "initialized")
  assert.equal(harness.destinations[0], "https://checkout.paystack.com/abc")
})

test("mocked summary and Pay request share exact variant, mixed and one-kobo money", async () => {
  for (const lines of [
    [variant(id.variant, 140025)],
    [variant(id.variant, 90001)],
    [variant(id.variant, 120001)],
    [variant(id.variant, 120001), variant(id.variant2, 90001)],
    [item(id.product2, 1), variant(id.variant, 90001)],
  ]) {
    const expected = snapshot(lines).snapshot
    const harness = await renderedCheckoutHarness({ lines })
    const copy = textContent(harness.tree)
    assert.ok(copy.includes(pricing.formatPublicKobo(expected.total_amount_kobo)))
    await harness.pay.props.onClick()
    assert.equal(harness.getFetchCalls(), 1)
    assert.equal(harness.destinations[0], "https://checkout.paystack.com/abc")
    assert.equal(harness.requests[0].items.length, expected.lines.length)
    for (const line of expected.lines) {
      assert.match(copy, new RegExp(line.name))
      const sent = harness.requests[0].items.find((item) => item.product_id === line.product_id &&
        item.product_variant_id === line.product_variant_id)
      assert.equal(sent.reviewed_unit_amount_kobo, line.unit_amount_kobo)
      assert.equal(sent.quantity, line.quantity)
      if (line.product_variant_id) assert.equal(sent.product_variant_id, line.product_variant_id)
    }
  }
})

test("obsolete rendered Pay callback cannot submit after a cart mutation", async () => {
  const harness = await renderedCheckoutHarness()
  assert.equal(harness.active.getState().updateQuantity(`ordinary:${id.product}`, 2), "applied")
  await harness.pay.props.onClick()
  assert.equal(harness.getFetchCalls(), 0)
  assert.equal(harness.reviewedStore.getItem(recovery.REVIEWED_RECOVERY_KEY), null)
})

test("mocked Pay callback fails closed before transport for unsafe storage", async () => {
  for (const options of [{ reviewedRaw: "{" }, { legacyRaw: "" }, { failReviewedWrite: true }]) {
    const harness = await renderedCheckoutHarness(options)
    await harness.pay.props.onClick()
    assert.equal(harness.getFetchCalls(), 0)
    assert.equal(harness.destinations.length, 0)
  }
})

test("mocked Pay callback preserves uncertainty and blocks unsafe redirects", async () => {
  const malformedAmount = success({ expected_total_amount_kobo: 120001 }, 120002)
  const wrongAttempt = success({ expected_total_amount_kobo: 120001 })
  wrongAttempt.data.checkout_attempt_id = id.product2
  const unsafeUrl = success({ expected_total_amount_kobo: 120001 })
  unsafeUrl.data.authorization_url = "https://checkout.paystack.com.evil.example/abc"
  for (const response of [malformedAmount, wrongAttempt, unsafeUrl]) {
    const harness = await renderedCheckoutHarness({ response })
    await harness.pay.props.onClick()
    assert.equal(harness.getFetchCalls(), 1)
    assert.equal(harness.destinations.length, 0)
    assert.equal(recovery.readReviewedRecovery(harness.reviewedStore).record.state, "submitted")
  }
  const switched = await renderedCheckoutHarness({ switchAfterFetch: true })
  await switched.pay.props.onClick()
  assert.equal(switched.getFetchCalls(), 1)
  assert.equal(switched.destinations.length, 0)
  assert.equal(recovery.readReviewedRecovery(switched.reviewedStore).record.state, "initialized")
})

test("fresh exact PRICE_CHANGED retires only its rejected record without a retry", async () => {
  const harness = await renderedCheckoutHarness({ status: 409, response: { ok: false,
    error: { code: "PRICE_CHANGED", message:
      "One or more product prices have changed. Review the updated prices before continuing." } } })
  await harness.pay.props.onClick()
  assert.equal(harness.getFetchCalls(), 1)
  assert.equal(harness.destinations.length, 0)
  assert.equal(recovery.readReviewedRecovery(harness.reviewedStore).status, "missing")
})

test("account switch after stale-price submission preserves the original rejected evidence", async () => {
  const harness = await renderedCheckoutHarness({ switchAfterFetch: true, status: 409,
    response: { ok: false, error: { code: "PRICE_CHANGED", message:
      "One or more product prices have changed. Review the updated prices before continuing." } } })
  await harness.pay.props.onClick()
  assert.equal(harness.getFetchCalls(), 1)
  assert.equal(harness.destinations.length, 0)
  assert.equal(recovery.readReviewedRecovery(harness.reviewedStore).record.state, "rejected")
})

test("mocked recovery callback replays saved request with an empty current cart", async () => {
  const prepared = prepare().record
  const submitted = { ...prepared, state: "submitted" }
  const harness = await renderedCheckoutHarness({ lines: [], savedRecord: submitted })
  assert.ok(harness.recoveryButton)
  await harness.recoveryButton.props.onClick()
  assert.equal(harness.getFetchCalls(), 1)
  assert.equal(harness.requests[0].items[0].reviewed_unit_amount_kobo, 120001)
  assert.equal(harness.destinations[0], "https://checkout.paystack.com/abc")
  assert.equal(recovery.readReviewedRecovery(harness.reviewedStore).record.state, "initialized")
})

test("two local controller instances cannot prepare a second attempt over stored evidence", async () => {
  const store = memory()
  let calls = 0
  let release
  const pending = new Promise((resolve) => { release = resolve })
  const deps = { reviewed_storage: store, legacy_storage: memory(),
    transport: async () => { calls++; return pending } }
  const first = recovery.createReviewedSubmissionController(deps)
  const second = recovery.createReviewedSubmissionController(deps)
  const source = snapshot().snapshot
  const one = first.submit({ snapshot: source, account_id: id.account, attempt_id: id.attempt })
  const two = await second.submit({ snapshot: source, account_id: id.account, attempt_id: id.product2 })
  assert.equal(two.status, "recovery_required")
  assert.equal(calls, 1)
  release({ status: 200, body: success(recovery.readReviewedRecovery(store).record) })
  assert.equal((await one).status, "initialized")
})

test("confirmed cleanup defers when cart storage or account lifecycle is unsafe", () => {
  const source = prepare().record
  const submitted = { ...source, state: "submitted" }
  const initialized = { ...submitted, state: "initialized",
    outcome: recovery.validateReviewedSuccess(success(submitted), submitted) }
  const initialRaw = JSON.stringify(initialized)
  for (const changes of [
    { cart_ready: () => false },
    { current_fingerprint: () => null },
    { is_current: () => false },
  ]) {
    const store = memory({ [recovery.REVIEWED_RECOVERY_KEY]: initialRaw })
    let clears = 0
    const result = cleanup.settleReviewedConfirmedCart({ storage: store,
      record: initialized, account_id: id.account, order_id: id.order, reference: "ref_123",
      cart_ready: () => true, current_fingerprint: () => source.identity_only_cart_fingerprint,
      current_continuity: () => source.cart_continuity_id,
      clear_cart: () => { clears++; return "applied" }, is_current: () => true, ...changes })
    assert.ok(["deferred", "mismatch"].includes(result))
    assert.equal(clears, 0)
    assert.equal(recovery.readReviewedRecovery(store).status, "valid")
  }
})

async function waitForSyntheticTransport(harness) {
  for (let count = 0; count < 30 && harness.getFetchCalls() === 0; count++) {
    await new Promise((resolve) => setImmediate(resolve))
  }
  assert.equal(harness.getFetchCalls(), 1)
}

test("VP-E4C.1 diagnostic 1: late success after close and reopen cannot redirect", async () => {
  let release
  const responsePromise = new Promise((resolve) => { release = resolve })
  const harness = await renderedCheckoutHarness({ responsePromise })
  const pending = harness.pay.props.onClick()
  await waitForSyntheticTransport(harness)
  harness.dialog.props.onOpenChange(false)
  harness.dialog.props.onOpenChange(true)
  release(success({ expected_total_amount_kobo: 120001 }))
  await pending
  assert.equal(recovery.readReviewedRecovery(harness.reviewedStore).record.state, "initialized")
  assert.equal(harness.getFetchCalls(), 1)
  assert.equal(harness.destinations.length, 0)
})

test("VP-E4C.1 diagnostic 2: old rendered Pay cannot submit after close and reopen", async () => {
  const harness = await renderedCheckoutHarness()
  const oldPay = harness.pay.props.onClick
  harness.dialog.props.onOpenChange(false)
  harness.dialog.props.onOpenChange(true)
  await oldPay()
  assert.equal(harness.getFetchCalls(), 0)
})

test("VP-E4C.1 diagnostic 3: unsafe new-attempt destination remains submitted", async () => {
  const unsafe = success({ expected_total_amount_kobo: 120001 })
  unsafe.data.authorization_url = "https://checkout.paystack.com.evil.example/abc"
  const harness = await renderedCheckoutHarness({ response: unsafe })
  await harness.pay.props.onClick()
  assert.equal(harness.getFetchCalls(), 1)
  assert.equal(harness.destinations.length, 0)
  assert.equal(recovery.readReviewedRecovery(harness.reviewedStore).record.state, "submitted")
})

test("VP-E4C.1 diagnostic 4: submitted recovery shows original amount with empty cart", async () => {
  const prepared = prepare().record
  const submitted = { ...prepared, state: "submitted" }
  const harness = await renderedCheckoutHarness({ lines: [], savedRecord: submitted })
  assert.ok(harness.recoveryButton)
  assert.match(textContent(harness.tree), /1,200\.01/u)
})

test("VP-E4C.1 diagnostic 5: failed retirement never clears replacement cart again", () => {
  const store = memory()
  const prepared = prepare(snapshot(), store).record
  const submitted = { ...prepared, state: "submitted" }
  const initialized = { ...submitted, state: "initialized",
    outcome: recovery.validateReviewedSuccess(success(submitted), submitted) }
  store.setItem(recovery.REVIEWED_RECOVERY_KEY, JSON.stringify(initialized))
  let clears = 0
  const input = { storage: store, record: initialized, account_id: id.account,
    order_id: id.order, reference: "ref_123", cart_ready: () => true,
    current_fingerprint: () => prepared.identity_only_cart_fingerprint,
    current_continuity: () => prepared.cart_continuity_id,
    clear_cart: () => { clears++; return "applied" }, is_current: () => true }
  store.failRemove()
  cleanup.settleReviewedConfirmedCart(input)
  assert.equal(clears, 1)
  store.allowRemove()
  const current = recovery.readReviewedRecovery(store).record
  cleanup.settleReviewedConfirmedCart({ ...input, record: current })
  assert.equal(clears, 1)
})

test("VP-E4C.1 diagnostic 6: explicit price verification control is present", async () => {
  const harness = await renderedCheckoutHarness({ lines: [item()], unverified: true })
  assert.ok(findNode(harness.tree, (node) => node.type === "button" &&
    textContent(node).includes("Verify current prices")))
})

test("rendered callbacks lose authority across parent open cycles, gate cycles and unmount", async () => {
  for (const change of [
    (h) => { h.render({ open: false }); h.render({ open: true }) },
    (h) => { h.render({ variantCheckoutEnabled: true }); h.render({ variantCheckoutEnabled: false }) },
    (h) => h.unmount(),
  ]) {
    const harness = await renderedCheckoutHarness({ lines: [item()], effects: true })
    const oldPay = harness.pay.props.onClick
    change(harness)
    await oldPay()
    assert.equal(harness.getFetchCalls(), 0)
  }
})

test("submitted outcome persists after component unmount without navigating", async () => {
  let release
  const responsePromise = new Promise((resolve) => { release = resolve })
  const harness = await renderedCheckoutHarness({ lines: [item()], effects: true, responsePromise })
  const pending = harness.pay.props.onClick()
  await waitForSyntheticTransport(harness)
  harness.unmount()
  release(success({ expected_total_amount_kobo: 120001 }))
  await pending
  assert.equal(recovery.readReviewedRecovery(harness.reviewedStore).record.state, "initialized")
  assert.equal(harness.destinations.length, 0)
})

test("old Pay and recovery callbacks cannot cross account A-B-A lifecycle", async () => {
  const payHarness = await renderedCheckoutHarness({ lines: [item()], effects: true })
  const oldPay = payHarness.pay.props.onClick
  payHarness.emitAuth({ id: id.product2 })
  payHarness.emitAuth({ id: id.account })
  await oldPay()
  assert.equal(payHarness.getFetchCalls(), 0)
  const prepared = prepare().record
  const recoveryHarness = await renderedCheckoutHarness({ savedRecord: { ...prepared, state: "submitted" }, effects: true })
  const oldRecover = recoveryHarness.recoveryButton.props.onClick
  recoveryHarness.emitAuth({ id: id.product2 })
  recoveryHarness.emitAuth({ id: id.account })
  await oldRecover()
  assert.equal(recoveryHarness.getFetchCalls(), 0)
})

test("confirmed cleanup is never repeated from started or old-format evidence", () => {
  const prepared = prepare().record
  const submitted = { ...prepared, state: "submitted" }
  const initialized = { ...submitted, state: "initialized",
    outcome: recovery.validateReviewedSuccess(success(submitted), submitted) }
  for (const disposition of ["started", "uncertain", null]) {
    const confirmed = { ...initialized, state: "confirmed", order_id: id.order,
      reference: "ref_123", ...(disposition && { cleanup: { status: disposition } }) }
    delete confirmed.outcome
    const store = memory({ [recovery.REVIEWED_RECOVERY_KEY]: JSON.stringify(confirmed) })
    let clears = 0
    assert.equal(cleanup.settleReviewedConfirmedCart({ storage: store, record: confirmed,
      account_id: id.account, order_id: id.order, reference: "ref_123",
      cart_ready: () => true, current_fingerprint: () => prepared.identity_only_cart_fingerprint,
      current_continuity: () => prepared.cart_continuity_id,
      clear_cart: () => { clears++; return "applied" }, is_current: () => true }), "uncertain")
    assert.equal(clears, 0)
    assert.equal(recovery.readReviewedRecovery(store).status, "valid")
  }
})

test("cleanup marker write failure and post-clear write failure never authorize another clear", () => {
  const prepared = prepare().record
  const submitted = { ...prepared, state: "submitted" }
  const initialized = { ...submitted, state: "initialized",
    outcome: recovery.validateReviewedSuccess(success(submitted), submitted) }
  const base = { record: initialized, account_id: id.account, order_id: id.order,
    reference: "ref_123", cart_ready: () => true,
    current_fingerprint: () => prepared.identity_only_cart_fingerprint, is_current: () => true }
  base.current_continuity = () => prepared.cart_continuity_id
  for (const failAt of [2, 3]) {
    const store = memory({ [recovery.REVIEWED_RECOVERY_KEY]: JSON.stringify(initialized) })
    let writes = 0
    let clears = 0
    const guarded = { ...store, setItem(key, value) {
      writes++
      if (writes === failAt) throw Error("synthetic write failure")
      store.setItem(key, value)
    } }
    const input = { ...base, storage: guarded,
      clear_cart: () => { clears++; return "applied" } }
    const first = cleanup.settleReviewedConfirmedCart(input)
    assert.equal(first, failAt === 2 ? "deferred" : "cleared_unretired")
    assert.equal(clears, failAt === 2 ? 0 : 1)
    const remaining = recovery.readReviewedRecovery(guarded)
    assert.equal(remaining.status, "valid")
    assert.equal(remaining.record.cleanup.status, failAt === 2 ? "pending" : "started")
    cleanup.settleReviewedConfirmedCart({ ...input, record: remaining.record })
    assert.equal(clears, failAt === 2 ? 1 : 1)
  }
})

test("provider policy is identical for new, prepared and submitted attempts", async () => {
  const urls = ["https://checkout.paystack.com/abc", "https://evil.example/abc",
    "https://checkout.paystack.com.evil.example/abc", "https://checkout.paystack.com:444/abc",
    "https://user:pass@checkout.paystack.com/abc"]
  for (const url of urls) {
    const expected = url === urls[0] ? "initialized" : "submitted"
    const transport = async () => {
      const body = success(prepared)
      body.data.authorization_url = url
      return { status: 200, body }
    }
    const prepared = prepare().record
    const newStorage = memory()
    const controller = recovery.createReviewedSubmissionController({ reviewed_storage: newStorage,
      legacy_storage: memory(), transport })
    await controller.submit({ snapshot: snapshot().snapshot, account_id: id.account,
      attempt_id: id.attempt, can_submit: () => true })
    assert.equal(recovery.readReviewedRecovery(newStorage).record.state, expected)
    const preparedStorage = memory({ [recovery.REVIEWED_RECOVERY_KEY]: JSON.stringify(prepared) })
    await flow.submitPreparedReviewedAttempt({ storage: preparedStorage, record: prepared,
      snapshot: snapshot().snapshot, account_id: id.account, transport, can_continue: () => true })
    assert.equal(recovery.readReviewedRecovery(preparedStorage).record.state, expected)
    const submitted = { ...prepared, state: "submitted" }
    const replayStorage = memory({ [recovery.REVIEWED_RECOVERY_KEY]: JSON.stringify(submitted) })
    await flow.recoverReviewedAttempt({ storage: replayStorage, record: submitted,
      account_id: id.account, transport, can_continue: () => true })
    assert.equal(recovery.readReviewedRecovery(replayStorage).record.state, expected)
  }
})

test("cart mutation generation changes on deliberate edits and hydration, not price reconciliation", async () => {
  const values = memory()
  const controller = storageLib.createCartPersistStorage({ getStorage: () => values })
  const active = cart.createCartStore({ controller, skipHydration: true })
  const beforeHydration = active.getCartMutationGeneration()
  await active.persist.rehydrate()
  assert.ok(active.getCartMutationGeneration() > beforeHydration)
  const line = model.buildOrdinaryCartItem({ product: { id: id.product,
    name: "Test", price: 1200.01, stock: 10, variant_mode: "none",
    available_stock: 10, has_in_stock_combination: false,
    catalogue_min_amount_kobo: 120001, catalogue_max_amount_kobo: 120001,
    images: [], vendor_id: id.product2 }, quantity: 1 })
  assert.equal(active.getState().addItem(line), "applied")
  const afterAdd = active.getCartMutationGeneration()
  assert.ok(afterAdd > beforeHydration)
  await active.getState().refreshPrices(async (items) => new Map(items.map((entry) =>
    [entry.cartLineId, { status: "current", unit_amount_kobo: 120002, stock: 10 }])), true)
  assert.equal(active.getCartMutationGeneration(), afterAdd)
  assert.ok(active.readCartForAutomaticCleanup())
  values.setItem(storageLib.CART_STORAGE_KEY, "{corrupt")
  assert.equal(active.readCartForAutomaticCleanup(), null)
  assert.equal(controller.health.getSnapshot().status, "corrupt")
})

test("delayed address response cannot expose prior account after A-B-A ownership changes", async () => {
  let releaseA
  const pendingA = new Promise((resolve) => { releaseA = resolve })
  const addressA = { id: "address-a", label: "A home", address: "Old account street",
    city: "Lagos", state: "Lagos", is_default: true }
  const harness = await renderedCheckoutHarness({ lines: [item()], effects: true,
    initialShipping: { address: "", city: "", state: "" },
    addresses: (ownerId) => ownerId === id.account ? pendingA : { data: [], error: null } })
  await new Promise((resolve) => setImmediate(resolve))
  harness.emitAuth({ id: id.product2 })
  harness.render({ entryAccountId: id.product2 })
  harness.emitAuth({ id: id.account })
  harness.render({ entryAccountId: id.account })
  releaseA({ data: [addressA], error: null })
  await new Promise((resolve) => setImmediate(resolve))
  const tree = harness.render()
  assert.doesNotMatch(textContent(tree), /Old account street/u)
  assert.equal(harness.getFetchCalls(), 0)
})

test("a delayed default address cannot replace a newer manual delivery edit", async () => {
  let release
  const delayed = new Promise((resolve) => { release = resolve })
  const harness = await renderedCheckoutHarness({ lines: [item()], effects: true,
    initialShipping: { address: "", city: "", state: "" }, addresses: () => delayed })
  await new Promise((resolve) => setImmediate(resolve))
  const back = findNode(harness.tree, (node) => node.type === "button" &&
    textContent(node).includes("Back"))
  back.props.onClick()
  const delivery = harness.render()
  const city = findNode(delivery, (node) => node.type === "input" && node.props?.id === "city")
  assert.ok(city)
  city.props.onChange({ target: { value: "New manual city" } })
  release({ data: [{ id: "default-a", label: "Home", address: "Default street",
    city: "Old city", state: "Lagos", is_default: true }], error: null })
  await new Promise((resolve) => setImmediate(resolve))
  const after = harness.render()
  const currentCity = findNode(after, (node) => node.type === "input" && node.props?.id === "city")
  assert.equal(currentCity.props.value, "New manual city")
})

test("explicit price verification refreshes a current Pay snapshot only after success", async () => {
  for (const refreshResult of ["unchanged", "failed", "stale"]) {
    const harness = await renderedCheckoutHarness({ lines: [item()], unverified: true,
      refreshResult })
    const oldPay = harness.pay.props.onClick
    const verify = findNode(harness.tree, (node) => node.type === "button" &&
      textContent(node).includes("Verify current prices"))
    assert.ok(verify)
    verify.props.onClick()
    assert.equal(harness.getRefreshCalls(), 1)
    await oldPay()
    assert.equal(harness.getFetchCalls(), 0)
    const currentTree = harness.render()
    const currentPay = findNode(currentTree, (node) => node.type === "button" &&
      /^Pay /.test(textContent(node)))
    assert.equal(currentPay.props.disabled, refreshResult !== "unchanged")
    if (refreshResult === "unchanged") {
      await currentPay.props.onClick()
      assert.equal(harness.getFetchCalls(), 1)
    }
  }
})

test("late PRICE_CHANGED after close and reopen preserves rejection without stale refresh", async () => {
  let release
  const responsePromise = new Promise((resolve) => { release = resolve })
  const harness = await renderedCheckoutHarness({ lines: [item()], effects: true,
    status: 409, responsePromise })
  const pending = harness.pay.props.onClick()
  await waitForSyntheticTransport(harness)
  const priorRefreshes = harness.getRefreshCalls()
  harness.dialog.props.onOpenChange(false)
  harness.dialog.props.onOpenChange(true)
  release({ ok: false, error: { code: "PRICE_CHANGED", message:
    "One or more product prices have changed. Review the updated prices before continuing." } })
  await pending
  assert.equal(recovery.readReviewedRecovery(harness.reviewedStore).record.state, "rejected")
  assert.equal(harness.getRefreshCalls(), priorRefreshes)
  assert.equal(harness.destinations.length, 0)
})

test("initial account verification arriving after a newer auth event cannot restore old owner", async () => {
  let releaseA
  const pendingA = new Promise((resolve) => { releaseA = resolve })
  let calls = 0
  const harness = await renderedCheckoutHarness({ lines: [item()], effects: true,
    getUser: (current) => ++calls === 1 ? pendingA :
      { data: { user: current }, error: null } })
  harness.emitAuth({ id: id.product2 })
  harness.render({ entryAccountId: id.product2 })
  harness.render()
  await new Promise((resolve) => setImmediate(resolve))
  releaseA({ data: { user: { id: id.account } }, error: null })
  await new Promise((resolve) => setImmediate(resolve))
  harness.render()
  assert.notEqual(harness.stateByIndex(9), id.account)
  assert.equal(harness.getFetchCalls(), 0)
})

async function paymentReturnHarness(options = {}) {
  const prepared = prepare().record
  const submitted = { ...prepared, state: "submitted" }
  const initialized = { ...submitted, state: "initialized",
    outcome: recovery.validateReviewedSuccess(success(submitted), submitted) }
  const storage = memory({ [recovery.REVIEWED_RECOVERY_KEY]: JSON.stringify(initialized) })
  const listeners = new Set()
  let resolveSecondUser
  const secondUser = new Promise((resolve) => { resolveSecondUser = resolve })
  let userReads = 0
  let cartGeneration = 1
  let cartContinuity = prepared.cart_continuity_id
  let clearCount = 0
  let cartItems = [item()]
  let cartHydrated = options.hydrated !== false
  let callbackOrder = id.order
  let callbackReference = "ref_123"
  let statusReads = 0
  let releaseStatus
  const delayedStatus = new Promise((resolve) => { releaseStatus = resolve })
  const pollTimers = []
  const supabase = { auth: {
    onAuthStateChange(listener) {
      listeners.add(listener)
      return { data: { subscription: { unsubscribe: () => listeners.delete(listener) } } }
    },
    getUser: async () => {
      userReads++
      return userReads === 2 ? secondUser : { data: { user: { id: id.account } }, error: null }
    },
  } }
  const hooks = []
  const effects = []
  let cursor = 0
  const same = (a, b) => a && b && a.length === b.length && a.every((value, index) => Object.is(value, b[index]))
  const react = {
    useState(initial) {
      const index = cursor++
      if (!(index in hooks)) hooks[index] = typeof initial === "function" ? initial() : initial
      return [hooks[index], (next) => { hooks[index] = typeof next === "function" ? next(hooks[index]) : next }]
    },
    useRef(initial) {
      const index = cursor++
      if (!(index in hooks)) hooks[index] = { current: initial }
      return hooks[index]
    },
    useEffect(callback, deps) {
      const index = cursor++
      if (!effects[index] || !same(effects[index].deps, deps))
        effects[index] = { callback, deps, cleanup: effects[index]?.cleanup, pending: true }
    },
    useSyncExternalStore(_subscribe, snapshot) { cursor++; return snapshot() },
  }
  const store = Object.assign((selector) => selector({ clearCart: () => {
    clearCount++
    cartGeneration++
    cartItems = []
    cartContinuity = crypto.randomUUID()
    return "applied"
  } }), {
    persist: { hasHydrated: () => cartHydrated, rehydrate: async () => {} },
    getState: () => ({ items: cartItems, cart_continuity_id: cartContinuity }),
    getCartMutationGeneration: () => cartGeneration,
    readCartForAutomaticCleanup: () => cartItems,
    readPersistedCartContinuity: () => ({ items: cartItems,
      cart_continuity_id: cartContinuity }),
    clearCartUnderWriteLock: (expected) => {
      if (expected !== cartContinuity) return "blocked"
      clearCount++
      cartGeneration++
      cartItems = []
      cartContinuity = crypto.randomUUID()
      return "applied"
    },
  })
  const jsx = (type, props) => ({ type, props: props ?? {} })
  const runtimeCoordination = options.locks === undefined ? coordination :
    load("src/lib/reviewed-checkout-coordination.ts", {}, { navigator: { locks: options.locks } })
  const page = load("src/app/(store)/payment-success/page.tsx", {
    react, "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "fragment" },
    "next/navigation": { useSearchParams: () => new URLSearchParams({ order: callbackOrder,
      reference: callbackReference }) },
    "next/link": "link", "canvas-confetti": () => {},
    "framer-motion": { motion: { div: "motion.div" } },
    "lucide-react": { Check: "icon", CircleHelp: "icon", Clock3: "icon", Loader2: "icon", RefreshCw: "icon" },
    "@/components/ui/button": { Button: "button" },
    "@/lib/supabase-browser": { createSupabaseBrowserClient: () => supabase },
    "@/lib/reviewed-recovery": recovery,
    "@/lib/reviewed-checkout-coordination": runtimeCoordination,
    "@/lib/cart-storage": { withCartWriteLock: async (action) =>
      ({ status: "acquired", value: await action() }) },
    "@/lib/reviewed-payment-cleanup": cleanup,
    "@/lib/payment-recovery": { ...legacy, getPaymentStatus: async () => {
      statusReads++
      if (options.initialStatus && statusReads === 1) return { status: options.initialStatus }
      if (options.pollFirst && statusReads === 1) return { status: "processing", retry_after_ms: 3000 }
      return options.delayStatus ? delayedStatus : { status: "confirmed" }
    } },
    "@/lib/store": {
      useCartStore: store,
      getCartHydrationSnapshot: () => cartHydrated, getServerCartHydrationSnapshot: () => false,
      getCartPersistenceSnapshot: () => ({ status: "healthy" }),
      getServerCartPersistenceSnapshot: () => ({ status: "unchecked" }),
      subscribeToCartHydration: () => () => {}, subscribeToCartPersistence: () => () => {},
    },
  }, { window: { localStorage: storage }, AbortController, DOMException,
    setTimeout: (callback) => { pollTimers.push(callback); return pollTimers.length },
    clearTimeout: () => {}, URLSearchParams })
  function render() {
    cursor = 0
    const content = page.default().props.children.type
    const tree = content()
    for (const effect of effects) {
      if (!effect?.pending) continue
      effect.cleanup?.()
      effect.cleanup = effect.callback() ?? undefined
      effect.pending = false
    }
    return tree
  }
  render()
  for (const listener of listeners) listener("INITIAL_SESSION", { user: { id: id.account } })
  render()
  if (options.delayStatus) return { render, releaseStatus, getStatusReads: () => statusReads,
    getUserReads: () => userReads,
    getCart: () => cartItems, getClearCount: () => clearCount, storage,
    replaceIdenticalCart() { cartGeneration++; cartItems = []; cartGeneration++; cartItems = [item()]; cartContinuity = crypto.randomUUID() },
    resolveSecondUser,
    setCart(next) { cartGeneration++; cartItems = next; cartContinuity = crypto.randomUUID() },
    setPrice(amount) { cartItems = [item(id.product, amount)] },
    hydrate() { cartGeneration += 2; cartHydrated = true },
    emitAuth(user) { for (const listener of listeners) listener("SIGNED_IN", user ? { user } : null) },
    setCallback(order, reference) { callbackOrder = order; callbackReference = reference },
    runPoll() { const poll = pollTimers.shift(); assert.ok(poll); poll() },
    getGeneration: () => cartGeneration }
  await new Promise((resolve) => setImmediate(resolve))
  render()
  for (let count = 0; count < 10 && userReads < 2; count++)
    await new Promise((resolve) => setImmediate(resolve))
  assert.equal(userReads, 2)
  return { render, resolveSecondUser,
    emitAuth(user) { for (const listener of listeners) listener("SIGNED_IN", user ? { user } : null) },
    mutateCart() { cartGeneration++; cartItems = [item(id.product2)]; cartContinuity = crypto.randomUUID() },
    getClearCount: () => clearCount, storage }
}

test("payment return ignores a delayed second account check after auth or cart supersession", async () => {
  for (const [supersede, expectedEvidence] of [
    [(h) => { h.emitAuth({ id: id.product2 }); h.emitAuth({ id: id.account }) }, "initialized"],
    [(h) => { h.mutateCart() }, "missing"],
  ]) {
    const harness = await paymentReturnHarness()
    supersede(harness)
    harness.resolveSecondUser({ data: { user: { id: id.account } }, error: null })
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(harness.getClearCount(), 0)
    const evidence = recovery.readReviewedRecovery(harness.storage)
    assert.equal(expectedEvidence === "missing" ? evidence.status : evidence.record.state,
      expectedEvidence)
  }
})

test("old Pay loses authority through checkout step and shipping A-B-A edits", async () => {
  const harness = await renderedCheckoutHarness({ lines: [item()], effects: true })
  const oldPay = harness.pay.props.onClick
  const back = findNode(harness.tree, (node) => node.type === "button" && textContent(node).includes("Back"))
  back.props.onClick()
  let tree = harness.render()
  let city = findNode(tree, (node) => node.type === "input" && node.props?.id === "city")
  city.props.onChange({ target: { value: "Abuja" } })
  tree = harness.render()
  city = findNode(tree, (node) => node.type === "input" && node.props?.id === "city")
  city.props.onChange({ target: { value: "Lagos" } })
  tree = harness.render()
  const continueButton = findNode(tree, (node) => node.type === "button" && textContent(node).includes("Continue"))
  continueButton.props.onClick()
  harness.render()
  await oldPay()
  assert.equal(harness.getFetchCalls(), 0)
})

test("old recovery and delayed replay cannot navigate after close and reopen", async () => {
  const prepared = prepare().record
  const submitted = { ...prepared, state: "submitted" }
  const stale = await renderedCheckoutHarness({ savedRecord: submitted })
  const oldRecover = stale.recoveryButton.props.onClick
  stale.dialog.props.onOpenChange(false)
  stale.dialog.props.onOpenChange(true)
  await oldRecover()
  assert.equal(stale.getFetchCalls(), 0)
  let release
  const responsePromise = new Promise((resolve) => { release = resolve })
  const pendingHarness = await renderedCheckoutHarness({ savedRecord: submitted, responsePromise })
  const pending = pendingHarness.recoveryButton.props.onClick()
  await waitForSyntheticTransport(pendingHarness)
  pendingHarness.dialog.props.onOpenChange(false)
  pendingHarness.dialog.props.onOpenChange(true)
  release(success(submitted))
  await pending
  assert.equal(recovery.readReviewedRecovery(pendingHarness.reviewedStore).record.state, "initialized")
  assert.equal(pendingHarness.destinations.length, 0)
})

test("delayed initialized status cannot navigate a reopened checkout", async () => {
  const prepared = prepare().record
  const submitted = { ...prepared, state: "submitted" }
  const initialized = { ...submitted, state: "initialized",
    outcome: recovery.validateReviewedSuccess(success(submitted), submitted) }
  let release
  const statusPromise = new Promise((resolve) => { release = resolve })
  const harness = await renderedCheckoutHarness({ savedRecord: initialized, statusPromise })
  const statusButton = findNode(harness.tree, (node) => node.type === "button" &&
    textContent(node).includes("Check or resume existing payment"))
  assert.ok(statusButton)
  const pending = statusButton.props.onClick()
  await new Promise((resolve) => setImmediate(resolve))
  harness.dialog.props.onOpenChange(false)
  harness.dialog.props.onOpenChange(true)
  release({ status: "confirmed" })
  await pending
  assert.equal(harness.destinations.length, 0)
  assert.equal(harness.getFetchCalls(), 0)
})

test("prepared discard cannot remove evidence during a competing submission", async () => {
  const prepared = prepare().record
  let release
  const responsePromise = new Promise((resolve) => { release = resolve })
  const harness = await renderedCheckoutHarness({ lines: [item()], savedRecord: prepared,
    responsePromise })
  const discard = findNode(harness.tree, (node) => node.type === "button" &&
    textContent(node).includes("Discard unsubmitted checkout"))
  assert.ok(discard)
  const pending = harness.pay.props.onClick()
  await waitForSyntheticTransport(harness)
  await discard.props.onClick()
  assert.equal(recovery.readReviewedRecovery(harness.reviewedStore).record.state, "submitted")
  release(success(prepared))
  await pending
  assert.equal(recovery.readReviewedRecovery(harness.reviewedStore).record.state, "initialized")
})

test("saved-address callback from the former account cannot restore its shipping", async () => {
  const harness = await renderedCheckoutHarness({ lines: [item()], effects: true,
    addresses: () => ({ data: [{ id: "old-address", label: "Home",
      address: "Former owner street", city: "Lagos", state: "Lagos", is_default: false }],
      error: null }) })
  await new Promise((resolve) => setImmediate(resolve))
  const back = findNode(harness.tree, (node) => node.type === "button" && textContent(node).includes("Back"))
  back.props.onClick()
  const delivery = harness.render()
  const oldRadio = findNode(delivery, (node) => node.type === "input" &&
    node.props?.value === "old-address")
  assert.ok(oldRadio)
  harness.emitAuth({ id: id.product2 })
  harness.render({ entryAccountId: id.product2 })
  oldRadio.props.onChange()
  assert.notEqual(harness.stateByIndex(1).shipping_address.address, "Former owner street")
  assert.equal(harness.getFetchCalls(), 0)
})

test("delayed old profile result cannot authorize transport after account A-B-A", async () => {
  let release
  const profile = new Promise((resolve) => { release = resolve })
  const harness = await renderedCheckoutHarness({ lines: [item()], effects: true, profile })
  const pending = harness.pay.props.onClick()
  await new Promise((resolve) => setImmediate(resolve))
  harness.emitAuth({ id: id.product2 })
  harness.emitAuth({ id: id.account })
  release({ data: { full_name: "Old Customer", phone: "08000000000" }, error: null })
  await pending
  assert.equal(harness.getFetchCalls(), 0)
  assert.equal(harness.destinations.length, 0)
})

test("VP-E4C.2 diagnostic 1: Pay completion releases its busy state after gate A-B-A", async () => {
  let release
  const responsePromise = new Promise((resolve) => { release = resolve })
  const h = await renderedCheckoutHarness({ lines: [item()], effects: true, responsePromise })
  const pending = h.pay.props.onClick()
  await waitForSyntheticTransport(h)
  h.render({ variantCheckoutEnabled: true })
  h.render({ variantCheckoutEnabled: false })
  release(success({ expected_total_amount_kobo: 120001 }))
  await pending
  await new Promise((resolve) => setImmediate(resolve))
  const tree = h.render()
  assert.equal(h.stateByIndex(6), false)
  assert.equal(h.destinations.length, 0)
  assert.ok(findNode(tree, (node) => node.type === "button" &&
    textContent(node).includes("Check or resume existing payment")))
})

test("VP-E4C.2 diagnostic 2: recovery completion releases busy state after gate A-B-A", async () => {
  const prepared = prepare().record
  const submitted = { ...prepared, state: "submitted" }
  let release
  const responsePromise = new Promise((resolve) => { release = resolve })
  const h = await renderedCheckoutHarness({ savedRecord: submitted, effects: true, responsePromise })
  const pending = h.recoveryButton.props.onClick()
  await waitForSyntheticTransport(h)
  h.render({ variantCheckoutEnabled: true })
  h.render({ variantCheckoutEnabled: false })
  release(success(submitted))
  await pending
  await new Promise((resolve) => setImmediate(resolve))
  const tree = h.render()
  assert.equal(recovery.readReviewedRecovery(h.reviewedStore).record.state, "initialized")
  assert.equal(h.destinations.length, 0)
  assert.equal(h.stateByIndex(13), false)
  const recover = findNode(tree, (node) => node.type === "button" &&
    textContent(node).includes("Check or resume existing payment"))
  assert.ok(recover)
  assert.equal(recover.props.disabled, false)
})

test("VP-E4C.2 diagnostic 3: delayed status cannot clear identical replacement cart", async () => {
  const h = await paymentReturnHarness({ delayStatus: true })
  assert.ok(h.getStatusReads() > 0)
  h.replaceIdenticalCart()
  h.releaseStatus({ status: "confirmed" })
  await new Promise((resolve) => setImmediate(resolve))
  h.render()
  await new Promise((resolve) => setImmediate(resolve))
  h.resolveSecondUser({ data: { user: { id: id.account } }, error: null })
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(h.getClearCount(), 0)
  assert.equal(h.getCart().length, 1)
})

async function finishDelayedStatus(h) {
  h.releaseStatus({ status: "confirmed" })
  await new Promise((resolve) => setImmediate(resolve))
  h.render()
  await new Promise((resolve) => setImmediate(resolve))
  h.resolveSecondUser({ data: { user: { id: id.account } }, error: null })
  await new Promise((resolve) => setImmediate(resolve))
  return h.render()
}

test("delayed status clears unchanged or price-only original cart once", async () => {
  for (const change of [() => {}, (h) => h.setPrice(130001)]) {
    const h = await paymentReturnHarness({ delayStatus: true })
    change(h)
    const tree = await finishDelayedStatus(h)
    assert.equal(h.getClearCount(), 1)
    assert.equal(h.getCart().length, 0)
    assert.equal(recovery.readReviewedRecovery(h.storage).status, "missing")
    assert.match(textContent(tree), /Payment confirmed/u)
    h.render(); h.render()
    assert.equal(h.getClearCount(), 1)
  }
})

test("delayed status retains deliberately replaced carts even when identities return", async () => {
  for (const change of [
    (h) => { h.setCart([item(id.product, 120001, 2)]); h.setCart([item()]) },
    (h) => { h.setCart([]); h.setCart([item()]) },
    (h) => h.replaceIdenticalCart(),
  ]) {
    const h = await paymentReturnHarness({ delayStatus: true })
    change(h)
    const tree = await finishDelayedStatus(h)
    assert.equal(h.getClearCount(), 0)
    assert.equal(h.getCart().length, 1)
    assert.equal(recovery.readReviewedRecovery(h.storage).status, "missing")
    assert.match(textContent(tree), /Payment confirmed/u)
    assert.match(textContent(h.render()), /current cart was kept/u)
    assert.equal(h.getClearCount(), 0)
  }
})

test("cart mutation during status polling or account checks retains replacement", async () => {
  const polling = await paymentReturnHarness({ delayStatus: true, pollFirst: true })
  await new Promise((resolve) => setImmediate(resolve))
  polling.setCart([item(id.product2)])
  polling.runPoll()
  await finishDelayedStatus(polling)
  assert.equal(polling.getClearCount(), 0)
  assert.equal(recovery.readReviewedRecovery(polling.storage).status, "missing")

  const account = await paymentReturnHarness({ delayStatus: true })
  account.releaseStatus({ status: "confirmed" })
  await new Promise((resolve) => setImmediate(resolve))
  account.render()
  for (let i = 0; i < 10 && account.getUserReads() < 2; i++)
    await new Promise((resolve) => setImmediate(resolve))
  assert.equal(account.getUserReads(), 2)
  account.replaceIdenticalCart()
  account.resolveSecondUser({ data: { user: { id: id.account } }, error: null })
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(account.getClearCount(), 0)
  assert.equal(recovery.readReviewedRecovery(account.storage).status, "missing")
})

test("healthy hydration can clear proven original; account A-B-A cannot authorize cleanup", async () => {
  const hydration = await paymentReturnHarness({ delayStatus: true, hydrated: false })
  hydration.hydrate()
  await finishDelayedStatus(hydration)
  assert.equal(hydration.getClearCount(), 1)
  assert.equal(recovery.readReviewedRecovery(hydration.storage).status, "missing")

  const account = await paymentReturnHarness({ delayStatus: true })
  account.emitAuth({ id: id.product2 })
  account.emitAuth({ id: id.account })
  account.render()
  await finishDelayedStatus(account)
  assert.equal(account.getClearCount(), 0)
  assert.equal(recovery.readReviewedRecovery(account.storage).record.state, "initialized")
})

test("manual status rerun and callback A-B-A do not recapture cart identity", async () => {
  const manual = await paymentReturnHarness({ delayStatus: true, initialStatus: "unknown" })
  await new Promise((resolve) => setImmediate(resolve))
  const unknownTree = manual.render()
  const actions = findNode(unknownTree, (node) =>
    typeof node.type === "function" && node.type.name === "RecoveryActions")
  assert.ok(actions)
  const checkAgain = findNode(actions.type(actions.props), (node) => node.type === "button" &&
    textContent(node).includes("Check Again"))
  assert.ok(checkAgain)
  manual.replaceIdenticalCart()
  checkAgain.props.onClick()
  manual.render()
  await finishDelayedStatus(manual)
  assert.equal(manual.getClearCount(), 0)
  assert.equal(recovery.readReviewedRecovery(manual.storage).status, "missing")

  const callback = await paymentReturnHarness({ delayStatus: true })
  callback.replaceIdenticalCart()
  callback.setCallback(id.product2, "other_ref")
  callback.render()
  callback.setCallback(id.order, "ref_123")
  callback.render()
  await finishDelayedStatus(callback)
  assert.equal(callback.getClearCount(), 0)
  assert.equal(recovery.readReviewedRecovery(callback.storage).status, "missing")
})

test("failed marker write prevents clear; failed retirement cannot repeat clear", async () => {
  const marker = await paymentReturnHarness({ delayStatus: true })
  const initialized = recovery.readReviewedRecovery(marker.storage).record
  const { outcome: _outcome, ...base } = initialized
  void _outcome
  const confirmed = { ...base, state: "confirmed", order_id: id.order,
    reference: "ref_123", cleanup: { status: "pending" } }
  marker.storage.setItem(recovery.REVIEWED_RECOVERY_KEY, JSON.stringify(confirmed))
  marker.storage.failWrite()
  await finishDelayedStatus(marker)
  assert.equal(marker.getClearCount(), 0)
  assert.equal(recovery.readReviewedRecovery(marker.storage).record.cleanup.status, "pending")

  const retirement = await paymentReturnHarness({ delayStatus: true })
  retirement.storage.failRemove()
  const tree = await finishDelayedStatus(retirement)
  assert.equal(retirement.getClearCount(), 1)
  assert.equal(recovery.readReviewedRecovery(retirement.storage).record.cleanup.status, "completed")
  assert.match(textContent(tree), /Payment confirmed/u)
  retirement.storage.allowRemove()
  retirement.render(); retirement.render()
  assert.equal(retirement.getClearCount(), 1)
})

test("obsolete Pay completion releases only its operation across checkout edits", async () => {
  const changes = [
    (h) => { h.render({ variantCheckoutEnabled: true }); h.render({ variantCheckoutEnabled: false }) },
    (h) => { h.mutateLines([item(id.product2)]); h.render() },
    (h) => { h.bumpVerification(); h.render() },
    (h) => { const back = findNode(h.tree, (node) => node.type === "button" &&
      textContent(node).includes("Back")); back.props.onClick(); h.render() },
    (h) => { const back = findNode(h.tree, (node) => node.type === "button" &&
      textContent(node).includes("Back")); back.props.onClick(); const addressTree = h.render()
      const city = findNode(addressTree, (node) => node.type === "input" && node.props.id === "city")
      city.props.onChange({ target: { value: "New city" } }); h.render() },
    (h) => { h.render({ open: false }); h.render({ open: true }) },
    (h) => { h.emitAuth({ id: id.product2 }); h.emitAuth({ id: id.account }); h.render() },
    (h) => h.unmount(),
  ]
  for (const [index, change] of changes.entries()) {
    let release
    const responsePromise = new Promise((resolve) => { release = resolve })
    const h = await renderedCheckoutHarness({ lines: [item()], effects: true, responsePromise })
    const pending = h.pay.props.onClick()
    await waitForSyntheticTransport(h)
    change(h)
    release(success({ expected_total_amount_kobo: 120001 }))
    await pending
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(h.destinations.length, 0)
    assert.equal(recovery.readReviewedRecovery(h.reviewedStore).record.state, "initialized")
    if (change !== changes.at(-1)) {
      const tree = h.render()
      assert.equal(h.stateByIndex(6), false)
      if (![changes[3], changes[4], changes[6]].includes(change)) assert.ok(findNode(tree, (node) => node.type === "button" &&
        /Check or resume existing payment|Recover original checkout/u.test(textContent(node))),
        `${index}: ${textContent(tree)}`)
    }
  }
})

test("obsolete recovery completion releases busy state across checkout edits", async () => {
  const changes = [
    (h) => { h.render({ variantCheckoutEnabled: true }); h.render({ variantCheckoutEnabled: false }) },
    (h) => { h.mutateLines([item(id.product2)]); h.render() },
    (h) => { h.bumpVerification(); h.render() },
    (h) => { const back = findNode(h.tree, (node) => node.type === "button" &&
      textContent(node).includes("Back")); back.props.onClick(); h.render() },
    (h) => { const back = findNode(h.tree, (node) => node.type === "button" &&
      textContent(node).includes("Back")); back.props.onClick(); const addressTree = h.render()
      const city = findNode(addressTree, (node) => node.type === "input" && node.props.id === "city")
      city.props.onChange({ target: { value: "New city" } }); h.render() },
    (h) => { h.render({ open: false }); h.render({ open: true }) },
    (h) => { h.emitAuth({ id: id.product2 }); h.emitAuth({ id: id.account }); h.render() },
    (h) => h.unmount(),
  ]
  for (const [index, change] of changes.entries()) {
    const prepared = prepare().record
    const submitted = { ...prepared, state: "submitted" }
    let release
    const responsePromise = new Promise((resolve) => { release = resolve })
    const h = await renderedCheckoutHarness({ lines: [item()], savedRecord: submitted,
      effects: true, responsePromise })
    const pending = h.recoveryButton.props.onClick()
    await waitForSyntheticTransport(h)
    change(h)
    release(success(submitted))
    await pending
    await new Promise((resolve) => setImmediate(resolve))
    assert.equal(h.destinations.length, 0)
    assert.equal(recovery.readReviewedRecovery(h.reviewedStore).record.state, "initialized")
    if (change !== changes.at(-1)) {
      const tree = h.render()
      assert.equal(h.stateByIndex(13), false)
      if (![changes[3], changes[4], changes[6]].includes(change)) {
        const recover = findNode(tree, (node) => node.type === "button" &&
          /Check or resume existing payment|Recover original checkout/u.test(textContent(node)))
        assert.ok(recover, `${index}: ${textContent(tree)}`)
        assert.equal(recover.props.disabled, false)
      }
    }
  }
})

test("a historical status completion cannot release a newer status operation", async () => {
  let releaseOld, releaseNew
  const oldStatus = new Promise((resolve) => { releaseOld = resolve })
  const newStatus = new Promise((resolve) => { releaseNew = resolve })
  let calls = 0
  const pending = { order_id: id.order, reference: "ref_123",
    cart_fingerprint: "[]", created_at: "2026-12-11T00:00:00.000Z" }
  const h = await renderedCheckoutHarness({ effects: true,
    legacyPendingRaw: JSON.stringify(pending),
    statusPromise: () => ++calls === 1 ? oldStatus : newStatus })
  await new Promise((resolve) => setImmediate(resolve))
  const initialTree = h.render()
  const historical = findNode(initialTree, (node) => node.type === "button" &&
    textContent(node).includes("Check historical payment status"))
  assert.ok(historical)
  const old = historical.props.onClick()
  h.render({ open: false }); h.render({ open: true })
  await new Promise((resolve) => setImmediate(resolve))
  const nextTree = h.render()
  const nextButton = findNode(nextTree, (node) => node.type === "button" &&
    textContent(node).includes("Check historical payment status"))
  assert.ok(nextButton)
  const next = nextButton.props.onClick()
  assert.equal(calls, 2)
  releaseOld({ status: "confirmed" })
  await old
  const busyTree = h.render()
  assert.equal(h.stateByIndex(13), true)
  const busyButton = findNode(busyTree, (node) => node.type === "button" &&
    textContent(node).includes("Check historical payment status"))
  assert.equal(busyButton.props.disabled, true)
  releaseNew({ status: "processing" })
  await next
  h.render()
  assert.equal(h.stateByIndex(13), false)
})

test("stale-price refresh rerenders release Pay busy without retry or repricing the attempt", async () => {
  let releaseRefresh
  const refreshPromise = new Promise((resolve) => { releaseRefresh = resolve })
  const h = await renderedCheckoutHarness({ lines: [item()], effects: true,
    status: 409, refreshPromise, delayRefreshAfter: 2,
    response: { ok: false, error: { code: "PRICE_CHANGED", message:
      "One or more product prices have changed. Review the updated prices before continuing." } } })
  const pending = h.pay.props.onClick()
  for (let count = 0; count < 30 && h.getRefreshCalls() < 2; count++)
    await new Promise((resolve) => setImmediate(resolve))
  assert.equal(h.getRefreshCalls(), 2)
  h.render()
  releaseRefresh("unchanged")
  await pending
  const tree = h.render()
  assert.equal(h.stateByIndex(6), false)
  assert.equal(h.getFetchCalls(), 1)
  assert.equal(h.destinations.length, 0)
  assert.equal(recovery.readReviewedRecovery(h.reviewedStore).status, "missing")
  const pay = findNode(tree, (node) => node.type === "button" && /^Pay /u.test(textContent(node)))
  assert.ok(pay)
  assert.equal(pay.props.disabled, false)
})

test("Pay and recovery retain same-runtime single flight while a request is pending", async () => {
  for (const mode of ["pay", "recovery"]) {
    const prepared = prepare().record
    const submitted = { ...prepared, state: "submitted" }
    let release
    const responsePromise = new Promise((resolve) => { release = resolve })
    const h = await renderedCheckoutHarness({ lines: [item()], effects: true,
      responsePromise, ...(mode === "recovery" ? { savedRecord: submitted } : {}) })
    const click = mode === "pay" ? h.pay.props.onClick : h.recoveryButton.props.onClick
    const first = click()
    await waitForSyntheticTransport(h)
    await click()
    assert.equal(h.getFetchCalls(), 1)
    release(success(mode === "pay" ? { expected_total_amount_kobo: 120001 } : submitted))
    await first
    assert.equal(h.getFetchCalls(), 1)
  }
})

test("VP-F2B: lock contention blocks Pay without an automatic delayed payment", async () => {
  const h = await renderedCheckoutHarness({ lines: [item()], effects: true,
    locks: { request: async (_name, _options, action) => action(null) } })
  await h.pay.props.onClick()
  assert.equal(h.getFetchCalls(), 0)
  assert.equal(recovery.readReviewedRecovery(h.reviewedStore).status, "missing")
  assert.match(h.stateByIndex(7), /another tab/u)
  assert.equal(h.stateByIndex(6), false)
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(h.getFetchCalls(), 0)
})

test("VP-F2B: unsupported coordination preserves submitted recovery and releases busy", async () => {
  const prepared = prepare().record
  const submitted = { ...prepared, state: "submitted" }
  const h = await renderedCheckoutHarness({ savedRecord: submitted, effects: true, locks: null })
  await h.recoveryButton.props.onClick()
  assert.equal(h.getFetchCalls(), 0)
  assert.equal(recovery.readReviewedRecovery(h.reviewedStore).record.state, "submitted")
  assert.match(h.stateByIndex(7), /cannot safely coordinate/u)
  assert.equal(h.stateByIndex(13), false)
})

test("VP-F2B: unsupported coordination preserves a prepared discard", async () => {
  const prepared = prepare().record
  const h = await renderedCheckoutHarness({ savedRecord: prepared, effects: true, locks: null })
  const discard = findNode(h.tree, (node) => node.type === "button" &&
    textContent(node).includes("Discard unsubmitted checkout"))
  assert.ok(discard)
  await discard.props.onClick()
  assert.equal(recovery.readReviewedRecovery(h.reviewedStore).record.state, "prepared")
  assert.match(h.stateByIndex(7), /cannot safely coordinate/u)
  assert.equal(h.stateByIndex(13), false)
})

test("VP-F2B: close and reopen while lock acquisition is pending cannot revive Pay", async () => {
  let grant
  const h = await renderedCheckoutHarness({ lines: [item()], effects: true,
    locks: { request: (_name, _options, action) => new Promise((resolve) => {
      grant = () => resolve(action({ name: _name }))
    }) } })
  const pending = h.pay.props.onClick()
  h.render({ open: false })
  h.render({ open: true })
  grant()
  await pending
  assert.equal(h.getFetchCalls(), 0)
  assert.equal(h.destinations.length, 0)
  assert.equal(h.stateByIndex(6), false)
})

test("VP-F2B: storage notice and account A-B-A during acquisition invalidate stale Pay", async () => {
  let grant
  const h = await renderedCheckoutHarness({ lines: [item()], effects: true,
    locks: { request: (_name, _options, action) => new Promise((resolve) => {
      grant = () => resolve(action({ name: _name }))
    }) } })
  const pending = h.pay.props.onClick()
  const prepared = prepare().record
  const submitted = { ...prepared, state: "submitted" }
  h.reviewedStore.setItem(recovery.REVIEWED_RECOVERY_KEY, JSON.stringify(submitted))
  h.emitStorage()
  h.emitAuth({ id: id.product2 })
  h.emitAuth({ id: id.account })
  h.render()
  grant()
  await pending
  assert.equal(h.getFetchCalls(), 0)
  assert.equal(h.destinations.length, 0)
  assert.equal(recovery.readReviewedRecovery(h.reviewedStore).record.state, "submitted")
  assert.equal(h.stateByIndex(6), false)
})

test("VP-F2B: another account's storage event reveals no original checkout details", async () => {
  const h = await renderedCheckoutHarness({ lines: [item()], effects: true })
  const otherSnapshot = snapshot([item(id.product2, 987654)], { account_id: id.product2 })
  const other = recovery.prepareReviewedAttempt({ snapshot: otherSnapshot.snapshot,
    account_id: id.product2, attempt_id: id.attempt,
    reviewed_storage: memory(), legacy_storage: memory() }).record
  h.reviewedStore.setItem(recovery.REVIEWED_RECOVERY_KEY, JSON.stringify(other))
  h.emitStorage()
  const tree = h.render()
  assert.equal(h.stateByIndex(11).status, "account_mismatch")
  assert.doesNotMatch(textContent(tree), /9,876\.54/u)
})

test("VP-F2B: confirmed status stays visible when cleanup lock is contended or unsupported", async () => {
  for (const locks of [null, { request: async (_name, _options, action) => action(null) }]) {
    const h = await paymentReturnHarness({ delayStatus: true, locks })
    h.releaseStatus({ status: "confirmed" })
    await new Promise((resolve) => setImmediate(resolve))
    const tree = h.render()
    await new Promise((resolve) => setImmediate(resolve))
    assert.match(textContent(tree), /Payment confirmed/u)
    assert.match(textContent(h.render()), /Payment is confirmed\./u)
    assert.equal(h.getClearCount(), 0)
    assert.equal(recovery.readReviewedRecovery(h.storage).record.state, "initialized")
  }
})

test("VP-F2C: confirmed Check Again performs status verification without checkout replay", async () => {
  const h = await paymentReturnHarness({ delayStatus: true, locks: null })
  h.releaseStatus({ status: "confirmed" })
  await new Promise((resolve) => setImmediate(resolve))
  let tree = h.render()
  await new Promise((resolve) => setImmediate(resolve))
  tree = h.render()
  const button = findNode(tree, (node) => node.type === "button" &&
    textContent(node).includes("Check Again"))
  assert.ok(button)
  const before = h.getStatusReads()
  button.props.onClick()
  h.render()
  await new Promise((resolve) => setImmediate(resolve))
  assert.ok(h.getStatusReads() > before)
  assert.equal(h.getClearCount(), 0)
  assert.equal(recovery.readReviewedRecovery(h.storage).record.state, "initialized")
})
