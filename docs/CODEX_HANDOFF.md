# Codex handoff — Marketa

Snapshot reconciled for VP-F7 on 2026-12-22. The latest production and
documentation status is in "VP-F7 feature closure" at the end of this file.
Recheck the repository, linked migrations, and live
Supabase/Auth configuration before acting in a fresh conversation. The
repository and applied migrations take precedence over this handoff.
Earlier prerequisite, rollout, and stopped-release sections below are
historical checkpoints; they do not describe the current production state.

## Historical planning clarification — 2026-12-08

Earlier statements that D5 publication was release-off and variant purchasing
was disabled describe historical checkpoints. The December 8 handover
supersedes them for current planning. The project owner reports that the D5
publication and purchasing rollout is complete and the existing publication
and checkout gates are enabled. Disposable E2E was deliberately skipped, and
no independently confirmed live variant payment round trip is recorded here.
These rollout statements are owner reports, not newly verified deployment or
runtime evidence. Variant-specific pricing VP-B1 remains local, dormant,
unapplied, and unavailable in production.
`README.md` and `STOREFRONT_V2.md` retain older D5 status statements and were
not reconciled as part of this targeted VP-B1.1 correction.

## Repository checkpoint

- Branch: `main`.
- Reconciliation baseline HEAD: `79bbfd11bf78584f245e35e0e52fbd9677c10062`,
  matching `origin/main` before this documentation update.
- The canonical D5-1 migration is
  `supabase/migrations/20261117211005_add_secure_variant_publication_authority.sql`
  (SHA-256 `cf695906cb388cf08c8eeb1f5bfadcd349c83493610151ed05ca154214932469`).
  The accepted focused test is `tests/variant-publication-authority.test.mjs`
  (SHA-256 `53661f783e7788bed5214842b19fe59079ed6f1b814de95bd8fa40724eb8d9a3`).
- All 14 accepted source hashes match the final acceptance checkpoint. The
  responsive vendor order list SHA-256 is
  `8de86d516d2395d8c4d7fab78a432aff4ce9b5f2774c870c39780217e4b50fc5`; the
  detail page is
  `9c7f3aa02a9cfcb6a6e5a3a3d31ec2aaf7664f98f8a45d07c9e0c7ddf1d3c201`.
- Universal Product Variants Batches 2C-B1, 2C-B2, 2C-C2, 2C-C3, 2C-D2, and
  2C-D3-A1 are applied to the linked production database through
  `20261106105539_add_public_product_variant_projection.sql`, and D4-3
  `20261113092035_restrict_order_base_table_select.sql` and D5-1
  `20261117211005_add_secure_variant_publication_authority.sql` are applied.
  The production ledger contains all 36 canonical migrations.
- Five Edge Functions are active: `handle-checkout`, `paystack-webhook`,
  `payment-status`, `initiate-vendor-provisioning`, and
  `dispatch-paid-order-outbox`. The dispatcher is active with
  `verify_jwt=false` and performs its own bearer authentication. Production
  `handle-checkout` is the accepted D4 implementation: ID
  `75f93fff-bb2a-4af8-89c0-4b34f51152b4`, version `1`, ACTIVE, with
  `verify_jwt=false` and internal bearer authentication.

## Current product state

The storefront includes the homepage, searchable and filterable product
catalogue, product details, public vendor directory and storefronts, seller
application submission, and a persisted cart. Customer Auth, profiles, order
history, saved addresses, authenticated checkout, server-side payment
confirmation, and confirmed-payment cart finalization are implemented.

Customer, seller, and admin entry points share Supabase browser-session
infrastructure while retaining separate authorization checks. One Supabase
Auth UUID can represent a customer identity and own a vendor. A separate Auth
user or password is not created for seller access. A customer session alone
does not grant seller or admin authorization.

Vendor provisioning, shared account Auth, product and Storage activation
boundaries, and protected admin seller activation are production validated
through Batch 4C. Approval, provisioning, activation, and verification remain
separate states. Activation allows an approved and provisioned seller to sell;
it does not confer verification.

Atomic payment and stock finalization, the durable paid-order outbox, the
notification delivery ledger, the provider-neutral dispatcher, and the direct
Resend adapter are implemented. Real paid-order delivery is paused only at the
sender enablement boundary described below; that pause does not block
independent Marketa operations work.

## Product Variants status

**Batches 2B1 and 2B2 are complete for their approved backend and vendor UI
scopes.** Batch 2B1 installed the secure five-RPC management backend and the
supporting order-item index. Batch 2B2 application commit
`db704cd8df26a16e480b8cb26cd59e9440ba6aa0f` is deployed at
`https://marketa-store.vercel.app` against production Supabase project
`jznuklvrhfivbdsxgiwv`.

The vendor interface supports size-only, colour-only, and combined
size-and-colour draft variants; combination creation and deletion; label
editing; and optimistic stock-version protected stock updates. It restricts
ordinary-to-variant conversion to eligible drafts and preserves existing
ordinary-product behavior. Production migration
`20261026164616_restrict_variant_parent_product_deletion.sql` adds the
restrictive authenticated DELETE boundary: the existing active-owner policy
still governs ownership and activation, while variant-parent deletion is
denied even for unused drafts.

Accepted release evidence comprises 657 automated tests, seven authenticated
disposable security tests, 15 disposable browser scenarios, complete fixture
cleanup with baseline restoration, verified production migration state, a
Ready Vercel deployment, and production smoke checks of vendor product lists,
edit pages, the variants section, eligibility enforcement, ordinary-product
controls, the customer catalogue, and existing product-detail pages.

Customer-facing variant commerce remained deferred at Batch 2B2. Variant
parents were draft-only and could not be published then. Customer size or
colour selection, variant-specific purchases, variant-aware cart and checkout,
and variant-aware order and payment processing were outside that batch.

**Universal Product Variants Batches 2C-B1 and 2C-B2 are production-deployed
for their approved database scopes.** B1 supplies the additive canonical
category and generalized option foundation. B2 supplies the secure vendor RPC
contracts for generalized axes, values, explicit combinations, and draft stock
management while preserving legacy size/colour compatibility.

**Batch 2C-B3 is deployed.** The product edit flow integrates canonical
category selection and a universal option manager with category templates, up
to three axes, units and sizing systems, option values, explicit combinations,
draft variant stock management, and optimistic stock-version conflict
protection through the secure B2 RPCs. Authenticated disposable browser
validation completed and its fixtures were removed. The final corrected B3
run passed 39 focused tests; separately, an earlier run passed 712 repository
tests and the production build.

**Batch 2C-C1 architecture reconciliation is complete. Batch 2C-C2 is deployed
and independently verified in production.** Migration
`20261103084943_add_generalized_order_item_variant_snapshot.sql` adds versioned
JSONB option snapshots, strict immutable validation, a composite variant
ownership foreign key, generalized order-item identity constraints, and
historical snapshot immutability. Installation and read-only verification
passed with the existing purchase guard, financial finalizer, stock function,
RLS, grants, and historical business rows preserved.

The project owner explicitly waived a fresh C2 production backup and accepted
the recovery risk.

**Batch 2C-C3 atomic variant-aware payment finalization is deployed and
independently verified in production.** Migration
`20261104092307_add_variant_aware_paid_order_finalization.sql` advanced the
production ledger to 32 migrations. The installed finalizer MD5 is
`74a760039e13ce5ff09e3b9ef76d7c21`. It remains `SECURITY INVOKER`, retains an
empty `search_path`, and remains service-role-only. Service-role variant write
authority is limited to `UPDATE(stock)`.

The finalizer now deducts `products.stock` for ordinary items and
`product_variants.stock` for variant items without reducing parent stock. It
supports mixed orders, repeated variant rows, and multi-vendor orders while
keeping stock mutation, order confirmation, vendor credits, and paid-order
outbox creation atomic. Payment replay remains idempotent. The order-item
variant purchase guard remains enabled and unchanged.

Disposable validation covered real concurrency, insufficient stock, replay,
stock-version behavior, and financial rollback. A NULL-safety harness
assertion requiring one uniform diagnostic code did not pass; safe
reconciliation and financial rollback behavior were verified. Production
deployment did not execute a live payment. The owner explicitly waived a fresh
C3 production backup and accepted reduced recovery protection for C3 only.

**Batch 2C-D2 trusted variant order construction is complete and installed in
production.** Migration
`20261105084924_add_trusted_variant_order_construction.sql` advanced the ledger
to 33 migrations. Disposable PostgreSQL validation passed for security and ACL
boundaries, replay, legacy and generalized variant snapshots, mixed and
multi-vendor orders, ordinary product/vendor/stock concurrency, and atomic
rollback. Production compatibility preflight and post-install read-only
verification passed.

`public.construct_trusted_checkout_order(...)` is an internal,
service-role-only `SECURITY DEFINER` authority. It performs trusted server-side
order construction, creates immutable variant snapshots, and uses a private,
single-use authorization for protected order-item insertion. Construction does
not deduct stock or mutate payments, payment events, financial ledgers, or the
paid-order outbox. The accepted D4-1 checkout handler now calls this RPC,
while variant-bearing requests remain blocked by the checkout gate.

The pre-D2 recovery checkpoint passed an application-database restore drill,
not full Supabase platform recovery. At D2 acceptance, generic variant
parents and rows were draft-only under both publication constraints, and true
two-session active-variant races were unverified. D5-1 later passed all eight
concurrency races; customer variant purchasing remains disabled.

**Batch 2C-D3-A1 public product and variant projection is complete and installed
in production.** Migration
`20261106105539_add_public_product_variant_projection.sql` advanced production
to 34 migrations. Disposable PostgreSQL validation passed, all fixture changes
rolled back, and the production installation plus independent read-only
verification preserved existing business and financial data.

The postgres-owned `public.public_storefront_products` view is an allowlisted
security-invoker and security-barrier surface with anonymous and authenticated
SELECT only. The stable, postgres-owned, `SECURITY DEFINER`
`public.get_public_product_variant_projection(uuid)` RPC has an empty
`search_path`, MD5 `eddab14949efe1400338ca7ee9688675`, and grants execution only
to `anon` and `authenticated` among application roles. The C3 private-table
grant matrix remains unchanged.

D3-A1 projects deterministic legacy and generalized identities and only
explicit eligible combinations. It preserves zero-stock combinations while
requiring real variant stock for availability; it never falls back to parent
stock.

**Batch 2C-D3-A2 is committed and its production application release is
complete.** Commit `f5fc62be2265059b839068cbf21d816e1ec3df8d` is running in
READY deployment `dpl_3g33aQTzfGDr3Mbow9YnY4eALTtU` at
`https://marketa-store.vercel.app`. The production customer integration uses
the D3-A1 public product projection across the homepage,
catalogue/search, product detail, related products, and same-vendor products.
Ordinary products retain ordinary stock behavior. Variant cards use only projected
variant availability, show **Select Options**, and do not invoke the exact variant
projection RPC until a variant detail page is opened.

The selector supports legacy size, colour, and size-colour identities and
generalized one-to-three-axis combinations. It presents only explicit in-stock
combinations, resolves the authoritative variant UUID, clears dependent values
when a prior selection makes them unreachable, and fails closed on malformed or
unavailable projections. At the D3-A2 checkpoint, variant Add to Cart was
disabled, so there was no variant cart identity or customer variant purchase
path. D3-A3 later added cart-line identity; variant checkout remains blocked.
D2 was dormant and both draft-only publication constraints were validated at
that checkpoint.

The same local batch corrects punctuation-safe catalogue search and out-of-range
pagination. Search preserves visible punctuation, strips control characters,
enforces the 100-character bound, and escapes quoted PostgREST operands. Pagination
uses a bounded count-first query and handles stale pages without exposing
`PGRST103`; links reset to page 1 when search or filters change.

Final validation comprised 209 focused and regression tests, TypeScript,
changed-file ESLint, a production build, and rendered Chrome QA. The owner then
completed nine successful production storefront smoke checks. The QA did not
execute real variant publication, cart, checkout, or payment. Full-tree ESLint
still reports the parked payout-table error and three existing image warnings;
changed-file ESLint passes. The repository has no application rollback runbook.

Disposable synthetic performance was 35.760 ms with 28,515 shared hits for the
availability filter and 23.775 ms with 22,641 shared hits for the
100-combination projection. These figures are not production guarantees.
Performance assessment is required before broad storefront rollout.

**Batch 2C-D3-A3 is released to production.** Commit
`1fe86986fd9109fca48d3f3ce46e3f9595a3b4cc` is running in READY deployment
`dpl_CV1t5UvuqRYDoxPTEqXgcQ8G1XH4` at
`https://marketa-store.vercel.app`. The released `CartItemV1` contract
distinguishes ordinary and variant lines and gives every line an exact
deterministic `cartLineId`. Ordinary identity uses the product UUID; variant
identity uses the product and exact variant UUID. Ordinary Add to Cart remains
functional. Variant lines are structurally supported, but the selector cannot
add them and customer variant purchasing remains disabled.

The existing `marketa-cart` persistence record is version 1. Supported
version-0 ordinary carts migrate without inferring variant identity.
Browser-storage health protects customer bytes across unchecked, healthy,
recoverably corrupt, unavailable, and incompatible states. Active mutations
require completed hydration and safe health, and unsupported future-version
bytes remain protected by a lifetime lock. Totals use exact kobo arithmetic and
enforce a whole-cart ceiling of 999,999,999,999 kobo. Stored price and stock
values are non-authoritative snapshots.

Cart visibility now uses an independent non-persisted Zustand UI store with
only `isCartOpen` and `setCartOpen`. Opening and closing notify React
subscribers without writing or removing `marketa-cart` data. Explicit content
mutations still use the accepted persistence adapter. Browser `localStorage`
operations are not atomic across tabs.

Two independent checkout guards reject variant, malformed, unhydrated, unsafe,
or otherwise ineligible carts, including a fresh check immediately before
payment initialization. Ordinary checkout retains the existing `product_id`
plus `quantity` payload and compatible ordinary cart fingerprint.
Payment-success cleanup requires matching healthy ordinary-cart evidence.
D3-A3 changes no database object, migration, Paystack integration, checkout
Edge Function, paid-order finalizer, D2 constructor, publication rule, RLS
policy, or ACL.

Final independent validation passed 921 of 921 repository tests, TypeScript,
changed-file ESLint, the production build, and the executed Chrome QA. Ordinary
cart behavior, selected quantities, navbar counts, refresh persistence,
version-0 migration, valid version-1 reload, corrupt and future-version storage
protection, ordinary checkout entry, variant checkout blocking, zero-write
visibility changes, and mobile cart layout passed. Rendered variant-selector
browser QA was not executed because the public catalogue has no published
variant fixture. Dedicated selector source tests passed and purchasing remains
disabled; the rendered case is not recorded as passed.

Post-release production smoke testing passed ordinary Add to Cart, navbar cart
counts, quantity increase and decrease, targeted item removal, refresh
persistence, and zero-write cart open/close behavior. The version-1 ordinary
line survived refresh at quantity two, the navbar count remained two, and the
cart initialized closed. Open and close preserved the exact stored bytes.
Ordinary checkout entry remained enabled and redirected the signed-out browser
to the login flow while preserving the cart. Authenticated checkout was not
exercised and no payment was initiated. The production catalogue had no
published variant fixture, so rendered variant-selector browser QA remained
unexecuted; variant purchasing remains disabled.

The accepted pre-launch release policy is forward-fix-first. The owner accepted
the limited version-1 cart rollback risk and cancelled the proposed
compatibility bridge. Rolling back to the original D3-A2 build is unsafe for
upgraded version-1 carts because that build can read them as empty and overwrite
their persisted contents. Preserve version-1 cart data and issue a forward fix
if a production defect is found.

**Batch 2C-D3-A4 checkout separation is production-deployed.** Commit
`f9b2a3c6badc911d3ba56220807f8cbc5a1cd825` is deployed at
`https://marketa-store.vercel.app`, and the owner completed the production
smoke test successfully. It introduces a pure client-side
separation contract with discriminated ordinary and variant checkout
identities. Exact variant identity includes `product_variant_id`. Only a wholly
valid ordinary cart can produce the established wire items of `product_id` and
`quantity`; variant-only, mixed, duplicate, malformed, and unknown carts fail
closed as a whole. Invalid siblings cannot be filtered into a payable subset,
and variant lines never fall back to the parent product. Display prices, stock,
labels, and selected options remain non-authoritative.

The existing ordinary fingerprint and supported attempt and pending-checkout
recovery behavior remain compatible. After asynchronous authentication, the
modal reads the latest Zustand cart, runs the existing D3-A3 eligibility guard,
and derives both the fingerprint and request from one successful preparation.
The existing sidebar and modal guards remain. D3-A4 activates no variant
fingerprint, variant wire payload, payment initialization, D2 constructor call,
Edge Function, database, migration, Paystack, or publication change in D3-A4.

Acceptance passed 929 of 929 repository tests, including 16 of 16 checkout
boundary tests, TypeScript, changed-file ESLint, and the production build.
Synthetic Chrome/CDP QA passed ordinary modal entry, exact ordinary request
identity, current-cart revalidation, variant-only and mixed rejection,
signed-out login redirection, and mobile checkout entry. The later owner
production smoke test passed. No real payment or variant activation occurred.

### D4 implementation and production acceptance

**D4-1, D4-2, and D4-3 are production-complete as of 2026-11-17 on protected
production project `jznuklvrhfivbdsxgiwv`.** The accepted application release is
commit `9dce8f85bce4ce4d607f4e51b06c74219f5ff13e`, deployed by Vercel as
`dpl_BsqB5u12QCHmqRdEnYyrPp98PaUY`.

- D4-1 changes `handle-checkout` to perform strict server-side item identity
  validation and delegate construction once to the installed service-role-only
  `public.construct_trusted_checkout_order` RPC. It removes direct Edge order,
  item, and attempt inserts, separate financial authority, and compensating
  deletion. Only a validated `constructed` result can initialize Paystack;
  `already_constructed` resolves through the existing attempt/recovery path and
  never initializes again. Ordinary fingerprint bytes, trusted customer data,
  C3 finalization, ambiguous-provider safeguards, and pending-attempt recovery
  are preserved. Variant input support is structurally testable, but the
  production-default server gate rejects every variant-bearing request before
  RPC or provider activity.
- D4-2 adds bounded server-authorized customer and vendor history loaders and
  immutable snapshot presentation. Customer order history retains necessary
  whole-order information. Vendors receive only their own items, item earnings,
  required customer/shipping context, and safe order status—not other vendors'
  earnings or unnecessary whole-order totals and identifiers. Ordinary, legacy
  variant, generalized variant, missing-product, and unavailable-financial
  history all have explicit presentation contracts.
- D4-3 migration
  `20261113092035_restrict_order_base_table_select.sql` transactionally revokes
  SELECT on `public.orders` and `public.order_items` from `authenticated`,
  `anon`, and `PUBLIC`. Its preflight/postconditions prove the expected columns,
  roles, four RLS policies, protected functions, and full service-role authority
  without editing those contracts. Canonical SHA-256:
  `d37c3f279962e3432f3a4d03cf4dcab1de0fcf6cb69c934eaf96631e8cf31411`.

Final disposable integration covered trusted construction, database
concurrency, C3 financial finalization, genuine Auth authorization,
authenticated and anonymous direct API denial, restricted Deno execution,
simulated payment initialization, replay and failure paths, and variant
containment. Final acceptance evidence is 985/985 repository tests, 260/260
targeted integration tests, 56/56 final focused regressions, 22/22 disposable
manual QA checks, and 6/6 production browser smoke checks. The production
authenticated session was verified; `orders` and `order_items` REST requests
each returned HTTP 403 / PostgreSQL `42501`; anonymous API denial and hosted
non-payment checks passed. Manual authenticated browser QA passed after the
vendor order list and detail pages were corrected for approximately 390 px
viewports; desktop behavior, authorization, snapshot labels, shipping data, and
financial calculations were preserved. The owner confirms there are no active
n8n workflows.

The responsive correction hashes are:

- `src/app/vendor/orders/page.tsx`:
  `8de86d516d2395d8c4d7fab78a432aff4ce9b5f2774c870c39780217e4b50fc5`
- `src/app/vendor/orders/[id]/page.tsx`:
  `9c7f3aa02a9cfcb6a6e5a3a3d31ec2aaf7664f98f8a45d07c9e0c7ddf1d3c201`

At the D4 cutover, production recorded all 35 then-canonical migrations,
including D4-3 `20261113092035_restrict_order_base_table_select.sql`.
The accepted production `handle-checkout` is ACTIVE with ID
`75f93fff-bb2a-4af8-89c0-4b34f51152b4`, version `1`, `verify_jwt=false`, and
source SHA-256
`a2416556eae4cab9b4ac98e74ffe2e057db412122f4582b9004e8b826667b12d`.

### D4 production cutover record

The controlled cutover used the official Supabase Management API transport.
Old `handle-checkout` v12 was removed, the old runtime drained for 185 seconds,
and the accepted D4 handler was deployed after D4-3. Pending inventory remained
unchanged, no unintended financial writes occurred, protected D2/C2/C3 hashes
stayed unchanged, and every unrelated function was preserved.

The production smoke checks were deliberately non-payment. Positive payment
initialization was tested through restricted local Deno with a mocked provider,
not through a payable hosted request. Paystack remains in test mode. The
accepted historical test-payment discrepancies remain unchanged, and historical
test-data cleanup remains a prelaunch backlog. There are no active n8n
workflows.

Recovery remains forward-fix-first: do not reopen base-table access or restore
v12 after trusted-constructor execution. Preserve pending attempts, reconcile
provider ambiguity by stored reference and provider evidence, and retain the
original attempt identity. The D3-A3 version-1 cart and D3-A4
separation/recovery contracts remain mandatory.

### D5-1 production installation and release-off status

D5-1 implementation is complete and passed disposable validation: 89 runtime
tests, 31 focused source tests, and all 8 genuine PostgreSQL concurrency races
passed. Canonical-versus-installed publication RPC parity passed, including the
actor-binding correction. Security, ACL, locking, release-default, and failure
behavior review identified no technical defect.

The canonical D5-1 migration is installed and verified in production. Its
publication RPC is owned by `postgres`, uses `SECURITY DEFINER` with the
accepted `search_path`, and grants EXECUTE only to `authenticated`, not
`PUBLIC`, `anon`, or `service_role`. The stored RPC body matches the canonical
migration. The private release-control singleton is FALSE, the publication
authorization table has zero rows, and production has zero active variant
products and zero active variants. No production variant products were activated.
`VARIANT_PUBLICATION_UI_ENABLED` must remain disabled or unset; vendor
publication and variant checkout remain disabled.

D5-2A and D5-2B are accepted, and D5-2C preparation is complete. Customer
variant purchasing is next; D5-3 and later activation stages remain gated.

Race H fixes the application contract at one publication operation per
transaction. Multiple publication operations inside one explicit transaction
can invert D2 lock ordering and create PostgreSQL deadlock SQLSTATE `40P01`.
This is a D5-2 interface constraint, not an unresolved D5-1 correctness failure.

## Vendor provisioning status

The core invariant is: **approved != provisioned != active != verified**.

### Foundation and review

- **Batch 1A — COMPLETE/APPLIED:** private `admin_users` authorization;
  vendor-application provisioning fields and state model; inactive-by-default
  vendors; narrowed seller privileges. Location-length reconciliation was
  applied separately.
- **Admin bootstrap — COMPLETE:** a confirmed, non-vendor Auth account was
  deliberately added to `admin_users`; no account identifier is recorded here.
- **Batch 1B — COMPLETE/APPLIED:** service-role-only transition functions:
  - `review_vendor_application(...)`
  - `claim_vendor_application_provisioning(uuid)`
  - `record_vendor_application_auth_identity(uuid, uuid, boolean)`
  - `fail_vendor_application_provisioning(uuid, text)`
  - `finalize_vendor_application_provisioning(uuid, uuid)`
- **Batch 2 — COMPLETE/DEPLOYED:** minimal admin application review UI with
  server-side admin authorization. Approval leaves an application at
  `approved/not_started`; approval alone does not create an Auth identity or
  vendor and does not activate or verify a vendor.

### Auth identity, invitation, and initiation

- **Batch 3A — COMPLETE/APPLIED:**
  `public.resolve_vendor_application_auth_identity(uuid)` is an
  application-scoped, read-only, service-role-only resolver.
- **Batch 3B — COMPLETE/DEPLOYED:** vendor Auth callback, pre-vendor onboarding
  landing, fixed customer-login return, and narrow proxy exceptions. Vendor
  dashboard protection remains in force.
- **Batch 3C1 — COMPLETE/PRODUCTION VALIDATED:** invite acceptance is
  scanner-safe. GET validates and stores the invite token in a short-lived
  HttpOnly cookie without consuming it; a token-free confirmation page
  requires explicit seller action; POST verifies the invite and establishes
  the cookie-backed Auth session. Failure paths discard partial Auth cookies.
- **Batch 3C2 — COMPLETE FOR TEST-MODE INFRASTRUCTURE:** Supabase custom SMTP
  through Resend test mode, the seller invitation template, and invitation
  delivery were validated. A production sending domain and sender remain
  deferred.
- **Batch 3D1 — COMPLETE/DEPLOYED/PRODUCTION VALIDATED:** the
  `initiate-vendor-provisioning` Edge Function verifies the caller and private
  admin membership, accepts only `application_id`, safely resolves or invites
  the application email, records the Auth UUID, and stops at
  `awaiting_enrollment`. It does not create, activate, or verify a vendor.
  Uncertain cross-system invitation outcomes require reconciliation and never
  trigger an automatic reinvite.
- **Batch 3D2 — COMPLETE/DEPLOYED/PRODUCTION VALIDATED:** the admin application
  UI invokes initiation through a same-origin Server Action and the current
  admin's cookie-backed Supabase session. Stable outcomes are mapped to
  controlled UI results; transport and malformed results remain uncertain and
  are not retried.

## Batch 3E — seller-owned finalization

**COMPLETE/PRODUCTION VALIDATED.** Application approval and invitation
acceptance do not create a vendor. An authenticated owner must explicitly
finalize seller enrollment from `/vendor/onboarding`.

- The server derives the current identity with `auth.getUser()` and requires a
  valid, confirmed Auth UUID and normalized email.
- Candidate applications are derived server-side from that identity. No
  client-supplied application ID, Auth UUID, or email is trusted.
- The application must be `approved/awaiting_enrollment`, linked to the exact
  Auth UUID and email, and have no vendor or provisioning timestamp.
- The existing privileged
  `finalize_vendor_application_provisioning(application_id, auth_user_id)`
  database authority performs finalization.
- Successful finalization creates the vendor with `is_active = false`, links
  it to the application, and moves provisioning to `provisioned`.
- Finalization does not activate or verify the vendor and creates no
  `vendor_verifications` row.
- Uncertain RPC outcomes are reconciled read-only and are never automatically
  replayed.

Production validation proved the test application reached `approved` and
`provisioned`, with an inactive vendor and zero verification rows.

## Batch 3F1 — shared account password setup

**COMPLETE/PRODUCTION VALIDATED.** A Marketa password belongs to the shared
Supabase Auth identity used for customer and seller sign-in.

- Newly invited sellers who do not already know a password are automatically
  routed to `/account/security/password` after successful finalization.
- Password setup uses the browser session and exactly
  `auth.updateUser({ password })`; service-role and Auth Admin authority do not
  handle the password.
- An existing customer whose confirmed email was reused for seller enrollment
  keeps the same Auth identity and existing password. They do not need a
  second seller password and may skip changing a password they already know.
- Production validation proved password setup, local seller logout, and
  subsequent `/vendor/login` with the chosen password. The same Auth/vendor
  relationship remained linked, and the vendor remained inactive and
  unverified.

The intended new-seller journey is:

`application -> approval -> enrollment invitation -> explicit invite`
`confirmation -> onboarding -> seller-account finalization -> password setup`
`-> seller dashboard`

## Batch 3F2 — shared scanner-safe password recovery

**COMPLETE/PRODUCTION VALIDATED.** Customer and seller login both link to the
same `/account/password/forgot` route. Recovery belongs to the shared Marketa
Auth account and is not vendor-specific.

The implemented flow is:

`/account/password/forgot -> resetPasswordForEmail() -> Recovery email`
`-> GET /account/auth/recovery -> transient HttpOnly recovery cookie`
`-> token-free /account/auth/recovery/confirm -> explicit POST`
`-> verifyOtp({ token_hash, type: "recovery" })`
`-> validated recovery session -> /account/password/reset`
`-> updateUser({ password })`

- Recovery GET validates but does not verify or consume the OTP.
- GET stores the token in the recovery-specific
  `marketa-password-recovery` cookie and removes it from the URL before the
  explicit human POST.
- The cookie is HttpOnly, `SameSite=Lax`, Secure in production, short-lived,
  and path-scoped to the recovery flow.
- POST validates same-origin browser evidence, verifies the OTP exactly once,
  and requires a returned session, Auth cookie writes, and a matching live
  confirmed user from `auth.getUser()`.
- Malformed, expired, invalid, or already-used recovery links fail through a
  controlled token-free route. Partial Auth cookie writes are not returned.
- The public request response is anti-enumerating and never exposes raw
  provider errors or whether an account exists.

Production validation proved that the recovery request was accepted, the
email arrived, the link reached the token-free confirmation page, explicit
POST reached the protected reset page, and the replacement password was set.
Seller logout/login and customer login both succeeded with that same
replacement password. At the Batch 3F2 validation point, application/vendor
state remained approved, provisioned, inactive, and without a verification
row. Activation was validated later as a separate Batch 4C action.

## Batch 4A — vendor product activation boundary

**COMPLETE/APPLIED/PRODUCTION VALIDATED.** Migration
`20260925120000_harden_vendor_product_activation_boundary.sql` enforces seller
activation at the product database boundary.

- Inactive sellers retain dashboard, settings, orders, payouts, and read-only
  access to their own product history.
- Inactive sellers cannot create, edit, delete, change stock, or toggle product
  status. Active sellers can manage their own products.
- New products default to inactive drafts.
- Public product visibility requires both `products.is_active = true` and an
  active owning vendor.
- Own-product SELECT remains independent of vendor activation.
- Authenticated sellers cannot update `vendors.is_active`.
- Verification is not part of this product-management or visibility boundary.

## Batch 4B1 — product-image Storage write boundary

**COMPLETE/APPLIED.** Migration
`20260925160000_harden_product_image_storage_write_boundary.sql` establishes
the seller Storage boundary for the public `product-images` bucket.

- The bucket remains public with a 5 MiB object limit and exactly JPEG, PNG,
  and WebP allowed MIME types.
- Authenticated active sellers may SELECT and INSERT only within their own
  vendor UUID namespace.
- Seller Storage UPDATE and DELETE authority is not granted.
- Application-generated names use
  `<vendorId>/<crypto.randomUUID()>.<mime-derived-extension>`.
- Six legacy root objects remained untouched during validation.
- Public bucket access means a person who already knows an exact object URL can
  fetch it independently of product/vendor listing visibility.

The real-image production smoke test is intentionally deferred until there is
an actual product/image the project owner wants to use. This does not make
Batch 4B1 incomplete.

## Batch 4C — seller activation

The governing business rule is: **activation and verification are separate.**
Activation allows an admin to permit an already approved and provisioned
seller to sell. Verification is a separate badge/status system and is not
required for activation.

### Batch 4C1 — database activation authority

**COMPLETE/APPLIED.** Migration
`20260926231820_add_vendor_activation_authority.sql` adds nullable
`vendors.activated_at timestamptz` and `vendors.activated_by uuid` fields.

- The activation-audit pair must be both null or both non-null.
- The existing legacy active seller received no fabricated audit metadata.
- `activated_by` is an unlinked UUID; no foreign key was added.
- Sellers cannot directly mutate activation authority.

`public.activate_vendor_application(p_application_id uuid,
p_admin_user_id uuid)` is postgres-owned, `SECURITY DEFINER`, uses an empty
fixed `search_path`, and grants execution only to `service_role`. It validates
current admin membership itself, locks and checks the application and linked
vendor, and requires an approved/provisioned application with consistent
linkage. A valid inactive seller is activated atomically with audit metadata;
a valid already-active seller returns the idempotent `already_active` outcome.
Unexpected failures return controlled `operation_failed` output without raw
internal errors.

Activation does not mutate verification, products, Storage, orders, payouts,
or application review/provisioning state.

### Batches 4C2, 4C3A, and 4C3B — admin flow and runtime hardening

**COMPLETE/DEPLOYED/PRODUCTION VALIDATED.** The protected admin
vendor-application detail page supports explicit seller activation.

- The route is admin-only and applies strict same-origin validation. Vercel
  production requires HTTPS forwarded protocol and a matching forwarded host.
- The browser submits only the application identity. Current admin identity
  and service-role RPC authority remain server-side.
- Uncertain transport or response outcomes never replay the mutation. Exactly
  one read-only reconciliation may prove the seller is active.
- The UI requires explicit two-step confirmation, explains the immediate
  selling effects, and states that activation does not verify the seller.
- Active state renders without another activation button. Internal actor UUIDs
  and raw database/server errors are not exposed.

The first controlled production attempts failed before RPC execution because a
`"use server"` module exported a non-function runtime object. Fixed diagnostic
markers identified the Next.js runtime failure. Commit `6c79fa1` moved the
initial action state out of the server-action runtime export surface. A later
controlled production activation succeeded, and no automatic or duplicate
mutation occurred during the failed attempts.

### Production validation snapshot — 2026-09-28

These counts are a dated validation snapshot, not permanent invariants:

- Vendors: 2 total, 2 active, 0 inactive.
- Complete activation-audit pairs: 1; partial pairs: 0.
- Vendor verification rows: 0.
- Products: 6.
- `product-images` Storage objects: 6.
- The newly activated disposable seller owned no products at activation time,
  so activation did not unexpectedly expose any of its own products.
- The application remained approved and provisioned, and the activation actor
  matched a valid admin.

No disposable email, Auth/admin/application/vendor UUID, IP address, password,
token, or private Vercel identifier is recorded here.

## Historical test-scope maintenance

**COMPLETE.** Commit `9727fc7` (`stabilize historical batch scope tests`)
replaced brittle present-working-tree positive allowlists in the closed Batch
4A, 4B1, and 4C1 tests.

- Closed-batch scope assertions now verify each immutable implementation
  commit's exact file set.
- Later legitimate changes no longer require extending historical allowlists.
- Existing functional and security invariant tests remain in place.
- A shallow or source-only checkout skips only an unavailable historical
  commit-scope assertion; it does not skip the functional/security suite.
- Validation passed 304 of 304 tests.

## Canonical site origin and hosted Auth configuration

`MARKETA_SITE_URL` is the server-only authoritative origin used to construct
the password-recovery redirect. Its current production value is:

```text
https://marketa-store.vercel.app
```

This Vercel origin is temporary until Marketa adopts its custom domain. At
that point, update `MARKETA_SITE_URL`, the Supabase Site URL where appropriate,
the recovery redirect allow-list, seller invitation callback/origin settings,
and public Auth-email links that depend on the canonical domain.

The hosted Supabase Recovery template constructs the scanner-safe link from
`{{ .RedirectTo }}` and `{{ .TokenHash }}`, with `type=recovery`, rather than
using a one-use verification URL directly.

## Paid-order operations checkpoint

### Completed Ops 3 implementation

- **Ops 3B1 — COMPLETE/APPLIED:** durable `paid_order` parent outbox.
- **Ops 3B2 — COMPLETE/APPLIED:** atomic paid-order producer inside the
  payment-finalization transaction.
- **Ops 3C1B — COMPLETE/APPLIED:** notification delivery child ledger.
- **Ops 3C1C — COMPLETE:** provider-neutral dispatcher core.
- **Ops 3C1C.1 — COMPLETE:** provider idempotency is scoped to each persisted
  child delivery attempt.
- **Ops 3C1D — COMPLETE:** direct Resend adapter, customer renderer, vendor
  renderer, bounded provider timeout, conservative provider outcome
  classification, dispatcher processing budget, and focused tests.

Payment finalization and notification delivery are separate authorities:

`Paystack/webhook/finalizer -> authoritative financial finalization`
`-> durable paid_order outbox event`

`paid_order outbox -> Marketa dispatcher -> notification delivery ledger`
`-> transactional provider`

The dispatcher is not payment authority. Missing sender configuration,
provider failure, or email delivery failure does not roll back or block a
completed financial finalization.

### Ops 3C1D runtime readiness

- `dispatch-paid-order-outbox` is deployed and `ACTIVE`.
- JWT gateway verification is disabled intentionally; the function validates
  its own `MARKETA_DISPATCHER_SECRET` bearer credential.
- `MARKETA_DISPATCHER_SECRET` is configured. No value is recorded here.
- Unsupported-method, missing-auth, wrong-auth, and valid-auth/provider-disabled
  gates were proven in production.
- The valid-auth provider-disabled request returned
  `DELIVERY_PROVIDER_NOT_CONFIGURED` before service-role client creation or a
  parent claim.
- The dispatcher has sent no paid-order email.

The sanitized live checkpoint is:

- 24 migrations are applied; the latest is `20261007135410`.
- Exactly two `paid_order` parents remain pending while dispatcher scheduling
  is paused. The controlled Ops 4 production purchase created the second.
- No parent is processing.
- `notification_deliveries` contains zero rows.
- `pg_cron` and `pg_net` are absent, and no scheduler is installed.

Do not record the order ID, event ID, payment reference, recipient addresses,
or any dispatcher/provider secret in repository documentation.

### Provider pause and sender decision

Ops 3 is **PAUSED**, with reason `VERIFIED_SENDING_DOMAIN_REQUIRED`.

- `RESEND_API_KEY` is intentionally not configured for the dispatcher.
- `MARKETA_EMAIL_FROM` is intentionally not configured.
- The connected Resend account has no verified Marketa-controlled sending
  domain and no established production direct-send identity.
- Resend's onboarding/default test sender must not be treated as a production
  sender.
- `dantesportsacademy.com` must not be used or depended on for Marketa
  notifications because Marketa does not control that domain's DNS.
- A future sender must use a Marketa-controlled domain. Once one is available,
  verify it in Resend and create/configure the dedicated dispatcher sending
  credential without reusing or changing the Supabase Auth SMTP credential.

Seller invitation and paid-order email remain distinct systems:

`application -> Supabase Auth inviteUserByEmail -> Auth-managed delivery`

`paid_order outbox -> dispatch-paid-order-outbox -> direct provider adapter`

Successful Auth-managed seller invitation delivery does not prove that the
paid-order dispatcher can use the same sender. Do not redesign seller
invitation email as part of the notification-domain pause.

### n8n transition and exact resume order

The Marketa-owned outbox, dispatcher, and delivery ledger are the replacement
critical notification architecture. The old direct n8n compatibility call
still exists in `paystack-webhook` and remains intentionally until the
replacement completes a real controlled delivery proof. Do not remove it yet.

Resume Ops 3 in exactly this order:

1. **3C1D-S — sender enablement:** verify a Marketa-controlled domain and
   configure the dedicated direct-send credential and sender.
2. **3C1E — controlled first production dispatch:** process the existing
   parent through the proven dispatcher path.
3. **3C2 — scheduler:** begin only after successful 3C1E.
4. **3D — remove the old n8n webhook notification call:** begin only after
   successful 3C1E.
5. **3E — failure/retry/idempotency operational proof:** remains after the
   scheduler and n8n transition work.
6. Mark Ops 3 complete only after those steps succeed.

Pending outbox events must never be deleted or manually marked delivered
merely because provider delivery is paused.

### Work unaffected by the pause

The sender-domain blocker does not prevent independent work on checkout,
payment finalization, order operations, fulfilment, reconciliation design,
refund design, fraud controls, admin operations, payout hardening, vendor
operations, or other work that does not require outbound customer/vendor
notification. These areas are not implied complete by this statement.

### Ops 4 — Paid Order Stock Integrity — COMPLETE

- **Ops 4A — COMPLETE:** read-only stock-integrity audit.
- **Ops 4B — COMPLETE:** atomic paid-order stock-finalization design.
- **Ops 4C — COMPLETE/APPLIED:** authoritative stock consumption was added to
  `finalize_paystack_paid_order` by
  `20261007135410_add_atomic_paid_order_stock_finalization.sql`.

Initial disposable runtime validation exposed invalid schema-qualified
multi-array `UNNEST` usage. The corrected migration uses paired `ROWS FROM`
expansion. Production applied it successfully. The installed normalized
finalizer body hash is `7d381e91b5fe6585d4d5e60c4d7f6cc8`; the contained
legacy `decrement_stock` definition remains unchanged at
`0094f1ea6602edbfe18ac8f9619677b8`.

The finalizer aggregates authoritative order-item quantities by product,
locks products with `FOR UPDATE` in deterministic product UUID order, and
performs the checked stock decrement inside the same rollback boundary as
payment completion, seller credits, order confirmation, and the `paid_order`
outbox insert. Disposable validation proved exact replay/idempotency,
downstream rollback, insufficient-stock reconciliation, product-unavailable
reconciliation, activation neutrality, and exact-once legacy pending-order
stock consumption.

Insufficient stock returns non-retryable `RECONCILIATION_REQUIRED` with
`PAID_STOCK_INSUFFICIENT` and no partial stock or financial effects. Missing
products use safe reconciliation. Product and vendor activation state is not
a paid-time stock gate.

The controlled production purchase proof passed:

- Purchased quantity: `1`.
- Aggregate product stock: `278 -> 277`.
- Order: confirmed.
- Payment: successful, financial contract version `2`.
- Finalization outcome: `FINALIZED`.
- Payment event: completed.
- New `paid_order` outbox events: exactly `1`.
- Products with negative stock: `0`.

Genuine two-session last-unit, overlapping-product, finalizer/delete-race, and
order-item `NOWAIT` tests were not executed because independent disposable
PostgreSQL sessions were unavailable. They remain **DEFERRED VALIDATION**, not
an Ops 4 completion blocker. Do not describe concurrency as proven.

Ops 4 does not add an artificial low-stock cutoff or a stock-reservation
system. Reservation remains a possible future hardening item if
paid-but-out-of-stock cases become operationally meaningful. Vendor stale
absolute stock overwrites remain a separate future inventory-hardening item.
Refunds, payouts, reconciliation operations, and notification delivery remain
outside the completed Ops 4 scope. Ops 3 communications remains paused and
separate. Do not restore historical WF3/WF4/WF5 ordering.

### Compact status summary

Completed:

- Storefront, shared account/payment recovery, and checkout hardening work
  recorded elsewhere in this handoff.
- Vendor provisioning, seller-owned finalization, shared Auth, activation,
  and product/Storage boundaries.
- Atomic payment finalization and the durable paid-order parent outbox.
- Paid-order notification child ledger, provider-neutral dispatcher,
  attempt-scoped provider idempotency, and direct Resend adapter.
- Dispatcher authentication and provider-disabled production deployment.
- Ops 4 paid-order stock integrity through production-applied Ops 4C and its
  controlled production purchase proof.
- Product Variants Batches 2B1 and 2B2 through the production-deployed secure
  management backend, vendor sizes and colours interface, and restrictive
  variant-parent deletion boundary.
- Universal Product Variants Batches 2C-B1 and 2C-B2 through their
  production-deployed category/option foundation and secure generalized
  management RPCs.
- Batch 2C-B3 production deployment for the universal vendor option interface.
- Batch 2C-C1 architecture reconciliation and the production-deployed Batch
  2C-C2 immutable generalized order snapshot foundation.
- Batch 2C-C3 production deployment and independent verification for atomic
  variant-aware paid-order finalization.
- Batch 2C-D2 production installation and verification for dormant trusted
  variant order construction.
- Batch 2C-D3-A1 production installation and verification for the sanitized
  public product view and explicit variant projection RPC.
- Batch 2C-D3-A2 production application release for the customer selector,
  storefront availability integration, punctuation-safe search, and bounded
  out-of-range pagination. Commit, READY deployment, and nine owner production
  smoke checks are complete.
- Batch 2C-D3-A3 production application release for exact cart-line identity,
  version-1 Zustand persistence, storage-health protection, and zero-write cart
  visibility. Commit `1fe86986fd9109fca48d3f3ce46e3f9595a3b4cc`, READY
  deployment `dpl_CV1t5UvuqRYDoxPTEqXgcQ8G1XH4`, and non-payment production
  smoke testing are complete.
- Batch 2C-D3-A4 client-side checkout separation is production-deployed at
  commit `f9b2a3c6badc911d3ba56220807f8cbc5a1cd825`; the owner production smoke
  test passed.
- D4-1 trusted Edge construction, D4-2 immutable snapshot order history, and
  D4-3 order-data access hardening are production-complete at release commit
  `9dce8f85bce4ce4d607f4e51b06c74219f5ff13e`. Final evidence is 985/985
  repository tests, 260/260 targeted integration tests, 56/56 focused
  regressions, 22/22 disposable manual QA checks, and 6/6 production browser
  smoke checks.

Next release milestone:

- Customer variant purchasing integration and validation. D5-1 is installed
  with release control FALSE; D5-2A and D5-2B are accepted, and D5-2C is
  complete. Vendor publication and variant checkout remain disabled. Any
  later activation must preserve one publication operation per transaction.

Paused:

- Real paid-order notification delivery.
- Reason: `VERIFIED_SENDING_DOMAIN_REQUIRED`.

Deferred behind sender readiness, in order:

- 3C1D-S
- 3C1E
- 3C2
- 3D
- 3E

Deferred validation:

- Genuine two-session Ops 4 concurrency and lock-contention exercises.

## Current next-safe-work boundaries

- The real product-image production smoke test remains deferred until the
  project owner has an actual product/image to use.
- Seller suspension, deactivation, and reactivation are a separate lifecycle.
- Verification workflow and badge administration remain separate from seller
  activation.
- Activation must continue to avoid incidental changes to verification,
  products, Storage objects, orders, payouts, and application
  review/provisioning state.

## Frozen and parked boundaries

- Seller suspension/deactivation/reactivation and verification administration
  remain separately authorized future work.
- Customer logout global/local semantics is a separate decision. Vendor logout
  uses local scope for the current browser session.
- The unrelated payout-table lint issue remains parked.
- Existing image warnings remain parked.
- Paid-order provider enablement and the ordered Ops 3 continuation remain
  paused at `VERIFIED_SENDING_DOMAIN_REQUIRED`.
- The old n8n compatibility call remains frozen until Ops 3D, after successful
  controlled delivery proof.
- Payment, order, payout, refund, and independent operations hardening require
  separately authorized work derived from a fresh audit.
- Stock reservation remains optional future hardening if paid-but-out-of-stock
  cases become operationally meaningful; Ops 4 does not implement it.
- Vendor stale absolute stock overwrites remain a separate future
  inventory-hardening item.
- The final custom storefront domain remains deferred; the temporary canonical
  Vercel origin remains in use.
- Customer order detail at `/account/orders/[id]` remains deferred.
- Existing product/storefront cleanup remains a separate backlog.
- Generic variants remain unpublished. D2 trusted order construction is
  installed and the production D4-1 handler calls it, while the production gate
  continues to reject variant-bearing checkout requests.
- D3-A2 integrates the installed D3-A1 read contracts into production customer
  storefront queries. D3-A3 cart identity and persistence are released to
  production under the forward-fix-first policy; the original D3-A2 build is
  unsafe for upgraded version-1 carts and must not be used as a rollback target.
  D3-A4 checkout separation and D4 are production-deployed. D5-1 source and
  disposable validation are accepted, and its migration is installed and
  verified in production. Publication release control is FALSE and
  variant-specific purchasing remains OFF; production has no active variant
  products or variants. D5-2A/B are accepted and D5-2C is complete. Customer
  variant purchasing is next; D5-3 and later activation stages remain gated.

## Documentation alignment

The following is the historical D4/D5 alignment recorded on 2026-11-25.
This handoff, `README.md`, and `STOREFRONT_V2.md` reflected the accepted D4
production release and D5-1 production installation at repository HEAD
`79bbfd11bf78584f245e35e0e52fbd9677c10062`. All 36 canonical migrations
are applied. D5-1 is installed and verified, but publication release control
remains FALSE, vendor publication is disabled, and variant checkout and
customer purchasing remain OFF. D5-2A/B are accepted, D5-2C is complete,
customer variant purchasing is next, and D5-3 and later activation stages
remain gated. Real paid-order delivery remains paused before provider
enablement. No
disposable identifiers, emails, invite material, recovery tokens, passwords,
session tokens, cookies, service-role credentials, dispatcher secrets, Resend
keys, or SMTP credentials belong in project documentation.

## VP-B1 local pricing foundation — 2026-12-08

- Local baseline: `main` and `origin/main` both at
  `088ced240d5e9c480c13257b9cc39b4d4e0e3b0a` before this uncommitted batch.
  Both pre-existing stashes remain untouched.
- `supabase/migrations/20261208134322_add_variant_price_overrides.sql` is a
  local, unapplied migration. It adds nullable, unrestricted numeric
  `product_variants.price_override` with a validated positive, cent-exact,
  NGN 9,999,999,999.99 maximum constraint. Existing rows inherit
  `products.price`; there is no default or backfill.
- The new price RPC uses active vendor ownership, the existing parent lock
  namespace and order, and nullable expected-value compare-and-swap. It
  supports valid draft and published combinations in all four variant modes.
  Its `EXECUTE` privilege is revoked from PUBLIC, anon, authenticated, and
  service_role. Existing trusted checkout still charges `products.price`.
  This migration does not activate variant-specific commerce pricing.
- `tests/variant-price-overrides.test.mjs` contains static SQL and pure-model
  checks. No PostgreSQL runtime or concurrency proof was performed in this
  batch. A malformed UUID rejected by SQL argument casting does not enter the
  RPC. Nullable-value compare-and-swap cannot detect an A-to-B-to-A edit
  sequence; no `price_version` is introduced.
- VP-B1.1 corrects only the local migration preflight expectation for
  `products.is_active` to nullable, matching the independently reported
  read-only production column inspection. `vendors.is_active` and
  `product_variants.is_active` remain expected NOT NULL. The RPC still rejects
  a NULL parent publication state using its NULL-safe state comparison.
- `README.md` and `STOREFRONT_V2.md` remain unchanged because this batch has
  no deployed or customer-facing behavior. The 36-migration production state
  above predates this local source addition; production has not received it.

## VP-C1 local trusted effective pricing — 2026-12-08

- `supabase/migrations/20261208155223_add_trusted_variant_effective_pricing.sql`
  is an unapplied local migration ordered after the accepted VP-B1 migration.
  It replaces the trusted checkout constructor in place, retaining its
  signature, security metadata, grants, replay behavior, locks, protected
  insertions, commission arithmetic, and existing financial ceilings.
- For a new ordinary line, the constructor uses `products.price`. For a new
  selected combination, after the existing variant and option checks, it uses
  `coalesce(product_variants.price_override, products.price)`. The validated
  effective price supplies both unit-price and kobo snapshots; existing gross,
  fee, vendor-net, subtotal, and order-total calculations derive from those
  values. An existing attempt returns its stored monetary snapshot.
- `tests/trusted-variant-effective-pricing.test.mjs` contains static source
  comparisons and pure financial models. PostgreSQL execution, concurrency,
  and payment round-trip behavior were not tested in this local batch. The
  VP-B1 price-writing RPC remains dormant, and no production pricing behavior
  changes until separately reviewed migrations are applied.

## VP-C2 local reviewed-price protection — 2026-12-08

- `supabase/migrations/20261208202113_add_trusted_checkout_reviewed_price_protection.sql`
  is local and unapplied. It follows VP-C1, pins that constructor's exact
  source-derived body, and retains its nine-argument service-role-only identity,
  return columns, lock order, trusted effective-price arithmetic, and financial
  snapshots. No price-writing permission or publication gate is activated.
- Pricing-aware items carry a JSON numeric `reviewed_unit_amount_kobo` on every
  line, ordinary or variant. Values must be integral and between 1 and
  999999999999; numeric `100.0` is accepted as 100. Duplicate exact identities
  combine quantity only when reviewed unit amounts agree. A mismatch with the
  locked trusted unit amount raises SQLSTATE `PZ201` with message
  `Reviewed checkout price is stale.` before any order or attempt insertion.
  Reviewed amounts are comparison evidence, never financial authority.
- `checkout_attempts.reviewed_price_contract_version` is a nullable smallint:
  NULL marks historical and new transitional legacy attempts; 1 marks
  pricing-aware attempts. No default or data backfill is added. This marker is
  needed because matching stored monetary values cannot establish what the
  customer reviewed. Replays require the same mode and exact customer,
  fingerprint, identity, quantity, pending state, and expiry. Pricing-aware
  replays additionally compare each reviewed unit amount with the corresponding
  stored `order_items.unit_amount_kobo`, without reading current catalogue
  prices. Inconsistent stored line mappings, gross snapshots, or order totals
  fail closed.
- Transitional legacy new checkout remains possible for ordinary lines and
  inherited-price variants. A selected variant with any non-NULL override,
  including an override equal to its parent price, requires reviewed-price
  mode. The final coordinated release must require reviewed prices for all new
  construction, including ordinary and inherited-price lines.
- VP-C3 must preserve the exact legacy server fingerprint bytes and use a
  domain-separated, price-bound SHA-256 canonical request for pricing-aware
  attempts, still stored as 64 lowercase hex characters. The proposed domain
  is `marketa-checkout-reviewed-v1\n`, followed by canonical customer, contact,
  shipping, sorted exact line identities, quantities, and reviewed kobo
  amounts. The client cart cleanup fingerprint is a separate identity-only
  contract and is unchanged in VP-C2. The current Edge handler calls
  `existingAttemptResponse` before the constructor and can return a saved
  Paystack URL without database replay checks. VP-C3 must enforce contract
  version and per-line stored-price compatibility on **every** URL recovery
  path, map only exact `PZ201` plus its stable message to a price-change
  response, and treat uncertain transport/database failures separately. No
  production release of VP-C2 before that integration and validation.
- `tests/trusted-checkout-reviewed-pricing.test.mjs` covers static SQL/source
  comparisons and pure behavioral models. The focused and existing checkout,
  financial, and variant regression set passed locally (220/220), as did
  `npm run build`. PostgreSQL execution,
  concurrency, hosted migration installation, and Paystack round trips were
  not performed. `README.md` and `STOREFRONT_V2.md` remain historically
  oriented and were not changed because there is no deployed behavior.

## VP-C2.1 local correction — 2026-12-08

- The still-unapplied VP-C2 migration now adds an invoker-rights, empty-search-
  path `BEFORE UPDATE` guard on `checkout_attempts`. It rejects a change to
  `reviewed_price_contract_version` in either direction, while allowing
  unchanged NULL or 1. The nullable column, valid-value CHECK, and lack of
  default or backfill remain. The guard function has no direct application
  execution grant. The existing checkout handler updates payment reference,
  authorization URL, and timestamp without changing the version, so its
  pending-payment persistence remains compatible.
- The constructor validates that every JSON item is an object before applying
  object-only key checks. This gives scalar, null, boolean, and nested-array
  items the controlled invalid-item result, including when a valid sibling is
  present. All accepted pricing, duplicate normalization, financial, locking,
  replay, and temporary legacy rules remain. The focused tests reconstruct
  the earlier VP-C2 constructor body from this one to pin the exact change.
- This is local source evidence only. PostgreSQL execution and migration
  installation were not performed. The focused and directly relevant checkout,
  financial, and variant regressions passed (222/222); `git diff --check` and
  new-file whitespace checks passed. VP-C3 must still protect every existing-
  attempt Paystack URL recovery path and require reviewed prices for all new
  checkout construction before a coordinated production release.

## VP-C3 local Edge checkout integration — 2026-12-09

- The local, undeployed `handle-checkout` Edge source accepts strict per-line
  numeric, safe-integer `reviewed_unit_amount_kobo` values from 1 through
  999999999999. Every line in a pricing-aware request must carry one. Exact
  duplicate identities with the same reviewed amount combine quantities up to
  99; conflicting prices or mixed legacy/reviewed lines reject. Legacy requests
  retain their old normalization and exact SHA-256 fingerprint bytes, but can
  only recover a compatible existing legacy attempt. A new legacy attempt gets
  HTTP 409 `REVIEWED_PRICE_REQUIRED` and never calls the constructor or Paystack.
- Pricing-aware fingerprints are lowercase SHA-256 of the UTF-8 bytes of
  `marketa-checkout-reviewed-v1\n` (an actual newline) followed by the existing
  canonical JSON customer/contact/shipping/identity/quantity fields with sorted
  lines and reviewed unit amounts. The client cart cleanup fingerprint remains
  identity-only and unchanged.
- Every saved authorization recovery uses read-only checks of attempt ID,
  linkage, authenticated customer, normalized contact/shipping, exact
  fingerprint, contract version (NULL legacy or 1 reviewed), pending state,
  expiry, NGN/version-2 financial snapshot, bounded order total, reference and
  HTTPS URL, and one-to-one stored lines. Stored identity, quantity, unit and
  gross amounts must be valid; gross sums must equal the stored order total.
  Reviewed recovery compares each stored unit amount with the corresponding
  incoming reviewed amount. No current catalogue read or replay RPC is used.
  The same verifier covers early lookup, `already_constructed`, and read-only
  reconciliation after uncertain constructor responses.
- The nine-argument trusted constructor remains the sole new-order path. Only
  its validated `constructed_total_amount_kobo` sets Paystack's NGN amount;
  reviewed line arithmetic is an additional consistency assertion. Exact
  SQLSTATE `PZ201` plus `Reviewed checkout price is stale.` maps to HTTP 409
  `PRICE_CHANGED` with a customer-safe message. Other database uncertainty
  stays separate. New and reused success data add `total_amount_kobo` from the
  trusted constructor and stored order respectively. Provider requests remain
  single-shot, and payment-reference/URL persistence does not change the
  immutable attempt contract version.
- The VP-C2 test's obsolete pre-VP-C3 Edge absence/shortcut assertion was
  replaced with reviewed-field, fingerprint-domain, and read-only recovery
  assertions. Historical cutover and financial snapshot fixtures were updated
  only where they assumed identity-only new construction or barred all reviewed
  evidence; their legacy fingerprint, payment authority, and uncertainty checks
  remain. Focused mocked Edge tests cover both modes and recovery entry points.
  The selected checkout, pricing, financial, and variant regression set passed
  (213/213); Deno Edge type check, changed-file ESLint, and `npm run build`
  passed. This is a
  mocked Edge runtime and static/model evidence, not PostgreSQL concurrency or
  actual provider execution. File hashes are in the VP-C3 review report.
- This is local source only. All three accepted pricing migrations remain
  unapplied, and no production, hosted disposable database, or real provider
  execution occurred. Coordinated release needs VP-B1, VP-C1, and VP-C2.1
  installed in order, VP-C3 and VP-E released together, old runtime
  compatibility addressed, and vendor price writing activated only after the
  complete review path is ready. The VP-C2.1 constructor still allows new
  transitional legacy ordinary/inherited orders to any other service-role
  caller; final release must decide whether a separate database enforcement
  migration is required. VP-C3 must not deploy independently while the browser
  sends identity-only checkout items.

## VP-D1 local vendor pricing contracts — 2026-12-09

- Added one unapplied forward migration replacing only the existing
  `get_vendor_product_option_configuration(uuid)` body. Its sole projection
  change is `price_override` on each explicit combination. Source-derived,
  line-ending-normalized predecessor and replacement body MD5 checks, function
  OID/metadata, owner, effective ACL, validated override column, ownership
  dependencies, and dormant writer permissions are guarded. No business row,
  grant, creation, stock, publication, or checkout change is included.
- Basic Size/Colour reads already use owned `product_variants` SELECTs under
  existing SELECT grant and RLS; VP-D2 must add `price_override` to the edit
  page's initial SELECT and the manager's refresh SELECT, then use the new
  strict pricing-aware row parser. The current managers remain untouched.
  Universal Options must retain its structural configuration parser and apply
  the new strict pricing overlay to the RPC response in VP-D3. Missing or
  malformed prices fail closed; explicit SQL NULL means inheritance.
- Shared vendor helpers parse decimal text exactly to integer kobo in the
  1–999999999999 range, then verify numeric RPC round trips. Surrounding
  whitespace and leading zeroes are accepted in UI text; `100`, `100.0`,
  `100.00`, and `0.01` are valid. Separators, exponents, signs, empty custom
  fields, zero, overflow, and fractional kobo are rejected. Inheritance is an
  explicit mode. Effective display price is override when non-NULL, including
  when equal to the parent; only NULL follows subsequent parent-price changes.
  Checkout price authority remains the trusted SQL constructor.
- The unwired browser-side adapter calls the dormant
  `update_vendor_product_variant_price(uuid,numeric,numeric)` RPC with all
  three arguments and last verified stored override as expected value. It
  validates identity, amount and outcome. Conflict returns the unsaved draft
  separately; transport or malformed responses are uncertain and require a
  fresh approved read before a deliberate subsequent save. There is no retry.
  Nullable compare-and-swap retains its A-to-B-to-A limitation.
- The existing `product-form.tsx` accepts positive finite prices but does not
  enforce exact kobo or the upper bound. Its edit payload always resubmits
  `price`, even on unrelated edits, and updates by product/vendor ID without
  an expected-old-price predicate. Before release, vendor integration must
  apply the shared exact parser to base price and omit `price` for unchanged
  price edits. A changed price can use the existing owned-product UPDATE with
  `.eq("price", lastVerifiedPrice)` and inspect returned rows; zero rows need
  a fresh owned read and explicit conflict handling. No parent-price RPC is
  required by the inspected authority path. New combinations still inherit;
  any later override save is a separate request. If creation succeeds and
  pricing fails, show the inherited combination, keep it, and do not retry
  uncertain creation automatically.
- Focused helper/adapter and static full-RPC-comparison tests passed locally
  (7/7); the selected vendor, pricing, checkout and financial regressions
  passed (183/183). An expanded 200-test selection had three failures in the
  unchanged publication-interface harness because its module mocks reject
  imports already present in unchanged vendor components. TypeScript,
  changed-file ESLint, `npm run build`, `git diff --check`, and new-file
  whitespace checks passed. No PostgreSQL runtime execution was available;
  the migration evidence is source/static only.
  The migration and earlier pricing migrations remain unapplied, the checkout
  Edge handler remains undeployed, and price-write EXECUTE remains revoked for
  PUBLIC, anon, authenticated and service_role. VP-D2 and VP-D3 must integrate
  the visible controls and read refreshes, then coordinate with VP-E and the
  accepted checkout chain before any price-writing activation.

## VP-D2 local Basic Size/Colour pricing interface — 2026-12-09

- The edit page and Basic manager refresh now select `price_override` explicitly
  through existing owned `product_variants` reads. Both apply
  `parsePricedBasicVariants`; a missing, malformed, duplicate-identity or
  cross-owner row is unavailable, never converted to inherited pricing.
  Universal Options keeps its existing structural read and manager; VP-D3
  must apply the D1 pricing overlay to its option-configuration RPC response.
- A reusable combination price editor displays the effective persisted price,
  explicit inherited or custom status, and the last verified parent price.
  It keeps the selected mode and unsaved custom text separate from stored
  `price_override`. An override equal to the base price remains custom. The
  same editor appears for draft and published Basic size, colour and
  size-and-colour combinations when the parent and combination states agree.
  Stock, stock version, labels, deletion and publication remain independent.
- An explicit price save calls only the existing nullable-CAS adapter and
  dormant `update_vendor_product_variant_price` RPC. Confirmed responses
  update the exact combination then refresh both parent and combinations
  through owned reads. Conflict never trusts the response price: a fresh read
  establishes the next baseline while retaining the vendor's unsaved choice.
  Uncertain outcomes also reconcile read-only; neither path retries. Failed
  reads leave prior verified values labeled as such and block further price
  saves until reload. A request generation guard and one manager operation
  lock prevent older refreshes and rapid local mutations from replacing newer
  state. Separate parent and variant reads are not an atomic snapshot; a
  concurrent change between them may require another refresh. Nullable CAS
  cannot detect a price changed A-to-B-to-A between reads.
- New Basic combinations still use the unchanged creation RPC and initially
  inherit. Their price can be edited only after creation is confirmed and the
  row is verified by an owned read. A later price failure leaves the created
  combination intact; creation is not replayed. Product prices now use the
  shared exact text parser (NGN 0.01–9,999,999,999.99). Existing edits omit
  unchanged numeric-equivalent prices. Deliberate price changes use the
  last verified old price with product/vendor predicates and inspect the
  returned row. Zero-row and unknown outcomes cause an owned read and retain
  the unsaved price for a deliberate next save. Uploaded image URLs are cached
  per form instance so conflict recovery does not upload the same file again.
  The existing `products.price` `numeric(12,2)` database type alone does not
  prove direct database input precision protection.
- The pre-change publication harness reproduced three failures against
  component and test blobs identical to HEAD: two rejected the existing
  `@/lib/storefront` import and one rejected `@/lib/vendor-categories`.
  Those mocks now match the existing category behavior; VP-D2 pricing imports
  were added to the harness without removing publication assertions. The
  historical Basic UI assertion was updated to require strict parser failure
  as well as transport failure. Focused tests execute the helper, adapter,
  editor, manager and product form against mocked responses. These are local
  source/component tests, not PostgreSQL or rendered browser evidence. The
  VP-D2 focused suite passed 13/13, expanded D1 suite 9/9, publication
  harness 17/17, Basic UI regression 16/16, and the selected vendor,
  publication, pricing, checkout and financial regression set 183/183.
  Changed-file ESLint had no errors and one existing `<img>` warning;
  TypeScript and `npm run build` passed.
- All four accepted pricing migrations remain unapplied; VP-C3 remains
  undeployed; vendor price-write EXECUTE remains revoked. The local interface
  cannot achieve a real price write against that permission state. VP-D2 must
  not deploy alone. VP-D3 can reuse the editor with verified option variant
  identity, parent price, and stored override, but must add its own approved
  read integration and mutation coordination before release.

## VP-D2.1 local pricing reconciliation correction — 2026-12-09

- ProductForm now tracks deliberate base-price editing separately from the
  verified persisted price and form text. Numeric-equivalent or untouched
  prices are omitted from product UPDATEs. After an uncertain unchanged-price
  save, a valid owned read synchronizes the untouched input to the newer
  stored price; later unrelated saves still omit price. A deliberate price
  conflict retains the draft and latest verified stored amount, blocks Save
  until the vendor explicitly reviews it, then uses the reviewed old price
  in the existing product/vendor/price predicate. Price input is disabled
  during save and guarded against pending edits.
- An uncertain product UPDATE followed by a missing, thrown, transport-failed,
  malformed, cross-owner or invalid-price read invalidates the local mutation
  baseline. Both the submit handler and Save control block another write until
  product reload. Form inputs, intended price and successfully uploaded image
  URLs remain intact. Confirmed save followed by navigation failure is labeled
  as saved, with replay blocked; it is not reported as an uncertain mutation.
- The reusable VariantPriceEditor snapshots a typed verified nullable override
  when editing begins. Parent price, latest verified override, editing baseline,
  mode and unsaved text remain separate. A changed override or uncertain RPC
  result blocks the open draft until explicit review of a successful owned
  refresh; review preserves the draft, and a later Save supplies the newly
  acknowledged expected override. The Basic manager validates that value,
  identity, eligibility and verified read readiness before the existing RPC.
  It never replaces the supplied expected value to make CAS pass. A failed
  refresh or removed combination blocks stale callbacks. VP-D3 may reuse this
  editor contract after adding its own owned option read and coordination.
- Three executed diagnostic regressions failed before the correction: stale
  untouched price was submitted as 100 after a fresh read of 150; failed
  reconciliation allowed two product UPDATEs; and an open combination draft
  issued a second RPC after its sibling refresh. All three pass afterward.
  The expanded VP-D2.1 component suite passes 28/28, including read failure
  shapes, conflict review, image caching, NULL baselines and stale callbacks.
  The selected vendor, publication, pricing, checkout and financial suite
  passes 230/230. TypeScript and the production build pass. Changed-file
  ESLint has zero errors and one existing product-form `<img>` optimization
  warning. A complete local repository run before the final two regression
  additions passed 1,137/1,138; its sole failure is an older
  D4-1 frozen-hash assertion expecting a previous checkout Edge handler hash.
  The current handler matches the VP-D2 checkpoint and was not edited here.
- Evidence is local source and mocked component execution plus build; no real
  browser or PostgreSQL price-write run was performed. Migrations remain
  unapplied, the Edge handler undeployed, and vendor price-write authority
  dormant. This batch is local, unstaged and uncommitted pending final review.

## VP-D3 local Universal Options pricing integration — 2026-12-09

- The Universal Options manager now keeps the existing structural RPC parser
  and overlays `price_override` from the exact configuration JSONB row through
  the shared D1 pricing helper. An explicit NULL inherits the verified parent
  price; a validated numeric override remains explicit even when it equals the
  parent price. Duplicate variant UUIDs, malformed price fields, and mismatched
  parent/configuration identity or publication state prevent price editing.
  No price is inferred from an unsaved ProductForm field.
- Initial edit-page rows and later authenticated reads use the existing option
  configuration RPC. Refresh also selects the owned parent product with
  explicit ID, vendor, price, stock, active, mode, and category fields. Both
  read envelopes and the parent price are validated before pricing readiness
  is restored. The parent and configuration reads are separate and cannot
  provide one atomic database snapshot. A generation guard prevents an older
  refresh from replacing a newer verified state. Failed reads keep any last
  verified displayed price labeled as such and block later price saves.
- Each explicit combination uses the existing VariantPriceEditor and D1
  nullable-CAS adapter. Draft and published combinations are eligible when
  the verified parent stock is zero and publication state agrees; a
  zero-stock combination itself remains price-editable. Price, stock, and
  structure operations share an immediate local operation lock. A confirmed
  price result updates only the matching combination, then refreshes parent
  and configuration; an unsuccessful follow-up read does not turn that
  confirmed write into a retry. Conflict or uncertain results reconcile by
  read only and require deliberate review of a retained editor draft before
  another save. A stale callback cannot save a deleted combination or silently
  adopt a newer nullable override. The stable manager key preserves an open
  editor across route refreshes. Basic Size/Colour received only a strict
  refresh-envelope check and a stable manager key plus parent-prop refresh.
- New local executed tests cover one to three axes, approved Fashion,
  Electronics and Home option templates, exact overlay identity, inherited and
  custom effective prices, draft/published and zero-stock eligibility, exact
  nullable RPC parameters, confirmed/no-change/rejected/conflict/uncertain
  outcomes, actual shared-editor draft review after stock refresh, stale and
  deleted callbacks, duplicate operation locking, malformed envelopes after
  Basic stock mutation, parent-price refresh, and out-of-order reads. The
  focused VP-D3 file passes 15/15. Basic pricing, generalized option UI, and
  publication interface tests also pass. TypeScript, changed production-file
  ESLint, and `npm run build` pass. A full local run before the final
  late-refresh test correction passed 1,154/1,155, with only the previously
  documented D4-1 frozen-hash assertion on the checkout Edge handler failing;
  focused VP-D3 tests passed after correcting that test fixture. The final
  selected generalized UI, Basic pricing, Universal pricing, and publication
  interface run passed 85/85; `git diff --check` found no whitespace errors.
- This is local source and mocked component evidence, not rendered browser or
  PostgreSQL runtime evidence. At the prior accepted checkpoint, the four
  pricing migrations were unapplied, VP-C3 was undeployed, and vendor
  price-write EXECUTE was revoked; this batch made no hosted changes.
  No customer, checkout, migration, permission, or payment path changed in
  this batch. VP-E still requires its own independent review and release
  decisions; this batch does not activate variant pricing in production.

## VP-D3.1 local pricing identity and route refresh correction — 2026-12-09

- The Universal Options pricing boundary now requires each explicit
  combination UUID and every selected value UUID to resolve unambiguously
  against the configured axes. It rejects duplicate axis, value, and
  combination identities, unknown or repeated selections, missing axes, and
  multiple values from one axis. UUID case is canonicalized for identity and
  display lookup; stored assignment order is not presumed. Invalid pricing
  identity disables the editor and direct save callback while the existing
  structural manager remains available under its own controls.
- Both Universal Options and Basic Size/Colour treat each changed route payload
  as a new generation, including a parent price that returns to a previously
  verified amount. Incoming combination rows and load failure invalidate old
  pricing readiness. A valid payload starts the existing owned parent and
  combination read; a failed or malformed read leaves price writes blocked.
  Late successful or failed responses from older generations cannot restore
  or invalidate newer verified pricing. The stable manager instance preserves
  an open price draft, with explicit review still required when its stored
  override changes. Local renders do not start repeated reads.
- The operation lock remains immediate across price, stock, and structural
  mutations. Confirmed writes stay confirmed if a competing route read
  supersedes their follow-up read; a newer verified read can restore pricing
  readiness, while failed current verification blocks further price saves.
  Mutations are not replayed automatically. The shared editor, nullable price
  CAS adapter, monetary parser, ProductForm, migrations, and checkout handler
  were not changed in VP-D3.1.
- Executed diagnostics failed before correction for an unknown selected option
  UUID and for route price 100→110→100 with an older pending 110 read in both
  managers. The expanded local component suites pass after correction:
  Universal Options 24/24 and Basic pricing 36/36. These are mocked component
  and local source tests, not browser or PostgreSQL execution. The final
  focused 60/60 run followed the last identity additions. The full repository
  run before those two final identity cases passed 1,170/1,171; its only
  failure is the previously documented D4-1 frozen checkout Edge handler
  hash assertion, assigned to VP-F. The changed generalized UI assertion
  passes 23/23. TypeScript, changed-file ESLint, production build, and
  `git diff --check` pass.
- This correction is local, unstaged, and uncommitted pending independent
  source review. No hosted writes, migration installation, permission
  activation, commit, push, or deployment occurred. The four accepted pricing
  migrations remain unapplied and vendor price-write EXECUTE remains dormant
  at the last verified hosted checkpoint; VP-C3 also remains undeployed there.
  VP-E still depends on final source review and separate deployment and
  activation decisions.

## VP-E1 local public pricing projection and catalogue presentation — 2026-12-09

- Local migration `20261209204708_add_public_variant_pricing_projection.sql`
  replaces the existing public variant JSONB RPC and security-invoker,
  security-barrier storefront view without changing their signature, existing
  columns, owner, or grants. It pins the accepted RPC source hash, view
  structure and security metadata, the nullable override schema, and dormant
  price-write privileges before replacement. It has transactional
  postconditions; it has **not** been applied to any database.
- The RPC keeps the existing active parent/vendor/combination and exact
  assignment/identity eligibility checks. Each persisted combination adds
  `unit_amount_kobo`: `COALESCE(price_override, products.price) * 100` only
  when positive, exact to the kobo, and at most 999999999999 kobo. Invalid
  amounts become JSON null, never zero or rounded. An explicit NULL override
  inherits; an explicit non-NULL override remains custom even when equal to
  base. The view appends nullable BIGINT `catalogue_min_amount_kobo` and
  `catalogue_max_amount_kobo`. Ordinary products use valid base price and
  retain ordinary stock behavior. Variant bounds aggregate only eligible
  combinations with stock > 0. A sold-out combination stays in the detail
  projection but cannot lower the available minimum. No available
  combinations produce both bounds NULL. Any available invalid amount makes
  both bounds NULL while product visibility remains unchanged. `products.price`
  retains its original base-price and cart meaning.
- Public pricing reads use the existing SECURITY DEFINER projection behind
  the SECURITY INVOKER view, with no new direct grants to private option
  identity tables or mutation functions. The existing vendor price-write RPC
  remains without PUBLIC, anon, authenticated, or service_role EXECUTE and
  without direct override INSERT/UPDATE grants at the verified local source
  checkpoint. The protected checkout Edge handler and four accepted pricing
  migrations retain their supplied SHA-256 hashes.
- `src/lib/public-pricing.ts` strictly parses positive safe integer kobo
  numbers or decimal strings, exact NGN input and nullable summary states.
  It rejects missing fields, malformed amounts, reversed bounds, mode/stock
  inconsistency, and malformed combination identity or price. It formats
  fractional kobo with two digits and whole naira without trailing decimals.
  The existing detail selector receives only the old structural JSON shape;
  selection-driven price updates remain VP-E2 work.
- All active product cards use one `cataloguePriceLabel` path through the
  shared public field list: homepage, catalogue, search, category, vendor
  storefront, related products, and same-vendor recommendations. Fixed
  prices display normally, a range displays `From`, all-sold-out variants
  display `Out of stock`, and invalid prices display `Price unavailable`.
  Variant cards still navigate to Select Options; ordinary Add to Cart keeps
  the original `products.price` and cart identity.
- Catalogue price sorts use the verified minimum in SQL before pagination,
  ascending or descending with NULL last and ID as a stable tie-breaker.
  `minPrice`/`maxPrice` URL parameters now filter this same minimum in exact
  kobo before count and page queries. For available combinations priced 100
  and 300, a 200–400 filter intentionally excludes the product because its
  advertised starting price is 100. Zero, fractional and maximum bounds are
  handled explicitly; the inputs allow cent precision. Search escaping,
  vendor/category/availability predicates, count-first out-of-range recovery,
  and URL pagination behavior remain in their shared paths.
- Static inspection finds one projection RPC evaluation and one JSON
  aggregation per eligible variant product in the view, rather than
  per-card client RPCs or duplicate eligibility queries. Price sort/filter
  still requires evaluating eligible products before pagination. VP-F needs
  PostgreSQL EXPLAIN ANALYZE and role-based timing checks with representative
  product counts and up to 100 combinations; no local PostgreSQL or Docker
  executable was available for SQL execution or EXPLAIN. No rendered browser
  or payment run was performed.
- The old application can read the new view's old columns, but its strict
  detail JSON parser rejects the additive combination price field. The new
  application queries columns absent from the old view. Old checkout runtime
  cannot safely honor newly advertised variant overrides. The accepted
  VP-C3 checkout runtime accepts reviewed-price requests for new construction
  and only reuses eligible previously saved legacy authorizations; old browser
  requests cannot create new orders through it. VP-F must coordinate the
  database and application switch after VP-E2/E3/E4 acceptance and the
  reviewed checkout runtime, without activating vendor price writes early.
  The four earlier pricing migrations and this migration remain local and
  unapplied at this checkpoint; VP-C3 remains undeployed. No production or
  hosted database write, staging, commit, push, or deployment occurred.
- The final focused public pricing, catalogue/search/pagination, and customer
  selector run passed 40/40. The public projection, catalogue and new pricing
  selection also passed 41/41. The clean full repository run passed
  1,176/1,177. Its sole failure
  was the previously documented D4-1 frozen assertion expecting an obsolete
  checkout Edge handler SHA-256; the current protected handler matched the
  accepted VP-C3 hash. This source and mocked-component evidence does not
  prove PostgreSQL migration execution, runtime ACL behavior, query plans,
  rendered card appearance, or payment behavior. TypeScript, changed-file
  ESLint, production build, and `git diff --check` passed locally.

## VP-E1.1 local public price eligibility correction — 2026-12-09

- Independent review matched the historical D3-A1 public projection migration
  SHA-256 `b7db92c5fcda119d00dd688415aa76e01d9507b2039811a46569c856751718d2`
  and its function-body MD5 `130c3e4a4f06290fe089bbf889d46dcc` to the
  VP-E1 predecessor pin. The accepted VP-C2 trusted constructor rejects a
  NULL, nonpositive, excessive, or non-exact parent `products.price` before
  resolving a variant override. The original VP-E1 projection checked only
  the resolved amount, so an invalid zero parent with valid overrides could
  advertise `From ₦1,000` despite being ineligible for trusted checkout.
  The executed pre-correction parser regression reproduced that label.
- The existing, still-unapplied VP-E1 migration now requires both a valid
  parent and valid `COALESCE(price_override, base_price)` in each combination's
  `unit_amount_kobo` CASE. Invalid parent money yields JSON null, never zero
  or a fabricated fallback. Eligibility and physical stock are unchanged:
  the combination stays in the JSON, `available_stock` still sums its stock,
  and the view's available-count versus valid-price-count check nulls both
  catalogue bounds if any available combination lacks valid money. Sold-out
  combinations remain projected; their prices do not enter available bounds.
  A source assertion verifies the parent predicate is inside the money CASE,
  outside structural filtering. This is not PostgreSQL execution evidence.
- `parseCataloguePrice` now reuses `parsePublicNaira` to reject an advertised
  available variant range when the parent is zero, negative, missing, NULL,
  nonfinite, fractional to more than one kobo, or over the accepted ceiling.
  Exact one-kobo and maximum parent prices remain valid. The all-sold-out
  state with null bounds still says `Out of stock`. The original fixed, From,
  Out of stock, and Price unavailable labels remain. Custom combination prices
  below, above, or equal to a valid parent are still supported.
- Independent diagnostics also found that the old ordinary card could add a
  zero-price cart item while its catalogue label said `Price unavailable`.
  The executed pre-correction component regression reproduced the enabled
  button; the actual `buildOrdinaryCartItem` returned a zero-price line.
  The ordinary card now requires strict fixed public pricing plus stock in
  both its disabled state and click handler. A direct callback with invalid
  money cannot call `addItem`. Valid ordinary lines keep the existing cart
  identity and `products.price`; existing failure feedback remains, without
  a success popup. Variant cards still use Select Options. The cart model and
  persisted cart version 1 were not changed.
- The cart model currently limits unit money to
  `floor(999999999999 / 99) = 10101010101` kobo, below the accepted public and
  trusted ceiling of `999999999999` kobo. VP-E3 must assess actual line
  quantity and aggregate limits, plus historical zero-price snapshots and
  migration of saved carts, without silently discarding existing carts. This
  mismatch does not justify lowering the public ceiling here.
- Migration preflight and postconditions now check direct anon/authenticated
  read grants, prohibit unexpected public write or grant-option authority,
  recheck private option-table ACLs, preserve dormant price-write permissions,
  and pin the replacement RPC function-body MD5
  `64135824722a893b5fe07f651a56f8a4`. The 15-column view contract,
  SECURITY INVOKER/BARRIER metadata, RPC signature/owner and existing role
  matrix remain source-checked. Exact deployed view-definition parity still
  requires a VP-F read-only `pg_get_viewdef` and metadata preflight; no live
  view hash was invented.
- The expanded public pricing tests pass 8/8, including executed parser and
  mocked component/action regressions, and database-source assertions. The
  affected pricing, projection, catalogue, selector, cart, vendor, and
  checkout selection passes 248/248. TypeScript, changed-file ESLint,
  production build, and whitespace checks passed. The full repository run
  has the known historical D4-1 frozen checkout Edge hash assertion as its
  sole failure; the protected VP-C3 handler remains at its accepted SHA-256.
  No PostgreSQL execution, hosted ACL check, rendered browser flow, or payment
  run occurred. All pricing migrations remain local and unapplied; VP-C3
  remains undeployed, vendor price-write permissions remain dormant, and no
  production or hosted writes, staging, commit, push, or deployment occurred.
  VP-E2 still needs selection-driven display/pricing work after final VP-E1
  source review; VP-F coordinates eventual installation and compatibility.

## VP-E2 local product-detail selection pricing — 2026-12-10

- The variant detail loader now parses the existing public RPC's priced projection
  directly. It makes one projection request for a variant product and none for an
  ordinary product. Product UUID, mode, explicit combination identity, axes,
  stock and required `unit_amount_kobo` are validated by the accepted parser.
  The old cart builder receives a structural projection derived from that same
  validated data, without a second combination source or a parent-price fallback.
- The product row and RPC are separate public reads. Before rendering a variant
  selector as valid, the loader compares physical available stock, availability
  flag, and catalogue min/max against the priced combinations, while retaining
  the VP-E1.1 valid-parent-money requirement. A contradictory or malformed pair
  fails closed with `Price unavailable`, unavailable options and disabled
  purchase until a manual refresh. No bounded retry was added: an additional
  independent read would not establish one atomic snapshot and would violate
  the one-projection-request detail contract. A consistent pair can still age
  after render; checkout must revalidate authoritative price and stock.
- The existing client selector owns option choices, exact variant UUID,
  quantity, displayed main unit price and purchase eligibility. Initial and
  partial prices use the minimum and maximum of compatible in-stock explicit
  combinations; a complete selection uses its exact effective amount. Equal
  bounds show one fixed price, differing bounds show `From`, and no available
  combination shows `Out of stock`. Missing or malformed money shows `Price
  unavailable`; it never substitutes `products.price`. Formatting retains exact
  kobo, including one kobo and fractional naira. Basic and universal options
  use the same selection logic, including sparse and reverse-order choices.
- Route product changes remount the selector. Updated projections retain only
  reachable selections; changed stock or identity invalidates an old purchase
  callback. Ordinary detail keeps its original cart identity and quantity flow,
  but both button state and direct handler reject invalid public money or stock.
  The existing cart model remains unchanged: a variant selection can use it only
  when its exact effective price equals a valid parent price and its unchanged
  builder accepts the line. Custom-priced selections remain visible with their
  actual price and disabled purchase. This also contains the current cart unit
  ceiling of `10101010101` kobo, below the public/trusted
  `999999999999`-kobo ceiling. Existing customer cart and checkout gates remain
  server controlled; no pricing authority was added to cart or checkout.
- Executed pure pricing, loader, mocked actual component and cart-builder
  regressions cover initial/partial/exact states, basic and universal axes,
  equal/inherited/custom and boundary prices, sold-out and invalid data,
  ordinary compatibility, stale callbacks and cart containment. The focused
  suite passed 80/80; the final full suite passed 1,191/1,192. Its sole failure
  is the existing D4-1 frozen assertion for an obsolete checkout Edge handler
  SHA-256; the accepted VP-C3 handler remains protected. TypeScript, changed
  file ESLint and production build passed locally. Mocked component execution
  is not rendered browser evidence; no safe local data-backed browser fixture,
  PostgreSQL execution, hosted ACL check or payment run was performed.
- Accepted migrations, checkout handler, vendor managers, catalogue, card,
  cart model, storage and shared types were checked against their predecessor
  hashes and left byte-identical. All pricing migrations remain local and
  unapplied, and VP-C3 remains undeployed. No hosted write, migration install,
  staging, commit, push or deployment occurred. VP-E3 must reconcile actual
  variant cart money, line and aggregate quantities, saved-cart compatibility
  and the public ceiling; VP-E4 must integrate reviewed checkout prices; VP-F
  coordinates database/application/Edge rollout and dormant vendor price writes.
  This checkpoint is for VP-E2 independent source review, not production release.

## VP-E2.1 local customer selection lifecycle correction — 2026-12-10

- Independent review identified three VP-E2 lifecycle defects: a choice removed
  from the rendered selection could resurrect when a projection returned to an
  earlier state; a captured variant Add callback could survive a cart gate
  change with memoized inputs; and a captured ordinary Add callback could still
  purchase after the current product money became invalid. The local harness
  now caches `useMemo` by hook position and Object.is dependency identity and
  length, preserves state across rerenders, and models keyed remount and
  unmount. With the two components temporarily restored to their exact VP-E2
  hashes, all three corrected diagnostic assertions failed (0/3); after the
  correction, all three passed (3/3). This is mocked React component execution,
  not browser-rendered React evidence.
- The variant selector now persists reconciliation when a verified projection
  changes. Invalidated choices are cleared, so stock or a removed value or
  combination returning later does not reselect itself. Still-reachable partial
  choices survive compatible price updates. A previously complete choice never
  acquires a replacement variant UUID; a partial choice cannot become a
  purchase-ready exact variant merely because axes changed. An invalid or
  unavailable projection conservatively clears the choice; a later valid
  projection requires a new customer selection. Product/mode remounts reset
  state. Quantity resets on identity change and clamps to current stock.
  Guarded state reconciliation settles without repeated writes on stable renders.
- Variant action identity now includes current product and priced projection,
  reconciled selection, exact variant, effective price and quantity, and both
  customer gates. Old callbacks expire across gate A-to-B-to-A changes, option
  and quantity clicks, projection changes, and unmount. Ordinary detail now
  binds Add and quantity actions to current product data, fixed-price and stock
  eligibility, effective quantity, and mounted lifecycle. Its quantity clamps
  to stock and 99 without reviving an old larger value after stock returns.
  The unchanged ordinary builder, cart identity, failure toast, and absence of
  a success popup are preserved.
- VP-E2 initial, partial, exact, sold-out, and malformed-money pricing, the
  accepted public parser and one-RPC detail loader, and the temporary
  equal-parent-price variant cart boundary remain unchanged. The expanded
  mocked pricing suite passed 21/21; the focused pricing, selector, cart,
  loader, and catalogue suite passed 112/112; the affected stock/navigation
  source-contract test passed 4/4. The final full repository suite passed
  1,200/1,201. Its sole failure is the existing D4-1 frozen assertion for an
  obsolete checkout Edge handler SHA-256; the accepted VP-C3 handler still
  matches its protected hash. TypeScript, changed-file ESLint, production
  build, and whitespace checks passed. No rendered browser, PostgreSQL, hosted
  ACL, or payment execution was performed.
- All 11 VP-E2 predecessor file hashes matched before this correction. Final
  checks matched all five accepted pricing migrations, checkout handler, vendor
  managers, public card, catalogue, shared types, unchanged public pricing
  helper, detail loader, selection helper, and cart model. The structural
  parser remains unchanged. The migrations remain local and unapplied; VP-C3
  remains undeployed. No hosted write, migration install, staging, commit,
  push, or deployment occurred. VP-E3 still owns actual variant cart money,
  quantity and aggregate limits, saved-cart compatibility, and the public
  versus cart money ceiling. VP-E4 and VP-F remain required for reviewed
  checkout integration and coordinated release. This is for VP-E2 final
  independent source review, not production release.

## VP-E3 local cart pricing and automatic reconciliation — 2026-12-10

- The owner approved automatic price reconciliation for increases and decreases,
  without an Accept/Reject action, modal, or success toast. The canonical cart
  selling amount is `unit_amount_kobo`, an integer from 1 through
  999999999999. `product.price` remains parent display metadata; it is not
  variant line money. The ordinary builder requires the accepted fixed public
  catalogue price and positive stock. The variant builder consumes the same
  strict priced public projection used by detail display and copies the exact
  combination's amount, UUID, option labels, and stock. The VP-E2 temporary
  equal-parent-price restriction is gone; inherited, below-base, above-base,
  and equal-base combinations can enter the cart when existing server cart
  gates allow them. The VP-E2.1 action and selection lifecycle guards remain.
- Identities remain `ordinary:{productId}` and
  `variant:{productId}:{variantId}`, with lowercase UUIDs and no price in the
  identity. BigInt checks enforce quantity 1–99, actual line totals, and the
  aggregate ceiling of 999999999999 kobo; a unit need not support quantity 99.
  A rejected add or quantity increase makes no partial change or storage write.
  A verified price rise may create a recoverable over-limit cart: the new unit
  amount and quantity stay visible and persisted, checkout remains blocked,
  and deliberate quantity reduction or removal restores eligibility.
- `marketa-cart` now has localStorage version 2. Compatibility matrix:
  version 0 migrates ordinary identities, version 1 migrates ordinary and exact
  variant identities, and version 2 reloads canonical amount snapshots.
  Versions 0 and 1 never infer effective variant prices from parent display
  prices; legacy zero or malformed display prices retain recoverable identity
  and quantity with unknown effective money. Every version-2 reload downgrades
  its saved amount to unverified last-known evidence until a fresh public read.
  A version-1 runtime that follows the existing future-version guard rejects
  version-2 bytes; unsupported future versions stay locked. Malformed envelopes,
  malformed version-2 item sets, and read/write failures retain their original
  bytes and health diagnostics; an explicit later mutation can repair a
  supported corrupt cart. A wholly irrecoverable version-0 or version-1 item
  set is held as corrupt rather than migrated to an empty version-2 record.
  Successful migration writes version 2; failed writes are reported as
  unavailable and cannot make the cart checkout-eligible. Storage still lacks
  atomic cross-tab compare-and-swap; VP-F must plan old tabs, rollback and
  forward-fix behavior before coordinated release.
- Reconciliation reads only `public_storefront_products` (25 parent IDs per
  batch, at most two reads for the 50-line cart limit) and
  `get_public_product_variant_projection(uuid)` (at most one per distinct
  variant parent, at most 50 RPCs). It reuses strict public money, structural
  identity, and row/projection consistency checks. Missing public rows or exact
  variants are unavailable; transport or contradictory reads ask for retry.
  Sold-out and reduced-stock lines remain in the cart with controlled inline
  feedback. No private price table, price-write RPC, or service-role read is
  used. Separate public reads are not atomic and no cart price is reserved.
- Refresh runs after hydration, on cart opening, on explicit refresh, and for
  conflicting same-identity additions. Equivalent in-flight refreshes dedupe;
  there is no polling. Same-ID additions at the same current amount merge.
  Conflicting or unverified existing money requires a bounded fresh public
  read before amount replacement and quantity merge; failure retains the old
  line and rejects the extra quantity with retry feedback. Read generation is
  invalidated by mutation, hydration, newer forced refresh, or component
  disposal. A delayed result cannot revive a removed identity, overwrite a
  newer quantity or price, or restore a prior A-to-B-to-A observation. If the
  cart changes during a read, that result is discarded; a later explicit or
  opening refresh can verify the new state. Browser tabs can still race at the
  localStorage level because there is no atomic storage transaction.
- Verified changes automatically update unit, subtotal, and cart aggregate.
  The sidebar shows an inline prior-price notice that clears on a later
  unchanged refresh. Unknown money shows unavailable; saved but unverified
  money is labeled last-known estimate. Unavailable, sold-out, low-stock,
  retry, and over-limit feedback is inline. Cart visibility remains separately
  transient, and opening/closing alone writes no cart bytes. The persistence
  adapter skips unchanged serialized writes. If a changed-price write fails,
  current money remains visible in memory, original bytes stay protected,
  health becomes unavailable, and checkout is blocked.
- VP-E3 closes the legacy browser checkout at both sidebar and modal
  evaluations for pricing-aware carts. It does not add reviewed checkout
  fields or alter provider fetch, checkout attempts, pending records, payment
  success cleanup, the accepted Edge handler, or financial snapshots. The
  established cleanup fingerprint remains identity-and-quantity only;
  price-only reconciliation cannot rotate attempts or reprice initialized
  payments. Customer variant gates remain server controlled. VP-E4 must
  establish fresh reviewed money, display exact totals, send each
  `reviewed_unit_amount_kobo`, treat normal Pay as acknowledgment, and on
  `PRICE_CHANGED` refresh display and require a new normal Pay action without
  automatic payment retry. VP-F must coordinate migrations, app, Edge handler,
  dormant vendor writes, and old-runtime compatibility. VP-E3 must not deploy
  independently.
- The new executable VP-E3 suite covers canonical bounds, exact custom
  identity, migration/reload, automatic increases/decreases, over-limit
  recovery, conflicting additions, stale responses, storage failure, public
  request grouping, checkout containment, and direct mocked cart-sidebar
  execution for exact unit, subtotal, and inline price notice (28/28).
  Existing cart model, persistence,
  store, boundary, detail, and public pricing tests were updated for version 2
  and exact money. The final sequential repository suite passed 1228/1229;
  its sole
  failure is the historical D4-1 frozen Edge handler hash assertion assigned
  to VP-F. TypeScript, changed-file ESLint, production build, and whitespace
  checks pass. The five accepted pricing migrations, VP-C3 Edge handler,
  vendor pricing managers, catalogue, public pricing and structural parsers,
  detail loader, selection helper, and payment recovery match their protected
  predecessor hashes. No rendered browser fixture or hosted data/write/payment
  run was performed. Five accepted pricing migrations remain local and unapplied;
  VP-C3 remains undeployed. No staging, commit, push, or deployment occurred.
  This local batch awaits independent source review. README and STOREFRONT_V2
  still describe the previously released version-1 cart; those historical
  release sections have not been rewritten for this unreviewed local batch.

## VP-E3.1 local cart persistence and reconciliation safety — 2026-12-10

- This is a narrow local correction to the accepted VP-E3 cart. Five findings
  were reproduced before editing with the installed Zustand middleware: an
  automatic refresh replaced mixed corrupt v2 bytes; mixed v0/v1 migration
  dropped malformed siblings and wrote v2; a same-money add restored older
  stock; an older conflicting read committed after a newer unchanged refresh;
  and reducing a verified low-stock quantity retained the warning. All five
  pre-correction diagnostic assertions failed as expected (0/5); the same
  assertions pass after correction (5/5).
- Deliberate cart-content edits and automatic price observations have separate
  storage authority. Automatic refresh requires healthy storage and rechecks
  the raw envelope after its public read. It cannot repair a corrupt record,
  including corruption found during the read. Opening the cart and manual
  read-only retry also leave corrupt bytes intact. The persistence adapter
  suppresses writes to a protected corrupt record unless a deliberate cart
  edit authorizes the next write. Supported explicit add, quantity edit,
  removal, or clear can still repair a recoverable cart; failed writes remain
  observable and block later mutations. Unsupported future versions retain
  the lifetime lock. Browser localStorage has no atomic cross-tab transaction,
  so a change between the final read and write remains an acknowledged limit.
- Version 2 remains the only active persistence version. Valid v0 ordinary
  and v1 ordinary/exact-variant identities migrate to v2 with unknown money;
  zero or unknown legacy display money retains identity. Lossless duplicate
  consolidation is allowed. Malformed siblings, conflicting exact variant
  snapshots, and quantity clamping or aggregate duplicate overflow are lossy:
  recoverable identities appear in memory, health is corrupt, and original
  bytes remain until a deliberate supported repair. Wholly irrecoverable
  records remain corrupt and byte-protected. Zustand's automatic migration
  write is suppressed for these lossy cases. A valid migration write failure
  leaves original bytes and reports unavailable storage.
- Same-identity adds compare exact ordinary or selected-variant identity,
  effective kobo amount, verified stock, and availability. Matching current
  money and stock can merge without another read, preserving the existing
  verified snapshot. Conflicting evidence takes the bounded public read path.
  Verified stock 1 rejects a second unit; verified stock 10 permits it when
  identity, quantity, and money limits hold. Incoming older metadata cannot
  restore obsolete stock or availability. Automatic increases and decreases
  still replace effective cart money without an acceptance action.
- All asynchronous price-read paths share a local request serial, separate
  from cart-content generation. A later relevant read supersedes an earlier
  one even when unchanged or failed; mutation, hydration, explicit
  cancellation, and component disposal invalidate pending work. Two overlapping
  additions cannot both commit stale quantities, and a rejected addition is
  never replayed automatically. A delayed add that started with healthy
  storage also declines to commit if corruption appears during its read. The
  product card, ordinary action, and variant
  selector pass current-action eligibility to delayed additions, so a pending
  add cannot commit after its component unmounts, selection changes, or its
  purchasing gate becomes ineligible. A deliberate add may finish after mere
  navigation only if its action component remains mounted and eligible; normal
  route disposal cancels it. This serial protects local supersession and does
  not claim globally ordered catalogue time.
- Deliberately reducing a currently priced low-stock line to within its
  verified stock clears only the obsolete low-stock warning. It does not
  perform a fresh public verification or clear unavailable, sold-out, retry,
  or unverified states. The 999999999999-kobo actual line/aggregate ceiling,
  quantity 1–99, recoverable over-limit cart, exact cart identities, canonical
  unit amount, parent metadata separation, inline price notices, temporary
  checkout containment, and identity-only payment cleanup remain intact.
  No migration, hosted data, checkout Edge handler, payment recovery,
  Paystack, webhook, or vendor price-write change was made.
- The seven explicit predecessor checkpoints for store, storage, model,
  reconciliation, sidebar, VP-E3 test, and this handoff matched their supplied
  SHA-256 values before editing. The five accepted pricing migration files,
  VP-C3 checkout Edge handler, public pricing and reconciliation helpers,
  product detail and selection helpers, vendor pricing helpers, and payment
  recovery were inspected and left byte-identical during this batch. The
  request did not provide the remaining thirteen expected VP-E3 fingerprints,
  so those cannot be independently compared to an implementation report here.
  The five pricing migrations remain local and unapplied; no hosted read,
  write, payment, or browser-rendered run was performed.
- VP-E3.1 focused tests use actual installed Zustand persistence and store
  runtime. Component checks in the repository use source or mocked execution;
  they are not rendered-browser evidence. TypeScript, changed-file ESLint,
  production build, and diff whitespace checks pass. Sixteen VP-E3.1 cases
  pass after correction; the four focused cart suites pass 117/117. The final
  full repository suite passed 1244/1245; its sole
  historical failure is the D4-1 frozen checkout Edge handler hash, assigned
  to VP-F. README and STOREFRONT_V2 retain prior released
  version-1 descriptions, an intentional historical-release drift from this
  unreviewed local v2 batch.
- VP-E4 still must establish fresh reviewed money and exact totals at Pay,
  send reviewed unit amounts, and require a new normal Pay action after a
  `PRICE_CHANGED` response without payment retry. VP-F must coordinate the
  five migrations, app, Edge handler, dormant vendor writes, and old runtime
  compatibility. VP-E3.1 is ready for independent final source review only;
  it is not production-ready and must not advance automatically to VP-E4.

## VP-E3 closeout and VP-E4A read-only audit — 2026-12-11

- The owner formally accepted VP-E3 and VP-E3.1 locally. Independent VP-E3
  regression evidence was 121/121, using actual Zustand 5.0.14; React
  component execution was mocked where applicable. The reported full baseline
  was 1244/1245, with only the historical D4-1 frozen checkout Edge hash
  assertion failing. This acceptance does not activate checkout.
- The owner accepted the VP-E4A read-only architecture audit. Its reported
  selected executable baseline was 199/199. The audit reported matching hashes
  for five accepted migrations, the VP-C3 Edge handler, and thirteen supplied
  VP-E3.1 checkpoints, and made no repository changes. It identified
  identity-only attempt reuse, missing original request persistence, ignored
  storage-write failures, missing success amount validation, missing synchronous
  duplicate-Pay protection, incomplete legacy recovery evidence, mutable
  checkout summary/request boundaries, and misleading shipping copy.

## VP-E4B reviewed checkout foundation — 2026-12-11

- This is local, unactivated infrastructure. `src/types/index.ts` now has
  separate reviewed ordinary/variant request items and `ReviewedCheckoutPayload`.
  Wire fields are only `checkout_attempt_id`, `shipping_address`, and `items`;
  each item has `product_id`, optional exact `product_variant_id`, `quantity`,
  and `reviewed_unit_amount_kobo`. Historical legacy request types and the
  Edge handler remain unchanged. There is no client order-total, fee, vendor
  amount, mode, or local fingerprint in the wire request.
- `src/lib/reviewed-checkout.ts` checks every exact cart identity, current
  availability, quantity, current successful read evidence, healthy hydrated
  storage, and the existing variant gate before snapshot preparation. Account
  UUID and normalized Nigerian shipping are separate preparation requirements.
  BigInt checks enforce 1–99 quantity, positive integer unit money, and
  999999999999-kobo line and aggregate ceilings. Invalid siblings, duplicates,
  unverified money, and unavailable stock fail closed. Captured display lines,
  option labels, totals, request evidence, and verification token are frozen
  copies. Rebuilding the snapshot detects changes to cart identity, quantity,
  money, availability, account, shipping, storage, gate, or read serial.
- `src/lib/store.ts` adds a transient reviewed verification token only after a
  successful full current-price and stock read of the same cart. A plain
  `unchanged` refresh is insufficient if observations remain unresolved. Cart
  mutations, hydration, cancellation, superseding reads, and storage failure
  invalidate the token. The established VP-E3.1 generation/serial protections
  and persisted cart version 2 remain in place. No polling or new network path
  was added. The token records local read lifecycle, not globally ordered
  catalogue time or a price reservation.
- The deterministic **local** `reviewed_v1` request identity includes verified
  account UUID, canonical whitespace-normalized shipping, sorted exact
  product/variant UUIDs, quantities, and reviewed amounts. It differs from the
  backend fingerprint, which also binds trusted profile facts. The historical
  `createCartFingerprint` identity-only cleanup bytes remain unchanged by a
  price-only edit. The local identity is recomputed when recovery data is read;
  it is not a cryptographic tamper defense.
- `src/lib/reviewed-recovery.ts` uses the separate
  `marketa-reviewed-checkout-attempt` key. Its version-1 `reviewed_v1` record
  stores account ID, attempt ID, local creation timestamp, local request
  identity, identity-only cleanup fingerprint, original normalized shipping,
  original sorted reviewed items, expected original kobo total, and state.
  States are `prepared`, `submitted`, `initialized` (validated order ID,
  reference, HTTPS authorization URL, reused flag, and trusted total),
  `confirmed` (validated order ID/reference), and `rejected`. Allowed edges are
  prepared→submitted, submitted→initialized/confirmed/rejected, and
  initialized→confirmed. No terminal state is automatically reopened.
- Recovery reads distinguish missing, valid, unsupported future version,
  malformed, and unavailable storage. Runtime validation checks exact record
  shape, canonical UUIDs, timestamp, shipping, item ordering and amounts,
  aggregate total, both identities, and state-specific outcome evidence.
  Unknown or malformed bytes are preserved. A new attempt is blocked by any
  existing reviewed evidence or any legacy attempt/pending evidence; a record
  for another account is not shown or replayed; the account-scoped read returns
  only `account_mismatch` without saved request details. Legacy reads classify absent,
  attempt-only, order/reference, malformed, and storage-failure evidence without
  migration, deletion, or invented original request details.
- New reviewed preparation writes and reads back the exact record before the
  synthetic controller can invoke its injected transport. A failed write/read
  allows zero submission. Conditional state changes compare version, account,
  attempt, request identity, original items, shipping, total, prior state, and
  current raw bytes. A late response cannot replace another stored attempt.
  An initialized response is usable for a future redirect only after its
  validated outcome is saved. Save failure retains submitted uncertainty and
  requires recovery. Explicit retirement is available only for a validated
  `rejected` record; age alone never retires it. Browser localStorage lacks
  crash durability and atomic cross-tab compare-and-swap, so simultaneous tabs
  and older runtimes remain release risks.
- Success validation uses the accepted VP-C3 fields and compares the trusted
  integer `total_amount_kobo` with the **original saved request** total. It
  requires the same attempt ID, valid order UUID/reference, boolean `reused`,
  and a canonical HTTPS URL without credentials or control characters. The
  accepted Edge handler itself only requires HTTPS; there is no established
  provider hostname contract, so no hostname allowlist was invented. Missing,
  malformed, or different trusted amounts and malformed URLs remain uncertain.
  Exact HTTP 409 `PRICE_CHANGED` with the accepted Edge message is a definitive
  non-creation response for the bound submission; it marks that attempt
  rejected without redirect or automatic retry. A later normal Pay action,
  after VP-E4C's fresh display reconciliation, may prepare a new attempt.
  Generic conflicts, expiry, provider validation, 502/503, transport errors,
  and malformed responses remain uncertain. `CHECKOUT_INITIALIZING` is
  recoverable; accepted confirmed-order evidence is stored conditionally.
- The controller has a synchronous same-runtime single-flight guard before
  any asynchronous operation. It is exercised only with synthetic transport;
  the production checkout modal does not import or invoke it. The existing
  `PRICING_CHECKOUT_UNSUPPORTED` sidebar/modal containment remains effective
  for ordinary and variant carts. The sidebar now says delivery address is
  collected at checkout; the trusted amount remains the sum of line gross
  amounts, with no invented shipping charge or free-delivery claim.
- VP-E4B executable helper tests passed 13/13. The selected cart, persistence,
  VP-E3/VP-E3.1, checkout, pricing, and customer variant regression selection
  passed 229/229. TypeScript, changed-file ESLint, production build, and
  `git diff --check` passed. A repository-wide run was attempted but stopped
  after unrelated UI tests took impractically long; no full-suite pass is
  claimed. The historical D4-1 frozen Edge handler assertion remains VP-F
  work. No hosted query, migration install, real payment, staging, commit,
  push, or deployment was performed.
- VP-E4C must connect sidebar entry, fresh verified account/cart checks, one
  coherent rendered summary, normal Pay single-flight and durable pre-submit
  evidence, trusted saved-success redirect, automatic `PRICE_CHANGED` display
  refresh and another normal Pay action, same-attempt recovery, legacy
  fail-closed guidance, initialized-payment resume/status, account-aware
  payment-success cleanup, reload/close behavior, and integrated lifecycle
  regressions. It may remove containment only after those are complete. VP-F
  must coordinate migrations, app and Edge deployment, dormant vendor writes,
  and old-runtime/cross-version payment risks. VP-E4 is not complete or
  production-ready. README and STOREFRONT_V2 still describe the prior released
  version-1 cart; that historical-release drift remains intentional.

## VP-E4B.1 reviewed recovery identity and storage correction — 2026-12-11

- Independent review of the VP-E4B source found all seven supplied VP-E4B
  fingerprints and all supplied protected fingerprints matching. Its original
  foundation suite passed 13/13, but four additional diagnostics passed 0/4.
  The same four assertions were added and run locally against the uncorrected
  source: empty legacy bytes incorrectly allowed preparation; an initialized
  order/reference could change at confirmation; a recovered success could
  replace the known order ID; and a transition could change `created_at`.
  They failed with the reported actual results (`prepared`, `saved`, accepted
  success evidence, `saved`) and pass 4/4 after correction.
- Only `null` means either legacy storage key is absent. Every present key is
  parsed independently, so empty, whitespace, invalid JSON, JSON `null`, or
  malformed bytes block new reviewed preparation even if the other key is
  valid. Original legacy bytes and unknown ownership remain untouched.
  Storage read failure also blocks preparation.
- Every reviewed transition preserves original version, mode, account and
  attempt IDs, creation timestamp, local request identity, identity-only cart
  fingerprint, original shipping and items, and reviewed total. An
  `initialized`→`confirmed` transition must use the exact initialized order ID
  and payment reference. A `submitted`→`confirmed` transition can establish
  the first validated confirmation identity because it has no prior initialized
  identity. Invalid proposed transitions leave the saved raw bytes unchanged.
  The existing compare-before-write/readback behavior remains, without a claim
  of atomic cross-tab coordination.
- Response parsing remains bound to the original attempt, exact original kobo
  total, valid order/reference, and canonical HTTPS authorization URL. State
  authorization now permits first success evidence only for `submitted`, and
  permits `initialized` replay only when order ID, reference, URL, and trusted
  amount match the saved outcome. The replay `reused` flag may change to true.
  Prepared, confirmed, and rejected records cannot be initialized by a success
  response. The original test that exercised response shape using a prepared
  record now uses a submitted fixture; all its money and URL assertions remain.
- The accepted exact `PRICE_CHANGED` classification remains for a correctly
  bound fresh submission. Classification alone does not authorize retirement
  of an ambiguous historical submission: an error returned by a current replay
  cannot prove an earlier submission created no order. The synthetic controller
  only submits newly prepared attempts, and explicit rejected-record retirement
  remains separate. Network/provider failure, malformed success, generic
  conflict, expiry, storage failure, and unresolved initialization remain
  uncertain; there is no automatic retry, expiry retirement, or attempt rotation.
- The expanded VP-E4B foundation suite passes 21/21, including the four
  original diagnostics and new legacy presence, replay, identity, immutable
  field, and original-byte cases. Selected related regressions pass 216/216.
  TypeScript, changed-file ESLint, production build, and diff checks pass.
  No full repository suite pass is claimed. The existing sidebar and modal
  continue to enforce `PRICING_CHECKOUT_UNSUPPORTED`; the foundation uses
  synthetic transport and does not activate payment. No hosted database,
  migration, payment, staging, commit, push, or deployment action occurred.
- VP-E4C still needs reactive invalidation after fresh verification, handling
  for prepared but unsubmitted attempts, exact saved-request recovery,
  definitive rejection versus replay uncertainty, account lifecycle safety,
  provider redirect destination policy, and account-aware payment-success
  cleanup. VP-F retains cross-tab and old-runtime compatibility limits and the
  historical D4-1 frozen Edge hash assertion. This is ready for VP-E4B final
  source review, not production readiness. README and STOREFRONT_V2 still
  describe the prior released version-1 cart; that historical-release drift
  remains intentional.

## VP-E4C customer reviewed checkout and recovery — 2026-12-11

- VP-E4B/VP-E4B.1 are formally accepted. The four independent corrective
  diagnostics and expanded foundation passed 43/43 before this batch. The
  accepted five pricing migrations remain local and unapplied; the VP-C3 Edge
  checkout function remains undeployed. No protected migration, Edge handler,
  vendor pricing, or public pricing source was changed in VP-E4C.
- The sidebar now separates structurally eligible checkout entry from payable
  verification and exposes recovery with an empty or changed cart. The modal
  establishes a fresh complete cart read on opening, observes verification
  revision changes, and renders one reviewed snapshot for line labels, exact
  effective unit amounts, subtotals, aggregate total, and the Pay label.
  Invalid or superseded reads disable Pay. The direct Pay callback rechecks
  the captured snapshot, cart, shipping, gate, storage, lifecycle, and current
  verified session, account, and complete customer profile before transport.
- New browser requests use only the accepted `checkout_attempt_id`,
  `shipping_address`, and `items` wire contract. Each item carries its exact
  `reviewed_unit_amount_kobo`; variant items use `product_variant_id`. The
  synchronous local single-flight gate and VP-E4B controller save and read
  back the prepared and submitted reviewed-v1 record before invoking the
  existing trusted checkout endpoint with the current bearer credential.
  No browser order writes, Paystack initialization, or legacy new-payment
  producer was added.
- A saved prepared record can be submitted by a later normal Pay click only
  when its original reviewed request exactly matches the current verified
  snapshot. A mismatching prepared record has an explicit, account-bound,
  compare-before-remove discard action. A first prepared submission can
  conclusively reject the accepted `PRICE_CHANGED` response; a submitted
  historical replay cannot. A fresh accepted rejection conditionally retires
  only that rejected record, refreshes current prices in the open modal, and
  requires another normal Pay click. Other errors and failed persistence
  preserve uncertainty; there is no automatic retry or attempt rotation.
- Deliberate reviewed recovery replays the exact saved request and original
  amount, even if the current cart changed or is empty. Initialized recovery
  first checks existing order/reference status, then attempts exact-request
  resumption only from a processing outcome. Validated success must match the
  original saved trusted total and, on an initialized replay, the established
  order ID, reference, URL, and total. Redirect requires successful outcome
  persistence, the original current account, and canonical HTTPS at the exact
  `https://checkout.paystack.com` origin. Unknown or malformed destinations
  retain evidence without redirect. Legacy attempt-only, malformed, empty,
  or inaccessible evidence blocks new payment; a legacy known order/reference
  supports read-only status checking, with unknown ownership and cart cleanup
  left for support. No historical request facts are reconstructed.
- Payment return still requires a confirmed payment-status response. Reviewed
  cleanup additionally requires exact stored order/reference, matching
  verified account, healthy hydrated cart storage, and the identity-only cart
  fingerprint. Price-only reconciliation still permits full cleanup. A healthy
  changed cart is retained and the confirmed record conditionally retired;
  failed cart persistence or unsafe storage defers retirement. Historical
  legacy records without owner proof are not automatically cleared.
- Local source/component callback and actual Zustand tests passed: the
  expanded VP-E4B foundation plus VP-E4C suite passed 40/40, and the selected
  cart, payment, pricing, and vendor regression set passed 345/345 before the
  final prepared-attempt rejection test was added. The mocked component
  harness exercises callbacks and rendered element trees, not a real browser.
  No hosted data, real checkout request, payment, or Paystack call was used.
  Current-source TypeScript, changed-file ESLint, and production build passed
  after the final redirect race guard. `git diff --check` and new-file
  whitespace checks passed. No full repository suite or browser-rendered test
  is claimed.
- The temporary `PRICING_CHECKOUT_UNSUPPORTED` containment was removed locally
  after the reviewed path and focused tests were in place. This is source
  review readiness, not production readiness. Browser localStorage cannot
  provide atomic cross-tab locking; a same-runtime guard and compare/readback
  checks do not coordinate separate tabs. The released old runtime does not
  understand the new reviewed key. VP-F must coordinate the app, Edge, and
  unapplied migration rollout and address old-runtime/cross-tab payment risks.
  The historical frozen Edge hash assertion remains VP-F work. README and
  STOREFRONT_V2 still describe the prior released version until that release.

## VP-E4C.1 reviewed checkout lifecycle correction — 2026-12-15

- The predecessor VP-E4B.1 and VP-E4C suites passed 40/40 before correction.
  Five additional executable diagnostics reproduced five safety failures; the
  sixth confirmed the existing “Verify current prices” control was present.
  All five diagnostics pass after correction. This batch is local source work;
  no migration, Edge function, hosted database, live payment, staging, commit,
  push, or deployment was performed.
- Each checkout action is bound to its committed render. A separate operation
  generation protects work across its own UI rerenders and invalidates it on
  close, reopen, unmount, account change, gate change, step change, shipping
  edit, address selection, and superseding cart verification. The module
  payment gate has an owner token. A submitted attempt may save its exact late
  outcome, while stale UI, redirect, error, refresh, and retirement work is
  skipped. Account checks run after every awaited session, user, and profile
  boundary. Recovery replay receives the current-operation guard.
- Saved address reads belong to the verified account, auth generation, and
  open instance. Account changes reset owner-scoped shipping and saved-address
  state. Delayed old-account and default-address reads cannot overwrite a
  newer owner or manual draft. Same-account drafts may survive close/reopen.
- A shared destination helper requires the canonical HTTPS
  `checkout.paystack.com` origin before any submitted attempt is promoted to
  initialized and again before navigation. Unsafe response destinations leave
  the immutable submitted evidence unresolved. Existing readable initialized
  records with other HTTPS destinations remain intact but cannot redirect.
  Submitted and initialized recovery show the original saved kobo amount,
  even with an empty or changed current cart.
- The reviewed-v1 confirmed record now has an additive cleanup disposition:
  `pending → started → completed` for a successful clear, or
  `pending → retained` for a changed cart; failed clear can move
  `started → uncertain`. The exact confirmed account, attempt, order,
  reference, original request, and identity-only fingerprint remain bound to
  every conditional transition. The started marker is written and read back
  before clearing. Completed or retained records can be retired conditionally
  without another clear. Started, uncertain, and older confirmed records with
  no disposition are retained for non-destructive support review; a crash
  after started is not retried automatically. Failed retirement leaves a
  completed or retained record for later retirement only.
- Payment return still requires confirmed public order/reference status and
  account-scoped recovery evidence. It now observes auth changes, rechecks both
  account reads, tracks cart mutation generation across asynchronous work, and
  rereads raw healthy cart storage immediately before the clear. Deliberate
  cart edits and hydration change the generation; price-only reconciliation
  does not. Persistence failure is not reported as a successful clear. Browser
  storage lacks cross-tab atomic compare-and-swap, so simultaneous tabs remain
  outside this local guarantee.
- The supplied callback harness now supports persistent hooks, state updates,
  effect dependencies and cleanup, unmount, controlled promises, auth events,
  and parent-controlled open changes. It remains synthetic component execution,
  not a browser-rendered payment test. The explicit price verification action
  was exercised for successful, failed, and stale reads; no redundant control
  or automatic payment retry was added. The prior frozen D4-1 Edge-hash test
  still expects the pre-VP-C3 handler and must be updated in its later rollout
  scope; the protected current handler was not changed here. README and
  STOREFRONT_V2 still describe the prior released version.
- The final affected VP-E4B.1 and VP-E4C.1 executable suites passed 65/65,
  including the five corrected diagnostics and the existing verification
  control diagnostic. Selected cart, checkout, payment, pricing, and vendor
  regressions passed 299/299. TypeScript, changed-file ESLint, and production
  build passed. A full 62-file repository invocation was stopped after a long
  run and is not claimed as passing; it exposed the already known historical
  D4-1 frozen Edge-hash expectation, which conflicts with the protected
  accepted VP-C3 checkout handler. Two source-text assertions for the older
  callback signature were updated and their 22-test boundary group reran
  cleanly. No browser-rendered or cross-tab test was performed.

## VP-E4C.2 operation completion and payment cleanup safety — 2026-12-15

- Independent VP-E4C.1 review matched all eleven revised and seven unchanged
  fingerprints, passed its 65/65 accepted tests, and verified all five prior
  lifecycle defects resolved. Of four additional independent diagnostics, one
  stale-price case passed and three failed before this correction. Local tests
  reproduced the three failures: Pay and submitted-recovery busy state remained
  set after a gate A-B-A cycle, and delayed confirmed status cleared an
  identity-equivalent replacement cart. All three pass after correction.
- Pay, reviewed recovery, and historical status checks now own explicit busy
  tokens. A finished operation releases only its own busy state, independent of
  whether its original callback can still navigate or change feedback. Close,
  account switch, and unmount revoke ownership. A safely saved outcome can be
  redisplayed for its verified account after an obsolete operation finishes.
  Existing account, render, cart, shipping, step, and payment-gate checks still
  prevent stale redirects, error writes, refreshes, and financial actions.
  Same-runtime single-flight remains enforced. Stale-price rejection still
  retires only its exact rejected record and requires a fresh manual Pay click;
  a rerender during its awaited price refresh no longer strands loading.
- The payment return page records cart mutation generation and account
  generation before the first asynchronous status request for each exact
  order/reference in that page lifetime. Polls, manual Check Again, and effect
  reruns reuse the first authorization; callback A-B-A does not recapture it.
  The confirmed view remains separate from cart cleanup. After both account
  checks, healthy storage and exact recovery evidence are revalidated. A
  deliberately changed cart, even one rebuilt with identical identities and
  quantities, follows the persisted retained-cart disposition and is not
  cleared. Unchanged and price-only reconciled carts can still clear after the
  durable started marker is written and read back. Completed, retained,
  started, uncertain, failed marker, and failed retirement rules remain as in
  VP-E4C.1; no second destructive clear is authorized.
- The return page no longer calls redundant `rehydrate()` after confirmation.
  Initial hydration still increments cart mutation generation in the store, so
  hydration during pending verification conservatively retains the cart. No
  cart persistence or recovery record version changed. The synthetic
  component/effect suite covers gate, cart, verification, shipping, step,
  close/reopen, account, unmount, historical busy ownership, delayed status,
  polls, account checks, hydration, repeated renders, manual recheck, callback
  changes, marker failure, retirement failure, and stale-price refresh.
- Final VP-E4B.1 and VP-E4C.2 focused tests passed 79/79; selected cart,
  checkout, payment, financial, and pricing regressions passed 451/451.
  TypeScript, changed-file ESLint, production build, and `git diff --check`
  passed. The known historical D4-1 frozen checkout Edge hash expectation was
  not changed or rerun as a release gate. All five accepted pricing migrations,
  three protected Edge functions, and the financial finalizer retained their
  accepted SHA-256 fingerprints. This batch used no hosted request or real
  payment. Browser-rendered and cross-tab interleavings remain untested;
  browser storage does not provide atomic cross-tab compare-and-swap. README
  and STOREFRONT_V2 continue to describe the prior released version pending
  coordinated VP-F rollout. This local batch is ready for VP-E4C final
  acceptance review, not production rollout.

## VP-F2A historical D4 regression reconciliation — 2026-12-16

- VP-F1 read-only audit is accepted: 20/20 application/dependency and 9/9
  protected backend fingerprints matched, with no repository edits. Its F1-03
  finding is addressed here only. F1-01 cross-tab coordination, F1-02 reload
  continuity, F1-04 mandatory reviewed-price construction, and F1-05 dormant
  vendor editor remain VP-F2B through VP-F2E work. No production-readiness
  claim follows from this local test correction.
- Baseline on `main` at `088ced240d5e9c480c13257b9cc39b4d4e0e3b0a`:
  36 modified, 27 untracked, zero staged files, and two untouched stashes.
  The original `tests/order-history-snapshots.test.mjs` ran 23/24; Test 24
  stopped at the first stale handler comparison, so this was one failed test,
  not six failed cases. The original freeze came from D4 commit
  `9dce8f85bce4ce4d607f4e51b06c74219f5ff13e`, which introduced the
  history suite, trusted checkout, and immutable order-data presentation.
  Binary-safe reads of that exact Git commit reproduce all six recorded hashes:

  | D4 checkpoint path | Historical SHA-256 | VP-F2A predecessor working-tree SHA-256 | Later provenance |
  | --- | --- | --- | --- |
  | `supabase/functions/handle-checkout/index.ts` | `a2416556eae4cab9b4ac98e74ffe2e057db412122f4582b9004e8b826667b12d` | `89df81715c8514a8e409a8544b4641dac96151b9e37a7fdc2abb8bb5e4cef9d2` | Accepted local VP-C3 reviewed-price handler; current release fingerprint. |
  | `tests/checkout-financial-snapshot.test.mjs` | `ad7c7fc99717bad95a41604e0c9261a0a934cb16628af39c16e5cb7a098d9534` | `8c465a57aa5782340a995bd2d5bf35c17c28785b3e74d86c0071debe0d30e58f` | Local reviewed-price field and trusted amount assertions. |
  | `tests/trusted-variant-order-construction.test.mjs` | `e729300b6f811ba8a7ff27115a6a8371d2333eb849f7073181d38189ee3110dd` | `7de206bdd60ebd167ef1f68e4c5298b1579adba7d7b5de3919c9a52173012edb` | Committed D5-3C updates; identical to current HEAD blob. |
  | `tests/trusted-checkout-cutover.test.mjs` | `edcff67ce135b123d5b92fc5fdf2bcc5fc86211bdce20134d3f6d0e0d57dc8ee` | `d9538550c1e2a5ad1dee47a888a198d61550a7f47c0bf2e1b962db36490adeb9` | Committed D5-3C plus local reviewed-price and replay harness updates. |
  | `tests/product-variants-backend.test.mjs` | `50388cb1048c61171d90eba8c47f627853d7c5b6b7019382196d130d4b524a56` | `070ecdf2b1a020156947784545c1f7cb8d5243805b77a26caf1fb8768f3a4f9a` | Committed D5-3C updates; identical to current HEAD blob. |
  | `tests/product-variants-foundation.test.mjs` | `74ff7b084d81b135435762f0ee38c0168de8987395ca4a2f7336042fd9ce16c9` | `f83362efde06c084d0bd28689a5ec91cc19103b9477efd0e5f891a0a72bd17e4` | Committed D5-3C updates; identical to current HEAD blob. |

- Test 24 now hashes binary Git blobs at the fixed D4 commit, so historical
  evidence remains pinned without requiring current working-tree bytes to stay
  frozen. Test 25 separately pins the accepted current checkout handler hash.
  Tests 1–23 still exercise order-history presentation and access contracts;
  the existing checkout, constructor, pricing, backend, and foundation suites
  exercise current behavior. A one-byte in-memory mutation of a D4 blob and
  of the current handler independently caused the respective exact assertion
  to fail; this diagnostic did not edit repository files. Its limit is that it
  tests hash sensitivity, not a live database or browser flow.
- Preserved contract inventory (original D4 freeze followed by current
  executable evidence): trusted construction and no direct browser order
  creation are checked in `tests/checkout-financial-snapshot.test.mjs` and
  `tests/trusted-checkout-cutover.test.mjs`; authenticated customer identity
  and the service-role-only constructor boundary are checked in those suites,
  `tests/trusted-variant-order-construction.test.mjs`, and
  `tests/order-data-access.test.mjs`. Server-authoritative effective price,
  reviewed-price comparison, and legacy/reviewed replay are checked in
  `tests/trusted-variant-effective-pricing.test.mjs`,
  `tests/trusted-checkout-reviewed-pricing.test.mjs`, and
  `tests/checkout-reviewed-pricing-integration.test.mjs`. Immutable item
  money snapshots, integer-kobo arithmetic, and gross/fee/net conservation
  are checked in the construction, financial snapshot, reviewed pricing,
  and order-history suites. Exact attempt idempotency and variant identity
  are checked in the cutover and construction suites. Stock authority and
  versioning, and publication authority are checked in
  `tests/product-variants-backend.test.mjs`,
  `tests/product-variants-foundation.test.mjs`, and the construction suite.
  Customer order-history authorization and historical financial evidence
  remain checked by order-history Tests 1–23 and the order-data access suite.
  No missing D4 regression assertion was identified in this local scope.
- Corrected order-history suite: 25/25, zero skipped. The affected historical
  scope and order-data suites plus the eight requested boundary/pricing files
  and two accepted focused files passed 251/251, zero skipped, with bounded
  per-file execution. The two focused files account for 79/79 of those tests.
  No full repository suite, hosted checkout, or actual payment was run.
- VP-F2A independent review resolved the supplied hash mix-up: the accepted
  `tests/checkout-reviewed-pricing-integration.test.mjs` SHA-256 is
  `51566bf7017b4d9dfb9fb5c381b5267ec59b8025597e3ef67aa79c25b1cd114f`.
  The `8184d65570127e7615e1d21bbca636fb11c3c6e083e20def515bcf614a411a17`
  fingerprint belongs to `tests/vp-e4c-reviewed-checkout.test.mjs`.
  Three uploaded file fingerprints matched and the 10 reviewed integration
  cases passed independently. There is no unexplained predecessor drift.
  README and STOREFRONT_V2 intentionally remain prior-release documentation.

## VP-F2B local cross-tab reviewed checkout coordination — 2026-12-16

- VP-F2A was independently accepted: three uploaded fingerprints matched,
  its reviewed integration file passed 10/10, and its corrected historical
  scope was inspected. The earlier reported integration-test fingerprint
  mismatch was a filename mix-up, corrected immediately above. VP-F2B changes
  only F1-01 cross-tab coordination. It does not establish production readiness.
- Baseline synthetic diagnostic used two separately evaluated recovery modules
  and separate local payment gates sharing one storage map. A deliberately
  interleaved stale missing read let both tabs submit distinct attempt IDs.
  The later write replaced the other tab's submitted evidence. In a second
  diagnostic, a late valid response for the replaced attempt returned
  `recovery_required` because its original record was gone. These are
  reproduced controller/storage interleavings, not a browser test or provider
  call. They establish why read/write/readback alone is not cross-tab locking.
- The production coordination name is
  `marketa-reviewed-checkout-attempt:mutation-v1`. It is one non-account-specific
  exclusive Web Lock for the shared `marketa-reviewed-checkout-attempt`
  localStorage key. `ifAvailable: true` never queues a payment action. The modal
  retains its separate module-level same-runtime gate and operation-owned busy
  tokens. The shared lock is acquired at each production mutation caller, not
  inside the low-level recovery/flow functions, so no nested non-reentrant
  acquisition occurs. Browser release follows settlement of the full async
  callback even if the modal closes; the lock is not held for a Paystack session.
- Mutation inventory and callers: the modal's Pay callback owns fresh
  preparation, prepared-to-submitted transition, request transport, response
  validation, initialized/confirmed/rejected persistence, and exact rejected
  retirement. Its recovery callback owns deliberate submitted or initialized
  replay and resulting persistence. Its prepared-discard callback owns prepared
  retirement; it now also acquires the same-runtime gate. The payment-success
  page owns initialized-to-confirmed transition, pending/started/completed/
  retained/uncertain cleanup dispositions, cart clear, and exact confirmed
  retirement. Every one of these production mutation paths now runs inside
  the shared lock. Legacy status checks and confirmed/initialized read-only
  status viewing do not mutate reviewed evidence.
- Under the lock, the modal repeats current lifecycle, account, profile,
  snapshot, storage, legacy recovery, and reviewed-record checks before
  preparing or replaying. It compares the exact saved record before acting;
  stale callbacks cannot gain authority merely because acquisition finishes.
  The lock spans submitted readback, exact request transport, validated outcome
  persistence, conditional rejection retirement, and redirect eligibility.
  A submitted transport error retains the original request and attempt ID for
  deliberate replay. A second tab receives inline contention guidance,
  re-reads recovery, and does not queue or automatically dispatch on release.
  Unsupported or rejected Web Locks fail closed for reviewed mutations and
  preserve stored bytes. Confirmed payment status remains visible; safe
  read-only status and support guidance remain available.
- Payment-success cleanup acquires the same lock before fresh account and
  recovery reads. Existing account/cart generations, raw persisted-cart check,
  exact record comparison, and durable `started` readback still precede the
  one authorized destructive clear. A contended or unavailable lock leaves
  confirmed evidence intact and shows guidance for a later deliberate status
  check or support. The `pending`, `started`, `completed`, `retained`, and
  `uncertain` dispositions and no-second-clear rules remain unchanged.
  Cross-tab storage events invalidate rendered modal actions and re-read the
  account-safe recovery projection; events never confer payment authority or
  dispatch a request. Another account's original amount and shipping are not
  rendered from shared storage.
- Web Locks coordinate only cooperating same-origin runtimes in the applicable
  browser storage context. They do not coordinate different devices, browser
  profiles, origins, or older storefront code that never takes this lock.
  Another tab's historical sessionStorage evidence can remain invisible.
  Server-side rejection of new legacy checkout requests is still needed during
  coordinated rollout. Browser-local coordination does not prove that no
  earlier payment exists. Preserve these operational limits for VP-F5.
  Cart persistence version 2, reviewed recovery version 1, original request,
  identity-only fingerprint, and wire contracts remain unchanged. F1-02 cart
  continuity, F1-04 mandatory database enforcement, F1-05 dormant vendor
  editor, and consolidated VP-F2E validation remain separate work.
- The two baseline failure diagnostics passed by reproducing the unsafe
  pre-lock behavior. Nine corrective two-runtime coordination cases then
  passed: competing new Pay, prepared submission, new Pay versus recovery,
  two recoveries, different accounts, unsupported/rejected locks, read/write
  and transport failures, invalid responses, prepared discard, and confirmed
  cleanup. The expanded focused VP-E4B/VP-E4C files passed 21/21 and 65/65;
  all original 79 cases remain, with seven new rendered lifecycle/coordination
  cases. Bounded per-file cart boundary, pricing integration, cart persistence,
  cart model, store integration, VP-E3 cart, and corrected order-history files
  passed 174/174. The resulting selected execution passed 271/271 with zero
  failures or skips. `npx tsc --noEmit`, changed-file ESLint (zero warnings),
  `npm run build`, and new-file whitespace checks passed. A real two-tab
  browser run and consolidated full-repository execution remain VP-F4 and
  VP-F2E work respectively. No hosted access or actual payment was used.

## VP-F2C local persistent cart continuity and confirmed cleanup — 2026-12-16

- VP-F2B was independently accepted: 9/9 uploaded fingerprints, 10/10 unchanged
  dependencies, and 97/97 focused VP-E4B/VP-E4C/VP-F2B cases. All 16 supplied
  VP-F2C predecessor source fingerprints matched at the initial checkpoint.
  The branch and HEAD remained `main` and
  `088ced240d5e9c480c13257b9cc39b4d4e0e3b0a`. This batch addresses F1-02
  only. It does not establish production readiness or implement VP-F2D.
- Three executable baseline diagnostics used the accepted cart store,
  persistence adapter, recovery record and cleanup helper. A cart cleared and
  rebuilt with identical identities and quantities before payment return was
  destructively cleared. A fresh reconstructed runtime did the same. A
  confirmed pending-cleanup record also cleared an identical replacement.
  Each baseline diagnostic passed by reproducing the unsafe pre-F2C result.
  They were synthetic runtime reconstructions, not real browser tests.
- `marketa-cart` now uses persistence version 3. Its serialized state contains
  `items` and a browser-generated lowercase UUID `cart_continuity_id`, or null
  until a healthy earlier cart is deliberately upgraded. The token is opaque,
  independent of the financial request identity and identity-only cart
  fingerprint. A successful deliberate item/quantity edit, explicit repair,
  or nonempty clear creates a new token in the same persisted envelope. A
  quantity no-op and healthy empty clear do not rotate it. An explicit clear of
  corrupt cart storage repairs it with a new token. Price, availability, stock,
  display-only reconciliation, and a rejected conflicting addition that only
  updates metadata retain it. Ordinary hydration retains a
  version-3 token. Earlier v0/v1/v2 items hydrate without a token; automatic
  migration writes are suppressed, including lossless migration, until an
  authorized cart write. Checkout explicitly establishes a new token under
  the cart lock for a healthy earlier cart, then performs fresh price
  verification. This can authorize future attempts, never an earlier attempt.
  Corrupt, unavailable and future-version bytes remain protected. Version-2
  storefront code refuses a version-3 envelope instead of silently stripping
  the continuity field. A previously loaded older runtime remains a rollout
  limitation until it observes that newer envelope.
- Cooperating browser cart writers use the non-queuing exclusive Web Lock
  `marketa-cart:write-v1`. Deliberate actions validate their starting
  generation, persisted token and identity/quantity content after acquisition;
  stale actions fail without restoring an old cart. Automatic price refresh
  checks the persisted baseline under that same lock before writing. A cart
  storage event cancels stale verification and rehydrates the local view.
  Browser acquisition contention or failure blocks the write; there is no
  localStorage mutex or queued mutation. Cart writes are short. The lock is
  never held through payment transport. Node-only isolated store fixtures
  execute synchronously; new browser-runtime tests exercise the actual
  Web Locks path with independent modules and shared storage.
- The rendered checkout snapshot carries the current token separately from
  its unchanged request identity and wire payload. Under the VP-F2B reviewed
  recovery lock, Pay briefly takes the cart lock, rechecks lifecycle,
  account, verification, persisted token and identity fingerprint, then
  persists the prepared reviewed record with immutable continuity evidence.
  It releases the cart lock before submitted transition and transport while
  retaining the reviewed recovery lock. Existing prepared submissions must
  match the snapshot token. Recovery version stays 1: the optional field is
  strictly validated and cannot be changed by a transition. Earlier records
  remain readable and can replay their original submitted request without
  acquiring a new token; missing or malformed evidence never authorizes cart
  clearing. No trusted checkout request or response field changed.
- On payment return, account and exact order/reference verification still
  precede cleanup. Lock order is reviewed recovery, then cart write; cart
  actions never acquire the reviewed recovery lock. The cart lock covers the
  fresh persisted token/content read, pending-to-started readback, actual
  clear, persistence verification, completed disposition and conditional
  exact-record retirement. A clear requires matching original and current
  continuity IDs plus the existing identity-only fingerprint, healthy
  persistence, a matching in-memory view and current page/account lifecycle.
  When hydration finishes after status verification, the page captures its
  one page-lifetime cart generation then; original continuity remains the
  purchase proof. Changed, missing, or unproven continuity retains the cart
  with a durable `retained` disposition when evidence is healthy. Storage
  uncertainty defers instead. Existing `started`/`uncertain` never repeat a
  clear, and `completed`/`retained` only retry exact retirement. A failed cart
  clear records `uncertain` where possible. No record is retired before a
  durable terminal disposition. Confirmed payment display remains visible
  when cart coordination is contended or unavailable, and its inline guidance
  now offers a deliberate Check Again status action with no checkout replay.
- Corrective versions of the three original diagnostics pass 3/3: identical
  replacements are retained before page open, after reconstructed restart,
  and from pending confirmed evidence. The expanded VP-F2C executable file
  passes 19/19, including token rotation, reload, old-record replay, version-2
  upgrade, price-only continuity, independent tab runtimes, stale writes,
  competing cleanup, unsupported/rejected locks and persistence failures.
  VP-E4B/VP-E4C/VP-F2B pass 21/21, 66/66 and 11/11; all original 97 focused
  cases remain. The one changed E4C expectation allows healthy hydration to
  clear only when the persisted original token is proven; account A-B-A still
  blocks. Cart boundary, reviewed pricing integration, cart persistence,
  cart model, cart store integration, VP-E3 cart and corrected order history
  pass 174/174. Customer variant selector, stock navigation and product-detail
  pricing regressions pass another 42/42. Selected bounded per-file execution
  passes 333/333 with no
  skips or failures. `npx tsc --noEmit`, changed-file ESLint, `npm run build`,
  `git diff --check`, and new-file whitespace checks passed. No hosted access,
  provider call or actual payment was made.
- Web Locks and token rotation protect cooperating same-origin runtimes in the
  applicable browser storage context. They do not coordinate other devices,
  profiles, origins or non-cooperating older code. A historic sessionStorage
  attempt in another tab may remain invisible. A version-2 runtime can still
  have an in-flight operation when version 3 is first written; rollout must
  retain server-side legacy checkout rejection and verify old-runtime behavior.
  Real two-tab browser execution remains VP-F4, consolidated full-repository
  execution remains VP-F2E, and mandatory database enforcement remains VP-F2D.
  README and STOREFRONT_V2 remain prior-release documents and describe older
  cart behavior; this handoff is the current local VP-F2C record.

## VP-F2C.1 stale corrupt-cart repair authorization — 2026-12-17

- Independent VP-F2C review matched all 22/22 supplied hashes and passed the
  original 208/208 focused cases. Its three original F1-02 continuity
  diagnostics passed. The additional independent diagnostic found that two
  tabs hydrating the same corrupt `marketa-cart` bytes could diverge: after
  Tab A deliberately repaired and saved a healthy cart, Tab B's cached
  `corrupt` health bypassed `baselineCurrent`, and its stale clear replaced
  Tab A's cart. The supplied diagnostic failed before this correction with
  `stale repair returned applied`, one expected persisted item versus zero
  actual persisted items. No hosted or real-browser execution was used.
- The adapter now retains the exact raw corrupt bytes observed during a cart
  read, including malformed JSON, invalid supported envelopes, and lossy
  migrations. The store anchors that repair evidence to its last completed
  hydration. Every deliberate repair path passes this evidence through the
  same `marketa-cart:write-v1` lock. While holding the lock it reads actual
  persisted bytes and blocks if they differ; a changed record triggers
  rehydration, and the customer must make a new action against that refreshed
  cart. A read failure blocks mutation. The adapter also binds its one-use
  deliberate write authorization to those bytes at write preflight, so a
  second change cannot be reported as a successful repair. The original
  unchanged corrupt bytes still permit deliberate repair and a new UUID.
  Healthy baseline comparison, future-version lockout, unresolved persistence
  failures, automatic-refresh restrictions, and the reviewed recovery lock
  order remain in place. Cart persistence stays at version 3; request identity,
  recovery schema and confirmed payment cleanup are unchanged.
- The supplied stale-clear diagnostic now passes. Expanded VP-F2C tests pass
  29/29 with zero failures or skips. Added cases cover stale clear and add,
  remove, quantity update and conflicting addition, changed corrupt bytes,
  unchanged evidence, read/write failure, future version, lock contention,
  automatic price refresh, and fresh action after rehydration. All original
  208 focused cases remain, so focused execution passes 218/218. Bounded
  cart checkout boundary, reviewed pricing integration, order history, cart
  model, customer selector, stock navigation and product detail regressions
  pass 125/125, for 343/343 selected cases. TypeScript, changed-file ESLint,
  production build and whitespace checks passed.
- This is a local corrective batch only. Web Locks coordinate cooperating
  same-origin tabs; they do not protect other devices, profiles, origins or
  older code that ignores the lock. Real browser work remains VP-F4, old
  runtime rollout behavior remains VP-F5, and consolidated repository
  regression remains VP-F2E. README and STOREFRONT_V2 remain prior-release
  documents with known older cart descriptions; this handoff records the
  current local correction.

## VP-F2D local mandatory reviewed-price guard and vendor activation safeguards — 2026-12-17

- Independent VP-F2C and VP-F2C.1 acceptance is recorded above: all 218/218
  focused customer cases passed independent review; the stale corrupt-cart
  correction passed its supplied diagnostic and 29/29 expanded continuity
  cases. Cart persistence remains version 3 and reviewed recovery remains
  version 1. No accepted customer runtime source was changed in VP-F2D.
- CLI-generated sixth local migration:
  `supabase/migrations/20261217111636_require_reviewed_prices_for_new_checkout.sql`.
  SHA-256: `076f8d130379fed6b3c46306e870c0ec645d0d8663c358797555134e18215adb`.
  The accepted predecessor constructor body MD5 is
  `292af55f49e0d4b4b17ca5a18fb0c32d`; its replacement body MD5 is
  `37dcb4b00cd78f62db1727326135d25f`. The exact body difference is one
  guard after the existing attempt replay return and orphan-order
  reconciliation, before vendor locks or any order/attempt write. New legacy
  ordinary, inherited-variant, override-variant, and equal-to-parent override
  construction raises SQLSTATE `22023` with message
  `Reviewed checkout prices are required for new construction.` This is an
  invalid-parameter rejection, distinct from stale reviewed prices (`PZ201`,
  `Reviewed checkout price is stale.`); the Edge handler's exact stale-price
  classification remains unchanged. Mixed reviewed/legacy input retains its
  earlier rejection. Valid reviewed construction and trusted effective price,
  stock, fee, and snapshot arithmetic retain the accepted body.
- Exact matching historical legacy and reviewed attempts still reconcile and
  return their stored financial totals before the new guard. Legacy contract
  version NULL and original request fingerprints are not rewritten. The
  migration performs no data update and never reprices pending or paid orders.
  `CREATE OR REPLACE FUNCTION` preserves the existing constructor OID, owner,
  volatile PL/pgSQL `SECURITY DEFINER` contract, empty explicit search path,
  return table, and service-role-only execution ACL. Transaction preflight
  checks the predecessor body MD5, signature, attributes, owner, privileges,
  reviewed version column/trigger, pricing and financial constraints, and
  dormant writer authority. Postflight checks the replacement body MD5,
  unchanged OID/ACL/attributes, replay/guard/lock markers, writer dormancy,
  and hashes of protected guard, finalizer, writer, trigger, and constraint
  definitions. Lock timeout is 10 seconds; statement timeout is 120 seconds.
- The vendor edit server page resolves
  `VENDOR_VARIANT_PRICE_WRITES_ENABLED === "true"` and passes the result to
  Basic and Universal managers. Absent, malformed, or any other value leaves
  custom combination price writing disabled. The shared editor continues to
  show inherited or existing custom prices and concise availability guidance,
  while hiding edit, draft, and Save price controls. Both production save
  handlers check the current committed capability through a layout-effect
  ref before any price RPC dispatch, including retained callbacks. Their
  existing account, ownership, CAS, conflict, uncertain-outcome, and no-retry
  behavior remains. Base product price, stock, combination creation, option
  configuration, and publication controls remain independent. No actual
  environment value or writer grant was changed; the B1 RPC remains dormant.
- VP-F6 activation order: finish database and trusted checkout validation;
  establish the compatible customer and Edge release; install and verify the
  mandatory guard; separately review and install an exact authenticated
  vendor RPC EXECUTE grant with existing ownership enforcement; enable the
  vendor capability only after database authorization is verified; then
  verify vendor writes and customer purchases. The server resolves the value
  on a new edit-page render. Already-built or already-open browser code may
  retain older state, and client-side state cannot revoke a previously
  running operation; database ACL remains the security boundary. Old Edge,
  browser, and external service-role runtime behavior remains for VP-F5/F6
  rollout review.
- Bounded selected source and executable-model regressions passed 449/449
  across 21 files, including the 218/218 accepted customer cases, with zero
  failures, skips, or timeouts. The original price-saving tests ran with
  explicitly enabled synthetic capability; added disabled-state tests cover
  Basic and Universal retained callbacks and visible price reads. One old
  VP-C3 source assertion was updated to inspect the already-accepted
  `submitPreparedReviewedAttempt` path in the unchanged checkout component.
  TypeScript, changed-file ESLint, production build, and whitespace checks
  passed. These are SQL source assertions and executable contract models,
  not PostgreSQL execution. Migration installation, actual database ACL and
  runtime verification remain VP-F3; full repository regression remains
  VP-F2E. This is ready for independent VP-F2D review, not production release.
  README and STOREFRONT_V2 remain prior-release documents with known rollout
  drift until the coordinated release.

## VP-F2E complete local repository regression validation — 2026-12-17

Decision: BLOCKED — CORRECTIVE REVIEW REQUIRED. This is a controlled local validation record. VP-F2D remains the accepted local implementation checkpoint. No production source, test, migration, configuration, environment, or dependency file was changed in VP-F2E. Only this handoff was updated after validation.

- Initial and pre-documentation Git state: main, HEAD and origin/main 088ced240d5e9c480c13257b9cc39b4d4e0e3b0a; 37 modified, 32 untracked, zero staged; both original stashes retained; git diff --check exited zero. The post-validation hash manifest covered 296 tracked or untracked non-environment files and found zero additions, removals, or byte changes before this documentation update.
- Installed versions: Node v24.14.0; npm 11.9.0; TypeScript 5.9.3; ESLint 9.39.4; Next 16.2.10; React 19.2.4; Zustand 5.0.14; @supabase/supabase-js 2.110.0; @supabase/ssr 0.12.0; Supabase CLI 2.109.1. package-lock.json version 3 agrees with package.json root dependencies. There is no npm test script; the repository runner is Node's built-in test runner.
- Complete inventory: 65 tests/*.test.mjs files, including tracked and untracked tests, plus one non-test helper, tests/helpers/historical-batch-scope.mjs. No other repository test/spec file, executable validation script, SQL test fixture, or database integration harness was found. All 65 files were safely runnable locally: source assertions, local executable models, or synthetic RPC/transport harnesses. Source review found mocked Supabase, Paystack, Resend, n8n, and email calls where exercised, and no test path requiring hosted services, live payment, migration installation, or production credentials. Deferred test files: zero. Actual PostgreSQL, browser, hosted provider, and rollout validation remain deferred phases, not silently counted as passing tests.
- Each test file ran once in deterministic path order with node --test --test-reporter=tap and a 120-second per-file bound. Results: 65 executed files; 1,380 unique cases; 1,379 passed; one failed; zero skipped, cancelled, timed out, or initialization failures. The sole failed file was tests/public-pricing.test.mjs, 7/8 passing. Full per-file logs, durations, commands, inventory categories, and manifests are in the external VP-F2E review package.
- Preserved historical subsets: the exact seven accepted customer files passed 218/218; the six VP-F2D independent review files passed 112/112; the original VP-F2D runner's exact 21 selected files passed 449/449. These are overlapping subsets of the 1,380 cases and are not added together. The 21-file inventory was reconstructed from the original local VP-F2D runner record. tests/order-history-snapshots.test.mjs passed 25/25, including the active 9dce8f85bce4ce4d607f4e51b06c74219f5ff13e Git blob pins and current checkout Edge fingerprint; no historical pin was rewritten.
- Protected hashes: all six pricing migrations, four protected backend files, nine customer files, and eleven VP-F2D files matched the requested SHA-256 values before and after validation (30/30). The predecessor and replacement trusted constructor body MD5 checks, 292af55f49e0d4b4b17ca5a18fb0c32d and 37dcb4b00cd78f62db1727326135d25f, passed the VP-F2D source test. The historical replay path precedes the new-construction reviewed-price guard; trusted arithmetic and service-role constructor ACL checks remain active source assertions. These checks do not establish actual database state.
- Exactly six pricing migrations exist among 42 local migration files, in chronological order: 20261208134322, 20261208155223, 20261208202113, 20261209102623, 20261209204708, and 20261217111636. No seventh pricing migration or vendor price writer grant migration exists. The first five are additive pricing contracts; the sixth requires reviewed prices for all new trusted construction. VP-F5 must plan targeted application with compatible Edge cutover so the sixth is not installed prematurely. Actual rollout procedures need VP-F3 runtime evidence. Vendor writer authorization remains a separate VP-F6 step; VENDOR_VARIANT_PRICE_WRITES_ENABLED requires exact "true" and was not enabled here.
- TypeScript: node node_modules/typescript/bin/tsc --noEmit exited zero in 20,914 ms with no diagnostics. An earlier Windows cmd.exe invocation using a forward-slash .cmd path exited before compiler startup; its log is preserved separately and was not counted as a TypeScript failure.
- Repository-wide npm run lint exited 1 in 90,565 ms: one react-hooks/immutability error at src/components/vendor/payout-table.tsx:34 and two @next/next/no-img-element warnings at src/components/vendor/product-form.tsx:672 and src/components/vendor/products-table.tsx:253. The payout-table file is byte-identical to HEAD (Git blob e22b53160a4e5b9fde27f3bfa340addf608e8d91), and both img elements are present in HEAD, establishing these findings as existing baseline issues. The product-form warning line shifted in the modified file. No new pricing-related lint finding was identified. Warnings remain open.
- npm run build exited zero in 111,658 ms: optimized compilation passed in 45 s; Next TypeScript finished in 34.8 s; static generation completed 25/25 pages; no build warning was reported. Build-time dynamic route inspection found storefront catalogue and vendor data paths rendered on demand. The build did not establish hosted data correctness.

| Area | Executed test evidence | Result and limit |
| --- | --- | --- |
| A. Customer storefront | catalogue-pagination/search, public-pricing, public-product-variant-projection, product-detail-pricing, product-media, customer-variant-selector, storefront-stock-navigation-ui | One public-pricing timing assertion failed; other local source/model checks passed. No live catalogue or browser validation. |
| B. Cart | cart-model, cart-persistence, cart-store-integration, cart-checkout-boundary, vp-e3-cart, vp-f2b-cross-tab-coordination, vp-f2c-cart-continuity | All passed, including versioned persistence, stock and price gates, corrupt data, future version, and cooperating-tab continuity models. No real multi-tab browser run. |
| C. Checkout | checkout-reviewed-pricing-integration, trusted-checkout-reviewed-pricing, trusted-checkout-cutover, trusted-variant-order-construction, vp-e4b-reviewed-foundation, vp-e4c-reviewed-checkout, vp-f2d-mandatory-reviewed-pricing | All passed as source/synthetic contracts for identity, normalization, duplicate/replay, trusted money, stale prices, and gates. No PostgreSQL execution. |
| D. Payment recovery | vp-e4b/e4c, vp-f2b/f2c, paystack-atomic-finalization, paid-order-dispatcher-core | All passed with mocked transport and recovery models. No real provider, payment, or browser redirect. |
| E. Financial integrity | checkout-financial-snapshot, atomic-paid-order-finalization/outbox-producer/stock-finalization, variant-paid-order-finalization, platform-fee-launch-rate, order-history-snapshots | All passed for kobo, totals, fees, vendor nets, references, snapshots, and finalization source contracts. No database runtime finalization. |
| F. Vendor | vendor-basic-variant-pricing, vendor-universal-option-pricing, vendor-variant-pricing-contract, vendor-variant-publication-interface, product-variants-vendor-ui, generalized-vendor-option-management/ui, vendor-activation-authority, vendor-product-* | All passed for editing, CAS/conflict, publication, authorization, and default-disabled custom pricing models. No actual writer grant or live vendor mutation. |
| G. Admin | vendor-activation-admin, vendor-provisioning-admin/finalization/initiation, vendor-activation-authority | All passed for local admin authorization and application/activation contracts. No hosted admin operation. |
| H. Historical operations | order-history-snapshots, order-data-access, historical-batch-scope, paid-order-outbox-foundation/notification-delivery-ledger/dispatcher-core/resend-adapter | All passed for historical contracts and synthetic order/orchestration paths. No live email or payout. |
| I. Security boundaries | account-password-recovery/setup, vendor-browser-auth-session/invite-acceptance/logout, order-data-access, variant-publication-authority, legacy-decrement-stock-authority | All passed for auth, ownership, RLS/ACL source, and protected mutation contracts. No actual hosted RLS test. |
| J. Migration integrity | variant-price-overrides, trusted-variant-effective-pricing, trusted-checkout-reviewed-pricing, vp-f2d-mandatory-reviewed-pricing, product-variants-foundation/backend, variant-publication-authority | All passed as SQL source and executable-model checks. Applied migration ordering and runtime ACL remain VP-F3/F5 work. |

Failure classification and narrow correction:
- Category 2, obsolete test timing expectation: tests/public-pricing.test.mjs:217 expected failed.toasts.length to equal 1 immediately after onClick, but it was 0 at that instant. src/components/product-card.tsx now awaits addItem inside handleAddToCart before emitting a failure toast, so the test returns to its synchronous assertion before the continuation runs. The neighboring valid-add and disabled-action assertions passed. A separately reviewed VP-F2E.1 should make this test await the async outcome and retain its invalid-price and failure-toast checks; no production change is indicated by this failure. Impact: the complete repository suite is red, and the failure-toast behavior is not proven by this assertion.
- Category 3, pre-existing repository lint defect: payout-table.tsx:34 mutates runningBalance during render, and the exact file exists in HEAD. A separate correction should compute balances without render-time mutation. The two existing img optimization warnings also remain open. Impact: the full lint gate is red independently of pricing work.

Release boundary: no migration was applied, no hosted resource queried or changed, no payment or email sent, no n8n/payout/data mutation, no flag or writer grant enabled, and no Edge/storefront deployment occurred. This batch establishes local source and synthetic-runtime evidence only. VP-F3 owns actual PostgreSQL migration/ACL/runtime validation; VP-F4 owns integrated browser validation. README.md and STOREFRONT_V2.md retain known prior-release rollout descriptions; they were intentionally not changed here. No production-readiness claim is made.

Complete per-file inventory and execution outcomes (tests/passed/failed):
| File | Cases | Passed | Failed | Exit |
| --- | ---: | ---: | ---: | ---: |
| account-password-recovery.test.mjs | 45 | 45 | 0 | 0 |
| account-password-setup.test.mjs | 24 | 24 | 0 | 0 |
| atomic-paid-order-finalization.test.mjs | 23 | 23 | 0 | 0 |
| atomic-paid-order-outbox-producer.test.mjs | 15 | 15 | 0 | 0 |
| atomic-paid-order-stock-finalization.test.mjs | 16 | 16 | 0 | 0 |
| cart-checkout-boundary.test.mjs | 22 | 22 | 0 | 0 |
| cart-model.test.mjs | 26 | 26 | 0 | 0 |
| cart-persistence.test.mjs | 28 | 28 | 0 | 0 |
| cart-store-integration.test.mjs | 19 | 19 | 0 | 0 |
| catalogue-pagination.test.mjs | 11 | 11 | 0 | 0 |
| catalogue-search.test.mjs | 7 | 7 | 0 | 0 |
| checkout-financial-snapshot.test.mjs | 9 | 9 | 0 | 0 |
| checkout-reviewed-pricing-integration.test.mjs | 10 | 10 | 0 | 0 |
| customer-variant-selector.test.mjs | 17 | 17 | 0 | 0 |
| generalized-order-item-variant-snapshot.test.mjs | 21 | 21 | 0 | 0 |
| generalized-vendor-option-management.test.mjs | 15 | 15 | 0 | 0 |
| generalized-vendor-option-ui.test.mjs | 23 | 23 | 0 | 0 |
| historical-batch-scope.test.mjs | 3 | 3 | 0 | 0 |
| legacy-decrement-stock-authority.test.mjs | 11 | 11 | 0 | 0 |
| order-data-access.test.mjs | 23 | 23 | 0 | 0 |
| order-history-snapshots.test.mjs | 25 | 25 | 0 | 0 |
| paid-order-dispatcher-core.test.mjs | 79 | 79 | 0 | 0 |
| paid-order-notification-delivery-ledger.test.mjs | 31 | 31 | 0 | 0 |
| paid-order-outbox-foundation.test.mjs | 18 | 18 | 0 | 0 |
| paid-order-resend-adapter.test.mjs | 22 | 22 | 0 | 0 |
| paystack-atomic-finalization.test.mjs | 21 | 21 | 0 | 0 |
| platform-fee-launch-rate.test.mjs | 10 | 10 | 0 | 0 |
| product-detail-pricing.test.mjs | 21 | 21 | 0 | 0 |
| product-media.test.mjs | 8 | 8 | 0 | 0 |
| product-variants-backend.test.mjs | 27 | 27 | 0 | 0 |
| product-variants-foundation.test.mjs | 24 | 24 | 0 | 0 |
| product-variants-vendor-ui.test.mjs | 16 | 16 | 0 | 0 |
| public-pricing.test.mjs | 8 | 7 | 1 | 1 |
| public-product-variant-projection.test.mjs | 19 | 19 | 0 | 0 |
| storefront-stock-navigation-ui.test.mjs | 4 | 4 | 0 | 0 |
| trusted-checkout-cutover.test.mjs | 21 | 21 | 0 | 0 |
| trusted-checkout-reviewed-pricing.test.mjs | 12 | 12 | 0 | 0 |
| trusted-variant-effective-pricing.test.mjs | 10 | 10 | 0 | 0 |
| trusted-variant-order-construction.test.mjs | 33 | 33 | 0 | 0 |
| universal-product-option-foundation.test.mjs | 18 | 18 | 0 | 0 |
| variant-paid-order-finalization.test.mjs | 26 | 26 | 0 | 0 |
| variant-parent-deletion-boundary.test.mjs | 12 | 12 | 0 | 0 |
| variant-price-overrides.test.mjs | 12 | 12 | 0 | 0 |
| variant-publication-authority.test.mjs | 31 | 31 | 0 | 0 |
| vendor-activation-admin.test.mjs | 29 | 29 | 0 | 0 |
| vendor-activation-authority.test.mjs | 13 | 13 | 0 | 0 |
| vendor-basic-variant-pricing.test.mjs | 37 | 37 | 0 | 0 |
| vendor-browser-auth-session.test.mjs | 3 | 3 | 0 | 0 |
| vendor-canonical-categories.test.mjs | 5 | 5 | 0 | 0 |
| vendor-invite-acceptance.test.mjs | 17 | 17 | 0 | 0 |
| vendor-logout.test.mjs | 4 | 4 | 0 | 0 |
| vendor-product-activation-boundary.test.mjs | 25 | 25 | 0 | 0 |
| vendor-product-image-storage-boundary.test.mjs | 10 | 10 | 0 | 0 |
| vendor-provisioning-admin.test.mjs | 8 | 8 | 0 | 0 |
| vendor-provisioning-finalization.test.mjs | 98 | 98 | 0 | 0 |
| vendor-provisioning-initiation.test.mjs | 28 | 28 | 0 | 0 |
| vendor-universal-option-pricing.test.mjs | 25 | 25 | 0 | 0 |
| vendor-variant-pricing-contract.test.mjs | 9 | 9 | 0 | 0 |
| vendor-variant-publication-interface.test.mjs | 17 | 17 | 0 | 0 |
| vp-e3-cart.test.mjs | 44 | 44 | 0 | 0 |
| vp-e4b-reviewed-foundation.test.mjs | 21 | 21 | 0 | 0 |
| vp-e4c-reviewed-checkout.test.mjs | 66 | 66 | 0 | 0 |
| vp-f2b-cross-tab-coordination.test.mjs | 11 | 11 | 0 | 0 |
| vp-f2c-cart-continuity.test.mjs | 29 | 29 | 0 | 0 |
| vp-f2d-mandatory-reviewed-pricing.test.mjs | 5 | 5 | 0 | 0 |

## VP-F3A database environment readiness and hosted read-only preflight - 2026-12-21

Decision: **BLOCKED - ENVIRONMENT SETUP REQUIRED** for equivalent isolated runtime validation. VP-F3A read-only hosted inspection is complete; no database acceptance, VP-F3B/F3C execution, or production rollout is claimed. The external `independent-review-vp-f3a.zip` contains exact read-only SQL, sanitized results, full function definitions and metadata, dependency matrix, baseline plan, and proposed runtime test matrix.

- Repository checkpoint: main; HEAD and origin/main `088ced240d5e9c480c13257b9cc39b4d4e0e3b0a`; 38 modified, 33 untracked, zero staged before this handoff edit; both original stashes intact; `git diff --check` clean. Initial handoff SHA-256 `7d92a0fc33a12b246eabfb868b03e660b8ad40ef229a2ba01941fb0ec5bc3e26`. A 297-file non-environment SHA-256 manifest and the accepted 30 protected fingerprints matched before inspection. No source, tests, migration, configuration, dependency, README, or STOREFRONT_V2 change is authorized or made in this batch.
- Installed Node 24.14.0, npm 11.9.0, local Supabase CLI 2.109.1 and PostgreSQL 17.11 binaries were found; installed CLI help was inspected. Docker CLI/Compose/daemon and usable WSL were unavailable. The pre-existing PostgreSQL 17 service on port 5432 was untouched. A separate PostgreSQL 17.11 cluster with dedicated storage at `C:\Users\Daniel\Documents\marketa-vp-f3a-isolated-20261221\pgdata`, local-only 127.0.0.1:55417 endpoint, synthetic role `vp_f3a_local_admin`, and database `marketa_vp_f3a_synthetic` was initialized after identity/isolation verification. No Marketa schema or pricing migration was installed there.
- The 36 historical local migrations begin with a view over an already-existing `public.vendors` table. No committed starting schema/schema-only baseline exists in `supabase/`. Later migrations depend on Supabase Auth, Storage, roles, ownership/ACL, extension state, and pre-existing schema. Fourteen historical files reference Auth and four reference Storage; several inspect pg_cron/pg_net, and some have data backfills. A complete pre-pricing baseline cannot be reconstructed safely from the committed migration files alone. No historical migration was run, and no baseline equivalence result exists. Minimum requirement: an authorized sanitized schema-only starting baseline plus a Docker-compatible Supabase runtime or a reviewed complete PostgreSQL emulation recipe, then safe synthetic replay of all 36 predecessors and catalog equivalence check. The empty isolated cluster must not be treated as equivalent.
- Owner confirmed that project ref `jznuklvrhfivbdsxgiwv`, despite the metadata display name “FlowAuditr Project,” is Marketa production. Hosted access used only `BEGIN READ ONLY`, 10s statement/2s lock timeouts, SELECT-only catalog/aggregate queries and `ROLLBACK`, plus read-only MCP deployment/migration metadata. No production row-level personal or financial data was retrieved; no application RPC or Edge Function was invoked. Hosted PostgreSQL is 17.12 (170012). Applied migration history is exactly the 36 local predecessor versions in order, ending `20261117211005_add_secure_variant_publication_authority`; all six pricing migrations are absent as expected.
- Hosted product/variant/checkout/order/financial and option catalog metadata shows `products.price numeric(12,2) NOT NULL`, bigint stock_version, required financial snapshot and publication guards, no `product_variants.price_override`, no reviewed checkout version column, and no price writer. Trusted constructor definition MD5 `8aee5f537944751cd6dce2cb17a81290`, public projection body MD5 `130c3e4a4f06290fe089bbf889d46dcc`, and vendor option-read body MD5 `3616664daa80e7cde91b97cab5746440` match the relevant accepted pre-pricing contracts. Constructor is postgres-owned SECURITY DEFINER with empty search_path and effective service-role-only execution. The public view has the required 13 columns, security_invoker/security_barrier settings, active-vendor predicate and anon/auth SELECT. Variant table RLS and stock-only service column write grant, private option ACL, relevant trigger and role metadata were inspected. The full pending migration preflights have **not** executed, so this is inspected compatibility, not runtime proof.
- A bounded aggregate over the 8 KiB products table returned 11 products and zero null, zero, negative, overbound, or overprecision prices. No individual product or financial value was returned. Hosted Edge metadata: handle-checkout ACTIVE v5, bundle SHA-256 `97124f63f5104c39fde09715b51bbeb4ee69dd6e12ebb457b843a00b1d7c4264`; payment-status ACTIVE v8; paystack-webhook ACTIVE v16. A deployed bundle hash cannot prove parity with local `index.ts`; compatible reviewed-pricing checkout deployment remains unverified.
- Proposed VP-F3B/F3C matrix in the external review package covers staged migrations and failure rollback; inheritance, custom/equal prices, bounds and CAS; vendor ownership, direct-write denial and dormant writer; stock-version invariance; trusted/reviewed/legacy checkout including exact `PZ201` “Reviewed checkout price is stale.”; immutable versions and money; concurrent locks; public privacy/stock; and paid finalizer compatibility. These are planned synthetic isolated tests only. Production VP-F5 keeps first five migrations separate from migration six; a compatible reviewed-pricing handle-checkout must precede migration six. Vendor writer activation remains VP-F6. No production rollout, grant, feature flag, deploy, payment, or mutation occurred.
- Official documentation checked: `https://supabase.com/docs/guides/local-development`, `https://supabase.com/docs/guides/local-development/cli-workflows`, `https://supabase.com/docs/reference/cli/supabase-db-reset`, `https://supabase.com/docs/guides/database/postgres/roles`, `https://supabase.com/docs/guides/database/postgres/row-level-security`, `https://supabase.com/docs/guides/database/views`, and `https://supabase.com/changelog/supabase-cli-v3`. The installed v2 CLI was not upgraded; `db reset` was not used because it would apply pending migrations. README and STOREFRONT_V2 retain previously known prior-release rollout drift and were not changed under this narrow authorization.
## VP-F2E.1 targeted correction and complete local rerun — 2026-12-20

Decision: READY FOR VP-F2E.1 INDEPENDENT REVIEW. This is local corrective evidence, not production readiness. VP-F2D remains the accepted local implementation checkpoint; VP-F3 database/runtime validation and VP-F4 integrated browser validation remain pending.

- Initial Git checkpoint: main; HEAD and origin/main 088ced240d5e9c480c13257b9cc39b4d4e0e3b0a; 37 modified, 32 untracked, zero staged; both original stashes intact; git diff --check exited zero. The original VP-F2E handoff SHA-256 was 1e973315d65f1dc53044d7ef04554b82babd0526799e25c8dff0492380164a40. Original tests/public-pricing.test.mjs and src/components/vendor/payout-table.tsx SHA-256 values matched 0d7afc393cc1797bddc6f00625bf6d215ef76e34f8db3cec0687f7797bb2fcb2 and 04860520f0a1374df5727cc4f0d2cc20a2301ea27a4a93e75d01123c550bfbf2. All 30 VP-F2E checkpoint fingerprints matched before edits.
- Original failures were reproduced before editing. node --test tests/public-pricing.test.mjs exited 1 with 7/8 passed: the immediate failure-toast assertion at line 217 expected 1 and received 0. Targeted installed ESLint exited 1 with react-hooks/immutability at payout-table.tsx:34 for runningBalance mutation inside the map callback. The payout component was byte-identical to committed HEAD object e22b53160a4e5b9fde27f3bfa340addf608e8d91. The original full lint report had this one error and two image warnings.
- Product-card source confirms that its inner handleAddToCart awaits addItem and may await resolveConflictingAddition, while the outer button onClick invokes the handler without returning its Promise. The old test checked toast state before the asynchronous continuation ran. No production customer defect was found. The corrected public-pricing test supplies a controlled deferred addItem outcome, confirms onClick returns undefined, releases the result, then uses a microtask completion barrier for the ordinary applied/not_ready paths. It retains invalid and missing money, unavailable stock, stale product data, exact ordinary cart identity, and one-line assertions. It proves no toast before resolution, no success toast after a successful addition, and exactly one failure toast after not_ready with title "Cart not updated", destructive variant, and the exact saved-cart description. Isolated negative controls each failed exactly that assertion for a missing toast and a wrong title (7/8 passing in each control). Product-card SHA-256 remained 2af6f6974bd687183e99f5fc511ad5249cd75349075fdc7657d2085de7e11386; cart and coordination sources were unchanged.
- The payout correction extracts a pure module-level buildPayoutRows helper with a for...of loop. It pushes each existing entry and its displayed balance before applying the same credit subtraction or debit addition with Number(entry.amount). Entry order and identity, arithmetic order, totals, current/net balance, formatting, empty state, descriptions, and payout timing JSX remain unchanged. The new tests/payout-table.test.mjs executes the actual TSX component through the installed TypeScript compiler and a local JSX/VM harness. Seven tests cover empty, single credit, single debit, mixed 20000 → 15000 → 17000 displayed balances, zero, fractional and numeric-string amounts, negative balance, ordering, repeatability, and frozen input nonmutation. An isolated comparison rendered the committed original and corrected components under seven scenarios; their complete serialized JSX trees matched 7/7. No actual payout data or backend was touched.
- Targeted validation: public-pricing 8/8; payout presentation 7/7; payout/platform-fee regression in the combined targeted command brought that run to 25/25. Targeted ESLint exited zero without diagnostics. Targeted tsc --noEmit exited zero without diagnostics.
- Complete safe local inventory: 66 tests/*.test.mjs files, including the one new presentation test, plus one non-test helper. Each file ran once with node --test --test-reporter=tap in a separate local process and a 120-second bound. Source and synthetic transport preflight found no need for hosted services, real payments, migration installation, or production credentials. Unique aggregate: 66/66 files and 1,387/1,387 cases passed; zero failures, unexpected skips, cancellations, timeouts, or initialization failures. The seven accepted customer files passed 218/218; six VP-F2D independent files passed 112/112; the exact 21 selected files passed 449/449; order-history-snapshots passed 25/25. These subsets overlap and are not added together. No prior case disappeared.
- Repository-wide npm run lint exited zero with zero errors and two warnings. src/components/vendor/product-form.tsx:672:21 and src/components/vendor/products-table.tsx:253:23 both report @next/next/no-img-element: "Using <img> could result in slower LCP and higher bandwidth." Both img elements exist in committed HEAD; the product-form line shifted in the already-modified working file. Their possible impact is image load speed and bandwidth in vendor views, not payout arithmetic or the reviewed-price gate. A separate scoped image review is reasonable; replacement should account for image sources and presentation. Neither warning was suppressed or edited here.
- Installed node node_modules/typescript/bin/tsc --noEmit exited zero with no diagnostics. npm run build exited zero: optimized compilation succeeded in 48 seconds, Next TypeScript completed in 39.6 seconds, and static generation completed 25/25 pages. Dynamic routes remain rendered on demand; build did not validate hosted data.
- The pre-edit integrity manifest covered 296 non-environment tracked/untracked files. After the authorized edits it covered 297: exactly tests/public-pricing.test.mjs and src/components/vendor/payout-table.tsx changed, tests/payout-table.test.mjs was added, and no file was removed. The post-test/build manifest matched the pre-validation manifest byte for byte. All 30 checkpoint fingerprints matched again before this documentation update. The 29 protected source/test fingerprints remain unchanged; this handoff intentionally receives a new hash. All six pricing migrations, trusted checkout, payment-status and Paystack Edge functions, financial finalizer, customer cart/checkout, vendor variant pricing and activation gate, and historical regression pins remain unchanged. No seventh pricing migration, vendor writer grant, actual flag change, or hosted operation occurred.
- This batch made no production customer, checkout, cart, variant pricing, payout backend, database, n8n, dependency, or environment change. It did not stage, commit, push, or deploy. Actual PostgreSQL migration/ACL state, provider behavior, live payout, and integrated browser flow remain unverified. VP-F3 and VP-F4 remain pending; VP-F5/F6 rollout order remains subject to those reviews. README.md and STOREFRONT_V2.md retain known prior-release rollout drift and were not changed because their canonical content did not change in this narrow batch.

Complete per-file local rerun (all exits 0; full commands, durations, and TAP logs are in the external VP-F2E.1 review package):

| File | Cases | Passed | Failed | Exit |
| --- | ---: | ---: | ---: | ---: |
| account-password-recovery.test.mjs | 45 | 45 | 0 | 0 |
| account-password-setup.test.mjs | 24 | 24 | 0 | 0 |
| atomic-paid-order-finalization.test.mjs | 23 | 23 | 0 | 0 |
| atomic-paid-order-outbox-producer.test.mjs | 15 | 15 | 0 | 0 |
| atomic-paid-order-stock-finalization.test.mjs | 16 | 16 | 0 | 0 |
| cart-checkout-boundary.test.mjs | 22 | 22 | 0 | 0 |
| cart-model.test.mjs | 26 | 26 | 0 | 0 |
| cart-persistence.test.mjs | 28 | 28 | 0 | 0 |
| cart-store-integration.test.mjs | 19 | 19 | 0 | 0 |
| catalogue-pagination.test.mjs | 11 | 11 | 0 | 0 |
| catalogue-search.test.mjs | 7 | 7 | 0 | 0 |
| checkout-financial-snapshot.test.mjs | 9 | 9 | 0 | 0 |
| checkout-reviewed-pricing-integration.test.mjs | 10 | 10 | 0 | 0 |
| customer-variant-selector.test.mjs | 17 | 17 | 0 | 0 |
| generalized-order-item-variant-snapshot.test.mjs | 21 | 21 | 0 | 0 |
| generalized-vendor-option-management.test.mjs | 15 | 15 | 0 | 0 |
| generalized-vendor-option-ui.test.mjs | 23 | 23 | 0 | 0 |
| historical-batch-scope.test.mjs | 3 | 3 | 0 | 0 |
| legacy-decrement-stock-authority.test.mjs | 11 | 11 | 0 | 0 |
| order-data-access.test.mjs | 23 | 23 | 0 | 0 |
| order-history-snapshots.test.mjs | 25 | 25 | 0 | 0 |
| paid-order-dispatcher-core.test.mjs | 79 | 79 | 0 | 0 |
| paid-order-notification-delivery-ledger.test.mjs | 31 | 31 | 0 | 0 |
| paid-order-outbox-foundation.test.mjs | 18 | 18 | 0 | 0 |
| paid-order-resend-adapter.test.mjs | 22 | 22 | 0 | 0 |
| payout-table.test.mjs | 7 | 7 | 0 | 0 |
| paystack-atomic-finalization.test.mjs | 21 | 21 | 0 | 0 |
| platform-fee-launch-rate.test.mjs | 10 | 10 | 0 | 0 |
| product-detail-pricing.test.mjs | 21 | 21 | 0 | 0 |
| product-media.test.mjs | 8 | 8 | 0 | 0 |
| product-variants-backend.test.mjs | 27 | 27 | 0 | 0 |
| product-variants-foundation.test.mjs | 24 | 24 | 0 | 0 |
| product-variants-vendor-ui.test.mjs | 16 | 16 | 0 | 0 |
| public-pricing.test.mjs | 8 | 8 | 0 | 0 |
| public-product-variant-projection.test.mjs | 19 | 19 | 0 | 0 |
| storefront-stock-navigation-ui.test.mjs | 4 | 4 | 0 | 0 |
| trusted-checkout-cutover.test.mjs | 21 | 21 | 0 | 0 |
| trusted-checkout-reviewed-pricing.test.mjs | 12 | 12 | 0 | 0 |
| trusted-variant-effective-pricing.test.mjs | 10 | 10 | 0 | 0 |
| trusted-variant-order-construction.test.mjs | 33 | 33 | 0 | 0 |
| universal-product-option-foundation.test.mjs | 18 | 18 | 0 | 0 |
| variant-paid-order-finalization.test.mjs | 26 | 26 | 0 | 0 |
| variant-parent-deletion-boundary.test.mjs | 12 | 12 | 0 | 0 |
| variant-price-overrides.test.mjs | 12 | 12 | 0 | 0 |
| variant-publication-authority.test.mjs | 31 | 31 | 0 | 0 |
| vendor-activation-admin.test.mjs | 29 | 29 | 0 | 0 |
| vendor-activation-authority.test.mjs | 13 | 13 | 0 | 0 |
| vendor-basic-variant-pricing.test.mjs | 37 | 37 | 0 | 0 |
| vendor-browser-auth-session.test.mjs | 3 | 3 | 0 | 0 |
| vendor-canonical-categories.test.mjs | 5 | 5 | 0 | 0 |
| vendor-invite-acceptance.test.mjs | 17 | 17 | 0 | 0 |
| vendor-logout.test.mjs | 4 | 4 | 0 | 0 |
| vendor-product-activation-boundary.test.mjs | 25 | 25 | 0 | 0 |
| vendor-product-image-storage-boundary.test.mjs | 10 | 10 | 0 | 0 |
| vendor-provisioning-admin.test.mjs | 8 | 8 | 0 | 0 |
| vendor-provisioning-finalization.test.mjs | 98 | 98 | 0 | 0 |
| vendor-provisioning-initiation.test.mjs | 28 | 28 | 0 | 0 |
| vendor-universal-option-pricing.test.mjs | 25 | 25 | 0 | 0 |
| vendor-variant-pricing-contract.test.mjs | 9 | 9 | 0 | 0 |
| vendor-variant-publication-interface.test.mjs | 17 | 17 | 0 | 0 |
| vp-e3-cart.test.mjs | 44 | 44 | 0 | 0 |
| vp-e4b-reviewed-foundation.test.mjs | 21 | 21 | 0 | 0 |
| vp-e4c-reviewed-checkout.test.mjs | 66 | 66 | 0 | 0 |
| vp-f2b-cross-tab-coordination.test.mjs | 11 | 11 | 0 | 0 |
| vp-f2c-cart-continuity.test.mjs | 29 | 29 | 0 | 0 |
| vp-f2d-mandatory-reviewed-pricing.test.mjs | 5 | 5 | 0 | 0 |

## VP-F3 Lite focused PostgreSQL runtime validation - 2026-12-21

Decision: **VP-F3 LITE PARTIAL - OWNER RISK DECISION REQUIRED**. This batch did not validate the six pricing migrations at PostgreSQL runtime. VP-F3A hosted read-only predecessor findings remain accepted only within their inspected scope. No migration or application runtime group is counted as passed.

- Initial checkpoint: main; HEAD and origin/main `088ced240d5e9c480c13257b9cc39b4d4e0e3b0a`; 38 modified, 33 untracked, zero staged; two original stashes intact. The accepted handoff SHA-256 was `dfe2035d4e6aded7b151ffc923f3af3ae170bb8c0341b0e1b94661a9bfb8504e`. All six migration hashes and the three protected Edge backend hashes matched the accepted VP-F3A values before work.
- Reused only the dedicated PostgreSQL 17.11 cluster at 127.0.0.1:55417. Identity query proved database `marketa_vp_f3a_synthetic`, synthetic superuser `vp_f3a_local_admin`, server version 170011, and dedicated storage `C:/Users/Daniel/Documents/marketa-vp-f3a-isolated-20261221/pgdata` before writes. The existing port-5432 service was untouched. The dedicated cluster was stopped after the attempt.
- One focused, transaction-wrapped baseline attempt generated 18 prerequisite public relation definitions and 100 constraints from the saved VP-F3A catalogue, plus local NOLOGIN roles and a documented `auth.uid()` claim-context emulation. Attempt 1 exited 3 when saved metadata represented `product_option_values.normalized_label` as a DEFAULT, although it is generated. The one permitted correction changed it to GENERATED ALWAYS AS (... ) STORED. Attempt 2 exited 3 when a foreign key preceded the referenced `orders` uniqueness constraint. Both failed transactions rolled back; final local query found zero public application relations and no persisted synthetic roles. No fixture was committed.
- The bounded correction limit was reached. Existing VP-F3A evidence has exact definitions for 25 of 46 inventoried relevant functions and lacks several required predecessor definitions, including the live option immutability and option structure functions. It also lacks complete generated-column and dependency-order metadata. A sufficiently representative baseline was not established. These are setup/evidence limitations, not an observed defect in the unchanged pricing migrations. No third setup attempt or migration execution occurred.
- Migration results: B1, C1, C2, D1, E1 and F2D are each **NOT EXECUTED**. Essential runtime groups A migration execution, B effective pricing/public projection, C trusted checkout, D reviewed-price protection, E vendor authorization, F historical replay, G financial integrity, and H locking/final permissions are each **NOT EXECUTED**. No `PZ201`, monetary, grant, replay, stock-version, finalizer or concurrency behavior was tested on PostgreSQL. No temporary or persistent price writer grant was issued. Final role/ACL outcomes cannot be established without the baseline.
- Release risk: the six migration preflight/postconditions and intended runtime behavior remain unproven. Do not treat this partial run as database acceptance or production readiness. The accepted rollout order remains first five pricing migrations, compatible reviewed-pricing handle-checkout deployment, sixth mandatory-reviewed-price migration, then vendor writer activation. No hosted access, hosted writes, payment, automation call, deploy, feature flag change, dependency install, source/test/migration/config edit, staging, commit or push occurred. README and STOREFRONT_V2 status remain unchanged, including their previously known prior-release drift.
- The external `independent-review-vp-f3-lite.zip` contains the exact two baseline SQL attempts and logs, explicit non-execution results, final local state, integrity checkpoint and this handoff. No production data or secret was included.

## VP-F4 Lite essential browser integration validation - 2026-12-21

Decision: **VP-F4 LITE PARTIAL - OWNER RISK DECISION REQUIRED**. No production implementation defect was identified in the exercised browser paths. This is local browser and synthetic-transport evidence, not database, Edge Function, Paystack, or production payment validation. The owner expressly accepted and deferred the isolated VP-F3 database runtime risk; VP-F3 is not reopened here. Its production rollout safeguards remain required.

- Initial checkpoint: main, HEAD/origin/main `088ced240d5e9c480c13257b9cc39b4d4e0e3b0a`; 38 modified, 33 untracked, zero staged, two original stashes. Initial handoff SHA-256 `fb6eb1e39cfb776c20e0b198233ec063ba6633b3ad3bff7af138f4a0b711b110`; 29/29 accepted protected source fingerprints matched. No repository source, test, migration, configuration, environment, dependency, README, or STOREFRONT_V2 file was changed by this batch.
- Browser: installed Chrome 159 headless via its native DevTools Protocol and Node 24 built-in WebSocket. The application ran from an external isolated copy through Next 16.2.10 Webpack dev mode, using existing dependencies and localhost synthetic Supabase-compatible, Auth, checkout, and payment-status responses. The first Turbopack start failed because its linked dependency directory lay outside the isolated root; Webpack was the bounded setup correction. Next fell back from an unavailable Google Font; this did not block the journeys. No package/browser framework was installed. Test runtime held only synthetic environment values; Chrome blocked HTTPS requests and disabled background networking. No hosted resource, production payment, or production environment file was used.
- A storefront/product selection: **PASS**. Real browser rendered ordinary fixed ₦1,000; Basic and Universal starting ranges; Basic inherited ₦1,000 and custom ₦1,300; Universal inherited ₦2,000 and custom ₦2,600. Exact selection changed the displayed price. Unselected Add Selection was disabled; the Basic sold-out option was disabled.
- B cart: **PARTIAL**. The selected Basic Large identity stored 130,000 kobo, quantity two displayed ₦2,600, and opening/refreshing the cart verified the current price. A synthetic stale-price response later refreshed the summary to ₦3,000. Successful add showed inline text, with no success toast or separate price acceptance control. Unverified prices disabled Pay. The cart's inline price-change notice and an unavailable combination's full cart-to-checkout path were not captured.
- C reviewed checkout: **PARTIAL**. The normal Pay action dispatched one synthetic POST containing Basic product `55555555-5555-4555-8555-555555555555`, variant `99999999-9999-4999-8999-999999999992`, quantity 2, and `reviewed_unit_amount_kobo: 130000`, matching the displayed ₦2,600. A second run included an ordinary line and matched ₦3,600. Rapid repeated clicks while the same request was in flight were not exercised, so duplicate prevention from repeated clicks is not independently established here.
- D stale-price recovery: **PASS** for the synthetic contract. The exact `PRICE_CHANGED` 409 envelope caused no redirect and no automatic retry; the cart and summary updated Basic Large from ₦1,300 to ₦1,500 each, the total from ₦2,600 to ₦3,000, and the normal Pay button required a deliberate new click. No separate acceptance control appeared.
- E payment recovery/cart continuity: **PASS** for synthetic responses. `CHECKOUT_INITIALIZING` kept a `submitted` attempt with its original amount and ID, which remained recoverable in a newly opened browser tab. Recovery reused the same attempt ID. Synthetic confirmation plus the synthetic payment-status endpoint cleared a matching cart; a deliberately changed cart remained intact. A synthetic uncertain 503 left the original attempt submitted, sent one request only, and did not automatically create another attempt. No real payment or provider callback was made.
- F real multi-tab coordination: **PARTIAL**. Two Chromium tabs shared origin storage; a deliberate cart change propagated to the other tab, Web Locks were available, and one attempted two-tab Pay run sent one request with a shared recovery record. One tab had already returned to checkout step 1 before the Pay clicks, so this did not prove two simultaneously enabled Pay actions. An older tab overwriting a newer recovery record and a delayed automatic refresh racing a deliberate cart change were not directly exercised.
- G vendor pricing interface: **PARTIAL**. Real browser Basic and Universal edit pages showed inherited and custom effective prices. With `VENDOR_VARIANT_PRICE_WRITES_ENABLED=false`, both displayed that combination price editing was unavailable; no price Save control appeared. Both exposed enabled Edit stock, and clicking it exposed an enabled Save stock control. No stock write was sent. Missing/malformed capability environment configurations and deeper option write interactions were not exercised.
- Remaining release risks: isolated pricing-migration runtime behavior remains owner-accepted but unverified; production reviewed checkout deployment parity, provider behavior, and live payment/financial finalization remain unverified. Complete real-browser tab contention and vendor capability-negative cases remain deferred. No production implementation change, staging, commit, push, grant, flag activation, migration, hosted access, or deployment occurred. The external `independent-review-vp-f4-lite.zip` holds the scripts, synthetic transport evidence, screenshots, integrity results, and this handoff. README and STOREFRONT_V2 still have known earlier rollout-status drift and were not edited under this narrow batch.

## VP-F5A production release preparation — 2026-12-21

**Decision: BLOCKED — RELEASE PREREQUISITE REQUIRED.** This is a preparation record only. The owner accepted VP-F2, the bounded VP-F3A hosted preflight, deferred VP-F3 Lite database runtime validation with explicit risk acceptance, and partially accepted VP-F4 Lite. Those phases are not reopened. No checkout containment, migration, staging, commit, push, deployment, configuration change, or payment was performed here.

### Repository and exact release manifest

- `main`, local HEAD, `origin/main`, and remote GitHub `Dembouzz8/marketa-store` main resolve to `088ced240d5e9c480c13257b9cc39b4d4e0e3b0a`. After VP-F5A.1, the tree has 38 modified, 34 untracked, zero staged; both original stashes remain. The 25 untouched protected source fingerprints remain pinned. Four protected sources intentionally changed for checkout pause and require new acceptance; see the VP-F5A.1 section below. Recheck immediately before staging and execution.
- The exact intended **current** release file set is the following 72 paths. In VP-F5B, stage only this explicit array after reviewing the checkout pause changes. The deployed legacy containment artifact stays outside the repository. Do not stage either stash, `.env*`, `.vercel/`, `supabase/.temp/`, review archives, local test clusters, credentials, or other incidental files. Confirm `git diff --cached --name-only` equals the reviewed manifest before committing; do not commit or push in VP-F5A.1.

```powershell
$releasePaths = @(
  'docs/CODEX_HANDOFF.md',
  'src/app/(store)/payment-success/page.tsx',
  'src/app/(store)/products/[id]/page.tsx',
  'src/app/vendor/products/[id]/edit/page.tsx',
  'src/components/cart-sidebar.tsx',
  'src/components/catalogue-active-filters.tsx',
  'src/components/catalogue-filters.tsx',
  'src/components/checkout-modal.tsx',
  'src/components/product-actions.tsx',
  'src/components/product-card.tsx',
  'src/components/product-variant-selector.tsx',
  'src/components/vendor/payout-table.tsx',
  'src/components/vendor/product-form.tsx',
  'src/components/vendor/product-options-manager.tsx',
  'src/components/vendor/product-variants-manager.tsx',
  'src/lib/cart-model.ts',
  'src/lib/cart-storage.ts',
  'src/lib/catalogue.ts',
  'src/lib/checkout-separation.ts',
  'src/lib/product-detail.ts',
  'src/lib/product-variant-selection.ts',
  'src/lib/store.ts',
  'src/types/index.ts',
  'supabase/functions/handle-checkout/index.ts',
  'tests/cart-checkout-boundary.test.mjs',
  'tests/cart-model.test.mjs',
  'tests/cart-persistence.test.mjs',
  'tests/cart-store-integration.test.mjs',
  'tests/catalogue-pagination.test.mjs',
  'tests/catalogue-search.test.mjs',
  'tests/checkout-financial-snapshot.test.mjs',
  'tests/customer-variant-selector.test.mjs',
  'tests/generalized-vendor-option-ui.test.mjs',
  'tests/order-history-snapshots.test.mjs',
  'tests/product-variants-vendor-ui.test.mjs',
  'tests/storefront-stock-navigation-ui.test.mjs',
  'tests/trusted-checkout-cutover.test.mjs',
  'tests/vendor-variant-publication-interface.test.mjs',
  'src/components/vendor/variant-price-editor.tsx',
  'src/lib/cart-reconciliation.ts',
  'src/lib/paystack-destination.ts',
  'src/lib/public-pricing.ts',
  'src/lib/reviewed-checkout-coordination.ts',
  'src/lib/reviewed-checkout-flow.ts',
  'src/lib/reviewed-checkout.ts',
  'src/lib/reviewed-payment-cleanup.ts',
  'src/lib/reviewed-recovery.ts',
  'src/lib/vendor/variant-price-update.ts',
  'src/lib/vendor/variant-pricing.ts',
  'supabase/migrations/20261208134322_add_variant_price_overrides.sql',
  'supabase/migrations/20261208155223_add_trusted_variant_effective_pricing.sql',
  'supabase/migrations/20261208202113_add_trusted_checkout_reviewed_price_protection.sql',
  'supabase/migrations/20261209102623_add_vendor_variant_price_read_contract.sql',
  'supabase/migrations/20261209204708_add_public_variant_pricing_projection.sql',
  'supabase/migrations/20261217111636_require_reviewed_prices_for_new_checkout.sql',
  'tests/checkout-reviewed-pricing-integration.test.mjs',
  'tests/checkout-pause.test.mjs',
  'tests/payout-table.test.mjs',
  'tests/product-detail-pricing.test.mjs',
  'tests/public-pricing.test.mjs',
  'tests/trusted-checkout-reviewed-pricing.test.mjs',
  'tests/trusted-variant-effective-pricing.test.mjs',
  'tests/variant-price-overrides.test.mjs',
  'tests/vendor-basic-variant-pricing.test.mjs',
  'tests/vendor-universal-option-pricing.test.mjs',
  'tests/vendor-variant-pricing-contract.test.mjs',
  'tests/vp-e3-cart.test.mjs',
  'tests/vp-e4b-reviewed-foundation.test.mjs',
  'tests/vp-e4c-reviewed-checkout.test.mjs',
  'tests/vp-f2b-cross-tab-coordination.test.mjs',
  'tests/vp-f2c-cart-continuity.test.mjs',
  'tests/vp-f2d-mandatory-reviewed-pricing.test.mjs'
)
if ($releasePaths.Count -ne 72 -or @($releasePaths | Select-Object -Unique).Count -ne 72) { throw 'Release manifest mismatch' }
# VP-F5B only, after prerequisites and final review:
# git add -- $releasePaths
# git diff --cached --name-only
# git diff --cached --check
# git commit -m 'release: reviewed variant pricing storefront'
```

- `README.md` and `STOREFRONT_V2.md` still describe the prior released cart and checkout. They are excluded from this 72-file commit plan and were not edited in VP-F5A.1. After the actual cutover, reconcile their canonical deployment, reviewed pricing, cart continuity, configuration, and recovery descriptions against the live repository and migrations in a separately reviewed documentation commit. Do not label the new release live before promotion and migration six pass.

### Production identity, backup, and containment

- Supabase project ref `jznuklvrhfivbdsxgiwv` is owner-confirmed Marketa production (metadata display name `FlowAuditr Project`), region `eu-west-2`, PostgreSQL 17.12, healthy. Vercel project `marketa-store`, ID `prj_OJDtASv0Zgtf1tcksMhukFhF7Wa1`, team `team_1sFDuMNg6Zcz2EnKmuFDl7I0`, is Git-linked to `Dembouzz8/marketa-store`. The live alias `https://marketa-store.vercel.app` points to READY production deployment `dpl_2DruPsY19LaEhA3W1dd7mzWGhrVk`, unique URL `https://marketa-store-gzga0cytq-aderemi-daniels-projects.vercel.app`, source Git `main` at `088ced240d5e9c480c13257b9cc39b4d4e0e3b0a`. A main push has produced and assigned this production deployment. The exact Branch Tracking/auto-assignment switch is not exposed by the available read-only project metadata; verify and turn off auto-assignment **before** any main push in the rollout, then confirm the new build has no live alias until explicit promotion.
- Production Edge recovery checkpoint: `handle-checkout` ACTIVE v5, bundle SHA-256 `97124f63f5104c39fde09715b51bbeb4ee69dd6e12ebb457b843a00b1d7c4264`; `payment-status` ACTIVE v8, bundle SHA-256 `7ac47fda828d05dc73f30aebc4052b2a9b0ab12ed0b31f9bff7f50b58773979a`; `paystack-webhook` ACTIVE v16, bundle SHA-256 `5de6f582036ce19dc6d867dba93fa99d0b398dbf12c677dfb98b3c496c59a11c`; `dispatch-paid-order-outbox` ACTIVE v5, bundle SHA-256 `a4c9cd6a04faeacbbaa3002129b085dd64829eaa1da3c215de43c3d67c51f4cd`. These bundle hashes do not prove local source parity. Keep the latter three functions and paid-order finalization unchanged.
- Supabase organization metadata reports the **Free** plan. Current Supabase backup documentation provides hosted daily backup retention for Pro (7 days), Team (14 days), and Enterprise (up to 30 days), and recommends independent exports for Free projects. PITR is a paid add-on for Pro/Team/Enterprise. No usable backup, last recovery point, retention, restore permission, or bounded recovery loss window has been verified for this Free project; the available connector has no backup listing and no production export or restore was attempted. This is a hard prerequisite. The owner must furnish an independently verified, recent recoverable backup and its tested method/permission and acceptable loss window, or establish an appropriate hosted recovery capability before VP-F5B. A restore can overwrite later writes, including checkout and payment state; never automatically restore after reviewed attempts exist. Sources: https://supabase.com/docs/guides/platform/backups and https://supabase.com/docs/guides/platform/backups#point-in-time-recovery.
- VP-F5A established that `VARIANT_CHECKOUT_ENABLED` does not block ordinary checkout and that Vercel UI flags cannot stop old tabs or direct Edge requests. VP-F5A.1 prepared separate pause gates in the exact retrieved legacy source outside the repo and the accepted reviewed source in the repo. Neither was deployed or activated. Both allow only authenticated, matching, already initialized recovery ahead of the new-construction gate. There is no test-account bypass. Production containment still requires a separately approved deployment, exact `CHECKOUT_PAUSED=true` configuration, propagation and in-flight drain evidence, and direct old/new request checks before migration one. An Edge-only gate cannot prove a zero-write boundary during deployment propagation; stop if that cannot be established.

### Narrow fresh database drift check and configuration

- A fresh bounded `BEGIN READ ONLY` query, with 10-second statement and 2-second lock timeouts and `ROLLBACK`, found 36 applied migrations ending `20261117211005`, zero of the six pricing versions applied, no `product_variants.price_override`, and no `public.update_vendor_product_variant_price(uuid,numeric,numeric)` routine. Accepted predecessor hashes still match: trusted constructor definition MD5 `8aee5f537944751cd6dce2cb17a81290`, public projection body MD5 `130c3e4a4f06290fe089bbf889d46dcc`, vendor read body MD5 `3616664daa80e7cde91b97cab5746440`. The accepted VP-F3A catalog/ACL evidence remains the wider preflight; this fresh check does not execute pending migration preflights or prove runtime behavior.
- Vercel production environment metadata contains `CUSTOMER_VARIANT_CART_ENABLED` and `CUSTOMER_VARIANT_CHECKOUT_ENABLED`, both stored as sensitive values which read-only metadata cannot resolve to booleans. `VARIANT_PUBLICATION_UI_ENABLED` resolves to exact `true`. `VENDOR_VARIANT_PRICE_WRITES_ENABLED` is absent from Vercel production metadata and exact-true server code therefore leaves the vendor price editor disabled. Supabase CLI 2.109.1 secret metadata listing failed with a transport error, so production `VARIANT_CHECKOUT_ENABLED` status is unverified. Before building the staged storefront, verify that its effective `CUSTOMER_VARIANT_CART_ENABLED` and `CUSTOMER_VARIANT_CHECKOUT_ENABLED` values are exact `true`; before the reviewed Edge gate test, verify its `VARIANT_CHECKOUT_ENABLED` is exact `true`. The independently verified all-checkout pause must remain active through those steps and until H. Keep `VENDOR_VARIANT_PRICE_WRITES_ENABLED` false/absent and the writer RPC inaccessible to `anon`, `authenticated`, and `service_role` throughout VP-F5. `VARIANT_PUBLICATION_UI_ENABLED` can retain its current `true` state. Vercel environment changes require a newly built deployment to affect server-rendered feature gates; they do not retroactively change the current deployed build.

### Conditional VP-F5B ordered commands and release gates — NOT EXECUTED

Do not start until the backup, all-checkout containment, sensitive-flag, Vercel auto-assignment, release manifest, and access prerequisites above are met. The installed Supabase CLI is 2.109.1; its `db push`, `migration repair`, `link`, and `functions deploy` help was inspected. Its normal `db push` would apply every pending migration and **must not** be run from the full repository. All six SQL files contain their own `BEGIN`/`COMMIT`, bounded timeouts, preflight, and postcondition blocks. Supabase's migration history is `supabase_migrations.schema_migrations`; use the CLI's history-writing migration path, verify exactly one new version after each invocation, and never use `migration repair` as a substitute for running SQL. Vercel CLI is **not installed**, so its local help and project linking are unverified; official Vercel staged-production guidance confirms `--prod --skip-domain` and `promote`, and the Git Branch Tracking auto-assignment switch. Verify the actual execution CLI version/help and linked project before using those commands. Sources: https://supabase.com/docs/guides/deployment/database-migrations and https://vercel.com/docs/deployments/promoting-a-deployment.

```powershell
# One-time isolated CLI workdir for VP-F5B. Confirm identity and all 36 files before link.
$root = (Get-Location).Path
$cli = (Resolve-Path 'node_modules/.bin/supabase.cmd').Path
$stage = Join-Path $env:TEMP 'marketa-vp-f5b-prefix-only'
New-Item -ItemType Directory -Force (Join-Path $stage 'supabase/migrations') | Out-Null
Copy-Item -LiteralPath (Join-Path $root 'supabase/config.toml') -Destination (Join-Path $stage 'supabase/config.toml')
$prior = @(Get-ChildItem -LiteralPath (Join-Path $root 'supabase/migrations') -Filter '*.sql' | Where-Object { $_.Name -lt '20261208134322' })
if ($prior.Count -ne 36) { throw 'Predecessor count changed' }
$prior | ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $stage 'supabase/migrations') }
& $cli link --project-ref jznuklvrhfivbdsxgiwv --workdir $stage
if ($LASTEXITCODE -ne 0) { throw 'Supabase stage link failed' }

function Invoke-OnlyAcceptedMigration([string]$file, [int]$expectedRemoteCount) {
  Copy-Item -LiteralPath (Join-Path $root "supabase/migrations/$file") -Destination (Join-Path $stage 'supabase/migrations')
  & $cli db push --linked --dry-run --workdir $stage
  if ($LASTEXITCODE -ne 0) { throw "Dry run failed: $file" }
  # STOP unless dry run lists exactly this one pending file and the target ref is jznuklvrhfivbdsxgiwv.
  & $cli db push --linked --workdir $stage
  if ($LASTEXITCODE -ne 0) { throw "Migration failed: $file" }
  & $cli migration list --linked --workdir $stage
  if ($LASTEXITCODE -ne 0) { throw "Migration history unavailable: $file" }
  # Read-only history/catalog gate: exactly $expectedRemoteCount versions, ending with this file's 14-digit version;
  # compare its embedded postconditions and expected object/ACL definition before the next call.
}

# A. Separately approve/deploy the exact legacy containment artifact while the pre-pricing schema is still live.
# Configure exact CHECKOUT_PAUSED=true, then verify Edge propagation, drain in-flight requests,
# and prove direct old/new ordinary and variant construction is denied with no new attempt/order/provider initialization.
# B. Execute each first-group line only after the preceding gate passes:
Invoke-OnlyAcceptedMigration '20261208134322_add_variant_price_overrides.sql' 37
Invoke-OnlyAcceptedMigration '20261208155223_add_trusted_variant_effective_pricing.sql' 38
Invoke-OnlyAcceptedMigration '20261208202113_add_trusted_checkout_reviewed_price_protection.sql' 39
Invoke-OnlyAcceptedMigration '20261209102623_add_vendor_variant_price_read_contract.sql' 40
Invoke-OnlyAcceptedMigration '20261209204708_add_public_variant_pricing_projection.sql' 41

# C. From the verified accepted source/commit, deploy only handle-checkout; do not deploy payment-status or paystack-webhook.
& $cli functions deploy handle-checkout --project-ref jznuklvrhfivbdsxgiwv --use-api
if ($LASTEXITCODE -ne 0) { throw 'Checkout Edge deployment failed' }
# Gate: confirm ACTIVE new version, reviewed-price source parity, retained pause, and exact-attempt recovery.

# D. Only after Vercel production auto-assignment has been disabled and confirmed:
# git push origin main
# Git integration builds a production deployment for main without moving marketa-store.vercel.app.
# If that setting cannot be confirmed, stop. Optional controlled CLI staging: vercel deploy --prod --skip-domain.
# E. Inspect the new unique URL/deployment and exact Git commit; confirm no live alias, catalogue/read compatibility,
# old browser behavior, and active compatible reviewed-pricing Edge handler. Then: vercel promote <staged-production-url>
# Confirm the live alias points to that exact deployment before F. STOP this command block here.
```

Run the following as a separate operator action only after documenting the ACTIVE reviewed Edge version, the promoted storefront deployment ID, continued checkout pause, and successful recovery/compatibility gates:

```powershell
# F. Mandatory reviewed-price guard; do not combine this command with the first-group block.
Invoke-OnlyAcceptedMigration '20261217111636_require_reviewed_prices_for_new_checkout.sql' 42
# G. Run the release gates below while checkout stays paused.
# H. Reopen checkout only after gates pass and owner authorizes any real-payment test separately.
```

The `Invoke-OnlyAcceptedMigration` function above is an execution checklist, not a fully automatic release runner: the operator must manually stop after the dry run and after each read-only verification. Never proceed merely because a command exited zero. The stage directory is outside the repository and must contain exactly the 36 predecessors plus the one next accepted file at each push. If CLI link, dry run, version recording, or target identity differs, stop. Do not push main until the accepted file manifest is committed and auto-assignment is disabled; a Git-linked main push can otherwise send an incompatible build live.

| Gate | Required read-only evidence after the operation | Stop response |
| --- | --- | --- |
| Pause and preflight | Direct old/new ordinary and variant construction denied; exact existing attempt recovery and payment-status/webhook/finalizer remain available; backup/recovery point verified | Keep current code live, correct containment; no migrations |
| B1, C1, C2, D1, E1 individually | One new migration version each (37–41), embedded postcondition passed, expected function/view/price column definitions and ACL, public 13-column catalogue still compatible; writer remains dormant and no application-role price authority | Keep checkout paused; inspect transaction/history and repair forward only after review; no next migration |
| Reviewed Edge | ACTIVE version/source matches accepted reviewed handler plus approved pause; historical exact-attempt recovery and payment status work; no new checkout while paused | Keep checkout paused; no storefront promotion or migration six |
| Storefront stage/promotion | Staged production build is exact reviewed commit without live alias before promotion; live domain points to same tested deployment after promotion; ordinary/variant catalogue and cart paths compatible | Keep checkout paused; do not install migration six; fix forward or re-promote only after checking checkout-attempt state |
| F2D migration | History count 42, mandatory reviewed-price constructor definition and `PZ201` stale-price contract, service-only execution, immutable attempt/reviewed money; existing exact legacy/reviewed replays remain compatible | Keep checkout paused; do not revert migration or redeploy legacy checkout after reviewed attempts; reviewed forward fix |
| Final verification while paused | No unexpected order/payment/ledger/payout/stock snapshots changed; writer still inaccessible; recovery/status/webhook/finalization healthy. Direct ordinary and selected-variant new requests receive exact 503 `CHECKOUT_PAUSED` without financial side effects; existing initialized attempts can recover. No allowlist bypass exists. | Keep checkout paused, preserve attempts and provider references, diagnose/forward-fix before reopening |

Incident rule: record the exact migration/function/deployment version and new attempt count before any action. A code rollback alone may be incompatible after F2D or after reviewed attempts exist. Do not automatically restore a backup, revert SQL, redeploy the legacy checkout handler, or reinitialize payment. Prefer continued containment and a reviewed forward correction; preserve payment-status, Paystack webhook, and paid-order finalization throughout.

## VP-F5A.1 production prerequisites — 2026-12-21 (implementation prepared; release blocked)

- The owner authorized a secure production logical backup, checkout pause implementation, and read-only configuration checks, but no deployment, migration, production configuration change, or real payment. Project `jznuklvrhfivbdsxgiwv` remains ACTIVE_HEALTHY, PostgreSQL 17.12 in `eu-west-2`. Local PostgreSQL tools are 17.11; Supabase CLI is 2.109.1. The existing session-pooler URL identifies the project but contains no password; no PostgreSQL password or password file is available to this process. The secure local credential prompt has not completed. **No database export exists**, so export exit/readability/size/hash, recovery point/loss window, and isolated restore are unverified. No production database write occurred. This remains a hard VP-F5B blocker. The owner must make an authorized credential available through a secure local channel, then complete and verify the backup immediately before rollout. The Free plan has no verified hosted daily backup or PITR entitlement.
- Planned logical recovery set: role globals plus a single PostgreSQL 17 custom-format dump of the production database for one consistent schema/data snapshot, explicitly checking that `public`, `auth`, `storage` metadata, `supabase_migrations`, finance/order tables, and required extension objects are present. Role globals are a separate read and may not share the dump snapshot; document any role drift. Supabase's published CLI procedure instead exports roles, schema, and data separately and excludes `storage.buckets_vectors` and `storage.vector_indexes` for restore permissions; those separate exports are not one common snapshot. Direct `pg_dump` of the whole accessible database requires privilege checks and may include managed-schema objects that need selective restore handling. Neither procedure includes Storage object bytes, Edge Functions, Auth settings/API keys, project secrets, Realtime and platform configuration, or external integrations. These require separate recovery evidence. Encrypt exports before writing persistent bytes, restrict local ACLs outside the repository and synced folders, hash encrypted files, inspect `pg_restore --list`, and perform a bounded restore on an isolated non-5432 cluster with outbound integrations disabled if access permits. Never restore production automatically or treat a readable archive as demonstrated restorability. Sources: https://supabase.com/docs/guides/platform/backups, https://supabase.com/docs/guides/deployment/ci/backups, https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore.
- The exact deployed legacy `handle-checkout` source was retrieved twice from ACTIVE v5 and matched byte-for-byte across retrievals; its source SHA-256 is `80d8f24f07e79341ae3f1641bfb02594a93b1999d3acbca5104de69b46acb601` (the deployed bundle SHA-256 remains `97124f63f5104c39fde09715b51bbeb4ee69dd6e12ebb457b843a00b1d7c4264`, a different artifact). A separate minimal pause-only source outside the repo has SHA-256 `6f7701ee80a033cd7a2452ec0dc21b9d4fa9b9ae706ab4a13bba4dedb87910d2`. Its `deno.json` is unchanged. It contains no reviewed-pricing implementation and has not been deployed.
- The accepted reviewed handler in `supabase/functions/handle-checkout/index.ts` has the same gate after authenticated persisted-attempt validation and before `construct_trusted_checkout_order`. `CHECKOUT_PAUSED` missing or exact `false` keeps normal construction; exact `true` and every unexpected configured value, including an environment read failure, deny new construction with HTTP 503, stable code `CHECKOUT_PAUSED`, and a retry-later message. No retry hint or automatic retry is added. Existing initialized attempts still need matching fingerprint, authenticated owner, valid order and payment destination. Prepared, orphaned, mismatched, cross-account and incomplete attempts cannot reach the constructor while paused. The reviewed browser handles only the exact first-submission pause as proven non-creation, retires that local rejected record, preserves the cart, and shows the pause message. Historical submitted replay keeps uncertain evidence. Payment status, webhook, finalization, payout logic, n8n and six pricing migrations were untouched.
- Focused mocked tests: 105 passed, zero failed, covering both sources, ordinary/variant/direct requests, exact flag semantics, no constructor/provider writes, valid recovery, orphan/incomplete/cross-account cases, reviewed client state, and existing reviewed checkout paths. `npx tsc --noEmit`, targeted ESLint, and `git diff --check` passed. These are synthetic checks; they do not establish deployed containment or production provider behavior.
- Old to new SHA-256 for the four intentionally changed protected sources: checkout Edge `89df81715c8514a8e409a8544b4641dac96151b9e37a7fdc2abb8bb5e4cef9d2` → `c7df456d2e741d98e559a7327b95bed440b9c896e6d55aec2b02073aa7fbb53a`; checkout modal `6088c23c2214dc6747b6c0d584a90dc8aec40f86d8e1929905df28d621cd88a4` → `1c8adfc808140e1c68109abd70ac27c8034207415908d69316f1c0501c21b511`; reviewed recovery `de629ae66100ecd722baa9657eb3292155f3e1573a79e857fd3babde871353bb` → `fabc1a6fe4531ca60ac456425eb048adf95e806f5338027fe0131baf769d02af`; reviewed checkout flow `b970d65ceee893b9f3180bdf364da84d0e659542ba9c69bf8321f0feeba0870b` → `1f8c94c5381123befd74d619570d29bb95dcf402d75cec6e13c753ef2c0412be`. All 25 unrelated protected hashes still match the VP-F4 manifest. The new focused test is the 72nd release path. Recheck all hashes after review.
- Other intentionally changed file hashes, using inverse-patched pre-VP-F5A.1 working-tree bytes as the baseline: `src/types/index.ts` `c1d1bc22aeef5b5f9a233b9b3a519911f9c4b1fdec4b66fd97ac15a6118630e4` → `7e6e996e231a0ee0b34b1fa5931ca236763a5fe4a4119660189494e90d000e05`; `tests/vp-e4b-reviewed-foundation.test.mjs` `e62c7afb23fb6222c1422250ec4d06825bb59e5bd68800db85691416b7602406` → `b8c4c4d3aca814a1ad6c07223893c4c4d0e5e77077746f09ae5a79599a9b3d98`; `tests/vp-e4c-reviewed-checkout.test.mjs` `1776768681d4a36ed24b5aa5e771c639db569382401731439f77aa375449ba5b` → `d6dcd197bbff9803b2fe0d50c6b42ebf0afa1ae165282b7e3a99843f19d91623`. `tests/checkout-pause.test.mjs` is new, SHA-256 `29893442ae4023b7ce81fd9b8e3a51e6cdb7de94c0ca421243f4cef8fda2cf8c`. These three old hashes were reconstructed from the exact inserted patch and preserved line endings; the original files were not separately archived before editing.
- Read-only Vercel production environment inspection: `CUSTOMER_VARIANT_CART_ENABLED` and `CUSTOMER_VARIANT_CHECKOUT_ENABLED` exist as sensitive values, so exact booleans remain unverified. `VARIANT_PUBLICATION_UI_ENABLED` is exact `true`. `VENDOR_VARIANT_PRICE_WRITES_ENABLED` is absent and its exact-true UI gate stays disabled; the previous DB ACL audit found the price writer unavailable to application roles and no migration was applied here. `VARIANT_CHECKOUT_ENABLED` and future `CHECKOUT_PAUSED` effective Edge values cannot be read with current access; Supabase CLI secret listing timed out. Do not infer a hidden boolean from variable presence. The Vercel project is GitHub-linked to `Dembouzz8/marketa-store`. Before any main push, an owner must open **Project Settings → Environments → Production → Branch Tracking**, disable **Auto-assign Custom Production Domains**, then confirm a fresh main deployment has only its unique URL until explicit Promote. The current read-only project API does not expose that switch. Source: https://vercel.com/docs/deployments/promoting-a-deployment.
- The pause is an Edge application gate, not a transactional database kill switch. A request already past its gate can still construct, and old Edge isolates may serve during deployment propagation. VP-F5B must deploy the legacy artifact before migration one, set exact `CHECKOUT_PAUSED=true`, wait for ACTIVE new version/propagation and bounded in-flight drain, compare read-only attempt/order/provider-reference counts and logs over that window, and run authenticated ordinary and variant direct probes from old and current clients while checking no new financial rows or Paystack initialization. Preserve payment-status, webhook, and finalization. If any old bundle or new construction remains possible, stop; no migration may proceed. After the five compatible migrations, deploy the reviewed handler with the pause still active, stage and explicitly promote the reviewed storefront, then apply migration six separately. Only after all read-only and synthetic gates pass may a separately approved controlled reopening allow no-charge test-account checkout initialization. A real payment needs separate authorization.
- Current `CODEX_HANDOFF.md` and the 72-path manifest describe this working tree and the blocked production state. `README.md` and `STOREFRONT_V2.md` still describe the prior live release; they were intentionally left unchanged and need reconciliation after an actual cutover. The legacy source is outside the repo. Nothing was staged, committed, pushed, deployed, migrated, configured, or charged in VP-F5A.1.

## VP-F5A.1 completion — 2026-12-21 (prerequisites checked; rollout not approved)

- The owner entered the hosted production PostgreSQL password through the hidden local prompt. The password was stored as a Windows user encrypted credential outside the repository and was never printed, sent through chat, or placed in project documentation. A read-only PostgreSQL identity probe matched database `postgres`, server 17.12, user `postgres`, and the expected production session-pooler project ref before export.
- A fresh read-only logical export completed from project `jznuklvrhfivbdsxgiwv`: role globals via `pg_dumpall --roles-only` from 18:48:36–18:48:49 UTC and one PostgreSQL 17 custom-format database dump via `pg_dump` from 18:48:49–18:50:23 UTC. Both exited zero. The database dump represents one internally consistent snapshot somewhere within its export interval; the roles read is separate. The export directory is `%LOCALAPPDATA%\MarketaSecureBackups\20261221T184830Z`, outside the repository and synchronized folders, with only the current Windows user and SYSTEM granted access. No plaintext dump was written. Each file uses AES-256-CBC with a fresh IV and HMAC-SHA256; its 64-byte encryption/authentication key is protected in `recovery-key.dpapi` by Windows DPAPI CurrentUser. **Key portability is limited to this Windows user context; copy of the ciphertext alone is not a portable recovery plan.**
- `roles.aes`: 7,320 bytes, SHA-256 `da253a81b9ef1f49eb53e7585b10d03e466cf488fdd4819719ac37bd441bc353`, HMAC-SHA256 `de5b47dbc5ed1f4137db642bd725aedec4368414af10a58f3e5fb475f6e58f08`. `postgres.aes`: 1,015,896 bytes, SHA-256 `e545ebf2e04309aaba3c9ba294658630e6c52b02d1da476b12fc0b20053e7bc5`, HMAC-SHA256 `51d785c880cb3f07e31e7cf10bd86abaf7b18318ce5d1e221ae3a247ff0bf32b`. A restricted `manifest.json` records both hashes, byte sizes, times, and format. Re-reading authenticated ciphertext in memory confirmed readable role SQL with 16 `CREATE ROLE` statements and a readable custom archive with 241 table entries, 76 table-data entries, and 8 extensions; expected public order/payment, auth, storage metadata, and migration entries were present. The default `public` schema itself has no explicit `SCHEMA` TOC entry, which is normal for this archive.
- Bounded recovery verification passed on an isolated local PostgreSQL 17.11 cluster bound only to `127.0.0.1:55432`, with no shared preload libraries. The encrypted archive was authenticated and decrypted in memory, then `supabase_migrations.schema_migrations` schema/data restored with `pg_restore --exit-on-error --no-owner --no-acl`; the restored table contained 36 rows, matching the production migration checkpoint. The local cluster was stopped and the existing port-5432 PostgreSQL service was untouched. This proves a limited restore path, **not** restoration of every managed extension, role, finance table, Storage object byte, Edge Function, Auth setting, secret, or external integration. The local restore cluster remains in the restricted backup directory and contains only the tested migration-history table.
- The owner inspected the production dashboards and reported exact `true` for Vercel Production `CUSTOMER_VARIANT_CART_ENABLED` and `CUSTOMER_VARIANT_CHECKOUT_ENABLED`, exact `true` for Supabase production Edge `VARIANT_CHECKOUT_ENABLED`, and **Off** for Vercel Production → Branch Tracking → Auto-assign Custom Production Domains. These values and the switch are owner dashboard attestations; the available read-only APIs do not disclose the sensitive values or the switch. Read-only Vercel metadata independently confirms the two sensitive keys exist, `VARIANT_PUBLICATION_UI_ENABLED=true`, and `VENDOR_VARIANT_PRICE_WRITES_ENABLED` is absent. No configuration value was changed here.
- The accepted 105 focused tests and earlier type/lint/diff evidence were reused; they were not rerun. No new review archive was generated. The source, migrations, and tests remain as previously accepted. No production deployment, migration, configuration change, database write, commit, push, or payment occurred. The only repository edit in this completion is this handoff update.
- Current release posture: the three requested flag values and the auto-assignment setting have owner confirmation; the independent encrypted database export and bounded restore have passed. Before actual rollout, refresh the backup to bound loss after this snapshot, confirm the owner accepts the resulting recovery loss window and DPAPI key custody, and preserve separate recovery evidence for Storage bytes and non-database configuration if full-system recovery is required. The rollout still needs explicit owner approval and its ordered containment, live compatibility, migration, staged deployment, and promotion gates. Do not treat this prerequisite check as authorization to start them.
- Documentation reconciliation: this section supersedes earlier “no export,” unknown flag, and unverified auto-assignment statements. `CODEX_HANDOFF.md` matches the current repository working tree and observed applied-migration checkpoint for this task. `README.md` and `STOREFRONT_V2.md` still describe the prior live release by design and will require reconciliation after a separately approved cutover; they were not changed in this prerequisite-only batch.

## VP-F5B controlled rollout checkpoint — 2026-12-21 (stage 2 incomplete)

- The owner authorized the ordered production rollout and explicitly accepted deferred VP-F3 runtime, partial VP-F4 browser, limited restoration, recovery-loss, Windows-bound key, and deferred full-system recovery limits. Real payment and vendor price-writer activation remain unauthorized.
- Stage 1 target check passed: local HEAD, `origin/main`, and remote GitHub main are `088ced240d5e9c480c13257b9cc39b4d4e0e3b0a`; the working tree has exactly the accepted 72 release paths (38 modified, 34 untracked), zero staged, and the two original stashes. The four intentionally changed protected source hashes and new checkout-pause test hash match the VP-F5A.1 checkpoint. Supabase `jznuklvrhfivbdsxgiwv` is ACTIVE_HEALTHY, PostgreSQL 17.12; Vercel `marketa-store` remains on production deployment `dpl_2DruPsY19LaEhA3W1dd7mzWGhrVk` from the expected prior commit. The owner previously confirmed Vercel auto-assignment Off.
- Stage 2 deployed only the exact reviewed legacy pause artifact from the restricted local `legacy-paused` directory. Supabase `handle-checkout` is now ACTIVE **v6**, `verify_jwt=false`, bundle SHA-256 `0eb17e2dc349c40074363a10023d2f78f83d8a53e30fbf9d8ca0c012f38a09b4`. The retrieved deployed `index.ts` and `deno.json` text exactly match the reviewed local files; the local source SHA-256 remains `6f7701ee80a033cd7a2452ec0dc21b9d4fa9b9ae706ab4a13bba4dedb87910d2`. `payment-status` remains ACTIVE v8, `paystack-webhook` ACTIVE v16, and `dispatch-paid-order-outbox` ACTIVE v5 with their previous bundle hashes.
- The local Supabase CLI 2.109.1 `secrets list` and attempted `secrets set CHECKOUT_PAUSED=true` both failed with a transport/network error. **No successful flag change or effective checkout pause is established.** The owner has been asked to set only exact lowercase `CHECKOUT_PAUSED=true` in the production Edge Function Secrets dashboard and confirm it. Do not infer containment from the deployed source alone.
- A read-only financial-count snapshot immediately before and after the v6 deploy was unchanged: checkout attempts 14, orders 28, order items 51, payments 5, payment events 5, events ledger 14, payout ledger 20, payouts 1. This is a bounded count observation, not a proof of in-flight drain, global propagation, or no individual writes. No authenticated ordinary/variant pause probes or exact initialized-attempt recovery checks have occurred. Until those and the remaining containment evidence pass, **stop before backup refresh and migration one**.
- The existing VP-F5A.1 encrypted backup was not refreshed. No pricing migration, reviewed Edge deploy, storefront commit/push, staged Vercel build, promotion, checkout reopening, vendor price-writer change, or real payment occurred. Current live storefront alias remains on the old Vercel deployment. The repository edit in this rollout checkpoint is this handoff only; the accepted source manifest and both stashes remain intact.

## VP-F5B resumed rollout — 2026-12-21 (stopped before migration one)

- The owner set exact `CHECKOUT_PAUSED=true` in the production Supabase Edge Secrets dashboard. This is an owner dashboard attestation; the CLI secrets endpoint still has a transport error and cannot read the value directly. Supabase lists `handle-checkout` ACTIVE v7 with the same `0eb17e2dc349c40074363a10023d2f78f83d8a53e30fbf9d8ca0c012f38a09b4` bundle as the retrieved, source-matched legacy pause deployment v6. After the secret save, `payment-status` became ACTIVE v9, `paystack-webhook` v17, and `dispatch-paid-order-outbox` v6, each retaining its preexisting bundle hash; none was explicitly redeployed by this rollout. The version increments are consistent with a configuration rollout but their cause is not independently proven.
- The owner used an existing production test customer through a local hidden credential prompt. Authenticated direct requests for a new ordinary checkout and a new variant checkout, each using random nonexistent product/attempt IDs, both returned HTTP 503 with exact code `CHECKOUT_PAUSED`. Supabase `function_edge_logs` independently records two `handle-checkout` HTTP 503 responses from v7 at 21:28 UTC and no other checkout invocation in the prior two-hour log window. Financial row counts before and after these probes remained checkout attempts 14, orders 28, order items 51, payments 5, payment events 5, events ledger 14, payout ledger 20, payouts 1. No real order or Paystack initialization was attempted. This establishes bounded observed containment and no new counted financial rows; it cannot prove every future Edge isolate or individual row mutation. All 14 persisted attempts are initialized but expired, so a live exact initialized-attempt recovery request was not available. The unchanged recovery branch and prior accepted tests remain the evidence for that path; do not claim a fresh production recovery runtime test.
- Stage 3 refreshed the production logical backup into restricted `%LOCALAPPDATA%\MarketaSecureBackups\20261221T213017Z`. Role globals export ran 21:30:24–21:30:35 UTC; the internally consistent custom database dump snapshot lies within 21:30:35–21:32:09 UTC. Encrypted `roles.aes` is 7,320 bytes, SHA-256 `2e654a4bb8fcbfe79c53ce6e5d81693d9017bd69422f41e7dd4d2f38c2edf508`, HMAC-SHA256 `ae8c80ede3a59db33e078fae435cfb50ed07021e95e573d897dde70a0739e054`. Encrypted `postgres.aes` is 1,016,104 bytes, SHA-256 `c84673376c9da2c15078f21fd792ab6798f262c7544c46b9218be2c139e55ff5`, HMAC-SHA256 `b17ea4e06d0f6a05f745c9036a3651e012e3376af5c95dcd3d95e8cd1ba6daab`. The new restricted manifest and DPAPI CurrentUser recovery key are outside the repository. Reauthentication/decryption, 16 role statements, 241 archive tables, 76 table-data entries, eight extensions, expected archive components, and bounded isolated restore of 36 migration-history rows passed. The isolated cluster on `127.0.0.1:55432` was stopped. The prior limits on key portability, Storage bytes, managed configuration, separate role timestamp, and full restoration still apply.
- Stage 4 was **not started**. A fresh isolated CLI directory outside the repository contains exactly the 36 predecessor migrations and copied `config.toml`; no pricing file was copied or applied. Supabase CLI 2.109.1 `link --project-ref jznuklvrhfivbdsxgiwv` with the database password supplied only through a transient process environment variable failed fetching `GET https://api.supabase.com/v1/projects/jznuklvrhfivbdsxgiwv` with `LegacyLinkProjectStatusNetworkError` / `HttpClientError: Transport error`. The accepted execution checklist explicitly requires stopping if link fails. A read-only database check confirms exactly 36 applied migrations, latest `20261117211005`; none of the six pricing migrations is installed. Do not substitute an unrestricted `db push`, manual migration-history edit, or an unreviewed migration tool path. Diagnose the CLI management API transport/access issue and recheck the accepted migration route before resuming from stage 4. The refreshed backup recovery point will age while rollout is stopped.
- Current production state: checkout remains paused under the observed v7 legacy handler; the old storefront alias remains on `dpl_2DruPsY19LaEhA3W1dd7mzWGhrVk` and prior Git commit `088ced240d5e9c480c13257b9cc39b4d4e0e3b0a`. No pricing migration, reviewed handler deployment, storefront commit/push, Vercel stage/promotion, writer activation, checkout reopening, or real payment occurred. The working tree retains the accepted 72 release paths (38 modified including this handoff, 34 untracked), zero staged, and both stashes. `CODEX_HANDOFF.md` records this stopped production state; `README.md` and `STOREFRONT_V2.md` still describe the prior live release and were not changed.

## VP-F5B transport resolution and partial migration rollout — 2026-12-21 (stopped at migration three)

- The owner authorized a bounded CLI link retry and, if it failed, an existing direct PostgreSQL or migration-tool path that preserves the exact SQL transactions, preflight/postconditions, and migration history. The original isolated `link` error was `LegacyLinkProjectStatusNetworkError` / `HttpClientError: Transport error (GET https://api.supabase.com/v1/projects/jznuklvrhfivbdsxgiwv)`. A single link retry with CLI 2.109.1 `--dns-resolver https` returned the same error. The Windows credential manager has an existing Supabase CLI credential; a direct unauthenticated management-API request reached the endpoint and returned HTTP 401. CLI `projects list` also failed transport. No access token or password was printed.
- The installed CLI supports `db push --db-url` and `migration list --db-url`. Using the existing passwordless production session-pooler URL after exact host/port/database/project-user validation, with the stored database password supplied only as transient `PGPASSWORD`, `migration list --db-url` returned all 36 original local/remote version pairs. A CLI telemetry-shutdown error initially caused a nonzero exit after the successful listing; setting the documented `SUPABASE_TELEMETRY_DISABLED=1` and `SUPABASE_NO_UPDATE_NOTIFIER=1` for the subprocess made the read-only command exit zero. The Supabase MCP `apply_migration` alternative was rejected because it generates a new timestamp instead of preserving these six local versions. No migration history was manually edited or marked applied.
- Immediately before migration one, read-only checks matched production database `postgres` on PostgreSQL 17.12, 36 migrations ending `20261117211005`, zero of six pricing versions, absent `product_variants.price_override` and price-writer RPC, and trusted constructor MD5 `8aee5f537944751cd6dce2cb17a81290`. All 36 isolated predecessor SQL files matched the repository by SHA-256. The refreshed encrypted backup manifest, DPAPI key, ciphertext sizes and hashes still matched the verified 21:30–21:32 UTC recovery point; the prior bounded restore was reused, not rerun. The accepted authenticated ordinary and variant 503 `CHECKOUT_PAUSED` probes, unchanged ACTIVE v7 bundle and owner-configured pause remained the containment evidence. A fresh owner probe was requested but had not returned before migration one; no Edge configuration change was made in this interval.
- Migration one, `20261208134322_add_variant_price_overrides.sql`, was the sole file shown by the isolated `db-url` dry run and was applied by the same CLI runner. History became exactly 37 versions ending `20261208134322`. The nullable price override column and validated constraint exist, no existing variant was repriced, the vendor price-writer RPC exists but has no `anon`, `authenticated`, or `service_role` execution grant, and the protected checkout constructor MD5 remained unchanged.
- Migration two, `20261208155223_add_trusted_variant_effective_pricing.sql`, was the sole file shown by its next isolated dry run and was applied by the CLI runner. History became exactly 38 versions ending `20261208155223`. Read-only checks confirmed the trusted constructor contains effective variant pricing and historical `already_constructed` replay, remains executable by `service_role` but not `authenticated`, the price writer remains inaccessible to application roles, and no variant was repriced. The CLI printed a nonfatal local Docker catalog-cache warning after each successful push; both commands exited zero and the database/history checks passed.
- Migration three, `20261208202113_add_trusted_checkout_reviewed_price_protection.sql`, was the sole file in the next dry run. Its application **failed** during statement 11, `CREATE OR REPLACE FUNCTION public.construct_trusted_checkout_order`, with PostgreSQL SQLSTATE `42601`, `syntax error at end of input`; the reported position was near the existing-attempt comparison containing `is distinct from case when pricing_aware then 1 else 0 end` in the accepted SQL. The exact root cause has not been established. The rollout stopped immediately; do not retry or amend the production migration without a reviewed forward correction. Read-only checks confirm the migration transaction did not leave its expected column or reviewed-price constructor, version `20261208202113` was not recorded, and history remains exactly 38 versions ending with migration two. The price writer still has no application-role execution grant. Financial counts remain attempts 14, orders 28, order items 51, payments 5, payment events 5, events ledger 14, payout ledger 20, payouts 1; no variant has a non-null price override.
- Current state: the legacy checkout pause function remains ACTIVE v7 with its reviewed pause bundle and checkout is left paused. The old Vercel storefront remains live; no reviewed Edge deployment, Git commit/push, Vercel stage or promotion, fourth through sixth pricing migration, checkout reopening, vendor price-writer activation, or real payment occurred. The partial schema includes only the first two backward-compatible pricing migrations. **Do not use the earlier all-six-unapplied legacy reopening procedure:** its precondition is now false. A separate compatibility and containment review is required before any controlled reopening or forward migration fix. Existing initialized recovery remains untested live because all 14 stored attempts were expired; preserve the accepted recovery implementation and do not fabricate an attempt. The refreshed backup predates these two successful migrations and must be re-evaluated before further rollout. `README.md` and `STOREFRONT_V2.md` remain descriptions of the prior live storefront and have not been revised.

## VP-F5B stopped-checkpoint pause confirmation — 2026-12-22

- After the migration-three stop, the owner reran the existing private authenticated pause probe and reported `ordinary checkout probe: HTTP 503, code CHECKOUT_PAUSED` and `variant checkout probe: HTTP 503, code CHECKOUT_PAUSED`. Supabase `function_edge_logs` independently records two HTTP 503 responses from `handle-checkout` deployment v7 at 08:38:03.923 and 08:38:04.799 UTC. The logs corroborate the statuses and deployment version; the response body codes are from the owner's local probe output.
- A read-only checkpoint still shows exactly 38 applied migrations ending `20261208155223`; failed migration `20261208202113` is absent. Financial row counts remain checkout attempts 14, orders 28, order items 51, payments 5, payment events 5, events ledger 14, payout ledger 20, payouts 1. The same ACTIVE v7 legacy pause bundle remains deployed. These bounded observations confirm continued containment at the stopped checkpoint but do not resolve migration three's SQLSTATE `42601` syntax error. Checkout remains paused; no further migration or rollout action was taken.

## VP-F5B migration-three correction prepared — 2026-12-22 (pending focused review)

- Production PostgreSQL log at 2026-12-21 22:02:03.709 UTC records `CREATE FUNCTION`, SQLSTATE `42601`, `syntax error at end of input`, query position 10312. This is statement 11, `CREATE OR REPLACE FUNCTION public.construct_trusted_checkout_order`, line 296 of that statement / line 611 of migration `20261208202113`; the caret is at the `THEN` of `is distinct from case when pricing_aware then 1 else 0 end`. No separate server error-context field was emitted. Local PostgreSQL 17.11 reproduced the same error with the original expression and full constructor. Parenthesizing only the `CASE` operand compiled both the minimal probe and full constructor inside isolated transactions that were rolled back. The expression's values and replay conflict check are unchanged.
- The only prepared changes in migration three are line 611, `is distinct from (case when pricing_aware then 1 else 0 end)`, and its line 1374 constructor-body MD5 postcondition, `292af55f49e0d4b4b17ca5a18fb0c32d` → `485917ffd73f9c65c09a407b48d22887`. The predecessor fingerprint `d6bff54a67645fd28aa3d71c8917b761`, other preflight/postcondition checks, transaction boundaries, money calculations, grants, and SQL outside these two lines remain unchanged. The original staged migration file SHA-256 was `605584430aed21d3ede3372e438db3b246010cabd5976581cb35cfc7044e09c7`; the proposed repository file SHA-256 is `08587d3052e93771498a17a511ff504d4e721a101eba5691e6a11e312b69d0ac`.
- Read-only production checks again found exactly 38 migrations ending `20261208155223`, no migration-three version, reviewed attempt column/constraint/guard function/trigger all absent, and the migration-two constructor body MD5 exactly `d6bff54a67645fd28aa3d71c8917b761`. Its postgres owner, SECURITY DEFINER, empty search path, service-only execution, price-override column and validated constraint, dormant writer grants, and existing order financial guards remain intact. Financial row counts remain 14 attempts, 28 orders, 51 items, 5 payments, 5 payment events, 14 events-ledger rows, 20 payout-ledger rows, and 1 payout; zero variants have a price override. These are bounded catalog/count checks, not a full row-by-row financial hash comparison.
- **Downstream blocker for later review:** migration six `20261217111636_require_reviewed_prices_for_new_checkout.sql` still expects the old migration-three body MD5 in its preflight and repeats the same unparenthesized `CASE` in its replacement constructor. Its own postcondition expects that original replacement-body hash. The migration-six source was not changed under this migration-three-only request. Before migration six can be attempted, review a corresponding one-expression syntax fix and update its predecessor and replacement-body hash assertions to the computed `485917ffd73f9c65c09a407b48d22887` and `6deaafa130934222bb382654f2b6c32b`, respectively. Do not remove or weaken the assertions.
- No production retry, migration four through six, checkout reopening, deployment, commit, or push occurred. Checkout remains paused; this correction is prepared for focused review only. The isolated PostgreSQL cluster was stopped after syntax validation. Full migration execution and comprehensive regression tests were intentionally not repeated.

## VP-F5B targeted correction accepted and pre-resume preparation — 2026-12-22

- The owner accepted the migration-three correction at report level and authorized targeted migration-six correction plus gated rollout. Migration six now wraps the same `CASE` operand in its replay conflict check, updates its migration-three predecessor-body assertion to `485917ffd73f9c65c09a407b48d22887`, and updates its own resulting constructor-body assertion to `6deaafa130934222bb382654f2b6c32b`. Its old full-file SHA-256 `076f8d130379fed6b3c46306e870c0ec645d0d8663c358797555134e18215adb` reconstructs exactly when those three edits are reversed; the corrected SHA-256 is `77a63a22025fb52dbcf201c86bccc2ba4fa9aeb51d0dfd0796522e60c331b119`. Migration three's corrected full-file SHA-256 remains `08587d3052e93771498a17a511ff504d4e721a101eba5691e6a11e312b69d0ac`. These are the two refreshed migration fingerprints in the unchanged 72-path release manifest.
- The complete corrected migration-six constructor differs from the complete corrected migration-three constructor only by the existing nine-line `if not pricing_aware then ...` guard placed after historical replay/orphan reconciliation and before new construction. Thus the mandatory reviewed-price gate, historical replay, financial arithmetic, locking, and grants remain as accepted. The corrected migration-six function compiled under `check_function_bodies=on` in the existing isolated PostgreSQL 17.11 cluster within a transaction that was rolled back; its absence after rollback was checked and the cluster stopped. Migrations four and five have no equivalent unparenthesized `CASE` in a PL/pgSQL `IF` condition and no assertion on the migration-three constructor body; their existing source and fingerprints were not changed. Comprehensive regression tests were not repeated.
- The prior 2026-12-21 21:30–21:32 UTC backup predates migrations one and two, so a new authorized encrypted export was made at `%LOCALAPPDATA%\MarketaSecureBackups\20261222T090640Z`. Roles export ran 09:06:44–09:06:53 UTC; the custom database dump snapshot lies within 09:06:53–09:08:08 UTC. Its restricted DPAPI CurrentUser key, manifest, `roles.aes` (7,320 bytes, SHA-256 `1fb0b4c5ab3f769bd330d1cdc074d7d4c9ac826e43a4650f02425b4768041d5c`) and `postgres.aes` (1,028,552 bytes, SHA-256 `fc59303ec37ae5d99fbaa5b3443e0e1aa83ef9d2dbd733914fce9157db2cc494`) remain outside the repository. Bounded verification passed ciphertext size/SHA-256/HMAC, DPAPI decryption, roles readability, custom archive TOC/required components, and archived 38 migration-history rows ending `20261208155223`; the earlier isolated restore was not repeated. This is a current partial-schema recovery point, with the previously documented Storage/platform and key-portability limits.
- Immediately before any production retry, read-only Supabase checks again showed the correct ACTIVE_HEALTHY project, PostgreSQL 17.12, exactly 38 migrations ending with migration two, migration three absent, no reviewed attempt column/guard/trigger, and exact migration-two constructor MD5 `d6bff54a67645fd28aa3d71c8917b761`. Financial counts remained 14 attempts, 28 orders, 51 items, 5 payments, 5 payment events, 14 events-ledger rows, 20 payout-ledger rows, and 1 payout. The ACTIVE legacy pause handler remained v7. The isolated CLI stage has all 36 SHA-matched predecessors plus applied migrations one and two and the corrected migration three; its dry run showed **only** migration three pending. An additional fresh private authenticated pause probe was requested and is pending before production application.

## VP-F5B corrected migration-three retry — 2026-12-22 (stopped at postcondition)

- The owner returned the fresh private authenticated probe before the CLI apply finished: ordinary and variant new checkout both returned HTTP 503 with code `CHECKOUT_PAUSED`. Supabase `function_edge_logs` independently records two v7 `handle-checkout` HTTP 503 responses at 09:12:51.832 and 09:12:52.887 UTC. No checkout configuration or handler change was made.
- The isolated CLI `db push --db-url` application of only corrected `20261208202113_add_trusted_checkout_reviewed_price_protection.sql` failed with exit 1 in statement 12, the `DO $postcondition$` block: PostgreSQL SQLSTATE `P0001`, `VP-C2 postcondition: reviewed-version update trigger is incorrect.` The SQL syntax error from statement 11 did not recur. The failed postcondition must be investigated before any further production attempt; no automatic retry or weakening of the assertion is authorized. This is a production gate failure, so the rollout stopped immediately before migration four.
- Read-only checks after failure confirm the explicit migration transaction rolled back: 38 history rows ending `20261208155223`, no migration-three row, no reviewed attempt column/constraint/guard function/trigger, and the migration-two constructor MD5 remains `d6bff54a67645fd28aa3d71c8917b761`. Financial table counts remain 14 attempts, 28 orders, 51 order items, 5 payments, 5 payment events, 14 events-ledger rows, 20 payout-ledger rows, and 1 payout. The new encrypted 09:06–09:08 UTC backup remains a verified pre-retry recovery point for this unchanged partial schema.
- Production remains on the paused legacy checkout v7 and the old Vercel storefront. No migration four through six, reviewed Edge deployment, release commit/push, staged build, promotion, checkout reopening, vendor price-writer activation, or real payment occurred. The corrected migration-three and migration-six files remain local and uncommitted. The 72-path release manifest remains the exact working-tree change set; its affected migration fingerprints are in the previous section. `README.md` and `STOREFRONT_V2.md` still describe the prior live release.

## VP-F5B targeted migration recovery — 2026-12-22 (focused review required)

- The exact failing migration-three postcondition required the `checkout_attempts_reviewed_version_immutable` trigger on `public.checkout_attempts` to use the new guard function, be enabled (`O`), noninternal, `tgtype = 19`, have no column-specific trigger attribute, and have no `WHEN` expression. Its column test was `pg_catalog.array_length(trigger_record.tgattr, 1) is null`. The isolated reproduction failed with the same `P0001` message as production. Catalog diagnostics inside that migration transaction found the expected trigger name, table, guard function, enabled state, internal flag, and event mask; `pg_get_triggerdef` reconstructed `BEFORE UPDATE ... FOR EACH ROW EXECUTE FUNCTION marketa_private.guard_checkout_attempt_reviewed_version()`. The reviewed-version `pg_attribute` was nullable `smallint`; the guard `pg_proc` was postgres-owned, invoker, volatile, trigger-returning, zero-argument, with the empty search path and no application execute grant. The sole failed predicate was `array_length(tgattr, 1)`: PostgreSQL returned **0**, while the assertion expected NULL. `cardinality(tgattr)` was also 0. This was a catalog assertion error, not a defective trigger or a change to the trigger definition.
- The only new repository SQL correction changes `and pg_catalog.array_length(trigger_record.tgattr, 1) is null` to `and pg_catalog.cardinality(trigger_record.tgattr) = 0` in migration `20261208202113`. Reversing just this line reproduces the prior file SHA-256 `08587d3052e93771498a17a511ff504d4e721a101eba5691e6a11e312b69d0ac`; the corrected file SHA-256 is `fceb3efed3937a604001b97e5f46b134c0b725dd6a277058d321d33c93159a32`. The trigger timing, events, guard body, construction/replay/financial logic, transaction boundaries, permissions, constructor-body hash `485917ffd73f9c65c09a407b48d22887`, and migration-six predecessor assertion are unchanged. No downstream SQL correction or constructor fingerprint change is needed; migration-six file SHA-256 remains `77a63a22025fb52dbcf201c86bccc2ba4fa9aeb51d0dfd0796522e60c331b119`.
- The latest encrypted 38-migration backup at `%LOCALAPPDATA%\MarketaSecureBackups\20261222T090640Z` was authenticated before restoration. An isolated PostgreSQL 17.11 cluster bound only to `127.0.0.1:55433` restored roles and backed up `auth`, `public`, `marketa_private`, and `supabase_migrations` schema/data and object ACLs. A full unmodified restore was blocked by unavailable local `supabase_vault`; a filtered `pg_restore` also encountered one Supabase-specific `pg_attver` column metadata clause unsupported by stock PostgreSQL. The in-memory filtered restore omitted exactly that clause; no backed up customer row was printed, no plaintext dump file or service connection was created. Local bootstrap `postgres` role statements were skipped and role-membership `GRANTED BY supabase_admin` was rewritten to the local superuser to restore memberships. These are isolated platform-emulation differences, not edits to the migration SQL. The restored baseline had 38 history rows ending `20261208155223`, migration-two constructor MD5 `d6bff54a67645fd28aa3d71c8917b761`, expected owner/security/ACL and service-only execution, private attempt grants, and zero price overrides. The cluster was stopped after validation; its database files remain in the restricted user/SYSTEM-only backup directory. This is focused migration-baseline evidence, not full Supabase platform or disaster-recovery restoration.
- Complete migration three first reproduced the `P0001` failure and rolled back in isolation. With the one-line correction, complete migration three committed and its embedded preflight/postcondition passed. A transaction-only test of an existing isolated legacy attempt accepted an unchanged-version update and rejected NULL-to-1 with SQLSTATE `23514` and the exact immutable-version message; the transaction was rolled back. Complete migrations four, five, and six then committed individually, in order, with their embedded preconditions and postconditions intact and passing. The final isolated constructor-body MD5 is `6deaafa130934222bb382654f2b6c32b`; the migration-four vendor read function and migration-five public projection function/view exist. Application roles still cannot execute the price writer, and constructor execution remains service-role-only. Isolated attempts/orders/items/payments remained 14/28/51/5, with zero overrides. These direct SQL runs do not insert Supabase CLI migration-history entries; isolated history therefore remains the backed up 38, while production was never migrated in this investigation.
- Fresh read-only production checks still show project `jznuklvrhfivbdsxgiwv` at 38 migrations ending `20261208155223`, migration-two constructor-body MD5 `d6bff54a67645fd28aa3d71c8917b761`, no reviewed-version column, zero non-null price overrides, active order-item guard and validated order/item financial-snapshot constraints. The writer has no anon/authenticated/service-role execution grant. All 8 version-two order items checked have consistent unit/gross/fee/net snapshots; all 6 version-two orders checked match their item gross totals. The active checkout handler remains paused legacy v7 with unchanged bundle SHA-256 `0eb17e2dc349c40074363a10023d2f78f83d8a53e30fbf9d8ca0c012f38a09b4`. Its existing item payload and nine-argument RPC call match the migration-two constructor, which falls back to product price when override is NULL and snapshots integer-kobo line money. Temporary legacy ordinary and variant checkout reopening is structurally compatible with the migration-two database while migrations three through six remain unapplied. Live successful initialization/recovery was not tested while paused; all stored attempts were previously found expired, so exact-attempt recovery remains unproven live. Reopening requires separate owner authorization, controlled pause-value change, and immediate no-charge verification/monitoring; no reopening occurred here.
- No production migration retry, production schema or configuration change, checkout reopening, Edge/Vercel deployment, real payment, vendor writer activation, commit, or push occurred. `README.md` and `STOREFRONT_V2.md` continue to describe the prior live release. This section supersedes the earlier unresolved trigger-failure checkpoint and updates the affected migration-three release fingerprint; focused review is the next gate.

## VP-F5B final resume — 2026-12-22 (rollout in progress)

- Owner accepted the corrected migration-three catalog assertion and the isolated complete migration-three-through-six execution, and authorized the ordered production rollout. The owner reran the private authenticated containment probe immediately before migration three: ordinary and variant new checkout both returned HTTP 503 `CHECKOUT_PAUSED`. The production project identity, 38-entry history, exact migration-two predecessor-body MD5 `d6bff54a67645fd28aa3d71c8917b761`, zero migration-three partial effects, unchanged financial row counts, SHA-matched isolated CLI stage, and authenticated encrypted 38-migration backup at `%LOCALAPPDATA%\MarketaSecureBackups\20261222T090640Z` were reconfirmed. All 72 release paths were staged; no other paths were added.
- Corrected migration three was applied alone by the isolated Supabase CLI `db push --db-url` stage. History reached 39 entries ending `20261208202113`; the constructor body MD5 is `485917ffd73f9c65c09a407b48d22887`, the immutable reviewed-version trigger and column passed the embedded postcondition and read-only catalog checks, and the writer remains dormant. Migration four was then dry-run and applied alone; history reached 40 ending `20261209102623`, vendor read body MD5 `59a9edef4531e1ad357dcfbafc46b484`, with expected execution grants. Migration five was then dry-run and applied alone; history reached 41 ending `20261209204708`, public projection body MD5 `64135824722a893b5fe07f651a56f8a4` and invoker/barrier view options. Each migration's own transaction, preflight, and postcondition passed, and Supabase history was independently checked after each. Attempts/orders/items/payments remained 14/28/51/5; zero price overrides were found. The CLI printed a nonfatal Docker/pg-delta cache warning, with successful migration exit codes and confirmed history.
- The legacy paused `handle-checkout` v7 remained live after migration five. An attempted CLI deployment of the accepted reviewed source failed during upload with `failed to deploy function: TransportError`; read-only metadata confirmed no version change. The Supabase connector then deployed the exact accepted `index.ts` and `deno.json` with the existing `verify_jwt=false` setting. `handle-checkout` is ACTIVE v8, bundle SHA-256 `de5abe32f3d2282596e9724dd34767cee6c846fe63ded443fe3140343e28ec53`. The connector returned both deployed files, and each was compared byte-for-byte with the local accepted source. Payment-status, paystack-webhook, and paid-order outbox functions were not deployed. A fresh private authenticated v8 probe returned HTTP 503 `CHECKOUT_PAUSED` for both ordinary and variant new checkout.
- Checkout remains paused. Migration six is unapplied; Vercel alias remains on the old deployment. No real payment or vendor price-writer activation occurred. The 09:06–09:08 UTC backup predates these newly applied migrations, so it is a suitable verified recovery point with a growing restore loss window; any restore would require deliberate reconciliation of later orders/payments. Existing initialized-attempt recovery could not be exercised live because all stored attempts are expired; this limitation remains.

### Production release progression after the 72-path commit

- The private v8 probe returned ordinary and variant HTTP 503 `CHECKOUT_PAUSED`. Release commit `3b081c4dd61863898eb0645f64ed0b449ab1dd61` contains exactly the accepted 72 paths and was pushed to `origin/main`. Vercel built production-target deployment `dpl_G8Q8A4tmBxE4Q8X6Bw9tampVcUyi` for that exact SHA. Before promotion it was READY with only its branch alias; `marketa-store.vercel.app` remained on the old deployment. Its homepage, catalogue, and product detail returned HTTP 200 with products and prices through Vercel's protected-deployment fetch. The owner had confirmed Auto-assign Custom Production Domains Off.
- The isolated CLI stage then contained exactly 42 SHA-matched files; its dry run showed only `20261217111636_require_reviewed_prices_for_new_checkout.sql`. Migration six applied individually with its complete transaction, preflight, and postcondition, and both CLI history and read-only SQL confirmed 42 applied versions ending `20261217111636`. The constructor body MD5 is `6deaafa130934222bb382654f2b6c32b`, SECURITY DEFINER with service-role-only execution and the mandatory reviewed-price and stale-price guards. The vendor price writer remains inaccessible to anon, authenticated, and service roles. The Docker/pg-delta cache warning was nonfatal. There were still zero active price overrides and 14 attempts, 28 orders, 51 order items, and 5 payments.
- Explicit Vercel promotion moved `marketa-store.vercel.app` to deployment `dpl_G8Q8A4tmBxE4Q8X6Bw9tampVcUyi`; the old deployment has no aliases. The live homepage, catalogue, product detail, and payment-success page returned HTTP 200 without an application error. `payment-status` returned its expected HTTP 400 for a no-charge malformed request, showing the function remains callable. Its ACTIVE v9, `paystack-webhook` ACTIVE v17, and paid-order outbox ACTIVE v6 bundles remained unchanged; no real payment or webhook/finalizer transaction was run. A private authenticated probe after promotion and migration six again returned ordinary and variant HTTP 503 `CHECKOUT_PAUSED`. Financial and ledger counts remained 14 attempts, 28 orders, 51 items, 5 payments, 5 payment events, 14 event-ledger rows, 20 payout-ledger rows, 1 payout, and 4 outbox events. This is count-level evidence, not a row-by-row financial snapshot hash. Vercel production metadata shows no `VENDOR_VARIANT_PRICE_WRITES_ENABLED` variable, and the database writer grants remain dormant.
- A single authorized CLI attempt to set `CHECKOUT_PAUSED=false` failed with `LegacySecretsSetNetworkError: failed to set secrets: TransportError`. Its effect cannot be assumed. The owner has been asked to make this one exact dashboard secret change and run a prepared private no-charge propagation probe using fake products. Checkout reopening is pending that evidence; do not label VP-F5B complete until it passes. Existing initialized-attempt recovery remains unverified live because all stored attempts are expired. The encrypted backup remains the accepted pre-rollout recovery point with the documented portability and platform limits.

## VP-F5B complete — ready for VP-F6 — 2026-12-22

- The owner set only `CHECKOUT_PAUSED=false` in the production Supabase dashboard after the CLI transport failure. The prepared private authenticated probe returned legacy checkout HTTP 409 `REVIEWED_PRICE_REQUIRED`, ordinary reviewed checkout with a nonexistent product HTTP 409 `PRODUCT_UNAVAILABLE`, and selected-variant reviewed checkout with nonexistent product/variant IDs HTTP 409 `PRODUCT_UNAVAILABLE`. These responses demonstrate the new-construction pause has lifted, mandatory reviewed pricing is enforced, both reviewed paths reach safe product validation, and the fake products cannot initialize a payment. The earlier authenticated ordinary and variant probes had returned HTTP 503 `CHECKOUT_PAUSED` while paused. The test customer credentials and tokens were never placed in chat or repository files.
- A fresh read-only production check after reopening confirmed 42 migration-history entries ending `20261217111636` and constructor body MD5 `6deaafa130934222bb382654f2b6c32b`. Attempts/orders/items/payments remained 14/28/51/5; payment events, events ledger, payout ledger, payouts, and outbox events remained 5/14/20/1/4; active price overrides remained zero. Thus the fake-product probes added no financial rows. Vercel `marketa-store.vercel.app` still resolves to READY deployment `dpl_G8Q8A4tmBxE4Q8X6Bw9tampVcUyi` from reviewed release commit `3b081c4dd61863898eb0645f64ed0b449ab1dd61`.
- Supabase secret propagation incremented Edge function versions without changing their deployed bundle hashes: `handle-checkout` ACTIVE v9 (`de5abe32f3d2282596e9724dd34767cee6c846fe63ded443fe3140343e28ec53`), `payment-status` ACTIVE v10 (`7ac47fda828d05dc73f30aebc4052b2a9b0ab12ed0b31f9bff7f50b58773979a`), `paystack-webhook` ACTIVE v18 (`5de6f582036ce19dc6d867dba93fa99d0b398dbf12c677dfb98b3c496c59a11c`), and paid-order outbox ACTIVE v7 (`a4c9cd6a04faeacbbaa3002129b085dd64829eaa1da3c215de43c3d67c51f4cd`). No real payment, webhook settlement, or paid-order finalization was exercised in this rollout. Existing initialized-attempt recovery also remains unproven live because every stored attempt is expired; the accepted implementation and isolated evidence are preserved. The vendor price writer remains inaccessible to application roles and its UI flag is absent.
- VP-F5B's authorized migration, Edge, storefront, promotion, and checkout-reopening steps are complete. The accepted encrypted pre-rollout recovery point is `%LOCALAPPDATA%\MarketaSecureBackups\20261222T090640Z`; it predates migrations three through six and must never be restored automatically over later order/payment state. `README.md` and `STOREFRONT_V2.md` still describe the prior live release and need separately reviewed reconciliation before being treated as current canonical release guidance. No comprehensive tests, new review archive, vendor price-writer activation, or real payment test was performed in this final resume.

## VP-F6 secure vendor variant-price writer activation — 2026-12-22 (stopped and contained)

- Verified the VP-F5B checkpoint: reviewed release `3b081c4dd61863898eb0645f64ed0b449ab1dd61` remains the live storefront; documentation HEAD was `ea1f3e39a7c9c2e8a7bed0155b1783fb7c44f7ba`; production had 42 migrations ending `20261217111636`, reviewed constructor body MD5 `6deaafa130934222bb382654f2b6c32b`, writer ACL `{postgres=X/postgres}`, zero price overrides, and no Vercel Production `VENDOR_VARIANT_PRICE_WRITES_ENABLED` key. The VP-F5B private probe had established reopened checkout. The owner-confirmed Production custom-domain auto-assignment setting remains Off; this setting is not exposed by the available read-only project API.
- Added `20261222140227_activate_vendor_variant_price_writer.sql` with an explicit transaction and exact definition, ownership, security, checkout-predecessor, dormant-ACL, table-ACL, and active-vendor authorization preconditions. Its only authority change grants `EXECUTE` on `public.update_vendor_product_variant_price(uuid,numeric,numeric)` to `authenticated`; postconditions verify only the owner and authenticated retain execution, with no PUBLIC, anon, or service-role grant and no direct variant price write permission. The writer body and full definition remain unchanged.
- The complete activation migration passed in the existing isolated PostgreSQL 17 database. A synthetic transaction there verified active vendor update/reset, customer denial, other-vendor denial, inactive-vendor denial, invalid-price rejection, stale compare-and-set conflict, and unchanged stock/options; it rolled back. The isolated Supabase CLI stage dry-run listed only this new migration. Production application via Supabase CLI then completed and read-only SQL confirmed 43 history entries ending `20261222140227`, writer ACL `{postgres=X/postgres,authenticated=X/postgres}`, original body/full-definition MD5 `2421dc6d682e5bd3a51b9b350a7e93ff`/`b1b1a3800948907702931c7b5065f452`, no PUBLIC/anon/service-role execution, no direct authenticated variant price update, and zero active price overrides. A nonfatal CLI Docker catalog-cache warning did not affect migration history or postconditions.
- Set only the Vercel Production `VENDOR_VARIANT_PRICE_WRITES_ENABLED` key to exact `true`; the existing nine environment entries were not edited. Commit `44b671d879c0441fdeae8bc70d058d13e37b8e1d` was pushed to `origin/main`. Its production-target Vercel deployment `dpl_B7yenkBQgUyWj1ZvHsvjJiLTCTox` reached READY and served the homepage with HTTP 200 while `marketa-store.vercel.app` remained on `dpl_G8Q8A4tmBxE4Q8X6Bw9tampVcUyi`. The new deployment was **not promoted**.
- The owner confirmed no authorized disposable vendor test account or Basic/Universal products exist and cannot create them. Required live save/change/reset, public catalogue/detail/cart propagation, and popup-free reconciliation therefore cannot be verified without using real vendor inventory, which is prohibited. No production variant price was written, so no test-product restoration was needed. This is the VP-F6 release blocker.
- Applied failure containment individually through `20261222141223_contain_vendor_variant_price_writer.sql`, after the complete migration passed in the existing isolated PostgreSQL database and the isolated CLI dry-run listed only this file. It revokes only the newly granted `authenticated` execution permission, preserving the writer implementation and all price data. Production history now has 44 entries ending `20261222141223`. Read-only SQL confirms writer ACL `{postgres=X/postgres}`, no PUBLIC/anon/authenticated/service-role execution, no direct application-role `price_override` update permission, unchanged writer body/full-definition hashes, unchanged reviewed checkout constructor body hash, and zero price overrides. The Docker/pg-delta cache warning was nonfatal.
- Set the sole newly added Vercel Production flag to exact `false`; the other environment entries were not changed. The READY deployment built while the flag was true remains unpromoted and cannot write prices because the database grant is revoked. Customer checkout remains on the VP-F5B live deployment and was not paused or redeployed; payment functions, payouts, and n8n were untouched. The accepted pre-rollout encrypted backup predates migrations three through six and is a recovery point with a documented loss window, not a current database snapshot. `README.md` and `STOREFRONT_V2.md` retain their previously documented drift and were not edited.

## VP-F6 final reactivation — ready for VP-F7 — 2026-12-22

- The owner explicitly accepted deferring live Basic and Universal price edits, customer price propagation, and real payment tests, and authorized production writer reactivation and vendor UI enablement without disposable fixtures. Before reactivation, `HEAD` and `origin/main` were `0825dede76bb8cc5170039c929a349d3e3ff36ba` with a clean tree and both original stashes; production had 44 migrations ending `20261222141223`, writer ACL `{postgres=X/postgres}`, exact Production `VENDOR_VARIANT_PRICE_WRITES_ENABLED=false`, reviewed constructor body MD5 `6deaafa130934222bb382654f2b6c32b`, and live Vercel alias on `dpl_G8Q8A4tmBxE4Q8X6Bw9tampVcUyi`. The prior private fake-product probe had established checkout reopening.
- Created forward-only `20261222142530_reactivate_vendor_variant_price_writer.sql` using the installed Supabase CLI. Its SQL is byte-identical to the previously validated activation migration except its introductory comment; migrations 43 and 44 were not edited. The complete precondition/grant/postcondition transaction passed against the existing isolated PostgreSQL checkpoint after containment. The isolated CLI dry-run listed exactly this one new migration. It applied individually in production; read-only SQL confirmed 45 migration entries ending `20261222142530`, writer ACL `{postgres=X/postgres,authenticated=X/postgres}`, authenticated EXECUTE true, PUBLIC/anon/service-role EXECUTE false, no direct authenticated variant price INSERT/UPDATE, unchanged writer body/full-definition MD5 `2421dc6d682e5bd3a51b9b350a7e93ff`/`b1b1a3800948907702931c7b5065f452`, owner `postgres`, SECURITY DEFINER with empty search path, unchanged reviewed constructor body hash, and zero active price overrides. The CLI Docker catalog-cache warning was nonfatal. Previously accepted isolated fixtures verified active ownership, customer and other-vendor denial, inactive authority denial, invalid price rejection, stale compare-and-set conflict, and price reset; those tests were not rerun.
- Changed only the Vercel Production `VENDOR_VARIANT_PRICE_WRITES_ENABLED` value from `false` to exact `true`; the other nine environment entries and their update timestamps were unchanged. Source commit `26728fc2ca75968fa789f98e10138960f49ef41d` was pushed to `origin/main`. Its production-target deployment `dpl_C98ZrkPKJBbbp2CP9Do9fCkf7gtj` reached READY with the exact commit and no build failure. Before promotion it had only the branch alias, while `marketa-store.vercel.app` remained on the prior deployment. The staged homepage, catalogue, product detail, and vendor login each returned HTTP 200 without an application error. The server-side vendor edit page gates price editing on exact `true` and passes the capability to both Basic and Universal editors; an authenticated live vendor edit screen was not exercised.
- Explicit promotion moved `marketa-store.vercel.app` to `dpl_C98ZrkPKJBbbp2CP9Do9fCkf7gtj`. The live homepage, catalogue, product detail, and vendor login returned HTTP 200 without an application error. The owner reran the private authenticated fake-product checkout probe: legacy checkout returned HTTP 409 `REVIEWED_PRICE_REQUIRED`, while ordinary and variant reviewed paths returned HTTP 409 `PRODUCT_UNAVAILABLE`; no payment could initialize. `handle-checkout` v9, `payment-status` v10, `paystack-webhook` v18, and paid-order outbox v7 remain ACTIVE with the same bundle hashes recorded at VP-F5B completion. The reviewed checkout constructor hash is unchanged. The Vercel build completed; a bounded runtime-log request returned no logs, so it does not prove absence of all runtime errors.
- No production vendor product was mutated, no test fixture was provisioned, and no payment or settlement was initiated. Live Basic/Universal save-change-reset, public/customer price propagation, and real payment/recovery behavior are explicitly deferred by the owner; these outcomes are **not** claimed verified. No test-product restoration was required. Customer checkout remained open, and vendor writer authority is active only for authenticated calls subject to the unchanged active-vendor ownership, price, and CAS guards. `README.md` and `STOREFRONT_V2.md` retain the previously documented drift; they were not changed. The earlier VP-F6 stopped section is historical and is superseded by this authorized reactivation.

## VP-F7 feature closure — 2026-12-22

- **Variant pricing implementation and production activation are complete with accepted validation limitations.** The repository checkpoint before this documentation-only update was clean `main` at `40276665e04ee9bdea8b6b1284e0e361a835dbf4`, matching `origin/main`; both existing stashes were preserved. Read-only production checks confirmed project `jznuklvrhfivbdsxgiwv` has 45 applied migrations ending `20261222142530_reactivate_vendor_variant_price_writer.sql`, reviewed constructor body MD5 `6deaafa130934222bb382654f2b6c32b`, and writer ACL `{postgres=X/postgres,authenticated=X/postgres}`. `authenticated` has writer EXECUTE; PUBLIC, anon, and service_role do not. The Vercel Production `VENDOR_VARIANT_PRICE_WRITES_ENABLED` value is `true`. The live `marketa-store.vercel.app` alias resolves to `dpl_C98ZrkPKJBbbp2CP9Do9fCkf7gtj`, built from release commit `26728fc2ca75968fa789f98e10138960f49ef41d`. These are read-only checkpoint observations, not new execution tests.
- Basic and Universal combinations support optional `product_variants.price_override`; NULL inherits the base product price. Public projection and catalogue expose effective prices and ranges, product detail displays selected-combination pricing, and cart price changes reconcile inline without a price-acceptance control. The active vendor writer retains active-owner authorization, valid-price checks, and compare-and-set protection; application roles have no direct variant price write authority. Reviewed checkout requires trusted current unit prices for new construction, while immutable money and variant snapshots and the earlier-attempt replay branch retain historical values. The owner-confirmed private fake-product probe at VP-F6 completion showed legacy requests rejected with `REVIEWED_PRICE_REQUIRED` and ordinary and variant reviewed requests rejected with `PRODUCT_UNAVAILABLE`, without payment initialization. This is bounded evidence of reopened protected checkout, not a successful purchase.
- **Accepted unverified live outcomes:** Basic and Universal vendor save/change/reset, an authenticated vendor price-edit screen, customer catalogue/detail/cart price propagation after an actual override change, real Paystack initialization or settlement, and initialized-attempt recovery. No disposable vendor account or products were available; no production product was changed or needed restoration. Previously deferred browser scenarios remain open, including the rendered cart price notice and complete cart-to-checkout path, rapid and simultaneous Pay behavior, malformed/missing vendor capability handling, and deeper options. The encrypted pre-rollout backup is a bounded recovery point, not a current full-system restore guarantee: its Windows-user DPAPI key custody, pre-rollout loss window, Storage bytes and managed configuration scope, and isolated-restore differences (including missing Supabase vault and PostgreSQL `pg_attver` behavior) remain documented limits. Do not mark any of these deferred checks passed.
- **Operational containment:** On a genuine writer security or integrity failure, apply a new forward migration that revokes only `authenticated` EXECUTE on `public.update_vendor_product_variant_price(uuid,numeric,numeric)`; set only the Vercel Production vendor price-write capability to `false`; verify the effective live deployment has the capability disabled and the database grant is absent. Preserve legitimate overrides and retain the compatible reviewed customer checkout infrastructure. Do not reverse the six pricing migrations or deploy an incompatible legacy checkout handler.
- `README.md`, root `STOREFRONT_V2.md`, and this handoff now identify the current pricing release and treat older D3–D5 disabled-feature/deployment notes as historical. Their current feature and production checkpoint statements agree with the repository and the read-only production observations above. Payout hardening, n8n workflow delivery and scheduling, deferred order operations, historical payment-data cleanup, the paused homepage redesign, and unrelated enhancements remain separate work; variant-pricing activation does not complete them. This VP-F7 batch changes documentation only. No production database, environment, Edge, storefront alias, product, or payment change was made, and no additional testing batch or review archive was run.

## RD-1 Muse storefront foundation - 2026-12-23 (preview only)

- Approved direction: the local `design-reference/README-CODEX-HANDOVER.md` and `design-reference/marketa-redesign-reference.html` govern storefront presentation and applicable marketing copy. Existing Marketa routes, public projections, pricing, stock, cart, Auth, vendor approval, and reviewed checkout remain the functional authority. The older `design/premium-homepage-refinement` homepage stash is superseded as a design direction; both existing stashes remain untouched. The reference directory is excluded locally in `.git/info/exclude` and is not committed.
- Branch `redesign/muse-storefront` started from clean `main` commit `e336932e14b5ccd0719faaf2af4953f9d7c694b1`. Source commits are `00d18811c01a1f113c545d3bb5d0a29f3bee34c1` (foundation, navigation, footer, homepage) and `007049059093e3c4aee8a962ac89e8f426e6ca3a` (factual result count). The latter is the previewed application source. No database migration, production data, environment value, Edge Function, Paystack, or production deployment was changed.
- RD-1 adds scoped market-green and marigold tokens, Bricolage Grotesque and Public Sans, awnings, five extracted market-scene SVG layers, responsive layout and reduced-motion styling. The storefront navigation keeps live search, Auth-aware account routes, cart opening/count, and mobile logo/search/account/basket controls. The footer links only to existing routes. The homepage follows the Muse hero, categories, product discovery, how-it-works, vendors, and trust sequence. Cards use active published product and vendor projections, supported categories, existing effective catalogue price labels/ranges and availability, and existing add-to-cart/variant-detail behavior. The illustrative receipt uses current fixed-price products and exact public price formatting; it creates no order.
- Muse copy is retained where supported, including "Every market. One basket.", "without entering a single bus", section headings, primary calls to action, and footer brand text. The universal "Verified vendors" label became "Approved vendors" because approval does not imply verification; individual vendor badges use only `is_verified`. "Buyer protection", a fake delivery location, wishlist, and unavailable Live Store links were omitted. The shop note was shortened because location is not present on every listing and the current cart is not grouped by vendor. The fulfillment clause and the original step-two vendor grouping and no-fee promise were replaced with a factual order-review step because fulfillment and delivery pricing are outside RD-1. The vendor "regulars" claim and trust-section absolute guarantee/help and order-tracking claims were omitted as unverified. Fictional prototype products, prices, vendors, ratings, receipt totals, and price signs were not imported; the receipt uses live fixed-price listings. The product result line uses a factual count and the reference "Newest first" label.
- Focused verification: `npx tsc --noEmit`, focused ESLint, `npm run build`, and 22 existing stock/navigation/catalogue search/pagination tests passed. A local production build served the homepage with HTTP 200 using Node's system certificate store. Chromium device-viewport checks at 1440x900 and 390x844 reported no horizontal overflow, five loaded hero SVGs, real product/category/vendor links, a working signed-out account menu, search opening, a basket dialog, and a product-card add that raised the basket count from zero to one. Final desktop and mobile screenshots are stored outside the repository in a local review folder. These checks do not claim a live payment, vendor application, or full cart-to-checkout regression.
- Git integration created a READY Vercel Preview for source commit `007049059093e3c4aee8a962ac89e8f426e6ca3a` in project `marketa-store` (`prj_OJDtASv0Zgtf1tcksMhukFhF7Wa1`), deployment `dpl_4M7LQhrEKja7e9nxJ7PeXnDfsaNc`, branch alias `https://marketa-store-git-redesign-muse-ea4727-aderemi-daniels-projects.vercel.app`. The preview target is not production. An authenticated read of that exact deployment homepage returned HTTP 200 and included the approved hero and final product-count wording. No merge or promotion occurred.
- RD-2 through RD-5 remain: catalogue/details/vendor surfaces; Auth/Sell/application; basket/checkout/account styling; remaining public pages and release verification. Delivery fees, commission, order recovery, fulfillment/tracking, payouts, new Auth behavior, reviews/ratings/promotions, and catalogue data corrections require separate owner decisions. n8n is outside the active roadmap. `README.md` and `STOREFRONT_V2.md` remain the current functional baseline documents; this handoff records the preview-only redesign state.

## RD-1.1 focused landing visual corrections — 2026-12-23 (preview only)

- Continued on `redesign/muse-storefront` from `ba3f5fe5790e90933888f52140485c7e4bb2a551`. Source commit `dddc42064bc3838f18407256f3edd90cfd76d68e` removes the desktop hero's real-product collage, its price badge, vendor note, related styles, and now-unused hero product mapping. The hero keeps the approved copy and five-layer market scene; the eight real catalogue cards and all downstream sections remain. The foreground SVG restores the Muse illustration's three original price-tag labels, shapes, positions, rotations, scales, and tag-bob treatment. Their numbers are decorative scene content, not catalogue offers or pricing logic; this supersedes the RD-1 note about omitting price signs.
- The ticker now uses the Muse HTML's complete ordered ten market/location pairs, display/body font hierarchy, green translucent strip, marigold separators, spacing, and leftward 36-second movement. Two identical groups are exactly adjacent; the duplicate is hidden from assistive technology. Hover pauses the motion, and reduced-motion mode shows one manually scrollable group. The measured group width is about 1,980px, exceeding the widest checked 1,920px viewport, so the loop has continuous coverage.
- Focused verification passed: `npx tsc --noEmit`, focused ESLint, 22 existing stock/navigation/catalogue tests, and `npm run build`. Local production browser captures at 375, 390, 768, 1440, and 1920px showed no page overflow, no collage DOM, five loaded scene layers, the ten ordered pairs, and eight homepage product cards. Ticker transforms remained aligned after two 36-second cycles; reduced-motion checks showed no animation and no duplicate display. Before/after hero, price-tag and ticker close-ups, full desktop/mobile pages, and a short ticker GIF are stored outside the repository in `C:\Users\Daniel\Documents\marketa-rd11-review`. This batch did not re-test payment or backend flows.
- Git integration built READY Vercel Preview `dpl_36jXssZXvQu72iCFg1DkNpR3XHKi` from the exact source commit, at `https://marketa-store-git-redesign-muse-ea4727-aderemi-daniels-projects.vercel.app`. An authenticated fetch of its homepage returned HTTP 200 with the corrected ticker and no collage markup; its foreground SVG returned HTTP 200 with all three reference tag labels. The target remains Preview. Main, production, database, environment, checkout, and both existing stashes were untouched. `README.md` and `STOREFRONT_V2.md` remain the functional baseline; this handoff records the current RD-1.1 preview state.

## RD-1.2 final homepage control alignment — 2026-12-23 (preview only)

- Source commit `2b648af6c11e96b8f5ec8dee4f480074d01904ed` on `redesign/muse-storefront` restores the Muse outlined Browse pill linking to the existing `/products` route, a live homepage result toolbar, and the compact pale-green `+ Add` action. The homepage displays at most eight cards, with an exact matching total from the existing catalogue query; category selection and sorting act on the homepage discovery grid. The baseline newest-product set still supplies the illustrative receipt and vendor discovery. No catalogue route or backend contract was added.
- Sort options are **Newest first** (default), **Price: low to high**, and **Price: high to low**. Price ordering uses the existing database sort on effective `catalogue_min_amount_kobo`. The Muse prototype's Featured and Name A to Z options are omitted because the current catalogue has no equivalent ranking or name sort. The shared ordinary-product action retains the existing stock and public-price gates, cart callback, and no success popup; variant products retain Select Options. At narrow widths the variant action takes a separate footer row so it does not cover long prices.
- Focused verification passed: 40 catalogue, pricing, variant, and storefront tests; after the mobile footer adjustment, 12 affected pricing/navigation tests; TypeScript check, focused ESLint, and production build. Local production browser checks at 1440×900 and 390×844 showed live `8 of 11` and Fashion `5 of 5` result labels at the time of capture, correct ordering in both price directions, no horizontal overflow, a working ordinary add that raised the basket count from zero to one, and Select Options on variant cards. The Browse destination returned HTTP 200. Five scene layers, ten ticker pairs, and the removed hero collage state remained intact. Full desktop/mobile and toolbar/product-card close-up captures are stored outside the repository in `C:\Users\Daniel\Documents\marketa-rd12-review`. These are focused UI checks, not checkout or backend regressions.
- Git integration built READY Vercel Preview `dpl_FYC923yCCmNCegrZPjbVg4CVX6g5` from the exact source commit, at `https://marketa-store-git-redesign-muse-ea4727-aderemi-daniels-projects.vercel.app`. An authenticated fetch of the exact deployment and branch alias returned HTTP 200 with the new toolbar and sort options. Main, production, migrations, data, environment, Auth, checkout, cart persistence, and both original stashes remain untouched. `README.md` and `STOREFRONT_V2.md` remain the current functional baseline; this handoff records the preview-only redesign change. RD-2 has not begun.

## RD-2 catalogue, product details and vendor storefronts — 2026-12-23 (preview only)

- The owner accepted RD-0 through RD-1.2 and gave final visual approval to the homepage. The landing workstream is closed. Continued from clean `10d47153e13a2e91039900ccbbb4a565e27bc9b8` on `redesign/muse-storefront`; application source is `807a163a3b5f9d39249ebe0134258261ff50d789`. The homepage, shared product card, hero layers and tags, 36-second ticker, navigation, footer, and receipt implementation were not edited. New CSS is scoped to RD-2 classes.
- Changed presentation: `/products`, `/products/[id]`, `/vendors`, `/vendors/[id]`; the existing catalogue filter, mobile-filter, active-filter, pagination, gallery, product-action and variant-selector components; `src/app/muse.css`; new `catalogue-sort.tsx`, `muse-vendor.tsx` and `product-purchase-presentation.tsx`; and four focused test files. No `src/lib` contract, API route, database, migration, RPC, Edge Function, environment file, inventory, Auth, cart persistence/reconciliation, checkout or payment implementation was changed. Both original stashes and main at `e336932e14b5ccd0719faaf2af4953f9d7c694b1` remain untouched. `design-reference/` remains excluded from commits.
- Catalogue: Muse breadcrumbs, awning, heading and supporting copy, pill search with clear action, category/vendor radio groups, price presets and exact-decimal inputs, availability controls, result count, rounded sort, green removable chips, clear actions, three-column desktop/two-column mobile grid, pill pagination, no-result state, and accessible scrolling mobile filter sheet. Existing GET parameters, server-side search/filtering, active vendor/product public projections, effective-price SQL ordering/filtering, page size 24, exact count and canonical page redirects are retained. Newest first remains the default, with low-to-high and high-to-low price sorts. Existing single-category and single-vendor selection and explicit filter submission are retained.
- Product details: Muse gallery crop, real image thumbnails, accessible tap/click zoom, live category/availability, vendor identity/location, product description, details grid, option pills, price hierarchy, buy box, quantity controls, resolved-price subtotal, secure-payment note, vendor panel, related products and more-from-vendor sections. The mobile sticky Add uses the same guarded callback as the main Add button. Basic size/colour combinations and Universal option axes keep their existing selection/reconciliation, exact UUID resolution, stock/quantity gates, inherited/custom price projection, and cart snapshot construction. Partial ranges show their effective minimum and maximum; an incomplete or invalid selection gets no invented subtotal or base-price fallback. No variant is preselected.
- Vendor surfaces: the reference string-light SVG and striped/scalloped branding, approved directory copy, real product-image collages, vendor descriptions and optional category/location, live vendor/product counts, product previews, storefront links, trust presentation, store product grid, real shipping/return information where provided, and more vendors. UUID routes, visibility and active product restrictions are unchanged. Verification badges depend only on `is_verified === true`; missing vendor information is omitted rather than fabricated.
- Retained Muse wording includes “All products”, the complete “Search the whole market, then narrow it down…” paragraph, “Whole market”, “Filters”, “Price range”, “Show products”, “Nothing matches those filters.” and its supporting copy, “Price, as listed by the seller”, “Add to basket”, “Subtotal for …”, “Secure checkout with Paystack. Your card details never go to the vendor.”, “You may also like”, “Other products listed by this vendor, ready for the same basket.”, “Meet the vendors” and its complete supporting paragraph, “Visit storefront”, “Checked before listing”, “Secure Paystack checkout”, and “More vendors on Marketa”. Product and vendor descriptions remain actual public data.
- Meaningful reference adaptations/omissions: Featured and Name A to Z have no existing sort equivalent; Buy now has no existing purchase action; wishlist hearts/save and Recently viewed have no existing state contract. None was invented. Storefront-local search/category/sort controls have no existing contract, so an outlined “Search and filter this shop” link uses the existing `/products?vendor=<UUID>` catalogue instead. Per-option category/vendor/stock facet counts are omitted because the existing catalogue contract supplies the matching total, not facet aggregates. The existing full category taxonomy, out-of-stock filter, explicit Apply/Show products step, exact price-input precision and pagination are retained in Muse styling. Real thumbnails replace the prototype's three artificial crops of one photo. Approved RD-1.2 cards and navigation/footer remain as approved, including their badge positions. Fictional records, generic fit advice, universal verification, delivery estimates/fees, order-update/fulfilment guarantees, seven-day buyer protection, live-store help links and unprovided shipping/return claims were not imported. No new business decision is required for these omissions.
- Verification: 79 focused catalogue/search/pagination, selector, public/detail-pricing, media, availability/navigation and storefront-presentation tests passed; standalone `npx tsc --noEmit`, focused ESLint, `git diff --check`, and the final production build passed. Direct comparisons against the local Muse prototype were made at 1440px and 390px. Browser checks with real public data covered catalogue search, category/vendor/effective-price/availability filters, price ordering, dropdown navigation, chips/clear, true counts, no results, scrollable mobile filters, ordinary quantity/add, image zoom, Basic and Universal selections/prices/subtotals, directory/storefront navigation, and no horizontal overflow. Isolated Basic and Universal adds each stored the selected variant UUID, quantity 2 and correct unit kobo, with “Added to cart.” only after success. The local server process used the already accepted customer variant capabilities for those checks; no environment file or hosted setting changed. The initial multi-route browser script did not confirm variant additions, so those attempts are not counted as successful checks.
- Fixture evidence is separate: inherited/custom/fractional/boundary prices, sparse three-axis options, partial/unavailable combinations, exact identity and stale-action guards, stock/quantity/cart ceilings, 24/25-row pagination and empty storefront/conditional verification are covered by focused synthetic tests. Current live products do not cover every such case, and the live catalogue has fewer than 24 rows. No inventory was created or changed, no real payment was initiated, and no full cart-to-checkout, writer mutation, payment recovery or comprehensive backend regression was repeated. All previously accepted VP-F7 live validation limitations remain open.
- Git integration built READY Preview `dpl_GGcNj6sbM3KEWeJjngWsnBpXxkmM` from source `807a163a3b5f9d39249ebe0134258261ff50d789`, exact URL `https://marketa-store-pgjkcnb84-aderemi-daniels-projects.vercel.app`, branch alias `https://marketa-store-git-redesign-muse-ea4727-aderemi-daniels-projects.vercel.app`. Authenticated reads returned HTTP 200 for catalogue, Basic product detail, directory and UUID storefront. **Preview limitation:** the existing Preview variant purchase gate is off; hosted details therefore retain the disabled purchasing message. It was not activated as part of this presentation batch. Variant purchase verification above is local with real public data plus fixtures, not a successful hosted Preview add. Desktop/mobile page captures, mobile filter panel and selected Basic/Universal views are outside the repository in `C:\Users\Daniel\Documents\marketa-rd2-review`.
- RD-2 implementation is complete for visual review. Remaining batches are RD-3 Auth/Sell/application presentation, RD-4 basket/checkout/account presentation, and RD-5 remaining public pages/release verification. Production deployment and the excluded business capabilities remain separate owner decisions; n8n is outside the active roadmap. This handoff records the current preview work. README and STOREFRONT_V2 functional contracts are unchanged; their older visual specifications and historical redesign-backlog statements are superseded by the dated RD entries here.

## RD-2.1 collapsible catalogue filters — 2026-12-23 (preview only)

- Continued from clean `21c1621a0fe553880a2817cf6bc66e4a92b08ec9` on `redesign/muse-storefront`. Source commit: `9ad2f12e94afcb63d45e4fdb3dacb3bca4a499f9`. Category, Vendor, Price range and Availability now use the same independent accordion presentation in the desktop sidebar and mobile sheet. All start collapsed. Headers show live selection summaries and green chevrons; multiple sections can stay open. Native buttons provide Enter/Space activation, `aria-expanded` and labelled panels. Closed controls remain mounted and successful in forms, with `inert` preventing hidden focus. Expansion and chevrons respect reduced motion. Filter query changes remount the relevant section with the authoritative URL selection.
- Existing radios, price presets, custom price inputs, GET forms, mobile submission and Clear all links are retained. No catalogue queries, pricing/filtering/sorting/pagination logic, business contracts, dependencies or other approved surfaces changed. No database, migration, production data, checkout, Auth, environment or cart persistence changes. Main remains `e336932e14b5ccd0719faaf2af4953f9d7c694b1`; both original stashes are intact. RD-3 has not begun.
- Verification: 22 focused tests passed across `catalogue-filter-section`, `catalogue-search` and `catalogue-pagination`; affected-file ESLint, `npx tsc --noEmit`, production build and diff whitespace checks passed. Repository-wide lint was run and remains blocked by the pre-existing `@next/next/no-assign-module-variable` error at `tests/muse-storefront-presentation.test.mjs:31`, plus three existing warnings in vendor/product-media files. The new test's same lint issue was corrected and affected-file lint rerun clean; unrelated files were not edited.
- Local production-browser checks at 1440px and 390px passed: all four collapsed initially, independent toggling/multiple open panels, Enter/Space and focus retention, hidden controls excluded from focus, live radio/custom price summaries, identical FormData before/after collapse, URL values after navigation, desktop/mobile submission, accurate chips and counts, and Clear all. Fashion + selected vendor + in-stock + NGN 10,000–50,000 returned 3 matching products; Clear all restored 11. No horizontal overflow or JavaScript exceptions observed. Reduced-motion transitions were effectively disabled (computed 0.01ms). Screenshots and browser reports are outside the repository at `C:\Users\Daniel\Documents\marketa-rd21-review`: `accordion-1440-collapsed.png`, `accordion-1440-expanded.png`, `accordion-390-collapsed.png`, `accordion-390-expanded.png`, and `accordion-390-selected-collapsed.png`.
- Git integration built READY Preview `dpl_Ew1s2CHNwUniigSuHsTHq7jyXyDu` for the source commit, exact URL `https://marketa-store-hg6tfupjy-aderemi-daniels-projects.vercel.app`, branch alias `https://marketa-store-git-redesign-muse-ea4727-aderemi-daniels-projects.vercel.app`. An authenticated catalogue read returned HTTP 200 with collapsed accordion headers and mounted filter inputs. Interactive screenshots/checks above use the local production build with real public catalogue data. The existing Preview variant purchase gate limitation recorded under RD-2 remains unchanged. Documentation matches this presentation batch; README and STOREFRONT_V2 functional contracts remain unchanged, with older visual/status statements superseded by these dated entries.

## RD-3 authentication and seller onboarding — 2026-12-23 (preview only)

- The owner accepted RD-2 and RD-2.1, including the catalogue, product details, vendor surfaces and collapsible filters. Continued from clean `c693807abe94556481409b7bd6de42d3f7e63ef5` on `redesign/muse-storefront`. RD-3 source commit is `7a4d79610906694cd01646e657c7412bf2eff37e`. Implementation is complete for visual review; this does not record owner visual approval of RD-3.
- Changed presentation: customer login/registration, forgot/reset and explicit recovery confirmation pages; Sell landing and application; scoped `muse-onboarding.css`; shared `MuseAuthShell`, reference market SVG scenes, password visibility input and exact-route `StorefrontChrome`; three illustrative seller-preview JPEGs extracted from the reference; focused onboarding tests and one recovery-test presentation mock. Normal navigation/footer source and root providers are unchanged. The chrome wrapper hides navigation/footer only on `/account/login`, `/account/register`, `/account/password/forgot`, `/account/password/reset` and `/account/auth/recovery/confirm`; cart infrastructure and root session providers remain mounted. Vendor/admin authentication and customer account security pages are outside the new styles.
- Muse presentation/copy retained: full-screen green brand panel, home wordmark/close link, awnings, three-stall scenes, paper background, pill auth navigation, rounded inputs and password controls; “Welcome back to the market.”, “One account. Every market.”, “Good to see you again. Your basket and wishlist are waiting.”, “Open your stall to the whole country.”, “Why sellers open a stall here”, “Ready to open your stall?” and the onboarding commercial-terms wording. Sell retains the storefront illustration, vendor-neutral storytelling, benefits, four steps, seller checklists, commercial note, FAQs, closing CTA and mobile CTA. Native FAQ disclosures work without prototype state. Existing vendor login navigation is retained. Seller hero light placement and button corners were compared directly with the reference while preserving the approved shared navigation.
- Existing contracts preserved: login normalization/errors/loading, fixed home or invited-seller onboarding redirects and checkout-login context; registration email/password/confirmation, six-character minimum, existing Supabase signUp call, email confirmation and `/account/profile?setup=1`; recovery origin authority, scanner-safe confirmation POST, session checks and shared-account reset handling. Registration names/phone remain in required profile setup. Application retains all ten controls: eight required text fields, optional experience and required acknowledgement; text category/location rules, original limits including 2,000-character descriptions, normalization, exact ten-argument `submit_vendor_application` payload, loading, duplicate/error/success feedback and approval/activation authority. Fields are visually grouped into Your store/About you, with actual product summary and experience retained. Source comparison confirmed login/registration/application handlers, application validation/limits/defaults and recovery URL builder unchanged.
- Reference deviations: no prototype auth/application simulation, demo notices or fictional success, Remember me behavior, registration marketing-consent/Terms checkbox, eight-character policy/strength scoring, application passwords or CAC field, new account provisioning, parcel tracking or delivery FAQ promises. Order copy describes available order/payment details rather than parcel tracking. Real registration/application fields and existing acknowledgement replace the incompatible prototype fields/terms; the application category remains its existing text control. No headline commission rate, free-selling promise, payout schedule, settlement guarantee, delivery service or new fulfilment capability is advertised. Actual financial policy/calculations remain unchanged.
- Verification: 53 focused tests passed (`muse-onboarding` and existing `account-password-recovery`); the eight onboarding tests were rerun after adding mismatched-password and category/location length/trim assertions, all passed. Affected-file ESLint, standalone `npx tsc --noEmit`, final production build and diff whitespace checks passed. RD-3 introduces no new lint issues. Existing repository-wide issues remain outside scope: `@next/next/no-assign-module-variable` at `tests/muse-storefront-presentation.test.mjs:31`; `<img>` warnings in `src/components/vendor/product-form.tsx:672` and `products-table.tsx:253`; unused variable warning in `tests/product-media.test.mjs:13`. No unrelated lint cleanup or comprehensive backend regression rerun.
- Browser evidence: actual Muse and implementation compared at 1440px and 390px, including sign-in/registration, seller landing and application. Required-field errors, password visibility, FAQ operation, real application field inventory, working route links and chrome exclusion were checked. No horizontal overflow or JavaScript exceptions observed. Home/catalogue retained normal chrome and no RD-3 class; catalogue's four accordion sections remained collapsed. Vendor/admin login had no RD-3 styles. Recovery confirmation retained its exact POST action. No real customer account, vendor application or recovery email was created/sent; provider/RPC outcomes use isolated mocks.
- Existing recovery limitation: both the unchanged local configuration and hosted Preview render the fail-closed “Password recovery is temporarily unavailable” state because an authoritative recovery site URL is not configured there. No environment file or Vercel environment setting was changed. The configured form's visual state was reviewed separately using a read-only static component fixture with mocked Supabase and a non-production `.test` callback prop; it does not submit or change recovery authority. Recovery success/error and reset/session scenarios are mocked tests, not live email/token transactions. Actual recovery availability in production was not re-audited in this frontend batch.
- Preview: Git integration built READY `dpl_8n4DvQaJ5G3qqiv5khoPsbBmBxWH` for the exact source SHA, `https://marketa-store-99owmb79w-aderemi-daniels-projects.vercel.app`, branch alias `https://marketa-store-git-redesign-muse-ea4727-aderemi-daniels-projects.vercel.app`. Authenticated reads of login, registration, recovery, Sell and application returned HTTP 200 with the intended chrome scoping. Screenshots/reports are outside the repository in `C:\Users\Daniel\Documents\marketa-rd3-review`: `app-{1440,390}-signin.png`, `app-{1440,390}-register.png`, `app-{1440,390}-recovery.png` (actual unavailable state), `fixture-{1440,390}-recovery.png` (static available-form fixture), and `finish-{1440,390}-{sell,apply}.png`. Reference captures and validation states are alongside them.
- Main remains `e336932e14b5ccd0719faaf2af4953f9d7c694b1`; production, both original stashes, database/migrations, backend/API/auth/session authority, cart/pricing/checkout/payments, financial snapshots and outbox are untouched. `design-reference/` remains excluded. RD-4 has not begun. Remaining redesign batches are RD-4 basket/checkout/customer-account styling and RD-5 remaining public pages/release verification. n8n remains excluded. Documentation matches this batch; README/STOREFRONT_V2 functional content is unchanged, with historical visual/status statements superseded by the dated RD entries.


### RD-3.1 seller application alignment and customer registration (2026-12-23)

- Checkpoint: continued clean `redesign/muse-storefront` from RD-3 `26667d4157ecfec45f0dec51fa044eda1fc92891`. Implementation is `e2bb69596a891aa57c2cbe17fe33f3f8bcfdded8`. This entry supersedes RD-3's registration/category/policy deviations. Both original stashes are preserved. `design-reference/` remains excluded. Main remains `e336932e14b5ccd0719faaf2af4953f9d7c694b1`; production is untouched.
- Seller application: Store name and Owner full name span the form; category/location and email/phone share desktop rows and stack below 640px. Restored the requested Muse labels, placeholders and contextual guidance. The native category dropdown uses every definition in `STORE_CATEGORIES` (`src/lib/storefront.ts`), including categories without published products, and submits the existing name string. Category icon, chevron, keyboard operation and selection retention are preserved. Inputs are 56px; compact textareas are 112px initially and remain vertically resizable. All original field limits, including 2,000 characters and the description counter, remain. Existing acknowledgement, application-first notice, vendor sign-in link and full-width green arrow button remain. Exact ten-argument `submit_vendor_application` submission, trim/required/location validation, loading, duplicate/error/success paths and approval/activation authority are unchanged.
- Registration: restored the desktop name/phone row, full-width email and password/confirmation row, with mobile stacking, original illustrations/brand panel/navigation, 52px inputs, visibility toggles, four strength bars and green arrow submit. Removed unsupported wishlist copy only in signup presentation. Sign-in, recovery, Sell landing and previous redesign pages are unchanged.
- Profile persistence: `customer-registration.ts` extracts the existing trim/required/120-character name/32-character phone rules for reuse by manual profile saves. Existing manual phone editing has no stricter format policy and remains unchanged. New registration additionally strips ordinary phone formatting, converts Nigerian domestic mobile numbers to international `+234` form, and validates explicit international numbers. Only validated `full_name` and `phone`, under versioned `marketa_customer_registration` metadata, accompany the existing Auth signup. No password or authorization fields enter this metadata.
- With an immediate session, the existing `/account/profile?setup=1` destination now initializes a missing profile. Without a session, no profile write occurs: the existing email-confirmation callback still exchanges its code and reaches that same setup route. The server route first verifies `auth.getUser()`; automatic initialization additionally requires confirmed email. `initialize-registration-profile.ts` uses only the cookie-bound authenticated client and existing owner-only RLS to insert `user_id` from the verified user, plus revalidated name/phone, then re-reads persisted state. Metadata is never an ownership or role authority. There is no upsert/update of an existing row: complete, incomplete, newer edited and concurrent profiles all take precedence over stale metadata. No privileged client, new RPC, schema/migration, trigger, RLS or hosted Auth configuration change is required or made.
- Setup redirects home only when the persisted profile meets the established validation. Missing/invalid metadata, old or incomplete profiles and failed/interrupted initialization retain manual completion; read failures retain the existing retry error. Ordinary `/account/profile` editing stays available. Checkout's Account step, trusted identity verification, persisted profile completeness check, login return behavior, reviewed pricing, cart continuity and payment handling are untouched. Phone collection does not imply SMS verification.
- Password policy: registration alone now enforces eight characters in the application. Local Auth configuration still states six; hosted minimum was not independently verified and was not changed. Existing sign-in accepts existing credentials. Password setup/reset already enforce eight in the application and are unchanged. Local strength guidance considers length, distinct characters and common/repeated/predictable patterns; it has neutral, Weak, Fair, Good and Strong text plus four colored bars, without composition requirements or external scoring calls. Passwords are not logged, analyzed remotely or persisted outside existing Auth submission.
- Reference deviations are deliberate: retain Marketa's product-summary/experience fields, original 2,000-character limits/review acknowledgement and factual account-creation notice; omit prototype CAC, seller passwords, simulation and preview badges. Signup marketing consent/legal agreement is deferred to RD-5 because approved Terms/Privacy content and working routes are absent. No invented delivery-update promise or wishlist capability is added; phone guidance explains supported number formats. No new backend authority is outstanding for this implementation.
- Verification: 64 focused tests passed together (`customer-registration`, `muse-onboarding`, `account-password-recovery`). Isolated tests execute signup with/without session, input/phone normalization, confirmation/minimum/mismatch/error/loading contracts, validated owner inserts, missing/unconfirmed metadata, failed reads/inserts/interruption/retry, concurrent creation, stale metadata protection, actual setup-page redirects/fallback/edit mode, category/location/consent/payload and recovery protection. Provider/RPC/profile outcomes are mocks, not live email/database transactions. No real registration, application, recovery email or payment was initiated.
- Actual browser verification compared Muse and the production build at 1440px and 390px: requested rows/full-width fields/mobile stacking, all 12 category choices, keyboard category selection and retention after validation, required errors, password visibility, neutral/all four strength states, input/textarea dimensions and no horizontal overflow or JavaScript exceptions. Chrome was used after Edge automation startup failed. Screenshots and reports are outside Git in `C:\Users\Daniel\Documents\marketa-rd31-review`: `app-{1440,390}-{register,apply}.png`, `app-{1440,390}-category-expanded.png`, `password-states-{desktop,mobile}.png`; original reference and individual strength/validation captures are alongside them.
- Quality gates: affected-file ESLint, standalone `npx tsc --noEmit`, production `npm run build` (system CA enabled for fonts) and `git diff --check` passed. No new lint issues. Previously documented unrelated repository lint issues remain unchanged; no comprehensive backend/payment/variant regression was rerun. Existing preview password-recovery configuration limitation from RD-3 remains unchanged.
- Preview deployment: implementation preview `dpl_41uRsG4n5nfWKRZ7YBHy4oaUg2Vd`, `https://marketa-store-99vl5tjxx-aderemi-daniels-projects.vercel.app`, source `e2bb69596a891aa57c2cbe17fe33f3f8bcfdded8`, READY with the exact intended source SHA verified. Authenticated preview reads of registration and application returned HTTP 200 with the new fields and controls. A following handoff-only commit carries identical application code. Branch alias: `https://marketa-store-git-redesign-muse-ea4727-aderemi-daniels-projects.vercel.app`. No promotion, production environment change, hosted Auth change or production-branch configuration change.
- Documentation: this handoff and the canonical customer-profile section of `STOREFRONT_V2.md` describe the new behavior. README has no conflicting field/policy description and needs no update. Older dated batch statements remain historical. Remaining work: RD-4 basket/checkout/customer-account styling and RD-5 remaining public pages/release verification (including real approved legal destinations). RD-4 has not begun; n8n remains excluded.

### RD-4 basket, checkout and customer account presentation (2026-12-24)

- Checkpoint: continued `redesign/muse-storefront` from clean RD-3.1 `f8207b5a2101bdceb3e398dba631dadcfbff24e3`. The owner approved RD-3 and RD-3.1 subject to the alignment corrections below. Main remains `e336932e14b5ccd0719faaf2af4953f9d7c694b1`; production, both original stashes and the accepted migration history (45) are unchanged. `design-reference/` remains locally excluded and untracked. No dependency, environment, database, RPC, Edge Function, Auth configuration, production-data or payment-authority change is included.
- Minor RD-3 corrections: removed the permanent registration phone helper above the input while retaining its placeholder, validation/error association, normalization, persistence and password-strength behavior. Seller phone guidance now follows the input. At 1440px, registration name/phone share y=268.14px, seller category/location y=559.77px and seller email/phone y=1258.95px. Both forms stack at 390px without horizontal overflow. No real signup, application or customer-profile write was performed; RD-3.1's live registration/profile-initialization validation limitation remains open.
- Basket: Muse surface header/footer, actual item count, seller grouping, thumbnails, exact variant labels, compact quantity controls/removal, effective unit prices, line/seller/combined subtotals, empty-state copy and existing checkout/recovery/continue actions. Persisted cart snapshots do not contain seller names: a bounded, cancellable read of the existing public product/vendor projections supplies display metadata only. The query depends on stable product IDs, so quantity changes do not repeat it. Missing seller metadata retains separate unresolved-product groups and never changes payment eligibility or invents seller identity. Original line objects and `cartLineId`/`product_variant_id` identities remain intact. Seller totals use existing cart money helpers; the cart store, persistence format, reconciliation and notices are unchanged.
- Checkout: scoped Muse green scalloped header, Account/Delivery/Summary indicators and copy, read-only verified-owner profile display, saved/default/manual addresses, existing city/state validation, grouped reviewed items, original total and secured Paystack action. Change address, Edit basket and Back use the existing guarded step/close paths. Account display reads the verified user's own persisted profile and identifies confirmed email only; phone collection is not SMS verification. On mobile, the bottom panel fits 390x844 with a fixed action footer and independently scrolling body. Portal fonts, radius tokens, overlay, close controls and focus styles are scoped to RD-4. Existing notices, recovery and disabled/loading states remain available.
- Financial/security preservation: named cart actions, checkout lifecycle/payment/recovery/address handlers and payment-result verification/cleanup functions compare unchanged against the starting commit (ignoring whitespace). The reviewed summary uses immutable unit/line amounts and the original combined total; seller totals only sum already-reviewed integer-kobo subtotals. Auth entry/profile fallback, ownership/account separation, automatic reconciliation, stale-price rejection, no automatic payment retry, attempt snapshots, saved recovery, cross-tab/continuity protections and confirmed-payment cleanup authority remain in their existing modules. Nothing clears the basket on Pay. No live payment or order was initiated.
- Account/payment result: the existing overview, profile editor, address book and order history now share Muse typography, panels, forms, status colors and navigation among existing routes. Existing order details remain inline; no order-detail route, tracking or payment-resume action was added. The existing payment-result shell now uses Muse styling around its actual verifying, confirmed, processing and uncertain states; URL parameters alone still cannot authorize success or cart cleanup. Vendor/admin dashboards and previously approved storefront/auth/Sell presentation are unchanged beyond the requested field corrections.
- Preview capability inspection: no environment values were decrypted or changed. `CUSTOMER_VARIANT_CART_ENABLED` and `CUSTOMER_VARIANT_CHECKOUT_ENABLED` remain Production-only; there are no branch-specific overrides. Preview shares the production Supabase/payment configuration, so variant checkout visual verification used an external isolated fixture with the capability prop enabled and external submissions blocked, as authorized by RD-4. Preview variant purchasing remains disabled. No shared secret or production setting was changed.
- Reference comparison: actual Muse and actual-component captures were inspected at 1440px and 390px. Retained supported headings, stage copy, controls, vendor organization, pricing, addresses, scallops, rounded panels, typography and responsive layouts. Omitted prototype mock data/Auth/cart/Paystack, simulated-success language, preview-account badges, claims that collected phone is verified, invented price-check timestamps, delivery charges/ETAs, discounts and tracking. Existing truthful recovery, price/availability and account-contact notices remain even where the prototype has no equivalent. Account pages extend Muse consistently because the standalone reference does not fully design them.
- Focused verification: 187 tests pass together across `muse-commerce`, `vp-e3-cart`, `vp-e4c-reviewed-checkout`, `vp-f2c-cart-continuity`, `cart-checkout-boundary`, `customer-registration` and `muse-onboarding`. These execute ordinary/Basic/Universal identities, reviewed pricing, reconciliation, stock, persistence/continuity, account/profile fallback, recovery/submission guards and payment cleanup with isolated dependencies. The separate order-history suite has 24 passing functional tests and one pre-existing frozen backend-checksum failure: both starting and current `handle-checkout/index.ts` hash to `c7df456d2e741d98e559a7327b95bed440b9c896e6d55aec2b02073aa7fbb53a`, while its historical assertion expects `89df81715c8514a8e409a8544b4641dac96151b9e37a7fdc2abb8bb5e4cef9d2`. The backend and frozen assertion were not changed to hide that baseline mismatch.
- Browser evidence: actual local registration/application pages were checked at both widths. Isolated browser fixtures render the real components and handlers with synthetic ordinary/Basic/Universal lines, two sellers, customer/address/order data and mocked payment statuses; all external submissions are blocked. Group totals are 2,500 + 6,250 = 8,750 naira; exact identities, quantity/removal, close/reopen, Back to basket, default/manual address, validation, step navigation, pending/confirmed/uncertain results, and protected cleanup were exercised. Dialog focus remains inside after keyboard navigation, footer/body scrolling works, and checked pages have no horizontal overflow or JavaScript exceptions. These are not live authenticated database/payment transactions. Accepted VP-F7 live limitations remain unchanged.
- Limited performance investigation: inspected affected component subscriptions and recorded browser Event Timing for drawer/quantity/checkout/step/form interactions. Rendering/presentation contributes to slower local development samples; these artificial timings are not field INP and do not establish an icon as the cause. Stable-ID seller reads avoid redundant quantity-triggered requests; no speculative store/state-machine or SVG optimization was introduced. Real-user INP remains a release observation, without a production-performance guarantee.
- Evidence is outside Git in `C:\Users\Daniel\Documents\marketa-rd4-review`: `reference-{1440,390}-*.png`, `isolated-{1440,390}-*.png`, final `checkout-only-{1440,390}-*.png`, `alignment-only-{1440,390}-{register,apply}.png`, JSON browser/contract reports and focused-test/build logs. Authenticated/account/order/payment screenshots use the isolated data described above. Quality/deployment completion is recorded below after the final gates.
- Remaining scope: RD-5 public pages/release verification, including legal destinations and the previously documented unrelated repository-wide lint limitations. RD-5 has not begun. Delivery pricing, fulfilment/tracking, payout automation and new recovery remain separate workstreams. n8n remains excluded. README and STOREFRONT_V2 canonical functional descriptions need no change; this dated entry supersedes their historical redesign checkpoint statements.
- Final local gates: affected-file ESLint, standalone `npx tsc --noEmit`, production `npm run build` with system CA enabled, and `git diff --check` passed. The built server returned HTTP 200 for registration, seller application, catalogue and payment-result pages. Automatic execution review rejected restarting headless Chrome with only "blocked by policy" as its reason, so an additional production-build browser repeat was not run. The completed browser screenshots/checks above use actual local development pages and isolated real-component fixtures; they are not production-build or live authenticated screenshots. Recorded local Event Timing ranges were 40-400ms desktop and 32-256ms mobile under development/automation load; no production INP conclusion follows. No newly introduced lint issue was found.
- Deployment/status: RD-4 implementation `5dc6c04509315ae42bd87818964177b8a5fb2da4` is pushed. Vercel deployment `dpl_7BpaH28AAHxvAsDZ7aFiz5ZRUvu3`, `https://marketa-store-4kgpnid5m-aderemi-daniels-projects.vercel.app`, is READY with that exact source SHA and Preview target (no production promotion). Protected reads of registration, seller application, catalogue and payment result returned HTTP 200. Branch alias: `https://marketa-store-git-redesign-muse-ea4727-aderemi-daniels-projects.vercel.app`. A following handoff-only commit carries identical application code; its exact READY identity is checked in the final batch report. RD-4 is implemented and awaiting owner visual review. Review gallery: `C:\Users\Daniel\Documents\marketa-rd4-review\screenshots.html` contains all ten requested desktop/mobile pairs plus manual-address, summary-top, profile/address and uncertain-payment states. Documentation matches this implementation; earlier dated checkpoints remain historical.

### RD-4 dedicated basket page correction (2026-12-24)

- Continued from clean `redesign/muse-storefront` at `cb4a2b4`. The storefront basket now has a dedicated `/cart` route with the existing navigation and footer. The basket icon links there on desktop and mobile with its live hydrated count. The page reuses the existing cart store, seller display grouping, price refresh/reconciliation, exact option labels, quantity and removal actions, and checkout/recovery modal. The drawer component and its scoped styles were removed. The page uses natural scrolling, vendor sections, a desktop sticky order summary, and a mobile summary after all products. Unresolved seller metadata is labeled unavailable rather than counted as a known seller.
- Checkout still uses the existing reviewed modal, account/profile and saved-address checks, recovery, Paystack destination guard, and confirmed-payment cleanup. Returning or closing the modal leaves the basket page mounted. Checkout-origin login and profile completion now return to `/cart`. No cart persistence format, payment logic, schema, migration, RPC, Edge Function, production data, or capability setting changed. The repository still contains 45 canonical migration files ending `20261222142530_reactivate_vendor_variant_price_writer.sql`; the previous handoff's applied-migration status was not independently rechecked in this presentation-only batch.
- Layering: the sticky storefront header remains at z-index 60; only the checkout dialog backdrop and panel use z-index 70 in their body portal. In isolated browser runs the modal header and close control remained visible, the backdrop covered the header, and body scrolling was locked while the modal was open. Shared Muse display/body font classes now reach the portaled checkout dialog through the cart route.
- Isolated visual checks rendered the actual basket, navigation, footer and checkout components with synthetic ordinary, Basic and Universal lines, two sellers, and blocked external submissions. At 1440px and 390px, empty and populated baskets, 15-line natural scrolling, quantity plus/minus, removal, seller subtotals (₦2,500 and ₦6,250), combined subtotal (₦8,750), checkout open/close, and no horizontal overflow passed with no browser exceptions. Synthetic long-basket clones had no public seller metadata; the page kept those groups separate and displayed vendor count unavailable. Desktop/mobile screenshots and JSON reports are outside Git in `C:\Users\Daniel\Documents\marketa-rd4-cart-review`. A local actual-route smoke followed the basket icon from `/products` to `/cart` and found no drawer; the route returned HTTP 200. Local catalogue data loading also exposed the host's certificate-chain error without `--use-system-ca`; no production product was mutated.
- Final focused basket/page tests: 89/89 pass. A broader 253-test cart/checkout run had 252 passes and one pre-existing frozen SHA-256 assertion for unchanged migration `20261208202113_add_trusted_checkout_reviewed_price_protection.sql` (actual `fceb3efe…`, historical expected `60558443…`). Affected-file ESLint, TypeScript and the final production `npm run build` passed; the build required the host's `--use-system-ca` setting. No payment was initiated. `README.md` and `STOREFRONT_V2.md` now describe the dedicated basket route; older dated rollout/checkpoint sections remain historical. RD-5 has not begun.
- Deployment: application commit `3eb835a3c1237f9df3e52e3a4433542287c06539` was pushed to `origin/redesign/muse-storefront`. Vercel Preview deployment `dpl_7ypA2W59fVmGCDn2QzyNffLRrDSj` reached READY from that exact SHA at `https://marketa-store-4cd6aajj2-aderemi-daniels-projects.vercel.app`; its branch alias is `https://marketa-store-git-redesign-muse-ea4727-aderemi-daniels-projects.vercel.app`. Authenticated retrieval of the exact deployment's `/cart` route returned HTTP 200 and the basket title. Main and production were not changed. A following handoff-only commit carries identical application code.

### RD-4.1 customer account and authenticated navigation (2026-12-26)

- Continued on `redesign/muse-storefront` from `6585da4`, using the revised 25 December Muse account prototype as visual reference. Main, production, both original stashes and `design-reference/` are untouched. No schema, migration, RPC, Edge Function, RLS, financial, payment, production-data or configuration change is included.
- Navbar identity now reads only the current authenticated user's `customer_profiles.full_name`, deriving the first name for display without changing stored data or using email. Missing names display `My account`; session transitions clear stale names before loading another profile. The signed-in dropdown has only Your account and Sign out; the signed-out dropdown has only Sign in and Create account. Existing Products, Sell and other public destinations remain in main navigation or footer.
- Successful customer sign-in shows the Muse green market panel, checkmark, personalized welcome, supporting copy and continuation control only after the existing Supabase sign-in returns a user and session. Validated normal, checkout and account returns remain intact; unsafe `next` values fall back to the storefront. The original vendor-onboarding return still bypasses the welcome. No new authentication authority was introduced.
- `/account`, `/account/profile`, `/account/orders` and `/account/addresses` share the green illustrated desktop sidebar, identity block, breadcrumbs and mobile sticky tabs. The shared shell keeps server-side auth protection. The overview uses the current profile, actual email-confirmation state, all authorized order counts/recent orders, actual saved-address count and default address, with shortcuts and empty states. No mock customer facts appear in the application.
- Profile editing keeps the existing server action, validation, phone normalization and ownership checks. The new form has read-only email, icons, unsaved-change state, discard to last saved values, and success only after an actual save. Profile save refreshes the displayed navbar name. Existing registration and password setup/recovery routes remain in place; no new password feature was added.
- Order history loads every authorized order through the existing bounded owner-scoped loader, then performs search, existing-status filters and pagination over the complete loaded set. Expanded details use stored item snapshots and available public product metadata; the current customer projection does not expose historical shipping address, so none is shown. Payment resume, tracking, reorder, invoice, cancellation and returns remain outside this batch. `/account/orders/[id]` remains deferred.
- Address management retains its existing create/edit/delete/default server actions and checkout-address data flow. Forms and delete confirmation use the Muse dialogs. Cancel and opening another form clear stale validation; the first-address helper appears only for an empty address book. Both account navigation and navbar use the same confirmation dialog and existing sign-out action; the local basket is retained.
- Visual comparison and browser verification used the actual local Next routes with an isolated synthetic Supabase fixture at 1440px and 390px. Captures include signed-out and signed-in navigation, failed and successful sign-in, overview, profile, order list/details, address list/add/edit/delete, and sign-out confirmation. The fixture did not contact production customer, order or payment services. Screenshots and reports are outside Git under `C:\Users\Daniel\Documents\marketa-rd41-review`. This is mocked browser evidence, not a live authenticated production transaction.
- Focused checks: 133/133 tests passed across customer account presentation, order access, password setup/recovery, cart persistence and registration. Affected-file ESLint, standalone TypeScript, `git diff --check` and the final production `npm run build` passed; this host required `NODE_OPTIONS=--use-system-ca` for the font fetch. Actual-route isolated browser passes at both widths had zero runtime exceptions and no 390px account overview overflow. Additional isolated checks covered normal/checkout/account return paths, missing and long name handling, complete-set order pagination, successful and invalid profile saves, and address add/edit/delete/default. The synthetic fixture was adjusted to honor the existing address query limit, RPC and mutation response shapes; no live customer mutations or payments were made.
- Review gallery: `C:\Users\Daniel\Documents\marketa-rd41-review\screenshots.html`, with all requested 1440px/390px state pairs. Live authenticated Preview behavior and real account switching were not exercised because the Preview shares production-connected services; the code scopes reads to the current verified user and resets the visible identity on session events. Existing account ownership, recovery and basket regression suites passed, but no new live checkout or payment run was performed.
- Canonical customer-account descriptions in `README.md` and `STOREFRONT_V2.md` were updated. Earlier dated handoff checkpoints remain historical. The existing RD-3 live registration/profile initialization limitation and password-recovery Preview configuration limitation remain; RD-5 has not begun.

### RD-4.2 order detail and greeting correction (2026-12-26)

- Continued on `redesign/muse-storefront` from `893df9d`. Expanded customer order details use vendor IDs from the existing owner-scoped order projection to fetch only `vendors.id,name`; missing metadata is labeled unavailable. Green vendor headers, stored-snapshot vendor and line subtotals, existing option snapshots, available active-product names/images, and the order's stored delivery-address snapshot now appear inline. Payment method/outcome are unavailable in the authorized order projection and are not inferred from status. No RLS, migration, checkout, production data or private vendor projection changed.
- Navbar identity ignores duplicate initial-session events, retains a resolved greeting through ordinary navigation and same-user refresh, and uses a compact placeholder only before identity resolves. Sign-in and navbar share a first-name lookup keyed to the verified user ID in session storage, with in-flight request deduplication; sign-out clears that user's cache. Missing names still show `My account`, and switching users clears the previous greeting before loading the new one. Auth architecture and server authorization remain unchanged.
- Focused owner-projection/name tests passed (26/26); the directly relevant snapshot run had 70/72 passes, with its privileged-access assertion corrected by moving the vendor lookup into `order-data-server.ts` and then passing 1/1 on targeted rerun. Its remaining frozen checkout-handler SHA assertion expects `89df8171...` while the unchanged repository file hashes to `c7df456d...`; that mismatch predates this batch. Affected-file ESLint, standalone TypeScript, `git diff --check`, and the single final `npm run build` passed. A synthetic actual-route visual check at 1440px and 390px showed the vendor name, stored address, historical prices, stable greeting, no horizontal overflow and no browser exceptions. The fixture made no live customer/payment calls. Earlier RD-4.1 statements about the former order projection are historical. Canonical `README.md` and `STOREFRONT_V2.md` now match this implementation; earlier dated handoff sections remain historical.

### RD-5 About page and public presentation (2026-12-26)

- Continued from clean `redesign/muse-storefront` checkpoint `683b088`. `/about` is now an editorial Muse page with the approved sections, awning motif, responsive type, and working shop/sell links. The supplied location claim was corrected because vendor location is optional; the vendor-shipping claim was softened because the storefront does not guarantee a fulfilment method. The footer exposes About Marketa and retains only implemented destinations. Existing public catalogue, product and vendor loading states and their error/not-found pages share Muse presentation; retry and browse behaviour is preserved. No business logic, migration, auth, payment, production configuration or data changed.
- Affected-file ESLint, one standalone TypeScript check and one production `npm run build` passed. A simple local production-build visual check covered `/about` at desktop and a 390px mobile content viewport; the page and footer remained readable without visible horizontal clipping. Screenshots: `C:\Users\Daniel\Documents\marketa-rd5-about-desktop.png` and `C:\Users\Daniel\Documents\marketa-rd5-about-mobile.png`. The mobile capture uses a fixed-width iframe because headless Chrome's direct narrow-window capture rendered a wider CSS viewport. No functional regression suite, live authenticated/payment flow, production database check or historical hash reconciliation was run under the owner's RD-5 limits.
- `README.md` and `STOREFRONT_V2.md` now describe the current public About/footer presentation; earlier dated implementation notes remain historical. Standalone public privacy, terms and returns policy pages are absent, so no footer links to them were added. Historical test reconciliation and final release verification remain deferred until production approval. Main, production and both original stashes remain untouched.

## Final redesign release verification — 2026-12-26 (preview only)

- Started from clean `redesign/muse-storefront` at `a202502ed9bfb1674b73ba18b73307a6c0dbebb2`; both original stashes were present. `main` and `origin/main` were `e336932e14b5ccd0719faaf2af4953f9d7c694b1`. The live `marketa-store.vercel.app` alias remained on READY production deployment `dpl_C98ZrkPKJBbbp2CP9Do9fCkf7gtj` from `26728fc2ca75968fa789f98e10138960f49ef41d`; the intervening main changes are documentation only. No production promotion occurred.
- Reconciled stale test pins against the reviewed `3b081c4` release Git blobs and current files, which are byte-identical: migration `20261208202113` SHA-256 `fceb3efed3937a604001b97e5f46b134c0b725dd6a277058d321d33c93159a32` and `handle-checkout/index.ts` SHA-256 `c7df456d2e741d98e559a7327b95bed440b9c896e6d55aec2b02073aa7fbb53a`. The original migration pin preceded the approved VP-F5B pre-application CASE and catalog-assertion corrections; the original handler pin preceded the accepted VP-F5A.1 checkout pause gate. Migration-body MD5 tests now pin the documented corrected `485917ffd73f9c65c09a407b48d22887` predecessor and `6deaafa130934222bb382654f2b6c32b` successor. Only stale test expectations and harnesses changed; no migration, Edge Function, business logic, payment contract, or financial code changed.
- One full regression run reported 1,427 tests: 1,419 passed, seven failed, one skipped (optional legacy artifact). All seven failures were traced to the approved login, navigation, and migration corrections; focused reruns passed 30/31 followed by 4/4 for the final wording correction. The single repository-wide lint run found one test variable-name error and three existing warnings; the error was corrected and affected-file lint passed. Standalone TypeScript and one production `npm run build` passed (using the host's system CA). Full suite and repository-wide lint were not repeated after the targeted corrections.
- Read-only production checks found 45 applied migrations ending `20261222142530`, all required Vercel environment keys present, and exact `true` for Production `VENDOR_VARIANT_PRICE_WRITES_ENABLED` and `VARIANT_PUBLICATION_UI_ENABLED`. Vercel masks the exact values of Production `CUSTOMER_VARIANT_CART_ENABLED`, `CUSTOMER_VARIANT_CHECKOUT_ENABLED`, and `MARKETA_SITE_URL` through available read-only tools; verify their effective values and recovery origin before staging a production build. The customer flags are Production-only, so Preview does not demonstrate variant purchasing; Preview password recovery also lacks the production site-origin configuration. The owner previously confirmed production custom-domain auto-assignment Off, but the setting is not exposed by the read-only project API and must be reconfirmed before a main push.
- Existing VP-F7 deferred live vendor-price, customer-price-propagation, checkout/payment, recovery, and broader browser validation limits remain open; standalone public privacy, terms, and returns policies remain absent. `README.md` and `STOREFRONT_V2.md` match the current repository behavior and need no new functional edits. No production configuration, database row, payment, main branch, or stash was changed. Before release, confirm the masked production settings and domain assignment, stage the exact reviewed source as a production-target deployment without assigning the live domain, verify its public routes and gates, then promote deliberately. If a new storefront deployment must be withdrawn, reassign the prior READY production deployment while preserving the reviewed database and Edge contracts; do not reverse applied pricing migrations or replay payments.
