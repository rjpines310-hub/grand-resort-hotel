import { ReactNode, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { Empty, ErrorNote, PageHeader, Panel, Skeleton, Stat } from '@/components/admin/kit';
import { BarList, Columns, Trend } from '@/components/admin/charts';
import { addDays, day, fullName, label, money, moneyShort, ymd } from '@/lib/format';
import { reportApi } from '@/services/api';
import { cn } from '@/utils/cn';

const pct = (v: number) => `${Number(v ?? 0).toFixed(1)}%`;
const num = (v: number) => Number(v ?? 0).toLocaleString('en-PH');
const entries = (o?: Record<string, number>) => Object.entries(o ?? {}).map(([k, v]) => ({ label: label(k), value: v as number })).sort((a, b) => b.value - a.value);

function exportCsv(name: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const heads = Object.keys(rows[0]);
  const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [heads.map(cell).join(','), ...rows.map(r => heads.map(h => cell(r[h])).join(','))].join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  link.download = `${name}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function Tiles({ children }: { children: ReactNode }) { return <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{children}</div>; }

function Table({ heads, rows }: { heads: string[]; rows: ReactNode[][] }) {
  if (!rows.length) return <Empty title="Nothing to show for this period" />;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr className="border-b text-left text-xs text-hotel-warmGray">{heads.map((h, i) => <th key={h} scope="col" className={cn('px-4 py-2 font-medium', i > 0 && 'text-right')}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, n) => <tr key={n} className="border-b last:border-0">{r.map((c, i) => <td key={i} className={cn('px-4 py-2', i > 0 && 'text-right tabular-nums')}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function useReport(name: string, fetcher: (p: any) => Promise<any>, range: { startDate: string; endDate: string }) {
  return useQuery({ queryKey: ['reports', name, range], queryFn: () => fetcher(range).then(r => r.data.report) });
}

type RangeProps = { range: { startDate: string; endDate: string } };
function Frame({ q, children }: { q: any; children: (d: any) => ReactNode }) {
  if (q.error) return <ErrorNote error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data) return <Skeleton className="h-96 rounded-lg" />;
  return <div className="space-y-5">{children(q.data)}</div>;
}

function Revenue({ range }: RangeProps) {
  const q = useReport('revenue', reportApi.getRevenueReport, range);
  return <Frame q={q}>{r => <>
    <Tiles>
      <Stat label="Collected" value={money(r.totals.collected)} />
      <Stat label="Refunded" value={money(r.totals.refunded)} />
      <Stat label="Net revenue" value={money(r.totals.net)} />
      <Stat label="Transactions" value={num(r.totals.transactions)} />
    </Tiles>
    <Panel title="Net revenue" action={<button className="btn-ghost btn-sm" onClick={() => exportCsv('revenue', r.series)}><Download className="h-3.5 w-3.5" aria-hidden />CSV</button>}>
      <Columns name="Net revenue" data={r.series} x="period" y="net" format={v => money(Math.round(v))} axis={v => moneyShort(v)} height={260} />
    </Panel>
    <div className="grid gap-5 md:grid-cols-2">
      <Panel title="By payment method"><BarList rows={r.byMethod.map((m: any) => ({ label: label(m.method), value: m.amount }))} /></Panel>
      <Panel title="By booking source"><BarList rows={r.bySource.map((m: any) => ({ label: label(m.source), value: m.amount }))} /></Panel>
    </div>
  </>}</Frame>;
}

function Occupancy({ range }: RangeProps) {
  const q = useReport('occupancy', reportApi.getOccupancyReport, range);
  return <Frame q={q}>{r => <>
    <Tiles>
      <Stat label="Occupancy" value={pct(r.totals.occupancy)} hint={`${num(r.totals.roomNightsSold)} of ${num(r.totals.roomNightsAvailable)} room nights`} />
      <Stat label="ADR" value={money(r.totals.adr)} />
      <Stat label="RevPAR" value={money(r.totals.revpar)} />
      <Stat label="Room revenue" value={money(r.totals.roomRevenue)} />
    </Tiles>
    <Panel title="Occupancy" action={<button className="btn-ghost btn-sm" onClick={() => exportCsv('occupancy', r.series)}><Download className="h-3.5 w-3.5" aria-hidden />CSV</button>}><Trend name="Occupancy" data={r.series} x="date" y="occupancy" format={pct} axis={v => `${v}%`} height={240} /></Panel>
    <Panel title="ADR"><Trend name="ADR" data={r.series} x="date" y="adr" format={v => money(Math.round(v))} axis={v => moneyShort(v)} height={200} /></Panel>
    <Panel title="By room type" flush><Table heads={['Room type', 'Rooms', 'Nights sold', 'Occupancy', 'ADR', 'Revenue']} rows={r.byRoomType.map((t: any) => [t.name, t.rooms, num(t.roomNightsSold), pct(t.occupancy), money(t.adr), money(t.revenue)])} /></Panel>
  </>}</Frame>;
}

function Bookings({ range }: RangeProps) {
  const q = useReport('reservations', reportApi.getReservationReport, range);
  const c = useReport('cancellations', reportApi.getCancellationReport, range);
  return <Frame q={q}>{r => <>
    <Tiles>
      <Stat label="Bookings" value={num(r.total)} hint={money(r.bookedValue)} />
      <Stat label="Average lead time" value={`${Number(r.averageLeadTimeDays).toFixed(0)} days`} />
      <Stat label="Average stay" value={`${Number(r.averageLengthOfStay).toFixed(1)} nights`} />
      <Stat label="Cancellation rate" value={c.data ? pct(c.data.cancellationRate) : '…'} hint={c.data ? `${money(c.data.lostRevenue)} lost, ${c.data.noShows} no-shows` : undefined} />
    </Tiles>
    <div className="grid gap-5 md:grid-cols-2">
      <Panel title="By source"><BarList rows={r.bySource.map((s: any) => ({ label: label(s.source), value: s.count }))} format={num} /></Panel>
      <Panel title="By status"><BarList rows={entries(r.byStatus)} format={num} /></Panel>
    </div>
    {c.data && <Panel title="Cancellation reasons"><BarList rows={c.data.reasons.map((x: any) => ({ label: x.reason, value: x.count }))} format={num} /></Panel>}
  </>}</Frame>;
}

function Receivables({ range }: RangeProps) {
  const q = useReport('outstanding', reportApi.getOutstandingReport, range);
  return <Frame q={q}>{r => <>
    <Tiles><Stat label="Total outstanding" value={money(r.totalOutstanding)} tone={r.totalOutstanding > 0 ? 'alert' : undefined} /><Stat label="Open folios" value={num(r.count)} /></Tiles>
    <Panel title="Open folios" flush action={<button className="btn-ghost btn-sm" onClick={() => exportCsv('outstanding', r.reservations.map((x: any) => ({ reference: x.reference, guest: fullName(x.guest), checkIn: x.checkInDate, status: x.status, total: x.total, balance: x.balanceAmount })))}><Download className="h-3.5 w-3.5" aria-hidden />CSV</button>}>
      <Table heads={['Guest', 'Reference', 'Arrival', 'Total', 'Balance']} rows={r.reservations.map((x: any) => [fullName(x.guest), x.reference, day(x.checkInDate), money(x.total), money(x.balanceAmount)])} />
    </Panel>
  </>}</Frame>;
}

function GuestsReport({ range }: RangeProps) {
  const q = useReport('guests', reportApi.getGuestReport, range);
  return <Frame q={q}>{r => <>
    <Tiles><Stat label="Guest profiles" value={num(r.total)} /><Stat label="New this period" value={num(r.newGuests)} /><Stat label="Repeat guests" value={pct(r.repeatGuestRate)} /></Tiles>
    <div className="grid gap-5 md:grid-cols-2">
      <Panel title="By country"><BarList rows={(Array.isArray(r.byCountry) ? r.byCountry.map((c: any) => ({ label: c.country ?? 'Unknown', value: c.count })) : entries(r.byCountry)).slice(0, 8)} format={num} /></Panel>
      <Panel title="By classification"><BarList rows={Array.isArray(r.byClassification) ? r.byClassification.map((c: any) => ({ label: label(c.classification), value: c.count })) : entries(r.byClassification)} format={num} /></Panel>
    </div>
    <Panel title="Top spenders" flush><Table heads={['Guest', 'Spent']} rows={r.topSpenders.map((g: any) => [g.name ?? fullName(g), money(g.totalSpent ?? g.spent ?? 0)])} /></Panel>
  </>}</Frame>;
}

function Operations({ range }: RangeProps) {
  const h = useReport('housekeeping', reportApi.getHousekeepingReport, range);
  const m = useReport('maintenance', reportApi.getMaintenanceReport, range);
  const i = useReport('inventory', reportApi.getInventoryReport, range);
  return (
    <div className="space-y-5">
      <Frame q={h}>{r => <>
        <Tiles><Stat label="Rooms cleaned" value={num(r.total)} /><Stat label="Average clean" value={`${Number(r.averageCleanMinutes ?? 0).toFixed(0)} min`} /><Stat label="Inspection pass rate" value={pct(r.inspectionPassRate)} /></Tiles>
        <Panel title="Attendants" flush><Table heads={['Name', 'Completed', 'Average minutes']} rows={r.staff.map((s: any) => [s.name, s.completed, Number(s.averageMinutes ?? 0).toFixed(0)])} /></Panel>
      </>}</Frame>
      <Frame q={m}>{r => <>
        <Tiles><Stat label="Jobs" value={num(r.total)} /><Stat label="Open now" value={num(r.openNow)} /><Stat label="Actual cost" value={money(r.actualCost)} /><Stat label="Estimated" value={money(r.estimatedCost)} /></Tiles>
        <Panel title="Cost by category"><BarList rows={r.byCategory.map((c: any) => ({ label: label(c.category), value: c.cost }))} /></Panel>
      </>}</Frame>
      <Frame q={i}>{r => <>
        <Tiles><Stat label="Stock value" value={money(r.stockValue)} /><Stat label="Items" value={num(r.totalItems)} /><Stat label="Low stock" value={num(r.lowStockCount)} tone={r.lowStockCount ? 'alert' : undefined} /><Stat label="Out of stock" value={num(r.outOfStockCount)} tone={r.outOfStockCount ? 'alert' : undefined} /></Tiles>
        <Panel title="Reorder list" flush><Table heads={['Item', 'In stock', 'Reorder at', 'Unit cost']} rows={r.lowStock.map((x: any) => [x.name, `${Number(x.currentStock)} ${x.unit}`, Number(x.reorderPoint), money(x.costPrice)])} /></Panel>
      </>}</Frame>
    </div>
  );
}

const TABS = [['Revenue', Revenue], ['Occupancy', Occupancy], ['Bookings', Bookings], ['Receivables', Receivables], ['Guests', GuestsReport], ['Operations', Operations]] as const;
const PRESETS = [['7 days', 7], ['30 days', 30], ['90 days', 90], ['Year', 365]] as const;

export function Reports() {
  const today = new Date();
  const [tab, setTab] = useState(0);
  const [range, setRange] = useState({ startDate: ymd(addDays(today, -29)), endDate: ymd(today) });
  const Active = TABS[tab][1];
  const invalid = range.endDate < range.startDate;

  return (
    <>
      <PageHeader eyebrow="Finance" title="Reports" actions={
        <div className="flex flex-wrap items-center gap-2">
          {PRESETS.map(([n, d]) => <button key={n} className="btn-ghost btn-sm" onClick={() => setRange({ startDate: ymd(addDays(new Date(), -(d - 1))), endDate: ymd() })}>{n}</button>)}
          <input aria-label="From" type="date" className="field w-36" value={range.startDate} onChange={e => setRange(r => ({ ...r, startDate: e.target.value }))} />
          <input aria-label="To" type="date" className="field w-36" value={range.endDate} onChange={e => setRange(r => ({ ...r, endDate: e.target.value }))} />
        </div>
      } />
      <div role="tablist" className="mb-5 flex gap-1 overflow-x-auto border-b">
        {TABS.map(([n], i) => <button key={n} role="tab" aria-selected={tab === i} onClick={() => setTab(i)} className={cn('-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm', tab === i ? 'border-hotel-gold font-medium text-hotel-deep' : 'border-transparent text-hotel-warmGray')}>{n}</button>)}
      </div>
      {invalid ? <p className="text-sm text-hotel-coral">The end date is before the start date.</p> : <Active range={range} />}
    </>
  );
}
