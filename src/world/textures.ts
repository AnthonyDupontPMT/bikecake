// Textures générées en code (canvas) : rien à télécharger, aucune licence. Qualité élevée seulement.

import * as THREE from 'three';
import { rng } from './track';

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!] as const;
}

function finish(c: HTMLCanvasElement, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Bruit « valeur » lissé, pour des variations douces. */
function blotches(g: CanvasRenderingContext2D, w: number, h: number, rand: () => number, n: number, colors: string[], rMin: number, rMax: number, alpha: number) {
  for (let i = 0; i < n; i++) {
    const x = rand() * w, y = rand() * h, r = rMin + rand() * (rMax - rMin);
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    const c = colors[Math.floor(rand() * colors.length)];
    grd.addColorStop(0, c);
    grd.addColorStop(1, 'transparent');
    g.globalAlpha = alpha;
    g.fillStyle = grd;
    // dessiné aussi de l'autre côté des bords : la texture se répète sans couture
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
      g.save();
      g.translate(dx, dy);
      g.fillRect(x - r, y - r, r * 2, r * 2);
      g.restore();
    }
  }
  g.globalAlpha = 1;
}

/**
 * Asphalte : grain, taches, lignes de rive blanches et ligne centrale en tirets.
 * u : travers de la route (0 → 1), v : le long (une répétition = 8 m : tiret 3 m, espace 5 m).
 */
export function asphaltTexture(): THREE.Texture {
  const W = 256, H = 512;
  const [c, g] = canvas(W, H);
  const rand = rng(7);
  g.fillStyle = '#55585f';
  g.fillRect(0, 0, W, H);
  blotches(g, W, H, rand, 60, ['#4a4d54', '#62656c', '#505259'], 10, 50, 0.5);
  // traces de roues, un peu plus sombres et lisses
  for (const u of [0.3, 0.7]) {
    const grd = g.createLinearGradient(W * (u - 0.1), 0, W * (u + 0.1), 0);
    grd.addColorStop(0, 'transparent');
    grd.addColorStop(0.5, 'rgba(40,42,48,0.35)');
    grd.addColorStop(1, 'transparent');
    g.fillStyle = grd;
    g.fillRect(W * (u - 0.1), 0, W * 0.2, H);
  }
  // gravillons
  const img = g.getImageData(0, 0, W, H);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rand() - 0.5) * 34;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  // lignes
  g.fillStyle = 'rgba(245,243,236,0.92)';
  g.fillRect(W * 0.045, 0, W * 0.03, H);
  g.fillRect(W * 0.925, 0, W * 0.03, H);
  g.fillStyle = 'rgba(255,226,150,0.9)';
  g.fillRect(W * 0.49, 0, W * 0.022, H * (3 / 8));
  return finish(c);
}

/** Herbe : touffes et variations, se répète tous les quelques mètres. */
export function grassTexture(): THREE.Texture {
  const W = 512;
  const [c, g] = canvas(W, W);
  const rand = rng(11);
  g.fillStyle = '#d6d6d6';
  g.fillRect(0, 0, W, W);
  // pas de grosses taches ici : vues d'en haut, elles se répéteraient en damier
  // brins
  for (let i = 0; i < 9000; i++) {
    const x = rand() * W, y = rand() * W, l = 3 + rand() * 7, a = -Math.PI / 2 + (rand() - 0.5) * 0.9;
    const v = 165 + Math.floor(rand() * 90);
    g.strokeStyle = `rgba(${v},${v},${v},0.45)`;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  // texture en niveaux de gris : la couleur vient du relief (prairie, hauteurs, roche)
  return finish(c);
}

/** Bas-côté en gravier clair. */
export function gravelTexture(): THREE.Texture {
  const W = 128, H = 256;
  const [c, g] = canvas(W, H);
  const rand = rng(23);
  g.fillStyle = '#cdbb9b';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 2500; i++) {
    const v = 150 + Math.floor(rand() * 90);
    g.fillStyle = `rgb(${v},${v - 12},${v - 30})`;
    g.fillRect(rand() * W, rand() * H, 1 + rand() * 2.5, 1 + rand() * 2.5);
  }
  return finish(c);
}

/** Carte de relief (normal map) à partir d'une hauteur h(x, y) ∈ [0, 1], répétable. */
function normalFromHeight(W: number, h: (x: number, y: number) => number, strength: number): THREE.Texture {
  const [c, g] = canvas(W, W);
  const H = new Float32Array(W * W);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) H[y * W + x] = h(x, y);
  const img = g.createImageData(W, W);
  const at = (x: number, y: number) => H[((y + W) % W) * W + ((x + W) % W)];
  for (let y = 0; y < W; y++)
    for (let x = 0; x < W; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * W + x) * 4;
      img.data[i] = (-dx / l * 0.5 + 0.5) * 255;
      img.data[i + 1] = (-dy / l * 0.5 + 0.5) * 255;
      img.data[i + 2] = (1 / l * 0.5 + 0.5) * 255;
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  return finish(c, false);
}

/** Maille de tissu technique (maillot) : petites boucles en V, en rangs. */
export function knitNormal(): THREE.Texture {
  const W = 128, cell = 8;
  return normalFromHeight(W, (x, y) => {
    const cx = (x % cell) / cell - 0.5, cy = (y % cell) / cell;
    const v = Math.abs(cx) * 2 - cy * 0.6; // forme en V
    return 0.5 + 0.5 * Math.cos(v * Math.PI * 1.6) * Math.sin(cy * Math.PI);
  }, 2.2);
}

/** Grain de peau : pores et micro-relief doux. */
export function poreNormal(): THREE.Texture {
  const W = 256;
  const r = rng(5);
  const pores = Array.from({ length: 900 }, () => [r() * W, r() * W, 0.6 + r() * 1.4]);
  const H = new Float32Array(W * W);
  for (const [px, py, rad] of pores)
    for (let dy = -3; dy <= 3; dy++)
      for (let dx = -3; dx <= 3; dx++) {
        const d = Math.hypot(dx, dy) / rad;
        if (d < 1) H[((Math.round(py) + dy + W) % W) * W + ((Math.round(px) + dx + W) % W)] -= (1 - d) * 0.6;
      }
  return normalFromHeight(W, (x, y) => H[y * W + x] + 0.15 * Math.sin(x * 0.21 + Math.sin(y * 0.13) * 2), 1.4);
}
