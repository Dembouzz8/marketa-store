"use client"

import { StorefrontStatus } from "@/components/storefront-status"

export default function StorefrontError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <StorefrontStatus icon="error" title="We could not load the storefront" description="There was a problem reaching the marketplace. Please try again." reset={reset} />
}
