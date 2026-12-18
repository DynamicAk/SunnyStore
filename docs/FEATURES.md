# Sunny Store — Current features

Last reviewed: 2026-12-18 | Updated for minimalist image management, safe deletion and floating notifications.

This is the living feature inventory. "Implemented" means present in the reviewed repository, not independently verified on a live production deployment. See [TASKS.md](TASKS.md) for pending work. [Frozen requirements](frozen-requirements.md) and older pilot/handover instructions are historical where they disagree with current code or approved scope.

## Customer application

| Implemented feature | Main implementation |
| --- | --- |
| Mobile storefront, guest access and saved customer details; no customer OTP/password | public/index.html, public/js/shop.js, public/js/core.js |
| Shared English/Hindi/Hinglish alias, partial and typo-tolerant search; voice search where browser supports it | public/js/search.js, public/js/shop.js |
| Category filters, product sorting, catalogue browsing and product details | public/js/shop.js |
| Packaged and loose products, weight/quantity variants and budget-to-weight calculator | public/js/shop.js, public/js/search.js, server/store.js |
| Product and offer prices, original price display, fixed-size quantity controls, cart and cart persistence | public/js/shop.js, public/css/store.css, server/store.js |
| Favourites and customer profile editing | public/js/shop.js, server/store.js |
| Pickup/delivery checkout, preferred date/time, payment instructions, order totals and validation | public/js/shop.js, server/store.js |
| My Orders, order status refresh, order history, receipt, repeat ordering and eligible cancellation | public/js/shop.js, server/store.js |
| Store contact and manually opened WhatsApp links | public/js/shop.js, public/js/core.js |
| Compact profile menu, responsive layout, light/dark theme and shared styling | public/js/shop.js, public/css/store.css |

## Owner application

| Implemented feature | Main implementation |
| --- | --- |
| Password sign-in and owner-only role checks; no separate admin interface | public/owner/index.html, public/js/staff.js, netlify/functions/api.mjs, server/store.js |
| Dashboard, order counts, refresh and optional new-order sound | public/js/staff.js |
| Simplified order controls: Accept, Reject, Mark Completed; synchronized order status | public/js/staff.js, public/js/shop.js, server/store.js |
| Order summaries with customer/order details, status colors and formatted WhatsApp message | public/js/staff.js, public/css/store.css, public/js/core.js |
| Product creation/editing, images, variants, loose/packaged types, offer prices, disabling/deletion | public/js/staff.js, server/store.js |
| Product list, category filtering, search, voice input, bulk price editing | public/js/staff.js, public/js/search.js, server/store.js |
| CSV product upload/download, validation, duplicate/invalid row handling (up to 500 rows per import) | public/js/staff.js, server/store.js |
| Category management, default grocery categories and Other fallback | public/js/staff.js, server/store.js |
| Customer list, search and analytics | public/js/staff.js, server/store.js |
| Store settings, branding, contact, hours and checkout settings | public/js/staff.js, server/store.js |
| Manual product/order exports and JSON backup/recovery | public/js/staff.js, netlify/functions/api.mjs, server/store.js |
| Compact navigation, shared theme, responsive product and order layouts | public/js/staff.js, public/css/store.css |

## Images and data

| Implemented feature | Main implementation |
| --- | --- |
| Signed Cloudinary uploads; manual image selection/replacement; up to three product images | public/js/staff.js, netlify/functions/api.mjs, server/store.js |
| WebP compression with 800px resize and target file size of 100 KB; Cloudinary URL validation | public/js/staff.js, server/store.js |
| Owner Image Library: bulk upload up to 30 named images per category, editable filename suggestions, reuse existing images, manual product override, and an owner search/preview gallery | public/js/staff.js, public/js/images.js, server/image-manager.js, server/store.js, netlify/functions/api.mjs |
| Automatic exact normalized-name matching within category, ignores explicit pack sizes; applies to existing/new/CSV products without copying image URLs into manual fields | server/image-manager.js, server/store.js |
| Product display priority: manual, registered library, existing matching product, generic placeholder; failed image loads fall back on customer and owner catalogue | public/js/shop.js, public/js/staff.js, server/image-manager.js |
| Owner-only Cloudinary asset listing (paged, Sunny Store generated IDs), individual/bulk unused-image deletion (up to 20), confirmation, one owner authorization per batch, transactional reference checks, tombstone locks and a mandatory 10-second deletion cooldown | public/js/staff.js, public/js/images.js, server/image-deletion.js, server/cloudinary-assets.js, server/firebase-store.js, netlify/functions/api.mjs |
| Existing notifications use shared floating, dismissible four-second toasts in both themes; no new notifications for silent cart actions | public/js/core.js, public/css/store.css, public/index.html, public/owner/index.html |
| Firebase Authentication and Realtime Database persistence; product image URL references | public/js/core.js, server/firebase-store.js, server/store.js |
| API access controls, database rules, server validation, transaction writes and order submission idempotency | netlify/functions/api.mjs, firebase/database.rules.json, server/store.js |
| Targeted profile/favourite writes, shared request handling, change-marker refresh and periodic fallback | netlify/functions/api.mjs, public/js/core.js, public/js/shop.js, public/js/staff.js |
| Partial owner pagination and optional Firebase-backed distributed rate limits | netlify/functions/api.mjs, server/rate-limit.js, public/js/staff.js |

## PWA, deployment and testing

- Customer and owner installable PWA manifests and service workers; customer offline catalogue/cart and owner offline shell: public/static/.
- Automated build and checks: .github/workflows/checks.yml, vite.config.js, netlify.toml.
- Unit, browser and Firebase emulator security tests: tests/.
- Secrets are configured outside client bundles; see .env.example and README.md. Do not document live credentials or customer data.

## Scope and limitations

- Customer and Owner are the only active roles. No separate admin dashboard or active inventory-management UI; legacy inventory-shaped fields/code may still exist for compatibility.
- Order UI exposes three owner decisions. Older status/revision/cancellation paths still exist in backend code; do not present them as current owner actions.
- Customer-facing privacy/deletion request menu entries are removed; owner deletion-processing code and backend routes still exist. Retain or change deliberately, not by assumption.
- Global owner search across all unloaded product pages is not complete. Rate limiting is optional and requires configuration; production activation is not established by this review.
- Smart image matching is implemented and browser regression-tested locally; production Cloudinary upload and deletion verification remain pending. Existing product images are indexed in memory on catalogue/dashboard reads; library references are persisted in Firebase and no manual Cloudinary folder creation is needed. Matching is intentionally exact, not fuzzy. Category image controls and fallback were removed; legacy category fields are ignored and retained for compatibility. Unmatched products display a generic placeholder. Unused app-managed images can be permanently deleted by an owner; referenced products (including hidden/deleted records and automatic matches) and store logos are protected. Unknown provider failures quarantine the selected references to prevent unsafe reassignment; retry is supported. Non-app-generated assets are protected from deletion. The image gallery searches loaded assets; load additional Cloudinary pages when needed. Live Cloudinary Admin API access depends on configured account permissions and quota; cached provider copies/backups can persist. Automatic background cleanup is not implemented.
- Paid-service quotas, deployed behavior and test results require separate verification.

## Maintenance

For every future change, update this inventory and TASKS.md in the same change. Record added/changed/removed features and their actual file paths, distinguish code implementation from test/deployment verification, and never add secrets or personal customer data. Keep historical requirements separate from current functionality.
