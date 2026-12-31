import { useQuery } from '@tanstack/react-query';
import { Bike, Clock, MapPin, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { DateInput, localToday } from '@/components/pickers';
import { type MapPin as Pin, type MapTrack, RouteMap } from '@/components/RouteMap';
import { Badge, Button, Empty, ErrorNote, Modal } from '@/components/ui';
import { api, ok } from '@/lib/api';
import { statusLabel } from '@/lib/format';
import { useSession } from '@/lib/session';

const COLORS = ['#c2410c', '#0f766e', '#7c3aed', '#be185d', '#1d4ed8', '#a16207', '#4d7c0f', '#0e7490'];
const KARACHI = { lat: 24.9207, lng: 67.1327 };
const loadDay = async (id: string, date: string) => ok(await api.GET('/branches/{id}/routes', { params: { path: { id }, query: date ? { date } : {} } }));
type Day = Awaited<ReturnType<typeof loadDay>>;
type Stop = Day['riders'][number]['stops'][number];

const clock = (iso: string | null) => (iso ? new Intl.DateTimeFormat('en-PK', { timeZone: 'Asia/Karachi', hour: 'numeric', minute: '2-digit' }).format(new Date(iso)) : '—');
const km = (m: number) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`);
const cafePin = (c: Day['cafe']): Pin[] => (c ? [{ lat: c.lat, lng: c.lng, id: 'cafe', label: '☕', title: c.name, color: '#70401f', kind: 'cafe' }] : []);
const took = (s: Stop) => (s.pickedUpAt && s.deliveredAt ? Math.max(1, Math.round((Date.parse(s.deliveredAt) - Date.parse(s.pickedUpAt)) / 60_000)) : null);

/** Every rider's route for one day, with the drops in order. Click a rider to follow only their route. */
export function DayRoutes() {
  const { branchId } = useSession();
  const [date, setDate] = useState('');
  const [only, setOnly] = useState<string | null>(null);
  const [order, setOrder] = useState<{ id: string; number: string } | null>(null);
  const q = useQuery({ queryKey: ['routes', branchId, date], refetchInterval: date ? false : 20_000, queryFn: () => loadDay(branchId, date) });
  const d = q.data;
  const riders = d?.riders ?? [];
  const color = (id: string) => COLORS[Math.max(0, riders.findIndex((r) => r.riderId === id)) % COLORS.length]!;
  const shown = only && riders.some((r) => r.riderId === only) ? riders.filter((r) => r.riderId === only) : riders;
  const tracks: MapTrack[] = shown.map((r) => ({ id: r.riderId, color: color(r.riderId), points: r.points }));
  const pins: Pin[] = [
    ...cafePin(d?.cafe ?? null),
    ...shown.flatMap((r) => r.stops.flatMap((s, i) => (s.droppedAt ? [{ lat: s.droppedAt.lat, lng: s.droppedAt.lng, id: s.orderId, label: String(i + 1), title: `${s.number} · ${r.name} · ${clock(s.deliveredAt)}`, color: color(r.riderId), kind: 'stop' as const }] : []))),
  ];
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="w-56"><DateInput value={d?.date ?? date} onChange={(e) => { setDate(e.target.value); setOnly(null); }} max={localToday()} aria-label="Day" /></div>
          <Button tone="quiet" className="!px-3" busy={q.isFetching} onClick={() => void q.refetch()}>{!q.isFetching && <RefreshCw size={15} />} Refresh</Button>
          {only && <Button tone="ghost" className="!h-9" onClick={() => setOnly(null)}>Show every rider</Button>}
        </div>
        <ErrorNote error={q.error} />
        <RouteMap className="h-[min(68dvh,640px)]" center={d?.cafe ?? KARACHI} tracks={tracks} pins={pins} fitKey={`${d?.date ?? ''}:${only ?? 'all'}:${riders.length > 0}`} />
        <p className="mt-2 text-xs text-mute">A day runs from 5 am to 5 am, so late-night deliveries stay with the evening they belong to. Routes are kept for 90 days.</p>
      </div>
      <div className="space-y-3">
        {d && riders.length === 0 && <Empty>No deliveries on this day.</Empty>}
        {riders.map((r) => (
          <section key={r.riderId} className={`card p-4 transition ${only === r.riderId ? 'ring-2 ring-warn' : ''}`}>
            <button type="button" aria-pressed={only === r.riderId} onClick={() => setOnly(only === r.riderId ? null : r.riderId)} className="flex w-full items-center gap-3 text-left">
              <span className="grid size-10 place-items-center rounded-full text-white" style={{ background: color(r.riderId) }}><Bike size={18} /></span>
              <span className="min-w-0 flex-1"><b className="block truncate">{r.name}</b><span className="text-xs text-mute">{r.points.length ? `${km(r.distanceM)} · ${clock(r.firstAt)} – ${clock(r.lastAt)}` : 'No location was shared'}</span></span>
              <Badge tone="acc">{r.stops.length} order{r.stops.length === 1 ? '' : 's'}</Badge>
            </button>
            {r.stops.length > 0 && (
              <ol className="mt-3 space-y-1 border-t border-line pt-2">
                {r.stops.map((s, i) => (
                  <li key={s.orderId}>
                    <button type="button" onClick={() => setOrder({ id: s.orderId, number: s.number })} className="flex w-full items-start gap-3 rounded-xl px-2 py-2 text-left text-sm hover:bg-sunk">
                      <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold text-white" style={{ background: color(r.riderId) }}>{i + 1}</span>
                      <span className="min-w-0 flex-1"><b>{s.number}</b>{s.address && <span className="block truncate text-xs text-mute">{s.address}</span>}</span>
                      <span className="shrink-0 text-right text-xs text-mute">{s.deliveredAt ? clock(s.deliveredAt) : statusLabel(s.status)}{took(s) !== null && <span className="block">{took(s)} min</span>}</span>
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </section>
        ))}
      </div>
      {order && <OrderRoute id={order.id} number={order.number} onClose={() => setOrder(null)} />}
    </div>
  );
}

/** The complete way one order went, from the counter to the customer's door. */
export function OrderRoute({ id, number, onClose }: { id: string; number: string; onClose: () => void }) {
  const q = useQuery({ queryKey: ['order-route', id], retry: false, refetchInterval: (x) => (x.state.data && !x.state.data.stop.deliveredAt ? 15_000 : false), queryFn: async () => ok(await api.GET('/orders/{id}/route', { params: { path: { id } } })) });
  const r = q.data;
  const last = r?.points[r.points.length - 1];
  const pins: Pin[] = r
    ? [
        ...cafePin(r.cafe),
        ...(r.stop.droppedAt ? [{ lat: r.stop.droppedAt.lat, lng: r.stop.droppedAt.lng, id: 'drop', label: '✓', title: `Delivered ${clock(r.stop.deliveredAt)}`, color: '#3f7d4e', kind: 'stop' as const }] : last ? [{ lat: last.lat, lng: last.lng, id: 'rider', label: '🛵', title: r.rider?.name ?? 'Rider', color: '#c2410c', kind: 'rider' as const }] : []),
      ]
    : [];
  return (
    <Modal open onClose={onClose} title={`Route of ${number}`} width="max-w-3xl">
      {q.error && <p className="py-8 text-center text-sm text-mute">No rider has taken this order yet, so there is no route to show.</p>}
      {q.isPending && <p className="py-8 text-center text-sm text-mute">Loading…</p>}
      {r && (
        <>
          <div className="mb-4 flex flex-wrap gap-x-8 gap-y-2 text-sm">
            <span className="flex items-center gap-2"><Bike size={16} className="text-caramel" /><b>{r.rider?.name ?? 'Rider'}</b></span>
            {r.distanceM > 0 && <span className="flex items-center gap-2"><MapPin size={16} className="text-caramel" />{km(r.distanceM)} ridden</span>}
            {r.minutes !== null && <span className="flex items-center gap-2"><Clock size={16} className="text-caramel" />{r.minutes} min{r.stop.deliveredAt ? '' : ' so far'}</span>}
          </div>
          <RouteMap className="h-96" center={r.cafe ?? KARACHI} tracks={[{ id: 'order', color: '#c2410c', points: r.points }]} pins={pins} fitKey={id} />
          {r.points.length < 2 && <p className="mt-2 text-xs text-mute">The rider’s phone didn’t share enough positions on this trip to draw a line.</p>}
          <ol className="mt-4 grid gap-2 text-sm sm:grid-cols-3">
            {([['Given to rider', r.stop.assignedAt], ['Left the café', r.stop.pickedUpAt], ['Delivered', r.stop.deliveredAt]] as const).map(([label, at]) => (
              <li key={label} className={`rounded-xl border p-3 ${at ? 'border-line' : 'border-dashed border-line text-mute'}`}><span className="block text-xs text-mute">{label}</span><b>{clock(at)}</b></li>
            ))}
          </ol>
          {r.stop.address && <p className="mt-3 flex items-start gap-1.5 text-sm text-mute"><MapPin size={15} className="mt-0.5 shrink-0" />{r.stop.address}</p>}
        </>
      )}
    </Modal>
  );
}
