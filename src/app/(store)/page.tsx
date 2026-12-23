import Link from "next/link"
import { ArrowRight, BadgeCheck, CreditCard, Laptop, ShieldCheck, Shirt, Smartphone, Store, Home as HomeIcon, Sparkles, UtensilsCrossed, ShoppingBag } from "lucide-react"

import { Hero } from "@/components/hero"
import { HomepageSort } from "@/components/homepage-sort"
import { MuseAwning } from "@/components/muse-awning"
import { ProductCard } from "@/components/product-card"
import { ProductImage } from "@/components/product-image"
import { getActiveVendors, getCatalogue, parseCatalogueParams, type CatalogueParams, type RawCatalogueParams } from "@/lib/catalogue"
import { homepageShopHref } from "@/lib/homepage-discovery"
import { cataloguePriceLabel, formatPublicKobo, parseCataloguePrice } from "@/lib/public-pricing"
import { categoryMatchesSlug, STORE_CATEGORIES } from "@/lib/storefront"
import { supabase } from "@/lib/supabase"
import { getProductImage } from "@/lib/utils"
import type { PublicVendor, StorefrontProduct } from "@/types"

export const dynamic = "force-dynamic"

const categoryIcons: Record<string, React.ComponentType<{ size?: number }>> = {
  fashion: Shirt, "phones-and-tablets": Smartphone, computing: Laptop,
  electronics: CreditCard, "home-and-kitchen": HomeIcon,
  "beauty-and-personal-care": Sparkles, "food-and-groceries": UtensilsCrossed,
}

async function getHomepageData(selection: CatalogueParams) {
  const vendors = await getActiveVendors()
  if (vendors.length === 0) return {
    products: [] as StorefrontProduct[], discoveryProducts: [] as StorefrontProduct[],
    discoveryTotal: 0, vendors, categoryCounts: new Map<string, number>(),
  }
  const ids = vendors.map((vendor) => vendor.id)
  const baselineQuery = getCatalogue(parseCatalogueParams({}), vendors)
  const discoveryQuery = selection.category || selection.sort !== "newest"
    ? getCatalogue(selection, vendors) : baselineQuery
  const [baselineResult, discoveryResult, categoriesResult] = await Promise.all([
    baselineQuery,
    discoveryQuery,
    supabase.from("public_storefront_products").select("category")
      .in("vendor_id", ids).limit(1000),
  ])
  if (categoriesResult.error) {
    throw new Error("Unable to load the market today.")
  }
  const categoryCounts = new Map<string, number>()
  for (const row of categoriesResult.data ?? []) {
    for (const category of STORE_CATEGORIES) {
      if (row.category && categoryMatchesSlug(row.category, category.slug)) {
        categoryCounts.set(category.slug, (categoryCounts.get(category.slug) ?? 0) + 1)
        break
      }
    }
  }
  return {
    products: baselineResult.products.slice(0, 8).map(({ product }) => product),
    discoveryProducts: discoveryResult.products.slice(0, 8).map(({ product }) => product),
    discoveryTotal: discoveryResult.total, vendors, categoryCounts,
  }
}

function SectionHeading({ title, note }: { title: string; note: string }) {
  return <div className="muse-section-heading"><div><MuseAwning /><h2>{title}</h2></div><p>{note}</p></div>
}

export default async function Home({ searchParams }: { searchParams: Promise<RawCatalogueParams> }) {
  const raw = await searchParams
  const selection = parseCatalogueParams({ category: raw.category, sort: raw.sort })
  const { products, discoveryProducts, discoveryTotal, vendors, categoryCounts } = await getHomepageData(selection)
  const vendorById = new Map(vendors.map((vendor) => [vendor.id, vendor]))
  const featuredVendors = vendors.slice(0, 4)
  const availableCategories = STORE_CATEGORIES.filter((category) => (categoryCounts.get(category.slug) ?? 0) > 0)
  const receiptProducts = products.filter((product) => parseCataloguePrice(product).kind === "fixed").slice(0, 3)
  const receiptTotal = receiptProducts.reduce((sum, product) => {
    const price = parseCataloguePrice(product)
    return sum + (price.kind === "fixed" ? price.minKobo : 0)
  }, 0)

  return (
    <main className="muse-home">
      <Hero />
      <section className="muse-section muse-shop muse-wrap" id="shop">
        <SectionHeading title="What's in the market today" note="Mix items from different vendors in one basket and pay for them once." />
        <div className="muse-categories" aria-label="Browse by category">
          <Link href={homepageShopHref("", selection.sort)} className="muse-category" aria-current={!selection.category ? "true" : undefined}><span className="muse-category-icon"><ShoppingBag size={19} /></span><strong>Whole market</strong></Link>
          {availableCategories.map((category) => {
            const Icon = categoryIcons[category.slug] ?? Store
            return <Link key={category.slug} href={homepageShopHref(category.slug, selection.sort)} className="muse-category" aria-current={selection.category === category.slug ? "true" : undefined}>
              <span className="muse-category-icon"><Icon size={19} /></span>
              <span className="muse-category-count">{categoryCounts.get(category.slug)}</span>
              <strong>{category.name}</strong>
            </Link>
          })}
        </div>
        <Link href="/products" className="muse-browse-all">Browse all products, with filters<ArrowRight size={16} strokeWidth={2.3} /></Link>
        <div className="muse-home-toolbar">
          <p className="muse-result-line" aria-live="polite"><b>{discoveryProducts.length} of {discoveryTotal} products</b> · {STORE_CATEGORIES.find((category) => category.slug === selection.category)?.name ?? "Whole market"}</p>
          <HomepageSort category={selection.category} sort={selection.sort} />
        </div>
        {discoveryProducts.length ? <div className="muse-product-grid">
          {discoveryProducts.map((product, index) => {
            const vendor = vendorById.get(product.vendor_id)
            return <ProductCard key={product.id} product={product} index={index} vendorName={vendor?.name} vendorLocation={vendor?.location ?? undefined} />
          })}
        </div> : <div className="muse-empty">Check the catalogue again soon for the latest additions.</div>}
      </section>

      <section className="muse-section muse-how muse-wrap" id="how">
        <div className="muse-how-panel"><div className="muse-how-grid"><div>
          <MuseAwning /><h2>Many vendors. One basket. No wahala.</h2>
          <p className="muse-how-intro">Buying from different sellers usually means separate transfers, separate delivery talks and several people to chase. Marketa keeps it as one order.</p>
          <div className="muse-steps">
            <div><span>01</span><div><h3>Fill one basket</h3><p>Mix fashion, gadgets and home things freely.</p></div></div>
            <div><span>02</span><div><h3>Review your order</h3><p>Check your items and total before paying.</p></div></div>
            <div><span>03</span><div><h3>Pay once, securely</h3><p>One Paystack payment covers the whole basket. Your card details never go to the vendor.</p></div></div>
          </div>
        </div><div className="muse-receipt-wrap">
          {receiptProducts.length > 0 && <div className="muse-receipt" aria-label="Illustrative basket of current products">
            <div className="muse-receipt-head"><b>marketa.</b><small>One basket, every vendor</small></div>
            {receiptProducts.map((product) => <div className="muse-receipt-row" key={product.id}><span><small>{vendorById.get(product.vendor_id)?.name}</small>{product.name}</span><b>{cataloguePriceLabel(product)}</b></div>)}
            <div className="muse-receipt-total"><span>Items subtotal</span><b>{formatPublicKobo(receiptTotal)}</b></div>
            <span className="muse-receipt-stamp">PAYSTACK</span><div className="muse-barcode" aria-hidden="true" />
          </div>}
          {receiptProducts.length > 0 && <p>Illustrative basket of current products.</p>}
        </div></div></div>
      </section>

      <section className="muse-section muse-vendors muse-wrap" id="vendors">
        <SectionHeading title="Meet the vendors" note="No warehouse and no anonymous listings. Tap a vendor to visit their storefront." />
        <div className="muse-vendor-grid">
          {featuredVendors.map((vendor: PublicVendor) => {
            const vendorProducts = products.filter((product) => product.vendor_id === vendor.id).slice(0, 3)
            return <Link href={`/vendors/${vendor.id}`} key={vendor.id} className="muse-vendor-card">
              <div className="muse-vendor-strip">{vendorProducts.length ? vendorProducts.map((product) => <span key={product.id}><ProductImage src={getProductImage(product.images)} alt="" fill sizes="(min-width: 820px) 180px, 120px" className="object-cover" /></span>) : <span className="muse-vendor-strip-empty"><Store size={42} /></span>}</div>
              <div className="muse-vendor-card-body"><div className="muse-vendor-heading"><span className="muse-vendor-monogram">{vendor.name.slice(0, 1).toUpperCase()}</span><div><small>{[vendor.main_category, vendor.location].filter(Boolean).join(" · ")}</small><h3>{vendor.name} {vendor.is_verified === true && <BadgeCheck size={20} aria-label="Verified vendor" />}</h3></div></div>
                {vendor.description?.trim() && <p>{vendor.description}</p>}
                <span className="muse-vendor-card-link">Visit storefront <ArrowRight size={17} /></span>
              </div>
            </Link>
          })}
        </div>
        <Link href="/vendors" className="muse-text-link">Browse all vendors <ArrowRight size={16} /></Link>
      </section>

      <section className="muse-trust"><div className="muse-wrap muse-trust-grid"><div>
        <MuseAwning light /><h2>“What I ordered” should equal <em>what you get.</em></h2>
        <p>Every Nigerian shopper knows the meme.</p>
        <Link href="/products" className="muse-button muse-button-gold">Browse the market <ArrowRight size={18} /></Link>
      </div><ul>
        <li><ShieldCheck size={23} /><span><b>Approved vendors</b><small>Sellers are approved before they list, and named on every product.</small></span></li>
        <li><CreditCard size={23} /><span><b>Secure Paystack payments</b><small>Your card details are never shared with vendors.</small></span></li>
      </ul></div></section>
    </main>
  )
}
