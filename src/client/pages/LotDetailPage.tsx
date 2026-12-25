import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  BookmarkCheck,
  BadgeCheck,
  PackagePlus,
  Pencil,
  RotateCcw,
  PackageCheck,
} from 'lucide-react';
import type { QuantityUnit } from '@shared/constants';
import { formatQtyWithUnit } from '@shared/quantity';
import type { MediaItem } from '@shared/schemas';
import { apiFetch } from '@/client/lib/api';
import { queryKeys } from '@/client/lib/query-keys';
import { useAuth } from '@/client/hooks/use-auth';
import {
  formatDate,
  formatDateTime,
  getHoldStatusMeta,
  getLotStatusMeta,
  getTxActionMeta,
} from '@/client/lib/utils';
import { Badge, Button, Card, Skeleton } from '@/client/components/ui/primitives';
import { StoneSwatch } from '@/client/components/stone/StoneSwatch';
import { LotFormModal, type EditableLot } from '@/client/components/stone/LotFormModal';
import {
  StockActionModal,
  type StockActionTarget,
} from '@/client/components/stone/StockActionModal';

interface LotDetailResponse {
  lot: EditableLot & {
    material_name: string;
    material_sku: string;
    material_category: string;
    material_color: string;
    material_origin: string;
    material_image_url: string | null;
    warehouse_name: string;
    warehouse_code: string;
    warehouse_city: string;
    available_qty: number;
    held_qty: number;
    sold_qty: number;
    status: string;
    photographs: MediaItem[];
  };
  holds: Array<{
    id: string;
    customer_name: string;
    customer_phone: string;
    project_ref: string;
    initial_held_qty: number;
    remaining_held_qty: number;
    converted_sold_qty: number;
    released_qty: number;
    quantity_unit: QuantityUnit;
    status: string;
    salesman_name: string;
    expires_at: string | null;
    created_at: string;
  }>;
  transactions: Array<{
    id: string;
    action: string;
    quantity: number;
    quantity_unit: QuantityUnit;
    available_before: number;
    available_after: number;
    held_before: number;
    held_after: number;
    sold_before: number;
    sold_after: number;
    source_or_customer: string;
    reason: string;
    user_name: string;
    created_at: string;
  }>;
}

export function LotDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { isAdmin } = useAuth();

  const [editOpen, setEditOpen] = useState(false);
  const [stockTarget, setStockTarget] = useState<StockActionTarget | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.lot(id),
    queryFn: () => apiFetch<LotDetailResponse>(`/api/lots/${id}`),
    enabled: Boolean(id),
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-48 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!data?.lot) {
    return (
      <Card className="p-8 text-center">
        <p className="text-sm font-semibold text-slate-900">Lot not found</p>
        <Button className="mt-4" variant="secondary" onClick={() => navigate('/lots')}>
          Back to Lots
        </Button>
      </Card>
    );
  }

  const { lot, holds, transactions } = data;
  const statusMeta = getLotStatusMeta(lot.status);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(`/materials/${lot.material_id}`)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to {lot.material_name}
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <Button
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
            <BookmarkCheck className="h-4 w-4 text-amber-600" />
            Hold Stock
          </Button>

          <Button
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
            <BadgeCheck className="h-4 w-4" />
            Direct Sale
          </Button>

          {isAdmin && (
            <>
              <Button
                variant="secondary"
                onClick={() => navigate(`/stock-in?lotId=${lot.id}`)}
              >
                <PackagePlus className="h-4 w-4 text-blue-600" />
                Stock In
              </Button>
              <Button variant="secondary" onClick={() => setEditOpen(true)}>
                <Pencil className="h-4 w-4" />
                Edit Specs
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Summary & Specs */}
      <Card className="p-5">
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-4 space-y-2">
            <StoneSwatch
              src={lot.photographs[0]?.url || lot.material_image_url}
              alt={lot.lot_number}
              color={lot.material_color}
              className="h-52 w-full rounded-xl"
            />
            {lot.photographs.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {lot.photographs.map((p) => (
                  <img
                    key={p.id}
                    src={p.url}
                    alt={lot.lot_number}
                    className="h-14 w-16 rounded-lg border border-slate-200 object-cover"
                  />
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-8 flex flex-col justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-bold text-blue-700">
                  {lot.lot_number}
                </span>
                <Badge className={statusMeta.className}>{statusMeta.label}</Badge>
                <Badge className="border-slate-200 bg-slate-50 text-slate-700">
                  {lot.thickness_mm} mm · {lot.process}
                </Badge>
              </div>
              <h2 className="mt-2 text-xl font-bold text-slate-900">
                {lot.material_name}{' '}
                <span className="text-sm font-normal text-slate-500">
                  ({lot.material_sku})
                </span>
              </h2>

              <div className="mt-3 grid gap-2 text-xs text-slate-600 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <span className="text-slate-400">Warehouse:</span>{' '}
                  <strong className="text-slate-800">{lot.warehouse_name}</strong>
                </div>
                <div>
                  <span className="text-slate-400">Rack / Location:</span>{' '}
                  <strong className="text-slate-800">{lot.rack_location}</strong>
                </div>
                <div>
                  <span className="text-slate-400">Slabs / Size:</span>{' '}
                  <strong className="text-slate-800">
                    {lot.slab_count} slabs
                    {lot.length_inches && lot.width_inches
                      ? ` (${lot.length_inches}×${lot.width_inches} in)`
                      : ''}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400">Arrival Date:</span>{' '}
                  <strong className="text-slate-800">{formatDate(lot.arrival_date)}</strong>
                </div>
                <div>
                  <span className="text-slate-400">Supplier:</span>{' '}
                  <strong className="text-slate-800">{lot.supplier_name || '—'}</strong>
                </div>
                <div>
                  <span className="text-slate-400">Low-Stock Alert:</span>{' '}
                  <strong className="text-slate-800">
                    {formatQtyWithUnit(lot.low_stock_threshold, lot.quantity_unit)}
                  </strong>
                </div>
              </div>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <p className="text-[11px] font-medium text-slate-500">Initial Total</p>
                <p className="mt-1 text-base font-bold tabular-nums text-slate-900">
                  {formatQtyWithUnit(lot.initial_qty, lot.quantity_unit)}
                </p>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3">
                <p className="text-[11px] font-medium text-emerald-700">Available</p>
                <p className="mt-1 text-base font-bold tabular-nums text-emerald-900">
                  {formatQtyWithUnit(lot.available_qty, lot.quantity_unit)}
                </p>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3">
                <p className="text-[11px] font-medium text-amber-700">Held</p>
                <p className="mt-1 text-base font-bold tabular-nums text-amber-900">
                  {formatQtyWithUnit(lot.held_qty, lot.quantity_unit)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <p className="text-[11px] font-medium text-slate-500">Sold</p>
                <p className="mt-1 text-base font-bold tabular-nums text-slate-900">
                  {formatQtyWithUnit(lot.sold_qty, lot.quantity_unit)}
                </p>
              </div>
            </div>
          </div>
        </div>
      </Card>

      {/* Reservations on this lot */}
      <Card className="p-5">
        <h3 className="text-sm font-semibold text-slate-900">
          Reservations / Holds ({holds.length})
        </h3>
        <div className="mt-3 overflow-x-auto">
          {holds.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              No holds on this lot.
            </p>
          ) : (
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase">
                  <th className="py-2 pr-4">Customer</th>
                  <th className="py-2 pr-4">Salesman</th>
                  <th className="py-2 pr-4 text-right">Remaining Held</th>
                  <th className="py-2 pr-4 text-right">Sold</th>
                  <th className="py-2 pr-4 text-right">Released</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {holds.map((h) => {
                  const meta = getHoldStatusMeta(h.status);
                  const canAct = h.remaining_held_qty > 0;
                  return (
                    <tr key={h.id}>
                      <td className="py-2.5 pr-4">
                        <div className="font-semibold text-slate-900">{h.customer_name}</div>
                        <div className="text-[11px] text-slate-400">
                          {h.project_ref || 'No ref'}
                        </div>
                      </td>
                      <td className="py-2.5 pr-4 text-slate-600">{h.salesman_name}</td>
                      <td className="py-2.5 pr-4 text-right font-semibold tabular-nums text-amber-700">
                        {formatQtyWithUnit(h.remaining_held_qty, h.quantity_unit)}
                      </td>
                      <td className="py-2.5 pr-4 text-right tabular-nums text-emerald-700">
                        {formatQtyWithUnit(h.converted_sold_qty, h.quantity_unit)}
                      </td>
                      <td className="py-2.5 pr-4 text-right tabular-nums text-slate-500">
                        {formatQtyWithUnit(h.released_qty, h.quantity_unit)}
                      </td>
                      <td className="py-2.5 pr-4">
                        <Badge className={meta.className}>{meta.label}</Badge>
                      </td>
                      <td className="py-2.5 text-right">
                        {canAct && (
                          <div className="flex justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                setStockTarget({
                                  mode: 'RELEASE',
                                  lotId: lot.id,
                                  lotNumber: lot.lot_number,
                                  materialName: lot.material_name,
                                  quantityUnit: lot.quantity_unit,
                                  availableQty: lot.available_qty,
                                  heldQty: lot.held_qty,
                                  soldQty: lot.sold_qty,
                                  holdId: h.id,
                                  holdRemainingQty: h.remaining_held_qty,
                                  customerName: h.customer_name,
                                })
                              }
                            >
                              <RotateCcw className="h-3.5 w-3.5 text-cyan-600" />
                              Release
                            </Button>
                            <Button
                              size="sm"
                              onClick={() =>
                                setStockTarget({
                                  mode: 'SELL_RESERVED',
                                  lotId: lot.id,
                                  lotNumber: lot.lot_number,
                                  materialName: lot.material_name,
                                  quantityUnit: lot.quantity_unit,
                                  availableQty: lot.available_qty,
                                  heldQty: lot.held_qty,
                                  soldQty: lot.sold_qty,
                                  holdId: h.id,
                                  holdRemainingQty: h.remaining_held_qty,
                                  customerName: h.customer_name,
                                })
                              }
                            >
                              <PackageCheck className="h-3.5 w-3.5" />
                              Convert to Sale
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </Card>

      {/* Lot Transaction History */}
      <Card className="p-5">
        <h3 className="text-sm font-semibold text-slate-900">
          Immutable Lot Audit Trail
        </h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase">
                <th className="py-2 pr-4">Action</th>
                <th className="py-2 pr-4">Quantity</th>
                <th className="py-2 pr-4">Available</th>
                <th className="py-2 pr-4">Held</th>
                <th className="py-2 pr-4">Sold</th>
                <th className="py-2 pr-4">Party / Source</th>
                <th className="py-2 pr-4">Actor</th>
                <th className="py-2 text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transactions.map((t) => {
                const badge = getTxActionMeta(t.action);
                return (
                  <tr key={t.id}>
                    <td className="py-2.5 pr-4">
                      <Badge className={badge.className}>{badge.label}</Badge>
                    </td>
                    <td className="py-2.5 pr-4 font-semibold tabular-nums">
                      {formatQtyWithUnit(t.quantity, t.quantity_unit)}
                    </td>
                    <td className="py-2.5 pr-4 tabular-nums text-slate-600">
                      {t.available_before} → {t.available_after}
                    </td>
                    <td className="py-2.5 pr-4 tabular-nums text-amber-700">
                      {t.held_before} → {t.held_after}
                    </td>
                    <td className="py-2.5 pr-4 tabular-nums text-emerald-700">
                      {t.sold_before} → {t.sold_after}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-700">
                      {t.source_or_customer || '—'}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-600">{t.user_name}</td>
                    <td className="py-2.5 text-right text-slate-400">
                      {formatDateTime(t.created_at)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {isAdmin && (
        <LotFormModal open={editOpen} onOpenChange={setEditOpen} initial={lot} />
      )}

      <StockActionModal
        target={stockTarget}
        open={Boolean(stockTarget)}
        onOpenChange={(v) => !v && setStockTarget(null)}
      />
    </div>
  );
}
