import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import {
  createClient,
  type SupabaseClient,
} from "https://esm.sh/@supabase/supabase-js@2.38.0"

const MAX_BODY_BYTES = 32 * 1024
const MAX_ITEMS = 50
const MAX_QUANTITY = 99
const CHECKOUT_REUSE_WINDOW_MS = 30 * 60 * 1000

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const REFERENCE_PATTERN = /^[A-Za-z0-9._=-]{1,100}$/
const CHECKOUT_FIELDS = new Set([
  "checkout_attempt_id",
  "shipping_address",
  "items",
])
const SHIPPING_FIELDS = new Set(["address", "city", "state"])
const ITEM_FIELDS = new Set([
  "product_id",
  "product_variant_id",
  "quantity",
  "reviewed_unit_amount_kobo",
])
const NIGERIAN_STATES = new Set([
  "Abia",
  "Adamawa",
  "Akwa Ibom",
  "Anambra",
  "Bauchi",
  "Bayelsa",
  "Benue",
  "Borno",
  "Cross River",
  "Delta",
  "Ebonyi",
  "Edo",
  "Ekiti",
  "Enugu",
  "Federal Capital Territory",
  "Gombe",
  "Imo",
  "Jigawa",
  "Kaduna",
  "Kano",
  "Katsina",
  "Kebbi",
  "Kogi",
  "Kwara",
  "Lagos",
  "Nasarawa",
  "Niger",
  "Ogun",
  "Ondo",
  "Osun",
  "Oyo",
  "Plateau",
  "Rivers",
  "Sokoto",
  "Taraba",
  "Yobe",
  "Zamfara",
])

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

type CheckoutErrorCode =
  | "INVALID_REQUEST"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "PAYLOAD_TOO_LARGE"
  | "AUTH_REQUIRED"
  | "PROFILE_INCOMPLETE"
  | "AUTH_SERVICE_UNAVAILABLE"
  | "INVALID_SHIPPING_ADDRESS"
  | "INVALID_ITEMS"
  | "DUPLICATE_PRODUCT"
  | "PRODUCT_UNAVAILABLE"
  | "INSUFFICIENT_STOCK"
  | "VENDOR_UNAVAILABLE"
  | "INVALID_PRODUCT_PRICE"
  | "PRICE_CHANGED"
  | "REVIEWED_PRICE_REQUIRED"
  | "INVALID_CHECKOUT_ATTEMPT"
  | "CHECKOUT_ATTEMPT_CONFLICT"
  | "CHECKOUT_INITIALIZING"
  | "CHECKOUT_EXPIRED"
  | "CHECKOUT_ALREADY_CONFIRMED"
  | "CHECKOUT_PAUSED"
  | "PAYMENT_INITIALIZATION_FAILED"
  | "SERVICE_UNAVAILABLE"

type ValidatedItem = {
  product_id: string
  product_variant_id?: string
  quantity: number
  reviewed_unit_amount_kobo?: number
}

type ValidatedCheckout = {
  checkout_attempt_id: string
  shipping_address: {
    address: string
    city: string
    state: string
  }
  items: ValidatedItem[]
  mode: "legacy" | "reviewed_v1"
}

type TrustedCustomer = {
  id: string
  email: string
  name: string
  phone: string
}

type ValidationResult =
  | { ok: true; value: ValidatedCheckout }
  | {
      ok: false
      code: CheckoutErrorCode
      message: string
      status: number
    }

function jsonHeaders(): HeadersInit {
  return {
    ...corsHeaders,
    "Cache-Control": "no-store",
    "Content-Type": "application/json",
  }
}

function errorResponse(
  code: CheckoutErrorCode,
  message: string,
  status: number,
  retryAfterMs?: number,
  order?: { order_id: string; reference: string }
) {
  return new Response(
    JSON.stringify({
      ok: false,
      error: { code, message },
      ...(retryAfterMs ? { retry_after_ms: retryAfterMs } : {}),
      ...(order ? { order } : {}),
    }),
    { status, headers: jsonHeaders() }
  )
}

function successResponse(data: {
  order_id: string
  reference: string
  authorization_url: string
  checkout_attempt_id: string
  reused: boolean
  total_amount_kobo: number
}) {
  return new Response(JSON.stringify({ ok: true, data }), {
    status: 200,
    headers: jsonHeaders(),
  })
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false
  }

  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function normalizeWhitespace(value: string): string {
  return value.trim().replace(/\s+/g, " ")
}

function hasLengthBetween(value: string, minimum: number, maximum: number) {
  return value.length >= minimum && value.length <= maximum
}

// D4_TRUSTED_CHECKOUT_CONTRACT_START
const MAX_TRUSTED_TOTAL_KOBO = 999_999_999_999n

type TrustedConstruction = {
  outcome: "constructed" | "already_constructed"
  orderId: string
  totalAmountKobo: number
  itemCount: number
}

type TrustedConstructionFailure = {
  code: CheckoutErrorCode
  message: string
  status: number
  retryAfterMs?: number
}

function compareCheckoutItems(left: ValidatedItem, right: ValidatedItem) {
  const productOrder = left.product_id.localeCompare(right.product_id)
  if (productOrder !== 0) return productOrder

  const leftVariant = left.product_variant_id ?? ""
  const rightVariant = right.product_variant_id ?? ""
  return leftVariant.localeCompare(rightVariant)
}

function variantCheckoutAllowed(items: ValidatedItem[]): boolean {
  if (items.every((item) => item.product_variant_id === undefined)) {
    return true
  }

  try {
    return Deno.env.get("VARIANT_CHECKOUT_ENABLED") === "true"
  } catch {
    return false
  }
}

function checkoutPaused(): boolean {
  try {
    const value = Deno.env.get("CHECKOUT_PAUSED")
    return value !== undefined && value !== "false"
  } catch {
    return true
  }
}

function parseTrustedTotalKobo(value: unknown): number | null {
  let amount: bigint
  try {
    if (typeof value === "number") {
      if (!Number.isSafeInteger(value)) return null
      amount = BigInt(value)
    } else if (typeof value === "string" && /^[0-9]+$/.test(value)) {
      amount = BigInt(value)
    } else {
      return null
    }
  } catch {
    return null
  }

  if (amount < 1n || amount > MAX_TRUSTED_TOTAL_KOBO) return null
  const safeAmount = Number(amount)
  return Number.isSafeInteger(safeAmount) ? safeAmount : null
}

function parseTrustedConstructionResult(
  value: unknown,
  expectedItemCount: number
): TrustedConstruction | null {
  if (!Array.isArray(value) || value.length !== 1) return null

  const row = value[0]
  if (!isPlainObject(row)) return null

  const outcome = row.construction_outcome
  const orderId = row.constructed_order_id
  const totalAmountKobo = parseTrustedTotalKobo(
    row.constructed_total_amount_kobo
  )
  const itemCount = row.constructed_item_count

  if (
    (outcome !== "constructed" && outcome !== "already_constructed") ||
    typeof orderId !== "string" ||
    orderId !== orderId.toLowerCase() ||
    !UUID_PATTERN.test(orderId) ||
    totalAmountKobo === null ||
    typeof itemCount !== "number" ||
    !Number.isInteger(itemCount) ||
    itemCount < 1 ||
    itemCount > MAX_ITEMS ||
    itemCount !== expectedItemCount
  ) {
    return null
  }

  return { outcome, orderId, totalAmountKobo, itemCount }
}

function classifyTrustedConstructionError(
  value: unknown
): TrustedConstructionFailure {
  const code =
    isPlainObject(value) && typeof value.code === "string" ? value.code : ""
  const message =
    isPlainObject(value) && typeof value.message === "string"
      ? value.message
      : ""

  if (code === "PZ201" && message === "Reviewed checkout price is stale.") {
    return {
      code: "PRICE_CHANGED",
      message: "One or more product prices have changed. Review the updated prices before continuing.",
      status: 409,
    }
  }

  if (code === "23505") {
    return {
      code: "CHECKOUT_ATTEMPT_CONFLICT",
      message: "This checkout attempt no longer matches your current details.",
      status: 409,
    }
  }
  if (code === "23514" && message === "Checkout attempt has expired.") {
    return {
      code: "CHECKOUT_EXPIRED",
      message: "This checkout session has expired.",
      status: 409,
    }
  }
  if (
    code === "23514" &&
    message === "Checkout attempt requires reconciliation."
  ) {
    return {
      code: "CHECKOUT_INITIALIZING",
      message: "Checkout is still being prepared.",
      status: 409,
      retryAfterMs: 2000,
    }
  }
  if (code === "23514" && message === "A checkout vendor is unavailable.") {
    return {
      code: "VENDOR_UNAVAILABLE",
      message: "One or more sellers are currently unavailable.",
      status: 409,
    }
  }
  if (
    code === "23514" &&
    (message === "Ordinary checkout inventory is unavailable." ||
      message === "Variant checkout inventory is unavailable.")
  ) {
    return {
      code: "INSUFFICIENT_STOCK",
      message: "One or more products no longer have enough stock.",
      status: 409,
    }
  }
  if (
    code === "23514" &&
    (message === "A checkout product is unavailable." ||
      message === "A checkout variant is unavailable." ||
      message === "Variant checkout requires a variant product." ||
      message === "Legacy size variant identity is invalid." ||
      message === "Legacy colour variant identity is invalid." ||
      message === "Legacy size-colour variant identity is invalid." ||
      message === "Generalized variant identity is incomplete." ||
      message === "Generalized variant snapshot is invalid." ||
      message === "Product variant mode is unsupported.")
  ) {
    return {
      code: "PRODUCT_UNAVAILABLE",
      message: "One or more products are no longer available.",
      status: 409,
    }
  }
  if (code === "22003") {
    return {
      code: "INVALID_PRODUCT_PRICE",
      message: "The order total cannot currently be processed.",
      status: 422,
    }
  }
  if (code === "22023") {
    return {
      code: "INVALID_ITEMS",
      message: "Review the products and quantities in your cart.",
      status: 400,
    }
  }

  return {
    code: "SERVICE_UNAVAILABLE",
    message: "Checkout is temporarily unavailable. Please try again.",
    status: 503,
    retryAfterMs: 2000,
  }
}
// D4_TRUSTED_CHECKOUT_CONTRACT_END

function parseBearerToken(req: Request): string | null {
  const authorization = req.headers.get("authorization")
  if (!authorization) return null

  const match = /^Bearer ([^\s]+)$/.exec(authorization)
  return match?.[1] ?? null
}

function authErrorStatus(error: unknown): number | null {
  if (typeof error !== "object" || error === null) return null

  const status = Reflect.get(error, "status")
  return typeof status === "number" && Number.isInteger(status)
    ? status
    : null
}

function isCredentialAuthError(error: unknown): boolean {
  const status = authErrorStatus(error)
  return status !== null && status >= 400 && status < 500 && status !== 429
}

function validateCheckout(value: unknown): ValidationResult {
  if (!isPlainObject(value)) {
    return {
      ok: false,
      code: "INVALID_REQUEST",
      message: "The checkout request is invalid.",
      status: 400,
    }
  }

  if (Object.keys(value).some((field) => !CHECKOUT_FIELDS.has(field))) {
    return {
      ok: false,
      code: "INVALID_REQUEST",
      message: "The checkout request contains unsupported fields.",
      status: 400,
    }
  }

  const checkoutAttemptId =
    typeof value.checkout_attempt_id === "string"
      ? value.checkout_attempt_id.toLowerCase()
      : ""

  if (!UUID_PATTERN.test(checkoutAttemptId)) {
    return {
      ok: false,
      code: "INVALID_CHECKOUT_ATTEMPT",
      message: "The checkout attempt is invalid.",
      status: 400,
    }
  }

  if (
    !isPlainObject(value.shipping_address) ||
    Object.keys(value.shipping_address).some(
      (field) => !SHIPPING_FIELDS.has(field)
    )
  ) {
    return {
      ok: false,
      code: "INVALID_SHIPPING_ADDRESS",
      message: "Check your delivery address and state.",
      status: 400,
    }
  }

  const address =
    typeof value.shipping_address.address === "string"
      ? normalizeWhitespace(value.shipping_address.address)
      : ""
  const city =
    typeof value.shipping_address.city === "string"
      ? normalizeWhitespace(value.shipping_address.city)
      : ""
  const state =
    typeof value.shipping_address.state === "string"
      ? value.shipping_address.state.trim()
      : ""

  if (
    !hasLengthBetween(address, 5, 300) ||
    !hasLengthBetween(city, 2, 100) ||
    !NIGERIAN_STATES.has(state)
  ) {
    return {
      ok: false,
      code: "INVALID_SHIPPING_ADDRESS",
      message: "Check your delivery address and state.",
      status: 400,
    }
  }

  if (
    !Array.isArray(value.items) ||
    value.items.length < 1 ||
    value.items.length > MAX_ITEMS
  ) {
    return {
      ok: false,
      code: "INVALID_ITEMS",
      message: "Review the products and quantities in your cart.",
      status: 400,
    }
  }

  const items: ValidatedItem[] = []
  const lineIdentities = new Map<string, ValidatedItem>()
  const mode = value.items.some(
    (item) => isPlainObject(item) &&
      Object.prototype.hasOwnProperty.call(item, "reviewed_unit_amount_kobo")
  ) ? "reviewed_v1" : "legacy"

  for (const item of value.items) {
    const hasVariantIdentity =
      isPlainObject(item) &&
      Object.prototype.hasOwnProperty.call(item, "product_variant_id")
    const hasReviewedPrice =
      isPlainObject(item) &&
      Object.prototype.hasOwnProperty.call(item, "reviewed_unit_amount_kobo")
    if (
      !isPlainObject(item) ||
      Object.keys(item).some((field) => !ITEM_FIELDS.has(field)) ||
      typeof item.product_id !== "string" ||
      !UUID_PATTERN.test(item.product_id) ||
      (hasVariantIdentity &&
        (typeof item.product_variant_id !== "string" ||
          !UUID_PATTERN.test(item.product_variant_id))) ||
      typeof item.quantity !== "number" ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > MAX_QUANTITY ||
      (mode === "reviewed_v1" && !hasReviewedPrice) ||
      (hasReviewedPrice &&
        (typeof item.reviewed_unit_amount_kobo !== "number" ||
          !Number.isSafeInteger(item.reviewed_unit_amount_kobo) ||
          item.reviewed_unit_amount_kobo < 1 ||
          item.reviewed_unit_amount_kobo > Number(MAX_TRUSTED_TOTAL_KOBO)))
    ) {
      return {
        ok: false,
        code: "INVALID_ITEMS",
        message: "Review the products and quantities in your cart.",
        status: 400,
      }
    }

    const productId = item.product_id.toLowerCase()
    const productVariantId = hasVariantIdentity
      ? (item.product_variant_id as string).toLowerCase()
      : undefined
    const lineIdentity = `${productId}:${productVariantId ?? "ordinary"}`
    const existingLine = lineIdentities.get(lineIdentity)
    if (existingLine && (mode === "legacy" ||
      existingLine.reviewed_unit_amount_kobo !== item.reviewed_unit_amount_kobo ||
      existingLine.quantity + item.quantity > MAX_QUANTITY)) {
      return {
        ok: false,
        code: "DUPLICATE_PRODUCT",
        message: "Review duplicate products and quantities in your cart.",
        status: 400,
      }
    }

    if (existingLine) {
      existingLine.quantity += item.quantity
    } else {
      const normalizedItem: ValidatedItem = productVariantId
        ? { product_id: productId, product_variant_id: productVariantId,
            quantity: item.quantity }
        : { product_id: productId, quantity: item.quantity }
      if (mode === "reviewed_v1") {
        normalizedItem.reviewed_unit_amount_kobo = item.reviewed_unit_amount_kobo as number
      }
      lineIdentities.set(lineIdentity, normalizedItem)
      items.push(normalizedItem)
    }
  }

  return {
    ok: true,
    value: {
      checkout_attempt_id: checkoutAttemptId,
      shipping_address: { address, city, state },
      items: items.sort(compareCheckoutItems),
      mode,
    },
  }
}

async function readBoundedBody(req: Request): Promise<
  | { ok: true; text: string }
  | { ok: false; tooLarge: boolean }
> {
  const declaredLength = Number(req.headers.get("content-length"))
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    return { ok: false, tooLarge: true }
  }

  if (!req.body) return { ok: true, text: "" }

  const reader = req.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue

      size += value.byteLength
      if (size > MAX_BODY_BYTES) {
        await reader.cancel()
        return { ok: false, tooLarge: true }
      }
      chunks.push(value)
    }
  } catch {
    return { ok: false, tooLarge: false }
  }

  const body = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    body.set(chunk, offset)
    offset += chunk.byteLength
  }

  try {
    return {
      ok: true,
      text: new TextDecoder("utf-8", { fatal: true }).decode(body),
    }
  } catch {
    return { ok: false, tooLarge: false }
  }
}

function logOperationFailure(
  operation: string,
  code: CheckoutErrorCode,
  orderId?: string
) {
  console.error("[handle-checkout] operation failed", {
    operation,
    code,
    ...(orderId ? { order_id: orderId } : {}),
  })
}

function validAuthorizationUrl(value: unknown): value is string {
  if (typeof value !== "string" || !value.trim()) return false

  try {
    const url = new URL(value)
    return url.protocol === "https:"
  } catch {
    return false
  }
}

async function createRequestFingerprint(
  checkout: ValidatedCheckout,
  customer: TrustedCustomer
): Promise<string> {
  const canonicalRequest = JSON.stringify({
    customer_id: customer.id,
    customer_email: customer.email,
    customer_name: customer.name,
    customer_phone: customer.phone,
    shipping_address: {
      address: checkout.shipping_address.address,
      city: checkout.shipping_address.city,
      state: checkout.shipping_address.state,
    },
    items: [...checkout.items].sort(compareCheckoutItems),
  })
  const fingerprintInput = checkout.mode === "reviewed_v1"
    ? `marketa-checkout-reviewed-v1\n${canonicalRequest}`
    : canonicalRequest
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(fingerprintInput)
  )

  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("")
}

type CheckoutSupabaseClient = SupabaseClient

function parseStoredInteger(value: unknown): bigint | null {
  try {
    if (typeof value === "number" && Number.isSafeInteger(value)) {
      return BigInt(value)
    }
    if (typeof value === "string" && /^(0|[1-9][0-9]*)$/.test(value)) {
      return BigInt(value)
    }
  } catch {
    // Malformed stored monetary data must not authorize a payment URL.
  }
  return null
}

function matchesStoredLines(
  lines: unknown,
  checkout: ValidatedCheckout,
  storedTotal: number
): boolean {
  if (!Array.isArray(lines) || lines.length !== checkout.items.length) return false
  const expected = new Map(checkout.items.map((item) => [
    `${item.product_id}:${item.product_variant_id ?? "ordinary"}`, item,
  ]))
  let total = 0n
  for (const line of lines) {
    if (!isPlainObject(line) ||
      typeof line.product_id !== "string" ||
      line.product_id !== line.product_id.toLowerCase() ||
      !UUID_PATTERN.test(line.product_id) ||
      !(line.product_variant_id === null ||
        (typeof line.product_variant_id === "string" &&
          line.product_variant_id === line.product_variant_id.toLowerCase() &&
          UUID_PATTERN.test(line.product_variant_id)))) return false
    const identity = `${line.product_id}:${line.product_variant_id ?? "ordinary"}`
    const item = expected.get(identity)
    if (!item || !Number.isInteger(line.quantity) ||
      line.quantity !== item.quantity ||
      line.currency !== "NGN" || line.financial_contract_version !== 2) return false
    const unit = parseStoredInteger(line.unit_amount_kobo)
    const gross = parseStoredInteger(line.gross_amount_kobo)
    if (unit === null || unit < 1n || unit > MAX_TRUSTED_TOTAL_KOBO ||
      gross === null || gross !== unit * BigInt(item.quantity) ||
      (checkout.mode === "reviewed_v1" &&
        unit !== BigInt(item.reviewed_unit_amount_kobo!))) return false
    total += gross
    expected.delete(identity)
  }
  return expected.size === 0 && total === BigInt(storedTotal)
}

async function existingAttemptResponse(
  supabase: CheckoutSupabaseClient,
  checkout: ValidatedCheckout,
  requestFingerprint: string,
  customer: TrustedCustomer
): Promise<Response | null> {
  const checkoutAttemptId = checkout.checkout_attempt_id
  const { data: attempt, error: attemptError } = await supabase
    .from("checkout_attempts")
    .select(
      "checkout_attempt_id, order_id, request_fingerprint, reviewed_price_contract_version, payment_reference, payment_authorization_url, expires_at"
    )
    .eq("checkout_attempt_id", checkoutAttemptId)
    .maybeSingle()

  if (attemptError) {
    logOperationFailure("lookup_checkout_attempt", "SERVICE_UNAVAILABLE")
    return errorResponse(
      "SERVICE_UNAVAILABLE",
      "Checkout is temporarily unavailable. Please try again.",
      503,
      2000
    )
  }

  if (!attempt) {
    const { data: reservedOrder, error: reservedOrderError } = await supabase
      .from("orders")
      .select("id, customer_id")
      .eq("checkout_attempt_id", checkoutAttemptId)
      .maybeSingle()

    if (reservedOrderError) {
      logOperationFailure("lookup_reserved_order", "SERVICE_UNAVAILABLE")
      return errorResponse(
        "SERVICE_UNAVAILABLE",
        "Checkout is temporarily unavailable. Please try again.",
        503,
        2000
      )
    }

    if (!reservedOrder) return null

    if (
      typeof reservedOrder.customer_id !== "string" ||
      reservedOrder.customer_id.toLowerCase() !== customer.id
    ) {
      return errorResponse(
        "CHECKOUT_ATTEMPT_CONFLICT",
        "This checkout attempt belongs to a different customer context.",
        409
      )
    }

    return errorResponse(
      "CHECKOUT_INITIALIZING",
      "Checkout is still being prepared.",
      409,
      2000
    )
  }

  if (attempt.checkout_attempt_id !== checkoutAttemptId ||
    attempt.request_fingerprint !== requestFingerprint ||
    !Object.prototype.hasOwnProperty.call(attempt, "reviewed_price_contract_version") ||
    attempt.reviewed_price_contract_version !==
      (checkout.mode === "reviewed_v1" ? 1 : null) ||
    typeof attempt.order_id !== "string" ||
    !UUID_PATTERN.test(attempt.order_id)) {
    return errorResponse(
      "CHECKOUT_ATTEMPT_CONFLICT",
      "This checkout attempt no longer matches your current details.",
      409
    )
  }

  const orderId = attempt.order_id
  const { data: order, error: orderError } = await supabase
    .from("orders")
    .select("id, checkout_attempt_id, customer_id, customer_email, customer_name, customer_phone, shipping_address, status, payment_ref, total_amount_kobo, currency, financial_contract_version")
    .eq("id", orderId)
    .eq("checkout_attempt_id", checkoutAttemptId)
    .maybeSingle()

  if (orderError || !order) {
    logOperationFailure(
      "lookup_checkout_attempt_order",
      "SERVICE_UNAVAILABLE",
      orderId
    )
    return errorResponse(
      "SERVICE_UNAVAILABLE",
      "Checkout is temporarily unavailable. Please try again.",
      503,
      2000
    )
  }

  if (order.id !== orderId || order.checkout_attempt_id !== checkoutAttemptId ||
    typeof order.customer_id !== "string" ||
    order.customer_id.toLowerCase() !== customer.id ||
    order.customer_email !== customer.email ||
    order.customer_name !== customer.name ||
    order.customer_phone !== customer.phone ||
    !isPlainObject(order.shipping_address) ||
    order.shipping_address.address !== checkout.shipping_address.address ||
    order.shipping_address.city !== checkout.shipping_address.city ||
    order.shipping_address.state !== checkout.shipping_address.state ||
    Object.keys(order.shipping_address).length !== 3 ||
    order.currency !== "NGN" ||
    order.financial_contract_version !== 2) {
    return errorResponse(
      "CHECKOUT_ATTEMPT_CONFLICT",
      "This checkout attempt belongs to a different customer context.",
      409
    )
  }

  const storedTotal = parseTrustedTotalKobo(order.total_amount_kobo)
  if (storedTotal === null) {
    return errorResponse("CHECKOUT_ATTEMPT_CONFLICT",
      "This checkout attempt no longer matches your current details.", 409)
  }

  const { data: storedLines, error: linesError } = await supabase
    .from("order_items")
    .select("product_id, product_variant_id, quantity, unit_amount_kobo, gross_amount_kobo, currency, financial_contract_version")
    .eq("order_id", orderId)
  if (linesError) {
    logOperationFailure("lookup_checkout_attempt_items", "SERVICE_UNAVAILABLE", orderId)
    return errorResponse("SERVICE_UNAVAILABLE",
      "Checkout is temporarily unavailable. Please try again.", 503, 2000)
  }
  if (!matchesStoredLines(storedLines, checkout, storedTotal)) {
    return errorResponse("CHECKOUT_ATTEMPT_CONFLICT",
      "This checkout attempt no longer matches your current details.", 409)
  }

  const orderStatus =
    typeof order.status === "string" ? order.status.toLowerCase() : ""
  const attemptReference =
    typeof attempt.payment_reference === "string"
      ? attempt.payment_reference
      : ""
  const orderReference =
    typeof order.payment_ref === "string" ? order.payment_ref : ""
  if (attemptReference && orderReference && attemptReference !== orderReference) {
    return errorResponse("CHECKOUT_ATTEMPT_CONFLICT",
      "This checkout attempt no longer matches your current details.", 409)
  }
  const storedReference = attemptReference || orderReference

  if (orderStatus === "confirmed" || orderStatus === "fulfilled") {
    if (!REFERENCE_PATTERN.test(storedReference)) {
      logOperationFailure(
        "confirmed_attempt_missing_reference",
        "SERVICE_UNAVAILABLE",
        orderId
      )
      return errorResponse(
        "SERVICE_UNAVAILABLE",
        "Checkout is temporarily unavailable. Please try again.",
        503
      )
    }

    return errorResponse(
      "CHECKOUT_ALREADY_CONFIRMED",
      "This checkout has already been confirmed.",
      409,
      undefined,
      { order_id: orderId, reference: storedReference }
    )
  }

  const expiresAt =
    typeof attempt.expires_at === "string"
      ? Date.parse(attempt.expires_at)
      : Number.NaN
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    return errorResponse(
      "CHECKOUT_EXPIRED",
      "This checkout session has expired.",
      409
    )
  }

  if (orderStatus !== "pending") {
    return errorResponse(
      "CHECKOUT_EXPIRED",
      "This checkout session has expired.",
      409
    )
  }

  if (
    attemptReference === orderReference &&
    REFERENCE_PATTERN.test(storedReference) &&
    validAuthorizationUrl(attempt.payment_authorization_url)
  ) {
    return successResponse({
      order_id: orderId,
      reference: storedReference,
      authorization_url: attempt.payment_authorization_url,
      checkout_attempt_id: checkoutAttemptId,
      reused: true,
      total_amount_kobo: storedTotal,
    })
  }

  return errorResponse(
    "CHECKOUT_INITIALIZING",
    "Checkout is still being prepared.",
    409,
    2000
  )
}

async function handleCheckout(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders })
  }

  if (req.method !== "POST") {
    return errorResponse(
      "INVALID_REQUEST",
      "Only POST checkout requests are supported.",
      405
    )
  }

  const mediaType = req.headers
    .get("content-type")
    ?.split(";", 1)[0]
    .trim()
    .toLowerCase()

  if (mediaType !== "application/json") {
    return errorResponse(
      "UNSUPPORTED_MEDIA_TYPE",
      "Checkout requests must use application/json.",
      415
    )
  }

  const boundedBody = await readBoundedBody(req)
  if (!boundedBody.ok) {
    return boundedBody.tooLarge
      ? errorResponse(
          "PAYLOAD_TOO_LARGE",
          "The checkout request is too large.",
          413
        )
      : errorResponse(
          "INVALID_REQUEST",
          "The checkout request is invalid.",
          400
        )
  }

  let requestBody: unknown
  try {
    requestBody = JSON.parse(boundedBody.text)
  } catch {
    return errorResponse(
      "INVALID_REQUEST",
      "The checkout request contains malformed JSON.",
      400
    )
  }

  const validation = validateCheckout(requestBody)
  if (!validation.ok) {
    return errorResponse(
      validation.code,
      validation.message,
      validation.status
    )
  }

  const {
    checkout_attempt_id: checkoutAttemptId,
    shipping_address: shippingAddress,
    items,
  } = validation.value

  if (!variantCheckoutAllowed(items)) {
    return errorResponse(
      "INVALID_ITEMS",
      "Variant checkout is not available yet.",
      400
    )
  }

  const accessToken = parseBearerToken(req)
  if (!accessToken) {
    return errorResponse(
      "AUTH_REQUIRED",
      "Sign in to your customer account to continue checkout.",
      401
    )
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  )

  let verifiedUser: { id: string; email?: string | null } | null = null
  try {
    const { data, error: authError } = await supabase.auth.getUser(accessToken)

    if (authError) {
      if (isCredentialAuthError(authError)) {
        return errorResponse(
          "AUTH_REQUIRED",
          "Sign in to your customer account to continue checkout.",
          401
        )
      }

      logOperationFailure("verify_customer_auth", "AUTH_SERVICE_UNAVAILABLE")
      return errorResponse(
        "AUTH_SERVICE_UNAVAILABLE",
        "We couldn't verify your account right now. Please try again.",
        503,
        2000
      )
    }

    verifiedUser = data.user
  } catch {
    logOperationFailure("verify_customer_auth", "AUTH_SERVICE_UNAVAILABLE")
    return errorResponse(
      "AUTH_SERVICE_UNAVAILABLE",
      "We couldn't verify your account right now. Please try again.",
      503,
      2000
    )
  }

  const verifiedCustomerId =
    typeof verifiedUser?.id === "string" ? verifiedUser.id.toLowerCase() : ""
  const customerEmail =
    typeof verifiedUser?.email === "string"
      ? verifiedUser.email.trim().toLowerCase()
      : ""

  if (!UUID_PATTERN.test(verifiedCustomerId) || !customerEmail) {
    return errorResponse(
      "AUTH_REQUIRED",
      "Sign in to your customer account to continue checkout.",
      401
    )
  }

  let profile: { full_name: string | null; phone: string | null } | null = null
  try {
    const { data, error: profileError } = await supabase
      .from("customer_profiles")
      .select("full_name, phone")
      .eq("user_id", verifiedCustomerId)
      .maybeSingle()

    if (profileError) {
      logOperationFailure(
        "verify_customer_profile",
        "AUTH_SERVICE_UNAVAILABLE"
      )
      return errorResponse(
        "AUTH_SERVICE_UNAVAILABLE",
        "We couldn't verify your profile right now. Please try again.",
        503,
        2000
      )
    }

    profile = data
  } catch {
    logOperationFailure(
      "verify_customer_profile",
      "AUTH_SERVICE_UNAVAILABLE"
    )
    return errorResponse(
      "AUTH_SERVICE_UNAVAILABLE",
      "We couldn't verify your profile right now. Please try again.",
      503,
      2000
    )
  }

  const customerName =
    typeof profile?.full_name === "string" ? profile.full_name.trim() : ""
  const customerPhone =
    typeof profile?.phone === "string" ? profile.phone.trim() : ""

  if (
    !hasLengthBetween(customerName, 1, 120) ||
    !hasLengthBetween(customerPhone, 1, 32)
  ) {
    return errorResponse(
      "PROFILE_INCOMPLETE",
      "Complete your customer profile before continuing checkout.",
      403
    )
  }

  const trustedCustomer: TrustedCustomer = {
    id: verifiedCustomerId,
    email: customerEmail,
    name: customerName,
    phone: customerPhone,
  }

  const storefrontUrl = Deno.env.get("STOREFRONT_URL")
  let storefrontOrigin: URL
  try {
    storefrontOrigin = new URL(storefrontUrl ?? "")
  } catch {
    logOperationFailure("validate_storefront_url", "SERVICE_UNAVAILABLE")
    return errorResponse(
      "SERVICE_UNAVAILABLE",
      "Checkout is temporarily unavailable. Please try again.",
      503,
      2000
    )
  }

  const requestFingerprint = await createRequestFingerprint(
    validation.value,
    trustedCustomer
  )
  const existingAttempt = await existingAttemptResponse(
    supabase,
    validation.value,
    requestFingerprint,
    trustedCustomer
  )
  if (existingAttempt) return existingAttempt

  if (checkoutPaused()) {
    return errorResponse(
      "CHECKOUT_PAUSED",
      "Checkout is temporarily paused. Please try again later.",
      503
    )
  }

  if (validation.value.mode === "legacy") {
    return errorResponse(
      "REVIEWED_PRICE_REQUIRED",
      "Review current product prices before starting a new checkout.",
      409
    )
  }

  const expiresAt = new Date(
    Date.now() + CHECKOUT_REUSE_WINDOW_MS
  ).toISOString()
  let constructionData: unknown
  let constructionError: unknown
  try {
    const constructionResult = await supabase.rpc("construct_trusted_checkout_order", {
      p_checkout_attempt_id: checkoutAttemptId,
      p_customer_id: verifiedCustomerId,
      p_customer_email: customerEmail,
      p_customer_name: customerName,
      p_customer_phone: customerPhone,
      p_shipping_address: shippingAddress,
      p_request_fingerprint: requestFingerprint,
      p_expires_at: expiresAt,
      p_items: items,
    })
    constructionData = constructionResult.data
    constructionError = constructionResult.error
  } catch {
    logOperationFailure("construct_trusted_checkout_order_transport", "SERVICE_UNAVAILABLE")
    const recoveredAttempt = await existingAttemptResponse(
      supabase, validation.value, requestFingerprint, trustedCustomer
    )
    if (recoveredAttempt) return recoveredAttempt
    return errorResponse("CHECKOUT_INITIALIZING",
      "Checkout is still being prepared.", 503, 2000)
  }

  if (constructionError) {
    const failure = classifyTrustedConstructionError(constructionError)
    logOperationFailure("construct_trusted_checkout_order", failure.code)
    if (failure.code === "SERVICE_UNAVAILABLE") {
      const recoveredAttempt = await existingAttemptResponse(
        supabase, validation.value, requestFingerprint, trustedCustomer
      )
      if (recoveredAttempt) return recoveredAttempt
    }
    return errorResponse(
      failure.code,
      failure.message,
      failure.status,
      failure.retryAfterMs
    )
  }

  const construction = parseTrustedConstructionResult(
    constructionData,
    items.length
  )
  if (!construction) {
    logOperationFailure(
      "validate_trusted_checkout_construction",
      "SERVICE_UNAVAILABLE"
    )
    const recoveredAttempt = await existingAttemptResponse(
      supabase, validation.value, requestFingerprint, trustedCustomer
    )
    if (recoveredAttempt) return recoveredAttempt
    return errorResponse("CHECKOUT_INITIALIZING",
      "Checkout is still being prepared.", 503, 2000)
  }

  if (construction.outcome === "already_constructed") {
    const recoveredAttempt = await existingAttemptResponse(
      supabase,
      validation.value,
      requestFingerprint,
      trustedCustomer
    )
    if (recoveredAttempt) return recoveredAttempt

    logOperationFailure(
      "recover_trusted_checkout_construction",
      "SERVICE_UNAVAILABLE",
      construction.orderId
    )
    return errorResponse(
      "SERVICE_UNAVAILABLE",
      "Checkout is temporarily unavailable. Please try again.",
      503,
      2000
    )
  }

  const orderId = construction.orderId
  const paystackAmount = construction.totalAmountKobo
  const reviewedTotal = items.reduce(
    (total, item) => total + BigInt(item.reviewed_unit_amount_kobo!) * BigInt(item.quantity),
    0n
  )
  if (reviewedTotal !== BigInt(paystackAmount)) {
    logOperationFailure("validate_reviewed_checkout_total", "SERVICE_UNAVAILABLE", orderId)
    return errorResponse("CHECKOUT_INITIALIZING",
      "Checkout is still being prepared.", 503, 2000)
  }

  const callbackUrl = new URL("/payment-success", storefrontOrigin)
  callbackUrl.searchParams.set("order", orderId)

  // This 30-minute window controls Marketa's safe response reuse. It does not
  // guarantee the lifetime of Paystack's underlying authorization link.
  let paystackResponse: Response
  try {
    paystackResponse = await fetch(
      "https://api.paystack.co/transaction/initialize",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${Deno.env.get("PAYSTACK_SECRET_KEY")}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: customerEmail,
          amount: paystackAmount,
          currency: "NGN",
          callback_url: callbackUrl.toString(),
          metadata: {
            order_id: orderId,
            customer_phone: customerPhone,
          },
        }),
      }
    )
  } catch {
    logOperationFailure(
      "initialize_paystack",
      "PAYMENT_INITIALIZATION_FAILED",
      orderId
    )
    return errorResponse(
      "CHECKOUT_INITIALIZING",
      "Checkout is still being prepared.",
      503,
      2000
    )
  }

  let paystackData: unknown = null
  try {
    paystackData = await paystackResponse.json()
  } catch {
    // The controlled response below handles malformed provider JSON.
  }

  const paystackPayload = isPlainObject(paystackData) ? paystackData : null
  const paystackResult =
    paystackPayload && isPlainObject(paystackPayload.data)
      ? paystackPayload.data
      : null
  const reference =
    paystackResult && typeof paystackResult.reference === "string"
      ? paystackResult.reference
      : ""
  const authorizationUrl =
    paystackResult && typeof paystackResult.authorization_url === "string"
      ? paystackResult.authorization_url
      : ""

  if (
    !paystackResponse.ok ||
    paystackPayload?.status !== true ||
    !REFERENCE_PATTERN.test(reference) ||
    !validAuthorizationUrl(authorizationUrl)
  ) {
    logOperationFailure(
      "validate_paystack_response",
      "PAYMENT_INITIALIZATION_FAILED",
      orderId
    )
    return errorResponse(
      "PAYMENT_INITIALIZATION_FAILED",
      "Checkout is temporarily unavailable. Please try again.",
      502
    )
  }

  const { data: updatedOrder, error: paymentReferenceError } = await supabase
    .from("orders")
    .update({ payment_ref: reference })
    .eq("id", orderId)
    .eq("checkout_attempt_id", checkoutAttemptId)
    .select("id")
    .single()

  if (paymentReferenceError || !updatedOrder) {
    logOperationFailure(
      "persist_payment_ref_reconciliation_required",
      "SERVICE_UNAVAILABLE",
      orderId
    )
    return errorResponse(
      "CHECKOUT_INITIALIZING",
      "Checkout is still being prepared.",
      503,
      2000
    )
  }

  const { data: updatedAttempt, error: attemptUpdateError } = await supabase
    .from("checkout_attempts")
    .update({
      payment_reference: reference,
      payment_authorization_url: authorizationUrl,
      updated_at: new Date().toISOString(),
    })
    .eq("checkout_attempt_id", checkoutAttemptId)
    .eq("order_id", orderId)
    .select("checkout_attempt_id")
    .single()

  if (attemptUpdateError || !updatedAttempt) {
    logOperationFailure(
      "persist_checkout_authorization_reconciliation_required",
      "SERVICE_UNAVAILABLE",
      orderId
    )
    return errorResponse(
      "CHECKOUT_INITIALIZING",
      "Checkout is still being prepared.",
      503,
      2000
    )
  }

  return successResponse({
    order_id: orderId,
    reference,
    authorization_url: authorizationUrl,
    checkout_attempt_id: checkoutAttemptId,
    reused: false,
    total_amount_kobo: paystackAmount,
  })
}

serve(async (req) => {
  try {
    return await handleCheckout(req)
  } catch {
    logOperationFailure("unexpected_checkout_failure", "SERVICE_UNAVAILABLE")
    return errorResponse(
      "SERVICE_UNAVAILABLE",
      "Checkout is temporarily unavailable. Please try again.",
      503,
      2000
    )
  }
})
