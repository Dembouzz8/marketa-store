import assert from "node:assert/strict"
import fs from "node:fs"
import test from "node:test"
import vm from "node:vm"
import ts from "typescript"

function load(file, mocks = {}) {
  const loaded = { exports: {} }
  const output = ts.transpileModule(fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText
  vm.runInNewContext(output, { module: loaded, exports: loaded.exports, AbortController,
    require(name) { assert.ok(name in mocks, name); return mocks[name] } })
  return loaded.exports
}
const { groupBasketLines } = load("src/lib/basket-presentation.ts")
test("vendor grouping keeps ordinary, Basic and Universal exact line objects and stable seller order", () => {
  const lines = [
    { product: "one", cartLineId: "ordinary:one" },
    { product: "two", cartLineId: "variant:two:basic" },
    { product: "two", cartLineId: "variant:two:universal" },
    { product: "three", cartLineId: "ordinary:three" },
  ]
  const vendors = { one: { id: "a", name: "Market A" }, two: { id: "b", name: "Market B" }, three: { id: "a", name: "Market A" } }
  const groups = groupBasketLines(lines, line => line.product, vendors)
  assert.equal(groups.length, 2)
  assert.equal(groups[0].lines[0], lines[0])
  assert.equal(groups[0].lines[1], lines[3])
  assert.equal(groups[1].lines[0], lines[1])
  assert.equal(groups[1].lines[1], lines[2])
  assert.equal(lines.length, 4)
})
test("unresolved vendors never merge different products under an invented seller", () => {
  const groups = groupBasketLines([{ id: "one" }, { id: "two" }, { id: "one" }], line => line.id, {})
  assert.equal(groups.length, 2)
  assert.equal(groups[0].vendor, null)
  assert.equal(groups[0].lines.length, 2)
  assert.equal(groupBasketLines([], line => line.id, {}).length, 0)
})
test("public vendor display lookup is bounded to products and cancels obsolete observations", async () => {
  const effects = [], updates = [], reads = []
  const result = { public_storefront_products: [{ id: "one", vendor_id: "v" }], public_active_vendors: [{ id: "v", name: "Market" }] }
  const client = { from(table) { reads.push(table); const query = { select() { return query }, in(_key, ids) { reads.push(ids); return query },
    abortSignal(signal) { reads.push(signal); return Promise.resolve({ data: result[table], error: null }) } }; return query } }
  const { useBasketVendors } = load("src/components/basket-vendors.ts", { react: {
    useState: () => [null, value => updates.push(value)], useEffect: callback => effects.push(callback),
  } })
  useBasketVendors(["one", "one"], true, client)
  const cleanup = effects[0]()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(updates[0].vendors.one.name, "Market")
  assert.equal(reads.filter(value => typeof value === "string").length, 2)
  assert.equal(reads[1].length, 1)
  cleanup()
  assert.ok(reads.find(value => typeof value === "object" && "aborted" in value).aborted)
  updates.length = 0; effects.length = 0
  useBasketVendors(["one"], true, client)
  effects[0]()()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(updates.length, 0)
})
test("failed public metadata does not write state or call cart/payment authority", async () => {
  const effects = [], updates = []
  const { useBasketVendors } = load("src/components/basket-vendors.ts", { react: {
    useState: () => [null, value => updates.push(value)], useEffect: callback => effects.push(callback),
  } })
  const client = { from() { const query = { select() { return query }, in() { return query }, abortSignal: async () => ({ data: null, error: {} }) }; return query } }
  useBasketVendors(["one"], true, client); effects[0]()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(updates.length, 0)
})

function accountDisplay(client, owner) {
  const effects = [], updates = []
  const jsx = (type, props) => ({ type, props })
  const { CheckoutAccountDetails } = load("src/components/checkout-account-details.tsx", {
    react: { useState: () => [null, value => updates.push(value)], useEffect: callback => effects.push(callback) },
    "react/jsx-runtime": { jsx, jsxs: jsx }, "next/link": { default: "a" },
    "lucide-react": new Proxy({}, { get: () => "icon" }),
  })
  CheckoutAccountDetails({ client, accountId: owner })
  return { cleanup: effects[0](), updates }
}
test("account display reads only the verified owner's profile and never marks phone as verified", async () => {
  const calls = []
  const client = { auth: { getUser: async () => ({ data: { user: { id: "owner", email: "fixture@example.test", email_confirmed_at: "confirmed" } }, error: null }) },
    from(table) { calls.push(table); return { select() { return { eq(column, value) { calls.push([column, value]); return { maybeSingle: async () => ({ data: { full_name: "Fixture", phone: "08000000000" }, error: null }) } } } } } } }
  const display = accountDisplay(client, "owner")
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(display.updates[0].owner, "owner")
  assert.equal(display.updates[0].confirmed, true)
  assert.deepEqual(calls, ["customer_profiles", ["user_id", "owner"]])
  const source = fs.readFileSync(new URL("../src/components/checkout-account-details.tsx", import.meta.url), "utf8")
  assert.ok(source.includes('label === "Email address" && owned.confirmed'))
})
test("wrong-owner and cancelled account display reads cannot expose profile details", async () => {
  let reads = 0
  const client = { auth: { getUser: async () => ({ data: { user: { id: "different-owner" } }, error: null }) }, from() { reads++; throw Error("must not read") } }
  const display = accountDisplay(client, "owner")
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(reads, 0)
  assert.equal(display.updates[0], true)
  let release
  const pending = new Promise(resolve => { release = resolve })
  client.auth.getUser = () => pending
  const cancelled = accountDisplay(client, "owner")
  cancelled.cleanup()
  release({ data: { user: { id: "owner" } }, error: null })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(cancelled.updates.length, 0)
  assert.equal(reads, 0)
})
