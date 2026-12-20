// Cycliste « Photo » : un vrai corps humain (MakeHuman, CC0 ; voir tools/makehuman/build_rider.py),
// avec squelette, posé sur le vélo à chaque image par cinématique inverse :
// bassin sur la selle, dos penché, tête relevée, pieds sur les pédales, mains sur les cocottes, doigts serrés.

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import cyclistUrl from './rider/cyclist.glb?url';
import { knitNormal, poreNormal } from './textures';

export interface HumanTemplate {
  scene: THREE.Group;
  /** Bout de chaque os (repère du modèle, m). */
  tails: Record<string, [number, number, number]>;
  /** Tête et pieds au repos (pour casque, lunettes, chaussures). */
  headBox: THREE.Box3;
  footBox: { L: THREE.Box3; R: THREE.Box3 };
}

let templateP: Promise<HumanTemplate> | null = null;

/** GLTFLoader retire « . » et « : » des noms de nœuds : upperleg01.L → upperleg01L. */
const clean = (n: string) => n.replace(/[[\].:/]/g, '');

/** Chargé une seule fois (~1,1 Mo), partagé par tous les cyclistes. */
export function loadHuman(): Promise<HumanTemplate> {
  templateP ??= new GLTFLoader().loadAsync(cyclistUrl).then((g) => {
    const tails = (g.parser.json.extras?.tails ?? {}) as HumanTemplate['tails'];
    const mesh = g.scene.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh;
    const bones = mesh.skeleton.bones.map((b) => b.name);
    const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
    const si = mesh.geometry.attributes.skinIndex as THREE.BufferAttribute;
    const sw = mesh.geometry.attributes.skinWeight as THREE.BufferAttribute;
    const box = (pred: (name: string) => boolean) => {
      const b = new THREE.Box3();
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++)
        if (sw.getX(i) > 0.5 && pred(bones[si.getX(i)])) b.expandByPoint(v.fromBufferAttribute(pos, i));
      return b;
    };
    return {
      scene: g.scene,
      tails,
      headBox: box((n) => n === 'head'),
      footBox: { L: box((n) => n === clean('foot.L') || n === clean('toe1-1.L')), R: box((n) => n === clean('foot.R') || n === clean('toe1-1.R')) },
    };
  });
  return templateP;
}

/** Cibles de la pose, dans le repère du vélo (+x avant, +y haut, +z droite). */
// Textures de tissu et de peau, générées une fois (répétées sur les UV MakeHuman)
let shared: { knit: THREE.Texture; pores: THREE.Texture } | null = null;
function sharedTextures() {
  if (!shared) {
    const knit = knitNormal();
    knit.repeat.set(90, 90);
    const pores = poreNormal();
    pores.repeat.set(24, 24);
    shared = { knit, pores };
  }
  return shared;
}

export interface HumanTargets {
  saddle: THREE.Vector3;
  /** Chevilles [droite, gauche], pointes de pied, cocottes. */
  ankles: [THREE.Vector3, THREE.Vector3];
  toes: [THREE.Vector3, THREE.Vector3];
  hoods: [THREE.Vector3, THREE.Vector3];
  /** Roulis du bassin (rad). */
  rock: number;
}

export interface Human3D {
  root: THREE.Group;
  pose(t: HumanTargets): void;
  setColor(c: string): void;
  setHeadVisible(v: boolean): void;
  setLook(l: { helmet: string; skin: string; shorts?: string; socks?: string }): void;
  dispose(): void;
}

const X = new THREE.Vector3(1, 0, 0);
const Z = new THREE.Vector3(0, 0, 1);

export function makeHuman(t: HumanTemplate, opts: { jersey: string; shadows: boolean; helmet?: string; skin?: string; helmetModel?: 'route' | 'aero'; glasses?: boolean; shorts?: string; socks?: string }): Human3D {
  const model = cloneSkinned(t.scene) as THREE.Group;
  // Le modèle regarde vers +z, sa gauche vers +x : on le tourne pour qu'il regarde vers +x (avant du vélo)
  const root = new THREE.Group();
  const holder = new THREE.Group();
  holder.rotation.y = Math.PI / 2;
  holder.add(model);
  root.add(holder);

  const mats: THREE.Material[] = [];
  const tex = sharedTextures();
  const skin = new THREE.MeshPhysicalMaterial({ color: opts.skin ?? '#b97c5a', roughness: 0.5, sheen: 0.35, sheenRoughness: 0.6, sheenColor: new THREE.Color('#ff9f80'), normalMap: tex.pores, normalScale: new THREE.Vector2(0.35, 0.35) });
  const jersey = new THREE.MeshPhysicalMaterial({ color: opts.jersey, roughness: 0.7, sheen: 0.25, sheenRoughness: 0.8, sheenColor: new THREE.Color('#ffffff'), normalMap: tex.knit, normalScale: new THREE.Vector2(0.45, 0.45) });
  const shorts = new THREE.MeshPhysicalMaterial({ color: opts.shorts ?? '#121317', roughness: 0.38, sheen: 0.6, sheenRoughness: 0.35, sheenColor: new THREE.Color('#7a8090'), normalMap: tex.knit, normalScale: new THREE.Vector2(0.2, 0.2) });
  const sock = new THREE.MeshStandardMaterial({ color: opts.socks ?? '#efefea', roughness: 0.9, normalMap: tex.knit, normalScale: new THREE.Vector2(0.6, 0.6) });
  const trim = new THREE.MeshStandardMaterial({ color: '#1c2333', roughness: 0.6 });
  const zip = new THREE.MeshStandardMaterial({ color: '#c9ccd2', roughness: 0.3, metalness: 0.8 });
  mats.push(skin, jersey, shorts, sock, trim, zip);
  const byName: Record<string, THREE.Material> = { skin, jersey, shorts, sock, trim, zip };
  model.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    m.material = byName[(m.material as THREE.Material).name] ?? skin;
    m.castShadow = opts.shadows;
    m.frustumCulled = false; // la boîte englobante du maillage au repos ne suit pas la pose
  });

  const bone = (n: string) => model.getObjectByName(clean(n)) as THREE.Bone;
  const B = {
    root: bone('root'),
    spine: ['spine05', 'spine04', 'spine03', 'spine02', 'spine01'].map(bone).filter(Boolean),
    neck: ['neck01', 'neck02', 'neck03'].map(bone).filter(Boolean),
    head: bone('head'),
  };
  // Direction de repos d'un os vers un autre (repère local : les os n'ont aucune rotation au repos)
  const restHead = (n: string) => {
    const b = bone(n);
    const v = new THREE.Vector3();
    for (let o: THREE.Object3D | null = b; o && (o as THREE.Bone).isBone; o = o.parent) v.add(o.position);
    return v;
  };
  const dirTo = (a: string, b: string) => restHead(b).sub(restHead(a)).normalize();
  const len = (a: string, b: string) => restHead(b).distanceTo(restHead(a));
  const side = (s: 'L' | 'R') => ({
    thigh: bone(`upperleg01.${s}`),
    shin: bone(`lowerleg01.${s}`),
    foot: bone(`foot.${s}`),
    upper: bone(`upperarm01.${s}`),
    fore: bone(`lowerarm01.${s}`),
    wrist: bone(`wrist.${s}`),
    thighDir: dirTo(`upperleg01.${s}`, `lowerleg01.${s}`),
    shinDir: dirTo(`lowerleg01.${s}`, `foot.${s}`),
    footDir: dirTo(`foot.${s}`, `toe1-1.${s}`),
    upperDir: dirTo(`upperarm01.${s}`, `lowerarm01.${s}`),
    foreDir: dirTo(`lowerarm01.${s}`, `wrist.${s}`),
    wristDir: dirTo(`wrist.${s}`, `finger3-1.${s}`),
    lThigh: len(`upperleg01.${s}`, `lowerleg01.${s}`),
    lShin: len(`lowerleg01.${s}`, `foot.${s}`),
    lUpper: len(`upperarm01.${s}`, `lowerarm01.${s}`),
    lFore: len(`lowerarm01.${s}`, `wrist.${s}`),
    fingers: [1, 2, 3, 4, 5].flatMap((f) => [1, 2, 3].map((k) => bone(`finger${f}-${k}.${s}`))).filter(Boolean),
  });
  const S = { R: side('R'), L: side('L') };
  // Taille : jambes à la mesure du vélo (selle réglée pour ~0,87 m de la hanche à la cheville)
  const scale = 0.87 / (S.L.lThigh + S.L.lShin);
  holder.scale.setScalar(scale);

  // Casque, lunettes (attachés à la tête), chaussures (aux pieds)
  const hb = t.headBox;
  const hc = hb.getCenter(new THREE.Vector3()).sub(restHead('head'));
  const hs = hb.getSize(new THREE.Vector3());
  const helmetM = new THREE.MeshPhysicalMaterial({ color: opts.helmet ?? '#f4f1ea', roughness: 0.25, clearcoat: 0.8 });
  const darkM = new THREE.MeshStandardMaterial({ color: '#1d2027', roughness: 0.5 });
  const lensM = new THREE.MeshPhysicalMaterial({ color: '#10161c', roughness: 0.05, metalness: 0.6, clearcoat: 1 });
  const shoeM = new THREE.MeshStandardMaterial({ color: '#f2f2ef', roughness: 0.35 });
  mats.push(helmetM, darkM, lensM, shoeM);
  const geos: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D) => {
    geos.push(g);
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = opts.shadows;
    parent.add(mesh);
    return mesh;
  };
  const helmet = add(new THREE.SphereGeometry(0.5, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.56), helmetM, B.head);
  const aero = opts.helmetModel === 'aero';
  // Casque aéro : coque lisse, allongée vers l'arrière (queue), sans aérations
  helmet.scale.set(hs.x * (aero ? 1.12 : 1.22), hs.y * (aero ? 0.86 : 0.82), hs.z * (aero ? 1.9 : 1.38));
  helmet.position.copy(hc).add(new THREE.Vector3(0, hs.y * 0.12, -hs.z * (aero ? 0.32 : 0.08)));
  helmet.rotation.x = aero ? -0.32 : -0.18;
  if (!aero) {
    const vents = add(new THREE.SphereGeometry(0.505, 28, 6, 0, Math.PI * 2, 0, Math.PI * 0.18), darkM, helmet);
    vents.scale.setScalar(1);
  }
  if (opts.glasses !== false) {
    const glasses = add(new THREE.TorusGeometry(hs.x * 0.56, 0.012, 8, 32, Math.PI * 0.75), lensM, B.head);
    glasses.rotation.set(Math.PI / 2, 0, Math.PI / 2 + Math.PI * 0.125);
    glasses.scale.set(1, 1.05, 1.8);
    glasses.position.copy(hc).add(new THREE.Vector3(0, hs.y * 0.04, hs.z * 0.02));
  }
  for (const s of ['L', 'R'] as const) {
    const fb = t.footBox[s];
    const fc = fb.getCenter(new THREE.Vector3()).sub(restHead(`foot.${s}`));
    const fs = fb.getSize(new THREE.Vector3());
    const shoe = add(new THREE.CapsuleGeometry(0.5, 1, 6, 16), shoeM, S[s].foot);
    shoe.rotation.x = Math.PI / 2;
    shoe.scale.set(fs.x * 0.92, Math.max(0.05, fs.z * 0.98 - fs.x * 0.92), fs.y * 0.72);
    shoe.position.copy(fc).add(new THREE.Vector3(0, -fs.y * 0.02, 0));
    const sole = add(new THREE.BoxGeometry(1, 1, 1), darkM, S[s].foot);
    sole.scale.set(fs.x * 0.9, 0.012, fs.z * 0.95);
    sole.position.copy(fc).add(new THREE.Vector3(0, -fs.y * 0.38, 0));
  }

  // ——— Cinématique inverse ———
  const q = new THREE.Quaternion();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const wTarget = new THREE.Vector3();
  const aim = (b: THREE.Bone, restDir: THREE.Vector3, targetW: THREE.Vector3) => {
    b.updateWorldMatrix(true, false);
    v1.setFromMatrixPosition(b.matrixWorld);
    v2.copy(targetW).sub(v1).normalize();
    (b.parent as THREE.Object3D).getWorldQuaternion(q);
    v2.applyQuaternion(q.invert());
    b.quaternion.setFromUnitVectors(restDir, v2);
    b.updateWorldMatrix(false, true);
  };
  const worldPos = (b: THREE.Object3D, out: THREE.Vector3) => {
    b.updateWorldMatrix(true, false);
    return out.setFromMatrixPosition(b.matrixWorld);
  };
  /** Sommet du triangle a–?–c (côtés l1, l2), poussé vers « pole ». */
  const solve2 = (a: THREE.Vector3, c: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, out: THREE.Vector3) => {
    const ac = v1.copy(c).sub(a);
    const d = Math.min(l1 + l2 - 1e-4, Math.max(Math.abs(l1 - l2) + 1e-4, ac.length()));
    ac.normalize();
    const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    const sideV = v2.copy(pole).addScaledVector(ac, -pole.dot(ac)).normalize();
    return out.copy(a).addScaledVector(ac, x).addScaledVector(sideV, h);
  };

  // Posture : penché en avant (bassin + dos), tête relevée pour regarder la route
  const LEAN_PELVIS = 0.62;
  const LEAN_SPINE = 0.1; // par vertèbre
  const NECK_UP = -0.3; // par os du cou
  const HEAD_UP = -0.32;
  const hipMid = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const knee = new THREE.Vector3();
  const elbow = new THREE.Vector3();
  const hipW = new THREE.Vector3();
  const shW = new THREE.Vector3();
  const pole = new THREE.Vector3();
  const fwdW = new THREE.Vector3();
  const upW = new THREE.Vector3();
  const rightW = new THREE.Vector3();
  const rootRest = B.root.position.clone();

  const pose = (tg: HumanTargets) => {
    const g = root.parent ?? root;
    g.updateWorldMatrix(true, false);
    const toW = (p: THREE.Vector3, out: THREE.Vector3) => out.copy(p).applyMatrix4(g.matrixWorld);
    g.getWorldQuaternion(q);
    fwdW.set(1, 0, 0).applyQuaternion(q);
    upW.set(0, 1, 0).applyQuaternion(q);
    rightW.set(0, 0, 1).applyQuaternion(q);
    // 1. remise au repos, puis posture du buste
    model.traverse((o) => (o as THREE.Bone).isBone && (o as THREE.Bone).quaternion.identity());
    B.root.position.copy(rootRest);
    B.root.quaternion.setFromAxisAngle(X, LEAN_PELVIS).multiply(new THREE.Quaternion().setFromAxisAngle(Z, tg.rock));
    for (const s of B.spine) s.quaternion.setFromAxisAngle(X, LEAN_SPINE);
    for (const n of B.neck) n.quaternion.setFromAxisAngle(X, NECK_UP);
    B.head.quaternion.setFromAxisAngle(X, HEAD_UP);
    // 2. bassin sur la selle : on déplace le corps pour que le milieu des hanches y soit
    root.position.set(0, 0, 0);
    root.updateWorldMatrix(true, true);
    hipMid.copy(worldPos(S.L.thigh, tmp)).add(worldPos(S.R.thigh, v1)).multiplyScalar(0.5);
    toW(tg.saddle, wTarget);
    root.position.add(g.worldToLocal(wTarget.clone()).sub(g.worldToLocal(hipMid.clone())));
    root.updateWorldMatrix(true, true);
    // 3. jambes : genou par triangle, vers l'avant
    for (const [i, s] of [[0, 'R'], [1, 'L']] as const) {
      const L = S[s];
      worldPos(L.thigh, hipW);
      toW(tg.ankles[i], wTarget);
      pole.copy(fwdW).addScaledVector(rightW, i === 0 ? 0.08 : -0.08);
      solve2(hipW, wTarget, L.lThigh * scale, L.lShin * scale, pole, knee);
      aim(L.thigh, L.thighDir, knee);
      aim(L.shin, L.shinDir, wTarget);
      aim(L.foot, L.footDir, toW(tg.toes[i], tmp));
    }
    // 4. bras : coude vers le bas et l'extérieur, main sur la cocotte, doigts serrés
    for (const [i, s] of [[0, 'R'], [1, 'L']] as const) {
      const L = S[s];
      worldPos(L.upper, shW);
      toW(tg.hoods[i], wTarget);
      pole.copy(upW).multiplyScalar(-1).addScaledVector(rightW, i === 0 ? 0.7 : -0.7).addScaledVector(fwdW, -0.3);
      solve2(shW, wTarget, L.lUpper * scale, L.lFore * scale, pole, elbow);
      aim(L.upper, L.upperDir, elbow);
      aim(L.fore, L.foreDir, wTarget);
      aim(L.wrist, L.wristDir, tmp.copy(wTarget).addScaledVector(fwdW, 0.1).addScaledVector(upW, -0.035));
      // doigts : flexion autour de l'axe avant de la main au repos (paume tournée vers la cuisse)
      for (const f of L.fingers) f.quaternion.setFromAxisAngle(Z, (s === 'L' ? -1 : 1) * (f.name.startsWith('finger1') ? 0.35 : 0.9));
    }
  };

  let current = opts.jersey;
  return {
    root,
    pose,
    setColor(c: string) {
      if (c === current) return;
      current = c;
      jersey.color.set(c);
    },
    setHeadVisible(v: boolean) {
      B.head.scale.setScalar(v ? 1 : 0.001);
    },
    setLook(l) {
      skin.color.set(l.skin);
      helmetM.color.set(l.helmet);
      if (l.shorts) shorts.color.set(l.shorts);
      if (l.socks) sock.color.set(l.socks);
    },
    dispose() {
      mats.forEach((m) => m.dispose());
      geos.forEach((g) => g.dispose());
    },
  };
}
