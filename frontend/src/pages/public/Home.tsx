import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { BookingBar, FromRate, RoomFacts, SectionHeading, TextLink } from '@/components/public/site';
import { Reveal, useParallax } from '@/lib/motion';
import { media, useProperty, useRoomTypes } from '@/lib/public';
import { money } from '@/lib/format';
import { publicApi } from '@/services/api';
import { cn } from '@/utils/cn';

const MOMENTS = [
  { title: 'Hilot at the spa', body: 'Banana-leaf warmth and the old Filipino art of healing touch.', image: media.spa, to: '/experiences' },
  { title: 'Kusina by the Sea', body: 'Inasal off the coals, kinilaw cured to order, and the tide for company.', image: media.dining, to: '/experiences' },
  { title: 'Sunset on White Beach', body: 'Paraw sails crossing the horizon, right from the end of the garden path.', image: media.beach, to: '/experiences' },
];

export function Home() {
  const heroImg = useParallax<HTMLImageElement>(0.06);
  const storyImg = useParallax<HTMLImageElement>(0.08);
  const { data: property } = useProperty();
  const { data: rooms } = useRoomTypes();
  const { data: reviews } = useQuery({ queryKey: ['public', 'reviews'], queryFn: () => publicApi.reviews().then(r => r.data) });
  const { data: offers } = useQuery({ queryKey: ['public', 'offers'], queryFn: () => publicApi.offers().then(r => r.data.offers as any[]) });

  return (
    <>
      <section className="relative flex min-h-[100svh] flex-col justify-end overflow-hidden bg-hotel-deep text-white">
        <div className="absolute inset-0 overflow-hidden">
          <img ref={heroImg} src={media.hero} alt="Infinity pool looking out over the Sibuyan Sea" {...{ fetchpriority: "high" }} className="hero-drift h-full w-full object-cover" />
        </div>
        <div className="absolute inset-0 bg-gradient-to-t from-hotel-deep/90 via-hotel-deep/35 to-hotel-deep/45" />
        <div className="wrap relative pb-8 pt-32 md:pb-12">
          <p className="rise-in eyebrow mb-4 text-white">Station 1 · Boracay</p>
          <h1 className="rise-in display max-w-4xl text-[2.9rem] md:text-[5.2rem]" style={{ '--rise-delay': '100ms' } as React.CSSProperties}>
            Wake to the sound of the Sibuyan Sea
          </h1>
          <div className="rise-in mt-10" style={{ '--rise-delay': '240ms' } as React.CSSProperties}>
            <BookingBar />
          </div>
        </div>
      </section>

      <section className="wrap grid items-center gap-12 py-20 md:grid-cols-2 md:gap-20 md:py-32">
        <Reveal>
          <p className="eyebrow mb-3">Barefoot luxury</p>
          <h2 className="display text-3xl text-hotel-deep md:text-[2.75rem]">A small resort, on purpose</h2>
          <p className="mt-5 leading-relaxed text-hotel-warmGray">{property?.property?.description}</p>
          <dl className="mt-9 grid grid-cols-3 gap-4 border-t pt-6">
            <div><dt className="text-xs text-hotel-warmGray">Rooms &amp; villas</dt><dd className="mt-1 font-serif text-3xl text-hotel-deep">{property?.property?.roomCount ?? '—'}</dd></div>
            <div><dt className="text-xs text-hotel-warmGray">Check-in</dt><dd className="mt-1 font-serif text-3xl text-hotel-deep">{property?.property?.checkInTime ?? '—'}</dd></div>
            <div><dt className="text-xs text-hotel-warmGray">Guest rating</dt><dd className="mt-1 font-serif text-3xl text-hotel-deep">{reviews?.averageRating ? Number(reviews.averageRating).toFixed(1) : '—'}</dd></div>
          </dl>
          <div className="mt-8"><TextLink to="/about">Read our story</TextLink></div>
        </Reveal>
        <Reveal delay={120} className="relative aspect-[4/5] overflow-hidden rounded-sm">
          <img ref={storyImg} src={media.palms} alt="Palm-lined pool at sunset" loading="lazy" className="h-full w-full scale-[1.14] object-cover" />
        </Reveal>
      </section>

      <section className="bg-hotel-cream py-20 md:py-28">
        <div className="wrap">
          <SectionHeading eyebrow="Stay" title="Rooms that open to the island" />
          <div className="space-y-16 md:space-y-24">
            {rooms?.map((room, i) => (
              <Reveal key={room.id} className="grid items-center gap-6 md:grid-cols-12 md:gap-12">
                <Link to={`/rooms/${room.id}`} className={cn('img-zoom block aspect-[3/2] overflow-hidden rounded-sm md:col-span-7', i % 2 && 'md:order-2')}>
                  <img src={room.images[0]} alt={room.name} loading="lazy" className="h-full w-full object-cover" />
                </Link>
                <div className={cn('md:col-span-5', i % 2 && 'md:order-1')}>
                  <h3 className="display text-3xl text-hotel-deep">{room.name}</h3>
                  <RoomFacts room={room} className="mt-3" />
                  <p className="mt-4 leading-relaxed text-hotel-warmGray">{room.description}</p>
                  <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
                    <FromRate value={room.baseRate} />
                    <TextLink to={`/rooms/${room.id}`}>View room</TextLink>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="wrap py-20 md:py-28">
        <SectionHeading eyebrow="Experience" title="Slow days, well spent" />
        <div className="grid gap-6 md:grid-cols-3">
          {MOMENTS.map((m, i) => (
            <Reveal key={m.title} delay={i * 110}>
              <Link to={m.to} className="img-zoom group block">
                <div className="aspect-[4/5] overflow-hidden rounded-sm"><img src={m.image} alt="" loading="lazy" className="h-full w-full object-cover" /></div>
                <h3 className="mt-4 font-serif text-xl text-hotel-deep">{m.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-hotel-warmGray">{m.body}</p>
              </Link>
            </Reveal>
          ))}
        </div>
      </section>

      {offers && offers.length > 0 && (
        <section className="bg-hotel-deep py-20 text-hotel-ivory md:py-24">
          <div className="wrap">
            <Reveal className="mb-10 flex flex-wrap items-end justify-between gap-4">
              <div><p className="eyebrow mb-3 text-hotel-goldSoft">Offers</p><h2 className="display text-3xl md:text-[2.75rem]">Reasons to stay longer</h2></div>
              <Link to="/offers" className="link-underline pb-0.5 text-sm">All offers</Link>
            </Reveal>
            <div className="grid divide-y divide-white/15 border-y border-white/15 md:grid-cols-3 md:divide-x md:divide-y-0">
              {offers.slice(0, 3).map((o, i) => (
                <Reveal key={o.id} delay={i * 90} className="py-7 md:px-7 md:first:pl-0 md:last:pr-0">
                  <p className="font-serif text-3xl text-hotel-goldSoft">{o.discountType === 'PERCENTAGE' ? `${Number(o.discountValue)}% off` : `${money(o.discountValue)} off`}</p>
                  <h3 className="mt-3 font-medium">{o.name}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-hotel-ivory/70">{o.description}</p>
                  <p className="mt-4 text-xs uppercase tracking-[0.14em] text-hotel-ivory/60">Code {o.code}</p>
                </Reveal>
              ))}
            </div>
          </div>
        </section>
      )}

      {reviews?.reviews?.length > 0 && (
        <section className="wrap py-20 md:py-28">
          <SectionHeading eyebrow="In their words" title="Guests who came back" />
          <div className="grid gap-x-12 gap-y-10 md:grid-cols-3">
            {reviews.reviews.slice(0, 3).map((r: any, i: number) => (
              <Reveal as="figure" key={r.id} delay={i * 100}>
                <div className="flex gap-0.5 text-hotel-gold" role="img" aria-label={`${r.rating} out of 5 stars`}>
                  {Array.from({ length: r.rating }, (_, k) => <Star key={k} className="h-3.5 w-3.5 fill-current" aria-hidden />)}
                </div>
                <blockquote className="mt-3 font-serif text-lg leading-snug text-hotel-deep">{r.content}</blockquote>
                <figcaption className="mt-3 text-sm text-hotel-warmGray">{r.guest?.firstName}{r.guest?.country ? `, ${r.guest.country}` : ''}</figcaption>
              </Reveal>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
