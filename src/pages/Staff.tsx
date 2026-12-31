import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, KeyRound, Lock, Plus, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { Badge, Button, ErrorNote, Field, Modal, PageHead, Seg, Toggle } from '@/components/ui';
import { AuditPage } from './Audit';
import { AttendanceTab, LeaveTab, RolesTab, ShiftsTab } from './People';
import { api, ok, type Staff } from '@/lib/api';
import { when } from '@/lib/format';
import { useSession } from '@/lib/session';
import { Select } from '@/components/pickers';

const ROLES = [
  ['branch_manager', 'Branch manager'],
  ['cashier', 'Cashier'],
  ['kitchen', 'Barista or kitchen'],
  ['rider', 'Rider'],
  ['support', 'Support'],
  ['viewer', 'Viewer (reports only)'],
] as const;
type Role = (typeof ROLES)[number][0];

type Tab = 'attendance' | 'leave' | 'employees' | 'roles' | 'shifts' | 'activity';

/** Staff: accounts, roles, attendance, leave and the rota, as in the approved design. Riders included. */
export function StaffPage() {
  const { can } = useSession();
  const [tab, setTab] = useState<Tab>('attendance');
  const [adding, setAdding] = useState(false);
  const tabs = [
    { value: 'attendance', label: 'Attendance' },
    { value: 'leave', label: 'Leave' },
    { value: 'employees', label: 'Employees' },
    { value: 'roles', label: 'Roles' },
    { value: 'shifts', label: 'Shifts' },
    ...(can('audit.read') ? [{ value: 'activity', label: 'Activity' }] : []),
  ] as { value: Tab; label: string }[];
  return (
    <>
      <PageHead title="Staff" sub="Accounts, roles, attendance and shifts · riders included">
        {tab === 'employees' && can('staff.manage') && <Button className="h-11" onClick={() => setAdding(true)}><Plus size={15} /> Add a person</Button>}
        <Seg options={tabs} value={tab} onChange={setTab} />
      </PageHead>
      {tab === 'attendance' && <AttendanceTab />}
      {tab === 'leave' && <LeaveTab />}
      {tab === 'employees' && <Employees />}
      {tab === 'roles' && <RolesTab />}
      {tab === 'shifts' && <ShiftsTab />}
      {tab === 'activity' && <AuditPage embedded />}
      {adding && <AddPerson onClose={() => setAdding(false)} />}
    </>
  );
}

function Employees() {
  const { can, me, branches, withReauth } = useSession();
  const qc = useQueryClient();
  const [err, setErr] = useState<unknown>(null);
  const [stepFor, setStepFor] = useState<Staff | null>(null);
  const [pinShown, setPinShown] = useState<{ name: string; pin: string } | null>(null);
  const q = useQuery({ queryKey: ['staff'], queryFn: async () => ok(await api.GET('/admin/staff')) });
  const pin = useMutation({
    mutationFn: async ({ s, clear }: { s: Staff; clear: boolean }) =>
      withReauth(async () => (clear ? (ok(await api.DELETE('/admin/staff/{id}/pin', { params: { path: { id: s.id } } })), null) : ok(await api.PUT('/admin/staff/{id}/pin', { params: { path: { id: s.id } }, body: {} })))),
    onSuccess: (r, v) => { setErr(null); if (r?.pin) setPinShown({ name: v.s.name, pin: r.pin }); void qc.invalidateQueries({ queryKey: ['staff'] }); },
    onError: setErr,
  });
  const manage = can('staff.manage');
  const patch = useMutation({
    mutationFn: ({ id, body }: { id: string; body: { active?: boolean; role?: Role; appPos?: boolean } }) =>
      withReauth(async () => ok(await api.PATCH('/admin/staff/{id}', { params: { path: { id } }, body }))),
    onSuccess: () => { setErr(null); void qc.invalidateQueries({ queryKey: ['staff'] }); },
    onError: setErr,
  });
  const branchName = (id: string) => branches.find((b) => b.id === id)?.name ?? 'Other branch';
  return (
    <>
      <p className="mb-3 text-sm text-mute">{q.data?.filter((s) => s.active).length ?? 0} active of 50 allowed. Everyone signs in with a password and then an authenticator app, or a personal code if you skip the app for them; a PIN is for quick sign-in on shared devices (Team app, kitchen screen).</p>
      <ErrorNote error={q.error ?? err} />
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[880px] text-sm">
          <thead className="text-left text-xs uppercase tracking-wider text-mute"><tr><th className="p-4">Person</th><th className="p-4">Role</th><th className="p-4">Branches</th><th className="p-4">Security</th><th className="p-4">PIN</th><th className="p-4">Sell in the app</th><th className="p-4">Active</th></tr></thead>
          <tbody>
            {(q.data ?? []).map((s: Staff) => {
              const editable = manage && s.id !== me.id && s.role !== 'super_admin';
              return (
                <tr key={s.id} className="border-t border-line">
                  <td className="p-4"><p className="font-semibold">{s.name}</p><p className="text-xs text-mute">{s.email}</p></td>
                  <td className="p-4">
                    {editable ? (
                      <Select className="input h-9 w-auto" value={s.role} onChange={(e) => patch.mutate({ id: s.id, body: { role: e.target.value as Role } })} aria-label={`Role for ${s.name}`}>
                        {ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                      </Select>
                    ) : s.roleName}
                  </td>
                  <td className="p-4 text-xs text-mute">{s.role === 'super_admin' || s.role === 'support' || s.role === 'viewer' ? 'All' : s.branchIds.map(branchName).join(', ') || '—'}</td>
                  <td className="p-4">
                    <div className="flex flex-wrap gap-1">
                      {s.secondStep === 'authenticator' ? <Badge tone="ok"><ShieldCheck size={11} /> Authenticator</Badge> : s.secondStep === 'code' ? <Badge tone="acc"><KeyRound size={11} /> Sign-in code</Badge> : <Badge tone="warn">Not set up yet</Badge>}
                      {s.locked && <Badge tone="bad"><Lock size={11} /> Locked{s.lockedUntil ? ` until ${when(s.lockedUntil)}` : ''}</Badge>}
                    </div>
                    {editable && <button type="button" className="mt-1.5 text-xs font-semibold text-caramel hover:underline" onClick={() => setStepFor(s)}>Change</button>}
                  </td>
                  <td className="p-4">
                    <span className="flex items-center gap-2 text-xs">
                      {s.pinSet ? <Badge tone="ok">PIN set</Badge> : <Badge>No PIN</Badge>}
                      {manage && s.active && <button type="button" className="font-semibold text-caramel hover:underline" onClick={() => pin.mutate({ s, clear: false })}><KeyRound size={12} className="mr-1 inline" />{s.pinSet ? 'Reset' : 'Set'}</button>}
                      {manage && s.pinSet && <button type="button" className="text-mute hover:underline" onClick={() => confirm(`Remove ${s.name}’s PIN?`) && pin.mutate({ s, clear: true })}>Remove</button>}
                    </span>
                  </td>
                  <td className="p-4">{s.role === 'rider' ? <span className="text-xs text-mute">Not for riders</span> : <Toggle label={`Point of sale in the app for ${s.name}`} checked={s.appPos} disabled={!editable || !s.active} onChange={(v) => patch.mutate({ id: s.id, body: { appPos: v } })} />}</td>
                  <td className="p-4"><Toggle label={`${s.name} active`} checked={s.active} disabled={!editable} onChange={(v) => patch.mutate({ id: s.id, body: { active: v } })} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-mute">Turning someone off or changing their role signs them out everywhere at once. <b>Sell in the app</b> gives a person Point of sale and the scanner in the Caffido app, whatever their role; it changes within seconds and doesn’t sign them out.</p>
      {stepFor && <ChangeSecondStep s={stepFor} onClose={() => setStepFor(null)} />}
      {pinShown && (
        <Modal open onClose={() => setPinShown(null)} title={`PIN for ${pinShown.name}`} width="max-w-sm">
          <p className="text-sm">Give this PIN to {pinShown.name} in person. It is shown only once.</p>
          <p className="my-4 text-center font-mono text-4xl tracking-[.3em]">{pinShown.pin}</p>
          <div className="flex justify-end"><Button onClick={() => setPinShown(null)}>Done</Button></div>
        </Modal>
      )}
    </>
  );
}

type Method = 'authenticator' | 'code';

/** Authenticator app, or skip it and use a personal 6-digit code. */
function MethodPicker({ method, onMethod, code, onCode }: { method: Method; onMethod: (m: Method) => void; code: string; onCode: (c: string) => void }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">After the password</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {([['authenticator', 'Authenticator app', 'Safest. They set it up at first sign-in and get backup codes.'], ['code', 'Skip it, use a code', 'They type the same 6-digit code each time.']] as const).map(([k, t, d]) => (
          <button key={k} type="button" aria-pressed={method === k} onClick={() => onMethod(k)} className={`rounded-[14px] border p-3 text-left text-sm transition ${method === k ? 'border-acc bg-acc/10' : 'border-line hover:border-warn'}`}>
            <b className="block">{t}</b><span className="text-xs text-mute">{d}</span>
          </button>
        ))}
      </div>
      {method === 'code' && (
        <div className="mt-3"><Field label="Sign-in code" hint="Leave empty to have one made up. Use a different code for each person."><input className="input font-mono tracking-[.3em]" inputMode="numeric" autoComplete="off" maxLength={6} value={code} onChange={(e) => onCode(e.target.value.replace(/\D/g, ''))} /></Field></div>
      )}
    </fieldset>
  );
}

/** Something shown once, with a copy button. */
function Once({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-mute">{label}</p>
      <div className="flex items-center gap-2 rounded-xl bg-sunk p-3">
        <code className="flex-1 select-all break-all font-mono text-base">{value}</code>
        <Button tone="ghost" onClick={() => void navigator.clipboard.writeText(value).then(() => setCopied(true))}><Copy size={14} /> {copied ? 'Copied' : 'Copy'}</Button>
      </div>
    </div>
  );
}

function ChangeSecondStep({ s, onClose }: { s: Staff; onClose: () => void }) {
  const { withReauth } = useSession();
  const qc = useQueryClient();
  const [method, setMethod] = useState<Method>(s.secondStep === 'code' ? 'code' : 'authenticator');
  const [code, setCode] = useState('');
  const [done, setDone] = useState<{ code: string | null } | null>(null);
  const save = useMutation({
    mutationFn: () => withReauth(async () => ok(await api.PUT('/admin/staff/{id}/second-step', { params: { path: { id: s.id } }, body: { method, ...(method === 'code' && code ? { signInCode: code } : {}) } }))),
    onSuccess: (r) => { setDone({ code: r.signInCode }); void qc.invalidateQueries({ queryKey: ['staff'] }); },
  });
  return (
    <Modal open onClose={onClose} title={done ? 'Sign-in changed' : `How ${s.name} signs in`}>
      {done ? (
        <div className="space-y-4 text-sm">
          {done.code ? <><p>Give this code to <b>{s.name}</b> in person. It is shown only once.</p><Once label="Sign-in code" value={done.code} /></> : <p><b>{s.name}</b> will set up an authenticator app at the next sign-in, and get new backup codes.</p>}
          <div className="flex justify-end"><Button onClick={onClose}>Done</Button></div>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <p className="text-sm text-mute">Use this for a lost phone or a forgotten code. Their password stays the same. They are signed out everywhere, any lock is lifted, and their old codes stop working.</p>
          <MethodPicker method={method} onMethod={setMethod} code={code} onCode={setCode} />
          <ErrorNote error={save.error} />
          <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending} disabled={method === 'code' && code.length > 0 && code.length !== 6}>{method === 'code' ? 'Set code' : 'Set up again'}</Button></div>
        </form>
      )}
    </Modal>
  );
}

function AddPerson({ onClose }: { onClose: () => void }) {
  const { branches, withReauth } = useSession();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('cashier');
  const [branchIds, setBranchIds] = useState<string[]>(branches[0] ? [branches[0].id] : []);
  const [created, setCreated] = useState<{ password: string; code: string | null } | null>(null);
  const [method, setMethod] = useState<Method>('authenticator');
  const [ownCode, setOwnCode] = useState('');
  const allBranches = role === 'support' || role === 'viewer';
  const save = useMutation({
    mutationFn: () => withReauth(async () => ok(await api.POST('/admin/staff', { body: { name: name.trim(), email: email.trim(), role, branchIds: allBranches ? [] : branchIds, secondStep: method, ...(method === 'code' && ownCode ? { signInCode: ownCode } : {}) } }))),
    onSuccess: (r) => { setCreated({ password: r.tempPassword, code: r.signInCode }); void qc.invalidateQueries({ queryKey: ['staff'] }); },
  });
  const close = () => { setCreated(null); onClose(); };
  return (
    <Modal open onClose={close} title={created ? 'Person added' : 'Add a person'}>
      {created ? (
        <div className="space-y-4 text-sm">
          <p>Give <b>{name}</b> {created.code ? 'these' : 'this password'} in person. {created.code ? 'They are' : 'It is'} shown only once.{created.code ? '' : ' At first sign-in they’ll set up their authenticator app and get backup codes.'}</p>
          <Once label="Password" value={created.password} />
          {created.code && <Once label="Sign-in code" value={created.code} />}
          <div className="flex justify-end"><Button onClick={close}>Done</Button></div>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <Field label="Full name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required /></Field>
          <Field label="Work email"><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} required /></Field>
          <Field label="Role">
            <Select className="input" value={role} onChange={(e) => setRole(e.target.value as Role)}>{ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
          </Field>
          {!allBranches && (
            <fieldset>
              <legend className="mb-2 text-sm font-medium">Branches</legend>
              <div className="flex flex-wrap gap-2">
                {branches.map((b) => {
                  const on = branchIds.includes(b.id);
                  return <button key={b.id} type="button" aria-pressed={on} onClick={() => setBranchIds((c) => (on ? c.filter((x) => x !== b.id) : [...c, b.id]))} className={`rounded-xl border px-3 py-1.5 text-sm ${on ? 'border-acc bg-acc/15' : 'border-line'}`}>{b.name}</button>;
                })}
              </div>
            </fieldset>
          )}
          <MethodPicker method={method} onMethod={setMethod} code={ownCode} onCode={setOwnCode} />
          <ErrorNote error={save.error} />
          <div className="flex justify-end gap-2"><Button tone="ghost" onClick={close}>Cancel</Button><Button type="submit" busy={save.isPending} disabled={(method === 'code' && ownCode.length > 0 && ownCode.length !== 6) || !name.trim() || !email.trim() || (!allBranches && branchIds.length === 0)}>Add</Button></div>
        </form>
      )}
    </Modal>
  );
}
