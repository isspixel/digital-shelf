# Testing: what runs, what was verified, what is not verified

## Commands

| Command | What it runs | Needs |
|---|---|---|
| `npm test` | All unit and database tests in `packages/shared` (Vitest) | Nothing |
| `npm run typecheck` | TypeScript checks for shared, admin and display | Nothing |
| `npm run build` | Production builds of both apps | Nothing (demo mode if no env) |
| `npm run build:demo` | Single-origin demo bundle (Control Center + Display under `/display-app/`) | Nothing |
| `npm run dev:demo` | Both dev servers for demo mode | Nothing |
| `python scripts/e2e_price_sync.py` | Browser end-to-end demo: create product → place on display → publish price → display updates | `dev:demo` running, `pip install playwright` and `python -m playwright install chromium` |

## Database tests (`packages/shared/tests/db.test.ts`)

These tests apply the real migration files (`0001`–`0004`) to an in-memory PostgreSQL (PGlite, same engine family as Supabase) and run every check as a real database role:
- `anon` (no login), `authenticated` (a signed-in user with a mock JWT subject), and the owner/superuser for fixtures only.

They cover: GTIN check digits; product validation and duplicate active SKUs; archive and SKU reuse; price drafts (one per product), publish with a stale-price guard, cancel, audit entries; promotion rules (below the standard price, end after start, overlap refused under an advisory lock, scheduled windows in the device config); layouts (width limits, duplicates, archived products, empty publish); display registration with one-time pairing codes (only SHA-256 hashes stored); device token rules (wrong, expired, reused, revoked); config versioning (unchanged content keeps its version, price changes bump it); acknowledgments that never go backwards; tenant isolation (RLS, cross-company writes refused, viewer read-only, direct table writes refused, device secrets unreadable by clients, anon limited to device functions); audit log immutability.

**Result on the final code: 92 of 92 tests passed** (53 existing domain/UI-logic tests + 39 database tests). The count is from `npm test`.

### Limits of these tests (honest)
- PGlite is not the Supabase service. The `auth` schema is a shim (`auth.uid()` reads `request.jwt.claim.sub`). Real Supabase JWT validation, email confirmation, password rules and token expiry are **not** exercised.
- Storage policies and the Realtime publication are guarded with `DO` blocks and are **skipped** under PGlite, because those schemas do not exist there. Their SQL has not been executed against a real Supabase project.
- Rate limiting of pairing attempts is not implemented in the database (documented in `docs/SECURITY.md`).

## Browser tests

- `scripts/e2e_price_sync.py` was run in demo mode and passed (`DEMO OK`) after the Supabase-mode changes. It covers demo mode only.
- No browser test has been run against Supabase mode.

## Not tested (must be verified by you)

- Sign-in with Supabase Auth in the deployed Control Center.
- Reads and writes through PostgREST/RPC with the real anon key and a real user session.
- Realtime change notifications reaching the browser.
- Image upload to Storage and public image URLs.
- Display pairing and polling from a kiosk browser on the internet.
- Netlify builds and the Content-Security-Policy in a real deployment.
- Unit tests for `apps/admin` and `apps/display` UI code: **none written yet**.

The setup steps in `docs/SETUP.md` are the checklist for the first live run.
