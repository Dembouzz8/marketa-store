"use client"

import { StorefrontStatus } from "@/components/storefront-status"

export default function ProductsError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <StorefrontStatus icon="error" title="We could not load the catalogue" description="Please try again. Your basket has not been affected." reset={reset} />
}
