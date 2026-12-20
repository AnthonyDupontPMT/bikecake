// Cycliste et vélo de route en 3D, construits en code (aucun fichier à télécharger).
// Repère : +x vers l'avant, +y vers le haut, +z à droite ; origine au sol, sous le pédalier.
// Proportions réelles (m) : roues 700c, manivelles 172,5 mm, empattement ~1 m.
// Le pédalage est une vraie cinématique : pied sur la pédale, genou par triangle cuisse–mollet,
// mains sur les cocottes, bassin et buste qui bougent un peu au rythme des jambes.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeHuman, type HumanTemplate, type HumanTargets } from './human3d';
import type { LookModel } from '../look';

export interface RiderOptions {
  /** « high » : matériaux physiques, ombres, plus de facettes. */
  quality: 'high' | 'low';
  jersey: string;
  /** Couleur du cadre. */
  frame?: string;
  helmet?: string;
  skin?: string;
  /** Qualité Photo : un vrai corps humain posé sur le vélo à la place du cycliste dessiné. */
  human?: HumanTemplate;
  /** Modèles (Garage) : vélo, roues, casque, lunettes. Les changer demande de reconstruire le cycliste. */
  model?: LookModel;
  shorts?: string;
  socks?: string;
}

/** Épaisseur des tubes du cadre selon le modèle de vélo. */
const FRAME_R: Record<LookModel['bike'], number> = { route: 1, aero: 1.55, gravel: 1.15, retro: 0.62 };

export interface Rider3D {
  group: THREE.Group;
  /** angle : position des manivelles (rad) ; wheelTurn : rotation des roues depuis la dernière image (rad) ; effort 0–1. */
  pose(angle: number, wheelTurn: number, effort: number): void;
  setColor(jersey: string): void;
  /** Apparence (Garage) : cadre, casque, teint. */
  setLook(l: { frame: string; helmet: string; skin: string; shorts?: string; socks?: string }): void;
  /** Masque la tête (vue à la première personne). */
  setHeadVisible(v: boolean): void;
  /** Position de la tête dans le repère du cycliste. */
  readonly eye: THREE.Vector3;
  dispose(): void;
}

// Géométrie du vélo (vue de côté)
const WHEEL_R = 0.335;
const REAR = new THREE.Vector2(-0.49, WHEEL_R);
const FRONT = new THREE.Vector2(0.5, WHEEL_R);
const BB = new THREE.Vector2(-0.07, 0.27);
const CRANK = 0.1725;
const SEAT_DIR = new THREE.Vector2(-Math.cos((73.5 * Math.PI) / 180), Math.sin((73.5 * Math.PI) / 180));
const SEAT_TOP = BB.clone().addScaledVector(SEAT_DIR, 0.52);
const SADDLE = BB.clone().addScaledVector(SEAT_DIR, 0.71);
const HEAD_TOP = new THREE.Vector2(0.39, 0.84);
const HEAD_BOTTOM = new THREE.Vector2(0.43, 0.7);
const STEM = new THREE.Vector2(0.5, 0.875);
const HOOD = new THREE.Vector3(0.56, 0.9, 0.2);
// Le corps
const HIP = new THREE.Vector3(-0.26, 0.985, 0.095);
const SHOULDER = new THREE.Vector3(0.22, 1.3, 0.175);
const THIGH = 0.44;
const SHIN = 0.43;
const UPPER_ARM = 0.29;
const FOREARM = 0.29;

const UP = new THREE.Vector3(0, 1, 0);

/** Genou ou coude : sommet du triangle a–?–c de côtés l1, l2, poussé vers « pole ». */
function solve2(a: THREE.Vector3, c: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, out: THREE.Vector3) {
  const ac = c.clone().sub(a);
  const d = Math.min(l1 + l2 - 1e-3, Math.max(Math.abs(l1 - l2) + 1e-3, ac.length()));
  ac.normalize();
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const side = pole.clone().addScaledVector(ac, -pole.dot(ac)).normalize();
  return out.copy(a).addScaledVector(ac, x).addScaledVector(side, h);
}

/** Remplace les maillages fixes d'un parent par un maillage par matériau (géométries fusionnées). */
function mergeStatic(parent: THREE.Object3D, dynamic: Set<THREE.Object3D>, geos: THREE.BufferGeometry[], shadows: boolean) {
  const byMat = new Map<THREE.Material, THREE.Mesh[]>();
  for (const c of parent.children) {
    const m = c as THREE.Mesh;
    if (!m.isMesh || dynamic.has(m) || Array.isArray(m.material)) continue;
    const list = byMat.get(m.material as THREE.Material) ?? [];
    list.push(m);
    byMat.set(m.material as THREE.Material, list);
  }
  for (const [material, list] of byMat) {
    if (list.length < 2) continue;
    const parts = list.map((m) => {
      m.updateMatrix();
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      g.applyMatrix4(m.matrix);
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      return g;
    });
    const merged = mergeGeometries(parts);
    parts.forEach((g) => g.dispose());
    if (!merged) continue;
    list.forEach((m) => parent.remove(m));
    geos.push(merged);
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = shadows;
    parent.add(mesh);
  }
}

export function makeRider3D(opts: RiderOptions): Rider3D {
  const hi = opts.quality === 'high';
  /** Photo : vélo détaillé (transmission, freins à disque, cintre cintré, bidon). */
  const detail = hi && !!opts.human;
  const seg = hi ? 12 : 6;
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const mat = (color: string, rough = 0.7, metal = 0): THREE.MeshStandardMaterial | THREE.MeshLambertMaterial => {
    const m = hi ? new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }) : new THREE.MeshLambertMaterial({ color });
    mats.push(m);
    return m;
  };
  const frameM = detail
    ? (() => {
        const m = new THREE.MeshPhysicalMaterial({ color: opts.frame ?? '#4fd1a5', roughness: 0.3, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08 });
        mats.push(m);
        return m;
      })()
    : mat(opts.frame ?? '#4fd1a5', 0.32, 0.35);
  const blackM = mat('#1d2027', 0.55);
  const tyreM = mat('#17181c', 0.9);
  const bike = opts.model?.bike ?? 'route';
  const wheelsModel = opts.model?.wheels ?? 'deep';
  const fr = FRAME_R[bike];
  // Jantes : carbone foncé, ou chromées sur le vélo rétro
  const rimM = bike === 'retro' ? mat('#c9ced6', 0.25, 0.95) : mat('#22252d', 0.3, 0.4);
  const metalM = mat('#b9bec7', 0.3, 0.9);
  const jerseyM = mat(opts.jersey, 0.8);
  const shortsM = mat(opts.shorts ?? '#1b1d24', 0.75);
  const socksM = mat(opts.socks ?? '#f4f1ea', 0.8);
  const skinM = mat(opts.skin ?? '#c98d68', 0.65);
  const whiteM = mat('#f4f1ea', 0.6);
  const helmetM = mat(opts.helmet ?? '#fff4e2', 0.35, 0.1);
  const lensM = mat('#20303f', 0.1, 0.6);

  const add = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D = group) => {
    geos.push(g);
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = hi;
    parent.add(mesh);
    return mesh;
  };
  /** Tube de a à b (axe y de la géométrie le long du tube). */
  const unitTube = (r1: number, r2: number) => {
    const g = new THREE.CylinderGeometry(r2, r1, 1, seg, 1);
    g.translate(0, 0.5, 0);
    return g;
  };
  const placeTube = (m: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) => {
    const dir = b.clone().sub(a);
    m.position.copy(a);
    m.quaternion.setFromUnitVectors(UP, dir.clone().normalize());
    m.scale.set(1, dir.length(), 1);
  };
  const tube = (a: THREE.Vector3, b: THREE.Vector3, r: number, m: THREE.Material, r2 = r) => {
    const mesh = add(unitTube(r, r2), m);
    placeTube(mesh, a, b);
    return mesh;
  };
  const V = (p: THREE.Vector2, z = 0) => new THREE.Vector3(p.x, p.y, z);

  // ——— Vélo ———
  const wheels: THREE.Group[] = [];
  // Pneus : larges en gravel (flanc beige), fins sur le rétro
  const tyreR = bike === 'gravel' ? 0.022 : bike === 'retro' ? 0.0105 : 0.0125;
  const sideM = bike === 'gravel' ? mat('#b48a5a', 0.85) : null;
  for (const axle of [REAR, FRONT]) {
    const w = new THREE.Group();
    w.position.set(axle.x, axle.y, 0);
    add(new THREE.TorusGeometry(WHEEL_R - tyreR, tyreR, hi ? 8 : 5, hi ? 48 : 24), tyreM, w);
    if (sideM) for (const z of [-1, 1]) {
      const side = add(new THREE.RingGeometry(WHEEL_R - tyreR * 1.9, WHEEL_R - tyreR * 1.1, hi ? 48 : 24), sideM, w);
      side.position.z = z * tyreR * 0.75;
      if (z < 0) side.rotation.y = Math.PI;
    }
    // Jante : basse (classique), haute (carbone), ou roue arrière pleine (lenticulaire)
    const full = wheelsModel === 'disc' && axle === REAR;
    const depth = full ? WHEEL_R - 0.03 : wheelsModel === 'classic' || (bike === 'retro' && wheelsModel !== 'disc') ? 0.03 : 0.07;
    const rimIn = WHEEL_R - tyreR - depth;
    const rim = full ? new THREE.CircleGeometry(WHEEL_R - tyreR * 1.6, hi ? 48 : 24) : new THREE.RingGeometry(rimIn, WHEEL_R - tyreR * 1.6, hi ? 48 : 24);
    for (const z of [-0.011, 0.011]) {
      const r = add(rim, rimM, w);
      r.position.z = full ? z * 1.6 : z;
      if (z < 0) r.rotation.y = Math.PI;
    }
    if (hi && !full) {
      // Rayons : 20 segments fins, un seul appel de dessin
      const pts: number[] = [];
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        const z = i % 2 ? 0.02 : -0.02;
        pts.push(0, 0, z, Math.cos(a) * rimIn, Math.sin(a) * rimIn, 0);
      }
      const sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      geos.push(sg);
      const lm = new THREE.LineBasicMaterial({ color: '#aeb4bf' });
      mats.push(lm);
      w.add(new THREE.LineSegments(sg, lm));
    }
    const hub = add(new THREE.CylinderGeometry(0.025, 0.025, 0.1, seg), metalM, w);
    hub.rotation.x = Math.PI / 2;
    group.add(w);
    wheels.push(w);
  }
  // Cadre
  // Cadre (épaisseur selon le modèle ; l'aéro a des tubes aplatis sur les côtés)
  const ft = (a: THREE.Vector3, b: THREE.Vector3, r: number, r2 = r) => {
    const m = tube(a, b, r * fr, frameM, r2 * fr);
    if (bike === 'aero') m.scale.z = 0.55;
    return m;
  };
  for (const z of [-0.055, 0.055]) {
    ft(V(BB, z * 0.6), V(REAR, z), 0.011); // bases
    ft(V(SEAT_TOP, z * 0.3), V(REAR, z), 0.01); // haubans
  }
  ft(V(BB), V(SEAT_TOP), 0.017); // tube de selle
  ft(V(SEAT_TOP), V(HEAD_TOP), 0.017, 0.019); // tube horizontal
  ft(V(BB), V(HEAD_BOTTOM), 0.024, 0.021); // tube oblique
  ft(V(HEAD_BOTTOM), V(HEAD_TOP), 0.022); // douille
  for (const z of [-0.05, 0.05]) ft(V(HEAD_BOTTOM, z * 0.4), V(FRONT, z), 0.012, 0.016); // fourche
  // Selle, tige, potence, cintre
  tube(V(SEAT_TOP), V(SADDLE).add(new THREE.Vector3(0, -0.04, 0)), 0.013, blackM);
  const saddle = add(new THREE.CapsuleGeometry(0.045, 0.2, 4, seg), blackM);
  saddle.rotation.z = Math.PI / 2 - 0.04;
  saddle.scale.set(0.55, 1, 0.9);
  saddle.position.set(SADDLE.x, SADDLE.y - 0.01, 0);
  tube(V(HEAD_TOP), V(STEM), 0.016, blackM);
  const barCenter = new THREE.Vector3(STEM.x, STEM.y, 0);
  tube(barCenter.clone().setZ(-HOOD.z), barCenter.clone().setZ(HOOD.z), 0.013, blackM);
  for (const s of detail ? [] : [-1, 1]) {
    const top = barCenter.clone().setZ(s * HOOD.z);
    const hood = HOOD.clone().setZ(s * HOOD.z);
    const drop = new THREE.Vector3(STEM.x + 0.06, STEM.y - 0.13, s * HOOD.z);
    const end = new THREE.Vector3(STEM.x - 0.06, STEM.y - 0.14, s * HOOD.z);
    tube(top, hood, 0.014, blackM);
    tube(hood, drop, 0.013, blackM);
    tube(drop, end, 0.013, blackM);
  }
  // Pédalier : plateau, manivelles, pédales (tournent ensemble)
  const crankset = new THREE.Group();
  crankset.position.set(BB.x, BB.y, 0);
  group.add(crankset);
  const ring = add(new THREE.CylinderGeometry(0.105, 0.105, 0.006, hi ? 40 : 16), metalM, crankset);
  ring.rotation.x = Math.PI / 2;
  ring.position.z = 0.065;
  const spindle = add(new THREE.CylinderGeometry(0.02, 0.02, 0.16, seg), metalM, crankset);
  spindle.rotation.x = Math.PI / 2;
  const arms: THREE.Mesh[] = [];
  const pedals: THREE.Mesh[] = [];
  for (const s of [1, -1]) {
    const arm = add(new THREE.BoxGeometry(CRANK, 0.025, 0.012).translate(CRANK / 2, 0, 0), blackM, crankset);
    arm.position.z = s * 0.08;
    arms.push(arm);
    const pd = add(new THREE.BoxGeometry(0.09, 0.015, 0.075), blackM);
    pedals.push(pd);
  }
  const extraMerge: THREE.Object3D[] = [];
  // Petite chaîne (ligne) entre le plateau et la roue arrière
  if (!detail) tube(new THREE.Vector3(BB.x, BB.y + 0.105, 0.065), new THREE.Vector3(REAR.x, REAR.y + 0.04, 0.065), 0.004, metalM);
  else {
    const tubeAlong = (pts: THREE.Vector3[], r: number, m: THREE.Material, parent: THREE.Object3D = group, closed = false) =>
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed, 'catmullrom', 0.2), pts.length * 8, r, 8, closed), m, parent);
    const tapeM = mat('#141518', 0.85);
    const alloyM = mat('#2a2d33', 0.35, 0.7);
    const rotorM = mat('#c9ced6', 0.25, 0.95);
    // Cintre route : dessus, cocottes, courbe du « drop », bout du cintre
    for (const s of [-1, 1]) {
      const z = s * HOOD.z;
      tubeAlong([
        new THREE.Vector3(STEM.x, STEM.y, s * 0.04), new THREE.Vector3(STEM.x + 0.005, STEM.y, z * 0.9), new THREE.Vector3(STEM.x + 0.06, STEM.y - 0.005, z),
        new THREE.Vector3(STEM.x + 0.1, STEM.y - 0.06, z * 1.03), new THREE.Vector3(STEM.x + 0.07, STEM.y - 0.13, z * 1.05), new THREE.Vector3(STEM.x - 0.04, STEM.y - 0.14, z * 1.05),
      ], 0.0125, tapeM);
      // Levier de frein et cocotte
      const hood = add(new THREE.CapsuleGeometry(0.017, 0.06, 4, 10), alloyM);
      hood.position.set(STEM.x + 0.085, STEM.y + 0.012, z * 1.02);
      hood.rotation.z = -Math.PI / 2 + 0.35;
      tubeAlong([new THREE.Vector3(STEM.x + 0.11, STEM.y + 0.0, z * 1.02), new THREE.Vector3(STEM.x + 0.12, STEM.y - 0.06, z * 1.02), new THREE.Vector3(STEM.x + 0.1, STEM.y - 0.12, z * 1.02)], 0.006, alloyM);
    }
    // Plateaux (2), cassette (11 pignons), dérailleurs, chaîne en boucle
    ring.material = alloyM; // plateaux anodisés foncés
    const ring2 = add(new THREE.CylinderGeometry(0.082, 0.082, 0.005, 36), alloyM, crankset);
    ring2.rotation.x = Math.PI / 2;
    ring2.position.z = 0.058;
    const cas = new THREE.Group();
    extraMerge.push(cas);
    cas.position.set(REAR.x, REAR.y, 0.032);
    group.add(cas);
    for (let k = 0; k < 11; k++) {
      const c = add(new THREE.CylinderGeometry(0.024 + k * 0.0028, 0.024 + k * 0.0028, 0.0022, 28), k % 2 ? metalM : alloyM, cas);
      c.rotation.x = Math.PI / 2;
      c.position.z = 0.025 - k * 0.0038;
    }
    const pulleyA = new THREE.Vector3(REAR.x + 0.01, REAR.y - 0.06, 0.05);
    const pulleyB = new THREE.Vector3(REAR.x + 0.035, REAR.y - 0.12, 0.05);
    for (const pp of [pulleyA, pulleyB]) {
      const pl = add(new THREE.CylinderGeometry(0.017, 0.017, 0.006, 16), alloyM);
      pl.rotation.x = Math.PI / 2;
      pl.position.copy(pp);
    }
    const cage = add(new THREE.BoxGeometry(0.02, 0.085, 0.004), alloyM);
    cage.position.copy(pulleyA).lerp(pulleyB, 0.5).add(new THREE.Vector3(0, 0, 0.008));
    cage.rotation.z = 0.4;
    const fd = add(new THREE.BoxGeometry(0.06, 0.02, 0.012), alloyM);
    fd.position.set(BB.x - 0.03, BB.y + 0.13, 0.055);
    fd.rotation.z = -0.3;
    const top = new THREE.Vector3(BB.x, BB.y + 0.105, 0.06);
    tubeAlong([
      top, new THREE.Vector3((BB.x + REAR.x) / 2, (BB.y + REAR.y) / 2 + 0.06, 0.05), new THREE.Vector3(REAR.x, REAR.y + 0.04, 0.045),
      new THREE.Vector3(REAR.x - 0.04, REAR.y, 0.045), new THREE.Vector3(REAR.x - 0.005, REAR.y - 0.045, 0.048), pulleyA.clone().setX(pulleyA.x - 0.015),
      pulleyB.clone().setX(pulleyB.x + 0.012), new THREE.Vector3((BB.x + REAR.x) / 2, BB.y - 0.06, 0.055), new THREE.Vector3(BB.x, BB.y - 0.105, 0.06),
      new THREE.Vector3(BB.x + 0.105, BB.y, 0.06),
    ], 0.0035, alloyM, group, true);
    // Freins à disque : disques sur les moyeux (tournent avec les roues), étriers sur la fourche et la base
    for (const w of wheels) {
      const rotor = add(new THREE.RingGeometry(0.05, 0.08, 32), rotorM, w);
      rotor.position.z = -0.048;
      const back = add(new THREE.RingGeometry(0.05, 0.08, 32), rotorM, w);
      back.position.z = -0.049;
      back.rotation.y = Math.PI;
    }
    for (const axle of [REAR, FRONT]) {
      const cal = add(new THREE.BoxGeometry(0.06, 0.035, 0.025), alloyM);
      cal.position.set(axle.x - 0.05, axle.y + 0.045, -0.05);
      cal.rotation.z = axle === REAR ? 0.6 : -0.6;
    }
    // Bidon et porte-bidon sur le tube oblique
    const dt = V(HEAD_BOTTOM).sub(V(BB));
    const bMid = V(BB).addScaledVector(dt, 0.45).add(new THREE.Vector3(0, 0.055, 0));
    const bottle = add(new THREE.CapsuleGeometry(0.034, 0.14, 4, 14), mat('#f3f3ef', 0.4));
    bottle.position.copy(bMid);
    bottle.quaternion.setFromUnitVectors(UP, dt.clone().normalize());
    const capB = add(new THREE.CylinderGeometry(0.014, 0.02, 0.03, 12), mat('#22252c', 0.5));
    capB.position.copy(bMid).addScaledVector(dt.clone().normalize(), 0.11);
    capB.quaternion.copy(bottle.quaternion);
    // Tige de selle et selle profilée
    saddle.scale.set(0.42, 1.12, 0.75);
  }

  // ——— Cycliste ———
  const body = new THREE.Group(); // buste, bras, tête : légère oscillation
  group.add(body);
  const pelvis = add(new THREE.SphereGeometry(0.135, seg, seg / 2), shortsM, body);
  pelvis.scale.set(1.15, 0.85, 1.2);
  pelvis.position.set(HIP.x + 0.02, HIP.y + 0.02, 0);
  const torsoA = new THREE.Vector3(HIP.x + 0.02, HIP.y + 0.06, 0);
  const torsoB = new THREE.Vector3(SHOULDER.x + 0.02, SHOULDER.y - 0.01, 0);
  const torso = add(new THREE.CapsuleGeometry(0.14, 1, 4, seg).translate(0, 0.5, 0), jerseyM, body);
  {
    const dir = torsoB.clone().sub(torsoA);
    torso.position.copy(torsoA);
    torso.quaternion.setFromUnitVectors(UP, dir.clone().normalize());
    // la capsule a une longueur 1 + 2 rayons : on l'étire au plus juste, épaules plus larges que hautes
    torso.scale.set(0.9, dir.length() / 1.0, 1.22);
  }
  // Bande sur le maillot
  const stripeM = mat('#1f2a44', 0.8); // bande foncée : lisible sur toutes les couleurs de maillot, même crème
  const stripe = add(new THREE.CapsuleGeometry(0.141, 1, 4, seg).translate(0, 0.5, 0), stripeM, body);
  stripe.position.copy(torso.position);
  stripe.quaternion.copy(torso.quaternion);
  stripe.scale.set(0.9, torso.scale.y * 0.12, 1.23);
  stripe.position.addScaledVector(torsoB.clone().sub(torsoA), 0.55);
  // Épaules : relient le buste aux bras
  for (const s of [-1, 1]) {
    const d = add(new THREE.SphereGeometry(0.075, seg, seg / 2), jerseyM, body);
    d.position.set(SHOULDER.x, SHOULDER.y, s * SHOULDER.z);
  }
  // Cou, tête, casque, lunettes
  const neckBase = new THREE.Vector3(SHOULDER.x + 0.01, SHOULDER.y + 0.06, 0);
  const headC = new THREE.Vector3(SHOULDER.x + 0.11, SHOULDER.y + 0.19, 0);
  tube(neckBase, headC, 0.05, skinM);
  const head = new THREE.Group();
  head.position.copy(headC);
  body.add(head);
  const skull = add(new THREE.SphereGeometry(0.1, seg, seg), skinM, head);
  skull.scale.set(1.12, 1.05, 0.92);
  const helmet = add(new THREE.SphereGeometry(0.118, seg, seg / 2, 0, Math.PI * 2, 0, Math.PI * 0.55), helmetM, head);
  const aeroHelmet = opts.model?.helmetModel === 'aero';
  helmet.scale.set(aeroHelmet ? 1.95 : 1.45, aeroHelmet ? 0.95 : 1.0, aeroHelmet ? 0.98 : 1.02);
  helmet.position.set(aeroHelmet ? -0.07 : -0.03, 0.02, 0);
  helmet.rotation.z = aeroHelmet ? 0.12 : 0.25;
  if (opts.model?.glasses !== false) {
    const glasses = add(new THREE.CapsuleGeometry(0.014, 0.15, 2, seg), lensM, head);
    glasses.rotation.x = Math.PI / 2;
    glasses.position.set(0.1, 0.01, 0);
  }
  // Bras, jambes : tubes recalculés à chaque image
  const limb = (r1: number, r2: number, m: THREE.Material, parent: THREE.Object3D = group) => {
    const mesh = add(unitTube(r1, r2), m, parent);
    return mesh;
  };
  const upperArms = [0, 1].map(() => limb(0.045, 0.04, jerseyM, body));
  const forearms = [0, 1].map(() => limb(0.036, 0.03, skinM, body));
  const hands = [0, 1].map(() => add(new THREE.SphereGeometry(0.038, seg, seg / 2), blackM, body));
  const thighs = [0, 1].map(() => limb(0.078, 0.058, shortsM));
  const knees = [0, 1].map(() => add(new THREE.SphereGeometry(0.052, seg, seg / 2), skinM));
  const shins = [0, 1].map(() => limb(0.05, 0.034, skinM));
  const socks = [0, 1].map(() => limb(0.036, 0.034, socksM));
  const shoes = [0, 1].map(() => add(new THREE.BoxGeometry(0.25, 0.06, 0.08).translate(0.06, 0, 0), whiteM));

  // Pièces fixes fusionnées par matériau : ~40 appels de dessin de moins par cycliste (iPhone)
  const dynamic = new Set<THREE.Object3D>([...upperArms, ...forearms, ...hands, ...thighs, ...knees, ...shins, ...socks, ...shoes, ...pedals]);
  for (const parent of [group, body, head, crankset, ...wheels, ...extraMerge]) mergeStatic(parent, dynamic, geos, hi);

  const eye = new THREE.Vector3(headC.x + 0.08, headC.y + 0.02, 0);
  // Photo : vrai corps ; le cycliste dessiné reste construit mais caché (même cinématique de vélo)
  const human = opts.human ? makeHuman(opts.human, { jersey: opts.jersey, shadows: hi, helmet: opts.helmet, skin: opts.skin, helmetModel: opts.model?.helmetModel, glasses: opts.model?.glasses, shorts: opts.shorts, socks: opts.socks }) : null;
  const ht: HumanTargets | null = human
    ? { saddle: new THREE.Vector3(SADDLE.x + 0.01, SADDLE.y + 0.075, 0), ankles: [new THREE.Vector3(), new THREE.Vector3()], toes: [new THREE.Vector3(), new THREE.Vector3()], hoods: [new THREE.Vector3(HOOD.x - 0.01, HOOD.y + 0.03, HOOD.z), new THREE.Vector3(HOOD.x - 0.01, HOOD.y + 0.03, -HOOD.z)], rock: 0 }
    : null;
  if (human) {
    group.add(human.root);
    body.visible = false;
    for (const m of [...thighs, ...knees, ...shins, ...socks, ...shoes]) m.visible = false;
  }
  // Vecteurs de travail (aucune allocation à chaque image)
  const knee = new THREE.Vector3();
  const elbow = new THREE.Vector3();
  const hip = new THREE.Vector3();
  const pedalP = new THREE.Vector3();
  const ankle = new THREE.Vector3();
  const sh = new THREE.Vector3();
  const hand = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const invBody = new THREE.Matrix4();
  const poleKnee = new THREE.Vector3(1, 0.05, 0);
  const poleElbow = new THREE.Vector3(-0.3, -1, 0);

  const pose = (angle: number, wheelTurn: number, effort: number) => {
    for (const w of wheels) w.rotation.z -= wheelTurn;
    crankset.rotation.z = -angle;
    // Le buste suit un peu les jambes : roulis du bassin et petit tangage, plus marqués sous l'effort
    const rock = Math.sin(angle) * (0.012 + 0.03 * effort);
    body.rotation.x = rock;
    body.position.y = Math.abs(Math.cos(angle)) * 0.006 * (0.5 + effort);
    head.rotation.x = -rock * 0.6;
    body.updateMatrix();
    invBody.copy(body.matrix).invert();
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? 1 : -1; // 0 : droite (+z), 1 : gauche
      const a = -angle + (i === 0 ? 0 : Math.PI);
      pedalP.set(BB.x + Math.cos(a) * CRANK, BB.y + Math.sin(a) * CRANK, s * 0.12);
      pedals[i].position.copy(pedalP);
      // Cheville : au-dessus de la pédale, talon qui descend un peu en bas du coup de pédale (« ankling »)
      const ankleTilt = -0.25 + 0.35 * Math.sin(a + 0.6);
      ankle.set(pedalP.x - 0.07 * Math.cos(ankleTilt), pedalP.y + 0.075, s * 0.11);
      hip.set(HIP.x, HIP.y + body.position.y, s * HIP.z);
      solve2(hip, ankle, THIGH, SHIN, poleKnee, knee);
      placeTube(thighs[i], hip, knee);
      knees[i].position.copy(knee);
      placeTube(shins[i], knee, ankle);
      tmp.copy(ankle).lerp(knee, 0.18);
      placeTube(socks[i], ankle, tmp);
      shoes[i].position.copy(ankle).add(tmp.set(0, -0.045, 0));
      shoes[i].rotation.set(0, 0, ankleTilt * 0.5 - 0.1);
      if (ht) {
        ht.ankles[i].set(pedalP.x - 0.06 * Math.cos(ankleTilt), pedalP.y + 0.085, s * 0.11);
        ht.toes[i].set(pedalP.x + 0.12 * Math.cos(ankleTilt * 0.6), pedalP.y + 0.03, s * 0.11);
      }
      // Bras : épaule → coude → main sur la cocotte
      sh.set(SHOULDER.x, SHOULDER.y, s * SHOULDER.z);
      hand.set(HOOD.x - 0.02, HOOD.y + 0.02, s * HOOD.z);
      // le bras appartient au buste qui oscille : main ramenée dans son repère
      hand.applyMatrix4(invBody);
      solve2(sh, hand, UPPER_ARM, FOREARM, poleElbow.set(-0.3, -1, s * 0.6), elbow);
      placeTube(upperArms[i], sh, elbow);
      placeTube(forearms[i], elbow, hand);
      hands[i].position.copy(hand);
    }
    if (human && ht) {
      ht.rock = rock * 0.6;
      human.pose(ht);
    }
  };
  pose(0, 0, 0);

  let current = opts.jersey;
  let lookKey = '';
  return {
    group,
    pose,
    eye,
    setColor(c: string) {
      if (c === current) return;
      current = c;
      jerseyM.color.set(c);
      human?.setColor(c);
    },
    setLook(l) {
      const key = `${l.frame}${l.helmet}${l.skin}${l.shorts}${l.socks}`;
      if (key === lookKey) return;
      lookKey = key;
      (frameM as THREE.MeshStandardMaterial).color.set(l.frame);
      (helmetM as THREE.MeshStandardMaterial).color.set(l.helmet);
      (skinM as THREE.MeshStandardMaterial).color.set(l.skin);
      if (l.shorts) (shortsM as THREE.MeshStandardMaterial).color.set(l.shorts);
      if (l.socks) (socksM as THREE.MeshStandardMaterial).color.set(l.socks);
      human?.setLook(l);
    },
    setHeadVisible(v: boolean) {
      head.visible = v;
      human?.setHeadVisible(v);
    },
    dispose() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      human?.dispose();
    },
  };
}
