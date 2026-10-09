import type { ReactNode } from 'react';
import { DEMO_MODE } from '../lib/env';
import { setSession, useSession } from '../lib/session';
import { signOutRemote } from '../lib/remote';
import { ROUTES, navigate, type Route } from '../lib/router';
import { useDemoState } from '../lib/store';
import { Badge } from './ui';

export function Sidebar({ route }: { route: Route }) {
  return (
    <aside className="flex h-full w-full flex-col bg-charcoal-900 text-charcoal-300 md:w-60 md:shrink-0">
      <div className="flex items-center gap-2.5 px-5 pb-6 pt-6">
        <div className="grid h-8 w-8 place-items-center rounded-lg bg-white/10 text-sm font-semibold text-white">DS</div>
        <div>
          <p className="text-sm font-semibold tracking-tight text-white">Digital Shelf</p>
          <p className="text-[11px] text-charcoal-400">Control Center</p>
        </div>
      </div>
      <nav aria-label="Main" className="flex-1 overflow-y-auto px-3">
        <ul className="flex flex-col gap-0.5">
          {ROUTES.map((r, i) => {
            const active = r.id === route;
            return (
              <li key={r.id}>
                <a
                  href={`#/${r.id}`}
                  aria-current={active ? 'page' : undefined}
                  className={`group flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] transition-colors duration-150 ${active ? 'bg-white/10 text-white' : 'text-charcoal-300 hover:bg-white/5 hover:text-white'}`}
                >
                  <span className="tabular w-4 text-[11px] text-charcoal-400">{String(i + 1).padStart(2, '0')}</span>
                  {r.label}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="border-t border-white/5 p-4 text-[11px] leading-relaxed text-charcoal-400">
        {DEMO_MODE ? 'Demo mode · data lives in this browser only.' : 'Connected to the configured backend.'}
      </div>
    </aside>
  );
}

export function Topbar({ title }: { title: string }) {
  const session = useSession();
  const state = useDemoState();
  const user = state.members.find((m) => m.id === session?.userId);
  const company = state.companies.find((c) => c.id === session?.companyId);
  return (
    <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-charcoal-200/70 bg-paper/90 px-4 py-3 backdrop-blur md:px-8">
      <div className="flex items-center gap-3">
        <h2 className="text-sm font-medium text-charcoal-400">{title}</h2>
        {DEMO_MODE && <Badge tone="warn" dot>Demo mode</Badge>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {session?.role === 'super_admin' ? (
          <label className="flex items-center gap-2 text-xs text-charcoal-400">
            Company
            <select
              value={session.companyId ?? ''}
              onChange={(e) => setSession({ ...session, companyId: e.target.value })}
              className="rounded-lg border border-charcoal-200 bg-white px-2 py-1.5 text-xs text-charcoal-900 focus:outline-none focus:ring-2 focus:ring-charcoal-900/10"
            >
              {state.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        ) : (
          <span className="text-xs text-charcoal-600">{company?.name}</span>
        )}
        <div className="flex items-center gap-2 rounded-full bg-white px-2.5 py-1 ring-1 ring-charcoal-200">
          <span className="grid h-6 w-6 place-items-center rounded-full bg-charcoal-900 text-[10px] font-semibold text-white">
            {(user?.name ?? '?').split(' ').map((w) => w[0]).slice(0, 2).join('')}
          </span>
          <div className="leading-tight">
            <p className="text-xs font-medium text-charcoal-900">{user?.name ?? 'Signed out'}</p>
            <p className="text-[10px] text-charcoal-400">{session?.role.replace('_', ' ')}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => { if (DEMO_MODE) setSession(null); else void signOutRemote(); navigate('overview'); }}
          className="rounded-lg px-2.5 py-1.5 text-xs text-charcoal-600 hover:bg-charcoal-100"
        >
          Sign out
        </button>
      </div>
    </header>
  );
}

export function Page({ route, children }: { route: Route; children: ReactNode }) {
  const label = ROUTES.find((r) => r.id === route)?.label ?? '';
  return (
    <div className="flex min-h-full flex-col md:flex-row">
      <div className="md:sticky md:top-0 md:h-screen">
        <Sidebar route={route} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar title={label} />
        <main id="main" className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 md:px-8 md:py-8">{children}</main>
      </div>
    </div>
  );
}
