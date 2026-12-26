import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import ts from "typescript"

const read = (file) => readFileSync(file, "utf8").replace(/\r\n/g, "\n")
const availabilitySource = read("src/lib/storefront-availability.ts")
const availabilityModule = await import(
  `data:text/javascript;base64,${Buffer.from(ts.transpileModule(availabilitySource, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText).toString("base64")}`
)

test("ordinary and active-variant availability has only binary customer labels", () => {
  const { getStockAvailabilityLabel, getStorefrontAvailableStock } = availabilityModule
  for (const stock of [1, 5, 1000]) {
    assert.equal(getStockAvailabilityLabel(stock), "In stock")
  }
  for (const stock of [0, -1]) {
    assert.equal(getStockAvailabilityLabel(stock), "Out of stock")
  }

  const product = {
    variant_mode: "none", stock: 1000, available_stock: 0,
    has_in_stock_combination: false,
  }
  assert.equal(getStockAvailabilityLabel(getStorefrontAvailableStock(product)), "In stock")
  assert.equal(getStockAvailabilityLabel(getStorefrontAvailableStock({ ...product, stock: 0 })), "Out of stock")
  for (const variant_mode of ["size", "colour", "size_colour", "options"]) {
    assert.equal(getStockAvailabilityLabel(getStorefrontAvailableStock({
      ...product, variant_mode, stock: 0, available_stock: 95,
      has_in_stock_combination: true,
    })), "In stock")
    assert.equal(getStockAvailabilityLabel(getStorefrontAvailableStock({
      ...product, variant_mode, available_stock: 95,
      has_in_stock_combination: false,
    })), "Out of stock")
  }
})

test("cards and gallery share availability wording without exact counts or duplicate overlays", () => {
  const card = read("src/components/product-card.tsx")
  const gallery = read("src/components/product-gallery.tsx")
  const actions = read("src/components/product-actions.tsx")
  const selector = read("src/components/product-variant-selector.tsx")
  assert.match(card, /getStockBadge\(availableStock\)/)
  assert.match(card, /getStockAvailabilityLabel\(availableStock\)/)
  assert.match(gallery, /<StockBadge stock=\{getStorefrontAvailableStock\(product\)\} \/>/)
  assert.match(gallery, /getStockAvailabilityLabel\(stock\)/)
  assert.doesNotMatch(card + gallery + actions + selector, /\bLow Stock\b|items available|available in this combination/i)
  assert.match(card, /<div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-zinc-900\/50" \/>/)
  assert.doesNotMatch(actions, /\$\{product\.stock\}/)
  assert.match(actions, /maximumQuantity = Math\.min\(product\.stock, 99\)/)
  assert.match(actions, /selectedQuantity = Math\.min\(quantity, Math\.max\(1, maximumQuantity\)\)/)
  assert.match(actions, /disabled=\{isOutOfStock \|\| selectedQuantity >= maximumQuantity\}/)
  assert.match(selector, /Math\.min\(selectedVariant\.stock, 99\)/)
  assert.match(selector, /disabled=\{!isAvailable\}/)
})

test("redundant standalone back links are removed while useful navigation remains", () => {
  for (const file of [
    "src/app/(store)/products/[id]/page.tsx",
    "src/app/(store)/vendors/[id]/page.tsx",
    "src/app/(store)/sell-with-us/apply/page.tsx",
    "src/app/vendor/products/new/page.tsx",
    "src/app/vendor/products/[id]/edit/page.tsx",
    "src/app/vendor/orders/[id]/page.tsx",
    "src/app/admin/(protected)/vendor-applications/[id]/page.tsx",
    "src/app/(store)/account/addresses/page.tsx",
  ]) {
    assert.doesNotMatch(read(file), /Back to (products|vendors|Sell With Us|Products|Orders|vendor applications|account)/, file)
  }
  const detail = read("src/app/(store)/products/[id]/page.tsx")
  assert.match(detail, /aria-label="Breadcrumb"/)
  assert.match(detail, /muse-rd2 rd-product-page/)
  const vendorSidebar = read("src/components/vendor/sidebar.tsx")
  assert.match(vendorSidebar, /href: "\/vendor\/products"/)
  assert.match(vendorSidebar, /href: "\/vendor\/orders"/)
  assert.match(read("src/app/admin/(protected)/layout.tsx"), /href="\/admin\/vendor-applications"/)
  assert.match(read("src/components/navbar.tsx"), /<Link href="\/products">/)
  assert.match(read("src/components/navbar.tsx"), /<Link href="\/sell-with-us">/)
})

test("essential step, pagination, recovery, and post-submission navigation is retained", () => {
  assert.match(read("src/components/checkout-modal.tsx"), /← Back/)
  assert.match(read("src/components/product-gallery.tsx"), /aria-label="View previous product image"/)
  assert.match(read("src/components/catalogue-pagination.tsx"), /Previous/)
  assert.match(read("src/app/(store)/account/orders/order-history.tsx"), /aria-label="Previous page"/)
  assert.match(read("src/app/(store)/account/orders/page.tsx"), /current="orders"[\s\S]*role="alert"/)
  assert.match(read("src/app/(store)/account/profile/page.tsx"), /isSetupMode \? \([\s\S]*Back to shopping/)
  assert.match(read("src/app/(store)/sell-with-us/apply/application-form.tsx"), /Application received[\s\S]*Back to Sell With Us/)
})
