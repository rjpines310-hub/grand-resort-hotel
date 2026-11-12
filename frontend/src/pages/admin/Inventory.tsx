import { FormEvent, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Plus, Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Column, DataTable, Empty, Field, FilterSelect, FormDialog, opts, PageHeader, SearchBox, Status, Toolbar, useCan, useOps } from '@/components/admin/kit';
import { Drawer, useTable } from '@/components/admin/data';
import { apiError, day, label, money, stamp } from '@/lib/format';
import { inventoryApi } from '@/services/api';
import { cn } from '@/utils/cn';

type PoLine = { itemId: string; quantity: number; unitCost: number };

function NewPurchaseOrder({ open, onOpenChange, suppliers, items }: { open: boolean; onOpenChange: (o: boolean) => void; suppliers: any[]; items: any[] }) {
  const qc = useQueryClient();
  const [supplierId, setSupplierId] = useState('');
  const [expectedAt, setExpectedAt] = useState('');
  const [lines, setLines] = useState<PoLine[]>([{ itemId: '', quantity: 1, unitCost: 0 }]);
  const [error, setError] = useState('');

  useEffect(() => { if (open) { setSupplierId(''); setExpectedAt(''); setLines([{ itemId: '', quantity: 1, unitCost: 0 }]); setError(''); } }, [open]);
  const edit = (i: number, p: Partial<PoLine>) => setLines(l => l.map((x, n) => (n === i ? { ...x, ...p } : x)));
  const total = lines.reduce((s, l) => s + l.quantity * l.unitCost, 0);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!supplierId || lines.some(l => !l.itemId || l.quantity <= 0)) return setError('Choose a supplier, and an item and quantity on every line.');
    try {
      await inventoryApi.createPurchaseOrder({ supplierId, expectedAt: expectedAt || undefined, items: lines });
      toast.success('Purchase order created');
      await qc.invalidateQueries();
      onOpenChange(false);
    } catch (err) { setError(apiError(err)); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle className="font-serif text-xl font-medium text-hotel-deep">New purchase order</DialogTitle><DialogDescription>Stock increases when deliveries are received against this order.</DialogDescription></DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div><label className="mb-1 block text-xs font-medium" htmlFor="po-s">Supplier</label><select id="po-s" className="field" value={supplierId} onChange={e => setSupplierId(e.target.value)}><option value="">Select…</option>{suppliers.filter(s => s.isActive !== false).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
            <div><label className="mb-1 block text-xs font-medium" htmlFor="po-e">Expected</label><input id="po-e" type="date" className="field" value={expectedAt} onChange={e => setExpectedAt(e.target.value)} /></div>
          </div>
          <div className="space-y-2">
            {lines.map((l, i) => (
              <div key={i} className="grid grid-cols-[1fr_70px_90px_32px] gap-2">
                <select aria-label="Item" className="field" value={l.itemId} onChange={e => { const it = items.find(x => x.id === e.target.value); edit(i, { itemId: e.target.value, unitCost: it ? Number(it.costPrice) : 0 }); }}><option value="">Item…</option>{items.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
                <input aria-label="Quantity" type="number" min={1} className="field" value={l.quantity} onChange={e => edit(i, { quantity: +e.target.value })} />
                <input aria-label="Unit cost" type="number" min={0} step="0.01" className="field" value={l.unitCost} onChange={e => edit(i, { unitCost: +e.target.value })} />
                <button type="button" aria-label="Remove line" className="btn-ghost h-10 p-0" disabled={lines.length === 1} onClick={() => setLines(x => x.filter((_, n) => n !== i))}><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
            <button type="button" className="btn-ghost btn-sm" onClick={() => setLines(x => [...x, { itemId: '', quantity: 1, unitCost: 0 }])}><Plus className="h-3.5 w-3.5" aria-hidden />Add line</button>
          </div>
          {error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
          <div className="flex items-center justify-between"><p className="text-sm tabular-nums">Total <strong className="font-medium">{money(total)}</strong></p><div className="flex gap-2"><button type="button" className="btn-outline" onClick={() => onOpenChange(false)}>Cancel</button><button className="btn-primary">Create order</button></div></div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function Inventory() {
  const can = useCan();
  const { save } = useOps();
  const [tab, setTab] = useState<'items' | 'orders' | 'suppliers'>('items');
  const [search, setSearch] = useState('');
  const [low, setLow] = useState('');
  const [item, setItem] = useState<any>(null);
  const [adjust, setAdjust] = useState<any>(null);
  const [history, setHistory] = useState<any>(null);
  const [supplier, setSupplier] = useState<any>(null);
  const [ordering, setOrdering] = useState(false);
  const [receiving, setReceiving] = useState<any>(null);

  const items = useQuery({ queryKey: ['inventory', 'items', low], queryFn: () => inventoryApi.listItems(low ? { lowStock: true } : {}).then(r => r.data.items as any[]) });
  const allItems = useQuery({ queryKey: ['inventory', 'items', 'all'], queryFn: () => inventoryApi.listItems().then(r => r.data.items as any[]) });
  const cats = useQuery({ queryKey: ['inventory', 'categories'], queryFn: () => inventoryApi.listCategories().then(r => r.data.categories as any[]) });
  const suppliers = useQuery({ queryKey: ['inventory', 'suppliers'], queryFn: () => inventoryApi.listSuppliers().then(r => r.data.suppliers as any[]) });
  const pos = useTable('inventory-pos', inventoryApi.listPurchaseOrders, { status: '' });
  const moves = useQuery({ queryKey: ['inventory', 'moves', history?.id], queryFn: () => inventoryApi.getMovements(history.id).then(r => r.data.movements as any[]), enabled: Boolean(history) });
  const edit = can('inventory', 'EDIT');
  const create = can('inventory', 'CREATE');

  const rows = (items.data ?? []).filter(i => `${i.name} ${i.sku ?? ''}`.toLowerCase().includes(search.toLowerCase()));
  const lowOf = (i: any) => Number(i.currentStock) <= Number(i.reorderPoint);

  const itemCols: Column<any>[] = [
    { header: 'Item', cell: i => <><span className="font-medium">{i.name}</span><span className="block text-xs text-hotel-warmGray">{i.sku ?? 'No SKU'} · {i.category?.name}</span></> },
    { header: 'Supplier', cell: i => i.supplier?.name ?? '—' },
    { header: 'In stock', align: 'right', cell: i => <span className={cn('tabular-nums', lowOf(i) && 'font-medium text-hotel-coral')}>{Number(i.currentStock)} {i.unit}{lowOf(i) && <span className="block text-xs font-normal">Reorder at {Number(i.reorderPoint)}</span>}</span> },
    { header: 'Unit cost', align: 'right', cell: i => <span className="tabular-nums">{money(i.costPrice)}</span> },
    { header: ' ', align: 'right', cell: i => (
      <span className="flex justify-end gap-3 whitespace-nowrap text-xs">
        <button className="underline" onClick={() => setHistory(i)}>History</button>
        {edit && <button className="underline" onClick={() => setAdjust(i)}>Adjust</button>}
        {edit && <button className="underline" onClick={() => setItem({ ...i, costPrice: Number(i.costPrice), sellPrice: i.sellPrice ? Number(i.sellPrice) : '', minStock: Number(i.minStock), reorderPoint: Number(i.reorderPoint) })}>Edit</button>}
      </span>
    ) },
  ];
  const poCols: Column<any>[] = [
    { header: 'Order', cell: p => <span className="font-medium">{p.reference}</span> },
    { header: 'Supplier', cell: p => p.supplier?.name },
    { header: 'Lines', cell: p => p._count?.items },
    { header: 'Expected', cell: p => day(p.expectedAt) },
    { header: 'Status', cell: p => <Status value={p.status} /> },
    { header: 'Total', align: 'right', cell: p => <span className="tabular-nums">{money(p.total, p.currency)}</span> },
    { header: ' ', align: 'right', cell: p => edit && ['DRAFT', 'ORDERED', 'PARTIAL'].includes(p.status) ? <button className="text-xs underline" onClick={() => setReceiving(p)}>Receive</button> : null },
  ];
  const supplierCols: Column<any>[] = [
    { header: 'Supplier', cell: s => <><span className="font-medium">{s.name}</span>{s.isActive === false && <span className="text-xs text-hotel-warmGray"> · Inactive</span>}</> },
    { header: 'Contact', cell: s => s.contactPerson ?? '—' },
    { header: 'Email', cell: s => s.email ?? '—' },
    { header: 'Phone', cell: s => s.phone ?? '—' },
    { header: 'Terms', cell: s => s.paymentTerms ?? '—' },
    { header: ' ', align: 'right', cell: s => edit ? <button className="text-xs underline" onClick={() => setSupplier(s)}>Edit</button> : null },
  ];

  const itemFields: Field[] = [
    { name: 'name', label: 'Name', required: true, half: true },
    { name: 'sku', label: 'SKU', half: true },
    { name: 'categoryId', label: 'Category', type: 'select', required: true, half: true, options: (cats.data ?? []).map(c => ({ value: c.id, label: c.name })) },
    { name: 'supplierId', label: 'Supplier', type: 'select', half: true, options: (suppliers.data ?? []).map(s => ({ value: s.id, label: s.name })) },
    { name: 'unit', label: 'Unit', required: true, half: true, placeholder: 'pcs, kg, L' },
    { name: 'costPrice', label: 'Unit cost', type: 'number', min: 0, step: '0.01', required: true, half: true },
    ...(item?.id ? [] : [{ name: 'currentStock', label: 'Opening stock', type: 'number', min: 0, half: true } as Field]),
    { name: 'minStock', label: 'Minimum stock', type: 'number', min: 0, half: true },
    { name: 'reorderPoint', label: 'Reorder at', type: 'number', min: 0, half: true },
  ];

  const action = tab === 'items' ? <button className="btn-primary" onClick={() => setItem({})}><Plus className="h-4 w-4" aria-hidden />Add item</button>
    : tab === 'orders' ? <button className="btn-primary" onClick={() => setOrdering(true)}><Plus className="h-4 w-4" aria-hidden />New purchase order</button>
    : <button className="btn-primary" onClick={() => setSupplier({})}><Plus className="h-4 w-4" aria-hidden />Add supplier</button>;

  return (
    <>
      <PageHeader eyebrow="Services" title="Stores & purchasing" actions={create ? action : undefined} />
      <div role="tablist" className="mb-4 flex gap-1 border-b">
        {([['items', 'Stock'], ['orders', 'Purchase orders'], ['suppliers', 'Suppliers']] as const).map(([k, n]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn('-mb-px border-b-2 px-3 py-2 text-sm', tab === k ? 'border-hotel-gold font-medium text-hotel-deep' : 'border-transparent text-hotel-warmGray')}>{n}</button>)}
      </div>
      {tab === 'items' && <>
        <Toolbar>
          <SearchBox value={search} onChange={setSearch} placeholder="Item or SKU" />
          <FilterSelect name="Stock level" all="All stock" value={low} onChange={setLow} options={[{ value: '1', label: 'Needs reordering' }]} />
        </Toolbar>
        <DataTable columns={itemCols} rows={rows} loading={items.isLoading} error={items.error} onRetry={() => items.refetch()} rowKey={i => i.id} empty={<Empty title="No items match" />} />
      </>}
      {tab === 'orders' && <>
        <Toolbar><FilterSelect name="Status" all="All statuses" value={pos.filters.status} onChange={v => pos.setFilter('status', v)} options={opts(['DRAFT', 'ORDERED', 'PARTIAL', 'RECEIVED', 'CANCELLED'])} /></Toolbar>
        <DataTable columns={poCols} rows={pos.data?.purchaseOrders} loading={pos.isLoading} error={pos.error} onRetry={() => pos.refetch()} rowKey={p => p.id} pagination={pos.data?.pagination} onPage={pos.setPage} empty={<Empty title="No purchase orders" />} />
      </>}
      {tab === 'suppliers' && <DataTable columns={supplierCols} rows={suppliers.data} loading={suppliers.isLoading} error={suppliers.error} onRetry={() => suppliers.refetch()} rowKey={s => s.id} empty={<Empty title="No suppliers yet" />} />}

      <Drawer open={Boolean(history)} onOpenChange={o => { if (!o) setHistory(null); }} title={history?.name ?? ''} description={`${Number(history?.currentStock ?? 0)} ${history?.unit ?? ''} in stock`}>
        {moves.data?.length ? <ul className="divide-y text-sm">{moves.data.map(m => <li key={m.id} className="flex justify-between gap-3 py-2"><span>{label(m.type)}<span className="block text-xs text-hotel-warmGray">{stamp(m.createdAt)}{m.notes ? ` · ${m.notes}` : ''}</span></span><span className="tabular-nums">{Number(m.quantity)}</span></li>)}</ul> : <Empty title="No movements yet" />}
      </Drawer>
      <NewPurchaseOrder open={ordering} onOpenChange={setOrdering} suppliers={suppliers.data ?? []} items={allItems.data ?? []} />
      <FormDialog open={Boolean(item)} onOpenChange={() => setItem(null)} title={item?.id ? `Edit ${item.name}` : 'Add item'} fields={itemFields} initial={item?.id ? item : undefined} onSubmit={v => save(item.id ? inventoryApi.updateItem(item.id, v) : inventoryApi.createItem(v), 'Item saved')} />
      <FormDialog open={Boolean(adjust)} onOpenChange={() => setAdjust(null)} title={`Adjust ${adjust?.name}`} description={`${Number(adjust?.currentStock ?? 0)} ${adjust?.unit ?? ''} in stock. For a count correction, enter the signed difference.`} initial={{ type: 'OUT' }} fields={[{ name: 'type', label: 'Movement', type: 'select', required: true, half: true, options: opts(['IN', 'OUT', 'ADJUSTMENT', 'WASTE', 'TRANSFER']) }, { name: 'quantity', label: 'Quantity', type: 'number', step: 'any', required: true, half: true }, { name: 'notes', label: 'Notes' }]} submitLabel="Save movement" onSubmit={v => save(inventoryApi.adjustStock(adjust.id, v), 'Stock updated')} />
      <FormDialog open={Boolean(supplier)} onOpenChange={() => setSupplier(null)} title={supplier?.id ? `Edit ${supplier.name}` : 'Add supplier'} initial={supplier?.id ? supplier : undefined} fields={[{ name: 'name', label: 'Name', required: true }, { name: 'contactPerson', label: 'Contact person', half: true }, { name: 'phone', label: 'Phone', type: 'tel', half: true }, { name: 'email', label: 'Email', type: 'email' }, { name: 'address', label: 'Address' }, { name: 'paymentTerms', label: 'Payment terms', placeholder: 'Net 30' }, ...(supplier?.id ? [{ name: 'isActive', label: 'Active', type: 'switch' } as Field] : [])]} onSubmit={v => save(supplier.id ? inventoryApi.updateSupplier(supplier.id, v) : inventoryApi.createSupplier(v), 'Supplier saved')} />
      <Receive po={receiving} onClose={() => setReceiving(null)} />
    </>
  );
}

/** Receive a full or partial delivery against an order's outstanding lines. */
function Receive({ po, onClose }: { po: any; onClose: () => void }) {
  const { save } = useOps();
  const lines: any[] = po?.items ?? [];
  const name = (l: any) => l.item?.name ?? 'Item';
  const outstanding = (l: any) => Math.max(0, Number(l.quantity) - Number(l.receivedQty ?? 0));
  const open = lines.filter(l => outstanding(l) > 0);
  const fields: Field[] = open.map(l => ({ name: l.itemId, label: `${name(l)} (${outstanding(l)} outstanding)`, type: 'number', min: 0, max: outstanding(l), step: 'any' }));
  return (
    <FormDialog open={Boolean(po)} onOpenChange={onClose} title={`Receive ${po?.reference}`} description="Enter what arrived. Anything left stays open on the order." fields={fields} initial={Object.fromEntries(open.map(l => [l.itemId, outstanding(l)]))} submitLabel="Receive into stock"
      onSubmit={v => save(inventoryApi.receivePurchaseOrder(po.id, { items: open.filter(l => Number(v[l.itemId]) > 0).map(l => ({ itemId: l.itemId, receivedQty: Number(v[l.itemId]) })) }), 'Delivery received')} />
  );
}
