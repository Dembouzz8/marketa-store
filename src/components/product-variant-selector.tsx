"use client"

import { Minus, Plus, ShoppingBasket } from "lucide-react"
import { useLayoutEffect, useMemo, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { ProductPayNote, ProductStickyAction, ProductSubtotal } from "@/components/product-purchase-presentation"
import { buildVariantCartItem } from "@/lib/cart-model"
import {
  formatPublicKobo,
  getPricedSelectionPrice,
  isPricedDetailSnapshotConsistent,
} from "@/lib/public-pricing"
import {
  getSelectableVariantValueIds,
  getVariantValueAvailability,
  reconcileVariantSelection,
  retainReachableVariantSelection,
  resolveSelectedVariant,
  sortVariantValues,
  type VariantSelectionState,
} from "@/lib/product-variant-selection"
import { useCartStore } from "@/lib/store"
import { cn } from "@/lib/utils"
import type { PricedPublicProductVariantProjection, StorefrontProduct } from "@/types"

export function ProductVariantSelector({
  projection,
  product,
  cartEnabled,
  checkoutEnabled,
  children,
}: {
  projection: PricedPublicProductVariantProjection | null
  product: StorefrontProduct
  cartEnabled: boolean
  checkoutEnabled: boolean
  children: React.ReactNode
}) {
  const validProjection = projection && isPricedDetailSnapshotConsistent(product, projection)
    ? projection : null
  const [selectionSnapshot, setSelectionSnapshot] = useState<{
    productId: string
    variantMode: StorefrontProduct["variant_mode"]
    projection: PricedPublicProductVariantProjection | null
    selections: VariantSelectionState
  }>(() => ({ productId: product.id, variantMode: product.variant_mode,
    projection: validProjection, selections: {} }))
  const [quantity, setQuantity] = useState(1)
  const [cartNotice, setCartNotice] = useState<string | null>(null)
  const addItem = useCartStore((state) => state.addItem)
  const resolveConflictingAddition = useCartStore((state) => state.resolveConflictingAddition)
  const currentAction = useRef<object | null>(null)
  const selections = useMemo(
    () => {
      if (!validProjection || selectionSnapshot.productId !== product.id
        || selectionSnapshot.variantMode !== product.variant_mode) return {}
      const retained = retainReachableVariantSelection(
        validProjection, selectionSnapshot.selections
      )
      const oldExact = selectionSnapshot.projection
        ? resolveSelectedVariant(selectionSnapshot.projection, selectionSnapshot.selections)
        : null
      const newExact = resolveSelectedVariant(validProjection, retained)
      // An old complete choice must never silently acquire a replacement UUID.
      return (oldExact && oldExact.variant_id !== newExact?.variant_id)
        || (newExact && oldExact?.variant_id !== newExact.variant_id)
        ? {} : retained
    },
    [validProjection, selectionSnapshot, product.id, product.variant_mode]
  )
  const selectedVariant = useMemo(
    () => (validProjection ? resolveSelectedVariant(validProjection, selections) : null),
    [validProjection, selections]
  )
  const price = validProjection ? getPricedSelectionPrice(validProjection, selections)
    : { kind: "invalid" as const }
  const priceLabel = price.kind === "out-of-stock" ? "Out of stock"
    : price.kind === "invalid" ? "Price unavailable"
      : `${price.kind === "ranged" ? "From " : ""}${formatPublicKobo(price.minKobo)}`
  const selectedQuantity = Math.min(quantity, selectedVariant?.stock ?? 1, 99)
  if (selectionSnapshot.productId !== product.id
    || selectionSnapshot.variantMode !== product.variant_mode
    || selectionSnapshot.projection !== validProjection
    || Object.keys(selectionSnapshot.selections).length !== Object.keys(selections).length
    || !Object.entries(selections).every(([axisId, valueId]) =>
      selectionSnapshot.selections[axisId] === valueId)) {
    const oldExact = selectionSnapshot.projection
      ? resolveSelectedVariant(selectionSnapshot.projection, selectionSnapshot.selections)
      : null
    if (oldExact?.variant_id !== selectedVariant?.variant_id) setQuantity(1)
    else setQuantity((current) => Math.min(current, selectedVariant?.stock ?? 1, 99))
    setCartNotice(null)
    setSelectionSnapshot({ productId: product.id, variantMode: product.variant_mode,
      projection: validProjection, selections })
  }
  const canUseCurrentCart = cartEnabled && !!selectedVariant && !!validProjection
    && price.kind === "fixed"
    && !!buildVariantCartItem({ product, projection: validProjection,
      variantId: selectedVariant.variant_id, quantity: selectedQuantity })
  const priceMinKobo = "minKobo" in price ? price.minKobo : null
  const priceMaxKobo = "maxKobo" in price ? price.maxKobo : null
  const actionSnapshot = useMemo(
    () => ({ product, validProjection, selectedVariant, selections,
      priceKind: price.kind, priceMinKobo, priceMaxKobo,
      selectedQuantity, cartEnabled, checkoutEnabled }),
    [product, validProjection, selectedVariant, selections, price.kind,
      priceMinKobo, priceMaxKobo,
      selectedQuantity, cartEnabled, checkoutEnabled]
  )
  useLayoutEffect(() => {
    currentAction.current = actionSnapshot
    return () => {
      if (currentAction.current === actionSnapshot) currentAction.current = null
    }
  }, [actionSnapshot])

  const handleAddToCart = async () => {
    if (currentAction.current !== actionSnapshot || !cartEnabled || !validProjection
      || !selectedVariant || selectedVariant.stock <= 0
      || getPricedSelectionPrice(validProjection, selections).kind !== "fixed"
      || resolveSelectedVariant(validProjection, selections)?.variant_id !== selectedVariant.variant_id
      || !isPricedDetailSnapshotConsistent(product, validProjection)) return
    const item = buildVariantCartItem({
      product,
      projection: validProjection,
      variantId: selectedVariant.variant_id,
      quantity: selectedQuantity,
    })
    const initial = item ? await addItem(item) : "invalid"
    const result = initial === "verification-required" && item
      ? await resolveConflictingAddition(item, undefined, () =>
        currentAction.current === actionSnapshot && cartEnabled && !!validProjection
        && !!selectedVariant && selectedVariant.stock > 0
        && getPricedSelectionPrice(validProjection, selections).kind === "fixed"
        && resolveSelectedVariant(validProjection, selections)?.variant_id === selectedVariant.variant_id
        && isPricedDetailSnapshotConsistent(product, validProjection)) : initial
    if (currentAction.current !== actionSnapshot) return
    setCartNotice(
      result === "applied"
        ? checkoutEnabled
          ? "Added to cart."
          : "Added to cart. Variant checkout is currently unavailable."
        : result === "invalid"
          ? "This combination is unavailable or your cart already has the available stock."
          : result === "verification-required"
            ? "We couldn't verify the current price. Please try again."
          : "Your saved cart is not ready for safe changes yet."
    )
  }

  if (!validProjection) {
    return (
      <>
      {children}
      <p className="rd-price" aria-live="polite" aria-atomic="true">
        Price unavailable
      </p>
      <section className="space-y-4" aria-labelledby="product-options-heading">
        <h2 id="product-options-heading" className="font-semibold text-zinc-900">
          Product options
        </h2>
        <p
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900"
        >
          Options are temporarily unavailable. Refresh the product page before
          trying again.
        </p>
        <DisabledVariantPurchase />
      </section>
      </>
    )
  }

  return (
    <>
    {children}
    <section className="rd-variant-options space-y-5" aria-label="Product options">
      {validProjection.axes.map((axis) => {
        const selectable = getSelectableVariantValueIds(
          validProjection,
          selections,
          axis.id
        )

        return (
          <fieldset key={axis.id} className="space-y-3">
            <legend className="text-sm font-semibold text-zinc-800">
              {axis.label}
            </legend>
            <div className="flex flex-wrap gap-2">
              {sortVariantValues(axis).map((value) => {
                const isSelected = selections[axis.id] === value.id
                const isAvailable = selectable.has(value.id)
                const availability = getVariantValueAvailability(
                  validProjection,
                  selections,
                  axis.id,
                  value.id
                )

                return (
                  <button
                    key={value.id}
                    type="button"
                    aria-pressed={isSelected}
                    disabled={!isAvailable}
                    onClick={() => {
                      if (currentAction.current !== actionSnapshot) return
                      currentAction.current = null
                      setCartNotice(null)
                      setQuantity(1)
                      setSelectionSnapshot({ productId: product.id,
                        variantMode: product.variant_mode, projection: validProjection,
                        selections: reconcileVariantSelection(
                          validProjection, selections, axis.id, value.id
                        ) })
                    }}
                    className={cn(
                      "rd-option inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2",
                      isSelected
                        ? "border-zinc-900 bg-zinc-900 text-white"
                        : "border-zinc-300 bg-white text-zinc-800 hover:border-zinc-500",
                      !isAvailable &&
                        "cursor-not-allowed border-zinc-200 bg-zinc-100 text-zinc-400 line-through"
                    )}
                  >
                    {value.swatch_hex && (
                      <span
                        aria-hidden="true"
                        className="size-4 shrink-0 rounded-full border border-black/15"
                        style={{ backgroundColor: value.swatch_hex }}
                      />
                    )}
                    {value.label}
                    {!isAvailable && (
                      <span className="text-xs">
                        {availability === "out_of_stock"
                          ? "Out of stock"
                          : "Unavailable combination"}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </fieldset>
        )
      })}

      <div className="rd-buy-card">
      <div className="rd-buy-price"><span>Price, as listed by the seller</span><p className="rd-price" aria-live="polite" aria-atomic="true">{priceLabel}{price.kind === "ranged" && <> to {formatPublicKobo(price.maxKobo)}</>}</p></div>
      {cartEnabled ? (
        <div className="rd-buy-controls space-y-3">
          <div className="flex flex-wrap items-center gap-4">
            <span className="text-sm font-medium text-zinc-700">Quantity</span>
            <div className="rd-quantity flex items-center rounded-lg border border-zinc-200">
              <button
                type="button"
                aria-label="Decrease variant quantity"
                disabled={!selectedVariant || selectedQuantity <= 1}
                onClick={() => {
                  if (currentAction.current !== actionSnapshot) return
                  currentAction.current = null
                  setQuantity((current) => Math.max(1, current - 1))
                }}
                className="flex size-11 items-center justify-center text-zinc-600 disabled:text-zinc-300"
              >
                <Minus className="size-4" />
              </button>
              <span className="w-12 text-center text-sm font-semibold" aria-live="polite">
                {selectedQuantity}
              </span>
              <button
                type="button"
                aria-label="Increase variant quantity"
                disabled={!selectedVariant || selectedQuantity >= Math.min(selectedVariant.stock, 99)}
                onClick={() => {
                  if (currentAction.current !== actionSnapshot) return
                  currentAction.current = null
                  setQuantity((current) => current + 1)
                }}
                className="flex size-11 items-center justify-center text-zinc-600 disabled:text-zinc-300"
              >
                <Plus className="size-4" />
              </button>
            </div>
          </div>
          <Button
            type="button"
            onClick={handleAddToCart}
            disabled={!canUseCurrentCart}
            className="rd-add h-auto w-full rounded-xl py-4 text-lg font-semibold disabled:cursor-not-allowed disabled:bg-zinc-200 disabled:text-zinc-400"
          >
            <ShoppingBasket size={18} aria-hidden="true" />Add to basket
          </Button>
          {!checkoutEnabled && (
            <p className="text-xs leading-5 text-zinc-500">
              Variant checkout is currently unavailable.
            </p>
          )}
          {cartNotice && (
            <p role="status" className="text-sm text-zinc-700">
              {cartNotice}
            </p>
          )}
        </div>
      ) : (
        <DisabledVariantPurchase />
      )}
      <ProductSubtotal unitKobo={selectedVariant && price.kind === "fixed" ? price.minKobo : null} quantity={selectedQuantity} />
      <ProductPayNote />
      </div>
    </section>
    <ProductStickyAction price={priceLabel} disabled={!canUseCurrentCart} onAdd={handleAddToCart} />
    </>
  )
}

function DisabledVariantPurchase() {
  return (
    <div className="space-y-2">
      <Button
        type="button"
        disabled
        className="h-auto w-full rounded-xl bg-zinc-200 py-4 text-base font-semibold text-zinc-500"
      >
        Variant purchasing coming soon
      </Button>
      <p className="text-xs leading-5 text-zinc-500">
        Your selection cannot be added to the cart during this preview phase.
      </p>
    </div>
  )
}
