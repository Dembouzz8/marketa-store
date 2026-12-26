import Link from "next/link"
import { redirect } from "next/navigation"
import { BadgeCheck, ChevronRight } from "lucide-react"
import { createSupabaseServerClient } from "@/lib/supabase-server"
import { customerInitials } from "@/lib/customer-name"
import { CustomerAccountNavigation, type AccountSection } from "@/components/customer-account-navigation"

const titles: Record<AccountSection, string> = { overview: "Account", profile: "Profile", orders: "Orders", addresses: "Addresses" }

export async function CustomerAccountShell({ current, children }: { current: AccountSection; children: React.ReactNode }) {
  const supabase = await createSupabaseServerClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) redirect(`/account/login?next=${encodeURIComponent(current === "overview" ? "/account" : `/account/${current}`)}`)
  const { data: profile } = await supabase.from("customer_profiles").select("full_name").eq("user_id", user.id).maybeSingle()
  const fullName = profile?.full_name?.trim() || "Marketa customer"
  return <main className="rd41-account">
    <div className="rd41-account-wrap">
      <nav className="rd41-crumbs" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={14} aria-hidden="true" />{current === "overview" ? <span aria-current="page">Account</span> : <><Link href="/account">Account</Link><ChevronRight size={14} aria-hidden="true" /><span aria-current="page">{titles[current]}</span></>}</nav>
      <div className="rd41-mobile-id"><span className="rd41-avatar" aria-hidden="true">{customerInitials(profile?.full_name)}</span><span className="rd41-identity-copy"><b>{fullName}</b><small>{user.email}</small></span></div>
      <div className="rd41-mobile-nav"><CustomerAccountNavigation current={current} mobile /></div>
      <div className="rd41-account-layout"><aside className="rd41-account-side" aria-label="Account"><svg className="rd41-lights" viewBox="0 0 320 56" preserveAspectRatio="none" aria-hidden="true"><path d="M-10 4 Q80 44 160 22 T330 6" fill="none" stroke="rgba(255,243,209,.35)" strokeWidth="2"/><path d="M-10 22 Q90 54 180 34 T330 20" fill="none" stroke="rgba(255,243,209,.2)" strokeWidth="2"/>{[[42,20],[104,28],[166,21],[228,16],[286,12]].map(([cx,cy])=><circle key={cx} cx={cx} cy={cy} r="4" fill="#ffd970"/>)}</svg><div className="rd41-side-id"><span className="rd41-avatar" aria-hidden="true">{customerInitials(profile?.full_name)}</span><h2>{fullName}</h2><p>{user.email}</p>{user.email_confirmed_at && <span className="rd41-verified"><BadgeCheck size={15} />Verified email</span>}</div><CustomerAccountNavigation current={current} /></aside><div className="rd41-account-main">{children}</div></div>
    </div>
  </main>
}
