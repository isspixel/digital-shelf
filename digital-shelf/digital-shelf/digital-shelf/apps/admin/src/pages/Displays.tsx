import { useMemo, useState } from 'react';
import {
  addDraftPosition, classifyHealth, clampWidth, formatMAD, MAX_WIDTH_UNITS, MIN_WIDTH_UNITS, publishLayout,
  registerDisplay, reassignDisplay, revokeDisplay, setDraftPositions, validateLayout, type Display, type Position,
} from '@digital-shelf/shared';
import { Badge, Button, Card, Confirm, EmptyState, Field, Input, Modal, Notice, PageHeader, Select, Table, td, th, toast, useTick } from '../components/ui';
import { dispatch, write } from '../lib/store';
import { remote } from '../lib/remote';
import { useScoped, type Scoped } from '../lib/scoped';
import { navigate } from '../lib/router';
import { fmtRelative } from '../lib/format';
import { HealthBadge } from './Overview';

export const RESOLUTION_PRESETS = [
  { label: 'Ultra-wide 32:9 · 5120 × 1440', w: 5120, h: 1440, units: 32 },
  { label: 'Ultra-wide 32:9 · 3840 × 1080', w: 3840, h: 1080, units: 24 },
  { label: 'Ultra-wide 32:9 · 2560 × 720', w: 2560, h: 720, units: 16 },
  { label: 'Strip 4:1 · 1920 × 480', w: 1920, h: 480, units: 12 },
  { label: 'Custom', w: 0, h: 0, units: 24 },
];

export function aspectLabel(w: number, h: number): string {
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  const g = gcd(w, h) || 1;
  return `${w / g}:${h / g}`;
}

export function Displays({ selectedId }: { selectedId: string | null }) {
  const s = useScoped();
  const selected = s.displays.find((d) => d.id === selectedId);
  if (selectedId && selected) return <LayoutEditor display={selected} s={s} />;
  return <DisplayList s={s} />;
}

function DisplayList({ s }: { s: Scoped }) {
  const now = new Date(useTick());
  const [registerOpen, setRegisterOpen] = useState(false);
  const [reassign, setReassign] = useState<Display | null>(null);
  const [revoke, setRevoke] = useState<Display | null>(null);

  return (
    <>
      <PageHeader
        title="Display Management"
        description="Register ultra-wide displays, assign them to shelves, and edit the product strip each display shows."
        actions={<Button variant="primary" disabled={!s.canWrite || s.stores.length === 0} onClick={() => setRegisterOpen(true)}>Register display</Button>}
      />
      {s.stores.length === 0 && <div className="mb-4"><Notice tone="warn">Create a store before registering displays.</Notice></div>}
      <Card>
        {s.displays.length === 0 ? (
          <EmptyState title="No displays registered" description="Register a display, then open its layout editor to add products." />
        ) : (
          <Table label="Displays">
            <thead>
              <tr>
                <th className={th}>Display</th><th className={th}>Store · Shelf</th><th className={th}>Resolution</th>
                <th className={th}>Units</th><th className={th}>Status</th><th className={th}>Layout</th><th className={th}><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {s.displays.map((d) => {
                const store = s.stores.find((x) => x.id === d.storeId);
                const shelf = s.shelves.find((x) => x.id === d.shelfId);
                const health = classifyHealth(d, now);
                return (
                  <tr key={d.id} className={d.revokedAt ? 'opacity-55' : 'hover:bg-charcoal-50/60'}>
                    <td className={td}>
                      <p className="font-medium text-charcoal-900">{d.name}</p>
                      <p className="font-mono text-[11px] text-charcoal-400">{d.deviceCode}{d.simulated ? ' · simulated' : ''}</p>
                    </td>
                    <td className={td}>{store?.name ?? '—'}<span className="block text-xs text-charcoal-400">{shelf?.name ?? 'Not mounted'}</span></td>
                    <td className={`${td} tabular text-xs`}>{d.widthPx} × {d.heightPx}<span className="block text-charcoal-400">{aspectLabel(d.widthPx, d.heightPx)}</span></td>
                    <td className={`${td} tabular`}>{d.units}</td>
                    <td className={td}><HealthBadge health={health} /></td>
                    <td className={`${td} text-xs`}>
                      {d.publishedPositions.length} products · v{d.configVersion}
                      {d.layoutPublishedAt && <span className="block text-charcoal-400">published {fmtRelative(d.layoutPublishedAt, now.getTime())}</span>}
                    </td>
                    <td className={`${td} whitespace-nowrap text-right`}>
                      <Button size="sm" variant="ghost" onClick={() => navigate(`displays?d=${d.id}`)}>Layout</Button>
                      <Button size="sm" variant="ghost" disabled={!s.canManageTeam || !!d.revokedAt} onClick={() => setReassign(d)}>Reassign</Button>
                      <Button size="sm" variant="ghost" disabled={!s.canManageTeam || !!d.revokedAt} onClick={() => setRevoke(d)}>Revoke</Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>

      {registerOpen && <RegisterDisplay s={s} onClose={() => setRegisterOpen(false)} />}
      {reassign && <ReassignDisplay s={s} display={reassign} onClose={() => setReassign(null)} />}
      <Confirm
        open={!!revoke}
        title="Revoke display?"
        tone="danger"
        confirmLabel="Revoke"
        onClose={() => setRevoke(null)}
        body={<p>{revoke?.name} will stop receiving configurations immediately. Its history is kept. Re-register to use the hardware again.</p>}
        onConfirm={async () => {
          if (!revoke) return;
          const r = await write(() => dispatch((st) => revokeDisplay(st, s.session, revoke.id, new Date())), () => remote.revokeDisplay(revoke.id));
          if (r.ok) toast('ok', `${revoke.name} revoked.`); else toast('danger', r.error);
          setRevoke(null);
        }}
      />
    </>
  );
}

function RegisterDisplay({ s, onClose }: { s: Scoped; onClose: () => void }) {
  const [preset, setPreset] = useState(0);
  // Supabase mode: the pairing code stays on screen until the administrator closes the dialog.
  const [pairing, setPairing] = useState<string | null>(null);
  const [v, setV] = useState({
    name: '', storeId: s.stores[0]?.id ?? '', shelfId: '', widthPx: String(RESOLUTION_PRESETS[0].w), heightPx: String(RESOLUTION_PRESETS[0].h), units: String(RESOLUTION_PRESETS[0].units),
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const storeShelves = s.shelves.filter((sh) => s.aisles.some((a) => a.id === sh.aisleId && a.storeId === v.storeId));

  const applyPreset = (i: number) => {
    setPreset(i);
    const p = RESOLUTION_PRESETS[i];
    if (p.w) setV({ ...v, widthPx: String(p.w), heightPx: String(p.h), units: String(p.units) });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await write(() => dispatch((st) => registerDisplay(st, s.session, {
      storeId: v.storeId, name: v.name, widthPx: Number(v.widthPx), heightPx: Number(v.heightPx), units: Number(v.units),
      shelfId: v.shelfId || null, simulated: true,
    }, new Date())), () => remote.registerDisplay({
      storeId: v.storeId, name: v.name, widthPx: Number(v.widthPx), heightPx: Number(v.heightPx), units: Number(v.units),
      shelfId: v.shelfId || null,
    }));
    if (r.ok && r.pairingCode) { setPairing(r.pairingCode); toast('ok', 'Display registered. Enter the pairing code on the display.'); }
    else if (r.ok) { toast('ok', 'Display registered. Open its layout to add products.'); onClose(); }
    else { setErrors(r.fieldErrors ?? {}); toast('danger', r.error); }
  };

  return (
    <Modal open title="Register display" onClose={onClose} width="max-w-2xl" footer={pairing
      ? <Button variant="primary" onClick={onClose}>Done</Button>
      : <><Button onClick={onClose}>Cancel</Button><Button type="submit" form="reg-display" variant="primary">Register</Button></>}>
      {pairing ? (
        <div className="flex flex-col gap-3">
          <Notice tone="ok">Display registered. On the display, enter this pairing code. It is single use and expires in 15 minutes.</Notice>
          <p className="select-all rounded-lg bg-charcoal-900 px-4 py-3 text-center font-mono text-2xl tracking-[0.3em] text-white">{pairing}</p>
          <p className="text-xs text-charcoal-500">If the code expires before it is used, register the display again. The old record stays in the audit log.</p>
        </div>
      ) : (
      <form id="reg-display" onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        <Field label="Display name" error={errors.name}><Input value={v.name} error={errors.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="Rabat · Dairy wall" /></Field>
        <Field label="Store" error={errors.storeId}><Select value={v.storeId} onChange={(e) => setV({ ...v, storeId: e.target.value, shelfId: '' })}>{s.stores.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
        <Field label="Resolution preset">
          <Select value={preset} onChange={(e) => applyPreset(Number(e.target.value))}>{RESOLUTION_PRESETS.map((p, i) => <option key={p.label} value={i}>{p.label}</option>)}</Select>
        </Field>
        <Field label="Shelf (optional)" error={errors.shelfId}>
          <Select value={v.shelfId} onChange={(e) => setV({ ...v, shelfId: e.target.value })}>
            <option value="">Not mounted yet</option>
            {storeShelves.map((sh) => <option key={sh.id} value={sh.id}>{sh.name}</option>)}
          </Select>
        </Field>
        <Field label="Width (px)" error={errors.widthPx}><Input inputMode="numeric" value={v.widthPx} error={errors.widthPx} onChange={(e) => setV({ ...v, widthPx: e.target.value })} className="tabular" /></Field>
        <Field label="Height (px)" error={errors.heightPx}><Input inputMode="numeric" value={v.heightPx} error={errors.heightPx} onChange={(e) => setV({ ...v, heightPx: e.target.value })} className="tabular" /></Field>
        <Field label="Layout units across" error={errors.units} hint="Product sections are measured in units."><Input inputMode="numeric" value={v.units} error={errors.units} onChange={(e) => setV({ ...v, units: e.target.value })} className="tabular" /></Field>
        <div className="sm:col-span-2"><Notice tone="neutral">Simulated enrolment (demo). A real display is paired with a one-time code and receives a scoped device credential. See docs/SECURITY.md.</Notice></div>
      </form>
      )}
    </Modal>
  );
}

function ReassignDisplay({ s, display, onClose }: { s: Scoped; display: Display; onClose: () => void }) {
  const [storeId, setStoreId] = useState(display.storeId);
  const [shelfId, setShelfId] = useState(display.shelfId ?? '');
  const shelves = s.shelves.filter((sh) => s.aisles.some((a) => a.id === sh.aisleId && a.storeId === storeId));
  return (
    <Modal open title={`Reassign ${display.name}`} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" onClick={async () => {
      const r = await write(() => dispatch((st) => reassignDisplay(st, s.session, display.id, storeId, shelfId || null, new Date())), async () => ({ ok: false as const, error: 'Moving a display to another store is not yet available in Supabase mode.' }));
      if (r.ok) { toast('ok', 'Display reassigned.'); onClose(); } else toast('danger', r.error);
    }}>Reassign</Button></>}>
      <div className="grid gap-4">
        <Field label="Store"><Select value={storeId} onChange={(e) => { setStoreId(e.target.value); setShelfId(''); }}>{s.stores.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
        <Field label="Shelf"><Select value={shelfId} onChange={(e) => setShelfId(e.target.value)}><option value="">Not mounted</option>{shelves.map((sh) => <option key={sh.id} value={sh.id}>{sh.name}</option>)}</Select></Field>
        <Notice tone="neutral">Reassigning changes which configuration the display receives on its next sync. Publish a layout to push the new content.</Notice>
      </div>
    </Modal>
  );
}

function sameLayout(a: Position[], b: Position[]): boolean {
  return a.length === b.length && a.every((p, i) => p.productId === b[i].productId && p.widthUnits === b[i].widthUnits);
}

function LayoutEditor({ display, s }: { display: Display; s: Scoped }) {
  const now = new Date(useTick());
  const [publishOpen, setPublishOpen] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [addId, setAddId] = useState('');
  const store = s.stores.find((x) => x.id === display.storeId);
  const shelf = s.shelves.find((x) => x.id === display.shelfId);
  const productsById = useMemo(() => new Map(s.products.map((p) => [p.id, p])), [s.products]);
  const draft = display.draftPositions;
  const used = draft.reduce((n, p) => n + p.widthUnits, 0);
  const issues = validateLayout(display, draft, s.products);
  const unsaved = !sameLayout(draft, display.publishedPositions);
  const available = s.products.filter((p) => !p.archived && !draft.some((d) => d.productId === p.id));
  const readOnly = !s.canWrite || !!display.revokedAt;
  const remaining = Math.max(0, display.units - used);

  const commit = async (positions: Position[]) => {
    const r = await write(() => dispatch((st) => ({ ok: true as const, state: setDraftPositions(st, display.id, positions) })), () => remote.saveLayout(display.id, positions.map((p) => ({ productId: p.productId, widthUnits: p.widthUnits }))));
    return r.ok;
  };

  const add = async () => {
    if (!addId) return;
    const r = await write(() => dispatch((st) => addDraftPosition(st, s.session, display.id, addId, 4, new Date())), () => remote.saveLayout(display.id, [...draft.map((p) => ({ productId: p.productId, widthUnits: p.widthUnits })), { productId: addId, widthUnits: 4 }]));
    if (r.ok) setAddId(''); else toast('danger', r.error);
  };

  const setWidth = (id: string, raw: string) => {
    const n = Number(raw);
    if (!Number.isInteger(n) || n < MIN_WIDTH_UNITS || n > MAX_WIDTH_UNITS) {
      toast('warn', `Width must be a whole number from ${MIN_WIDTH_UNITS} to ${MAX_WIDTH_UNITS}.`);
      return;
    }
    const others = draft.filter((p) => p.id !== id).reduce((x, p) => x + p.widthUnits, 0);
    if (others + n > display.units) {
      toast('danger', `Only ${display.units - others} units are free on this display.`);
      return;
    }
    commit(draft.map((p) => (p.id === id ? { ...p, widthUnits: clampWidth(n, display.units, others) } : p)));
  };

  const move = (index: number, dir: -1 | 1) => {
    const j = index + dir;
    if (j < 0 || j >= draft.length) return;
    const next = [...draft];
    [next[index], next[j]] = [next[j], next[index]];
    commit(next);
  };

  const changes = useMemo(() => {
    const before = new Map(display.publishedPositions.map((p) => [p.productId, p]));
    const after = new Map(draft.map((p) => [p.productId, p]));
    const added = draft.filter((p) => !before.has(p.productId)).map((p) => productsById.get(p.productId)?.name ?? p.productId);
    const removed = display.publishedPositions.filter((p) => !after.has(p.productId)).map((p) => productsById.get(p.productId)?.name ?? p.productId);
    const resized = draft.filter((p) => before.has(p.productId) && before.get(p.productId)!.widthUnits !== p.widthUnits).length;
    return { added, removed, resized };
  }, [display.publishedPositions, draft, productsById]);

  const publish = async () => {
    const r = await write(() => dispatch((st) => publishLayout(st, s.session, display.id, new Date())), () => remote.publishLayout(display.id));
    if (r.ok) toast('ok', `Layout published as configuration v${r.version}. The display will receive it now.`);
    else toast('danger', r.error);
    setPublishOpen(false);
  };

  return (
    <>
      <PageHeader
        title={display.name}
        description={`${store?.name ?? 'No store'} · ${shelf?.name ?? 'not mounted'} · ${display.widthPx} × ${display.heightPx} (${aspectLabel(display.widthPx, display.heightPx)}) · ${display.units} units`}
        actions={<>
          <Button onClick={() => navigate('displays')}>← All displays</Button>
          <Button variant="secondary" disabled={readOnly || !unsaved} onClick={() => setDiscardOpen(true)}>Discard draft</Button>
          <Button variant="primary" disabled={readOnly || !unsaved || issues.length > 0} onClick={() => setPublishOpen(true)}>Publish layout</Button>
        </>}
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <HealthBadge health={classifyHealth(display, now)} />
        {unsaved ? <Badge tone="warn" dot>Unpublished draft changes</Badge> : <Badge tone="ok" dot>Draft matches published</Badge>}
        <Badge>Config v{display.configVersion}</Badge>
        <span className="text-xs text-charcoal-400">Draft edits save automatically in this browser.</span>
      </div>
      {display.revokedAt && <div className="mb-4"><Notice tone="danger">This display is revoked. Layouts cannot be published to it.</Notice></div>}
      {!s.canWrite && <div className="mb-4"><Notice tone="warn">Your role can view but not edit layouts.</Notice></div>}
      {issues.length > 0 && <div className="mb-4 flex flex-col gap-2">{issues.map((i) => <Notice key={i.message + i.positionId} tone="danger">{i.message}</Notice>)}</div>}

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="flex flex-col gap-6 xl:col-span-2">
          <Card title="Strip preview" subtitle={`${used} of ${display.units} units used · ${remaining} free · black background, as on the display`}>
            <StripPreview display={display} positions={draft} productsById={productsById} />
          </Card>

          <Card title="Sections" subtitle="Left to right. Reorder, resize or remove. Width is in layout units." actions={<span className="text-xs tabular text-charcoal-400">{draft.length} / 24 products</span>}>
            {draft.length === 0 ? (
              <EmptyState title="No products on this display" description="Add products from the panel on the right." />
            ) : (
              <Table label="Layout sections">
                <thead><tr><th className={th}>#</th><th className={th}>Product</th><th className={th}>Price</th><th className={th}>Width (units)</th><th className={th}><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {draft.map((p, i) => {
                    const prod = productsById.get(p.productId);
                    return (
                      <tr key={p.id}>
                        <td className={`${td} tabular text-charcoal-400`}>{i + 1}</td>
                        <td className={td}>
                          <div className="flex items-center gap-2">
                            {prod?.imageDataUrl && <img alt="" src={prod.imageDataUrl} className="h-8 w-8 rounded object-cover" />}
                            <span className={prod?.archived ? 'text-[var(--color-danger)]' : 'text-charcoal-900'}>{prod?.name ?? 'Unknown product'}{prod?.archived ? ' (archived)' : ''}</span>
                          </div>
                        </td>
                        <td className={`${td} tabular`}>{prod ? formatMAD(prod.priceCents) : '—'}</td>
                        <td className={td}>
                          <Input aria-label={`Width for ${prod?.name ?? 'section'}`} type="number" min={MIN_WIDTH_UNITS} max={MAX_WIDTH_UNITS} disabled={readOnly} defaultValue={p.widthUnits} key={`${p.id}-${p.widthUnits}`} onBlur={(e) => { if (Number(e.target.value) !== p.widthUnits) setWidth(p.id, e.target.value); }} className="w-20 tabular" />
                        </td>
                        <td className={`${td} whitespace-nowrap text-right`}>
                          <Button size="sm" variant="ghost" aria-label="Move up" disabled={readOnly || i === 0} onClick={() => move(i, -1)}>↑</Button>
                          <Button size="sm" variant="ghost" aria-label="Move down" disabled={readOnly || i === draft.length - 1} onClick={() => move(i, 1)}>↓</Button>
                          <Button size="sm" variant="ghost" disabled={readOnly} onClick={() => commit(draft.filter((x) => x.id !== p.id))}>Remove</Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            )}
          </Card>
        </div>

        <Card title="Add product" subtitle="Only active products from your catalog">
          <div className="flex flex-col gap-3">
            <Select aria-label="Product to add" value={addId} onChange={(e) => setAddId(e.target.value)} disabled={readOnly}>
              <option value="">Choose a product…</option>
              {available.map((p) => <option key={p.id} value={p.id}>{p.name} · {formatMAD(p.priceCents)}</option>)}
            </Select>
            <Button variant="primary" disabled={readOnly || !addId || remaining === 0} onClick={add}>Add to layout (4 units)</Button>
            {remaining === 0 && <p className="text-xs text-charcoal-400">No free units. Shrink a section to make room.</p>}
            {available.length === 0 && <p className="text-xs text-charcoal-400">Every active product is already on this display.</p>}
            <p className="mt-2 text-xs leading-relaxed text-charcoal-400">Sections must fit the display width: the sum of widths can never exceed {display.units} units. Publishing is blocked until the layout is valid.</p>
          </div>
        </Card>
      </div>

      <Confirm
        open={publishOpen}
        title="Publish layout?"
        confirmLabel="Publish to display"
        onClose={() => setPublishOpen(false)}
        onConfirm={publish}
        body={
          <div className="flex flex-col gap-2">
            <p>The display will switch to this layout as configuration <strong>v{display.configVersion + 1}</strong> once it receives the update.</p>
            <ul className="list-disc pl-5 text-xs">
              <li>Added: {changes.added.length ? changes.added.join(', ') : 'none'}</li>
              <li>Removed: {changes.removed.length ? changes.removed.join(', ') : 'none'}</li>
              <li>Resized sections: {changes.resized}</li>
            </ul>
          </div>
        }
      />
      <Confirm
        open={discardOpen}
        title="Discard draft changes?"
        tone="danger"
        confirmLabel="Discard"
        onClose={() => setDiscardOpen(false)}
        body={<p>The draft will be reset to the last published layout. Published content on the display is not affected.</p>}
        onConfirm={() => {
          commit(display.publishedPositions);
          toast('ok', 'Draft reset to the published layout.');
          setDiscardOpen(false);
        }}
      />
    </>
  );
}

/** Admin-side approximation of the strip. The real renderer lives in apps/display. */
function StripPreview({ display, positions, productsById }: { display: Display; positions: Position[]; productsById: Map<string, { name: string; priceCents: number; imageDataUrl: string | null }> }) {
  return (
    <div>
      <div className="relative w-full overflow-hidden rounded-lg bg-black ring-1 ring-charcoal-900/20" style={{ aspectRatio: `${display.widthPx} / ${display.heightPx}`, containerType: 'inline-size' }} role="img" aria-label={`Preview of ${display.name}`}>
        <div className="flex h-full w-full">
          {positions.length === 0 && <div className="grid w-full place-items-center text-xs text-white/50">Empty strip</div>}
          {positions.map((p) => {
            const prod = productsById.get(p.productId);
            return (
              <div key={p.id} style={{ flexGrow: p.widthUnits, flexBasis: 0 }} className="flex min-w-0 flex-col items-center justify-center gap-[2%] px-[1%] text-center text-white">
                {prod?.imageDataUrl && <img alt="" src={prod.imageDataUrl} className="h-[38%] max-h-[70%] w-auto object-contain" />}
                <span className="min-w-0 truncate font-semibold leading-none tabular" style={{ fontSize: 'clamp(7px, 2.2cqw, 40px)' }}>{prod ? (prod.priceCents / 100).toFixed(2) : '—'}<span className="ml-[0.2em] text-[0.45em] font-normal text-white/80">DH</span></span>
                {display.showNames && <span className="max-w-full truncate text-[0.35em] text-white/70">{prod?.name}</span>}
              </div>
            );
          })}
        </div>
      </div>
      <p className="mt-2 text-xs text-charcoal-400">Preview is scaled to the display’s aspect ratio. Real rendering is done by the Display Client.</p>
    </div>
  );
}
