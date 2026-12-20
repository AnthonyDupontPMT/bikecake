// Relief réel autour d'une route GPX : tuiles d'altitude publiques et gratuites « Terrarium »
// (AWS Open Data, Mapzen ; sources : SRTM, GMTED, ETOPO1, USGS NED…). Seule la zone de la route est demandée.
// altitude (m) = R × 256 + G + B / 256 − 32768.

const TILE_URL = (z: number, x: number, y: number) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
/** Cache à part (garde les tuiles d'une version de l'app à l'autre, et hors ligne). */
export const DEM_CACHE = 'bikecake-dem';
const EARTH_R = 6371000;
const deg = Math.PI / 180;

export interface Geo {
  lat0: number;
  lon0: number;
}

/** Altitude (m) en un point du sol [x, z] (repère de la route GPX, en mètres) ; NaN hors de la zone. */
export type DemSampler = (x: number, z: number) => number;

/** Tuile (x, y) contenant un point, à un niveau de zoom (projection web Mercator). */
export function tileOf(lat: number, lon: number, z: number): [number, number] {
  const n = 2 ** z;
  const x = ((lon + 180) / 360) * n;
  const y = ((1 - Math.log(Math.tan(lat * deg) + 1 / Math.cos(lat * deg)) / Math.PI) / 2) * n;
  return [x, y];
}

/** Repère local de la route (même projection que gpx.ts) → latitude, longitude. */
export function toLatLon(geo: Geo, x: number, z: number): [number, number] {
  const kx = Math.cos(geo.lat0 * deg) * EARTH_R * deg;
  const kz = EARTH_R * deg;
  return [geo.lat0 - z / kz, geo.lon0 + x / kx];
}

/** Zoom le plus fin (≤ 13, ~19 m par pixel) qui couvre la zone en au plus maxTiles tuiles. */
export function chooseZoom(latMin: number, latMax: number, lonMin: number, lonMax: number, maxTiles = 16): number {
  for (let z = 13; z >= 8; z--) {
    const [x0, y0] = tileOf(latMax, lonMin, z);
    const [x1, y1] = tileOf(latMin, lonMax, z);
    if ((Math.floor(x1) - Math.floor(x0) + 1) * (Math.floor(y1) - Math.floor(y0) + 1) <= maxTiles) return z;
  }
  return 8;
}

/** Décode les pixels RGBA d'une tuile Terrarium en altitudes. */
export function decodeTerrarium(rgba: Uint8ClampedArray, size = 256): Float32Array {
  const out = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) out[i] = rgba[i * 4] * 256 + rgba[i * 4 + 1] + rgba[i * 4 + 2] / 256 - 32768;
  return out;
}

async function fetchTile(z: number, x: number, y: number): Promise<Float32Array> {
  const url = TILE_URL(z, x, y);
  let res: Response | undefined;
  const cache = typeof caches !== 'undefined' ? await caches.open(DEM_CACHE).catch(() => undefined) : undefined;
  res = await cache?.match(url);
  if (!res) {
    res = await fetch(url, { mode: 'cors' });
    if (!res.ok) throw new Error(`tuile d'altitude ${z}/${x}/${y} : ${res.status}`);
    cache?.put(url, res.clone()).catch(() => undefined);
  }
  const bmp = await createImageBitmap(await res.blob());
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0);
  bmp.close?.();
  return decodeTerrarium(g.getImageData(0, 0, 256, 256).data);
}

/**
 * Télécharge le relief d'une zone (repère local de la route, en mètres) et renvoie un échantillonneur.
 * Rejette en cas d'échec (hors ligne, réseau) : l'appelant garde alors le relief inventé.
 */
export async function loadDem(geo: Geo, minX: number, maxX: number, minZ: number, maxZ: number): Promise<DemSampler> {
  const [latA, lonA] = toLatLon(geo, minX, maxZ);
  const [latB, lonB] = toLatLon(geo, maxX, minZ);
  const latMin = Math.min(latA, latB), latMax = Math.max(latA, latB);
  const lonMin = Math.min(lonA, lonB), lonMax = Math.max(lonA, lonB);
  const z = chooseZoom(latMin, latMax, lonMin, lonMax);
  const [fx0, fy0] = tileOf(latMax, lonMin, z);
  const [fx1, fy1] = tileOf(latMin, lonMax, z);
  const tx0 = Math.floor(fx0), ty0 = Math.floor(fy0), tx1 = Math.floor(fx1), ty1 = Math.floor(fy1);
  const cols = tx1 - tx0 + 1, rows = ty1 - ty0 + 1;
  const tiles = await Promise.all(
    Array.from({ length: cols * rows }, (_, i) => fetchTile(z, tx0 + (i % cols), ty0 + Math.floor(i / cols))),
  );
  const W = cols * 256;
  const H = rows * 256;
  const grid = new Float32Array(W * H);
  tiles.forEach((t, i) => {
    const ox = (i % cols) * 256, oy = Math.floor(i / cols) * 256;
    for (let r = 0; r < 256; r++) grid.set(t.subarray(r * 256, r * 256 + 256), (oy + r) * W + ox);
  });
  return (x, zz) => {
    const [lat, lon] = toLatLon(geo, x, zz);
    const [tx, ty] = tileOf(lat, lon, z);
    const px = (tx - tx0) * 256 - 0.5, py = (ty - ty0) * 256 - 0.5;
    if (px < 0 || py < 0 || px >= W - 1 || py >= H - 1) return NaN;
    const ix = Math.floor(px), iy = Math.floor(py), fx = px - ix, fy = py - iy;
    const a = grid[iy * W + ix], b = grid[iy * W + ix + 1], c = grid[(iy + 1) * W + ix], d = grid[(iy + 1) * W + ix + 1];
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
}
