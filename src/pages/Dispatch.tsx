import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bike, Check, Info, MapPin, Package, Phone, Undo2, Wifi, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { Kpi, Panel } from '@/components/kit';
import { Badge, Button, ErrorNote, Field, Modal, PageHead, Seg } from '@/components/ui';
import { api, type Dispatch as Board, type DispatchOrder, ok, type Rider } from '@/lib/api';
import { rs, statusLabel, toPaisa, toRupeeText, when } from '@/lib/format';
import { useLiveOrders } from '@/lib/live';
import { useSession } from '@/lib/session';
import { DayRoutes, OrderRoute } from './Routes';
import { Select } from '@/components/pickers';

const COLORS = ['#c2410c', '#0f766e', '#7c3aed', '#be185d', '#1d4ed8', '#a16207'];
const riderColor = (riders: Rider[], id: string) => COLORS[Math.max(0, riders.findIndex((r) => r.id === id)) % COLORS.length];
const STATUS_TONE: Record<Rider['status'], 'ok' | 'warn' | 'mute' | 'acc'> = { available: 'ok', delivering: 'warn', break: 'acc', offline: 'mute' };

/** Riders & dispatch: give waiting delivery orders to riders in drop-off order, and track each run. */
export function DispatchPage() {
  const { branchId, branches } = useSession();
  const qc = useQueryClient();
  const live = useLiveOrders(branchId);
  const [tab, setTab] = useState<'queue' | 'routes' | 'riders' | 'history'>('queue');
  const q = useQuery({ queryKey: ['dispatch', branchId], refetchInterval: 30_000, queryFn: async () => ok(await api.GET('/branches/{id}/dispatch', { params: { path: { id: branchId } } })) });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['dispatch', branchId] });
  const d = q.data;
  const branch = branches.find((b) => b.id === branchId);
  return (
    <>
      <PageHead title="Riders & dispatch" sub={`Assignment and multi-stop runs · ${branch?.name ?? ''}`}>
        <span className={`flex items-center gap-1.5 text-xs font-semibold ${live ? 'text-ok' : 'text-mute'}`}>{live ? <Wifi size={14} /> : <WifiOff size={14} />} {live ? 'Live' : 'Reconnecting…'}</span>
        <Seg options={[{ value: 'queue', label: 'Queue' }, { value: 'routes', label: 'Routes' }, { value: 'riders', label: 'Riders' }, { value: 'history', label: 'History' }] as const} value={tab} onChange={setTab} />
      </PageHead>
      <ErrorNote error={q.error} />
      {d && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-4 xl:grid-cols-5">
            <Kpi label="Waiting for a rider" value={String(d.summary.waiting)} />
            <Kpi label="Out for delivery" value={String(d.summary.out)} />
            <Kpi label="Riders online" value={`${d.summary.ridersOnline}/${d.summary.riders}`} />
            <Kpi label="Average delivery time" value={d.summary.avgMinutes === null ? '—' : `${d.summary.avgMinutes} min`} />
            <Kpi label="Delivered today" value={String(d.summary.deliveredToday)} />
          </div>
          {tab === 'queue' && <Queue d={d} onChanged={refresh} />}
          {tab === 'routes' && <DayRoutes />}
          {tab === 'riders' && <Riders riders={d.riders} onChanged={refresh} />}
          {tab === 'history' && <History d={d} />}
        </>
      )}
    </>
  );
}

function OrderLine({ o, children }: { o: DispatchOrder; children?: React.ReactNode }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="flex flex-wrap items-center gap-2 text-sm">
        <b>{o.number}</b>
        {o.status !== 'out_for_delivery' && <Badge tone={o.status === 'ready' ? 'ok' : 'mute'}>{o.status === 'ready' ? 'Ready to collect' : `Kitchen: ${statusLabel(o.status).toLowerCase()}`}</Badge>}
        <span className="text-xs text-mute">{o.minutesWaiting} min · {o.items} item{o.items === 1 ? '' : 's'}</span>
        {children}
      </span>
      {o.customer?.address && <span className="mt-1 flex items-start gap-1 text-xs"><MapPin size={12} className="mt-0.5 shrink-0 text-caramel" />{o.customer.address}</span>}
      <span className="mt-0.5 block text-xs text-mute">
        {o.customer?.name ?? 'Customer'}{o.customer?.phone ? ` · ${o.customer.phone}` : ''} · {o.cashDue > 0 ? <b className="text-ink">Collect {rs(o.cashDue)}</b> : 'Paid online'}
      </span>
    </span>
  );
}

function Queue({ d, onChanged }: { d: Board; onChanged: () => void }) {
  const { branchId } = useSession();
  const [sel, setSel] = useState<string[]>([]);
  const [rider, setRider] = useState('');
  const [cashFor, setCashFor] = useState<DispatchOrder | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const online = d.riders.filter((r) => r.status !== 'offline');
  const assign = useMutation({
    mutationFn: async () => ok(await api.POST('/branches/{id}/dispatch/assign', { params: { path: { id: branchId } }, body: { riderId: rider, orderIds: sel } })),
    onSuccess: () => { setSel([]); setRider(''); setErr(null); onChanged(); },
    onError: setErr,
  });
  const act = useMutation({
    mutationFn: async ({ id, action, cash }: { id: string; action: 'picked_up' | 'delivered' | 'unassign'; cash?: number }) =>
      ok(await api.POST('/deliveries/{id}/action', { params: { path: { id } }, body: { action, ...(cash !== undefined ? { cashCollected: cash } : {}) } })),
    onSuccess: () => { setErr(null); setCashFor(null); onChanged(); },
    onError: setErr,
  });
  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  return (
    <div className="grid gap-4 xl:grid-cols-[1.1fr_1fr]">
      <Panel title={`Waiting (${d.waiting.length})`} right={sel.length > 0 ? <button type="button" className="text-xs text-mute" onClick={() => setSel([])}>Clear selection</button> : undefined}>
        <ErrorNote error={err} />
        <p className="mb-3 text-xs text-mute">Tick orders in the order the rider should deliver them, then pick a rider.</p>
        <div className="space-y-2">
          {d.waiting.map((o) => {
            const n = sel.indexOf(o.orderId);
            return (
              <button key={o.orderId} type="button" onClick={() => toggle(o.orderId)} className={`flex w-full gap-3 rounded-[14px] border p-3 text-left transition ${n >= 0 ? 'border-warn bg-warn/10' : 'border-line'}`} aria-pressed={n >= 0}>
                <span className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-md border-2 text-xs font-bold ${n >= 0 ? 'border-acc bg-acc text-onacc' : 'border-line'}`}>{n >= 0 ? n + 1 : ''}</span>
                <OrderLine o={o} />
              </button>
            );
          })}
          {d.waiting.length === 0 && <p className="py-6 text-center text-sm text-mute">Every delivery has a rider.</p>}
        </div>
        {sel.length > 0 && (
          <div className="mt-4 flex gap-2 rounded-[14px] border border-line bg-bg p-3">
            <Select className="input flex-1" value={rider} onChange={(e) => setRider(e.target.value)} aria-label="Rider">
              <option value="">Choose rider for {sel.length} stop{sel.length > 1 ? 's' : ''}…</option>
              {online.map((r) => <option key={r.id} value={r.id}>{r.name} · {r.status === 'available' ? 'free' : `${r.inBag} in bag`}</option>)}
            </Select>
            <Button busy={assign.isPending} disabled={!rider} onClick={() => assign.mutate()}>Assign</Button>
          </div>
        )}
        {online.length === 0 && d.waiting.length > 0 && <p className="mt-3 text-xs text-bad">No rider is online. Set one available in the Riders tab.</p>}
      </Panel>
      <Panel title="Out for delivery">
        <div className="space-y-3">
          {d.active.map((run) => {
            const r = d.riders.find((x) => x.id === run.riderId);
            return (
              <div key={run.riderId} className="rounded-[14px] border border-line p-3">
                <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><span className="size-2.5 rounded-full" style={{ background: riderColor(d.riders, run.riderId) }} />{r?.name}{r?.phone && <a href={`tel:${r.phone}`} className="ml-auto text-xs font-normal text-mute"><Phone size={12} className="mr-1 inline" />{r.phone}</a>}</div>
                {run.stops.map((s) => (
                  <div key={s.orderId} className="flex items-start gap-3 border-t border-line py-2.5 first:border-t-0">
                    <span className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold ${s.deliveryStatus === 'picked_up' ? 'bg-warn text-[#2b160a]' : 'bg-line'}`}>{s.stop}</span>
                    <OrderLine o={s}><Badge tone={s.deliveryStatus === 'picked_up' ? 'warn' : 'mute'}>{s.deliveryStatus === 'picked_up' ? 'On the way' : 'To collect'}</Badge></OrderLine>
                    <span className="flex shrink-0 flex-col gap-1.5">
                      {s.deliveryStatus === 'assigned' && (
                        <>
                          <Button className="h-8 px-3 text-xs" disabled={s.status !== 'ready'} title={s.status !== 'ready' ? 'The kitchen has not marked it ready' : undefined} onClick={() => act.mutate({ id: s.orderId, action: 'picked_up' })}><Package size={13} /> Picked up</Button>
                          <Button tone="quiet" className="h-8 px-3 text-xs" onClick={() => act.mutate({ id: s.orderId, action: 'unassign' })}><Undo2 size={13} /> Take back</Button>
                        </>
                      )}
                      {s.deliveryStatus === 'picked_up' && <Button className="h-8 px-3 text-xs" onClick={() => (s.cashDue > 0 ? setCashFor(s) : act.mutate({ id: s.orderId, action: 'delivered' }))}><Check size={13} /> Delivered</Button>}
                    </span>
                  </div>
                ))}
              </div>
            );
          })}
          {d.active.length === 0 && <p className="py-6 text-center text-sm text-mute">No rider is out right now.</p>}
        </div>
        <p className="mt-4 flex gap-2 rounded-xl bg-warn/10 p-3 text-xs leading-relaxed"><Info size={14} className="mt-0.5 shrink-0" /><span>Live rider locations and the map arrive with the Team app, which sends each rider’s GPS. Until then, mark pick-up and delivery here when the rider calls in.</span></p>
      </Panel>
      {cashFor && <CashModal o={cashFor} busy={act.isPending} error={act.error} onClose={() => setCashFor(null)} onSave={(cash) => act.mutate({ id: cashFor.orderId, action: 'delivered', cash })} />}
    </div>
  );
}

function CashModal({ o, busy, error, onClose, onSave }: { o: DispatchOrder; busy: boolean; error: unknown; onClose: () => void; onSave: (paisa: number) => void }) {
  const [v, setV] = useState(toRupeeText(o.cashDue));
  const p = toPaisa(v);
  return (
    <Modal open onClose={onClose} title={`Delivered · ${o.number}`} width="max-w-sm">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (p !== null) onSave(p); }}>
        <p className="text-sm">Cash due: <b>{rs(o.cashDue)}</b></p>
        <Field label="Cash collected (Rs.)" hint={p !== null && p < o.cashDue ? 'Less than due: the order stays unpaid for a manager to follow up.' : undefined}>
          <input className="input" inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} autoFocus data-focus />
        </Field>
        <ErrorNote error={error} />
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={busy} disabled={p === null}>Confirm delivery</Button></div>
      </form>
    </Modal>
  );
}

function Riders({ riders, onChanged }: { riders: Rider[]; onChanged: () => void }) {
  const [editing, setEditing] = useState<Rider | null>(null);
  return (
    <>
      {riders.length === 0 && <Panel><p className="text-sm text-mute">No riders at this branch. Add staff with the Rider role under Staff and assign them to this branch.</p></Panel>}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {riders.map((r) => (
          <section key={r.id} className="card p-4">
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-full font-bold text-white" style={{ background: riderColor(riders, r.id) }}>{r.name.trim()[0]?.toUpperCase()}</span>
              <div className="min-w-0 flex-1"><b className="block truncate text-sm">{r.name}</b><span className="text-xs text-mute">{r.vehicle}{r.plate ? ` · ${r.plate}` : ''}</span></div>
              <Badge tone={STATUS_TONE[r.status]}>{r.status === 'delivering' ? 'Delivering' : r.status[0]!.toUpperCase() + r.status.slice(1)}</Badge>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-lg bg-bg py-2"><b className="block text-sm">{r.deliveredToday}</b>today</div>
              <div className="rounded-lg bg-bg py-2"><b className="block text-sm">{rs(r.cashToday)}</b>cash</div>
              <div className="rounded-lg bg-bg py-2"><b className="block text-sm">{r.inBag}</b>in bag</div>
            </div>
            <div className="mt-3 flex items-center justify-between text-xs text-mute">
              <span><Phone size={12} className="mr-1 inline" />{r.phone ?? 'No phone'}</span>
              <Button tone="ghost" className="h-8" onClick={() => setEditing(r)}><Bike size={13} /> Update</Button>
            </div>
          </section>
        ))}
      </div>
      {editing && <RiderEditor r={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged(); }} />}
    </>
  );
}

function RiderEditor({ r, onClose, onSaved }: { r: Rider; onClose: () => void; onSaved: () => void }) {
  const { branchId } = useSession();
  const [v, setV] = useState({ status: r.status, vehicle: r.vehicle, plate: r.plate ?? '', phone: r.phone ?? '' });
  const save = useMutation({
    mutationFn: async () =>
      ok(await api.PATCH('/branches/{id}/riders/{staffId}', { params: { path: { id: branchId, staffId: r.id } }, body: { status: v.status, vehicle: v.vehicle.trim() || 'Motorbike', plate: v.plate.trim() || null, phone: v.phone.trim() || null } })),
    onSuccess: onSaved,
  });
  return (
    <Modal open onClose={onClose} title={r.name} width="max-w-md">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Status">
          <Select className="input" value={v.status} onChange={(e) => setV({ ...v, status: e.target.value as Rider['status'] })}>
            <option value="available">Available</option>
            <option value="break">On a break</option>
            <option value="offline">Offline (not working)</option>
            {r.status === 'delivering' && <option value="delivering">Delivering</option>}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Vehicle"><input className="input" value={v.vehicle} maxLength={30} onChange={(e) => setV({ ...v, vehicle: e.target.value })} /></Field>
          <Field label="Number plate"><input className="input" value={v.plate} maxLength={15} onChange={(e) => setV({ ...v, plate: e.target.value })} /></Field>
        </div>
        <Field label="Mobile" hint="Shown to dispatchers so they can call the rider."><input className="input" value={v.phone} maxLength={16} onChange={(e) => setV({ ...v, phone: e.target.value })} /></Field>
        <ErrorNote error={save.error} />
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending}>Save</Button></div>
      </form>
    </Modal>
  );
}

function History({ d }: { d: Board }) {
  const [route, setRoute] = useState<{ id: string; number: string } | null>(null);
  return (
    <Panel title="Delivered today">
      {route && <OrderRoute id={route.id} number={route.number} onClose={() => setRoute(null)} />}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead><tr className="text-left text-xs uppercase tracking-wider text-mute"><th className="py-2">Order</th><th>Rider</th><th>Took</th><th>Cash</th><th>Delivered</th><th /></tr></thead>
          <tbody>
            {d.history.map((h) => (
              <tr key={h.orderId} className="border-t border-line">
                <td className="py-2.5 font-semibold">{h.number}</td>
                <td>{h.riderName ?? '—'}</td>
                <td>{h.minutes === null ? '—' : `${h.minutes} min`}</td>
                <td>{h.cashCollected === null ? 'Paid online' : rs(h.cashCollected)}</td>
                <td className="text-mute">{when(h.deliveredAt)}</td>
                <td className="text-right"><Button tone="quiet" className="!h-8 !px-3" onClick={() => setRoute({ id: h.orderId, number: h.number })}><MapPin size={14} /> Route</Button></td>
              </tr>
            ))}
            {d.history.length === 0 && <tr><td colSpan={6} className="py-6 text-center text-mute">No deliveries completed yet today.</td></tr>}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
