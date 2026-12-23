import Link from "next/link"
import { Heart, Package, X, Zap } from "lucide-react"
import { MuseAwning } from "@/components/muse-awning"
import { MuseApplicationScene, MuseAuthScene } from "@/components/muse-auth-scene"

export function MuseAuthNavigation({ signup = false, showRegistration = true }: { signup?: boolean; showRegistration?: boolean }) {
  return <nav className="auth-tabs" aria-label="Account access">
    <Link href="/account/login" className="auth-tab" aria-current={!signup ? "page" : undefined}>Sign in</Link>
    {showRegistration && <Link href="/account/register" className="auth-tab" aria-current={signup ? "page" : undefined}>Create account</Link>}
  </nav>
}

export function MuseAuthShell({ children, mode = "signin" }: {
  children: React.ReactNode; mode?: "signin" | "signup" | "recovery" | "apply"
}) {
  const application = mode === "apply"
  const signup = mode === "signup"
  return <main className={`rd3 ${application ? "sell-apply" : signup ? "rd-auth-page rd31-signup" : "rd-auth-page"}`}>
    <div className="wrap"><div className="auth-card">
      {!application && <Link href="/" className="auth-close" aria-label="Close and go to the home page"><X size={17} /></Link>}
      <div className="auth-brand">
        {!application && <Link className="auth-home" href="/" aria-label="Marketa, back to the home page">marketa<i>.</i></Link>}
        <span className="awning"><MuseAwning light /></span>
        <h2>{application ? <>Your stall is <em>almost open.</em></> : signup ? <>One account. <em>Every market.</em></> : <>Welcome back to <em>the market.</em></>}</h2>
        <p className="ab-sub">{application ? "Tell us about your shop. We will review your application, run the vendor checks, and talk you through onboarding before anything goes live."
          : signup ? "Create your account once, then shop independent vendors across Nigeria with one basket."
          : "Sign in and pick up right where you left off, from your basket to your wishlist."}</p>
        {application ? <ol className="apply-steps">
          {[["Apply", "Your store, your products, your details."], ["Vendor checks", "Identity and business details, checked before you list."], ["Onboarding", "Catalogue, commission and payout details, confirmed with you."]].map(([title, text], index) =>
            <li key={title}><div className="num">{index + 1}</div><div><b>{title}</b><span>{text}</span></div></li>)}
        </ol> : <ul className="auth-benefits">
          {[[Package, "Your orders together", "See your orders and payment status in your account."], [Zap, "Check out faster", "Your details are ready, so one basket still means one payment."], signup ? [Heart, "Your account, ready", "Keep your contact details together for your next order."] : [Heart, "Keep your wishlist", "Saved pieces stay saved, ready for payday or the next occasion."]].map(([Icon, title, text]) => {
            const BenefitIcon = Icon as typeof Package
            return <li key={String(title)}><div className="ab-ic"><BenefitIcon size={20} aria-hidden="true" /></div><div><b>{String(title)}</b><span>{String(text)}</span></div></li>
          })}
        </ul>}
        <div className="auth-scene" aria-hidden="true">{application ? <MuseApplicationScene /> : <MuseAuthScene />}</div>
      </div>
      <div className="auth-form-panel"><div className="rd3-form-content">
        {application && <nav className="rd3-crumbs" aria-label="Breadcrumb"><Link href="/sell-with-us">Sell on Marketa</Link><span aria-hidden="true">›</span><span>Apply to sell</span></nav>}
        {children}
      </div></div>
    </div></div>
  </main>
}
