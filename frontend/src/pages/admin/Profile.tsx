import { FormEvent, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Loader2 } from 'lucide-react';
import { PageHeader, Panel } from '@/components/admin/kit';
import { useAuth } from '@/contexts/AuthContext';
import { apiError, label } from '@/lib/format';
import { api } from '@/services/api';

export function Profile() {
  const { user, refreshUser } = useAuth();
  const [details, setDetails] = useState({ firstName: '', lastName: '', phone: '' });
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [busy, setBusy] = useState<'details' | 'password' | null>(null);
  const [error, setError] = useState('');

  useEffect(() => { if (user) setDetails({ firstName: user.firstName, lastName: user.lastName, phone: user.phone ?? '' }); }, [user]);

  const saveDetails = async (e: FormEvent) => {
    e.preventDefault();
    setBusy('details');
    try { await api.put('/auth/me', details); await refreshUser(); toast.success('Profile updated'); }
    catch (err) { toast.error(apiError(err)); } finally { setBusy(null); }
  };

  const savePassword = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (passwords.newPassword !== passwords.confirm) return setError('The new passwords do not match.');
    setBusy('password');
    try {
      await api.put('/auth/change-password', { currentPassword: passwords.currentPassword, newPassword: passwords.newPassword });
      toast.success('Password changed');
      setPasswords({ currentPassword: '', newPassword: '', confirm: '' });
    } catch (err) { setError(apiError(err)); } finally { setBusy(null); }
  };

  const lab = 'mb-1 block text-xs font-medium';
  return (
    <>
      <PageHeader eyebrow={user ? label(user.role) : undefined} title="Your profile" description={user?.email} />
      <div className="grid max-w-3xl gap-5 md:grid-cols-2">
        <Panel title="Details">
          <form onSubmit={saveDetails} className="space-y-3">
            <div><label className={lab} htmlFor="p-f">First name</label><input id="p-f" required className="field" value={details.firstName} onChange={e => setDetails({ ...details, firstName: e.target.value })} /></div>
            <div><label className={lab} htmlFor="p-l">Last name</label><input id="p-l" required className="field" value={details.lastName} onChange={e => setDetails({ ...details, lastName: e.target.value })} /></div>
            <div><label className={lab} htmlFor="p-p">Phone</label><input id="p-p" type="tel" className="field" value={details.phone} onChange={e => setDetails({ ...details, phone: e.target.value })} /></div>
            <button className="btn-primary" disabled={busy === 'details'}>{busy === 'details' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Save</button>
          </form>
        </Panel>
        <Panel title="Password">
          <form onSubmit={savePassword} className="space-y-3">
            <div><label className={lab} htmlFor="p-c">Current password</label><input id="p-c" required type="password" autoComplete="current-password" className="field" value={passwords.currentPassword} onChange={e => setPasswords({ ...passwords, currentPassword: e.target.value })} /></div>
            <div><label className={lab} htmlFor="p-n">New password</label><input id="p-n" required minLength={8} type="password" autoComplete="new-password" className="field" value={passwords.newPassword} onChange={e => setPasswords({ ...passwords, newPassword: e.target.value })} /></div>
            <div><label className={lab} htmlFor="p-r">Repeat new password</label><input id="p-r" required type="password" autoComplete="new-password" className="field" value={passwords.confirm} onChange={e => setPasswords({ ...passwords, confirm: e.target.value })} /></div>
            {error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
            <button className="btn-primary" disabled={busy === 'password'}>{busy === 'password' && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Change password</button>
          </form>
        </Panel>
      </div>
    </>
  );
}
