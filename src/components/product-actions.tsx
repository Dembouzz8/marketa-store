"use client"

import { Minus, Plus, ShoppingBasket } from "lucide-react"
import { useLayoutEffect, useMemo, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { ProductVariantSelector } from "@/components/product-variant-selector"
import { ProductPayNote, ProductStickyAction, ProductSubtotal } from "@/components/product-purchase-presentation"
import { toast } from "@/components/ui/use-toast"
import { buildOrdinaryCartItem } from "@/lib/cart-model"
import { cataloguePriceLabel, parseCataloguePrice } from "@/lib/public-pricing"
import { useCartStore } from "@/lib/store"
import type {
  PricedPublicProductVariantProjection,
  StorefrontProduct,
} from "@/types"

export function ProductActions({
  product,
  variantProjection,
  variantCartEnabled,
  variantCheckoutEnabled,
  children,
}: {
  product: StorefrontProduct
  variantProjection: PricedPublicProductVariantProjection | null
  variantCartEnabled: boolean
  variantCheckoutEnabled: boolean
  children: React.ReactNode
}) {
  return (
    <div className="rd-product-actions mt-4 space-y-6">
      {product.variant_mode !== "none" ? (
        <ProductVariantSelector
          key={product.id}
          product={product}
          projection={variantProjection}
          cartEnabled={variantCartEnabled}
          checkoutEnabled={variantCheckoutEnabled}
        >
          {children}
        </ProductVariantSelector>
      ) : (
        <OrdinaryProductActions key={product.id} product={product}>
          {children}
        </OrdinaryProductActions>
      )}
    </div>
  )
}

function OrdinaryProductActions({
  product,
  children,
}: {
  product: StorefrontProduct
  children: React.ReactNode
}) {
  const addItem = useCartStore((state) => state.addItem)
  const resolveConflictingAddition = useCartStore((state) => state.resolveConflictingAddition)
  const isOutOfStock = product.stock <= 0
  const hasValidPrice = parseCataloguePrice(product).kind === "fixed"
  const isDisabled = isOutOfStock || !hasValidPrice
  const publicPrice = parseCataloguePrice(product)
  const maximumQuantity = Math.min(product.stock, 99)
  const [quantityState, setQuantityState] = useState(() => ({ quantity: 1,
    stockLimit: maximumQuantity }))
  const quantity = quantityState.stockLimit === maximumQuantity
    ? quantityState.quantity
    : Math.min(quantityState.quantity, Math.max(1, maximumQuantity))
  if (quantityState.stockLimit !== maximumQuantity) {
    setQuantityState({ quantity, stockLimit: maximumQuantity })
  }
  const selectedQuantity = Math.min(quantity, Math.max(1, maximumQuantity))
  const currentAction = useRef<object | null>(null)
  const actionSnapshot = useMemo(
    () => ({ product, hasValidPrice, isOutOfStock, selectedQuantity }),
    [product, hasValidPrice, isOutOfStock, selectedQuantity]
  )
  useLayoutEffect(() => {
    currentAction.current = actionSnapshot
    return () => {
      if (currentAction.current === actionSnapshot) currentAction.current = null
    }
  }, [actionSnapshot])
  const handleAddToCart = async () => {
    if (currentAction.current !== actionSnapshot || product.stock <= 0
      || parseCataloguePrice(product).kind !== "fixed") return

    const item = buildOrdinaryCartItem({ product, quantity: selectedQuantity })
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
    <>
      {children}
      <div className="rd-buy-card">
      <div className="rd-buy-price"><span>Price, as listed by the seller</span><p className="rd-price">
        {cataloguePriceLabel(product)}
      </p></div>
      <div className="rd-buy-controls space-y-5">
        <div className="flex flex-wrap items-center gap-4">
          <span className="text-sm font-medium text-zinc-700">Quantity</span>
          <div className="rd-quantity flex items-center rounded-lg border border-zinc-200">
            <button
              type="button"
              onClick={() => {
                if (currentAction.current !== actionSnapshot) return
                currentAction.current = null
                setQuantityState({ quantity: Math.max(1, selectedQuantity - 1),
                  stockLimit: maximumQuantity })
              }}
              disabled={isOutOfStock || selectedQuantity <= 1}
              className="flex size-11 items-center justify-center text-zinc-600 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:text-zinc-300"
              aria-label="Decrease quantity"
            >
              <Minus className="size-4" />
            </button>
            <span className="w-12 text-center text-sm font-semibold" aria-live="polite">
              {selectedQuantity}
            </span>
            <button
              type="button"
              onClick={() => {
                if (currentAction.current !== actionSnapshot) return
                currentAction.current = null
                setQuantityState({ quantity: Math.min(maximumQuantity, selectedQuantity + 1),
                  stockLimit: maximumQuantity })
              }}
              disabled={isOutOfStock || selectedQuantity >= maximumQuantity}
              className="flex size-11 items-center justify-center text-zinc-600 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:text-zinc-300"
              aria-label="Increase quantity"
            >
              <Plus className="size-4" />
            </button>
          </div>
        </div>

        <Button
          type="button"
          onClick={handleAddToCart}
          disabled={isDisabled}
          className="rd-add h-auto w-full rounded-xl py-4 text-lg font-semibold disabled:cursor-not-allowed disabled:bg-zinc-200 disabled:text-zinc-400"
        >
          <ShoppingBasket size={18} aria-hidden="true" />{isOutOfStock ? "Out of stock" : "Add to basket"}
        </Button>
      </div>
      <ProductSubtotal unitKobo={publicPrice.kind === "fixed" && !isOutOfStock ? publicPrice.minKobo : null} quantity={selectedQuantity} pendingLabel={isOutOfStock ? "Out of stock" : "Price unavailable"} />
      <ProductPayNote />
      </div>
      <ProductStickyAction price={cataloguePriceLabel(product)} disabled={isDisabled} onAdd={handleAddToCart} />
    </>
  )
}
