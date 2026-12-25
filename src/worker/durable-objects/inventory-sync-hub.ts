import { DurableObject } from 'cloudflare:workers';
import type { Env } from '../types';

export interface SyncSessionAttachment {
  sessionId: string;
  userId: string;
  userName: string;
  role: string;
  connectedAt: string;
}

export interface StockSyncEvent {
  id: string;
  action: string;
  lotId?: string;
  materialId?: string;
  actorName?: string;
  summary?: string;
  createdAt: string;
}

interface StoredSyncRow {
  [key: string]: SqlStorageValue;
  id: string;
  action: string;
  lot_id: string | null;
  material_id: string | null;
  actor_name: string | null;
  summary: string | null;
  created_at: string;
}

/**
 * Hibernatable WebSocket Durable Object for broadcasting real-time stock, hold,
 * and catalog changes across all connected Sai Granito Admin and Salesman sessions.
 */
export class InventorySyncHub extends DurableObject<Env> {
  private sessions: Map<WebSocket, SyncSessionAttachment>;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sessions = new Map();

    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS sync_events (
          id TEXT PRIMARY KEY,
          action TEXT NOT NULL,
          lot_id TEXT,
          material_id TEXT,
          actor_name TEXT,
          summary TEXT,
          created_at TEXT NOT NULL
        )
      `);
    });

    // Restore hibernated WebSocket attachments on wake-up
    for (const ws of this.ctx.getWebSockets()) {
      const attachment = ws.deserializeAttachment() as SyncSessionAttachment | null;
      if (attachment) {
        this.sessions.set(ws, attachment);
      }
    }

    // Respond to client keepalive pings without waking the DO from hibernation
    this.ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair('ping', 'pong'),
    );
  }

  async fetch(request: Request): Promise<Response> {
    const upgrade = request.headers.get('Upgrade');
    if (!upgrade || upgrade.toLowerCase() !== 'websocket') {
      return new Response('Expected Upgrade: websocket', { status: 426 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    this.ctx.acceptWebSocket(server);

    const attachment: SyncSessionAttachment = {
      sessionId: crypto.randomUUID(),
      userId: request.headers.get('x-sg-user-id') ?? 'unknown',
      userName: request.headers.get('x-sg-user-name') ?? 'User',
      role: request.headers.get('x-sg-user-role') ?? 'salesman',
      connectedAt: new Date().toISOString(),
    };

    server.serializeAttachment(attachment);
    this.sessions.set(server, attachment);

    const latest = this.getLatestEvent();
    try {
      server.send(
        JSON.stringify({
          type: 'WELCOME',
          connectedClients: this.ctx.getWebSockets().length,
          latestEvent: latest,
        }),
      );
    } catch {
      // Ignore send failure on newly opened socket
    }

    return new Response(null, { status: 101, webSocket: client });
  }

  async publishStockEvent(
    input: Omit<StockSyncEvent, 'id' | 'createdAt'> & { id?: string; createdAt?: string },
  ): Promise<{ eventId: string; deliveredCount: number }> {
    const event: StockSyncEvent = {
      id: input.id ?? `evt_${crypto.randomUUID().slice(0, 12)}`,
      action: input.action,
      lotId: input.lotId,
      materialId: input.materialId,
      actorName: input.actorName,
      summary: input.summary,
      createdAt: input.createdAt ?? new Date().toISOString(),
    };

    // Persist first before broadcasting
    this.ctx.storage.sql.exec(
      `INSERT OR REPLACE INTO sync_events (id, action, lot_id, material_id, actor_name, summary, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      event.id,
      event.action,
      event.lotId ?? null,
      event.materialId ?? null,
      event.actorName ?? null,
      event.summary ?? null,
      event.createdAt,
    );

    // Keep table bounded to latest 100 events
    this.ctx.storage.sql.exec(
      `DELETE FROM sync_events WHERE id NOT IN (
         SELECT id FROM sync_events ORDER BY created_at DESC LIMIT 100
       )`,
    );

    const sockets = this.ctx.getWebSockets();
    const payload = JSON.stringify({
      type: 'STOCK_SYNC',
      connectedClients: sockets.length,
      event,
    });

    let deliveredCount = 0;
    for (const ws of sockets) {
      try {
        ws.send(payload);
        deliveredCount++;
      } catch {
        this.sessions.delete(ws);
      }
    }

    return { eventId: event.id, deliveredCount };
  }

  async getStats(): Promise<{
    connectedClients: number;
    recentEvents: StockSyncEvent[];
  }> {
    const rows = this.ctx.storage.sql
      .exec<StoredSyncRow>(
        `SELECT id, action, lot_id, material_id, actor_name, summary, created_at
         FROM sync_events
         ORDER BY created_at DESC
         LIMIT 20`,
      )
      .toArray();

    return {
      connectedClients: this.ctx.getWebSockets().length,
      recentEvents: rows.map((r) => ({
        id: r.id,
        action: r.action,
        lotId: r.lot_id ?? undefined,
        materialId: r.material_id ?? undefined,
        actorName: r.actor_name ?? undefined,
        summary: r.summary ?? undefined,
        createdAt: r.created_at,
      })),
    };
  }

  private getLatestEvent(): StockSyncEvent | null {
    const rows = this.ctx.storage.sql
      .exec<StoredSyncRow>(
        `SELECT id, action, lot_id, material_id, actor_name, summary, created_at
         FROM sync_events
         ORDER BY created_at DESC
         LIMIT 1`,
      )
      .toArray();
    const r = rows[0];
    if (!r) return null;
    return {
      id: r.id,
      action: r.action,
      lotId: r.lot_id ?? undefined,
      materialId: r.material_id ?? undefined,
      actorName: r.actor_name ?? undefined,
      summary: r.summary ?? undefined,
      createdAt: r.created_at,
    };
  }

  async webSocketMessage(ws: WebSocket, message: ArrayBuffer | string): Promise<void> {
    if (typeof message !== 'string') return;
    try {
      const parsed = JSON.parse(message) as { type?: string };
      if (parsed.type === 'RESYNC') {
        ws.send(
          JSON.stringify({
            type: 'WELCOME',
            connectedClients: this.ctx.getWebSockets().length,
            latestEvent: this.getLatestEvent(),
          }),
        );
      }
    } catch {
      // Ignore unrecognized text frames
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    this.sessions.delete(ws);
    try {
      ws.close(code, reason);
    } catch {
      // Already closed
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.sessions.delete(ws);
    try {
      ws.close(1011, 'WebSocket error');
    } catch {
      // Already closed
    }
  }
}
