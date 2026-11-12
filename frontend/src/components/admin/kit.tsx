/**
 * The operations console's shared building blocks. Every staff module is composed
 * from these so tables, forms, statuses and errors behave the same everywhere.
 */
import { FormEvent, ReactNode, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { AlertCircle, ChevronLeft, ChevronRight, Inbox, Loader2, Search } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAuth } from '@/contexts/AuthContext';
import { apiError, label } from '@/lib/format';
import { cn } from '@/utils/cn';

// ------------------------------------------------------------------- permissions
export function useCan() {
  const { user } = useAuth();
  return (resource: string, action = 'VIEW') => {
    if (!user) return false;
    if (user.role === 'SUPER_ADMIN') return true;
    const p = user.permissions ?? [];
    return p.includes(`${resource}:${action}`) || p.includes(`${resource}:MANAGE`) || p.includes(`*:${action}`) || p.includes('*:MANAGE');
  };
}

// ------------------------------------------------------------------- mutations
/** `save` rethrows so forms can show field errors; `act` toasts failures for one-click buttons. */
export function useOps() {
  const qc = useQueryClient();
  const save = async (call: Promise<unknown>, success: string) => {
    await call;
    toast.success(success);
    await qc.invalidateQueries();
  };
  const act = async (call: () => Promise<unknown>, success: string) => {
    try {
      await save(call(), success);
      return true;
    } catch (err) {
      toast.error(apiError(err));
      return false;
    }
  };
  return { save, act };
}

// ------------------------------------------------------------------- status
type Tone = 'green' | 'amber' | 'red' | 'blue' | 'slate' | 'gold' | 'teal';

const TONES: Record<Tone, string> = {
  green: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  amber: 'bg-amber-50 text-amber-800 ring-amber-600/25',
  red: 'bg-red-50 text-red-800 ring-red-600/20',
  blue: 'bg-sky-50 text-sky-800 ring-sky-600/20',
  slate: 'bg-stone-100 text-stone-700 ring-stone-500/20',
  gold: 'bg-[#F7EFD9] text-[#7A5A16] ring-[#B98A2F]/30',
  teal: 'bg-teal-50 text-teal-800 ring-teal-600/20',
};

const STATUS_TONE: Record<string, Tone> = {
  // reservations
  PENDING_PAYMENT: 'amber', CONFIRMED: 'blue', CHECKED_IN: 'green', CHECKED_OUT: 'slate', CANCELLED: 'red', NO_SHOW: 'red',
  // payments & invoices
  PENDING: 'amber', PARTIAL: 'gold', PROCESSING: 'blue', COMPLETED: 'green', PAID: 'green', FAILED: 'red', REFUNDED: 'slate', PARTIALLY_REFUNDED: 'slate', DRAFT: 'slate', ISSUED: 'blue', VOID: 'red',
  // sales
  NEW: 'gold', IN_PROGRESS: 'blue', QUOTED: 'teal', ACCEPTED: 'green', DECLINED: 'red', EXPIRED: 'slate', SENT: 'blue', VIEWED: 'teal', REVISED: 'slate',
  // rooms & housekeeping
  AVAILABLE: 'green', INSPECTED: 'teal', RESERVED: 'blue', OCCUPIED: 'gold', CLEANING: 'amber', MAINTENANCE: 'red', OUT_OF_ORDER: 'red',
  DIRTY: 'red', ASSIGNED: 'blue', INSPECTION: 'teal', READY: 'green',
  // maintenance & other
  OPEN: 'amber', PENDING_PARTS: 'amber', LOW: 'slate', MEDIUM: 'blue', HIGH: 'amber', URGENT: 'red',
  PREPARING: 'amber', READY_FOR_DELIVERY: 'teal', DELIVERED: 'green', STORED: 'blue', CLAIMED: 'green', DISPOSED: 'slate',
  SUCCESS: 'green', RECEIVED: 'green', VIP: 'gold', REGULAR: 'slate', CORPORATE: 'blue', GOVERNMENT: 'teal', LOYALTY_MEMBER: 'teal',
  live: 'green', scheduled: 'blue',
};

export function Status({ value, className }: { value?: string | null; className?: string }) {
  if (!value) return <span className="text-hotel-warmGray">—</span>;
  return (
    <span className={cn('inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset', TONES[STATUS_TONE[value] ?? 'slate'], className)}>
      {label(value)}
    </span>
  );
}

// ------------------------------------------------------------------- page chrome
export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: string; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && <p className="eyebrow mb-1">{eyebrow}</p>}
        <h1 className="display text-3xl text-hotel-deep">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-hotel-warmGray">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Panel({ title, action, children, className, flush }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cn('rounded-lg border bg-white', className)}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
          <h2 className="text-sm font-semibold text-hotel-deep">{title}</h2>
          {action}
        </div>
      )}
      <div className={flush ? '' : 'p-4'}>{children}</div>
    </section>
  );
}

export function Stat({ label: name, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'alert' }) {
  return (
    <div className="rounded-lg border bg-white px-4 py-3">
      <p className="text-xs font-medium text-hotel-warmGray">{name}</p>
      <p className={cn('mt-1 font-serif text-2xl tabular-nums', tone === 'alert' ? 'text-hotel-coral' : 'text-hotel-deep')}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-hotel-warmGray">{hint}</p>}
    </div>
  );
}

export function Empty({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <Inbox className="mb-3 h-6 w-6 text-hotel-warmGray/60" aria-hidden />
      <p className="text-sm font-medium text-hotel-deep">{title}</p>
      {hint && <p className="mt-1 max-w-sm text-sm text-hotel-warmGray">{hint}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorNote({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
      <AlertCircle className="h-4 w-4 flex-none" aria-hidden />
      <span className="flex-1">{apiError(error, 'This information could not be loaded.')}</span>
      {onRetry && <button className="font-medium underline" onClick={onRetry}>Retry</button>}
    </div>
  );
}

export const Skeleton = ({ className }: { className?: string }) => <div className={cn('shimmer rounded', className)} />;

// ------------------------------------------------------------------- filters
export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  useEffect(() => {
    if (text === value) return;
    const t = setTimeout(() => onChange(text), 300);
    return () => clearTimeout(t);
    // Debounce only on typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  return (
    <div className="relative w-full sm:w-72">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-hotel-warmGray" aria-hidden />
      <input className="field pl-9" type="search" aria-label={placeholder} placeholder={placeholder} value={text} onChange={e => setText(e.target.value)} />
    </div>
  );
}

export type Option = { value: string; label: string };
export const opts = (values: string[]): Option[] => values.map(v => ({ value: v, label: label(v) }));

export function FilterSelect({ value, onChange, options, all, name }: { value: string; onChange: (v: string) => void; options: Option[]; all: string; name: string }) {
  return (
    <select className="field w-full sm:w-44" aria-label={name} value={value} onChange={e => onChange(e.target.value)}>
      <option value="">{all}</option>
      {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export const Toolbar = ({ children }: { children: ReactNode }) => <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">{children}</div>;

// ------------------------------------------------------------------- table
export type Column<T> = { header: string; cell: (row: T) => ReactNode; align?: 'right'; className?: string };

export function DataTable<T>({ columns, rows, loading, error, onRetry, rowKey, onRowClick, empty, pagination, onPage }: {
  columns: Column<T>[];
  rows?: T[];
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  empty?: ReactNode;
  pagination?: { page: number; totalPages: number; total: number };
  onPage?: (page: number) => void;
}) {
  if (error) return <ErrorNote error={error} onRetry={onRetry} />;
  return (
    <div className="overflow-hidden rounded-lg border bg-white">
      <div className="overflow-x-auto">
        {/* Below md each row stacks into a labelled card using data-label. */}
        <table className="w-full text-sm [&_td]:align-middle">
          <thead className="hidden border-b bg-hotel-cream/60 md:table-header-group">
            <tr>
              {columns.map(c => (
                <th key={c.header} scope="col" className={cn('whitespace-nowrap px-4 py-2.5 text-left text-xs font-semibold text-hotel-warmGray', c.align === 'right' && 'text-right')}>{c.header}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {loading && !rows?.length
              ? Array.from({ length: 6 }, (_, i) => (
                  <tr key={i}>{columns.map(c => <td key={c.header} className="px-4 py-3"><Skeleton className="h-4 w-full max-w-[140px]" /></td>)}</tr>
                ))
              : rows?.map(row => (
                  <tr
                    key={rowKey(row)}
                    className={cn('row-in block px-4 py-3 md:table-row md:p-0', onRowClick && 'cursor-pointer transition-colors hover:bg-hotel-cream/50')}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    tabIndex={onRowClick ? 0 : undefined}
                    onKeyDown={onRowClick ? e => { if (e.key === 'Enter') onRowClick(row); } : undefined}
                  >
                    {columns.map(c => (
                      <td key={c.header} data-label={c.header} className={cn('flex justify-between gap-4 py-1 before:text-xs before:text-hotel-warmGray before:content-[attr(data-label)] md:table-cell md:px-4 md:py-3 md:before:content-none', c.align === 'right' && 'md:text-right', c.className)}>
                        <span className="min-w-0 text-right md:text-inherit">{c.cell(row)}</span>
                      </td>
                    ))}
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
      {!loading && rows?.length === 0 && (empty ?? <Empty title="Nothing here yet" />)}
      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-between border-t px-4 py-2.5 text-sm text-hotel-warmGray">
          <span>{pagination.total.toLocaleString()} records</span>
          <div className="flex items-center gap-2">
            <button className="btn-ghost btn-sm" aria-label="Previous page" disabled={pagination.page <= 1} onClick={() => onPage?.(pagination.page - 1)}><ChevronLeft className="h-4 w-4" /></button>
            <span className="tabular-nums">{pagination.page} / {pagination.totalPages}</span>
            <button className="btn-ghost btn-sm" aria-label="Next page" disabled={pagination.page >= pagination.totalPages} onClick={() => onPage?.(pagination.page + 1)}><ChevronRight className="h-4 w-4" /></button>
          </div>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------- forms
export type Field = {
  name: string;
  label: string;
  type?: 'text' | 'email' | 'tel' | 'number' | 'date' | 'password' | 'select' | 'textarea' | 'switch' | 'list';
  options?: Option[];
  required?: boolean;
  half?: boolean;
  hint?: string;
  min?: number;
  max?: number;
  step?: number | string;
  placeholder?: string;
  showWhen?: (values: Record<string, any>) => boolean;
};

/** Converts raw inputs to API values: blanks are dropped, numbers and comma lists are parsed. */
function toPayload(fields: Field[], values: Record<string, any>, keepBlank: boolean) {
  const out: Record<string, any> = {};
  for (const f of fields) {
    if (f.showWhen && !f.showWhen(values)) continue;
    const raw = values[f.name];
    if (f.type === 'switch') out[f.name] = Boolean(raw);
    else if (f.type === 'number') { if (raw !== '' && raw != null) out[f.name] = Number(raw); }
    else if (f.type === 'list') out[f.name] = String(raw ?? '').split(',').map(s => s.trim()).filter(Boolean);
    else if (raw !== '' && raw != null) out[f.name] = raw;
    else if (keepBlank && f.type !== 'password' && f.type !== 'select' && f.type !== 'date') out[f.name] = '';
  }
  return out;
}

export function FormDialog({ open, onOpenChange, title, description, fields, initial, submitLabel = 'Save', onSubmit, wide, footerNote }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  fields: Field[];
  initial?: Record<string, any>;
  submitLabel?: string;
  onSubmit: (values: Record<string, any>) => Promise<unknown>;
  wide?: boolean;
  footerNote?: ReactNode;
}) {
  const start = useMemo(() => {
    const v: Record<string, any> = {};
    for (const f of fields) {
      const value = initial?.[f.name];
      v[f.name] = f.type === 'list' && Array.isArray(value) ? value.join(', ') : value ?? (f.type === 'switch' ? false : '');
    }
    return v;
    // Reset only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const [values, setValues] = useState(start);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { setValues(start); setErrors({}); setFormError(''); }, [start]);

  const set = (name: string, value: any) => {
    setValues(v => ({ ...v, [name]: value }));
    setErrors(e => ({ ...e, [name]: '' }));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const missing: Record<string, string> = {};
    for (const f of fields) {
      if (f.showWhen && !f.showWhen(values)) continue;
      if (f.required && f.type !== 'switch' && String(values[f.name] ?? '').trim() === '') missing[f.name] = `${f.label} is required`;
    }
    if (Object.keys(missing).length) { setErrors(missing); return; }
    setBusy(true);
    setFormError('');
    try {
      await onSubmit(toPayload(fields, values, Boolean(initial)));
      onOpenChange(false);
    } catch (err: any) {
      const details: { field: string; message: string }[] = err?.response?.data?.details ?? [];
      const known = new Set(fields.map(f => f.name));
      const mapped = Object.fromEntries(details.filter(d => known.has(d.field)).map(d => [d.field, d.message]));
      setErrors(mapped);
      if (!Object.keys(mapped).length) setFormError(apiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn('max-h-[92vh] overflow-y-auto', wide ? 'sm:max-w-2xl' : 'sm:max-w-lg')}>
        <DialogHeader>
          <DialogTitle className="font-serif text-xl font-medium text-hotel-deep">{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <form onSubmit={submit} noValidate>
          <div className="grid grid-cols-2 gap-x-3 gap-y-3.5">
            {fields.filter(f => !f.showWhen || f.showWhen(values)).map(f => {
              const id = `f-${f.name}`;
              const error = errors[f.name];
              const shared = { id, 'aria-invalid': Boolean(error), 'aria-describedby': error ? `${id}-e` : undefined };
              return (
                <div key={f.name} className={f.half ? 'col-span-2 sm:col-span-1' : 'col-span-2'}>
                  {f.type === 'switch' ? (
                    <label htmlFor={id} className="flex cursor-pointer items-center gap-2.5 py-1 text-sm">
                      <input {...shared} type="checkbox" className="h-4 w-4 accent-hotel-forest" checked={Boolean(values[f.name])} onChange={e => set(f.name, e.target.checked)} />
                      {f.label}
                    </label>
                  ) : (
                    <>
                      <label htmlFor={id} className="mb-1 block text-xs font-medium text-hotel-charcoal">
                        {f.label}{f.required && <span className="text-hotel-coral"> *</span>}
                      </label>
                      {f.type === 'select' ? (
                        <select {...shared} className="field" value={values[f.name] ?? ''} onChange={e => set(f.name, e.target.value)}>
                          <option value="">{f.placeholder ?? 'Select…'}</option>
                          {f.options?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </select>
                      ) : f.type === 'textarea' ? (
                        <textarea {...shared} className="field" rows={3} placeholder={f.placeholder} value={values[f.name] ?? ''} onChange={e => set(f.name, e.target.value)} />
                      ) : (
                        <input {...shared} className="field" type={f.type === 'list' || !f.type ? 'text' : f.type} min={f.min} max={f.max} step={f.step} placeholder={f.placeholder} value={values[f.name] ?? ''} onChange={e => set(f.name, e.target.value)} />
                      )}
                    </>
                  )}
                  {f.hint && !error && <p className="mt-1 text-xs text-hotel-warmGray">{f.hint}</p>}
                  {error && <p id={`${id}-e`} className="mt-1 text-xs text-hotel-coral">{error}</p>}
                </div>
              );
            })}
          </div>
          {footerNote && <div className="mt-4">{footerNote}</div>}
          {formError && <p role="alert" className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{formError}</p>}
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="btn-outline" onClick={() => onOpenChange(false)}>Cancel</button>
            <button type="submit" className="btn-primary" disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{submitLabel}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** A destructive or status-changing confirmation, with an optional required reason. */
export function ConfirmDialog({ open, onOpenChange, title, body, confirmLabel = 'Confirm', danger, reason, onConfirm }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  body?: ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  reason?: string;
  onConfirm: (reason: string) => Promise<unknown>;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) setText(''); }, [open]);

  const confirm = async () => {
    setBusy(true);
    try {
      await onConfirm(text.trim());
      onOpenChange(false);
    } catch (err) {
      toast.error(apiError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl font-medium text-hotel-deep">{title}</DialogTitle>
          {body && <DialogDescription asChild><div className="text-sm text-hotel-warmGray">{body}</div></DialogDescription>}
        </DialogHeader>
        {reason && (
          <div>
            <label htmlFor="confirm-reason" className="mb-1 block text-xs font-medium">{reason} <span className="text-hotel-coral">*</span></label>
            <textarea id="confirm-reason" className="field" rows={2} value={text} onChange={e => setText(e.target.value)} />
          </div>
        )}
        <div className="flex justify-end gap-2">
          <button className="btn-outline" onClick={() => onOpenChange(false)}>Keep as is</button>
          <button className={danger ? 'btn-danger' : 'btn-primary'} disabled={busy || (Boolean(reason) && !text.trim())} onClick={confirm}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{confirmLabel}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
