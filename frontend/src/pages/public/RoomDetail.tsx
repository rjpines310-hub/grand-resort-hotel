import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { BookingBar, FromRate, Notice, RoomFacts, SectionHeading, stayQuery } from '@/components/public/site';
import { Reveal } from '@/lib/motion';
import { money } from '@/lib/format';
import { publicApi } from '@/services/api';

export function RoomDetail() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const [active, setActive] = useState(0);
  const { data, isLoading, error } = useQuery({ queryKey: ['public', 'room', id], queryFn: () => publicApi.roomType(id!).then(r => r.data) });

  if (isLoading) return <div className="wrap pt-28"><div className="shimmer h-[60vh] rounded-sm" /></div>;
  if (error || !data) {
    return <div className="wrap pb-20 pt-32"><Notice tone="error">We couldn’t find that room. <Link to="/rooms" className="underline">See all rooms</Link>.</Notice></div>;
  }

  const room = data.roomType;
  const initial = params.get('checkIn')
    ? { checkIn: params.get('checkIn')!, checkOut: params.get('checkOut')!, adults: Number(params.get('adults') ?? 2), children: Number(params.get('children') ?? 0), rooms: Number(params.get('rooms') ?? 1) }
    : undefined;

  return (
    <>
      <div className="wrap pt-24 md:pt-28">
        <nav aria-label="Breadcrumb" className="mb-4 text-sm text-hotel-warmGray"><Link to="/rooms" className="link-underline">Rooms &amp; Villas</Link> <span aria-hidden>/</span> {room.name}</nav>
        <div className="aspect-[16/8] overflow-hidden rounded-sm bg-hotel-sand"><img key={active} src={room.images[active]} alt={room.name} className="page-enter h-full w-full object-cover" /></div>
        {room.images.length > 1 && (
          <div className="mt-3 flex gap-3">
            {room.images.map((src: string, i: number) => (
              <button key={src} onClick={() => setActive(i)} aria-label={`Show photo ${i + 1}`} aria-pressed={i === active} className={`h-16 w-24 overflow-hidden rounded-sm ring-offset-2 transition ${i === active ? 'ring-2 ring-hotel-gold' : 'opacity-70 hover:opacity-100'}`}>
                <img src={src} alt="" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>

      <section className="wrap grid gap-12 py-12 md:grid-cols-12 md:py-16">
        <div className="md:col-span-7">
          <h1 className="display text-4xl text-hotel-deep md:text-5xl">{room.name}</h1>
          <RoomFacts room={room} className="mt-4" />
          <p className="mt-6 text-lg leading-relaxed text-hotel-warmGray">{room.description}</p>
          <h2 className="mt-10 font-serif text-xl text-hotel-deep">In your room</h2>
          <ul className="mt-4 grid gap-x-8 gap-y-2.5 sm:grid-cols-2">
            {room.amenities.map((a: string) => <li key={a} className="flex items-center gap-2.5 text-sm"><Check className="h-4 w-4 flex-none text-hotel-gold" aria-hidden />{a}</li>)}
          </ul>
        </div>
        <aside className="md:col-span-5">
          <div className="sticky top-24 rounded-sm border bg-white p-6">
            <FromRate value={room.baseRate} />
            <h2 className="mt-5 text-sm font-semibold text-hotel-deep">Ways to book</h2>
            <ul className="mt-2 divide-y text-sm">
              {room.ratePlans.map((p: any) => (
                <li key={p.id} className="py-3">
                  <div className="flex justify-between gap-3"><span className="font-medium">{p.name}</span><span className="tabular-nums">{money(p.baseRate)}</span></div>
                  {p.description && <p className="mt-0.5 text-hotel-warmGray">{p.description}</p>}
                  {p.cancellationPolicy && <p className="mt-0.5 text-xs text-hotel-warmGray">{p.cancellationPolicy}</p>}
                </li>
              ))}
            </ul>
            <Link to={`/inquiry?roomTypeId=${room.id}${initial ? `&${stayQuery(initial)}` : ''}`} className="btn-primary mt-4 w-full">Request this room</Link>
            <p className="mt-3 text-xs text-hotel-warmGray">Our reservations team confirms your request and sends a formal quotation by email. Rates exclude VAT and service charge.</p>
          </div>
        </aside>
      </section>

      <section className="bg-hotel-cream py-14">
        <div className="wrap">
          <p className="eyebrow mb-4">Check your dates</p>
          <BookingBar initial={initial} />
        </div>
      </section>

      {data.related.length > 0 && (
        <section className="wrap py-16 md:py-20">
          <SectionHeading eyebrow="Also consider" title="Other places to stay" />
          <div className="grid gap-6 md:grid-cols-3">
            {data.related.map((r: any, i: number) => (
              <Reveal key={r.id} delay={i * 90}>
                <Link to={`/rooms/${r.id}`} className="img-zoom block">
                  <div className="aspect-[3/2] overflow-hidden rounded-sm"><img src={r.images[0]} alt="" loading="lazy" className="h-full w-full object-cover" /></div>
                  <h3 className="mt-3 font-serif text-xl text-hotel-deep">{r.name}</h3>
                  <p className="text-sm text-hotel-warmGray">From {money(r.baseRate)} / night</p>
                </Link>
              </Reveal>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
