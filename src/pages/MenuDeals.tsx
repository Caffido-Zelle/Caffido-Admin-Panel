import { useMutation } from '@tanstack/react-query';
import { Clock, Plus, Save, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Panel } from '@/components/kit';
import { ProductThumb } from '@/components/ProductThumb';
import { Badge, Button, ErrorNote, Field, Toggle } from '@/components/ui';
import { type AdminMenu, api, API_URL, ok, removeDealImage, uploadDealImage } from '@/lib/api';
import { rs, toPaisa, toRupeeText } from '@/lib/format';
import { type ChannelDraft, channelProblem, ChannelPrices, fromChannelDraft, toChannelDraft } from '@/components/ChannelPrices';
import { PhotoField } from '@/components/PhotoField';
import { TimeInput } from '@/components/pickers';

type Deal = AdminMenu['deals'][number];
type Product = AdminMenu['products'][number];
interface SlotDraft {
  label: string;
  productIds: string[];
  /** Rupee text; empty means every pick is included. */
  includedUpTo: string;
  allowLarge: boolean;
}
interface Draft {
  id: string | null;
  name: string;
  description: string;
  price: string;
  active: boolean;
  timed: boolean;
  start: string;
  end: string;
  slots: SlotDraft[];
  sold: ChannelDraft;
  /** Rupee text; empty means the app price. */
  appDineIn: string;
  methods: Method[];
  days: number[];
}
type Method = 'pickup' | 'delivery' | 'dinein';
const METHODS: { key: Method; label: string }[] = [{ key: 'pickup', label: 'Pickup' }, { key: 'delivery', label: 'Delivery' }, { key: 'dinein', label: 'Dine-in' }];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const toDraft = (d: Deal): Draft => ({
  id: d.id,
  name: d.name,
  description: d.description,
  price: toRupeeText(d.price),
  active: d.active,
  timed: !!d.window,
  start: d.window?.start ?? '16:00',
  end: d.window?.end ?? '20:00',
  slots: d.slots.map((s) => ({
    label: s.label,
    productIds: s.products.map((p) => p.id),
    includedUpTo: s.includedUpTo === null ? '' : toRupeeText(s.includedUpTo),
    allowLarge: s.allowLarge,
  })),
  sold: toChannelDraft(d),
  appDineIn: d.priceAppDineIn === null ? '' : toRupeeText(d.priceAppDineIn),
  methods: d.methods,
  days: d.days,
});
const blank = (): Draft => ({
  id: null,
  name: '',
  description: '',
  price: '',
  active: true,
  timed: false,
  start: '16:00',
  end: '20:00',
  slots: [{ label: 'Coffee', productIds: [], includedUpTo: '', allowLarge: false }],
  sold: toChannelDraft(null),
  appDineIn: '',
  methods: ['pickup', 'delivery', 'dinein'],
  days: [],
});

/** "Large" upgrade price of a product, from its size choices, or null if it has no Large. */
const largeOf = (menu: AdminMenu, p: Product) => {
  for (const gid of p.optionGroupIds) {
    const o = menu.optionGroups.find((g) => g.id === gid)?.options.find((x) => x.name === 'Large' && x.active);
    if (o) return o.priceDelta;
  }
  return null;
};

function Picks({ label, items, disabled }: { label: string; items: { on: boolean; label: string; flip: () => void }[]; disabled: boolean }) {
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2">{items.map((x) => <button key={x.label} type="button" aria-pressed={x.on} onClick={x.flip} className={`h-9 rounded-full border px-3.5 text-xs font-semibold transition ${x.on ? 'border-acc bg-acc text-onacc' : 'border-line text-mute hover:border-warn hover:text-ink'}`}>{x.label}</button>)}</div>
    </fieldset>
  );
}

/** The deal editor, laid out as in the approved design: deals on the left, the chosen deal's slots on the right. */
export function MenuDeals({ menu, manage, onChanged }: { menu: AdminMenu; manage: boolean; onChanged: () => void }) {
  const [draft, setDraft] = useState<Draft | null>(() => (menu.deals[0] ? toDraft(menu.deals[0]) : null));
  const [openSlot, setOpenSlot] = useState(-1);
  const [cat, setCat] = useState(menu.categories[0]?.id ?? '');
  const [saved, setSaved] = useState(false);
  const byId = useMemo(() => new Map(menu.products.map((p) => [p.id, p])), [menu.products]);
  const catKey = useMemo(() => new Map(menu.categories.map((c) => [c.id, c.key])), [menu.categories]);

  const select = (d: Deal | null) => {
    setDraft(d ? toDraft(d) : blank());
    setOpenSlot(d ? -1 : 0);
    setSaved(false);
    save.reset();
  };
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    setSaved(false);
    setDraft((d) => (d ? { ...d, [k]: v } : d));
  };
  const setSlot = (i: number, patch: Partial<SlotDraft>) => set('slots', draft!.slots.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  const faceOf = (d: Draft) => {
    const p = byId.get(d.slots[0]?.productIds[0] ?? '');
    return p ? <ProductThumb slug={p.slug} imageKey={p.imageKey} imageUrl={p.imageUrl} categoryKey={catKey.get(p.categoryId) ?? ''} name="" className="size-20" /> : <span className="block size-20 bg-sunk" />;
  };
  const price = draft ? toPaisa(draft.price) : null;
  const extra = (s: SlotDraft, p: Product) => {
    const inc = s.includedUpTo.trim() ? toPaisa(s.includedUpTo) : null;
    return inc !== null && p.basePrice > inc ? p.basePrice - inc : 0;
  };
  const separately = draft ? draft.slots.reduce((n, s) => n + (s.productIds.length ? Math.min(...s.productIds.map((id) => byId.get(id)?.basePrice ?? 0)) : 0), 0) : 0;
  // The lowest price anyone pays, on the channels it's sold in.
  const best = draft && price !== null ? Math.min(...draft.sold.channels.map((c) => (draft.sold[c].trim() ? (toPaisa(draft.sold[c]) ?? price) : price)), ...(draft.sold.channels.length ? [] : [price])) : null;
  const problem = !draft
    ? null
    : !draft.name.trim()
      ? 'Give the deal a name.'
      : price === null || price < 100
        ? 'Enter the deal price in rupees.'
        : draft.slots.some((s) => !s.label.trim() || s.productIds.length === 0)
          ? 'Every slot needs a name and at least one item.'
          : draft.slots.some((s) => s.includedUpTo.trim() && toPaisa(s.includedUpTo) === null)
            ? '"Included up to" must be a rupee amount.'
            : channelProblem(draft.sold) ?? (draft.appDineIn.trim() && toPaisa(draft.appDineIn) === null ? 'The app dine-in price must be a rupee amount.' : draft.methods.length === 0 ? 'Choose pickup, delivery or dine-in.' : null);

  const save = useMutation({
    mutationFn: async (d: Draft) => {
      const slots = d.slots.map((s) => ({ label: s.label.trim(), productIds: s.productIds, includedUpTo: s.includedUpTo.trim() ? toPaisa(s.includedUpTo) : null, allowLarge: s.allowLarge }));
      const window = d.timed ? { start: d.start, end: d.end } : null;
      const own = { ...fromChannelDraft(d.sold), priceAppDineIn: d.appDineIn.trim() ? toPaisa(d.appDineIn) : null, methods: METHODS.map((m) => m.key).filter((k) => d.methods.includes(k)), days: [...d.days].sort() };
      if (!d.id) {
        const r = ok(await api.POST('/admin/deals', { body: { name: d.name.trim(), description: d.description.trim(), price: price!, window, slots, ...own } }));
        if (!d.active) ok(await api.PATCH('/admin/deals/{id}', { params: { path: { id: r.id } }, body: { active: false } }));
        return r.id;
      }
      ok(await api.PATCH('/admin/deals/{id}', { params: { path: { id: d.id } }, body: { name: d.name.trim(), description: d.description.trim(), price: price!, window, active: d.active, ...own } }));
      ok(await api.PUT('/admin/deals/{id}/slots', { params: { path: { id: d.id } }, body: { slots } }));
      return d.id;
    },
    onSuccess: (id) => {
      setDraft((d) => (d ? { ...d, id } : d));
      setSaved(true);
      onChanged();
    },
  });

  return (
    <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
      <Panel title="Deals" right={manage ? <Button tone="quiet" className="h-8 px-3" onClick={() => select(null)}><Plus size={14} /> New deal</Button> : undefined}>
        <div className="space-y-2">
          {menu.deals.map((d) => {
            const first = byId.get(d.slots[0]?.products[0]?.id ?? '');
            return (
              <button key={d.id} type="button" onClick={() => select(d)} className={`flex w-full items-center gap-3 rounded-[14px] border p-2.5 text-left ${draft?.id === d.id ? 'border-warn bg-warn/10' : 'border-line'}`}>
                {d.imageUrl ? <img src={`${API_URL}${d.imageUrl}`} alt="" className="size-12 shrink-0 rounded-lg object-cover" /> : first ? <ProductThumb slug={first.slug} imageKey={first.imageKey} imageUrl={first.imageUrl} categoryKey={catKey.get(first.categoryId) ?? ''} name={d.name} className="size-12" /> : <span className="size-12 rounded-lg bg-sunk" />}
                <span className="min-w-0 flex-1">
                  <b className="block text-sm leading-tight">{d.name}</b>
                  <span className="text-xs text-mute">{rs(d.price)}{d.priceApp !== null && d.channels.includes('app') ? ` · app ${rs(d.priceApp)}` : ''}{d.channels.length < 3 ? ` · ${d.channels.map((c) => (c === 'web' ? 'website' : c)).join(', ')} only` : ''}{d.window ? ` · ${d.window.start}–${d.window.end}` : ''}</span>
                </span>
                {!d.active && <Badge>Off</Badge>}
              </button>
            );
          })}
          {draft && !draft.id && <div className="rounded-[14px] border border-warn bg-warn/10 p-3 text-sm font-semibold">New deal</div>}
        </div>
      </Panel>

      {draft ? (
        <Panel
          title={draft.id ? draft.name || 'Deal' : 'New deal'}
          right={
            manage ? (
              <div className="flex items-center gap-3">
                {saved && <span className="text-xs font-semibold text-ok">Saved and live</span>}
                <Button className="h-9" disabled={!!problem} busy={save.isPending} onClick={() => save.mutate(draft)}><Save size={14} /> Save</Button>
              </div>
            ) : undefined
          }
        >
          {manage && (
            <div className="mb-4">
              <p className="mb-1 text-sm font-medium">Photo</p>
              {draft.id ? (
                <PhotoField key={draft.id} url={menu.deals.find((d) => d.id === draft.id)?.imageUrl ?? null} upload={(f) => uploadDealImage(draft.id!, f)} remove={() => removeDealImage(draft.id!)} onChanged={onChanged} fallback={faceOf(draft)} hint="JPEG, PNG or WebP, up to 5 MB. Without one, the deal shows a picture of its first item." />
              ) : (
                <p className="rounded-[18px] border-2 border-dashed border-line p-4 text-sm text-mute">Save the deal first, then add its photo here.</p>
              )}
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
            <Field label="Name"><input className="input" value={draft.name} disabled={!manage} onChange={(e) => set('name', e.target.value)} maxLength={80} /></Field>
            <Field label="Regular price (Rs.)"><input className="input" inputMode="decimal" value={draft.price} disabled={!manage} onChange={(e) => set('price', e.target.value)} maxLength={9} /></Field>
          </div>
          <Field label="Description"><textarea className="input mt-0 min-h-16" value={draft.description} disabled={!manage} onChange={(e) => set('description', e.target.value)} maxLength={300} /></Field>
          <div className="mt-3 flex flex-wrap items-center gap-5 text-sm">
            <label className="flex items-center gap-2"><Toggle label="Deal on" checked={draft.active} disabled={!manage} onChange={(v) => set('active', v)} /> On sale</label>
            <label className="flex items-center gap-2"><Toggle label="Only at certain times" checked={draft.timed} disabled={!manage} onChange={(v) => set('timed', v)} /><Clock size={14} /> Only at certain times</label>
            {draft.timed && (
              <span className="flex items-center gap-2">
                <TimeInput className="input h-9 w-auto" value={draft.start} disabled={!manage} onChange={(e) => set('start', e.target.value)} aria-label="From" />
                to
                <TimeInput className="input h-9 w-auto" value={draft.end} disabled={!manage} onChange={(e) => set('end', e.target.value)} aria-label="Until" />
              </span>
            )}
          </div>

          <div className="mt-4 grid gap-4 xl:grid-cols-2">
            <div>
              <ChannelPrices value={draft.sold} onChange={(v) => set('sold', v)} regular={draft.price} disabled={!manage} />
              {draft.sold.channels.includes('app') && draft.methods.includes('dinein') && (
                <label className="mt-3 flex items-center gap-3 text-sm"><span className="flex-1">App price for dine-in <span className="block text-xs text-mute">Empty: the same as pickup and delivery.</span></span><span className="text-xs text-mute">Rs.</span><input className="input h-9 !w-24 text-right" inputMode="decimal" maxLength={9} disabled={!manage} value={draft.appDineIn} onChange={(e) => set('appDineIn', e.target.value)} /></label>
              )}
            </div>
            <div className="space-y-4">
              <Picks label="Works with" items={METHODS.map((m) => ({ on: draft.methods.includes(m.key), label: m.label, flip: () => set('methods', draft.methods.includes(m.key) ? draft.methods.filter((k) => k !== m.key) : [...draft.methods, m.key]) }))} disabled={!manage} />
              <Picks label={draft.days.length ? 'Only on these days' : 'Every day. Tap to choose days'} items={DAYS.map((label, i) => ({ on: draft.days.includes(i + 1), label, flip: () => set('days', draft.days.includes(i + 1) ? draft.days.filter((x) => x !== i + 1) : [...draft.days, i + 1]) }))} disabled={!manage} />
            </div>
          </div>

          <div className="my-5 grid gap-3 text-center sm:grid-cols-3">
            {[
              ['Lowest price', best !== null ? rs(best) : '—'],
              ['Cheapest separately', rs(separately)],
              ['Customer saves', best !== null ? rs(Math.max(0, separately - best)) : '—'],
            ].map(([l, v]) => (
              <div key={l} className="rounded-[14px] border border-line p-3">
                <div className="text-xs text-mute">{l}</div>
                <div className="serif text-xl">{v}</div>
              </div>
            ))}
          </div>

          <div className="space-y-3">
            {draft.slots.map((s, i) => (
              <div key={i} className={`rounded-[14px] border p-4 ${openSlot === i ? 'border-warn' : 'border-line'}`}>
                <div className="flex flex-wrap items-center gap-3">
                  <span className="grid size-7 place-items-center rounded-full bg-acc text-xs font-bold text-onacc">{i + 1}</span>
                  <input aria-label="Slot name" value={s.label} disabled={!manage} onChange={(e) => setSlot(i, { label: e.target.value })} className="input h-9 w-40 font-semibold" maxLength={40} />
                  <label className="flex items-center gap-2 text-xs text-mute">
                    Included up to
                    <input aria-label="Included up to (Rs.)" placeholder="Any" value={s.includedUpTo} disabled={!manage} onChange={(e) => setSlot(i, { includedUpTo: e.target.value })} className="input h-9 w-24" inputMode="decimal" maxLength={8} />
                  </label>
                  <label className="flex items-center gap-2 text-xs text-mute">Large upgrade<Toggle label="Allow Large" checked={s.allowLarge} disabled={!manage} onChange={(v) => setSlot(i, { allowLarge: v })} /></label>
                  <Badge>{s.productIds.length} items</Badge>
                  {manage && (
                    <div className="ml-auto flex gap-2">
                      <Button tone="ghost" className="h-9" onClick={() => setOpenSlot(openSlot === i ? -1 : i)}>{openSlot === i ? 'Done' : 'Edit items'}</Button>
                      {draft.slots.length > 1 && (
                        <button type="button" aria-label="Remove slot" onClick={() => set('slots', draft.slots.filter((_, j) => j !== i))} className="grid size-9 place-items-center rounded-full border border-line hover:border-bad hover:text-bad"><Trash2 size={14} /></button>
                      )}
                    </div>
                  )}
                </div>
                {openSlot !== i ? (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {s.productIds.map((id) => {
                      const p = byId.get(id);
                      if (!p) return null;
                      const plus = extra(s, p);
                      const lg = s.allowLarge ? largeOf(menu, p) : null;
                      return (
                        <span key={id} className="rounded-full border border-line bg-bg px-2.5 py-1 text-[11px]">
                          {p.name}
                          {plus > 0 && <b className="text-caramel"> +{rs(plus)}</b>}
                          {lg !== null && <span className="text-mute"> · Large +{rs(lg)}</span>}
                        </span>
                      );
                    })}
                    {s.productIds.length === 0 && <span className="text-xs text-bad">Choose at least one item.</span>}
                  </div>
                ) : (
                  <>
                    <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1">
                      {menu.categories.filter((c) => c.active).map((c) => (
                        <button key={c.id} type="button" onClick={() => setCat(c.id)} className={`h-8 shrink-0 rounded-full border px-3 text-xs font-medium ${cat === c.id ? 'border-acc bg-acc text-onacc' : 'border-line bg-panel'}`}>{c.name}</button>
                      ))}
                    </div>
                    <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-2">
                      {menu.products.filter((p) => p.categoryId === cat && p.active).map((p) => {
                        const on = s.productIds.includes(p.id);
                        const plus = extra(s, p);
                        return (
                          <button key={p.id} type="button" aria-pressed={on} onClick={() => setSlot(i, { productIds: on ? s.productIds.filter((x) => x !== p.id) : [...s.productIds, p.id] })} className={`flex items-center gap-2 rounded-xl border p-2 text-left ${on ? 'border-acc bg-acc/10' : 'border-line'}`}>
                            <ProductThumb slug={p.slug} imageKey={p.imageKey} imageUrl={p.imageUrl} categoryKey={catKey.get(p.categoryId) ?? ''} name={p.name} className="size-10" />
                            <span className="min-w-0">
                              <span className="line-clamp-2 block text-xs font-semibold leading-tight">{p.name}</span>
                              <span className="text-[10px] text-mute">{on ? (plus ? `+${rs(plus)}` : 'included') : rs(p.basePrice)}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
          {manage && draft.slots.length < 6 && (
            <Button tone="ghost" className="mt-3" onClick={() => { set('slots', [...draft.slots, { label: `Item ${draft.slots.length + 1}`, productIds: [], includedUpTo: '', allowLarge: false }]); setOpenSlot(draft.slots.length); }}>
              <Plus size={14} /> Add slot
            </Button>
          )}
          {problem && manage && <p className="mt-3 text-xs text-mute">{problem}</p>}
          <div className="mt-3"><ErrorNote error={save.error} /></div>
        </Panel>
      ) : (
        <Panel><p className="text-sm text-mute">No deals yet.</p></Panel>
      )}
    </div>
  );
}
