# Sunny Store V1

A mobile-first grocery PWA for Kirari Suleman Nagar, Delhi. Customers browse and order at `/`, staff work at `/admin/`, and owners have additional controls at `/owner/`.

## Local development

Use Node.js 22 and npm. Run `npm ci`, then `npm run dev`. The local demo at http://127.0.0.1:4173 uses disposable, in-memory data. The demo accepts an arbitrary password with `staff@example.test` or `owner@example.test`. It is bound to localhost and is only started by the demo command.

Run `npm test` for business rules, `npm run build` for the production bundle, and `npx playwright install chromium` followed by `npm run test:e2e` for mobile browser coverage.

## Project map

| Location | Contents |
| --- | --- |
| `public/` | Customer, admin and owner pages, styles, front-end modules and PWA assets |
| `server/store.js` | Order, inventory, roles, settings, privacy, analytics and audit rules |
| `netlify/functions/api.mjs` | Authentication, App Check, Cloudinary signatures and Firebase transactions |
| `firebase/` | Realtime Database rules and emulator configuration |
| `tests/` | Unit, mobile browser and Firebase emulator checks |
| `docs/` | Frozen requirements, cloud setup, pilot and operations handover |

Netlify serves generated files in `dist/`. Vite builds that directory from `public/` and keeps functions, scripts, credentials and Firebase rules outside the published files. All monetary values in application storage are in paise. Stock is stored in pieces or grams.

Start with [Deployment and handover](docs/handover.md) and [Pilot acceptance](docs/pilot.md). The frozen specification is in [Frozen requirements](docs/frozen-requirements.md).
