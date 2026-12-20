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
import { Home, ModeTiles, SOLO } from './components/Home';
import { Garage } from './components/Garage';
import { loadLook, saveLook, type Look } from './look';
import { Settings } from './components/Settings';
import { Onboarding } from './components/Onboarding';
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
import type { Target } from './ble/types';
import { rememberScreen, resumeScreen, setReloadBlocker } from './lazyModule';

const STALE_MS = 3000;

export default function App() {
  const s = useSensors();
  const now = useNow(500);
  const [target, setTarget] = useState<Target>({ kind: 'free' });
  const [gear, setGear] = useState<number | undefined>(undefined);
  const [quality, setQualityState] = useState<Quality>(loadQuality);
  // On arrive sur l'accueil ; un lien d'invitation (?groupe=CODE) ouvre directement « En ligne ».
  const [screen, setScreen] = useState<Screen>(() =>
    typeof location !== 'undefined' && new URLSearchParams(location.search).has('groupe') ? 'online' : ((resumeScreen() as Screen | null) ?? 'home'),
  );
  // Gardé pour le rechargement automatique (module 3D) : on revient sur l'écran où l'on était.
  useEffect(() => rememberScreen(screen), [screen]);
  const [look, setLookState] = useState<Look>(loadLook);
  // En ligne : monde libre (tout le monde, par route) ou salon privé (code)
  const [onlineKind, setOnlineKind] = useState<'world' | 'private'>('private');
  const setLook = (l: Look) => { setLookState(l); saveLook(l); };
  const go = useCallback((sc: Screen) => {
    setScreen(sc);
    window.scrollTo({ top: 0 });
  }, []);
  const [modeRequest, setModeRequest] = useState<{ mode: Mode; n: number } | undefined>(undefined);
  const [showSettings, setShowSettings] = useState(false);
  const vitrineInUrl = typeof location !== 'undefined' && new URLSearchParams(location.search).has('vitrine');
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
  const online = useOnline({ routeId: routes.selected.id, distanceM: ride.live.distanceM, speedMs: ride.live.speedMs, powerW: trainerStale ? 0 : m.powerW });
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
  const rideDistance = ride.current ? summarize(ride.current).distanceM : 0;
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
  useEffect(() => { if (race.last) go('race'); }, [race.last?.id, go]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (wo.result?.ftpEstimate !== undefined) go('workouts'); }, [wo.result, go]);
  useEffect(() => { if (ride.finished && !race.last && wo.result?.ftpEstimate === undefined) go('me'); }, [ride.finished?.id, go]); // eslint-disable-line react-hooks/exhaustive-deps
  const deviceCards = (
    <div className="devices" aria-label="Appareils">
      <DeviceCard
        title="Home trainer"
        state={s.trainerState}
        info={s.trainer?.info}
        detail={caps && (caps.source === 'ftms' ? 'Protocole FTMS' : caps.source === 'cps' ? 'Lecture seule (Cycling Power)' : 'Simulation')}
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
      <WorkoutCard ftp={wo.ftp} onFtp={wo.setFtp} library={wo.library} player={wo.player} result={wo.result} connected={connected}
        onStart={wo.start} onPause={wo.pause} onResume={wo.resume} onSkip={wo.skip} onStop={wo.stop} onIntensity={wo.setIntensity}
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
        connected={connected} ftp={wo.ftp} weightKg={ride.weightKg}
        online={online.session ? { kind: online.session.kind, status: online.status.status } : null}
        onlineRace={onlineRace ?? scheduled} optOut={race.optOut} notice={online.notice} clockOffset={online.clockOffset()}
        onSolo={race.startSolo} onAnnounce={(l, at, n) => online.announceRace(l, at, n)} onOptOut={race.setOptOut}
        onAbandon={race.abandon} onClearLast={race.clearLast} />
    </ErrorBoundary>
  );

  const trainerPill =
    s.trainerState === 'connected' ? { cls: 'on', text: caps?.source === 'demo' ? 'Démo' : s.trainer?.info.name ?? 'Trainer' }
      : s.trainerState === 'disconnected' ? { cls: 'off', text: 'Non connecté' }
        : { cls: 'wait', text: s.trainerState === 'reconnecting' ? 'Reconnexion…' : 'Connexion…' };

  return (
    <div className={`app shell screen-${screen}${connected ? ' is-connected' : ''}`}>
      <header className="topbar">
        <Logo />
        <div className="brand">
          <h1>BikeCake</h1>
        </div>
        <button className={`pill pill-${trainerPill.cls}`} onClick={() => go('ride')} title="Appareils">
          <i aria-hidden="true" />{trainerPill.text}
        </button>
        <button className="icon-btn settings" onClick={() => setShowSettings(true)} aria-label="Réglages" title="Réglages">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" /></svg>
        </button>
      </header>

      <NavBar screen={screen} onChange={go} badges={{ ride: !!(wo.player || race.session || ride.state !== 'idle'), race: !!(onlineRace && onlineRace.startAt > Date.now()) }} />

      <main className="screens">
        {/* ---------- Rouler ---------- */}
        <section className="screen ride-screen" hidden={screen !== 'ride'} aria-label="Rouler">
          <SupportBanner />
          <div className="ride-layout">
            <div className="ride-main">
              {road.mode !== 'route' && (
                <section className="card world-hint">
                  <div>
                    <strong>Vue 3D</strong>
                    <div className="muted small">La route en 3D s’affiche en mode « Parcours » (la pente suit le profil).</div>
                  </div>
                  <button className="btn small primary" onClick={() => setModeRequest((r) => ({ mode: 'route', n: (r?.n ?? 0) + 1 }))}>Passer en Parcours</button>
                </section>
              )}
              {road.mode === 'route' && !vitrine && (
                <section className="card world-card">
                  <ErrorBoundary name="Vue 3D">
                    <World3D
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
                      }}
                    />
                  </ErrorBoundary>
                </section>
              )}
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
                  <button className="link" onClick={() => go('routes')}>Changer de route</button>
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
                onStop={() => (wo.player ? wo.stop() : rideControls.stop())}
                onDiscard={ride.discard} onRestore={ride.restoreInterrupted} onFinishInterrupted={ride.finishInterrupted} />
              {wo.player && workoutCard}
              {race.session && raceCard}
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
        </section>

        {/* ---------- Accueil ---------- */}
        <section className="screen" hidden={screen !== 'home'} aria-label="Accueil">
          <Home name={online.profile.name} color={online.profile.color} xp={game.xp} slices={game.slices} unlocked={game.unlocked}
            rideActive={ride.state !== 'idle' || !!wo.player || !!race.session} connected={connected}
            onEntry={(e) => { if (e === 'solo') go('solo'); else { setOnlineKind(e); go('online'); } }} onRide={() => go('ride')} onGarage={() => go('garage')} onVitrine={startVitrine} />
        </section>

        {/* ---------- Solo ---------- */}
        <section className="screen mode-screen" hidden={screen !== 'solo'} aria-label="Solo">
          <div className="mode-head"><button className="btn ghost back" onClick={() => go('home')}>‹ Accueil</button><h2 className="screen-title">Solo</h2><p className="muted">Que veux-tu faire ?</p></div>
          <ModeTiles items={SOLO} onPick={(id) => go(id)} kind="solo" />
        </section>

        {/* ---------- Balade : choisir sa route ---------- */}
        <section className="screen mode-screen" hidden={screen !== 'routes'} aria-label="Balade">
          <div className="mode-head"><button className="btn ghost back" onClick={() => go('solo')}>‹ Solo</button><h2 className="screen-title">Balade</h2><p className="muted">Choisis ta route, puis roule.</p></div>
          <ErrorBoundary name="Parcours">
            <RoutePicker routes={routes.all} selectedId={routes.selected.id} locked={ride.state !== 'idle'}
              onSelect={(id) => {
                routes.select(id);
                ride.resetDistance();
                setModeRequest((r) => ({ mode: 'route', n: (r?.n ?? 0) + 1 }));
                go('ride');
              }}
              onImport={routes.importGpx} onRemove={routes.remove} />
          </ErrorBoundary>
        </section>

        {/* ---------- Entraînement ---------- */}
        <section className="screen mode-screen" hidden={screen !== 'workouts'} aria-label="Entraînement">
          <div className="mode-head"><button className="btn ghost back" onClick={() => go('solo')}>‹ Solo</button><h2 className="screen-title">Entraînement</h2><p className="muted">Une séance guidée : le trainer tient les watts pour toi.</p></div>
          {wo.player ? (
            <section className="card">
              <p>Séance « {wo.player.workout.name} » en cours.</p>
              <button className="btn primary" onClick={() => go('ride')}>Revenir à la séance</button>
            </section>
          ) : workoutCard}
        </section>

        {/* ---------- Course ---------- */}
        <section className="screen mode-screen" hidden={screen !== 'race'} aria-label="Course">
          <div className="mode-head"><button className="btn ghost back" onClick={() => go('solo')}>‹ Solo</button><h2 className="screen-title">Course</h2><p className="muted">Contre des cyclistes virtuels, ou une course de groupe en ligne.</p></div>
          <div>
            {race.session ? (
              <section className="card">
                <p>{race.session.name} : course en cours.</p>
                <button className="btn primary" onClick={() => go('ride')}>Revenir à la course</button>
              </section>
            ) : raceCard}
          </div>
        </section>

        {/* ---------- En ligne : salon ---------- */}
        <section className="screen mode-screen" hidden={screen !== 'online'} aria-label={onlineKind === 'world' ? 'Monde libre' : 'Salon privé'}>
          <div className="mode-head"><button className="btn ghost back" onClick={() => go('home')}>‹ Accueil</button>
            <h2 className="screen-title">{onlineKind === 'world' ? 'Monde libre' : 'Salon privé'}</h2>
            <p className="muted">{onlineKind === 'world' ? 'Tous les cyclistes en ligne roulent ensemble sur la même route.' : 'Crée un salon et partage le code, ou rejoins celui d’un ami.'}</p></div>
          <div>
            <ErrorBoundary name="En ligne">
              <OnlineCard profile={online.profile} onProfile={online.setProfile} session={online.session} status={online.status} riders={online.riders}
                routeId={routes.selected.id} routeName={routes.selected.name} routeShareable={routes.selected.source !== 'gpx'}
                routeMode={road.mode === 'route'} myDistanceM={ride.live.distanceM} routeLengthM={routeLength(ride.route)}
                onJoin={online.join} onLeave={online.leave} variant={onlineKind}
                groupStart={groupStart ? { startAt: groupStart.startAt, by: groupStart.by } : null} now={now}
                onStartTogether={() => online.announceRace(0, Date.now() + 15_000, 'Sortie de groupe')} />
            </ErrorBoundary>
          </div>
        </section>

        {/* ---------- Garage ---------- */}
        <section className="screen" hidden={screen !== 'garage'} aria-label="Garage">
          <h2 className="screen-title">Garage</h2>
          <ErrorBoundary name="Garage">
            <Garage profile={online.profile} onProfile={online.setProfile} look={look} onLook={setLook} active={screen === 'garage'}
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
            </div>
          </div>
          <div className="two-col">
            <ErrorBoundary name="Mes sorties">
              <RidesCard rides={ride.rides} finished={ride.finished} onUpdate={ride.updateRide} onDelete={ride.deleteRide}
                onCloseSummary={ride.closeSummary} onUploaded={() => game.unlock('strava')} onLog={s.appLog} />
            </ErrorBoundary>
            <GamePanel xp={game.xp} slices={game.slices} unlocked={game.unlocked} onReset={game.reset} />
          </div>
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
      {vitrine && (
        <ErrorBoundary name="Vitrine">
          <Vitrine
            quality={quality}
            route={ride.route}
            state={{ distanceM: ride.live.distanceM, speedMs: ride.live.speedMs, cadenceRpm: trainerStale ? undefined : m.cadenceRpm, powerW: trainerStale ? undefined : m.powerW, ftpW: wo.ftp, color: online.profile.color, look, others: vitrineCompanions }}
            hud={{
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
              go('ride');
            }}
          />
        </ErrorBoundary>
      )}
      {showSettings && (
        <Settings profile={online.profile} onProfile={online.setProfile} weightKg={ride.weightKg} onWeight={ride.setWeight}
          ftp={wo.ftp} onFtp={wo.setFtp} quality={quality} onQuality={(q) => { setQualityState(q); saveQuality(q); }}
          onOnboarding={() => { setShowSettings(false); setShowOnboarding(true); }} onClose={() => setShowSettings(false)} />
      )}
      {showOnboarding && (
        <Onboarding name={online.profile.name} weightKg={ride.weightKg} ftp={wo.ftp} hasBluetooth={hasBt} isIOS={isIOS()}
          onProfile={(n, w, f) => { online.setProfile({ name: n }); ride.setWeight(w); wo.setFtp(f); }}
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
