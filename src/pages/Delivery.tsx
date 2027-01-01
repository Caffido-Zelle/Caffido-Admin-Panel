import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Clock, LocateFixed, MapPin, Plus, Search, Store, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Panel } from '@/components/kit';
import { Select, TimeInput } from '@/components/pickers';
import { type MapPoint, RouteMap } from '@/components/RouteMap';
import { Badge, Button, Empty, ErrorNote, Field, Modal, Seg, Toggle } from '@/components/ui';
import { api, ok } from '@/lib/api';
import { rs, toPaisa, toRupeeText } from '@/lib/format';

const loadDelivery = async () => ok(await api.GET('/admin/delivery'));
const loadBranches = async () => ok(await api.GET('/admin/branches'));
type City = Awaited<ReturnType<typeof loadDelivery>>['cities'][number];
type Area = City['areas'][number];
type Branch = Awaited<ReturnType<typeof loadBranches>>[number];
const KARACHI: MapPoint = { lat: 24.9207, lng: 67.1327 };

/** Rupee text to paisa; empty means "not set". Throws a readable message. */
const optionalMoney = (t: string, what: string): number | null => {
  if (!t.trim()) return null;
  const v = toPaisa(t);
  if (v === null) throw new Error(`${what} must be a rupee amount.`);
  return v;
};
const optionalMinutes = (t: string): number | null => {
  if (!t.trim()) return null;
  const n = Number(t);
  if (!Number.isInteger(n) || n < 5 || n > 240) throw new Error('Delivery time must be between 5 and 240 minutes.');
  return n;
};

/** Settings → Delivery & pickup: where Caffido delivers and for how much, where people collect, and the hours of each. */
export function DeliverySettings() {
  const [view, setView] = useState<'areas' | 'pickup'>('areas');
  const delivery = useQuery({ queryKey: ['delivery'], queryFn: loadDelivery });
  const branches = useQuery({ queryKey: ['admin-branches'], queryFn: loadBranches });
  return (
    <>
      <div className="mb-4"><Seg options={[{ value: 'areas', label: 'Delivery areas' }, { value: 'pickup', label: 'Pickup & hours' }] as const} value={view} onChange={setView} /></div>
      <ErrorNote error={delivery.error ?? branches.error} />
      {view === 'areas' && delivery.data && branches.data && <Areas cities={delivery.data.cities} branches={branches.data} />}
      {view === 'pickup' && branches.data && <div className="space-y-4">{branches.data.map((b) => <Pickup key={b.id} b={b} />)}</div>}
    </>
  );
}

// ---------------------------------------------------------------- areas

function useDeliveryChange<V>(fn: (v: V) => Promise<unknown>, done?: () => void) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => { void qc.invalidateQueries({ queryKey: ['delivery'] }); done?.(); } });
}

function Areas({ cities, branches }: { cities: City[]; branches: Branch[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  const [addingCity, setAddingCity] = useState(false);
  const city = cities.find((c) => c.id === picked) ?? cities[0];
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <Panel title="Cities" right={<Button tone="quiet" className="!h-8 !px-3" onClick={() => setAddingCity(true)}><Plus size={14} /> Add</Button>}>
        {cities.length === 0 && <p className="text-sm text-mute">No cities yet. Until you add one, customers type any address and pay the branch’s single delivery fee.</p>}
        <ul className="space-y-1">
          {cities.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => setPicked(c.id)} aria-pressed={c.id === city?.id} className={`flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm transition ${c.id === city?.id ? 'bg-acc text-onacc' : 'hover:bg-sunk'}`}>
                <span className="flex-1 font-medium">{c.name}{!c.active && <span className="ml-1.5 text-xs opacity-70">off</span>}</span>
                <span className="text-xs tabular-nums opacity-75">{c.areas.filter((a) => a.active).length}</span>
              </button>
            </li>
          ))}
        </ul>
      </Panel>
      {city ? <CityAreas key={city.id} city={city} branches={branches} /> : <Empty><div><p className="mb-4">Add your first city to choose the areas you deliver to.</p><Button onClick={() => setAddingCity(true)}><Plus size={16} /> Add a city</Button></div></Empty>}
      {addingCity && <AddCity have={cities.map((c) => c.name)} onClose={() => setAddingCity(false)} onAdded={(id) => { setPicked(id); setAddingCity(false); }} />}
    </div>
  );
}

const usePresets = () => useQuery({ queryKey: ['delivery-presets'], staleTime: Infinity, queryFn: async () => ok(await api.GET('/admin/delivery/presets')) });

function AddCity({ have, onClose, onAdded }: { have: string[]; onClose: () => void; onAdded: (id: string) => void }) {
  const presets = usePresets();
  const [q, setQ] = useState('');
  const add = useDeliveryChange(async (v: { name: string; province?: string }) => { const r = ok(await api.POST('/admin/delivery/cities', { body: v })); onAdded(r.id); });
  const taken = new Set(have.map((x) => x.toLowerCase()));
  const term = q.trim().toLowerCase();
  const list = (presets.data?.cities ?? []).filter((c) => !taken.has(c.name.toLowerCase()) && (!term || c.name.toLowerCase().includes(term) || c.province.toLowerCase().includes(term)));
  const exact = list.some((c) => c.name.toLowerCase() === term) || taken.has(term);
  return (
    <Modal open onClose={onClose} title="Add a city">
      <div className="relative">
        <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-mute" />
        <input autoFocus data-focus className="input !pl-10" placeholder="Search cities in Pakistan, or type a new one" value={q} maxLength={60} onChange={(e) => setQ(e.target.value)} aria-label="City" />
      </div>
      <div className="mt-3 max-h-80 overflow-y-auto">
        {list.map((c) => (
          <button key={c.name} type="button" disabled={add.isPending} onClick={() => add.mutate({ name: c.name, province: c.province })} className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm hover:bg-sunk">
            <span className="font-medium">{c.name}</span><span className="text-xs text-mute">{c.province}</span>
          </button>
        ))}
        {q.trim().length > 1 && !exact && <Button tone="ghost" className="mt-2 w-full" busy={add.isPending} onClick={() => add.mutate({ name: q.trim() })}><Plus size={15} /> Add “{q.trim()}”</Button>}
      </div>
      <div className="mt-3"><ErrorNote error={add.error} /></div>
    </Modal>
  );
}

function CityAreas({ city, branches }: { city: City; branches: Branch[] }) {
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Area[] | null>(null);
  const [removing, setRemoving] = useState<'areas' | 'city' | null>(null);
  const areas = city.areas.filter((a) => a.name.toLowerCase().includes(q.trim().toLowerCase()));
  const chosen = city.areas.filter((a) => sel.includes(a.id));
  const branchName = (id: string) => branches.find((b) => b.id === id)?.name ?? '—';
  const toggleCity = useDeliveryChange(async (active: boolean) => ok(await api.PATCH('/admin/delivery/cities/{id}', { params: { path: { id: city.id } }, body: { active } })));
  const patch = useDeliveryChange(async (v: { ids: string[]; active: boolean }) => ok(await api.PATCH('/admin/delivery/areas', { body: { ids: v.ids, patch: { active: v.active } } })));
  const remove = useDeliveryChange(
    async () => (removing === 'city' ? ok(await api.DELETE('/admin/delivery/cities/{id}', { params: { path: { id: city.id } } })) : ok(await api.POST('/admin/delivery/areas/remove', { body: { ids: sel } }))),
    () => { setSel([]); setRemoving(null); },
  );
  const allOn = areas.length > 0 && areas.every((a) => sel.includes(a.id));
  return (
    <Panel
      title={city.name}
      right={
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-sm"><Toggle label={`Deliver in ${city.name}`} checked={city.active} disabled={toggleCity.isPending} onChange={(v) => toggleCity.mutate(v)} /> Delivering here</label>
          <Button className="!h-9" onClick={() => setAdding(true)}><Plus size={15} /> Add areas</Button>
        </div>
      }
    >
      <ErrorNote error={toggleCity.error ?? patch.error} />
      {city.areas.length > 0 && (
        <div className="mb-3 flex min-h-10 flex-wrap items-center gap-2">
          <div className="relative w-64 max-w-full">
            <Search size={15} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-mute" />
            <input className="input !pl-9" placeholder="Find an area" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find an area" />
          </div>
          {sel.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 rounded-full bg-sunk px-2 py-0.5">
              <span className="px-2 text-sm font-semibold">{sel.length} selected</span>
              <Button tone="quiet" className="!h-8 !px-3" onClick={() => setEditing(chosen)}>Change fee</Button>
              <Button tone="quiet" className="!h-8 !px-3" onClick={() => patch.mutate({ ids: sel, active: true })}>Turn on</Button>
              <Button tone="quiet" className="!h-8 !px-3" onClick={() => patch.mutate({ ids: sel, active: false })}>Turn off</Button>
              <Button tone="quiet" className="!h-8 !px-3 !text-bad" onClick={() => setRemoving('areas')}>Remove</Button>
            </div>
          )}
        </div>
      )}
      {city.areas.length === 0 ? (
        <div className="grid place-items-center py-10 text-center"><p className="mb-4 max-w-sm text-sm text-mute">No areas yet. Pick from the list for {city.name}, or type your own.</p><Button onClick={() => setAdding(true)}><Plus size={16} /> Add areas</Button></div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="text-left text-xs text-mute">
                <th className="w-10 py-2"><input type="checkbox" className="size-4 accent-[rgb(var(--acc))]" aria-label="Select all" checked={allOn} onChange={() => setSel(allOn ? [] : areas.map((a) => a.id))} /></th>
                <th className="font-medium">Area</th><th className="font-medium">Delivery charge</th><th className="font-medium">Free from</th><th className="font-medium">Minimum order</th><th className="font-medium">Time</th><th className="font-medium">From branch</th><th className="font-medium">On</th><th />
              </tr>
            </thead>
            <tbody>
              {areas.map((a) => (
                <tr key={a.id} className={`border-t border-line ${a.active ? '' : 'text-mute'}`}>
                  <td className="py-2.5"><input type="checkbox" className="size-4 accent-[rgb(var(--acc))]" aria-label={`Select ${a.name}`} checked={sel.includes(a.id)} onChange={() => setSel((s) => (s.includes(a.id) ? s.filter((x) => x !== a.id) : [...s, a.id]))} /></td>
                  <td className="font-semibold">{a.name}</td>
                  <td>{a.fee === 0 ? <Badge tone="ok">Free</Badge> : rs(a.fee)}</td>
                  <td>{a.freeFrom === null ? '—' : rs(a.freeFrom)}</td>
                  <td>{a.minOrder === null ? 'Usual' : rs(a.minOrder)}</td>
                  <td>{a.etaMinutes === null ? 'Usual' : `${a.etaMinutes} min`}</td>
                  <td>{branchName(a.branchId)}</td>
                  <td><Toggle label={`Deliver to ${a.name}`} checked={a.active} onChange={(v) => patch.mutate({ ids: [a.id], active: v })} /></td>
                  <td className="text-right"><Button tone="quiet" className="!h-8 !px-3" onClick={() => setEditing([a])}>Edit</Button></td>
                </tr>
              ))}
              {areas.length === 0 && <tr><td colSpan={9} className="py-8 text-center text-mute">No area matches “{q}”.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      <button type="button" onClick={() => setRemoving('city')} className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-bad hover:underline"><Trash2 size={13} /> Remove {city.name}</button>
      {adding && <AddAreas city={city} branches={branches} onClose={() => setAdding(false)} />}
      {editing && <EditAreas areas={editing} branches={branches} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setSel([]); }} />}
      {removing && (
        <Modal open onClose={() => setRemoving(null)} title={removing === 'city' ? `Remove ${city.name}?` : `Remove ${sel.length} area${sel.length === 1 ? '' : 's'}?`}>
          <p className="text-sm text-mute">{removing === 'city' ? `${city.name} and its ${city.areas.length} areas are removed.` : 'Customers there can no longer order delivery.'} Past orders keep their address. To pause for a while, turn it off instead.</p>
          <div className="mt-3"><ErrorNote error={remove.error} /></div>
          <div className="mt-5 flex justify-end gap-2"><Button tone="ghost" onClick={() => setRemoving(null)}>Keep</Button><Button tone="danger" busy={remove.isPending} onClick={() => remove.mutate(undefined)}>Remove</Button></div>
        </Modal>
      )}
    </Panel>
  );
}

interface Terms { branchId: string; fee: string; freeFrom: string; minOrder: string; eta: string }
function TermFields({ v, set, branches }: { v: Terms; set: (p: Partial<Terms>) => void; branches: Branch[] }) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Delivery charge (Rs.)" hint="0 for free delivery."><input className="input" inputMode="decimal" value={v.fee} maxLength={8} onChange={(e) => set({ fee: e.target.value })} /></Field>
        <Field label="Free from (Rs.)" hint="Leave empty for never."><input className="input" inputMode="decimal" value={v.freeFrom} maxLength={8} onChange={(e) => set({ freeFrom: e.target.value })} /></Field>
        <Field label="Minimum order (Rs.)" hint="Leave empty to use the usual minimum."><input className="input" inputMode="decimal" value={v.minOrder} maxLength={8} onChange={(e) => set({ minOrder: e.target.value })} /></Field>
        <Field label="Delivery time (minutes)" hint="Leave empty to use the branch’s time."><input className="input" inputMode="numeric" value={v.eta} maxLength={3} onChange={(e) => set({ eta: e.target.value })} /></Field>
      </div>
      {branches.length > 1 && (
        <Field label="Delivered from"><Select value={v.branchId} onChange={(e) => set({ branchId: e.target.value })} aria-label="Delivered from">{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
      )}
    </>
  );
}
const termsBody = (v: Terms) => ({
  branchId: v.branchId,
  fee: optionalMoney(v.fee || '0', 'Delivery charge') ?? 0,
  freeFrom: optionalMoney(v.freeFrom, 'Free from'),
  minOrder: optionalMoney(v.minOrder, 'Minimum order'),
  etaMinutes: optionalMinutes(v.eta),
});

function AddAreas({ city, branches, onClose }: { city: City; branches: Branch[]; onClose: () => void }) {
  const presets = usePresets();
  const first = branches.find((b) => b.city.toLowerCase() === city.name.toLowerCase()) ?? branches[0];
  const [names, setNames] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const [v, setV] = useState<Terms>({ branchId: first?.id ?? '', fee: first ? toRupeeText(first.deliveryFee) : '150', freeFrom: '', minOrder: '', eta: '' });
  const have = useMemo(() => new Set(city.areas.map((a) => a.name.toLowerCase())), [city]);
  const known = (presets.data?.cities.find((c) => c.name.toLowerCase() === city.name.toLowerCase())?.areas ?? []).filter((a) => !have.has(a.toLowerCase()));
  const own = names.filter((n) => !known.includes(n));
  const term = q.trim();
  const shown = [...own, ...known].filter((a) => a.toLowerCase().includes(term.toLowerCase()));
  const canAddOwn = term.length > 1 && !have.has(term.toLowerCase()) && ![...known, ...names].some((a) => a.toLowerCase() === term.toLowerCase());
  const flip = (n: string) => setNames((s) => (s.includes(n) ? s.filter((x) => x !== n) : [...s, n]));
  const addOwn = () => { if (canAddOwn) { flip(term); setQ(''); } };
  const save = useDeliveryChange(async () => ok(await api.POST('/admin/delivery/areas', { body: { cityId: city.id, names, ...termsBody(v) } })), onClose);
  return (
    <Modal open onClose={onClose} title={`Add areas in ${city.name}`} width="max-w-2xl">
      <form onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }} className="space-y-5">
        <div>
          <div className="relative">
            <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-mute" />
            <input autoFocus data-focus className="input !pl-10" placeholder="Search areas, or type a new one and press Enter" value={q} maxLength={80} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addOwn(); } }} aria-label="Area" />
          </div>
          <div className="mt-3 flex max-h-56 flex-wrap content-start gap-2 overflow-y-auto">
            {canAddOwn && <button type="button" onClick={addOwn} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-dashed border-acc px-3.5 text-sm font-semibold text-acc"><Plus size={14} /> Add “{term}”</button>}
            {shown.map((a) => {
              const on = names.includes(a);
              return <button key={a} type="button" aria-pressed={on} onClick={() => flip(a)} className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm transition ${on ? 'border-acc bg-acc font-semibold text-onacc' : 'border-line hover:border-warn'}`}>{on && <Check size={14} />}{a}</button>;
            })}
            {!shown.length && !canAddOwn && <p className="py-4 text-sm text-mute">{term ? 'Already added.' : 'Type the name of an area to add it.'}</p>}
          </div>
          {known.length > 0 && <button type="button" className="mt-2 text-xs font-semibold text-acc hover:underline" onClick={() => setNames(names.length >= known.length ? [] : [...own, ...known])}>{names.length >= known.length ? 'Clear all' : `Select all ${known.length}`}</button>}
        </div>
        <div className="space-y-3 border-t border-line pt-4"><p className="text-sm text-mute">These apply to every area you’re adding now. You can change each one later.</p><TermFields v={v} set={(p) => setV({ ...v, ...p })} branches={branches} /></div>
        <ErrorNote error={save.error} />
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending} disabled={names.length === 0}>{names.length === 0 ? 'Pick an area' : `Add ${names.length} area${names.length === 1 ? '' : 's'}`}</Button></div>
      </form>
    </Modal>
  );
}

function EditAreas({ areas, branches, onClose, onSaved }: { areas: Area[]; branches: Branch[]; onClose: () => void; onSaved: () => void }) {
  const one = areas[0]!;
  const [name, setName] = useState(one.name);
  const [v, setV] = useState<Terms>({ branchId: one.branchId, fee: toRupeeText(one.fee), freeFrom: one.freeFrom === null ? '' : toRupeeText(one.freeFrom), minOrder: one.minOrder === null ? '' : toRupeeText(one.minOrder), eta: one.etaMinutes === null ? '' : String(one.etaMinutes) });
  const save = useDeliveryChange(async () => ok(await api.PATCH('/admin/delivery/areas', { body: { ids: areas.map((a) => a.id), patch: { ...termsBody(v), ...(areas.length === 1 && name.trim() !== one.name ? { name: name.trim() } : {}) } } })), onSaved);
  return (
    <Modal open onClose={onClose} title={areas.length === 1 ? one.name : `Change ${areas.length} areas`}>
      <form onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }} className="space-y-4">
        {areas.length === 1 ? <Field label="Area name"><input className="input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} required /></Field> : <p className="text-sm text-mute">All {areas.length} areas get these charges.</p>}
        <TermFields v={v} set={(p) => setV({ ...v, ...p })} branches={branches} />
        <ErrorNote error={save.error} />
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending}>Save</Button></div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------- pickup point and hours

function Pickup({ b }: { b: Branch }) {
  const qc = useQueryClient();
  const [point, setPoint] = useState<MapPoint | null>(b.location);
  const [note, setNote] = useState(b.pickupNote ?? '');
  const [address, setAddress] = useState(b.address);
  const [saved, setSaved] = useState(false);
  const save = useMutation({
    mutationFn: async () => ok(await api.PATCH('/admin/branches/{id}', { params: { path: { id: b.id } }, body: { address: address.trim(), pickupNote: note.trim() || null, lat: point?.lat ?? null, lng: point?.lng ?? null } })),
    onSuccess: () => { setSaved(true); void qc.invalidateQueries({ queryKey: ['admin-branches'] }); void qc.invalidateQueries({ queryKey: ['branches'] }); },
  });
  return (
    <Panel title={b.name} right={<Badge tone={b.services.pickup ? 'ok' : 'mute'}>{b.services.pickup ? 'Pickup on' : 'Pickup off'}</Badge>}>
      <div className="grid gap-6 xl:grid-cols-[1.1fr_1fr]">
        <div>
          <p className="mb-2 flex items-center gap-1.5 text-sm font-medium"><Store size={15} className="text-caramel" /> Where customers collect</p>
          <RouteMap className="h-72" center={point ?? KARACHI} fitKey={b.id} pins={point ? [{ ...point, id: 'cafe', label: '☕', title: b.name, color: '#70401f', kind: 'cafe' }] : []} onPick={(p) => { setPoint(p); setSaved(false); }} />
          <p className="mt-2 flex items-center gap-1.5 text-xs text-mute"><LocateFixed size={13} /> {point ? `Set at ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}. Click the map to move it.` : 'Click the map where the café is. Riders’ routes, the live tracker and staff clock-in use this point.'}</p>
          <div className="mt-4 space-y-3">
            <Field label="Address"><input className="input" value={address} maxLength={200} onChange={(e) => { setAddress(e.target.value); setSaved(false); }} /></Field>
            <Field label="Pickup note" hint="Shown to customers who choose pickup, e.g. “Ask at the front counter, parking behind the building.”"><textarea className="input min-h-16" value={note} maxLength={200} onChange={(e) => { setNote(e.target.value); setSaved(false); }} /></Field>
            <ErrorNote error={save.error} />
            <div className="flex items-center gap-3"><Button busy={save.isPending} onClick={() => save.mutate()}><MapPin size={15} /> Save pickup point</Button>{saved && <span className="text-sm text-ok">Saved.</span>}</div>
          </div>
        </div>
        <ServiceHours key={JSON.stringify(b.hours)} b={b} />
      </div>
    </Panel>
  );
}

/** Pickup and delivery can follow the café's hours or have their own. */
export function ServiceHours({ b }: { b: Pick<Branch, 'id' | 'openTime' | 'closeTime' | 'hours'> }) {
  const qc = useQueryClient();
  const [v, setV] = useState({ pickup: b.hours.pickup, delivery: b.hours.delivery });
  const [saved, setSaved] = useState(false);
  const save = useMutation({
    mutationFn: async () =>
      ok(await api.PATCH('/branches/{id}/ops', {
        params: { path: { id: b.id } },
        body: {
          pickupStart: v.pickup.own ? v.pickup.start : null, pickupEnd: v.pickup.own ? v.pickup.end : null,
          deliveryStart: v.delivery.own ? v.delivery.start : null, deliveryEnd: v.delivery.own ? v.delivery.end : null,
        },
      })),
    onSuccess: () => { setSaved(true); void qc.invalidateQueries({ queryKey: ['admin-branches'] }); void qc.invalidateQueries({ queryKey: ['branches'] }); },
  });
  const set = (k: 'pickup' | 'delivery', p: Partial<(typeof v)['pickup']>) => { setSaved(false); setV({ ...v, [k]: { ...v[k], ...p } }); };
  return (
    <div>
      <p className="mb-2 flex items-center gap-1.5 text-sm font-medium"><Clock size={15} className="text-caramel" /> Pickup and delivery hours</p>
      <div className="space-y-3">
        {(['pickup', 'delivery'] as const).map((k) => (
          <div key={k} className="rounded-[14px] border border-line p-4">
            <div className="flex items-center justify-between gap-3">
              <div><p className="font-semibold capitalize">{k}</p><p className="text-xs text-mute">{v[k].own ? 'Its own hours' : `Same as the café, ${b.openTime} – ${b.closeTime}`}</p></div>
              <label className="flex items-center gap-2 text-xs text-mute">Own hours <Toggle label={`Own hours for ${k}`} checked={v[k].own} onChange={(own) => set(k, own ? { own } : { own, start: b.openTime, end: b.closeTime })} /></label>
            </div>
            {v[k].own && (
              <div className="mt-3 grid grid-cols-2 gap-3">
                <Field label="Starts"><TimeInput value={v[k].start} aria-label={`${k} starts`} onChange={(e) => set(k, { start: e.target.value })} /></Field>
                <Field label="Ends"><TimeInput value={v[k].end} aria-label={`${k} ends`} onChange={(e) => set(k, { end: e.target.value })} /></Field>
              </div>
            )}
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-mute">An end time after midnight, like 1:00 AM, means the next day. Customers can only choose times inside these hours while the café is open.</p>
      <div className="mt-3 space-y-3"><ErrorNote error={save.error} /><div className="flex items-center gap-3"><Button busy={save.isPending} onClick={() => save.mutate()}>Save hours</Button>{saved && <span className="text-sm text-ok">Saved.</span>}</div></div>
    </div>
  );
}
