"use client"

import confetti from "canvas-confetti"
import { motion } from "framer-motion"
import {
  Check,
  CircleHelp,
  Clock3,
  Loader2,
  RefreshCw,
} from "lucide-react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import {
  Suspense,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"

import { Button } from "@/components/ui/button"
import { createSupabaseBrowserClient } from "@/lib/supabase-browser"
import { readReviewedRecoveryForAccount } from "@/lib/reviewed-recovery"
import { withReviewedCheckoutLock } from "@/lib/reviewed-checkout-coordination"
import { settleReviewedConfirmedCart } from "@/lib/reviewed-payment-cleanup"
import { withCartWriteLock } from "@/lib/cart-storage"
import {
  createCartFingerprint,
  getPaymentStatus,
  isOrderId,
  isPaymentReference,
} from "@/lib/payment-recovery"
import {
  getCartHydrationSnapshot,
  getCartPersistenceSnapshot,
  getServerCartHydrationSnapshot,
  getServerCartPersistenceSnapshot,
  subscribeToCartHydration,
  subscribeToCartPersistence,
  useCartStore,
} from "@/lib/store"

type PaymentView = "verifying" | "confirmed" | "processing" | "unknown"

const MAX_PROCESSING_POLLS = 12
const DEFAULT_RETRY_DELAY_MS = 2000

export default function PaymentSuccessPage() {
  return (
    <Suspense
      fallback={
        <PaymentStateShell>
          <StatusIcon tone="neutral">
            <Loader2 className="size-10 animate-spin" aria-hidden="true" />
          </StatusIcon>
          <h1 className="mt-6 text-3xl font-bold text-zinc-900">
            Checking payment status
          </h1>
          <p className="mt-4 text-sm leading-6 text-zinc-600">
            Please wait while we check for a confirmed payment.
          </p>
        </PaymentStateShell>
      }
    >
      <PaymentSuccessContent />
    </Suspense>
  )
}

function PaymentSuccessContent() {
  const searchParams = useSearchParams()
  const orderId = searchParams.get("order") ?? ""
  const reference = searchParams.get("reference") ?? ""
  const callbackIsValid =
    isOrderId(orderId) && isPaymentReference(reference)
  const [view, setView] = useState<PaymentView>(
    callbackIsValid ? "verifying" : "unknown"
  )
  const [verificationRun, setVerificationRun] = useState(0)
  const [confirmedKey, setConfirmedKey] = useState<string | null>(null)
  const [authRevision, setAuthRevision] = useState(0)
  const [cleanupNotice, setCleanupNotice] = useState<string | null>(null)
  const clearCart = useCartStore((state) => state.clearCart)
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
  const completedCheckoutRef = useRef<string | null>(null)
  const celebratedCheckoutRef = useRef<string | null>(null)
  const accountGenerationRef = useRef(0)
  const accountIdRef = useRef<string | null>(null)
  const authReadyRef = useRef(false)
  const cleanupAuthorizationRef = useRef(new Map<string, {
    accountGeneration: number
    cartGeneration: number | null
  }>())

  useEffect(() => {
    const supabase = createSupabaseBrowserClient()
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextId = session?.user.id ?? null
      if (!authReadyRef.current) {
        authReadyRef.current = true
        setAuthRevision((value) => value + 1)
      }
      if (accountIdRef.current === nextId) return
      accountIdRef.current = nextId
      accountGenerationRef.current += 1
      setAuthRevision((value) => value + 1)
    })
    return () => { accountGenerationRef.current += 1; subscription.unsubscribe() }
  }, [])

  useEffect(() => {
    if (!callbackIsValid || !authReadyRef.current) return

    const controller = new AbortController()
    const accountGeneration = accountGenerationRef.current
    const checkoutKey = `${orderId}:${reference}`
    // Keep the first page-lifetime cart identity for this exact callback. A
    // poll, rerender, or manual status check must not authorize a new cart.
    if (!cleanupAuthorizationRef.current.has(checkoutKey)) {
      cleanupAuthorizationRef.current.set(checkoutKey, {
        accountGeneration,
        cartGeneration: useCartStore.persist.hasHydrated()
          ? useCartStore.getCartMutationGeneration() : null,
      })
    }
    let retryTimer: ReturnType<typeof setTimeout> | undefined
    let processingPolls = 0

    const verify = async () => {
      try {
        const result = await getPaymentStatus(
          orderId,
          reference,
          controller.signal
        )

        if (controller.signal.aborted || accountGeneration !== accountGenerationRef.current) return

        if (result.status === "confirmed") {
          setConfirmedKey(`${orderId}:${reference}`)
          setView("confirmed")
          return
        }

        if (result.status === "unknown") {
          setView("unknown")
          return
        }

        if (processingPolls >= MAX_PROCESSING_POLLS) {
          setView("processing")
          return
        }

        processingPolls += 1
        const retryDelay =
          result.retry_after_ms === DEFAULT_RETRY_DELAY_MS
            ? result.retry_after_ms
            : DEFAULT_RETRY_DELAY_MS
        retryTimer = setTimeout(verify, retryDelay)
      } catch (error) {
        if (
          !controller.signal.aborted && accountGeneration === accountGenerationRef.current &&
          !(error instanceof DOMException && error.name === "AbortError")
        ) {
          setView("unknown")
        }
      }
    }

    void verify()

    return () => {
      controller.abort()
      if (retryTimer) clearTimeout(retryTimer)
    }
  }, [authRevision, callbackIsValid, orderId, reference, verificationRun])

  useEffect(() => {
    if (view !== "confirmed" || confirmedKey !== `${orderId}:${reference}`) return

    const checkoutKey = `${orderId}:${reference}`
    if (celebratedCheckoutRef.current === checkoutKey) return
    celebratedCheckoutRef.current = checkoutKey

    confetti({
      particleCount: 150,
      spread: 70,
      origin: { y: 0.6 },
      colors: ["#f59e0b", "#18181b", "#ffffff", "#10b981"],
    })
  }, [confirmedKey, orderId, reference, view])

  useEffect(() => {
    const checkoutKey = `${orderId}:${reference}`
    const authorization = cleanupAuthorizationRef.current.get(checkoutKey)
    if (
      view !== "confirmed" || confirmedKey !== checkoutKey ||
      !authorization ||
      !hasHydratedCart ||
      persistenceHealth.status !== "healthy"
    ) {
      return
    }

    let cancelled = false
    // Hydration reads the already persisted cart. A continuity comparison
    // below remains the original-purchase proof when hydration finishes later.
    if (authorization.cartGeneration === null)
      authorization.cartGeneration = useCartStore.getCartMutationGeneration()
    const lifecycleCurrent = () => !cancelled &&
      authorization.accountGeneration === accountGenerationRef.current &&
      completedCheckoutRef.current !== checkoutKey

    const finalizeConfirmedCheckout = async () => {
      if (!lifecycleCurrent()) {
        return
      }

      const coordination = await withReviewedCheckoutLock(async () => {
      if (!lifecycleCurrent()) return
      if (getCartPersistenceSnapshot().status !== "healthy") return
      const originalCartCurrent = () =>
        useCartStore.getCartMutationGeneration() === authorization.cartGeneration

      const supabase = createSupabaseBrowserClient()
      const { data: { user }, error: accountError } = await supabase.auth.getUser()
      if (!lifecycleCurrent() || accountError || !user ||
        accountIdRef.current !== user.id) return
      let storage: Storage
      try { storage = window.localStorage } catch { return }
      const reviewed = readReviewedRecoveryForAccount(storage, user.id)
      if (reviewed.status !== "valid") return
      const savedOrder = reviewed.record.state === "initialized" ? reviewed.record.outcome.order_id
        : reviewed.record.state === "confirmed" ? reviewed.record.order_id : null
      const savedReference = reviewed.record.state === "initialized" ? reviewed.record.outcome.reference
        : reviewed.record.state === "confirmed" ? reviewed.record.reference : null
      if (savedOrder !== orderId || savedReference !== reference) return
      const { data: { user: currentUser }, error: currentError } = await supabase.auth.getUser()
      if (!lifecycleCurrent() || currentError || currentUser?.id !== user.id ||
        accountIdRef.current !== user.id) return
      const persistedProof = () => {
        if (!lifecycleCurrent() || !originalCartCurrent()) return null
        const persisted = useCartStore.readPersistedCartContinuity()
        if (!persisted) return null
        const current = createCartFingerprint(useCartStore.getState().items)
        const saved = createCartFingerprint(persisted.items)
        return current === saved &&
          useCartStore.getState().cart_continuity_id === persisted.cart_continuity_id
          ? { fingerprint: current, continuity: persisted.cart_continuity_id } : null
      }
      const cartCoordination = await withCartWriteLock(() => settleReviewedConfirmedCart({
        storage, record: reviewed.record, account_id: user.id, order_id: orderId, reference,
        cart_ready: () => useCartStore.persist.hasHydrated() &&
          getCartPersistenceSnapshot().status === "healthy" && lifecycleCurrent(),
        // The empty fingerprint can never equal a valid identity fingerprint.
        // A changed generation retains the cart and retires the exact confirmed
        // evidence without allowing a destructive clear.
        current_fingerprint: () => originalCartCurrent()
          ? persistedProof()?.fingerprint ?? null : "",
        current_continuity: () => originalCartCurrent()
          ? persistedProof()?.continuity ?? null : null,
        clear_cart: () => {
          const proof = persistedProof()
          return originalCartCurrent() && proof?.continuity && lifecycleCurrent()
            ? useCartStore.clearCartUnderWriteLock(proof.continuity) : "blocked"
        },
        is_current: lifecycleCurrent,
      }))
      if (cartCoordination.status !== "acquired") {
        setCleanupNotice(cartCoordination.status === "contended"
          ? "Payment is confirmed. Your cart is being updated in another tab. Check Again after it finishes."
          : "Payment is confirmed. This browser cannot safely coordinate cart cleanup. Your cart was retained.")
        return
      }
      const result = cartCoordination.value
      if (!lifecycleCurrent()) return
      if (result === "cleared" || result === "retained_cart" || result === "retired_only") {
        completedCheckoutRef.current = checkoutKey
        if (result === "retained_cart")
          setCleanupNotice("Payment is confirmed. Your current cart was kept because it could not be linked to this order.")
      } else if (result === "uncertain" || result === "cleared_unretired") {
        setCleanupNotice("Payment is confirmed, but cart cleanup needs support. Keep this reference and your saved checkout data.")
      } else if (result === "deferred") {
        setCleanupNotice("Payment is confirmed. Cart cleanup could not be completed safely; keep your saved checkout data for support.")
      }
      })
      if (lifecycleCurrent() && coordination.status === "contended") {
        setCleanupNotice("Payment is confirmed. Another tab is processing checkout. Return to that tab or try checking status again after it finishes; keep your saved checkout data.")
      } else if (lifecycleCurrent() && coordination.status === "unavailable") {
        setCleanupNotice("Payment is confirmed. This browser cannot safely coordinate cart cleanup across tabs. Keep your saved checkout data and contact support.")
      }
    }

    void finalizeConfirmedCheckout().catch(() => {
      if (lifecycleCurrent()) setCleanupNotice("Payment is confirmed. Cart cleanup could not be completed safely; keep your saved checkout data for support.")
    })

    return () => {
      cancelled = true
    }
  }, [
    clearCart,
    authRevision,
    confirmedKey,
    hasHydratedCart,
    orderId,
    persistenceHealth.status,
    reference,
    view,
  ])

  const checkAgain = () => {
    if (!callbackIsValid) return
    setConfirmedKey(null)
    setView("verifying")
    setVerificationRun((current) => current + 1)
  }

  if (view === "confirmed" && confirmedKey === `${orderId}:${reference}`) {
    return (
      <PaymentStateShell>
        <motion.div
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: "spring", stiffness: 180, damping: 14 }}
          className="mx-auto flex size-24 items-center justify-center rounded-full bg-emerald-500 text-white"
        >
          <Check className="size-12" aria-hidden="true" />
        </motion.div>
        <h1 className="mt-6 text-3xl font-bold text-zinc-900">
          Payment confirmed
        </h1>
        <p className="mt-2 font-medium text-emerald-600">
          Your order has been confirmed
        </p>
        <p className="mt-4 text-sm leading-6 text-zinc-600">
          Your order is now ready for the next stage of processing.
        </p>
        {cleanupNotice && <p role="status" className="mt-3 text-sm text-amber-800">{cleanupNotice}</p>}
        <Reference reference={reference} />
        <Link
          href="/"
          className="mt-6 inline-flex min-h-11 items-center justify-center rounded-lg bg-amber-500 px-6 text-sm font-semibold text-zinc-900 transition-colors hover:bg-amber-400"
        >
          Continue Shopping
        </Link>
        {cleanupNotice && <button type="button" onClick={checkAgain}
          className="mt-3 min-h-11 rounded-lg border border-zinc-300 px-6 text-sm font-medium text-zinc-800">
          Check Again
        </button>}
      </PaymentStateShell>
    )
  }

  if (view === "processing") {
    return (
      <PaymentStateShell>
        <StatusIcon tone="amber">
          <Clock3 className="size-10" aria-hidden="true" />
        </StatusIcon>
        <h1 className="mt-6 text-3xl font-bold text-zinc-900">
          Confirmation is still processing
        </h1>
        <p className="mt-4 text-sm leading-6 text-zinc-600">
          We have not received final confirmation yet. You do not need to pay
          again. Check again shortly or keep this reference for support.
        </p>
        <Reference reference={reference} />
        <RecoveryActions onCheckAgain={checkAgain} />
      </PaymentStateShell>
    )
  }

  if (view === "unknown") {
    return (
      <PaymentStateShell>
        <StatusIcon tone="neutral">
          <CircleHelp className="size-10" aria-hidden="true" />
        </StatusIcon>
        <h1 className="mt-6 text-3xl font-bold text-zinc-900">
          Payment could not yet be confirmed
        </h1>
        <p className="mt-4 text-sm leading-6 text-zinc-600">
          Check that you used the return link from Paystack, then try again. If
          you need help, keep your payment reference and contact support. Your
          cart has not been cleared.
        </p>
        {reference && <Reference reference={reference} />}
        <RecoveryActions
          onCheckAgain={checkAgain}
          canCheckAgain={callbackIsValid}
        />
      </PaymentStateShell>
    )
  }

  return (
    <PaymentStateShell>
      <StatusIcon tone="neutral">
        <Loader2 className="size-10 animate-spin" aria-hidden="true" />
      </StatusIcon>
      <h1 className="mt-6 text-3xl font-bold text-zinc-900">
        Checking payment status
      </h1>
      <p className="mt-4 text-sm leading-6 text-zinc-600">
        Please wait while we check for a confirmed payment. Your cart will
        remain available until confirmation is complete.
      </p>
    </PaymentStateShell>
  )
}

function PaymentStateShell({ children }: { children: React.ReactNode }) {
  return (
    <main
      className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 py-16"
      aria-live="polite"
    >
      <div className="w-full max-w-lg rounded-xl border border-zinc-200 bg-white p-8 text-center shadow-xl">
        {children}
      </div>
    </main>
  )
}

function StatusIcon({
  children,
  tone,
}: {
  children: React.ReactNode
  tone: "neutral" | "amber"
}) {
  return (
    <span
      className={
        tone === "amber"
          ? "mx-auto flex size-20 items-center justify-center rounded-full bg-amber-100 text-amber-700"
          : "mx-auto flex size-20 items-center justify-center rounded-full bg-zinc-100 text-zinc-600"
      }
    >
      {children}
    </span>
  )
}

function Reference({ reference }: { reference: string }) {
  return (
    <p className="mt-5 break-all rounded-lg bg-zinc-50 p-3 font-mono text-sm text-zinc-600">
      Reference: {reference}
    </p>
  )
}

function RecoveryActions({
  onCheckAgain,
  canCheckAgain = true,
}: {
  onCheckAgain: () => void
  canCheckAgain?: boolean
}) {
  return (
    <div className="mt-6 grid gap-3 sm:grid-cols-2">
      <Button
        type="button"
        onClick={onCheckAgain}
        disabled={!canCheckAgain}
        className="min-h-11 rounded-lg bg-zinc-900 text-white hover:bg-zinc-700"
      >
        <RefreshCw className="mr-2 size-4" aria-hidden="true" />
        Check Again
      </Button>
      <Link
        href="/"
        className="inline-flex min-h-11 items-center justify-center rounded-lg border border-zinc-200 px-4 text-sm font-semibold text-zinc-700 transition-colors hover:border-zinc-400 hover:text-zinc-900"
      >
        Continue Shopping
      </Link>
    </div>
  )
}
