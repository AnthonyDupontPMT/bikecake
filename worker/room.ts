// Durable Object « salle » : une sortie en ligne (une route ouverte, ou une sortie de groupe).
// WebSockets en mode « hibernation » : la salle ne coûte rien quand personne ne parle.

import { RACE_OPEN_MS, announceRace, handle, parseIncoming, recordFinish, type Outgoing, type RaceInfo, type Rider, type ServerResult } from './roomCore';

export class Room {
  private readonly relaxed: boolean;

  constructor(private readonly ctx: CfDurableObjectState, env: { DEV_RELAX_RACE_CHECKS?: string }) {
    this.relaxed = env?.DEV_RELAX_RACE_CHECKS === '1';
  }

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

  private async currentRace(now: number): Promise<RaceInfo | undefined> {
    const race = await this.ctx.storage.get<RaceInfo>('race');
    return race && now - race.startAt < RACE_OPEN_MS ? race : undefined;
  }

  private broadcast(msg: Outgoing, except: CfWebSocket | null): void {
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
    const now = Date.now();
    if (self && msg.t === 'race') {
      const r = announceRace(msg, self, await this.currentRace(now), now);
      if (r.error) return ws.send(JSON.stringify(r.error));
      await this.ctx.storage.put('race', r.race);
      await this.ctx.storage.put(`results:${r.race!.id}`, []);
      this.broadcast({ t: 'race', race: r.race! }, null);
      return;
    }
    if (self && msg.t === 'finish') {
      const race = await this.currentRace(now);
      const key = `results:${msg.raceId}`;
      const list = (await this.ctx.storage.get<ServerResult[]>(key)) ?? [];
      const r = recordFinish(msg, self, race, list, now, this.relaxed);
      if (r.error) return ws.send(JSON.stringify(r.error));
      await this.ctx.storage.put(key, r.results);
      this.broadcast({ t: 'results', raceId: msg.raceId, results: r.results! }, null);
      return;
    }
    const res = handle(msg, self, this.riders(ws), now);
    if (res.reply?.t === 'welcome') {
      const race = await this.currentRace(now);
      if (race) {
        res.reply.race = race;
        res.reply.results = (await this.ctx.storage.get<ServerResult[]>(`results:${race.id}`)) ?? [];
      }
    }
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
