import { parsePublicProductVariantProjection } from "@/lib/public-product-variants"
import type {
  PricedPublicProductVariantProjection,
  ProductVariantMode,
  PublicProductVariantProjection,
  StorefrontProduct,
} from "@/types"

export const MAX_PUBLIC_AMOUNT_KOBO = 999_999_999_999

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** PostgreSQL bigint can arrive as a JSON number or a decimal string. */
export function parsePublicKobo(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value > 0 && value <= MAX_PUBLIC_AMOUNT_KOBO
      ? value : null
  }
  if (typeof value === "string" && /^[1-9]\d*$/u.test(value)) {
    const parsed = Number(value)
    return Number.isSafeInteger(parsed) && parsed <= MAX_PUBLIC_AMOUNT_KOBO
      ? parsed : null
  }
  return null
}

/** Convert an exact NGN value to kobo without rounding malformed input. */
export function parsePublicNaira(value: unknown, allowZero = false): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null
  if (typeof value === "number" && !Number.isFinite(value)) return null
  const text = String(value)
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/u.exec(text)
  if (!match) return null
  const kobo = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"))
  if (allowZero && kobo === 0) return 0
  return parsePublicKobo(kobo)
}

export type CataloguePrice =
  | { kind: "fixed"; minKobo: number; maxKobo: number }
  | { kind: "ranged"; minKobo: number; maxKobo: number }
  | { kind: "out-of-stock" }
  | { kind: "invalid" }

export function parseCataloguePrice(product: unknown): CataloguePrice {
  if (!record(product) || !Object.hasOwn(product, "catalogue_min_amount_kobo")
    || !Object.hasOwn(product, "catalogue_max_amount_kobo")) return { kind: "invalid" }
  const mode = product.variant_mode as ProductVariantMode
  if (!["none", "size", "colour", "size_colour", "options"].includes(mode)) {
    return { kind: "invalid" }
  }
  if (!Number.isSafeInteger(product.stock) || Number(product.stock) < 0
    || !Number.isSafeInteger(product.available_stock) || Number(product.available_stock) < 0
    || typeof product.has_in_stock_combination !== "boolean") return { kind: "invalid" }
  if (mode !== "none" && product.stock !== 0) return { kind: "invalid" }
  const minimum = product.catalogue_min_amount_kobo
  const maximum = product.catalogue_max_amount_kobo
  if (mode !== "none" && minimum === null && maximum === null) {
    return product.available_stock === 0 && product.has_in_stock_combination === false
      ? { kind: "out-of-stock" } : { kind: "invalid" }
  }
  const minKobo = parsePublicKobo(minimum)
  const maxKobo = parsePublicKobo(maximum)
  if (minKobo === null || maxKobo === null || minKobo > maxKobo) return { kind: "invalid" }
  if (mode === "none") {
    if (product.available_stock !== product.stock || product.has_in_stock_combination !== false) {
      return { kind: "invalid" }
    }
    const baseKobo = parsePublicNaira(product.price)
    if (baseKobo === null || minKobo !== baseKobo || maxKobo !== baseKobo) {
      return { kind: "invalid" }
    }
  } else if (parsePublicNaira(product.price) === null
    || Number(product.available_stock) <= 0 || product.has_in_stock_combination !== true) {
    return { kind: "invalid" }
  }
  return minKobo === maxKobo
    ? { kind: "fixed", minKobo, maxKobo }
    : { kind: "ranged", minKobo, maxKobo }
}

export function formatPublicKobo(kobo: number): string {
  return new Intl.NumberFormat("en-NG", {
    style: "currency", currency: "NGN",
    minimumFractionDigits: kobo % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(kobo / 100)
}

export function cataloguePriceLabel(product: StorefrontProduct): string {
  const price = parseCataloguePrice(product)
  if (price.kind === "out-of-stock") return "Out of stock"
  if (price.kind === "invalid") return "Price unavailable"
  return `${price.kind === "ranged" ? "From " : ""}${formatPublicKobo(price.minKobo)}`
}

/** Keep the cart model's structural contract separate from public price data. */
export function stripPublicCombinationPrices(input: unknown): unknown {
  if (!record(input) || !Array.isArray(input.combinations)) return input
  if (!input.combinations.every((value) => record(value)
    && Object.hasOwn(value, "unit_amount_kobo"))) return input
  return {
    ...input,
    combinations: input.combinations.map((value) => {
      const { unit_amount_kobo: _price, ...structure } = value as Record<string, unknown>
      void _price
      return structure
    }),
  }
}

/** Every price shown on a detail page comes from compatible explicit combinations. */
export function getPricedSelectionPrice(
  projection: PricedPublicProductVariantProjection,
  selections: Readonly<Record<string, string>>
): CataloguePrice {
  for (const [axisId, valueId] of Object.entries(selections)) {
    const axis = projection.axes.find((candidate) => candidate.id === axisId)
    if (!axis?.values.some((value) => value.id === valueId)) return { kind: "invalid" }
  }

  const compatible = projection.combinations.filter((combination) =>
    Object.entries(selections).every(([axisId, valueId]) =>
      combination.selections.some((selection) =>
        selection.axis_id === axisId && selection.value_id === valueId
      )
    )
  )
  if (compatible.length === 0) return { kind: "invalid" }
  const available = compatible.filter((combination) => combination.stock > 0)
  if (available.length === 0) return { kind: "out-of-stock" }

  const prices = available.map((combination) => parsePublicKobo(combination.unit_amount_kobo))
  if (prices.some((amount) => amount === null)) return { kind: "invalid" }
  const amounts = prices as number[]
  const minKobo = Math.min(...amounts)
  const maxKobo = Math.max(...amounts)
  return { kind: minKobo === maxKobo ? "fixed" : "ranged", minKobo, maxKobo }
}

/** The product row and RPC are separate reads; contradictory snapshots fail closed. */
export function isPricedDetailSnapshotConsistent(
  product: StorefrontProduct,
  projection: PricedPublicProductVariantProjection
): boolean {
  if (product.variant_mode === "none" || typeof product.id !== "string"
    || product.id.toLowerCase() !== projection.product_id
    || product.variant_mode !== projection.variant_mode) return false
  const availableStock = projection.combinations.reduce(
    (total, combination) => total + combination.stock, 0
  )
  if (product.available_stock !== availableStock
    || product.has_in_stock_combination !== (availableStock > 0)) return false

  const rowPrice = parseCataloguePrice(product)
  const detailPrice = getPricedSelectionPrice(projection, {})
  if (rowPrice.kind !== detailPrice.kind) return false
  if (rowPrice.kind === "invalid") return false
  if (rowPrice.kind === "out-of-stock") return true
  return (detailPrice.kind === "fixed" || detailPrice.kind === "ranged")
    && rowPrice.minKobo === detailPrice.minKobo
    && rowPrice.maxKobo === detailPrice.maxKobo
}

/** Derive the unchanged cart builder input from the same validated priced JSON. */
export function toStructuralPublicVariantProjection(
  projection: PricedPublicProductVariantProjection
): PublicProductVariantProjection {
  return {
    product_id: projection.product_id,
    variant_mode: projection.variant_mode,
    axes: projection.axes,
    combinations: projection.combinations.map(({ variant_id, stock, selections }) =>
      ({ variant_id, stock, selections })
    ),
  }
}

export function parsePricedPublicVariantProjection(
  input: unknown,
  productId: string
): PricedPublicProductVariantProjection | null {
  if (!record(input) || !Array.isArray(input.combinations)
    || !input.combinations.every((value) => record(value)
      && Object.hasOwn(value, "unit_amount_kobo"))) return null
  const rawCombinations: unknown[] = input.combinations
  const structure = parsePublicProductVariantProjection(stripPublicCombinationPrices(input), productId)
  if (!structure || structure.combinations.length !== rawCombinations.length) return null
  const pricesByVariantId = new Map(rawCombinations.map((value) => {
    const raw = value as Record<string, unknown>
    return [(raw.variant_id as string).toLowerCase(), raw.unit_amount_kobo] as const
  }))
  const combinations = structure.combinations.map((combination) => {
    if (!pricesByVariantId.has(combination.variant_id)) return null
    const rawPrice = pricesByVariantId.get(combination.variant_id)
    const amount = rawPrice === null ? null : parsePublicKobo(rawPrice)
    if (rawPrice !== null && amount === null) return null
    if (combination.stock > 0 && amount === null) return null
    return { ...combination, unit_amount_kobo: amount }
  })
  if (combinations.some((value) => value === null)) return null
  return { ...structure, combinations: combinations as PricedPublicProductVariantProjection["combinations"] }
}
