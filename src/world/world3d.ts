// Scène 3D de BikeCake (three.js), chargée à la demande. Style pâtissier, low-poly, sans fichier externe.

import * as THREE from 'three';
import type { Route } from '../ride/route';
import { Track, rng, terrainHeight } from './track';

export interface OtherRider3D {
  id: string;
  name: string;
  color: string;
  /** Dernière distance reçue, vitesse, et son heure locale (ms) : position extrapolée à chaque image. */
  d: number;
  v: number;
  at: number;
}

export interface WorldState {
  /** Distance parcourue (m), position sur la boucle. */
  distanceM: number;
  speedMs: number;
  cadenceRpm?: number;
  others?: OtherRider3D[];
  /** Couleur du maillot du cycliste local. */
  color?: string;
}

export interface World {
  /** Arrête le rendu et libère la mémoire WebGL. */
  dispose(): void;
  setActive(active: boolean): void;
  /** Images par seconde mesurées (diagnostic). */
  fps(): number;
}

const COLORS = {
  skyTop: new THREE.Color('#5b8fd6'),
  skyBottom: new THREE.Color('#ffd9c2'),
  fog: new THREE.Color('#f3d2c6'),
  grassLow: new THREE.Color('#8fcf8a'),
  grassHigh: new THREE.Color('#c9e7a1'),
  road: '#4a4e5c',
  roadEdge: '#ffe3b3',
  genoise: '#f0c987',
  cream: '#fff4e2',
  berry: '#ff5d8f',
  strawberry: '#e8344e',
  jersey: '#ff5d8f',
  skin: '#f1c7a5',
};

export interface WorldOptions {
  /** « low » pour les appareils modestes : moins de pixels, de relief et d'arbres. */
  quality?: 'high' | 'low';
}

export async function createWorld(canvas: HTMLCanvasElement, route: Route, getState: () => WorldState, onProgress?: (msg: string) => void, opts: WorldOptions = {}): Promise<World> {
  const low = opts.quality === 'low';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !low, powerPreference: low ? 'low-power' : 'high-performance' });
  renderer.setPixelRatio(low ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(COLORS.fog, 250, low ? 1600 : 2600);
  const camera = new THREE.PerspectiveCamera(62, 1, 0.5, 6000);

  scene.add(new THREE.HemisphereLight('#fff6ec', '#7fae7a', 1.6));
  const sun = new THREE.DirectionalLight('#fff1d6', 1.8);
  sun.position.set(-1, 1.2, 0.6);
  scene.add(sun);

  // Ciel en dégradé
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(5000, 24, 12),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { top: { value: COLORS.skyTop }, bottom: { value: COLORS.skyBottom } },
      vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying float h; void main(){ gl_FragColor = vec4(mix(bottom, top, smoothstep(-0.05, 0.45, h)), 1.0); }',
    }),
  );
  scene.add(sky);

  onProgress?.('Tracé de la route…');
  await nextFrame();
  const track = new Track(route);
  const b = track.bounds();
  const margin = 1100;

  // Terrain
  onProgress?.('Modelage du relief…');
  await nextFrame();
  const N = low ? 72 : 128;
  const W = b.maxX - b.minX + margin * 2;
  const D = b.maxZ - b.minZ + margin * 2;
  const tg = new THREE.PlaneGeometry(W, D, N, N);
  tg.rotateX(-Math.PI / 2);
  tg.translate((b.minX + b.maxX) / 2, 0, (b.minZ + b.maxZ) / 2);
  const pos = tg.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = terrainHeight(track, x, z);
    pos.setY(i, y);
    tmp.copy(COLORS.grassLow).lerp(COLORS.grassHigh, Math.min(1, Math.max(0, (y - 110) / 90)));
    colors.set([tmp.r, tmp.g, tmp.b], i * 3);
    if (i % 2000 === 0) await nextFrame();
  }
  tg.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  tg.computeVertexNormals();
  scene.add(new THREE.Mesh(tg, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));

  // Route : un ruban qui suit exactement l'altitude du parcours, et deux bordures crème
  onProgress?.('Pose de la route…');
  await nextFrame();
  // Environ un point tous les 5 m (au plus 6000) ; un aller simple n'est pas refermé.
  const S = Math.min(low ? 3000 : 6000, Math.max(1000, Math.round(track.length / (low ? 10 : 5))));
  const samples = track.samples(S);
  const lastI = track.closed ? S : S - 1;
  const ribbon = (half: number, offset: number, lift: number, color: string) => {
    const vtx = new Float32Array((lastI + 1) * 2 * 3);
    for (let i = 0; i <= lastI; i++) {
      const p = samples[i % S];
      const nx = -Math.sin(p.heading);
      const nz = Math.cos(p.heading);
      const c = offset;
      vtx.set([p.x + nx * (c - half), p.y + lift, p.z + nz * (c - half), p.x + nx * (c + half), p.y + lift, p.z + nz * (c + half)], i * 6);
    }
    const idx: number[] = [];
    for (let i = 0; i < lastI; i++) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(vtx, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
    scene.add(m);
  };
  ribbon(3.6, 0, 0.45, COLORS.road);
  ribbon(0.25, 3.4, 0.5, COLORS.roadEdge);
  ribbon(0.25, -3.4, 0.5, COLORS.roadEdge);

  // Arbres : sapins pistache et arbres-meringues
  onProgress?.('Plantation des arbres…');
  await nextFrame();
  const rand = rng(42);
  const maxPine = low ? 300 : 700;
  const maxMer = low ? 200 : 500;
  const pine = new THREE.InstancedMesh(new THREE.ConeGeometry(3.2, 11, 6), new THREE.MeshLambertMaterial({ flatShading: true }), maxPine);
  const meringue = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(3.6, 0), new THREE.MeshLambertMaterial({ flatShading: true, emissive: '#5a4048' }), maxMer);
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.45, 0.6, 4, 5), new THREE.MeshLambertMaterial({ color: '#a7774e' }), 1200);
  const pineColors = ['#5fae7c', '#7cc48d', '#4f9a6e'].map((c) => new THREE.Color(c));
  const meringueColors = ['#fff1e6', '#ffd1dc', '#ffe9b8', '#f7c6d9'].map((c) => new THREE.Color(c));
  const mtx = new THREE.Matrix4();
  let nPine = 0, nMer = 0, nTrunk = 0;
  for (let tries = 0; tries < 6000 && (nPine < maxPine || nMer < maxMer); tries++) {
    const x = b.minX - margin * 0.8 + rand() * (W - margin * 0.4);
    const z = b.minZ - margin * 0.8 + rand() * (D - margin * 0.4);
    const near = track.nearest(x, z).dist;
    if (near < 14 || near > 900) continue;
    if (near > 250 && rand() < 0.6) continue; // plus dense près de la route
    const y = terrainHeight(track, x, z);
    const s = 0.7 + rand() * 0.8;
    const isPine = rand() < 0.58;
    if (isPine && nPine < maxPine) {
      mtx.compose(new THREE.Vector3(x, y + 7 * s, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s));
      pine.setMatrixAt(nPine, mtx);
      pine.setColorAt(nPine++, pineColors[Math.floor(rand() * pineColors.length)]);
    } else if (!isPine && nMer < maxMer) {
      mtx.compose(new THREE.Vector3(x, y + 5.5 * s, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rand() * 6, 0)), new THREE.Vector3(s, s * 1.15, s));
      meringue.setMatrixAt(nMer, mtx);
      meringue.setColorAt(nMer++, meringueColors[Math.floor(rand() * meringueColors.length)]);
    } else continue;
    if (nTrunk < 1200) {
      mtx.compose(new THREE.Vector3(x, y + 1.6 * s, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s));
      trunk.setMatrixAt(nTrunk++, mtx);
    }
  }
  pine.count = nPine;
  meringue.count = nMer;
  trunk.count = nTrunk;
  scene.add(pine, meringue, trunk);

  // Le Fraisier géant, au sommet de la boucle
  let topD = 0;
  for (let d = 0; d < track.length; d += 20) if (track.at(d).y > track.at(topD).y) topD = d;
  const top = track.at(topD);
  const cake = new THREE.Group();
  const layer = (r: number, h: number, y: number, color: string) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 28), new THREE.MeshLambertMaterial({ color }));
    m.position.y = y;
    cake.add(m);
  };
  layer(16, 6, 3, COLORS.genoise);
  layer(16.3, 4, 8, COLORS.cream);
  layer(16, 6, 13, COLORS.genoise);
  layer(16.4, 1.6, 16.8, COLORS.berry);
  const berryGeo = new THREE.SphereGeometry(1.6, 10, 8);
  const berryMat = new THREE.MeshLambertMaterial({ color: COLORS.strawberry });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const s = new THREE.Mesh(berryGeo, berryMat);
    s.position.set(Math.cos(a) * 13, 18.6, Math.sin(a) * 13);
    s.scale.y = 1.25;
    cake.add(s);
    const half = new THREE.Mesh(berryGeo, berryMat);
    half.position.set(Math.cos(a) * 16.2, 8, Math.sin(a) * 16.2);
    cake.add(half);
  }
  const side = 42;
  cake.position.set(top.x - Math.sin(top.heading) * side, top.y - 1, top.z + Math.cos(top.heading) * side);
  scene.add(cake);

  // Arche de départ
  const start = track.at(0);
  const arch = new THREE.Group();
  const postMat = new THREE.MeshLambertMaterial({ color: COLORS.cream });
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 10, 8), postMat);
    post.position.set(0, 5, s * 5.2);
    arch.add(post);
  }
  const banner = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.6, 11), [bannerMaterial(), bannerMaterial(), postMat, postMat, postMat, postMat]);
  banner.position.y = 10;
  arch.add(banner);
  arch.position.set(start.x, start.y, start.z);
  arch.rotation.y = -start.heading;
  scene.add(arch);

  // Aller simple : une seconde arche à l'arrivée
  if (!track.closed) {
    const end = track.at(track.length - 0.5);
    const arch2 = arch.clone();
    arch2.position.set(end.x, end.y, end.z);
    arch2.rotation.y = -end.heading;
    scene.add(arch2);
  }

  // Cycliste
  const rider = makeRider(COLORS.jersey);
  scene.add(rider.group);

  // Autres cyclistes (en ligne) : créés et retirés au fil des arrivées et départs.
  const others = new Map<string, { r: ReturnType<typeof makeRider>; label: THREE.Sprite; crank: number; shown: number; side: number }>();
  const syncOthers = (list: OtherRider3D[], now: number, dt: number) => {
    const seen = new Set<string>();
    for (const o of list) {
      seen.add(o.id);
      let e = others.get(o.id);
      const target = o.d + o.v * Math.min(3, (now - o.at) / 1000);
      if (!e) {
        const r = makeRider(o.color);
        const label = nameSprite(o.name, o.color);
        label.position.set(0, 2.25, 0);
        r.group.add(label);
        scene.add(r.group);
        let h = 0;
        for (const c of o.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
        e = { r, label, crank: 0, shown: target, side: ((h % 5) - 2) * 0.7 };
        others.set(o.id, e);
      }
      const err = target - e.shown;
      e.shown += Math.abs(err) > 60 ? err : o.v * dt + err * Math.min(1, dt * 2);
      const p = track.at(e.shown);
      const ahead = track.at(e.shown + 4);
      const nx = -Math.sin(p.heading), nz = Math.cos(p.heading);
      e.r.group.position.set(p.x + nx * e.side, p.y + 0.45, p.z + nz * e.side);
      e.r.group.rotation.set(0, -Math.atan2(ahead.z - p.z, ahead.x - p.x), Math.atan2(ahead.y - p.y, 4));
      // Entre la caméra (9 m derrière) et soi : on le masque plutôt que de boucher la vue.
      const gapToMe = e.shown - shownD;
      e.r.group.visible = !(gapToMe < -1.5 && gapToMe > -12);
      e.crank += (Math.min(100, o.v * 10) / 60) * Math.PI * 2 * dt;
      e.r.pedal(e.crank, (o.v * dt) / 0.34);
    }
    for (const [id, e] of others)
      if (!seen.has(id)) {
        scene.remove(e.r.group);
        e.r.group.traverse((x) => (x as THREE.Mesh).geometry?.dispose?.());
        others.delete(id);
      }
  };

  // Boucle de rendu
  let active = true;
  let raf = 0;
  let last = performance.now();
  let shownD = getState().distanceM;
  let crank = 0;
  let frames = 0;
  let fpsT = last;
  let fps = 0;
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  let firstFrame = true;

  const resize = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
  };

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (!active) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    frames++;
    if (now - fpsT > 1000) {
      fps = (frames * 1000) / (now - fpsT);
      frames = 0;
      fpsT = now;
    }
    const st = getState();
    // Distance affichée : avance à la vitesse, recalée en douceur sur la vraie distance.
    shownD += st.speedMs * dt;
    const err = st.distanceM - shownD;
    shownD += Math.abs(err) > 50 ? err : err * Math.min(1, dt * 2);
    const p = track.at(shownD);
    const ahead = track.at(shownD + 4);
    rider.group.position.set(p.x, p.y + 0.45, p.z);
    rider.group.rotation.set(0, -Math.atan2(ahead.z - p.z, ahead.x - p.x), Math.atan2(ahead.y - p.y, 4));
    const rpm = st.cadenceRpm ?? (st.speedMs > 0.5 ? Math.min(100, st.speedMs * 10) : 0);
    crank += (rpm / 60) * Math.PI * 2 * dt;
    rider.pedal(crank, (st.speedMs * dt) / 0.34);
    if (st.color) rider.setColor(st.color);
    syncOthers(st.others ?? [], Date.now(), dt);

    const back = track.at(shownD - 9);
    const look = track.at(shownD + 12);
    camPos.set(back.x, Math.max(back.y, terrainHeightCached(back.x, back.z)) + 3.6, back.z);
    camLook.set(look.x, look.y + 1.2, look.z);
    if (firstFrame) {
      camera.position.copy(camPos);
      firstFrame = false;
    } else camera.position.lerp(camPos, Math.min(1, dt * 4));
    camera.lookAt(camLook);
    sky.position.copy(camera.position);
    resize();
    renderer.render(scene, camera);
  };
  // Hauteur du sol sous la caméra (pour qu'elle ne passe jamais sous le relief), mise en cache.
  const hCache = new Map<string, number>();
  const terrainHeightCached = (x: number, z: number) => {
    const k = `${Math.round(x / 4)},${Math.round(z / 4)}`;
    let h = hCache.get(k);
    if (h === undefined) {
      h = terrainHeight(track, x, z) + 1;
      if (hCache.size > 5000) hCache.clear();
      hCache.set(k, h);
    }
    return h;
  };
  raf = requestAnimationFrame(frame);
  onProgress?.('');

  return {
    setActive(a: boolean) {
      active = a;
      last = performance.now();
    },
    fps: () => Math.round(fps),
    dispose() {
      cancelAnimationFrame(raf);
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => x.dispose());
      });
      renderer.dispose();
    },
  };
}

function nextFrame(): Promise<void> {
  return new Promise((r) => requestAnimationFrame(() => r()));
}

function bannerMaterial(): THREE.Material {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 80;
  const g = c.getContext('2d')!;
  g.fillStyle = COLORS.berry;
  g.fillRect(0, 0, 512, 80);
  g.fillStyle = '#fff4e2';
  g.font = 'bold 52px system-ui, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('BikeCake', 256, 42);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: tex });
}

/** Étiquette du nom au-dessus d'un cycliste. */
function nameSprite(name: string, color: string): THREE.Sprite {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0e1821cc';
  g.beginPath();
  if (typeof g.roundRect === 'function') g.roundRect(4, 8, 248, 48, 22);
  else g.rect(4, 8, 248, 48);
  g.fill();
  g.fillStyle = color;
  g.beginPath();
  g.arc(32, 32, 10, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#ffffff';
  g.font = 'bold 28px system-ui, sans-serif';
  g.textBaseline = 'middle';
  g.fillText(name.slice(0, 14), 52, 33);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  sp.scale.set(2.4, 0.6, 1);
  return sp;
}

/** Cycliste low-poly : vélo, corps, jambes qui pédalent. Axe +x = vers l'avant. */
function makeRider(jerseyColor: string) {
  const group = new THREE.Group();
  const dark = new THREE.MeshLambertMaterial({ color: '#2b2f3a' });
  const frameMat = new THREE.MeshLambertMaterial({ color: '#4fd1a5' });
  const jersey = new THREE.MeshLambertMaterial({ color: jerseyColor });
  const skin = new THREE.MeshLambertMaterial({ color: COLORS.skin });
  const wheels: THREE.Mesh[] = [];
  for (const x of [-0.52, 0.52]) {
    const w = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.035, 6, 20), dark);
    w.position.set(x, 0.34, 0);
    group.add(w);
    wheels.push(w);
  }
  const bar = (from: THREE.Vector3, to: THREE.Vector3, r: number, mat: THREE.Material) => {
    const len = from.distanceTo(to);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 6), mat);
    m.position.copy(from).add(to).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    group.add(m);
    return m;
  };
  const V = (x: number, y: number) => new THREE.Vector3(x, y, 0);
  bar(V(-0.52, 0.34), V(0, 0.34), 0.025, frameMat);
  bar(V(0, 0.34), V(-0.12, 0.85), 0.03, frameMat);
  bar(V(-0.52, 0.34), V(-0.12, 0.85), 0.025, frameMat);
  bar(V(-0.12, 0.85), V(0.42, 0.88), 0.03, frameMat);
  bar(V(0, 0.34), V(0.42, 0.88), 0.03, frameMat);
  bar(V(0.42, 0.88), V(0.52, 0.34), 0.025, frameMat);
  bar(V(0.42, 0.88), V(0.48, 1.0), 0.025, dark);
  // Corps penché vers l'avant
  bar(V(-0.12, 0.98), V(0.32, 1.32), 0.17, jersey);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), skin);
  head.position.set(0.42, 1.48, 0);
  group.add(head);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#fff4e2' }));
  helmet.position.copy(head.position).add(new THREE.Vector3(-0.02, 0.03, 0));
  group.add(helmet);
  for (const z of [-0.14, 0.14]) bar(V(0.32, 1.3).setZ(z * 0.8), V(0.48, 1.0).setZ(z), 0.045, jersey);
  // Jambes (cuisse + mollet), recalculées à chaque image
  const thighs = [0, 1].map(() => bar(V(0, 0), V(0, 1), 0.07, dark));
  const calves = [0, 1].map(() => bar(V(0, 0), V(0, 1), 0.055, skin));
  const hip = new THREE.Vector3(-0.1, 0.98, 0);
  const place = (m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) => {
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
    m.scale.set(1, a.distanceTo(b), 1);
  };
  const L1 = 0.46, L2 = 0.46;
  const pedal = (angle: number, wheelTurn: number) => {
    wheels.forEach((w) => (w.rotation.z -= wheelTurn));
    [0, 1].forEach((i) => {
      const a = angle + i * Math.PI;
      const z = i ? 0.12 : -0.12;
      const foot = new THREE.Vector3(Math.cos(a) * 0.17, 0.34 + Math.sin(a) * 0.17, z);
      const h = hip.clone().setZ(z * 0.8);
      const d = Math.min(L1 + L2 - 0.01, h.distanceTo(foot));
      // Genou : triangle hanche–genou–pied, genou vers l'avant
      const ang = Math.acos((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d));
      const dir = foot.clone().sub(h).normalize();
      const knee = h.clone().add(dir.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), ang).multiplyScalar(L1));
      place(thighs[i], h, knee);
      place(calves[i], knee, foot);
    });
  };
  // Les cylindres de jambes ont une longueur 1 : l'échelle Y donne la longueur réelle.
  [...thighs, ...calves].forEach((m) => {
    m.geometry.dispose();
    m.geometry = new THREE.CylinderGeometry(m === thighs[0] || m === thighs[1] ? 0.07 : 0.055, 0.05, 1, 6);
  });
  pedal(0, 0);
  group.scale.setScalar(1.15);
  let current = jerseyColor;
  const setColor = (c: string) => {
    if (c === current) return;
    current = c;
    jersey.color.set(c);
  };
  return { group, pedal, setColor };
}
