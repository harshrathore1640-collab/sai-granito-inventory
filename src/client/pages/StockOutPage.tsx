import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, BadgeCheck, BookmarkCheck, PackageCheck } from 'lucide-react';
import type { QuantityUnit } from '@shared/constants';
import { formatQtyWithUnit } from '@shared/quantity';
import { apiFetch } from '@/client/lib/api';
import { queryKeys } from '@/client/lib/query-keys';
import { getLotStatusMeta } from '@/client/lib/utils';
import { Badge, Button, Card, Input } from '@/client/components/ui/primitives';
import {
  StockActionModal,
  type StockActionTarget,
} from '@/client/components/stone/StockActionModal';

export function StockOutPage() {
  const [search, setSearch] = useState('');
  const [stockTarget, setStockTarget] = useState<StockActionTarget | null>(null);

  const { data: lotsData } = useQuery({
    queryKey: ['stock-out-lots', search],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          lot_number: string;
          material_name: string;
          thickness_mm: number;
          process: string;
          available_qty: number;
          held_qty: number;
          sold_qty: number;
          quantity_unit: QuantityUnit;
          warehouse_name: string;
          rack_location: string;
          status: string;
        }>;
      }>(`/api/lots?search=${encodeURIComponent(search)}&pageSize=20`),
  });

  const { data: holdsData } = useQuery({
    queryKey: queryKeys.holds({ status: 'open', page: 1 }),
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          lot_id: string;
          lot_number: string;
          material_name: string;
          customer_name: string;
          remaining_held_qty: number;
          lot_available_qty: number;
          quantity_unit: QuantityUnit;
          salesman_name: string;
        }>;
      }>('/api/stock/holds?status=open&pageSize=20'),
  });

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Stock Out & Quick Dispatch</h2>
        <p className="text-xs text-slate-500">
          Sell directly from available stock, reserve stock for a buyer, or convert an active reservation into a sale.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Direct Sale / Quick Hold from Available Lots */}
        <Card className="p-5 lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Available Lots for Sale or Hold
              </h3>
              <p className="text-xs text-slate-500">
                Search stone or lot number to dispatch or reserve immediately
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Ottoman, OTT-001..."
                className="pl-9"
              />
            </div>
          </div>

          <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
            {(lotsData?.items ?? []).map((lot) => {
              const meta = getLotStatusMeta(lot.status);
              return (
                <div
                  key={lot.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-blue-700">
                        {lot.lot_number}
                      </span>
                      <span className="text-sm font-semibold text-slate-900">
                        {lot.material_name}
                      </span>
                      <Badge className={meta.className}>{meta.label}</Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {lot.thickness_mm}mm {lot.process} · {lot.warehouse_name} ({lot.rack_location})
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="mr-2 text-right">
                      <div className="text-xs font-bold tabular-nums text-slate-900">
                        {formatQtyWithUnit(lot.available_qty, lot.quantity_unit)}
                      </div>
                      <div className="text-[10px] text-slate-400">available</div>
                    </div>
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
                      <BadgeCheck className="h-3.5 w-3.5" />
                      Sell
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        {/* Convert Reserved Holds into Sales */}
        <Card className="p-5 lg:col-span-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Convert Active Holds to Sale
            </h3>
            <p className="text-xs text-slate-500">
              Deducts from Held and adds to Sold without decreasing Available stock again
            </p>
          </div>

          <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto">
            {(holdsData?.items ?? []).length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500">
                No open holds ready for conversion.
              </p>
            ) : (
              (holdsData?.items ?? []).map((h) => (
                <div key={h.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-900">
                      {h.customer_name}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      <span className="font-mono font-semibold text-blue-700">
                        {h.lot_number}
                      </span>{' '}
                      · {h.material_name}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      Held {formatQtyWithUnit(h.remaining_held_qty, h.quantity_unit)} · By{' '}
                      {h.salesman_name}
                    </p>
                  </div>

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
                    Sell Hold
                  </Button>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      <StockActionModal
        target={stockTarget}
        open={Boolean(stockTarget)}
        onOpenChange={(v) => !v && setStockTarget(null)}
      />
    </div>
  );
}
