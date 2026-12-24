import { BasketPage } from "@/components/basket-page"
import { isCustomerVariantCheckoutEnabled } from "@/lib/customer-variant-checkout-gate"
import { bodyFont, displayFont } from "@/lib/muse-fonts"

export const metadata = {
  title: "Your basket | Marketa",
  description: "Review products from every seller in one Marketa basket.",
}

export default function CartPage() {
  return <BasketPage fontClassName={`${displayFont.variable} ${bodyFont.variable}`} variantCheckoutEnabled={isCustomerVariantCheckoutEnabled(
    process.env.CUSTOMER_VARIANT_CHECKOUT_ENABLED
  )} />
}
