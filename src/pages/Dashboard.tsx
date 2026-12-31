import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { PhoneCall } from 'lucide-react';
import { useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Kpi, Panel, pctChange, tooltipStyle, useColors } from '@/components/kit';
import { Badge, ErrorNote, PageHead, Seg } from '@/components/ui';
import { api, ok } from '@/lib/api';
import { rs } from '@/lib/format';
import { useLiveOrders } from '@/lib/live';
import { useSession } from '@/lib/session';

// Routes are built from the nav list, so paths are plain strings.
const ORDERS: string = '/orders';
const BRANCHES: string = '/branch';
type Days = '7' | '30' | '90';

const greeting = () => {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
  return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
};
const shortDay = (d: string) => new Date(`${d}T12:00:00+05:00`).toLocaleDateString('en-PK', { day: 'numeric', month: 'short' });
const hourLabel = (h: number) => `${((h + 11) % 12) + 1}${h < 12 ? 'a' : 'p'}`;
const compact = (paisa: number) => {
  const r = paisa / 100;
  return r >= 1e6 ? `${(r / 1e6).toFixed(1)}M` : r >= 1e3 ? `${Math.round(r / 1e3)}k` : String(Math.round(r));
};

export function Dashboard() {
  const { me, branchId, can } = useSession();
  const [days, setDays] = useState<Days>('30');
  const c = useColors();
  useLiveOrders(branchId);
  const today = useQuery({
    queryKey: ['today', branchId],
    enabled: !!branchId && can('orders.read'),
    refetchInterval: 60_000,
    queryFn: async () => ok(await api.GET('/admin/branches/{branchId}/today', { params: { path: { branchId } } })),
  });
  const report = useQuery({
    queryKey: ['overview', days],
    enabled: can('reports.read'),
    queryFn: async () => ok(await api.GET('/admin/overview', { params: { query: { days } } })),
  });
  const r = report.data;
  const t = today.data;
  const open = t ? Object.entries(t.byStatus).filter(([s]) => !['delivered', 'collected', 'cancelled'].includes(s)).reduce((n, [, v]) => n + v, 0) : 0;
  const best = r?.topItems ?? [];

  return (
    <>
      <PageHead title="Overview" sub={`Good ${greeting()}, ${me.name.split(' ')[0]}. Here’s how Caffido is doing.`}>
        {can('reports.read') && <Seg options={[{ value: '7', label: '7D' }, { value: '30', label: '30D' }, { value: '90', label: '90D' }] as const} value={days} onChange={setDays} />}
      </PageHead>
      <ErrorNote error={report.error ?? today.error} />
      {t && t.waitingForCall > 0 && (
        <Link to={ORDERS} className="mb-5 flex items-center gap-3 rounded-[14px] border border-warn/40 bg-warn/10 px-4 py-3 text-sm">
          <PhoneCall size={17} className="text-warn" />
          <b>{t.waitingForCall} new cash {t.waitingForCall === 1 ? 'order needs' : 'orders need'} a confirmation call</b>
          <span className="ml-auto font-semibold text-caramel">Review →</span>
        </Link>
      )}

      {r && (
        <>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <Kpi label="Total revenue" value={rs(r.current.revenue)} change={pctChange(r.current.revenue, r.previous.revenue)} />
            <Kpi label="Total orders" value={r.current.orders.toLocaleString()} change={pctChange(r.current.orders, r.previous.orders)} />
            <Kpi label="Average order value" value={rs(r.current.averageTicket)} change={pctChange(r.current.averageTicket, r.previous.averageTicket)} />
            <Kpi label="Customers (by phone)" value={r.current.customers.toLocaleString()} change={pctChange(r.current.customers, r.previous.customers)} />
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <Panel title="Revenue trend" className="lg:col-span-2" right={<Badge tone="ok">{open} open now</Badge>}>
              <div className="h-72">
                <ResponsiveContainer>
                  <AreaChart data={r.trend.map((d) => ({ ...d, label: shortDay(d.day) }))} margin={{ left: -10, right: 8 }}>
                    <defs>
                      <linearGradient id="rev" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stopColor={c.warn} stopOpacity={0.45} />
                        <stop offset="1" stopColor={c.warn} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke={c.line} />
                    <XAxis dataKey="label" tick={{ fill: c.mute, fontSize: 11 }} tickLine={false} axisLine={false} interval={Math.max(0, Math.floor(r.trend.length / 7) - 1)} />
                    <YAxis tick={{ fill: c.mute, fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={compact} />
                    <Tooltip {...tooltipStyle(c)} formatter={(v) => [rs(Number(v)), 'Revenue']} />
                    <Area type="monotone" dataKey="revenue" stroke={c.caramel} strokeWidth={2.5} fill="url(#rev)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Panel>
            <Panel title="Best-selling products">
              {best.length === 0 ? (
                <p className="text-sm text-mute">No sales in this period yet.</p>
              ) : (
                <div className="space-y-3">
                  {best.slice(0, 6).map((b, i) => (
                    <div key={b.name}>
                      <div className="flex justify-between gap-2 text-sm">
                        <span className="truncate font-medium">{i + 1}. {b.name}</span>
                        <span className="shrink-0 text-mute">{b.quantity} sold</span>
                      </div>
                      <div className="mt-1.5 h-1.5 rounded-full bg-line">
                        <div className="h-full rounded-full bg-acc" style={{ width: `${(b.revenue / (best[0]?.revenue || 1)) * 100}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Panel title="Peak hours" right={<span className="text-xs text-mute">Orders by hour · average per day</span>}>
              {r.peakHours.length === 0 ? <p className="text-sm text-mute">Turned off in Settings → Automation → Busy-hour forecast.</p> : (
              <div className="h-60">
                <ResponsiveContainer>
                  <BarChart data={r.peakHours.map((h) => ({ ...h, label: hourLabel(h.hour) }))} margin={{ left: -20 }}>
                    <CartesianGrid vertical={false} stroke={c.line} />
                    <XAxis dataKey="label" tick={{ fill: c.mute, fontSize: 11 }} tickLine={false} axisLine={false} interval={2} />
                    <YAxis tick={{ fill: c.mute, fontSize: 11 }} tickLine={false} axisLine={false} allowDecimals />
                    <Tooltip {...tooltipStyle(c)} cursor={{ fill: c.line, opacity: 0.4 }} formatter={(v) => [v, 'Orders per day']} />
                    <Bar dataKey="averageOrders" radius={[6, 6, 0, 0]}>
                      {r.peakHours.map((h) => {
                        const max = Math.max(...r.peakHours.map((x) => x.averageOrders));
                        return <Cell key={h.hour} fill={max > 0 && h.averageOrders >= max * 0.75 ? c.caramel : c.warn} />;
                      })}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              )}
            </Panel>
            <Panel title="Branch performance" right={can('branches.ops.update') ? <Link to={BRANCHES} className="text-xs font-semibold text-caramel">Manage →</Link> : undefined}>
              <div className="h-60">
                <ResponsiveContainer>
                  <BarChart data={r.branchPerformance.map((b) => ({ name: b.name, revenue: b.revenue }))} layout="vertical" margin={{ left: 10 }}>
                    <CartesianGrid horizontal={false} stroke={c.line} />
                    <XAxis type="number" tick={{ fill: c.mute, fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={compact} />
                    <YAxis type="category" dataKey="name" tick={{ fill: c.ink, fontSize: 12 }} tickLine={false} axisLine={false} width={110} />
                    <Tooltip {...tooltipStyle(c)} formatter={(v) => [rs(Number(v)), 'Revenue']} cursor={{ fill: c.line, opacity: 0.4 }} />
                    <Bar dataKey="revenue" fill={c.acc} radius={[0, 8, 8, 0]} barSize={22} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>
        </>
      )}

      {!can('reports.read') && t && (
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <Kpi label="Orders today" value={String(t.orders)} />
          <Kpi label="Revenue today" value={rs(t.revenue)} />
          <Kpi label="Average order" value={rs(t.averageTicket)} />
          <Kpi label="Open now" value={String(open)} />
        </div>
      )}
    </>
  );
}
