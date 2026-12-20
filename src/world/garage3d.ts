// Garage : le cycliste seul sur un plateau qui tourne, pour essayer son apparence. Chargé à la demande.

import * as THREE from 'three';
import { makeRider3D, type Rider3D } from './rider3d';
import { loadHuman } from './human3d';
import { modelKey, type Look } from '../look';

export interface Garage {
  setJersey(c: string): void;
  setLook(l: Look): void;
  dispose(): void;
}

export async function createGarage(canvas: HTMLCanvasElement, opts: { jersey: string; look: Look; realistic: boolean }): Promise<Garage> {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  camera.position.set(0.2, 1.25, 4.1);
  camera.lookAt(0, 0.82, 0);
  scene.add(new THREE.HemisphereLight('#ffffff', '#e8ddd2', 1.6));
  const key = new THREE.DirectionalLight('#fff4e6', 2.4);
  key.position.set(2.5, 4, 3);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  scene.add(key);
  const rim = new THREE.DirectionalLight('#ffd6e3', 1.2);
  rim.position.set(-3, 2, -2);
  scene.add(rim);
  // Plateau
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.3, 0.06, 64), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 }));
  disc.position.y = -0.03;
  disc.receiveShadow = true;
  scene.add(disc);

  const human = opts.realistic ? await loadHuman().catch(() => null) : null;
  const build = (l: Look, jersey: string): Rider3D => {
    const r = makeRider3D({ quality: 'high', jersey, human: human ?? undefined, model: l, shorts: l.shorts, socks: l.socks });
    r.setLook(l);
    return r;
  };
  let rider: Rider3D = build(opts.look, opts.jersey);
  let jersey = opts.jersey;
  let built = modelKey(opts.look);
  const turn = new THREE.Group();
  turn.add(rider.group);
  turn.rotation.y = -Math.PI / 2 + 0.7; // de trois quarts face
  scene.add(turn);

  let raf = 0;
  let sizeKey = '';
  let crank = 0;
  let last = performance.now();
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (w && h && `${w}x${h}` !== sizeKey) {
      sizeKey = `${w}x${h}`;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    turn.rotation.y += dt * 0.35;
    crank += dt * 7.5; // ~70 tr/min
    rider.pose(crank, dt * 2, 0.3);
    renderer.render(scene, camera);
  };
  raf = requestAnimationFrame(frame);
  return {
    setJersey: (c) => {
      jersey = c;
      rider.setColor(c);
    },
    setLook: (l) => {
      // Un autre modèle (vélo, roues, casque, lunettes) : on reconstruit le cycliste sur le plateau
      if (modelKey(l) !== built) {
        turn.remove(rider.group);
        rider.dispose();
        rider = build(l, jersey);
        turn.add(rider.group);
        built = modelKey(l);
      } else rider.setLook(l);
    },
    dispose() {
      cancelAnimationFrame(raf);
      rider.dispose();
      disc.geometry.dispose();
      (disc.material as THREE.Material).dispose();
      renderer.dispose();
    },
  };
}
