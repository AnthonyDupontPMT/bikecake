import type { WorldId } from '../ride/route';

/** Petites scènes illustrées des mondes (cartes de choix du monde). */
export function WorldArt({ world }: { world: WorldId | 'gpx' }) {
  switch (world) {
    case 'ville':
      return (
        <svg viewBox="0 0 200 110" aria-hidden="true">
          <rect width="200" height="110" fill="#f6c9a8" /><rect y="0" width="200" height="60" fill="#ffd9b8" />
          <circle cx="160" cy="30" r="12" fill="#fff3d6" />
          {[[8, 40, 22], [32, 28, 18], [52, 50, 26], [80, 22, 20], [102, 36, 24], [128, 46, 18], [148, 30, 22], [172, 42, 26]].map(([x, h, w], i) => (
            <g key={i}><rect x={x} y={80 - h} width={w} height={h} fill={i % 2 ? '#7d8aa0' : '#5f6b82'} />
              {Array.from({ length: Math.floor(h / 9) }, (_, k) => <rect key={k} x={x + 4} y={84 - h + k * 9} width={w - 8} height="3" fill="#ffe7a8" opacity={0.75} />)}</g>
          ))}
          <rect y="80" width="200" height="30" fill="#3a8fc4" /><path d="M0 92 Q50 88 100 92 T200 92" stroke="#bfe3f7" strokeWidth="2" fill="none" />
          <path d="M120 86 h22 l-4 6 h-14z" fill="#fff" /><path d="M131 86 v-12 l8 10z" fill="#fff" />
        </svg>
      );
    case 'cote':
      return (
        <svg viewBox="0 0 200 110" aria-hidden="true">
          <rect width="200" height="110" fill="#bfe6f7" /><circle cx="40" cy="28" r="13" fill="#fff6d0" />
          <rect y="62" width="200" height="48" fill="#2f8fc7" /><path d="M0 70 Q40 66 80 70 T160 70 T200 70" stroke="#d6f1fb" strokeWidth="2" fill="none" />
          <path d="M110 110 L120 62 L150 50 L200 58 L200 110z" fill="#e4d19c" /><path d="M150 50 L170 36 L200 40 L200 60z" fill="#a9a35c" />
          <rect x="172" y="20" width="7" height="20" fill="#fbf7ef" /><rect x="172" y="26" width="7" height="4" fill="#c8352f" /><rect x="171" y="16" width="9" height="5" fill="#ffe08a" />
          <path d="M132 62 q-2 -16 4 -26" stroke="#8a6a48" strokeWidth="2.5" fill="none" /><path d="M136 36 l-12 4 M136 36 l12 3 M136 36 l-8 -7 M136 36 l9 -6" stroke="#4f8a3a" strokeWidth="3" strokeLinecap="round" />
          <path d="M60 64 h18 l-3 5 h-12z" fill="#fff" /><path d="M69 64 v-14 l7 12z" fill="#fff" />
        </svg>
      );
    case 'montagne':
      return (
        <svg viewBox="0 0 200 110" aria-hidden="true">
          <rect width="200" height="110" fill="#cfe4f2" />
          <path d="M0 80 L45 22 L75 58 L110 14 L150 60 L175 36 L200 60 L200 110 L0 110z" fill="#8d877f" />
          <path d="M45 22 L36 34 L46 31 L54 36z M110 14 L99 28 L111 24 L121 30z M175 36 L169 44 L177 42 L182 46z" fill="#f4f7fa" />
          <path d="M0 92 Q60 70 110 86 T200 84 L200 110 L0 110z" fill="#6f9a45" />
          {[[20, 88], [34, 84], [150, 82], [166, 86], [182, 82]].map(([x, y], i) => <path key={i} d={`M${x} ${y} l7 -18 l7 18z`} fill="#2f5d3a" />)}
          <path d="M60 110 Q90 96 100 90 T140 76" stroke="#4a4e5c" strokeWidth="5" fill="none" />
        </svg>
      );
    case 'gpx':
      return (
        <svg viewBox="0 0 200 110" aria-hidden="true">
          <rect width="200" height="110" fill="#ffe1ea" />
          <path d="M10 90 C50 20 80 100 110 50 S170 30 190 70" stroke="#e0336a" strokeWidth="4" fill="none" strokeDasharray="8 6" />
          <circle cx="10" cy="90" r="6" fill="#e0336a" /><circle cx="190" cy="70" r="6" fill="#1d2129" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 200 110" aria-hidden="true">
          <rect width="200" height="110" fill="#ffe3c7" /><circle cx="150" cy="30" r="14" fill="#fff4d6" />
          <path d="M0 70 Q40 40 90 62 T200 52 L200 110 L0 110z" fill="#9fcf7a" />
          <path d="M0 86 Q60 66 120 84 T200 80 L200 110 L0 110z" fill="#6fae4f" />
          {[[30, 66], [52, 70], [150, 58]].map(([x, y], i) => <g key={i}><rect x={x - 1.5} y={y} width="3" height="8" fill="#6e5238" /><circle cx={x} cy={y - 2} r="7" fill="#4f7d34" /></g>)}
          <path d="M70 110 Q100 90 130 92 T190 82" stroke="#4a4e5c" strokeWidth="5" fill="none" />
        </svg>
      );
  }
}
