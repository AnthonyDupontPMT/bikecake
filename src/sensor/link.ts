// Lien téléphone capteur ↔ écran de la sortie, par le serveur (WebSocket /api/sensor).
// Même compte : le jeton de session suffit. Sinon : un code de 6 caractères affiché par l'écran.

export type LinkKey = { token: string } | { code: string };
export type LinkStatus = 'connecting' | 'open' | 'closed';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sans O, 0, I, 1 (faciles à confondre)

export function newCode(rand: () => number = Math.random): string {
  let s = '';
  for (let i = 0; i < 6; i++) s += ALPHABET[Math.floor(rand() * ALPHABET.length)];
  return s;
}

export const normCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

export function linkUrl(key: LinkKey, role: 'sensor' | 'display', base: Location | URL = location): string {
  const proto = base.protocol === 'https:' ? 'wss' : 'ws';
  const q = new URLSearchParams({ role, ...('token' in key ? { token: key.token } : { code: key.code }) });
  return `${proto}://${base.host}/api/sensor?${q}`;
}

/** Une connexion qui se rétablit toute seule (1, 2, 4… s, jusqu'à 15 s). */
export class SensorLinkClient {
  private ws: WebSocket | null = null;
  private tries = 0;
  private stopped = false;
  private timer?: ReturnType<typeof setTimeout>;
  private ping?: ReturnType<typeof setInterval>;
  onMessage: (m: Record<string, unknown>) => void = () => undefined;
  onStatus: (s: LinkStatus) => void = () => undefined;

  constructor(
    private readonly key: LinkKey,
    private readonly role: 'sensor' | 'display',
    private readonly makeSocket: (url: string) => WebSocket = (u) => new WebSocket(u),
  ) {}

  start(): void {
    this.stopped = false;
    this.open();
  }

  send(m: Record<string, unknown>): void {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m));
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
    clearInterval(this.ping);
    this.ws?.close();
    this.ws = null;
    this.onStatus('closed');
  }

  private open(): void {
    this.onStatus('connecting');
    let ws: WebSocket;
    try {
      ws = this.makeSocket(linkUrl(this.key, this.role));
    } catch {
      this.retry();
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      this.tries = 0;
      this.onStatus('open');
      clearInterval(this.ping);
      this.ping = setInterval(() => this.send({ t: 'ping' }), 20_000);
    };
    ws.onmessage = (e) => {
      try {
        this.onMessage(JSON.parse(String(e.data)));
      } catch {
        /* ignoré */
      }
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      clearInterval(this.ping);
      this.ws = null;
      if (!this.stopped) this.retry();
    };
  }

  private retry(): void {
    this.onStatus('connecting');
    const wait = Math.min(15_000, 1000 * 2 ** this.tries++);
    this.timer = setTimeout(() => !this.stopped && this.open(), wait);
  }
}
