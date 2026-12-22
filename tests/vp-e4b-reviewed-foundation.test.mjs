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
      esModuleInterop: true }, fileName: file,
  }).outputText
  const moduleRecord = { exports: {} }
  vm.runInNewContext(output, {
    module: moduleRecord, exports: moduleRecord.exports, console, URL, Date, BigInt, crypto,
    require(name) { return name in mocks ? mocks[name] : nativeRequire(name) },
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
    ...overrides })
}
function memory(initial = {}) {
  const values = new Map(Object.entries(initial))
  let failRead = false; let failWrite = false
  return { values, getItem(key) { if (failRead) throw Error("read"); return values.get(key) ?? null },
    setItem(key, value) { if (failWrite) throw Error("write"); values.set(key, value) },
    removeItem(key) { values.delete(key) }, failRead() { failRead = true }, failWrite() { failWrite = true } }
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

test("VP-E4B.1 diagnostic 1: present empty legacy bytes block preparation", () => {
  const legacyStore = memory({ [legacy.CHECKOUT_ATTEMPT_STORAGE_KEY]: "" })
  assert.equal(prepare(snapshot(), memory(), legacyStore).status, "legacy_recovery_required")
})

test("VP-E4B.1 diagnostic 2: initialized identity cannot change at confirmation", () => {
  const store = memory()
  const prepared = prepare(snapshot(), store)
  const submitted = { ...prepared.record, state: "submitted" }
  assert.equal(recovery.transitionReviewedRecovery(store, prepared.record, submitted), "saved")
  const initialized = { ...submitted, state: "initialized",
    outcome: recovery.validateReviewedSuccess(success(submitted), submitted) }
  assert.equal(recovery.transitionReviewedRecovery(store, submitted, initialized), "saved")
  const { outcome: _outcome, ...base } = initialized
  void _outcome
  assert.equal(recovery.transitionReviewedRecovery(store, initialized,
    { ...base, state: "confirmed", order_id: id.product2, reference: "different" }), "invalid")
})

test("VP-E4B.1 diagnostic 3: recovered success cannot replace known order", () => {
  const submitted = { ...prepare().record, state: "submitted" }
  const initialized = { ...submitted, state: "initialized",
    outcome: recovery.validateReviewedSuccess(success(submitted), submitted) }
  const other = success(initialized)
  other.data.order_id = id.product2
  assert.equal(recovery.validateReviewedSuccess(other, initialized), null)
})

test("VP-E4B.1 diagnostic 4: original creation timestamp is immutable", () => {
  const store = memory()
  const prepared = prepare(snapshot(), store)
  assert.equal(recovery.transitionReviewedRecovery(store, prepared.record,
    { ...prepared.record, state: "submitted", created_at: "2026-12-12T00:00:00.000Z" }), "invalid")
})

test("legacy keys are present unless null and malformed bytes never permit preparation", () => {
  const attempt = JSON.stringify({ checkout_attempt_id: id.attempt, cart_fingerprint: "[]",
    created_at: "2026-12-11T00:00:00.000Z" })
  const pending = JSON.stringify({ order_id: id.order, reference: "ref_123",
    cart_fingerprint: "[]", created_at: "2026-12-11T00:00:00.000Z" })
  assert.equal(recovery.readLegacyRecovery(memory()).status, "none")
  for (const [name, values, expected] of [
    ["empty attempt", { [legacy.CHECKOUT_ATTEMPT_STORAGE_KEY]: "" }, "malformed"],
    ["empty pending", { [legacy.PENDING_CHECKOUT_STORAGE_KEY]: "" }, "malformed"],
    ["both empty", { [legacy.CHECKOUT_ATTEMPT_STORAGE_KEY]: "", [legacy.PENDING_CHECKOUT_STORAGE_KEY]: "" }, "malformed"],
    ["whitespace attempt", { [legacy.CHECKOUT_ATTEMPT_STORAGE_KEY]: "  " }, "malformed"],
    ["whitespace pending", { [legacy.PENDING_CHECKOUT_STORAGE_KEY]: "\t" }, "malformed"],
    ["invalid JSON", { [legacy.PENDING_CHECKOUT_STORAGE_KEY]: "{" }, "malformed"],
    ["JSON null attempt", { [legacy.CHECKOUT_ATTEMPT_STORAGE_KEY]: "null" }, "malformed"],
    ["JSON null pending", { [legacy.PENDING_CHECKOUT_STORAGE_KEY]: "null" }, "malformed"],
    ["empty attempt and valid pending", { [legacy.CHECKOUT_ATTEMPT_STORAGE_KEY]: "", [legacy.PENDING_CHECKOUT_STORAGE_KEY]: pending }, "malformed"],
    ["valid attempt and empty pending", { [legacy.CHECKOUT_ATTEMPT_STORAGE_KEY]: attempt, [legacy.PENDING_CHECKOUT_STORAGE_KEY]: "" }, "malformed"],
    ["valid attempt", { [legacy.CHECKOUT_ATTEMPT_STORAGE_KEY]: attempt }, "attempt_only"],
    ["valid pending", { [legacy.PENDING_CHECKOUT_STORAGE_KEY]: pending }, "order_reference"],
    ["both valid", { [legacy.CHECKOUT_ATTEMPT_STORAGE_KEY]: attempt, [legacy.PENDING_CHECKOUT_STORAGE_KEY]: pending }, "order_reference"],
  ]) {
    const legacyStore = memory(values)
    assert.equal(recovery.readLegacyRecovery(legacyStore).status, expected, name)
    assert.equal(prepare(snapshot(), memory(), legacyStore).status, "legacy_recovery_required", name)
    assert.deepEqual(Object.fromEntries(legacyStore.values), values, `${name} original bytes`)
  }
  const unreadable = memory(); unreadable.failRead()
  assert.equal(recovery.readLegacyRecovery(unreadable).status, "storage_unavailable")
  assert.equal(prepare(snapshot(), memory(), unreadable).status, "storage_unavailable")
})

test("initialized confirmation preserves known payment identity and rejected writes preserve bytes", () => {
  const store = memory()
  const prepared = prepare(snapshot(), store).record
  const submitted = { ...prepared, state: "submitted" }
  assert.equal(recovery.transitionReviewedRecovery(store, prepared, submitted), "saved")
  const initialized = { ...submitted, state: "initialized",
    outcome: recovery.validateReviewedSuccess(success(submitted), submitted) }
  assert.equal(recovery.transitionReviewedRecovery(store, submitted, initialized), "saved")
  const { outcome: _outcome, ...base } = initialized
  void _outcome
  const original = store.getItem(recovery.REVIEWED_RECOVERY_KEY)
  for (const [name, edit] of [
    ["different order", { order_id: id.product2, reference: initialized.outcome.reference }],
    ["different reference", { order_id: initialized.outcome.order_id, reference: "different" }],
    ["both different", { order_id: id.product2, reference: "different" }],
    ["malformed order", { order_id: "bad", reference: initialized.outcome.reference }],
    ["malformed reference", { order_id: initialized.outcome.order_id, reference: "bad ref" }],
  ]) {
    assert.equal(recovery.transitionReviewedRecovery(store, initialized,
      { ...base, state: "confirmed", ...edit }), "invalid", name)
    assert.equal(store.getItem(recovery.REVIEWED_RECOVERY_KEY), original, `${name} original bytes`)
  }
  assert.equal(recovery.transitionReviewedRecovery(store, initialized,
    { ...base, state: "confirmed", order_id: initialized.outcome.order_id,
      reference: initialized.outcome.reference }), "saved")
  const direct = memory()
  const directPrepared = prepare(snapshot(), direct).record
  const directSubmitted = { ...directPrepared, state: "submitted" }
  assert.equal(recovery.transitionReviewedRecovery(direct, directPrepared, directSubmitted), "saved")
  assert.equal(recovery.transitionReviewedRecovery(direct, directSubmitted,
    { ...directSubmitted, state: "confirmed", order_id: id.order, reference: "ref_123" }), "saved")
})

test("success authorization follows state and initialized replay preserves known evidence", () => {
  const prepared = prepare().record
  const submitted = { ...prepared, state: "submitted" }
  const evidence = recovery.validateReviewedSuccess(success(submitted), submitted)
  assert.ok(evidence)
  const initialized = { ...submitted, state: "initialized", outcome: evidence }
  assert.deepEqual(recovery.validateReviewedSuccess(success(initialized), initialized), evidence)
  const replay = success(initialized); replay.data.reused = true
  assert.equal(recovery.validateReviewedSuccess(replay, initialized).reused, true)
  for (const [name, edit] of [
    ["order", (r) => { r.data.order_id = id.product2 }],
    ["reference", (r) => { r.data.reference = "ref_different" }],
    ["URL", (r) => { r.data.authorization_url = "https://checkout.paystack.com/other" }],
    ["amount", (r) => { r.data.total_amount_kobo++ }],
    ["attempt", (r) => { r.data.checkout_attempt_id = id.product2 }],
  ]) {
    const response = success(initialized); edit(response)
    assert.equal(recovery.validateReviewedSuccess(response, initialized), null, name)
  }
  assert.equal(recovery.validateReviewedSuccess(success(prepared), prepared), null)
  assert.equal(recovery.validateReviewedSuccess(success(initialized),
    { ...submitted, state: "confirmed", order_id: id.order, reference: "ref_123" }), null)
  assert.equal(recovery.validateReviewedSuccess(success(initialized),
    { ...submitted, state: "rejected" }), null)
})

test("all supported transitions preserve creation time and original request evidence", () => {
  const transitions = [
    (prepared) => [prepared, { ...prepared, state: "submitted" }],
    (prepared) => { const submitted = { ...prepared, state: "submitted" }; return [submitted,
      { ...submitted, state: "initialized", outcome: recovery.validateReviewedSuccess(success(submitted), submitted) }] },
    (prepared) => { const submitted = { ...prepared, state: "submitted" }; return [submitted,
      { ...submitted, state: "confirmed", order_id: id.order, reference: "ref_123" }] },
    (prepared) => { const submitted = { ...prepared, state: "submitted" }; return [submitted,
      { ...submitted, state: "rejected" }] },
    (prepared) => { const submitted = { ...prepared, state: "submitted" }; const initialized = {
      ...submitted, state: "initialized", outcome: recovery.validateReviewedSuccess(success(submitted), submitted) }
      const { outcome: _outcome, ...base } = initialized; void _outcome
      return [initialized, { ...base, state: "confirmed", order_id: id.order, reference: "ref_123" }] },
  ]
  for (const make of transitions) {
    const store = memory()
    const prepared = prepare(snapshot(), store).record
    const [from, to] = make(prepared)
    store.setItem(recovery.REVIEWED_RECOVERY_KEY, JSON.stringify(from))
    const original = store.getItem(recovery.REVIEWED_RECOVERY_KEY)
    assert.equal(recovery.transitionReviewedRecovery(store, from,
      { ...to, created_at: "2026-12-12T00:00:00.000Z" }), "invalid", `${from.state} -> ${to.state}`)
    assert.equal(store.getItem(recovery.REVIEWED_RECOVERY_KEY), original)
  }
  const store = memory()
  const prepared = prepare(snapshot(), store).record
  const submitted = { ...prepared, state: "submitted" }
  const original = store.getItem(recovery.REVIEWED_RECOVERY_KEY)
  for (const [name, edit] of [
    ["version", (r) => { r.version = 2 }],
    ["mode", (r) => { r.mode = "legacy" }],
    ["account", (r) => { r.account_id = id.product2 }],
    ["attempt", (r) => { r.checkout_attempt_id = id.product2 }],
    ["request identity", (r) => { r.local_request_identity = "other" }],
    ["cleanup fingerprint", (r) => { r.identity_only_cart_fingerprint = "other" }],
    ["shipping", (r) => { r.shipping_address = { ...r.shipping_address, city: "Abuja" } }],
    ["items", (r) => { r.items = [{ ...r.items[0], quantity: 2 }] }],
    ["total", (r) => { r.expected_total_amount_kobo++ }],
  ]) {
    const changed = structuredClone(submitted); edit(changed)
    assert.equal(recovery.transitionReviewedRecovery(store, prepared, changed), "invalid", name)
    assert.equal(store.getItem(recovery.REVIEWED_RECOVERY_KEY), original, name)
  }
})

test("snapshot captures ordinary, inherited and custom variant money exactly", () => {
  const lines = [item(id.product2, 1), variant(id.variant, 120001), variant(id.variant2, 90001)]
  const result = snapshot(lines)
  assert.equal(result.ok, true)
  assert.equal(result.snapshot.total_amount_kobo, 210003)
  assert.deepEqual(Array.from(result.snapshot.lines, (line) => line.subtotal_amount_kobo), [1, 120001, 90001])
  const request = reviewed.buildReviewedCheckoutPayload(result.snapshot, id.attempt)
  assert.equal(request.items.length, 3)
  assert.equal(request.items.find((line) => line.product_variant_id === id.variant2).reviewed_unit_amount_kobo, 90001)
  assert.equal("total_amount_kobo" in request, false)
  lines[2].unit_amount_kobo = 7
  lines[2].variant.selected_options[0].value_label = "Changed"
  assert.equal(result.snapshot.lines[2].unit_amount_kobo, 90001)
  assert.equal(result.snapshot.lines[2].selected_options[0], "Size: Large")
  assert.equal(reviewed.reviewedSnapshotMatches(result.snapshot, { items: lines, hydrated: true,
    storage_status: "healthy", variant_checkout_enabled: true,
    verification: { serial: 1, cart_content: reviewed.reviewedCartContent(lines) },
    account_id: id.account, shipping_address: shipping }), false)
})

test("integer arithmetic enforces exact line and aggregate ceilings", () => {
  const valid = snapshot([item(id.product, 999999999999)])
  assert.equal(valid.ok, true)
  assert.equal(valid.snapshot.total_amount_kobo, 999999999999)
  for (const lines of [[item(id.product, 999999999999, 2)],
    [item(id.product, 500000000000), item(id.product2, 500000000000)],
    [item(id.product, 0)], [item(id.product, -1)], [item(id.product, 1.5)],
    [item(id.product, "100")], [item(id.product, Number.POSITIVE_INFINITY)],
    [item(id.product, Number.MAX_SAFE_INTEGER)], [item(id.product, Number.NaN)],
    [item(id.product, 1, 0)], [item(id.product, 1, 100)], [item(), item()]]) {
    assert.equal(snapshot(lines).ok, false)
  }
  assert.equal(snapshot([item(id.product, 1, 99)]).snapshot.total_amount_kobo, 99)
})

test("readiness requires current complete evidence, stock, storage and gate", () => {
  const lines = [variant()]
  for (const overrides of [
    { hydrated: false }, { storage_status: "corrupt" }, { storage_status: "incompatible" },
    { storage_status: "unavailable" }, { variant_checkout_enabled: false }, { verification: null },
  ]) assert.equal(snapshot(lines, overrides).ok, false)
  assert.equal(snapshot([{ ...item(), price_status: "unverified" }]).ok, false)
  assert.equal(snapshot([{ ...item(), availability: "retry" }]).ok, false)
  assert.equal(snapshot([{ ...item(), availability: "sold_out" }]).ok, false)
  assert.equal(snapshot([{ ...item(), availability: "low_stock", stock_snapshot: 0 }]).ok, false)
  assert.equal(snapshot([item()], { account_id: "bad" }).ok, false)
  assert.equal(snapshot([item()], { shipping_address: { ...shipping, state: "bad" } }).ok, false)
})

test("request identity tracks reviewed evidence while cleanup stays price-independent", () => {
  const original = snapshot([item()]).snapshot
  const repriced = snapshot([item(id.product, 130001)]).snapshot
  const quantity = snapshot([item(id.product, 120001, 2)]).snapshot
  const address = snapshot([item()], { shipping_address: { ...shipping, address: "22 Market Road" } }).snapshot
  const account = snapshot([item()], { account_id: id.product2 }).snapshot
  assert.notEqual(original.local_request_identity, repriced.local_request_identity)
  assert.notEqual(original.local_request_identity, quantity.local_request_identity)
  assert.notEqual(original.local_request_identity, address.local_request_identity)
  assert.notEqual(original.local_request_identity, account.local_request_identity)
  assert.equal(original.identity_only_cart_fingerprint, repriced.identity_only_cart_fingerprint)
  assert.equal(original.identity_only_cart_fingerprint, legacy.createCartFingerprint([item()]))
  const selected = variant()
  const selectedSnapshot = snapshot([selected]).snapshot
  assert.equal(selectedSnapshot.identity_only_cart_fingerprint,
    legacy.createCartFingerprint([selected]))
  assert.equal(recovery.reviewedCleanupFingerprint(reviewed.buildReviewedCheckoutPayload(
    selectedSnapshot, id.attempt).items), selectedSnapshot.identity_only_cart_fingerprint)
  assert.equal(reviewed.createLocalReviewedRequestIdentity(id.account,
    { address: "  12  Market Road ", city: " Lagos ", state: "Lagos" },
    [{ product_id: id.product, quantity: 1, reviewed_unit_amount_kobo: 120001 }]), original.local_request_identity)
  const first = [{ product_id: id.product2, quantity: 1, reviewed_unit_amount_kobo: 1 },
    { product_id: id.product, product_variant_id: id.variant, quantity: 2, reviewed_unit_amount_kobo: 120001 }]
  assert.equal(reviewed.createLocalReviewedRequestIdentity(id.account, shipping, first),
    reviewed.createLocalReviewedRequestIdentity(id.account, shipping, [...first].reverse()))
  assert.notEqual(reviewed.createLocalReviewedRequestIdentity(id.account, shipping, first),
    reviewed.createLocalReviewedRequestIdentity(id.account, shipping,
      [{ ...first[0], product_id: id.variant2 }, first[1]]))
  assert.notEqual(reviewed.createLocalReviewedRequestIdentity(id.account, shipping, first),
    reviewed.createLocalReviewedRequestIdentity(id.account, shipping,
      [first[0], { ...first[1], product_variant_id: id.variant2 }]))
  assert.equal(reviewed.createLocalReviewedRequestIdentity(id.account, shipping,
    [{ product_id: id.product, quantity: 1 }]), null)
})

test("reviewed storage protects malformed, future, other-account and legacy evidence", () => {
  for (const raw of ["{", JSON.stringify({ version: 2 })]) {
    const store = memory({ [recovery.REVIEWED_RECOVERY_KEY]: raw })
    assert.equal(prepare(snapshot(), store).status, "recovery_required")
    assert.equal(store.getItem(recovery.REVIEWED_RECOVERY_KEY), raw)
  }
  const legacyStore = memory({ [legacy.CHECKOUT_ATTEMPT_STORAGE_KEY]: JSON.stringify({
    checkout_attempt_id: id.attempt, cart_fingerprint: "[]", created_at: "2026-12-11T00:00:00.000Z" }) })
  assert.equal(prepare(snapshot(), memory(), legacyStore).status, "legacy_recovery_required")
  assert.equal(recovery.readLegacyRecovery(legacyStore).status, "attempt_only")
  const reviewedStore = memory()
  assert.equal(prepare(snapshot(), reviewedStore).status, "prepared")
  assert.equal(prepare(snapshot(), reviewedStore).status, "recovery_required")
  const changed = JSON.parse(reviewedStore.getItem(recovery.REVIEWED_RECOVERY_KEY))
  changed.account_id = id.product2
  changed.local_request_identity = reviewed.createLocalReviewedRequestIdentity(id.product2, changed.shipping_address, changed.items)
  reviewedStore.setItem(recovery.REVIEWED_RECOVERY_KEY, JSON.stringify(changed))
  assert.equal(prepare(snapshot(), reviewedStore).status, "account_mismatch")
  assert.deepEqual(Object.keys(recovery.readReviewedRecoveryForAccount(reviewedStore, id.account)), ["status"])
  assert.equal(recovery.readReviewedRecoveryForAccount(reviewedStore, id.account).status, "account_mismatch")
  const unreadable = memory(); unreadable.failRead()
  assert.equal(prepare(snapshot(), unreadable).status, "storage_unavailable")
  const badLegacy = memory({ [legacy.CHECKOUT_ATTEMPT_STORAGE_KEY]: "{" })
  assert.equal(recovery.readLegacyRecovery(badLegacy).status, "malformed")
  assert.equal(prepare(snapshot(), memory(), badLegacy).status, "legacy_recovery_required")
  const pendingLegacy = memory({ [legacy.PENDING_CHECKOUT_STORAGE_KEY]: JSON.stringify({
    order_id: id.order, reference: "ref_123", cart_fingerprint: "[]",
    created_at: "2026-12-11T00:00:00.000Z" }) })
  assert.equal(recovery.readLegacyRecovery(pendingLegacy).status, "order_reference")
  const failedLegacy = memory(); failedLegacy.failRead()
  assert.equal(recovery.readLegacyRecovery(failedLegacy).status, "storage_unavailable")
})

test("record validation rejects inconsistent totals, fingerprints, mixed items and outcomes", () => {
  const prepared = prepare()
  assert.equal(prepared.status, "prepared")
  for (const edit of [
    (r) => { r.expected_total_amount_kobo++ },
    (r) => { r.identity_only_cart_fingerprint = "bad" },
    (r) => { r.local_request_identity = "bad" },
    (r) => { delete r.items[0].reviewed_unit_amount_kobo },
    (r) => { r.items[0].product_variant_id = "bad" },
    (r) => { r.created_at = "yesterday" },
    (r) => { r.state = "initialized" },
    (r) => { r.state = "initialized"; r.outcome = { ...success(prepared.record).data, total_amount_kobo: 5 } },
  ]) {
    const record = structuredClone(prepared.record)
    edit(record)
    assert.equal(recovery.validateReviewedRecoveryRecord(record), null)
  }
})

test("persistence precedes transport and failed writes or replacement stop submission", async () => {
  const store = memory(); let calls = 0; let captured
  const controller = recovery.createReviewedSubmissionController({ reviewed_storage: store,
    legacy_storage: memory(), transport: async (request) => {
      calls++; captured = structuredClone(request)
      assert.equal(recovery.readReviewedRecovery(store).record.state, "submitted")
      return { status: 200, body: success(recovery.readReviewedRecovery(store).record) }
    } })
  const source = snapshot()
  const first = controller.submit({ snapshot: source.snapshot, account_id: id.account, attempt_id: id.attempt })
  const second = controller.submit({ snapshot: source.snapshot, account_id: id.account, attempt_id: id.attempt })
  assert.equal((await second).status, "already_in_flight")
  assert.equal((await first).status, "initialized")
  assert.equal(calls, 1)
  assert.equal(captured.items[0].reviewed_unit_amount_kobo, 120001)
  assert.equal(recovery.readReviewedRecovery(store).record.state, "initialized")
  const failing = memory(); failing.failWrite()
  const blocked = recovery.createReviewedSubmissionController({ reviewed_storage: failing,
    legacy_storage: memory(), transport: async () => { calls++; throw Error("unreachable") } })
  assert.equal((await blocked.submit({ snapshot: source.snapshot, account_id: id.account,
    attempt_id: id.attempt })).status, "storage_unavailable")
  assert.equal(calls, 1)
})

test("trusted success validates original amount, exact attempt and HTTPS URL", () => {
  // A submitted fixture tests response structure within its authorized state.
  const record = { ...prepare().record, state: "submitted" }
  assert.ok(recovery.validateReviewedSuccess(success(record), record))
  for (const edit of [
    (r) => { delete r.data.total_amount_kobo },
    (r) => { r.data.total_amount_kobo = 0 },
    (r) => { r.data.total_amount_kobo = 1.5 },
    (r) => { r.data.total_amount_kobo = Number.MAX_SAFE_INTEGER },
    (r) => { r.data.total_amount_kobo++ },
    (r) => { r.data.checkout_attempt_id = id.product2 },
    (r) => { r.data.order_id = "bad" },
    (r) => { r.data.reference = "bad ref" },
    (r) => { delete r.data.reused },
    (r) => { r.data.authorization_url = "javascript:alert(1)" },
    (r) => { r.data.authorization_url = "https://user:pass@checkout.paystack.com/abc" },
  ]) {
    const response = success(record); edit(response)
    assert.equal(recovery.validateReviewedSuccess(response, record), null)
  }
})

test("errors distinguish stale rejection from uncertainty without retry", async () => {
  const pauseBody = { ok: false, error: { code: "CHECKOUT_PAUSED",
    message: "Checkout is temporarily paused. Please try again later." } }
  assert.equal(recovery.classifyReviewedCheckoutResponse(503, pauseBody), "paused")
  assert.equal(recovery.classifyReviewedCheckoutResponse(502, pauseBody), "uncertain")
  assert.equal(recovery.classifyReviewedCheckoutResponse(503, { ok: false,
    error: { code: "CHECKOUT_PAUSED", message: "different" } }), "uncertain")
  const pausedStore = memory()
  let pausedCalls = 0
  const pausedController = recovery.createReviewedSubmissionController({ reviewed_storage: pausedStore,
    legacy_storage: memory(), transport: async () => { pausedCalls++; return { status: 503, body: pauseBody } } })
  const pausedResult = await pausedController.submit({ snapshot: snapshot().snapshot,
    account_id: id.account, attempt_id: id.attempt })
  assert.equal(pausedResult.status, "checkout_paused")
  assert.equal(pausedCalls, 1)
  assert.equal(recovery.readReviewedRecovery(pausedStore).record.state, "rejected")
  assert.equal(recovery.retireRejectedReviewedAttempt(pausedStore, pausedResult.record), "saved")
  assert.equal(recovery.readReviewedRecovery(pausedStore).status, "missing")
  assert.equal(recovery.classifyReviewedCheckoutResponse(409, { ok: false,
    error: { code: "PRICE_CHANGED", message: "One or more product prices have changed. Review the updated prices before continuing." } }), "definitive_non_creation")
  assert.equal(recovery.classifyReviewedCheckoutResponse(409, { ok: false,
    error: { code: "CHECKOUT_ATTEMPT_CONFLICT", message: "conflict" } }), "uncertain")
  assert.equal(recovery.classifyReviewedCheckoutResponse(503, { ok: false,
    error: { code: "SERVICE_UNAVAILABLE", message: "service" } }), "uncertain")
  assert.equal(recovery.classifyReviewedCheckoutResponse(502, { ok: false,
    error: { code: "PAYMENT_INITIALIZATION_FAILED", message: "payment" } }), "uncertain")
  assert.equal(recovery.classifyReviewedCheckoutResponse(409, { ok: false,
    error: { code: "CHECKOUT_INITIALIZING", message: "Checkout is still being prepared." } }), "recoverable")
  assert.equal(recovery.classifyReviewedCheckoutResponse(409, { ok: false,
    error: { code: "CHECKOUT_EXPIRED", message: "This checkout session has expired." } }), "uncertain")
  assert.equal(recovery.classifyReviewedCheckoutResponse(409, { ok: false,
    error: { code: "REVIEWED_PRICE_REQUIRED", message: "Review current product prices before starting a new checkout." } }), "uncertain")
  assert.equal(recovery.classifyReviewedCheckoutResponse(409, { ok: false,
    error: { code: "PRICE_CHANGED", message: "wrong" } }), "uncertain")
  let calls = 0
  const store = memory()
  const controller = recovery.createReviewedSubmissionController({ reviewed_storage: store,
    legacy_storage: memory(), transport: async () => { calls++;
      return { status: 409, body: { ok: false, error: { code: "PRICE_CHANGED",
        message: "One or more product prices have changed. Review the updated prices before continuing." } } } } })
  assert.equal((await controller.submit({ snapshot: snapshot().snapshot,
    account_id: id.account, attempt_id: id.attempt })).status, "price_changed")
  assert.equal(calls, 1)
  assert.equal(recovery.readReviewedRecovery(store).record.state, "rejected")
  assert.equal(recovery.retireRejectedReviewedAttempt(store, recovery.readReviewedRecovery(store).record), "saved")
  assert.equal(recovery.readReviewedRecovery(store).status, "missing")
})

test("late responses and failed outcome writes preserve the original submitted request", async () => {
  const store = memory()
  let release
  const pendingResponse = new Promise((resolve) => { release = resolve })
  const controller = recovery.createReviewedSubmissionController({ reviewed_storage: store,
    legacy_storage: memory(), transport: async () => pendingResponse })
  const source = snapshot()
  const pending = controller.submit({ snapshot: source.snapshot, account_id: id.account, attempt_id: id.attempt })
  const submitted = recovery.readReviewedRecovery(store).record
  assert.equal(submitted.state, "submitted")
  const other = { ...submitted, checkout_attempt_id: id.product2 }
  store.setItem(recovery.REVIEWED_RECOVERY_KEY, JSON.stringify(other))
  release({ status: 200, body: success(submitted) })
  assert.equal((await pending).status, "recovery_required")
  assert.equal(recovery.readReviewedRecovery(store).record.checkout_attempt_id, id.product2)
  assert.equal(recovery.transitionReviewedRecovery(store, submitted,
    { ...submitted, state: "initialized", outcome: recovery.validateReviewedSuccess(success(submitted), submitted) }), "mismatch")

  const outcomeStore = memory()
  const failOutcome = recovery.createReviewedSubmissionController({ reviewed_storage: outcomeStore,
    legacy_storage: memory(), transport: async () => {
      outcomeStore.failWrite()
      return { status: 200, body: success(recovery.readReviewedRecovery(outcomeStore).record) }
    } })
  assert.equal((await failOutcome.submit({ snapshot: source.snapshot, account_id: id.account,
    attempt_id: id.attempt })).status, "recovery_required")
  assert.equal(recovery.readReviewedRecovery(outcomeStore).record.state, "submitted")
})

test("transport exceptions leave uncertainty and confirmed evidence is conditional", async () => {
  const uncertainStore = memory()
  const uncertain = recovery.createReviewedSubmissionController({ reviewed_storage: uncertainStore,
    legacy_storage: memory(), transport: async () => { throw Error("timeout") } })
  assert.equal((await uncertain.submit({ snapshot: snapshot().snapshot, account_id: id.account,
    attempt_id: id.attempt })).status, "uncertain")
  assert.equal(recovery.readReviewedRecovery(uncertainStore).record.state, "submitted")
  const confirmedStore = memory()
  const confirmed = recovery.createReviewedSubmissionController({ reviewed_storage: confirmedStore,
    legacy_storage: memory(), transport: async () => ({ status: 409,
      body: { ok: false, error: { code: "CHECKOUT_ALREADY_CONFIRMED",
        message: "This checkout has already been confirmed." },
        order: { order_id: id.order, reference: "ref_123" } } }) })
  assert.equal((await confirmed.submit({ snapshot: snapshot().snapshot, account_id: id.account,
    attempt_id: id.attempt })).status, "confirmed_order")
  assert.equal(recovery.readReviewedRecovery(confirmedStore).record.state, "confirmed")
})

test("cancelled preparation and unresolved attempts never initiate a second request", async () => {
  const store = memory(); let calls = 0
  const controller = recovery.createReviewedSubmissionController({ reviewed_storage: store,
    legacy_storage: memory(), transport: async () => { calls++; throw Error("unexpected") } })
  const input = { snapshot: snapshot().snapshot, account_id: id.account,
    attempt_id: id.attempt, can_submit: () => false }
  assert.equal((await controller.submit(input)).status, "cancelled")
  assert.equal(store.getItem(recovery.REVIEWED_RECOVERY_KEY), null)
  assert.equal(calls, 0)
  const first = prepare(snapshot(), store)
  assert.equal(first.status, "prepared")
  assert.equal((await controller.submit({ ...input, can_submit: () => true })).status,
    "recovery_required")
  assert.equal(calls, 0)
  assert.equal(recovery.retireRejectedReviewedAttempt(store, first.record), "invalid")
})

test("cart refresh only grants evidence after a complete successful current read", async () => {
  const values = memory()
  const controller = storageLib.createCartPersistStorage({ getStorage: () => values })
  const store = cart.createCartStore({ controller, skipHydration: true })
  assert.equal(store.getState().getReviewedVerification(), null)
  await store.persist.rehydrate()
  const base = model.buildOrdinaryCartItem({ product: {
    id: id.product, name: "Test", price: 1200.01, stock: 10, variant_mode: "none",
    available_stock: 10, has_in_stock_combination: false,
    catalogue_min_amount_kobo: 120001, catalogue_max_amount_kobo: 120001,
    images: [], vendor_id: id.product2 }, quantity: 1 })
  assert.equal(store.getState().addItem(base), "applied")
  assert.equal(store.getState().getReviewedVerification(), null)
  const current = async (items) => new Map(items.map((line) => [line.cartLineId,
    { status: "current", unit_amount_kobo: 120001, stock: 10 }]))
  assert.equal(await store.getState().refreshPrices(current, true), "applied")
  const first = store.getState().getReviewedVerification()
  assert.ok(first)
  assert.equal(first.cart_content, reviewed.reviewedCartContent(store.getState().items))
  assert.equal(await store.getState().refreshPrices(current, true), "unchanged")
  assert.ok(store.getState().getReviewedVerification().serial > first.serial)
  store.getState().updateQuantity(base.cartLineId, 2)
  assert.equal(store.getState().getReviewedVerification(), null)
  await store.getState().refreshPrices(async () => new Map(), true)
  assert.equal(store.getState().getReviewedVerification(), null)
  store.getState().cancelPriceRefresh()
  assert.equal(store.getState().getReviewedVerification(), null)
  assert.equal(cart.evaluateOrdinaryCartCheckout(store.getState().items, true, "healthy").reason,
    "INVALID_TOTAL")
})
