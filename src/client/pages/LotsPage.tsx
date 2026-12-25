import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Plus,
  Search,
  Download,
  BookmarkCheck,
  BadgeCheck,
  PackagePlus,
  Layers,
} from 'lucide-react';
import {
  LOT_PROCESSES,
  LOT_THICKNESSES_MM,
  MATERIAL_CATEGORIES,
  QUANTITY_UNITS,
  QUANTITY_UNIT_META,
  type QuantityUnit,
} from '@shared/constants';
import { formatQtyWithUnit } from '@shared/quantity';
import { apiFetch } from '@/client/lib/api';
import { queryKeys } from '@/client/lib/query-keys';
import { exportLotsWorkbook } from '@/client/lib/excel';
import { useAuth } from '@/client/hooks/use-auth';
import { getLotStatusMeta } from '@/client/lib/utils';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Select,
  Skeleton,
} from '@/client/components/ui/primitives';
import { StoneSwatch } from '@/client/components/stone/StoneSwatch';
import { LotFormModal } from '@/client/components/stone/LotFormModal';
import {
  StockActionModal,
  type StockActionTarget,
} from '@/client/components/stone/StockActionModal';

interface LotListItem {
  id: string;
  lot_number: string;
  material_id: string;
  material_name: string;
  material_sku: string;
  material_category: string;
  material_color: string;
  material_image_url: string | null;
  thickness_mm: number;
  process: string;
  length_inches: number | null;
  width_inches: number | null;
  slab_count: number;
  quantity_unit: QuantityUnit;
  initial_qty: number;
  available_qty: number;
  held_qty: number;
  sold_qty: number;
  warehouse_id: string;
  warehouse_name: string;
  rack_location: string;
  status: string;
}

interface LotsResponse {
  items: LotListItem[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

export function LotsPage() {
  const { isAdmin } = useAuth();
  const navigate = useNavigate();
  const [urlParams] = useSearchParams();

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [warehouseId, setWarehouseId] = useState('all');
  const [thickness, setThickness] = useState('all');
  const [process, setProcess] = useState('all');
  const [unit, setUnit] = useState('all');
  const [status, setStatus] = useState(urlParams.get('status') ?? 'all');
  const [page, setPage] = useState(1);

  const aisleParam = urlParams.get('aisle') ?? '';
  const bayParam = urlParams.get('bay') ?? '';

  const [lotModalOpen, setLotModalOpen] = useState(false);
  const [stockTarget, setStockTarget] = useState<StockActionTarget | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 220);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const { data: warehousesData } = useQuery({
    queryKey: queryKeys.warehouses,
    queryFn: () => apiFetch<{ items: Array<{ id: string; name: string }> }>('/api/warehouses'),
  });

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.lots({
      search,
      category,
      warehouseId,
      thickness,
      process,
      unit,
      status,
      aisleParam,
      bayParam,
      page,
    }),
    queryFn: () => {
      const sp = new URLSearchParams();
      if (search) sp.set('search', search);
      if (category !== 'all') sp.set('category', category);
      if (warehouseId !== 'all') sp.set('warehouseId', warehouseId);
      if (thickness !== 'all') sp.set('thickness', thickness);
      if (process !== 'all') sp.set('process', process);
      if (unit !== 'all') sp.set('unit', unit);
      if (status !== 'all') sp.set('status', status);
      if (aisleParam) sp.set('aisle', aisleParam);
      if (bayParam) sp.set('bay', bayParam);
      sp.set('page', String(page));
      sp.set('pageSize', '25');
      return apiFetch<LotsResponse>(`/api/lots?${sp.toString()}`);
    },
  });

  const items = data?.items ?? [];
  const pagination = data?.pagination;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Lots & Slabs Inventory</h2>
          <p className="text-xs text-slate-500">
            {pagination?.total ?? 900} lots tracked with exact thickness, finish, rack, and stock balances
            {aisleParam && bayParam ? ` · Filtered to Aisle ${aisleParam} Bay ${bayParam}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            onClick={() =>
              exportLotsWorkbook(items as unknown as Array<Record<string, unknown>>)
            }
            disabled={items.length === 0}
          >
            <Download className="h-4 w-4" />
            Export Excel
          </Button>
          {isAdmin && (
            <Button onClick={() => setLotModalOpen(true)}>
              <Plus className="h-4 w-4" />
              New Lot
            </Button>
          )}
        </div>
      </div>

      {/* Filters */}
      <Card className="p-3.5">
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
          <div className="relative xl:col-span-2">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <Input
              aria-label="Search lots"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Lot No. (OTT-001), Material, Rack..."
              className="pl-9"
            />
          </div>

          <Select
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
            value={warehouseId}
            onChange={(e) => {
              setWarehouseId(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Warehouses</option>
            {(warehousesData?.items ?? []).map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </Select>

          <Select
            value={thickness}
            onChange={(e) => {
              setThickness(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Thickness</option>
            {LOT_THICKNESSES_MM.map((t) => (
              <option key={t} value={String(t)}>
                {t} mm
              </option>
            ))}
          </Select>

          <Select
            value={process}
            onChange={(e) => {
              setProcess(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Processes</option>
            {LOT_PROCESSES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </Select>

          <div className="grid grid-cols-2 gap-2">
            <Select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All Status</option>
              <option value="available">Available</option>
              <option value="low_stock">Low Stock</option>
              <option value="held">All Held</option>
              <option value="out_of_stock">Out of Stock</option>
            </Select>

            <Select
              value={unit}
              onChange={(e) => {
                setUnit(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">All Units</option>
              {QUANTITY_UNITS.map((u) => (
                <option key={u} value={u}>
                  {QUANTITY_UNIT_META[u].shortLabel}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </Card>

      {isLoading ? (
        <Card className="p-4 space-y-2.5">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </Card>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="No lots match your filters"
          description="Try resetting search or rack/status filters."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500 uppercase">
                  <th className="px-4 py-3">Lot No.</th>
                  <th className="px-4 py-3">Material</th>
                  <th className="px-4 py-3">Specs</th>
                  <th className="px-4 py-3">Warehouse & Rack</th>
                  <th className="px-4 py-3 text-right">Available</th>
                  <th className="px-4 py-3 text-right">Held</th>
                  <th className="px-4 py-3 text-right">Sold</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((lot) => {
                  const statusMeta = getLotStatusMeta(lot.status);
                  return (
                    <tr key={lot.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => navigate(`/lots/${lot.id}`)}
                          className="font-mono font-bold text-blue-700 hover:underline"
                        >
                          {lot.lot_number}
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <StoneSwatch
                            src={lot.material_image_url}
                            alt={lot.material_name}
                            color={lot.material_color}
                            className="h-8 w-10 shrink-0"
                          />
                          <div>
                            <button
                              type="button"
                              onClick={() => navigate(`/materials/${lot.material_id}`)}
                              className="font-semibold text-slate-900 hover:text-blue-600 text-left"
                            >
                              {lot.material_name}
                            </button>
                            <div className="text-[11px] text-slate-500">
                              {lot.material_sku} · {lot.material_category}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        <div>
                          <strong>{lot.thickness_mm} mm</strong> · {lot.process}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {lot.slab_count} slabs
                          {lot.length_inches && lot.width_inches
                            ? ` · ${lot.length_inches}×${lot.width_inches}"`
                            : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <div>{lot.warehouse_name}</div>
                        <div className="text-[11px] text-slate-400">{lot.rack_location}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-slate-900">
                        {formatQtyWithUnit(lot.available_qty, lot.quantity_unit)}
                      </td>
                      <td className="px-4 py-3 text-right font-medium tabular-nums text-amber-700">
                        {formatQtyWithUnit(lot.held_qty, lot.quantity_unit)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                        {formatQtyWithUnit(lot.sold_qty, lot.quantity_unit)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge className={statusMeta.className}>{statusMeta.label}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={lot.available_qty <= 0}
                            onClick={() =>
                              setStockTarget({
                                mode: 'HOLD',
                                lotId: lot.id,
                                lotNumber: lot.lot_number,
                                materialName: lot.material_name,
                                quantityUnit: lot.quantity_unit,
                                availableQty: lot.available_qty,
                                heldQty: lot.held_qty,
                                soldQty: lot.sold_qty,
                              })
                            }
                          >
                            <BookmarkCheck className="h-3.5 w-3.5 text-amber-600" />
                            Hold
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={lot.available_qty <= 0}
                            onClick={() =>
                              setStockTarget({
                                mode: 'SOLD',
                                lotId: lot.id,
                                lotNumber: lot.lot_number,
                                materialName: lot.material_name,
                                quantityUnit: lot.quantity_unit,
                                availableQty: lot.available_qty,
                                heldQty: lot.held_qty,
                                soldQty: lot.sold_qty,
                              })
                            }
                          >
                            <BadgeCheck className="h-3.5 w-3.5 text-emerald-600" />
                            Sell
                          </Button>
                          {isAdmin && (
                            <Button
                              size="sm"
                              variant="ghost"
                              title="Add Stock"
                              onClick={() => navigate(`/stock-in?lotId=${lot.id}`)}
                            >
                              <PackagePlus className="h-3.5 w-3.5 text-blue-600" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
          <span>
            Page <strong>{pagination.page}</strong> of{' '}
            <strong>{pagination.totalPages}</strong> ({pagination.total} lots)
          </span>
          <div className="flex gap-2">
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

      {isAdmin && (
        <LotFormModal open={lotModalOpen} onOpenChange={setLotModalOpen} />
      )}

      <StockActionModal
        target={stockTarget}
        open={Boolean(stockTarget)}
        onOpenChange={(v) => !v && setStockTarget(null)}
      />
    </div>
  );
}
