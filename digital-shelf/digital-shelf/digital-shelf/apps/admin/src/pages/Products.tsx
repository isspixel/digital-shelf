import { useMemo, useRef, useState } from 'react';
import {
  PRODUCT_CATEGORIES, formatAmount, formatMAD, exportProductsCsv, parseProductCsv,
  setProductArchived, importProducts, updateProduct, createProduct, type Product, type ProductInput,
} from '@digital-shelf/shared';
import { Badge, Button, Card, Confirm, EmptyState, Field, Input, Modal, Notice, PageHeader, Select, Table, td, th, toast } from '../components/ui';
import { dispatch, write } from '../lib/store';
import { remote } from '../lib/remote';
import { useScoped } from '../lib/scoped';
import { fileToThumbnail } from '../lib/image';
import { fmtDate } from '../lib/format';

const EMPTY: ProductInput = { sku: '', barcode: '', name: '', category: 'Pantry', price: '' };

export function Products() {
  const s = useScoped();
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState<'active' | 'archived' | 'all'>('active');
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Product | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return s.products
      .filter((p) => (status === 'all' ? true : status === 'archived' ? p.archived : !p.archived))
      .filter((p) => !category || p.category === category)
      .filter((p) => !needle || p.name.toLowerCase().includes(needle) || p.sku.toLowerCase().includes(needle) || p.barcode.includes(needle))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [s.products, q, category, status]);

  const exportCsv = () => {
    const blob = new Blob([exportProductsCsv(s.products)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${s.company?.slug ?? 'products'}-catalog.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast('ok', `Exported ${s.products.length} products.`);
  };

  return (
    <>
      <PageHeader
        title="Product Catalog"
        description={`Source-of-truth products for ${s.company?.name ?? 'your company'}. Prices are standard MAD prices; changes are made through Pricing.`}
        actions={
          <>
            <Button onClick={exportCsv} disabled={!s.products.length}>Export CSV</Button>
            <Button onClick={() => setImportOpen(true)} disabled={!s.canWrite}>Import CSV</Button>
            <Button variant="primary" onClick={() => setEditing('new')} disabled={!s.canWrite || !s.companyId}>Add product</Button>
          </>
        }
      />
      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Input aria-label="Search products" placeholder="Search name, SKU or barcode" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
          <Select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)} className="w-44">
            <option value="">All categories</option>
            {PRODUCT_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </Select>
          <Select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="w-36">
            <option value="active">Active</option>
            <option value="archived">Archived</option>
            <option value="all">All</option>
          </Select>
          <span className="ml-auto text-xs text-charcoal-400 tabular">{rows.length} shown · {s.products.length} total</span>
        </div>
        {s.products.length === 0 ? (
          <EmptyState title="Your catalog is empty" description="Add a product manually or import a CSV file to get started." action={<Button variant="primary" onClick={() => setEditing('new')} disabled={!s.canWrite}>Add first product</Button>} />
        ) : rows.length === 0 ? (
          <EmptyState title="No products match these filters" description="Try a different search term, category or status." />
        ) : (
          <Table label="Products">
            <thead>
              <tr>
                <th className={th}>Product</th><th className={th}>SKU</th><th className={th}>Barcode</th>
                <th className={th}>Category</th><th className={`${th} text-right`}>Standard price</th><th className={th}>Updated</th><th className={th}><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} className={p.archived ? 'opacity-60' : 'hover:bg-charcoal-50/60'}>
                  <td className={td}>
                    <div className="flex items-center gap-3">
                      {p.imageDataUrl ? <img src={p.imageDataUrl} alt="" loading="lazy" className="h-10 w-10 rounded-xl bg-white object-cover ring-1 ring-charcoal-200/80" /> : <div aria-label="No image" className="grid h-10 w-10 place-items-center rounded-xl bg-charcoal-100 text-[10px] font-medium text-charcoal-400 ring-1 ring-charcoal-200/60">—</div>}
                      <div>
                        <p className="font-medium text-charcoal-900">{p.name}</p>
                        {p.archived && <Badge tone="neutral">Archived</Badge>}
                      </div>
                    </div>
                  </td>
                  <td className={`${td} font-mono text-xs`}>{p.sku}</td>
                  <td className={`${td} font-mono text-xs`}>{p.barcode || '—'}</td>
                  <td className={td}>{p.category}</td>
                  <td className={`${td} tabular text-right font-medium`}>{formatMAD(p.priceCents)}</td>
                  <td className={`${td} text-xs text-charcoal-400`}>{fmtDate(p.updatedAt)}</td>
                  <td className={`${td} whitespace-nowrap text-right`}>
                    <Button size="sm" variant="ghost" onClick={() => setEditing(p)} disabled={!s.canWrite}>Edit</Button>
                    <Button size="sm" variant="ghost" onClick={() => setArchiveTarget(p)} disabled={!s.canWrite}>{p.archived ? 'Restore' : 'Archive'}</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      {editing && (
        <ProductForm
          key={editing === 'new' ? 'new' : editing.id}
          product={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
        />
      )}

      <Confirm
        open={!!archiveTarget}
        title={archiveTarget?.archived ? 'Restore product?' : 'Archive product?'}
        body={archiveTarget?.archived
          ? <p>{archiveTarget.name} becomes sellable again. It will not reappear on displays until you add it to a layout.</p>
          : <p>{archiveTarget?.name} will be removed from every <strong>draft</strong> layout and from displays at the next publish. Its history is kept.</p>}
        confirmLabel={archiveTarget?.archived ? 'Restore' : 'Archive'}
        tone={archiveTarget?.archived ? 'primary' : 'danger'}
        onClose={() => setArchiveTarget(null)}
        onConfirm={async () => {
          if (!archiveTarget) return;
          const r = await write(() => dispatch((st) => setProductArchived(st, s.session, archiveTarget.id, !archiveTarget.archived, new Date())), () => remote.setProductArchived(archiveTarget.id, !archiveTarget.archived));
          if (r.ok) toast('ok', `${archiveTarget.name} ${archiveTarget.archived ? 'restored' : 'archived'}.`);
          else toast('danger', r.error);
          setArchiveTarget(null);
        }}
      />

      {importOpen && <CsvImport existing={s.products} onClose={() => setImportOpen(false)} />}
    </>
  );
}

function ProductForm({ product, onClose }: { product: Product | null; onClose: () => void }) {
  const s = useScoped();
  const [v, setV] = useState<ProductInput>(
    product ? { sku: product.sku, barcode: product.barcode, name: product.name, category: product.category, price: formatAmount(product.priceCents) } : EMPTY,
  );
  const [image, setImage] = useState<string | null | undefined>(undefined);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const preview = image !== undefined ? image : product?.imageDataUrl ?? null;

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      setImage(await fileToThumbnail(file));
    } catch (e) {
      toast('danger', (e as Error).message);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const now = new Date();
      const r = product
        ? await write(() => dispatch((st) => updateProduct(st, s.session, product.id, v, preview, now)), () => remote.updateProduct(product.id, product.companyId, v, preview))
        : await write(() => dispatch((st) => createProduct(st, s.session, v, preview, now)), () => remote.createProduct(s.companyId!, v, preview));
      if (r.ok) {
        toast('ok', product ? `${v.name.trim()} saved.` : `${v.name.trim()} added to the catalog.`);
        onClose();
      } else {
        setErrors(r.fieldErrors ?? {});
        toast('danger', r.error);
      }
    } catch (err) {
      toast('danger', (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const set = (k: keyof ProductInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });

  return (
    <Modal open title={product ? 'Edit product' : 'Add product'} onClose={onClose} width="max-w-2xl" footer={
      <>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" form="product-form" variant="primary" disabled={busy}>{busy ? 'Saving…' : product ? 'Save changes' : 'Add product'}</Button>
      </>
    }>
      <form id="product-form" onSubmit={save} noValidate className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" error={errors.name} id="p-name"><Input id="p-name" value={v.name} error={errors.name} onChange={set('name')} /></Field>
        <Field label="Category" error={errors.category} id="p-cat">
          <Select id="p-cat" value={v.category} error={errors.category} onChange={set('category')}>
            {PRODUCT_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </Select>
        </Field>
        <Field label="SKU" error={errors.sku} hint="Unique within your company." id="p-sku"><Input id="p-sku" value={v.sku} error={errors.sku} onChange={set('sku')} className="font-mono uppercase" /></Field>
        <Field label="Barcode (EAN/GTIN)" error={errors.barcode} hint="Optional. Check digit is validated." id="p-bc"><Input id="p-bc" inputMode="numeric" value={v.barcode} error={errors.barcode} onChange={set('barcode')} className="font-mono" /></Field>
        <Field label={`Standard price (${'DH'})`} error={errors.price} hint={product ? 'Change the price from Pricing so it is reviewed and audited.' : 'Up to 2 decimals, e.g. 12.50'} id="p-price">
          <Input id="p-price" inputMode="decimal" value={v.price} error={errors.price} onChange={set('price')} disabled={!!product} className="tabular" />
        </Field>
        <Field label="Thumbnail" hint="PNG, JPEG or WebP. Resized to 192 px." id="p-img">
          <div className="flex items-center gap-3">
            {preview ? <img src={preview} alt="Product thumbnail preview" className="h-14 w-14 rounded-lg object-cover ring-1 ring-charcoal-200" /> : <div className="grid h-14 w-14 place-items-center rounded-lg bg-charcoal-100 text-[10px] text-charcoal-400">None</div>}
            <div className="flex flex-col gap-1">
              <input id="p-img" ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="text-xs text-charcoal-600 file:mr-2 file:rounded-md file:border-0 file:bg-charcoal-100 file:px-2.5 file:py-1.5 file:text-xs file:font-medium file:text-charcoal-800" onChange={(e) => onFile(e.target.files?.[0])} />
              {preview && <button type="button" className="w-fit text-xs text-charcoal-400 hover:text-charcoal-900" onClick={() => { setImage(null); if (fileRef.current) fileRef.current.value = ''; }}>Remove image</button>}
            </div>
          </div>
        </Field>
      </form>
      {!s.canWrite && <div className="mt-4"><Notice tone="warn">Your role cannot edit products.</Notice></div>}
    </Modal>
  );
}

function CsvImport({ existing, onClose }: { existing: Product[]; onClose: () => void }) {
  const s = useScoped();
  const [text, setText] = useState<string | null>(null);
  const [fileName, setFileName] = useState('');
  const result = useMemo(() => (text ? parseProductCsv(text, existing) : null), [text, existing]);

  const read = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 2 * 1024 * 1024) { toast('danger', 'CSV is larger than 2 MB. Split the file and import in parts.'); return; }
    setFileName(f.name);
    setText(await f.text());
  };

  const doImport = async () => {
    if (!result) return;
    const valid = result.rows.filter((r) => r.valid).map((r) => r.input);
    const r = await write(() => dispatch((st) => importProducts(st, s.session, valid, new Date())), async () => ({ ok: false as const, error: 'CSV import is not yet connected to Supabase. Add products one at a time, or use demo mode.' }));
    if (r.ok) {
      toast('ok', `Imported ${r.imported} products${r.skipped ? `, ${r.skipped} skipped` : ''}.`);
      onClose();
    } else toast('danger', r.error);
  };

  return (
    <Modal open title="Import products from CSV" onClose={onClose} width="max-w-3xl" footer={
      <>
        <Button onClick={onClose}>Close</Button>
        <Button variant="primary" disabled={!result || result.validCount === 0 || result.headerErrors.length > 0} onClick={doImport}>
          {result ? `Import ${result.validCount} valid row${result.validCount === 1 ? '' : 's'}` : 'Import'}
        </Button>
      </>
    }>
      <div className="flex flex-col gap-4">
        <p className="text-xs text-charcoal-400">Required columns: <code className="font-mono">sku, barcode, name, category, price_mad</code>. Invalid rows are shown and never imported.</p>
        <input type="file" accept=".csv,text/csv" aria-label="CSV file" onChange={(e) => read(e.target.files?.[0])} className="text-xs text-charcoal-600 file:mr-2 file:rounded-md file:border-0 file:bg-charcoal-100 file:px-2.5 file:py-1.5 file:text-xs file:font-medium" />
        {result && (
          <>
            {result.headerErrors.map((h) => <Notice key={h} tone="danger">{h}</Notice>)}
            {!result.headerErrors.length && (
              <>
                <p className="text-sm text-charcoal-600"><strong className="text-charcoal-900">{fileName}</strong>: {result.validCount} valid, {result.invalidCount} with errors.</p>
                <div className="max-h-80 overflow-auto rounded-lg ring-1 ring-charcoal-200">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-charcoal-50"><tr><th className={th}>Line</th><th className={th}>SKU</th><th className={th}>Name</th><th className={th}>Price</th><th className={th}>Status</th></tr></thead>
                    <tbody>
                      {result.rows.map((r) => (
                        <tr key={r.line}>
                          <td className={`${td} tabular`}>{r.line}</td>
                          <td className={`${td} font-mono`}>{r.input.sku}</td>
                          <td className={td}>{r.input.name}</td>
                          <td className={`${td} tabular`}>{r.input.price}</td>
                          <td className={td}>{r.valid ? <Badge tone="ok" dot>Ready</Badge> : <span className="text-[var(--color-danger)]">{r.errors.join(' ')}</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </>
        )}
        {!s.canWrite && <Notice tone="warn">Your role cannot import products.</Notice>}
      </div>
    </Modal>
  );
}
