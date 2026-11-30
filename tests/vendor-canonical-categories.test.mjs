import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"
import ts from "typescript"

function loadTypeScript(file, mocks = {}) {
  const source = readFileSync(file, "utf8")
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const compiledModule = { exports: {} }
  vm.runInNewContext(output, {
    module: compiledModule,
    exports: compiledModule.exports,
    require(name) {
      if (name in mocks) return mocks[name]
      throw new Error(`Unexpected import: ${name}`)
    },
  }, { filename: file })
  return compiledModule.exports
}

const storefront = loadTypeScript("src/lib/storefront.ts")
const categories = loadTypeScript("src/lib/vendor-categories.ts", {
  "@/lib/storefront": storefront,
})
const expected = [
  "Fashion", "Phones & Tablets", "Computing", "Electronics",
  "Home & Kitchen", "Appliances", "Beauty & Personal Care",
  "Food & Groceries", "Baby, Kids & Toys", "Health & Wellness",
  "Sports & Fitness", "Automotive Accessories",
]
const referenceCategories = storefront.STORE_CATEGORIES.map((category, index) => ({
  code: category.slug,
  name: category.name,
  sort_order: index + 1,
}))
const referenceRows = (items) => [{ outcome: "ok", reference_data: { categories: items } }]

test("the existing twelve catalogue categories match the database migration and customer catalogue", () => {
  const migration = readFileSync(
    "supabase/migrations/20261029094125_add_universal_product_option_foundation.sql",
    "utf8"
  )
  assert.deepEqual(Array.from(storefront.STORE_CATEGORIES, (category) => category.name), expected)
  assert.equal(referenceCategories.length, 12)
  for (const { code, name, sort_order } of referenceCategories) {
    assert.ok(migration.includes(`('${code}', '${name}', ${sort_order})`))
    assert.ok(storefront.getCategoryDatabaseValues(code).includes(name))
  }
})

test("vendor category reference uses only active, known catalogue entries in database order", () => {
  const parsed = categories.parseVendorCategories(referenceRows([...referenceCategories].reverse()))
  assert.deepEqual(Array.from(parsed, (category) => category.name), expected)
  assert.deepEqual(
    Array.from(categories.parseVendorCategories(referenceRows(referenceCategories.slice(1, 3))),
      (category) => category.name),
    ["Phones & Tablets", "Computing"]
  )
  assert.equal(categories.parseVendorCategories([]), null)
  assert.equal(categories.parseVendorCategories([{ outcome: "access_denied" }]), null)
  assert.equal(categories.parseVendorCategories(referenceRows([])), null)
  assert.equal(categories.parseVendorCategories(referenceRows([referenceCategories[0], referenceCategories[0]])), null)
  assert.equal(categories.parseVendorCategories(referenceRows([{ code: "private", name: "Private", sort_order: 1 }])), null)
})

test("canonical and legacy product labels resolve to the same active option category", () => {
  for (const { code, name } of referenceCategories) {
    assert.equal(categories.resolveVendorCategoryCode({ category: name, category_code: null }, referenceCategories), code)
  }
  for (const [legacy, code] of [
    ["Food & Drinks", "food-and-groceries"],
    ["Home & Living", "home-and-kitchen"],
    ["Beauty", "beauty-and-personal-care"],
    ["Sports", "sports-and-fitness"],
  ]) {
    assert.equal(categories.resolveVendorCategoryCode({ category: legacy, category_code: null }, referenceCategories), code)
  }
  assert.equal(categories.resolveVendorCategoryCode({ category: "Others", category_code: null }, referenceCategories), null)
  assert.equal(categories.resolveVendorCategoryCode({ category: "Computing", category_code: null }, referenceCategories.slice(0, 1)), null)
  assert.equal(categories.resolveVendorCategoryCode({ category: "Fashion", category_code: "computing" }, referenceCategories), "computing")
})

test("vendor create/edit uses active reference categories and saves only intentional canonical text changes", () => {
  const form = readFileSync("src/components/vendor/product-form.tsx", "utf8")
  const newPage = readFileSync("src/app/vendor/products/new/page.tsx", "utf8")
  const editPage = readFileSync("src/app/vendor/products/[id]/edit/page.tsx", "utf8")
  assert.match(newPage, /supabase\.rpc\(\s*"get_vendor_option_reference_data"/)
  assert.match(editPage, /supabase\.rpc\("get_vendor_option_reference_data"\)/)
  assert.match(newPage, /parseVendorCategories\(referenceRows\)/)
  assert.match(editPage, /parseVendorCategories\(referenceResponse\.data\)/)
  assert.match(form, /categoryOptions\?\.map\(\(option\)/)
  assert.match(form, /category: selectedCategory!\.name/)
  assert.match(form, /!product \|\| categoryChanged/)
  assert.match(form, /categoryLocked/)
  assert.match(form, /LEGACY_CATEGORY/)
  assert.doesNotMatch(form, /const categories\s*=\s*\[/)
  assert.doesNotMatch(form, /category_code\s*:/)
  assert.doesNotMatch(form, /\.from\("catalogue_categories"\)/)
})

test("universal options follows the saved product category, not an independent or default selection", () => {
  const manager = readFileSync("src/components/vendor/product-options-manager.tsx", "utf8")
  assert.match(manager, /resolveVendorCategoryCode\(/)
  assert.match(manager, /category: product\.category/)
  assert.match(manager, /category_code: configuration\?\.category_code \?\? product\.category_code/)
  assert.match(manager, /template\.category_code === categoryCode/)
  assert.match(manager, /p_product_id: product\.id, p_category_code: categoryCode/)
  assert.doesNotMatch(manager, /setCategoryCode|categories\[0\]/)
  assert.match(manager, /Select and save an active catalogue category/)
})
