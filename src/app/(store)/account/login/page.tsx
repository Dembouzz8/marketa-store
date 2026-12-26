"use client"

import { MuseAuthShell, MuseAuthNavigation } from "@/components/muse-auth-shell"

import Link from "next/link"
import { ArrowRight, Check, Loader2, LockKeyhole, Mail } from "lucide-react"
import { Suspense, useMemo, useState } from "react"
import { useSearchParams } from "next/navigation"

import { Button } from "@/components/ui/button"
import { MusePasswordInput } from "@/components/muse-password-input"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { createSupabaseBrowserClient } from "@/lib/supabase-browser"
import { customerFirstName } from "@/lib/customer-name"
import { customerAuthReturn } from "@/lib/customer-auth-return"

type LoginErrors = Partial<Record<"email" | "password" | "form", string>>

const inputClassName =
  "mt-2 h-11 border-zinc-300 bg-white px-3 text-zinc-900 focus-visible:border-amber-500 focus-visible:ring-amber-500/20"

export default function CustomerLoginPage() {
  return (
    <Suspense fallback={<CustomerLoginLoadingState />}>
      <CustomerLoginForm />
    </Suspense>
  )
}

function CustomerLoginForm() {
  const searchParams = useSearchParams()
  const isCheckoutFlow = searchParams.get("checkout") === "1"
  const isVendorOnboarding = searchParams.get("vendor_onboarding") === "1"
  const hasInviteError = isVendorOnboarding && searchParams.get("invite_error") === "1"
  const destination = customerAuthReturn(searchParams.get("next"), isCheckoutFlow, isVendorOnboarding)
  const supabase = useMemo(() => createSupabaseBrowserClient(), [])
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [errors, setErrors] = useState<LoginErrors>({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [welcomeName, setWelcomeName] = useState<string | null | undefined>(undefined)

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSubmitting) return

    const normalizedEmail = email.trim().toLowerCase()
    const nextErrors: LoginErrors = {}

    if (!normalizedEmail) {
      nextErrors.email = "Enter your email address."
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      nextErrors.email = "Enter a valid email address."
    }

    if (!password) {
      nextErrors.password = "Enter your password."
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors)
      return
    }

    setIsSubmitting(true)
    setErrors({})

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password,
      })

      if (error || !data.user || !data.session) {
        setErrors({
          form: "We couldn't sign you in. Check your email and password and try again.",
        })
        return
      }

      if (isVendorOnboarding) { window.location.assign(destination); return }
      const { data: profile } = await supabase.from("customer_profiles").select("full_name").eq("user_id", data.user.id).maybeSingle()
      setWelcomeName(customerFirstName(profile?.full_name))
    } catch {
      setErrors({
        form: "We couldn't sign you in right now. Please try again.",
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <MuseAuthShell mode="signin" closeHref={welcomeName !== undefined ? destination : "/"}>
      {welcomeName !== undefined ? <div className="auth-success rd41-auth-success" role="status" aria-live="polite"><div className="success-ic" aria-hidden="true"><Check size={42} strokeWidth={2.8} /></div><h1>{welcomeName ? `Welcome back, ${welcomeName}.` : "Welcome back."}</h1><p>You&apos;re signed in. Pick up where you left off and explore the market.</p><button type="button" className="rd41-primary-button" onClick={() => window.location.assign(destination)}>{isCheckoutFlow ? "Continue to checkout" : destination.startsWith("/account") ? "Continue to your account" : "Continue shopping"}<ArrowRight size={18} aria-hidden="true" /></button></div> :
      <div className="rd3-form">
        <div className="text-center">

          <h1 className="mt-5 text-3xl font-semibold tracking-tight text-zinc-900">
            Sign in
          </h1>
          <p className="mt-2 text-sm leading-6 text-zinc-600">
            {isVendorOnboarding
              ? "Sign in with your Marketa account to continue to seller enrollment."
              : isCheckoutFlow
              ? "Sign in or create an account to continue to checkout."
              : destination.startsWith("/account") ? "Sign in to see your orders, profile and saved addresses. Your basket stays on this device." : "Good to see you again. Your basket and orders are waiting."}
          </p>
        </div>

        {hasInviteError && (
          <p role="alert" className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">
            The seller invitation link is invalid or has expired. Sign in to continue if you already have a Marketa account, or contact Marketa support for help.
          </p>
        )}

        <MuseAuthNavigation showRegistration={!isVendorOnboarding} />
        <form noValidate onSubmit={handleSubmit} className="mt-8 space-y-5">
          {errors.form && (
            <p
              role="alert"
              aria-live="assertive"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700"
            >
              {errors.form}
            </p>
          )}

          <fieldset disabled={isSubmitting} className="space-y-5">
            <legend className="sr-only">Customer login details</legend>

            <div>
              <Label htmlFor="customer-login-email">Email address</Label>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute left-3 top-1/2 mt-1 size-4 -translate-y-1/2 text-zinc-400"
                  aria-hidden="true"
                />
                <Input
                  id="customer-login-email"
                  name="email"
                  type="email"
                  placeholder="you@example.com"
                  inputMode="email"
                  autoComplete="email"
                  maxLength={254}
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value)
                    setErrors((current) => ({
                      ...current,
                      email: undefined,
                      form: undefined,
                    }))
                  }}
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? "customer-login-email-error" : undefined}
                  className={`${inputClassName} pl-10`}
                  required
                />
              </div>
              {errors.email && (
                <p id="customer-login-email-error" className="mt-1.5 text-sm text-red-600">
                  {errors.email}
                </p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between gap-4">
                <Label htmlFor="customer-login-password">Password</Label>

              </div>
              <div className="relative">
                <LockKeyhole
                  className="pointer-events-none absolute left-3 top-1/2 mt-1 size-4 -translate-y-1/2 text-zinc-400"
                  aria-hidden="true"
                />
                <MusePasswordInput
                  id="customer-login-password"
                  name="password"
                  placeholder="Your password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value)
                    setErrors((current) => ({
                      ...current,
                      password: undefined,
                      form: undefined,
                    }))
                  }}
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={
                    errors.password ? "customer-login-password-error" : undefined
                  }
                  className={`${inputClassName} pl-10`}
                  required
                />
              </div>
              {errors.password && (
                <p
                  id="customer-login-password-error"
                  className="mt-1.5 text-sm text-red-600"
                >
                  {errors.password}
                </p>
              )}
            </div>
          </fieldset>
          <div className="auth-row"><Link
                  href="/account/password/forgot"
                  className="text-sm font-semibold text-amber-700 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
                >
                  Forgot password?
                </Link></div>

          <Button
            type="submit"
            disabled={isSubmitting}
            className="h-12 w-full bg-amber-500 font-semibold text-zinc-900 hover:bg-amber-400"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Signing in...
              </>
            ) : (
              <>Sign in <ArrowRight size={18} aria-hidden="true" /></>
            )}
          </Button>
        </form>

        {!isVendorOnboarding && (
          <p className="mt-6 text-center text-sm text-zinc-600">
            New to Marketa?{" "}
            <Link
              href="/account/register"
              className="font-semibold text-amber-700 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
            >
              Create an account
            </Link>
          </p>
        )}
      </div>}
    </MuseAuthShell>
  )
}

function CustomerLoginLoadingState() {
  return (
    <MuseAuthShell mode="signin">
      <div
        role="status"
        className="mx-auto flex min-h-80 w-full max-w-md items-center justify-center rounded-2xl border border-zinc-200 bg-white p-6 text-sm text-zinc-600 shadow-sm sm:p-8"
      >
        <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
        Loading sign in...
      </div>
    </MuseAuthShell>
  )
}
