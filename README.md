# INARA — Vercel & Portable Edition (Raw HTML/CSS/JS + SQLite)

A self-contained, zero-dependency version of the entire INARA website that deploys **straight to Vercel** (or runs locally via Node.js / PHP) with zero `npm install` packages required.

## What's Inside
- **Raw HTML, CSS, & Vanilla ES Modules** (`index.html`, `shop.html`, `product.html`, `ring-size-guide.html`, `cart.html`, `checkout.html`, `track-order.html`, `wishlist.html`, `account.html`, `admin.html`, `css/`, `js/`)
- **INARA Ring Size Guide & On-Screen Ring Sizer** (`ring-sizer/`):
  - Byte-identical `ring-engine.js`, `measurementCalibration.js`, `physical-scale.js`, `app.js`, `styles.css`, and `index.html`.
  - Customer-friendly **Ring Size Guide** (`/ring-size-guide.html`) supporting mm/cm/inch, English & Bengali digits (`৫৪.৪`), comfort midpoint rounding, and US 3–13 table highlighting.
  - Full-screen `100dvh` bank-card calibration + 5.5" (`139.70 mm`) SVG ruler + `?returnTo=` handoff back to `/product.html`.
- **Dual SQLite Databases (Strict Two-DB Isolation)**:
  - `inara_auth.sqlite` — users, roles, sessions, login attempts, security logs.
  - `inara_store.sqlite` — 8 categories, 8 initial rings (plus Admin-added sample rings), 50 US sizes, 13 finishes, orders, 9-stage status history, payments, inventory ledger, coupons, reviews, Meta Pixel/CAPI logs, uploaded images (`/api/media/:id`), and settings.
- **Vercel Serverless Ready** (`vercel.json` + `api/index.mjs` + `lib/backend.mjs` + `package.json` with Node `24.x`).

---

## Deploy Straight to Vercel (3 Steps)
1. Deploy the `inara` project as its own GitHub repository (or run `npx vercel` inside the project folder). If importing a parent repository from GitHub, set **Root Directory** to the project folder name.
2. In **Project Settings → General → Build & Development Settings**, keep **Framework Preset** as `Other`, leave **Build Command** empty/default, and keep **Output Directory** default (`.`) — `vercel.json` configures static root serving + the `/api` serverless function with Node `24.x` from `package.json`.
3. Deploy! Open your Vercel URL:
   - Storefront: `/` and `/shop.html`
   - Ring Size Guide: `/ring-size-guide.html`
   - Screen Ring Sizer: `/ring-sizer/` (or `/ring-sizer/index.html`)
   - Admin Dashboard: `/admin.html`

> **Note on Vercel Demo Persistence:** On Vercel, SQLite runs in `/tmp` seeded from `data/seed-catalog.json`, and Admin-added products and uploaded homepage banners also sync to `localStorage` (`DemoProductSync` / `DemoBannerSync`) so updates appear immediately on the storefront across cold starts.

---

## Run Locally (Windows / Node / PHP)
- **Windows one-click:** Double-click `start.bat` (opens `http://127.0.0.1:8080`).
- **Node.js (v22+):** `node server.mjs`
- **PHP (8.0+ with `pdo_sqlite`):** `php -S 127.0.0.1:8080 router.php` (or XAMPP/Apache via `.htaccess` + `php-api.php`).

---

## Admin Credentials & Adding Sample Products
- **Admin Dashboard (`/admin.html`):**
  - Email/Phone: `admin@inara.rings` (or `01881990054`)
  - Password: `InaraAdmin2026!`
  - Go to **Homepage Banner** to upload & customize the top storefront banner, or **Products** &rarr; click **"+ Quick Add Sample Ring"** to publish a ring live on the Home page, Shop, and Product detail page.
- **Demo Coupon Code:** `INARA10` (10% off orders ৳1,000+, max ৳500 discount)
- **Automated Verification:** `npm test` (runs `node tests/verify.mjs`)
