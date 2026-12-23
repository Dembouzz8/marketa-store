import Link from "next/link"
import { CatalogueFilterSection } from "@/components/catalogue-filter-section"
import { priceFilterSummary } from "@/components/catalogue-filter-summary"
import { CatalogueMobileFilters } from "@/components/catalogue-mobile-filters"
import { CatalogueSortControl } from "@/components/catalogue-sort"
import { STORE_CATEGORIES } from "@/lib/storefront"
import { catalogueHref, type CatalogueParams } from "@/lib/catalogue"
import type { CatalogueVendor } from "@/types"

export function CatalogueFilters({ params, vendors }: { params: CatalogueParams; vendors: CatalogueVendor[] }) {
  const count = [params.q, params.category, params.vendor, params.minPrice !== null,
    params.maxPrice !== null, params.availability !== "all"].filter(Boolean).length
  return <>
    <div className="rd-mobile-filter-bar">
      <CatalogueMobileFilters count={count}><FilterFields params={params} vendors={vendors} /></CatalogueMobileFilters>
      <CatalogueSortControl params={params} />
    </div>
    <aside className="rd-filter-aside" aria-label="Product filters">
      <form action="/products" className="rd-filter-panel">
        <div className="rd-filter-head"><h2>Filters</h2><Link href="/products">Clear all</Link></div>
        <FilterFields params={params} vendors={vendors} />
        <button className="rd-primary rd-filter-apply">Show products</button>
      </form>
    </aside>
  </>
}

export function FilterFields({ params, vendors }: { params: CatalogueParams; vendors: CatalogueVendor[] }) {
  const category = STORE_CATEGORIES.find(item => item.slug === params.category)?.name ?? "Whole market"
  const vendor = vendors.find(item => item.id === params.vendor)?.name ?? "All vendors"
  const price = priceFilterSummary(String(params.minPrice ?? ""), String(params.maxPrice ?? ""))
  const availability = params.availability === "in-stock" ? "In stock only"
    : params.availability === "out-of-stock" ? "Out of stock" : "All products"
  const presets = [
    { label: "Under ₦10,000", min: null, max: 10000 },
    { label: "₦10,000 to ₦50,000", min: 10000, max: 50000 },
    { label: "₦50,000 to ₦500,000", min: 50000, max: 500000 },
    { label: "Over ₦500,000", min: 500000, max: null },
  ]
  return <div className="rd-filter-fields">
    {params.q && <input type="hidden" name="q" value={params.q} />}
    <input type="hidden" name="sort" value={params.sort} />
    <CatalogueFilterSection key={`category:${params.category}`} title="Category" summary={category} active={!!params.category}>
    <fieldset className="rd-filter-group"><legend className="sr-only">Category</legend><div className="rd-filter-options">
      {[{ slug: "", name: "Whole market" }, ...STORE_CATEGORIES].map(category =>
        <label className="rd-filter-option" key={category.slug}><input type="radio" name="category" value={category.slug} defaultChecked={params.category === category.slug} /><span>{category.name}</span></label>)}
    </div></fieldset></CatalogueFilterSection>
    <CatalogueFilterSection key={`vendor:${params.vendor}`} title="Vendor" summary={vendor} active={!!params.vendor}>
    <fieldset className="rd-filter-group"><legend className="sr-only">Vendor</legend><div className="rd-filter-options">
      {[{ id: "", name: "All vendors" }, ...vendors].map(vendor =>
        <label className="rd-filter-option" key={vendor.id}><input type="radio" name="vendor" value={vendor.id} defaultChecked={params.vendor === vendor.id} /><span>{vendor.name}</span></label>)}
    </div></fieldset></CatalogueFilterSection>
    <CatalogueFilterSection key={`price:${params.minPrice}:${params.maxPrice}`} title="Price range" summary={price} active={params.minPrice !== null || params.maxPrice !== null}>
    <fieldset className="rd-filter-group"><legend className="sr-only">Price range</legend>
      <div className="rd-price-presets">{presets.map(preset => <Link key={preset.label}
        href={catalogueHref(params, { minPrice: preset.min, maxPrice: preset.max, page: 1 })}
        aria-current={params.minPrice === preset.min && params.maxPrice === preset.max ? "true" : undefined}>{preset.label}</Link>)}</div>
      <div className="rd-price-inputs">
        <label>Minimum (₦)<input name="minPrice" type="number" inputMode="decimal" min="0" max="9999999999.99" step="0.01" placeholder="No minimum" defaultValue={params.minPrice ?? ""} /></label>
        <span aria-hidden="true">to</span>
        <label>Maximum (₦)<input name="maxPrice" type="number" inputMode="decimal" min="0" max="9999999999.99" step="0.01" placeholder="No maximum" defaultValue={params.maxPrice ?? ""} /></label>
      </div>
      <p className="rd-filter-note">Prices are as listed by sellers.</p>
    </fieldset></CatalogueFilterSection>
    <CatalogueFilterSection key={`availability:${params.availability}`} title="Availability" summary={availability} active={params.availability !== "all"}>
    <fieldset className="rd-filter-group"><legend className="sr-only">Availability</legend><div className="rd-filter-options">
      {[{ value: "all", label: "All products" }, { value: "in-stock", label: "In stock only" }, { value: "out-of-stock", label: "Out of stock" }].map(option =>
        <label className="rd-filter-option" key={option.value}><input type="radio" name="availability" value={option.value} defaultChecked={params.availability === option.value} /><span>{option.label}</span></label>)}
    </div></fieldset></CatalogueFilterSection>
  </div>
}
