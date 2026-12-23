import type { Metadata } from "next"
import { MuseAuthShell } from "@/components/muse-auth-shell"
import { ApplicationForm } from "./application-form"

export const metadata: Metadata = { title: "Apply to sell | Marketa", description: "Introduce your shop and apply to sell on Marketa." }

export default function VendorApplicationPage() {
  return <MuseAuthShell mode="apply">
    <h1>Apply to sell</h1>
    <p className="auth-lede">A few details about your shop and how to reach you. Commission and payout details are confirmed during onboarding, before you list.</p>
    <div className="rd3-application"><ApplicationForm /></div>
    <p className="auth-switch">Already selling with us? <a href="/vendor/login">Sign in</a></p>
  </MuseAuthShell>
}
