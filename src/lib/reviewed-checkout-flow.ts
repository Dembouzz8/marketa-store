import {
  classifyReviewedCheckoutResponse,
  readReviewedRecovery,
  transitionReviewedRecovery,
  validateReviewedRecoveryRecord,
  validateReviewedSuccess,
  type RecoveryStorage,
  type ReviewedRecoveryRecord,
} from "@/lib/reviewed-recovery"
import { buildReviewedCheckoutPayload, type ReviewedCheckoutSnapshot } from "@/lib/reviewed-checkout"
import { allowedPaystackAuthorizationUrl } from "@/lib/paystack-destination"
import type { ReviewedCheckoutPayload } from "@/types"

export type ReviewedTransport = (request: ReviewedCheckoutPayload) =>
  Promise<{ status: number; body: unknown }>

export type ReviewedFlowResult =
  | { status: "initialized"; record: ReviewedRecoveryRecord; authorization_url: string }
  | { status: "confirmed_order"; record: ReviewedRecoveryRecord }
  | { status: "price_changed"; record: ReviewedRecoveryRecord }
  | { status: "checkout_paused"; record: ReviewedRecoveryRecord }
  | { status: "uncertain" | "cancelled" | "mismatch" | "invalid" | "storage_unavailable";
      record?: ReviewedRecoveryRecord }

export { allowedPaystackAuthorizationUrl }

export function savedReviewedRequest(record: ReviewedRecoveryRecord): ReviewedCheckoutPayload | null {
  if (!validateReviewedRecoveryRecord(record)) return null
  return {
    checkout_attempt_id: record.checkout_attempt_id,
    shipping_address: { ...record.shipping_address },
    items: record.items.map((item) => ({ ...item })),
  }
}

export function preparedMatchesSnapshot(record: ReviewedRecoveryRecord,
  snapshot: ReviewedCheckoutSnapshot): boolean {
  if (record.state !== "prepared" || record.account_id !== snapshot.account_id ||
    record.local_request_identity !== snapshot.local_request_identity ||
    record.identity_only_cart_fingerprint !== snapshot.identity_only_cart_fingerprint ||
    record.cart_continuity_id !== (snapshot.cart_continuity_id ?? undefined) ||
    record.expected_total_amount_kobo !== snapshot.total_amount_kobo) return false
  const current = buildReviewedCheckoutPayload(snapshot, record.checkout_attempt_id)
  const saved = savedReviewedRequest(record)
  return current !== null && saved !== null && JSON.stringify(current) === JSON.stringify(saved)
}

type AttemptInput = {
  storage: RecoveryStorage; record: ReviewedRecoveryRecord; account_id: string;
  transport: ReviewedTransport; can_continue?: () => boolean
}

// Production callers hold the reviewed checkout Web Lock through transport and
// outcome persistence. These functions do not acquire a nested non-reentrant lock.
/** A first submission has no earlier uncertain request; a deliberate replay does. */
async function runReviewedAttempt(input: AttemptInput,
  firstSubmission: boolean): Promise<ReviewedFlowResult> {
  const { storage, record } = input
  if ((record.state !== "submitted" && record.state !== "initialized") ||
    record.account_id !== input.account_id) return { status: "invalid" }
  const request = savedReviewedRequest(record)
  if (!request) return { status: "invalid" }
  if (input.can_continue && !input.can_continue()) return { status: "cancelled", record }
  const current = readReviewedRecovery(storage)
  if (current.status === "storage_unavailable") return { status: "storage_unavailable", record }
  if (current.status !== "valid" || JSON.stringify(current.record) !== JSON.stringify(record)) {
    return { status: "mismatch", record }
  }
  let response: Awaited<ReturnType<ReviewedTransport>>
  try { response = await input.transport(request) }
  catch { return { status: "uncertain", record } }
  const evidence = response.status === 200 ? validateReviewedSuccess(response.body, record) : null
  if (evidence) {
    if (!allowedPaystackAuthorizationUrl(evidence.authorization_url)) return { status: "uncertain", record }
    if (record.state === "initialized") {
      const after = readReviewedRecovery(storage)
      return after.status === "valid" && JSON.stringify(after.record) === JSON.stringify(record)
        ? { status: "initialized", record, authorization_url: record.outcome.authorization_url }
        : { status: "mismatch", record }
    }
    const initialized: ReviewedRecoveryRecord = { ...record, state: "initialized", outcome: evidence }
    const saved = transitionReviewedRecovery(storage, record, initialized)
    return saved === "saved" ? { status: "initialized", record: initialized,
      authorization_url: evidence.authorization_url } : { status: saved, record }
  }
  const classification = classifyReviewedCheckoutResponse(response.status, response.body)
  if (classification === "confirmed_order" &&
    typeof response.body === "object" && response.body !== null && "order" in response.body &&
    typeof response.body.order === "object" && response.body.order !== null &&
    "order_id" in response.body.order && "reference" in response.body.order) {
    const order = response.body.order as { order_id: string; reference: string }
    if (record.state === "initialized" &&
      (order.order_id !== record.outcome.order_id || order.reference !== record.outcome.reference)) {
      return { status: "uncertain", record }
    }
    const confirmed: ReviewedRecoveryRecord = { ...record, state: "confirmed",
      order_id: order.order_id, reference: order.reference, cleanup: { status: "pending" } }
    if (record.state === "initialized") delete (confirmed as { outcome?: unknown }).outcome
    const saved = transitionReviewedRecovery(storage, record, confirmed)
    return saved === "saved" ? { status: "confirmed_order", record: confirmed } : { status: saved, record }
  }
  if (firstSubmission && classification === "definitive_non_creation" && record.state === "submitted") {
    const rejected: ReviewedRecoveryRecord = { ...record, state: "rejected" }
    const saved = transitionReviewedRecovery(storage, record, rejected)
    return saved === "saved" ? { status: "price_changed", record: rejected } : { status: saved, record }
  }
  if (firstSubmission && classification === "paused" && record.state === "submitted") {
    const rejected: ReviewedRecoveryRecord = { ...record, state: "rejected" }
    const saved = transitionReviewedRecovery(storage, record, rejected)
    return saved === "saved" ? { status: "checkout_paused", record: rejected } : { status: saved, record }
  }
  return { status: "uncertain", record }
}

/** One deliberate replay. A replay error never retires an earlier submitted attempt. */
export function recoverReviewedAttempt(input: AttemptInput): Promise<ReviewedFlowResult> {
  return runReviewedAttempt(input, false)
}

/** Resume only the saved prepared request after a normal Pay click. */
export async function submitPreparedReviewedAttempt(input: {
  storage: RecoveryStorage; record: ReviewedRecoveryRecord; snapshot: ReviewedCheckoutSnapshot;
  account_id: string; transport: ReviewedTransport; can_continue: () => boolean
}): Promise<ReviewedFlowResult> {
  if (!preparedMatchesSnapshot(input.record, input.snapshot) ||
    input.record.account_id !== input.account_id) return { status: "invalid" }
  if (!input.can_continue()) return { status: "cancelled", record: input.record }
  const submitted: ReviewedRecoveryRecord = { ...input.record, state: "submitted" }
  const saved = transitionReviewedRecovery(input.storage, input.record, submitted)
  if (saved !== "saved") return { status: saved, record: input.record }
  return runReviewedAttempt({ ...input, record: submitted }, true)
}
