import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Info, Plus, Wand2 } from 'lucide-react';
import { useState } from 'react';
import { Panel } from '@/components/kit';
import { Badge, Button, ErrorNote, Field, Modal, PageHead, Toggle } from '@/components/ui';
import { api, type Campaign, type Coupon, ok } from '@/lib/api';
import { rs, toPaisa, toRupeeText, when } from '@/lib/format';
import { useSession } from '@/lib/session';
import { DateTimeInput, Select } from '@/components/pickers';

const KINDS = [['discount', 'Discount'], ['launch', 'Launch'], ['loyalty', 'Loyalty'], ['birthday', 'Birthday'], ['reactivation', 'Win back'], ['seasonal', 'Seasonal']] as const;
const CHANNELS = [['website', 'Website'], ['counter', 'Counter'], ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['in_store', 'In-store poster'], ['flyer', 'Flyer'], ['other', 'Other']] as const;
const label = (list: readonly (readonly [string, string])[], k: string) => list.find(([v]) => v === k)?.[1] ?? k;
const STATE: Record<Coupon['state'], { t: string; tone: 'ok' | 'warn' | 'bad' | 'mute' | 'acc' }> = {
  live: { t: 'Live', tone: 'ok' },
  scheduled: { t: 'Scheduled', tone: 'acc' },
  used_up: { t: 'Used up', tone: 'warn' },
  expired: { t: 'Expired', tone: 'mute' },
  off: { t: 'Off', tone: 'mute' },
};
const CSTATUS: Record<string, 'ok' | 'warn' | 'mute' | 'bad'> = { running: 'ok', draft: 'mute', paused: 'warn', ended: 'bad' };
const PRESETS = [
  { k: '10', t: '10% off', body: { kind: 'percent' as const, value: 1000 } },
  { k: '15', t: '15% off', body: { kind: 'percent' as const, value: 1500 } },
  { k: '20', t: '20% off', body: { kind: 'percent' as const, value: 2000 } },
  { k: '200', t: 'Rs. 200 off', body: { kind: 'amount' as const, value: 20000 } },
  { k: 'fd', t: 'Free delivery', body: { kind: 'free_delivery' as const, value: 0 } },
];
const localInput = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + 5 * 3600_000).toISOString().slice(0, 16) : '');
const fromLocal = (v: string) => (v ? `${v}:00+05:00` : null);

/** Marketing: campaigns, coupons that work at checkout and the counter, and their results. */
export function MarketingPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['marketing'], queryFn: async () => ok(await api.GET('/admin/marketing')) });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['marketing'] });
  const [campaign, setCampaign] = useState<Campaign | 'new' | null>(null);
  const [coupon, setCoupon] = useState<Coupon | 'new' | null>(null);
  const [preset, setPreset] = useState('15');
  const [made, setMade] = useState<string | null>(null);
  const gen = useMutation({
    mutationFn: async () => ok(await api.POST('/admin/coupons', { body: { ...PRESETS.find((p) => p.k === preset)!.body, perPhoneLimit: 1 } })),
    onSuccess: (r) => { setMade(r.code); refresh(); },
  });
  const d = q.data;
  return (
    <>
      <PageHead title="Marketing" sub="Campaigns, coupons and what they bring in">
        <Button tone="ghost" className="h-11" onClick={() => setCoupon('new')}><Plus size={16} /> New coupon</Button>
        <Button className="h-11" onClick={() => setCampaign('new')}><Plus size={16} /> New campaign</Button>
      </PageHead>
      <ErrorNote error={q.error} />
      <Panel title="Campaigns">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead><tr className="text-left text-xs uppercase tracking-wider text-mute"><th className="py-2">Campaign</th><th>Type</th><th>Channel</th><th>Status</th><th>Codes</th><th>Orders</th><th>Discount</th><th>Revenue</th></tr></thead>
            <tbody>
              {d?.campaigns.map((c) => (
                <tr key={c.id} className="cursor-pointer border-t border-line hover:bg-line/30" onClick={() => setCampaign(c)}>
                  <td className="py-2.5 font-semibold">{c.name}{(c.startsAt || c.endsAt) && <span className="block text-xs font-normal text-mute">{c.startsAt ? when(c.startsAt) : '…'} – {c.endsAt ? when(c.endsAt) : '…'}</span>}</td>
                  <td>{label(KINDS, c.kind)}</td>
                  <td className="text-mute">{label(CHANNELS, c.channel)}</td>
                  <td><Badge tone={CSTATUS[c.status] ?? 'mute'}>{c.status[0]!.toUpperCase() + c.status.slice(1)}</Badge></td>
                  <td>{c.coupons}</td>
                  <td>{c.orders}</td>
                  <td>{rs(c.discountGiven)}</td>
                  <td className="font-semibold">{rs(c.revenue)}</td>
                </tr>
              ))}
              {d?.campaigns.length === 0 && <tr><td colSpan={8} className="py-6 text-center text-mute">No campaigns yet. A campaign groups the codes you share in one place (an Instagram post, a flyer…) so you can see what it brought in.</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>
      <div className="mt-4 grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <Panel title="Coupons & discounts">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead><tr className="text-left text-xs uppercase tracking-wider text-mute"><th className="py-2">Code</th><th>Offer</th><th>State</th><th>Used</th><th>Revenue</th><th /></tr></thead>
              <tbody>
                {d?.coupons.map((c) => (
                  <tr key={c.id} className="border-t border-line">
                    <td className="py-2.5"><button type="button" className="font-mono font-semibold hover:underline" onClick={() => setCoupon(c)}>{c.code}</button></td>
                    <td className="text-mute">{c.description}{c.channels !== 'all' && ` · ${c.channels === 'web' ? 'online only' : 'counter only'}`}</td>
                    <td><Badge tone={STATE[c.state].tone}>{STATE[c.state].t}</Badge></td>
                    <td>{c.redemptions}{c.usageLimit !== null && ` / ${c.usageLimit}`}</td>
                    <td>{rs(c.revenue)}</td>
                    <td><CouponSwitch c={c} onDone={refresh} /></td>
                  </tr>
                ))}
                {d?.coupons.length === 0 && <tr><td colSpan={6} className="py-6 text-center text-mute">No coupons yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </Panel>
        <div className="space-y-4">
          <Panel title="Quick code">
            <p className="mb-3 text-sm text-mute">Makes a code customers can use once, online or at the counter.</p>
            <div className="flex gap-2">
              <Select className="input" value={preset} onChange={(e) => setPreset(e.target.value)} aria-label="Offer">{PRESETS.map((p) => <option key={p.k} value={p.k}>{p.t}</option>)}</Select>
              <Button busy={gen.isPending} onClick={() => gen.mutate()}><Wand2 size={15} /> Generate</Button>
            </div>
            {made && (
              <p className="mt-3 flex items-center justify-between rounded-xl bg-ok/10 px-4 py-3 text-sm">
                <span>New code <b className="font-mono">{made}</b></span>
                <button type="button" className="flex items-center gap-1 text-xs font-semibold" onClick={() => void navigator.clipboard?.writeText(made)}><Copy size={13} /> Copy</button>
              </p>
            )}
            <ErrorNote error={gen.error} />
          </Panel>
          <p className="flex gap-2 rounded-[20px] bg-warn/10 p-4 text-xs leading-relaxed">
            <Info size={14} className="mt-0.5 shrink-0" />
            <span>Customers enter codes at checkout on caffido.pk, and cashiers enter them at the counter. Push notifications to customers come with the customer app. Until then, share codes on Instagram, on flyers, or as a promo strip on the website (Website → Add section → Promo strip).</span>
          </p>
        </div>
      </div>
      {campaign && <CampaignModal c={campaign === 'new' ? null : campaign} onClose={() => setCampaign(null)} onSaved={() => { setCampaign(null); refresh(); }} />}
      {coupon && <CouponModal c={coupon === 'new' ? null : coupon} campaigns={d?.campaigns ?? []} onClose={() => setCoupon(null)} onSaved={() => { setCoupon(null); refresh(); }} />}
    </>
  );
}

function CouponSwitch({ c, onDone }: { c: Coupon; onDone: () => void }) {
  const m = useMutation({ mutationFn: async (active: boolean) => ok(await api.PATCH('/admin/coupons/{id}', { params: { path: { id: c.id } }, body: { active } })), onSuccess: onDone });
  return <Toggle label={`${c.code} on`} checked={c.active} disabled={m.isPending} onChange={(v) => m.mutate(v)} />;
}

function CampaignModal({ c, onClose, onSaved }: { c: Campaign | null; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState({ name: c?.name ?? '', kind: c?.kind ?? 'discount', channel: c?.channel ?? 'instagram', startsAt: localInput(c?.startsAt ?? null), endsAt: localInput(c?.endsAt ?? null), notes: c?.notes ?? '' });
  const body = () => ({ name: v.name.trim(), kind: v.kind as (typeof KINDS)[number][0], channel: v.channel as (typeof CHANNELS)[number][0], startsAt: fromLocal(v.startsAt), endsAt: fromLocal(v.endsAt), notes: v.notes.trim() });
  const save = useMutation({
    mutationFn: async () => (c ? ok(await api.PATCH('/admin/campaigns/{id}', { params: { path: { id: c.id } }, body: body() })) : ok(await api.POST('/admin/campaigns', { body: body() }))),
    onSuccess: onSaved,
  });
  const status = useMutation({ mutationFn: async (s: 'running' | 'paused' | 'ended') => ok(await api.PATCH('/admin/campaigns/{id}', { params: { path: { id: c!.id } }, body: { status: s } })), onSuccess: onSaved });
  return (
    <Modal open onClose={onClose} title={c ? c.name : 'New campaign'}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Name"><input className="input" value={v.name} maxLength={80} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="Winter launch" required /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type"><Select className="input" value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value })}>{KINDS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></Field>
          <Field label="Where you share it"><Select className="input" value={v.channel} onChange={(e) => setV({ ...v, channel: e.target.value })}>{CHANNELS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></Field>
          <Field label="Starts"><DateTimeInput className="input" value={v.startsAt} onChange={(e) => setV({ ...v, startsAt: e.target.value })} /></Field>
          <Field label="Ends"><DateTimeInput className="input" value={v.endsAt} onChange={(e) => setV({ ...v, endsAt: e.target.value })} /></Field>
        </div>
        <Field label="Notes"><textarea className="input min-h-16" value={v.notes} maxLength={500} onChange={(e) => setV({ ...v, notes: e.target.value })} /></Field>
        {c && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line p-3 text-sm">
            <span className="flex-1">Status: <b>{c.status}</b>. Pausing or ending switches its codes off.</span>
            {c.status !== 'running' && c.status !== 'ended' && <Button tone="ghost" className="h-9" onClick={() => status.mutate('running')}>Run</Button>}
            {c.status === 'running' && <Button tone="ghost" className="h-9" onClick={() => status.mutate('paused')}>Pause</Button>}
            {c.status !== 'ended' && <Button tone="quiet" className="h-9 text-bad" onClick={() => confirm(`End ${c.name}?`) && status.mutate('ended')}>End</Button>}
          </div>
        )}
        <ErrorNote error={save.error ?? status.error} />
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending} disabled={!v.name.trim()}>{c ? 'Save' : 'Create draft'}</Button></div>
      </form>
    </Modal>
  );
}

function CouponModal({ c, campaigns, onClose, onSaved }: { c: Coupon | null; campaigns: Campaign[]; onClose: () => void; onSaved: () => void }) {
  const { branches } = useSession();
  const [v, setV] = useState({
    code: c?.code ?? '',
    description: c?.description ?? '',
    kind: c?.kind ?? 'percent',
    pct: c?.kind === 'percent' ? String(c.value / 100) : '15',
    amount: c?.kind === 'amount' ? toRupeeText(c.value) : '200',
    maxDiscount: c?.maxDiscount != null ? toRupeeText(c.maxDiscount) : '',
    minSubtotal: c ? toRupeeText(c.minSubtotal) : '0',
    startsAt: localInput(c?.startsAt ?? null),
    endsAt: localInput(c?.endsAt ?? null),
    usageLimit: c?.usageLimit != null ? String(c.usageLimit) : '',
    perPhoneLimit: c ? (c.perPhoneLimit != null ? String(c.perPhoneLimit) : '') : '1',
    channels: c?.channels ?? 'all',
    firstOrderOnly: c?.firstOrderOnly ?? false,
    branchId: c?.branchId ?? '',
    campaignId: c?.campaignId ?? '',
  });
  const save = useMutation({
    mutationFn: async () => {
      const value = v.kind === 'percent' ? Math.round(Number(v.pct) * 100) : v.kind === 'amount' ? toPaisa(v.amount) : 0;
      if (value === null || Number.isNaN(value)) throw new Error('Enter how much to take off.');
      const money = (s: string) => (s.trim() ? toPaisa(s) : null);
      const min = toPaisa(v.minSubtotal || '0');
      if (min === null) throw new Error('Minimum order must be a rupee amount.');
      const int = (s: string) => (s.trim() ? Math.max(1, Math.round(Number(s))) : null);
      const common = {
        description: v.description.trim() || undefined,
        value,
        maxDiscount: v.kind === 'percent' ? money(v.maxDiscount) : null,
        minSubtotal: min,
        startsAt: fromLocal(v.startsAt),
        endsAt: fromLocal(v.endsAt),
        usageLimit: int(v.usageLimit),
        perPhoneLimit: int(v.perPhoneLimit),
        channels: v.channels,
        firstOrderOnly: v.firstOrderOnly,
        campaignId: v.campaignId || null,
      };
      if (c) return ok(await api.PATCH('/admin/coupons/{id}', { params: { path: { id: c.id } }, body: common }));
      return ok(await api.POST('/admin/coupons', { body: { ...common, kind: v.kind, ...(v.code.trim() ? { code: v.code.trim() } : {}), branchId: v.branchId || null } }));
    },
    onSuccess: onSaved,
  });
  return (
    <Modal open onClose={onClose} title={c ? `Coupon ${c.code}` : 'New coupon'} width="max-w-2xl">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Code" hint={c ? 'Codes can’t be changed after they are shared.' : 'Leave empty to generate one.'}><input className="input font-mono uppercase" value={v.code} disabled={!!c} maxLength={20} onChange={(e) => setV({ ...v, code: e.target.value })} placeholder="WINTER15" /></Field>
          <Field label="Campaign"><Select className="input" value={v.campaignId} onChange={(e) => setV({ ...v, campaignId: e.target.value })}><option value="">None</option>{campaigns.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</Select></Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Offer"><Select className="input" value={v.kind} disabled={!!c} onChange={(e) => setV({ ...v, kind: e.target.value as Coupon['kind'] })}><option value="percent">Percent off</option><option value="amount">Rupees off</option><option value="free_delivery">Free delivery</option></Select></Field>
          {v.kind === 'percent' && <Field label="Percent"><input className="input" inputMode="decimal" value={v.pct} onChange={(e) => setV({ ...v, pct: e.target.value })} /></Field>}
          {v.kind === 'percent' && <Field label="Up to (Rs.)" hint="Optional cap."><input className="input" inputMode="decimal" value={v.maxDiscount} onChange={(e) => setV({ ...v, maxDiscount: e.target.value })} /></Field>}
          {v.kind === 'amount' && <Field label="Rupees off"><input className="input" inputMode="decimal" value={v.amount} onChange={(e) => setV({ ...v, amount: e.target.value })} /></Field>}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Minimum order (Rs.)"><input className="input" inputMode="decimal" value={v.minSubtotal} onChange={(e) => setV({ ...v, minSubtotal: e.target.value })} /></Field>
          <Field label="Total uses" hint="Empty: no limit."><input className="input" inputMode="numeric" value={v.usageLimit} onChange={(e) => setV({ ...v, usageLimit: e.target.value })} /></Field>
          <Field label="Uses per customer" hint="By mobile number."><input className="input" inputMode="numeric" value={v.perPhoneLimit} onChange={(e) => setV({ ...v, perPhoneLimit: e.target.value })} /></Field>
          <Field label="Starts"><DateTimeInput className="input" value={v.startsAt} onChange={(e) => setV({ ...v, startsAt: e.target.value })} /></Field>
          <Field label="Ends"><DateTimeInput className="input" value={v.endsAt} onChange={(e) => setV({ ...v, endsAt: e.target.value })} /></Field>
          <Field label="Where"><Select className="input" value={v.channels} onChange={(e) => setV({ ...v, channels: e.target.value as Coupon['channels'] })}><option value="all">Online and counter</option><option value="web">Online only</option><option value="pos">Counter only</option></Select></Field>
        </div>
        {!c && branches.length > 1 && <Field label="Branch"><Select className="input" value={v.branchId} onChange={(e) => setV({ ...v, branchId: e.target.value })}><option value="">All branches</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.firstOrderOnly} onChange={(e) => setV({ ...v, firstOrderOnly: e.target.checked })} /> First order only</label>
        <Field label="Description" hint="Optional. Shown at checkout; by default it is written for you, e.g. “15% off (up to Rs. 300)”."><input className="input" value={v.description} maxLength={120} onChange={(e) => setV({ ...v, description: e.target.value })} /></Field>
        {c && <p className="text-xs text-mute">Used {c.redemptions} times · gave {rs(c.discountGiven)} off · {rs(c.revenue)} in orders.</p>}
        <ErrorNote error={save.error} />
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending}>{c ? 'Save' : 'Create coupon'}</Button></div>
      </form>
    </Modal>
  );
}
