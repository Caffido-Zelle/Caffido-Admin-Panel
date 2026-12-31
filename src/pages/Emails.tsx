import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, RotateCcw, Send } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Panel } from '@/components/kit';
import { Badge, Button, ErrorNote, Field, PageHead, Seg, Toggle } from '@/components/ui';
import { api, API_URL, type EmailItem, ok } from '@/lib/api';
import { useSession } from '@/lib/session';

type Key = EmailItem['key'];
type Draft = EmailItem['current'];
const WIDTHS = [{ value: 'desktop', label: 'Desktop' }, { value: 'phone', label: 'Phone' }] as const;

/** Every email customers get: edit the HTML, see it, send yourself a test. */
export function EmailsPage() {
  const q = useQuery({ queryKey: ['emails'], queryFn: async () => ok(await api.GET('/admin/emails')), refetchOnWindowFocus: false });
  const [key, setKey] = useState<Key>('welcome');
  const [dirty, setDirty] = useState(false);
  const item = q.data?.templates.find((t) => t.key === key);
  const open = (k: Key) => { if (k !== key && (!dirty || confirm('Leave without saving your changes?'))) { setKey(k); setDirty(false); } };
  return (
    <>
      <PageHead title="Emails" sub="What customers receive, in your own design" />
      <ErrorNote error={q.error} />
      {q.data && !q.data.canSend && <p className="mb-4 rounded-[20px] bg-warn/10 p-4 text-sm"><b>Emails aren’t being sent yet.</b> Add the SMTP settings to the API’s <code>.env</code> on the server. You can edit and preview until then.</p>}
      {q.isPending && <div className="card h-80 animate-pulse bg-sunk" />}
      {q.data && item && (
        <div className="grid items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
          <nav aria-label="Emails" className="card p-2 max-lg:flex max-lg:overflow-x-auto">
            {q.data.templates.map((t) => (
              <button key={t.key} type="button" aria-current={t.key === key ? 'page' : undefined} onClick={() => open(t.key)} className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-sm transition max-lg:w-auto max-lg:shrink-0 ${t.key === key ? 'bg-acc/10 font-semibold text-acc' : 'hover:bg-sunk'}`}>
                <span>{t.name}</span>
                {!t.current.on ? <Badge tone="mute">Off</Badge> : t.changed ? <Badge tone="acc">Edited</Badge> : null}
              </button>
            ))}
          </nav>
          <Editor key={key} item={item} canSend={q.data.canSend} onDirty={setDirty} />
        </div>
      )}
    </>
  );
}

function Editor({ item, canSend, onDirty }: { item: EmailItem; canSend: boolean; onDirty: (v: boolean) => void }) {
  const qc = useQueryClient();
  const { withReauth } = useSession();
  const [d, setD] = useState<Draft>(item.current);
  const [width, setWidth] = useState<'desktop' | 'phone'>('desktop');
  const area = useRef<HTMLTextAreaElement>(null);
  const dirty = JSON.stringify(d) !== JSON.stringify(item.current);
  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  const params = { path: { key: item.key } };
  const refresh = (next: Draft) => { setD(next); void qc.invalidateQueries({ queryKey: ['emails'] }); };

  const preview = useMutation({ mutationFn: async (body: Draft) => ok(await api.POST('/admin/emails/{key}/preview', { params, body })) });
  const save = useMutation({ mutationFn: () => withReauth(async () => ok(await api.PUT('/admin/emails/{key}', { params, body: d }))), onSuccess: refresh });
  const back = useMutation({ mutationFn: () => withReauth(async () => ok(await api.DELETE('/admin/emails/{key}', { params }))), onSuccess: refresh });
  const test = useMutation({ mutationFn: async () => ok(await api.POST('/admin/emails/{key}/test', { params, body: d })) });

  // The preview follows the typing, a moment behind.
  const { mutate: show } = preview;
  useEffect(() => {
    const t = setTimeout(() => show(d), 500);
    return () => clearTimeout(t);
  }, [d, show]);

  const put = (p: Partial<Draft>) => { save.reset(); test.reset(); setD((x) => ({ ...x, ...p })); };
  const insert = (name: string) => {
    const el = area.current;
    const at = el ? [el.selectionStart, el.selectionEnd] as const : [d.html.length, d.html.length] as const;
    put({ html: `${d.html.slice(0, at[0])}{{${name}}}${d.html.slice(at[1])}` });
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at[0] + name.length + 4, at[0] + name.length + 4); });
  };
  const layout = item.key === 'layout';
  return (
    <div className="grid min-w-0 items-start gap-4 2xl:grid-cols-2">
      <Panel title={item.name}>
        <p className="-mt-1 mb-4 text-sm text-mute">{item.when}</p>
        {!item.always && <div className="mb-4 flex items-center justify-between rounded-[14px] bg-sunk p-3.5 text-sm"><b>Send this email</b><Toggle label="Send this email" checked={d.on} onChange={(on) => put({ on })} /></div>}
        <div className="space-y-4">
          {!layout && <Field label="Subject"><input className="input" maxLength={150} value={d.subject} onChange={(e) => put({ subject: e.target.value })} /></Field>}
          {!layout && <Field label="Preview line" hint="The grey text next to the subject in the inbox."><input className="input" maxLength={200} value={d.preview} onChange={(e) => put({ preview: e.target.value })} /></Field>}
          <Field label="HTML" hint={layout ? 'The email itself goes where {{content}} is.' : 'Only the middle of the email. The logo and footer come from “Design for every email”.'}>
            <textarea ref={area} className="input min-h-[420px] font-mono !text-xs leading-relaxed" spellCheck={false} maxLength={40_000} value={d.html} onChange={(e) => put({ html: e.target.value })} />
          </Field>
          <div>
            <p className="mb-2 text-sm font-medium">Filled in when it’s sent. Tap to insert:</p>
            <div className="flex flex-wrap gap-2">{item.placeholders.map((k) => <button key={k} type="button" onClick={() => insert(k)} className="h-8 rounded-full border border-line px-3 font-mono text-xs text-mute transition hover:border-warn hover:text-ink">{`{{${k}}}`}{item.required.includes(k) && ' *'}</button>)}</div>
            {item.required.length > 0 && <p className="mt-2 text-xs text-mute">* This email doesn’t work without it.</p>}
          </div>
          <ErrorNote error={save.error ?? back.error} />
          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            <Button busy={save.isPending} disabled={!dirty} onClick={() => save.mutate()}>Save</Button>
            {dirty && <Button tone="ghost" onClick={() => setD(item.current)}>Discard</Button>}
            {item.changed && <Button tone="quiet" busy={back.isPending} onClick={() => confirm('Go back to the original email? Your version is replaced.') && back.mutate()}><RotateCcw size={15} /> Original</Button>}
          </div>
        </div>
      </Panel>
      <Panel title="Preview">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <Seg options={WIDTHS} value={width} onChange={setWidth} />
          <div className="flex gap-2">
            {preview.data && <a className="inline-flex h-10 items-center gap-2 rounded-full px-3 text-sm font-semibold text-mute hover:text-ink" href={`${API_URL}/v1${preview.data.path}`} target="_blank" rel="noreferrer"><Eye size={15} /> Open</a>}
            <Button tone="ghost" busy={test.isPending} disabled={!canSend} onClick={() => test.mutate()}><Send size={15} /> Send me a test</Button>
          </div>
        </div>
        {test.data && <p role="status" className="mb-3 rounded-xl bg-ok/10 px-4 py-3 text-sm">Sent to {test.data.sentTo}</p>}
        <ErrorNote error={test.error ?? preview.error} />
        {!layout && preview.data && <p className="mb-3 truncate text-sm"><span className="text-mute">Subject: </span><b>{preview.data.subject}</b></p>}
        <div className="overflow-hidden rounded-[18px] border border-line bg-sunk">
          {preview.data
            ? <iframe title="Email preview" src={`${API_URL}/v1${preview.data.path}`} sandbox="allow-popups" referrerPolicy="no-referrer" className={`mx-auto block h-[720px] w-full bg-white ${width === 'phone' ? 'max-w-[375px]' : ''}`} />
            : <div className="h-[720px] animate-pulse" />}
        </div>
        <p className="mt-3 text-xs text-mute">Example details. Real customers’ details are filled in when it’s sent.</p>
      </Panel>
    </div>
  );
}
