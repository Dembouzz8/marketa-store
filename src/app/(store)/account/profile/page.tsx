import { CustomerAccountNavigation } from "@/components/customer-account-navigation"
import Link from "next/link"
import { ArrowLeft, UserRound } from "lucide-react"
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

  if (userError || !user) redirect("/account/login")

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
    <main className="rd4 rd4-account bg-zinc-50 px-4 py-12 sm:px-6 sm:py-16">
      <CustomerAccountNavigation current="profile" />
      <section className="mx-auto w-full max-w-2xl rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8">
        {isSetupMode ? (
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-lg text-sm font-semibold text-zinc-600 transition-colors hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to shopping
          </Link>
        ) : null}

        <span className={`${isSetupMode ? "mt-6 " : ""}flex size-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-700`}>
          <UserRound className="size-7" aria-hidden="true" />
        </span>
        <h1 className="mt-5 text-3xl font-semibold tracking-tight text-zinc-900">
          {isSetupMode ? "Complete your account" : "Customer Profile"}
        </h1>
        <p className="mt-2 text-sm leading-6 text-zinc-600">
          {isSetupMode
            ? "Add your name and phone number before continuing to checkout."
            : "Keep your required name and phone number up to date."}
        </p>

        <div className="mt-8 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
            Account email
          </p>
          <p className="mt-1 break-words text-base font-medium text-zinc-900">
            {user.email ?? "Email unavailable"}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Email changes are not available here.
          </p>
        </div>

        {error ? (
          <div
            role="alert"
            className="mt-8 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700"
          >
            We couldn&apos;t load your profile right now. Please try again.
          </div>
        ) : (
          <ProfileForm
            initialFullName={profile?.full_name ?? ""}
            initialPhone={profile?.phone ?? ""}
            isSetupMode={isSetupMode}
            isCheckoutFlow={isCheckoutFlow}
          />
        )}
      </section>
    </main>
  )
}
