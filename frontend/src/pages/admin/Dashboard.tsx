import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { Empty, ErrorNote, Panel, PageHeader, Skeleton, Status, useCan } from '@/components/admin/kit';
import { BarList, Columns, Trend } from '@/components/admin/charts';
import { useAuth } from '@/contexts/AuthContext';
import { day, dayShort, fullName, label, money, moneyShort } from '@/lib/format';
import { dashboardApi } from '@/services/api';
import { cn } from '@/utils/cn';

function Change({ value }: { value?: number | null }) {
  if (value == null) return null;
  const up = value >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return <span className={cn('inline-flex items-center text-xs', up ? 'text-emerald-700' : 'text-hotel-coral')}><Icon className="h-3 w-3" aria-hidden />{Math.abs(value).toFixed(1)}%<span className="sr-only"> versus prior period</span></span>;
}

function Kpi({ name, value, change }: { name: string; value: string; change?: number | null }) {
  return (
    <div className="px-4 py-3 md:border-l md:first:border-l-0">
      <p className="text-xs text-hotel-warmGray">{name}</p>
      <p className="mt-0.5 flex items-baseline gap-2"><span className="font-serif text-2xl tabular-nums text-hotel-deep">{value}</span><Change value={change} /></p>
    </div>
  );
}

const STATUS_ORDER = [
  ['vacantReady', 'Ready', 'bg-emerald-500'], ['reserved', 'Reserved today', 'bg-sky-500'], ['occupied', 'Occupied', 'bg-[#B98A2F]'], ['dirty', 'Being cleaned', 'bg-amber-400'], ['outOfService', 'Out of service', 'bg-hotel-coral'],
] as const;

function GuestLine({ r, meta }: { r: any; meta: string }) {
  const room = r.roomAssignments?.map((a: any) => a.room?.number).filter(Boolean).join(', ');
  return (
    <li>
      <Link to={`/admin/reservations?open=${r.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-hotel-cream/50">
        <span className="min-w-0"><span className="block truncate text-sm font-medium">{fullName(r.guest)}</span><span className="block text-xs text-hotel-warmGray">{room ? `Room ${room}` : 'No room yet'} · {meta}</span></span>
        <Status value={r.status} />
      </Link>
    </li>
  );
}

export function Dashboard() {
  const { user } = useAuth();
  const can = useCan();
  const overview = useQuery({ queryKey: ['dashboard', 'overview'], queryFn: () => dashboardApi.getOverview().then(r => r.data.overview), refetchInterval: 60_000 });
  const arrivals = useQuery({ queryKey: ['dashboard', 'arrivals'], queryFn: () => dashboardApi.getArrivals().then(r => (r.data.arrivals as any[]).filter(a => ['PENDING_PAYMENT', 'CONFIRMED'].includes(a.status))) });
  const departures = useQuery({ queryKey: ['dashboard', 'departures'], queryFn: () => dashboardApi.getDepartures().then(r => (r.data.departures as any[]).filter(a => a.status === 'CHECKED_IN')) });
  const revenue = useQuery({ queryKey: ['dashboard', 'revenue'], queryFn: () => dashboardApi.getRevenue().then(r => r.data), enabled: can('reports') || can('dashboard') });
  const sources = useQuery({ queryKey: ['dashboard', 'sources'], queryFn: () => dashboardApi.getBookingSources().then(r => r.data.sources as any[]) });

  if (overview.error) return <ErrorNote error={overview.error} onRetry={() => overview.refetch()} />;
  const o = overview.data;
  const hour = new Date().getHours();

  return (
    <>
      <PageHeader
        eyebrow={o ? day(o.today) : undefined}
        title={`Good ${hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}, ${user?.firstName}`}
        actions={can('reservations', 'CREATE') ? <Link to="/admin/reservations?new=1" className="btn-primary">New reservation</Link> : undefined}
      />

      {!o ? <Skeleton className="h-64 rounded-lg" /> : (
        <div className="space-y-5">
          <section className="grid grid-cols-2 divide-y rounded-lg border bg-white md:grid-cols-5 md:divide-y-0" aria-label="Key figures, last 30 days">
            <Kpi name="Occupancy, 30 days" value={`${o.kpis.occupancy.toFixed(1)}%`} change={o.kpis.occupancyChange} />
            <Kpi name="ADR" value={moneyShort(o.kpis.adr)} change={o.kpis.adrChange} />
            <Kpi name="RevPAR" value={moneyShort(o.kpis.revpar)} change={o.kpis.revparChange} />
            <Kpi name="Collected, this month" value={moneyShort(o.finance.collectedMtd)} change={o.finance.collectedChange} />
            <Kpi name={`Outstanding, ${o.finance.outstandingCount} folios`} value={moneyShort(o.finance.outstanding)} />
          </section>

          <div className="grid gap-5 lg:grid-cols-3">
            <Panel title={`Arrivals (${o.frontDesk.arrivals})`} flush action={<Link className="text-xs underline" to="/admin/reservations?arrivals=1">All</Link>}>
              {arrivals.data?.length ? <ul className="max-h-72 divide-y overflow-y-auto">{arrivals.data.map(r => <GuestLine key={r.id} r={r} meta={`${r.adults + r.children} guests`} />)}</ul> : <Empty title="No more arrivals today" />}
            </Panel>
            <Panel title={`Departures (${o.frontDesk.departures})`} flush>
              {departures.data?.length ? <ul className="max-h-72 divide-y overflow-y-auto">{departures.data.map(r => <GuestLine key={r.id} r={r} meta={Number(r.balanceAmount) > 0 ? `${money(r.balanceAmount)} due` : 'Settled'} />)}</ul> : <Empty title="No more departures today" />}
            </Panel>
            <Panel title="Rooms right now" action={<Link className="text-xs underline" to="/admin/rooms">Board</Link>}>
              <p className="font-serif text-3xl tabular-nums text-hotel-deep">{o.rooms.occupancyToday.toFixed(0)}%<span className="ml-2 font-sans text-xs text-hotel-warmGray">occupied of {o.rooms.sellable} sellable</span></p>
              <div className="mt-3 flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden>
                {STATUS_ORDER.map(([k, , c]) => o.rooms[k] > 0 && <div key={k} className={c} style={{ flex: o.rooms[k] }} />)}
              </div>
              <ul className="mt-3 space-y-1.5 text-sm">
                {STATUS_ORDER.map(([k, name, c]) => <li key={k} className="flex items-center justify-between"><span className="flex items-center gap-2"><span className={cn('h-2 w-2 rounded-full', c)} aria-hidden />{name}</span><span className="tabular-nums">{o.rooms[k]}</span></li>)}
              </ul>
            </Panel>
          </div>

          <div className="grid gap-5 lg:grid-cols-5">
            <Panel title="On-the-books occupancy, next 14 days" className="lg:col-span-3">
              <Columns name="Occupancy" data={o.forecast} x="date" y="occupancy" format={v => `${v.toFixed(0)}%`} />
            </Panel>
            <Panel title="Needs attention" className="lg:col-span-2" flush>
              <ul className="divide-y text-sm">
                {[
                  ['Awaiting deposit', o.frontDesk.pendingPayment, '/admin/reservations?status=PENDING_PAYMENT'],
                  ['New inquiries', o.sales.newInquiries, '/admin/inquiries'],
                  ['Open quotations', o.sales.openQuotations, '/admin/quotations'],
                  ['Housekeeping tasks open', Object.values(o.housekeeping as Record<string, number>).reduce((a, b) => a + b, 0), '/admin/housekeeping'],
                  ['Maintenance jobs open', Object.values(o.maintenance as Record<string, number>).reduce((a, b) => a + b, 0), '/admin/maintenance'],
                ].map(([name, n, to]) => (
                  <li key={name as string}><Link to={to as string} className="flex justify-between px-4 py-2.5 hover:bg-hotel-cream/50"><span>{name}</span><span className="font-medium tabular-nums">{n}</span></Link></li>
                ))}
              </ul>
            </Panel>
          </div>

          <div className="grid gap-5 lg:grid-cols-5">
            <Panel title="Room revenue, last 30 days" className="lg:col-span-3">
              {revenue.data ? <Trend name="Room revenue" data={revenue.data.revenue} x="date" y="roomRevenue" format={v => money(Math.round(v))} axis={v => moneyShort(v)} /> : <Skeleton className="h-56" />}
            </Panel>
            <Panel title="Bookings by source" className="lg:col-span-2">
              <BarList rows={(sources.data ?? []).map(s => ({ label: label(s.source), value: s.count }))} format={v => String(v)} />
            </Panel>
          </div>

          <Panel title="Latest bookings" flush>
            <ul className="divide-y">
              {o.recentReservations.map((r: any) => (
                <li key={r.id}>
                  <Link to={`/admin/reservations?open=${r.id}`} className="grid grid-cols-2 items-center gap-2 px-4 py-2.5 text-sm hover:bg-hotel-cream/50 md:grid-cols-5">
                    <span className="font-medium">{fullName(r.guest)}</span>
                    <span className="text-hotel-warmGray">{r.reference}</span>
                    <span className="text-hotel-warmGray">{dayShort(r.checkInDate)} – {dayShort(r.checkOutDate)}</span>
                    <span className="tabular-nums">{money(r.total, r.currency)}</span>
                    <span className="md:text-right"><Status value={r.status} /></span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      )}
    </>
  );
}
