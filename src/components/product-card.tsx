"use client"

import { motion } from "framer-motion"
import Link from "next/link"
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
}

function getStockBadge(availableStock: number) {
  return {
    label: getStockAvailabilityLabel(availableStock),
    className: availableStock > 0
      ? "bg-emerald-500 text-white"
      : "bg-red-500 text-white",
  }
}

export function ProductCard({ product, index, vendorName }: ProductCardProps) {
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
      className="overflow-hidden rounded-xl border border-zinc-100 bg-white shadow-sm transition-shadow"
    >
      <Link
        href={`/products/${product.id}`}
        className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-500"
      >
        <div className="relative aspect-square overflow-hidden">
          <ProductImage
            src={getProductImage(product.images)}
            alt={product.name}
            fill
            sizes="(min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw"
            className="object-cover"
          />
          {product.category && (
            <span className="absolute left-3 top-3 rounded-full bg-zinc-800/80 px-2.5 py-1 text-xs text-white">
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
        <div className="px-4 pt-4">
          <h3 className="line-clamp-1 text-base font-semibold text-zinc-900">
            {product.name}
          </h3>
          {vendorName && (
            <p className="mt-1 line-clamp-1 text-xs font-medium text-zinc-600">
              Sold by {vendorName}
            </p>
          )}
          <p className="mt-0.5 line-clamp-1 text-xs text-zinc-500">
            {product.description ?? "Product description not provided"}
          </p>
          <p className="mt-2 text-lg font-bold text-amber-600">
            {cataloguePriceLabel(product)}
          </p>
        </div>
      </Link>
      <div className="p-4 pt-0">
        {product.variant_mode === "none" ? (
          <OrdinaryProductCardAction product={product} />
        ) : (
          <Link
            href={`/products/${product.id}`}
            className="mt-3 inline-flex min-h-10 w-full items-center justify-center rounded-lg bg-zinc-900 px-4 text-sm font-medium text-white transition-colors hover:bg-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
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
        "mt-3 w-full rounded-lg",
        isDisabled
          ? "cursor-not-allowed bg-zinc-200 text-zinc-400"
          : "bg-zinc-900 text-white hover:bg-zinc-700"
      )}
    >
      Add to Cart
    </Button>
  )
}
