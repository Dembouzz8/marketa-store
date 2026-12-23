import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowRight, BadgeCheck, CreditCard, MapPin, PackageCheck } from "lucide-react"
import { MuseAwning } from "@/components/muse-awning"
import { ProductActions } from "@/components/product-actions"
import { ProductCard } from "@/components/product-card"
import { ProductGallery } from "@/components/product-gallery"
import { isCustomerVariantCartEnabled } from "@/lib/customer-variant-cart-gate"
import { isCustomerVariantCheckoutEnabled } from "@/lib/customer-variant-checkout-gate"
import { getProductDetail, isProductId } from "@/lib/product-detail"
import { getActiveVendorById } from "@/lib/catalogue"
import { categoryMatchesSlug, STORE_CATEGORIES, toCategorySlug } from "@/lib/storefront"
import { getStockAvailabilityLabel, getStorefrontAvailableStock } from "@/lib/storefront-availability"
import type { CatalogueProduct } from "@/types"

export const dynamic = "force-dynamic"

export default async function ProductDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  if (!isProductId(id)) notFound()
  const detail = await getProductDetail(id)
  if (!detail.current) notFound()
  const { product } = detail.current
  const vendor = await getActiveVendorById(detail.current.vendor.id)
  if (!vendor) notFound()
  const categoryName = product.category ? STORE_CATEGORIES.find(item => categoryMatchesSlug(product.category!, item.slug))?.name ?? product.category : "Other"
  const availability = getStockAvailabilityLabel(getStorefrontAvailableStock(product))
  const variantCartEnabled = isCustomerVariantCartEnabled(process.env.CUSTOMER_VARIANT_CART_ENABLED)
  const variantCheckoutEnabled = isCustomerVariantCheckoutEnabled(process.env.CUSTOMER_VARIANT_CHECKOUT_ENABLED)
  return <main className="muse-rd2 rd-product-page"><div className="muse-wrap">
    <div className="rd-product-top"><nav className="rd-crumbs" aria-label="Breadcrumb"><Link href="/">Home</Link><span aria-hidden="true">›</span><Link href="/products">All products</Link><span aria-hidden="true">›</span><Link href={product.category ? `/products?category=${toCategorySlug(categoryName)}` : "/products"}>{categoryName}</Link></nav>{vendor.location && <p>{vendor.location}</p>}</div>
    <div className="rd-product-layout"><ProductGallery product={product} />
      <div className="rd-product-info"><MuseAwning /><p className="rd-product-vendor"><Link href={`/vendors/${vendor.id}`}>{vendor.name}</Link>{vendor.is_verified === true && <BadgeCheck size={18} aria-label="Verified vendor" />}{vendor.location && <span><MapPin size={14} />{vendor.location}</span>}</p>
        <h1>{product.name}</h1>
        <div className="rd-product-chips"><span>{categoryName}</span>{vendor.location && <span><MapPin size={14} />{vendor.location}</span>}<span><PackageCheck size={14} />{availability}</span></div>
        <ProductActions product={product} variantProjection={detail.variantProjection} variantCartEnabled={variantCartEnabled} variantCheckoutEnabled={variantCheckoutEnabled}>
          <p className="rd-product-description">{product.description?.trim() || "The vendor has not provided a description for this product."}</p>
          <dl className="rd-product-details"><div><dt>Sold by</dt><dd>{vendor.name}</dd></div>{vendor.location && <div><dt>Vendor location</dt><dd>{vendor.location}</dd></div>}<div><dt>Category</dt><dd>{categoryName}</dd></div><div><dt>Availability</dt><dd>{availability}</dd></div></dl>
        </ProductActions>
        {(vendor.shipping_info?.trim() || vendor.return_info?.trim()) && <section className="rd-delivery-panel"><h2>Delivery and returns</h2>{vendor.shipping_info?.trim() && <div><b>Shipping information</b><p>{vendor.shipping_info}</p></div>}{vendor.return_info?.trim() && <div><b>Return information</b><p>{vendor.return_info}</p></div>}</section>}
        <div className="rd-secure-note"><CreditCard size={21} /><div><b>Pay once, securely</b><p>One Paystack payment covers the whole basket, across every vendor in it.</p></div></div>
        <div className="rd-vendor-panel"><div><span>Sold by {vendor.is_verified === true ? "a verified vendor" : "an approved vendor"}</span><h2><Link href={`/vendors/${vendor.id}`}>{vendor.name}</Link>{vendor.is_verified === true && <BadgeCheck size={18} />}</h2>{vendor.location && <p>{vendor.location} · Approved before listing</p>}</div><Link className="rd-outline" href={`/vendors/${vendor.id}`}>Visit storefront <ArrowRight size={16} /></Link></div>
      </div>
    </div>
    <RecommendationSection title="You may also like" note="Same category first, then more from across the market. One basket, one secure payment." products={detail.related} />
    <RecommendationSection title={`More from ${vendor.name}`} note="Other products listed by this vendor, ready for the same basket." products={detail.sameVendor} href={`/vendors/${vendor.id}`} />
  </div></main>
}

function RecommendationSection({ title, note, products, href }: { title: string; note: string; products: CatalogueProduct[]; href?: string }) {
  if (!products.length) return null
  return <section className="rd-recommendations" aria-label={title}><MuseAwning /><div className="rd-section-head"><div><h2>{title}</h2><p>{note}</p></div>{href && <Link href={href} className="rd-outline">View all products <ArrowRight size={16} /></Link>}</div><div className="rd-related-grid">{products.map(({ product, vendor }, index) => <ProductCard key={product.id} product={product} vendorName={vendor.name} index={index} />)}</div></section>
}
