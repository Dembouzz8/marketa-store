export type BasketVendor = { id: string; name: string }
export type BasketVendors = Readonly<Record<string, BasketVendor>>

/** Presentation only: retain each original line and its exact identity. */
export function groupBasketLines<T>(lines: readonly T[], productId: (line: T) => string, vendors: BasketVendors) {
  const groups = new Map<string, { key: string; vendor: BasketVendor | null; lines: T[] }>()
  for (const line of lines) {
    const id = productId(line)
    const vendor = vendors[id] ?? null
    // Never imply that products with unknown sellers belong to the same seller.
    const key = vendor ? `vendor:${vendor.id}` : `unresolved:${id}`
    const group = groups.get(key) ?? { key, vendor, lines: [] }
    group.lines.push(line)
    groups.set(key, group)
  }
  return [...groups.values()]
}
