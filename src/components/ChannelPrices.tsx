import { Toggle } from '@/components/ui';
import { toPaisa, toRupeeText } from '@/lib/format';

export type Channel = 'counter' | 'web' | 'app';
/** Rupee text per channel; empty means the regular price. */
export interface ChannelDraft {
  channels: Channel[];
  counter: string;
  web: string;
  app: string;
}
interface Saved { channels: Channel[]; priceCounter: number | null; priceWeb: number | null; priceApp: number | null }
const text = (v: number | null) => (v === null ? '' : toRupeeText(v));
const paisa = (t: string) => (t.trim() ? toPaisa(t) : null);
export const toChannelDraft = (p: Saved | null): ChannelDraft => (p ? { channels: p.channels, counter: text(p.priceCounter), web: text(p.priceWeb), app: text(p.priceApp) } : { channels: ['counter', 'web', 'app'], counter: '', web: '', app: '' });
export const fromChannelDraft = (d: ChannelDraft): Saved => ({ channels: ROWS.map((r) => r.key).filter((k) => d.channels.includes(k)), priceCounter: paisa(d.counter), priceWeb: paisa(d.web), priceApp: paisa(d.app) });
export const channelProblem = (d: ChannelDraft): string | null => (ROWS.some((r) => d[r.key].trim() && toPaisa(d[r.key]) === null) ? 'Prices must be rupee amounts, like 590.' : null);

const ROWS: { key: Channel; label: string }[] = [
  { key: 'counter', label: 'Counter and dine-in' },
  { key: 'web', label: 'Website' },
  { key: 'app', label: 'App' },
];

/** Where something is sold, and for how much in each place. */
export function ChannelPrices({ value, onChange, regular, appHint, disabled }: { value: ChannelDraft; onChange: (v: ChannelDraft) => void; regular: string; appHint?: string; disabled?: boolean }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">Where it’s sold, and for how much</legend>
      <ul className="divide-y divide-line rounded-[16px] border border-line">
        {ROWS.map((r) => {
          const on = value.channels.includes(r.key);
          return (
            <li key={r.key} className="flex items-center gap-3 px-3.5 py-2.5 text-sm">
              <Toggle label={`Sold: ${r.label}`} checked={on} disabled={disabled} onChange={(v) => onChange({ ...value, channels: v ? [...value.channels, r.key] : value.channels.filter((k) => k !== r.key) })} />
              <span className="min-w-0 flex-1"><b className="font-medium">{r.label}</b>{r.key === 'app' && appHint && on && !value.app.trim() && <span className="block text-xs text-mute">{appHint}</span>}</span>
              {on ? (
                <span className="flex items-center gap-1.5"><span className="text-xs text-mute">Rs.</span><input aria-label={`Price: ${r.label}`} className="input h-9 !w-24 text-right" inputMode="decimal" maxLength={9} disabled={disabled} placeholder={regular || 'Regular'} value={value[r.key]} onChange={(e) => onChange({ ...value, [r.key]: e.target.value })} /></span>
              ) : <span className="text-xs text-mute">Not sold here</span>}
            </li>
          );
        })}
      </ul>
      <p className="mt-1.5 text-xs text-mute">Leave a price empty to use the regular one.</p>
    </fieldset>
  );
}
