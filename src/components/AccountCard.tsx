import { useEffect, useState } from 'react';
import { ERRORS, type useAccount } from '../account/useAccount';
import { Confirm } from './Confirm';
import { NameField, type NameState } from './NameField';

type Account = ReturnType<typeof useAccount>;

/**
 * Compte sans mot de passe ni courriel : une clé d'accès (Face ID, Touch ID, Windows Hello…).
 * Là où les clés d'accès n'existent pas (Bluefy sur iPad), un code de liaison affiché par un appareil connecté.
 */
export function AccountCard({ account, name }: { account: Account; name: string }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [code, setCode] = useState('');
  const [showJoin, setShowJoin] = useState(false);
  const [link, setLink] = useState<{ code: string; expires: number } | null>(null);
  const [now, setNow] = useState(Date.now());
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [newName, setNewName] = useState(name === 'Cycliste' ? '' : name);
  const [nameState, setNameState] = useState<NameState>('idle');
  const [renaming, setRenaming] = useState(false);
  useEffect(() => {
    if (!link) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [link]);

  if (!account.enabled) return null;

  const run = async (f: () => Promise<{ ok: boolean; error?: string }>, okText?: string) => {
    setBusy(true);
    setMsg(null);
    const r = await f();
    setBusy(false);
    if (!r.ok) setMsg({ ok: false, text: ERRORS[r.error ?? 'network'] ?? ERRORS.network });
    else if (okText) setMsg({ ok: true, text: okText });
  };

  if (account.session) {
    const ago = account.syncedAt ? Math.round((Date.now() - account.syncedAt) / 60_000) : null;
    const left = link ? Math.max(0, Math.ceil((link.expires - now) / 1000)) : 0;
    return (
      <section className="card account">
        <h2 className="section-label">Compte</h2>
        <p><b>Connecté</b>{account.session.name ? <> : <b className="account-name">{account.session.name}</b></> : null}{account.session.created ? <span className="muted small"> · compte créé le {new Date(account.session.created).toLocaleDateString('fr-CA')}</span> : null}</p>
        {!account.session.name || renaming ? (
          <form className="account-rename" onSubmit={(e) => { e.preventDefault(); if (nameState === 'free') void run(() => account.rename(newName.trim()), 'Nom enregistré.').then(() => setRenaming(false)); }}>
            <label className="small" htmlFor="account-name">{account.session.name ? 'Nouveau nom' : 'Choisis ton nom de cycliste (il sera unique)'}</label>
            <NameField id="account-name" value={newName} onChange={setNewName} check={account.checkName} onState={setNameState} mine={account.session.name} />
            <div className="row">
              <button className="btn primary small" disabled={busy || nameState !== 'free'}>Enregistrer le nom</button>
              {account.session.name && <button type="button" className="link" onClick={() => setRenaming(false)}>Annuler</button>}
            </div>
          </form>
        ) : (
          <button className="link" onClick={() => { setNewName(account.session!.name ?? ''); setRenaming(true); }}>Changer de nom</button>
        )}
        <p className="muted small" role="status">
          {account.syncError ?? (ago === null ? 'Synchronisation…' : `Progression synchronisée ${ago < 1 ? 'à l’instant' : `il y a ${ago} min`}.`)}
        </p>
        <p className="muted small">Ton niveau, tes quêtes, ton garage, ta FTP et tes records te suivent sur tous tes appareils. Les sorties détaillées restent sur chaque appareil.</p>
        <div className="account-link">
          {link && left > 0 ? (
            <div role="status">
              <div className="muted small">Sur l’autre appareil (Bluefy, par exemple) : Profil → Compte → « J’ai un code de liaison », puis tape :</div>
              <div className="link-code num" aria-label="Code de liaison">{link.code}</div>
              <div className="muted small">Valable encore {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}, une seule fois.</div>
            </div>
          ) : (
            <button className="btn" disabled={busy} onClick={async () => { setMsg(null); const l = await account.linkCode(); if (l) setLink(l); else setMsg({ ok: false, text: ERRORS.network }); }}>
              Relier un autre appareil
            </button>
          )}
          {account.passkeys && (
            <button className="btn ghost" disabled={busy} onClick={() => void run(() => account.createKey(name), 'Clé d’accès de cet appareil ajoutée à ton compte.')}>
              Ajouter une clé d’accès sur cet appareil
            </button>
          )}
        </div>
        {msg && <div className={msg.ok ? 'hint' : 'error'} role={msg.ok ? 'status' : 'alert'} style={{ marginTop: 8 }}>{msg.text}</div>}
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn small" onClick={() => void account.signOut()}>Se déconnecter</button>
          <button className="btn small ghost" onClick={() => setConfirmDelete(true)}>Supprimer mon compte</button>
        </div>
        {confirmDelete && (
          <Confirm title="Supprimer ton compte ?" confirmLabel="Supprimer" cancelLabel="Annuler" danger
            onCancel={() => setConfirmDelete(false)}
            onConfirm={() => { setConfirmDelete(false); void account.remove(); }}>
            <p>Les données gardées sur le compte sont effacées. Ce qui est sur cet appareil reste. Tu pourras aussi retirer la clé d’accès « BikeCake » des réglages de ton appareil.</p>
          </Confirm>
        )}
      </section>
    );
  }

  return (
    <section className="card account">
      <h2 className="section-label">Compte</h2>
      <p className="muted small">Garde ta progression sur tous tes appareils. Ni mot de passe ni courriel : une clé d’accès (Face ID, Touch ID…) suffit.</p>
      {account.passkeys ? (
        <>
          <div className="row">
            <button className="btn primary" disabled={busy} onClick={() => void run(() => account.signIn())}>Me connecter</button>
          </div>
          <form className="account-create" onSubmit={(e) => { e.preventDefault(); if (nameState === 'free') void run(() => account.createKey(newName.trim())); }}>
            <label className="small" htmlFor="account-new-name">Ou crée ton compte : ton nom de cycliste</label>
            <NameField id="account-new-name" value={newName} onChange={setNewName} check={account.checkName} onState={setNameState} />
            <button className="btn" disabled={busy || nameState !== 'free'}>Créer mon compte</button>
          </form>
        </>
      ) : (
        <p className="small">Ce navigateur ne gère pas les clés d’accès. Connecte-toi d’abord sur un autre appareil (Safari ou Chrome), puis « Relier un autre appareil » : tape ici le code affiché.</p>
      )}
      {account.passkeys && !showJoin ? (
        <button className="link" onClick={() => setShowJoin(true)}>J’ai un code de liaison</button>
      ) : (
        <form className="row" onSubmit={(e) => { e.preventDefault(); void run(() => account.joinWithCode(code)); }} style={{ marginTop: 8 }}>
          <input className="text code-input" autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder="ABCD-2345" aria-label="Code de liaison"
            value={code} maxLength={9} onChange={(e) => setCode(e.target.value.toUpperCase())} />
          <button className="btn primary" disabled={busy || code.replace(/[^A-Z0-9]/g, '').length !== 8}>Relier cet appareil</button>
        </form>
      )}
      {msg && <div className={msg.ok ? 'hint' : 'error'} role={msg.ok ? 'status' : 'alert'} style={{ marginTop: 8 }}>{msg.text}</div>}
    </section>
  );
}
