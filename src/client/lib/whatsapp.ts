import { formatQtyWithUnit } from '@shared/quantity';
import type { QuantityUnit } from '@shared/constants';

export interface WhatsAppLotSummary {
  lotNumber: string;
  thicknessMm: number;
  process: string;
  availableQty: number;
  quantityUnit: QuantityUnit;
  slabCount?: number;
  warehouseName?: string;
}

export function buildWhatsAppMessage(params: {
  materialName: string;
  sku: string;
  category: string;
  origin: string;
  color: string;
  lots: WhatsAppLotSummary[];
  imageUrl?: string | null;
  customNote?: string;
  header?: string;
  footer?: string;
}): string {
  const originUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const absoluteImageUrl =
    params.imageUrl && params.imageUrl.startsWith('/')
      ? `${originUrl}${params.imageUrl}`
      : params.imageUrl;

  const lines: string[] = [];
  lines.push(`*${params.header || 'Sai Granito Natural Stone Exports'}*`);
  lines.push('');
  lines.push(`*Material:* ${params.materialName} (${params.sku})`);
  lines.push(`*Category:* ${params.category} | *Color:* ${params.color} | *Origin:* ${params.origin}`);
  lines.push('');
  lines.push('*Available Lots:*');
  if (params.lots.length === 0) {
    lines.push('• Contact export desk for upcoming container schedule.');
  } else {
    for (const l of params.lots) {
      const dims = l.slabCount ? ` · ${l.slabCount} slabs` : '';
      const wh = l.warehouseName ? ` · ${l.warehouseName}` : '';
      lines.push(
        `• *${l.lotNumber}*: ${l.thicknessMm}mm ${l.process} — *${formatQtyWithUnit(l.availableQty, l.quantityUnit)}*${dims}${wh}`,
      );
    }
  }
  if (params.customNote?.trim()) {
    lines.push('');
    lines.push(params.customNote.trim());
  }
  if (absoluteImageUrl) {
    lines.push('');
    lines.push(`Photo: ${absoluteImageUrl}`);
  }
  lines.push('');
  lines.push(params.footer || 'Reply to reserve slabs or schedule a yard inspection.');
  return lines.join('\n');
}

export function openWhatsAppShare(message: string, phoneNumber?: string) {
  const cleanPhone = phoneNumber ? phoneNumber.replace(/[^0-9]/g, '') : '';
  const encoded = encodeURIComponent(message);
  const url = cleanPhone ? `https://wa.me/${cleanPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}
