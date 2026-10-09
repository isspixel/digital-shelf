import { useState } from 'react';
import { createCompany, createStore } from '@digital-shelf/shared';
import { Button, Card, EmptyState, Field, Input, PageHeader, Table, Badge, td, th, toast } from '../components/ui';
import { dispatch, write } from '../lib/store';
import { remote } from '../lib/remote';
import { useScoped } from '../lib/scoped';
import { navigate } from '../lib/router';
import { setSession } from '../lib/session';

export function Companies() {
  const s = useScoped();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState({ name: '', city: '' });
  const [company, setCompany] = useState({ name: '', slug: '' });
  const isSuper = s.session?.role === 'super_admin';

  const addStore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!s.companyId) return;
    const r = await write(() => dispatch((st) => createStore(st, s.session, s.companyId!, form.name, form.city, new Date())), () => remote.createStore(s.companyId!, form.name, form.city));
    if (r.ok) { toast('ok', `Store "${form.name.trim()}" created.`); setForm({ name: '', city: '' }); setErrors({}); }
    else { setErrors(r.fieldErrors ?? {}); toast('danger', r.error); }
  };

  const addCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await write(() => dispatch((st) => createCompany(st, s.session, company.name, company.slug, new Date())), () => remote.createCompany(company.name, company.slug));
    if (r.ok) {
      toast('ok', `Company "${company.name.trim()}" created.`);
      setCompany({ name: '', slug: '' });
      setErrors({});
    } else {
      setErrors(r.fieldErrors ?? {});
      toast('danger', r.error);
    }
  };

  return (
    <>
      <PageHeader title="Companies & Stores" description="Each retailer is an isolated tenant. Retailer users only see their own stores, displays and products." />

      {isSuper && (
        <div className="mb-6 grid gap-6 lg:grid-cols-5">
          <Card title="Companies" subtitle="Platform operators can manage all tenants" className="lg:col-span-3">
            <Table label="Companies">
              <thead><tr><th className={th}>Name</th><th className={th}>Slug</th><th className={th}>Stores</th><th className={th}>Currency</th><th className={th}></th></tr></thead>
              <tbody>
                {s.companies.map((c) => (
                  <tr key={c.id}>
                    <td className={`${td} font-medium text-charcoal-900`}>{c.name}</td>
                    <td className={`${td} font-mono text-xs`}>{c.slug}</td>
                    <td className={`${td} tabular`}>{s.state.stores.filter((x) => x.companyId === c.id).length}</td>
                    <td className={td}><Badge>{c.currency}</Badge></td>
                    <td className={td}>
                      <Button size="sm" variant="ghost" onClick={() => { setSession({ ...s.session!, companyId: c.id }); }}>
                        {c.id === s.companyId ? 'Active' : 'Switch to'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
          <Card title="New company" subtitle="Creates an isolated tenant" className="lg:col-span-2">
            <form onSubmit={addCompany} className="flex flex-col gap-4" noValidate>
              <Field label="Company name" error={errors.name}><Input value={company.name} error={errors.name} onChange={(e) => setCompany({ ...company, name: e.target.value })} placeholder="e.g. Example Grocery (demo)" /></Field>
              <Field label="Slug" error={errors.slug} hint="Lowercase letters, digits, hyphens."><Input value={company.slug} error={errors.slug} onChange={(e) => setCompany({ ...company, slug: e.target.value })} placeholder="example-grocery" /></Field>
              <div><Button type="submit" variant="primary">Create company</Button></div>
            </form>
          </Card>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <Card title="Stores" subtitle={s.company ? `Stores of ${s.company.name}` : undefined} className="lg:col-span-3">
          {s.stores.length === 0 ? (
            <EmptyState title="No stores yet" description="Create your first store to start placing displays." />
          ) : (
            <Table label="Stores">
              <thead><tr><th className={th}>Store</th><th className={th}>City</th><th className={th}>Aisles</th><th className={th}>Displays</th><th className={th}></th></tr></thead>
              <tbody>
                {s.stores.map((st) => (
                  <tr key={st.id}>
                    <td className={`${td} font-medium text-charcoal-900`}>{st.name}</td>
                    <td className={td}>{st.city}</td>
                    <td className={`${td} tabular`}>{s.aisles.filter((a) => a.storeId === st.id).length}</td>
                    <td className={`${td} tabular`}>{s.displays.filter((d) => d.storeId === st.id && !d.revokedAt).length}</td>
                    <td className={td}><Button size="sm" variant="ghost" onClick={() => navigate('shelves')}>Shelves →</Button></td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
        <Card title="Add store" subtitle="Requires owner or manager role" className="lg:col-span-2">
          {!s.canWrite && <p className="mb-3 text-xs text-charcoal-400">Your role is read-only for this company.</p>}
          <form onSubmit={addStore} className="flex flex-col gap-4" noValidate>
            <Field label="Store name" error={errors.name}><Input disabled={!s.canWrite} value={form.name} error={errors.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Atlas Casablanca Maarif" /></Field>
            <Field label="City"><Input disabled={!s.canWrite} value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="Casablanca" /></Field>
            <div><Button type="submit" variant="primary" disabled={!s.canWrite || !s.companyId}>Create store</Button></div>
          </form>
        </Card>
      </div>
    </>
  );
}
