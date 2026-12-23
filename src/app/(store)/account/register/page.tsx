"use client"

import { MuseAuthShell, MuseAuthNavigation } from "@/components/muse-auth-shell"

import Link from "next/link"
import { ArrowRight, CheckCircle2, Loader2, LockKeyhole, Mail, UserRound, Phone } from "lucide-react"
import { useMemo, useState } from "react"

import { Button } from "@/components/ui/button"
import { MusePasswordInput } from "@/components/muse-password-input"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { validateRegistrationProfile } from "@/lib/customer-registration"
import { passwordStrength } from "@/lib/password-strength"
import { createSupabaseBrowserClient } from "@/lib/supabase-browser"

type RegisterErrors = Partial<
  Record<"full_name" | "phone" | "email" | "password" | "confirmPassword" | "form", string>
>

const minimumPasswordLength = 8
const inputClassName =
  "mt-2 h-11 border-zinc-300 bg-white px-3 text-zinc-900 focus-visible:border-amber-500 focus-visible:ring-amber-500/20"

export default function CustomerRegisterPage() {
  const supabase = useMemo(() => createSupabaseBrowserClient(), [])
  const [fullName, setFullName] = useState("")
  const [phone, setPhone] = useState("")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [errors, setErrors] = useState<RegisterErrors>({})
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isAwaitingConfirmation, setIsAwaitingConfirmation] = useState(false)

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSubmitting) return

    const normalizedEmail = email.trim().toLowerCase()
    const profile = validateRegistrationProfile(fullName, phone)
    const nextErrors: RegisterErrors = { ...profile.errors }

    if (!normalizedEmail) {
      nextErrors.email = "Enter your email address."
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      nextErrors.email = "Enter a valid email address."
    }

    if (!password) {
      nextErrors.password = "Create a password."
    } else if (password.length < minimumPasswordLength) {
      nextErrors.password = `Use at least ${minimumPasswordLength} characters.`
    }

    if (!confirmPassword) {
      nextErrors.confirmPassword = "Confirm your password."
    } else if (confirmPassword !== password) {
      nextErrors.confirmPassword = "Passwords do not match."
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors)
      return
    }

    setIsSubmitting(true)
    setErrors({})

    try {
      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          data: { marketa_customer_registration: { version: 1, ...profile.values } },
          emailRedirectTo: `${window.location.origin}/account/auth/callback`,
        },
      })

      if (error) {
        setErrors({
          form: "We couldn't create your account. Please check your details and try again.",
        })
        return
      }

      if (data.session) {
        window.location.assign("/account/profile?setup=1")
        return
      }

      setIsAwaitingConfirmation(true)
    } catch {
      setErrors({
        form: "We couldn't create your account right now. Please try again.",
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  if (isAwaitingConfirmation) {
    return (
      <MuseAuthShell mode="signup">
        <div
          role="status"
          aria-live="polite"
          className="rd3-form"
        >
          <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
            <CheckCircle2 className="size-9" aria-hidden="true" />
          </span>
          <h1 className="mt-6 text-3xl font-semibold tracking-tight text-zinc-900">
            Check your email
          </h1>
          <p className="mt-3 text-sm leading-6 text-zinc-600">
            If confirmation is required, use the link sent to your email to
            confirm your account and continue shopping.
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <Link
              href="/account/login"
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-zinc-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 focus-visible:ring-offset-2"
            >
              Go to login
            </Link>
            <Link
              href="/"
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-zinc-300 bg-white px-5 py-2.5 text-sm font-semibold text-zinc-900 transition-colors hover:border-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 focus-visible:ring-offset-2"
            >
              Continue shopping
            </Link>
          </div>
        </div>
      </MuseAuthShell>
    )
  }

  const strength = passwordStrength(password)
  return (
    <MuseAuthShell mode="signup">
      <div className="rd3-form rd31-registration">
        <div className="text-center">
          <h1 className="mt-5 text-3xl font-semibold tracking-tight text-zinc-900">Create your account</h1>
          <p className="mt-2 text-sm leading-6 text-zinc-600">A minute now, and checkout and orders stay together.</p>
        </div>
        <MuseAuthNavigation signup />
        <form noValidate onSubmit={handleSubmit} className="mt-8 space-y-5">
          {errors.form && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{errors.form}</p>}
          <fieldset disabled={isSubmitting} className="space-y-5">
            <legend className="sr-only">Customer registration details</legend>
            <div className="rd31-registration-row">
              <div>
                <Label htmlFor="customer-register-full-name">Full name</Label>
                <div className="relative"><UserRound aria-hidden="true" className="rd31-field-icon" />
                  <Input id="customer-register-full-name" name="full_name" placeholder="Adaeze Okafor" autoComplete="name" maxLength={120} value={fullName}
                    onChange={event => { setFullName(event.target.value); setErrors(current => ({ ...current, full_name: undefined, form: undefined })) }}
                    aria-invalid={Boolean(errors.full_name)} aria-describedby={errors.full_name ? "register-name-error" : undefined} className={inputClassName} required />
                </div>
                {errors.full_name && <p id="register-name-error" className="rd31-error">{errors.full_name}</p>}
              </div>
              <div>
                <Label htmlFor="customer-register-phone">Phone number</Label>
                <p id="register-phone-hint" className="rd31-hint">For example 0803 123 4567, or use + and your country code.</p>
                <div className="relative"><Phone aria-hidden="true" className="rd31-field-icon" />
                  <Input id="customer-register-phone" name="phone" type="tel" inputMode="tel" placeholder="0803 123 4567" autoComplete="tel" maxLength={32} value={phone}
                    onChange={event => { setPhone(event.target.value); setErrors(current => ({ ...current, phone: undefined, form: undefined })) }}
                    aria-invalid={Boolean(errors.phone)} aria-describedby={`register-phone-hint${errors.phone ? " register-phone-error" : ""}`} className={inputClassName} required />
                </div>
                {errors.phone && <p id="register-phone-error" className="rd31-error">{errors.phone}</p>}
              </div>
            </div>
            <div>
              <Label htmlFor="customer-register-email">Email address</Label>
              <div className="relative"><Mail aria-hidden="true" className="rd31-field-icon" />
                <Input id="customer-register-email" name="email" type="email" inputMode="email" placeholder="you@example.com" autoComplete="email" maxLength={254} value={email}
                  onChange={event => { setEmail(event.target.value); setErrors(current => ({ ...current, email: undefined, form: undefined })) }}
                  aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? "register-email-error" : undefined} className={inputClassName} required />
              </div>
              {errors.email && <p id="register-email-error" className="rd31-error">{errors.email}</p>}
            </div>
            <div className="rd31-registration-row">
              <div>
                <Label htmlFor="customer-register-password">Create a password</Label>
                <div className="relative"><LockKeyhole aria-hidden="true" className="rd31-field-icon" />
                  <MusePasswordInput id="customer-register-password" name="password" placeholder="At least 8 characters" autoComplete="new-password" minLength={minimumPasswordLength} value={password}
                    onChange={event => { setPassword(event.target.value); setErrors(current => ({ ...current, password: undefined, confirmPassword: undefined, form: undefined })) }}
                    aria-invalid={Boolean(errors.password)} aria-describedby={`register-password-hint register-strength${errors.password ? " register-password-error" : ""}`} className={inputClassName} required />
                </div>
                <div className="strength" data-score={strength.score}>
                  <span className="strength-bars" aria-hidden="true"><i /><i /><i /><i /></span>
                  <b id="register-strength" role="status" aria-live="polite">{strength.label}</b>
                </div>
                <p id="register-password-hint" className="rd31-hint">Use at least 8 characters. A longer, unique password is best.</p>
                {errors.password && <p id="register-password-error" className="rd31-error">{errors.password}</p>}
              </div>
              <div>
                <Label htmlFor="customer-register-confirm-password">Confirm password</Label>
                <div className="relative"><LockKeyhole aria-hidden="true" className="rd31-field-icon" />
                  <MusePasswordInput id="customer-register-confirm-password" name="confirmPassword" placeholder="Type it once more" autoComplete="new-password" minLength={minimumPasswordLength} value={confirmPassword}
                    onChange={event => { setConfirmPassword(event.target.value); setErrors(current => ({ ...current, confirmPassword: undefined, form: undefined })) }}
                    aria-invalid={Boolean(errors.confirmPassword)} aria-describedby={errors.confirmPassword ? "register-confirm-error" : undefined} className={inputClassName} required />
                </div>
                {errors.confirmPassword && <p id="register-confirm-error" className="rd31-error">{errors.confirmPassword}</p>}
              </div>
            </div>
          </fieldset>
          <Button type="submit" disabled={isSubmitting} className="h-12 w-full font-semibold">
            {isSubmitting ? <><Loader2 className="size-4 animate-spin" aria-hidden="true" />Creating account...</>
              : <>Create my account <ArrowRight size={18} aria-hidden="true" /></>}
          </Button>
        </form>
        <p className="mt-6 text-center text-sm text-zinc-600">Already have an account? <Link href="/account/login" className="font-semibold hover:underline">Sign in</Link></p>
      </div>
    </MuseAuthShell>
  )
}
