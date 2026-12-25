import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search, ArrowRight, Layers, PackageCheck, X } from 'lucide-react';
import * as Dialog from '@radix-ui/react-dialog';
import { apiFetch } from '@/client/lib/api';
import { formatQtyWithUnit } from '@shared/quantity';
import type { QuantityUnit } from '@shared/constants';
import { StoneSwatch } from '@/client/components/stone/StoneSwatch';
import { Badge } from '@/client/components/ui/primitives';
import { getLotStatusMeta } from '@/client/lib/utils';

interface SearchLot {
  id: string;
  lot_number: string;
  thickness_mm: number;
  process: string;
  available_qty: number;
  held_qty: number;
  quantity_unit: QuantityUnit;
  warehouse_name: string;
  rack_location: string;
  status: string;
}

interface SearchMaterial {
  id: string;
  sku: string;
  name: string;
  category: string;
  color: string;
  origin: string;
  primary_image_url: string | null;
  lot_count: number;
  available_sq_ft: number;
  lots: SearchLot[];
}

export function GlobalSearch({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const navigate = useNavigate();
  const [term, setTerm] = useState('');
  const [debounced, setDebounced] = useState('');

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(term.trim()), 180);
    return () => window.clearTimeout(t);
  }, [term]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  const { data, isFetching } = useQuery({
    queryKey: ['global-search', debounced],
    queryFn: () =>
      apiFetch<{ items: SearchMaterial[] }>(
        `/api/materials?search=${encodeURIComponent(debounced)}&pageSize=8`,
      ),
    enabled: open,
  });

  const go = (path: string) => {
    onOpenChange(false);
    navigate(path);
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px]" />
        <Dialog.Content className="fixed top-16 left-1/2 z-50 w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl focus:outline-none">
          <Dialog.Title className="sr-only">Global Inventory Search</Dialog.Title>
          <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
            <Search className="h-4 w-4 text-slate-400" />
            <input
              autoFocus
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="Search material, SKU, lot number, finish, origin (e.g. Ottoman, OTT-001)..."
              className="w-full text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            {term && (
              <button
                type="button"
                onClick={() => setTerm('')}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="max-h-[65vh] overflow-y-auto p-3">
            {isFetching && (
              <p className="px-2 py-6 text-center text-xs text-slate-500">
                Searching 450+ materials & lots...
              </p>
            )}

            {!isFetching && (data?.items ?? []).length === 0 && (
              <p className="px-2 py-8 text-center text-xs text-slate-500">
                No matching materials or lots found for "{debounced}".
              </p>
            )}

            <div className="space-y-2.5">
              {(data?.items ?? []).map((mat) => (
                <div
                  key={mat.id}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3"
                >
                  <button
                    type="button"
                    onClick={() => go(`/materials/${mat.id}`)}
                    className="flex w-full items-center justify-between gap-3 text-left group"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <StoneSwatch
                        src={mat.primary_image_url}
                        alt={mat.name}
                        color={mat.color}
                        className="h-10 w-12 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-semibold text-slate-900 group-hover:text-blue-600">
                            {mat.name}
                          </span>
                          <span className="text-xs font-mono text-slate-500">{mat.sku}</span>
                        </div>
                        <p className="text-xs text-slate-500">
                          {mat.category} · {mat.color} · {mat.origin} · {mat.lot_count} lots
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-blue-600" />
                  </button>

                  {mat.lots && mat.lots.length > 0 && (
                    <div className="mt-2.5 grid gap-1.5 border-t border-slate-200/70 pt-2 sm:grid-cols-2">
                      {mat.lots.map((lot) => {
                        const meta = getLotStatusMeta(lot.status);
                        return (
                          <button
                            key={lot.id}
                            type="button"
                            onClick={() => go(`/lots/${lot.id}`)}
                            className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left text-xs hover:border-blue-300 hover:bg-blue-50/40"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <Layers className="h-3 w-3 text-blue-600" />
                                <span className="font-mono font-semibold text-slate-800">
                                  {lot.lot_number}
                                </span>
                                <span className="text-slate-500">
                                  {lot.thickness_mm}mm {lot.process}
                                </span>
                              </div>
                              <p className="mt-0.5 truncate text-[11px] text-slate-500">
                                {lot.warehouse_name} · {lot.rack_location}
                              </p>
                            </div>
                            <div className="ml-2 text-right shrink-0">
                              <div className="font-semibold tabular-nums text-slate-900">
                                {formatQtyWithUnit(lot.available_qty, lot.quantity_unit)}
                              </div>
                              <Badge className={meta.className}>{meta.label}</Badge>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-4 py-2 text-[11px] text-slate-500">
            <span className="flex items-center gap-1.5">
              <PackageCheck className="h-3.5 w-3.5 text-blue-600" />
              Material → Multi-Lot Hierarchy
            </span>
            <span>Press Esc to close</span>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
