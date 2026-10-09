import { useEffect, useState } from 'react';
import { Strip } from './Strip';
import { demoConfigSource, loadDeviceCredentials, saveDeviceCredentials, useDisplayConfig, useSupabaseSource, type DeviceCredentials } from './sync';
import { DeviceError, SUPABASE_CONFIGURED, rpc } from './supabase';

function getParams() {
  const p = new URLSearchParams(window.location.search);
  return { displayId: p.get('display') ?? '', sim: p.get('sim') };
}

/** Optional browser simulation: ?sim=5120x1440 letterboxes the strip at that resolution (black frame). */
function parseSim(sim: string | null): { w: number; h: number } | null {
  const m = sim?.match(/^(\d{3,5})x(\d{3,5})$/);
  return m ? { w: Number(m[1]), h: Number(m[2]) } : null;
}

/** Kiosk: press F to enter fullscreen (keyboard only; there are no on-screen controls). */
function useFullscreenKey() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'f' && !document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => undefined);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

function Screen({ displayId, sim, status, config, onRendered }: {
  displayId: string; sim: string | null; status: string;
  config: import('@digital-shelf/shared').PublishedConfig | null; onRendered: (v: number) => void;
}) {
  const simSize = parseSim(sim);
  const frame = simSize
    ? { width: `min(100vw, calc(100vh * ${simSize.w} / ${simSize.h}))`, aspectRatio: `${simSize.w} / ${simSize.h}` }
    : { width: '100vw', height: '100vh' };
  return (
    <div className="grid h-full w-full place-items-center bg-black">
      <div className="relative bg-black" style={frame} data-status={status} data-display={displayId}>
        {config ? (
          <Strip config={config} onRendered={onRendered} />
        ) : (
          // Black while loading. No text or spinners, so nothing distracts on a shelf.
          <div className="h-full w-full bg-black" aria-busy={status === 'loading'} />
        )}
      </div>
    </div>
  );
}

function DemoDisplay() {
  const { displayId, sim } = getParams();
  const { config, status, onRendered } = useDisplayConfig(displayId, demoConfigSource);
  useFullscreenKey();
  if (!displayId) {
    return <div className="grid h-full w-full place-items-center bg-black text-sm text-white">Missing display identifier</div>;
  }
  return <Screen displayId={displayId} sim={sim} status={status} config={config} onRendered={onRendered} />;
}

function LiveDisplay({ creds, onLost }: { creds: DeviceCredentials; onLost: () => void }) {
  const { sim } = getParams();
  const source = useSupabaseSource(creds, onLost);
  const { config, status, onRendered } = useDisplayConfig(creds.displayId, source);
  useFullscreenKey();
  return <Screen displayId={creds.displayId} sim={sim} status={status} config={config} onRendered={onRendered} />;
}

/**
 * Setup-only screen, shown until the display is paired. It is the only text on the device, and it
 * disappears once a configuration is applied. An administrator generates the code in Display Management.
 */
function PairingScreen({ onPaired }: { onPaired: (c: DeviceCredentials) => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await rpc<{ token: string; display_id: string }>('pair_device', {
        p_code: code.trim().toUpperCase(), p_label: 'display-browser',
      });
      const creds = { token: res.token, displayId: res.display_id };
      saveDeviceCredentials(creds);
      onPaired(creds);
    } catch (err) {
      setError(err instanceof DeviceError && err.code === 'UNAUTHORIZED'
        ? 'That code is invalid, already used, or expired. Ask an administrator for a new one.'
        : 'Could not reach the server. Check the network and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid h-full w-full place-items-center bg-black p-6 text-white">
      <form onSubmit={submit} className="flex w-full max-w-sm flex-col gap-3">
        <label htmlFor="pair" className="text-sm">Pairing code</label>
        <input
          id="pair"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          maxLength={16}
          className="rounded bg-black px-3 py-2 font-mono text-lg tracking-widest text-white ring-1 ring-white"
        />
        <button type="submit" disabled={busy || code.trim().length < 6}
          className="rounded bg-white px-3 py-2 text-sm font-medium text-black disabled:opacity-40">
          {busy ? 'Pairing…' : 'Pair display'}
        </button>
        {error && <p role="alert" className="text-sm text-white">{error}</p>}
      </form>
    </div>
  );
}

function SupabaseDisplay() {
  const [creds, setCreds] = useState<DeviceCredentials | null>(() => loadDeviceCredentials());
  if (!creds) return <PairingScreen onPaired={setCreds} />;
  return <LiveDisplay creds={creds} onLost={() => { saveDeviceCredentials(null); setCreds(null); }} />;
}

export function App() {
  return SUPABASE_CONFIGURED ? <SupabaseDisplay /> : <DemoDisplay />;
}
