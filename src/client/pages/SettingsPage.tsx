import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Save, Download } from 'lucide-react';
import { QUANTITY_UNITS, QUANTITY_UNIT_META, type QuantityUnit } from '@shared/constants';
import { apiFetch } from '@/client/lib/api';
import { queryKeys } from '@/client/lib/query-keys';
import { exportMaterialsWorkbook } from '@/client/lib/excel';
import { useToast } from '@/client/hooks/use-toast';
import {
  Button,
  Card,
  Input,
  Label,
  Select,
  Skeleton,
  Textarea,
} from '@/client/components/ui/primitives';

interface SettingsPayload {
  companyName: string;
  defaultUnit: QuantityUnit;
  defaultLowStockThreshold: number;
  defaultHoldExpiryDays: number;
  whatsappHeader: string;
  whatsappFooter: string;
}

export function SettingsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.settings,
    queryFn: () => apiFetch<{ settings: SettingsPayload }>('/api/settings'),
  });

  const [companyName, setCompanyName] = useState('');
  const [defaultUnit, setDefaultUnit] = useState<QuantityUnit>('sq_ft');
  const [defaultLowStockThreshold, setDefaultLowStockThreshold] = useState('200');
  const [defaultHoldExpiryDays, setDefaultHoldExpiryDays] = useState('7');
  const [whatsappHeader, setWhatsappHeader] = useState('');
  const [whatsappFooter, setWhatsappFooter] = useState('');
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!data?.settings) return;
    setCompanyName(data.settings.companyName);
    setDefaultUnit(data.settings.defaultUnit);
    setDefaultLowStockThreshold(String(data.settings.defaultLowStockThreshold));
    setDefaultHoldExpiryDays(String(data.settings.defaultHoldExpiryDays));
    setWhatsappHeader(data.settings.whatsappHeader);
    setWhatsappFooter(data.settings.whatsappFooter);
  }, [data?.settings]);

  const mutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          companyName,
          defaultUnit,
          defaultLowStockThreshold: Number(defaultLowStockThreshold),
          defaultHoldExpiryDays: Number(defaultHoldExpiryDays),
          whatsappHeader,
          whatsappFooter,
        }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.settings });
      await queryClient.invalidateQueries({ queryKey: queryKeys.publicSettings });
      toast({ title: 'Settings saved', variant: 'success' });
    },
    onError: (err) => {
      toast({
        title: 'Failed to save settings',
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  const handleFullBackupExport = async () => {
    setExporting(true);
    try {
      const res = await apiFetch<{ items: Array<Record<string, unknown>> }>(
        '/api/materials?pageSize=100&page=1',
      );
      exportMaterialsWorkbook(
        res.items,
        `sai-granito-catalog-backup-${new Date().toISOString().slice(0, 10)}.xlsx`,
      );
      toast({ title: 'Excel backup exported', variant: 'success' });
    } finally {
      setExporting(false);
    }
  };

  if (isLoading) {
    return <Skeleton className="h-96 w-full max-w-2xl" />;
  }

  return (
    <div className="space-y-5 max-w-2xl">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">System Settings</h2>
        <p className="text-xs text-slate-500">
          Configure company defaults, quantity units, reservation expiry, and WhatsApp templates
        </p>
      </div>

      <Card className="p-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            mutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label htmlFor="set-company">Company Display Name</Label>
            <Input
              id="set-company"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              required
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <Label htmlFor="set-unit">Default Quantity Unit</Label>
              <Select
                id="set-unit"
                value={defaultUnit}
                onChange={(e) => setDefaultUnit(e.target.value as QuantityUnit)}
              >
                {QUANTITY_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {QUANTITY_UNIT_META[u].label}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="set-thresh">Default Low-Stock Alert</Label>
              <Input
                id="set-thresh"
                type="number"
                min="0"
                value={defaultLowStockThreshold}
                onChange={(e) => setDefaultLowStockThreshold(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="set-exp">Default Hold Expiry (Days)</Label>
              <Input
                id="set-exp"
                type="number"
                min="1"
                max="90"
                value={defaultHoldExpiryDays}
                onChange={(e) => setDefaultHoldExpiryDays(e.target.value)}
              />
            </div>
          </div>

          <div>
            <Label htmlFor="set-wa-head">WhatsApp Share Header</Label>
            <Input
              id="set-wa-head"
              value={whatsappHeader}
              onChange={(e) => setWhatsappHeader(e.target.value)}
            />
          </div>

          <div>
            <Label htmlFor="set-wa-foot">WhatsApp Share Footer</Label>
            <Textarea
              id="set-wa-foot"
              value={whatsappFooter}
              onChange={(e) => setWhatsappFooter(e.target.value)}
              className="min-h-[64px]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <Button
              type="button"
              variant="secondary"
              disabled={exporting}
              onClick={handleFullBackupExport}
            >
              <Download className="h-4 w-4" />
              {exporting ? 'Exporting...' : 'Download Excel Backup'}
            </Button>

            <Button type="submit" disabled={mutation.isPending}>
              <Save className="h-4 w-4" />
              {mutation.isPending ? 'Saving...' : 'Save Settings'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
