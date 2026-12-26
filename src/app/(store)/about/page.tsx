import type { Metadata } from "next"
import Link from "next/link"
import { ArrowRight, CreditCard, HeartHandshake, Search, ShoppingBasket, Store } from "lucide-react"

import { MuseAwning } from "@/components/muse-awning"

export const metadata: Metadata = {
  title: "About Marketa | Marketa",
  description: "Meet Marketa: one basket and one secure checkout for products from independent Nigerian sellers.",
}

const steps = [
  { icon: Search, title: "Explore the market", description: "Discover products from independent Nigerian sellers, all in one place." },
  { icon: ShoppingBasket, title: "One basket, many vendors", description: "Shop across different stores without managing separate baskets." },
  { icon: CreditCard, title: "Pay once, securely", description: "Review your order and complete one secure checkout through Paystack." },
  { icon: HeartHandshake, title: "Support real businesses", description: "Every purchase supports an independent seller behind the storefront." },
]

const values = [
  { title: "Transparency", description: "Know who you're buying from and what you're paying for." },
  { title: "Independence", description: "Every seller retains their own identity and storefront." },
  { title: "Simplicity", description: "Less friction between discovering something and buying it." },
  { title: "Opportunity", description: "More visibility for Nigerian businesses, big and small." },
]

export default function AboutPage() {
  return <main className="muse-rd5-about">
    <div className="muse-wrap">
      <section className="rd5-about-intro" aria-labelledby="about-title">
        <MuseAwning />
        <p className="rd5-eyebrow">About us</p>
        <h1 id="about-title">A market that <em>comes to you.</em></h1>
        <p className="rd5-about-lead">Built for Nigerian shoppers.<br />Made for Nigerian sellers.</p>
        <div className="rd5-about-prose">
          <p>Buying from different sellers usually means separate transfers, separate delivery talks and several people to chase. Marketa keeps it as one order: one basket, one checkout, one payment, while each vendor still runs their own stall and handles their own goods.</p>
          <p>Nothing is hidden behind the platform. Every product shows who sells it and whether it is in stock. Seller location appears when provided, so you can choose with clear eyes and support Nigerian sellers directly.</p>
        </div>
      </section>

      <section className="rd5-about-section rd5-about-split" aria-labelledby="why-title">
        <div><p className="rd5-eyebrow">Why we exist</p><h2 id="why-title">Making the market easier to reach.</h2></div>
        <div className="rd5-about-prose">
          <p>Nigeria is home to incredible markets, talented entrepreneurs and independent businesses. But finding what you need and buying from different sellers shouldn&apos;t be complicated.</p>
          <p>Marketa exists to bring those businesses closer to you, wherever you are, without taking away what makes each seller unique.</p>
        </div>
      </section>

      <section className="rd5-about-section rd5-about-vision" aria-labelledby="vision-title">
        <p className="rd5-eyebrow">Our vision</p>
        <h2 id="vision-title">Every market. Every seller. <em>More possibilities.</em></h2>
        <p>To build a marketplace where Nigerian businesses of every size can reach more customers, grow on their own terms and participate in a more connected digital economy.</p>
      </section>

      <section className="rd5-about-section" aria-labelledby="works-title">
        <div className="rd5-about-section-heading"><div><p className="rd5-eyebrow">How Marketa works</p><h2 id="works-title">A simpler way to shop the market.</h2></div><p>From the first discovery to the final checkout, your order stays together.</p></div>
        <ol className="rd5-about-steps">{steps.map(({ icon: Icon, title, description }, index) => <li key={title}>
          <span className="rd5-step-icon"><Icon size={21} strokeWidth={1.8} aria-hidden="true" /></span>
          <span className="rd5-step-number">0{index + 1}</span>
          <h3>{title}</h3><p>{description}</p>
        </li>)}</ol>
      </section>

      <section className="rd5-about-section" aria-labelledby="values-title">
        <p className="rd5-eyebrow">What matters to us</p><h2 id="values-title">The principles behind every stall.</h2>
        <div className="rd5-about-values">{values.map(({ title, description }) => <div key={title}><span className="rd5-value-mark" aria-hidden="true" /><h3>{title}</h3><p>{description}</p></div>)}</div>
      </section>
    </div>

    <section className="rd5-about-closing" aria-labelledby="closing-title"><div className="muse-wrap rd5-about-closing-inner">
      <div><MuseAwning light /><p className="rd5-eyebrow">Come on in</p><h2 id="closing-title">There&apos;s a place for you <em>in the market.</em></h2><p>Whether you&apos;re looking for something special or building a business of your own, welcome to Marketa.</p></div>
      <div className="rd5-about-actions"><Link href="/products" className="rd5-about-primary">Shop now <ArrowRight size={18} aria-hidden="true" /></Link><Link href="/sell-with-us" className="rd5-about-secondary"><Store size={18} aria-hidden="true" /> Sell on Marketa</Link></div>
    </div></section>
    <p className="rd5-about-signoff">Built for Nigeria. Built for possibility.</p>
  </main>
}
