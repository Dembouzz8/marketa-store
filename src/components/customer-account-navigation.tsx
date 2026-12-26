import Link from "next/link"
import { ClipboardList, MapPin, UserRound, LayoutDashboard } from "lucide-react"
import { CustomerSignOut } from "@/components/customer-sign-out"

export type AccountSection = "overview" | "profile" | "addresses" | "orders"

export function CustomerAccountNavigation({ current, mobile = false }: { current: AccountSection; mobile?: boolean }) {
  const links = [
    { key: "overview", href: "/account", label: "Overview", mobileLabel: "Overview", icon: LayoutDashboard },
    { key: "profile", href: "/account/profile", label: "Profile", mobileLabel: "Profile", icon: UserRound },
    { key: "orders", href: "/account/orders", label: "Orders", mobileLabel: "Orders", icon: ClipboardList },
    { key: "addresses", href: "/account/addresses", label: "Addresses", mobileLabel: "Addresses", icon: MapPin },
  ] as const
  return <nav className={mobile ? "rd41-account-tabs" : "rd41-account-nav"} aria-label={mobile ? "Account sections on mobile" : "Account sections"}>
    {links.map(({ key, href, label, mobileLabel, icon: Icon }) => <Link href={href} key={key} aria-current={current === key ? "page" : undefined}><Icon size={17} aria-hidden="true" />{mobile ? mobileLabel : label}</Link>)}
    <CustomerSignOut className="rd41-account-signout" />
  </nav>
}
