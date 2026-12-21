import { useState } from 'react';
import { ERRORS, type useAccount } from '../account/useAccount';
import { Logo } from './Logo';
import { NameField, type NameState } from './NameField';

type Account = ReturnType<typeof useAccount>;

/**
 * Ouverture de l'app : se connecter (clé d'accès), créer un compte (un nom unique, puis Face ID / Touch ID),
 * relier l'appareil avec un code (Bluefy), ou continuer en invité.
 */
export function Welcome({ account, onGuest, suggested }: { account: Account; onGuest: () => void; suggested: string }) {
  const [view, setView] = useState<'start' | 'create' | 'link'>('start');
  const [name, setName] = useState(suggested === 'Cycliste' ? '' : suggested);
  const [nameState, setNameState] = useState<NameState>('idle');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const run = async (f: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(true);
    setMsg(null);
    const r = await f();
    setBusy(false);
    if (!r.ok) setMsg(ERRORS[r.error ?? 'network'] ?? ERRORS.network);
  };
  const keys = account.passkeys;
  return (
    <div className="welcome" role="dialog" aria-modal="true" aria-label="Bienvenue sur BikeCake">
      <div className="welcome-card">
        <div className="welcome-brand"><Logo /><span>BikeCake</span></div>
        <p className="welcome-tag">Ton vélo d’intérieur, comme dans un jeu : des mondes à parcourir, des courses, des amis.</p>

        {view === 'start' && (
          <div className="welcome-actions">
            {keys ? (
              <>
                <button className="btn primary big" disabled={busy} onClick={() => void run(() => account.signIn())}>Me connecter</button>
                <button className="btn big" disabled={busy} onClick={() => { setMsg(null); setView('create'); }}>Créer mon compte</button>
              </>
            ) : (
              <p className="small welcome-note">Ce navigateur ne gère pas les clés d’accès (Face ID, Touch ID). Pour retrouver ton compte ici, utilise un code de liaison affiché par un appareil où tu es connecté.</p>
            )}
            <button className="btn ghost" onClick={() => { setMsg(null); setView('link'); }}>J’ai un code de liaison</button>
            <button className="link welcome-guest" onClick={onGuest}>Continuer en invité</button>
          </div>
        )}

        {view === 'create' && (
          <form className="welcome-actions" onSubmit={(e) => { e.preventDefault(); if (nameState === 'free') void run(() => account.createKey(name.trim())); }}>
            <label className="welcome-label" htmlFor="welcome-name">Ton nom de cycliste</label>
            <NameField id="welcome-name" value={name} onChange={setName} check={account.checkName} onState={setNameState} autoFocus />
            <button className="btn primary big" disabled={busy || nameState !== 'free'}>Créer mon compte</button>
            <p className="muted small">Pas de mot de passe ni de courriel : une clé d’accès (Face ID, Touch ID…) est créée sur cet appareil.</p>
            <button type="button" className="link" onClick={() => setView('start')}>‹ Retour</button>
          </form>
        )}

        {view === 'link' && (
          <form className="welcome-actions" onSubmit={(e) => { e.preventDefault(); void run(() => account.joinWithCode(code)); }}>
            <label className="welcome-label" htmlFor="welcome-code">Code de liaison</label>
            <input id="welcome-code" className="text code-input" autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="ABCD-2345"
              aria-label="Code de liaison" value={code} maxLength={9} onChange={(e) => setCode(e.target.value.toUpperCase())} autoFocus />
            <button className="btn primary big" disabled={busy || code.replace(/[^A-Z0-9]/g, '').length !== 8}>Relier cet appareil</button>
            <p className="muted small">Sur un appareil où tu es connecté : Profil → Compte → « Relier un autre appareil ».</p>
            <button type="button" className="link" onClick={() => setView('start')}>‹ Retour</button>
          </form>
        )}

        {msg && <div className="error" role="alert">{msg}</div>}
      </div>
    </div>
  );
}
