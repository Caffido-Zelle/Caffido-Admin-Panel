import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Coffee, Copy, Download, LogIn, LogOut, Pencil, Plus } from 'lucide-react';
import { Fragment, useState } from 'react';
import { Kpi, Panel } from '@/components/kit';
import { Badge, Button, ErrorNote, Field, Modal, Toggle } from '@/components/ui';
import { api, ok } from '@/lib/api';
import { useSession } from '@/lib/session';
import { DateInput, DateTimeInput, Select, TimeInput } from '@/components/pickers';

const TZ = 'Asia/Karachi';
const todayLocal = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
const tm = (iso: string) => new Date(iso).toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit', timeZone: TZ });
const hm = (min: number) => `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}m`;
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const dayLabel = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const hhmm12 = (t: string) => { const [h, m] = t.split(':').map(Number) as [number, number]; return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, '0')}` : ''}${h < 12 ? 'am' : 'pm'}`; };
/** A Karachi local "YYYY-MM-DDTHH:mm" (from an input) as an ISO time. */
const fromLocal = (v: string) => `${v}:00+05:00`;
const toLocalInput = (iso: string) => new Date(new Date(iso).getTime() + 5 * 3600_000).toISOString().slice(0, 16);

const STATUS: Record<string, { t: string; tone: 'ok' | 'warn' | 'bad' | 'mute' | 'acc' }> = {
  present: { t: 'Present', tone: 'ok' },
  late: { t: 'Late', tone: 'warn' },
  on_break: { t: 'On break', tone: 'acc' },
  done: { t: 'Done', tone: 'mute' },
  not_in: { t: 'Not in', tone: 'bad' },
  on_leave: { t: 'On leave', tone: 'acc' },
  off: { t: 'Off', tone: 'mute' },
};

// ---------------------------------------------------------------- Attendance

export function AttendanceTab() {
  const { branchId, can } = useSession();
  const qc = useQueryClient();
  const [date, setDate] = useState(todayLocal());
  const [fix, setFix] = useState<{ id: string; name: string; clockIn: string; clockOut: string | null; breakMin: number } | null>(null);
  const [sheet, setSheet] = useState(false);
  const q = useQuery({ queryKey: ['attendance', branchId, date], refetchInterval: 60_000, queryFn: async () => ok(await api.GET('/branches/{id}/attendance', { params: { path: { id: branchId }, query: { date } } })) });
  const clock = useMutation({
    mutationFn: async (b: { staffId: string; action: 'in' | 'out' | 'break_start' | 'break_end' }) => ok(await api.POST('/branches/{id}/attendance', { params: { path: { id: branchId } }, body: b })),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['attendance'] }),
  });
  const manage = can('attendance.manage');
  const isToday = date === todayLocal();
  const d = q.data;
  return (
    <>
      {d && (
        <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Kpi label="On shift now" value={String(d.summary.onNow)} />
          <Kpi label={d.summary.rostered ? 'Clocked in / on the rota' : 'Clocked in'} value={d.summary.rostered ? `${d.summary.present} / ${d.summary.rostered}` : String(d.summary.present)} />
          <Kpi label="Late" value={String(d.summary.late)} />
          <Kpi label="Leave waiting for a decision" value={String(d.summary.pendingLeave)} />
        </div>
      )}
      <Panel
        title={isToday ? 'Today' : dayLabel(date)}
        right={
          <span className="flex items-center gap-2">
            <button type="button" aria-label="Previous day" className="grid size-9 place-items-center rounded-full border border-line" onClick={() => setDate(addDays(date, -1))}><ChevronLeft size={15} /></button>
            <DateInput className="input h-9 w-40" value={date} max={todayLocal()} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Day" />
            <button type="button" aria-label="Next day" disabled={isToday} className="grid size-9 place-items-center rounded-full border border-line disabled:opacity-30" onClick={() => setDate(addDays(date, 1))}><ChevronRight size={15} /></button>
            <Button tone="ghost" className="h-9" onClick={() => setSheet(true)}>Timesheet</Button>
          </span>
        }
      >
        <ErrorNote error={q.error ?? clock.error} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead><tr className="text-left text-xs uppercase tracking-wider text-mute"><th className="py-2">Person</th><th>Role</th><th>Shift</th><th>In</th><th>Out</th><th>Worked</th><th>Status</th>{manage && <th className="text-right">Record</th>}</tr></thead>
            <tbody>
              {d?.rows.map((r) => {
                const rec = r.record;
                return (
                  <tr key={r.staffId} className="border-t border-line">
                    <td className="py-2.5"><span className="flex items-center gap-2.5"><span className="grid size-8 place-items-center rounded-full bg-acc text-xs font-bold text-onacc">{r.name.trim()[0]?.toUpperCase()}</span><b className="font-medium">{r.name}</b></span></td>
                    <td className="text-mute">{r.role}</td>
                    <td className="text-mute">{r.shift ? `${hhmm12(r.shift.start)}–${hhmm12(r.shift.end)}` : '—'}</td>
                    <td>{rec ? tm(rec.clockIn) : '—'}</td>
                    <td>{rec?.clockOut ? tm(rec.clockOut) : rec ? 'on shift' : '—'}</td>
                    <td className="tabular-nums">{rec ? hm(r.workedMin) : '—'}{rec && rec.breakMin > 0 && <span className="text-xs text-mute"> · {rec.breakMin}m break</span>}</td>
                    <td><Badge tone={STATUS[r.status]!.tone}>{STATUS[r.status]!.t}</Badge>{rec?.note && <span className="ml-1 text-xs text-mute" title={rec.note}>✎</span>}</td>
                    {manage && (
                      <td className="text-right">
                        <span className="inline-flex gap-1.5">
                          {isToday && !rec && r.status !== 'on_leave' && <Button className="h-8 px-3 text-xs" onClick={() => clock.mutate({ staffId: r.staffId, action: 'in' })}><LogIn size={13} /> Clock in</Button>}
                          {isToday && rec && !rec.clockOut && (
                            <>
                              <Button tone="ghost" className="h-8 px-3 text-xs" onClick={() => clock.mutate({ staffId: r.staffId, action: rec.onBreak ? 'break_end' : 'break_start' })}><Coffee size={13} /> {rec.onBreak ? 'End break' : 'Break'}</Button>
                              <Button className="h-8 px-3 text-xs" onClick={() => clock.mutate({ staffId: r.staffId, action: 'out' })}><LogOut size={13} /> Clock out</Button>
                            </>
                          )}
                          {rec && <button type="button" aria-label={`Correct ${r.name}`} title="Correct times" className="grid size-8 place-items-center rounded-full border border-line" onClick={() => setFix({ id: rec.id, name: r.name, clockIn: rec.clockIn, clockOut: rec.clockOut, breakMin: rec.breakMin })}><Pencil size={13} /></button>}
                        </span>
                      </td>
                    )}
                  </tr>
                );
              })}
              {d?.rows.length === 0 && <tr><td colSpan={8} className="py-8 text-center text-mute">No one is assigned to this branch yet.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-mute">Late means more than the grace time (Settings → General) after the rota start. With the Team app, staff clock in themselves inside the branch zone (and with a selfie if turned on in Settings → Security).</p>
      </Panel>
      {fix && <FixModal rec={fix} onClose={() => setFix(null)} onSaved={() => { setFix(null); void qc.invalidateQueries({ queryKey: ['attendance'] }); }} />}
      {sheet && <TimesheetModal onClose={() => setSheet(false)} />}
    </>
  );
}

function FixModal({ rec, onClose, onSaved }: { rec: { id: string; name: string; clockIn: string; clockOut: string | null; breakMin: number }; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState({ clockIn: toLocalInput(rec.clockIn), clockOut: rec.clockOut ? toLocalInput(rec.clockOut) : '', breakMin: String(rec.breakMin), reason: '' });
  const save = useMutation({
    mutationFn: async () => ok(await api.PATCH('/attendance/{id}', { params: { path: { id: rec.id } }, body: { clockIn: fromLocal(v.clockIn), clockOut: v.clockOut ? fromLocal(v.clockOut) : null, breakMin: Math.max(0, Number(v.breakMin) || 0), reason: v.reason.trim() } })),
    onSuccess: onSaved,
  });
  return (
    <Modal open onClose={onClose} title={`Correct · ${rec.name}`} width="max-w-md">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Clock in"><DateTimeInput className="input" value={v.clockIn} onChange={(e) => setV({ ...v, clockIn: e.target.value })} required /></Field>
          <Field label="Clock out"><DateTimeInput className="input" value={v.clockOut} onChange={(e) => setV({ ...v, clockOut: e.target.value })} /></Field>
        </div>
        <Field label="Break (minutes)"><input className="input" inputMode="numeric" value={v.breakMin} onChange={(e) => setV({ ...v, breakMin: e.target.value })} /></Field>
        <Field label="Reason" hint="Kept with the record and in the audit log."><input className="input" value={v.reason} maxLength={200} onChange={(e) => setV({ ...v, reason: e.target.value })} placeholder="Forgot to clock out" required /></Field>
        <ErrorNote error={save.error} />
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending} disabled={v.reason.trim().length < 3}>Save</Button></div>
      </form>
    </Modal>
  );
}

function TimesheetModal({ onClose }: { onClose: () => void }) {
  const { branchId } = useSession();
  const [week, setWeek] = useState(todayLocal());
  const q = useQuery({ queryKey: ['timesheet', branchId, week], queryFn: async () => ok(await api.GET('/branches/{id}/timesheet', { params: { path: { id: branchId }, query: { week } } })) });
  const t = q.data;
  const exportCsv = () => {
    if (!t) return;
    const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s.replace(/^[=+\-@]/, "'$&"));
    const lines = [['Name', 'Role', ...t.days, 'Total hours', 'Late days'].join(','), ...t.rows.map((r) => [esc(r.name), esc(r.role), ...r.minutes.map((m) => (m / 60).toFixed(2)), (r.totalMin / 60).toFixed(2), r.lateDays].join(','))];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8' }));
    a.download = `timesheet-${t.week}.csv`;
    a.click();
  };
  return (
    <Modal open onClose={onClose} title="Timesheet" width="max-w-4xl">
      <div className="mb-3 flex items-center gap-2">
        <button type="button" aria-label="Previous week" className="grid size-9 place-items-center rounded-full border border-line" onClick={() => t && setWeek(addDays(t.week, -7))}><ChevronLeft size={15} /></button>
        <b className="text-sm">{t ? `Week of ${dayLabel(t.week)}` : '…'}</b>
        <button type="button" aria-label="Next week" className="grid size-9 place-items-center rounded-full border border-line" onClick={() => t && setWeek(addDays(t.week, 7))}><ChevronRight size={15} /></button>
        <span className="flex-1" />
        <Button tone="ghost" className="h-9" disabled={!t} onClick={exportCsv}><Download size={14} /> Export CSV</Button>
      </div>
      <ErrorNote error={q.error} />
      {t && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead><tr className="text-left text-xs text-mute"><th className="py-2">Person</th>{t.days.map((d) => <th key={d}>{dayLabel(d).split(' ')[0]}</th>)}<th>Total</th><th>Late</th></tr></thead>
            <tbody>
              {t.rows.map((r) => (
                <tr key={r.staffId} className="border-t border-line">
                  <td className="py-2 font-medium">{r.name}</td>
                  {r.minutes.map((m, i) => <td key={i} className={m ? '' : 'text-mute'}>{m ? hm(m) : '—'}</td>)}
                  <td className="font-semibold">{hm(r.totalMin)}</td>
                  <td>{r.lateDays || '—'}{r.openRecords > 0 && <Badge tone="warn">open</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------- Leave

const KIND = { annual: 'Annual', sick: 'Sick', casual: 'Casual', unpaid: 'Unpaid' } as const;
export function LeaveTab() {
  const { branchId, can } = useSession();
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const q = useQuery({ queryKey: ['leave', branchId], queryFn: async () => ok(await api.GET('/branches/{id}/leave', { params: { path: { id: branchId } } })) });
  const decide = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: 'approved' | 'rejected' | 'cancelled' }) => ok(await api.PATCH('/leave/{id}', { params: { path: { id } }, body: { status } })),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['leave'] }); void qc.invalidateQueries({ queryKey: ['attendance'] }); void qc.invalidateQueries({ queryKey: ['rota'] }); },
  });
  const manage = can('attendance.manage');
  return (
    <Panel title="Leave requests" right={manage ? <Button onClick={() => setAdding(true)}><Plus size={15} /> Record leave</Button> : undefined}>
      <ErrorNote error={q.error ?? decide.error} />
      <table className="w-full text-sm">
        <thead><tr className="text-left text-xs uppercase tracking-wider text-mute"><th className="py-2">Person</th><th>Dates</th><th>Type</th><th>Reason</th><th>Status</th><th /></tr></thead>
        <tbody>
          {q.data?.map((l) => (
            <tr key={l.id} className="border-t border-line">
              <td className="py-2.5 font-medium">{l.name}</td>
              <td>{dayLabel(l.from)}{l.to !== l.from && ` → ${dayLabel(l.to)}`} <span className="text-xs text-mute">({l.days} day{l.days > 1 ? 's' : ''})</span></td>
              <td>{KIND[l.kind]}</td>
              <td className="text-mute">{l.reason ?? '—'}</td>
              <td><Badge tone={l.status === 'approved' ? 'ok' : l.status === 'pending' ? 'warn' : 'mute'}>{l.status[0]!.toUpperCase() + l.status.slice(1)}</Badge>{l.decidedBy && <span className="block text-xs text-mute">by {l.decidedBy}</span>}</td>
              <td className="text-right">
                {manage && l.status === 'pending' && (
                  <span className="inline-flex gap-2"><Button className="h-8 px-3 text-xs" onClick={() => decide.mutate({ id: l.id, status: 'approved' })}>Approve</Button><Button tone="ghost" className="h-8 px-3 text-xs" onClick={() => decide.mutate({ id: l.id, status: 'rejected' })}>Reject</Button></span>
                )}
                {manage && l.status === 'approved' && l.to >= todayLocal() && <Button tone="quiet" className="h-8 px-3 text-xs" onClick={() => confirm('Cancel this leave?') && decide.mutate({ id: l.id, status: 'cancelled' })}>Cancel</Button>}
              </td>
            </tr>
          ))}
          {q.data?.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-mute">No leave requests.</td></tr>}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-mute">Approving leave clears that person’s shifts on those days. With the Team app, staff will send requests themselves.</p>
      {adding && <NewLeave onClose={() => setAdding(false)} onSaved={() => { setAdding(false); void qc.invalidateQueries({ queryKey: ['leave'] }); }} />}
    </Panel>
  );
}

function NewLeave({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { branchId } = useSession();
  const people = useQuery({ queryKey: ['rota', branchId, 'people'], queryFn: async () => ok(await api.GET('/branches/{id}/shifts', { params: { path: { id: branchId } } })) });
  const [v, setV] = useState({ staffId: '', from: todayLocal(), to: todayLocal(), kind: 'annual' as keyof typeof KIND, reason: '' });
  const save = useMutation({
    mutationFn: async () => ok(await api.POST('/branches/{id}/leave', { params: { path: { id: branchId } }, body: { staffId: v.staffId, from: v.from, to: v.to, kind: v.kind, ...(v.reason.trim() ? { reason: v.reason.trim() } : {}) } })),
    onSuccess: onSaved,
  });
  return (
    <Modal open onClose={onClose} title="Record leave" width="max-w-md">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Person"><Select className="input" value={v.staffId} onChange={(e) => setV({ ...v, staffId: e.target.value })} required><option value="">Choose…</option>{people.data?.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="First day"><DateInput className="input" value={v.from} onChange={(e) => setV({ ...v, from: e.target.value, to: e.target.value > v.to ? e.target.value : v.to })} /></Field>
          <Field label="Last day"><DateInput className="input" value={v.to} min={v.from} onChange={(e) => setV({ ...v, to: e.target.value })} /></Field>
        </div>
        <Field label="Type"><Select className="input" value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value as keyof typeof KIND })}>{Object.entries(KIND).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></Field>
        <Field label="Reason"><input className="input" value={v.reason} maxLength={200} onChange={(e) => setV({ ...v, reason: e.target.value })} /></Field>
        <ErrorNote error={save.error} />
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending} disabled={!v.staffId}>Save as pending</Button></div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------- Shifts

export function ShiftsTab() {
  const { branchId, can } = useSession();
  const qc = useQueryClient();
  const [week, setWeek] = useState(todayLocal());
  const [edit, setEdit] = useState<{ staffId: string; name: string; date: string; start: string; end: string; has: boolean } | null>(null);
  const q = useQuery({ queryKey: ['rota', branchId, week], queryFn: async () => ok(await api.GET('/branches/{id}/shifts', { params: { path: { id: branchId }, query: { week } } })) });
  const copy = useMutation({
    mutationFn: async () => ok(await api.POST('/branches/{id}/shifts/copy', { params: { path: { id: branchId } }, body: { from: addDays(q.data!.week, -7), to: q.data!.week } })),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['rota'] }),
  });
  const manage = can('attendance.manage');
  const r = q.data;
  return (
    <Panel
      title={r ? `Week of ${dayLabel(r.week)}` : 'Rota'}
      right={
        <span className="flex items-center gap-2">
          <button type="button" aria-label="Previous week" className="grid size-9 place-items-center rounded-full border border-line" onClick={() => r && setWeek(addDays(r.week, -7))}><ChevronLeft size={15} /></button>
          <Button tone="ghost" className="h-9" onClick={() => setWeek(todayLocal())}>This week</Button>
          <button type="button" aria-label="Next week" className="grid size-9 place-items-center rounded-full border border-line" onClick={() => r && setWeek(addDays(r.week, 7))}><ChevronRight size={15} /></button>
          {manage && <Button tone="ghost" className="h-9" busy={copy.isPending} onClick={() => confirm('Copy last week’s shifts onto this week? Existing shifts on the same days are replaced.') && copy.mutate()}><Copy size={14} /> Copy last week</Button>}
        </span>
      }
    >
      <ErrorNote error={q.error ?? copy.error} />
      {r && (
        <div className="overflow-x-auto">
          <div className="grid min-w-[760px]" style={{ gridTemplateColumns: '170px repeat(7, 1fr)' }}>
            <div />
            {r.days.map((d) => <div key={d} className={`pb-2 text-center text-xs font-semibold ${d === todayLocal() ? 'text-caramel' : 'text-mute'}`}>{dayLabel(d)}</div>)}
            {r.staff.map((s) => (
              <Fragment key={s.id}>
                <div className="py-2 text-sm font-medium">{s.name.split(' ')[0]} <span className="text-xs text-mute">· {s.role}</span></div>
                {s.cells.map((c) => (
                  <div key={c.date} className="p-1">
                    <button
                      type="button"
                      disabled={!manage || c.onLeave}
                      onClick={() => setEdit({ staffId: s.id, name: s.name, date: c.date, start: c.shift?.start ?? '09:00', end: c.shift?.end ?? '17:00', has: Boolean(c.shift) })}
                      className={`w-full rounded-lg py-2 text-center text-[11px] font-semibold ${c.onLeave ? 'bg-acc/10 text-mute' : c.shift ? 'bg-warn/20 text-caramel hover:bg-warn/30' : 'bg-line/40 text-mute hover:bg-line/70'}`}
                    >
                      {c.onLeave ? 'Leave' : c.shift ? `${hhmm12(c.shift.start)}–${hhmm12(c.shift.end)}` : 'Off'}
                    </button>
                  </div>
                ))}
              </Fragment>
            ))}
          </div>
          {r.staff.length === 0 && <p className="py-6 text-center text-sm text-mute">No one is assigned to this branch yet.</p>}
        </div>
      )}
      {edit && <ShiftModal e={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); void qc.invalidateQueries({ queryKey: ['rota'] }); }} />}
    </Panel>
  );
}

function ShiftModal({ e, onClose, onSaved }: { e: { staffId: string; name: string; date: string; start: string; end: string; has: boolean }; onClose: () => void; onSaved: () => void }) {
  const { branchId } = useSession();
  const [v, setV] = useState({ start: e.start, end: e.end });
  const save = useMutation({
    mutationFn: async (off: boolean) => ok(await api.PUT('/branches/{id}/shifts', { params: { path: { id: branchId } }, body: off ? { staffId: e.staffId, date: e.date, off: true } : { staffId: e.staffId, date: e.date, start: v.start, end: v.end } })),
    onSuccess: onSaved,
  });
  return (
    <Modal open onClose={onClose} title={`${e.name} · ${dayLabel(e.date)}`} width="max-w-sm">
      <form className="space-y-3" onSubmit={(ev) => { ev.preventDefault(); save.mutate(false); }}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Start"><TimeInput className="input" value={v.start} onChange={(x) => setV({ ...v, start: x.target.value })} required /></Field>
          <Field label="End" hint={v.end < v.start ? 'Ends after midnight.' : undefined}><TimeInput className="input" value={v.end} onChange={(x) => setV({ ...v, end: x.target.value })} required /></Field>
        </div>
        <ErrorNote error={save.error} />
        <div className="flex justify-between gap-2">
          {e.has ? <Button tone="quiet" onClick={() => save.mutate(true)}>Day off</Button> : <span />}
          <span className="flex gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending}>Save shift</Button></span>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------- Roles

export function RolesTab() {
  const { can, withReauth } = useSession();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['roles'], queryFn: async () => ok(await api.GET('/admin/roles')) });
  const [pending, setPending] = useState<Record<string, string[]>>({});
  const save = useMutation({
    mutationFn: async (key: string) => withReauth(async () => ok(await api.PUT('/admin/roles/{key}/permissions', { params: { path: { key } }, body: { permissions: pending[key]! as never } }))),
    onSuccess: (_r, key) => { setPending((cur) => Object.fromEntries(Object.entries(cur).filter(([k]) => k !== key))); void qc.invalidateQueries({ queryKey: ['roles'] }); },
  });
  const manage = can('roles.manage');
  const d = q.data;
  if (!d) return <ErrorNote error={q.error} />;
  const roles = d.roles;
  const groups = [...new Set(d.catalog.map((c) => c.group))];
  const has = (key: string, p: string) => (pending[key] ?? roles.find((r) => r.key === key)!.permissions).includes(p);
  const toggle = (key: string, p: string, on: boolean) => {
    const cur = pending[key] ?? roles.find((r) => r.key === key)!.permissions;
    setPending({ ...pending, [key]: on ? [...cur, p] : cur.filter((x) => x !== p) });
  };
  return (
    <Panel title="Roles & permissions" right={<span className="text-xs text-mute">Changes apply the moment they are saved{manage ? ' and need a fresh authenticator code' : ''}.</span>}>
      <ErrorNote error={save.error} />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wider text-mute">
              <th className="py-2">Permission</th>
              {roles.map((r) => <th key={r.key} className="px-2 text-center">{r.name}<span className="block font-normal normal-case">{r.staffCount} {r.staffCount === 1 ? 'person' : 'people'}</span></th>)}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <Fragment key={g}>
                <tr><td colSpan={roles.length + 1} className="pt-4 pb-1 text-xs font-semibold uppercase tracking-wider text-caramel">{g}</td></tr>
                {d.catalog.filter((c) => c.group === g).map((c) => (
                  <tr key={c.key} className="border-t border-line">
                    <td className="py-2">{c.label}</td>
                    {roles.map((r) => (
                      <td key={r.key} className="px-2 text-center">
                        <span className="inline-flex"><Toggle label={`${r.name}: ${c.label}`} checked={has(r.key, c.key)} disabled={!manage || !r.editable} onChange={(v) => toggle(r.key, c.key, v)} /></span>
                      </td>
                    ))}
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      {Object.keys(pending).length > 0 && (
        <div className="sticky bottom-4 mt-4 flex flex-wrap items-center justify-end gap-2 rounded-[14px] border border-warn bg-panel p-3 shadow-soft">
          <span className="mr-auto text-sm">Unsaved changes to {Object.keys(pending).map((k) => roles.find((r) => r.key === k)?.name).join(', ')}</span>
          <Button tone="ghost" onClick={() => setPending({})}>Discard</Button>
          {Object.keys(pending).map((k) => <Button key={k} busy={save.isPending && save.variables === k} onClick={() => save.mutate(k)}>Save {roles.find((r) => r.key === k)?.name}</Button>)}
        </div>
      )}
      <p className="mt-3 text-xs text-mute">The Super Admin role always has everything. People also only see the branches they are assigned to.</p>
    </Panel>
  );
}
