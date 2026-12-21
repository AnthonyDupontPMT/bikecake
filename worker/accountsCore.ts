// Comptes BikeCake sans mot de passe ni courriel : une clé d'accès (passkey : Face ID, Touch ID, Windows Hello…)
// et, pour les navigateurs sans clé d'accès (Bluefy sur iPad), un code de liaison affiché par un appareil connecté.
// Logique de stockage pure (clé-valeur injecté) : testable sans Cloudflare. La vérification WebAuthn elle-même
// (signatures) est faite par le Durable Object avec @simplewebauthn/server.
//
// Sécurité :
// - défis WebAuthn à usage unique, valables 5 min ;
// - code de liaison : 8 caractères (≈ 10^12 possibilités), valable 10 min, usage unique, stocké haché ;
//   essais limités (30 par heure et par adresse IP) ;
// - jeton de session (256 bits aléatoires) stocké haché, valable 180 jours ;
// - aucune donnée personnelle obligatoire : ni courriel ni nom réel.

export interface KV {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<boolean>;
}

export const CHALLENGE_TTL_MS = 5 * 60_000;
export const LINK_TTL_MS = 10 * 60_000;
export const LINK_TRIES_PER_HOUR = 30;
export const OPTIONS_PER_HOUR = 120;
export const SESSION_TTL_MS = 180 * 24 * 3600_000;
/** Données synchronisées d'un compte (profil, progression…) : au plus 100 Ko. */
export const DATA_MAX_BYTES = 100_000;
/** Alphabet des codes de liaison : sans 0/O, 1/I/L, faciles à lire et à taper. */
const LINK_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export interface AccountRec { id: string; created: number; data: Record<string, string> | null; updated: number; creds: string[]; name?: string }
export interface CredRec { id: string; accountId: string; publicKey: string; counter: number; transports?: string[]; created: number }
export interface ChallengeRec { challenge: string; kind: 'register' | 'login'; accountId?: string; userId?: string; name?: string; expires: number }
interface SessionRec { accountId: string; expires: number }
interface LinkRec { accountId: string; expires: number }
interface Counter { hourStart: number; n: number }

export type Fail = { error: string; status: number; retryInS?: number };

/**
 * Nom de cycliste : 2 à 20 caractères (lettres, chiffres, espace, - _ . '), espaces superflus retirés.
 * Unicité sans tenir compte des majuscules ni des accents : « Léa » et « lea » sont le même nom.
 */
export function normalizeName(raw: unknown): { display: string; key: string } | null {
  if (typeof raw !== 'string') return null;
  const display = raw.normalize('NFC').trim().replace(/\s+/g, ' ');
  if (!/^[\p{L}\p{N}][\p{L}\p{N} _.'-]{1,19}$/u.test(display)) return null;
  const key = display.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[ _.'-]+/g, '');
  return key.length >= 2 ? { display, key } : null;
}
export const isFail = (x: unknown): x is Fail => !!x && typeof x === 'object' && 'error' in x;

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export async function sha256(text: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}
export function randomToken(bytes = 32): string {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function randomLinkCode(): string {
  const out: string[] = [];
  const buf = new Uint8Array(1);
  while (out.length < 8) {
    crypto.getRandomValues(buf);
    // rejet des valeurs qui biaiseraient le tirage (248 = 31 × 8)
    if (buf[0] < 248) out.push(LINK_ALPHABET[buf[0] % LINK_ALPHABET.length]);
  }
  return out.join('');
}
/** « k7p4-qx2m », « K7P4QX2M »… → « K7P4QX2M » (ou null si ce n'est pas un code possible). */
export function normalizeLinkCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const c = raw.toUpperCase().replace(/[\s-]/g, '');
  return c.length === 8 && [...c].every((ch) => LINK_ALPHABET.includes(ch)) ? c : null;
}
export const formatLinkCode = (c: string) => `${c.slice(0, 4)}-${c.slice(4)}`;

export class AccountsCore {
  constructor(private readonly kv: KV, private readonly now: () => number = Date.now) {}

  /** Compteur horaire (par IP) : false si la limite est atteinte. */
  async allow(kind: string, ip: string, max: number): Promise<Fail | null> {
    const key = `rate:${kind}:${ip || 'inconnue'}`;
    const now = this.now();
    const c = (await this.kv.get<Counter>(key)) ?? { hourStart: now, n: 0 };
    if (now - c.hourStart > 3600_000) Object.assign(c, { hourStart: now, n: 0 });
    if (c.n >= max) return { error: 'too_many', status: 429, retryInS: Math.ceil((c.hourStart + 3600_000 - now) / 1000) };
    await this.kv.put(key, { hourStart: c.hourStart, n: c.n + 1 } satisfies Counter);
    return null;
  }

  // ---------- Défis WebAuthn (à usage unique) ----------
  async saveChallenge(rec: Omit<ChallengeRec, 'expires'>): Promise<string> {
    const id = randomToken(16);
    await this.kv.put(`chal:${id}`, { ...rec, expires: this.now() + CHALLENGE_TTL_MS } satisfies ChallengeRec);
    return id;
  }
  async takeChallenge(id: unknown, kind: ChallengeRec['kind']): Promise<ChallengeRec | Fail> {
    if (typeof id !== 'string' || !/^[\w-]{10,40}$/.test(id)) return { error: 'bad_challenge', status: 400 };
    const key = `chal:${id}`;
    const c = await this.kv.get<ChallengeRec>(key);
    await this.kv.delete(key);
    if (!c || c.kind !== kind || this.now() > c.expires) return { error: 'expired', status: 400 };
    return c;
  }

  // ---------- Comptes et clés d'accès ----------
  /** Nouveau compte avec sa première clé d'accès, ou clé ajoutée à un compte existant. */
  async addCredential(cred: Omit<CredRec, 'accountId' | 'created'>, accountId?: string, name?: string): Promise<AccountRec | Fail> {
    if (await this.kv.get(`cred:${cred.id}`)) return { error: 'already_registered', status: 409 };
    const now = this.now();
    let account = accountId ? await this.kv.get<AccountRec>(`acct:${accountId}`) : undefined;
    if (accountId && !account) return { error: 'no_session', status: 401 };
    if (!account) {
      // Nouveau compte : son nom, encore libre (vérifié de nouveau ici : quelqu'un a pu le prendre entre-temps)
      const n = normalizeName(name);
      if (!n) return { error: 'bad_name', status: 400 };
      if (await this.kv.get(`name:${n.key}`)) return { error: 'name_taken', status: 409 };
      account = { id: `a${randomToken(12)}`, created: now, data: null, updated: 0, creds: [], name: n.display };
      await this.kv.put(`name:${n.key}`, account.id);
    }
    if (account.creds.length >= 20) return { error: 'too_many_keys', status: 400 };
    account = { ...account, creds: [...account.creds, cred.id] };
    await this.kv.put(`cred:${cred.id}`, { ...cred, accountId: account.id, created: now } satisfies CredRec);
    await this.kv.put(`acct:${account.id}`, account);
    return account;
  }
  async credential(id: unknown): Promise<CredRec | undefined> {
    return typeof id === 'string' && id.length <= 512 ? this.kv.get<CredRec>(`cred:${id}`) : undefined;
  }
  async bumpCounter(cred: CredRec, counter: number): Promise<void> {
    await this.kv.put(`cred:${cred.id}`, { ...cred, counter });
  }
  async account(id: string): Promise<AccountRec | undefined> {
    return this.kv.get<AccountRec>(`acct:${id}`);
  }

  // ---------- Noms ----------
  /** Le nom est-il libre (ou déjà celui de ce compte) ? */
  async nameAvailable(raw: unknown, accountId?: string): Promise<{ name: string; available: boolean } | Fail> {
    const n = normalizeName(raw);
    if (!n) return { error: 'bad_name', status: 400 };
    const owner = await this.kv.get<string>(`name:${n.key}`);
    return { name: n.display, available: !owner || owner === accountId };
  }
  /** Change le nom du compte ; l'ancien redevient libre. */
  async rename(account: AccountRec, raw: unknown): Promise<AccountRec | Fail> {
    const n = normalizeName(raw);
    if (!n) return { error: 'bad_name', status: 400 };
    const owner = await this.kv.get<string>(`name:${n.key}`);
    if (owner && owner !== account.id) return { error: 'name_taken', status: 409 };
    const fresh = (await this.kv.get<AccountRec>(`acct:${account.id}`)) ?? account;
    const old = normalizeName(fresh.name);
    if (old && old.key !== n.key) await this.kv.delete(`name:${old.key}`);
    await this.kv.put(`name:${n.key}`, account.id);
    const next = { ...fresh, name: n.display };
    await this.kv.put(`acct:${account.id}`, next);
    return next;
  }

  // ---------- Sessions ----------
  async newSession(accountId: string): Promise<string> {
    const token = randomToken();
    await this.kv.put(`sess:${await sha256(token)}`, { accountId, expires: this.now() + SESSION_TTL_MS } satisfies SessionRec);
    return token;
  }
  /** Le compte d'un jeton de session (en-tête « Authorization: Bearer … »), s'il est valide. */
  async session(auth: string | null): Promise<{ account: AccountRec; key: string } | Fail> {
    const token = auth?.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (!/^[\w-]{20,100}$/.test(token)) return { error: 'no_session', status: 401 };
    const key = `sess:${await sha256(token)}`;
    const s = await this.kv.get<SessionRec>(key);
    if (!s || this.now() > s.expires) {
      if (s) await this.kv.delete(key);
      return { error: 'no_session', status: 401 };
    }
    const account = await this.kv.get<AccountRec>(`acct:${s.accountId}`);
    if (!account) return { error: 'no_session', status: 401 };
    return { account, key };
  }

  // ---------- Codes de liaison (relier un appareil sans clé d'accès, ex. Bluefy) ----------
  async createLink(account: AccountRec): Promise<{ code: string; expires: number }> {
    const code = randomLinkCode();
    const expires = this.now() + LINK_TTL_MS;
    await this.kv.put(`link:${await sha256(code)}`, { accountId: account.id, expires } satisfies LinkRec);
    return { code, expires };
  }
  async useLink(raw: unknown, ip: string): Promise<{ token: string; account: AccountRec } | Fail> {
    const limited = await this.allow('link', ip, LINK_TRIES_PER_HOUR);
    if (limited) return limited;
    const code = normalizeLinkCode(raw);
    if (!code) return { error: 'bad_link', status: 400 };
    const key = `link:${await sha256(code)}`;
    const l = await this.kv.get<LinkRec>(key);
    if (!l || this.now() > l.expires) return { error: 'bad_link', status: 400 };
    await this.kv.delete(key);
    const account = await this.kv.get<AccountRec>(`acct:${l.accountId}`);
    if (!account) return { error: 'bad_link', status: 400 };
    return { token: await this.newSession(account.id), account };
  }

  // ---------- Données ----------
  async save(account: AccountRec, data: unknown): Promise<{ updated: number } | Fail> {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return { error: 'bad_data', status: 400 };
    const entries = Object.entries(data as Record<string, unknown>);
    if (entries.some(([k, v]) => !k.startsWith('bikecake.') || typeof v !== 'string')) return { error: 'bad_data', status: 400 };
    if (new TextEncoder().encode(JSON.stringify(data)).length > DATA_MAX_BYTES) return { error: 'too_big', status: 413 };
    const updated = this.now();
    const fresh = (await this.kv.get<AccountRec>(`acct:${account.id}`)) ?? account;
    await this.kv.put(`acct:${account.id}`, { ...fresh, data: data as Record<string, string>, updated } satisfies AccountRec);
    return { updated };
  }

  async logout(sessionKey: string): Promise<void> {
    await this.kv.delete(sessionKey);
  }

  /** Supprime le compte, ses clés et ses données (les autres sessions deviennent invalides : le compte n'existe plus). */
  async remove(account: AccountRec, sessionKey: string): Promise<void> {
    for (const c of account.creds) await this.kv.delete(`cred:${c}`);
    const n = normalizeName(account.name);
    if (n) await this.kv.delete(`name:${n.key}`);
    await this.kv.delete(`acct:${account.id}`);
    await this.kv.delete(sessionKey);
  }
}
