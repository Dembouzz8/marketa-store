import { CustomerAccountShell } from "@/components/customer-account-shell"
import { MuseAwning } from "@/components/muse-awning"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { redirect } from "next/navigation"

import { createSupabaseServerClient } from "@/lib/supabase-server"

import { ProfileForm } from "./profile-form"

import { initializeRegistrationProfile, type CustomerProfileDetails } from "@/lib/initialize-registration-profile"
import { validateCustomerProfile } from "@/lib/customer-registration"

export default async function CustomerProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ setup?: string | string[]; checkout?: string | string[] }>
}) {
  const resolvedSearchParams = await searchParams
  const isSetupMode = resolvedSearchParams.setup === "1"
  const isCheckoutFlow = resolvedSearchParams.checkout === "1"
  const supabase = await createSupabaseServerClient()
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser()

  if (userError || !user) redirect("/account/login?next=%2Faccount%2Fprofile")

  const { data, error } = isSetupMode
    ? await initializeRegistrationProfile(supabase, user)
    : await supabase.from("customer_profiles").select("full_name, phone")
      .eq("user_id", user.id).maybeSingle()
  const profile = data as CustomerProfileDetails | null
  if (isSetupMode && !error && profile &&
    Object.keys(validateCustomerProfile(profile.full_name, profile.phone).errors).length === 0) {
    redirect(isCheckoutFlow ? "/cart" : "/")
  }

  return (
    <CustomerAccountShell current="profile">
      <section className="rd41-profile-content">
        {isSetupMode ? (
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-lg text-sm font-semibold text-zinc-600 transition-colors hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to shopping
          </Link>
        ) : null}

        <header className="rd41-page-head"><MuseAwning /><h1>
          {isSetupMode ? "Complete your account" : <>Your <em>profile.</em></>}
        </h1>
        <p>
          {isSetupMode
            ? "Add your name and phone number before continuing to checkout."
            : "These details come with you to checkout, so vendors know who to ask for and where to call about delivery."}
        </p></header>

        <div className="rd41-card"><h2>Profile details</h2><p className="rd41-card-sub">Your email is fixed to this account. Your name and phone number can be updated any time.</p>

        {error ? (
          <div
            role="alert"
            className="mt-8 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700"
          >
            We couldn&apos;t load your profile right now. Please try again.
          </div>
        ) : (
          <ProfileForm
            email={user.email ?? ""}
            initialFullName={profile?.full_name ?? ""}
            initialPhone={profile?.phone ?? ""}
            isSetupMode={isSetupMode}
            isCheckoutFlow={isCheckoutFlow}
          />
        )}</div>
      </section>
    </CustomerAccountShell>
  )
}
