// Décors des mondes (construits en code, aucun fichier à télécharger) : la ville, la côte, la montagne.
// Le Vallon garde ses prés et ses bosquets (construits dans world3d). Tout est instancié : quelques appels
// de dessin par sorte d'objet, même avec des centaines d'immeubles ou de rochers.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng, terrainHeight, type Track } from './track';

export interface DecorCtx {
  scene: THREE.Scene;
  track: Track;
  low: boolean;
  /** Emprise du terrain (pour la mer). */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number; margin: number };
  textures: THREE.Texture[];
}

const V = new THREE.Vector3();
const Q = new THREE.Quaternion();
const S = new THREE.Vector3();
const M = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);

/** Point au bord de la route : à `off` mètres à gauche (−) ou à droite (+) du point à la distance d. */
function beside(track: Track, d: number, off: number) {
  const p = track.at(d);
  return { x: p.x - Math.sin(p.heading) * off, z: p.z + Math.cos(p.heading) * off, heading: p.heading, roadY: p.y };
}

function mat(low: boolean, color: string, rough = 0.85, metal = 0, extra: THREE.MeshStandardMaterialParameters = {}): THREE.Material {
  return low ? new THREE.MeshLambertMaterial({ color, ...(extra.emissive ? { emissive: extra.emissive } : {}) }) : new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
}

/** Mer (côte) ou port (ville) : un plan d'eau à l'altitude de la mer. */
export function addSea(ctx: DecorCtx) {
  const { bounds: b, track, low } = ctx;
  const W = b.maxX - b.minX + b.margin * 4, D = b.maxZ - b.minZ + b.margin * 4;
  const g = new THREE.PlaneGeometry(W, D, 1, 1);
  g.rotateX(-Math.PI / 2);
  g.translate((b.minX + b.maxX) / 2, track.seaLevel, (b.minZ + b.maxZ) / 2);
  const m = low
    ? new THREE.MeshLambertMaterial({ color: '#3e93c9' })
    : new THREE.MeshStandardMaterial({ color: '#2a7aa8', roughness: 0.12, metalness: 0.35, envMapIntensity: 1.2 });
  if (!low) {
    // Vaguelettes : une texture de bruit en relief, répétée tous les 40 m
    const t = rippleTexture();
    t.repeat.set(W / 40, D / 40);
    ctx.textures.push(t);
    (m as THREE.MeshStandardMaterial).normalMap = t;
    (m as THREE.MeshStandardMaterial).normalScale = new THREE.Vector2(0.35, 0.35);
  }
  const sea = new THREE.Mesh(g, m);
  sea.receiveShadow = !low;
  sea.name = 'mer';
  ctx.scene.add(sea);
  return sea;
}

function rippleTexture(): THREE.Texture {
  const N = 128;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  const img = g.createImageData(N, N);
  const r = rng(7);
  const h = new Float32Array(N * N).map(() => r());
  // flou circulaire, puis normales
  const blur = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let s = 0;
    for (let k = -2; k <= 2; k++) s += h[((y + k + N) % N) * N + x] + h[y * N + ((x + k + N) % N)];
    blur[y * N + x] = s / 10;
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = blur[y * N + ((x + 1) % N)] - blur[y * N + ((x - 1 + N) % N)];
    const dy = blur[((y + 1) % N) * N + x] - blur[((y - 1 + N) % N) * N + x];
    const i = (y * N + x) * 4;
    img.data[i] = 128 + dx * 600;
    img.data[i + 1] = 128 + dy * 600;
    img.data[i + 2] = 255;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ---------------------------------------------------------------- Ville ----------------------------------------------------------------

/** Façade : fenêtres en grille (3 m par étage, 2,5 m par travée), quelques-unes allumées. */
function facadeTexture(seed: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 64, 64);
  const r = rng(seed);
  for (let fy = 0; fy < 4; fy++) for (let fx = 0; fx < 4; fx++) {
    const lit = r() < 0.18;
    g.fillStyle = lit ? '#ffe7a8' : r() < 0.5 ? '#3b4a5c' : '#4a5a6c';
    g.fillRect(fx * 16 + 4, fy * 16 + 4, 9, 10);
    g.fillStyle = '#00000022';
    g.fillRect(fx * 16 + 4, fy * 16 + 14, 9, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  return t;
}

/** Bloc d'immeuble de w × h × dpt mètres, coordonnées de texture en mètres (fenêtres régulières). */
function buildingGeo(w: number, h: number, dpt: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, dpt);
  g.translate(0, h / 2, 0);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const pos = g.attributes.position as THREE.BufferAttribute;
  const nrm = g.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(nrm.getX(i)), ny = Math.abs(nrm.getY(i));
    // 4 travées × 4 étages par répétition de texture : 10 m de large, 12 m de haut
    const u = nx > 0.5 ? pos.getZ(i) / 10 : pos.getX(i) / 10;
    const v = ny > 0.5 ? 0.02 : pos.getY(i) / 12;
    uv.setXY(i, u, v);
  }
  return g;
}

export function buildCity(ctx: DecorCtx) {
  const { track, low, scene } = ctx;
  const r = rng(2024);
  // Immeubles : 6 gabarits, des dizaines d'exemplaires chacun ; façades teintées par immeuble
  const kinds = [[14, 15, 12], [18, 24, 14], [12, 33, 12], [22, 12, 16], [16, 45, 16], [10, 60, 10]].map(([w, h, d]) => ({ w, h, d, geo: buildingGeo(w, h, d) }));
  const facade = facadeTexture(3);
  ctx.textures.push(facade);
  const wallMat = low ? new THREE.MeshLambertMaterial({ map: facade }) : new THREE.MeshStandardMaterial({ map: facade, roughness: 0.75, metalness: 0.05 });
  const tints = ['#efe6d8', '#e7d2c0', '#d9c7b4', '#c8d3dc', '#f1e2c8', '#d6d1cc', '#e9c9b4', '#b9c6c9', '#f4efe6'].map((c) => new THREE.Color(c));
  const maxPer = low ? 30 : 70;
  const meshes = kinds.map((k) => {
    const m = new THREE.InstancedMesh(k.geo, wallMat, maxPer);
    m.castShadow = !low;
    m.receiveShadow = !low;
    m.count = 0;
    return m;
  });
  const placed: { x: number; z: number; rad: number }[] = [];
  const free = (x: number, z: number, rad: number) => placed.every((p) => Math.hypot(p.x - x, p.z - z) > p.rad + rad + 3);
  const L = track.length;
  for (const row of [0, 1, 2]) {
    for (let d = 0; d < L; d += row === 0 ? 22 : 30) {
      for (const side of [-1, 1]) {
        if (r() < (row === 0 ? 0.12 : 0.3)) continue; // rues transversales, petites places
        const k = row === 0 ? r() < 0.6 ? r() < 0.5 ? 0 : 3 : 1 : Math.floor(r() * kinds.length);
        const kind = kinds[k];
        const rad = Math.hypot(kind.w, kind.d) / 2;
        const off = side * (row === 0 ? 14 + kind.d / 2 : row === 1 ? 46 + kind.d / 2 + r() * 10 : 82 + r() * 40);
        const p = beside(track, d + r() * 8, off);
        if (track.nearest(p.x, p.z, 40).dist < 9 + rad * 0.75) continue;
        if (track.coast(p.x, p.z) > 0.08) continue; // pas dans le port
        if (!free(p.x, p.z, rad)) continue;
        const m = meshes[k];
        if (m.count >= maxPer) continue;
        const y = terrainHeight(track, p.x, p.z) - 0.5;
        Q.setFromAxisAngle(UP, -p.heading);
        M.compose(V.set(p.x, y, p.z), Q, S.set(1, 0.8 + r() * 0.5, 1));
        m.setMatrixAt(m.count, M);
        m.setColorAt(m.count, tints[Math.floor(r() * tints.length)]);
        m.count++;
        placed.push({ x: p.x, z: p.z, rad });
      }
    }
  }
  meshes.forEach((m) => (m.name = 'immeubles'));
  scene.add(...meshes);

  // Lampadaires : un tous les 32 m de chaque côté ; mât, crosse et lanterne
  const n = Math.min(low ? 300 : 700, Math.floor((L / 32) * 2));
  const poleGeo = mergeGeometries([
    new THREE.CylinderGeometry(0.09, 0.13, 7, low ? 5 : 8).translate(0, 3.5, 0),
    new THREE.BoxGeometry(0.1, 0.1, 1.6).translate(0, 6.95, -0.75),
  ]);
  const poles = new THREE.InstancedMesh(poleGeo, mat(low, '#2d3640', 0.5, 0.6), n);
  const lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.45, 0.22, 0.7).translate(0, 6.85, -1.45),
    mat(low, '#fff6d8', 0.4, 0, { emissive: new THREE.Color('#ffe9a8'), emissiveIntensity: 0.9 }), n);
  let k = 0;
  for (let d = 5; d < L && k < n; d += 32) {
    for (const side of [-1, 1]) {
      if (k >= n) break;
      const p = beside(track, d + (side > 0 ? 16 : 0), side * 7.6);
      // la lanterne au-dessus de la chaussée : crosse tournée vers la route
      Q.setFromAxisAngle(UP, -p.heading + (side > 0 ? Math.PI : 0));
      M.compose(V.set(p.x, p.roadY + 0.4, p.z), Q, S.set(1, 1, 1));
      poles.setMatrixAt(k, M);
      lamps.setMatrixAt(k, M);
      k++;
    }
  }
  poles.count = lamps.count = k;
  poles.castShadow = !low;
  poles.name = 'lampadaires';
  scene.add(poles, lamps);

  // Arbres d'alignement entre les lampadaires
  const tn = low ? 120 : 260;
  const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2.2, low ? 0 : 1), mat(low, '#5f8c3a', 0.9), tn);
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.25, 3.2, 6).translate(0, 1.6, 0), mat(low, '#6e5238', 1), tn);
  const greens = ['#4f7d34', '#5f8c3a', '#6d9440'].map((c) => new THREE.Color(c));
  let t = 0;
  for (let d = 21; d < L && t < tn; d += 32) {
    for (const side of [-1, 1]) {
      if (t >= tn || r() < 0.35) continue;
      const p = beside(track, d, side * 8.6);
      if (track.coast(p.x, p.z) > 0.05) continue;
      M.compose(V.set(p.x, p.roadY + 0.3, p.z), Q.identity(), S.setScalar(0.8 + r() * 0.4));
      trunk.setMatrixAt(t, M);
      M.compose(V.set(p.x, p.roadY + 0.3 + 4.2 * S.x, p.z), Q, S.set(S.x, S.x * 1.15, S.x));
      crown.setMatrixAt(t, M);
      crown.setColorAt(t, greens[Math.floor(r() * 3)]);
      t++;
    }
  }
  crown.count = trunk.count = t;
  crown.castShadow = !low;
  crown.name = 'arbres de rue';
  scene.add(crown, trunk);

  // Le port : de l'eau, et des bateaux amarrés le long des quais
  addSea(ctx);
  addBoats(ctx, low ? 12 : 26, 30, 0.12);
}

// ---------------------------------------------------------------- Côte ----------------------------------------------------------------

/** Bateaux : coque et voile (voiliers), posés sur l'eau, entre `near` m de la route et le large. */
function addBoats(ctx: DecorCtx, count: number, near: number, minCoast: number) {
  const { track, low, scene, bounds: b } = ctx;
  const r = rng(77);
  const hull = mergeGeometries([
    new THREE.BoxGeometry(7, 1.2, 2.4).translate(0, 0.4, 0),
    new THREE.CylinderGeometry(1.2, 1.2, 2.4, 3, 1).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).scale(1.4, 0.5, 1).translate(3.8, 0.5, 0),
  ]);
  const sail = new THREE.BufferGeometry();
  sail.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 0, 0, 9.5, 0, -3.4, 1.2, 0, 0, 1, 0.01, 0, 8, 0.01, 2.4, 1.3, 0.01], 3));
  sail.setIndex([0, 1, 2, 3, 5, 4]);
  sail.computeVertexNormals();
  const hulls = new THREE.InstancedMesh(hull, mat(low, '#f4f1ea', 0.5), count);
  const sails = new THREE.InstancedMesh(sail, new THREE.MeshLambertMaterial({ color: '#fffaf0', side: THREE.DoubleSide }), count);
  const colors = ['#f4f1ea', '#1f3b5c', '#c0392b', '#f0c987'].map((c) => new THREE.Color(c));
  let n = 0;
  for (let tries = 0; tries < count * 60 && n < count; tries++) {
    const x = b.minX - 400 + r() * (b.maxX - b.minX + 800);
    const z = b.minZ - 400 + r() * (b.maxZ - b.minZ + 800);
    if (track.coast(x, z) < minCoast) continue;
    if (terrainHeight(track, x, z) > track.seaLevel - 1.5) continue;
    if (track.nearest(x, z, near + 1).dist < near) continue;
    Q.setFromAxisAngle(UP, r() * Math.PI * 2);
    M.compose(V.set(x, track.seaLevel - 0.3, z), Q, S.setScalar(0.8 + r() * 0.6));
    hulls.setMatrixAt(n, M);
    hulls.setColorAt(n, colors[Math.floor(r() * colors.length)]);
    sails.setMatrixAt(n, M);
    n++;
  }
  hulls.count = sails.count = n;
  hulls.castShadow = !low;
  hulls.name = 'bateaux';
  scene.add(hulls, sails);
}

/** Palmier : tronc courbé en anneaux, et sept palmes qui retombent. Hauteur ≈ 9 m. */
function palmGeos(low: boolean) {
  const segs: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 8; i++) {
    const a = i / 8, b2 = (i + 1) / 8;
    const p0 = new THREE.Vector3(a * a * 1.6, a * 9, 0), p1 = new THREE.Vector3(b2 * b2 * 1.6, b2 * 9, 0);
    const len = p0.distanceTo(p1);
    const c = new THREE.CylinderGeometry(0.26 - b2 * 0.08, 0.3 - a * 0.08, len * 1.04, low ? 5 : 7);
    c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, p1.clone().sub(p0).normalize()));
    c.translate((p0.x + p1.x) / 2, (p0.y + p1.y) / 2, 0);
    segs.push(c);
  }
  const trunk = mergeGeometries(segs);
  const fronds: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) {
    const f = new THREE.ConeGeometry(0.75, 4.6, 4, 1).scale(1, 1, 0.18);
    f.rotateZ(-Math.PI / 2 - 0.35 - (i % 2) * 0.2); // couchée, qui retombe
    f.translate(2.1, 0, 0);
    f.rotateY((i / 7) * Math.PI * 2);
    f.translate(1.6, 9.05, 0);
    fronds.push(f);
  }
  return { trunk, fronds: mergeGeometries(fronds) };
}

export function buildCoast(ctx: DecorCtx) {
  const { track, low, scene, bounds: b } = ctx;
  const r = rng(515);
  addSea(ctx);
  // Palmiers près du rivage et le long de la route
  const np = low ? 160 : 420;
  const pg = palmGeos(low);
  const trunks = new THREE.InstancedMesh(pg.trunk, mat(low, '#8a6a48', 1), np);
  const fronds = new THREE.InstancedMesh(pg.fronds, mat(low, '#4f8a3a', 0.8, 0, { side: THREE.DoubleSide }), np);
  const greens = ['#4f8a3a', '#5d9a40', '#3f7a33', '#6aa24a'].map((c) => new THREE.Color(c));
  let n = 0;
  for (let tries = 0; tries < np * 25 && n < np; tries++) {
    const near = r() < 0.6;
    const d = r() * track.length;
    const p = near ? beside(track, d, (r() < 0.5 ? -1 : 1) * (9 + r() * 30)) : { x: b.minX - 300 + r() * (b.maxX - b.minX + 600), z: b.minZ - 300 + r() * (b.maxZ - b.minZ + 600) };
    const y = terrainHeight(track, p.x, p.z);
    if (y < track.seaLevel + 1.2 || y > track.seaLevel + 60) continue;
    if (track.nearest(p.x, p.z, 9).dist < 8) continue;
    Q.setFromAxisAngle(UP, r() * Math.PI * 2);
    M.compose(V.set(p.x, y - 0.2, p.z), Q, S.setScalar(0.75 + r() * 0.5));
    trunks.setMatrixAt(n, M);
    fronds.setMatrixAt(n, M);
    fronds.setColorAt(n, greens[Math.floor(r() * greens.length)]);
    n++;
  }
  trunks.count = fronds.count = n;
  if (!low) trunks.castShadow = fronds.castShadow = true;
  trunks.name = 'palmiers';
  scene.add(trunks, fronds);

  // Rochers au pied des falaises et dans l'eau
  addRocks(ctx, low ? 120 : 320, (_x, _z, y) => y < track.seaLevel + 8 && y > track.seaLevel - 6, 2.5, '#8d8478');

  // Phare sur le cap : le point de la côte le plus avancé dans la mer, à l'écart de la route
  let best = { x: 0, z: 0, c: -Infinity };
  for (let i = 0; i < 4000; i++) {
    const x = b.minX + r() * (b.maxX - b.minX), z = b.minZ + r() * (b.maxZ - b.minZ);
    const y = terrainHeight(track, x, z);
    if (y < track.seaLevel + 6) continue;
    const c = track.coast(x, z);
    if (c > best.c && track.nearest(x, z, 60).dist > 40) best = { x, z, c };
  }
  if (best.c > -Infinity) {
    const y = terrainHeight(track, best.x, best.z);
    const stripes = document.createElement('canvas');
    stripes.width = 4;
    stripes.height = 64;
    const g = stripes.getContext('2d')!;
    for (let i = 0; i < 4; i++) {
      g.fillStyle = i % 2 ? '#c8352f' : '#fbf7ef';
      g.fillRect(0, i * 16, 4, 16);
    }
    const st = new THREE.CanvasTexture(stripes);
    st.colorSpace = THREE.SRGBColorSpace;
    ctx.textures.push(st);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.2, 26, low ? 10 : 20), low ? new THREE.MeshLambertMaterial({ map: st }) : new THREE.MeshStandardMaterial({ map: st, roughness: 0.6 }));
    tower.position.set(best.x, y + 13, best.z);
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 3, 12), mat(low, '#fff6d0', 0.3, 0, { emissive: new THREE.Color('#ffe08a'), emissiveIntensity: 1.2 }));
    lantern.position.set(best.x, y + 27.5, best.z);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(2.6, 3, 12), mat(low, '#2d3640', 0.5, 0.4));
    cap.position.set(best.x, y + 30.5, best.z);
    tower.castShadow = !low;
    tower.name = 'phare';
    scene.add(tower, lantern, cap);
  }

  // Voiliers au large
  addBoats(ctx, low ? 8 : 18, 120, 0.45);

  // Parasols sur les plages
  const nu = low ? 30 : 90;
  const umb = mergeGeometries([new THREE.ConeGeometry(1.6, 0.7, 8, 1, true).translate(0, 2.4, 0), new THREE.CylinderGeometry(0.04, 0.04, 2.4, 4).translate(0, 1.2, 0)]);
  const umbrellas = new THREE.InstancedMesh(umb, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), nu);
  const uc = ['#ff5d8f', '#ffb347', '#4fd1a5', '#6cb8ff', '#fff4e2'].map((c) => new THREE.Color(c));
  let u = 0;
  for (let tries = 0; tries < nu * 80 && u < nu; tries++) {
    const x = b.minX - 300 + r() * (b.maxX - b.minX + 600), z = b.minZ - 300 + r() * (b.maxZ - b.minZ + 600);
    const y = terrainHeight(track, x, z);
    if (y < track.seaLevel + 0.4 || y > track.seaLevel + 3) continue;
    M.compose(V.set(x, y, z), Q.identity(), S.setScalar(1));
    umbrellas.setMatrixAt(u, M);
    umbrellas.setColorAt(u, uc[Math.floor(r() * uc.length)]);
    u++;
  }
  umbrellas.count = u;
  umbrellas.name = 'parasols';
  scene.add(umbrellas);
}

// ---------------------------------------------------------------- Montagne ----------------------------------------------------------------

function addRocks(ctx: DecorCtx, count: number, where: (x: number, z: number, y: number) => boolean, size: number, color: string) {
  const { track, low, scene, bounds: b } = ctx;
  const r = rng(count * 7 + 3);
  const rocks = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, low ? 0 : 1), new THREE.MeshStandardMaterial({ color, roughness: 1, flatShading: true }), count);
  const shades = [0.85, 1, 1.1, 0.95].map((k) => new THREE.Color(color).multiplyScalar(k));
  let n = 0;
  for (let tries = 0; tries < count * 40 && n < count; tries++) {
    const near = r() < 0.55;
    const p = near ? beside(track, r() * track.length, (r() < 0.5 ? -1 : 1) * (8 + r() * 60)) : { x: b.minX - 400 + r() * (b.maxX - b.minX + 800), z: b.minZ - 400 + r() * (b.maxZ - b.minZ + 800) };
    const y = terrainHeight(track, p.x, p.z);
    if (!where(p.x, p.z, y)) continue;
    if (track.nearest(p.x, p.z, 7).dist < 6.5) continue;
    // près de la route, des pierres ; plus loin, de gros blocs
    const s = size * (0.4 + r() * r() * (near ? 0.9 : 2.2));
    Q.setFromEuler(new THREE.Euler(r() * 3, r() * 3, r() * 3));
    M.compose(V.set(p.x, y + s * 0.25, p.z), Q, S.set(s * (1 + r() * 0.6), s * (0.6 + r() * 0.4), s));
    rocks.setMatrixAt(n, M);
    rocks.setColorAt(n, shades[Math.floor(r() * shades.length)]);
    n++;
  }
  rocks.count = n;
  rocks.castShadow = !low;
  rocks.receiveShadow = !low;
  rocks.name = 'rochers';
  scene.add(rocks);
}

export function buildMountain(ctx: DecorCtx) {
  const { track, low, scene } = ctx;
  addRocks(ctx, low ? 160 : 450, () => true, 1.6, '#8a857d');
  // Chalets en bord de route : soubassement de pierre, murs de bois, toit sombre à deux pans
  const r = rng(808);
  const nc = low ? 10 : 22;
  const body = mergeGeometries([new THREE.BoxGeometry(9, 1.4, 7).translate(0, 0.7, 0), new THREE.BoxGeometry(8.6, 3.6, 6.6).translate(0, 3.2, 0)]);
  const roofShape = new THREE.Shape([new THREE.Vector2(-5.3, 0), new THREE.Vector2(0, 3.2), new THREE.Vector2(5.3, 0)]);
  const roof = new THREE.ExtrudeGeometry(roofShape, { depth: 8.2, bevelEnabled: false }).translate(0, 5, -4.1);
  const bodies = new THREE.InstancedMesh(body, mat(low, '#a0703f', 0.9), nc);
  const roofs = new THREE.InstancedMesh(roof, mat(low, '#3b3430', 0.8), nc);
  let n = 0;
  for (let tries = 0; tries < nc * 20 && n < nc; tries++) {
    const p = beside(track, r() * track.length, (r() < 0.5 ? -1 : 1) * (18 + r() * 40));
    if (track.nearest(p.x, p.z, 16).dist < 15) continue;
    const y = terrainHeight(track, p.x, p.z);
    Q.setFromAxisAngle(UP, -p.heading + (r() < 0.5 ? 0 : Math.PI / 2));
    M.compose(V.set(p.x, y - 0.6, p.z), Q, S.setScalar(0.9 + r() * 0.3));
    bodies.setMatrixAt(n, M);
    roofs.setMatrixAt(n, M);
    n++;
  }
  bodies.count = roofs.count = n;
  if (!low) bodies.castShadow = roofs.castShadow = true;
  bodies.name = 'chalets';
  scene.add(bodies, roofs);
}
