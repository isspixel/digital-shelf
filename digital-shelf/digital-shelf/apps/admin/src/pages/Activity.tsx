import { useMemo, useState } from 'react';
import { Card, EmptyState, Input, PageHeader, Select, Table, td, th } from '../components/ui';
import { useScoped } from '../lib/scoped';
import { fmtDateTime } from '../lib/format';

export function Activity() {
  const s = useScoped();
  const [q, setQ] = useState('');
  const [entity, setEntity] = useState('');
  const entities = useMemo(() => [...new Set(s.audit.map((a) => a.entityType))].sort(), [s.audit]);
  const rows = s.audit.filter((a) =>
    (!entity || a.entityType === entity) &&
    (!q || `${a.summary} ${a.action} ${a.actor}`.toLowerCase().includes(q.toLowerCase())),
  );
  return (
    <>
      <PageHeader title="Activity Logs" description="Append-only record of important actions: products, prices, promotions, layouts, devices and permissions. Entries cannot be edited or deleted from the application." />
      <Card actions={
        <>
          <Input aria-label="Search activity" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} className="w-56" />
          <Select aria-label="Entity type" value={entity} onChange={(e) => setEntity(e.target.value)} className="w-40">
            <option value="">All types</option>
            {entities.map((x) => <option key={x}>{x}</option>)}
          </Select>
        </>
      }>
        {rows.length === 0 ? <EmptyState title="No matching activity" description="Actions you take in the Control Center are recorded here." /> : (
          <Table label="Audit log">
            <thead><tr><th className={th}>When</th><th className={th}>Actor</th><th className={th}>Action</th><th className={th}>Details</th></tr></thead>
            <tbody>
              {rows.slice(0, 300).map((a) => (
                <tr key={a.id} className="hover:bg-charcoal-50/60">
                  <td className={`${td} whitespace-nowrap text-xs tabular`}>{fmtDateTime(a.at)}</td>
                  <td className={`${td} text-xs`}>{a.actor}</td>
                  <td className={td}><code className="rounded bg-charcoal-100 px-1.5 py-0.5 text-[11px] text-charcoal-800">{a.action}</code></td>
                  <td className={`${td} text-xs`}>{a.summary}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        {rows.length > 300 && <p className="mt-3 text-xs text-charcoal-400">Showing the latest 300 of {rows.length} entries.</p>}
      </Card>
    </>
  );
}
