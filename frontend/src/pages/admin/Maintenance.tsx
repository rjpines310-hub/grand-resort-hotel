import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Column, DataTable, Empty, FilterSelect, FormDialog, opts, PageHeader, Status, Toolbar, useCan, useOps } from '@/components/admin/kit';
import { useRooms, useStaff, useTable } from '@/components/admin/data';
import { fullName, label, money, stamp } from '@/lib/format';
import { maintenanceApi } from '@/services/api';

const STATUSES = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_PARTS', 'COMPLETED', 'CANCELLED'];
const PRIORITIES = opts(['LOW', 'MEDIUM', 'HIGH', 'URGENT']);
const CATEGORIES = opts(['HVAC', 'PLUMBING', 'ELECTRICAL', 'CARPENTRY', 'POOL_SPA', 'APPLIANCE', 'GROUNDS', 'OTHER']);

export function Maintenance() {
  const can = useCan();
  const { save, act } = useOps();
  const staff = useStaff('MAINTENANCE_STAFF');
  const rooms = useRooms();
  const table = useTable('maintenance', maintenanceApi.listTasks, { status: '', priority: '' });
  const [adding, setAdding] = useState(false);
  const [assign, setAssign] = useState<any>(null);
  const [finishing, setFinishing] = useState<any>(null);
  const edit = can('maintenance', 'EDIT');
  const open = (t: any) => !['COMPLETED', 'CANCELLED'].includes(t.status);

  const columns: Column<any>[] = [
    { header: 'Job', cell: t => <><span className="font-medium">{t.title}</span><span className="block max-w-xs truncate text-xs text-hotel-warmGray">{t.description}</span></> },
    { header: 'Location', cell: t => (t.room ? `Room ${t.room.number}` : 'Facility') },
    { header: 'Category', cell: t => label(t.category) },
    { header: 'Priority', cell: t => <Status value={t.priority} /> },
    { header: 'Status', cell: t => <Status value={t.status} /> },
    { header: 'Assigned', cell: t => (t.assignedTo ? fullName(t.assignedTo) : '—') },
    { header: 'Cost', align: 'right', cell: t => <span className="tabular-nums">{t.actualCost != null ? money(t.actualCost) : t.estimatedCost != null ? `est. ${money(t.estimatedCost)}` : '—'}</span> },
    { header: 'Reported', cell: t => stamp(t.createdAt) },
    { header: ' ', align: 'right', cell: t => edit && open(t) ? (
      <span className="flex justify-end gap-3 whitespace-nowrap text-xs">
        <button className="underline" onClick={() => setAssign(t)}>Assign</button>
        {['OPEN', 'ASSIGNED', 'PENDING_PARTS'].includes(t.status) && <button className="underline" onClick={() => act(() => maintenanceApi.startTask(t.id), 'Work started')}>Start</button>}
        {t.status === 'IN_PROGRESS' && <button className="underline" onClick={() => act(() => maintenanceApi.updateTask(t.id, { status: 'PENDING_PARTS' }), 'Waiting on parts')}>Parts</button>}
        {t.status === 'IN_PROGRESS' && <button className="underline" onClick={() => setFinishing(t)}>Complete</button>}
      </span>
    ) : null },
  ];

  return (
    <>
      <PageHeader eyebrow="Property" title="Maintenance" description="Completing a job on a room sends it to housekeeping before it can be sold again." actions={can('maintenance', 'CREATE') ? <button className="btn-primary" onClick={() => setAdding(true)}><Plus className="h-4 w-4" aria-hidden />Report issue</button> : undefined} />
      <Toolbar>
        <FilterSelect name="Status" all="All statuses" value={table.filters.status} onChange={v => table.setFilter('status', v)} options={opts(STATUSES)} />
        <FilterSelect name="Priority" all="All priorities" value={table.filters.priority} onChange={v => table.setFilter('priority', v)} options={PRIORITIES} />
      </Toolbar>
      <DataTable columns={columns} rows={table.data?.tasks} loading={table.isLoading} error={table.error} onRetry={() => table.refetch()} rowKey={t => t.id} pagination={table.data?.pagination} onPage={table.setPage} empty={<Empty title="No maintenance jobs match" />} />
      <FormDialog open={adding} onOpenChange={setAdding} title="Report an issue" initial={undefined} fields={[{ name: 'title', label: 'What’s wrong', required: true }, { name: 'description', label: 'Details', type: 'textarea', required: true }, { name: 'roomId', label: 'Room', type: 'select', options: rooms.map(r => ({ value: r.id, label: r.number })), placeholder: 'Facility / common area', half: true }, { name: 'category', label: 'Category', type: 'select', options: CATEGORIES, required: true, half: true }, { name: 'priority', label: 'Priority', type: 'select', options: PRIORITIES, half: true }, { name: 'estimatedCost', label: 'Estimated cost', type: 'number', min: 0, half: true }, { name: 'assignedToId', label: 'Assign to', type: 'select', options: staff }]} submitLabel="Report" onSubmit={v => save(maintenanceApi.createTask(v), 'Issue reported')} />
      <FormDialog open={Boolean(assign)} onOpenChange={() => setAssign(null)} title={`Assign: ${assign?.title}`} fields={[{ name: 'assignedToId', label: 'Technician', type: 'select', options: staff, required: true }]} initial={{ assignedToId: assign?.assignedToId ?? '' }} submitLabel="Assign" onSubmit={v => save(maintenanceApi.updateTask(assign.id, { ...v, status: assign.status === 'OPEN' ? 'ASSIGNED' : undefined }), 'Job assigned')} />
      <FormDialog open={Boolean(finishing)} onOpenChange={() => setFinishing(null)} title={`Complete: ${finishing?.title}`} fields={[{ name: 'actualCost', label: 'Actual cost', type: 'number', min: 0 }, { name: 'notes', label: 'Work done', type: 'textarea' }]} submitLabel="Mark complete" onSubmit={v => save(maintenanceApi.completeTask(finishing.id, v), 'Job completed')} />
    </>
  );
}
