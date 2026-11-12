import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { apiError } from '@/lib/format';
import { api } from '@/services/api';
import { AuthShell, fieldLabel, FormError } from './Shell';

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try { await api.post('/auth/forgot-password', { email }); setSent(true); }
    catch (err) { setError(apiError(err)); } finally { setBusy(false); }
  };

  if (sent) return <AuthShell title="Check your email" description={`If ${email} belongs to a staff account, a link to choose a new password is on its way.`} footer={<Link to="/login" className="underline">Back to sign in</Link>}><span /></AuthShell>;

  return (
    <AuthShell title="Reset your password" description="We’ll email you a link to choose a new one." footer={<Link to="/login" className="underline">Back to sign in</Link>}>
      <form onSubmit={submit} className="space-y-4">
        <div><label htmlFor="email" className={fieldLabel}>Work email</label><input id="email" type="email" required className="field" value={email} onChange={e => setEmail(e.target.value)} /></div>
        <FormError>{error}</FormError>
        <button className="btn-primary w-full" disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Send reset link</button>
      </form>
    </AuthShell>
  );
}
