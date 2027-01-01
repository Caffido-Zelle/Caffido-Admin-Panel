import { useMutation, useQuery } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Select } from '@/components/pickers';
import { api, ok } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Button, ErrorNote, Field, Modal } from './ui';

export type Action = 'discount' | 'edit' | 'cancel' | 'refund';
const WHAT: Record<Action, string> = { discount: 'Give a discount', edit: 'Change this order', cancel: 'Cancel this order', refund: 'Refund' };
type Ask = { actions: Action[]; done: (token: string | null | undefined) => void };
const load = async (id: string) => ok(await api.GET('/branches/{id}/approvals', { params: { path: { id } } }));

/**
 * Asks for the code the owner's settings want before an action. `ask` answers with the approval to send along,
 * `undefined` when none is needed, or `null` when the person closed the window. Put `dialog` somewhere on the page.
 */
export function useApproval(branchId: string): { ask: (actions: Action[]) => Promise<string | null | undefined>; dialog: ReactNode; rules: Awaited<ReturnType<typeof load>>['rules'] | undefined } {
  const q = useQuery({ queryKey: ['approvals', branchId], enabled: !!branchId, staleTime: 60_000, queryFn: () => load(branchId) });
  const [now, setNow] = useState<Ask | null>(null);
  const ask = async (actions: Action[]) => {
    const { rules } = q.data ?? (await load(branchId));
    const needed = actions.filter((a) => rules[a] !== 'none');
    if (!needed.length) return undefined;
    return new Promise<string | null | undefined>((done) => setNow({ actions: needed, done }));
  };
  const finish = (v: string | null) => { now?.done(v); setNow(null); };
  return { ask, rules: q.data?.rules, dialog: now && q.data && <ApprovalDialog branchId={branchId} data={q.data} actions={now.actions} onDone={finish} /> };
}

function ApprovalDialog({ branchId, data, actions, onDone }: { branchId: string; data: Awaited<ReturnType<typeof load>>; actions: Action[]; onDone: (token: string | null) => void }) {
  const { me } = useSession();
  const strict = actions.some((a) => data.rules[a] === 'manager') ? 'manager' : actions.some((a) => data.rules[a] === 'self') ? 'self' : 'staff';
  const people = data.people.filter((p) => (strict === 'manager' ? p.manager : strict === 'self' ? p.id === me.id : true));
  const [who, setWho] = useState(() => people.find((p) => p.id === me.id)?.id ?? people[0]?.id ?? '');
  const [code, setCode] = useState('');
  const person = people.find((p) => p.id === who);
  const plain = code.replace(/[\s-]/g, '');
  const good = /^(\d{4,6}|[A-Za-z0-9]{10})$/.test(plain);
  const give = useMutation({
    mutationFn: async () => ok(await api.POST('/approvals', { body: { branchId, actions, approverId: who, code: plain } })),
    onSuccess: (r) => onDone(r.approval),
    onError: () => setCode(''),
  });
  return (
    <Modal open onClose={() => onDone(null)} title={strict === 'manager' ? 'Manager approval' : strict === 'self' ? 'Confirm it’s you' : 'Approval'} width="max-w-sm">
      <form onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); if (good && who) give.mutate(); }}>
        <p className="flex gap-3 text-sm text-mute"><ShieldCheck className="shrink-0 text-acc" size={20} /><span><b className="text-ink">{actions.map((a) => WHAT[a]).join(' and ')}</b><br />{strict === 'manager' ? 'A manager enters their own code here.' : strict === 'self' ? 'Enter your own code.' : 'Any team member enters their own code.'}</span></p>
        {people.length === 0 ? <p role="alert" className="mt-4 rounded-xl bg-bad/10 p-3 text-sm text-bad">Nobody at this branch can approve this. The owner can change that in Settings → Approvals or in Staff → Roles.</p> : (
          <div className="mt-4 space-y-4">
            {people.length > 1 && <Field label="Who is approving?"><Select className="input" value={who} onChange={(e) => { setWho(e.target.value); setCode(''); give.reset(); }}>{people.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.role}</option>)}</Select></Field>}
            <Field label={`Code of ${person?.name ?? ''}`} hint={person?.hasPin ? 'Their PIN, or the 6-digit code from their authenticator app.' : 'The 6-digit code from their authenticator app, or their sign-in code.'}>
              <input key={who} autoFocus data-focus type="password" inputMode="numeric" autoComplete="off" className="input !h-14 text-center text-2xl tracking-[.4em]" maxLength={12} value={code} onChange={(e) => setCode(e.target.value)} />
            </Field>
          </div>
        )}
        <div className="mt-3"><ErrorNote error={give.error} /></div>
        <div className="mt-5 flex justify-end gap-2"><Button tone="ghost" onClick={() => onDone(null)}>Cancel</Button><Button type="submit" disabled={!good || !who} busy={give.isPending}>Approve</Button></div>
      </form>
    </Modal>
  );
}
