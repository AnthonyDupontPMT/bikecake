# BikeCake

**Pédale, gagne ta part.** Une app de vélo d'intérieur dans le navigateur : ton home trainer en Bluetooth,
des parcours en 3D, des séances structurées, des courses contre des cyclistes virtuels ou entre amis,
l'envoi vers Strava. Sans installation, sans compte. Son propre monde, pâtissier et low-poly.

---

## 1. Pour rouler

### Ce qu'il faut
- Un **home trainer connecté** (protocole FTMS : Van Rysel D100/D500 et la plupart des trainers récents).
  Un trainer qui ne donne que la puissance (Cycling Power) marche en lecture seule.
- Un navigateur avec **Web Bluetooth** :
  - **iPad / iPhone** : l'app gratuite **Bluefy** (Safari et Chrome sur iOS n'ont pas le Bluetooth) ;
  - **ordinateur ou Android** : **Chrome** ou **Edge**.
- Une ceinture cardio Bluetooth (facultatif), un Zwift Click (facultatif, voir plus bas).

### Premier lancement
Ouvre l'adresse de BikeCake. Un accueil en 4 étapes règle tout : nom, poids, FTP (ou « je ne la connais
pas »), connexion du trainer (ou mode démo pour essayer sans matériel).

**Si le trainer n'apparaît pas** : pédale quelques tours pour le réveiller, ferme Zwift ou l'app du
fabricant (un trainer n'accepte souvent qu'une seule connexion), puis « Tous les appareils ».
Panneau **Diagnostic** → « Copier le rapport » donne tout ce qu'il faut pour comprendre un souci.

### Ce qu'on peut faire
Thème clair, structure de jeu. Le menu fixe (à gauche sur iPad en paysage et ordinateur, en onglets en haut sinon) a
trois entrées : **Accueil**, **Garage**, **Profil** ; pendant une sortie, **En selle** y ramène. On ne roule qu'en
lançant une sortie depuis l'accueil : **Solo**, **Monde libre** (tout le monde sur la route choisie) ou **Salon
privé** (un code à partager) → **Balade**, **Entraînement** ou **Course** (les mêmes choix partout) → **« D'où
pars-tu ? »** (la route) → la séance ou la course → **écran de chargement du monde** (route, 3D, trainer, en ligne),
qui part tout seul quand tout est prêt. **Pendant la sortie, la route prend tout l'écran**, comme dans un jeu : puissance,
vitesse, pente, distance et temps en haut ; profil de la route en bas à gauche ; les cyclistes autour de toi
(écarts en secondes) ; la séance en cours (cible, temps du bloc, bloc suivant) ; vitesses − / + en bas à droite.
Le bouton **☰ Menu** (ou Échap) ouvre le reste : sortie, consigne, séance, course, salon, équipement, réglages,
retour à l'accueil (la sortie continue) et Terminer. Un salon roule sur la route de celui qui l'a créé : en le rejoignant, on la
prend. Terminer ou abandonner demande confirmation ; en course, des annonces préviennent avant l'arrivée (dernier
tour, dernier km, 500 m, 200 m). La fin d'une sortie s'ouvre sur un **écran de récompense** : bilan, XP gagnée,
niveau, parts de gâteau, quêtes et records de la sortie. Le **Garage** personnalise ton vélo (modèle route, aéro,
gravel ou rétro ; roues classiques, profilées ou lenticulaire ; couleur du cadre) et ton cycliste (nom, maillot,
casque route ou aéro, lunettes, cuissard, chaussettes, teint) avec un aperçu 3D. Sur grand écran, le panneau
**Équipement** (trainer, cardio, Click) reste fixe à droite ; ailleurs, la pastille du trainer en haut l'ouvre.

| Où | Quoi |
|---|---|
| **Consigne** | Libre, ERG (watts), Pente, Résistance, ou **Parcours**. Vitesses virtuelles − / + (24, neutre = 12). |
| **Mondes** | **Le Vallon** (prés, bosquets : Boucle des Collines, Le Grand Plat), **Port-Lumière** (une ville au bord de l'eau : immeubles, trottoirs, lampadaires, arbres d'alignement, port et bateaux : Les Quais, Grandes Avenues), **Côte Sauvage** (mer, plages, falaises, palmiers, phare, voiliers : La Corniche, Route des Plages), **Hauts-Sommets** (vallée, forêts de sapins, rochers, chalets, sommets enneigés : Col du Belvédère, Route du Glacier). |
| **Parcours** | Huit routes d'origine, groupées par monde dans « D'où pars-tu ? », ou **ta route en GPX**, avec son **vrai relief** alentour (montagnes, vallées). Le relief des routes BikeCake est accentué à l'affichage (×2,2 ; ×1,5 en montagne) pour que les côtes se voient ; la pente ressentie reste exacte. Des **arches virtuelles**, visibles par toi seul, marquent le prochain bloc d'une séance, chaque km et l'arrivée d'une course, le début et la fin d'un segment. La 3D suit la pente, le trainer aussi. Segments chronométrés et records. Bouton **Plein écran** : tout l’écran du navigateur. |
| **Sortie** | Une balade enregistre dès le départ ; pause, terminer (avec confirmation). Écran de fin, bilan, fichier **FIT**, envoi à **Strava**. |
| **Entraînements** | Génoise, Mille-feuille, Éclairs, Pain perdu, **La pesée** (test FTP), import **.zwo**, éditeur. |
| **Courses** | Contre **les pâtissiers** (cyclistes virtuels), course de **groupe**, course **programmée** toutes les 30 min. Catégories A–D par W/kg. |
| **En ligne** | **Monde libre** (route ouverte à tous) ou **salon privé** (code + lien, départ ensemble) ; balade, séance ou course ; les autres apparaissent en 3D ; **aspiration** dans les roues. |
| **Atelier** | Quêtes, XP, niveaux pâtissiers, parts de gâteau (1 part = 350 kJ). |
| **Réglages** | Profil, qualité 3D (**photo**, par défaut sur tous les appareils, qui descend d’un cran si la 3D rame : textures photographiées, vrais arbres, cycliste humain réaliste sur un vélo détaillé, lumière du ciel ; belle : ciel réaliste, ombres, cycliste détaillé ; légère pour les appareils modestes), **sauvegarde / restauration** de toutes les données, aide. |

**Clavier** : `+` / `-` vitesses, `↑` / `↓` consigne (`Maj` = grand pas), `1`–`5` mode, `V` vue suivante.
**Vues** : bouton 🎥 sur la 3D (aussi en immersion) : poursuite, de côté, de face, première personne, vue du ciel,
ou Cinéma (enchaîne les plans tout seul, comme dans la vitrine). La dernière vue choisie est retenue.
**Zwift Click** : panneau Équipement (pastille du trainer en haut, ou écran Rouler), carte « Zwift Click » → « Connecter le Click » (Click v1 et v2, en direct, sans autre app). Ses boutons
changent les vitesses ; en ERG, Pente ou Résistance, ils montent ou baissent la consigne. Un Click v2 doit parfois
d'abord être « déverrouillé » une fois dans l'app Zwift, sinon il n'apparaît pas.

### Montrer BikeCake (mode vitrine)
Sans trainer : adresse de l'app suivie de **`?vitrine`**, ou accueil → « Voir la démo », ou Moi → « Mode vitrine ».
La 3D en plein écran, un cycliste de démo au pied de la montée avec trois pâtissiers, et les points forts qui
défilent (toucher pour mettre en pause). « Essayer pour de vrai » ramène à la connexion du trainer.

### Installer comme une app
Menu du navigateur → « Installer BikeCake » (Chrome/Edge) ou « Sur l'écran d'accueil ». L'app s'ouvre ensuite
même sans réseau. **Sur iPad, reste dans Bluefy** : une icône d'écran d'accueil s'ouvre dans Safari, sans Bluetooth.

### Tes données
Tout reste **dans ton navigateur** (sorties, séances, routes, records, progression). Réglages → « Télécharger
une sauvegarde » pour les garder ou les retrouver sur un autre appareil. En ligne, seuls ton nom, ta couleur et
ta position sur le parcours sont partagés, le temps de la sortie.
Pour le vrai relief d'une route GPX, l'app télécharge les tuiles d'altitude publiques de la zone (AWS Terrain
Tiles, données libres) : la zone est donc connue de ce service ; le tracé lui-même n'est envoyé nulle part.
Les routes importées avant cette version gardent un relief inventé : les réimporter pour avoir le vrai.

**Accueil et compte** : au premier lancement, un écran **Bienvenue** propose « Me connecter », « Créer mon compte »,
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

## 2. Pour héberger sa propre copie

BikeCake tourne entièrement sur un **Worker Cloudflare** (offre gratuite) : l'app, le relais Strava et les
salles en ligne (Durable Objects). Aucun autre service.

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

Rien de secret n'est dans le dépôt.

Crédits : textures et arbres de la qualité Photo sous licence CC0, de Poly Haven ; cycliste construit à partir de
MakeHuman (CC0). Détail dans `src/world/photo/CREDITS.md`.

---

## 3. Pour développer

```bash
npm install
npm run dev              # app : http://localhost:5173 (outils de test en mode dev)
npm run dev:worker       # Worker local (Strava, salles en ligne) ; npm run dev le relaie sur /api
npm test                 # tests unitaires (Vitest)
npm run e2e              # navigateur + faux trainer (dont un faux Bluefy) — avec npm run dev lancé
npm run dev:worker:test  # Worker local pour les tests en ligne (contrôle « temps impossible » assoupli)
npm run e2e:online       # en ligne, courses à plusieurs, chargement du module 3D, comptes — avec dev et dev:worker:test lancés (npm run build avant)
npm run build            # version publiée dans dist/
```
Le test des finitions (`npm run e2e:prod`) vérifie aussi l'installation et l'ouverture hors ligne sur la version
de production : `npm run build && npx vite preview --port 4173`.

### Structure
```
src/ble/        Bluetooth : FTMS, cardio, faux trainer de démo, physique
src/ride/       Sortie : vitesses virtuelles, parcours, GPX, segments, enregistreur, FIT, Strava
src/workout/    Entraînements : modèle, lecteur, import .zwo, test FTP
src/world/      Monde 3D : tracé, relief, scène three.js (chargée à la demande)
src/online/     Client en ligne (WebSocket) et aspiration
src/race/       Courses : cyclistes virtuels, classement, catégories
src/game/       Quêtes, XP, niveaux
src/hooks/      Logique React (capteurs, sortie, séance, routes, en ligne, course)
src/components/ Interface
worker/         Worker Cloudflare : sert l'app, relaie Strava (secret côté serveur), salles en ligne
e2e/            Tests navigateur (Playwright) avec faux trainer, faux Bluefy, faux Strava, faux Click
docs/           Études (ex. spike-3d-realiste.md : une 3D plus réaliste, gratuite)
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

### Limites connues
- Chaque appareil calcule sa propre vitesse : parfait entre amis, pas pour des courses publiques.
- Les routes GPX restent sur l'appareil (pas en ligne).
- Profil sans compte : changer de navigateur, c'est repartir de zéro, sauf avec une sauvegarde.
