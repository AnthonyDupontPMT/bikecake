// Durable Object « lien capteur » : relie un téléphone capteur à l'écran de la sortie (voir sensorCore.ts).
// WebSockets en hibernation : rien ne coûte quand personne ne pédale. Rien n'est stocké.

import { MAX_PER_CHANNEL, parseSensorIn, route, type Role, type SensorOut } from './sensorCore';

export class SensorLink {
  constructor(private readonly ctx: CfDurableObjectState) {}

  async fetch(req: Request): Promise<Response> {
    if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('WebSocket attendu', { status: 426 });
    const role: Role = new URL(req.url).searchParams.get('role') === 'sensor' ? 'sensor' : 'display';
    if (this.ctx.getWebSockets().length >= MAX_PER_CHANNEL) return new Response('Trop d’appareils sur ce lien', { status: 429 });
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ role });
    // l'écran apprend tout de suite si un capteur est déjà là ; les écrans apprennent l'arrivée d'un capteur
    if (role === 'display') server.send(JSON.stringify({ t: 'sensor', on: this.count('sensor', server) > 0 } satisfies SensorOut));
    else this.send('display', { t: 'sensor', on: true });
    return new Response(null, { status: 101, webSocket: client } as ResponseInit & { webSocket: CfWebSocket });
  }

  private roleOf(ws: CfWebSocket): Role | null {
    return (ws.deserializeAttachment() as { role: Role } | null)?.role ?? null;
  }

  private count(role: Role, except?: CfWebSocket): number {
    return this.ctx.getWebSockets().filter((ws) => ws !== except && this.roleOf(ws) === role).length;
  }

  private send(role: Role, msg: SensorOut, except?: CfWebSocket): void {
    const data = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except || this.roleOf(ws) !== role) continue;
      try {
        ws.send(data);
      } catch {
        /* fermé entre-temps */
      }
    }
  }

  async webSocketMessage(ws: CfWebSocket, raw: string | ArrayBuffer): Promise<void> {
    const msg = parseSensorIn(raw);
    const role = this.roleOf(ws);
    if (!msg || !role) return;
    const r = route(msg, role, Date.now());
    if (r.reply) ws.send(JSON.stringify(r.reply));
    if (r.toDisplays) this.send('display', r.toDisplays);
  }

  async webSocketClose(ws: CfWebSocket): Promise<void> {
    if (this.roleOf(ws) === 'sensor' && this.count('sensor', ws) === 0) this.send('display', { t: 'sensor', on: false }, ws);
    ws.serializeAttachment(null);
  }

  async webSocketError(ws: CfWebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }
}
