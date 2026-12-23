import type { CatalogueSort } from "@/lib/catalogue"

export const HOMEPAGE_SORT_OPTIONS = [
  { value: "newest", label: "Newest first" },
  { value: "price-asc", label: "Price: low to high" },
  { value: "price-desc", label: "Price: high to low" },
] as const

export function homepageShopHref(category: string, sort: CatalogueSort): string {
  const params = new URLSearchParams()
  if (category) params.set("category", category)
  if (sort !== "newest") params.set("sort", sort)
  const query = params.toString()
  return `${query ? `/?${query}` : "/"}#shop`
}
