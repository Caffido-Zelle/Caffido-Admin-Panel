import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownLeft, ArrowUpRight, LockKeyhole, ReceiptText, Wallet } from 'lucide-react';
import { type ReactNode, useRef, useState } from 'react';
import { Panel } from '@/components/kit';
import { ExpenseDialog } from '@/components/money/ExpenseDialog';
import { type Count, NoteCount } from '@/components/money/NoteCount';
import { ReportButtons, ReportView } from '@/components/money/ReportView';
import { Select } from '@/components/pickers';
import { Badge, Button, ErrorNote, Field, Modal, PageHead } from '@/components/ui';
import { api, idem, ok } from '@/lib/api';
import { rs } from '@/lib/format';
import { amountOf, loadAccounts, loadDocumentInfo, loadDrawer, loadShift, niceTime } from '@/lib/money';
import { shiftReport } from '@/lib/reports';
import { useSession } from '@/lib/session';

type Asking = 'open' | 'close' | 'in' | 'out' | 'expense' | null;
const Diff = ({ v }: { v: number | null }) => (v === null ? null : v === 0 ? <Badge tone="ok">Exact</Badge> : <Badge tone={v < 0 ? 'bad' : 'warn'}>{v < 0 ? `Short ${rs(-v)}` : `Over ${rs(v)}`}</Badge>);

/** The cash drawer: count at the start and end of a shift, and record cash that goes in or out in between. */
export function DrawerPage() {
  const { branchId, can } = useSession();
  const qc = useQueryClient();
  const [asking, setAsking] = useState<Asking>(null);
  const [report, setReport] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['drawer', branchId], enabled: !!branchId, refetchInterval: 30_000, queryFn: () => loadDrawer(branchId) });
  const past = useInfiniteQuery({
    queryKey: ['shifts', branchId],
    enabled: !!branchId,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => ok(await api.GET('/branches/{id}/drawer/sessions', { params: { path: { id: branchId }, query: pageParam ? { before: pageParam } : {} } })),
    getNextPageParam: (l) => l.nextBefore ?? undefined,
  });
  const done = (closed?: string) => { for (const k of ['drawer', 'shifts', 'accounts', 'finance']) void qc.invalidateQueries({ queryKey: [k] }); setAsking(null); if (closed) setReport(closed); };
  const s = q.data?.open;
  const rows = past.data?.pages.flatMap((p) => p.sessions) ?? [];
  return (
    <>
      <PageHead title="Cash drawer" sub="Count the cash when a shift starts and ends. Every sale, expense and refund in between is added for you." />
      <ErrorNote error={q.error} />
      {q.data && !s && (
        <section className="card grid place-items-center gap-4 p-10 text-center">
          <span className="grid size-16 place-items-center rounded-full bg-sunk text-caramel"><LockKeyhole size={28} /></span>
          <div><h2 className="serif text-2xl">No shift is open</h2><p className="mt-1 text-sm text-mute">{q.data.lastLeft !== null ? `The last shift left ${rs(q.data.lastLeft)} in the drawer.` : 'Count the cash that is in the drawer now to start.'}</p></div>
          <Button className="!h-12 px-8" onClick={() => setAsking('open')}>Start shift</Button>
        </section>
      )}
      {s && (
        <section className="card p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div><p className="flex items-center gap-2 text-sm font-semibold text-ok"><span className="size-2 rounded-full bg-ok" /> Shift {s.number}{s.label && ` · ${s.label}`} is open</p><p className="mt-1 text-sm text-mute">Started by {s.openedBy}, {niceTime(s.openedAt)}</p></div>
            <Button onClick={() => setAsking('close')}>End shift</Button>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl bg-sunk p-5"><p className="text-xs text-mute">Opening cash</p><p className="serif mt-1 text-3xl">{rs(s.openingCash)}</p></div>
            <div className="rounded-2xl bg-sunk p-5"><p className="text-xs text-mute">Should be in the drawer now</p>{s.expected !== null ? <p className="serif mt-1 text-3xl">{rs(s.expected)}</p> : <p className="mt-2 text-sm text-mute">Shown after you count at the end of the shift.</p>}</div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button tone="ghost" onClick={() => setAsking('in')}><ArrowDownLeft size={16} /> Put cash in</Button>
            <Button tone="ghost" onClick={() => setAsking('out')}><ArrowUpRight size={16} /> Take cash out</Button>
            {can('expenses.add') && <Button tone="ghost" onClick={() => setAsking('expense')}><ReceiptText size={16} /> Pay an expense</Button>}
          </div>
        </section>
      )}
      <Panel title="Past shifts" className="mt-5">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead><tr>{['Shift', 'Opened', 'Closed', 'Opening', 'Expected', 'Counted', 'Difference', ''].map((h, i) => <th key={h + i} className={`border-b border-line px-3 py-2 text-xs font-semibold text-mute ${i > 2 && i < 6 ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-sunk/60">
                  <td className="border-b border-line/70 px-3 py-3 font-semibold">{r.number}{r.label && <span className="block text-xs font-normal text-mute">{r.label}</span>}</td>
                  <td className="border-b border-line/70 px-3 py-3">{niceTime(r.openedAt)}<span className="block text-xs text-mute">{r.openedBy}</span></td>
                  <td className="border-b border-line/70 px-3 py-3">{r.closedAt && niceTime(r.closedAt)}<span className="block text-xs text-mute">{r.closedBy}</span></td>
                  {[r.openingCash, r.expected, r.counted].map((v, i) => <td key={i} className="border-b border-line/70 px-3 py-3 text-right tabular-nums">{v === null ? '' : rs(v)}</td>)}
                  <td className="border-b border-line/70 px-3 py-3"><Diff v={r.difference} /></td>
                  <td className="border-b border-line/70 px-3 py-3 text-right"><Button tone="quiet" className="!h-8 !px-3" onClick={() => setReport(r.id)}>Report</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && !past.isPending && <p className="py-8 text-center text-sm text-mute">Closed shifts appear here.</p>}
        </div>
        {past.hasNextPage && <Button tone="ghost" className="mt-4" busy={past.isFetchingNextPage} onClick={() => void past.fetchNextPage()}>Load more</Button>}
      </Panel>
      {asking === 'open' && <OpenDialog branchId={branchId} lastLeft={q.data?.lastLeft ?? null} onClose={() => setAsking(null)} onDone={() => done()} />}
      {asking === 'close' && s && <CloseDialog branchId={branchId} id={s.id} onClose={() => setAsking(null)} onDone={() => done(s.id)} />}
      {(asking === 'in' || asking === 'out') && <MoveDialog branchId={branchId} direction={asking} onClose={() => setAsking(null)} onDone={() => done()} />}
      {asking === 'expense' && <ExpenseDialog branchId={branchId} fromDrawer onClose={() => setAsking(null)} onDone={() => done()} />}
      {report && <ShiftReport id={report} onClose={() => setReport(null)} />}
    </>
  );
}

function OpenDialog({ branchId, lastLeft, onClose, onDone }: { branchId: string; lastLeft: number | null; onClose: () => void; onDone: () => void }) {
  const [c, setC] = useState<Count>({ cash: null });
  const [label, setLabel] = useState('');
  const [note, setNote] = useState('');
  const key = useRef(idem());
  const go = useMutation({ mutationFn: async () => ok(await api.POST('/branches/{id}/drawer/open', { params: { path: { id: branchId }, header: { 'Idempotency-Key': key.current } }, body: { cash: c.cash!, ...(c.counts ? { counts: c.counts } : {}), label, note } })), onSuccess: onDone, onError: () => { key.current = idem(); } });
  const off = lastLeft !== null && c.cash !== null ? c.cash - lastLeft : 0;
  return (
    <Modal open onClose={onClose} title="Start shift" width="max-w-lg">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (c.cash !== null) go.mutate(); }}>
        <p className="text-sm text-mute">Count the cash in the drawer before the first sale.{lastLeft !== null && ` The last shift left ${rs(lastLeft)}.`}</p>
        <NoteCount onChange={setC} />
        {off !== 0 && <p role="status" className="rounded-xl bg-warn/15 p-3 text-sm">That’s {rs(Math.abs(off))} {off < 0 ? 'less' : 'more'} than the last shift left. Count again, or start and it will be written down as a difference.</p>}
        <div className="grid gap-4 sm:grid-cols-2"><Field label="Shift name (optional)"><input className="input" maxLength={40} placeholder="Morning, Evening…" value={label} onChange={(e) => setLabel(e.target.value)} /></Field><Field label="Note (optional)"><input className="input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></Field></div>
        <ErrorNote error={go.error} />
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={c.cash === null} busy={go.isPending}>Start with {rs(c.cash ?? 0)}</Button></div>
      </form>
    </Modal>
  );
}

function CloseDialog({ branchId, onClose, onDone }: { branchId: string; id: string; onClose: () => void; onDone: () => void }) {
  const { can } = useSession();
  const [c, setC] = useState<Count>({ cash: null });
  const [out, setOut] = useState('');
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  const key = useRef(idem());
  const removed = out.trim() ? amountOf(out) : 0;
  const good = c.cash !== null && removed !== null && removed <= c.cash;
  const go = useMutation({ mutationFn: async () => ok(await api.POST('/branches/{id}/drawer/close', { params: { path: { id: branchId }, header: { 'Idempotency-Key': key.current } }, body: { cash: c.cash!, ...(c.counts ? { counts: c.counts } : {}), removed: removed!, removedTo: removed ? to || null : null, note } })), onSuccess: onDone, onError: () => { key.current = idem(); } });
  return (
    <Modal open onClose={onClose} title="End shift" width="max-w-lg">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (good) go.mutate(); }}>
        <p className="text-sm text-mute">Count everything in the drawer{can('finance.read') ? '' : '. You’ll see the result after you end the shift'}.</p>
        <NoteCount onChange={setC} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Taking cash out now? (Rs.)" hint="For the bank or the owner. The rest stays for the next shift." error={removed === null ? 'Enter rupees' : c.cash !== null && removed > c.cash ? 'More than was counted' : null}><input className="input" inputMode="decimal" maxLength={11} placeholder="0" value={out} onChange={(e) => setOut(e.target.value)} /></Field>
          <AccountSelect branchId={branchId} label="It goes to" value={to} onChange={setTo} />
        </div>
        <Field label="Note (optional)"><input className="input" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        {c.cash !== null && removed !== null && removed > 0 && removed <= c.cash && <p className="text-sm">{rs(c.cash - removed)} stays in the drawer.</p>}
        <ErrorNote error={go.error} />
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Not yet</Button><Button type="submit" disabled={!good} busy={go.isPending}>End shift</Button></div>
      </form>
    </Modal>
  );
}

/** The owner, or one of the branch's bank accounts. */
function AccountSelect({ branchId, label, value, onChange }: { branchId: string; label: string; value: string; onChange: (v: string) => void }) {
  const { can } = useSession();
  const q = useQuery({ queryKey: ['accounts', branchId], enabled: can('expenses.add'), queryFn: () => loadAccounts(branchId) });
  return <Field label={label}><Select className="input" value={value} onChange={(e) => onChange(e.target.value)}><option value="">Owner</option>{(q.data ?? []).filter((a) => a.active && (a.kind === 'bank' || a.kind === 'wallet')).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field>;
}

function MoveDialog({ branchId, direction, onClose, onDone }: { branchId: string; direction: 'in' | 'out'; onClose: () => void; onDone: () => void }) {
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [other, setOther] = useState('');
  const key = useRef(idem());
  const amount = amountOf(text);
  const good = amount !== null && amount > 0 && note.trim().length >= 2;
  const go = useMutation({ mutationFn: async () => ok(await api.POST('/branches/{id}/drawer/move', { params: { path: { id: branchId }, header: { 'Idempotency-Key': key.current } }, body: { direction, amount: amount!, accountId: other || null, note: note.trim() } })), onSuccess: onDone, onError: () => { key.current = idem(); } });
  return (
    <Modal open onClose={onClose} title={direction === 'in' ? 'Put cash in' : 'Take cash out'} width="max-w-md">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (good) go.mutate(); }}>
        <Field label="Amount (Rs.)"><input autoFocus data-focus className="input !h-12 text-lg" inputMode="decimal" maxLength={11} value={text} onChange={(e) => setText(e.target.value)} /></Field>
        <AccountSelect branchId={branchId} label={direction === 'in' ? 'It comes from' : 'It goes to'} value={other} onChange={setOther} />
        <Field label="What for?" hint={direction === 'out' ? 'To buy something, use “Pay an expense” instead, so it counts as a cost.' : undefined}><input className="input" maxLength={200} placeholder={direction === 'in' ? 'Change from the bank' : 'Deposited in the bank'} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <ErrorNote error={go.error} />
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={!good} busy={go.isPending}>Save</Button></div>
      </form>
    </Modal>
  );
}

function ShiftReport({ id, onClose }: { id: string; onClose: () => void }): ReactNode {
  const { branchId } = useSession();
  const q = useQuery({ queryKey: ['shift', id], queryFn: () => loadShift(id) });
  const info = useQuery({ queryKey: ['receipt-info', branchId], queryFn: () => loadDocumentInfo(branchId) });
  const r = q.data && shiftReport(q.data);
  const d = q.data?.session.difference ?? null;
  return (
    <Modal open onClose={onClose} title="Shift closing" width="max-w-4xl">
      <ErrorNote error={q.error} />
      {d !== null && <p role="status" className={`mb-4 flex items-center gap-3 rounded-2xl p-4 font-semibold ${d === 0 ? 'bg-ok/15 text-ok' : 'bg-warn/15'}`}><Wallet size={20} /> {d === 0 ? 'The cash is exactly right.' : d < 0 ? `The drawer is short by ${rs(-d)}.` : `The drawer has ${rs(d)} too much.`}</p>}
      {r && <><div className="mb-4 flex justify-end"><ReportButtons report={r} info={info.data} /></div><ReportView report={r} info={info.data} /></>}
    </Modal>
  );
}
