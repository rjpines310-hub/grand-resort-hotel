import { FormEvent, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Loader2 } from 'lucide-react';
import { apiError } from '@/lib/format';
import { api } from '@/services/api';
import { AuthShell, fieldLabel, FormError } from './Shell';

export function ResetPassword() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get('token');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!token) return <AuthShell title="This link isn’t valid" description="Password reset links are single use and expire. Request a new one." footer={<Link to="/forgot-password" className="underline">Request a new link</Link>}><span /></AuthShell>;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (password !== confirm) return setError('The passwords do not match.');
    setBusy(true);
    try {
      await api.post('/auth/reset-password', { token, password });
      toast.success('Password updated. Please sign in.');
      navigate('/login', { replace: true });
    } catch (err) { setError(apiError(err)); } finally { setBusy(false); }
  };

  return (
    <AuthShell title="Choose a new password">
      <form onSubmit={submit} className="space-y-4">
        <div><label htmlFor="pw" className={fieldLabel}>New password</label><input id="pw" type="password" minLength={8} required autoComplete="new-password" className="field" value={password} onChange={e => setPassword(e.target.value)} /><p className="mt-1 text-xs text-hotel-warmGray">At least 8 characters.</p></div>
        <div><label htmlFor="pc" className={fieldLabel}>Repeat new password</label><input id="pc" type="password" required autoComplete="new-password" className="field" value={confirm} onChange={e => setConfirm(e.target.value)} /></div>
        <FormError>{error}</FormError>
        <button className="btn-primary w-full" disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Update password</button>
      </form>
    </AuthShell>
  );
}
