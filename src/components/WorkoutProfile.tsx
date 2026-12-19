import { expand, totalDuration, zoneFor, type Workout } from '../workout/model';

/** Profil d'une séance : un trapèze par pas, coloré selon la zone ; trait de progression. */
export function WorkoutProfile({ workout, ftp, elapsedS, height = 70 }: { workout: Workout; ftp: number; elapsedS?: number; height?: number }) {
  const steps = expand(workout);
  const total = totalDuration(steps) || 1;
  const toPct = (v: number) => (workout.absolute ? (v / ftp) * 100 : v);
  const maxPct = Math.max(130, ...steps.flatMap((s) => (s.from === null ? [] : [toPct(s.from), toPct(s.to!)])));
  const W = 1000;
  const x = (t: number) => (t / total) * W;
  const y = (pct: number) => height - (pct / maxPct) * height;
  return (
    <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" className="wo-profile" role="img" aria-label={`Profil de ${workout.name}`}>
      {steps.map((s, i) => {
        const free = s.from === null;
        const a = free ? 40 : toPct(s.from!);
        const b = free ? 40 : toPct(s.to!);
        const color = free ? '#4b6070' : zoneFor((a + b) / 2).color;
        const x0 = x(s.startS);
        const x1 = x(s.startS + s.durationS);
        return <polygon key={i} points={`${x0},${height} ${x0},${y(a)} ${x1},${y(b)} ${x1},${height}`} fill={color} opacity={elapsedS !== undefined && s.startS + s.durationS <= elapsedS ? 0.45 : 0.9} />;
      })}
      <line x1={0} x2={W} y1={y(100)} y2={y(100)} stroke="#ffffff55" strokeDasharray="6 6" vectorEffect="non-scaling-stroke" />
      {elapsedS !== undefined && <line x1={x(elapsedS)} x2={x(elapsedS)} y1={0} y2={height} stroke="#fff" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}
