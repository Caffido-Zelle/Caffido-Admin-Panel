import { toPaisa, toRupeeText } from '@/lib/format';
import type { AdminMenu } from '@/lib/api';

export type Place = AdminMenu['products'][number]['places'][number];
type Channel = 'counter' | 'web' | 'app' | 'foodpanda';
/** Rupee text per channel; empty means the regular price. */
export interface ChannelDraft {
  places: Place[];
  counter: string;
  web: string;
  app: string;
  foodpanda: string;
}
interface Saved { places: Place[]; priceCounter: number | null; priceWeb: number | null; priceApp: number | null; priceFoodpanda: number | null }

const ROWS: { key: Channel; label: string; ways: { place: Place; label: string }[] }[] = [
  { key: 'counter', label: 'Counter', ways: [{ place: 'counter:dinein', label: 'Dine-in' }, { place: 'counter:pickup', label: 'Takeaway' }] },
  { key: 'web', label: 'Website', ways: [{ place: 'web:pickup', label: 'Pickup' }, { place: 'web:delivery', label: 'Delivery' }] },
  { key: 'app', label: 'App', ways: [{ place: 'app:dinein', label: 'Dine-in' }, { place: 'app:pickup', label: 'Pickup' }, { place: 'app:delivery', label: 'Delivery' }] },
  { key: 'foodpanda', label: 'Foodpanda', ways: [{ place: 'foodpanda:pickup', label: 'Pickup' }, { place: 'foodpanda:delivery', label: 'Delivery' }] },
];
export const ALL_PLACES: Place[] = ROWS.flatMap((r) => r.ways.map((w) => w.place));
const text = (v: number | null) => (v === null ? '' : toRupeeText(v));
const paisa = (t: string) => (t.trim() ? toPaisa(t) : null);
/** A new deal isn't on Foodpanda until someone puts it there; a new item is sold everywhere. */
export const toChannelDraft = (p: Saved | null, start: Place[] = ALL_PLACES): ChannelDraft =>
  p ? { places: p.places, counter: text(p.priceCounter), web: text(p.priceWeb), app: text(p.priceApp), foodpanda: text(p.priceFoodpanda) } : { places: start, counter: '', web: '', app: '', foodpanda: '' };
export const fromChannelDraft = (d: ChannelDraft): Saved => ({ places: ALL_PLACES.filter((k) => d.places.includes(k)), priceCounter: paisa(d.counter), priceWeb: paisa(d.web), priceApp: paisa(d.app), priceFoodpanda: paisa(d.foodpanda) });
export const channelProblem = (d: ChannelDraft): string | null => (ROWS.some((r) => d[r.key].trim() && toPaisa(d[r.key]) === null) ? 'Prices must be rupee amounts, like 590.' : null);

/** "Only App (dine-in)" or "Not on Website": what differs from being sold everywhere. */
export const placesNote = (places: readonly Place[]): string | null => {
  const part = ROWS.map((r) => ({ r, on: r.ways.filter((w) => places.includes(w.place)) }));
  const sold = part.filter((x) => x.on.length > 0);
  if (!sold.length) return 'Not sold anywhere';
  const some = (x: (typeof part)[number]) => `${x.r.label}${x.on.length < x.r.ways.length ? ` (${x.on.map((w) => w.label.toLowerCase()).join(', ')})` : ''}`;
  if (sold.length <= 2) return `Only ${sold.map(some).join(' and ')}`;
  const bits = [...sold.filter((x) => x.on.length < x.r.ways.length).map((x) => `${x.r.label}: ${x.on.map((w) => w.label.toLowerCase()).join(' and ')} only`), ...part.filter((x) => x.on.length === 0).map((x) => `not on ${x.r.label}`)];
  return bits.length ? bits.join(' · ') : null;
};

/** Where something is sold, in which ways, and for how much in each place. */
export function ChannelPrices({ value, onChange, regular, appHint, disabled }: { value: ChannelDraft; onChange: (v: ChannelDraft) => void; regular: string; appHint?: string; disabled?: boolean }) {
  const flip = (p: Place) => onChange({ ...value, places: value.places.includes(p) ? value.places.filter((x) => x !== p) : [...value.places, p] });
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium">Where it’s sold, and for how much</legend>
      <p className="mb-2 text-xs text-mute">Tap to switch each way on or off. Foodpanda is for orders typed in at the counter; it never shows on the website or app.</p>
      <ul className="divide-y divide-line rounded-[16px] border border-line">
        {ROWS.map((r) => {
          const on = r.ways.some((w) => value.places.includes(w.place));
          return (
            <li key={r.key} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3.5 py-2.5 text-sm">
              <b className={`w-20 font-medium ${on ? '' : 'text-mute'}`}>{r.label}</b>
              <span className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                {r.ways.map((w) => {
                  const sold = value.places.includes(w.place);
                  return <button key={w.place} type="button" aria-pressed={sold} aria-label={`${r.label}: ${w.label}`} disabled={disabled} onClick={() => flip(w.place)} className={`h-8 rounded-full border px-3 text-xs font-semibold transition disabled:opacity-60 ${sold ? 'border-acc bg-acc text-onacc' : 'border-line text-mute hover:border-warn hover:text-ink'}`}>{w.label}</button>;
                })}
              </span>
              {on ? (
                <span className="flex items-center gap-1.5"><span className="text-xs text-mute">Rs.</span><input aria-label={`Price: ${r.label}`} className="input h-9 !w-24 text-right" inputMode="decimal" maxLength={9} disabled={disabled} placeholder={regular || 'Regular'} value={value[r.key]} onChange={(e) => onChange({ ...value, [r.key]: e.target.value })} /></span>
              ) : (
                <span className="text-xs text-mute">Not sold here</span>
              )}
              {r.key === 'app' && appHint && on && !value.app.trim() && <span className="w-full text-xs text-mute">{appHint}</span>}
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
