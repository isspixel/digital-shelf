import type { Role } from './types';

export interface Session {
  userId: string;
  role: Role;
  /** Active company. Retailer users are always bound to one; super admins may switch between companies. */
  companyId: string | null;
}

/** Tenant-scope helper: retailer sessions can only read rows of their own company. */
export function canAccessCompany(session: Session | null, companyId: string | null): boolean {
  if (!session) return false;
  if (session.role === 'super_admin') return true;
  return session.companyId !== null && session.companyId === companyId;
}

export function canWrite(session: Session | null, companyId: string | null): boolean {
  if (!session || !canAccessCompany(session, companyId)) return false;
  return session.role === 'super_admin' || session.role === 'retailer_owner' || session.role === 'retailer_manager';
}

export function canManageTeam(session: Session | null, companyId: string | null): boolean {
  if (!session || !canAccessCompany(session, companyId)) return false;
  return session.role === 'super_admin' || session.role === 'retailer_owner';
}

export function canPublish(session: Session | null, companyId: string | null): boolean {
  return canWrite(session, companyId);
}

/** Keeps only rows that the session may read. Used by every list query in the Control Center. */
export function scopeRows<T extends { companyId: string | null }>(session: Session | null, rows: T[]): T[] {
  return rows.filter((r) => canAccessCompany(session, r.companyId));
}
