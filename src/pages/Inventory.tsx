import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Minus, PackageCheck, Plus, Send, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Panel } from '@/components/kit';
import { Badge, Button, ErrorNote, Field, Modal, PageHead, Seg } from '@/components/ui';
import { api, ok, type PurchaseOrder, type StockItem, type Supplier } from '@/lib/api';
import { rs, toPaisa, toRupeeText, when } from '@/lib/format';
import { useSession } from '@/lib/session';
import { Select } from '@/components/pickers';

type Tab = 'stock' | 'suppliers' | 'pos' | 'wastage' | 'recipes';
const UNITS = ['kg', 'g', 'L', 'ml', 'pcs', 'pack'] as const;
const CATEGORIES = ['Coffee', 'Dairy', 'Syrups & sauces', 'Bakery', 'Produce', 'Dessert', 'Packaging', 'Cleaning', 'Other'] as const;
const WASTE_REASONS = ['Expired', 'Spoiled', 'Over-prep', 'Spilled', 'Returned by customer', 'Other'];
const qty = (v: number) => (Math.round(v * 1000) / 1000).toLocaleString('en-PK', { maximumFractionDigits: 3 });
const num = (v: string) => (v.trim() === '' || Number.isNaN(Number(v)) ? null : Number(v));

/** Inventory: live ingredient stock, suppliers, purchase orders, wastage and recipes, as in the approved design. */
export function InventoryPage() {
  const { branchId, branches, can } = useSession();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>('stock');
  const stock = useQuery({ queryKey: ['stock', branchId], queryFn: async () => ok(await api.GET('/branches/{id}/inventory', { params: { path: { id: branchId } } })) });
  const refresh = () => {
    for (const k of ['stock', 'movements', 'pos', 'suppliers', 'recipes']) void qc.invalidateQueries({ queryKey: [k] });
  };
  const manage = can('inventory.manage');
  const s = stock.data;
  const lowItems = s?.ingredients.filter((i) => i.status !== 'ok') ?? [];
  const draft = useMutation({
    mutationFn: async () => ok(await api.POST('/branches/{id}/purchase-orders/from-low-stock', { params: { path: { id: branchId } } })),
    onSuccess: () => { refresh(); setTab('pos'); },
  });
  return (
    <>
      <PageHead title="Inventory" sub={`Live ingredient stock · ${branches.find((b) => b.id === branchId)?.name ?? ''}${s ? ` · stock value ${rs(s.stockValue)}` : ''}`}>
        <Seg options={[{ value: 'stock', label: 'Stock' }, { value: 'suppliers', label: 'Suppliers' }, { value: 'pos', label: 'Purchase orders' }, { value: 'wastage', label: 'Wastage' }, { value: 'recipes', label: 'Recipes' }] as const} value={tab} onChange={setTab} />
      </PageHead>
      <ErrorNote error={stock.error ?? draft.error} />
      {tab === 'stock' && s?.lowStockAlerts && lowItems.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-[20px] border border-bad/40 bg-bad/10 p-4 text-sm">
          <AlertTriangle size={18} className="text-bad" />
          <span className="flex-1"><b>Low stock:</b> {lowItems.map((i) => i.name).join(', ')}</span>
          {manage && <Button busy={draft.isPending} onClick={() => draft.mutate()}>Create purchase orders</Button>}
        </div>
      )}
      {tab === 'stock' && s && <StockTab items={s.ingredients} manage={manage} onChanged={refresh} />}
      {tab === 'suppliers' && <SuppliersTab manage={manage} />}
      {tab === 'pos' && <PurchaseOrdersTab items={s?.ingredients ?? []} manage={manage} onChanged={refresh} />}
      {tab === 'wastage' && <WastageTab items={s?.ingredients ?? []} manage={manage} onChanged={refresh} />}
      {tab === 'recipes' && <RecipesTab items={s?.ingredients ?? []} manage={manage} />}
    </>
  );
}

// ---------------------------------------------------------------- Stock

function StockTab({ items, manage, onChanged }: { items: StockItem[]; manage: boolean; onChanged: () => void }) {
  const { branchId } = useSession();
  const [adding, setAdding] = useState(false);
  const [moving, setMoving] = useState<{ item: StockItem; kind: 'receive' | 'adjust' | 'count' } | null>(null);
  const [editing, setEditing] = useState<StockItem | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const bump = useMutation({
    mutationFn: async ({ item, d }: { item: StockItem; d: number }) => ok(await api.POST('/branches/{id}/inventory/movements', { params: { path: { id: branchId } }, body: { ingredientId: item.id, kind: 'adjust', qty: d, reason: 'Quick adjust' } })),
    onSuccess: () => { setErr(null); onChanged(); },
    onError: setErr,
  });
  const step = (u: string) => (u === 'g' || u === 'ml' ? 100 : u === 'pcs' || u === 'pack' ? 5 : 1);
  return (
    <Panel title="Ingredients" right={manage ? <Button onClick={() => setAdding(true)}><Plus size={15} /> Add ingredient</Button> : undefined}>
      <ErrorNote error={err} />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead><tr className="text-left text-xs uppercase tracking-wider text-mute"><th className="py-2">Ingredient</th><th>Category</th><th>Stock</th><th>Level</th><th>Supplier</th><th>Cost</th>{manage && <th className="text-right">Adjust</th>}</tr></thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id} className="border-t border-line">
                <td className="py-2.5"><button type="button" className="font-medium hover:underline" onClick={() => manage && setEditing(i)}>{i.name}</button></td>
                <td className="text-mute">{i.category}</td>
                <td><b>{qty(i.onHand)}</b> <span className="text-xs text-mute">/ {qty(i.par)} {i.unit}</span></td>
                <td>
                  <span className="flex w-44 items-center gap-2">
                    <span className="h-1.5 flex-1 rounded-full bg-line"><span className={`block h-full rounded-full ${i.status === 'ok' ? 'bg-ok' : 'bg-bad'}`} style={{ width: `${Math.min(100, Math.max(0, i.levelPct ?? 0))}%` }} /></span>
                    <Badge tone={i.status === 'ok' ? 'ok' : 'bad'}>{i.status === 'ok' ? 'OK' : i.status === 'low' ? 'Low' : 'Out'}</Badge>
                  </span>
                </td>
                <td className="text-mute">{i.supplier?.name ?? '—'}</td>
                <td className="text-mute">{rs(i.costPerUnit)}/{i.unit}</td>
                {manage && (
                  <td className="text-right">
                    <span className="inline-flex items-center gap-1">
                      <button type="button" aria-label={`Decrease ${i.name}`} onClick={() => bump.mutate({ item: i, d: -step(i.unit) })} className="grid size-8 place-items-center rounded-full border border-line"><Minus size={13} /></button>
                      <button type="button" aria-label={`Increase ${i.name}`} onClick={() => bump.mutate({ item: i, d: step(i.unit) })} className="grid size-8 place-items-center rounded-full border border-line"><Plus size={13} /></button>
                      <Button tone="quiet" className="h-8 px-2 text-xs" onClick={() => setMoving({ item: i, kind: 'receive' })}>Receive</Button>
                      <Button tone="quiet" className="h-8 px-2 text-xs" onClick={() => setMoving({ item: i, kind: 'count' })}>Count</Button>
                    </span>
                  </td>
                )}
              </tr>
            ))}
            {items.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-mute">No ingredients yet. Add the ones you want to track.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-mute">Low means under 35% of the par level. When an item has a recipe (Recipes tab), its ingredients are taken off stock as orders are marked ready.</p>
      {adding && <IngredientModal onClose={() => setAdding(false)} onSaved={() => { setAdding(false); onChanged(); }} />}
      {editing && <IngredientModal item={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged(); }} />}
      {moving && <MoveModal {...moving} onClose={() => setMoving(null)} onSaved={() => { setMoving(null); onChanged(); }} />}
    </Panel>
  );
}

function IngredientModal({ item, onClose, onSaved }: { item?: StockItem; onClose: () => void; onSaved: () => void }) {
  const { branchId } = useSession();
  const suppliers = useQuery({ queryKey: ['suppliers'], queryFn: async () => ok(await api.GET('/admin/suppliers')) });
  const [v, setV] = useState({
    name: item?.name ?? '',
    category: (item?.category ?? 'Other') as (typeof CATEGORIES)[number],
    unit: (item?.unit ?? 'kg') as (typeof UNITS)[number],
    cost: item ? toRupeeText(item.costPerUnit) : '',
    supplierId: item?.supplier?.id ?? '',
    par: item ? String(item.par) : '',
    onHand: '',
  });
  const save = useMutation({
    mutationFn: async () => {
      const cost = toPaisa(v.cost || '0');
      if (cost === null) throw new Error('Enter the cost in rupees.');
      if (item) {
        await ok(await api.PATCH('/admin/ingredients/{id}', { params: { path: { id: item.id } }, body: { name: v.name.trim(), category: v.category, unit: v.unit, costPerUnit: cost, supplierId: v.supplierId || null } }));
        const par = num(v.par);
        if (par !== null && par !== item.par) await ok(await api.PUT('/branches/{id}/inventory/{ingredientId}/par', { params: { path: { id: branchId, ingredientId: item.id } }, body: { par } }));
        return;
      }
      await ok(await api.POST('/admin/ingredients', { body: { name: v.name.trim(), category: v.category, unit: v.unit, costPerUnit: cost, supplierId: v.supplierId || null, branchId, par: num(v.par) ?? 0, onHand: num(v.onHand) ?? 0 } }));
    },
    onSuccess: onSaved,
  });
  const retire = useMutation({ mutationFn: async () => ok(await api.PATCH('/admin/ingredients/{id}', { params: { path: { id: item!.id } }, body: { active: false } })), onSuccess: onSaved });
  return (
    <Modal open onClose={onClose} title={item ? item.name : 'Add ingredient'}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Name"><input className="input" value={v.name} maxLength={60} onChange={(e) => setV({ ...v, name: e.target.value })} required /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Category"><Select className="input" value={v.category} onChange={(e) => setV({ ...v, category: e.target.value as (typeof CATEGORIES)[number] })}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
          <Field label="Unit"><Select className="input" value={v.unit} onChange={(e) => setV({ ...v, unit: e.target.value as (typeof UNITS)[number] })}>{UNITS.map((u) => <option key={u}>{u}</option>)}</Select></Field>
          <Field label={`Cost per ${v.unit} (Rs.)`}><input className="input" inputMode="decimal" value={v.cost} onChange={(e) => setV({ ...v, cost: e.target.value })} /></Field>
          <Field label="Supplier"><Select className="input" value={v.supplierId} onChange={(e) => setV({ ...v, supplierId: e.target.value })}><option value="">None</option>{suppliers.data?.filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
          <Field label={`Par level (${v.unit})`} hint="How much you like to have in stock here."><input className="input" inputMode="decimal" value={v.par} onChange={(e) => setV({ ...v, par: e.target.value })} /></Field>
          {!item && <Field label={`In stock now (${v.unit})`}><input className="input" inputMode="decimal" value={v.onHand} onChange={(e) => setV({ ...v, onHand: e.target.value })} /></Field>}
        </div>
        <ErrorNote error={save.error ?? retire.error} />
        <div className="flex justify-between gap-2">
          {item ? <Button tone="quiet" className="text-bad" onClick={() => confirm(`Stop tracking ${item.name}?`) && retire.mutate()}><Trash2 size={14} /> Stop tracking</Button> : <span />}
          <span className="flex gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending} disabled={!v.name.trim()}>Save</Button></span>
        </div>
      </form>
    </Modal>
  );
}

function MoveModal({ item, kind, onClose, onSaved }: { item: StockItem; kind: 'receive' | 'adjust' | 'count'; onClose: () => void; onSaved: () => void }) {
  const { branchId } = useSession();
  const [v, setV] = useState(kind === 'count' ? String(item.onHand) : '');
  const [reason, setReason] = useState('');
  const save = useMutation({
    mutationFn: async () => {
      const q = num(v);
      if (q === null || (kind !== 'adjust' && q < 0)) throw new Error('Enter a quantity.');
      return ok(await api.POST('/branches/{id}/inventory/movements', { params: { path: { id: branchId } }, body: { ingredientId: item.id, kind, qty: q, ...(reason.trim() ? { reason: reason.trim() } : {}) } }));
    },
    onSuccess: onSaved,
  });
  return (
    <Modal open onClose={onClose} title={`${kind === 'receive' ? 'Receive' : 'Count'} · ${item.name}`} width="max-w-sm">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <p className="text-sm text-mute">In stock now: {qty(item.onHand)} {item.unit}</p>
        <Field label={kind === 'receive' ? `Quantity received (${item.unit})` : `Counted on the shelf (${item.unit})`}><input className="input" inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} autoFocus data-focus /></Field>
        <Field label="Note"><input className="input" value={reason} maxLength={120} onChange={(e) => setReason(e.target.value)} placeholder={kind === 'receive' ? 'Invoice number…' : 'Weekly count…'} /></Field>
        <ErrorNote error={save.error} />
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending}>Save</Button></div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------- Suppliers

function SuppliersTab({ manage }: { manage: boolean }) {
  const q = useQuery({ queryKey: ['suppliers'], queryFn: async () => ok(await api.GET('/admin/suppliers')) });
  const [editing, setEditing] = useState<Supplier | 'new' | null>(null);
  return (
    <>
      {manage && <div className="mb-4 flex justify-end"><Button onClick={() => setEditing('new')}><Plus size={15} /> Add supplier</Button></div>}
      <ErrorNote error={q.error} />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {q.data?.map((s) => (
          <button key={s.id} type="button" disabled={!manage} onClick={() => setEditing(s)} className={`card p-5 text-left ${s.active ? '' : 'opacity-60'}`}>
            <div className="flex items-start justify-between gap-2"><span className="serif text-lg">{s.name}</span>{!s.active && <Badge>Inactive</Badge>}</div>
            <p className="mt-1 text-xs text-mute">{s.ingredients.join(' · ') || 'No ingredients yet'}</p>
            <p className="mt-3 text-xs">Lead time <b>{s.leadDays} day{s.leadDays === 1 ? '' : 's'}</b> · On time <b>{s.onTimePct === null ? '—' : `${s.onTimePct}%`}</b>{s.ordersReceived ? ` of ${s.ordersReceived}` : ''}</p>
            {(s.contactName || s.phone) && <p className="mt-1 text-xs text-mute">{[s.contactName, s.phone].filter(Boolean).join(' · ')}</p>}
          </button>
        ))}
      </div>
      {q.data?.length === 0 && <Panel><p className="text-sm text-mute">No suppliers yet.</p></Panel>}
      {editing && <SupplierModal s={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function SupplierModal({ s, onClose }: { s: Supplier | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [v, setV] = useState({ name: s?.name ?? '', contactName: s?.contactName ?? '', phone: s?.phone ?? '', email: s?.email ?? '', leadDays: String(s?.leadDays ?? 2), notes: s?.notes ?? '', active: s?.active ?? true });
  const save = useMutation({
    mutationFn: async () => {
      const body = { name: v.name.trim(), contactName: v.contactName.trim() || null, phone: v.phone.trim() || null, email: v.email.trim() || null, leadDays: Math.max(0, Math.min(60, Number(v.leadDays) || 0)), notes: v.notes.trim() || null, active: v.active };
      return s ? ok(await api.PATCH('/admin/suppliers/{id}', { params: { path: { id: s.id } }, body })) : ok(await api.POST('/admin/suppliers', { body }));
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['suppliers'] }); onClose(); },
  });
  return (
    <Modal open onClose={onClose} title={s ? s.name : 'Add supplier'}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Name"><input className="input" value={v.name} maxLength={80} onChange={(e) => setV({ ...v, name: e.target.value })} required /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Contact person"><input className="input" value={v.contactName} maxLength={80} onChange={(e) => setV({ ...v, contactName: e.target.value })} /></Field>
          <Field label="Phone"><input className="input" value={v.phone} maxLength={20} onChange={(e) => setV({ ...v, phone: e.target.value })} /></Field>
          <Field label="Email"><input className="input" type="email" value={v.email} maxLength={120} onChange={(e) => setV({ ...v, email: e.target.value })} /></Field>
          <Field label="Lead time (days)"><input className="input" inputMode="numeric" value={v.leadDays} onChange={(e) => setV({ ...v, leadDays: e.target.value })} /></Field>
        </div>
        <Field label="Notes"><textarea className="input min-h-16" value={v.notes} maxLength={300} onChange={(e) => setV({ ...v, notes: e.target.value })} /></Field>
        {s && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} /> Active</label>}
        <ErrorNote error={save.error} />
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending} disabled={!v.name.trim()}>Save</Button></div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------- Purchase orders

const PO_TONE = { draft: 'mute', sent: 'warn', received: 'ok', cancelled: 'bad' } as const;

function PurchaseOrdersTab({ items, manage, onChanged }: { items: StockItem[]; manage: boolean; onChanged: () => void }) {
  const { branchId } = useSession();
  const q = useQuery({ queryKey: ['pos', branchId], queryFn: async () => ok(await api.GET('/branches/{id}/purchase-orders', { params: { path: { id: branchId } } })) });
  const [open, setOpen] = useState<PurchaseOrder | null>(null);
  const [creating, setCreating] = useState(false);
  return (
    <Panel title="Purchase orders" right={manage ? <Button onClick={() => setCreating(true)}><Plus size={15} /> New order</Button> : undefined}>
      <ErrorNote error={q.error} />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead><tr className="text-left text-xs uppercase tracking-wider text-mute"><th className="py-2">PO</th><th>Supplier</th><th>Items</th><th>Total</th><th>Status</th><th>Created</th></tr></thead>
          <tbody>
            {q.data?.map((p) => (
              <tr key={p.id} className="cursor-pointer border-t border-line hover:bg-line/30" onClick={() => setOpen(p)}>
                <td className="py-2.5 font-semibold">{p.number}</td>
                <td>{p.supplier}</td>
                <td className="max-w-72 truncate text-mute">{p.lines.map((l) => `${l.ingredient} ${qty(l.qty)} ${l.unit}`).join(', ')}</td>
                <td>{rs(p.total)}</td>
                <td><Badge tone={PO_TONE[p.status]}>{p.status[0]!.toUpperCase() + p.status.slice(1)}</Badge></td>
                <td className="text-mute">{when(p.createdAt)}</td>
              </tr>
            ))}
            {q.data?.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-mute">No purchase orders yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {open && <PoModal po={open} manage={manage} onClose={() => setOpen(null)} onChanged={() => { setOpen(null); onChanged(); }} />}
      {creating && <NewPo items={items} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); onChanged(); }} />}
    </Panel>
  );
}

function PoModal({ po, manage, onClose, onChanged }: { po: PurchaseOrder; manage: boolean; onClose: () => void; onChanged: () => void }) {
  const [got, setGot] = useState<Record<string, string>>(Object.fromEntries(po.lines.map((l) => [l.id, String(l.qty)])));
  const act = useMutation({
    mutationFn: async (action: 'send' | 'receive' | 'cancel') =>
      ok(await api.POST('/purchase-orders/{id}/action', { params: { path: { id: po.id } }, body: { action, ...(action === 'receive' ? { received: po.lines.map((l) => ({ lineId: l.id, qty: Math.max(0, num(got[l.id] ?? '') ?? 0) })) } : {}) } })),
    onSuccess: onChanged,
  });
  const open = po.status === 'draft' || po.status === 'sent';
  return (
    <Modal open onClose={onClose} title={`${po.number} · ${po.supplier}`}>
      <div className="space-y-3 text-sm">
        <p className="flex items-center gap-2"><Badge tone={PO_TONE[po.status]}>{po.status}</Badge><span className="text-mute">Created {when(po.createdAt)}{po.sentAt ? ` · sent ${when(po.sentAt)}` : ''}{po.receivedAt ? ` · received ${when(po.receivedAt)}` : ''}</span></p>
        {po.note && <p className="text-mute">{po.note}</p>}
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs text-mute"><th className="py-1">Item</th><th>Ordered</th><th>{open ? 'Arrived' : 'Received'}</th><th className="text-right">Cost</th></tr></thead>
          <tbody>
            {po.lines.map((l) => (
              <tr key={l.id} className="border-t border-line">
                <td className="py-2">{l.ingredient}</td>
                <td>{qty(l.qty)} {l.unit}</td>
                <td>{open && manage ? <input className="input h-8 w-24" inputMode="decimal" value={got[l.id]} onChange={(e) => setGot({ ...got, [l.id]: e.target.value })} aria-label={`${l.ingredient} arrived`} /> : l.receivedQty === null ? '—' : `${qty(l.receivedQty)} ${l.unit}`}</td>
                <td className="text-right">{rs(Math.round(l.qty * l.unitCost))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-right font-semibold">Total {rs(po.total)}</p>
        <ErrorNote error={act.error} />
        {manage && open && (
          <div className="flex flex-wrap justify-end gap-2">
            <Button tone="quiet" className="text-bad" onClick={() => confirm(`Cancel ${po.number}?`) && act.mutate('cancel')}><X size={14} /> Cancel order</Button>
            {po.status === 'draft' && <Button tone="ghost" busy={act.isPending} onClick={() => act.mutate('send')}><Send size={14} /> Mark sent</Button>}
            <Button busy={act.isPending} onClick={() => act.mutate('receive')}><PackageCheck size={14} /> Received: add to stock</Button>
          </div>
        )}
      </div>
    </Modal>
  );
}

function NewPo({ items, onClose, onSaved }: { items: StockItem[]; onClose: () => void; onSaved: () => void }) {
  const { branchId } = useSession();
  const suppliers = useQuery({ queryKey: ['suppliers'], queryFn: async () => ok(await api.GET('/admin/suppliers')) });
  const [supplierId, setSupplierId] = useState('');
  const [lines, setLines] = useState<{ ingredientId: string; qty: string }[]>([{ ingredientId: '', qty: '' }]);
  const mine = useMemo(() => items.filter((i) => !supplierId || i.supplier?.id === supplierId || !i.supplier), [items, supplierId]);
  const save = useMutation({
    mutationFn: async () => {
      const ls = lines.filter((l) => l.ingredientId).map((l) => ({ ingredientId: l.ingredientId, qty: num(l.qty) ?? 0 }));
      if (!ls.length || ls.some((l) => l.qty <= 0)) throw new Error('Add at least one item with a quantity.');
      return ok(await api.POST('/branches/{id}/purchase-orders', { params: { path: { id: branchId } }, body: { supplierId, lines: ls } }));
    },
    onSuccess: onSaved,
  });
  return (
    <Modal open onClose={onClose} title="New purchase order">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <Field label="Supplier"><Select className="input" value={supplierId} onChange={(e) => setSupplierId(e.target.value)} required><option value="">Choose…</option>{suppliers.data?.filter((s) => s.active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        {lines.map((l, i) => (
          <div key={i} className="grid grid-cols-[1fr_110px_auto] gap-2">
            <Select className="input" value={l.ingredientId} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, ingredientId: e.target.value } : x)))} aria-label="Ingredient"><option value="">Ingredient…</option>{mine.map((it) => <option key={it.id} value={it.id}>{it.name} ({it.unit})</option>)}</Select>
            <input className="input" inputMode="decimal" placeholder="Qty" value={l.qty} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} aria-label="Quantity" />
            <button type="button" aria-label="Remove line" className="grid size-10 place-items-center rounded-full border border-line" onClick={() => setLines(lines.filter((_, j) => j !== i))}><X size={14} /></button>
          </div>
        ))}
        <Button tone="quiet" onClick={() => setLines([...lines, { ingredientId: '', qty: '' }])}><Plus size={14} /> Add item</Button>
        <ErrorNote error={save.error} />
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit" busy={save.isPending} disabled={!supplierId}>Save draft</Button></div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------- Wastage

function WastageTab({ items, manage, onChanged }: { items: StockItem[]; manage: boolean; onChanged: () => void }) {
  const { branchId } = useSession();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['movements', branchId, 'waste'], queryFn: async () => ok(await api.GET('/branches/{id}/inventory/movements', { params: { path: { id: branchId }, query: { kind: 'waste', days: 7 } } })) });
  const [w, setW] = useState({ ingredientId: '', qty: '', reason: 'Expired', cost: '' });
  const it = items.find((i) => i.id === w.ingredientId);
  const save = useMutation({
    mutationFn: async () => {
      const qn = num(w.qty);
      if (!w.ingredientId || qn === null || qn <= 0) throw new Error('Pick an item and a quantity.');
      const cost = w.cost.trim() ? toPaisa(w.cost) : undefined;
      if (cost === null) throw new Error('Cost must be a rupee amount.');
      return ok(await api.POST('/branches/{id}/inventory/movements', { params: { path: { id: branchId } }, body: { ingredientId: w.ingredientId, kind: 'waste', qty: qn, reason: w.reason, ...(cost !== undefined ? { cost } : {}) } }));
    },
    onSuccess: () => { setW({ ...w, qty: '', cost: '' }); void qc.invalidateQueries({ queryKey: ['movements'] }); onChanged(); },
  });
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {manage && (
        <Panel title="Log wastage">
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
            <Field label="Item"><Select className="input" value={w.ingredientId} onChange={(e) => setW({ ...w, ingredientId: e.target.value })}><option value="">Choose…</option>{items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</Select></Field>
            <Field label={`Quantity${it ? ` (${it.unit})` : ''}`}><input className="input" inputMode="decimal" value={w.qty} onChange={(e) => setW({ ...w, qty: e.target.value })} /></Field>
            <Field label="Reason"><Select className="input" value={w.reason} onChange={(e) => setW({ ...w, reason: e.target.value })}>{WASTE_REASONS.map((r) => <option key={r}>{r}</option>)}</Select></Field>
            <Field label="Cost (Rs.)" hint={it && num(w.qty) ? `Leave empty to use ${rs(Math.round((num(w.qty) ?? 0) * it.costPerUnit))} from the ingredient cost.` : 'Optional.'}><input className="input" inputMode="decimal" value={w.cost} onChange={(e) => setW({ ...w, cost: e.target.value })} /></Field>
            <ErrorNote error={save.error} />
            <Button type="submit" className="w-full" busy={save.isPending}>Add entry</Button>
          </form>
        </Panel>
      )}
      <Panel title="Recent wastage" className={manage ? 'lg:col-span-2' : 'lg:col-span-3'}>
        <ErrorNote error={q.error} />
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs uppercase tracking-wider text-mute"><th className="py-2">Item</th><th>Qty</th><th>Reason</th><th>By</th><th>When</th><th className="text-right">Cost</th></tr></thead>
          <tbody>
            {q.data?.movements.map((m) => (
              <tr key={m.id} className="border-t border-line"><td className="py-2 font-medium">{m.ingredient}</td><td>{qty(Math.abs(m.qty))} {m.unit}</td><td>{m.reason}</td><td className="text-mute">{m.by ?? '—'}</td><td className="text-mute">{when(m.at)}</td><td className="text-right">{rs(m.cost)}</td></tr>
            ))}
            {q.data?.movements.length === 0 && <tr><td colSpan={6} className="py-6 text-center text-mute">Nothing wasted in the last 7 days.</td></tr>}
          </tbody>
        </table>
        <p className="mt-3 text-right text-sm font-bold">Last 7 days: {rs(q.data?.totalCost ?? 0)}</p>
      </Panel>
    </div>
  );
}

// ---------------------------------------------------------------- Recipes

function RecipesTab({ items, manage }: { items: StockItem[]; manage: boolean }) {
  const { branchId } = useSession();
  const qc = useQueryClient();
  const menu = useQuery({ queryKey: ['admin-menu', branchId], queryFn: async () => ok(await api.GET('/admin/menu', { params: { query: { branchId } } })) });
  const recipes = useQuery({ queryKey: ['recipes'], queryFn: async () => ok(await api.GET('/admin/recipes')) });
  const [pid, setPid] = useState('');
  const [search, setSearch] = useState('');
  const products = (menu.data?.products ?? []).filter((p) => p.name.toLowerCase().includes(search.trim().toLowerCase()));
  const r = recipes.data?.find((x) => x.productId === pid);
  const p = menu.data?.products.find((x) => x.id === pid);
  const [lines, setLines] = useState<{ ingredientId: string; qty: string }[] | null>(null);
  const shown = lines ?? r?.lines.map((l) => ({ ingredientId: l.ingredientId, qty: String(l.qty) })) ?? [];
  const save = useMutation({
    mutationFn: async () => ok(await api.PUT('/admin/recipes/{id}', { params: { path: { id: pid } }, body: { lines: shown.filter((l) => l.ingredientId && (num(l.qty) ?? 0) > 0).map((l) => ({ ingredientId: l.ingredientId, qty: num(l.qty)! })) } })),
    onSuccess: () => { setLines(null); void qc.invalidateQueries({ queryKey: ['recipes'] }); },
  });
  const cost = shown.reduce((s, l) => s + (num(l.qty) ?? 0) * (items.find((i) => i.id === l.ingredientId)?.costPerUnit ?? 0), 0);
  return (
    <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
      <Panel title="Items">
        <input className="input mb-3" placeholder="Search the menu" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search items" />
        <ul className="max-h-[60vh] space-y-1 overflow-auto">
          {products.map((x) => {
            const has = recipes.data?.some((y) => y.productId === x.id);
            return (
              <li key={x.id}><button type="button" onClick={() => { setPid(x.id); setLines(null); }} className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm ${pid === x.id ? 'bg-warn/15' : 'hover:bg-line/40'}`}>{x.name}{has && <Badge tone="ok">Recipe</Badge>}</button></li>
            );
          })}
        </ul>
      </Panel>
      <Panel title={p ? `${p.name} · ingredients per item` : 'Recipe'}>
        {!p ? (
          <p className="text-sm text-mute">Choose an item to set what one serving uses. Stock is taken off when an order is marked ready, and Analytics uses it to show margins.</p>
        ) : (
          <div className="space-y-2">
            {shown.map((l, i) => {
              const ing = items.find((x) => x.id === l.ingredientId);
              return (
                <div key={i} className="grid grid-cols-[1fr_120px_70px_auto] items-center gap-2">
                  <Select className="input" value={l.ingredientId} disabled={!manage} onChange={(e) => setLines(shown.map((x, j) => (j === i ? { ...x, ingredientId: e.target.value } : x)))} aria-label="Ingredient"><option value="">Ingredient…</option>{items.map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}</Select>
                  <input className="input" inputMode="decimal" value={l.qty} disabled={!manage} onChange={(e) => setLines(shown.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} aria-label="Quantity" />
                  <span className="text-xs text-mute">{ing?.unit}</span>
                  {manage && <button type="button" aria-label="Remove" className="grid size-9 place-items-center rounded-full border border-line" onClick={() => setLines(shown.filter((_, j) => j !== i))}><X size={14} /></button>}
                </div>
              );
            })}
            {manage && <Button tone="quiet" onClick={() => setLines([...shown, { ingredientId: '', qty: '' }])}><Plus size={14} /> Add ingredient</Button>}
            <div className="flex items-center justify-between border-t border-line pt-3 text-sm">
              <span>Ingredient cost per item: <b>{rs(Math.round(cost))}</b>{p.basePrice > 0 && <span className="text-mute"> · {Math.round(((p.basePrice - cost) / p.basePrice) * 100)}% margin at {rs(p.basePrice)}</span>}</span>
              {manage && <Button busy={save.isPending} disabled={lines === null} onClick={() => save.mutate()}>Save recipe</Button>}
            </div>
            <p className="text-xs text-mute">Use the amounts for the base size. Use small units if needed: 0.018 kg is 18 g.</p>
            <ErrorNote error={save.error} />
          </div>
        )}
      </Panel>
    </div>
  );
}
