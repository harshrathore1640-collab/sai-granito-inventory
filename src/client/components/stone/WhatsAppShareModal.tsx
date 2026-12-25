import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Copy, MessageCircle, Check } from 'lucide-react';
import type { QuantityUnit } from '@shared/constants';
import { formatQtyWithUnit } from '@shared/quantity';
import { apiFetch } from '@/client/lib/api';
import { queryKeys } from '@/client/lib/query-keys';
import { buildWhatsAppMessage, openWhatsAppShare } from '@/client/lib/whatsapp';
import { useToast } from '@/client/hooks/use-toast';
import { Button, Input, Label, Modal, Textarea } from '@/client/components/ui/primitives';
import { StoneSwatch } from './StoneSwatch';

export interface ShareableMaterial {
  id: string;
  sku: string;
  name: string;
  category: string;
  color: string;
  origin: string;
  primary_image_url?: string | null;
  lots: Array<{
    id: string;
    lot_number: string;
    thickness_mm: number;
    process: string;
    available_qty: number;
    quantity_unit: QuantityUnit;
    slab_count?: number;
    warehouse_name?: string;
  }>;
}

export function WhatsAppShareModal({
  material,
  open,
  onOpenChange,
}: {
  material: ShareableMaterial | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { toast } = useToast();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [phone, setPhone] = useState('');
  const [customNote, setCustomNote] = useState('');
  const [copied, setCopied] = useState(false);

  const { data: settingsData } = useQuery({
    queryKey: queryKeys.publicSettings,
    queryFn: () =>
      apiFetch<{
        settings: { whatsappHeader: string; whatsappFooter: string };
      }>('/api/settings/public'),
    enabled: open,
  });

  React.useEffect(() => {
    if (material && open) {
      setSelectedIds(
        material.lots.filter((l) => l.available_qty > 0).map((l) => l.id),
      );
      setCopied(false);
    }
  }, [material, open]);

  const message = useMemo(() => {
    if (!material) return '';
    const chosenLots = material.lots
      .filter((l) => selectedIds.includes(l.id))
      .map((l) => ({
        lotNumber: l.lot_number,
        thicknessMm: l.thickness_mm,
        process: l.process,
        availableQty: l.available_qty,
        quantityUnit: l.quantity_unit,
        slabCount: l.slab_count,
        warehouseName: l.warehouse_name,
      }));

    return buildWhatsAppMessage({
      materialName: material.name,
      sku: material.sku,
      category: material.category,
      origin: material.origin,
      color: material.color,
      lots: chosenLots,
      imageUrl: material.primary_image_url,
      customNote,
      header: settingsData?.settings.whatsappHeader,
      footer: settingsData?.settings.whatsappFooter,
    });
  }, [material, selectedIds, customNote, settingsData]);

  if (!material) return null;

  const toggleLot = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={`Share on WhatsApp — ${material.name}`}
      description="Select lots to include and share material photo & live stock directly with your buyer."
      maxWidth="max-w-xl"
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
          <StoneSwatch
            src={material.primary_image_url}
            alt={material.name}
            color={material.color}
            className="h-14 w-16 shrink-0"
          />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900">{material.name}</p>
            <p className="text-xs text-slate-500">
              {material.sku} · {material.category} · {material.origin}
            </p>
          </div>
        </div>

        <div>
          <Label>Include Lots ({selectedIds.length} selected)</Label>
          <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 p-2">
            {material.lots.map((l) => (
              <label
                key={l.id}
                className="flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-xs hover:bg-slate-50"
              >
                <span className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(l.id)}
                    onChange={() => toggleLot(l.id)}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span className="font-mono font-semibold text-slate-800">
                    {l.lot_number}
                  </span>
                  <span className="text-slate-600">
                    {l.thickness_mm}mm {l.process}
                  </span>
                </span>
                <span className="font-semibold tabular-nums text-slate-900">
                  {formatQtyWithUnit(l.available_qty, l.quantity_unit)}
                </span>
              </label>
            ))}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="wa-phone">Customer WhatsApp (Optional)</Label>
            <Input
              id="wa-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98290 XXXXX"
            />
          </div>
          <div>
            <Label htmlFor="wa-note">Price / Offer Note (Optional)</Label>
            <Input
              id="wa-note"
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
              placeholder="e.g. EXW Kishangarh ₹245/sq.ft."
            />
          </div>
        </div>

        <div>
          <Label>Message Preview</Label>
          <Textarea
            value={message}
            readOnly
            className="min-h-[140px] bg-slate-50 font-mono text-xs"
          />
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button
            type="button"
            variant="secondary"
            onClick={async () => {
              await navigator.clipboard.writeText(message);
              setCopied(true);
              toast({ title: 'Message copied to clipboard', variant: 'success' });
            }}
          >
            {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            Copy Details
          </Button>
          <Button
            type="button"
            className="bg-emerald-600 hover:bg-emerald-700"
            onClick={() => openWhatsAppShare(message, phone)}
          >
            <MessageCircle className="h-4 w-4" />
            Open WhatsApp
          </Button>
        </div>
      </div>
    </Modal>
  );
}
