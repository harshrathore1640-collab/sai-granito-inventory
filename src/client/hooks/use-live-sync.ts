import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/client/lib/api';
import { queryKeys } from '@/client/lib/query-keys';

interface SyncVersionResponse {
  version: number;
  last_action: string;
  updated_at: string;
}

type WsStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline';

const CHANNEL_NAME = 'sai-granito-live-sync';

export function broadcastStockChange(reason = 'mutation') {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(CHANNEL_NAME);
      ch.postMessage({ type: 'SYNC_NOW', reason, ts: Date.now() });
      ch.close();
    }
  } catch {
    // BroadcastChannel unavailable
  }
}

export function useLiveSync(enabled: boolean) {
  const queryClient = useQueryClient();
  const lastVersionRef = useRef<number | null>(null);
  const [wsStatus, setWsStatus] = useState<WsStatus>(enabled ? 'connecting' : 'offline');
  const [connectedClients, setConnectedClients] = useState<number>(1);
  const [lastSyncEvent, setLastSyncEvent] = useState<string | null>(null);

  // Fallback polling (slow 30s heartbeat when WS connected, 6s when reconnecting)
  const { data } = useQuery({
    queryKey: queryKeys.syncVersion,
    queryFn: () => apiFetch<SyncVersionResponse>('/api/sync/version'),
    enabled,
    refetchInterval: wsStatus === 'connected' ? 30_000 : 6_000,
    refetchIntervalInBackground: false,
  });

  useEffect(() => {
    if (!enabled || !data) return;
    if (lastVersionRef.current !== null && data.version !== lastVersionRef.current) {
      void queryClient.invalidateQueries({
        predicate: (q) => q.queryKey[0] !== 'auth' && q.queryKey[0] !== 'sync',
      });
    }
    lastVersionRef.current = data.version;
  }, [data, enabled, queryClient]);

  // Real-time WebSocket connection to Hibernatable Durable Object InventorySyncHub
  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || typeof WebSocket === 'undefined') {
      setWsStatus('offline');
      return;
    }

    let disposed = false;
    let ws: WebSocket | null = null;
    let pingTimer: number | null = null;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (disposed) return;
      setWsStatus(attempt === 0 ? 'connecting' : 'reconnecting');
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/api/sync/ws`;

      try {
        ws = new WebSocket(url);
      } catch {
        scheduleReconnect();
        return;
      }

      ws.onopen = () => {
        if (disposed) return;
        attempt = 0;
        setWsStatus('connected');
        pingTimer = window.setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send('ping');
          }
        }, 25_000);
      };

      ws.onmessage = (evt) => {
        if (evt.data === 'pong') return;
        try {
          const msg = JSON.parse(String(evt.data)) as {
            type?: string;
            connectedClients?: number;
            event?: { action?: string; summary?: string };
          };
          if (typeof msg.connectedClients === 'number') {
            setConnectedClients(msg.connectedClients);
          }
          if (msg.type === 'STOCK_SYNC') {
            setLastSyncEvent(msg.event?.summary ?? msg.event?.action ?? 'Updated');
            void queryClient.invalidateQueries({
              predicate: (q) => q.queryKey[0] !== 'auth',
            });
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (pingTimer) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (!disposed) {
          scheduleReconnect();
        }
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    const scheduleReconnect = () => {
      if (disposed) return;
      setWsStatus('reconnecting');
      attempt++;
      const delayMs = Math.min(15_000, 1000 * 2 ** Math.min(attempt, 4));
      reconnectTimer = window.setTimeout(connect, delayMs);
    };

    connect();

    return () => {
      disposed = true;
      if (pingTimer) window.clearInterval(pingTimer);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, [enabled, queryClient]);

  // Same-browser instant cross-tab notification
  useEffect(() => {
    if (!enabled || typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(CHANNEL_NAME);
    ch.onmessage = () => {
      void queryClient.invalidateQueries({
        predicate: (q) => q.queryKey[0] !== 'auth',
      });
    };
    return () => ch.close();
  }, [enabled, queryClient]);

  return {
    version: data?.version ?? 1,
    lastAction: data?.last_action ?? 'init',
    updatedAt: data?.updated_at ?? null,
    wsStatus,
    connectedClients,
    lastSyncEvent,
  };
}
