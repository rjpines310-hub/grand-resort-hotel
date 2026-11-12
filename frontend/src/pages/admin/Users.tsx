import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { Column, ConfirmDialog, DataTable, Empty, Field, FilterSelect, FormDialog, opts, PageHeader, SearchBox, Skeleton, Status, Toolbar, useCan, useOps } from '@/components/admin/kit';
import { useTable } from '@/components/admin/data';
import { useAuth } from '@/contexts/AuthContext';
import { fullName, label, stamp } from '@/lib/format';
import { userApi } from '@/services/api';
import { cn } from '@/utils/cn';

const ROLES = ['SUPER_ADMIN', 'GENERAL_MANAGER', 'RESERVATION_OFFICER', 'RECEPTIONIST', 'HOUSEKEEPING_STAFF', 'MAINTENANCE_STAFF', 'ACCOUNTANT', 'MARKETING_STAFF'];
const RESOURCES = ['dashboard', 'inquiries', 'quotations', 'reservations', 'guests', 'rooms', 'roomTypes', 'ratePlans', 'seasonalRates', 'promotions', 'housekeeping', 'maintenance', 'payments', 'invoices', 'restaurant', 'inventory', 'ota', 'cms', 'notifications', 'reports', 'settings', 'users'];
const ACTIONS = ['VIEW', 'CREATE', 'EDIT', 'DELETE', 'APPROVE', 'EXPORT', 'MANAGE'];

function RoleMatrix() {
  const { save } = useOps();
  const [role, setRole] = useState('GENERAL_MANAGER');
  const { data } = useQuery({ queryKey: ['users', 'permissions'], queryFn: () => userApi.getPermissions().then(r => r.data) });
  const saved: string[] = data?.matrix?.[role] ?? [];
  const [perms, setPerms] = useState<Set<string>>(new Set());
  useEffect(() => { setPerms(new Set(saved)); }, [role, data]); // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = useMemo(() => perms.size !== saved.length || saved.some(p => !perms.has(p)), [perms, saved]);
  const toggle = (k: string) => setPerms(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const implied = (res: string, act: string) => perms.has('*:MANAGE') || perms.has(`*:${act}`) || (act !== 'MANAGE' && perms.has(`${res}:MANAGE`));

  if (!data) return <Skeleton className="h-96 rounded-lg" />;
  const submit = () => save(userApi.updateRolePermissions(role, Array.from(perms).map(p => { const [resource, action] = p.split(':'); return { resource, action }; })), `${label(role)} permissions saved`);

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <select aria-label="Role" className="field w-full sm:w-64" value={role} onChange={e => setRole(e.target.value)}>{ROLES.filter(r => r !== 'SUPER_ADMIN').map(r => <option key={r} value={r}>{label(r)}</option>)}</select>
        <div className="flex gap-2">
          <button className="btn-ghost btn-sm" onClick={() => setPerms(new Set(data.defaults[role] ?? []))}>Use defaults</button>
          <button className="btn-primary btn-sm" disabled={!dirty} onClick={() => submit().catch(() => undefined)}>Save changes</button>
        </div>
      </div>
      <div className="overflow-x-auto rounded-lg border bg-white">
        <table className="w-full text-sm">
          <caption className="sr-only">Permissions for {label(role)}</caption>
          <thead><tr className="border-b text-xs text-hotel-warmGray"><th scope="col" className="px-4 py-2 text-left font-medium">Module</th>{ACTIONS.map(a => <th key={a} scope="col" className="px-2 py-2 font-medium">{label(a)}</th>)}</tr></thead>
          <tbody>
            {['*', ...RESOURCES].map(res => (
              <tr key={res} className="border-b last:border-0">
                <th scope="row" className="px-4 py-1.5 text-left font-normal">{res === '*' ? <strong className="font-medium">All modules</strong> : label(res.replace(/([A-Z])/g, '_$1').toUpperCase())}</th>
                {ACTIONS.map(a => {
                  const k = `${res}:${a}`;
                  const inherited = res !== '*' && !perms.has(k) && implied(res, a);
                  return <td key={a} className="px-2 py-1.5 text-center"><input type="checkbox" aria-label={`${res} ${a}`} className="h-4 w-4 accent-[#163F34]" disabled={inherited} checked={perms.has(k) || inherited} onChange={() => toggle(k)} /></td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-hotel-warmGray">Greyed boxes are already granted by Manage or All modules. Staff pick up changes on their next sign-in.</p>
    </>
  );
}

export function Users() {
  const can = useCan();
  const { user: me } = useAuth();
  const { save, act } = useOps();
  const [tab, setTab] = useState<'staff' | 'roles'>('staff');
  const table = useTable('users', userApi.list, { search: '', role: '' });
  const [form, setForm] = useState<any>(null);
  const [resetting, setResetting] = useState<any>(null);
  const [removing, setRemoving] = useState<any>(null);
  const isSuper = me?.role === 'SUPER_ADMIN';
  const edit = can('users', 'EDIT');

  const assignable = ROLES.filter(r => isSuper || r !== 'SUPER_ADMIN');
  const fields: Field[] = [
    { name: 'firstName', label: 'First name', required: true, half: true },
    { name: 'lastName', label: 'Last name', required: true, half: true },
    ...(form?.id ? [] : [{ name: 'email', label: 'Email', type: 'email', required: true } as Field, { name: 'password', label: 'Temporary password', type: 'password', required: true, hint: 'At least 8 characters' } as Field]),
    { name: 'phone', label: 'Phone', type: 'tel', half: true },
    { name: 'role', label: 'Role', type: 'select', options: opts(assignable), required: true, half: true },
    ...(form?.id && form.id !== me?.id ? [{ name: 'isActive', label: 'Can sign in', type: 'switch' } as Field] : []),
  ];

  const columns: Column<any>[] = [
    { header: 'Name', cell: u => <><span className="font-medium">{fullName(u)}</span><span className="block text-xs text-hotel-warmGray">{u.email}</span></> },
    { header: 'Role', cell: u => label(u.role) },
    { header: 'Status', cell: u => <Status value={u.isActive ? 'ACTIVE' : 'INACTIVE'} /> },
    { header: 'Last sign-in', cell: u => stamp(u.lastLoginAt) },
    { header: ' ', align: 'right', cell: u => edit && (isSuper || u.role !== 'SUPER_ADMIN') ? (
      <span className="flex justify-end gap-3 whitespace-nowrap text-xs">
        <button className="underline" onClick={() => setForm(u)}>Edit</button>
        <button className="underline" onClick={() => setResetting(u)}>Reset password</button>
        {u.id !== me?.id && u.isActive && <button className="underline" onClick={() => act(() => userApi.update(u.id, { isActive: false }), `${fullName(u)} deactivated`)}>Deactivate</button>}
        {u.id !== me?.id && can('users', 'DELETE') && <button className="underline" onClick={() => setRemoving(u)}>Delete</button>}
      </span>
    ) : null },
  ];

  return (
    <>
      <PageHeader eyebrow="Administration" title="Staff & access" actions={tab === 'staff' && can('users', 'CREATE') ? <button className="btn-primary" onClick={() => setForm({})}><Plus className="h-4 w-4" aria-hidden />Add staff</button> : undefined} />
      {isSuper && (
        <div role="tablist" className="mb-4 flex gap-1 border-b">
          {([['staff', 'Staff'], ['roles', 'Role permissions']] as const).map(([k, n]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn('-mb-px border-b-2 px-3 py-2 text-sm', tab === k ? 'border-hotel-gold font-medium text-hotel-deep' : 'border-transparent text-hotel-warmGray')}>{n}</button>)}
        </div>
      )}
      {tab === 'roles' ? <RoleMatrix /> : (
        <>
          <Toolbar>
            <SearchBox value={table.filters.search} onChange={v => table.setFilter('search', v)} placeholder="Name or email" />
            <FilterSelect name="Role" all="All roles" value={table.filters.role} onChange={v => table.setFilter('role', v)} options={opts(ROLES)} />
          </Toolbar>
          <DataTable columns={columns} rows={table.data?.users} loading={table.isLoading} error={table.error} onRetry={() => table.refetch()} rowKey={u => u.id} pagination={table.data?.pagination} onPage={table.setPage} empty={<Empty title="No staff match" />} />
        </>
      )}
      <FormDialog open={Boolean(form)} onOpenChange={() => setForm(null)} title={form?.id ? `Edit ${fullName(form)}` : 'Add staff'} fields={fields} initial={form?.id ? form : { role: 'RECEPTIONIST' }} onSubmit={v => save(form.id ? userApi.update(form.id, { firstName: v.firstName, lastName: v.lastName, phone: v.phone, role: v.role, isActive: v.isActive }) : userApi.create(v), 'Staff saved')} />
      <FormDialog open={Boolean(resetting)} onOpenChange={() => setResetting(null)} title={`Reset password for ${fullName(resetting)}`} fields={[{ name: 'password', label: 'New password', type: 'password', required: true, hint: 'At least 8 characters' }]} submitLabel="Reset password" onSubmit={v => save(userApi.resetPassword(resetting.id, v), 'Password reset')} />
      <ConfirmDialog open={Boolean(removing)} onOpenChange={() => setRemoving(null)} danger title={`Delete ${fullName(removing)}?`} body="Staff with history on record are deactivated instead, so past work stays attributed." confirmLabel="Delete" onConfirm={() => save(userApi.delete(removing.id), 'Staff removed')} />
    </>
  );
}
