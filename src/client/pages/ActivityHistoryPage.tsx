import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search, Download, History } from 'lucide-react';
import { STOCK_ACTIONS, type QuantityUnit } from '@shared/constants';
import { formatQtyWithUnit } from '@shared/quantity';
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

interface TxRow {
  id: string;
  lot_id: string;
  lot_number: string;
  thickness_mm: number;
  process: string;
  material_id: string;
  material_name: string;
  material_sku: string;
  warehouse_name: string;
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
  reference_no: string;
  user_name: string;
  created_at: string;
}

export function ActivityHistoryPage() {
  const { isAdmin } = useAuth();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [action, setAction] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.transactions({ search, action, startDate, endDate, page }),
    queryFn: () => {
      const sp = new URLSearchParams({
        action,
        page: String(page),
        pageSize: '30',
      });
      if (search.trim()) sp.set('search', search.trim());
      if (startDate) sp.set('startDate', startDate);
      if (endDate) sp.set('endDate', endDate);
      return apiFetch<{
        items: TxRow[];
        pagination: { page: number; total: number; totalPages: number };
      }>(`/api/stock/transactions?${sp.toString()}`);
    },
  });

  const items = data?.items ?? [];
  const pagination = data?.pagination;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Activity History</h2>
          <p className="text-xs text-slate-500">
            {isAdmin
              ? 'Immutable ledger of every Stock In, Hold, Release, and Sale operation'
              : 'Your personal stock transaction history'}
          </p>
        </div>

        <Button
          variant="secondary"
          disabled={items.length === 0}
          onClick={() =>
            exportTransactionsWorkbook(
              items as unknown as Array<Record<string, unknown>>,
            )
          }
        >
          <Download className="h-4 w-4" />
          Export Excel
        </Button>
      </div>

      <Card className="p-3.5">
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search material, lot, customer, reference, or actor..."
              className="pl-9"
            />
          </div>

          <Select
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Operations</option>
            {STOCK_ACTIONS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </Select>

          <Input
            type="date"
            aria-label="Start date"
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setPage(1);
            }}
          />

          <Input
            type="date"
            aria-label="End date"
            value={endDate}
            onChange={(e) => {
              setEndDate(e.target.value);
              setPage(1);
            }}
          />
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
          icon={History}
          title="No transactions found"
          description="Try broadening your date range or clearing filters."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500 uppercase">
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Material & Lot</th>
                  <th className="px-4 py-3 text-right">Qty</th>
                  <th className="px-4 py-3">Balance Delta (Avail · Held · Sold)</th>
                  <th className="px-4 py-3">Party / Source</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3 text-right">Timestamp</th>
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
                          · {tx.warehouse_name}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-slate-900">
                        {formatQtyWithUnit(tx.quantity, tx.quantity_unit)}
                      </td>
                      <td className="px-4 py-3 text-[11px] tabular-nums text-slate-600">
                        <div>
                          A: {tx.available_before} → {tx.available_after}
                        </div>
                        <div className="text-slate-400">
                          H: {tx.held_before}→{tx.held_after} · S: {tx.sold_before}→{tx.sold_after}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-slate-800">{tx.source_or_customer || '—'}</div>
                        <div className="text-[11px] text-slate-400">
                          {tx.reference_no || tx.reason}
                        </div>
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

      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
          <span>
            Page <strong>{pagination.page}</strong> of{' '}
            <strong>{pagination.totalPages}</strong> ({pagination.total} records)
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
    </div>
  );
}
