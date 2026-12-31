import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, CalendarPlus, Check, Clock, Phone, Plus, Settings2, Sparkles, UserPlus, Users, X } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, ErrorNote, Field, Modal, PageHead } from '@/components/ui';
import { api, type Booking, type Floor, type FloorTable, ok } from '@/lib/api';
import { useSession } from '@/lib/session';
import { DateInput, Select, TimeInput } from '@/components/pickers';

type Display = FloorTable['display'];
const STYLE: Record<Display, { label: string; tile: string; dot: string }> = {
  free: { label: 'Free', tile: 'border-ok/50 bg-ok/10', dot: 'bg-ok' },
  occupied: { label: 'Occupied', tile: 'border-caramel/60 bg-caramel/15', dot: 'bg-caramel' },
  reserved: { label: 'Reserved', tile: 'border-warn/70 bg-warn/15', dot: 'bg-warn' },
  cleaning: { label: 'Cleaning', tile: 'border-line bg-line/40', dot: 'bg-mute' },
  blocked: { label: 'Blocked', tile: 'border-line bg-line/60 opacity-60', dot: 'bg-ink/40' },
};
const ZONES = ['Indoor', 'Outdoor', 'Window', 'Terrace', 'Private'] as const;
const mins = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Karachi' });
const todayLocal = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());

/** Tables & bookings: live floor, phone bookings and the walk-in waitlist, as in the approved design. */
export function TablesPage() {
  const { branchId, branches, can } = useSession();
  const qc = useQueryClient();
  const [date, setDate] = useState(todayLocal());
  const [sel, setSel] = useState<string | null>(null);
  const [setup, setSetup] = useState(false);
  const q = useQuery({
    queryKey: ['floor', branchId, date],
    refetchInterval: 20_000,
    queryFn: async () => ok(await api.GET('/branches/{id}/floor', { params: { path: { id: branchId }, query: { date } } })),
  });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['floor', branchId] });
  const f = q.data;
  const t = f?.tables.find((x) => x.id === sel);
  const branch = branches.find((b) => b.id === branchId);
  return (
    <>
      <PageHead title="Tables & bookings" sub={`Live floor, bookings, walk-ins and waitlist · ${branch?.name ?? ''}. Click a table to seat, clear or check a booking.`}>
        {can('branches.ops.update') && <Button tone="ghost" className="h-11" onClick={() => setSetup(true)}><Settings2 size={16} /> Set up tables</Button>}
      </PageHead>
      <ErrorNote error={q.error} />
      {f && (
        <div className="grid gap-4 xl:grid-cols-[1.25fr_1fr]">
          <section className="card p-5">
            <div className="mb-4 grid grid-cols-4 gap-2 text-center">
              {([['Free', f.summary.free, 'text-ok'], ['Occupied', f.summary.occupied, 'text-caramel'], ['Reserved', f.summary.reserved, 'text-warn'], ['Cleaning', f.summary.cleaning, 'text-mute']] as const).map(([l, v, c]) => (
                <div key={l} className="rounded-2xl border border-line py-2"><div className={`serif text-2xl ${c}`}>{v}</div><div className="text-xs text-mute">{l}</div></div>
              ))}
            </div>
            {f.tables.filter((x) => x.active).length === 0 ? (
              <p className="rounded-xl bg-line/40 p-6 text-center text-sm text-mute">No tables yet. {can('branches.ops.update') ? 'Use “Set up tables” to add them.' : 'Ask a manager to add them.'}</p>
            ) : (
              ZONES.filter((z) => f.tables.some((x) => x.active && x.zone === z)).map((z) => (
                <div key={z} className="mb-4">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-mute">{z}</p>
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                    {f.tables.filter((x) => x.active && x.zone === z).map((x) => (
                      <button key={x.id} type="button" onClick={() => setSel(x.id === sel ? null : x.id)} className={`rounded-2xl border-2 p-3 text-left transition ${STYLE[x.display].tile} ${sel === x.id ? 'ring-2 ring-ink/50' : ''}`} aria-pressed={sel === x.id}>
                        <b className="block text-lg leading-none">{x.name}</b>
                        <span className="mt-1 flex items-center gap-1 text-[11px] text-mute"><Users size={11} />{x.state === 'occupied' ? `${x.partySize}/${x.seats}` : x.seats}</span>
                        <span className="mt-1 block truncate text-[11px] font-semibold">
                          {x.display === 'occupied' ? `${mins(x.stateSince)} min` : x.display === 'reserved' && x.nextReservation ? time(x.nextReservation.startsAt) : STYLE[x.display].label}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ))
            )}
            <div className="mt-2 flex flex-wrap items-center justify-between gap-3 text-xs text-mute">
              <span className="flex flex-wrap gap-3">{(Object.keys(STYLE) as Display[]).map((k) => <span key={k} className="flex items-center gap-1.5"><span className={`size-2.5 rounded-full ${STYLE[k].dot}`} />{STYLE[k].label}</span>)}</span>
              <span>{f.summary.seatsInUsePct}% of seats in use</span>
            </div>
            {t && <TablePanel key={t.id} t={t} floor={f} onDone={refresh} />}
          </section>
          <Bookings floor={f} date={date} setDate={setDate} onChanged={refresh} onPickTable={setSel} />
        </div>
      )}
      {setup && f && <TableSetup tables={f.tables} onClose={() => setSetup(false)} onChanged={refresh} />}
    </>
  );
}

function TablePanel({ t, floor, onDone }: { t: FloorTable; floor: Floor; onDone: () => void }) {
  const [party, setParty] = useState(Math.min(2, t.seats));
  const act = useMutation({
    mutationFn: async (body: { action: 'seat' | 'clear' | 'ready' | 'block'; partySize?: number; reservationId?: string; waitlistId?: string }) =>
      ok(await api.POST('/tables/{id}/action', { params: { path: { id: t.id } }, body })),
    onSuccess: onDone,
  });
  const fits = floor.waitlist.filter((w) => w.partySize <= t.seats).slice(0, 2);
  const r = t.nextReservation;
  return (
    <div className="mt-4 rounded-2xl border border-line p-4">
      <div className="mb-3 flex items-center gap-3">
        <h3 className="serif text-xl">Table {t.name}</h3>
        <Badge tone={t.display === 'free' ? 'ok' : t.display === 'reserved' ? 'warn' : 'mute'}>{STYLE[t.display].label}</Badge>
        <span className="text-xs text-mute">{t.seats} seats · {t.zone}</span>
      </div>
      {t.state === 'occupied' && (
        <p className="mb-3 rounded-xl border border-line p-3 text-sm"><b>{t.guest}</b> · {t.partySize} people<span className="mt-1 flex items-center gap-1 text-xs text-mute"><Clock size={12} />Seated {mins(t.stateSince)} min ago{mins(t.stateSince) > 90 && <Badge tone="warn">Long stay</Badge>}</span></p>
      )}
      {t.display === 'reserved' && r && (
        <p className="mb-3 rounded-xl border border-warn/50 bg-warn/10 p-3 text-sm"><b>{r.name}</b> · {r.partySize} people at {time(r.startsAt)}{r.lateMinutes > 0 && <span className="block text-xs text-bad">{r.lateMinutes} min late · held 15 minutes</span>}</p>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        {t.display === 'reserved' && r && (
          <>
            <Button busy={act.isPending} onClick={() => act.mutate({ action: 'seat', reservationId: r.id })}><Check size={15} /> Guests arrived</Button>
            <NoShow id={r.id} onDone={onDone} />
          </>
        )}
        {t.state === 'free' && (
          <>
            <div className="flex items-center justify-between rounded-xl border border-line px-3 py-2 text-sm sm:col-span-2">
              <span>Walk-in party</span>
              <span className="flex items-center gap-2">
                <button type="button" aria-label="Fewer guests" className="grid size-8 place-items-center rounded-full border border-line" onClick={() => setParty((p) => Math.max(1, p - 1))}>−</button>
                <b className="w-6 text-center">{party}</b>
                <button type="button" aria-label="More guests" className="grid size-8 place-items-center rounded-full border border-line" onClick={() => setParty((p) => Math.min(t.seats + 2, p + 1))}>+</button>
              </span>
            </div>
            <Button className="sm:col-span-2" busy={act.isPending} onClick={() => act.mutate({ action: 'seat', partySize: party })}><UserPlus size={15} /> Seat walk-in</Button>
            {fits.map((w) => <Button key={w.id} tone="ghost" className="sm:col-span-2" onClick={() => act.mutate({ action: 'seat', waitlistId: w.id })}>Seat {w.name} ({w.partySize}) from waitlist</Button>)}
            {t.display === 'free' && <Button tone="quiet" className="sm:col-span-2" onClick={() => act.mutate({ action: 'block' })}><Ban size={15} /> Block table</Button>}
          </>
        )}
        {t.state === 'occupied' && <Button className="sm:col-span-2" busy={act.isPending} onClick={() => act.mutate({ action: 'clear' })}><Sparkles size={15} /> Guests left · clear table</Button>}
        {(t.state === 'cleaning' || t.state === 'blocked') && <Button className="sm:col-span-2" busy={act.isPending} onClick={() => act.mutate({ action: 'ready' })}><Check size={15} /> {t.state === 'cleaning' ? 'Clean · ready for guests' : 'Unblock'}</Button>}
      </div>
      <div className="mt-3"><ErrorNote error={act.error} /></div>
    </div>
  );
}

function NoShow({ id, onDone }: { id: string; onDone: () => void }) {
  const m = useMutation({ mutationFn: async () => ok(await api.PATCH('/reservations/{id}', { params: { path: { id } }, body: { status: 'no_show' } })), onSuccess: onDone });
  return <Button tone="ghost" busy={m.isPending} onClick={() => m.mutate()}><X size={15} /> No-show</Button>;
}

function Bookings({ floor, date, setDate, onChanged, onPickTable }: { floor: Floor; date: string; setDate: (d: string) => void; onChanged: () => void; onPickTable: (id: string) => void }) {
  const { branchId, can } = useSession();
  const [tab, setTab] = useState<'res' | 'wait'>('res');
  const [booking, setBooking] = useState(false);
  const [wf, setWf] = useState({ name: '', phone: '', party: 2 });
  const [err, setErr] = useState<unknown>(null);
  const add = useMutation({
    mutationFn: async () => ok(await api.POST('/branches/{id}/waitlist', { params: { path: { id: branchId } }, body: { name: wf.name.trim(), partySize: wf.party, ...(wf.phone.trim() ? { phone: wf.phone.trim() } : {}) } })),
    onSuccess: () => { setWf({ name: '', phone: '', party: 2 }); setErr(null); onChanged(); },
    onError: setErr,
  });
  const left = useMutation({ mutationFn: async (id: string) => ok(await api.POST('/waitlist/{id}/left', { params: { path: { id } } })), onSuccess: onChanged, onError: setErr });
  const seat = useMutation({
    mutationFn: async (r: Booking) => ok(await api.POST('/tables/{id}/action', { params: { path: { id: r.tableId! } }, body: { action: 'seat', reservationId: r.id } })),
    onSuccess: onChanged,
    onError: setErr,
  });
  const status = useMutation({
    mutationFn: async ({ id, s }: { id: string; s: 'no_show' | 'cancelled' }) => ok(await api.PATCH('/reservations/{id}', { params: { path: { id } }, body: { status: s } })),
    onSuccess: onChanged,
    onError: setErr,
  });
  const booked = floor.reservations.filter((r) => r.status === 'booked').length;
  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-full bg-line/50 p-1" role="tablist">
          {([['res', `Reservations (${booked})`], ['wait', `Waitlist (${floor.waitlist.length})`]] as const).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`h-8 rounded-full px-3.5 text-xs font-semibold ${tab === k ? 'bg-panel shadow-soft' : 'text-mute'}`}>{l}</button>
          ))}
        </div>
        {tab === 'res' && (
          <span className="flex items-center gap-2">
            <DateInput className="input h-9 w-40" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Date" />
            {can('reservations.manage') && <Button tone="ghost" className="h-9" onClick={() => setBooking(true)}><CalendarPlus size={14} /> Phone booking</Button>}
          </span>
        )}
      </div>
      <div className="mt-3"><ErrorNote error={err} /></div>
      {tab === 'res' ? (
        <ul className="mt-3 space-y-2">
          {floor.reservations.map((r) => {
            const late = r.status === 'booked' && r.lateMinutes > 0;
            return (
              <li key={r.id} className={`flex items-center gap-3 rounded-2xl border p-3 ${late ? 'border-bad/50 bg-bad/5' : 'border-line'} ${r.status !== 'booked' ? 'opacity-60' : ''}`}>
                <div className="w-16 text-center"><div className="serif text-lg leading-none">{time(r.startsAt)}</div></div>
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => r.tableId && onPickTable(r.tableId)}>
                  <b className="block truncate text-sm">{r.name} · {r.partySize}p{r.tableName ? ` · ${r.tableName}` : ''}</b>
                  <span className="block truncate text-xs text-mute">
                    {r.phone && <><Phone size={11} className="mr-1 inline" />{r.phone} · </>}
                    {r.status === 'booked' ? (late ? `${r.lateMinutes} min late` : 'Booked') : r.status.replace('_', '-')}
                    {r.note ? ` · ${r.note}` : ''}
                  </span>
                </button>
                {r.status === 'booked' && (
                  <span className="flex gap-1.5">
                    {r.tableId && <button type="button" aria-label="Seat" title="Guests arrived" onClick={() => seat.mutate(r)} className="grid size-9 place-items-center rounded-full bg-ok text-white"><Check size={15} /></button>}
                    <button type="button" aria-label="No-show" title="No-show" onClick={() => status.mutate({ id: r.id, s: 'no_show' })} className="grid size-9 place-items-center rounded-full border border-line"><X size={15} /></button>
                    <button type="button" aria-label="Cancel booking" title="Cancel booking" onClick={() => confirm(`Cancel ${r.name}'s booking?`) && status.mutate({ id: r.id, s: 'cancelled' })} className="grid size-9 place-items-center rounded-full border border-line text-bad"><Ban size={14} /></button>
                  </span>
                )}
              </li>
            );
          })}
          {floor.reservations.length === 0 && <li className="py-6 text-center text-sm text-mute">No bookings for this day.</li>}
        </ul>
      ) : (
        <div className="mt-3 space-y-2">
          {floor.waitlist.map((w) => (
            <div key={w.id} className="flex items-center gap-3 rounded-2xl border border-line p-3">
              <Users size={18} className="text-caramel" />
              <span className="flex-1 text-sm">
                <b>{w.name}</b> · {w.partySize}p
                <span className="block text-xs text-mute">Waiting {mins(w.createdAt)} min · quoted ~{w.quotedMin} min{w.phone ? ` · ${w.phone}` : ''}</span>
              </span>
              {w.fitsTableId && <Button className="h-9" onClick={() => onPickTable(w.fitsTableId!)}>Table free</Button>}
              <button type="button" aria-label="Left" title="Left without a table" onClick={() => left.mutate(w.id)} className="grid size-9 place-items-center rounded-full border border-line"><X size={15} /></button>
            </div>
          ))}
          <form className="space-y-2 rounded-2xl border border-dashed border-line p-3" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <input className="input h-10" placeholder="Name" value={wf.name} onChange={(e) => setWf({ ...wf, name: e.target.value })} maxLength={60} aria-label="Waitlist name" />
              <input className="input h-10 w-20" type="number" min={1} max={40} value={wf.party} onChange={(e) => setWf({ ...wf, party: Math.max(1, Math.min(40, Number(e.target.value) || 1)) })} aria-label="Party size" />
            </div>
            <input className="input h-10" placeholder="Mobile (optional)" value={wf.phone} onChange={(e) => setWf({ ...wf, phone: e.target.value })} maxLength={16} aria-label="Waitlist mobile" />
            <Button type="submit" className="w-full" busy={add.isPending} disabled={!wf.name.trim()}><UserPlus size={14} /> Add to waitlist</Button>
          </form>
        </div>
      )}
      {booking && <PhoneBooking date={date} tables={floor.tables} onClose={() => setBooking(false)} onSaved={() => { setBooking(false); onChanged(); }} />}
    </section>
  );
}

function PhoneBooking({ date, tables, onClose, onSaved }: { date: string; tables: FloorTable[]; onClose: () => void; onSaved: () => void }) {
  const { branchId } = useSession();
  const [v, setV] = useState({ name: '', phone: '', party: 2, date, time: '20:00', tableId: '', note: '' });
  const save = useMutation({
    mutationFn: async () =>
      ok(
        await api.POST('/branches/{id}/reservations', {
          params: { path: { id: branchId } },
          body: {
            name: v.name.trim(),
            partySize: v.party,
            date: v.date,
            time: v.time,
            ...(v.phone.trim() ? { phone: v.phone.trim() } : {}),
            ...(v.tableId ? { tableId: v.tableId } : {}),
            ...(v.note.trim() ? { note: v.note.trim() } : {}),
          },
        }),
      ),
    onSuccess: onSaved,
  });
  return (
    <Modal open onClose={onClose} title="Phone booking">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Name"><input className="input" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} maxLength={60} required /></Field>
        <Field label="Mobile" hint="Optional, e.g. 0300 1234567"><input className="input" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} maxLength={16} /></Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Date"><DateInput className="input" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} required /></Field>
          <Field label="Time"><TimeInput className="input" value={v.time} onChange={(e) => setV({ ...v, time: e.target.value })} required /></Field>
          <Field label="Guests"><input type="number" min={1} max={40} className="input" value={v.party} onChange={(e) => setV({ ...v, party: Math.max(1, Math.min(40, Number(e.target.value) || 1)) })} /></Field>
        </div>
        <Field label="Table" hint="Leave on Best fit to pick the smallest free table.">
          <Select className="input" value={v.tableId} onChange={(e) => setV({ ...v, tableId: e.target.value })}>
            <option value="">Best fit</option>
            {tables.filter((t) => t.active && t.seats >= v.party).map((t) => <option key={t.id} value={t.id}>{t.name} · {t.seats} seats · {t.zone}</option>)}
          </Select>
        </Field>
        <Field label="Note"><input className="input" value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} maxLength={200} placeholder="Birthday, high chair…" /></Field>
        <ErrorNote error={save.error} />
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending} disabled={!v.name.trim()}>Book</Button></div>
      </form>
    </Modal>
  );
}

function TableSetup({ tables, onClose, onChanged }: { tables: FloorTable[]; onClose: () => void; onChanged: () => void }) {
  const { branchId } = useSession();
  const [n, setN] = useState({ name: '', seats: 2, zone: 'Indoor' as (typeof ZONES)[number] });
  const [err, setErr] = useState<unknown>(null);
  const add = useMutation({
    mutationFn: async () => ok(await api.POST('/branches/{id}/tables', { params: { path: { id: branchId } }, body: { name: n.name.trim(), seats: n.seats, zone: n.zone } })),
    onSuccess: () => { setN({ ...n, name: '' }); setErr(null); onChanged(); },
    onError: setErr,
  });
  const patch = useMutation({
    mutationFn: async ({ id, body }: { id: string; body: { seats?: number; zone?: (typeof ZONES)[number]; active?: boolean } }) => ok(await api.PATCH('/tables/{id}', { params: { path: { id } }, body })),
    onSuccess: () => { setErr(null); onChanged(); },
    onError: setErr,
  });
  return (
    <Modal open onClose={onClose} title="Set up tables" width="max-w-2xl">
      <form className="mb-4 grid grid-cols-[1fr_90px_140px_auto] items-end gap-2" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
        <Field label="Name"><input className="input" placeholder="T7" value={n.name} onChange={(e) => setN({ ...n, name: e.target.value })} maxLength={12} /></Field>
        <Field label="Seats"><input type="number" min={1} max={30} className="input" value={n.seats} onChange={(e) => setN({ ...n, seats: Math.max(1, Math.min(30, Number(e.target.value) || 1)) })} /></Field>
        <Field label="Area"><Select className="input" value={n.zone} onChange={(e) => setN({ ...n, zone: e.target.value as (typeof ZONES)[number] })}>{ZONES.map((z) => <option key={z}>{z}</option>)}</Select></Field>
        <Button type="submit" busy={add.isPending} disabled={!n.name.trim()}><Plus size={15} /> Add</Button>
      </form>
      <ErrorNote error={err} />
      <ul className="mt-3 max-h-[50vh] divide-y divide-line overflow-auto">
        {tables.map((t) => (
          <li key={t.id} className={`flex items-center gap-3 py-2 text-sm ${t.active ? '' : 'opacity-50'}`}>
            <b className="w-16">{t.name}</b>
            <input type="number" min={1} max={30} defaultValue={t.seats} className="input h-9 w-20" aria-label={`${t.name} seats`} onBlur={(e) => Number(e.target.value) !== t.seats && patch.mutate({ id: t.id, body: { seats: Math.max(1, Math.min(30, Number(e.target.value) || t.seats)) } })} />
            <Select className="input h-9 w-36" defaultValue={t.zone} aria-label={`${t.name} area`} onChange={(e) => patch.mutate({ id: t.id, body: { zone: e.target.value as (typeof ZONES)[number] } })}>{ZONES.map((z) => <option key={z}>{z}</option>)}</Select>
            <span className="flex-1" />
            <Button tone="quiet" className="h-9" onClick={() => patch.mutate({ id: t.id, body: { active: !t.active } })}>{t.active ? 'Retire' : 'Bring back'}</Button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
