import { FormEvent, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Loader2, Plus } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Column, ConfirmDialog, DataTable, Empty, Field, FilterSelect, FormDialog, opts, PageHeader, Panel, Status, Toolbar, useCan, useOps } from '@/components/admin/kit';
import { useTable } from '@/components/admin/data';
import { apiError, fullName, label, money, stamp } from '@/lib/format';
import { dashboardApi, restaurantApi } from '@/services/api';
import { cn } from '@/utils/cn';
import { useQueryClient } from '@tanstack/react-query';

const NEXT: Record<string, [string, string]> = {
  PENDING: ['PREPARING', 'Start preparing'],
  PREPARING: ['READY_FOR_DELIVERY', 'Mark ready'],
  READY_FOR_DELIVERY: ['DELIVERED', 'Mark delivered'],
};

function NewOrder({ open, onOpenChange, menu }: { open: boolean; onOpenChange: (o: boolean) => void; menu: any[] }) {
  const qc = useQueryClient();
  const [type, setType] = useState('RESTAURANT');
  const [reservationId, setReservationId] = useState('');
  const [tableNumber, setTableNumber] = useState('');
  const [notes, setNotes] = useState('');
  const [qty, setQty] = useState<Record<string, number>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const inHouse = useQuery({ queryKey: ['dashboard', 'in-house'], queryFn: () => dashboardApi.getInHouse().then(r => r.data.inHouse as any[]), enabled: open });

  useEffect(() => { if (open) { setType('RESTAURANT'); setReservationId(''); setTableNumber(''); setNotes(''); setQty({}); setError(''); } }, [open]);

  const lines = menu.filter(i => qty[i.id] > 0);
  const subtotal = lines.reduce((s, i) => s + Number(i.price) * qty[i.id], 0);
  const available = menu.filter(i => i.isAvailable);
  const groups = Array.from(new Set(available.map(i => i.category?.name)));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!lines.length) return setError('Add at least one item.');
    if (type === 'ROOM_SERVICE' && !reservationId) return setError('Room service must be charged to an in-house guest.');
    setBusy(true); setError('');
    try {
      await restaurantApi.createOrder({ type, reservationId: reservationId || undefined, tableNumber: type === 'RESTAURANT' ? tableNumber || undefined : undefined, notes: notes || undefined, items: lines.map(i => ({ itemId: i.id, quantity: qty[i.id] })) });
      toast.success(reservationId ? 'Order placed and charged to the room' : 'Order placed');
      await qc.invalidateQueries();
      onOpenChange(false);
    } catch (err) { setError(apiError(err)); } finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle className="font-serif text-xl font-medium text-hotel-deep">New order</DialogTitle><DialogDescription>Orders linked to a stay are added to the guest’s folio with VAT and service.</DialogDescription></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div><label htmlFor="o-t" className="mb-1 block text-xs font-medium">Type</label><select id="o-t" className="field" value={type} onChange={e => setType(e.target.value)}><option value="RESTAURANT">Dine-in</option><option value="ROOM_SERVICE">Room service</option></select></div>
            <div className={type === 'RESTAURANT' ? '' : 'sm:col-span-2'}><label htmlFor="o-g" className="mb-1 block text-xs font-medium">Charge to room</label><select id="o-g" className="field" value={reservationId} onChange={e => setReservationId(e.target.value)}><option value="">{type === 'RESTAURANT' ? 'Pay at table' : 'Choose guest…'}</option>{inHouse.data?.map(r => <option key={r.id} value={r.id}>{r.roomAssignments.map((a: any) => a.room.number).join(', ')} · {fullName(r.guest)}</option>)}</select></div>
            {type === 'RESTAURANT' && <div><label htmlFor="o-tb" className="mb-1 block text-xs font-medium">Table</label><input id="o-tb" className="field" value={tableNumber} onChange={e => setTableNumber(e.target.value)} /></div>}
          </div>
          <div className="max-h-72 space-y-4 overflow-y-auto rounded-md border p-3">
            {groups.map(g => (
              <fieldset key={g}>
                <legend className="mb-1.5 text-xs font-semibold uppercase tracking-[0.12em] text-hotel-warmGray">{g}</legend>
                <ul className="space-y-1.5">
                  {available.filter(i => i.category?.name === g).map(i => (
                    <li key={i.id} className="flex items-center justify-between gap-3 text-sm">
                      <span>{i.name} <span className="tabular-nums text-hotel-warmGray">{money(i.price)}</span></span>
                      <input type="number" min={0} aria-label={`Quantity of ${i.name}`} className="field h-8 w-16 py-0" value={qty[i.id] ?? 0} onChange={e => setQty(q => ({ ...q, [i.id]: Math.max(0, +e.target.value) }))} />
                    </li>
                  ))}
                </ul>
              </fieldset>
            ))}
          </div>
          <input aria-label="Kitchen notes" className="field" placeholder="Kitchen notes" value={notes} onChange={e => setNotes(e.target.value)} />
          {error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm tabular-nums">Food subtotal <strong className="font-medium">{money(subtotal)}</strong></p>
            <div className="flex gap-2"><button type="button" className="btn-outline" onClick={() => onOpenChange(false)}>Cancel</button><button className="btn-primary" disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Place order</button></div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function Restaurant() {
  const can = useCan();
  const { save, act } = useOps();
  const [tab, setTab] = useState<'orders' | 'menu'>('orders');
  const [ordering, setOrdering] = useState(false);
  const [item, setItem] = useState<any>(null);
  const [category, setCategory] = useState<any>(null);
  const [removing, setRemoving] = useState<any>(null);
  const [cancelling, setCancelling] = useState<any>(null);
  const table = useTable('restaurant-orders', restaurantApi.listOrders, { status: '', type: '' });
  const items = useQuery({ queryKey: ['restaurant', 'items'], queryFn: () => restaurantApi.listItems().then(r => r.data.items as any[]) });
  const cats = useQuery({ queryKey: ['restaurant', 'categories'], queryFn: () => restaurantApi.listCategories().then(r => r.data.categories as any[]) });
  const edit = can('restaurant', 'EDIT');

  const orderCols: Column<any>[] = [
    { header: 'Order', cell: o => <><span className="font-medium">{o.reference}</span><span className="block text-xs text-hotel-warmGray">{label(o.type)}{o.tableNumber ? ` · table ${o.tableNumber}` : ''}{o.roomNumber ? ` · room ${o.roomNumber}` : ''}</span></> },
    { header: 'Guest', cell: o => fullName(o.reservation?.guest ?? o.guest) || 'Walk-in' },
    { header: 'Items', cell: o => o._count?.items },
    { header: 'Placed', cell: o => stamp(o.orderedAt) },
    { header: 'Status', cell: o => <Status value={o.status} /> },
    { header: 'Total', align: 'right', cell: o => <span className="tabular-nums">{money(o.total, o.currency)}</span> },
    { header: ' ', align: 'right', cell: o => edit && NEXT[o.status] ? (
      <span className="flex justify-end gap-3 whitespace-nowrap text-xs">
        <button className="underline" onClick={() => act(() => restaurantApi.updateOrder(o.id, { status: NEXT[o.status][0] }), `${o.reference}: ${label(NEXT[o.status][0])}`)}>{NEXT[o.status][1]}</button>
        <button className="underline" onClick={() => setCancelling(o)}>Cancel</button>
      </span>
    ) : null },
  ];

  const itemFields: Field[] = [
    { name: 'name', label: 'Name', required: true },
    { name: 'categoryId', label: 'Category', type: 'select', required: true, half: true, options: (cats.data ?? []).map(c => ({ value: c.id, label: c.name })) },
    { name: 'price', label: 'Price', type: 'number', min: 0, step: '0.01', required: true, half: true },
    { name: 'description', label: 'Description', type: 'textarea' },
    { name: 'prepTimeMins', label: 'Prep minutes', type: 'number', min: 0, half: true },
    { name: 'allergens', label: 'Allergens', half: true },
    { name: 'isVegetarian', label: 'Vegetarian', type: 'switch' },
    { name: 'isAvailable', label: 'Available to order', type: 'switch' },
  ];

  return (
    <>
      <PageHeader eyebrow="Services" title="Restaurant & room service" actions={
        can('restaurant', 'CREATE') ? (tab === 'orders'
          ? <button className="btn-primary" onClick={() => setOrdering(true)}><Plus className="h-4 w-4" aria-hidden />New order</button>
          : <div className="flex gap-2"><button className="btn-outline" onClick={() => setCategory({})}>Add category</button><button className="btn-primary" onClick={() => setItem({})}><Plus className="h-4 w-4" aria-hidden />Add dish</button></div>) : undefined
      } />
      <div role="tablist" className="mb-4 flex gap-1 border-b">
        {([['orders', 'Orders'], ['menu', 'Menu']] as const).map(([k, n]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn('-mb-px border-b-2 px-3 py-2 text-sm', tab === k ? 'border-hotel-gold font-medium text-hotel-deep' : 'border-transparent text-hotel-warmGray')}>{n}</button>)}
      </div>
      {tab === 'orders' ? (
        <>
          <Toolbar>
            <FilterSelect name="Status" all="All statuses" value={table.filters.status} onChange={v => table.setFilter('status', v)} options={opts(['PENDING', 'PREPARING', 'READY_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'])} />
            <FilterSelect name="Type" all="Dine-in and room service" value={table.filters.type} onChange={v => table.setFilter('type', v)} options={[{ value: 'RESTAURANT', label: 'Dine-in' }, { value: 'ROOM_SERVICE', label: 'Room service' }]} />
          </Toolbar>
          <DataTable columns={orderCols} rows={table.data?.orders} loading={table.isLoading} error={table.error} onRetry={() => table.refetch()} rowKey={o => o.id} pagination={table.data?.pagination} onPage={table.setPage} empty={<Empty title="No orders match" />} />
        </>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          {(cats.data ?? []).map(c => (
            <Panel key={c.id} title={`${c.name}${c.isActive === false ? ' (hidden)' : ''}`} flush action={edit && <button className="text-xs underline" onClick={() => setCategory(c)}>Edit</button>}>
              <ul className="divide-y text-sm">
                {(items.data ?? []).filter(i => i.categoryId === c.id).map(i => (
                  <li key={i.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <span className={i.isAvailable ? '' : 'text-hotel-warmGray line-through'}>{i.name}</span>
                    <span className="flex items-center gap-3 whitespace-nowrap">
                      <span className="tabular-nums">{money(i.price)}</span>
                      {edit && <button className="text-xs underline" onClick={() => act(() => restaurantApi.updateItem(i.id, { isAvailable: !i.isAvailable }), i.isAvailable ? `${i.name} marked sold out` : `${i.name} available`)}>{i.isAvailable ? 'Sold out' : 'Restore'}</button>}
                      {edit && <button className="text-xs underline" onClick={() => setItem({ ...i, price: Number(i.price) })}>Edit</button>}
                      {can('restaurant', 'DELETE') && <button className="text-xs underline" onClick={() => setRemoving(i)}>Delete</button>}
                    </span>
                  </li>
                ))}
                {(items.data ?? []).every(i => i.categoryId !== c.id) && <li className="px-4 py-4 text-center text-xs text-hotel-warmGray">No dishes yet</li>}
              </ul>
            </Panel>
          ))}
        </div>
      )}
      <NewOrder open={ordering} onOpenChange={setOrdering} menu={items.data ?? []} />
      <FormDialog open={Boolean(item)} onOpenChange={() => setItem(null)} title={item?.id ? `Edit ${item.name}` : 'Add dish'} fields={itemFields} initial={item?.id ? item : { isAvailable: true }} onSubmit={v => save(item.id ? restaurantApi.updateItem(item.id, v) : restaurantApi.createItem(v), 'Menu updated')} />
      <FormDialog open={Boolean(category)} onOpenChange={() => setCategory(null)} title={category?.id ? `Edit ${category.name}` : 'Add category'} fields={[{ name: 'name', label: 'Name', required: true }, { name: 'description', label: 'Description' }, { name: 'sortOrder', label: 'Display order', type: 'number', min: 0 }, ...(category?.id ? [{ name: 'isActive', label: 'Show on menu', type: 'switch' } as Field] : [])]} initial={category?.id ? category : undefined} onSubmit={v => save(category.id ? restaurantApi.updateCategory(category.id, v) : restaurantApi.createCategory(v), 'Category saved')} />
      <ConfirmDialog open={Boolean(removing)} onOpenChange={() => setRemoving(null)} danger title={`Delete ${removing?.name}?`} body="Dishes that have been sold are retired instead, so past orders stay correct." confirmLabel="Delete" onConfirm={() => save(restaurantApi.deleteItem(removing.id), 'Menu updated')} />
      <ConfirmDialog open={Boolean(cancelling)} onOpenChange={() => setCancelling(null)} danger title={`Cancel ${cancelling?.reference}?`} body="Any charge on the guest’s folio is reversed." confirmLabel="Cancel order" onConfirm={() => save(restaurantApi.updateOrder(cancelling.id, { status: 'CANCELLED' }), 'Order cancelled')} />
    </>
  );
}
