import { useState } from 'react';
import { ERRORS, type useAccount } from '../account/useAccount';
import { Confirm } from './Confirm';

type Account = ReturnType<typeof useAccount>;

/** Compte sans mot de passe : un code reçu par courriel. Garde la progression sur tous les appareils. */
export function AccountCard({ account }: { account: Account }) {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (account.enabled === false) return null;
  if (account.enabled === null) return null;

  const send = async () => {
    setBusy(true);
    setMsg(null);
    const r = await account.start(email);
    setBusy(false);
    if (r.ok) {
      setStep('code');
      setCode('');
      setMsg({ ok: true, text: `Code envoyé à ${email.trim()}. Regarde aussi les indésirables.` });
    } else setMsg({ ok: false, text: ERRORS[r.error ?? 'network'] ?? ERRORS.network });
  };
  const check = async () => {
    setBusy(true);
    setMsg(null);
    const r = await account.verify(email, code);
    setBusy(false);
    if (!r.ok) setMsg({ ok: false, text: ERRORS[r.error ?? 'network'] ?? ERRORS.network });
    else {
      setStep('email');
      setMsg(null);
    }
  };

  if (account.session) {
    const ago = account.syncedAt ? Math.round((Date.now() - account.syncedAt) / 60_000) : null;
    return (
      <section className="card account">
        <h2 className="section-label">Compte</h2>
        <p>Connecté : <b>{account.session.email}</b></p>
        <p className="muted small" role="status">
          {account.syncError ?? (ago === null ? 'Synchronisation…' : `Progression synchronisée ${ago < 1 ? 'à l’instant' : `il y a ${ago} min`}.`)}
        </p>
        <p className="muted small">Ton niveau, tes quêtes, ton garage, ta FTP et tes records te suivent sur tous tes appareils. Les sorties détaillées restent sur chaque appareil.</p>
        <div className="row">
          <button className="btn small" onClick={() => void account.signOut()}>Se déconnecter</button>
          <button className="btn small ghost" onClick={() => setConfirmDelete(true)}>Supprimer mon compte</button>
        </div>
        {confirmDelete && (
          <Confirm title="Supprimer ton compte ?" confirmLabel="Supprimer" cancelLabel="Annuler" danger
            onCancel={() => setConfirmDelete(false)}
            onConfirm={() => { setConfirmDelete(false); void account.remove(); }}>
            <p>Les données gardées sur le compte sont effacées. Ce qui est sur cet appareil reste.</p>
          </Confirm>
        )}
      </section>
    );
  }

  return (
    <section className="card account">
      <h2 className="section-label">Compte</h2>
      <p className="muted small">Garde ta progression sur tous tes appareils. Pas de mot de passe : on t’envoie un code par courriel.</p>
      {step === 'email' ? (
        <form className="row" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <input className="text" type="email" inputMode="email" autoComplete="email" placeholder="ton@courriel.ca" aria-label="Adresse courriel"
            value={email} onChange={(e) => setEmail(e.target.value)} required />
          <button className="btn primary" disabled={busy || !email.includes('@')}>Recevoir un code</button>
        </form>
      ) : (
        <form className="row" onSubmit={(e) => { e.preventDefault(); void check(); }}>
          <input className="text code-input" inputMode="numeric" autoComplete="one-time-code" placeholder="123456" aria-label="Code reçu par courriel" maxLength={7}
            value={code} onChange={(e) => setCode(e.target.value.replace(/[^\d]/g, '').slice(0, 6))} autoFocus />
          <button className="btn primary" disabled={busy || code.length !== 6}>Valider</button>
          <button type="button" className="link" onClick={() => { setStep('email'); setMsg(null); }}>Changer d’adresse</button>
          <button type="button" className="link" disabled={busy} onClick={() => void send()}>Renvoyer un code</button>
        </form>
      )}
      {msg && <div className={msg.ok ? 'hint' : 'error'} role={msg.ok ? 'status' : 'alert'} style={{ marginTop: 8 }}>{msg.text}</div>}
    </section>
  );
}
