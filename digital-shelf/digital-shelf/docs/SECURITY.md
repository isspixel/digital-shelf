# Security model

## Principles
1. **Only the public anon key reaches the browser.** The service_role key is never used by this project, and must never be placed in any `VITE_` variable, Netlify variable, or committed file.
2. **Row Level Security on every table.** Signed-in users can only `SELECT` rows of companies they belong to (`memberships`). No table allows direct `INSERT`, `UPDATE` or `DELETE` from clients.
3. **All writes go through SECURITY DEFINER functions** (`supabase/migrations/0002_functions.sql`). Each function checks the caller's role itself (`assert_writer`, `assert_owner`) and validates its input, because the function runs with the owner's privileges.
4. **Devices are read-only and token-scoped.** A display pairs once with a one-time code. The server returns a random 256-bit token once and stores only its SHA-256 hash. The device can call four functions (`pair_device`, `device_get_config`, `device_heartbeat`, `device_ack`), and each takes only its token (or code). The device cannot read tables, call write functions, or see other displays.
5. **Audit log is append-only.** `audit_events` rejects `UPDATE` and `DELETE` by trigger, and clients have no write grant on it.
6. **Money is integer centimes.** No floating point in storage or comparisons.

## Who can do what

| Role | Read own company | Write catalog, pricing, promotions, layouts | Register/revoke displays | Manage team, delete/revoke owner rights |
|---|---|---|---|---|
| `retailer_owner` | yes | yes | yes (revoke: owner only) | yes |
| `retailer_manager` | yes | yes | register: yes, revoke: no | no |
| `retailer_viewer` | yes | no | no | no |
| `super_admin` (platform, no company) | all companies, read | yes (for support) | yes | create companies |

Every write is also recorded in `audit_events` with the actor's display name.

## Tenant isolation: how it is enforced and tested
- RLS policies filter every tenant table by `is_company_member(company_id)`.
- The helper functions are SECURITY DEFINER and set `search_path`, so policies do not recurse and cannot be hijacked by a search-path attack.
- `revoke all` on tables and `revoke execute` on all functions run first. Then only the listed functions are granted.
- Tests in `packages/shared/tests/db.test.ts` check that a user of company B sees none of company A's products, displays, configs or audit rows; cannot write to A; and that anon and signed-in users cannot read device secrets.

## Device pairing and tokens
- Pairing code: 10 characters from a 32-symbol alphabet with no look-alike characters (about 50 bits). Valid 15 minutes, single use. Stored as SHA-256 hash.
- Device token: 32 random bytes (hex), returned once, stored as SHA-256 hash.
- Revocation (`revoke_display`) revokes all device tokens and expires pending codes. The next poll gets "unauthorized", and the display returns to the pairing screen.

## Known gaps (not yet implemented; decide before production)
- **No rate limit on `pair_device`.** A determined attacker could try many codes. The code space and 15-minute expiry make this hard, but a database-side attempt counter or a Supabase Edge Function rate limiter is recommended.
- **Public product images.** The `product-images` bucket is public-read so the kiosk can load thumbnails without a login. Image URLs are guessable only by path (`<company_id>/<random uuid>.jpg`), but the bucket is still public-read.
- **Display tokens are stored in the browser's localStorage** of the kiosk. Anyone with physical access to that browser profile could read the token. Revoke the display if a device is lost.
- **Email confirmation and password policy** are Supabase Auth settings you must configure (see SETUP.md).
- **No MFA** is configured.
- Pricing is a single-step draft → publish with one approver. There is no four-eyes approval.
- The Realtime publication does not filter by the display; displays do not use Realtime at all (they poll), so no anon Realtime access is needed.
