import { useSyncExternalStore } from 'react';
import type { Session } from '@digital-shelf/shared';
import { DEMO_USERS } from '@digital-shelf/shared';
import { DEMO_MODE } from './env';

const KEY = 'digital-shelf:demo:session:v1';
const listeners = new Set<() => void>();

function read(): Session | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

// Demo sessions are kept in localStorage. Supabase sessions live in memory; Supabase Auth persists them.
let current: Session | null = DEMO_MODE ? read() : null;

export function getSession(): Session | null {
  return current;
}

export function setSession(s: Session | null): void {
  current = s;
  if (DEMO_MODE) {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
  }
  listeners.forEach((l) => l());
}

/** Demo sign-in. Production replaces this with Supabase Auth (email/password or magic link). */
export function demoSignIn(key: keyof typeof DEMO_USERS): void {
  const u = DEMO_USERS[key];
  setSession({ userId: u.id, role: u.role, companyId: u.companyId });
}

export function useSession(): Session | null {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
    () => current,
  );
}
