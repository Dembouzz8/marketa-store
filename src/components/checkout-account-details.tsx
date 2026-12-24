"use client"

import Link from "next/link"
import { Mail, Phone, ShieldCheck, UserRound } from "lucide-react"
import { useEffect, useState } from "react"
import type { SupabaseClient } from "@supabase/supabase-js"

export function CheckoutAccountDetails({ client, accountId }: { client: SupabaseClient; accountId: string | null }) {
  const [details, setDetails] = useState<{ owner: string; name: string; email: string; phone: string; confirmed: boolean } | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    if (!accountId) return
    void (async () => {
      const { data: { user }, error } = await client.auth.getUser()
      if (!active) return
      if (error || !user || user.id !== accountId) { setFailed(true); return }
      const profile = await client.from("customer_profiles").select("full_name, phone").eq("user_id", user.id).maybeSingle()
      if (!active) return
      if (profile.error || !profile.data?.full_name?.trim() || !profile.data?.phone?.trim()) { setFailed(true); return }
      setDetails({ owner: user.id, name: profile.data.full_name, email: user.email ?? "Email unavailable", phone: profile.data.phone, confirmed: Boolean(user.email_confirmed_at) })
    })().catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [client, accountId])
  const owned = details?.owner === accountId ? details : null
  return <div className="co-card">
    <div className="co-id-head"><span className="co-ava" aria-hidden="true">{owned ? owned.name.trim().charAt(0).toLocaleUpperCase() : <UserRound size={26} />}</span><div><h3>{owned?.name ?? "Your account"}</h3><p>Your contact details for this order.</p></div></div>
    {owned ? <div className="co-rows">
      {[[UserRound, "Full name", owned.name], [Mail, "Email address", owned.email], [Phone, "Phone number", owned.phone]].map(([Icon, label, value]) => {
        const RowIcon = Icon as typeof Mail
        return <div className="co-row" key={String(label)}><span className="co-row-ic"><RowIcon size={19} aria-hidden="true" /></span><div className="co-row-main"><small>{String(label)}</small><b>{String(value)}</b></div>{label === "Email address" && owned.confirmed && <span className="co-verified"><ShieldCheck size={14} aria-hidden="true" />Confirmed</span>}</div>
      })}
    </div> : <p role="status" className="co-note">{failed ? "Account details could not be displayed. Your account and profile are verified again before payment." : "Checking your account details..."}</p>}
    <p className="co-switch"><Link href="/account/profile">Manage your contact details</Link></p>
  </div>
}
