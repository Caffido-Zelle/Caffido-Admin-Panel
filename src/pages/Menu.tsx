import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Plus, Search, Trash2 } from 'lucide-react';
import { MenuDeals } from './MenuDeals';
import { ProductThumb } from '@/components/ProductThumb';
import { useMemo, useState } from 'react';
import { Badge, Button, ErrorNote, Field, Modal, PageHead, Seg, Toggle } from '@/components/ui';
import { type AdminMenu, api, ok, removeProductImage, uploadProductImage } from '@/lib/api';
import { rs, toPaisa, toRupeeText } from '@/lib/format';
import { useSession } from '@/lib/session';
import { removeCategoryImage, uploadCategoryImage } from '@/lib/api';
import { channelProblem, ChannelPrices, placesNote, fromChannelDraft, toChannelDraft } from '@/components/ChannelPrices';
import { PhotoField } from '@/components/PhotoField';
import { Select } from '@/components/pickers';

type Product = AdminMenu['products'][number];
type Group = AdminMenu['optionGroups'][number];
type Category = AdminMenu['categories'][number];
const STATIONS = ['Barista', 'Kitchen', 'Dessert'] as const;
type Station = (typeof STATIONS)[number];

export function MenuPage() {
  const { branchId, can } = useSession();
  const qc = useQueryClient();
  const [tab, setTab] = useState<'items' | 'choices' | 'deals' | 'categories'>('items');
  const q = useQuery({
    queryKey: ['admin-menu', branchId],
    enabled: !!branchId,
    queryFn: async () => ok(await api.GET('/admin/menu', { params: { query: { branchId } } })),
  });
  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['admin-menu'] });
    void qc.invalidateQueries({ queryKey: ['public-menu'] });
  };
  const manage = can('menu.manage');
  const [adding, setAdding] = useState(false);
  return (
    <>
      <PageHead title="Menu" sub="Products, pricing, availability and deals. Changes go live on the website, app and counter straight away.">
        <Seg
          options={[
            { value: 'items', label: 'Products' },
            { value: 'deals', label: 'Deals & bundles' },
            { value: 'choices', label: 'Add-ons' },
            { value: 'categories', label: 'Categories' },
          ] as const}
          value={tab}
          onChange={setTab}
        />
        {manage && tab === 'items' && <Button className="h-11" onClick={() => setAdding(true)}><Plus size={16} /> Add product</Button>}
      </PageHead>
      <ErrorNote error={q.error} />
      {q.data && tab === 'items' && <Items menu={q.data} manage={manage} canSoldOut={can('menu.availability.update')} branchId={branchId} onChanged={refresh} adding={adding} onAddingDone={() => setAdding(false)} />}
      {q.data && tab === 'choices' && <Choices menu={q.data} manage={manage} onChanged={refresh} />}
      {q.data && tab === 'deals' && <MenuDeals menu={q.data} manage={manage} onChanged={refresh} />}
      {q.data && tab === 'categories' && <Categories menu={q.data} manage={manage} onChanged={refresh} />}
    </>
  );
}

function Items({ menu, manage, canSoldOut, branchId, onChanged, adding, onAddingDone }: { menu: AdminMenu; manage: boolean; canSoldOut: boolean; branchId: string; onChanged: () => void; adding: boolean; onAddingDone: () => void }) {
  const [brand, setBrand] = useState<'caffido' | 'icy-kream'>('caffido');
  const [cat, setCat] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const cats = menu.categories.filter((c) => c.brand === brand);
  const catName = useMemo(() => new Map(menu.categories.map((c) => [c.id, c.name])), [menu.categories]);
  const list = menu.products
    .filter((p) => cats.some((c) => c.id === p.categoryId))
    .filter((p) => cat === 'all' || p.categoryId === cat)
    .filter((p) => !search || p.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => cats.findIndex((c) => c.id === a.categoryId) - cats.findIndex((c) => c.id === b.categoryId) || a.sort - b.sort);

  const patch = useMutation({
    mutationFn: async ({ id, body }: { id: string; body: { active?: boolean } }) => ok(await api.PATCH('/admin/products/{id}', { params: { path: { id } }, body })),
    onSuccess: () => { setErr(null); onChanged(); },
    onError: setErr,
  });
  const soldOut = useMutation({
    mutationFn: async ({ id, available }: { id: string; available: boolean }) =>
      ok(await api.PUT('/admin/branches/{branchId}/availability/{productId}', { params: { path: { branchId, productId: id } }, body: { available } })),
    onSuccess: () => { setErr(null); onChanged(); },
    onError: setErr,
  });

  const catKey = useMemo(() => new Map(menu.categories.map((c) => [c.id, c.key])), [menu.categories]);
  return (
    <>
      {manage && <AppDiscount value={menu.appDiscountPct} onChanged={onChanged} />}
      <section className="card p-5">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <label className="relative">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute" />
            <input className="input w-64 pl-9" placeholder="Search products" value={search} onChange={(e) => setSearch(e.target.value)} maxLength={60} aria-label="Search products" />
          </label>
          <Select className="input w-auto" value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category">
            <option value="all">All categories</option>
            {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <div className="ml-auto inline-flex rounded-full bg-line/50 p-1">
            {(['caffido', 'icy-kream'] as const).map((b) => (
              <button key={b} type="button" onClick={() => { setBrand(b); setCat('all'); }} className={`h-8 rounded-full px-3.5 text-xs font-semibold ${brand === b ? 'bg-panel text-ink shadow-soft' : 'text-mute'}`}>{b === 'caffido' ? 'Caffido' : 'Icy-Kream'}</button>
            ))}
          </div>
        </div>
        <ErrorNote error={err} />
        <div className="-mx-1 overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wider text-mute">
                {['Product', 'Category', 'Price', 'Station', 'On menu', 'In stock here', ''].map((h) => <th key={h} className="border-b border-line px-3 py-2.5 font-semibold">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.id} className={p.active ? '' : 'opacity-55'}>
                  <td className="border-b border-line/70 px-3 py-3">
                    <div className="flex items-center gap-3">
                      <ProductThumb slug={p.slug} imageKey={p.imageKey} imageUrl={p.imageUrl} categoryKey={catKey.get(p.categoryId) ?? ''} name={p.name} />
                      <div>
                        <b className="font-medium">{p.name}</b>
                        {p.optionGroupIds.length > 0 && <p className="text-xs text-mute">{p.optionGroupIds.map((g) => menu.optionGroups.find((x) => x.id === g)?.name).join(' · ')}</p>}
                      </div>
                    </div>
                  </td>
                  <td className="border-b border-line/70 px-3 py-3 text-mute">{catName.get(p.categoryId)}</td>
                  <td className="border-b border-line/70 px-3 py-3 font-semibold">{rs(p.basePrice)}<ChannelNote p={p} pct={menu.appDiscountPct} /></td>
                  <td className="border-b border-line/70 px-3 py-3">{p.station}</td>
                  <td className="border-b border-line/70 px-3 py-3"><Toggle label={`${p.name} on menu`} checked={p.active} disabled={!manage} onChange={(v) => patch.mutate({ id: p.id, body: { active: v } })} /></td>
                  <td className="border-b border-line/70 px-3 py-3">
                    <div className="flex items-center gap-2">
                      <Toggle label={`${p.name} in stock`} checked={!p.soldOut} disabled={!canSoldOut} onChange={(v) => soldOut.mutate({ id: p.id, available: v })} />
                      {p.soldOut && <Badge tone="bad">Sold out</Badge>}
                    </div>
                  </td>
                  <td className="border-b border-line/70 px-3 py-3 text-right">{manage && <button type="button" className="text-xs font-semibold text-caramel hover:underline" onClick={() => setEditing(p)}>Edit</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {(editing || adding) && (
        <ProductEditor
          menu={menu}
          product={editing && editing !== 'new' ? editing : null}
          defaultCategory={cat !== 'all' ? cat : (cats[0]?.id ?? '')}
          onClose={() => { setEditing(null); onAddingDone(); }}
          onSaved={() => { setEditing(null); onAddingDone(); onChanged(); }}
          onPhotoChanged={onChanged}
        />
      )}
    </>
  );
}

/** Percent off regular items in the app. */
function AppDiscount({ value, onChanged }: { value: number; onChanged: () => void }) {
  const [text, setText] = useState(String(value));
  const n = Number(text);
  const good = text.trim() !== '' && Number.isInteger(n) && n >= 0 && n <= 50;
  const save = useMutation({ mutationFn: async () => ok(await api.PUT('/admin/menu/app-discount', { body: { percent: n } })), onSuccess: onChanged });
  return (
    <section className="card mb-4 flex flex-wrap items-center gap-x-6 gap-y-3 p-5">
      <div className="min-w-0 flex-1 basis-72"><h2 className="text-sm font-semibold">App discount</h2><p className="text-xs text-mute">Off every regular item in the app, with the regular price crossed out. Deals and items with their own app price keep that price. App versions before 1.3.0 show and charge the regular price.</p></div>
      <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <input aria-label="App discount in percent" className="input !w-20 text-right" inputMode="numeric" maxLength={2} value={text} onChange={(e) => setText(e.target.value)} /><span className="text-sm">%</span>
        <Button type="submit" busy={save.isPending} disabled={!good || n === value}>Save</Button>
      </form>
      {(!good || save.error) && <p role="alert" className="w-full text-xs text-bad">{save.error ? save.error.message : 'A whole number from 0 to 50.'}</p>}
    </section>
  );
}

/** What differs from the regular price, under it. */
function ChannelNote({ p, pct }: { p: Product; pct: number }) {
  const on = (c: string) => p.places.some((x) => x.startsWith(`${c}:`));
  const app = p.priceApp ?? (pct ? Math.round((p.basePrice * (100 - pct)) / 10_000) * 100 : null);
  const bits = [
    on('counter') && p.priceCounter !== null ? `counter ${rs(p.priceCounter)}` : null,
    on('web') && p.priceWeb !== null ? `web ${rs(p.priceWeb)}` : null,
    on('app') && app !== null ? `app ${rs(app)}` : null,
    on('foodpanda') && p.priceFoodpanda !== null ? `Foodpanda ${rs(p.priceFoodpanda)}` : null,
  ].filter(Boolean);
  const where = placesNote(p.places);
  return bits.length || where ? <span className="block text-xs font-normal text-mute">{bits.join(' · ')}{where && <span className="block text-caramel">{where}</span>}</span> : null;
}

function ProductEditor({ menu, product, defaultCategory, onClose, onSaved, onPhotoChanged }: { menu: AdminMenu; product: Product | null; defaultCategory: string; onClose: () => void; onSaved: () => void; onPhotoChanged: () => void }) {
  const [name, setName] = useState(product?.name ?? '');
  const [description, setDescription] = useState(product?.description ?? '');
  const [price, setPrice] = useState(product ? toRupeeText(product.basePrice) : '');
  const [categoryId, setCategoryId] = useState(product?.categoryId ?? defaultCategory);
  const [groups, setGroups] = useState<string[]>(product?.optionGroupIds ?? []);
  const [station, setStation] = useState<Station>(product?.station ?? 'Barista');
  const paisa = toPaisa(price);
  const [sold, setSold] = useState(() => toChannelDraft(product));
  const save = useMutation({
    mutationFn: async () => {
      if (paisa === null) throw new Error('Enter a price in rupees, like 590.');
      if (product) {
        const body: Record<string, unknown> = {};
        if (name.trim() !== product.name) body.name = name.trim();
        if (description.trim() !== product.description) body.description = description.trim();
        if (paisa !== product.basePrice) body.basePrice = paisa;
        if (categoryId !== product.categoryId) body.categoryId = categoryId;
        if (station !== product.station) body.station = station;
        const own = fromChannelDraft(sold);
        if (JSON.stringify(own) !== JSON.stringify(fromChannelDraft(toChannelDraft(product)))) Object.assign(body, own);
        if (Object.keys(body).length > 0) ok(await api.PATCH('/admin/products/{id}', { params: { path: { id: product.id } }, body }));
        if (groups.join() !== product.optionGroupIds.join()) {
          ok(await api.PUT('/admin/products/{id}/option-groups', { params: { path: { id: product.id } }, body: { groupIds: groups } }));
        }
        return null;
      }
      const made = ok(await api.POST('/admin/products', { body: { name: name.trim(), description: description.trim(), basePrice: paisa, categoryId, station, optionGroupIds: groups } }));
      const own = fromChannelDraft(sold);
      if (JSON.stringify(own) !== JSON.stringify(fromChannelDraft(toChannelDraft(null)))) ok(await api.PATCH('/admin/products/{id}', { params: { path: { id: made.id } }, body: own }));
      return made;
    },
    onSuccess: onSaved,
  });
  return (
    <Modal open onClose={onClose} title={product ? `Edit ${product.name}` : 'New item'} width="max-w-2xl">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required /></Field>
        <Field label="Description" hint="Shown on the website and app. Optional."><textarea className="input min-h-20" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Regular price (Rs.)" hint="For sized drinks, the Regular size." error={price && paisa === null ? 'Enter rupees, like 590' : null}>
            <input className="input" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} maxLength={10} required />
          </Field>
          <Field label="Category">
            <Select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              {menu.categories.map((c) => <option key={c.id} value={c.id}>{c.brand === 'icy-kream' ? 'Icy-Kream · ' : ''}{c.name}</option>)}
            </Select>
          </Field>
        </div>
        <ChannelPrices value={sold} onChange={setSold} regular={price} appHint={menu.appDiscountPct && paisa !== null ? `${menu.appDiscountPct}% off: ${rs(Math.round((paisa * (100 - menu.appDiscountPct)) / 10_000) * 100)}` : undefined} />
        {channelProblem(sold) && <p role="alert" className="text-xs text-bad">{channelProblem(sold)}</p>}
        {product && <PhotoField key={product.id} url={product.imageUrl} upload={(f) => uploadProductImage(product.id, f)} remove={() => removeProductImage(product.id)} onChanged={onPhotoChanged} fallback={<ProductThumb slug={product.slug} imageKey={product.imageKey?.startsWith('media:') ? null : product.imageKey} imageUrl={null} categoryKey={menu.categories.find((c) => c.id === product.categoryId)?.key ?? ''} name={product.name} className="size-20" />} />}
        {!product && <p className="text-xs text-mute">You can add a photo after saving the new product.</p>}
        <Field label="Made at" hint="Which station prepares it. Used to split orders between the barista, kitchen and dessert bar.">
          <Select className="input" value={station} onChange={(e) => setStation(e.target.value as Station)}>
            {STATIONS.map((x) => <option key={x}>{x}</option>)}
          </Select>
        </Field>
        <GroupPicker menu={menu} value={groups} onChange={setGroups} />
        <ErrorNote error={save.error} />
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending} disabled={!name.trim() || paisa === null || channelProblem(sold) !== null}>Save</Button></div>
      </form>
    </Modal>
  );
}

function Choices({ menu, manage, onChanged }: { menu: AdminMenu; manage: boolean; onChanged: () => void }) {
  const [err, setErr] = useState<unknown>(null);
  const option = useMutation({
    mutationFn: async ({ id, body }: { id: string; body: { priceDelta?: number; active?: boolean } }) => ok(await api.PATCH('/admin/options/{id}', { params: { path: { id } }, body })),
    onSuccess: () => { setErr(null); onChanged(); },
    onError: setErr,
  });
  const group = useMutation({
    mutationFn: async ({ id, flatPrice }: { id: string; flatPrice: number | null }) => ok(await api.PATCH('/admin/option-groups/{id}', { params: { path: { id } }, body: { flatPrice } })),
    onSuccess: () => { setErr(null); onChanged(); },
    onError: setErr,
  });
  const [adding, setAdding] = useState(false);
  return (
    <>
      {manage && <div className="mb-4 flex justify-end"><Button onClick={() => setAdding(true)}><Plus size={15} /> New group of choices</Button></div>}
      <ErrorNote error={err} />
      {adding && <GroupCreator onClose={() => setAdding(false)} onSaved={() => { setAdding(false); onChanged(); }} />}
      <div className="grid gap-4 lg:grid-cols-2">
        {menu.optionGroups.map((g) => <GroupCard onAdded={onChanged} key={g.id} g={g} usedBy={menu.products.filter((p) => p.optionGroupIds.includes(g.id)).map((p) => p.name)} manage={manage} onOption={(id, body) => option.mutate({ id, body })} onFlat={(v) => group.mutate({ id: g.id, flatPrice: v })} />)}
      </div>
    </>
  );
}

function GroupCard({ g, usedBy, manage, onOption, onFlat, onAdded }: { onAdded: () => void; g: Group; usedBy: string[]; manage: boolean; onOption: (id: string, body: { priceDelta?: number; active?: boolean }) => void; onFlat: (v: number | null) => void }) {
  return (
    <section className="card p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">{g.name}</h3>
          <p className="text-xs text-mute">{g.minSelect ? 'Required' : 'Optional'} · {g.maxSelect > 1 ? `up to ${g.maxSelect}` : 'pick one'}</p>
          <p className="mt-0.5 text-xs text-mute">Used by: {usedBy.length ? usedBy.slice(0, 4).join(', ') + (usedBy.length > 4 ? ` and ${usedBy.length - 4} more` : '') : 'no items'}</p>
        </div>
        {g.flatPrice !== null && (
          <label className="flex flex-col items-end gap-1 text-xs text-mute">One price for any
            <PriceInput value={g.flatPrice} disabled={!manage} onSave={(v) => onFlat(v)} />
          </label>
        )}
      </div>
      <ul className="mt-3 divide-y divide-line">
        {g.options.map((o) => (
          <li key={o.id} className="flex items-center gap-3 py-2 text-sm">
            <span className="flex-1">{o.name}{o.dineInOnly && <span className="ml-2"><Badge>Dine-in only</Badge></span>}</span>
            {g.flatPrice === null && <PriceInput value={o.priceDelta} prefix="+" disabled={!manage} onSave={(v) => onOption(o.id, { priceDelta: v })} />}
            <Toggle label={`${o.name} available`} checked={o.active} disabled={!manage} onChange={(v) => onOption(o.id, { active: v })} />
          </li>
        ))}
      </ul>
      {manage && <AddOption groupId={g.id} onAdded={onAdded} />}
    </section>
  );
}

/** Edits a rupee amount in place; saves when the field loses focus or Enter is pressed. */
function PriceInput({ value, onSave, disabled, prefix = '' }: { value: number; onSave: (paisa: number) => void; disabled?: boolean; prefix?: string }) {
  const [text, setText] = useState(toRupeeText(value));
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setText(toRupeeText(value));
  }
  const commit = () => {
    const p = toPaisa(text);
    if (p === null) return setText(toRupeeText(value));
    if (p !== value) onSave(p);
  };
  return (
    <span className="inline-flex items-center gap-1">
      <span className="text-xs text-mute">{prefix}Rs.</span>
      <input className="input h-8 w-20 px-2 text-right" inputMode="decimal" value={text} disabled={disabled} maxLength={9} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()} aria-label="Price in rupees" />
    </span>
  );
}


/** Choose which groups of choices an item offers, and their order. */
function GroupPicker({ menu, value, onChange }: { menu: AdminMenu; value: string[]; onChange: (v: string[]) => void }) {
  const [adding, setAdding] = useState('');
  const name = (id: string) => {
    const g = menu.optionGroups.find((x) => x.id === id);
    return g ? `${g.name} · ${g.options.map((o) => o.name).slice(0, 3).join(', ')}${g.options.length > 3 ? '…' : ''}` : 'Unknown';
  };
  const move = (i: number, d: -1 | 1) => {
    const next = [...value];
    const [x] = next.splice(i, 1);
    next.splice(i + d, 0, x!);
    onChange(next);
  };
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">Choices for this item</legend>
      <ul className="space-y-1.5">
        {value.map((id, i) => (
          <li key={id} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-sm">
            <span className="min-w-0 flex-1 truncate">{name(id)}</span>
            <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="disabled:opacity-30"><ArrowUp size={14} /></button>
            <button type="button" aria-label="Move down" disabled={i === value.length - 1} onClick={() => move(i, 1)} className="disabled:opacity-30"><ArrowDown size={14} /></button>
            <button type="button" aria-label="Remove" onClick={() => onChange(value.filter((x) => x !== id))} className="hover:text-bad"><Trash2 size={14} /></button>
          </li>
        ))}
        {value.length === 0 && <li className="text-xs text-mute">No choices: the item is sold as it is.</li>}
      </ul>
      <div className="mt-2 flex gap-2">
        <Select className="input" value={adding} onChange={(e) => setAdding(e.target.value)} aria-label="Add a group of choices">
          <option value="">Add a group of choices…</option>
          {menu.optionGroups.filter((g) => !value.includes(g.id)).map((g) => <option key={g.id} value={g.id}>{name(g.id)}</option>)}
        </Select>
        <Button tone="ghost" disabled={!adding || value.length >= 10} onClick={() => { onChange([...value, adding]); setAdding(''); }}>Add</Button>
      </div>
    </fieldset>
  );
}

function AddOption({ groupId, onAdded }: { groupId: string; onAdded: () => void }) {
  const [name, setName] = useState('');
  const [price, setPrice] = useState('0');
  const add = useMutation({
    mutationFn: async () => {
      const p = toPaisa(price);
      if (p === null) throw new Error('Enter the extra price in rupees, or 0.');
      return ok(await api.POST('/admin/option-groups/{id}/options', { params: { path: { id: groupId } }, body: { name: name.trim(), priceDelta: p } }));
    },
    onSuccess: () => { setName(''); setPrice('0'); onAdded(); },
  });
  return (
    <form className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
      <input className="input h-9 min-w-0 flex-1" placeholder="New choice, e.g. Oat milk" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} aria-label="New choice name" />
      <span className="text-xs text-mute">+Rs.</span>
      <input className="input h-9 w-20" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} maxLength={8} aria-label="Extra price" />
      <Button type="submit" tone="ghost" className="h-9" disabled={!name.trim()} busy={add.isPending}><Plus size={14} /> Add</Button>
      {add.error && <p className="w-full text-xs text-bad">{add.error.message}</p>}
    </form>
  );
}

function GroupCreator({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState('');
  const [required, setRequired] = useState(false);
  const [max, setMax] = useState('1');
  const [flat, setFlat] = useState('');
  const [rows, setRows] = useState([{ name: '', price: '0' }, { name: '', price: '0' }]);
  const save = useMutation({
    mutationFn: async () => {
      const options = rows.filter((r) => r.name.trim()).map((r) => ({ name: r.name.trim(), priceDelta: toPaisa(r.price) }));
      if (options.length === 0) throw new Error('Add at least one choice.');
      if (options.some((o) => o.priceDelta === null)) throw new Error('Prices must be rupee amounts.');
      const maxSelect = Number(max);
      if (!Number.isInteger(maxSelect) || maxSelect < 1 || maxSelect > options.length) throw new Error(`"Up to" must be between 1 and ${options.length}.`);
      const flatPrice = flat.trim() ? toPaisa(flat) : null;
      if (flat.trim() && flatPrice === null) throw new Error('The one price for any must be a rupee amount.');
      return ok(await api.POST('/admin/option-groups', { body: { name: name.trim(), minSelect: required ? 1 : 0, maxSelect, flatPrice, options: options as { name: string; priceDelta: number }[] } }));
    },
    onSuccess: onSaved,
  });
  return (
    <Modal open onClose={onClose} title="New group of choices">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Name" hint="Shown to customers, e.g. Milk, Extra shot, Sauce."><input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required /></Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Customer can pick up to"><input className="input" inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value)} maxLength={2} /></Field>
          <Field label="One price for any (Rs.)" hint="Optional. Like toppings: any 3 for one price."><input className="input" inputMode="decimal" value={flat} onChange={(e) => setFlat(e.target.value)} maxLength={8} /></Field>
        </div>
        <label className="flex items-center gap-3 text-sm"><Toggle label="Required" checked={required} onChange={setRequired} /> Customer must choose one</label>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Choices</legend>
          <div className="space-y-2">
            {rows.map((r, i) => (
              <div key={i} className="flex items-center gap-2">
                <input className="input h-9 flex-1" placeholder={`Choice ${i + 1}`} value={r.name} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} maxLength={60} aria-label={`Choice ${i + 1} name`} />
                <span className="text-xs text-mute">+Rs.</span>
                <input className="input h-9 w-20" inputMode="decimal" value={r.price} disabled={!!flat.trim()} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, price: e.target.value } : x)))} maxLength={8} aria-label={`Choice ${i + 1} price`} />
                {rows.length > 1 && <button type="button" aria-label="Remove choice" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 size={14} /></button>}
              </div>
            ))}
          </div>
          {rows.length < 30 && <Button tone="quiet" className="mt-2 h-8" onClick={() => setRows([...rows, { name: '', price: '0' }])}><Plus size={14} /> Another choice</Button>}
        </fieldset>
        <ErrorNote error={save.error} />
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending} disabled={!name.trim()}>Create</Button></div>
      </form>
    </Modal>
  );
}

function Categories({ menu, manage, onChanged }: { menu: AdminMenu; manage: boolean; onChanged: () => void }) {
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const toggle = useMutation({
    mutationFn: async ({ id, active }: { id: string; active: boolean }) => ok(await api.PATCH('/admin/categories/{id}', { params: { path: { id } }, body: { active } })),
    onSuccess: () => { setErr(null); onChanged(); },
    onError: setErr,
  });
  return (
    <section className="card p-5">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="serif text-lg">Categories</h2>
        {manage && <Button onClick={() => setEditing('new')}><Plus size={15} /> Add category</Button>}
      </div>
      <ErrorNote error={err} />
      <div className="grid gap-4 md:grid-cols-2">
        {(['caffido', 'icy-kream'] as const).map((brand) => (
          <div key={brand}>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-mute">{brand === 'caffido' ? 'Caffido' : 'Icy-Kream'}</p>
            <ul className="space-y-2">
              {menu.categories.filter((c) => c.brand === brand).map((c) => (
                <li key={c.id} className={`flex items-center gap-3 rounded-[14px] border border-line p-3 ${c.active ? '' : 'opacity-55'}`}>
                  <span className="size-12 shrink-0 overflow-hidden rounded-[14px]"><CategoryIcon category={c} /></span>
                  <span className="min-w-0 flex-1">
                    <b className="block text-sm">{c.name}</b>
                    <span className="text-xs text-mute">{c.productCount} {c.productCount === 1 ? 'item' : 'items'}{c.description ? ` · ${c.description}` : ''}</span>
                  </span>
                  <Toggle label={`${c.name} shown`} checked={c.active} disabled={!manage} onChange={(v) => toggle.mutate({ id: c.id, active: v })} />
                  {manage && <button type="button" className="text-xs font-semibold text-caramel hover:underline" onClick={() => setEditing(c)}>Edit</button>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {editing && <CategoryEditor category={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onPhotoChanged={onChanged} onSaved={() => { setEditing(null); onChanged(); }} />}
    </section>
  );
}

function CategoryIcon({ category: c }: { category: Category }) {
  return <ProductThumb slug="" imageKey={null} imageUrl={c.imageUrl} categoryKey={c.key} name="" className="size-full" />;
}

function CategoryEditor({ category, onClose, onSaved, onPhotoChanged }: { category: Category | null; onClose: () => void; onSaved: () => void; onPhotoChanged: () => void }) {
  const [name, setName] = useState(category?.name ?? '');
  const [description, setDescription] = useState(category?.description ?? '');
  const [brand, setBrand] = useState<'caffido' | 'icy-kream'>(category?.brand ?? 'caffido');
  const [sort, setSort] = useState(String(category?.sort ?? ''));
  const save = useMutation({
    mutationFn: async () => {
      if (!category) return ok(await api.POST('/admin/categories', { body: { name: name.trim(), brand, description: description.trim() } }));
      const n = Number(sort);
      return ok(await api.PATCH('/admin/categories/{id}', { params: { path: { id: category.id } }, body: { name: name.trim(), description: description.trim(), brand, ...(Number.isInteger(n) && n >= 0 ? { sort: n } : {}) } }));
    },
    onSuccess: onSaved,
  });
  return (
    <Modal open onClose={onClose} title={category ? `Edit ${category.name}` : 'New category'} width="max-w-md">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required /></Field>
        <Field label="Description" hint="Optional. Shown above the items on the website."><input className="input" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} /></Field>
        <Field label="Menu">
          <Select className="input" value={brand} onChange={(e) => setBrand(e.target.value as 'caffido' | 'icy-kream')}><option value="caffido">Caffido</option><option value="icy-kream">Icy-Kream</option></Select>
        </Field>
        {category && <Field label="Position" hint="Lower numbers come first."><input className="input" inputMode="numeric" value={sort} onChange={(e) => setSort(e.target.value)} maxLength={4} /></Field>}
        {category && (
          <div>
            <p className="mb-1 text-sm font-medium">Photo</p>
            <PhotoField url={category.imageUrl} upload={(f) => uploadCategoryImage(category.id, f)} remove={() => removeCategoryImage(category.id)} onChanged={onPhotoChanged} fallback={<CategoryIcon category={category} />} hint="Shown at the Point of sale and in the app. Without one, a photo from the category is used." />
          </div>
        )}
        <ErrorNote error={save.error} />
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending} disabled={!name.trim()}>Save</Button></div>
      </form>
    </Modal>
  );
}
