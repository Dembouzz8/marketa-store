import type { Metadata } from "next"
import Link from "next/link"
import { Store } from "lucide-react"
import { MuseAwning } from "@/components/muse-awning"
import { MuseVendorCard, StoreLights } from "@/components/muse-vendor"
import { getActiveProductsByVendorId, getActiveVendors } from "@/lib/catalogue"

export const dynamic = "force-dynamic"
export const metadata: Metadata = { title: "Meet the vendors | Marketa", description: "Independent Nigerian businesses, each with their own storefront." }

export default async function VendorsPage() {
  const vendors = await getActiveVendors()
  const stores = await Promise.all(vendors.map(async vendor => ({ vendor, products: await getActiveProductsByVendorId(vendor.id) })))
  return <main className="muse-rd2 rd-directory">
    <section className="rd-store-banner"><StoreLights /><div className="muse-wrap rd-store-banner-in rd-directory-banner">
      <nav className="rd-crumbs" aria-label="Breadcrumb"><Link href="/">Home</Link><span aria-hidden="true">›</span><span aria-current="page">Vendors</span></nav>
      <MuseAwning light /><h1>Meet the vendors</h1><p className="rd-store-bio">Independent Nigerian businesses, each with their own storefront. <strong>Visit a shop, see exactly who you are buying from,</strong> and mix items from different vendors in one basket with one secure checkout.</p>
    </div></section><div className="rd-store-awning-edge" aria-hidden="true" />
    <section className="muse-wrap rd-directory-body"><p className="rd-directory-count"><b>{vendors.length} {vendors.length === 1 ? "vendor" : "vendors"}</b> · {stores.reduce((count, store) => count + store.products.length, 0)} products · every seller checked before listing</p>
      {stores.length ? <div className="rd-vendors-grid">{stores.map(({ vendor, products }) => <MuseVendorCard key={vendor.id} vendor={vendor} products={products} />)}</div> : <div className="rd-empty"><Store size={42} /><h2>No vendors to show yet</h2><p>Check back as the marketplace grows.</p><Link className="rd-outline" href="/products">Browse products</Link></div>}
    </section>
  </main>
}
