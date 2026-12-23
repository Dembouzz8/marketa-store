"use client"

import { motion } from "framer-motion"
import Link from "next/link"
import { MapPin, Plus } from "lucide-react"
import { useLayoutEffect, useMemo, useRef } from "react"

import { ProductImage } from "@/components/product-image"
import { Button } from "@/components/ui/button"
import { toast } from "@/components/ui/use-toast"
import { buildOrdinaryCartItem } from "@/lib/cart-model"
import { cataloguePriceLabel, parseCataloguePrice } from "@/lib/public-pricing"
import {
  getStockAvailabilityLabel,
  getStorefrontAvailableStock,
} from "@/lib/storefront-availability"
import { useCartStore } from "@/lib/store"
import { cn, getProductImage } from "@/lib/utils"
import type { StorefrontProduct } from "@/types"

interface ProductCardProps {
  product: StorefrontProduct
  index: number
  vendorName?: string
  vendorLocation?: string
}

function getStockBadge(availableStock: number) {
  return {
    label: getStockAvailabilityLabel(availableStock),
    className: availableStock > 0
      ? "bg-emerald-500 text-white"
      : "bg-red-500 text-white",
  }
}

export function ProductCard({ product, index, vendorName, vendorLocation }: ProductCardProps) {
  const availableStock = getStorefrontAvailableStock(product)
  const stockBadge = getStockBadge(availableStock)
  const isOutOfStock = availableStock <= 0

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05, duration: 0.4 }}
      whileHover={{
        scale: 1.01,
        boxShadow:
          "0 10px 15px -3px rgb(0 0 0 / 0.1), 0 4px 6px -4px rgb(0 0 0 / 0.1)",
      }}
      className="muse-product-card flex h-full min-w-0 flex-col overflow-hidden rounded-[20px] border border-[#eaedea] bg-white p-2.5 transition-shadow"
    >
      <Link
        href={`/products/${product.id}`}
        className="block focus-visible:outline-none"
      >
        <div className="muse-product-photo relative aspect-[1/.94] overflow-hidden rounded-[14px] bg-[#f6f7f4]">
          <ProductImage
            src={getProductImage(product.images)}
            alt={product.name}
            fill
            sizes="(min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw"
            className="object-cover transition-transform duration-500 group-hover:scale-105"
          />
          {product.category && (
            <span className="absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-1 text-xs font-semibold text-[#033e19]">
              {product.category}
            </span>
          )}
          <span
            className={cn(
              "absolute right-3 top-3 z-10 rounded-full px-2.5 py-1 text-xs",
              stockBadge.className
            )}
          >
            {stockBadge.label}
          </span>
          {isOutOfStock && (
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-zinc-900/50" />
          )}
        </div>
        <div className="px-1 pt-3">
          {vendorName && <p className="flex min-w-0 items-center gap-1 text-xs font-semibold text-[#1c231e]">
            <span className="truncate">{vendorName}</span>
            {vendorLocation && <span className="ml-auto flex shrink-0 items-center gap-0.5 font-normal text-[#5f6a63]"><MapPin size={12} />{vendorLocation}</span>}
          </p>}
          <h3 className="mt-2 line-clamp-2 min-h-[2.5em] text-base font-semibold leading-tight text-[#1c231e]">
            {product.name}
          </h3>
          <p className="mt-1 line-clamp-2 min-h-[2.5em] text-xs leading-5 text-[#5f6a63]">
            {product.description ?? "Product description not provided"}
          </p>
        </div>
      </Link>
      <div className="mt-auto flex items-center justify-between gap-2 px-1 pt-3 pb-1 max-[460px]:flex-wrap">
        <p className="min-w-0 font-[family-name:var(--font-muse-display)] text-lg font-extrabold leading-tight text-[#1c231e]">{cataloguePriceLabel(product)}</p>
        {product.variant_mode === "none" ? (
          <OrdinaryProductCardAction product={product} />
        ) : (
          <Link
            href={`/products/${product.id}`}
            className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-full bg-[#e9f3ec] px-3 text-xs font-semibold text-[#033e19] transition-colors hover:bg-[#0e6b3a] hover:text-white max-[460px]:w-full"
          >
            Select Options
          </Link>
        )}
      </div>
    </motion.div>
  )
}

function OrdinaryProductCardAction({
  product,
}: {
  product: StorefrontProduct
}) {
  const addItem = useCartStore((state) => state.addItem)
  const resolveConflictingAddition = useCartStore((state) => state.resolveConflictingAddition)
  const isOutOfStock = product.stock <= 0
  const hasValidPrice = parseCataloguePrice(product).kind === "fixed"
  const isDisabled = isOutOfStock || !hasValidPrice
  const actionSnapshot = useMemo(() => ({ product }), [product])
  const currentAction = useRef<object | null>(null)
  useLayoutEffect(() => {
    currentAction.current = actionSnapshot
    return () => {
      if (currentAction.current === actionSnapshot) currentAction.current = null
    }
  }, [actionSnapshot])

  const handleAddToCart = async () => {
    if (currentAction.current !== actionSnapshot || product.stock <= 0
      || parseCataloguePrice(product).kind !== "fixed") return

    const item = buildOrdinaryCartItem({ product, quantity: 1 })
    const initial = item ? await addItem(item) : "invalid"
    const result = initial === "verification-required" && item
      ? await resolveConflictingAddition(item, undefined, () =>
        currentAction.current === actionSnapshot && product.stock > 0
        && parseCataloguePrice(product).kind === "fixed") : initial
    if (currentAction.current !== actionSnapshot) return
    if (result !== "applied") {
      toast({
        title: "Cart not updated",
        description:
          result === "invalid"
            ? "This product cannot be added to the cart."
            : result === "verification-required"
              ? "We couldn't verify the current price. Please try again."
            : "Your saved cart is not ready for safe changes yet.",
        variant: "destructive",
      })
    }
  }

  return (
    <Button
      type="button"
      onClick={(event) => {
        event.preventDefault()
        event.stopPropagation()
        handleAddToCart()
      }}
      disabled={isDisabled}
      className={cn(
        "h-[42px] min-w-[42px] shrink-0 gap-[7px] rounded-full border-[1.5px] border-transparent bg-[#e9f3ec] px-[17px] text-sm font-semibold text-[#033e19] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#0e6b3a] hover:text-white active:scale-95 max-[460px]:w-[42px] max-[460px]:px-0",
        isDisabled
          ? "cursor-not-allowed bg-zinc-200 text-zinc-400"
          : ""
      )}
      aria-label={`Add ${product.name} to basket`}
    >
      <Plus size={15} aria-hidden="true" /><span className="hidden min-[461px]:inline">Add</span>
    </Button>
  )
}
