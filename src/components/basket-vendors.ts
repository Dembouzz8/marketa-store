"use client"

import type { SupabaseClient } from "@supabase/supabase-js"
import { useEffect, useState } from "react"

import type { BasketVendors } from "@/lib/basket-presentation"

/** Public display metadata. Never used for cart, order or payment authority. */
export function useBasketVendors(productIds: readonly string[], open: boolean, client: SupabaseClient) {
  const key = [...new Set(productIds)].sort().join(",")
  const [resolved, setResolved] = useState<{ key: string; vendors: BasketVendors } | null>(null)
  useEffect(() => {
    if (!open || !key) return
    let current = true
    const controller = new AbortController()
    void (async () => {
      const products = await client.from("public_storefront_products").select("id, vendor_id")
        .in("id", key.split(",")).abortSignal(controller.signal)
      if (products.error || !products.data?.length) return
      const vendorIds = [...new Set(products.data.map(product => product.vendor_id as string))]
      const vendors = await client.from("public_active_vendors").select("id, name")
        .in("id", vendorIds).abortSignal(controller.signal)
      if (!current || vendors.error) return
      const names = new Map((vendors.data ?? []).map(vendor => [vendor.id, vendor.name]))
      const display: Record<string, { id: string; name: string }> = {}
      for (const product of products.data) {
        const name = names.get(product.vendor_id)
        if (typeof name === "string" && name.trim()) display[product.id] = { id: product.vendor_id, name }
      }
      setResolved({ key, vendors: display })
    })().catch(() => { /* Missing display metadata must not change checkout eligibility. */ })
    return () => { current = false; controller.abort() }
  }, [key, open, client])
  return resolved?.key === key ? resolved.vendors : {}
}
