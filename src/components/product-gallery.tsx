"use client"

import Image from "next/image"
import { ChevronLeft, ChevronRight, ImageOff, ZoomIn } from "lucide-react"
import { useMemo, useState } from "react"

import {
  getStockAvailabilityLabel,
  getStorefrontAvailableStock,
} from "@/lib/storefront-availability"
import { cn } from "@/lib/utils"
import { cataloguePriceLabel } from "@/lib/public-pricing"
import type { StorefrontProduct } from "@/types"

function usableImages(images: string[]): string[] {
  return Array.from(
    new Set((images ?? []).map((image) => image.trim()).filter(Boolean))
  ).slice(0, 6)
}

export function ProductGallery({ product }: { product: StorefrontProduct }) {
  return <ProductGalleryContent key={product.id} product={product} />
}

function ProductGalleryContent({ product }: { product: StorefrontProduct }) {
  const images = useMemo(() => usableImages(product.images), [product.images])
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [brokenImages, setBrokenImages] = useState<string[]>([])
  const [zoomed, setZoomed] = useState(false)
  const selectedImage = images[selectedIndex] ?? images[0] ?? ""
  const selectedIsBroken = !selectedImage || brokenImages.includes(selectedImage)

  const markBroken = (image: string) => {
    setBrokenImages((current) =>
      current.includes(image) ? current : [...current, image]
    )
  }

  const showPreviousImage = () => {
    setSelectedIndex((current) => (current - 1 + images.length) % images.length)
  }

  const showNextImage = () => {
    setSelectedIndex((current) => (current + 1) % images.length)
  }

  return (
    <div className="rd-product-media min-w-0 space-y-4">
      <div className="rd-product-photo relative w-full overflow-hidden bg-zinc-100" data-zoomed={zoomed}>
        {selectedIsBroken ? (
          <ImageFallback />
        ) : (
          <Image
            src={selectedImage}
            alt={
              images.length > 1
                ? `${product.name}, image ${selectedIndex + 1} of ${images.length}`
                : product.name
            }
            fill
            priority
            unoptimized
            sizes="(min-width: 1024px) 50vw, 100vw"
            className="object-cover"
            style={{ transform: zoomed ? "scale(1.8)" : undefined }}
            onError={() => markBroken(selectedImage)}
          />
        )}
        {!selectedIsBroken && <button type="button" className="rd-zoom-target" onClick={() => setZoomed(current => !current)} aria-label={zoomed ? "Zoom out product image" : "Zoom in product image"} aria-pressed={zoomed} />}
        {product.category && <span className="rd-gallery-category">{product.category}</span>}
        <div className="rd-product-tag" aria-hidden="true"><span>{product.category}</span><b>{cataloguePriceLabel(product)}</b></div>
        {images.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => { setZoomed(false); showPreviousImage() }}
              className="absolute left-3 top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full border border-zinc-200 bg-white/90 text-zinc-800 shadow-sm backdrop-blur transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
              aria-label="View previous product image"
            >
              <ChevronLeft className="size-5" />
            </button>
            <button
              type="button"
              onClick={() => { setZoomed(false); showNextImage() }}
              className="absolute right-3 top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full border border-zinc-200 bg-white/90 text-zinc-800 shadow-sm backdrop-blur transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
              aria-label="View next product image"
            >
              <ChevronRight className="size-5" />
            </button>
          </>
        )}
        <StockBadge stock={getStorefrontAvailableStock(product)} />
      </div>

      <div className="rd-gallery-bar">
      {images.length > 0 && (
        <div className="rd-thumbnails flex max-w-full gap-3 overflow-x-auto overscroll-x-contain pb-2 touch-pan-x [-webkit-overflow-scrolling:touch] sm:flex-wrap">
          {images.map((image, index) => (
            <button
              key={image}
              type="button"
              onClick={() => { setZoomed(false); setSelectedIndex(index) }}
              className={cn(
                "rd-thumbnail relative shrink-0 overflow-hidden border bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2",
                selectedIndex === index
                  ? "border-amber-500 ring-2 ring-amber-500/20"
                  : "border-zinc-200 hover:border-zinc-400"
              )}
              aria-label={`View image ${index + 1} of ${images.length}`}
              aria-current={selectedIndex === index ? "true" : undefined}
              aria-pressed={selectedIndex === index}
            >
              {brokenImages.includes(image) ? (
                <ImageOff className="absolute left-1/2 top-1/2 size-6 -translate-x-1/2 -translate-y-1/2 text-zinc-400" />
              ) : (
                <Image
                  src={image}
                  alt=""
                  fill
                  unoptimized
                  sizes="96px"
                  className="object-cover"
                  onError={() => markBroken(image)}
                />
              )}
            </button>
          ))}
        </div>
      )}
      <span className="rd-zoom-hint"><ZoomIn size={16} aria-hidden="true" />{zoomed ? "Tap the image to zoom out" : "Tap the image to zoom in"}</span>
      </div>
    </div>
  )
}

function ImageFallback() {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-zinc-400">
      <ImageOff className="size-12" />
      <span className="text-sm font-medium">Image unavailable</span>
    </div>
  )
}

function StockBadge({ stock }: { stock: number }) {
  const inStock = stock > 0
  return (
    <span
      className={cn(
        "absolute right-4 top-4 rounded-full px-3 py-1 text-xs font-medium text-white",
        inStock ? "bg-emerald-500" : "bg-red-500"
      )}
    >
      {getStockAvailabilityLabel(stock)}
    </span>
  )
}
