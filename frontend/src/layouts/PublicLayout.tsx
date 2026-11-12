import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { LogIn, Mail, MapPin, Menu, Phone, X } from 'lucide-react';
import { useProperty } from '@/lib/public';
import { cn } from '@/utils/cn';

const NAV = [
  { to: '/rooms', label: 'Rooms & Villas' },
  { to: '/experiences', label: 'Experiences' },
  { to: '/amenities', label: 'Amenities' },
  { to: '/offers', label: 'Offers' },
  { to: '/about', label: 'Our Story' },
  { to: '/contact', label: 'Contact' },
];

export function PublicLayout() {
  const { pathname } = useLocation();
  const { data } = useProperty();
  const property = data?.property;
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const overHero = pathname === '/' && !scrolled && !menuOpen;

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    setMenuOpen(false);
  }, [pathname]);

  return (
    <div className="flex min-h-screen flex-col bg-hotel-ivory">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:rounded focus:bg-white focus:px-4 focus:py-2">Skip to content</a>

      <header className={cn('fixed inset-x-0 top-0 z-50 transition-[background-color,box-shadow,color] duration-500', overHero ? 'bg-transparent text-white' : 'bg-hotel-ivory/95 text-hotel-deep shadow-[0_1px_0_hsl(var(--border))] backdrop-blur')}>
        <div className="wrap flex h-[72px] items-center justify-between gap-6">
          <Link to="/" className="whitespace-nowrap font-serif text-lg tracking-wide sm:text-xl" aria-label="Grand Resort and Spa, home">
            Grand Resort <span className={overHero ? 'text-hotel-goldSoft' : 'text-hotel-gold'}>&amp;</span> Spa
          </Link>
          <nav aria-label="Main" className="hidden items-center gap-7 lg:flex">
            {NAV.map(n => (
              <NavLink key={n.to} to={n.to} className={({ isActive }) => cn('link-underline pb-0.5 text-[0.92rem]', isActive && 'underline decoration-1 underline-offset-[6px]')}>{n.label}</NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <Link to="/manage-booking" className="link-underline hidden pb-0.5 text-[0.92rem] md:inline">Manage booking</Link>
            <Link to="/login" className={cn('btn ml-2 inline-flex h-9 gap-1.5 border px-3 text-[0.88rem]', overHero ? 'border-white/60 text-white hover:bg-white/10' : 'border-hotel-forest/30 text-hotel-deep hover:bg-hotel-forest/5')}>
              <LogIn className="h-4 w-4" aria-hidden />Sign in
            </Link>
            <Link to="/inquiry" className={cn('btn ml-1 hidden sm:inline-flex', overHero ? 'bg-white/95 text-hotel-deep hover:bg-white' : 'bg-hotel-forest text-hotel-ivory hover:bg-hotel-deep')}>Book your stay</Link>
            <button className="p-2 lg:hidden" aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen} onClick={() => setMenuOpen(o => !o)}>
              {menuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <nav aria-label="Mobile" className="wrap page-enter flex flex-col border-t pb-6 pt-3 lg:hidden">
            {[...NAV, { to: '/manage-booking', label: 'Manage booking' }, { to: '/inquiry', label: 'Book your stay' }, { to: '/login', label: 'Staff sign in' }].map(n => (
              <Link key={n.to} to={n.to} className="py-2.5 font-serif text-xl">{n.label}</Link>
            ))}
          </nav>
        )}
      </header>

      <main id="main" key={pathname} className="page-enter flex-1"><Outlet /></main>

      <footer className="bg-hotel-deep text-hotel-ivory/80">
        <div className="wrap grid gap-10 py-16 md:grid-cols-[1.5fr_1fr_1fr]">
          <div>
            <p className="font-serif text-2xl text-hotel-ivory">Grand Resort &amp; Spa</p>
            <p className="mt-3 max-w-sm text-sm leading-relaxed">{data?.settings?.hotel_tagline ?? 'Barefoot luxury on Boracay’s White Beach'}</p>
          </div>
          <div>
            <p className="eyebrow mb-4 text-hotel-goldSoft">Find us</p>
            <ul className="space-y-3 text-sm">
              {property && <li className="flex gap-2.5"><MapPin className="mt-0.5 h-4 w-4 flex-none" aria-hidden />{property.address}, {property.city}</li>}
              {property?.phone && <li className="flex gap-2.5"><Phone className="mt-0.5 h-4 w-4 flex-none" aria-hidden /><a className="link-underline" href={`tel:${property.phone.replace(/\s/g, '')}`}>{property.phone}</a></li>}
              {property?.email && <li className="flex gap-2.5"><Mail className="mt-0.5 h-4 w-4 flex-none" aria-hidden /><a className="link-underline" href={`mailto:${property.email}`}>{property.email}</a></li>}
            </ul>
          </div>
          <div>
            <p className="eyebrow mb-4 text-hotel-goldSoft">Explore</p>
            <ul className="grid grid-cols-2 gap-2 text-sm md:grid-cols-1">
              {NAV.map(n => <li key={n.to}><Link className="link-underline" to={n.to}>{n.label}</Link></li>)}
            </ul>
          </div>
        </div>
        <div className="border-t border-white/10">
          <div className="wrap flex flex-col justify-between gap-2 py-5 text-xs text-hotel-ivory/60 sm:flex-row">
            <span>© {new Date().getFullYear()} Grand Resort &amp; Spa. All rates in Philippine pesos.</span>
            <Link to="/login" className="link-underline">Staff sign in</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
