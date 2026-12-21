#!/usr/bin/env python3
"""
Construit le cycliste « Photo » de BikeCake à partir de MakeHuman (données CC0).

Usage : python3 tools/makehuman/build_rider.py <dossier makehuman/data> <sortie .glb>

Le dossier vient de https://github.com/makehumancommunity/makehuman (makehuman/data :
3dobjs/base.obj, rigs/default.mhskel, rigs/default_weights.mhw, targets/macrodetails, et pour le visage
targets/mouth, targets/eyebrows, targets/cheek).

Étapes :
1. Corps de base + formes « macro » : homme, 25 ans, musclé, sec (silhouette de cycliste).
2. Squelette MakeHuman (articulations = moyennes de sommets), simplifié : visage, langue, orteils
   et poitrine fusionnés dans leur parent. Pose de repos sans rotation (orientation = identité).
3. Tenue peinte sur le corps (maillot et cuissard sont moulants) : une primitive par matière
   (peau, maillot, cuissard, chaussettes) pour changer la couleur du maillot à l'exécution.
3b. Bords nets (col, bas du cuissard) : faces découpées le long de lignes lisses.
   Visage peint en couleurs de sommet (sourcils, lèvres, joues, barbe), cheveux courts (cuir chevelu décalé),
   yeux (sphères d'aide MakeHuman, UV projetées de face).
4. Export GLB (positions, normales lissées, UV, os, poids ; mètres, y en haut, face vers +z).
"""
import json
import struct
import sys
from collections import defaultdict
from pathlib import Path

import numpy as np

DATA = Path(sys.argv[1])
OUT = Path(sys.argv[2])
SCALE = 0.1  # MakeHuman travaille en décimètres

# ---------------------------------------------------------------- 1. maillage et formes
verts, uvs, faces = [], [], []  # faces : (indices sommets, indices uv, groupe)
group = None
for line in open(DATA / '3dobjs/base.obj'):
    p = line.split()
    if not p:
        continue
    if p[0] == 'v':
        verts.append([float(x) for x in p[1:4]])
    elif p[0] == 'vt':
        uvs.append([float(x) for x in p[1:3]])
    elif p[0] == 'g':
        group = p[1]
    elif p[0] == 'f':
        vi = [int(t.split('/')[0]) - 1 for t in p[1:]]
        ti = [int(t.split('/')[1]) - 1 for t in p[1:]]
        faces.append((vi, ti, group))
V = np.array(verts, dtype=np.float64)
UV = np.array(uvs, dtype=np.float64)


def target(name):
    d = np.zeros_like(V)
    for line in open(DATA / 'targets/macrodetails' / name):
        if line.startswith('#') or not line.strip():
            continue
        i, x, y, z = line.split()
        d[int(i)] = [float(x), float(y), float(z)]
    return d


# Curseurs MakeHuman : muscle 0,75, poids 0,35, taille 0,55, proportions 0,6
muscle = {'averagemuscle': 0.5, 'maxmuscle': 0.5}
weight = {'minweight': 0.3, 'averageweight': 0.7}
races = {'caucasian': 0.5, 'african': 0.25, 'asian': 0.25}
delta = np.zeros_like(V)
for m, wm in muscle.items():
    for w, ww in weight.items():
        k = wm * ww
        delta += k * target(f'universal-male-young-{m}-{w}.target')
        delta += k * 0.1 * target(f'height/male-young-{m}-{w}-maxheight.target')
        delta += k * 0.2 * target(f'proportions/male-young-{m}-{w}-idealproportions.target')
for r, wr in races.items():
    delta += wr * target(f'{r}-male-young.target')
V = (V + delta) * SCALE


def mask(name):
    """Zone d'une cible MakeHuman (0 → 1) : les sommets qu'elle déplace, pondérés par le déplacement."""
    d = np.zeros(len(V))
    for line in open(DATA / 'targets' / name):
        if line.startswith('#') or not line.strip():
            continue
        i, x, y, z = line.split()
        d[int(i)] = np.linalg.norm([float(x), float(y), float(z)])
    return d / d.max()


def ss(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

# ---------------------------------------------------------------- 2. squelette
skel = json.load(open(DATA / 'rigs/default.mhskel'))
joint = {name: V[idx].mean(axis=0) for name, idx in skel['joints'].items()}
bones = skel['bones']
head = {b: joint[d['head']] for b, d in bones.items()}
tail = {b: joint[d['tail']] for b, d in bones.items()}
parent = {b: d['parent'] for b, d in bones.items()}

KEEP_PREFIX = ('root', 'spine', 'neck', 'head', 'clavicle', 'shoulder01', 'upperarm', 'lowerarm', 'wrist',
               'metacarpal', 'finger', 'pelvis', 'upperleg', 'lowerleg', 'foot', 'toe1-1')
keep = [b for b in bones if b.startswith(KEEP_PREFIX)]


def kept(b):
    while b is not None and b not in keep:
        b = parent[b]
    return b


# ordre : parents avant enfants
order = []
def visit(b):
    if b in order:
        return
    if parent[b] is not None:
        visit(parent[b])
    order.append(b)
for b in keep:
    visit(b)
index = {b: i for i, b in enumerate(order)}

wts = json.load(open(DATA / 'rigs/default_weights.mhw'))['weights']
vw = defaultdict(lambda: defaultdict(float))
for b, lst in wts.items():
    kb = kept(b) or 'root'
    for v, w in lst:
        vw[v][kb] += w

# ---------------------------------------------------------------- 3. tenue
body = [f for f in faces if f[2] == 'body']

# Visage peint dans les couleurs de sommet (multipliées par la teinte de peau choisie) :
# sourcils, lèvres, joues, barbe de trois jours. Zones tirées des cibles MakeHuman (CC0).
X, Y, Z = (V[:, k] / SCALE for k in range(3))  # décimètres, comme les seuils ci-dessous
brow_t = mask('eyebrows/eyebrows-trans-up.target')
lo = Y[brow_t > 0.05].min()
brows = ss(0.15, 0.5, brow_t) * ss(lo + 0.13, lo + 0.17, Y) * (1 - ss(lo + 0.25, lo + 0.31, Y)) * ss(0.08, 0.18, abs(X)) * (1 - ss(0.6, 0.7, abs(X)))
lipm = np.maximum(mask('mouth/mouth-upperlip-volume-incr.target'), mask('mouth/mouth-lowerlip-volume-incr.target'))
lips = 0.7 * ss(0.2, 0.6, lipm)
ly0, ly1 = Y[lipm > 0.3].min(), Y[lipm > 0.3].max()
cheek = 0.5 * ss(0.2, 0.9, np.maximum(mask('cheek/l-cheek-volume-incr.target'), mask('cheek/r-cheek-volume-incr.target')))
stub = (1 - ss(ly1 + 0.02, ly1 + 0.15, Y)) * ss(ly0 - 0.75, ly0 - 0.45, Y) * (1 - lips) * ss(0.2, 0.6, Z)
COL = np.ones((len(V), 3))
COL *= (1 - 0.82 * brows)[:, None]
COL *= 1 - lips[:, None] * np.array([0.08, 0.4, 0.38])
COL *= 1 - cheek[:, None] * np.array([0, 0.12, 0.1])
COL *= 1 - stub[:, None] * np.array([0.42, 0.4, 0.36])

# Cheveux courts : le cuir chevelu, recopié 2,5 mm plus haut. Ligne des cheveux plus basse derrière que devant.
headv = {v for v, d in vw.items() if max(d.items(), key=lambda x: x[1])[0] in ('head', 'neck03', 'neck02')}
def hairy(v):
    if v not in headv:
        return False
    x, y, z = X[v], Y[v], Z[v]
    thr = (lo + 0.62) + ((6.85 - (lo + 0.62)) * (1 - ss(-0.35, 0.75, z)))
    if abs(x) > 0.66 and y < lo + 0.15 and -0.45 < z < 0.55:  # oreilles et devant des oreilles
        return False
    return y > thr
hair_faces = [(vi, ti, 'hair') for vi, ti, g in body if all(hairy(v) for v in vi)]
eye_faces = [(vi, ti, g) for vi, ti, g in faces if g in ('helper-l-eye', 'helper-r-eye')]
dominant = {}
for v, d in vw.items():
    dominant[v] = max(d.items(), key=lambda x: x[1])[0]

hipY = head['upperleg01.L'][1]
neckY = head['neck01'][1]
ankleY = head['foot.L'][1]


def along(v, a, b):
    """Position (0 → 1) du sommet le long du segment a → b."""
    ab = b - a
    return float(np.dot(V[v] - a, ab) / np.dot(ab, ab))


def cls(v):
    c = base_cls(v)
    b = dominant.get(v, 'root')
    y, x = V[v][1], V[v][0]
    side = '.L' if x > 0 else '.R'
    if c == 'jersey':
        # fermeture éclair devant, bas du maillot, bords de manches : finitions
        if abs(x) < 0.007 and V[v][2] > head['spine03'][2] and y > hipY + 0.11:
            return 'zip'
        if y < hipY + 0.14:
            return 'trim'
        if b.startswith(('upperarm', 'shoulder01', 'clavicle')) and along(v, head['upperarm01' + side], head['lowerarm01' + side]) > 0.43:
            return 'trim'
    if c == 'shorts' and b.startswith('upperleg') and along(v, head['upperleg01' + side], head['lowerleg01' + side]) > 0.7:
        return 'trim'
    return c


def base_cls(v):
    b = dominant.get(v, 'root')
    y = V[v][1]
    side = '.L' if V[v][0] > 0 else '.R'
    if b.startswith(('foot', 'toe')) or y < ankleY + 0.1:
        return 'sock'
    if b.startswith(('upperarm', 'shoulder01', 'clavicle')):
        t = along(v, head['upperarm01' + side], head['lowerarm01' + side])
        return 'jersey' if t < 0.5 else 'skin'
    if b.startswith('spine') or (b.startswith(('neck01', 'neck02')) and y < neckY + 0.025):
        return 'jersey' if y > hipY + 0.11 else 'shorts'
    if b.startswith(('pelvis', 'root')):
        return 'jersey' if y > hipY + 0.11 else 'shorts'
    if b.startswith('upperleg'):
        t = along(v, head['upperleg01' + side], head['lowerleg01' + side])
        return 'shorts' if t < 0.78 else 'skin'
    return 'skin'


MATS = ['skin', 'jersey', 'shorts', 'sock', 'trim', 'zip', 'hair', 'eye']
prims = {m: [] for m in MATS}
CLOTH = ['skin', 'jersey', 'shorts', 'sock', 'trim', 'zip']
for vi, ti, _ in body:
    c = [cls(v) for v in vi]
    m = max(CLOTH, key=lambda k: (c.count(k), k in ('zip', 'trim'), k == 'jersey'))
    prims[m].append((vi, ti))
prims['hair'] = [(vi, ti) for vi, ti, _ in hair_faces]
prims['eye'] = [(vi, ti) for vi, ti, _ in eye_faces]

# sommets uniques (sommet, uv) ; normales lissées sur le sommet d'origine (pas de couture visible)
N = np.zeros_like(V)
for vi, ti, _ in body:
    p = V[vi]
    n = np.cross(p[1] - p[0], p[2] - p[0]) + (np.cross(p[2] - p[0], p[3] - p[0]) if len(vi) == 4 else 0)
    for v in vi:
        N[v] += n
N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12

# Col net : les faces autour du cou sont découpées le long d'une ligne lisse (plus basse devant), au lieu de
# suivre les arêtes du maillage (bord en dents de scie). Liseré sombre de 1,2 cm sous la ligne.
neck_c = head['neck01']
COLLAR_UP, COLLAR_DROP, COLLAR_BAND = 0.014, 0.016, 0.012


def collar_f(p):
    zn = np.clip((p[2] - neck_c[2]) / 0.06, -1, 1)
    return p[1] - (neckY + COLLAR_UP - COLLAR_DROP * zn)


def in_collar(vi):
    return all(abs(V[v][0] - neck_c[0]) < 0.11 and abs(V[v][1] - neckY) < 0.07 and dominant.get(v, '').startswith(('neck', 'spine', 'clavicle', 'head')) for v in vi)


V = list(V); N = list(N); COL = list(COL); UVl = list(UV)
edge_cache = {}


def cut(a, b, ta, tb, f, fid, level):
    k = (fid, min(a, b), max(a, b), min(ta, tb), max(ta, tb), level)
    if k not in edge_cache:
        fa, fb = f(V[a]) - level, f(V[b]) - level
        t = fa / (fa - fb)
        nv = len(V)
        V.append(V[a] + (V[b] - V[a]) * t)
        n = N[a] + (N[b] - N[a]) * t
        N.append(n / np.linalg.norm(n))
        COL.append(COL[a] + (COL[b] - COL[a]) * t)
        w = defaultdict(float)
        for bn, x in vw[a].items():
            w[bn] += x * (1 - t)
        for bn, x in vw[b].items():
            w[bn] += x * t
        vw[nv] = w
        nt = len(UVl)
        UVl.append(UVl[ta] + (UVl[tb] - UVl[ta]) * t)
        edge_cache[k] = (nv, nt)
    return edge_cache[k]


def clip(poly, f, fid, level, keep_below):
    """Sutherland-Hodgman sur une liste de (sommet, uv) : garde la partie sous (ou sur) le niveau du champ f."""
    if not poly:
        return None
    out = []
    for i in range(len(poly)):
        (a, ta), (b, tb) = poly[i], poly[(i + 1) % len(poly)]
        ia = (f(V[a]) < level) == keep_below
        ib = (f(V[b]) < level) == keep_below
        if ia:
            out.append((a, ta))
        if ia != ib:
            out.append(cut(a, b, ta, tb, f, fid, level))
    return out if len(out) >= 3 else None


def split(region, f, fid, lo, hi, mats):
    """Faces de la zone découpées en trois le long de deux lignes lisses (f = lo, f = hi) : mats[0] sous lo,
    mats[1] (liseré) entre les deux, mats[2] au-dessus."""
    extra = defaultdict(list)
    for m in CLOTH:
        rest = []
        for vi, ti in prims[m]:
            if not region(vi):
                rest.append((vi, ti)); continue
            poly = list(zip(vi, ti))
            low = clip(poly, f, fid, lo, True)
            top = clip(poly, f, fid, lo, False)
            pieces = (low, clip(top, f, fid, hi, True), clip(top, f, fid, hi, False))
            for piece, mat in zip(pieces, mats):
                if piece:
                    extra[mat].append(([v for v, _ in piece], [t for _, t in piece]))
        prims[m] = rest
    for mat, lst in extra.items():
        prims[mat] += lst


split(in_collar, collar_f, 'col', -COLLAR_BAND, 0, ('jersey', 'trim', 'skin'))

# Bas du cuissard net, de la même façon : ligne lisse autour de la cuisse (à 70 % de la hanche au genou),
# bande élastique sombre jusqu'à 78 %, puis la peau.
for sd in ('.L', '.R'):
    h0, h1 = head['upperleg01' + sd], head['lowerleg01' + sd]
    ab = h1 - h0

    def leg_f(p, h0=h0, ab=ab):
        return float(np.dot(p - h0, ab) / np.dot(ab, ab))

    def in_leg(vi, sd=sd, leg_f=leg_f):
        return all(dominant.get(v, '').startswith(('upperleg', 'lowerleg')) and dominant.get(v, '').endswith(sd)
                   and 0.5 < leg_f(V[v]) < 0.95 for v in vi)

    split(in_leg, leg_f, 'leg' + sd, 0.7, 0.78, ('shorts', 'trim', 'skin'))

V = np.array(V); N = np.array(N); COL = np.array(COL); UV = np.array(UVl)

# Yeux : sphères MakeHuman ; UV projetées de face (+z) pour l'iris dessiné par l'app
eye_c = {}
for g in ('helper-l-eye', 'helper-r-eye'):
    vs = sorted({v for vi, _, gg in eye_faces if gg == g for v in vi})
    c = V[vs].mean(axis=0)
    r = np.linalg.norm(V[vs] - c, axis=1).max()
    for v in vs:
        eye_c[v] = (c, r)

key = {}
pos, nrm, uv, jnt, wgt, col = [], [], [], [], [], []
indices = {m: [] for m in MATS}
for m in MATS:
    for vi, ti in prims[m]:
        ids = []
        for v, t in zip(vi, ti):
            k = (m if m in ('hair', 'eye') else '', v, t)
            if k not in key:
                key[k] = len(pos)
                if m == 'eye':
                    c, r = eye_c[v]
                    n = (V[v] - c) / np.linalg.norm(V[v] - c)
                    pos.append(V[v]); nrm.append(n); uv.append([0.5 + n[0] * 0.5, 0.5 - n[1] * 0.5])
                else:
                    pos.append(V[v] + (N[v] * 0.0025 if m == 'hair' else 0)); nrm.append(N[v]); uv.append([UV[t][0], 1 - UV[t][1]])
                col.append(COL[v] if m == 'skin' else [1, 1, 1])
                top = sorted(vw[v].items(), key=lambda x: -x[1])[:4] or [('root', 1.0)]
                if m == 'eye':
                    top = [('head', 1.0)]
                s = sum(w for _, w in top)
                j = [index[b] for b, _ in top] + [0] * (4 - len(top))
                w = [w / s for _, w in top] + [0.0] * (4 - len(top))
                jnt.append(j); wgt.append(w)
            ids.append(key[k])
        if m == 'eye':  # MakeHuman : sphères tournées vers l'intérieur ? on garde l'ordre, double face dans l'app
            pass
        for j in range(1, len(ids) - 1):
            indices[m] += [ids[0], ids[j], ids[j + 1]]

pos = np.array(pos, np.float32); nrm = np.array(nrm, np.float32); uv = np.array(uv, np.float32); col = np.array(col, np.float32)
jnt = np.array(jnt, np.uint8 if len(order) < 256 else np.uint16); wgt = np.array(wgt, np.float32)

# ---------------------------------------------------------------- 4. GLB
blob = bytearray()
views, accessors = [], []


def add(arr, target=None, comp=None, typ=None, minmax=False):
    while len(blob) % 4:
        blob.append(0)
    off = len(blob)
    blob.extend(arr.tobytes())
    views.append({'buffer': 0, 'byteOffset': off, 'byteLength': arr.nbytes, **({'target': target} if target else {})})
    acc = {'bufferView': len(views) - 1, 'componentType': comp, 'count': int(arr.shape[0]), 'type': typ}
    if minmax:
        acc['min'] = arr.min(axis=0).tolist(); acc['max'] = arr.max(axis=0).tolist()
    accessors.append(acc)
    return len(accessors) - 1


A_POS = add(pos, 34962, 5126, 'VEC3', True)
A_NRM = add(nrm, 34962, 5126, 'VEC3')
A_UV = add(uv, 34962, 5126, 'VEC2')
A_J = add(jnt, 34962, 5121 if jnt.dtype == np.uint8 else 5123, 'VEC4')
A_W = add(wgt, 34962, 5126, 'VEC4')
A_C = add(col, 34962, 5126, 'VEC3')
primitives, materials = [], []
for m in MATS:
    if not indices[m]:
        continue
    ia = add(np.array(indices[m], np.uint32), 34963, 5125, 'SCALAR')
    materials.append({'name': m, 'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, 1], 'metallicFactor': 0, 'roughnessFactor': 0.6}})
    primitives.append({'attributes': {'POSITION': A_POS, 'NORMAL': A_NRM, 'TEXCOORD_0': A_UV, 'JOINTS_0': A_J, 'WEIGHTS_0': A_W, **({'COLOR_0': A_C} if m == 'skin' else {})},
                       'indices': ia, 'material': len(materials) - 1})

ibm = []
for b in order:
    h = head[b]
    ibm.append(np.array([[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [-h[0], -h[1], -h[2], 1]], np.float32).reshape(-1))
A_IBM = add(np.array(ibm, np.float32), None, 5126, 'MAT4')

nodes = [{'name': 'cyclist', 'mesh': 0, 'skin': 0}]
for b in order:
    p = parent[b] and kept(parent[b])
    t = head[b] - (head[p] if p else 0)
    nodes.append({'name': b, 'translation': [float(x) for x in t]})
for b in order:
    kids = [1 + index[c] for c in order if parent[c] and kept(parent[c]) == b]
    if kids:
        nodes[1 + index[b]]['children'] = kids
roots = [1 + index[b] for b in order if not (parent[b] and kept(parent[b]))]
# Bout de chaque os (pour viser) : rangé dans extras
extras = {b: [float(x) for x in tail[b]] for b in order}
gltf = {
    'asset': {'version': '2.0', 'generator': 'BikeCake build_rider.py (MakeHuman CC0)'},
    'scene': 0, 'scenes': [{'nodes': [0] + roots}], 'nodes': nodes,
    'meshes': [{'name': 'cyclist', 'primitives': primitives}], 'materials': materials,
    'skins': [{'joints': [1 + index[b] for b in order], 'inverseBindMatrices': A_IBM, 'skeleton': roots[0]}],
    'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}],
    'extras': {'tails': extras, 'license': 'CC0 (MakeHuman)'},
}
js = json.dumps(gltf, separators=(',', ':')).encode()
js += b' ' * ((4 - len(js) % 4) % 4)
while len(blob) % 4:
    blob.append(0)
glb = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(blob), 0x004E4942) + bytes(blob)
OUT.write_bytes(glb)
h = pos[:, 1].max() - pos[:, 1].min()
print(f'{OUT}: {len(glb)/1e6:.2f} Mo, {len(pos)} sommets, {sum(len(i) for i in indices.values())//3} triangles, '
      f'{len(order)} os, taille {h:.2f} m, ' + ', '.join(f'{m} {len(indices[m])//3}' for m in MATS))
