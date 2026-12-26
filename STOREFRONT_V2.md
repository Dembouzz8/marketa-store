# Marketa Storefront V2 Specification

## Project goal

Improve the Marketa customer storefront into a complete,
functional multi-vendor marketplace experience.

This work must preserve the existing:

- Supabase integration
- Zustand cart
- Paystack checkout flow
- Supabase Edge Functions
- Vendor dashboard
- Marketa black, white and amber visual identity

Do not modify the vendor dashboard, payout workflows, refund
workflows or payment confirmation architecture unless a task
explicitly requires it.

## Current variant pricing status — 2026-12-22

The variant pricing implementation and its production activation are complete
with accepted validation limits. Production Supabase project
`jznuklvrhfivbdsxgiwv` has 45 applied migrations, ending at
`20261222142530_reactivate_vendor_variant_price_writer.sql`. The live
`marketa-store.vercel.app` domain serves Vercel deployment
`dpl_C98ZrkPKJBbbp2CP9Do9fCkf7gtj` from release commit
`26728fc2ca75968fa789f98e10138960f49ef41d`. The dated D3–D5 notes
below preserve earlier delivery checkpoints; their disabled-feature and
deployment statements are historical.

Basic size/colour combinations and Universal option combinations share the
optional per-combination `product_variants.price_override` contract. NULL
inherits the parent product price. Public projections expose effective prices
for eligible combinations; catalogue cards display a starting price or range,
and detail pages display the exact selected combination price. Cart lines
retain exact variant identity, refresh authoritative prices, and reconcile a
changed amount inline without a price-acceptance popup or separate acceptance
control. The reviewed checkout payload includes unit amounts in kobo; the
service-role-only trusted constructor requires reviewed prices for new
construction and compares them with current effective prices. Immutable
order-item money and variant snapshots preserve historical values. Matching
older checkout attempts replay their stored totals before the new-construction
guard, without repricing or payment retry.

Production `VENDOR_VARIANT_PRICE_WRITES_ENABLED=true` exposes the price-edit
capability in both vendor managers. The SECURITY DEFINER writer
`public.update_vendor_product_variant_price(uuid,numeric,numeric)` grants
EXECUTE to `authenticated` only among application roles; it verifies active
vendor ownership, valid prices, and compare-and-set state. Direct application
table writes to the override remain denied. For containment, add a forward
migration revoking the `authenticated` writer grant, set the Vercel Production
capability to `false`, verify the effective live deployment is contained,
preserve legitimate overrides, and retain compatible reviewed checkout.
Do not reverse the six pricing migrations or use an incompatible legacy
checkout deployment.

The owner accepted deferring live Basic and Universal price-edit mutations,
observation of the authenticated vendor editor, live customer price
propagation after an edit, real payment initialization and settlement, and
live initialized-attempt recovery. The partial browser scenarios and bounded
backup/isolation limits remain in
[CODEX_HANDOFF.md](docs/CODEX_HANDOFF.md); none is claimed passed by activation.
Payouts, n8n notification delivery and scheduling, deferred order operations,
and unrelated enhancements retain their own backlog and status. The Muse
storefront redesign awaits production approval.

---

## 1. Homepage improvements

The homepage should introduce Marketa, highlight selected products,
show important categories and direct users to dedicated pages.

### Required changes

- Remove the visible total product count such as “6 products”.
- Do not display the total number of products on the homepage.
- Remove the unsupported statistics:
  - 2,500+ Products
  - 340+ Vendors
  - 15,000+ Customers
- Replace those statistics with genuine marketplace benefits:
  - Secure Paystack Payments
  - Verified Nigerian Vendors
  - Order Updates
  - Customer Support
- Make every visible navigation link and button functional.
- Keep the current black, white and amber brand identity.
- Improve mobile spacing, readability and button sizing.

### Homepage sections

Use this order:

1. Navbar
2. Hero
3. Shop by Category
4. Featured Products
5. Featured Vendors
6. Why Shop on Marketa
7. Seller Call to Action
8. How Marketa Works
9. Footer

### Hero actions

- “Shop Now” must navigate to `/products`.
- “Become a Vendor” must navigate to `/sell-with-us`.
- “Sell With Us” must navigate to `/sell-with-us`.

### Homepage products

- Show only featured or recently added products.
- Do not show the total product count.
- Include a “View All Products” link to `/products`.
- Product cards must link to their product detail pages.

---

## 2. Navigation

The main customer navigation should include:

- Home → `/`
- Products → `/products`
- Categories → `/products`
- Vendors → `/vendors`
- About → `/about`
- Sell With Us → `/sell-with-us`

The account and vendor experiences must remain separate.

- Customer account → `/account`
- Vendor login → `/vendor/login`

Every navigation item must have a valid destination.
No visible link or button should remain inactive.

---

## 3. Product catalogue

Create a dedicated product catalogue at:

`/products`

The page must display all active products and support:

- Search
- Category filtering
- Price range filtering
- Availability filtering
- Vendor filtering
- Sorting
- Pagination or “Load more”
- Loading states
- Empty states
- Error states

### Search query

Search terms should be preserved in the URL:

`/products?q=ankara`

Search should cover:

- Product name
- Product description
- Category
- Vendor/store name

### Sorting options

- Relevance
- Newest
- Price: Low to High
- Price: High to Low

### Mobile filters

On mobile devices, filters should open in a drawer, modal or
bottom sheet rather than taking permanent horizontal space.

---

## 4. Product detail pages

Create product detail routes using either:

`/products/[slug]`

or:

`/products/[id]`

Choose the route style that best fits the current database schema.

Each product page should show:

- Product images
- Full product name
- Full description
- Price
- Stock status
- Vendor name
- Quantity selector
- Add to cart
- Delivery information
- Return information
- Related products
- More products from the same vendor

Do not introduce fake ratings, reviews or discounts.

---

## 5. Categories

Initial top-level categories:

1. Fashion
2. Phones & Tablets
3. Computing
4. Electronics
5. Home & Kitchen
6. Appliances
7. Beauty & Personal Care
8. Food & Groceries
9. Baby, Kids & Toys
10. Health & Wellness
11. Sports & Fitness
12. Automotive Accessories

Categories should eventually be stored in the database rather than
hard-coded throughout the frontend.

Do not create database migrations during the first homepage phase.

Category cards and filter controls must navigate to or update the
product catalogue.

Suggested URL format:

`/products?category=fashion`

---

## 6. Search

The navbar search icon must work.

When activated:

- Display a search input.
- Allow the customer to enter a product search.
- Submit to `/products?q=<search-term>`.
- Preserve the search term on the product catalogue page.
- Display a useful empty state when no results are found.

The search interaction must work on desktop and mobile.

---

## 7. Vendors

Create a vendor directory at:

`/vendors`

Each vendor card should display:

- Store name
- Store logo or placeholder
- Main category
- Location when available
- Verified status when genuinely verified
- Visit Store button

Create public vendor storefront routes using:

`/vendors/[slug]`

or:

`/vendors/[id]`

A vendor storefront should show:

- Vendor information
- Store description
- Vendor products
- Shipping information
- Return information

Do not display fake ratings, fake order counts or fake sales figures.

---

## 8. Sell With Us

Create a seller landing page at:

`/sell-with-us`

The page should explain:

- Why vendors should join Marketa
- How selling works
- Seller requirements
- Marketplace commission information
- Secure payment and payout process
- Access to the vendor dashboard

Required actions:

- “Start Selling”
- “Already a Vendor? Log In”

The login action must navigate to `/vendor/login`.

The initial Start Selling action may open an application form or
navigate to a vendor application page.

---

## 9. About page

The `/about` page uses the approved Muse editorial layout: Bricolage Grotesque
headings, Public Sans body text, green and marigold accents, restrained market
awning motif, and no hero or promotional statistics. It explains Marketa's
multi-vendor basket and Paystack checkout, why the marketplace exists, its
vision, shopping steps and values. Seller location is described as available
when provided. Its closing links lead to `/products` and `/sell-with-us`.

---

## 10. Footer

Every footer link must work or be removed until its destination
exists. The Muse footer links to `/about` under About and uses only
implemented public, account and vendor destinations. Public loading, error
and unavailable-product/store states use the same Muse type and colours;
retry and browse actions retain their existing behaviour.

Suggested groups:

### Shop

- Products
- Categories
- Vendors

### Sell

- Sell With Us
- Vendor Login
- Seller Guide
- Commission Rates

### Support

- Help Centre
- Track Order
- Returns
- Contact

### Company

- About
- Privacy
- Terms
- Vendor Policy

During early phases, do not render links to unfinished pages unless
a properly designed temporary page exists.

---

## 11. Customer accounts

Customers may browse the homepage, catalogue, product details and public
vendor storefronts, and may manage a cart without signing in. Purchase is an
authenticated customer experience: signed-out customers who proceed to
checkout are sent to `/account/login?checkout=1`, where they may sign in or
create an account.

Customer authentication uses Supabase Auth with email and password. The
implemented customer routes are:

- `/account`
- `/account/login`
- `/account/register`
- `/account/profile`
- `/account/orders`
- `/account/addresses`
- `/account/auth/callback`
- `/account/security/password`
- `/account/password/forgot`
- `/account/auth/recovery`
- `/account/auth/recovery/confirm`
- `/account/password/reset`

The account overview, profile, orders and addresses share responsive Muse
navigation: a desktop sidebar and sticky mobile tabs. The overview shows
current customer profile and email-confirmation state, actual order and saved
address counts, recent orders and the default address where present. The
navbar greeting and successful sign-in welcome use the current authenticated
profile's first name for presentation only; missing names use generic copy.
The signed-in account dropdown contains Your account and Sign out, while the
signed-out dropdown contains Sign in and Create account. Sign-out requires
confirmation and retains the local basket. Successful sign-in continuation and
close actions honor validated storefront, checkout and account destinations.

Customer profile data is stored in `public.customer_profiles`, separately from
Auth metadata. A complete checkout profile requires `full_name` and `phone`.
New customer registration captures both fields. Validated registration metadata
can initialize a missing profile after confirmed authentication, using the
authenticated owner's existing RLS permissions. Existing profiles are never
overwritten automatically. Complete profiles skip setup; older, incomplete or
failed initializations retain manual profile completion. New registration uses
an application-enforced eight-character password minimum and local strength
guidance; existing sign-in credentials and hosted Auth settings are unchanged.
Checkout identity comes from trusted sources:

- Email comes from the verified Supabase Auth user.
- Full name and phone come from `customer_profiles`.
- Browser checkout fields are not trusted as customer identity.

### Authenticated checkout and order ownership

The browser sends a Bearer Auth access token. Its checkout request contains,
logically:

```json
{
  "checkout_attempt_id": "...",
  "items": [
    {
      "product_id": "...",
      "quantity": 1
    }
  ],
  "shipping_address": {
    "address": "...",
    "city": "...",
    "state": "..."
  }
}
```

It does not supply customer ID, name, email or phone, product prices, or a
saved-address ID. `handle-checkout` independently verifies the authenticated
user, obtains customer identity from Auth and `customer_profiles`, and obtains
authoritative product and price data server-side.

New authenticated purchases store the verified Supabase Auth user UUID in
`orders.customer_id`. Customer order access is ownership-based, and customer
history queries explicitly filter `customer_id` to the authenticated user's
ID. Historical guest orders whose `customer_id` is `NULL` remain unowned; they
are not matched or claimed by email.

### Customer order history

`/account/orders` shows only the authenticated customer's orders, newest
first. It loads the authorized dataset in bounded server pages, then applies
search, status filtering and pagination to that dataset in the browser. Each
summary includes the order ID, placed date, status, total, item quantity, and
a safe product preview with a `Product unavailable` fallback. Expandable
details show vendor business names resolved from only the vendors on the
customer's authorized orders, vendor subtotals and purchased item financial
and variant snapshots. Available active product names/images supplement the
historical lines. The owner-scoped order projection includes its stored
shipping-address snapshot; a missing address is labeled unavailable. Payment
method and outcome are not exposed by that projection and are not inferred
from the order status.

The customer order-detail route `/account/orders/[id]` is deferred and must
not be treated as implemented.

### Saved addresses and shipping snapshots

At `/account/addresses`, customers can create, edit and delete saved addresses
and set a default. Each customer may have zero or one default address. A saved
address contains a label, address, city and Nigerian state; it does not contain
customer email, name, phone or order-ownership data.

During checkout, a customer may select a saved address or enter an address
manually. Selection copies the address, city and state into the existing
checkout shipping snapshot. The saved-address row ID is not sent to
`handle-checkout`, and checkout does not offer a "Save this address" mutation;
saved-address CRUD remains under `/account/addresses`.

`customer_addresses` is mutable convenience data, while
`orders.shipping_address` is the historical order snapshot. Editing or
deleting a saved address does not change previous orders, and orders have no
foreign key to `customer_addresses`.

### Payment confirmation and cart finalization

The cart is not cleared when payment initialization begins or when the shopper
is redirected to Paystack. It remains intact for abandoned payments and for
pending, failed or unknown confirmation states.

After trusted payment confirmation, the storefront requires the matching
pending checkout and clears the cart only when its fingerprint still matches
the purchased cart. Changed cart contents and unrelated or newly added items
are preserved.

Customer account UX remains separate from vendor login and dashboard UX. A
customer session alone does not grant vendor dashboard access; vendor access
continues through `/vendor/login` and the vendor authorization model.

### Shared customer and seller authentication

Marketa uses one Supabase Auth UUID for a person's customer access and optional
vendor ownership. The Auth identity, customer profile, vendor row, vendor
verification, and vendor activation are distinct records or states. Seller
enrollment does not create a second Auth user or a separate vendor password.

After successful seller-owned finalization, newly invited sellers who do not
already know a password are automatically routed to
`/account/security/password`. Existing customers whose confirmed email is
reused keep their existing Auth identity and password and may skip changing
it. Password setup runs in the browser with `auth.updateUser({ password })`;
service-role and Auth Admin authority do not handle the password.

Both customer and vendor login link to `/account/password/forgot`. Shared
scanner-safe recovery uses this flow:

`/account/password/forgot -> resetPasswordForEmail() -> Recovery email`
`-> GET /account/auth/recovery -> transient HttpOnly recovery cookie`
`-> token-free confirmation page -> explicit POST`
`-> verifyOtp({ token_hash, type: "recovery" })`
`-> validated session -> /account/password/reset`
`-> updateUser({ password })`

Recovery GET does not consume the OTP. The recovery-specific cookie is
HttpOnly, `SameSite=Lax`, Secure in production, short-lived, and scoped to the
recovery flow. Malformed and expired links fail through controlled token-free
output, and the request UI does not disclose whether an account exists.

`MARKETA_SITE_URL` is the server-only authority used to construct the recovery
redirect. Its current production value, `https://marketa-store.vercel.app`, is
temporary until Marketa adopts a custom domain. A domain change must also
update the relevant Supabase Site URL, recovery allow-list, seller invitation
callback/origin settings, and public Auth-email links. The hosted Recovery
template builds its scanner-safe link from `{{ .RedirectTo }}` and
`{{ .TokenHash }}`.

---

## 12. Implementation phases

### Phase 1 — Homepage and navigation

**Status: Complete.**

- Remove the product count
- Remove unsupported statistics
- Fix all navigation links
- Make search functional
- Connect all homepage CTAs
- Create the initial Products, Vendors, About and Sell With Us pages
- Preserve the existing cart and checkout

### Phase 2 — Product discovery

**Status: Implemented and substantially complete in the current repository.**

- Full product catalogue
- Product search
- Filters
- Sorting
- Pagination or Load More
- Product detail pages
- Expanded categories

### Phase 3 — Vendors and seller onboarding

**Status: Complete for the agreed MVP scope.**

- Vendor directory at `/vendors`
- Public vendor storefronts at `/vendors/[id]`
- Public vendor profile data exposed through `public_active_vendors`
- Verified vendor presentation backed by `vendor_verifications`
- Sell With Us content at `/sell-with-us`
- Durable, private vendor application foundation
- Public application form and RPC submission at `/sell-with-us/apply`

Minimal application review tooling was implemented separately after the Phase
3 MVP scope. Authorized admins sign in at `/admin/login`, list applications at
`/admin/vendor-applications`, view application details, and start review,
approve, or reject. Admin membership is private and checked server-side;
reviewer identity is derived from the authenticated admin session. Approval
leaves `status = approved` and `provisioning_status = not_started`. It does not
provision an Auth identity, create or activate a vendor, or verify one.

Vendor provisioning, shared Auth, and seller activation are production
validated through Batch 4C:

- Batches 3A–3D provide application-scoped identity resolution, scanner-safe
  invitation acceptance, controlled admin initiation, Auth identity recording,
  and the `awaiting_enrollment` boundary.
- Batch 3E requires explicit authenticated owner action to finalize. The server
  derives the Auth UUID and confirmed normalized email and derives the
  application without trusting a client-supplied application ID. The existing
  privileged database authority creates the vendor inactive and moves the
  application to `provisioned`.
- Batch 3F1 automatically routes newly invited sellers to shared Marketa
  password setup after finalization. Existing customers reuse their Auth
  identity and password.
- Batch 3F2 provides shared scanner-safe password recovery for customer and
  seller login.

Batch 3 production validation proved seller finalization, password setup,
seller logout/login, recovery-email delivery, token-free explicit
confirmation, replacement-password setup, and both seller and customer login
with the same replacement password. The application reached approved and
provisioned while the seller remained inactive until the separate activation
stage.

### Completed seller activation and product boundaries

- **Batch 4A complete:** inactive sellers retain dashboard, settings, orders,
  payouts, and read-only access to their own product history. They cannot
  create, edit, delete, change stock, or toggle product status. Active sellers
  can manage their own products, and new products default to inactive drafts.
- Public product visibility requires an active product and an active owning
  vendor. Own-product SELECT remains independent of vendor activation, and
  sellers cannot update `vendors.is_active`.
- **Batch 4B1 complete/applied:** the public `product-images` bucket retains a
  5 MiB limit and allows JPEG, PNG, and WebP. Authenticated active sellers may
  SELECT and INSERT only within their own vendor UUID namespace. Seller UPDATE
  and DELETE remain unavailable. Generated object names use
  `<vendorId>/<crypto.randomUUID()>.<mime-derived-extension>`, and legacy root
  objects remain untouched.
- The bucket remains public, so an exact known object URL can be fetched
  independently of product/vendor listing visibility. A real-image production
  smoke test is deferred until there is an actual product/image the project
  owner wants to use; Batch 4B1 itself is complete.
- **Batch 4C complete/production validated:** the protected admin application
  detail page activates an already approved and provisioned seller through a
  strict same-origin, server-authorized, explicit two-step action. Activation
  unlocks selling authority but does not verify the seller. Ambiguous mutation
  results are reconciled once read-only and are never automatically replayed.

Approval, provisioning, activation, and verification remain separate. Vendor
logo support remains deferred. The payment and paid-order outbox work has
advanced to the Ops 3 runtime checkpoint documented below.

### Product Variants

**Batch 2B1 is COMPLETE for its approved backend scope.** The secure vendor
variant-management backend was deployed to production project
`jznuklvrhfivbdsxgiwv` on October 26, 2026 through:

- `20261020150650_secure_vendor_variant_management_backend.sql`
- `20261026072004_add_order_items_product_id_index.sql`

Production verification confirmed all five vendor variant-management RPCs,
their reviewed ownership and execution boundaries, both validated draft-only
publication constraints, all six relevant enabled triggers, unchanged product
and variant RLS policies, and a valid and ready
`order_items_product_id_idx`. The deployment preserved all 47 existing order
items and all 9 existing products. Payment and inventory function hashes were
unchanged. Backend tests, disposable PostgreSQL behavioral tests, and six
production UI regression smoke tests covering the storefront/catalogue,
product details, cart, checkout form, vendor dashboard, and admin dashboard
passed. No real checkout or payment was performed, and no production variant
write was used for the smoke test; variant write behavior was validated in the
disposable database.

**Batch 2B2 is COMPLETE, deployed, and production smoke-tested for its approved
vendor-interface scope.** The production application release is commit
`db704cd8df26a16e480b8cb26cd59e9440ba6aa0`. Active sellers can configure
eligible inactive drafts as size-only, colour-only, or combined
size-and-colour products. The interface supports draft variant creation and
management, label editing, optimistic stock-version protected stock updates,
and combination deletion. Conversion eligibility restrictions remain in
force, and ordinary-product behavior is preserved.

Production migration
`20261026164616_restrict_variant_parent_product_deletion.sql` adds the
restrictive authenticated DELETE policy for variant parents. Combined with
the unchanged active-vendor ownership policy, it preserves eligible ordinary
product deletion while preventing authenticated vendor deletion of every
variant parent, including an unused draft.

Release validation recorded 657 automated tests, seven authenticated
disposable security tests, and 15 disposable browser scenarios. The
disposable fixtures were fully removed and the original baseline restored.
Production verification confirmed the migration, a Ready Vercel deployment,
correct vendor product display and edit pages, the Product Variants section,
blocked configuration for ineligible products, retained ordinary-product
controls, and unaffected customer catalogue and existing product-detail
display.

Batch 2B2 did not enable end-to-end customer variant commerce. At that
checkpoint, variant parents were draft-only and could not be published.
Customer size or colour selection, purchase of a specific variant,
variant-aware cart and checkout, and variant-aware order and payment
processing were deferred to later work.

**Universal Product Variants Batches 2C-B1 and 2C-B2 are COMPLETE and deployed
for their approved database scopes.** B1 installs the additive canonical
category and generalized option foundation, including curated definitions,
units, sizing systems, category templates, bounded product axes and values,
explicit combination identity, and concurrency-safe draft integrity. B2
installs the secure vendor RPC contracts that manage this foundation while
preserving the existing five legacy size/colour RPCs and their compatibility
boundaries.

**Batch 2C-B3 is COMPLETE AND DEPLOYED.** The vendor product edit flow
integrates canonical category selection and the universal option manager.
Eligible drafts can use category option templates, configure up to three axes,
select units and sizing systems, manage option values, create and remove
explicit combinations, and manage draft variant stock with optimistic
stock-version conflict protection through the secure B2 RPCs. Existing
size-only, colour-only, and combined size-and-colour workflows remain
compatible.

Authenticated browser validation against the disposable project completed and
the fixtures were cleaned up. After the final B3 corrections, 39 focused tests
passed. Separately, an earlier validation run recorded 712 passing repository
tests and a passing production build.

B3 does not enable generalized variant publication or customer purchasing.

**Batch 2C-C1 architecture reconciliation is COMPLETE. Batch 2C-C2 is COMPLETE
AND PRODUCTION-DEPLOYED** through
`20261103084943_add_generalized_order_item_variant_snapshot.sql`. C2 adds a
versioned JSONB option snapshot, a strict immutable and table-free validator,
the composite variant ownership foreign key, generalized order-item identity
constraints, and historical snapshot immutability. Production installation
and read-only verification passed. Production project
`jznuklvrhfivbdsxgiwv` subsequently advanced through C3 as recorded below.

The project owner explicitly waived a fresh C2 production backup and accepted
the resulting recovery risk.

**Batch 2C-C3 is COMPLETE, PRODUCTION-DEPLOYED, AND INDEPENDENTLY VERIFIED.**
Migration `20261104092307_add_variant_aware_paid_order_finalization.sql`
advanced the production ledger to 32 migrations through `20261104092307`. The
installed `public.finalize_paystack_paid_order(...)` definition has MD5
`74a760039e13ce5ff09e3b9ef76d7c21`, remains `SECURITY INVOKER` with an empty
`search_path`, and remains executable only by `service_role` among application
roles. C3 grants service role only `UPDATE(stock)` on
`public.product_variants`, plus the two private read authorities required to
resolve authoritative generalized combination identity.

The existing Paystack finalizer now applies the correct inventory authority:
ordinary items deduct `products.stock`; variant items deduct
`product_variants.stock` and never deduct parent stock. Mixed ordinary/variant
orders, repeated rows for one variant, and multi-vendor orders are supported.
Inventory mutation, order confirmation, vendor sale credits, and creation of
the paid-order outbox parent remain atomic, while payment replay remains
idempotent.

Disposable PostgreSQL validation covered real two-session concurrency,
insufficient-stock reconciliation, payment replay, stock-version behavior, and
injected financial rollback. One NULL-safety harness assertion expected a
uniform diagnostic code across every safe reconciliation outcome and did not
pass; this was a diagnostic assertion limitation, not a financial-safety
failure. Production installation preserved all existing stock, orders,
payments, ledger entries, and outbox rows. No live production payment was
executed during deployment.

The existing order-item variant purchase-insertion guard remains enabled and
unchanged. At the C3 checkpoint, trusted variant checkout and the customer
option-selection interface were not yet available, and generic variants were
draft-only. Customer variant purchasing and publication were disabled then. The
project owner explicitly waived a fresh C3 production backup and accepted
reduced recovery protection for this deployment.

**Batch 2C-D2 is COMPLETE AND PRODUCTION-INSTALLED.** Migration
`20261105084924_add_trusted_variant_order_construction.sql` advanced production
project `jznuklvrhfivbdsxgiwv` to 33 migrations through `20261105084924`.
Disposable PostgreSQL validation passed for security and ACL boundaries,
replay, legacy and generalized variant snapshots, mixed and multi-vendor
orders, ordinary product/vendor/stock concurrency, and atomic rollback.
Production compatibility preflight and post-install read-only verification also
passed.

`public.construct_trusted_checkout_order(...)` is an internal,
service-role-only `SECURITY DEFINER` authority for trusted server-side order
construction. It creates immutable variant snapshots and uses a private,
single-use authorization for each protected order-item insertion. It does not
deduct stock during construction and does not mutate payments, payment events,
financial ledgers, or the paid-order outbox. The accepted D4-1 checkout handler
now calls the D2 RPC, while variant-bearing requests remain blocked by the
checkout gate.

The pre-D2 checkpoint verified application-database restoration. It does not
demonstrate full Supabase platform disaster recovery. At D2 acceptance,
variant parents and rows were draft-only under the two publication constraints,
and true two-session active-variant races were unverified. D5-1 later passed
all eight concurrency races; customer variant purchasing was still disabled
at that checkpoint.

**Batch 2C-D3-A1 is COMPLETE AND PRODUCTION-INSTALLED.** Migration
`20261106105539_add_public_product_variant_projection.sql` advanced production
project `jznuklvrhfivbdsxgiwv` to 34 migrations through `20261106105539`.
Disposable PostgreSQL validation passed, its publication fixtures rolled back,
and production installation plus independent read-only verification preserved
existing financial and business data.

`public.public_storefront_products` is an allowlisted view with
`security_invoker=true` and `security_barrier=true`. Anonymous and authenticated
roles have SELECT only. The postgres-owned, stable, `SECURITY DEFINER`
`public.get_public_product_variant_projection(uuid)` RPC has an empty
`search_path`, MD5 `eddab14949efe1400338ca7ee9688675`, and grants EXECUTE only
to `anon` and `authenticated` among application roles. The C3 private-table
grant matrix remains unchanged.

The projection supports deterministic legacy and generalized option identities
and returns only explicit eligible combinations. Zero-stock combinations remain
explicitly represented, but availability requires an in-stock combination and
never substitutes parent stock for variant stock.

**Batch 2C-D3-A2 was committed and its production application release
completed.** Commit `f5fc62be2265059b839068cbf21d816e1ec3df8d` ran in
READY deployment `dpl_3g33aQTzfGDr3Mbow9YnY4eALTtU` at
`https://marketa-store.vercel.app`. The production customer integration covers
the homepage, catalogue and search results, product detail, related products,
and same-vendor products. Ordinary products continue to use
ordinary stock. Variant cards consume the public projection's availability fields
without falling back to parent stock, show **Select Options**, and avoid loading the
exact projection RPC until a customer opens a variant product detail page.

The product-detail selector supports legacy size, colour, and size-colour products
plus generalized products with one to three axes. It exposes only explicit in-stock
combinations, resolves the exact variant UUID, clears dependent values that become
invalid after an earlier-axis change, and fails closed on malformed or unavailable
projection data. The D3-A2 Add to Cart path was disabled for variant products;
no variant cart line or checkout payload is created.

D3-A2 also corrects two pre-existing catalogue issues. Search normalization now
preserves visible punctuation such as the apostrophe in `Men's`, bounds input to 100
characters, removes control characters, and quotes and escapes literal PostgREST
`ilike` operands. Pagination performs a bounded count-first query and returns a
handled empty result for a stale or out-of-range page instead of surfacing
PostgREST `PGRST103`; catalogue links reset pagination when filters or search change.

Validation after the final corrections comprised 209 focused and regression tests,
TypeScript, changed-file ESLint, a production build, and rendered Chrome QA. The
owner then completed nine successful production storefront smoke checks. Browser
coverage used ordinary live catalogue data and a controlled local projection fixture
for selector states; it did not exercise a real production variant publication,
variant cart line, checkout request, or payment. Full-tree ESLint still has the
pre-existing payout-table error and three existing image warnings; changed-file
ESLint passes.

Disposable synthetic measurements were 35.760 ms and 28,515 shared hits for
the availability filter, and 23.775 ms and 22,641 shared hits for the
100-combination projection. They are not production performance guarantees.
Performance assessment remains required before broad storefront rollout.

**Batch 2C-D3-A3 was released to production.** Commit
`1fe86986fd9109fca48d3f3ce46e3f9595a3b4cc` ran in READY deployment
`dpl_CV1t5UvuqRYDoxPTEqXgcQ8G1XH4` at
`https://marketa-store.vercel.app`. Its pure cart contract models ordinary and
variant lines with the discriminated `CartItemV1` type and assigns every line
an exact deterministic `cartLineId`. Ordinary identity is based on the product
UUID; variant identity includes both the product and exact variant UUID. No
name-based merge or parent-only variant fallback is permitted. Ordinary Add to
Cart was active at that checkpoint. Variant cart lines were structurally
supported for the staged architecture, while the customer selector and all
customer variant purchasing were disabled.

The existing `marketa-cart` record uses persistence version 1. Supported
version-0 ordinary carts migrate safely through the accepted legacy normalizer,
which never infers a variant identity. Storage health is explicit and protects
saved customer bytes: mutations wait for completed hydration, require a safe
health state, preserve recoverably corrupt data until an explicit valid content
mutation, and retain an unsupported future-version lifetime lock. Cart
aggregation is performed in exact kobo with a maximum whole-cart total of
999,999,999,999 kobo. Persisted price and stock values remain non-authoritative
snapshots.

Cart visibility moved to a separate non-persisted Zustand UI store containing
only `isCartOpen` and `setCartOpen`. Open and close transitions notify React
subscribers without writing or removing `marketa-cart` data. Content mutations
continue through the persistence adapter. This prevents a visibility action
from overwriting corrupt or future-version storage. Browser `localStorage`
operations remain non-atomic across tabs.

Checkout remains ordinary-only. The cart sidebar guard and the immediate
pre-payment guard independently reject variant, malformed, unhydrated, unsafe,
or otherwise ineligible carts. Eligible ordinary requests retain the existing
`product_id` and `quantity` payload and ordinary fingerprint bytes.
Payment-success cleanup clears only when healthy persisted ordinary-cart
evidence matches the pending checkout. D3-A3 changes no database object,
migration, Paystack integration, checkout Edge Function, paid-order finalizer,
D2 constructor, publication rule, RLS policy, or ACL.

Independent acceptance validation passed 921 of 921 repository tests,
TypeScript, changed-file ESLint, the production build, and the executed Chrome
QA. Browser QA covered ordinary cart operations, selected quantities, navbar
counts, refresh persistence, version-0 migration, valid version-1 reload,
corrupt-storage warning preservation and explicit repair, future-version
protection, checkout eligibility and blocking, zero-write visibility changes,
and mobile cart layout. Rendered variant-selector browser QA was not executed
because no public variant fixture existed under the draft-only publication
policy at that checkpoint. Dedicated selector source tests passed and preserve
the disabled purchasing boundary; the rendered case remains explicitly untested.

Post-release production smoke testing passed ordinary Add to Cart, navbar cart
counts, quantity increase and decrease, targeted removal, refresh persistence,
and cart open/close without a persistence write. A version-1 ordinary line
survived refresh at quantity two, the cart initialized closed, and opening and
closing it preserved the exact stored bytes. Ordinary checkout entry remained
enabled and redirected the signed-out browser to login while preserving the
cart. Authenticated checkout was not exercised and no payment was initiated.
Because production has no published variant fixture, the rendered selector
case remained unexecuted; variant purchasing was disabled at that checkpoint.

The accepted pre-launch release policy is forward-fix-first. The owner accepted
the limited version-1 rollback risk and cancelled the proposed compatibility
bridge. The original D3-A2 application is not a safe rollback target for
upgraded version-1 carts because it can treat them as empty and overwrite their
persisted contents. A production defect must be corrected forward while
preserving version-1 cart data.

**Batch 2C-D3-A4 was production-deployed.** Commit
`f9b2a3c6badc911d3ba56220807f8cbc5a1cd825` was deployed at
`https://marketa-store.vercel.app`, and the owner completed the production
smoke test successfully. The client has an explicit pure checkout-separation
contract. Ordinary and variant identities are discriminated, and variant
identity retains the exact product and `product_variant_id`. Only a wholly valid
ordinary cart produces the established request items containing exactly
`product_id` and `quantity`. Variant-only, mixed, duplicate, malformed, and
unknown carts fail closed as a whole, and no variant can fall back to its parent.

Ordinary fingerprint bytes and supported recovery behavior remain compatible.
The request items and fingerprint come from the same validated preparation after
authentication and current-cart revalidation. D3-A4 introduced no variant
payment fingerprint, variant request, D2 constructor call, Edge Function,
database, migration, Paystack, or publication change. Acceptance passed 929/929
repository tests, 16/16 checkout-boundary tests, TypeScript, changed-file
ESLint, the production build, synthetic Chrome/CDP QA, and the later owner
production smoke test. No real payment or variant activation was performed.

**D4-1, D4-2, and D4-3 are production-complete as of 2026-11-17.** D4-1 replaces
direct Edge-side order, item, and attempt construction with one call to
the installed service-role-only `public.construct_trusted_checkout_order` RPC.
Authentication, trusted customer identity, strict validation, ordinary
fingerprint bytes, recovery, Paystack initialization, and C3 finalization remain
preserved. Variant-bearing requests are still rejected before construction or
provider initialization.

D4-2 moves customer and vendor order history to bounded server-authorized data
loaders and immutable order-item presentation. Ordinary, legacy variant, and
generalized variant history use stored financial and option snapshots; missing
product metadata and unavailable historical earnings are explicit rather than
recomputed from current data. D4-3 adds the transactional migration
`20261113092035_restrict_order_base_table_select.sql`, which revokes base-table
SELECT on `orders` and `order_items` from `authenticated`, `anon`, and `PUBLIC`
without changing RLS policies, protected functions, service-role authority,
payments, or finalization.

Disposable validation passed genuine Auth, customer/vendor isolation, direct
authenticated and anonymous API denial, trusted construction, concurrency, C3
finalization, restricted Deno execution, simulated payment initialization,
replay and failure handling, and variant containment. Accepted results are
985/985 full-repository tests, 260/260 targeted integration tests, 56/56 final
focused regressions, 22/22 disposable manual QA checks, and 6/6 production
browser smoke checks. The production authenticated session was verified;
`orders` and `order_items` REST access each returned HTTP 403 / PostgreSQL
`42501`; anonymous API denial and hosted non-payment checks passed. Desktop
presentation, authorization, snapshots, and financial calculations were
preserved.

The accepted production source checkpoint is release commit
`9dce8f85bce4ce4d607f4e51b06c74219f5ff13e`, deployed by Vercel as
`dpl_BsqB5u12QCHmqRdEnYyrPp98PaUY`. Production Supabase project
`jznuklvrhfivbdsxgiwv` recorded 36 canonical migrations at the D4 checkpoint.
D4-3 is canonical migration
`20261113092035_restrict_order_base_table_select.sql`; its hash is
`d37c3f279962e3432f3a4d03cf4dcab1de0fcf6cb69c934eaf96631e8cf31411`.
The production `handle-checkout` is ACTIVE with ID
`75f93fff-bb2a-4af8-89c0-4b34f51152b4`, version `1`, `verify_jwt=false`, and
source SHA-256
`a2416556eae4cab9b4ac98e74ffe2e057db412122f4582b9004e8b826667b12d`.

The controlled cutover used the Management API transport, removed old v12, and
completed a 185-second drain. Pending inventory remained unchanged, no
unintended financial writes occurred, protected D2/C2/C3 hashes stayed
unchanged, and every unrelated function was preserved.

**Batch 2C-D5-1 implementation and disposable acceptance are complete.** The
canonical secure variant-publication migration and focused source test passed
89 runtime tests, 31 focused source tests, and 8/8 genuine PostgreSQL
concurrency races. Canonical-versus-installed RPC parity passed, the corrected
actor binding is incorporated, and review of security, ACLs, locking, release
defaults, and failure behavior found no technical defect.

D5-1 was installed and verified in production as
`20261117211005_add_secure_variant_publication_authority.sql`. The publication
RPC owner, security settings, and EXECUTE grants passed production verification;
its stored source body matched the canonical migration. At that checkpoint,
release control was FALSE, the authorization table had zero rows, and production
had zero active variant products and zero active variants. Vendor publication
was not enabled; `VARIANT_PUBLICATION_UI_ENABLED` was disabled or unset.
D5-2A and D5-2B were accepted, and D5-2C preparation was complete. Customer
variant purchasing and later activation stages were still pending then.
Race H establishes an application
contract of one publication operation per transaction. Multiple publication
operations inside one explicit transaction can invert D2 lock ordering and
cause PostgreSQL deadlock SQLSTATE `40P01`; that is a D5-2 interface constraint,
not an unresolved D5-1 correctness failure.

Historical D5-1 release status (superseded by the current status above):

- **2C-D3-A2 — Complete:** committed, deployed READY, and production
  smoke-tested with ordinary commerce preserved.
- **2C-D3-A3 — Complete and released:** commit
  `1fe86986fd9109fca48d3f3ce46e3f9595a3b4cc`, READY deployment
  `dpl_CV1t5UvuqRYDoxPTEqXgcQ8G1XH4`, and non-payment production smoke testing
  are complete.
- **2C-D3-A4 — Complete and production-deployed:** commit
  `f9b2a3c6badc911d3ba56220807f8cbc5a1cd825` and owner production smoke testing
  are complete.
- **2C-D4-1 — Production-complete:** trusted checkout construction is active in
  the accepted production handler.
- **2C-D4-2 — Production-complete:** immutable, server-authorized order history
  is active in the accepted application release.
- **2C-D4-3 — Production-complete:** canonical order base-table access
  hardening was the 35th production migration.
- **2C-D5-1 — Production-installed and verified:** canonical publication
  authority was the 36th production migration. Release control was FALSE then;
  no variant products or combinations were activated at that checkpoint.
- **2C-D5-2A/B/C — Preparation complete:** D5-2A and D5-2B are accepted;
  D5-2C was complete. Vendor publication remained disabled then. Customer
  variant purchasing and later activation stages were still pending.

Positive payment initialization was tested through restricted local Deno with a
mocked provider, not a payable hosted request. Paystack remains in test mode.
The accepted historical test-payment discrepancies remain unchanged, and
historical test-data cleanup remains a prelaunch backlog. At this D5-1
checkpoint, there were no active n8n workflows or active variant products and
combinations. D5-1 publication authority had release control FALSE, and variant
checkout and customer purchasing were disabled.

### Phase 4 — Customer experience

**Status: Complete for MVP.**

- Supabase customer authentication and customer account routes
- Customer profiles with required checkout name and phone
- Authenticated purchase requirement
- Server-enforced order ownership
- Paginated customer order history
- Saved-address management
- Saved-address selection during checkout
- Confirmed-payment cart finalization

The storefront basket is a dedicated `/cart` page. It groups existing cart
lines by public seller display metadata, shows exact item and seller subtotals,
and launches the existing reviewed checkout modal. The basket icon links to
`/cart`; cart persistence, variant identity, reconciliation, and one-order
checkout authority remain in the established cart and payment modules.

Deferred Phase 4 enhancements:

- Customer order detail at `/account/orders/[id]`
- Optional future account and customer UX enhancements

Separate existing backlogs remain outside Phase 4 and are not Phase 4
blockers: refunds, payout scheduling, stock decrement redesign, seller
suspension/deactivation/reactivation, verification workflow administration,
and other separately authorized vendor portal cleanup.

---

## 13. Operations checkpoint

### Completed paid-order foundations

- **Ops 3B1 complete:** durable `paid_order` parent outbox.
- **Ops 3B2 complete:** atomic paid-order producer inside payment
  finalization.
- **Ops 3C1B complete:** notification delivery child ledger.
- **Ops 3C1C complete:** provider-neutral dispatcher core.
- **Ops 3C1C.1 complete:** provider idempotency scoped to persisted child
  attempts.
- **Ops 3C1D complete:** direct Resend adapter, customer and vendor renderers,
  bounded provider timeout, conservative provider classification, dispatcher
  processing budget, and focused tests.

Payment finalization and notification delivery remain separate authorities:

`Paystack/webhook/finalizer -> financial finalization -> paid_order outbox`

`paid_order outbox -> Marketa dispatcher -> notification delivery ledger`
`-> provider`

Provider or email failure does not roll back or block completed financial
finalization. The dispatcher is not payment authority.

### Runtime state and pause

`dispatch-paid-order-outbox` is deployed, active, and configured with
`verify_jwt=false` plus internal bearer authentication through
`MARKETA_DISPATCHER_SECRET`. Its HTTP/authentication and provider-disabled
gates were proven without claiming a pending parent. Production currently has
32 applied migrations through `20261104092307`, two pending paid-order parents
while dispatcher scheduling is paused, zero notification delivery rows, and
no `pg_cron`, `pg_net`, or scheduler. The second parent was created by the
controlled Ops 4 production purchase proof.

Ops 3 is paused with reason `VERIFIED_SENDING_DOMAIN_REQUIRED`. Marketa does
not currently control a verified sending domain. `RESEND_API_KEY` and
`MARKETA_EMAIL_FROM` are intentionally not configured for the dispatcher.
Resend's onboarding/default test sender is not a production identity, and
`dantesportsacademy.com` is unavailable because Marketa does not control that
domain's DNS. Do not invent or hard-code a future domain.

Resume in this exact order:

`3C1D-S sender enablement -> 3C1E controlled first production dispatch`
`-> 3C2 scheduler -> 3D remove old n8n notification call`
`-> 3E failure/retry/idempotency operational proof -> Ops 3 complete`

Do not begin 3C2 or 3D before successful 3C1E. Pending outbox events must not
be deleted or manually marked delivered because delivery is paused. The old
direct n8n compatibility call remains in `paystack-webhook` until the
replacement path has completed controlled delivery proof.

Seller provisioning email is a separate path:

`application -> Supabase Auth inviteUserByEmail -> Auth-managed delivery`

It is not evidence that the paid-order dispatcher can use the same default
sender and must not be redesigned as part of this pause.

The sender-domain blocker does not prevent independent checkout, payment,
order, fulfilment, reconciliation, refund, fraud-control, admin, payout,
vendor, or other non-notification operations work.

### Ops 4 — Paid Order Stock Integrity

**Status: COMPLETE in production.** Ops 4A completed the read-only audit, Ops
4B completed the atomic paid-order stock design, and Ops 4C implemented that
design in
`20261007135410_add_atomic_paid_order_stock_finalization.sql`.

Disposable runtime validation initially exposed invalid schema-qualified
multi-array `UNNEST` usage. The corrected function uses paired `ROWS FROM`
array expansion. Its installed normalized body hash is
`7d381e91b5fe6585d4d5e60c4d7f6cc8`; `decrement_stock` remains unchanged at
`0094f1ea6602edbfe18ac8f9619677b8`.

Paid-order quantities are aggregated by product. Products are locked with
`FOR UPDATE` in deterministic UUID order, revalidated, and decremented inside
the same rollback boundary as payment completion, seller credits, order
confirmation, and the `paid_order` outbox insert. Exact replay does not
decrement again. Downstream failure rolls back tentative stock and financial
work together. Insufficient stock produces non-retryable
`RECONCILIATION_REQUIRED` without partial stock or financial effects, and an
unavailable product resolves safely to reconciliation. Valid legacy pending
orders also consume stock exactly once. Product and vendor activation state
is intentionally not a paid-time stock gate.

The controlled production proof purchased quantity `1`. Aggregate stock moved
from `278` to `277`; the order was confirmed; the payment succeeded with
financial contract version `2`; finalization returned `FINALIZED`; the payment
event completed; exactly one `paid_order` outbox event was created; and no
product had negative stock.

Genuine two-session last-unit, overlapping-product, finalizer/delete-race, and
order-item `NOWAIT` tests were not executed because independent disposable
PostgreSQL sessions were unavailable. They remain **deferred validation**, not
an Ops 4 completion blocker. Do not claim concurrency was proven.

Ops 4 does not implement stock reservation and does not impose an artificial
low-stock cutoff. Reservation is a possible future hardening item if
paid-but-out-of-stock cases become operationally meaningful. Vendor stale
absolute stock overwrites remain a separate future inventory-hardening item.
Refunds, payouts, reconciliation operations, and notification delivery remain
outside the completed Ops 4 scope. Ops 3 communications remains paused and
separate.

---

## 14. Technical boundaries

During storefront work:

- Do not expose the Supabase service role key.
- Do not trust prices received from the frontend.
- Do not move payment confirmation into the frontend.
- Do not move payment confirmation into n8n.
- Do not break the Zustand persisted cart.
- Do not modify the vendor dashboard without explicit approval.
- Do not modify payout, refund or reconciliation workflows.
- Do not create database migrations unless the current phase requires them.

After code changes, run:

```bash
npm run lint
npm run build
```

Fix all introduced errors before completing the task.
