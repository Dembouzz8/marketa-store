# Marketa Storefront

Marketa is a premium multi-vendor marketplace storefront for Nigerian vendors. It lists active products from Supabase, lets shoppers filter categories, review a persisted multi-vendor basket at `/cart`, and submit checkout payloads to a Supabase Edge Function. The Muse public storefront includes an editorial About page at `/about`.

## Tech Stack

- Next.js App Router with TypeScript
- Tailwind CSS
- shadcn/ui components
- Supabase JavaScript client
- Supabase SSR auth helpers
- Zustand with persisted cart state
- Framer Motion animations
- lucide-react icons
- canvas-confetti for payment success feedback

## Current Variant Pricing Release

As of 2026-12-22, variant pricing implementation and production activation are
complete with the validation limits below. Supabase project
`jznuklvrhfivbdsxgiwv` has 45 applied migrations, ending with
`20261222142530_reactivate_vendor_variant_price_writer.sql`. The live
`marketa-store.vercel.app` alias serves production deployment
`dpl_C98ZrkPKJBbbp2CP9Do9fCkf7gtj` from release commit
`26728fc2ca75968fa789f98e10138960f49ef41d`. Earlier release and
disabled-feature statements below describe their dated checkpoints.

Each Basic or Universal variant combination may have its own optional
`price_override`; NULL inherits the product's base price. Public catalogue
cards show effective starting prices or ranges, and product details show the
selected combination's effective price. The cart rechecks stored prices and
reconciles changes inline without a separate price-acceptance control.
Authenticated checkout submits reviewed unit prices. The trusted database
constructor enforces reviewed prices for new orders, rechecks current effective
prices, and retains immutable financial and variant snapshots. Matching
historical attempts can replay their stored totals without repricing.

The vendor editor is enabled by Production
`VENDOR_VARIANT_PRICE_WRITES_ENABLED=true`. Only `authenticated` has EXECUTE
on `public.update_vendor_product_variant_price(uuid,numeric,numeric)`;
the function requires an active vendor owning the combination, validates the
price, and uses compare-and-set against the expected override. Application
roles have no direct variant price table-write permission. On a security or
integrity failure, apply a forward migration revoking the writer's
`authenticated` grant, set the Production capability to `false`, and
verify the effective live deployment is contained. Preserve legitimate price
overrides and keep compatible customer checkout operational; do not reverse
the six pricing migrations or restore incompatible checkout code.

Live Basic and Universal price edits, the authenticated vendor editor display,
customer price propagation after a live edit, real payment initialization and
settlement, and initialized-attempt recovery remain unverified in production
by owner acceptance. Earlier browser scenarios and full-system backup recovery
also retain the limits recorded in [CODEX_HANDOFF.md](docs/CODEX_HANDOFF.md).
This release does not complete payout hardening, n8n delivery and scheduler
work, or deferred order operations. The storefront redesign is awaiting
production approval. See
[STOREFRONT_V2.md](STOREFRONT_V2.md) for the feature contract.

## Getting Started

Install dependencies:

```bash
npm install
```

Create `.env.local` in the project root:

```bash
NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
NEXT_PUBLIC_CHECKOUT_WEBHOOK_URL=https://your-project.supabase.co/functions/v1/handle-checkout
MARKETA_SITE_URL=https://your-explicit-development-origin.example
```

Run the development server:

```bash
npm run dev
```

Build for production:

```bash
npm run build
```

## Environment Variables

- `NEXT_PUBLIC_SUPABASE_URL`: Find this in Supabase under Project Settings > API > Project URL.
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`: Find this in Supabase under Project Settings > API > Project API keys > anon public.
- `NEXT_PUBLIC_CHECKOUT_WEBHOOK_URL`: Use the public URL of the Supabase
  `handle-checkout` Edge Function. That function validates the current order
  data, creates the pending order, initializes the Paystack transaction, and
  returns `authorization_url`.
- `MARKETA_SITE_URL`: Required server-only authoritative origin used to build
  password-recovery redirects. The current production value is the temporary
  Vercel origin `https://marketa-store.vercel.app`. For local or development
  use, set an explicitly chosen HTTPS origin appropriate to that environment
  and configure the corresponding Supabase Auth URLs. The application does not
  infer this value from request or forwarded-host data and fails closed when
  the value is missing or invalid.
- `VENDOR_VARIANT_PRICE_WRITES_ENABLED`: Server-only vendor edit capability.
  Exact `true` exposes the Basic and Universal price controls; any other value
  hides them. Database EXECUTE grants remain the authorization boundary.

Configure Paystack's webhook URL to point to the Supabase
`paystack-webhook` Edge Function. That webhook and the database finalization
authority confirm Paystack payment events and create the durable paid-order
outbox event atomically. Notification delivery is a separate authority and
cannot roll back or block completed financial finalization.

Deploy the public `payment-status` Edge Function with JWT verification
disabled. It is a payment verification/status surface that performs a
read-only lookup using an exact order ID and payment reference and never
returns private order data. Purchase initialization remains authenticated and
is handled separately by `handle-checkout`. Production deployments should add
distributed rate limiting at the platform or gateway layer; this repository
does not include suitable shared rate-limit infrastructure, and an in-memory
Edge Function limiter would not be reliable.

## Paid-Order Notification Operations

Marketa now owns the critical paid-order notification path:

`Paystack/webhook/finalizer -> paid_order outbox -> Marketa dispatcher`
`-> notification delivery ledger -> direct transactional provider`

The durable parent outbox, atomic producer, child delivery ledger,
provider-neutral dispatcher, attempt-scoped provider idempotency, direct
Resend adapter, customer and vendor renderers, bounded provider timeout,
conservative provider outcome classification, processing budget, and focused
tests are complete.

Runtime readiness is partially complete. `dispatch-paid-order-outbox` is
deployed and active with `verify_jwt=false`; it authenticates internally with
`MARKETA_DISPATCHER_SECRET`. Method, authentication, and provider-disabled
gates were proven without claiming work. Two paid-order parents remain pending
while dispatcher scheduling is paused, and `notification_deliveries` remains
empty. The second parent was created by the controlled Ops 4 production
purchase proof.

Real notification delivery is paused with reason
`VERIFIED_SENDING_DOMAIN_REQUIRED`. `RESEND_API_KEY` and
`MARKETA_EMAIL_FROM` are intentionally absent from the dispatcher runtime.
The Resend default/test sender is not a production identity, and
`dantesportsacademy.com` must not be used because Marketa does not control its
DNS. A future sender must use a Marketa-controlled domain verified in Resend.

The old direct n8n compatibility call remains in `paystack-webhook` until the
replacement path completes a controlled production delivery. Do not remove it
before Ops 3D. Resume notification operations in this exact order:

`3C1D-S sender enablement -> 3C1E controlled first production dispatch`
`-> 3C2 scheduler -> 3D remove the old n8n notification call`
`-> 3E failure/retry/idempotency operational proof -> Ops 3 complete`

Do not begin 3C2 or 3D before successful 3C1E, and never delete or manually
mark pending outbox events delivered because provider delivery is paused.
This sender-domain blocker does not block checkout, payment finalization,
orders, fulfilment, reconciliation, refunds, fraud controls, admin operations,
payout hardening, vendor operations, or other work that does not require
outbound customer/vendor notification.

## Paid-Order Stock Integrity

**Ops 4 — Paid Order Stock Integrity is COMPLETE in production.** Ops 4A
completed the read-only stock audit, Ops 4B completed the atomic design, and
Ops 4C integrated authoritative stock consumption into
`finalize_paystack_paid_order` through migration
`20261007135410_add_atomic_paid_order_stock_finalization.sql`.

Initial disposable runtime validation found invalid schema-qualified
multi-array `UNNEST` usage. The corrected implementation uses paired
`ROWS FROM` expansion. Production now has finalizer normalized body hash
`7d381e91b5fe6585d4d5e60c4d7f6cc8`; the contained legacy
`decrement_stock` definition remains unchanged at
`0094f1ea6602edbfe18ac8f9619677b8`.

The finalizer aggregates order-item quantities by product, locks products with
`FOR UPDATE` in deterministic product UUID order, and consumes stock in the
same transaction as payment completion, seller credits, order confirmation,
and the `paid_order` outbox event. Replay and guarded downstream failures do
not consume stock twice or leave partial financial effects. Insufficient stock
returns non-retryable `RECONCILIATION_REQUIRED`; an unavailable product also
reconciles safely. Valid legacy pending orders consume stock exactly once.
Product and vendor activation state is not a paid-time stock gate.

The controlled production purchase proof bought quantity `1`, reduced
aggregate stock from `278` to `277`, confirmed the order, completed the
successful version-2 payment and payment event with outcome `FINALIZED`, and
created exactly one `paid_order` outbox event. No product had negative stock.

Genuine two-session last-unit, overlapping-product, delete-race, and `NOWAIT`
tests remain **deferred validation** because independent disposable PostgreSQL
sessions were unavailable. This does not block the completed Ops 4 scope and
must not be described as proven concurrency. Ops 4 does not add stock
reservation or an artificial low-stock cutoff. Reservation may be considered
later if paid-but-out-of-stock cases become operationally meaningful. Vendor
stale absolute stock overwrites remain a separate future inventory-hardening
item. Ops 3 communications remains paused and separate.

## Customer Experience and Checkout

The homepage, catalogue, product details, public vendor storefronts and cart
are available without signing in. Purchase requires a Supabase Auth customer
account: signed-out checkout redirects to `/account/login?checkout=1`, which
supports both sign-in and account creation.

Customer account routes include `/account`, `/account/login`,
`/account/register`, `/account/profile`, `/account/orders`,
`/account/addresses`, `/account/auth/callback`, shared password setup and
shared password recovery. Registration uses email and password. Checkout
identity is not accepted from browser form fields: email comes from the
verified Auth user, while required full name and phone values come from the
separate `public.customer_profiles` table.

The customer account uses a shared responsive layout for overview, profile,
orders and saved addresses. The navbar greeting and successful sign-in welcome
derive the first name from the current authenticated customer's profile, with
`My account` and a generic welcome when no usable name is present. The account
dropdown contains only account/sign-out actions when signed in and sign-in/
registration actions when signed out. Sign-in continuation keeps validated
storefront, checkout and requested account destinations.

Authenticated checkout sends a Bearer access token plus a checkout attempt,
product IDs, selected variant IDs where applicable, quantities, reviewed unit
prices, and a shipping-address snapshot.
`handle-checkout` verifies the user and stores the verified Auth UUID in
`orders.customer_id`; customer order history at `/account/orders` is filtered
to that owner. Historical orders with `customer_id = NULL` remain unowned and
are not claimed by email. The account order-history page loads the authorized
dataset in bounded pages and offers client-side search, status filters,
pagination and expandable details from stored order-item snapshots. A separate
customer order-detail route at `/account/orders/[id]` remains deferred.
Expanded details resolve vendor business names only for vendors present on the
customer's authorized orders and show historical vendor/line subtotals and the
order's stored shipping address when available. Payment method/outcome and
unavailable historical product metadata are not invented.

Customers manage saved addresses at `/account/addresses`, including create,
edit, delete and default selection, with at most one default address. Checkout
can copy a saved address into its shipping snapshot or accept a manual address;
it does not send the saved-address ID or save addresses during checkout.
`customer_addresses` remains mutable convenience data, whereas
`orders.shipping_address` is an immutable historical snapshot with no foreign
key to a saved address. Editing or deleting a saved address therefore does not
change an existing order.

The persisted cart is retained through payment initialization, redirect,
abandonment, and pending, failed or unknown verification. After trusted
payment confirmation, the matching pending checkout clears the cart only when
the current cart fingerprint still matches the purchased cart, preserving
changed carts and unrelated or newly added items.

Customer account UX is separate from the vendor login and dashboard. A
customer session by itself does not grant vendor dashboard access.

### Shared customer and seller identity

Marketa uses one Supabase Auth identity for customer and seller access. An
Auth user may own a vendor without creating a second Auth user, and the
password belongs to that shared Marketa account.

After an invited seller explicitly finalizes enrollment, a seller who does
not already know a password is automatically routed to
`/account/security/password`. Password setup uses the browser session and
`auth.updateUser({ password })`; it does not use service-role or Auth Admin
authority. Existing customers whose confirmed email is reused keep their
existing identity and password and may skip password setup.

Both `/account/login` and `/vendor/login` link to the shared public recovery
page at `/account/password/forgot`. The scanner-safe recovery flow stores the
email token briefly in a recovery-specific HttpOnly, `SameSite=Lax` cookie,
removes it from the URL, and waits for an explicit POST from the token-free
confirmation page before calling
`verifyOtp({ token_hash, type: "recovery" })`. The protected reset page updates
the shared password with `auth.updateUser({ password })`. Recovery responses
do not disclose whether an account exists or expose raw provider errors.

## Public Vendors and Seller Applications

- `/vendors` lists active sellers from the `public_active_vendors` view.
- `/vendors/[id]` shows the public vendor profile and that vendor's active
  products. Public storefront code does not read private `vendors` fields.
- The public projection contains only `id`, `name`, `slug`, `description`,
  `main_category`, `location`, `shipping_info`, `return_info`, and the derived
  `is_verified` value.
- Verification is controlled separately through `vendor_verifications`.
- `/sell-with-us/apply` submits prospective-seller information through the
  `submit_vendor_application` RPC. The underlying `vendor_applications` table
  is private to direct public, anonymous, and authenticated access.
- An application submission does not create an Auth user, vendor row, or
  dashboard access. Authorized admins can sign in at `/admin/login`, list
  applications at `/admin/vendor-applications`, view application details, and
  start review, approve, or reject. Admin membership is checked privately on
  the server, and reviewer identity comes from the authenticated admin session.
- Approval leaves `status = approved` and `provisioning_status = not_started`.
  It does not itself create an Auth identity or vendor and does not activate or
  verify a vendor.
- Provisioning initiation is deployed and production validated. An authorized
  admin starts enrollment; the server resolves or invites the application
  email, records the Auth UUID, and stops at `awaiting_enrollment`.
- Invite acceptance is scanner-safe and requires an explicit POST from a
  token-free confirmation page. Invitation acceptance establishes the shared
  Auth session but does not create the vendor.
- Seller-owned finalization requires explicit action by the authenticated
  owner. The server derives the Auth UUID and confirmed normalized email,
  derives the application without trusting a client application ID, and calls
  the existing privileged database finalization authority.
- Successful finalization links the application and creates an inactive
  vendor with `provisioning_status = provisioned`. It does not activate or
  verify the vendor and creates no `vendor_verifications` row.
- Shared password setup and customer/seller password recovery were production
  validated. Seller activation was subsequently implemented and production
  validated through the protected admin application-detail flow. Activation
  remains separate from verification and does not create a
  `vendor_verifications` row.

Vendor logo support remains a deferred enhancement. The real product-image
production smoke test is also intentionally deferred until there is an actual
product/image the project owner wants to use. Paid-order outbox redesign is
complete through the provider-disabled dispatcher runtime checkpoint described
above; real delivery remains paused only on verified sender readiness.

## Vendor Portal

The vendor dashboard is available at `/vendor/login`. Authenticated vendor
owners are redirected to `/vendor/dashboard`, while unauthenticated visitors
are sent to the login page.

The intended new-seller journey is:

`application -> approval -> enrollment invitation -> explicit invite`
`confirmation -> onboarding -> seller-account finalization -> password setup`
`-> seller dashboard -> separate admin activation`

The finalization step creates the vendor inactive. An authorized admin may
subsequently activate the approved and provisioned seller through the protected
application-detail page. Activation and verification remain separate
administrative stages; verification is not required for activation.

### Seller activation and product boundaries

Seller activation authority is implemented and production validated. Inactive
sellers retain dashboard, settings, orders, payouts, and read-only access to
their own product history, but cannot create, edit, delete, change stock, or
toggle product status. Active sellers can manage their own products, and new
products are inactive drafts by default.

Public product visibility requires both `products.is_active = true` and an
active owning vendor. Own-product reads remain independent of seller
activation, sellers cannot update `vendors.is_active`, and the visibility and
mutation rules are enforced at the database boundary.

The public `product-images` bucket keeps its 5 MiB limit and JPEG, PNG, and
WebP allow-list. Authenticated active sellers may read and insert only beneath
their own vendor UUID folder; seller UPDATE and DELETE access is not granted.
Application-generated names use
`<vendorId>/<crypto.randomUUID()>.<mime-derived-extension>`. Because the bucket
is public, an exact known public object URL remains fetchable independently of
product or vendor listing visibility.

### Product variants

Product Variants Batch 2B2 is deployed to production. Active sellers can
configure eligible inactive drafts with size-only, colour-only, or combined
size-and-colour variants; add, relabel, update stock for, and remove variant
combinations; and receive controlled feedback when optimistic stock-version
checks detect a concurrent update. Existing ordinary-product creation,
editing, activation, and deletion remain available.

The production database applies
`20261026164616_restrict_variant_parent_product_deletion.sql`. Its restrictive
DELETE policy works with the existing active-owner policy so authenticated
sellers cannot delete variant-parent products, including unused drafts,
while eligible ordinary products retain their existing delete path.

At the Batch 2B2 checkpoint, variant parents were draft-only. Customer-facing
size or colour selection, variant-parent publication, variant-specific
purchases, and variant-aware cart, checkout, order, and payment processing
were deferred to later batches.

Universal Product Variants Batches 2C-B1 and 2C-B2 are deployed to the
production database. B1 provides the canonical category, option-definition,
unit, sizing-system, template, axis, value, combination-identity, and draft
integrity foundation. B2 provides the secure vendor RPC contracts for managing
that foundation while preserving the legacy size/colour paths.

**Batch 2C-B3 is deployed.** The product editor integrates canonical category
selection and a universal option manager with category templates, up to three
axes, units and sizing systems, option values, explicit combinations, draft
variant stock management, and optimistic stock-version conflict protection
through the B2 RPCs. Legacy size-only, colour-only, and size-and-colour
management remains compatible. Authenticated disposable browser validation
passed and its fixtures were removed. The final corrected B3 run passed 39
focused tests; an earlier run passed 712 repository tests and the production
build.

**Batch 2C-C1 architecture reconciliation is complete. Batch 2C-C2 is deployed
to production** through
`20261103084943_add_generalized_order_item_variant_snapshot.sql`. C2 adds
versioned JSONB option snapshots, strict immutable validation, a composite
variant ownership foreign key, generalized order-item identity constraints,
and historical snapshot immutability. Production installation and read-only
verification passed.

The project owner explicitly waived a fresh C2 production backup and accepted
the resulting recovery risk.

**Batch 2C-C3 atomic variant-aware payment finalization is deployed and
independently verified in production** through
`20261104092307_add_variant_aware_paid_order_finalization.sql`. The production
ledger contains 32 migrations through `20261104092307`; the installed finalizer
MD5 is `74a760039e13ce5ff09e3b9ef76d7c21`. The existing Paystack finalizer now
deducts `products.stock` for ordinary purchases and `product_variants.stock`
for variant purchases without reducing parent stock. Mixed orders, repeated
variant rows, and multi-vendor orders retain atomic stock mutation, order
confirmation, vendor credits, and paid-order outbox creation. Payment replay
remains idempotent. Service-role variant authority is limited to
`UPDATE(stock)`.

Disposable PostgreSQL validation covered real concurrency, insufficient stock,
replay, stock-version behavior, and financial rollback. One harness assertion
that expected identical diagnostic codes across every NULL-safety case did not
pass; the safe reconciliation and financial rollback behavior did. Production
deployment did not exercise a live payment. The owner explicitly waived a
fresh C3 production backup and accepted reduced recovery protection.

The unchanged purchase-insertion guard remained enabled. At the C3 checkpoint,
generic variants were draft-only; customer option selection, trusted variant
checkout, variant purchasing, and controlled publication were unavailable.
Their later activation is documented in the current release section above.

**Batch 2C-D2 trusted variant order construction is complete and installed in
production** through
`20261105084924_add_trusted_variant_order_construction.sql`. The production
ledger contains 33 migrations through `20261105084924`. Disposable PostgreSQL
validation covered security and ACL boundaries, replay, legacy and generalized
variant snapshots, mixed and multi-vendor orders, ordinary product/vendor/stock
concurrency, and atomic rollback. Production compatibility preflight and the
post-install read-only verification passed. The pre-D2 recovery checkpoint also
passed an application-database restore drill; it is not evidence of full
Supabase platform recovery.

`public.construct_trusted_checkout_order(...)` is an internal,
service-role-only authority for trusted server-side construction. It uses a
private, single-use order-item insertion authorization and creates immutable
variant snapshots. Construction does not deduct stock and does not mutate
payments, payment events, financial ledgers, or the paid-order outbox. The
accepted D4-1 checkout handler called this RPC for trusted order
construction. At that checkpoint, its gate still rejected variant-bearing
requests.

At the D2 checkpoint, variant parents and rows were draft-only under both
publication constraints. The two-session active-variant races were unverified
then; D5-1 later passed all eight concurrency races. Customer variant
purchasing was disabled at that checkpoint.

**Batch 2C-D3-A1 public product and variant projection is complete and
production-installed** through
`20261106105539_add_public_product_variant_projection.sql`. The production
ledger contained 34 migrations at that checkpoint through `20261106105539`. The installed
`public.public_storefront_products` view is an allowlisted, security-invoker,
security-barrier read surface. The hardened
`public.get_public_product_variant_projection(uuid)` RPC exposes only eligible
explicit combinations, has MD5 `eddab14949efe1400338ca7ee9688675`, and grants
execution only to `anon` and `authenticated` among application roles.

Disposable validation covered legacy and generalized option identities,
explicit-combination filtering, zero-stock behavior, and the rule that variant
availability never falls back to parent stock. All fixture changes rolled
back. Production installation preserved the C3 private-table ACL matrix and
existing financial and business data.

**Batch 2C-D3-A2 was committed and its production application release was
complete.** Commit `f5fc62be2265059b839068cbf21d816e1ec3df8d` ran in
READY deployment `dpl_3g33aQTzfGDr3Mbow9YnY4eALTtU` at
`https://marketa-store.vercel.app` at that checkpoint. The storefront used the
D3-A1 public view for the homepage, catalogue and
search, product detail, vendor storefront, related products, and same-vendor
recommendations. Ordinary products retain parent-stock availability and their
existing Add to Cart path. Variant products use `available_stock` and
`has_in_stock_combination`, never fall back to parent stock, and show Select
Options on cards. Product detail calls the public projection RPC only for a
variant-mode product and validates its mode with the strict parser.

The selector supports legacy size, colour, and size-colour modes plus
generalized one-to-three-axis explicit combinations. It resolves the exact
selected variant UUID, rejects zero-stock or nonexistent combinations, clears
dependent values that become invalid, and includes the corrected multi-axis
switching behavior. Null or malformed projection data fails closed. Variant
Add to Cart was disabled and the selector could not create a parent-only cart
line.

D3-A2 also includes punctuation-safe catalogue search and bounded pagination
recovery. Apostrophes remain searchable; PostgREST OR operands and LIKE
wildcards are escaped as literals. A `PGRST103` response is canonicalized only
after a count-only HEAD query proves the requested range is outside the exact
result count. Valid pages retain one data query, search/filter state is
preserved, and unrelated database failures still throw. Neither correction
required a database migration.

The final selected validation passed 209 tests, TypeScript, changed-file
ESLint, the production build, and rendered Chrome QA. The owner subsequently
completed nine successful production storefront smoke checks, so D3-A2 is
accepted as a production application release. Browser coverage included
the homepage, catalogue, search, filters and sorting, pagination recovery,
ordinary detail and cart behavior, vendor storefront, eligible
recommendations, selector keyboard/pointer operation, image delivery, and
375 px, 768 px, and 1280 px layouts. Positive variant behavior used isolated
synthetic fixtures because no variant product was published at that checkpoint. The
public catalogue had fewer than 24 matching products, so generated multi-page
links could not be exercised. No live sold-out ordinary product was available,
separate same-vendor content can be absent when no eligible data exists, and
screen-reader speech was not directly tested. Local timings are not production
guarantees. A separate pre-existing full-tree lint error remains parked in
`src/components/vendor/payout-table.tsx` near line 34, with three existing image
warnings; D3-A2 changed-file lint passes.

The disposable availability filter measured 35.760 ms with 28,515 shared
buffer hits, and the synthetic 100-combination projection measured 23.775 ms
with 22,641 shared hits. These are synthetic measurements rather than
production performance guarantees. Performance assessment remains required
before broad storefront rollout.

**Batch 2C-D3-A3 was released at its historical checkpoint.** Commit
`1fe86986fd9109fca48d3f3ce46e3f9595a3b4cc` ran in READY deployment
`dpl_CV1t5UvuqRYDoxPTEqXgcQ8G1XH4` at
`https://marketa-store.vercel.app`. The released cart contract uses the
discriminated `CartItemV1` type for ordinary and variant lines. Every line has
an exact deterministic `cartLineId`, so ordinary products and specific
product-variant combinations have distinct identities without name-based or
parent-only fallback. Variant lines are structurally supported, but the
customer selector could not add them and customer variant purchasing was
disabled. Ordinary Add to Cart remained functional at that checkpoint.

The existing `marketa-cart` Zustand persistence record is now version 1.
Supported version-0 ordinary carts migrate through the accepted normalizer;
migration never invents variant identity. Browser-storage health distinguishes
unchecked, healthy, recoverably corrupt, unavailable, and incompatible states.
Unsupported future-version bytes remain protected for the lifetime of the
store, and active cart mutations require completed hydration plus a safe
storage state. Cart totals use exact kobo arithmetic with a whole-cart ceiling
of 999,999,999,999 kobo. Stored prices and stock are display snapshots, not
authoritative commerce facts.

Cart visibility is held in a separate non-persisted Zustand UI store containing
only `isCartOpen` and `setCartOpen`. Opening or closing the cart performs no
`marketa-cart` write or removal and cannot silently repair corrupt or
future-version storage. Cart-content mutations continue through the accepted
persistence adapter. Browser `localStorage` operations are not atomic across
tabs.

Two independent client-side checkout guards reject variant, malformed, unsafe,
or otherwise ineligible carts. The current cart is revalidated immediately
before payment initialization. Eligible ordinary checkout retains the existing
`product_id` plus `quantity` payload and byte-compatible ordinary cart
fingerprint. Payment-success cleanup requires matching, healthy, ordinary-cart
evidence before clearing. This local batch makes no database, migration,
Paystack, checkout Edge Function, D2 constructor, publication, RLS, or ACL
change.

Final independent validation passed all 921 repository tests, TypeScript,
changed-file ESLint, the production build, and the executed Chrome QA matrix.
Browser coverage passed ordinary cart interactions, refresh persistence,
version-0 migration, corrupt-storage warning preservation and explicit repair,
future-version protection, healthy ordinary checkout entry, variant checkout
blocking, zero-write cart visibility, and mobile cart layout. A rendered
variant-selector browser scenario was not executed because the public catalogue
has no published variant fixture. Dedicated selector source tests passed and
proved that purchasing was disabled at that checkpoint; the unexecuted rendered case is
not recorded as passed.

Post-release production smoke testing passed ordinary Add to Cart, navbar cart
counts, quantity increase and decrease, targeted item removal, refresh
persistence, and zero-write cart open/close behavior. The persisted version-1
ordinary line survived refresh at quantity two, the cart reopened closed, and
opening and closing it preserved the exact storage bytes. Ordinary checkout
entry remained enabled and redirected the signed-out session to the login flow
while preserving the cart. Authenticated checkout was not exercised, and no
payment was initiated. The production catalogue had no published variant
fixture, so the rendered variant-selector browser case remained unexecuted;
variant purchasing was disabled at that checkpoint.

This pre-launch release uses a forward-fix-first policy. The owner accepted the
limited version-1 cart rollback risk and cancelled the proposed compatibility
bridge. Rolling back to the original D3-A2 build is unsafe for upgraded
version-1 carts because that build can treat them as empty and overwrite their
persisted contents. If a release defect is found, preserve version-1 cart data
and ship a forward fix rather than restoring the original D3-A2 application.

**Batch 2C-D3-A4 was released to production.** Commit
`f9b2a3c6badc911d3ba56220807f8cbc5a1cd825` ran at
`https://marketa-store.vercel.app` at that checkpoint, and the owner completed the production
smoke test successfully. It adds an explicit client-side checkout-separation
layer with discriminated ordinary and variant checkout identities. Variant
identity retains the exact `product_variant_id`; only a wholly valid ordinary
cart can produce the existing live request items of `product_id` and
`quantity`. Variant-only, mixed, duplicate, malformed, and unknown carts fail
closed as a whole. Invalid lines are never filtered into a payable subset, and
variant identity never falls back to the parent product. Display prices, stock,
labels, and selected options remain non-authoritative.

The ordinary fingerprint bytes and supported checkout-attempt and pending-cart
recovery behavior remain compatible. After asynchronous authentication, the
checkout modal reads the latest Zustand cart, applies the existing D3-A3
eligibility guard, and then derives the request and fingerprint from one
validated preparation. No variant fingerprint, variant wire payload, payment
initialization, D2 constructor call, Edge Function change, database change,
Paystack change, or publication change was activated by D3-A4.

D3-A4 acceptance passed all 929 repository tests, including 16 of 16 checkout
boundary tests, plus TypeScript, changed-file ESLint, and the production build.
Synthetic Chrome/CDP QA passed ordinary modal entry, exact ordinary request
identity, current-cart revalidation, variant-only and mixed rejection,
signed-out login redirection, and mobile checkout entry. The production smoke
test subsequently passed without a real payment or variant activation.

**D4-1, D4-2, and D4-3 are production-complete as of 2026-11-17.** D4-1 moves
order construction from direct Edge-side
inserts to the existing service-role-only
`public.construct_trusted_checkout_order` boundary while retaining ordinary
fingerprint, recovery, Paystack, and C3 finalization contracts. D4-2 renders
customer and vendor history from immutable financial and variant snapshots,
including explicit unavailable-history fallbacks. D4-3 adds the transactional
`20261113092035_restrict_order_base_table_select.sql` migration, which removes
direct `orders` and `order_items` SELECT from `authenticated` and `anon` while
preserving service-role operations and unchanged RLS/function contracts.

The disposable project passed trusted construction, genuine Auth and API
authorization, concurrency, C3 finalization, restricted Deno execution,
simulated payment initialization, replay/failure handling, direct API denial,
and variant containment. Final acceptance evidence is 985/985 full-repository
tests, 260/260 targeted integration tests, 56/56 final focused regressions,
22/22 disposable manual QA checks, and 6/6 production browser smoke checks.
The production authenticated session was verified; direct REST access to both
`orders` and `order_items` returned HTTP 403 / PostgreSQL `42501`; anonymous
API denial and hosted non-payment checks also passed. The vendor order list and
detail pages use
mobile cards and wrapping layouts without changing their server authorization,
snapshot presentation, or financial calculations. Variant purchasing was
disabled at that D4 checkpoint. The owner confirmed there were no active n8n
workflows.

At the D4 checkpoint, the accepted production application was release commit
`9dce8f85bce4ce4d607f4e51b06c74219f5ff13e`, Vercel deployment
`dpl_BsqB5u12QCHmqRdEnYyrPp98PaUY`, connected to production Supabase project
`jznuklvrhfivbdsxgiwv`. At that checkpoint, 36 database migrations were applied,
including D4-3
`20261113092035_restrict_order_base_table_select.sql`, whose SHA-256 is
`d37c3f279962e3432f3a4d03cf4dcab1de0fcf6cb69c934eaf96631e8cf31411`.
The accepted production `handle-checkout` was ACTIVE at that checkpoint with ID
`75f93fff-bb2a-4af8-89c0-4b34f51152b4`, version `1`, and `verify_jwt=false`;
its source SHA-256 is
`a2416556eae4cab9b4ac98e74ffe2e057db412122f4582b9004e8b826667b12d`.
The cutover used the Supabase Management API, removed old v12, completed a
185-second drain, and left the pending inventory unchanged. It caused no
unintended financial writes; protected D2/C2/C3 hashes and all unrelated
functions remained unchanged.

**Batch 2C-D5-1 implementation and disposable acceptance are complete.** The
canonical secure variant-publication migration and its focused source test
passed 89 runtime tests, 31 focused source tests, and all 8 genuine PostgreSQL
concurrency races. Canonical-versus-installed RPC parity passed, including the
corrected actor binding; security, ACL, locking, release-default, and failure
behavior review identified no technical defect.

D5-1 was installed and verified in production as
`20261117211005_add_secure_variant_publication_authority.sql`. The publication
RPC owner, security settings, and EXECUTE grants passed production verification;
its stored source body matched the canonical migration. The private release
control was FALSE, its authorization table had zero rows, and production had
zero active variant products and variants at that checkpoint. Vendor
publication was not enabled then: `VARIANT_PUBLICATION_UI_ENABLED` was
disabled or unset. D5-2A and D5-2B were accepted, and D5-2C preparation was
complete. Customer variant purchasing was the next stage; variant checkout
was disabled and D5-3 and later activation stages remained gated. The accepted Race H application
contract is one publication operation per transaction. Multiple publication
operations inside one explicit transaction can invert D2 lock ordering and
produce PostgreSQL deadlock SQLSTATE `40P01`; this is a D5-2 interface
constraint, not an unresolved D5-1 correctness failure.

The historical release status at the D5-2C checkpoint was:

- **2C-D3-A2 — Complete:** committed, deployed READY, and production
  smoke-tested. Ordinary commerce remains available; the selector, hardened
  search, and bounded pagination are released.
- **2C-D3-A3 — Complete and released:** commit
  `1fe86986fd9109fca48d3f3ce46e3f9595a3b4cc`, READY deployment
  `dpl_CV1t5UvuqRYDoxPTEqXgcQ8G1XH4`, and non-payment production smoke testing
  are complete.
- **2C-D3-A4 — Complete and released:** commit
  `f9b2a3c6badc911d3ba56220807f8cbc5a1cd825` and owner production smoke testing
  are complete.
- **2C-D4-1 — Production-complete:** trusted checkout construction is active in
  the accepted production handler.
- **2C-D4-2 — Production-complete:** immutable, server-authorized order history
  is active in the accepted application release.
- **2C-D4-3 — Production-complete:** canonical order base-table SELECT
  restriction was the 35th production migration.
- **2C-D5-1 — Production-installed and verified:** canonical publication
  authority was the 36th production migration. Release control was FALSE;
  no variant products or combinations had been activated.
- **2C-D5-2A/B/C — Preparation complete:** D5-2A and D5-2B are accepted;
  D5-2C was complete. Vendor publication was disabled. Customer variant
  purchasing was next; D5-3 and later activation stages remained gated.

Positive payment initialization was tested only through restricted local Deno
with a mocked provider, not through a payable hosted request. Paystack remains
in test mode. The accepted historical test-payment discrepancies remain
unchanged, and historical test-data cleanup remains a prelaunch backlog. There
were no active n8n workflows at that checkpoint. Production had no active
variant products or variants. D5-1 publication authority was installed with
release control FALSE, and variant checkout and customer purchasing were
disabled then.

When Marketa adopts a custom domain, update `MARKETA_SITE_URL`, relevant
Supabase Site URL and recovery redirect settings, seller invitation
callback/origin configuration, and public Auth-email links. The hosted
Recovery template uses `{{ .RedirectTo }}` and `{{ .TokenHash }}` to construct
the scanner-safe Marketa recovery link.

## Seed Test Data in Supabase

The tracked files in `supabase/migrations/` are the source of truth for the
current public vendor profile, verification, application, checkout, and product
policy changes. Do not replace the linked project's schema with simplified
`create table` snippets.

To seed storefront products, first create or identify a vendor through the
controlled administrative process described above. Ensure the vendor is active,
then use its real UUID when inserting products. For example, replace the
placeholder UUID below before running the statement:

```sql
insert into products
  (vendor_id, name, description, price, stock, category, images, is_active)
values
  (
    '00000000-0000-0000-0000-000000000000',
    'Adire Tote Bag',
    'Handcrafted tote made with Nigerian adire fabric.',
    18500,
    12,
    'Fashion',
    array[]::text[],
    true
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    'Wireless Earbuds',
    'Compact earbuds with clear audio and long battery life.',
    42000,
    6,
    'Electronics',
    array[]::text[],
    true
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    'Lagos Spice Box',
    'A curated blend of spices for rich Nigerian meals.',
    9500,
    4,
    'Food',
    array[]::text[],
    true
  ),
  (
    '00000000-0000-0000-0000-000000000000',
    'Glow Skincare Kit',
    'Daily skincare essentials for a simple routine.',
    26000,
    0,
    'Beauty',
    array[]::text[],
    true
  );
```

Populate optional public profile fields on the vendor row when needed. Add a
`vendor_verifications` row only through an authorized administrative path when
the vendor is genuinely verified. Do not seed `vendor_applications` directly;
use `/sell-with-us/apply` when testing the public submission flow with explicitly
approved disposable data.
