import { useEffect, useRef } from 'react';
import { HISTORY_SECONDS, type Sample } from '../hooks/useSensors';

/** Tracé des 2 dernières minutes : puissance (aire) et fréquence cardiaque (ligne). */
export function LiveChart({ history, targetW }: { history: React.MutableRefObject<Sample[]>; targetW?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const targetRef = useRef(targetW);
  targetRef.current = targetW;

  useEffect(() => {
    let raf = 0;
    const css = getComputedStyle(document.documentElement);
    const sun = css.getPropertyValue('--sun').trim() || '#ffb347';
    const coral = css.getPropertyValue('--coral').trim() || '#ff6b6b';
    const grid = 'rgba(255,255,255,0.07)';

    const draw = () => {
      raf = requestAnimationFrame(draw);
      const c = canvas.current;
      if (!c) return;
      const dpr = window.devicePixelRatio || 1;
      const w = c.clientWidth;
      const h = c.clientHeight;
      if (c.width !== w * dpr || c.height !== h * dpr) {
        c.width = w * dpr;
        c.height = h * dpr;
      }
      const ctx = c.getContext('2d')!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const data = history.current;
      const now = Date.now();
      const maxP = Math.max(300, targetRef.current ?? 0, ...data.map((s) => s.powerW ?? 0)) * 1.1;
      const x = (t: number) => w - ((now - t) / (HISTORY_SECONDS * 1000)) * w;
      const yP = (p: number) => h - (p / maxP) * h;

      ctx.strokeStyle = grid;
      ctx.lineWidth = 1;
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.font = '11px system-ui, sans-serif';
      for (let p = 100; p < maxP; p += 100) {
        ctx.beginPath();
        ctx.moveTo(0, yP(p));
        ctx.lineTo(w, yP(p));
        ctx.stroke();
        ctx.fillText(`${p} W`, 4, yP(p) - 3);
      }

      const pts = data.filter((s) => s.powerW !== undefined);
      if (pts.length > 1) {
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, sun + 'cc');
        grad.addColorStop(1, sun + '10');
        ctx.beginPath();
        ctx.moveTo(x(pts[0].t), h);
        for (const s of pts) ctx.lineTo(x(s.t), yP(s.powerW!));
        ctx.lineTo(x(pts[pts.length - 1].t), h);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
      }

      if (targetRef.current) {
        ctx.setLineDash([6, 5]);
        ctx.strokeStyle = '#ffffffaa';
        ctx.beginPath();
        ctx.moveTo(0, yP(targetRef.current));
        ctx.lineTo(w, yP(targetRef.current));
        ctx.stroke();
        ctx.setLineDash([]);
      }

      const hr = data.filter((s) => s.heartRateBpm);
      if (hr.length > 1) {
        const yH = (b: number) => h - ((b - 40) / 170) * h;
        ctx.strokeStyle = coral;
        ctx.lineWidth = 2;
        ctx.beginPath();
        hr.forEach((s, i) => (i ? ctx.lineTo(x(s.t), yH(s.heartRateBpm!)) : ctx.moveTo(x(s.t), yH(s.heartRateBpm!))));
        ctx.stroke();
      }
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [history]);

  return <canvas ref={canvas} className="chart" aria-label="Graphique de puissance et de fréquence cardiaque" />;
}
