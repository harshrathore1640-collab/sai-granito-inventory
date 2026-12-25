import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Warehouse as WarehouseIcon, Plus, MapPin, Phone, User, Pencil } from 'lucide-react';
import { formatQty, formatQtyWithUnit } from '@shared/quantity';
import { apiFetch } from '@/client/lib/api';
import { queryKeys } from '@/client/lib/query-keys';
import { useAuth } from '@/client/hooks/use-auth';
import { useToast } from '@/client/hooks/use-toast';
import { broadcastStockChange } from '@/client/hooks/use-live-sync';
import { cn } from '@/client/lib/utils';
import {
  Badge,
  Button,
  Card,
  Input,
  Label,
  Modal,
  Skeleton,
} from '@/client/components/ui/primitives';

interface WarehouseRow {
  id: string;
  code: string;
  name: string;
  city: string;
  address: string;
  manager_name: string;
  phone: string;
  capacity_sq_ft: number;
  status: 'active' | 'inactive';
  lot_count: number;
  material_count: number;
  available_sq_ft: number;
  held_sq_ft: number;
  sold_sq_ft: number;
  low_stock_count: number;
  out_of_stock_count: number;
}

export function WarehousesPage() {
  const { isAdmin } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [selectedId, setSelectedId] = useState<string>('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<WarehouseRow | null>(null);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [managerName, setManagerName] = useState('');
  const [phone, setPhone] = useState('');
  const [capacitySqFt, setCapacitySqFt] = useState('150000');

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.warehouses,
    queryFn: () => apiFetch<{ items: WarehouseRow[] }>('/api/warehouses'),
  });

  const activeWhId = selectedId || data?.items[0]?.id || '';

  const { data: detailData } = useQuery({
    queryKey: queryKeys.warehouse(activeWhId),
    queryFn: () =>
      apiFetch<{
        warehouse: WarehouseRow;
        heatmap: Array<{
          aisle: number;
          bays: Array<{
            aisle: number;
            bay: string;
            lotCount: number;
            availableSqFt: number;
            health: string;
          }>;
        }>;
      }>(`/api/warehouses/${activeWhId}`),
    enabled: Boolean(activeWhId),
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        city: city.trim(),
        address: address.trim(),
        managerName: managerName.trim(),
        phone: phone.trim(),
        capacitySqFt: Number(capacitySqFt) || 100000,
      };
      if (editing) {
        return apiFetch(`/api/warehouses/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return apiFetch('/api/warehouses', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: async () => {
      broadcastStockChange('warehouse');
      await queryClient.invalidateQueries();
      setModalOpen(false);
      toast({
        title: editing ? 'Warehouse updated' : 'Warehouse created',
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Failed to save warehouse',
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  const openModal = (wh?: WarehouseRow) => {
    if (wh) {
      setEditing(wh);
      setCode(wh.code);
      setName(wh.name);
      setCity(wh.city);
      setAddress(wh.address);
      setManagerName(wh.manager_name);
      setPhone(wh.phone);
      setCapacitySqFt(String(wh.capacity_sq_ft));
    } else {
      setEditing(null);
      setCode('');
      setName('');
      setCity('');
      setAddress('');
      setManagerName('');
      setPhone('');
      setCapacitySqFt('150000');
    }
    setModalOpen(true);
  };

  const cellBg = (h: string) => {
    if (h === 'in_stock') return 'bg-blue-600 text-white';
    if (h === 'normal') return 'bg-blue-200 text-blue-900';
    if (h === 'low_stock') return 'bg-amber-500 text-white';
    if (h === 'out_of_stock') return 'bg-rose-500 text-white';
    return 'bg-slate-100 text-slate-400';
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Warehouses & Yards</h2>
          <p className="text-xs text-slate-500">
            Stone stock distribution, rack utilization, and aisle/bay layout across locations
          </p>
        </div>

        {isAdmin && (
          <Button onClick={() => openModal()}>
            <Plus className="h-4 w-4" />
            Add Warehouse
          </Button>
        )}
      </div>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-44 w-full" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {(data?.items ?? []).map((w) => {
            const pct = Math.min(
              100,
              Math.round((w.available_sq_ft / Math.max(1, w.capacity_sq_ft)) * 100),
            );
            const selected = w.id === activeWhId;
            return (
              <Card
                key={w.id}
                onClick={() => setSelectedId(w.id)}
                className={cn(
                  'cursor-pointer p-4 transition-all',
                  selected ? 'ring-2 ring-blue-600 border-blue-300' : 'hover:border-slate-300',
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                      <WarehouseIcon className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">{w.name}</h3>
                      <p className="font-mono text-[11px] text-slate-500">{w.code}</p>
                    </div>
                  </div>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openModal(w);
                      }}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                      title="Edit Warehouse"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="mt-3 space-y-1 text-xs text-slate-600">
                  <p className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-slate-400" />
                    {w.city}
                  </p>
                  {w.manager_name && (
                    <p className="flex items-center gap-1.5">
                      <User className="h-3.5 w-3.5 text-slate-400" />
                      {w.manager_name}
                    </p>
                  )}
                  {w.phone && (
                    <p className="flex items-center gap-1.5">
                      <Phone className="h-3.5 w-3.5 text-slate-400" />
                      {w.phone}
                    </p>
                  )}
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2 text-center text-xs">
                  <div>
                    <div className="font-bold tabular-nums text-slate-900">
                      {w.material_count}
                    </div>
                    <div className="text-[10px] text-slate-500">Materials</div>
                  </div>
                  <div>
                    <div className="font-bold tabular-nums text-slate-900">{w.lot_count}</div>
                    <div className="text-[10px] text-slate-500">Lots</div>
                  </div>
                  <div>
                    <div className="font-bold tabular-nums text-blue-700">{pct}%</div>
                    <div className="text-[10px] text-slate-500">Used</div>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between text-xs">
                  <span className="text-slate-500">Available</span>
                  <span className="font-semibold tabular-nums text-slate-900">
                    {formatQtyWithUnit(w.available_sq_ft, 'sq_ft', 0)}
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Selected Warehouse Rack Heatmap */}
      {detailData?.warehouse && (
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Rack Map — {detailData.warehouse.name}
              </h3>
              <p className="text-xs text-slate-500">
                Click any bay cell to filter lots located in that aisle & bay
              </p>
            </div>
            <Badge className="border-slate-200 bg-slate-50 text-slate-700">
              {detailData.warehouse.address || detailData.warehouse.city}
            </Badge>
          </div>

          <div className="mt-4 overflow-x-auto">
            <div className="min-w-[520px] space-y-2">
              {detailData.heatmap.map((row) => (
                <div
                  key={row.aisle}
                  className="grid grid-cols-[70px_repeat(8,minmax(0,1fr))] items-center gap-2"
                >
                  <span className="text-xs font-medium text-slate-500">
                    Aisle {row.aisle}
                  </span>
                  {row.bays.map((b) => (
                    <button
                      key={b.bay}
                      type="button"
                      onClick={() =>
                        navigate(
                          `/lots?warehouseId=${detailData.warehouse.id}&aisle=${b.aisle}&bay=${b.bay}`,
                        )
                      }
                      className={cn(
                        'flex flex-col items-center justify-center rounded-lg py-2 text-[11px] font-semibold transition-transform hover:scale-[1.03]',
                        cellBg(b.health),
                      )}
                    >
                      <span>
                        {b.aisle}
                        {b.bay}
                      </span>
                      <span className="text-[10px] opacity-90">
                        {b.lotCount > 0 ? `${formatQty(b.availableSqFt, 0)}` : '—'}
                      </span>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}

      <Modal
        open={modalOpen}
        onOpenChange={setModalOpen}
        title={editing ? `Edit ${editing.name}` : 'Add Warehouse / Stone Yard'}
        maxWidth="max-w-lg"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="space-y-3"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="wh-code">Code *</Label>
              <Input
                id="wh-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="WH-DELHI"
                required
              />
            </div>
            <div>
              <Label htmlFor="wh-name">Warehouse Name *</Label>
              <Input
                id="wh-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Delhi NCR Showroom"
                required
              />
            </div>
            <div>
              <Label htmlFor="wh-city">City *</Label>
              <Input
                id="wh-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="wh-cap">Capacity (sq. ft.)</Label>
              <Input
                id="wh-cap"
                type="number"
                value={capacitySqFt}
                onChange={(e) => setCapacitySqFt(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="wh-mgr">Yard Manager</Label>
              <Input
                id="wh-mgr"
                value={managerName}
                onChange={(e) => setManagerName(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="wh-phone">Phone</Label>
              <Input
                id="wh-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="wh-addr">Address</Label>
            <Input
              id="wh-addr"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save Warehouse'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
