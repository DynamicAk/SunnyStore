# Sunny Store V1 — Final Project Documentation

(Requirements finalized) Version 1.0

All major requirement discussions are now complete. The Sunny Store V1 scope is frozen.

| Project decision | Finalized selection |
|--------|--------|
| Project name | Sunny Store |
| Application type | Grocery e-commerce PWA |
| Development approach | Build all V1 features together |
| Target users | Local grocery customers |
| Initial target | 50 customers per day |
| User roles | Customer, Admin, Owner |
| Monthly infrastructure cost target | ₹0 |
| Application language | English |
| Design | Modern Blue & White |
| Launch strategy | Complete testing and pilot launch |
| Post-launch support | 30-day bug-fix support |

The complete application will be developed in a single development cycle, with all approved features included. Individual modules will still be tested before the final release.

## 1\. Project overview

Sunny Store is a lightweight grocery e-commerce application designed for a local retail shop. Customers can browse products, purchase packaged or loose grocery items, submit orders, and track their delivery or pickup status.

The shopkeeper can manage products, pricing, inventory, customers, orders and shop settings through a dedicated administration interface.

The application will work on Android, iOS and desktop browsers, with PWA installation on supported devices.

### Business requirements

| Requirement | Finalized specification |
|--------|--------|
| Shop location | Kirari Suleman Nagar, Delhi |
| Business hours | 7 AM – 10 PM |
| Order placement | 24/7, subject to shop availability settings |
| Fulfilment | Home delivery and shop pickup |
| Delivery radius | 10 km, manually verified |
| Minimum delivery order | ₹500 product subtotal |
| Minimum pickup order | No minimum |
| Delivery charges | Manually determined by admin |
| Payment | Cash or direct UPI |
| Payment gateway | Not included |
| Payment tracking | Not included |

## 2\. Technology stack



**Frontend — HTML, CSS, JavaScript**

Lightweight, responsive user interfaces without a heavy frontend framework.

---



**Backend — Node.js**

Netlify Functions for secure business logic and API endpoints.

---



**Database and authentication — Firebase**

Realtime Database, Authentication and App Check.

---



**Image storage — Cloudinary**

Product images and shop branding assets.

---



**Hosting — Netlify**

Frontend deployment and serverless backend.

---



**Version control — GitHub**

Source code, development branches and deployment workflow.

| Additional functionality | Technology |
|--------|--------|
| Smart search | JavaScript fuzzy matching and grocery dictionary |
| Voice search | Web Speech API |
| Image compression | JavaScript Canvas API |
| Offline functionality | Service Worker and Cache API |
| Cart persistence | Local storage |
| Analytics charts | Chart.js |
| PDF receipt | Browser print functionality |
| Automated testing | Vitest and Playwright |
| Security testing | Firebase Emulator Suite |
| Performance testing | Lighthouse |

**Python is not required for V1.**

## 3\. Complete system architecture

Logical system architecture. Authorized real-time reads may also connect directly to Firebase under restrictive security rules.

## 4\. User roles and permissions

| Functionality | Customer | Admin | Owner |
|--------|--------|--------|--------|
| Browse products | ✓ | ✓ | ✓ |
| Place customer orders | ✓ | — | — |
| View own orders | ✓ | — | — |
| Manage all orders | — | ✓ | ✓ |
| Manage products | — | ✓ | ✓ |
| Manage inventory | — | ✓ | ✓ |
| Manage customers | — | ✓ | ✓ |
| View business analytics | — | ✓ | ✓ |
| Manage administrators | — | — | ✓ |
| Export business data | — | — | ✓ |
| Manage shop settings | — | — | ✓ |
| View activity logs | — | — | ✓ |
| Backup and recovery | — | — | ✓ |

Initially, the system is designed for one owner and two operational administrators.

## 5\. Customer application

# Sunny Store

Search groceries...

### Your neighbourhood grocery store

Home delivery and shop pickup available



**Sugar**

₹60 / kg

Select weight



**Rice**

₹80 / kg

Select weight



**Milk**

₹28 / 500 ml

\+ Add



**Wheat Flour**

₹45 / kg

\+ Add

3 items · ₹560  View Cart

---

Illustrative customer interface with dummy products and prices, not a deployed application.

### 5.1 Authentication and profile

Customers can browse without registration. Firebase anonymous authentication will provide an individual user identity.

During the first checkout, the customer provides their name, mobile number, delivery address where applicable, and privacy consent.

Returning customers can reuse their saved information. No password, OTP, email or Google login is required.

**Limitation\:** Clearing browser data or switching devices may result in loss of access to previous order history and favourites because no account recovery mechanism is included.

### 5.2 Product discovery

| Feature | Specification |
|--------|--------|
| Smart search | English, Hindi and Hinglish keywords |
| Typo tolerance | Fuzzy matching |
| Voice search | Hindi and English where supported |
| Categories | Horizontal scrollable category chips |
| Product layout | Responsive grid only |
| Mobile columns | 2 |
| Tablet columns | 3 |
| Desktop columns | 4–6 |
| Sorting | Default, alphabetical and price |
| Product loading | Batches of 20 |
| Product images | Lazy loading |
| Stock visibility | Hidden from customers |
| Product details | Optional image gallery and description |

### 5.3 Loose-product calculator

Customers can enter either the desired weight or the amount they wish to spend.

## Loose-product calculator demo

Admin-defined selling rate (₹/kg)

[Input value unavailable]

Weight rounding

1 g

5 g

10 g

---

Weight (grams)

[Input value unavailable]

Amount (₹)

[Input value unavailable]

Calculated price

# ₹

Interactive logic demonstration. Final rounding will follow owner settings and backend validation.

The separate loose-product rate will be configured by the admin. Packaged variants will have their own individual prices.

### 5.4 Shopping cart

The cart will support automatic merging of identical items, quantity editing, product removal, persistent local storage and real-time total calculation.

Current prices silently replace older saved-cart prices. Disabled or deleted products are automatically removed with a notice. Active products with zero inventory remain orderable.

The cart is cleared only after successful order submission.

### 5.5 Customer checkout and orders

Customers can choose home delivery or pickup, provide special instructions, and optionally request a preferred delivery or pickup date and time.

The application supports order history, live order status, active-order indicators, favourites, Buy Again, manual WhatsApp communication and printable digital receipts.

Receipts can be saved as PDF using supported browser functionality. They are not proof of payment.

## 6\. Order management system

Primary order lifecycle. Approved cancellation after acceptance is also supported, with eligible inventory restoration.

### Order processing rules

| Situation | System behaviour |
|--------|--------|
| New order | Pending admin review |
| Insufficient inventory | Admin restocks, revises or rejects |
| Price or quantity revision | Requires customer confirmation |
| Delivery charge added | Requires confirmation of revised total |
| Revised order not confirmed | Remains pending confirmation |
| Admin accepts order | Atomic inventory deduction |
| Customer cancels before acceptance | Direct cancellation |
| Customer cancels after acceptance | Cancellation request |
| Admin approves cancellation | Restore eligible stock once |
| Completed order | Cannot be cancelled |
| Duplicate submission | Prevent using idempotency keys |

There will be no automatic WhatsApp messages or background push notifications in V1. New-order sound alerts and live counters will work while the administration dashboard is open.

## 7\. Product and inventory management

### Product information

| Mandatory | Optional |
|--------|--------|
| Product name | Description |
| Category | Up to 3 images |
| Product type | Search keywords |
| Selling price | Offer price |
| Initial stock | Minimum loose weight |

### Supported product types



**Packaged product**

Fixed variants such as 500 g, 1 kg and 5 kg. Each variant has its own rate and inventory.



**Loose product**

Custom weight or price-based purchase using the admin-defined selling rate.

Both product types can coexist under one product. Inventory can be shared with bulk stock or managed separately according to product configuration.

### Inventory rules

| Operation | Behaviour |
|--------|--------|
| Packaged stock | Stored in pieces |
| Loose stock | Stored in grams |
| Stock adjustment | Add, reduce or set quantity |
| Negative inventory | Prevented |
| Deduction | Only on order acceptance |
| Out of stock | Visible to administrators only |
| Product removal | Soft deletion with recovery |
| Historical orders | Preserve original product snapshots |
| Bulk operations | Price and inventory updates |
| Product creation | Manual entry |

Product images will be compressed before uploading, targeting WebP format, a maximum dimension of 800 pixels and approximately 50–100 KB per image where practical.

## 8\. Administration dashboard

## Sunny Store Admin

### Quick actions

**Recent orders**

Proposed mobile administration dashboard using dummy data.

### Administration modules

| Module | Functionality |
|--------|--------|
| Dashboard | Live order counters and quick actions |
| Orders | Review, revise, accept, reject and cancel |
| Products | Add, edit, disable and recover |
| Categories | Create, rename, reorder and disable |
| Inventory | Adjust and monitor stock |
| Customers | Search, contact information and order history |
| Analytics | Daily, weekly and monthly summaries |
| Shop settings | Availability, hours, branding and contact details |
| Admin management | Owner-controlled account management |
| Activity logs | Important administrative changes |
| Backup | Owner-controlled data export and recovery |

## 9\. Business analytics

Only basic analytics are included in V1.

Example weekly performance

Completed order value

# ₹18,450

Completed orders

# 42



**Popular products**

Dummy data for illustration.

Analytics will use completed order value, not verified revenue or profit. Aggregated records will be maintained to minimize repeated database downloads.

## 10\. Proposed database structure

Firebase Realtime Database will use a structured JSON data model.

```text
sunny-store-db/
│
├── shopSettings/
├── userRoles/
├── customers/
├── categories/
├── products/
├── productVariants/
├── inventory/
├── orders/
├── customerOrders/
├── orderRevisions/
├── inventoryTransactions/
├── dailyAnalytics/
├── activityLogs/
├── deletionRequests/
└── idempotencyKeys/
```

| Collection | Purpose |
|--------|--------|
| shopSettings | Branding, timings and availability |
| userRoles | Owner and administrator authorization |
| customers | Customer profile information |
| categories | Product classification |
| products | Product details |
| productVariants | Packaging and pricing variants |
| inventory | Stock quantities |
| orders | Order details and historical snapshots |
| customerOrders | Customer-specific order indexes |
| orderRevisions | Proposed order modifications |
| inventoryTransactions | Stock adjustment history |
| dailyAnalytics | Aggregated business metrics |
| activityLogs | Important administrative changes |
| deletionRequests | Customer privacy requests |
| idempotencyKeys | Duplicate-operation prevention |

The exact database nesting must support atomic order and inventory transactions. The structure above represents logical data entities, not an immutable physical schema.

## 11\. Backend API design

Sensitive operations will execute through Node.js serverless functions instead of trusting frontend calculations.

| Proposed function | Responsibility |
|--------|--------|
| `placeOrder` | Validate and create customer order |
| `reviseOrder` | Propose changed order details |
| `confirmRevision` | Confirm revised order |
| `acceptOrder` | Accept and deduct inventory atomically |
| `rejectOrder` | Reject an order |
| `cancelOrder` | Cancel or process cancellation |
| `updateOrderStatus` | Validate status transitions |
| `saveProduct` | Create or update products |
| `deleteProduct` | Soft-delete products |
| `adjustStock` | Secure stock adjustments |
| `manageAdmin` | Owner-authorized account operations |
| `updateSettings` | Update shop configuration |
| `authorizeUpload` | Secure image upload authorization |
| `requestDeletion` | Submit privacy request |
| `processDeletion` | Process authorized deletion requests |
| `exportData` | Owner-only business data exports |

These are logical backend operations. Related functions can share API endpoints to reduce unnecessary complexity.

## 12\. Project folder structure

```text
sunny-store/
│
├── public/
│   ├── index.html
│   ├── admin/
│   ├── owner/
│   ├── assets/
│   │   ├── icons/
│   │   └── images/
│   ├── css/
│   ├── js/
│   │   ├── core/
│   │   ├── customer/
│   │   ├── admin/
│   │   ├── owner/
│   │   ├── services/
│   │   └── utils/
│   ├── manifest.webmanifest
│   └── sw.js
│
├── netlify/
│   └── functions/
│
├── server/
│   ├── auth/
│   ├── validation/
│   ├── services/
│   └── utils/
│
├── firebase/
│   ├── database.rules.json
│   └── firebase.json
│
├── scripts/
├── tests/
│   ├── unit/
│   ├── integration/
│   ├── security/
│   └── e2e/
│
├── docs/
├── .github/workflows/
├── .env.example
├── .gitignore
├── netlify.toml
├── package.json
└── README.md
```

**Important\:** Netlify will publish only the `public/` directory. Administrative scripts, server source files and private credentials must not be exposed as static website files.

## 13\. Security architecture

Firebase frontend configuration is not the same as a private service-account credential. Access must be protected by authentication, security rules and backend authorization.

No security mechanism can guarantee that all quota abuse will be prevented.

## 14\. PWA and performance requirements

| Feature | Implementation |
|--------|--------|
| Installable application | Web app manifest |
| Offline catalogue | Service Worker cache |
| Offline search | Cached product index |
| Offline cart | Local storage |
| Offline order placement | Not allowed |
| Offline administration | Not allowed |
| Initial loading | Skeleton placeholders |
| Product loading | Batches of 20 |
| Images | Compression, caching and lazy loading |
| Help and FAQ | Lazy loaded |
| App updates | Automatic at safe reopening |
| Checkout interruption | Avoid updates during checkout |
| Saved cart | Preserve during application updates |

The application will use lightweight JavaScript modules and avoid unnecessary frontend dependencies.

## 15\. Owner settings and backup

The owner will have control over shop branding, contact details, business hours, temporary closure, order availability, announcement messages, loose-product rounding settings and administrator accounts.

Products and orders can be exported as CSV files. A manual JSON backup will also be supported. Image backups must be managed separately because Cloudinary images are stored outside Firebase.

Automatic scheduled backups are excluded from V1.

## 16\. Estimated infrastructure cost

| Service | Selected plan | Cost target |
|--------|--------|--------|
| GitHub | Free | ₹0 |
| Netlify | Free | ₹0 |
| Firebase | Spark | ₹0 |
| Cloudinary | Free | ₹0 |
| JavaScript libraries | Free/open source | ₹0 |
| PWA distribution | Web installation | ₹0 |
| WhatsApp click-to-chat | Manual | ₹0 |
| Payment processing | Direct payment | No gateway fee |

Target monthly infrastructure expenditure

## ₹0

Within supported free-tier quotas and service terms.

No paid subscription or billing activation should be performed without explicit approval.

Free-plan eligibility, quotas, commercial-use terms and backend compatibility must be verified before deployment. The cost target is not a guarantee of unlimited hosting or uninterrupted service.

## 17\. Development and deployment strategy

As finalized, we will build the entire V1 application in one development cycle.

The repository will maintain separate development and production branches, with separate Firebase testing and production environments.

Only verified code will be deployed to production.

## 18\. Final acceptance checklist

## V1 implementation tracker

/

Interactive acceptance checklist. Items are initially unchecked because development has not started.

[Copy checklist]

## 19\. Features excluded from V1

| Excluded feature | Reason |
|--------|--------|
| Payment gateway | Additional integration complexity |
| Payment tracking | Outside approved scope |
| SMS or OTP authentication | Cost and complexity |
| Automatic WhatsApp messaging | API requirements and potential charges |
| GPS and distance calculation | Manual verification selected |
| Delivery route optimization | Not required initially |
| Native Android or iOS application | PWA selected |
| AI chatbot | Not required for core operations |
| Python backend | JavaScript is sufficient |
| Advanced analytics | Basic analytics selected |
| Automated backups | Manual backup selected |
| Bulk product import | Manual product creation selected |
| Customer account recovery | Anonymous authentication limitation |
| Multiple shop management | Single-store application |

## 20\. Final project status

### Implementation readiness

Sunny Store V1 is now ready for development. The proposed API names, physical database structure and folder organization are technical design decisions that may be refined during implementation without changing the approved functionality.
