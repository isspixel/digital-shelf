import { useState } from 'react';
import { cancelPromotion, createPromotion, discountPercent, formatMAD, parsePriceToCents, promotionPhase, publishPromotion, type Promotion } from '@digital-shelf/shared';
import { Badge, Button, Card, Confirm, EmptyState, Field, Input, PageHeader, Select, Table, td, th, toast, useTick } from '../components/ui';
import { dispatch, write } from '../lib/store';
import { remote } from '../lib/remote';
import { useScoped } from '../lib/scoped';
import { fmtDateTime, fromLocalInput, toLocalInput } from '../lib/format';

const PHASE: Record<string, { label: string; tone: 'ok' | 'warn' | 'neutral' | 'accent' | 'muted' | 'danger' }> = {
  draft: { label: 'Draft', tone: 'muted' },
  scheduled: { label: 'Scheduled', tone: 'accent' },
  active: { label: 'Active', tone: 'ok' },
  expired: { label: 'Ended', tone: 'neutral' },
  cancelled: { label: 'Cancelled', tone: 'danger' },
};

export function Promotions() {
  const s = useScoped();
  const now = new Date(useTick());
  const [productId, setProductId] = useState('');
  const [promoPrice, setPromoPrice] = useState('');
  const [startsAt, setStartsAt] = useState(toLocalInput(new Date(now.getTime()).toISOString()));
  const [endsAt, setEndsAt] = useState(toLocalInput(new Date(now.getTime() + 7 * 86400000).toISOString()));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [cancelTarget, setCancelTarget] = useState<Promotion | null>(null);
  const product = s.products.find((p) => p.id === productId);
  const promoCents = (() => { try { return parsePriceToCents(promoPrice); } catch { return 0; } })();
  const live = product && promoCents > 0 ? discountPercent(product.priceCents, promoCents) : 0;
  const productsById = new Map(s.products.map((p) => [p.id, p]));
  const sortedPromos = [...s.promotions].sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt));

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await write(() => dispatch((st) => createPromotion(st, s.session, { productId, promoPrice, startsAt: fromLocalInput(startsAt), endsAt: fromLocalInput(endsAt) }, new Date())), () => remote.createPromotion({ productId, promoPrice, startsAt: fromLocalInput(startsAt), endsAt: fromLocalInput(endsAt) }));
    if (r.ok) {
      toast('ok', 'Promotion saved as draft. Publish it to schedule it on displays.');
      setPromoPrice(''); setErrors({});
    } else {
      setErrors(r.fieldErrors ?? {});
      toast('danger', r.error);
    }
  };

  return (
    <>
      <PageHeader title="Promotions" description="Time-bounded promotional prices. Displays switch automatically at the start and end times, even offline, because the window is part of the published configuration." />
      <div className="grid gap-6 xl:grid-cols-5">
        <Card title="New promotion" subtitle="Saved as a draft, then published" className="h-fit xl:col-span-2">
          <form onSubmit={create} noValidate className="flex flex-col gap-4">
            <Field label="Product" error={errors.productId} id="pr-prod">
              <Select id="pr-prod" value={productId} onChange={(e) => setProductId(e.target.value)} disabled={!s.canWrite}>
                <option value="">Choose a product…</option>
                {s.products.filter((p) => !p.archived).map((p) => <option key={p.id} value={p.id}>{p.name} · {formatMAD(p.priceCents)}</option>)}
              </Select>
            </Field>
            <Field label="Promotional price (DH)" error={errors.promoPrice} hint={product ? `Standard ${formatMAD(product.priceCents)} · discount ${live}%` : 'Must be lower than the standard price.'} id="pr-price">
              <Input id="pr-price" inputMode="decimal" value={promoPrice} error={errors.promoPrice} disabled={!s.canWrite} onChange={(e) => setPromoPrice(e.target.value)} className="tabular" />
            </Field>
            <Field label="Starts" error={errors.startsAt} id="pr-start"><Input id="pr-start" type="datetime-local" value={startsAt} error={errors.startsAt} disabled={!s.canWrite} onChange={(e) => setStartsAt(e.target.value)} /></Field>
            <Field label="Ends" error={errors.endsAt} id="pr-end"><Input id="pr-end" type="datetime-local" value={endsAt} error={errors.endsAt} disabled={!s.canWrite} onChange={(e) => setEndsAt(e.target.value)} /></Field>
            <div><Button type="submit" variant="primary" disabled={!s.canWrite || !productId}>Save draft</Button></div>
          </form>
        </Card>

        <Card title="Promotions" subtitle="Drafts, scheduled, active and ended" className="xl:col-span-3">
          {sortedPromos.length === 0 ? <EmptyState title="No promotions yet" description="Create one with the form. Promotions cannot overlap for the same product." /> : (
            <Table label="Promotions">
              <thead><tr><th className={th}>Product</th><th className={th}>Price</th><th className={th}>Window</th><th className={th}>Status</th><th className={th}><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {sortedPromos.map((p) => {
                  const prod = productsById.get(p.productId);
                  const phase = PHASE[promotionPhase(p, now)];
                  return (
                    <tr key={p.id}>
                      <td className={td}><p className="font-medium text-charcoal-900">{prod?.name ?? 'Unknown'}</p><p className="text-xs text-charcoal-400">by {p.createdBy}</p></td>
                      <td className={`${td} tabular`}>
                        <span className="text-charcoal-400 line-through">{prod ? formatMAD(prod.priceCents) : ''}</span>{' '}
                        <strong className="text-charcoal-900">{formatMAD(p.promoCents)}</strong>
                        <span className="ml-1 text-xs text-charcoal-600">−{prod ? discountPercent(prod.priceCents, p.promoCents) : 0}%</span>
                      </td>
                      <td className={`${td} text-xs`}>{fmtDateTime(p.startsAt)}<br />→ {fmtDateTime(p.endsAt)}</td>
                      <td className={td}><Badge tone={phase.tone} dot>{phase.label}</Badge></td>
                      <td className={`${td} whitespace-nowrap text-right`}>
                        {p.status === 'draft' && <Button size="sm" variant="ghost" disabled={!s.canPublish} onClick={async () => {
                          const r = await write(() => dispatch((st) => publishPromotion(st, s.session, p.id, new Date())), () => remote.publishPromotion(p.id));
                          if (r.ok) toast('ok', 'Promotion published.'); else toast('danger', r.error);
                        }}>Publish</Button>}
                        {p.status !== 'cancelled' && promotionPhase(p, now) !== 'expired' && <Button size="sm" variant="ghost" disabled={!s.canPublish} onClick={() => setCancelTarget(p)}>Cancel</Button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </Card>
      </div>
      <Confirm
        open={!!cancelTarget}
        title="Cancel promotion?"
        tone="danger"
        confirmLabel="Cancel promotion"
        onClose={() => setCancelTarget(null)}
        body={<p>The standard price will apply again on displays at the next sync. The record is kept for the audit trail.</p>}
        onConfirm={async () => {
          if (!cancelTarget) return;
          const r = await write(() => dispatch((st) => cancelPromotion(st, s.session, cancelTarget.id, new Date())), () => remote.cancelPromotion(cancelTarget.id));
          if (r.ok) toast('ok', 'Promotion cancelled.'); else toast('danger', r.error);
          setCancelTarget(null);
        }}
      />
    </>
  );
}
