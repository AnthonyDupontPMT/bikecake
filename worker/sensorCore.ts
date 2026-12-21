// Capteur téléphone : un téléphone (dans une poche ajustée ou sur la cuisse) mesure la cadence et l'envoie
// à l'appareil qui affiche la sortie (iPad, ordi, télé). Logique sans dépendance à Cloudflare (testée).
//
// Canal : « a:<compte> » si les deux appareils sont connectés au même compte, sinon « c:<code> » (code à
// 6 caractères affiché par l'écran). Le serveur ne garde rien : il relaie la cadence, c'est tout.

export const SENSOR_MAX_BYTES = 200;
export const MAX_PER_CHANNEL = 6;
export type Role = 'sensor' | 'display';

export const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;

export type SensorIn = { t: 'c'; rpm: number; q: number } | { t: 'ping' };
export type SensorOut = { t: 'c'; rpm: number; q: number; at: number } | { t: 'sensor'; on: boolean } | { t: 'pong' };

export function parseSensorIn(raw: string | ArrayBuffer): SensorIn | null {
  if (typeof raw !== 'string' || raw.length > SENSOR_MAX_BYTES) return null;
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(raw);
  } catch {
    return null;
  }
  if (m?.t === 'ping') return { t: 'ping' };
  if (m?.t !== 'c') return null;
  const rpm = typeof m.rpm === 'number' && Number.isFinite(m.rpm) ? Math.min(200, Math.max(0, Math.round(m.rpm))) : null;
  const q = typeof m.q === 'number' && Number.isFinite(m.q) ? Math.min(1, Math.max(0, Math.round(m.q * 100) / 100)) : 0;
  return rpm === null ? null : { t: 'c', rpm, q };
}

/** Ce que le serveur fait d'un message : à qui l'envoyer. Seul un capteur peut publier une cadence. */
export function route(msg: SensorIn, from: Role, now: number): { toDisplays?: SensorOut; reply?: SensorOut } {
  if (msg.t === 'ping') return { reply: { t: 'pong' } };
  if (from !== 'sensor') return {};
  return { toDisplays: { t: 'c', rpm: msg.rpm, q: msg.q, at: now } };
}

/** Nom du canal, ou null si la demande n'est pas valable. */
export function channelFor(opts: { accountId?: string | null; code?: string | null }): string | null {
  if (opts.accountId && /^[\w-]{6,64}$/.test(opts.accountId)) return `a:${opts.accountId}`;
  if (opts.code && CODE_RE.test(opts.code)) return `c:${opts.code}`;
  return null;
}
