import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Panel } from '@/components/kit';
import { Logo } from '@/components/Logo';
import { PhotoField } from '@/components/PhotoField';
import { Select, TimeInput } from '@/components/pickers';
import { Button, ErrorNote, Field, Toggle } from '@/components/ui';
import { api, ok, removeLogo, type SettingsData, uploadLogo } from '@/lib/api';

const Area = ({ label, hint, value, max, onChange }: { label: string; hint?: string; value: string; max: number; onChange: (v: string) => void }) => (
  <Field label={label} {...(hint ? { hint } : {})}><textarea className="input min-h-20" maxLength={max} value={value} onChange={(e) => onChange(e.target.value)} /></Field>
);

/** What is printed at the top and bottom of reports, invoices and receipts, and how the day and the drawer work. */
export function DocumentsSettings({ s }: { s: SettingsData }) {
  const qc = useQueryClient();
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['settings'] }); void qc.invalidateQueries({ queryKey: ['receipt-info'] }); void qc.invalidateQueries({ queryKey: ['finance'] }); };
  const [v, setV] = useState(s.documents);
  const set = (p: Partial<typeof v>) => setV((x) => ({ ...x, ...p }));
  const save = useMutation({ mutationFn: async () => ok(await api.PATCH('/admin/settings/documents', { body: v })), onSuccess: refresh });
  const dirty = JSON.stringify(v) !== JSON.stringify(s.documents);
  return (
    <form className="grid gap-4 xl:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <Panel title="Logo and business details">
        <PhotoField url={s.logoUrl} upload={uploadLogo} remove={removeLogo} onChanged={refresh} fallback={<span className="grid size-full place-items-center bg-sunk p-2"><Logo className="w-full text-acc" /></span>} hint="For A4 reports and invoices. JPEG, PNG or WebP, up to 5 MB. Without one, the Caffido logo is used." />
        <label className="mt-4 flex items-center justify-between gap-3 text-sm"><span>Show the logo</span><Toggle label="Show the logo" checked={v.showLogo} onChange={(showLogo) => set({ showLogo })} /></label>
        <p className="mt-4 text-xs text-mute">The café’s name, phone, email, NTN and SRB number come from General, and the address from Branches. They’re printed on every document.</p>
      </Panel>
      <Panel title="Reports (A4)"><div className="space-y-4"><Area label="Header" hint="Extra lines under the address, on the first page." max={300} value={v.reportHeader} onChange={(reportHeader) => set({ reportHeader })} /><Area label="Footer" hint="At the bottom of every page, next to the page number." max={200} value={v.reportFooter} onChange={(reportFooter) => set({ reportFooter })} /></div></Panel>
      <Panel title="Invoices (A4)"><div className="space-y-4"><Area label="Header" max={300} value={v.invoiceHeader} onChange={(invoiceHeader) => set({ invoiceHeader })} /><Area label="Footer" hint="Thanks, return policy or payment details." max={300} value={v.invoiceFooter} onChange={(invoiceFooter) => set({ invoiceFooter })} /></div></Panel>
      <Panel title="Counter receipt (80 mm)"><Area label="Header" hint="Under the phone number. The receipt’s footer is in General." max={200} value={v.receiptHeader} onChange={(receiptHeader) => set({ receiptHeader })} /></Panel>
      <Panel title="Day and cash drawer" className="xl:col-span-2">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="A business day starts at" hint="If the café closes after midnight, choose a time after closing, like 5:00 AM. Late sales then count for the evening before."><TimeInput className="input" value={v.dayStart} onChange={(e) => set({ dayStart: e.target.value })} /></Field>
          <label className="flex items-center justify-between gap-3 rounded-[14px] border border-line p-4 text-sm"><span><b className="block">Cash only with an open shift</b><span className="text-xs text-mute">The counter can’t take cash until someone starts a shift in Cash drawer.</span></span><Toggle label="Cash only with an open shift" checked={v.drawerRequired} onChange={(drawerRequired) => set({ drawerRequired })} /></label>
        </div>
      </Panel>
      <div className="flex items-center gap-3 xl:col-span-2"><Button type="submit" disabled={!dirty} busy={save.isPending}>Save changes</Button>{save.isSuccess && !dirty && <span className="text-sm text-ok">Saved.</span>}<ErrorNote error={save.error} /></div>
    </form>
  );
}

const WHO = { none: 'No code needed', self: 'The person’s own code', staff: 'Any team member’s code', manager: 'A manager’s code' } as const;
const RULES = [['discount', 'Giving a discount', 'At Point of sale or on an open order.'], ['edit', 'Changing an order', 'Adding or taking off items after it was placed.'], ['cancel', 'Cancelling an accepted order', 'Turning down a new order never needs a code.'], ['refund', 'Refunding', 'Money back on an order that stands.']] as const;

/** Whose code is asked for before a discount, a change, a cancellation or a refund. */
export function ApprovalSettings({ s }: { s: SettingsData }) {
  const qc = useQueryClient();
  const [v, setV] = useState(s.approvals);
  const save = useMutation({ mutationFn: async () => ok(await api.PATCH('/admin/settings/approvals', { body: v })), onSuccess: () => { void qc.invalidateQueries({ queryKey: ['settings'] }); void qc.invalidateQueries({ queryKey: ['approvals'] }); } });
  const dirty = JSON.stringify(v) !== JSON.stringify(s.approvals);
  return (
    <form className="max-w-3xl" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <Panel title="Ask for a code first">
        <p className="-mt-2 mb-4 text-sm text-mute">A window asks for the code before the action goes through, and the name of the person who approved is kept with the order. People use their PIN (Staff → Employees) or the code from their authenticator app.</p>
        <ul className="divide-y divide-line">
          {RULES.map(([k, title, text]) => <li key={k} className="grid items-center gap-3 py-4 sm:grid-cols-[1fr_260px]"><span className="text-sm"><b className="block">{title}</b><span className="text-xs text-mute">{text}</span></span><Select className="input" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value as keyof typeof WHO })} aria-label={title}>{Object.entries(WHO).map(([w, l]) => <option key={w} value={w}>{l}</option>)}</Select></li>)}
          <li className="grid items-center gap-3 py-4 sm:grid-cols-[1fr_260px]"><span className="text-sm"><b className="block">Small discounts without a code</b><span className="text-xs text-mute">Up to this much off an order needs no code. 0 asks every time.</span></span><span className="flex items-center gap-2"><input className="input !w-24 text-right" inputMode="numeric" maxLength={3} value={v.discountFreePct} onChange={(e) => setV({ ...v, discountFreePct: Math.min(100, Number(e.target.value.replace(/\D/g, '')) || 0) })} aria-label="Percent without a code" /> %</span></li>
        </ul>
        <p className="mt-3 text-xs text-mute">A manager is anyone whose role has “Approve discounts, changes, cancellations and refunds” (Staff → Roles). Refunds above Rs. 5,000 always need the owner.</p>
      </Panel>
      <div className="mt-4 flex items-center gap-3"><Button type="submit" disabled={!dirty} busy={save.isPending}>Save changes</Button>{save.isSuccess && !dirty && <span className="text-sm text-ok">Saved.</span>}<ErrorNote error={save.error} /></div>
    </form>
  );
}
