import { Percent, X } from 'lucide-react';
import { useState } from 'react';
import { Button, Modal } from '@/components/ui';
import { rs } from '@/lib/format';
import { amountOf } from '@/lib/money';

export interface Discount { kind: 'pct' | 'amount'; value: number; reason: string }
export const discountText = (d: { kind: string; value: number }) => (d.kind === 'pct' ? `${d.value}%` : rs(d.value));
export const discountBody = (d: Discount) => ({ kind: d.kind, value: d.value, ...(d.reason ? { reason: d.reason } : {}) });

/** A discount from the team: a button that opens a small window for percent or rupees. */
export function DiscountPick({ value, onChange, amount }: { value: Discount | null; onChange: (d: Discount | null) => void; amount?: number | undefined }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {value ? (
        <span className="flex h-10 items-center gap-2 rounded-xl bg-ok/15 px-3 text-sm font-semibold text-ok">
          <button type="button" className="flex flex-1 items-center gap-2 text-left" onClick={() => setOpen(true)}><Percent size={15} /> Discount {discountText(value)}{amount !== undefined && value.kind === 'pct' ? ` · −${rs(amount)}` : ''}</button>
          <button type="button" aria-label="Remove the discount" onClick={() => onChange(null)}><X size={15} /></button>
        </span>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="flex h-10 items-center justify-center gap-2 rounded-xl border border-dashed border-line text-sm font-semibold text-mute transition hover:border-warn hover:text-ink"><Percent size={15} /> Give a discount</button>
      )}
      {open && <DiscountDialog start={value} onClose={() => setOpen(false)} onDone={(d) => { onChange(d); setOpen(false); }} />}
    </>
  );
}

function DiscountDialog({ start, onClose, onDone }: { start: Discount | null; onClose: () => void; onDone: (d: Discount) => void }) {
  const [kind, setKind] = useState<Discount['kind']>(start?.kind ?? 'pct');
  const [text, setText] = useState(start ? String(start.kind === 'pct' ? start.value : start.value / 100) : '');
  const [reason, setReason] = useState(start?.reason ?? '');
  const n = kind === 'pct' ? (/^\d{1,3}$/.test(text.trim()) ? Number(text) : null) : amountOf(text);
  const good = n !== null && n > 0 && (kind === 'amount' || n <= 100);
  return (
    <Modal open onClose={onClose} title="Discount" width="max-w-sm">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); if (good) onDone({ kind, value: n, reason: reason.trim() }); }}>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Kind of discount">
          {([['pct', 'Percent (%)'], ['amount', 'Rupees (Rs.)']] as const).map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => { setKind(k); setText(''); }} className={`h-11 rounded-2xl border-2 text-sm font-semibold ${kind === k ? 'border-acc bg-acc/10 text-acc' : 'border-line text-mute'}`}>{l}</button>)}
        </div>
        {kind === 'pct' && <div className="flex flex-wrap gap-2">{[5, 10, 15, 20, 25, 50].map((p) => <button key={p} type="button" aria-pressed={text === String(p)} onClick={() => setText(String(p))} className={`h-10 rounded-xl border-2 px-3.5 text-sm font-semibold ${text === String(p) ? 'border-acc text-acc' : 'border-line'}`}>{p}%</button>)}</div>}
        <input autoFocus data-focus className="input !h-12 text-lg" inputMode="decimal" maxLength={10} placeholder={kind === 'pct' ? 'Percent off' : 'Rupees off'} value={text} onChange={(e) => setText(e.target.value)} aria-label={kind === 'pct' ? 'Percent off' : 'Rupees off'} />
        <input className="input" maxLength={100} placeholder="Reason, e.g. regular customer" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason" />
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={!good}>Use discount</Button></div>
      </form>
    </Modal>
  );
}
