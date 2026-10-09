import { setMemberRole, type Role } from '@digital-shelf/shared';
import { Badge, Card, EmptyState, Notice, PageHeader, Select, Table, td, th, toast } from '../components/ui';
import { dispatch, write } from '../lib/store';
import { remote } from '../lib/remote';
import { useScoped } from '../lib/scoped';

const ROLE_LABEL: Record<Exclude<Role, 'super_admin'>, string> = {
  retailer_owner: 'Owner',
  retailer_manager: 'Manager',
  retailer_viewer: 'Viewer',
};

const MATRIX: [string, boolean[]][] = [
  ['View dashboards, catalog, displays and monitoring', [true, true, true]],
  ['Create and edit products, stores, shelves', [true, true, false]],
  ['Draft and publish prices and promotions', [true, true, false]],
  ['Publish display layouts', [true, true, false]],
  ['Register, reassign and revoke displays', [true, false, false]],
  ['Manage team roles', [true, false, false]],
];

export function Team() {
  const s = useScoped();
  const members = s.members.filter((m) => m.companyId === s.companyId);
  return (
    <>
      <PageHeader title="Team & Permissions" description="Roles are enforced by the same rules on the server. Hiding a button is never the only control." />
      <div className="grid gap-6 xl:grid-cols-5">
        <Card title="Members" subtitle={s.company?.name} className="xl:col-span-3">
          {members.length === 0 ? <EmptyState title="No members" description="Invitations are available once Supabase Auth is connected." /> : (
            <Table label="Team members">
              <thead><tr><th className={th}>Name</th><th className={th}>Email</th><th className={th}>Role</th></tr></thead>
              <tbody>
                {members.map((m) => (
                  <tr key={m.id}>
                    <td className={`${td} font-medium text-charcoal-900`}>{m.name}{m.id === s.session?.userId && <span className="ml-2"><Badge tone="accent">You</Badge></span>}</td>
                    <td className={`${td} text-xs`}>{m.email}</td>
                    <td className={td}>
                      <Select aria-label={`Role for ${m.name}`} disabled={!s.canManageTeam} value={m.role} className="w-40 py-1.5 text-xs"
                        onChange={async (e) => {
                          const r = await write(() => dispatch((st) => setMemberRole(st, s.session, m.id, e.target.value as Role, new Date())), () => remote.setMemberRole(m.companyId ?? '', m.id, e.target.value as Role));
                          if (r.ok) toast('ok', `${m.name} is now ${ROLE_LABEL[e.target.value as Exclude<Role, 'super_admin'>]}.`);
                          else toast('danger', r.error);
                        }}>
                        {(Object.keys(ROLE_LABEL) as Exclude<Role, 'super_admin'>[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                      </Select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          {!s.canManageTeam && <p className="mt-3 text-xs text-charcoal-400">Only owners can change roles.</p>}
          <div className="mt-4"><Notice tone="neutral">Email invitations need Supabase Auth (Phase 4). Demo accounts are preconfigured.</Notice></div>
        </Card>
        <Card title="Permission matrix" subtitle="What each role may do" className="xl:col-span-2">
          <Table label="Permission matrix">
            <thead><tr><th className={th}>Capability</th><th className={`${th} text-center`}>Owner</th><th className={`${th} text-center`}>Manager</th><th className={`${th} text-center`}>Viewer</th></tr></thead>
            <tbody>
              {MATRIX.map(([label, perms]) => (
                <tr key={label}>
                  <td className={`${td} text-xs`}>{label}</td>
                  {perms.map((p, i) => <td key={i} className={`${td} text-center`}><span aria-label={p ? 'Allowed' : 'Not allowed'} className={p ? 'text-[var(--color-ok)]' : 'text-charcoal-300'}>{p ? '✓' : '—'}</span></td>)}
                </tr>
              ))}
            </tbody>
          </Table>
          <p className="mt-3 text-xs text-charcoal-400">Platform operators (super admins) can manage every company. Super-admin status cannot be granted from a retailer account.</p>
        </Card>
      </div>
    </>
  );
}
