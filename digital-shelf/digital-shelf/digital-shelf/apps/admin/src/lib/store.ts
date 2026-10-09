import { useSyncExternalStore } from 'react';
import {
  createSeedState, recordAck, recordHeartbeat,
  DEMO_CHANNEL, DEMO_CONFIGS_KEY, DEMO_STATE_KEY,
  type DemoChannelMessage, type DemoState, type DomainResult, type PublishedConfig,
} from '@digital-shelf/shared';
import { DEMO_MODE } from './env';

/**
 * Demo persistence. The Control Center is the single writer of the demo database (localStorage).
 * Other Control Center tabs are kept in sync through the `storage` event; display tabs are informed
 * through BroadcastChannel. This is SAME-BROWSER ONLY. Separate devices need the Supabase backend.
 */
function emptyState(): DemoState {
  return { version: 1, companies: [], stores: [], aisles: [], shelves: [], displays: [], products: [],
    priceChanges: [], promotions: [], members: [], audit: [], configs: {} };
}

// In Supabase mode the state is a read-only snapshot loaded from the database (see remote.ts).
let state: DemoState = DEMO_MODE ? load() : emptyState();
const listeners = new Set<() => void>();
const channel = DEMO_MODE && typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(DEMO_CHANNEL) : null;

/** Supabase mode: replaces the snapshot after a server read. Never persisted to localStorage. */
export function replaceRemoteState(next: DemoState): void {
  state = next;
  emit();
}

export type WriteOutcome =
  | { ok: true; version?: number; pairingCode?: string; imported?: number; skipped?: number }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

// Loading indicator for Supabase reads and writes (used for the thin progress bar in the top bar).
let busyCount = 0;
const busyListeners = new Set<() => void>();
export function setBusy(delta: 1 | -1): void {
  busyCount = Math.max(0, busyCount + delta);
  busyListeners.forEach((l) => l());
}
export function useBusy(): boolean {
  return useSyncExternalStore(
    (cb) => { busyListeners.add(cb); return () => busyListeners.delete(cb); },
    () => busyCount > 0,
    () => false,
  );
}

/** Chooses the demo write path or the Supabase write path. Each page passes both. */
export async function write(demo: () => object, remoteCall: () => Promise<WriteOutcome>): Promise<WriteOutcome> {
  return DEMO_MODE ? (demo() as unknown as WriteOutcome) : remoteCall();
}

function load(): DemoState {
  try {
    const raw = localStorage.getItem(DEMO_STATE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoState;
      if (parsed.version === 1) return parsed;
    }
  } catch {
    /* fall through to seed */
  }
  const seed = createSeedState(new Date());
  localStorage.setItem(DEMO_STATE_KEY, JSON.stringify(seed));
  localStorage.setItem(DEMO_CONFIGS_KEY, JSON.stringify(seed.configs));
  return seed;
}

function emit(): void {
  listeners.forEach((l) => l());
}

function persist(prev: DemoState, next: DemoState): void {
  if (!DEMO_MODE) throw new Error('Demo persistence is disabled in Supabase mode.');
  try {
    localStorage.setItem(DEMO_STATE_KEY, JSON.stringify(next));
    localStorage.setItem(DEMO_CONFIGS_KEY, JSON.stringify(next.configs));
  } catch {
    // Quota exceeded (large image uploads). Nothing was committed, so memory and storage still agree.
    throw new Error('Browser storage is full. Remove large product images or reset demo data in Settings.');
  }
  state = next;
  // Notify displays about every configuration whose version changed.
  for (const [displayId, cfg] of Object.entries(next.configs) as [string, PublishedConfig][]) {
    if (prev.configs[displayId]?.version !== cfg.version) {
      post({ type: 'config-published', displayId, version: cfg.version });
    }
  }
  post({ type: 'state-changed' });
  emit();
}

function post(msg: DemoChannelMessage): void {
  channel?.postMessage(msg);
}

/** Applies a pure domain operation and persists the result. Returns the operation result unchanged. */
export function dispatch<R extends DomainResult<object>>(op: (s: DemoState) => R): R {
  if (!DEMO_MODE) throw new Error('dispatch() is demo-only; Supabase writes go through remote.ts.');
  const result = op(state);
  if (result.ok) persist(state, result.state);
  return result;
}

/** Writes an already-computed state (used for demo-only helpers). */
function commitRaw(next: DemoState): void {
  persist(state, next);
}
export { commitRaw };

export function getDemoState(): DemoState {
  return state;
}

export function resetDemo(): void {
  const seed = createSeedState(new Date());
  persist(state, seed);
}

export function useDemoState(): DemoState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
    () => state,
  );
}

// Another Control Center tab changed the database.
window.addEventListener('storage', (e) => {
  if (DEMO_MODE && e.key === DEMO_STATE_KEY && e.newValue) {
    try {
      state = JSON.parse(e.newValue) as DemoState;
      emit();
    } catch {
      /* ignore malformed writes */
    }
  }
});

// Acknowledgments and heartbeats come from display clients.
channel?.addEventListener('message', (e: MessageEvent<DemoChannelMessage>) => {
  const msg = e.data;
  if (msg.type === 'ack') {
    state = recordAck(state, { displayId: msg.displayId, version: msg.version, appliedAt: msg.appliedAt });
    try {
      localStorage.setItem(DEMO_STATE_KEY, JSON.stringify(state));
    } catch {
      /* keep in memory */
    }
    emit();
  } else if (msg.type === 'heartbeat') {
    state = recordHeartbeat(state, msg.displayId, new Date(msg.at));
    emit();
  }
});

/**
 * Demo only: simulated displays send heartbeats while powered on. Real displays are not simulated
 * and only appear online when their own browser sends a heartbeat.
 */
setInterval(() => {
  if (!DEMO_MODE) return;
  const now = new Date();
  const simulated = state.displays.filter((d) => d.simulated && d.simulatedOnline && !d.revokedAt);
  if (!simulated.length) return;
  let next = state;
  for (const d of simulated) next = recordHeartbeat(next, d.id, now);
  // Simulated displays acknowledge the version they were given, as a real client would.
  for (const d of simulated) {
    const cfg = state.configs[d.id];
    if (cfg && d.lastAckVersion !== cfg.version) {
      next = recordAck(next, { displayId: d.id, version: cfg.version, appliedAt: now.toISOString() });
    }
  }
  state = next;
  try {
    localStorage.setItem(DEMO_STATE_KEY, JSON.stringify(state));
  } catch {
    /* storage full: heartbeats remain in memory */
  }
  emit();
}, 15_000);

