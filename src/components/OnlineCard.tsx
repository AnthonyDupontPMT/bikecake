import { useEffect, useState } from 'react';
import { COLORS } from '../../worker/roomCore';
import type { OnlineSession } from '../hooks/useOnline';
import { groupRoom, newGroupCode, routeRoom } from '../hooks/useOnline';
import type { OnlineStatus, Profile, RemoteRider } from '../online/client';
import { extrapolate } from '../online/client';
import { gapAhead } from '../online/draft';

interface Props {
  profile: Profile;
  onProfile: (p: Partial<Profile>) => void;
  session: OnlineSession | null;
  status: { status: OnlineStatus; message?: string };
  riders: RemoteRider[];
  routeId: string;
  routeName: string;
  routeShareable: boolean;
  routeMode: boolean;
  myDistanceM: number;
  routeLengthM: number;
  onJoin: (s: OnlineSession) => void;
  onLeave: () => void;
  /** Salon : départ groupé annoncé (heure locale) et par qui. */
  groupStart: { startAt: number; by: string } | null;
  now: number;
  /** Salon, en balade : départ groupé (absent pour une séance ou une course, qui ont leur propre départ). */
  onStartTogether?: () => void;
  /** Rouler tout de suite, sans attendre un départ groupé. */
  onRideNow?: () => void;
  /** Monde libre (route ouverte à tous) ou salon privé (code). */
  variant: 'world' | 'private';
  /** Connecté à un compte : le nom est celui du compte. */
  nameLocked?: boolean;
}

const STATUS: Record<OnlineStatus, string> = {
  off: 'Hors ligne',
  connecting: 'Connexion…',
  online: 'En ligne',
  reconnecting: 'Reconnexion…',
  error: 'Erreur',
};

/** Rouler avec d'autres : route ouverte ou sortie de groupe par code. */
export function OnlineCard(p: Props) {
  const [name, setName] = useState(p.profile.name);
  const [code, setCode] = useState('');
  const [copied, setCopied] = useState(false);
  const canJoin = p.routeMode && p.routeShareable;

  // Lien d'invitation : ?groupe=CODE
  useEffect(() => {
    const g = new URLSearchParams(location.search).get('groupe');
    if (g && /^[A-Za-z0-9]{5}$/.test(g)) setCode(g.toUpperCase());
  }, []);

  const shareLink = p.session?.code ? `${location.origin}${location.pathname}?groupe=${p.session.code}` : '';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* presse-papiers refusé : le lien reste affiché */
    }
  };

  const now = Date.now();
  const list = p.riders
    .map((r) => ({ r, gap: gapAhead(p.myDistanceM, extrapolate(r, now), p.routeLengthM) }))
    .sort((a, b) => b.gap - a.gap);

  return (
    <section className="card online">
      <header>
        <h2>En ligne</h2>
        <span className={`dot dot-${p.status.status === 'online' ? 'connected' : p.status.status === 'off' || p.status.status === 'error' ? 'disconnected' : 'connecting'}`} />
        <span className="state small">{STATUS[p.status.status]}</span>
      </header>

      <label className="small muted" htmlFor="pseudo">Votre nom</label>
      <div className="row">
        <input id="pseudo" className="text short" value={name} maxLength={20} disabled={!!p.session} readOnly={!!p.nameLocked} title={p.nameLocked ? 'Nom du compte : Profil → Compte pour le changer' : undefined}
          onChange={(e) => setName(e.target.value)} onBlur={() => p.onProfile({ name: name.trim() || 'Cycliste' })} />
        <span className="colors" role="radiogroup" aria-label="Couleur du maillot">
          {COLORS.map((c) => (
            <button key={c} role="radio" aria-checked={p.profile.color === c} aria-label={`Maillot ${c}`} disabled={!!p.session}
              className={`swatch${p.profile.color === c ? ' on' : ''}`} style={{ background: c }} onClick={() => p.onProfile({ color: c })} />
          ))}
        </span>
      </div>

      {!p.session && (
        <>
          {!p.routeMode && <p className="muted small">Passez en mode « Parcours » pour rouler avec d’autres.</p>}
          {p.routeMode && !p.routeShareable && <p className="muted small">Les routes GPX restent sur cet appareil : choisissez une route d’origine pour rouler en ligne.</p>}
          {p.variant === 'world' && (
            <div className="row">
              <button className="btn primary big" disabled={!canJoin} onClick={() => p.onJoin({ kind: 'route', room: routeRoom(p.routeId) })}>
                Rejoindre le monde libre sur « {p.routeName} »
              </button>
            </div>
          )}
          {p.variant === 'private' && <div className="row" style={{ marginTop: 8 }}>
            <button className="btn small" disabled={!canJoin} onClick={() => { const c = newGroupCode(); p.onJoin({ kind: 'group', code: c, room: groupRoom(c) }); }}>
              Créer une sortie de groupe
            </button>
            <input className="text code" placeholder="CODE" value={code} maxLength={5} aria-label="Code de groupe"
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
            <button className="btn small ghost" disabled={!canJoin || code.length !== 5} onClick={() => p.onJoin({ kind: 'group', code, room: groupRoom(code) })}>
              Rejoindre
            </button>
          </div>}
        </>
      )}

      {p.session && (
        <>
          <p className="small">
            {p.session.kind === 'route' ? <>Route ouverte : « {p.routeName} »</> : <>Sortie de groupe <b className="num">{p.session.code}</b> sur « {p.routeName} »</>}
          </p>
          {p.session.kind === 'group' && (
            <div className="row">
              <code className="share">{shareLink}</code>
              <button className="btn small" onClick={copy}>{copied ? 'Copié ✓' : 'Copier le lien'}</button>
            </div>
          )}
          {p.status.status === 'error' && <div className="error">{p.status.message}</div>}
          {p.session.kind === 'group' && p.status.status === 'online' && (
            <div className="salon">
              <h3 className="section-label">Salon · {list.length + 1} cycliste{list.length ? 's' : ''}</h3>
              {p.groupStart && p.groupStart.startAt > p.now ? (
                <div className="salon-count" role="status">
                  Départ dans <b className="num">{Math.ceil((p.groupStart.startAt - p.now) / 1000)}</b> s
                  <span className="muted small"> · lancé par {p.groupStart.by}</span>
                </div>
              ) : p.onStartTogether ? (
                <button className="btn primary big" onClick={p.onStartTogether}>Partir ensemble dans 15 s</button>
              ) : null}
              {p.onStartTogether && <p className="muted small">Tout le monde est remis sur la ligne de départ ; l’enregistrement démarre au même moment pour tous.</p>}
            </div>
          )}
          <ul className="riders">
            <li className="me"><i style={{ background: p.profile.color }} />{p.profile.name} (vous)</li>
            {list.map(({ r, gap }) => (
              <li key={r.id}>
                <i style={{ background: r.color }} />
                <span>{r.name}</span>
                <span className="muted small">{Math.abs(gap) < 1 ? 'à côté' : gap > 0 ? `${Math.round(gap)} m devant` : `${Math.round(-gap)} m derrière`} · {Math.round(r.p)} W</span>
              </li>
            ))}
            {list.length === 0 && p.status.status === 'online' && <li className="muted small">Personne d’autre pour l’instant. Partagez le lien !</li>}
          </ul>
          <div className="row">
            {p.onRideNow && p.status.status === 'online' && <button className={`btn ${p.session.kind === 'route' ? 'primary big' : 'ghost'}`} onClick={p.onRideNow}>{p.session.kind === 'route' ? 'Rouler avec eux' : 'Rouler sans attendre'}</button>}
            <button className="btn small ghost" onClick={p.onLeave}>Quitter</button>
          </div>
        </>
      )}
    </section>
  );
}
