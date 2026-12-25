import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Search,
  LayoutGrid,
  List,
  Download,
  ChevronDown,
  ChevronRight,
  MessageCircle,
  Archive,
  RotateCcw,
  Pencil,
  Gem,
} from 'lucide-react';
import {
  MATERIAL_CATEGORIES,
  STONE_COLORS,
  type MaterialCategory,
  type QuantityUnit,
} from '@shared/constants';
import { formatQtyWithUnit, formatUnitTotals, type UnitTotals } from '@shared/quantity';
import type { MediaItem } from '@shared/schemas';
import { apiFetch } from '@/client/lib/api';
import { queryKeys } from '@/client/lib/query-keys';
import { exportMaterialsWorkbook } from '@/client/lib/excel';
import { useAuth } from '@/client/hooks/use-auth';
import { useToast } from '@/client/hooks/use-toast';
import { broadcastStockChange } from '@/client/hooks/use-live-sync';
import { cn, getLotStatusMeta } from '@/client/lib/utils';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Input,
  Select,
  Skeleton,
} from '@/client/components/ui/primitives';
import { StoneSwatch } from '@/client/components/stone/StoneSwatch';
import {
  MaterialFormModal,
  type EditableMaterial,
} from '@/client/components/stone/MaterialFormModal';
import {
  StockActionModal,
  type StockActionTarget,
} from '@/client/components/stone/StockActionModal';
import {
  WhatsAppShareModal,
  type ShareableMaterial,
} from '@/client/components/stone/WhatsAppShareModal';

interface LotPreview {
  id: string;
  lot_number: string;
  thickness_mm: number;
  process: string;
  slab_count: number;
  quantity_unit: QuantityUnit;
  available_qty: number;
  held_qty: number;
  sold_qty: number;
  warehouse_name: string;
  rack_location: string;
  status: string;
}

interface MaterialListItem {
  id: string;
  sku: string;
  name: string;
  category: MaterialCategory;
  color: string;
  origin: string;
  description: string;
  primary_image_url: string | null;
  additionalImages: MediaItem[];
  videos: MediaItem[];
  reorder_level: number;
  default_unit: QuantityUnit;
  status: 'active' | 'archived';
  created_at: string;
  lot_count: number;
  available_sq_ft: number;
  held_sq_ft: number;
  sold_sq_ft: number;
  low_stock_lots: number;
  out_of_stock_lots: number;
  lots: LotPreview[];
  availableByUnit: UnitTotals;
  heldByUnit: UnitTotals;
  soldByUnit: UnitTotals;
}

interface MaterialsResponse {
  items: MaterialListItem[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

export function MaterialsPage() {
  const { isAdmin } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [color, setColor] = useState('all');
  const [stockStatus, setStockStatus] = useState('all');
  const [sort, setSort] = useState('name_asc');
  const [page, setPage] = useState(1);
  const [expandedIds, setExpandedIds] = useState<string[]>([]);

  const [formOpen, setFormOpen] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<EditableMaterial | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<MaterialListItem | null>(null);
  const [stockTarget, setStockTarget] = useState<StockActionTarget | null>(null);
  const [shareMaterial, setShareMaterial] = useState<ShareableMaterial | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 220);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const params = {
    search,
    category,
    color,
    stockStatus,
    sort,
    page,
    pageSize: 24,
  };

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.materials(params),
    queryFn: () => {
      const sp = new URLSearchParams();
      if (search) sp.set('search', search);
      if (category !== 'all') sp.set('category', category);
      if (color !== 'all') sp.set('color', color);
      if (stockStatus !== 'all') sp.set('stockStatus', stockStatus);
      sp.set('sort', sort);
      sp.set('page', String(page));
      sp.set('pageSize', '24');
      return apiFetch<MaterialsResponse>(`/api/materials?${sp.toString()}`);
    },
  });

  // Automatically expand lot breakdowns when actively searching so salesmen immediately see matching lots (e.g. "Ottoman")
  useEffect(() => {
    if (search && data?.items) {
      setExpandedIds(data.items.slice(0, 5).map((m) => m.id));
    }
  }, [search, data?.items]);

  const archiveMutation = useMutation({
    mutationFn: async (mat: MaterialListItem) => {
      if (mat.status === 'archived') {
        return apiFetch(`/api/materials/${mat.id}/restore`, { method: 'POST' });
      }
      return apiFetch(`/api/materials/${mat.id}`, { method: 'DELETE' });
    },
    onSuccess: async (_, mat) => {
      broadcastStockChange('material_archive');
      await queryClient.invalidateQueries();
      setArchiveTarget(null);
      toast({
        title: mat.status === 'archived' ? 'Material restored' : 'Material archived',
        description: `${mat.name} updated.`,
        variant: 'success',
      });
    },
  });

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const items = data?.items ?? [];
  const pagination = data?.pagination;

  return (
    <div className="space-y-4">
      {/* Header & Primary Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Natural Stone Materials
          </h2>
          <p className="text-xs text-slate-500">
            Search across {pagination?.total ?? 450} stone varieties with instant multi-lot visibility
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium',
                viewMode === 'table'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900',
              )}
            >
              <List className="h-3.5 w-3.5" />
              Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium',
                viewMode === 'grid'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:text-slate-900',
              )}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Grid
            </button>
          </div>

          <Button
            variant="secondary"
            onClick={() =>
              exportMaterialsWorkbook(items as unknown as Array<Record<string, unknown>>)
            }
            disabled={items.length === 0}
          >
            <Download className="h-4 w-4" />
            Export Excel
          </Button>

          {isAdmin && (
            <Button
              onClick={() => {
                setEditingMaterial(null);
                setFormOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              New Material
            </Button>
          )}
        </div>
      </div>

      {/* Filters Toolbar */}
      <Card className="p-3.5">
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <Input
              aria-label="Search materials or lot numbers"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search material, SKU, origin, or lot (e.g. Ottoman, OTT-001)..."
              className="pl-9"
            />
          </div>

          <Select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Categories</option>
            {MATERIAL_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by color"
            value={color}
            onChange={(e) => {
              setColor(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Colors</option>
            {STONE_COLORS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by stock status"
            value={stockStatus}
            onChange={(e) => {
              setStockStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Stock Statuses</option>
            <option value="in_stock">In Stock</option>
            <option value="low_stock">Low Stock Lots</option>
            <option value="out_of_stock">Out of Stock</option>
            <option value="has_holds">Has Active Holds</option>
            {isAdmin && <option value="archived">Archived</option>}
          </Select>

          <Select
            aria-label="Sort materials"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(1);
            }}
          >
            <option value="name_asc">Name (A → Z)</option>
            <option value="name_desc">Name (Z → A)</option>
            <option value="qty_desc">Available Qty (High → Low)</option>
            <option value="qty_asc">Available Qty (Low → High)</option>
            <option value="lots_desc">Most Lots</option>
            <option value="newest">Recently Added</option>
          </Select>
        </div>
      </Card>

      {/* Content */}
      {isLoading ? (
        <Card className="p-4 space-y-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </Card>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Gem}
          title="No materials match your filters"
          description="Try clearing search keywords or adjusting category/color filters."
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setSearchInput('');
                setCategory('all');
                setColor('all');
                setStockStatus('all');
              }}
            >
              Reset Filters
            </Button>
          }
        />
      ) : viewMode === 'table' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500 uppercase">
                  <th className="w-8 px-3 py-3" />
                  <th className="px-3 py-3">Material</th>
                  <th className="px-3 py-3">Category</th>
                  <th className="px-3 py-3">Color & Origin</th>
                  <th className="px-3 py-3 text-right">Lots</th>
                  <th className="px-3 py-3 text-right">Available Qty</th>
                  <th className="px-3 py-3 text-right">Held Qty</th>
                  <th className="px-3 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((mat) => {
                  const expanded = expandedIds.includes(mat.id);
                  return (
                    <React.Fragment key={mat.id}>
                      <tr className="hover:bg-slate-50/80">
                        <td className="px-3 py-3">
                          <button
                            type="button"
                            onClick={() => toggleExpand(mat.id)}
                            className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                            aria-label={`Toggle lots for ${mat.name}`}
                          >
                            {expanded ? (
                              <ChevronDown className="h-4 w-4" />
                            ) : (
                              <ChevronRight className="h-4 w-4" />
                            )}
                          </button>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-3">
                            <StoneSwatch
                              src={mat.primary_image_url}
                              alt={mat.name}
                              color={mat.color}
                              className="h-10 w-12 shrink-0"
                            />
                            <div>
                              <button
                                type="button"
                                onClick={() => navigate(`/materials/${mat.id}`)}
                                className="text-sm font-semibold text-slate-900 hover:text-blue-600 text-left"
                              >
                                {mat.name}
                              </button>
                              <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                                <span className="font-mono">{mat.sku}</span>
                                {mat.status === 'archived' && (
                                  <Badge className="border-slate-300 bg-slate-100 text-slate-600">
                                    Archived
                                  </Badge>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <Badge className="border-slate-200 bg-slate-50 text-slate-700">
                            {mat.category}
                          </Badge>
                        </td>
                        <td className="px-3 py-3 text-slate-600">
                          <div>{mat.color}</div>
                          <div className="text-[11px] text-slate-400">{mat.origin}</div>
                        </td>
                        <td className="px-3 py-3 text-right font-semibold tabular-nums text-slate-900">
                          {mat.lot_count}
                        </td>
                        <td className="px-3 py-3 text-right font-semibold tabular-nums text-slate-900">
                          {formatUnitTotals(mat.availableByUnit)}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-amber-700">
                          {formatUnitTotals(mat.heldByUnit, '—')}
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              title="Share on WhatsApp"
                              onClick={() => setShareMaterial(mat)}
                            >
                              <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                            </Button>
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => navigate(`/materials/${mat.id}`)}
                            >
                              Lots ({mat.lot_count})
                            </Button>
                            {isAdmin && (
                              <>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  title="Edit Material"
                                  onClick={() => {
                                    setEditingMaterial(mat);
                                    setFormOpen(true);
                                  }}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  title={mat.status === 'archived' ? 'Restore' : 'Archive'}
                                  onClick={() => setArchiveTarget(mat)}
                                >
                                  {mat.status === 'archived' ? (
                                    <RotateCcw className="h-3.5 w-3.5 text-blue-600" />
                                  ) : (
                                    <Archive className="h-3.5 w-3.5 text-slate-500" />
                                  )}
                                </Button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>

                      {/* Expanded Multi-Lot Drawer */}
                      {expanded && (
                        <tr className="bg-slate-50/70">
                          <td colSpan={8} className="px-6 py-3">
                            {mat.lots.length === 0 ? (
                              <p className="text-xs text-slate-500">
                                No active lots recorded for this material yet.
                              </p>
                            ) : (
                              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                                {mat.lots.map((lot) => {
                                  const meta = getLotStatusMeta(lot.status);
                                  return (
                                    <div
                                      key={lot.id}
                                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-2.5"
                                    >
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-1.5">
                                          <button
                                            type="button"
                                            onClick={() => navigate(`/lots/${lot.id}`)}
                                            className="font-mono text-xs font-semibold text-blue-700 hover:underline"
                                          >
                                            {lot.lot_number}
                                          </button>
                                          <Badge className={meta.className}>
                                            {meta.label}
                                          </Badge>
                                        </div>
                                        <p className="mt-0.5 text-[11px] text-slate-600">
                                          {lot.thickness_mm} mm · {lot.process} ·{' '}
                                          {lot.slab_count} slabs
                                        </p>
                                        <p className="truncate text-[10px] text-slate-400">
                                          {lot.warehouse_name} · {lot.rack_location}
                                        </p>
                                      </div>

                                      <div className="text-right shrink-0">
                                        <p className="text-xs font-bold tabular-nums text-slate-900">
                                          {formatQtyWithUnit(
                                            lot.available_qty,
                                            lot.quantity_unit,
                                          )}
                                        </p>
                                        {lot.held_qty > 0 && (
                                          <p className="text-[10px] text-amber-700">
                                            Held {formatQtyWithUnit(lot.held_qty, lot.quantity_unit)}
                                          </p>
                                        )}
                                        {lot.available_qty > 0 && (
                                          <div className="mt-1 flex justify-end gap-1">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setStockTarget({
                                                  mode: 'HOLD',
                                                  lotId: lot.id,
                                                  lotNumber: lot.lot_number,
                                                  materialName: mat.name,
                                                  quantityUnit: lot.quantity_unit,
                                                  availableQty: lot.available_qty,
                                                  heldQty: lot.held_qty,
                                                  soldQty: lot.sold_qty,
                                                })
                                              }
                                              className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 hover:bg-amber-100"
                                            >
                                              Hold
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setStockTarget({
                                                  mode: 'SOLD',
                                                  lotId: lot.id,
                                                  lotNumber: lot.lot_number,
                                                  materialName: mat.name,
                                                  quantityUnit: lot.quantity_unit,
                                                  availableQty: lot.available_qty,
                                                  heldQty: lot.held_qty,
                                                  soldQty: lot.sold_qty,
                                                })
                                              }
                                              className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800 hover:bg-emerald-100"
                                            >
                                              Sell
                                            </button>
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {items.map((mat) => (
            <Card key={mat.id} className="flex flex-col overflow-hidden">
              <div
                className="relative h-40 cursor-pointer bg-slate-100"
                onClick={() => navigate(`/materials/${mat.id}`)}
              >
                <StoneSwatch
                  src={mat.primary_image_url}
                  alt={mat.name}
                  color={mat.color}
                  className="h-full w-full rounded-none border-0"
                />
                <Badge className="absolute top-2.5 left-2.5 border-white/60 bg-white/95 text-slate-800 shadow-xs">
                  {mat.category}
                </Badge>
                <Badge className="absolute top-2.5 right-2.5 border-blue-200 bg-blue-600 text-white">
                  {mat.lot_count} lots
                </Badge>
              </div>
              <div className="flex flex-1 flex-col p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <button
                      type="button"
                      onClick={() => navigate(`/materials/${mat.id}`)}
                      className="text-sm font-semibold text-slate-900 hover:text-blue-600 text-left"
                    >
                      {mat.name}
                    </button>
                    <p className="text-xs text-slate-500">
                      <span className="font-mono">{mat.sku}</span> · {mat.origin}
                    </p>
                  </div>
                </div>

                <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Available</span>
                    <span className="font-semibold tabular-nums text-slate-900">
                      {formatUnitTotals(mat.availableByUnit)}
                    </span>
                  </div>
                  {Object.keys(mat.heldByUnit).length > 0 && (
                    <div className="mt-0.5 flex justify-between">
                      <span className="text-slate-500">Held</span>
                      <span className="font-medium tabular-nums text-amber-700">
                        {formatUnitTotals(mat.heldByUnit)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="mt-3 flex items-center justify-between gap-2 pt-1">
                  <Button
                    size="sm"
                    variant="secondary"
                    className="flex-1"
                    onClick={() => navigate(`/materials/${mat.id}`)}
                  >
                    View Lots
                  </Button>
                  <Button
                    size="sm"
                    variant="outlineBlue"
                    onClick={() => setShareMaterial(mat)}
                    title="Share on WhatsApp"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Server-side Pagination */}
      {pagination && pagination.totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
          <span>
            Showing page <strong>{pagination.page}</strong> of{' '}
            <strong>{pagination.totalPages}</strong> ({pagination.total} total materials)
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={pagination.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}

      <MaterialFormModal
        open={formOpen}
        onOpenChange={setFormOpen}
        initial={editingMaterial}
      />

      <StockActionModal
        target={stockTarget}
        open={Boolean(stockTarget)}
        onOpenChange={(v) => !v && setStockTarget(null)}
      />

      <WhatsAppShareModal
        material={shareMaterial}
        open={Boolean(shareMaterial)}
        onOpenChange={(v) => !v && setShareMaterial(null)}
      />

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onOpenChange={(v) => !v && setArchiveTarget(null)}
        title={
          archiveTarget?.status === 'archived'
            ? `Restore ${archiveTarget.name}?`
            : `Archive ${archiveTarget?.name}?`
        }
        description={
          archiveTarget?.status === 'archived'
            ? 'This material will become active in search and inventory views again.'
            : 'Soft-archiving hides this material from active listings while preserving all historical lots and stock transactions.'
        }
        confirmLabel={archiveTarget?.status === 'archived' ? 'Restore' : 'Archive Material'}
        variant={archiveTarget?.status === 'archived' ? 'primary' : 'danger'}
        isPending={archiveMutation.isPending}
        onConfirm={async () => {
          if (archiveTarget) await archiveMutation.mutateAsync(archiveTarget);
        }}
      />
    </div>
  );
}
