import type { SupabaseClient, User } from "@supabase/supabase-js"

import { registrationProfileMetadata } from "./customer-registration"

export type CustomerProfileDetails = { full_name: string | null; phone: string | null }

// Call only with the user returned by auth.getUser(), using the cookie-bound
// authenticated client. RLS remains the authority for the owner-only insert.
export async function initializeRegistrationProfile(client: SupabaseClient, user: User) {
  const read = () => client.from("customer_profiles").select("full_name, phone")
    .eq("user_id", user.id).maybeSingle()
  const existing = await read()
  if (existing.error || existing.data || !user.email_confirmed_at) return existing

  const values = registrationProfileMetadata(user.user_metadata)
  if (!values) return existing

  // Never upsert or update: an existing profile always wins, including a
  // concurrent manual save. Failed initialization leaves manual setup available.
  try {
    await client.from("customer_profiles").insert({ user_id: user.id, ...values })
    return await read()
  } catch {
    return existing
  }
}
