# Sunny Store deployment and handover

Deploy and test with synthetic accounts and inventory first. Keep development and production on separate Firebase and Cloudinary environments and separate Netlify contexts. Verify plan terms, free-tier eligibility and available quotas for the account before launch.

## 1. Firebase

1. Create separate test and production projects in the Firebase console. Select Spark, then create a Realtime Database and register a web app in each project.
2. In Authentication, enable Anonymous for customers and Email/Password for staff. Add only the intended Netlify domains under Authorized domains.
3. Deploy the rules with `npx firebase-tools deploy --only database --config firebase/firebase.json --project YOUR_PROJECT_ID`. Direct client access to business records is denied. Authenticated clients can subscribe to a change marker for their own order feed or staff dashboard. All business data is read through authenticated functions.
4. Create the first owner as an email/password user under Authentication. Under Realtime Database, write the string `owner` at `/store/userRoles/<owner UID>`. Create each staff user under Authentication. The owner can grant or revoke the two admin slots from the owner dashboard.
5. Register each web app with Firebase App Check using reCAPTCHA v3 and its matching domains. Place the public site key in `RECAPTCHA_SITE_KEY`. The function verifies App Check for protected calls. Enable App Check enforcement for Realtime Database once the web application receives valid tokens. Verify valid tokens in the test environment and keep test registration confined to that environment.
6. Provide a dedicated service account with permission to read Firebase Auth users, verify revoked token state, and administer this project's Realtime Database. Keep the private key and client email in function-scoped secrets. Review access periodically and rotate the key if exposed.

References [Firebase Spark pricing](https://firebase.google.com/pricing), [Firebase setup](https://firebase.google.com/docs/web/setup), [anonymous authentication](https://firebase.google.com/docs/auth/web/anonymous-auth), [App Check for web](https://firebase.google.com/docs/app-check/web/recaptcha-provider), [Realtime Database security](https://firebase.google.com/docs/database/security).

## 2. Cloudinary

1. Set up Cloudinary product environments for test and production if the account plan supports them. Use separate environments for test images and live images.
2. Set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and `CLOUDINARY_API_SECRET` in Netlify Functions for each context. The key and a short-lived, server-generated signature are supplied for authenticated uploads.
3. Keep unsigned uploads disabled. Check image upload restrictions and account quotas. Upload one real WebP in the test environment from the admin product editor and one branding image from the owner settings.
4. Confirm the returned URL renders, update the test product and verify the published catalogue rejects image URLs outside the configured Cloudinary account. Back up original images separately and remove unused media according to your retention schedule.

Reference [Cloudinary authenticated uploads](https://cloudinary.com/documentation/upload_images).

## 3. Netlify and GitHub

1. Connect the private GitHub repository and set `main` as the eventual production branch. Enable a separate branch deploy for `develop` or use a dedicated staging site.
2. Use Node.js 22. Netlify reads the build, publish directory, and function settings from `netlify.toml`.
3. Add the environment variables in [.env.example](../.env.example) in the Netlify UI, using the matching Firebase and Cloudinary configuration for each environment. The Firebase web configuration and reCAPTCHA site key are public identifiers. Firebase private keys and Cloudinary API secrets belong only in Netlify's function environment.
4. Verify the bundle serves the storefront and both dashboards. In staging, verify anonymous checkout, staff login and owner login. Check denied access, App Check, direct UPI instructions, branded images, and the pilot checklist before enabling checkout for real customers.
5. Review GitHub checks, Netlify usage and function logs. Keep production deployment behind a reviewed merge. Use a previous verified Netlify deploy to roll back code. Review Firebase compatibility separately before rolling back data.

References [Netlify environment variables](https://docs.netlify.com/build/environment-variables/overview/), [function usage and billing](https://docs.netlify.com/build/functions/usage-and-billing/), [credit-based plan limits](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/).

## Daily operations

- Staff review orders in the dashboard and verify delivery addresses are within 10 km. If a price, item or delivery charge changes, send a revision and wait for the customer to confirm before accepting.
- Stock is deducted at acceptance. For cancellation requests, choose whether the stock is eligible to return. Order histories retain item and price snapshots.
- Keep the dashboard open and enable new-order sound using its button. Open dashboards refresh after authorized Firebase change signals, with a periodic refresh as a fallback. WhatsApp messages are initiated manually.
- Change shop name, branding, hours, payment details, announcements and checkout availability in owner settings. The business hours are informational. Order placement remains available around the clock when enabled.
- The owner should review activity logs and monitor Firebase, Netlify and Cloudinary quotas during the pilot. The transaction currently covers the complete store state. Measure transaction size and latency as history grows and before expanding beyond the pilot.
- Only the owner can process deletion requests and export backups. Process deletion after active orders are closed. This removes identifying profile and order details in the application. Maintain separate retention for backups and provider logs.
- For backups, download the owner JSON to encrypted storage and save Cloudinary originals separately. Rehearse on staging first. Restore accepts a Sunny Store backup, retains active administrator access and audit history, and pauses checkout. Firebase Authentication users are managed separately. Check orders, inventory, categories and branding before reopening.

## Handover checklist

- Confirm access for the owner and two staff members. Agree who can rotate secrets and restore a backup.
- Give staff the staging and production links, test order instructions, stock workflow and escalation contact.
- Obtain owner approval after the pilot. Use the 30-day bug-fix window from launch to track reproduction steps, impact, fixes and verification, without copying customer information into GitHub issues.
