import type {
  PricedProductVariant,
  PricedVendorProductOptionConfiguration,
  VendorProductOptionConfiguration,
} from "@/types"

export const MAX_VENDOR_PRICE_KOBO = 999_999_999_999
const DECIMAL = /^\d+(?:\.\d{1,2})?$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type VendorPrice = Readonly<{ kobo: number; naira: number }>
export type VerifiedPriceOverride = Readonly<{
  valid: true
  price: VendorPrice | null
}>
export type PriceReadResult = VerifiedPriceOverride | Readonly<{ valid: false }>
export type VendorPriceChoice =
  | Readonly<{ mode: "inherit"; price: null }>
  | Readonly<{ mode: "custom"; price: VendorPrice }>

function decimalToPrice(text: string): VendorPrice | null {
  if (text.length > 64 || !DECIMAL.test(text)) return null
  const [whole, fraction = ""] = text.split(".")
  const kobo = BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, "0") || "0")
  if (kobo < BigInt(1) || kobo > BigInt(MAX_VENDOR_PRICE_KOBO)) return null
  const amount = Number(kobo) / 100
  if (!Number.isFinite(amount) || !Number.isSafeInteger(Number(kobo))) return null
  return { kobo: Number(kobo), naira: amount }
}

// UI text may have surrounding whitespace and leading zeroes. Commas, spaces
// inside the number, signs and exponent notation are never accepted.
export function parseVendorPriceText(input: string): VendorPrice | null {
  if (typeof input !== "string") return null
  return decimalToPrice(input.trim())
}

export function parseVendorPriceChoice(
  mode: "inherit" | "custom",
  customText?: string
): VendorPriceChoice | null {
  if (mode === "inherit") return { mode: "inherit", price: null }
  if (mode !== "custom" || typeof customText !== "string") return null
  const price = parseVendorPriceText(customText)
  return price ? { mode: "custom", price } : null
}

// PostgreSQL numeric may arrive as a JSON number or decimal string. A missing
// field is invalid; only an explicit null means inheritance.
export function parseStoredPriceOverride(
  row: unknown,
  field = "price_override"
): PriceReadResult {
  if (!row || typeof row !== "object" || Array.isArray(row) ||
      !Object.prototype.hasOwnProperty.call(row, field)) return { valid: false }
  const value = (row as Record<string, unknown>)[field]
  if (value === null) return { valid: true, price: null }
  if (typeof value !== "string" && typeof value !== "number") {
    return { valid: false }
  }
  if (typeof value === "number" && !Number.isFinite(value)) {
    return { valid: false }
  }
  const price = decimalToPrice(String(value))
  if (!price || (typeof value === "number" && price.naira !== value)) {
    return { valid: false }
  }
  return { valid: true, price }
}

export function vendorPriceToRpcNumeric(price: unknown): number | null {
  if (!isRecord(price) || typeof price.kobo !== "number" ||
      !Number.isSafeInteger(price.kobo) || price.kobo < 1 ||
      price.kobo > MAX_VENDOR_PRICE_KOBO ||
      typeof price.naira !== "number" || !Number.isFinite(price.naira) ||
      price.naira !== price.kobo / 100) return null
  const reparsed = decimalToPrice(String(price.naira))
  return reparsed?.kobo === price.kobo ? price.naira : null
}

export type EffectiveVendorPrice =
  | Readonly<{ valid: false }>
  | Readonly<{
      valid: true
      source: "inherited" | "custom"
      parent: VendorPrice
      override: VendorPrice | null
      effective: VendorPrice
    }>

export function resolveVendorCombinationPrice(
  parent: unknown,
  row: unknown
): EffectiveVendorPrice {
  const parentRead = parseStoredPriceOverride({ price_override: parent })
  const overrideRead = parseStoredPriceOverride(row)
  if (!parentRead.valid || !parentRead.price || !overrideRead.valid) {
    return { valid: false }
  }
  return {
    valid: true,
    source: overrideRead.price === null ? "inherited" : "custom",
    parent: parentRead.price,
    override: overrideRead.price,
    effective: overrideRead.price ?? parentRead.price,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value)
}

// VP-D2 must add price_override to both the edit-page and refresh SELECTs,
// then use this parser before pricing controls consume any row.
export function parsePricedBasicVariants(
  rows: unknown,
  productId: string,
  vendorId: string
): PricedProductVariant[] | null {
  if (!Array.isArray(rows) || !UUID.test(productId) || !UUID.test(vendorId)) return null
  const parsed: PricedProductVariant[] = []
  const seenIds = new Set<string>()
  for (const row of rows) {
    const override = parseStoredPriceOverride(row)
    if (!isRecord(row) || !override.valid || typeof row.id !== "string" ||
        !UUID.test(row.id) || seenIds.has(row.id.toLowerCase()) ||
        row.product_id !== productId || row.vendor_id !== vendorId ||
        !Number.isSafeInteger(row.stock) || (row.stock as number) < 0 ||
        (row.stock as number) > 2_147_483_647 ||
        !Number.isSafeInteger(row.stock_version) ||
        (row.stock_version as number) < 0 ||
        typeof row.is_active !== "boolean" ||
        typeof row.created_at !== "string" ||
        typeof row.updated_at !== "string" ||
        !(row.size === null || typeof row.size === "string") ||
        !(row.colour === null || typeof row.colour === "string") ||
        !(row.size_normalized === null || typeof row.size_normalized === "string") ||
        !(row.colour_normalized === null || typeof row.colour_normalized === "string")) return null
    seenIds.add(row.id.toLowerCase())
    parsed.push({
      ...(row as unknown as PricedProductVariant),
      price_override: override.price?.naira ?? null,
    })
  }
  return parsed
}

// The existing structural parser remains the source of axes, identities,
// inventory and publication state. This overlay checks the new RPC field
// without weakening that parser or changing the visible manager in VP-D1.
export function attachPricedOptionVariants(
  configuration: VendorProductOptionConfiguration,
  rawConfiguration: unknown
): PricedVendorProductOptionConfiguration | null {
  if (!isRecord(rawConfiguration)) return null
  const rawVariants = rawConfiguration.variants
  if (rawConfiguration.product_id !== configuration.product_id ||
      rawConfiguration.category_code !== configuration.category_code ||
      rawConfiguration.variant_mode !== configuration.variant_mode ||
      rawConfiguration.is_active !== configuration.is_active ||
      rawConfiguration.parent_stock !== configuration.parent_stock ||
      !Array.isArray(rawVariants) ||
      rawVariants.length !== configuration.variants.length) return null
  const variants = configuration.variants.map((variant, index) => {
    const raw = rawVariants[index]
    const override = parseStoredPriceOverride(raw)
    if (!isRecord(raw) || raw.id !== variant.id || !override.valid ||
        raw.stock !== variant.stock ||
        raw.stock_version !== variant.stock_version ||
        raw.is_active !== variant.is_active ||
        !Array.isArray(raw.selected_value_ids) ||
        raw.selected_value_ids.length !== variant.selected_value_ids.length ||
        raw.selected_value_ids.some((id, valueIndex) =>
          id !== variant.selected_value_ids[valueIndex])) return null
    return { ...variant, price_override: override.price?.naira ?? null }
  })
  if (variants.some((variant) => variant === null)) return null
  return {
    ...configuration,
    variants: variants as PricedVendorProductOptionConfiguration["variants"],
  }
}
