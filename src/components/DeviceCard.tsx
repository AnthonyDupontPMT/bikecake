import type { ConnState, DeviceInfo } from '../ble/types';

const STATE_LABEL: Record<ConnState, string> = {
  disconnected: 'Non connecté',
  connecting: 'Connexion…',
  connected: 'Connecté',
  reconnecting: 'Reconnexion…',
};

interface Props {
  title: string;
  state: ConnState;
  info?: DeviceInfo | null;
  detail?: string;
  onConnect: () => void;
  onDisconnect: () => void;
  connectLabel: string;
  extra?: React.ReactNode;
  disabled?: boolean;
  error?: string | null;
  hint?: React.ReactNode;
  errorHint?: React.ReactNode;
}

export function DeviceCard({ title, state, info, detail, onConnect, onDisconnect, connectLabel, extra, disabled, error, errorHint, hint }: Props) {
  const active = state !== 'disconnected';
  return (
    <section className="card device">
      <header>
        <h2>{title}</h2>
        <span className={`dot dot-${state}`} aria-hidden="true" />
        <span className="state">{STATE_LABEL[state]}</span>
      </header>
      {active && info ? (
        <div className="device-name">
          <strong>{info.name}</strong>
          {(info.manufacturer || info.model) && (
            <span className="muted"> · {[info.manufacturer, info.model].filter(Boolean).join(' ')}</span>
          )}
          {info.batteryPct !== undefined && <span className="muted"> · batterie {info.batteryPct} %</span>}
          {detail && <div className="muted small">{detail}</div>}
        </div>
      ) : (
        <p className="muted small">Aucun appareil.</p>
      )}
      {error && !active && (
        <div className="error" role="alert">
          <strong>La recherche a échoué.</strong> {error}
          {errorHint && <div className="small">{errorHint}</div>}
        </div>
      )}
      {hint && !error && !active && <div className="hint">{hint}</div>}
      <div className="row">
        {active ? (
          <button className="btn ghost" onClick={onDisconnect}>Déconnecter</button>
        ) : (
          <button className="btn primary" onClick={onConnect} disabled={disabled}>{connectLabel}</button>
        )}
        {!active && extra}
      </div>
    </section>
  );
}
