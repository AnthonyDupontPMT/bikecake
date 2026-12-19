import { useCallback, useEffect, useRef, useState } from 'react';
import { BleHeartRate } from '../ble/bleHeartRate';
import { BleTrainer } from '../ble/bleTrainer';
import { errMsg } from '../ble/bleSensor';
import { DemoTrainer } from '../ble/demoTrainer';
import type { ConnState, DeviceInfo, LogEntry, Metrics, Trainer } from '../ble/types';

const MAX_LOGS = 300;
export const HISTORY_SECONDS = 120;

export interface Sample { t: number; powerW?: number; heartRateBpm?: number }
export type LiveMetrics = Metrics & { trainerAt?: number; hrAt?: number };

export function useSensors() {
  const [trainer, setTrainer] = useState<Trainer | null>(null);
  const [trainerState, setTrainerState] = useState<ConnState>('disconnected');
  const [hrm, setHrm] = useState<BleHeartRate | null>(null);
  const [hrState, setHrState] = useState<ConnState>('disconnected');
  const [hrInfo, setHrInfo] = useState<DeviceInfo | null>(null);
  const [metrics, setMetrics] = useState<LiveMetrics>({});
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const history = useRef<Sample[]>([]);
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
      try {
        await attachTrainer(await BleTrainer.request({ acceptAll }));
      } catch (err) {
        if (isUserCancel(err)) return;
        appLog('error', `Recherche du trainer : ${errMsg(err)}${frameHint(err)}`);
      }
    },
    [attachTrainer, appLog],
  );

  const startDemo = useCallback(() => attachTrainer(new DemoTrainer()), [attachTrainer]);

  const disconnectTrainer = useCallback(async () => {
    await trainer?.disconnect();
    setTrainer(null);
    setMetrics((m) => ({ heartRateBpm: m.heartRateBpm, hrAt: m.hrAt }));
  }, [trainer]);

  const connectHrm = useCallback(async () => {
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
      if (isUserCancel(err)) return;
      appLog('error', `Cardio : ${errMsg(err)}${frameHint(err)}`);
    }
  }, [hrm, addLog, appLog]);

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
    metrics,
    logs,
    history,
    appLog,
    connectTrainer,
    startDemo,
    disconnectTrainer,
    connectHrm,
    disconnectHrm,
    clearLogs: () => setLogs([]),
  };
}

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

function isUserCancel(err: unknown): boolean {
  // Chrome : NotFoundError « User cancelled the requestDevice() chooser ».
  return err instanceof DOMException && err.name === 'NotFoundError' && /cancel/i.test(err.message);
}

/** Dans une page intégrée (iframe) sans permission « bluetooth », le navigateur refuse tout. */
function frameHint(err: unknown): string {
  const framed = window.self !== window.top;
  return framed && err instanceof DOMException && err.name === 'SecurityError'
    ? ' — la page est intégrée dans un cadre qui bloque le Bluetooth ; ouvrez-la directement (HTTPS ou localhost).'
    : '';
}
