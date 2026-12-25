# Sunny Store — Development tracker

Last reviewed: 2026-12-23 | Compact owner dashboard.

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

## Historical smart image management (superseded by retirement below)

- [x] Build a reusable image index referencing existing Cloudinary assets; backfill from existing product images without duplicate uploads.
- [x] Match normalized product names on new-product creation and CSV import. Ignore weights/quantities for matching, but preserve meaningful product/brand differences; do not assign a misleading image when confidence is low.
- [x] Reuse existing matching Cloudinary URL; generic placeholder if no reliable match exists (category fallback removed).
- [x] Allow owner to select or upload a replacement manually; manual selection must always take priority and must not be overwritten by future automatic matching.
- [x] Keep current signed uploads, size optimization, roles, data compatibility and image limits.
- [x] Avoid paid image-search APIs, unnecessary database reads and duplicate assets. Do not delete shared images when one product is removed.
- [x] Add and run five dependency-free backend tests covering manual priority, variant matching, brand separation, generic fallback, CSV bulk import, access control and image reuse.
- [x] Add customer/owner image load-error fallback and owner Image Library with bulk image uploads.
- [ ] Verify real Cloudinary uploads, browser rendering and missing remote asset fallback in staging.
- Superseded by retirement verification below.

Modules added: server/image-manager.js, public/js/images.js, tests/unit/image-manager.test.js. Existing signed Cloudinary folder retained; no manual folder creation or asset migration needed. All 37 repository unit tests (including five new image tests) and production build passed locally. Browser smoke test added. The initial browser download was blocked; the later refinement was verified with a temporary local Chromium executable (see below).

## Remaining improvements / verification

- [ ] Global owner catalogue search across unloaded pages; current owner pagination/search is partial (documented in README).
- [ ] Review historical docs against the current two-role/no-active-inventory scope and CSV feature.
- [ ] Review retained legacy order transitions, inventory fields and deletion-processing routes before any cleanup; preserve compatible stored records and required privacy workflows.
- [ ] Verify one-time Cloudinary retirement cleanup on the deployed app; verify CI and cache/backup retention.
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

- 2026-12-18: Implemented smart image management, bulk image-library uploads, category defaults, exact name matching, CSV compatibility, manual priority and image fallback. Five targeted backend tests and JS syntax checks passed locally; no live data modified.

## Historical refinement — image library (superseded) and notifications

- [x] Remove default category image controls and runtime fallback; preserve legacy data without displaying it.
- [x] Preview and search images, page through Sunny Store Cloudinary assets, select individually or in bulk.
- [x] Permanently delete explicitly selected unused app-generated assets via the owner-only backend, up to 20 in one request.
- [x] Check explicit/automatic product references including hidden/deleted products and the store logo, and reserve deletion in a transaction to block racing assignment, CSV import and restore.
- [x] Rate-limit deletion batches (10 seconds apart); one owner authorization per batch, one Cloudinary bulk request, two DB transactions for reservation and completion. No per-image Firebase reads.
- [x] Preserve signed uploads, image reuse, manual replacement and CSV behavior.
- [x] Convert existing notifications to fixed floating toasts with close button, four-second dismissal, light/dark appearance and no layout shift. Keep silent actions silent.
- [x] Add tests for deletion authorization, exact IDs, reference protection, concurrent assignment, retries and mock provider requests; update browser tests.
- Superseded by image library retirement below; legacy listing and interactive deletion are no longer supported.
- [x] 2026-12-18: all 41 unit tests, production build, and all 23 browser regression tests passed locally (including three targeted UI tests; Cloudinary deletion simulated). Temporary Chromium executable used without project dependency changes. Live Cloudinary privileges, staging deletion and Firebase emulator/CI verification remain pending. No real assets deleted.


## Image Library retirement — approved 2026-12-18

- [x] Remove owner library controls, automatic matching for new items, reusable image picker, library/gallery CSS and old listing/deletion API routes.
- [x] Preserve manual uploads, camera, replacement, CSV image URLs, notifications and product placeholders.
- [x] Add one-time transaction to materialize all existing resolved product images (including hidden/deleted records), remove legacy registrations, and quarantine only known unused library assets. Protect logo and legacy category image URLs. No deletion by folder.
- [x] Use server-side signed Cloudinary Destroy with cache invalidation; bounded batches and retry on response failure. No new user-accessible deletion endpoint.
- [x] Local unit tests (36 passed), production build and JS syntax checks passed. Local browser suite: 21 passed, 1 navigation timeout; isolated retry passed (all 22 tests passed across both runs).
- [ ] Verify deployed owner login triggers migration and Cloudinary confirms deletion of unused registered images; no production assets deleted during local testing.
- [ ] Remove temporary legacy migration/read compatibility once production migration and pending cleanup are verified.
- [ ] Verify GitHub CI and Netlify deployment.

## Repeat-safe CSV import and persistent summary — 2026-12-18

- [x] Match product/variant IDs when provided; otherwise use normalized name/category and type/size. Insert new records, update changed values, add new variants, skip identical rows, reject invalid or conflicting rows with a reason.
- [x] Preserve existing IDs, unrelated data and blank optional metadata; keep existing images when the image URL is blank. Require exported IDs for category moves, renames or ambiguous matches.
- [x] Add a single persistent, manually dismissible owner import summary with row counts, rejected CSV line numbers/products/reasons and a downloadable error CSV retaining source values; protect spreadsheet formula cells. Keep ordinary toast behavior.
- [x] Include stable product and variant IDs in the Products CSV export; keep prior CSV input aliases compatible.
- [x] Local verification: all 46 unit tests (including 10 CSV regression tests) passed; production build passed. All 23 mobile browser regression tests passed, including upload, >4-second persistent summary, repeat update and error CSV download (temporary Chromium executable used without changing project dependencies).
- [ ] Verify GitHub CI, Firebase emulator security tests and deployed behavior separately. No live store data or Cloudinary assets modified during testing.

## Compact catalogue and purple theme — approved 2026-12-19

- [x] Replace the shared blue accent with a purple gradient and light blue backgrounds with soft lavender; keep the dark theme and semantic order status colors.
- [x] Remove separate multi-variant price/weight and Option label from catalogue cards; show them once in the native selector's closed face beside Add. Keep single-variant price/weight without a selector and retain offer/original prices.
- [x] Add a small cart icon to Add; keep the Add and quantity stepper footprint equal, including loose products, and retain the selected variant through re-renders.
- [x] Reduce card height and spacing; use soft shadows and retain responsive card alignment.
- [x] Apply the purple gradient to the cart bar and lavender active navigation highlighting; align both PWA theme colors.
- [x] Preserve cart calculations, product details, loose weight/budget controls, favourites, backend and owner operations. No database migration or production customer writes.
- [x] Local verification: 46 unit tests passed, production build and JS syntax checks passed. Full mobile browser suite: 23 of 24 passed; the new test initially expected the pre-CSV demo price. Corrected its fixture to be independent of earlier CSV tests; four targeted browser tests (variant layout at 320–1024px, loose increments, theme and CSV summary) passed on rerun. All 24 passed across the runs. Temporary Chromium used without modifying project dependencies. Light and dark mobile layouts visually reviewed.
- [ ] Verify GitHub CI, Firebase emulator checks and Netlify production deployment separately.

## Compact discount prices, install action and jelly-bag companion — approved 2026-12-20

- [x] Add a compact customer header download/install action beside the brand and before search. Capture and invoke the native one-shot installation prompt only when the browser provides it; hide in standalone mode and after installation. No automatic or silent install.
- [x] Display the crossed-out original price left of the discounted price on one horizontal line in single-variant cards and the closed multi-variant selector. Keep variant selection native and include original/new amounts in the opened option text.
- [x] Replace the cart jelly with an original glossy lavender-blue jelly-bag vector mascot, with rounded body, flexible-looking handle, rosy cheeks, and expressions calculated from the existing cart subtotal: zero sad, positive below ₹500 happy, ₹500 to below ₹1,000 excited with teeth, ₹1,000+ golden with sparkling eyes.
- [x] Keep the fixed cart bar, 2-second blinking, idle jiggle, add bounce, and reduced-motion/visibility behavior. Recalculate on cart quantity changes and preserve existing prices, data, and calculations.
- [x] Add browser coverage for horizontal discount layout at 320–1024px, mocked native install prompt and header fit, downward/upward mood transitions, and reduced motion.
- Local verification: 46 unit tests and production build passed; four focused browser tests passed. Visually reviewed a 390px customer storefront using demo data. Full regression suite: all 26 browser tests passed (temporary Chromium executable; no project dependency changes).
- [ ] Verify actual Chrome installation on an eligible Android device, GitHub CI, Firebase emulator tests and Netlify production deployment. The browser tests mock the install event and do not install an app on a real phone.

## Repository documentation and engineering review — 2026-12-22

- [x] Review the latest main source tree, original README, current FEATURES/TASKS, architecture, client/backend modules, rules, configuration and test sources.
- [x] Replace README with a complete technical overview, all 52 tracked file descriptions, implemented features, authentication and authorization, data/API model, optimization inventory, setup/operations and prioritized recommendations.
- [x] Update FEATURES.md and this tracker; distinguish implemented behavior from proposals and historic requirements.
- Verification: [GitHub Actions run for reviewed main commit ed6201f](https://github.com/DynamicAk/SunnyStore/actions/runs/50599221581) completed successfully (unit, build, browser and Firebase emulator security checks). This documentation change does not modify runtime code, and application tests were not rerun locally. No live store data, credentials, Cloudinary assets or deployments were changed.

### Proposed engineering roadmap (not implemented)

- [ ] Align customer consent/deletion workflow and decide a persisted final delivery-fee policy; test both.
- [ ] Confirm production rate-limit activation, access rules and abuse protection; establish privacy retention and recovery procedures.
- [ ] Measure RTDB bandwidth and transaction retries; narrow broad store transactions without losing atomicity or idempotency.
- [ ] Page customer order history with a bounded per-customer summary projection; avoid N+1 reads.
- [ ] Split owner dashboard reads, implement global catalogue search/pagination and improve bulk-import lookup efficiency.
- [ ] Establish data retention and backup/restore schema validation, synthetic staging recovery checks, and cost/latency monitoring.
- [ ] Refine resource-specific change signals and public catalogue caching; modularize large frontend files with regression coverage.
- [ ] Verify live Chrome install, Netlify deployment, attachment/camera behavior and Cloudinary retirement using approved isolated testing; review obsolete routes only after compatibility review.


## Product visibility and permanent deletion — 2026-12-22

- [x] Separate reversible Not Visible to Customer / Make Visible to Customer from confirmed owner-only permanent deletion, including products previously soft-deleted.
- [x] Preserve hidden products and their metadata during CSV updates; reject purged IDs, allow name-only reimport as a new product.
- [x] Remove product, sizes, existing favourites and legacy stock entries on confirmed purge; preserve historical orders, revisions and analytics. Reject stale edits from the updated UI. Keep legacy cached delete requests non-destructive.
- [x] Queue only exact unreferenced managed Cloudinary product images using the existing signed cleanup flow; protect shared images, logo and legacy category images.
- [x] Add unit and browser regression coverage for visibility, confirmation, access control, stale edits/IDs, orders and image reference safety.
- Local verification: all 50 unit tests, syntax checks and production build passed. The focused browser regression was added but could not start because the local Chromium executable was missing; pending GitHub CI.
- [ ] Verify CI, Firebase emulator security checks, production deployment and actual provider cleanup. No live store data or Cloudinary assets were modified by tests.


## Compact customer size options and catalogue filters — 2026-12-22

- [x] Keep the closed catalogue variant face, horizontal crossed old/current prices and fixed Add/stepper dimensions. Replace only the opened native catalogue list with a compact, accessible, scrollable dialog showing weight and effective selling price in ascending order; leave the detail selector unchanged.
- [x] Add a small filter icon beside the product count, with a scrollable category list and optional minimum/maximum current price. Apply or reset using the same category state as existing chips; combine with search, favourite and sort controls without extra API reads. Match any available pack price or loose per-kg rate.
- [x] Add browser regression coverage for sorting and compact option labels, selection/cart preservation, category and price filters and reset. Revise previous visibility/purge browser test after the earlier CI timed out; verify directly against the synthetic demo catalogue and backup.
- Local verification: 50 unit tests, syntax checks and production build passed. Browser CI for previous commit 55bd1a7: 26 passed, 1 timed out (new deletion test); Firebase emulator job passed. CI for commit 08262b4: 27 browser tests passed, including both new catalogue tests; the owner deletion test found that bottom navigation intercepted the menu. Firebase emulator security checks passed; Netlify preview deployed. Local Chromium is unavailable.
- [ ] Verify GitHub browser CI and Netlify preview on mobile. No production data or assets touched.

- [x] Correct owner action menu positioning to open upward when space below is insufficient, keeping Delete Product accessible above the fixed navigation.
- CI verification: [run 51114231945](https://github.com/DynamicAk/SunnyStore/actions/runs/51114231945) succeeded for 22aa6da, including the owner menu fix.


## Owner-controlled customer product views — 2026-12-22

- [x] Relocate dashboard-only refresh and order sound controls to the owner header; insert a compact Customer View mode toggle between Add Product and View Orders.
- [x] Persist validated owner-only Catalogue/Individual preference via the existing settings API; default to Catalogue for older databases. Publish only the mode in public catalogue and customer account responses, using existing account refresh scheduling to update online customers.
- [x] Render one card per available variant in Individual mode, with inherited product images, original stable IDs, prices and existing cart/favourite behavior. Preserve the original grouped Catalogue mode, selected detail variant, owner product management, checkout and CSV semantics.
- [x] Add unit and browser coverage for owner-only setting validation, view switches, unchanged records/owner rows, variant prices and images, cart persistence, filters and detail selection.
- Local verification: 51 unit tests, production build and JS syntax checks passed. Browser tests await GitHub CI because local Chromium is unavailable. No production record, credential or image changed.
- [x] CI and Netlify preview passed for 04fbd29 ([run 51118842863](https://github.com/DynamicAk/SunnyStore/actions/runs/51118842863)); 51 unit and 29 browser tests plus emulator security checks. PR #7 merged into main with owner approval. Production behavior not independently verified.


## Local owner product image editor — 2026-12-22

- [x] Show compact thumbnail, Edit and Remove actions for saved images, new file selections and camera photos.
- [x] Add browser-only crop margin controls, live brightness, plain-background removal/tolerance, Reset, Cancel and Apply.
- [x] Keep edited files in the product form, preserve image order and the three-image limit, and upload only changed/new files when Save product is clicked. Preserve existing signed WebP compression and unchanged image URLs; do not overwrite/delete remote assets.
- [x] Add unit coverage for cropping, edge-connected background removal, brightness and file validation; add browser tests for local/cancel/apply and replacement upload with mocked provider.
- Local verification: 55 unit tests and production build passed. Browser tests pending GitHub CI (local Chromium unavailable). No real provider uploads or production data touched.
- [ ] Verify CI and staging CORS/editing against an actual Cloudinary product image; no live production asset writes without owner approval.


- [x] Image editor CI passed: [run 51132104265](https://github.com/DynamicAk/SunnyStore/actions/runs/51132104265), 55 unit tests, 31 browser tests and emulator security checks. Netlify preview succeeded; live image-provider CORS remains unverified.

## Owner order history filters — 2026-12-22

- [x] Add compact filter button and scrollable dialog for status, IST date range, fulfilment, name and mobile number, with combined filters and Reset. Keep active orders unchanged.
- [x] Implement owner-only POST filtering across indexed historical orders with bounded reads, stable cursors and safe handling of sparse pages; preserve existing records and clear search inputs at sign-out/offline.
- [x] Add date-boundary, invalid-input, combination and sparse/equal-time pagination unit tests, plus browser coverage of all five filters, reset, active orders and denied customer requests using synthetic data.
- Local verification: 60 unit tests and production build passed. Browser and Firebase emulator CI pending; local Chromium unavailable. No production records changed.


- Order history verification: [CI run 51134714270](https://github.com/DynamicAk/SunnyStore/actions/runs/51134714270) passed (60 unit tests, browser suite, Firebase emulator) and Netlify preview succeeded.

## Compact owner dashboard — 2026-12-23

- [x] Remove Pending and Awaiting Confirmation dashboard metric boxes; retain Accepted and Completed side by side at all widths, with purple and green accents in both themes.
- [x] Filter Recent Orders before selecting the existing five most recent entries to show only accepted orders; show an empty-state message when none are accepted. Keep pending/revision orders in Orders and completed/rejected/cancelled in filtered history.
- [x] Change Categories footer icon to a four-square grid while retaining the Products package icon.
- [x] Adapt browser tests for the new pending-order entry point and add assertions for accepted-only recent orders, both counters and distinct navigation icons.
- Local verification: 60 unit tests, syntax and production build passed. Browser CI, emulator and deploy preview pending; no production data modified.


## Owner-only FCM web push notifications — 2026-12-24

- [x] Reuse the owner PWA service worker and existing Firebase SDKs with the public VAPID key; add Settings enable/disable, permission status, test message and remove-other-devices controls.
- [x] Add role-verified device registration, safe metadata, expiry and removal outside the store backups/transactions; isolate deploy origins, bound device count and rate-limit test sends. Preserve default-deny database rules.
- [x] Send data-only FCM messages only after a newly committed order; suppress idempotent duplicates, remove invalid registrations, preserve successful order results on notification failure, and keep lock-screen text free of customer details. Notification taps open owner Orders.
- [x] Revoke on logout and refresh opted-in registrations without restoring devices explicitly removed by the owner. Correct the guarded mock preview hostname pattern; do not send real pushes from demo previews.
- [x] Add six unit regression tests, demo browser coverage and emulator direct-access-denial checks.
- Local verification: all 66 unit tests and production build passed. Playwright's Chromium download was blocked (HTTP 403), so browser tests could not start locally; browser/emulator CI, real FCM, Android lock-screen delivery, device-specific OS settings and deployed server permissions remain separately unverified. No live store records, tokens or notifications modified during local testing.
- [ ] Confirm deploy preview CI and test FCM on approved real owner device after deployment. No merge until owner approval. Best-effort sending has no durable retries; missed notifications remain visible in Orders.


- FCM implementation CI and Netlify preview for 6408894 passed ([run 51606963741](https://github.com/DynamicAk/SunnyStore/actions/runs/51606963741)); live FCM delivery still requires deployment and an approved real-device test.

## Customer catalogue infinite scroll — 2026-12-24

- [x] Replace the customer catalogue's Load 20 more button in supported browsers with automatic 20-card appends when approaching the bottom of the rendered list. Disconnect the observer on view changes; stop at the final matching item. Retain manual fallback for unsupported browsers and retry on rendering failure.
- [x] Preserve existing card nodes, cart/variant state, native image lazy loading, both customer display modes, and product detail scroll restoration. Reset batches for search/filter/sort/favourites changes. No additional API requests or database reads; owner pagination unchanged.
- [x] Add browser coverage with 65 synthetic products for automatic batch loading, no duplicates or extra catalogue requests, preserved card/cart state, search/sort/category reset, and unsupported-browser fallback.
- Local verification: all 66 unit tests, production build and three targeted browser tests passed (two new catalogue tests plus the owner notification-settings regression). Used a temporary Chromium executable without altering project dependencies. No production data or notifications accessed. Full updated CI and deploy preview pending.


- Infinite-scroll CI and Netlify preview for 3c4228c passed ([run 51617602977](https://github.com/DynamicAk/SunnyStore/actions/runs/51617602977)).

## Grouped customer favourites — 2026-12-24

- [x] Always display Favourites as one grouped product card with all variants in the existing combined price/weight dropdown, independently of the owner's Home Catalogue/Individual preference. Keep the saved parent product ID, count products once, and preserve cart, search, filters, image, and scroll behavior. Unfavouriting removes the parent from Favourites and clears its hearts in Home. No migrations, API, or owner-side changes.
- [x] Extend the mobile storefront-mode regression to favourite an individual variant, verify the grouped card and both size options, select the other price/weight option, unfavourite and verify Home remains in Individual mode with both hearts cleared.
- Local verification: 66 unit tests and production build passed; three targeted browser tests passed (storefront/favourite mode and both infinite-scroll tests). Updated CI and deploy preview pending. No production data changed.

## Owner push architecture documentation — 2026-12-25

- [x] Add Mermaid diagrams for owner device registration and new-order Web Push delivery to README, with token versus Auth ID token versus VAPID explanation, component responsibilities, permission/device lifecycle, privacy and delivery limits. Update the related stack, API, database and file references. Documentation only; no runtime changes.
- [x] PR #9 was merged into main after [CI run 51618872152](https://github.com/DynamicAk/SunnyStore/actions/runs/51618872152) and Netlify preview passed. Live-device push verification remains pending. No application tests rerun for this documentation-only update.
