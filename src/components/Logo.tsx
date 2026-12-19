/** Logo Roulevent : une roue traversée par trois traits de vent. */
export function Logo({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="28" cy="24" r="15" fill="none" stroke="var(--sun)" strokeWidth="4" />
      <circle cx="28" cy="24" r="3" fill="var(--sun)" />
      <path d="M28 9v30M13 24h30M17.4 13.4l21.2 21.2M38.6 13.4 17.4 34.6" stroke="var(--sun)" strokeWidth="1.5" opacity=".55" />
      <path d="M2 17h14M5 24h9M2 31h14" stroke="var(--mint)" strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}
