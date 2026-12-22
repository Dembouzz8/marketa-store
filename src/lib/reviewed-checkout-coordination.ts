/** One exclusive lock for cooperating same-origin runtimes sharing storage.
 * Callers hold it through their complete mutation or payment operation. A lock
 * is never queued: another tab must require a later deliberate customer action.
 */
export const REVIEWED_CHECKOUT_LOCK_NAME = "marketa-reviewed-checkout-attempt:mutation-v1"

export type ReviewedCoordinationResult<T> =
  | { status: "acquired"; value: T }
  | { status: "contended" | "unavailable" }

export async function withReviewedCheckoutLock<T>(
  action: () => Promise<T> | T
): Promise<ReviewedCoordinationResult<T>> {
  let locks: LockManager | undefined
  try { locks = globalThis.navigator?.locks } catch { return { status: "unavailable" } }
  if (!locks || typeof locks.request !== "function") return { status: "unavailable" }
  let acquired = false
  try {
    return await locks.request(REVIEWED_CHECKOUT_LOCK_NAME,
      { mode: "exclusive", ifAvailable: true }, async (lock) => {
        if (!lock) return { status: "contended" as const }
        acquired = true
        return { status: "acquired" as const, value: await action() }
      })
  } catch (error) {
    if (acquired) throw error
    return { status: "unavailable" }
  }
}
