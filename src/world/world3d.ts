// Scène 3D de BikeCake (three.js), chargée à la demande. Trois qualités : légère, belle, photo.

import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Route } from '../ride/route';
import { Track, noise2, rng, terrainHeight } from './track';
import { loadDem } from './dem';
import { DEFAULT_LOOK, modelKey, type Look } from '../look';
import { buildCity, buildCoast, buildMountain } from './decor';
import { makeRider3D, type Rider3D } from './rider3d';
import { cameraShot, cinemaShot, type CameraView } from './cameras';
import { asphaltTexture, grassTexture, gravelTexture } from './textures';
import { loadPhotoKit, type PhotoKit } from './photoMaterials';
import { loadImpostorAtlas, makeImpostors, type Planting } from './impostors';
import { loadHuman, type HumanTemplate } from './human3d';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export interface OtherRider3D {
  id: string;
  name: string;
  color: string;
  /** Dernière distance reçue, vitesse, et son heure locale (ms) : position extrapolée à chaque image. */
  d: number;
  v: number;
  at: number;
}

export interface Marker3D {
  id: string;
  /** Distance sur la route (m). */
  d: number;
  label: string;
  color?: string;
}

export interface WorldState {
  /** Distance parcourue (m), position sur la boucle. */
  distanceM: number;
  speedMs: number;
  cadenceRpm?: number;
  /** Puissance (W) : à zéro, le cycliste roule en roue libre ; plus elle est haute, plus il se balance. */
  powerW?: number;
  /** FTP (W), pour doser l'effort visible. */
  ftpW?: number;
  others?: OtherRider3D[];
  /** Couleur du maillot du cycliste local. */
  color?: string;
  /** Repères visibles par soi seul : arches virtuelles (bloc suivant, km de course, arrivée, segment). */
  markers?: Marker3D[];
  /** Apparence du cycliste local (Garage). */
  look?: Look;
}

export interface World {
  /** Arrête le rendu et libère la mémoire WebGL. */
  dispose(): void;
  setActive(active: boolean): void;
  /** Images par seconde mesurées (diagnostic). */
  fps(): number;
  setView(v: CameraView): void;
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

const SNOW = new THREE.Color('#f4f6f8');

/** Couleurs « réalistes » (qualité élevée). La texture d'herbe, grise, les assombrit d'environ 20 %. */
const REAL = {
  meadow: new THREE.Color('#7fae4f'),
  lush: new THREE.Color('#5f9a3c'),
  dry: new THREE.Color('#b5ad62'),
  rock: new THREE.Color('#8c8479'),
};

export interface WorldOptions {
  /** « low » pour les appareils modestes : moins de pixels, de relief et d'arbres. */
  /** « photo » : textures photo, lumière du ciel ; « high » : belle ; « low » : légère. */
  quality?: 'photo' | 'high' | 'low';
  /** Faux : ni résolution dynamique ni coupure de l'occlusion (captures en développement). */
  adaptive?: boolean;
  view?: CameraView;
  /** Le navigateur a retiré la carte graphique à la 3D (mémoire, mise en veille sur iPhone) : à reconstruire. */
  onContextLost?: () => void;
}

export async function createWorld(canvas: HTMLCanvasElement, route: Route, getState: () => WorldState, onProgress?: (msg: string) => void, opts: WorldOptions = {}): Promise<World> {
  const low = opts.quality === 'low';
  const photo = opts.quality === 'photo';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !low, powerPreference: low ? 'low-power' : 'high-performance' });
  // Résolution dynamique (qualité élevée) : sous 28 i/s, on dessine moins de pixels avant de tout simplifier.
  // Téléphones et tablettes : la vue de jeu est plein écran, on limite les pixels (mémoire graphique d'iOS)
  const touch = navigator.maxTouchPoints > 0 || /iPhone|iPad|Android/.test(navigator.userAgent);
  const maxRatio = low ? 1 : Math.min(window.devicePixelRatio || 1, touch ? 1.25 : 1.5);
  let ratio = maxRatio;
  renderer.setPixelRatio(ratio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Contexte WebGL perdu (iOS le fait quand la mémoire manque, ou au retour de veille) : on le signale pour reconstruire
  let contextLost = false;
  const onLost = (e: Event) => {
    e.preventDefault();
    contextLost = true;
    opts.onContextLost?.();
  };
  canvas.addEventListener('webglcontextlost', onLost);
  renderer.info.autoReset = false;
  if (!low) {
    // Qualité élevée : rendu « photo » (tons filmiques, ombres douces)
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = photo ? 0.85 : 0.95;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap; // r187 : PCFSoft retiré, PCF est filtré
  }

  const textures: THREE.Texture[] = [];
  const disposers: (() => void)[] = [];
  // Textures photo : téléchargées pendant que le reste se construit ; en cas d'échec, matériaux « belle »
  const kitP: Promise<PhotoKit | null> = photo ? loadPhotoKit(renderer).catch(() => null) : Promise.resolve(null);
  const atlasP: Promise<THREE.Texture | null> = photo ? loadImpostorAtlas(renderer).catch(() => null) : Promise.resolve(null);
  const humanP: Promise<HumanTemplate | null> = photo ? loadHuman().catch(() => null) : Promise.resolve(null);
  const scene = new THREE.Scene();
  // Brume : rosée au Vallon (qualité légère), fraîche en montagne et en ville, plus bleutée sur la côte
  const haze = new THREE.Color(route.source !== 'gpx' && route.world === 'montagne' ? '#dfe7ee' : route.world === 'cote' ? (low ? '#e6eef3' : '#d4e2ec') : low ? COLORS.fog : '#cfd9e2');
  const farWorld = route.world === 'montagne' || route.world === 'cote';
  scene.fog = low ? new THREE.Fog(haze, farWorld ? 500 : 250, farWorld ? 3200 : 1600) : photo ? new THREE.Fog(haze, 220, 3000) : new THREE.Fog(haze, 300, 3200);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.3, 6000);

  // Soleil de fin d'après-midi, assez haut pour éclairer les montées
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 32), THREE.MathUtils.degToRad(215));
  scene.add(new THREE.HemisphereLight(low ? '#fff6ec' : '#dfeaff', low ? '#7fae7a' : '#6f8f55', low ? 1.6 : photo ? 0.2 : 1.15));
  const sun = new THREE.DirectionalLight(low ? '#fff1d6' : '#fff0d8', low ? 1.8 : photo ? 3.2 : 2.6);
  sun.position.copy(low ? new THREE.Vector3(-1, 1.2, 0.6) : sunDir);
  scene.add(sun, sun.target);
  if (!low) {
    sun.castShadow = true;
    const big = (window.devicePixelRatio || 1) <= 1.5 && !/iPhone|iPad|Android/.test(navigator.userAgent);
    const ms = big || photo ? 2048 : 1024;
    sun.shadow.mapSize.set(ms, ms);
    const sc = sun.shadow.camera;
    sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30; sc.near = 1; sc.far = 260;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
  }

  // Ciel : physique (diffusion de Rayleigh et Mie) en qualité élevée, dégradé simple sinon
  let sky: THREE.Object3D;
  if (!low) {
    const s = new Sky();
    s.scale.setScalar(5000);
    const u = s.material.uniforms;
    u.turbidity.value = 4;
    u.rayleigh.value = 1.4;
    u.mieCoefficient.value = 0.004;
    u.mieDirectionalG.value = 0.85;
    u.sunPosition.value.copy(sunDir);
    sky = s;
    if (photo) {
      // Lumière d'ambiance et reflets calculés à partir du même ciel (aucun fichier HDRI à télécharger)
      const pm = new THREE.PMREMGenerator(renderer);
      const envScene = new THREE.Scene();
      const s2 = new Sky();
      s2.scale.setScalar(1000);
      for (const k of Object.keys(u)) s2.material.uniforms[k].value = u[k].value;
      envScene.add(s2);
      const env = pm.fromScene(envScene, 0, 1, 2000);
      scene.environment = env.texture;
      scene.environmentIntensity = 0.35;
      textures.push(env.texture);
      pm.dispose();
      s2.geometry.dispose();
      s2.material.dispose();
    }
  } else sky = new THREE.Mesh(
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
  // Route GPX : relief réel téléchargé (zone de la route + 1,8 km), sinon relief inventé
  let realRelief = false;
  if (route.geo) {
    onProgress?.('Relief réel de la route…');
    const m = 1800 / track.shapeScale;
    const s = track.shapeScale;
    realRelief = await Promise.race([
      loadDem(route.geo, (b.minX / s) - m, (b.maxX / s) + m, (b.minZ / s) - m, (b.maxZ / s) + m).then((dem) => track.setDem(dem)),
      new Promise<boolean>((r) => setTimeout(() => r(false), 15_000)),
    ]).catch(() => false);
  }
  const margin = realRelief ? 1700 : track.world === 'montagne' ? 1900 : 1100;
  // Altitudes « réelles » (centaines de mètres) ramenées à l'échelle des couleurs du relief inventé
  let roadMin = Infinity;
  for (let d = 0; d < track.length; d += 50) roadMin = Math.min(roadMin, track.at(d).y);
  const colorBase = realRelief ? roadMin - 100 : 0;

  // Terrain
  onProgress?.('Modelage du relief…');
  await nextFrame();
  const N = low ? (realRelief ? 96 : 72) : realRelief ? 240 : 200;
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
    const yc = y - colorBase;
    if (track.world !== 'vallon') worldColor(track, x, y, z, tmp);
    else if (low) tmp.copy(COLORS.grassLow).lerp(COLORS.grassHigh, Math.min(1, Math.max(0, (yc - 110) / 90)));
    else {
      // prairie au fond, herbe plus sèche en hauteur, avec des taches (variations de 1 à 2 km et de 150 m)
      const k = Math.min(1, Math.max(0, (yc - 90) / 140));
      tmp.copy(REAL.meadow).lerp(REAL.dry, k * 0.8);
      const v = 0.5 + 0.5 * Math.sin(x / 140 + Math.cos(z / 170) * 2) * Math.cos(z / 120 - x / 300);
      tmp.lerp(REAL.lush, v * 0.35);
      // champs et prés plus ou moins verts, à l'échelle de quelques dizaines de mètres
      const f = noise2(x / 70 + 13, z / 70 - 5) * 2 - 1;
      if (f > 0.15) tmp.lerp(REAL.lush, Math.min(1, (f - 0.15) * 1.6) * (photo ? 0.6 : 0.45));
      else if (f < -0.2) tmp.lerp(REAL.dry, Math.min(1, (-0.2 - f) * 1.6) * (photo ? 0.7 : 0.4));
    }
    // relief réel : neige au-dessus de 2 300 m
    if (realRelief && y > 2300) tmp.lerp(SNOW, Math.min(1, (y - 2300) / 250));
    colors.set([tmp.r, tmp.g, tmp.b], i * 3);
    if (i % 2000 === 0) await nextFrame();
  }
  tg.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  tg.computeVertexNormals();
  const kit = await kitP;
  if (photo) onProgress?.(kit ? 'Textures photo…' : 'Textures photo indisponibles : qualité belle');
  if (!low) {
    // Les pentes raides deviennent rocheuses
    const nrm = tg.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const steep = Math.min(1, Math.max(0, (0.93 - nrm.getY(i)) / 0.2));
      if (steep > 0) {
        tmp.fromArray(colors, i * 3).lerp(REAL.rock, steep * 0.85);
        colors.set([tmp.r, tmp.g, tmp.b], i * 3);
      }
    }
    // Photo : la photo porte déjà la couleur de l'herbe ; les couleurs de sommets ne font que nuancer
    if (kit && track.world === 'vallon') {
      const white = new THREE.Color(1, 1, 1);
      for (let i = 0; i < pos.count; i++) {
        tmp.fromArray(colors, i * 3).multiplyScalar(1.2);
        tmp.lerp(white, 0.45);
        colors.set([tmp.r, tmp.g, tmp.b], i * 3);
      }
    }
    // Coordonnées de texture en mètres : l'herbe se répète tous les 9 m (2,5 m en photo, avec anti-répétition)
    const tile = kit && track.world === 'vallon' ? kit.grassTileM : 9;
    const uv = tg.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / tile, pos.getZ(i) / tile);
  }
  let groundMat: THREE.Material;
  if (low) groundMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  else if (kit && track.world === 'vallon') groundMat = kit.ground;
  else if (track.world === 'ville') groundMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  else {
    const gt = grassTexture();
    textures.push(gt);
    groundMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: gt, roughness: 0.95 });
  }
  const ground = new THREE.Mesh(tg, groundMat);
  ground.receiveShadow = !low;
  scene.add(ground);

  // Route : un ruban qui suit exactement l'altitude du parcours, et deux bordures crème
  onProgress?.('Pose de la route…');
  await nextFrame();
  // Environ un point tous les 5 m (au plus 6000) ; un aller simple n'est pas refermé.
  const S = Math.min(low ? 3000 : 6000, Math.max(1000, Math.round(track.length / (low ? 10 : 5))));
  const samples = track.samples(S);
  const lastI = track.closed ? S : S - 1;
  const ribbon = (half: number, offset: number, lift: number, color: string | THREE.Material, vRepeatM = 8) => {
    const vtx = new Float32Array((lastI + 1) * 2 * 3);
    const uvs = new Float32Array((lastI + 1) * 2 * 2);
    const step = track.length / S;
    for (let i = 0; i <= lastI; i++) {
      const p = samples[i % S];
      const nx = -Math.sin(p.heading);
      const nz = Math.cos(p.heading);
      const c = offset;
      vtx.set([p.x + nx * (c - half), p.y + lift, p.z + nz * (c - half), p.x + nx * (c + half), p.y + lift, p.z + nz * (c + half)], i * 6);
      const v = (i * step) / vRepeatM;
      uvs.set([0, v, 1, v], i * 4);
    }
    const idx: number[] = [];
    for (let i = 0; i < lastI; i++) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(vtx, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const material = typeof color === 'string' ? new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }) : color;
    const m = new THREE.Mesh(g, material);
    m.receiveShadow = !low;
    scene.add(m);
  };
  if (track.world === 'ville') {
    // Ville : trottoirs (béton clair, un peu plus haut que la chaussée) et lignes de rive
    const walk = low ? '#cbc6bc' : new THREE.MeshStandardMaterial({ color: '#cfcac0', roughness: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 });
    ribbon(1.5, 5.2, 0.6, walk);
    ribbon(1.5, -5.2, 0.6, walk);
  }
  if (low) {
    ribbon(3.6, 0, 0.45, COLORS.road);
    ribbon(0.25, 3.4, 0.5, COLORS.roadEdge);
    ribbon(0.25, -3.4, 0.5, COLORS.roadEdge);
  } else if (kit) {
    if (track.world !== 'ville') {
      ribbon(1.1, 4.4, 0.4, kit.shoulder, kit.gravelTileM);
      ribbon(1.1, -4.4, 0.4, kit.shoulder, kit.gravelTileM);
    }
    ribbon(3.6, 0, 0.45, kit.road, kit.roadTileM);
  } else {
    const at = asphaltTexture();
    const gv = gravelTexture();
    textures.push(at, gv);
    const roadMat = new THREE.MeshStandardMaterial({ map: at, roughness: 0.88, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
    const shoulderMat = new THREE.MeshStandardMaterial({ map: gv, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 });
    if (track.world !== 'ville') {
      ribbon(1.1, 4.4, 0.4, shoulderMat, 3);
      ribbon(1.1, -4.4, 0.4, shoulderMat, 3);
    }
    ribbon(3.6, 0, 0.45, roadMat, 8);
  }

  // Arbres : sapins pistache et arbres-meringues
  onProgress?.('Plantation des arbres…');
  await nextFrame();
  // Photo : feuillus et arbustes = vrais arbres rendus en images (imposteurs)
  const atlas = await atlasP;
  if (atlas) textures.push(atlas);
  const plantings: Planting[] = [];
  const rand = rng(42);
  // Par monde : prés et bosquets (Vallon), sapins (montagne), pins et feuillus clairsemés (côte) ; la ville a ses arbres d'alignement
  const tw = track.world;
  const maxPine = tw === 'ville' ? 0 : tw === 'montagne' ? (low ? 520 : 1400) : tw === 'cote' ? (low ? 60 : 160) : low ? 300 : 700;
  const maxMer = tw === 'ville' ? 0 : tw === 'montagne' ? (low ? 40 : 120) : tw === 'cote' ? (low ? 50 : 140) : low ? 200 : photo ? 1100 : 500;
  const pineShare = tw === 'montagne' ? 0.9 : 0.58;
  // Qualité élevée : sapins en étages, feuillus ronds, ombres portées ; légère : formes simples
  const pineGeo = low
    ? new THREE.ConeGeometry(3.2, 11, 6)
    : mergeGeometries([0, 1, 2].map((k) => new THREE.ConeGeometry(3.6 - k * 0.9, 5.2 - k * 0.6, atlas ? 14 : 9).translate(0, -3 + k * 2.9, 0)));
  const pine = new THREE.InstancedMesh(pineGeo, low ? new THREE.MeshLambertMaterial({ flatShading: true }) : new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: !atlas }), maxPine);
  const meringue = new THREE.InstancedMesh(low ? new THREE.IcosahedronGeometry(3.6, 0) : new THREE.IcosahedronGeometry(3.6, 1),
    low ? new THREE.MeshLambertMaterial({ flatShading: true }) : new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true }), maxMer);
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.45, 0.6, 4, low ? 5 : 8), low ? new THREE.MeshLambertMaterial({ color: '#a7774e' }) : new THREE.MeshStandardMaterial({ color: '#6e5238', roughness: 1 }), 1200);
  if (!low) for (const m of [pine, meringue]) m.castShadow = true; // troncs : ombre inutile (cachée sous l'arbre)
  const pineColors = (low ? ['#5fae7c', '#7cc48d', '#4f9a6e'] : atlas ? ['#1e3a26', '#24412b', '#1a3322', '#2b4a2f'] : ['#2f5d3a', '#3b6e44', '#284f33', '#456f3c']).map((c) => new THREE.Color(c));
  // Feuillus : en qualité élevée, de vrais verts d'été (les meringues restent en qualité légère)
  const meringueColors = (low ? ['#6fb35a', '#86c06a', '#5a9e4c', '#9bc77a'] : ['#4f7d34', '#5f8c3a', '#6d9440', '#7a9c4a', '#6a8f3e']).map((c) => new THREE.Color(c));
  const mtx = new THREE.Matrix4();
  let nPine = 0, nMer = 0, nTrunk = 0;
  for (let tries = 0; tries < 6000 && (nPine < maxPine || nMer < maxMer); tries++) {
    const x = b.minX - margin * 0.8 + rand() * (W - margin * 0.4);
    const z = b.minZ - margin * 0.8 + rand() * (D - margin * 0.4);
    const near = track.nearest(x, z, 900).dist;
    if (near < 14 || near > 900) continue;
    if (near > 250 && rand() < 0.6) continue; // plus dense près de la route
    const y = terrainHeight(track, x, z);
    if ((tw === 'cote' || tw === 'ville') && y < track.seaLevel + 1.5) continue; // pas dans l'eau
    if (tw === 'montagne' && y > track.base + 560) continue; // pas de forêt dans la neige
    const s = 0.7 + rand() * 0.8;
    // photo : feuillus « vrais » ; sapins dessinés seulement en montagne
    const isPine = (!atlas || tw === 'montagne') && rand() < pineShare;
    if (isPine && nPine < maxPine) {
      mtx.compose(new THREE.Vector3(x, y + 7 * s, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s));
      pine.setMatrixAt(nPine, mtx);
      pine.setColorAt(nPine++, pineColors[Math.floor(rand() * pineColors.length)]);
    } else if (!isPine && nMer < maxMer && atlas) {
      // feuillu photo : 8 à 15 m, légère variation de teinte, sans tronc séparé (il est dans l'image)
      const g = 1.25 + rand() * 0.3;
      plantings.push({ sprite: Math.floor(rand() * 3), x, y: y - 0.2, z, h: 8 + s * 5 + rand() * 2, tint: new THREE.Color(g, g * (0.97 + rand() * 0.06), g * 0.9) });
      nMer++;
      continue;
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
  // Qualité élevée : buissons et touffes le long de la route (détail de près) ; pas en ville
  if (tw === 'ville') {
    /* trottoirs et arbres d'alignement à la place */
  } else if (atlas) {
    // Photo : arbustes (imposteurs) le long de la route
    const rb = rng(99);
    for (let k = 0; k < 500; k++) {
      const p = track.at(rb() * track.length);
      const side = rb() < 0.5 ? -1 : 1;
      const off = side * (8 + rb() * rb() * 50);
      const x = p.x - Math.sin(p.heading) * off, z = p.z + Math.cos(p.heading) * off;
      const g = 1.15 + rb() * 0.3;
      plantings.push({ sprite: 3, x, y: terrainHeight(track, x, z) - 0.1, z, h: 1.6 + rb() * 1.8, tint: new THREE.Color(g, g, g * 0.9) });
    }
    const forest = makeImpostors(atlas, plantings, true);
    scene.add(forest.group);
    disposers.push(forest.dispose);
  } else if (!low) {
    const nB = 1400;
    const bush = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.9, 0), new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), nB);
    const bushColors = ['#3f6b2c', '#4e7a33', '#5d8838', '#6f8a3c'].map((c) => new THREE.Color(c));
    const rb = rng(99);
    let n = 0;
    for (let k = 0; k < nB * 3 && n < nB; k++) {
      const p = track.at(rb() * track.length);
      const side = rb() < 0.5 ? -1 : 1;
      const off = side * (6.5 + rb() * rb() * 45);
      const x = p.x - Math.sin(p.heading) * off, z = p.z + Math.cos(p.heading) * off;
      const y = terrainHeight(track, x, z);
      const sc = 0.5 + rb() * 1.1;
      mtx.compose(new THREE.Vector3(x, y + 0.25 * sc, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rb() * 6, 0)), new THREE.Vector3(sc * (1 + rb() * 0.6), sc * 0.7, sc));
      bush.setMatrixAt(n, mtx);
      bush.setColorAt(n++, bushColors[Math.floor(rb() * bushColors.length)]);
    }
    bush.count = n;
    scene.add(bush);
  }

  // Décor du monde : ville, côte ou montagne
  if (tw !== 'vallon') {
    onProgress?.(tw === 'ville' ? 'Construction de la ville…' : tw === 'cote' ? 'La mer, les plages, le phare…' : 'Rochers et chalets…');
    await nextFrame();
    const ctx = { scene, track, low, bounds: { minX: b.minX, maxX: b.maxX, minZ: b.minZ, maxZ: b.maxZ, margin }, textures };
    // Un décor qui échoue (navigateur ancien, mémoire) ne doit pas empêcher de rouler : la route reste
    try {
      if (tw === 'ville') buildCity(ctx);
      else if (tw === 'cote') buildCoast(ctx);
      else buildMountain(ctx);
    } catch (err) {
      console.warn('Décor du monde indisponible', err);
    }
  }
  // Inventaire du décor (développement : vérifié par les tests)
  const decorInfo: Record<string, number> = {};
  for (const o of scene.children) if (o.name) decorInfo[o.name] = (decorInfo[o.name] ?? 0) + ((o as THREE.InstancedMesh).isInstancedMesh ? (o as THREE.InstancedMesh).count : 1);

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
  const quality = low ? 'low' : 'high';
  const human = (await humanP) ?? undefined;
  let rider = makeRider3D({ quality, jersey: COLORS.jersey, human });
  scene.add(rider.group);
  // Garage : un autre modèle (vélo, roues, casque, lunettes) → on reconstruit son cycliste
  let riderModel = modelKey(DEFAULT_LOOK);
  const rebuildRider = (l: Look) => {
    scene.remove(rider.group);
    rider.dispose();
    rider = makeRider3D({ quality, jersey: COLORS.jersey, human, model: l, shorts: l.shorts, socks: l.socks, frame: l.frame, helmet: l.helmet, skin: l.skin });
    scene.add(rider.group);
    riderModel = modelKey(l);
  };

  // Autres cyclistes (en ligne) : créés et retirés au fil des arrivées et départs.
  const others = new Map<string, { r: Rider3D; label: THREE.Sprite; crank: number; shown: number; side: number }>();
  const syncOthers = (list: OtherRider3D[], now: number, dt: number) => {
    const seen = new Set<string>();
    for (const o of list) {
      seen.add(o.id);
      let e = others.get(o.id);
      const target = o.d + o.v * Math.min(3, (now - o.at) / 1000);
      if (!e) {
        const r = makeRider3D({ quality, jersey: o.color, frame: FRAMES[others.size % FRAMES.length], human });
        const label = nameSprite(o.name, o.color);
        label.position.set(0, 2.1, 0);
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
      // Entre la caméra et soi (vue de poursuite), ou collé à la caméra : on le masque plutôt que de boucher la vue.
      const gapToMe = e.shown - shownD;
      e.r.group.visible = !((shotView === 'chase' && gapToMe < -1.5 && gapToMe > -10) || e.r.group.position.distanceTo(camera.position) < 2.5);
      e.crank += (Math.min(95, o.v * 10) / 60) * Math.PI * 2 * dt;
      e.r.pose(e.crank, (o.v * dt) / 0.335, 0.4);
    }
    for (const [id, e] of others)
      if (!seen.has(id)) {
        scene.remove(e.r.group);
        e.r.dispose();
        (e.label.material as THREE.SpriteMaterial).map?.dispose();
        e.label.material.dispose();
        others.delete(id);
      }
  };

  // Arches virtuelles (repères personnels) : créées à la demande, réutilisées, visibles jusqu'à 900 m devant
  const markers = new Map<string, { group: THREE.Group; tex: THREE.CanvasTexture; label: string; color: string }>();
  const archPost = new THREE.CylinderGeometry(0.18, 0.18, 7, 10);
  const archBeam = new THREE.BoxGeometry(0.3, 0.3, 9.4);
  const archPanel = new THREE.PlaneGeometry(8.6, 1.5);
  const drawLabel = (tex: THREE.CanvasTexture, label: string, color: string) => {
    const c = tex.image as HTMLCanvasElement;
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, c.width, c.height);
    g.fillStyle = color;
    g.globalAlpha = 0.88;
    g.fillRect(0, 0, c.width, c.height);
    g.globalAlpha = 1;
    g.fillStyle = '#ffffff';
    g.font = 'bold 64px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label.slice(0, 28), c.width / 2, c.height / 2 + 3, c.width - 40);
    tex.needsUpdate = true;
  };
  const syncMarkers = (list: Marker3D[]) => {
    const seen = new Set<string>();
    for (const mk of list) {
      seen.add(mk.id);
      const color = mk.color ?? '#ff4f80';
      let e = markers.get(mk.id);
      if (!e) {
        const c = document.createElement('canvas');
        c.width = 1024;
        c.height = 180;
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        const group = new THREE.Group();
        const postMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 });
        for (const s of [-1, 1]) {
          const post = new THREE.Mesh(archPost, postMat);
          post.position.set(0, 3.5, s * 4.6);
          group.add(post);
        }
        const beam = new THREE.Mesh(archBeam, postMat);
        beam.position.y = 7;
        group.add(beam);
        const panel = new THREE.Mesh(archPanel, new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
        panel.position.y = 6.1;
        panel.rotation.y = -Math.PI / 2;
        group.add(panel);
        scene.add(group);
        e = { group, tex, label: '', color: '' };
        markers.set(mk.id, e);
      }
      if (e.label !== mk.label || e.color !== color) {
        e.label = mk.label;
        e.color = color;
        drawLabel(e.tex, mk.label, color);
        (e.group.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material.color.set(color);
      }
      const ahead = mk.d - shownD;
      e.group.visible = ahead > -15 && ahead < 900;
      if (e.group.visible) {
        const p = track.at(mk.d);
        e.group.position.set(p.x, p.y + 0.45, p.z);
        e.group.rotation.y = -p.heading;
      }
    }
    for (const [id, e] of markers)
      if (!seen.has(id)) {
        scene.remove(e.group);
        e.tex.dispose();
        markers.delete(id);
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
  const lookSmooth = new THREE.Vector3();
  let firstFrame = true;
  // Vue de caméra : choisie par l'utilisateur ; « cinéma » enchaîne les plans tout seul.
  let view: CameraView = opts.view ?? 'chase';
  let shotView: Exclude<CameraView, 'cinema'> = 'chase';
  let cinemaT = 0;
  const roadAt = (d: number) => track.at(d);

  // Photo : post-traitement léger. Occlusion ambiante (ombres de contact : sous le vélo, entre les jambes,
  // au pied des arbres) calculée depuis la profondeur du rendu principal, puis étalonnage photo (vignette douce,
  // un peu de contraste). L'occlusion est la première chose coupée si la 3D ralentit.
  let composer: EffectComposer | null = null;
  let ao: GTAOPass | null = null;
  if (photo) {
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    rt.depthTexture = new THREE.DepthTexture(1, 1);
    composer = new EffectComposer(renderer, rt);
    composer.addPass(new RenderPass(scene, camera));
    ao = new GTAOPass(scene, camera, 1, 1, { depthTexture: composer.renderTarget2.depthTexture ?? undefined });
    ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 1.2, scale: 1.0, samples: 12 });
    ao.blendIntensity = 0.85;
    composer.addPass(ao);
    composer.addPass(new OutputPass());
    // après la sortie (valeurs d'écran 0–1) : sinon les hautes lumières du ciel partent en couleurs
    composer.addPass(new ShaderPass({
      uniforms: { tDiffuse: { value: null } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
        void main(){
          vec4 c = texture2D(tDiffuse, vUv);
          vec2 d = vUv - 0.5;
          c.rgb *= mix(1.0, 0.82, smoothstep(0.25, 0.75, dot(d, d) * 2.2));
          c.rgb = mix(c.rgb, c.rgb * c.rgb * (3.0 - 2.0 * c.rgb), 0.12);
          gl_FragColor = c;
        }`,
    }));
    disposers.push(() => composer?.dispose());
  }

  let sizeKey = '';
  const resize = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    // On compare à la dernière taille appliquée (pas à canvas.width : three arrondit à l'entier inférieur,
    // et une résolution fractionnaire donnait un redimensionnement à chaque image, qui figeait la page).
    const key = `${w}x${h}@${renderer.getPixelRatio()}`;
    if (key !== sizeKey) {
      sizeKey = key;
      renderer.setSize(w, h, false);
      if (composer) {
        composer.setPixelRatio(renderer.getPixelRatio());
        composer.setSize(w, h);
      }
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
  };

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (contextLost) return;
    if (!active) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    frames++;
    if (now - fpsT > 1000) {
      fps = (frames * 1000) / (now - fpsT);
      frames = 0;
      fpsT = now;
      if (!low && opts.adaptive !== false) {
        // d'abord l'occlusion ambiante, ensuite la résolution
        const dropAo = fps < 28 && !!ao?.enabled;
        if (dropAo && ao) ao.enabled = false;
        // toujours trop lent à la plus petite résolution : plus de post-traitement du tout
        if (!dropAo && fps < 28 && ratio <= 0.61 && composer) {
          composer.dispose();
          composer = null;
        }
        const next = dropAo ? ratio : fps < 28 ? Math.max(0.6, ratio * 0.8) : fps > 50 ? Math.min(maxRatio, ratio * 1.1) : ratio;
        if (Math.abs(next - ratio) > 0.01) {
          ratio = next;
          renderer.setPixelRatio(ratio);
        }
      }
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
    // Cadence : celle du trainer, sinon estimée d'après la vitesse ; sans puissance, roue libre.
    const coasting = st.powerW !== undefined && st.powerW < 8;
    const rpm = coasting ? 0 : st.cadenceRpm ?? (st.speedMs > 0.5 ? Math.min(95, 55 + st.speedMs * 3.5) : 0);
    crank += (rpm / 60) * Math.PI * 2 * dt;
    const effort = Math.min(1, Math.max(0, (st.powerW ?? 150) / Math.max(100, st.ftpW ?? 220) - 0.4));
    rider.pose(crank, (st.speedMs * dt) / 0.335, effort);
    if (st.color) rider.setColor(st.color);
    if (st.look && modelKey(st.look) !== riderModel) rebuildRider(st.look);
    if (st.look) rider.setLook(st.look);

    // Caméra
    if (view === 'cinema') {
      cinemaT += dt;
      shotView = cinemaShot(cinemaT);
    } else shotView = view;
    const shot = cameraShot(shotView, shownD, roadAt, terrainHeightCached);
    camPos.set(shot.pos.x, shot.pos.y, shot.pos.z);
    camLook.set(shot.look.x, shot.look.y, shot.look.z);
    const cut = firstFrame || camera.position.distanceTo(camPos) > 25;
    if (cut) {
      camera.position.copy(camPos);
      lookSmooth.copy(camLook);
      firstFrame = false;
    } else {
      camera.position.lerp(camPos, Math.min(1, dt * shot.stiffness));
      lookSmooth.lerp(camLook, Math.min(1, dt * shot.stiffness * 1.5));
    }
    camera.lookAt(lookSmooth);
    if (camera.fov !== shot.fov || camera.near !== shot.near) {
      camera.fov = shot.fov;
      camera.near = shot.near;
      camera.updateProjectionMatrix();
    }
    rider.setHeadVisible(shotView !== 'pov');
    syncOthers(st.others ?? [], Date.now(), dt);
    syncMarkers(st.markers ?? []);
    // L'ombre suit le cycliste : une petite zone nette autour de lui
    if (!low) {
      sun.target.position.copy(rider.group.position);
      sun.position.copy(rider.group.position).addScaledVector(sunDir, 120);
    }
    sky.position.copy(camera.position);
    resize();
    renderer.info.reset(); // une image = toutes les passes (rendu, occlusion, sortie)
    if (composer) composer.render();
    else renderer.render(scene, camera);
    if (import.meta.env.DEV) (window as unknown as { __bikecake3d?: object }).__bikecake3d = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, view: shotView, ao: !!ao?.enabled, post: !!composer, relief: realRelief ? 'réel' : 'inventé', world: track.world, decor: decorInfo, arches: [...markers.values()].filter((e) => e.group.visible).map((e) => e.label) };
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
  // Shaders compilés d'avance, en arrière-plan quand le navigateur le permet : sinon tout se compile
  // à la première image affichée, d'un bloc (saccade, voire page figée sans carte graphique).
  onProgress?.('Préparation de l’affichage…');
  camera.aspect = 16 / 9;
  camera.updateProjectionMatrix();
  await Promise.race([renderer.compileAsync(scene, camera).catch(() => undefined), new Promise((r) => setTimeout(r, 20_000))]);
  raf = requestAnimationFrame(frame);
  onProgress?.('');

  return {
    setActive(a: boolean) {
      active = a;
      last = performance.now();
    },
    fps: () => Math.round(fps),
    setView(v: CameraView) {
      if (v === view) return;
      view = v;
      cinemaT = 0;
    },
    dispose() {
      cancelAnimationFrame(raf);
      canvas.removeEventListener('webglcontextlost', onLost);
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => x.dispose());
      });
      textures.forEach((t) => t.dispose());
      kit?.dispose();
      disposers.forEach((d) => d());
      rider.dispose();
      others.forEach((e) => e.r.dispose());
      renderer.dispose();
      // Libère tout de suite le contexte WebGL (iOS en limite le nombre et la mémoire) ; une nouvelle 3D aura sa toile
      renderer.forceContextLoss();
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

/** Couleurs de cadre des autres cyclistes. */
const FRAMES = ['#e8344e', '#2f6fdf', '#f0c987', '#7a5cff', '#20242c', '#4fd1a5'];

const WC = {
  pave: new THREE.Color('#aaa59b'),
  paveDark: new THREE.Color('#8f8b84'),
  park: new THREE.Color('#6f9a4a'),
  sand: new THREE.Color('#e4d19c'),
  wetSand: new THREE.Color('#c4ad7c'),
  garrigue: new THREE.Color('#9a9a58'),
  pinewood: new THREE.Color('#6f8a45'),
  alp: new THREE.Color('#6f9a45'),
  alpHigh: new THREE.Color('#8f9a63'),
  scree: new THREE.Color('#8d877f'),
  snow: new THREE.Color('#f2f5f8'),
};

/** Couleur du sol selon le monde (ville, côte, montagne). */
function worldColor(track: Track, x: number, y: number, z: number, out: THREE.Color) {
  const n = noise2(x / 160 + 4, z / 160 - 9);
  if (track.world === 'ville') {
    // Pavés et béton, avec des parcs
    out.copy(WC.pave).lerp(WC.paveDark, noise2(x / 40, z / 40) * 0.5);
    if (n > 0.62) out.lerp(WC.park, Math.min(1, (n - 0.62) * 6));
    if (y < track.seaLevel + 0.5) out.copy(WC.paveDark);
    return;
  }
  if (track.world === 'cote') {
    const h = y - track.seaLevel;
    if (h < 0.4) out.copy(WC.wetSand);
    else if (h < 4) out.copy(WC.sand).lerp(WC.garrigue, Math.max(0, (h - 2.5) / 1.5));
    else out.copy(WC.garrigue).lerp(WC.pinewood, n * 0.7);
    return;
  }
  // Montagne : alpages, éboulis, puis neige (limite irrégulière)
  const h = y - track.base;
  out.copy(WC.alp).lerp(WC.alpHigh, Math.min(1, Math.max(0, h / 420)));
  if (h > 330) out.lerp(WC.scree, Math.min(1, (h - 330) / 160));
  const snowLine = 540 + 80 * (n - 0.5);
  if (h > snowLine) out.lerp(WC.snow, Math.min(1, (h - snowLine) / 60));
}
