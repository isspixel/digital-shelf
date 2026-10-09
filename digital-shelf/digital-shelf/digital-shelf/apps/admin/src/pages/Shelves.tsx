import { useState } from 'react';
import { createAisle, createShelf } from '@digital-shelf/shared';
import { Badge, Button, Card, EmptyState, Field, Input, PageHeader, Select, toast } from '../components/ui';
import { dispatch, write } from '../lib/store';
import { remote } from '../lib/remote';
import { useScoped } from '../lib/scoped';
import { navigate } from '../lib/router';

export function Shelves() {
  const s = useScoped();
  const [storeId, setStoreId] = useState('');
  const store = s.stores.find((x) => x.id === (storeId || s.stores[0]?.id));
  const aisles = s.aisles.filter((a) => a.storeId === store?.id);
  const [aisleForm, setAisleForm] = useState({ code: '', name: '' });
  const [aisleErr, setAisleErr] = useState<Record<string, string>>({});
  const [shelfForm, setShelfForm] = useState<Record<string, { name: string; level: string }>>({});

  if (!s.company) return <EmptyState title="No company selected" description="Choose a company from the top bar." />;
  if (s.stores.length === 0) {
    return (
      <>
        <PageHeader title="Shelf Management" description="Company → Store → Aisle → Shelf → Display" />
        <EmptyState title="Create a store first" description="Aisles and shelves belong to a store." action={<Button variant="primary" onClick={() => navigate('companies')}>Go to Companies & Stores</Button>} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Shelf Management"
        description="Organise each store into aisles and shelves. Displays are mounted on shelves and receive their layouts from there."
        actions={
          <Select aria-label="Store" value={store?.id ?? ''} onChange={(e) => setStoreId(e.target.value)} className="w-64">
            {s.stores.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </Select>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          {aisles.length === 0 && <EmptyState title="No aisles in this store" description="Add an aisle using the form on the right." />}
          {aisles.map((a) => {
            const shelves = s.shelves.filter((x) => x.aisleId === a.id).sort((x, y) => x.level - y.level);
            const f = shelfForm[a.id] ?? { name: '', level: String((shelves.at(-1)?.level ?? 0) + 1) };
            return (
              <Card key={a.id} title={`Aisle ${a.code} · ${a.name}`} subtitle={`${shelves.length} shelves`}>
                {shelves.length === 0 ? (
                  <p className="mb-4 text-xs text-charcoal-400">No shelves yet.</p>
                ) : (
                  <ul className="mb-4 grid gap-2 sm:grid-cols-2">
                    {shelves.map((sh) => {
                      const mounted = s.displays.filter((d) => d.shelfId === sh.id && !d.revokedAt);
                      return (
                        <li key={sh.id} className="rounded-lg border border-charcoal-200/80 p-3">
                          <div className="flex items-center justify-between">
                            <p className="text-sm font-medium text-charcoal-900">{sh.name}</p>
                            <Badge>Level {sh.level}</Badge>
                          </div>
                          <p className="mt-2 text-xs text-charcoal-400">
                            {mounted.length ? mounted.map((d) => d.name).join(', ') : 'No display mounted'}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <form
                  className="flex flex-wrap items-end gap-3"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const r = await write(() => dispatch((st) => createShelf(st, s.session, a.id, f.name, Number(f.level), new Date())), () => remote.createShelf(a.id, f.name, Number(f.level)));
                    if (r.ok) { toast('ok', 'Shelf created.'); setShelfForm({ ...shelfForm, [a.id]: { name: '', level: String(Number(f.level) + 1) } }); }
                    else toast('danger', r.error);
                  }}
                >
                  <Field label="Shelf name" id={`sh-${a.id}`}><Input id={`sh-${a.id}`} disabled={!s.canWrite} value={f.name} onChange={(e) => setShelfForm({ ...shelfForm, [a.id]: { ...f, name: e.target.value } })} placeholder="Dairy wall" className="w-48" /></Field>
                  <Field label="Level" id={`lv-${a.id}`}><Input id={`lv-${a.id}`} type="number" min={1} max={10} disabled={!s.canWrite} value={f.level} onChange={(e) => setShelfForm({ ...shelfForm, [a.id]: { ...f, level: e.target.value } })} className="w-24" /></Field>
                  <Button type="submit" disabled={!s.canWrite}>Add shelf</Button>
                </form>
              </Card>
            );
          })}
        </div>

        <Card title="Add aisle" subtitle={store ? `In ${store.name}` : undefined} className="h-fit">
          {!s.canWrite && <p className="mb-3 text-xs text-charcoal-400">Read-only for your role.</p>}
          <form
            className="flex flex-col gap-4"
            noValidate
            onSubmit={async (e) => {
              e.preventDefault();
              if (!store) return;
              const r = await write(() => dispatch((st) => createAisle(st, s.session, store.id, aisleForm.code, aisleForm.name, new Date())), () => remote.createAisle(store.id, aisleForm.code, aisleForm.name));
              if (r.ok) { toast('ok', 'Aisle created.'); setAisleForm({ code: '', name: '' }); setAisleErr({}); }
              else { setAisleErr(r.fieldErrors ?? {}); toast('danger', r.error); }
            }}
          >
            <Field label="Aisle code" error={aisleErr.code} hint="1–8 letters or digits, e.g. A1"><Input value={aisleForm.code} error={aisleErr.code} disabled={!s.canWrite} onChange={(e) => setAisleForm({ ...aisleForm, code: e.target.value })} className="uppercase" /></Field>
            <Field label="Name"><Input value={aisleForm.name} disabled={!s.canWrite} onChange={(e) => setAisleForm({ ...aisleForm, name: e.target.value })} placeholder="Fresh & Dairy" /></Field>
            <div><Button type="submit" variant="primary" disabled={!s.canWrite}>Add aisle</Button></div>
          </form>
        </Card>
      </div>
    </>
  );
}
