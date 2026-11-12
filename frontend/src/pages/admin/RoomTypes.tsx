import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { ConfirmDialog, Empty, ErrorNote, Field, FormDialog, PageHeader, Skeleton, useCan, useOps } from '@/components/admin/kit';
import { money } from '@/lib/format';
import { roomTypeApi } from '@/services/api';

const FIELDS: Field[] = [
  { name: 'name', label: 'Name', required: true, half: true },
  { name: 'code', label: 'Code', required: true, half: true, placeholder: 'OCN' },
  { name: 'description', label: 'Description', type: 'textarea' },
  { name: 'capacityAdults', label: 'Adults', type: 'number', min: 1, required: true, half: true },
  { name: 'capacityChildren', label: 'Children', type: 'number', min: 0, half: true },
  { name: 'maxOccupancy', label: 'Max occupancy', type: 'number', min: 1, required: true, half: true },
  { name: 'sizeSqm', label: 'Size (m²)', type: 'number', min: 1, half: true },
  { name: 'bedConfiguration', label: 'Beds' },
  { name: 'baseRate', label: 'Base rate', type: 'number', min: 0, required: true, half: true },
  { name: 'weekendRate', label: 'Fri & Sat rate', type: 'number', min: 0, half: true },
  { name: 'amenities', label: 'Amenities', type: 'list', hint: 'Separate with commas' },
  { name: 'images', label: 'Image URLs', type: 'list', hint: 'Separate with commas. The first is the cover.' },
  { name: 'sortOrder', label: 'Display order', type: 'number', min: 0, half: true },
];

export function RoomTypes() {
  const can = useCan();
  const { save } = useOps();
  const [editing, setEditing] = useState<any>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<any>(null);
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['room-types', 'list'], queryFn: () => roomTypeApi.list({ limit: 50 }).then(r => r.data.roomTypes as any[]) });

  return (
    <>
      <PageHeader eyebrow="Property" title="Room types" description="What guests can book, and what they see on the website." actions={can('roomTypes', 'CREATE') ? <button className="btn-primary" onClick={() => setAdding(true)}><Plus className="h-4 w-4" aria-hidden />Add room type</button> : undefined} />
      {error ? <ErrorNote error={error} onRetry={() => refetch()} /> : isLoading ? <Skeleton className="h-96 rounded-lg" /> : !data?.length ? <Empty title="No room types yet" /> : (
        <div className="grid gap-4 md:grid-cols-2">
          {data.map(t => (
            <article key={t.id} className="flex overflow-hidden rounded-lg border bg-white">
              {t.images[0] && <img src={t.images[0]} alt="" loading="lazy" className="hidden w-40 flex-none object-cover sm:block" />}
              <div className="flex-1 p-4">
                <div className="flex items-baseline justify-between gap-2"><h2 className="font-serif text-xl text-hotel-deep">{t.name}</h2><span className="text-xs text-hotel-warmGray">{t.code}{!t.isActive && ' · Inactive'}</span></div>
                <p className="mt-1 text-sm text-hotel-warmGray">{t._count.rooms} rooms · sleeps {t.maxOccupancy}{t.sizeSqm ? ` · ${Number(t.sizeSqm)} m²` : ''}</p>
                <p className="mt-2 text-sm tabular-nums">{money(t.baseRate)}{t.weekendRate ? <span className="text-hotel-warmGray"> · {money(t.weekendRate)} Fri & Sat</span> : null}</p>
                <div className="mt-3 flex gap-2">
                  {can('roomTypes', 'EDIT') && <button className="btn-outline btn-sm" onClick={() => setEditing({ ...t, baseRate: Number(t.baseRate), weekendRate: t.weekendRate ? Number(t.weekendRate) : '' })}>Edit</button>}
                  {can('roomTypes', 'DELETE') && t._count.rooms === 0 && <button className="btn-ghost btn-sm text-hotel-coral" onClick={() => setRemoving(t)}>Delete</button>}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
      <FormDialog wide open={adding} onOpenChange={setAdding} title="Add room type" fields={FIELDS} initial={undefined} submitLabel="Add room type" onSubmit={v => save(roomTypeApi.create(v), 'Room type added')} />
      <FormDialog wide open={Boolean(editing)} onOpenChange={() => setEditing(null)} title={`Edit ${editing?.name}`} fields={[...FIELDS, { name: 'isActive', label: 'Show on website and allow bookings', type: 'switch' }]} initial={editing ?? {}} onSubmit={v => save(roomTypeApi.update(editing.id, v), 'Room type updated')} />
      <ConfirmDialog open={Boolean(removing)} onOpenChange={() => setRemoving(null)} danger title={`Delete ${removing?.name}?`} confirmLabel="Delete" onConfirm={() => save(roomTypeApi.delete(removing.id), 'Room type deleted')} />
    </>
  );
}
