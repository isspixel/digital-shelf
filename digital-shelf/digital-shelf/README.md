# Digital Shelf

A digital shelf management platform for supermarket chains: a **Control Center** (admin web app) manages products, shelves, displays, prices and promotions, and **Display Clients** show the result on black shelf-edge screens.

Stack: React + TypeScript + Vite + Tailwind CSS · Supabase (PostgreSQL, Auth, Realtime, Storage) · Netlify (two sites). No paid APIs.

Tenants in this repository are **illustrative only** (Atlas Market (demo), Rif Superettes (demo), Bab Grocery (demo)). The project makes no integration with any real retailer.

## Read this first
- **Demo mode** works with no accounts and no internet service. Data stays in the browser.
- **Supabase mode** needs your own Supabase project and Netlify sites. Step-by-step: **[docs/SETUP.md](docs/SETUP.md)**.
- What is tested and what is not: **[docs/TESTING.md](docs/TESTING.md)**.

## Repository layout

```
apps/admin/           Control Center (Vite, port 5173)
apps/display/         Display Client (Vite, port 5174)
packages/shared/      Domain rules, money, validation, config generation, database + unit tests
supabase/migrations/  0001_schema.sql, 0002_functions.sql, 0003_rls_and_grants.sql, 0004_realtime_storage.sql
supabase/functions/   Empty on purpose (no Edge Functions needed)
docs/                 SETUP, SECURITY, TESTING, ARCHITECTURE, DEMO
scripts/              e2e_price_sync.py (browser demo check)
```

## Requirements
- Node.js 20 LTS (Windows: installer from nodejs.org). npm comes with it.

## Install, test, build (run from the project root)

Windows PowerShell or macOS/Linux terminal:

```bash
npm install          # installs all workspaces (apps and packages)
npm test             # 92 tests: domain rules, validation, tenancy, config, database + RLS
npm run typecheck    # TypeScript for all three packages
npm run build        # production builds: apps/admin/dist and apps/display/dist
npm run build:demo   # single-origin demo bundle: apps/admin/dist with the display under /display-app/
```

## Run locally

**Demo mode (no Supabase):**
```bash
npm run dev:demo     # Control Center on http://localhost:5173, display on http://localhost:5174/display-app/
```
Or run them separately: `npm run dev:admin` and `npm run dev:display`. Demo sync between the two windows needs the same origin, so use `dev:demo` (it proxies the display under the Control Center).

Sign in with a demo persona on the first screen.

**Supabase mode:** copy the env examples and fill in your values (public anon key only):
- Windows: `copy apps\admin\.env.example apps\admin\.env.local` and `copy apps\display\.env.example apps\display\.env.local`
- macOS/Linux: `cp apps/admin/.env.example apps/admin/.env.local` and the same for display

Then `npm run dev:admin` and `npm run dev:display`.

## Environment variables

| File / Netlify site | Variable | Required | Purpose |
|---|---|---|---|
| `apps/admin` (Control Center) | `VITE_SUPABASE_URL` | for Supabase mode | Project URL |
| `apps/admin` | `VITE_SUPABASE_ANON_KEY` | for Supabase mode | **Public** anon key. Never the service_role key. |
| `apps/admin` | `VITE_DISPLAY_APP_URL` | optional | Address of the display site, linked from Display Management |
| `apps/display` (Display Client) | `VITE_SUPABASE_URL` | for Supabase mode | Project URL |
| `apps/display` | `VITE_SUPABASE_ANON_KEY` | for Supabase mode | Public anon key |

Both variables must be set for Supabase mode. If either is missing, the app runs in demo mode and labels itself as such. `.env.local` files are git-ignored.

## Deploy to Netlify (two sites, same repository)

| Site | Base directory | Build command | Publish directory |
|---|---|---|---|
| Display Client | `apps/display` | `cd ../.. && npm ci && npm run build:display` | `dist` |
| Control Center | `apps/admin` | `cd ../.. && npm ci && npm run build:admin` | `dist` |

Set the environment variables above on each site, then deploy. Full click-by-click instructions, the Supabase settings, and the SQL to create the first owner are in **[docs/SETUP.md](docs/SETUP.md)**.

## Features (in both modes unless noted)
- Control Center pages: Overview, Companies & Stores, Product Catalog, Shelf Management, Display Management, Pricing, Promotions, Live Monitoring, Activity Logs, Team & Permissions, Settings.
- Products: create, edit, archive/restore, SKU and GTIN (barcode) validation, categories, search and filter, thumbnails, CSV export. CSV **import** works in demo mode only for now.
- Prices in MAD, stored as integer centimes. Drafts, publish, cancel, confirmation for major changes, history.
- Promotions with schedules; overlapping promotions for one product are refused.
- Hierarchy: Company → Store → Aisle → Shelf → Display → product positions, with draft and published layouts.
- Publish creates a numbered configuration version. Displays acknowledge the version they render.
- Monitoring: online / recently seen / offline status from heartbeats.
- Display Client: pure black, white text, small monochrome discount badge, product thumbnails as the only colour, no navigation, no admin controls. Press **F** for kiosk fullscreen.
- Demo mode shows simulated device status, labelled as simulated. Real displays are never simulated.

## Status: what has and has not been verified
- **Verified in this environment:** `npm test` (92/92), typecheck, both builds, the demo browser flow (`scripts/e2e_price_sync.py`, `DEMO OK`), and all database rules against PGlite.
- **Not verified:** a live Supabase project, real sign-in, Realtime delivery, Storage uploads, device pairing on a real kiosk, and the Netlify deployments. See `docs/TESTING.md`.
- **Not yet built:** unit tests for the UI code in `apps/admin` and `apps/display`; a UI to regenerate pairing codes; moving displays between stores and CSV import in Supabase mode.
- See `docs/SECURITY.md` for known security gaps (for example, no rate limit on pairing attempts).
