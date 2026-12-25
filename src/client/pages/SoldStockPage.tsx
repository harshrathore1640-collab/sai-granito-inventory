import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search, Download, BadgeCheck } from 'lucide-react';
import type { QuantityUnit } from '@shared/constants';
import { formatUnitTotals, formatQtyWithUnit, type UnitTotals } from '@shared/quantity';
import { apiFetch } from '@/client/lib/api';
import { queryKeys } from '@/client/lib/query-keys';
import { exportTransactionsWorkbook } from '@/client/lib/excel';
import { useAuth } from '@/client/hooks/use-auth';
import { formatDateTime, getTxActionMeta } from '@/client/lib/utils';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Select,
  Skeleton,
} from '@/client/components/ui/primitives';

interface SoldTxItem {
  id: string;
  lot_id: string;
  lot_number: string;
  thickness_mm: number;
  process: string;
  material_name: string;
  material_sku: string;
  action: 'SOLD' | 'SELL_RESERVED';
  quantity: number;
  quantity_unit: QuantityUnit;
  source_or_customer: string;
  reference_no: string;
  warehouse_name: string;
  user_name: string;
  created_at: string;
}

export function SoldStockPage() {
  const { isAdmin } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [saleType, setSaleType] = useState('all');
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.sold({ search, saleType, page }),
    queryFn: () => {
      const sp = new URLSearchParams({
        saleType,
        page: String(page),
        pageSize: '25',
      });
      if (search.trim()) sp.set('search', search.trim());
      return apiFetch<{
        items: SoldTxItem[];
        summary: { totalOrders: number; soldByUnit: UnitTotals };
        pagination: { page: number; total: number; totalPages: number };
      }>(`/api/stock/sold?${sp.toString()}`);
    },
  });

  const items = data?.items ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Sold Stock Ledger</h2>
          <p className="text-xs text-slate-500">
            {isAdmin
              ? 'All direct sales and converted hold sales across the company'
              : 'Your completed direct and converted-hold sales'}
          </p>
        </div>

        <Button
          variant="secondary"
          disabled={items.length === 0}
          onClick={() =>
            exportTransactionsWorkbook(
              items as unknown as Array<Record<string, unknown>>,
              `sai-granito-sold-stock-${new Date().toISOString().slice(0, 10)}.xlsx`,
            )
          }
        >
          <Download className="h-4 w-4" />
          Export Sold Excel
        </Button>
      </div>

      {/* Totals strip */}
      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Total Sale Transactions</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">
            {data?.summary.totalOrders ?? 0}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs font-medium text-slate-500">Total Volume Sold (by unit)</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-emerald-700">
            {formatUnitTotals(data?.summary.soldByUnit ?? {})}
          </p>
        </Card>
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
              placeholder="Search buyer, invoice ref, lot number, or material..."
              className="pl-9"
            />
          </div>
          <Select
            value={saleType}
            onChange={(e) => {
              setSaleType(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Sales (Direct & Reserved)</option>
            <option value="direct">Direct Sales Only</option>
            <option value="reserved">Converted Hold Sales Only</option>
          </Select>
        </div>
      </Card>

      {isLoading ? (
        <Card className="p-4 space-y-2.5">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-11 w-full" />
          ))}
        </Card>
      ) : items.length === 0 ? (
        <EmptyState
          icon={BadgeCheck}
          title="No sales recorded yet"
          description="Completed sales from available stock or reserved holds appear here."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500 uppercase">
                  <th className="px-4 py-3">Sale Type</th>
                  <th className="px-4 py-3">Material & Lot</th>
                  <th className="px-4 py-3">Buyer / Customer</th>
                  <th className="px-4 py-3">Reference</th>
                  <th className="px-4 py-3 text-right">Quantity</th>
                  <th className="px-4 py-3">Salesman</th>
                  <th className="px-4 py-3 text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((tx) => {
                  const badge = getTxActionMeta(tx.action);
                  return (
                    <tr key={tx.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <Badge className={badge.className}>{badge.label}</Badge>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => navigate(`/lots/${tx.lot_id}`)}
                          className="font-semibold text-slate-900 hover:text-blue-600 text-left"
                        >
                          {tx.material_name}
                        </button>
                        <div className="text-[11px] text-slate-500">
                          <span className="font-mono font-semibold text-blue-700">
                            {tx.lot_number}
                          </span>{' '}
                          · {tx.thickness_mm}mm {tx.process}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-800">
                        {tx.source_or_customer || '—'}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-500">
                        {tx.reference_no || '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-emerald-700">
                        {formatQtyWithUnit(tx.quantity, tx.quantity_unit)}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{tx.user_name}</td>
                      <td className="px-4 py-3 text-right text-slate-500">
                        {formatDateTime(tx.created_at)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
