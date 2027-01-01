import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Banknote, FileText, Minus, Pencil, Percent, Plus, Search, Trash2, Undo2 } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useApproval } from '@/components/Approval';
import { type Discount, discountBody, DiscountPick, discountText } from '@/components/money/DiscountPick';
import { CASH, type Payment, paymentBody, PaymentPick, paymentReady } from '@/components/money/PaymentPick';
import { type Deal, DealPicker, OptionPicker, type Product } from '@/components/pos/MenuPick';
import { Button, ErrorNote, Field, Modal } from '@/components/ui';
import { api, idem, ok, type StaffOrder } from '@/lib/api';
import { rs } from '@/lib/format';
import { amountOf, loadAccounts, loadDocumentInfo } from '@/lib/money';
import { useSession } from '@/lib/session';

type Kind = 'edit' | 'pay' | 'refund' | 'cancel' | null;
const EDITABLE = ['pending_confirmation', 'placed', 'accepted', 'preparing', 'ready'];

const useRefresh = () => {
  const qc = useQueryClient();
  return () => { for (const k of ['orders', 'history', 'today', 'drawer', 'overview', 'dispatch']) void qc.invalidateQueries({ queryKey: [k] }); };
};

/** Everything that can be done with one order besides moving it along: change it, take money, give money back, cancel, invoice. */
export function OrderActions({ order: o, onDone, onCancelled }: { order: StaffOrder; onDone?: (o: StaffOrder) => void; /** A cancelled order leaves the live board at once, so the page itself asks for the refund. */ onCancelled: (o: StaffOrder) => void }) {
  const { can } = useSession();
  const refresh = useRefresh();
  const [open, setOpen] = useState<Kind>(null);
  const invoice = useMutation({ mutationFn: async () => { const [info, { saveInvoice }] = await Promise.all([loadDocumentInfo(o.branchId), import('@/lib/documents')]); await saveInvoice(o, info); } });
  const done = (next?: StaffOrder) => { refresh(); setOpen(null); if (next) onDone?.(next); };
  const active = o.status !== 'cancelled';
  const small = '!h-9 !px-3.5 text-xs';
  const settled = o.paymentStatus === 'refunded' || o.paymentStatus === 'partially_refunded';
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {o.due > 0 && can('orders.create.pos') && o.channel !== 'foodpanda' && <Button tone="primary" className={small} onClick={() => setOpen('pay')}><Banknote size={14} /> Take {rs(o.due)}</Button>}
        {o.overpaid > 0 && <Button tone="primary" className={small} onClick={() => setOpen('refund')}><Undo2 size={14} /> Give back {rs(o.overpaid)}</Button>}
        {EDITABLE.includes(o.status) && !settled && (can('orders.edit') || can('orders.discount')) && <Button tone="ghost" className={small} onClick={() => setOpen('edit')}><Pencil size={14} /> Change</Button>}
        {o.refundable > 0 && o.overpaid === 0 && (!active || can('orders.refund') || can('orders.create.pos')) && (active ? ['delivered', 'collected', 'ready'].includes(o.status) : true) && <Button tone={active ? 'ghost' : 'primary'} className={small} onClick={() => setOpen('refund')}><Undo2 size={14} /> Refund</Button>}
        {o.next.includes('cancelled') && <Button tone="ghost" className={`${small} hover:!border-bad hover:text-bad`} onClick={() => setOpen('cancel')}><Ban size={14} /> Cancel</Button>}
        {can('orders.create.pos') && <Button tone="ghost" className={small} busy={invoice.isPending} onClick={() => invoice.mutate()}><FileText size={14} /> Invoice</Button>}
      </div>
      <ErrorNote error={invoice.error} />
      {open === 'pay' && <TakePayment order={o} onClose={() => setOpen(null)} onDone={done} />}
      {open === 'refund' && <RefundDialog order={o} onClose={() => setOpen(null)} onDone={done} />}
      {open === 'cancel' && <CancelDialog order={o} onClose={() => setOpen(null)} onDone={(next) => { done(next); onCancelled(next); }} />}
      {open === 'edit' && <OrderEditor order={o} onClose={() => setOpen(null)} onDone={done} />}
    </>
  );
}

/** Takes the money still due. */
export function TakePayment({ order: o, onClose, onDone }: { order: StaffOrder; onClose: () => void; onDone: (o: StaffOrder) => void }) {
  const [p, setP] = useState<Payment>(CASH);
  const key = useRef(idem());
  const pay = useMutation({ mutationFn: async () => ok(await api.POST('/orders/{id}/payment', { params: { path: { id: o.id }, header: { 'Idempotency-Key': key.current } }, body: paymentBody(p) })), onSuccess: onDone, onError: () => { key.current = idem(); } });
  return (
    <Modal open onClose={onClose} title={`Payment · ${o.number}`} width="max-w-md">
      <div className="mb-4 flex items-baseline justify-between"><span className="text-mute">To pay</span><span className="serif text-4xl">{rs(o.due)}</span></div>
      <PaymentPick branchId={o.branchId} value={p} onChange={setP} />
      <div className="mt-3"><ErrorNote error={pay.error} /></div>
      <Button className="mt-4 !h-12 w-full" busy={pay.isPending} disabled={!paymentReady(p)} onClick={() => pay.mutate()}>Money received</Button>
    </Modal>
  );
}

export function RefundDialog({ order: o, onClose, onDone }: { order: StaffOrder; onClose: () => void; onDone: (o: StaffOrder) => void }) {
  const { can } = useSession();
  const approval = useApproval(o.branchId);
  const over = o.overpaid > 0;
  const most = over ? o.overpaid : o.refundable;
  const [text, setText] = useState(String(most / 100));
  const [reason, setReason] = useState(over ? 'Order changed' : o.status === 'cancelled' ? 'Order cancelled' : '');
  const q = useQuery({ queryKey: ['accounts', o.branchId], enabled: can('expenses.add'), queryFn: () => loadAccounts(o.branchId) });
  const accounts = (q.data ?? []).filter((a) => a.active && a.kind !== 'foodpanda');
  const [from, setFrom] = useState('');
  const key = useRef(idem());
  const amount = amountOf(text);
  const good = amount !== null && amount > 0 && amount <= most && reason.trim().length >= 3;
  const go = useMutation({
    mutationFn: async () => {
      const send = async (token?: string) => ok(await api.POST('/orders/{id}/refund', { params: { path: { id: o.id }, header: { 'Idempotency-Key': key.current } }, body: { amount: amount!, reason: reason.trim(), ...(from ? { accountId: from } : {}), ...(token ? { approval: token } : {}) } }));
      // The server knows whether this refund was already agreed to; it asks only when a code is needed.
      try { return await send(); } catch (e) {
        if ((e as { code?: string }).code !== 'approval_required') throw e;
        const token = await approval.ask(['refund']);
        if (!token) return null;
        key.current = idem();
        return send(token);
      }
    },
    onSuccess: (r) => r && onDone(r),
    onError: () => { key.current = idem(); },
  });
  return (
    <Modal open onClose={onClose} title={`${over ? 'Give money back' : 'Refund'} · ${o.number}`} width="max-w-md">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (good) go.mutate(); }}>
        <p className="text-sm text-mute">{over ? 'The order became cheaper after it was paid.' : `Up to ${rs(most)} can be given back. Paid by ${o.paidBy.join(', ').replace('card_counter', 'card').replace('bank_transfer', 'bank transfer')}.`}</p>
        <Field label="Amount (Rs.)"><input className="input !h-12 text-lg" inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} maxLength={10} /></Field>
        {accounts.length > 1 && o.channel !== 'foodpanda' && <fieldset><legend className="mb-2 text-sm font-medium">Paid back from</legend><div className="flex flex-wrap gap-2">{accounts.map((a) => <button key={a.id} type="button" aria-pressed={(from || accounts.find((x) => x.key === 'cash')?.id) === a.id} onClick={() => setFrom(a.id)} className={`h-9 rounded-full border px-3.5 text-xs font-semibold ${(from || accounts.find((x) => x.key === 'cash')?.id) === a.id ? 'border-acc bg-acc text-onacc' : 'border-line'}`}>{a.name}</button>)}</div></fieldset>}
        <Field label="Reason"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Wrong item, spilled…" /></Field>
        <ErrorNote error={go.error} />
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Not now</Button><Button type="submit" disabled={!good} busy={go.isPending}>{amount !== null && good ? `Give back ${rs(amount)}` : 'Give back'}</Button></div>
      </form>
      {approval.dialog}
    </Modal>
  );
}

const REASONS = ['Customer changed their mind', 'Ordered by mistake', 'Item not available', 'Customer didn’t come'];
function CancelDialog({ order: o, onClose, onDone }: { order: StaffOrder; onClose: () => void; onDone: (o: StaffOrder) => void }) {
  const approval = useApproval(o.branchId);
  const [reason, setReason] = useState('');
  const isNew = o.status === 'placed' || o.status === 'pending_confirmation';
  const go = useMutation({
    mutationFn: async () => {
      const token = isNew ? undefined : await approval.ask(['cancel']);
      if (token === null) return null;
      ok(await api.POST('/orders/{id}/transition', { params: { path: { id: o.id } }, body: { to: 'cancelled', note: reason.trim(), ...(token ? { approval: token } : {}) } }));
      return ok(await api.GET('/orders/{id}', { params: { path: { id: o.id } } })) as StaffOrder;
    },
    onSuccess: (r) => r && onDone(r),
  });
  return (
    <Modal open onClose={onClose} title={`Cancel ${o.number}?`} width="max-w-md">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (reason.trim()) go.mutate(); }}>
        <p className="text-sm text-mute">The whole order is cancelled and can’t be brought back.{o.refundable > 0 ? ` Next you can give back the ${rs(o.refundable)} that was paid.` : ''} To take off only some items, use Change instead.</p>
        <div className="flex flex-wrap gap-2">{REASONS.map((r) => <button key={r} type="button" aria-pressed={reason === r} onClick={() => setReason(r)} className={`h-9 rounded-full border px-3.5 text-xs font-semibold ${reason === r ? 'border-acc bg-acc text-onacc' : 'border-line text-mute'}`}>{r}</button>)}</div>
        <Field label="Why?"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={280} /></Field>
        <ErrorNote error={go.error} />
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Keep the order</Button><Button tone="danger" type="submit" disabled={!reason.trim()} busy={go.isPending}>Cancel the order</Button></div>
      </form>
      {approval.dialog}
    </Modal>
  );
}

type Added = { key: string; name: string; detail: string; quantity: number; line: { productId: string; optionIds: string[] } | { dealId: string; picks: string[]; large?: boolean[] } };

/** Changes the items, quantities and discount of an open order. */
function OrderEditor({ order: o, onClose, onDone }: { order: StaffOrder; onClose: () => void; onDone: (o: StaffOrder) => void }) {
  const { can } = useSession();
  const approval = useApproval(o.branchId);
  const mayEdit = can('orders.edit');
  const [qty, setQty] = useState<Record<string, number>>(() => Object.fromEntries(o.items.map((i) => [i.id, i.quantity])));
  const [added, setAdded] = useState<Added[]>([]);
  const was: Discount | null = o.staffDiscount ? { kind: o.staffDiscount.kind, value: o.staffDiscount.value, reason: o.staffDiscount.reason ?? '' } : null;
  const [discount, setDiscount] = useState<Discount | null>(was);
  const [reason, setReason] = useState('');
  const [adding, setAdding] = useState(false);
  const key = useRef(idem());
  const changed = added.length > 0 || o.items.some((i) => qty[i.id] !== i.quantity);
  const newDiscount = JSON.stringify(discount) !== JSON.stringify(was);
  const left = o.items.reduce((n, i) => n + (qty[i.id] ?? 0), 0) + added.reduce((n, a) => n + a.quantity, 0);
  const save = useMutation({
    mutationFn: async () => {
      const send = async (token?: string) =>
        ok(await api.POST('/orders/{id}/edit', {
          params: { path: { id: o.id }, header: { 'Idempotency-Key': key.current } },
          body: {
            keep: o.items.map((i) => ({ itemId: i.id, quantity: qty[i.id] ?? 0 })),
            add: added.map((a) => ({ ...a.line, quantity: a.quantity })),
            ...(newDiscount ? { discount: discount ? discountBody(discount) : null } : {}),
            ...(reason.trim() ? { reason: reason.trim() } : {}),
            ...(token ? { approval: token } : {}),
          },
        }));
      try { return await send(); } catch (e) {
        if ((e as { code?: string }).code !== 'approval_required') throw e;
        const token = await approval.ask([...(changed ? ['edit' as const] : []), ...(newDiscount && discount ? ['discount' as const] : [])]);
        if (!token) return null;
        key.current = idem();
        return send(token);
      }
    },
    onSuccess: (r) => r && onDone(r),
    onError: () => { key.current = idem(); },
  });
  const step = (n: number, set: (v: number) => void, name: string) => (
    <span className="flex items-center rounded-full bg-sunk p-0.5">
      <button type="button" disabled={!mayEdit || n === 0} onClick={() => set(n - 1)} aria-label={`One less ${name}`} className="grid size-9 place-items-center rounded-full hover:bg-panel disabled:opacity-40">{n === 1 ? <Trash2 size={14} className="text-bad" /> : <Minus size={14} />}</button>
      <span className="w-6 text-center text-sm font-bold tabular-nums">{n}</span>
      <button type="button" disabled={!mayEdit || n >= 50} onClick={() => set(n + 1)} aria-label={`One more ${name}`} className="grid size-9 place-items-center rounded-full hover:bg-panel disabled:opacity-40"><Plus size={14} /></button>
    </span>
  );
  return (
    <Modal open onClose={onClose} title={`Change ${o.number}`} width="max-w-xl">
      <ul className="divide-y divide-line">
        {o.items.map((i) => {
          const n = qty[i.id] ?? 0;
          return (
            <li key={i.id} className={`flex items-center gap-3 py-2.5 ${n === 0 ? 'opacity-50' : ''}`}>
              <span className="min-w-0 flex-1 text-sm"><b className={`block ${n === 0 ? 'line-through' : ''}`}>{i.name}</b>{i.options.length > 0 && <span className="block text-xs text-mute">{i.options.join(' · ')}</span>}<span className="text-xs text-mute">{rs(i.unitPrice)} each</span></span>
              {step(n, (v) => setQty({ ...qty, [i.id]: v }), i.name)}
            </li>
          );
        })}
        {added.map((a, k) => (
          <li key={a.key} className="flex items-center gap-3 py-2.5">
            <span className="min-w-0 flex-1 text-sm"><b className="block">{a.name} <span className="rounded-full bg-ok/15 px-2 py-0.5 text-[10px] font-semibold text-ok">New</span></b>{a.detail && <span className="block text-xs text-mute">{a.detail}</span>}</span>
            {step(a.quantity, (v) => setAdded(v === 0 ? added.filter((_, j) => j !== k) : added.map((x, j) => (j === k ? { ...x, quantity: v } : x))), a.name)}
          </li>
        ))}
      </ul>
      {mayEdit && <Button tone="ghost" className="mt-3 w-full" onClick={() => setAdding(true)}><Plus size={15} /> Add an item</Button>}
      {can('orders.discount') && <div className="mt-3 grid"><DiscountPick value={discount} onChange={setDiscount} /></div>}
      {!can('orders.discount') && was && <p className="mt-3 flex items-center gap-2 text-sm text-mute"><Percent size={14} /> Discount {discountText(was)}</p>}
      <div className="mt-3"><Field label="Reason (optional)"><input className="input" maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Customer wants something else" /></Field></div>
      <p className="mt-3 rounded-xl bg-sunk p-3 text-xs text-mute">{o.paymentStatus === 'paid' ? 'This order is paid. After saving you’ll see how much more to take, or how much to give back.' : 'The new total is worked out when you save.'}{o.status === 'ready' && ' If you add something, the order goes back to the kitchen.'}</p>
      {left === 0 && <p role="alert" className="mt-2 text-xs text-bad">Nothing is left. Cancel the order instead.</p>}
      <div className="mt-3"><ErrorNote error={save.error} /></div>
      <div className="mt-4 flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Close</Button><Button disabled={(!changed && !newDiscount) || left === 0} busy={save.isPending} onClick={() => save.mutate()}>Save changes</Button></div>
      {adding && <AddItem order={o} onClose={() => setAdding(false)} onAdd={(a) => { setAdded([...added, a]); setAdding(false); }} />}
      {approval.dialog}
    </Modal>
  );
}

/** Picks one item or deal from the menu of the place the order came from. */
function AddItem({ order: o, onClose, onAdd }: { order: StaffOrder; onClose: () => void; onAdd: (a: Added) => void }) {
  const channel = o.channel === 'pos' ? 'counter' : o.channel;
  const menu = useQuery({
    queryKey: ['order-menu', o.branchId, channel],
    queryFn: async () => (channel === 'web' || channel === 'app' ? ok(await api.GET('/menu', { params: { query: { branchId: o.branchId, channel } } })) : ok(await api.GET('/pos/menu', { params: { query: { branchId: o.branchId, source: channel } } }))),
  });
  const [q, setQ] = useState('');
  const [item, setItem] = useState<Product | null>(null);
  const [deal, setDeal] = useState<Deal | null>(null);
  const byId = useMemo(() => new Map((menu.data?.categories ?? []).flatMap((c) => c.products.map((p) => [p.id, { p, c }] as const))), [menu.data]);
  const term = q.trim().toLowerCase();
  const items = [...byId.values()].filter(({ p, c }) => `${p.name} ${c.name}`.toLowerCase().includes(term));
  const deals = (menu.data?.deals ?? []).filter((d) => d.availableNow && d.methods.includes(o.method) && d.name.toLowerCase().includes(term));
  const put = (name: string, detail: string, line: Added['line']) => onAdd({ key: crypto.randomUUID(), name, detail, quantity: 1, line });
  return (
    <Modal open onClose={onClose} title="Add an item" width="max-w-lg">
      <label className="relative block"><Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-mute" /><input autoFocus data-focus className="input !h-11 !pl-10" placeholder="Search the menu" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search the menu" /></label>
      <ErrorNote error={menu.error} />
      <ul className="mt-3 max-h-[50dvh] divide-y divide-line overflow-y-auto">
        {deals.map((d) => <li key={d.id}><button type="button" onClick={() => setDeal(d)} className="flex w-full items-center justify-between gap-3 px-1 py-2.5 text-left text-sm hover:bg-sunk"><span><b>{d.name}</b><span className="block text-xs text-mute">Deal</span></span><span>{rs(d.price)}</span></button></li>)}
        {items.map(({ p, c }) => {
          const off = !p.available ? 'Sold out' : !p.methods.includes(o.method) ? 'Not for this kind of order' : null;
          return <li key={p.id}><button type="button" disabled={off !== null} onClick={() => (p.optionGroups.some((g) => g.options.length) ? setItem(p) : put(p.name, '', { productId: p.id, optionIds: [] }))} className="flex w-full items-center justify-between gap-3 px-1 py-2.5 text-left text-sm hover:bg-sunk disabled:opacity-45"><span><b>{p.name}</b><span className="block text-xs text-mute">{off ?? c.name}</span></span><span>{rs(p.basePrice)}</span></button></li>;
        })}
      </ul>
      {item && <OptionPicker product={item} category={byId.get(item.id)?.c.key ?? ''} method={o.method} onClose={() => setItem(null)} onAdd={(optionIds, detail) => put(item.name, detail, { productId: item.id, optionIds })} />}
      {deal && <DealPicker deal={deal} byId={byId} onClose={() => setDeal(null)} onAdd={(picks, large, detail) => put(deal.name, detail, { dealId: deal.id, picks, ...(large.some(Boolean) ? { large } : {}) })} />}
    </Modal>
  );
}
