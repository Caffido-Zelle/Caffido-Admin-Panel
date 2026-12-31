import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { Armchair, Banknote, Check, CreditCard, Minus, PauseCircle, Percent, Plus, Printer, Search, ShoppingBag, Tag, Trash2, X } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { CustomerBox, findCustomers, type Tagged } from '@/components/pos/CustomerBox';
import { Scanner } from '@/components/pos/Scanner';
import { ProductThumb } from '@/components/ProductThumb';
import { Button, ErrorNote, Field, Modal } from '@/components/ui';
import { api, API_URL, ApiFailure, idem, ok, type PosOrder, type PublicMenu } from '@/lib/api';
import { usePhoneScans } from '@/lib/live';
import { photoFor } from '@/lib/images';
import { rs, toPaisa, when } from '@/lib/format';
import { useSession } from '@/lib/session';

type Category = PublicMenu['categories'][number];
type Product = Category['products'][number];
type Deal = PublicMenu['deals'][number];
type Line =
  | { key: string; kind: 'product'; productId: string; optionIds: string[]; quantity: number; name: string; detail: string }
  | { key: string; kind: 'deal'; dealId: string; picks: string[]; large?: boolean[]; quantity: number; name: string; detail: string };

type NewLine = Line extends infer L ? (L extends Line ? Omit<L, 'key' | 'quantity'> : never) : never;
/** The order just placed, who it's for, and the Beans it earns. */
type Placed = { order: PosOrder; name: string | null; beans: number };
type Method = 'pickup' | 'dinein';

/** What was typed in the code box: a coupon, or the code on a customer's reward in the app. */
type Code = { code: string; reward: boolean };
const isCard = (code: string) => /^1\d{9}$/.test(code);
const codeBody = (c: Code | null) => (!c ? {} : c.reward ? { rewardCode: c.code } : { couponCode: c.code });
const codeError = (e: ApiFailure) => /^(coupon|voucher)_/.test(e.code);

/** Orders put on hold at this counter (this device only), e.g. a table still deciding. */
type Held = { id: string; at: string; label: string; lines: Line[]; method: Method; phone?: string; customer?: Tagged | null };
const heldKey = (branchId: string) => `caffido-pos-held:${branchId}`;
const readHeld = (branchId: string): Held[] => {
  try {
    const v = JSON.parse(localStorage.getItem(heldKey(branchId)) ?? '[]') as unknown;
    return Array.isArray(v) ? (v as Held[]).slice(0, 10) : [];
  } catch {
    return [];
  }
};
const writeHeld = (branchId: string, list: Held[]) => {
  try {
    localStorage.setItem(heldKey(branchId), JSON.stringify(list.slice(0, 10)));
  } catch {
    /* storage full or blocked: holding is a convenience only */
  }
};

/** A tint for each picture, matched to what's in the cup. Mixed with the theme in CSS, so it works in dark mode too. */
const TINTS: [RegExp, string][] = [
  [/mango|honey|pina|lemon|peach|passion|pancake/, 'honey'],
  [/matcha/, 'matcha'],
  [/straw|berry|cherry/, 'berry'],
  [/blue|vanilla-?ice|ice-cream/, 'sky'],
  [/choc|mocha|brownie|oreo|cookie|kitkat|cadbury/, 'cocoa'],
  [/wrap|pita|bagel|sandwich|club/, 'sage'],
  [/lotus|caramel|croissant|biscoff|frappe/, 'caramel'],
];
const tintOf = (slug: string, category: string) => TINTS.find(([r]) => r.test(slug))?.[1] ?? TINTS.find(([r]) => r.test(category))?.[1] ?? 'latte';

export function PosPage() {
  const { branchId } = useSession();
  const menu = useQuery({
    queryKey: ['public-menu', branchId],
    enabled: !!branchId,
    refetchInterval: 5 * 60_000,
    queryFn: async () => ok(await api.GET('/menu', { params: { query: { branchId, channel: 'counter' } } })),
  });
  const counter = useQuery({ queryKey: ['receipt-info', branchId], enabled: !!branchId, queryFn: async () => ok(await api.GET('/branches/{id}/receipt-info', { params: { path: { id: branchId } } })) });
  const [cat, setCat] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [method, setMethod] = useState<Method>('dinein');
  const [payment, setPayment] = useState<'cash' | 'card_counter'>('cash');
  const [customer, setCustomer] = useState<Tagged | null>(null);
  const [scanning, setScanning] = useState(false);
  const [couponInput, setCouponInput] = useState('');
  const [coupon, setCoupon] = useState<Code | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [picking, setPicking] = useState<Product | null>(null);
  const [dealPick, setDealPick] = useState<Deal | null>(null);
  const [held, setHeld] = useState<Held[]>(() => readHeld(branchId));
  const [asking, setAsking] = useState<'hold' | 'held' | 'cash' | 'cart' | null>(null);
  const [receipt, setReceipt] = useState<Placed | null>(null);
  const [showReceipt, setShowReceipt] = useState(false);
  const key = useRef(idem());
  const find = useRef<HTMLInputElement>(null);

  const cats = useMemo(() => (menu.data?.categories ?? []).filter((c) => c.products.length), [menu.data]);
  const deals = menu.data?.deals ?? [];
  // The empty order's picture from Settings, or one of the café's own photos.
  const own = counter.data?.emptyOrderImageUrl ?? cats.flatMap((c) => c.products).find((p) => p.imageUrl)?.imageUrl;
  const byId = useMemo(() => new Map(cats.flatMap((c) => c.products.map((p) => [p.id, { p, c }] as const))), [cats]);
  const term = q.trim().toLowerCase();
  const results = useMemo(() => (term ? cats.flatMap((c) => c.products.filter((p) => term.split(/\s+/).every((w) => `${p.name} ${c.name}`.toLowerCase().includes(w))).map((p) => ({ p, c }))) : null), [term, cats]);
  const shown = cats.find((c) => c.id === cat) ?? cats[0];
  const onDeals = !term && cat === 'deals';
  const items = results ?? (shown?.products.map((p) => ({ p, c: shown })) ?? []);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of lines) { const id = l.kind === 'product' ? l.productId : l.dealId; m.set(id, (m.get(id) ?? 0) + l.quantity); }
    return m;
  }, [lines]);

  const apiLines = useMemo(
    () => lines.map((l) => (l.kind === 'product' ? { productId: l.productId, quantity: l.quantity, optionIds: l.optionIds } : { dealId: l.dealId, quantity: l.quantity, picks: l.picks, ...(l.large?.some(Boolean) ? { large: l.large } : {}) })),
    [lines],
  );
  const quote = useQuery({
    queryKey: ['pos-quote', branchId, method, apiLines, coupon],
    enabled: apiLines.length > 0,
    retry: false,
    placeholderData: keepPreviousData, // Totals stay on screen while the next price arrives.
    queryFn: async () => ok(await api.POST('/pos/quote', { body: { branchId, method, lines: apiLines, ...codeBody(coupon) } })),
  });
  const priced = lines.length > 0 && quote.data && !quote.isPlaceholderData ? quote.data : null;
  // Checks a code against the cart before using it; a code that stops applying (cart changed) shows why.
  const applyCoupon = useMutation({
    mutationFn: async (code: string): Promise<Code> => {
      const check = async (c: Code) => { ok(await api.POST('/pos/quote', { body: { branchId, method, lines: apiLines, ...codeBody(c) } })); return c; };
      // Reward codes always have ten characters. A coupon can too, so an unknown one is tried as a coupon.
      const plain = code.replace(/-/g, '');
      if (/^[A-Z0-9]{10}$/.test(plain)) {
        try { return await check({ code: plain, reward: true }); } catch (e) { if (!(e instanceof ApiFailure && e.code === 'voucher_unknown')) throw e; }
      }
      return check({ code, reward: false });
    },
    onSuccess: (code) => { setCouponError(null); setCoupon(code); },
    onError: (e) => setCouponError(e.message),
  });
  const [addingLater, setAddingLater] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  // The customer opened their app only after paying: the order just placed gets them, and their Beans.
  const tagLater = useMutation({
    mutationFn: async (id: string) => ok(await api.POST('/pos/orders/{id}/customer', { params: { path: { id: receipt!.order.id } }, body: { customerId: id } })),
    onSuccess: (r) => { setAddingLater(false); setReceipt((cur) => cur && { ...cur, name: r.name }); },
  });
  const choose = (t: Tagged | null) => {
    setScanError(null);
    if (t?.id && addingLater) tagLater.mutate(t.id);
    else setCustomer(t);
  };
  /** Any code, scanned here, scanned with the phone or typed: a customer's card, a reward or a coupon. */
  const onCode = (code: string) => {
    setScanError(null);
    setCouponInput('');
    if (isCard(code)) {
      findCustomers(branchId, code).then(([c]) => (c?.id ? choose({ id: c.id, c }) : setScanError('We don’t know this card. Ask them to open it again in the app.')), (e: unknown) => setScanError(e instanceof ApiFailure ? e.message : 'Couldn’t look up the card. Try again.'));
    } else if (lines.length) applyCoupon.mutate(code);
    else setCoupon({ code, reward: true });
  };
  usePhoneScans(branchId, onCode);
  const reward = quote.data?.reward;
  const mismatch = reward && customer?.id && customer.id !== reward.customerId ? `This reward belongs to ${reward.customerName}. Remove the reward or change the customer.` : null;
  const owner = (customer?.id ? customer.c.name : reward?.customerName)?.split(' ')[0] ?? null;
  const couponProblem = coupon && quote.error instanceof ApiFailure && codeError(quote.error) ? quote.error.message : null;
  useEffect(() => {
    key.current = idem();
  }, [apiLines, method, payment, customer, coupon]);
  // "/" jumps to search, as on many tills.
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      e.preventDefault();
      find.current?.focus();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);

  const add = (l: NewLine) => {
    const k = l.kind === 'product' ? `p:${l.productId}:${[...l.optionIds].sort()}` : `d:${l.dealId}:${l.picks}:${l.large ?? ''}`;
    if (!lines.length) { setReceipt(null); setAddingLater(false); }
    setLines((cur) => (cur.some((x) => x.key === k) ? cur.map((x) => (x.key === k ? { ...x, quantity: Math.min(50, x.quantity + 1) } : x)) : [...cur, { ...l, key: k, quantity: 1 } as Line]));
  };
  const setQty = (k: string, n: number) => setLines((cur) => (n <= 0 ? cur.filter((x) => x.key !== k) : cur.map((x) => (x.key === k ? { ...x, quantity: Math.min(50, n) } : x))));
  const clear = () => { setLines([]); setCustomer(null); setCoupon(null); setCouponInput(''); setCouponError(null); };

  const place = useMutation({
    mutationFn: async () =>
      ok(
        await api.POST('/pos/orders', {
          params: { header: { 'Idempotency-Key': key.current } },
          body: { branchId, method, payment, lines: apiLines, ...(!customer ? {} : customer.id === null ? { customerPhone: customer.phone } : { customerId: customer.id }), ...codeBody(coupon) },
        }),
      ),
    onSuccess: (order) => { setReceipt({ order, name: customer?.id ? customer.c.name : (quote.data?.reward?.customerName ?? null), beans: quote.data?.beansToEarn ?? 0 }); setAsking(null); clear(); key.current = idem(); },
  });
  const charge = () => (payment === 'cash' && (quote.data?.total ?? 0) > 0 ? setAsking('cash') : place.mutate());

  const saveHeld = (list: Held[]) => { setHeld(list); writeHeld(branchId, list); };
  const hold = (label: string) => {
    saveHeld([{ id: crypto.randomUUID(), at: new Date().toISOString(), label: label.trim() || `Order ${held.length + 1}`, lines, method, customer }, ...held]);
    clear();
    setAsking(null);
  };
  const resume = (h: Held) => {
    // The order on screen is not lost: it takes the held one's place.
    const rest = held.filter((x) => x.id !== h.id);
    saveHeld(lines.length ? [{ id: crypto.randomUUID(), at: new Date().toISOString(), label: `Order ${rest.length + 1}`, lines, method, customer }, ...rest] : rest);
    setLines(h.lines);
    setMethod(h.method);
    setCustomer(h.customer ?? (h.phone ? { id: null, phone: h.phone, c: null } : null));
    setCoupon(null);
    setAsking(null);
  };

  const tap = (p: Product) => {
    if (!p.available) return;
    if (p.optionGroups.some((g) => g.options.length > 0)) setPicking(p);
    else add({ kind: 'product', productId: p.id, optionIds: [], name: p.name, detail: '' });
  };
  const count = lines.reduce((n, l) => n + l.quantity, 0);

  const cart = (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="pos-top p-4 pb-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="serif text-2xl">{lines.length ? 'This order' : 'New order'}</h2>
          <div className="flex gap-1.5">
            {held.length > 0 && <button type="button" onClick={() => setAsking('held')} className="h-9 rounded-full bg-white/15 px-3.5 text-xs font-semibold transition hover:bg-white/25">{held.length} on hold</button>}
            <button type="button" disabled={!lines.length} onClick={() => setAsking('hold')} title="Hold this order" aria-label="Hold this order" className="grid size-9 place-items-center rounded-full bg-white/15 transition hover:bg-white/25 disabled:opacity-35"><PauseCircle size={17} /></button>
            <button type="button" disabled={!lines.length} onClick={clear} title="Clear" aria-label="Clear the order" className="grid size-9 place-items-center rounded-full bg-white/15 transition hover:bg-white/25 disabled:opacity-35"><Trash2 size={16} /></button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-1 rounded-2xl bg-black/25 p-1" role="radiogroup" aria-label="Order type">
          {([['dinein', 'Dine-in', Armchair], ['pickup', 'Takeaway', ShoppingBag]] as const).map(([k, l, Icon]) => (
            <button key={k} type="button" role="radio" aria-checked={method === k} onClick={() => setMethod(k)} className={`flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition ${method === k ? 'bg-[#fbf3e6] text-[#3b2115] shadow' : 'text-white/75 hover:text-white'}`}><Icon size={17} /> {l}</button>
          ))}
        </div>
        <div className="mt-3">
          {addingLater && receipt && <p className="mb-2 text-xs font-semibold">Customer for {receipt.order.number}</p>}
          <CustomerBox dark branchId={branchId} value={customer} onChange={choose} onScan={() => setScanning(true)} onCode={onCode} />
          {coupon && !lines.length && <p className="mt-2 flex items-center gap-2 rounded-xl bg-white/15 px-3 py-2 text-xs font-semibold"><Tag size={14} /><span className="flex-1">Reward {coupon.code} is ready. Add the items.</span><button type="button" aria-label="Remove the reward" onClick={() => setCoupon(null)}><X size={14} /></button></p>}
          {scanError && <p role="alert" className="mt-2 rounded-xl bg-white/15 px-3 py-2 text-xs font-semibold">{scanError}</p>}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4">
        {lines.length === 0 ? (
          receipt ? (
            <div role="status" className="grid h-full min-h-60 place-items-center py-8 text-center">
              <div>
                <span className="pos-pop mx-auto grid size-16 place-items-center rounded-full bg-ok text-white"><Check size={32} strokeWidth={3} /></span>
                <p className="serif mt-4 text-2xl">{receipt.order.number}</p>
                <p className="mt-1 text-sm text-mute">Sent to the kitchen · {rs(receipt.order.total)}</p>
                {receipt.beans > 0 && <p className="mx-auto mt-3 max-w-64 text-sm font-semibold text-caramel">{receipt.name ? `${receipt.name} gets ${receipt.beans} Beans when the order is finished.` : addingLater ? `Find or scan the customer above to give them ${receipt.beans} Beans.` : `No customer on this order, so no Beans were given.`}</p>}
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                {receipt.beans > 0 && !receipt.name && <Button tone={addingLater ? 'ghost' : 'primary'} onClick={() => { setCustomer(null); setAddingLater(!addingLater); }}>{addingLater ? 'Not now' : 'Add the customer'}</Button>}
                <ErrorNote error={tagLater.error} />
                <Button tone="ghost" onClick={() => setShowReceipt(true)}><Printer size={16} /> Print receipt</Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid h-full min-h-60 place-items-center py-8 text-center">
              <div>{own ? <img src={`${API_URL}${own}`} alt="" className="mx-auto size-32 rounded-[28px] object-cover" /> : <span className="mx-auto grid size-24 place-items-center rounded-full bg-sunk text-caramel"><ShoppingBag size={36} /></span>}<p className="mt-4 text-sm text-mute">Tap a photo to start the order.</p></div>
            </div>
          )
        ) : (
          <ul className="divide-y divide-line py-1">
            {lines.map((l, i) => {
              const hit = l.kind === 'product' ? byId.get(l.productId) : undefined;
              const deal = l.kind === 'deal' ? deals.find((d) => d.id === l.dealId) : undefined;
              return (
                <li key={l.key} className="pos-line flex items-center gap-3 py-3">
                  {deal ? <DealPhoto d={deal} byId={byId} className="size-14 rounded-2xl" /> : <Photo slug={hit?.p.slug ?? ''} imageKey={hit?.p.imageKey ?? null} imageUrl={hit?.p.imageUrl ?? null} category={hit?.c.key ?? ''} name={l.name} className="size-14 rounded-2xl" />}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold leading-snug">{l.name}</p>
                    {l.detail && <p className="mt-0.5 line-clamp-2 text-xs text-mute">{l.detail}</p>}
                    <p className="mt-1 text-sm font-semibold tabular-nums text-caramel">{priced?.lines[i] ? rs(priced.lines[i].lineTotal) : '…'}</p>
                  </div>
                  <div className="flex items-center rounded-full bg-sunk p-0.5">
                    <button type="button" className="grid size-9 place-items-center rounded-full transition hover:bg-panel" onClick={() => setQty(l.key, l.quantity - 1)} aria-label={l.quantity === 1 ? `Remove ${l.name}` : `One less ${l.name}`}>{l.quantity === 1 ? <Trash2 size={15} className="text-bad" /> : <Minus size={15} />}</button>
                    <span className="w-6 text-center text-sm font-bold tabular-nums">{l.quantity}</span>
                    <button type="button" className="grid size-9 place-items-center rounded-full transition hover:bg-panel" onClick={() => setQty(l.key, l.quantity + 1)} aria-label={`One more ${l.name}`}><Plus size={15} /></button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {lines.length > 0 && (
        <div className="border-t border-line bg-panel p-4">
          <div className="grid gap-2">
            {coupon ? (
              <button type="button" onClick={() => { setCoupon(null); setCouponInput(''); }} className="flex h-10 items-center gap-2 rounded-xl bg-ok/15 px-3 text-sm font-semibold text-ok"><Tag size={15} /><span className="flex-1 truncate text-left font-mono">{coupon.code}</span><X size={15} aria-label="Remove code" /></button>
            ) : (
              <form className="relative" onSubmit={(e) => { e.preventDefault(); const c = couponInput.replace(/\s+/g, '').toUpperCase(); if (c) onCode(c); }}>
                <input className="input !pr-11 font-mono uppercase placeholder:font-sans placeholder:normal-case" placeholder="Coupon or reward code" maxLength={24} value={couponInput} onChange={(e) => { setCouponInput(e.target.value); setCouponError(null); }} aria-label="Coupon or reward code" />
                <button type="submit" disabled={!couponInput.trim() || applyCoupon.isPending} aria-label="Use code" className="absolute right-1 top-1 grid size-8 place-items-center rounded-lg bg-acc text-onacc disabled:bg-sunk disabled:text-mute"><Percent size={15} /></button>
              </form>
            )}
          </div>
          {(mismatch ?? couponProblem ?? couponError) && <p role="alert" className="mt-2 text-xs text-bad">{mismatch ?? couponProblem ?? couponError}</p>}
          <div className="mt-2"><ErrorNote error={quote.error instanceof ApiFailure && codeError(quote.error) ? null : (quote.error ?? place.error)} /></div>
          {quote.data && (
            <dl className={`mt-3 space-y-1 text-sm tabular-nums transition-opacity ${priced ? '' : 'opacity-50'}`}>
              <div className="flex justify-between"><dt className="text-mute">Subtotal</dt><dd>{rs(quote.data.subtotal)}</dd></div>
              {quote.data.discount > 0 && <div className="flex justify-between font-semibold text-ok"><dt className="truncate pr-3">{quote.data.reward?.title ?? quote.data.coupon?.code ?? 'Discount'}</dt><dd>−{rs(quote.data.discount)}</dd></div>}
              <div className="flex justify-between"><dt className="text-mute">Sales tax</dt><dd>{rs(quote.data.tax)}</dd></div>
              {quote.data.beansToEarn > 0 && <div className={`flex justify-between ${owner ? 'font-semibold text-caramel' : 'text-mute'}`}><dt className="truncate pr-3">{owner ? `Beans for ${owner}` : 'Add the customer to give Beans'}</dt><dd>+{quote.data.beansToEarn}</dd></div>}
              <div className="flex items-baseline justify-between pt-1"><dt className="font-semibold">Total</dt><dd className="serif text-[28px] leading-none">{rs(quote.data.total)}</dd></div>
            </dl>
          )}
          <div className="mt-4 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Payment">
            {([['cash', 'Cash', Banknote], ['card_counter', 'Card', CreditCard]] as const).map(([k, l, Icon]) => (
              <button key={k} type="button" role="radio" aria-checked={payment === k} onClick={() => setPayment(k)} className={`flex h-12 items-center justify-center gap-2 rounded-2xl border-2 text-sm font-semibold transition ${payment === k ? 'border-acc bg-acc/10 text-acc' : 'border-line text-mute hover:text-ink'}`}><Icon size={18} /> {l}</button>
            ))}
          </div>
          <button type="button" disabled={!priced || !!mismatch || place.isPending} onClick={charge} className="pos-charge mt-3 flex h-15 w-full items-center justify-between rounded-2xl px-6 text-lg font-bold transition disabled:opacity-60">
            <span>{place.isPending ? 'Placing…' : 'Charge'}</span><span className="tabular-nums">{quote.data ? rs(quote.data.total) : ''}</span>
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_400px]">
      <div className="min-w-0 max-lg:pb-24">
        <div className="mb-5 flex flex-wrap items-center gap-4">
          <h1 className="serif text-[30px] leading-tight">Point of sale</h1>
          <label className="relative ml-auto w-full sm:w-80">
            <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-mute" />
            <input ref={find} className="input !h-12 !rounded-full !pl-11 !pr-11" placeholder="Search the menu" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setQ(''); if (e.key === 'Enter' && items[0] && term) tap(items[0].p); }} aria-label="Search the menu" />
            {q && <button type="button" aria-label="Clear search" onClick={() => setQ('')} className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full hover:bg-sunk"><X size={16} /></button>}
          </label>
        </div>

        <ErrorNote error={menu.error} />
        {!term && (
          <div className="pos-rail -mx-1 mb-6 flex gap-2.5 overflow-x-auto px-1 pb-2 pt-1" role="tablist" aria-label="Menu categories">
            {deals.length > 0 && <Rail on={onDeals} label="Deals" onClick={() => setCat('deals')}><span className="pos-tile tint-caramel grid size-full place-items-center"><Percent size={26} className="text-acc" /></span></Rail>}
            {cats.map((c) => {
              const face = c.products.find((p) => p.imageUrl) ?? c.products.find((p) => photoFor(p.slug, p.imageKey)) ?? c.products[0]!;
              return <Rail key={c.id} on={!onDeals && shown?.id === c.id} label={c.name} onClick={() => setCat(c.id)}><Photo slug={face.slug} imageKey={face.imageKey} imageUrl={c.imageUrl ?? face.imageUrl} category={c.key} name="" className="size-full" /></Rail>;
            })}
          </div>
        )}
        {menu.isPending && <div className="grid grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-4 xl:grid-cols-[repeat(auto-fill,minmax(190px,1fr))]">{Array.from({ length: 8 }, (_, i) => <div key={i} className="aspect-[4/5] animate-pulse rounded-[26px] bg-sunk" />)}</div>}

        {!menu.isPending && (
          <div className="mb-4 flex items-baseline justify-between"><h2 className="serif text-xl">{term ? `Results for “${q.trim()}”` : onDeals ? 'Deals' : shown?.name}</h2><span className="text-sm text-mute">{onDeals ? deals.length : items.length} item{(onDeals ? deals.length : items.length) === 1 ? '' : 's'}</span></div>
        )}
        <div key={term ? 'search' : (cat ?? 'first')} className="pos-grid grid grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-4 xl:grid-cols-[repeat(auto-fill,minmax(190px,1fr))]">
          {onDeals
            ? deals.map((d) => <Card key={d.id} name={d.name} price={rs(d.price)} note={d.window ? `${d.window.start} – ${d.window.end}` : undefined} off={!d.availableNow} offLabel="Not now" count={counts.get(d.id) ?? 0} onClick={() => setDealPick(d)} photo={<DealPhoto d={d} byId={byId} className="size-full" />} />)
            : items.map(({ p, c }) => <Card key={p.id} name={p.name} price={rs(p.basePrice)} off={!p.available} offLabel="Sold out" count={counts.get(p.id) ?? 0} onClick={() => tap(p)} photo={<Photo slug={p.slug} imageKey={p.imageKey} imageUrl={p.imageUrl} category={c.key} name={p.name} className="size-full" />} />)}
        </div>
        {term && items.length === 0 && <p className="py-16 text-center text-sm text-mute">Nothing on the menu matches “{q.trim()}”.</p>}
      </div>

      <aside className="sticky top-0 hidden h-[calc(100dvh-4rem)] flex-col overflow-hidden rounded-[28px] border border-line bg-panel shadow-soft lg:flex">{cart}</aside>
      {/* On small screens the order opens from a bar at the bottom. */}
      <button type="button" onClick={() => setAsking('cart')} className="pos-charge fixed inset-x-4 bottom-4 z-20 flex h-15 items-center justify-between rounded-2xl px-6 font-bold shadow-xl lg:hidden"><span>{count ? `${count} item${count === 1 ? '' : 's'}` : receipt ? `${receipt.order.number} sent` : 'New order'}</span><span>{count && quote.data ? rs(quote.data.total) : 'View order'}</span></button>
      {asking === 'cart' && <Modal open onClose={() => setAsking(null)} title="Order" width="max-w-md"><div className="-mx-2 flex h-[70dvh] flex-col overflow-hidden rounded-[22px] border border-line">{cart}</div></Modal>}

      {asking === 'hold' && <HoldDialog onClose={() => setAsking(null)} onHold={hold} />}
      {asking === 'held' && (
        <Modal open onClose={() => setAsking(null)} title="Orders on hold" width="max-w-md">
          <p className="mb-3 text-xs text-mute">Kept on this counter only. Prices are checked again when you charge.</p>
          <ul className="divide-y divide-line">
            {held.map((h) => (
              <li key={h.id} className="flex items-center gap-3 py-3 text-sm">
                <span className="flex-1"><b className="block">{h.label}</b><span className="text-xs text-mute">{h.lines.reduce((n, l) => n + l.quantity, 0)} items · {when(h.at)}</span></span>
                <Button className="!h-9" onClick={() => resume(h)}>Continue</Button>
                <button type="button" aria-label={`Discard ${h.label}`} className="grid size-9 place-items-center rounded-full border border-line hover:border-bad hover:text-bad" onClick={() => saveHeld(held.filter((x) => x.id !== h.id))}><Trash2 size={14} /></button>
              </li>
            ))}
            {held.length === 0 && <li className="py-6 text-center text-sm text-mute">Nothing on hold.</li>}
          </ul>
        </Modal>
      )}
      {asking === 'cash' && quote.data && <CashDialog total={quote.data.total} busy={place.isPending} error={place.error} onClose={() => setAsking(null)} onDone={() => place.mutate()} />}
      {scanning && <Scanner onClose={() => setScanning(false)} onCode={(c) => { setScanning(false); onCode(c); }} />}
      {showReceipt && receipt && <Receipt order={receipt.order} onClose={() => setShowReceipt(false)} />}
      {picking && <OptionPicker product={picking} category={byId.get(picking.id)?.c.key ?? ''} method={method} onClose={() => setPicking(null)} onAdd={(optionIds, detail) => { add({ kind: 'product', productId: picking.id, optionIds, name: picking.name, detail }); setPicking(null); }} />}
      {dealPick && <DealPicker deal={dealPick} byId={byId} onClose={() => setDealPick(null)} onAdd={(picks, large, detail) => { add({ kind: 'deal', dealId: dealPick.id, picks, large, name: dealPick.name, detail }); setDealPick(null); }} />}
    </div>
  );
}

// ---------------------------------------------------------------- pictures and cards

function Photo({ slug, imageKey, imageUrl, category, name, className }: { slug: string; imageKey: string | null; imageUrl: string | null; category: string; name: string; className: string }) {
  if (imageUrl) return <img src={`${API_URL}${imageUrl}`} alt={name} loading="lazy" className={`shrink-0 object-cover ${className}`} />;
  const src = photoFor(slug, imageKey);
  return (
    <span className={`pos-tile tint-${tintOf(slug, category)} grid shrink-0 place-items-center overflow-hidden ${className}`}>
      {src ? <img src={src} alt={name} loading="lazy" className="pos-photo size-full object-contain p-[7%]" /> : <ProductThumb slug="" imageKey={null} imageUrl={null} categoryKey={category} name={name} className="pos-icon size-full !bg-transparent" />}
    </span>
  );
}

type Index = Map<string, { p: Product; c: Category }>;
/** The deal's own photo, or its first two items side by side. */
function DealPhoto({ d, byId, className }: { d: Deal; byId: Index; className: string }) {
  if (d.imageUrl) return <img src={`${API_URL}${d.imageUrl}`} alt={d.name} loading="lazy" className={`shrink-0 object-cover ${className}`} />;
  const faces = d.slots.flatMap((s) => { const hits = s.products.map((x) => byId.get(x.id)).filter((h) => h !== undefined); const hit = hits.find((h) => h.p.imageUrl) ?? hits[0]; return hit ? [hit] : []; }).slice(0, 2);
  return (
    <span className={`flex shrink-0 overflow-hidden ${className}`}>
      {faces.map(({ p, c }, i) => <Photo key={i} slug={p.slug} imageKey={p.imageKey} imageUrl={p.imageUrl} category={c.key} name={i ? '' : d.name} className="h-full min-w-0 flex-1" />)}
      {faces.length === 0 && <span className="pos-tile tint-caramel grid size-full place-items-center"><Percent /></span>}
    </span>
  );
}

function Rail({ on, label, onClick, children }: { on: boolean; label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" role="tab" aria-selected={on} onClick={onClick} className="group w-[84px] shrink-0 text-center">
      <span className={`mx-auto block size-[72px] overflow-hidden rounded-[24px] transition duration-200 ${on ? 'ring-[3px] ring-acc ring-offset-2 ring-offset-bg' : 'group-hover:-translate-y-0.5'}`}>{children}</span>
      <span className={`mt-2 line-clamp-2 block text-xs leading-tight ${on ? 'font-bold text-acc' : 'font-medium text-mute group-hover:text-ink'}`}>{label}</span>
    </button>
  );
}

function Card({ name, price, note, off, offLabel, count, photo, onClick }: { name: string; price: string; note?: string; off: boolean; offLabel: string; count: number; photo: ReactNode; onClick: () => void }) {
  return (
    <button type="button" disabled={off} onClick={onClick} className={`pos-card group relative flex flex-col overflow-hidden rounded-[26px] border bg-panel text-left ${count ? 'border-acc ring-1 ring-acc' : 'border-line'} disabled:cursor-not-allowed`}>
      <span className={`relative block aspect-[5/4] w-full overflow-hidden ${off ? 'opacity-45 grayscale' : ''}`}>{photo}</span>
      {count > 0 && <span className="pos-pop absolute left-3 top-3 grid h-8 min-w-8 place-items-center rounded-full bg-acc px-2 text-sm font-bold tabular-nums text-onacc shadow-lg">{count}</span>}
      {off && <span className="absolute left-3 top-3 rounded-full bg-ink px-3 py-1 text-xs font-semibold text-bg">{offLabel}</span>}
      <span className="flex flex-1 items-end gap-2 p-4 pt-3">
        <span className="min-w-0 flex-1 self-start">
          <span className="block text-[15px] font-semibold leading-snug">{name}</span>
          <span className="mt-1 block text-sm font-semibold tabular-nums text-caramel">{price}</span>
          {note && <span className="mt-0.5 block text-xs text-mute">{note}</span>}
        </span>
        {!off && <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sunk text-acc transition group-hover:bg-acc group-hover:text-onacc"><Plus size={18} /></span>}
      </span>
    </button>
  );
}

// ---------------------------------------------------------------- dialogs

function HoldDialog({ onClose, onHold }: { onClose: () => void; onHold: (label: string) => void }) {
  const [label, setLabel] = useState('');
  return (
    <Modal open onClose={onClose} title="Hold this order" width="max-w-sm">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); onHold(label); }}>
        <Field label="Name or table (optional)"><input autoFocus className="input" maxLength={30} placeholder="Table 4" value={label} onChange={(e) => setLabel(e.target.value)} /></Field>
        <div className="flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Cancel</Button><Button type="submit">Hold</Button></div>
      </form>
    </Modal>
  );
}

/** Works out the change. What the customer handed over is not stored; the order records the total. */
function CashDialog({ total, busy, error, onClose, onDone }: { total: number; busy: boolean; error: unknown; onClose: () => void; onDone: () => void }) {
  const [text, setText] = useState('');
  const given = text.trim() ? toPaisa(text) : total;
  const quick = [...new Set([total, ...[10_000, 50_000, 100_000, 500_000].map((n) => Math.ceil(total / n) * n)])].sort((a, b) => a - b).slice(0, 5);
  const short = given === null || given < total;
  return (
    <Modal open onClose={onClose} title="Cash" width="max-w-md">
      <form onSubmit={(e) => { e.preventDefault(); if (!short && !busy) onDone(); }}>
        <div className="flex items-baseline justify-between"><span className="text-mute">To pay</span><span className="serif text-4xl">{rs(total)}</span></div>
        <p className="mb-2 mt-5 text-sm font-medium">Customer gives</p>
        <div className="flex flex-wrap gap-2">
          {quick.map((n) => <button key={n} type="button" aria-pressed={given === n} onClick={() => setText(n === total ? '' : String(n / 100))} className={`h-12 rounded-2xl border-2 px-4 font-semibold tabular-nums transition ${given === n ? 'border-acc bg-acc/10 text-acc' : 'border-line hover:border-warn'}`}>{n === total ? 'Exact' : rs(n)}</button>)}
        </div>
        <input autoFocus className="input mt-3 !h-12 text-lg tabular-nums" inputMode="decimal" placeholder="Other amount" maxLength={9} value={text} onChange={(e) => setText(e.target.value)} aria-label="Amount given" />
        <div className={`mt-4 flex items-center justify-between rounded-2xl p-4 ${short ? 'bg-bad/10 text-bad' : 'bg-ok/15 text-ok'}`}><span className="font-semibold">{short ? 'Not enough' : 'Change to give'}</span><span className="serif text-3xl">{given === null ? '—' : rs(Math.abs(given - total))}</span></div>
        <div className="mt-3"><ErrorNote error={error} /></div>
        <Button type="submit" className="mt-4 !h-14 w-full text-base" busy={busy} disabled={short}>Finish order</Button>
      </form>
    </Modal>
  );
}

const optionClass = (on: boolean) => `flex min-h-12 items-center gap-2 rounded-2xl border-2 px-4 py-2 text-left text-sm font-medium transition disabled:opacity-35 ${on ? 'border-acc bg-acc/10 text-acc' : 'border-line hover:border-warn'}`;

function OptionPicker({ product, category, method, onClose, onAdd }: { product: Product; category: string; method: string; onClose: () => void; onAdd: (ids: string[], detail: string) => void }) {
  const [picks, setPicks] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(product.optionGroups.map((g) => [g.id, g.minSelect >= 1 && g.maxSelect === 1 && g.options[0] ? [g.options.find((o) => o.available && (!o.dineInOnly || method === 'dinein'))?.id ?? ''] : []])),
  );
  const missing = product.optionGroups.find((g) => (picks[g.id]?.filter(Boolean).length ?? 0) < g.minSelect);
  const toggle = (gid: string, min: number, max: number, id: string) =>
    setPicks((cur) => {
      const now = cur[gid] ?? [];
      if (max === 1) return { ...cur, [gid]: now[0] === id && min === 0 ? [] : [id] };
      if (now.includes(id)) return { ...cur, [gid]: now.filter((x) => x !== id) };
      return now.length >= max ? cur : { ...cur, [gid]: [...now, id] };
    });
  const ids = Object.values(picks).flat().filter(Boolean);
  const names = product.optionGroups.flatMap((g) => g.options.filter((o) => ids.includes(o.id)).map((o) => o.name));
  const price = product.basePrice + product.optionGroups.reduce((n, g) => { const on = g.options.filter((o) => picks[g.id]?.includes(o.id)); return n + (on.length ? (g.flatPrice ?? on.reduce((m, o) => m + o.priceDelta, 0)) : 0); }, 0);
  return (
    <Modal open onClose={onClose} title={product.name} width="max-w-2xl">
      <div className="grid gap-6 sm:grid-cols-[200px_1fr]">
        <Photo slug={product.slug} imageKey={product.imageKey} imageUrl={product.imageUrl} category={category} name={product.name} className="aspect-square w-full rounded-[24px] max-sm:hidden" />
        <div>
          {product.optionGroups.map((g) => (
            <fieldset key={g.id} className="mb-5">
              <legend className="mb-2 text-sm font-semibold">{g.name} <span className="font-normal text-mute">{g.maxSelect > 1 ? `· up to ${g.maxSelect}` : ''}{g.flatPrice !== null ? ` · ${rs(g.flatPrice)} for any` : ''}</span></legend>
              <div className="flex flex-wrap gap-2">
                {g.options.map((o) => {
                  const on = Boolean(picks[g.id]?.includes(o.id));
                  return (
                    <button key={o.id} type="button" disabled={!o.available || (o.dineInOnly && method !== 'dinein')} aria-pressed={on} onClick={() => toggle(g.id, g.minSelect, g.maxSelect, o.id)} className={optionClass(on)}>
                      {on && <Check size={16} strokeWidth={3} />}{o.name}{g.flatPrice === null && o.priceDelta > 0 && <span className="text-mute">+{rs(o.priceDelta)}</span>}{o.dineInOnly && <span className="text-xs text-mute">dine-in</span>}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ))}
        </div>
      </div>
      <button type="button" className="pos-charge mt-5 flex h-14 w-full items-center justify-between rounded-2xl px-6 font-bold disabled:opacity-50" disabled={!!missing} onClick={() => onAdd(ids, names.join(' · '))}><span>{missing ? `Choose ${missing.name.toLowerCase()}` : 'Add to order'}</span><span className="tabular-nums">{rs(price)}</span></button>
    </Modal>
  );
}

function DealPicker({ deal, byId, onClose, onAdd }: { deal: Deal; byId: Index; onClose: () => void; onAdd: (picks: string[], large: boolean[], detail: string) => void }) {
  const [picks, setPicks] = useState<(string | null)[]>(() => deal.slots.map((s) => (s.products.length === 1 ? s.products[0]!.id : null)));
  const [large, setLarge] = useState<boolean[]>(() => deal.slots.map(() => false));
  const chosen = deal.slots.map((s, i) => s.products.find((p) => p.id === picks[i]));
  // A pick without a Large size can't be upgraded, even if the switch was on for the one before it.
  const big = chosen.map((p, i) => Boolean(large[i] && p && p.largeExtra !== null));
  const next = picks.findIndex((x) => !x);
  const price = deal.price + chosen.reduce((n, p, i) => n + (p ? p.extra + (big[i] ? (p.largeExtra ?? 0) : 0) : 0), 0);
  return (
    <Modal open onClose={onClose} title={deal.name} width="max-w-3xl">
      {deal.description && <p className="-mt-2 mb-5 text-sm text-mute">{deal.description}</p>}
      {deal.slots.map((s, i) => (
        <fieldset key={s.id} className="mb-6">
          <legend className="mb-3 flex w-full items-center justify-between text-sm font-semibold">{s.label}{chosen[i] && chosen[i].largeExtra !== null && <button type="button" aria-pressed={big[i]} onClick={() => setLarge((c) => c.map((x, j) => (j === i ? !x : x)))} className={`rounded-full border-2 px-3 py-1 text-xs ${big[i] ? 'border-acc bg-acc text-onacc' : 'border-line'}`}>Large +{rs(chosen[i].largeExtra)}</button>}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {s.products.map((p) => {
              const hit = byId.get(p.id);
              const on = picks[i] === p.id;
              return (
                <button key={p.id} type="button" aria-pressed={on} onClick={() => setPicks((c) => c.map((x, j) => (j === i ? p.id : x)))} className={`flex items-center gap-3 rounded-2xl border-2 p-2 text-left text-sm font-medium transition ${on ? 'border-acc bg-acc/10' : 'border-line hover:border-warn'}`}>
                  <Photo slug={hit?.p.slug ?? ''} imageKey={hit?.p.imageKey ?? null} imageUrl={hit?.p.imageUrl ?? null} category={hit?.c.key ?? ''} name="" className="size-12 rounded-xl" />
                  <span className="min-w-0 leading-tight">{p.name}{p.extra > 0 && <span className="mt-0.5 block text-xs text-caramel">+{rs(p.extra)}</span>}</span>
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
      <button type="button" className="pos-charge flex h-14 w-full items-center justify-between rounded-2xl px-6 font-bold disabled:opacity-50" disabled={next >= 0} onClick={() => onAdd(picks as string[], big, chosen.map((p, i) => `${p!.name}${big[i] ? ' (Large)' : ''}`).join(' · '))}><span>{next >= 0 ? `Choose ${deal.slots[next]!.label.toLowerCase()}` : 'Add deal'}</span><span className="tabular-nums">{rs(price)}</span></button>
    </Modal>
  );
}

/** A printable receipt (80 mm roll). The browser's print dialog sends it to the counter printer. */
function Receipt({ order, onClose }: { order: PosOrder; onClose: () => void }) {
  const { branchId } = useSession();
  const info = useQuery({ queryKey: ['receipt-info', branchId], queryFn: async () => ok(await api.GET('/branches/{id}/receipt-info', { params: { path: { id: branchId } } })) });
  const i = info.data;
  return (
    <Modal open onClose={onClose} title={`Receipt · ${order.number}`} width="max-w-sm">
      <div id="receipt" className="mx-auto w-[300px] bg-white p-4 font-mono text-[12px] leading-snug text-black">
        <p className="text-center text-base font-bold">{i?.brandName ?? 'Caffido'}</p>
        <p className="text-center">{i?.branchName}</p>
        <p className="text-center">{i?.branchAddress}</p>
        {i?.supportPhone && <p className="text-center">{i.supportPhone}</p>}
        {(i?.ntn || i?.srbNumber) && <p className="text-center">{i.ntn && `NTN ${i.ntn}`}{i.ntn && i.srbNumber ? ' · ' : ''}{i.srbNumber && `SRB ${i.srbNumber}`}</p>}
        <p className="mt-2 border-t border-dashed border-black pt-2">{order.number} · {order.method === 'dinein' ? 'Dine-in' : 'Takeaway'}</p>
        <p>{new Date(order.createdAt).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}</p>
        <div className="mt-2 border-t border-dashed border-black pt-2">
          {order.items.map((it, k) => (
            <div key={k}>
              <div className="flex justify-between gap-2"><span>{it.quantity} × {it.name}</span><span>{rs(it.lineTotal)}</span></div>
              {it.options.length > 0 && <div className="pl-3 text-[11px]">{it.options.join(', ')}</div>}
            </div>
          ))}
        </div>
        <div className="mt-2 space-y-0.5 border-t border-dashed border-black pt-2">
          <div className="flex justify-between"><span>Subtotal</span><span>{rs(order.subtotal)}</span></div>
          {order.discount > 0 && <div className="flex justify-between"><span>Discount</span><span>−{rs(order.discount)}</span></div>}
          <div className="flex justify-between"><span>Sales tax</span><span>{rs(order.tax)}</span></div>
          <div className="flex justify-between text-sm font-bold"><span>Total</span><span>{rs(order.total)}</span></div>
          <div className="flex justify-between"><span>Paid</span><span>{order.paymentStatus === 'paid' ? 'Yes' : 'No'}</span></div>
        </div>
        {i?.footer && <p className="mt-3 border-t border-dashed border-black pt-2 text-center">{i.footer}</p>}
      </div>
      <div className="mt-4 flex justify-end gap-2"><Button tone="ghost" onClick={onClose}>Close</Button><Button onClick={() => window.print()}><Printer size={15} /> Print</Button></div>
    </Modal>
  );
}
