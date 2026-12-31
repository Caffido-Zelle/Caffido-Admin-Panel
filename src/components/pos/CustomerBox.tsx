import { useQuery } from '@tanstack/react-query';
import { ScanLine, Search, UserPlus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, ApiFailure, ok, type PosCustomer } from '@/lib/api';

/** Who the order is for: someone with an app account, or only a mobile number. */
export type Tagged = { id: string; c: PosCustomer } | { id: null; phone: string; c: PosCustomer | null };

const plain = (q: string) => q.replace(/[\s-]/g, '');
const mobile = (q: string) => /^(?:\+?92|0)?(3\d{9})$/.exec(plain(q))?.[1];
/** Worth asking the server: a full mobile, card or email, or three letters of a name. */
const ready = (q: string) => (/^[+\d\s-]+$/.test(q) ? Boolean(mobile(q)) || /^1\d{9}$/.test(plain(q)) : q.includes('@') ? /^\S+@\S+\.\S{2,}$/.test(q) : q.trim().length >= 3);

export const findCustomers = async (branchId: string, q: string) => ok(await api.POST('/pos/customers/search', { body: { branchId, q } }));

const ago = (iso: string) => {
  const d = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  return d < 1 ? 'today' : d === 1 ? 'yesterday' : d < 31 ? `${d} days ago` : `${Math.round(d / 30)} month${d < 45 ? '' : 's'} ago`;
};
const visits = (c: PosCustomer | null) => (c?.orders ? `Returning · ${c.orders} order${c.orders === 1 ? '' : 's'}${c.lastOrderAt ? `, last ${ago(c.lastOrderAt)}` : ''}` : 'First order');
const nice = (d: string) => `0${d.slice(0, 3)} ${d.slice(3)}`;

/** The customer on this order: search, scan, and what the counter should know about them. */
export function CustomerBox({ branchId, value, onChange, onScan, onCode, dark = false }: { branchId: string; value: Tagged | null; onChange: (t: Tagged | null) => void; onScan: () => void; onCode: (code: string) => void; dark?: boolean }) {
  const [q, setQ] = useState('');
  const [asked, setAsked] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setAsked(ready(q) ? q.trim() : ''), 300);
    return () => clearTimeout(t);
  }, [q]);
  const found = useQuery({ queryKey: ['pos-customers', branchId, asked], enabled: !!asked && !value, retry: false, staleTime: 15_000, gcTime: 60_000, queryFn: () => findCustomers(branchId, asked) });
  const pick = (c: PosCustomer) => {
    const d = mobile(q);
    if (c.id) onChange({ id: c.id, c });
    else if (d) onChange({ id: null, phone: `0${d}`, c });
    setQ('');
  };

  if (value) {
    const c = value.c;
    const name = c?.name ?? (value.id === null ? nice(value.phone.slice(1)) : 'Customer');
    return (
      <div className="flex items-center gap-3 rounded-2xl bg-panel p-3 text-ink" role="group" aria-label={`Customer: ${name}`}>
        <span className="serif grid size-11 shrink-0 place-items-center rounded-full bg-acc text-lg text-onacc" aria-hidden>{c?.name ? c.name.slice(0, 1).toUpperCase() : '#'}</span>
        <span className="min-w-0 flex-1 text-sm">
          <b className="block truncate">{name}</b>
          <span className="block truncate text-xs text-mute">{visits(c)}</span>
          <span className="block truncate text-xs font-semibold text-caramel">{value.id ? `${c?.beans.toLocaleString('en-PK')} Beans · ${c?.tier}${c?.usual ? ` · Usual: ${c.usual}` : ''}` : 'No app account, so no Beans'}</span>
        </span>
        <button type="button" onClick={() => onChange(null)} aria-label="Remove the customer" className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-sunk"><X size={16} /></button>
      </div>
    );
  }

  const list = asked === q.trim() ? found.data : undefined;
  const digits = mobile(q);
  return (
    <div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const code = plain(q).toUpperCase(); if (/^[A-Z0-9]{10}$/.test(code) && /\d/.test(code) && !digits) { setQ(''); onCode(code); } else if (list?.length === 1) pick(list[0]!); }}>
        <label className="relative min-w-0 flex-1">
          <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-mute" />
          <input className="input !h-11 !pl-10 text-ink placeholder:text-mute" autoComplete="off" maxLength={100} placeholder="Customer name, email or mobile" aria-label="Find the customer by name, email, mobile or card number" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <button type="button" onClick={onScan} aria-label="Scan the customer’s QR code" title="Scan" className={`flex h-11 shrink-0 items-center gap-2 rounded-xl px-4 text-sm font-semibold ${dark ? 'bg-white/15 text-white hover:bg-white/25' : 'bg-acc text-onacc'}`}><ScanLine size={17} /> Scan</button>
      </form>
      {q.trim() && (
        <div className="mt-2 max-h-60 overflow-y-auto rounded-2xl bg-panel text-ink" aria-live="polite">
          {!ready(q) ? <p className="p-3 text-xs text-mute">Type 3 letters of the name, the full email, the mobile number, or the 10 digits on their card.</p>
            : found.error && asked ? <p role="alert" className="p-3 text-xs text-bad">{found.error instanceof ApiFailure ? found.error.message : 'Couldn’t search. Try again.'}</p>
            : !list ? <p className="p-3 text-xs text-mute">Searching…</p>
            : (
              <ul className="divide-y divide-line">
                {list.map((c, i) => (
                  <li key={c.id ?? i}>
                    <button type="button" onClick={() => pick(c)} className="block w-full px-4 py-2.5 text-left text-sm hover:bg-sunk">
                      <span className="flex justify-between gap-3"><b className="truncate">{c.name ?? (digits ? nice(digits) : 'Guest')}</b><span className="shrink-0 text-xs font-semibold text-caramel">{c.id ? `${c.beans.toLocaleString('en-PK')} Beans` : 'No app account'}</span></span>
                      <span className="block truncate text-xs text-mute">{[c.email, c.phone, c.orders ? `${c.orders} order${c.orders === 1 ? '' : 's'}` : 'First order'].filter(Boolean).join(' · ')}</span>
                    </button>
                  </li>
                ))}
                {list.length === 0 && (digits ? (
                  <li><button type="button" onClick={() => { onChange({ id: null, phone: `0${digits}`, c: null }); setQ(''); }} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm hover:bg-sunk"><UserPlus size={17} className="text-caramel" /><span><b>New customer</b><span className="block text-xs text-mute">Save {nice(digits)} on this order. They need the app to earn Beans.</span></span></button></li>
                ) : <li className="p-3 text-xs text-mute">Nobody found. Try their mobile number, or scan the card in their app.</li>)}
              </ul>
            )}
        </div>
      )}
    </div>
  );
}
