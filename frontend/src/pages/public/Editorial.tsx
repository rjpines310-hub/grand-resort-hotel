/** The resort's editorial pages: amenities, experiences, offers, story and contact. */
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Clock, Mail, MapPin, Phone } from 'lucide-react';
import { Notice, PageHero, SectionHeading, TextLink } from '@/components/public/site';
import { Reveal } from '@/lib/motion';
import { media, useProperty } from '@/lib/public';
import { apiError, day, money } from '@/lib/format';
import { publicApi } from '@/services/api';
import { cn } from '@/utils/cn';

function Feature({ image, title, body, flip, children }: { image: string; title: string; body: string; flip?: boolean; children?: React.ReactNode }) {
  return (
    <Reveal className="grid items-center gap-6 md:grid-cols-2 md:gap-16">
      <div className={cn('img-zoom aspect-[4/3] overflow-hidden rounded-sm', flip && 'md:order-2')}><img src={image} alt="" loading="lazy" className="h-full w-full object-cover" /></div>
      <div className={flip ? 'md:order-1' : ''}>
        <h2 className="display text-3xl text-hotel-deep">{title}</h2>
        <p className="mt-4 leading-relaxed text-hotel-warmGray">{body}</p>
        {children && <div className="mt-5">{children}</div>}
      </div>
    </Reveal>
  );
}

const FACILITIES = [
  ['Infinity pool', 'Heated, facing west over the sea. Open sunrise until 10pm.'],
  ['Beach service', 'Loungers, towels and shade on our stretch of White Beach.'],
  ['The spa', 'Four treatment rooms and a couples’ suite. Hilot, by appointment.'],
  ['Kusina by the Sea', 'All-day Filipino cooking, with room service until midnight.'],
  ['Fitness pavilion', 'Open-air weights and cardio, sunrise yoga on the lawn.'],
  ['Island transfers', 'Caticlan airport pickup by road and private boat on request.'],
];

export function Amenities() {
  return (
    <>
      <PageHero image={media.poolDeck} eyebrow="Amenities" title="Everything close, nothing crowded" />
      <section className="wrap py-16 md:py-24">
        <div className="grid gap-x-12 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
          {FACILITIES.map(([t, b], i) => (
            <Reveal key={t} delay={(i % 3) * 80} className="border-t pt-5">
              <h2 className="font-serif text-xl text-hotel-deep">{t}</h2>
              <p className="mt-2 text-sm leading-relaxed text-hotel-warmGray">{b}</p>
            </Reveal>
          ))}
        </div>
      </section>
      <section className="wrap space-y-16 pb-20 md:space-y-24 md:pb-28">
        <Feature image={media.poolNight} title="The pool after dark" body="When the day-trippers head home, the lanterns come on and the water turns the colour of the sky. Order a calamansi mojito from the pool bar and stay a while." />
        <Feature flip image={media.courtyard} title="A garden to get lost in" body="Frangipani, bird’s nest fern and quiet courtyards connect the rooms to the beach, so the walk to the sand is the first slow moment of your day." />
      </section>
    </>
  );
}

export function Experiences() {
  return (
    <>
      <PageHero image={media.beach} eyebrow="Experiences" title="Slow days, well spent" intro="Our concierge arranges every experience below. Ask at the front desk or add a note to your booking." />
      <section className="wrap space-y-16 py-16 md:space-y-24 md:py-24">
        <Feature image={media.spa} title="Hilot at the spa" body="Hilot is the Filipino healing tradition of warm oils and banana leaves. Our therapists begin by finding where you hold tension and work from there, for sixty or ninety unhurried minutes." />
        <Feature flip image={media.dining} title="Kusina by the Sea" body="Our kitchen cooks from the morning’s catch and Aklan’s farms: kinilaw of tanigue, whole lapu-lapu over coconut husk, and a vegetable kare-kare that converts meat eaters." ><TextLink to="/inquiry">Mention dining in your request</TextLink></Feature>
        <Feature image={media.villas} title="Paraw sailing at sunset" body="Boracay’s double-outrigger sailboats skim the shallows just before dusk. We’ll book a private paraw, send a cooler aboard, and have towels waiting when you return." />
        <Feature flip image={media.dusk} title="A table on the sand" body="For anniversaries and quiet proposals, we set one table at the water’s edge, with lanterns, a private menu, and a server who knows when to disappear." />
      </section>
    </>
  );
}

export function Offers() {
  const { data, isLoading, error } = useQuery({ queryKey: ['public', 'offers'], queryFn: () => publicApi.offers().then(r => r.data.offers as any[]) });
  return (
    <>
      <PageHero image={media.pool} eyebrow="Offers" title="Reasons to stay longer" />
      <section className="wrap py-16 md:py-24">
        {error ? <Notice tone="error">{apiError(error)}</Notice> : null}
        {isLoading && <div className="shimmer h-56 rounded-sm" />}
        {data?.length === 0 && <Notice>There are no offers running right now. <Link to="/rooms" className="underline">See our current rates</Link>.</Notice>}
        <div className="grid gap-8 md:grid-cols-2">
          {data?.map((o, i) => (
            <Reveal key={o.id} delay={(i % 2) * 100} className="flex flex-col overflow-hidden rounded-sm border bg-white">
              {o.roomType?.images?.[0] && <img src={o.roomType.images[0]} alt="" loading="lazy" className="aspect-[5/2] w-full object-cover" />}
              <div className="flex flex-1 flex-col p-7">
                <p className="font-serif text-3xl text-hotel-gold">{o.discountType === 'PERCENTAGE' ? `${Number(o.discountValue)}% off` : `${money(o.discountValue)} off`}</p>
                <h2 className="mt-2 font-serif text-2xl text-hotel-deep">{o.name}</h2>
                <p className="mt-2 flex-1 leading-relaxed text-hotel-warmGray">{o.description}</p>
                <dl className="mt-5 grid grid-cols-2 gap-3 border-t pt-4 text-sm">
                  <div><dt className="text-xs text-hotel-warmGray">Code</dt><dd className="font-medium tracking-wide">{o.code}</dd></div>
                  <div><dt className="text-xs text-hotel-warmGray">Minimum stay</dt><dd>{o.minStay} {o.minStay === 1 ? 'night' : 'nights'}</dd></div>
                  <div><dt className="text-xs text-hotel-warmGray">Valid until</dt><dd>{day(o.endDate)}</dd></div>
                  {o.roomType && <div><dt className="text-xs text-hotel-warmGray">Room</dt><dd>{o.roomType.name}</dd></div>}
                </dl>
                <Link to={`/inquiry${o.roomType ? `?roomTypeId=${o.roomType.id}` : ''}`} className="btn-primary mt-6 self-start">Use this offer</Link>
              </div>
            </Reveal>
          ))}
        </div>
      </section>
    </>
  );
}

export function About() {
  const { data } = useProperty();
  return (
    <>
      <PageHero image={media.dusk} eyebrow="Our story" title="Barefoot, but never careless" />
      <section className="wrap max-w-3xl py-16 md:py-24">
        <Reveal><p className="font-serif text-2xl leading-snug text-hotel-deep md:text-3xl">{data?.property?.description}</p></Reveal>
      </section>
      <section className="wrap space-y-16 pb-20 md:space-y-24 md:pb-28">
        <Feature image={media.palms} title="Built around the island" body="Boracay taught us to build low and plant high. The rooms sit beneath the palms, the materials are capiz, rattan and narra, and the garden does most of the air conditioning before the air conditioning does." />
        <Feature flip image={media.dining} title="Filipino hospitality, unhurried" body="Most of our team grew up in Aklan. They’ll remember how you take your coffee, tell you which beach the locals prefer, and never make you feel rushed." />
      </section>
      <section className="bg-hotel-cream py-16">
        <div className="wrap">
          <SectionHeading eyebrow="House notes" title="Good to know" />
          <dl className="grid gap-x-12 gap-y-6 md:grid-cols-2">
            {[['Cancellation', data?.settings?.cancellation_policy], ['Children', data?.settings?.children_policy], ['Pets', data?.settings?.pet_policy], ['Payment', data?.settings?.payment_methods]].filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="border-t pt-4"><dt className="font-medium text-hotel-deep">{k}</dt><dd className="mt-1 text-sm leading-relaxed text-hotel-warmGray">{v}</dd></div>
            ))}
          </dl>
        </div>
      </section>
    </>
  );
}

export function Contact() {
  const { data } = useProperty();
  const p = data?.property;
  const rows = 'flex gap-3 border-t py-4';
  return (
    <>
      <PageHero image={media.villas} eyebrow="Contact" title="We’d love to hear from you" />
      <section className="wrap grid gap-12 py-16 md:grid-cols-2 md:py-24">
        <Reveal>
          <h2 className="font-serif text-2xl text-hotel-deep">Reservations &amp; concierge</h2>
          <ul className="mt-6 text-sm">
            {p && <li className={rows}><MapPin className="h-4 w-4 flex-none text-hotel-gold" aria-hidden />{p.address}, {p.city}, {p.country} {p.postalCode}</li>}
            {p?.phone && <li className={rows}><Phone className="h-4 w-4 flex-none text-hotel-gold" aria-hidden /><a className="link-underline" href={`tel:${p.phone.replace(/\s/g, '')}`}>{p.phone}</a></li>}
            {p?.email && <li className={rows}><Mail className="h-4 w-4 flex-none text-hotel-gold" aria-hidden /><a className="link-underline" href={`mailto:${p.email}`}>{p.email}</a></li>}
            {p && <li className={rows}><Clock className="h-4 w-4 flex-none text-hotel-gold" aria-hidden />Check-in from {p.checkInTime}, check-out by {p.checkOutTime}</li>}
          </ul>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/inquiry" className="btn-primary">Request a stay</Link>
            <Link to="/manage-booking" className="btn-outline">Manage a booking</Link>
          </div>
        </Reveal>
        <Reveal delay={120}>
          <h2 className="font-serif text-2xl text-hotel-deep">Getting here</h2>
          <p className="mt-4 leading-relaxed text-hotel-warmGray">Fly into Caticlan (MPH), five minutes by road from the jetty port and a short boat crossing from Boracay. Kalibo (KLO) is about ninety minutes further by road. Share your flight details and we’ll arrange the whole transfer.</p>
          {p?.latitude && <a className="btn-outline mt-6" target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${p.latitude},${p.longitude}`}>Open in Google Maps</a>}
        </Reveal>
      </section>
    </>
  );
}
