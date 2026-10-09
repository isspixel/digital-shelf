import { useMemo, useState } from 'react';
import { formatAmount, formatMAD, priceChangePercent, requestPriceChange, cancelPriceChange, publishPriceChange, isMajorPriceChange, type PriceChange, type Product } from '@digital-shelf/shared';
import { Badge, Button, Card, Confirm, EmptyState, Field, Input, Modal, Notice, PageHeader, Table, td, th, toast } from '../components/ui';
import { dispatch, write } from '../lib/store';
import { remote } from '../lib/remote';
import { useScoped } from '../lib/scoped';
import { fmtDateTime } from '../lib/format';

export function Pricing() {
  const s = useScoped();
  const [q, setQ] = useState('');
  const [target, setTarget] = useState<Product | null>(null);
  const [publishing, setPublishing] = useState<PriceChange | null>(null);
  const productsById = useMemo(() => new Map(s.products.map((p) => [p.id, p])), [s.products]);
  const drafts = s.priceChanges.filter((c) => c.status === 'draft');
  const history = s.priceChanges.filter((c) => c.status === 'published').sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));
  const rows = s.products.filter((p) => !p.archived).filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase()) || p.sku.toLowerCase().includes(q.toLowerCase()));

  return (
    <>
      <PageHeader title="Pricing" description="Standard prices are the source of truth. Drafts are reviewed, confirmed and published; each change is recorded with who made it and when." />

      {drafts.length > 0 && (
        <Card title={`Draft price changes · ${drafts.length}`} subtitle="Not visible to customers until published" className="mb-6">
          <Table label="Draft price changes">
            <thead><tr><th className={th}>Product</th><th className={th}>Current</th><th className={th}>Draft</th><th className={th}>Change</th><th className={th}>Requested by</th><th className={th}><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {drafts.map((c) => {
                const p = productsById.get(c.productId);
                const pct = priceChangePercent(c.oldCents, c.newCents);
                return (
                  <tr key={c.id}>
                    <td className={td}><p className="font-medium text-charcoal-900">{p?.name ?? 'Unknown'}</p><p className="font-mono text-[11px] text-charcoal-400">{p?.sku}</p></td>
                    <td className={`${td} tabular`}>{formatMAD(c.oldCents)}</td>
                    <td className={`${td} tabular font-semibold`}>{formatMAD(c.newCents)}</td>
                    <td className={td}>
                      <span className="tabular text-xs">{pct > 0 ? '+' : ''}{pct}%</span>
                      {isMajorPriceChange(c.oldCents, c.newCents) && <Badge tone="warn">Major</Badge>}
                    </td>
                    <td className={`${td} text-xs`}>{c.requestedBy}<span className="block text-charcoal-400">{fmtDateTime(c.requestedAt)}</span></td>
                    <td className={`${td} whitespace-nowrap text-right`}>
                      <Button size="sm" variant="ghost" disabled={!s.canPublish || p?.archived} onClick={() => setPublishing(c)}>Publish</Button>
                      <Button size="sm" variant="ghost" disabled={!s.canPublish} onClick={async () => {
                        const r = await write(() => dispatch((st) => cancelPriceChange(st, s.session, c.id, new Date())), () => remote.cancelPriceChange(c.id));
                        if (r.ok) toast('ok', 'Draft cancelled.'); else toast('danger', r.error);
                      }}>Cancel</Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </Card>
      )}

      <div className="grid gap-6 xl:grid-cols-5">
        <Card title="Standard prices" className="xl:col-span-3" actions={<Input aria-label="Search products" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} className="w-52" />}>
          {rows.length === 0 ? <EmptyState title="No active products" description="Add products in the Product Catalog first." /> : (
            <Table label="Standard prices">
              <thead><tr><th className={th}>Product</th><th className={`${th} text-right`}>Standard price</th><th className={th}><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {rows.map((p) => {
                  const pending = drafts.find((d) => d.productId === p.id);
                  return (
                    <tr key={p.id} className="hover:bg-charcoal-50/60">
                      <td className={td}><p className="font-medium text-charcoal-900">{p.name}</p><p className="font-mono text-[11px] text-charcoal-400">{p.sku}</p></td>
                      <td className={`${td} tabular text-right font-semibold`}>{formatMAD(p.priceCents)}{pending && <span className="block text-[11px] font-normal text-[var(--color-warn)]">draft {formatAmount(pending.newCents)} pending</span>}</td>
                      <td className={`${td} text-right`}><Button size="sm" variant="ghost" disabled={!s.canWrite} onClick={() => setTarget(p)}>Draft change</Button></td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </Card>

        <Card title="Price history" subtitle="Published changes, newest first" className="xl:col-span-2">
          {history.length === 0 ? <EmptyState title="No published price changes" description="Each publish appears here with the person and time." /> : (
            <ol className="flex flex-col gap-3">
              {history.slice(0, 15).map((h) => (
                <li key={h.id} className="rounded-lg border border-charcoal-200/70 p-3 text-sm">
                  <p className="font-medium text-charcoal-900">{productsById.get(h.productId)?.name ?? 'Unknown product'}</p>
                  <p className="tabular text-xs text-charcoal-600">{formatMAD(h.oldCents)} → <strong className="text-charcoal-900">{formatMAD(h.newCents)}</strong></p>
                  <p className="mt-1 text-xs text-charcoal-400">{h.requestedBy} · published {fmtDateTime(h.publishedAt)}</p>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      {target && <DraftModal product={target} onClose={() => setTarget(null)} />}
      <Confirm
        open={!!publishing}
        title={publishing && isMajorPriceChange(publishing.oldCents, publishing.newCents) ? 'Confirm major price change' : 'Publish price change?'}
        tone="primary"
        confirmLabel="Publish now"
        onClose={() => setPublishing(null)}
        body={publishing && (
          <div className="flex flex-col gap-3">
            <p>{productsById.get(publishing.productId)?.name} will change from <strong>{formatMAD(publishing.oldCents)}</strong> to <strong>{formatMAD(publishing.newCents)}</strong> ({priceChangePercent(publishing.oldCents, publishing.newCents) > 0 ? '+' : ''}{priceChangePercent(publishing.oldCents, publishing.newCents)}%).</p>
            <p>Every display showing this product receives the new price on its next sync. The change is recorded in the audit log.</p>
            {isMajorPriceChange(publishing.oldCents, publishing.newCents) && <Notice tone="warn">This is a major change (20% or more, or 100 DH or more). Please verify before publishing.</Notice>}
          </div>
        )}
        onConfirm={async () => {
          if (!publishing) return;
          const r = await write(() => dispatch((st) => publishPriceChange(st, s.session, publishing.id, new Date())), () => remote.publishPriceChange(publishing.id));
          if (r.ok) toast('ok', 'Price published. Displays are being updated.');
          else toast('danger', r.error);
          setPublishing(null);
        }}
      />
    </>
  );
}

function DraftModal({ product, onClose }: { product: Product; onClose: () => void }) {
  const s = useScoped();
  const [price, setPrice] = useState(formatAmount(product.priceCents));
  const [error, setError] = useState('');
  const save = async () => {
    const r = await write(() => dispatch((st) => requestPriceChange(st, s.session, product.id, price, new Date())), () => remote.requestPriceChange(product.id, price));
    if (r.ok) {
      toast('ok', 'Draft saved. Publish it from the drafts list when ready.');
      onClose();
    } else setError(r.error);
  };
  const parsed = Number(price.replace(',', '.'));
  const valid = Number.isFinite(parsed) && parsed > 0;
  const pct = valid ? priceChangePercent(product.priceCents, Math.round(parsed * 100)) : 0;
  return (
    <Modal open title={`Draft price · ${product.name}`} onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!valid} onClick={save}>Save draft</Button></>}>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-charcoal-600">Current standard price: <strong className="tabular text-charcoal-900">{formatMAD(product.priceCents)}</strong></p>
        <Field label="New standard price (DH)" error={error} hint={valid ? `${pct > 0 ? '+' : ''}${pct}% vs current` : 'Up to 2 decimals.'} id="np">
          <Input id="np" inputMode="decimal" autoFocus value={price} error={error} onChange={(e) => { setPrice(e.target.value); setError(''); }} className="tabular text-lg" onKeyDown={(e) => e.key === 'Enter' && valid && save()} />
        </Field>
        <Notice tone="neutral">A draft does not change what customers see. It must be published from the Pricing page.</Notice>
      </div>
    </Modal>
  );
}
