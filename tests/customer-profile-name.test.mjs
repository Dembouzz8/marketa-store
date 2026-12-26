import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import ts from "typescript"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const source = fs.readFileSync(path.join(root, "src/lib/customer-profile-name.ts"), "utf8")
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const testModule = { exports: {} }
new Function("require", "exports", "module", compiled)((name) => {
  if (name === "@/lib/customer-name") return { customerFirstName: (value) => value?.trim().split(/\s+/u)[0] || null }
  throw new Error(`Unexpected import: ${name}`)
}, testModule.exports, testModule)
const { loadCustomerFirstName, forgetCustomerFirstName } = testModule.exports

test("profile greeting is reused only for its verified user and cleared on sign-out", async () => {
  const storage = new Map()
  globalThis.sessionStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  }
  let reads = 0
  let updatedName = "Daniel Aderemi"
  const client = { from: () => ({ select: () => ({ eq: (_key, userId) => ({ maybeSingle: async () => {
    reads++
    return { data: { full_name: userId === "a" ? updatedName : null }, error: null }
  } }) }) }) }
  try {
    assert.deepEqual(await Promise.all([loadCustomerFirstName(client, "a"), loadCustomerFirstName(client, "a")]), ["Daniel", "Daniel"])
    assert.equal(reads, 1)
    assert.equal(await loadCustomerFirstName(client, "a"), "Daniel")
    assert.equal(reads, 1)
    assert.equal(await loadCustomerFirstName(client, "b"), null)
    assert.equal(reads, 2)
    forgetCustomerFirstName("a")
    assert.equal(await loadCustomerFirstName(client, "a"), "Daniel")
    assert.equal(reads, 3)
    updatedName = "Ada Aderemi"
    assert.equal(await loadCustomerFirstName(client, "a", true), "Ada")
    assert.equal(await loadCustomerFirstName(client, "a"), "Ada")
    assert.equal(reads, 4)
  } finally {
    delete globalThis.sessionStorage
  }
})
