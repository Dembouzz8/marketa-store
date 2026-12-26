import Link from "next/link"

import { MuseAwning } from "@/components/muse-awning"

const columns = [
  { title: "Shop", links: [
    { href: "/products", label: "All products" }, { href: "/#shop", label: "Today's market" },
    { href: "/vendors", label: "The vendors" }, { href: "/#how", label: "How it works" },
  ] },
  { title: "Account", links: [
    { href: "/account/login", label: "Sign in" }, { href: "/account/register", label: "Create account" },
    { href: "/account/orders", label: "Your orders" },
  ] },
  { title: "Sell", links: [
    { href: "/sell-with-us", label: "Sell on Marketa" }, { href: "/sell-with-us/apply", label: "Apply to sell" },
    { href: "/vendor/login", label: "Vendor login" },
  ] },
  { title: "About", links: [
    { href: "/about", label: "About Marketa" }, { href: "/#how", label: "How it works" },
  ] },
]

export function Footer() {
  return <footer className="muse-footer"><div className="muse-wrap">
    <div className="muse-footer-grid">
      <div><MuseAwning /><Link href="/" className="muse-footer-wordmark">marketa<i>.</i></Link>
        <p>Find what you need. Support Nigerian sellers. Independent vendors, one basket, secure checkout.</p>
      </div>
      <nav aria-label="Footer navigation">{columns.map((column) => <div key={column.title}>
        <h2>{column.title}</h2><ul>{column.links.map((item) => <li key={item.label}><Link href={item.href}>{item.label}</Link></li>)}</ul>
      </div>)}</nav>
    </div>
    <div className="muse-footer-legal"><span>© {new Date().getFullYear()} Marketa · Lagos, Nigeria</span><span>Prices in naira, as listed by sellers. · <Link href="/#top">Back to top ↑</Link></span></div>
  </div></footer>
}
