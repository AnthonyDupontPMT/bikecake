// Import GPX : une vraie route (trace + altitude) devient un parcours BikeCake.

import type { Route, Segment } from './route';

export class GpxError extends Error {}

const R = 6_371_000;
const rad = (d: number) => (d * Math.PI) / 180;

function haversine(a: [number, number], b: [number, number]): number {
  const dLat = rad(b[0] - a[0]);
  const dLon = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

interface Raw { lat: number; lon: number; ele?: number }

function readPoints(xml: string): Raw[] {
  const out: Raw[] = [];
  for (const m of xml.matchAll(/<(trkpt|rtept)\b([^>]*?)(\/>|>([\s\S]*?)<\/\1>)/gi)) {
    const a = m[2];
    const lat = parseFloat(a.match(/\blat\s*=\s*["']([^"']+)["']/i)?.[1] ?? '');
    const lon = parseFloat(a.match(/\blon\s*=\s*["']([^"']+)["']/i)?.[1] ?? '');
    const ele = parseFloat(m[4]?.match(/<ele>\s*([^<]+?)\s*<\/ele>/i)?.[1] ?? '');
    if (Number.isFinite(lat) && Number.isFinite(lon)) out.push({ lat, lon, ele: Number.isFinite(ele) ? ele : undefined });
  }
  return out;
}

const STEP_M = 20;
const MAX_GRADE = 20;

/** Lit un GPX et en fait un parcours : distances, altitude lissée, tracé au sol, montée principale. */
export function parseGpx(xml: string, id = `gpx-${Date.now()}`): Route {
  if (!/<gpx[\s>]/i.test(xml)) throw new GpxError('ce fichier n’est pas un GPX');
  const raw = readPoints(xml);
  if (raw.length < 2) throw new GpxError('aucune trace dans ce fichier');
  const withEle = raw.filter((p) => p.ele !== undefined).length;
  if (withEle < raw.length * 0.5) throw new GpxError('ce GPX n’a pas d’altitude : impossible de calculer les pentes');

  // Distances cumulées ; points en double retirés.
  const pts: { d: number; lat: number; lon: number; ele: number }[] = [];
  let lastEle = raw.find((p) => p.ele !== undefined)!.ele!;
  for (const p of raw) {
    const ele = p.ele ?? lastEle;
    lastEle = ele;
    const prev = pts[pts.length - 1];
    const step = prev ? haversine([prev.lat, prev.lon], [p.lat, p.lon]) : 0;
    if (prev && step < 0.5) continue;
    pts.push({ d: prev ? prev.d + step : 0, lat: p.lat, lon: p.lon, ele });
  }
  const length = pts[pts.length - 1].d;
  if (length < 500) throw new GpxError('trace trop courte (moins de 500 m)');
  if (length > 300_000) throw new GpxError('trace trop longue (plus de 300 km)');

  // Rééchantillonnage tous les 20 m.
  const n = Math.floor(length / STEP_M);
  const ele: number[] = [];
  const lat: number[] = [];
  const lon: number[] = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const d = Math.min(length, i * STEP_M);
    while (j < pts.length - 2 && pts[j + 1].d < d) j++;
    const a = pts[j];
    const b = pts[j + 1];
    const f = (d - a.d) / (b.d - a.d || 1);
    ele.push(a.ele + (b.ele - a.ele) * f);
    lat.push(a.lat + (b.lat - a.lat) * f);
    lon.push(a.lon + (b.lon - a.lon) * f);
  }
  // Lissage de l'altitude (le GPS est bruité) : moyenne glissante sur ±60 m, deux passes.
  let sm = ele;
  for (let pass = 0; pass < 2; pass++) {
    sm = sm.map((_, i) => {
      let s = 0, c = 0;
      for (let k = Math.max(0, i - 3); k <= Math.min(sm.length - 1, i + 3); k++) { s += sm[k]; c++; }
      return s / c;
    });
  }
  // Pentes plafonnées à ±20 % (au-delà, c'est presque toujours une erreur d'altitude).
  for (let i = 1; i < sm.length; i++) {
    const max = (STEP_M * MAX_GRADE) / 100;
    sm[i] = Math.min(sm[i - 1] + max, Math.max(sm[i - 1] - max, sm[i]));
  }
  const points: [number, number][] = sm.map((e, i) => [Math.min(length, i * STEP_M), Math.round(e * 10) / 10]);
  if (points[points.length - 1][0] < length) points.push([length, points[points.length - 1][1]]);

  // Tracé au sol en mètres (projection locale).
  const lat0 = lat[0];
  const lon0 = lon[0];
  const kx = Math.cos(rad(lat0)) * R * (Math.PI / 180);
  const kz = R * (Math.PI / 180);
  const shape: [number, number][] = lat.map((la, i) => [(lon[i] - lon0) * kx, -(la - lat0) * kz]);

  const startEnd = haversine([lat[0], lon[0]], [lat[lat.length - 1], lon[lon.length - 1]]);
  const name = xml.match(/<name>\s*(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?\s*<\/name>/i)?.[1]?.trim();
  const route: Route = {
    id,
    name: decode(name || 'Route importée').slice(0, 60),
    source: 'gpx',
    loop: startEnd < 150,
    points,
    shape,
    geo: { lat0, lon0 },
  };
  const climb = mainClimb(route);
  if (climb) route.segments = [climb];
  return route;
}

const decode = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/**
 * La plus grosse montée (au moins 30 m de dénivelé), comme segment chronométré.
 * Une montée s'arrête dès que la route redescend de plus de 10 m sous son point haut.
 */
export function mainClimb(route: Route): Segment | null {
  const p = route.points;
  const e = (i: number) => p[i][1];
  let best: { s: number; t: number; gain: number } | null = null;
  let s = 0;
  let top = 0;
  const close = () => {
    const gain = e(top) - e(s);
    if (top > s && gain >= 30 && (!best || gain > best.gain)) best = { s, t: top, gain };
  };
  for (let i = 1; i < p.length; i++) {
    if (e(i) > e(top)) top = i;
    if (e(i) < e(top) - 10) {
      close();
      s = i;
      top = i;
    } else if (e(i) < e(s) && e(top) - e(s) < 10) {
      s = i;
      top = i;
    }
  }
  close();
  const b = best as { s: number; t: number; gain: number } | null;
  if (!b) return null;
  // Élague les faux plats (< 2 % sur 200 m) au début et à la fin de la montée.
  const slope = (i: number, j: number) => ((e(j) - e(i)) / (p[j][0] - p[i][0] || 1)) * 100;
  const ahead = (i: number) => { let j = i; while (j < b.t && p[j][0] - p[i][0] < 200) j++; return j; };
  const behind = (i: number) => { let j = i; while (j > b.s && p[i][0] - p[j][0] < 200) j--; return j; };
  let s0 = b.s;
  while (s0 < b.t && slope(s0, ahead(s0)) < 2) s0++;
  let t0 = b.t;
  while (t0 > s0 && slope(behind(t0), t0) < 2) t0--;
  if (e(t0) - e(s0) < 30) return null;
  return { id: `${route.id}-montee`, name: 'Montée principale', startM: p[s0][0], endM: p[t0][0] };
}
