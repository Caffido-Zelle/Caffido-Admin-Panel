import { useMutation, useQuery } from '@tanstack/react-query';
import { ImagePlus, Loader2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { DateInput, Select } from '@/components/pickers';
import { Button, ErrorNote, Field, Modal } from '@/components/ui';
import { api, idem, ok } from '@/lib/api';
import { amountOf, loadAccounts, privatePhoto, today, uploadPrivate } from '@/lib/money';
import { useSession } from '@/lib/session';

export const loadCategories = async () => ok(await api.GET('/expense-categories'));

/** Records an expense: paid now from an account, or a bill to pay later. From the drawer it is always cash, today. */
export function ExpenseDialog({ branchId, fromDrawer = false, onClose, onDone }: { branchId: string; fromDrawer?: boolean; onClose: () => void; onDone: () => void }) {
  const { can } = useSession();
  const cats = useQuery({ queryKey: ['expense-categories'], queryFn: loadCategories });
  const accounts = useQuery({ queryKey: ['accounts', branchId], queryFn: () => loadAccounts(branchId) });
  const suppliers = useQuery({ queryKey: ['suppliers'], enabled: !fromDrawer && can('inventory.read'), queryFn: async () => ok(await api.GET('/admin/suppliers')) });
  const cash = accounts.data?.find((a) => a.key === 'cash')?.id ?? '';
  const [v, setV] = useState({ categoryId: '', amount: '', spentOn: today(), payee: '', billNo: '', note: '', supplierId: '', accountId: '', dueOn: '', later: false });
  const set = (p: Partial<typeof v>) => setV((x) => ({ ...x, ...p }));
  const from = v.accountId || cash;
  const [photo, setPhoto] = useState<{ id: string; name: string } | null>(null);
  const up = useMutation({ mutationFn: async (f: File) => ({ id: await uploadPrivate(branchId, 'expense', f), name: f.name }), onSuccess: setPhoto });
  const key = useRef(idem());
  const amount = amountOf(v.amount);
  const good = v.categoryId !== '' && amount !== null && amount > 0 && (v.later || from !== '');
  const save = useMutation({
    mutationFn: async () => ok(await api.POST('/branches/{id}/expenses', {
      params: { path: { id: branchId }, header: { 'Idempotency-Key': key.current } },
      body: { categoryId: v.categoryId, amount: amount!, spentOn: v.spentOn, payee: v.payee.trim(), billNo: v.billNo.trim(), note: v.note.trim(), supplierId: v.supplierId || null, accountId: v.later ? null : from, dueOn: v.later && v.dueOn ? v.dueOn : null, ...(photo ? { fileId: photo.id } : {}) },
    })),
    onSuccess: onDone,
    onError: () => { key.current = idem(); },
  });
  const active = cats.data?.filter((c) => c.active) ?? [];
  return (
    <Modal open onClose={onClose} title={fromDrawer ? 'Pay an expense from the drawer' : 'New expense'} width="max-w-xl">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (good) save.mutate(); }}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Amount (Rs.)"><input autoFocus data-focus className="input !h-12 text-lg" inputMode="decimal" maxLength={11} value={v.amount} onChange={(e) => set({ amount: e.target.value })} /></Field>
          <Field label="What kind?"><Select search className="input !h-12" value={v.categoryId} onChange={(e) => set({ categoryId: e.target.value })}><option value="">Choose…</option>{active.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
          <Field label="Paid to"><input className="input" maxLength={80} placeholder="Shop or person" value={v.payee} onChange={(e) => set({ payee: e.target.value })} /></Field>
          {fromDrawer ? <Field label="Note"><input className="input" maxLength={300} value={v.note} onChange={(e) => set({ note: e.target.value })} /></Field> : <Field label="Date"><DateInput className="input" max={today()} value={v.spentOn} onChange={(e) => set({ spentOn: e.target.value })} /></Field>}
          {!fromDrawer && <>
            {(suppliers.data?.length ?? 0) > 0 && <Field label="Supplier (optional)"><Select search className="input" value={v.supplierId} onChange={(e) => { const s = suppliers.data?.find((x) => x.id === e.target.value); set({ supplierId: e.target.value, ...(s && !v.payee ? { payee: s.name } : {}) }); }}><option value="">None</option>{suppliers.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>}
            <Field label="Bill number (optional)"><input className="input" maxLength={40} value={v.billNo} onChange={(e) => set({ billNo: e.target.value })} /></Field>
          </>}
        </div>
        {!fromDrawer && (
          <>
            <fieldset>
              <legend className="mb-2 text-sm font-medium">Paid from</legend>
              <div className="flex flex-wrap gap-2">
                {(accounts.data ?? []).filter((a) => a.active && a.kind !== 'foodpanda').map((a) => <button key={a.id} type="button" aria-pressed={!v.later && from === a.id} onClick={() => set({ accountId: a.id, later: false })} className={`h-10 rounded-full border px-4 text-sm font-semibold ${!v.later && from === a.id ? 'border-acc bg-acc text-onacc' : 'border-line'}`}>{a.name}</button>)}
                <button type="button" aria-pressed={v.later} onClick={() => set({ later: true })} className={`h-10 rounded-full border border-dashed px-4 text-sm font-semibold ${v.later ? 'border-acc bg-acc text-onacc' : 'border-line text-mute'}`}>Pay later</button>
              </div>
            </fieldset>
            {v.later && <Field label="Due on (optional)"><DateInput className="input" clearable value={v.dueOn} onChange={(e) => set({ dueOn: e.target.value })} /></Field>}
            <Field label="Note (optional)"><input className="input" maxLength={300} value={v.note} onChange={(e) => set({ note: e.target.value })} /></Field>
          </>
        )}
        {photo ? <p className="flex h-11 items-center gap-2 rounded-xl bg-ok/15 px-4 text-sm font-semibold text-ok"><span className="flex-1 truncate">{photo.name}</span><button type="button" aria-label="Remove the photo" onClick={() => setPhoto(null)}><X size={16} /></button></p> : (
          <label className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-line text-sm font-semibold text-mute hover:border-warn">{up.isPending ? <Loader2 size={16} className="animate-spin" /> : <ImagePlus size={16} />} Add a photo of the bill<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) up.mutate(f); e.target.value = ''; }} /></label>
        )}
        <ErrorNote error={up.error ?? save.error} />
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" disabled={!good || up.isPending} busy={save.isPending}>Save expense</Button></div>
      </form>
    </Modal>
  );
}

/** Shows a private photo (bill or payment screenshot). */
export function PhotoDialog({ id, title, onClose }: { id: string; title: string; onClose: () => void }) {
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => { let on = true; privatePhoto(id).then((d) => on && setSrc(d), (e: unknown) => on && setError(e)); return () => { on = false; }; }, [id]);
  return <Modal open onClose={onClose} title={title} width="max-w-2xl"><ErrorNote error={error} />{src ? <img src={src} alt={title} className="mx-auto max-h-[70dvh] rounded-xl" /> : !error && <p className="py-10 text-center text-sm text-mute">Opening…</p>}</Modal>;
}
