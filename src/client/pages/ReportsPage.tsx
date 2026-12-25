import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart,
  Bar,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
  Legend,
} from 'recharts';
import * as XLSX from 'xlsx';
import { Download } from 'lucide-react';
import { formatQty, formatQtyWithUnit } from '@shared/quantity';
import type { QuantityUnit } from '@shared/constants';
import { apiFetch } from '@/client/lib/api';
import { queryKeys } from '@/client/lib/query-keys';
import { formatDate } from '@/client/lib/utils';
import { Button, Card, Select, Skeleton } from '@/client/components/ui/primitives';

interface ReportsResponse {
  days: number;
  movementByAction: Array<{
    day: string;
    stock_in: number;
    hold_qty: number;
    release_qty: number;
    sold_qty: number;
  }>;
  categoryBreakdown: Array<{
    category: string;
    materials_count: number;
    lots_count: number;
    available_sq_ft: number;
    held_sq_ft: number;
    sold_sq_ft: number;
  }>;
  finishBreakdown: Array<{
    process: string;
    thickness_mm: number;
    lots_count: number;
    available_sq_ft: number;
  }>;
  salesmanPerformance: Array<{
    id: string;
    name: string;
    email: string;
    role: string;
    holds_count: number;
    held_sq_ft: number;
    sales_count: number;
    sold_sq_ft: number;
  }>;
  agingLots: Array<{
    id: string;
    lot_number: string;
    material_name: string;
    material_sku: string;
    category: string;
    thickness_mm: number;
    process: string;
    available_qty: number;
    quantity_unit: QuantityUnit;
    arrival_date: string;
    warehouse_name: string;
  }>;
}

export function ReportsPage() {
  const [days, setDays] = useState(30);

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.reports(days),
    queryFn: () => apiFetch<ReportsResponse>(`/api/reports/overview?days=${days}`),
  });

  const handleExportWorkbook = () => {
    if (!data) return;
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(data.categoryBreakdown),
      'Category Summary',
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(data.salesmanPerformance),
      'Salesman Performance',
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(data.finishBreakdown),
      'Finish & Thickness',
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(data.agingLots),
      'Stock Aging',
    );
    XLSX.writeFile(wb, `sai-granito-analytics-${days}d.xlsx`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Reports & Analytics</h2>
          <p className="text-xs text-slate-500">
            Database-computed category distribution, salesman conversion, finish demand, and stock aging
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Select
            value={String(days)}
            onChange={(e) => setDays(Number(e.target.value))}
            className="w-auto"
          >
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
          </Select>

          <Button variant="secondary" disabled={!data} onClick={handleExportWorkbook}>
            <Download className="h-4 w-4" />
            Export Multi-Sheet Report
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-5">
              <h3 className="text-sm font-semibold text-slate-900">
                Stock Volume Movement ({days}d)
              </h3>
              <p className="text-xs text-slate-500">
                Daily Stock In, Reserved Holds, and Completed Sales (sq. ft.)
              </p>
              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data?.movementByAction ?? []}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                    <XAxis dataKey="day" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <RechartsTooltip />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="stock_in" name="Stock In" fill="#2563EB" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="hold_qty" name="Held" fill="#F59E0B" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="sold_qty" name="Sold" fill="#10B981" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-5">
              <h3 className="text-sm font-semibold text-slate-900">
                Inventory by Stone Category
              </h3>
              <p className="text-xs text-slate-500">
                Available vs Held vs Sold square footage
              </p>
              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data?.categoryBreakdown ?? []}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                    <XAxis dataKey="category" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <RechartsTooltip />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="available_sq_ft" name="Available" fill="#2563EB" />
                    <Bar dataKey="held_sq_ft" name="Held" fill="#F59E0B" />
                    <Bar dataKey="sold_sq_ft" name="Sold" fill="#10B981" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-5">
              <h3 className="text-sm font-semibold text-slate-900">
                Salesman Performance ({days}d)
              </h3>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                      <th className="py-2 pr-3">Team Member</th>
                      <th className="py-2 pr-3 text-right">Holds</th>
                      <th className="py-2 pr-3 text-right">Held Volume</th>
                      <th className="py-2 pr-3 text-right">Sales</th>
                      <th className="py-2 text-right">Sold Volume</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data?.salesmanPerformance ?? []).map((s) => (
                      <tr key={s.id}>
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold text-slate-900">{s.name}</div>
                          <div className="text-[11px] text-slate-400">{s.role}</div>
                        </td>
                        <td className="py-2.5 pr-3 text-right tabular-nums">{s.holds_count}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-amber-700">
                          {formatQty(s.held_sq_ft)} sq. ft.
                        </td>
                        <td className="py-2.5 pr-3 text-right tabular-nums">{s.sales_count}</td>
                        <td className="py-2.5 text-right font-semibold tabular-nums text-emerald-700">
                          {formatQty(s.sold_sq_ft)} sq. ft.
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card className="p-5">
              <h3 className="text-sm font-semibold text-slate-900">
                Oldest Unsold Lots (Aging Stock)
              </h3>
              <div className="mt-3 overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] text-slate-500 uppercase">
                      <th className="py-2 pr-3">Lot & Material</th>
                      <th className="py-2 pr-3">Specs</th>
                      <th className="py-2 pr-3 text-right">Available</th>
                      <th className="py-2 text-right">Arrival</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(data?.agingLots ?? []).map((l) => (
                      <tr key={l.id}>
                        <td className="py-2 pr-3">
                          <span className="font-mono font-semibold text-blue-700">
                            {l.lot_number}
                          </span>{' '}
                          · {l.material_name}
                        </td>
                        <td className="py-2 pr-3 text-slate-500">
                          {l.thickness_mm}mm {l.process}
                        </td>
                        <td className="py-2 pr-3 text-right font-semibold tabular-nums">
                          {formatQtyWithUnit(l.available_qty, l.quantity_unit)}
                        </td>
                        <td className="py-2 text-right text-slate-500">
                          {formatDate(l.arrival_date)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
