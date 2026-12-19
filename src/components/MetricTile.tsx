interface Props {
  label: string;
  value?: number;
  unit: string;
  decimals?: number;
  accent: string;
  stale?: boolean;
  hint?: string;
  big?: boolean;
}

export function MetricTile({ label, value, unit, decimals = 0, accent, stale, hint, big }: Props) {
  const shown = value === undefined || stale ? '—' : value.toFixed(decimals);
  return (
    <div className={`tile${big ? ' tile-big' : ''}${stale ? ' tile-stale' : ''}`} style={{ '--accent': accent } as React.CSSProperties}>
      <div className="tile-label">{label}</div>
      <div className="tile-value">
        <span className="num">{shown}</span>
        <span className="unit">{unit}</span>
      </div>
      {hint && <div className="tile-hint">{hint}</div>}
    </div>
  );
}
