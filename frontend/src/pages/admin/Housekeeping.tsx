import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { Column, ConfirmDialog, DataTable, Empty, ErrorNote, FormDialog, PageHeader, Skeleton, Status, useCan, useOps } from '@/components/admin/kit';
import { useRooms, useStaff, useTable } from '@/components/admin/data';
import { fullName, day, stamp } from '@/lib/format';
import { housekeepingApi } from '@/services/api';
import { cn } from '@/utils/cn';

const LANES = [
  { title: 'To clean', statuses: ['DIRTY', 'ASSIGNED'] },
  { title: 'Cleaning', statuses: ['CLEANING'] },
  { title: 'To inspect', statuses: ['INSPECTION'] },
];

export function Housekeeping() {
  const can = useCan();
  const { save, act } = useOps();
  const staff = useStaff('HOUSEKEEPING_STAFF');
  const rooms = useRooms();
  const [tab, setTab] = useState<'board' | 'found'>('board');
  const [assign, setAssign] = useState<any>(null);
  const [failing, setFailing] = useState<any>(null);
  const [adding, setAdding] = useState<'task' | 'item' | null>(null);
  const [claim, setClaim] = useState<any>(null);

  const tasks = useQuery({ queryKey: ['housekeeping', 'tasks'], queryFn: () => housekeepingApi.listTasks({ limit: 100 }).then(r => r.data.tasks as any[]), refetchInterval: 30_000 });
  const found = useTable('housekeeping-found', housekeepingApi.listLostAndFound, { status: '' });
  const edit = can('housekeeping', 'EDIT');
  const roomOptions = rooms.map(r => ({ value: r.id, label: `${r.number} · ${r.roomType?.name}` }));

  const foundCols: Column<any>[] = [
    { header: 'Item', cell: r => <><span className="font-medium">{r.itemName}</span>{r.description && <span className="block text-xs text-hotel-warmGray">{r.description}</span>}</> },
    { header: 'Room', cell: r => r.room?.number ?? '—' },
    { header: 'Found', cell: r => day(r.foundDate) },
    { header: 'Status', cell: r => <Status value={r.status} /> },
    { header: 'Returned to', cell: r => r.returnedTo ?? '—' },
    { header: ' ', align: 'right', cell: r => r.status === 'STORED' && edit ? <button className="text-xs underline" onClick={() => setClaim(r)}>Return to guest</button> : null },
  ];

  return (
    <>
      <PageHeader eyebrow="Property" title="Housekeeping" actions={
        edit ? <button className="btn-primary" onClick={() => setAdding(tab === 'board' ? 'task' : 'item')}><Plus className="h-4 w-4" aria-hidden />{tab === 'board' ? 'New task' : 'Log found item'}</button> : undefined
      } />
      <div role="tablist" className="mb-4 flex gap-1 border-b">
        {([['board', 'Task board'], ['found', 'Lost & found']] as const).map(([k, n]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn('-mb-px border-b-2 px-3 py-2 text-sm', tab === k ? 'border-hotel-gold font-medium text-hotel-deep' : 'border-transparent text-hotel-warmGray')}>{n}</button>)}
      </div>

      {tab === 'found' ? (
        <DataTable columns={foundCols} rows={found.data?.items} loading={found.isLoading} error={found.error} rowKey={r => r.id} pagination={found.data?.pagination} onPage={found.setPage} empty={<Empty title="Nothing in lost & found" />} />
      ) : tasks.error ? <ErrorNote error={tasks.error} onRetry={() => tasks.refetch()} /> : tasks.isLoading ? <Skeleton className="h-96 rounded-lg" /> : (
        <div className="grid gap-4 md:grid-cols-3">
          {LANES.map(lane => {
            const cards = tasks.data!.filter(t => lane.statuses.includes(t.status)).sort((a, b) => b.priority - a.priority);
            return (
              <section key={lane.title} className="rounded-lg bg-hotel-cream/70 p-3" aria-label={lane.title}>
                <h2 className="mb-3 flex justify-between px-1 text-sm font-semibold text-hotel-deep">{lane.title}<span className="tabular-nums text-hotel-warmGray">{cards.length}</span></h2>
                <ul className="space-y-2.5">
                  {cards.map(t => (
                    <li key={t.id} className="row-in rounded-md border bg-white p-3 text-sm">
                      <div className="flex items-baseline justify-between gap-2"><span className="font-serif text-xl text-hotel-deep">{t.room?.number}</span>{t.priority >= 2 && <span className="text-xs font-medium text-hotel-coral">Priority</span>}</div>
                      <p className="text-xs text-hotel-warmGray">{t.room?.roomType?.name}{t.notes ? ` · ${t.notes}` : ''}</p>
                      <p className="mt-1.5 text-xs">{t.assignedTo ? fullName(t.assignedTo) : 'Unassigned'}{t.startedAt ? ` · started ${stamp(t.startedAt)}` : ''}</p>
                      {edit && (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {['DIRTY', 'ASSIGNED'].includes(t.status) && <button className="btn-primary btn-sm" onClick={() => act(() => housekeepingApi.startTask(t.id), `Room ${t.room?.number}: cleaning started`)}>Start</button>}
                          {['DIRTY', 'ASSIGNED'].includes(t.status) && <button className="btn-outline btn-sm" onClick={() => setAssign(t)}>{t.assignedTo ? 'Reassign' : 'Assign'}</button>}
                          {t.status === 'CLEANING' && <button className="btn-primary btn-sm" onClick={() => act(() => housekeepingApi.completeTask(t.id), `Room ${t.room?.number}: ready for inspection`)}>Done cleaning</button>}
                          {t.status === 'INSPECTION' && <button className="btn-primary btn-sm" onClick={() => act(() => housekeepingApi.inspectTask(t.id, { passed: true }), `Room ${t.room?.number} passed`)}>Pass</button>}
                          {t.status === 'INSPECTION' && <button className="btn-outline btn-sm" onClick={() => setFailing(t)}>Fail</button>}
                        </div>
                      )}
                    </li>
                  ))}
                  {cards.length === 0 && <li className="px-1 py-5 text-center text-xs text-hotel-warmGray">All clear</li>}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      <FormDialog open={Boolean(assign)} onOpenChange={() => setAssign(null)} title={`Assign room ${assign?.room?.number}`} fields={[{ name: 'assignedToId', label: 'Attendant', type: 'select', options: staff, required: true }]} initial={{ assignedToId: assign?.assignedToId ?? '' }} submitLabel="Assign" onSubmit={v => save(housekeepingApi.updateTask(assign.id, { ...v, status: 'ASSIGNED' }), 'Task assigned')} />
      <ConfirmDialog open={Boolean(failing)} onOpenChange={() => setFailing(null)} danger title={`Fail inspection for room ${failing?.room?.number}?`} body="The room goes back to be cleaned again." reason="What needs fixing" confirmLabel="Send back" onConfirm={notes => save(housekeepingApi.inspectTask(failing.id, { passed: false, notes }), 'Sent back for cleaning')} />
      <FormDialog open={adding === 'task'} onOpenChange={() => setAdding(null)} title="New housekeeping task" fields={[{ name: 'roomId', label: 'Room', type: 'select', options: roomOptions, required: true }, { name: 'assignedToId', label: 'Attendant', type: 'select', options: staff }, { name: 'priority', label: 'Priority', type: 'select', options: [{ value: '0', label: 'Normal' }, { value: '2', label: 'High' }] }, { name: 'notes', label: 'Notes', type: 'textarea' }]} onSubmit={v => save(housekeepingApi.createTask({ ...v, priority: v.priority ? Number(v.priority) : undefined }), 'Task created')} />
      <FormDialog open={adding === 'item'} onOpenChange={() => setAdding(null)} title="Log found item" fields={[{ name: 'itemName', label: 'Item', required: true }, { name: 'description', label: 'Description', type: 'textarea' }, { name: 'roomId', label: 'Room', type: 'select', options: roomOptions }, { name: 'foundById', label: 'Found by', type: 'select', options: staff, required: true }]} onSubmit={v => save(housekeepingApi.createLostAndFound(v), 'Item logged')} />
      <FormDialog open={Boolean(claim)} onOpenChange={() => setClaim(null)} title={`Return ${claim?.itemName}`} fields={[{ name: 'returnedTo', label: 'Returned to', required: true }]} submitLabel="Mark returned" onSubmit={v => save(housekeepingApi.updateLostAndFound(claim.id, { ...v, status: 'CLAIMED' }), 'Item returned')} />
    </>
  );
}
