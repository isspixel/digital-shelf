import { canAccessCompany, canManageTeam, canPublish, canWrite, scopeRows, type DemoState } from '@digital-shelf/shared';
import { useDemoState } from './store';
import { useSession } from './session';

/**
 * Every page reads through this hook. Rows are filtered by the session's tenant, and the write
 * permissions shown in the UI come from the same shared authorization functions the domain enforces.
 */
export function useScoped(storeFilter?: string) {
  const state = useDemoState();
  const session = useSession();
  const companyId = session?.companyId ?? null;
  const within = <T extends { companyId: string | null }>(rows: T[]) =>
    scopeRows(session, rows).filter((r) => r.companyId === companyId);
  const stores = within(state.stores);
  const storeIds = new Set(stores.map((s) => s.id));
  const aisles = state.aisles.filter((a) => storeIds.has(a.storeId));
  const aisleIds = new Set(aisles.map((a) => a.id));
  const shelves = state.shelves.filter((s) => aisleIds.has(s.aisleId));
  const displays = within(state.displays).filter((d) => !storeFilter || d.storeId === storeFilter);
  const products = within(state.products);
  const promotions = within(state.promotions);
  const priceChanges = within(state.priceChanges);
  const members = within(state.members);
  const audit = scopeRows(session, state.audit).filter((a) => session?.role === 'super_admin' || a.companyId === companyId);
  return {
    state: state as DemoState,
    session,
    companyId,
    company: state.companies.find((c) => c.id === companyId) ?? null,
    companies: session?.role === 'super_admin' ? state.companies : state.companies.filter((c) => c.id === companyId),
    stores,
    aisles,
    shelves,
    displays,
    products,
    promotions,
    priceChanges,
    members,
    audit,
    canWrite: canWrite(session, companyId),
    canPublish: canPublish(session, companyId),
    canManageTeam: canManageTeam(session, companyId),
    canAccess: (cid: string | null) => canAccessCompany(session, cid),
  };
}

export type Scoped = ReturnType<typeof useScoped>;
