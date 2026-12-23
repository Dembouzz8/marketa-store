"use client"

import Link from "next/link"
import { ArrowRight, CreditCard, ShieldCheck } from "lucide-react"
import { useRef } from "react"

import { ProductImage } from "@/components/product-image"
import { cataloguePriceLabel } from "@/lib/public-pricing"
import { getProductImage } from "@/lib/utils"
import type { StorefrontProduct } from "@/types"

type HeroProduct = { product: StorefrontProduct; vendorName: string }

const sceneLayers = ["sky", "far", "lights", "mid", "fore"] as const

export function Hero({ products }: { products: HeroProduct[] }) {
  const sceneRef = useRef<HTMLDivElement>(null)
  const main = products[0]
  const floating = products.slice(1, 3)

  const moveScene = (event: React.PointerEvent<HTMLDivElement>) => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const target = sceneRef.current
    if (!target) return
    const bounds = target.getBoundingClientRect()
    target.style.setProperty("--px", String((event.clientX - bounds.left) / bounds.width - 0.5))
    target.style.setProperty("--py", String((event.clientY - bounds.top) / bounds.height - 0.5))
  }

  return (
    <section className="muse-hero" id="top" ref={sceneRef} onPointerMove={moveScene}
      onPointerLeave={() => {
        sceneRef.current?.style.setProperty("--px", "0")
        sceneRef.current?.style.setProperty("--py", "0")
      }}>
      <div className="muse-scene" aria-hidden="true">
        {sceneLayers.map((layer) => (
          <div key={layer} className={`muse-scene-layer muse-scene-${layer}`}>
            {/* The five SVG layers are extracted from the approved Muse market scene. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/muse/market-${layer}.svg`} alt="" />
          </div>
        ))}
        <div className="muse-scene-scrim" />
      </div>
      <div className="muse-wrap muse-hero-inner">
        <div className="muse-hero-copy">
          <h1>Every market.<br /><span>One basket.<svg viewBox="0 0 300 22" preserveAspectRatio="none" aria-hidden="true"><path d="M4 16 C 80 6, 190 20, 296 9" /></svg></span></h1>
          <p>An ankara dress, a new phone, something nice for the house. Shop independent Nigerian vendors from wherever you are, <strong>without entering a single bus</strong>.<span className="muse-hero-more"> Marketa brings different sellers together in one basket with one secure checkout, and you always see exactly who you are buying from.</span></p>
          <div className="muse-hero-ctas">
            <Link className="muse-button muse-button-gold" href="/products">Start shopping <ArrowRight size={18} /></Link>
            <Link className="muse-button muse-button-outline" href="/#how">How one basket works</Link>
          </div>
          <ul className="muse-hero-notes">
            <li><ShieldCheck size={17} /> Approved vendors</li>
            <li><CreditCard size={17} /> Secure Paystack checkout</li>
          </ul>
        </div>
        {main && (
          <div className="muse-hero-collage">
            <Link href={`/products/${main.product.id}`} className="muse-hero-main">
              <ProductImage src={getProductImage(main.product.images)} alt={main.product.name} fill sizes="(min-width: 920px) 430px, 1px" className="object-cover" />
              <span className="muse-hero-tag"><small>{main.product.name}</small><b>{cataloguePriceLabel(main.product)}</b></span>
            </Link>
            {floating.map(({ product, vendorName }, index) => (
              <Link key={product.id} href={`/products/${product.id}`} className={`muse-float-card muse-float-${index}`} aria-label={`View ${product.name}`}>
                <span className="muse-float-image"><ProductImage src={getProductImage(product.images)} alt="" fill sizes="190px" className="object-cover" /></span>
                <span className="muse-float-info"><b>{product.name}</b><small>{vendorName}</small><strong>{cataloguePriceLabel(product)}</strong></span>
              </Link>
            ))}
            <div className="muse-hero-vendor-note"><span className="muse-vendor-monogram">M</span><span><b>Named vendors</b><small>Every seller is named on their listings. You always know who you are buying from.</small></span></div>
          </div>
        )}
      </div>
      <div className="muse-market-marquee" aria-hidden="true"><span>Balogun · Alaba International · Computer Village · Ariaria · Wuse Market · Onitsha Main Market · Balogun · Alaba International · Computer Village · Ariaria · Wuse Market · Onitsha Main Market</span></div>
    </section>
  )
}
