import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import vm from "node:vm"
import ts from "typescript"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const reviewedSource = fs.readFileSync(path.join(root, "supabase/functions/handle-checkout/index.ts"), "utf8")
const legacyPath = process.env.MARKETA_LEGACY_CHECKOUT_SOURCE
const legacySource = legacyPath ? fs.readFileSync(legacyPath, "utf8") : null
const sources = [["reviewed", reviewedSource], ...(legacySource ? [["legacy", legacySource]] : [])]
const ids = {
  customer: "11111111-1111-4111-8111-111111111111",
  other: "22222222-2222-4222-8222-222222222222",
  product: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  variant: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  attempt: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  order: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
}
const customer = { id: ids.customer, email: "buyer@example.test", name: "Ada Buyer", phone: "+2348000000000" }
const shipping = { address: "1 Market Street", city: "Lagos", state: "Lagos" }
const request = (kind, variant = false) => ({
  checkout_attempt_id: ids.attempt, shipping_address: shipping,
  items: [{ product_id: ids.product, ...(variant ? { product_variant_id: ids.variant } : {}),
    quantity: 1, ...(kind === "reviewed" ? { reviewed_unit_amount_kobo: 100 } : {}) }],
})

function harness(kind, source, options = {}) {
  const calls = { rpc: [], fetch: [], updates: [] }
  let handler
  let context
  const realm = (value) => vm.runInContext(`JSON.parse(${JSON.stringify(JSON.stringify(value))})`, context)
  const result = (value) => realm(value ?? { data: null, error: null })
  const supabase = {
    auth: { async getUser() { return result({ data: { user: { id: ids.customer, email: customer.email } }, error: null }) } },
    from(table) {
      const query = {
        select() { return query }, eq() { return query },
        update(value) { calls.updates.push({ table, value }); return query },
        async maybeSingle() {
          if (table === "customer_profiles") return result({ data: { full_name: customer.name, phone: customer.phone }, error: null })
          if (table === "checkout_attempts") return result(options.attempt)
          if (table === "orders") return result(options.order)
          throw Error(`Unexpected read: ${table}`)
        },
        then(resolve, reject) {
          if (table !== "order_items") throw Error(`Unexpected list: ${table}`)
          return Promise.resolve(result(options.lines)).then(resolve, reject)
        },
      }
      return query
    },
    async rpc(name, args) {
      calls.rpc.push({ name, args })
      return result({ data: [{ construction_outcome: "constructed", constructed_order_id: ids.order,
        constructed_total_amount_kobo: "100", constructed_item_count: 1 }], error: null })
    },
  }
  context = vm.createContext({
    crypto: globalThis.crypto, TextDecoder, TextEncoder, Request, Response, Headers, URL,
    console: { error() {} }, createClient: () => supabase,
    Deno: { env: { get(name) {
      if (name === "CHECKOUT_PAUSED" && options.envThrows) throw Error("environment unavailable")
      return {
        SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "mock",
        STOREFRONT_URL: "https://marketa.example", PAYSTACK_SECRET_KEY: "mock",
        VARIANT_CHECKOUT_ENABLED: "true", CHECKOUT_PAUSED: options.pause,
      }[name]
    } } },
    serve(value) { handler = value },
    async fetch(url, init) { calls.fetch.push({ url, init }); throw Error("Provider must not be contacted") },
  })
  const compiled = ts.transpileModule(source.slice(source.indexOf("const MAX_BODY_BYTES")), {
    compilerOptions: { module: ts.ModuleKind.None, target: ts.ScriptTarget.ES2022 },
  }).outputText
  vm.runInContext(compiled, context, { filename: `${kind}/handle-checkout/index.ts` })
  return {
    calls,
    fingerprint(value) {
      const normalized = vm.runInContext(`validateCheckout(JSON.parse(${JSON.stringify(JSON.stringify(value))}))`, context)
      assert.equal(normalized.ok, true)
      return vm.runInContext(`createRequestFingerprint(JSON.parse(${JSON.stringify(JSON.stringify(normalized.value))}), JSON.parse(${JSON.stringify(JSON.stringify(customer))}))`, context)
    },
    async post(value, authorization = "Bearer mock") {
      const response = await handler(new Request("https://functions.example/handle-checkout", {
        method: "POST", headers: { authorization, "content-type": "application/json" }, body: JSON.stringify(value),
      }))
      return { status: response.status, body: await response.json() }
    },
  }
}

for (const [kind, source] of sources) {
  test(`${kind}: exact pause values block both new checkout shapes without writes`, async () => {
    for (const pause of ["true", "TRUE", "1", "", "unexpected"]) {
      for (const variant of [false, true]) {
        const h = harness(kind, source, { pause })
        const response = await h.post(request(kind, variant))
        assert.equal(response.status, 503)
        assert.deepEqual(JSON.parse(JSON.stringify(response.body)), {
          ok: false, error: { code: "CHECKOUT_PAUSED", message: "Checkout is temporarily paused. Please try again later." },
        })
        assert.deepEqual(h.calls.rpc, [])
        assert.deepEqual(h.calls.updates, [])
        assert.deepEqual(h.calls.fetch, [])
      }
    }
    const h = harness(kind, source, { envThrows: true })
    assert.equal((await h.post(request(kind))).body.error.code, "CHECKOUT_PAUSED")
    assert.equal(h.calls.rpc.length, 0)
  })

  test(`${kind}: disabled pause reaches existing constructor path`, async () => {
    for (const pause of [undefined, "false"]) {
      const h = harness(kind, source, { pause })
      await h.post(request(kind))
      assert.equal(h.calls.rpc.length, 1)
    }
  })

  test(`${kind}: only authenticated matching initialized attempt recovers while paused`, async () => {
    const input = request(kind)
    const seed = harness(kind, source, { pause: "true" })
    const fingerprint = await seed.fingerprint(input)
    const attempt = { checkout_attempt_id: ids.attempt, order_id: ids.order,
      request_fingerprint: fingerprint, payment_reference: "TEST_ref",
      payment_authorization_url: "https://checkout.paystack.com/test",
      expires_at: new Date(Date.now() + 60_000).toISOString(),
      ...(kind === "reviewed" ? { reviewed_price_contract_version: 1 } : {}),
    }
    const order = { id: ids.order, checkout_attempt_id: ids.attempt,
      customer_id: ids.customer, customer_email: customer.email,
      customer_name: customer.name, customer_phone: customer.phone,
      shipping_address: shipping, status: "pending", payment_ref: "TEST_ref",
      total_amount_kobo: "100", currency: "NGN", financial_contract_version: 2,
    }
    const lines = { data: [{ product_id: ids.product, product_variant_id: null,
      quantity: 1, unit_amount_kobo: "100", gross_amount_kobo: "100",
      currency: "NGN", financial_contract_version: 2 }], error: null }
    const options = { pause: "true", attempt: { data: attempt, error: null },
      order: { data: order, error: null }, lines }
    const h = harness(kind, source, options)
    const response = await h.post(input)
    assert.equal(response.status, 200)
    assert.equal(response.body.data.reused, true)
    assert.equal(h.calls.rpc.length, 0)
    assert.equal(h.calls.fetch.length, 0)

    for (const changed of [
      { attempt: { ...attempt, request_fingerprint: "mismatch" } },
      { order: { ...order, customer_id: ids.other } },
      { attempt: { ...attempt, payment_authorization_url: null } },
      { attempt: { ...attempt, order_id: null }, order: null },
    ]) {
      const invalid = harness(kind, source, { ...options,
        attempt: { data: changed.attempt ?? attempt, error: null },
        order: { data: Object.hasOwn(changed, "order") ? changed.order : order, error: null } })
      const rejected = await invalid.post(input)
      assert.notEqual(rejected.status, 200)
      assert.equal(invalid.calls.rpc.length, 0)
      assert.equal(invalid.calls.fetch.length, 0)
    }
    const unauthenticated = harness(kind, source, options)
    assert.equal((await unauthenticated.post(input, "")).status, 401)
    assert.equal(unauthenticated.calls.rpc.length, 0)
    const orphan = harness(kind, source, { pause: "true", order: { data: order, error: null } })
    assert.notEqual((await orphan.post(input)).status, 200)
    assert.equal(orphan.calls.rpc.length, 0)
  })
}

test("legacy artifact is supplied for two-artifact release verification", { skip: !legacySource }, () => {
  assert.match(legacySource, /CHECKOUT_PAUSED/u)
})
