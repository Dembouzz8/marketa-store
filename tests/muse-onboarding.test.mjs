import assert from "node:assert/strict"
import fs from "node:fs"
import test from "node:test"
import vm from "node:vm"
import ts from "typescript"

const jsx = (type, props) => ({ type, props: props ?? {} })
const runtime = { jsx, jsxs: jsx, Fragment: "fragment" }
function all(node, predicate, found = []) {
  if (Array.isArray(node)) { node.forEach(n => all(n, predicate, found)); return found }
  if (!node || typeof node !== "object") return found
  if (predicate(node)) found.push(node)
  all(node.props?.children, predicate, found)
  return found
}
function loadLibrary(file) {
  const loaded = { exports: {} }
  const source = fs.readFileSync(new URL(`../src/lib/${file}.ts`, import.meta.url), "utf8")
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText,
    { module: loaded, exports: loaded.exports, require(name) { return loadLibrary(name.replace("./", "")) } })
  return loaded.exports
}
function harness(file, options = {}) {
  const state = [], calls = [], redirects = []
  let cursor = 0
  const mocks = {
    "@/lib/customer-registration": loadLibrary("customer-registration"),
    "@/lib/customer-auth-return": loadLibrary("customer-auth-return"),
    "@/lib/customer-profile-name": { loadCustomerFirstName: async () => "Fixture" },
    "@/lib/password-strength": loadLibrary("password-strength"),
    "@/lib/storefront": { STORE_CATEGORIES: loadLibrary("storefront").STORE_CATEGORIES },
    "react/jsx-runtime": runtime,
    "react": { useMemo: factory => factory(), useRef: () => ({ current: null }), useEffect() {},
      useState(initial) { const index = cursor++; if (!(index in state)) state[index] = initial
        return [state[index], value => { state[index] = typeof value === "function" ? value(state[index]) : value }] } },
    "next/link": { __esModule: true, default: "a" },
    "next/navigation": { useSearchParams: () => new URLSearchParams(options.query), usePathname: () => options.path },
    "lucide-react": new Proxy({}, { get: (_, name) => String(name) }),
    "@/components/ui/input": { Input: "input" }, "@/components/ui/button": { Button: "button" },
    "@/components/ui/label": { Label: "label" },
    "@/components/muse-password-input": { MusePasswordInput: "input" },
    "@/components/muse-auth-shell": { MuseAuthShell: "shell", MuseAuthNavigation: "nav" },
    "@/lib/supabase-browser": { createSupabaseBrowserClient: () => ({ auth: {
      signInWithPassword: async payload => { calls.push(payload); return options.result ?? { data: { user: { id: "fixture-user" }, session: {} }, error: null } },
      signUp: async payload => { calls.push(payload); return options.result ?? { data: { session: null }, error: null } },
    } }) },
    "@/lib/supabase": { supabase: { rpc: async (...args) => { calls.push(args); return options.result ?? { data: [{ outcome: "submitted", application_id: "fixture-id" }], error: null } } } },
  }
  // Render the login form behind its Suspense boundary without executing unrelated infrastructure.
  let source = fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8")
  if (file.endsWith("login/page.tsx")) source += "\nexport { CustomerLoginForm }\n"
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText
  const loaded = { exports: {} }
  vm.runInNewContext(output, { module: loaded, exports: loaded.exports, URLSearchParams,
    requestAnimationFrame: callback => callback(), document: { getElementById: () => ({ focus() {} }) },
    window: { location: { origin: "https://example.test", assign: value => redirects.push(value) } },
    require(name) { if (name in mocks) return mocks[name]; throw new Error(`Unexpected import ${name}`) },
  })
  const component = loaded.exports.CustomerLoginForm ?? loaded.exports.default ?? loaded.exports.ApplicationForm ?? loaded.exports.MusePasswordInput ?? loaded.exports.StorefrontChrome
  const render = props => { cursor = 0; return component(props ?? {}) }
  const change = (name, value) => {
    const input = all(render(), node => node.props.name === name)[0]
    assert.ok(input, name)
    input.props.onChange({ target: { value, checked: value } })
  }
  const submit = () => all(render(), node => node.type === "form")[0].props.onSubmit({ preventDefault() {} })
  return { render, change, submit, calls, redirects }
}
const login = "src/app/(store)/account/login/page.tsx"
const register = "src/app/(store)/account/register/page.tsx"
const application = "src/app/(store)/sell-with-us/apply/application-form.tsx"

test("customer login validates, normalizes identity, and preserves checkout/vendor destinations", async () => {
  for (const [query, destination] of [["checkout=1", "/cart"], ["vendor_onboarding=1", "/vendor/onboarding"]]) {
    const h = harness(login, { query })
    await h.submit(); assert.equal(h.calls.length, 0)
    assert.ok(all(h.render(), n => n.props["aria-invalid"] === true).length >= 2)
    h.change("email", "  FIXTURE@example.test "); h.change("password", "secret-fixture")
    await h.submit()
    assert.equal(h.calls[0].email, "fixture@example.test")
    if (query === "checkout=1") {
      assert.deepEqual(h.redirects, [])
      const continueButton = all(h.render(), n => n.type === "button" && n.props.className === "rd41-primary-button")[0]
      assert.ok(continueButton)
      continueButton.props.onClick()
    }
    assert.deepEqual(h.redirects, [destination])
  }
})
test("login errors remain public and loading disables submission", async () => {
  const h = harness(login, { result: { error: { message: "PRIVATE_DETAILS" } } })
  h.change("email", "fixture@example.test"); h.change("password", "fixture")
  const pending = h.submit()
  assert.equal(all(h.render(), n => n.type === "fieldset")[0].props.disabled, true)
  await pending
  assert.equal(all(h.render(), n => n.props.role === "alert").length, 1)
  assert.ok(!JSON.stringify(h.render()).includes("PRIVATE_DETAILS"))
  assert.equal(h.redirects.length, 0)
})
test("registration captures profile details, eight-character policy, and confirmation feedback", async () => {
  const h = harness(register)
  assert.deepEqual(all(h.render(), n => n.type === "input").map(n => n.props.name), ["full_name", "phone", "email", "password", "confirmPassword"])
  h.change("full_name", " Fixture Person "); h.change("phone", "0803 123 4567"); h.change("email", "fixture@example.test"); h.change("password", "12345"); h.change("confirmPassword", "12345")
  await h.submit(); assert.equal(h.calls.length, 0)
  h.change("password", "12345678"); h.change("confirmPassword", "87654321")
  await h.submit(); assert.equal(h.calls.length, 0)
  h.change("confirmPassword", "12345678")
  await h.submit()
  assert.equal(h.calls[0].options.emailRedirectTo, "https://example.test/account/auth/callback")
  assert.equal(all(h.render(), n => n.props.role === "status").length, 1)
})
test("registration preserves immediate-session profile setup and public failure", async () => {
  for (const result of [{ data: { session: {} }, error: null }, { data: {}, error: { message: "PRIVATE" } }]) {
    const h = harness(register, { result })
    for (const [name, value] of [["full_name", "Fixture Person"], ["phone", "0803 123 4567"], ["email", "fixture@example.test"], ["password", "12345678"], ["confirmPassword", "12345678"]]) h.change(name, value)
    await h.submit()
    assert.deepEqual(h.redirects, result.error ? [] : ["/account/profile?setup=1"])
    if (result.error) assert.equal(all(h.render(), n => n.props.role === "alert").length, 1)
  }
})
function fillApplication(h) {
  for (const [name, value] of Object.entries({ business_name: "Fixture store", contact_name: "Fixture owner", email: "FIXTURE@example.test", phone: "08000000000", business_category: "Fashion", location: "Lagos", business_description: "Fixture shop", product_summary: "Fixture products", terms_accepted: true })) h.change(name, value)
}
test("application requires existing category/location/terms and preserves optional experience", async () => {
  const h = harness(application)
  await h.submit(); assert.equal(h.calls.length, 0)
  assert.equal(all(h.render(), n => n.props["aria-invalid"] === true).length, 9)
  fillApplication(h)
  h.change("business_category", "x".repeat(101)); h.change("location", "x".repeat(161))
  await h.submit(); assert.equal(h.calls.length, 0)
  assert.equal(all(h.render(), n => n.props["aria-invalid"] === true).length, 2)
  h.change("business_category", " Fashion "); h.change("location", " Lagos ")
  await h.submit()
  assert.equal(h.calls[0][0], "submit_vendor_application")
  const payload = h.calls[0][1]
  assert.equal(payload.p_business_category, "Fashion"); assert.equal(payload.p_location, "Lagos")
  assert.equal(payload.p_email, "fixture@example.test"); assert.equal(payload.p_experience, null)
  assert.equal(payload.p_terms_accepted, true)
  assert.equal(Object.keys(payload).length, 10)
  assert.equal(all(h.render(), n => n.props.role === "status").length, 1)
})
test("application duplicate and failure feedback remain distinct without account provisioning", async () => {
  for (const result of [{ data: [{ outcome: "duplicate_active_application", application_id: null }], error: null }, { data: null, error: { message: "PRIVATE" } }]) {
    const h = harness(application, { result }); fillApplication(h)
    const pending = h.submit()
    assert.equal(all(h.render(), n => n.type === "fieldset")[0].props.disabled, true)
    await pending
    assert.equal(all(h.render(), n => n.props.role === "alert").length, 1)
    assert.equal(h.calls.length, 1); assert.equal(h.redirects.length, 0)
    assert.ok(!JSON.stringify(h.render()).includes("PRIVATE"))
  }
})
test("password visibility only changes presentation and keeps the input contract", () => {
  const h = harness("src/components/muse-password-input.tsx")
  const props = { id: "fixture-password", name: "password", value: "fixture", required: true }
  let tree = h.render(props)
  assert.equal(all(tree, n => n.type === "input")[0].props.type, "password")
  all(tree, n => n.type === "button")[0].props.onClick()
  tree = h.render(props)
  const input = all(tree, n => n.type === "input")[0]
  assert.equal(input.props.type, "text"); assert.equal(input.props.value, "fixture")
  assert.equal(input.props.required, true)
  assert.equal(all(tree, n => n.type === "button")[0].props["aria-pressed"], true)
})
test("storefront chrome exclusion is limited to customer authentication screens", () => {
  const file = "src/components/storefront-chrome.tsx"
  for (const path of ["/account/login", "/account/register", "/account/password/forgot", "/account/password/reset", "/account/auth/recovery/confirm", "/", "/products", "/sell-with-us", "/vendor/login", "/admin/login"]) {
    const tree = harness(file, { path }).render({ navbar: "NAV", footer: "FOOT", children: "INFRASTRUCTURE" })
    assert.equal(tree.props.children[1], "INFRASTRUCTURE")
    assert.equal(tree.props.children[0] === "NAV", !path.startsWith("/account/"))
  }
})
