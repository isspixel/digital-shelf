import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  backoffDelay, DEMO_CHANNEL, DEMO_CONFIGS_KEY, shouldApplyConfig,
  type DemoChannelMessage, type PublishedConfig,
} from '@digital-shelf/shared';
import { DeviceError, publicImageUrl, rpc } from './supabase';

/**
 * Configuration sources. The display only READS configuration and reports acknowledgments and
 * heartbeats. It has no write path to prices, products or layouts.
 *
 * - demoConfigSource: same-browser sync via localStorage + BroadcastChannel (demo only).
 * - supabaseConfigSource: polls the device_get_config RPC with the device's own token.
 */
export interface ConfigSource {
  read(displayId: string): Promise<PublishedConfig | null>;
  subscribe(onChange: () => void): () => void;
  ack(displayId: string, version: number): void;
  heartbeat(displayId: string): void;
  /** How often the display re-reads its configuration, in ms. */
  pollMs?: number;
  /** Called when the server rejects the device token (the display was revoked). */
  onAuthLost?: () => void;
}

const CACHE_PREFIX = 'digital-shelf:display-cache:v1:';

export const demoConfigSource: ConfigSource = {
  async read(displayId) {
    const raw = localStorage.getItem(DEMO_CONFIGS_KEY);
    if (!raw) throw new Error('No configuration store');
    const map = JSON.parse(raw) as Record<string, PublishedConfig>;
    return map[displayId] ?? null;
  },
  subscribe(onChange) {
    const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(DEMO_CHANNEL) : null;
    const onMsg = (e: MessageEvent<DemoChannelMessage>) => {
      if (e.data.type === 'config-published' || e.data.type === 'state-changed') onChange();
    };
    const onStorage = (e: StorageEvent) => e.key === DEMO_CONFIGS_KEY && onChange();
    channel?.addEventListener('message', onMsg);
    window.addEventListener('storage', onStorage);
    return () => {
      channel?.removeEventListener('message', onMsg);
      channel?.close();
      window.removeEventListener('storage', onStorage);
    };
  },
  ack(displayId, version) {
    const ch = new BroadcastChannel(DEMO_CHANNEL);
    ch.postMessage({ type: 'ack', displayId, version, appliedAt: new Date().toISOString() } satisfies DemoChannelMessage);
    ch.close();
  },
  heartbeat(displayId) {
    const ch = new BroadcastChannel(DEMO_CHANNEL);
    ch.postMessage({ type: 'heartbeat', displayId, at: new Date().toISOString() } satisfies DemoChannelMessage);
    ch.close();
  },
};

export interface DeviceCredentials {
  token: string;
  displayId: string;
}

export const DEVICE_KEY = 'digital-shelf:device:v1';

export function loadDeviceCredentials(): DeviceCredentials | null {
  try {
    const raw = localStorage.getItem(DEVICE_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw) as DeviceCredentials;
    return c.token && c.displayId ? c : null;
  } catch {
    return null;
  }
}

export function saveDeviceCredentials(c: DeviceCredentials | null): void {
  if (c) localStorage.setItem(DEVICE_KEY, JSON.stringify(c));
  else localStorage.removeItem(DEVICE_KEY);
}

interface ServerConfigResponse {
  displayId: string;
  version: number;
  config: null | {
    displayId: string; version: number; generatedAt: string; units: number; showNames: boolean;
    contentHash: string;
    items: { productId: string; name: string; sku: string; imagePath: string | null; standardCents: number;
      promo: { cents: number; startsAt: string; endsAt: string } | null; widthUnits: number }[];
  };
}

/** Reads through the device token only. Unchanged content keeps the same version on the server. */
export function supabaseConfigSource(creds: DeviceCredentials, onAuthLost?: () => void): ConfigSource {
  return {
    pollMs: 10_000,
    async read(displayId) {
      try {
        const res = await rpc<ServerConfigResponse>('device_get_config', { p_token: creds.token });
        if (!res.config) return null;
        const c = res.config;
        return {
          displayId,
          version: c.version,
          generatedAt: c.generatedAt,
          units: c.units,
          showNames: c.showNames,
          contentHash: c.contentHash,
          items: c.items.map((i) => ({
            productId: i.productId,
            name: i.name,
            sku: i.sku,
            imageUrl: publicImageUrl(i.imagePath),
            standardCents: i.standardCents,
            promo: i.promo,
            widthUnits: i.widthUnits,
          })),
        };
      } catch (err) {
        if (err instanceof DeviceError && err.code === 'UNAUTHORIZED') onAuthLost?.();
        throw err;
      }
    },
    subscribe: () => () => undefined, // polling replaces Realtime: devices hold no Realtime subscription
    ack(_displayId, version) {
      rpc('device_ack', { p_token: creds.token, p_version: version }).catch(() => undefined);
    },
    heartbeat() {
      rpc('device_heartbeat', { p_token: creds.token }).catch(() => undefined);
    },
    onAuthLost,
  };
}

function readCache(displayId: string): PublishedConfig | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + displayId);
    return raw ? (JSON.parse(raw) as PublishedConfig) : null;
  } catch {
    return null;
  }
}

function writeCache(cfg: PublishedConfig): void {
  try {
    localStorage.setItem(CACHE_PREFIX + cfg.displayId, JSON.stringify(cfg));
  } catch {
    /* quota: keep running with memory copy */
  }
}

export type DisplayStatus = 'loading' | 'live' | 'cached' | 'waiting';

export interface DisplayConfigState {
  config: PublishedConfig | null;
  status: DisplayStatus;
  /** Version that is actually rendered on screen. Only this is acknowledged. */
  renderedVersion: number | null;
  onRendered: (version: number) => void;
}

/**
 * Loads the display's configuration, applies only newer valid versions, falls back to the last
 * cached configuration when the source is unavailable, and retries with exponential backoff.
 */
export function useDisplayConfig(displayId: string, source: ConfigSource = demoConfigSource): DisplayConfigState {
  const [config, setConfig] = useState<PublishedConfig | null>(() => readCache(displayId));
  const [status, setStatus] = useState<DisplayStatus>(() => (readCache(displayId) ? 'cached' : 'loading'));
  const [renderedVersion, setRenderedVersion] = useState<number | null>(null);
  const appliedRef = useRef<number | null>(null);
  const failures = useRef(0);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    const interval = source.pollMs ?? 5000;

    const check = async () => {
      if (stopped) return;
      let delay = interval;
      try {
        const incoming = await source.read(displayId);
        if (stopped) return;
        failures.current = 0;
        if (!incoming) {
          setStatus((s) => (s === 'live' ? 'live' : readCache(displayId) ? 'cached' : 'waiting'));
        } else {
          const decision = shouldApplyConfig(appliedRef.current, incoming, displayId);
          if (decision.apply) {
            appliedRef.current = incoming.version;
            writeCache(incoming);
            setConfig(incoming);
          }
          setStatus('live');
        }
      } catch {
        if (stopped) return;
        failures.current += 1;
        setStatus(readCache(displayId) ? 'cached' : 'waiting');
        delay = backoffDelay(failures.current);
      }
      timer = setTimeout(check, delay); // periodic version check, catches missed notifications
    };

    void check();
    const unsubscribe = source.subscribe(() => {
      clearTimeout(timer);
      void check();
    });
    return () => {
      stopped = true;
      clearTimeout(timer);
      unsubscribe();
    };
  }, [displayId, source]);

  // Heartbeat, independent of configuration state.
  useEffect(() => {
    source.heartbeat(displayId);
    const id = setInterval(() => source.heartbeat(displayId), 15_000);
    return () => clearInterval(id);
  }, [displayId, source]);

  // Acknowledge only what has been committed to the screen.
  const onRendered = useCallback(
    (version: number) => {
      setRenderedVersion(version);
      source.ack(displayId, version);
    },
    [displayId, source],
  );

  // Re-acknowledge periodically so a control center that opens later still learns the version.
  useEffect(() => {
    if (renderedVersion === null) return;
    const id = setInterval(() => source.ack(displayId, renderedVersion), 30_000);
    return () => clearInterval(id);
  }, [displayId, renderedVersion, source]);

  return { config, status, renderedVersion, onRendered };
}

/** The source is created once per credential set; callbacks are read through a ref. */
export function useSupabaseSource(creds: DeviceCredentials, onAuthLost: () => void): ConfigSource {
  const lost = useRef(onAuthLost);
  lost.current = onAuthLost;
  return useMemo(() => supabaseConfigSource(creds, () => lost.current()), [creds]);
}
