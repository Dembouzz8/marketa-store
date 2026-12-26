import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const read = (name) => fs.readFileSync(path.join(root, name), "utf8").replace(/\r\n/gu, "\n")
const c1 = read("supabase/migrations/20261208155223_add_trusted_variant_effective_pricing.sql")
const c2 = read("supabase/migrations/20261208202113_add_trusted_checkout_reviewed_price_protection.sql")
const edge = read("supabase/functions/handle-checkout/index.ts")
const checkout = read("src/components/checkout-modal.tsx")
const separation = read("src/lib/checkout-separation.ts")
const recovery = read("src/lib/payment-recovery.ts")
const oldBody = body(c1)
const newBody = body(c2)
const preflight = c2.slice(c2.indexOf("do $preflight$"), c2.indexOf("$preflight$;"))
const postcondition = c2.slice(c2.indexOf("do $postcondition$"), c2.indexOf("$postcondition$;"))
const guardStart = c2.indexOf("create function marketa_private.guard_checkout_attempt_reviewed_version()")
const guardEnd = c2.indexOf("create or replace function public.construct_trusted_checkout_order(", guardStart)
const guardDdl = c2.slice(guardStart, guardEnd)

function body(source) {
  const start = source.indexOf("as $function$") + "as $function$".length
  const end = source.indexOf("$function$;", start)
  assert.ok(start > 0 && end > start)
  return source.slice(start, end)
}

const md5 = (value) => createHash("md5").update(value).digest("hex")
const sha256 = (value) => createHash("sha256").update(value).digest("hex")
const uuid = "11111111-1111-4111-8111-111111111111"
const variant = "22222222-2222-4222-8222-222222222222"
const anotherVariant = "33333333-3333-4333-8333-333333333333"
const otherProduct = "44444444-4444-4444-8444-444444444444"
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu
const maxKobo = 999_999_999_999

function normalize(items) {
  if (!Array.isArray(items) || items.length < 1 || items.length > 50) throw Error("input")
  const pricingAware = items.some((item) => Object.hasOwn(item ?? {}, "reviewed_unit_amount_kobo"))
  const grouped = new Map()
  for (const item of items) {
    if (!item || Array.isArray(item) || typeof item !== "object") throw Error("item")
    if (Object.keys(item).some((key) => !["product_id", "product_variant_id", "quantity", "reviewed_unit_amount_kobo"].includes(key))) throw Error("item")
    if (!uuidPattern.test(item.product_id) || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) throw Error("item")
    if (item.product_variant_id != null && !uuidPattern.test(item.product_variant_id)) throw Error("item")
    if (Object.hasOwn(item, "reviewed_unit_amount_kobo") !== pricingAware) throw Error("reviewed")
    if (pricingAware && (typeof item.reviewed_unit_amount_kobo !== "number" ||
      !Number.isInteger(item.reviewed_unit_amount_kobo) ||
      item.reviewed_unit_amount_kobo < 1 || item.reviewed_unit_amount_kobo > maxKobo)) throw Error("reviewed")
    const key = `${item.product_id.toLowerCase()}:${item.product_variant_id?.toLowerCase() ?? "ordinary"}`
    const prior = grouped.get(key)
    if (prior && prior.reviewed_unit_amount_kobo !== item.reviewed_unit_amount_kobo) throw Error("duplicate price")
    const quantity = (prior?.quantity ?? 0) + item.quantity
    if (quantity > 99) throw Error("quantity")
    grouped.set(key, {
      product_id: item.product_id.toLowerCase(),
      product_variant_id: item.product_variant_id?.toLowerCase() ?? null,
      quantity,
      ...(pricingAware ? { reviewed_unit_amount_kobo: item.reviewed_unit_amount_kobo } : {}),
    })
  }
  return { pricingAware, lines: [...grouped.values()].sort((a, b) =>
    a.product_id.localeCompare(b.product_id) ||
    (a.product_variant_id ?? "").localeCompare(b.product_variant_id ?? "")) }
}

function attemptModel({ items, catalogue, existing, customer = "customer", fingerprint = "a".repeat(64), now = 1 }) {
  const { pricingAware, lines } = normalize(items)
  if (existing) {
    if (existing.customer !== customer || existing.fingerprint !== fingerprint ||
      existing.version !== (pricingAware ? 1 : null) || existing.status !== "pending" ||
      existing.expires <= now || existing.lines.length !== lines.length ||
      (pricingAware && (existing.lines.some((line) =>
        line.gross_amount_kobo !== line.unit_amount_kobo * line.quantity) ||
        existing.lines.reduce((sum, line) => sum + line.gross_amount_kobo, 0) !== existing.total)) ||
      lines.some((line, index) => {
        const stored = existing.lines[index]
        return line.product_id !== stored.product_id || line.product_variant_id !== stored.product_variant_id ||
          line.quantity !== stored.quantity ||
          (pricingAware && line.reviewed_unit_amount_kobo !== stored.unit_amount_kobo)
      })) throw Error("conflict")
    return { outcome: "already_constructed", total: existing.total, inserts: 0 }
  }
  let total = 0
  for (const line of lines) {
    const selected = catalogue[`${line.product_id}:${line.product_variant_id ?? "ordinary"}`]
    if (!selected || !selected.active || selected.stock < line.quantity) throw Error("unavailable")
    if (!pricingAware && line.product_variant_id && selected.override != null) throw Error("reviewed required")
    const trusted = selected.override ?? selected.parent
    if (pricingAware && line.reviewed_unit_amount_kobo !== trusted) throw Error("stale")
    total += trusted * line.quantity
  }
  return { outcome: "constructed", total, inserts: 1 }
}

const ordinary = (price, productId = uuid) => ({ product_id: productId, quantity: 1, reviewed_unit_amount_kobo: price })
const selected = (price, variantId = variant, productId = uuid) => ({ product_id: productId, product_variant_id: variantId, quantity: 1, reviewed_unit_amount_kobo: price })
const catalog = (rows) => Object.fromEntries(rows.map(([key, parent, override = null, stock = 20]) => [key, { parent, override, stock, active: true }]))

test("static: additive transactional migration pins the complete accepted VP-C1 predecessor", () => {
  assert.match(c2, /^-- VP-C2:[^\n]*\n--[^\n]*\nbegin;\n/u)
  assert.match(c2, /set transaction isolation level repeatable read;/u)
  assert.match(c2, /\ncommit;\s*$/u)
  assert.equal((c2.match(/create or replace function public\.construct_trusted_checkout_order\(/gu) ?? []).length, 1)
  assert.equal(md5(oldBody), "d6bff54a67645fd28aa3d71c8917b761")
  assert.match(preflight, /constructor_record\.prosrc, E'\\r\\n', E'\\n'/u)
  assert.match(preflight, /d6bff54a67645fd28aa3d71c8917b761/u)
  assert.match(preflight, /product_variants_price_override_valid_check/u)
  assert.match(preflight, /constraint_record\.convalidated/u)
  assert.match(preflight, /order_items_financial_snapshot_bundle_check/u)
  assert.match(preflight, /order_items_foundation_variant_guard/u)
  assert.match(preflight, /private checkout-attempt permissions changed/u)
  assert.match(preflight, /VP-B1 price writing is not dormant/u)
  assert.doesNotMatch(c2.slice(0, c2.indexOf("create or replace function")), /\b(?:insert into|update|delete from) public\.(?:orders|order_items|payments|products|product_variants)\b/iu)
  assert.doesNotMatch(c2.slice(c2.indexOf("$function$;")), /\b(?:insert into|update|delete from) public\.(?:orders|order_items|payments|products|product_variants)\b/iu)
})

test("static: complete replacement body hash and unchanged protected regions", () => {
  // VP-F5B's accepted CASE-parenthesis correction changed the constructor body hash.
  assert.equal(md5(newBody), "485917ffd73f9c65c09a407b48d22887")
  assert.match(postcondition, /485917ffd73f9c65c09a407b48d22887/u)
  for (const [start, end] of [
    ["  perform vendor.id\n", "  for item_record in\n"],
    ["      if product_record.variant_mode = 'size' then\n", "      effective_unit_price := coalesce(\n"],
    ["    gross_amount_kobo := unit_amount_kobo *", "  insert into public.orders ("],
    ["  for item_record in\n    select item.value\n    from pg_catalog.jsonb_array_elements(prepared_items)", "  return query select\n    'constructed'::text"],
  ]) {
    const slice = (source) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)))
    assert.notEqual(oldBody.indexOf(start), -1)
    assert.notEqual(newBody.indexOf(start), -1)
    assert.equal(slice(newBody), slice(oldBody))
  }
  assert.match(newBody, /pricing_aware boolean := false;/u)
  assert.match(c2, /security definer\nset search_path = ''/u)
  assert.match(postcondition, /constructor_record\.proacl::text/u)
  assert.match(postcondition, /constructor_record\.owner_name is distinct from 'postgres'/u)
  assert.match(postcondition, /checkout_attempts_reviewed_price_contract_version_check/u)
  assert.match(postcondition, /not attribute\.atthasdef/u)

  const stagedObjectCheck = `  if exists (\n    select 1\n    from pg_catalog.jsonb_array_elements(p_items) as item(value)\n    where pg_catalog.jsonb_typeof(item.value) is distinct from 'object'\n  ) then\n    raise exception using\n      errcode = '22023',\n      message = 'Trusted checkout items are invalid.';\n  end if;\n\n`
  assert.equal(newBody.split(stagedObjectCheck).length, 2)
  const before = "    where not (item.value ?& array['product_id', 'quantity']::text[])"
  const restored = "    where pg_catalog.jsonb_typeof(item.value) is distinct from 'object'\n      or not (item.value ?& array['product_id', 'quantity']::text[])"
  assert.equal(newBody.split(before).length, 2)
  const reconstructedC2 = newBody.replace(stagedObjectCheck, "").replace(before, restored)
  // Undo only that correction to verify the historical C2 reconstruction fingerprint.
  const historicalC2 = reconstructedC2.replace("is distinct from (case when pricing_aware then 1 else 0 end)", "is distinct from case when pricing_aware then 1 else 0 end")
  assert.notEqual(historicalC2, reconstructedC2)
  assert.equal(md5(historicalC2), "51a2650076594e1a7b12520c2ea3b701")
})

test("static: reviewed input is bounded before bigint conversion and mixed lines fail", () => {
  const shape = newBody.indexOf("  if exists (\n    select 1\n    from pg_catalog.jsonb_array_elements(p_items)")
  const type = newBody.indexOf("if pg_catalog.jsonb_typeof(raw_item -> 'reviewed_unit_amount_kobo')")
  const range = newBody.indexOf("reviewed_numeric > 999999999999")
  const normalizedCast = newBody.indexOf("reviewed_unit_amount_kobo')::numeric)::bigint")
  assert.ok(shape > 0 && shape < type && type < range && range < normalizedCast)
  assert.match(newBody, /raw_item \? 'reviewed_unit_amount_kobo'\) is distinct from pricing_aware/u)
  assert.match(newBody, /reviewed_numeric is distinct from pg_catalog\.trunc\(reviewed_numeric\)/u)
  assert.match(newBody, /'product_id', 'product_variant_id', 'quantity',\n\s+'reviewed_unit_amount_kobo'/u)
  assert.doesNotMatch(newBody, /'vendor_id', 'commission'|\bround\(reviewed_numeric/u)
  assert.match(newBody, /Duplicate checkout lines disagree on reviewed price/u)
})

test("model: exact numeric and strict item validation", () => {
  for (const price of [1, 100, 100.0, maxKobo]) assert.equal(normalize([ordinary(price)]).lines[0].reviewed_unit_amount_kobo, price)
  for (const price of [null, "100", true, {}, [], 0, -1, 1.5, maxKobo + 1, Number.POSITIVE_INFINITY]) {
    assert.throws(() => normalize([ordinary(price)]), /reviewed/u)
  }
  assert.throws(() => normalize([ordinary(100), { product_id: otherProduct, quantity: 1 }]), /reviewed/u)
  assert.throws(() => normalize([{ ...ordinary(100), effective_price: 1 }]), /item/u)
  assert.throws(() => normalize([{ ...ordinary(100), vendor_id: uuid }]), /item/u)
  assert.throws(() => normalize([ordinary(100), { ...ordinary(100), quantity: "1" }]), /item/u)
  assert.throws(() => normalize([ordinary(100), { ...ordinary(100), quantity: 100 }]), /item/u)
  for (const scalar of ["item", 1, true, false, null, [ordinary(100)]]) {
    assert.throws(() => normalize([scalar]), /item/u)
    assert.throws(() => normalize([ordinary(100), scalar]), /item/u)
  }
  assert.deepEqual(normalize([ordinary(100)]).lines, [{
    product_id: uuid,
    product_variant_id: null,
    quantity: 1,
    reviewed_unit_amount_kobo: 100,
  }])
})

test("static: object type validation finishes before object-only key checks", () => {
  const shapeCheck = newBody.indexOf("where pg_catalog.jsonb_typeof(item.value) is distinct from 'object'")
  const shapeEnd = newBody.indexOf("message = 'Trusted checkout items are invalid.';", shapeCheck)
  const keyCheck = newBody.indexOf("where not (item.value ?& array['product_id', 'quantity']::text[])")
  const subtraction = newBody.indexOf("(item.value - array[", keyCheck)
  assert.ok(shapeCheck > 0 && shapeCheck < shapeEnd && shapeEnd < keyCheck && keyCheck < subtraction)
  assert.doesNotMatch(newBody.slice(shapeCheck, shapeEnd), /item\.value - array/u)
  assert.match(newBody.slice(shapeCheck, shapeEnd), /errcode = '22023'/u)
  assert.match(newBody.slice(keyCheck, keyCheck + 650), /reviewed_unit_amount_kobo/u)
})

test("static and model: attempt contract version is immutable while payment updates work", () => {
  assert.match(preflight, /guard_checkout_attempt_reviewed_version\(\)'\s*\) is not null/u)
  assert.match(preflight, /checkout_attempts_reviewed_version_immutable/u)
  assert.match(preflight, /pg_catalog\.aclexplode\(/u)
  assert.match(preflight, /privilege_record\.grantee = 0/u)
  assert.match(guardDdl, /create function marketa_private\.guard_checkout_attempt_reviewed_version\(\)\nreturns trigger\nlanguage plpgsql\nvolatile\nsecurity invoker\nset search_path = ''/u)
  assert.match(guardDdl, /new\.reviewed_price_contract_version is distinct from\n\s+old\.reviewed_price_contract_version/u)
  assert.match(guardDdl, /errcode = '23514',\n\s+message = 'Checkout attempt reviewed-price contract version is immutable\.'/u)
  assert.match(guardDdl, /return new;/u)
  assert.match(guardDdl, /alter function marketa_private\.guard_checkout_attempt_reviewed_version\(\)\n\s+owner to postgres;/u)
  assert.match(guardDdl, /revoke all privileges on function\n\s+marketa_private\.guard_checkout_attempt_reviewed_version\(\)\n\s+from public, anon, authenticated, service_role;/u)
  assert.match(guardDdl, /create trigger checkout_attempts_reviewed_version_immutable\nbefore update on public\.checkout_attempts\nfor each row\nexecute function marketa_private\.guard_checkout_attempt_reviewed_version\(\);/u)
  assert.match(postcondition, /guard_record\.prosecdef is distinct from false/u)
  assert.match(postcondition, /guard_record\.proconfig is distinct from/u)
  assert.match(postcondition, /guard_record\.prorettype is distinct from/u)
  assert.match(postcondition, /trigger_record\.tgtype = 19/u)
  assert.match(postcondition, /trigger_record\.tgfoid = guard_record\.oid/u)
  assert.match(postcondition, /pg_catalog\.has_function_privilege\(\n\s+role_name, guard_record\.oid, 'EXECUTE'/u)
  assert.match(postcondition, /privilege_record\.grantee = 0/u)

  const guardUpdate = (oldVersion, nextVersion, fields = {}) => {
    if (oldVersion !== nextVersion) throw Error("immutable")
    return { reviewed_price_contract_version: nextVersion, ...fields }
  }
  for (const version of [null, 1]) {
    assert.equal(guardUpdate(version, version).reviewed_price_contract_version, version)
    assert.equal(guardUpdate(version, version, { payment_reference: "reference" }).payment_reference, "reference")
    assert.equal(guardUpdate(version, version, { payment_authorization_url: "https://paystack.test/authorize" }).payment_authorization_url, "https://paystack.test/authorize")
  }
  assert.throws(() => guardUpdate(null, 1), /immutable/u)
  assert.throws(() => guardUpdate(1, null), /immutable/u)
  assert.match(c2, /check \(reviewed_price_contract_version = 1\)/u)
  assert.match(c2, /case when pricing_aware then 1 else null end/u)

  const paymentUpdate = edge.slice(edge.lastIndexOf('.from("checkout_attempts")'), edge.indexOf('.select("checkout_attempt_id")', edge.lastIndexOf('.from("checkout_attempts")')))
  assert.match(paymentUpdate, /payment_reference: reference/u)
  assert.match(paymentUpdate, /payment_authorization_url: authorizationUrl/u)
  assert.match(paymentUpdate, /updated_at: new Date\(\)\.toISOString\(\)/u)
  assert.doesNotMatch(paymentUpdate, /reviewed_price_contract_version/u)
})

test("model: exact identity, duplicate prices, quantity ceiling and deterministic order", () => {
  const lines = normalize([selected(200, anotherVariant), ordinary(100), selected(300), selected(300), ordinary(100)]).lines
  assert.deepEqual(lines.map((line) => [line.product_variant_id, line.quantity, line.reviewed_unit_amount_kobo]), [
    [null, 2, 100], [variant, 2, 300], [anotherVariant, 1, 200],
  ])
  assert.deepEqual(normalize([...lines].reverse()).lines, lines)
  assert.throws(() => normalize([selected(200), selected(201)]), /duplicate price/u)
  assert.throws(() => normalize([{ ...ordinary(100), quantity: 50 }, { ...ordinary(100), quantity: 50 }]), /quantity/u)
  assert.throws(() => normalize([ordinary(100), { ...selected(200), unexpected: 1 }]), /item/u)
})

test("model: all selling modes compare each trusted line without accepting either direction", () => {
  const rows = catalog([
    [`${uuid}:ordinary`, 100],
    [`${uuid}:${variant}`, 100, 200],
    [`${uuid}:${anotherVariant}`, 100],
    [`${otherProduct}:${variant}`, 300, 400],
  ])
  assert.deepEqual(attemptModel({ items: [ordinary(100), selected(200), selected(100, anotherVariant), selected(400, variant, otherProduct)], catalogue: rows }), { outcome: "constructed", total: 800, inserts: 1 })
  for (const wrong of [199, 201]) assert.throws(() => attemptModel({ items: [selected(wrong)], catalogue: rows }), /stale/u)
  assert.throws(() => attemptModel({ items: [ordinary(101)], catalogue: rows }), /stale/u)
  assert.throws(() => attemptModel({ items: [ordinary(100), selected(201)], catalogue: rows }), /stale/u)
  assert.throws(() => attemptModel({ items: [selected(199), selected(401, variant, otherProduct)], catalogue: rows }), /stale/u)
  const removedOverride = catalog([[`${uuid}:${variant}`, 100]])
  assert.throws(() => attemptModel({ items: [selected(200)], catalogue: removedOverride }), /stale/u)
  const changedParent = catalog([[`${uuid}:${variant}`, 150]])
  assert.throws(() => attemptModel({ items: [selected(100)], catalogue: changedParent }), /stale/u)
})

test("model: legacy transition is narrow, and any explicit override requires review", () => {
  const legacyOrdinary = { product_id: uuid, quantity: 1 }
  const legacyVariant = { product_id: uuid, product_variant_id: variant, quantity: 1 }
  assert.equal(attemptModel({ items: [legacyOrdinary], catalogue: catalog([[`${uuid}:ordinary`, 100]]) }).total, 100)
  assert.equal(attemptModel({ items: [legacyVariant], catalogue: catalog([[`${uuid}:${variant}`, 100]]) }).total, 100)
  for (const override of [100, 101]) assert.throws(() => attemptModel({ items: [legacyVariant], catalogue: catalog([[`${uuid}:${variant}`, 100, override]]) }), /reviewed required/u)
  assert.throws(() => attemptModel({ items: [selected(100), legacyOrdinary], catalogue: {} }), /reviewed/u)
  assert.match(newBody, /if not pricing_aware and variant_record\.price_override is not null then/u)
  assert.ok(newBody.indexOf("for share of variant") < newBody.indexOf("Reviewed checkout price is required for this variant."))
})

test("static and model: stale rejection precedes all order, attempt and authorization writes", () => {
  const stale = newBody.indexOf("message = 'Reviewed checkout price is stale.'")
  for (const target of ["insert into public.orders (", "insert into public.checkout_attempts (", "insert into marketa_private.trusted_order_item_insert_authorizations (", "insert into public.order_items ("]) {
    assert.ok(stale > 0 && stale < newBody.indexOf(target), target)
  }
  assert.ok(newBody.indexOf("for share of product") < newBody.indexOf("for share of variant"))
  assert.ok(newBody.indexOf("for share of variant") < stale)
  assert.match(newBody, /errcode = 'PZ201',\n\s+message = 'Reviewed checkout price is stale\.'/u)
  assert.doesNotMatch(newBody, /\b(?:update|delete from) public\.(?:products|orders|order_items|payments|payment_events|payout_ledger)\b/iu)
  assert.doesNotMatch(newBody, /paystack|http_post|net\.http/iu)
  assert.throws(() => attemptModel({ items: [ordinary(100), selected(201)], catalogue: catalog([[`${uuid}:ordinary`, 100], [`${uuid}:${variant}`, 100, 200]]) }), /stale/u)
})

test("model: replay uses stored line amounts, never current catalogue prices", () => {
  const items = [ordinary(100), selected(200)]
  const lines = normalize(items).lines.map((line) => ({
    ...line,
    unit_amount_kobo: line.reviewed_unit_amount_kobo,
    gross_amount_kobo: line.reviewed_unit_amount_kobo * line.quantity,
  }))
  const existing = { customer: "customer", fingerprint: "a".repeat(64), version: 1, status: "pending", expires: 10, total: 300, lines }
  const changedCatalogue = catalog([[`${uuid}:ordinary`, 900], [`${uuid}:${variant}`, 900, 1000]])
  assert.deepEqual(attemptModel({ items, existing, catalogue: changedCatalogue }), { outcome: "already_constructed", total: 300, inserts: 0 })
  for (const changed of [
    { items: [ordinary(101), selected(199)] },
    { items: [ordinary(100), selected(201)] },
    { items: [ordinary(100), selected(200, anotherVariant)] },
    { items: [ordinary(100), { ...selected(200), quantity: 2 }] },
    { customer: "other" }, { fingerprint: "b".repeat(64) },
    { existing: { ...existing, status: "confirmed" } },
    { existing: { ...existing, expires: 1 } },
    { existing: { ...existing, lines: [{ ...lines[0], unit_amount_kobo: null }, lines[1]] } },
    { existing: { ...existing, lines: [{ ...lines[0], gross_amount_kobo: 101 }, lines[1]] } },
    { existing: { ...existing, total: 301 } },
    { existing: { ...existing, version: null } },
  ]) assert.throws(() => attemptModel({ items, existing, catalogue: changedCatalogue, ...changed }), /conflict/u)
  const legacyItems = [{ product_id: uuid, quantity: 1 }]
  const legacyLine = [{ product_id: uuid, product_variant_id: null, quantity: 1, unit_amount_kobo: 100 }]
  assert.equal(attemptModel({ items: legacyItems, existing: { ...existing, version: null, total: 100, lines: legacyLine }, catalogue: changedCatalogue }).total, 100)
  assert.match(newBody, /existing_item\.unit_amount_kobo is distinct from\n\s+\(item\.value ->> 'reviewed_unit_amount_kobo'\)::bigint/u)
  assert.match(newBody, /existing_item\.gross_amount_kobo is distinct from/u)
  assert.match(newBody, /sum\(existing_item\.gross_amount_kobo::numeric\)/u)
  assert.match(newBody, /coalesce\(existing_record\.reviewed_price_contract_version, 0\)/u)
  assert.ok(newBody.indexOf("'already_constructed'::text") < newBody.indexOf("perform vendor.id"))
})

test("static: VP-C3 binds reviewed prices and protects the early recovery shortcut", () => {
  assert.match(edge, /const ITEM_FIELDS = new Set\(\[/u)
  assert.match(edge.slice(edge.indexOf("const ITEM_FIELDS"), edge.indexOf("const ITEM_FIELDS") + 160), /reviewed_unit_amount_kobo/u)
  assert.match(edge, /const canonicalRequest = JSON\.stringify\(\{/u)
  assert.match(edge, /marketa-checkout-reviewed-v1\\n\$\{canonicalRequest\}/u)
  assert.match(edge, /matchesStoredLines\(storedLines, checkout, storedTotal\)/u)
  assert.match(edge, /attempt\.reviewed_price_contract_version !==/u)
  assert.match(separation, /fingerprint: fingerprintVariantItems\(requestItems\)/u)
  assert.match(recovery, /checkout_attempt_id/u)
  assert.match(checkout, /submitPreparedReviewedAttempt/u)
  assert.doesNotMatch(checkout, /obtainCheckoutAttempt\(/u)
  assert.ok(edge.indexOf("const existingAttempt = await existingAttemptResponse(") < edge.indexOf(".rpc(\"construct_trusted_checkout_order\""))
  assert.ok(edge.indexOf('if (validation.value.mode === "legacy")') < edge.indexOf(".rpc(\"construct_trusted_checkout_order\""))
  assert.match(c2, /reviewed_price_contract_version smallint/u)
  assert.match(c2, /check \(reviewed_price_contract_version = 1\)/u)
  assert.match(c2, /case when pricing_aware then 1 else null end/u)
  assert.equal(sha256(read("supabase/migrations/20261208134322_add_variant_price_overrides.sql")), "81f7fe75093548cfb3673a101b238772b31ff93f0b75729a0d50a837893a52ba")
  assert.equal(sha256(c1), "f7c94781d2f5359bf558471c9616604646c70d0a9617fa868c0df790c164275f")
})
