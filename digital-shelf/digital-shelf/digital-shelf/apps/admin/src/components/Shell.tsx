import { useEffect, useState, type ReactNode } from 'react';
import { DEMO_MODE } from '../lib/env';
import { setSession, useSession } from '../lib/session';
import { signOutRemote } from '../lib/remote';
import { ROUTES, navigate, useRoute, type Route } from '../lib/router';
import { useBusy, useDemoState } from '../lib/store';
import { Badge } from './ui';

/** 24px stroke icons, one path per navigation item. Decorative: labels carry the meaning. */
const ICON: Record<Route, string> = {
  overview: 'M3 13h8V3H3zM13 21h8V11h-8zM13 3v6h8V3zM3 21h8v-6H3z',
  companies: 'M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6M9 10h.01M15 10h.01',
  products: 'M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8',
  shelves: 'M3 5h18M3 12h18M3 19h18M7 2v6M17 9v6M9 16v6',
  displays: 'M3 4h18v12H3zM8 20h8M12 16v4',
  pricing: 'M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8zM7.5 7.5h.01',
  promotions: 'M3 11v2a2 2 0 0 0 2 2h1l3 5h2l-2-5h7l6 3V5l-6 3H5a2 2 0 0 0-2 2z',
  monitoring: 'M3 12h4l3-8 4 16 3-8h4',
  activity: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01',
  team: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
};

function NavIcon({ route }: { route: Route }) {
  return (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={ICON[route]} />
    </svg>
  );
}

export function Sidebar({ route, open, onClose }: { route: Route; open: boolean; onClose: () => void }) {
  return (
    <aside
      id="sidebar"
      aria-label="Primary"
      className={`on-navy fixed inset-y-0 left-0 z-50 flex w-72 flex-col bg-gradient-to-b from-navy-900 to-navy-950 text-navy-300 shadow-2xl transition-transform duration-200 ease-out md:sticky md:top-0 md:z-auto md:h-screen md:w-64 md:shrink-0 md:translate-x-0 md:shadow-none ${open ? 'translate-x-0' : '-translate-x-full'}`}
    >
      <div className="flex items-center gap-3 px-5 pb-6 pt-6">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-[#4d82e8] to-[#2c63d3] text-sm font-semibold text-white shadow-lg shadow-black/30">DS</div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold tracking-tight text-white">Digital Shelf</p>
          <p className="text-[11px] text-navy-300/80">Control Center</p>
        </div>
        <button type="button" onClick={onClose} className="ml-auto rounded-md p-1.5 text-navy-300 hover:bg-white/10 hover:text-white md:hidden" aria-label="Close navigation">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </div>
      <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 pb-4">
        <ul className="flex flex-col gap-0.5">
          {ROUTES.map((r) => {
            const active = r.id === route;
            return (
              <li key={r.id}>
                <a
                  href={`#/${r.id}`}
                  onClick={onClose}
                  aria-current={active ? 'page' : undefined}
                  className={`relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-medium transition-colors duration-150 ${active ? 'bg-white/[0.09] text-white' : 'text-navy-300 hover:bg-white/[0.05] hover:text-white'}`}
                >
                  {active && <span aria-hidden className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-[#7fa6f2]" />}
                  <NavIcon route={r.id} />
                  <span className="truncate">{r.label}</span>
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="border-t border-white/[0.06] p-4 text-[11px] leading-relaxed text-navy-300/80">
        {DEMO_MODE ? 'Demo mode · data lives in this browser only.' : 'Connected to the configured backend.'}
      </div>
    </aside>
  );
}

export function Topbar({ title, onMenu }: { title: string; onMenu: () => void }) {
  const session = useSession();
  const state = useDemoState();
  const busy = useBusy();
  const user = state.members.find((m) => m.id === session?.userId);
  const company = state.companies.find((c) => c.id === session?.companyId);
  const initials = (user?.name ?? '?').split(' ').map((w) => w[0]).slice(0, 2).join('');
  return (
    <header className="sticky top-0 z-30 border-b border-charcoal-200/70 bg-white/85 backdrop-blur-md">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <button type="button" onClick={onMenu} aria-controls="sidebar" className="grid h-9 w-9 place-items-center rounded-lg text-charcoal-600 hover:bg-charcoal-100 md:hidden" aria-label="Open navigation">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
          </button>
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-charcoal-400">{company?.name ?? 'Digital Shelf'}</p>
            <h2 className="truncate text-sm font-semibold text-charcoal-900">{title}</h2>
          </div>
          {DEMO_MODE && <Badge tone="warn" dot>Demo mode</Badge>}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {session?.role === 'super_admin' && (
            <label className="flex items-center gap-2 text-xs text-charcoal-400">
              Company
              <select
                value={session.companyId ?? ''}
                onChange={(e) => setSession({ ...session, companyId: e.target.value })}
                className="rounded-lg border border-charcoal-200 bg-white px-2.5 py-1.5 text-xs text-charcoal-900 focus:outline-none focus:ring-2 focus:ring-accent/25"
              >
                {state.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
          )}
          <div className="flex items-center gap-2.5 rounded-full bg-charcoal-50 py-1 pl-1 pr-3 ring-1 ring-charcoal-200/80">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-gradient-to-br from-navy-700 to-navy-900 text-[10px] font-semibold text-white">{initials}</span>
            <div className="leading-tight">
              <p className="text-xs font-medium text-charcoal-900">{user?.name ?? 'Signed out'}</p>
              <p className="text-[10px] capitalize text-charcoal-400">{session?.role.replace('_', ' ')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => { if (DEMO_MODE) setSession(null); else void signOutRemote(); navigate('overview'); }}
            className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-charcoal-600 transition-colors hover:bg-charcoal-100 hover:text-charcoal-900"
          >
            Sign out
          </button>
        </div>
      </div>
      <div className="relative h-0.5 overflow-hidden" aria-hidden>
        {busy && <div className="busy-bar absolute inset-0" />}
      </div>
    </header>
  );
}

export function Page({ route, children }: { route: Route; children: ReactNode }) {
  const label = ROUTES.find((r) => r.id === route)?.label ?? '';
  const [menuOpen, setMenuOpen] = useState(false);
  // Close the drawer on navigation and on Escape, and lock background scrolling while it is open on small screens.
  const current = useRoute().route;
  useEffect(() => setMenuOpen(false), [current]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div className="flex min-h-full">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-lg focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:shadow-lg">Skip to content</a>
      {menuOpen && <div className="fixed inset-0 z-40 bg-navy-950/50 backdrop-blur-[2px] md:hidden" onClick={() => setMenuOpen(false)} aria-hidden />}
      <Sidebar route={route} open={menuOpen} onClose={() => setMenuOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar title={label} onMenu={() => setMenuOpen(true)} />
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 md:px-8 md:py-8">{children}</main>
      </div>
    </div>
  );
}
