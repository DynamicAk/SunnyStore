# Pilot and acceptance

Use synthetic data in staging. Run unit and mobile browser tests before starting the service checks. Record tester, device, build SHA, date, result and relevant issue for each item.

| Check | Expected result |
| --- | --- |
| Mobile storefront and checkout | Welcome and guest session, two columns on phones, catalogue controls, pickup and delivery forms, and readable receipts |
| Product discovery | English, Hindi and Hinglish searches, a typo, voice when available, category chips, sorting and loading another group of 20 |
| Packaged and loose products | Offers, independent or shared stock, minimum weight, rounding, amount-to-weight conversion and cart merging |
| Cart and offline | Cart survives reload. Cached products and search work offline. Checkout waits for a connection. Disabled products disappear with notice. App updates preserve the cart. |
| Pickup | Small cash or direct-UPI order stays pending until accepted, then progresses through preparation, pickup readiness and completion |
| Delivery | Under ₹500 rejected. For an eligible order staff verify the 10 km radius, propose a fee, wait for confirmation, then accept and dispatch. |
| Inventory | Active zero-stock products can be ordered. Insufficient stock prevents acceptance. Accept and eligible approved cancellation deduct or restore stock once. |
| Duplicate or competing writes | Repeat the same submission key and confirm one order. Accept competing orders against limited stock and confirm only the eligible quantity is deducted. |
| Order history | Another customer cannot see the order. Confirm active indicators, Buy Again, favourites, WhatsApp links and printable receipt on supported devices. |
| Staff and owner access | Customer cannot use staff endpoints. Admin cannot export or change owner settings. Owner can grant and revoke admin access. Confirm protected endpoints reject missing or invalid Firebase ID tokens. |
| Media | Upload and display compressed WebP product images and branding. Confirm the image limit and disabled unsigned uploads. |
| Operations | Category and product updates, bulk price/stock updates, soft deletion and recovery, customer search, sound, owner activity log and data deletion |
| Analytics and restore | Totals match completed orders. Export products/orders and rehearse restoring a synthetic backup with checkout paused. |
| Device and performance | Verify Android/Chrome, iOS/Safari and desktop. Run Lighthouse mobile on the staging URL and record performance, accessibility and PWA observations. |
| Pilot and handover | After staging passes, the owner rehearses fulfilment with a small group. Log issues, fix launch blockers, and obtain owner sign-off before wider use. |

## Firebase Emulator Suite

Run `npx firebase-tools emulators:exec --project demo-sunny-store --config firebase/firebase.json --only auth,database "node tests/security/rules.mjs"`. This checks that unauthenticated and anonymous users cannot read or write directly to protected database paths. It also uses two Firebase Admin SDK connections to exercise concurrent order submissions and stock acceptance. It needs Java 21 and Firebase CLI emulator downloads. The staging pilot must separately verify real Auth, role enforcement, signed uploads, deploy routing and concurrency with the configured services.
