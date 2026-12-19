// Durable Object « salle » : une sortie en ligne (une route ouverte, ou une sortie de groupe).
// WebSockets en mode « hibernation » : la salle ne coûte rien quand personne ne parle.

import { handle, parseIncoming, type Outgoing, type Rider } from './roomCore';

export class Room {
  constructor(private readonly ctx: CfDurableObjectState, _env: unknown) {}

  async fetch(req: Request): Promise<Response> {
    if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('WebSocket attendu', { status: 426 });
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(null);
    return new Response(null, { status: 101, webSocket: client } as ResponseInit & { webSocket: CfWebSocket });
  }

  private riders(except?: CfWebSocket): Rider[] {
    return this.ctx
      .getWebSockets()
      .filter((ws) => ws !== except)
      .map((ws) => ws.deserializeAttachment() as Rider | null)
      .filter((r): r is Rider => !!r);
  }

  private broadcast(msg: Outgoing, except: CfWebSocket): void {
    const data = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === except || !ws.deserializeAttachment()) continue;
      try {
        ws.send(data);
      } catch {
        /* connexion fermée entre-temps */
      }
    }
  }

  async webSocketMessage(ws: CfWebSocket, raw: string | ArrayBuffer): Promise<void> {
    const msg = parseIncoming(raw);
    if (!msg) return;
    const self = ws.deserializeAttachment() as Rider | null;
    const res = handle(msg, self, this.riders(ws), Date.now());
    if (res.reply) ws.send(JSON.stringify(res.reply));
    if (res.reject) {
      ws.close(1008, res.reply && res.reply.t === 'error' ? res.reply.code : 'refus');
      return;
    }
    if (res.self) ws.serializeAttachment(res.self);
    if (res.broadcast) this.broadcast(res.broadcast, ws);
  }

  async webSocketClose(ws: CfWebSocket): Promise<void> {
    const self = ws.deserializeAttachment() as Rider | null;
    if (self) this.broadcast({ t: 'leave', id: self.id }, ws);
    ws.serializeAttachment(null);
  }

  async webSocketError(ws: CfWebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }
}
