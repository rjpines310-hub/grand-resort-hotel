import { FormEvent, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { ErrorNote, PageHeader, Panel, Skeleton, useCan, useOps } from '@/components/admin/kit';
import { settingApi } from '@/services/api';

type Item = { key: string; label: string; hint?: string; type?: 'text' | 'number' | 'time' | 'textarea' };

const GROUPS: { title: string; items: Item[] }[] = [
  { title: 'Property', items: [{ key: 'hotel_name', label: 'Hotel name' }, { key: 'hotel_tagline', label: 'Tagline' }, { key: 'currency', label: 'Currency', hint: 'ISO code, for example PHP' }, { key: 'timezone', label: 'Time zone', hint: 'For example Asia/Manila' }] },
  { title: 'Stay rules', items: [{ key: 'check_in_time', label: 'Check-in time', type: 'time' }, { key: 'check_out_time', label: 'Check-out time', type: 'time' }, { key: 'cancellation_policy', label: 'Cancellation policy', type: 'textarea' }, { key: 'children_policy', label: 'Children policy', type: 'textarea' }, { key: 'pet_policy', label: 'Pet policy', type: 'textarea' }] },
  { title: 'Pricing and payment', items: [{ key: 'vat_rate', label: 'VAT rate (%)', type: 'number' }, { key: 'service_charge_rate', label: 'Service charge (%)', type: 'number' }, { key: 'down_payment_percent', label: 'Deposit to confirm (%)', type: 'number' }, { key: 'quotation_validity_days', label: 'Quotations valid for (days)', type: 'number' }, { key: 'payment_methods', label: 'Accepted payment methods', hint: 'Shown to guests' }] },
];

export function Settings() {
  const can = useCan();
  const { save } = useOps();
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['settings'], queryFn: () => settingApi.list().then(r => r.data.settings as any[]) });
  const [values, setValues] = useState<Record<string, string>>({});
  const [original, setOriginal] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const editable = can('settings', 'EDIT');

  useEffect(() => {
    if (!data) return;
    const m = Object.fromEntries(data.map(s => [s.key, s.value ?? '']));
    setValues(m); setOriginal(m);
  }, [data]);

  const changed = Object.fromEntries(Object.entries(values).filter(([k, v]) => v !== original[k]));
  const dirty = Object.keys(changed).length > 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try { await save(settingApi.bulkUpdate(changed), 'Settings saved'); } catch { /* shown by toast */ } finally { setBusy(false); }
  };

  if (error) return <ErrorNote error={error} onRetry={() => refetch()} />;
  return (
    <>
      <PageHeader eyebrow="Administration" title="Hotel settings" description="Rate changes apply to new quotes and bookings. Existing folios keep the rates they were priced with." />
      {isLoading ? <Skeleton className="h-96 rounded-lg" /> : (
        <form onSubmit={submit} className="max-w-3xl space-y-5 pb-20">
          {GROUPS.map(g => (
            <Panel key={g.title} title={g.title}>
              <div className="grid gap-4 sm:grid-cols-2">
                {g.items.map(i => (
                  <div key={i.key} className={i.type === 'textarea' ? 'sm:col-span-2' : ''}>
                    <label htmlFor={i.key} className="mb-1 block text-xs font-medium">{i.label}</label>
                    {i.type === 'textarea'
                      ? <textarea id={i.key} rows={3} className="field" disabled={!editable} value={values[i.key] ?? ''} onChange={e => setValues(v => ({ ...v, [i.key]: e.target.value }))} />
                      : <input id={i.key} type={i.type ?? 'text'} min={i.type === 'number' ? 0 : undefined} step={i.type === 'number' ? 'any' : undefined} className="field" disabled={!editable} value={values[i.key] ?? ''} onChange={e => setValues(v => ({ ...v, [i.key]: e.target.value }))} />}
                    {i.hint && <p className="mt-1 text-xs text-hotel-warmGray">{i.hint}</p>}
                  </div>
                ))}
              </div>
            </Panel>
          ))}
          {editable && dirty && (
            <div className="sticky bottom-4 flex items-center justify-between rounded-lg border bg-white px-4 py-3 shadow-lg">
              <span className="text-sm">{Object.keys(changed).length} unsaved {Object.keys(changed).length === 1 ? 'change' : 'changes'}</span>
              <span className="flex gap-2"><button type="button" className="btn-ghost" onClick={() => setValues(original)}>Discard</button><button className="btn-primary" disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Save settings</button></span>
            </div>
          )}
        </form>
      )}
    </>
  );
}
