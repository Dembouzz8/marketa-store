import Link from "next/link"
import { BadgeCheck, MapPin, PackageOpen, ShieldCheck, CreditCard, ArrowRight, Store } from "lucide-react"
import { notFound } from "next/navigation"
import { MuseAwning } from "@/components/muse-awning"
import { MuseVendorCard, StoreLights, VendorProductStrip } from "@/components/muse-vendor"
import { ProductCard } from "@/components/product-card"
import { getActiveProductsByVendorId, getActiveVendorById, getActiveVendors, isUuid } from "@/lib/catalogue"

export const dynamic = "force-dynamic"

export default async function VendorStorefrontPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!isUuid(id)) notFound()
  const vendor = await getActiveVendorById(id)
  if (!vendor) notFound()
  const products = await getActiveProductsByVendorId(vendor.id)
  const otherVendors = (await getActiveVendors()).filter(other => other.id !== vendor.id)
  const otherStores = await Promise.all(otherVendors.map(async other => ({ vendor: other, products: await getActiveProductsByVendorId(other.id) })))
  const category = vendor.main_category?.trim()
  const location = vendor.location?.trim()
  const description = vendor.description?.trim()
  const shippingInfo = vendor.shipping_info?.trim()
  const returnInfo = vendor.return_info?.trim()
  return <main className="muse-rd2 rd-storefront">
    <section className="rd-store-banner"><StoreLights /><div className="muse-wrap rd-store-banner-in">
      <div><nav className="rd-crumbs" aria-label="Breadcrumb"><Link href="/">Home</Link><span aria-hidden="true">›</span><Link href="/vendors">Vendors</Link><span aria-hidden="true">›</span><span aria-current="page">{vendor.name}</span></nav><MuseAwning light />
        <span className="rd-store-kicker"><ShieldCheck size={15} />{vendor.is_verified === true ? "Verified vendor on Marketa" : "Approved vendor on Marketa"}</span>
        <h1>{vendor.name}{vendor.is_verified === true && <BadgeCheck size={30} aria-label="Verified vendor" />}</h1>
        <div className="rd-store-meta">{location && <span><MapPin size={16} />{location}</span>}{category && <span><Store size={16} />{category}</span>}<span><PackageOpen size={16} />{products.length} products listed</span></div>
        {description && <p className="rd-store-bio">{description}</p>}
      </div><VendorProductStrip products={products} large />
    </div></section><div className="rd-store-awning-edge" aria-hidden="true" />
    <div className="muse-wrap rd-store-body"><div className="rd-store-trust">
      <div><span><ShieldCheck size={22} /></span><div><h2>Checked before listing</h2><p>Marketa approves vendors before they list, and this seller is named on every product.</p></div></div>
      <div><span><CreditCard size={22} /></span><div><h2>Secure Paystack checkout</h2><p>Pay once for your whole basket. Your card details never go to the vendor.</p></div></div>
    </div>
      <section className="rd-store-shop" aria-labelledby="store-products-heading"><MuseAwning /><div className="rd-section-head"><div><h2 id="store-products-heading">Shop {vendor.name}</h2><p>Everything here can share one basket with items from other vendors.</p></div><Link className="rd-outline" href={`/products?vendor=${vendor.id}`}>Search and filter this shop <ArrowRight size={16} /></Link></div>
        <p className="rd-store-count"><b>{products.length} products</b> · Whole shop · Newest first</p>
        {products.length ? <div className="rd-store-grid">{products.map((product, index) => <ProductCard key={product.id} product={product} vendorName={vendor.name} vendorLocation={location || undefined} index={index} />)}</div> : <div className="rd-empty"><PackageOpen size={42} /><h2>No products available right now</h2><p>This store does not currently have active products to display. Please check back later.</p><Link className="rd-outline" href="/products">Browse all products</Link></div>}
      </section>
      {(shippingInfo || returnInfo) && <section className="rd-delivery-panel rd-store-delivery"><h2>Delivery and returns</h2>{shippingInfo && <div><h3>Shipping Information</h3><p>{shippingInfo}</p></div>}{returnInfo && <div><h3>Return Information</h3><p>{returnInfo}</p></div>}</section>}
      {otherStores.length > 0 && <section className="rd-recommendations"><MuseAwning /><div className="rd-section-head"><h2>More vendors on Marketa</h2></div><div className="rd-vendors-grid mt-6">{otherStores.map(store => <MuseVendorCard key={store.vendor.id} vendor={store.vendor} products={store.products} />)}</div></section>}
    </div>
  </main>
}
