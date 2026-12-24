import Link from "next/link"
import { ClipboardList, MapPin, UserRound, LayoutDashboard } from "lucide-react"

export function CustomerAccountNavigation({ current }: { current: "overview" | "profile" | "addresses" | "orders" }) {
  const links = [
    { key: "overview", href: "/account", label: "Your account", icon: LayoutDashboard },
    { key: "profile", href: "/account/profile", label: "Personal information", icon: UserRound },
    { key: "addresses", href: "/account/addresses", label: "Saved addresses", icon: MapPin },
    { key: "orders", href: "/account/orders", label: "Your orders", icon: ClipboardList },
  ] as const
  return <nav className="rd4-account-nav" aria-label="Customer account">
    {links.map(({ key, href, label, icon: Icon }) => <Link href={href} key={key} aria-current={current === key ? "page" : undefined}><Icon size={17} aria-hidden="true" />{label}</Link>)}
  </nav>
}
