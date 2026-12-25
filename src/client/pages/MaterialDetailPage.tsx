import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Plus,
  Pencil,
  MessageCircle,
  BookmarkCheck,
  BadgeCheck,
  PackagePlus,
  Film,
} from 'lucide-react';
import type { MaterialCategory, QuantityUnit } from '@shared/constants';
import { formatQtyWithUnit, formatUnitTotals, type UnitTotals } from '@shared/quantity';
import type { MediaItem } from '@shared/schemas';
import { apiFetch } from '@/client/lib/api';
import { queryKeys } from '@/client/lib/query-keys';
import { useAuth } from '@/client/hooks/use-auth';
import { formatDateTime, getLotStatusMeta, getTxActionMeta } from '@/client/lib/utils';
import { Badge, Button, Card, Skeleton } from '@/client/components/ui/primitives';
import { StoneSwatch } from '@/client/components/stone/StoneSwatch';
import { MaterialFormModal } from '@/client/components/stone/MaterialFormModal';
import { LotFormModal, type EditableLot } from '@/client/components/stone/LotFormModal';
import {
  StockActionModal,
  type StockActionTarget,
} from '@/client/components/stone/StockActionModal';
import { WhatsAppShareModal } from '@/client/components/stone/WhatsAppShareModal';

interface MaterialDetailResponse {
  material: {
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
    updated_at: string;
  };
  lots: Array<
    EditableLot & {
      available_qty: number;
      held_qty: number;
      sold_qty: number;
      status: string;
      warehouse_name: string;
    }
  >;
  activeHolds: Array<{
    id: string;
    lot_id: string;
    lot_number: string;
    customer_name: string;
    salesman_name: string;
    remaining_held_qty: number;
    quantity_unit: QuantityUnit;
    expires_at: string | null;
  }>;
  recentTransactions: Array<{
    id: string;
    lot_number: string;
    action: string;
    quantity: number;
    quantity_unit: QuantityUnit;
    source_or_customer: string;
    user_name: string;
    created_at: string;
  }>;
  summary: {
    lotCount: number;
    availableByUnit: UnitTotals;
    heldByUnit: UnitTotals;
    soldByUnit: UnitTotals;
  };
}

export function MaterialDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { isAdmin } = useAuth();

  const [editOpen, setEditOpen] = useState(false);
  const [lotModalOpen, setLotModalOpen] = useState(false);
  const [editingLot, setEditingLot] = useState<EditableLot | null>(null);
  const [stockTarget, setStockTarget] = useState<StockActionTarget | null>(null);
  const [shareOpen, setShareOpen] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.material(id),
    queryFn: () => apiFetch<MaterialDetailResponse>(`/api/materials/${id}`),
    enabled: Boolean(id),
  });

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (!data?.material) {
    return (
      <Card className="p-8 text-center">
        <p className="text-sm font-semibold text-slate-900">Material not found</p>
        <Button className="mt-4" variant="secondary" onClick={() => navigate('/materials')}>
          Back to Materials
        </Button>
      </Card>
    );
  }

  const { material, lots, summary, activeHolds, recentTransactions } = data;

  return (
    <div className="space-y-5">
      {/* Top Breadcrumb & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('/materials')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Materials
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outlineBlue" onClick={() => setShareOpen(true)}>
            <MessageCircle className="h-4 w-4 text-emerald-600" />
            Share on WhatsApp
          </Button>
          {isAdmin && (
            <>
              <Button variant="secondary" onClick={() => setEditOpen(true)}>
                <Pencil className="h-4 w-4" />
                Edit Material
              </Button>
              <Button
                onClick={() => {
                  setEditingLot(null);
                  setLotModalOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                Add Lot
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Hero Card */}
      <Card className="p-5">
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-2.5 lg:col-span-4">
            <StoneSwatch
              src={material.primary_image_url}
              alt={material.name}
              color={material.color}
              className="h-56 w-full rounded-xl"
            />
            {(material.additionalImages.length > 0 || material.videos.length > 0) && (
              <div className="flex flex-wrap gap-2">
                {material.additionalImages.map((img) => (
                  <img
                    key={img.id}
                    src={img.url}
                    alt={img.caption || material.name}
                    className="h-14 w-16 rounded-lg border border-slate-200 object-cover"
                  />
                ))}
                {material.videos.map((vid) => (
                  <a
                    key={vid.id}
                    href={vid.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex h-14 w-20 flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-900 text-[10px] text-white"
                  >
                    <Film className="h-4 w-4 text-blue-300" />
                    Video
                  </a>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col justify-between lg:col-span-8">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="border-blue-200 bg-blue-50 text-blue-700">
                  {material.category}
                </Badge>
                <span className="font-mono text-xs text-slate-500">{material.sku}</span>
                {material.status === 'archived' && (
                  <Badge className="border-slate-300 bg-slate-100 text-slate-600">
                    Archived
                  </Badge>
                )}
              </div>

              <h2 className="mt-2 text-2xl font-bold text-slate-900">{material.name}</h2>
              <p className="mt-1 text-xs text-slate-500">
                Color: <strong className="text-slate-700">{material.color}</strong> · Origin:{' '}
                <strong className="text-slate-700">{material.origin}</strong> · Reorder Level:{' '}
                <strong className="text-slate-700">{material.reorder_level}</strong>
              </p>

              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                {material.description || 'Export-grade calibrated natural stone slabs.'}
              </p>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <p className="text-[11px] font-medium text-slate-500">Total Lots</p>
                <p className="mt-1 text-xl font-bold tabular-nums text-slate-900">
                  {summary.lotCount}
                </p>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3">
                <p className="text-[11px] font-medium text-emerald-700">Available Stock</p>
                <p className="mt-1 text-base font-bold tabular-nums text-emerald-900">
                  {formatUnitTotals(summary.availableByUnit)}
                </p>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3">
                <p className="text-[11px] font-medium text-amber-700">Held / Reserved</p>
                <p className="mt-1 text-base font-bold tabular-nums text-amber-900">
                  {formatUnitTotals(summary.heldByUnit, '0 sq. ft.')}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <p className="text-[11px] font-medium text-slate-500">Sold Stock</p>
                <p className="mt-1 text-base font-bold tabular-nums text-slate-900">
                  {formatUnitTotals(summary.soldByUnit, '0 sq. ft.')}
                </p>
              </div>
            </div>
          </div>
        </div>
      </Card>

      {/* Lots Table */}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Lots & Slab Specifications ({lots.length})
            </h3>
            <p className="text-xs text-slate-500">
              Each lot tracks independent thickness, finish, dimensions, warehouse rack, and stock balances
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500 uppercase">
                <th className="px-4 py-3">Lot No.</th>
                <th className="px-4 py-3">Thickness & Process</th>
                <th className="px-4 py-3">Dimensions & Slabs</th>
                <th className="px-4 py-3">Warehouse & Rack</th>
                <th className="px-4 py-3 text-right">Available</th>
                <th className="px-4 py-3 text-right">Held</th>
                <th className="px-4 py-3 text-right">Sold</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lots.map((lot) => {
                const statusMeta = getLotStatusMeta(lot.status);
                return (
                  <tr key={lot.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => navigate(`/lots/${lot.id}`)}
                        className="font-mono text-xs font-bold text-blue-700 hover:underline"
                      >
                        {lot.lot_number}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-slate-800">
                      <strong>{lot.thickness_mm} mm</strong> · {lot.process}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {lot.length_inches && lot.width_inches
                        ? `${lot.length_inches} × ${lot.width_inches} in`
                        : 'Standard'}{' '}
                      · {lot.slab_count} slabs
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
                              materialName: material.name,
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
                              materialName: material.name,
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
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              title="Stock In"
                              onClick={() => navigate(`/stock-in?lotId=${lot.id}`)}
                            >
                              <PackagePlus className="h-3.5 w-3.5 text-blue-600" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              title="Edit Lot"
                              onClick={() => {
                                setEditingLot(lot);
                                setLotModalOpen(true);
                              }}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                          </>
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

      {/* Active Holds & Recent Transactions */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="text-sm font-semibold text-slate-900">
            Active Holds ({activeHolds.length})
          </h3>
          <div className="mt-3 divide-y divide-slate-100">
            {activeHolds.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No active holds on this material.
              </p>
            ) : (
              activeHolds.map((h) => (
                <div key={h.id} className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {h.customer_name}{' '}
                      <span className="font-mono text-slate-500">({h.lot_number})</span>
                    </p>
                    <p className="text-[11px] text-slate-500">
                      By {h.salesman_name}
                      {h.expires_at ? ` · Expires ${h.expires_at}` : ''}
                    </p>
                  </div>
                  <Badge className="border-amber-200 bg-amber-50 text-amber-800">
                    {formatQtyWithUnit(h.remaining_held_qty, h.quantity_unit)}
                  </Badge>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card className="p-5">
          <h3 className="text-sm font-semibold text-slate-900">
            Material Transaction Ledger
          </h3>
          <div className="mt-3 divide-y divide-slate-100">
            {recentTransactions.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">
                No transactions logged yet.
              </p>
            ) : (
              recentTransactions.slice(0, 8).map((t) => {
                const badge = getTxActionMeta(t.action);
                return (
                  <div key={t.id} className="flex items-center justify-between py-2.5 text-xs">
                    <div>
                      <div className="flex items-center gap-2">
                        <Badge className={badge.className}>{badge.label}</Badge>
                        <span className="font-mono font-semibold text-slate-700">
                          {t.lot_number}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {t.source_or_customer || '—'} · {t.user_name}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold tabular-nums text-slate-900">
                        {formatQtyWithUnit(t.quantity, t.quantity_unit)}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {formatDateTime(t.created_at)}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </Card>
      </div>

      <MaterialFormModal
        open={editOpen}
        onOpenChange={setEditOpen}
        initial={material}
      />

      <LotFormModal
        open={lotModalOpen}
        onOpenChange={setLotModalOpen}
        defaultMaterialId={material.id}
        initial={editingLot}
      />

      <StockActionModal
        target={stockTarget}
        open={Boolean(stockTarget)}
        onOpenChange={(v) => !v && setStockTarget(null)}
      />

      <WhatsAppShareModal
        material={{
          ...material,
          lots: lots.map((l) => ({
            id: l.id,
            lot_number: l.lot_number,
            thickness_mm: l.thickness_mm,
            process: l.process,
            available_qty: l.available_qty,
            quantity_unit: l.quantity_unit,
            slab_count: l.slab_count,
            warehouse_name: l.warehouse_name,
          })),
        }}
        open={shareOpen}
        onOpenChange={setShareOpen}
      />
    </div>
  );
}
