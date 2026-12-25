# Sai Granito — Enterprise Stone Inventory Management System

Production-ready multi-lot inventory management application for **Sai Granito Natural Stone Exports** built on **React, TypeScript, Vite, Tailwind CSS, Hono, Cloudflare Workers, Cloudflare D1 (Drizzle ORM), and Cloudflare R2**.

## Key Architecture & Features

- **Material → Multi-Lot Hierarchy**: Search by stone name, SKU, origin, or lot number (e.g., `Ottoman Marble` → `OTT-001`, `OTT-002`, `OTT-003`) with per-lot thickness, surface process, slab dimensions, warehouse rack location, and stock quantities.
- **Transactional Stock Operations (D1 ACID Batches + SQL `CHECK` Constraints)**:
  - `STOCK_IN` (existing lot or new lot + SheetJS Excel/CSV bulk import)
  - `HOLD` (reserve available stock for a customer/project)
  - `RELEASE` (return held reservation back to available)
  - `SOLD` (direct sale from available stock)
  - `SELL_RESERVED` (convert a specific reservation into a sale without decreasing available stock again)
  - Supports fractional quantities (up to 4 decimal places) with scaled integer math (`src/shared/quantity.ts`) and strict unit isolation (`sq_ft`, `sq_m`, `slabs`, `blocks`).
- **Role-Based Access Control (Admin & Salesman)**:
  - Server-side `HttpOnly` cookie sessions (`PBKDF2-SHA256` password hashing) and `requireRole()` middleware.
  - Restricted Admin pages (`Stock In`, `Reports & Analytics`, `User Management`, `Settings`) are hidden from Salesmen in the UI and return `403` on the API.
  - Salesmen see their own holds/sales and can only release or convert their own reservations.
- **Media Optimization & Cloudflare Edge Delivery**:
  - Client-side WebP resizing/compression (`src/client/lib/image-optimizer.ts`) + video upload stored in **Cloudflare Workers KV (`MEDIA_KV`)** with Cloudflare Edge Cache (`caches.default`) and immutable cache headers (`/media/*`), with automatic **Cloudflare R2 (`MEDIA_BUCKET`)** support if an R2 bucket is enabled and bound.
- **Real-Time Live Sync (Durable Objects)**:
  - Hibernatable WebSocket Durable Object (`InventorySyncHub`) with SQLite persistence broadcasting live stock updates across all connected Admin and Salesman sessions (`/api/sync/ws`).
- **WhatsApp Sharing & SheetJS Excel**:
  - Built-in WhatsApp specification + image share modal (`src/client/components/stone/WhatsAppShareModal.tsx`).
  - Excel (`.xlsx` / `.csv`) export and validated bulk import (`src/client/lib/excel.ts`).

## Local Development

```bash
# 1. Install dependencies
npm install

# 2. Generate D1 seed SQL (450 materials, 901 lots, holds, transactions)
npm run db:seed:gen

# 3. Apply D1 migrations and seed local SQLite D1
npm run db:reset:local

# 4. Run full-stack dev server (Vite + Cloudflare Worker + local D1/R2)
npm run dev
```

### Demo Credentials (when `ENABLE_DEMO_QUICK_LOGIN="true"`)

- **Admin**: `admin@saigranito.com` / `Admin@1234`
- **Salesman**: `sales1@saigranito.com` / `Sales@1234`

## Verification

```bash
# TypeScript check
npm run typecheck

# Unit & Cloudflare Workers/D1/R2 integration tests
npm test

# Production build (Client + Worker)
npm run build

# End-to-End Playwright tests (re-seeds local D1 and runs Chromium tests)
npm run test:e2e
```

## Production Deployment (Cloudflare)

1. Create D1 database and R2 bucket in Cloudflare:
   ```bash
   npx wrangler d1 create sai-granito-db
   npx wrangler r2 bucket create sai-granito-media
   ```
2. Update `database_id` in `wrangler.jsonc` and set `ENABLE_DEMO_QUICK_LOGIN="false"` for production.
3. Apply migrations remotely:
   ```bash
   npx wrangler d1 migrations apply sai-granito-db --remote
   ```
4. Build and deploy:
   ```bash
   npm run deploy
   ```
