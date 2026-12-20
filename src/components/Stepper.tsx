/** Étapes de la préparation d'une sortie (comme les écrans d'un jeu) : on voit où l'on en est, on revient en arrière. */
export function Stepper({ steps }: { steps: { label: string; state: 'done' | 'current' | 'todo'; onClick?: () => void }[] }) {
  return (
    <ol className="stepper" aria-label="Étapes">
      {steps.map((s, i) => (
        <li key={s.label} className={`step-${s.state}`} aria-current={s.state === 'current' ? 'step' : undefined}>
          {s.state === 'done' && s.onClick ? (
            <button type="button" onClick={s.onClick}><b>{i + 1}</b><span>{s.label}</span></button>
          ) : (
            <span className="step-in"><b>{s.state === 'done' ? '✓' : i + 1}</b><span>{s.label}</span></span>
          )}
        </li>
      ))}
    </ol>
  );
}
