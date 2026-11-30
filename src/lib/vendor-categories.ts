import { categoryMatchesSlug, STORE_CATEGORIES } from "@/lib/storefront"
import type { VendorOptionCategory } from "@/types"

// The vendor reference RPC exposes only active categories to an active seller.
// Keep its names aligned with the public catalogue before offering them for sale.
export function parseVendorCategories(rows: unknown): VendorOptionCategory[] | null {
  if (!Array.isArray(rows) || rows.length !== 1) return null
  const row = rows[0]
  if (!row || typeof row !== "object" || row.outcome !== "ok") return null
  const categories = row.reference_data?.categories
  if (!Array.isArray(categories) || categories.length === 0) return null

  const seen = new Set<string>()
  const parsed: VendorOptionCategory[] = []
  for (const value of categories) {
    if (!value || typeof value !== "object") return null
    const { code, name, sort_order: sortOrder } = value
    if (
      typeof code !== "string" ||
      typeof name !== "string" ||
      !Number.isSafeInteger(sortOrder) ||
      sortOrder < 0 ||
      seen.has(code) ||
      !STORE_CATEGORIES.some((category) => category.slug === code && category.name === name)
    ) {
      return null
    }
    seen.add(code)
    parsed.push({ code, name, sort_order: sortOrder })
  }
  return parsed.sort((a, b) => a.sort_order - b.sort_order || a.code.localeCompare(b.code))
}

export function resolveVendorCategoryCode(
  product: { category: string | null; category_code: string | null },
  categories: VendorOptionCategory[]
): string | null {
  if (product.category_code) {
    return categories.some((category) => category.code === product.category_code)
      ? product.category_code
      : null
  }
  return (
    categories.find(
      (category) => product.category && categoryMatchesSlug(product.category, category.code)
    )?.code ?? null
  )
}
