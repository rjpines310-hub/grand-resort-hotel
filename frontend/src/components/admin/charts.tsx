import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { dayShort, money } from '@/lib/format';
import { cn } from '@/utils/cn';

const SERIES = '#0B8466';
const GRID = '#E7E1D3';
const INK = '#6A675C';

function ChartTip({ active, payload, label: x, format }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border bg-white px-3 py-2 text-xs shadow-md">
      <p className="text-hotel-warmGray">{dayShort(x)}</p>
      <p className="mt-0.5 font-medium tabular-nums text-hotel-deep">{format(payload[0].value)}</p>
    </div>
  );
}

const axisProps = { tickLine: false, axisLine: false, tick: { fontSize: 11, fill: INK } } as const;

/** One measure over time. Axis and tooltip formats follow the measure. */
export function Trend({ data, x, y, format, axis, height = 220, name }: { data: any[]; x: string; y: string; format: (v: number) => string; axis?: (v: number) => string; height?: number; name: string }) {
  return (
    <div role="img" aria-label={`${name} over time`} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
          <defs><linearGradient id={`g-${y}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={SERIES} stopOpacity={0.16} /><stop offset="100%" stopColor={SERIES} stopOpacity={0} /></linearGradient></defs>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey={x} {...axisProps} tickFormatter={dayShort} minTickGap={36} />
          <YAxis {...axisProps} width={46} tickFormatter={axis ?? format} />
          <Tooltip content={<ChartTip format={format} />} cursor={{ stroke: INK, strokeDasharray: '3 3' }} />
          <Area type="monotone" dataKey={y} stroke={SERIES} strokeWidth={2} fill={`url(#g-${y})`} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function Columns({ data, x, y, format, axis, height = 220, name }: { data: any[]; x: string; y: string; format: (v: number) => string; axis?: (v: number) => string; height?: number; name: string }) {
  return (
    <div role="img" aria-label={`${name} by period`} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 6, right: 6, left: 0, bottom: 0 }} barCategoryGap="28%">
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey={x} {...axisProps} tickFormatter={dayShort} minTickGap={36} />
          <YAxis {...axisProps} width={46} tickFormatter={axis ?? format} />
          <Tooltip content={<ChartTip format={format} />} cursor={{ fill: 'rgba(14,42,35,0.05)' }} />
          <Bar dataKey={y} fill={SERIES} radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Ranked horizontal bars with the value written out, so it doubles as its own table. */
export function BarList({ rows, format = money, className }: { rows: { label: string; value: number }[]; format?: (v: number) => string; className?: string }) {
  const max = Math.max(1, ...rows.map(r => r.value));
  if (!rows.length) return <p className="py-6 text-center text-sm text-hotel-warmGray">No data for this period.</p>;
  return (
    <ul className={cn('space-y-2.5', className)}>
      {rows.map(r => (
        <li key={r.label} className="text-sm">
          <div className="flex justify-between gap-3"><span className="truncate">{r.label}</span><span className="tabular-nums text-hotel-warmGray">{format(r.value)}</span></div>
          <div className="mt-1 h-1.5 rounded-full bg-muted"><div className="h-full rounded-full" style={{ width: `${(r.value / max) * 100}%`, backgroundColor: SERIES }} /></div>
        </li>
      ))}
    </ul>
  );
}
