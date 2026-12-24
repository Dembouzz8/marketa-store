import { CartSidebar } from "@/components/cart-sidebar"
import { Footer } from "@/components/footer"
import { Navbar } from "@/components/navbar"
import { StorefrontChrome } from "@/components/storefront-chrome"
import { isCustomerVariantCheckoutEnabled } from "@/lib/customer-variant-checkout-gate"
import { Bricolage_Grotesque, Public_Sans } from "next/font/google"
import "../muse.css"
import "../muse-onboarding.css"
import "../muse-commerce.css"

const displayFont = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-muse-display" })
const bodyFont = Public_Sans({ subsets: ["latin"], variable: "--font-muse-body" })

export default function StoreLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className={`muse-storefront ${displayFont.variable} ${bodyFont.variable}`}>
      <StorefrontChrome navbar={<Navbar />} footer={<Footer />}>
      <CartSidebar
        fontClassName={`${displayFont.variable} ${bodyFont.variable}`}
        variantCheckoutEnabled={isCustomerVariantCheckoutEnabled(
          process.env.CUSTOMER_VARIANT_CHECKOUT_ENABLED
        )}
      />
      {children}
      </StorefrontChrome>
    </div>
  )
}
