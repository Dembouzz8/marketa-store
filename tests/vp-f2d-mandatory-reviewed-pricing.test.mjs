import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import fs from "node:fs"
import test from "node:test"

const prefix = "supabase/migrations/"
const predecessor = fs.readFileSync(`${prefix}20261208202113_add_trusted_checkout_reviewed_price_protection.sql`, "utf8").replace(/\r\n/gu, "\n")
const migration = fs.readFileSync(`${prefix}20261217111636_require_reviewed_prices_for_new_checkout.sql`, "utf8").replace(/\r\n/gu, "\n")
const md5 = (value) => createHash("md5").update(value).digest("hex")
const body = (sql) => {
  const start = sql.indexOf("as $function$") + "as $function$".length
  const end = sql.indexOf("$function$;", start)
  assert.ok(start > 12 && end > start)
  return sql.slice(start, end)
}
const oldBody = body(predecessor)
const newBody = body(migration)
const guard = `  -- Existing attempts and orphan orders have already been reconciled above.
  -- Every new construction must carry reviewed unit prices, including
  -- ordinary products and variants that currently inherit their base price.
  if not pricing_aware then
    raise exception using
      errcode = '22023',
      message = 'Reviewed checkout prices are required for new construction.';
  end if;

`

test("VP-F2D source has exactly one constructor body hunk and immutable predecessor", () => {
  // The VP-F5B CASE correction was accepted in both migration bodies before application.
  assert.equal(md5(oldBody), "485917ffd73f9c65c09a407b48d22887")
  assert.equal(md5(newBody), "6deaafa130934222bb382654f2b6c32b")
  assert.equal(newBody.split(guard).length, 2)
  assert.equal(newBody.replace(guard, ""), oldBody)
  assert.equal((migration.match(/create or replace function public\.construct_trusted_checkout_order\(/gu) ?? []).length, 1)
})

test("VP-F2D guard follows replay and orphan reconciliation, before first construction write", () => {
  const replay = newBody.indexOf("'already_constructed'::text")
  const orphan = newBody.indexOf("Checkout attempt requires reconciliation.")
  const required = newBody.indexOf("if not pricing_aware then", orphan)
  const vendorLock = newBody.indexOf("perform vendor.id", required)
  const orderWrite = newBody.indexOf("insert into public.orders", required)
  const attemptWrite = newBody.indexOf("insert into public.checkout_attempts", required)
  assert.ok(replay > 0 && orphan > replay && required > orphan)
  assert.ok(vendorLock > required && orderWrite > vendorLock && attemptWrite > orderWrite)
  assert.match(newBody, /if raw_item \? 'reviewed_unit_amount_kobo' then\s+pricing_aware := true/u)
  assert.match(newBody, /raw_item \? 'reviewed_unit_amount_kobo'\) is distinct from pricing_aware/u)
  assert.match(newBody, /errcode = 'PZ201',\s+message = 'Reviewed checkout price is stale\.'/u)
})

test("VP-F2D migration fails closed on predecessor, security, and financial drift", () => {
  assert.match(migration, /begin;\nset transaction isolation level repeatable read;\nset local lock_timeout = '10s';\nset local statement_timeout = '120s';/u)
  assert.match(migration, /md5\(pg_catalog\.replace\(constructor_record\.prosrc[\s\S]*?'485917ffd73f9c65c09a407b48d22887'/u)
  assert.match(migration, /is distinct from '6deaafa130934222bb382654f2b6c32b'/u)
  for (const fragment of ["owner_name is distinct from 'postgres'", "prosecdef is distinct from true",
    "array['search_path=\"\"']::text[]", "provolatile is distinct from 'v'",
    "checkout_attempts_reviewed_version_immutable", "orders_financial_snapshot_bundle_check",
    "order_items_financial_snapshot_bundle_check", "product_variants_price_override_valid_check",
    "vendor price writer is not dormant", "constructor_acl", "protected_hash"]) {
    assert.ok(migration.includes(fragment), fragment)
  }
  assert.match(migration, /has_function_privilege\('service_role', constructor_record\.oid, 'EXECUTE'\)/u)
  assert.match(migration, /if role_name <> 'service_role'[\s\S]*?has_function_privilege\(role_name, constructor_record\.oid, 'EXECUTE'\)/u)
  assert.match(migration, /commit;\s*$/u)
  assert.doesNotMatch(migration.slice(0, migration.indexOf("create or replace function public.construct")),
    /\b(?:grant|revoke|update|insert|delete)\s+(?:all|execute|on|into)/iu)
})

// Executable branch model. This checks the accepted contract matrix; the SQL
// source assertions above tie its new branch to the precise constructor hunk.
function constructModel({ lines, existing = null, suppliedFingerprint = "same", identityMatches = true,
  currentUnit = 100, status = "pending" }) {
  const aware = lines.some((line) => Object.hasOwn(line, "reviewed"))
  if (lines.some((line) => Object.hasOwn(line, "reviewed") !== aware)) return "invalid_mixed"
  if (existing) {
    if (existing.version !== (aware ? 1 : null) || suppliedFingerprint !== existing.fingerprint ||
        !identityMatches || status !== "pending") return "conflict"
    return { outcome: "already_constructed", total: existing.total }
  }
  if (!aware) return "reviewed_required"
  if (lines.some((line) => line.reviewed !== currentUnit)) return "PZ201"
  return { outcome: "created", total: lines.reduce((sum, line) => sum + line.reviewed * line.quantity, 0) }
}

test("VP-F2D executable branch model covers ordinary, inherited, override and equal-parent legacy", () => {
  for (const kind of ["ordinary", "inherited", "override", "equal_parent_override"]) {
    assert.equal(constructModel({ lines: [{ kind, quantity: 1 }] }), "reviewed_required")
  }
  assert.deepEqual(constructModel({ lines: [{ kind: "ordinary", quantity: 2, reviewed: 100 }] }),
    { outcome: "created", total: 200 })
  assert.deepEqual(constructModel({ lines: [{ kind: "override", quantity: 2, reviewed: 100 }] }),
    { outcome: "created", total: 200 })
  assert.equal(constructModel({ lines: [{ quantity: 1, reviewed: 100 }, { quantity: 1 }] }), "invalid_mixed")
  assert.equal(constructModel({ lines: [{ quantity: 1, reviewed: 99 }] }), "PZ201")
})

test("VP-F2D executable replay model preserves legacy and reviewed stored totals and rejects mismatch", () => {
  const legacy = { version: null, fingerprint: "same", total: 321 }
  const reviewed = { version: 1, fingerprint: "same", total: 654 }
  assert.deepEqual(constructModel({ lines: [{ quantity: 1 }], existing: legacy, currentUnit: 999 }),
    { outcome: "already_constructed", total: 321 })
  assert.deepEqual(constructModel({ lines: [{ quantity: 1, reviewed: 100 }], existing: reviewed, currentUnit: 999 }),
    { outcome: "already_constructed", total: 654 })
  assert.equal(constructModel({ lines: [{ quantity: 1 }], existing: reviewed }), "conflict")
  assert.equal(constructModel({ lines: [{ quantity: 1, reviewed: 100 }], existing: legacy }), "conflict")
  assert.equal(constructModel({ lines: [{ quantity: 1 }], existing: legacy, suppliedFingerprint: "changed" }), "conflict")
  assert.equal(constructModel({ lines: [{ quantity: 1 }], existing: legacy, identityMatches: false }), "conflict")
})
