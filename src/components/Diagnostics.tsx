import { useState } from 'react';
import { describeWorld3D, getWorld3DState, probeWebGL } from '../world/status';
import type { LogEntry, Trainer } from '../ble/types';

/** Journal et capacités du trainer : de quoi comprendre un D100 qui se comporte mal. */
export function Diagnostics({ logs, trainer, onClear, onCopied }: { logs: LogEntry[]; trainer: Trainer | null; onClear: () => void; onCopied?: () => void }) {
  const [copied, setCopied] = useState(false);
  const caps = trainer?.capabilities;
  const info = trainer?.info;

  const report = () =>
    [
      `BikeCake — diagnostic ${new Date().toISOString()}`,
      `Version : ${__APP_VERSION__}`,
      `Navigateur : ${navigator.userAgent}`,
      `3D : ${describeWorld3D(getWorld3DState(), probeWebGL())}`,
      info && `Appareil : ${JSON.stringify(info)}`,
      caps && `Capacités : ${JSON.stringify({ ...caps, features: caps.features && { machine: caps.features.machine, target: caps.features.target } })}`,
      '',
      ...logs.map((l) => `${new Date(l.t).toISOString().slice(11, 23)} [${l.source}] ${l.level.toUpperCase()} ${l.msg}`),
    ]
      .filter((x) => typeof x === 'string')
      .join('\n');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(report());
      setCopied(true);
      onCopied?.();
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* presse-papiers refusé */
    }
  };

  return (
    <details className="card diag">
      <summary>
        <h2>Avancé : diagnostic</h2>
        <span className="muted small">{logs.length} événements</span>
      </summary>
      <p className="muted small">Version {__APP_VERSION__}</p>
      {caps && (
        <dl className="caps">
          <dt>Profil</dt><dd>{caps.source === 'ftms' ? 'FTMS (contrôle complet)' : caps.source === 'cps' ? 'Cycling Power (lecture seule)' : caps.source === 'phone' ? 'Téléphone capteur (cadence, puissance estimée)' : 'Démo'}</dd>
          <dt>ERG</dt><dd>{caps.erg ? 'oui' : 'non'}{caps.powerRange && ` · ${caps.powerRange.min}–${caps.powerRange.max} W`}</dd>
          <dt>Pente</dt><dd>{caps.sim ? 'oui' : 'non'}</dd>
          <dt>Résistance</dt><dd>{caps.resistance ? 'oui' : 'non'}{caps.resistanceRange && ` · ${caps.resistanceRange.min}–${caps.resistanceRange.max}`}</dd>
          {info?.firmware && <><dt>Firmware</dt><dd>{info.firmware}</dd></>}
          {caps.features && <><dt>Bits FTMS</dt><dd><code>0x{caps.features.rawMachine.toString(16)} / 0x{caps.features.rawTarget.toString(16)}</code></dd></>}
        </dl>
      )}
      <div className="row">
        <button className="btn ghost small" onClick={copy}>{copied ? 'Copié ✓' : 'Copier le rapport'}</button>
        <button className="btn ghost small" onClick={onClear}>Vider</button>
      </div>
      <ol className="log">
        {logs.length === 0 && <li className="muted">Rien pour l’instant.</li>}
        {[...logs].reverse().map((l, i) => (
          <li key={logs.length - i} className={`log-${l.level}`}>
            <time>{new Date(l.t).toLocaleTimeString('fr-FR')}</time>
            <span className="src">{l.source}</span>
            <span>{l.msg}</span>
          </li>
        ))}
      </ol>
    </details>
  );
}
