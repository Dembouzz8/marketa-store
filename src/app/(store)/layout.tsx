import { Footer } from "@/components/footer"
import { Navbar } from "@/components/navbar"
import { StorefrontChrome } from "@/components/storefront-chrome"
import { bodyFont, displayFont } from "@/lib/muse-fonts"
import "../muse.css"
import "../muse-onboarding.css"
import "../muse-commerce.css"
import "../muse-account.css"
import "../muse-rd5.css"

export default function StoreLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className={`muse-storefront ${displayFont.variable} ${bodyFont.variable}`}>
      <StorefrontChrome navbar={<Navbar />} footer={<Footer />}>
      {children}
      </StorefrontChrome>
    </div>
  )
}
