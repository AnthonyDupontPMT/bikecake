// Qualité « Photo » : matériaux à partir de textures photo CC0 (Poly Haven, voir photo/CREDITS.md).
// Chargées seulement dans cette qualité (~1,2 Mo, mises en cache hors ligne avec le reste de l'app).

import * as THREE from 'three';
import grassDiff from './photo/grass_diff.webp?url';
import grassNor from './photo/grass_nor.webp?url';
import grassArm from './photo/grass_arm.webp?url';
import macroDiff from './photo/macro_diff.webp?url';
import asphaltDiff from './photo/asphalt_diff.webp?url';
import asphaltNor from './photo/asphalt_nor.webp?url';
import asphaltArm from './photo/asphalt_arm.webp?url';
import gravelDiff from './photo/gravel_diff.webp?url';
import gravelNor from './photo/gravel_nor.webp?url';

export interface PhotoKit {
  ground: THREE.MeshStandardMaterial;
  road: THREE.MeshStandardMaterial;
  shoulder: THREE.MeshStandardMaterial;
  /** Taille d'une répétition (m) : herbe, route (largeur et longueur), gravier. */
  grassTileM: number;
  roadTileM: number;
  gravelTileM: number;
  dispose(): void;
}

/** Largeur réelle de la route (m), et de la photo d'asphalte (3 m × 3 m). */
const ROAD_W = 7.2;
const ASPHALT_M = 3;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Texture introuvable : ${url}`));
    img.src = url;
  });
}

function tex(img: HTMLImageElement | HTMLCanvasElement, srgb: boolean, anisotropy: number) {
  const t = img instanceof HTMLCanvasElement ? new THREE.CanvasTexture(img) : new THREE.Texture(img);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = anisotropy;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.needsUpdate = true;
  return t;
}

/**
 * Carré de route de ROAD_W × ROAD_W mètres : photo d'asphalte répétée, puis marquages peints.
 * paint : couleur des lignes sur cette carte (diffuse : blanc ; relief : « plat » ; rugosité : peinture).
 */
function roadSquare(img: HTMLImageElement, paint: (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, kind: 'edge' | 'center') => void) {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const tile = (S * ASPHALT_M) / ROAD_W;
  for (let x = 0; x < S; x += tile) for (let y = 0; y < S; y += tile) g.drawImage(img, x, y, tile, tile);
  paint(g, S * 0.045, 0, S * 0.03, S, 'edge');
  paint(g, S * 0.925, 0, S * 0.03, S, 'edge');
  paint(g, S * 0.489, 0, S * 0.022, S * (3 / ROAD_W), 'center'); // tiret de 3 m
  return c;
}

export async function loadPhotoKit(renderer: THREE.WebGLRenderer): Promise<PhotoKit> {
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const [gD, gN, gA, mD, aD, aN, aA, vD, vN] = await Promise.all(
    [grassDiff, grassNor, grassArm, macroDiff, asphaltDiff, asphaltNor, asphaltArm, gravelDiff, gravelNor].map(loadImage),
  );
  const textures: THREE.Texture[] = [];
  const T = (img: HTMLImageElement | HTMLCanvasElement, srgb: boolean) => {
    const t = tex(img, srgb, aniso);
    textures.push(t);
    return t;
  };

  // Herbe : détail photo (2,5 m), mélangé à une seconde lecture plus large et à une vue aérienne (70 m)
  // pour casser la répétition ; teinte du relief (prairie, hauteurs, roche) par couleurs de sommets.
  const macro = T(mD, true);
  const grassArmT = T(gA, false);
  const ground = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: T(gD, true),
    normalMap: T(gN, false),
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughnessMap: grassArmT,
    aoMap: grassArmT,
    aoMapIntensity: 0.6,
    roughness: 1,
  });
  ground.onBeforeCompile = (shader) => {
    shader.uniforms.macroMap = { value: macro };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vMacroUv;\nvarying float vViewDist;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvMacroUv = position.xz / 70.0;\nvViewDist = -mvPosition.z;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D macroMap;\nvarying vec2 vMacroUv;\nvarying float vViewDist;')
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
          vec4 t1 = texture2D(map, vMapUv);
          vec4 t2 = texture2D(map, vMapUv * 0.27 + vec2(0.31, 0.17));
          vec3 detail = mix(t1.rgb, t2.rgb, 0.45);
          // Couleur : la vue aérienne (prés, terre, herbe sèche) ; relief fin : la luminosité de l'herbe photo,
          // qui s'efface au loin. De près (< 25 m), l'herbe photo garde sa propre couleur.
          float far = smoothstep(30.0, 300.0, vViewDist);
          float lum = dot(detail, vec3(0.299, 0.587, 0.114)) / 0.29;
          vec3 macroCol = texture2D(macroMap, vMacroUv).rgb * (0.29 / 0.146);
          vec3 col = macroCol * mix(lum, 1.0, far);
          float near = 1.0 - smoothstep(4.0, 25.0, vViewDist);
          diffuseColor.rgb *= mix(col, detail, near * 0.6);
        #endif`,
      );
  };
  ground.customProgramCacheKey = () => 'bikecake-ground-photo';

  // Route : asphalte photo, marquages peints sur les trois cartes
  const road = new THREE.MeshStandardMaterial({
    map: T(roadSquare(aD, (g, x, y, w, h, k) => { g.fillStyle = k === 'edge' ? 'rgba(236,234,226,0.93)' : 'rgba(240,206,120,0.92)'; g.fillRect(x, y, w, h); }), true),
    normalMap: T(roadSquare(aN, (g, x, y, w, h) => { g.fillStyle = 'rgb(128,128,255)'; g.fillRect(x, y, w, h); }), false),
    roughnessMap: T(roadSquare(aA, (g, x, y, w, h) => { g.fillStyle = 'rgb(255,150,0)'; g.fillRect(x, y, w, h); }), false),
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: 1,
    color: '#8a8a8a', // la photo est un asphalte clair, vieilli : on l'assombrit
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const shoulder = new THREE.MeshStandardMaterial({
    map: T(vD, true),
    normalMap: T(vN, false),
    roughness: 0.95,
    color: '#d8cdb8',
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  return {
    ground,
    road,
    shoulder,
    grassTileM: 2.5,
    roadTileM: ROAD_W,
    gravelTileM: 2,
    dispose() {
      textures.forEach((t) => t.dispose());
      [ground, road, shoulder].forEach((m) => m.dispose());
    },
  };
}
