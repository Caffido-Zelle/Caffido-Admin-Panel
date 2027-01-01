import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, FileSpreadsheet } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Panel } from '@/components/kit';
import { ReportButtons, ReportView } from '@/components/money/ReportView';
import { DateInput, Select } from '@/components/pickers';
import { Badge, Button, ErrorNote, Field, Modal, PageHead, Seg } from '@/components/ui';
import { api, ok } from '@/lib/api';
import { rs, statusLabel } from '@/lib/format';
import { addDays, channelName, type Group, loadDocumentInfo, loadFinance, niceDay, niceTime, paymentName, sortableTime, today } from '@/lib/money';
import { buildReport, dayReport, type ReportKey, REPORTS } from '@/lib/reports';
import { useSession } from '@/lib/session';

const monthStart = (d: string) => `${d.slice(0, 7)}-01`;
const monthBefore = (d: string) => monthStart(addDays(monthStart(d), -1));
const monday = (d: string) => addDays(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7));
/** Ready-made periods, and the grouping that suits each. */
const PRESETS: Record<string, { label: string; range: (t: string) => [string, string]; group: Group }> = {
  today: { label: 'Today', range: (t) => [t, t], group: 'day' },
  yesterday: { label: 'Yesterday', range: (t) => [addDays(t, -1), addDays(t, -1)], group: 'day' },
  week: { label: 'This week', range: (t) => [monday(t), t], group: 'day' },
  lastweek: { label: 'Last week', range: (t) => [addDays(monday(t), -7), addDays(monday(t), -1)], group: 'day' },
  month: { label: 'This month', range: (t) => [monthStart(t), t], group: 'day' },
  lastmonth: { label: 'Last month', range: (t) => [monthBefore(t), addDays(monthStart(t), -1)], group: 'day' },
  quarter: { label: 'Last 3 months', range: (t) => [monthBefore(monthBefore(t)), t], group: 'week' },
  year: { label: 'This year', range: (t) => [`${t.slice(0, 4)}-01-01`, t], group: 'month' },
  lastyear: { label: 'Last year', range: (t) => [`${Number(t.slice(0, 4)) - 1}-01-01`, `${Number(t.slice(0, 4)) - 1}-12-31`], group: 'month' },
};

/** Financial reports, laid out like an accounting book: pick one on the left, read it, print it or open it in Excel. */
export function ReportsPage() {
  const [tab, setTab] = useState<'reports' | 'closing'>('reports');
  return (
    <>
      <PageHead title="Reports" sub="Sales, profit, cash and expenses for any period"><Seg options={[{ value: 'reports', label: 'Reports' }, { value: 'closing', label: 'Day closing' }] as const} value={tab} onChange={setTab} /></PageHead>
      {tab === 'reports' ? <Library /> : <DayClosing />}
    </>
  );
}

function Library() {
  const { branchId } = useSession();
  const [key, setKey] = useState<ReportKey>('summary');
  const [preset, setPreset] = useState('month');
  const [[from, to], setRange] = useState<[string, string]>(() => PRESETS.month!.range(today()));
  const [group, setGroup] = useState<Group>('day');
  const q = useQuery({ queryKey: ['finance', branchId, from, to, group], enabled: !!branchId && from <= to, staleTime: 30_000, queryFn: () => loadFinance(branchId, from, to, group) });
  const info = useQuery({ queryKey: ['receipt-info', branchId], enabled: !!branchId, queryFn: () => loadDocumentInfo(branchId) });
  const report = useMemo(() => q.data && buildReport(key, q.data), [key, q.data]);
  const choose = (k: string) => { setPreset(k); const p = PRESETS[k]; if (p) { setRange(p.range(today())); setGroup(p.group); } };
  // Every order as a row, for people who want to work with the raw list in Excel.
  const orders = useMutation({
    mutationFn: async () => {
      const r = ok(await api.GET('/reports/orders', { params: { query: { branchId, from, to } } }));
      if (!info.data) return;
      const { saveExcel } = await import('@/lib/excel');
      await saveExcel({ title: 'All orders', period: from === to ? niceDay(from) : `${niceDay(from)} to ${niceDay(to)}`, sections: [{ columns: [{ label: 'When' }, { label: 'Order' }, { label: 'From' }, { label: 'Foodpanda no.' }, { label: 'Type' }, { label: 'Status' }, { label: 'Payment' }, { label: 'Paid by' }, { label: 'Items', kind: 'money' }, { label: 'Discount', kind: 'money' }, { label: 'Tax', kind: 'money' }, { label: 'Delivery', kind: 'money' }, { label: 'Total', kind: 'money' }, { label: 'Taken by' }], rows: r.rows.map((o) => ({ cells: [sortableTime(o.at), o.number, channelName(o.channel), o.sourceRef, statusLabel(o.method), statusLabel(o.status), statusLabel(o.paymentStatus), o.paidBy.split(', ').filter(Boolean).map(paymentName).join(', '), o.gross, o.discount, o.tax, o.delivery, o.total, o.by] })) }] }, info.data);
    },
  });
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[250px_minmax(0,1fr)]">
      <nav className="card p-3 xl:sticky xl:top-0" aria-label="Reports">
        <div className="xl:hidden"><Select className="input" value={key} onChange={(e) => setKey(e.target.value as ReportKey)} aria-label="Report">{REPORTS.flatMap((g) => g.list).map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}</Select></div>
        <div className="max-xl:hidden">
          {REPORTS.map((g) => (
            <div key={g.group} className="mb-3">
              <p className="px-3 pb-1 pt-2 text-xs font-semibold text-mute">{g.group}</p>
              {g.list.map((r) => <button key={r.key} type="button" aria-current={key === r.key ? 'page' : undefined} title={r.text} onClick={() => setKey(r.key)} className={`block w-full rounded-xl px-3 py-2 text-left text-sm transition ${key === r.key ? 'bg-acc font-semibold text-onacc' : 'hover:bg-sunk'}`}>{r.name}</button>)}
            </div>
          ))}
        </div>
      </nav>
      <div className="min-w-0">
        <div className="card mb-4 flex flex-wrap items-end gap-3 p-4">
          <Field label="Period"><Select className="input !w-40" value={preset} onChange={(e) => choose(e.target.value)}>{Object.entries(PRESETS).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}<option value="own">Choose dates</option></Select></Field>
          <Field label="From"><DateInput className="input w-auto" max={to} value={from} onChange={(e) => { setPreset('own'); setRange([e.target.value, to]); }} /></Field>
          <Field label="To"><DateInput className="input w-auto" min={from} max={today()} value={to} onChange={(e) => { setPreset('own'); setRange([from, e.target.value]); }} /></Field>
          {key === 'periods' && <Field label="Show by"><Select className="input !w-28" value={group} onChange={(e) => setGroup(e.target.value as Group)}><option value="day">Day</option><option value="week">Week</option><option value="month">Month</option></Select></Field>}
          <div className="ml-auto flex flex-wrap gap-2">{report && <ReportButtons report={report} info={info.data} />}</div>
        </div>
        <ErrorNote error={q.error ?? orders.error} />
        {report ? <div className={`transition-opacity ${q.isFetching ? 'opacity-60' : ''}`}><ReportView report={report} info={info.data} /></div> : q.isPending && <div className="card h-96 animate-pulse" />}
        <div className="mt-4 text-right"><Button tone="quiet" busy={orders.isPending} onClick={() => orders.mutate()}><FileSpreadsheet size={15} /> Every order of this period in Excel</Button></div>
      </div>
    </div>
  );
}

/** Closing a day keeps its figures as they are, like a page signed at the end of the day. */
function DayClosing() {
  const { branchId, can } = useSession();
  const qc = useQueryClient();
  const [day, setDay] = useState(today());
  const [note, setNote] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [reopening, setReopening] = useState<{ id: string; day: string } | null>(null);
  const list = useQuery({ queryKey: ['closings', branchId], enabled: !!branchId, queryFn: async () => ok(await api.GET('/branches/{id}/day-closings', { params: { path: { id: branchId } } })) });
  const now = useQuery({ queryKey: ['finance', branchId, day, day, 'day'], enabled: !!branchId, queryFn: () => loadFinance(branchId, day, day, 'day') });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['closings'] });
  const close = useMutation({ mutationFn: async () => ok(await api.POST('/branches/{id}/day-closings', { params: { path: { id: branchId } }, body: { day, note: note.trim() } })), onSuccess: (r) => { setNote(''); refresh(); setOpen(r.id); } });
  const closed = list.data?.find((c) => c.day === day);
  const t = now.data?.totals;
  const left = now.data?.drawers.filter((d) => !d.closedAt).length ?? 0;
  return (
    <>
      <section className="card mb-5 p-6">
        <div className="flex flex-wrap items-end gap-3"><Field label="Day"><DateInput className="input w-auto" max={today()} value={day} onChange={(e) => setDay(e.target.value)} /></Field>{closed && <Badge tone="ok">Closed by {closed.closedBy}</Badge>}</div>
        {t && <div className="mt-5 grid grid-cols-2 gap-2 lg:grid-cols-5">{([['Orders', t.orders.toLocaleString('en-PK')], ['Charged', rs(t.total)], ['Net sales', rs(t.net)], ['Expenses', rs(t.expenses)], ['Net profit', t.netProfit < 0 ? `−${rs(-t.netProfit)}` : rs(t.netProfit)]] as const).map(([l, v]) => <div key={l} className="rounded-2xl bg-sunk p-4"><p className="text-xs text-mute">{l}</p><p className="serif mt-1 text-xl">{v}</p></div>)}</div>}
        {t && !closed && (
          <div className="mt-5 space-y-3">
            {left > 0 && <p className="rounded-xl bg-warn/15 p-3 text-sm">A cash shift is still open. End it in Cash drawer before closing the day.</p>}
            {t.unpaid > 0 && <p className="rounded-xl bg-warn/15 p-3 text-sm">{t.unpaid} order{t.unpaid === 1 ? ' is' : 's are'} not paid yet ({rs(t.unpaidAmount)}).</p>}
            <div className="flex flex-wrap items-end gap-3"><div className="min-w-60 flex-1"><Field label="Note (optional)"><input className="input" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></Field></div><Button disabled={left > 0} busy={close.isPending} onClick={() => close.mutate()}><CalendarCheck size={16} /> Close {niceDay(day, false)}</Button></div>
            <p className="text-xs text-mute">The figures are kept as they are now. No expense can be added to a closed day unless the owner reopens it.</p>
          </div>
        )}
        <div className="mt-3"><ErrorNote error={close.error ?? now.error} /></div>
      </section>
      <Panel title="Closed days">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-sm">
            <thead><tr>{['Day', 'Closed', 'Orders', 'Charged', 'Net sales', 'Expenses', 'Net profit', ''].map((h, i) => <th key={i} className={`border-b border-line px-3 py-2 text-xs font-semibold text-mute ${i > 1 && i < 7 ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
            <tbody>{list.data?.map((c) => (
              <tr key={c.id} className="hover:bg-sunk/60">
                <td className="border-b border-line/70 px-3 py-3 font-semibold">{niceDay(c.day)}{c.changedSince > 0 && <span className="block text-xs font-normal text-warn">{c.changedSince} recorded after closing</span>}</td>
                <td className="border-b border-line/70 px-3 py-3">{niceTime(c.closedAt)}<span className="block text-xs text-mute">{c.closedBy}</span></td>
                <td className="border-b border-line/70 px-3 py-3 text-right tabular-nums">{c.orders}</td>
                {[c.total, c.net, c.expenses, c.netProfit].map((v, i) => <td key={i} className={`border-b border-line/70 px-3 py-3 text-right tabular-nums ${v < 0 ? 'text-bad' : ''}`}>{v < 0 ? `−${rs(-v)}` : rs(v)}</td>)}
                <td className="border-b border-line/70 px-3 py-3"><span className="flex justify-end"><Button tone="quiet" className="!h-8 !px-3" onClick={() => setOpen(c.id)}>Report</Button>{can('accounts.manage') && <Button tone="quiet" className="!h-8 !px-3" onClick={() => setReopening(c)}>Reopen</Button>}</span></td>
              </tr>
            ))}</tbody>
          </table>
          {list.data?.length === 0 && <p className="py-8 text-center text-sm text-mute">No day has been closed yet.</p>}
        </div>
      </Panel>
      {open && <ClosedDay id={open} onClose={() => setOpen(null)} />}
      {reopening && <Reopen c={reopening} onClose={() => setReopening(null)} onDone={() => { refresh(); setReopening(null); }} />}
    </>
  );
}

function ClosedDay({ id, onClose }: { id: string; onClose: () => void }) {
  const { branchId } = useSession();
  const q = useQuery({ queryKey: ['closing', id], queryFn: async () => ok(await api.GET('/day-closings/{id}', { params: { path: { id } } })) });
  const info = useQuery({ queryKey: ['receipt-info', branchId], queryFn: () => loadDocumentInfo(branchId) });
  const r = q.data && dayReport(q.data.report, q.data);
  return <Modal open onClose={onClose} title="Day closing" width="max-w-5xl"><ErrorNote error={q.error} />{r && <><div className="mb-4 flex justify-end"><ReportButtons report={r} info={info.data} /></div><ReportView report={r} info={info.data} /></>}</Modal>;
}

function Reopen({ c, onClose, onDone }: { c: { id: string; day: string }; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const go = useMutation({ mutationFn: async () => ok(await api.POST('/day-closings/{id}/reopen', { params: { path: { id: c.id } }, body: { reason: reason.trim() } })), onSuccess: onDone });
  return (
    <Modal open onClose={onClose} title={`Reopen ${niceDay(c.day)}?`} width="max-w-md">
      <form onSubmit={(e) => { e.preventDefault(); if (reason.trim().length >= 3) go.mutate(); }}>
        <p className="mb-4 text-sm text-mute">Expenses can be added to it again. Close it again afterwards to keep the new figures.</p>
        <Field label="Why?"><input autoFocus data-focus className="input" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <div className="mt-3"><ErrorNote error={go.error} /></div>
        <div className="mt-5 flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Keep closed</Button><Button type="submit" disabled={reason.trim().length < 3} busy={go.isPending}>Reopen</Button></div>
      </form>
    </Modal>
  );
}
