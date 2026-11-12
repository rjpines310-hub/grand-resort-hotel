import { FormEvent, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { apiError } from '@/lib/format';
import { AuthShell, fieldLabel, FormError } from './Shell';

/**
 * One-click demo accounts. Shown in development, or in a build made with
 * VITE_DEMO_LOGIN=true, so a production deployment never advertises logins.
 */
const DEMO_ENABLED = import.meta.env.DEV || import.meta.env.VITE_DEMO_LOGIN === 'true';
const DEMO_PASSWORD = 'password123';
const DEMO_ACCOUNTS = [
  { email: 'admin@grandresort.com', role: 'Super admin', sees: 'Everything' },
  { email: 'gm@grandresort.com', role: 'General manager', sees: 'All operations' },
  { email: 'reservations@grandresort.com', role: 'Reservations', sees: 'Sales & bookings' },
  { email: 'frontdesk@grandresort.com', role: 'Front desk', sees: 'Arrivals & folios' },
  { email: 'housekeeping@grandresort.com', role: 'Housekeeping', sees: 'Room cleaning' },
  { email: 'maintenance@grandresort.com', role: 'Maintenance', sees: 'Work orders' },
  { email: 'accounts@grandresort.com', role: 'Accountant', sees: 'Payments & reports' },
  { email: 'marketing@grandresort.com', role: 'Marketing', sees: 'Offers & content' },
];

export function Login() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [demoBusy, setDemoBusy] = useState<string | null>(null);

  // Only follow same-site paths, so a crafted link cannot bounce staff to another site.
  const target = params.get('redirect');
  const redirect = target && target.startsWith('/') && !target.startsWith('//') ? target : '/admin';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(email, password);
      navigate(redirect, { replace: true });
    } catch (err) {
      setError(apiError(err, 'Invalid email or password.'));
    } finally {
      setBusy(false);
    }
  };

  const demoSignIn = async (account: string) => {
    setError('');
    setDemoBusy(account);
    try {
      await login(account, DEMO_PASSWORD);
      navigate(redirect, { replace: true });
    } catch (err) {
      setError(apiError(err, 'Demo sign-in failed. Has the database been seeded?'));
    } finally {
      setDemoBusy(null);
    }
  };

  return (
    <AuthShell title="Staff sign in" description="For hotel team members. Guests can manage a stay from the website." footer={<Link to="/manage-booking" className="underline">Looking for your booking?</Link>}>
      <form onSubmit={submit} className="space-y-4">
        <div><label htmlFor="email" className={fieldLabel}>Work email</label><input id="email" type="email" required autoComplete="username" className="field" value={email} onChange={e => setEmail(e.target.value)} /></div>
        <div>
          <div className="flex justify-between"><label htmlFor="password" className={fieldLabel}>Password</label><Link to="/forgot-password" className="text-xs underline">Forgot password?</Link></div>
          <div className="relative">
            <input id="password" type={show ? 'text' : 'password'} required autoComplete="current-password" className="field pr-10" value={password} onChange={e => setPassword(e.target.value)} />
            <button type="button" aria-label={show ? 'Hide password' : 'Show password'} className="absolute inset-y-0 right-0 px-3 text-hotel-warmGray" onClick={() => setShow(s => !s)}>{show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
          </div>
        </div>
        <FormError>{error}</FormError>
        <button className="btn-primary w-full" disabled={busy || Boolean(demoBusy)}>{busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Sign in</button>
      </form>

      {DEMO_ENABLED && (
        <section aria-labelledby="demo-heading" className="mt-8 border-t pt-6">
          <h2 id="demo-heading" className="eyebrow">Try the demo</h2>
          <p className="mt-1 text-xs text-hotel-warmGray">Sign in with one click. Each role sees only its own menus.</p>
          <ul className="mt-3 grid grid-cols-2 gap-2">
            {DEMO_ACCOUNTS.map(a => (
              <li key={a.email}>
                <button
                  type="button"
                  onClick={() => demoSignIn(a.email)}
                  disabled={busy || Boolean(demoBusy)}
                  aria-label={`Sign in as demo ${a.role}`}
                  className="group flex w-full items-center justify-between gap-2 rounded-md border bg-white px-3 py-2 text-left transition-all hover:-translate-y-px hover:border-hotel-gold hover:shadow-sm disabled:opacity-60 disabled:hover:translate-y-0"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-hotel-deep">{a.role}</span>
                    <span className="block truncate text-[0.7rem] text-hotel-warmGray">{a.sees}</span>
                  </span>
                  {demoBusy === a.email && <Loader2 className="h-4 w-4 flex-none animate-spin text-hotel-gold" aria-hidden />}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </AuthShell>
  );
}
