import { useEffect, useState } from 'react';
import { ControlPanel } from './components/ControlPanel';
import { DeviceCard } from './components/DeviceCard';
import { GamePanel, Toast } from './components/GamePanel';
import { Diagnostics } from './components/Diagnostics';
import { LiveChart } from './components/LiveChart';
import { Logo } from './components/Logo';
import { MetricTile } from './components/MetricTile';
import { SupportBanner } from './components/SupportBanner';
import { useSensors } from './hooks/useSensors';
import { useGame } from './game/useGame';
import { levelFor } from './game/achievements';
import type { Target } from './ble/types';

const STALE_MS = 3000;

export default function App() {
  const s = useSensors();
  const now = useNow(500);
  const [target, setTarget] = useState<Target>({ kind: 'free' });
  const hasBt = 'bluetooth' in navigator && window.isSecureContext;
  const m = s.metrics;
  const trainerStale = !m.trainerAt || now - m.trainerAt > STALE_MS;
  const hrStale = m.hrAt ? now - m.hrAt > STALE_MS : trainerStale;
  const avg3 = average(s.history.current.filter((x) => now - x.t <= 3000).map((x) => x.powerW));
  const caps = s.trainer?.capabilities;
  const connected = s.trainerState === 'connected';
  const game = useGame({
    trainerState: s.trainerState,
    source: caps?.source,
    hrState: s.hrState,
    metrics: m,
    metricsAt: m.trainerAt,
    target,
  });

  return (
    <div className="app">
      <header className="topbar">
        <Logo />
        <div>
          <h1>BikeCake</h1>
          <p className="tagline">Pédale, gagne ta part.</p>
        </div>
        <span className="phase">Niv. {levelFor(game.xp).index} · {game.xp} XP</span>
      </header>

      <SupportBanner />

      <main className="grid">
        <div className="col">
        <div className="devices">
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
        </div>
        <ControlPanel trainer={s.trainer} capabilities={caps} enabled={connected} onTargetChange={setTarget} onResult={game.onCommand} />
        </div>

        <div className="col">
        <section className="metrics" aria-live="off">
          <MetricTile big label="Puissance" value={m.powerW} unit="W" accent="var(--sun)" stale={trainerStale}
            hint={avg3 !== undefined && !trainerStale ? `moy. 3 s : ${Math.round(avg3)} W` : undefined} />
          <MetricTile label="Cadence" value={m.cadenceRpm} unit="rpm" accent="var(--mint)" stale={trainerStale}
            hint={caps?.features && !caps.features.machine.cadence && m.cadenceRpm === undefined ? 'non fournie par ce trainer' : undefined} />
          <MetricTile label="Vitesse" value={m.speedKmh} unit="km/h" decimals={1} accent="var(--sky)" stale={trainerStale}
            hint={m.distanceM !== undefined && !trainerStale ? `${(m.distanceM / 1000).toFixed(2)} km` : undefined} />
          <MetricTile label="Cardio" value={m.heartRateBpm} unit="bpm" accent="var(--coral)" stale={hrStale} />
        </section>

        <section className="card chart-card">
          <header>
            <h2>2 dernières minutes</h2>
            <span className="legend"><i className="sw sw-sun" /> puissance <i className="sw sw-coral" /> cardio</span>
          </header>
          <LiveChart history={s.history} targetW={target.kind === 'erg' ? target.watts : undefined} />
        </section>
        <GamePanel xp={game.xp} slices={game.slices} unlocked={game.unlocked} onReset={game.reset} />
        </div>

        <Diagnostics logs={s.logs} trainer={s.trainer} onClear={s.clearLogs} onCopied={() => game.unlock('mechanic')} />
      </main>
      <Toast item={game.toasts[0]} onDone={game.dismissToast} />
    </div>
  );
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
