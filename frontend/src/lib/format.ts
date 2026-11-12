import { format as fmt } from 'date-fns';

const toNumber = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export function money(value: unknown, currency = 'PHP') {
  const n = toNumber(value);
  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency,
    maximumFractionDigits: Number.isInteger(n) ? 0 : 2,
  }).format(n);
}

/** Compact currency for KPI tiles and chart axes, e.g. ₱1.8M. */
export function moneyShort(value: unknown, currency = 'PHP') {
  return new Intl.NumberFormat('en-PH', { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(toNumber(value));
}

// Stay dates are stored at UTC midnight, so they must be displayed in UTC or they shift a day.
const dayFormat = new Intl.DateTimeFormat('en-PH', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
const dayShortFormat = new Intl.DateTimeFormat('en-PH', { timeZone: 'UTC', month: 'short', day: 'numeric' });
const stampFormat = new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export const day = (v?: string | Date | null) => (v ? dayFormat.format(new Date(v)) : '—');
export const dayShort = (v?: string | Date | null) => (v ? dayShortFormat.format(new Date(v)) : '—');
export const stamp = (v?: string | Date | null) => (v ? stampFormat.format(new Date(v)) : '—');
export const stay = (a?: string | Date | null, b?: string | Date | null) => `${dayShort(a)} – ${day(b)}`;

/** `yyyy-MM-dd` in the viewer's calendar, the format every API date field expects. */
export const ymd = (d: Date = new Date()) => fmt(d, 'yyyy-MM-dd');
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const isoDay = (v?: string | Date | null) => (v ? new Date(v).toISOString().slice(0, 10) : '');

export const label = (v?: string | null) =>
  v ? v.replace(/_/g, ' ').toLowerCase().replace(/^\w/, c => c.toUpperCase()) : '—';

export const fullName = (p?: { firstName?: string; lastName?: string } | null) =>
  p ? `${p.firstName ?? ''} ${p.lastName ?? ''}`.trim() : '—';

/** The most useful human-readable message from a failed API call. */
export function apiError(err: any, fallback = 'Something went wrong. Please try again.'): string {
  const data = err?.response?.data;
  if (data?.details?.length && data.error === 'Validation failed') return data.details[0].message;
  if (data?.error) return data.error;
  if (err?.code === 'ERR_NETWORK') return 'We could not reach the server. Check your connection and try again.';
  return fallback;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
