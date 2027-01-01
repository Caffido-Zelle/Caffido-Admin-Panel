import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, Bike, Camera, Landmark, Pencil, Plus, Smartphone, Wallet } from 'lucide-react';
import { useRef, useState } from 'react';
import { Panel } from '@/components/kit';
import { ExpenseDialog, loadCategories, PhotoDialog } from '@/components/money/ExpenseDialog';
import { ReportButtons, ReportView } from '@/components/money/ReportView';
import { DateInput, Select } from '@/components/pickers';
import { Badge, Button, ErrorNote, Field, Modal, PageHead, Seg, Toggle } from '@/components/ui';
import { api, idem, ok } from '@/lib/api';
import { rs } from '@/lib/format';
import { type Account, addDays, amountOf, loadAccounts, loadDocumentInfo, loadStatement, niceDay, today } from '@/lib/money';
import { statementReport } from '@/lib/reports';
import { useSession } from '@/lib/session';

type Tab = 'expenses' | 'accounts' | 'categories';
const useRefresh = () => { const qc = useQueryClient(); return () => { for (const k of ['expenses', 'accounts', 'statement', 'finance', 'drawer', 'expense-categories', 'transfer-accounts']) void qc.invalidateQueries({ queryKey: [k] }); }; };

/** Expenses, unpaid bills, and the accounts money sits in. */
export function ExpensesPage() {
  const { can } = useSession();
  const [tab, setTab] = useState<Tab>('expenses');
  const tabs = [{ value: 'expenses', label: 'Expenses' }, { value: 'accounts', label: 'Accounts' }, { value: 'categories', label: 'Categories' }] as { value: Tab; label: string }[];
  return (
    <>
      <PageHead title="Expenses & accounts" sub="What the café spends, and where its money is"><Seg options={can('accounts.manage') || can('finance.read') ? tabs : tabs.filter((t) => t.value !== 'accounts')} value={tab} onChange={setTab} /></PageHead>
      {tab === 'expenses' ? <ExpenseList /> : tab === 'accounts' ? <AccountsTab /> : <CategoriesTab />}
    </>
  );
}

type Status = '' | 'paid' | 'unpaid' | 'void';
function ExpenseList() {
  const { branchId } = useSession();
  const refresh = useRefresh();
  const [f, setF] = useState({ from: `${today().slice(0, 7)}-01`, to: today(), categoryId: '', status: '' as Status, q: '' });
  const [adding, setAdding] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const cats = useQuery({ queryKey: ['expense-categories'], queryFn: loadCategories });
  const list = useInfiniteQuery({
    queryKey: ['expenses', branchId, f],
    enabled: !!branchId,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => ok(await api.GET('/branches/{id}/expenses', { params: { path: { id: branchId }, query: { ...(f.status !== 'unpaid' && f.from ? { from: f.from } : {}), ...(f.status !== 'unpaid' && f.to ? { to: f.to } : {}), ...(f.categoryId ? { categoryId: f.categoryId } : {}), ...(f.status ? { status: f.status } : {}), ...(f.q.trim() ? { q: f.q.trim() } : {}), ...(pageParam ? { before: pageParam } : {}) } } })),
    getNextPageParam: (l) => l.nextBefore ?? undefined,
  });
  const rows = list.data?.pages.flatMap((p) => p.expenses) ?? [];
  const head = list.data?.pages[0];
  const [paying, setPaying] = useState<(typeof rows)[number] | null>(null);
  const [voiding, setVoiding] = useState<(typeof rows)[number] | null>(null);
  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <section className="card p-5"><p className="text-xs text-mute">{f.status === 'unpaid' ? 'Unpaid bills' : 'Total in this list'}</p><p className="serif mt-1 text-2xl">{rs(head?.total ?? 0)}</p></section>
        <button type="button" onClick={() => setF({ ...f, status: f.status === 'unpaid' ? '' : 'unpaid' })} className={`card p-5 text-left ${f.status === 'unpaid' ? '!border-acc' : ''}`}><p className="text-xs text-mute">Bills to pay</p><p className="serif mt-1 text-2xl">{rs(head?.unpaid.amount ?? 0)}</p><p className="mt-1 text-xs text-mute">{head?.unpaid.count ?? 0} bill{head?.unpaid.count === 1 ? '' : 's'}{head && head.unpaid.overdue > 0 && <b className="text-bad"> · {head.unpaid.overdue} overdue</b>}</p></button>
        <div className="card grid place-items-center p-5"><Button className="!h-12 w-full" onClick={() => setAdding(true)}><Plus size={17} /> New expense</Button></div>
      </div>
      <section className="card p-5">
        <div className="mb-4 flex flex-wrap items-end gap-2">
          <input className="input !w-56" placeholder="Paid to, note or bill number" maxLength={60} value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} aria-label="Search expenses" />
          <Select className="input w-auto" value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })} aria-label="Category"><option value="">All categories</option>{cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          <Select className="input w-auto" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as Status })} aria-label="Status"><option value="">Paid and unpaid</option><option value="paid">Paid</option><option value="unpaid">Unpaid</option><option value="void">Cancelled</option></Select>
          {f.status !== 'unpaid' && <><DateInput className="input w-auto" aria-label="From" max={f.to} value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /><DateInput className="input w-auto" aria-label="To" min={f.from} value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></>}
        </div>
        <ErrorNote error={list.error} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead><tr>{['Date', 'Category', 'Paid to', 'Paid from', 'By', 'Amount', ''].map((h, i) => <th key={i} className={`border-b border-line px-3 py-2.5 text-xs font-semibold text-mute ${h === 'Amount' ? 'text-right' : 'text-left'}`}>{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id} className={e.void ? 'text-mute' : 'hover:bg-sunk/60'}>
                  <td className="border-b border-line/70 px-3 py-3">{niceDay(e.spentOn)}<span className="block text-xs text-mute">{e.number}</span></td>
                  <td className="border-b border-line/70 px-3 py-3 font-medium">{e.category}</td>
                  <td className="border-b border-line/70 px-3 py-3">{e.payee}<span className="block text-xs text-mute">{[e.billNo && `Bill ${e.billNo}`, e.note].filter(Boolean).join(' · ')}</span>{e.void && <span className="block text-xs text-bad">Cancelled by {e.void.by}: {e.void.reason}</span>}</td>
                  <td className="border-b border-line/70 px-3 py-3">{e.account ?? <Badge tone={e.dueOn && e.dueOn < today() ? 'bad' : 'warn'}>{e.dueOn ? `Due ${niceDay(e.dueOn, false)}` : 'Unpaid'}</Badge>}</td>
                  <td className="border-b border-line/70 px-3 py-3 text-mute">{e.by}</td>
                  <td className={`border-b border-line/70 px-3 py-3 text-right font-semibold tabular-nums ${e.void ? 'line-through' : ''}`}>{rs(e.amount)}</td>
                  <td className="border-b border-line/70 px-3 py-3"><span className="flex justify-end gap-1">{e.fileId && <button type="button" title="See the bill" aria-label={`Photo of ${e.number}`} onClick={() => setPhoto(e.fileId)} className="grid size-8 place-items-center rounded-full hover:bg-line"><Camera size={15} /></button>}{!e.void && !e.accountId && <Button className="!h-8 !px-3 text-xs" onClick={() => setPaying(e)}>Pay</Button>}{e.canVoid && <Button tone="quiet" className="!h-8 !px-3 text-xs" onClick={() => setVoiding(e)}>Cancel</Button>}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && !list.isPending && <p className="py-10 text-center text-sm text-mute">No expenses here.</p>}
        {list.hasNextPage && <Button tone="ghost" className="mt-4" busy={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>Load more</Button>}
      </section>
      {adding && <ExpenseDialog branchId={branchId} onClose={() => setAdding(false)} onDone={() => { refresh(); setAdding(false); }} />}
      {photo && <PhotoDialog id={photo} title="Bill" onClose={() => setPhoto(null)} />}
      {paying && <PayDialog branchId={branchId} expense={paying} onClose={() => setPaying(null)} onDone={() => { refresh(); setPaying(null); }} />}
      {voiding && <VoidDialog expense={voiding} onClose={() => setVoiding(null)} onDone={() => { refresh(); setVoiding(null); }} />}
    </>
  );
}

type Some = { id: string; number: string; amount: number; category: string; payee: string | null };
function PayDialog({ branchId, expense: e, onClose, onDone }: { branchId: string; expense: Some; onClose: () => void; onDone: () => void }) {
  const q = useQuery({ queryKey: ['accounts', branchId], queryFn: () => loadAccounts(branchId) });
  const [accountId, setAccountId] = useState('');
  const [date, setDate] = useState(today());
  const key = useRef(idem());
  const go = useMutation({ mutationFn: async () => ok(await api.POST('/expenses/{id}/pay', { params: { path: { id: e.id }, header: { 'Idempotency-Key': key.current } }, body: { accountId, date } })), onSuccess: onDone, onError: () => { key.current = idem(); } });
  return (
    <Modal open onClose={onClose} title={`Pay ${e.payee ?? e.category}`} width="max-w-md">
      <p className="serif mb-4 text-3xl">{rs(e.amount)}</p>
      <fieldset><legend className="mb-2 text-sm font-medium">Paid from</legend><div className="flex flex-wrap gap-2">{(q.data ?? []).filter((a) => a.active && a.kind !== 'foodpanda').map((a) => <button key={a.id} type="button" aria-pressed={accountId === a.id} onClick={() => setAccountId(a.id)} className={`h-10 rounded-full border px-4 text-sm font-semibold ${accountId === a.id ? 'border-acc bg-acc text-onacc' : 'border-line'}`}>{a.name}</button>)}</div></fieldset>
      <div className="mt-4"><Field label="Paid on"><DateInput className="input" max={today()} value={date} onChange={(x) => setDate(x.target.value)} /></Field></div>
      <div className="mt-3"><ErrorNote error={go.error} /></div>
      <div className="mt-5 flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Not now</Button><Button disabled={!accountId} busy={go.isPending} onClick={() => go.mutate()}>Mark as paid</Button></div>
    </Modal>
  );
}
function VoidDialog({ expense: e, onClose, onDone }: { expense: Some; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const go = useMutation({ mutationFn: async () => ok(await api.POST('/expenses/{id}/void', { params: { path: { id: e.id } }, body: { reason: reason.trim() } })), onSuccess: onDone });
  return (
    <Modal open onClose={onClose} title={`Cancel ${e.number}?`} width="max-w-md">
      <form onSubmit={(x) => { x.preventDefault(); if (reason.trim().length >= 3) go.mutate(); }}>
        <p className="mb-4 text-sm text-mute">{rs(e.amount)} for {e.category} no longer counts, and the money goes back to its account. The record stays, with your reason.</p>
        <Field label="Why?"><input autoFocus data-focus className="input" maxLength={200} value={reason} onChange={(x) => setReason(x.target.value)} placeholder="Entered twice" /></Field>
        <div className="mt-3"><ErrorNote error={go.error} /></div>
        <div className="mt-5 flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Keep it</Button><Button tone="danger" type="submit" disabled={reason.trim().length < 3} busy={go.isPending}>Cancel the expense</Button></div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------- accounts

const ICON = { cash: Wallet, bank: Landmark, wallet: Smartphone, foodpanda: Bike } as const;
function AccountsTab() {
  const { branchId, can } = useSession();
  const refresh = useRefresh();
  const manage = can('accounts.manage');
  const q = useQuery({ queryKey: ['accounts', branchId], enabled: !!branchId, queryFn: () => loadAccounts(branchId) });
  const [edit, setEdit] = useState<Account | 'new' | null>(null);
  const [moving, setMoving] = useState(false);
  const [statement, setStatement] = useState<Account | null>(null);
  const done = () => { refresh(); setEdit(null); setMoving(false); };
  return (
    <>
      {manage && <div className="mb-4 flex flex-wrap justify-end gap-2"><Button tone="ghost" onClick={() => setMoving(true)}><ArrowLeftRight size={16} /> Move money</Button><Button onClick={() => setEdit('new')}><Plus size={16} /> Add an account</Button></div>}
      <ErrorNote error={q.error} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {(q.data ?? []).map((a) => {
          const Icon = ICON[a.kind];
          const takes = [a.key === 'cash' && 'Cash sales', a.key === 'foodpanda' && 'Foodpanda sales', a.takesCard && 'Card payments', a.takesTransfer && 'Bank transfers', a.takesOnline && 'Online payments'].filter(Boolean);
          return (
            <section key={a.id} className={`card flex flex-col p-5 ${a.active ? '' : 'opacity-60'}`}>
              <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-2xl bg-sunk text-caramel"><Icon size={19} /></span><span className="min-w-0 flex-1"><b className="block truncate">{a.name}</b><span className="block truncate text-xs text-mute">{[a.bankName, a.title].filter(Boolean).join(' · ') || (a.kind === 'foodpanda' ? 'What Foodpanda owes you' : a.kind === 'cash' ? 'The café’s cash' : 'Bank account')}</span></span>{!a.active && <Badge>Off</Badge>}{manage && <button type="button" aria-label={`Edit ${a.name}`} onClick={() => setEdit(a)} className="grid size-9 place-items-center rounded-full hover:bg-sunk"><Pencil size={15} /></button>}</div>
              <p className={`serif mt-4 text-3xl ${(a.balance ?? 0) < 0 ? 'text-bad' : ''}`}>{a.balance === null ? '—' : a.balance < 0 ? `−${rs(-a.balance)}` : rs(a.balance)}</p>
              {a.number && <p className="mt-1 font-mono text-xs text-mute">{a.number}</p>}
              <p className="mt-2 flex-1 text-xs text-mute">{takes.length ? `Receives: ${takes.join(', ')}` : 'Receives nothing by itself'}</p>
              {manage && <Button tone="ghost" className="mt-4 !h-9" onClick={() => setStatement(a)}>Statement</Button>}
            </section>
          );
        })}
      </div>
      {edit && <AccountDialog branchId={branchId} account={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onDone={done} />}
      {moving && q.data && <TransferDialog branchId={branchId} accounts={q.data.filter((a) => a.active)} onClose={() => setMoving(false)} onDone={done} />}
      {statement && <StatementDialog account={statement} onClose={() => setStatement(null)} />}
    </>
  );
}

function AccountDialog({ branchId, account: a, onClose, onDone }: { branchId: string; account: Account | null; onClose: () => void; onDone: () => void }) {
  const bank = !a || a.kind === 'bank' || a.kind === 'wallet';
  const [v, setV] = useState({ name: a?.name ?? '', kind: (a?.kind === 'wallet' ? 'wallet' : 'bank') as 'bank' | 'wallet', bankName: a?.bankName ?? '', title: a?.title ?? '', number: a?.number ?? '', takesCard: a?.takesCard ?? false, takesTransfer: a?.takesTransfer ?? true, takesOnline: a?.takesOnline ?? false, opening: a ? String(a.openingBalance / 100) : '', active: a?.active ?? true });
  const set = (p: Partial<typeof v>) => setV((x) => ({ ...x, ...p }));
  const neg = v.opening.trim().startsWith('-');
  const n = v.opening.trim() ? amountOf(v.opening.trim().replace(/^-/, '')) : 0;
  const opening = n === null ? null : neg ? -n : n;
  const save = useMutation({
    mutationFn: async () => {
      const own = bank ? { bankName: v.bankName.trim(), title: v.title.trim(), number: v.number.trim(), takesCard: v.takesCard, takesTransfer: v.takesTransfer, takesOnline: v.takesOnline } : {};
      const money = a?.kind === 'cash' ? {} : { openingBalance: opening! };
      if (!a) return ok(await api.POST('/branches/{id}/accounts', { params: { path: { id: branchId } }, body: { name: v.name.trim(), kind: v.kind, ...own, ...money } }));
      return ok(await api.PATCH('/accounts/{id}', { params: { path: { id: a.id } }, body: { name: v.name.trim(), ...own, ...money, ...(a.key ? {} : { active: v.active }) } }));
    },
    onSuccess: onDone,
  });
  const flag = (k: 'takesCard' | 'takesTransfer' | 'takesOnline', title: string, text: string) => <label className="flex items-center justify-between gap-3 py-2.5 text-sm"><span><b className="block font-medium">{title}</b><span className="text-xs text-mute">{text}</span></span><Toggle label={title} checked={v[k]} onChange={(x) => set({ [k]: x })} /></label>;
  return (
    <Modal open onClose={onClose} title={a ? `Edit ${a.name}` : 'Add an account'} width="max-w-xl">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (v.name.trim() && opening !== null) save.mutate(); }}>
        {!a && <div className="grid grid-cols-2 gap-2">{([['bank', 'Bank account'], ['wallet', 'Mobile wallet']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={v.kind === k} onClick={() => set({ kind: k })} className={`h-11 rounded-2xl border-2 text-sm font-semibold ${v.kind === k ? 'border-acc bg-acc/10 text-acc' : 'border-line text-mute'}`}>{l}</button>)}</div>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" hint="What your team calls it."><input className="input" required maxLength={60} placeholder="Meezan current" value={v.name} onChange={(e) => set({ name: e.target.value })} /></Field>
          {a?.kind !== 'cash' && <Field label="Balance when you started (Rs.)" hint="What was in it before this system began counting." error={opening === null ? 'Enter rupees' : null}><input className="input" inputMode="decimal" maxLength={12} placeholder="0" value={v.opening} onChange={(e) => set({ opening: e.target.value })} /></Field>}
          {bank && <><Field label="Bank or service"><input className="input" maxLength={60} placeholder="Meezan Bank" value={v.bankName} onChange={(e) => set({ bankName: e.target.value })} /></Field><Field label="Account title"><input className="input" maxLength={80} value={v.title} onChange={(e) => set({ title: e.target.value })} /></Field><div className="sm:col-span-2"><Field label="Account number or IBAN" hint="Stored encrypted. The cashier sees it when a customer pays by transfer."><input className="input font-mono" maxLength={40} value={v.number} onChange={(e) => set({ number: e.target.value })} /></Field></div></>}
        </div>
        {bank && <div className="divide-y divide-line rounded-[16px] border border-line px-4">{flag('takesCard', 'Card payments go here', 'From the card machine. One account per branch.')}{flag('takesTransfer', 'Customers can transfer here', 'Offered at Point of sale.')}{flag('takesOnline', 'Online payments go here', 'For when Safepay or Easypaisa is switched on. One account per branch.')}</div>}
        {a && !a.key && <label className="flex items-center justify-between gap-3 text-sm"><span>In use</span><Toggle label="In use" checked={v.active} onChange={(active) => set({ active })} /></label>}
        <ErrorNote error={save.error} />
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={!v.name.trim() || opening === null} busy={save.isPending}>Save</Button></div>
      </form>
    </Modal>
  );
}

function TransferDialog({ branchId, accounts, onClose, onDone }: { branchId: string; accounts: Account[]; onClose: () => void; onDone: () => void }) {
  const cats = useQuery({ queryKey: ['expense-categories'], queryFn: loadCategories });
  const [v, setV] = useState({ from: accounts.find((a) => a.key === 'foodpanda')?.id ?? '', to: accounts.find((a) => a.key === 'bank')?.id ?? '', amount: '', fee: '', cat: '', date: today(), note: '' });
  const set = (p: Partial<typeof v>) => setV((x) => ({ ...x, ...p }));
  const from = accounts.find((a) => a.id === v.from);
  const to = accounts.find((a) => a.id === v.to);
  const panda = from?.kind === 'foodpanda';
  const guess = cats.data?.find((c) => c.name === (panda ? 'Foodpanda commission' : 'Bank and card charges'))?.id ?? '';
  const cat = v.cat || guess;
  const amount = amountOf(v.amount);
  const fee = v.fee.trim() ? amountOf(v.fee) : 0;
  const cash = from?.kind === 'cash' || to?.kind === 'cash';
  const good = amount !== null && amount > 0 && fee !== null && v.from !== v.to && (fee === 0 || (v.from !== '' && cat !== ''));
  const key = useRef(idem());
  const go = useMutation({ mutationFn: async () => ok(await api.POST('/branches/{id}/transfers', { params: { path: { id: branchId }, header: { 'Idempotency-Key': key.current } }, body: { fromId: v.from || null, toId: v.to || null, amount: amount!, fee: fee!, ...(fee ? { feeCategoryId: cat } : {}), date: cash ? today() : v.date, note: v.note.trim() } })), onSuccess: onDone, onError: () => { key.current = idem(); } });
  const pick = (label: string, value: string, onChange: (x: string) => void) => <Field label={label}><Select className="input" value={value} onChange={(e) => onChange(e.target.value)}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}<option value="">Owner</option></Select></Field>;
  return (
    <Modal open onClose={onClose} title="Move money" width="max-w-xl">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (good) go.mutate(); }}>
        <p className="text-sm text-mute">Between accounts, or in from or out to the owner. When Foodpanda pays you, enter what reached your bank, and its commission as the fee.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {pick('From', v.from, (x) => set({ from: x }))}{pick('To', v.to, (x) => set({ to: x }))}
          <Field label={panda ? 'Amount that arrived (Rs.)' : 'Amount (Rs.)'}><input autoFocus data-focus className="input !h-12 text-lg" inputMode="decimal" maxLength={11} value={v.amount} onChange={(e) => set({ amount: e.target.value })} /></Field>
          <Field label={panda ? 'Commission they kept (Rs.)' : 'Fee (Rs.)'} hint="Recorded as an expense." error={fee === null ? 'Enter rupees' : null}><input className="input !h-12 text-lg" inputMode="decimal" maxLength={11} placeholder="0" value={v.fee} onChange={(e) => set({ fee: e.target.value })} /></Field>
          {!!fee && <Field label="Fee category"><Select className="input" value={cat} onChange={(e) => set({ cat: e.target.value })}>{cats.data?.filter((c) => c.active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>}
          {!cash && <Field label="Date"><DateInput className="input" max={today()} value={v.date} onChange={(e) => set({ date: e.target.value })} /></Field>}
          <Field label="Note (optional)"><input className="input" maxLength={200} value={v.note} onChange={(e) => set({ note: e.target.value })} /></Field>
        </div>
        {good && from?.balance != null && amount !== null && fee !== null && <p className="text-xs text-mute">{from.name} will have {rs(from.balance - amount - fee)} after this.</p>}
        <ErrorNote error={go.error} />
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={!good} busy={go.isPending}>Move money</Button></div>
      </form>
    </Modal>
  );
}

function StatementDialog({ account: a, onClose }: { account: Account; onClose: () => void }) {
  const { branchId } = useSession();
  const [r, setR] = useState({ from: addDays(today(), -29), to: today() });
  const [photo, setPhoto] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['statement', a.id, r], queryFn: () => loadStatement(a.id, r.from, r.to) });
  const info = useQuery({ queryKey: ['receipt-info', branchId], queryFn: () => loadDocumentInfo(branchId) });
  const report = q.data && statementReport(q.data);
  const photos = q.data?.rows.filter((x) => x.fileId) ?? [];
  return (
    <Modal open onClose={onClose} title={a.name} width="max-w-5xl">
      <div className="mb-4 flex flex-wrap items-center gap-2"><DateInput className="input w-auto" aria-label="From" max={r.to} value={r.from} onChange={(e) => setR({ ...r, from: e.target.value })} /><DateInput className="input w-auto" aria-label="To" min={r.from} value={r.to} onChange={(e) => setR({ ...r, to: e.target.value })} /><span className="ml-auto">{report && <ReportButtons report={report} info={info.data} />}</span></div>
      <ErrorNote error={q.error} />
      {photos.length > 0 && <div className="mb-4 flex flex-wrap gap-2">{photos.slice(-20).map((p) => <button key={p.fileId} type="button" onClick={() => setPhoto(p.fileId)} className="flex h-8 items-center gap-1.5 rounded-full border border-line px-3 text-xs hover:border-warn"><Camera size={13} /> {p.type === 'sale' ? p.text : (p.ref ?? 'Bill')}</button>)}</div>}
      {report && <ReportView report={report} info={info.data} />}
      {photo && <PhotoDialog id={photo} title="Screenshot" onClose={() => setPhoto(null)} />}
    </Modal>
  );
}

// ---------------------------------------------------------------- categories

function CategoriesTab() {
  const refresh = useRefresh();
  const q = useQuery({ queryKey: ['expense-categories'], queryFn: loadCategories });
  const [name, setName] = useState('');
  const [kind, setKind] = useState<'stock' | 'running'>('running');
  const add = useMutation({ mutationFn: async () => ok(await api.POST('/expense-categories', { body: { name: name.trim(), kind } })), onSuccess: () => { setName(''); refresh(); } });
  const change = useMutation({ mutationFn: async ({ id, ...v }: { id: string; name?: string; kind?: 'stock' | 'running'; active?: boolean }) => ok(await api.PATCH('/expense-categories/{id}', { params: { path: { id } }, body: v })), onSuccess: refresh });
  const group = (k: 'stock' | 'running', title: string, text: string) => (
    <Panel title={title}>
      <p className="-mt-2 mb-3 text-xs text-mute">{text}</p>
      <ul className="divide-y divide-line">{q.data?.filter((c) => c.kind === k).map((c) => <li key={c.id} className="flex items-center gap-3 py-2 text-sm"><input key={c.name} className="input !h-9 flex-1" maxLength={50} defaultValue={c.name} aria-label={`Name of ${c.name}`} onBlur={(e) => { const n = e.target.value.trim(); if (n && n !== c.name) change.mutate({ id: c.id, name: n }); else e.target.value = c.name; }} /><span className="w-16 text-right text-xs text-mute">{c.used} used</span><Toggle label={`${c.name} in use`} checked={c.active} onChange={(active) => change.mutate({ id: c.id, active })} /></li>)}</ul>
    </Panel>
  );
  return (
    <>
      <form className="card mb-4 flex flex-wrap items-end gap-3 p-5" onSubmit={(e) => { e.preventDefault(); if (name.trim()) add.mutate(); }}>
        <div className="min-w-56 flex-1"><Field label="New category"><input className="input" maxLength={50} value={name} onChange={(e) => setName(e.target.value)} placeholder="Generator fuel" /></Field></div>
        <Field label="Counts as"><Select className="input" value={kind} onChange={(e) => setKind(e.target.value as 'stock' | 'running')}><option value="running">Running cost</option><option value="stock">Stock and packaging</option></Select></Field>
        <Button type="submit" disabled={!name.trim()} busy={add.isPending}><Plus size={15} /> Add</Button>
      </form>
      <ErrorNote error={add.error ?? change.error ?? q.error} />
      <div className="grid gap-4 xl:grid-cols-2">{group('stock', 'Stock and packaging', 'The cost of what you sell. Taken off sales to show gross profit.')}{group('running', 'Running costs', 'Everything else it takes to run the café.')}</div>
    </>
  );
}
