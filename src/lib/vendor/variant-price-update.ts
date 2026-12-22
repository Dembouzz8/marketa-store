import {
  parseStoredPriceOverride,
  vendorPriceToRpcNumeric,
  type VendorPriceChoice,
  type VerifiedPriceOverride,
} from "@/lib/vendor/variant-pricing"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type VendorPriceUpdateResult =
  | { status: "confirmed"; outcome: "updated" | "no_change"; priceOverride: number | null }
  | { status: "conflict"; outcome: "conflict"; storedPriceOverride: number | null; desired: VendorPriceChoice }
  | { status: "rejected"; outcome: "invalid_input" | "invalid_state" | "access_denied" | "not_found" | "operation_failed"; message: string }
  | { status: "uncertain"; message: string }

type RpcClient = {
  rpc: (
    name: string,
    args: {
      p_variant_id: string
      p_price_override: number | null
      p_expected_price_override: number | null
    }
  ) => PromiseLike<{ data: unknown; error: unknown }>
}

const rejectedMessages = {
  invalid_input: "The price is invalid. Review it and refresh before saving again.",
  invalid_state: "This combination is not eligible for a price update. Refresh it.",
  access_denied: "Your seller account cannot update this combination's price.",
  not_found: "This combination is unavailable to your seller account.",
  operation_failed: "The price update could not be completed. Refresh before trying again.",
} as const

const uncertainMessage = "The price update could not be confirmed. Refresh the stored price before deciding whether to save again."

export async function updateVendorVariantPrice(
  client: RpcClient,
  variantId: string,
  expected: VerifiedPriceOverride,
  desired: VendorPriceChoice
): Promise<VendorPriceUpdateResult> {
  if (typeof variantId !== "string" || !UUID.test(variantId) ||
      !expected || typeof expected !== "object" || Array.isArray(expected) ||
      expected.valid !== true || !Object.prototype.hasOwnProperty.call(expected, "price") ||
      !desired || typeof desired !== "object" || Array.isArray(desired) ||
      !Object.prototype.hasOwnProperty.call(desired, "price") ||
      (desired.mode !== "inherit" && desired.mode !== "custom") ||
      (desired.mode === "inherit" && desired.price !== null) ||
      (desired.mode === "custom" && desired.price === null)) {
    return { status: "rejected", outcome: "invalid_input", message: rejectedMessages.invalid_input }
  }
  const expectedNaira = expected.price === null ? null : vendorPriceToRpcNumeric(expected.price)
  const desiredNaira = desired.mode === "inherit" ? null : vendorPriceToRpcNumeric(desired.price)
  if ((expected.price !== null && expectedNaira === null) ||
      (desired.mode === "custom" && desiredNaira === null)) {
    return { status: "rejected", outcome: "invalid_input", message: rejectedMessages.invalid_input }
  }

  let response: unknown
  try {
    response = await client.rpc("update_vendor_product_variant_price", {
      p_variant_id: variantId,
      p_price_override: desiredNaira,
      p_expected_price_override: expectedNaira,
    })
  } catch {
    return { status: "uncertain", message: uncertainMessage }
  }
  if (!response || typeof response !== "object" || Array.isArray(response) ||
      !Object.prototype.hasOwnProperty.call(response, "data") ||
      !Object.prototype.hasOwnProperty.call(response, "error")) {
    return { status: "uncertain", message: uncertainMessage }
  }
  const envelope = response as { data: unknown; error: unknown }
  if (envelope.error || !Array.isArray(envelope.data) || envelope.data.length !== 1) {
    return { status: "uncertain", message: uncertainMessage }
  }
  const row: unknown = envelope.data[0]
  if (!row || typeof row !== "object" || Array.isArray(row)) {
    return { status: "uncertain", message: uncertainMessage }
  }
  const value = row as Record<string, unknown>
  const stored = parseStoredPriceOverride(value, "result_price_override")
  if (!stored.valid || !Object.prototype.hasOwnProperty.call(value, "variant_id") ||
      typeof value.outcome !== "string") {
    return { status: "uncertain", message: uncertainMessage }
  }
  const resultNaira = stored.price?.naira ?? null
  if (value.outcome === "updated" || value.outcome === "no_change") {
    if (value.variant_id !== variantId || resultNaira !== desiredNaira ||
        (value.outcome === "no_change" && expectedNaira !== desiredNaira) ||
        (value.outcome === "updated" && expectedNaira === desiredNaira)) {
      return { status: "uncertain", message: uncertainMessage }
    }
    return { status: "confirmed", outcome: value.outcome, priceOverride: resultNaira }
  }
  if (value.outcome === "conflict") {
    if (value.variant_id !== variantId) return { status: "uncertain", message: uncertainMessage }
    return { status: "conflict", outcome: "conflict", storedPriceOverride: resultNaira, desired }
  }
  if (Object.prototype.hasOwnProperty.call(rejectedMessages, value.outcome)) {
    const outcome = value.outcome as keyof typeof rejectedMessages
    const expectedIdentity = outcome === "invalid_state" ? variantId : null
    if (value.variant_id !== expectedIdentity || resultNaira !== null) {
      return { status: "uncertain", message: uncertainMessage }
    }
    return { status: "rejected", outcome, message: rejectedMessages[outcome] }
  }
  return { status: "uncertain", message: uncertainMessage }
}
