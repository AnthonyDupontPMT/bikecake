// Arbres « photo » : de vrais modèles 3D CC0 (Poly Haven) rendus une fois en image (imposteurs),
// plantés par milliers comme des cartes qui se tournent vers la caméra autour de leur tronc.
// L'ombre est calculée avec la carte tournée vers le soleil : sa forme est celle de l'arbre.

import * as THREE from 'three';
import atlasUrl from './photo/trees_atlas.webp?url';

/** Emplacement de chaque image dans l'atlas (voir photo/CREDITS.md). */
export const SPRITES = [
  { kind: 'tree', u0: 0.0, u1: 0.20068, v0: 0, v1: 1, aspect: 0.7904 },
  { kind: 'tree', u0: 0.20166, u1: 0.40186, v0: 0, v1: 1, aspect: 0.7885 },
  { kind: 'tree', u0: 0.40283, u1: 0.64258, v0: 0, v1: 1, aspect: 0.9442 },
  { kind: 'shrub', u0: 0.64355, u1: 0.99805, v0: 0, v1: 0.68269, aspect: 2.0451 },
] as const;

export interface Planting {
  sprite: number;
  x: number;
  y: number;
  z: number;
  /** Hauteur (m). */
  h: number;
  tint: THREE.Color;
}

const BILLBOARD = /* glsl */ `
  vec4 bbC = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vec3 bbTo = cameraPosition - bbC.xyz;
  bbTo.y = 0.0;
  bbTo = normalize(bbTo + vec3(1e-4, 0.0, 0.0));
  vec3 bbR = vec3(bbTo.z, 0.0, -bbTo.x);
  vec3 bbW = bbC.xyz + bbR * transformed.x * length(instanceMatrix[0].xyz) + vec3(0.0, transformed.y * length(instanceMatrix[1].xyz), 0.0);
  vec4 mvPosition = viewMatrix * vec4(bbW, 1.0);
  gl_Position = projectionMatrix * mvPosition;
`;

function billboard(shader: { vertexShader: string }, lit: boolean) {
  let v = shader.vertexShader.replace('#include <project_vertex>', BILLBOARD).replace('#include <worldpos_vertex>', 'vec4 worldPosition = vec4(bbW, 1.0);');
  if (lit)
    // Normale : vers le ciel et un peu vers la caméra (un feuillage est éclairé de partout)
    v = v.replace(
      '#include <defaultnormal_vertex>',
      `vec4 nC = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
       vec3 nTo = cameraPosition - nC.xyz; nTo.y = 0.0; nTo = normalize(nTo + vec3(1e-4, 0.0, 0.0));
       vec3 transformedNormal = normalize((viewMatrix * vec4(normalize(nTo * 0.55 + vec3(0.0, 1.0, 0.0)), 0.0)).xyz);`,
    );
  shader.vertexShader = v;
}

function loadTexture(url: string, renderer: THREE.WebGLRenderer): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    new THREE.TextureLoader().load(
      url,
      (t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
        resolve(t);
      },
      undefined,
      () => reject(new Error('Atlas des arbres introuvable')),
    );
  });
}

export async function loadImpostorAtlas(renderer: THREE.WebGLRenderer) {
  return loadTexture(atlasUrl, renderer);
}

/** Une forêt d'imposteurs : un maillage instancié par image de l'atlas. */
export function makeImpostors(atlas: THREE.Texture, plantings: Planting[], shadows: boolean): { group: THREE.Group; dispose(): void } {
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  SPRITES.forEach((sp, si) => {
    const list = plantings.filter((p) => p.sprite === si);
    if (!list.length) return;
    // Carte 1 × 1, pied au sol, UV limitées à l'image dans l'atlas
    const geo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, sp.u0 + uv.getX(i) * (sp.u1 - sp.u0), sp.v0 + uv.getY(i) * (sp.v1 - sp.v0));
    // alphaToCoverage : bords des feuilles adoucis (antialiasing) ; seuil bas pour que le feuillage ne s'émiette pas de loin
    const mat = new THREE.MeshStandardMaterial({ map: atlas, alphaTest: 0.22, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.9, color: '#ffffff', emissive: '#16200e' });
    mat.onBeforeCompile = (s) => billboard(s, true);
    mat.customProgramCacheKey = () => 'bikecake-impostor';
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: atlas, alphaTest: 0.45, side: THREE.DoubleSide });
    depth.onBeforeCompile = (s) => billboard(s, false);
    depth.customProgramCacheKey = () => 'bikecake-impostor-depth';
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    mesh.customDepthMaterial = depth;
    mesh.castShadow = shadows;
    mesh.receiveShadow = false;
    const m = new THREE.Matrix4();
    list.forEach((p, i) => {
      m.compose(new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion(), new THREE.Vector3(p.h * sp.aspect, p.h, 1));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, p.tint);
    });
    // La sphère englobante d'un InstancedMesh se calcule sur les positions : ok pour l'élagage
    mesh.computeBoundingSphere();
    group.add(mesh);
    disposables.push(geo, mat, depth);
  });
  return { group, dispose: () => disposables.forEach((d) => d.dispose()) };
}
