import { normalizeCartUuid, validCartContinuity } from "@/lib/cart-model"
import { allowedPaystackAuthorizationUrl } from "@/lib/paystack-destination"
import { CHECKOUT_ATTEMPT_STORAGE_KEY, PENDING_CHECKOUT_STORAGE_KEY, isPaymentReference } from "@/lib/payment-recovery"
import {
  buildReviewedCheckoutPayload, canonicalReviewedItems, createLocalReviewedRequestIdentity,
  normalizeReviewedShipping, validateReviewedRequestItems, type ReviewedCheckoutSnapshot,
} from "@/lib/reviewed-checkout"
import type { CheckoutErrorCode, ReviewedCheckoutPayload, ReviewedCheckoutRequestItem } from "@/types"

export const REVIEWED_RECOVERY_KEY = "marketa-reviewed-checkout-attempt"
export const REVIEWED_RECOVERY_VERSION = 1

export interface RecoveryStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface ReviewedInitializedEvidence {
  order_id: string
  reference: string
  authorization_url: string
  reused: boolean
  total_amount_kobo: number
}

export type ReviewedCleanupDisposition = "pending" | "started" | "completed" | "retained" | "uncertain"

export type ReviewedRecoveryRecord = {
  version: 1
  mode: "reviewed_v1"
  account_id: string
  checkout_attempt_id: string
  created_at: string
  local_request_identity: string
  identity_only_cart_fingerprint: string
  cart_continuity_id?: string
  shipping_address: ReviewedCheckoutPayload["shipping_address"]
  items: ReviewedCheckoutRequestItem[]
  expected_total_amount_kobo: number
} & (
  | { state: "prepared" | "submitted" | "rejected" }
  | { state: "initialized"; outcome: ReviewedInitializedEvidence }
  | { state: "confirmed"; order_id: string; reference: string;
      cleanup?: { status: ReviewedCleanupDisposition } }
)

export type ReviewedRecoveryRead =
  | { status: "missing" }
  | { status: "valid"; record: ReviewedRecoveryRecord; raw: string }
  | { status: "unsupported" | "malformed" | "storage_unavailable" }

export type LegacyRecoveryRead =
  | { status: "none" }
  | { status: "attempt_only"; ownership: "unknown" }
  | { status: "order_reference"; ownership: "unknown" }
  | { status: "malformed" | "storage_unavailable" }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function hasExactKeys(value: Record<string, unknown>, keys: string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key))
}

function canonicalTimestamp(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString() === value
}

function validAuthorizationUrl(value: unknown): value is string {
  if (typeof value !== "string" || value !== value.trim() || value.length > 2048 || /[\u0000-\u001f\u007f]/.test(value)) return false
  try {
    const url = new URL(value)
    return url.protocol === "https:" && !!url.hostname && !url.username && !url.password &&
      url.href === value && !url.hostname.endsWith(".")
  } catch { return false }
}

/** Matches the existing identity-only cleanup serialization; reviewed money is excluded. */
export function reviewedCleanupFingerprint(items: readonly ReviewedCheckoutRequestItem[]): string {
  return JSON.stringify(canonicalReviewedItems(items).map((item) => ({
    product_id: item.product_id,
    ...("product_variant_id" in item ? { product_variant_id: item.product_variant_id } : {}),
    quantity: item.quantity,
  })))
}

export function validateReviewedRecoveryRecord(value: unknown): ReviewedRecoveryRecord | null {
  if (!isRecord(value) || value.version !== REVIEWED_RECOVERY_VERSION || value.mode !== "reviewed_v1") return null
  const baseKeys = ["version", "mode", "account_id", "checkout_attempt_id", "created_at",
    "local_request_identity", "identity_only_cart_fingerprint", "shipping_address", "items",
    "expected_total_amount_kobo", "state",
    ...(Object.hasOwn(value, "cart_continuity_id") ? ["cart_continuity_id"] : [])]
  const state = value.state
  const keys = state === "initialized" ? [...baseKeys, "outcome"]
    : state === "confirmed" ? [...baseKeys, "order_id", "reference",
      ...(Object.hasOwn(value, "cleanup") ? ["cleanup"] : [])] : baseKeys
  if (!["prepared", "submitted", "initialized", "confirmed", "rejected"].includes(state as string)
    || !hasExactKeys(value, keys)) return null
  const accountId = normalizeCartUuid(value.account_id)
  const attemptId = normalizeCartUuid(value.checkout_attempt_id)
  const shipping = normalizeReviewedShipping(value.shipping_address)
  const parsed = validateReviewedRequestItems(value.items)
  if (!accountId || accountId !== value.account_id || !attemptId || attemptId !== value.checkout_attempt_id ||
    !canonicalTimestamp(value.created_at) || !shipping ||
    JSON.stringify(shipping) !== JSON.stringify(value.shipping_address) || !parsed ||
    JSON.stringify(parsed.items) !== JSON.stringify(value.items) ||
    value.expected_total_amount_kobo !== parsed.total ||
    value.identity_only_cart_fingerprint !== reviewedCleanupFingerprint(parsed.items) ||
    (Object.hasOwn(value, "cart_continuity_id") &&
      !validCartContinuity(value.cart_continuity_id)) ||
    value.local_request_identity !== createLocalReviewedRequestIdentity(accountId, shipping, parsed.items)) return null
  if (state === "initialized") {
    const outcome = value.outcome
    if (!isRecord(outcome) || !hasExactKeys(outcome, ["order_id", "reference", "authorization_url", "reused", "total_amount_kobo"]) ||
      !normalizeCartUuid(outcome.order_id) || outcome.order_id !== normalizeCartUuid(outcome.order_id) ||
      typeof outcome.reference !== "string" || !isPaymentReference(outcome.reference) ||
      !validAuthorizationUrl(outcome.authorization_url) || typeof outcome.reused !== "boolean" ||
      outcome.total_amount_kobo !== parsed.total) return null
  }
  if (state === "confirmed" && (!normalizeCartUuid(value.order_id) || value.order_id !== normalizeCartUuid(value.order_id) ||
    typeof value.reference !== "string" || !isPaymentReference(value.reference) ||
    (Object.hasOwn(value, "cleanup") && (!isRecord(value.cleanup) ||
      !hasExactKeys(value.cleanup, ["status"]) ||
      !["pending", "started", "completed", "retained", "uncertain"].includes(value.cleanup.status as string))))) return null
  return value as ReviewedRecoveryRecord
}

export function readReviewedRecovery(storage: RecoveryStorage): ReviewedRecoveryRead {
  let raw: string | null
  try { raw = storage.getItem(REVIEWED_RECOVERY_KEY) } catch { return { status: "storage_unavailable" } }
  if (raw === null) return { status: "missing" }
  let value: unknown
  try { value = JSON.parse(raw) } catch { return { status: "malformed" } }
  if (isRecord(value) && Number.isSafeInteger(value.version) && (value.version as number) > REVIEWED_RECOVERY_VERSION) return { status: "unsupported" }
  const record = validateReviewedRecoveryRecord(value)
  return record ? { status: "valid", record, raw } : { status: "malformed" }
}

/** UI-safe projection: never return another account's saved request details. */
export function readReviewedRecoveryForAccount(storage: RecoveryStorage,
  verifiedAccountId: unknown): ReviewedRecoveryRead | { status: "account_mismatch" } {
  const account = normalizeCartUuid(verifiedAccountId)
  if (!account) return { status: "account_mismatch" }
  const result = readReviewedRecovery(storage)
  return result.status === "valid" && result.record.account_id !== account
    ? { status: "account_mismatch" } : result
}

/** Legacy evidence is classified only. Its bytes and unknown owner are preserved. */
export function readLegacyRecovery(storage: RecoveryStorage): LegacyRecoveryRead {
  let attempt: string | null
  let pending: string | null
  try {
    attempt = storage.getItem(CHECKOUT_ATTEMPT_STORAGE_KEY)
    pending = storage.getItem(PENDING_CHECKOUT_STORAGE_KEY)
  } catch { return { status: "storage_unavailable" } }
  if (attempt === null && pending === null) return { status: "none" }
  try {
    if (attempt !== null) {
      const value: unknown = JSON.parse(attempt)
      if (!isRecord(value) || !normalizeCartUuid(value.checkout_attempt_id) ||
        typeof value.cart_fingerprint !== "string" || !canonicalTimestamp(value.created_at)) return { status: "malformed" }
    }
    if (pending !== null) {
      const value: unknown = JSON.parse(pending)
      if (!isRecord(value) || !normalizeCartUuid(value.order_id) ||
        typeof value.reference !== "string" || !isPaymentReference(value.reference) ||
        typeof value.cart_fingerprint !== "string" || !canonicalTimestamp(value.created_at)) return { status: "malformed" }
    }
  } catch { return { status: "malformed" } }
  return pending !== null ? { status: "order_reference", ownership: "unknown" }
    : { status: "attempt_only", ownership: "unknown" }
}

/** Historical pending evidence has unknown owner; use only for read-only status. */
export function readLegacyOrderReference(storage: RecoveryStorage):
  { order_id: string; reference: string } | null {
  if (readLegacyRecovery(storage).status !== "order_reference") return null
  try {
    const raw = storage.getItem(PENDING_CHECKOUT_STORAGE_KEY)
    if (raw === null) return null
    const value: unknown = JSON.parse(raw)
    if (!isRecord(value) || typeof value.order_id !== "string" ||
      typeof value.reference !== "string" || !normalizeCartUuid(value.order_id) ||
      !isPaymentReference(value.reference)) return null
    return { order_id: value.order_id, reference: value.reference }
  } catch { return null }
}

export type PreparationOutcome =
  | { status: "prepared"; record: ReviewedRecoveryRecord; request: ReviewedCheckoutPayload }
  | { status: "recovery_required" | "account_mismatch" | "legacy_recovery_required" | "storage_unavailable" | "invalid_snapshot" }

/** A successful readback is required before the caller may submit anything. */
export function prepareReviewedAttempt(input: {
  snapshot: ReviewedCheckoutSnapshot; account_id: string; attempt_id: string;
  reviewed_storage: RecoveryStorage; legacy_storage: RecoveryStorage;
  now?: () => string
}): PreparationOutcome {
  const account = normalizeCartUuid(input.account_id)
  if (!account || account !== input.snapshot.account_id) return { status: "account_mismatch" }
  const legacy = readLegacyRecovery(input.legacy_storage)
  if (legacy.status === "storage_unavailable") return { status: "storage_unavailable" }
  if (legacy.status !== "none") return { status: "legacy_recovery_required" }
  const existing = readReviewedRecoveryForAccount(input.reviewed_storage, account)
  if (existing.status === "storage_unavailable") return { status: "storage_unavailable" }
  if (existing.status !== "missing") return { status: existing.status === "account_mismatch"
    ? "account_mismatch" : "recovery_required" }
  const request = buildReviewedCheckoutPayload(input.snapshot, input.attempt_id)
  if (!request) return { status: "invalid_snapshot" }
  const record: ReviewedRecoveryRecord = {
    version: 1, mode: "reviewed_v1", account_id: account,
    checkout_attempt_id: request.checkout_attempt_id,
    created_at: input.now?.() ?? new Date().toISOString(),
    local_request_identity: input.snapshot.local_request_identity,
    identity_only_cart_fingerprint: input.snapshot.identity_only_cart_fingerprint,
    ...(input.snapshot.cart_continuity_id
      ? { cart_continuity_id: input.snapshot.cart_continuity_id } : {}),
    shipping_address: { ...request.shipping_address }, items: request.items.map((item) => ({ ...item })),
    expected_total_amount_kobo: input.snapshot.total_amount_kobo, state: "prepared",
  }
  if (!validateReviewedRecoveryRecord(record)) return { status: "invalid_snapshot" }
  const raw = JSON.stringify(record)
  try {
    input.reviewed_storage.setItem(REVIEWED_RECOVERY_KEY, raw)
    if (input.reviewed_storage.getItem(REVIEWED_RECOVERY_KEY) !== raw) return { status: "storage_unavailable" }
  } catch { return { status: "storage_unavailable" } }
  return { status: "prepared", record, request }
}

export const REVIEWED_TRANSITIONS = {
  prepared: ["submitted"],
  submitted: ["initialized", "confirmed", "rejected"],
  initialized: ["confirmed"],
  confirmed: ["confirmed"], rejected: [],
} as const

export type MutationOutcome = "saved" | "mismatch" | "invalid" | "storage_unavailable"

export function transitionReviewedRecovery(storage: RecoveryStorage, expected: ReviewedRecoveryRecord,
  next: ReviewedRecoveryRecord): MutationOutcome {
  if (!validateReviewedRecoveryRecord(expected) || !validateReviewedRecoveryRecord(next) ||
    !REVIEWED_TRANSITIONS[expected.state].some((state) => state === next.state) ||
    expected.account_id !== next.account_id || expected.checkout_attempt_id !== next.checkout_attempt_id ||
    expected.created_at !== next.created_at ||
    expected.local_request_identity !== next.local_request_identity ||
    expected.identity_only_cart_fingerprint !== next.identity_only_cart_fingerprint ||
    expected.cart_continuity_id !== next.cart_continuity_id ||
    expected.expected_total_amount_kobo !== next.expected_total_amount_kobo ||
    JSON.stringify(expected.items) !== JSON.stringify(next.items) ||
    JSON.stringify(expected.shipping_address) !== JSON.stringify(next.shipping_address) ||
    (expected.state === "initialized" && next.state === "confirmed" &&
      (expected.outcome.order_id !== next.order_id || expected.outcome.reference !== next.reference)) ||
    (next.state === "confirmed" && expected.state !== "confirmed" &&
      next.cleanup !== undefined && next.cleanup.status !== "pending") ||
    (expected.state === "confirmed" && next.state === "confirmed" &&
      (expected.order_id !== next.order_id || expected.reference !== next.reference ||
        !expected.cleanup || !next.cleanup ||
        !(expected.cleanup.status === "pending" && ["started", "retained"].includes(next.cleanup.status) ||
          expected.cleanup.status === "started" && ["completed", "uncertain"].includes(next.cleanup.status))))) return "invalid"
  const current = readReviewedRecovery(storage)
  if (current.status === "storage_unavailable") return "storage_unavailable"
  if (current.status !== "valid" || JSON.stringify(current.record) !== JSON.stringify(expected)) return "mismatch"
  const raw = JSON.stringify(next)
  try {
    // Read immediately before writing; localStorage is still not a cross-tab CAS.
    if (storage.getItem(REVIEWED_RECOVERY_KEY) !== current.raw) return "mismatch"
    storage.setItem(REVIEWED_RECOVERY_KEY, raw)
    return storage.getItem(REVIEWED_RECOVERY_KEY) === raw ? "saved" : "storage_unavailable"
  } catch { return "storage_unavailable" }
}

/** Explicit caller action after a proven non-creation outcome, never based on age. */
export function retireRejectedReviewedAttempt(storage: RecoveryStorage,
  expected: ReviewedRecoveryRecord): MutationOutcome {
  if (expected.state !== "rejected" || !validateReviewedRecoveryRecord(expected)) return "invalid"
  const current = readReviewedRecovery(storage)
  if (current.status === "storage_unavailable") return "storage_unavailable"
  if (current.status !== "valid" || JSON.stringify(current.record) !== JSON.stringify(expected)) return "mismatch"
  try {
    if (storage.getItem(REVIEWED_RECOVERY_KEY) !== current.raw) return "mismatch"
    storage.removeItem(REVIEWED_RECOVERY_KEY)
    return storage.getItem(REVIEWED_RECOVERY_KEY) === null ? "saved" : "storage_unavailable"
  } catch { return "storage_unavailable" }
}

/** A prepared record has not crossed the submitted boundary. */
export function retirePreparedReviewedAttempt(storage: RecoveryStorage,
  expected: ReviewedRecoveryRecord, accountId: string): MutationOutcome {
  if (expected.state !== "prepared" || expected.account_id !== normalizeCartUuid(accountId) ||
    !validateReviewedRecoveryRecord(expected)) return "invalid"
  const current = readReviewedRecovery(storage)
  if (current.status === "storage_unavailable") return "storage_unavailable"
  if (current.status !== "valid" || current.raw !== JSON.stringify(expected)) return "mismatch"
  try {
    if (storage.getItem(REVIEWED_RECOVERY_KEY) !== current.raw) return "mismatch"
    storage.removeItem(REVIEWED_RECOVERY_KEY)
    return storage.getItem(REVIEWED_RECOVERY_KEY) === null ? "saved" : "storage_unavailable"
  } catch { return "storage_unavailable" }
}

/** Confirmed payment can be retired only after the caller resolves cart cleanup. */
export function retireConfirmedReviewedAttempt(storage: RecoveryStorage,
  expected: ReviewedRecoveryRecord, accountId: string, orderId: string,
  reference: string): MutationOutcome {
  if (expected.state !== "confirmed" ||
    !["completed", "retained"].includes(expected.cleanup?.status ?? "") ||
    expected.account_id !== normalizeCartUuid(accountId) ||
    expected.order_id !== orderId || expected.reference !== reference ||
    !validateReviewedRecoveryRecord(expected)) return "invalid"
  const current = readReviewedRecovery(storage)
  if (current.status === "storage_unavailable") return "storage_unavailable"
  if (current.status !== "valid" || current.raw !== JSON.stringify(expected)) return "mismatch"
  try {
    if (storage.getItem(REVIEWED_RECOVERY_KEY) !== current.raw) return "mismatch"
    storage.removeItem(REVIEWED_RECOVERY_KEY)
    return storage.getItem(REVIEWED_RECOVERY_KEY) === null ? "saved" : "storage_unavailable"
  } catch { return "storage_unavailable" }
}

/** Parse only the accepted response shape and original request binding. */
function parseReviewedSuccess(value: unknown, expected: ReviewedRecoveryRecord): ReviewedInitializedEvidence | null {
  if (!validateReviewedRecoveryRecord(expected) || !isRecord(value) || value.ok !== true || !isRecord(value.data)) return null
  const data = value.data
  if (!hasExactKeys(data, ["order_id", "reference", "authorization_url", "checkout_attempt_id", "reused", "total_amount_kobo"]) ||
    !normalizeCartUuid(data.order_id) || data.order_id !== normalizeCartUuid(data.order_id) ||
    data.checkout_attempt_id !== expected.checkout_attempt_id ||
    typeof data.reference !== "string" || !isPaymentReference(data.reference) ||
    !validAuthorizationUrl(data.authorization_url) || typeof data.reused !== "boolean" ||
    !Number.isSafeInteger(data.total_amount_kobo) || data.total_amount_kobo !== expected.expected_total_amount_kobo) return null
  return { order_id: data.order_id as string, reference: data.reference,
    authorization_url: data.authorization_url, reused: data.reused,
    total_amount_kobo: data.total_amount_kobo as number }
}

/** Only a submitted attempt may establish identity; initialized replay must preserve it. */
export function validateReviewedSuccess(value: unknown, expected: ReviewedRecoveryRecord): ReviewedInitializedEvidence | null {
  if (expected.state !== "submitted" && expected.state !== "initialized") return null
  const parsed = parseReviewedSuccess(value, expected)
  if (!parsed) return null
  if (expected.state === "initialized" &&
    (parsed.order_id !== expected.outcome.order_id ||
      parsed.reference !== expected.outcome.reference ||
      parsed.authorization_url !== expected.outcome.authorization_url ||
      parsed.total_amount_kobo !== expected.outcome.total_amount_kobo)) return null
  return parsed
}

export type ReviewedErrorClassification =
  | "definitive_rejection" | "definitive_non_creation" | "confirmed_order"
  | "recoverable" | "paused" | "uncertain"

export function classifyReviewedCheckoutResponse(status: number, value: unknown): ReviewedErrorClassification {
  if (!isRecord(value) || value.ok !== false || !isRecord(value.error) ||
    typeof value.error.code !== "string" || typeof value.error.message !== "string") return "uncertain"
  const code = value.error.code as CheckoutErrorCode
  if (status === 409 && code === "CHECKOUT_ALREADY_CONFIRMED" &&
    value.error.message === "This checkout has already been confirmed." && isRecord(value.order) &&
    normalizeCartUuid(value.order.order_id) && typeof value.order.reference === "string" &&
    isPaymentReference(value.order.reference)) return "confirmed_order"
  if (status === 409 && code === "PRICE_CHANGED" &&
    value.error.message === "One or more product prices have changed. Review the updated prices before continuing.") return "definitive_non_creation"
  if (status === 409 && code === "CHECKOUT_INITIALIZING") return "recoverable"
  if (status === 503 && code === "CHECKOUT_PAUSED" &&
    value.error.message === "Checkout is temporarily paused. Please try again later.") return "paused"
  const validationStatuses: Partial<Record<CheckoutErrorCode, number>> = {
    INVALID_REQUEST: 400, UNSUPPORTED_MEDIA_TYPE: 415, PAYLOAD_TOO_LARGE: 413,
    AUTH_REQUIRED: 401, PROFILE_INCOMPLETE: 403, INVALID_SHIPPING_ADDRESS: 400,
    INVALID_ITEMS: 400, DUPLICATE_PRODUCT: 400, INVALID_CHECKOUT_ATTEMPT: 400,
  }
  if (validationStatuses[code] === status) return "definitive_rejection"
  return "uncertain"
}

/** The production modal holds the shared Web Lock around this controller.
 * Direct callers must provide the same coordination for cross-tab safety.
 */
export function createReviewedSubmissionController(deps: {
  reviewed_storage: RecoveryStorage; legacy_storage: RecoveryStorage;
  transport: (request: ReviewedCheckoutPayload) => Promise<{ status: number; body: unknown }>
}) {
  let busy = false
  return {
    submit(input: { snapshot: ReviewedCheckoutSnapshot; account_id: string; attempt_id: string;
      can_submit?: () => boolean }): Promise<{ status: string; record?: ReviewedRecoveryRecord }> {
      // Synchronous guard precedes every await and storage operation.
      if (busy) return Promise.resolve({ status: "already_in_flight" })
      busy = true
      return (async () => {
        try {
          if (input.can_submit && !input.can_submit()) return { status: "cancelled" }
          const prepared = prepareReviewedAttempt({ ...input, ...deps })
          if (prepared.status !== "prepared") return { status: prepared.status }
          if (input.can_submit && !input.can_submit()) return { status: "cancelled", record: prepared.record }
          const submitted: ReviewedRecoveryRecord = { ...prepared.record, state: "submitted" }
          if (transitionReviewedRecovery(deps.reviewed_storage, prepared.record, submitted) !== "saved") {
            return { status: "storage_unavailable", record: prepared.record }
          }
          let response: { status: number; body: unknown }
          try { response = await deps.transport(prepared.request) }
          catch { return { status: "uncertain", record: submitted } }
          const success = validateReviewedSuccess(response.body, submitted)
          if (response.status === 200 && success &&
            allowedPaystackAuthorizationUrl(success.authorization_url)) {
            const initialized: ReviewedRecoveryRecord = { ...submitted, state: "initialized", outcome: success }
            return transitionReviewedRecovery(deps.reviewed_storage, submitted, initialized) === "saved"
              ? { status: "initialized", record: initialized }
              : { status: "recovery_required", record: submitted }
          }
          const classification = classifyReviewedCheckoutResponse(response.status, response.body)
          if (classification === "confirmed_order" && isRecord(response.body) && isRecord(response.body.order)) {
            const confirmed: ReviewedRecoveryRecord = { ...submitted, state: "confirmed",
              order_id: response.body.order.order_id as string,
              reference: response.body.order.reference as string,
              cleanup: { status: "pending" } }
            return transitionReviewedRecovery(deps.reviewed_storage, submitted, confirmed) === "saved"
              ? { status: "confirmed_order", record: confirmed }
              : { status: "recovery_required", record: submitted }
          }
          // This branch handles only the newly prepared submission above. A later
          // replay error alone cannot retire an ambiguous historical submission.
          if (classification === "definitive_non_creation") {
            const rejected: ReviewedRecoveryRecord = { ...submitted, state: "rejected" }
            return transitionReviewedRecovery(deps.reviewed_storage, submitted, rejected) === "saved"
              ? { status: "price_changed", record: rejected }
              : { status: "recovery_required", record: submitted }
          }
          if (classification === "paused") {
            const rejected: ReviewedRecoveryRecord = { ...submitted, state: "rejected" }
            return transitionReviewedRecovery(deps.reviewed_storage, submitted, rejected) === "saved"
              ? { status: "checkout_paused", record: rejected }
              : { status: "recovery_required", record: submitted }
          }
          return { status: classification, record: submitted }
        } finally { busy = false }
      })()
    },
  }
}
