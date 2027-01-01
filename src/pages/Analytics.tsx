import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Kpi, Panel, tooltipStyle, useColors } from '@/components/kit';
import { Badge, Button, ErrorNote, PageHead, Seg, Toggle } from '@/components/ui';
import { type Analytics, api, ok } from '@/lib/api';
import { rs } from '@/lib/format';
import { useSession } from '@/lib/session';

type Period = Analytics['period'];
const short = (paisa: number) => {
  const r = paisa / 100;
  return r >= 1_000_000 ? `${(r / 1_000_000).toFixed(1)}M` : r >= 1000 ? `${Math.round(r / 1000)}k` : String(Math.round(r));
};
const NAMES: Record<string, string> = { web: 'Website', pos: 'Counter', app: 'App', foodpanda: 'Foodpanda', pickup: 'Pickup', delivery: 'Delivery', dinein: 'Dine-in' };

/** Spreadsheet-friendly CSV (quotes doubled, formulas neutralised). */
const csv = (rows: (string | number | null)[][]) =>
  rows.map((r) => r.map((v) => {
    const s = v === null ? '' : String(v);
    const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  }).join(',')).join('\n');
const download = (name: string, text: string) => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([`\uFEFF${text}`], { type: 'text/csv;charset=utf-8' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

/** Reports & analytics: sales, product performance and profitability, ingredient use, retention and campaigns. */
export function AnalyticsPage() {
  const { branchId, branches } = useSession();
  const c = useColors();
  const [period, setPeriod] = useState<Period>('daily');
  const [thisBranch, setThisBranch] = useState(false);
  const q = useQuery({
    queryKey: ['analytics', period, thisBranch ? branchId : 'all'],
    queryFn: async () => ok(await api.GET('/admin/analytics', { params: { query: { period, ...(thisBranch ? { branchId } : {}) } } })),
  });
  const a = q.data;
  const exportCsv = () => {
    if (!a) return;
    const lines = [
      ['Caffido report', period, thisBranch ? (branches.find((b) => b.id === branchId)?.name ?? '') : 'All branches'],
      [],
      ['Period', 'Orders', 'Revenue (Rs.)'],
      ...a.series.map((s) => [s.label, s.orders, s.revenue / 100]),
      [],
      ['Product', 'Sold', 'Revenue (Rs.)', 'Ingredient cost (Rs.)', 'Margin %'],
      ...a.products.map((p) => [p.name, p.sold, p.revenue / 100, p.cost === null ? null : p.cost / 100, p.marginPct]),
    ];
    download(`caffido-${period}-${new Date().toISOString().slice(0, 10)}.csv`, csv(lines));
  };
  return (
    <>
      <PageHead title="Reports & analytics" sub="Sales, product performance and retention. Cancelled orders are left out.">
        {branches.length > 1 && <label className="flex items-center gap-2 text-sm"><Toggle label="This branch only" checked={thisBranch} onChange={setThisBranch} /> This branch only</label>}
        <Button tone="ghost" className="h-11" disabled={!a} onClick={exportCsv}><Download size={15} /> Export CSV</Button>
        <Seg options={[{ value: 'daily', label: 'Daily' }, { value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' }] as const} value={period} onChange={setPeriod} />
      </PageHead>
      <ErrorNote error={q.error} />
      {a && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-4 xl:grid-cols-5">
            <Kpi label="Revenue" value={rs(a.totals.revenue)} />
            <Kpi label="Orders" value={a.totals.orders.toLocaleString()} />
            <Kpi label="Average order" value={rs(a.totals.averageOrder)} />
            <Kpi label="Discounts given" value={rs(a.totals.discounts)} />
            <Kpi label="Sales tax collected" value={rs(a.totals.tax)} />
          </div>
          <Panel title={`${period[0]!.toUpperCase() + period.slice(1)} sales`}>
            <div className="h-64">
              <ResponsiveContainer>
                <BarChart data={a.series} margin={{ left: -10 }}>
                  <CartesianGrid vertical={false} stroke={c.line} />
                  <XAxis dataKey="label" tick={{ fill: c.mute, fontSize: 11 }} tickLine={false} axisLine={false} />
                  <YAxis tick={{ fill: c.mute, fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={short} />
                  <Tooltip {...tooltipStyle(c)} formatter={(v) => rs(Number(v))} cursor={{ fill: c.line, opacity: 0.4 }} />
                  <Bar dataKey="revenue" name="Revenue" fill={c.warn} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {([['Channel', a.channels], ['How', a.methods]] as const).map(([t, mix]) => (
                <div key={t} className="rounded-[14px] border border-line p-3">
                  <p className="mb-2 text-xs font-semibold text-mute">{t}</p>
                  {mix.map((m) => (
                    <div key={m.key} className="mb-1.5">
                      <div className="flex justify-between text-xs"><span>{NAMES[m.key] ?? m.key}</span><span className="text-mute">{m.orders} · {rs(m.revenue)}</span></div>
                      <div className="mt-1 h-1.5 rounded-full bg-line"><div className="h-full rounded-full bg-caramel" style={{ width: `${a.totals.revenue ? (m.revenue / a.totals.revenue) * 100 : 0}%` }} /></div>
                    </div>
                  ))}
                  {mix.length === 0 && <p className="text-xs text-mute">No orders.</p>}
                </div>
              ))}
            </div>
          </Panel>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Panel title="Product performance & profitability">
              <div className="max-h-96 overflow-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-panel"><tr className="text-left text-xs uppercase tracking-wider text-mute"><th className="py-2">Product</th><th>Sold</th><th>Revenue</th><th>Margin</th></tr></thead>
                  <tbody>
                    {a.products.map((p) => (
                      <tr key={p.name} className="border-t border-line">
                        <td className="py-2 font-medium">{p.name}{p.deal && <span className="ml-1 text-xs text-mute">deal</span>}</td>
                        <td>{p.sold}</td>
                        <td>{rs(p.revenue)}</td>
                        <td>{p.marginPct === null ? <span className="text-xs text-mute" title="Add a recipe in Inventory → Recipes">No recipe</span> : <Badge tone={p.marginPct >= 70 ? 'ok' : p.marginPct >= 50 ? 'warn' : 'bad'}>{p.marginPct}%</Badge>}</td>
                      </tr>
                    ))}
                    {a.products.length === 0 && <tr><td colSpan={4} className="py-6 text-center text-mute">No sales in this period.</td></tr>}
                  </tbody>
                </table>
              </div>
            </Panel>
            <Panel title="Ingredient use (last 7 days)">
              {a.consumption.length === 0 ? (
                <p className="text-sm text-mute">Nothing recorded yet. Add recipes in Inventory → Recipes; stock is then taken off as orders are marked ready.</p>
              ) : (
                <div className="h-72">
                  <ResponsiveContainer>
                    <BarChart data={a.consumption} layout="vertical" margin={{ left: 20 }}>
                      <CartesianGrid horizontal={false} stroke={c.line} />
                      <XAxis type="number" tick={{ fill: c.mute, fontSize: 11 }} axisLine={false} tickLine={false} tickFormatter={short} />
                      <YAxis type="category" dataKey="ingredient" tick={{ fill: c.ink, fontSize: 11 }} width={120} axisLine={false} tickLine={false} />
                      <Tooltip {...tooltipStyle(c)} formatter={(v, _n, p) => [`${rs(Number(v))} · ${(p.payload as { qty: number; unit: string }).qty} ${(p.payload as { unit: string }).unit}`, 'Cost']} cursor={{ fill: c.line, opacity: 0.4 }} />
                      <Bar dataKey="cost" fill={c.acc} radius={[0, 6, 6, 0]} barSize={16} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Panel>
            <Panel title="Do new customers come back?">
              <div className="h-56">
                <ResponsiveContainer>
                  <LineChart
                    data={(['week1', 'week2', 'week4', 'week8'] as const).map((k, i) => ({ w: ['1 week', '2 weeks', '4 weeks', '8 weeks'][i], ...Object.fromEntries(a.retention.map((r) => [r.month, r[k]])) }))}
                    margin={{ left: -15 }}
                  >
                    <CartesianGrid vertical={false} stroke={c.line} />
                    <XAxis dataKey="w" tick={{ fill: c.mute, fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fill: c.mute, fontSize: 11 }} axisLine={false} tickLine={false} unit="%" domain={[0, 100]} />
                    <Tooltip {...tooltipStyle(c)} formatter={(v) => `${v}%`} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    {a.retention.map((r, i) => <Line key={r.month} dataKey={r.month} name={`${r.month} (${r.customers})`} stroke={[c.mute, c.warn, c.caramel][i]} strokeWidth={i === 2 ? 2.5 : 2} dot connectNulls />)}
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <p className="mt-2 text-xs text-mute">Each line is customers whose first order was in that month (number in brackets): the share who ordered again within 1, 2, 4 and 8 weeks.</p>
            </Panel>
            <Panel title="Campaign performance">
              <div className="space-y-3">
                {a.campaigns.map((k) => (
                  <div key={k.name}>
                    <div className="flex justify-between text-sm"><span className="font-medium">{k.name}</span><span className="text-mute">{k.orders} orders · {rs(k.revenue)}</span></div>
                    <div className="mt-1.5 h-1.5 rounded-full bg-line"><div className="h-full rounded-full bg-warn" style={{ width: `${Math.min(100, (k.revenue / Math.max(1, a.campaigns[0]!.revenue)) * 100)}%` }} /></div>
                    <p className="mt-1 text-xs text-mute">{rs(k.discount)} given in discounts</p>
                  </div>
                ))}
                {a.campaigns.length === 0 && <p className="text-sm text-mute">No coupon codes used in this period.</p>}
              </div>
            </Panel>
          </div>
        </>
      )}
    </>
  );
}
