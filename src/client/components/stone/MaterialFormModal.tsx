import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Upload, Film, Image as ImageIcon, Trash2 } from 'lucide-react';
import {
  MATERIAL_CATEGORIES,
  QUANTITY_UNITS,
  QUANTITY_UNIT_META,
  STONE_COLORS,
  type MaterialCategory,
  type QuantityUnit,
} from '@shared/constants';
import type { MediaItem } from '@shared/schemas';
import { apiFetch } from '@/client/lib/api';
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

export interface EditableMaterial {
  id: string;
  sku: string;
  name: string;
  category: MaterialCategory;
  color: string;
  origin: string;
  description: string;
  primary_image_url: string | null;
  additionalImages?: MediaItem[];
  videos?: MediaItem[];
  reorder_level: number;
  default_unit: QuantityUnit;
  status: 'active' | 'archived';
}

export function MaterialFormModal({
  open,
  onOpenChange,
  initial,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial?: EditableMaterial | null;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState<MaterialCategory>('Marble');
  const [color, setColor] = useState<string>('Beige / Cream');
  const [origin, setOrigin] = useState('');
  const [reorderLevel, setReorderLevel] = useState('250');
  const [defaultUnit, setDefaultUnit] = useState<QuantityUnit>('sq_ft');
  const [description, setDescription] = useState('');
  const [primaryImageUrl, setPrimaryImageUrl] = useState<string | null>(null);
  const [additionalImages, setAdditionalImages] = useState<MediaItem[]>([]);
  const [videos, setVideos] = useState<MediaItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [errorText, setErrorText] = useState('');

  useEffect(() => {
    if (!open) return;
    if (initial) {
      setSku(initial.sku);
      setName(initial.name);
      setCategory(initial.category);
      setColor(initial.color);
      setOrigin(initial.origin);
      setReorderLevel(String(initial.reorder_level ?? 250));
      setDefaultUnit(initial.default_unit ?? 'sq_ft');
      setDescription(initial.description ?? '');
      setPrimaryImageUrl(initial.primary_image_url ?? null);
      setAdditionalImages(initial.additionalImages ?? []);
      setVideos(initial.videos ?? []);
    } else {
      setSku('');
      setName('');
      setCategory('Marble');
      setColor('Beige / Cream');
      setOrigin('Rajasthan, India');
      setReorderLevel('250');
      setDefaultUnit('sq_ft');
      setDescription('');
      setPrimaryImageUrl(null);
      setAdditionalImages([]);
      setVideos([]);
    }
    setErrorText('');
  }, [initial, open]);

  const handleUploadMedia = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setErrorText('');
    try {
      for (const rawFile of Array.from(files)) {
        const isVideo = rawFile.type.startsWith('video/');
        const form = new FormData();
        if (isVideo) {
          form.append('file', rawFile);
        } else {
          const opt = await optimizeImageForUpload(rawFile);
          form.append('file', opt.file);
          if (opt.width) form.append('width', String(opt.width));
          if (opt.height) form.append('height', String(opt.height));
        }
        form.append('entityType', 'material');
        if (initial?.id) form.append('entityId', initial.id);

        const res = await apiFetch<{ asset: MediaItem & { mediaType: 'image' | 'video' } }>(
          '/api/media/upload',
          { method: 'POST', body: form },
        );

        if (res.asset.mediaType === 'video') {
          setVideos((prev) => [...prev, res.asset]);
        } else {
          if (!primaryImageUrl || primaryImageUrl.includes('/swatches/')) {
            setPrimaryImageUrl(res.asset.url);
          } else {
            setAdditionalImages((prev) => [...prev, res.asset]);
          }
        }
      }
      toast({ title: 'Media uploaded to Cloudflare R2', variant: 'success' });
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Media upload failed');
    } finally {
      setUploading(false);
    }
  };

  const mutation = useMutation({
    mutationFn: async () => {
      const payload = {
        sku: sku.trim().toUpperCase(),
        name: name.trim(),
        category,
        color,
        origin: origin.trim(),
        reorderLevel: Number(reorderLevel) || 0,
        defaultUnit,
        description: description.trim(),
        primaryImageUrl,
        additionalImages,
        videos,
      };
      if (initial) {
        return apiFetch(`/api/materials/${initial.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return apiFetch('/api/materials', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: async () => {
      broadcastStockChange('material');
      await queryClient.invalidateQueries();
      onOpenChange(false);
      toast({
        title: initial ? 'Material updated' : 'Material created',
        description: `${name} (${sku.toUpperCase()}) saved.`,
        variant: 'success',
      });
    },
    onError: (err) => {
      setErrorText(err instanceof Error ? err.message : 'Failed to save material');
    },
  });

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={initial ? `Edit Material — ${initial.name}` : 'Create New Stone Material'}
      description="Manage material master metadata, photos, and videos."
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
          <div>
            <Label htmlFor="mat-sku">Unique SKU *</Label>
            <Input
              id="mat-sku"
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              placeholder="e.g. SG-MAR-451"
              required
            />
          </div>
          <div>
            <Label htmlFor="mat-name">Material Name *</Label>
            <Input
              id="mat-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Ottoman Marble"
              required
            />
          </div>
          <div>
            <Label htmlFor="mat-cat">Category *</Label>
            <Select
              id="mat-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value as MaterialCategory)}
            >
              {MATERIAL_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="mat-color">Color *</Label>
            <Select
              id="mat-color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
            >
              {STONE_COLORS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="mat-origin">Quarry Origin *</Label>
            <Input
              id="mat-origin"
              value={origin}
              onChange={(e) => setOrigin(e.target.value)}
              placeholder="e.g. Turkey, Carrara, Rajasthan"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label htmlFor="mat-unit">Default Unit</Label>
              <Select
                id="mat-unit"
                value={defaultUnit}
                onChange={(e) => setDefaultUnit(e.target.value as QuantityUnit)}
              >
                {QUANTITY_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {QUANTITY_UNIT_META[u].shortLabel}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="mat-reorder">Reorder Level</Label>
              <Input
                id="mat-reorder"
                type="number"
                step="0.01"
                min="0"
                value={reorderLevel}
                onChange={(e) => setReorderLevel(e.target.value)}
              />
            </div>
          </div>
        </div>

        <div>
          <Label htmlFor="mat-desc">Description & Export Specifications</Label>
          <Textarea
            id="mat-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Stone veining pattern, resin treatment, recommended applications..."
          />
        </div>

        {/* R2 Media Upload Section */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-slate-800">
                Photos & Videos (Optimized WebP + Cloudflare Edge Storage)
              </p>
              <p className="text-[11px] text-slate-500">
                Images are resized & converted to WebP before upload. MP4/WebM videos supported.
              </p>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50">
              <Upload className="h-3.5 w-3.5" />
              {uploading ? 'Uploading...' : 'Upload Media'}
              <input
                type="file"
                multiple
                accept="image/webp,image/jpeg,image/png,image/avif,video/mp4,video/webm"
                className="hidden"
                disabled={uploading}
                onChange={(e) => handleUploadMedia(e.target.files)}
              />
            </label>
          </div>

          {(primaryImageUrl || additionalImages.length > 0 || videos.length > 0) && (
            <div className="mt-3 flex flex-wrap gap-2.5">
              {primaryImageUrl && (
                <div className="relative h-16 w-20 overflow-hidden rounded-lg border-2 border-blue-500 bg-white">
                  <img
                    src={primaryImageUrl}
                    alt="Primary"
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute bottom-0 left-0 right-0 bg-blue-600/90 text-center text-[9px] font-semibold text-white">
                    Primary
                  </span>
                </div>
              )}
              {additionalImages.map((img, i) => (
                <div
                  key={img.id}
                  className="group relative h-16 w-20 overflow-hidden rounded-lg border border-slate-200 bg-white"
                >
                  <img src={img.url} alt="" className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() =>
                      setAdditionalImages((prev) => prev.filter((_, idx) => idx !== i))
                    }
                    className="absolute top-1 right-1 rounded bg-white/90 p-0.5 text-rose-600 opacity-0 group-hover:opacity-100"
                    title="Remove"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
              {videos.map((vid, i) => (
                <div
                  key={vid.id}
                  className="relative flex h-16 w-24 flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-900 text-white"
                >
                  <Film className="h-4 w-4 text-blue-300" />
                  <span className="mt-1 text-[10px]">Video {i + 1}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setVideos((prev) => prev.filter((_, idx) => idx !== i))
                    }
                    className="absolute top-1 right-1 rounded bg-white/20 p-0.5 text-white hover:bg-rose-600"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {!primaryImageUrl && additionalImages.length === 0 && (
            <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-500">
              <ImageIcon className="h-3.5 w-3.5" />
              No custom photo uploaded yet; stone swatch preview will display automatically.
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
            disabled={mutation.isPending}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={mutation.isPending || uploading}>
            {mutation.isPending
              ? 'Saving...'
              : initial
                ? 'Save Material'
                : 'Create Material'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
