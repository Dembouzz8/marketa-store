"use client"

import { Check, Loader2, MapPin, X, ShieldCheck, Store } from "lucide-react"
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"

import { useBasketVendors } from "@/components/basket-vendors"
import { CheckoutAccountDetails } from "@/components/checkout-account-details"
import { ProductImage } from "@/components/product-image"
import { groupBasketLines } from "@/lib/basket-presentation"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { formatPublicKobo } from "@/lib/public-pricing"
import { createCartFingerprint, getPaymentStatus } from "@/lib/payment-recovery"
import { withCartWriteLock } from "@/lib/cart-storage"
import { withReviewedCheckoutLock } from "@/lib/reviewed-checkout-coordination"
import { createReviewedCheckoutSnapshot, reviewedSnapshotMatches,
  type ReviewedCheckoutSnapshot } from "@/lib/reviewed-checkout"
import { allowedPaystackAuthorizationUrl, preparedMatchesSnapshot,
  recoverReviewedAttempt, submitPreparedReviewedAttempt } from "@/lib/reviewed-checkout-flow"
import { prepareReviewedAttempt, readLegacyRecovery,
  readLegacyOrderReference, readReviewedRecoveryForAccount, retirePreparedReviewedAttempt,
  retireRejectedReviewedAttempt, type LegacyRecoveryRead,
  type ReviewedRecoveryRead, type ReviewedRecoveryRecord } from "@/lib/reviewed-recovery"
import { NIGERIAN_STATES } from "@/lib/nigerian-states"
import { createSupabaseBrowserClient } from "@/lib/supabase-browser"
import {
  getReviewedVerificationRevision,
  getServerReviewedVerificationRevision,
  getCartHydrationSnapshot,
  getCartPersistenceSnapshot,
  getServerCartHydrationSnapshot,
  getServerCartPersistenceSnapshot,
  subscribeToCartHydration,
  subscribeToCartPersistence,
  subscribeToReviewedVerification,
  useCartStore,
} from "@/lib/store"
import { cn, getProductImage } from "@/lib/utils"
import type { CheckoutFormData, ReviewedCheckoutPayload } from "@/types"

interface CheckoutModalProps {
  fontClassName?: string
  onBackToBasket?: () => void
  open: boolean
  onOpenChange: (open: boolean) => void
  variantCheckoutEnabled: boolean
  entryAccountId: string | null
}

type CheckoutStep = 1 | 2 | 3

type SavedAddress = {
  id: string
  label: string
  address: string
  city: string
  state: string
  is_default: boolean
}

function normalizeWhitespace(value: string) {
  return value.trim().replace(/\s+/g, " ")
}

function normalizeShippingAddress(formData: CheckoutFormData) {
  return {
    address: normalizeWhitespace(formData.shipping_address.address),
    city: normalizeWhitespace(formData.shipping_address.city),
    state: formData.shipping_address.state.trim(),
  }
}

function isShippingDraftBlank(
  shippingAddress: CheckoutFormData["shipping_address"]
) {
  return (
    !shippingAddress.address.trim() &&
    !shippingAddress.city.trim() &&
    !shippingAddress.state.trim()
  )
}

function savedAddressSnapshot(savedAddress: SavedAddress) {
  return {
    address: savedAddress.address,
    city: savedAddress.city,
    state: savedAddress.state,
  }
}

function isValidShippingAddress(formData: CheckoutFormData) {
  const address = normalizeShippingAddress(formData)
  return (
    address.address.length >= 5 &&
    address.address.length <= 300 &&
    address.city.length >= 2 &&
    address.city.length <= 100 &&
    (NIGERIAN_STATES as readonly string[]).includes(address.state)
  )
}

const initialFormData: CheckoutFormData = {
  shipping_address: {
    address: "",
    city: "",
    state: "",
  },
}

const reviewedPaymentGate = (() => {
  let owner: symbol | null = null
  return {
    acquire(token: symbol) { if (owner) return false; owner = token; return true },
    release(token: symbol) { if (owner === token) owner = null },
    isActive() { return owner !== null },
  }
})()

const CHECKOUT_CONTENDED = "Checkout is being processed in another tab. Return to that tab or try again after it finishes."
const CHECKOUT_UNAVAILABLE = "This browser cannot safely coordinate checkout with other tabs. Keep your saved checkout data and use a supported browser or contact support."

function checkoutStorage(): { reviewed: Storage; legacy: Storage } | null {
  try { return { reviewed: window.localStorage, legacy: window.sessionStorage } }
  catch { return null }
}

function recoveryGuidance(status: string): string {
  switch (status) {
    case "account_mismatch": return "A checkout saved for a different account needs that account to recover it."
    case "storage_unavailable": return "Checkout storage is unavailable. Keep this browser data and contact support."
    case "malformed": case "unsupported": return "Saved checkout evidence cannot be read safely. Contact support before paying again."
    case "attempt_only": return "An earlier checkout attempt may exist, but its original request is unavailable. Contact support before paying again."
    case "order_reference": return "An earlier payment has an order and reference. Check its status before paying again."
    case "prepared": return "A saved checkout was prepared but has not been submitted. Review the current amount before paying."
    case "submitted": return "We couldn't confirm whether payment was initialized. Recover the original checkout before starting another payment."
    case "initialized": return "An existing payment is ready for status checking or safe resumption at its original amount."
    case "rejected": return "An earlier checkout was rejected, but its saved evidence needs review before another payment. Contact support."
    case "confirmed": return "This payment was confirmed. Visit the payment status page to finish cart cleanup."
    default: return "Review your checkout before paying."
  }
}

export function CheckoutModal({
  fontClassName = "",
  onBackToBasket,
  open,
  onOpenChange,
  variantCheckoutEnabled,
  entryAccountId,
}: CheckoutModalProps) {
  const supabase = useMemo(() => createSupabaseBrowserClient(), [])
  const [step, setStep] = useState<CheckoutStep>(1)
  const [formData, setFormData] =
    useState<CheckoutFormData>(initialFormData)
  const shippingDraftRef = useRef(formData.shipping_address)
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([])
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(
    null
  )
  const [isLoadingSavedAddresses, setIsLoadingSavedAddresses] =
    useState(true)
  const [savedAddressError, setSavedAddressError] = useState<string | null>(
    null
  )
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [verifiedAccountId, setVerifiedAccountId] = useState<string | null>(entryAccountId)
  const [authTick, setAuthTick] = useState(0)
  const [recovery, setRecovery] = useState<ReviewedRecoveryRead | { status: "account_mismatch" } | null>(null)
  const [legacyRecovery, setLegacyRecovery] = useState<LegacyRecoveryRead | null>(null)
  const [recoveryBusy, setRecoveryBusy] = useState(false)
  const openRef = useRef(open)
  const accountRef = useRef<string | null>(entryAccountId)
  const lifecycleRef = useRef(0)
  const mountedRef = useRef(true)
  const activeRenderRef = useRef<symbol | null>(null)
  const addressReadRef = useRef(0)
  const authGenerationRef = useRef(0)
  const entryOwnerRef = useRef(entryAccountId)
  const bearerRef = useRef<string | null>(null)
  const paymentBusyOwnerRef = useRef<symbol | null>(null)
  const recoveryBusyOwnerRef = useRef<symbol | null>(null)
  const items = useCartStore((state) => state.items)
  const vendors = useBasketVendors(items.map(item => item.product.id), open, supabase)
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
  const reviewedRevision = useSyncExternalStore(subscribeToReviewedVerification,
    getReviewedVerificationRevision, getServerReviewedVerificationRevision)
  const snapshotResult = createReviewedCheckoutSnapshot({
    items, hydrated: hasHydratedCart, storage_status: persistenceHealth.status,
    cart_continuity_id: useCartStore.getState().cart_continuity_id,
    variant_checkout_enabled: variantCheckoutEnabled,
    verification: useCartStore.getState().getReviewedVerification(),
    account_id: verifiedAccountId, shipping_address: formData.shipping_address,
  })
  void reviewedRevision
  const displayedSnapshot = snapshotResult.ok ? snapshotResult.snapshot : null
  const savedRecord = recovery?.status === "valid" ? recovery.record : null
  const hasRecoveryBlock = recovery !== null && recovery.status !== "missing" ||
    legacyRecovery !== null && legacyRecovery.status !== "none"
  const preparedCanPay = savedRecord?.state === "prepared" && displayedSnapshot !== null &&
    preparedMatchesSnapshot(savedRecord, displayedSnapshot)
  const canPay = open && step === 3 && displayedSnapshot !== null &&
    displayedSnapshot.cart_continuity_id !== null &&
    recovery !== null && legacyRecovery !== null && !isLoading && !recoveryBusy &&
    (!hasRecoveryBlock || preparedCanPay && legacyRecovery?.status === "none")
  // A callback belongs to exactly one committed render. Once invoked, its
  // operation uses the separate lifecycle generation across its own rerenders.
  const renderedToken = Symbol("checkout-render")
  const currentAction = (authorization: number | symbol, accountId?: string) =>
    mountedRef.current && openRef.current &&
    (typeof authorization === "symbol" ? activeRenderRef.current === authorization
      : lifecycleRef.current === authorization) &&
    (!accountId || accountRef.current === accountId)

  useLayoutEffect(() => {
    activeRenderRef.current = renderedToken
    return () => {
      if (activeRenderRef.current === renderedToken) activeRenderRef.current = null
    }
  })

  useLayoutEffect(() => () => { lifecycleRef.current += 1 },
    [variantCheckoutEnabled, step, reviewedRevision, items, formData.shipping_address,
      selectedAddressId, verifiedAccountId, entryAccountId])

  useLayoutEffect(() => {
    mountedRef.current = true
    openRef.current = open
    if (!open) {
      paymentBusyOwnerRef.current = null
      recoveryBusyOwnerRef.current = null
      queueMicrotask(() => {
        if (!mountedRef.current) return
        if (paymentBusyOwnerRef.current === null) setIsLoading(false)
        if (recoveryBusyOwnerRef.current === null) setRecoveryBusy(false)
      })
    }
    return () => {
      lifecycleRef.current += 1
      openRef.current = false
      mountedRef.current = false
      addressReadRef.current += 1
      authGenerationRef.current += 1
      paymentBusyOwnerRef.current = null
      recoveryBusyOwnerRef.current = null
    }
  }, [open])

  useLayoutEffect(() => {
    if (entryOwnerRef.current === entryAccountId) return
    entryOwnerRef.current = entryAccountId
    lifecycleRef.current += 1
    authGenerationRef.current += 1
    addressReadRef.current += 1
    accountRef.current = null
    paymentBusyOwnerRef.current = null
    recoveryBusyOwnerRef.current = null
    setIsLoading(false)
    setRecoveryBusy(false)
    setVerifiedAccountId(null)
    setSavedAddresses([])
    setSelectedAddressId(null)
    shippingDraftRef.current = initialFormData.shipping_address
    setFormData(initialFormData)
    setSavedAddressError(null)
    setIsLoadingSavedAddresses(true)
    setRecovery({ status: "account_mismatch" })
    setAuthTick((value) => value + 1)
  }, [entryAccountId])

  const syncRecovery = (accountId: string) => {
    if (accountRef.current !== accountId || !openRef.current) return
    const storage = checkoutStorage()
    if (!storage) { setRecovery({ status: "storage_unavailable" }); setLegacyRecovery({ status: "storage_unavailable" }); return }
    setRecovery(readReviewedRecoveryForAccount(storage.reviewed, accountId))
    setLegacyRecovery(readLegacyRecovery(storage.legacy))
  }

  useEffect(() => {
    if (!open) return
    const initialStorage = checkoutStorage()
    let current = true
    const authGeneration = authGenerationRef.current
    queueMicrotask(() => { if (current) setLegacyRecovery(initialStorage ? readLegacyRecovery(initialStorage.legacy) : { status: "storage_unavailable" }) })
    const verify = async () => {
      const { data: { user }, error: userError } = await supabase.auth.getUser()
      if (!current || authGeneration !== authGenerationRef.current ||
        !openRef.current) return
      if (userError || !user || entryAccountId && entryAccountId !== user.id) {
        lifecycleRef.current += 1
        accountRef.current = null
        setVerifiedAccountId(null)
        setRecovery({ status: "account_mismatch" })
        return
      }
      if (accountRef.current && accountRef.current !== user.id) {
        lifecycleRef.current += 1
        addressReadRef.current += 1
        shippingDraftRef.current = initialFormData.shipping_address
        setFormData(initialFormData)
        setSavedAddresses([])
        setSelectedAddressId(null)
      }
      accountRef.current = user.id
      setVerifiedAccountId(user.id)
      syncRecovery(user.id)
    }
    void verify().catch(() => { if (current) setRecovery({ status: "storage_unavailable" }) })
    return () => { current = false }
    // Account is reverified at each new action.
  }, [open, entryAccountId, supabase, authTick])

  useEffect(() => {
    if (!open) return
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user.id === accountRef.current) return
      lifecycleRef.current += 1
      authGenerationRef.current += 1
      addressReadRef.current += 1
      accountRef.current = null
      paymentBusyOwnerRef.current = null
      recoveryBusyOwnerRef.current = null
      setVerifiedAccountId(null)
      setRecovery({ status: "account_mismatch" })
      setSavedAddresses([])
      setSelectedAddressId(null)
      shippingDraftRef.current = initialFormData.shipping_address
      setFormData(initialFormData)
      setSavedAddressError(null)
      setIsLoadingSavedAddresses(true)
      setIsLoading(false)
      setRecoveryBusy(false)
      setAuthTick((value) => value + 1)
    })
    return () => subscription.unsubscribe()
  }, [open, supabase])

  useEffect(() => {
    if (!open || !hasHydratedCart || items.length === 0) return
    void (async () => {
      const established = await useCartStore.getState().ensureCartContinuity()
      if (established === "applied" && openRef.current)
        await useCartStore.getState().refreshPrices(undefined, true)
    })()
    return () => { useCartStore.getState().cancelPriceRefresh() }
    // Opening checkout establishes its own fresh read; cart changes invalidate it.
  }, [open, hasHydratedCart, items.length])

  useEffect(() => {
    if (!open) return
    const changed = () => {
      lifecycleRef.current += 1
      if (verifiedAccountId) syncRecovery(verifiedAccountId)
    }
    window.addEventListener("storage", changed)
    return () => window.removeEventListener("storage", changed)
  }, [open, verifiedAccountId])

  useEffect(() => {
    if (!open) return

    let isActive = true
    const addressRead = ++addressReadRef.current
    const authGeneration = authGenerationRef.current
    const owner = verifiedAccountId
    const stillOwned = () => isActive && openRef.current &&
      addressReadRef.current === addressRead && authGenerationRef.current === authGeneration &&
      accountRef.current === owner
    if (!owner) return () => { isActive = false; addressReadRef.current += 1 }

    const loadSavedAddresses = async () => {
      try {
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser()

        if (!stillOwned()) return

        if (userError || !user || user.id !== owner) {
          setSavedAddressError(
            "Saved addresses aren't available right now. Enter your delivery address manually."
          )
          return
        }

        const { data, error: addressError } = await supabase
          .from("customer_addresses")
          .select("id, label, address, city, state, is_default")
          .eq("user_id", owner)
          .order("is_default", { ascending: false })
          .order("label", { ascending: true })
          .order("id", { ascending: true })

        if (!stillOwned()) return

        if (addressError) {
          setSavedAddressError(
            "Saved addresses aren't available right now. Enter your delivery address manually."
          )
          return
        }

        const addresses = (data ?? []) as SavedAddress[]
        setSavedAddresses(addresses)

        const defaultAddress = addresses.find(
          (address) => address.is_default
        )

        if (
          defaultAddress &&
          isShippingDraftBlank(shippingDraftRef.current)
        ) {
          const snapshot = savedAddressSnapshot(defaultAddress)
          lifecycleRef.current += 1
          shippingDraftRef.current = snapshot
          setFormData((current) => ({
            ...current,
            shipping_address: snapshot,
          }))
          setSelectedAddressId(defaultAddress.id)
        }
      } catch {
        if (stillOwned()) {
          setSavedAddressError(
            "Saved addresses aren't available right now. Enter your delivery address manually."
          )
        }
      } finally {
        if (stillOwned()) setIsLoadingSavedAddresses(false)
      }
    }

    void loadSavedAddresses()

    return () => {
      isActive = false
      addressReadRef.current += 1
    }
  }, [open, supabase, verifiedAccountId])

  const nextStep = () => {
    if (!currentAction(renderedToken)) return
    setError(null)

    if (step === 2 && !isValidShippingAddress(formData)) {
      setError("Check your delivery address and state.")
      return
    }

    lifecycleRef.current += 1
    setStep((currentStep) => Math.min(currentStep + 1, 3) as CheckoutStep)
  }

  const updateAddressField = (
    field: keyof CheckoutFormData["shipping_address"],
    value: string
  ) => {
    if (!currentAction(renderedToken, verifiedAccountId ?? undefined)) return
    lifecycleRef.current += 1
    const shippingAddress = {
      ...shippingDraftRef.current,
      [field]: value,
    }
    shippingDraftRef.current = shippingAddress
    setFormData((current) => ({
      ...current,
      shipping_address: shippingAddress,
    }))
  }

  const selectSavedAddress = (savedAddress: SavedAddress) => {
    if (!currentAction(renderedToken, verifiedAccountId ?? undefined) ||
      !savedAddresses.some((address) => address.id === savedAddress.id)) return
    lifecycleRef.current += 1
    const snapshot = savedAddressSnapshot(savedAddress)
    shippingDraftRef.current = snapshot
    setFormData((current) => ({
      ...current,
      shipping_address: snapshot,
    }))
    setSelectedAddressId(savedAddress.id)
    setError(null)
  }

  const useManualAddress = () => {
    if (!currentAction(renderedToken, verifiedAccountId ?? undefined)) return
    lifecycleRef.current += 1
    setSelectedAddressId(null)
    setError(null)
  }

  const handleOpenChange = (nextOpen: boolean) => {
    if (!mountedRef.current) return
    openRef.current = nextOpen
    activeRenderRef.current = null
    lifecycleRef.current += 1
    addressReadRef.current += 1
    if (!nextOpen) {
      paymentBusyOwnerRef.current = null
      recoveryBusyOwnerRef.current = null
      setIsLoading(false)
      setRecoveryBusy(false)
      setSavedAddresses([])
      setSelectedAddressId(null)
      setSavedAddressError(null)
      setIsLoadingSavedAddresses(true)
    }

    onOpenChange(nextOpen)
  }

  const verifyAccount = async (expected: string, epoch: number) => {
    if (!currentAction(epoch, expected)) return { ok: false as const, reason: "mismatch" as const }
    const { data: { session }, error: se } = await supabase.auth.getSession()
    if (!currentAction(epoch, expected)) return { ok: false as const, reason: "mismatch" as const }
    if (se) return { ok: false as const, reason: "unavailable" as const }
    if (!session?.access_token?.trim()) return { ok: false as const, reason: "login" as const }
    const { data: { user }, error: ue } = await supabase.auth.getUser()
    if (!currentAction(epoch, expected)) return { ok: false as const, reason: "mismatch" as const }
    if (ue) return { ok: false as const, reason: "unavailable" as const }
    if (!user) return { ok: false as const, reason: "login" as const }
    if (session.user.id !== user.id || user.id !== expected) return { ok: false as const, reason: "mismatch" as const }
    const { data: profile, error: pe } = await supabase.from("customer_profiles")
      .select("full_name, phone").eq("user_id", user.id).maybeSingle()
    if (!currentAction(epoch, expected) || accountRef.current !== session.user.id)
      return { ok: false as const, reason: "mismatch" as const }
    if (pe) return { ok: false as const, reason: "unavailable" as const }
    if (!profile?.full_name?.trim() || !profile.phone?.trim()) return { ok: false as const, reason: "profile" as const }
    return { ok: true as const, id: user.id, token: session.access_token.trim() }
  }

  const transport = async (request: ReviewedCheckoutPayload) => {
    const endpoint = process.env.NEXT_PUBLIC_CHECKOUT_WEBHOOK_URL
    if (!endpoint || endpoint === "your_n8n_checkout_webhook_url" || !bearerRef.current) {
      throw new Error("Checkout endpoint unavailable")
    }
    const response = await fetch(endpoint, { method: "POST", cache: "no-store",
      headers: { Authorization: "Bearer " + bearerRef.current, "Content-Type": "application/json" },
      body: JSON.stringify(request) })
    return { status: response.status, body: await response.json().catch(() => null) as unknown }
  }

  const snapshotStillCurrent = (captured: ReviewedCheckoutSnapshot, epoch: number) =>
    currentAction(epoch, captured.account_id) && verifiedAccountId === captured.account_id &&
    accountRef.current === captured.account_id &&
    reviewedSnapshotMatches(captured, {
      items: useCartStore.getState().items, hydrated: useCartStore.persist.hasHydrated(),
      storage_status: getCartPersistenceSnapshot().status,
      cart_continuity_id: useCartStore.getState().cart_continuity_id,
      variant_checkout_enabled: variantCheckoutEnabled,
      verification: useCartStore.getState().getReviewedVerification(),
      account_id: captured.account_id, shipping_address: shippingDraftRef.current,
    })

  const persistedSnapshotCurrent = (captured: ReviewedCheckoutSnapshot, epoch: number) => {
    if (!captured.cart_continuity_id || !snapshotStillCurrent(captured, epoch)) return false
    const persisted = useCartStore.readPersistedCartContinuity()
    return !!persisted && persisted.cart_continuity_id === captured.cart_continuity_id &&
      createCartFingerprint(persisted.items) === captured.identity_only_cart_fingerprint &&
      createCartFingerprint(useCartStore.getState().items) === captured.identity_only_cart_fingerprint
  }

  const redirectSaved = async (record: ReviewedRecoveryRecord, epoch: number) => {
    if (!currentAction(epoch, record.account_id) || record.account_id !== verifiedAccountId) return false
    const account = await verifyAccount(record.account_id, epoch)
    if (!currentAction(epoch, record.account_id)) return false
    const storage = checkoutStorage()
    if (!account.ok || !storage || !currentAction(epoch, record.account_id) ||
      accountRef.current !== record.account_id) return false
    const current = readReviewedRecoveryForAccount(storage.reviewed, account.id)
    if (current.status !== "valid" || JSON.stringify(current.record) !== JSON.stringify(record)) return false
    if (!currentAction(epoch, record.account_id)) return false
    if (record.state === "initialized" && allowedPaystackAuthorizationUrl(record.outcome.authorization_url)) {
      window.location.assign(record.outcome.authorization_url)
      return true
    }
    if (record.state === "confirmed") {
      window.location.assign("/payment-success?" + new URLSearchParams({
        order: record.order_id, reference: record.reference }).toString())
      return true
    }
    return false
  }

  const handlePayment = async () => {
    if (!currentAction(renderedToken, verifiedAccountId ?? undefined) ||
      !canPay || !displayedSnapshot || paymentBusyOwnerRef.current) return
    const gateOwner = Symbol("reviewed-payment")
    if (!reviewedPaymentGate.acquire(gateOwner)) return
    paymentBusyOwnerRef.current = gateOwner
    setIsLoading(true)
    setError(null)
    const captured = displayedSnapshot
    const epoch = lifecycleRef.current
    const authGeneration = authGenerationRef.current
    try {
      const coordination = await withReviewedCheckoutLock(async () => {
      if (!snapshotStillCurrent(captured, epoch)) throw Error("Checkout changed. Review the amount and press Pay again.")
      const account = await verifyAccount(captured.account_id, epoch)
      if (!account.ok) {
        if (currentAction(epoch, captured.account_id) && account.reason === "login") { handleOpenChange(false); window.location.assign("/account/login?checkout=1"); return }
        if (currentAction(epoch, captured.account_id) && account.reason === "profile") { handleOpenChange(false); window.location.assign("/account/profile?setup=1&checkout=1"); return }
        throw Error("Account verification changed. Review the amount and press Pay again.")
      }
      if (!snapshotStillCurrent(captured, epoch)) throw Error("Checkout changed. Review the amount and press Pay again.")
      const storage = checkoutStorage()
      if (!storage) throw Error("Checkout storage is unavailable.")
      const legacy = readLegacyRecovery(storage.legacy)
      const existing = readReviewedRecoveryForAccount(storage.reviewed, account.id)
      if (legacy.status !== "none" || existing.status !== "missing" &&
        !(existing.status === "valid" && existing.record.state === "prepared" &&
          preparedMatchesSnapshot(existing.record, captured))) {
        throw Error("An earlier checkout needs recovery before another payment.")
      }
      bearerRef.current = account.token
      const cartCoordination = await withCartWriteLock(() => {
        if (!persistedSnapshotCurrent(captured, epoch))
          throw Error("Cart changed. Review the amount and press Pay again.")
        if (existing.status === "valid") return existing.record
        const prepared = prepareReviewedAttempt({ snapshot: captured,
          account_id: account.id, attempt_id: crypto.randomUUID(),
          reviewed_storage: storage.reviewed, legacy_storage: storage.legacy })
        if (prepared.status !== "prepared")
          throw Error("The saved checkout needs recovery before another payment.")
        return prepared.record
      })
      if (cartCoordination.status !== "acquired")
        throw Error("Cart is being updated in another tab. Try Pay again after it finishes.")
      const result = await submitPreparedReviewedAttempt({
        storage: storage.reviewed, record: cartCoordination.value, snapshot: captured,
        account_id: account.id, transport, can_continue: () => snapshotStillCurrent(captured, epoch),
      })
      if (!currentAction(epoch, account.id)) return
      syncRecovery(account.id)
      if (result.status === "price_changed" && result.record?.state === "rejected") {
        const currentAccount = await verifyAccount(result.record.account_id, epoch)
        if (!currentAction(epoch, account.id)) return
        if (!currentAccount.ok || accountRef.current !== result.record.account_id) {
          throw Error("The account changed after submission. Original checkout evidence was preserved.")
        }
        if (retireRejectedReviewedAttempt(storage.reviewed, result.record) !== "saved") {
          throw Error("The saved checkout needs recovery before paying again.")
        }
        syncRecovery(account.id)
        if (openRef.current && verifiedAccountId === account.id) {
          setFeedback("Prices changed. Review the updated total and press Pay again.")
          const refreshed = await useCartStore.getState().refreshPrices(undefined, true)
          if (!currentAction(epoch, account.id)) return
          if (refreshed === "failed" || refreshed === "stale") {
            setError("Current prices could not be verified. Try again.")
          }
        }
        return
      }
      if (result.status === "checkout_paused" && result.record?.state === "rejected") {
        if (retireRejectedReviewedAttempt(storage.reviewed, result.record) !== "saved") {
          throw Error("The saved checkout needs recovery before paying again.")
        }
        syncRecovery(account.id)
        throw Error("Checkout is temporarily paused. Please try again later.")
      }
      if ((result.status === "initialized" || result.status === "confirmed_order") &&
        result.record && await redirectSaved(result.record, epoch)) return
      throw Error(result.status === "cancelled"
        ? "Checkout changed before submission. Review the amount and press Pay again."
        : "We couldn't confirm whether payment was initialized. Recover the saved checkout before paying again.")
      })
      if (coordination.status !== "acquired") {
        if (currentAction(epoch, captured.account_id)) syncRecovery(captured.account_id)
        throw Error(coordination.status === "contended" ? CHECKOUT_CONTENDED : CHECKOUT_UNAVAILABLE)
      }
    } catch (e) {
      if (currentAction(epoch, captured.account_id)) setError(e instanceof Error ? e.message : "Checkout needs recovery before another payment.")
    } finally {
      bearerRef.current = null
      reviewedPaymentGate.release(gateOwner)
      if (paymentBusyOwnerRef.current === gateOwner) {
        paymentBusyOwnerRef.current = null
        if (mountedRef.current && openRef.current) {
          setIsLoading(false)
          if (authGeneration === authGenerationRef.current &&
            accountRef.current === captured.account_id) syncRecovery(captured.account_id)
        }
      }
    }
  }

  const handleRecovery = async () => {
    if (!currentAction(renderedToken, verifiedAccountId ?? undefined)) return
    const epoch = lifecycleRef.current
    if (!currentAction(epoch, verifiedAccountId ?? undefined) ||
      recoveryBusy || recoveryBusyOwnerRef.current || !savedRecord || !verifiedAccountId ||
      !["submitted", "initialized", "confirmed"].includes(savedRecord.state)) return
    const gateOwner = Symbol("reviewed-recovery")
    if (!reviewedPaymentGate.acquire(gateOwner)) return
    recoveryBusyOwnerRef.current = gateOwner
    setRecoveryBusy(true)
    setError(null)
    const authGeneration = authGenerationRef.current
    try {
      // Viewing a confirmed order, or checking an initialized order's status,
      // remains safe when mutation coordination is unavailable.
      if (savedRecord.state !== "submitted") {
        const account = await verifyAccount(savedRecord.account_id, epoch)
        const storage = checkoutStorage()
        if (!currentAction(epoch, savedRecord.account_id)) return
        if (!account.ok || !storage) throw Error("Sign in to the original account to recover this checkout.")
        const current = readReviewedRecoveryForAccount(storage.reviewed, account.id)
        if (current.status !== "valid" || JSON.stringify(current.record) !== JSON.stringify(savedRecord)) {
          throw Error("Saved checkout changed. Open it again before recovery.")
        }
        if (savedRecord.state === "confirmed") {
          if (!await redirectSaved(savedRecord, epoch)) throw Error("Confirmed payment status needs the original account.")
          return
        }
        if (savedRecord.state === "initialized") {
          const status = await getPaymentStatus(savedRecord.outcome.order_id,
            savedRecord.outcome.reference, new AbortController().signal)
          if (!currentAction(epoch, savedRecord.account_id)) return
          if (status.status === "confirmed") {
            if (!await redirectSaved(savedRecord, epoch)) throw Error("Confirmed payment status needs the original account.")
            return
          }
          if (status.status !== "processing") throw Error("Existing payment cannot be safely resumed. Keep its reference for support.")
        }
      }
      const coordination = await withReviewedCheckoutLock(async () => {
      const account = await verifyAccount(savedRecord.account_id, epoch)
      if (!currentAction(epoch, savedRecord.account_id)) return
      const storage = checkoutStorage()
      if (!account.ok || !storage) throw Error("Sign in to the original account to recover this checkout.")
      const current = readReviewedRecoveryForAccount(storage.reviewed, account.id)
      if (current.status !== "valid" || JSON.stringify(current.record) !== JSON.stringify(savedRecord)) {
        throw Error("Saved checkout changed. Open it again before recovery.")
      }
      if (savedRecord.state === "initialized") {
        const status = await getPaymentStatus(savedRecord.outcome.order_id,
          savedRecord.outcome.reference, new AbortController().signal)
        if (!currentAction(epoch, savedRecord.account_id)) return
        if (status.status === "confirmed") {
          const currentAccount = await verifyAccount(savedRecord.account_id, epoch)
          if (!currentAction(epoch, savedRecord.account_id)) return
          if (!currentAccount.ok || accountRef.current !== savedRecord.account_id) {
            throw Error("The account changed. Check this payment from its original account.")
          }
          const stillSaved = readReviewedRecoveryForAccount(storage.reviewed, savedRecord.account_id)
          if (stillSaved.status !== "valid" ||
            JSON.stringify(stillSaved.record) !== JSON.stringify(savedRecord) ||
            !currentAction(epoch, savedRecord.account_id)) return
          window.location.assign("/payment-success?" + new URLSearchParams({
            order: savedRecord.outcome.order_id, reference: savedRecord.outcome.reference,
          }).toString())
          return
        }
        if (status.status !== "processing") throw Error("Existing payment cannot be safely resumed. Keep its reference for support.")
      }
      const afterStatusAccount = await verifyAccount(savedRecord.account_id, epoch)
      if (!currentAction(epoch, savedRecord.account_id)) return
      if (!afterStatusAccount.ok || accountRef.current !== savedRecord.account_id) {
        throw Error("The account changed before recovery. Original checkout evidence was preserved.")
      }
      bearerRef.current = afterStatusAccount.token
      const result = await recoverReviewedAttempt({
        storage: storage.reviewed, record: savedRecord, account_id: account.id, transport,
        can_continue: () => currentAction(epoch, savedRecord.account_id),
      })
      if (!currentAction(epoch, savedRecord.account_id)) return
      syncRecovery(account.id)
      if ((result.status === "initialized" || result.status === "confirmed_order") &&
        await redirectSaved(result.record, epoch)) return
      throw Error("The original checkout outcome remains uncertain. No new payment was started automatically.")
      })
      if (coordination.status !== "acquired") {
        if (currentAction(epoch, savedRecord.account_id)) syncRecovery(savedRecord.account_id)
        throw Error(coordination.status === "contended" ? CHECKOUT_CONTENDED : CHECKOUT_UNAVAILABLE)
      }
    } catch (e) {
      if (currentAction(epoch, savedRecord.account_id)) setError(e instanceof Error ? e.message : "The original checkout needs support.")
    } finally {
      bearerRef.current = null
      reviewedPaymentGate.release(gateOwner)
      if (recoveryBusyOwnerRef.current === gateOwner) {
        recoveryBusyOwnerRef.current = null
        if (mountedRef.current && openRef.current) {
          setRecoveryBusy(false)
          if (authGeneration === authGenerationRef.current &&
            accountRef.current === savedRecord.account_id) syncRecovery(savedRecord.account_id)
        }
      }
    }
  }

  const discardPrepared = async () => {
    if (!currentAction(renderedToken, verifiedAccountId ?? undefined)) return
    const epoch = lifecycleRef.current
    if (!currentAction(epoch, verifiedAccountId ?? undefined) ||
      reviewedPaymentGate.isActive() || recoveryBusyOwnerRef.current ||
      savedRecord?.state !== "prepared" || !verifiedAccountId) return
    const gateOwner = Symbol("reviewed-discard")
    if (!reviewedPaymentGate.acquire(gateOwner)) return
    recoveryBusyOwnerRef.current = gateOwner
    setRecoveryBusy(true)
    try {
      const coordination = await withReviewedCheckoutLock(async () => {
        const account = await verifyAccount(savedRecord.account_id, epoch)
        if (!currentAction(epoch, savedRecord.account_id)) return
        const storage = checkoutStorage()
        if (!account.ok || !storage) throw Error("Verify the original account first.")
        const current = readReviewedRecoveryForAccount(storage.reviewed, account.id)
        if (current.status !== "valid" || JSON.stringify(current.record) !== JSON.stringify(savedRecord)) {
          throw Error("The saved checkout changed. Open it again before continuing.")
        }
        const result = retirePreparedReviewedAttempt(storage.reviewed, current.record, account.id)
        if (result !== "saved") throw Error("The saved checkout changed. Open it again before continuing.")
        if (currentAction(epoch, account.id)) syncRecovery(account.id)
      })
      if (coordination.status !== "acquired") {
        if (currentAction(epoch, savedRecord.account_id)) syncRecovery(savedRecord.account_id)
        throw Error(coordination.status === "contended" ? CHECKOUT_CONTENDED : CHECKOUT_UNAVAILABLE)
      }
    } catch (e) {
      if (currentAction(epoch, savedRecord.account_id)) setError(e instanceof Error ? e.message : CHECKOUT_UNAVAILABLE)
    } finally {
      reviewedPaymentGate.release(gateOwner)
      if (recoveryBusyOwnerRef.current === gateOwner) {
        recoveryBusyOwnerRef.current = null
        if (mountedRef.current && openRef.current) {
          setRecoveryBusy(false)
          if (accountRef.current === savedRecord.account_id) syncRecovery(savedRecord.account_id)
        }
      }
    }
  }

  const checkLegacyPayment = async () => {
    if (!currentAction(renderedToken)) return
    const epoch = lifecycleRef.current
    if (!currentAction(epoch) || recoveryBusy || recoveryBusyOwnerRef.current ||
      legacyRecovery?.status !== "order_reference") return
    const storage = checkoutStorage()
    const known = storage && readLegacyOrderReference(storage.legacy)
    if (!known) { setError("Historical payment evidence changed. Contact support."); return }
    const busyOwner = Symbol("historical-status")
    recoveryBusyOwnerRef.current = busyOwner
    setRecoveryBusy(true)
    try {
      const result = await getPaymentStatus(known.order_id, known.reference, new AbortController().signal)
      if (currentAction(epoch)) setFeedback(result.status === "confirmed"
        ? "This historical payment is confirmed. Its account ownership and cart cleanup require support."
        : "This historical payment is not confirmed yet. Keep its original reference for support.")
    } catch { if (currentAction(epoch)) setError("Historical payment status is unavailable. Keep the original evidence for support.") }
    finally {
      if (recoveryBusyOwnerRef.current === busyOwner) {
        recoveryBusyOwnerRef.current = null
        if (mountedRef.current && openRef.current) setRecoveryBusy(false)
      }
    }
  }
  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent showCloseButton={false} overlayClassName="rd4-overlay" className={`rd4 rd4-checkout ${fontClassName}`}>
        <DialogHeader className="co-head">
          <div className="co-head-top"><div><p className="co-eyebrow">marketa<i>.</i><span>Checkout</span></p>
            <DialogTitle className="co-title">{step === 1 ? "Your account" : step === 2 ? "Delivery address" : "Order summary"}</DialogTitle>
            <DialogDescription className="co-sub">{step === 1
              ? "Step 1 of 3. These details come from your Marketa profile, so there is nothing to fill in here."
              : step === 2 ? "Step 2 of 3. Use your saved address, or enter a different one for this order."
              : "Step 3 of 3. One order and one payment, even when your basket mixes vendors."}</DialogDescription>
          </div><button type="button" className="co-close" aria-label="Close checkout" onClick={() => handleOpenChange(false)}><X size={20} aria-hidden="true" /></button></div>
          <StepIndicator step={step} />
        </DialogHeader>
        <div className="co-body">
          {error && (
            <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-600">
              {error}
            </div>
          )}
          {feedback && <p role="status" className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{feedback}</p>}
          {hasRecoveryBlock && <div className="mb-4 space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p>{recoveryGuidance(savedRecord?.state ?? recovery?.status ?? legacyRecovery?.status ?? "unknown")}</p>
            {(savedRecord?.state === "submitted" || savedRecord?.state === "initialized") &&
              <p>Original payment amount: {formatPublicKobo(savedRecord.expected_total_amount_kobo)}</p>}
            {savedRecord?.state === "submitted" && <p>Recovering the original checkout may resume its original reviewed amount. It will not use current cart prices.</p>}
            {(savedRecord?.state === "submitted" || savedRecord?.state === "initialized" || savedRecord?.state === "confirmed") &&
              <Button type="button" onClick={handleRecovery} disabled={recoveryBusy || isLoading} className="w-full bg-zinc-900 text-white">
                {recoveryBusy ? "Checking..." : savedRecord.state === "submitted" ? "Recover original checkout" :
                  savedRecord.state === "initialized" ? "Check or resume existing payment" : "View confirmed payment"}
              </Button>}
            {savedRecord?.state === "prepared" && <Button type="button" variant="outline" onClick={discardPrepared}
              disabled={recoveryBusy || isLoading}>Discard unsubmitted checkout</Button>}
            {legacyRecovery?.status === "order_reference" && <Button type="button" variant="outline"
              onClick={checkLegacyPayment} disabled={recoveryBusy || isLoading}>Check historical payment status</Button>}
          </div>}

          {step === 1 && (
            <div className="space-y-4">
              <CheckoutAccountDetails key={verifiedAccountId ?? "signed-out"} client={supabase} accountId={verifiedAccountId} />
              <div className="co-note">
                <h3 className="font-semibold text-zinc-900">
                  Look right?
                </h3>
                <p className="mt-2 text-sm leading-6 text-zinc-600">
                  Checkout uses your saved profile. If anything is wrong, update your profile before paying.
                </p>
              </div>

            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div aria-live="polite" className="space-y-3">
                {isLoadingSavedAddresses && (
                  <p className="flex items-center gap-2 rounded-lg bg-zinc-50 px-3 py-2 text-sm text-zinc-600">
                    <Loader2
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                    Loading saved addresses...
                  </p>
                )}

                {savedAddressError && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm leading-5 text-amber-800">
                    {savedAddressError}
                  </p>
                )}

                {savedAddresses.length > 0 && (
                  <fieldset className="space-y-2">
                    <legend className="text-sm font-semibold text-zinc-900">
                      Saved addresses
                    </legend>
                    {savedAddresses.map((savedAddress) => {
                      const isSelected =
                        selectedAddressId === savedAddress.id

                      return (
                        <label key={savedAddress.id} className="block">
                          <input
                            type="radio"
                            name="checkout-address-mode"
                            value={savedAddress.id}
                            checked={isSelected}
                            onChange={() =>
                              selectSavedAddress(savedAddress)
                            }
                            className="co-address-radio peer"
                          />
                          <span
                            className={cn(
                              "co-addr peer-focus-visible:ring-2 peer-focus-visible:ring-green-700 peer-focus-visible:ring-offset-2",
                              isSelected
                                ? "selected"
                                : ""
                            )}
                          >
                            <span className="flex items-start justify-between gap-3">
                              <span className="min-w-0">
                                <span className="flex flex-wrap items-center gap-2 font-semibold text-zinc-900">
                                  <span className="break-words">
                                    {savedAddress.label}
                                  </span>
                                  {savedAddress.is_default && (
                                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                                      Default
                                    </span>
                                  )}
                                </span>
                                <span className="mt-1 block break-words leading-5 text-zinc-600">
                                  {savedAddress.address}
                                </span>
                                <span className="block break-words leading-5 text-zinc-600">
                                  {savedAddress.city}, {savedAddress.state}
                                </span>
                              </span>
                              {isSelected && (
                                <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-amber-800">
                                  <Check
                                    className="size-3.5"
                                    aria-hidden="true"
                                  />
                                  Selected
                                </span>
                              )}
                            </span>
                          </span>
                        </label>
                      )
                    })}

                    <label className="block">
                      <input
                        type="radio"
                        name="checkout-address-mode"
                        value="manual"
                        checked={selectedAddressId === null}
                        onChange={useManualAddress}
                        className="co-address-radio peer"
                      />
                      <span
                        className={cn(
                          "co-addr peer-focus-visible:ring-2 peer-focus-visible:ring-green-700 peer-focus-visible:ring-offset-2",
                          selectedAddressId === null
                            ? "selected"
                            : ""
                        )}
                      >
                        <span className="font-semibold text-zinc-900">
                          Enter address manually
                        </span>
                        <span className="mt-1 block text-zinc-600">
                          Use or adjust a one-off delivery address.
                        </span>
                        {selectedAddressId === null && (
                          <span className="mt-1 flex items-center gap-1 text-xs font-semibold text-amber-800">
                            <Check className="size-3.5" aria-hidden="true" />
                            Selected
                          </span>
                        )}
                      </span>
                    </label>
                  </fieldset>
                )}
              </div>

              {selectedAddressId === null && (
                <div className="co-manual space-y-4">
                  <IconInput
                    id="address"
                    label="Address line"
                    placeholder="House number and street, area"
                    icon={MapPin}
                    value={formData.shipping_address.address}
                    onChange={(value) =>
                      updateAddressField("address", value)
                    }
                  />
                  <div className="co-grid2"><div className="space-y-2">
                    <Label htmlFor="city">City</Label>
                    <Input
                      id="city"
                      placeholder="City"
                      autoComplete="address-level2"
                      value={formData.shipping_address.city}
                      onChange={(event) =>
                        updateAddressField("city", event.target.value)
                      }
                      className="rounded-lg"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="state">State</Label>
                    <select
                      id="state"
                      autoComplete="address-level1"
                      value={formData.shipping_address.state}
                      onChange={(event) =>
                        updateAddressField("state", event.target.value)
                      }
                      className="h-10 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm outline-none transition-colors focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
                    >
                      <option value="">Choose your state</option>
                      {NIGERIAN_STATES.map((state) => (
                        <option key={state} value={state}>
                          {state}
                        </option>
                      ))}
                    </select>
                  </div>
                  </div>
                </div>
              )}

            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              {!displayedSnapshot && items.length > 0 && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                Current prices or stock need verification before Pay.
                <Button type="button" variant="outline" className="mt-2 w-full" onClick={() => {
                  if (!currentAction(renderedToken, verifiedAccountId ?? undefined)) return
                  setError(null)
                  void useCartStore.getState().refreshPrices(undefined, true)
                }}>Verify current prices</Button>
              </div>}
              <div>
                <div className="co-sec-title"><h3>Delivery to</h3><button type="button" className="co-edit" onClick={() => { if (currentAction(renderedToken)) { lifecycleRef.current += 1; setStep(2) } }}>Change address</button></div>
                <Recap title="Delivery">
                  <p>{displayedSnapshot?.shipping_address.address ?? formData.shipping_address.address}</p>
                  <p>{displayedSnapshot?.shipping_address.city ?? formData.shipping_address.city},{" "}{displayedSnapshot?.shipping_address.state ?? formData.shipping_address.state}</p>
                </Recap>
              </div>
              <div className="co-summary">
                <div className="co-sec-title"><h3>Your basket, by vendor</h3>{onBackToBasket && <button type="button" className="co-edit" onClick={() => {
                  if (!currentAction(renderedToken)) return
                  handleOpenChange(false)
                  onBackToBasket()
                }}>Edit basket</button>}</div>
                {displayedSnapshot && groupBasketLines(displayedSnapshot.lines, line => line.product_id, vendors).map(group => <section className="co-vendor" key={group.key}>
                  <h4><Store size={16} aria-hidden="true" />{group.vendor?.name ?? "Seller details unavailable"}</h4>
                  <div className="co-items">{group.lines.map(item => <div className="co-item" key={item.cart_line_id}>
                    <ProductImage src={getProductImage(items.find(line => line.cartLineId === item.cart_line_id)?.product.images ?? [])} alt={item.name} width={54} height={54} />
                    <div><b>{item.name}</b><p className="co-item-sub">Qty {item.quantity} · {formatPublicKobo(item.unit_amount_kobo)} each</p>
                      {item.product_variant_id && <p className="co-item-sub">{item.selected_options.join(" · ")}</p>}</div>
                    <span className="co-item-total">{formatPublicKobo(item.subtotal_amount_kobo)}</span>
                  </div>)}</div>
                  <p className="vendor-subtotal"><span>Seller subtotal</span><b>{formatPublicKobo(Number(group.lines.reduce((sum, line) => sum + BigInt(line.subtotal_amount_kobo), BigInt(0))))}</b></p>
                </section>)}
              </div>

              <div className="text-sm">
                <Recap title="Account contact">
                  <p>
                    Your verified account contact details will be saved with
                    this order.
                  </p>
                </Recap>
              </div>

              <Separator />
              <div className="co-total">
                <span className="text-sm font-medium">Total</span>
                <span className="text-3xl font-bold text-amber-600">
                  {displayedSnapshot ? formatPublicKobo(displayedSnapshot.total_amount_kobo) : "Verifying current prices"}
                </span>
              </div>
              <div className="co-secure"><ShieldCheck size={18} aria-hidden="true" />Secured by Paystack</div>
              {displayedSnapshot && !displayedSnapshot.cart_continuity_id && (
                <p role="status" className="text-sm text-amber-800">
                  Preparing your saved cart for checkout. If Pay stays unavailable, use a browser that supports cross-tab coordination or contact support.
                </p>
              )}

            </div>
          )}
        </div>
        <div className="co-foot">
          {step === 1 && <div className="co-foot-actions">
              <Button type="button" variant="outline" onClick={() => {
                if (!currentAction(renderedToken)) return
                handleOpenChange(false)
                onBackToBasket?.()
              }}>← Back</Button>
              <Button
                type="button"
                onClick={nextStep}
                className="h-auto w-full rounded-lg bg-amber-500 py-3 font-semibold text-zinc-900 hover:bg-amber-400"
              >
                Continue →
              </Button></div>}
          {step === 2 && <>              <div className="co-foot-actions">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => { if (currentAction(renderedToken)) { lifecycleRef.current += 1; setStep(1) } }}
                  className="h-auto rounded-lg py-3"
                >
                  ← Back
                </Button>
                <Button
                  type="button"
                  onClick={nextStep}
                  className="h-auto rounded-lg bg-amber-500 py-3 font-semibold text-zinc-900 hover:bg-amber-400"
                >
                  Continue →
                </Button>
              </div></>}
          {step === 3 && <div className="co-foot-actions co-payment-actions">              <Button
                type="button"
                onClick={handlePayment}
                disabled={!canPay}
                className="h-auto w-full rounded-xl bg-amber-500 py-4 text-lg font-bold text-zinc-900 hover:bg-amber-400"
              >
                {isLoading && <Loader2 className="mr-2 size-5 animate-spin" />}
                Pay{" "}
                {displayedSnapshot ? formatPublicKobo(displayedSnapshot.total_amount_kobo) : "Unavailable"}{" "}
                Now
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => { if (currentAction(renderedToken)) { lifecycleRef.current += 1; setStep(2) } }}
                className="h-auto w-full rounded-lg py-3"
              >
                ← Back
              </Button></div>}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function StepIndicator({ step }: { step: CheckoutStep }) {
  const steps = [
    { number: 1, label: "Account" },
    { number: 2, label: "Delivery" },
    { number: 3, label: "Summary" },
  ] as const

  return <ol className="co-steps" aria-label="Checkout progress">
    {steps.map(item => <li key={item.number} className={step > item.number ? "done" : step === item.number ? "active" : ""} aria-current={step === item.number ? "step" : undefined}>
      <span className="co-step-dot">{step > item.number ? <Check size={17} aria-label="Completed" /> : item.number}</span>
      <span className="co-step-lbl">{item.label}</span>
    </li>)}
  </ol>
}

function IconInput({
  id,
  label,
  icon: Icon,
  value,
  onChange,
  type = "text",
  placeholder,
}: {
  id: string
  label: string
  icon: React.ComponentType<{ className?: string }>
  value: string
  onChange: (value: string) => void
  type?: string
  placeholder?: string
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Icon className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-400" />
        <Input
          id={id}
          autoComplete={id === "address" ? "street-address" : undefined}
          type={type}
          placeholder={placeholder}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="rounded-lg pl-9"
        />
      </div>
    </div>
  )
}

function Recap({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <div className="rounded-xl border border-zinc-200 p-4">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
        {title}
      </p>
      <div className="space-y-1 text-sm text-zinc-600">{children}</div>
    </div>
  )
}
