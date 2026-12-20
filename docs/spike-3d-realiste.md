# Spike : une 3D plus réaliste, gratuite

**Question** : peut-on rendre le monde de BikeCake plus beau, plus « vrai », sans rien payer
(ni licence, ni service), et sans casser l'iPhone / l'iPad dans Bluefy ?

**Réponse courte** : oui, en restant sur three.js (déjà là, licence MIT) et en ajoutant, par étapes,
un vrai ciel et des ombres, des matériaux texturés, de la végétation instanciée et, pour les routes GPX,
le **vrai relief** tiré de données d'altitude libres. Pas besoin de changer de moteur.
Chaque étape vit derrière le réglage « Qualité 3D » : la qualité légère reste ce qu'elle est aujourd'hui.

---

## Où on en est

- three.js r187 (WebGL2), chargé à la demande ; ~135 Ko gzip pour la scène.
- Monde low-poly couleur unie : relief procédural le long du tracé, brouillard, une lumière d'ambiance
  (hémisphère) et une directionnelle, arche, arbres et cyclistes en primitives.
- Deux niveaux de qualité (légère / élevée). Fluide sur iPhone 12+ et iPad récents.

## Les options, toutes gratuites

| Option | Licence | Poids ajouté | Gain visuel | Coût iPhone |
|---|---|---|---|---|
| **Ciel physique** (`three/examples/jsm/objects/Sky`) + soleil + brouillard teinté | MIT | ~3 Ko | fort (lumière d'heure dorée, horizon) | quasi nul |
| **Tone mapping** AgX/ACES + couleurs sRGB correctes | MIT (intégré) | 0 | moyen (couleurs moins « plastique ») | nul |
| **Ombres** : une directionnelle qui suit le cycliste, carte 1024–2048, zone courte | MIT (intégré) | 0 | fort (le cycliste « touche » la route) | moyen → qualité élevée seulement |
| **Matériaux PBR texturés** (asphalte, herbe, terre) d'**ambientCG** ou **Poly Haven** | **CC0** | 0,3–1 Mo en KTX2 | fort de près | faible si textures 512–1k compressées KTX2 |
| **Environnement HDRI** (Poly Haven) pour les reflets | CC0 | 0,5–1,5 Mo (1k) | moyen (vélos, carrosseries) | faible |
| **Végétation et décor glTF low-poly** (Quaternius, Kenney) en `InstancedMesh` | **CC0** | 0,2–1 Mo | fort (forêts, villages) | faible : 1 appel de dessin par espèce |
| **Post-traitement** (`postprocessing` de pmndrs : SMAA, bloom léger, vignette) | zlib | ~40 Ko | moyen | moyen à élevé → ordinateur / iPad Pro seulement |
| **Vrai relief** des routes GPX : tuiles d'altitude **Terrarium** (Mapzen, hébergées sur AWS Open Data) | données libres, attribution | 50–150 Ko par tuile 256² | très fort pour une route réelle | faible (une grille ~128² le long du tracé) |
| **Imagerie satellite** au sol | presque toujours payante ou restrictive (Google, Mapbox, Esri) | — | — | **écarté** (pas gratuit sans conditions) |
| **Changer de moteur** : Babylon.js (Apache-2.0), PlayCanvas (MIT) | libres | 400–900 Ko | comparable à three.js bien réglé | **pas utile** : on réécrirait tout pour le même résultat |
| Godot / Unity en export web | MIT / payant au-delà d'un seuil | 10–40 Mo | élevé | **écarté** : lourd, démarrage lent, mauvais dans Bluefy |

Vérifié pendant le spike : une tuile Terrarium (z12) se télécharge depuis `s3.amazonaws.com/elevation-tiles-prod`
et se décode en altitudes plausibles (`altitude = R·256 + G + B/256 − 32768`, au mètre près). Le Worker peut
les relayer et les mettre en cache s'il faut éviter les appels directs.

## Où on en est après l'étape 1 (livrée)

Qualité « belle » : ciel physique, tons filmiques, ombres qui suivent le cycliste, asphalte avec marquages,
bas-côtés en gravier, herbe texturée, roche sur les pentes raides, sapins en étages, feuillus, buissons.
Cycliste et vélo de route détaillés (roues à jantes hautes et rayons, pédalier, cintre, casque, lunettes),
pédalage par cinématique inverse, roue libre quand la puissance tombe, balancement selon l'effort.
Six vues de caméra (bouton 🎥, touche V). Textures générées en code : rien à télécharger.
Mesuré en vitrine (4 cyclistes, poursuite) : ~310 appels de dessin, ~360 k triangles en « belle » ;
~155 appels, ~44 k triangles en « légère » (inchangée visuellement, sauf le nouveau cycliste).
Fluidité : résolution dynamique (sous 28 i/s, la 3D dessine moins de pixels, jusqu'à 60 %), puis repli
automatique en qualité légère comme avant. Construction du monde 4 × plus rapide (recherche du point de
route le plus proche réécrite) : ~0,9 s au lieu de ~3,9 s en rendu logiciel.

## Étape 2 (livrée) : qualité « Photo »

Au-dessus de « Belle », choisie par « Automatique » sur ordinateur (tablette et téléphone : Belle) ;
repli vers Belle après 8 s sous 24 i/s.
- **Textures photo CC0** (Poly Haven) : herbe, asphalte (lignes peintes par l'app), gravier, avec relief
  (normal map) et rugosité/occlusion. Herbe : couleur prise d'une vue aérienne (70 m), grain de l'herbe photo,
  pour qu'aucune répétition ne se voie, de près comme d'en haut.
- **Vrais arbres** : modèles 3D CC0 (des millions de polygones) rendus une fois en images (imposteurs),
  plantés par milliers ; cartes tournées vers la caméra, et vers le soleil pour l'ombre.
- **Lumière du ciel** (éclairage par l'image, calculé depuis le ciel : aucun HDRI à télécharger).
- Poids : ~1,6 Mo en tout, téléchargé seulement en Photo, puis gardé hors ligne.
- Mesuré (vitrine, 4 cyclistes) : ~310 appels, ~145 k triangles (moins qu'en Belle) ; coût surtout par pixel.

Pas encore : post-traitement (occlusion ambiante, profondeur de champ), coûteux sur iPhone ; cycliste
plus réaliste (vêtements texturés) ; relief réel des routes GPX.

## Étape 3 (livrée) : cycliste et vélo réalistes (qualité Photo)

- **Vrai corps humain** : MakeHuman (CC0), homme de 25 ans musclé et sec, 1,8 m, 26 k triangles, 76 os.
  Construit une fois par `tools/makehuman/build_rider.py` (formes, squelette simplifié, tenue peinte sur le corps).
- **Posé à chaque image** par cinématique inverse sur ses vrais os : bassin sur la selle, dos penché,
  tête relevée, pieds sur les pédales (genoux vers l'avant), mains sur les cocottes, doigts serrés.
  Casque, lunettes, chaussures attachés aux os. Couleur du maillot propre à chaque cycliste.
- **Vélo détaillé** : peinture vernie, cintre route cintré avec leviers, double plateau, cassette 11 pignons,
  dérailleurs, chaîne, freins à disque, bidon. Vue « De côté » passée côté transmission.
- Coût mesuré (vitrine, 4 cyclistes) : ~290 appels, ~405 k triangles. Peau : couleur unie (sans texture photo,
  le dépôt des peaux MakeHuman n'existe plus) ; visage en partie caché par le casque et les lunettes.

## Étape 4 (livrée) : tenue et post-traitement (qualité Photo)

- **Tenue** : maille du maillot en relief et léger velouté, cuissard en lycra brillant, chaussettes tricotées,
  grain de peau (cartes de relief générées en code) ; fermeture éclair, bas du maillot, bords de manches et
  bas du cuissard d'une autre couleur.
- **Post-traitement** : occlusion ambiante (ombres de contact) calculée depuis la profondeur du rendu
  principal (les arbres-imposteurs restent justes), puis étalonnage photo (vignette douce, contraste) après la
  sortie. Anticrénelage multi-échantillons conservé.
- **Fluidité** : sous 28 i/s, l'occlusion est coupée d'abord, puis la résolution baisse ; à la plus petite
  résolution, plus de post-traitement du tout ; enfin, repli vers Belle comme avant.

## Étape 5 (livrée) : vrai relief des routes GPX

- L'import GPX garde l'origine géographique du tracé. À l'affichage, l'app télécharge les tuiles Terrarium
  (AWS Open Data ; SRTM, GMTED, ETOPO1, USGS NED…) de la zone de la route + 1,8 km, au zoom le plus fin qui tient
  en 16 tuiles (~19 m par pixel au mieux), et bâtit le terrain dessus. Neige au-dessus de 2 300 m.
- Les altitudes GPS de la route et celles des tuiles ne coïncident jamais : l'écart est mesuré tous les 50 m le
  long de la route ; le terrain s'y raccorde près d'elle (talus de 12 m, raccord sur 40 m), avec l'écart médian au
  loin. La pente ressentie reste celle du GPX (règle : la 3D = le trainer).
- Tuiles gardées dans un cache à part (hors ligne, et d'une version de l'app à l'autre). Hors ligne la première
  fois, ou zone mal couverte : relief inventé, sans erreur. Toutes qualités (Légère comprise).

## Recommandation, par étapes

1. **Lumière** (½ journée) : ciel physique, soleil bas, tone mapping AgX, brouillard de la couleur du ciel.
   Ombre du cycliste et des arbres proches en qualité élevée. Le plus gros gain pour le moins d'effort.
2. **Matières** (1 jour) : 3 textures CC0 d'ambientCG (asphalte, herbe, gravier) en 1k, converties en
   KTX2 (outil `toktx`, gratuit), répétées le long de la route ; normal map seulement en qualité élevée.
3. **Décor** (1–2 jours) : 4–6 modèles CC0 de Quaternius (arbres, buissons, rochers, maisons) en glTF,
   posés en `InstancedMesh` (milliers d'objets, quelques appels de dessin). Le style reste gourmand,
   coloré, à nous : on choisit des modèles stylisés, pas photo-réalistes.
4. **Vrai relief GPX** (2 jours) : à l'import d'une route GPX, télécharger les tuiles le long du tracé,
   bâtir une bande de terrain de ±400 m, aplanir sous la route. Les pentes envoyées au trainer restent
   celles du GPX (règle actuelle : la 3D = le trainer).
5. **Post-traitement** (optionnel) : SMAA + léger bloom sur ordinateur seulement, détecté automatiquement.

Garde-fous :
- Tout derrière « Qualité 3D » ; la qualité légère ne change pas. Un niveau « Ultra » possible pour ordinateur.
- Budget iPhone : 60 i/s visés, 30 acceptables ; mesurer `renderer.info` (appels de dessin < 150, triangles < 300 k).
- Fichiers lourds (textures, modèles) dans `public/` avec cache du service worker, chargés après la scène de base :
  la route apparaît d'abord, le décor arrive ensuite.
- Attribution affichée dans Réglages → À propos (Poly Haven / ambientCG / Quaternius / Kenney ne l'exigent pas,
  mais c'est poli ; Mapzen/AWS Terrain Tiles demande de citer les sources des données).

## Pas retenu

- Imagerie satellite et Google Photorealistic 3D Tiles : payants ou conditions incompatibles.
- Rendu « photo » complet (Unreal Pixel Streaming, etc.) : serveurs GPU payants.
- Changer de moteur : aucun gain qui justifie de réécrire la scène.
