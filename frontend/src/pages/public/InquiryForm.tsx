import { FormEvent, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { defaultStay, Notice } from '@/components/public/site';
import { apiError, day, money, ymd } from '@/lib/format';
import { useProperty, useRoomTypes } from '@/lib/public';
import { inquiryApi, publicApi } from '@/services/api';

type Promo = { code: string; message: string; valid: boolean };

export function InquiryForm() {
  const [params] = useSearchParams();
  const base = defaultStay();
  const { data: rooms } = useRoomTypes();
  const { data: property } = useProperty();

  const [form, setForm] = useState({
    checkInDate: params.get('checkIn') ?? base.checkIn,
    checkOutDate: params.get('checkOut') ?? base.checkOut,
    adults: Number(params.get('adults') ?? 2),
    children: Number(params.get('children') ?? 0),
    rooms: Number(params.get('rooms') ?? 1),
    preferredRoomTypeId: params.get('roomTypeId') ?? '',
    guestName: '',
    guestEmail: '',
    guestPhone: '',
    specialRequests: '',
    website: '', // honeypot
  });
  const [code, setCode] = useState('');
  const [promo, setPromo] = useState<Promo | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ reference: string } | null>(null);

  const set = (patch: Partial<typeof form>) => {
    setForm(f => ({ ...f, ...patch }));
    setErrors(e => { const n = { ...e }; Object.keys(patch).forEach(k => delete n[k]); return n; });
  };

  // A promo only applies to the room and dates it was checked against.
  useEffect(() => setPromo(null), [form.preferredRoomTypeId, form.checkInDate, form.checkOutDate]);

  const datesOk = form.checkInDate && form.checkOutDate && form.checkOutDate > form.checkInDate && form.checkInDate >= ymd();
  const room = rooms?.find(r => r.id === form.preferredRoomTypeId);
  const appliedCode = promo?.valid ? promo.code : undefined;

  const quote = useQuery({
    queryKey: ['public', 'quote', form.preferredRoomTypeId, form.checkInDate, form.checkOutDate, form.rooms, appliedCode],
    queryFn: () => publicApi.quote({ roomTypeId: form.preferredRoomTypeId, checkIn: form.checkInDate, checkOut: form.checkOutDate, rooms: form.rooms, promotionCode: appliedCode }).then(r => r.data.quote),
    enabled: Boolean(form.preferredRoomTypeId && datesOk),
    staleTime: 30_000,
    retry: false,
  });

  const applyPromo = async () => {
    if (!code.trim() || !form.preferredRoomTypeId || !datesOk) return;
    try {
      const { data } = await publicApi.validateOffer({ code: code.trim(), roomTypeId: form.preferredRoomTypeId, checkIn: form.checkInDate, checkOut: form.checkOutDate });
      setPromo(data.valid ? { code: data.promotion.code, message: `${data.promotion.name} applied`, valid: true } : { code: code.trim(), message: data.reason, valid: false });
    } catch (err) {
      setPromo({ code: code.trim(), message: apiError(err), valid: false });
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const missing: Record<string, string> = {};
    if (form.guestName.trim().length < 2) missing.guestName = 'Please enter your full name';
    if (!/^\S+@\S+\.\S+$/.test(form.guestEmail)) missing.guestEmail = 'Please enter a valid email';
    if (!datesOk) missing.checkInDate = 'Choose a future arrival and a later departure';
    if (Object.keys(missing).length) { setErrors(missing); return; }

    setBusy(true);
    setFormError('');
    try {
      const notes = [form.specialRequests.trim(), appliedCode ? `Promo code: ${appliedCode}` : ''].filter(Boolean).join('\n');
      const { data } = await inquiryApi.create({ ...form, preferredRoomTypeId: form.preferredRoomTypeId || undefined, specialRequests: notes || undefined, guestPhone: form.guestPhone || undefined });
      setDone({ reference: data.inquiry.reference });
      window.scrollTo({ top: 0 });
    } catch (err: any) {
      const details: { field: string; message: string }[] = err?.response?.data?.details ?? [];
      if (details.length) setErrors(Object.fromEntries(details.map(d => [d.field, d.message])));
      else setFormError(apiError(err));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <section className="wrap max-w-2xl pb-24 pt-36 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-hotel-gold" aria-hidden />
        <h1 className="display mt-5 text-4xl text-hotel-deep">Your request is with us</h1>
        <p className="mt-4 leading-relaxed text-hotel-warmGray">We’ve emailed a copy to <strong className="font-medium">{form.guestEmail}</strong>. Our reservations team will confirm availability and send your quotation shortly.</p>
        <p className="mt-8 text-xs uppercase tracking-[0.14em] text-hotel-warmGray">Request reference</p>
        <p className="mt-1 font-serif text-3xl text-hotel-deep">{done.reference}</p>
        <Link to="/" className="btn-outline mt-9">Back to the resort</Link>
      </section>
    );
  }

  const lab = 'mb-1 block text-xs font-medium text-hotel-charcoal';
  const Err = ({ name }: { name: string }) => errors[name] ? <p id={`${name}-e`} className="mt-1 text-xs text-hotel-coral">{errors[name]}</p> : null;
  const q = quote.data;

  return (
    <section className="wrap pb-20 pt-28 md:pt-36">
      <p className="eyebrow mb-3">Reservations</p>
      <h1 className="display text-4xl text-hotel-deep md:text-5xl">Request your stay</h1>
      <p className="mt-3 max-w-xl text-hotel-warmGray">Tell us when you’d like to come. There’s nothing to pay yet: we’ll confirm your room and send a quotation you can accept online.</p>

      <div className="mt-10 grid gap-12 lg:grid-cols-12">
        <form onSubmit={submit} noValidate className="space-y-9 lg:col-span-7">
          <fieldset>
            <legend className="mb-4 font-serif text-xl text-hotel-deep">Your stay</legend>
            <div className="grid grid-cols-2 gap-4">
              <div><label htmlFor="in" className={lab}>Arrive</label><input id="in" className="field" type="date" min={ymd()} value={form.checkInDate} onChange={e => set({ checkInDate: e.target.value })} aria-describedby="checkInDate-e" /><Err name="checkInDate" /></div>
              <div><label htmlFor="out" className={lab}>Depart</label><input id="out" className="field" type="date" min={form.checkInDate} value={form.checkOutDate} onChange={e => set({ checkOutDate: e.target.value })} /><Err name="checkOutDate" /></div>
              <div className="col-span-2"><label htmlFor="rt" className={lab}>Room</label>
                <select id="rt" className="field" value={form.preferredRoomTypeId} onChange={e => set({ preferredRoomTypeId: e.target.value })}>
                  <option value="">No preference. Please advise.</option>
                  {rooms?.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select><Err name="preferredRoomTypeId" />
              </div>
              <div className="col-span-2 grid grid-cols-3 gap-4">
                <div><label htmlFor="ad" className={lab}>Adults</label><input id="ad" className="field" type="number" min={1} max={40} value={form.adults} onChange={e => set({ adults: +e.target.value })} /><Err name="adults" /></div>
                <div><label htmlFor="ch" className={lab}>Children</label><input id="ch" className="field" type="number" min={0} max={40} value={form.children} onChange={e => set({ children: +e.target.value })} /><Err name="children" /></div>
                <div><label htmlFor="rm" className={lab}>Rooms</label><input id="rm" className="field" type="number" min={1} max={20} value={form.rooms} onChange={e => set({ rooms: +e.target.value })} /><Err name="rooms" /></div>
              </div>
            </div>
          </fieldset>

          <fieldset>
            <legend className="mb-4 font-serif text-xl text-hotel-deep">About you</legend>
            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2"><label htmlFor="nm" className={lab}>Full name <span className="text-hotel-coral">*</span></label><input id="nm" className="field" autoComplete="name" value={form.guestName} onChange={e => set({ guestName: e.target.value })} aria-invalid={Boolean(errors.guestName)} /><Err name="guestName" /></div>
              <div className="col-span-2 sm:col-span-1"><label htmlFor="em" className={lab}>Email <span className="text-hotel-coral">*</span></label><input id="em" className="field" type="email" autoComplete="email" value={form.guestEmail} onChange={e => set({ guestEmail: e.target.value })} aria-invalid={Boolean(errors.guestEmail)} /><Err name="guestEmail" /></div>
              <div className="col-span-2 sm:col-span-1"><label htmlFor="ph" className={lab}>Phone</label><input id="ph" className="field" type="tel" autoComplete="tel" placeholder="+63 917 000 0000" value={form.guestPhone} onChange={e => set({ guestPhone: e.target.value })} /><Err name="guestPhone" /></div>
              <div className="col-span-2"><label htmlFor="sr" className={lab}>Special requests</label><textarea id="sr" className="field" rows={3} placeholder="Celebrations, airport transfers, dietary needs…" value={form.specialRequests} onChange={e => set({ specialRequests: e.target.value })} /><Err name="specialRequests" /></div>
              <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="absolute left-[-9999px]" value={form.website} onChange={e => set({ website: e.target.value })} />
            </div>
          </fieldset>

          {formError && <Notice tone="error">{formError}</Notice>}
          <button type="submit" className="btn-primary h-12 w-full sm:w-auto sm:px-10" disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Send my request
          </button>
        </form>

        {/* The live folio: the guest sees exactly how the price is built. */}
        <aside className="lg:col-span-5">
          <div className="sticky top-24 rounded-sm border bg-white">
            {room && <img src={room.images[0]} alt="" className="aspect-[5/2] w-full rounded-t-sm object-cover" />}
            <div className="p-6">
              <h2 className="font-serif text-xl text-hotel-deep">{room?.name ?? 'Your stay'}</h2>
              <p className="mt-1 text-sm text-hotel-warmGray">{datesOk ? `${day(form.checkInDate)} to ${day(form.checkOutDate)}` : 'Choose your dates'}</p>
              <div className="tide my-5" aria-hidden />
              {!form.preferredRoomTypeId && <p className="text-sm text-hotel-warmGray">Choose a room to see a live price for your dates.</p>}
              {quote.isFetching && !q && <div className="shimmer h-24 rounded" />}
              {quote.error ? <Notice tone="error">{apiError(quote.error)}</Notice> : null}
              {q && !quote.error && (
                <dl className="space-y-2 text-sm tabular-nums" aria-live="polite">
                  <div className="flex justify-between"><dt>{form.rooms > 1 ? `${form.rooms} rooms × ` : ''}{q.nights} {q.nights === 1 ? 'night' : 'nights'}</dt><dd>{money(q.subtotal)}</dd></div>
                  {q.discount > 0 && <div className="flex justify-between text-hotel-gold"><dt>Discount ({appliedCode})</dt><dd>−{money(q.discount)}</dd></div>}
                  <div className="flex justify-between text-hotel-warmGray"><dt>Service charge ({property?.pricing?.serviceChargeRate}%)</dt><dd>{money(q.fees)}</dd></div>
                  <div className="flex justify-between text-hotel-warmGray"><dt>VAT ({property?.pricing?.vatRate}%)</dt><dd>{money(q.taxes)}</dd></div>
                  <div className="flex items-baseline justify-between border-t pt-3"><dt className="font-medium">Estimated total</dt><dd className="font-serif text-2xl text-hotel-deep">{money(q.total)}</dd></div>
                  <p className="pt-1 text-xs text-hotel-warmGray">A {property?.pricing?.downPaymentPercent}% deposit secures your room once you accept the quotation.</p>
                </dl>
              )}
              {form.preferredRoomTypeId && (
                <div className="mt-5">
                  <label htmlFor="promo" className={lab}>Promo code</label>
                  <div className="flex gap-2">
                    <input id="promo" className="field uppercase" value={code} onChange={e => setCode(e.target.value)} />
                    <button type="button" className="btn-outline" onClick={applyPromo} disabled={!code.trim() || !datesOk}>Apply</button>
                  </div>
                  {promo && <p className={`mt-1 text-xs ${promo.valid ? 'text-emerald-700' : 'text-hotel-coral'}`} role="status">{promo.message}</p>}
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}
