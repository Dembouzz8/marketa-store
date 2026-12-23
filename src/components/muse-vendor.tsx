import Link from "next/link"
import { ArrowRight, BadgeCheck, Store } from "lucide-react"
import { ProductImage } from "@/components/product-image"
import { cataloguePriceLabel } from "@/lib/public-pricing"
import { getProductImage } from "@/lib/utils"
import type { PublicVendor, StorefrontProduct } from "@/types"

export function StoreLights() {
  return <div className="rd-store-lights" aria-hidden="true"><svg viewBox="0 0 1440 90" preserveAspectRatio="none"><path d="M-20 6 Q 360 78 720 34 T 1460 10" fill="none" stroke="rgba(255,243,209,.35)" strokeWidth="2" /><path d="M-20 34 Q 420 96 840 52 T 1460 38" fill="none" stroke="rgba(255,243,209,.22)" strokeWidth="2" /><g fill="#ffd970">{[[120,34],[300,52],[480,52],[660,40],[840,36],[1020,34],[1200,28],[1360,18],[210,66],[570,74],[930,62],[1290,50]].map(([cx,cy], index) => <circle key={cx} cx={cx} cy={cy} r={index < 8 ? 5 : 4} opacity={index < 8 ? 1 : .75} />)}</g><g fill="rgba(242,183,5,.28)">{[[120,34],[480,52],[840,36],[1200,28],[300,52],[1020,34]].map(([cx,cy], index) => <circle key={cx} cx={cx} cy={cy} r={index < 4 ? 13 : 11} />)}</g></svg></div>
}

export function VendorProductStrip({ products, large = false }: { products: StorefrontProduct[]; large?: boolean }) {
  const previews = products.filter(product => product.images.some(image => image.trim())).slice(0, 3)
  return <div className={large ? "rd-store-strip" : "rd-vendor-strip"} style={{ gridTemplateColumns: previews.length > 1 ? "1.4fr 1fr 1fr" : "1fr" }}>
    {previews.length ? previews.map(product => <div className="relative min-w-0 overflow-hidden" key={product.id}><ProductImage src={getProductImage(product.images)} alt={product.name} fill sizes={large ? "(min-width: 960px) 18vw, 34vw" : "(min-width: 800px) 15vw, 34vw"} className="object-cover" /></div>) : <div className="rd-strip-empty"><Store size={42} aria-hidden="true" /></div>}
  </div>
}

export function MuseVendorCard({ vendor, products }: { vendor: PublicVendor; products: StorefrontProduct[] }) {
  return <Link href={`/vendors/${vendor.id}`} className="rd-vendor-card" aria-label={`Visit the ${vendor.name} storefront`}>
    <VendorProductStrip products={products} />
    <div className="rd-vendor-card-in"><span className="rd-vendor-where">{[vendor.main_category?.trim(), vendor.location?.trim()].filter(Boolean).join(" · ")}</span>
      <h2>{vendor.name}{vendor.is_verified === true && <BadgeCheck size={20} aria-label="Verified vendor" />}</h2>
      {vendor.description?.trim() && <p>{vendor.description}</p>}
      {products.length > 0 && <ul>{products.slice(0, 3).map(product => <li key={product.id}><span>{product.name}</span><b>{cataloguePriceLabel(product)}</b></li>)}</ul>}
      <div className="rd-vendor-foot"><span>{products.length} {products.length === 1 ? "product" : "products"}</span><span>Visit storefront <ArrowRight size={15} /></span></div>
    </div>
  </Link>
}
