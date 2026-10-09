/**
 * Minimal PostgREST RPC client for the Display Client. It uses fetch, so the display adds no
 * dependency. It sends ONLY the public anon key plus the device's own bearer token. Those token-scoped
 * functions are the only database entry points that anon may call (see supabase/migrations/0003).
 */
export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '';
export const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '';
export const SUPABASE_CONFIGURED = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export class DeviceError extends Error {
  constructor(message: string, readonly code: 'UNAUTHORIZED' | 'NETWORK' | 'SERVER') {
    super(message);
  }
}

export async function rpc<T>(fn: string, body: Record<string, unknown>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      cache: 'no-store',
    });
  } catch {
    throw new DeviceError('Network unavailable', 'NETWORK');
  }
  const text = await res.text();
  const json = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const message: string = json?.message ?? `HTTP ${res.status}`;
    if (message.startsWith('unauthorized')) throw new DeviceError(message, 'UNAUTHORIZED');
    throw new DeviceError(message, 'SERVER');
  }
  return json as T;
}

export function publicImageUrl(path: string | null): string | null {
  if (!path) return null;
  return `${SUPABASE_URL}/storage/v1/object/public/product-images/${path}`;
}
