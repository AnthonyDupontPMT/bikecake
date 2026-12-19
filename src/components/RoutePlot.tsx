import { climbPerLap, elevationAt, positionOnLoop, routeLength, type Route } from '../ride/route';

/** Profil 2D du parcours, avec la position du cycliste. */
export function RoutePlot({ route, distanceM, gradePct }: { route: Route; distanceM: number; gradePct: number }) {
  const W = 600;
  const H = 120;
  const len = routeLength(route);
  const els = route.points.map((p) => p[1]);
  const lo = Math.min(...els) - 10;
  const hi = Math.max(...els) + 10;
  const x = (d: number) => (d / len) * W;
  const y = (e: number) => H - ((e - lo) / (hi - lo)) * H;
  const step = Math.max(1, Math.ceil(route.points.length / 600));
  const line = route.points.filter((_, i, a) => i % step === 0 || i === a.length - 1).map(([d, e]) => `${x(d).toFixed(1)},${y(e).toFixed(1)}`).join(' ');
  const pos = positionOnLoop(route, distanceM);
  const px = x(pos);
  const py = y(elevationAt(route, distanceM));
  return (
    <div className="route">
      <div className="route-head">
        <strong>{route.name}</strong>
        <span className="muted small">
          {(len / 1000).toFixed(1)} km · +{Math.round(climbPerLap(route))} m par tour · tour {Math.floor(distanceM / len) + 1} · {(pos / 1000).toFixed(2)} km
        </span>
        <span className={`grade-chip${gradePct >= 4 ? ' steep' : ''}`}>{gradePct > 0 ? '+' : ''}{gradePct.toFixed(1)}&nbsp;%</span>
      </div>
      <div className="route-plot">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="route-svg" role="img" aria-label={`Profil du parcours ${route.name}`}>
        <defs>
          <linearGradient id="routeFill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--berry)" stopOpacity=".55" />
            <stop offset="1" stopColor="var(--berry)" stopOpacity=".05" />
          </linearGradient>
        </defs>
        {(route.segments ?? []).map((sg) => (
          <rect key={sg.id} x={x(sg.startM)} y={0} width={x(sg.endM) - x(sg.startM)} height={H} fill="var(--sun)" opacity=".12" />
        ))}
        <polygon points={`0,${H} ${line} ${W},${H}`} fill="url(#routeFill)" />
        <polyline points={line} fill="none" stroke="var(--cream)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <line x1={px} x2={px} y1={0} y2={H} stroke="#fff6" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="route-dot" style={{ left: `${(px / W) * 100}%`, top: `${(py / H) * 100}%` }} aria-hidden="true" />
      </div>
    </div>
  );
}
