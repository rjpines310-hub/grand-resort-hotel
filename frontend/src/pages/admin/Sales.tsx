import { FormEvent, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Download, Loader2, Plus, Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Column, ConfirmDialog, DataTable, Empty, FilterSelect, opts, PageHeader, Panel, SearchBox, Skeleton, Status, Toolbar, useCan, useOps } from '@/components/admin/kit';
import { Drawer, useRoomTypeOptions, useTable } from '@/components/admin/data';
import { apiError, day, dayShort, downloadBlob, fullName, isoDay, label, money, stamp } from '@/lib/format';
import { inquiryApi, quotationApi } from '@/services/api';

type Line = { roomTypeId: string; quantity: number; nightlyRate: string; discount: string };

/** Build or revise a quotation. Blank nightly rates use the live rate calendar. */
function QuotationBuilder({ open, onOpenChange, inquiry, revise, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; inquiry?: any; revise?: any; onDone?: () => void }) {
  const { options } = useRoomTypeOptions();
  const [lines, setLines] = useState<Line[]>([]);
  const [meta, setMeta] = useState({ checkInDate: '', checkOutDate: '', validUntil: '', notes: '', terms: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const src = revise ?? inquiry;
    setMeta({ checkInDate: isoDay(src?.checkInDate), checkOutDate: isoDay(src?.checkOutDate), validUntil: '', notes: revise?.notes ?? '', terms: revise?.terms ?? '' });
    setLines(revise?.items?.map((i: any) => ({ roomTypeId: i.roomTypeId, quantity: i.quantity, nightlyRate: String(Number(i.nightlyRate ?? i.unitPrice ?? '')), discount: String(Number(i.discount ?? 0) || '') }))
      ?? [{ roomTypeId: inquiry?.preferredRoomTypeId ?? '', quantity: inquiry?.rooms ?? 1, nightlyRate: '', discount: '' }]);
    setError('');
  }, [open, inquiry, revise]);

  const edit = (i: number, p: Partial<Line>) => setLines(l => l.map((x, n) => (n === i ? { ...x, ...p } : x)));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (lines.some(l => !l.roomTypeId)) return setError('Choose a room type for every line.');
    setBusy(true); setError('');
    const items = lines.map(l => ({ roomTypeId: l.roomTypeId, quantity: Number(l.quantity), nightlyRate: l.nightlyRate === '' ? undefined : Number(l.nightlyRate), discount: l.discount === '' ? undefined : Number(l.discount) }));
    const body = { items, checkInDate: meta.checkInDate, checkOutDate: meta.checkOutDate, validUntil: meta.validUntil || undefined, notes: meta.notes || undefined, terms: meta.terms || undefined };
    try {
      if (revise) await quotationApi.revise(revise.id, body);
      else await quotationApi.create({ ...body, inquiryId: inquiry.id });
      toast.success(revise ? 'New version created' : 'Quotation created as a draft');
      onOpenChange(false);
      onDone?.();
    } catch (err) { setError(apiError(err)); } finally { setBusy(false); }
  };

  const lab = 'mb-1 block text-xs font-medium';
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle className="font-serif text-xl font-medium text-hotel-deep">{revise ? `Revise ${revise.reference}` : 'New quotation'}</DialogTitle><DialogDescription>{inquiry?.guestName ?? fullName(revise?.guest)}. VAT and service charge are added automatically.</DialogDescription></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div><label className={lab} htmlFor="q-in">Arrive</label><input id="q-in" required type="date" className="field" value={meta.checkInDate} onChange={e => setMeta({ ...meta, checkInDate: e.target.value })} /></div>
            <div><label className={lab} htmlFor="q-out">Depart</label><input id="q-out" required type="date" className="field" value={meta.checkOutDate} onChange={e => setMeta({ ...meta, checkOutDate: e.target.value })} /></div>
            <div className="col-span-2 sm:col-span-1"><label className={lab} htmlFor="q-val">Valid until</label><input id="q-val" type="date" className="field" value={meta.validUntil} onChange={e => setMeta({ ...meta, validUntil: e.target.value })} /></div>
          </div>
          <fieldset>
            <legend className="mb-2 text-sm font-semibold text-hotel-deep">Rooms</legend>
            <div className="space-y-2">
              {lines.map((l, i) => (
                <div key={i} className="grid grid-cols-[1fr_60px_32px] gap-2 sm:grid-cols-[1fr_60px_110px_100px_32px]">
                  <select aria-label="Room type" className="field" value={l.roomTypeId} onChange={e => edit(i, { roomTypeId: e.target.value })}><option value="">Room type…</option>{options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
                  <input aria-label="Quantity" type="number" min={1} className="field" value={l.quantity} onChange={e => edit(i, { quantity: +e.target.value })} />
                  <input aria-label="Nightly rate" type="number" min={0} className="field col-start-1 sm:col-start-auto" placeholder="Rate (auto)" value={l.nightlyRate} onChange={e => edit(i, { nightlyRate: e.target.value })} />
                  <input aria-label="Line discount" type="number" min={0} className="field" placeholder="Discount" value={l.discount} onChange={e => edit(i, { discount: e.target.value })} />
                  <button type="button" className="btn-ghost h-10 p-0" aria-label="Remove line" disabled={lines.length === 1} onClick={() => setLines(x => x.filter((_, n) => n !== i))}><Trash2 className="h-4 w-4" /></button>
                </div>
              ))}
            </div>
            <button type="button" className="btn-ghost btn-sm mt-2" onClick={() => setLines(x => [...x, { roomTypeId: '', quantity: 1, nightlyRate: '', discount: '' }])}><Plus className="h-3.5 w-3.5" aria-hidden />Add room line</button>
          </fieldset>
          <div><label className={lab} htmlFor="q-notes">Note to guest</label><textarea id="q-notes" className="field" rows={2} value={meta.notes} onChange={e => setMeta({ ...meta, notes: e.target.value })} /></div>
          <div><label className={lab} htmlFor="q-terms">Terms</label><textarea id="q-terms" className="field" rows={2} value={meta.terms} onChange={e => setMeta({ ...meta, terms: e.target.value })} /></div>
          {error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
          <div className="flex justify-end gap-2"><button type="button" className="btn-outline" onClick={() => onOpenChange(false)}>Cancel</button><button className="btn-primary" disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{revise ? 'Create new version' : 'Save draft'}</button></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const INQUIRY_STATUSES = ['NEW', 'IN_PROGRESS', 'QUOTED', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'CANCELLED'];

export function Inquiries() {
  const can = useCan();
  const { act } = useOps();
  const table = useTable('inquiries', inquiryApi.list, { search: '', status: '' });
  const [openId, setOpenId] = useState<string | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [note, setNote] = useState('');
  const [reply, setReply] = useState('');
  const { data } = useQuery({ queryKey: ['inquiries', 'detail', openId], queryFn: () => inquiryApi.getById(openId!).then(r => r.data.inquiry), enabled: Boolean(openId) });

  const columns: Column<any>[] = [
    { header: 'Guest', cell: r => <><span className="font-medium">{r.guestName}</span><span className="block text-xs text-hotel-warmGray">{r.guestEmail}</span></> },
    { header: 'Stay', cell: r => `${dayShort(r.checkInDate)} – ${dayShort(r.checkOutDate)}` },
    { header: 'Party', cell: r => `${r.adults + r.children} guests, ${r.rooms} room${r.rooms === 1 ? '' : 's'}` },
    { header: 'Room', cell: r => r.preferredRoomType?.name ?? 'No preference' },
    { header: 'Received', cell: r => stamp(r.createdAt) },
    { header: 'Status', cell: r => <Status value={r.status} /> },
  ];

  const canQuote = data && ['NEW', 'IN_PROGRESS', 'QUOTED'].includes(data.status) && can('quotations', 'CREATE');

  return (
    <>
      <PageHeader eyebrow="Sales" title="Inquiries" description="Requests from the website, ready to be turned into quotations." />
      <Toolbar>
        <SearchBox value={table.filters.search} onChange={v => table.setFilter('search', v)} placeholder="Name, email or reference" />
        <FilterSelect name="Status" all="All statuses" value={table.filters.status} onChange={v => table.setFilter('status', v)} options={opts(INQUIRY_STATUSES)} />
      </Toolbar>
      <DataTable columns={columns} rows={table.data?.inquiries} loading={table.isLoading} error={table.error} onRetry={() => table.refetch()} rowKey={r => r.id} onRowClick={r => setOpenId(r.id)} pagination={table.data?.pagination} onPage={table.setPage} empty={<Empty title="No inquiries match" />} />

      <Drawer open={Boolean(openId)} onOpenChange={o => { if (!o) setOpenId(null); }} title={data?.guestName ?? 'Loading…'} description={data && <span className="flex items-center gap-2 text-sm">{data.reference}<Status value={data.status} /></span>}>
        {!data ? <Skeleton className="h-80" /> : (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap gap-2">
              {canQuote && <button className="btn-primary btn-sm" onClick={() => setQuoting(true)}>Create quotation</button>}
              {['NEW', 'IN_PROGRESS'].includes(data.status) && can('inquiries', 'EDIT') && <button className="btn-ghost btn-sm text-hotel-coral" onClick={() => act(() => inquiryApi.update(data.id, { status: 'CANCELLED' }), 'Inquiry closed')}>Close inquiry</button>}
            </div>
            <Panel title="Request">
              <dl className="grid grid-cols-2 gap-y-2">
                <div><dt className="text-xs text-hotel-warmGray">Arrive</dt><dd>{day(data.checkInDate)}</dd></div>
                <div><dt className="text-xs text-hotel-warmGray">Depart</dt><dd>{day(data.checkOutDate)}</dd></div>
                <div><dt className="text-xs text-hotel-warmGray">Party</dt><dd>{data.adults} adults, {data.children} children</dd></div>
                <div><dt className="text-xs text-hotel-warmGray">Rooms</dt><dd>{data.rooms} × {data.preferredRoomType?.name ?? 'no preference'}</dd></div>
                <div className="col-span-2"><dt className="text-xs text-hotel-warmGray">Contact</dt><dd>{data.guestEmail}{data.guestPhone ? ` · ${data.guestPhone}` : ''}</dd></div>
                {data.specialRequests && <div className="col-span-2"><dt className="text-xs text-hotel-warmGray">Requests</dt><dd className="whitespace-pre-line">{data.specialRequests}</dd></div>}
              </dl>
            </Panel>
            {data.quotations?.length > 0 && <Panel title="Quotations" flush><ul className="divide-y">{data.quotations.map((q: any) => <li key={q.id} className="flex justify-between px-4 py-2.5"><span>{q.reference} · v{q.version}</span><span className="flex items-center gap-2 tabular-nums">{money(q.total, q.currency)}<Status value={q.status} /></span></li>)}</ul></Panel>}
            <Panel title="Conversation">
              {data.messages?.length > 0 && <ul className="mb-3 space-y-2">{data.messages.map((m: any) => <li key={m.id}><p className="whitespace-pre-line">{m.content}</p><p className="text-xs text-hotel-warmGray">{stamp(m.createdAt)}</p></li>)}</ul>}
              <form className="flex gap-2" onSubmit={async e => { e.preventDefault(); if (await act(() => inquiryApi.addMessage(data.id, { content: reply }), 'Message sent to guest')) setReply(''); }}><input aria-label="Reply to guest" className="field" placeholder="Reply to the guest by email…" value={reply} onChange={e => setReply(e.target.value)} /><button className="btn-outline" disabled={!reply.trim()}>Send</button></form>
            </Panel>
            <Panel title="Internal notes">
              {data.internalNotes?.length > 0 && <ul className="mb-3 space-y-2">{data.internalNotes.map((n: any) => <li key={n.id}><p>{n.content}</p><p className="text-xs text-hotel-warmGray">{fullName(n.user)} · {stamp(n.createdAt)}</p></li>)}</ul>}
              <form className="flex gap-2" onSubmit={async e => { e.preventDefault(); if (await act(() => inquiryApi.addNote(data.id, { content: note }), 'Note added')) setNote(''); }}><input aria-label="Internal note" className="field" placeholder="Visible to staff only…" value={note} onChange={e => setNote(e.target.value)} /><button className="btn-outline" disabled={!note.trim()}>Add</button></form>
            </Panel>
          </div>
        )}
      </Drawer>
      <QuotationBuilder open={quoting} onOpenChange={setQuoting} inquiry={data} onDone={() => { table.refetch(); setOpenId(null); }} />
    </>
  );
}

const QUOTE_STATUSES = ['DRAFT', 'SENT', 'VIEWED', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'REVISED'];

export function Quotations() {
  const can = useCan();
  const { act, save } = useOps();
  const table = useTable('quotations', quotationApi.list, { search: '', status: '' });
  const [openId, setOpenId] = useState<string | null>(null);
  const [revising, setRevising] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const { data } = useQuery({ queryKey: ['quotations', 'detail', openId], queryFn: () => quotationApi.getById(openId!).then(r => r.data.quotation), enabled: Boolean(openId) });

  const pdf = async () => {
    try { downloadBlob((await quotationApi.generatePDF(data.id)).data, `${data.reference}.pdf`); }
    catch (err) { toast.error(apiError(err)); }
  };

  const columns: Column<any>[] = [
    { header: 'Reference', cell: r => <><span className="font-medium">{r.reference}</span><span className="block text-xs text-hotel-warmGray">Version {r.version}</span></> },
    { header: 'Guest', cell: r => fullName(r.guest) },
    { header: 'Stay', cell: r => `${dayShort(r.checkInDate)} – ${dayShort(r.checkOutDate)}` },
    { header: 'Valid until', cell: r => day(r.validUntil) },
    { header: 'Status', cell: r => <Status value={r.status} /> },
    { header: 'Total', align: 'right', cell: r => <span className="tabular-nums">{money(r.total, r.currency)}</span> },
  ];

  const edit = can('quotations', 'EDIT');
  return (
    <>
      <PageHeader eyebrow="Sales" title="Quotations" description="Create new quotations from the Inquiries page." />
      <Toolbar>
        <SearchBox value={table.filters.search} onChange={v => table.setFilter('search', v)} placeholder="Reference or guest" />
        <FilterSelect name="Status" all="All statuses" value={table.filters.status} onChange={v => table.setFilter('status', v)} options={opts(QUOTE_STATUSES)} />
      </Toolbar>
      <DataTable columns={columns} rows={table.data?.quotations} loading={table.isLoading} error={table.error} onRetry={() => table.refetch()} rowKey={r => r.id} onRowClick={r => setOpenId(r.id)} pagination={table.data?.pagination} onPage={table.setPage} empty={<Empty title="No quotations match" />} />

      <Drawer open={Boolean(openId)} onOpenChange={o => { if (!o) setOpenId(null); }} title={data?.reference ?? 'Loading…'} description={data && <span className="flex items-center gap-2 text-sm">{fullName(data.guest)}<Status value={data.status} /></span>}>
        {!data ? <Skeleton className="h-80" /> : (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap gap-2">
              {edit && data.status === 'DRAFT' && <button className="btn-primary btn-sm" onClick={() => act(() => quotationApi.send(data.id), 'Quotation emailed to guest')}>Send to guest</button>}
              {edit && ['SENT', 'VIEWED'].includes(data.status) && <button className="btn-outline btn-sm" onClick={() => act(() => quotationApi.send(data.id), 'Quotation re-sent')}>Resend</button>}
              {edit && ['DRAFT', 'SENT', 'VIEWED', 'DECLINED', 'EXPIRED'].includes(data.status) && <button className="btn-outline btn-sm" onClick={() => setRevising(true)}>Revise</button>}
              <button className="btn-outline btn-sm" onClick={pdf}><Download className="h-3.5 w-3.5" aria-hidden />PDF</button>
              {can('quotations', 'DELETE') && data.status === 'DRAFT' && <button className="btn-ghost btn-sm text-hotel-coral" onClick={() => setDeleting(true)}>Delete</button>}
            </div>
            <Panel title={`${day(data.checkInDate)} to ${day(data.checkOutDate)}`} flush>
              <ul className="divide-y">{data.items.map((i: any) => <li key={i.id} className="flex justify-between px-4 py-2.5"><span>{i.quantity} × {i.roomType?.name}</span><span className="tabular-nums">{money(i.total, data.currency)}</span></li>)}</ul>
              <dl className="space-y-1 border-t px-4 py-3 tabular-nums">
                <div className="flex justify-between text-hotel-warmGray"><dt>Service charge</dt><dd>{money(data.fees, data.currency)}</dd></div>
                <div className="flex justify-between text-hotel-warmGray"><dt>VAT</dt><dd>{money(data.taxes, data.currency)}</dd></div>
                <div className="flex justify-between font-medium"><dt>Total</dt><dd>{money(data.total, data.currency)}</dd></div>
              </dl>
            </Panel>
            <dl className="grid grid-cols-2 gap-2 text-xs">
              <div><dt className="text-hotel-warmGray">Sent</dt><dd>{stamp(data.sentAt)}</dd></div>
              <div><dt className="text-hotel-warmGray">Viewed</dt><dd>{stamp(data.viewedAt)}</dd></div>
              <div><dt className="text-hotel-warmGray">Responded</dt><dd>{stamp(data.respondedAt)}</dd></div>
              <div><dt className="text-hotel-warmGray">Status</dt><dd>{label(data.status)}</dd></div>
            </dl>
          </div>
        )}
      </Drawer>
      {data && <QuotationBuilder open={revising} onOpenChange={setRevising} revise={data} onDone={() => { setOpenId(null); table.refetch(); }} />}
      {data && <ConfirmDialog open={deleting} onOpenChange={setDeleting} danger title="Delete this draft?" confirmLabel="Delete" onConfirm={async () => { await save(quotationApi.delete(data.id), 'Draft deleted'); setOpenId(null); }} />}
    </>
  );
}
