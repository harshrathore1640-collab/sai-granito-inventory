import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  real,
  sqliteTable,
  text,
} from 'drizzle-orm/sqlite-core';

export const users = sqliteTable(
  'users',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    phone: text('phone').notNull().default(''),
    passwordHash: text('password_hash').notNull(),
    role: text('role', { enum: ['admin', 'salesman'] }).notNull(),
    status: text('status', { enum: ['active', 'inactive'] }).notNull().default('active'),
    avatarUrl: text('avatar_url'),
    lastLoginAt: text('last_login_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('idx_users_role_status').on(t.role, t.status)],
);

export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: text('expires_at').notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('idx_sessions_user_id').on(t.userId)],
);

export const warehouses = sqliteTable(
  'warehouses',
  {
    id: text('id').primaryKey(),
    code: text('code').notNull().unique(),
    name: text('name').notNull(),
    city: text('city').notNull(),
    address: text('address').notNull().default(''),
    managerName: text('manager_name').notNull().default(''),
    phone: text('phone').notNull().default(''),
    aisleCount: integer('aisle_count').notNull().default(5),
    rackCount: integer('rack_count').notNull().default(8),
    capacitySqFt: real('capacity_sq_ft').notNull().default(100000),
    status: text('status', { enum: ['active', 'inactive'] }).notNull().default('active'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [index('idx_warehouses_status').on(t.status)],
);

export const materials = sqliteTable(
  'materials',
  {
    id: text('id').primaryKey(),
    sku: text('sku').notNull().unique(),
    name: text('name').notNull(),
    category: text('category').notNull(),
    color: text('color').notNull(),
    origin: text('origin').notNull(),
    description: text('description').notNull().default(''),
    primaryImageUrl: text('primary_image_url'),
    additionalImages: text('additional_images').notNull().default('[]'),
    videos: text('videos').notNull().default('[]'),
    reorderLevel: real('reorder_level').notNull().default(250),
    defaultUnit: text('default_unit', { enum: ['sq_ft', 'sq_m', 'slabs', 'blocks'] })
      .notNull()
      .default('sq_ft'),
    status: text('status', { enum: ['active', 'archived'] }).notNull().default('active'),
    archivedAt: text('archived_at'),
    createdBy: text('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    index('idx_materials_name').on(t.name),
    index('idx_materials_category_status').on(t.category, t.status),
    index('idx_materials_color').on(t.color),
    index('idx_materials_created_at').on(t.createdAt),
  ],
);

export const lots = sqliteTable(
  'lots',
  {
    id: text('id').primaryKey(),
    lotNumber: text('lot_number').notNull().unique(),
    materialId: text('material_id')
      .notNull()
      .references(() => materials.id, { onDelete: 'restrict' }),
    thicknessMm: real('thickness_mm').notNull(),
    process: text('process').notNull(),
    lengthInches: real('length_inches'),
    widthInches: real('width_inches'),
    slabCount: integer('slab_count').notNull().default(0),
    quantityUnit: text('quantity_unit', { enum: ['sq_ft', 'sq_m', 'slabs', 'blocks'] })
      .notNull()
      .default('sq_ft'),
    initialQty: real('initial_qty').notNull(),
    availableQty: real('available_qty').notNull(),
    heldQty: real('held_qty').notNull().default(0),
    soldQty: real('sold_qty').notNull().default(0),
    lowStockThreshold: real('low_stock_threshold').notNull().default(200),
    warehouseId: text('warehouse_id')
      .notNull()
      .references(() => warehouses.id, { onDelete: 'restrict' }),
    rackLocation: text('rack_location').notNull(),
    aisle: integer('aisle').notNull().default(1),
    bay: text('bay').notNull().default('A'),
    photographs: text('photographs').notNull().default('[]'),
    videos: text('videos').notNull().default('[]'),
    arrivalDate: text('arrival_date').notNull(),
    supplierName: text('supplier_name').notNull().default(''),
    notes: text('notes').notNull().default(''),
    status: text('status', {
      enum: ['available', 'low_stock', 'held', 'out_of_stock', 'archived'],
    })
      .notNull()
      .default('available'),
    archivedAt: text('archived_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    index('idx_lots_material_id').on(t.materialId),
    index('idx_lots_warehouse_id').on(t.warehouseId),
    index('idx_lots_status').on(t.status),
    index('idx_lots_thickness_process').on(t.thicknessMm, t.process),
    index('idx_lots_aisle_bay').on(t.warehouseId, t.aisle, t.bay),
    check('chk_lots_initial_non_neg', sql`${t.initialQty} >= 0`),
    check('chk_lots_available_non_neg', sql`${t.availableQty} >= 0`),
    check('chk_lots_held_non_neg', sql`${t.heldQty} >= 0`),
    check('chk_lots_sold_non_neg', sql`${t.soldQty} >= 0`),
  ],
);

export const lotHolds = sqliteTable(
  'lot_holds',
  {
    id: text('id').primaryKey(),
    lotId: text('lot_id')
      .notNull()
      .references(() => lots.id, { onDelete: 'restrict' }),
    materialId: text('material_id')
      .notNull()
      .references(() => materials.id, { onDelete: 'restrict' }),
    salesmanId: text('salesman_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    customerName: text('customer_name').notNull(),
    customerPhone: text('customer_phone').notNull().default(''),
    projectRef: text('project_ref').notNull().default(''),
    initialHeldQty: real('initial_held_qty').notNull(),
    remainingHeldQty: real('remaining_held_qty').notNull(),
    convertedSoldQty: real('converted_sold_qty').notNull().default(0),
    releasedQty: real('released_qty').notNull().default(0),
    quantityUnit: text('quantity_unit', { enum: ['sq_ft', 'sq_m', 'slabs', 'blocks'] })
      .notNull()
      .default('sq_ft'),
    status: text('status', {
      enum: ['active', 'partially_fulfilled', 'released', 'sold', 'expired'],
    })
      .notNull()
      .default('active'),
    expiresAt: text('expires_at'),
    notes: text('notes').notNull().default(''),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [
    index('idx_holds_lot_id').on(t.lotId),
    index('idx_holds_salesman_id').on(t.salesmanId),
    index('idx_holds_status').on(t.status),
    check('chk_holds_initial_pos', sql`${t.initialHeldQty} > 0`),
    check('chk_holds_remaining_non_neg', sql`${t.remainingHeldQty} >= 0`),
    check('chk_holds_sold_non_neg', sql`${t.convertedSoldQty} >= 0`),
    check('chk_holds_released_non_neg', sql`${t.releasedQty} >= 0`),
  ],
);

export const stockTransactions = sqliteTable(
  'stock_transactions',
  {
    id: text('id').primaryKey(),
    lotId: text('lot_id')
      .notNull()
      .references(() => lots.id, { onDelete: 'restrict' }),
    materialId: text('material_id')
      .notNull()
      .references(() => materials.id, { onDelete: 'restrict' }),
    warehouseId: text('warehouse_id')
      .notNull()
      .references(() => warehouses.id, { onDelete: 'restrict' }),
    holdId: text('hold_id').references(() => lotHolds.id, { onDelete: 'set null' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    action: text('action', {
      enum: ['STOCK_IN', 'HOLD', 'RELEASE', 'SOLD', 'SELL_RESERVED'],
    }).notNull(),
    quantity: real('quantity').notNull(),
    quantityUnit: text('quantity_unit', { enum: ['sq_ft', 'sq_m', 'slabs', 'blocks'] })
      .notNull()
      .default('sq_ft'),
    availableBefore: real('available_before').notNull(),
    availableAfter: real('available_after').notNull(),
    heldBefore: real('held_before').notNull(),
    heldAfter: real('held_after').notNull(),
    soldBefore: real('sold_before').notNull(),
    soldAfter: real('sold_after').notNull(),
    sourceOrCustomer: text('source_or_customer').notNull().default(''),
    reason: text('reason').notNull().default(''),
    referenceNo: text('reference_no').notNull().default(''),
    remarks: text('remarks').notNull().default(''),
    createdAt: text('created_at').notNull(),
  },
  (t) => [
    index('idx_tx_lot_id').on(t.lotId),
    index('idx_tx_material_id').on(t.materialId),
    index('idx_tx_user_id').on(t.userId),
    index('idx_tx_action_created').on(t.action, t.createdAt),
    index('idx_tx_created_at').on(t.createdAt),
    check('chk_tx_quantity_pos', sql`${t.quantity} > 0`),
  ],
);

export const mediaAssets = sqliteTable(
  'media_assets',
  {
    id: text('id').primaryKey(),
    r2Key: text('r2_key').notNull().unique(),
    entityType: text('entity_type', { enum: ['material', 'lot', 'avatar'] }).notNull(),
    entityId: text('entity_id'),
    mediaType: text('media_type', { enum: ['image', 'video'] }).notNull(),
    mimeType: text('mime_type').notNull(),
    originalFilename: text('original_filename').notNull().default(''),
    sizeBytes: integer('size_bytes').notNull(),
    width: integer('width'),
    height: integer('height'),
    uploadedBy: text('uploaded_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('idx_media_entity').on(t.entityType, t.entityId)],
);

export const notifications = sqliteTable(
  'notifications',
  {
    id: text('id').primaryKey(),
    targetRole: text('target_role', { enum: ['all', 'admin', 'salesman'] })
      .notNull()
      .default('all'),
    targetUserId: text('target_user_id'),
    type: text('type', {
      enum: ['low_stock', 'out_of_stock', 'hold_created', 'hold_sold', 'stock_in', 'system'],
    }).notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    entityType: text('entity_type'),
    entityId: text('entity_id'),
    isRead: integer('is_read').notNull().default(0),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('idx_notif_created').on(t.createdAt)],
);

export const appSettings = sqliteTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedBy: text('updated_by'),
  updatedAt: text('updated_at').notNull(),
});

export const syncState = sqliteTable('sync_state', {
  id: integer('id').primaryKey(),
  version: integer('version').notNull().default(1),
  lastAction: text('last_action').notNull().default('init'),
  updatedAt: text('updated_at').notNull(),
});
