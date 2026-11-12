/** Self-service pages guests reach from emails: booking lookup and quotation review. */
import { FormEvent, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { Notice } from '@/components/public/site';
import { apiError, day, label, money } from '@/lib/format';
import { quotationApi, reservationApi } from '@/services/api';

const Row = ({ k, v, strong }: { k: string; v: React.ReactNode; strong?: boolean }) => (
  <div className={`flex justify-between gap-4 py-1.5 ${strong ? 'border-t pt-3 font-medium' : ''}`}><dt className={strong ? '' : 'text-hotel-warmGray'}>{k}</dt><dd className="text-right tabular-nums">{v}</dd></div>
);

export function ManageBooking() {
  const [reference, setReference] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [booking, setBooking] = useState<any>(null);

  const find = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(''); setBooking(null);
    try {
      const { data } = await reservationApi.getByReference(reference.trim().toUpperCase(), email.trim());
      setBooking(data.reservation);
    } catch (err) {
      setError(apiError(err, 'We could not find that booking.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="wrap max-w-3xl pb-24 pt-32 md:pt-40">
      <p className="eyebrow mb-3">Your booking</p>
      <h1 className="display text-4xl text-hotel-deep md:text-5xl">Manage your stay</h1>
      <form onSubmit={find} className="mt-8 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div><label htmlFor="ref" className="mb-1 block text-xs font-medium">Booking reference</label><input id="ref" required className="field uppercase" placeholder="RES-000000-XXXXXX" value={reference} onChange={e => setReference(e.target.value)} /></div>
        <div><label htmlFor="mail" className="mb-1 block text-xs font-medium">Email on the booking</label><input id="mail" required type="email" className="field" value={email} onChange={e => setEmail(e.target.value)} /></div>
        <button className="btn-primary" disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Find booking</button>
      </form>
      {error && <div className="mt-5"><Notice tone="error">{error}</Notice></div>}
      {booking && (
        <article className="page-enter mt-10 overflow-hidden rounded-sm border bg-white">
          {booking.image && <img src={booking.image} alt="" className="aspect-[5/2] w-full object-cover" />}
          <div className="p-6 md:p-8">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><h2 className="font-serif text-2xl text-hotel-deep">{booking.roomTypes.join(', ') || 'Your stay'}</h2><p className="text-sm text-hotel-warmGray">{booking.guestName} · {booking.reference}</p></div>
              <span className="rounded-full bg-hotel-sand px-3 py-1 text-xs font-medium text-hotel-deep">{label(booking.status)}</span>
            </div>
            <div className="tide my-5" aria-hidden />
            <dl className="text-sm">
              <Row k="Arrive" v={day(booking.checkInDate)} />
              <Row k="Depart" v={day(booking.checkOutDate)} />
              <Row k="Guests" v={`${booking.adults} adults${booking.children ? `, ${booking.children} children` : ''}`} />
              <Row k="Total" v={money(booking.total, booking.currency)} />
              <Row k="Paid" v={money(booking.paidAmount, booking.currency)} />
              <Row strong k="Balance due" v={money(booking.balanceAmount, booking.currency)} />
            </dl>
            <p className="mt-5 text-sm text-hotel-warmGray">To change or cancel, contact {booking.property?.email ?? 'our reservations team'}{booking.property?.phone ? ` or call ${booking.property.phone}` : ''}.</p>
          </div>
        </article>
      )}
    </section>
  );
}

export function QuotationView() {
  const { reference } = useParams();
  const qc = useQueryClient();
  const { data: q, isLoading, error } = useQuery({
    queryKey: ['public', 'quotation', reference],
    queryFn: () => quotationApi.getByReference(reference!).then(r => r.data.quotation),
    retry: false,
  });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [accepted, setAccepted] = useState<any>(null);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');

  const accept = async () => {
    setBusy(true); setProblem('');
    try {
      const { data } = await quotationApi.accept(q.id);
      setAccepted(data.reservation);
      window.scrollTo({ top: 0 });
    } catch (err) { setProblem(apiError(err)); } finally { setBusy(false); }
  };

  const decline = async () => {
    setBusy(true); setProblem('');
    try {
      await quotationApi.decline(q.id, reason.trim() || undefined);
      setDeclining(false);
      await qc.invalidateQueries({ queryKey: ['public', 'quotation', reference] });
    } catch (err) { setProblem(apiError(err)); } finally { setBusy(false); }
  };

  if (isLoading) return <div className="wrap pt-32"><div className="shimmer h-96 rounded-sm" /></div>;
  if (error || !q) return <div className="wrap max-w-2xl pb-24 pt-36"><Notice tone="error">We couldn’t find that quotation. Please check the link in your email or <Link className="underline" to="/contact">contact us</Link>.</Notice></div>;

  if (accepted) {
    return (
      <section className="wrap max-w-2xl pb-24 pt-36 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-hotel-gold" aria-hidden />
        <h1 className="display mt-5 text-4xl text-hotel-deep">We’ll see you soon</h1>
        <p className="mt-4 leading-relaxed text-hotel-warmGray">Your rooms are held. Pay your deposit of <strong className="font-medium">{money(accepted.downPayment, accepted.currency)}</strong> to confirm the booking. Payment instructions are on their way by email.</p>
        <p className="mt-8 text-xs uppercase tracking-[0.14em] text-hotel-warmGray">Booking reference</p>
        <p className="mt-1 font-serif text-3xl text-hotel-deep">{accepted.reference}</p>
        <Link to="/manage-booking" className="btn-outline mt-9">Manage your booking</Link>
      </section>
    );
  }

  const open = ['SENT', 'VIEWED'].includes(q.status);
  const closedMessage: Record<string, string> = {
    ACCEPTED: 'You have accepted this quotation. Thank you.',
    DECLINED: 'This quotation was declined. Contact us anytime if plans change.',
    EXPIRED: 'This quotation has expired. Contact us and we’ll gladly prepare a new one.',
    REVISED: 'A newer version of this quotation has replaced this one. Please use the latest link we sent you.',
  };

  return (
    <section className="wrap max-w-3xl pb-24 pt-32 md:pt-40">
      <p className="eyebrow mb-3">Quotation {q.reference}</p>
      <h1 className="display text-4xl text-hotel-deep md:text-5xl">{q.guest?.firstName ? `Your stay, ${q.guest.firstName}` : 'Your stay'}</h1>
      <p className="mt-3 text-hotel-warmGray">{day(q.checkInDate)} to {day(q.checkOutDate)}{open ? ` · valid until ${day(q.validUntil)}` : ''}</p>

      {!open && closedMessage[q.status] && <div className="mt-6"><Notice>{closedMessage[q.status]}</Notice></div>}

      <article className="mt-8 rounded-sm border bg-white p-6 md:p-8">
        <ul className="divide-y">
          {q.items.map((it: any) => (
            <li key={it.id} className="flex items-center gap-4 py-4 first:pt-0">
              {it.roomType?.images?.[0] && <img src={it.roomType.images[0]} alt="" className="h-16 w-24 flex-none rounded-sm object-cover" />}
              <div className="min-w-0 flex-1"><p className="font-serif text-lg text-hotel-deep">{it.roomType?.name}</p><p className="text-sm text-hotel-warmGray">{it.quantity} {it.quantity === 1 ? 'room' : 'rooms'} × {it.nights ?? it.numberOfNights} nights</p></div>
              <p className="tabular-nums">{money(it.total, q.currency)}</p>
            </li>
          ))}
        </ul>
        <div className="tide my-4" aria-hidden />
        <dl className="text-sm">
          <Row k="Subtotal" v={money(q.subtotal, q.currency)} />
          {Number(q.discount) > 0 && <Row k="Discount" v={`−${money(q.discount, q.currency)}`} />}
          <Row k="Service charge" v={money(q.fees, q.currency)} />
          <Row k="VAT" v={money(q.taxes, q.currency)} />
          <Row strong k="Total" v={<span className="font-serif text-2xl text-hotel-deep">{money(q.total, q.currency)}</span>} />
        </dl>
        {q.notes && <p className="mt-5 whitespace-pre-line text-sm text-hotel-warmGray">{q.notes}</p>}
        {q.terms && <details className="mt-4 text-sm text-hotel-warmGray"><summary className="cursor-pointer">Terms</summary><p className="mt-2 whitespace-pre-line">{q.terms}</p></details>}
      </article>

      {problem && <div className="mt-5"><Notice tone="error">{problem}</Notice></div>}

      {open && !declining && (
        <div className="mt-6 flex flex-wrap gap-3">
          <button className="btn-primary h-12 px-10" disabled={busy} onClick={accept}>{busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Accept quotation</button>
          <button className="btn-ghost h-12" onClick={() => setDeclining(true)}>Decline</button>
        </div>
      )}
      {open && declining && (
        <div className="page-enter mt-6">
          <label htmlFor="why" className="mb-1 block text-xs font-medium">Anything we could do differently? (optional)</label>
          <textarea id="why" className="field" rows={3} value={reason} onChange={e => setReason(e.target.value)} />
          <div className="mt-3 flex gap-3"><button className="btn-danger" disabled={busy} onClick={decline}>Decline quotation</button><button className="btn-ghost" onClick={() => setDeclining(false)}>Go back</button></div>
        </div>
      )}
    </section>
  );
}
