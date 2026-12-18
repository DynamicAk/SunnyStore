# Sunny Store

Mobile-first grocery PWA for customers at `/` and authorized owners at `/owner/`. There is no separate admin interface. Legacy inventory-shaped database fields may remain for compatibility; inventory management is not an active UI.

## Technology and architecture

Vanilla JavaScript, CSS, HTML, Vite, Firebase Authentication and Realtime Database, Netlify Functions, Cloudinary and Chart.js. Netlify publishes `dist/` after `npm run build`; credentials and server code stay outside the published folder.

## Local development and testing

Use Node.js 22. Run `npm ci`, `npm run dev`, `npm test`, `npm run build`, and `npx playwright install chromium` followed by `npm run test:e2e`. The localhost demo uses disposable in-memory data with owner@example.test and an arbitrary demo password; never use production credentials in tests.

Firebase emulator security tests:
```sh
npx --yes firebase-tools@15.37.0 emulators:exec --project demo-sunny-store --config firebase/firebase.json --only auth,database "node tests/security/rules.mjs"
```

## PWA installation

Open the customer site or `/owner/` separately in a supported browser over HTTPS. Choose Install app / Add to Home Screen in the browser menu when available. The owner has its own manifest, launch URL, scope and versioned static cache. Open it online once and let the service worker install before testing an offline launch. The offline owner shell displays a reconnect message, not private dashboard data. The customer retains offline catalogue and cart support. Neither worker should cache authenticated API responses.

## Deployment and security

Configure environment variables from `.env.example` in Netlify; never commit secrets. Use the Firebase rules in `firebase/` and restrict owner access through Firebase roles. Customer profile/favourite updates are targeted; order and other complex writes still use transactions for correctness. Existing owner pagination is partial; global catalogue search requires further work. Public requests are coalesced in the browser, private GETs use no-store, and signal-backed polling falls back every three minutes. Cloudinary images are resized to 800px and converted to WebP with quality levels 85%, 70%, 55%, 40%, targeting 100 KB, with a 15 MB input limit and up to three product images. The Image Library is retired. The first owner dashboard visit migrates previously matched images to product URLs and queues only verified unused registered assets for signed Cloudinary cleanup; unrelated uploads are preserved. Do not bulk-delete the Cloudinary folder.

The current requested target branch is `main`. Avoid direct production data writes during tests, review CI and deployment status after commits, and use a separate development environment before risky backend changes. See [handover](docs/handover.md) for configuration; older frozen requirements are historical.

## Project map

| Location | Contents |
| --- | --- |
| public/ | Customer and owner pages, shared CSS, front-end modules, PWA assets |
| server/ | Business rules and Firebase transaction adapter |
| netlify/functions/ | Authentication, API and Cloudinary upload signatures |
| firebase/ | Realtime Database rules and emulator configuration |
| tests/ | Unit, browser and security tests |

### Distributed rate limiting (optional configuration)

Set a strong random `SUNNY_RATE_LIMIT_SECRET` in Netlify to activate Firebase-backed counters. The secret must never be public. Public catalogue requests use Netlify's trusted client IP when available; authenticated requests use verified UID. HMAC-derived keys and counters are stored outside `/store` in `/sunnyRateLimits`, denied to clients by the existing root rules, and excluded from normal backups. Each configured request adds one small database transaction. Limits are per minute: catalogue 120, dashboard/staffPage/read 60, order placement 10, favourite 90, profile 15, upload 30, backup 3, restore 2, other mutation 40. Override individual buckets using `SUNNY_RATE_LIMITS_JSON` (positive integer limits). Exhausted limits return 429 and Retry-After. If no secret is set, rate limiting is disabled; if no trusted IP is available, the public IP limit is skipped. Counters overwrite their window on reuse but inactive keys need a separate retention cleanup policy; do not delete active counters. Monitor database usage before enabling on production. No new paid service is required.

### Shared product search

Both customer and owner use `public/js/search.js` for case-insensitive, multi-word, partial, one-edit fuzzy and grocery alias matching (English, Hindi and Hinglish). Product names, keywords, descriptions and category names are searchable. Voice transcripts use the same matcher and select Hindi or Indian English from browser language. Owner category-name search also uses the shared matcher. Customer visibility and owner management permissions remain separate. Search runs locally against the loaded catalogue; dictionary coverage is limited to listed aliases, not automatic translation.
