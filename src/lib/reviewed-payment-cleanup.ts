import { readReviewedRecoveryForAccount, retireConfirmedReviewedAttempt,
  transitionReviewedRecovery, type RecoveryStorage, type ReviewedRecoveryRecord } from "@/lib/reviewed-recovery"

export type ReviewedCleanupResult =
  | "cleared" | "cleared_unretired" | "retained_cart" | "retired_only"
  | "deferred" | "uncertain" | "mismatch"

/** A confirmed payment authorizes at most one persisted, attempt-bound clear.
 * The payment return page holds the reviewed checkout Web Lock for this call.
 */
export function settleReviewedConfirmedCart(input: {
  storage: RecoveryStorage
  record: ReviewedRecoveryRecord
  account_id: string
  order_id: string
  reference: string
  cart_ready: () => boolean
  current_fingerprint: () => string | null
  current_continuity?: () => string | null
  clear_cart: () => string
  is_current: () => boolean
}): ReviewedCleanupResult {
  const { storage, record } = input
  if (!input.is_current() || record.account_id !== input.account_id ||
    (record.state !== "initialized" && record.state !== "confirmed")) return "mismatch"
  const orderId = record.state === "initialized" ? record.outcome.order_id : record.order_id
  const reference = record.state === "initialized" ? record.outcome.reference : record.reference
  if (orderId !== input.order_id || reference !== input.reference) return "mismatch"
  const before = readReviewedRecoveryForAccount(storage, input.account_id)
  if (before.status !== "valid" || before.raw !== JSON.stringify(record)) return "mismatch"
  let confirmed: ReviewedRecoveryRecord = record
  if (record.state === "initialized") {
    const { outcome: _outcome, ...base } = record
    void _outcome
    confirmed = { ...base, state: "confirmed", order_id: orderId, reference,
      cleanup: { status: "pending" } }
    if (transitionReviewedRecovery(storage, record, confirmed) !== "saved") return "deferred"
  }
  if (confirmed.state !== "confirmed") return "mismatch"
  // An older confirmed record does not prove that a prior clear never happened.
  if (!confirmed.cleanup || confirmed.cleanup.status === "started" ||
    confirmed.cleanup.status === "uncertain") return "uncertain"
  if (confirmed.cleanup.status === "completed" || confirmed.cleanup.status === "retained") {
    return retireConfirmedReviewedAttempt(storage, confirmed, input.account_id,
      orderId, reference) === "saved" ? "retired_only" : "deferred"
  }
  if (!input.is_current() || !input.cart_ready()) return "deferred"
  const fingerprint = input.current_fingerprint()
  if (fingerprint === null) return "deferred"
  const continuity = input.current_continuity?.() ?? null
  if (!confirmed.cart_continuity_id || !continuity ||
    continuity !== confirmed.cart_continuity_id ||
    fingerprint !== confirmed.identity_only_cart_fingerprint) {
    const retained: ReviewedRecoveryRecord = { ...confirmed, cleanup: { status: "retained" } }
    if (transitionReviewedRecovery(storage, confirmed, retained) !== "saved") return "deferred"
    return retireConfirmedReviewedAttempt(storage, retained, input.account_id,
      orderId, reference) === "saved" ? "retained_cart" : "deferred"
  }
  // Persist and read back authorization before the destructive cart mutation.
  const started: ReviewedRecoveryRecord = { ...confirmed, cleanup: { status: "started" } }
  if (transitionReviewedRecovery(storage, confirmed, started) !== "saved") return "deferred"
  if (!input.is_current() || !input.cart_ready() ||
    input.current_fingerprint() !== fingerprint ||
    input.current_continuity?.() !== continuity) return "uncertain"
  if (input.clear_cart() !== "applied") {
    transitionReviewedRecovery(storage, started,
      { ...started, cleanup: { status: "uncertain" } })
    return "uncertain"
  }
  const completed: ReviewedRecoveryRecord = { ...started, cleanup: { status: "completed" } }
  if (transitionReviewedRecovery(storage, started, completed) !== "saved") return "cleared_unretired"
  return retireConfirmedReviewedAttempt(storage, completed, input.account_id,
    orderId, reference) === "saved" ? "cleared" : "cleared_unretired"
}
