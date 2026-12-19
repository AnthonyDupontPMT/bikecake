# BikeCake

App de vélo d'intérieur dans le navigateur, avec son propre monde et son propre style.
**Phase 1 : le lien avec le home trainer** (Van Rysel D100, protocole FTMS, par Web Bluetooth).

## Ce que fait la phase 1

- Connexion au home trainer en **FTMS** : puissance, cadence, vitesse, distance en direct.
- Contrôle du trainer : **ERG** (watts cibles), **pente** simulée (−10 % à +20 %), **résistance**, mode **libre**.
- Ceinture **cardio** Bluetooth (profil Heart Rate standard).
- **Reconnexion automatique** si le Bluetooth décroche en pleine sortie, avec réapplication de la consigne.
- Repli en **lecture seule** (Cycling Power) si un trainer n'expose pas FTMS.
- **Mode démo** sans matériel, et panneau **Diagnostic** (capacités FTMS, firmware, paquets bruts, accusés de commande) avec « Copier le rapport ».
- Écran maintenu allumé pendant la sortie (Wake Lock, si le navigateur le permet).
- **Vitesses virtuelles** (24, neutre = 12) en Libre et en Pente : chaque vitesse ajoute 1 point de pente
  ressentie. Boutons − / + à l'écran, ou touches `+` / `-` (aussi `=`, `PageUp`/`PageDown`, `←`/`→`).
  Le **Zwift Click** passe par l'app **BikeControl** en mode « clavier Bluetooth » : y associer
  le bouton + à la touche `+` et le bouton − à la touche `-`.
- Clavier : `↑`/`↓` ajustent la consigne (`Maj` = grand pas), `1`–`4` changent de mode.

## Phase 2 : sorties, parcours et Strava

- **Vitesse virtuelle** calculée à partir de la puissance (poids, pente, roulement, air, inertie),
  comme sur la route. Le poids se règle dans « Sortie » (+ 9 kg de vélo).
- **Mode Parcours** : la Boucle du Fraisier (10 km, +87 m par tour). La pente du profil est envoyée
  au trainer (arrondie à 0,5 %), et les vitesses virtuelles s'y ajoutent.
- **Enregistrement** : Démarrer / Pause / Reprendre / Terminer. Un point par seconde. Sauvegarde
  toutes les 10 s : après un rechargement ou un plantage, la sortie peut être reprise.
- **Fichier FIT** (activité « vélo virtuel ») : encodeur maison, vérifié par le SDK officiel de Garmin
  dans les tests. Bouton « Fichier FIT » : partage (iPad) ou téléchargement.
- **Strava** : connexion OAuth et envoi direct, via le Worker (`worker/index.ts`), qui garde le secret.
- **Historique** des 30 dernières sorties, dans le navigateur.

### Activer Strava (une fois)

1. Sur https://www.strava.com/settings/api, créer une application. « Authorization Callback Domain » :
   le domaine de l'app (ex. `bikecake.<compte>.workers.dev`, sans `https://`).
2. Dans Cloudflare : Workers → bikecake → Settings → Variables and Secrets → ajouter deux **secrets** :
   `STRAVA_CLIENT_ID` (le « Client ID » Strava) et `STRAVA_CLIENT_SECRET` (le « Client Secret »).
3. Recharger l'app : « Connecter Strava » apparaît dans « Mes sorties ».

Rien de secret n'est dans le dépôt. Tant que Strava n'est pas activé, « Fichier FIT » puis
strava.com → Téléverser fait la même chose à la main. Une nouvelle application Strava est d'abord
limitée à son propriétaire, ce qui suffit pour soi.

## Le côté jeu

Même en développement, BikeCake se joue :

- **Quêtes d'atelier** : chaque étape du test du trainer rapporte de l'XP (Premier contact, Premiers tours,
  Ça grimpe, Métronome, Phénix, Mécano…). Le panneau « Atelier » sert donc aussi de liste de contrôle.
- **Niveaux pâtissiers** : Pâte crue → Génoise → Biscuit roulé → Fraisier → Forêt-noire → Pièce montée.
- **Parts de gâteau** : 1 part = 350 kJ produits (≈ 350 kcal brûlées). Rouler rapporte aussi 1 XP par 10 kJ.
- Seul un **vrai trainer** fait progresser : le mode démo ne débloque que « Répétition générale ».
- La progression est gardée dans le navigateur (localStorage).

## Lancer

```bash
npm install
npm run dev        # http://localhost:5173 (Chrome ou Edge sur l'ordinateur)
npm test           # tests unitaires + faux D100 en mémoire
npm run e2e        # (avec npm run dev lancé) navigateur + faux D100, dont un faux Bluefy
npm run dev:worker # Worker local (Strava, salles en ligne) ; npm run dev le relaie sur /api
npm run e2e:online # (avec dev et dev:worker:test lancés) en ligne et courses à plusieurs
npm run build      # version statique dans dist/
```

### Sur l'iPad (Bluefy)

Bluefy diffère de Chrome. L'app en tient compte, et `e2e/bluefy-quirks.cjs` reproduit ces différences :
identifiants Bluetooth en forme longue uniquement (sinon la recherche est refusée avec un simple « 2 »),
pas de filtre par nom (sinon la liste reste vide), pas de `writeValueWithResponse` sur les anciennes
versions, une seule opération Bluetooth à la fois, erreurs parfois vides. Ouvrir l'adresse dans Bluefy
lui-même : une icône d'écran d'accueil lance Safari, qui n'a pas le Bluetooth.

Safari et Chrome sur iPad n'ont pas Web Bluetooth : il faut l'app **Bluefy** (App Store).
Web Bluetooth exige aussi HTTPS. Deux options :

1. **Réseau local** : `npm run dev:lan`, puis ouvrir dans Bluefy l'adresse `https://<ip-de-l-ordi>:5173`
   affichée. Le certificat est auto-signé : il faut l'accepter (si Bluefy refuse, passer à l'option 2).
2. **En ligne** : `npm run build` puis déployer `dist/` sur Cloudflare Pages (gratuit), qui donne une vraie URL HTTPS.

### Déploiement automatique (Cloudflare)

Le dépôt GitHub est relié à un Worker Cloudflare : chaque push sur `main` redéploie l'app.
Dans Cloudflare (Workers → bikecake → Settings → Build) : commande de build `npm run build`,
commande de déploiement `npx wrangler deploy`. La config est dans `wrangler.jsonc` (sert `dist/`).
Aucun secret n'est stocké dans le dépôt.

## Premier test avec le D100 (à faire en premier)

1. Trainer branché, roue/vélo en place, pédaler quelques tours pour le réveiller.
2. Fermer Zwift / l'app Decathlon : un trainer n'accepte souvent **qu'une seule** connexion Bluetooth.
3. « Rechercher le trainer ». S'il n'apparaît pas, essayer « Tous les appareils » et noter son nom.
4. Vérifier dans **Diagnostic** : profil FTMS, ERG oui/non, pente oui/non, plage ERG.
5. Pédaler : les chiffres bougent ? Onglet **Pente**, monter à +5 % : ça doit durcir. Onglet **ERG** à 150 W puis 250 W.
6. En cas de souci, « Copier le rapport » et le coller dans la conversation avec Claude.

Chaque étape réussie coche une quête dans le panneau « Atelier ».

## Structure

```
src/ble/        Bluetooth : décodage FTMS, commandes, trainer, cardio, démo, physique
src/world/      Monde 3D : tracé, relief, scène three.js
src/workout/    Entraînements : modèle, lecteur, import .zwo, test FTP
src/ride/       Sortie : vitesses, parcours, GPX, segments, enregistreur, FIT, Strava (côté app)
src/hooks/      useSensors (appareils), useRide (moteur de ride + enregistrement)
worker/         Worker Cloudflare : sert l'app, relaie Strava (secret côté serveur), salles en ligne
src/online/     Client en ligne (WebSocket) et aspiration
src/race/       Courses : cyclistes virtuels, classement, catégories
src/components/ Interface (tuiles, graphique, consigne, diagnostic)
src/test/       Faux trainer FTMS pour les tests
e2e/            Test navigateur avec un faux D100 (Playwright)
```

## Phase 3 : entraînements structurés

- **Bibliothèque** BikeCake : Génoise (endurance), Mille-feuille (5 × 5 min au seuil), Éclairs (30/30 VO2max),
  Pain perdu (récupération) et **La pesée** (test FTP en rampe : +20 W par minute, FTP = 75 % de la meilleure minute).
- **Lecteur ERG** : la séance pilote le trainer (cible arrondie à 5 W), profil coloré par zones avec progression,
  bloc en cours et suivant, intensité ±5 %, pause, « Passer le bloc ». Les blocs « roue libre » rendent la main
  aux vitesses virtuelles. Si le trainer décroche, la séance attend.
- **Import `.zwo`** (Warmup, Cooldown, Ramp, SteadyState, IntervalsT, FreeRide, MaxEffort) et **éditeur simple**
  (blocs, rampes, intervalles, roue libre).
- Chaque séance démarre l'enregistrement et devient une sortie à son nom, prête pour Strava.
- FTP réglable dans la carte « Entraînements » (les séances sont en % de FTP).

## Phase 4 : monde 3D v1

- En mode **Parcours**, la Boucle du Fraisier en **3D** (three.js, chargé à la demande) : relief pastel,
  route à bords crème, sapins et arbres-meringues, ciel en dégradé, arche de départ, et un **fraisier géant**
  au sommet. Tout est généré par le code, sans modèle externe.
- Le **cycliste** pédale au rythme de la cadence (ou de la vitesse si le trainer ne donne pas la cadence),
  suivi par une **caméra de poursuite**.
- **Tableau de bord** par-dessus la 3D : puissance (et cible de séance), vitesse, pente, distance, FC, vitesse
  virtuelle. Bouton **Immersion** : la 3D en plein écran, avec de gros boutons − / + pour les vitesses.
- La route suit exactement le profil du parcours : la pente vue en 3D est celle envoyée au trainer
  (vérifié par les tests). Le rendu s'arrête quand la vue n'est pas à l'écran (batterie).

## Phase 5 : routes

- **Trois routes d'origine** : Boucle du Fraisier (10 km), Montée du Macaron (8 km, col de 3,5 km à 5–6 %),
  Le Plat Praliné (15 km de faux plats). Carte « Parcours » : mini-plan, profil, dénivelé, segments, records.
- **Import GPX** d'une vraie route (Strava, Komoot, RideWithGPS…) : vraie distance, altitude lissée (le bruit
  GPS n'invente pas de dénivelé), pentes plafonnées à ±20 %, tracé réel en 3D, boucle ou aller simple
  (une arche à l'arrivée ; on repart du départ une fois au bout).
- **Segments chronométrés** : chaque route a le sien, et la plus grosse montée d'un GPX en devient un.
  Chrono en direct dans le tableau de bord 3D, temps au dixième, **records personnels** gardés.
- Quêtes : Record maison, Terroir.

## Phase 6 : en ligne

- **Sans compte ni mot de passe** : un nom et une couleur de maillot, gardés dans le navigateur
  (un identifiant aléatoire par appareil). Suffisant entre amis ; rien de personnel n'est envoyé.
- **Route ouverte** : tous ceux qui roulent en ligne sur la même route d'origine se voient.
- **Sortie de groupe** : un code de 5 caractères et un lien d'invitation `?groupe=CODE` ; le groupe roule
  sur la route de celui qui l'a créé (un autre parcours est refusé avec un message clair).
- Les autres apparaissent **en 3D** (maillot à leur couleur, nom au-dessus) et dans la liste, avec l'écart.
- **Aspiration** : dans la roue d'un autre (1 à 12 m derrière), jusqu'à −30 % de résistance de l'air ;
  indiqué dans le tableau de bord. Quêtes : Peloton, Dans la roue.
- **Serveur** : un Durable Object Cloudflare (« salle ») par route ouverte ou par groupe, WebSockets en
  mode hibernation ; inclus dans l'offre gratuite de Workers. 50 cyclistes au plus par salle, messages
  vérifiés et bornés, positions 2 fois par seconde. Les routes GPX restent sur l'appareil (pas en ligne).
- Limite assumée (voir le plan) : chaque appareil calcule sa propre vitesse ; parfait entre amis, pas
  pour des courses ouvertes au public.

## Phase 7 : courses

- **Contre les pâtissiers** (seul) : 7 cyclistes virtuels autour du niveau choisi (« à ma mesure » d'après
  FTP et poids, ou catégorie A–D), 1 à 5 tours. Ils ont chacun leur puissance, leur poids, leur style
  (grimpeur ou rouleur), profitent de l'aspiration et relancent pour garder la roue.
- **Course de groupe** : dans une sortie de groupe, « Lancer » (départ dans 30 s à 5 min) ; tout le groupe
  s'aligne automatiquement (« Je ne cours pas » pour se retirer). Départ synchronisé sur l'horloge du serveur.
- **Course programmée** : sur chaque route ouverte, toutes les 30 min (h:00 et h:30), environ 20 km.
- **Sas de départ** (on reste sur la ligne pendant le compte à rebours), **classement en direct** avec écarts
  en secondes, position dans le tableau de bord 3D, **arrivée** sur la ligne (arche).
- **Résultats** : temps, écarts, W moyens, W/kg et **catégorie** (A Pièce montée ≥ 4 W/kg, B Fraisier ≥ 3,2,
  C Mille-feuille ≥ 2,5, D Génoise) ; gardés dans « Mes courses ». En ligne, le serveur classe les arrivées
  (Durable Object) et refuse les temps impossibles (plus de 90 km/h de moyenne).
- La course est enregistrée comme une sortie, prête pour Strava. Quêtes : Dossard, Sur le plateau, Cerise
  sur le gâteau.

## Suite (phase 8)

Finitions : réglages, accueil des nouveaux, installation comme une app (PWA), performance sur appareils
modestes, reprise après plantage en pleine sortie.
