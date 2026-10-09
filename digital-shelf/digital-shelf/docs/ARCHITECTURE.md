# Architecture

```
digital-shelf/
├── apps/admin/           Control Center (React, TypeScript, Vite, Tailwind)  → Netlify site A
├── apps/display/         Display Client (black kiosk strip)                  → Netlify site B
├── packages/shared/      Domain rules, money, validation, config generation, tests
├── supabase/migrations/  0001 schema · 0002 functions · 0003 RLS/grants · 0004 realtime/storage
├── supabase/functions/   Intentionally empty (no Edge Functions needed)
└── docs/                 SETUP, SECURITY, TESTING, DEMO, ARCHITECTURE
```

## Two modes, one code base
- **Demo mode** (no `VITE_SUPABASE_*` variables): the Control Center keeps its state in localStorage, applies the pure domain functions in `packages/shared/src/domain.ts`, and notifies display tabs over BroadcastChannel. Same browser only.
- **Supabase mode** (both `VITE_SUPABASE_*` variables set):
  - **Control Center** signs in with Supabase Auth. It loads a snapshot of the tables (RLS limits rows to the user's companies), maps them to the same `DemoState` shape the pages already read, and refetches (debounced) on Realtime change events. Writes call the SQL functions by name through `apps/admin/src/lib/remote.ts`. Every page chooses the path with `write(demo, remote)` in `apps/admin/src/lib/store.ts`.
  - **Display Client** shows a pairing screen once. It then polls `device_get_config` every 10 seconds with its own token, acknowledges the version it rendered (`device_ack`), and sends a heartbeat every 15 seconds. It does not use Realtime.

## Data flow for the vertical slice
1. Manager creates a product → `create_product` (validates SKU, GTIN, category, price; uploads thumbnail to Storage if provided).
2. Manager places it on a display's draft layout → `save_layout_draft`.
3. Owner or manager publishes the layout → `publish_layout` → `refresh_display_config` builds the payload and stores a new **version** only if the content hash changed.
4. Price change: `request_price_change` (draft) → `publish_price_change` → products update → every affected display gets a new version.
5. Display polls → `device_get_config` returns the latest version → renders → `device_ack(version)`. The Control Center shows "synced" when `last_ack_version` equals `config_version`.

## Decisions worth knowing
- **Money** is `integer` centimes in the database and in the domain code. Decimal text is parsed by `parsePriceToCents`.
- **Promotions** do not overlap per product. The check runs under `pg_advisory_xact_lock` inside `create_promotion`, because the btree_gist exclusion constraint is not available in every environment.
- **Published configs are append-only**; a new version is a new row. Display acknowledgments never move backwards.
- **Draft and published layouts** share one table, distinguished by `layout`.
- **Polling for displays** instead of Realtime keeps anon users away from Realtime, and it survives network drops because each poll re-reads the full config.
- **Config refresh** runs after relevant writes (price, promotion, layout, archive). A display with no published layout has no configuration (version 0).

## Known limitations
- In Supabase mode, a few Control Center actions are not connected yet and show a clear message instead of working: CSV product import, moving a display to another store, and simulated display power (demo only by design).
- The display resolves each promotion's start and end against its own clock (`resolvePrice`). A scheduled promotion starts on time without another publish, provided it was published before the start time (publishing refreshes the config).
- Pairing codes cannot be regenerated from the UI. Register the display again.
