import { z } from 'zod';
import {
  HEATMAP_AISLES,
  HEATMAP_BAYS,
  MATERIAL_CATEGORIES,
  QUANTITY_UNITS,
  STONE_COLORS,
  USER_ROLES,
} from './constants';
import { hasMaxFourDecimals } from './quantity';

export const positiveQuantitySchema = z
  .number({ error: 'Quantity must be a number' })
  .finite('Quantity must be finite')
  .gt(0, 'Quantity must be greater than zero')
  .max(10_000_000, 'Quantity exceeds maximum allowed limit')
  .refine(hasMaxFourDecimals, 'Quantity supports up to 4 decimal places');

export const nonNegativeQuantitySchema = z
  .number({ error: 'Value must be a number' })
  .finite('Value must be finite')
  .min(0, 'Value cannot be negative')
  .max(10_000_000, 'Value exceeds maximum allowed limit')
  .refine(hasMaxFourDecimals, 'Supports up to 4 decimal places');

export const mediaItemSchema = z.object({
  id: z.string().min(1),
  url: z.string().min(1),
  thumbnailUrl: z.string().optional(),
  mimeType: z.string().min(1),
  sizeBytes: z.number().int().nonnegative().optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  caption: z.string().max(200).optional(),
  title: z.string().max(200).optional(),
});

export type MediaItem = z.infer<typeof mediaItemSchema>;

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email address is required').toLowerCase(),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export const createMaterialSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(2, 'SKU is required')
    .max(40)
    .regex(/^[A-Za-z0-9_-]+$/, 'SKU may contain letters, numbers, hyphens, and underscores'),
  name: z.string().trim().min(2, 'Material name is required').max(140),
  category: z.enum(MATERIAL_CATEGORIES),
  color: z.string().trim().min(2).max(60),
  origin: z.string().trim().min(2, 'Origin is required').max(100),
  description: z.string().trim().max(2000).optional().default(''),
  primaryImageUrl: z.string().trim().max(500).optional().nullable(),
  additionalImages: z.array(mediaItemSchema).max(20).optional().default([]),
  videos: z.array(mediaItemSchema).max(10).optional().default([]),
  reorderLevel: nonNegativeQuantitySchema.optional().default(250),
  defaultUnit: z.enum(QUANTITY_UNITS).optional().default('sq_ft'),
});

export const updateMaterialSchema = createMaterialSchema.partial().extend({
  status: z.enum(['active', 'archived']).optional(),
});

export const createLotSchema = z.object({
  lotNumber: z
    .string()
    .trim()
    .min(2, 'Lot number is required')
    .max(50)
    .regex(/^[A-Za-z0-9_-]+$/, 'Lot number may contain letters, numbers, hyphens, and underscores'),
  materialId: z.string().trim().min(1, 'Material is required'),
  thicknessMm: z.number().finite().gt(0, 'Thickness must be positive').max(500),
  process: z.string().trim().min(2, 'Process/finish is required').max(60),
  lengthInches: z.number().finite().gt(0).max(500).optional().nullable(),
  widthInches: z.number().finite().gt(0).max(500).optional().nullable(),
  slabCount: z.number().int().min(0).max(100_000).optional().default(0),
  quantityUnit: z.enum(QUANTITY_UNITS).default('sq_ft'),
  initialQty: positiveQuantitySchema,
  lowStockThreshold: nonNegativeQuantitySchema.optional().default(200),
  warehouseId: z.string().trim().min(1, 'Warehouse is required'),
  rackLocation: z.string().trim().min(1, 'Rack/location is required').max(80),
  aisle: z.number().int().min(1).max(20).optional().default(1),
  bay: z.string().trim().min(1).max(4).optional().default('A'),
  photographs: z.array(mediaItemSchema).max(20).optional().default([]),
  videos: z.array(mediaItemSchema).max(10).optional().default([]),
  arrivalDate: z.string().trim().min(4).max(40).optional(),
  supplierName: z.string().trim().max(140).optional().default(''),
  notes: z.string().trim().max(1500).optional().default(''),
});

export const updateLotSchema = z.object({
  lotNumber: z
    .string()
    .trim()
    .min(2)
    .max(50)
    .regex(/^[A-Za-z0-9_-]+$/)
    .optional(),
  thicknessMm: z.number().finite().gt(0).max(500).optional(),
  process: z.string().trim().min(2).max(60).optional(),
  lengthInches: z.number().finite().gt(0).max(500).optional().nullable(),
  widthInches: z.number().finite().gt(0).max(500).optional().nullable(),
  slabCount: z.number().int().min(0).max(100_000).optional(),
  lowStockThreshold: nonNegativeQuantitySchema.optional(),
  warehouseId: z.string().trim().min(1).optional(),
  rackLocation: z.string().trim().min(1).max(80).optional(),
  aisle: z.number().int().min(1).max(20).optional(),
  bay: z.string().trim().min(1).max(4).optional(),
  photographs: z.array(mediaItemSchema).max(20).optional(),
  videos: z.array(mediaItemSchema).max(10).optional(),
  arrivalDate: z.string().trim().max(40).optional(),
  supplierName: z.string().trim().max(140).optional(),
  notes: z.string().trim().max(1500).optional(),
  status: z.enum(['available', 'low_stock', 'held', 'out_of_stock', 'archived']).optional(),
});

export const stockHoldSchema = z.object({
  lotId: z.string().trim().min(1, 'Lot is required'),
  quantity: positiveQuantitySchema,
  customerName: z.string().trim().min(2, 'Customer / party name is required').max(140),
  customerPhone: z.string().trim().max(30).optional().default(''),
  projectRef: z.string().trim().max(120).optional().default(''),
  expiresAt: z.string().trim().max(40).optional().nullable(),
  notes: z.string().trim().max(500).optional().default(''),
});

export const stockReleaseSchema = z.object({
  holdId: z.string().trim().min(1, 'Reservation hold ID is required'),
  quantity: positiveQuantitySchema,
  reason: z.string().trim().max(300).optional().default('Reservation released'),
  notes: z.string().trim().max(500).optional().default(''),
});

export const stockSoldSchema = z.object({
  lotId: z.string().trim().min(1, 'Lot is required'),
  quantity: positiveQuantitySchema,
  customerName: z.string().trim().min(2, 'Customer / buyer name is required').max(140),
  referenceNo: z.string().trim().max(80).optional().default(''),
  reason: z.string().trim().max(300).optional().default('Direct sale from available stock'),
  notes: z.string().trim().max(500).optional().default(''),
});

export const stockSellReservedSchema = z.object({
  holdId: z.string().trim().min(1, 'Reservation hold ID is required'),
  quantity: positiveQuantitySchema,
  referenceNo: z.string().trim().max(80).optional().default(''),
  reason: z.string().trim().max(300).optional().default('Converted reserved hold to sale'),
  notes: z.string().trim().max(500).optional().default(''),
});

export const stockInExistingSchema = z.object({
  mode: z.literal('existing_lot'),
  lotId: z.string().trim().min(1, 'Lot is required'),
  quantity: positiveQuantitySchema,
  slabCountDelta: z.number().int().min(0).max(10_000).optional().default(0),
  source: z.string().trim().min(2, 'Source / supplier is required').max(140),
  reason: z.string().trim().min(2, 'Reason is required').max(300),
  referenceNo: z.string().trim().max(80).optional().default(''),
  notes: z.string().trim().max(500).optional().default(''),
});

export const stockInNewLotSchema = z.object({
  mode: z.literal('new_lot'),
  lot: createLotSchema,
  source: z.string().trim().min(2, 'Source / supplier is required').max(140),
  reason: z.string().trim().min(2, 'Reason is required').max(300),
  referenceNo: z.string().trim().max(80).optional().default(''),
});

export const stockInSchema = z.discriminatedUnion('mode', [
  stockInExistingSchema,
  stockInNewLotSchema,
]);

export const createWarehouseSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(30)
    .regex(/^[A-Za-z0-9_-]+$/),
  name: z.string().trim().min(2).max(120),
  city: z.string().trim().min(2).max(80),
  address: z.string().trim().max(300).optional().default(''),
  managerName: z.string().trim().max(100).optional().default(''),
  phone: z.string().trim().max(30).optional().default(''),
  aisleCount: z.number().int().min(1).max(20).optional().default(HEATMAP_AISLES.length),
  rackCount: z.number().int().min(1).max(26).optional().default(HEATMAP_BAYS.length),
  capacitySqFt: nonNegativeQuantitySchema.optional().default(100_000),
});

export const updateWarehouseSchema = createWarehouseSchema.partial().extend({
  status: z.enum(['active', 'inactive']).optional(),
});

export const createUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().toLowerCase(),
  phone: z.string().trim().max(30).optional().default(''),
  role: z.enum(USER_ROLES),
  password: z.string().min(6).max(128),
  status: z.enum(['active', 'inactive']).optional().default('active'),
});

export const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(30).optional(),
  role: z.enum(USER_ROLES).optional(),
  status: z.enum(['active', 'inactive']).optional(),
  password: z.string().min(6).max(128).optional(),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(30).optional().default(''),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(6),
  newPassword: z.string().min(6).max(128),
});

export const updateSettingsSchema = z.object({
  companyName: z.string().trim().min(2).max(160).optional(),
  defaultUnit: z.enum(QUANTITY_UNITS).optional(),
  defaultLowStockThreshold: nonNegativeQuantitySchema.optional(),
  defaultHoldExpiryDays: z.number().int().min(1).max(90).optional(),
  whatsappHeader: z.string().trim().max(240).optional(),
  whatsappFooter: z.string().trim().max(240).optional(),
});

export const bulkImportRowSchema = z.object({
  sku: z.string().trim().min(2).max(40),
  materialName: z.string().trim().min(2).max(140),
  category: z.enum(MATERIAL_CATEGORIES),
  color: z.string().trim().min(2).max(60).default(STONE_COLORS[0]),
  origin: z.string().trim().min(2).max(100).default('India'),
  lotNumber: z.string().trim().min(2).max(50),
  thicknessMm: z.coerce.number().finite().gt(0).max(500),
  process: z.string().trim().min(2).max(60),
  lengthInches: z.coerce.number().finite().gt(0).max(500).optional(),
  widthInches: z.coerce.number().finite().gt(0).max(500).optional(),
  slabCount: z.coerce.number().int().min(0).max(100_000).default(0),
  quantityUnit: z.enum(QUANTITY_UNITS).default('sq_ft'),
  quantity: positiveQuantitySchema,
  warehouseCode: z.string().trim().min(2).max(30),
  rackLocation: z.string().trim().min(1).max(80).default('Aisle 1 - Rack A'),
  supplierName: z.string().trim().max(140).optional().default('Bulk Excel Import'),
  notes: z.string().trim().max(500).optional().default(''),
});

export type BulkImportRow = z.infer<typeof bulkImportRowSchema>;
