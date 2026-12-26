import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import vm from "node:vm"
import ts from "typescript"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const source = fs.readFileSync(path.join(root, "supabase/functions/handle-checkout/index.ts"), "utf8")
const compiled = ts.transpileModule(source.slice(source.indexOf("const MAX_BODY_BYTES")), {
  compilerOptions: { module: ts.ModuleKind.None, target: ts.ScriptTarget.ES2022 },
}).outputText
const id = {
  customer: "11111111-1111-4111-8111-111111111111",
  product: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  second: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  variant: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  otherVariant: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  attempt: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
  order: "ffffffff-ffff-4fff-8fff-ffffffffffff",
}
const customer = { id: id.customer, email: "buyer@example.com", name: "Ada Buyer", phone: "+2348000000000" }
const shipping = { address: "1 Market Street", city: "Lagos", state: "Lagos" }
const ordinary = (price = 100, quantity = 1, product_id = id.product) => ({ product_id, quantity, reviewed_unit_amount_kobo: price })
const variant = (price = 200, quantity = 1, product_variant_id = id.variant) => ({ product_id: id.product, product_variant_id, quantity, reviewed_unit_amount_kobo: price })
const body = (items) => ({ checkout_attempt_id: id.attempt, shipping_address: shipping, items })
const legacy = (items = [{ product_id: id.product, quantity: 1 }]) => body(items)

function harness(options = {}) {
  const calls = { rpc: [], fetch: [], updates: [], reads: [] }
  const attemptReads = [...(options.attemptReads ?? [null])]
  const orderReads = [...(options.orderReads ?? [null])]
  let handler
  let context
  const realm = (value) => vm.runInContext(`JSON.parse(${JSON.stringify(JSON.stringify(value))})`, context)
  const result = (value) => realm(value ?? { data: null, error: null })
  const supabase = {
    auth: { async getUser() { return result(options.auth ?? { data: { user: { id: customer.id, email: customer.email } }, error: null }) } },
    from(table) {
      let updatePayload
      const query = {
        select(columns) { calls.reads.push({ table, columns }); return query },
        eq() { return query },
        update(payload) { updatePayload = payload; calls.updates.push({ table, payload }); return query },
        async maybeSingle() {
          if (table === "customer_profiles") return result(options.profile ?? { data: { full_name: customer.name, phone: customer.phone }, error: null })
          if (table === "checkout_attempts") return result(attemptReads.shift())
          if (table === "orders") return result(orderReads.shift())
          throw Error(`Unexpected maybeSingle: ${table}`)
        },
        async single() {
          assert.ok(updatePayload)
          if (table === "orders") return result(options.orderUpdate ?? { data: { id: id.order }, error: null })
          if (table === "checkout_attempts") return result(options.attemptUpdate ?? { data: { checkout_attempt_id: id.attempt }, error: null })
          throw Error(`Unexpected single: ${table}`)
        },
        then(resolve, reject) {
          if (table !== "order_items") throw Error(`Unexpected list: ${table}`)
          return Promise.resolve(result(options.lines ?? { data: [], error: null })).then(resolve, reject)
        },
      }
      return query
    },
    async rpc(name, args) {
      calls.rpc.push({ name, args })
      if (options.rpcThrows) throw Error("ambiguous database transport")
      return result(options.rpc ?? { data: [{
        construction_outcome: "constructed",
        constructed_order_id: id.order,
        constructed_total_amount_kobo: "100",
        constructed_item_count: 1,
      }], error: null })
    },
  }
  context = vm.createContext({
    crypto: globalThis.crypto, TextDecoder, TextEncoder, Request, Response, Headers, URL,
    console: { error() {} }, createClient: () => supabase,
    Deno: { env: { get(name) { return {
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "mock-key",
      STOREFRONT_URL: "https://marketa.example",
      PAYSTACK_SECRET_KEY: "mock-key",
      VARIANT_CHECKOUT_ENABLED: options.variantGate ? "true" : undefined,
    }[name] } } },
    serve(value) { handler = value },
    async fetch(url, init) {
      calls.fetch.push({ url, init })
      if (options.providerThrows) throw Error("ambiguous provider response")
      return { ok: true, async json() { return realm({ status: true, data: {
        reference: "TEST_ref", authorization_url: "https://checkout.paystack.test/go",
      } }) } }
    },
  })
  vm.runInContext(compiled, context, { filename: "handle-checkout/index.ts" })
  return {
    calls,
    validate(value) { return vm.runInContext(`validateCheckout(JSON.parse(${JSON.stringify(JSON.stringify(value))}))`, context) },
    async fingerprint(value) {
      const normalized = this.validate(value)
      assert.equal(normalized.ok, true)
      return vm.runInContext(`createRequestFingerprint(JSON.parse(${JSON.stringify(JSON.stringify(normalized.value))}), JSON.parse(${JSON.stringify(JSON.stringify(customer))}))`, context)
    },
    async post(value) {
      const response = await handler(new Request("https://functions.example/handle-checkout", {
        method: "POST", headers: { authorization: "Bearer mock", "content-type": "application/json" },
        body: JSON.stringify(value),
      }))
      return { status: response.status, data: await response.json() }
    },
  }
}

async function stored(h, request, overrides = {}) {
  const normalized = h.validate(request).value
  const total = normalized.items.reduce((sum, item) => sum + (item.reviewed_unit_amount_kobo ?? 100) * item.quantity, 0)
  const attempt = {
    checkout_attempt_id: id.attempt, order_id: id.order,
    request_fingerprint: await h.fingerprint(request),
    reviewed_price_contract_version: normalized.mode === "reviewed_v1" ? 1 : null,
    payment_reference: "TEST_ref", payment_authorization_url: "https://checkout.paystack.test/go",
    expires_at: new Date(Date.now() + 60_000).toISOString(),
    ...overrides.attempt,
  }
  const order = {
    id: id.order, checkout_attempt_id: id.attempt, customer_id: customer.id,
    customer_email: customer.email, customer_name: customer.name, customer_phone: customer.phone,
    shipping_address: shipping, status: "pending", payment_ref: "TEST_ref",
    total_amount_kobo: String(total), currency: "NGN", financial_contract_version: 2,
    ...overrides.order,
  }
  const lines = normalized.items.map((item) => {
    const unit = item.reviewed_unit_amount_kobo ?? 100
    return { product_id: item.product_id, product_variant_id: item.product_variant_id ?? null,
      quantity: item.quantity, unit_amount_kobo: String(unit), gross_amount_kobo: String(unit * item.quantity),
      currency: "NGN", financial_contract_version: 2 }
  })
  return { attempt, order, lines: overrides.lines ?? lines, total }
}

test("reviewed input validates complete carts and combines only matching duplicate identities", () => {
  const h = harness({ variantGate: true })
  for (const items of [[ordinary()], [variant()], [ordinary(), variant()],
    [variant(100, 1, id.variant), variant(200, 1, id.otherVariant)],
    [ordinary(999999999999)], [ordinary(100.0)]]) {
    assert.equal(h.validate(body(items)).ok, true)
  }
  const combined = h.validate(body([ordinary(100, 2), ordinary(100, 3)]))
  assert.equal(combined.ok, true)
  assert.equal(combined.value.items[0].quantity, 5)
  for (const items of [
    [ordinary(), { product_id: id.second, quantity: 1 }],
    [ordinary(null)], [ordinary("100")], [ordinary(true)], [ordinary({})], [ordinary([])],
    [ordinary(0)], [ordinary(-1)], [ordinary(1.5)], [ordinary(1000000000000)],
    [ordinary(Number.POSITIVE_INFINITY)], [ordinary(100), ordinary(101)],
    [ordinary(100, 50), ordinary(100, 50)],
    [ordinary(), { product_id: id.second, quantity: "1", reviewed_unit_amount_kobo: 100 }],
    [{ ...ordinary(), vendor_id: id.customer }],
  ]) assert.equal(h.validate(body(items)).ok, false, JSON.stringify(items))
})

test("legacy fixture, pricing domain, order independence and price binding", async () => {
  const h = harness()
  assert.equal(await h.fingerprint(legacy([{ product_id: id.product, quantity: 2 }])),
    "2d448ad233bc5e52366aaaca3a0331974dc88f2e8b4b0264ab27ab5ee4513968")
  const first = body([ordinary(100), ordinary(200, 1, id.second)])
  const reversed = body([...first.items].reverse())
  const digest = await h.fingerprint(first)
  assert.match(digest, /^[0-9a-f]{64}$/u)
  const canonical = JSON.stringify({
    customer_id: customer.id, customer_email: customer.email,
    customer_name: customer.name, customer_phone: customer.phone,
    shipping_address: shipping, items: h.validate(first).value.items,
  })
  assert.equal(digest, createHash("sha256")
    .update(`marketa-checkout-reviewed-v1\n${canonical}`, "utf8").digest("hex"))
  assert.equal(digest, await h.fingerprint(reversed))
  assert.notEqual(digest, await h.fingerprint(body([ordinary(101), ordinary(199, 1, id.second)])))
  assert.equal(await h.fingerprint(body([ordinary(100, 2)])),
    await h.fingerprint(body([ordinary(100), ordinary(100)])))
  assert.notEqual(digest, await h.fingerprint(body([ordinary(100, 2), ordinary(200, 1, id.second)])))
  assert.notEqual(digest, await h.fingerprint({ ...first, shipping_address: { ...shipping, city: "Abuja" } }))
  assert.match(source, /marketa-checkout-reviewed-v1\\n\$\{canonicalRequest\}/u)
  assert.match(fs.readFileSync(path.join(root, "src/lib/checkout-separation.ts"), "utf8"),
    /fingerprint: fingerprintVariantItems\(requestItems\)/u)
})

test("new reviewed construction uses trusted amount once and legacy cannot construct", async () => {
  const reviewed = harness()
  const success = await reviewed.post(body([ordinary()]))
  assert.equal(success.status, 200)
  assert.equal(success.data.data.total_amount_kobo, 100)
  assert.equal(reviewed.calls.rpc.length, 1)
  assert.deepEqual(JSON.parse(JSON.stringify(reviewed.calls.rpc[0].args.p_items)), [ordinary()])
  assert.equal(JSON.parse(reviewed.calls.fetch[0].init.body).amount, 100)
  assert.equal(reviewed.calls.fetch.length, 1)
  assert.equal(reviewed.calls.updates.length, 2)
  assert.equal(Object.hasOwn(reviewed.calls.updates[1].payload, "reviewed_price_contract_version"), false)
  const old = harness()
  const blocked = await old.post(legacy())
  assert.equal(blocked.status, 409)
  assert.equal(blocked.data.error.code, "REVIEWED_PRICE_REQUIRED")
  assert.equal(old.calls.rpc.length, 0)
  assert.equal(old.calls.fetch.length, 0)
})

test("exact stale error maps to PRICE_CHANGED; other failures and inconsistent totals do not pay", async () => {
  for (const [error, expected] of [
    [{ code: "PZ201", message: "Reviewed checkout price is stale." }, "PRICE_CHANGED"],
    [{ code: "PZ201", message: "other" }, "SERVICE_UNAVAILABLE"],
    [{ code: "23514", message: "Variant checkout inventory is unavailable." }, "INSUFFICIENT_STOCK"],
  ]) {
    const h = harness({ rpc: { data: null, error } })
    const response = await h.post(body([ordinary()]))
    assert.equal(response.data.error.code, expected)
    assert.equal(h.calls.fetch.length, 0)
  }
  const mismatch = harness({ rpc: { data: [{ construction_outcome: "constructed",
    constructed_order_id: id.order, constructed_total_amount_kobo: "101", constructed_item_count: 1 }], error: null } })
  assert.equal((await mismatch.post(body([ordinary()]))).data.error.code, "CHECKOUT_INITIALIZING")
  assert.equal(mismatch.calls.fetch.length, 0)
  const malformed = harness({ rpc: { data: [], error: null } })
  assert.equal((await malformed.post(body([ordinary()]))).data.error.code, "CHECKOUT_INITIALIZING")
  assert.equal(malformed.calls.fetch.length, 0)
})

test("variant gate and provider uncertainty remain conservative", async () => {
  const gated = harness()
  assert.equal((await gated.post(body([variant()]))).data.error.code, "INVALID_ITEMS")
  assert.equal(gated.calls.rpc.length, 0)
  const enabled = harness({ variantGate: true, rpc: { data: [{ construction_outcome: "constructed",
    constructed_order_id: id.order, constructed_total_amount_kobo: "200", constructed_item_count: 1 }], error: null } })
  assert.equal((await enabled.post(body([variant()]))).status, 200)
  assert.equal(enabled.calls.rpc.length, 1)
  const uncertain = harness({ providerThrows: true })
  assert.equal((await uncertain.post(body([ordinary()]))).data.error.code, "CHECKOUT_INITIALIZING")
  assert.equal(uncertain.calls.fetch.length, 1)
})

test("compatible reviewed and legacy saved authorizations use stored totals without provider calls", async () => {
  for (const request of [body([ordinary()]), legacy()]) {
    const seed = harness()
    const fixture = await stored(seed, request)
    const h = harness({ attemptReads: [{ data: fixture.attempt, error: null }],
      orderReads: [{ data: fixture.order, error: null }], lines: { data: fixture.lines, error: null } })
    const response = await h.post(request)
    assert.equal(response.status, 200)
    assert.equal(response.data.data.reused, true)
    assert.equal(response.data.data.total_amount_kobo, fixture.total)
    assert.equal(h.calls.rpc.length, 0)
    assert.equal(h.calls.fetch.length, 0)
    assert.ok(h.calls.reads.some((read) => read.table === "order_items"))
  }
})

test("read-only recovery rejects version, identity, price, money and ownership corruption", async () => {
  const request = body([ordinary(100), variant(200)])
  const seed = harness({ variantGate: true })
  const fixture = await stored(seed, request)
  const changes = [
    { attempt: { reviewed_price_contract_version: null } },
    { attempt: { reviewed_price_contract_version: 2 } },
    { attempt: { request_fingerprint: "a".repeat(64) } },
    { attempt: { checkout_attempt_id: id.second } },
    { order: { customer_id: id.second } },
    { order: { customer_email: "other@example.com" } },
    { order: { shipping_address: { ...shipping, city: "Abuja" } } },
    { order: { total_amount_kobo: "301" } },
    { order: { currency: "USD" } },
    { order: { financial_contract_version: 1 } },
    { lines: [{ ...fixture.lines[0], unit_amount_kobo: "101", gross_amount_kobo: "101" }, fixture.lines[1]] },
    { lines: [{ ...fixture.lines[0], unit_amount_kobo: "101", gross_amount_kobo: "101" },
      { ...fixture.lines[1], unit_amount_kobo: "199", gross_amount_kobo: "199" }] },
    { lines: [{ ...fixture.lines[0], product_id: id.second }, fixture.lines[1]] },
    { lines: [{ ...fixture.lines[0], quantity: 2 }, fixture.lines[1]] },
    { lines: [fixture.lines[0], fixture.lines[0]] },
    { lines: [{ ...fixture.lines[0], unit_amount_kobo: "bad" }, fixture.lines[1]] },
    { lines: [{ ...fixture.lines[0], gross_amount_kobo: "101" }, fixture.lines[1]] },
  ]
  for (const change of changes) {
    const attempt = { ...fixture.attempt, ...change.attempt }
    const order = { ...fixture.order, ...change.order }
    const h = harness({ variantGate: true,
      attemptReads: [{ data: attempt, error: null }],
      orderReads: [{ data: order, error: null }],
      lines: { data: change.lines ?? fixture.lines, error: null } })
    const response = await h.post(request)
    assert.notEqual(response.status, 200, JSON.stringify(change))
    assert.equal(h.calls.rpc.length, 0)
    assert.equal(h.calls.fetch.length, 0)
  }
  const missing = { ...fixture.attempt }
  delete missing.reviewed_price_contract_version
  const h = harness({ variantGate: true, attemptReads: [{ data: missing, error: null }] })
  assert.equal((await h.post(request)).status, 409)
})

test("mode downgrades, expired/nonpending attempts and malformed provider data never reuse URLs", async () => {
  for (const request of [body([ordinary()]), legacy()]) {
    const fixture = await stored(harness(), request)
    const wrongVersion = request.items[0].reviewed_unit_amount_kobo === undefined ? 1 : null
    const cases = [
      { attempt: { reviewed_price_contract_version: wrongVersion } },
      { attempt: { expires_at: new Date(Date.now() - 60_000).toISOString() } },
      { attempt: { payment_reference: "bad reference" } },
      { attempt: { payment_authorization_url: "http://unsafe.example" } },
      { order: { status: "cancelled" } },
    ]
    for (const change of cases) {
      const h = harness({
        attemptReads: [{ data: { ...fixture.attempt, ...change.attempt }, error: null }],
        orderReads: [{ data: { ...fixture.order, ...change.order }, error: null }],
        lines: { data: fixture.lines, error: null },
      })
      const response = await h.post(request)
      assert.notEqual(response.status, 200)
      assert.equal(h.calls.rpc.length, 0)
      assert.equal(h.calls.fetch.length, 0)
    }
  }
})

test("already_constructed and ambiguous database outcomes use the same stored-line authority", async () => {
  const request = body([ordinary()])
  const seed = harness()
  const fixture = await stored(seed, request)
  for (const rpc of [
    { data: [{ construction_outcome: "already_constructed", constructed_order_id: id.order,
      constructed_total_amount_kobo: "100", constructed_item_count: 1 }], error: null },
    { data: [], error: null },
    { data: null, error: { code: "XX000", message: "unknown" } },
  ]) {
    const h = harness({ rpc,
      attemptReads: [null, { data: fixture.attempt, error: null }],
      orderReads: [null, { data: fixture.order, error: null }],
      lines: { data: fixture.lines, error: null } })
    const response = await h.post(request)
    assert.equal(response.status, 200)
    assert.equal(response.data.data.reused, true)
    assert.equal(h.calls.rpc.length, 1)
    assert.equal(h.calls.fetch.length, 0)
  }
  const corrupt = harness({
    rpc: { data: [{ construction_outcome: "already_constructed", constructed_order_id: id.order,
      constructed_total_amount_kobo: "100", constructed_item_count: 1 }], error: null },
    attemptReads: [null, { data: fixture.attempt, error: null }],
    orderReads: [null, { data: fixture.order, error: null }],
    lines: { data: [{ ...fixture.lines[0], unit_amount_kobo: "101", gross_amount_kobo: "101" }], error: null },
  })
  assert.equal((await corrupt.post(request)).status, 409)
  assert.equal(corrupt.calls.fetch.length, 0)
  const transport = harness({ rpcThrows: true,
    attemptReads: [null, { data: fixture.attempt, error: null }],
    orderReads: [null, { data: fixture.order, error: null }],
    lines: { data: fixture.lines, error: null } })
  assert.equal((await transport.post(request)).status, 200)
  assert.equal(transport.calls.rpc.length, 1)
  assert.equal(transport.calls.fetch.length, 0)
})

test("protected pricing migrations and payment surfaces remain unchanged", () => {
  // The VP-F5B pre-application corrections are part of the reviewed 3b081c4 release.
  const hashes = new Map([
    ["supabase/migrations/20261208134322_add_variant_price_overrides.sql", "81f7fe75093548cfb3673a101b238772b31ff93f0b75729a0d50a837893a52ba"],
    ["supabase/migrations/20261208155223_add_trusted_variant_effective_pricing.sql", "f7c94781d2f5359bf558471c9616604646c70d0a9617fa868c0df790c164275f"],
    ["supabase/migrations/20261208202113_add_trusted_checkout_reviewed_price_protection.sql", "fceb3efed3937a604001b97e5f46b134c0b725dd6a277058d321d33c93159a32"],
  ])
  for (const [file, expected] of hashes) assert.equal(createHash("sha256")
    .update(fs.readFileSync(path.join(root, file))).digest("hex"), expected)
})
