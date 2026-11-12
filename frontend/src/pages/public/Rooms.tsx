import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BookingBar, FromRate, Notice, PageHero, RoomFacts, Stay, stayQuery } from '@/components/public/site';
import { Reveal } from '@/lib/motion';
import { media, Quote, RoomType, useRoomTypes } from '@/lib/public';
import { apiError, day, money } from '@/lib/format';
import { publicApi } from '@/services/api';

type Result = { roomType: RoomType; available: number; fitsParty: boolean; bookable: boolean; quote: Quote | null };

function RoomRow({ room, stay, result }: { room: RoomType; stay: Stay | null; result?: Result }) {
  const detail = `/rooms/${room.id}${stay ? `?${stayQuery(stay)}` : ''}`;
  const unavailable = stay && result && !result.bookable;
  const few = result?.bookable && result.available <= 3;

  return (
    <Reveal className="grid gap-6 border-b pb-10 md:grid-cols-12 md:gap-10">
      <Link to={detail} className="img-zoom block aspect-[3/2] overflow-hidden rounded-sm md:col-span-5">
        <img src={room.images[0]} alt={room.name} loading="lazy" className={`h-full w-full object-cover ${unavailable ? 'opacity-60 grayscale' : ''}`} />
      </Link>
      <div className="flex flex-col md:col-span-7">
        <h2 className="display text-[1.9rem] text-hotel-deep"><Link to={detail}>{room.name}</Link></h2>
        <RoomFacts room={room} className="mt-2" />
        <p className="mt-3 leading-relaxed text-hotel-warmGray">{room.description}</p>
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-hotel-warmGray">{room.amenities.slice(0, 4).map(a => <li key={a}>{a}</li>)}</ul>

        <div className="mt-auto flex flex-wrap items-end justify-between gap-4 pt-6">
          {result?.quote ? (
            <div>
              <p className="font-serif text-2xl text-hotel-deep">{money(result.quote.total)}</p>
              <p className="text-xs text-hotel-warmGray">
                {result.quote.nights} {result.quote.nights === 1 ? 'night' : 'nights'} · {money(result.quote.averageNightlyRate)} avg. · VAT &amp; service included
              </p>
              {few && <p className="mt-1 text-xs font-medium text-hotel-coral">{result.available === 1 ? 'Last room' : `Only ${result.available} left`} for these dates</p>}
            </div>
          ) : unavailable ? (
            <p className="text-sm text-hotel-warmGray">{result!.fitsParty ? 'Sold out for these dates' : 'Too small for your party. Try adding a room.'}</p>
          ) : (
            <FromRate value={room.baseRate} />
          )}
          {!unavailable && (
            <Link to={`/inquiry?roomTypeId=${room.id}${stay ? `&${stayQuery(stay)}` : ''}`} className="btn-primary">Request this room</Link>
          )}
        </div>
      </div>
    </Reveal>
  );
}

export function Rooms() {
  const [params, setParams] = useSearchParams();
  const checkIn = params.get('checkIn') ?? '';
  const checkOut = params.get('checkOut') ?? '';
  const stay: Stay | null = checkIn && checkOut
    ? { checkIn, checkOut, adults: Number(params.get('adults') ?? 2), children: Number(params.get('children') ?? 0), rooms: Number(params.get('rooms') ?? 1) }
    : null;

  const { data: rooms, isLoading: roomsLoading, error: roomsError } = useRoomTypes();
  const availability = useQuery({
    queryKey: ['public', 'availability', stay],
    queryFn: () => publicApi.availability(stay!).then(r => r.data),
    enabled: Boolean(stay),
    staleTime: 30_000,
  });

  const results: Result[] | undefined = availability.data?.results;
  const list = stay && results ? results.map(r => r.roomType) : rooms;
  const anyBookable = results?.some(r => r.bookable);

  return (
    <>
      <PageHero image={media.courtyard} eyebrow="Rooms & Villas" title="Find your corner of the island" />
      <div className="wrap relative z-10 -mt-8">
        <BookingBar initial={stay ?? undefined} onSearch={s => setParams(stayQuery(s), { replace: true })} />
      </div>
      <section className="wrap py-14 md:py-20" aria-live="polite">
        {stay && !availability.isLoading && !availability.error && (
          <p className="mb-8 text-sm text-hotel-warmGray">
            Showing live availability for <strong className="font-medium text-hotel-deep">{day(checkIn)} to {day(checkOut)}</strong>, {stay.adults + stay.children} {stay.adults + stay.children === 1 ? 'guest' : 'guests'}, {stay.rooms} {stay.rooms === 1 ? 'room' : 'rooms'}.
          </p>
        )}
        {availability.error ? <div className="mb-8"><Notice tone="error">{apiError(availability.error)}</Notice></div> : null}
        {roomsError ? <Notice tone="error">{apiError(roomsError, 'Our rooms could not be loaded. Please refresh the page.')}</Notice> : null}
        {stay && results && !anyBookable && <div className="mb-8"><Notice>Nothing is free for those exact dates. Try shifting by a day or two, or <Link className="underline" to="/contact">talk to our reservations team</Link>.</Notice></div>}
        {(roomsLoading || availability.isLoading) && <div className="space-y-8">{[0, 1, 2].map(i => <div key={i} className="shimmer h-64 rounded-sm" />)}</div>}
        {!availability.isLoading && <div className="space-y-10">{list?.map(room => <RoomRow key={room.id} room={room} stay={stay} result={results?.find(r => r.roomType.id === room.id)} />)}</div>}
      </section>
    </>
  );
}
