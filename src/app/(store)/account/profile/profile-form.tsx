"use client"

import { Loader2, Mail, Phone, RotateCcw, Save, UserRound } from "lucide-react"
import { useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

import {
  saveCustomerProfile,
  type ProfileSaveResult,
} from "../actions"

type ProfileFormProps = {
  email: string
  initialFullName: string
  initialPhone: string
  isSetupMode: boolean
  isCheckoutFlow: boolean
}

const inputClassName =
  "mt-2 h-11 border-zinc-300 bg-white px-3 text-zinc-900 focus-visible:border-amber-500 focus-visible:ring-amber-500/20"

export function ProfileForm({
  email,
  initialFullName,
  initialPhone,
  isSetupMode,
  isCheckoutFlow,
}: ProfileFormProps) {
  const router = useRouter()
  const [fullName, setFullName] = useState(initialFullName)
  const [phone, setPhone] = useState(initialPhone)
  const [savedValues, setSavedValues] = useState({ fullName: initialFullName, phone: initialPhone })
  const [result, setResult] = useState<ProfileSaveResult | null>(null)
  const [isPending, startTransition] = useTransition()
  const resultRef = useRef<HTMLDivElement>(null)
  const isDirty = fullName !== savedValues.fullName || phone !== savedValues.phone

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isPending) return

    const formData = new FormData(event.currentTarget)

    startTransition(async () => {
      const nextResult = await saveCustomerProfile(formData)

      setResult(nextResult)
      if (nextResult.status === "success" && nextResult.values) {
        setFullName(nextResult.values.full_name)
        setPhone(nextResult.values.phone)
        setSavedValues({ fullName: nextResult.values.full_name, phone: nextResult.values.phone })
        window.dispatchEvent(new Event("marketa:profile-updated"))
        router.refresh()

        if (isSetupMode) {
          window.location.assign(isCheckoutFlow ? "/cart" : "/")
          return
        }
      }

      requestAnimationFrame(() => resultRef.current?.focus())
    })
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="rd41-profile-form">
      {result && (
        <div
          ref={resultRef}
          tabIndex={-1}
          role={result.status === "error" ? "alert" : "status"}
          aria-live={result.status === "error" ? "assertive" : "polite"}
          className={`rounded-xl border px-4 py-3 text-sm leading-6 outline-none ${
            result.status === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {result.message}
        </div>
      )}

      <fieldset disabled={isPending} className="space-y-5">
        <legend className="sr-only">Customer profile details</legend>

        <div><Label htmlFor="profile-email">Email address</Label><div className="rd41-input-wrap"><Mail size={18} aria-hidden="true" /><Input id="profile-email" type="email" value={email} readOnly aria-describedby="profile-email-help" /></div><p id="profile-email-help" className="mt-1.5 text-xs text-zinc-500">This is the email for your Marketa account.</p></div>

        <div>
          <Label htmlFor="full_name">Full Name (required)</Label>
          <div className="rd41-input-wrap"><UserRound size={18} aria-hidden="true" />
          <Input
            id="full_name"
            name="full_name"
            autoComplete="name"
            maxLength={120}
            minLength={1}
            required
            value={fullName}
            onChange={(event) => {
              setFullName(event.target.value)
              setResult(null)
            }}
            aria-invalid={Boolean(result?.fieldErrors?.full_name)}
            aria-describedby={
              result?.fieldErrors?.full_name ? "full_name-error" : "full_name-help"
            }
            className={`${inputClassName} !pl-11`}
          />
          </div>
          {result?.fieldErrors?.full_name ? (
            <p id="full_name-error" className="mt-1.5 text-sm text-red-600">
              {result.fieldErrors.full_name}
            </p>
          ) : (
            <p id="full_name-help" className="mt-1.5 text-xs text-zinc-500">
              Required, 1 to 120 characters.
            </p>
          )}
        </div>

        <div>
          <Label htmlFor="phone">Phone Number (required)</Label>
          <div className="rd41-input-wrap"><Phone size={18} aria-hidden="true" />
          <Input
            id="phone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            maxLength={32}
            minLength={1}
            required
            value={phone}
            onChange={(event) => {
              setPhone(event.target.value)
              setResult(null)
            }}
            aria-invalid={Boolean(result?.fieldErrors?.phone)}
            aria-describedby={
              result?.fieldErrors?.phone ? "phone-error" : "phone-help"
            }
            className={`${inputClassName} !pl-11`}
          />
          </div>
          {result?.fieldErrors?.phone ? (
            <p id="phone-error" className="mt-1.5 text-sm text-red-600">
              {result.fieldErrors.phone}
            </p>
          ) : (
            <p id="phone-help" className="mt-1.5 text-xs text-zinc-500">
              Required, 1 to 32 characters. Include a country code when
              appropriate.
            </p>
          )}
        </div>
      </fieldset>

      <div className="rd41-profile-actions">{isDirty && <span className="rd41-dirty">Unsaved changes</span>}<Button
        type="submit"
        disabled={isPending}
        className="rd41-primary-button"
      >
        {isPending ? (
          <>
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Saving profile...
          </>
        ) : (
          <>
            <Save className="size-4" aria-hidden="true" />
            Save changes
          </>
        )}
      </Button><button type="button" className="rd41-secondary-button" disabled={!isDirty || isPending} onClick={() => { setFullName(savedValues.fullName); setPhone(savedValues.phone); setResult(null) }}><RotateCcw size={16} />Discard changes</button></div>
    </form>
  )
}
