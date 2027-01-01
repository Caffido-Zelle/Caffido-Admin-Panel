import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bike, Phone, Search, Store, Utensils, Wifi, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Empty, ErrorNote, Modal, PageHead, Seg } from '@/components/ui';
import { api, ok, type StaffOrder } from '@/lib/api';
import { OrderActions, RefundDialog, TakePayment } from '@/components/OrderActions';
import { ago, rs, statusLabel, when } from '@/lib/format';
import { paymentName, placeName } from '@/lib/money';
import { useLiveOrders } from '@/lib/live';
import { useSession } from '@/lib/session';
import { OrderRoute } from './Routes';
import { DateInput, Select } from '@/components/pickers';

type Status = StaffOrder['status'];
/** The next useful step for each status. The API's state machine is the authority; these are just the buttons. */
const NEXT: Partial<Record<Status, { to: Status; label: string }[]>> = {
  pending_confirmation: [{ to: 'placed', label: 'Confirmed by phone' }],
  placed: [{ to: 'accepted', label: 'Accept' }],
  accepted: [{ to: 'preparing', label: 'Start preparing' }],
  preparing: [{ to: 'ready', label: 'Ready' }],
};
const nextFor = (o: StaffOrder) => {
  if (o.status === 'ready') return o.method === 'delivery' && o.channel !== 'foodpanda' ? [{ to: 'out_for_delivery' as Status, label: 'Out for delivery' }] : [{ to: 'collected' as Status, label: o.channel === 'foodpanda' ? 'Given to Foodpanda' : 'Collected' }];
  if (o.status === 'out_for_delivery') return [{ to: 'delivered' as Status, label: 'Delivered' }];
  return NEXT[o.status] ?? [];
};
const COLUMNS: { key: string; title: string; statuses: Status[] }[] = [
  { key: 'new', title: 'New', statuses: ['pending_confirmation', 'placed'] },
  { key: 'kitchen', title: 'In the kitchen', statuses: ['accepted', 'preparing'] },
  { key: 'ready', title: 'Ready / on the way', statuses: ['ready', 'out_for_delivery'] },
];
const MethodIcon = ({ m }: { m: string }) => (m === 'delivery' ? <Bike size={14} /> : m === 'dinein' ? <Utensils size={14} /> : <Store size={14} />);

export function OrdersPage() {
  const { branchId } = useSession();
  const [tab, setTab] = useState<'live' | 'history'>('live');
  const live = useLiveOrders(branchId);
  return (
    <>
      <PageHead title="Orders" sub="Live kitchen flow and order history">
        <span className={`flex items-center gap-1.5 text-xs font-semibold ${live ? 'text-ok' : 'text-mute'}`}>
          {live ? <Wifi size={14} /> : <WifiOff size={14} />} {live ? 'Live' : 'Reconnecting…'}
        </span>
        <Seg options={[{ value: 'live', label: 'Live' }, { value: 'history', label: 'History' }] as const} value={tab} onChange={setTab} />
      </PageHead>
      {tab === 'live' ? <LiveBoard /> : <History />}
    </>
  );
}

function LiveBoard() {
  const { branchId, can } = useSession();
  const qc = useQueryClient();
  const [err, setErr] = useState<unknown>(null);
  const q = useQuery({
    queryKey: ['orders', branchId],
    enabled: !!branchId,
    // Live updates arrive through the order stream; this slower poll is only a safety net.
    refetchInterval: 60_000,
    queryFn: async () => ok(await api.GET('/branches/{id}/orders', { params: { path: { id: branchId } } })),
  });
  const [routeOf, setRouteOf] = useState<StaffOrder | null>(null);
  const move = useMutation({
    mutationFn: async ({ id, to }: { id: string; to: Status }) => ok(await api.POST('/orders/{id}/transition', { params: { path: { id } }, body: { to } })),
    onSuccess: () => {
      setErr(null);
      void qc.invalidateQueries({ queryKey: ['orders', branchId] });
      void qc.invalidateQueries({ queryKey: ['today', branchId] });
    },
    onError: setErr,
  });
  // An order that isn't paid asks for the money before it is handed over.
  const [refunding, setRefunding] = useState<StaffOrder | null>(null);
  const [paying, setPaying] = useState<{ order: StaffOrder; to: Status } | null>(null);
  const go = (o: StaffOrder, to: Status) => (o.due > 0 && (to === 'collected' || to === 'delivered') && can('orders.create.pos') ? setPaying({ order: o, to }) : move.mutate({ id: o.id, to }));
  const orders = q.data ?? [];
  return (
    <>
      <ErrorNote error={q.error ?? err} />
      {routeOf && <OrderRoute id={routeOf.id} number={routeOf.number} onClose={() => setRouteOf(null)} />}
      {refunding && <RefundDialog order={refunding} onClose={() => setRefunding(null)} onDone={() => setRefunding(null)} />}
      {paying && <TakePayment order={paying.order} onClose={() => setPaying(null)} onDone={() => { move.mutate({ id: paying.order.id, to: paying.to }); setPaying(null); }} />}
      {orders.length === 0 && !q.isPending ? (
        <Empty>No open orders right now.</Empty>
      ) : (
        <div className="grid gap-4 xl:grid-cols-3">
          {COLUMNS.map((c) => {
            const list = orders.filter((o) => c.statuses.includes(o.status));
            return (
              <section key={c.key} className="rounded-2xl bg-sunk p-3">
                <h2 className="flex items-center justify-between px-2 pb-3 pt-1 text-sm font-semibold">{c.title}<Badge>{list.length}</Badge></h2>
                <div className="space-y-3">
                  {list.map((o) => (
                    <article key={o.id} className={`card p-4 ${o.status === 'pending_confirmation' ? 'ring-2 ring-warn' : ''}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold">{o.number}</p>
                          <p className="flex items-center gap-1.5 text-xs text-mute"><MethodIcon m={o.method} /> {placeName(o.channel, o.method)}{o.sourceRef ? ` ${o.sourceRef}` : ''} · {ago(o.createdAt)}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-semibold">{rs(o.total)}</p>
                          <Badge tone={o.paymentStatus === 'paid' ? 'ok' : o.due > 0 ? 'warn' : 'mute'}>{o.paymentStatus === 'paid' && o.paidBy.length ? o.paidBy.map(paymentName).join(', ') : statusLabel(o.paymentStatus)}</Badge>
                        </div>
                      </div>
                      {o.status === 'pending_confirmation' && <p className="mt-2 text-xs font-semibold text-warn">First cash delivery from this number. Call to confirm before starting.</p>}
                      {o.customer && (
                        <div className="mt-3 rounded-xl bg-sunk px-3 py-2 text-xs">
                          <p className="font-semibold">{o.customer.name}</p>
                          {o.customer.phone && <a className="flex items-center gap-1 text-acc" href={`tel:${o.customer.phone}`}><Phone size={12} />{o.customer.phone}</a>}
                          {o.customer.address && <p className="text-mute">{o.customer.address}</p>}
                        </div>
                      )}
                      <ul className="mt-3 space-y-1 text-sm">
                        {o.items.map((i, n) => (
                          <li key={n}><b>{i.quantity}×</b> {i.name}{i.options.length > 0 && <span className="text-mute"> · {i.options.join(', ')}</span>}</li>
                        ))}
                      </ul>
                      {o.note && <p className="mt-2 rounded-lg bg-acc/10 px-2 py-1 text-xs">Note: {o.note}</p>}
                      {o.scheduledFor && <p className="mt-2 text-xs text-acc">Scheduled for {new Date(o.scheduledFor).toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' })}</p>}
                      {o.status === 'out_for_delivery' && can('dispatch.manage') && <button type="button" onClick={() => setRouteOf(o)} className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-acc hover:underline"><Bike size={14} /> Follow the route</button>}
                      {(o.edited || o.staffDiscount) && <p className="mt-2 text-xs font-semibold text-caramel">{[o.edited && 'Changed after it was placed', o.staffDiscount && `Discount ${rs(o.staffDiscount.amount)}`].filter(Boolean).join(' · ')}</p>}
                      {can('orders.transition') && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {nextFor(o).filter((n) => o.next.includes(n.to)).map((n) => (
                            <Button key={n.to} tone={n.to === 'cancelled' ? 'ghost' : 'primary'} className="h-9" busy={move.isPending && move.variables?.id === o.id && move.variables.to === n.to} onClick={() => go(o, n.to)}>
                              {n.label}
                            </Button>
                          ))}
                        </div>
                      )}
                      {can('orders.transition') && <div className="mt-2 border-t border-line pt-2"><OrderActions order={o} onCancelled={(x) => x.refundable > 0 && setRefunding(x)} /></div>}
                    </article>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}

const HISTORY_STATUSES = ['delivered', 'collected', 'cancelled', 'placed', 'accepted', 'preparing', 'ready', 'out_for_delivery', 'pending_confirmation'] as const;
type HistoryOrder = StaffOrder;

function History() {
  const { branchId, can } = useSession();
  const [routeOf, setRouteOf] = useState<HistoryOrder | null>(null);
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<HistoryOrder | null>(null);
  const [refunding, setRefunding] = useState<HistoryOrder | null>(null);
  const day = (d: string, end = false) => (d ? new Date(`${d}T${end ? '23:59:59' : '00:00:00'}+05:00`).toISOString() : undefined);
  const list = useInfiniteQuery({
    queryKey: ['history', branchId, status, from, to, q],
    enabled: !!branchId,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) =>
      ok(
        await api.GET('/branches/{id}/orders/history', {
          params: {
            path: { id: branchId },
            query: { limit: 50, ...(status && { status }), ...(from && { from: day(from) }), ...(to && { to: day(to, true) }), ...(q && { q }), ...(pageParam && { before: pageParam }) },
          },
        }),
      ),
    getNextPageParam: (last) => last.nextBefore ?? undefined,
  });
  const rows = list.data?.pages.flatMap((p) => p.orders) ?? [];
  const total = rows.reduce((n, o) => n + (o.status === 'cancelled' ? 0 : o.total), 0);
  return (
    <section className="card p-5">
      <form className="mb-4 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); setQ(search.trim()); }}>
        <label className="relative">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-mute" />
          <input className="input w-64 pl-9" placeholder="Order number or mobile number" value={search} onChange={(e) => setSearch(e.target.value)} maxLength={20} aria-label="Search orders" />
        </label>
        <Select className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status">
          <option value="">All statuses</option>
          {HISTORY_STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
        </Select>
        <label className="text-xs text-mute">From<DateInput className="input mt-1 w-auto" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="text-xs text-mute">To<DateInput className="input mt-1 w-auto" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <Button type="submit" tone="ghost">Search</Button>
        {(q || status || from || to) && <Button tone="quiet" onClick={() => { setSearch(''); setQ(''); setStatus(''); setFrom(''); setTo(''); }}>Clear</Button>}
        <span className="ml-auto text-sm text-mute">{rows.length} orders · {rs(total)} (excluding cancelled)</span>
      </form>
      <ErrorNote error={list.error} />
      <div className="-mx-1 overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wider text-mute">
              {['Order', 'When', 'Customer', 'Type', 'Items', 'Total', 'Status'].map((h) => <th key={h} className="border-b border-line px-3 py-2.5 font-semibold">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => (
              <tr key={o.id} className="cursor-pointer hover:bg-sunk" onClick={() => setOpen(o)}>
                <td className="border-b border-line/70 px-3 py-3 font-semibold">{o.number}</td>
                <td className="border-b border-line/70 px-3 py-3 text-mute">{when(o.createdAt)}</td>
                <td className="border-b border-line/70 px-3 py-3">{o.customer?.name ?? <span className="text-mute">{o.channel === 'pos' ? 'Walk-in' : '—'}</span>}</td>
                <td className="border-b border-line/70 px-3 py-3">{placeName(o.channel, o.method)}</td>
                <td className="border-b border-line/70 px-3 py-3 text-mute">{o.items.reduce((n, i) => n + i.quantity, 0)}</td>
                <td className="border-b border-line/70 px-3 py-3 font-semibold">{rs(o.total)}</td>
                <td className="border-b border-line/70 px-3 py-3"><Badge tone={o.status === 'cancelled' ? 'bad' : ['delivered', 'collected'].includes(o.status) ? 'ok' : 'warn'}>{statusLabel(o.status)}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 0 && !list.isPending && <p className="py-10 text-center text-sm text-mute">No orders match.</p>}
      {list.hasNextPage && <Button tone="ghost" className="mt-4" busy={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>Load more</Button>}
      {routeOf && <OrderRoute id={routeOf.id} number={routeOf.number} onClose={() => setRouteOf(null)} />}
      {refunding && <RefundDialog order={refunding} onClose={() => setRefunding(null)} onDone={(x) => { setRefunding(null); setOpen(x); void list.refetch(); }} />}
      {open && (
        <Modal open onClose={() => setOpen(null)} title={`${open.number} · ${statusLabel(open.status)}`}>
          <p className="text-sm text-mute">{when(open.createdAt)} · {placeName(open.channel, open.method)}{open.sourceRef ? ` ${open.sourceRef}` : ''} · {statusLabel(open.paymentStatus)}{open.paidBy.length ? ` (${open.paidBy.map(paymentName).join(', ')})` : ''}</p>
          {open.cancelReason && <p className="mt-1 text-sm text-bad">Cancelled: {open.cancelReason}</p>}
          {open.customer && (
            <div className="mt-3 rounded-xl bg-sunk px-3 py-2 text-sm">
              <b>{open.customer.name}</b>
              {open.customer.phone && <a className="ml-2 text-acc" href={`tel:${open.customer.phone}`}>{open.customer.phone}</a>}
              {open.customer.address && <p className="text-mute">{open.customer.address}</p>}
            </div>
          )}
          <ul className="mt-3 divide-y divide-line text-sm">
            {open.items.map((i, n) => (
              <li key={n} className="flex justify-between gap-3 py-2">
                <span><b>{i.quantity}×</b> {i.name}{i.options.length > 0 && <span className="block text-xs text-mute">{i.options.join(' · ')}</span>}</span>
                <span>{rs(i.lineTotal)}</span>
              </li>
            ))}
          </ul>
          {open.note && <p className="mt-2 rounded-lg bg-acc/10 px-2 py-1 text-xs">Note: {open.note}</p>}
          <dl className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
            <div className="flex justify-between"><dt className="text-mute">Subtotal</dt><dd>{rs(open.subtotal)}</dd></div>
            {open.discount > 0 && <div className="flex justify-between"><dt className="text-mute">Discount</dt><dd>−{rs(open.discount)}</dd></div>}
            <div className="flex justify-between"><dt className="text-mute">Sales tax</dt><dd>{rs(open.tax)}</dd></div>
            {open.deliveryFee > 0 && <div className="flex justify-between"><dt className="text-mute">Delivery</dt><dd>{rs(open.deliveryFee)}</dd></div>}
            <div className="flex justify-between font-semibold"><dt>Total</dt><dd>{rs(open.total)}</dd></div>
          </dl>
          {can('orders.transition') && <div className="mt-4 border-t border-line pt-4"><OrderActions order={open} onDone={setOpen} onCancelled={(x) => x.refundable > 0 && setRefunding(x)} /></div>}
          {open.method === 'delivery' && open.channel !== 'foodpanda' && can('dispatch.manage') && <Button tone="ghost" className="mt-4 w-full" onClick={() => { setRouteOf(open); setOpen(null); }}><Bike size={16} /> See the delivery route</Button>}
        </Modal>
      )}
    </section>
  );
}
