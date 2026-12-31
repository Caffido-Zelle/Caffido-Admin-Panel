import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Phone, Search } from 'lucide-react';
import { useState } from 'react';
import { Panel } from '@/components/kit';
import { Badge, Button, ErrorNote, Field, Modal, PageHead, Seg, Toggle } from '@/components/ui';
import { api, type CustomerRow, ok } from '@/lib/api';
import { rs, statusLabel, when } from '@/lib/format';
import { useSession } from '@/lib/session';

type Segment = CustomerRow['segment'];
const SEG_LABEL: Record<Segment, string> = { vip: 'VIP', loyal: 'Loyal', new: 'New', at_risk: 'At risk', regular: 'Regular' };
const SEG_TONE: Record<Segment, 'ok' | 'warn' | 'bad' | 'mute' | 'acc'> = { vip: 'warn', loyal: 'acc', new: 'ok', at_risk: 'bad', regular: 'mute' };
const ago = (iso: string) => {
  const d = Math.round((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : d < 30 ? `${d} days ago` : when(iso);
};

/** Customers: everyone who ordered, by mobile number, with segments as in the approved design. */
export function CustomersPage() {
  const [seg, setSeg] = useState<'all' | Segment>('all');
  const [phone, setPhone] = useState('');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ['customers', seg, search],
    queryFn: async () => ok(await api.GET('/admin/customers', { params: { query: { ...(seg !== 'all' ? { segment: seg } : {}), ...(search ? { phone: search } : {}) } } })),
  });
  const d = q.data;
  return (
    <>
      <PageHead title="Customers" sub={d ? `${d.summary.total.toLocaleString()} customers · ${d.summary.repeatRatePct}% order again · ${d.summary.new30} new in 30 days` : 'Everyone who ordered, by mobile number'}>
        <Seg options={[{ value: 'all', label: 'All' }, { value: 'vip', label: 'VIP' }, { value: 'loyal', label: 'Loyal' }, { value: 'new', label: 'New' }, { value: 'at_risk', label: 'At risk' }] as const} value={seg} onChange={setSeg} />
      </PageHead>
      <Panel>
        <form className="mb-4 flex max-w-md gap-2" onSubmit={(e) => { e.preventDefault(); setSearch(phone.trim()); }}>
          <label className="relative flex-1"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-mute" /><input className="input pl-9" placeholder="Find by mobile number" value={phone} onChange={(e) => { setPhone(e.target.value); if (!e.target.value) setSearch(''); }} maxLength={20} aria-label="Mobile number" /></label>
          <Button type="submit" tone="ghost">Search</Button>
        </form>
        <ErrorNote error={q.error} />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead><tr className="text-left text-xs uppercase tracking-wider text-mute"><th className="py-2">Customer</th><th>Orders</th><th>Lifetime spend</th><th>Segment</th><th>Last order</th></tr></thead>
            <tbody>
              {d?.customers.map((c) => (
                <tr key={c.key} className="cursor-pointer border-t border-line hover:bg-line/30" onClick={() => setOpen(c.key)}>
                  <td className="py-2.5">
                    <span className="flex items-center gap-3">
                      <span className="grid size-9 place-items-center rounded-full bg-acc text-sm font-bold text-onacc">{(c.name ?? '?').trim()[0]?.toUpperCase()}</span>
                      <span><b className="block font-medium">{c.name ?? 'Guest'}</b><span className="text-xs text-mute">{c.phoneMasked}</span></span>
                      {c.codBlocked && <Badge tone="bad">No cash on delivery</Badge>}
                    </span>
                  </td>
                  <td>{c.orders}</td>
                  <td className="font-semibold">{rs(c.spend)}</td>
                  <td><Badge tone={SEG_TONE[c.segment]}>{SEG_LABEL[c.segment]}</Badge></td>
                  <td className="text-mute">{ago(c.lastOrderAt)}</td>
                </tr>
              ))}
              {d && d.customers.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-mute">{search ? 'No orders from that number.' : 'No customers in this group yet.'}</td></tr>}
            </tbody>
          </table>
        </div>
        {d?.truncated && <p className="mt-3 text-xs text-mute">Showing the 200 most recent. Use a segment or search by number to narrow it down.</p>}
        <p className="mt-4 text-xs text-mute">VIP: 10+ orders or Rs. 20,000+ spent · Loyal: 4+ orders · New: first order in the last 30 days · At risk: 2+ orders but none in 30 days.</p>
      </Panel>
      {open && <CustomerModal k={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function CustomerModal({ k, onClose }: { k: string; onClose: () => void }) {
  const { can } = useSession();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['customer', k], queryFn: async () => ok(await api.GET('/admin/customers/{key}', { params: { path: { key: k } } })) });
  const c = q.data;
  const [note, setNote] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: async (body: { codBlocked?: boolean; note?: string }) => ok(await api.PATCH('/admin/customers/{key}', { params: { path: { key: k } }, body })),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['customer', k] }); void qc.invalidateQueries({ queryKey: ['customers'] }); setNote(null); },
  });
  return (
    <Modal open onClose={onClose} title={c?.name ?? 'Customer'} width="max-w-2xl">
      <ErrorNote error={q.error} />
      {c && (
        <div className="space-y-4 text-sm">
          <div className="flex flex-wrap items-center gap-3">
            <Badge tone={SEG_TONE[c.segment]}>{SEG_LABEL[c.segment]}</Badge>
            {c.phone && <a href={`tel:${c.phone}`} className="flex items-center gap-1.5 font-semibold"><Phone size={14} />{c.phone}</a>}
            <span className="text-xs text-mute">Customer since {when(c.firstOrderAt)}</span>
          </div>
          <div className="grid grid-cols-3 gap-3 text-center">
            {[['Lifetime', rs(c.spend)], ['Orders', String(c.orders)], ['Average order', rs(c.averageOrder)]].map(([l, v]) => (
              <div key={l} className="rounded-[14px] border border-line p-3"><div className="text-xs text-mute">{l}</div><div className="serif text-lg">{v}</div></div>
            ))}
          </div>
          {c.favourites.length > 0 && (
            <div><p className="mb-2 text-xs font-semibold text-mute">Favourites</p><div className="flex flex-wrap gap-2">{c.favourites.map((f) => <Badge key={f.name} tone="warn">{f.name} × {f.quantity}</Badge>)}</div></div>
          )}
          <div>
            <p className="mb-2 text-xs font-semibold text-mute">Orders</p>
            <ul className="max-h-56 divide-y divide-line overflow-auto rounded-[14px] border border-line">
              {c.orderHistory.map((o) => (
                <li key={o.id} className="flex items-center gap-3 px-3 py-2"><b className="w-20">{o.number}</b><span className="flex-1 text-xs text-mute">{when(o.createdAt)} · {statusLabel(o.method)} · {o.branchName}</span><Badge tone={o.status === 'cancelled' ? 'bad' : 'mute'}>{statusLabel(o.status)}</Badge><span className="w-24 text-right font-semibold">{rs(o.total)}</span></li>
              ))}
            </ul>
          </div>
          {can('customers.manage') ? (
            <div className="space-y-3 rounded-[14px] border border-line p-3">
              <label className="flex items-center justify-between gap-3">
                <span><b className="block">Block cash on delivery</b><span className="text-xs text-mute">They can still order and pay online. Use after refused or fake orders.</span></span>
                <Toggle label="Block cash on delivery" checked={c.codBlocked} disabled={save.isPending} onChange={(v) => save.mutate({ codBlocked: v })} />
              </label>
              <Field label="Private staff note">
                <textarea className="input min-h-20" value={note ?? c.note ?? ''} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="Allergies, preferences, delivery instructions…" />
              </Field>
              {note !== null && note !== (c.note ?? '') && <Button busy={save.isPending} onClick={() => save.mutate({ note })}>Save note</Button>}
              <ErrorNote error={save.error} />
            </div>
          ) : (
            c.note && <p className="rounded-[14px] bg-warn/10 p-3 text-xs">{c.note}</p>
          )}
        </div>
      )}
    </Modal>
  );
}
