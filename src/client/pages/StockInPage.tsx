import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PackagePlus, FileSpreadsheet, Upload, Download, CheckCircle2 } from 'lucide-react';
import {
  HEATMAP_AISLES,
  HEATMAP_BAYS,
  LOT_PROCESSES,
  LOT_THICKNESSES_MM,
  QUANTITY_UNITS,
  QUANTITY_UNIT_META,
  type QuantityUnit,
} from '@shared/constants';
import { formatQtyWithUnit } from '@shared/quantity';
import type { BulkImportRow } from '@shared/schemas';
import { apiFetch } from '@/client/lib/api';
import { queryKeys } from '@/client/lib/query-keys';
import { downloadBulkImportTemplate, parseImportFile } from '@/client/lib/excel';
import { broadcastStockChange } from '@/client/hooks/use-live-sync';
import { useToast } from '@/client/hooks/use-toast';
import { cn } from '@/client/lib/utils';
import {
  Badge,
  Button,
  Card,
  Input,
  Label,
  Select,
  Textarea,
} from '@/client/components/ui/primitives';

export function StockInPage() {
  const [urlParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [tab, setTab] = useState<'existing' | 'new_lot' | 'excel'>('existing');
  const [lotSearch, setLotSearch] = useState('');
  const [selectedLotId, setSelectedLotId] = useState(urlParams.get('lotId') ?? '');
  const [addQty, setAddQty] = useState('');
  const [slabDelta, setSlabDelta] = useState('0');
  const [source, setSource] = useState('');
  const [reason, setReason] = useState('Container arrival & inspection');
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');

  // New Lot state
  const [materialId, setMaterialId] = useState('');
  const [lotNumber, setLotNumber] = useState('');
  const [thicknessMm, setThicknessMm] = useState('18');
  const [process, setProcess] = useState('Polished');
  const [slabCount, setSlabCount] = useState('24');
  const [quantityUnit, setQuantityUnit] = useState<QuantityUnit>('sq_ft');
  const [initialQty, setInitialQty] = useState('');
  const [warehouseId, setWarehouseId] = useState('wh_kishangarh');
  const [aisle, setAisle] = useState('1');
  const [bay, setBay] = useState('A');
  const [newSource, setNewSource] = useState('');
  const [newReason, setNewReason] = useState('New quarry shipment received');

  // Excel import state
  const [parsedRows, setParsedRows] = useState<Array<Partial<BulkImportRow>>>([]);
  const [importSummary, setImportSummary] = useState<{
    createdMaterials: number;
    updatedMaterials: number;
    createdLots: number;
    stockedInLots: number;
    errorCount: number;
    errors: Array<{ row: number; message: string }>;
  } | null>(null);

  const { data: lotsData } = useQuery({
    queryKey: ['stock-in-lots', lotSearch],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          id: string;
          lot_number: string;
          material_name: string;
          thickness_mm: number;
          process: string;
          available_qty: number;
          quantity_unit: QuantityUnit;
        }>;
      }>(`/api/lots?search=${encodeURIComponent(lotSearch)}&pageSize=30`),
  });

  const { data: selectedLotDetail } = useQuery({
    queryKey: ['stock-in-lot-detail', selectedLotId],
    queryFn: () =>
      apiFetch<{
        lot: {
          id: string;
          lot_number: string;
          material_name: string;
          available_qty: number;
          quantity_unit: QuantityUnit;
        };
      }>(`/api/lots/${selectedLotId}`),
    enabled: Boolean(selectedLotId),
  });

  const { data: materialsData } = useQuery({
    queryKey: ['stock-in-materials'],
    queryFn: () =>
      apiFetch<{ items: Array<{ id: string; sku: string; name: string }> }>(
        '/api/materials?pageSize=100',
      ),
    enabled: tab === 'new_lot',
  });

  const { data: warehousesData } = useQuery({
    queryKey: queryKeys.warehouses,
    queryFn: () =>
      apiFetch<{ items: Array<{ id: string; name: string; code: string }> }>(
        '/api/warehouses',
      ),
  });

  useEffect(() => {
    const paramId = urlParams.get('lotId');
    if (paramId) setSelectedLotId(paramId);
  }, [urlParams]);

  const existingMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/stock/in', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'existing_lot',
          lotId: selectedLotId,
          quantity: Number(addQty),
          slabCountDelta: Number(slabDelta) || 0,
          source,
          reason,
          referenceNo,
          notes,
        }),
      }),
    onSuccess: async () => {
      broadcastStockChange('STOCK_IN');
      await queryClient.invalidateQueries();
      setAddQty('');
      setSlabDelta('0');
      setReferenceNo('');
      setNotes('');
      toast({ title: 'Stock added successfully', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Stock In failed',
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  const newLotMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/stock/in', {
        method: 'POST',
        body: JSON.stringify({
          mode: 'new_lot',
          source: newSource,
          reason: newReason,
          referenceNo,
          lot: {
            materialId,
            lotNumber: lotNumber.trim().toUpperCase(),
            thicknessMm: Number(thicknessMm),
            process,
            slabCount: Number(slabCount) || 0,
            quantityUnit,
            initialQty: Number(initialQty),
            warehouseId,
            aisle: Number(aisle),
            bay,
            rackLocation: `Aisle ${aisle} - Rack ${bay}`,
            supplierName: newSource,
          },
        }),
      }),
    onSuccess: async () => {
      broadcastStockChange('STOCK_IN_NEW_LOT');
      await queryClient.invalidateQueries();
      setLotNumber('');
      setInitialQty('');
      toast({ title: 'New lot created and stocked in', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Failed to create lot',
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  const importMutation = useMutation({
    mutationFn: () =>
      apiFetch<NonNullable<typeof importSummary>>('/api/import/materials-lots', {
        method: 'POST',
        body: JSON.stringify({ rows: parsedRows }),
      }),
    onSuccess: async (res) => {
      setImportSummary(res);
      broadcastStockChange('BULK_IMPORT');
      await queryClient.invalidateQueries();
      toast({
        title: 'Excel import completed',
        description: `Created ${res.createdLots} lots, stocked ${res.stockedInLots} existing lots.`,
        variant: res.errorCount > 0 ? 'info' : 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'Bulk import failed',
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Stock In & Bulk Import</h2>
        <p className="text-xs text-slate-500">
          Add stock to existing lots, receive new quarry lots, or bulk import via Excel/CSV
        </p>
      </div>

      {/* Tabs */}
      <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
        {(
          [
            ['existing', 'Add to Existing Lot'],
            ['new_lot', 'Receive New Lot'],
            ['excel', 'Bulk Excel / CSV Import'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={cn(
              'rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors',
              tab === key
                ? 'bg-blue-600 text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'existing' && (
        <Card className="p-5 max-w-2xl">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              existingMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label htmlFor="sin-search">Find Lot</Label>
                <Input
                  id="sin-search"
                  value={lotSearch}
                  onChange={(e) => setLotSearch(e.target.value)}
                  placeholder="Type lot number or stone name (e.g. OTT-001)..."
                />
              </div>

              <div className="sm:col-span-2">
                <Label htmlFor="sin-lot">Select Lot *</Label>
                <Select
                  id="sin-lot"
                  value={selectedLotId}
                  onChange={(e) => setSelectedLotId(e.target.value)}
                  required
                >
                  <option value="">Choose lot...</option>
                  {selectedLotDetail?.lot &&
                    !(lotsData?.items ?? []).some(
                      (l) => l.id === selectedLotDetail.lot.id,
                    ) && (
                      <option value={selectedLotDetail.lot.id}>
                        {selectedLotDetail.lot.lot_number} —{' '}
                        {selectedLotDetail.lot.material_name} (Avail:{' '}
                        {formatQtyWithUnit(
                          selectedLotDetail.lot.available_qty,
                          selectedLotDetail.lot.quantity_unit,
                        )}
                        )
                      </option>
                    )}
                  {(lotsData?.items ?? []).map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.lot_number} — {l.material_name} ({l.thickness_mm}mm {l.process}) ·
                      Avail: {formatQtyWithUnit(l.available_qty, l.quantity_unit)}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <Label htmlFor="sin-qty">Quantity to Add *</Label>
                <Input
                  id="sin-qty"
                  type="number"
                  step="0.0001"
                  min="0.0001"
                  value={addQty}
                  onChange={(e) => setAddQty(e.target.value)}
                  placeholder="e.g. 250.5"
                  required
                />
              </div>

              <div>
                <Label htmlFor="sin-slabs">Additional Slabs</Label>
                <Input
                  id="sin-slabs"
                  type="number"
                  min="0"
                  value={slabDelta}
                  onChange={(e) => setSlabDelta(e.target.value)}
                />
              </div>

              <div>
                <Label htmlFor="sin-source">Source / Supplier *</Label>
                <Input
                  id="sin-source"
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                  placeholder="e.g. Anatolia Quarry Exports"
                  required
                />
              </div>

              <div>
                <Label htmlFor="sin-ref">PO / Container Reference</Label>
                <Input
                  id="sin-ref"
                  value={referenceNo}
                  onChange={(e) => setReferenceNo(e.target.value)}
                  placeholder="PO-2026-..."
                />
              </div>

              <div className="sm:col-span-2">
                <Label htmlFor="sin-reason">Reason *</Label>
                <Input
                  id="sin-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  required
                />
              </div>

              <div className="sm:col-span-2">
                <Label htmlFor="sin-notes">Notes</Label>
                <Textarea
                  id="sin-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="min-h-[60px]"
                />
              </div>
            </div>

            <Button type="submit" disabled={existingMutation.isPending}>
              <PackagePlus className="h-4 w-4" />
              {existingMutation.isPending ? 'Adding Stock...' : 'Confirm Stock In'}
            </Button>
          </form>
        </Card>
      )}

      {tab === 'new_lot' && (
        <Card className="p-5 max-w-2xl">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              newLotMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Label htmlFor="nl-mat">Material *</Label>
                <Select
                  id="nl-mat"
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

              <div>
                <Label htmlFor="nl-lot">Lot Number *</Label>
                <Input
                  id="nl-lot"
                  value={lotNumber}
                  onChange={(e) => setLotNumber(e.target.value)}
                  placeholder="e.g. OTT-004"
                  required
                />
              </div>

              <div>
                <Label htmlFor="nl-wh">Warehouse *</Label>
                <Select
                  id="nl-wh"
                  value={warehouseId}
                  onChange={(e) => setWarehouseId(e.target.value)}
                >
                  {(warehousesData?.items ?? []).map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <Label htmlFor="nl-thick">Thickness (mm) *</Label>
                <Select
                  id="nl-thick"
                  value={thicknessMm}
                  onChange={(e) => setThicknessMm(e.target.value)}
                >
                  {LOT_THICKNESSES_MM.map((t) => (
                    <option key={t} value={String(t)}>
                      {t} mm
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <Label htmlFor="nl-proc">Process / Finish *</Label>
                <Select
                  id="nl-proc"
                  value={process}
                  onChange={(e) => setProcess(e.target.value)}
                >
                  {LOT_PROCESSES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <Label htmlFor="nl-qty">Initial Quantity *</Label>
                <Input
                  id="nl-qty"
                  type="number"
                  step="0.0001"
                  min="0.0001"
                  value={initialQty}
                  onChange={(e) => setInitialQty(e.target.value)}
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label htmlFor="nl-unit">Unit</Label>
                  <Select
                    id="nl-unit"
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
                <div>
                  <Label htmlFor="nl-slabs">Slabs</Label>
                  <Input
                    id="nl-slabs"
                    type="number"
                    min="0"
                    value={slabCount}
                    onChange={(e) => setSlabCount(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="nl-aisle">Aisle</Label>
                <Select
                  id="nl-aisle"
                  value={aisle}
                  onChange={(e) => setAisle(e.target.value)}
                >
                  {HEATMAP_AISLES.map((a) => (
                    <option key={a} value={String(a)}>
                      Aisle {a}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <Label htmlFor="nl-bay">Bay</Label>
                <Select id="nl-bay" value={bay} onChange={(e) => setBay(e.target.value)}>
                  {HEATMAP_BAYS.map((b) => (
                    <option key={b} value={b}>
                      Bay {b}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <Label htmlFor="nl-source">Supplier / Block Source *</Label>
                <Input
                  id="nl-source"
                  value={newSource}
                  onChange={(e) => setNewSource(e.target.value)}
                  required
                />
              </div>

              <div>
                <Label htmlFor="nl-reason">Reason *</Label>
                <Input
                  id="nl-reason"
                  value={newReason}
                  onChange={(e) => setNewReason(e.target.value)}
                  required
                />
              </div>
            </div>

            <Button type="submit" disabled={newLotMutation.isPending}>
              <PackagePlus className="h-4 w-4" />
              {newLotMutation.isPending ? 'Creating...' : 'Create Lot & Stock In'}
            </Button>
          </form>
        </Card>
      )}

      {tab === 'excel' && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Bulk Excel / CSV Import (SheetJS)
              </h3>
              <p className="text-xs text-slate-500">
                Upload `.xlsx`, `.xls`, or `.csv` to create materials & add lots atomically.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={downloadBulkImportTemplate}>
                <Download className="h-4 w-4" />
                Download Sample Template
              </Button>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700">
                <Upload className="h-4 w-4" />
                Select Excel / CSV File
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const rows = await parseImportFile(file);
                    setParsedRows(rows);
                    setImportSummary(null);
                  }}
                />
              </label>
            </div>
          </div>

          {parsedRows.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50/60 px-4 py-2.5 text-xs">
                <span className="flex items-center gap-2 font-medium text-blue-900">
                  <FileSpreadsheet className="h-4 w-4 text-blue-600" />
                  Parsed {parsedRows.length} rows ready for validation & import
                </span>
                <Button
                  size="sm"
                  disabled={importMutation.isPending}
                  onClick={() => importMutation.mutate()}
                >
                  {importMutation.isPending ? 'Importing...' : `Import ${parsedRows.length} Rows`}
                </Button>
              </div>

              <div className="max-h-72 overflow-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase">
                    <tr>
                      <th className="px-3 py-2">SKU</th>
                      <th className="px-3 py-2">Material</th>
                      <th className="px-3 py-2">Lot No.</th>
                      <th className="px-3 py-2">Specs</th>
                      <th className="px-3 py-2 text-right">Qty</th>
                      <th className="px-3 py-2">Warehouse</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parsedRows.slice(0, 50).map((r, i) => (
                      <tr key={i}>
                        <td className="px-3 py-2 font-mono">{r.sku}</td>
                        <td className="px-3 py-2">{r.materialName}</td>
                        <td className="px-3 py-2 font-mono font-semibold">{r.lotNumber}</td>
                        <td className="px-3 py-2">
                          {r.thicknessMm}mm {r.process}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {r.quantity} {r.quantityUnit}
                        </td>
                        <td className="px-3 py-2">{r.warehouseCode}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {importSummary && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-xs">
              <div className="flex items-center gap-2 font-semibold text-emerald-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Import Summary
              </div>
              <div className="mt-2 flex flex-wrap gap-3">
                <Badge className="bg-white text-slate-800 border-slate-200">
                  Materials Created: {importSummary.createdMaterials}
                </Badge>
                <Badge className="bg-white text-slate-800 border-slate-200">
                  Lots Created: {importSummary.createdLots}
                </Badge>
                <Badge className="bg-white text-slate-800 border-slate-200">
                  Lots Stocked In: {importSummary.stockedInLots}
                </Badge>
                <Badge className="bg-white text-rose-700 border-rose-200">
                  Row Errors: {importSummary.errorCount}
                </Badge>
              </div>
              {importSummary.errors.length > 0 && (
                <ul className="mt-2 list-disc pl-5 text-rose-700">
                  {importSummary.errors.map((err, i) => (
                    <li key={i}>
                      Row {err.row}: {err.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
