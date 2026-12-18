# Sunny Store — Development tracker

Last reviewed: 2026-12-18 | Baseline: main commit `e7c122bd105e`.

Checked items below mean code exists in the reviewed repository; they do not imply a new test run or live production verification. See [FEATURES.md](FEATURES.md) for implementation paths.

## Completed implementation

- [x] Customer and owner access with Firebase authentication; customer guest flow and owner email/password.
- [x] Mobile-first customer/owner interfaces, responsive shared CSS, light/dark mode, compact navigation and profile menu.
- [x] Shared fuzzy, alias and voice search; category filters and sorting.
- [x] Customer product cards/details, packaged and loose variants, budget calculator, offer prices and quantity controls.
- [x] Cart persistence, favourites, checkout, preferred date/time, order history and contact/receipt links.
- [x] Owner order UI: accept, reject and mark completed; customer status synchronization and WhatsApp message formatting.
- [x] Owner product/category editing, default categories, bulk price changes, CSV import/export and invalid-row handling.
- [x] Cloudinary signed image upload, compression, manual image editing and URL validation.
- [x] Customer list, analytics, store settings and backup/restore.
- [x] Remove separate admin interface and active inventory-management UI; retain legacy compatibility fields.
- [x] Remove customer-facing privacy/deletion request menu items (owner deletion handling remains).
- [x] Customer and owner PWA support with separate install scopes and safe offline behavior.
- [x] Backend validation, database rules, transaction writes, idempotency, targeted customer writes and optional rate limiting.
- [x] Partial pagination, request coalescing and live-change refresh with periodic fallback.
- [x] Add automated unit, end-to-end and security test suites and CI workflow.
- [x] Add living feature inventory and development tracker.

## Approved next task — smart image management

- [ ] Build a reusable image index referencing existing Cloudinary assets; backfill from existing product images without duplicate uploads.
- [ ] Match normalized product names on new-product creation and CSV import. Ignore weights/quantities for matching, but preserve meaningful product/brand differences; do not assign a misleading image when confidence is low.
- [ ] Reuse existing matching Cloudinary URL; allow default category image, then generic grocery fallback if no reliable match exists.
- [ ] Allow owner to select or upload a replacement manually; manual selection must always take priority and must not be overwritten by future automatic matching.
- [ ] Keep current signed uploads, size optimization, roles, data compatibility and image limits.
- [ ] Avoid paid image-search APIs, unnecessary database reads and duplicate assets. Do not delete shared images when one product is removed.
- [ ] Test manual priority, variant matching, brand separation, category/generic fallback, CSV bulk import, missing assets and image reuse.
- [ ] Verify staging and CI before declaring complete.

Suggested dedicated modules (not created): server/image-manager.js, public/js/images.js, tests/unit/image-manager.test.js. Final file layout can follow the existing implementation.

## Remaining improvements / verification

- [ ] Global owner catalogue search across unloaded pages; current owner pagination/search is partial (documented in README).
- [ ] Review historical docs against the current two-role/no-active-inventory scope and CSV feature.
- [ ] Review retained legacy order transitions, inventory fields and deletion-processing routes before any cleanup; preserve compatible stored records and required privacy workflows.
- [ ] Decide safe Cloudinary asset retention/cleanup for shared images; never bulk-delete unverified assets.
- [ ] Verify production configuration and quota usage, current Netlify deployment, and latest CI results; no production data writes or credential exposure during testing.
- [ ] Verify optional distributed rate-limit activation and retention policy if enabled.

## Update rules

1. Update this file and FEATURES.md alongside each future code change.
2. Add planned work as unchecked, and mark complete only when implementation is present; record test/deployment status separately.
3. Record known blockers/limitations and any intentionally excluded functionality. Do not silently mark unverified features as tested.
4. Never store credentials, access tokens, backup contents or real customer information here.
5. Follow the user's current branch instructions. Do not overwrite concurrent work or production data.

## Change log

- 2026-12-18: Introduced living documentation from current main source and README; captured approved smart-image requirements as planned work. Documentation update only; no app logic or production verification.
