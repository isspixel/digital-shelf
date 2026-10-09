# Premium UI redesign: summary

Scope: visual and UX changes only. Logic, routes, Supabase integration, schema, and migrations are unchanged.

## Control Center (apps/admin)
- Dark navy sidebar with 18px stroke icons, a 3px active indicator, and an accessible `aria-current` state.
- Mobile/tablet: navigation becomes a drawer (hamburger in the top bar, overlay, Escape to close, closes on navigation).
- Skip-to-content link; focus rings in accent blue; `prefers-reduced-motion` disables animations.
- Top bar: company, role chip, sign out, and a thin progress bar driven by in-flight data calls (`useBusy`).
- Overview: stat cards with a coloured top rule, plus two real-data bar charts (display health, catalog by category).
- Shared UI kit (`ui.tsx`): softer cards and shadows, tactile buttons, larger modals with pop-in, uppercase table headers, product thumbnails at 40px, `Skeleton` and `BarChart` components.

## Display Client (apps/display)
- Still a pure black strip with white prices and colour only in thumbnails.
- Tighter price typography (semibold, tabular figures) and a discreet angled discount chip: solid white with black text.

## Screenshots (docs/screenshots)
- admin-overview-desktop.png, admin-overview-tablet.png, admin-overview-mobile.png
- admin-products-*.png, admin-displays-*.png, admin-promotions-*.png (desktop, tablet, mobile)
- display-desktop.png, display-tablet.png, display-mobile.png
Captured from the demo build with headless Chromium (Playwright) on 2026-10-09. Demo data only.

## Verification
- `npm test`: 92/92 passed. `npm run typecheck`: clean. `npm run build:demo`, `build:admin`, `build:display`: succeeded.
- `scripts/e2e_price_sync.py`: DEMO OK.
- No service-role strings in built output.
- Not tested: a live Supabase project. The Supabase path has not been exercised end to end here.
