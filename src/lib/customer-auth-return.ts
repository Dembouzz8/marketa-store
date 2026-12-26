const ACCOUNT_DESTINATIONS = new Set(["/account", "/account/profile", "/account/orders", "/account/addresses"])

export function customerAuthReturn(next: string | null, checkout: boolean, vendorOnboarding: boolean): string {
  if (vendorOnboarding) return "/vendor/onboarding"
  if (checkout) return "/cart"
  return next && ACCOUNT_DESTINATIONS.has(next) ? next : "/"
}
