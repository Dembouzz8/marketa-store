"use client"

import { useRouter } from "next/navigation"
import { catalogueHref, type CatalogueParams, type CatalogueSort } from "@/lib/catalogue"
import { HOMEPAGE_SORT_OPTIONS } from "@/lib/homepage-discovery"

export function CatalogueSortControl({ params }: { params: CatalogueParams }) {
  const router = useRouter()
  return <label className="rd-sort">Sort
    <select aria-label="Sort products" value={params.sort} onChange={(event) =>
      router.push(catalogueHref(params, { sort: event.target.value as CatalogueSort, page: 1 }))}>
      {HOMEPAGE_SORT_OPTIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
    </select>
  </label>
}
