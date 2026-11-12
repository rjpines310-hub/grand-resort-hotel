import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { ConfirmDialog, Empty, Field, FilterSelect, FormDialog, opts, PageHeader, Panel, Skeleton, useCan, useOps } from '@/components/admin/kit';
import { useTable } from '@/components/admin/data';
import { label, stamp } from '@/lib/format';
import { notificationApi } from '@/services/api';
import { cn } from '@/utils/cn';

const parse = (value: string) => { try { return JSON.parse(value); } catch { return {}; } };

export function Notifications() {
  const can = useCan();
  const { save, act } = useOps();
  const [tab, setTab] = useState<'inbox' | 'templates'>('inbox');
  const [template, setTemplate] = useState<any>(null);
  const [removing, setRemoving] = useState<any>(null);
  const table = useTable('notifications', notificationApi.list, { status: '' });
  const templates = useQuery({ queryKey: ['notifications', 'templates'], queryFn: () => notificationApi.listTemplates().then(r => r.data.templates as any[]), enabled: tab === 'templates' });
  const list: any[] = table.data?.notifications ?? [];
  const manage = can('settings', 'EDIT') || can('notifications', 'MANAGE');

  const fields: Field[] = [
    { name: 'name', label: 'Name', required: true, half: true },
    { name: 'type', label: 'Channel', type: 'select', options: opts(['EMAIL', 'SMS', 'IN_APP']), required: true, half: true },
    { name: 'subject', label: 'Subject' },
    { name: 'content', label: 'Message', type: 'textarea', required: true, hint: 'Use {{guestName}}, {{reference}} and similar placeholders.' },
  ];

  return (
    <>
      <PageHeader eyebrow="Team" title="Notifications" actions={tab === 'inbox'
        ? <button className="btn-outline" onClick={() => act(() => notificationApi.markAllAsRead(), 'All marked as read')}>Mark all read</button>
        : manage ? <button className="btn-primary" onClick={() => setTemplate({})}><Plus className="h-4 w-4" aria-hidden />New template</button> : undefined} />
      <div role="tablist" className="mb-4 flex gap-1 border-b">
        {([['inbox', 'Inbox'], ['templates', 'Templates']] as const).map(([k, n]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn('-mb-px border-b-2 px-3 py-2 text-sm', tab === k ? 'border-hotel-gold font-medium text-hotel-deep' : 'border-transparent text-hotel-warmGray')}>{n}</button>)}
      </div>
      {tab === 'inbox' ? (
        <>
          <div className="mb-3 max-w-xs"><FilterSelect name="Status" all="All" value={table.filters.status} onChange={v => table.setFilter('status', v)} options={opts(['PENDING', 'SENT', 'FAILED', 'READ'])} /></div>
          {table.isLoading ? <Skeleton className="h-64 rounded-lg" /> : list.length === 0 ? <Empty title="You’re all caught up" /> : (
            <ul className="divide-y rounded-lg border bg-white">
              {list.map(n => (
                <li key={n.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
                  <span className="min-w-0">
                    <span className={cn('block', !n.readAt && 'font-medium text-hotel-deep')}>{n.title}</span>
                    <span className="block text-hotel-warmGray">{n.message}</span>
                    <span className="mt-0.5 block text-xs text-hotel-warmGray">{label(n.type)} · {stamp(n.createdAt)}</span>
                  </span>
                  {!n.readAt && <button className="flex-none text-xs underline" onClick={() => act(() => notificationApi.markAsRead(n.id), 'Marked as read')}>Mark read</button>}
                </li>
              ))}
            </ul>
          )}
          {table.data?.pagination?.totalPages > 1 && (
            <div className="mt-3 flex items-center justify-end gap-2 text-sm">
              <button className="btn-outline btn-sm" disabled={table.page <= 1} onClick={() => table.setPage(table.page - 1)}>Previous</button>
              <span className="tabular-nums">{table.page} / {table.data.pagination.totalPages}</span>
              <button className="btn-outline btn-sm" disabled={table.page >= table.data.pagination.totalPages} onClick={() => table.setPage(table.page + 1)}>Next</button>
            </div>
          )}
        </>
      ) : templates.isLoading ? <Skeleton className="h-64 rounded-lg" /> : !templates.data?.length ? <Empty title="No templates yet" /> : (
        <div className="grid gap-4 md:grid-cols-2">
          {templates.data.map(t => {
            const v = parse(t.value);
            return (
              <Panel key={t.id} title={v.name ?? t.key} action={manage && <span className="flex gap-3 text-xs"><button className="underline" onClick={() => setTemplate({ id: t.id, ...v })}>Edit</button><button className="underline" onClick={() => setRemoving({ id: t.id, name: v.name ?? t.key })}>Delete</button></span>}>
                <p className="text-xs text-hotel-warmGray">{label(v.type)}{v.subject ? ` · ${v.subject}` : ''}</p>
                <p className="mt-1.5 line-clamp-3 whitespace-pre-line text-sm">{v.content}</p>
              </Panel>
            );
          })}
        </div>
      )}
      <FormDialog open={Boolean(template)} onOpenChange={() => setTemplate(null)} title={template?.id ? `Edit ${template.name}` : 'New template'} fields={fields} initial={template?.id ? template : { type: 'EMAIL' }} onSubmit={v => save(template.id ? notificationApi.updateTemplate(template.id, v) : notificationApi.createTemplate(v), 'Template saved')} />
      <ConfirmDialog open={Boolean(removing)} onOpenChange={() => setRemoving(null)} danger title={`Delete ${removing?.name}?`} confirmLabel="Delete" onConfirm={() => save(notificationApi.deleteTemplate(removing.id), 'Template deleted')} />
    </>
  );
}
