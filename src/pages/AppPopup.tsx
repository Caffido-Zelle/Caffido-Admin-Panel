import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ImageOff, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { Panel } from '@/components/kit';
import { PhotoField } from '@/components/PhotoField';
import { DateTimeInput, Select } from '@/components/pickers';
import { Button, ErrorNote, Field, PageHead, Seg, Toggle } from '@/components/ui';
import { api, API_URL, type AppPopup, ok, removeAppPopupImage, uploadAppPopupImage } from '@/lib/api';
import { useSession } from '@/lib/session';

type Settings = AppPopup['settings'];
type Links = AppPopup['links'];
type Page = Settings['pages'][number];
type Look = 'get' | 'open' | 'soon';

const LAYOUTS = [{ value: 'sheet', label: 'Bottom sheet' }, { value: 'card', label: 'Centre card' }, { value: 'bar', label: 'Top bar' }] as const;
const PAGES: [Page, string][] = [['home', 'Home'], ['menu', 'Menu'], ['items', 'Menu items'], ['deals', 'Deals'], ['other', 'All other pages'], ['checkout', 'Checkout and order tracking']];
const COLORS: [keyof Settings['colors'], string][] = [['background', 'Background'], ['text', 'Text'], ['button', 'Button'], ['buttonText', 'Button text']];
const LOOKS = [{ value: 'get', label: 'No app yet' }, { value: 'open', label: 'Has the app' }, { value: 'soon', label: 'iPhone' }] as const;
const OFTEN: [number, string][] = [[0, 'Every visit'], [1, 'After 1 day'], [3, 'After 3 days'], [7, 'After a week'], [14, 'After 2 weeks'], [30, 'After a month']];
const localInput = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + 5 * 3600_000).toISOString().slice(0, 16) : '');
const fromLocal = (v: string) => (v ? `${v}:00+05:00` : null);

/** WCAG contrast between two #RRGGBB colours. */
const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

/** The pop-up on caffido.pk that opens the app or sends phones to their store. */
export function AppPopupPage() {
  const q = useQuery({ queryKey: ['app-popup'], queryFn: async () => ok(await api.GET('/admin/app-popup')), refetchOnWindowFocus: false });
  const d = q.data;
  const { can } = useSession();
  return (
    <>
      <PageHead title="App pop-up" sub="Shown to phones on caffido.pk: opens the app, or takes them to the store" />
      <ErrorNote error={q.error} />
      {q.isPending && <div className="card h-96 animate-pulse bg-sunk" />}
      {d && (
        <div className="space-y-4 pb-24">
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {([['Seen, 30 days', d.last30.android.view + d.last30.ios.view], ['Tapped open or get', d.last30.android.open + d.last30.android.store + d.last30.ios.open + d.last30.ios.store], ['Seen on Android', d.last30.android.view], ['Seen on iPhone', d.last30.ios.view]] as const).map(([k, v]) => <div key={k} className="card p-4"><dt className="text-xs text-mute">{k}</dt><dd className="serif mt-1 text-2xl tabular-nums">{v.toLocaleString('en-PK')}</dd></div>)}
          </dl>
          <Design key={JSON.stringify(d.settings)} d={d} />
          {can('pagebuilder.manage') && <StoreLinks key={JSON.stringify(d.links)} saved={d.links} />}
        </div>
      )}
    </>
  );
}

function Design({ d }: { d: AppPopup }) {
  const qc = useQueryClient();
  const refresh = () => void qc.invalidateQueries({ queryKey: ['app-popup'] });
  const [s, setS] = useState(d.settings);
  const [look, setLook] = useState<Look>('get');
  const save = useMutation({ mutationFn: async () => ok(await api.PUT('/admin/app-popup', { body: s })), onSuccess: refresh });
  const put = (p: Partial<Settings>) => { save.reset(); setS({ ...s, ...p }); };
  const dirty = JSON.stringify(s) !== JSON.stringify(d.settings);
  const hard = contrast(s.colors.background, s.colors.text) < 4.5 ? 'The text is hard to read on this background.' : contrast(s.colors.button, s.colors.buttonText) < 4.5 ? 'The button’s words are hard to read.' : null;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-4">
        <Panel>
          <div className="flex items-center justify-between gap-4 text-sm"><span><b className="block">Show the pop-up</b><span className="text-xs text-mute">Only on phones, and only on caffido.pk itself.</span></span><Toggle label="Show the pop-up" checked={s.active} onChange={(active) => put({ active })} /></div>
        </Panel>
        <Panel title="Design">
          <div className="space-y-4">
            <div><span className="mb-1 block text-sm font-medium">Layout</span><Seg options={LAYOUTS} value={s.layout} onChange={(layout) => put({ layout })} />{s.layout === 'card' && <p className="mt-2 text-xs text-mute">A centre card covers part of the page. Google can rank pages lower for that on phones; the bottom sheet is safer.</p>}</div>
            <PhotoField url={d.imageUrl} upload={uploadAppPopupImage} remove={removeAppPopupImage} onChanged={refresh} hint="JPEG, PNG or WebP, up to 5 MB. Saved straight away." fallback={<span className="grid size-full place-items-center bg-sunk text-mute"><ImageOff size={18} /></span>} />
            <Field label="Title"><input className="input" maxLength={60} value={s.title} onChange={(e) => put({ title: e.target.value })} /></Field>
            <Field label="Text"><textarea className="input min-h-20" maxLength={160} value={s.text} onChange={(e) => put({ text: e.target.value })} /></Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Button, no app"><input className="input" maxLength={28} value={s.getButton} onChange={(e) => put({ getButton: e.target.value })} /></Field>
              <Field label="Button, has the app"><input className="input" maxLength={28} value={s.openButton} onChange={(e) => put({ openButton: e.target.value })} /></Field>
              <Field label="Close"><input className="input" maxLength={20} value={s.closeButton} onChange={(e) => put({ closeButton: e.target.value })} /></Field>
            </div>
            <fieldset><legend className="mb-1 text-sm font-medium">Colours</legend>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{COLORS.map(([k, t]) => <label key={k} className="flex items-center gap-2.5 rounded-xl border border-line p-2 text-xs"><input type="color" className="size-9 shrink-0 cursor-pointer rounded-lg border-0 bg-transparent p-0" value={s.colors[k].toLowerCase()} onChange={(e) => put({ colors: { ...s.colors, [k]: e.target.value.toUpperCase() } })} />{t}</label>)}</div>
              {hard && <p role="status" className="mt-2 text-xs text-bad">{hard}</p>}
            </fieldset>
          </div>
        </Panel>
        <Panel title="iPhone">
          <div className="space-y-4">
            {d.links.appStore ? <p className="text-sm text-mute">There’s an App Store link, so iPhones see the normal pop-up.</p> : (
              <>
                <div className="flex items-center justify-between gap-4 text-sm"><span><b className="block">Show “coming soon” on iPhones</b><span className="text-xs text-mute">Until you add an App Store link below. It has no store button.</span></span><Toggle label="Show coming soon on iPhones" checked={s.comingSoon.on} onChange={(on) => { put({ comingSoon: { ...s.comingSoon, on } }); if (on) setLook('soon'); }} /></div>
                {s.comingSoon.on && <><Field label="Title"><input className="input" maxLength={60} value={s.comingSoon.title} onFocus={() => setLook('soon')} onChange={(e) => put({ comingSoon: { ...s.comingSoon, title: e.target.value } })} /></Field><Field label="Text"><textarea className="input min-h-20" maxLength={160} value={s.comingSoon.text} onFocus={() => setLook('soon')} onChange={(e) => put({ comingSoon: { ...s.comingSoon, text: e.target.value } })} /></Field></>}
              </>
            )}
          </div>
        </Panel>
        <Panel title="When and where">
          <div className="space-y-4">
            <fieldset><legend className="mb-2 text-sm font-medium">Pages</legend><div className="flex flex-wrap gap-2">{PAGES.map(([k, t]) => { const on = s.pages.includes(k); return <button key={k} type="button" aria-pressed={on} onClick={() => put({ pages: on ? s.pages.filter((x) => x !== k) : [...s.pages, k] })} className={`h-9 rounded-full border px-3.5 text-xs font-semibold ${on ? 'border-acc bg-acc text-onacc' : 'border-line text-mute hover:text-ink'}`}>{t}</button>; })}</div>
              {s.pages.length === 0 && <p className="mt-2 text-xs text-bad">Choose at least one page.</p>}
              {s.pages.includes('checkout') && <p className="mt-2 text-xs text-mute">On checkout it can interrupt someone who is about to pay.</p>}
            </fieldset>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Appears after"><Select className="input" value={String(s.delaySeconds)} onChange={(e) => put({ delaySeconds: Number(e.target.value) })}>{[...new Set([0, 2, 4, 8, 15, 30, s.delaySeconds])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n === 0 ? 'Straight away' : `${n} seconds`}</option>)}</Select></Field>
              <Field label="After closing it, show again"><Select className="input" value={String(s.everyDays)} onChange={(e) => put({ everyDays: Number(e.target.value) })}>{(OFTEN.some(([n]) => n === s.everyDays) ? OFTEN : [...OFTEN, [s.everyDays, `After ${s.everyDays} days`] as [number, string]]).map(([n, t]) => <option key={n} value={n}>{t}</option>)}</Select></Field>
              <Field label="From" hint="Empty to start now."><DateTimeInput className="input" value={localInput(s.startsAt)} onChange={(e) => put({ startsAt: fromLocal(e.target.value) })} /></Field>
              <Field label="Until" hint="Empty for no end."><DateTimeInput className="input" value={localInput(s.endsAt)} onChange={(e) => put({ endsAt: fromLocal(e.target.value) })} /></Field>
            </div>
          </div>
        </Panel>
      </div>
      <div className="lg:sticky lg:top-6">
        <Panel title="Preview">
          <div className="mb-3 flex justify-center"><Seg options={LOOKS} value={look} onChange={setLook} /></div>
          <Preview s={s} look={look === 'soon' && d.links.appStore ? 'get' : look} imageUrl={d.imageUrl} />
        </Panel>
      </div>
      {(dirty || save.error) && (
        <div className="fixed inset-x-4 bottom-4 z-30 mx-auto flex max-w-2xl flex-wrap items-center gap-3 rounded-[20px] border border-line bg-panel p-3 pl-5 shadow-2xl lg:left-[272px]">
          <span className="min-w-0 flex-1 text-sm">{save.error ? <span role="alert" className="text-bad">{save.error.message}</span> : <b>Unsaved changes</b>}</span>
          <Button tone="ghost" onClick={() => { save.reset(); setS(d.settings); }}>Discard</Button>
          <Button busy={save.isPending} disabled={!s.pages.length || !s.title.trim() || !s.getButton.trim() || !s.openButton.trim() || !s.closeButton.trim() || !s.comingSoon.title.trim()} onClick={() => save.mutate()}>Save</Button>
        </div>
      )}
    </div>
  );
}

/** The same shapes as the website's AppPopup component. */
function Preview({ s, look, imageUrl }: { s: Settings; look: Look; imageUrl: string | null }) {
  const soon = look === 'soon';
  const title = soon ? s.comingSoon.title : s.title;
  const text = soon ? s.comingSoon.text : s.text;
  const action = soon ? null : look === 'open' ? s.openButton : s.getButton;
  const c = s.colors;
  const src = imageUrl && `${API_URL}${imageUrl}`;
  const hidden = soon && !s.comingSoon.on;
  const button = action && <span className="block rounded-full px-4 py-2.5 text-center text-xs font-semibold" style={{ background: c.button, color: c.buttonText }}>{action}</span>;
  return (
    <div className="relative mx-auto h-[500px] w-[250px] overflow-hidden rounded-[34px] border-[7px] border-ink bg-sunk" role="img" aria-label={`Preview: ${title}`}>
      <div className="space-y-2.5 p-4 opacity-60"><span className="block h-4 w-20 rounded bg-line" /><span className="block h-24 rounded-2xl bg-line" />{[0, 1, 2, 3].map((i) => <span key={i} className="block h-12 rounded-xl bg-line" />)}</div>
      {hidden ? <p className="absolute inset-x-4 bottom-6 rounded-xl bg-panel p-3 text-center text-xs text-mute">iPhones see no pop-up.</p> : s.layout === 'bar' ? (
        <div className="absolute inset-x-0 top-0 flex items-center gap-2 p-2.5 shadow-lg" style={{ background: c.background, color: c.text }}>
          <X size={13} className="shrink-0 opacity-70" />
          {src && <img src={src} alt="" className="size-8 shrink-0 rounded-lg object-cover" />}
          <span className="min-w-0 flex-1"><b className="block truncate text-[11px]">{title}</b><span className="block truncate text-[9.5px] opacity-80">{text}</span></span>
          {action && <span className="shrink-0 rounded-full px-2.5 py-1.5 text-[10px] font-semibold" style={{ background: c.button, color: c.buttonText }}>{action}</span>}
        </div>
      ) : (
        <>
          {s.layout === 'card' && <span className="absolute inset-0 bg-black/45" />}
          <div className={`absolute overflow-hidden shadow-2xl ${s.layout === 'card' ? 'inset-x-4 top-1/2 -translate-y-1/2 rounded-[22px]' : 'inset-x-0 bottom-0 rounded-t-[22px]'}`} style={{ background: c.background, color: c.text }}>
            {src && <img src={src} alt="" className={`w-full object-cover ${s.layout === 'card' ? 'h-32' : 'h-24'}`} />}
            <div className="p-4"><b className="serif block text-lg leading-tight">{title}</b>{text && <p className="mb-3 mt-1 text-xs leading-snug opacity-80">{text}</p>}{button}<span className="mt-2.5 block text-center text-[11px] font-semibold opacity-80">{s.closeButton}</span></div>
          </div>
        </>
      )}
    </div>
  );
}

function StoreLinks({ saved }: { saved: Links }) {
  const qc = useQueryClient();
  const { withReauth } = useSession();
  const [v, setV] = useState({ googlePlay: saved.googlePlay, appStore: saved.appStore ?? '', appleTeamId: saved.appleTeamId ?? '', prints: saved.androidFingerprints.length ? saved.androidFingerprints : [''] });
  const save = useMutation({
    mutationFn: () => withReauth(async () => ok(await api.PUT('/admin/app-links', { body: { googlePlay: v.googlePlay.trim(), appStore: v.appStore.trim() || null, appleTeamId: v.appleTeamId.trim() || null, androidFingerprints: v.prints.map((x) => x.trim()).filter(Boolean) } }))),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['app-popup'] }),
  });
  const put = (p: Partial<typeof v>) => { save.reset(); setV({ ...v, ...p }); };
  return (
    <Panel title="Store links and app details">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Google Play link"><input className="input" type="url" required maxLength={300} value={v.googlePlay} onChange={(e) => put({ googlePlay: e.target.value })} /></Field>
        <div>
          <span className="mb-1 block text-sm font-medium">Android fingerprint (SHA-256)</span>
          <div className="space-y-2">{v.prints.map((x, i) => <div key={i} className="flex gap-2"><input className="input font-mono text-xs" aria-label={`SHA-256 fingerprint ${i + 1}`} maxLength={100} placeholder="AA:BB:CC:…" value={x} onChange={(e) => put({ prints: v.prints.map((y, k) => (k === i ? e.target.value : y)) })} />{v.prints.length > 1 && <button type="button" aria-label={`Remove fingerprint ${i + 1}`} onClick={() => put({ prints: v.prints.filter((_, k) => k !== i) })} className="grid size-11 shrink-0 place-items-center rounded-full border border-line text-mute hover:text-bad"><X size={15} /></button>}</div>)}</div>
          <p className="mt-1 text-xs text-mute">In Play Console, open the App signing page and copy “SHA-256 certificate fingerprint” of the <b>app signing key</b>. Links open in the app only after this is saved.</p>
          {v.prints.length < 5 && <button type="button" onClick={() => put({ prints: [...v.prints, ''] })} className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-caramel"><Plus size={13} /> Add another</button>}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="App Store link" hint="Leave empty until the iPhone app is live."><input className="input" type="url" maxLength={300} placeholder="https://apps.apple.com/…" value={v.appStore} onChange={(e) => put({ appStore: e.target.value })} /></Field>
          <Field label="Apple Team ID" hint="Ten letters and numbers, for iPhone links."><input className="input" maxLength={10} value={v.appleTeamId} onChange={(e) => put({ appleTeamId: e.target.value })} /></Field>
        </div>
        <ErrorNote error={save.error} />
        {save.isSuccess && <p role="status" className="text-sm text-ok">Saved.</p>}
        <Button type="submit" busy={save.isPending}>Save links</Button>
      </form>
    </Panel>
  );
}
