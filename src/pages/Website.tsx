import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  FileText,
  GalleryHorizontal,
  HelpCircle,
  History,
  Image as ImageIcon,
  ImagePlus,
  LayoutTemplate,
  ListChecks,
  MapPin,
  Megaphone,
  MousePointerClick,
  Plus,
  Save,
  Send,
  Settings2,
  Sparkles,
  Star,
  Trash2,
  UtensilsCrossed,
  BookOpen,
  Gift,
  Smartphone,
} from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { Panel } from '@/components/kit';
import { Badge, Button, ErrorNote, Field, Modal, PageHead, Seg, Toggle } from '@/components/ui';
import { api, ApiFailure, mediaUrl, ok, type SiteBlock, type SiteLink, type SiteNav, type SiteNavDetail, type SitePage, type SitePageDetail, type SitePageItem, uploadSiteImage } from '@/lib/api';
import { when } from '@/lib/format';

const SITE_URL = (import.meta.env.VITE_SITE_URL || 'https://caffido.pk').replace(/\/+$/, '');
import { useSession } from '@/lib/session';
import { Select } from '@/components/pickers';

type BlockType = SiteBlock['type'];

/** Every kind of section, in the order offered in "Add section". */
const KINDS: { type: BlockType; label: string; hint: string; icon: typeof Star }[] = [
  { type: 'hero', label: 'Hero banner', hint: 'Big heading, short text, photo and buttons. Usually first.', icon: LayoutTemplate },
  { type: 'promo', label: 'Promo strip', hint: 'One-line announcement with an optional button.', icon: Megaphone },
  { type: 'deals', label: 'Deals', hint: 'The live deals from Menu → Deals & bundles.', icon: Sparkles },
  { type: 'menu', label: 'Menu', hint: 'The full Caffido or Icy-Kream menu, ready to order.', icon: UtensilsCrossed },
  { type: 'featured', label: 'Featured items', hint: 'A handful of items you pick, with prices and Add buttons.', icon: Star },
  { type: 'imageText', label: 'Image and text', hint: 'A photo beside a heading, text and a button.', icon: ImageIcon },
  { type: 'gallery', label: 'Gallery', hint: 'A row of photos.', icon: GalleryHorizontal },
  { type: 'visit', label: 'Visit us', hint: 'Address, opening hours and ordering times, from Branches.', icon: MapPin },
  { type: 'faq', label: 'Questions', hint: 'Questions and answers that open on tap.', icon: HelpCircle },
  { type: 'cta', label: 'Call to action', hint: 'A heading and one button, on a dark band.', icon: MousePointerClick },
  { type: 'text', label: 'Text', hint: 'Plain text with headings and bullet points (Terms, Privacy…).', icon: FileText },
  { type: 'rewards', label: 'Rewards', hint: 'How Beans work: a card and up to four perks.', icon: Gift },
  { type: 'app', label: 'Get the app', hint: 'App Store and Google Play badges with a QR code (links set in Header & footer).', icon: Smartphone },
  { type: 'story', label: 'Our story', hint: 'A centred heading and a short paragraph.', icon: BookOpen },
];
const kindOf = (t: BlockType) => KINDS.find((k) => k.type === t)!;

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => (b % 36).toString(36)).join('') + Date.now().toString(36).slice(-4);

const blank = (type: BlockType): SiteBlock => {
  const base = { id: newId(), hidden: false, anchor: null };
  switch (type) {
    case 'hero': return { ...base, type, showStatus: true, heading: 'A new *heading*', text: '', image: null, primary: { label: 'Order now', href: '#menu' }, secondary: null, slides: [], autoSlides: false };
    case 'promo': return { ...base, type, text: 'Something new is here', button: null };
    case 'deals': return { ...base, type, kicker: 'Deals', heading: 'Better together' };
    case 'menu': return { ...base, type, brand: 'caffido', kicker: 'Fresh every day', heading: 'Caffido', text: '', favourites: [], showDeals: true };
    case 'featured': return { ...base, type, kicker: '', heading: 'Our favourites', text: '', productIds: [] };
    case 'imageText': return { ...base, type, kicker: '', heading: 'Our story', text: '', image: null, imageSide: 'right', button: null };
    case 'gallery': return { ...base, type, kicker: '', heading: '', images: [] };
    case 'visit': return { ...base, type, kicker: 'Visit', heading: '' };
    case 'faq': return { ...base, type, kicker: '', heading: 'Questions', items: [{ question: '', answer: '' }] };
    case 'cta': return { ...base, type, heading: 'Hungry?', text: '', button: { label: 'Order now', href: '/#menu' } };
    case 'text': return { ...base, type, heading: '', body: '' };
    case 'rewards': return { ...base, type, kicker: 'Caffido rewards', heading: 'Earn Beans\non every order', text: '', cardHeading: '1 Bean', cardText: 'for every Rs. 10 you spend', cardNote: '', button: { label: 'Get the app', href: '#app' }, perks: [{ icon: '☕', title: 'Order', text: '' }] };
    case 'app': return { ...base, type, kicker: 'The Caffido app', heading: 'Get the Caffido app', text: '' };
    case 'story': return { ...base, type, kicker: 'Our story', heading: 'Made the moment you order.', text: '' };
  }
};

const summary = (b: SiteBlock): string => {
  switch (b.type) {
    case 'hero': return b.heading.replace(/\*/g, '').replace(/\n/g, ' ');
    case 'promo': return b.text;
    case 'menu': return `${b.brand === 'caffido' ? 'Caffido' : 'Icy-Kream'} menu${b.heading ? ` · ${b.heading}` : ''}`;
    case 'featured': return `${b.heading || 'Featured'} · ${b.productIds.length} item${b.productIds.length === 1 ? '' : 's'}`;
    case 'gallery': return `${b.heading || 'Gallery'} · ${b.images.length} photo${b.images.length === 1 ? '' : 's'}`;
    case 'faq': return `${b.heading || 'Questions'} · ${b.items.length}`;
    case 'visit': return b.heading || 'Branch name, address and hours';
    case 'text': return b.heading || (b.body.split('\n')[0] ?? '').slice(0, 80) || 'Empty';
    case 'rewards': return `${b.heading.replace(/\n/g, ' ')} · ${b.perks.length} perk${b.perks.length === 1 ? '' : 's'}`;
    default: return 'heading' in b ? b.heading : '';
  }
};

const move = <T,>(list: T[], i: number, d: -1 | 1): T[] => {
  const next = [...list];
  const [x] = next.splice(i, 1);
  next.splice(i + d, 0, x!);
  return next;
};

/** Turns "content.blocks.2.button.href: message" into words an editor understands. */
const explain = (e: unknown, page?: SitePage): string | null => {
  if (!e) return null;
  if (!(e instanceof ApiFailure)) return e instanceof Error ? e.message : 'Something went wrong.';
  const f = e.fields?.[0];
  if (!f) return e.message;
  const parts = f.path.split('.');
  const bi = parts.indexOf('blocks');
  if (bi >= 0 && page) {
    const n = Number(parts[bi + 1]);
    const b = page.blocks[n];
    const field = parts.slice(bi + 2).filter((p) => Number.isNaN(Number(p))).join(' › ');
    return `Section ${n + 1}${b ? ` (${kindOf(b.type).label})` : ''}${field ? `, ${field}` : ''}: ${f.message}`;
  }
  const field = parts.filter((p) => p !== 'content' && Number.isNaN(Number(p))).join(' › ');
  return field ? `${field}: ${f.message}` : f.message;
};

function useUnsavedWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const on = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', on);
    return () => window.removeEventListener('beforeunload', on);
  }, [dirty]);
}

/** Website page builder (Super Admin). */
export function WebsitePage() {
  const [tab, setTab] = useState<'pages' | 'nav'>('pages');
  return (
    <>
      <PageHead title="Website" sub="Pages, sections, header and footer of caffido.pk. Changes stay in draft until you publish them.">
        <Seg options={[{ value: 'pages', label: 'Pages' }, { value: 'nav', label: 'Header & footer' }] as const} value={tab} onChange={setTab} />
      </PageHead>
      {tab === 'pages' ? <Pages /> : <NavigationEditor />}
    </>
  );
}

// ---------------------------------------------------------------- Pages

function Pages() {
  const [picked, setPicked] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const list = useQuery({ queryKey: ['site-pages'], queryFn: async () => ok(await api.GET('/admin/site/pages')) });
  const pages = list.data ?? [];
  const current = pages.find((p) => p.id === picked) ?? pages[0];
  return (
    <div className="grid gap-4 xl:grid-cols-[300px_1fr]">
      <Panel className="self-start xl:sticky xl:top-4" title="Pages" right={<button type="button" className="flex items-center gap-1 text-sm font-semibold text-caramel" onClick={() => setCreating(true)}><Plus size={15} /> New page</button>}>
        <ErrorNote error={list.error} />
        <ul className="space-y-2">
          {pages.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => setPicked(p.id)} className={`w-full rounded-[14px] border p-3 text-left transition ${current?.id === p.id ? 'border-warn bg-warn/10' : 'border-line hover:border-warn/60'} ${p.archived ? 'opacity-60' : ''}`}>
                <b className="block text-sm">{p.title}</b>
                <span className="block truncate text-xs text-mute">caffido.pk{p.slug === 'home' ? '' : `/${p.slug}`}</span>
                <span className="mt-2 flex flex-wrap gap-1.5"><PageStatus p={p} /></span>
              </button>
            </li>
          ))}
        </ul>
      </Panel>
      {current ? <PageEditor key={current.id} id={current.id} /> : <Panel><p className="text-sm text-mute">Loading…</p></Panel>}
      {creating && <NewPage onClose={() => setCreating(false)} onCreated={(id) => { setCreating(false); setPicked(id); }} />}
    </div>
  );
}

function PageStatus({ p }: { p: Pick<SitePageItem, 'archived' | 'publishedVersion' | 'hasUnpublishedChanges'> }) {
  if (p.archived) return <Badge tone="mute">Archived</Badge>;
  return (
    <>
      {p.publishedVersion > 0 ? <Badge tone="ok">Live · v{p.publishedVersion}</Badge> : <Badge tone="mute">Not published</Badge>}
      {p.hasUnpublishedChanges && p.publishedVersion > 0 && <Badge tone="warn">Draft changes</Badge>}
    </>
  );
}

function NewPage({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const qc = useQueryClient();
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [touched, setTouched] = useState(false);
  const auto = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  const create = useMutation({
    mutationFn: async () => ok(await api.POST('/admin/site/pages', { body: { title: title.trim(), slug: touched ? slug : auto } })),
    onSuccess: (r) => { void qc.invalidateQueries({ queryKey: ['site-pages'] }); onCreated(r.id); },
  });
  return (
    <Modal open onClose={onClose} title="New page" width="max-w-md">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
        <Field label="Title"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="About us" required /></Field>
        <Field label="Address" hint="Lower-case letters, numbers and dashes.">
          <div className="flex items-center gap-1 text-sm"><span className="text-mute">caffido.pk/</span><input className="input" value={touched ? slug : auto} onChange={(e) => { setTouched(true); setSlug(e.target.value.toLowerCase()); }} maxLength={60} required /></div>
        </Field>
        <p className="text-xs text-mute">The page starts as a private draft. Nobody sees it until you publish it.</p>
        <ErrorNote error={create.error} />
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={create.isPending} disabled={!title.trim()}>Create</Button></div>
      </form>
    </Modal>
  );
}

function PageEditor({ id }: { id: string }) {
  const qc = useQueryClient();
  // The form keeps its own copy of the draft. It starts over only after a restore (a new "epoch"), so a publish
  // or a background refetch never throws away what the editor is doing.
  const [epoch, setEpoch] = useState(0);
  const [flash, setFlash] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['site-page', id], queryFn: async () => ok(await api.GET('/admin/site/pages/{id}', { params: { path: { id } } })) });
  if (q.error) return <Panel><ErrorNote error={q.error} /></Panel>;
  if (!q.data) return <Panel><p className="text-sm text-mute">Loading…</p></Panel>;
  const reload = async (resetWith?: string) => {
    await qc.refetchQueries({ queryKey: ['site-page', id] });
    void qc.invalidateQueries({ queryKey: ['site-pages'] });
    if (resetWith) { setFlash(resetWith); setEpoch((e) => e + 1); }
  };
  return <PageForm key={epoch} detail={q.data} initialNote={flash} onReload={reload} />;
}

function PageForm({ detail, initialNote, onReload }: { detail: SitePageDetail; initialNote: string | null; onReload: (resetWith?: string) => Promise<void> }) {
  const qc = useQueryClient();
  const { withReauth } = useSession();
  const [page, setPage] = useState<SitePage>(detail.draft);
  const [revision, setRevision] = useState(detail.draftRevision);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [settings, setSettings] = useState(false);
  const [history, setHistory] = useState(false);
  const [note, setNote] = useState<string | null>(initialNote);
  const [saved, setSaved] = useState(detail.draft);
  const [draftAhead, setDraftAhead] = useState(detail.hasUnpublishedChanges);
  const unsaved = JSON.stringify(page) !== JSON.stringify(saved);
  useUnsavedWarning(unsaved);

  const refresh = () => { void qc.invalidateQueries({ queryKey: ['site-pages'] }); };
  const save = useMutation({
    mutationFn: async () => ok(await api.PUT('/admin/site/pages/{id}/draft', { params: { path: { id: detail.id } }, body: { content: page, baseRevision: revision } })),
    onSuccess: (r) => { setRevision(r.draftRevision); setSaved(page); setDraftAhead(true); setNote('Draft saved.'); refresh(); },
  });
  const ensureSaved = async () => {
    if (unsaved) await save.mutateAsync();
  };
  const publish = useMutation({
    mutationFn: async () => {
      await ensureSaved();
      return withReauth(async () => ok(await api.POST('/admin/site/pages/{id}/publish', { params: { path: { id: detail.id } } })));
    },
    onSuccess: (r) => { setDraftAhead(false); setNote(`Published as version ${r.version}. It's live now.`); void onReload(); },
  });
  const preview = useMutation({
    mutationFn: async () => {
      await ensureSaved();
      return ok(await api.POST('/admin/site/pages/{id}/preview', { params: { path: { id: detail.id } } }));
    },
    onSuccess: (r) => { window.open(r.url, '_blank', 'noopener,noreferrer'); },
  });
  const error = save.error ?? publish.error ?? preview.error;
  const set = (i: number, b: SiteBlock) => { setNote(null); setPage((p) => ({ ...p, blocks: p.blocks.map((x, j) => (j === i ? b : x)) })); };
  const url = detail.slug === 'home' ? '/' : `/${detail.slug}`;
  const live = detail.publishedVersion > 0 && !detail.archived;

  return (
    <div className="space-y-4">
      <section className="card p-5">
        <div className="flex flex-col gap-4">
          <div className="min-w-0">
            <h2 className="serif text-2xl">{page.title}</h2>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-mute">
              <span>caffido.pk{url === '/' ? '' : url}</span>
              <PageStatus p={{ ...detail, hasUnpublishedChanges: draftAhead || unsaved }} />
              <span>Draft saved {when(detail.draftUpdatedAt)}{detail.draftUpdatedBy ? ` by ${detail.draftUpdatedBy}` : ''}</span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button tone="ghost" onClick={() => setSettings(true)}><Settings2 size={15} /> Page settings</Button>
            <Button tone="ghost" onClick={() => setHistory(true)}><History size={15} /> History</Button>
            <Button tone="ghost" busy={preview.isPending} onClick={() => preview.mutate()} disabled={detail.archived}><Eye size={15} /> Preview</Button>
            <Button tone="ghost" busy={save.isPending} disabled={!unsaved || detail.archived} onClick={() => save.mutate()}><Save size={15} /> Save draft</Button>
            <Button busy={publish.isPending} disabled={detail.archived || (!unsaved && !draftAhead)} onClick={() => publish.mutate()}><Send size={15} /> Publish</Button>
          </div>
        </div>
        {detail.archived && <p className="mt-3 rounded-xl bg-line/50 px-4 py-3 text-sm">This page is archived and not on the website. Restore it in Page settings to edit or publish it.</p>}
        {error ? <p role="alert" className="mt-3 rounded-xl bg-bad/10 px-4 py-3 text-sm text-bad">{explain(error, page)}</p> : note && <p className="mt-3 rounded-xl bg-ok/10 px-4 py-3 text-sm text-ok">{note}{live && note.startsWith('Published') && <> <a className="font-semibold underline" href={`${SITE_URL}${url}`} target="_blank" rel="noreferrer">Open page</a></>}</p>}
      </section>

      <section className="space-y-3">
        {page.blocks.map((b, i) => {
          const K = kindOf(b.type);
          const Icon = K.icon;
          const isOpen = open === b.id;
          return (
            <article key={b.id} className={`card overflow-hidden ${b.hidden ? 'opacity-60' : ''}`}>
              <div className="flex items-center gap-3 p-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-warn/15 text-caramel"><Icon size={18} /></span>
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOpen(isOpen ? null : b.id)} aria-expanded={isOpen}>
                  <b className="block text-sm">{i + 1}. {K.label}{b.hidden && <span className="ml-2 text-xs font-normal text-mute">Hidden</span>}</b>
                  <span className="block truncate text-xs text-mute">{summary(b) || K.hint}</span>
                </button>
                <IconBtn label="Move up" disabled={i === 0 || detail.archived} onClick={() => setPage((p) => ({ ...p, blocks: move(p.blocks, i, -1) }))}><ArrowUp size={15} /></IconBtn>
                <IconBtn label="Move down" disabled={i === page.blocks.length - 1 || detail.archived} onClick={() => setPage((p) => ({ ...p, blocks: move(p.blocks, i, 1) }))}><ArrowDown size={15} /></IconBtn>
                <IconBtn label={b.hidden ? 'Show section' : 'Hide section'} disabled={detail.archived} onClick={() => set(i, { ...b, hidden: !b.hidden })}>{b.hidden ? <EyeOff size={15} /> : <Eye size={15} />}</IconBtn>
                <IconBtn label="Delete section" disabled={detail.archived} onClick={() => { if (confirm(`Delete the ${K.label} section?`)) setPage((p) => ({ ...p, blocks: p.blocks.filter((_, j) => j !== i) })); }}><Trash2 size={15} /></IconBtn>
                <Button tone="ghost" className="h-9" onClick={() => setOpen(isOpen ? null : b.id)}>{isOpen ? 'Done' : 'Edit'}</Button>
              </div>
              {isOpen && (
                <fieldset disabled={detail.archived} className="border-t border-line bg-bg/40 p-5">
                  <BlockForm block={b} onChange={(x) => set(i, x)} />
                </fieldset>
              )}
            </article>
          );
        })}
        {page.blocks.length === 0 && <p className="card p-6 text-center text-sm text-mute">This page has no sections yet.</p>}
        {!detail.archived && page.blocks.length < 30 && (
          <button type="button" onClick={() => setAdding(true)} className="flex w-full items-center justify-center gap-2 rounded-[20px] border-2 border-dashed border-line p-5 text-sm font-semibold text-mute hover:border-warn hover:text-ink">
            <Plus size={16} /> Add section
          </button>
        )}
      </section>

      {adding && (
        <Modal open onClose={() => setAdding(false)} title="Add a section" width="max-w-2xl">
          <div className="grid gap-2 sm:grid-cols-2">
            {KINDS.map((k) => (
              <button key={k.type} type="button" onClick={() => { const b = blank(k.type); setPage((p) => ({ ...p, blocks: [...p.blocks, b] })); setOpen(b.id); setAdding(false); }} className="flex gap-3 rounded-[14px] border border-line p-3 text-left hover:border-warn">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-warn/15 text-caramel"><k.icon size={16} /></span>
                <span><b className="block text-sm">{k.label}</b><span className="text-xs text-mute">{k.hint}</span></span>
              </button>
            ))}
          </div>
        </Modal>
      )}
      {settings && <PageSettings detail={detail} page={page} onChange={(p) => setPage(p)} onClose={() => setSettings(false)} onChanged={() => void onReload()} />}
      {history && (
        <HistoryModal
          versions={detail.versions}
          live={detail.publishedVersion}
          onClose={() => setHistory(false)}
          restore={async (version) => ok(await api.POST('/admin/site/pages/{id}/restore', { params: { path: { id: detail.id } }, body: { version } }))}
          onRestored={(v) => { setHistory(false); void onReload(`Version ${v} copied into the draft. Check it, then publish.`); }}
        />
      )}
    </div>
  );
}

function IconBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick} className="grid size-9 shrink-0 place-items-center rounded-full border border-line hover:border-warn disabled:opacity-30">
      {children}
    </button>
  );
}

function PageSettings({ detail, page, onChange, onClose, onChanged }: { detail: SitePageDetail; page: SitePage; onChange: (p: SitePage) => void; onClose: () => void; onChanged: () => void }) {
  const { withReauth } = useSession();
  const [slug, setSlug] = useState(detail.slug);
  const home = detail.slug === 'home';
  const patch = useMutation({
    mutationFn: async (body: { slug?: string; archived?: boolean }) => withReauth(async () => ok(await api.PATCH('/admin/site/pages/{id}', { params: { path: { id: detail.id } }, body }))),
    onSuccess: () => { onChanged(); onClose(); },
  });
  return (
    <Modal open onClose={onClose} title="Page settings">
      <div className="space-y-4">
        <Field label="Title" hint="Shown in the dashboard and as the browser tab title when no search title is set.">
          <input className="input" value={page.title} maxLength={80} onChange={(e) => onChange({ ...page, title: e.target.value })} disabled={detail.archived} />
        </Field>
        <Field label="Search title" hint="What Google shows as the link. Up to 70 characters.">
          <input className="input" value={page.seoTitle} maxLength={70} onChange={(e) => onChange({ ...page, seoTitle: e.target.value })} disabled={detail.archived} />
        </Field>
        <Field label="Search description" hint="One or two sentences under the link on Google. Up to 160 characters.">
          <textarea className="input min-h-20" value={page.seoDescription} maxLength={160} onChange={(e) => onChange({ ...page, seoDescription: e.target.value })} disabled={detail.archived} />
        </Field>
        {!home && (
          <label className="flex items-center gap-3 text-sm">
            <Toggle label="Hide from Google" checked={page.noindex} onChange={(noindex) => onChange({ ...page, noindex })} disabled={detail.archived} />
            Hide from Google <span className="text-xs text-mute">(the page stays live, but is left out of search and the sitemap)</span>
          </label>
        )}
        <p className="text-xs text-mute">Title and search changes are part of the draft: save and publish to make them live.</p>
        {!home && (
          <div className="space-y-3 border-t border-line pt-4">
            <Field label="Address" hint="Changing it breaks links people saved to the old address.">
              <div className="flex items-center gap-2 text-sm"><span className="text-mute">caffido.pk/</span><input className="input" value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} maxLength={60} /><Button tone="ghost" disabled={slug === detail.slug} busy={patch.isPending} onClick={() => patch.mutate({ slug })}>Change</Button></div>
            </Field>
            <div className="flex items-center justify-between gap-3 rounded-xl border border-line p-3 text-sm">
              <span>{detail.archived ? 'Archived pages are off the website. Restore to edit and publish again.' : 'Archive takes the page off the website. Its history is kept.'}</span>
              <Button tone={detail.archived ? 'primary' : 'ghost'} busy={patch.isPending} onClick={() => patch.mutate({ archived: !detail.archived })}>{detail.archived ? 'Restore page' : 'Archive'}</Button>
            </div>
          </div>
        )}
        <ErrorNote error={patch.error} />
        <div className="flex justify-end"><Button onClick={onClose}>Done</Button></div>
      </div>
    </Modal>
  );
}

function HistoryModal({ versions, live, onClose, restore, onRestored }: {
  versions: SitePageDetail['versions'];
  live: number;
  onClose: () => void;
  restore: (version: number) => Promise<unknown>;
  onRestored: (version: number) => void;
}) {
  const r = useMutation({ mutationFn: async (v: number) => { await restore(v); return v; }, onSuccess: onRestored });
  return (
    <Modal open onClose={onClose} title="Published versions">
      <p className="mb-3 text-sm text-mute">Restoring copies a version into the draft. The website doesn't change until you publish.</p>
      <ul className="divide-y divide-line">
        {versions.map((v) => (
          <li key={v.version} className="flex items-center gap-3 py-2.5 text-sm">
            <b className="w-12">v{v.version}</b>
            <span className="flex-1 text-mute">{when(v.publishedAt)}{v.publishedBy ? ` · ${v.publishedBy}` : ''}</span>
            {v.version === live ? <Badge tone="ok">Live</Badge> : <Button tone="ghost" className="h-8" busy={r.isPending && r.variables === v.version} onClick={() => r.mutate(v.version)}>Restore</Button>}
          </li>
        ))}
        {versions.length === 0 && <li className="py-3 text-sm text-mute">Not published yet.</li>}
      </ul>
      <ErrorNote error={r.error} />
    </Modal>
  );
}

// ---------------------------------------------------------------- Section forms

function BlockForm({ block, onChange }: { block: SiteBlock; onChange: (b: SiteBlock) => void }) {
  const up = <K extends keyof typeof block>(k: K, v: (typeof block)[K]) => onChange({ ...block, [k]: v } as SiteBlock);
  return (
    <div className="space-y-4">
      {editorFor(block, onChange)}
      <details className="rounded-xl border border-line p-3 text-sm">
        <summary className="cursor-pointer font-medium">Link to this section</summary>
        <div className="mt-3">
          <Field label="Section id" hint="Optional. With id “menu”, a link to /#menu scrolls here. Lower-case letters, numbers and dashes.">
            <input className="input" value={block.anchor ?? ''} maxLength={40} onChange={(e) => up('anchor', e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') || null)} />
          </Field>
        </div>
      </details>
    </div>
  );
}

function editorFor(b: SiteBlock, onChange: (b: SiteBlock) => void): ReactNode {
  const up = <T extends SiteBlock>(x: T, patch: Partial<T>) => onChange({ ...x, ...patch });
  switch (b.type) {
    case 'hero':
      return (
        <>
          <label className="flex items-center gap-3 text-sm"><Toggle label="Show open/closed" checked={b.showStatus} onChange={(v) => up(b, { showStatus: v })} /> Show “Open now / Closed” above the heading</label>
          <Field label="Heading" hint="Put *stars* around words to show them in italics. Press Enter for a new line.">
            <textarea className="input min-h-20" value={b.heading} maxLength={160} onChange={(e) => up(b, { heading: e.target.value })} />
          </Field>
          <Field label="Text"><textarea className="input min-h-20" value={b.text} maxLength={400} onChange={(e) => up(b, { text: e.target.value })} /></Field>
          <ImageField value={b.image} onChange={(image) => up(b, { image })} emptyLabel="Using the built-in iced caramel photo" />
          <div className="grid gap-4 md:grid-cols-2">
            <ButtonField label="Main button" value={b.primary} onChange={(primary) => up(b, { primary })} />
            <ButtonField label="Second button" value={b.secondary} onChange={(secondary) => up(b, { secondary })} />
          </div>
          <SlidesEditor b={b} onChange={(p) => up(b, p)} />
        </>
      );
    case 'promo':
      return (
        <>
          <Field label="Announcement"><input className="input" value={b.text} maxLength={160} onChange={(e) => up(b, { text: e.target.value })} /></Field>
          <ButtonField label="Button" value={b.button} onChange={(button) => up(b, { button })} />
        </>
      );
    case 'deals':
      return (
        <>
          <Headline b={b} onChange={(p) => up(b, p)} />
          <p className="text-xs text-mute">Shows the deals that are on sale right now. Edit them in Menu → Deals & bundles.</p>
        </>
      );
    case 'menu':
      return (
        <>
          <Field label="Which menu">
            <Select className="input" value={b.brand} onChange={(e) => up(b, { brand: e.target.value as 'caffido' | 'icy-kream' })}>
              <option value="caffido">Caffido</option>
              <option value="icy-kream">Icy-Kream</option>
            </Select>
          </Field>
          <Headline b={b} onChange={(p) => up(b, p)} />
          <Field label="Text"><textarea className="input min-h-16" value={b.text} maxLength={300} onChange={(e) => up(b, { text: e.target.value })} /></Field>
          <ProductPicker label="Favourites tab" max={12} value={b.favourites} onChange={(favourites) => up(b, { favourites })} />
          <p className="-mt-2 text-xs text-mute">Shown first, with a “Hit!” badge. Leave empty to hide the Favourites tab.</p>
          {b.brand === 'caffido' && <label className="flex items-center gap-3 text-sm"><Toggle label="Deals tab" checked={b.showDeals} onChange={(showDeals) => up(b, { showDeals })} /> Show a “Deals” tab with the deals on sale</label>}
          <p className="text-xs text-mute">Items, prices and photos come from Menu, so they're always up to date.</p>
        </>
      );
    case 'featured':
      return (
        <>
          <Headline b={b} onChange={(p) => up(b, p)} />
          <Field label="Text"><textarea className="input min-h-16" value={b.text} maxLength={300} onChange={(e) => up(b, { text: e.target.value })} /></Field>
          <ProductPicker value={b.productIds} onChange={(productIds) => up(b, { productIds })} />
        </>
      );
    case 'imageText':
      return (
        <>
          <Headline b={b} onChange={(p) => up(b, p)} required />
          <Field label="Text"><textarea className="input min-h-28" value={b.text} maxLength={1500} onChange={(e) => up(b, { text: e.target.value })} /></Field>
          <ImageField value={b.image} onChange={(image) => up(b, { image })} />
          <Field label="Photo side">
            <Select className="input" value={b.imageSide} onChange={(e) => up(b, { imageSide: e.target.value as 'left' | 'right' })}><option value="right">Right</option><option value="left">Left</option></Select>
          </Field>
          <ButtonField label="Button" value={b.button} onChange={(button) => up(b, { button })} />
        </>
      );
    case 'gallery':
      return (
        <>
          <Headline b={b} onChange={(p) => up(b, p)} />
          <GalleryField value={b.images} onChange={(images) => up(b, { images })} />
        </>
      );
    case 'visit':
      return (
        <>
          <Field label="Small heading"><input className="input" value={b.kicker} maxLength={40} onChange={(e) => up(b, { kicker: e.target.value })} /></Field>
          <Field label="Heading" hint="Leave empty to show the branch name."><input className="input" value={b.heading} maxLength={80} onChange={(e) => up(b, { heading: e.target.value })} /></Field>
          <p className="text-xs text-mute">Address, hours and ordering times come from Branches.</p>
        </>
      );
    case 'faq':
      return (
        <>
          <Headline b={b} onChange={(p) => up(b, p)} />
          <ListEditor
            items={b.items}
            max={30}
            addLabel="Add question"
            make={() => ({ question: '', answer: '' })}
            onChange={(items) => up(b, { items })}
            render={(it, set) => (
              <>
                <input className="input" placeholder="Question" value={it.question} maxLength={200} onChange={(e) => set({ ...it, question: e.target.value })} aria-label="Question" />
                <textarea className="input mt-2 min-h-16" placeholder="Answer" value={it.answer} maxLength={1500} onChange={(e) => set({ ...it, answer: e.target.value })} aria-label="Answer" />
              </>
            )}
          />
        </>
      );
    case 'cta':
      return (
        <>
          <Field label="Heading"><input className="input" value={b.heading} maxLength={100} onChange={(e) => up(b, { heading: e.target.value })} /></Field>
          <Field label="Text"><textarea className="input min-h-16" value={b.text} maxLength={300} onChange={(e) => up(b, { text: e.target.value })} /></Field>
          <ButtonField label="Button" value={b.button} required onChange={(button) => button && up(b, { button })} />
        </>
      );
    case 'rewards':
      return (
        <>
          <Field label="Small heading"><input className="input" value={b.kicker} maxLength={40} onChange={(e) => up(b, { kicker: e.target.value })} /></Field>
          <Field label="Heading" hint="Press Enter for a second line."><textarea className="input min-h-16" value={b.heading} maxLength={100} onChange={(e) => up(b, { heading: e.target.value })} /></Field>
          <Field label="Text" hint="Wrap words in **double stars** for bold."><textarea className="input min-h-20" value={b.text} maxLength={400} onChange={(e) => up(b, { text: e.target.value })} /></Field>
          <fieldset className="space-y-3 rounded-xl border border-line p-3">
            <legend className="px-1 text-sm font-medium">Card</legend>
            <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
              <Field label="Big text"><input className="input" value={b.cardHeading} maxLength={30} onChange={(e) => up(b, { cardHeading: e.target.value })} /></Field>
              <Field label="Under it"><input className="input" value={b.cardText} maxLength={80} onChange={(e) => up(b, { cardText: e.target.value })} /></Field>
            </div>
            <ButtonField label="Button" value={b.button} onChange={(button) => up(b, { button })} />
            <Field label="Small print"><input className="input" value={b.cardNote} maxLength={160} onChange={(e) => up(b, { cardNote: e.target.value })} /></Field>
          </fieldset>
          <div>
            <p className="mb-2 text-sm font-medium">Perks <span className="text-xs font-normal text-mute">(up to 4; the last one is dark, with a “Get the app” link)</span></p>
            <ListEditor
              items={b.perks}
              max={4}
              addLabel="Add perk"
              make={() => ({ icon: '', title: '', text: '' })}
              onChange={(perks) => up(b, { perks })}
              render={(it, set) => (
                <div className="grid gap-2 sm:grid-cols-[64px_1fr_2fr]">
                  <input className="input text-center" placeholder="☕" value={it.icon} maxLength={16} onChange={(e) => set({ ...it, icon: e.target.value })} aria-label="Emoji" />
                  <input className="input" placeholder="Title" value={it.title} maxLength={40} onChange={(e) => set({ ...it, title: e.target.value })} aria-label="Perk title" />
                  <input className="input" placeholder="One line" value={it.text} maxLength={160} onChange={(e) => set({ ...it, text: e.target.value })} aria-label="Perk text" />
                </div>
              )}
            />
          </div>
        </>
      );
    case 'app':
      return (
        <>
          <Headline b={b} onChange={(p) => up(b, p)} required />
          <Field label="Text"><textarea className="input min-h-16" value={b.text} maxLength={400} onChange={(e) => up(b, { text: e.target.value })} /></Field>
          <p className="text-xs text-mute">Store links and the QR code come from Website → Header & footer → App links.</p>
        </>
      );
    case 'story':
      return (
        <>
          <Field label="Small heading"><input className="input" value={b.kicker} maxLength={40} onChange={(e) => up(b, { kicker: e.target.value })} /></Field>
          <Field label="Heading"><input className="input" value={b.heading} maxLength={140} onChange={(e) => up(b, { heading: e.target.value })} /></Field>
          <Field label="Text"><textarea className="input min-h-28" value={b.text} maxLength={1500} onChange={(e) => up(b, { text: e.target.value })} /></Field>
        </>
      );
    case 'text':
      return (
        <>
          <Field label="Heading"><input className="input" value={b.heading} maxLength={100} onChange={(e) => up(b, { heading: e.target.value })} /></Field>
          <Field label="Text" hint="Start a line with “## ” for a heading or “- ” for a bullet point. Leave a blank line between paragraphs.">
            <textarea className="input min-h-56 font-mono text-[13px]" value={b.body} maxLength={20000} onChange={(e) => up(b, { body: e.target.value })} />
          </Field>
        </>
      );
  }
}

type Hero = Extract<SiteBlock, { type: 'hero' }>;
type Slide = NonNullable<Hero['slides']>[number];
const newSlide = (): Slide => ({ label: 'New slide', heading: 'A new\nfavourite', text: '', productId: null, image: null, button: null });

/** The slides that follow the main message: own slides, or popular items picked from the menu automatically. */
function SlidesEditor({ b, onChange }: { b: Hero; onChange: (p: Partial<Hero>) => void }) {
  const slides = b.slides ?? [];
  return (
    <section className="rounded-[14px] border border-line p-4">
      <h4 className="font-semibold">Slider</h4>
      <p className="mb-3 mt-1 text-xs text-mute">The message above is the first slide. Slides below follow it and change every few seconds.</p>
      {slides.length === 0 && (
        <label className="mb-3 flex items-center gap-3 text-sm"><Toggle label="Popular items as slides" checked={b.autoSlides ?? true} onChange={(v) => onChange({ autoSlides: v })} /> Show popular items from the menu automatically</label>
      )}
      <ListEditor<Slide>
        items={slides}
        max={8}
        addLabel={slides.length ? 'Add slide' : 'Add my own slides'}
        make={newSlide}
        onChange={(next) => onChange({ slides: next })}
        render={(s, set) => (
          <div className="space-y-3">
            <ProductPicker label="Menu item" max={1} value={s.productId ? [s.productId] : []} onChange={(v) => set({ ...s, productId: v[0] ?? null })} />
            <div className="grid gap-3 sm:grid-cols-[1fr_1.5fr]">
              <Field label="Button name" hint="On the slider, e.g. Iced coffee"><input className="input" value={s.label} maxLength={24} onChange={(e) => set({ ...s, label: e.target.value })} /></Field>
              <Field label="Heading" hint="Two short lines look best."><textarea className="input min-h-16" value={s.heading} maxLength={80} onChange={(e) => set({ ...s, heading: e.target.value })} /></Field>
            </div>
            <Field label="Text"><textarea className="input min-h-16" value={s.text ?? ''} maxLength={240} onChange={(e) => set({ ...s, text: e.target.value })} /></Field>
            <ImageField value={s.image ?? null} onChange={(image) => set({ ...s, image })} emptyLabel={s.productId ? 'Using the item’s photo' : 'Add a photo'} />
            {!s.productId && <ButtonField label="Button" value={s.button ?? null} onChange={(button) => set({ ...s, button })} />}
          </div>
        )}
      />
    </section>
  );
}

function Headline<T extends { kicker: string; heading: string }>({ b, onChange, required }: { b: T; onChange: (p: Partial<T>) => void; required?: boolean }) {
  return (
    <div className="grid gap-4 md:grid-cols-[1fr_2fr]">
      <Field label="Small heading" hint="Optional, shown above."><input className="input" value={b.kicker} maxLength={40} onChange={(e) => onChange({ kicker: e.target.value } as Partial<T>)} /></Field>
      <Field label={required ? 'Heading' : 'Heading (optional)'}><input className="input" value={b.heading} maxLength={100} onChange={(e) => onChange({ heading: e.target.value } as Partial<T>)} /></Field>
    </div>
  );
}

/** A button or link: label and where it goes. */
function ButtonField({ label, value, onChange, required }: { label: string; value: SiteLink | null; onChange: (v: SiteLink | null) => void; required?: boolean }) {
  return (
    <fieldset className="rounded-xl border border-line p-3">
      <legend className="flex items-center gap-3 px-1 text-sm font-medium">
        {label}
        {!required && <Toggle label={`${label} on`} checked={value !== null} onChange={(on) => onChange(on ? { label: 'Order now', href: '/#menu' } : null)} />}
      </legend>
      {value && (
        <div className="grid gap-2">
          <input className="input" placeholder="Label" value={value.label} maxLength={40} onChange={(e) => onChange({ ...value, label: e.target.value })} aria-label={`${label} label`} />
          <LinkInput value={value.href} onChange={(href) => onChange({ ...value, href })} label={`${label} link`} />
        </div>
      )}
    </fieldset>
  );
}

const LINK_HELP = 'A page like /about, a section like /#menu, https://…, tel:+92… or mailto:…';
function LinkInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return <input className="input" placeholder="/#menu" title={LINK_HELP} value={value} maxLength={300} onChange={(e) => onChange(e.target.value.trim())} aria-label={label} />;
}

const MAX_PHOTO = 5 * 1024 * 1024;
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const checkFile = (f: File) => (!PHOTO_TYPES.includes(f.type) ? 'Use a JPEG, PNG or WebP photo.' : f.size > MAX_PHOTO ? 'That photo is over 5 MB.' : null);

function ImageField({ value, onChange, emptyLabel = 'No photo' }: { value: string | null; onChange: (v: string | null) => void; emptyLabel?: string }) {
  const [error, setError] = useState<string | null>(null);
  const up = useMutation({ mutationFn: uploadSiteImage, onSuccess: (r) => { setError(null); onChange(r.image); }, onError: (e) => setError(e.message) });
  const src = mediaUrl(value);
  return (
    <div>
      <label className="flex cursor-pointer items-center gap-4 rounded-[14px] border border-dashed border-line p-3 hover:border-warn">
        {src ? <img src={src} alt="" className="size-16 rounded-lg object-cover" /> : <span className="grid size-16 place-items-center rounded-lg bg-line/50 text-mute"><ImageIcon size={20} /></span>}
        <span className="flex-1 text-sm">
          <b className="flex items-center gap-2"><ImagePlus size={15} /> {up.isPending ? 'Uploading…' : src ? 'Replace photo' : 'Upload photo'}</b>
          <span className="text-xs text-mute">{src ? 'JPEG, PNG or WebP, up to 5 MB.' : emptyLabel}</span>
        </span>
        <input type="file" accept={PHOTO_TYPES.join(',')} className="sr-only" disabled={up.isPending} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; const bad = checkFile(f); if (bad) setError(bad); else up.mutate(f); }} />
      </label>
      {src && <button type="button" className="mt-1.5 text-xs font-semibold text-bad hover:underline" onClick={() => onChange(null)}>Remove photo</button>}
      {error && <p role="alert" className="mt-1.5 text-xs text-bad">{error}</p>}
    </div>
  );
}

function GalleryField({ value, onChange }: { value: { image: string; alt: string }[]; onChange: (v: { image: string; alt: string }[]) => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const add = async (files: FileList | null) => {
    if (!files) return;
    setBusy(true);
    setError(null);
    const next = [...value];
    try {
      for (const f of Array.from(files).slice(0, 12 - value.length)) {
        const bad = checkFile(f);
        if (bad) { setError(`${f.name}: ${bad}`); continue; }
        const r = await uploadSiteImage(f);
        next.push({ image: r.image, alt: '' });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Upload failed.');
    } finally {
      onChange(next);
      setBusy(false);
    }
  };
  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {value.map((g, i) => (
          <div key={g.image + i} className="rounded-xl border border-line p-2">
            <img src={mediaUrl(g.image) ?? ''} alt="" className="aspect-[4/3] w-full rounded-lg object-cover" />
            <input className="input mt-2 h-9" placeholder="Describe the photo (for screen readers)" value={g.alt} maxLength={120} onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, alt: e.target.value } : x)))} aria-label={`Photo ${i + 1} description`} />
            <div className="mt-2 flex justify-end gap-1.5">
              <IconBtn label="Move left" disabled={i === 0} onClick={() => onChange(move(value, i, -1))}><ArrowUp size={14} className="-rotate-90" /></IconBtn>
              <IconBtn label="Move right" disabled={i === value.length - 1} onClick={() => onChange(move(value, i, 1))}><ArrowDown size={14} className="-rotate-90" /></IconBtn>
              <IconBtn label="Remove photo" onClick={() => onChange(value.filter((_, j) => j !== i))}><Trash2 size={14} /></IconBtn>
            </div>
          </div>
        ))}
        {value.length < 12 && (
          <label className="grid min-h-40 cursor-pointer place-items-center rounded-xl border-2 border-dashed border-line text-sm font-semibold text-mute hover:border-warn">
            <span className="flex items-center gap-2"><ImagePlus size={16} /> {busy ? 'Uploading…' : 'Add photos'}</span>
            <input type="file" multiple accept={PHOTO_TYPES.join(',')} className="sr-only" disabled={busy} onChange={(e) => { void add(e.target.files); e.target.value = ''; }} />
          </label>
        )}
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-bad">{error}</p>}
    </div>
  );
}

function ProductPicker({ value, onChange, label = 'Items', max = 8 }: { value: string[]; onChange: (v: string[]) => void; label?: string; max?: number }) {
  const { branchId } = useSession();
  const [q, setQ] = useState('');
  const menu = useQuery({ queryKey: ['admin-menu', branchId], queryFn: async () => ok(await api.GET('/admin/menu', { params: { query: { branchId } } })) });
  const products = useMemo(() => menu.data?.products ?? [], [menu.data]);
  const name = (id: string) => products.find((p) => p.id === id)?.name ?? 'Removed item';
  const found = useMemo(() => (q.trim() ? products.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()) && !value.includes(p.id)).slice(0, 8) : []), [q, products, value]);
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{label} ({value.length}/{max})</legend>
      <ul className="space-y-1.5">
        {value.map((id, i) => (
          <li key={id} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-sm">
            <span className="flex-1 truncate">{name(id)}</span>
            <IconBtn label="Move up" disabled={i === 0} onClick={() => onChange(move(value, i, -1))}><ArrowUp size={14} /></IconBtn>
            <IconBtn label="Move down" disabled={i === value.length - 1} onClick={() => onChange(move(value, i, 1))}><ArrowDown size={14} /></IconBtn>
            <IconBtn label="Remove" onClick={() => onChange(value.filter((x) => x !== id))}><Trash2 size={14} /></IconBtn>
          </li>
        ))}
      </ul>
      {value.length < max && (
        <div className="relative mt-2">
          <input className="input" placeholder="Search the menu to add an item…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search items" />
          {found.length > 0 && (
            <ul className="absolute inset-x-0 top-full z-10 mt-1 max-h-64 overflow-auto rounded-xl border border-line bg-panel shadow-soft">
              {found.map((p) => (
                <li key={p.id}><button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-line/40" onClick={() => { onChange([...value, p.id]); setQ(''); }}>{p.name}</button></li>
              ))}
            </ul>
          )}
        </div>
      )}
    </fieldset>
  );
}

function ListEditor<T>({ items, onChange, make, render, max, addLabel }: { items: T[]; onChange: (v: T[]) => void; make: () => T; render: (it: T, set: (v: T) => void) => ReactNode; max: number; addLabel: string }) {
  return (
    <div className="space-y-2">
      {items.map((it, i) => (
        <div key={i} className="flex gap-2 rounded-xl border border-line p-3">
          <span className="w-6 pt-2 text-xs font-bold text-mute">{i + 1}</span>
          <div className="min-w-0 flex-1">{render(it, (v) => onChange(items.map((x, j) => (j === i ? v : x))))}</div>
          <div className="flex flex-col gap-1.5">
            <IconBtn label="Move up" disabled={i === 0} onClick={() => onChange(move(items, i, -1))}><ArrowUp size={14} /></IconBtn>
            <IconBtn label="Move down" disabled={i === items.length - 1} onClick={() => onChange(move(items, i, 1))}><ArrowDown size={14} /></IconBtn>
            <IconBtn label="Remove" onClick={() => onChange(items.filter((_, j) => j !== i))}><Trash2 size={14} /></IconBtn>
          </div>
        </div>
      ))}
      {items.length < max && <Button tone="quiet" className="h-9" onClick={() => onChange([...items, make()])}><Plus size={14} /> {addLabel}</Button>}
    </div>
  );
}

// ---------------------------------------------------------------- Header & footer

function NavigationEditor() {
  const qc = useQueryClient();
  const [epoch, setEpoch] = useState(0);
  const [flash, setFlash] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['site-nav'], queryFn: async () => ok(await api.GET('/admin/site/navigation')) });
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data) return <p className="text-sm text-mute">Loading…</p>;
  const reload = async (resetWith?: string) => {
    await qc.refetchQueries({ queryKey: ['site-nav'] });
    if (resetWith) { setFlash(resetWith); setEpoch((e) => e + 1); }
  };
  return <NavForm key={epoch} detail={q.data} initialNote={flash} onReload={reload} />;
}

function NavForm({ detail, initialNote, onReload }: { detail: SiteNavDetail; initialNote: string | null; onReload: (resetWith?: string) => Promise<void> }) {
  const { withReauth } = useSession();
  const [nav, setNav] = useState<SiteNav>(detail.draft);
  const [saved, setSaved] = useState<SiteNav>(detail.draft);
  const [revision, setRevision] = useState(detail.draftRevision);
  const [note, setNote] = useState<string | null>(initialNote);
  const [history, setHistory] = useState(false);
  const [draftAhead, setDraftAhead] = useState(detail.hasUnpublishedChanges);
  const unsaved = JSON.stringify(nav) !== JSON.stringify(saved);
  useUnsavedWarning(unsaved);
  const save = useMutation({
    mutationFn: async () => ok(await api.PUT('/admin/site/navigation/draft', { body: { content: nav, baseRevision: revision } })),
    onSuccess: (r) => { setRevision(r.draftRevision); setSaved(nav); setDraftAhead(true); setNote('Draft saved.'); },
  });
  const ensureSaved = async () => { if (unsaved) await save.mutateAsync(); };
  const publish = useMutation({
    mutationFn: async () => { await ensureSaved(); return withReauth(async () => ok(await api.POST('/admin/site/navigation/publish'))); },
    onSuccess: (r) => { setDraftAhead(false); setNote(`Published as version ${r.version}. It's live now.`); void onReload(); },
  });
  const preview = useMutation({
    mutationFn: async () => { await ensureSaved(); return ok(await api.POST('/admin/site/navigation/preview')); },
    onSuccess: (r) => { window.open(r.url, '_blank', 'noopener,noreferrer'); },
  });
  const error = save.error ?? publish.error ?? preview.error;
  const foot = nav.footer;
  const setFoot = (p: Partial<SiteNav['footer']>) => { setNote(null); setNav((n) => ({ ...n, footer: { ...n.footer, ...p } })); };
  const linkRow = (it: SiteLink, set: (v: SiteLink) => void) => (
    <div className="grid gap-2 sm:grid-cols-[1fr_1.4fr]">
      <input className="input" placeholder="Label" value={it.label} maxLength={40} onChange={(e) => set({ ...it, label: e.target.value })} aria-label="Link label" />
      <LinkInput value={it.href} onChange={(href) => set({ ...it, href })} label="Link address" />
    </div>
  );

  return (
    <div className="space-y-4">
      <section className="card flex flex-wrap items-center gap-3 p-5">
        <div className="min-w-0 flex-1">
          <h2 className="serif text-2xl">Header & footer</h2>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-mute">
            <PageStatus p={{ archived: false, publishedVersion: detail.publishedVersion, hasUnpublishedChanges: draftAhead || unsaved }} />
            <span>Shown on every page of caffido.pk.</span>
          </p>
        </div>
        <Button tone="ghost" onClick={() => setHistory(true)}><History size={15} /> History</Button>
        <Button tone="ghost" busy={preview.isPending} onClick={() => preview.mutate()}><Eye size={15} /> Preview</Button>
        <Button tone="ghost" busy={save.isPending} disabled={!unsaved} onClick={() => save.mutate()}><Save size={15} /> Save draft</Button>
        <Button busy={publish.isPending} disabled={!unsaved && !draftAhead} onClick={() => publish.mutate()}><Send size={15} /> Publish</Button>
        {error ? <p role="alert" className="w-full rounded-xl bg-bad/10 px-4 py-3 text-sm text-bad">{explain(error)}</p> : note && <p className="w-full rounded-xl bg-ok/10 px-4 py-3 text-sm text-ok">{note}</p>}
      </section>
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Header links" right={<span className="text-xs text-mute">Up to 8</span>}>
          <ListEditor items={nav.header} max={8} addLabel="Add link" make={() => ({ label: '', href: '/' })} onChange={(header) => { setNote(null); setNav((n) => ({ ...n, header })); }} render={linkRow} />
          <p className="mt-3 text-xs text-mute"><ListChecks size={12} className="mr-1 inline" />{LINK_HELP}.</p>
        </Panel>
        <Panel title="Footer">
          <div className="space-y-4">
            <Field label="Tagline"><input className="input" value={foot.tagline} maxLength={200} onChange={(e) => setFoot({ tagline: e.target.value })} /></Field>
            <Field label="Small print"><input className="input" value={foot.note} maxLength={300} onChange={(e) => setFoot({ note: e.target.value })} /></Field>
            <div className="grid gap-3 sm:grid-cols-3">
              {(['instagram', 'facebook', 'tiktok'] as const).map((k) => (
                <Field key={k} label={k === 'tiktok' ? 'TikTok' : k[0]!.toUpperCase() + k.slice(1)}>
                  <input className="input" placeholder="https://…" value={foot.socials[k] ?? ''} maxLength={200} onChange={(e) => setFoot({ socials: { ...foot.socials, [k]: e.target.value.trim() || null } })} />
                </Field>
              ))}
            </div>
          </div>
        </Panel>
      </div>
      <Panel title="Business details" right={<span className="text-xs text-mute">Shown to Google, in the footer and in llms.txt</span>}>
        <BusinessForm value={nav.business} onChange={(business) => { setNote(null); setNav((n) => ({ ...n, business })); }} />
      </Panel>
      <Panel title="App links" right={<span className="text-xs text-mute">Used by the footer and the “Get the app” section</span>}>
        <div className="grid gap-3 sm:grid-cols-3">
          {([['appStore', 'App Store link'], ['googlePlay', 'Google Play link'], ['qr', 'QR code opens']] as const).map(([k, label]) => (
            <Field key={k} label={label}>
              <input className="input" placeholder="https://…" value={nav.apps[k] ?? ''} maxLength={200} onChange={(e) => { setNote(null); const v = e.target.value.trim() || null; setNav((n) => ({ ...n, apps: { ...n.apps, [k]: v } })); }} />
            </Field>
          ))}
        </div>
        <p className="mt-3 text-xs text-mute">Leave a store empty and its badge shows “Coming soon”. Leave the QR link empty to hide the QR code.</p>
      </Panel>
      <Panel title="Footer link columns" right={<span className="text-xs text-mute">Up to 4 columns</span>}>
        <div className="grid gap-4 lg:grid-cols-2">
          {foot.columns.map((col, i) => (
            <div key={i} className="rounded-[14px] border border-line p-4">
              <div className="mb-3 flex gap-2">
                <input className="input" placeholder="Column heading" value={col.heading} maxLength={40} onChange={(e) => setFoot({ columns: foot.columns.map((c, j) => (j === i ? { ...c, heading: e.target.value } : c)) })} aria-label="Column heading" />
                <IconBtn label="Remove column" onClick={() => setFoot({ columns: foot.columns.filter((_, j) => j !== i) })}><Trash2 size={14} /></IconBtn>
              </div>
              <ListEditor items={col.links} max={8} addLabel="Add link" make={() => ({ label: '', href: '/' })} onChange={(links) => setFoot({ columns: foot.columns.map((c, j) => (j === i ? { ...c, links } : c)) })} render={linkRow} />
            </div>
          ))}
          {foot.columns.length < 4 && (
            <button type="button" onClick={() => setFoot({ columns: [...foot.columns, { heading: '', links: [{ label: '', href: '/' }] }] })} className="grid min-h-32 place-items-center rounded-[14px] border-2 border-dashed border-line text-sm font-semibold text-mute hover:border-warn hover:text-ink">
              <span className="flex items-center gap-2"><Plus size={15} /> Add column</span>
            </button>
          )}
        </div>
      </Panel>
      {history && (
        <HistoryModal
          versions={detail.versions}
          live={detail.publishedVersion}
          onClose={() => setHistory(false)}
          restore={async (version) => ok(await api.POST('/admin/site/navigation/restore', { body: { version } }))}
          onRestored={(v) => { setHistory(false); void onReload(`Version ${v} copied into the draft. Check it, then publish.`); }}
        />
      )}
    </div>
  );
}

type Business = SiteNav['business'];
/** The café's public facts for local search. Fill in only what is true; empty fields are left out everywhere. */
function BusinessForm({ value: b, onChange }: { value: Business; onChange: (b: Business) => void }) {
  const set = <K extends keyof Business>(k: K, v: Business[K]) => onChange({ ...b, [k]: v });
  const num = (v: string) => (v.trim() === '' || Number.isNaN(Number(v)) ? null : Number(v));
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Business name"><input className="input" value={b.name} maxLength={60} onChange={(e) => set('name', e.target.value)} /></Field>
        <Field label="Phone" hint="As customers should dial it, e.g. +92 300 1234567"><input className="input" inputMode="tel" value={b.phone} maxLength={20} onChange={(e) => set('phone', e.target.value)} /></Field>
      </div>
      <Field label="Short description" hint="One or two sentences about the café, for Google and AI assistants. Up to 300 characters.">
        <textarea className="input min-h-16" value={b.description} maxLength={300} onChange={(e) => set('description', e.target.value)} />
      </Field>
      <Field label="Street address" hint="Shop number, building and street, e.g. Shop 4, Block 13, Main University Road">
        <input className="input" value={b.streetAddress} maxLength={160} onChange={(e) => set('streetAddress', e.target.value)} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="Area"><input className="input" placeholder="Gulistan-e-Jauhar" value={b.area} maxLength={60} onChange={(e) => set('area', e.target.value)} /></Field>
        <Field label="City"><input className="input" value={b.city} maxLength={60} onChange={(e) => set('city', e.target.value)} /></Field>
        <Field label="Province"><input className="input" value={b.region} maxLength={60} onChange={(e) => set('region', e.target.value)} /></Field>
        <Field label="Postal code"><input className="input" inputMode="numeric" value={b.postalCode} maxLength={10} onChange={(e) => set('postalCode', e.target.value.replace(/[^0-9]/g, ''))} /></Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Latitude" hint="From Google Maps: right-click the café, click the numbers"><input className="input" inputMode="decimal" placeholder="24.9…" defaultValue={b.latitude ?? ''} onBlur={(e) => set('latitude', num(e.target.value))} /></Field>
        <Field label="Longitude"><input className="input" inputMode="decimal" placeholder="67.1…" defaultValue={b.longitude ?? ''} onBlur={(e) => set('longitude', num(e.target.value))} /></Field>
        <Field label="Price range"><input className="input" value={b.priceRange} maxLength={30} onChange={(e) => set('priceRange', e.target.value)} /></Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Google Maps link" hint="Share → Copy link on your Google Maps listing"><input className="input" placeholder="https://maps.app.goo.gl/…" value={b.mapsUrl ?? ''} maxLength={200} onChange={(e) => set('mapsUrl', e.target.value.trim() || null)} /></Field>
        <Field label="Email (optional)"><input className="input" type="email" value={b.email} maxLength={120} onChange={(e) => set('email', e.target.value.trim())} /></Field>
      </div>
    </div>
  );
}
