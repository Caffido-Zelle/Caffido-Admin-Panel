import { Check, Copy, Printer } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { Button } from './ui';

/** 6 digits, or a backup code like K7QM4-X9TRB. */
export const isCode = (v: string) => /^(\d{6}|[A-Z0-9]{10})$/.test(v.replace(/[\s-]/g, '').toUpperCase());

/** One box for every kind of code, so nobody has to know which one the system wants. */
export function CodeInput({ value, onChange, digitsOnly = false }: { value: string; onChange: (v: string) => void; digitsOnly?: boolean }) {
  const long = /[a-z]/i.test(value) || value.length > 6;
  return (
    <input
      className={`input !h-14 text-center ${long ? 'text-xl tracking-[.15em]' : 'text-2xl tracking-[.5em]'}`}
      inputMode={digitsOnly ? 'numeric' : 'text'}
      autoComplete="one-time-code"
      autoCapitalize="characters"
      spellCheck={false}
      maxLength={digitsOnly ? 6 : 12}
      value={value}
      onChange={(e) => onChange(digitsOnly ? e.target.value.replace(/\D/g, '') : e.target.value.toUpperCase().replace(/[^A-Z0-9 -]/g, ''))}
      aria-label="Code"
      autoFocus data-focus
    />
  );
}

/** The QR code is drawn here in the browser; the key goes nowhere but the person's authenticator app. */
export function AuthenticatorQr({ uri, secret }: { uri: string; secret: string }) {
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => { void QRCode.toDataURL(uri, { margin: 1, width: 220 }).then(setQr); }, [uri]);
  return (
    <>
      <div className="mt-4 grid min-h-[244px] place-items-center rounded-2xl bg-white p-3">{qr && <img src={qr} alt="QR code for your authenticator app" width={220} height={220} />}</div>
      <p className="mt-3 text-xs text-mute">Can’t scan? Enter this key: <code className="select-all break-all font-mono text-ink">{secret}</code></p>
    </>
  );
}

/** Shows backup codes the one time they can be seen. */
export function BackupCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  return (
    <div className="space-y-4 text-sm">
      <p>Keep these somewhere safe, away from your phone. If you lose the phone, type one of them in place of the authenticator code. Each works once, and they can’t be shown again.</p>
      <ul id="receipt" className="grid grid-cols-2 gap-x-6 gap-y-2 rounded-2xl bg-sunk p-5 text-center font-mono text-base tabular-nums">
        {codes.map((c) => <li key={c} className="select-all">{c}</li>)}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button tone="ghost" onClick={() => void navigator.clipboard.writeText(codes.join('\n')).then(() => setCopied(true))}>{copied ? <Check size={15} /> : <Copy size={15} />} {copied ? 'Copied' : 'Copy all'}</Button>
        <Button tone="ghost" onClick={() => window.print()}><Printer size={15} /> Print</Button>
      </div>
      <label className="flex items-center gap-3"><input type="checkbox" className="size-4 accent-[rgb(var(--acc))]" checked={saved} onChange={(e) => setSaved(e.target.checked)} /> I’ve saved these codes</label>
      <Button className="w-full" disabled={!saved} onClick={onDone}>Continue</Button>
    </div>
  );
}
