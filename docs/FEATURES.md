# Sunny Store — Current features

Last reviewed: 2026-12-25 | Owner push notification architecture documented.

This is the living feature inventory. "Implemented" means present in the reviewed repository, not independently verified on a live production deployment. See [TASKS.md](TASKS.md) for pending work. [Frozen requirements](frozen-requirements.md) and older pilot/handover instructions are historical where they disagree with current code or approved scope.

## Customer application

| Implemented feature | Main implementation |
| --- | --- |
| Mobile storefront, guest access and saved customer details; no customer OTP/password | public/index.html, public/js/shop.js, public/js/core.js |
| Shared English/Hindi/Hinglish alias, partial and typo-tolerant search; voice search where browser supports it | public/js/search.js, public/js/shop.js |
| Category chips, compact category and price range filter popup beside product count, sorting, catalogue browsing and product details | public/js/shop.js |
| Packaged and loose products, weight/quantity variants and budget-to-weight calculator | public/js/shop.js, public/js/search.js, server/store.js |
| Compact product cards: single-variant weight and price or one combined multi-variant price/weight selector (no duplicate price row or Option label), alongside fixed-size Add and quantity controls; crossed-out original price on the left and current offer price on the right in one row, cart and cart persistence | public/js/shop.js, public/css/store.css, server/store.js |
| Favourites and customer profile editing | public/js/shop.js, server/store.js |
| Pickup/delivery checkout, preferred date/time, payment instructions, order totals and validation | public/js/shop.js, server/store.js |
| My Orders, order status refresh, order history, receipt, repeat ordering and eligible cancellation | public/js/shop.js, server/store.js |
| Store contact and manually opened WhatsApp links | public/js/shop.js, public/js/core.js |
| Compact profile menu, responsive layout, shared purple-gradient primary/cart controls, lavender light and matching dark theme, active-navigation highlight | public/js/shop.js, public/css/store.css |

Catalogue variant choices are retained in memory across cart and catalogue re-renders. Single-variant cards keep one price and weight without a selector; loose catalogue items retain existing 250g-based increments and per-kg pricing. The product-detail variant picker and weight/budget calculator are retained. Customer and owner HTML/manifest theme colors match the shared theme; existing app icons remain unchanged. Discounted prices remain horizontal on single-variant cards and the unchanged closed multi-variant selector. Opening the catalogue selector shows a compact scrollable dialog with only weight and current selling price, lowest to highest (loose prices per kg). The product detail native selector is unchanged. The icon beside the result count opens a compact modal with scrollable category choices, optional INR minimum and maximum, Apply and Reset. Price filters match any available variant selling price (per kg for loose items), combine with search, category chips, sorting and favourites, and use the existing local catalogue without extra API reads. Existing selected variants and cart quantities are retained. The lightweight inline SVG jelly-bag companion uses the cart subtotal in paise: zero sad, positive below ₹500 smiling, ₹500 to below ₹1,000 grinning with teeth, ₹1,000 and above golden with sparkling eyes. The face updates as the cart increases or decreases, with a 2-second blink, idle jiggle and add bounce; background/offscreen and reduced-motion behavior is preserved.

### Customer catalogue infinite scroll

- The customer catalogue initially renders up to 20 matching product cards. As the shopper approaches the bottom, an IntersectionObserver appends the next 20 cards automatically without replacing the existing cards, shifting scroll position, or requesting more catalogue/database data. Images retain native lazy loading; the existing cached catalogue supplies the batches.
- Search, category/price filters, sorting, favourites and the home tab reset the displayed batch. Both Catalogue and Individual view modes share the behavior. Cart/variant state and returning from product details are preserved. A manual Load 20 more button is shown only if IntersectionObserver is unavailable; a retry button appears if rendering a batch fails. No owner pagination or API changes.

### Customer storefront display mode

- The owner-only dashboard Quick Actions toggle saves a global `shopSettings.customerProductView` preference: Catalogue (default) or Individual. Catalogue keeps the existing customer product card and size/price dropdown; Individual renders each enabled variant as a separate card with its own weight, current/old price and fixed Add/quantity controls. Every card reuses its parent product image, category and IDs; no extra product/variant records or images are created.
- Customer search, category/price filters, sorting and displayed counts operate on the chosen display units; individual price filtering matches each variant's effective price, including loose per-kg rates. Existing cart and product-level favourites keep their IDs. Opening an individual card preselects its variant in the existing detail view. Favourites always use grouped Catalogue mode regardless of the owner’s Home display preference: selecting a heart on any individual size saves the parent product exactly once, with all available sizes in its existing price/weight selector. Favourite counts reflect distinct products, and removing a grouped favourite clears the heart on every corresponding Home card. Search, category/price filters and infinite scrolling use grouped product semantics in Favourites. No settings or database changes.
- Public catalogue responses include the mode, and existing customer account refreshes read the one small setting so open customer sessions catch up on foreground/periodic sync (normally up to 3 minutes while online). Cached/offline clients retain their last known mode. The demo preview shares only this preference across tabs of the same browser, not real store data. Owner product-management cards, editing and CSV behavior are unchanged.

## Owner application

| Implemented feature | Main implementation |
| --- | --- |
| Password sign-in and owner-only role checks; no separate admin interface | public/owner/index.html, public/js/staff.js, netlify/functions/api.mjs, server/store.js |
| Dashboard with Accepted/Completed counters, accepted-only recent orders, header refresh and optional new-order sound, Customer View quick-action toggle | public/js/staff.js, public/css/store.css, server/store.js |
| Simplified order controls: Accept, Reject, Mark Completed; synchronized order status | public/js/staff.js, public/js/shop.js, server/store.js |
| Order history filters: status, IST date range, pickup/delivery, customer name, mobile number | public/js/staff.js, public/css/store.css, server/order-history.js, netlify/functions/api.mjs |
| Order summaries with customer/order details, status colors and formatted WhatsApp message | public/js/staff.js, public/css/store.css, public/js/core.js |
| Product creation/editing, images, variants, loose/packaged types, offer prices, reversible customer visibility and confirmed permanent deletion | public/js/staff.js, server/store.js |
| Product list, category filtering, search, voice input, bulk price editing | public/js/staff.js, public/js/search.js, server/store.js |
| CSV product upload/download (up to 500 rows), repeat-safe updates, stable product/variant IDs, new size variants, persistent results with row-level rejection reasons and downloadable error CSV | public/js/staff.js, public/js/product-csv.js, public/css/store.css, server/store.js |
| Category management, default grocery categories and Other fallback | public/js/staff.js, server/store.js |
| Customer list, search and analytics | public/js/staff.js, server/store.js |
| Store settings, branding, contact, hours and checkout settings | public/js/staff.js, server/store.js |
| Manual product/order exports and JSON backup/recovery | public/js/staff.js, netlify/functions/api.mjs, server/store.js |
| Compact navigation, shared purple/lavender light and dark theme, responsive product and order layouts; operational status colors unchanged | public/js/staff.js, public/css/store.css |

### Compact owner dashboard

- Accepted and Completed counters appear side by side. Recent Orders shows up to five newest accepted orders only; completed, rejected, cancelled and pending orders are excluded. Pending and revision orders remain accessible in Orders; historical orders retain their filters and actions.
- Owner footer uses a package for Products and a four-square grid for Categories to distinguish navigation. Quick Actions, new-order alerts, refresh, order transitions and customer view mode are unchanged.

### Product visibility and deletion

- The owner product action menu opens upward when the downward menu would overlap the mobile navigation. The owner product menu exposes **Not Visible to Customer**, **Make Visible to Customer**, and **Delete Product**. Hiding retains the product, all sizes, prices, images and favourites; the server excludes it from new catalogue purchases. Legacy soft-deleted products appear hidden, can be shown or edited, and remain hidden after CSV updates.
- Delete Product requires explicit confirmation and removes the product and variants from the active database, its legacy stock entries and existing favourite references. Existing orders, order revisions and analytics remain intact. Stale edit requests from the updated editor are rejected rather than recreating a removed product. Older cached clients' delete/recover actions remain non-destructive.
- After deletion, exact unreferenced Sunny Store-managed image URLs from the configured Cloudinary account enter the existing bounded signed cleanup queue, which protects other products (including hidden ones), store logos and legacy category images. Unknown or shared images are kept. A failed provider deletion retries on a later owner dashboard visit; backups/CDN caches may retain copies. Customer catalogue caches refresh on their normal schedule; checkout validates current product availability.

### CSV import behavior

- The existing required columns are Product Name, Category, Type, Size and Price; optional Offer Price, Minimum Weight, Description, Image URL, Product ID and Variant ID are supported. The Products tab export includes stable IDs for precise re-imports. Older CSVs without IDs match normalized name + category and variant type + size.
- Matching rows update changed values without replacing IDs, deleting other variants, or making hidden products visible. New sizes are added to the existing product; identical rows are skipped. Rename, category moves and size edits should use exported IDs. Ambiguous matches, stale IDs, conflicting duplicate rows and invalid values are rejected. Permanently deleted product/variant IDs are invalid; a name-only row can create a new product.
- Blank optional fields preserve existing valid values (an offer above a newly reduced price is cleared). A supplied valid Cloudinary URL replaces the primary image on an existing product; other images are preserved where possible. New products can retain up to three provided images. CSV imports do not trigger Cloudinary deletion.
- After a successful import, a single manually dismissible modal reports added, updated, unchanged and rejected **rows**, plus new product and additional variant counts. It shows the original CSV line number, product and reason for each rejection. Error CSV downloads include the original columns, line number, reason and original malformed text where applicable; cells are protected against spreadsheet formula injection. Existing ordinary four-second notification toasts are unchanged. No import history or image library is added.

## Images and data

| Implemented feature | Main implementation |
| --- | --- |
| Signed Cloudinary uploads; manual image selection/replacement; up to three product images | public/js/staff.js, netlify/functions/api.mjs, server/store.js |
| Local product image editor: crop margins, brightness, plain-background removal with tolerance, preview/reset/cancel/apply | public/js/image-edit.js, public/js/staff.js, public/css/store.css |
| WebP compression with 800px resize and target file size of 100 KB; Cloudinary URL validation | public/js/staff.js, server/store.js |
| Manual product image URLs only; generic placeholder and failed-load fallback for missing images | public/js/shop.js, public/js/staff.js, server/product-images.js, server/store.js |
| Legacy image retirement and permanent-product image cleanup on the owner dashboard: preserve existing resolved product images, remove old registrations, and clean only proven unused managed assets via signed Cloudinary Destroy requests | server/legacy-image-migration.js, server/retired-image-cleanup.js, netlify/functions/api.mjs |
| Existing notifications use shared floating, dismissible four-second toasts in both themes; no new notifications for silent cart actions | public/js/core.js, public/css/store.css, public/index.html, public/owner/index.html |
| Firebase Authentication and Realtime Database persistence; product image URL references | public/js/core.js, server/firebase-store.js, server/store.js |
| API access controls, database rules, server validation, transaction writes and order submission idempotency | netlify/functions/api.mjs, firebase/database.rules.json, server/store.js |
| Targeted profile/favourite writes, shared request handling, change-marker refresh and periodic fallback | netlify/functions/api.mjs, public/js/core.js, public/js/shop.js, public/js/staff.js |
| Partial owner pagination and optional Firebase-backed distributed rate limits | netlify/functions/api.mjs, server/rate-limit.js, public/js/staff.js |

### Image editor

- New file/camera selections show a thumbnail and Edit/Remove controls immediately. Stored product images can also be edited when their provider allows browser CORS access; failed loads leave the existing URL unchanged.
- Crop, brightness and optional background removal are processed locally on a bounded 800px canvas. Background removal is a corner-colour edge-connected flood fill with adjustable colour tolerance, not AI segmentation. Complex or similar-colour backgrounds may require manual adjustment or a different photo. Reset and Cancel are non-destructive.
- Apply replaces only the selected draft image in its original position. The existing authenticated signed WebP upload runs only on Save product; unchanged images reuse their URLs and image count remains capped at three. Replaced remote assets are not overwritten or automatically deleted. No new paid service, backend API, or database schema.

## Owner order history filters — 2026-12-22

- Compact scrollable dialog beside Order History with Completed/Rejected/Cancelled, Today/Yesterday/Last 7 days/Last 30 days/custom dates (IST), Pickup/Delivery, partial customer name and mobile number. Filters combine; Apply and Reset update history only, preserving active orders and existing order cards.
- Owner-only authenticated POST orderHistory reads the existing createdAt index newest-first with stable cursor pagination. A request scans at most three bounded batches; sparse results can continue via Search older orders. No new database schema, customer-data cache, URL search parameters or logged search values. Filters clear at sign-out or offline transition.

## PWA, deployment and testing

- Customer and owner installable PWA manifests and service workers; customer offline catalogue/cart and owner offline shell: public/static/. The customer header has a compact install/download button beside the brand that appears only when the browser supplies an eligible native install prompt. It invokes that prompt directly from the tap and is hidden in standalone mode and after installation. Browser confirmation is required; browsers that do not supply a prompt retain their ordinary browser-menu installation flow (public/js/shop.js, public/css/store.css).
- Automated build and checks: .github/workflows/checks.yml, vite.config.js, netlify.toml.
- Unit, browser and Firebase emulator security tests: tests/.
- Secrets are configured outside client bundles; see .env.example and README.md. Do not document live credentials or customer data.

### Owner-only web push notifications

- See the [README owner web push notification flow](../README.md#owner-web-push-notification-flow) for the registration and order-delivery diagrams, component responsibilities, setup and delivery limitations.

- Owner Settings includes optional new-order push alerts, device status, enable/disable, a Firebase test-message action, and removal of other registered devices. Only an authenticated owner can register, list safe device metadata, remove devices or test. Device registrations use the existing owner service worker and public `VITE_FIREBASE_VAPID_KEY`; no additional package, continuously running server or Firebase Cloud Functions deployment.
- The Netlify order API sends an FCM data-only message after a newly committed order, not for idempotent repeats, rejected requests or order status changes. Device delivery is scoped to the request origin and active owner roles; token records are stored in a separate default-denied RTDB root `ownerPushDevices`, outside store backups and transactions. Device identifiers and timestamps are returned to their owner; tokens are not returned, logged or included in backups.
- The worker displays fixed generic notification text and opens the authenticated owner Orders page. Existing in-app sound, customer worker and offline behavior are preserved. Device registration refreshes on sign-in/reopening and periodically on foreground; old registrations expire after 90 days, invalid FCM tokens are removed, and explicitly revoked devices require opt-in again. Logout attempts server removal and client unsubscribe; if both fail, users must revoke from another device or block notifications locally.
- Requires a valid public Web Push certificate and enabled FCM APIs/service-account permissions. Real delivery depends on browser/OS settings, connectivity and Firebase/Netlify availability. Delivery is best-effort after commit (no durable retry worker); rejected FCM requests do not roll back orders. Dev mock previews do not send real notifications. Use a real device on the deployed origin for final verification; preview and production are separate origins.

Implementation: `public/js/owner-push.js`, `public/js/staff.js`, `public/js/core.js`, `public/static/owner/sw.js`, `server/owner-push.js`, `netlify/functions/api.mjs`.

## Scope and limitations

- Customer and Owner are the only active roles. No separate admin dashboard or active inventory-management UI; legacy inventory-shaped fields/code may still exist for compatibility.
- Order UI exposes three owner decisions. Older status/revision/cancellation paths still exist in backend code; do not present them as current owner actions.
- Customer-facing privacy/deletion request menu entries are removed; owner deletion-processing code and backend routes still exist. Retain or change deliberately, not by assumption.
- Global owner search across all unloaded product pages is not complete. Rate limiting is optional and requires configuration; production activation is not established by this review.
- Image Library, automatic matching for new products, reusable image picker, category defaults, asset listing and public-facing owner deletion controls are removed. Manual upload, camera, replacement, CSV image URLs and generic placeholders remain. On the first authenticated owner dashboard request with Cloudinary configured, existing automatically resolved images are saved as ordinary product URLs, then legacy library records are removed. Only exact app-generated IDs from known library registrations (including retry records) that are unreferenced by products, store logo or legacy category images are queued for cleanup. Permanent product deletion can also queue exact managed IDs from the removed product, after protecting all remaining references. Unknown/unmanaged assets are not deleted. Pending assets cannot be reassigned; cleanup runs in batches of up to five with at least 60 seconds between attempts, using server-side signed Destroy requests. If cleanup fails, it remains pending for later owner dashboard visits; no general deletion API remains. Temporary legacy read compatibility prevents missing images before migration and can be removed once production migration is verified. Live deletion and deployment are not yet verified. Cloudinary backups and cached copies may persist.
- Paid-service quotas, deployed behavior and test results require separate verification.

## Engineering documentation review — 2026-12-22

- Expanded [README.md](../README.md) with all 52 tracked file descriptions, technology stack, architecture, order/data flow, feature inventory, AuthN/AuthZ, API contract, RTDB schema/indexes, existing optimizations and prioritized recommendations.
- No product, API, database or UI behavior was changed. Clarified the active simplified order controls versus legacy routes, current delivery-fee behavior, CSV price/request limits and the retained deletion-workflow limitation.
- [CI for the reviewed main commit](https://github.com/DynamicAk/SunnyStore/actions/runs/50599221581) succeeded, including emulator security checks; live production deployment and service configuration remain unverified.

## Maintenance

For every future change, update this inventory and TASKS.md in the same change. Record added/changed/removed features and their actual file paths, distinguish code implementation from test/deployment verification, and never add secrets or personal customer data. Keep historical requirements separate from current functionality.
