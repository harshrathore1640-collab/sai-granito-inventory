import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
  BarChart,
} from 'recharts';
import {
  Download,
  Plus,
  AlertTriangle,
  PackageX,
  ArrowUpRight,
  Layers,
  Gem,
  BookmarkCheck,
  BadgeCheck,
  TrendingUp,
} from 'lucide-react';
import type { QuantityUnit } from '@shared/constants';
import { formatQty, formatQtyWithUnit, formatUnitTotals, type UnitTotals } from '@shared/quantity';
import { apiFetch } from '@/client/lib/api';
import { queryKeys } from '@/client/lib/query-keys';
import { exportLotsWorkbook } from '@/client/lib/excel';
import { useAuth } from '@/client/hooks/use-auth';
import {
  cn,
  formatDate,
  formatRelativeTime,
  getGreeting,
  getTxActionMeta,
} from '@/client/lib/utils';
import {
  Badge,
  Button,
  Card,
  Select,
  Skeleton,
} from '@/client/components/ui/primitives';
import { StoneSwatch } from '@/client/components/stone/StoneSwatch';
import { LotFormModal } from '@/client/components/stone/LotFormModal';

interface DashboardResponse {
  kpis: {
    totalMaterials: number;
    totalLots: number;
    lowStockLots: number;
    outOfStockLots: number;
    lotsWithHolds: number;
    activeHoldsCount: number;
    availableByUnit: UnitTotals;
    heldByUnit: UnitTotals;
    soldByUnit: UnitTotals;
  };
  movementSeries: Array<{
    day: string;
    label: string;
    stockIn: number;
    stockOut: number;
    stockHeld: number;
    netStock: number;
  }>;
  categoryDistribution: Array<{
    category: string;
    material_count: number;
    lot_count: number;
    available_sq_ft: number;
    held_sq_ft: number;
    sold_sq_ft: number;
  }>;
  warehouseOverview: Array<{
    id: string;
    code: string;
    name: string;
    city: string;
    capacity_sq_ft: number;
    lot_count: number;
    available_sq_ft: number;
    held_sq_ft: number;
    sold_sq_ft: number;
    low_stock_count: number;
    out_of_stock_count: number;
  }>;
  heatmap: Array<{
    aisle: number;
    bays: Array<{
      aisle: number;
      bay: string;
      lotCount: number;
      availableSqFt: number;
      health: 'in_stock' | 'normal' | 'low_stock' | 'out_of_stock' | 'empty';
      badge: string | null;
      sampleLot: string | null;
    }>;
  }>;
  alerts: Array<{
    id: string;
    lot_number: string;
    material_id: string;
    material_name: string;
    sku: string;
    primary_image_url: string | null;
    available_qty: number;
    low_stock_threshold: number;
    quantity_unit: QuantityUnit;
    status: string;
    warehouse_name: string;
  }>;
  topMovingMaterials: Array<{
    material_id: string;
    sku: string;
    name: string;
    category: string;
    color: string;
    primary_image_url: string | null;
    moved_qty: number;
    tx_count: number;
  }>;
  recentTransactions: Array<{
    id: string;
    lot_id: string;
    lot_number: string;
    material_name: string;
    action: string;
    quantity: number;
    quantity_unit: QuantityUnit;
    available_before: number;
    available_after: number;
    source_or_customer: string;
    user_name: string;
    created_at: string;
  }>;
  recentlyAddedMaterials: Array<{
    id: string;
    sku: string;
    name: string;
    category: string;
    color: string;
    origin: string;
    primary_image_url: string | null;
    lot_count: number;
    available_sq_ft: number;
    created_at: string;
  }>;
}

export function DashboardPage() {
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();

  const [warehouseId, setWarehouseId] = useState('all');
  const [range, setRange] = useState('7d');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [whViewMode, setWhViewMode] = useState<'heatmap' | 'list'>('heatmap');
  const [alertFilter, setAlertFilter] = useState<'all' | 'low_stock' | 'out_of_stock'>('all');
  const [addLotOpen, setAddLotOpen] = useState(false);

  const queryParams: Record<string, string> = { warehouseId, range };
  if (range === 'custom' && customStart && customEnd) {
    queryParams.startDate = customStart;
    queryParams.endDate = customEnd;
  }

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.dashboard(queryParams),
    queryFn: () => {
      const sp = new URLSearchParams(queryParams);
      return apiFetch<DashboardResponse>(`/api/dashboard?${sp.toString()}`);
    },
  });

  const handleExportSnapshot = async () => {
    const res = await apiFetch<{ items: Array<Record<string, unknown>> }>(
      `/api/lots?pageSize=100${warehouseId !== 'all' ? `&warehouseId=${warehouseId}` : ''}`,
    );
    exportLotsWorkbook(res.items);
  };

  const kpis = data?.kpis;
  const filteredAlerts = (data?.alerts ?? []).filter((a) =>
    alertFilter === 'all' ? true : a.status === alertFilter,
  );

  const heatmapCellColor = (health: string) => {
    switch (health) {
      case 'in_stock':
        return 'bg-blue-600 text-white hover:bg-blue-700';
      case 'normal':
        return 'bg-blue-200/80 text-blue-900 hover:bg-blue-300';
      case 'low_stock':
        return 'bg-amber-500 text-white hover:bg-amber-600';
      case 'out_of_stock':
        return 'bg-rose-500 text-white hover:bg-rose-600';
      default:
        return 'bg-slate-200/70 text-slate-400 hover:bg-slate-300/80';
    }
  };

  return (
    <div className="space-y-5">
      {/* Greeting & Controls Row (Binlo Header Style) */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
            {getGreeting(user?.name ?? 'Team')}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Here&apos;s your live stone inventory across</span>
            <Select
              aria-label="Filter by warehouse"
              value={warehouseId}
              onChange={(e) => setWarehouseId(e.target.value)}
              className="h-7 w-auto rounded-md border-slate-200 bg-white px-2 text-xs font-medium text-slate-800"
            >
              <option value="all">
                All {data?.warehouseOverview.length || 4} warehouses
              </option>
              {(data?.warehouseOverview ?? []).map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Date range"
            value={range}
            onChange={(e) => setRange(e.target.value)}
            className="h-9 w-auto rounded-lg text-xs font-medium"
          >
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="90d">Last 90 days</option>
            <option value="custom">Custom range</option>
          </Select>

          {range === 'custom' && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs"
              />
            </div>
          )}

          <Button variant="secondary" onClick={handleExportSnapshot}>
            <Download className="h-4 w-4" />
            Export
          </Button>

          {isAdmin ? (
            <Button onClick={() => setAddLotOpen(true)}>
              <Plus className="h-4 w-4" />
              Add Stock
            </Button>
          ) : (
            <Button onClick={() => navigate('/lots')}>
              <BookmarkCheck className="h-4 w-4" />
              Quick Hold / Sell
            </Button>
          )}
        </div>
      </div>

      {/* KPI Strip (All 7 DB-calculated metrics) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
        {isLoading ? (
          Array.from({ length: 7 }).map((_, idx) => (
            <Card key={idx} className="p-4">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="mt-2 h-7 w-24" />
              <Skeleton className="mt-2 h-3 w-16" />
            </Card>
          ))
        ) : (
          <>
            <Card className="p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Total Materials</span>
                <Gem className="h-3.5 w-3.5 text-blue-600" />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                {formatQty(kpis?.totalMaterials ?? 0, 0)}
              </div>
              <p className="mt-1 text-[11px] text-slate-500">Active stone SKUs</p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Total Lots</span>
                <Layers className="h-3.5 w-3.5 text-indigo-600" />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                {formatQty(kpis?.totalLots ?? 0, 0)}
              </div>
              <p className="mt-1 text-[11px] text-slate-500">Tracked slab bundles</p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Available Stock</span>
                <Badge className="border-emerald-200 bg-emerald-50 text-emerald-700">Live</Badge>
              </div>
              <div className="mt-2 text-xl font-bold tabular-nums text-slate-900">
                {formatQtyWithUnit(kpis?.availableByUnit.sq_ft ?? 0, 'sq_ft', 0)}
              </div>
              <p className="mt-1 truncate text-[11px] text-slate-500" title={formatUnitTotals(kpis?.availableByUnit ?? {})}>
                {Object.keys(kpis?.availableByUnit ?? {}).length > 1
                  ? formatUnitTotals(kpis?.availableByUnit ?? {})
                  : 'Ready for sale or hold'}
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Reserved Stock</span>
                <BookmarkCheck className="h-3.5 w-3.5 text-amber-600" />
              </div>
              <div className="mt-2 text-xl font-bold tabular-nums text-amber-700">
                {formatQtyWithUnit(kpis?.heldByUnit.sq_ft ?? 0, 'sq_ft', 0)}
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                {kpis?.activeHoldsCount ?? 0} active holds
              </p>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Sold Stock</span>
                <BadgeCheck className="h-3.5 w-3.5 text-emerald-600" />
              </div>
              <div className="mt-2 text-xl font-bold tabular-nums text-slate-900">
                {formatQtyWithUnit(kpis?.soldByUnit.sq_ft ?? 0, 'sq_ft', 0)}
              </div>
              <p className="mt-1 text-[11px] text-slate-500">Cumulative dispatched</p>
            </Card>

            <Card
              className="cursor-pointer p-4 transition-colors hover:border-amber-300"
              onClick={() => navigate('/lots?status=low_stock')}
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Low-Stock Lots</span>
                <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-amber-600">
                {kpis?.lowStockLots ?? 0}
              </div>
              <p className="mt-1 text-[11px] text-slate-500">Below threshold</p>
            </Card>

            <Card
              className="cursor-pointer p-4 transition-colors hover:border-rose-300"
              onClick={() => navigate('/lots?status=out_of_stock')}
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Out-of-Stock</span>
                <PackageX className="h-3.5 w-3.5 text-rose-500" />
              </div>
              <div className="mt-2 text-2xl font-bold tabular-nums text-rose-600">
                {kpis?.outOfStockLots ?? 0}
              </div>
              <p className="mt-1 text-[11px] text-slate-500">Need replenishment</p>
            </Card>
          </>
        )}
      </div>

      {/* Row 2: Stock Overview by Warehouse (Heatmap | List) + Low-Stock Alerts */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="p-5 lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Stock Overview by Warehouse
              </h3>
              <p className="text-xs text-slate-500">
                Real-time rack & aisle levels across stone yards
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setWhViewMode('heatmap')}
                className={cn(
                  'rounded-md px-3 py-1 font-medium transition-colors',
                  whViewMode === 'heatmap'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                Heatmap
              </button>
              <button
                type="button"
                onClick={() => setWhViewMode('list')}
                className={cn(
                  'rounded-md px-3 py-1 font-medium transition-colors',
                  whViewMode === 'list'
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                List
              </button>
            </div>
          </div>

          {whViewMode === 'heatmap' ? (
            <div className="mt-4">
              <div className="overflow-x-auto">
                <div className="min-w-[460px]">
                  <div className="mb-1.5 grid grid-cols-[64px_repeat(8,minmax(0,1fr))] gap-1.5 text-center text-[11px] font-medium text-slate-400">
                    <div />
                    {['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((b) => (
                      <div key={b}>Bay {b}</div>
                    ))}
                  </div>
                  <div className="space-y-1.5">
                    {(data?.heatmap ?? []).map((row) => (
                      <div
                        key={row.aisle}
                        className="grid grid-cols-[64px_repeat(8,minmax(0,1fr))] items-center gap-1.5"
                      >
                        <div className="text-xs font-medium text-slate-500">
                          Aisle {row.aisle}
                        </div>
                        {row.bays.map((cell) => (
                          <button
                            key={cell.bay}
                            type="button"
                            onClick={() =>
                              navigate(`/lots?aisle=${cell.aisle}&bay=${cell.bay}`)
                            }
                            title={
                              cell.lotCount > 0
                                ? `Aisle ${cell.aisle} Bay ${cell.bay}: ${cell.lotCount} lots · ${formatQty(cell.availableSqFt)} sq. ft.${cell.sampleLot ? ` (${cell.sampleLot})` : ''}`
                                : `Aisle ${cell.aisle} Bay ${cell.bay}: Empty`
                            }
                            className={cn(
                              'flex h-10 items-center justify-center rounded-lg text-xs font-bold transition-transform hover:scale-[1.03]',
                              heatmapCellColor(cell.health),
                            )}
                          >
                            {cell.badge && (
                              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-[10px] font-bold text-slate-900 shadow-2xs">
                                {cell.badge}
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-4 text-[11px] text-slate-600">
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
                  In stock (&ge; 1,200 sq. ft.)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-blue-200" />
                  Normal (400–1,199)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                  Low stock (&lt; 400)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
                  Out of stock (0)
                </span>
              </div>
            </div>
          ) : (
            <div className="mt-4 space-y-2.5">
              {(data?.warehouseOverview ?? []).map((w) => {
                const pct = Math.min(
                  100,
                  Math.round((w.available_sq_ft / Math.max(1, w.capacity_sq_ft)) * 100),
                );
                return (
                  <div
                    key={w.id}
                    onClick={() => navigate(`/warehouses`)}
                    className="cursor-pointer rounded-xl border border-slate-200/80 p-3 transition-colors hover:bg-slate-50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{w.name}</p>
                        <p className="text-xs text-slate-500">
                          {w.city} · {w.lot_count} lots
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-bold tabular-nums text-slate-900">
                          {formatQtyWithUnit(w.available_sq_ft, 'sq_ft', 0)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Held {formatQty(w.held_sq_ft, 0)} · {pct}% capacity
                        </p>
                      </div>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-blue-600"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* Low-Stock Alerts Card */}
        <Card className="flex flex-col p-5 lg:col-span-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Low-Stock Alerts</h3>
              <p className="text-xs text-slate-500">Lots requiring restock or hold review</p>
            </div>
            <Badge className="border-rose-200 bg-rose-50 text-rose-700">
              {(kpis?.lowStockLots ?? 0) + (kpis?.outOfStockLots ?? 0)} alerts
            </Badge>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {(
              [
                ['all', `All · ${(data?.alerts ?? []).length}`],
                ['low_stock', `Low Stock · ${kpis?.lowStockLots ?? 0}`],
                ['out_of_stock', `Out of Stock · ${kpis?.outOfStockLots ?? 0}`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setAlertFilter(key)}
                className={cn(
                  'rounded-full px-3 py-1 text-xs font-medium transition-colors',
                  alertFilter === key
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200',
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="mt-3 flex-1 divide-y divide-slate-100 overflow-y-auto max-h-[290px]">
            {filteredAlerts.slice(0, 5).map((a) => (
              <div
                key={a.id}
                className="flex items-center justify-between gap-3 py-2.5"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <StoneSwatch
                    src={a.primary_image_url}
                    alt={a.material_name}
                    className="h-9 w-9 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-900">
                      {a.material_name}{' '}
                      <span className="font-mono text-slate-500">({a.lot_number})</span>
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {a.status === 'out_of_stock'
                        ? 'Out of stock'
                        : `Only ${formatQtyWithUnit(a.available_qty, a.quantity_unit)} left`}{' '}
                      · Min {formatQty(a.low_stock_threshold, 0)}
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    isAdmin ? navigate(`/stock-in?lotId=${a.id}`) : navigate(`/lots/${a.id}`)
                  }
                >
                  {isAdmin ? 'Restock' : 'View'}
                </Button>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => navigate('/lots?status=low_stock')}
            className="mt-3 inline-flex items-center justify-end gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
          >
            View all alerts
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </Card>
      </div>

      {/* Row 3: Inventory Movement Chart + Top-Moving Materials */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Inventory Movement</h3>
              <p className="text-xs text-slate-500">
                Stock In, Stock Out, and Net Available Stock (sq. ft.)
              </p>
            </div>
            <div className="flex items-center gap-4 text-[11px] text-slate-600">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-blue-500" />
                Stock In
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-indigo-300" />
                Stock Out
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-0.5 w-3 bg-blue-600" />
                Net Stock
              </span>
            </div>
          </div>

          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data?.movementSeries ?? []}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="left"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  hide
                  domain={['auto', 'auto']}
                />
                <RechartsTooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #E2E8F0',
                    boxShadow: '0 8px 24px rgba(15, 23, 42, 0.08)',
                    fontSize: '12px',
                  }}
                />
                <Bar
                  yAxisId="left"
                  dataKey="stockIn"
                  name="Stock In"
                  fill="#3B82F6"
                  radius={[4, 4, 0, 0]}
                  barSize={16}
                />
                <Bar
                  yAxisId="left"
                  dataKey="stockOut"
                  name="Stock Out"
                  fill="#A5B4FC"
                  radius={[4, 4, 0, 0]}
                  barSize={16}
                />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="netStock"
                  name="Net Available"
                  stroke="#2563EB"
                  strokeWidth={2}
                  dot={{ r: 3, fill: '#FFFFFF', stroke: '#2563EB', strokeWidth: 2 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Top-Moving Materials</h3>
              <p className="text-xs text-slate-500">
                Highest hold & sale velocity in selected window
              </p>
            </div>
            <TrendingUp className="h-4 w-4 text-blue-600" />
          </div>

          <div className="mt-3 divide-y divide-slate-100">
            {(data?.topMovingMaterials ?? []).length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500">
                No movement recorded in this range yet.
              </p>
            ) : (
              (data?.topMovingMaterials ?? []).map((item) => (
                <button
                  key={item.material_id}
                  type="button"
                  onClick={() => navigate(`/materials/${item.material_id}`)}
                  className="flex w-full items-center justify-between gap-3 py-2.5 text-left transition-colors hover:bg-slate-50 rounded-lg px-1"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <StoneSwatch
                      src={item.primary_image_url}
                      alt={item.name}
                      color={item.color}
                      className="h-9 w-11 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900">
                        {item.name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {item.sku} · {formatQty(item.moved_qty, 0)} sq. ft. moved
                      </p>
                    </div>
                  </div>
                  <Badge className="border-emerald-200 bg-emerald-50 text-emerald-700">
                    {item.tx_count} ops
                  </Badge>
                </button>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* Row 4: Stock Distribution by Category + Recently Added Materials */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="p-5 lg:col-span-6">
          <h3 className="text-sm font-semibold text-slate-900">
            Stock Distribution by Material Category
          </h3>
          <p className="text-xs text-slate-500">
            Available square footage across natural stone categories
          </p>
          <div className="mt-4 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data?.categoryDistribution ?? []}
                layout="vertical"
                margin={{ left: 20, right: 16 }}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E2E8F0" />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} />
                <YAxis
                  type="category"
                  dataKey="category"
                  width={110}
                  tick={{ fontSize: 11, fill: '#334155' }}
                  axisLine={false}
                  tickLine={false}
                />
                <RechartsTooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #E2E8F0',
                    fontSize: '12px',
                  }}
                />
                <Bar
                  dataKey="available_sq_ft"
                  name="Available (sq. ft.)"
                  fill="#2563EB"
                  radius={[0, 4, 4, 0]}
                  barSize={14}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5 lg:col-span-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Recently Added Materials
              </h3>
              <p className="text-xs text-slate-500">Newest stone varieties in catalog</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/materials')}
              className="text-xs font-medium text-blue-600 hover:underline"
            >
              Browse all →
            </button>
          </div>

          <div className="mt-3 divide-y divide-slate-100">
            {(data?.recentlyAddedMaterials ?? []).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => navigate(`/materials/${m.id}`)}
                className="flex w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-slate-50 rounded-lg px-1"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <StoneSwatch
                    src={m.primary_image_url}
                    alt={m.name}
                    color={m.color}
                    className="h-9 w-11 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-slate-900">
                      {m.name}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {m.sku} · {m.category} · {m.origin}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-xs font-semibold tabular-nums text-slate-900">
                    {formatQtyWithUnit(m.available_sq_ft, 'sq_ft', 0)}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {m.lot_count} lots · {formatDate(m.created_at)}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </Card>
      </div>

      {/* Row 5: Recent Stock Transactions */}
      <Card className="p-5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Recent Stock Transactions
            </h3>
            <p className="text-xs text-slate-500">
              {isAdmin
                ? 'Live audit trail across all salesmen & warehouses'
                : 'Your recent holds, releases, and sales'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/activity')}
            className="text-xs font-medium text-blue-600 hover:underline"
          >
            Full history →
          </button>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold text-slate-500 uppercase">
                <th className="py-2.5 pr-4">Action</th>
                <th className="py-2.5 pr-4">Material & Lot</th>
                <th className="py-2.5 pr-4">Qty</th>
                <th className="py-2.5 pr-4">Customer / Source</th>
                <th className="py-2.5 pr-4">User</th>
                <th className="py-2.5 text-right">When</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.recentTransactions ?? []).map((tx) => {
                const badge = getTxActionMeta(tx.action);
                return (
                  <tr key={tx.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pr-4">
                      <Badge className={badge.className}>{badge.label}</Badge>
                    </td>
                    <td className="py-2.5 pr-4">
                      <button
                        type="button"
                        onClick={() => navigate(`/lots/${tx.lot_id}`)}
                        className="font-medium text-slate-900 hover:text-blue-600"
                      >
                        {tx.material_name}{' '}
                        <span className="font-mono text-slate-500">({tx.lot_number})</span>
                      </button>
                    </td>
                    <td className="py-2.5 pr-4 font-semibold tabular-nums text-slate-900">
                      {formatQtyWithUnit(tx.quantity, tx.quantity_unit)}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-600">
                      {tx.source_or_customer || '—'}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-600">{tx.user_name}</td>
                    <td className="py-2.5 text-right text-slate-400">
                      {formatRelativeTime(tx.created_at)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {isAdmin && (
        <LotFormModal open={addLotOpen} onOpenChange={setAddLotOpen} />
      )}
    </div>
  );
}
