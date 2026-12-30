import type { Response } from 'express';

export type SseEventType =
  | 'connected'
  | 'incident:created'
  | 'incident:updated'
  | 'incident:escalated'
  | 'settings:updated'
  | 'store:reset'
  | 'ping';

interface SseClient {
  id: string;
  res: Response;
}

export class SseHub {
  private clients = new Map<string, SseClient>();
  private nextId = 1;
  private heartbeat: NodeJS.Timeout;

  constructor() {
    this.heartbeat = setInterval(() => {
      this.broadcast('ping', { ts: new Date().toISOString() });
    }, 25_000);
    // Allow process to exit cleanly during tests or shutdown
    this.heartbeat.unref();
  }

  addClient(res: Response): string {
    const id = `sse-${this.nextId++}`;
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    this.clients.set(id, { id, res });
    this.sendToClient(res, 'connected', { clientId: id, activeClients: this.clients.size });

    res.on('close', () => {
      this.clients.delete(id);
    });
    return id;
  }

  getClientCount(): number {
    return this.clients.size;
  }

  broadcast(event: SseEventType, payload: unknown): number {
    let delivered = 0;
    for (const [id, client] of this.clients.entries()) {
      try {
        this.sendToClient(client.res, event, payload);
        delivered += 1;
      } catch {
        this.clients.delete(id);
      }
    }
    return delivered;
  }

  private sendToClient(res: Response, event: SseEventType, payload: unknown): void {
    res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
  }

  dispose(): void {
    clearInterval(this.heartbeat);
    for (const client of this.clients.values()) {
      client.res.end();
    }
    this.clients.clear();
  }
}
