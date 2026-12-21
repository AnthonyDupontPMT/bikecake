# Textures de la qualité « Photo »

Toutes sous licence **CC0** (domaine public), de [Poly Haven](https://polyhaven.com) :

| Fichier | Source | Auteur |
|---|---|---|
| grass_* | Leafy Grass (`leafy_grass`), teinte décalée vers le vert | Charlotte Baglioni |
| macro_diff | Aerial Grass Rock (`aerial_grass_rock`), teinte décalée | Rob Tuytel |
| asphalt_* | Asphalt 02 (`asphalt_02`) | Rob Tuytel |
| gravel_* | Gravel (`gravel`) | Dimitrios Savva |

Réduites (1024 / 512 px) et converties en WebP. `*_arm` : occlusion (R), rugosité (V), métal (B).
Les lignes de la route sont peintes par l'app par-dessus l'asphalte.

## Arbres (imposteurs)

`trees_atlas.webp` : images rendues par nous à partir de modèles 3D **CC0** de Poly Haven
(« Tree Small 02 » de Rico Cilliers, trois angles ; « Searsia Lucida » de James Ray Cock et
Jenelle van Heerden), puis réduites.

## Cycliste

`../rider/cyclist.glb` : corps, squelette et poids de **MakeHuman** (CC0, github.com/makehumancommunity/makehuman),
mis en forme (homme de 25 ans, musclé, sec) et habillé (maillot, cuissard, chaussettes peints sur le corps)
par `tools/makehuman/build_rider.py`. Le visage (sourcils, lèvres, joues, barbe de trois jours) est peint dans les
couleurs de sommet à partir des zones des cibles MakeHuman (CC0) ; les cheveux courts reprennent le cuir chevelu ;
les yeux sont les sphères d'aide MakeHuman, avec un iris dessiné par l'app. Casque (aérations, mousse, sangles),
lunettes enveloppantes et chaussures sont dessinés par l'app.
