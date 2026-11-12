import { FormEvent, ReactNode, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, BedDouble, Maximize2, Users } from 'lucide-react';
import { addDays, money, ymd } from '@/lib/format';
import { Reveal, useParallax } from '@/lib/motion';
import { RoomType } from '@/lib/public';
import { cn } from '@/utils/cn';

export type Stay = { checkIn: string; checkOut: string; adults: number; children: number; rooms: number };

export const stayQuery = (s: Stay) => new URLSearchParams({ checkIn: s.checkIn, checkOut: s.checkOut, adults: String(s.adults), children: String(s.children), rooms: String(s.rooms) }).toString();

export function defaultStay(): Stay {
  const today = new Date();
  return { checkIn: ymd(addDays(today, 14)), checkOut: ymd(addDays(today, 17)), adults: 2, children: 0, rooms: 1 };
}

/** The availability search. Lives on the hero, the Rooms page and anywhere a stay starts. */
export function BookingBar({ initial, className, onSearch }: { initial?: Partial<Stay>; className?: string; onSearch?: (s: Stay) => void }) {
  const navigate = useNavigate();
  const [stay, setStay] = useState<Stay>({ ...defaultStay(), ...initial });
  const [error, setError] = useState('');
  const today = ymd();

  const set = (patch: Partial<Stay>) => { setStay(s => ({ ...s, ...patch })); setError(''); };

  const changeCheckIn = (checkIn: string) => {
    // Keep at least one night when the arrival date moves past departure.
    const out = checkIn && stay.checkOut <= checkIn ? ymd(addDays(new Date(`${checkIn}T12:00:00`), 1)) : stay.checkOut;
    set({ checkIn, checkOut: out });
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!stay.checkIn || !stay.checkOut) return setError('Choose your arrival and departure dates.');
    if (stay.checkIn < today) return setError('Arrival cannot be in the past.');
    if (stay.checkOut <= stay.checkIn) return setError('Departure must be after arrival.');
    if (onSearch) onSearch(stay);
    else navigate(`/rooms?${stayQuery(stay)}`);
  };

  const label = 'mb-1 block text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-hotel-warmGray';
  const input = 'w-full bg-transparent text-[0.95rem] text-hotel-deep focus:outline-none';
  const cell = 'border-b border-border px-4 py-3 focus-within:bg-hotel-cream/60 lg:border-b-0 lg:border-r';

  return (
    <form onSubmit={submit} aria-label="Check availability" className={cn('rounded-md bg-white shadow-[0_18px_50px_-18px_rgba(14,42,35,0.45)]', className)}>
      <div className="grid grid-cols-2 lg:grid-cols-[1.2fr_1.2fr_.8fr_.8fr_.8fr_auto]">
        <div className={cell}><label className={label} htmlFor="bb-in">Arrive</label><input id="bb-in" className={input} type="date" min={today} value={stay.checkIn} onChange={e => changeCheckIn(e.target.value)} /></div>
        <div className={cell}><label className={label} htmlFor="bb-out">Depart</label><input id="bb-out" className={input} type="date" min={stay.checkIn || today} value={stay.checkOut} onChange={e => set({ checkOut: e.target.value })} /></div>
        <div className={cell}><label className={label} htmlFor="bb-ad">Adults</label><select id="bb-ad" className={input} value={stay.adults} onChange={e => set({ adults: +e.target.value })}>{[1, 2, 3, 4, 5, 6, 7, 8].map(n => <option key={n}>{n}</option>)}</select></div>
        <div className={cell}><label className={label} htmlFor="bb-ch">Children</label><select id="bb-ch" className={input} value={stay.children} onChange={e => set({ children: +e.target.value })}>{[0, 1, 2, 3, 4].map(n => <option key={n}>{n}</option>)}</select></div>
        <div className={cn(cell, 'col-span-2 lg:col-span-1')}><label className={label} htmlFor="bb-rm">Rooms</label><select id="bb-rm" className={input} value={stay.rooms} onChange={e => set({ rooms: +e.target.value })}>{[1, 2, 3, 4, 5].map(n => <option key={n}>{n}</option>)}</select></div>
        <button type="submit" className="col-span-2 flex items-center justify-center gap-2 rounded-b-md bg-hotel-forest px-7 py-4 text-sm font-medium text-hotel-ivory transition-colors hover:bg-hotel-deep lg:col-span-1 lg:rounded-b-none lg:rounded-r-md">
          Check availability <ArrowRight className="h-4 w-4" aria-hidden />
        </button>
      </div>
      {error && <p role="alert" className="border-t px-4 py-2 text-sm text-hotel-coral">{error}</p>}
    </form>
  );
}

export function SectionHeading({ eyebrow, title, intro, center }: { eyebrow?: string; title: string; intro?: string; center?: boolean }) {
  return (
    <Reveal className={cn('mb-10 max-w-2xl md:mb-14', center && 'mx-auto text-center')}>
      {eyebrow && <p className="eyebrow mb-3">{eyebrow}</p>}
      <h2 className="display text-3xl text-hotel-deep md:text-[2.75rem]">{title}</h2>
      {intro && <p className="mt-4 leading-relaxed text-hotel-warmGray">{intro}</p>}
    </Reveal>
  );
}

/** Interior-page masthead with a slow parallax photograph. */
export function PageHero({ image, eyebrow, title, intro }: { image: string; eyebrow: string; title: string; intro?: string }) {
  const parallax = useParallax<HTMLImageElement>(0.08);
  return (
    <section className="relative flex h-[58vh] min-h-[380px] items-end overflow-hidden bg-hotel-deep text-white">
      <img ref={parallax} src={image} alt="" className="absolute inset-0 h-full w-full scale-[1.14] object-cover" />
      <div className="absolute inset-0 bg-gradient-to-t from-hotel-deep/85 via-hotel-deep/25 to-hotel-deep/40" />
      <div className="wrap relative pb-12 md:pb-16">
        <p className="rise-in eyebrow mb-3 text-hotel-goldSoft">{eyebrow}</p>
        <h1 className="rise-in display max-w-3xl text-4xl md:text-6xl" style={{ '--rise-delay': '90ms' } as React.CSSProperties}>{title}</h1>
        {intro && <p className="rise-in mt-4 max-w-xl text-white/85" style={{ '--rise-delay': '180ms' } as React.CSSProperties}>{intro}</p>}
      </div>
    </section>
  );
}

export function RoomFacts({ room, className }: { room: RoomType; className?: string }) {
  const item = 'inline-flex items-center gap-1.5';
  return (
    <ul className={cn('flex flex-wrap gap-x-5 gap-y-1 text-sm text-hotel-warmGray', className)}>
      {room.sizeSqm != null && <li className={item}><Maximize2 className="h-3.5 w-3.5" aria-hidden />{Number(room.sizeSqm)} m²</li>}
      <li className={item}><Users className="h-3.5 w-3.5" aria-hidden />Sleeps {room.maxOccupancy}</li>
      {room.bedConfiguration && <li className={item}><BedDouble className="h-3.5 w-3.5" aria-hidden />{room.bedConfiguration}</li>}
    </ul>
  );
}

export const FromRate = ({ value }: { value: string | number }) => (
  <p className="text-sm text-hotel-warmGray">From <span className="font-serif text-xl text-hotel-deep">{money(value)}</span> / night</p>
);

export function Notice({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'error' }) {
  return <div role={tone === 'error' ? 'alert' : undefined} className={cn('rounded-md px-4 py-3 text-sm', tone === 'error' ? 'bg-red-50 text-red-800' : 'bg-hotel-sand/70 text-hotel-deep')}>{children}</div>;
}

export const TextLink = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="group inline-flex items-center gap-2 text-sm font-medium text-hotel-forest">
    <span className="link-underline pb-0.5">{children}</span>
    <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" aria-hidden />
  </Link>
);
