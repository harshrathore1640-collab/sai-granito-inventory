import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import type { AppEnv } from './types';
import { attachAuthMiddleware } from './lib/auth';
import { authRoutes } from './routes/auth';
import { dashboardRoutes } from './routes/dashboard';
import { materialsRoutes } from './routes/materials';
import { lotsRoutes } from './routes/lots';
import { stockRoutes } from './routes/stock';
import { warehousesRoutes } from './routes/warehouses';
import { reportsRoutes } from './routes/reports';
import { importExportRoutes } from './routes/import-export';
import { mediaApiRoutes, mediaPublicRoutes } from './routes/media';
import { usersRoutes } from './routes/users';
import { notificationsRoutes, settingsRoutes, syncRoutes } from './routes/settings';
export { InventorySyncHub } from './durable-objects/inventory-sync-hub';

const app = new Hono<AppEnv>();

const applySecureHeaders = secureHeaders({
  crossOriginResourcePolicy: 'same-origin',
});

app.use('/api/*', async (c, next) => {
  if (c.req.header('Upgrade')?.toLowerCase() === 'websocket') {
    await next();
    return;
  }
  return applySecureHeaders(c, next);
});
app.use('/api/*', attachAuthMiddleware);

app.get('/api/health', (c) => {
  return c.json({
    ok: true,
    service: 'sai-granito-inventory',
    timestamp: new Date().toISOString(),
  });
});

app.route('/api/auth', authRoutes);
app.route('/api/dashboard', dashboardRoutes);
app.route('/api/materials', materialsRoutes);
app.route('/api/lots', lotsRoutes);
app.route('/api/stock', stockRoutes);
app.route('/api/warehouses', warehousesRoutes);
app.route('/api/reports', reportsRoutes);
app.route('/api/import', importExportRoutes);
app.route('/api/media', mediaApiRoutes);
app.route('/api/users', usersRoutes);
app.route('/api/settings', settingsRoutes);
app.route('/api/notifications', notificationsRoutes);
app.route('/api/sync', syncRoutes);

app.route('/media', mediaPublicRoutes);

app.onError((err, c) => {
  console.error('Unhandled worker error:', err);
  return c.json(
    {
      error: err instanceof Error ? err.message : 'Internal server error',
    },
    500,
  );
});

app.all('*', async (c) => {
  if (c.env.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return c.notFound();
});

export default app;
