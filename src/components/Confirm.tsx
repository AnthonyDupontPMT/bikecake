import { useEffect, useRef } from 'react';

interface Props {
  title: string;
  children?: React.ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Fenêtre de confirmation (terminer une sortie, abandonner une course…). Le choix sûr a le focus. */
export function Confirm(p: Props) {
  const safe = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    safe.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && p.onCancel();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [p.onCancel]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="modal-back confirm-back" onClick={(e) => e.target === e.currentTarget && p.onCancel()}>
      <div className="modal confirm" role="dialog" aria-modal="true" aria-label={p.title}>
        <h2>{p.title}</h2>
        {p.children && <div className="confirm-body">{p.children}</div>}
        <div className="row confirm-actions">
          <button ref={safe} className="btn big" onClick={p.onCancel}>{p.cancelLabel ?? 'Continuer à rouler'}</button>
          <button className={`btn big ${p.danger ? 'stop' : 'primary'}`} onClick={p.onConfirm}>{p.confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
