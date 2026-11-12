import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Plus } from 'lucide-react';
import { Column, ConfirmDialog, DataTable, Empty, FormDialog, opts, PageHeader, Panel, Skeleton, Status, useCan, useOps } from '@/components/admin/kit';
import { Drawer, useRoomTypeOptions, useTable } from '@/components/admin/data';
import { dayShort, label, money, stamp } from '@/lib/format';
import { otaApi, ratePlanApi } from '@/services/api';

const PROVIDERS = opts(['BOOKING_COM', 'AGODA', 'EXPEDIA', 'AIRBNB', 'OTHER']);

export function OTAIntegrations() {
  const can = useCan();
  const { save, act } = useOps();
  const { options: typeOptions } = useRoomTypeOptions();
  const [account, setAccount] = useState<any>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [modal, setModal] = useState<'room' | 'rate' | 'delete' | null>(null);
  const accounts = useQuery({ queryKey: ['ota', 'accounts'], queryFn: () => otaApi.listAccounts().then(r => r.data.accounts as any[]) });
  const reservations = useTable('ota-reservations', otaApi.listReservations, {});
  const rooms = useQuery({ queryKey: ['ota', 'rooms', openId], queryFn: () => otaApi.listRoomMappings(openId!).then(r => r.data.mappings as any[]), enabled: Boolean(openId) });
  const rates = useQuery({ queryKey: ['ota', 'rates', openId], queryFn: () => otaApi.listRateMappings(openId!).then(r => r.data.mappings as any[]), enabled: Boolean(openId) });
  const logs = useQuery({ queryKey: ['ota', 'logs', openId], queryFn: () => otaApi.getSyncLogs(openId!).then(r => r.data.logs as any[]), enabled: Boolean(openId) });
  const plans = useQuery({ queryKey: ['rate-plans', 'options'], queryFn: () => ratePlanApi.list().then(r => r.data.ratePlans as any[]), enabled: modal === 'rate' });
  const current = accounts.data?.find(a => a.id === openId);
  const edit = can('ota', 'EDIT');

  const resCols: Column<any>[] = [
    { header: 'OTA reference', cell: r => <span className="font-medium">{r.externalRef}</span> },
    { header: 'Guest', cell: r => r.guestName },
    { header: 'Stay', cell: r => `${dayShort(r.checkInDate)} – ${dayShort(r.checkOutDate)}` },
    { header: 'Room', cell: r => r.roomTypeName },
    { header: 'Amount', align: 'right', cell: r => <span className="tabular-nums">{money(r.totalAmount, r.currency)}</span> },
    { header: ' ', align: 'right', cell: r => r.reservationId ? <span className="text-xs text-hotel-warmGray">Imported {stamp(r.importedAt)}</span> : edit ? <button className="text-xs underline" onClick={() => act(() => otaApi.importReservation(r.id), 'Reservation imported')}>Import</button> : null },
  ];

  return (
    <>
      <PageHeader eyebrow="Sales" title="Channels" actions={can('ota', 'CREATE') ? <button className="btn-primary" onClick={() => setAccount({})}><Plus className="h-4 w-4" aria-hidden />Add channel</button> : undefined} />
      <p className="mb-5 flex gap-2.5 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" aria-hidden />
        <span>No live channel-manager connection is set up yet, so availability and rates do not sync automatically. Mappings and account details can be prepared here, and a sync attempt will report that it did not run.</span>
      </p>
      {accounts.isLoading ? <Skeleton className="h-40 rounded-lg" /> : (
        <div className="mb-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {accounts.data?.map(a => (
            <button key={a.id} onClick={() => setOpenId(a.id)} className="rounded-lg border bg-white p-4 text-left transition-transform hover:-translate-y-0.5">
              <span className="flex items-baseline justify-between"><span className="font-serif text-lg text-hotel-deep">{a.name}</span><span className="text-xs text-hotel-warmGray">{label(a.provider)}</span></span>
              <span className="mt-1 block text-xs text-hotel-warmGray">{a.isActive ? 'Active' : 'Paused'} · {a.hasCredentials ? 'Credentials saved' : 'No credentials'} · last sync {a.lastSyncAt ? stamp(a.lastSyncAt) : 'never'}</span>
            </button>
          ))}
          {accounts.data?.length === 0 && <div className="md:col-span-2 xl:col-span-3"><Empty title="No channels added" /></div>}
        </div>
      )}
      <Panel title="Channel reservations" flush>
        <DataTable columns={resCols} rows={reservations.data?.reservations} loading={reservations.isLoading} error={reservations.error} rowKey={r => r.id} pagination={reservations.data?.pagination} onPage={reservations.setPage} empty={<Empty title="No channel reservations received" />} />
      </Panel>

      <Drawer open={Boolean(openId)} onOpenChange={o => { if (!o) setOpenId(null); }} title={current?.name ?? ''} description={current && label(current.provider)}>
        {current && (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap gap-2">
              {edit && <button className="btn-outline btn-sm" onClick={() => act(() => otaApi.sync(current.id, { type: 'ALL' }), 'Sync finished')}>Attempt sync</button>}
              {edit && <button className="btn-outline btn-sm" onClick={() => setAccount(current)}>Edit</button>}
              {can('ota', 'DELETE') && <button className="btn-ghost btn-sm text-hotel-coral" onClick={() => setModal('delete')}>Remove</button>}
            </div>
            <Panel title="Room mappings" flush action={edit && <button className="text-xs underline" onClick={() => setModal('room')}>Add</button>}>
              {rooms.data?.length ? <ul className="divide-y">{rooms.data.map(m => <li key={m.id} className="flex justify-between px-4 py-2.5"><span>{m.roomType?.name ?? m.roomTypeId} → {m.externalRoomName ?? m.externalRoomId}</span>{edit && <button className="text-xs underline" onClick={() => act(() => otaApi.deleteRoomMapping(current.id, m.id), 'Mapping removed')}>Remove</button>}</li>)}</ul> : <Empty title="No room mappings" />}
            </Panel>
            <Panel title="Rate mappings" flush action={edit && <button className="text-xs underline" onClick={() => setModal('rate')}>Add</button>}>
              {rates.data?.length ? <ul className="divide-y">{rates.data.map(m => <li key={m.id} className="flex justify-between px-4 py-2.5"><span>{m.ratePlan?.name ?? m.ratePlanId} → {m.externalRateName ?? m.externalRateId}</span>{edit && <button className="text-xs underline" onClick={() => act(() => otaApi.deleteRateMapping(current.id, m.id), 'Mapping removed')}>Remove</button>}</li>)}</ul> : <Empty title="No rate mappings" />}
            </Panel>
            <Panel title="Sync log" flush>
              {logs.data?.length ? <ul className="divide-y">{logs.data.map(l => <li key={l.id} className="px-4 py-2.5"><span className="flex items-center justify-between">{label(l.type)}<Status value={l.status} /></span><span className="block text-xs text-hotel-warmGray">{stamp(l.startedAt)}{l.errorMessage ? ` · ${l.errorMessage}` : ''}</span></li>)}</ul> : <Empty title="Never synced" />}
            </Panel>
          </div>
        )}
      </Drawer>
      <FormDialog open={Boolean(account)} onOpenChange={() => setAccount(null)} title={account?.id ? `Edit ${account.name}` : 'Add channel'} initial={account?.id ? account : { provider: 'BOOKING_COM' }}
        fields={[...(account?.id ? [] : [{ name: 'provider', label: 'Provider', type: 'select' as const, options: PROVIDERS, required: true }]), { name: 'name', label: 'Display name', required: true }, { name: 'apiKey', label: 'API key', type: 'password', hint: account?.id ? 'Leave empty to keep the saved key' : undefined }, { name: 'hotelId', label: 'Property ID on the channel' }, ...(account?.id ? [{ name: 'isActive', label: 'Active', type: 'switch' as const }] : [])]}
        onSubmit={({ apiKey, hotelId, ...v }) => { const credentials = apiKey || hotelId ? { apiKey, hotelId } : undefined; return save(account.id ? otaApi.updateAccount(account.id, { name: v.name, isActive: v.isActive, ...(credentials ? { credentials } : {}) }) : otaApi.createAccount({ ...v, credentials: credentials ?? {} }), 'Channel saved'); }} />
      {current && <FormDialog open={modal === 'room'} onOpenChange={() => setModal(null)} title="Map room type" fields={[{ name: 'roomTypeId', label: 'Our room type', type: 'select', options: typeOptions, required: true }, { name: 'externalRoomId', label: 'Channel room ID', required: true }, { name: 'externalRoomName', label: 'Channel room name' }]} onSubmit={v => save(otaApi.createRoomMapping(current.id, v), 'Mapping added')} />}
      {current && <FormDialog open={modal === 'rate'} onOpenChange={() => setModal(null)} title="Map rate plan" fields={[{ name: 'ratePlanId', label: 'Our rate plan', type: 'select', options: (plans.data ?? []).map(p => ({ value: p.id, label: `${p.roomType?.name}: ${p.name}` })), required: true }, { name: 'externalRateId', label: 'Channel rate ID', required: true }, { name: 'externalRateName', label: 'Channel rate name' }]} onSubmit={v => save(otaApi.createRateMapping(current.id, v), 'Mapping added')} />}
      {current && <ConfirmDialog open={modal === 'delete'} onOpenChange={() => setModal(null)} danger title={`Remove ${current.name}?`} confirmLabel="Remove" onConfirm={async () => { await save(otaApi.deleteAccount(current.id), 'Channel removed'); setOpenId(null); }} />}
    </>
  );
}
