import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { GitBranch, LogOut, Send, ShoppingBag, Zap } from 'lucide-react';
import { useState } from 'react';
import { Panel } from '@/components/kit';
import { Badge, Button, ErrorNote, Field, PageHead, Seg, Toggle } from '@/components/ui';
import { api, ok, removeCounterImage, uploadCounterImage } from '@/lib/api';
import { PhotoField } from '@/components/PhotoField';
import { toPaisa, toRupeeText } from '@/lib/format';
import { useSession } from '@/lib/session';
import { DeliverySettings } from './Delivery';
import { ApprovalSettings, DocumentsSettings } from './SettingsMoney';
import { IntegrationsPage } from './Integrations';

type Tab = 'delivery' | 'automation' | 'security' | 'integrations' | 'general' | 'documents' | 'approvals';
type Settings = Awaited<ReturnType<typeof load>>;
const load = async () => ok(await api.GET('/admin/settings'));

const FLOW: Record<string, { d: string; trig: string; cond: string; act: string }> = {
  consumption: { d: 'Take ingredients off stock using recipes', trig: 'Order marked ready', cond: 'The item has a recipe', act: 'Deduct each ingredient from this branch’s stock' },
  lowstock: { d: 'Warn when an ingredient runs low', trig: 'Stock level changes', cond: 'Below 35% of par', act: 'Low-stock alert in Inventory, one-click purchase orders' },
  forecast: { d: 'Show the busiest hours', trig: 'Every time Overview opens', cond: 'Orders in the chosen period', act: 'Peak-hours chart for staffing' },
  routing: { d: 'Send items to the right station', trig: 'Order accepted', cond: 'Item has a station (Barista, Kitchen, Dessert)', act: 'Show it on that station’s screen' },
  prep: { d: 'Tell customers when it will be ready', trig: 'Order placed', cond: 'Kitchen queue known', act: 'Ready time shown to the customer' },
  points: { d: 'Give loyalty Beans on every order', trig: 'Order completed', cond: 'Customer is signed in', act: 'Add Beans at the rate in General' },
  birthday: { d: 'Free dessert in their birthday month', trig: '7 days before birthday', cond: 'Not rewarded this year', act: 'Add reward and notify' },
  react: { d: 'Win back customers after 30 days', trig: 'No order for 30 days', cond: 'Opted in to offers', act: 'Send a “we miss you” offer' },
  offers: { d: 'Offers for each customer segment', trig: 'Weekly, Monday morning', cond: 'Segment is Loyal', act: 'Send a 10% code in the app' },
  recs: { d: 'Suggest items customers will like', trig: 'App opened', cond: 'Two or more past orders', act: 'Show “Your usuals” and picks' },
  recurring: { d: 'Repeat a saved order on a schedule', trig: 'Scheduled time', cond: 'Branch is open', act: 'Place the order and notify' },
  report: { d: 'Email the day’s sales at close', trig: 'Daily, 1 AM', cond: 'Branch closed', act: 'Email the owner a summary' },
};
const NEEDS: Record<string, string> = { customer_app: 'Needs the customer app', kitchen_display: 'Needs the kitchen display', email: 'Needs email set-up' };

/** Settings: automation, security, integrations and business rules. */
export function SettingsPage() {
  const { can } = useSession();
  const [tab, setTab] = useState<Tab>('delivery');
  const q = useQuery({ queryKey: ['settings'], queryFn: load, enabled: can('settings.manage') });
  const tabs = [
    ...(can('branches.manage') ? [{ value: 'delivery', label: 'Delivery & pickup' }] : []),
    ...(can('settings.manage') ? [{ value: 'automation', label: 'Automation' }, { value: 'security', label: 'Security' }] : []),
    ...(can('integrations.manage') ? [{ value: 'integrations', label: 'Integrations' }] : []),
    ...(can('settings.manage') ? [{ value: 'documents', label: 'Reports & invoices' }, { value: 'approvals', label: 'Approvals' }, { value: 'general', label: 'General' }] : []),
  ] as { value: Tab; label: string }[];
  const shown = tabs.some((t) => t.value === tab) ? tab : (tabs[0]?.value ?? 'integrations');
  return (
    <>
      <PageHead title="Settings" sub="Delivery areas, automation, security, integrations and business rules">
        <Seg options={tabs} value={shown} onChange={setTab} />
      </PageHead>
      <ErrorNote error={q.error} />
      {shown === 'delivery' && <DeliverySettings />}
      {shown === 'automation' && q.data && <Automation s={q.data} />}
      {shown === 'security' && q.data && <Security key={JSON.stringify(q.data.security)} s={q.data} />}
      {shown === 'integrations' && <IntegrationsPage embedded />}
      {shown === 'documents' && q.data && <DocumentsSettings s={q.data} />}
      {shown === 'approvals' && q.data && <ApprovalSettings s={q.data} />}
      {shown === 'general' && q.data && <General key={JSON.stringify(q.data.general)} s={q.data} />}
    </>
  );
}

function Automation({ s }: { s: Settings }) {
  const qc = useQueryClient();
  const [sel, setSel] = useState('consumption');
  const m = useMutation({
    mutationFn: async (body: Record<string, boolean>) => ok(await api.PATCH('/admin/settings/automation', { body })),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['settings'] }),
  });
  const a = s.automations.find((x) => x.key === sel)!;
  const f = FLOW[sel]!;
  return (
    <div className="grid gap-4 xl:grid-cols-5">
      <div className="grid content-start gap-3 sm:grid-cols-2 xl:col-span-3">
        {s.automations.map((x) => (
          <div key={x.key} role="button" tabIndex={0} onClick={() => setSel(x.key)} onKeyDown={(e) => e.key === 'Enter' && setSel(x.key)} className={`cursor-pointer rounded-[20px] border p-4 text-left transition ${sel === x.key ? 'border-warn bg-warn/10' : 'border-line bg-panel'}`}>
            <div className="flex items-start justify-between gap-3">
              <Zap size={16} className="mt-0.5 shrink-0 text-caramel" />
              <div className="flex-1">
                <div className="text-sm font-semibold leading-tight">{x.name}</div>
                <div className="mt-1 text-xs text-mute">{FLOW[x.key]?.d}</div>
                {x.needs && <div className="mt-2"><Badge>{NEEDS[x.needs]}</Badge></div>}
              </div>
              <span onClick={(e) => e.stopPropagation()}><Toggle label={x.name} checked={Boolean(s.automation[x.key])} disabled={Boolean(x.needs) || m.isPending} onChange={(v) => m.mutate({ [x.key]: v })} /></span>
            </div>
          </div>
        ))}
      </div>
      <Panel title="How it works" className="self-start xl:sticky xl:top-4 xl:col-span-2">
        <div className="serif text-xl leading-tight">{a.name}</div>
        <div className="mt-5 space-y-2">
          {([['Trigger', f.trig, Zap], ['Condition', f.cond, GitBranch], ['Action', f.act, Send]] as const).map(([l, v, I], i) => (
            <div key={l}>
              <div className="flex items-center gap-3 rounded-[14px] border border-line bg-bg p-3.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-warn/20"><I size={16} className="text-caramel" /></span>
                <div><div className="text-[10px] uppercase tracking-widest text-mute">{l}</div><div className="text-sm font-medium">{v}</div></div>
              </div>
              {i < 2 && <div className="flex justify-center"><span className="h-4 w-px bg-warn" /></div>}
            </div>
          ))}
        </div>
        <div className="mt-4 flex items-center justify-between text-sm"><span>Status</span><Badge tone={s.automation[a.key] ? 'ok' : 'mute'}>{a.needs ? NEEDS[a.needs] : s.automation[a.key] ? 'Active' : 'Paused'}</Badge></div>
        <ErrorNote error={m.error} />
      </Panel>
    </div>
  );
}

const MEASURES: [string, string, string, boolean][] = [
  ['Dashboard', 'Password, then an authenticator app or a personal code', 'Accounts lock after repeated wrong passwords', true],
  ['Dashboard', 'Fresh code for sensitive changes', 'Payment keys, staff accounts, roles, publishing the website, adding branches', true],
  ['Dashboard', 'Roles and branch limits', 'Each person sees only what their role allows, at their branches', true],
  ['Dashboard', 'Tamper-proof audit log', 'Every change is recorded and can’t be edited', true],
  ['Customers', 'Personal data encrypted', 'Names, phone numbers and addresses are encrypted in the database', true],
  ['Customers', 'Masked numbers in lists', 'Opening a customer’s full number is recorded', true],
  ['Customers', 'Cash-on-delivery protection', 'First cash order from a new number waits for a call; numbers can be blocked', true],
  ['Platform', 'Prices, coupons and totals checked by the server', 'The website or app can’t be tricked into a cheaper order', true],
  ['Platform', 'Database row-level security', 'Even a bug can’t show one branch’s data to another', true],
  ['Platform', 'Rate limits and bot protection', 'Stops password guessing and fake orders', true],
  ['Platform', 'Passwords and PINs hashed (Argon2)', 'Never stored in plain text', true],
  ['Team app', 'PIN sign-in with lockout', 'Uses the wrong-PIN limit below', false],
  ['Team app', 'Clock-in only inside the branch zone, with selfie', 'Uses the zone and selfie settings below', false],
  ['Delivery', 'Delivery code at the door and masked numbers for riders', 'Uses the settings below', false],
];

function Security({ s }: { s: Settings }) {
  const { withReauth } = useSession();
  const qc = useQueryClient();
  const [v, setV] = useState(s.security);
  const [done, setDone] = useState<string | null>(null);
  const changed = JSON.stringify(v) !== JSON.stringify(s.security);
  const save = useMutation({
    mutationFn: async () => withReauth(async () => ok(await api.PATCH('/admin/settings/security', { body: v }))),
    onSuccess: () => { setDone('Saved.'); void qc.invalidateQueries({ queryKey: ['settings'] }); },
  });
  const out = useMutation({
    mutationFn: async () => withReauth(async () => ok(await api.POST('/admin/security/sign-out-everyone'))),
    onSuccess: (r) => setDone(`${r.signedOut} other ${r.signedOut === 1 ? 'person was' : 'people were'} signed out.`),
  });
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_1.3fr]">
      <div className="space-y-4">
        <Panel title="Policies for the Team and rider apps">
          <div className="text-sm">
            {([['selfieRequired', 'Selfie required to clock in'], ['deliveryOtp', 'Delivery code required at the door'], ['maskPhones', 'Hide customer numbers from riders']] as const).map(([k, l]) => (
              <div key={k} className="flex items-center justify-between border-b border-line py-3">{l}<Toggle label={l} checked={v[k]} onChange={(x) => setV({ ...v, [k]: x })} /></div>
            ))}
            {([['geofenceM', 'Clock-in zone radius', 50, 500, 50, ' m'], ['appLockMin', 'Team app locks after', 1, 15, 1, ' min'], ['pinAttempts', 'Wrong PINs before a 15-minute lock', 3, 10, 1, '']] as const).map(([k, l, a, b, st, u]) => (
              <div key={k} className="border-b border-line py-3">
                <div className="flex justify-between"><span>{l}</span><b>{v[k]}{u}</b></div>
                <input type="range" min={a} max={b} step={st} value={v[k]} onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })} className="w-full accent-[rgb(var(--acc))]" aria-label={l} />
              </div>
            ))}
          </div>
          <div className="mt-4 flex items-center gap-3"><Button busy={save.isPending} disabled={!changed} onClick={() => save.mutate()}>Save policies</Button>{done && <span className="text-sm text-ok">{done}</span>}</div>
          <ErrorNote error={save.error} />
        </Panel>
        <Panel title="Sign everyone out">
          <p className="text-sm text-mute">Use this after a lost phone or if you think a password leaked. Everyone except you must sign in again with their password and authenticator code.</p>
          <Button tone="ghost" className="mt-3 text-bad" busy={out.isPending} onClick={() => confirm('Sign out every other staff member now?') && out.mutate()}><LogOut size={15} /> Sign out everyone else</Button>
          <ErrorNote error={out.error} />
        </Panel>
      </div>
      <Panel title="Security measures" right={<span className="flex gap-2"><Badge tone="ok">Working now</Badge><Badge>With the apps</Badge></span>}>
        <div className="space-y-4">
          {['Dashboard', 'Customers', 'Platform', 'Team app', 'Delivery'].map((g) => (
            <div key={g}>
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-mute">{g}</div>
              {MEASURES.filter((m) => m[0] === g).map(([, t, d, live]) => (
                <div key={t} className="flex gap-3 border-b border-line py-2 last:border-0">
                  <span className={`mt-1.5 size-2 shrink-0 rounded-full ${live ? 'bg-ok' : 'bg-mute/50'}`} />
                  <span className="flex-1 text-sm"><b className="font-medium">{t}</b><span className="block text-xs text-mute">{d}</span></span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function General({ s }: { s: Settings }) {
  const qc = useQueryClient();
  const g = s.general;
  const [v, setV] = useState({ ...g, minDelivery: g.minDeliveryOrder ? toRupeeText(g.minDeliveryOrder) : '', grace: String(g.attendanceGraceMin) });
  const [done, setDone] = useState(false);
  const save = useMutation({
    mutationFn: async () => {
      const min = v.minDelivery.trim() ? toPaisa(v.minDelivery) : 0;
      if (min === null) throw new Error('Minimum delivery order must be a rupee amount.');
      return ok(
        await api.PATCH('/admin/settings/general', {
          body: {
            brandName: v.brandName,
            supportPhone: v.supportPhone,
            supportEmail: v.supportEmail,
            ntn: v.ntn,
            srbNumber: v.srbNumber,
            receiptFooter: v.receiptFooter,
            minDeliveryOrder: min,
            codConfirmFirstOrder: v.codConfirmFirstOrder,
            attendanceGraceMin: Math.max(0, Math.min(60, Number(v.grace) || 0)),
          },
        }),
      );
    },
    onSuccess: () => { setDone(true); void qc.invalidateQueries({ queryKey: ['settings'] }); },
  });
  const set = (p: Partial<typeof v>) => { setDone(false); setV({ ...v, ...p }); };
  return (
    <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="grid gap-4 xl:grid-cols-2">
      <Panel title="Business details">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Brand name"><input className="input" value={v.brandName} maxLength={40} onChange={(e) => set({ brandName: e.target.value })} /></Field>
          <Field label="Currency"><input className="input" value="PKR (Rs.)" readOnly /></Field>
          <Field label="Customer phone"><input className="input" value={v.supportPhone} maxLength={20} onChange={(e) => set({ supportPhone: e.target.value })} /></Field>
          <Field label="Customer email"><input className="input" type="email" value={v.supportEmail} maxLength={120} onChange={(e) => set({ supportEmail: e.target.value })} /></Field>
          <Field label="NTN" hint="Printed on receipts."><input className="input" value={v.ntn} maxLength={20} onChange={(e) => set({ ntn: e.target.value })} /></Field>
          <Field label="SRB registration"><input className="input" value={v.srbNumber} maxLength={20} onChange={(e) => set({ srbNumber: e.target.value })} /></Field>
        </div>
        <div className="mt-4"><Field label="Receipt footer"><input className="input" value={v.receiptFooter} maxLength={200} onChange={(e) => set({ receiptFooter: e.target.value })} /></Field></div>
        <p className="mt-3 text-xs text-mute">Tax is set per branch in Branches; delivery charges per area in Delivery & pickup.</p>
      </Panel>
      <Panel title="Rules">
        <div className="space-y-4">
          <Field label="Minimum delivery order (Rs.)" hint="Checked at checkout on the items before discounts. Leave empty for no minimum."><input className="input" inputMode="decimal" value={v.minDelivery} onChange={(e) => set({ minDelivery: e.target.value })} /></Field>
          <label className="flex items-center justify-between gap-3 rounded-[14px] border border-line p-3 text-sm">
            <span><b className="block">Call to confirm a new number’s first cash order</b><span className="text-xs text-mute">Recommended. The order waits in Orders until someone confirms it by phone.</span></span>
            <Toggle label="Confirm first cash order by phone" checked={v.codConfirmFirstOrder} onChange={(x) => set({ codConfirmFirstOrder: x })} />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Late after (minutes)" hint="Grace time after the rota start."><input className="input" inputMode="numeric" value={v.grace} onChange={(e) => set({ grace: e.target.value })} /></Field>
          </div>
        </div>
      </Panel>
      <Panel title="Point of sale">
        <p className="mb-1 text-sm font-medium">Picture for an empty order</p>
        <PhotoField url={s.emptyOrderImageUrl} upload={uploadCounterImage} remove={removeCounterImage} onChanged={() => { void qc.invalidateQueries({ queryKey: ['settings'] }); void qc.invalidateQueries({ queryKey: ['receipt-info'] }); }} fallback={<span className="grid size-full place-items-center bg-sunk text-caramel"><ShoppingBag size={28} /></span>} hint="JPEG, PNG or WebP, up to 5 MB. Without one, a photo from your menu is used." />
      </Panel>
      <div className="flex items-center gap-3 xl:col-span-2">
        <Button type="submit" busy={save.isPending}>Save changes</Button>
        {done && <span className="text-sm text-ok">Saved.</span>}
        <ErrorNote error={save.error} />
      </div>
    </form>
  );
}
