import { useState } from 'react';
import { Plus } from 'lucide-react';
import { Column, ConfirmDialog, DataTable, Empty, Field, FilterSelect, FormDialog, PageHeader, SearchBox, Stat, Toolbar, useCan, useOps } from '@/components/admin/kit';
import { useRoomTypeOptions, useTable } from '@/components/admin/data';
import { day, isoDay, money, ymd } from '@/lib/format';
import { promotionApi } from '@/services/api';

export function Promotions() {
  const can = useCan();
  const { save } = useOps();
  const { options } = useRoomTypeOptions();
  const table = useTable('promotions', promotionApi.list, { search: '', state: '' });
  const [form, setForm] = useState<any>(null);
  const [removing, setRemoving] = useState<any>(null);
  const s = table.data?.summary;

  const fields: Field[] = [
    { name: 'name', label: 'Offer name', required: true, half: true },
    { name: 'code', label: 'Promo code', required: true, half: true },
    { name: 'description', label: 'Description', type: 'textarea' },
    { name: 'discountType', label: 'Discount type', type: 'select', required: true, half: true, options: [{ value: 'PERCENTAGE', label: 'Percentage' }, { value: 'FIXED', label: 'Fixed amount' }] },
    { name: 'discountValue', label: 'Discount value', type: 'number', min: 0.01, step: '0.01', required: true, half: true },
    { name: 'startDate', label: 'Stay from', type: 'date', required: true, half: true },
    { name: 'endDate', label: 'Stay until', type: 'date', required: true, half: true },
    { name: 'minStay', label: 'Minimum nights', type: 'number', min: 1, half: true },
    { name: 'maxUses', label: 'Maximum uses', type: 'number', min: 1, half: true, hint: 'Empty means unlimited' },
    { name: 'roomTypeId', label: 'Room type', type: 'select', options, placeholder: 'All room types' },
    { name: 'isActive', label: 'Active', type: 'switch' },
  ];

  const today = ymd();
  const state = (p: any) => (!p.isActive ? 'Paused' : isoDay(p.endDate) < today ? 'Expired' : isoDay(p.startDate) > today ? 'Scheduled' : 'Live');
  const columns: Column<any>[] = [
    { header: 'Offer', cell: p => <><span className="font-medium">{p.name}</span><span className="block text-xs text-hotel-warmGray">{p.code}</span></> },
    { header: 'Discount', cell: p => (p.discountType === 'PERCENTAGE' ? `${Number(p.discountValue)}%` : money(p.discountValue)) },
    { header: 'Stay dates', cell: p => `${day(p.startDate)} – ${day(p.endDate)}` },
    { header: 'Applies to', cell: p => p.roomType?.name ?? 'All rooms' },
    { header: 'Used', align: 'right', cell: p => `${p._count?.reservations ?? 0}${p.maxUses ? ` / ${p.maxUses}` : ''}` },
    { header: 'State', cell: p => state(p) },
    { header: ' ', align: 'right', cell: p => (
      <span className="flex justify-end gap-3 whitespace-nowrap text-xs">
        {can('promotions', 'EDIT') && <button className="underline" onClick={() => setForm({ ...p, startDate: isoDay(p.startDate), endDate: isoDay(p.endDate), discountValue: Number(p.discountValue) })}>Edit</button>}
        {can('promotions', 'DELETE') && !p._count?.reservations && <button className="underline" onClick={() => setRemoving(p)}>Delete</button>}
      </span>
    ) },
  ];

  return (
    <>
      <PageHeader eyebrow="Marketing" title="Offers & promo codes" actions={can('promotions', 'CREATE') ? <button className="btn-primary" onClick={() => setForm({})}><Plus className="h-4 w-4" aria-hidden />New offer</button> : undefined} />
      {s && (
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Live offers" value={s.live} />
          <Stat label="Redemptions" value={s.redemptions} />
          <Stat label="Discount given" value={money(s.discountGiven)} />
          <Stat label="Revenue influenced" value={money(s.revenueInfluenced)} />
        </div>
      )}
      <Toolbar>
        <SearchBox value={table.filters.search} onChange={v => table.setFilter('search', v)} placeholder="Name or code" />
        <FilterSelect name="State" all="All offers" value={table.filters.state} onChange={v => table.setFilter('state', v)} options={[{ value: 'live', label: 'Live' }, { value: 'scheduled', label: 'Scheduled' }, { value: 'expired', label: 'Expired' }]} />
      </Toolbar>
      <DataTable columns={columns} rows={table.data?.promotions} loading={table.isLoading} error={table.error} onRetry={() => table.refetch()} rowKey={p => p.id} pagination={table.data?.pagination} onPage={table.setPage} empty={<Empty title="No offers match" />} />
      <FormDialog open={Boolean(form)} onOpenChange={() => setForm(null)} title={form?.id ? `Edit ${form.name}` : 'New offer'} fields={fields} initial={form?.id ? form : { discountType: 'PERCENTAGE', isActive: true }} onSubmit={v => save(form.id ? promotionApi.update(form.id, v) : promotionApi.create(v), 'Offer saved')} />
      <ConfirmDialog open={Boolean(removing)} onOpenChange={() => setRemoving(null)} danger title={`Delete ${removing?.name}?`} confirmLabel="Delete" onConfirm={() => save(promotionApi.delete(removing.id), 'Offer deleted')} />
    </>
  );
}
