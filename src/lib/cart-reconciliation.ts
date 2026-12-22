import { normalizeCartUuid } from "@/lib/cart-model"
import {
  isPricedDetailSnapshotConsistent,
  parseCataloguePrice,
  parsePricedPublicVariantProjection,
  parsePublicKobo,
} from "@/lib/public-pricing"
import { createSupabaseBrowserClient } from "@/lib/supabase-browser"
import type { CartItem, StorefrontProduct } from "@/types"

export type CartPriceObservation =
  | { status: "current"; unit_amount_kobo: number; stock: number }
  | { status: "unavailable" | "sold_out" | "retry"; stock?: number }

export type CartPriceReader = (items: readonly CartItem[]) => Promise<Map<string, CartPriceObservation>>

/** At most two product reads and 50 variant RPCs per cycle. */
export const readCurrentCartPrices: CartPriceReader = async (items) => {
  const result = new Map<string, CartPriceObservation>()
  const boundedItems = items.slice(0, 50)
  for (const item of items.slice(50)) result.set(item.cartLineId, { status: "retry" })
  const parents = [...new Set(boundedItems.map((item) => item.product.id))]
  const client = createSupabaseBrowserClient()
  const rows = new Map<string, StorefrontProduct>()
  const failedParents = new Set<string>()

  for (let offset = 0; offset < parents.length; offset += 25) {
    const batch = parents.slice(offset, offset + 25)
    try {
      const response = await client.from("public_storefront_products")
        .select("*").in("id", batch)
      if (response.error || !Array.isArray(response.data)) throw new Error("Public read failed")
      for (const row of response.data) {
        const id = normalizeCartUuid(row.id)
        if (!id || !batch.includes(id) || rows.has(id)) throw new Error("Contradictory public rows")
        rows.set(id, row as StorefrontProduct)
      }
    } catch {
      for (const id of batch) failedParents.add(id)
    }
  }

  const projections = new Map<string, ReturnType<typeof parsePricedPublicVariantProjection>>()
  const variantParents = [...new Set(boundedItems.filter((item) => item.kind === "variant")
    .map((item) => item.product.id))]
  for (const parentId of variantParents) {
    if (failedParents.has(parentId) || !rows.has(parentId)) continue
    if (rows.get(parentId)?.variant_mode === "none") continue
    try {
      const response = await client.rpc("get_public_product_variant_projection", {
        p_product_id: parentId,
      })
      if (response.error) throw new Error("Projection read failed")
      const projection = parsePricedPublicVariantProjection(response.data, parentId)
      const product = rows.get(parentId)!
      if (!projection || !isPricedDetailSnapshotConsistent(product, projection)) {
        throw new Error("Contradictory public snapshots")
      }
      projections.set(parentId, projection)
    } catch {
      failedParents.add(parentId)
    }
  }

  for (const item of boundedItems) {
    const product = rows.get(item.product.id)
    if (failedParents.has(item.product.id)) {
      result.set(item.cartLineId, { status: "retry" })
    } else if (!product) {
      result.set(item.cartLineId, { status: "unavailable" })
    } else if (item.kind === "ordinary") {
      const price = parseCataloguePrice(product)
      if (product.variant_mode !== "none") {
        result.set(item.cartLineId, { status: "unavailable" })
      } else if (price.kind !== "fixed") {
        result.set(item.cartLineId, { status: "retry" })
      } else if (product.stock <= 0) {
        result.set(item.cartLineId, { status: "sold_out", stock: 0 })
      } else {
        result.set(item.cartLineId, { status: "current",
          unit_amount_kobo: price.minKobo, stock: product.stock })
      }
    } else {
      const projection = projections.get(item.product.id)
      if (product.variant_mode !== item.variant.variant_mode) {
        result.set(item.cartLineId, { status: "unavailable" })
        continue
      }
      if (!projection) {
        result.set(item.cartLineId, { status: "retry" })
        continue
      }
      const combination = projection.combinations.find((value) =>
        value.variant_id === item.variant.variant_id)
      if (!combination) {
        result.set(item.cartLineId, { status: "unavailable" })
      } else if (combination.stock <= 0) {
        result.set(item.cartLineId, { status: "sold_out", stock: 0 })
      } else if (parsePublicKobo(combination.unit_amount_kobo) === null
        || combination.selections.length !== item.variant.selected_options.length
        || combination.selections.some((selection) => !item.variant.selected_options.some(
          (option) => option.axis_id === selection.axis_id && option.value_id === selection.value_id))) {
        result.set(item.cartLineId, { status: "retry" })
      } else {
        result.set(item.cartLineId, { status: "current",
          unit_amount_kobo: combination.unit_amount_kobo!, stock: combination.stock })
      }
    }
  }
  return result
}
