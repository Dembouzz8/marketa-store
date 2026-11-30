import type { StorefrontProduct } from "@/types"

/** The public projection includes only eligible, active variant combinations. */
export function getStorefrontAvailableStock(product: StorefrontProduct): number {
  if (product.variant_mode === "none") return product.stock
  return product.has_in_stock_combination ? product.available_stock : 0
}
