import type { Env } from '../types';
import { generateId } from './crypto';

export const GLOBAL_SYNC_HUB_NAME = 'sai-granito-global-hub';

export async function publishSyncEvent(
  env: Env,
  params: {
    action: string;
    lotId?: string;
    materialId?: string;
    actorName?: string;
    summary?: string;
  },
): Promise<void> {
  if (!env.INVENTORY_SYNC_HUB) return;
  try {
    const stub = env.INVENTORY_SYNC_HUB.getByName(GLOBAL_SYNC_HUB_NAME);
    await stub.publishStockEvent(params);
  } catch (err) {
    console.warn('InventorySyncHub broadcast skipped:', err);
  }
}

export async function bumpSyncState(
  d1: D1Database,
  action: string,
  env?: Env,
  details?: { lotId?: string; materialId?: string; actorName?: string; summary?: string },
): Promise<void> {
  const now = new Date().toISOString();
  await d1
    .prepare(
      `INSERT INTO sync_state (id, version, last_action, updated_at)
       VALUES (1, 1, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         version = sync_state.version + 1,
         last_action = excluded.last_action,
         updated_at = excluded.updated_at`,
    )
    .bind(action, now)
    .run();

  if (env) {
    await publishSyncEvent(env, {
      action,
      ...details,
    });
  }
}

export async function createNotification(
  d1: D1Database,
  params: {
    targetRole?: 'all' | 'admin' | 'salesman';
    targetUserId?: string | null;
    type: 'low_stock' | 'out_of_stock' | 'hold_created' | 'hold_sold' | 'stock_in' | 'system';
    title: string;
    message: string;
    entityType?: string;
    entityId?: string;
  },
): Promise<void> {
  const now = new Date().toISOString();
  await d1
    .prepare(
      `INSERT INTO notifications (
        id, target_role, target_user_id, type, title, message, entity_type, entity_id, is_read, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    )
    .bind(
      generateId('ntf'),
      params.targetRole ?? 'all',
      params.targetUserId ?? null,
      params.type,
      params.title,
      params.message,
      params.entityType ?? null,
      params.entityId ?? null,
      now,
    )
    .run();
}
