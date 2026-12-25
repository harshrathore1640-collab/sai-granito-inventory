export const MATERIAL_CATEGORIES = [
  'Marble',
  'Granite',
  'Quartzite',
  'Travertine',
  'Onyx',
  'Sandstone',
  'Limestone',
  'Other Natural Stones',
] as const;

export type MaterialCategory = (typeof MATERIAL_CATEGORIES)[number];

export const STONE_COLORS = [
  'Beige / Cream',
  'White',
  'Black',
  'Grey',
  'Gold',
  'Brown',
  'Green',
  'Blue',
  'Red',
  'Pink',
  'Multi',
] as const;

export type StoneColor = (typeof STONE_COLORS)[number];

export const LOT_THICKNESSES_MM = [16, 18, 20, 25, 30] as const;

export const LOT_PROCESSES = [
  'Polished',
  'Honed',
  'Leather',
  'Flamed',
  'Brushed',
  'Sandblasted',
  'Natural',
] as const;

export const QUANTITY_UNITS = ['sq_ft', 'sq_m', 'slabs', 'blocks'] as const;
export type QuantityUnit = (typeof QUANTITY_UNITS)[number];

export const QUANTITY_UNIT_META: Record<
  QuantityUnit,
  { code: QuantityUnit; label: string; shortLabel: string; plural: string }
> = {
  sq_ft: { code: 'sq_ft', label: 'Square Feet (sq. ft.)', shortLabel: 'sq. ft.', plural: 'sq. ft.' },
  sq_m: { code: 'sq_m', label: 'Square Meters (sq. m.)', shortLabel: 'sq. m.', plural: 'sq. m.' },
  slabs: { code: 'slabs', label: 'Slabs', shortLabel: 'slabs', plural: 'slabs' },
  blocks: { code: 'blocks', label: 'Blocks', shortLabel: 'blocks', plural: 'blocks' },
};

export const MATERIAL_STATUSES = ['active', 'archived'] as const;
export type MaterialStatus = (typeof MATERIAL_STATUSES)[number];

export const LOT_STATUSES = [
  'available',
  'low_stock',
  'held',
  'out_of_stock',
  'archived',
] as const;
export type LotStatus = (typeof LOT_STATUSES)[number];

export const STOCK_ACTIONS = [
  'STOCK_IN',
  'HOLD',
  'RELEASE',
  'SOLD',
  'SELL_RESERVED',
] as const;
export type StockAction = (typeof STOCK_ACTIONS)[number];

export const HOLD_STATUSES = [
  'active',
  'partially_fulfilled',
  'released',
  'sold',
  'expired',
] as const;
export type HoldStatus = (typeof HOLD_STATUSES)[number];

export const USER_ROLES = ['admin', 'salesman'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const HEATMAP_AISLES = [1, 2, 3, 4, 5] as const;
export const HEATMAP_BAYS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const;

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/webp',
  'image/jpeg',
  'image/png',
  'image/avif',
] as const;

export const ALLOWED_VIDEO_MIME_TYPES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
] as const;
