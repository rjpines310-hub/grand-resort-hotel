import { ReactNode, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useCan } from '@/components/admin/kit';
import { fullName } from '@/lib/format';
import { roomApi, roomTypeApi, userApi } from '@/services/api';

/** Paged, filterable list state that resets to page 1 whenever a filter changes. */
export function useTable<F extends Record<string, string>>(key: string, fetcher: (params: any) => Promise<any>, initial: F, limit = 20) {
  const [filters, setFilters] = useState<F>(initial);
  const [page, setPage] = useState(1);
  const setFilter = (name: keyof F, value: string) => { setFilters(f => ({ ...f, [name]: value })); setPage(1); };
  const params = Object.fromEntries(Object.entries({ ...filters, page, limit }).filter(([, v]) => v !== ''));
  const query = useQuery({ queryKey: [key, params], queryFn: () => fetcher(params).then(r => r.data), placeholderData: keepPreviousData });
  return { filters, setFilter, page, setPage, ...query };
}

export const useRoomTypeOptions = () => {
  const can = useCan();
  const { data } = useQuery({ queryKey: ['room-types', 'options'], queryFn: () => roomTypeApi.list({ limit: 50 }).then(r => r.data.roomTypes as any[]), staleTime: 60_000, enabled: can('roomTypes') });
  return { roomTypes: data ?? [], options: (data ?? []).map(t => ({ value: t.id, label: t.name })) };
};

export const useRooms = () => {
  const can = useCan();
  const { data } = useQuery({ queryKey: ['rooms', 'all'], queryFn: () => roomApi.list({ limit: 100 }).then(r => r.data.rooms as any[]), staleTime: 15_000, enabled: can('rooms') });
  return data ?? [];
};

export const useStaff = (role?: string) => {
  const { data } = useQuery({ queryKey: ['staff', role], queryFn: () => userApi.staff(role).then(r => r.data.staff as any[]), staleTime: 60_000 });
  return (data ?? []).map(s => ({ value: s.id as string, label: fullName(s) }));
};

/** Slide-over panel for working a single record without losing the list behind it. */
export function Drawer({ open, onOpenChange, title, description, children }: { open: boolean; onOpenChange: (o: boolean) => void; title: ReactNode; description?: ReactNode; children: ReactNode }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="left-auto right-0 top-0 h-full max-h-none w-full max-w-xl translate-x-0 translate-y-0 content-start gap-4 overflow-y-auto rounded-none data-[state=closed]:slide-out-to-left-0 data-[state=closed]:slide-out-to-top-0 data-[state=open]:slide-in-from-left-0 data-[state=open]:slide-in-from-top-0 sm:rounded-none">
        <div className="pr-8">
          <DialogTitle className="font-serif text-2xl font-medium text-hotel-deep">{title}</DialogTitle>
          {description ? <DialogDescription asChild><div className="mt-0.5">{description}</div></DialogDescription> : <DialogDescription className="sr-only">Details</DialogDescription>}
        </div>
        {children}
      </DialogContent>
    </Dialog>
  );
}
