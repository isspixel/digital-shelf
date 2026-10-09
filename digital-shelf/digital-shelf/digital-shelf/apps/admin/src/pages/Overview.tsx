import { useState } from 'react';
import { classifyHealth, isPromotionActive, type DisplayHealth } from '@digital-shelf/shared';
import { Badge, BarChart, Card, EmptyState, PageHeader, Select, Stat, Table, td, th, useTick } from '../components/ui';
import { useScoped } from '../lib/scoped';
import { fmtRelative } from '../lib/format';
import { navigate } from '../lib/router';

const HEALTH: Record<DisplayHealth, { label: string; tone: 'ok' | 'warn' | 'danger' | 'muted' | 'neutral' }> = {
  online: { label: 'Online', tone: 'ok' },
  recently_seen: { label: 'Recently seen', tone: 'warn' },
  offline: { label: 'Offline', tone: 'danger' },
  never_seen: { label: 'Never seen', tone: 'muted' },
  revoked: { label: 'Revoked', tone: 'neutral' },
};

export function HealthBadge({ health }: { health: DisplayHealth }) {
  const h = HEALTH[health];
  return <Badge tone={h.tone} dot>{h.label}</Badge>;
}

export function Overview() {
  const [storeId, setStoreId] = useState('');
  const s = useScoped(storeId || undefined);
  const now = useTick();
  const date = new Date(now);
  const active = s.displays.filter((d) => !d.revokedAt);
  const healthOf = (d: (typeof s.displays)[number]) => classifyHealth(d, date);
  const online = active.filter((d) => healthOf(d) === 'online').length;
  const offline = active.filter((d) => ['offline', 'never_seen'].includes(healthOf(d))).length;
  const stores = storeId ? s.stores.filter((x) => x.id === storeId) : s.stores;
  const failedSync = active.filter((d) => ['online', 'recently_seen'].includes(healthOf(d)) && (d.lastAckVersion ?? 0) < d.configVersion && d.configVersion > 0);
  const activePromos = s.promotions.filter((p) => p.status === 'published' && isPromotionActive(p, date));
  const pendingPrices = s.priceChanges.filter((c) => c.status === 'draft').length + s.promotions.filter((p) => p.status === 'draft').length;
  const productCount = s.products.filter((p) => !p.archived).length;
  // Charts use only the workspace's current data (no invented history).
  const healthCounts = (['online', 'recently_seen', 'offline', 'never_seen'] as DisplayHealth[]).map((h) => ({
    label: HEALTH[h].label,
    value: active.filter((d) => healthOf(d) === h).length,
    tone: h === 'online' ? 'ok' as const : h === 'recently_seen' ? 'warn' as const : h === 'offline' ? 'danger' as const : 'accent' as const,
  }));
  const categoryMap = new Map<string, number>();
  for (const p of s.products) if (!p.archived) categoryMap.set(p.category, (categoryMap.get(p.category) ?? 0) + 1);
  const categoryCounts = [...categoryMap.entries()].sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value }));

  if (!s.company) {
    return <EmptyState title="No company selected" description="Choose a company from the top bar to see its overview." />;
  }

  return (
    <>
      <PageHeader
        title={`Overview · ${s.company.name}`}
        description="Live figures calculated from this workspace's data. Displays are reported as online only after a recent heartbeat."
        actions={
          <Select aria-label="Filter by store" value={storeId} onChange={(e) => setStoreId(e.target.value)} className="w-56">
            <option value="">All stores</option>
            {s.stores.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </Select>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Total stores" value={stores.length} />
        <Stat label="Registered displays" value={active.length} hint={`${s.displays.length - active.length} revoked`} />
        <Stat label="Online displays" value={online} tone="ok" hint="Heartbeat within 60 s" />
        <Stat label="Offline displays" value={offline} tone={offline ? 'danger' : undefined} hint="Offline or never seen" />
        <Stat label="Products" value={productCount} hint="Excludes archived" />
        <Stat label="Active promotions" value={activePromos.length} />
        <Stat label="Pending updates" value={pendingPrices} hint="Draft prices and promotions" tone={pendingPrices ? 'warn' : undefined} />
        <Stat label="Failed synchronizations" value={failedSync.length} tone={failedSync.length ? 'danger' : undefined} hint="Connected but not on latest version" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title="Display health" subtitle="Current status of registered displays">
          {active.length === 0 ? (
            <EmptyState title="No displays registered" description="Health appears once a display is registered and paired." />
          ) : (
            <BarChart label="Displays by health status" items={healthCounts} />
          )}
        </Card>
        <Card title="Catalog by category" subtitle="Active products (archived excluded)">
          {categoryCounts.length === 0 ? (
            <EmptyState title="No products yet" description="Add products in the Product Catalog to see the breakdown." />
          ) : (
            <BarChart label="Products by category" items={categoryCounts} />
          )}
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-5">
        <Card title="Displays" subtitle="Status and sync state" className="xl:col-span-3" actions={<button type="button" onClick={() => navigate('monitoring')} className="text-xs font-semibold text-accent hover:underline">Open monitoring →</button>}>
          {s.displays.length === 0 ? (
            <EmptyState title="No displays yet" description="Register a display in Display Management to start syncing." action={<button type="button" className="text-xs font-medium text-accent" onClick={() => navigate('displays')}>Register a display</button>} />
          ) : (
            <Table label="Display status summary">
              <thead><tr><th className={th}>Display</th><th className={th}>Store</th><th className={th}>Status</th><th className={th}>Version</th></tr></thead>
              <tbody>
                {s.displays.map((d) => {
                  const store = s.stores.find((x) => x.id === d.storeId);
                  return (
                    <tr key={d.id} className="hover:bg-charcoal-50/60">
                      <td className={td}><span className="font-medium text-charcoal-900">{d.name}</span></td>
                      <td className={td}>{store?.name ?? '—'}</td>
                      <td className={td}><HealthBadge health={healthOf(d)} /></td>
                      <td className={`${td} tabular text-xs`}>v{d.configVersion} · ack {d.lastAckVersion ?? '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </Card>

        <Card title="Recent activity" subtitle="Latest audited actions" className="xl:col-span-2">
          {s.audit.length === 0 ? (
            <EmptyState title="No activity yet" description="Actions such as price changes and publishing appear here." />
          ) : (
            <ol className="flex flex-col gap-3">
              {s.audit.slice(0, 8).map((a) => (
                <li key={a.id} className="flex gap-3 text-sm">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-charcoal-400" aria-hidden />
                  <div className="min-w-0">
                    <p className="truncate text-charcoal-800">{a.summary}</p>
                    <p className="text-xs text-charcoal-400">{a.actor} · {fmtRelative(a.at, now)}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

    </>
  );
}
