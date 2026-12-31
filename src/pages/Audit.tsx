import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Button, ErrorNote, Modal, PageHead } from '@/components/ui';
import { api, type Audit, ok } from '@/lib/api';
import { when } from '@/lib/format';
import { useSession } from '@/lib/session';

const PAGE = 50;

export function AuditPage({ embedded = false }: { embedded?: boolean }) {
  const [open, setOpen] = useState<Audit | null>(null);
  const q = useInfiniteQuery({
    queryKey: ['audit'],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => ok(await api.GET('/admin/audit', { params: { query: { limit: PAGE, ...(pageParam && { before: pageParam }) } } })),
    getNextPageParam: (last) => (last.length === PAGE ? last[last.length - 1]?.at : undefined),
  });
  const rows = q.data?.pages.flat() ?? [];
  const { can } = useSession();
  // Sign-in events are written by the system on the person's behalf; show whose account it was.
  const staff = useQuery({ queryKey: ['staff'], enabled: can('staff.read'), queryFn: async () => ok(await api.GET('/admin/staff')) });
  const who = (r: Audit) => r.actorName ?? (r.entity === 'staff' && r.entityId ? staff.data?.find((s) => s.id === r.entityId)?.name : undefined) ?? 'System';
  return (
    <>
      {embedded ? <p className="mb-3 text-sm text-mute">Every sign-in, price change, staff change and key change. It can’t be edited or deleted, even by the Super Admin.</p> : <PageHead title="Audit log" sub="Every sign-in, price change, staff change and key change. It can’t be edited or deleted, even by the Super Admin." />}
      <ErrorNote error={q.error} />
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="text-left text-xs uppercase tracking-wider text-mute"><tr><th className="p-4">When</th><th className="p-4">Who</th><th className="p-4">What</th><th className="p-4">Item</th><th className="p-4">IP</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="cursor-pointer border-t border-line hover:bg-sunk" onClick={() => setOpen(r)}>
                <td className="whitespace-nowrap p-4 text-mute">{when(r.at)}</td>
                <td className="p-4">{who(r)}</td>
                <td className="p-4 font-mono text-xs">{r.action}</td>
                <td className="p-4 text-mute">{r.entity ?? '—'}</td>
                <td className="p-4 font-mono text-xs text-mute">{r.ip ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {q.hasNextPage && <Button tone="ghost" className="mt-4" busy={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>Load older</Button>}
      {open && (
        <Modal open onClose={() => setOpen(null)} title={open.action} width="max-w-2xl">
          <p className="mb-3 text-sm text-mute">{when(open.at)} · {who(open)}</p>
          <div className="grid gap-3 md:grid-cols-2">
            {(['before', 'after'] as const).map((k) => (
              <div key={k}><p className="mb-1 text-xs font-semibold uppercase text-mute">{k}</p><pre className="max-h-80 overflow-auto rounded-xl bg-sunk p-3 text-xs">{JSON.stringify(open[k], null, 2) ?? '—'}</pre></div>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
