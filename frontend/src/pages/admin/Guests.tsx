import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { Column, ConfirmDialog, DataTable, Empty, Field, FilterSelect, FormDialog, opts, PageHeader, Panel, SearchBox, Skeleton, Status, Toolbar, useCan, useOps } from '@/components/admin/kit';
import { Drawer, useTable } from '@/components/admin/data';
import { day, fullName, isoDay, label, money, stamp, stay } from '@/lib/format';
import { guestApi } from '@/services/api';

const CLASSES = ['REGULAR', 'VIP', 'CORPORATE', 'GOVERNMENT', 'LOYALTY_MEMBER'];
const FIELDS: Field[] = [
  { name: 'firstName', label: 'First name', required: true, half: true },
  { name: 'lastName', label: 'Last name', required: true, half: true },
  { name: 'email', label: 'Email', type: 'email', required: true, half: true },
  { name: 'phone', label: 'Phone', type: 'tel', half: true },
  { name: 'nationality', label: 'Nationality', half: true },
  { name: 'dateOfBirth', label: 'Date of birth', type: 'date', half: true },
  { name: 'address', label: 'Address' },
  { name: 'city', label: 'City', half: true },
  { name: 'country', label: 'Country', half: true },
  { name: 'classification', label: 'Classification', type: 'select', options: opts(CLASSES), half: true },
  { name: 'vipNotes', label: 'VIP notes', type: 'textarea', showWhen: v => v.classification === 'VIP' },
  { name: 'marketingConsent', label: 'Agreed to receive marketing emails', type: 'switch' },
];

export function Guests() {
  const can = useCan();
  const { save, act } = useOps();
  const table = useTable('guests', guestApi.list, { search: '', classification: '' });
  const [openId, setOpenId] = useState<string | null>(null);
  const [form, setForm] = useState<any>(null);
  const [modal, setModal] = useState<'doc' | 'delete' | null>(null);
  const [note, setNote] = useState('');
  const { data: g } = useQuery({ queryKey: ['guests', 'detail', openId], queryFn: () => guestApi.getById(openId!).then(r => r.data.guest), enabled: Boolean(openId) });

  const columns: Column<any>[] = [
    { header: 'Guest', cell: r => <><span className="font-medium">{fullName(r)}</span><span className="block text-xs text-hotel-warmGray">{r.email}</span></> },
    { header: 'Phone', cell: r => r.phone ?? '—' },
    { header: 'Country', cell: r => r.country ?? '—' },
    { header: 'Class', cell: r => <Status value={r.classification} /> },
    { header: 'Stays', align: 'right', cell: r => r.totalStays },
    { header: 'Lifetime value', align: 'right', cell: r => <span className="tabular-nums">{money(r.totalSpent)}</span> },
  ];
  const edit = can('guests', 'EDIT');

  return (
    <>
      <PageHeader eyebrow="Front office" title="Guests" actions={can('guests', 'CREATE') ? <button className="btn-primary" onClick={() => setForm({})}><Plus className="h-4 w-4" aria-hidden />Add guest</button> : undefined} />
      <Toolbar>
        <SearchBox value={table.filters.search} onChange={v => table.setFilter('search', v)} placeholder="Name, email or phone" />
        <FilterSelect name="Classification" all="All classes" value={table.filters.classification} onChange={v => table.setFilter('classification', v)} options={opts(CLASSES)} />
      </Toolbar>
      <DataTable columns={columns} rows={table.data?.guests} loading={table.isLoading} error={table.error} onRetry={() => table.refetch()} rowKey={r => r.id} onRowClick={r => setOpenId(r.id)} pagination={table.data?.pagination} onPage={table.setPage} empty={<Empty title="No guests match" />} />

      <Drawer open={Boolean(openId)} onOpenChange={o => { if (!o) setOpenId(null); }} title={g ? fullName(g) : 'Loading…'} description={g && <span className="flex items-center gap-2 text-sm">{g.email}<Status value={g.classification} /></span>}>
        {!g ? <Skeleton className="h-80" /> : (
          <div className="space-y-4 text-sm">
            <div className="flex gap-2">
              {edit && <button className="btn-outline btn-sm" onClick={() => setForm({ ...g, dateOfBirth: isoDay(g.dateOfBirth) })}>Edit</button>}
              {edit && <button className="btn-outline btn-sm" onClick={() => setModal('doc')}>Add ID document</button>}
              {can('guests', 'DELETE') && g.primaryReservations?.length === 0 && <button className="btn-ghost btn-sm text-hotel-coral" onClick={() => setModal('delete')}>Delete</button>}
            </div>
            <dl className="grid grid-cols-3 gap-3 rounded-lg border bg-white p-4">
              <div><dt className="text-xs text-hotel-warmGray">Stays</dt><dd className="font-serif text-2xl">{g.totalStays}</dd></div>
              <div><dt className="text-xs text-hotel-warmGray">Lifetime value</dt><dd className="font-serif text-2xl tabular-nums">{money(g.totalSpent)}</dd></div>
              <div><dt className="text-xs text-hotel-warmGray">Last stay</dt><dd className="mt-1.5">{day(g.lastStayAt)}</dd></div>
            </dl>
            {g.vipNotes && <p className="rounded-md bg-[#F7EFD9] px-3 py-2 text-[#7A5A16]">{g.vipNotes}</p>}
            <Panel title="Stay history" flush>
              {g.primaryReservations?.length ? <ul className="divide-y">{g.primaryReservations.map((r: any) => <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-2.5"><span>{stay(r.checkInDate, r.checkOutDate)}<span className="block text-xs text-hotel-warmGray">{r.reference}</span></span><span className="flex items-center gap-2 tabular-nums">{money(r.total, r.currency)}<Status value={r.status} /></span></li>)}</ul> : <Empty title="No stays yet" />}
            </Panel>
            {g.documents?.length > 0 && <Panel title="ID documents" flush><ul className="divide-y">{g.documents.map((d: any) => <li key={d.id} className="flex items-center justify-between px-4 py-2.5"><span>{label(d.type)} · {d.number}{d.expiryDate && <span className="text-hotel-warmGray"> · expires {day(d.expiryDate)}</span>}</span>{edit && <button className="text-xs underline" onClick={() => act(() => guestApi.removeDocument(g.id, d.id), 'Document removed')}>Remove</button>}</li>)}</ul></Panel>}
            <Panel title="Notes">
              {g.guestNotes?.length > 0 && <ul className="mb-3 space-y-2">{g.guestNotes.map((n: any) => <li key={n.id}><p>{n.content}</p><p className="text-xs text-hotel-warmGray">{stamp(n.createdAt)}</p></li>)}</ul>}
              {g.notes?.length > 0 && <ul className="mb-3 space-y-2">{g.notes.map((n: any) => <li key={n.id}><p>{n.content}</p><p className="text-xs text-hotel-warmGray">{fullName(n.user)} · {stamp(n.createdAt)}</p></li>)}</ul>}
              {edit && <form className="flex gap-2" onSubmit={async e => { e.preventDefault(); if (await act(() => guestApi.addNote(g.id, { content: note }), 'Note added')) setNote(''); }}><input aria-label="Add a note" className="field" placeholder="Preferences, allergies, occasions…" value={note} onChange={e => setNote(e.target.value)} /><button className="btn-outline" disabled={!note.trim()}>Add</button></form>}
            </Panel>
          </div>
        )}
      </Drawer>
      <FormDialog wide open={Boolean(form)} onOpenChange={() => setForm(null)} title={form?.id ? `Edit ${fullName(form)}` : 'Add guest'} fields={FIELDS} initial={form?.id ? form : { classification: 'REGULAR' }} onSubmit={v => save(form.id ? guestApi.update(form.id, v) : guestApi.create(v), 'Guest saved')} />
      {g && <FormDialog open={modal === 'doc'} onOpenChange={() => setModal(null)} title="Add ID document" fields={[{ name: 'type', label: 'Type', type: 'select', options: opts(['PASSPORT', 'DRIVERS_LICENSE', 'NATIONAL_ID', 'OTHER']), required: true, half: true }, { name: 'number', label: 'Number', required: true, half: true }, { name: 'expiryDate', label: 'Expiry date', type: 'date' }]} onSubmit={v => save(guestApi.addDocument(g.id, v), 'Document added')} />}
      {g && <ConfirmDialog open={modal === 'delete'} onOpenChange={() => setModal(null)} danger title={`Delete ${fullName(g)}?`} confirmLabel="Delete" onConfirm={async () => { await save(guestApi.delete(g.id), 'Guest deleted'); setOpenId(null); }} />}
    </>
  );
}
