"use client"

import { useStore } from "zustand"
import { persist } from "zustand/middleware"
import { createStore } from "zustand/vanilla"

import {
  normalizeCartItemsV2,
  normalizeCartUuid,
  migrateCartItemsToV2,
} from "@/lib/cart-model"
import {
  readCurrentCartPrices,
  type CartPriceReader,
  type CartPriceObservation,
} from "@/lib/cart-reconciliation"
import { parsePublicNaira } from "@/lib/public-pricing"
import type { ReviewedVerificationEvidence } from "@/lib/reviewed-checkout"
import {
  createCartPersistOptions,
  createCartPersistStorage,
  CART_STORAGE_KEY,
  CART_PERSISTENCE_VERSION,
  validCartContinuity,
  withCartWriteLock,
  type CartPersistenceController,
  type CartPersistenceHealth,
  type CartPersistenceStatus,
} from "@/lib/cart-storage"
import type { CartItem } from "@/types"

export const MAX_CART_TOTAL_KOBO = BigInt("999999999999")

const MAX_CART_ITEMS = 50
const MAX_CART_QUANTITY = 99

export type CartMutationResult =
  | "applied"
  | "blocked"
  | "invalid"
  | "persistence-failed"
  | "verification-required"

export type CartTotalResult =
  | {
      valid: true
      totalKobo: bigint
      total: number
    }
  | {
      valid: false
      reason:
        | "INVALID_ITEM"
        | "INVALID_PRICE"
        | "INVALID_QUANTITY"
        | "OVER_LIMIT"
        | "UNVERIFIED"
    }

export type CartCheckoutBlockReason =
  | "NOT_HYDRATED"
  | "STORAGE_UNSAFE"
  | "EMPTY_CART"
  | "TOO_MANY_ITEMS"
  | "VARIANT_UNSUPPORTED"
  | "UNKNOWN_KIND"
  | "INVALID_ITEM"
  | "DUPLICATE_PRODUCT"
  | "DUPLICATE_IDENTITY"
  | "INVALID_TOTAL"

export type CartCheckoutEvaluation =
  | {
      eligible: true
      total: Extract<CartTotalResult, { valid: true }>
    }
  | {
      eligible: false
      reason: CartCheckoutBlockReason
      total: CartTotalResult
    }

export interface CartState {
  items: CartItem[]
  cart_continuity_id: string | null
  isCartOpen: boolean
  addItem: (item: CartItem) => CartMutationResult | Promise<CartMutationResult>
  resolveConflictingAddition: (item: CartItem, reader?: CartPriceReader,
    canCommit?: () => boolean) => Promise<CartMutationResult>
  refreshPrices: (reader?: CartPriceReader, force?: boolean) => Promise<"applied" | "unchanged" | "stale" | "failed">
  getReviewedVerification: () => ReviewedVerificationEvidence | null
  cancelPriceRefresh: () => void
  removeItem: (cartLineId: string) => CartMutationResult | Promise<CartMutationResult>
  updateQuantity: (
    cartLineId: string,
    quantity: number
  ) => CartMutationResult | Promise<CartMutationResult>
  clearCart: () => CartMutationResult | Promise<CartMutationResult>
  ensureCartContinuity: () => CartMutationResult | Promise<CartMutationResult>
  totalItems: () => number
  totalPrice: () => CartTotalResult
}

export interface CartVisibilityState {
  isCartOpen: boolean
  setCartOpen: (open: boolean) => void
}

export interface CreateCartStoreOptions {
  controller?: CartPersistenceController
  skipHydration?: boolean
}

const SERVER_PERSISTENCE_HEALTH: CartPersistenceHealth = Object.freeze({
  status: "unchecked",
  operation: "idle",
  diagnostic: null,
  hasStoredValue: null,
  revision: 0,
})

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

// Kept in this store so the read token is captured without importing any
// checkout orchestration. Its shape matches reviewedCartContent's public test.
function reviewedCartContent(items: readonly CartItem[]): string {
  return JSON.stringify(items.map((item) => ({
    kind: item.kind, line: item.cartLineId, product: item.product.id,
    variant: item.kind === "variant" ? item.variant.variant_id : null,
    options: item.kind === "variant" ? item.variant.selected_options.map((option) => [option.axis_id, option.value_id]) : null,
    quantity: item.quantity, unit: item.unit_amount_kobo, price: item.price_status,
    availability: item.availability,
    stock: item.kind === "ordinary" ? item.stock_snapshot : item.variant.stock_snapshot,
  })))
}

function parseUnitAmount(value: unknown): bigint | null {
  return typeof value === "number" && Number.isSafeInteger(value)
    && value > 0 && BigInt(value) <= MAX_CART_TOTAL_KOBO ? BigInt(value) : null
}

export function calculateCartTotal(items: unknown): CartTotalResult {
  if (!Array.isArray(items)) {
    return { valid: false, reason: "INVALID_ITEM" }
  }

  let totalKobo = BigInt(0)
  let unverified = false

  for (const candidate of items) {
    if (
      !isRecord(candidate) ||
      (candidate.kind !== "ordinary" && candidate.kind !== "variant") ||
      !isRecord(candidate.product)
    ) {
      return { valid: false, reason: "INVALID_ITEM" }
    }

    const unitPriceKobo = parseUnitAmount(candidate.unit_amount_kobo)
    if (unitPriceKobo === null) {
      return { valid: false, reason: "INVALID_PRICE" }
    }

    if (
      typeof candidate.quantity !== "number" ||
      !Number.isSafeInteger(candidate.quantity) ||
      candidate.quantity < 1 ||
      candidate.quantity > MAX_CART_QUANTITY
    ) {
      return { valid: false, reason: "INVALID_QUANTITY" }
    }

    const lineTotalKobo = unitPriceKobo * BigInt(candidate.quantity)
    if (lineTotalKobo > MAX_CART_TOTAL_KOBO) {
      return { valid: false, reason: "OVER_LIMIT" }
    }

    totalKobo += lineTotalKobo
    if (totalKobo > MAX_CART_TOTAL_KOBO) {
      return { valid: false, reason: "OVER_LIMIT" }
    }
    const stock = candidate.kind === "ordinary" ? candidate.stock_snapshot
      : isRecord(candidate.variant) ? candidate.variant.stock_snapshot : null
    if (candidate.price_status !== "current" || candidate.availability === "unavailable"
      || candidate.availability === "sold_out" || candidate.availability === "retry"
      || typeof stock !== "number" || !Number.isSafeInteger(stock)
      || candidate.quantity > stock) {
      unverified = true
    }
  }

  if (unverified) return { valid: false, reason: "UNVERIFIED" }

  return {
    valid: true,
    totalKobo,
    total: Number(totalKobo) / 100,
  }
}

/** Last-known cart sum is an estimate unless every line has current evidence. */
export function estimateCartTotal(items: readonly CartItem[]): { totalKobo: bigint; complete: boolean } {
  let totalKobo = BigInt(0)
  for (const item of items) {
    const unit = parseUnitAmount(item.unit_amount_kobo)
    if (unit === null) return { totalKobo, complete: false }
    totalKobo += unit * BigInt(item.quantity)
    if (totalKobo > BigInt(Number.MAX_SAFE_INTEGER)) {
      return { totalKobo, complete: false }
    }
  }
  return { totalKobo, complete: true }
}

export function evaluateOrdinaryCartCheckout(
  items: unknown,
  hasHydrated: boolean,
  persistenceStatus: CartPersistenceStatus,
  variantCheckoutEnabled = false
): CartCheckoutEvaluation {
  const total = calculateCartTotal(items)

  if (!hasHydrated) {
    return { eligible: false, reason: "NOT_HYDRATED", total }
  }

  if (persistenceStatus !== "healthy") {
    return { eligible: false, reason: "STORAGE_UNSAFE", total }
  }

  if (!Array.isArray(items) || items.length === 0) {
    return { eligible: false, reason: "EMPTY_CART", total }
  }

  if (items.length > MAX_CART_ITEMS) {
    return { eligible: false, reason: "TOO_MANY_ITEMS", total }
  }

  const identityKeys = new Set<string>()

  for (const candidate of items) {
    if (!isRecord(candidate)) {
      return { eligible: false, reason: "UNKNOWN_KIND", total }
    }

    if (candidate.kind === "variant" && !variantCheckoutEnabled) {
      return { eligible: false, reason: "VARIANT_UNSUPPORTED", total }
    }

    if (candidate.kind !== "ordinary" && candidate.kind !== "variant") {
      return { eligible: false, reason: "UNKNOWN_KIND", total }
    }

    const normalized = normalizeCartItemsV2([candidate])
    const item = normalized[0]
    const candidateProduct = isRecord(candidate.product)
      ? candidate.product
      : null
    const productId = candidateProduct
      ? normalizeCartUuid(candidateProduct.id)
      : null

    if (
      normalized.length !== 1 ||
      !item ||
      item.kind !== candidate.kind ||
      !productId ||
      candidateProduct?.id !== productId ||
      candidate.cartLineId !== item.cartLineId ||
      candidate.quantity !== item.quantity
    ) {
      return { eligible: false, reason: "INVALID_ITEM", total }
    }

    const identityKey = item.kind === "variant"
      ? item.cartLineId
      : `ordinary:${productId}`
    if (identityKeys.has(identityKey)) {
      return {
        eligible: false,
        reason: item.kind === "variant" ? "DUPLICATE_IDENTITY" : "DUPLICATE_PRODUCT",
        total,
      }
    }
    identityKeys.add(identityKey)
  }

  if (!total.valid) {
    return { eligible: false, reason: "INVALID_TOTAL", total }
  }
  // Structural entry eligibility; fresh reviewed evidence is checked at Pay.
  return { eligible: true, total }
}

export function cartCheckoutBlockMessage(
  reason: CartCheckoutBlockReason
): string {
  switch (reason) {
    case "NOT_HYDRATED":
      return "Your saved cart is still loading. Please wait a moment."
    case "STORAGE_UNSAFE":
      return "Checkout is unavailable until this cart can be stored safely."
    case "VARIANT_UNSUPPORTED":
      return "Products with selected options cannot be purchased yet. Remove them to continue."
    case "INVALID_TOTAL":
      return "The cart total cannot be processed safely. Review your cart before checkout."
    case "EMPTY_CART":
      return "Add at least one product before checkout."
    default:
      return "Review the products and quantities in your cart before checkout."
  }
}

export function cartPersistenceMessage(
  hasHydrated: boolean,
  status: CartPersistenceStatus
): string | null {
  if (!hasHydrated || status === "unchecked") {
    return "Your saved cart is still loading."
  }
  if (status === "incompatible") {
    return "This saved cart was created by a newer version of Marketa. Its data is protected, so changes and checkout are disabled."
  }
  if (status === "unavailable") {
    return "Cart storage is unavailable. Changes and checkout are disabled to protect your saved cart."
  }
  if (status === "corrupt") {
    return "Some saved cart data could not be read. Add, update, or clear the cart to repair it before checkout."
  }
  return null
}

function persistenceAllowsMutation(
  controller: CartPersistenceController,
  hasHydrated: () => boolean
): boolean {
  if (!hasHydrated()) return false
  const status = controller.health.getSnapshot().status
  return status === "healthy" || status === "corrupt"
}

function persistenceAllowsAutomaticRefresh(
  controller: CartPersistenceController,
  hasHydrated: () => boolean
): boolean {
  if (!hasHydrated() || controller.health.getSnapshot().status !== "healthy") return false
  // Recheck the raw record after the public read. Another tab may have changed
  // it while the request was in flight; automatic work has no repair authority.
  controller.storage.getItem(CART_STORAGE_KEY)
  return controller.health.getSnapshot().status === "healthy"
}

function resultAfterMutation(
  controller: CartPersistenceController
): CartMutationResult {
  return controller.health.getSnapshot().status === "healthy"
    ? "applied"
    : "persistence-failed"
}

export function createCartStore({
  controller = createCartPersistStorage(),
  skipHydration = true,
}: CreateCartStoreOptions = {}) {
  let hasHydrated = () => false
  let generation = 0
  let cartMutationGeneration = 0
  let readSerial = 0
  let hydratedRepairEvidence: string | null = null
  let reviewedVerification: ReviewedVerificationEvidence | null = null
  let inFlight: Promise<"applied" | "unchanged" | "stale" | "failed"> | null = null
  let reviewedRevision = 0
  const reviewedListeners = new Set<() => void>()
  function notifyReviewedVerification() {
    reviewedRevision += 1
    reviewedListeners.forEach((listener) => listener())
  }

  function isValidProspective(items: CartItem[]): boolean {
    return items.length <= MAX_CART_ITEMS && calculateCartTotal(items).valid
  }

  function sameVariantIdentity(left: CartItem, right: CartItem): boolean {
    return left.kind === right.kind && (left.kind !== "variant" ||
      (right.kind === "variant" &&
        left.variant.variant_mode === right.variant.variant_mode &&
        left.variant.selected_options.length === right.variant.selected_options.length &&
        left.variant.selected_options.every((option, index) =>
          option.axis_id === right.variant.selected_options[index]?.axis_id &&
          option.value_id === right.variant.selected_options[index]?.value_id)))
  }

  function applyObservation(item: CartItem, observation: CartPriceObservation): CartItem {
    if (observation.status === "current") {
      const oldPrice = item.unit_amount_kobo
      const changed = oldPrice !== null && oldPrice !== observation.unit_amount_kobo
      const stock = observation.stock
      return {
        ...item,
        unit_amount_kobo: observation.unit_amount_kobo,
        price_status: "current",
        availability: stock < item.quantity ? "low_stock" : "available",
        ...(item.kind === "ordinary"
          ? { stock_snapshot: stock } : { variant: { ...item.variant, stock_snapshot: stock } }),
        price_change_from_kobo: changed ? oldPrice : undefined,
      } as CartItem
    }
    return {
      ...item,
      price_status: observation.status === "retry" ? "unverified" : "unavailable",
      availability: observation.status === "sold_out" ? "sold_out"
        : observation.status === "retry" ? "retry" : "unavailable",
      price_change_from_kobo: undefined,
      ...(observation.stock === undefined ? {} : item.kind === "ordinary"
        ? { stock_snapshot: observation.stock }
        : { variant: { ...item.variant, stock_snapshot: observation.stock } }),
    } as CartItem
  }

  function sameItems(left: CartItem[], right: CartItem[]): boolean {
    return JSON.stringify(left) === JSON.stringify(right)
  }

  function identityContent(items: readonly CartItem[]): string {
    return JSON.stringify(items.map((item) => [item.kind, item.cartLineId,
      item.product.id, item.kind === "variant" ? item.variant.variant_id : null,
      item.kind === "variant" ? item.variant.selected_options.map((option) =>
        [option.axis_id, option.value_id]) : null, item.quantity]))
  }

  function persistedCart(): { items: CartItem[]; cart_continuity_id: string | null } | null {
    const stored = controller.storage.getItem(CART_STORAGE_KEY)
    if (stored && "then" in stored) return null
    const envelope = stored as { version: number; state: unknown } | null
    if (controller.health.getSnapshot().status !== "healthy") return null
    if (!envelope) return { items: [], cart_continuity_id: null }
    if (envelope.version < 0 || envelope.version > CART_PERSISTENCE_VERSION ||
      !envelope.state || typeof envelope.state !== "object") return null
    const state = envelope.state as { items?: unknown; cart_continuity_id?: unknown }
    if (!Array.isArray(state.items)) return null
    const items = envelope.version < 2
      ? migrateCartItemsToV2(state.items, envelope.version as 0 | 1)
      : normalizeCartItemsV2(state.items, true)
    if (items.length !== state.items.length) return null
    const id = envelope.version === CART_PERSISTENCE_VERSION
      ? state.cart_continuity_id : null
    if (id !== null && !validCartContinuity(id)) return null
    return { items, cart_continuity_id: id as string | null }
  }

  function baselineCurrent(): boolean {
    const persisted = persistedCart()
    return !!persisted && persisted.cart_continuity_id === store.getState().cart_continuity_id &&
      identityContent(persisted.items) === identityContent(store.getState().items)
  }

  function runCartWrite(action: () => CartMutationResult): CartMutationResult | Promise<CartMutationResult> {
    // Node's isolated store fixtures have no browser peers. Browser writes
    // require the same exclusive lock used by confirmed cleanup.
    if (typeof window === "undefined") return action()
    return withCartWriteLock(action).then((result) =>
      result.status === "acquired" ? result.value : "blocked")
  }

  function commitDeliberateUnlocked(
    items: CartItem[], expectedRepairEvidence?: string
  ): CartMutationResult {
    generation += 1
    cartMutationGeneration += 1
    reviewedVerification = null
    notifyReviewedVerification()
    controller.authorizeDeliberateMutation(expectedRepairEvidence)
    store.setState({ items, cart_continuity_id: crypto.randomUUID() })
    return resultAfterMutation(controller)
  }

  function commitDeliberate(
    items: CartItem[],
    expectedRepairEvidence = controller.health.getSnapshot().status === "corrupt"
      ? hydratedRepairEvidence : null
  ): CartMutationResult | Promise<CartMutationResult> {
    const expectedGeneration = generation
    return runCartWrite(() => {
      if (generation !== expectedGeneration) return "blocked"
      if (expectedRepairEvidence !== null &&
        !controller.repairEvidenceIsCurrent(expectedRepairEvidence)) {
        if (controller.health.getSnapshot().status !== "unavailable" &&
          controller.health.getSnapshot().status !== "incompatible") {
          void store.persist.rehydrate()
        }
        return "blocked"
      }
      if (controller.health.getSnapshot().status === "corrupt" &&
        expectedRepairEvidence === null) return "blocked"
      if (controller.health.getSnapshot().status === "healthy" && !baselineCurrent()) {
        void store.persist.rehydrate()
        return "blocked"
      }
      if (!persistenceAllowsMutation(controller, hasHydrated)) return "blocked"
      return commitDeliberateUnlocked(items, expectedRepairEvidence ?? undefined)
    })
  }

  function commitMetadata(items: CartItem[]): CartMutationResult | Promise<CartMutationResult> {
    const expectedGeneration = generation
    return runCartWrite(() => {
      if (generation !== expectedGeneration ||
        !persistenceAllowsAutomaticRefresh(controller, hasHydrated) ||
        !baselineCurrent()) return "blocked"
      generation += 1
      store.setState({ items })
      return resultAfterMutation(controller)
    })
  }

  const store = createStore<CartState>()(
    persist(
      (set, get) => ({
        items: [],
        cart_continuity_id: null,
        isCartOpen: false,
        ensureCartContinuity: () => {
          if (!hasHydrated() || controller.health.getSnapshot().status !== "healthy") return "blocked"
          return runCartWrite(() => {
            if (!baselineCurrent()) return "blocked"
            if (get().cart_continuity_id) return "applied"
            return commitDeliberateUnlocked(get().items)
          })
        },
        getReviewedVerification: () => {
          const evidence = reviewedVerification
          return evidence && evidence.cart_content === reviewedCartContent(get().items)
            && controller.health.getSnapshot().status === "healthy"
            && hasHydrated() && readSerial === evidence.serial ? { ...evidence } : null
        },
        addItem: (input) => {
          if (!persistenceAllowsMutation(controller, hasHydrated)) {
            return "blocked"
          }

          const normalized = normalizeCartItemsV2([input])
          const item = normalized[0]
          if (!item || normalized.length !== 1 || item.unit_amount_kobo !== input.unit_amount_kobo
            || item.price_status !== "current" || item.quantity !== input.quantity
            || parsePublicNaira(item.product.price) === null
            || (item.kind === "ordinary" && item.unit_amount_kobo !== parsePublicNaira(item.product.price))
            || item.quantity > (item.kind === "ordinary" ? item.stock_snapshot : item.variant.stock_snapshot)
            || !calculateCartTotal([item]).valid) return "invalid"
          const current = get().items
          const existing = current.find((candidate) => candidate.cartLineId === item.cartLineId)
          if (existing && !sameVariantIdentity(existing, item)) return "invalid"
          if (existing && (existing.unit_amount_kobo !== item.unit_amount_kobo
            || existing.price_status !== "current"
            || (existing.availability !== undefined && existing.availability !== "available")
            || (existing.kind === "ordinary" && item.kind === "ordinary"
              ? existing.stock_snapshot !== item.stock_snapshot
              : existing.kind === "variant" && item.kind === "variant"
                ? existing.variant.stock_snapshot !== item.variant.stock_snapshot : true))) {
            return "verification-required"
          }
          const merged = existing ? { ...existing,
            quantity: existing.quantity + item.quantity } : item
          if (merged.quantity > MAX_CART_QUANTITY
            || merged.quantity > (merged.kind === "ordinary" ? merged.stock_snapshot : merged.variant.stock_snapshot)) return "invalid"
          const next = existing ? current.map((candidate) =>
            candidate.cartLineId === item.cartLineId ? merged : candidate) : [...current, item]
          if (!isValidProspective(next)) return "invalid"
          return commitDeliberate(next)
        },
        resolveConflictingAddition: async (input, reader = readCurrentCartPrices,
          canCommit = () => true) => {
          if (!persistenceAllowsMutation(controller, hasHydrated)) return "blocked"
          if (!canCommit()) return "verification-required"
          const startStorageStatus = controller.health.getSnapshot().status
          const startRepairEvidence = startStorageStatus === "corrupt"
            ? hydratedRepairEvidence : null
          const item = normalizeCartItemsV2([input])[0]
          if (!item || item.unit_amount_kobo === null || item.price_status !== "current"
            || item.quantity !== input.quantity) return "invalid"
          const start = generation
          const serial = ++readSerial
          reviewedVerification = null
          notifyReviewedVerification()
          inFlight = null
          let observation: CartPriceObservation | undefined
          try {
            observation = (await reader([item])).get(item.cartLineId)
          } catch {
            return "verification-required"
          }
          controller.storage.getItem(CART_STORAGE_KEY)
          const currentStorageStatus = controller.health.getSnapshot().status
          if (startStorageStatus === "healthy" && currentStorageStatus !== "healthy") {
            return "verification-required"
          }
          if (start !== generation || serial !== readSerial || !canCommit()
            || !persistenceAllowsMutation(controller, hasHydrated)
            || observation?.status !== "current") return "verification-required"
          const current = get().items
          const existing = current.find((candidate) => candidate.cartLineId === item.cartLineId)
          if (!existing || !sameVariantIdentity(existing, item)) return "verification-required"
          const priceOnly = applyObservation(existing, observation)
          const merged = { ...priceOnly, quantity: existing.quantity + item.quantity }
          if (merged.quantity > MAX_CART_QUANTITY || merged.quantity > observation.stock
            || !isValidProspective(current.map((candidate) =>
              candidate.cartLineId === item.cartLineId ? merged : candidate))) {
            if (!sameItems([existing], [priceOnly])) {
              if (await commitMetadata(current.map((candidate) =>
                candidate.cartLineId === item.cartLineId ? priceOnly : candidate)) !== "applied") return "persistence-failed"
            }
            return "invalid"
          }
           return await commitDeliberate(current.map((candidate) =>
            candidate.cartLineId === item.cartLineId ? merged : candidate), startRepairEvidence)
        },
        refreshPrices: (reader = readCurrentCartPrices, force = false) => {
          if (!force && inFlight) return inFlight
          if (!persistenceAllowsAutomaticRefresh(controller, hasHydrated)) {
            readSerial += 1
            reviewedVerification = null
            notifyReviewedVerification()
            return Promise.resolve("failed")
          }
          const start = generation
          const serial = ++readSerial
          reviewedVerification = null
          notifyReviewedVerification()
          const snapshot = get().items
          if (snapshot.length === 0) return Promise.resolve("unchanged")
          const run = (async (): Promise<"applied" | "unchanged" | "stale" | "failed"> => {
            let observations: Map<string, CartPriceObservation>
            try {
              observations = await reader(snapshot)
            } catch {
              observations = new Map(snapshot.map((item) =>
                [item.cartLineId, { status: "retry" as const }]))
            }
            const apply = (): "applied" | "unchanged" | "stale" | "failed" => {
            if (serial !== readSerial || start !== generation
              || !persistenceAllowsAutomaticRefresh(controller, hasHydrated) ||
              !baselineCurrent()) return "stale"
            const current = get().items
            if (current.length !== snapshot.length ||
              current.some((item, index) => item.cartLineId !== snapshot[index]?.cartLineId)) return "stale"
            const next = current.map((item) =>
              applyObservation(item, observations.get(item.cartLineId) ?? { status: "retry" }))
            const allCurrent = next.every((item) => {
              const observed = observations.get(item.cartLineId)
              return observed?.status === "current" && observed.stock >= item.quantity
                && item.price_status === "current" && item.availability === "available"
            })
            if (sameItems(current, next)) {
              if (allCurrent && calculateCartTotal(next).valid) reviewedVerification = {
                serial, cart_content: reviewedCartContent(next),
              }
              notifyReviewedVerification()
              return "unchanged"
            }
            generation += 1
            set({ items: next })
            if (resultAfterMutation(controller) !== "applied") return "failed"
            if (allCurrent && calculateCartTotal(next).valid) reviewedVerification = {
              serial, cart_content: reviewedCartContent(next),
            }
            notifyReviewedVerification()
            return "applied"
            }
            if (typeof window === "undefined") return apply()
            const coordinated = await withCartWriteLock(apply)
            return coordinated.status === "acquired" ? coordinated.value : "stale"
          })()
          inFlight = run
          void run.finally(() => { if (inFlight === run) inFlight = null })
          return run
        },
        cancelPriceRefresh: () => { readSerial += 1; inFlight = null; reviewedVerification = null; notifyReviewedVerification() },
        removeItem: (cartLineId) => {
          if (!persistenceAllowsMutation(controller, hasHydrated)) {
            return "blocked"
          }
          if (typeof cartLineId !== "string" || cartLineId.length === 0) {
            return "invalid"
          }

          const currentItems = get().items
          const items = currentItems.filter(
            (item) => item.cartLineId !== cartLineId
          )
          if (items.length === currentItems.length) return "invalid"

          return commitDeliberate(items)
        },
        updateQuantity: (cartLineId, quantity) => {
          if (!persistenceAllowsMutation(controller, hasHydrated)) {
            return "blocked"
          }
          if (
            typeof cartLineId !== "string" ||
            cartLineId.length === 0 ||
            !Number.isSafeInteger(quantity)
          ) {
            return "invalid"
          }

          const currentItems = get().items
          if (!currentItems.some((item) => item.cartLineId === cartLineId)) {
            return "invalid"
          }

          if (quantity <= 0) {
            return commitDeliberate(currentItems.filter(
              (item) => item.cartLineId !== cartLineId
            ))
          } else {
            if (quantity > MAX_CART_QUANTITY) return "invalid"
            const nextQuantity = quantity
            const target = currentItems.find(
              (item) => item.cartLineId === cartLineId
            )
            if (!target || (nextQuantity > target.quantity
              && nextQuantity > (target.kind === "ordinary"
                ? target.stock_snapshot : target.variant.stock_snapshot))) {
              return "invalid"
            }
            const next = currentItems.map((item) =>
              item.cartLineId === cartLineId ? { ...item, quantity: nextQuantity,
                availability: item.price_status === "current" && item.availability === "low_stock"
                  && nextQuantity <= (item.kind === "ordinary" ? item.stock_snapshot : item.variant.stock_snapshot)
                  ? "available" as const : item.availability } : item)
            if (nextQuantity > target.quantity && !isValidProspective(next)) return "invalid"
            if (nextQuantity === target.quantity)
              return baselineCurrent() ? "applied" : "blocked"
            return commitDeliberate(next)
          }

          return "invalid"
        },
        clearCart: () => {
          if (!persistenceAllowsMutation(controller, hasHydrated)) {
            return "blocked"
          }
          if (get().items.length === 0 &&
            controller.health.getSnapshot().status === "healthy")
            return baselineCurrent() ? "applied" : "blocked"
          return commitDeliberate([])
        },
        totalItems: () =>
          get().items.reduce((total, item) => total + item.quantity, 0),
        totalPrice: () => calculateCartTotal(get().items),
      }),
      {
        ...createCartPersistOptions<CartState>(controller.storage),
        skipHydration,
      }
    )
  )

  hasHydrated = () => store.persist.hasHydrated()
  controller.health.subscribe(() => {
    if (controller.health.getSnapshot().status !== "healthy" && reviewedVerification !== null) {
      readSerial += 1
      reviewedVerification = null
      notifyReviewedVerification()
    }
  })
  store.persist.onHydrate(() => {
    generation += 1
    cartMutationGeneration += 1
    readSerial += 1
    hydratedRepairEvidence = null
    inFlight = null
    reviewedVerification = null
    notifyReviewedVerification()
  })
  store.persist.onFinishHydration(() => {
    generation += 1
    cartMutationGeneration += 1
    readSerial += 1
    hydratedRepairEvidence = controller.health.getSnapshot().status === "corrupt"
      ? controller.observedRepairEvidence() : null
    inFlight = null
    reviewedVerification = null
    notifyReviewedVerification()
  })
  return Object.assign(store, {
    subscribeReviewedVerification(listener: () => void) {
      reviewedListeners.add(listener)
      return () => reviewedListeners.delete(listener)
    },
    getReviewedVerificationRevision: () => reviewedRevision,
    getCartMutationGeneration: () => cartMutationGeneration,
    readPersistedCartContinuity: () => persistedCart(),
    clearCartUnderWriteLock: (expectedId: string): CartMutationResult => {
      const persisted = persistedCart()
      if (!hasHydrated() || !persisted || !validCartContinuity(expectedId) ||
        persisted.cart_continuity_id !== expectedId ||
        store.getState().cart_continuity_id !== expectedId ||
        identityContent(persisted.items) !== identityContent(store.getState().items)) return "blocked"
      if (persisted.items.length === 0) return "blocked"
      const result = commitDeliberateUnlocked([])
      const after = persistedCart()
      return result === "applied" && after && after.items.length === 0 &&
        after.cart_continuity_id === store.getState().cart_continuity_id
        ? "applied" : "persistence-failed"
    },
    readCartForAutomaticCleanup: (): CartItem[] | null => {
      if (!hasHydrated() || controller.health.getSnapshot().status !== "healthy") return null
      // This controller's adapter is synchronous; fail closed if a caller
      // supplies a different asynchronous PersistStorage implementation.
      const stored = controller.storage.getItem(CART_STORAGE_KEY)
      if (stored && "then" in stored) return null
      const persisted = stored as { version: number; state: unknown } | null
      if (controller.health.getSnapshot().status !== "healthy" ||
        !persisted || persisted.version !== CART_PERSISTENCE_VERSION ||
        !persisted.state || typeof persisted.state !== "object" ||
        !Array.isArray((persisted.state as { items?: unknown }).items)) return null
      return normalizeCartItemsV2((persisted.state as { items: unknown[] }).items, true)
    },
  })
}

export const cartPersistenceController = createCartPersistStorage()
const activeCartStore = createCartStore({
  controller: cartPersistenceController,
  skipHydration: true,
})

export function createCartVisibilityStore() {
  return createStore<CartVisibilityState>()((set) => ({
    isCartOpen: false,
    setCartOpen: (open) => set({ isCartOpen: open }),
  }))
}

const activeCartVisibilityStore = createCartVisibilityStore()

type ActiveCartStore = typeof activeCartStore
type UseCartStore = {
  <T>(selector: (state: CartState) => T): T
} & ActiveCartStore

export const useCartStore: UseCartStore = Object.assign(
  <T>(selector: (state: CartState) => T) =>
    useStore(activeCartStore, selector),
  activeCartStore
)

type ActiveCartVisibilityStore = typeof activeCartVisibilityStore
type UseCartVisibilityStore = {
  <T>(selector: (state: CartVisibilityState) => T): T
} & ActiveCartVisibilityStore

export const useCartVisibilityStore: UseCartVisibilityStore = Object.assign(
  <T>(selector: (state: CartVisibilityState) => T) =>
    useStore(activeCartVisibilityStore, selector),
  activeCartVisibilityStore
)

export function subscribeToCartHydration(onStoreChange: () => void) {
  const unsubscribeHydrate = useCartStore.persist.onHydrate(onStoreChange)
  const unsubscribeFinish =
    useCartStore.persist.onFinishHydration(onStoreChange)
  return () => {
    unsubscribeHydrate()
    unsubscribeFinish()
  }
}

export function getCartHydrationSnapshot(): boolean {
  return useCartStore.persist.hasHydrated()
}

export function getServerCartHydrationSnapshot(): boolean {
  return false
}

export function subscribeToCartPersistence(onStoreChange: () => void) {
  return cartPersistenceController.health.subscribe(onStoreChange)
}

export function getCartPersistenceSnapshot(): CartPersistenceHealth {
  return cartPersistenceController.health.getSnapshot()
}

export function getServerCartPersistenceSnapshot(): CartPersistenceHealth {
  return SERVER_PERSISTENCE_HEALTH
}

export function subscribeToReviewedVerification(onStoreChange: () => void) {
  return useCartStore.subscribeReviewedVerification(onStoreChange)
}

export function getReviewedVerificationRevision(): number {
  return useCartStore.getReviewedVerificationRevision()
}

export function getServerReviewedVerificationRevision(): number {
  return 0
}

if (typeof window !== "undefined") {
  void Promise.resolve(useCartStore.persist.rehydrate()).catch(() => {
    // The storage controller exposes read failures through its health store.
  })
  window.addEventListener?.("storage", (event) => {
    if (event.key !== CART_STORAGE_KEY) return
    useCartStore.getState().cancelPriceRefresh()
    void Promise.resolve(useCartStore.persist.rehydrate()).catch(() => {
      // A later deliberate action can recheck storage health.
    })
  })
}
