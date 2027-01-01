import { useMutation, useQuery } from '@tanstack/react-query';
import { Banknote, CreditCard, ImagePlus, Landmark, Loader2, X } from 'lucide-react';
import { useEffect } from 'react';
import { api, ok } from '@/lib/api';
import { uploadPrivate } from '@/lib/money';

export type Method = 'cash' | 'card_counter' | 'bank_transfer';
export interface Payment { method: Method; accountId: string; fileId: string; fileName: string; reference: string }
export const CASH: Payment = { method: 'cash', accountId: '', fileId: '', fileName: '', reference: '' };
/** What the API wants for it. */
export const paymentBody = (p: Payment) => (p.method === 'bank_transfer' ? { payment: p.method, accountId: p.accountId, ...(p.fileId ? { fileId: p.fileId } : {}), ...(p.reference.trim() ? { reference: p.reference.trim() } : {}) } : { payment: p.method });
export const paymentReady = (p: Payment) => p.method !== 'bank_transfer' || p.accountId !== '';

/** Cash, card or bank transfer. A transfer also says which account, and can keep the customer's screenshot. */
export function PaymentPick({ branchId, value, onChange }: { branchId: string; value: Payment; onChange: (p: Payment) => void }) {
  const q = useQuery({ queryKey: ['transfer-accounts', branchId], enabled: !!branchId, queryFn: async () => ok(await api.GET('/branches/{id}/transfer-accounts', { params: { path: { id: branchId } } })) });
  const accounts = q.data ?? [];
  const only = accounts[0]?.id ?? '';
  useEffect(() => { if (value.method === 'bank_transfer' && !value.accountId && only) onChange({ ...value, accountId: only }); }, [value, only, onChange]);
  const up = useMutation({ mutationFn: (f: File) => uploadPrivate(branchId, 'payment', f).then((id) => ({ id, name: f.name })), onSuccess: (f) => onChange({ ...value, fileId: f.id, fileName: f.name }) });
  const at = accounts.find((a) => a.id === value.accountId);
  return (
    <div>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Payment">
        {([['cash', 'Cash', Banknote], ['card_counter', 'Card', CreditCard], ['bank_transfer', 'Transfer', Landmark]] as const).map(([k, l, Icon]) => (
          <button key={k} type="button" role="radio" aria-checked={value.method === k} onClick={() => onChange({ ...value, method: k })} className={`flex h-12 items-center justify-center gap-1.5 rounded-2xl border-2 text-sm font-semibold transition ${value.method === k ? 'border-acc bg-acc/10 text-acc' : 'border-line text-mute hover:text-ink'}`}><Icon size={17} /> {l}</button>
        ))}
      </div>
      {value.method === 'bank_transfer' && (
        <div className="mt-2 space-y-2 rounded-2xl bg-sunk p-3">
          {accounts.length === 0 && !q.isPending && <p className="text-xs text-bad">No account takes transfers yet. Add one in Expenses & accounts.</p>}
          {accounts.length > 1 && <div className="flex flex-wrap gap-1.5">{accounts.map((a) => <button key={a.id} type="button" aria-pressed={a.id === value.accountId} onClick={() => onChange({ ...value, accountId: a.id })} className={`h-8 rounded-full border px-3 text-xs font-semibold ${a.id === value.accountId ? 'border-acc bg-acc text-onacc' : 'border-line bg-panel'}`}>{a.name}</button>)}</div>}
          {at && <p className="text-xs"><b>{[at.bankName, at.title].filter(Boolean).join(' · ') || at.name}</b>{at.number && <span className="mt-0.5 block select-all font-mono text-sm">{at.number}</span>}</p>}
          <div className="grid grid-cols-2 gap-2">
            <input className="input h-9 text-xs" placeholder="Reference (optional)" maxLength={60} value={value.reference} onChange={(e) => onChange({ ...value, reference: e.target.value })} aria-label="Transfer reference" />
            {value.fileId ? (
              <button type="button" onClick={() => onChange({ ...value, fileId: '', fileName: '' })} className="flex h-9 items-center gap-1.5 rounded-xl bg-ok/15 px-3 text-xs font-semibold text-ok"><span className="flex-1 truncate text-left">{value.fileName || 'Screenshot added'}</span><X size={14} aria-label="Remove the screenshot" /></button>
            ) : (
              <label className="flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-line bg-panel px-2 text-xs font-semibold hover:border-warn">
                {up.isPending ? <Loader2 size={14} className="animate-spin" /> : <ImagePlus size={14} />} Add screenshot
                <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) up.mutate(f); e.target.value = ''; }} />
              </label>
            )}
          </div>
          {up.error && <p role="alert" className="text-xs text-bad">{up.error.message}</p>}
        </div>
      )}
    </div>
  );
}
