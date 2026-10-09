import type { DisplayAck, PublishedConfig } from './types';

export type DisplayHealth = 'online' | 'recently_seen' | 'offline' | 'never_seen' | 'revoked';

export const ONLINE_WINDOW_MS = 60_000;
export const RECENT_WINDOW_MS = 10 * 60_000;

/** Classifies a display from its last heartbeat. Revocation always wins. */
export function classifyHealth(
  d: { lastHeartbeatAt: string | null; revokedAt: string | null },
  now: Date,
): DisplayHealth {
  if (d.revokedAt) return 'revoked';
  if (!d.lastHeartbeatAt) return 'never_seen';
  const age = now.getTime() - Date.parse(d.lastHeartbeatAt);
  if (age <= ONLINE_WINDOW_MS) return 'online';
  if (age <= RECENT_WINDOW_MS) return 'recently_seen';
  return 'offline';
}

/**
 * A display applies a configuration only if it is strictly newer than what it already shows,
 * and only if it is structurally valid for that display.
 */
export function shouldApplyConfig(
  currentVersion: number | null,
  incoming: PublishedConfig,
  displayId: string,
): { apply: boolean; reason: string } {
  if (incoming.displayId !== displayId) return { apply: false, reason: 'Configuration belongs to another display.' };
  if (!Number.isInteger(incoming.version) || incoming.version < 1) return { apply: false, reason: 'Invalid version.' };
  if (currentVersion !== null && incoming.version < currentVersion) {
    return { apply: false, reason: `Stale version ${incoming.version} < ${currentVersion}.` };
  }
  if (currentVersion !== null && incoming.version === currentVersion) {
    return { apply: false, reason: 'Already applied.' };
  }
  return { apply: true, reason: 'Newer version.' };
}

/** Acknowledgments are only counted as synced when they match the currently published version. */
export function isSynced(ack: DisplayAck | null, publishedVersion: number): boolean {
  return !!ack && ack.version >= publishedVersion;
}

/** Exponential backoff with a cap, used by the display to reconnect. */
export function backoffDelay(attempt: number, baseMs = 1000, capMs = 60_000): number {
  return Math.min(capMs, baseMs * 2 ** Math.max(0, attempt));
}
