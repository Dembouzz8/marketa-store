import {
  legacyCartMigrationIsLossless,
  migrateCartItemsToV2,
  normalizeCartItemsV2,
} from "@/lib/cart-model"
import type { CartItem } from "@/types"
import type { PersistOptions, PersistStorage } from "zustand/middleware"

export const CART_STORAGE_KEY = "marketa-cart"
// Version 3 makes pre-continuity version-2 writers refuse to strip evidence.
export const CART_PERSISTENCE_VERSION = 3
export const CART_WRITE_LOCK_NAME = "marketa-cart:write-v1"
const CONTINUITY_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function validCartContinuity(value: unknown): value is string {
  return typeof value === "string" && CONTINUITY_PATTERN.test(value) &&
    value === value.toLowerCase()
}

/** The caller owns this lock until its complete synchronous cart write settles. */
export async function withCartWriteLock<T>(action: () => T | Promise<T>): Promise<
  { status: "acquired"; value: T } | { status: "contended" | "unavailable" }
> {
  let locks: LockManager | undefined
  try { locks = globalThis.navigator?.locks } catch { return { status: "unavailable" } }
  if (!locks || typeof locks.request !== "function") return { status: "unavailable" }
  let acquired = false
  try {
    return await locks.request(CART_WRITE_LOCK_NAME,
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

export type CartPersistenceStatus =
  | "unchecked"
  | "healthy"
  | "corrupt"
  | "incompatible"
  | "unavailable"
export type CartPersistenceOperation = "idle" | "read" | "write" | "remove"
export type CartPersistenceDiagnostic =
  | "CART_STORAGE_CORRUPT_JSON"
  | "CART_STORAGE_INVALID_RECORD"
  | "CART_STORAGE_UNSUPPORTED_VERSION"
  | "CART_STORAGE_UNAVAILABLE"
  | "CART_STORAGE_READ_FAILED"
  | "CART_STORAGE_WRITE_FAILED"
  | "CART_STORAGE_REMOVE_FAILED"

export interface CartPersistenceHealth {
  status: CartPersistenceStatus
  operation: CartPersistenceOperation
  diagnostic: CartPersistenceDiagnostic | null
  hasStoredValue: boolean | null
  revision: number
}

export interface CartPersistenceHealthStore {
  getSnapshot(): CartPersistenceHealth
  subscribe(listener: () => void): () => void
}

export interface CartRawStorage {
  getItem(name: string): string | null
  setItem(name: string, value: string): void
  removeItem(name: string): void
}

export interface CartPersistedStateV3 {
  items: CartItem[]
  cart_continuity_id: string | null
}

export interface FutureCartState extends CartPersistedStateV3 {
  isCartOpen: boolean
}

export interface CreateCartPersistStorageOptions {
  getStorage?: () => CartRawStorage | null
}

export interface CartPersistenceController {
  storage: PersistStorage<unknown>
  health: CartPersistenceHealthStore
  observedRepairEvidence(): string | null
  repairEvidenceIsCurrent(expected: string): boolean
  authorizeDeliberateMutation(expectedRepairEvidence?: string): void
}

type HealthUpdate = Omit<CartPersistenceHealth, "revision">
type StorageOperation = Exclude<CartPersistenceOperation, "idle">
type MutationOperation = Extract<StorageOperation, "write" | "remove">

export class UnsupportedCartPersistenceVersionError extends Error {
  constructor() {
    super("Unsupported cart persistence version")
    this.name = "UnsupportedCartPersistenceVersionError"
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function browserStorage(): CartRawStorage | null {
  if (typeof window === "undefined") return null
  return window.localStorage
}

function envelopeFromUnknown(value: unknown):
  | { valid: true; value: { state: unknown; version: number } }
  | { valid: false; unsupported: boolean } {
  if (!isRecord(value)) {
    return { valid: false, unsupported: false }
  }

  const version = "version" in value ? value.version : 0
  if (
    typeof version !== "number" ||
    !Number.isSafeInteger(version) ||
    version < 0
  ) {
    return { valid: false, unsupported: false }
  }

  if (version > CART_PERSISTENCE_VERSION) {
    return { valid: false, unsupported: true }
  }

  if (!("state" in value)) {
    return { valid: false, unsupported: false }
  }

  if (!isRecord(value.state)) {
    return { valid: false, unsupported: false }
  }

  if (!Array.isArray(value.state.items)) {
    return { valid: false, unsupported: false }
  }
  if (version === 3 && value.state.cart_continuity_id !== null &&
    !validCartContinuity(value.state.cart_continuity_id)) {
    return { valid: false, unsupported: false }
  }

  return {
    valid: true,
    value: {
      state: value.state,
      version,
    },
  }
}

function itemsFromPersistedState(value: unknown): unknown {
  return isRecord(value) ? value.items : undefined
}

/**
 * Creates a lazy JSON adapter for Zustand persist plus an observable health
 * store. Calling this factory does not access window or localStorage.
 *
 * An incompatible envelope locks this controller for its lifetime. Every
 * destructive operation also rechecks the current raw envelope so a fresh
 * controller cannot sequentially bypass another controller's detection.
 * Browser storage has no atomic compare-and-swap, so this read-before-write
 * guard does not claim protection from simultaneous cross-tab mutations.
 */
export function createCartPersistStorage(
  options: CreateCartPersistStorageOptions = {}
): CartPersistenceController {
  const getStorage = options.getStorage ?? browserStorage
  const listeners = new Set<() => void>()
  const unresolvedFailures = new Map<
    StorageOperation,
    CartPersistenceDiagnostic
  >()
  let incompatibleLocked = false
  let protectedRecord = false
  let deliberateMutation = false
  let repairEvidence: string | null = null
  let authorizedRepairEvidence: string | null = null
  let snapshot: CartPersistenceHealth = Object.freeze({
    status: "unchecked",
    operation: "idle",
    diagnostic: null,
    hasStoredValue: null,
    revision: 0,
  })

  function publish(update: HealthUpdate): void {
    snapshot = Object.freeze({ ...update, revision: snapshot.revision + 1 })
    for (const listener of listeners) {
      try {
        listener()
      } catch {
        // Observer failures must not change the result of a storage operation.
      }
    }
  }

  function latestFailure(): CartPersistenceDiagnostic | null {
    const diagnostics = [...unresolvedFailures.values()]
    return diagnostics.at(-1) ?? null
  }

  function publishIncompatible(
    operation: StorageOperation,
    hasStoredValue: boolean | null
  ): void {
    publish({
      status: "incompatible",
      operation,
      diagnostic: "CART_STORAGE_UNSUPPORTED_VERSION",
      hasStoredValue,
    })
  }

  function recordFailure(
    operation: StorageOperation,
    diagnostic: CartPersistenceDiagnostic
  ): void {
    unresolvedFailures.delete(operation)
    unresolvedFailures.set(operation, diagnostic)
    publish({
      status: "unavailable",
      operation,
      diagnostic,
      hasStoredValue: null,
    })
  }

  function publishSuccessfulOperation(
    operation: StorageOperation,
    hasStoredValue: boolean
  ): void {
    unresolvedFailures.delete(operation)
    protectedRecord = false
    repairEvidence = null

    if (incompatibleLocked) {
      publishIncompatible(operation, hasStoredValue)
      return
    }

    const diagnostic = latestFailure()
    publish({
      status: diagnostic ? "unavailable" : "healthy",
      operation,
      diagnostic,
      hasStoredValue,
    })
  }

  function publishDataIssue(
    diagnostic: Extract<
      CartPersistenceDiagnostic,
      "CART_STORAGE_CORRUPT_JSON" | "CART_STORAGE_INVALID_RECORD"
    >,
    rawValue: string
  ): void {
    unresolvedFailures.delete("read")
    protectedRecord = true
    repairEvidence = rawValue

    if (incompatibleLocked) {
      publishIncompatible("read", true)
      return
    }

    const unresolvedDiagnostic = latestFailure()
    publish({
      status: unresolvedDiagnostic ? "unavailable" : "corrupt",
      operation: "read",
      diagnostic: unresolvedDiagnostic ?? diagnostic,
      hasStoredValue: true,
    })
  }

  function resolveStorage(
    operation: StorageOperation,
    failureDiagnostic: CartPersistenceDiagnostic
  ): CartRawStorage | null {
    let rawStorage: CartRawStorage | null
    try {
      rawStorage = getStorage()
    } catch {
      recordFailure(operation, failureDiagnostic)
      return null
    }

    if (!rawStorage) {
      recordFailure(operation, "CART_STORAGE_UNAVAILABLE")
      return null
    }
    return rawStorage
  }

  function mutationFailureDiagnostic(
    operation: MutationOperation
  ): CartPersistenceDiagnostic {
    return operation === "write"
      ? "CART_STORAGE_WRITE_FAILED"
      : "CART_STORAGE_REMOVE_FAILED"
  }

  function recordMutationPreflightReadFailure(
    operation: MutationOperation
  ): void {
    unresolvedFailures.delete("read")
    unresolvedFailures.set("read", "CART_STORAGE_READ_FAILED")
    recordFailure(operation, mutationFailureDiagnostic(operation))
  }

  /**
   * Validates the current backend value immediately before a mutation.
   * Successful preflight reads are deliberately silent health transitions;
   * the attempted mutation owns the resulting observable status.
   */
  function preflightMutation(
    name: string,
    operation: MutationOperation,
    expectedRepairEvidence: string | null = null
  ): { rawStorage: CartRawStorage; rawValue: string | null } | null {
    if (incompatibleLocked) {
      publishIncompatible(operation, true)
      return null
    }

    const rawStorage = resolveStorage(
      operation,
      mutationFailureDiagnostic(operation)
    )
    if (!rawStorage) return null

    let rawValue: string | null
    try {
      rawValue = rawStorage.getItem(name)
    } catch {
      recordMutationPreflightReadFailure(operation)
      return null
    }

    if (expectedRepairEvidence !== null && rawValue !== expectedRepairEvidence) {
      recordFailure(operation, mutationFailureDiagnostic(operation))
      return null
    }

    if (rawValue === null) {
      unresolvedFailures.delete("read")
      return { rawStorage, rawValue }
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(rawValue) as unknown
    } catch {
      // Corrupt JSON remains intentionally replaceable by a later mutation.
      return { rawStorage, rawValue }
    }

    const envelope = envelopeFromUnknown(parsed)
    if (!envelope.valid && envelope.unsupported) {
      unresolvedFailures.delete("read")
      incompatibleLocked = true
      publishIncompatible(operation, true)
      return null
    }

    if (envelope.valid) {
      unresolvedFailures.delete("read")
    }

    // Invalid supported envelopes retain the existing recoverable behavior.
    return { rawStorage, rawValue }
  }

  const storage: PersistStorage<unknown> = {
    getItem(name) {
      const rawStorage = resolveStorage("read", "CART_STORAGE_READ_FAILED")
      if (!rawStorage) return null

      let rawValue: string | null
      try {
        rawValue = rawStorage.getItem(name)
      } catch {
        recordFailure("read", "CART_STORAGE_READ_FAILED")
        return null
      }

      if (rawValue === null) {
        publishSuccessfulOperation("read", false)
        return null
      }

      let parsed: unknown
      try {
        parsed = JSON.parse(rawValue) as unknown
      } catch {
        publishDataIssue("CART_STORAGE_CORRUPT_JSON", rawValue)
        return null
      }

      const envelope = envelopeFromUnknown(parsed)
      if (!envelope.valid) {
        if (envelope.unsupported) {
          unresolvedFailures.delete("read")
          incompatibleLocked = true
          publishIncompatible("read", true)
        } else {
          publishDataIssue("CART_STORAGE_INVALID_RECORD", rawValue)
        }
        return null
      }

      const rawItems = itemsFromPersistedState(envelope.value.state) as unknown[]
      if (envelope.value.version < 2 && !legacyCartMigrationIsLossless(
        rawItems, envelope.value.version as 0 | 1)) {
        // Zustand still migrates recoverable siblings in memory. Its automatic
        // migration write is suppressed until an explicit cart-content edit.
        publishDataIssue("CART_STORAGE_INVALID_RECORD", rawValue)
        return migrateCartItemsToV2(rawItems, envelope.value.version as 0 | 1).length > 0
          ? envelope.value : null
      }
      if (envelope.value.version >= 2) {
        if (normalizeCartItemsV2(rawItems, true).length < rawItems.length) {
          // Keep the exact bytes; expose recoverable siblings in memory while
          // making any later repair an explicit cart mutation.
          publishDataIssue("CART_STORAGE_INVALID_RECORD", rawValue)
          return envelope.value
        }
      }

      publishSuccessfulOperation("read", true)
      // Zustand's migration write has no cart Web Lock. Keep old bytes until a
      // deliberate coordinated write establishes version 3 and its token.
      if (envelope.value.version < CART_PERSISTENCE_VERSION) protectedRecord = true
      return envelope.value
    },

    setItem(name, value) {
      const authorized = deliberateMutation
      const expectedRepairEvidence = authorizedRepairEvidence
      deliberateMutation = false
      authorizedRepairEvidence = null
      if (protectedRecord && !authorized) return
      const preflight = preflightMutation(name, "write", expectedRepairEvidence)
      if (!preflight) return

      let serialized: string
      try {
        serialized = JSON.stringify(value)
      } catch {
        recordFailure("write", "CART_STORAGE_WRITE_FAILED")
        return
      }

      try {
        // Transient verification or availability changes do not rewrite bytes.
        if (preflight.rawValue !== serialized) preflight.rawStorage.setItem(name, serialized)
      } catch {
        recordFailure("write", "CART_STORAGE_WRITE_FAILED")
        return
      }

      publishSuccessfulOperation("write", true)
    },

    removeItem(name) {
      const preflight = preflightMutation(name, "remove")
      if (!preflight) return

      try {
        preflight.rawStorage.removeItem(name)
      } catch {
        recordFailure("remove", "CART_STORAGE_REMOVE_FAILED")
        return
      }

      publishSuccessfulOperation("remove", false)
    },
  }

  const health: CartPersistenceHealthStore = {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }

  return {
    storage,
    health,
    observedRepairEvidence: () => repairEvidence,
    repairEvidenceIsCurrent(expected) {
      const rawStorage = resolveStorage("read", "CART_STORAGE_READ_FAILED")
      if (!rawStorage) return false
      try {
        return rawStorage.getItem(CART_STORAGE_KEY) === expected
      } catch {
        recordFailure("read", "CART_STORAGE_READ_FAILED")
        return false
      }
    },
    authorizeDeliberateMutation(expectedRepairEvidence) {
      deliberateMutation = true
      authorizedRepairEvidence = expectedRepairEvidence ?? null
    },
  }
}

/** Migrates supported v0/v1 identities without inferring effective money. */
export function migrateCartPersistedState(
  persistedState: unknown,
  version: number
): CartPersistedStateV3 {
  if (version !== 0 && version !== 1 && version !== 2) throw new UnsupportedCartPersistenceVersionError()
  const items = itemsFromPersistedState(persistedState)
  if (!Array.isArray(items)) throw new Error("Malformed saved cart")
  return {
    items: version === 2 ? normalizeCartItemsV2(items, true)
      : migrateCartItemsToV2(items, version),
    cart_continuity_id: null,
  }
}

/** Revalidates saved data and only merges the persisted cart slice. */
export function mergeCartPersistedState<T extends FutureCartState>(
  persistedState: unknown,
  currentState: T
): T {
  return {
    ...currentState,
    items: normalizeCartItemsV2(itemsFromPersistedState(persistedState), true),
    cart_continuity_id: isRecord(persistedState) &&
      validCartContinuity(persistedState.cart_continuity_id)
      ? persistedState.cart_continuity_id : null,
    isCartOpen: false,
  }
}

/**
 * Active version-3 configuration. Visibility and transient verification
 * evidence are deliberately excluded from persisted bytes.
 */
export function createCartPersistOptions<T extends FutureCartState>(
  storage: PersistStorage<unknown>
): PersistOptions<T, unknown> {
  return {
    name: CART_STORAGE_KEY,
    version: CART_PERSISTENCE_VERSION,
    storage,
    partialize: (state) => ({
      cart_continuity_id: state.cart_continuity_id ?? null,
      items: normalizeCartItemsV2(state.items).map(({ price_change_from_kobo: _change,
        availability: _availability, ...item }) => {
        void _change
        void _availability
        return { ...item, price_status: "unverified" as const }
      }),
    }),
    migrate: migrateCartPersistedState,
    merge: mergeCartPersistedState,
  }
}
