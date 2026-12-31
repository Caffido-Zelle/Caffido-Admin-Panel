import { ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { useReauthPrompt } from '@/lib/session';
import { CodeInput, isCode } from './SecondStep';
import { Button, Modal } from './ui';

/** Asks for the person's code again before sensitive changes (staff, integration keys). */
export function ReauthDialog() {
  const ctx = useReauthPrompt();
  const [code, setCode] = useState('');
  if (!ctx) return null;
  const close = (v: string | null) => {
    setCode('');
    ctx.answer(v);
  };
  return (
    <Modal open={!!ctx.ask} onClose={() => close(null)} title="Confirm it’s you" width="max-w-sm">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (isCode(code)) close(code);
        }}
      >
        <p className="flex gap-3 text-sm text-mute"><ShieldCheck className="shrink-0 text-acc" size={20} /> Enter the code from your authenticator app, a backup code, or your sign-in code.</p>
        <div className="mt-4"><CodeInput value={code} onChange={setCode} /></div>
        <div className="mt-5 flex justify-end gap-2">
          <Button tone="ghost" onClick={() => close(null)}>Cancel</Button>
          <Button type="submit" disabled={!isCode(code)}>Confirm</Button>
        </div>
      </form>
    </Modal>
  );
}
