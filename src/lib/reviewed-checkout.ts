import { normalizeCartUuid, validCartContinuity } from "@/lib/cart-model"
import { prepareCheckoutSeparation } from "@/lib/checkout-separation"
import type { CartItem, ReviewedCheckoutPayload, ReviewedCheckoutRequestItem } from "@/types"

export const REVIEWED_MAX_KOBO = BigInt("999999999999")
export const REVIEWED_REQUEST_MODE = "reviewed_v1" as const

const NIGERIAN_STATES = new Set([
  "Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa", "Benue",
  "Borno", "Cross River", "Delta", "Ebonyi", "Edo", "Ekiti", "Enugu",
  "Federal Capital Territory", "Gombe", "Imo", "Jigawa", "Kaduna", "Kano",
  "Katsina", "Kebbi", "Kogi", "Kwara", "Lagos", "Nasarawa", "Niger",
  "Ogun", "Ondo", "Osun", "Oyo", "Plateau", "Rivers", "Sokoto", "Taraba",
  "Yobe", "Zamfara",
])

export type ReviewedShipping = Readonly<{
  address: string
  city: string
  state: string
}>

export interface ReviewedVerificationEvidence {
  serial: number
  cart_content: string
}

export interface ReviewedCheckoutLine {
  cart_line_id: string
  product_id: string
  product_variant_id?: string
  name: string
  selected_options: readonly string[]
  quantity: number
  unit_amount_kobo: number
  subtotal_amount_kobo: number
}

export interface ReviewedCheckoutSnapshot {
  readonly account_id: string
  readonly shipping_address: ReviewedShipping
  readonly lines: readonly Readonly<ReviewedCheckoutLine>[]
  readonly total_amount_kobo: number
  readonly identity_only_cart_fingerprint: string
  readonly cart_continuity_id: string | null
  readonly local_request_identity: string
  readonly verification: Readonly<ReviewedVerificationEvidence>
}

export type ReviewedReadiness =
  | { ready: true; total_amount_kobo: number; fingerprint: string }
  | { ready: false; reason: string }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export function canonicalReviewedItems(items: readonly ReviewedCheckoutRequestItem[]): ReviewedCheckoutRequestItem[] {
  return [...items].sort((a, b) => a.product_id.localeCompare(b.product_id)
    || ("product_variant_id" in a ? a.product_variant_id : "")
      .localeCompare("product_variant_id" in b ? b.product_variant_id : ""))
}

export function normalizeReviewedShipping(value: unknown): ReviewedShipping | null {
  if (!isRecord(value) || Object.keys(value).some((key) => !["address", "city", "state"].includes(key))) return null
  const address = typeof value.address === "string" ? value.address.trim().replace(/\s+/g, " ") : ""
  const city = typeof value.city === "string" ? value.city.trim().replace(/\s+/g, " ") : ""
  const state = typeof value.state === "string" ? value.state.trim() : ""
  if (address.length < 5 || address.length > 300 || city.length < 2 || city.length > 100 || !NIGERIAN_STATES.has(state)) return null
  return Object.freeze({ address, city, state })
}

export function validateReviewedRequestItems(value: unknown): { items: ReviewedCheckoutRequestItem[]; total: number } | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 50) return null
  const items: ReviewedCheckoutRequestItem[] = []
  const identities = new Set<string>()
  let total = BigInt(0)
  for (const candidate of value) {
    if (!isRecord(candidate) || Object.keys(candidate).some((key) => ![
      "product_id", "product_variant_id", "quantity", "reviewed_unit_amount_kobo",
    ].includes(key))) return null
    const productId = normalizeCartUuid(candidate.product_id)
    const variantId = "product_variant_id" in candidate ? normalizeCartUuid(candidate.product_variant_id) : null
    const quantity = candidate.quantity
    const amount = candidate.reviewed_unit_amount_kobo
    if (!productId || productId !== candidate.product_id ||
      ("product_variant_id" in candidate && (!variantId || variantId !== candidate.product_variant_id)) ||
      typeof quantity !== "number" || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 99 ||
      typeof amount !== "number" || !Number.isSafeInteger(amount) || amount < 1 || BigInt(amount) > REVIEWED_MAX_KOBO) return null
    const identity = `${productId}:${variantId ?? "ordinary"}`
    if (identities.has(identity)) return null
    identities.add(identity)
    const subtotal = BigInt(amount) * BigInt(quantity)
    if (subtotal > REVIEWED_MAX_KOBO) return null
    total += subtotal
    if (total > REVIEWED_MAX_KOBO) return null
    items.push(variantId
      ? { product_id: productId, product_variant_id: variantId, quantity, reviewed_unit_amount_kobo: amount }
      : { product_id: productId, quantity, reviewed_unit_amount_kobo: amount })
  }
  return { items: canonicalReviewedItems(items), total: Number(total) }
}

/** Includes all display and eligibility evidence, excluding cosmetic price notices. */
export function reviewedCartContent(items: readonly CartItem[]): string {
  return JSON.stringify(items.map((item) => ({
    kind: item.kind, line: item.cartLineId, product: item.product.id,
    variant: item.kind === "variant" ? item.variant.variant_id : null,
    options: item.kind === "variant" ? item.variant.selected_options.map((option) => [option.axis_id, option.value_id]) : null,
    quantity: item.quantity, unit: item.unit_amount_kobo, price: item.price_status,
    availability: item.availability,
    stock: item.kind === "ordinary" ? item.stock_snapshot : item.variant.stock_snapshot,
  })))
}

/** Cart readiness is distinct from account and shipping preparation. */
export function evaluateReviewedCartReadiness(input: {
  items: readonly CartItem[]; hydrated: boolean; storage_status: string;
  variant_checkout_enabled: boolean; verification: ReviewedVerificationEvidence | null
}): ReviewedReadiness {
  if (!input.hydrated) return { ready: false, reason: "NOT_HYDRATED" }
  if (input.storage_status !== "healthy") return { ready: false, reason: "STORAGE_UNSAFE" }
  const separated = prepareCheckoutSeparation(input.items, input.variant_checkout_enabled)
  if (separated.status === "contained") return { ready: false, reason: separated.reason }
  if (!input.verification || !Number.isSafeInteger(input.verification.serial) || input.verification.serial < 1 ||
    input.verification.cart_content !== reviewedCartContent(input.items)) return { ready: false, reason: "FRESH_READ_REQUIRED" }
  const requestItems: ReviewedCheckoutRequestItem[] = []
  for (const item of input.items) {
    const stock = item.kind === "ordinary" ? item.stock_snapshot : item.variant.stock_snapshot
    if (item.price_status !== "current" || item.availability !== "available" ||
      !Number.isSafeInteger(stock) || stock < item.quantity) return { ready: false, reason: "UNVERIFIED_OR_UNAVAILABLE" }
    requestItems.push(item.kind === "variant"
      ? { product_id: item.product.id, product_variant_id: item.variant.variant_id, quantity: item.quantity,
          reviewed_unit_amount_kobo: item.unit_amount_kobo as number }
      : { product_id: item.product.id, quantity: item.quantity,
          reviewed_unit_amount_kobo: item.unit_amount_kobo as number })
  }
  const parsed = validateReviewedRequestItems(requestItems)
  if (!parsed) return { ready: false, reason: "INVALID_MONEY_OR_IDENTITY" }
  return { ready: true, total_amount_kobo: parsed.total, fingerprint: separated.fingerprint }
}

export function createLocalReviewedRequestIdentity(accountId: unknown, shipping: unknown, items: unknown): string | null {
  const account = normalizeCartUuid(accountId)
  const address = normalizeReviewedShipping(shipping)
  const parsed = validateReviewedRequestItems(items)
  if (!account || !address || !parsed) return null
  return JSON.stringify({ version: 1, mode: REVIEWED_REQUEST_MODE, account_id: account,
    shipping_address: address, items: parsed.items })
}

export function createReviewedCheckoutSnapshot(input: {
  items: readonly CartItem[]; hydrated: boolean; storage_status: string;
  variant_checkout_enabled: boolean; verification: ReviewedVerificationEvidence | null;
  account_id: unknown; shipping_address: unknown; cart_continuity_id?: unknown
}): { ok: true; snapshot: ReviewedCheckoutSnapshot } | { ok: false; reason: string } {
  const readiness = evaluateReviewedCartReadiness(input)
  if (!readiness.ready) return { ok: false, reason: readiness.reason }
  const accountId = normalizeCartUuid(input.account_id)
  const shipping = normalizeReviewedShipping(input.shipping_address)
  if (!accountId || !shipping) return { ok: false, reason: "PREPARATION_EVIDENCE_INVALID" }
  const lines: ReviewedCheckoutLine[] = input.items.map((item) => {
    const amount = item.unit_amount_kobo as number
    return Object.freeze({
      cart_line_id: item.cartLineId, product_id: item.product.id,
      ...(item.kind === "variant" ? { product_variant_id: item.variant.variant_id } : {}),
      name: item.product.name,
      selected_options: Object.freeze(item.kind === "variant" ? item.variant.selected_options.map((option) =>
        `${option.axis_label}: ${option.value_label}`) : []),
      quantity: item.quantity, unit_amount_kobo: amount,
      subtotal_amount_kobo: Number(BigInt(amount) * BigInt(item.quantity)),
    })
  })
  const requestItems = lines.map((line) => ({ product_id: line.product_id,
    ...(line.product_variant_id ? { product_variant_id: line.product_variant_id } : {}),
    quantity: line.quantity, reviewed_unit_amount_kobo: line.unit_amount_kobo }))
  const identity = createLocalReviewedRequestIdentity(accountId, shipping, requestItems)
  if (!identity) return { ok: false, reason: "INVALID_REQUEST" }
  return { ok: true, snapshot: Object.freeze({
    account_id: accountId, shipping_address: shipping, lines: Object.freeze(lines),
    total_amount_kobo: readiness.total_amount_kobo,
    identity_only_cart_fingerprint: readiness.fingerprint,
    cart_continuity_id: validCartContinuity(input.cart_continuity_id)
      ? input.cart_continuity_id : null,
    local_request_identity: identity,
    verification: Object.freeze({ ...input.verification! }),
  }) }
}

export function buildReviewedCheckoutPayload(snapshot: ReviewedCheckoutSnapshot, attemptId: unknown): ReviewedCheckoutPayload | null {
  const id = normalizeCartUuid(attemptId)
  if (!id) return null
  const items = snapshot.lines.map((line) => ({ product_id: line.product_id,
    ...(line.product_variant_id ? { product_variant_id: line.product_variant_id } : {}),
    quantity: line.quantity, reviewed_unit_amount_kobo: line.unit_amount_kobo }))
  const parsed = validateReviewedRequestItems(items)
  if (!parsed || parsed.total !== snapshot.total_amount_kobo ||
    createLocalReviewedRequestIdentity(snapshot.account_id, snapshot.shipping_address, parsed.items)
      !== snapshot.local_request_identity) return null
  return { checkout_attempt_id: id, shipping_address: { ...snapshot.shipping_address }, items: parsed.items }
}

/** Use on every modal render before treating a previous display as current. */
export function reviewedSnapshotMatches(snapshot: ReviewedCheckoutSnapshot, input: Parameters<typeof createReviewedCheckoutSnapshot>[0]): boolean {
  const current = createReviewedCheckoutSnapshot(input)
  return current.ok && current.snapshot.local_request_identity === snapshot.local_request_identity &&
    current.snapshot.identity_only_cart_fingerprint === snapshot.identity_only_cart_fingerprint &&
    current.snapshot.cart_continuity_id === snapshot.cart_continuity_id &&
    current.snapshot.verification.serial === snapshot.verification.serial &&
    current.snapshot.verification.cart_content === snapshot.verification.cart_content
}
