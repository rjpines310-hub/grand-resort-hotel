import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { Column, ConfirmDialog, DataTable, Empty, Field, FilterSelect, FormDialog, opts, PageHeader, Status, Toolbar, useCan, useOps } from '@/components/admin/kit';
import { label, stamp } from '@/lib/format';
import { cmsApi } from '@/services/api';

const TYPES = ['PAGE', 'BANNER', 'ROOM_DESCRIPTION', 'AMENITY', 'GALLERY', 'PROMOTION', 'PACKAGE', 'TESTIMONIAL', 'FAQ', 'POLICY', 'CONTACT', 'SEO'];

/** Plain copy is stored as { body }; structured entries are edited as JSON. */
const toText = (c: any) => (typeof c?.body === 'string' && Object.keys(c).length === 1 ? c.body : c ? JSON.stringify(c, null, 2) : '');
const fromText = (t: string) => {
  const s = (t ?? '').trim();
  if (s.startsWith('{') || s.startsWith('[')) {
    try { return JSON.parse(s); } catch { throw new Error('This looks like JSON but has a syntax error.'); }
  }
  return { body: t };
};

export function CMS() {
  const can = useCan();
  const { save, act } = useOps();
  const [type, setType] = useState('');
  const [form, setForm] = useState<any>(null);
  const [removing, setRemoving] = useState<any>(null);
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['cms', type], queryFn: () => cmsApi.listContent(type ? { type } : {}).then(r => r.data.content as any[]) });
  const edit = can('cms', 'EDIT');

  const fields: Field[] = [
    { name: 'type', label: 'Type', type: 'select', options: opts(TYPES), required: true, half: true },
    { name: 'slug', label: 'Slug', half: true, hint: 'Web address; created from the title if empty' },
    { name: 'title', label: 'Title', required: true },
    { name: 'text', label: 'Content', type: 'textarea', required: true },
    { name: 'seoTitle', label: 'SEO title' },
    { name: 'seoDescription', label: 'SEO description', type: 'textarea' },
  ];

  const columns: Column<any>[] = [
    { header: 'Title', cell: c => <><span className="font-medium">{c.title}</span>{c.slug && <span className="block text-xs text-hotel-warmGray">/{c.slug}</span>}</> },
    { header: 'Type', cell: c => label(c.type) },
    { header: 'Updated', cell: c => stamp(c.updatedAt) },
    { header: 'State', cell: c => <Status value={c.isPublished ? 'PUBLISHED' : 'DRAFT'} /> },
    { header: ' ', align: 'right', cell: c => edit ? (
      <span className="flex justify-end gap-3 whitespace-nowrap text-xs">
        <button className="underline" onClick={() => act(() => (c.isPublished ? cmsApi.unpublishContent(c.id) : cmsApi.publishContent(c.id)), c.isPublished ? 'Unpublished' : 'Published')}>{c.isPublished ? 'Unpublish' : 'Publish'}</button>
        <button className="underline" onClick={() => setForm({ ...c, text: toText(c.content) })}>Edit</button>
        {can('cms', 'DELETE') && <button className="underline" onClick={() => setRemoving(c)}>Delete</button>}
      </span>
    ) : null },
  ];

  return (
    <>
      <PageHeader eyebrow="Marketing" title="Website content" description="Drafts stay private until published." actions={can('cms', 'CREATE') ? <button className="btn-primary" onClick={() => setForm({})}><Plus className="h-4 w-4" aria-hidden />New entry</button> : undefined} />
      <Toolbar><FilterSelect name="Type" all="All content" value={type} onChange={setType} options={opts(TYPES)} /></Toolbar>
      <DataTable columns={columns} rows={data} loading={isLoading} error={error} onRetry={() => refetch()} rowKey={c => c.id} empty={<Empty title="No content here yet" />} />
      <FormDialog wide open={Boolean(form)} onOpenChange={() => setForm(null)} title={form?.id ? `Edit ${form.title}` : 'New entry'} fields={fields} initial={form?.id ? form : { type: 'PAGE' }} onSubmit={async ({ text, ...v }) => {
        const body = { type: v.type, slug: v.slug || undefined, title: v.title, seoTitle: v.seoTitle || undefined, seoDescription: v.seoDescription || undefined, content: fromText(text) };
        return save(form.id ? cmsApi.updateContent(form.id, body) : cmsApi.createContent(body), 'Content saved');
      }} />
      <ConfirmDialog open={Boolean(removing)} onOpenChange={() => setRemoving(null)} danger title={`Delete ${removing?.title}?`} confirmLabel="Delete" onConfirm={() => save(cmsApi.deleteContent(removing.id), 'Content deleted')} />
    </>
  );
}
