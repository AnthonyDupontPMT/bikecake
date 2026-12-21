import { useCallback, useEffect, useRef, useState } from 'react';
import { BleHeartRate } from '../ble/bleHeartRate';
import { ZwiftClick } from '../ble/zwiftClick';
import { BleTrainer, isCancel } from '../ble/bleTrainer';
import { errMsg } from '../ble/bleSensor';
import { DemoTrainer } from '../ble/demoTrainer';
import { PhoneTrainer } from '../sensor/phoneTrainer';
import type { LinkKey } from '../sensor/link';
import type { ConnState, DeviceInfo, LogEntry, Metrics, Trainer } from '../ble/types';

const MAX_LOGS = 300;
const LAST_TRAINER = 'bikecake.lastTrainer.v1';
export const HISTORY_SECONDS = 120;

export interface Sample { t: number; powerW?: number; heartRateBpm?: number }
export type LiveMetrics = Metrics & { trainerAt?: number; hrAt?: number };

export function useSensors() {
  const [trainer, setTrainer] = useState<Trainer | null>(null);
  const [trainerState, setTrainerState] = useState<ConnState>('disconnected');
  const [hrm, setHrm] = useState<BleHeartRate | null>(null);
  const [hrState, setHrState] = useState<ConnState>('disconnected');
  const [hrInfo, setHrInfo] = useState<DeviceInfo | null>(null);
  const [click, setClick] = useState<ZwiftClick | null>(null);
  const [clickState, setClickState] = useState<ConnState>('disconnected');
  const [clickInfo, setClickInfo] = useState<{ info: DeviceInfo; version: string | null } | null>(null);
  const [clickError, setClickError] = useState<string | null>(null);
  const [clickPresses, setClickPresses] = useState(0);
  const [metrics, setMetrics] = useState<LiveMetrics>({});
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [trainerError, setTrainerError] = useState<string | null>(null);
  const [hrError, setHrError] = useState<string | null>(null);
  const [trainerHint, setTrainerHint] = useState(false);
  const history = useRef<Sample[]>([]);
  const [known, setKnown] = useState<BluetoothDevice | null>(null);
  const hrmConnected = useRef(false);

  const addLog = useCallback((l: LogEntry) => {
    setLogs((prev) => [...prev.slice(-(MAX_LOGS - 1)), l]);
  }, []);
  const appLog = useCallback(
    (level: LogEntry['level'], msg: string) => addLog({ t: Date.now(), level, source: 'app', msg }),
    [addLog],
  );

  const pushSample = (m: Metrics) => {
    const now = Date.now();
    const h = history.current;
    const last = h[h.length - 1];
    if (last && now - last.t < 200) Object.assign(last, m);
    else h.push({ t: now, ...m });
    while (h.length && now - h[0].t > HISTORY_SECONDS * 1000) h.shift();
  };

  const attachTrainer = useCallback(
    async (t: Trainer) => {
      await trainer?.disconnect();
      setTrainer(t);
      t.on('log', addLog);
      t.on('state', setTrainerState);
      t.on('metrics', (m) => {
        const fromTrainer: Metrics = { ...m };
        // La ceinture cardio, si connectée, a priorité sur la FC relayée par le trainer.
        if (hrmConnected.current) delete fromTrainer.heartRateBpm;
        pushSample({ powerW: m.powerW, ...(fromTrainer.heartRateBpm ? { heartRateBpm: fromTrainer.heartRateBpm } : {}) });
        setMetrics((prev) => ({ ...prev, ...stripUndefined(fromTrainer), trainerAt: Date.now() }));
      });
      try {
        await t.connect();
      } catch {
        /* déjà journalisé */
      }
    },
    [trainer, addLog],
  );

  const connectTrainer = useCallback(
    async (acceptAll = false) => {
      setTrainerError(null);
      setTrainerHint(false);
      // Pas d'await avant requestDevice : le navigateur exige qu'il parte directement du toucher.
      const search = BleTrainer.request({
        acceptAll,
        onRetry: (err) => appLog('warn', `Recherche refusée (${errMsg(err)}) ; nouvel essai avec des filtres simplifiés.`),
      });
      appLog('info', acceptAll ? 'Recherche de tous les appareils Bluetooth…' : 'Recherche du trainer…');
      let found: BleTrainer;
      try {
        found = await search;
      } catch (err) {
        if (isCancel(err)) {
          appLog('info', 'Recherche annulée.');
          if (!acceptAll) setTrainerHint(true);
          return;
        }
        const msg = `${errMsg(err)}${frameHint(err)}`;
        appLog('error', `Recherche du trainer : ${msg}`);
        setTrainerError(msg);
        return;
      }
      await attachTrainer(found);
    },
    [attachTrainer, appLog],
  );

  // Trainer déjà autorisé : reconnexion sans repasser par la liste (si le navigateur le permet).
  useEffect(() => {
    const bt = (navigator as Navigator & { bluetooth?: Bluetooth & { getDevices?: () => Promise<BluetoothDevice[]> } }).bluetooth;
    let last: string | null = null;
    try {
      last = localStorage.getItem(LAST_TRAINER);
    } catch {
      /* indisponible */
    }
    if (!bt?.getDevices || !last) return;
    bt.getDevices().then((list) => setKnown(list.find((d) => d.name === last) ?? null)).catch(() => undefined);
  }, []);

  const reconnectKnown = useCallback(async () => {
    if (known) await attachTrainer(new BleTrainer(known, 'trainer'));
  }, [known, attachTrainer]);

  useEffect(() => {
    if (trainerState !== 'connected' || !trainer || trainer.capabilities.source === 'demo') return;
    try {
      localStorage.setItem(LAST_TRAINER, trainer.info.name);
    } catch {
      /* indisponible */
    }
  }, [trainerState, trainer]);

  const startDemo = useCallback(() => attachTrainer(new DemoTrainer()), [attachTrainer]);
  /** Sans trainer : un téléphone sur la cuisse donne la cadence (puissance estimée). */
  const startPhone = useCallback((key: LinkKey, weightKg?: number) => {
    const t = new PhoneTrainer(key, weightKg);
    void attachTrainer(t);
    return t;
  }, [attachTrainer]);

  const disconnectTrainer = useCallback(async () => {
    await trainer?.disconnect();
    setTrainer(null);
    setMetrics((m) => ({ heartRateBpm: m.heartRateBpm, hrAt: m.hrAt }));
  }, [trainer]);

  const connectHrm = useCallback(async () => {
    setHrError(null);
    try {
      const h = await BleHeartRate.request();
      await hrm?.disconnect();
      setHrm(h);
      h.on('log', addLog);
      h.on('state', (s) => {
        hrmConnected.current = s === 'connected';
        setHrState(s);
        setHrInfo({ ...h.info });
      });
      h.on('metrics', (m) => {
        pushSample({ heartRateBpm: m.heartRateBpm });
        setMetrics((prev) => ({ ...prev, heartRateBpm: m.heartRateBpm, hrAt: Date.now() }));
      });
      await h.connect();
    } catch (err) {
      if (isCancel(err)) return;
      const msg = `${errMsg(err)}${frameHint(err)}`;
      appLog('error', `Cardio : ${msg}`);
      setHrError(msg);
    }
  }, [hrm, addLog, appLog]);

  /** Zwift Click : chaque appui sur + / − agit comme les touches + / - (vitesses virtuelles). */
  const connectClick = useCallback(async (acceptAll = false) => {
    setClickError(null);
    try {
      const c = await ZwiftClick.request({ acceptAll });
      await click?.disconnect();
      setClick(c);
      c.on('log', addLog);
      c.on('state', (st) => {
        setClickState(st);
        setClickInfo({ info: { ...c.info }, version: c.version });
      });
      c.onUpdate = () => setClickInfo({ info: { ...c.info }, version: c.version });
      c.onShift = (dir) => {
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: dir > 0 ? '+' : '-', bubbles: true }));
        setClickPresses((n) => n + 1);
        setClickInfo({ info: { ...c.info }, version: c.version });
      };
      // Flèches et boutons : naviguer dans l'app comme au clavier (A = valider, B = retour, Y = menu, Z = vue)
      c.onNav = (nb) => {
        const key = { left: 'ArrowLeft', up: 'ArrowUp', right: 'ArrowRight', down: 'ArrowDown', a: 'Enter', b: 'Escape', y: 'm', z: 'v' }[nb];
        (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
        setClickPresses((n) => n + 1);
      };
      await c.connect();
      setClickInfo({ info: { ...c.info }, version: c.version });
    } catch (err) {
      if (isCancel(err)) return;
      const msg = `${errMsg(err)}${frameHint(err)}`;
      appLog('error', `Zwift Click : ${msg}`);
      setClickError(msg);
    }
  }, [click, addLog, appLog]);

  const disconnectClick = useCallback(async () => {
    await click?.disconnect();
    setClick(null);
    setClickInfo(null);
  }, [click]);

  const disconnectHrm = useCallback(async () => {
    await hrm?.disconnect();
    hrmConnected.current = false;
    setHrm(null);
    setHrInfo(null);
  }, [hrm]);

  // Garde l'écran allumé pendant la sortie (si le navigateur le permet).
  useEffect(() => {
    if (trainerState !== 'connected' || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | undefined;
    const acquire = () =>
      navigator.wakeLock.request('screen').then((l) => (lock = l)).catch(() => undefined);
    void acquire();
    const onVisible = () => document.visibilityState === 'visible' && void acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release();
    };
  }, [trainerState]);

  return {
    trainer,
    trainerState,
    hrState,
    hrInfo,
    trainerError,
    trainerHint,
    hrError,
    metrics,
    logs,
    history,
    appLog,
    connectTrainer,
    startDemo,
    startPhone,
    disconnectTrainer,
    connectHrm,
    disconnectHrm,
    clearLogs: () => setLogs([]),
    knownTrainer: known?.name ?? null,
    clickState,
    clickInfo,
    clickError,
    clickPresses,
    connectClick,
    disconnectClick,
    reconnectKnown,
  };
}

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}


/** Dans une page intégrée (iframe) sans permission « bluetooth », le navigateur refuse tout. */
function frameHint(err: unknown): string {
  const framed = window.self !== window.top;
  return framed && err instanceof DOMException && err.name === 'SecurityError'
    ? ' — la page est intégrée dans un cadre qui bloque le Bluetooth ; ouvrez-la directement (HTTPS ou localhost).'
    : '';
}
