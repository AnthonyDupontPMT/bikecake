import { type ReactNode, useEffect, useRef, useState } from 'react';
import type { Route } from '../ride/route';
// La 3D fait partie du code principal (plus de morceau chargé à part) : Safari garde en mémoire un import raté
// jusqu'au rechargement de la page, et la 3D se prépare de toute façon dès l'ouverture de l'app.
import { createWorld, type World, type WorldState } from '../world/world3d';
import { reloadForModule } from '../lazyModule';
import { explainWorldError, probeWebGL, setWorld3DState } from '../world/status';
import { CAMERA_VIEWS, isCameraView, nextView, type CameraView } from '../world/cameras';

type Level = 'photo' | 'high' | 'low';
const LEVELS: Level[] = ['photo', 'high', 'low'];
function isTouchDevice() {
  return typeof navigator !== 'undefined' && (navigator.maxTouchPoints > 0 || /iPhone|iPad|Android/.test(navigator.userAgent));
}
/** Téléphone : écran tactile et petit côté de moins de 600 px. Sa mémoire graphique est comptée (iOS ferme l'onglet). */
function isPhone() {
  return isTouchDevice() && typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 600;
}

/** Développement : ?nofallback garde la qualité choisie même si la 3D rame (captures en rendu logiciel). */
const NO_FALLBACK = import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('nofallback');

const VIEW_KEY = 'bikecake.view.v1';
function loadView(): CameraView {
  try {
    const v = localStorage.getItem(VIEW_KEY);
    return isCameraView(v) ? v : 'chase';
  } catch {
    return 'chase';
  }
}

interface Hud {
  powerW?: number;
  speedKmh: number;
  gradePct: number;
  distanceKm: number;
  gear?: number;
  heartRateBpm?: number;
  targetW?: number | null;
  segment?: { name: string; elapsedS: number; remainingM: number; pbS?: number } | null;
  draft?: { leader: string; pct: number } | null;
  race?: { countdown?: number; position?: number; of: number; remainingKm: number } | null;
  /** Annonce du moment : dernier tour, dernier kilomètre, sprint… */
  alert?: string | null;
  /** Temps de la sortie (s), en vue de jeu. */
  elapsedS?: number;
  cadenceRpm?: number;
}

interface Props {
  route: Route;
  state: WorldState;
  hud: Hud;
  /** Qualité réglée ; « auto » passe en légère si la 3D rame. */
  quality: 'auto' | 'photo' | 'high' | 'low';
  /** Vue imposée au départ (la vitrine démarre en « Cinéma ») ; sinon la dernière choisie. */
  initialView?: CameraView;
  /** Vue de jeu : la 3D occupe tout l'écran, tableau de bord et commandes par-dessus. */
  game?: boolean;
  /** Ce qui s'ajoute au tableau de bord en vue de jeu (profil, cyclistes proches, séance…). */
  overlay?: ReactNode;
  /** Bouton « Menu » (vue de jeu) : ouvre le panneau de la sortie. */
  onMenu?: () => void;
  menuOpen?: boolean;
}

/** Vue 3D de la boucle, avec tableau de bord par-dessus et mode immersif (plein écran de l'app). */
export function World3D({ route, state, hud, quality, initialView, game, overlay, onMenu, menuOpen }: Props) {
  const [view, setViewState] = useState<CameraView>(() => initialView ?? loadView());
  const viewRef = useRef(view);
  viewRef.current = view;
  const changeView = (v: CameraView) => {
    setViewState(v);
    world.current?.setView(v);
    if (!initialView) try { localStorage.setItem(VIEW_KEY, v); } catch { /* stockage plein ou interdit */ }
  };
  // Niveau de départ : celui choisi ; « auto » = Photo sur ordinateur, Belle sur tablette et téléphone.
  // Auto et Photo descendent d'un cran après 8 s sous 24 i/s (Photo → Belle → Légère pour Auto).
  // Auto : Photo sur ordinateur, Belle sur tablette, Légère sur téléphone (vue de jeu plein écran)
  const start: Level = quality === 'auto' ? (isPhone() ? 'low' : isTouchDevice() ? 'high' : 'photo') : quality;
  const [stepsDown, setStepsDown] = useState(0);
  const floor: Level = quality === 'auto' ? 'low' : quality === 'photo' ? 'high' : start;
  const effective = LEVELS[Math.min(LEVELS.indexOf(start) + stepsDown, LEVELS.indexOf(floor))];
  const autoLow = effective !== start;
  useEffect(() => setStepsDown(0), [quality]);
  const slow = useRef(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const world = useRef<World | null>(null);
  const [progress, setProgress] = useState('Chargement de la 3D…');
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const lastLoss = useRef(0);
  const [immersive, setImmersive] = useState(false);
  const [fps, setFps] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const c = canvas.current;
    if (!c) return;
    const probe = probeWebGL();
    setFailed(null);
    setProgress('Chargement de la 3D…');
    setWorld3DState({ state: 'loading', step: 'chargement du module' });
    const fail = (err: unknown) => {
      if (cancelled) return;
      const msg = explainWorldError(err, probe);
      setFailed(msg);
      setWorld3DState({ state: 'error', message: msg });
    };
    if (!probe.webgl2) {
      fail(new Error('WebGL 2 absent'));
      return;
    }
    Promise.resolve()
      .then(() =>
        createWorld(c, route, () => stateRef.current, (m) => {
          if (cancelled) return;
          setProgress(m);
          if (m) setWorld3DState({ state: 'loading', step: m });
        }, { quality: effective, view: viewRef.current, adaptive: !NO_FALLBACK, onContextLost: () => {
          if (cancelled) return;
          // iOS a repris la carte graphique : nouvelle toile, nouvelle 3D (une fois par 20 s au plus)
          setProgress('La 3D repart…');
          setWorld3DState({ state: 'loading', step: 'contexte graphique perdu, reconstruction' });
          if (Date.now() - lastLoss.current > 20_000) {
            lastLoss.current = Date.now();
            setTimeout(() => setAttempt((n) => n + 1), 600);
          } else fail(new Error('contexte graphique perdu (mémoire insuffisante)'));
        } }),
      )
      .then((w) => {
        if (cancelled) return w.dispose();
        world.current = w;
        setWorld3DState({ state: 'ok', quality: effective, fps: 0 });
      })
      .catch(fail);
    return () => {
      cancelled = true;
      world.current?.dispose();
      world.current = null;
      setWorld3DState({ state: 'inactive' });
    };
  }, [route, effective, attempt]);

  // N'anime que lorsque la vue est à l'écran (économise la batterie de l'iPad).
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => world.current?.setActive(e.isIntersecting && !document.hidden));
    io.observe(el);
    const vis = () => world.current?.setActive(!document.hidden);
    document.addEventListener('visibilitychange', vis);
    const t = setInterval(() => {
      const f = world.current?.fps() ?? 0;
      setFps(f);
      if (world.current) setWorld3DState({ state: 'ok', quality: effective, fps: f });
      // 8 secondes sous 24 i/s, et on allège la scène d'un cran (si le réglage le permet)
      slow.current = f > 0 && f < 24 ? slow.current + 1 : 0;
      if (slow.current >= 8 && !NO_FALLBACK) {
        slow.current = 0;
        setStepsDown((n) => n + 1);
      }
    }, 1000);
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', vis);
      clearInterval(t);
    };
  }, [effective]);

  // Touche V : vue suivante
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.key === 'v' || e.key === 'V') && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement)) changeView(nextView(viewRef.current));
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!immersive) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setImmersive(false);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [immersive]);

  return (
    <div ref={box} className={`world${immersive ? ' immersive' : ''}${game ? ' game' : ''}${game && menuOpen ? ' menu-open' : ''}`}>
      <canvas key={`${route.id}-${effective}-${attempt}`} ref={canvas} className="world-canvas" aria-label="Vue 3D de la Boucle des Collines" />
      {(progress || failed) && (
        <div className={`world-msg${failed ? ' failed' : ''}`} role={failed ? 'alert' : undefined}>
          {failed ?? progress}
          {failed && (
            <button type="button" className="world-retry" onClick={() => reloadForModule() || setAttempt((n) => n + 1)}>
              Réessayer
            </button>
          )}
        </div>
      )}
      <div className="hud">
        <div className="hud-main">
          <span className="num">{hud.powerW !== undefined ? Math.round(hud.powerW) : '—'}</span><span className="unit">W</span>
          {hud.targetW ? <span className="hud-target">cible {hud.targetW} W</span> : null}
        </div>
        <div className="hud-row hud-stats">
          <span className="hud-speed"><b className="num">{hud.speedKmh.toFixed(1)}</b> km/h</span>
          <span className={`hud-grade${hud.gradePct >= 4 ? ' steep' : hud.gradePct <= -3 ? ' down' : ''}`}><b className="num">{hud.gradePct > 0 ? '+' : ''}{hud.gradePct.toFixed(1)}</b> %</span>
          <span className="hud-dist"><b className="num">{hud.distanceKm.toFixed(2)}</b> km</span>
          {game && hud.elapsedS !== undefined ? <span className="hud-time"><b className="num">{fmtS(hud.elapsedS)}</b></span> : null}
          {hud.heartRateBpm ? <span className="hud-opt"><b className="num">{hud.heartRateBpm}</b> bpm</span> : null}
          {game && hud.cadenceRpm ? <span className="hud-opt"><b className="num">{Math.round(hud.cadenceRpm)}</b> rpm</span> : null}
          {hud.gear && !game ? <span className="hud-opt">vitesse <b className="num">{hud.gear}</b></span> : null}
        </div>
        {hud.alert && <div key={hud.alert} className="hud-alert" role="status">{hud.alert}</div>}
        {hud.race && (
          <div className="hud-row hud-race">
            {hud.race.countdown !== undefined
              ? <span>Départ dans <b className="num">{hud.race.countdown}</b> s</span>
              : <><span><b className="num">{hud.race.position ?? '–'}</b>{hud.race.position === 1 ? 'er' : 'e'} / {hud.race.of}</span><span>reste <b className="num">{hud.race.remainingKm.toFixed(2)}</b> km</span></>}
          </div>
        )}
        {hud.draft && (
          <div className="hud-row hud-draft">
            <span>Dans la roue de <b>{hud.draft.leader}</b> · −{hud.draft.pct} % d’air</span>
          </div>
        )}
        {hud.segment && (
          <div className="hud-row hud-seg">
            <span>⏱ {hud.segment.name}</span>
            <span><b className="num">{fmtS(hud.segment.elapsedS)}</b></span>
            <span>reste <b className="num">{Math.round(hud.segment.remainingM)}</b> m</span>
            {hud.segment.pbS !== undefined && <span>record <b className="num">{fmtS(hud.segment.pbS)}</b></span>}
          </div>
        )}
      </div>
      {game && overlay}
      {(immersive || game) && (
        <div className="world-gears">
          <button className="btn gear-btn" aria-label="Vitesse plus facile" onClick={() => shiftKey('-')}>−</button>
          {game && hud.gear ? <span className="gear-now" aria-label={`Vitesse ${hud.gear}`}><b className="num">{hud.gear}</b><small>vitesse</small></span> : null}
          <button className="btn gear-btn" aria-label="Vitesse plus dure" onClick={() => shiftKey('+')}>+</button>
        </div>
      )}
      {autoLow && !progress && <div className="world-note">Qualité {effective === 'low' ? 'légère' : 'belle'} activée pour garder la 3D fluide (Réglages).</div>}
      <div className="world-tools">
        {game && onMenu && (
          <button className={`btn small menu-btn${menuOpen ? ' on' : ''}`} onClick={onMenu} aria-expanded={!!menuOpen} aria-label="Menu de la sortie" title="Menu (touche Échap)">
            ☰ <span className="view-lbl">Menu</span>
          </button>
        )}
        {fps > 0 && <span className="fps">{fps} i/s</span>}
        <button className="btn small view-btn" onClick={() => changeView(nextView(view))} aria-label={`Vue : ${viewLabel(view)}. Changer de vue`} title="Changer de vue (touche V)">
          🎥 <span className="view-lbl">{viewLabel(view)}</span>
        </button>
        {game
          ? canFullscreen() && <button className="btn small" onClick={() => toggleFullscreen()}>Plein écran</button>
          : <button className="btn small" onClick={() => setImmersive((v) => !v)}>{immersive ? 'Quitter l’immersion' : 'Immersion'}</button>}
      </div>
    </div>
  );
}

/** Plein écran du navigateur (ordinateur, Android ; pas sur iPhone). */
function canFullscreen() {
  return typeof document !== 'undefined' && !!document.fullscreenEnabled;
}
function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  else void document.documentElement.requestFullscreen().catch(() => undefined);
}

/** Même effet que les touches + / − (clavier, ou Zwift Click via BikeControl). */
function shiftKey(key: '+' | '-') {
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
}

function viewLabel(v: CameraView) {
  return CAMERA_VIEWS.find((x) => x.id === v)?.label ?? v;
}

function fmtS(s: number) {
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}
