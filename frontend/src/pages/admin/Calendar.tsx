import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ErrorNote, PageHeader, Skeleton } from '@/components/admin/kit';
import { addDays, ymd } from '@/lib/format';
import { reservationApi } from '@/services/api';
import { cn } from '@/utils/cn';

const DAYS = 21;
const DAY_MS = 86_400_000;
const CELL = 44;

const BAR: Record<string, string> = {
  PENDING_PAYMENT: 'bg-amber-100 text-amber-900 ring-amber-300',
  CONFIRMED: 'bg-sky-100 text-sky-900 ring-sky-300',
  CHECKED_IN: 'bg-hotel-forest text-hotel-ivory ring-hotel-deep',
  CHECKED_OUT: 'bg-stone-200 text-stone-700 ring-stone-300',
};

const utc = (s: string) => new Date(`${s}T00:00:00Z`).getTime();

/** The room rack: rooms down the side, nights across the top. */
export function Calendar() {
  const [start, setStart] = useState(() => ymd(addDays(new Date(), -2)));
  const end = ymd(addDays(new Date(`${start}T12:00:00`), DAYS));
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['reservations', 'calendar', start, end], queryFn: () => reservationApi.getCalendar({ startDate: start, endDate: end }).then(r => r.data.calendar as any[]) });

  const days = useMemo(() => Array.from({ length: DAYS }, (_, i) => new Date(utc(start) + i * DAY_MS)), [start]);
  const today = ymd();
  const shift = (n: number) => setStart(s => ymd(addDays(new Date(`${s}T12:00:00`), n)));

  const place = (from: string, to: string) => {
    const a = (new Date(from).getTime() - utc(start)) / DAY_MS;
    const b = (new Date(to).getTime() - utc(start)) / DAY_MS;
    const left = Math.max(a, 0);
    const right = Math.min(b, DAYS);
    return right > left ? { left: left * CELL + 2, width: (right - left) * CELL - 4 } : null;
  };

  return (
    <>
      <PageHeader eyebrow="Front office" title="Room rack" description="Every room across the next three weeks. Select a booking to open its folio." actions={
        <div className="flex items-center gap-1">
          <button className="btn-outline btn-sm" aria-label="Back one week" onClick={() => shift(-7)}><ChevronLeft className="h-4 w-4" /></button>
          <button className="btn-outline btn-sm" onClick={() => setStart(ymd(addDays(new Date(), -2)))}>Today</button>
          <button className="btn-outline btn-sm" aria-label="Forward one week" onClick={() => shift(7)}><ChevronRight className="h-4 w-4" /></button>
        </div>
      } />
      <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-hotel-warmGray">
        {[['Awaiting deposit', BAR.PENDING_PAYMENT], ['Confirmed', BAR.CONFIRMED], ['In house', BAR.CHECKED_IN], ['Departed', BAR.CHECKED_OUT], ['Blocked', 'bg-red-100 ring-red-300']].map(([n, c]) => <li key={n} className="flex items-center gap-1.5"><span className={cn('h-3 w-5 rounded-sm ring-1 ring-inset', c)} aria-hidden />{n}</li>)}
      </ul>
      {error ? <ErrorNote error={error} onRetry={() => refetch()} /> : isLoading ? <Skeleton className="h-[60vh] rounded-lg" /> : (
        <div className="overflow-x-auto rounded-lg border bg-white">
          <div style={{ width: 132 + CELL * DAYS }}>
            <div className="sticky top-0 z-20 flex border-b bg-hotel-cream/80">
              <div className="sticky left-0 z-30 w-[132px] flex-none border-r bg-hotel-cream px-3 py-2 text-xs font-semibold text-hotel-warmGray">Room</div>
              {days.map(d => {
                const iso = d.toISOString().slice(0, 10);
                const weekend = [5, 6].includes(d.getUTCDay());
                return (
                  <div key={iso} style={{ width: CELL }} className={cn('flex-none border-r py-1 text-center text-[0.68rem] leading-tight', weekend && 'bg-hotel-sand/60', iso === today && 'bg-hotel-goldSoft/40 font-semibold')}>
                    <span className="block text-hotel-warmGray">{d.toLocaleDateString('en', { weekday: 'narrow', timeZone: 'UTC' })}</span>
                    <span className="block tabular-nums">{d.getUTCDate()}</span>
                  </div>
                );
              })}
            </div>
            {data?.map(row => (
              <div key={row.room.id} className="relative flex h-10 border-b last:border-b-0">
                <div className="sticky left-0 z-10 flex w-[132px] flex-none flex-col justify-center border-r bg-white px-3 leading-tight">
                  <span className="text-sm font-medium">{row.room.number}</span>
                  <span className="truncate text-[0.68rem] text-hotel-warmGray">{row.room.roomType}</span>
                </div>
                <div className="relative flex-1">
                  <div className="absolute inset-0 flex">{days.map(d => <div key={d.toISOString()} style={{ width: CELL }} className={cn('flex-none border-r border-border/50', d.toISOString().slice(0, 10) === today && 'bg-hotel-goldSoft/15')} />)}</div>
                  {row.blocks.map((b: any) => {
                    const pos = place(b.startDate, b.endDate);
                    return pos && <div key={b.id} title={b.reason} className="absolute top-1 h-8 truncate rounded bg-red-100 px-2 text-xs leading-8 text-red-800 ring-1 ring-inset ring-red-300" style={pos}>{b.reason}</div>;
                  })}
                  {row.assignments.map((a: any) => {
                    const pos = place(a.checkInDate, a.checkOutDate);
                    return pos && (
                      <Link key={a.id} to={`/admin/reservations?open=${a.reservationId}`} title={`${a.guestName} · ${a.reference}`} className={cn('absolute top-1 h-8 truncate rounded px-2 text-xs leading-8 ring-1 ring-inset transition-transform hover:-translate-y-px', BAR[a.status])} style={pos}>{a.guestName}</Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
