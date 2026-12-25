import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { HoldStatus, LotStatus, StockAction } from '@shared/constants';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const diffSec = Math.round((Date.now() - d.getTime()) / 1000);
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function getGreeting(name: string): string {
  const hour = new Date().getHours();
  const part = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const first = name.split(' ')[0] || name;
  return `${part}, ${first}`;
}

export function getLotStatusMeta(status: LotStatus | string) {
  switch (status) {
    case 'available':
      return { label: 'Available', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    case 'low_stock':
      return { label: 'Low Stock', className: 'bg-amber-50 text-amber-700 border-amber-200' };
    case 'held':
      return { label: 'All Held', className: 'bg-blue-50 text-blue-700 border-blue-200' };
    case 'out_of_stock':
      return { label: 'Out of Stock', className: 'bg-rose-50 text-rose-700 border-rose-200' };
    case 'archived':
      return { label: 'Archived', className: 'bg-slate-100 text-slate-600 border-slate-200' };
    default:
      return { label: status, className: 'bg-slate-100 text-slate-700 border-slate-200' };
  }
}

export function getTxActionMeta(action: StockAction | string) {
  switch (action) {
    case 'STOCK_IN':
      return { label: 'Stock In', className: 'bg-blue-50 text-blue-700 border-blue-200' };
    case 'HOLD':
      return { label: 'Hold / Reserved', className: 'bg-amber-50 text-amber-700 border-amber-200' };
    case 'RELEASE':
      return { label: 'Released', className: 'bg-cyan-50 text-cyan-700 border-cyan-200' };
    case 'SOLD':
      return { label: 'Direct Sale', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    case 'SELL_RESERVED':
      return { label: 'Reserved Sold', className: 'bg-indigo-50 text-indigo-700 border-indigo-200' };
    default:
      return { label: action, className: 'bg-slate-100 text-slate-700 border-slate-200' };
  }
}

export function getHoldStatusMeta(status: HoldStatus | string) {
  switch (status) {
    case 'active':
      return { label: 'Active Hold', className: 'bg-amber-50 text-amber-700 border-amber-200' };
    case 'partially_fulfilled':
      return { label: 'Partial', className: 'bg-blue-50 text-blue-700 border-blue-200' };
    case 'sold':
      return { label: 'Converted to Sale', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    case 'released':
      return { label: 'Released', className: 'bg-slate-100 text-slate-600 border-slate-200' };
    case 'expired':
      return { label: 'Expired', className: 'bg-rose-50 text-rose-700 border-rose-200' };
    default:
      return { label: status, className: 'bg-slate-100 text-slate-600 border-slate-200' };
  }
}
