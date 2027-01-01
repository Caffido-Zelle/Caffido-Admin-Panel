import { KeyRound, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { Logo } from '@/components/Logo';
import { AuthenticatorQr, BackupCodes, CodeInput, isCode } from '@/components/SecondStep';
import { Button, ErrorNote, Field } from '@/components/ui';
import { api, ok, setCsrf } from '@/lib/api';

type Step = { kind: 'password' } | { kind: 'verify'; challengeId: string; method: 'authenticator' | 'code' } | { kind: 'enroll'; challengeId: string; uri: string; secret: string } | { kind: 'backup'; codes: string[] };

export function Login({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState<Step>({ kind: 'password' });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const submitPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = ok(await api.POST('/auth/staff/login', { body: { email, password } }));
      setPassword('');
      setStep(r.mfa === 'enroll' ? { kind: 'enroll', challengeId: r.challengeId, uri: r.otpauthUri, secret: r.secret } : { kind: 'verify', challengeId: r.challengeId, method: r.method });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const submitCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step.kind === 'password' || step.kind === 'backup') return;
    setBusy(true);
    setError(null);
    try {
      const r = ok(await api.POST('/auth/staff/mfa', { body: { challengeId: step.challengeId, code } }));
      setCsrf(r.csrfToken);
      // Already signed in; the codes are shown first because they can't be seen again.
      if (r.backupCodes) setStep({ kind: 'backup', codes: r.backupCodes });
      else onDone();
    } catch (err) {
      setError(err);
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-full place-items-center bg-side p-4 text-ink">
      <div className="card w-full max-w-md p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <Logo className="h-20 w-auto text-acc" />
          <p className="mt-2 text-sm text-mute">Admin panel</p>
        </div>

        {step.kind === 'backup' ? (
          <>
            <h1 className="serif mb-3 text-2xl">Your backup codes</h1>
            <BackupCodes codes={step.codes} onDone={onDone} />
          </>
        ) : step.kind === 'password' ? (
          <form onSubmit={submitPassword} className="space-y-4">
            <Field label="Email">
              <input className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} required autoFocus data-focus />
            </Field>
            <Field label="Password">
              <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} maxLength={256} required />
            </Field>
            <ErrorNote error={error} />
            <Button type="submit" busy={busy} className="w-full"><KeyRound size={15} /> Continue</Button>
          </form>
        ) : (
          <form onSubmit={submitCode} className="space-y-4">
            {step.kind === 'enroll' ? (
              <div className="text-sm">
                <p className="font-semibold">Set up two-step sign-in</p>
                <p className="mt-1 text-mute">Scan this with Google Authenticator, Microsoft Authenticator or any authenticator app, then enter the 6-digit code.</p>
                <AuthenticatorQr uri={step.uri} secret={step.secret} />
              </div>
            ) : (
              <p className="flex gap-3 text-sm text-mute"><ShieldCheck size={20} className="shrink-0 text-acc" /> {step.method === 'code' ? 'Enter your 6-digit sign-in code.' : 'Enter the 6-digit code from your authenticator app. Lost your phone? Use a backup code.'}</p>
            )}
            <CodeInput value={code} onChange={setCode} digitsOnly={step.kind === 'enroll' || (step.kind === 'verify' && step.method === 'code')} />
            <ErrorNote error={error} />
            <Button type="submit" busy={busy} disabled={!isCode(code)} className="w-full">Sign in</Button>
            <button type="button" className="w-full text-center text-xs text-mute underline" onClick={() => { setStep({ kind: 'password' }); setCode(''); setError(null); }}>Use a different account</button>
          </form>
        )}
      </div>
    </div>
  );
}
