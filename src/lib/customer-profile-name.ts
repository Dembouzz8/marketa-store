import type { SupabaseClient } from "@supabase/supabase-js"
import { customerFirstName } from "@/lib/customer-name"

const cachePrefix = "marketa:customer-first-name:"
const inFlight = new Map<string, Promise<string | null>>()
const generations = new Map<string, number>()

function cachedName(userId: string): string | null | undefined {
  try {
    const stored = sessionStorage.getItem(`${cachePrefix}${userId}`)
    return stored === null ? undefined : JSON.parse(stored) as string | null
  } catch {
    return undefined
  }
}

export function forgetCustomerFirstName(userId: string) {
  generations.set(userId, (generations.get(userId) ?? 0) + 1)
  try { sessionStorage.removeItem(`${cachePrefix}${userId}`) } catch { /* Storage can be unavailable. */ }
  inFlight.delete(userId)
}

export async function loadCustomerFirstName(client: SupabaseClient, userId: string, force = false): Promise<string | null> {
  if (force) generations.set(userId, (generations.get(userId) ?? 0) + 1)
  if (!force) {
    const cached = cachedName(userId)
    if (cached !== undefined) return cached
  }
  const existing = force ? null : inFlight.get(userId)
  if (existing) return existing
  const generation = generations.get(userId) ?? 0
  const request = (async () => {
    const { data, error } = await client.from("customer_profiles").select("full_name").eq("user_id", userId).maybeSingle()
    if (error) throw error
    const firstName = customerFirstName(data?.full_name)
    if ((generations.get(userId) ?? 0) === generation) {
      try { sessionStorage.setItem(`${cachePrefix}${userId}`, JSON.stringify(firstName)) } catch { /* Storage can be unavailable. */ }
    }
    return firstName
  })()
  inFlight.set(userId, request)
  try { return await request } finally { if (inFlight.get(userId) === request) inFlight.delete(userId) }
}
