"use client"

import { StorefrontStatus } from "@/components/storefront-status"

export default function VendorStorefrontError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <StorefrontStatus icon="error" title="We could not load this store" description="There was a problem reaching the vendor storefront. Please try again." reset={reset} href="/vendors" linkLabel="View all vendors" />
}
