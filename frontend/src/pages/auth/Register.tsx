import { FormEvent, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { apiError } from '@/lib/format';
import { api } from '@/services/api';
import { AuthShell, fieldLabel, FormError } from './Shell';

/** First-run setup only: creates the owner account while no staff accounts exist. */
export function Register() {
  const navigate = useNavigate();
  const { register } = useAuth();
  const status = useQuery({ queryKey: ['registration-status'], queryFn: () => api.get('/auth/registration-status').then(r => r.data) });
  const [f, setF] = useState({ firstName: '', lastName: '', email: '', phone: '', password: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF(v => ({ ...v, [k]: e.target.value }));

  if (status.isLoading) return null;
  if (status.data && status.data.open === false) {
    return <AuthShell title="Accounts are managed by your administrator" description="Ask your general manager or administrator to create a staff account for you." footer={<Link to="/login" className="underline">Back to sign in</Link>}><span /></AuthShell>;
  }
  if (status.error) return <Navigate to="/login" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (f.password !== f.confirm) return setError('The passwords do not match.');
    setBusy(true);
    try {
      await register({ email: f.email, password: f.password, firstName: f.firstName, lastName: f.lastName, phone: f.phone || undefined });
      navigate('/admin', { replace: true });
    } catch (err) { setError(apiError(err)); } finally { setBusy(false); }
  };

  return (
    <AuthShell title="Set up your hotel" description="This creates the owner account. Further staff are added from inside the console.">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div><label htmlFor="fn" className={fieldLabel}>First name</label><input id="fn" required className="field" value={f.firstName} onChange={set('firstName')} /></div>
          <div><label htmlFor="ln" className={fieldLabel}>Last name</label><input id="ln" required className="field" value={f.lastName} onChange={set('lastName')} /></div>
        </div>
        <div><label htmlFor="em" className={fieldLabel}>Email</label><input id="em" type="email" required autoComplete="username" className="field" value={f.email} onChange={set('email')} /></div>
        <div><label htmlFor="pw" className={fieldLabel}>Password</label><input id="pw" type="password" minLength={8} required autoComplete="new-password" className="field" value={f.password} onChange={set('password')} /><p className="mt-1 text-xs text-hotel-warmGray">At least 8 characters.</p></div>
        <div><label htmlFor="pc" className={fieldLabel}>Repeat password</label><input id="pc" type="password" required autoComplete="new-password" className="field" value={f.confirm} onChange={set('confirm')} /></div>
        <FormError>{error}</FormError>
        <button className="btn-primary w-full" disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Create owner account</button>
      </form>
    </AuthShell>
  );
}
