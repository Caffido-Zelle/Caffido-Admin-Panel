import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ImageOff, Plus, Send, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Panel } from '@/components/kit';
import { PhotoField } from '@/components/PhotoField';
import { DateTimeInput, Select, TimeInput } from '@/components/pickers';
import { Badge, Button, ErrorNote, Field, Modal, PageHead, Seg, Toggle } from '@/components/ui';
import { api, API_URL, type Notifications, ok, type PopupItem, removePopupImage, uploadPopupImage } from '@/lib/api';
import { when } from '@/lib/format';
import { useSession } from '@/lib/session';

type Settings = Notifications['settings'];
type Screen = PopupItem['screen'];
const TABS = [{ value: 'auto', label: 'Automatic' }, { value: 'send', label: 'Send a message' }, { value: 'popups', label: 'Pop-ups' }] as const;
const SCREENS: [Screen, string][] = [['menu', 'Menu'], ['deals', 'Deals'], ['rewards', 'Rewards and vouchers'], ['play', 'Games'], ['orders', 'My orders']];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const AUTO: { key: 'voucherActive' | 'voucherEnding' | 'beans' | 'deals' | 'comeBack'; title: string; text: string }[] = [
  { key: 'voucherActive', title: 'A voucher unlocks', text: 'At 10 AM on the day it becomes active.' },
  { key: 'voucherEnding', title: 'A voucher’s last day', text: 'At 4 PM, if it hasn’t been used.' },
  { key: 'beans', title: 'Beans earned', text: 'As soon as an order is finished.' },
  { key: 'deals', title: 'A timed deal starts', text: 'For deals with set hours, such as Coffee Happy Hours.' },
  { key: 'comeBack', title: 'We’ve missed you', text: 'Two weeks after someone’s last app order, at 6 PM.' },
];

/** What customers are told in the app and on their phone, and the pop-ups they see. */
export function NotificationsPage() {
  const [tab, setTab] = useState<(typeof TABS)[number]['value']>('auto');
  const q = useQuery({ queryKey: ['notifications'], queryFn: async () => ok(await api.GET('/admin/notifications')), refetchOnWindowFocus: false });
  const d = q.data;
  return (
    <>
      <PageHead title="Notifications" sub="Reminders, messages and pop-ups in the app"><Seg options={TABS} value={tab} onChange={setTab} /></PageHead>
      <ErrorNote error={q.error} />
      {d && !d.pushReady && <p className="mb-4 rounded-[20px] bg-warn/10 p-4 text-sm"><b>Phone notifications aren’t connected yet.</b> Customers still see everything in the app’s inbox. To send to phones too, add your Firebase key to the API’s <code>.env</code>.</p>}
      {d && tab !== 'popups' && (
        <dl className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {([['Customers reached', d.reach], ['Phones connected', d.phones], ['Sent to phones, 7 days', d.last7.sent], ['Opened, 7 days', d.last7.read]] as const).map(([k, v]) => <div key={k} className="card p-4"><dt className="text-xs text-mute">{k}</dt><dd className="serif mt-1 text-2xl tabular-nums">{v.toLocaleString('en-PK')}</dd></div>)}
        </dl>
      )}
      {q.isPending && tab !== 'popups' && <div className="card h-80 animate-pulse bg-sunk" />}
      {d && tab === 'auto' && <Automatic key={JSON.stringify(d.settings)} saved={d.settings} />}
      {d && tab === 'send' && <SendMessage reach={d.reach} />}
      {tab === 'popups' && <Popups />}
    </>
  );
}

function Automatic({ saved }: { saved: Settings }) {
  const qc = useQueryClient();
  const [s, setS] = useState(saved);
  const save = useMutation({ mutationFn: async () => ok(await api.PUT('/admin/notifications', { body: s })), onSuccess: () => void qc.invalidateQueries({ queryKey: ['notifications'] }) });
  const daily = (p: Partial<Settings['daily']>) => { save.reset(); setS({ ...s, daily: { ...s.daily, ...p } }); };
  const message = (i: number, p: Partial<Settings['daily']['messages'][number]>) => daily({ messages: s.daily.messages.map((m, k) => (k === i ? { ...m, ...p } : m)) });
  const dirty = JSON.stringify(s) !== JSON.stringify(saved);
  const days = s.daily.days;
  return (
    <div className="space-y-4 pb-20">
      <Panel title="Daily reminder">
        <div className="flex items-center justify-between gap-4 text-sm"><span><b className="block">Send one every day</b><span className="text-xs text-mute">The messages below take turns, one a day.</span></span><Toggle label="Daily reminder" checked={s.daily.on} onChange={(on) => daily({ on })} /></div>
        {s.daily.on && (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
              <div className="w-36"><Field label="Time"><TimeInput className="input" value={s.daily.time} onChange={(e) => daily({ time: e.target.value })} /></Field></div>
              <fieldset><legend className="mb-2 text-sm font-medium">{days.length ? 'Only on these days' : 'Every day'}</legend>
                <div className="flex flex-wrap gap-2">{DAYS.map((x, i) => { const on = days.includes(i + 1); return <button key={x} type="button" aria-pressed={on} onClick={() => daily({ days: on ? days.filter((n) => n !== i + 1) : [...days, i + 1].sort() })} className={`h-9 rounded-full border px-3.5 text-xs font-semibold ${on ? 'border-acc bg-acc text-onacc' : 'border-line text-mute hover:text-ink'}`}>{x}</button>; })}</div>
              </fieldset>
            </div>
            <ol className="space-y-2">
              {s.daily.messages.map((m, i) => (
                <li key={i} className="grid items-center gap-2 rounded-[16px] border border-line p-2.5 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto]">
                  <input className="input font-semibold" aria-label={`Message ${i + 1} title`} maxLength={50} value={m.title} onChange={(e) => message(i, { title: e.target.value })} />
                  <input className="input" aria-label={`Message ${i + 1} text`} maxLength={140} value={m.body} onChange={(e) => message(i, { body: e.target.value })} />
                  {s.daily.messages.length > 1 && <button type="button" aria-label={`Remove message ${i + 1}`} onClick={() => daily({ messages: s.daily.messages.filter((_, k) => k !== i) })} className="grid size-10 place-items-center rounded-full border border-line text-mute hover:border-bad hover:text-bad"><Trash2 size={15} /></button>}
                </li>
              ))}
            </ol>
            {s.daily.messages.length < 31 && <Button tone="quiet" onClick={() => daily({ messages: [...s.daily.messages, { title: 'Coffee o’clock', body: 'Order ahead and skip the wait.' }] })}><Plus size={15} /> Add a message</Button>}
          </div>
        )}
      </Panel>
      <Panel title="When something happens">
        <ul className="divide-y divide-line">{AUTO.map((a) => <li key={a.key} className="flex items-center justify-between gap-4 py-3 text-sm"><span><b className="block">{a.title}</b><span className="text-xs text-mute">{a.text}</span></span><Toggle label={a.title} checked={s[a.key]} onChange={(v) => { save.reset(); setS({ ...s, [a.key]: v }); }} /></li>)}</ul>
        <p className="mt-2 text-xs text-mute">Order updates are always sent. Customers can switch offers and reminders off in the app.</p>
      </Panel>
      {(dirty || save.error) && (
        <div className="fixed inset-x-4 bottom-4 z-30 mx-auto flex max-w-2xl flex-wrap items-center gap-3 rounded-[20px] border border-line bg-panel p-3 pl-5 shadow-2xl lg:left-[272px]">
          <span className="min-w-0 flex-1 text-sm">{save.error ? <span role="alert" className="text-bad">{save.error.message}</span> : <b>Unsaved changes</b>}</span>
          <Button tone="ghost" onClick={() => { save.reset(); setS(saved); }}>Discard</Button>
          <Button busy={save.isPending} onClick={() => save.mutate()}>Save</Button>
        </div>
      )}
    </div>
  );
}

function SendMessage({ reach }: { reach: number }) {
  const { withReauth } = useSession();
  const [m, setM] = useState<{ title: string; body: string; screen: Screen }>({ title: '', body: '', screen: 'menu' });
  const [asking, setAsking] = useState(false);
  const send = useMutation({ mutationFn: () => withReauth(async () => ok(await api.POST('/admin/notifications/send', { body: m }))), onSuccess: () => { setM({ title: '', body: '', screen: 'menu' }); setAsking(false); } });
  const put = (p: Partial<typeof m>) => { send.reset(); setM({ ...m, ...p }); };
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <Panel title="Send a message now">
        <div className="space-y-4">
          <Field label="Title"><input className="input" maxLength={50} value={m.title} onChange={(e) => put({ title: e.target.value })} placeholder="New: Bounty Frappe" /></Field>
          <Field label="Message"><textarea className="input min-h-20" maxLength={140} value={m.body} onChange={(e) => put({ body: e.target.value })} placeholder="Coconut, chocolate and coffee. Try it today." /></Field>
          <Field label="Opens"><Select className="input" value={m.screen} onChange={(e) => put({ screen: e.target.value as Screen })}>{SCREENS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></Field>
          {send.data && <p role="status" className="rounded-xl bg-ok/10 px-4 py-3 text-sm">Sent to {send.data.sent.toLocaleString('en-PK')} customers.</p>}
          <Button disabled={!m.title.trim() || !m.body.trim() || reach === 0} onClick={() => setAsking(true)}><Send size={15} /> Send…</Button>
          {reach === 0 && <p className="text-xs text-mute">Nobody to send to yet. Customers appear here once they open the new app version.</p>}
        </div>
      </Panel>
      <Panel title="On the phone"><div className="rounded-[20px] bg-sunk p-4"><p className="mb-1 text-xs text-mute">Caffido · now</p><p className="text-sm font-semibold">{m.title || 'Title'}</p><p className="text-sm text-mute">{m.body || 'Your message'}</p></div></Panel>
      {asking && (
        <Modal open onClose={() => setAsking(false)} title="Send this now?" width="max-w-md">
          <p className="text-sm"><b>{m.title}</b><br />{m.body}</p>
          <p className="mt-3 text-sm text-mute">It goes to {reach.toLocaleString('en-PK')} customers straight away and can’t be taken back.</p>
          <div className="mt-3"><ErrorNote error={send.error} /></div>
          <div className="mt-4 flex justify-end gap-2"><Button tone="ghost" onClick={() => setAsking(false)}>Cancel</Button><Button busy={send.isPending} onClick={() => send.mutate()}>Send to everyone</Button></div>
        </Modal>
      )}
    </div>
  );
}

const AUDIENCE = { all: 'Everyone', new: 'New customers (no order yet)', returning: 'Customers who have ordered' } as const;
const localInput = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + 5 * 3600_000).toISOString().slice(0, 16) : '');
const fromLocal = (v: string) => (v ? `${v}:00+05:00` : null);
const status = (p: PopupItem) => { const now = new Date().toISOString(); return !p.active ? ['Off', 'mute'] as const : p.endsAt && p.endsAt <= now ? ['Ended', 'mute'] as const : p.startsAt && p.startsAt > now ? ['Scheduled', 'acc'] as const : ['Live', 'ok'] as const; };

function Popups() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['popups'], queryFn: async () => ok(await api.GET('/admin/popups')) });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['popups'] });
  const [edit, setEdit] = useState<string | 'new' | null>(null);
  const item = q.data?.find((p) => p.id === edit) ?? null;
  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3"><p className="text-sm text-mute">Shown when the app opens, never during checkout. One at a time.</p><Button onClick={() => setEdit('new')}><Plus size={15} /> New pop-up</Button></div>
      <ErrorNote error={q.error} />
      {q.data?.length === 0 && <div className="card p-8 text-center text-sm text-mute">No pop-ups yet. Make one to welcome new customers with their Rs 27 coffee.</div>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {q.data?.map((p) => (
          <button key={p.id} type="button" onClick={() => setEdit(p.id)} className="card overflow-hidden text-left transition hover:shadow-xl">
            {p.imageUrl ? <img src={`${API_URL}${p.imageUrl}`} alt="" className="h-36 w-full object-cover" /> : <span className="grid h-36 place-items-center bg-sunk text-mute"><ImageOff size={20} /></span>}
            <span className="block p-4"><span className="flex items-center justify-between gap-2"><b className="truncate">{p.title}</b><Badge tone={status(p)[1]}>{status(p)[0]}</Badge></span><span className="mt-1 block text-xs text-mute">{AUDIENCE[p.audience]} · {p.frequency === 'once' ? 'once each' : 'once a day'}{p.endsAt ? ` · until ${when(p.endsAt)}` : ''}</span></span>
          </button>
        ))}
      </div>
      {edit && (edit === 'new' || item) && <PopupEditor key={edit} p={item} onClose={() => setEdit(null)} onChanged={refresh} onMade={(id) => { refresh(); setEdit(id); }} />}
    </>
  );
}

function PopupEditor({ p, onClose, onChanged, onMade }: { p: PopupItem | null; onClose: () => void; onChanged: () => void; onMade: (id: string) => void }) {
  const [v, setV] = useState({ title: p?.title ?? '', body: p?.body ?? '', buttonLabel: p?.buttonLabel ?? 'Show me', screen: p?.screen ?? ('rewards' as Screen), audience: p?.audience ?? ('new' as const), frequency: p?.frequency ?? ('once' as const), startsAt: localInput(p?.startsAt ?? null), endsAt: localInput(p?.endsAt ?? null), active: p?.active ?? false });
  const put = (x: Partial<typeof v>) => setV({ ...v, ...x });
  const save = useMutation({
    mutationFn: async () => {
      const body = { ...v, title: v.title.trim(), body: v.body.trim(), buttonLabel: v.buttonLabel.trim(), startsAt: fromLocal(v.startsAt), endsAt: fromLocal(v.endsAt) };
      return p ? ok(await api.PUT('/admin/popups/{id}', { params: { path: { id: p.id } }, body })) : ok(await api.POST('/admin/popups', { body }));
    },
    onSuccess: (r) => { if (p) { onChanged(); onClose(); } else onMade(r.id); },
  });
  const del = useMutation({ mutationFn: async () => ok(await api.DELETE('/admin/popups/{id}', { params: { path: { id: p!.id } } })), onSuccess: () => { onChanged(); onClose(); } });
  return (
    <Modal open onClose={onClose} title={p ? 'Pop-up' : 'New pop-up'} width="max-w-2xl">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div className="flex items-center justify-between rounded-[14px] bg-sunk p-3.5 text-sm"><b>Show this pop-up</b><Toggle label="Show this pop-up" checked={v.active} onChange={(active) => put({ active })} /></div>
        {p ? <PhotoField url={p.imageUrl} upload={(f) => uploadPopupImage(p.id, f)} remove={() => removePopupImage(p.id)} onChanged={onChanged} hint="JPEG, PNG or WebP, up to 5 MB. A wide picture looks best." fallback={<span className="grid size-full place-items-center bg-sunk text-mute"><ImageOff size={18} /></span>} /> : <p className="text-xs text-mute">Save it first, then add a picture here.</p>}
        <Field label="Title"><input className="input" required maxLength={60} value={v.title} onChange={(e) => put({ title: e.target.value })} placeholder="Your first coffee is Rs 27" /></Field>
        <Field label="Text"><textarea className="input min-h-20" maxLength={200} value={v.body} onChange={(e) => put({ body: e.target.value })} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Button" hint="Empty for no button."><input className="input" maxLength={28} value={v.buttonLabel} onChange={(e) => put({ buttonLabel: e.target.value })} /></Field>
          <Field label="Button opens"><Select className="input" value={v.screen} onChange={(e) => put({ screen: e.target.value as Screen })}>{SCREENS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></Field>
          <Field label="Who sees it"><Select className="input" value={v.audience} onChange={(e) => put({ audience: e.target.value as PopupItem['audience'] })}>{Object.entries(AUDIENCE).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Select></Field>
          <Field label="How often"><Select className="input" value={v.frequency} onChange={(e) => put({ frequency: e.target.value as PopupItem['frequency'] })}><option value="once">Once per person</option><option value="daily">Once a day</option></Select></Field>
          <Field label="Starts" hint="Empty: now."><DateTimeInput className="input" value={v.startsAt} onChange={(e) => put({ startsAt: e.target.value })} /></Field>
          <Field label="Ends" hint="Empty: until you switch it off."><DateTimeInput className="input" value={v.endsAt} onChange={(e) => put({ endsAt: e.target.value })} /></Field>
        </div>
        <ErrorNote error={save.error ?? del.error} />
        <div className="flex items-center justify-between gap-2">
          {p ? <Button tone="quiet" busy={del.isPending} onClick={() => confirm(`Delete “${p.title}”?`) && del.mutate()}><Trash2 size={15} /> Delete</Button> : <span />}
          <span className="flex gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending} disabled={!v.title.trim()}>{p ? 'Save' : 'Save and add picture'}</Button></span>
        </div>
      </form>
    </Modal>
  );
}
