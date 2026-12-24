"use client"

import { Loader2, Minus, Plus, ShoppingBag, Trash2, X, Store, ArrowRight } from "lucide-react"
import { useEffect, useMemo, useState, useSyncExternalStore } from "react"

import { groupBasketLines } from "@/lib/basket-presentation"
import { useBasketVendors } from "@/components/basket-vendors"
import { CheckoutModal } from "@/components/checkout-modal"
import { ProductImage } from "@/components/product-image"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { createSupabaseBrowserClient } from "@/lib/supabase-browser"
import { prepareCheckoutSeparation } from "@/lib/checkout-separation"
import { formatPublicKobo } from "@/lib/public-pricing"
import {
  calculateCartTotal,
  estimateCartTotal,
  cartPersistenceMessage,
  getCartHydrationSnapshot,
  getCartPersistenceSnapshot,
  getServerCartHydrationSnapshot,
  getServerCartPersistenceSnapshot,
  subscribeToCartHydration,
  subscribeToCartPersistence,
  useCartVisibilityStore,
  useCartStore,
} from "@/lib/store"
import { getProductImage } from "@/lib/utils"

type CustomerProfileReadiness = {
  full_name: string | null
  phone: string | null
}

function isProfileComplete(profile: CustomerProfileReadiness | null) {
  return Boolean(profile?.full_name?.trim() && profile.phone?.trim())
}

export function CartSidebar({
  variantCheckoutEnabled,
  fontClassName = "",
}: {
  variantCheckoutEnabled: boolean
  fontClassName?: string
}) {
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false)
  const [entryAccountId, setEntryAccountId] = useState<string | null>(null)
  const [isCheckingCheckoutAccess, setIsCheckingCheckoutAccess] =
    useState(false)
  const [checkoutGateError, setCheckoutGateError] = useState<string | null>(
    null
  )
  const supabase = useMemo(() => createSupabaseBrowserClient(), [])
  const items = useCartStore((state) => state.items)
  const isCartOpen = useCartVisibilityStore((state) => state.isCartOpen)
  const setCartOpen = useCartVisibilityStore((state) => state.setCartOpen)
  const removeItem = useCartStore((state) => state.removeItem)
  const updateQuantity = useCartStore((state) => state.updateQuantity)
  const refreshPrices = useCartStore((state) => state.refreshPrices)
  const cancelPriceRefresh = useCartStore((state) => state.cancelPriceRefresh)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [cartActionError, setCartActionError] = useState<string | null>(null)
  const totalItems = useCartStore((state) => state.totalItems())
  const vendors = useBasketVendors(items.map(item => item.product.id), isCartOpen, supabase)
  const groups = groupBasketLines(items, item => item.product.id, vendors)
  const cartTotal = calculateCartTotal(items)
  const estimatedTotal = estimateCartTotal(items)
  const hasHydratedCart = useSyncExternalStore(
    subscribeToCartHydration,
    getCartHydrationSnapshot,
    getServerCartHydrationSnapshot
  )
  const persistenceHealth = useSyncExternalStore(
    subscribeToCartPersistence,
    getCartPersistenceSnapshot,
    getServerCartPersistenceSnapshot
  )
  const checkoutStructure = prepareCheckoutSeparation(items, variantCheckoutEnabled)
  const canEnterCheckout = hasHydratedCart && persistenceHealth.status === "healthy" &&
    checkoutStructure.status !== "contained"
  const persistenceNotice = cartPersistenceMessage(
    hasHydratedCart,
    persistenceHealth.status
  )
  const checkoutSafetyNotice = canEnterCheckout ? null : checkoutStructure.status === "contained"
    ? checkoutStructure.reason === "VARIANT_CART" || checkoutStructure.reason === "MIXED_CART"
      ? "Products with selected options cannot be purchased yet. Remove them to continue."
      : "Review the products and quantities in your cart before checkout."
    : cartPersistenceMessage(hasHydratedCart, persistenceHealth.status)

  useEffect(() => {
    if (isCartOpen && hasHydratedCart && items.length > 0) void refreshPrices()
    // Hydration and opening are the only automatic triggers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasHydratedCart, isCartOpen, refreshPrices])

  useEffect(() => () => cancelPriceRefresh(), [cancelPriceRefresh])

  const handleRefresh = async () => {
    if (isRefreshing) return
    setIsRefreshing(true)
    try { await refreshPrices(undefined, true) }
    finally { setIsRefreshing(false) }
  }

  const handleQuantity = async (cartLineId: string, quantity: number) => {
    const result = await updateQuantity(cartLineId, quantity)
    setCartActionError(result === "invalid"
      ? "This quantity exceeds current stock or the cart money limit."
      : result === "applied" ? null : "Your saved cart could not be updated safely.")
  }

  const handleProceedToCheckout = async () => {
    if (isCheckingCheckoutAccess) return

    const currentStructure = prepareCheckoutSeparation(useCartStore.getState().items, variantCheckoutEnabled)
    if (!useCartStore.persist.hasHydrated() || getCartPersistenceSnapshot().status !== "healthy" ||
      currentStructure.status === "contained") {
      setCheckoutGateError("Review your cart before checkout.")
      return
    }

    setIsCheckingCheckoutAccess(true)
    setCheckoutGateError(null)

    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession()

      if (sessionError) {
        setCheckoutGateError(
          "We couldn't verify your account right now. Please try again."
        )
        return
      }

      if (!session?.access_token?.trim()) {
        setCartOpen(false)
        window.location.assign("/account/login?checkout=1")
        return
      }

      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser()

      if (userError) {
        setCheckoutGateError(
          "We couldn't verify your account right now. Please try again."
        )
        return
      }

      if (!user || session.user.id !== user.id) {
        setCheckoutGateError(
          "We couldn't verify your account right now. Please try again."
        )
        return
      }

      const { data: profile, error: profileError } = await supabase
        .from("customer_profiles")
        .select("full_name, phone")
        .eq("user_id", user.id)
        .maybeSingle()

      if (profileError) {
        setCheckoutGateError(
          "We couldn't verify your profile right now. Please try again."
        )
        return
      }

      if (!isProfileComplete(profile as CustomerProfileReadiness | null)) {
        setCartOpen(false)
        window.location.assign("/account/profile?setup=1")
        return
      }

      const finalStructure = prepareCheckoutSeparation(useCartStore.getState().items, variantCheckoutEnabled)
      if (!useCartStore.persist.hasHydrated() || getCartPersistenceSnapshot().status !== "healthy" ||
        finalStructure.status === "contained") {
        setCheckoutGateError("Review your cart before checkout.")
        return
      }

      setEntryAccountId(user.id)
      setCartOpen(false)
      setIsCheckoutOpen(true)
    } catch {
      setCheckoutGateError(
        "We couldn't verify your account right now. Please try again."
      )
    } finally {
      setIsCheckingCheckoutAccess(false)
    }
  }

  return (
    <>
      <Sheet open={isCartOpen} onOpenChange={setCartOpen}>
        <SheetContent
          side="right"
          showCloseButton={false}
          overlayClassName="rd4-overlay"
          className={`rd4 rd4-basket ${fontClassName}`}
        >
          <SheetHeader className="d-head">
            <div className="d-heading">
              <ShoppingBag className="size-5 text-amber-500" />
              <SheetTitle className="text-lg font-semibold text-zinc-900">
                Your basket
              </SheetTitle>
              <span className="d-count" aria-label="Items in basket">
                {totalItems}
              </span>
              <SheetDescription className="d-subtitle">
                {items.length === 0 ? "Nothing in it yet" : `${totalItems} ${totalItems === 1 ? "item" : "items"}${groups.every(group => group.vendor) ? ` · ${groups.length} ${groups.length === 1 ? "vendor" : "vendors"}` : ""} · one payment`}
              </SheetDescription>
            </div>
            <button
              type="button"
              onClick={() => setCartOpen(false)}
              className="rd4-icon-button"
              aria-label="Close basket"
            >
              <X className="size-5" />
            </button>
          </SheetHeader>

          {persistenceNotice && (
            <div
              role="status"
              className="mx-4 mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm leading-5 text-amber-900"
            >
              {persistenceNotice}
            </div>
          )}
          {items.length > 0 && (
            <div className="mx-4 mt-3 flex items-center justify-between text-xs text-zinc-500">
              <span>Prices are checked when you open the cart.</span>
              <button type="button" onClick={handleRefresh} disabled={isRefreshing}
                className="font-medium text-amber-700 hover:text-amber-800 disabled:opacity-50">
                {isRefreshing ? "Checking..." : "Refresh prices"}
              </button>
            </div>
          )}

          {items.length === 0 ? (
            <div className="d-empty">
              <ShoppingBag className="size-20 text-zinc-200" />
              <h3 className="mt-6 text-lg font-semibold text-zinc-900">
                Your basket is empty
              </h3>
              <p className="mt-2 text-sm text-zinc-500">
                Add from as many vendors as you like. You will still pay once.
              </p>
              <Button
                type="button"
                onClick={() => { setCartOpen(false); window.location.assign("/products") }}
                className="mt-6 rounded-lg bg-zinc-900 px-5 text-white hover:bg-zinc-700"
              >
                Browse the market
              </Button>
              <Button type="button" variant="outline" onClick={() => { setEntryAccountId(null); setCartOpen(false); setIsCheckoutOpen(true) }}
                className="mt-3 rounded-lg">Recover an existing checkout</Button>
            </div>
          ) : (
            <>
              <div className="d-body">
                <div className="space-y-4 py-4 pb-6">
                  {groups.map(group => {
                    const subtotal = calculateCartTotal(group.lines)
                    const estimate = estimateCartTotal(group.lines)
                    return <section className="vendor-group" key={group.key}>
                      <h3><Store size={15} aria-hidden="true" />{group.vendor?.name ?? "Seller details unavailable"}</h3>
                      {group.lines.map((item) => (
                    <div key={item.cartLineId} className="basket-line">
                      <div className="flex gap-3">
                        <ProductImage
                          src={getProductImage(item.product.images)}
                          alt={item.product.name}
                          width={62}
                          height={62}
                          className="basket-photo"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="line-clamp-1 font-medium text-zinc-900">
                                {item.product.name}
                              </p>
                              <p className="text-sm text-amber-600">
                                {item.unit_amount_kobo === null ? "Price unavailable"
                                  : formatPublicKobo(item.unit_amount_kobo)}
                                {item.price_status !== "current" && item.unit_amount_kobo !== null
                                  ? " · Last known estimate" : ""}
                              </p>
                              {item.unit_amount_kobo !== null && (
                                <p className="basket-line-total">
                                  <span className="sr-only">Line subtotal</span> {formatPublicKobo(item.unit_amount_kobo * item.quantity)}
                                </p>
                              )}
                              {item.price_change_from_kobo !== undefined && (
                                <p role="status" className="mt-1 text-xs text-amber-700">
                                  Price updated from {formatPublicKobo(item.price_change_from_kobo)}.
                                </p>
                              )}
                              {item.availability === "retry" && (
                                <p className="mt-1 text-xs text-amber-700">Price check failed. Try refreshing.</p>
                              )}
                              {item.availability === "unavailable" && (
                                <p className="mt-1 text-xs text-red-600">This exact item is unavailable.</p>
                              )}
                              {item.availability === "sold_out" && (
                                <p className="mt-1 text-xs text-red-600">This exact item is sold out.</p>
                              )}
                              {item.availability === "low_stock" && (
                                <p className="mt-1 text-xs text-amber-700">Stock changed. Reduce quantity to continue.</p>
                              )}
                              {item.kind === "variant" && (
                                <p className="mt-1 text-xs leading-5 text-zinc-500">
                                  {item.variant.selected_options
                                    .map(
                                      (option) =>
                                        `${option.axis_label}: ${option.value_label}`
                                    )
                                    .join(" · ")}
                                </p>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => { void removeItem(item.cartLineId) }}
                              className="text-red-400 transition-colors hover:text-red-600"
                              aria-label={`Remove ${item.product.name}`}
                            >
                              <Trash2 className="size-4" />
                            </button>
                          </div>
                          <div className="basket-quantity">
                            <button
                              type="button"
                              onClick={() =>
                                handleQuantity(
                                  item.cartLineId,
                                  item.quantity - 1
                                )
                              }
                              className="flex size-7 items-center justify-center rounded bg-zinc-100 text-sm font-medium text-zinc-700 disabled:cursor-not-allowed disabled:text-zinc-300"
                              aria-label={`Decrease quantity for ${item.product.name}`}
                            >
                              <Minus className="size-3.5" />
                            </button>
                            <span className="w-8 text-center text-sm font-semibold">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleQuantity(
                                  item.cartLineId,
                                  item.quantity + 1
                                )
                              }
                              className="flex size-7 items-center justify-center rounded bg-zinc-100 text-sm font-medium text-zinc-700 disabled:cursor-not-allowed disabled:text-zinc-300"
                              aria-label={`Increase quantity for ${item.product.name}`}
                              disabled={
                                item.quantity >= 99 ||
                                item.quantity >=
                                  (item.kind === "ordinary"
                                    ? item.stock_snapshot
                                    : item.variant.stock_snapshot)
                              }
                            >
                              <Plus className="size-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                      <Separator className="mt-4" />
                    </div>
                  ))}
                      <p className="vendor-subtotal"><span>Seller subtotal</span><b>{subtotal.valid ? formatPublicKobo(Number(subtotal.totalKobo)) : estimate.complete ? `${formatPublicKobo(Number(estimate.totalKobo))} estimated` : "Unavailable"}</b></p>
                    </section>
                  })}
                </div>
              </div>

              <div className="d-foot space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-zinc-500">Subtotal</span>
                  <span className="text-lg font-bold text-zinc-900">
                    {cartTotal.valid ? formatPublicKobo(Number(cartTotal.totalKobo))
                      : estimatedTotal.complete
                        ? `${formatPublicKobo(Number(estimatedTotal.totalKobo))} ${cartTotal.reason === "OVER_LIMIT" ? "over limit" : "estimated"}`
                        : "Unavailable"}
                  </span>
                </div>
                {!cartTotal.valid && cartTotal.reason === "OVER_LIMIT" && (
                  <p role="status" className="text-xs text-red-600">
                    The current cart exceeds the money limit. Reduce quantity or remove an item.
                  </p>
                )}
                {cartActionError && <p role="alert" className="text-xs text-red-600">{cartActionError}</p>}
                <p className="text-xs text-zinc-500">
                    Delivery address is collected at checkout
                </p>
                {checkoutGateError && (
                  <p
                    role="alert"
                    aria-live="assertive"
                    className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm leading-5 text-red-700"
                  >
                    {checkoutGateError}
                  </p>
                )}
                {!checkoutGateError &&
                  items.length > 0 &&
                  checkoutSafetyNotice && (
                    <p
                      role="status"
                      className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm leading-5 text-amber-900"
                    >
                      {checkoutSafetyNotice}
                    </p>
                  )}
                <Separator />
                <Button
                  type="button"
                  onClick={handleProceedToCheckout}
                  disabled={
                    isCheckingCheckoutAccess || !canEnterCheckout
                  }
                  className="h-auto w-full rounded-lg bg-amber-500 py-3 font-semibold text-zinc-900 hover:bg-amber-400"
                >
                  {isCheckingCheckoutAccess ? (
                    <>
                      <Loader2
                        className="mr-2 size-4 animate-spin"
                        aria-hidden="true"
                      />
                      Checking account...
                    </>
                  ) : (
                    <>Proceed to checkout <ArrowRight size={18} aria-hidden="true" /></>
                  )}
                </Button>
                <Button type="button" variant="outline" onClick={() => { setEntryAccountId(null); setCartOpen(false); setIsCheckoutOpen(true) }}
                  className="w-full rounded-lg">Recover an existing checkout</Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setCartOpen(false)}
                  className="w-full rounded-lg text-zinc-600 hover:text-zinc-900"
                >
                  Continue Shopping
                </Button>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <CheckoutModal
        onBackToBasket={() => setCartOpen(true)}
        fontClassName={fontClassName}
        open={isCheckoutOpen}
        onOpenChange={setIsCheckoutOpen}
        variantCheckoutEnabled={variantCheckoutEnabled}
        entryAccountId={entryAccountId}
      />
    </>
  )
}
