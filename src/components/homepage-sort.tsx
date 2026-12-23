"use client"

import { useRouter } from "next/navigation"

import { homepageShopHref, HOMEPAGE_SORT_OPTIONS } from "@/lib/homepage-discovery"
import type { CatalogueSort } from "@/lib/catalogue"

export function HomepageSort({ category, sort }: { category: string; sort: CatalogueSort }) {
  const router = useRouter()

  return <label className="muse-home-sort">Sort
    <select aria-label="Sort homepage products" value={sort}
      onChange={(event) => router.push(homepageShopHref(category, event.target.value as CatalogueSort))}>
      {HOMEPAGE_SORT_OPTIONS.map((option) => (
        <option key={option.value} value={option.value}>{option.label}</option>
      ))}
    </select>
  </label>
}
