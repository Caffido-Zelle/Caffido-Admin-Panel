import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Mail, Phone, Send, StickyNote } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, Empty, ErrorNote, PageHead, Seg } from '@/components/ui';
import { api, ok } from '@/lib/api';
import { ago, when } from '@/lib/format';

type Status = 'unanswered' | 'closed';
const TOPIC: Record<string, string> = { order: 'An order', delivery: 'Delivery', payment: 'Payment', feedback: 'Feedback', app: 'The app', catering: 'Catering & events', other: 'Something else' };
const TONE = { new: 'warn', open: 'acc', closed: 'mute' } as const;
const LABEL = { new: 'New', open: 'Open', closed: 'Closed' } as const;

/** Messages sent from the website's Support page. Reply by email from here, or leave a note for the team. */
export function SupportPage() {
  const [status, setStatus] = useState<Status>('unanswered');
  const [picked, setPicked] = useState<string | null>(null);
  const q = useInfiniteQuery({
    queryKey: ['support', status],
    refetchInterval: 60_000,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => ok(await api.GET('/support/messages', { params: { query: { status, ...(pageParam ? { before: pageParam } : {}) } } })),
    getNextPageParam: (last) => last.nextBefore ?? undefined,
  });
  const list = q.data?.pages.flatMap((p) => p.messages) ?? [];
  const counts = q.data?.pages[0]?.counts;
  return (
    <>
      <PageHead title="Support" sub="Messages from the website’s Support page">
        <Seg options={[{ value: 'unanswered', label: `To answer${counts ? ` (${counts.new + counts.open})` : ''}` }, { value: 'closed', label: 'Closed' }] as const} value={status} onChange={(s) => { setStatus(s); setPicked(null); }} />
      </PageHead>
      <ErrorNote error={q.error} />
      {q.data && list.length === 0 && <Empty>{status === 'closed' ? 'Closed messages are kept here.' : 'No messages waiting. New ones from the website appear here.'}</Empty>}
      {list.length > 0 && (
        <div className="grid items-start gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
          <ul className={`card max-h-[calc(100dvh-190px)] divide-y divide-line overflow-y-auto ${picked ? 'max-lg:hidden' : ''}`}>
            {list.map((m) => (
              <li key={m.id}>
                <button type="button" onClick={() => setPicked(m.id)} aria-pressed={picked === m.id} className={`block w-full px-5 py-4 text-left transition ${picked === m.id ? 'bg-sunk' : 'hover:bg-sunk/60'}`}>
                  <span className="flex items-center justify-between gap-2"><b className="truncate text-sm">{m.name}</b><span className="shrink-0 text-xs text-mute">{ago(m.createdAt)}</span></span>
                  <span className="mt-1 line-clamp-2 block text-sm text-mute">{m.preview}</span>
                  <span className="mt-2 flex items-center gap-2 text-xs text-mute"><Badge tone={TONE[m.status]}>{LABEL[m.status]}</Badge>{TOPIC[m.topic]}</span>
                </button>
              </li>
            ))}
            {q.hasNextPage && <li className="p-3 text-center"><Button tone="quiet" busy={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>Show older</Button></li>}
          </ul>
          {picked ? <Message key={picked} id={picked} onBack={() => setPicked(null)} /> : <div className="max-lg:hidden"><Empty>Pick a message to read it.</Empty></div>}
        </div>
      )}
    </>
  );
}

function Message({ id, onBack }: { id: string; onBack: () => void }) {
  const qc = useQueryClient();
  const [kind, setKind] = useState<'reply' | 'note'>('reply');
  const [body, setBody] = useState('');
  const q = useQuery({ queryKey: ['support-message', id], queryFn: async () => ok(await api.GET('/support/messages/{id}', { params: { path: { id } } })) });
  const done = (r: NonNullable<typeof q.data>) => { qc.setQueryData(['support-message', id], r); void qc.invalidateQueries({ queryKey: ['support'] }); };
  const send = useMutation({ mutationFn: async () => ok(await api.POST('/support/messages/{id}/replies', { params: { path: { id } }, body: { kind, body: body.trim() } })), onSuccess: (r) => { setBody(''); done(r); } });
  const mark = useMutation({ mutationFn: async (status: 'open' | 'closed') => ok(await api.PATCH('/support/messages/{id}', { params: { path: { id } }, body: { status } })), onSuccess: done });
  const m = q.data;
  if (!m) return <div className="card p-6"><ErrorNote error={q.error} />{q.isPending && <p className="text-sm text-mute">Loading…</p>}</div>;
  const as = kind === 'reply' && !m.canEmail ? 'note' : kind;
  return (
    <article className="card p-6">
      <button type="button" onClick={onBack} className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-acc lg:hidden"><ArrowLeft size={15} /> All messages</button>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="serif text-2xl">{m.name}</h2>
          <p className="mt-1 text-sm text-mute">{m.number} · {TOPIC[m.topic]}{m.orderNumber ? ` · Order ${m.orderNumber}` : ''} · {when(m.createdAt)}</p>
          <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <a className="inline-flex items-center gap-1.5 font-medium text-acc hover:underline" href={`mailto:${m.email}`}><Mail size={14} />{m.email}</a>
            {m.phone && <a className="inline-flex items-center gap-1.5 font-medium text-acc hover:underline" href={`tel:${m.phone}`}><Phone size={14} />{m.phone}</a>}
          </p>
        </div>
        <Button tone="ghost" className="!h-9" busy={mark.isPending} onClick={() => mark.mutate(m.status === 'closed' ? 'open' : 'closed')}>{m.status === 'closed' ? 'Reopen' : 'Mark as closed'}</Button>
      </header>
      <p className="mt-5 whitespace-pre-wrap break-words rounded-2xl rounded-tl-md bg-sunk p-4 text-[15px] leading-relaxed">{m.message}</p>
      <ul className="mt-3 space-y-3">
        {m.replies.map((r) => (
          <li key={r.id} className={`ml-auto max-w-[88%] rounded-2xl rounded-tr-md p-4 text-sm ${r.kind === 'reply' ? 'bg-acc/12' : 'border border-dashed border-warn bg-warn/10'}`}>
            <p className="mb-1 text-xs font-semibold text-mute">{r.kind === 'reply' ? 'Emailed by' : 'Note by'} {r.by ?? 'the team'} · {when(r.at)}</p>
            <p className="whitespace-pre-wrap break-words leading-relaxed">{r.body}</p>
          </li>
        ))}
      </ul>
      <form className="mt-5 border-t border-line pt-5" onSubmit={(e) => { e.preventDefault(); if (kind !== as) setKind(as); send.mutate(); }}>
        <Seg options={[...(m.canEmail ? [{ value: 'reply' as const, label: 'Reply by email' }] : []), { value: 'note' as const, label: 'Team note' }]} value={as} onChange={setKind} />
        {!m.canEmail && <p className="mt-2 text-xs text-mute">Email isn’t set up on the server yet, so replies can’t be sent from here. Write to {m.email} from your own mailbox and keep a note here.</p>}
        <textarea className="input mt-3 min-h-28" value={body} maxLength={4000} onChange={(e) => setBody(e.target.value)} placeholder={as === 'reply' ? `Write to ${m.name}…` : 'Only your team sees notes.'} aria-label={as === 'reply' ? 'Reply' : 'Note'} />
        <div className="mt-3 flex items-center gap-3"><Button type="submit" busy={send.isPending} disabled={!body.trim()} onClick={() => setKind(as)}>{as === 'reply' ? <Send size={15} /> : <StickyNote size={15} />}{as === 'reply' ? 'Send reply' : 'Save note'}</Button><ErrorNote error={send.error ?? mark.error} /></div>
      </form>
    </article>
  );
}
