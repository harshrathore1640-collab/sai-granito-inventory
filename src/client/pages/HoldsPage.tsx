import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search, RotateCcw, PackageCheck, BookmarkCheck } from 'lucide-react';
import type { QuantityUnit } from '@shared/constants';
import { formatQtyWithUnit } from '@shared/quantity';
import { apiFetch } from '@/client/lib/api';
import { queryKeys } from '@/client/lib/query-keys';
import { useAuth } from '@/client/hooks/use-auth';
import { formatDate, getHoldStatusMeta } from '@/client/lib/utils';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Select,
  Skeleton,
} from '@/client/components/ui/primitives';
import {
  StockActionModal,
  type StockActionTarget,
} from '@/client/components/stone/StockActionModal';

interface HoldItem {
  id: string;
  lot_id: string;
  lot_number: string;
  thickness_mm: number;
  process: string;
  material_id: string;
  material_name: string;
  material_sku: string;
  warehouse_name: string;
  rack_location: string;
  lot_available_qty: number;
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
}

export function HoldsPage() {
  const { isAdmin } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('open');
  const [page, setPage] = useState(1);
  const [stockTarget, setStockTarget] = useState<StockActionTarget | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.holds({ search, status, page }),
    queryFn: () => {
      const sp = new URLSearchParams({
        status,
        page: String(page),
        pageSize: '25',
      });
      if (search.trim()) sp.set('search', search.trim());
      return apiFetch<{
        items: HoldItem[];
        pagination: { page: number; total: number; totalPages: number };
      }>(`/api/stock/holds?${sp.toString()}`);
    },
  });

  const items = data?.items ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Hold / Reserved Stock</h2>
          <p className="text-xs text-slate-500">
            {isAdmin
              ? 'All salesman reservations across warehouses'
              : 'Your customer reservations — release stock back to available or convert to final sale'}
          </p>
        </div>

        <Button variant="secondary" onClick={() => navigate('/lots')}>
          + New Hold from Lots
        </Button>
      </div>

      <Card className="p-3.5">
        <div className="grid gap-2.5 sm:grid-cols-3">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search customer, project ref, lot number, or material..."
              className="pl-9"
            />
          </div>
          <Select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="open">Open Holds (Active & Partial)</option>
            <option value="sold">Converted to Sale</option>
            <option value="released">Released</option>
            <option value="all">All Reservations</option>
          </Select>
        </div>
      </Card>

      {isLoading ? (
        <Card className="p-4 space-y-2.5">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </Card>
      ) : items.length === 0 ? (
        <EmptyState
          icon={BookmarkCheck}
          title="No reservations found"
          description="Reserve stock on any lot to track buyer holds here."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500 uppercase">
                  <th className="px-4 py-3">Customer & Project</th>
                  <th className="px-4 py-3">Material & Lot</th>
                  <th className="px-4 py-3">Salesman</th>
                  <th className="px-4 py-3 text-right">Remaining Held</th>
                  <th className="px-4 py-3 text-right">Sold / Released</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Expiry</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((h) => {
                  const meta = getHoldStatusMeta(h.status);
                  return (
                    <tr key={h.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{h.customer_name}</div>
                        <div className="text-[11px] text-slate-500">
                          {h.project_ref || h.customer_phone || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => navigate(`/lots/${h.lot_id}`)}
                          className="font-semibold text-slate-900 hover:text-blue-600 text-left"
                        >
                          {h.material_name}
                        </button>
                        <div className="text-[11px] text-slate-500">
                          <span className="font-mono font-semibold text-blue-700">
                            {h.lot_number}
                          </span>{' '}
                          · {h.thickness_mm}mm {h.process}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{h.salesman_name}</td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-amber-700">
                        {formatQtyWithUnit(h.remaining_held_qty, h.quantity_unit)}
                      </td>
                      <td className="px-4 py-3 text-right text-[11px] tabular-nums text-slate-600">
                        <div>Sold: {formatQtyWithUnit(h.converted_sold_qty, h.quantity_unit)}</div>
                        <div>Rel: {formatQtyWithUnit(h.released_qty, h.quantity_unit)}</div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge className={meta.className}>{meta.label}</Badge>
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        {formatDate(h.expires_at)}
                      </td>
                      <td className="px-4 py-3">
                        {h.remaining_held_qty > 0 && (
                          <div className="flex justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                setStockTarget({
                                  mode: 'RELEASE',
                                  lotId: h.lot_id,
                                  lotNumber: h.lot_number,
                                  materialName: h.material_name,
                                  quantityUnit: h.quantity_unit,
                                  availableQty: h.lot_available_qty,
                                  heldQty: h.remaining_held_qty,
                                  soldQty: 0,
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
                                  lotId: h.lot_id,
                                  lotNumber: h.lot_number,
                                  materialName: h.material_name,
                                  quantityUnit: h.quantity_unit,
                                  availableQty: h.lot_available_qty,
                                  heldQty: h.remaining_held_qty,
                                  soldQty: 0,
                                  holdId: h.id,
                                  holdRemainingQty: h.remaining_held_qty,
                                  customerName: h.customer_name,
                                })
                              }
                            >
                              <PackageCheck className="h-3.5 w-3.5" />
                              Sell Reserved
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <StockActionModal
        target={stockTarget}
        open={Boolean(stockTarget)}
        onOpenChange={(v) => !v && setStockTarget(null)}
      />
    </div>
  );
}
