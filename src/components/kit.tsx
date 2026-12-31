import { type ReactNode, useEffect, useState } from 'react';

/** Theme colours as CSS values, for charts. Updates when the theme changes. */
export function useColors() {
  const read = () => {
    const s = getComputedStyle(document.documentElement);
    const c = (n: string) => `rgb(${s.getPropertyValue(`--${n}`).trim().split(/\s+/).join(',')})`;
    return { acc: c('acc'), warn: c('warn'), caramel: c('caramel'), line: c('line'), mute: c('mute'), ink: c('ink'), ok: c('ok'), bad: c('bad'), panel: c('panel') };
  };
  const [colors, setColors] = useState(read);
  useEffect(() => {
    const o = new MutationObserver(() => setTimeout(() => setColors(read()), 30));
    o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => o.disconnect();
  }, []);
  return colors;
}

export const tooltipStyle = (c: ReturnType<typeof useColors>) => ({
  contentStyle: { background: c.panel, border: `1px solid ${c.line}`, borderRadius: 12, fontSize: 12, color: c.ink, boxShadow: '0 8px 24px rgba(0,0,0,.15)' },
  itemStyle: { color: c.ink },
  labelStyle: { color: c.mute },
});

export function Panel({ title, right, children, className = '' }: { title?: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card p-5 ${className}`}>
      {(title || right) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="serif text-lg">{title}</h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

/** A headline number with its change against the previous period. */
export function Kpi({ label, value, change }: { label: string; value: string; change?: number | null }) {
  return (
    <section className="card p-5">
      <p className="text-xs font-medium text-mute">{label}</p>
      <p className="serif mt-2 whitespace-nowrap text-[26px] leading-none">{value}</p>
      {change != null && Number.isFinite(change) && (
        <p className={`mt-2 text-xs font-semibold ${change >= 0 ? 'text-ok' : 'text-bad'}`}>
          {change >= 0 ? '▲' : '▼'} {Math.abs(change).toFixed(1)}% <span className="font-normal text-mute">vs previous period</span>
        </p>
      )}
    </section>
  );
}

export const pctChange = (now: number, before: number) => (before > 0 ? ((now - before) / before) * 100 : null);
