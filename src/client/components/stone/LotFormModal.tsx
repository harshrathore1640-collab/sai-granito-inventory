import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Upload, Trash2 } from 'lucide-react';
import {
  HEATMAP_AISLES,
  HEATMAP_BAYS,
  LOT_PROCESSES,
  LOT_THICKNESSES_MM,
  QUANTITY_UNITS,
  QUANTITY_UNIT_META,
  type QuantityUnit,
} from '@shared/constants';
import type { MediaItem } from '@shared/schemas';
import { apiFetch } from '@/client/lib/api';
import { queryKeys } from '@/client/lib/query-keys';
import { optimizeImageForUpload } from '@/client/lib/image-optimizer';
import { broadcastStockChange } from '@/client/hooks/use-live-sync';
import { useToast } from '@/client/hooks/use-toast';
import {
  Button,
  Input,
  Label,
  Modal,
  Select,
  Textarea,
} from '@/client/components/ui/primitives';

export interface EditableLot {
  id: string;
  lot_number: string;
  material_id: string;
  thickness_mm: number;
  process: string;
  length_inches: number | null;
  width_inches: number | null;
  slab_count: number;
  quantity_unit: QuantityUnit;
  initial_qty: number;
  low_stock_threshold: number;
  warehouse_id: string;
  rack_location: string;
  aisle: number;
  bay: string;
  photographs?: MediaItem[];
  arrival_date: string;
  supplier_name: string;
  notes: string;
}

export function LotFormModal({
  open,
  onOpenChange,
  defaultMaterialId,
  initial,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultMaterialId?: string;
  initial?: EditableLot | null;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data: warehousesData } = useQuery({
    queryKey: queryKeys.warehouses,
    queryFn: () =>
      apiFetch<{ items: Array<{ id: string; code: string; name: string }> }>(
        '/api/warehouses',
      ),
    enabled: open,
  });

  const { data: materialsData } = useQuery({
    queryKey: ['materials-select'],
    queryFn: () =>
      apiFetch<{ items: Array<{ id: string; name: string; sku: string }> }>(
        '/api/materials?pageSize=100',
      ),
    enabled: open && !initial && !defaultMaterialId,
  });

  const [materialId, setMaterialId] = useState(defaultMaterialId ?? '');
  const [lotNumber, setLotNumber] = useState('');
  const [thicknessMm, setThicknessMm] = useState('18');
  const [process, setProcess] = useState('Polished');
  const [lengthInches, setLengthInches] = useState('118');
  const [widthInches, setWidthInches] = useState('72');
  const [slabCount, setSlabCount] = useState('24');
  const [quantityUnit, setQuantityUnit] = useState<QuantityUnit>('sq_ft');
  const [initialQty, setInitialQty] = useState('900');
  const [lowStockThreshold, setLowStockThreshold] = useState('200');
  const [warehouseId, setWarehouseId] = useState('');
  const [aisle, setAisle] = useState('1');
  const [bay, setBay] = useState('A');
  const [rackLocation, setRackLocation] = useState('Aisle 1 - Rack A');
  const [arrivalDate, setArrivalDate] = useState(new Date().toISOString().slice(0, 10));
  const [supplierName, setSupplierName] = useState('');
  const [notes, setNotes] = useState('');
  const [photographs, setPhotographs] = useState<MediaItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [errorText, setErrorText] = useState('');

  useEffect(() => {
    if (!open) return;
    if (initial) {
      setMaterialId(initial.material_id);
      setLotNumber(initial.lot_number);
      setThicknessMm(String(initial.thickness_mm));
      setProcess(initial.process);
      setLengthInches(initial.length_inches ? String(initial.length_inches) : '');
      setWidthInches(initial.width_inches ? String(initial.width_inches) : '');
      setSlabCount(String(initial.slab_count ?? 0));
      setQuantityUnit(initial.quantity_unit);
      setInitialQty(String(initial.initial_qty));
      setLowStockThreshold(String(initial.low_stock_threshold ?? 200));
      setWarehouseId(initial.warehouse_id);
      setAisle(String(initial.aisle ?? 1));
      setBay(initial.bay ?? 'A');
      setRackLocation(initial.rack_location);
      setArrivalDate(initial.arrival_date);
      setSupplierName(initial.supplier_name ?? '');
      setNotes(initial.notes ?? '');
      setPhotographs(initial.photographs ?? []);
    } else {
      setMaterialId(defaultMaterialId ?? '');
      setLotNumber('');
      setThicknessMm('18');
      setProcess('Polished');
      setLengthInches('118');
      setWidthInches('72');
      setSlabCount('24');
      setQuantityUnit('sq_ft');
      setInitialQty('900');
      setLowStockThreshold('200');
      setWarehouseId(warehousesData?.items[0]?.id ?? 'wh_kishangarh');
      setAisle('1');
      setBay('A');
      setRackLocation('Aisle 1 - Rack A');
      setArrivalDate(new Date().toISOString().slice(0, 10));
      setSupplierName('');
      setNotes('');
      setPhotographs([]);
    }
    setErrorText('');
  }, [initial, defaultMaterialId, open, warehousesData?.items]);

  const handleUploadPhotos = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      for (const f of Array.from(files)) {
        const opt = await optimizeImageForUpload(f);
        const form = new FormData();
        form.append('file', opt.file);
        form.append('entityType', 'lot');
        if (initial?.id) form.append('entityId', initial.id);
        const res = await apiFetch<{ asset: MediaItem }>('/api/media/upload', {
          method: 'POST',
          body: form,
        });
        setPhotographs((prev) => [...prev, res.asset]);
      }
      toast({ title: 'Lot photos uploaded to R2', variant: 'success' });
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Photo upload failed');
    } finally {
      setUploading(false);
    }
  };

  const mutation = useMutation({
    mutationFn: async () => {
      if (initial) {
        return apiFetch(`/api/lots/${initial.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            lotNumber: lotNumber.trim().toUpperCase(),
            thicknessMm: Number(thicknessMm),
            process: process.trim(),
            lengthInches: lengthInches ? Number(lengthInches) : null,
            widthInches: widthInches ? Number(widthInches) : null,
            slabCount: Number(slabCount) || 0,
            lowStockThreshold: Number(lowStockThreshold) || 0,
            warehouseId,
            aisle: Number(aisle),
            bay,
            rackLocation: rackLocation.trim(),
            photographs,
            arrivalDate,
            supplierName: supplierName.trim(),
            notes: notes.trim(),
          }),
        });
      }

      return apiFetch('/api/lots', {
        method: 'POST',
        body: JSON.stringify({
          lotNumber: lotNumber.trim().toUpperCase(),
          materialId,
          thicknessMm: Number(thicknessMm),
          process: process.trim(),
          lengthInches: lengthInches ? Number(lengthInches) : null,
          widthInches: widthInches ? Number(widthInches) : null,
          slabCount: Number(slabCount) || 0,
          quantityUnit,
          initialQty: Number(initialQty),
          lowStockThreshold: Number(lowStockThreshold) || 0,
          warehouseId: warehouseId || warehousesData?.items[0]?.id,
          aisle: Number(aisle),
          bay,
          rackLocation: rackLocation.trim() || `Aisle ${aisle} - Rack ${bay}`,
          photographs,
          arrivalDate,
          supplierName: supplierName.trim(),
          notes: notes.trim(),
        }),
      });
    },
    onSuccess: async () => {
      broadcastStockChange('lot');
      await queryClient.invalidateQueries();
      onOpenChange(false);
      toast({
        title: initial ? 'Lot updated' : 'Lot created',
        description: `Lot ${lotNumber.toUpperCase()} saved.`,
        variant: 'success',
      });
    },
    onError: (err) => {
      setErrorText(err instanceof Error ? err.message : 'Failed to save lot');
    },
  });

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={initial ? `Edit Lot — ${initial.lot_number}` : 'Create New Lot / Slab Bundle'}
      description="Specify thickness, surface process, dimensions, warehouse rack, and stock quantity."
      maxWidth="max-w-2xl"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          mutation.mutate();
        }}
        className="space-y-4"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {!initial && !defaultMaterialId && (
            <div className="sm:col-span-2">
              <Label htmlFor="lot-mat">Material *</Label>
              <Select
                id="lot-mat"
                value={materialId}
                onChange={(e) => setMaterialId(e.target.value)}
                required
              >
                <option value="">Select material...</option>
                {(materialsData?.items ?? []).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.sku})
                  </option>
                ))}
              </Select>
            </div>
          )}

          <div>
            <Label htmlFor="lot-num">Lot Number *</Label>
            <Input
              id="lot-num"
              value={lotNumber}
              onChange={(e) => setLotNumber(e.target.value)}
              placeholder="e.g. OTT-004"
              required
            />
          </div>

          <div>
            <Label htmlFor="lot-wh">Warehouse *</Label>
            <Select
              id="lot-wh"
              value={warehouseId}
              onChange={(e) => setWarehouseId(e.target.value)}
              required
            >
              {(warehousesData?.items ?? []).map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({w.code})
                </option>
              ))}
            </Select>
          </div>

          <div>
            <Label htmlFor="lot-thick">Thickness (mm) *</Label>
            <div className="flex gap-2">
              <Input
                id="lot-thick"
                type="number"
                step="0.5"
                min="1"
                value={thicknessMm}
                onChange={(e) => setThicknessMm(e.target.value)}
                required
              />
              <div className="flex gap-1">
                {LOT_THICKNESSES_MM.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setThicknessMm(String(t))}
                    className={`rounded-md border px-2 text-xs font-medium ${
                      Number(thicknessMm) === t
                        ? 'border-blue-600 bg-blue-50 text-blue-700'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <Label htmlFor="lot-proc">Process / Finish *</Label>
            <Input
              id="lot-proc"
              list="stone-processes"
              value={process}
              onChange={(e) => setProcess(e.target.value)}
              placeholder="Polished, Honed, Leather..."
              required
            />
            <datalist id="stone-processes">
              {LOT_PROCESSES.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <Label htmlFor="lot-len">Length (in)</Label>
              <Input
                id="lot-len"
                type="number"
                step="0.1"
                value={lengthInches}
                onChange={(e) => setLengthInches(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="lot-wid">Width (in)</Label>
              <Input
                id="lot-wid"
                type="number"
                step="0.1"
                value={widthInches}
                onChange={(e) => setWidthInches(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="lot-slabs">Slabs</Label>
              <Input
                id="lot-slabs"
                type="number"
                min="0"
                value={slabCount}
                onChange={(e) => setSlabCount(e.target.value)}
              />
            </div>
          </div>

          {!initial && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label htmlFor="lot-qty">Initial Qty *</Label>
                <Input
                  id="lot-qty"
                  type="number"
                  step="0.0001"
                  min="0.0001"
                  value={initialQty}
                  onChange={(e) => setInitialQty(e.target.value)}
                  required
                />
              </div>
              <div>
                <Label htmlFor="lot-unit">Unit</Label>
                <Select
                  id="lot-unit"
                  value={quantityUnit}
                  onChange={(e) => setQuantityUnit(e.target.value as QuantityUnit)}
                >
                  {QUANTITY_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {QUANTITY_UNIT_META[u].shortLabel}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          )}

          <div className="grid grid-cols-3 gap-2">
            <div>
              <Label htmlFor="lot-aisle">Aisle</Label>
              <Select
                id="lot-aisle"
                value={aisle}
                onChange={(e) => {
                  setAisle(e.target.value);
                  setRackLocation(`Aisle ${e.target.value} - Rack ${bay}`);
                }}
              >
                {HEATMAP_AISLES.map((a) => (
                  <option key={a} value={a}>
                    Aisle {a}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="lot-bay">Bay</Label>
              <Select
                id="lot-bay"
                value={bay}
                onChange={(e) => {
                  setBay(e.target.value);
                  setRackLocation(`Aisle ${aisle} - Rack ${e.target.value}`);
                }}
              >
                {HEATMAP_BAYS.map((b) => (
                  <option key={b} value={b}>
                    Bay {b}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="lot-thresh">Low Alert</Label>
              <Input
                id="lot-thresh"
                type="number"
                min="0"
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(e.target.value)}
              />
            </div>
          </div>

          <div>
            <Label htmlFor="lot-rack">Rack / Yard Location *</Label>
            <Input
              id="lot-rack"
              value={rackLocation}
              onChange={(e) => setRackLocation(e.target.value)}
              required
            />
          </div>

          <div>
            <Label htmlFor="lot-date">Arrival Date</Label>
            <Input
              id="lot-date"
              type="date"
              value={arrivalDate}
              onChange={(e) => setArrivalDate(e.target.value)}
            />
          </div>

          <div>
            <Label htmlFor="lot-supplier">Supplier / Block Source</Label>
            <Input
              id="lot-supplier"
              value={supplierName}
              onChange={(e) => setSupplierName(e.target.value)}
              placeholder="e.g. Anatolia Quarry Exports"
            />
          </div>
        </div>

        <div>
          <Label htmlFor="lot-notes">Inspection Notes</Label>
          <Textarea
            id="lot-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="min-h-[60px]"
          />
        </div>

        {/* Lot Photographs */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-800">
              Lot Slab Photographs (R2 CDN)
            </span>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50">
              <Upload className="h-3.5 w-3.5" />
              {uploading ? 'Uploading...' : 'Add Photos'}
              <input
                type="file"
                multiple
                accept="image/webp,image/jpeg,image/png,image/avif"
                className="hidden"
                disabled={uploading}
                onChange={(e) => handleUploadPhotos(e.target.files)}
              />
            </label>
          </div>
          {photographs.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {photographs.map((p, idx) => (
                <div
                  key={p.id}
                  className="group relative h-14 w-18 overflow-hidden rounded-lg border border-slate-200"
                >
                  <img src={p.url} alt="" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() =>
                      setPhotographs((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="absolute top-0.5 right-0.5 rounded bg-white/90 p-0.5 text-rose-600 opacity-0 group-hover:opacity-100"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {errorText && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {errorText}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={mutation.isPending || uploading}>
            {mutation.isPending ? 'Saving...' : initial ? 'Save Lot' : 'Create Lot'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
