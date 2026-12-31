import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, Gift, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { Select } from '@/components/pickers';
import { Panel } from '@/components/kit';
import { Badge, Button, ErrorNote, Field, Modal, PageHead, Seg, Toggle } from '@/components/ui';
import { api, ok, type Rewards, type RewardsConfig, type Voucher } from '@/lib/api';
import { rs, toPaisa, toRupeeText } from '@/lib/format';

type Categories = Rewards['categories'];
type Set = (patch: Partial<RewardsConfig>) => void;
interface Tab { c: RewardsConfig; set: Set; cats: Categories }
const TABS = [
  { value: 'welcome', label: 'Welcome vouchers' },
  { value: 'beans', label: 'Beans & tiers' },
  { value: 'checkin', label: 'Check-ins' },
  { value: 'shop', label: 'Beans shop' },
  { value: 'scratch', label: 'Scratch card' },
  { value: 'games', label: 'Games' },
  { value: 'friends', label: 'Friends games' },
] as const;
type TabKey = (typeof TABS)[number]['value'];
const PARTS: Record<TabKey, (keyof RewardsConfig)[]> = { welcome: ['welcome'], beans: ['beans', 'tiers'], checkin: ['checkin'], shop: ['shop'], scratch: ['scratch'], games: ['games'], friends: ['friends'] };

const newKey = () => crypto.randomUUID().slice(0, 12);
const without = <T,>(list: readonly T[], i: number) => list.filter((_, k) => k !== i);
const at = <T,>(list: readonly T[], i: number, patch: Partial<T>) => list.map((x, k) => (k === i ? { ...x, ...patch } : x));

/** Everything customers can earn in the app. Changes work at once, without a new version of the app. */
export function RewardsPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['rewards'], queryFn: async () => ok(await api.GET('/admin/rewards')), refetchOnWindowFocus: false });
  const [tab, setTab] = useState<TabKey>('welcome');
  const [draft, setDraft] = useState<RewardsConfig | null>(null);
  const saved = q.data?.config;
  const c = draft ?? saved;
  const dirty = Boolean(draft && saved && JSON.stringify(draft) !== JSON.stringify(saved));
  const save = useMutation({
    mutationFn: async (body: RewardsConfig) => ok(await api.PATCH('/admin/rewards', { body })),
    onSuccess: (config) => {
      qc.setQueryData<Rewards>(['rewards'], (d) => (d ? { ...d, config } : d));
      setDraft(null);
    },
  });
  // Leaving the page with changes asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const set: Set = (patch) => { save.reset(); if (c) setDraft({ ...c, ...patch }); };
  const l = q.data?.last30;
  const props = c && q.data ? { c, set, cats: q.data.categories } : null;
  return (
    <div className="pb-20">
      <PageHead title="Rewards & games" sub="Beans, prizes and games in the app" />
      <ErrorNote error={q.error} />
      {l && (
        <dl className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {([['Beans given', l.beansGiven], ['Beans spent', l.beansSpent], ['Rewards given', l.vouchersGiven], ['Rewards used', l.vouchersUsed]] as const).map(([k, v]) => (
            <div key={k} className="card p-4"><dt className="text-xs text-mute">{k}, last 30 days</dt><dd className="serif mt-1 text-2xl tabular-nums">{v.toLocaleString('en-PK')}</dd></div>
          ))}
        </dl>
      )}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="max-w-full overflow-x-auto"><Seg options={TABS} value={tab} onChange={setTab} /></div>
        {props && <Button tone="quiet" onClick={() => set(Object.fromEntries(PARTS[tab].map((k) => [k, q.data!.defaults[k]])))}><RotateCcw size={15} /> Starting values</Button>}
      </div>
      {q.isPending && <div className="card h-80 animate-pulse bg-sunk" />}
      {props && (
        <div key={tab} className="space-y-4">
          {tab === 'welcome' && <WelcomeTab {...props} />}
          {tab === 'beans' && <BeansTab {...props} />}
          {tab === 'checkin' && <CheckinTab {...props} />}
          {tab === 'shop' && <ShopTab {...props} />}
          {tab === 'scratch' && <ScratchTab {...props} />}
          {tab === 'games' && <GamesTab {...props} />}
          {tab === 'friends' && <FriendsTab {...props} />}
        </div>
      )}
      {c && (dirty || save.error) && (
        <div className="fixed inset-x-4 bottom-4 z-30 mx-auto flex max-w-2xl flex-wrap items-center gap-3 rounded-[20px] border border-line bg-panel p-3 pl-5 shadow-2xl lg:left-[272px]">
          <span className="min-w-0 flex-1 text-sm">{save.error ? <span role="alert" className="text-bad">{save.error.message}</span> : <b>Unsaved changes</b>}</span>
          <Button tone="ghost" onClick={() => { save.reset(); setDraft(null); }}>Discard</Button>
          <Button busy={save.isPending} onClick={() => save.mutate(c)}>Save</Button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- small inputs

/** A whole number. What is typed stays as typed; the setting changes when it's a number in range. */
function Num({ label, value, onChange, min = 0, max = 100_000, unit, hint }: { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number; unit?: string; hint?: string }) {
  const [text, setText] = useState(String(value));
  const n = Number(text);
  const good = text.trim() !== '' && Number.isInteger(n) && n >= min && n <= max;
  const shown = good && n !== value ? String(value) : text; // Changed from outside (discard, starting values).
  return (
    <Field label={label} hint={hint} error={good ? null : `A whole number from ${min} to ${max.toLocaleString('en-PK')}.`}>
      <span className="relative block">
        <input className={`input tabular-nums ${unit ? '!pr-20' : ''}`} inputMode="numeric" maxLength={9} value={shown} onChange={(e) => { setText(e.target.value); const k = Number(e.target.value); if (e.target.value.trim() && Number.isInteger(k) && k >= min && k <= max) onChange(k); }} onBlur={() => !good && setText(String(value))} />
        {unit && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-mute">{unit}</span>}
      </span>
    </Field>
  );
}
function Rupees({ label, value, onChange, hint, optional }: { label: string; value: number | null; onChange: (paisa: number | null) => void; hint?: string; optional?: boolean }) {
  const [text, setText] = useState(value === null ? '' : toRupeeText(value));
  const p = text.trim() ? toPaisa(text) : null;
  return (
    <Field label={label} hint={hint} error={p === null && (text.trim() || !optional) ? 'Enter a rupee amount.' : null}>
      <input className="input tabular-nums" inputMode="decimal" maxLength={9} value={text} onChange={(e) => { setText(e.target.value); const v = e.target.value.trim() ? toPaisa(e.target.value) : null; if (v !== null || (optional && !e.target.value.trim())) onChange(v); }} />
    </Field>
  );
}
function Switch({ title, text, checked, onChange }: { title: string; text?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-sm"><b className="block">{title}</b>{text && <span className="text-xs text-mute">{text}</span>}</span>
      <Toggle label={title} checked={checked} onChange={onChange} />
    </div>
  );
}
function Remove({ label, onClick }: { label: string; onClick: () => void }) {
  return <button type="button" aria-label={`Remove ${label}`} title="Remove" onClick={onClick} className="grid size-10 shrink-0 place-items-center rounded-full border border-line text-mute transition hover:border-bad hover:text-bad"><Trash2 size={15} /></button>;
}

// ---------------------------------------------------------------- a prize

const KIND = { pct: '% off', flat: 'Rs. off', free: 'Free item', ship: 'Free delivery' } as const;
const WHERE = { both: 'App and café', app: 'App only', store: 'Café only' } as const;
const NEW_VOUCHER: Voucher = { title: '10% off', description: '', kind: 'pct', value: 10, categoryKeys: [], minSubtotal: null, usableAt: 'both', days: 7 };
const worth = (v: Voucher) => (v.kind === 'pct' ? `${v.value}% off` : v.kind === 'flat' ? `${rs(v.value)} off` : v.kind === 'free' ? `Up to ${rs(v.value)}` : 'Delivery');

/** One prize as a line, with its editor behind it. */
function Prize({ v, cats, onChange, onRemove }: { v: Voucher | null; cats: Categories; onChange: (v: Voucher) => void; onRemove?: () => void }) {
  const [edit, setEdit] = useState(false);
  return (
    <>
      {v ? (
        <div className="flex items-center gap-3 rounded-[16px] bg-sunk p-2.5 pl-3.5">
          <Gift size={18} className="shrink-0 text-caramel" />
          <span className="min-w-0 flex-1 text-sm"><b className="block truncate">{v.title}</b><span className="block truncate text-xs text-mute">{worth(v)} · {WHERE[v.usableAt]} · {v.days} day{v.days === 1 ? '' : 's'}</span></span>
          <button type="button" aria-label={`Edit ${v.title}`} title="Edit" onClick={() => setEdit(true)} className="grid size-9 place-items-center rounded-full bg-panel transition hover:text-acc"><Pencil size={15} /></button>
          {onRemove && <button type="button" aria-label={`Remove ${v.title}`} title="Remove" onClick={onRemove} className="grid size-9 place-items-center rounded-full bg-panel transition hover:text-bad"><Trash2 size={15} /></button>}
        </div>
      ) : (
        <Button tone="ghost" onClick={() => setEdit(true)}><Plus size={15} /> Add a reward</Button>
      )}
      {edit && <VoucherDialog start={v ?? NEW_VOUCHER} cats={cats} onClose={() => setEdit(false)} onDone={(x) => { onChange(x); setEdit(false); }} />}
    </>
  );
}

function VoucherDialog({ start, cats, onClose, onDone }: { start: Voucher; cats: Categories; onClose: () => void; onDone: (v: Voucher) => void }) {
  const [v, setV] = useState(start);
  const put = (p: Partial<Voucher>) => setV((x) => ({ ...x, ...p }));
  const kind = (k: Voucher['kind']) => put({ kind: k, value: k === 'pct' ? 10 : k === 'ship' ? 0 : 10_000, ...(k === 'ship' ? { usableAt: 'app' as const, categoryKeys: [] } : {}), ...(k === 'free' ? {} : { categoryKeys: [] }) });
  return (
    <Modal open onClose={onClose} title="Reward" width="max-w-xl">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); onDone({ ...v, title: v.title.trim(), description: v.description.trim() }); }}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Kind">
          {(Object.keys(KIND) as Voucher['kind'][]).map((k) => <button key={k} type="button" role="radio" aria-checked={v.kind === k} onClick={() => v.kind !== k && kind(k)} className={`h-11 rounded-2xl border-2 text-sm font-semibold transition ${v.kind === k ? 'border-acc bg-acc/10 text-acc' : 'border-line text-mute hover:text-ink'}`}>{KIND[k]}</button>)}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name"><input className="input" required maxLength={50} value={v.title} onChange={(e) => put({ title: e.target.value })} /></Field>
          <Field label="Small text"><input className="input" maxLength={90} value={v.description} onChange={(e) => put({ description: e.target.value })} /></Field>
          {v.kind === 'pct' && <Num key="pct" label="Discount" unit="%" min={1} max={100} value={v.value} onChange={(value) => put({ value })} />}
          {(v.kind === 'flat' || v.kind === 'free') && <Rupees key={v.kind} label={v.kind === 'flat' ? 'Amount off (Rs.)' : 'Covers up to (Rs.)'} value={v.value} onChange={(value) => put({ value: value ?? 0 })} hint={v.kind === 'free' ? 'The cheapest matching item is free, up to this price.' : undefined} />}
          <Num label="Valid for" unit="days" min={1} max={90} value={v.days} onChange={(days) => put({ days })} />
          {v.kind !== 'ship' && <Field label="Works in"><Select className="input" value={v.usableAt} onChange={(e) => put({ usableAt: e.target.value as Voucher['usableAt'] })}>{Object.entries(WHERE).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></Field>}
          <Rupees label="Smallest order (Rs.)" optional value={v.minSubtotal} onChange={(minSubtotal) => put({ minSubtotal })} hint="Empty for any order." />
        </div>
        {v.kind === 'free' && (
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Items from</legend>
            <div className="flex flex-wrap gap-2">
              <Chip on={v.categoryKeys.length === 0} onClick={() => put({ categoryKeys: [] })}>Whole menu</Chip>
              {cats.map((c) => { const on = v.categoryKeys.includes(c.key); return <Chip key={c.key} on={on} onClick={() => put({ categoryKeys: on ? v.categoryKeys.filter((k) => k !== c.key) : [...v.categoryKeys, c.key] })}>{c.name}</Chip>; })}
            </div>
          </fieldset>
        )}
        <div className="flex justify-end gap-2 pt-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit">Use this reward</Button></div>
      </form>
    </Modal>
  );
}
function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" aria-pressed={on} onClick={onClick} className={`h-9 rounded-full border px-3.5 text-xs font-semibold transition ${on ? 'border-acc bg-acc text-onacc' : 'border-line text-mute hover:border-warn hover:text-ink'}`}>{children}</button>;
}

// ---------------------------------------------------------------- tabs

type Step = RewardsConfig['welcome']['steps'][number];
const OFFER: Record<Step['kind'], string> = { price: 'Fixed price', pct: '% off', free: 'Free item', bogo: 'Buy some, get 1 free' };
/** The name the offer gets by itself. It follows the numbers until someone writes their own. */
const offerName = (s: Pick<Step, 'kind' | 'value'>) =>
  s.kind === 'price' ? `Coffee for Rs ${toRupeeText(s.value)}` : s.kind === 'pct' ? `${s.value}% off drinks` : s.kind === 'free' ? 'Free coffee' : `Buy ${s.value}, get 1 free`;
const START_VALUE: Record<Step['kind'], number> = { price: 15_000, pct: 50, free: 72_000, bogo: 2 };

function WelcomeTab({ c, set, cats }: Tab) {
  const w = c.welcome;
  const steps = (next: Step[]) => set({ welcome: { ...w, steps: next } });
  const last = w.steps.at(-1);
  return (
    <>
      <Panel title="Vouchers for new customers">
        <Switch title="Give welcome vouchers" text="Everyone who creates an account in the app gets these once. Switching off stops new ones; vouchers already given keep working." checked={w.on} onChange={(on) => set({ welcome: { ...w, on } })} />
        <p className="mt-4 rounded-[14px] bg-sunk p-3.5 text-sm">Day 1 is the day they sign up. A voucher shows <b>Activates on</b> its date until then, and <b>Expired</b> if it’s missed. Each works once, in the app only, and not with a promo code. Changes here are for people who sign up from now on.</p>
      </Panel>
      {w.steps.map((s, i) => (
        <WelcomeStep key={s.id} s={s} first={i === 0} cats={cats} onChange={(p) => steps(at(w.steps, i, p))} onRemove={w.steps.length > 1 ? () => steps(without(w.steps, i).map((x, k) => (k === 0 ? { ...x, withPrevious: false } : x))) : undefined} />
      ))}
      {w.steps.length < 12 && last && last.toDay < 90 && (
        <Button tone="ghost" onClick={() => steps([...w.steps, { ...last, id: newKey(), kind: 'price', value: 15_000, maxDiscount: null, title: 'Coffee for Rs 150', description: '', withPrevious: false, fromDay: last.toDay + 1, toDay: Math.min(90, last.toDay + 7) }])}><Plus size={15} /> Add a voucher</Button>
      )}
    </>
  );
}

function WelcomeStep({ s, first, cats, onChange, onRemove }: { s: Step; first: boolean; cats: Categories; onChange: (p: Partial<Step>) => void; onRemove: (() => void) | undefined }) {
  const change = (p: Partial<Step>) => {
    const next = { ...s, ...p };
    onChange(s.title === offerName(s) ? { ...p, title: offerName(next) } : p);
  };
  return (
    <section className="card p-5">
      <div className="mb-4 flex items-center gap-3">
        <CalendarDays size={18} className="shrink-0 text-caramel" />
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">Day {s.fromDay} to day {s.toDay}: {s.title}</h2>
        {onRemove && <Remove label={s.title} onClick={onRemove} />}
      </div>
      <div className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-4" role="radiogroup" aria-label="Kind of offer">
        {(Object.keys(OFFER) as Step['kind'][]).map((k) => <button key={k} type="button" role="radio" aria-checked={s.kind === k} onClick={() => s.kind !== k && change({ kind: k, value: START_VALUE[k], maxDiscount: k === 'pct' ? 50_000 : null })} className={`min-h-11 rounded-2xl border-2 px-2 text-sm font-semibold transition ${s.kind === k ? 'border-acc bg-acc/10 text-acc' : 'border-line text-mute hover:text-ink'}`}>{OFFER[k]}</button>)}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {s.kind === 'price' && <Rupees key="price" label="Costs (Rs.)" value={s.value} onChange={(v) => v && change({ value: v })} hint="Regular size. Large and extras are added." />}
        {s.kind === 'free' && <Rupees key="free" label="Covers up to (Rs.)" value={s.value} onChange={(v) => v && change({ value: v })} hint="The cheapest matching item is free." />}
        {s.kind === 'pct' && <Num key="pct" label="Discount" unit="%" min={1} max={100} value={s.value} onChange={(value) => change({ value })} />}
        {s.kind === 'pct' && <Rupees key="cap" label="Takes off at most (Rs.)" value={s.maxDiscount} onChange={(v) => v && change({ maxDiscount: v })} />}
        {s.kind === 'bogo' && <Num key="bogo" label="Buy" unit="to get 1" min={1} max={10} value={s.value} onChange={(value) => change({ value })} hint="Same size. The free one is never the dearest." />}
        <Num label="From day" min={1} max={90} value={s.fromDay} onChange={(fromDay) => change({ fromDay })} />
        <Num label="To day" min={1} max={90} value={s.toDay} onChange={(toDay) => change({ toDay })} />
        <Rupees label="Smallest order (Rs.)" optional value={s.minSubtotal} onChange={(minSubtotal) => change({ minSubtotal })} hint="Empty for any order." />
        <Field label="Name"><input className="input" maxLength={50} value={s.title} onChange={(e) => onChange({ title: e.target.value })} /></Field>
        <div className="sm:col-span-2 xl:col-span-3"><Field label="Small text"><input className="input" maxLength={90} value={s.description} onChange={(e) => onChange({ description: e.target.value })} /></Field></div>
      </div>
      <fieldset className="mt-4">
        <legend className="mb-2 text-sm font-medium">Works on</legend>
        <div className="flex flex-wrap gap-2">{cats.map((c) => { const on = s.categoryKeys.includes(c.key); return <Chip key={c.key} on={on} onClick={() => change({ categoryKeys: on ? s.categoryKeys.filter((k) => k !== c.key) : [...s.categoryKeys, c.key] })}>{c.name}</Chip>; })}</div>
        {s.categoryKeys.length === 0 && <p role="alert" className="mt-2 text-xs text-bad">Choose at least one.</p>}
      </fieldset>
      {!first && <div className="mt-4 border-t border-line pt-4"><Switch title="Same voucher as the one before" text="The offer changes on this date. Using either one uses both." checked={s.withPrevious} onChange={(withPrevious) => change({ withPrevious })} /></div>}
    </section>
  );
}

function BeansTab({ c, set }: Tab) {
  const b = c.beans;
  const put = (p: Partial<typeof b>) => set({ beans: { ...b, ...p } });
  const back = (b.earnPerRs100 * b.valuePer100) / 10_000;
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Panel title="Beans">
        <div className="grid gap-4 sm:grid-cols-3">
          <Num label="Earned per Rs. 100" unit="Beans" max={100} value={b.earnPerRs100} onChange={(earnPerRs100) => put({ earnPerRs100 })} />
          <Rupees label="100 Beans are worth (Rs.)" value={b.valuePer100} onChange={(v) => v && put({ valuePer100: v })} />
          <Num label="Can pay for up to" unit="% of order" max={100} value={b.maxSharePct} onChange={(maxSharePct) => put({ maxSharePct })} />
        </div>
        <p className="mt-4 rounded-[14px] bg-sunk p-3.5 text-sm">A Rs. 1,000 order earns <b>{b.earnPerRs100 * 10} Beans</b>, worth {rs(b.earnPerRs100 * 10 * (b.valuePer100 / 100))}. That’s <b>{back.toLocaleString('en-PK', { maximumFractionDigits: 1 })}%</b> back.</p>
      </Panel>
      <Panel title="Tiers">
        <p className="-mt-1 mb-3 text-xs text-mute">By Beans earned over time. Spending Beans doesn’t lower a tier.</p>
        <div className="space-y-3">
          {c.tiers.map((t, i) => (
            <div key={i} className="flex items-end gap-2">
              <div className="flex-1"><Field label="Name"><input className="input" maxLength={20} value={t.name} onChange={(e) => set({ tiers: at(c.tiers, i, { name: e.target.value }) })} /></Field></div>
              <div className="flex-1">{i === 0 ? <Field label="From"><input className="input" value="0" readOnly /></Field> : <Num key={`${i}-${c.tiers.length}`} label="From" unit="Beans" min={1} max={1_000_000} value={t.min} onChange={(min) => set({ tiers: at(c.tiers, i, { min }) })} />}</div>
              {i > 0 ? <Remove label={t.name} onClick={() => set({ tiers: without(c.tiers, i) })} /> : <span className="size-10" />}
            </div>
          ))}
        </div>
        {c.tiers.length < 8 && <Button tone="quiet" className="mt-3" onClick={() => set({ tiers: [...c.tiers, { name: 'New tier', min: (c.tiers.at(-1)?.min ?? 0) + 1000 }] })}><Plus size={15} /> Add a tier</Button>}
      </Panel>
    </div>
  );
}

function CheckinTab({ c, set, cats }: Tab) {
  const k = c.checkin;
  const put = (p: Partial<typeof k>) => set({ checkin: { ...k, ...p } });
  const days = [1, 2, 3, 5, 7];
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Panel title="Daily check-in">
        <Switch title="Check-ins are on" text="One tap a day in the app keeps the streak going." checked={k.on} onChange={(on) => put({ on })} />
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <Num label="Every check-in" unit="Beans" max={5000} value={k.base} onChange={(base) => put({ base })} />
          <Num label="Extra per streak day" unit="Beans" max={500} value={k.perDay} onChange={(perDay) => put({ perDay })} />
          <Num label="Stops growing after" unit="days" min={1} max={30} value={k.capDays} onChange={(capDays) => put({ capDays })} />
        </div>
        <div className="mt-4 flex flex-wrap gap-2">{days.map((d) => <Badge key={d} tone="acc">Day {d}: {k.base + Math.min(d, k.capDays) * k.perDay} Beans</Badge>)}</div>
      </Panel>
      <Panel title="Streak rewards">
        <div className="space-y-3">
          {k.rewards.map((r, i) => (
            <div key={`${i}-${k.rewards.length}`} className="grid gap-3 sm:grid-cols-[120px_minmax(0,1fr)] sm:items-end">
              <Num label="On day" min={2} max={60} value={r.day} onChange={(day) => put({ rewards: at(k.rewards, i, { day }) })} />
              <Prize v={r.voucher} cats={cats} onChange={(voucher) => put({ rewards: at(k.rewards, i, { voucher }) })} onRemove={() => put({ rewards: without(k.rewards, i) })} />
            </div>
          ))}
          {k.rewards.length === 0 && <p className="text-sm text-mute">No streak rewards.</p>}
        </div>
        {k.rewards.length < 10 && <Button tone="quiet" className="mt-3" onClick={() => put({ rewards: [...k.rewards, { day: Math.min(60, Math.max(1, ...k.rewards.map((r) => r.day)) + 2), voucher: NEW_VOUCHER }] })}><Plus size={15} /> Add a day</Button>}
      </Panel>
    </div>
  );
}

function ShopTab({ c, set, cats }: Tab) {
  return (
    <Panel title="What Beans can buy">
      <div className="grid gap-3 lg:grid-cols-2">
        {c.shop.map((s, i) => (
          <div key={s.id} className={`rounded-[20px] border border-line p-4 ${s.on ? '' : 'opacity-60'}`}>
            <div className="mb-3 flex items-end gap-3">
              <div className="flex-1"><Num label="Price" unit="Beans" min={1} value={s.beans} onChange={(beans) => set({ shop: at(c.shop, i, { beans }) })} hint={`Worth ${rs((s.beans * c.beans.valuePer100) / 100)} on an order`} /></div>
              <span className="pb-8"><Toggle label={`Show ${s.voucher.title}`} checked={s.on} onChange={(on) => set({ shop: at(c.shop, i, { on }) })} /></span>
            </div>
            <Prize v={s.voucher} cats={cats} onChange={(voucher) => set({ shop: at(c.shop, i, { voucher }) })} onRemove={() => set({ shop: without(c.shop, i) })} />
          </div>
        ))}
      </div>
      {c.shop.length < 30 && <Button tone="ghost" className="mt-4" onClick={() => set({ shop: [...c.shop, { id: newKey(), on: true, beans: 500, voucher: NEW_VOUCHER }] })}><Plus size={15} /> Add a reward</Button>}
    </Panel>
  );
}

function ScratchTab({ c, set, cats }: Tab) {
  const s = c.scratch;
  const put = (p: Partial<typeof s>) => set({ scratch: { ...s, ...p } });
  const total = s.prizes.reduce((n, p) => n + p.weight, 0);
  return (
    <Panel title="Daily scratch card">
      <Switch title="Scratch cards are on" text="One card a day for each customer. The server draws the prize." checked={s.on} onChange={(on) => put({ on })} />
      <div className="my-5">
        <div className="flex h-3 overflow-hidden rounded-full bg-sunk">{s.prizes.map((p, i) => <span key={p.id} style={{ width: `${p.weight}%`, opacity: 1 - i * 0.13 }} className="border-r-2 border-panel bg-acc" />)}</div>
        <p role="status" className={`mt-2 text-sm font-semibold ${total === 100 ? 'text-ok' : 'text-bad'}`}>{total === 100 ? 'Chances add up to 100%' : `Chances add up to ${total}%. They must make 100%.`}</p>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {s.prizes.map((p, i) => (
          <div key={p.id} className="rounded-[20px] border border-line p-4">
            <div className="mb-3 flex items-end gap-2">
              <div className="flex-1"><Field label="On the card"><input className="input" maxLength={40} value={p.label} onChange={(e) => put({ prizes: at(s.prizes, i, { label: e.target.value }) })} /></Field></div>
              {s.prizes.length > 1 && <Remove label={p.label} onClick={() => put({ prizes: without(s.prizes, i) })} />}
            </div>
            <div className="mb-3 grid grid-cols-2 gap-3">
              <Num label="Chance" unit="%" max={100} value={p.weight} onChange={(weight) => put({ prizes: at(s.prizes, i, { weight }) })} />
              <Num label="Beans" max={5000} value={p.beans} onChange={(beans) => put({ prizes: at(s.prizes, i, { beans }) })} />
            </div>
            <Prize v={p.voucher} cats={cats} onChange={(voucher) => put({ prizes: at(s.prizes, i, { voucher }) })} onRemove={() => put({ prizes: at(s.prizes, i, { voucher: null }) })} />
          </div>
        ))}
      </div>
      {s.prizes.length < 12 && <Button tone="ghost" className="mt-4" onClick={() => put({ prizes: [...s.prizes, { id: newKey(), weight: Math.max(0, 100 - total), label: '+10 Beans', beans: 10, voucher: null }] })}><Plus size={15} /> Add a prize</Button>}
    </Panel>
  );
}

function GamesTab({ c, set, cats }: Tab) {
  const g = c.games;
  const put = (p: Partial<typeof g>) => set({ games: { ...g, ...p } });
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Panel title="Games in the app">
        <div className="space-y-4">
          <Switch title="Latte Art" text="Hold to pour, stop on the line. Up to 1,000 points." checked={g.latte} onChange={(latte) => put({ latte })} />
          <Switch title="Topping Rush" text="Catch the drops, dodge the ice. Up to 2,000 points." checked={g.catch} onChange={(x) => put({ catch: x })} />
          <Switch title="Build a Stack" text="Drop each pancake on top. Up to 1,500 points." checked={g.stack} onChange={(stack) => put({ stack })} />
        </div>
      </Panel>
      <Panel title="Prizes by score">
        <p className="-mt-1 mb-3 text-xs text-mute">The highest one reached is won. One prize per game each day.</p>
        <div className="space-y-3">
          {g.prizes.map((p, i) => (
            <div key={`${i}-${g.prizes.length}`} className="grid gap-3 sm:grid-cols-[130px_minmax(0,1fr)] sm:items-end">
              <Num label="From" unit="points" min={50} max={2000} value={p.score} onChange={(score) => put({ prizes: at(g.prizes, i, { score }) })} />
              <Prize v={p.voucher} cats={cats} onChange={(voucher) => put({ prizes: at(g.prizes, i, { voucher }) })} onRemove={() => put({ prizes: without(g.prizes, i) })} />
            </div>
          ))}
        </div>
        {g.prizes.length < 5 && <Button tone="quiet" className="mt-3" onClick={() => put({ prizes: [...g.prizes, { score: Math.min(2000, Math.max(0, ...g.prizes.map((p) => p.score)) + 100), voucher: NEW_VOUCHER }] })}><Plus size={15} /> Add a prize</Button>}
      </Panel>
    </div>
  );
}

function FriendsTab({ c, set, cats }: Tab) {
  const f = c.friends;
  const put = <K extends keyof typeof f>(k: K, p: Partial<(typeof f)[K]>) => set({ friends: { ...f, [k]: { ...f[k], ...p } } });
  const game = (k: keyof typeof f, title: string, text: string, children: ReactNode) => (
    <Panel title={title}>
      <Switch title={f[k].on ? 'On' : 'Off'} text={text} checked={f[k].on} onChange={(on) => put(k, { on })} />
      {f[k].on && <div className="mt-4 space-y-4">{children}</div>}
    </Panel>
  );
  const { swap, raid, takes, blind, here, chain } = f;
  const beans = (k: 'battle' | 'swap' | 'raid' | 'duo' | 'aura', label: string) => <Num label={label} unit="Beans" max={5000} value={f[k].beans} onChange={(n) => put(k, { beans: n })} />;
  return (
    <>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {game('battle', 'Tab Battle', 'Spin the wheel or tap fast at the table. The loser pays the bill.', beans('battle', 'For playing, once a day'))}
        {game('duo', 'Duo Mode', 'Cup Mash against a friend. The winner takes their scratch card.', beans('duo', 'If the card is already used'))}
        {game('swap', 'Sip Swap', 'Gift a friend a drink, paid with Beans.', (
          <div className="grid gap-4 sm:grid-cols-3">
            <Rupees label="Dearest gift (Rs.)" value={swap.maxPrice} onChange={(v) => v && put('swap', { maxPrice: v })} />
            {beans('swap', 'Thank-you, once a day')}
            <Num label="Streak ends after" unit="days" min={1} max={30} value={swap.streakDays} onChange={(streakDays) => put('swap', { streakDays })} />
          </div>
        ))}
        {game('blind', 'Blind Order', 'A friend picks the order. It stays secret until it’s opened.', (
          <div className="grid gap-4 sm:grid-cols-2">
            <Num label="Beans on that item" unit="× normal" min={1} max={5} value={blind.multiplier} onChange={(multiplier) => put('blind', { multiplier })} />
            <Num label="Order it within" unit="hours" min={1} max={168} value={blind.hours} onChange={(hours) => put('blind', { hours })} />
          </div>
        ))}
        {game('raid', 'Squad Raid', 'Three or more friends reach the café in time and all win.', (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              <Num label="Time to arrive" unit="minutes" min={15} max={240} value={raid.minutes} onChange={(minutes) => put('raid', { minutes })} />
              {beans('raid', 'Each person gets')}
              <Num label="Prize again after" unit="days" min={1} max={60} value={raid.everyDays} onChange={(everyDays) => put('raid', { everyDays })} />
            </div>
            <Prize v={raid.voucher} cats={cats} onChange={(voucher) => put('raid', { voucher })} onRemove={() => put('raid', { voucher: null })} />
          </>
        ))}
        {game('here', 'Who’s Here', 'Friends can show they’re at the café. Off unless they switch it on.', (
          <>
            <Num label="Shows for" unit="minutes" min={15} max={240} value={here.minutes} onChange={(minutes) => put('here', { minutes })} />
            <div><p className="mb-1.5 text-sm font-medium">For joining a friend, once a day</p><Prize v={here.voucher} cats={cats} onChange={(voucher) => put('here', { voucher })} onRemove={() => put('here', { voucher: null })} /></div>
          </>
        ))}
        {game('chain', 'Pass the Cup', 'Get a drink, buy the next person one.', (
          <>
            {chain.milestones.map((m, i) => (
              <div key={`${i}-${chain.milestones.length}`} className="space-y-3 rounded-[18px] border border-line p-3.5">
                <div className="flex items-end gap-2">
                  <div className="flex-1"><Num label="At" unit="people" min={2} max={500} value={m.links} onChange={(links) => put('chain', { milestones: at(chain.milestones, i, { links }) })} /></div>
                  <div className="flex-1"><Num label="Everyone gets" unit="Beans" max={5000} value={m.beans} onChange={(n) => put('chain', { milestones: at(chain.milestones, i, { beans: n }) })} /></div>
                  <Remove label={`the step at ${m.links}`} onClick={() => put('chain', { milestones: without(chain.milestones, i) })} />
                </div>
                <Prize v={m.voucher} cats={cats} onChange={(voucher) => put('chain', { milestones: at(chain.milestones, i, { voucher }) })} onRemove={() => put('chain', { milestones: at(chain.milestones, i, { voucher: null }) })} />
              </div>
            ))}
            {chain.milestones.length < 6 && <Button tone="quiet" onClick={() => put('chain', { milestones: [...chain.milestones, { links: Math.min(500, Math.max(0, ...chain.milestones.map((m) => m.links)) + 5), beans: 50, voucher: null }] })}><Plus size={15} /> Add a step</Button>}
          </>
        ))}
        {game('aura', 'Coffee Aura', 'Six swipes that find your drink.', beans('aura', 'For playing, once a day'))}
      </div>
      {game('takes', 'Hot Takes', 'One question a day. The bigger side wins the next morning.', (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Num label="Votes needed for a prize" min={1} max={1000} value={takes.minVotes} onChange={(minVotes) => put('takes', { minVotes })} />
            <div><p className="mb-1 text-sm font-medium">Winning side gets</p><Prize v={takes.voucher} cats={cats} onChange={(voucher) => put('takes', { voucher })} onRemove={() => put('takes', { voucher: null })} /></div>
          </div>
          <div>
            <p className="mb-2 text-sm font-medium">Questions, one a day in turn</p>
            <ul className="space-y-2">
              {takes.questions.map((x, i) => {
                const edit = (p: Partial<typeof x>) => put('takes', { questions: at(takes.questions, i, p) });
                return (
                  <li key={x.id} className="grid grid-cols-2 items-center gap-2 rounded-[16px] border border-line p-2.5 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto_auto]">
                    <input className="input max-md:col-span-2" aria-label="Question" placeholder="Question" maxLength={80} value={x.q} onChange={(e) => edit({ q: e.target.value })} />
                    <input className="input" aria-label="First answer" placeholder="Answer 1" maxLength={30} value={x.a} onChange={(e) => edit({ a: e.target.value })} />
                    <input className="input" aria-label="Second answer" placeholder="Answer 2" maxLength={30} value={x.b} onChange={(e) => edit({ b: e.target.value })} />
                    <Toggle label={`Use “${x.q}”`} checked={x.on} onChange={(on) => edit({ on })} />
                    <span className="justify-self-end"><Remove label="this question" onClick={() => put('takes', { questions: without(takes.questions, i) })} /></span>
                  </li>
                );
              })}
            </ul>
            {takes.questions.length < 100 && <Button tone="quiet" className="mt-2" onClick={() => put('takes', { questions: [...takes.questions, { id: newKey(), on: true, q: '', a: '', b: '' }] })}><Plus size={15} /> Add a question</Button>}
          </div>
        </>
      ))}
    </>
  );
}
