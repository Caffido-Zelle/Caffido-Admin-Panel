import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, CircleDashed, KeyRound } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, ErrorNote, Modal, PageHead } from '@/components/ui';
import { api, type Integrations, ok } from '@/lib/api';
import { when } from '@/lib/format';
import { useSession } from '@/lib/session';

const TITLE = { safepay: 'Safepay', easypaisa: 'Easypaisa', srb: 'SRB POS (Sindh tax)' } as const;
const FIELD: Record<string, string> = {
  apiKey: 'API key', secretKey: 'Secret key', webhookSecret: 'Webhook secret', storeId: 'Store ID', hashKey: 'Hash key',
  accountNumber: 'Account number', posId: 'POS ID', username: 'Username', password: 'Password',
};
type Key = Integrations[number]['integration'];
type Mode = 'test' | 'live';

export function IntegrationsPage({ embedded = false }: { embedded?: boolean }) {
  const q = useQuery({ queryKey: ['integrations'], queryFn: async () => ok(await api.GET('/integrations')) });
  const [editing, setEditing] = useState<{ integration: Key; mode: Mode; field: string } | null>(null);
  return (
    <>
      {embedded ? <p className="mb-3 text-sm text-mute">Keys are write-only: once saved they are encrypted and can never be shown again, only replaced. Saving a key needs a fresh authenticator code.</p> : <PageHead title="Integrations" sub="Keys are write-only: once saved they are encrypted and can never be shown again, only replaced. Saving a key needs a fresh authenticator code." />}
      <ErrorNote error={q.error} />
      <div className="grid gap-4 xl:grid-cols-3">
        {(q.data ?? []).map((i) => (
          <section key={i.integration} className="card p-5">
            <div className="flex items-center justify-between"><h2 className="font-semibold">{TITLE[i.integration]}</h2><Badge tone={i.activeMode === 'live' ? 'ok' : 'warn'}>Using {i.activeMode}</Badge></div>
            {i.modes.map((m) => (
              <div key={m.mode} className="mt-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-mute">{m.mode === 'live' ? 'Live' : 'Test'} keys</p>
                <ul className="space-y-1.5">
                  {m.fields.map((f) => (
                    <li key={f.field} className="flex items-center gap-2 rounded-xl bg-sunk px-3 py-2 text-sm">
                      {f.set ? <CheckCircle2 size={15} className="text-ok" /> : <CircleDashed size={15} className="text-mute" />}
                      <span className="flex-1">{FIELD[f.field] ?? f.field}{f.set && <span className="block text-xs text-mute">ends in ••{f.last4}{f.updatedAt ? ` · ${when(f.updatedAt)}` : ''}</span>}</span>
                      <Button tone="quiet" className="h-8 px-2 text-xs" onClick={() => setEditing({ integration: i.integration, mode: m.mode, field: f.field })}>{f.set ? 'Replace' : 'Add'}</Button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        ))}
      </div>
      {editing && <SecretForm {...editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function SecretForm({ integration, mode, field, onClose }: { integration: Key; mode: Mode; field: string; onClose: () => void }) {
  const { withReauth } = useSession();
  const qc = useQueryClient();
  const [value, setValue] = useState('');
  const save = useMutation({
    mutationFn: () => withReauth(async () => ok(await api.PUT('/integrations/{key}/{mode}/secret', { params: { path: { key: integration, mode } }, body: { field, value } }))),
    onSuccess: () => { setValue(''); void qc.invalidateQueries({ queryKey: ['integrations'] }); onClose(); },
  });
  return (
    <Modal open onClose={onClose} title={`${TITLE[integration]} · ${mode} · ${FIELD[field] ?? field}`} width="max-w-md">
      <form onSubmit={(e) => { e.preventDefault(); save.mutate(); }} className="space-y-4" autoComplete="off">
        <p className="flex gap-2 text-sm text-mute"><KeyRound size={16} className="shrink-0 text-acc" /> Paste the value from the provider’s dashboard. It is encrypted on the server and won’t be shown again.</p>
        <input className="input font-mono" type="password" autoComplete="new-password" spellCheck={false} value={value} onChange={(e) => setValue(e.target.value)} maxLength={4096} aria-label="Secret value" />
        <ErrorNote error={save.error} />
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending} disabled={value.length < 4}>Save key</Button></div>
      </form>
    </Modal>
  );
}
