// Types minimaux du runtime Cloudflare Workers utilisés par la salle (évite de mélanger les types DOM et Workers).
interface CfWebSocket {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  serializeAttachment(value: unknown): void;
  deserializeAttachment(): unknown;
}
interface CfDurableObjectState {
  acceptWebSocket(ws: CfWebSocket): void;
  getWebSockets(): CfWebSocket[];
}
interface CfDurableObjectNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(req: Request): Promise<Response> };
}
declare const WebSocketPair: { new (): { 0: CfWebSocket; 1: CfWebSocket } };
