# Sunny Store

Sunny Store is a mobile-first grocery ordering platform for a neighbourhood store. Customers can browse packaged and loose groceries, calculate costs by weight or budget, submit pickup/delivery orders and track their status. A separate owner application manages the catalogue, fulfilment, customer records and business operations.

The project deliberately uses a small serverless stack instead of a separate always-on backend or an inventory-heavy ERP. There are two active application roles: **Customer** and **Owner**. Payments are cash or direct UPI at fulfilment; payment gateway integration, live delivery tracking and active stock management are not implemented.

- **Customer application:** `/`
- **Owner application:** `/owner/`
- **Repository review:** 22 December 2026, based on main commit [ed6201f](https://github.com/DynamicAk/SunnyStore/commit/ed6201f933143407ab98c12fb63cba2ef7966acb).
- **Verification:** [Latest checks on the reviewed commit](https://github.com/DynamicAk/SunnyStore/actions/runs/50599221581) succeeded (unit, production build, browser and Firebase emulator security jobs). This is not proof that the live deployment or its external-service configuration is correct.

## Contents

- [Technology stack](#technology-stack)
- [Architecture and data flow](#architecture-and-data-flow)
  - [Owner web push notification flow](#owner-web-push-notification-flow)
- [Feature inventory](#feature-inventory)
- [Authentication and authorization](#authentication-and-authorization)
- [Backend API](#backend-api)
- [Database design](#database-design)
- [Performance and database optimization](#performance-and-database-optimization)
- [Engineering recommendations](#engineering-recommendations)
- [Repository file reference](#repository-file-reference)
- [Local development and testing](#local-development-and-testing)
- [Deployment and operations](#deployment-and-operations)

## Technology stack

| Layer | Technology | Responsibility |
| --- | --- | --- |
| Frontend | HTML5, CSS, vanilla JavaScript (ES modules) | Responsive customer and owner interfaces; no frontend framework. |
| Build | Vite 7, Node.js 22 | Multi-entry production bundle, asset hashing, service-worker versioning. |
| Backend | JavaScript / Netlify Functions | Same-origin API, identity verification, input validation and server-authoritative business operations. |
| Authentication | Firebase Authentication, web and Admin SDKs | Anonymous customer sessions; email/password owner identity; verified ID tokens. |
| Database | Firebase Realtime Database (RTDB) | JSON records, transactional order operations, indexed queries and change signals. This is not Firestore. |
| Push notifications | Firebase Cloud Messaging (FCM), Web Push API | Event-driven owner order alerts via the PWA service worker. |
| Images | Cloudinary | Uploaded product/branding images and CDN delivery; database stores URL references. |
| Analytics | Chart.js | Owner charts, computed from stored daily completion summaries. |
| PWA | Web app manifests, service workers, browser storage | Installable apps and selective offline support. |
| Quality | Vitest, Playwright, Firebase Emulator Suite, GitHub Actions | Unit, mobile browser, security checks and CI. |
| Deployment | Netlify | Vite static hosting plus serverless API; separate development previews where configured. |

## Architecture and data flow

```mermaid
flowchart TD
    C["Customer PWA /"] --> UI["Shared browser modules"]
    O["Owner PWA /owner/"] --> UI
    UI -->|"Anonymous / email + password"| AUTH["Firebase Authentication"]
    AUTH -->|"ID token"| UI
    UI -->|"HTTPS /api/* + Bearer token"| API["Netlify Functions API"]
    API -->|"Verify token / role"| AUTH
    API --> RULES["Server-side domain rules"]
    RULES --> ADAPTER["Firebase data adapter"]
    ADAPTER --> DB[("Firebase Realtime Database")]
    DB -->|"Read-only change signals"| UI
    API -->|"Owner-only signed upload data"| UI
    UI -->|"Compressed image upload"| CLOUD["Cloudinary CDN"]
    CLOUD -->|"Image URL"| UI
    UI -->|"Save validated URL via API"| API
    UI --> CACHE["Browser cart / public catalogue / app shell"]
```

The main architectural boundary is between untrusted browser requests and privileged server-side operations. The frontend renders state; the backend determines prices, validates order transitions, checks permissions and persists records. The Firebase Admin SDK is privileged, so application-level authorization is essential even though direct database access is restricted by security rules.

### Order lifecycle

1. Customer browses the public catalogue and adds variants or loose quantities into a locally persisted cart.
2. At checkout, anonymous authentication supplies an identity. The API validates the customer data, consent, availability, payment option, preferred time, current product prices and quantities.
3. A transaction creates the order and its customer-order index, stores the submission key and updates change markers atomically. Repeated submission keys return the existing order ID.
4. The owner sees the pending order and either accepts or rejects it. Delivery acceptance requires manual confirmation of the service radius.
5. An accepted order can be marked completed; completion updates daily analytics within the transaction. Eligible unaccepted orders may also be cancelled by the customer.
6. Change markers trigger a dashboard refresh, with timed fallback and visibility checks.

```mermaid
stateDiagram-v2
    [*] --> Pending: Place order
    Pending --> Accepted: Owner accepts
    Pending --> Rejected: Owner rejects
    Pending --> Cancelled: Customer cancels
    Accepted --> Completed: Owner marks completed
```

This diagram shows the current simplified UI. Older revision, cancellation-resolution and preparation/delivery statuses remain in backend code for compatibility. Delivery charges start at zero; although legacy revision code can propose a fee, the current three-action owner UI does not collect or add one. There is no automated radius calculation.

### Owner web push notification flow

Sunny Store uses **Firebase Cloud Messaging (FCM) for Web Push**, the existing Netlify order API and the owner-scoped PWA service worker. No continuously running worker, Firebase Cloud Functions deployment or separate application is required. The owner opts in from **More → Settings → Push Notifications**.

#### Owner device registration (one-time opt-in per browser/device)

```mermaid
flowchart TD
    O["Owner PWA /owner/"] --> AUTH["Firebase Authentication"]
    AUTH --> ROLE{"Netlify verifies owner role"}
    ROLE -->|"Not owner"| DENY["No owner registration"]
    ROLE -->|"Owner"| PERM["Allow notifications"]
    PERM --> SW["Register owner service worker in Chrome"]
    SW -->|"Public VAPID key + push subscription"| FCM["Firebase Cloud Messaging"]
    FCM -->|"FCM registration token"| O
    O -->|"Authenticated POST pushRegister"| API["Netlify Functions API"]
    API -->|"Verify owner and save token"| REG[("Firebase RTDB ownerPushDevices")]
```

#### New customer order (event-driven delivery)

```mermaid
flowchart TD
    C["Customer PWA: Place order"] --> API["Netlify Function /api/place"]
    API --> DB[("Firebase RTDB: commit order transaction")]
    DB --> NEW{"New order committed?"}
    NEW -->|"Duplicate submission"| STOP["Return existing order ID; no push"]
    NEW -->|"Yes"| REG[("Read authorized owner device tokens")]
    REG -->|"Same origin, active owner devices"| FCM["FCM API v1 via Firebase Admin SDK"]
    FCM --> PUSH["Chrome Web Push system"]
    PUSH --> SW["Wake owner service worker"]
    SW -->|"showNotification()"| OS["Android notification panel / lock screen"]
    OS -->|"Owner taps alert"| UI["Open authenticated owner Orders"]
```

The order API sends a **data-only** message after a successful, newly committed order; it does not poll RTDB or send for a repeated checkout submission. The FCM transport routes it to the registered browser subscription. Chrome can wake the registered service worker even when no PWA window is open; the worker displays generic notification text and opens `/owner/?orders=1` when the owner taps it. Delivery is best-effort: a failed push does not roll back the saved order.

| Element | Responsibility |
| --- | --- |
| Netlify Function | Verify roles, save the order, retrieve owner registrations and call FCM. |
| Firebase Cloud Messaging API | Route the message to the target browser/app registration. |
| FCM registration token | Delivery address for a specific browser/app registration; not a phone number or physical-device ID. It can change. |
| Firebase Auth ID token | Prove the signed-in user's identity to the API; not a push address. |
| VAPID public key | Configure the browser Web Push subscription; safe in the public frontend bundle. The private key stays with its provider. |
| Firebase RTDB | Store orders and owner-only device registrations separately, outside store backups. |
| Chrome Web Push + service worker | Receive background push and execute the notification handler when needed. |
| Android / browser notification UI | Display the alert, subject to permissions, connectivity and OS restrictions. |

**Device lifecycle and privacy:** A new phone or browser requires owner sign-in and notification opt-in; the application obtains and registers a new token automatically. Logout attempts server removal and local unsubscribe; owners may also revoke other devices. Expired registrations and invalid FCM tokens are removed or excluded. Tokens are scoped by origin (preview and production differ), never included in store backups or returned in device status. Only authorized active owner accounts receive order alerts, and lock-screen text contains no customer names, phone numbers or order details.

**Delivery limits:** Notification permission must be enabled for the website and Chrome/OS. A locked phone or a closed PWA can receive alerts under normal conditions, but force-stop, battery restrictions, offline phones or disabled notifications can prevent or delay delivery. Messages have a five-minute FCM TTL; there is no durable retry worker. A push acceptance response is not proof of display. Missed alerts remain visible as orders in the application. Mock development previews do not send real FCM messages.

**Configuration:** Enable the required FCM APIs in the Firebase project, generate a Web Push certificate, and set only its public key as `VITE_FIREBASE_VAPID_KEY` in Netlify (available to the build and function). The existing Firebase Admin service account needs FCM sending permission. FCM itself is a no-cost Firebase service; Netlify usage remains subject to its plan limits. Test an authorized owner device on the deployed origin using the app's test notification and an approved order. Keep private credentials out of README and source.

## Feature inventory

### Customer application

- Guest-first browsing, anonymous Firebase identity, optional saved contact details and editable customer profile without a customer password or OTP.
- Owner-controlled customer storefront modes: Catalogue (one card with size/price dropdown) or Individual (one card per enabled variant with the same parent image, stable IDs and own price). The owner dashboard quick action persists the preference via settings; owner product management is unchanged. Customer account refreshes pick up changes without duplicating catalogue data.
- Mobile-first product catalogue, category chips and compact category/price-range filters beside the product count, product name/keyword/description/category search, alphabetical and price sorting, product detail views and image fallback. Filters match any available current pack or per-kg price without extra API calls.
- Shared English, Hindi and Hinglish grocery aliases, partial word matching, one-edit typo tolerance and browser-supported voice search.
- Packaged products with selectable sizes; loose products with per-kg prices, grams, minimum weights, configurable weight rounding, compact 250 g increments and a weight/budget calculator.
- Original and offer prices displayed side by side on the unchanged closed catalogue selector; the compact opened size list shows only weight and current selling price in ascending order. Variant selection beside fixed-footprint Add/quantity controls; cart subtotal and locally persisted cart.
- Favourites always use a grouped product card and all available size/price options, even when Home uses Individual mode; optimistic UI updates and serialized favourite writes.
- Automatic customer catalogue rendering in 20-card batches on scroll, using the existing cached catalogue without extra database reads.
- Checkout for shop pickup or delivery; minimum ₹500 product subtotal for delivery, manually verified 10 km radius, future optional preferred date/time in IST, special instructions and required consent.
- Cash/direct UPI selection and payment-at-fulfilment information; no payment processing or automatic reconciliation.
- My Orders, current status, completed history, cancellation before acceptance, printable receipt, Buy Again and manually opened WhatsApp enquiry links.
- Store branding, hours, announcements, contact information, theme toggle, compact navigation and responsive purple/lavender light/dark UI.
- Cart jelly-bag mascot with sad (₹0), smiling (above ₹0), toothy grin (₹500+) and golden sparkling expression (₹1,000+); blink, bounce, idle motion and reduced-motion handling.
- PWA install/download control where the browser provides a native prompt, cached public catalogue/cart and limited offline browsing. Checkout and account mutations require connectivity.

### Owner application

- Separate password-authenticated owner portal, verified role access, sign-out and independently installable PWA.
- Dashboard with Accepted and Completed counts, accepted-only recent orders, refresh and optional browser-based new-order sound.
- Optional owner-only FCM push alerts, device registration/removal, and test-notification action; separate from the in-app sound.
- Order list/history and customer details, status colours, Accept, Reject and Mark Completed controls, formatted WhatsApp link and synchronized customer status.
- Product creation/editing, title-case display, descriptions, keyword aliases, packaged/loose variants, prices, offers, minimum weights, reversible customer visibility and confirmed permanent deletion.
- Product and category search, voice search where supported, category filter, sorting, multi-product selection and bulk price updates (up to 100 changes per request).
- Category creation/editing/deletion and default grocery categories; permanent Other category receives products from deleted categories.
- CSV upload/export, stable product/variant IDs, repeat-safe updates, additional size variants, unchanged rows skipped and invalid rows rejected without applying their changes.
- Persistent import summary with added, updated, unchanged and rejected row counts, product/variant counts, original row numbers, reasons and downloadable error CSV.
- Manual image upload/file input, replacement, up to three product images, client-side WebP compression and logo upload. Product image editing includes local crop, brightness and plain-background removal with tolerance, preview and cancel; changed images upload only on Save product. Existing remote images require CORS support. Missing/broken images use placeholders.
- Customer records grouped by normalized name + phone (display grouping, not authentication); search, order summaries and manual contact links.
- Daily/weekly/monthly analytics: completed order count, value, product popularity and Chart.js chart. Popularity counts order lines, not physical units or grams.
- Store settings (brand, opening information, contacts, UPI, availability, rounding), order/product exports, manual JSON backup/restore and retained deletion-request processing.
- Responsive navigation and shared light/dark styling, dismissible four-second notifications. Offline owner shell displays a reconnect message rather than private records.

### CSV contract

Use one row per sellable variant. Example (illustrative only; category must exist in the store):

```csv
Product Name,Category,Type,Size,Price
Basmati Rice,Grains & Pulses,loose,1 kg,80
Wheat Flour,Flour & Rice,packaged,5 kg,250
```

Required columns: Product Name, Category, Type, Size, Price. Optional columns: Offer Price, Minimum Weight (g), Description, Image URL, Product ID and Variant ID. The parser supports documented aliases and up to 500 rows; the API also imposes a 100,000-character request-body limit, so large CSVs may need to be split. Prices are in INR, must be greater than zero and have at most two decimal places. Loose items use a 1 kg selling unit and a per-kg price.

Use the **Products** tab's Download CSV for round-trip import: it includes stable IDs. Without IDs, matching uses normalized product name + category and variant type/size. Blank optional fields preserve existing metadata, conflicting duplicates and invalid IDs are rejected, and legacy soft-deleted products are treated as hidden and remain hidden on CSV updates. Permanently deleted IDs are rejected; importing by name without IDs can create a new product. Formula-like CSV cells are escaped on export. The older Owner export is a legacy report, not the canonical round-trip template.

### Product visibility and deletion

The owner can choose **Not Visible to Customer** to hide a product without removing its sizes, images or prices, or **Make Visible to Customer** to restore it. **Delete Product** requires an explicit confirmation and permanently removes the product and its variants from the active database. Existing order snapshots, revisions and analytics are preserved. The updated editor rejects stale edits to a deleted product. Existing favourite links and legacy stock entries are removed. The customer catalogue uses its normal refresh/cache behavior, and new checkout attempts require live available products.

### Image handling

The owner authenticates to obtain signed Cloudinary upload parameters. Images are resized to at most 800 px and encoded as WebP at progressively lower quality, targeting 100 KB (not a guaranteed cap; input limit 15 MB). The API validates returned product URLs against the configured Cloudinary origin/cloud.

The Image Library and new-product automatic matching were retired. Before removing legacy registrations, a migration resolves and preserves images already used by products, including hidden and deleted products. Only known unused app-managed registrations can enter the bounded signed cleanup queue; referenced images, logos and unrelated uploads are protected. Confirmed permanent product deletion also queues exact app-managed images if no other product, logo or legacy category uses them. Unknown or shared images are kept. Cleanup is bounded and retryable on owner dashboard visits; this is not a general Cloudinary deletion feature. Actual production migration/deletion and provider backups require separate verification.

## Authentication and authorization

Authentication (AuthN) identifies a user. Authorization (AuthZ) decides which operations and records that identity may access. The customer profile name and phone are not verified identity factors.

| Access | Authentication | Authorization |
| --- | --- | --- |
| Public guest | None required for configuration/catalogue | Only explicitly projected public product/category/settings data. No private dashboard. |
| Customer | Firebase anonymous sign-in when account functionality is needed | Verified anonymous UID; read own profile, favourites, indexed order history and customer signal; create/cancel eligible own orders and update own profile/favourites. |
| Owner | Firebase email/password login | Server requires password provider AND matching `/store/userRoles/{uid} = owner`. Manage store data, access owner pages, upload images and export/restore. |
| Other authenticated identity | Token may be valid | No owner authorization; unknown providers/unassigned password users cannot access owner resources. |

**Current controls**

- Firebase web SDK obtains an ID token; private API requests send `Authorization: Bearer <ID token>`.
- Backend verifies the token with revocation checking before handling private requests; determines role from provider and stored UID role rather than trusting a browser-supplied role.
- Privileged mutations enforce authorization in the domain layer. Customer-related order decisions validate the order UID.
- RTDB rules deny direct client reads/writes by default. Only authorized owner/customer change-marker reads are allowed. Orders have indexes on `status` and `createdAt`.
- Realtime signals are opaque change markers, not private order payloads; full private data is fetched via the API.
- Server-side price recalculation, request size/shape limits, validated identifiers, integer money/weight calculations, duplicate-order idempotency and transaction-protected state transitions.
- Cloudinary signing occurs server-side; public web configuration is not a service-account credential or an authorization mechanism. Service account and signing secrets belong only in server environment variables.
- Private API responses use `Cache-Control: no-store`; service workers avoid authenticated API caching. Root and owner scopes are separated.
- Netlify includes anti-framing, no-sniff, referrer and permissions policies. Diagnostic logs use fixed failure categories instead of raw credential/token messages.
- Optional distributed rate limiting is described below. It is not automatically enabled by the source code.

**Privacy caveats:** Anonymous sessions are browser/device-bound; losing the session may make old orders inaccessible. A browser account is not proof of phone ownership. Owner access includes sensitive customer records. JSON backups contain personal data and must be encrypted in storage, access-restricted and never committed. The customer deletion-request menu was removed but legacy request/processing code remains and checkout text still references that menu. Align the notice and an approved deletion/contact workflow before claiming privacy compliance. No legal compliance certification or security penetration test is implied by these controls.

## Backend API

All calls use `/api/<action>`, rewritten by Netlify to `netlify/functions/api.mjs`. JSON POST mutations return a result or sanitized error. Read-only catalogue responses may be cached; private responses are not.

| HTTP | Action(s) | Purpose / access |
| --- | --- | --- |
| GET | `config`, `catalog` | Public Firebase web configuration and enabled product/catalogue projection. |
| GET | `dashboard` | Customer's own account or authorized owner dashboard; owner query flags select detail level. |
| GET | `staffPage?kind=orders/products` | Owner-only cursor pagination (20 orders / 30 products). |
| POST | `orderHistory` | Owner-only filtered historical orders, 20 matches per page; body contains optional status, period, date bounds, type, name, phone and cursor. |
| GET | `backup` | Owner-only versioned JSON snapshot; excludes legacy activity logs and external rate counters. |
| POST | `place`, `cancel`, `saveProfile`, `favourite` | Customer order submission/cancellation, profile and favourite changes. |
| POST | `accept`, `reject`, `status` | Owner decisions exposed in current order UI; status supports completion. |
| POST | `product`, `productState`, `category`, `bulk`, `importProducts` | Owner catalogue management and bulk/CSV writes. Product state: hide/show or purge with explicit confirmation; old cached delete/recover requests remain soft. |
| POST | `upload` | Owner Cloudinary upload signature, not file proxy. |
| POST | `settings`, `restore`, `processDeletion` | Owner settings/recovery and retained privacy processing. |
| POST | `pushStatus`, `pushRegister`, `pushRefresh`, `pushRemove`, `pushRevokeOthers`, `pushTest` | Owner-only device metadata, registration/refresh, revocation and rate-limited test alerts. Raw registration tokens are not returned. |
| POST | `revise`, `confirm`, `staffCancel`, `resolveCancellation`, `requestDeletion` | Retained legacy operations; not all are available in current UI. Customer/owner access differs by action. |

Usual responses include 400 validation, 401 unauthenticated, 403 unauthorized, 404 unknown/missing resource, 409 state conflict, 413 oversized body, 429 rate limit and 500 unexpected errors. Unknown operations are rejected. This API is not a formal versioned public contract yet.

## Database design

Realtime Database uses a denormalized JSON tree. The app stores integer paise for money, grams for loose quantities, unit counts for packaged quantities, millisecond timestamps and daily analytics keys derived in Asia/Kolkata. Product and order IDs are stable keys.

| Path (under /store unless specified) | Data and purpose |
| --- | --- |
| `products/{productId}` | Name, category, keywords, description, images, visibility/deletion flags and nested variants (prices, offers, type, label, weight rules). |
| `categories/{categoryId}` | Category name, position and enabled flag; fixed Other fallback. |
| `shopSettings` | Public-facing configuration plus order availability/rounding and customer display mode; explicitly selected for public responses. |
| `customers/{uid}` | Customer contact/address and consent timestamp. |
| `favourites/{uid}/{productId}` | Customer saved-product lookup. |
| `orders/{orderId}` | Customer-linked order snapshot, computed line prices, fulfilment/payment details, status and timestamps. |
| `customerOrders/{uid}/{orderId}` | Denormalized index of a customer's order IDs; avoids scanning every store order. |
| `idempotencyKeys/{uid}/{requestId}` | Maps a submission key to an existing order ID, preventing duplicate checkout. |
| `dailyAnalytics/{day}` | Completed count, revenue in paise and per-product order-line totals, updated on completion. |
| `userRoles/{uid}` | Explicit owner role assignment, inaccessible to direct client reads or writes. |
| `signals/staff`, `signals/customers/{uid}` | Small role-scoped change markers for event-triggered refresh. |
| `deletionRequests/{uid}` | Legacy request/processing state; completed privacy action removes identifying information from orders and related customer data. |
| `orderRevisions`, `inventory`, `inventoryTransactions` | Retained compatibility records; not active inventory or revision-management UI. |
| `imageMigration`, `imageDeletion`, former `imageLibrary` | Image retirement progress, pending/deleted asset protection and legacy read compatibility. |
| `/sunnyRateLimits/{hashedKey}` (outside /store) | Optional per-bucket fixed-window request counters; no raw UID or IP in counter key. |
| `/ownerPushDevices/{originHash}/{deviceId}` (outside /store) | Server-only owner device registration (UID, FCM token, timestamps); at most 20 active devices per origin, 90-day expiry, excluded from store backups. |

Catalogues and order-line prices are intentionally different: catalogue prices may change, while submitted order lines preserve the server-quoted price for that order. Backups and analytics use the stored data; never use live customer values in development fixtures.

### Existing indexes

RTDB rules declare two indexes under `orders`:

| Index | Current query |
| --- | --- |
| `status` | Owner fetches active orders via equality queries on operational statuses. |
| `createdAt` | Latest five orders and newest-first 20-row history pages; timestamp + key cursor disambiguates equal timestamps. |
| Record key (built-in ordering) | Product pagination endpoint sorts by key with a 30-row cursor. |

There are no Firestore composite indexes or SQL indexes in this architecture.

## Performance and database optimization

### Already implemented

| Optimization | Why it matters |
| --- | --- |
| UID-to-order index | Avoids reading/scanning the entire orders collection for each customer. |
| Indexed active-order/history queries | Fetches selected order subsets; avoids unrestricted historical scans on the default owner dashboard. |
| Selective dashboard collection reads | Normal dashboard omits unrelated favourites, revisions and idempotency data; product/customer/full views still use broader reads. |
| Targeted profile/favourite updates | Writes only affected paths (and atomic markers); favourite validation reads the relevant product instead of all store data. |
| Change-marker subscription + fallback | Avoids continuously polling full dashboards; fallback 3 minutes when a listener is established, otherwise 1 minute. Hidden/offline views avoid ordinary refreshes. |
| Coalesced public and account requests | In-flight config/catalogue/account work can be shared instead of duplicated. |
| Optimistic favourites / in-memory variant selection | Immediate UI feedback; fewer redundant toggles/re-renders, with server persistence and error handling. |
| Public HTTP cache + local catalogue/cart | Public catalogue response has 20-second cache policy; cached catalogue supports startup/offline browsing. No private API caching. |
| Precomputed daily analytics | Completion writes update summaries; charts need not rescan all history to calculate revenue. |
| Image optimization and lazy loading | Compressed images, CDN URLs, placeholder fallback; customer worker caps cached Cloudinary images at 80 entries. |
| Lazy SDK/chart imports and build hashing | Loads Firebase/Chart.js when required; Vite versions offline bundles and workers. |
| One-edit local search | No per-keystroke server queries or paid translation/search APIs. Catalogue size still governs cost. |

### Optional distributed rate limiting

Set a strong, random **server-only** `SUNNY_RATE_LIMIT_SECRET` in Netlify to enable HMAC-keyed Firebase counters. Public catalogue uses trusted Netlify client IP when available; private operations use verified UID. Each limited request adds one small transaction outside the store tree. Default per-minute limits:

| Bucket | Limit | Bucket | Limit |
| --- | ---:| --- | ---:|
| catalogue | 120 | dashboard / staffPage / generic read | 60 each |
| orderHistory | 40 | | |
| place | 10 | favourite | 90 |
| saveProfile | 15 | upload | 30 |
| backup | 3 | restore | 2 |
| other mutations | 40 | | |

`SUNNY_RATE_LIMITS_JSON` overrides individual limits (positive integers up to 10,000). Excess requests return 429 with Retry-After. If the secret is unset, limits are disabled; unauthenticated requests without a trusted IP skip the IP limit. Inactive counters require a deliberate retention policy. Production activation and cost have not been verified.

### Engineering recommendations

These are review findings and proposed work, **not implemented features**. Priorities reflect expected correctness, security and growth impact; actual savings require production measurements.

| Priority | Current observation | Recommended improvement |
| --- | --- | --- |
| P0 – privacy and correctness | Checkout promises a deletion menu that no longer exists; anonymous browser identity is not verified phone ownership. | Align consent text with an accessible approved data-request workflow; define retention and deletion rules, including backups and Auth accounts. Decide whether optional verified account recovery is needed. |
| P0 – order correctness | Delivery fee starts at zero and current owner controls do not set it despite checkout messaging; radius check is manual. | Decide whether fees are intentionally external or should become an explicit owner acceptance/approval field; persist final charge and test it end-to-end without restoring unnecessary workflow complexity. |
| P0 – abuse protection | Rate limiting is optional, and verification occurs before limits on private routes. Direct Admin SDK calls bypass client security rules. | Confirm production rules/roles, enable appropriate limits, assess a trusted edge limit/App Check for pre-auth abuse, and monitor auth failures/429s. Keep secrets in deployment settings; add least-privilege access and rotation procedures. |
| P1 – transaction scope | Most complex mutations run a transaction over the entire `/store` tree; cloning, downloading and retrying large state can increase bandwidth/contention even for one product edit. | Start with independent product/settings writes and narrow validation, then redesign orders around atomic multipath updates and scoped transactions. Preserve price snapshots, idempotency, analytics and permission checks; never replace transactional correctness with unsafe read-then-write. |
| P1 – N+1 history reads | Customer dashboard reads the index, then makes one order read per indexed ID; all history is returned. | Add a bounded per-customer order-summary projection maintained atomically with orders, sort by timestamp/key, page history and fetch full receipts on demand. Measure bandwidth/latency before and after. |
| P1 – dashboard overfetch | Customer/Owner tabs request full orders, customers, products and legacy inventory, and Products tab can read the whole product collection. | Split API views into paginated resources; lazy-load selected details and remove unused fields. Batch only needed data; return response metadata rather than loading unrelated collections. |
| P1 – global catalogue search/indexes | Browser matching covers loaded products; owner product page endpoint exists but does not guarantee search across unloaded pages. CSV matching repeatedly scans products. | Add normalized, server-maintained category/name lookup structures, keyed by stable IDs. For CSV, build a lookup map once per batch. Keep shared alias rules, bounded search results and cursor pagination. Choose additional .indexOn fields only for actual RTDB queries. |
| P1 – retention | Orders, idempotency keys, analytics, migration tombstones and inactive rate-counter entries can grow indefinitely. | Define approved retention per data type. Archive/page old records, expire submission keys only after a safe retry period, and delete stale counters in bounded maintenance. Preserve required history and migration protections. |
| P1 – backup and recovery | Full backup/restore is privileged and broad; restore pauses ordering, but validation is primarily structural. | Exclude secrets/extra data, add schema/version validation, preview/dry-run, explicit re-authentication and checksums; test rollback/recovery in an isolated environment. Avoid automatic destructive restores. |
| P2 – refresh efficiency | One broad staff signal can refresh a dashboard due to unrelated mutations, and every public catalogue miss reads multiple collections. | Introduce versioned resource-specific signals, conditional/catalogue version responses and a compact public catalogue projection; debounce refreshes. Keep public caches free of personal data. |
| P2 – frontend maintenance | Large shop/staff modules and one substantial shared CSS file concentrate many concerns. | Gradually extract catalogue, cart, checkout, owner orders, CSV and settings modules; split styles by responsibility and retain shared tokens. Consider list virtualization and search index memoization when catalogue measurements justify them. |
| P2 – robustness | The import limit combines 500 rows with a smaller generic request limit; browser speech/camera/install behavior varies. | Preflight CSV byte size, handle chunked/ resumable imports with clear partial outcomes if needed, verify file capture/browser install, and strengthen error and accessibility regressions. |
| P2 – tests/operations | Emulator tests cover rules, but live integrations and provider configuration are distinct. | Expand API integration and concurrency tests (double completion, racing CSV, charge and restore); add dependency/secret scanning and security header testing. Remove obsolete routes only after compatibility review. |

### Recommended monitoring

Establish a baseline before changing infrastructure: API p50/p95 latency by action, requests/error rates and 429s; RTDB bytes downloaded, storage, connections, transaction retries and dashboard payload sizes; catalogue count, orders per user, CSV processing time, Cloudinary upload transformations/bandwidth and Netlify function invocation usage. Check cache hit behavior and mobile performance with representative **synthetic** data. RTDB cost is driven by downloaded data/storage and connection/usage limits, not a Firestore-style per-document read pricing model.

The first database project should be **reducing transaction scope and dashboard overfetch**, with compatibility and concurrency tests before rollout. No database migration or production change is made by this documentation update.

## Repository file reference

All 56 tracked files in the reviewed tree are described below, including hidden configuration, lockfile, test files and binary PWA icons. Generated output (`dist/`), installed dependencies (`node_modules/`), credentials, backup files and Git internals are not source files.

### Root configuration and documentation

| File | Purpose |
| --- | --- |
| [`.env.example`](.env.example) | Lists Firebase web/Admin, Cloudinary and optional rate-limit environment variable names. Template only; never put live secrets here. |
| [`.gitignore`](.gitignore) | Excludes environment files, dependencies, build output, local backups, service-account files and test/emulator artifacts. Helps prevent accidental commits; not a substitute for secret scanning. |
| [`.nvmrc`](.nvmrc) | Pins the recommended Node.js major (22). Keeps local and CI runtime aligned. |
| [`README.md`](README.md) | Main engineering overview, architecture, features, API, database, security, optimization, file reference and setup guide. |
| [`package.json`](package.json) | Defines project metadata, runtime/development dependencies and dev, test, build and browser-test commands. |
| [`package-lock.json`](package-lock.json) | npm-generated dependency resolution/lockfile for repeatable `npm ci` installations. Update through npm, not manual edits. |
| [`vite.config.js`](vite.config.js) | Multi-entry customer/owner bundle, output configuration and guarded development demo flag; also hashes and precaches build assets in both service workers. |
| [`vitest.config.js`](vitest.config.js) | Configures unit test discovery under `tests/unit/`. Separates fast domain tests from browser/emulator tests. |
| [`playwright.config.js`](playwright.config.js) | Mobile Chromium browser test setup, one worker, isolated local built-demo web server and test directory. |
| [`netlify.toml`](netlify.toml) | Declares build/publish/functions paths, API rewrite, legacy admin redirect and baseline HTTP security headers. |
| [`.github/workflows/checks.yml`](.github/workflows/checks.yml) | CI on pushes and PRs: install dependencies, unit tests/build, Chromium browser tests and separate Auth/RTDB emulator security checks. |
| [`docs/FEATURES.md`](docs/FEATURES.md) | Living list of implemented customer, owner, data and PWA behavior mapped to source files. Record limitations and removed functionality here. |
| [`docs/TASKS.md`](docs/TASKS.md) | Implementation tracker and historical verification log, distinguishing completed code from pending tests/live validation. |
| [`docs/frozen-requirements.md`](docs/frozen-requirements.md) | Original V1 requirements and planned design. Historical reference; superseded where it mentions old admin, inventory or order scope. |
| [`docs/handover.md`](docs/handover.md) | Operational setup and handover for Firebase, Cloudinary, Netlify and day-to-day store tasks. Check current code/README before following older instructions. |
| [`docs/pilot.md`](docs/pilot.md) | Pilot acceptance checklist and emulator test instructions. Historical scenarios may need updating to match current simplified UI. |
| [`docs/source-notes.md`](docs/source-notes.md) | Records the provenance and context of original requirements; helps trace original scope, not current behavior. |

### Customer and owner frontend

| File | Purpose |
| --- | --- |
| [`public/index.html`](public/index.html) | Customer HTML entry point with brand header, loading shell, notices, theme metadata and manifest; initializes `shop.js`. |
| [`public/owner/index.html`](public/owner/index.html) | Owner HTML entry point with independent manifest, owner styling hook, loading shell and notification surface; initializes `staff.js`. |
| [`public/css/store.css`](public/css/store.css) | Shared customer/owner styles: responsive layouts, purple theme, cards, modals, navigation, status colors, cart mascot motion and accessibility/reduced-motion rules. |
| [`public/js/core.js`](public/js/core.js) | Shared DOM/form helpers, formatting, toasts, browser storage, Firebase sessions, ID-token API client, change-marker listener, request coalescing and downloads. |
| [`public/js/shop.js`](public/js/shop.js) | Main customer application orchestration: catalogue/search, variants, cart, favourites, checkout, profiles, orders, native prompt and responsive navigation. |
| [`public/js/owner-push.js`](public/js/owner-push.js) | Owner Web Push permission, registration token lifecycle, Settings controls and logout cleanup. |
| [`public/js/staff.js`](public/js/staff.js) | Owner application orchestration: login, dashboard/orders, product/category editing, pagination/search, image compression/upload, CSV, analytics, settings and exports. |
| [`public/js/search.js`](public/js/search.js) | Shared Unicode tokenization, grocery alias dictionary, bounded one-edit fuzzy matching, voice locale and budget-to-weight calculation. No external search service. |
| [`public/js/image-edit.js`](public/js/image-edit.js) | Local owner product image edit dialog, bounded canvas crop, brightness and edge-connected background removal; no provider requests until the existing save flow. |
| [`public/js/product-csv.js`](public/js/product-csv.js) | CSV parser, header aliases, row validation metadata and formula-safe CSV/error export; server applies authoritative import rules. |
| [`public/js/faq.js`](public/js/faq.js) | Static FAQ text about ordering, fulfilment and payment. Small standalone content module; not a separate FAQ service. |
| [`public/js/preview-demo.js`](public/js/preview-demo.js) | Browser-only synthetic demo data and mock API for guarded development previews; reuses domain logic and persists demo state in session storage. External uploads disabled. |

### PWA assets

| File | Purpose |
| --- | --- |
| [`public/static/manifest.webmanifest`](public/static/manifest.webmanifest) | Customer app identity, start URL, standalone display, scope, icons and current theme/background colors. |
| [`public/static/sw.js`](public/static/sw.js) | Customer service worker precaches the shell/build assets, caches public Cloudinary images and provides offline fallback; avoids owner/private API requests. |
| [`public/static/owner/manifest.webmanifest`](public/static/owner/manifest.webmanifest) | Independent owner installation identity, scoped launch route, icons and theme. |
| [`public/static/owner/sw.js`](public/static/owner/sw.js) | Owner-scoped static shell worker, FCM data-only push handler and notification-click navigation; no private API caching. |
| [`public/static/icons/sunny-192.png`](public/static/icons/sunny-192.png) | 192×192 raster app/favicon asset shared by both PWA identities. |
| [`public/static/icons/sunny-512.png`](public/static/icons/sunny-512.png) | High-resolution maskable PWA icon for installation/launcher use. |

### Backend, Firebase and server services

| File | Purpose |
| --- | --- |
| [`netlify/functions/api.mjs`](netlify/functions/api.mjs) | Main HTTP API entry point: initializes Firebase Admin, verifies tokens/role, reads scoped data, issues Cloudinary signatures, rate-limits and invokes transactional domain logic. |
| [`server/owner-push.js`](server/owner-push.js) | Bounded origin-scoped owner device registry, role-gated management, FCM message sending and invalid token cleanup. |
| [`server/store.js`](server/store.js) | Central pure domain logic: roles, public projection, order quoting/transitions, product/category and CSV mutations, customer records, analytics, restore and legacy compatibility. |
| [`server/firebase-store.js`](server/firebase-store.js) | RTDB persistence adapter; performs targeted customer writes and signals or full-store transactions for complex mutations. Keeps provider persistence separate from domain rules. |
| [`server/order-history.js`](server/order-history.js) | Validated IST date ranges, status/type/name/phone matching and bounded stable history pagination shared with isolated demo. |
| [`server/rate-limit.js`](server/rate-limit.js) | Optional distributed fixed-window counters using HMAC-derived keys and transactional limits. Supplies 429 retry timing. |
| [`server/product-images.js`](server/product-images.js) | Cloudinary URL validation and asset availability/tombstone checks, protecting retiring images from reassignment. |
| [`server/legacy-image-names.js`](server/legacy-image-names.js) | Normalizes legacy product image names and validates/extracts app-managed public IDs for migration; not current automatic image matching. |
| [`server/legacy-image-migration.js`](server/legacy-image-migration.js) | Materializes existing resolved images, retires old library records, verifies references and reserves/finishes bounded cleanup batches safely. |
| [`server/retired-image-cleanup.js`](server/retired-image-cleanup.js) | Signs Cloudinary Destroy calls for eligible retired app-managed IDs; handles invalid configuration, errors, timeouts and retryable failures. |
| [`firebase/database.rules.json`](firebase/database.rules.json) | Default-deny database permissions, scoped signal reads and `status`/`createdAt` order indexes. |
| [`firebase/firebase.json`](firebase/firebase.json) | Specifies the RTDB rule file and local Auth/database emulator ports. |

### Development scripts and test suites

| File | Purpose |
| --- | --- |
| [`scripts/demo.mjs`](scripts/demo.mjs) | Starts local Vite development/preview server with disposable in-memory grocery data and mock routes sharing domain logic. Binds loopback; no production database required. |
| [`scripts/icons.mjs`](scripts/icons.mjs) | Generates the two PNG application icons with Node.js/zlib. Development utility, not runtime request code. |
| [`tests/unit/image-edit.test.js`](tests/unit/image-edit.test.js) | Local crop, file validation, brightness and background removal tests using synthetic pixels. |
| [`tests/unit/owner-push.test.js`](tests/unit/owner-push.test.js) | Tests owner-only device registration, token rotation/revocation, new-order trigger, generic payload and worker notification routing. |
| [`tests/unit/store.test.js`](tests/unit/store.test.js) | Verifies business rules, pricing, idempotency, owner/customer authorization, delivery, categories, completion analytics and privacy handling. |
| [`tests/unit/search.test.js`](tests/unit/search.test.js) | Verifies alias, fuzzy, partial and category matching and voice locale behavior. |
| [`tests/unit/product-csv.test.js`](tests/unit/product-csv.test.js) | Verifies repeat-safe upserts, stable IDs, variant changes, invalid rows, CSV parsing and protected error exports. |
| [`tests/unit/order-history.test.js`](tests/unit/order-history.test.js) | Tests history date boundaries, filter combinations, validation and cursor continuation. |
| [`tests/unit/rate-limit.test.js`](tests/unit/rate-limit.test.js) | Checks window resets, counter keys/buckets and exhausted limits using isolated test data. |
| [`tests/unit/legacy-image-migration.test.js`](tests/unit/legacy-image-migration.test.js) | Checks reference preservation, legacy retirement, blocked reassignment and Cloudinary cleanup/retry via simulated provider requests. |
| [`tests/e2e/shop.spec.js`](tests/e2e/shop.spec.js) | Mobile browser regression suite: customer-to-owner workflow, search, PWA/offline, themes, cart/mascot, layouts, owner controls and CSV summary. |
| [`tests/security/rules.mjs`](tests/security/rules.mjs) | Firebase Auth/RTDB emulator assertions for default-deny rules, role-scoped signals, direct access denial and order indexes; no production data. |

## Local development and testing

Prerequisites: Node.js 22+, npm; Java 21 for Firebase emulator checks.

```bash
npm ci
npm run dev
```

Open `http://127.0.0.1:4173/` for the customer or `http://127.0.0.1:4173/owner/` for owner demo. The local demo uses synthetic data, an owner-prefixed demo email (e.g. `owner@example.test`) and an arbitrary non-production password. The mock role mechanism is not real authentication. Never expose this demo as a production API.

```bash
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Firebase emulator security test:

```bash
npx --yes firebase-tools@15.37.0 emulators:exec --project demo-sunny-store --config firebase/firebase.json --only auth,database "node tests/security/rules.mjs"
```

The FCM, infinite-scroll and grouped-favourites changes in [PR #9](https://github.com/DynamicAk/SunnyStore/pull/9) passed [GitHub Actions run 51618872152](https://github.com/DynamicAk/SunnyStore/actions/runs/51618872152) and Netlify deploy preview. Real-device push delivery remains separately unverified.

The reviewed main commit's [GitHub Actions run](https://github.com/DynamicAk/SunnyStore/actions/runs/50599221581) completed successfully, including unit tests, Vite build, Playwright and Firebase emulator security tests. The existing tracker also records local runs (46 unit and 26 browser tests for the latest UI change). No application tests were rerun as part of this documentation-only review; real device PWA installation, live signing/cleanup, production configuration, quotas and Netlify deployment still require independent validation.

## Deployment and operations

1. Configure Firebase Authentication (anonymous and email/password) and RTDB; deploy the versioned database rules. Provision only authorized owner UID roles via trusted administration, not the browser.
2. Configure environment variables based on [.env.example](.env.example): Firebase web configuration, separately held Admin service-account settings, Cloudinary credentials and optional rate-limit configuration. Do not paste values into README or source.
3. Netlify builds `npm run build`, publishes `dist/` and deploys functions from `netlify/functions/`. Keep private server credentials out of frontend assets. The guarded demo uses shared pure domain logic, not server credentials.
4. Customer and owner have separate install scopes. Open the relevant route in a supported browser over HTTPS, use native Install/Add to Home Screen; customer install action invokes the prompt only when available. Users must confirm installation.
5. Use development previews with synthetic/isolated data; verify the preview demo guard and environment configuration before entering data. Review via PR, do not merge to production without approval.
6. Validate authentication isolation, data rules, browser installation, authorized image upload, checkout/order synchronization and backups in staging before release. Monitor deployment/CI and provider quotas.
7. Restore only an authorized valid backup with explicit confirmation; it replaces selected store data and pauses checkout. Store backups securely outside source control and separately protect Cloudinary originals.

### Maintenance conventions

- Read [FEATURES.md](docs/FEATURES.md) and [TASKS.md](docs/TASKS.md) before changes; update both in the same change when features or tasks change.
- Preserve the existing customer/owner scope, stable IDs and database compatibility. Historical requirements are not a reason to reintroduce removed functionality.
- Record implementation, tests, deployment and live-data verification separately.
- Do not commit credentials, customer data, private backups or raw logs. Keep production data out of tests.
- Use the development branch and a reviewable PR when working in development mode; never merge it without explicit owner approval.

## Project summary

Sunny Store demonstrates end-to-end application engineering: mobile commerce, a clear customer/owner access boundary, server-authoritative order rules, a reusable domain layer, Firebase-backed persistence and signals, safe bulk product updates, signed media uploads, incremental UI performance optimizations, offline-aware PWAs and automated test coverage. The architecture is appropriate for a small store, but broad transactions and dashboard reads will become expensive as data grows. Prioritize measured, scoped database changes, stronger privacy/recovery flows and operational observability before adding unrelated features or changing infrastructure.
