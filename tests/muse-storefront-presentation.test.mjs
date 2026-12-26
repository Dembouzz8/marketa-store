import assert from "node:assert/strict"
import fs from "node:fs"
import test from "node:test"
import vm from "node:vm"
import ts from "typescript"

const jsx = (type, props) => ({ type, props: props ?? {} })
const vendorId = "11111111-1111-4111-8111-111111111111"
const vendor = { id: vendorId, name: "Fixture shop", is_verified: false,
  main_category: null, location: null, description: null, shipping_info: null, return_info: null }

function loadPage(currentVendor) {
  const source = fs.readFileSync(new URL("../src/app/(store)/vendors/[id]/page.tsx", import.meta.url), "utf8")
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText
  const mocks = {
    "react/jsx-runtime": { jsx, jsxs: jsx, Fragment: "fragment" },
    "next/link": { __esModule: true, default: "link" },
    "next/navigation": { notFound() { throw new Error("NOT_FOUND") } },
    "lucide-react": Object.fromEntries(["BadgeCheck", "MapPin", "PackageOpen", "ShieldCheck", "CreditCard", "ArrowRight", "Store"].map(name => [name, name])),
    "@/components/muse-awning": { MuseAwning: "awning" },
    "@/components/muse-vendor": { MuseVendorCard: "vendor-card", StoreLights: "lights", VendorProductStrip: "strip" },
    "@/components/product-card": { ProductCard: "product-card" },
    "@/lib/catalogue": {
      getActiveVendorById: async () => currentVendor,
      getActiveProductsByVendorId: async () => [],
      getActiveVendors: async () => [],
      isUuid: value => /^[0-9a-f-]{36}$/u.test(value),
    },
  }
  const loaded = { exports: {} }
  vm.runInNewContext(output, { module: loaded, exports: loaded.exports, require(name) {
    if (!(name in mocks)) throw new Error(`Unexpected module ${name}`)
    return mocks[name]
  } })
  return loaded.exports.default
}

function text(tree) {
  if (Array.isArray(tree)) return tree.map(text).join("")
  if (typeof tree === "string" || typeof tree === "number") return String(tree)
  return tree && typeof tree === "object" ? text(tree.props?.children) : ""
}
function find(tree, predicate, matches = []) {
  if (Array.isArray(tree)) tree.forEach(node => find(node, predicate, matches))
  else if (tree && typeof tree === "object") {
    if (predicate(tree)) matches.push(tree)
    find(tree.props?.children, predicate, matches)
  }
  return matches
}

test("empty storefront keeps its true identity, zero count and catalogue navigation", async () => {
  const tree = await loadPage(vendor)({ params: Promise.resolve({ id: vendorId }) })
  assert.match(text(tree), /Shop Fixture shop/u)
  assert.match(text(tree), /0 products/u)
  assert.match(text(tree), /No products available right now/u)
  assert.equal(find(tree, node => node.type === "product-card").length, 0)
  assert.equal(find(tree, node => node.props?.href === `/products?vendor=${vendorId}`).length, 1)
  assert.doesNotMatch(text(tree), /Verified vendor on Marketa/u)
  assert.equal(find(tree, node => node.type === "BadgeCheck").length, 0)
})

test("storefront verification is conditional and missing vendor stays not found", async () => {
  const tree = await loadPage({ ...vendor, is_verified: true })({ params: Promise.resolve({ id: vendorId }) })
  assert.match(text(tree), /Verified vendor on Marketa/u)
  assert.equal(find(tree, node => node.type === "BadgeCheck").length, 1)
  await assert.rejects(loadPage(null)({ params: Promise.resolve({ id: vendorId }) }), /NOT_FOUND/u)
})
