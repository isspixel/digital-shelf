import { useState } from 'react';
import { DEMO_MODE, SUPABASE_CONFIGURED } from '../lib/env';
import { DISPLAY_APP_URL } from '../lib/links';
import { getDemoState, resetDemo } from '../lib/store';
import { Badge, Button, Card, Confirm, PageHeader, toast } from '../components/ui';
import { DEMO_STATE_KEY } from '@digital-shelf/shared';

export function Settings() {
  const [confirmReset, setConfirmReset] = useState(false);
  const usage = (() => {
    try { return Math.round(new Blob([localStorage.getItem(DEMO_STATE_KEY) ?? '']).size / 1024); } catch { return 0; }
  })();
  return (
    <>
      <PageHeader title="Settings" description="Environment, demo data and tools." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Environment">
          <dl className="grid grid-cols-2 gap-y-3 text-sm">
            <dt className="text-charcoal-400">Mode</dt><dd>{DEMO_MODE ? <Badge tone="warn" dot>Demo (this browser only)</Badge> : <Badge tone="ok" dot>Backend connected</Badge>}</dd>
            <dt className="text-charcoal-400">Supabase</dt><dd>{SUPABASE_CONFIGURED ? 'Configured' : 'Not configured'}</dd>
            <dt className="text-charcoal-400">Display client</dt><dd className="break-all font-mono text-xs">{DISPLAY_APP_URL}</dd>
            <dt className="text-charcoal-400">Demo storage</dt><dd className="tabular">{usage} KB used in localStorage</dd>
          </dl>
          <p className="mt-4 text-xs text-charcoal-400">Demo tenants are fictional. Nothing here is connected to any real retailer system.</p>
        </Card>
        <Card title="Demo data" subtitle="Reset or export the local demo database">
          <div className="flex flex-wrap gap-2">
            <Button variant="danger" onClick={() => setConfirmReset(true)}>Reset demo data</Button>
            <Button onClick={() => {
              const blob = new Blob([JSON.stringify(getDemoState(), null, 2)], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url; a.download = 'digital-shelf-demo-export.json'; a.click();
              URL.revokeObjectURL(url);
              toast('ok', 'Demo data exported.');
            }}>Export JSON</Button>
          </div>
          <p className="mt-4 text-xs text-charcoal-400">Resetting restores the sample stores, products, displays and prices. Your edits in this browser are lost.</p>
        </Card>
      </div>
      <Confirm
        open={confirmReset}
        title="Reset demo data?"
        tone="danger"
        confirmLabel="Reset"
        onClose={() => setConfirmReset(false)}
        body={<p>All demo edits in this browser will be replaced with the sample data.</p>}
        onConfirm={() => { resetDemo(); toast('ok', 'Demo data reset.'); setConfirmReset(false); }}
      />
    </>
  );
}
