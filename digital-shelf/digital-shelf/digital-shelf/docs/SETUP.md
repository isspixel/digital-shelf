# Setup guide (beginner-friendly)

This guide connects both apps to one Supabase project and deploys them as two separate Netlify sites.
You need: a web browser, a GitHub account (or the ZIP file), a Supabase account, a Netlify account.
Node.js 20 is only needed if you want to run things on your own computer (see Part 0).

Words used below:
- **Control Center** = the admin app (`apps/admin`). Retailers sign in here.
- **Display Client** = the black shelf screen (`apps/display`). It has no login and no admin controls.
- **Anon key** = the *public* key from Supabase. It is safe to put in the browser. The **service_role** key is NOT. Never put it in any `VITE_` variable, in Netlify, or in any file in this project.

---

## Part 0 — Optional: run on your Windows laptop first

1. Install Node.js 20 LTS from https://nodejs.org (accept the defaults).
2. Unzip `digital-shelf.zip`, for example to `C:\Users\<you>\digital-shelf`.
3. Open **PowerShell** in that folder (Shift + right click in the folder → "Open in Terminal").
4. Run:
   ```powershell
   npm install
   npm test
   npm run build
   npm run dev:admin
   ```
5. Open http://localhost:5173. With no Supabase settings the app runs in **demo mode** (data stays in this browser).

Demo mode never sends data anywhere. Leave `.env.local` absent to stay in demo mode.

---

## Part 1 — Create the Supabase project

1. Go to https://supabase.com → **Sign in** → **New project**.
2. Organization: your personal one. **Name**: `digital-shelf`. **Database password**: generate one and store it in a password manager. **Region**: the closest to Morocco that is offered.
3. Click **Create new project** and wait about 2 minutes.

### 1.1 Copy the two public values
1. In the project, open **Project Settings → API** (gear icon at the bottom left).
2. Copy **Project URL** (looks like `https://abcdefghijkl.supabase.co`). This is `VITE_SUPABASE_URL`.
3. Copy the **anon public** key (a long string starting with `eyJ`). This is `VITE_SUPABASE_ANON_KEY`.
   - If the page shows only a "publishable" key (`sb_publishable_…`) and the anon JWT is under a "Legacy API keys" tab, use the legacy anon key. The Display Client sends it as a bearer token, and that path is not verified with the newer key format.
   - Do **not** copy the `service_role` key.

### 1.2 Authentication settings
1. **Authentication → Sign In / Providers → Email**: keep it enabled.
2. Keep **Confirm email** on. New users then confirm by email before signing in.
   For a quick private trial you can turn it off, and you must turn it back on before real use.
3. **Authentication → URL Configuration**:
   - **Site URL**: the Control Center's Netlify address, for example `https://digital-shelf-admin.netlify.app` (fill in after Part 3; you can come back here).
   - **Redirect URLs**: add the same address.

---

## Part 2 — Create the database (run four SQL files once, in order)

Run these in **SQL Editor → New query**, one file at a time, in this order:

| Order | File in the project | What it does |
|---|---|---|
| 1 | `supabase/migrations/0001_schema.sql` | Tables, constraints, audit trigger |
| 2 | `supabase/migrations/0002_functions.sql` | Role checks, business functions, device API |
| 3 | `supabase/migrations/0003_rls_and_grants.sql` | Row Level Security and permissions |
| 4 | `supabase/migrations/0004_realtime_storage.sql` | Realtime publication and `product-images` storage bucket |

For each file: open it in a text editor, select all, copy, paste into SQL Editor, click **Run**.
Expect "Success. No rows returned". Run each file **only once** on a fresh project (they are not re-runnable).

Check: **Table Editor** lists `companies`, `products`, `displays`, and so on. **Storage** lists a bucket `product-images`.

### 2.1 Create the first accounts
1. **Authentication → Users → Add user → Create new user**.
2. Enter the owner's email and a strong password. Tick **Auto Confirm User**. Click **Create user**.
3. Repeat for a platform operator if you want one (optional).

### 2.2 Create a company and link the owner (SQL Editor)
Replace the email and names with yours. Run:

```sql
-- 1) Create the company (illustrative names only; do not use real retailer names)
insert into companies (name, slug) values ('Atlas Market (demo)', 'atlas-demo');

-- 2) Find its id (copy the value shown)
select id, name from companies where slug = 'atlas-demo';

-- 3) Link the owner to that company (paste the id from step 2 where shown)
insert into memberships (user_id, company_id, role)
select id, 'PASTE-COMPANY-ID-HERE', 'retailer_owner'
from auth.users where email = 'owner@example.com';

-- 4) Set the display name shown in the audit log
insert into profiles (user_id, display_name, email)
select id, 'Atlas Owner', email from auth.users where email = 'owner@example.com';
```

Roles: `retailer_owner` (everything), `retailer_manager` (catalog, pricing, layouts), `retailer_viewer` (read only).

Optional platform operator (can see every company; create it only for your own team):
```sql
insert into memberships (user_id, company_id, role)
select id, null, 'super_admin' from auth.users where email = 'platform@example.com';
```

Why SQL and not the app for this step: the first company must exist before anyone can sign in to the app.
SQL Editor runs as the database administrator, so keep this project's dashboard access restricted to you.

### 2.3 (Optional) Check Realtime
**Database → Replication** (or **Publications**): the `supabase_realtime` publication should list `products`, `displays`, `display_positions`, `product_price_changes`, `promotions`, `published_configs`, `stores`, `aisles`, `shelves`, `audit_events`. Migration 0004 adds them. If Realtime is missing, the Control Center still refreshes after each of your own changes, but changes made by other users only appear after a page reload.

---

## Part 3 — Deploy to Netlify (two sites, one repository)

You will create **two** Netlify sites from the **same** code. Create the Display Client site first because the Control Center needs its address.

### 3.1 Get the code into Netlify
Either:
Push the project folder to a GitHub repository (unzip the ZIP, then upload it with GitHub Desktop or the web upload page, making sure `package.json` sits at the top of the repository). Netlify must build from source code, so the drag-and-drop "Deploy manually" option does not work for this project.

### 3.2 Site A: Display Client
In Netlify: **Add new site → Import an existing project → GitHub → your repository**. Settings:

| Field | Value |
|---|---|
| Base directory | `apps/display` |
| Build command | `cd ../.. && npm ci && npm run build:display` |
| Publish directory | `dist` |
| Branch | `main` (or your branch) |

Environment variables (**Site configuration → Environment variables → Add a variable**):

| Key | Value |
|---|---|
| `VITE_SUPABASE_URL` | the Project URL from Part 1.1 |
| `VITE_SUPABASE_ANON_KEY` | the anon public key from Part 1.1 |

Click **Deploy**. Copy the site address (for example `https://digital-shelf-display.netlify.app`).

### 3.3 Site B: Control Center
Repeat **Add new site → Import an existing project** with the same repository:

| Field | Value |
|---|---|
| Base directory | `apps/admin` |
| Build command | `cd ../.. && npm ci && npm run build:admin` |
| Publish directory | `dist` |

Environment variables:

| Key | Value |
|---|---|
| `VITE_SUPABASE_URL` | the same Project URL |
| `VITE_SUPABASE_ANON_KEY` | the same anon public key |
| `VITE_DISPLAY_APP_URL` | the Display Client address from 3.2, for example `https://digital-shelf-display.netlify.app` |

Click **Deploy**. Copy the Control Center address.

### 3.4 Finish the links
1. Back in Supabase: **Authentication → URL Configuration** → set **Site URL** and add the **Control Center** address to **Redirect URLs**.
2. Netlify: after **any** change to a `VITE_` variable, trigger **Deploys → Trigger deploy → Deploy site**. Vite compiles these values into the app at build time.

### 3.5 Test the deployment
1. Open the Control Center address, sign in with the owner email and password.
2. **Product Catalog → Add product**, then **Shelf Management**, then **Display Management → Register display**. Copy the pairing code shown in the dialog.
3. Open the Display Client address on the screen (press **F** for fullscreen). Enter the pairing code. The strip appears after you publish a layout.
4. In **Display Management**, open the display, add a product, click **Publish layout**. Within about 10 seconds the screen updates.

If the code expired (15 minutes, single use), register the display again.

---

## Part 4 — Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| Control Center says "Supabase not configured" | A `VITE_` variable is missing or misspelled. Fix it in Netlify, then trigger a new deploy. |
| Sign-in fails with "Invalid login credentials" | Wrong password, or the user was not created with **Auto Confirm User**. |
| Signed in but no data | The user has no `memberships` row. Run step 2.2. |
| "forbidden" when saving | The role is `retailer_viewer`, or the user belongs to another company. |
| Pairing code rejected | Expired (15 minutes), already used, or mistyped. Register the display again. |
| Display stays black after pairing | No layout is published yet. Publish a layout in Display Management. |
| Display shows "Could not reach the server" | Network or Supabase URL problem on the screen's browser. The display keeps its last configuration and retries. |
| Product images do not appear | The `product-images` bucket is missing (re-run 0004) or the CSP is blocking Supabase. |

## Part 5 — What has and has not been tested

See `docs/TESTING.md`. In short: the database rules and functions were tested against an in-memory Postgres (PGlite), and the demo mode was tested in a browser. **A live Supabase project and the Netlify deployments were not tested by the author.** Run through Parts 1–3 yourself and check the results.
