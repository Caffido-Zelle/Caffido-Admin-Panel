import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';

export interface MapPoint { lat: number; lng: number }
export interface MapTrack { id: string; color: string; points: MapPoint[]; faded?: boolean }
export interface MapPin extends MapPoint { id: string; label: string; title: string; color: string; kind: 'cafe' | 'stop' | 'rider' }

/** Builds a pin without any HTML text, so an address or a name can never run as code. */
const pinIcon = (p: MapPin) => {
  const el = document.createElement('span');
  el.className = `map-pin map-pin-${p.kind}`;
  el.style.background = p.color;
  el.textContent = p.label;
  return L.divIcon({ html: el, className: 'map-pin-wrap', iconSize: [30, 30], iconAnchor: [15, 15] });
};

/**
 * OpenStreetMap map (Leaflet, no key, no tracking). Draws rider routes and stops, or lets someone place a point.
 */
export function RouteMap({ tracks = [], pins = [], center, onPick, className = 'h-[480px]', fitKey }: { tracks?: MapTrack[]; pins?: MapPin[]; center: MapPoint; onPick?: (p: MapPoint) => void; className?: string; fitKey?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const pick = useRef(onPick);
  const fitted = useRef<string | null>(null);
  useEffect(() => { pick.current = onPick; }, [onPick]);

  useEffect(() => {
    if (!box.current) return;
    const m = L.map(box.current, { zoomControl: true, attributionControl: true }).setView([center.lat, center.lng], 14);
    // OpenStreetMap asks to know which site is loading tiles; this page's address is sent without the path.
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, referrerPolicy: 'strict-origin-when-cross-origin', attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors' }).addTo(m);
    m.attributionControl.setPrefix(false);
    m.on('click', (e) => pick.current?.({ lat: Number(e.latlng.lat.toFixed(6)), lng: Number(e.latlng.lng.toFixed(6)) }));
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(box.current);
    return () => { ro.disconnect(); m.remove(); map.current = null; fitted.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- the map is created once; what it shows is drawn below

  useEffect(() => {
    const m = map.current;
    const g = layer.current;
    if (!m || !g) return;
    g.clearLayers();
    for (const t of tracks) {
      if (t.points.length < 2) continue;
      const line = t.points.map((p) => [p.lat, p.lng] as [number, number]);
      L.polyline(line, { color: '#ffffff', weight: 8, opacity: t.faded ? 0.25 : 0.9, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(g);
      L.polyline(line, { color: t.color, weight: 4.5, opacity: t.faded ? 0.3 : 1, lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(g);
    }
    for (const p of pins) {
      const tip = document.createElement('span');
      tip.textContent = p.title;
      L.marker([p.lat, p.lng], { icon: pinIcon(p), title: p.title, alt: p.title, zIndexOffset: p.kind === 'rider' ? 500 : 0 }).bindTooltip(tip, { direction: 'top', offset: [0, -14] }).addTo(g);
    }
    const all = [...tracks.flatMap((t) => t.points), ...pins].map((p) => [p.lat, p.lng] as [number, number]);
    const key = fitKey ?? 'once';
    if (all.length && fitted.current !== key) {
      fitted.current = key;
      if (all.length === 1) m.setView(all[0]!, 16);
      else m.fitBounds(L.latLngBounds(all), { padding: [44, 44], maxZoom: 16 });
    }
  }, [tracks, pins, fitKey]);

  return <div ref={box} className={`relative z-0 w-full overflow-hidden rounded-2xl border border-line bg-sunk ${onPick ? 'map-pick' : ''} ${className}`} role="application" aria-label="Map" />;
}
