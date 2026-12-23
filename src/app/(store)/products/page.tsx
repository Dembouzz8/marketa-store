import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { Search, SearchX, Store, X } from "lucide-react"
import { CatalogueActiveFilters } from "@/components/catalogue-active-filters"
import { CatalogueFilters } from "@/components/catalogue-filters"
import { CataloguePagination } from "@/components/catalogue-pagination"
import { CatalogueSortControl } from "@/components/catalogue-sort"
import { MuseAwning } from "@/components/muse-awning"
import { ProductCard } from "@/components/product-card"
import { catalogueHref, getActiveVendors, getCatalogue, parseCatalogueParams, type RawCatalogueParams } from "@/lib/catalogue"
import { getCategoryName } from "@/lib/storefront"

export const dynamic = "force-dynamic"
export const metadata: Metadata = { title: "All products | Marketa", description: "Search the whole market, then narrow it down by category, vendor, price and availability." }

export default async function ProductsPage({ searchParams }: { searchParams: Promise<RawCatalogueParams> }) {
  const params = parseCatalogueParams(await searchParams)
  const vendors = await getActiveVendors()
  const result = await getCatalogue(params, vendors)
  if (params.page !== result.page) {
    redirect(catalogueHref(params, { page: result.page }))
  }
  const hasFilters = Boolean(params.q || params.category || params.vendor || params.minPrice !== null || params.maxPrice !== null || params.availability !== "all")
  return <main className="muse-rd2 rd-listing">
    <div className="muse-wrap">
      <nav className="rd-crumbs" aria-label="Breadcrumb"><Link href="/">Home</Link><span aria-hidden="true">›</span><span aria-current="page">All products</span></nav>
      <div className="rd-listing-head"><div><MuseAwning /><h1>All products</h1></div>
        <p>Search the whole market, then narrow it down by category, vendor, price and availability. Every listing names its seller, and one basket still means one secure payment.</p></div>
      <form action="/products" className="rd-listing-search" role="search">
        <Search size={20} aria-hidden="true" /><input name="q" type="search" defaultValue={params.q} maxLength={100} placeholder="Search phones, laptops, ankara, earbuds…" aria-label="Search all products" />
        {params.q && <Link href={catalogueHref(params, { q: "", page: 1 })} className="rd-search-clear" aria-label="Clear search"><X size={15} /></Link>}
        {params.category && <input type="hidden" name="category" value={params.category} />}
        {params.vendor && <input type="hidden" name="vendor" value={params.vendor} />}
        {params.minPrice !== null && <input type="hidden" name="minPrice" value={params.minPrice} />}
        {params.maxPrice !== null && <input type="hidden" name="maxPrice" value={params.maxPrice} />}
        {params.availability !== "all" && <input type="hidden" name="availability" value={params.availability} />}
        {params.sort !== "newest" && <input type="hidden" name="sort" value={params.sort} />}
        <button type="submit" className="sr-only">Search</button>
      </form>
      <div className="rd-listing-layout">
        <CatalogueFilters params={params} vendors={vendors} />
        <div className="rd-listing-main">
          <div className="rd-listing-bar"><p aria-live="polite"><b>{result.products.length} of {result.total} products</b> · {getCategoryName(params.category) ?? "Whole market"}</p><CatalogueSortControl params={params} /></div>
          <CatalogueActiveFilters params={params} vendors={vendors} />
          {vendors.length === 0 ? <EmptyState icon="store" title="The marketplace is currently empty" description="Products from our vendors will appear here when they become available." />
            : result.products.length ? <><div className="rd-catalogue-grid">{result.products.map(({ product, vendor }, index) => <ProductCard key={product.id} product={product} vendorName={vendor.name} vendorLocation={vendors.find(v => v.id === vendor.id)?.location ?? undefined} index={index} />)}</div><CataloguePagination params={params} page={result.page} totalPages={result.totalPages} /></>
            : <EmptyState icon="search" title={hasFilters ? "Nothing matches those filters." : "No products available right now"} description="Try a wider price range, another category, or clear the filters to see the whole market." />}
        </div>
      </div>
    </div>
  </main>
}

function EmptyState({ icon, title, description }: { icon: "search" | "store"; title: string; description: string }) {
  const Icon = icon === "search" ? SearchX : Store
  return <div className="rd-empty"><MuseAwning /><Icon size={42} /><h2>{title}</h2><p>{description}</p><Link href="/products" className="rd-primary">Clear filters</Link></div>
}
