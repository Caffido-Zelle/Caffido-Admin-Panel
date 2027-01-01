import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Clock, Search } from 'lucide-react';
import type React from 'react';
import { Children, isValidElement, type KeyboardEvent, type ReactElement, type ReactNode, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';

/**
 * Dropdowns, calendars and time pickers in the Caffido look. Each takes the same props as the browser control it
 * replaces (value, onChange with e.target.value, disabled, min, max), so forms read the same as before.
 * Panels use the browser's popover layer, so they show above pop-up windows and are never cut off.
 */
type Change = (e: { target: { value: string } }) => void;
interface Common {
  value?: string;
  defaultValue?: string;
  onChange?: Change;
  className?: string;
  disabled?: boolean;
  required?: boolean;
  id?: string;
  'aria-label'?: string;
}

function usePanel(minWidth = 0) {
  const anchor = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const place = useCallback(() => {
    const a = anchor.current?.getBoundingClientRect();
    const p = panel.current;
    if (!a || !p) return;
    p.style.minWidth = `${Math.max(a.width, minWidth)}px`;
    const w = p.offsetWidth;
    const h = p.offsetHeight;
    const below = window.innerHeight - a.bottom - 14;
    const up = h > below && a.top > below;
    p.style.left = `${Math.max(8, Math.min(a.left, window.innerWidth - w - 8))}px`;
    p.style.top = `${up ? Math.max(8, a.top - h - 6) : Math.min(a.bottom + 6, Math.max(8, window.innerHeight - h - 8))}px`;
    p.style.transformOrigin = up ? 'bottom' : 'top';
  }, [minWidth]);

  useLayoutEffect(() => {
    const p = panel.current;
    if (!p) return;
    if (open && !p.matches(':popover-open')) p.showPopover();
    if (!open && p.matches(':popover-open')) p.hidePopover();
    if (!open) return;
    place();
    const again = () => place();
    window.addEventListener('scroll', again, true);
    window.addEventListener('resize', again);
    const ro = new ResizeObserver(again);
    ro.observe(p);
    return () => {
      window.removeEventListener('scroll', again, true);
      window.removeEventListener('resize', again);
      ro.disconnect();
    };
  }, [open, place]);

  const close = useCallback((focus = true) => {
    setOpen(false);
    if (focus) anchor.current?.focus();
  }, []);
  return { anchor, panel, open, setOpen, close };
}
type Ref<T> = React.RefObject<T | null>;
interface Openable { open: boolean; setOpen: (v: boolean) => void }

function PanelBox({ panelRef, open, setOpen, children, label, className = '' }: Openable & { panelRef: Ref<HTMLDivElement>; children: ReactNode; label: string; className?: string }) {
  return (
    <div
      ref={panelRef}
      popover="auto"
      role="dialog"
      aria-label={label}
      onToggle={(e) => setOpen((e as unknown as ToggleEvent).newState === 'open')}
      // Inside a <label>, a stray click would press the button again.
      onClick={(e) => e.preventDefault()}
      className={`picker-panel fixed m-0 overflow-hidden rounded-2xl border border-line bg-panel p-0 text-sm text-ink ${className}`}
    >
      {open && children}
    </div>
  );
}

function Trigger({ anchorRef, open, setOpen, icon, text, placeholder, className = '', disabled, id, label, onKeyDown, haspopup }: Openable & { anchorRef: Ref<HTMLButtonElement>; icon?: ReactNode; text: string; placeholder: string; className?: string; disabled?: boolean; id?: string; label?: string; onKeyDown?: (e: KeyboardEvent) => void; haspopup: 'listbox' | 'dialog' }) {
  // A press while open is also an outside press, which closes the panel first; remember that so it doesn't reopen.
  const wasOpen = useRef(false);
  return (
    <button
      ref={anchorRef}
      type="button"
      id={id}
      disabled={disabled}
      aria-haspopup={haspopup}
      aria-expanded={open}
      aria-label={label ? `${label}: ${text || placeholder}` : undefined}
      onPointerDown={() => (wasOpen.current = open)}
      onClick={() => { setOpen(!wasOpen.current); wasOpen.current = false; }}
      onKeyDown={onKeyDown}
      className={`input picker-trigger flex items-center gap-2 text-left font-normal ${className}`}
    >
      {icon && <span className="shrink-0 text-mute">{icon}</span>}
      <span className={`min-w-0 flex-1 truncate ${text ? '' : 'text-mute'}`}>{text || placeholder}</span>
      <ChevronDown size={15} className={`shrink-0 text-mute transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
    </button>
  );
}

const useValue = (p: Common) => {
  const [own, setOwn] = useState(p.defaultValue ?? '');
  const value = p.value ?? own;
  const { onChange } = p;
  const change = useCallback((v: string) => { setOwn(v); onChange?.({ target: { value: v } }); }, [onChange]);
  return [value, change] as const;
};

// ---------------------------------------------------------------- dropdown

interface Opt { value: string; label: string; disabled: boolean; group?: string }
const textOf = (n: ReactNode): string => Children.toArray(n).map((c) => (typeof c === 'string' || typeof c === 'number' ? String(c) : isValidElement<{ children?: ReactNode }>(c) ? textOf(c.props.children) : '')).join('');
const readOptions = (children: ReactNode, group?: string): Opt[] =>
  Children.toArray(children).flatMap((c) => {
    if (!isValidElement(c)) return [];
    const el = c as ReactElement<{ value?: string | number; children?: ReactNode; disabled?: boolean; label?: string }>;
    if (el.type === 'option') return [{ value: String(el.props.value ?? textOf(el.props.children)), label: textOf(el.props.children), disabled: Boolean(el.props.disabled), ...(group ? { group } : {}) }];
    return readOptions(el.props.children, el.type === 'optgroup' ? el.props.label : group);
  });

export function Select({ children, search, ...p }: Common & { children: ReactNode; search?: boolean }) {
  const { anchor, panel, open, setOpen, close } = usePanel();
  const [value, change] = useValue(p);
  const options = useMemo(() => readOptions(children), [children]);
  const [q, setQ] = useState('');
  const [at, setAt] = useState(-1);
  const list = useRef<HTMLDivElement>(null);
  const uid = useId();
  const current = options.find((o) => o.value === value);
  const searchable = search ?? options.length > 9;
  const shown = useMemo(() => (q ? options.filter((o) => o.label.toLowerCase().includes(q.toLowerCase())) : options), [options, q]);
  const typed = useRef({ text: '', at: 0 });

  // Each opening starts with a clean search and the current choice highlighted.
  const [seen, setSeen] = useState(open);
  if (seen !== open) {
    setSeen(open);
    if (open) { setQ(''); setAt(options.findIndex((o) => o.value === value)); }
  }
  useEffect(() => {
    if (open) list.current?.querySelector('[data-at=true]')?.scrollIntoView({ block: 'nearest' });
  }, [at, open]);

  const pick = (o: Opt | undefined) => {
    if (!o || o.disabled) return;
    change(o.value);
    close();
  };
  const move = (d: number) => {
    let i = at;
    for (let n = 0; n < shown.length; n++) {
      i = (i + d + shown.length) % shown.length;
      if (!shown[i]?.disabled) return setAt(i);
    }
  };
  const keys = (e: KeyboardEvent) => {
    if (!open) {
      if (['ArrowDown', 'ArrowUp'].includes(e.key)) { e.preventDefault(); setOpen(true); }
      return;
    }
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Home') { e.preventDefault(); setAt(0); }
    else if (e.key === 'End') { e.preventDefault(); setAt(shown.length - 1); }
    else if (e.key === 'Enter' || (e.key === ' ' && !searchable)) { e.preventDefault(); pick(shown[at]); }
    else if (e.key === 'Tab') close(false);
    else if (!searchable && e.key.length === 1) {
      const now = e.timeStamp;
      typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : '') + e.key.toLowerCase(), at: now };
      const hit = shown.findIndex((o) => o.label.toLowerCase().startsWith(typed.current.text));
      if (hit >= 0) setAt(hit);
    }
  };

  return (
    <>
      <Trigger anchorRef={anchor} open={open} setOpen={setOpen} text={current?.label ?? ''} placeholder="Choose…" className={p.className?.replace(/\binput\b/, '') ?? ''} disabled={p.disabled} id={p.id} label={p['aria-label']} onKeyDown={keys} haspopup="listbox" />
      <PanelBox panelRef={panel} open={open} setOpen={setOpen} label={p['aria-label'] ?? 'Options'}>
        {searchable && (
          <div className="flex items-center gap-2 border-b border-line px-3">
            <Search size={15} className="text-mute" />
            <input autoFocus data-focus value={q} onChange={(e) => { setQ(e.target.value); setAt(0); }} onKeyDown={keys} placeholder="Search" aria-label="Search options" aria-controls={uid} className="h-11 w-full bg-transparent text-sm outline-none" />
          </div>
        )}
        <div ref={list} id={uid} role="listbox" aria-label={p['aria-label']} className="max-h-72 min-w-44 overflow-y-auto overscroll-contain p-1.5">
          {shown.length === 0 && <p className="px-3 py-6 text-center text-mute">Nothing matches “{q}”.</p>}
          {shown.map((o, i) => (
            <div key={o.value}>
              {o.group && o.group !== shown[i - 1]?.group && <p className="px-3 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-wider text-mute">{o.group}</p>}
              <button
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={o.value === value}
                data-at={i === at}
                disabled={o.disabled}
                onPointerMove={() => setAt(i)}
                onClick={() => pick(o)}
                className={`flex min-h-10 w-full items-center gap-3 rounded-[10px] px-3 py-2 text-left transition-colors disabled:opacity-40 ${i === at ? 'bg-sunk' : ''} ${o.value === value ? 'font-semibold text-acc' : ''}`}
              >
                <span className="flex-1">{o.label}</span>
                {o.value === value && <Check size={16} strokeWidth={2.6} />}
              </button>
            </div>
          ))}
        </div>
      </PanelBox>
    </>
  );
}

// ---------------------------------------------------------------- calendar

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
const p2 = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => { const x = new Date(Date.UTC(y, m, d)); return x.toISOString().slice(0, 10); };
export const localToday = () => { const d = new Date(); return iso(d.getFullYear(), d.getMonth(), d.getDate()); };
const shift = (day: string, n: number) => { const [y, m, d] = day.split('-').map(Number) as [number, number, number]; return iso(y, m - 1, d + n); };
const niceDate = (day: string) => { const [y, m, d] = day.split('-').map(Number) as [number, number, number]; return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(Date.UTC(y, m - 1, d)); };

function Calendar({ value, onPick, min, max }: { value: string; onPick: (day: string) => void; min?: string; max?: string }) {
  const start = value || (max && max < localToday() ? max : min && min > localToday() ? min : localToday());
  const [focus, setFocus] = useState(start);
  const [mode, setMode] = useState<'days' | 'months'>('days');
  const grid = useRef<HTMLDivElement>(null);
  const [y, m] = focus.split('-').map(Number) as [number, number];
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const cells = Array.from({ length: 42 }, (_, i) => iso(y, m - 1, 1 - lead + i));
  const off = (d: string) => Boolean((min && d < min) || (max && d > max));
  const now = localToday();
  const go = (months: number) => { const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate(); setFocus(iso(y, m - 1 + months, Math.min(Number(focus.slice(8)), last))); };

  const keys = (e: KeyboardEvent) => {
    const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (d) { e.preventDefault(); setFocus(shift(focus, d)); requestAnimationFrame(() => grid.current?.querySelector<HTMLButtonElement>('[tabindex="0"]')?.focus()); }
    else if (e.key === 'PageUp') { e.preventDefault(); go(-1); }
    else if (e.key === 'PageDown') { e.preventDefault(); go(1); }
  };
  const arrow = 'grid size-9 place-items-center rounded-full text-mute transition hover:bg-sunk hover:text-ink';
  return (
    <div className="w-[304px] p-3">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" className={arrow} aria-label={mode === 'days' ? 'Previous month' : 'Previous year'} onClick={() => go(mode === 'days' ? -1 : -12)}><ChevronLeft size={18} /></button>
        <button type="button" onClick={() => setMode(mode === 'days' ? 'months' : 'days')} aria-live="polite" className="serif rounded-full px-4 py-1.5 text-base transition hover:bg-sunk">
          {mode === 'days' ? `${MONTHS[m - 1]} ${y}` : y}
        </button>
        <button type="button" className={arrow} aria-label={mode === 'days' ? 'Next month' : 'Next year'} onClick={() => go(mode === 'days' ? 1 : 12)}><ChevronRight size={18} /></button>
      </div>
      {mode === 'months' ? (
        <div className="grid grid-cols-3 gap-2 py-2">
          {MONTHS.map((n, i) => (
            <button key={n} type="button" onClick={() => { go(i - (m - 1)); setMode('days'); }} className={`h-12 rounded-xl text-sm font-medium transition ${i === m - 1 ? 'bg-acc text-onacc' : 'hover:bg-sunk'}`}>{n.slice(0, 3)}</button>
          ))}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-7 pb-1">{DAYS.map((d) => <span key={d} className="grid h-8 place-items-center text-[11px] font-semibold text-mute">{d}</span>)}</div>
          <div ref={grid} role="grid" aria-label={`${MONTHS[m - 1]} ${y}`} onKeyDown={keys} className="grid grid-cols-7 gap-y-0.5">
            {cells.map((d) => {
              const on = d === value;
              const inMonth = d.slice(0, 7) === focus.slice(0, 7);
              return (
                <button
                  key={d}
                  type="button"
                  tabIndex={d === focus ? 0 : -1}
                  disabled={off(d)}
                  aria-label={niceDate(d)}
                  aria-pressed={on}
                  aria-current={d === now ? 'date' : undefined}
                  onClick={() => onPick(d)}
                  className={`relative mx-auto grid size-10 place-items-center rounded-full text-[13px] tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-25 ${on ? 'bg-acc font-semibold text-onacc shadow-soft' : inMonth ? 'font-medium hover:bg-sunk' : 'text-mute/60 hover:bg-sunk'}`}
                >
                  {Number(d.slice(8))}
                  {d === now && <span className={`absolute bottom-1.5 size-1 rounded-full ${on ? 'bg-onacc' : 'bg-caramel'}`} />}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

const Foot = ({ children }: { children: ReactNode }) => <div className="flex items-center justify-between gap-2 border-t border-line bg-sunk/40 px-3 py-2">{children}</div>;
const Mini = ({ onClick, children, solid, disabled }: { onClick: () => void; children: ReactNode; solid?: boolean; disabled?: boolean }) => (
  <button type="button" disabled={disabled} onClick={onClick} className={`h-8 rounded-full px-3.5 text-xs font-semibold transition disabled:opacity-40 ${solid ? 'bg-acc text-onacc hover:opacity-90' : 'text-acc hover:bg-acc/10'}`}>{children}</button>
);

export function DateInput({ min, max, clearable, ...p }: Common & { min?: string; max?: string; clearable?: boolean }) {
  const { anchor, panel, open, setOpen, close } = usePanel();
  const [value, change] = useValue(p);
  const set = (d: string) => { change(d); close(); };
  const t = localToday();
  const ok = (d: string) => !(min && d < min) && !(max && d > max);
  return (
    <>
      <Trigger anchorRef={anchor} open={open} setOpen={setOpen} icon={<CalendarDays size={16} />} text={value ? niceDate(value) : ''} placeholder="Pick a date" className={`!min-w-44 ${p.className?.replace(/\binput\b/, '') ?? ''}`} disabled={p.disabled} id={p.id} label={p['aria-label']} haspopup="dialog" />
      <PanelBox panelRef={panel} open={open} setOpen={setOpen} label={p['aria-label'] ?? 'Choose a date'}>
        <Calendar value={value} onPick={set} min={min} max={max} />
        <Foot>
          <span className="flex gap-1">
            {ok(shift(t, -1)) && !min && <Mini onClick={() => set(shift(t, -1))}>Yesterday</Mini>}
            {ok(t) && <Mini onClick={() => set(t)}>Today</Mini>}
            {ok(shift(t, 1)) && <Mini onClick={() => set(shift(t, 1))}>Tomorrow</Mini>}
          </span>
          {clearable && value && <Mini onClick={() => set('')}>Clear</Mini>}
        </Foot>
      </PanelBox>
    </>
  );
}

// ---------------------------------------------------------------- time

const nice12 = (t: string) => { const [h, m] = t.split(':').map(Number) as [number, number]; return `${h % 12 || 12}:${p2(m)} ${h < 12 ? 'AM' : 'PM'}`; };

function Column({ items, value, onPick, label, show }: { items: number[]; value: number; onPick: (n: number) => void; label: string; show: (n: number) => string }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current?.querySelector<HTMLElement>('[aria-selected=true]');
    if (el && box.current) box.current.scrollTop = el.offsetTop - box.current.clientHeight / 2 + el.clientHeight / 2;
  }, []);
  return (
    <div ref={box} role="listbox" aria-label={label} className="picker-col relative h-52 w-16 snap-y overflow-y-auto overscroll-contain py-21">
      {items.map((n) => (
        <button key={n} type="button" role="option" aria-selected={n === value} onClick={() => onPick(n)} className={`mx-auto grid h-10 w-12 snap-center place-items-center rounded-xl text-[15px] tabular-nums transition ${n === value ? 'bg-acc font-semibold text-onacc' : 'text-mute hover:bg-sunk hover:text-ink'}`}>{show(n)}</button>
      ))}
    </div>
  );
}

function TimeColumns({ value, onChange }: { value: string; onChange: (t: string) => void }) {
  const [h, m] = (value || '12:00').split(':').map(Number) as [number, number];
  const minutes = useMemo(() => [...new Set([...Array.from({ length: 12 }, (_, i) => i * 5), m])].sort((a, b) => a - b), [m]);
  const set = (hh: number, mm: number) => onChange(`${p2(hh)}:${p2(mm)}`);
  return (
    <div className="flex items-center gap-1 px-3">
      <Column label="Hour" items={[12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]} value={h % 12 || 12} onPick={(n) => set((n % 12) + (h >= 12 ? 12 : 0), m)} show={String} />
      <span className="text-lg text-mute">:</span>
      <Column label="Minute" items={minutes} value={m} onPick={(n) => set(h, n)} show={p2} />
      <div className="ml-1 flex flex-col gap-1.5" role="radiogroup" aria-label="AM or PM">
        {['AM', 'PM'].map((x, i) => {
          const on = (h >= 12) === (i === 1);
          return <button key={x} type="button" role="radio" aria-checked={on} onClick={() => set((h % 12) + i * 12, m)} className={`h-12 w-14 rounded-xl text-sm font-semibold transition ${on ? 'bg-acc text-onacc' : 'bg-sunk text-mute hover:text-ink'}`}>{x}</button>;
        })}
      </div>
    </div>
  );
}

export function TimeInput({ clearable, ...p }: Common & { clearable?: boolean }) {
  const { anchor, panel, open, setOpen, close } = usePanel();
  const [value, change] = useValue(p);
  return (
    <>
      <Trigger anchorRef={anchor} open={open} setOpen={setOpen} icon={<Clock size={16} />} text={value ? nice12(value) : ''} placeholder="Pick a time" className={`!min-w-32 ${p.className?.replace(/\binput\b/, '') ?? ''}`} disabled={p.disabled} id={p.id} label={p['aria-label']} haspopup="dialog" />
      <PanelBox panelRef={panel} open={open} setOpen={setOpen} label={p['aria-label'] ?? 'Choose a time'}>
        <TimeColumns value={value} onChange={change} />
        <Foot>
          {clearable && value ? <Mini onClick={() => { change(''); close(); }}>Clear</Mini> : <span />}
          <Mini solid onClick={() => { if (!value) change('12:00'); close(); }}>Done</Mini>
        </Foot>
      </PanelBox>
    </>
  );
}

/** Date and time together ("2026-12-24T18:30", local time), like the browser's datetime-local. */
export function DateTimeInput({ min, max, ...p }: Common & { min?: string; max?: string }) {
  const { anchor, panel, open, setOpen, close } = usePanel();
  const [value, change] = useValue(p);
  const day = value.slice(0, 10);
  const time = value.slice(11, 16);
  return (
    <>
      <Trigger anchorRef={anchor} open={open} setOpen={setOpen} icon={<CalendarDays size={16} />} text={value ? `${niceDate(day)}, ${nice12(time)}` : ''} placeholder="Pick a date and time" className={p.className?.replace(/\binput\b/, '') ?? ''} disabled={p.disabled} id={p.id} label={p['aria-label']} haspopup="dialog" />
      <PanelBox panelRef={panel} open={open} setOpen={setOpen} label={p['aria-label'] ?? 'Choose a date and time'}>
        <div className="flex flex-col sm:flex-row sm:items-center">
          <Calendar value={day} onPick={(d) => change(`${d}T${time || '12:00'}`)} min={min?.slice(0, 10)} max={max?.slice(0, 10)} />
          <div className="flex justify-center border-t border-line sm:border-l sm:border-t-0"><TimeColumns value={time} onChange={(t) => change(`${day || localToday()}T${t}`)} /></div>
        </div>
        <Foot>
          {value && !p.required ? <Mini onClick={() => { change(''); close(); }}>Clear</Mini> : <span />}
          <Mini solid onClick={() => close()} disabled={!value}>Done</Mini>
        </Foot>
      </PanelBox>
    </>
  );
}
