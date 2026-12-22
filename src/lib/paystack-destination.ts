/** Marketa's current hosted Paystack checkout destination, not every Paystack integration. */
export function allowedPaystackAuthorizationUrl(value: unknown): value is string {
  if (typeof value !== "string" || value !== value.trim() || value.length > 2048 ||
    /[\u0000-\u001f\u007f]/.test(value)) return false
  try {
    const url = new URL(value)
    return url.href === value && url.origin === "https://checkout.paystack.com" &&
      url.protocol === "https:" && url.hostname === "checkout.paystack.com" &&
      !url.username && !url.password && !url.port
  } catch { return false }
}
