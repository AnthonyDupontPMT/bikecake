/** Logo BikeCake : une part de gâteau posée sur une roue. */
export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="30" r="15" fill="none" stroke="var(--mint)" strokeWidth="3.5" />
      <path d="M24 15v30M9 30h30M13.4 19.4l21.2 21.2M34.6 19.4 13.4 40.6" stroke="var(--mint)" strokeWidth="1.2" opacity=".5" />
      <path d="M10 26 38 18v12H10z" fill="var(--cream)" />
      <path d="M10 26 38 18v4L10 30z" fill="var(--berry)" />
      <path d="M10 26 38 18" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      <circle cx="33" cy="14" r="4" fill="var(--berry)" />
      <path d="M33 10c1-3 3-4 5-4" stroke="var(--mint)" strokeWidth="1.5" fill="none" />
    </svg>
  );
}

/** Part de gâteau, remplie de 0 à 1 selon la progression. */
export function Slice({ fill, size = 26 }: { fill: number; size?: number }) {
  const id = `s${Math.round(fill * 100)}`;
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="slice">
      <defs>
        <clipPath id={id}>
          <rect x="0" y={32 - 32 * fill} width="32" height="32" />
        </clipPath>
      </defs>
      <path d="M3 14 29 6v20H3z" fill="none" stroke="var(--line)" strokeWidth="1.5" />
      <g clipPath={`url(#${id})`}>
        <path d="M3 14 29 6v20H3z" fill="var(--cream)" />
        <path d="M3 18 29 13v4L3 22z" fill="var(--berry)" />
        <circle cx="25" cy="5" r="3" fill="var(--berry)" />
      </g>
    </svg>
  );
}
