import type { UserRole } from '@shared/constants';
import type { InventorySyncHub } from './durable-objects/inventory-sync-hub';

export interface Env {
  DB: D1Database;
  MEDIA_BUCKET?: R2Bucket;
  MEDIA_KV?: KVNamespace;
  INVENTORY_SYNC_HUB?: DurableObjectNamespace<InventorySyncHub>;
  ASSETS?: Fetcher;
  APP_ENV?: string;
  COMPANY_NAME?: string;
  ENABLE_DEMO_QUICK_LOGIN?: string;
  SESSION_SECRET?: string;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  status: 'active' | 'inactive';
  avatarUrl: string | null;
}

export interface AppVariables {
  user: AuthUser | null;
  sessionId: string | null;
}

export type AppEnv = {
  Bindings: Env;
  Variables: AppVariables;
};
