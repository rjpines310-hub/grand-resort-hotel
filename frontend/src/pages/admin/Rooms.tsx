import { useState } from 'react';
import { Plus } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { ErrorNote, Field, FilterSelect, FormDialog, opts, PageHeader, Skeleton, Status, Toolbar, useCan, useOps } from '@/components/admin/kit';
import { Drawer, useRoomTypeOptions } from '@/components/admin/data';
import { addDays, day, label, ymd } from '@/lib/format';
import { roomApi } from '@/services/api';
import { cn } from '@/utils/cn';

const STATUS_STYLE: Record<string, string> = {
  AVAILABLE: 'border-emerald-300 bg-emerald-50',
  INSPECTED: 'border-teal-300 bg-teal-50',
  RESERVED: 'border-sky-300 bg-sky-50',
  OCCUPIED: 'border-[#D9BC7A] bg-[#F7EFD9]',
  CLEANING: 'border-amber-300 bg-amber-50',
  MAINTENANCE: 'border-red-300 bg-red-50',
  OUT_OF_ORDER: 'border-red-400 bg-red-100',
};
const MANUAL = ['AVAILABLE', 'CLEANING', 'INSPECTED', 'MAINTENANCE', 'OUT_OF_ORDER'];

export function Rooms() {
  const can = useCan();
  const { save, act } = useOps();
  const { options: typeOptions } = useRoomTypeOptions();
  const [status, setStatus] = useState('');
  const [typeId, setTypeId] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [modal, setModal] = useState<'add' | 'edit' | 'block' | null>(null);

  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['rooms', 'board'], queryFn: () => roomApi.list({ limit: 100 }).then(r => r.data.rooms as any[]), refetchInterval: 30_000 });
  const detail = useQuery({ queryKey: ['rooms', 'detail', selectedId], queryFn: () => roomApi.getById(selectedId!).then(r => r.data.room), enabled: Boolean(selectedId) });
  const room = detail.data;

  const rooms = (data ?? []).filter(r => (!status || r.status === status) && (!typeId || r.roomTypeId === typeId));
  const floors = Array.from(new Set(rooms.map(r => r.floor?.number ?? 0))).sort((a, b) => a - b);
  const counts = (data ?? []).reduce<Record<string, number>>((m, r) => ({ ...m, [r.status]: (m[r.status] ?? 0) + 1 }), {});
  const edit = can('rooms', 'EDIT');

  const roomFields: Field[] = [
    { name: 'number', label: 'Room number', required: true, half: true },
    { name: 'roomTypeId', label: 'Room type', type: 'select', options: typeOptions, required: true, half: true },
    { name: 'capacity', label: 'Capacity', type: 'number', min: 1, half: true, hint: 'Defaults to the room type' },
    { name: 'notes', label: 'Notes', type: 'textarea' },
  ];

  return (
    <>
      <PageHeader eyebrow="Property" title="Room status board" description="Live housekeeping and occupancy state, floor by floor." actions={can('rooms', 'CREATE') ? <button className="btn-primary" onClick={() => setModal('add')}><Plus className="h-4 w-4" aria-hidden />Add room</button> : undefined} />
      <Toolbar>
        <FilterSelect name="Status" all={`All statuses (${data?.length ?? 0})`} value={status} onChange={setStatus} options={Object.keys(STATUS_STYLE).map(s => ({ value: s, label: `${label(s)} (${counts[s] ?? 0})` }))} />
        <FilterSelect name="Room type" all="All room types" value={typeId} onChange={setTypeId} options={typeOptions} />
      </Toolbar>
      {error ? <ErrorNote error={error} onRetry={() => refetch()} /> : isLoading ? <Skeleton className="h-96 rounded-lg" /> : (
        <div className="space-y-6">
          {floors.map(f => (
            <section key={f} aria-label={`Level ${f}`}>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-hotel-warmGray">Level {f}</h2>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
                {rooms.filter(r => (r.floor?.number ?? 0) === f).map(r => (
                  <button key={r.id} onClick={() => setSelectedId(r.id)} className={cn('rounded-md border-l-4 border p-3 text-left transition-transform hover:-translate-y-0.5', STATUS_STYLE[r.status], !r.isActive && 'opacity-50')}>
                    <span className="flex items-baseline justify-between gap-1"><span className="font-serif text-xl text-hotel-deep">{r.number}</span><span className="text-[0.68rem] text-hotel-warmGray">{r.roomType?.code}</span></span>
                    <span className="mt-1 block truncate text-xs">{r.isActive ? label(r.status) : 'Inactive'}</span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      <Drawer open={Boolean(selectedId)} onOpenChange={o => { if (!o) setSelectedId(null); }} title={room ? `Room ${room.number}` : 'Loading…'} description={room && <span className="flex items-center gap-2 text-sm">{room.roomType?.name}<Status value={room.status} /></span>}>
        {!room ? <Skeleton className="h-64" /> : (
          <div className="space-y-5 text-sm">
            {edit && room.status !== 'OCCUPIED' && (
              <div>
                <p className="mb-2 text-xs font-medium text-hotel-warmGray">Set status</p>
                <div className="flex flex-wrap gap-2">{MANUAL.filter(s => s !== room.status).map(s => <button key={s} className="btn-outline btn-sm" onClick={() => act(() => roomApi.updateStatus(room.id, { status: s }), `Room ${room.number}: ${label(s)}`)}>{label(s)}</button>)}</div>
              </div>
            )}
            {room.status === 'OCCUPIED' && <p className="rounded-md bg-hotel-sand/60 px-3 py-2">A guest is in this room. Status changes when they check out or move.</p>}
            {edit && <div className="flex gap-2"><button className="btn-outline btn-sm" onClick={() => setModal('edit')}>Edit details</button><button className="btn-outline btn-sm" onClick={() => setModal('block')}>Block dates</button></div>}
            {room.inventoryBlocks?.length > 0 && (
              <div>
                <h3 className="mb-2 font-semibold text-hotel-deep">Blocked dates</h3>
                <ul className="divide-y rounded-md border">{room.inventoryBlocks.map((b: any) => <li key={b.id} className="flex items-center justify-between gap-2 px-3 py-2"><span>{day(b.startDate)} – {day(b.endDate)}<span className="block text-xs text-hotel-warmGray">{label(b.type)}: {b.reason}</span></span>{edit && <button className="text-xs underline" onClick={() => act(() => roomApi.unblockInventory(room.id, b.id), 'Block removed')}>Remove</button>}</li>)}</ul>
              </div>
            )}
            {room.notes && <p className="text-hotel-warmGray">{room.notes}</p>}
          </div>
        )}
      </Drawer>

      <FormDialog open={modal === 'add'} onOpenChange={() => setModal(null)} title="Add room" fields={roomFields} submitLabel="Add room" onSubmit={v => save(roomApi.create(v), 'Room added')} />
      {room && <FormDialog open={modal === 'edit'} onOpenChange={() => setModal(null)} title={`Edit room ${room.number}`} fields={[...roomFields, { name: 'isActive', label: 'In service (bookable)', type: 'switch' }]} initial={room} onSubmit={v => save(roomApi.update(room.id, v), 'Room updated')} />}
      {room && <FormDialog open={modal === 'block'} onOpenChange={() => setModal(null)} title={`Block room ${room.number}`} description="Blocked rooms cannot be sold for these dates." initial={{ startDate: ymd(), endDate: ymd(addDays(new Date(), 1)), type: 'MAINTENANCE' }} fields={[{ name: 'startDate', label: 'From', type: 'date', required: true, half: true }, { name: 'endDate', label: 'Until', type: 'date', required: true, half: true }, { name: 'type', label: 'Type', type: 'select', options: opts(['MAINTENANCE', 'OUT_OF_ORDER', 'HOUSE_USE']), required: true }, { name: 'reason', label: 'Reason', required: true }]} submitLabel="Block dates" onSubmit={v => save(roomApi.blockInventory(room.id, v), 'Dates blocked')} />}
    </>
  );
}
