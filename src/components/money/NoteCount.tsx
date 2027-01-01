import { useState } from 'react';
import { rs } from '@/lib/format';
import { amountOf } from '@/lib/money';

const NOTES = [5000, 1000, 500, 100, 75, 50, 20, 10, 5, 2, 1];
export interface Count { cash: number | null; counts?: Record<string, number> }
const sum = (n: Record<string, string>) => NOTES.reduce((t, k) => t + k * 100 * Number(n[k] || 0), 0);

/** Counting the drawer: note by note, or just the total. */
export function NoteCount({ onChange }: { onChange: (c: Count) => void }) {
  const [byNote, setByNote] = useState(true);
  const [n, setN] = useState<Record<string, string>>({});
  const [text, setText] = useState('');
  const set = (k: number, v: string) => {
    const next = { ...n, [k]: v.replace(/\D/g, '').slice(0, 4) };
    setN(next);
    const counts = Object.fromEntries(Object.entries(next).filter(([, x]) => Number(x) > 0).map(([a, x]) => [a, Number(x)]));
    onChange(Object.values(next).some((x) => x !== '') ? { cash: sum(next), counts } : { cash: null });
  };
  const flip = (v: boolean) => { setByNote(v); setN({}); setText(''); onChange({ cash: null }); };
  return (
    <div>
      <div className="mb-3 flex gap-2 text-xs">{([[true, 'Count the notes'], [false, 'Type the total']] as const).map(([v, l]) => <button key={l} type="button" aria-pressed={byNote === v} onClick={() => byNote !== v && flip(v)} className={`h-8 rounded-full border px-3.5 font-semibold ${byNote === v ? 'border-acc bg-acc text-onacc' : 'border-line text-mute'}`}>{l}</button>)}</div>
      {byNote ? (
        <>
          <div className="grid grid-cols-2 gap-x-5 gap-y-1.5 sm:grid-cols-3">
            {NOTES.map((k) => <label key={k} className="flex items-center gap-2 text-sm"><span className="w-12 text-right font-semibold tabular-nums">{k.toLocaleString('en-PK')}</span><span className="text-mute">×</span><input className="input !h-9 min-w-0 flex-1 !px-2 text-center tabular-nums" inputMode="numeric" placeholder="0" value={n[k] ?? ''} onChange={(e) => set(k, e.target.value)} aria-label={`Number of ${k} rupee notes or coins`} /></label>)}
          </div>
          <p className="mt-3 flex items-baseline justify-between rounded-2xl bg-sunk px-4 py-3"><span className="text-sm text-mute">Counted</span><span className="serif text-2xl">{rs(sum(n))}</span></p>
        </>
      ) : (
        <input autoFocus data-focus className="input !h-13 text-xl" inputMode="decimal" placeholder="Cash in the drawer (Rs.)" maxLength={11} value={text} onChange={(e) => { setText(e.target.value); onChange({ cash: amountOf(e.target.value) }); }} aria-label="Cash in the drawer in rupees" />
      )}
    </div>
  );
}
