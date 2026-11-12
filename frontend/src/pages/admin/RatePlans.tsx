import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { Column, ConfirmDialog, DataTable, Empty, Field, FormDialog, PageHeader, Panel, useCan, useOps } from '@/components/admin/kit';
import { useRoomTypeOptions } from '@/components/admin/data';
import { day, isoDay, money } from '@/lib/format';
import { ratePlanApi, seasonalRateApi } from '@/services/api';

export function RatePlans() {
  const can = useCan();
  const { save } = useOps();
  const { options } = useRoomTypeOptions();
  const [plan, setPlan] = useState<any>(null);
  const [season, setSeason] = useState<any>(null);
  const [removing, setRemoving] = useState<{ kind: 'plan' | 'season'; row: any } | null>(null);
  const plans = useQuery({ queryKey: ['rate-plans'], queryFn: () => ratePlanApi.list().then(r => r.data.ratePlans as any[]) });
  const seasons = useQuery({ queryKey: ['seasonal-rates'], queryFn: () => seasonalRateApi.list().then(r => r.data.seasonalRates as any[]) });

  const planFields: Field[] = [
    ...(plan?.id ? [] : [{ name: 'roomTypeId', label: 'Room type', type: 'select', options, required: true } as Field]),
    { name: 'name', label: 'Name', required: true, half: true },
    { name: 'code', label: 'Code', required: true, half: true },
    { name: 'description', label: 'Description' },
    { name: 'baseRate', label: 'Nightly rate', type: 'number', min: 0, required: true, half: true },
    { name: 'weekendRate', label: 'Fri & Sat rate', type: 'number', min: 0, half: true },
    { name: 'minStay', label: 'Minimum nights', type: 'number', min: 1, half: true },
    { name: 'maxStay', label: 'Maximum nights', type: 'number', min: 1, half: true },
    { name: 'cancellationPolicy', label: 'Cancellation policy' },
    ...(plan?.id ? [{ name: 'isActive', label: 'Active', type: 'switch' } as Field] : []),
  ];
  const seasonFields: Field[] = [
    ...(season?.id ? [] : [{ name: 'roomTypeId', label: 'Room type', type: 'select', options, required: true } as Field]),
    { name: 'name', label: 'Season name', required: true },
    { name: 'startDate', label: 'From', type: 'date', required: true, half: true },
    { name: 'endDate', label: 'Until', type: 'date', required: true, half: true },
    { name: 'rate', label: 'Nightly rate', type: 'number', min: 0, required: true, half: true },
    { name: 'minStay', label: 'Minimum nights', type: 'number', min: 1, half: true },
    ...(season?.id ? [{ name: 'isActive', label: 'Active', type: 'switch' } as Field] : []),
  ];

  const edit = can('ratePlans', 'EDIT');
  const planCols: Column<any>[] = [
    { header: 'Plan', cell: r => <><span className="font-medium">{r.name}</span><span className="block text-xs text-hotel-warmGray">{r.code}{!r.isActive && ' · Inactive'}</span></> },
    { header: 'Room type', cell: r => r.roomType?.name },
    { header: 'Rate', align: 'right', cell: r => <span className="tabular-nums">{money(r.baseRate)}</span> },
    { header: 'Fri & Sat', align: 'right', cell: r => <span className="tabular-nums">{r.weekendRate ? money(r.weekendRate) : '—'}</span> },
    { header: 'Min. nights', cell: r => r.minStay },
    { header: ' ', align: 'right', cell: r => edit ? <span className="flex justify-end gap-3 text-xs"><button className="underline" onClick={() => setPlan({ ...r, baseRate: Number(r.baseRate), weekendRate: r.weekendRate ? Number(r.weekendRate) : '' })}>Edit</button>{can('ratePlans', 'DELETE') && <button className="underline" onClick={() => setRemoving({ kind: 'plan', row: r })}>Delete</button>}</span> : null },
  ];
  const seasonCols: Column<any>[] = [
    { header: 'Season', cell: r => <span className="font-medium">{r.name}</span> },
    { header: 'Room type', cell: r => r.roomType?.name ?? r.ratePlan?.name },
    { header: 'Dates', cell: r => `${day(r.startDate)} – ${day(r.endDate)}` },
    { header: 'Rate', align: 'right', cell: r => <span className="tabular-nums">{money(r.rate)}</span> },
    { header: 'Min. nights', cell: r => r.minStay },
    { header: ' ', align: 'right', cell: r => edit ? <span className="flex justify-end gap-3 text-xs"><button className="underline" onClick={() => setSeason({ ...r, startDate: isoDay(r.startDate), endDate: isoDay(r.endDate), rate: Number(r.rate) })}>Edit</button>{can('seasonalRates', 'DELETE') && <button className="underline" onClick={() => setRemoving({ kind: 'season', row: r })}>Delete</button>}</span> : null },
  ];

  return (
    <>
      <PageHeader eyebrow="Property" title="Rates" description="Pricing order for each night: seasonal rate, then rate plan, then the room type’s weekend and base rates." />
      <div className="space-y-6">
        <Panel title="Rate plans" flush action={can('ratePlans', 'CREATE') && <button className="btn-outline btn-sm" onClick={() => setPlan({})}><Plus className="h-3.5 w-3.5" aria-hidden />Add plan</button>}>
          <DataTable columns={planCols} rows={plans.data} loading={plans.isLoading} error={plans.error} rowKey={r => r.id} empty={<Empty title="No rate plans" />} />
        </Panel>
        <Panel title="Seasonal rates" flush action={can('seasonalRates', 'CREATE') && <button className="btn-outline btn-sm" onClick={() => setSeason({})}><Plus className="h-3.5 w-3.5" aria-hidden />Add season</button>}>
          <DataTable columns={seasonCols} rows={seasons.data} loading={seasons.isLoading} error={seasons.error} rowKey={r => r.id} empty={<Empty title="No seasonal rates" />} />
        </Panel>
      </div>
      <FormDialog open={Boolean(plan)} onOpenChange={() => setPlan(null)} title={plan?.id ? `Edit ${plan.name}` : 'Add rate plan'} fields={planFields} initial={plan?.id ? plan : undefined} onSubmit={v => save(plan.id ? ratePlanApi.update(plan.id, v) : ratePlanApi.create(v), 'Rate plan saved')} />
      <FormDialog open={Boolean(season)} onOpenChange={() => setSeason(null)} title={season?.id ? `Edit ${season.name}` : 'Add seasonal rate'} fields={seasonFields} initial={season?.id ? season : undefined} onSubmit={v => save(season.id ? seasonalRateApi.update(season.id, v) : seasonalRateApi.create(v), 'Seasonal rate saved')} />
      <ConfirmDialog open={Boolean(removing)} onOpenChange={() => setRemoving(null)} danger title={`Delete ${removing?.row.name}?`} confirmLabel="Delete" onConfirm={() => save(removing!.kind === 'plan' ? ratePlanApi.delete(removing!.row.id) : seasonalRateApi.delete(removing!.row.id), 'Deleted')} />
    </>
  );
}
