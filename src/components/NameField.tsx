import { useEffect, useState } from 'react';
import { ERRORS } from '../account/useAccount';

type Check = (name: string) => Promise<{ ok: boolean; available?: boolean; name?: string; error?: string }>;
export type NameState = 'idle' | 'checking' | 'free' | 'taken' | 'bad' | 'error';

/**
 * Nom de cycliste avec vérification en direct : libre, déjà pris, ou invalide.
 * onState indique au parent si le nom peut servir (« free ») ; mine : le nom actuel du compte (toujours valable).
 */
export function NameField({ id, value, onChange, check, onState, mine, autoFocus }: {
  id: string; value: string; onChange: (v: string) => void; check: Check; onState: (s: NameState) => void; mine?: string; autoFocus?: boolean;
}) {
  const [state, setState] = useState<NameState>('idle');
  useEffect(() => {
    const v = value.trim();
    if (!v) return set('idle');
    if (mine && v.toLowerCase() === mine.toLowerCase()) return set('free');
    if (v.length < 2) return set('bad');
    set('checking');
    let gone = false;
    const t = setTimeout(async () => {
      const r = await check(v);
      if (gone) return;
      if (!r.ok) set(r.error === 'bad_name' ? 'bad' : 'error');
      else set(r.available ? 'free' : 'taken');
    }, 350);
    return () => {
      gone = true;
      clearTimeout(t);
    };
    function set(s: NameState) {
      setState(s);
      onState(s);
    }
  }, [value, mine]); // eslint-disable-line react-hooks/exhaustive-deps

  const hint =
    state === 'checking' ? { cls: 'muted', text: 'Vérification…' }
      : state === 'free' ? { cls: 'name-ok', text: mine && value.trim().toLowerCase() === mine.toLowerCase() ? 'C’est ton nom actuel.' : '✓ Ce nom est libre.' }
        : state === 'taken' ? { cls: 'name-bad', text: ERRORS.name_taken }
          : state === 'bad' ? { cls: 'name-bad', text: ERRORS.bad_name }
            : state === 'error' ? { cls: 'name-bad', text: ERRORS.network }
              : null;
  return (
    <div className="name-field">
      <input id={id} className="text" value={value} maxLength={20} autoComplete="nickname" autoCapitalize="words" spellCheck={false}
        placeholder="Ton nom de cycliste" aria-label="Nom de cycliste" aria-describedby={`${id}-hint`} autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)} />
      <div id={`${id}-hint`} className={`small name-hint ${hint?.cls ?? ''}`} role="status">{hint?.text ?? 'De 2 à 20 caractères ; il sera unique, visible des autres en ligne.'}</div>
    </div>
  );
}
