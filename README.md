# BikeCake

**Pédale, gagne ta part.** Une app de vélo d'intérieur qui tourne dans le navigateur : ton home trainer en
Bluetooth, des parcours en 3D, des séances structurées, des courses contre des cyclistes virtuels ou entre amis,
l'envoi vers Strava. Rien à installer, gratuite, sans publicité. Elle a son propre monde, pâtissier et coloré.

> **In English.** BikeCake is a free, browser-based indoor cycling game. Connect a smart trainer over Web
> Bluetooth (FTMS), ride original 3D worlds or your own GPX routes, follow structured workouts, race virtual
> riders or friends online, and upload to Strava. It runs entirely on a free Cloudflare Worker. No trainer?
> A phone on your thigh measures your cadence. The UI is in French; contributions are welcome (see below).

- **Essayer** : ouvre l'app et choisis « Voir la démo » (ou ajoute `?vitrine` à l'adresse) : la 3D tourne sans trainer.
- **Rouler** : un home trainer connecté (FTMS), ou simplement un téléphone dans la poche (voir plus bas).

---

## Sommaire

1. [Ce que c'est](#1-ce-que-cest)
2. [Gratuit, et comment c'est possible](#2-gratuit-et-comment-cest-possible)
3. [Pour rouler](#3-pour-rouler)
4. [Comment c'est fait](#4-comment-cest-fait)
5. [Héberger sa propre copie](#5-héberger-sa-propre-copie)
6. [Développer](#6-développer)
7. [Contribuer](#7-contribuer)
8. [Crédits et logiciels libres utilisés](#8-crédits-et-logiciels-libres-utilisés)
9. [Licence](#9-licence)

---

## 1. Ce que c'est

Un jeu de vélo d'intérieur, à la manière des grandes applis du genre, mais **original** : son propre nom, ses
mondes, ses personnages (les « pâtissiers »), son style. Tout se passe dans une page web :

- **Mondes 3D** : Le Vallon, Port-Lumière (ville au bord de l'eau), Côte Sauvage, Hauts-Sommets, et **tes routes
  GPX** avec leur vrai relief. La pente de la route est envoyée au trainer : on sent les côtes.
- **Entraînements** de 20 min à près d'une heure, test FTP, import de fichiers `.zwo`, éditeur de séances.
- **Courses** contre des cyclistes virtuels, entre amis (salon privé avec un code) ou dans le monde libre,
  avec aspiration dans les roues.
- **Progression** : XP, niveaux, quêtes, parts de gâteau, garage pour habiller son cycliste et son vélo.
- **Comptes sans mot de passe** (clés d'accès : Face ID, Touch ID, Windows Hello), ou jeu en invité.
- **Sans trainer** : un téléphone glissé dans une poche ajustée sur la cuisse mesure la cadence ; un autre écran
  (iPad, ordi, télé) affiche la sortie. La puissance est alors **estimée**.
- **Manettes** : Zwift Click (v1 et v2) pour les vitesses, et pour **naviguer dans toute l'app** avec ses flèches
  et boutons (v2), comme au clavier.

## 2. Gratuit, et comment c'est possible

- **Pour toi** : pas d'abonnement, pas de publicité, pas de pisteur. Tes sorties restent **dans ton navigateur** ;
  le compte (facultatif) ne garde que ta progression, pour la retrouver sur un autre appareil.
- **Pour l'hébergeur** : tout tient sur l'**offre gratuite de Cloudflare Workers** : l'app (fichiers statiques), le
  relais Strava, les salles en ligne, les comptes et le lien du téléphone capteur (Durable Objects). Pas de base
  de données à payer, pas de serveur à entretenir. Les WebSockets « hibernent » : une salle vide ne coûte rien.
- **Les ressources 3D** (textures, arbres, corps du cycliste) sont dans le **domaine public (CC0)** ; le relief
  des routes GPX vient de données d'altitude **libres** (AWS Open Data). Voir les [crédits](#8-crédits-et-logiciels-libres-utilisés).
- **Le code** s'appuie uniquement sur des bibliothèques libres (React, three.js, Vite…). Aucun code n'est repris de
  projets sous licence incompatible : les protocoles (Zwift Click, FTMS) sont réécrits à partir de leur description.

## 3. Pour rouler

### Ce qu'il faut
- Un **home trainer connecté** (protocole FTMS : Van Rysel D100/D500 et la plupart des trainers récents).
  Un trainer qui ne donne que la puissance (Cycling Power) marche en lecture seule.
  **Pas de trainer ?** Un téléphone suffit pour la cadence (voir [Téléphone capteur](#téléphone-capteur-sans-trainer)).
- Un navigateur avec **Web Bluetooth** (pour le trainer) :
  - **iPad / iPhone** : l'app gratuite **Bluefy** (Safari et Chrome sur iOS n'ont pas le Bluetooth) ;
  - **ordinateur ou Android** : **Chrome** ou **Edge**.
- Facultatif : une ceinture cardio Bluetooth, un Zwift Click.

### Premier lancement
Un écran **Bienvenue** propose de se connecter, de créer un compte (avec un nom de cycliste unique), d'entrer un
code de liaison ou de **continuer en invité**. Puis : poids et FTP (expliqués, et l'étape peut être passée),
connexion du trainer (ou mode démo).

**Si le trainer n'apparaît pas** : pédale quelques tours pour le réveiller, ferme Zwift ou l'app du fabricant
(un trainer n'accepte souvent qu'une connexion), puis « Tous les appareils ». Profil → **Diagnostic** →
« Copier le rapport » donne tout ce qu'il faut pour comprendre un souci.

### Ce qu'on peut faire
Le menu (à gauche sur grand écran, en bas ou en haut sinon) a trois entrées : **Accueil**, **Garage**, **Profil** ;
pendant une sortie, **En selle** y ramène. On lance une sortie depuis l'accueil : **Solo**, **Monde libre** ou
**Salon privé** → **Balade**, **Entraînement** ou **Course** → la route → l'écran de chargement du monde. Pendant
la sortie, la route prend tout l'écran ; **☰ Menu** (ou Échap) ouvre le reste. La fin d'une sortie s'ouvre sur un
écran de récompense (bilan, XP, quêtes, records).

| Où | Quoi |
|---|---|
| **Consigne** | Libre, ERG (watts), Pente, Résistance, ou **Parcours**. Vitesses virtuelles − / + (24, neutre = 12). |
| **Mondes** | **Le Vallon** (prés, bosquets : Boucle des Collines, Le Grand Plat), **Port-Lumière** (une ville au bord de l'eau : immeubles, trottoirs, lampadaires, arbres d'alignement, port et bateaux : Les Quais, Grandes Avenues), **Côte Sauvage** (mer, plages, falaises, palmiers, phare, voiliers : La Corniche, Route des Plages), **Hauts-Sommets** (vallée, forêts de sapins, rochers, chalets, sommets enneigés : Col du Belvédère, Route du Glacier). |
| **Parcours** | Huit routes d'origine, groupées par monde dans « D'où pars-tu ? », ou **ta route en GPX**, avec son **vrai relief** alentour (montagnes, vallées). Le relief des routes BikeCake est accentué à l'affichage (×2,2 ; ×1,5 en montagne) pour que les côtes se voient ; la pente ressentie reste exacte. Des **arches virtuelles**, visibles par toi seul, marquent le prochain bloc d'une séance, chaque km et l'arrivée d'une course, le début et la fin d'un segment. La 3D suit la pente, le trainer aussi. Segments chronométrés et records. Bouton **Plein écran** : tout l’écran du navigateur. |
| **Sortie** | Une balade enregistre dès le départ ; pause, terminer (avec confirmation). Écran de fin, bilan, fichier **FIT**, envoi à **Strava**. |
| **Entraînements** | Endurance (45 min), **Endurance 20 min**, **Express 20 min**, **Tempo 30 min**, **Pyramide 30 min**, Seuil 5 × 5, Intervalles 30/30, Récupération active, **Test FTP** ; import **.zwo**, éditeur. |
| **Courses** | Contre **les pâtissiers** (cyclistes virtuels), course de **groupe**, course **programmée** toutes les 30 min. Catégories A–D par W/kg. |
| **En ligne** | **Monde libre** (route ouverte à tous) ou **salon privé** (code + lien, départ ensemble) ; balade, séance ou course ; les autres apparaissent en 3D ; **aspiration** dans les roues. |
| **Atelier** | Quêtes, XP, niveaux pâtissiers, parts de gâteau (1 part = 350 kJ). |
| **Réglages** | Profil, qualité 3D (**photo**, par défaut sur tous les appareils, qui descend d’un cran si la 3D rame : textures photographiées, vrais arbres, cycliste humain réaliste sur un vélo détaillé, lumière du ciel ; belle : ciel réaliste, ombres, cycliste détaillé ; légère pour les appareils modestes), **sauvegarde / restauration** de toutes les données, aide. |

### Commandes
- **Clavier** : `+` / `-` vitesses, `↑` / `↓` consigne (`Maj` = grand pas), `1`–`5` mode, `V` vue suivante,
  **flèches** pour passer d'un bouton à l'autre hors sortie (et dans le menu de la sortie), Entrée pour valider, Échap.
- **Vues** : bouton 🎥 sur la 3D : poursuite, de côté, de face, première personne, vue du ciel, Cinéma.
- **Zwift Click** : Équipement → « Connecter le Click » (v1 et v2, en direct, sans autre app). **+ / −** passent
  les vitesses (en ERG, Pente ou Résistance, ils règlent la consigne). Sur un **Click v2** : les **flèches**
  naviguent dans l'app (un anneau rose montre l'élément choisi), **A** valide, **B** revient ou ferme, **Y** ouvre le
  menu (en sortie : le menu de la sortie), **Z** change de vue. Un Click v2 doit parfois d'abord être
  « déverrouillé » une fois dans l'app Zwift. Avec **BikeControl** en mode clavier, ses boutons donnent les mêmes
  touches.

### Téléphone capteur (sans trainer)
1. Sur l'écran qui affiche la sortie (iPad, ordi, télé) : **Équipement → « Téléphone comme capteur »**.
2. Sur le téléphone : connecté au **même compte**, Profil → « Ce téléphone sert de capteur » ; sans compte, ouvre
   l'adresse affichée (`…/?capteur=CODE`) ou tape le **code à 6 caractères**.
3. « Démarrer le capteur », puis glisse le téléphone dans une poche **ajustée** sur la cuisse (cuissard, legging)
   ou attache-le avec une bande élastique. Laisse l'écran du téléphone allumé.

À chaque tour de pédale, la cuisse monte et descend : l'accéléromètre le voit, l'app en tire la **cadence**. La
**puissance est estimée** (≈ 2 W/kg à 90 tr/min sur le plat, plus en montée et dans les grands braquets) et
s'affiche « ≈ … W estimée » : c'est pour le jeu, pas une mesure. Le serveur ne fait que relayer la cadence, il ne
garde rien.

### Montrer BikeCake (mode vitrine)
Sans trainer : adresse de l'app suivie de **`?vitrine`**, ou accueil → « Voir la démo ». La 3D en plein écran, un
cycliste de démo et les points forts qui défilent.

### Installer comme une app
Menu du navigateur → « Installer BikeCake » (Chrome/Edge) ou « Sur l'écran d'accueil ». L'app s'ouvre ensuite
même sans réseau. **Sur iPad, reste dans Bluefy** pour le Bluetooth.

### Tes données
Tout reste **dans ton navigateur** (sorties, séances, routes, records, progression). Réglages → « Télécharger
une sauvegarde » pour les garder ou les retrouver sur un autre appareil. En ligne, seuls ton nom, ta couleur et
ta position sur le parcours sont partagés, le temps de la sortie.
Pour le vrai relief d'une route GPX, l'app télécharge les tuiles d'altitude publiques de la zone (AWS Terrain
Tiles, données libres) : la zone est donc connue de ce service ; le tracé lui-même n'est envoyé nulle part.
Les routes importées avant cette version gardent un relief inventé : les réimporter pour avoir le vrai.

### Compte (facultatif)
Au premier lancement, un écran **Bienvenue** propose « Me connecter », « Créer mon compte »,
« J'ai un code de liaison » ou « Continuer en invité » (l'invité joue comme avant, sans compte, et peut créer un compte
plus tard dans Profil → « Compte »). « Créer mon compte » demande un **nom de cycliste** (2 à 20 caractères), vérifié
en direct : deux comptes ne peuvent pas avoir le même nom (majuscules et accents ignorés). Ce nom est ensuite utilisé
partout (garage, en ligne, courses) et ne se change que dans Profil → « Compte » → « Changer de nom ». Une **clé
d'accès** (Face ID, Touch ID, Windows Hello…) est créée sur l'appareil ; ni mot de passe, ni courriel. Sur un autre
appareil, « Me connecter » (la clé est synchronisée par iCloud ou Google, ou le téléphone à côté la prête). Dans
**Bluefy** (pas de clés d'accès), « Relier un autre appareil » sur un appareil connecté affiche un **code de
liaison** (8 caractères, 10 minutes, usage unique) à taper dans Bluefy. Ton niveau, tes quêtes, ton garage, ta FTP,
ton poids, tes records, tes courses et tes séances créées te suivent alors partout ; en connectant un nouvel
appareil, les progressions sont **fusionnées** (rien n'est perdu). Les sorties détaillées et les routes GPX restent
sur chaque appareil (et dans la sauvegarde) ; les jetons Strava ne passent jamais par le compte. « Supprimer mon
compte » efface tout ce que le serveur garde.

---

## 4. Comment c'est fait

```
 Navigateur (iPad, ordi, téléphone)                     Cloudflare (offre gratuite)
 ┌───────────────────────────────────────────┐          ┌──────────────────────────────────────┐
 │ React + TypeScript (Vite)                 │  HTTPS   │ Worker : sert l'app (dist/)          │
 │  ├ Bluetooth : FTMS, cardio, Zwift Click  │ ───────► │  ├ /api/strava/*  relais Strava      │
 │  ├ Sortie : vitesses, physique, FIT, GPX  │          │  ├ /api/room/*    Durable Object Room│
 │  ├ Séances, courses, quêtes               │ WebSocket│  ├ /api/auth/*    Durable Object     │
 │  ├ 3D : three.js (mondes, cycliste)       │ ◄──────► │  │                Accounts (passkeys)│
 │  └ Données : localStorage (+ sauvegarde)  │          │  └ /api/sensor    Durable Object     │
 └───────────────────────────────────────────┘          │                   SensorLink         │
                                                        └──────────────────────────────────────┘
```

- **Front** : React 18 et TypeScript, construit par Vite. Pas de framework d'état : des hooks (`src/hooks`).
- **Bluetooth** : Web Bluetooth, profil **FTMS** (contrôle ERG, pente, résistance) et Cycling Power ; écrit et
  testé contre les écarts de Bluefy (iPad). Le **Zwift Click** est décodé à partir de la description publique de
  son protocole (« RideOn », messages protobuf).
- **Physique** : la vitesse virtuelle vient de la puissance, du poids, de la pente et de l'aspiration.
- **3D** : three.js. Les mondes (relief, routes, décors) sont générés par le code ; la qualité « Photo » ajoute
  des textures et des arbres photographiés (CC0) et un **cycliste humain** construit à partir de **MakeHuman**
  (CC0) par `tools/makehuman/build_rider.py` : corps, squelette, visage peint, bords de maillot nets ; il est posé
  sur le vélo à chaque image par cinématique inverse (bassin sur la selle, pieds sur les pédales, mains sur les
  cocottes).
- **En ligne** : WebSockets vers des **Durable Objects** (une salle par route ou par salon), en hibernation.
- **Comptes** : clés d'accès (WebAuthn, `@simplewebauthn`), sessions hachées, noms uniques, codes de liaison ;
  un Durable Object SQLite.
- **Téléphone capteur** : `DeviceMotion` (accéléromètre), autocorrélation sur 6 s pour la cadence
  (`src/sensor/cadence.ts`), relais par un Durable Object `SensorLink` (aucun stockage).
- **Hors ligne** : un service worker garde l'app une fois chargée.
- **Tests** : Vitest (unitaires) et Playwright (navigateur) avec un **faux trainer**, un faux Bluefy, un faux
  Click, un faux Strava et un faux accéléromètre ; le multijoueur, les comptes et le capteur téléphone sont testés
  sur le vrai Worker en local.

## 5. Héberger sa propre copie

BikeCake tourne entièrement sur un **Worker Cloudflare** (offre gratuite) : l'app, le relais Strava, les salles
en ligne, les comptes et le lien du téléphone capteur (Durable Objects). Aucun autre service.

1. **Forker** ce dépôt sur GitHub.
2. **Cloudflare** → Workers & Pages → Créer → « Importer un dépôt » → choisir le fork. Réglages de build :
   - commande de build : `npm run build`
   - commande de déploiement : `npx wrangler deploy`
   Le nom du Worker vient de `wrangler.jsonc` (`bikecake`). Chaque push sur `main` redéploie.
3. **Strava** (facultatif) : sur https://www.strava.com/settings/api, créer une application ;
   « Authorization Callback Domain » = le domaine de l'app (ex. `bikecake.<compte>.workers.dev`).
   Puis Cloudflare → Worker → Settings → Variables and Secrets → deux **secrets** :
   `STRAVA_CLIENT_ID` et `STRAVA_CLIENT_SECRET`. Sans eux, « Fichier FIT » puis strava.com → Téléverser.
   Une nouvelle application Strava est d'abord limitée à son propriétaire.
4. **Comptes** : rien à configurer. Ils vivent dans un Durable Object (offre gratuite), créé tout seul au
   déploiement ; les clés d'accès sont liées au domaine de l'app (changer de domaine demande d'en recréer).
5. **Téléphone capteur** : rien à configurer non plus (Durable Object `SensorLink`, créé au déploiement).

Rien de secret n'est dans le dépôt. Pour tester en local sans Cloudflare : `npm run dev` et `npm run dev:worker`.

## 6. Développer

```bash
npm install
npm run dev              # app : http://localhost:5173 (outils de test en mode dev)
npm run dev:worker       # Worker local (Strava, salles, comptes, capteur) ; npm run dev le relaie sur /api
npm test                 # tests unitaires (Vitest)
npm run e2e              # navigateur + faux trainer (dont un faux Bluefy) — avec npm run dev lancé
npm run dev:worker:test  # Worker local pour les tests en ligne (contrôle « temps impossible » assoupli)
npm run e2e:online       # en ligne, courses, comptes, téléphone capteur — avec dev et dev:worker:test lancés (npm run build avant)
npm run build            # version publiée dans dist/
```
Le test des finitions (`npm run e2e:prod`) vérifie l'installation et l'ouverture hors ligne sur la version de
production : `npm run build && npx vite preview --port 4173`.

### Structure
```
src/ble/        Bluetooth : FTMS, cardio, Zwift Click, faux trainer de démo, physique
src/sensor/     Téléphone capteur : cadence par l'accéléromètre, lien, « trainer » à puissance estimée
src/ride/       Sortie : vitesses virtuelles, parcours, GPX, segments, enregistreur, FIT, Strava
src/workout/    Entraînements : modèle, bibliothèque, lecteur, import .zwo, test FTP
src/world/      Monde 3D : tracé, relief, décors, cycliste, scène three.js
src/online/     Client en ligne (WebSocket) et aspiration
src/race/       Courses : cyclistes virtuels, classement, catégories
src/game/       Quêtes, XP, niveaux
src/account/    Comptes (clés d'accès), synchronisation
src/hooks/      Logique React (capteurs, sortie, séance, routes, en ligne, course)
src/components/ Interface
src/keyNav.ts   Navigation aux flèches (clavier, Zwift Click)
worker/         Worker Cloudflare : app, Strava, salles, comptes, lien capteur
tools/makehuman Construction du cycliste 3D à partir de MakeHuman (Python, numpy)
e2e/            Tests navigateur (Playwright)
docs/           Études (ex. spike-3d-realiste.md)
```

### Ce qui est vérifié, et comment
- **Bluefy** diffère de Chrome : identifiants Bluetooth en forme longue uniquement (sinon refus avec un simple
  « 2 »), pas de filtre par nom (liste vide), pas de `writeValueWithResponse` sur les anciennes versions, une
  seule opération Bluetooth à la fois. `e2e/bluefy-quirks.cjs` reproduit ces écarts, calé sur le vrai profil
  d'un D100 (ERG 50–600 W, résistance 0–10, pas de cadence).
- Le **Zwift Click** est réécrit à partir de la description publique de son protocole (aucun code repris :
  les projets existants sont sous licence non commerciale ou sans licence). `e2e/click.cjs` simule un Click v1
  et un v2 ; il n'a pas été essayé sur un vrai Click.
- Les fichiers **FIT** sont relus par le SDK officiel de Garmin dans les tests (le SDK n'est pas livré dans l'app).
- Les pentes de la **3D** sont exactement celles envoyées au trainer.
- Le **multijoueur** est testé à deux et trois cyclistes sur le vrai Worker et ses Durable Objects, en local.
- Le **téléphone capteur** est testé avec un accéléromètre simulé (45 à 110 tr/min retrouvés à ±3) ; il n'a pas
  encore été essayé avec de vrais téléphones dans de vraies poches.

### Limites connues
- Chaque appareil calcule sa propre vitesse : parfait entre amis, pas pour des courses publiques.
- Les routes GPX restent sur l'appareil (pas en ligne).
- Profil sans compte : changer de navigateur, c'est repartir de zéro, sauf avec une sauvegarde.
- La puissance du téléphone capteur est une estimation.

## 7. Contribuer

Les contributions sont bienvenues : corrections, nouveaux mondes ou routes, séances, traductions, essais sur du
vrai matériel.

1. Ouvre une **issue** pour décrire le bogue ou l'idée (pour un bogue : appareil, navigateur, trainer, et le
   rapport de Profil → Diagnostic → « Copier le rapport »).
2. **Forke**, crée une branche, et garde la modification ciblée.
3. Avant la demande de fusion : `npm test`, `npx tsc -b`, et les tests navigateur qui touchent ton changement
   (`npm run e2e`, `npm run e2e:online`). Ajoute un test pour ce que tu corriges ou ajoutes.
4. Ouvre une **pull request** qui explique le pourquoi, avec une capture si l'interface change.

Règles du projet :
- **Original** : pas de noms, personnages, logos, musiques ni décors repris d'un jeu existant.
- **Licences** : n'ajoute que du code sous licence compatible (MIT, BSD, Apache-2.0…) et des ressources **CC0**
  (ou équivalent), crédités dans `src/world/photo/CREDITS.md`. Pas de code copié de projets non commerciaux ou sans
  licence ; un protocole se réécrit à partir de sa description.
- **Aucun secret** dans le dépôt (clés Strava, jetons) : ils vont dans les secrets du Worker.
- **Vie privée** : pas de pisteur ; les données restent sur l'appareil sauf ce que la personne choisit de partager.
- **Textes de l'interface en français** pour l'instant, au tutoiement.

Idées pour commencer : de nouvelles routes et séances, un essai sur ton trainer (et le rapport de diagnostic),
une traduction de l'interface, la cadence du téléphone sur différents téléphones et poches.

## 8. Crédits et logiciels libres utilisés

**Bibliothèques livrées dans l'app**

| Projet | Rôle | Licence |
|---|---|---|
| [React](https://github.com/facebook/react) et React DOM | Interface | MIT |
| [three.js](https://github.com/mrdoob/three.js) | 3D (WebGL) | MIT |
| [SimpleWebAuthn](https://github.com/MasterKale/SimpleWebAuthn) (`browser`, `server`) | Clés d'accès (comptes) | MIT |

**Outils de construction et de test**

| Projet | Rôle | Licence |
|---|---|---|
| [Vite](https://github.com/vitejs/vite) et `@vitejs/plugin-react`, `plugin-basic-ssl` | Construction, serveur de dev | MIT |
| [TypeScript](https://github.com/microsoft/TypeScript) | Langage | Apache-2.0 |
| [Vitest](https://github.com/vitest-dev/vitest) | Tests unitaires | MIT |
| [Playwright](https://github.com/microsoft/playwright) | Tests navigateur | Apache-2.0 |
| [Wrangler](https://github.com/cloudflare/workers-sdk) | Worker Cloudflare (dev, déploiement) | MIT ou Apache-2.0 |
| [Garmin FIT SDK](https://developer.garmin.com/fit/) (`@garmin/fitsdk`) | Relit les fichiers FIT **dans les tests** (pas livré) | Licence du FIT SDK de Garmin |
| [NumPy](https://numpy.org/) | Script de construction du cycliste | BSD-3-Clause |

**Ressources et données**

| Ressource | Usage | Licence |
|---|---|---|
| [MakeHuman](https://github.com/makehumancommunity/makehuman) : maillage, squelette, poids, cibles, yeux | Corps du cycliste « Photo » | CC0 |
| [Poly Haven](https://polyhaven.com) : herbe, asphalte, graviers, terrain ; arbres | Textures et arbres « Photo » | CC0 |
| [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (AWS Open Data, Mapzen) | Vrai relief autour des routes GPX | Données libres ; sources : SRTM, GMTED2010, ETOPO1, USGS NED et autres (voir leur page d'attribution) |

Détail des textures et des auteurs : [`src/world/photo/CREDITS.md`](src/world/photo/CREDITS.md).

**Protocoles** : FTMS et Cycling Power (spécifications Bluetooth SIG) ; Zwift Click d'après la description publique
de son protocole par des projets de rétro-ingénierie (notamment le README de
[zwiftplay](https://github.com/ajchellew/zwiftplay), et les valeurs de boutons publiées par
[BikeControl](https://github.com/OpenBikeControl/bikecontrol) et [qdomyos-zwift](https://github.com/cagnulein/qdomyos-zwift)).
Aucun code de ces projets n'est repris. Zwift, Zwift Click, Strava, Garmin, Bluefy et Van Rysel sont des marques
de leurs propriétaires ; BikeCake n'est affilié à aucun d'eux.

## 9. Licence

Le dépôt n'a pas encore de fichier de licence : le choix appartient à son auteur. En attendant, le code reste sous
ses droits, et les ressources tierces gardent leur propre licence (ci-dessus).
