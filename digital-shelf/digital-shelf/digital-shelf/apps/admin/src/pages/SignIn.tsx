import { useState } from 'react';
import { demoSignIn } from '../lib/session';
import { DEMO_MODE, SUPABASE_CONFIGURED } from '../lib/env';
import { signInWithPassword, loadSnapshot } from '../lib/remote';
import { Badge, Button, Card, Field, Input, Notice } from '../components/ui';

const PERSONAS: { key: 'platform' | 'atlasOwner' | 'atlasManager' | 'rifOwner'; title: string; detail: string }[] = [
  { key: 'platform', title: 'Platform operator', detail: 'Super admin · can switch between all demo companies' },
  { key: 'atlasOwner', title: 'Atlas Market · Owner', detail: 'Full control of Atlas stores, pricing, team' },
  { key: 'atlasManager', title: 'Atlas Market · Manager', detail: 'Products, pricing, layouts; no team administration' },
  { key: 'rifOwner', title: 'Rif Superettes · Owner', detail: 'Isolated tenant: cannot see Atlas data' },
];

function SupabaseSignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const err = await signInWithPassword(email, password);
    if (err) setError(err);
    else await loadSnapshot().catch((x: Error) => setError(x.message));
    setBusy(false);
  };

  return (
    <Card>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field label="Email" id="si-email">
          <Input id="si-email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password" id="si-password">
          <Input id="si-password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && <Notice tone="danger">{error}</Notice>}
        <Button type="submit" variant="primary" disabled={busy || !email || !password}>{busy ? 'Signing in…' : 'Sign in'}</Button>
        <p className="text-xs leading-relaxed text-charcoal-400">
          Accounts are created in the Supabase dashboard (Authentication → Users) and then linked to a company by SQL. See docs/SETUP.md.
        </p>
      </form>
    </Card>
  );
}

export function SignIn() {
  return (
    <div className="grid min-h-full place-items-center bg-charcoal-900 p-4">
      <div className="w-full max-w-xl">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 grid h-11 w-11 place-items-center rounded-xl bg-white/10 text-base font-semibold text-white">DS</div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">Digital Shelf Control Center</h1>
          <p className="mt-2 text-sm text-charcoal-300">
            {DEMO_MODE ? 'Choose a demo account to continue.' : 'Sign in with your company account.'}
          </p>
          <div className="mt-3 flex justify-center gap-2">
            {DEMO_MODE && <Badge tone="warn" dot>Demo mode · local browser storage</Badge>}
            {!SUPABASE_CONFIGURED && <Badge tone="muted">Supabase not configured</Badge>}
            {SUPABASE_CONFIGURED && <Badge tone="ok" dot>Supabase connected</Badge>}
          </div>
        </div>
        {DEMO_MODE ? (
          <Card>
            <ul className="flex flex-col gap-2">
              {PERSONAS.map((p) => (
                <li key={p.key}>
                  <Button onClick={() => demoSignIn(p.key)} className="h-auto w-full justify-between px-4 py-3 text-left">
                    <span>
                      <span className="block text-sm font-medium text-charcoal-900">{p.title}</span>
                      <span className="block text-xs font-normal text-charcoal-400">{p.detail}</span>
                    </span>
                    <span aria-hidden className="text-charcoal-400">→</span>
                  </Button>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs leading-relaxed text-charcoal-400">
              Demo accounts are not real credentials. In production, sign-in uses Supabase Auth and access is enforced by Row Level Security on the server.
            </p>
          </Card>
        ) : (
          <SupabaseSignIn />
        )}
      </div>
    </div>
  );
}
