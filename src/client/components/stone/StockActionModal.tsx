import React, { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BookmarkCheck, BadgeCheck, RotateCcw, PackageCheck } from 'lucide-react';
import type { QuantityUnit } from '@shared/constants';
import { addQty, formatQtyWithUnit, subQty } from '@shared/quantity';
import { apiFetch } from '@/client/lib/api';
import { broadcastStockChange } from '@/client/hooks/use-live-sync';
import { useToast } from '@/client/hooks/use-toast';
import { Button, Input, Label, Modal, Textarea } from '@/client/components/ui/primitives';

export type StockModalMode = 'HOLD' | 'SOLD' | 'RELEASE' | 'SELL_RESERVED';

export interface StockActionTarget {
  mode: StockModalMode;
  lotId: string;
  lotNumber: string;
  materialName: string;
  quantityUnit: QuantityUnit;
  availableQty: number;
  heldQty: number;
  soldQty: number;
  holdId?: string;
  holdRemainingQty?: number;
  customerName?: string;
}

export function StockActionModal({
  target,
  open,
  onOpenChange,
}: {
  target: StockActionTarget | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [quantity, setQuantity] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [errorText, setErrorText] = useState('');

  useEffect(() => {
    if (!target || !open) return;
    setQuantity('');
    setCustomerName(target.customerName ?? '');
    setCustomerPhone('');
    setReferenceNo('');
    setExpiresAt(new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10));
    setReason(
      target.mode === 'RELEASE'
        ? 'Customer cancelled / partial release'
        : target.mode === 'SELL_RESERVED'
          ? 'Converted reserved hold into final sale'
          : target.mode === 'SOLD'
            ? 'Direct showroom/export sale'
            : '',
    );
    setNotes('');
    setErrorText('');
  }, [target, open]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!target) throw new Error('No lot selected');
      const qtyNum = Number(quantity);
      if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
        throw new Error('Enter a valid quantity greater than zero.');
      }

      if (target.mode === 'HOLD') {
        return apiFetch('/api/stock/hold', {
          method: 'POST',
          body: JSON.stringify({
            lotId: target.lotId,
            quantity: qtyNum,
            customerName,
            customerPhone,
            projectRef: referenceNo,
            expiresAt: expiresAt || null,
            notes,
          }),
        });
      }
      if (target.mode === 'SOLD') {
        return apiFetch('/api/stock/sold', {
          method: 'POST',
          body: JSON.stringify({
            lotId: target.lotId,
            quantity: qtyNum,
            customerName,
            referenceNo,
            reason,
            notes,
          }),
        });
      }
      if (target.mode === 'RELEASE') {
        return apiFetch('/api/stock/release', {
          method: 'POST',
          body: JSON.stringify({
            holdId: target.holdId,
            quantity: qtyNum,
            reason,
            notes,
          }),
        });
      }
      return apiFetch('/api/stock/sell-reserved', {
        method: 'POST',
        body: JSON.stringify({
          holdId: target.holdId,
          quantity: qtyNum,
          referenceNo,
          reason,
          notes,
        }),
      });
    },
    onSuccess: async () => {
      broadcastStockChange(target?.mode ?? 'stock');
      await queryClient.invalidateQueries();
      onOpenChange(false);
      toast({
        title: 'Stock updated successfully',
        description: `${target?.materialName} (${target?.lotNumber}) updated.`,
        variant: 'success',
      });
    },
    onError: (err) => {
      setErrorText(err instanceof Error ? err.message : 'Stock update failed');
    },
  });

  if (!target) return null;

  const qtyNum = Number(quantity);
  const validPreviewQty = Number.isFinite(qtyNum) && qtyNum > 0 ? qtyNum : 0;
  const maxAllowed =
    target.mode === 'HOLD' || target.mode === 'SOLD'
      ? target.availableQty
      : (target.holdRemainingQty ?? target.heldQty);

  const previewAvail =
    target.mode === 'HOLD' || target.mode === 'SOLD'
      ? subQty(target.availableQty, validPreviewQty)
      : target.mode === 'RELEASE'
        ? addQty(target.availableQty, validPreviewQty)
        : target.availableQty; // SELL_RESERVED MUST NOT change available!

  const previewHeld =
    target.mode === 'HOLD'
      ? addQty(target.heldQty, validPreviewQty)
      : target.mode === 'RELEASE' || target.mode === 'SELL_RESERVED'
        ? subQty(target.heldQty, validPreviewQty)
        : target.heldQty;

  const previewSold =
    target.mode === 'SOLD' || target.mode === 'SELL_RESERVED'
      ? addQty(target.soldQty, validPreviewQty)
      : target.soldQty;

  const titleMap: Record<StockModalMode, { title: string; icon: React.ReactNode }> = {
    HOLD: {
      title: `Hold / Reserve Stock — ${target.lotNumber}`,
      icon: <BookmarkCheck className="h-4 w-4 text-amber-600" />,
    },
    SOLD: {
      title: `Direct Sale (Stock Out) — ${target.lotNumber}`,
      icon: <BadgeCheck className="h-4 w-4 text-emerald-600" />,
    },
    RELEASE: {
      title: `Release Held Stock — ${target.lotNumber}`,
      icon: <RotateCcw className="h-4 w-4 text-cyan-600" />,
    },
    SELL_RESERVED: {
      title: `Convert Hold to Sale — ${target.lotNumber}`,
      icon: <PackageCheck className="h-4 w-4 text-indigo-600" />,
    },
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={titleMap[target.mode].title}
      description={`${target.materialName} · Max allowed: ${formatQtyWithUnit(maxAllowed, target.quantityUnit)}`}
      maxWidth="max-w-lg"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setErrorText('');
          if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
            setErrorText('Quantity must be greater than zero.');
            return;
          }
          if (qtyNum > maxAllowed) {
            setErrorText(
              `Entered quantity (${qtyNum}) exceeds allowed balance (${maxAllowed}).`,
            );
            return;
          }
          mutation.mutate();
        }}
        className="space-y-4"
      >
        {/* Live Before -> After Balance Preview */}
        <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-center">
          <div>
            <p className="text-[11px] font-medium text-slate-500">Available</p>
            <p className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">
              {formatQtyWithUnit(Math.max(0, previewAvail), target.quantityUnit)}
            </p>
            <p className="text-[10px] text-slate-400">
              was {formatQtyWithUnit(target.availableQty, target.quantityUnit)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Held</p>
            <p className="mt-0.5 text-sm font-semibold tabular-nums text-amber-700">
              {formatQtyWithUnit(Math.max(0, previewHeld), target.quantityUnit)}
            </p>
            <p className="text-[10px] text-slate-400">
              was {formatQtyWithUnit(target.heldQty, target.quantityUnit)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-medium text-slate-500">Sold</p>
            <p className="mt-0.5 text-sm font-semibold tabular-nums text-emerald-700">
              {formatQtyWithUnit(Math.max(0, previewSold), target.quantityUnit)}
            </p>
            <p className="text-[10px] text-slate-400">
              was {formatQtyWithUnit(target.soldQty, target.quantityUnit)}
            </p>
          </div>
        </div>

        {target.mode === 'SELL_RESERVED' && (
          <p className="rounded-lg border border-indigo-200 bg-indigo-50/60 px-3 py-2 text-xs text-indigo-800">
            Converting a reservation deducts from <strong>Held</strong> and adds to{' '}
            <strong>Sold</strong>. <strong>Available</strong> quantity stays unchanged.
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="stock-qty">
              Quantity ({target.quantityUnit.replace('_', ' ')}) *
            </Label>
            <Input
              id="stock-qty"
              type="number"
              step="0.0001"
              min="0.0001"
              max={maxAllowed}
              placeholder={`e.g. 125.5 (max ${maxAllowed})`}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              required
            />
          </div>

          {(target.mode === 'HOLD' || target.mode === 'SOLD') && (
            <div>
              <Label htmlFor="stock-customer">Customer / Party Name *</Label>
              <Input
                id="stock-customer"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g. Oberoi Hospitality"
                required
              />
            </div>
          )}

          {target.mode === 'HOLD' && (
            <>
              <div>
                <Label htmlFor="stock-phone">Customer Phone</Label>
                <Input
                  id="stock-phone"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="+91 98..."
                />
              </div>
              <div>
                <Label htmlFor="stock-expiry">Hold Expiry Date</Label>
                <Input
                  id="stock-expiry"
                  type="date"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                />
              </div>
            </>
          )}

          {(target.mode === 'SOLD' || target.mode === 'SELL_RESERVED' || target.mode === 'HOLD') && (
            <div>
              <Label htmlFor="stock-ref">
                {target.mode === 'HOLD' ? 'Project Reference' : 'Invoice / Dispatch Ref'}
              </Label>
              <Input
                id="stock-ref"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                placeholder={target.mode === 'HOLD' ? 'PRJ-2026-...' : 'INV-2026-...'}
              />
            </div>
          )}

          {(target.mode === 'RELEASE' || target.mode === 'SOLD' || target.mode === 'SELL_RESERVED') && (
            <div className="sm:col-span-2">
              <Label htmlFor="stock-reason">Reason</Label>
              <Input
                id="stock-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
          )}
        </div>

        <div>
          <Label htmlFor="stock-notes">Notes</Label>
          <Textarea
            id="stock-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional slab selection or delivery instructions..."
            className="min-h-[64px]"
          />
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
            disabled={mutation.isPending}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending ? 'Processing...' : 'Confirm Stock Action'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
