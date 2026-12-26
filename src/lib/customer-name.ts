export function customerFirstName(fullName: string | null | undefined): string | null {
  const first = fullName?.trim().split(/\s+/u)[0]?.trim()
  return first || null
}

export function customerInitials(fullName: string | null | undefined): string {
  const parts = fullName?.trim().split(/\s+/u).filter(Boolean) ?? []
  return parts.length ? parts.slice(0, 2).map((part) => part[0].toLocaleUpperCase()).join("") : "M"
}
