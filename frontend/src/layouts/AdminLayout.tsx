import { Suspense, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3, Bell, BedDouble, CalendarDays, ClipboardList, Contact, CreditCard, FileText, Globe, Hotel, LayoutDashboard, Loader2, LogOut, Menu, Newspaper,
  Package, Percent, Receipt, Settings, ShieldCheck, Sparkles, Tags, User, UtensilsCrossed, Wrench, X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useCan } from '@/components/admin/kit';
import { fullName, label } from '@/lib/format';
import { notificationApi } from '@/services/api';
import { cn } from '@/utils/cn';

type Item = { to: string; label: string; icon: typeof Hotel; perm: string };

const GROUPS: { title: string; items: Item[] }[] = [
  { title: 'Front office', items: [
    { to: '/admin', label: 'Today', icon: LayoutDashboard, perm: 'dashboard' },
    { to: '/admin/reservations', label: 'Reservations', icon: ClipboardList, perm: 'reservations' },
    { to: '/admin/calendar', label: 'Room rack', icon: CalendarDays, perm: 'reservations' },
    { to: '/admin/guests', label: 'Guests', icon: Contact, perm: 'guests' },
  ] },
  { title: 'Sales', items: [
    { to: '/admin/inquiries', label: 'Inquiries', icon: Newspaper, perm: 'inquiries' },
    { to: '/admin/quotations', label: 'Quotations', icon: FileText, perm: 'quotations' },
    { to: '/admin/promotions', label: 'Promotions', icon: Percent, perm: 'promotions' },
    { to: '/admin/ota', label: 'OTA channels', icon: Globe, perm: 'ota' },
  ] },
  { title: 'Property', items: [
    { to: '/admin/rooms', label: 'Rooms', icon: Hotel, perm: 'rooms' },
    { to: '/admin/room-types', label: 'Room types', icon: BedDouble, perm: 'roomTypes' },
    { to: '/admin/rate-plans', label: 'Rates', icon: Tags, perm: 'ratePlans' },
    { to: '/admin/housekeeping', label: 'Housekeeping', icon: Sparkles, perm: 'housekeeping' },
    { to: '/admin/maintenance', label: 'Maintenance', icon: Wrench, perm: 'maintenance' },
  ] },
  { title: 'Food & stores', items: [
    { to: '/admin/restaurant', label: 'Restaurant', icon: UtensilsCrossed, perm: 'restaurant' },
    { to: '/admin/inventory', label: 'Inventory', icon: Package, perm: 'inventory' },
  ] },
  { title: 'Finance', items: [
    { to: '/admin/payments', label: 'Payments', icon: CreditCard, perm: 'payments' },
    { to: '/admin/invoices', label: 'Invoices', icon: Receipt, perm: 'invoices' },
    { to: '/admin/reports', label: 'Reports', icon: BarChart3, perm: 'reports' },
  ] },
  { title: 'Administration', items: [
    { to: '/admin/cms', label: 'Website content', icon: Newspaper, perm: 'cms' },
    { to: '/admin/users', label: 'Staff & roles', icon: ShieldCheck, perm: 'users' },
    { to: '/admin/settings', label: 'Settings', icon: Settings, perm: 'settings' },
  ] },
];

export function AdminLayout() {
  const { user, logout } = useAuth();
  const can = useCan();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [drawer, setDrawer] = useState(false);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const { data: unread } = useQuery({ queryKey: ['notifications', 'unread'], queryFn: () => notificationApi.getUnreadCount().then(r => r.data.count as number), refetchInterval: 60_000 });

  useEffect(() => { setDrawer(false); setMenu(false); document.querySelector('#console')?.scrollTo(0, 0); }, [pathname]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenu(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const signOut = async () => { await logout(); navigate('/login', { replace: true }); };

  const nav = (
    <nav aria-label="Console" className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {GROUPS.map(group => {
        const items = group.items.filter(i => can(i.perm));
        if (!items.length) return null;
        return (
          <div key={group.title}>
            <p className="mb-1 px-3 text-[0.66rem] font-semibold uppercase tracking-[0.18em] text-hotel-ivory/50">{group.title}</p>
            {items.map(i => (
              <NavLink key={i.to} to={i.to} end={i.to === '/admin'} className={({ isActive }) => cn('flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors', isActive ? 'bg-white/10 text-white' : 'text-hotel-ivory/75 hover:bg-white/5 hover:text-white')}>
                <i.icon className="h-4 w-4 flex-none" aria-hidden />{i.label}
              </NavLink>
            ))}
          </div>
        );
      })}
    </nav>
  );

  const brand = <Link to="/admin" className="block px-6 py-5 font-serif text-lg text-hotel-ivory">Grand Resort <span className="text-hotel-goldSoft">&amp;</span> Spa</Link>;

  return (
    <div className="flex h-screen bg-hotel-ivory">
      <aside className="hidden w-60 flex-none flex-col bg-hotel-deep lg:flex">{brand}{nav}</aside>

      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-black/50" onClick={() => setDrawer(false)} />
          <aside className="page-enter absolute inset-y-0 left-0 flex w-64 flex-col bg-hotel-deep">
            <button className="absolute right-3 top-4 p-1 text-hotel-ivory" aria-label="Close navigation" onClick={() => setDrawer(false)}><X className="h-5 w-5" /></button>
            {brand}{nav}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 flex-none items-center justify-between border-b bg-white px-4 lg:px-8">
          <button className="p-1 lg:hidden" aria-label="Open navigation" onClick={() => setDrawer(true)}><Menu className="h-5 w-5" /></button>
          <Link to="/" className="link-underline hidden text-sm text-hotel-warmGray lg:inline">View website</Link>
          <div className="flex items-center gap-1">
            <Link to="/admin/notifications" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} className="relative rounded-md p-2 hover:bg-muted">
              <Bell className="h-[18px] w-[18px]" aria-hidden />
              {Boolean(unread) && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-hotel-coral" />}
            </Link>
            <div className="relative" ref={menuRef}>
              <button className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-muted" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(o => !o)}>
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-hotel-forest text-xs font-medium text-hotel-ivory">{user?.firstName?.[0]}{user?.lastName?.[0]}</span>
                <span className="hidden sm:block"><span className="block text-sm leading-tight">{fullName(user)}</span><span className="block text-xs leading-tight text-hotel-warmGray">{label(user?.role)}</span></span>
              </button>
              {menu && (
                <div role="menu" className="page-enter absolute right-0 z-40 mt-1 w-44 rounded-md border bg-white py-1 shadow-lg">
                  <Link role="menuitem" to="/admin/profile" className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-muted"><User className="h-4 w-4" aria-hidden />My profile</Link>
                  <button role="menuitem" onClick={signOut} className="flex w-full items-center gap-2 px-3 py-2 text-sm hover:bg-muted"><LogOut className="h-4 w-4" aria-hidden />Sign out</button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main id="console" className="flex-1 overflow-y-auto">
          <div key={pathname} className="page-enter mx-auto max-w-[1320px] px-4 py-6 lg:px-8 lg:py-8">
            <Suspense fallback={<div className="flex h-[50vh] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-hotel-forest" /></div>}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
    </div>
  );
}
