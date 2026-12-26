import assert from "node:assert/strict"
import fs from "node:fs"
import test from "node:test"
import vm from "node:vm"
import ts from "typescript"

function load(name) {
  const loaded = { exports: {} }
  const source = fs.readFileSync(new URL(`../src/lib/${name}.ts`, import.meta.url), "utf8")
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  vm.runInNewContext(output, { module: loaded, exports: loaded.exports, require: name => load(name.replace("./", "")) })
  return loaded.exports
}
const { validateCustomerProfile, validateRegistrationProfile, registrationProfileMetadata } = load("customer-registration")
const { initializeRegistrationProfile } = load("initialize-registration-profile")
const { passwordStrength } = load("password-strength")
const complete = { full_name: "Fixture Person", phone: "+2348031234567" }
const user = { id: "verified-owner", email_confirmed_at: "2026-01-01", user_metadata: { marketa_customer_registration: { version: 1, ...complete, user_id: "attacker", role: "admin" } } }

function database({ existing = null, readError = null, insertError = null, race = null, throws = false } = {}) {
  const calls = []
  let stored = existing
  const client = { from(table) {
    assert.equal(table, "customer_profiles")
    return {
      select(columns) { assert.equal(columns, "full_name, phone"); return {
        eq(column, value) { calls.push(["read", column, value]); return { async maybeSingle() { return { data: stored, error: readError } } } },
      } },
      async insert(value) {
        calls.push(["insert", value])
        if (throws) throw new Error("offline")
        stored = race ?? (insertError ? null : { full_name: value.full_name, phone: value.phone })
        return { error: insertError }
      },
    }
  } }
  return { client, calls }
}

test("new registration retains full names and normalizes Nigerian/international phone formatting", () => {
  for (const raw of ["0803 123 4567", "+234 803 123 4567", "2348031234567"]) {
    const result = validateRegistrationProfile("  Fixture Person  ", raw)
    assert.equal(result.values.full_name, complete.full_name)
    assert.equal(result.values.phone, complete.phone)
    assert.equal(Object.keys(result.errors).length, 0)
  }
  assert.equal(validateRegistrationProfile("Fixture", "+44 (7700) 900123").values.phone, "+447700900123")
})
test("missing, oversized and malformed registration values fail before any write", () => {
  for (const name of [null, " ", "x".repeat(121)]) assert.ok(validateRegistrationProfile(name, complete.phone).errors.full_name)
  for (const phone of [null, " ", "hello", "123", "0803evil1234567", "x".repeat(33)]) assert.ok(validateRegistrationProfile("Fixture", phone).errors.phone)
  // Manual editing keeps its established trim/bounds contract.
  assert.equal(Object.keys(validateCustomerProfile("Fixture", "legacy phone text").errors).length, 0)
})
test("metadata is versioned, untrusted and revalidated", () => {
  for (const metadata of [null, {}, { marketa_customer_registration: { ...complete, version: 2 } }, { marketa_customer_registration: { version: 1, full_name: {}, phone: "bad" } }]) {
    assert.equal(registrationProfileMetadata(metadata), null)
  }
})
test("confirmed owner inserts only validated profile fields and re-reads persisted state", async () => {
  const db = database()
  const result = await initializeRegistrationProfile(db.client, user)
  assert.equal(result.data.phone, complete.phone)
  const insert = db.calls.find(call => call[0] === "insert")[1]
  assert.deepEqual(Object.keys(insert).sort(), ["full_name", "phone", "user_id"])
  assert.equal(insert.user_id, "verified-owner")
  assert.ok(db.calls.filter(call => call[0] === "read").every(call => call[1] === "user_id" && call[2] === user.id))
})
test("complete and incomplete existing profiles are never overwritten by registration metadata", async () => {
  for (const existing of [{ full_name: "Edited name", phone: "Edited phone" }, { full_name: null, phone: null }]) {
    const db = database({ existing })
    const result = await initializeRegistrationProfile(db.client, user)
    assert.equal(result.data, existing)
    assert.equal(db.calls.length, 1)
  }
})
test("unconfirmed users, missing metadata and failed profile reads cannot initialize", async () => {
  for (const account of [{ ...user, email_confirmed_at: null }, { ...user, user_metadata: {} }]) {
    const db = database(); await initializeRegistrationProfile(db.client, account)
    assert.ok(!db.calls.some(call => call[0] === "insert"))
  }
  const db = database({ readError: { message: "unavailable" } })
  await initializeRegistrationProfile(db.client, user)
  assert.equal(db.calls.length, 1)
})
test("failed or interrupted initialization retains manual fallback and can retry", async () => {
  for (const options of [{ insertError: { code: "42501" } }, { throws: true }]) {
    const db = database(options)
    assert.equal((await initializeRegistrationProfile(db.client, user)).data, null)
  }
  const db = database()
  await initializeRegistrationProfile(db.client, user)
  await initializeRegistrationProfile(db.client, user)
  assert.equal(db.calls.filter(call => call[0] === "insert").length, 1)
})
test("concurrent profile creation wins without an upsert or stale metadata update", async () => {
  const race = { full_name: "Newer saved name", phone: "Newer saved phone" }
  const db = database({ insertError: { code: "23505" }, race })
  assert.equal((await initializeRegistrationProfile(db.client, user)).data, race)
})
test("password guidance is local, neutral when empty, and rejects predictable strength claims", () => {
  assert.equal(passwordStrength("").score, 0)
  for (const value of ["Password123!", "Qwerty123456!", "aaaaaaaaAAAAAAAA", "1234567890123456", "abcdabcdabcdabcd"]) assert.equal(passwordStrength(value).label, "Weak")
  assert.equal(passwordStrength("quietfox").label, "Fair")
  assert.equal(passwordStrength("quiet-fox-river").label, "Good")
  assert.equal(passwordStrength("quiet fox beside violet river").label, "Strong")
})
test("profile setup checks the verified user and persisted completeness; profile editing remains available", () => {
  const source = fs.readFileSync(new URL("../src/app/(store)/account/profile/page.tsx", import.meta.url), "utf8")
  assert.ok(source.indexOf("supabase.auth.getUser()") < source.indexOf("initializeRegistrationProfile(supabase, user)"))
  assert.ok(source.includes('if (userError || !user) redirect("/account/login?next=%2Faccount%2Fprofile")'))
  assert.ok(source.includes("isSetupMode && !error && profile"))
  assert.ok(source.includes("validateCustomerProfile(profile.full_name, profile.phone)"))
  assert.ok(source.includes("<ProfileForm"))
})

test("actual profile page skips only complete setup and preserves incomplete/error/edit journeys", async () => {
  const source = fs.readFileSync(new URL("../src/app/(store)/account/profile/page.tsx", import.meta.url), "utf8")
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText
  for (const scenario of [
    { setup: true, profile: complete, destination: "/" },
    { setup: true, profile: { full_name: "", phone: null } },
    { setup: true, profile: null },
    { setup: true, profile: complete, error: { message: "unavailable" } },
    { setup: false, profile: complete },
    { setup: true, profile: complete, authError: true, destination: "/account/login?next=%2Faccount%2Fprofile" },
  ]) {
    const loaded = { exports: {} }, redirects = [], calls = []
    const result = { data: scenario.profile, error: scenario.error ?? null }
    const client = { auth: { getUser: async () => ({ data: { user }, error: scenario.authError ? {} : null }) },
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => result }) }) }) }
    const mocks = {
      "react/jsx-runtime": { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
      "next/link": { default: "a" }, "lucide-react": { ArrowLeft: "icon" },
      "next/navigation": { redirect: destination => { redirects.push(destination); throw new Error("redirect") } },
      "@/lib/supabase-server": { createSupabaseServerClient: async () => client },
      "@/lib/initialize-registration-profile": { initializeRegistrationProfile: async (bound, account) => { assert.equal(bound, client); assert.equal(account, user); calls.push("initialize"); return result } },
      "@/components/customer-account-shell": { CustomerAccountShell: "shell" },
      "@/components/muse-awning": { MuseAwning: "awning" },
      "@/lib/customer-registration": { validateCustomerProfile }, "./profile-form": { ProfileForm: "profile-form" },
    }
    vm.runInNewContext(output, { module: loaded, exports: loaded.exports, require: name => { assert.ok(name in mocks, name); return mocks[name] } })
    let page
    try { page = await loaded.exports.default({ searchParams: Promise.resolve({ setup: scenario.setup ? "1" : undefined }) }) }
    catch (error) { assert.equal(error.message, "redirect") }
    assert.deepEqual(redirects, scenario.destination ? [scenario.destination] : [])
    if (!scenario.destination) assert.ok(page)
    if (!scenario.setup || scenario.authError) assert.equal(calls.length, 0)
  }
})
