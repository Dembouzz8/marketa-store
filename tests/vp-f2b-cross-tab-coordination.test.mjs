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
      esModuleInterop: true }, fileName: file,
  }).outputText
  const moduleRecord = { exports: {} }
  vm.runInNewContext(output, { module: moduleRecord, exports: moduleRecord.exports,
    console, URL, Date, BigInt, JSON, Object,
    require(name) { return name in mocks ? mocks[name] : nativeRequire(name) },
    ...globals }, { filename: file })
  return moduleRecord.exports
}

const ids = {
  account: "55555555-5555-4555-8555-555555555555",
  otherAccount: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  product: "11111111-1111-4111-8111-111111111111",
  first: "66666666-6666-4666-8666-666666666666",
  second: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  continuity: "88888888-8888-4888-8888-888888888888",
}
const shipping = { address: "12 Market Road", city: "Lagos", state: "Lagos" }

function lockManager() {
  let held = false
  return { get held() { return held },
    async request(_name, options, action) {
      assert.equal(_name, "marketa-reviewed-checkout-attempt:mutation-v1")
      assert.equal(options.mode, "exclusive")
      assert.equal(options.ifAvailable, true)
      if (held) return action(null)
      held = true
      try { return await action({ name: _name }) }
      finally { held = false }
    },
  }
}

function runtime(locks) {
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
  const flow = load("src/lib/reviewed-checkout-flow.ts", {
    "@/lib/reviewed-recovery": recovery, "@/lib/reviewed-checkout": reviewed,
    "@/lib/paystack-destination": destination,
  })
  const cleanup = load("src/lib/reviewed-payment-cleanup.ts", {
    "@/lib/reviewed-recovery": recovery,
  })
  const coordination = load("src/lib/reviewed-checkout-coordination.ts", {}, {
    navigator: locks === undefined ? undefined : { locks },
  })
  // Separate module evaluations model independent browser runtimes and gates.
  let gateOwner = null
  return { reviewed, recovery, flow, cleanup, coordination, gate: {
    acquire(owner) { if (gateOwner) return false; gateOwner = owner; return true },
    release(owner) { if (gateOwner === owner) gateOwner = null },
  } }
}

function snapshot(runtimeValue, account = ids.account) {
  const items = [{ kind: "ordinary", cartLineId: `ordinary:${ids.product}`,
    product: { id: ids.product, name: "Test item", price: 1200.01, images: [] },
    quantity: 1, stock_snapshot: 99, unit_amount_kobo: 120001,
    price_status: "current", availability: "available" }]
  const verification = { serial: 1, cart_content: runtimeValue.reviewed.reviewedCartContent(items) }
  const result = runtimeValue.reviewed.createReviewedCheckoutSnapshot({ items,
    hydrated: true, storage_status: "healthy", variant_checkout_enabled: true,
    verification, account_id: account, shipping_address: shipping,
    cart_continuity_id: ids.continuity })
  assert.equal(result.ok, true)
  return result.snapshot
}

function memory() {
  const values = new Map()
  let onMissing = null
  return { values,
    getItem(key) {
      if (key === "marketa-reviewed-checkout-attempt" && !values.has(key) && onMissing) {
        const callback = onMissing; onMissing = null; callback()
        return null // The first tab already observed the old missing value.
      }
      return values.get(key) ?? null
    },
    setItem(key, value) { values.set(key, value) },
    removeItem(key) { values.delete(key) },
    onMissing(callback) { onMissing = callback },
  }
}

function deferred() {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

function outcome(request, total = 120001) {
  return { status: 200, body: { ok: true, data: {
    order_id: "77777777-7777-4777-8777-777777777777", reference: "ref_123",
    authorization_url: "https://checkout.paystack.com/abc",
    checkout_attempt_id: request.checkout_attempt_id, reused: false,
    total_amount_kobo: total,
  } } }
}

function prepare(tab, storage, attempt = ids.first, account = ids.account) {
  return tab.recovery.prepareReviewedAttempt({ snapshot: snapshot(tab, account),
    account_id: account, attempt_id: attempt, reviewed_storage: storage,
    legacy_storage: memory(), now: () => "2026-12-16T00:00:00.000Z" })
}

async function newPayment(tab, storage, attempt, transport, account = ids.account) {
  const owner = Symbol("same-runtime-payment")
  if (!tab.gate.acquire(owner)) return { status: "local_busy" }
  try {
    return await tab.coordination.withReviewedCheckoutLock(async () => {
      const existing = tab.recovery.readReviewedRecoveryForAccount(storage, account)
      if (existing.status !== "missing") return { status: existing.status === "valid"
        ? "recovery_required" : existing.status }
      return tab.recovery.createReviewedSubmissionController({
        reviewed_storage: storage, legacy_storage: memory(), transport,
      }).submit({ snapshot: snapshot(tab, account), account_id: account,
        attempt_id: attempt })
    })
  } finally { tab.gate.release(owner) }
}

test("baseline: independent runtimes can submit two IDs after a stale missing read", async () => {
  const first = runtime(), second = runtime()
  assert.notEqual(first.recovery, second.recovery)
  const shared = memory(), legacy = memory(), transported = []
  let secondPromise
  const submit = (tab, attempt) => {
    const owner = Symbol("local-payment-gate")
    assert.equal(tab.gate.acquire(owner), true)
    const controller = tab.recovery.createReviewedSubmissionController({
      reviewed_storage: shared, legacy_storage: legacy,
      transport: async (request) => { transported.push(request.checkout_attempt_id)
        throw Error("controlled uncertain transport") },
    })
    return controller.submit({ snapshot: snapshot(tab), account_id: ids.account,
      attempt_id: attempt }).finally(() => tab.gate.release(owner))
  }
  shared.onMissing(() => { secondPromise = submit(second, ids.second) })
  const firstPromise = submit(first, ids.first)
  const outcomes = await Promise.all([firstPromise, secondPromise])
  assert.deepEqual(outcomes.map((outcome) => outcome.status), ["uncertain", "uncertain"])
  assert.deepEqual(transported, [ids.second, ids.first])
  const current = first.recovery.readReviewedRecovery(shared)
  assert.equal(current.status, "valid")
  assert.equal(current.record.checkout_attempt_id, ids.first)
  assert.equal(current.record.state, "submitted")
  assert.notEqual(current.record.checkout_attempt_id, ids.second)
})

test("baseline: a late valid outcome loses its recovery evidence after replacement", async () => {
  const first = runtime(), second = runtime(), shared = memory(), legacy = memory()
  const late = deferred(), sent = []
  let secondPromise
  const firstController = first.recovery.createReviewedSubmissionController({
    reviewed_storage: shared, legacy_storage: legacy,
    transport: async (request) => { sent.push(request.checkout_attempt_id)
      throw Error("first transport uncertain") },
  })
  const secondController = second.recovery.createReviewedSubmissionController({
    reviewed_storage: shared, legacy_storage: legacy,
    transport: async (request) => { sent.push(request.checkout_attempt_id)
      return late.promise },
  })
  shared.onMissing(() => { secondPromise = secondController.submit({
    snapshot: snapshot(second), account_id: ids.account, attempt_id: ids.second }) })
  const firstResult = await firstController.submit({ snapshot: snapshot(first),
    account_id: ids.account, attempt_id: ids.first })
  assert.equal(firstResult.status, "uncertain")
  late.resolve(outcome({ checkout_attempt_id: ids.second }))
  const lateResult = await secondPromise
  assert.equal(lateResult.status, "recovery_required")
  assert.deepEqual(sent, [ids.second, ids.first])
  assert.equal(first.recovery.readReviewedRecovery(shared).record.checkout_attempt_id, ids.first)
})

test("exclusive non-queuing lock prevents competing new IDs and preserves exact replay", async () => {
  const locks = lockManager(), first = runtime(locks), second = runtime(locks)
  assert.notEqual(first.coordination, second.coordination)
  const storage = memory(), pending = deferred(), sent = []
  const firstAction = newPayment(first, storage, ids.first, async (request) => {
    sent.push(request.checkout_attempt_id)
    return pending.promise
  })
  const secondAction = await newPayment(second, storage, ids.second, async (request) => {
    sent.push(request.checkout_attempt_id)
    return outcome(request)
  })
  assert.equal(secondAction.status, "contended")
  assert.equal(locks.held, true)
  assert.deepEqual(sent, [ids.first])
  pending.reject(Error("uncertain transport"))
  const original = await firstAction
  assert.equal(original.status, "acquired")
  assert.equal(original.value.status, "uncertain")
  assert.equal(locks.held, false)
  const record = first.recovery.readReviewedRecovery(storage).record
  assert.equal(record.state, "submitted")
  assert.equal(record.checkout_attempt_id, ids.first)
  const later = await newPayment(second, storage, ids.second, async (request) => {
    sent.push(request.checkout_attempt_id); return outcome(request)
  })
  assert.equal(later.status, "acquired")
  assert.equal(later.value.status, "recovery_required")
  const replay = await second.coordination.withReviewedCheckoutLock(() =>
    second.flow.recoverReviewedAttempt({ storage, record, account_id: ids.account,
      transport: async (request) => { sent.push(request.checkout_attempt_id); return outcome(request) } }))
  assert.equal(replay.status, "acquired")
  assert.equal(replay.value.status, "initialized")
  assert.deepEqual(sent, [ids.first, ids.first])
})

test("prepared submission, submitted recovery, and different accounts contend on one lock", async () => {
  const locks = lockManager(), first = runtime(locks), second = runtime(locks)
  const storage = memory(), prepared = prepare(first, storage).record
  const pending = deferred(), sent = []
  const submit = first.coordination.withReviewedCheckoutLock(() =>
    first.flow.submitPreparedReviewedAttempt({ storage, record: prepared,
      snapshot: snapshot(first), account_id: ids.account, can_continue: () => true,
      transport: async (request) => { sent.push(request.checkout_attempt_id); return pending.promise } }))
  const otherPrepared = await second.coordination.withReviewedCheckoutLock(() =>
    second.flow.submitPreparedReviewedAttempt({ storage, record: prepared,
      snapshot: snapshot(second), account_id: ids.account, can_continue: () => true,
      transport: async (request) => { sent.push(request.checkout_attempt_id); return outcome(request) } }))
  const otherAccount = await newPayment(second, storage, ids.second,
    async (request) => { sent.push(request.checkout_attempt_id); return outcome(request) },
    ids.otherAccount)
  assert.equal(otherPrepared.status, "contended")
  assert.equal(otherAccount.status, "contended")
  assert.deepEqual(sent, [ids.first])
  pending.resolve(outcome({ checkout_attempt_id: ids.first }))
  assert.equal((await submit).value.status, "initialized")
  assert.equal(first.recovery.readReviewedRecovery(storage).record.checkout_attempt_id, ids.first)
})

test("two deliberate recovery actions cannot transport together", async () => {
  const locks = lockManager(), first = runtime(locks), second = runtime(locks)
  const storage = memory(), prepared = prepare(first, storage).record
  const submitted = { ...prepared, state: "submitted" }
  assert.equal(first.recovery.transitionReviewedRecovery(storage, prepared, submitted), "saved")
  const pending = deferred(), sent = []
  const firstAction = first.coordination.withReviewedCheckoutLock(() =>
    first.flow.recoverReviewedAttempt({ storage, record: submitted, account_id: ids.account,
      transport: async (request) => { sent.push(request.checkout_attempt_id); return pending.promise } }))
  const secondAction = await second.coordination.withReviewedCheckoutLock(() =>
    second.flow.recoverReviewedAttempt({ storage, record: submitted, account_id: ids.account,
      transport: async (request) => { sent.push(request.checkout_attempt_id); return outcome(request) } }))
  assert.equal(secondAction.status, "contended")
  assert.deepEqual(sent, [ids.first])
  pending.resolve(outcome({ checkout_attempt_id: ids.first }))
  assert.equal((await firstAction).value.status, "initialized")
  assert.deepEqual(sent, [ids.first])
})

test("a new Pay action cannot displace a submitted recovery in another tab", async () => {
  const locks = lockManager(), first = runtime(locks), second = runtime(locks)
  const storage = memory(), prepared = prepare(first, storage).record
  const submitted = { ...prepared, state: "submitted" }
  assert.equal(first.recovery.transitionReviewedRecovery(storage, prepared, submitted), "saved")
  const pending = deferred(), sent = []
  const recoveryAction = first.coordination.withReviewedCheckoutLock(() =>
    first.flow.recoverReviewedAttempt({ storage, record: submitted, account_id: ids.account,
      transport: async (request) => { sent.push(request.checkout_attempt_id); return pending.promise } }))
  const payAction = await newPayment(second, storage, ids.second,
    async (request) => { sent.push(request.checkout_attempt_id); return outcome(request) })
  assert.equal(payAction.status, "contended")
  pending.resolve(outcome({ checkout_attempt_id: ids.first }))
  assert.equal((await recoveryAction).value.status, "initialized")
  assert.deepEqual(sent, [ids.first])
  assert.equal(second.recovery.readReviewedRecovery(storage).record.checkout_attempt_id, ids.first)
})

test("unsupported or rejected Web Locks fail closed without changing evidence", async () => {
  const storage = memory(), unsupported = runtime(), rejected = runtime({
    request() { return Promise.reject(Error("lock unavailable")) },
  })
  for (const tab of [unsupported, rejected]) {
    const result = await newPayment(tab, storage, ids.first,
      async () => { throw Error("transport must not run") })
    assert.equal(result.status, "unavailable")
    assert.equal(tab.recovery.readReviewedRecovery(storage).status, "missing")
  }
})

test("locked read or write failures preserve existing bytes and release ownership", async () => {
  const locks = lockManager(), tab = runtime(locks), storage = memory()
  const existing = prepare(tab, storage).record
  const bytes = storage.getItem(tab.recovery.REVIEWED_RECOVERY_KEY)
  const failedRead = { ...storage, getItem() { throw Error("read failed") } }
  const read = await tab.coordination.withReviewedCheckoutLock(() =>
    tab.recovery.readReviewedRecovery(failedRead))
  assert.equal(read.value.status, "storage_unavailable")
  const failedWrite = { ...storage, setItem() { throw Error("write failed") } }
  const write = await tab.coordination.withReviewedCheckoutLock(() =>
    tab.recovery.transitionReviewedRecovery(failedWrite, existing,
      { ...existing, state: "submitted" }))
  assert.equal(write.value, "storage_unavailable")
  assert.equal(storage.getItem(tab.recovery.REVIEWED_RECOVERY_KEY), bytes)
  assert.equal(locks.held, false)
})

test("failed prepared or submitted writes never dispatch transport", async () => {
  for (const failureAt of [1, 2]) {
    const locks = lockManager(), tab = runtime(locks), storage = memory()
    let writes = 0, sent = 0
    const failing = { ...storage, setItem(key, value) {
      writes++
      if (writes === failureAt) throw Error("controlled write failure")
      storage.setItem(key, value)
    } }
    const result = await newPayment(tab, failing, ids.first,
      async (request) => { sent++; return outcome(request) })
    assert.equal(result.status, "acquired")
    assert.equal(result.value.status, "storage_unavailable")
    assert.equal(sent, 0)
    assert.equal(locks.held, false)
    const existing = tab.recovery.readReviewedRecovery(storage)
    assert.equal(existing.status, failureAt === 1 ? "missing" : "valid")
    if (existing.status === "valid") assert.equal(existing.record.state, "prepared")
  }
})

test("invalid provider response remains submitted and a late valid response retains its original ID", async () => {
  const locks = lockManager(), tab = runtime(locks), storage = memory()
  const firstAction = await newPayment(tab, storage, ids.first,
    async () => ({ status: 200, body: { ok: true, data: { bad: true } } }))
  assert.equal(firstAction.value.status, "uncertain")
  const submitted = tab.recovery.readReviewedRecovery(storage).record
  assert.equal(submitted.state, "submitted")
  const later = await tab.coordination.withReviewedCheckoutLock(() =>
    tab.flow.recoverReviewedAttempt({ storage, record: submitted, account_id: ids.account,
      transport: async (request) => outcome(request) }))
  assert.equal(later.value.status, "initialized")
  assert.equal(later.value.record.checkout_attempt_id, ids.first)
})

test("prepared discard and confirmed cleanup wait for a competing operation", async () => {
  const locks = lockManager(), first = runtime(locks), second = runtime(locks)
  const storage = memory(), prepared = prepare(first, storage).record
  const pending = deferred()
  const owner = first.coordination.withReviewedCheckoutLock(async () => pending.promise)
  const discard = await second.coordination.withReviewedCheckoutLock(() =>
    second.recovery.retirePreparedReviewedAttempt(storage, prepared, ids.account))
  assert.equal(discard.status, "contended")
  assert.equal(second.recovery.readReviewedRecovery(storage).record.state, "prepared")
  pending.resolve()
  await owner
  const retired = await second.coordination.withReviewedCheckoutLock(() =>
    second.recovery.retirePreparedReviewedAttempt(storage, prepared, ids.account))
  assert.equal(retired.value, "saved")

  const fresh = prepare(first, storage).record
  const submitted = { ...fresh, state: "submitted" }
  assert.equal(first.recovery.transitionReviewedRecovery(storage, fresh, submitted), "saved")
  const confirmed = { ...submitted, state: "confirmed",
    order_id: "77777777-7777-4777-8777-777777777777", reference: "ref_123",
    cleanup: { status: "pending" } }
  assert.equal(first.recovery.transitionReviewedRecovery(storage, submitted, confirmed), "saved")
  let clears = 0
  const settle = (tab) => tab.coordination.withReviewedCheckoutLock(() =>
    tab.cleanup.settleReviewedConfirmedCart({ storage, record: confirmed,
      account_id: ids.account, order_id: confirmed.order_id, reference: confirmed.reference,
      cart_ready: () => true, current_fingerprint: () => confirmed.identity_only_cart_fingerprint,
      current_continuity: () => confirmed.cart_continuity_id,
      clear_cart: () => { clears++; return "applied" }, is_current: () => true }))
  const pending2 = deferred()
  const cleanupOwner = first.coordination.withReviewedCheckoutLock(async () => pending2.promise)
  const blocked = await settle(second)
  assert.equal(blocked.status, "contended")
  assert.equal(clears, 0)
  pending2.resolve()
  await cleanupOwner
  assert.equal((await settle(first)).value, "cleared")
  assert.equal((await settle(second)).value, "mismatch")
  assert.equal(clears, 1)
})
