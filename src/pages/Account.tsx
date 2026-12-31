import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { AuthenticatorQr, BackupCodes, CodeInput } from '@/components/SecondStep';
import { Button, ErrorNote, Field, Modal, PageHead } from '@/components/ui';
import { api, ok, setCsrf } from '@/lib/api';
import { useSession } from '@/lib/session';

export function Account() {
  const { me } = useSession();
  const qc = useQueryClient();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const change = useMutation({
    mutationFn: async () => {
      if (next !== again) throw new Error('The new passwords don’t match.');
      return ok(await api.POST('/auth/staff/password', { body: { currentPassword: current, newPassword: next } }));
    },
    // The API ends every session, including this one, so go back to sign-in.
    onSuccess: () => { setCsrf(null); qc.clear(); qc.setQueryData(['me'], null); },
  });
  return (
    <>
      <PageHead title="My account" sub={`${me.name} · ${me.role.replace('_', ' ')}`} />
      <div className="grid max-w-5xl items-start gap-4 lg:grid-cols-2">
      <SignInSecurity />
      <form className="card space-y-4 p-6" onSubmit={(e) => { e.preventDefault(); change.mutate(); }}>
        <h2 className="font-semibold">Change password</h2>
        <Field label="Current password"><input className="input" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} maxLength={256} required /></Field>
        <Field label="New password" hint="At least 12 characters. A short sentence is easy to remember and hard to guess."><input className="input" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} minLength={12} maxLength={256} required /></Field>
        <Field label="New password again"><input className="input" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} maxLength={256} required /></Field>
        <ErrorNote error={change.error} />
        <Button type="submit" busy={change.isPending} disabled={next.length < 12}>Change password</Button>
        <p className="text-xs text-mute">This signs you out on every device.</p>
      </form>
      </div>
    </>
  );
}

/** Authenticator app and backup codes. */
function SignInSecurity() {
  const { withReauth } = useSession();
  const qc = useQueryClient();
  const [setup, setSetup] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const q = useQuery({ queryKey: ['my-security'], queryFn: async () => ok(await api.GET('/auth/staff/security')) });
  const start = useMutation({ mutationFn: () => withReauth(async () => ok(await api.POST('/auth/staff/authenticator'))), onSuccess: (r) => { setCode(''); confirm.reset(); setSetup(r); } });
  const confirm = useMutation({
    mutationFn: async () => ok(await api.POST('/auth/staff/authenticator/confirm', { body: { code } })),
    onSuccess: (r) => { setSetup(null); setCodes(r.backupCodes); void qc.invalidateQueries({ queryKey: ['my-security'] }); },
    onError: () => setCode(''),
  });
  const fresh = useMutation({ mutationFn: () => withReauth(async () => ok(await api.POST('/auth/staff/backup-codes'))), onSuccess: (r) => { setCodes(r.backupCodes); void qc.invalidateQueries({ queryKey: ['my-security'] }); } });
  const app = q.data?.method === 'authenticator';
  const left = q.data?.backupCodesLeft ?? 0;
  return (
    <section className="card space-y-4 p-6">
      <h2 className="font-semibold">Sign-in security</h2>
      {q.data && (
        <>
          <p className="flex gap-3 text-sm"><ShieldCheck size={20} className={`shrink-0 ${app ? 'text-ok' : 'text-warn'}`} /><span>{app ? 'You use an authenticator app after your password.' : 'You use a personal code after your password. An authenticator app is safer, because its code changes every 30 seconds.'}</span></p>
          {app && <p className="flex gap-3 text-sm"><KeyRound size={20} className={`shrink-0 ${left < 3 ? 'text-bad' : 'text-ok'}`} /><span>{left === 0 ? 'You have no backup codes. Make some now, in case you lose your phone.' : `${left} backup code${left === 1 ? '' : 's'} left. Each works once in place of the authenticator.`}</span></p>}
          <div className="flex flex-wrap gap-2">
            {app && <Button tone={left === 0 ? 'primary' : 'ghost'} busy={fresh.isPending} onClick={() => fresh.mutate()}>{left === 0 ? 'Make backup codes' : 'Make new backup codes'}</Button>}
            <Button tone={app ? 'ghost' : 'primary'} busy={start.isPending} onClick={() => start.mutate()}>{app ? 'Move to a new phone' : 'Set up an authenticator app'}</Button>
          </div>
          {app && left > 0 && <p className="text-xs text-mute">New codes replace the old ones.</p>}
        </>
      )}
      <ErrorNote error={q.error ?? start.error ?? fresh.error} />
      {setup && (
        <Modal open onClose={() => setSetup(null)} title="Set up your authenticator app" width="max-w-md">
          <form className="space-y-4 text-sm" onSubmit={(e) => { e.preventDefault(); confirm.mutate(); }}>
            <div><p className="text-mute">Scan this with Google Authenticator, Microsoft Authenticator or any authenticator app, then enter the code it shows.</p><AuthenticatorQr uri={setup.otpauthUri} secret={setup.secret} /></div>
            <CodeInput value={code} onChange={setCode} digitsOnly />
            <ErrorNote error={confirm.error} />
            <Button type="submit" className="w-full" busy={confirm.isPending} disabled={code.length !== 6}>Confirm</Button>
          </form>
        </Modal>
      )}
      {codes && <Modal open onClose={() => setCodes(null)} title="Your backup codes" width="max-w-md"><BackupCodes codes={codes} onDone={() => setCodes(null)} /></Modal>}
    </section>
  );
}
