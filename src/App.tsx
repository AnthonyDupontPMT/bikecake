import { useCallback, useEffect, useRef, useState } from 'react';
import { ControlPanel, type Mode } from './components/ControlPanel';
import { RidePanel } from './components/RidePanel';
import { RidesCard } from './components/RidesCard';
import { RoutePlot } from './components/RoutePlot';
import { World3D } from './components/World3D';
import { Vitrine } from './components/Vitrine';
import { useRide } from './hooks/useRide';
import { useRoutes } from './hooks/useRoutes';
import { useOnline } from './hooks/useOnline';
import { useRace } from './hooks/useRace';
import { RaceCard } from './components/RaceCard';
import { nextScheduledStart } from './race/race';
import { newAlertState, raceAlert } from './race/alerts';
import type { OnlineRace } from './online/client';
import { OnlineCard } from './components/OnlineCard';
import { draftFactor } from './online/draft';
import { extrapolate } from './online/client';
import { RoutePicker } from './components/RoutePicker';
import { SegmentTracker, type SegmentResult } from './ride/segments';
import type { Route } from './ride/route';
import { useWorkout } from './hooks/useWorkout';
import { targetWatts, totalDuration } from './workout/model';
import { WorkoutCard } from './components/WorkoutCard';
import { routeLength } from './ride/route';
import { summarize } from './ride/recorder';
import { DeviceCard } from './components/DeviceCard';
import { GamePanel, Toast } from './components/GamePanel';
import { NavBar, type Screen } from './components/NavBar';
import { ACTIVITY_TITLE, ENTRY_TITLE, Home, ModeTiles, activities, type Activity, type Entry } from './components/Home';
import { Confirm } from './components/Confirm';
import { Stepper } from './components/Stepper';
import { WORLDS, worldOf } from './ride/route';
import { RideOverlay, type NearRider, type OverlayWorkout } from './components/RideOverlay';
import { gapAhead } from './online/draft';
import { WorldLoading, type LaunchInfo } from './components/WorldLoading';
import { FinishScreen, type FinishInfo } from './components/FinishScreen';
import { ACHIEVEMENTS } from './game/achievements';
import { routeRoom, type OnlineSession } from './hooks/useOnline';
import { Garage } from './components/Garage';
import { loadLook, saveLook, type Look } from './look';
import { Settings } from './components/Settings';
import { Onboarding } from './components/Onboarding';
import { PhoneLink } from './components/PhoneLink';
import { PhoneSensor } from './components/PhoneSensor';
import { ErrorBoundary } from './components/ErrorBoundary';
import { isOnboarded, loadQuality, saveQuality, setOnboarded, type Quality } from './settings';
import { isIOS } from './ble/platform';
import { Diagnostics } from './components/Diagnostics';
import { LiveChart } from './components/LiveChart';
import { Logo } from './components/Logo';
import { MetricTile } from './components/MetricTile';
import { SupportBanner } from './components/SupportBanner';
import { useSensors } from './hooks/useSensors';
import { useGame } from './game/useGame';
import { levelFor } from './game/achievements';
import type { Workout } from './workout/model';
import type { Target } from './ble/types';
import { rememberScreen, resumeScreen, setReloadBlocker } from './lazyModule';
import { useAccount } from './account/useAccount';
import { AccountCard } from './components/AccountCard';
import { Welcome } from './components/Welcome';

const STALE_MS = 3000;
const RIDE_GUARD = 'bikecake.rideGuard';

export default function App() {
  const s = useSensors();
  const now = useNow(500);
  const [target, setTarget] = useState<Target>({ kind: 'free' });
  const [gear, setGear] = useState<number | undefined>(undefined);
  const [quality, setQualityState] = useState<Quality>(loadQuality);
  // Garde-fou mémoire : si la page a redémarré juste en entrant dans la vue 3D (iOS ferme l'onglet quand la carte
  // graphique manque de mémoire), on baisse la qualité d'un cran et on le dit.
  const [crashNotice, setCrashNotice] = useState<string | null>(null);
  useEffect(() => {
    try {
      const g = Number(sessionStorage.getItem(RIDE_GUARD)) || 0;
      sessionStorage.removeItem(RIDE_GUARD);
      if (!g || Date.now() - g > 120_000) return;
      const q = loadQuality();
      const lower: Quality | null = q === 'photo' || q === 'auto' ? 'high' : q === 'high' ? 'low' : null;
      if (!lower) return;
      setQualityState(lower);
      saveQuality(lower);
      setCrashNotice(`La page a redémarré en ouvrant la 3D : cet appareil manquait de mémoire. Qualité ${lower === 'low' ? '« Légère »' : '« Belle »'} activée (Réglages pour changer).`);
    } catch {
      /* sessionStorage indisponible */
    }
  }, []);
  // On arrive sur l'accueil ; un lien d'invitation (?groupe=CODE) ouvre directement le salon privé.
  const invited = typeof location !== 'undefined' && new URLSearchParams(location.search).has('groupe');
  const [screen, setScreen] = useState<Screen>(() => (invited ? 'details' : ((resumeScreen() as Screen | null) ?? 'home')));
  // Ce qu'on prépare : seul ou en ligne, et pour quoi faire
  const [entry, setEntry] = useState<Entry>(invited ? 'private' : 'solo');
  const [activity, setActivity] = useState<Activity>('ride');
  // Gardé pour le rechargement automatique (module 3D) : on revient sur l'écran où l'on était.
  useEffect(() => rememberScreen(screen), [screen]);
  // La page ne défile pas pendant la vue de jeu, et défile de nouveau partout ailleurs
  useEffect(() => {
    document.documentElement.classList.toggle('in-ride', screen === 'ride');
    return () => document.documentElement.classList.remove('in-ride');
  }, [screen]);
  const [look, setLookState] = useState<Look>(loadLook);
  const setLook = (l: Look) => { setLookState(l); saveLook(l); };
  const go = useCallback((sc: Screen) => {
    setScreen(sc);
    window.scrollTo({ top: 0 });
  }, []);
  const [modeRequest, setModeRequest] = useState<{ mode: Mode; n: number } | undefined>(undefined);
  const [showSettings, setShowSettings] = useState(false);
  const [showEquip, setShowEquip] = useState(false);
  const vitrineInUrl = typeof location !== 'undefined' && new URLSearchParams(location.search).has('vitrine');
  // Téléphone capteur (?capteur ou ?capteur=CODE) : ce téléphone mesure la cadence pour un autre écran
  const [sensorMode, setSensorMode] = useState(() => typeof location !== 'undefined' && new URLSearchParams(location.search).has('capteur'));
  const [phoneLink, setPhoneLink] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(() => !isOnboarded() && !vitrineInUrl);
  const [vitrine, setVitrine] = useState(false);
  const [road, setRoad] = useState<{ grade: number; mode: Mode }>({ grade: 0, mode: 'free' });
  const hasBt = 'bluetooth' in navigator && window.isSecureContext;
  const m = s.metrics;
  const trainerStale = !m.trainerAt || now - m.trainerAt > STALE_MS;
  const hrStale = m.hrAt ? now - m.hrAt > STALE_MS : trainerStale;
  const avg3 = average(s.history.current.filter((x) => now - x.t <= 3000).map((x) => x.powerW));
  const caps = s.trainer?.capabilities;
  const connected = s.trainerState === 'connected';
  // Jamais de rechargement automatique (module 3D) avec un trainer branché ou une sortie en cours.
  const busyRef = useRef(false);
  useEffect(() => setReloadBlocker(() => busyRef.current), []);
  const routes = useRoutes();
  // Compte (clé d’accès ou code de liaison) : jamais de rechargement pendant une sortie
  const account = useAccount({ busy: () => busyRef.current });
  // Écran de connexion à l'ouverture (si les comptes sont ouverts sur ce serveur), ou entrée en invité (retenue)
  const [guest, setGuestState] = useState(() => { try { return localStorage.getItem('bikecake.guest.v1') === '1'; } catch { return false; } });
  const setGuest = (v: boolean) => {
    setGuestState(v);
    try { if (v) localStorage.setItem('bikecake.guest.v1', '1'); else localStorage.removeItem('bikecake.guest.v1'); } catch { /* indisponible */ }
  };
  // Se déconnecter (ou compte supprimé) ramène à l'écran de connexion
  const hadSession = useRef(!!account.session);
  useEffect(() => {
    if (hadSession.current && !account.session) setGuest(false);
    hadSession.current = !!account.session;
  }, [account.session]); // eslint-disable-line react-hooks/exhaustive-deps
  const showWelcome = account.enabled === true && !account.session && !guest && !vitrineInUrl;
  const [cdaFactor, setCdaFactor] = useState(1);
  // En ligne ou en course, on roule sur la route : la vitesse suit sa pente, quel que soit le mode du trainer.
  const onRoute = useRef(false);
  const ride = useRide({
    cdaFactor,
    route: routes.selected,
    metrics: s.metrics,
    metricsAt: s.metrics.trainerAt,
    hrAt: s.metrics.hrAt,
    roadGradePct: road.grade,
    routeActive: road.mode === 'route' || onRoute.current,
  });
  const game = useGame({
    trainerState: s.trainerState,
    source: caps?.source,
    hrState: s.hrState,
    metrics: m,
    metricsAt: m.trainerAt,
    target,
  });
  const rideControls = {
    state: ride.state,
    start: ride.start,
    pause: ride.pause,
    resume: ride.resume,
    stop: () => {
      const r = ride.stop();
      if (r) game.unlock('first-ride');
      return r;
    },
  };
  const wo = useWorkout({
    powerW: m.powerW,
    fresh: connected && !trainerStale,
    ride: rideControls,
    onComplete: (r) => {
      if (r.workout.ftpTest && r.ftpEstimate !== undefined) game.unlock('weigh-in');
      else if (r.completed) game.unlock('recipe');
    },
  });
  // Un salon roule sur la route de celui qui l'a créé : on la prend et on le rejoint.
  const [pendingJoin, setPendingJoin] = useState<{ session: OnlineSession; routeId: string } | null>(null);
  const online = useOnline({ routeId: routes.selected.id, distanceM: ride.live.distanceM, speedMs: ride.live.speedMs, powerW: trainerStale ? 0 : m.powerW,
    onWrongRoute: (routeId, sess) => {
      if (!routes.all.some((r) => r.id === routeId)) return;
      routes.select(routeId);
      setPendingJoin({ session: sess, routeId });
    } });
  useEffect(() => {
    if (pendingJoin && routes.selected.id === pendingJoin.routeId) {
      online.join(pendingJoin.session);
      setPendingJoin(null);
    }
  }, [pendingJoin, routes.selected.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Connecté : le nom du profil est celui du compte, partout (garage, en ligne, accueil…)
  const accountName = account.session?.name;
  useEffect(() => {
    if (accountName && accountName !== online.profile.name) online.setProfile({ name: accountName });
  }, [accountName, online.profile.name]); // eslint-disable-line react-hooks/exhaustive-deps
  const setProfile: typeof online.setProfile = (p) => online.setProfile(accountName ? { ...p, name: accountName } : p);
  // Course programmée des routes ouvertes (toutes les 30 min) : proposée la dernière minute avant le départ.
  let scheduled: OnlineRace | null = null;
  if (online.session?.kind === 'route' && online.status.status === 'online' && routes.selected.source !== 'gpx') {
    const off = online.clockOffset();
    const serverStart = nextScheduledStart(Date.now() + off);
    const local = serverStart - off;
    if (local - Date.now() <= 60_000) {
      scheduled = { id: `sched-${serverStart}`, name: `Course de la demi-heure · ${routes.selected.name}`, routeId: routes.selected.id,
        laps: Math.max(1, Math.round(20_000 / routeLength(routes.selected))), startAt: local, by: 'BikeCake' };
    }
  }
  // Annonce à 0 tour = départ groupé d'une sortie (salon) ; sinon, une course
  const onlineRace = online.race && online.race.laps > 0 ? online.race : null;
  const groupStart = online.race && online.race.laps === 0 ? online.race : null;
  const race = useRace({
    route: routes.selected,
    distanceM: ride.live.distanceM,
    speedMs: ride.live.speedMs,
    powerW: trainerStale ? undefined : m.powerW,
    fresh: connected && !trainerStale,
    weightKg: ride.weightKg,
    myId: online.profile.id,
    myName: online.profile.name,
    myColor: online.profile.color,
    rideState: ride.state,
    rideStart: (name) => ride.start(name),
    rideStop: rideControls.stop,
    resetDistance: ride.resetDistance,
    onlineRiders: online.riders,
    onlineRace: onlineRace ?? scheduled,
    onlineResults: online.results,
    sendFinish: online.sendFinish,
    onFinished: () => undefined,
  });
  useEffect(() => {
    const last = race.last;
    if (!last) return;
    game.unlock('race');
    const me = last.results.find((r) => r.isMe);
    if (me && last.results.length >= 3 && me.position <= 3) game.unlock('podium');
    if (me && last.results.length >= 2 && me.position === 1) game.unlock('win');
  }, [race.last, game.unlock]);
  onRoute.current = !!online.session || !!race.session;
  const raceBots = race.session?.state === 'running' ? race.session.bots : [];
  const draft = (road.mode === 'route' || online.session) && (online.session || raceBots.length)
    ? draftFactor(ride.live.distanceM, [
        ...online.riders.map((r) => ({ id: r.id, name: r.name, d: extrapolate(r, now) })),
        ...raceBots.filter((b) => b.finishedAt === undefined).map((b) => ({ id: b.id, name: b.name, d: b.d })),
      ], routeLength(ride.route))
    : { factor: 1 };
  useEffect(() => setCdaFactor(draft.factor), [draft.factor]);
  // Salon : départ groupé annoncé → tout le monde sur Rouler, en Parcours, retenu sur la ligne ;
  // au coup de pistolet, distance à 0 et enregistrement pour tous.
  const groupDone = useRef<string | null>(null);
  const rideRef = useRef({ ride, stop: rideControls.stop, connected });
  rideRef.current = { ride, stop: rideControls.stop, connected };
  useEffect(() => {
    if (!groupStart || groupDone.current === groupStart.id || Date.now() > groupStart.startAt + 5_000) return;
    go('ride');
    setLaunch(null);
    setModeRequest((r) => ({ mode: 'route', n: (r?.n ?? 0) + 1 }));
    const id = setInterval(() => {
      const now = Date.now();
      const r = rideRef.current;
      if (now < groupStart.startAt) {
        r.ride.resetDistance();
        return;
      }
      groupDone.current = groupStart.id;
      clearInterval(id);
      if (r.ride.state !== 'idle') r.stop();
      r.ride.resetDistance();
      if (r.connected) setTimeout(() => rideRef.current.ride.start(groupStart.name), 0);
    }, 200);
    return () => clearInterval(id);
  }, [groupStart?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Annonces avant l'arrivée d'une course
  const alertSt = useRef(newAlertState());
  const [hudAlert, setHudAlert] = useState<string | null>(null);
  useEffect(() => {
    const rs = race.session;
    if (!rs || rs.state !== 'running') return;
    const a = raceAlert(alertSt.current, rs.id, rs.laps, rs.distanceM, routeLength(ride.route), ride.live.distanceM);
    if (a) setHudAlert(a);
  }, [ride.live.distanceM, race.session?.state]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!hudAlert) return;
    const t = setTimeout(() => setHudAlert(null), 4000);
    return () => clearTimeout(t);
  }, [hudAlert]);
  const groupCountdown = groupStart && groupStart.startAt > now ? Math.ceil((groupStart.startAt - now) / 1000) : null;
  useDraftQuest(draft.factor < 0.99, () => game.unlock('draft'));
  useEffect(() => {
    if (online.status.status === 'online' && online.riders.length > 0) game.unlock('peloton');
  }, [online.status.status, online.riders.length, game.unlock]);
  const seg = useSegments(routes.selected, ride.live.distanceM, ride.state === 'recording', () => game.unlock('pb'));
  busyRef.current = s.trainerState !== 'disconnected' || ride.state !== 'idle';
  // Arches virtuelles (visibles par soi seul) : repères de la séance, de la course et des segments
  const markers = (() => {
    const out: { id: string; d: number; label: string; color?: string }[] = [];
    const d0 = ride.live.distanceM;
    const L = routeLength(ride.route);
    const p = wo.player;
    if (p && p.state !== 'done') {
      const v = Math.max(ride.live.speedMs, 4);
      const left = p.stepRemainingS;
      const next = p.nextStep;
      const w = next ? targetWatts(p.workout, p.steps, next.startS + 0.5, p.ftp, p.intensity) : null;
      out.push({ id: 'wo-next', d: d0 + v * left, label: next ? `Dans ${Math.ceil(left)} s · ${w !== null ? `${w} W` : 'roue libre'}` : `Fin de séance dans ${Math.ceil(left)} s`, color: next ? '#f06d22' : '#16a37a' });
    }
    const rs = race.session;
    if (rs && rs.state !== 'finished') {
      const done = Math.max(0, d0);
      for (let k = Math.floor(done / 1000) + 1; k <= Math.floor(done / 1000) + 2; k++)
        if (k * 1000 < rs.distanceM) out.push({ id: `race-km-${k}`, d: k * 1000, label: `Km ${k} · reste ${((rs.distanceM - k * 1000) / 1000).toFixed(1)} km`, color: '#6a3fd6' });
      out.push({ id: 'race-finish', d: rs.distanceM, label: 'Arrivée', color: '#e0336a' });
    }
    for (const sg of ride.route.segments ?? []) {
      // le prochain passage du segment (boucles : tour en cours ou suivant)
      const lap = Math.floor(d0 / L) * L;
      for (const base of [lap, lap + L]) {
        if (base + sg.startM > d0 - 10 && base + sg.startM < d0 + 900) out.push({ id: `seg-start-${sg.id}-${base}`, d: base + sg.startM, label: `Segment · ${sg.name}`, color: '#2f7fe0' });
        if (base + sg.endM > d0 - 10 && base + sg.endM < d0 + 900) out.push({ id: `seg-end-${sg.id}-${base}`, d: base + sg.endM, label: 'Fin du segment', color: '#2f7fe0' });
      }
    }
    return out;
  })();
  const rideSummary = ride.current ? summarize(ride.current) : null;
  const rideDistance = rideSummary?.distanceM ?? 0;
  // Vue de jeu : cyclistes autour de moi (en ligne et virtuels), les plus proches d'abord, et la séance en cours
  const nearRiders: NearRider[] = (() => {
    const L = routeLength(ride.route);
    const others = [
      ...online.riders.map((r) => ({ id: r.id, name: r.name, color: r.color, d: extrapolate(r, now), detail: `${Math.round(r.p)} W` })),
      ...raceBots.filter((b) => b.finishedAt === undefined).map((b) => ({ id: b.id, name: b.name, color: b.color, d: b.d, detail: 'virtuel' })),
    ].map((o) => ({ id: o.id, name: o.name, color: o.color, detail: o.detail, gapM: gapAhead(ride.live.distanceM, o.d, L) }));
    const close = others.sort((a, b) => Math.abs(a.gapM) - Math.abs(b.gapM)).slice(0, 7);
    return [...close, { id: 'me', name: online.profile.name, color: online.profile.color, gapM: 0, me: true }].sort((a, b) => b.gapM - a.gapM);
  })();
  const overlayWorkout: OverlayWorkout | null = (() => {
    const p = wo.player;
    if (!p || p.state === 'done') return null;
    const next = p.nextStep;
    return {
      name: p.workout.name, targetW: p.targetW, stepLeftS: p.stepRemainingS, hasNext: !!next,
      nextW: next ? targetWatts(p.workout, p.steps, next.startS + 0.5, p.ftp, p.intensity) : null,
      progress: p.total > 0 ? p.elapsedS / p.total : 0,
    };
  })();
  // Garde-fou mémoire : posé en entrant dans la vue 3D, retiré après 15 s sans redémarrage de la page
  useEffect(() => {
    if (screen !== 'ride') return;
    try { sessionStorage.setItem(RIDE_GUARD, String(Date.now())); } catch { /* indisponible */ }
    const clear = () => { try { sessionStorage.removeItem(RIDE_GUARD); } catch { /* indisponible */ } };
    const t = setTimeout(clear, 15_000);
    // Rechargement ou départ normal : pas un plantage (« pagehide » n'arrive pas quand iOS tue l'onglet)
    window.addEventListener('pagehide', clear);
    return () => {
      clearTimeout(t);
      window.removeEventListener('pagehide', clear);
      try { sessionStorage.removeItem(RIDE_GUARD); } catch { /* indisponible */ }
    };
  }, [screen]);
  // Menu de la sortie (vue de jeu) : fermé par défaut, état retenu ; Échap l'ouvre ou le ferme
  const [panel, setPanelState] = useState(() => { try { return localStorage.getItem('bikecake.ridePanel.v1') === '1'; } catch { return false; } });
  const setPanel = useCallback((f: boolean | ((o: boolean) => boolean)) => setPanelState((o) => {
    const v = typeof f === 'function' ? f(o) : f;
    try { localStorage.setItem('bikecake.ridePanel.v1', v ? '1' : '0'); } catch { /* indisponible */ }
    return v;
  }), []);
  // En selle : la route d'abord. Le menu (plein écran sur téléphone) se referme à chaque arrivée sur Rouler,
  // sinon on ne voit que les statistiques par-dessus la 3D. Sur grand écran, il garde son état (il est à côté).
  useEffect(() => {
    if (screen === 'ride' && window.innerWidth < 1000) setPanel(false);
  }, [screen, setPanel]);
  useEffect(() => {
    if (screen !== 'ride') return;
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('[role="dialog"]')) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return;
      setPanel((o) => !o);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [screen, setPanel]);
  useEffect(() => {
    if (ride.state !== 'idle' && routes.selected.source === 'gpx' && road.mode === 'route' && rideDistance >= 1000) game.unlock('terroir');
  }, [ride.state, routes.selected.source, road.mode, rideDistance, game.unlock]);
  useLapQuest(ride.state !== 'idle' && road.mode === 'route' && ride.current?.routeId !== undefined, rideDistance,
    useCallbackUnlock(game.unlock, 'lap'), routeLength(ride.route));

  useEffect(() => {
    if (s.clickPresses > 0) game.unlock('click');
  }, [s.clickPresses, game.unlock]);

  // ---------- Mode vitrine ----------
  const startVitrine = useCallback(() => {
    if (s.trainerState !== 'connected') void s.startDemo();
    setModeRequest((r) => ({ mode: 'route', n: (r?.n ?? 0) + 1 }));
    setShowOnboarding(false);
    go('ride');
    setVitrine(true);
    // Au pied de la montée : la plus belle vue (le fraisier géant arrive vite).
    setTimeout(() => ride.jumpTo(Math.min(2350, routeLength(routes.selected) * 0.25)), 400);
  }, [s, go, ride, routes.selected]);
  useEffect(() => {
    if (vitrineInUrl) startVitrine();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // En vitrine, la vitesse change toute seule de temps en temps (entre 10 et 15).
  const gearRef = useRef(gear);
  gearRef.current = gear;
  useEffect(() => {
    if (!vitrine) return;
    const t = setInterval(() => {
      const g = gearRef.current ?? 12;
      const dir = g >= 15 ? -1 : g <= 10 ? 1 : Math.random() < 0.5 ? 1 : -1;
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: dir > 0 ? '+' : '-', bubbles: true }));
    }, 9000);
    return () => clearInterval(t);
  }, [vitrine]);
  const vitrineCompanions = vitrine
    ? [
        { id: 'vt-1', name: 'Léa', color: '#ffb347', off: 7, amp: 3, per: 9 },
        { id: 'vt-2', name: 'Sam', color: '#c792ea', off: 16, amp: 5, per: 13 },
        { id: 'vt-3', name: 'Noé', color: '#6cb8ff', off: 26, amp: 4, per: 7 },
      ].map((c) => ({ id: c.id, name: c.name, color: c.color, d: ride.live.distanceM + c.off + c.amp * Math.sin(now / 1000 / c.per), v: ride.live.speedMs, at: Date.now() }))
    : [];

  // Navigation automatique : on va là où l'action se passe.
  const woActive = !!wo.player;
  const raceActive = !!race.session;
  useEffect(() => { if (woActive || raceActive) go('ride'); }, [woActive, raceActive, go]);

  // ---------- Lancement : écran de chargement du monde, puis on roule ----------
  type Launch = LaunchInfo & { action?: () => void; startRide?: boolean };
  const [launch, setLaunch] = useState<Launch | null>(null);
  const routeModeOn = () => setModeRequest((r) => ({ mode: 'route', n: (r?.n ?? 0) + 1 }));
  const startLaunch = (l: Omit<Launch, 'mode'>) => {
    routeModeOn();
    setLaunch({ mode: `${ENTRY_TITLE[entry]} · ${ACTIVITY_TITLE[activity]}`, online: entry !== 'solo', ...l });
    go('ride');
  };
  const goLaunch = () => {
    const l = launch;
    setLaunch(null);
    setPanel(false);
    if (!l) return;
    l.action?.();
    if (l.startRide && rideRef.current.connected && rideRef.current.ride.state === 'idle' && !rideRef.current.ride.interrupted) rideRef.current.ride.start();
  };
  const cancelLaunch = () => {
    setLaunch(null);
    if (entry === 'world' && activity === 'ride') online.leave();
    go(activity === 'ride' && entry !== 'private' ? 'route' : 'details');
  };
  const pickRoute = (id: string) => {
    routes.select(id);
    ride.resetDistance();
    routeModeOn();
    if (entry === 'world') setPendingJoin({ session: { kind: 'route', room: routeRoom(id) }, routeId: id });
    if (activity === 'ride' && entry !== 'private') startLaunch({ startRide: true });
    else go('details');
  };
  const launchWorkout = (w: Workout) => startLaunch({ detail: `Séance ${w.name}`, action: () => wo.start(w) });

  // ---------- Fin de sortie : confirmation, puis récompense ----------
  const [confirmEnd, setConfirmEnd] = useState(false);
  const snap = useRef<{ xp: number; slices: number; at: number } | null>(null);
  const [finishFor, setFinishFor] = useState<{ rideId: string; xp: number; slices: number; at: number; activity: Activity } | null>(null);
  useEffect(() => {
    if (ride.finished && snap.current && finishFor?.rideId !== ride.finished.id) {
      setFinishFor({ rideId: ride.finished.id, ...snap.current, activity });
      snap.current = null;
      return;
    }
    if (ride.state === 'recording' && !snap.current) snap.current = { xp: game.xp, slices: game.slices, at: Date.now() };
    if (ride.state === 'idle') snap.current = null;
  }, [ride.state, ride.finished?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // Fin de sortie : la progression part tout de suite vers le compte
  useEffect(() => { if (finishFor) account.syncNow(); }, [finishFor?.rideId]); // eslint-disable-line react-hooks/exhaustive-deps
  const finishRef = useRef(finishFor);
  finishRef.current = finishFor;
  // En selle : une sortie en cours, une séance, une course, le monde en ligne, ou une sortie interrompue à reprendre
  const riding = ride.state !== 'idle' || !!wo.player || !!race.session || !!online.session || !!ride.interrupted;
  const endSession = () => {
    setConfirmEnd(false);
    const recorded = ride.state !== 'idle';
    if (race.session) race.abandon();
    if (wo.player) wo.stop();
    else if (ride.state !== 'idle') rideControls.stop();
    if (online.session) online.leave();
    // Rien d'enregistré (ou sortie trop courte pour être gardée) : retour à l'accueil, sans écran de fin
    if (!recorded) go('home');
    else setTimeout(() => { if (!finishRef.current) go('home'); }, 300);
  };
  const finishInfo: FinishInfo | null = (() => {
    const f = finishFor;
    const r = ride.finished;
    if (!f || !r || r.id !== f.rideId) return null;
    // Une course a eu lieu pendant cette sortie (lancée par soi ou par le salon) : son résultat est fêté
    const me = race.last && race.last.startAt >= f.at - 120_000 ? race.last.results.find((x) => x.isMe) : undefined;
    return {
      name: r.name, summary: summarize(r), xpBefore: f.xp, xpAfter: game.xp, slicesBefore: f.slices, slicesAfter: game.slices,
      achievements: ACHIEVEMENTS.filter((a) => (game.unlocked[a.id] ?? 0) >= f.at),
      race: me && race.last ? { position: me.position, of: race.last.results.length, name: race.last.name } : null,
      workout: f.activity === 'workout' && wo.result ? { name: wo.result.workout.name, completed: wo.result.completed, ftpEstimate: wo.result.ftpEstimate } : null,
    };
  })();
  const deviceCards = (
    <div className="devices" aria-label="Appareils">
      <DeviceCard
        title="Home trainer"
        state={s.trainerState}
        info={s.trainer?.info}
        detail={caps && (caps.source === 'ftms' ? 'Protocole FTMS' : caps.source === 'cps' ? 'Lecture seule (Cycling Power)' : caps.source === 'phone' ? 'Cadence du téléphone · puissance estimée' : 'Simulation')}
        connectLabel="Rechercher le trainer"
        onConnect={() => s.connectTrainer()}
        onDisconnect={s.disconnectTrainer}
        disabled={!hasBt}
        error={s.trainerError}
        hint={s.trainerHint && <>Le trainer n’apparaissait pas dans la liste ? Pédalez quelques tours pour le réveiller, puis essayez « Tous les appareils ».</>}
        errorHint={<>Vérifiez que le Bluetooth de l’iPad est activé et que Bluefy y a accès (Réglages → Bluefy → Bluetooth). Fermez Zwift ou l’app Decathlon s’ils sont ouverts. Puis essayez « Tous les appareils » ci-dessous et choisissez le D100 dans la liste.</>}
        extra={
          <>
            {s.knownTrainer && hasBt && (
              <button className="btn" onClick={s.reconnectKnown}>Reconnecter « {s.knownTrainer} »</button>
            )}
            <button className="btn ghost" onClick={s.startDemo}>Mode démo</button>
            <button className="btn ghost" onClick={() => setPhoneLink(true)} title="Sans trainer : la cadence vient d’un téléphone sur la cuisse">Téléphone comme capteur</button>
            {hasBt && (
              <button className="link" onClick={() => s.connectTrainer(true)} title="Si le trainer n’apparaît pas dans la liste">
                Tous les appareils
              </button>
            )}
          </>
        }
      />
      <DeviceCard
        title="Cardio"
        state={s.hrState}
        info={s.hrInfo}
        connectLabel="Rechercher une ceinture"
        onConnect={s.connectHrm}
        onDisconnect={s.disconnectHrm}
        disabled={!hasBt}
        error={s.hrError}
      />
      <DeviceCard
        title="Zwift Click"
        state={s.clickState}
        info={s.clickInfo?.info}
        detail={s.clickState === 'connected' ? `${s.clickInfo?.version ? `Click ${s.clickInfo.version} · ` : ''}+ et − passent les vitesses${s.clickPresses ? ` · ${s.clickPresses} appui${s.clickPresses > 1 ? 's' : ''}` : ''}` : undefined}
        connectLabel="Connecter le Click"
        onConnect={() => s.connectClick()}
        onDisconnect={s.disconnectClick}
        disabled={!hasBt}
        error={s.clickError}
        errorHint={<>Réveillez le Click (appuyez sur un bouton : la diode clignote), fermez Zwift et BikeControl, puis réessayez ou « Tous les appareils ».</>}
        extra={hasBt ? <button className="link" aria-label="Chercher le Click parmi tous les appareils" onClick={() => s.connectClick(true)}>Tous les appareils</button> : undefined}
      />
    </div>
  );

  const workoutCard = (
    <ErrorBoundary name="Entraînements">
      <WorkoutCard ftp={wo.ftp} onFtp={wo.setFtp} library={wo.library} player={wo.player} result={wo.result} connected={!!wo.player || screen === 'details' || connected}
        onStart={wo.player ? wo.start : launchWorkout} onPause={wo.pause} onResume={wo.resume} onSkip={wo.skip} onStop={wo.stop} onIntensity={wo.setIntensity}
        onAdd={wo.addCustom} onRemove={wo.removeCustom} onClearResult={wo.clearResult}
        interrupted={wo.interrupted && !wo.player ? { name: wo.interrupted.workout.name, elapsedS: wo.interrupted.elapsedS, totalS: totalDuration(wo.interrupted.workout) } : null}
        onResumeInterrupted={() => { wo.resumeInterrupted(); if (ride.interrupted) ride.restoreInterrupted(); }}
        onDropInterrupted={wo.dropInterrupted} />
    </ErrorBoundary>
  );

  const raceCard = (
    <ErrorBoundary name="Courses">
      <RaceCard session={race.session} live={race.live} last={race.last} history={race.history}
        routeName={routes.selected.name} routeLengthM={routeLength(routes.selected)} routeMode={road.mode === 'route'}
        connected={screen === 'details' || connected} ftp={wo.ftp} weightKg={ride.weightKg}
        online={online.session ? { kind: online.session.kind, status: online.status.status } : null}
        onlineRace={onlineRace ?? scheduled} optOut={race.optOut} notice={online.notice} clockOffset={online.clockOffset()}
        onSolo={(laps, wkg, count) => startLaunch({ detail: `${count} adversaires virtuels`, action: () => race.startSolo(laps, wkg, count) })}
        onAnnounce={(l, at, n) => { online.announceRace(l, at, n); startLaunch({ detail: n }); }} onOptOut={race.setOptOut}
        onAbandon={() => setConfirmEnd(true)} onClearLast={race.clearLast} />
    </ErrorBoundary>
  );

  // Le salon / monde libre : sur la page de préparation, puis à côté de la route pendant qu'on roule
  const onlineCard = (
    <ErrorBoundary name="En ligne">
      <OnlineCard nameLocked={!!accountName} profile={online.profile} onProfile={setProfile} session={online.session} status={online.status} riders={online.riders}
        routeId={routes.selected.id} routeName={routes.selected.name} routeShareable={routes.selected.source !== 'gpx'}
        routeMode myDistanceM={ride.live.distanceM} routeLengthM={routeLength(ride.route)}
        onJoin={online.join} onLeave={online.leave} variant={entry === 'world' ? 'world' : 'private'}
        groupStart={groupStart ? { startAt: groupStart.startAt, by: groupStart.by } : null} now={now}
        onStartTogether={activity === 'ride' ? () => online.announceRace(0, Date.now() + 15_000, 'Sortie de groupe') : undefined}
        onRideNow={activity === 'ride' && screen !== 'ride' ? () => startLaunch({ startRide: true }) : undefined} />
    </ErrorBoundary>
  );

  // Étapes de la préparation (accueil → activité → départ → détails), comme les écrans d'un jeu
  const hasDetails = !(activity === 'ride' && entry !== 'private');
  const stepper = (cur: number) => (
    <Stepper steps={[ENTRY_TITLE[entry], ACTIVITY_TITLE[activity], 'Départ', activity === 'workout' ? 'Séance' : activity === 'race' ? 'Course' : 'Salon']
      .slice(0, cur === 1 ? 4 : hasDetails ? 4 : 3)
      .map((label, i) => ({ label: cur === 1 && i === 1 ? 'Activité' : cur === 1 && i === 3 ? 'Détails' : label, state: i < cur ? 'done' : i === cur ? 'current' : 'todo', onClick: [() => go('home'), () => go('mode'), () => go('route')][i] }))} />
  );
  // Départ rapide (bouton « Rouler » de l'accueil) : balade solo sur la route choisie
  const quickRide = () => {
    setEntry('solo');
    setActivity('ride');
    ride.resetDistance();
    routeModeOn();
    setLaunch({ mode: 'Solo · Balade', online: false, startRide: true });
    go('ride');
  };
  const lvl = levelFor(game.xp);

  const trainerPill =
    s.trainerState === 'connected' ? { cls: 'on', text: caps?.source === 'demo' ? 'Démo' : s.trainer?.info.name ?? 'Trainer' }
      : s.trainerState === 'disconnected' ? { cls: 'off', text: 'Non connecté' }
        : { cls: 'wait', text: s.trainerState === 'reconnecting' ? 'Reconnexion…' : 'Connexion…' };

  if (sensorMode) {
    const q = new URLSearchParams(location.search).get('capteur');
    return (
      <PhoneSensor token={account.session?.token} accountName={accountName} initialCode={q || undefined}
        onExit={() => {
          setSensorMode(false);
          const u = new URL(location.href);
          u.searchParams.delete('capteur');
          history.replaceState(null, '', u);
        }} />
    );
  }

  return (
    <div className={`app shell screen-${screen}${connected ? ' is-connected' : ''}`}>
      <header className="topbar">
        <Logo />
        <div className="brand">
          <h1>BikeCake</h1>
        </div>
        <button className="player-chip" onClick={() => go('me')} aria-label={`Profil : niveau ${lvl.index}, ${game.xp} XP`}>
          <span className="pc-avatar" style={{ background: online.profile.color }}>{online.profile.name.slice(0, 1).toUpperCase()}</span>
          <span className="pc-text"><b>Niv. {lvl.index}</b><span className="pc-bar"><i style={{ width: `${lvl.progress * 100}%` }} /></span></span>
          <span className="pc-slices" title="Parts de gâteau brûlées">🍰 {game.slices.toFixed(1)}</span>
        </button>
        <button className={`pill pill-${trainerPill.cls}`} onClick={() => setShowEquip(true)} title="Appareils">
          <i aria-hidden="true" />{trainerPill.text}
        </button>
        <button className="icon-btn settings" onClick={() => setShowSettings(true)} aria-label="Réglages" title="Réglages">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" /></svg>
        </button>
      </header>

      <NavBar screen={screen} onChange={go} riding={riding} />

      <main className="screens">
        {/* ---------- Rouler ---------- */}
        <section className="screen ride-screen" hidden={screen !== 'ride'} aria-label="Rouler">
          {!vitrine && (
            <section className="card world-card">
              <ErrorBoundary name="Vue 3D">
                <World3D
                  game
                  menuOpen={panel}
                  onMenu={() => setPanel((o) => !o)}
                  overlay={<RideOverlay route={ride.route} distanceM={ride.live.distanceM} gradePct={ride.live.routeGradePct} speedMs={ride.live.speedMs}
                    riders={nearRiders} workout={overlayWorkout} />}
                  quality={quality}
                  route={ride.route}
                  state={{ distanceM: ride.live.distanceM, speedMs: ride.live.speedMs, cadenceRpm: trainerStale ? undefined : m.cadenceRpm,
                    powerW: trainerStale ? undefined : m.powerW, ftpW: wo.ftp,
                    color: online.profile.color, look, markers,
                    others: [
                      ...online.riders.map((r) => ({ id: r.id, name: r.name, color: r.color, d: r.d, v: r.v, at: r.at })),
                      ...raceBots.filter((b) => b.finishedAt === undefined).map((b) => ({ id: b.id, name: b.name, color: b.color, d: b.d, v: b.v, at: Date.now() })),
                    ] }}
                  hud={{
                    estimated: caps?.source === 'phone',
                    powerW: trainerStale ? undefined : m.powerW,
                    speedKmh: ride.live.speedMs * 3.6,
                    gradePct: ride.live.routeGradePct,
                    distanceKm: (ride.current ? rideDistance : ride.live.distanceM) / 1000,
                    gear,
                    heartRateBpm: hrStale ? undefined : m.heartRateBpm,
                    targetW: wo.player?.targetW,
                    race: race.session ? {
                      countdown: race.session.state === 'countdown' ? Math.max(0, Math.ceil((race.session.startAt - Date.now()) / 1000)) : undefined,
                      position: race.live.find((x) => x.isMe)?.position, of: race.live.length,
                      remainingKm: Math.max(0, (race.session.distanceM - ride.live.distanceM) / 1000),
                    } : groupCountdown !== null ? { countdown: groupCountdown, of: online.riders.length + 1, remainingKm: 0 } : null,
                    draft: draft.leader ? { leader: draft.leader.name, pct: Math.round((1 - draft.factor) * 100) } : null,
                    segment: seg.live && { name: seg.live.segment.name, elapsedS: seg.live.elapsedS, remainingM: seg.live.remainingM, pbS: seg.live.pbS },
                    alert: hudAlert,
                    elapsedS: rideSummary?.movingS ?? 0,
                    cadenceRpm: trainerStale ? undefined : m.cadenceRpm,
                  }}
                />
              </ErrorBoundary>
            </section>
          )}
          {/* Menu de la sortie : tout ce qui n'est pas le tableau de bord (s'ouvre par-dessus la 3D) */}
          <div className="ride-panel" role="region" aria-label="Menu de la sortie" hidden={!panel}>
          <div className="ride-top">
            <div className="ride-top-text">
              <span className="ride-top-mode">{ENTRY_TITLE[entry]} · {ACTIVITY_TITLE[activity]}</span>
              <b>{race.session ? race.session.name : `${wo.player ? `${wo.player.workout.name} · ` : ''}${routes.selected.name}`}</b>
            </div>
            <div className="row ride-top-actions">
              <button className="btn ghost" onClick={() => go('home')} title="La sortie continue : « En selle » y ramène">‹ Accueil</button>
              <button className="btn ghost" onClick={() => setShowSettings(true)}>Réglages</button>
              {riding && <button className="btn stop" onClick={() => setConfirmEnd(true)}>{race.session ? 'Abandonner' : 'Terminer'}</button>}
              <button className="panel-close" onClick={() => setPanel(false)} aria-label="Fermer le menu" title="Fermer le menu (Échap)"><span aria-hidden="true">✕</span></button>
            </div>
          </div>
          <div className="ride-layout">
            <div className="ride-main">
              <section className="metrics" aria-live="off">
                <MetricTile big label="Puissance" value={m.powerW} unit="W" accent="var(--sun)" stale={trainerStale}
                  hint={avg3 !== undefined && !trainerStale ? `moy. 3 s : ${Math.round(avg3)} W` : undefined} />
                <MetricTile label="Cadence" value={m.cadenceRpm} unit="rpm" accent="var(--mint)" stale={trainerStale}
                  hint={caps?.features && !caps.features.machine.cadence && m.cadenceRpm === undefined ? 'non fournie par ce trainer' : undefined} />
                <MetricTile label="Vitesse" value={ride.live.speedMs * 3.6} unit="km/h" decimals={1} accent="var(--sky)" stale={!connected}
                  hint={`virtuelle · ${((ride.current ? rideDistance : ride.live.distanceM) / 1000).toFixed(2)} km`} />
                <MetricTile label="Cardio" value={m.heartRateBpm} unit="bpm" accent="var(--coral)" stale={hrStale} />
              </section>
              {road.mode === 'route' && (
                <section className="card route-card">
                  <RoutePlot route={ride.route} distanceM={ride.live.distanceM} gradePct={ride.live.routeGradePct} />
                  {seg.result && (
                    <div className={`seg-result${seg.result.isPb ? ' pb' : ''}`} role="status">
                      ⏱ {seg.result.segment.name} : <b className="num">{fmtSeconds(seg.result.timeS)}</b>
                      {seg.result.isPb
                        ? seg.result.previousPbS !== undefined ? ` — nouveau record ! (ancien : ${fmtSeconds(seg.result.previousPbS)})` : ' — premier record !'
                        : ` — record : ${fmtSeconds(seg.result.previousPbS!)}`}
                    </div>
                  )}
                </section>
              )}
              <details className="card chart-card">
                <summary>
                  <h2>Graphique</h2>
                  <span className="legend"><i className="sw sw-sun" /> puissance <i className="sw sw-coral" /> cardio · 2 dernières minutes</span>
                </summary>
                <LiveChart history={s.history} targetW={target.kind === 'erg' ? target.watts : undefined} />
              </details>
            </div>
            <div className="ride-side">
              <RidePanel state={ride.state} current={ride.current} interrupted={ride.interrupted} connected={connected}
                onStart={() => ride.start()} onPause={ride.pause} onResume={ride.resume}
                onStop={() => setConfirmEnd(true)}
                onDiscard={ride.discard} onRestore={ride.restoreInterrupted} onFinishInterrupted={ride.finishInterrupted} />
              {(wo.player || (wo.interrupted && !race.session)) && workoutCard}
              {race.session && raceCard}
              {online.session && screen === 'ride' && onlineCard}
              <ControlPanel trainer={s.trainer} capabilities={caps} enabled={connected} onTargetChange={setTarget} onResult={game.onCommand}
                routeGradePct={ride.live.routeGradePct} onRoadChange={(grade, mode) => setRoad({ grade, mode })}
                override={wo.player ? { label: wo.player.workout.name, watts: wo.player.targetW } : undefined} onGearChange={setGear} modeRequest={modeRequest} />
              {screen === 'ride' && (
                <section className="devices-panel">
                  <h2 className="section-label">Équipement</h2>
                  {deviceCards}
                </section>
              )}
            </div>
          </div>
            <button className="btn primary big panel-back" onClick={() => setPanel(false)}>Retour à la route ›</button>
          </div>
        </section>

        {/* ---------- Accueil ---------- */}
        <section className="screen" hidden={screen !== 'home'} aria-label="Accueil">
          <SupportBanner />
          {crashNotice && (
            <div className="hint crash-notice" role="status">
              {crashNotice} <button className="link" onClick={() => setCrashNotice(null)}>Compris</button>
            </div>
          )}
          <Home name={online.profile.name} color={online.profile.color} xp={game.xp} slices={game.slices} unlocked={game.unlocked}
            rideActive={riding} connected={connected}
            onEntry={(e) => { setEntry(e); go('mode'); }} onRide={() => go('ride')} onGarage={() => go('garage')} onVitrine={startVitrine}
            quick={{ route: routes.selected.name, world: routes.selected.source === 'gpx' ? 'Ta route' : WORLDS.find((w) => w.id === worldOf(routes.selected))?.name ?? '', onGo: quickRide, onChange: () => { setEntry('solo'); setActivity('ride'); go('route'); } }} />
        </section>

        {/* ---------- 1. Seul ou avec d'autres : que faire ? ---------- */}
        <section className="screen mode-screen" hidden={screen !== 'mode'} aria-label={ENTRY_TITLE[entry]}>
          {stepper(1)}
          <div className="mode-head"><button className="btn ghost back" onClick={() => go('home')}>‹ Accueil</button>
            <h2 className="screen-title">{ENTRY_TITLE[entry]}</h2>
            <p className="muted">{entry === 'solo' ? 'Que veux-tu faire ?' : entry === 'world' ? 'Tous les cyclistes en ligne, sur la route de ton choix. Que veux-tu faire ?' : 'Ton salon, avec les amis à qui tu donnes le code. Que voulez-vous faire ?'}</p></div>
          {riding ? (
            <section className="card"><p>Une sortie est déjà en cours.</p><button className="btn primary" onClick={() => go('ride')}>Y retourner</button></section>
          ) : <ModeTiles items={activities(entry)} onPick={(a) => { setActivity(a); go('route'); }} kind="solo" />}
        </section>

        {/* ---------- 2. D'où pars-tu ? ---------- */}
        <section className="screen mode-screen" hidden={screen !== 'route'} aria-label="Départ">
          {stepper(2)}
          <div className="mode-head"><button className="btn ghost back" onClick={() => go('mode')}>‹ {ENTRY_TITLE[entry]}</button>
            <h2 className="screen-title">D’où pars-tu ?</h2>
            <p className="muted">{ENTRY_TITLE[entry]} · {ACTIVITY_TITLE[activity]}{entry !== 'solo' ? ' · les routes GPX importées restent sur cet appareil : en ligne, choisis une route BikeCake.' : ''}</p></div>
          <ErrorBoundary name="Parcours">
            <RoutePicker routes={entry === 'solo' ? routes.all : routes.all.filter((r) => r.source !== 'gpx')} selectedId={routes.selected.id} locked={ride.state !== 'idle'}
              onSelect={pickRoute} onImport={routes.importGpx} onRemove={routes.remove} pickLabel="Partir d’ici" />
          </ErrorBoundary>
        </section>

        {/* ---------- 3. Les détails : séance, course, salon ---------- */}
        <section className="screen mode-screen" hidden={screen !== 'details'} aria-label={ACTIVITY_TITLE[activity]}>
          {!invited && stepper(3)}
          <div className="mode-head"><button className="btn ghost back" onClick={() => go(invited && !online.session ? 'home' : 'route')}>‹ Départ</button>
            <h2 className="screen-title">{ACTIVITY_TITLE[activity]}</h2>
            <p className="muted">{ENTRY_TITLE[entry]} · {routes.selected.name}</p></div>
          <div className="details-grid">
            {entry !== 'solo' && screen !== 'ride' && onlineCard}
            {activity === 'workout' && (wo.player ? (
              <section className="card">
                <p>Séance « {wo.player.workout.name} » en cours.</p>
                <button className="btn primary" onClick={() => go('ride')}>Revenir à la séance</button>
              </section>
            ) : workoutCard)}
            {activity === 'race' && (race.session ? (
              <section className="card">
                <p>{race.session.name} : course en cours.</p>
                <button className="btn primary" onClick={() => go('ride')}>Revenir à la course</button>
              </section>
            ) : raceCard)}
          </div>
        </section>

        {/* ---------- Garage ---------- */}
        <section className="screen" hidden={screen !== 'garage'} aria-label="Garage">
          <h2 className="screen-title">Garage</h2>
          <ErrorBoundary name="Garage">
            <Garage nameLocked={!!accountName} profile={online.profile} onProfile={setProfile} look={look} onLook={setLook} active={screen === 'garage'}
              realistic={quality === 'photo' || (quality === 'auto' && !(navigator.maxTouchPoints > 0))} />
          </ErrorBoundary>
        </section>

        {/* ---------- Profil ---------- */}
        <section className="screen" hidden={screen !== 'me'} aria-label="Profil">
          <div className="me-head card">
            <span className="avatar" style={{ background: online.profile.color }} aria-hidden="true">{online.profile.name.slice(0, 1).toUpperCase()}</span>
            <div>
              <h2>{online.profile.name}</h2>
              <div className="muted small">Niveau {levelFor(game.xp).index} · {levelFor(game.xp).name} · {ride.weightKg} kg · FTP {wo.ftp} W</div>
            </div>
            <div className="row me-actions">
              <button className="btn small" onClick={() => go('garage')}>Garage</button>
              <button className="btn small ghost" onClick={() => setShowSettings(true)}>Réglages</button>
              <button className="btn small ghost" onClick={() => setSensorMode(true)}>Ce téléphone sert de capteur</button>
            </div>
          </div>
          <div className="two-col">
            <ErrorBoundary name="Mes sorties">
              <RidesCard rides={ride.rides} finished={ride.finished} onUpdate={ride.updateRide} onDelete={ride.deleteRide}
                onCloseSummary={ride.closeSummary} onUploaded={() => game.unlock('strava')} onLog={s.appLog} />
            </ErrorBoundary>
            <GamePanel xp={game.xp} slices={game.slices} unlocked={game.unlocked} onReset={game.reset} />
          </div>
          <AccountCard account={account} name={online.profile.name} />
          <Diagnostics logs={s.logs} trainer={s.trainer} onClear={s.clearLogs} onCopied={() => game.unlock('mechanic')} />
        </section>
      </main>

      {/* Équipement : panneau fixe à droite (grand écran), sur tous les écrans sauf Rouler qui a le sien */}
      {screen !== 'ride' && (
        <aside className="equip" aria-label="Équipement">
          <h2 className="section-label">Équipement</h2>
          {deviceCards}
        </aside>
      )}

      <Toast item={game.toasts[0]} onDone={game.dismissToast} />
      {launch && (
        <WorldLoading launch={launch} route={routes.selected}
          trainer={{ connected, connecting: s.trainerState === 'connecting' || s.trainerState === 'reconnecting', label: trainerPill.text }}
          online={launch.online ? { status: online.status.status, riders: online.riders.length } : null}
          onConnect={() => s.connectTrainer()} onDemo={s.startDemo} onGo={goLaunch} onCancel={cancelLaunch} />
      )}
      {confirmEnd && (
        <Confirm title={race.session ? 'Abandonner la course ?' : wo.player ? 'Terminer la séance ?' : 'Terminer la sortie ?'}
          confirmLabel={race.session ? 'Abandonner' : 'Terminer'} danger onConfirm={endSession} onCancel={() => setConfirmEnd(false)}>
          {race.session ? (
            <p>{race.session.state === 'countdown' ? 'Le départ n’est pas encore donné.' : <>Tu es <b>{race.live.find((x) => x.isMe)?.position ?? '–'}<sup>e</sup></b> sur {race.live.length}, il reste <b>{Math.max(0, (race.session.distanceM - ride.live.distanceM) / 1000).toFixed(1)} km</b>.</>} Un abandon ne compte pas au classement.</p>
          ) : wo.player ? (
            <p>Il reste <b>{Math.ceil(Math.max(0, totalDuration(wo.player.workout) - wo.player.elapsedS) / 60)} min</b> de séance. Elle sera enregistrée telle quelle.</p>
          ) : ride.state !== 'idle' ? (
            <p>{rideDistance >= 50 ? <>Tu as roulé <b>{(rideDistance / 1000).toFixed(1)} km</b>. </> : null}La sortie sera enregistrée dans « Mes sorties ».</p>
          ) : (
            <p>Tu quittes {online.session ? 'le monde en ligne' : 'la route'} et reviens à l’accueil.</p>
          )}
        </Confirm>
      )}
      {finishInfo && (
        <FinishScreen info={finishInfo}
          onClose={() => { setFinishFor(null); ride.closeSummary(); go('home'); }}
          onRides={() => { setFinishFor(null); go('me'); }} onResults={() => { setFinishFor(null); setActivity('race'); go('details'); }} onAdoptFtp={(v) => wo.setFtp(v)} ftp={wo.ftp} />
      )}
      {showEquip && (
        <div className="modal-back" onClick={(e) => e.target === e.currentTarget && setShowEquip(false)}>
          <div className="modal" role="dialog" aria-modal="true" aria-label="Équipement">
            <header><h2>Équipement</h2><button className="icon-btn" onClick={() => setShowEquip(false)} aria-label="Fermer">✕</button></header>
            {deviceCards}
          </div>
        </div>
      )}
      {vitrine && (
        <ErrorBoundary name="Vitrine">
          <Vitrine
            quality={quality}
            route={ride.route}
            state={{ distanceM: ride.live.distanceM, speedMs: ride.live.speedMs, cadenceRpm: trainerStale ? undefined : m.cadenceRpm, powerW: trainerStale ? undefined : m.powerW, ftpW: wo.ftp, color: online.profile.color, look, others: vitrineCompanions }}
            hud={{
                    estimated: caps?.source === 'phone',
              powerW: trainerStale ? undefined : m.powerW,
              speedKmh: ride.live.speedMs * 3.6,
              gradePct: ride.live.routeGradePct,
              distanceKm: ride.live.distanceM / 1000,
              gear,
              heartRateBpm: hrStale ? undefined : m.heartRateBpm,
            }}
            onExit={() => setVitrine(false)}
            onTryForReal={() => {
              setVitrine(false);
              if (caps?.source === 'demo') void s.disconnectTrainer();
              if (!isOnboarded()) setShowOnboarding(true);
              go('home');
            }}
          />
        </ErrorBoundary>
      )}
      {showSettings && (
        <Settings nameLocked={!!accountName} profile={online.profile} onProfile={setProfile} weightKg={ride.weightKg} onWeight={ride.setWeight}
          ftp={wo.ftp} onFtp={wo.setFtp} quality={quality} onQuality={(q) => { setQualityState(q); saveQuality(q); }}
          onOnboarding={() => { setShowSettings(false); setShowOnboarding(true); }} onClose={() => setShowSettings(false)} />
      )}
      {phoneLink && (
        <PhoneLink token={account.session?.token} accountName={accountName} onClose={() => setPhoneLink(false)}
          onStart={(key) => s.startPhone(key, ride.weightKg)} />
      )}
      {showWelcome && <Welcome account={account} onGuest={() => setGuest(true)} suggested={online.profile.name} />}
      {showOnboarding && !showWelcome && (
        <Onboarding nameLocked={!!accountName} name={accountName ?? online.profile.name} weightKg={ride.weightKg} ftp={wo.ftp} hasBluetooth={hasBt} isIOS={isIOS()}
          onProfile={(n, w, f) => { setProfile({ name: n }); ride.setWeight(w); wo.setFtp(f); }}
          onConnect={() => s.connectTrainer()} onDemo={s.startDemo} onVitrine={startVitrine}
          onDone={() => { setOnboarded(true); setShowOnboarding(false); }} />
      )}
    </div>
  );
}

function useCallbackUnlock(unlock: (id: string) => void, id: string) {
  return useCallback(() => unlock(id), [unlock, id]);
}

function useLapQuest(active: boolean, distanceM: number, unlock: () => void, length: number) {
  useEffect(() => {
    if (active && distanceM >= length) unlock();
  }, [active, distanceM, unlock, length]);
}

function fmtSeconds(s: number) {
  const m = Math.floor(s / 60);
  return `${m}:${(s % 60).toFixed(1).padStart(4, '0')}`;
}

/** Suit les segments de la route : chrono en cours et dernier résultat (affiché 10 s). */
function useSegments(route: Route, distanceM: number, recording: boolean, onResult: (r: SegmentResult) => void) {
  const tracker = useRef<SegmentTracker | null>(null);
  if (!tracker.current || tracker.current.route !== route) tracker.current = new SegmentTracker(route);
  const [result, setResult] = useState<SegmentResult | null>(null);
  const cb = useRef(onResult);
  cb.current = onResult;
  useEffect(() => {
    const r = tracker.current!.update(distanceM, Date.now(), recording);
    if (r) {
      setResult(r);
      cb.current(r);
    }
  }, [distanceM, recording]);
  useEffect(() => {
    if (!result) return;
    const t = setTimeout(() => setResult(null), 10_000);
    return () => clearTimeout(t);
  }, [result]);
  return { live: tracker.current.live(Date.now()), result };
}

/** Débloque « Dans la roue » après 10 s d'aspiration continue. */
function useDraftQuest(drafting: boolean, unlock: () => void) {
  const since = useRef<number | null>(null);
  const cb = useRef(unlock);
  cb.current = unlock;
  useEffect(() => {
    if (!drafting) {
      since.current = null;
      return;
    }
    since.current ??= Date.now();
    const t = setInterval(() => since.current !== null && Date.now() - since.current >= 10_000 && cb.current(), 1000);
    return () => clearInterval(t);
  }, [drafting]);
}

function useNow(intervalMs: number) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

function average(xs: (number | undefined)[]): number | undefined {
  const v = xs.filter((x): x is number => x !== undefined);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined;
}
