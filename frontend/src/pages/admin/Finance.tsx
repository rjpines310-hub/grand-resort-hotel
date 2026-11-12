import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Download } from 'lucide-react';
import { Column, ConfirmDialog, DataTable, Empty, FilterSelect, FormDialog, opts, PageHeader, SearchBox, Stat, Status, Toolbar, useCan, useOps } from '@/components/admin/kit';
import { useTable } from '@/components/admin/data';
import { apiError, day, downloadBlob, fullName, label, money, stamp } from '@/lib/format';
import { invoiceApi, paymentApi } from '@/services/api';

export function Payments() {
  const can = useCan();
  const { save, act } = useOps();
  const table = useTable('payments', paymentApi.list, { search: '', status: '', method: '' });
  const stats = useQuery({ queryKey: ['payments', 'stats'], queryFn: () => paymentApi.getStats().then(r => r.data) });
  const [refunding, setRefunding] = useState<any>(null);
  const [failing, setFailing] = useState<any>(null);

  const refunded = (p: any) => (p.refunds ?? []).reduce((s: number, r: any) => s + Number(r.amount), 0);
  const edit = can('payments', 'EDIT');

  const columns: Column<any>[] = [
    { header: 'Guest', cell: p => <><span className="font-medium">{fullName(p.reservation?.guest)}</span><span className="block text-xs text-hotel-warmGray">{p.reservation?.reference}</span></> },
    { header: 'Type', cell: p => label(p.type) },
    { header: 'Method', cell: p => <>{label(p.method)}{p.gatewayRef && <span className="block text-xs text-hotel-warmGray">{p.gatewayRef}</span>}</> },
    { header: 'Date', cell: p => stamp(p.processedAt ?? p.createdAt) },
    { header: 'Status', cell: p => <Status value={p.status} /> },
    { header: 'Amount', align: 'right', cell: p => <span className="tabular-nums">{money(p.amount, p.currency)}{refunded(p) > 0 && <span className="block text-xs text-hotel-coral">−{money(refunded(p), p.currency)} refunded</span>}</span> },
    { header: ' ', align: 'right', cell: p => edit ? (
      <span className="flex justify-end gap-3 whitespace-nowrap text-xs">
        {['PENDING', 'PROCESSING'].includes(p.status) && <button className="underline" onClick={() => act(() => paymentApi.complete(p.id, {}), 'Payment completed')}>Complete</button>}
        {['PENDING', 'PROCESSING'].includes(p.status) && <button className="underline" onClick={() => setFailing(p)}>Fail</button>}
        {p.status === 'COMPLETED' && refunded(p) < Number(p.amount) && <button className="underline" onClick={() => setRefunding(p)}>Refund</button>}
      </span>
    ) : null },
  ];
  const s = stats.data;

  return (
    <>
      <PageHeader eyebrow="Finance" title="Payments" description="Record new payments from a reservation’s folio." />
      {s && (
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Collected" value={money(s.totalAmount)} hint={`${s.totalCount} payments`} />
          <Stat label="Refunded" value={money(s.refundedAmount)} hint={`${s.refundCount} refunds`} />
          <Stat label="Net" value={money(s.netAmount)} />
          <Stat label="Outstanding on folios" value={money(s.outstandingBalance)} tone={s.outstandingBalance > 0 ? 'alert' : undefined} />
        </div>
      )}
      <Toolbar>
        <SearchBox value={table.filters.search} onChange={v => table.setFilter('search', v)} placeholder="Guest or reference" />
        <FilterSelect name="Status" all="All statuses" value={table.filters.status} onChange={v => table.setFilter('status', v)} options={opts(['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED'])} />
        <FilterSelect name="Method" all="All methods" value={table.filters.method} onChange={v => table.setFilter('method', v)} options={opts(['CASH', 'CARD', 'GCASH', 'MAYA', 'BANK_TRANSFER', 'ONLINE', 'OTHER'])} />
      </Toolbar>
      <DataTable columns={columns} rows={table.data?.payments} loading={table.isLoading} error={table.error} onRetry={() => table.refetch()} rowKey={p => p.id} pagination={table.data?.pagination} onPage={table.setPage} empty={<Empty title="No payments match" />} />
      <FormDialog open={Boolean(refunding)} onOpenChange={() => setRefunding(null)} title="Refund payment" description={refunding ? `Up to ${money(Number(refunding.amount) - refunded(refunding), refunding.currency)} can be refunded.` : undefined} initial={refunding ? { amount: Number(refunding.amount) - refunded(refunding) } : undefined} fields={[{ name: 'amount', label: 'Amount', type: 'number', min: 0.01, step: '0.01', required: true }, { name: 'reason', label: 'Reason', type: 'textarea', required: true }]} submitLabel="Issue refund" onSubmit={v => save(paymentApi.refund(refunding.id, v), 'Refund issued')} />
      <ConfirmDialog open={Boolean(failing)} onOpenChange={() => setFailing(null)} danger title="Mark payment as failed?" reason="Reason" confirmLabel="Mark failed" onConfirm={reason => save(paymentApi.fail(failing.id, { reason }), 'Marked as failed')} />
    </>
  );
}

export function Invoices() {
  const can = useCan();
  const { save, act } = useOps();
  const table = useTable('invoices', invoiceApi.list, { status: '' });
  const [voiding, setVoiding] = useState<any>(null);
  const edit = can('invoices', 'EDIT');

  const pdf = async (i: any) => {
    try { downloadBlob((await invoiceApi.generatePDF(i.id)).data, `${i.reference}.pdf`); }
    catch (err) { toast.error(apiError(err)); }
  };

  const columns: Column<any>[] = [
    { header: 'Invoice', cell: i => <><span className="font-medium">{i.reference}</span><span className="block text-xs text-hotel-warmGray">{label(i.type)}</span></> },
    { header: 'Guest', cell: i => <>{fullName(i.reservation?.guest)}<span className="block text-xs text-hotel-warmGray">{i.reservation?.reference}</span></> },
    { header: 'Issued', cell: i => day(i.issuedAt) },
    { header: 'Status', cell: i => <Status value={i.status} /> },
    { header: 'Total', align: 'right', cell: i => <span className="tabular-nums">{money(i.total, i.currency)}</span> },
    { header: ' ', align: 'right', cell: i => (
      <span className="flex justify-end gap-3 whitespace-nowrap text-xs">
        <button className="inline-flex items-center gap-1 underline" onClick={() => pdf(i)}><Download className="h-3 w-3" aria-hidden />PDF</button>
        {edit && i.status === 'DRAFT' && <button className="underline" onClick={() => act(() => invoiceApi.issue(i.id), 'Invoice issued')}>Issue</button>}
        {edit && ['DRAFT', 'ISSUED'].includes(i.status) && <button className="underline" onClick={() => setVoiding(i)}>Void</button>}
      </span>
    ) },
  ];

  return (
    <>
      <PageHeader eyebrow="Finance" title="Invoices" description="A final invoice is produced automatically at check-out." />
      <Toolbar><FilterSelect name="Status" all="All statuses" value={table.filters.status} onChange={v => table.setFilter('status', v)} options={opts(['DRAFT', 'ISSUED', 'PARTIAL', 'PAID', 'VOID'])} /></Toolbar>
      <DataTable columns={columns} rows={table.data?.invoices} loading={table.isLoading} error={table.error} onRetry={() => table.refetch()} rowKey={i => i.id} pagination={table.data?.pagination} onPage={table.setPage} empty={<Empty title="No invoices match" />} />
      <ConfirmDialog open={Boolean(voiding)} onOpenChange={() => setVoiding(null)} danger title={`Void ${voiding?.reference}?`} body="A voided invoice stays on record but no longer counts." reason="Reason" confirmLabel="Void invoice" onConfirm={reason => save(invoiceApi.void(voiding.id, { reason }), 'Invoice voided')} />
    </>
  );
}
