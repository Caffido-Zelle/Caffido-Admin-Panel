import { Check, Percent } from 'lucide-react';
import { useState } from 'react';
import { ProductThumb } from '@/components/ProductThumb';
import { Modal } from '@/components/ui';
import { API_URL, type PublicMenu } from '@/lib/api';
import { rs } from '@/lib/format';
import { photoFor } from '@/lib/images';

/** Pictures and the "choose size, milk, deal items" windows, shared by Point of sale and the order editor. */
export type Category = PublicMenu['categories'][number];
export type Product = Category['products'][number];
export type Deal = PublicMenu['deals'][number];

/** A tint for each picture, matched to what's in the cup. Mixed with the theme in CSS, so it works in dark mode too. */
const TINTS: [RegExp, string][] = [
  [/mango|honey|pina|lemon|peach|passion|pancake/, 'honey'],
  [/matcha/, 'matcha'],
  [/straw|berry|cherry/, 'berry'],
  [/blue|vanilla-?ice|ice-cream/, 'sky'],
  [/choc|mocha|brownie|oreo|cookie|kitkat|cadbury/, 'cocoa'],
  [/wrap|pita|bagel|sandwich|club/, 'sage'],
  [/lotus|caramel|croissant|biscoff|frappe/, 'caramel'],
];
const tintOf = (slug: string, category: string) => TINTS.find(([r]) => r.test(slug))?.[1] ?? TINTS.find(([r]) => r.test(category))?.[1] ?? 'latte';

export function Photo({ slug, imageKey, imageUrl, category, name, className }: { slug: string; imageKey: string | null; imageUrl: string | null; category: string; name: string; className: string }) {
  if (imageUrl) return <img src={`${API_URL}${imageUrl}`} alt={name} loading="lazy" className={`shrink-0 object-cover ${className}`} />;
  const src = photoFor(slug, imageKey);
  return (
    <span className={`pos-tile tint-${tintOf(slug, category)} grid shrink-0 place-items-center overflow-hidden ${className}`}>
      {src ? <img src={src} alt={name} loading="lazy" className="pos-photo size-full object-contain p-[7%]" /> : <ProductThumb slug="" imageKey={null} imageUrl={null} categoryKey={category} name={name} className="pos-icon size-full !bg-transparent" />}
    </span>
  );
}

export type Index = Map<string, { p: Product; c: Category }>;
/** The deal's own photo, or its first two items side by side. */
export function DealPhoto({ d, byId, className }: { d: Deal; byId: Index; className: string }) {
  if (d.imageUrl) return <img src={`${API_URL}${d.imageUrl}`} alt={d.name} loading="lazy" className={`shrink-0 object-cover ${className}`} />;
  const faces = d.slots.flatMap((s) => { const hits = s.products.map((x) => byId.get(x.id)).filter((h) => h !== undefined); const hit = hits.find((h) => h.p.imageUrl) ?? hits[0]; return hit ? [hit] : []; }).slice(0, 2);
  return (
    <span className={`flex shrink-0 overflow-hidden ${className}`}>
      {faces.map(({ p, c }, i) => <Photo key={i} slug={p.slug} imageKey={p.imageKey} imageUrl={p.imageUrl} category={c.key} name={i ? '' : d.name} className="h-full min-w-0 flex-1" />)}
      {faces.length === 0 && <span className="pos-tile tint-caramel grid size-full place-items-center"><Percent /></span>}
    </span>
  );
}

const optionClass = (on: boolean) => `flex min-h-12 items-center gap-2 rounded-2xl border-2 px-4 py-2 text-left text-sm font-medium transition disabled:opacity-35 ${on ? 'border-acc bg-acc/10 text-acc' : 'border-line hover:border-warn'}`;

export function OptionPicker({ product, category, method, onClose, onAdd }: { product: Product; category: string; method: string; onClose: () => void; onAdd: (ids: string[], detail: string) => void }) {
  const [picks, setPicks] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(product.optionGroups.map((g) => [g.id, g.minSelect >= 1 && g.maxSelect === 1 && g.options[0] ? [g.options.find((o) => o.available && (!o.dineInOnly || method === 'dinein'))?.id ?? ''] : []])),
  );
  const missing = product.optionGroups.find((g) => (picks[g.id]?.filter(Boolean).length ?? 0) < g.minSelect);
  const toggle = (gid: string, min: number, max: number, id: string) =>
    setPicks((cur) => {
      const now = cur[gid] ?? [];
      if (max === 1) return { ...cur, [gid]: now[0] === id && min === 0 ? [] : [id] };
      if (now.includes(id)) return { ...cur, [gid]: now.filter((x) => x !== id) };
      return now.length >= max ? cur : { ...cur, [gid]: [...now, id] };
    });
  const ids = Object.values(picks).flat().filter(Boolean);
  const names = product.optionGroups.flatMap((g) => g.options.filter((o) => ids.includes(o.id)).map((o) => o.name));
  const price = product.basePrice + product.optionGroups.reduce((n, g) => { const on = g.options.filter((o) => picks[g.id]?.includes(o.id)); return n + (on.length ? (g.flatPrice ?? on.reduce((m, o) => m + o.priceDelta, 0)) : 0); }, 0);
  return (
    <Modal open onClose={onClose} title={product.name} width="max-w-2xl">
      <div className="grid gap-6 sm:grid-cols-[200px_1fr]">
        <Photo slug={product.slug} imageKey={product.imageKey} imageUrl={product.imageUrl} category={category} name={product.name} className="aspect-square w-full rounded-[24px] max-sm:hidden" />
        <div>
          {product.optionGroups.map((g) => (
            <fieldset key={g.id} className="mb-5">
              <legend className="mb-2 text-sm font-semibold">{g.name} <span className="font-normal text-mute">{g.maxSelect > 1 ? `· up to ${g.maxSelect}` : ''}{g.flatPrice !== null ? ` · ${rs(g.flatPrice)} for any` : ''}</span></legend>
              <div className="flex flex-wrap gap-2">
                {g.options.map((o) => {
                  const on = Boolean(picks[g.id]?.includes(o.id));
                  return (
                    <button key={o.id} type="button" disabled={!o.available || (o.dineInOnly && method !== 'dinein')} aria-pressed={on} onClick={() => toggle(g.id, g.minSelect, g.maxSelect, o.id)} className={optionClass(on)}>
                      {on && <Check size={16} strokeWidth={3} />}{o.name}{g.flatPrice === null && o.priceDelta > 0 && <span className="text-mute">+{rs(o.priceDelta)}</span>}{o.dineInOnly && <span className="text-xs text-mute">dine-in</span>}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ))}
        </div>
      </div>
      <button type="button" className="pos-charge mt-5 flex h-14 w-full items-center justify-between rounded-2xl px-6 font-bold disabled:opacity-50" disabled={!!missing} onClick={() => onAdd(ids, names.join(' · '))}><span>{missing ? `Choose ${missing.name.toLowerCase()}` : 'Add to order'}</span><span className="tabular-nums">{rs(price)}</span></button>
    </Modal>
  );
}

export function DealPicker({ deal, byId, onClose, onAdd }: { deal: Deal; byId: Index; onClose: () => void; onAdd: (picks: string[], large: boolean[], detail: string) => void }) {
  const [picks, setPicks] = useState<(string | null)[]>(() => deal.slots.map((s) => (s.products.length === 1 ? s.products[0]!.id : null)));
  const [large, setLarge] = useState<boolean[]>(() => deal.slots.map(() => false));
  const chosen = deal.slots.map((s, i) => s.products.find((p) => p.id === picks[i]));
  // A pick without a Large size can't be upgraded, even if the switch was on for the one before it.
  const big = chosen.map((p, i) => Boolean(large[i] && p && p.largeExtra !== null));
  const next = picks.findIndex((x) => !x);
  const price = deal.price + chosen.reduce((n, p, i) => n + (p ? p.extra + (big[i] ? (p.largeExtra ?? 0) : 0) : 0), 0);
  return (
    <Modal open onClose={onClose} title={deal.name} width="max-w-3xl">
      {deal.description && <p className="-mt-2 mb-5 text-sm text-mute">{deal.description}</p>}
      {deal.slots.map((s, i) => (
        <fieldset key={s.id} className="mb-6">
          <legend className="mb-3 flex w-full items-center justify-between text-sm font-semibold">{s.label}{chosen[i] && chosen[i].largeExtra !== null && <button type="button" aria-pressed={big[i]} onClick={() => setLarge((c) => c.map((x, j) => (j === i ? !x : x)))} className={`rounded-full border-2 px-3 py-1 text-xs ${big[i] ? 'border-acc bg-acc text-onacc' : 'border-line'}`}>Large +{rs(chosen[i].largeExtra)}</button>}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {s.products.map((p) => {
              const hit = byId.get(p.id);
              const on = picks[i] === p.id;
              return (
                <button key={p.id} type="button" aria-pressed={on} onClick={() => setPicks((c) => c.map((x, j) => (j === i ? p.id : x)))} className={`flex items-center gap-3 rounded-2xl border-2 p-2 text-left text-sm font-medium transition ${on ? 'border-acc bg-acc/10' : 'border-line hover:border-warn'}`}>
                  <Photo slug={hit?.p.slug ?? ''} imageKey={hit?.p.imageKey ?? null} imageUrl={hit?.p.imageUrl ?? null} category={hit?.c.key ?? ''} name="" className="size-12 rounded-xl" />
                  <span className="min-w-0 leading-tight">{p.name}{p.extra > 0 && <span className="mt-0.5 block text-xs text-caramel">+{rs(p.extra)}</span>}</span>
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
      <button type="button" className="pos-charge flex h-14 w-full items-center justify-between rounded-2xl px-6 font-bold disabled:opacity-50" disabled={next >= 0} onClick={() => onAdd(picks as string[], big, chosen.map((p, i) => `${p!.name}${big[i] ? ' (Large)' : ''}`).join(' · '))}><span>{next >= 0 ? `Choose ${deal.slots[next]!.label.toLowerCase()}` : 'Add deal'}</span><span className="tabular-nums">{rs(price)}</span></button>
    </Modal>
  );
}
