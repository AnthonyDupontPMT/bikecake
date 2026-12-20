// Comptes BikeCake sans mot de passe : un code à 6 chiffres envoyé par courriel, puis un jeton de session.
// Logique pure (stockage clé-valeur injecté) : testable sans Cloudflare. Le Durable Object « Accounts » la sert.
//
// Sécurité :
// - le code n'est jamais stocké en clair (SHA-256 avec l'adresse), il expire en 10 min, 5 essais au plus ;
// - envoi limité : 1 code par minute et 5 par heure pour une adresse, 20 par heure pour une adresse IP ;
// - le jeton de session (256 bits aléatoires) n'est stocké que haché ; il expire en 180 jours ;
// - même réponse que le compte existe ou non (on ne révèle pas qui a un compte).

export interface KV {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<boolean>;
}

export const CODE_TTL_MS = 10 * 60_000;
export const CODE_MAX_TRIES = 5;
export const RESEND_GAP_MS = 60_000;
export const SENDS_PER_HOUR = 5;
export const IP_SENDS_PER_HOUR = 20;
export const SESSION_TTL_MS = 180 * 24 * 3600_000;
/** Données synchronisées d'un compte (profil, progression…) : au plus 100 Ko. */
export const DATA_MAX_BYTES = 100_000;

interface CodeRec { hash: string; expires: number; tries: number; sentAt: number; hourStart: number; sends: number }
interface IpRec { hourStart: number; sends: number }
export interface AccountRec { id: string; email: string; created: number; data: Record<string, string> | null; updated: number }
interface SessionRec { accountId: string; expires: number }

export type Fail = { error: string; status: number; retryInS?: number };

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const e = raw.trim().toLowerCase();
  if (e.length > 254 || !/^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[a-z]{2,}$/.test(e)) return null;
  return e;
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
export async function sha256(text: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}
/** Comparaison en temps constant de deux empreintes de même longueur. */
function same(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
function randomCode(): string {
  // 6 chiffres sans biais : on rejette les valeurs au-delà du plus grand multiple de 10^6
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < 4_294_000_000) return String(buf[0] % 1_000_000).padStart(6, '0');
  }
}
function randomToken(bytes = 32): string {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export class AccountsCore {
  constructor(private readonly kv: KV, private readonly now: () => number = Date.now) {}

  /** Prépare un code pour cette adresse (à envoyer par courriel). */
  async start(rawEmail: unknown, ip: string): Promise<{ email: string; code: string } | Fail> {
    const email = normalizeEmail(rawEmail);
    if (!email) return { error: 'bad_email', status: 400 };
    const now = this.now();
    const ipKey = `ip:${ip || 'inconnue'}`;
    const ipRec = (await this.kv.get<IpRec>(ipKey)) ?? { hourStart: now, sends: 0 };
    if (now - ipRec.hourStart > 3600_000) Object.assign(ipRec, { hourStart: now, sends: 0 });
    if (ipRec.sends >= IP_SENDS_PER_HOUR) return { error: 'too_many', status: 429, retryInS: Math.ceil((ipRec.hourStart + 3600_000 - now) / 1000) };
    const prev = await this.kv.get<CodeRec>(`code:${email}`);
    let hourStart = now, sends = 0;
    if (prev && now - prev.hourStart <= 3600_000) ({ hourStart, sends } = prev);
    if (prev && now - prev.sentAt < RESEND_GAP_MS) return { error: 'too_soon', status: 429, retryInS: Math.ceil((prev.sentAt + RESEND_GAP_MS - now) / 1000) };
    if (sends >= SENDS_PER_HOUR) return { error: 'too_many', status: 429, retryInS: Math.ceil((hourStart + 3600_000 - now) / 1000) };
    const code = randomCode();
    await this.kv.put(`code:${email}`, { hash: await sha256(`${email}:${code}`), expires: now + CODE_TTL_MS, tries: 0, sentAt: now, hourStart, sends: sends + 1 } satisfies CodeRec);
    await this.kv.put(ipKey, { hourStart: ipRec.hourStart, sends: ipRec.sends + 1 } satisfies IpRec);
    return { email, code };
  }

  /** Vérifie le code ; crée le compte au besoin ; renvoie un jeton de session. */
  async verify(rawEmail: unknown, rawCode: unknown): Promise<{ token: string; account: AccountRec; created: boolean } | Fail> {
    const email = normalizeEmail(rawEmail);
    const code = typeof rawCode === 'string' ? rawCode.replace(/\s/g, '') : '';
    if (!email || !/^\d{6}$/.test(code)) return { error: 'bad_code', status: 400 };
    const key = `code:${email}`;
    const rec = await this.kv.get<CodeRec>(key);
    const now = this.now();
    if (!rec || rec.hash === '' || now > rec.expires) return { error: 'expired', status: 400 };
    if (!same(rec.hash, await sha256(`${email}:${code}`))) {
      rec.tries += 1;
      // Trop d'essais : le code est brûlé (on garde le compteur d'envois pour la limite horaire)
      if (rec.tries >= CODE_MAX_TRIES) Object.assign(rec, { hash: '', expires: 0 });
      await this.kv.put(key, rec);
      return { error: rec.hash ? 'wrong_code' : 'expired', status: 400 };
    }
    // Code utilisé : un autre appareil peut demander le sien tout de suite (la limite horaire reste)
    await this.kv.put(key, { ...rec, hash: '', expires: 0, sentAt: 0 });
    let created = false;
    let id = await this.kv.get<string>(`email:${email}`);
    let account = id ? await this.kv.get<AccountRec>(`acct:${id}`) : undefined;
    if (!account) {
      id = `a${randomToken(12)}`;
      account = { id, email, created: now, data: null, updated: 0 };
      await this.kv.put(`acct:${id}`, account);
      await this.kv.put(`email:${email}`, id);
      created = true;
    }
    const token = randomToken();
    await this.kv.put(`sess:${await sha256(token)}`, { accountId: account.id, expires: now + SESSION_TTL_MS } satisfies SessionRec);
    return { token, account, created };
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

  async save(account: AccountRec, data: unknown): Promise<{ updated: number } | Fail> {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return { error: 'bad_data', status: 400 };
    const entries = Object.entries(data as Record<string, unknown>);
    if (entries.some(([k, v]) => !k.startsWith('bikecake.') || typeof v !== 'string')) return { error: 'bad_data', status: 400 };
    if (new TextEncoder().encode(JSON.stringify(data)).length > DATA_MAX_BYTES) return { error: 'too_big', status: 413 };
    const updated = this.now();
    await this.kv.put(`acct:${account.id}`, { ...account, data: data as Record<string, string>, updated } satisfies AccountRec);
    return { updated };
  }

  async logout(sessionKey: string): Promise<void> {
    await this.kv.delete(sessionKey);
  }

  /** Supprime le compte et ses données (les autres sessions deviennent invalides : le compte n'existe plus). */
  async remove(account: AccountRec, sessionKey: string): Promise<void> {
    await this.kv.delete(`acct:${account.id}`);
    await this.kv.delete(`email:${account.email}`);
    await this.kv.delete(sessionKey);
  }
}

export const isFail = (x: unknown): x is Fail => !!x && typeof x === 'object' && 'error' in x;
