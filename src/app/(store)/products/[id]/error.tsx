"use client"

import { StorefrontStatus } from "@/components/storefront-status"

export default function ProductDetailError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <StorefrontStatus icon="error" title="We could not load this product" description="Please try again. Your basket has not been affected." reset={reset} href="/products" linkLabel="Browse products" />
}
