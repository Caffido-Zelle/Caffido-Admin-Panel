import { ChevronDown, Search } from 'lucide-react';
import { useState } from 'react';

export interface Scope { categoryKeys: string[]; productIds: string[]; exceptIds: string[] }
interface Cat { key: string; name: string }
interface Item { id: string; name: string; categoryKey: string; active: boolean }
export const scopeEmpty = (s: Scope) => s.categoryKeys.length + s.productIds.length === 0;

/** Whether a scope covers an item, the same way the server decides it. */
const covers = (s: Scope, p: Item) => !s.exceptIds.includes(p.id) && (s.productIds.includes(p.id) || s.categoryKeys.includes(p.categoryKey));
const Box = ({ on, some }: { on: boolean; some?: boolean }) => <span aria-hidden className={`grid size-5 shrink-0 place-items-center rounded-md border-2 text-[11px] font-black leading-none ${on || some ? 'border-acc bg-acc text-onacc' : 'border-line'}`}>{on ? '✓' : some ? '–' : ''}</span>;

/**
 * Chooses menu items for a reward: whole categories, single items, or a category without some of its items. A ticked
 * category also covers items added to it later; unticking one item leaves only that item out.
 */
export function ItemScope({ value, onChange, cats, items, wholeMenu = true }: { value: Scope; onChange: (s: Scope) => void; cats: readonly Cat[]; items: readonly Item[]; wholeMenu?: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const term = q.trim().toLowerCase();
  const all = scopeEmpty(value);
  const flip = (p: Item) => {
    const on = covers(value, p);
    const inCat = value.categoryKeys.includes(p.categoryKey);
    onChange({
      ...value,
      productIds: on || inCat ? value.productIds.filter((x) => x !== p.id) : [...value.productIds, p.id],
      exceptIds: on && inCat ? [...value.exceptIds, p.id] : value.exceptIds.filter((x) => x !== p.id),
    });
  };
  const flipCat = (c: Cat) => {
    const mine = new Set(items.filter((p) => p.categoryKey === c.key).map((p) => p.id));
    const full = value.categoryKeys.includes(c.key) && !value.exceptIds.some((x) => mine.has(x));
    onChange({ categoryKeys: full ? value.categoryKeys.filter((k) => k !== c.key) : [...new Set([...value.categoryKeys, c.key])], productIds: value.productIds.filter((x) => !mine.has(x)), exceptIds: value.exceptIds.filter((x) => !mine.has(x)) });
  };
  const shown = items.filter((p) => p.active || value.productIds.includes(p.id));
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        {wholeMenu && <button type="button" aria-pressed={all} onClick={() => onChange({ categoryKeys: [], productIds: [], exceptIds: [] })} className={`h-9 rounded-full border px-3.5 text-xs font-semibold ${all ? 'border-acc bg-acc text-onacc' : 'border-line text-mute hover:border-warn'}`}>Whole menu</button>}
        <label className="relative min-w-48 flex-1"><Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute" /><input className="input !h-9 !pl-9 text-xs" placeholder="Find an item, e.g. Spanish Latte" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find an item" /></label>
      </div>
      <ul className="max-h-80 divide-y divide-line overflow-y-auto rounded-[16px] border border-line">
        {cats.map((c) => {
          const list = shown.filter((p) => p.categoryKey === c.key && (!term || p.name.toLowerCase().includes(term)));
          if (!list.length) return null;
          const mine = shown.filter((p) => p.categoryKey === c.key);
          const on = mine.filter((p) => covers(value, p)).length;
          const full = on === mine.length && value.categoryKeys.includes(c.key);
          const wide = open === c.key || term !== '';
          return (
            <li key={c.key}>
              <div className="flex items-center gap-3 px-3.5 py-2.5 text-sm">
                <button type="button" role="checkbox" aria-checked={full ? true : on ? 'mixed' : false} aria-label={`All of ${c.name}`} onClick={() => flipCat(c)}><Box on={full} some={on > 0} /></button>
                <button type="button" className="flex flex-1 items-center gap-2 text-left font-medium" aria-expanded={wide} onClick={() => setOpen(open === c.key ? null : c.key)}>{c.name}<span className="flex-1 text-xs font-normal text-mute">{full ? 'all items' : on ? `${on} of ${mine.length}` : `${mine.length} items`}</span><ChevronDown size={16} className={`text-mute transition ${wide ? 'rotate-180' : ''}`} /></button>
              </div>
              {wide && <div className="grid gap-x-4 px-3.5 pb-3 pl-11 sm:grid-cols-2">{list.map((p) => <button key={p.id} type="button" role="checkbox" aria-checked={covers(value, p)} onClick={() => flip(p)} className="flex items-center gap-2.5 py-1.5 text-left text-sm"><Box on={covers(value, p)} /> {p.name}</button>)}</div>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
