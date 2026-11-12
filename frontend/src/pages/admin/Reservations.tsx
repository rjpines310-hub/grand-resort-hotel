import { FormEvent, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Loader2, Plus } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Column, ConfirmDialog, DataTable, Empty, Field, FilterSelect, FormDialog, opts, PageHeader, Panel, SearchBox, Skeleton, Stat, Status, Toolbar, useCan, useOps } from '@/components/admin/kit';
import { Drawer, useRooms, useRoomTypeOptions, useTable } from '@/components/admin/data';
import { addDays, apiError, day, dayShort, fullName, isoDay, label, money, stamp, ymd } from '@/lib/format';
import { guestApi, paymentApi, reservationApi } from '@/services/api';

const STATUSES = ['PENDING_PAYMENT', 'CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED', 'NO_SHOW'];
const METHODS = opts(['CASH', 'CARD', 'GCASH', 'MAYA', 'BANK_TRANSFER', 'ONLINE', 'OTHER']);
const SOURCES = opts(['DIRECT', 'WALK_IN', 'PHONE', 'EMAIL', 'WEBSITE', 'CORPORATE', 'TRAVEL_AGENT', 'OTA']);

function NewReservation({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; onCreated: (id: string) => void }) {
  const { options, roomTypes } = useRoomTypeOptions();
  const today = new Date();
  const blank = { roomTypeId: '', checkInDate: ymd(today), checkOutDate: ymd(addDays(today, 1)), adults: 2, children: 0, rooms: 1, source: 'WALK_IN', promotionCode: '', specialRequests: '', firstName: '', lastName: '', email: '', phone: '' };
  const [f, setF] = useState(blank);
  const [guest, setGuest] = useState<any>(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<typeof blank>) => setF(v => ({ ...v, ...p }));

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (open) { setF(blank); setGuest(null); setSearch(''); setError(''); } }, [open]);

  const found = useQuery({ queryKey: ['guests', 'lookup', search], queryFn: () => guestApi.list({ search, limit: 5 }).then(r => r.data.guests as any[]), enabled: search.trim().length >= 2 && !guest });
  const validDates = f.checkInDate && f.checkOutDate > f.checkInDate;
  const quote = useQuery({
    queryKey: ['reservations', 'quote', f.roomTypeId, f.checkInDate, f.checkOutDate, f.rooms, f.promotionCode],
    queryFn: () => reservationApi.quote({ roomTypeId: f.roomTypeId, checkInDate: f.checkInDate, checkOutDate: f.checkOutDate, rooms: f.rooms, promotionCode: f.promotionCode || undefined }).then(r => r.data),
    enabled: open && Boolean(f.roomTypeId && validDates),
    retry: false,
  });
  const type = roomTypes.find(t => t.id === f.roomTypeId);
  const q = quote.data?.quote;
  const free = quote.data?.available ?? quote.data?.availableRooms?.length;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!guest && (!f.firstName.trim() || !f.lastName.trim() || !f.email.trim())) return setError('Choose an existing guest or enter a name and email.');
    if (!f.roomTypeId) return setError('Choose a room type.');
    setBusy(true);
    try {
      const { data } = await reservationApi.create({
        roomTypeId: f.roomTypeId, checkInDate: f.checkInDate, checkOutDate: f.checkOutDate, adults: f.adults, children: f.children, rooms: f.rooms, source: f.source,
        promotionCode: f.promotionCode || undefined, specialRequests: f.specialRequests || undefined,
        ...(guest ? { guestId: guest.id } : { guest: { firstName: f.firstName.trim(), lastName: f.lastName.trim(), email: f.email.trim(), phone: f.phone || undefined } }),
      });
      toast.success(`Reservation ${data.reservation.reference} created`);
      onOpenChange(false);
      onCreated(data.reservation.id);
    } catch (err) { setError(apiError(err)); } finally { setBusy(false); }
  };

  const lab = 'mb-1 block text-xs font-medium';
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle className="font-serif text-xl font-medium text-hotel-deep">New reservation</DialogTitle><DialogDescription>Rooms are assigned automatically and can be changed afterwards.</DialogDescription></DialogHeader>
        <form onSubmit={submit} className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="col-span-2"><label className={lab} htmlFor="n-rt">Room type</label><select id="n-rt" className="field" value={f.roomTypeId} onChange={e => set({ roomTypeId: e.target.value })}><option value="">Select…</option>{options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
            <div><label className={lab} htmlFor="n-in">Arrive</label><input id="n-in" type="date" className="field" value={f.checkInDate} onChange={e => set({ checkInDate: e.target.value })} /></div>
            <div><label className={lab} htmlFor="n-out">Depart</label><input id="n-out" type="date" min={f.checkInDate} className="field" value={f.checkOutDate} onChange={e => set({ checkOutDate: e.target.value })} /></div>
            <div><label className={lab} htmlFor="n-ad">Adults</label><input id="n-ad" type="number" min={1} className="field" value={f.adults} onChange={e => set({ adults: +e.target.value })} /></div>
            <div><label className={lab} htmlFor="n-ch">Children</label><input id="n-ch" type="number" min={0} className="field" value={f.children} onChange={e => set({ children: +e.target.value })} /></div>
            <div><label className={lab} htmlFor="n-rm">Rooms</label><input id="n-rm" type="number" min={1} max={20} className="field" value={f.rooms} onChange={e => set({ rooms: +e.target.value })} /></div>
            <div><label className={lab} htmlFor="n-so">Source</label><select id="n-so" className="field" value={f.source} onChange={e => set({ source: e.target.value })}>{SOURCES.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></div>
          </div>
          {type && f.adults + f.children > type.maxOccupancy * f.rooms && <p className="text-xs text-hotel-coral">{type.name} sleeps {type.maxOccupancy} per room.</p>}

          <div className="rounded-md bg-hotel-cream/60 p-3 text-sm" aria-live="polite">
            {!f.roomTypeId || !validDates ? <span className="text-hotel-warmGray">Choose a room type and valid dates to see availability and price.</span>
              : quote.isFetching ? <Skeleton className="h-10" />
              : quote.error ? <span className="text-hotel-coral">{apiError(quote.error)}</span>
              : q && (
                <div className="flex flex-wrap items-end justify-between gap-3 tabular-nums">
                  <div className="text-xs text-hotel-warmGray">
                    {q.nights} {q.nights === 1 ? 'night' : 'nights'} · room {money(q.subtotal)}{q.discount > 0 && ` · discount −${money(q.discount)}`} · service {money(q.fees)} · VAT {money(q.taxes)}
                    {free != null && <span className={free < f.rooms ? 'block font-medium text-hotel-coral' : 'block'}>{free} room{free === 1 ? '' : 's'} free for these dates</span>}
                  </div>
                  <span className="font-serif text-2xl text-hotel-deep">{money(q.total)}</span>
                </div>
              )}
          </div>

          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-hotel-deep">Guest</legend>
            {guest ? (
              <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm"><span>{fullName(guest)} · {guest.email}</span><button type="button" className="underline" onClick={() => setGuest(null)}>Change</button></div>
            ) : (
              <>
                <input aria-label="Find an existing guest" className="field" placeholder="Find an existing guest by name or email…" value={search} onChange={e => setSearch(e.target.value)} />
                {found.data && found.data.length > 0 && <ul className="mt-1 divide-y rounded-md border text-sm">{found.data.map(g => <li key={g.id}><button type="button" className="w-full px-3 py-2 text-left hover:bg-muted" onClick={() => setGuest(g)}>{fullName(g)} · {g.email}</button></li>)}</ul>}
                <p className="my-2 text-xs text-hotel-warmGray">Or add a new guest:</p>
                <div className="grid grid-cols-2 gap-3">
                  <input aria-label="First name" className="field" placeholder="First name" value={f.firstName} onChange={e => set({ firstName: e.target.value })} />
                  <input aria-label="Last name" className="field" placeholder="Last name" value={f.lastName} onChange={e => set({ lastName: e.target.value })} />
                  <input aria-label="Email" type="email" className="field" placeholder="Email" value={f.email} onChange={e => set({ email: e.target.value })} />
                  <input aria-label="Phone" type="tel" className="field" placeholder="Phone" value={f.phone} onChange={e => set({ phone: e.target.value })} />
                </div>
              </>
            )}
          </fieldset>

          <div className="grid gap-3 sm:grid-cols-3">
            <div><label className={lab} htmlFor="n-pc">Promo code</label><input id="n-pc" className="field uppercase" value={f.promotionCode} onChange={e => set({ promotionCode: e.target.value })} /></div>
            <div className="sm:col-span-2"><label className={lab} htmlFor="n-sr">Special requests</label><input id="n-sr" className="field" value={f.specialRequests} onChange={e => set({ specialRequests: e.target.value })} /></div>
          </div>
          {error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
          <div className="flex justify-end gap-2"><button type="button" className="btn-outline" onClick={() => onOpenChange(false)}>Cancel</button><button className="btn-primary" disabled={busy || Boolean(quote.error)}>{busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Create reservation</button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type Modal = 'payment' | 'charge' | 'checkin' | 'checkout' | 'extend' | 'dates' | 'cancel' | 'noshow' | 'assign' | 'move' | 'delete' | null;

function ReservationDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const can = useCan();
  const { save, act } = useOps();
  const rooms = useRooms();
  const [modal, setModal] = useState<Modal>(null);
  const [moveFrom, setMoveFrom] = useState('');
  const [note, setNote] = useState('');
  const { data, isLoading } = useQuery({ queryKey: ['reservations', 'detail', id], queryFn: () => reservationApi.getById(id!).then(r => r.data), enabled: Boolean(id) });
  const r = data?.reservation;
  const close = () => setModal(null);

  const edit = can('reservations', 'EDIT');
  const pay = can('payments', 'CREATE');
  const balance = Number(r?.balanceAmount ?? 0);
  const today = ymd();
  const preArrival = r && ['PENDING_PAYMENT', 'CONFIRMED'].includes(r.status);
  const inHouse = r?.status === 'CHECKED_IN';
  const arrivedDue = r && isoDay(r.checkInDate) <= today;
  const typeId = r?.roomAssignments?.[0]?.room?.roomTypeId;
  const roomOptions = rooms.filter(x => (!typeId || x.roomTypeId === typeId) && !r?.roomAssignments?.some((a: any) => a.roomId === x.id)).map(x => ({ value: x.id, label: `${x.number} · ${label(x.status)}` }));
  const cur = r?.currency ?? 'PHP';

  const paymentFields: Field[] = [
    { name: 'amount', label: 'Amount', type: 'number', required: true, min: 0.01, step: '0.01', half: true },
    { name: 'method', label: 'Method', type: 'select', options: METHODS, required: true, half: true },
    { name: 'type', label: 'Applies to', type: 'select', required: true, options: opts(['DOWN_PAYMENT', 'BALANCE_PAYMENT', 'FULL_PAYMENT']) },
    { name: 'gatewayRef', label: 'Reference no.', hint: 'Terminal slip, GCash or bank reference' },
  ];

  return (
    <>
      <Drawer open={Boolean(id)} onOpenChange={o => { if (!o) onClose(); }} title={r ? fullName(r.guest) : 'Loading…'} description={r && <span className="flex items-center gap-2 text-sm">{r.reference}<Status value={r.status} /></span>}>
        {isLoading || !r ? <Skeleton className="h-96" /> : (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap gap-2">
              {preArrival && edit && arrivedDue && <button className="btn-primary btn-sm" onClick={() => setModal('checkin')}>Check in</button>}
              {inHouse && edit && <button className="btn-primary btn-sm" onClick={() => setModal('checkout')}>Check out</button>}
              {pay && balance > 0 && !['CANCELLED', 'NO_SHOW'].includes(r.status) && <button className="btn-outline btn-sm" onClick={() => setModal('payment')}>Record payment</button>}
              {inHouse && pay && <button className="btn-outline btn-sm" onClick={() => setModal('charge')}>Add charge</button>}
              {r.status === 'PENDING_PAYMENT' && edit && <button className="btn-outline btn-sm" onClick={() => act(() => reservationApi.update(r.id, { status: 'CONFIRMED' }), 'Reservation confirmed')}>Confirm without deposit</button>}
              {inHouse && edit && <button className="btn-outline btn-sm" onClick={() => setModal('extend')}>Extend stay</button>}
              {preArrival && edit && <button className="btn-outline btn-sm" onClick={() => setModal('dates')}>Change dates</button>}
              {preArrival && edit && arrivedDue && <button className="btn-ghost btn-sm" onClick={() => setModal('noshow')}>No-show</button>}
              {preArrival && edit && <button className="btn-ghost btn-sm text-hotel-coral" onClick={() => setModal('cancel')}>Cancel</button>}
              {can('reservations', 'DELETE') && ['PENDING_PAYMENT', 'CANCELLED'].includes(r.status) && r.payments.length === 0 && <button className="btn-ghost btn-sm text-hotel-coral" onClick={() => setModal('delete')}>Delete</button>}
            </div>

            <Panel title="Stay">
              <dl className="grid grid-cols-2 gap-y-2">
                <div><dt className="text-xs text-hotel-warmGray">Arrive</dt><dd>{day(r.checkInDate)}</dd></div>
                <div><dt className="text-xs text-hotel-warmGray">Depart</dt><dd>{day(r.checkOutDate)}</dd></div>
                <div><dt className="text-xs text-hotel-warmGray">Party</dt><dd>{r.adults} adults{r.children ? `, ${r.children} children` : ''}</dd></div>
                <div><dt className="text-xs text-hotel-warmGray">Source</dt><dd>{label(r.source)}</dd></div>
                <div className="col-span-2"><dt className="text-xs text-hotel-warmGray">Guest</dt><dd>{r.guest?.email}{r.guest?.phone ? ` · ${r.guest.phone}` : ''}</dd></div>
                {r.specialRequests && <div className="col-span-2"><dt className="text-xs text-hotel-warmGray">Requests</dt><dd>{r.specialRequests}</dd></div>}
                {r.cancellationReason && <div className="col-span-2"><dt className="text-xs text-hotel-warmGray">Cancellation reason</dt><dd>{r.cancellationReason}</dd></div>}
              </dl>
            </Panel>

            <Panel title="Rooms" action={preArrival && edit ? <button className="text-xs underline" onClick={() => setModal('assign')}>Assign room</button> : undefined} flush>
              {r.roomAssignments.length === 0 ? <Empty title="No room assigned" /> : (
                <ul className="divide-y">
                  {r.roomAssignments.map((a: any) => (
                    <li key={a.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
                      <span><strong className="font-medium">Room {a.room.number}</strong> <span className="text-hotel-warmGray">{a.room.roomType?.name}</span></span>
                      <span className="flex items-center gap-2">
                        <Status value={a.room.status} />
                        {edit && (preArrival || (inHouse && !a.checkedOutAt)) && <button className="text-xs underline" onClick={() => { setMoveFrom(a.roomId); setModal('move'); }}>Move</button>}
                        {edit && preArrival && <button className="text-xs underline" onClick={() => act(() => reservationApi.unassignRoom(r.id, a.roomId), 'Room released')}>Release</button>}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Folio">
              <dl className="space-y-1 tabular-nums">
                {([['Room charges', r.subtotal], Number(r.discount) > 0 && ['Discount', -Number(r.discount)], ['Service charge', r.fees], ['VAT', r.taxes]].filter(Boolean) as [string, any][]).map(([k, v]) => <div key={k} className="flex justify-between text-hotel-warmGray"><dt>{k}</dt><dd>{money(v, cur)}</dd></div>)}
                {(() => { const extra = Number(r.total) - (Number(r.subtotal) - Number(r.discount) + Number(r.fees) + Number(r.taxes)); return extra > 0.009 ? <div className="flex justify-between text-hotel-warmGray"><dt>Food &amp; beverage</dt><dd>{money(extra, cur)}</dd></div> : null; })()}
                <div className="flex justify-between border-t pt-1.5 font-medium"><dt>Total</dt><dd>{money(r.total, cur)}</dd></div>
                <div className="flex justify-between text-emerald-700"><dt>Paid</dt><dd>{money(r.paidAmount, cur)}</dd></div>
                <div className="flex items-baseline justify-between"><dt className="font-medium">Balance</dt><dd className={`font-serif text-xl ${balance > 0 ? 'text-hotel-coral' : 'text-hotel-deep'}`}>{money(balance, cur)}</dd></div>
                {r.status === 'PENDING_PAYMENT' && data.downPayment > 0 && <p className="text-xs text-hotel-warmGray">Deposit of {money(data.downPayment, cur)} confirms this booking automatically.</p>}
              </dl>
              {r.payments.length > 0 && (
                <ul className="mt-3 divide-y border-t text-xs">
                  {r.payments.map((p: any) => <li key={p.id} className="flex items-center justify-between gap-2 py-2"><span>{label(p.type)} · {label(p.method)}<span className="block text-hotel-warmGray">{stamp(p.processedAt ?? p.createdAt)}</span></span><span className="flex items-center gap-2 tabular-nums">{money(p.amount, p.currency)}<Status value={p.status} /></span></li>)}
                </ul>
              )}
            </Panel>

            <Panel title="Internal notes">
              {r.internalNotes.length > 0 && <ul className="mb-3 space-y-2">{r.internalNotes.map((n: any) => <li key={n.id}><p>{n.content}</p><p className="text-xs text-hotel-warmGray">{fullName(n.user)} · {stamp(n.createdAt)}</p></li>)}</ul>}
              {edit && <form className="flex gap-2" onSubmit={async e => { e.preventDefault(); if (await act(() => reservationApi.addNote(r.id, { content: note }), 'Note added')) setNote(''); }}><input aria-label="Add a note" className="field" placeholder="Add a note for the team…" value={note} onChange={e => setNote(e.target.value)} /><button className="btn-outline" disabled={!note.trim()}>Add</button></form>}
            </Panel>
          </div>
        )}
      </Drawer>

      {r && <>
        <FormDialog open={modal === 'payment'} onOpenChange={close} title="Record payment" description={`Balance due: ${money(balance, cur)}`} fields={paymentFields} initial={{ amount: balance, method: 'CASH', type: 'BALANCE_PAYMENT' }} submitLabel="Record payment" onSubmit={v => save(paymentApi.create({ ...v, reservationId: r.id }), 'Payment recorded')} />
        <FormDialog open={modal === 'charge'} onOpenChange={close} title="Add charge" description="An incidental that the guest pays now." fields={[{ name: 'amount', label: 'Amount', type: 'number', required: true, min: 0.01, step: '0.01', half: true }, { name: 'method', label: 'Paid by', type: 'select', options: METHODS, required: true, half: true }, { name: 'description', label: 'What for', required: true, placeholder: 'Minibar, laundry, spa…' }]} submitLabel="Add charge" onSubmit={v => save(paymentApi.create({ ...v, reservationId: r.id, type: 'ADDITIONAL_CHARGES' }), 'Charge added')} />
        <FormDialog open={modal === 'checkin'} onOpenChange={close} title="Check in guest" description={r.roomAssignments.length ? `Room ${r.roomAssignments.map((a: any) => a.room.number).join(', ')}` : 'Assign a room first.'} fields={[{ name: 'idType', label: 'ID type', type: 'select', options: opts(['PASSPORT', 'DRIVERS_LICENSE', 'NATIONAL_ID', 'OTHER']), half: true }, { name: 'idNumber', label: 'ID number', half: true }, { name: 'idVerified', label: 'ID checked against the guest', type: 'switch' }, { name: 'depositAmount', label: 'Security deposit held', type: 'number', min: 0, step: '0.01' }, { name: 'notes', label: 'Notes', type: 'textarea' }]} submitLabel="Check in" onSubmit={v => save(reservationApi.checkIn(r.id, v), 'Guest checked in')} />
        <FormDialog open={modal === 'checkout'} onOpenChange={close} title="Check out guest" description={balance > 0 ? `${money(balance, cur)} must be settled before departure.` : 'The folio is fully settled.'} fields={balance > 0 ? [{ name: 'paymentMethod', label: 'Settle balance by', type: 'select', options: METHODS, required: true }, { name: 'notes', label: 'Notes', type: 'textarea' }] : [{ name: 'notes', label: 'Notes', type: 'textarea' }]} submitLabel={balance > 0 ? `Settle ${money(balance, cur)} and check out` : 'Check out'} onSubmit={v => save(reservationApi.checkOut(r.id, { ...v, settleBalance: balance > 0 }), 'Guest checked out')} />
        <FormDialog open={modal === 'extend'} onOpenChange={close} title="Extend stay" fields={[{ name: 'newCheckOutDate', label: 'New departure', type: 'date', required: true, min: undefined }]} initial={{ newCheckOutDate: isoDay(addDays(new Date(r.checkOutDate), 1)) }} submitLabel="Extend" onSubmit={v => save(reservationApi.extend(r.id, v), 'Stay extended')} />
        <FormDialog open={modal === 'dates'} onOpenChange={close} title="Change dates" description="The stay is repriced for the new dates." fields={[{ name: 'checkInDate', label: 'Arrive', type: 'date', required: true, half: true }, { name: 'checkOutDate', label: 'Depart', type: 'date', required: true, half: true }]} initial={{ checkInDate: isoDay(r.checkInDate), checkOutDate: isoDay(r.checkOutDate) }} onSubmit={v => save(reservationApi.update(r.id, v), 'Dates updated')} />
        <FormDialog open={modal === 'assign'} onOpenChange={close} title="Assign room" fields={[{ name: 'roomId', label: 'Room', type: 'select', options: roomOptions, required: true }]} submitLabel="Assign" onSubmit={v => save(reservationApi.assignRoom(r.id, v), 'Room assigned')} />
        <FormDialog open={modal === 'move'} onOpenChange={close} title="Move to another room" fields={[{ name: 'newRoomId', label: 'New room', type: 'select', options: roomOptions, required: true }]} submitLabel="Move" onSubmit={v => save(reservationApi.changeRoom(r.id, { ...v, currentRoomId: moveFrom }), 'Room changed')} />
        <FormDialog open={modal === 'cancel'} onOpenChange={close} title="Cancel reservation" description={Number(r.paidAmount) > 0 ? `${money(r.paidAmount, cur)} has been paid.` : undefined} fields={[{ name: 'reason', label: 'Reason', type: 'textarea', required: true }, ...(Number(r.paidAmount) > 0 ? [{ name: 'refundAmount', label: 'Refund amount', type: 'number', min: 0, max: Number(r.paidAmount), step: '0.01', hint: 'Leave empty to keep the payment' } as Field] : [])]} submitLabel="Cancel reservation" onSubmit={v => save(reservationApi.cancel(r.id, v), 'Reservation cancelled')} />
        <ConfirmDialog open={modal === 'noshow'} onOpenChange={close} danger title="Mark as no-show?" body="The room is released and this booking closes." confirmLabel="Mark no-show" onConfirm={() => save(reservationApi.update(r.id, { status: 'NO_SHOW' }), 'Marked as no-show')} />
        <ConfirmDialog open={modal === 'delete'} onOpenChange={close} danger title="Delete this reservation?" body="This permanently removes it. It cannot be undone." confirmLabel="Delete" onConfirm={async () => { await save(reservationApi.delete(r.id), 'Reservation deleted'); onClose(); }} />
      </>}
    </>
  );
}

export function Reservations() {
  const can = useCan();
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState(params.get('new') === '1');
  const [open, setOpen] = useState<string | null>(params.get('open'));
  const table = useTable('reservations', reservationApi.list, { search: '', status: params.get('status') ?? '', sortBy: 'createdAt', sortOrder: 'desc', ...(params.get('arrivals') ? { startDate: ymd(), endDate: ymd() } : {}) } as Record<string, string>);
  const stats = useQuery({ queryKey: ['reservations', 'stats'], queryFn: () => reservationApi.getStats().then(r => r.data) });

  useEffect(() => { if (params.toString()) setParams({}, { replace: true }); /* one-shot deep links */ }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const columns: Column<any>[] = [
    { header: 'Guest', cell: r => <><span className="font-medium">{fullName(r.guest)}</span><span className="block text-xs text-hotel-warmGray">{r.reference}</span></> },
    { header: 'Stay', cell: r => `${dayShort(r.checkInDate)} – ${dayShort(r.checkOutDate)}` },
    { header: 'Room', cell: r => r.roomAssignments?.map((a: any) => a.room?.number).join(', ') || '—' },
    { header: 'Source', cell: r => label(r.source) },
    { header: 'Status', cell: r => <Status value={r.status} /> },
    { header: 'Total', align: 'right', cell: r => <span className="tabular-nums">{money(r.total, r.currency)}</span> },
    { header: 'Balance', align: 'right', cell: r => <span className={`tabular-nums ${Number(r.balanceAmount) > 0 ? 'text-hotel-coral' : ''}`}>{money(r.balanceAmount, r.currency)}</span> },
  ];

  return (
    <>
      <PageHeader eyebrow="Front office" title="Reservations" actions={can('reservations', 'CREATE') ? <button className="btn-primary" onClick={() => setCreating(true)}><Plus className="h-4 w-4" aria-hidden />New reservation</button> : undefined} />
      {stats.data && (
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Arrivals today" value={stats.data.arrivalsToday} />
          <Stat label="Departures today" value={stats.data.departuresToday} />
          <Stat label="In house" value={stats.data.inHouse} />
          <Stat label="Outstanding balance" value={money(stats.data.outstandingBalance)} tone={stats.data.outstandingBalance > 0 ? 'alert' : undefined} />
        </div>
      )}
      <Toolbar>
        <SearchBox value={table.filters.search} onChange={v => table.setFilter('search', v)} placeholder="Guest, reference or room" />
        <FilterSelect name="Status" all="All statuses" value={table.filters.status} onChange={v => table.setFilter('status', v)} options={opts(STATUSES)} />
        <select className="field w-full sm:w-52" aria-label="Sort" value={`${table.filters.sortBy}:${table.filters.sortOrder}`} onChange={e => { const [a, b] = e.target.value.split(':'); table.setFilter('sortBy', a); table.setFilter('sortOrder', b); }}>
          <option value="createdAt:desc">Newest bookings first</option>
          <option value="checkInDate:asc">Arrival, soonest first</option>
          <option value="checkInDate:desc">Arrival, latest first</option>
          <option value="total:desc">Highest value first</option>
        </select>
      </Toolbar>
      <DataTable columns={columns} rows={table.data?.reservations} loading={table.isLoading} error={table.error} onRetry={() => table.refetch()} rowKey={r => r.id} onRowClick={r => setOpen(r.id)} pagination={table.data?.pagination} onPage={table.setPage} empty={<Empty title="No reservations match" hint="Try clearing the search or status filter." />} />
      <NewReservation open={creating} onOpenChange={setCreating} onCreated={setOpen} />
      <ReservationDrawer id={open} onClose={() => setOpen(null)} />
    </>
  );
}
