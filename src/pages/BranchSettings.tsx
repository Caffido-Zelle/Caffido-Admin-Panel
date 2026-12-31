import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MapPin, Plus, Users } from 'lucide-react';
import { useState } from 'react';
import { Panel } from '@/components/kit';
import { Badge, Button, ErrorNote, Field, Modal, PageHead, Toggle } from '@/components/ui';
import { api, type Branch, ok } from '@/lib/api';
import { rs, toPaisa, toRupeeText } from '@/lib/format';
import { useSession } from '@/lib/session';
import { ServiceHours } from './Delivery';
import { TimeInput } from '@/components/pickers';

type AdminBranch = Awaited<ReturnType<typeof loadBranches>>[number];
const loadBranches = async () => ok(await api.GET('/admin/branches'));

/** Branches, as in the approved design: every café with its status, hours, services and the people assigned. */
export function BranchSettings() {
  const { can } = useSession();
  const q = useQuery({ queryKey: ['admin-branches'], queryFn: loadBranches });
  const [picked, setPicked] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const list = q.data ?? [];
  const b = list.find((x) => x.id === picked) ?? list[0];
  return (
    <>
      <PageHead title="Branches" sub="Hours and services for each café. Changes apply instantly to the website, app and counter.">
        {can('branches.manage') && <Button className="h-11" onClick={() => setAdding(true)}><Plus size={16} /> Add branch</Button>}
      </PageHead>
      <ErrorNote error={q.error} />
      <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {list.map((x) => (
          <button key={x.id} type="button" onClick={() => setPicked(x.id)} className={`card p-5 text-left transition ${b?.id === x.id ? 'ring-2 ring-warn' : ''}`}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="serif text-xl">{x.name}</h2>
                <p className="mt-0.5 flex items-center gap-1 text-xs text-mute"><MapPin size={12} />{x.address.toLowerCase().includes(x.city.toLowerCase()) ? x.address : `${x.address}, ${x.city}`}</p>
              </div>
              <Badge tone={x.openNow && x.accepting ? 'ok' : 'bad'}>{x.openNow ? (x.accepting ? 'Open' : 'Paused') : 'Closed'}</Badge>
            </div>
            <p className="mt-3 text-sm">{x.openTime} – {x.closeTime}</p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {(['pickup', 'delivery', 'reservations'] as const).map((k) => <Badge key={k} tone={x.services[k] ? 'acc' : 'mute'}>{k[0]!.toUpperCase() + k.slice(1)}</Badge>)}
            </div>
            <p className="mt-3 flex items-center gap-1.5 text-xs text-mute"><Users size={13} />{x.staff.length} staff assigned</p>
          </button>
        ))}
      </div>
      {b && (
        <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
          <Form key={b.id} b={b} />
          <div className="space-y-4">
            <section className="card p-5"><ServiceHours key={b.id + JSON.stringify(b.hours)} b={b} /></section>
            {can('branches.manage') && <MoneySettings key={b.id} b={b} />}
            <Panel title="Staff assigned">
              {b.staff.length === 0 ? (
                <p className="text-sm text-mute">Nobody is assigned yet. Add people under Staff.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {b.staff.map((p) => (
                    <li key={p.id} className="flex items-center gap-3 py-2 text-sm">
                      <span className="grid size-8 place-items-center rounded-full bg-acc text-xs font-bold text-onacc">{p.name.trim()[0]?.toUpperCase()}</span>
                      <span className="flex-1">{p.name}</span>
                      <span className="text-xs text-mute">{p.role}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 text-xs text-mute">Super Admin, Support and Viewer accounts cover every branch and aren't listed.</p>
            </Panel>
          </div>
        </div>
      )}
      {adding && <AddBranch onClose={() => setAdding(false)} onSaved={(id) => { setAdding(false); setPicked(id); }} />}
    </>
  );
}

function MoneySettings({ b }: { b: AdminBranch }) {
  const qc = useQueryClient();
  const [v, setV] = useState({ name: b.name, address: b.address, city: b.city, tax: String(b.taxBps / 100), fee: toRupeeText(b.deliveryFee), free: b.freeDeliveryFrom === null ? '' : toRupeeText(b.freeDeliveryFrom) });
  const [saved, setSaved] = useState(false);
  const save = useMutation({
    mutationFn: async () => {
      const tax = Math.round(Number(v.tax) * 100);
      const fee = toPaisa(v.fee);
      const free = v.free.trim() ? toPaisa(v.free) : null;
      if (!Number.isFinite(tax) || tax < 0 || tax > 5000) throw new Error('Tax must be between 0% and 50%.');
      if (fee === null || (v.free.trim() && free === null)) throw new Error('Fees must be rupee amounts.');
      return ok(await api.PATCH('/admin/branches/{id}', { params: { path: { id: b.id } }, body: { name: v.name.trim(), address: v.address.trim(), city: v.city.trim(), taxBps: tax, deliveryFee: fee, freeDeliveryFrom: free } }));
    },
    onSuccess: () => { setSaved(true); void qc.invalidateQueries({ queryKey: ['admin-branches'] }); void qc.invalidateQueries({ queryKey: ['branches'] }); },
  });
  const set = (k: keyof typeof v, val: string) => { setSaved(false); setV((c) => ({ ...c, [k]: val })); };
  return (
    <Panel title="Branch details">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Name"><input className="input" value={v.name} onChange={(e) => set('name', e.target.value)} maxLength={80} /></Field>
        <Field label="Address"><input className="input" value={v.address} onChange={(e) => set('address', e.target.value)} maxLength={200} /></Field>
        <Field label="City"><input className="input" value={v.city} onChange={(e) => set('city', e.target.value)} maxLength={60} /></Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Sales tax %"><input className="input" inputMode="decimal" value={v.tax} onChange={(e) => set('tax', e.target.value)} maxLength={5} /></Field>
          <Field label="Delivery fee"><input className="input" inputMode="decimal" value={v.fee} onChange={(e) => set('fee', e.target.value)} maxLength={8} /></Field>
          <Field label="Free from"><input className="input" inputMode="decimal" placeholder="Never" value={v.free} onChange={(e) => set('free', e.target.value)} maxLength={8} /></Field>
        </div>
        <p className="text-xs text-mute">Now: {b.taxBps / 100}% tax · delivery {rs(b.deliveryFee)}{b.freeDeliveryFrom !== null ? `, free from ${rs(b.freeDeliveryFrom)}` : ''}</p>
        <ErrorNote error={save.error} />
        <div className="flex items-center gap-3"><Button type="submit" busy={save.isPending}>Save details</Button>{saved && <span className="text-sm text-ok">Saved.</span>}</div>
      </form>
    </Panel>
  );
}

function AddBranch({ onClose, onSaved }: { onClose: () => void; onSaved: (id: string) => void }) {
  const qc = useQueryClient();
  const { withReauth } = useSession();
  const [v, setV] = useState({ code: '', name: '', city: 'Karachi', address: '', tax: '15', fee: '150', free: '', open: '08:00', close: '01:00' });
  const set = (k: keyof typeof v, val: string) => setV((c) => ({ ...c, [k]: val }));
  const save = useMutation({
    mutationFn: async () => {
      const fee = toPaisa(v.fee);
      const free = v.free.trim() ? toPaisa(v.free) : null;
      if (fee === null || (v.free.trim() && free === null)) throw new Error('Fees must be rupee amounts.');
      return withReauth(async () =>
        ok(
          await api.POST('/admin/branches', {
            body: { code: v.code.trim(), name: v.name.trim(), city: v.city.trim(), address: v.address.trim(), taxBps: Math.round(Number(v.tax) * 100), deliveryFee: fee, freeDeliveryFrom: free, openTime: v.open, closeTime: v.close },
          }),
        ),
      );
    },
    onSuccess: (r) => { void qc.invalidateQueries({ queryKey: ['admin-branches'] }); void qc.invalidateQueries({ queryKey: ['branches'] }); onSaved(r.id); },
  });
  return (
    <Modal open onClose={onClose} title="Add a branch">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div className="grid grid-cols-[120px_1fr] gap-3">
          <Field label="Code" hint="Short, e.g. CLF"><input className="input uppercase" value={v.code} onChange={(e) => set('code', e.target.value)} maxLength={8} required /></Field>
          <Field label="Name"><input className="input" value={v.name} onChange={(e) => set('name', e.target.value)} maxLength={80} required /></Field>
        </div>
        <Field label="Address"><input className="input" value={v.address} onChange={(e) => set('address', e.target.value)} maxLength={200} required /></Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="City"><input className="input" value={v.city} onChange={(e) => set('city', e.target.value)} maxLength={60} /></Field>
          <Field label="Opens"><TimeInput className="input" value={v.open} onChange={(e) => set('open', e.target.value)} /></Field>
          <Field label="Closes"><TimeInput className="input" value={v.close} onChange={(e) => set('close', e.target.value)} /></Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Sales tax %"><input className="input" inputMode="decimal" value={v.tax} onChange={(e) => set('tax', e.target.value)} maxLength={5} /></Field>
          <Field label="Delivery fee"><input className="input" inputMode="decimal" value={v.fee} onChange={(e) => set('fee', e.target.value)} maxLength={8} /></Field>
          <Field label="Free from"><input className="input" inputMode="decimal" placeholder="Never" value={v.free} onChange={(e) => set('free', e.target.value)} maxLength={8} /></Field>
        </div>
        <p className="text-xs text-mute">The branch starts with online orders and delivery switched off. Turn them on when it's ready.</p>
        <ErrorNote error={save.error} />
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending}>Add branch</Button></div>
      </form>
    </Modal>
  );
}

function Form({ b }: { b: Branch | AdminBranch }) {
  const qc = useQueryClient();
  const [v, setV] = useState({
    openTime: b.openTime, closeTime: b.closeTime, accepting: b.accepting,
    pickup: b.services.pickup, delivery: b.services.delivery, reservations: b.services.reservations,
    prepMinutes: String(b.prepMinutes), deliveryMinutes: String(b.deliveryMinutes),
  });
  const [saved, setSaved] = useState(false);
  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => { setSaved(false); setV((c) => ({ ...c, [k]: val })); };
  const save = useMutation({
    mutationFn: async () => {
      const prep = Number(v.prepMinutes), del = Number(v.deliveryMinutes);
      if (!Number.isInteger(prep) || !Number.isInteger(del) || prep < 0 || del < 0 || prep > 240 || del > 240) throw new Error('Minutes must be between 0 and 240.');
      return ok(await api.PATCH('/branches/{id}/ops', { params: { path: { id: b.id } }, body: { ...v, prepMinutes: prep, deliveryMinutes: del } }));
    },
    onSuccess: () => { setSaved(true); void qc.invalidateQueries({ queryKey: ['branches'] }); void qc.invalidateQueries({ queryKey: ['admin-branches'] }); },
  });
  const sw = (k: 'accepting' | 'pickup' | 'delivery' | 'reservations', label: string, hint: string) => (
    <div className="flex items-center justify-between gap-4 border-t border-line py-4">
      <div><p className="font-medium">{label}</p><p className="text-xs text-mute">{hint}</p></div>
      <Toggle label={label} checked={v[k]} onChange={(x) => set(k, x)} />
    </div>
  );
  return (
    <>
      <form className="card p-6" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <h2 className="serif mb-4 text-lg">Hours & services · {b.name}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Opens at"><TimeInput className="input" value={v.openTime} onChange={(e) => set('openTime', e.target.value)} /></Field>
          <Field label="Closes at" hint="A time after midnight (like 01:00) means the next day."><TimeInput className="input" value={v.closeTime} onChange={(e) => set('closeTime', e.target.value)} /></Field>
          <Field label="Pickup ready in (minutes)"><input className="input" inputMode="numeric" value={v.prepMinutes} onChange={(e) => set('prepMinutes', e.target.value)} maxLength={3} /></Field>
          <Field label="Delivery time (minutes)"><input className="input" inputMode="numeric" value={v.deliveryMinutes} onChange={(e) => set('deliveryMinutes', e.target.value)} maxLength={3} /></Field>
        </div>
        <div className="mt-6">
          {sw('accepting', 'Taking online orders', 'Turn off to pause all website and app orders right away.')}
          {sw('pickup', 'Pickup', 'Customers collect from the counter.')}
          {sw('delivery', 'Delivery', 'Our riders deliver.')}
          {sw('reservations', 'Table reservations', 'Shown on the website and app.')}
        </div>
        <ErrorNote error={save.error} />
        <div className="mt-4 flex items-center gap-3"><Button type="submit" busy={save.isPending}>Save changes</Button>{saved && <span className="text-sm text-ok">Saved.</span>}</div>
      </form>
    </>
  );
}
