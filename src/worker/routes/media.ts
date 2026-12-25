import { Hono } from 'hono';
import {
  ALLOWED_IMAGE_MIME_TYPES,
  ALLOWED_VIDEO_MIME_TYPES,
} from '@shared/constants';
import type { AppEnv } from '../types';
import { requireRole } from '../lib/auth';
import { generateId } from '../lib/crypto';

export const mediaApiRoutes = new Hono<AppEnv>();
export const mediaPublicRoutes = new Hono<AppEnv>();

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MAX_VIDEO_BYTES_R2 = 50 * 1024 * 1024;
const MAX_VIDEO_BYTES_KV = 20 * 1024 * 1024;

mediaApiRoutes.post('/upload', requireRole('admin'), async (c) => {
  const user = c.get('user')!;
  const formData = await c.req.formData().catch(() => null);
  if (!formData) {
    return c.json({ error: 'Multipart form-data required' }, 400);
  }

  const rawFile = formData.get('file') as unknown;
  if (!rawFile || typeof rawFile !== 'object' || !('arrayBuffer' in rawFile)) {
    return c.json({ error: 'File field is required' }, 400);
  }
  const file = rawFile as File;

  const mimeType = file.type.toLowerCase();
  const isImage = (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(mimeType);
  const isVideo = (ALLOWED_VIDEO_MIME_TYPES as readonly string[]).includes(mimeType);
  if (!isImage && !isVideo) {
    return c.json(
      { error: `Unsupported media type "${mimeType}". Allowed: WebP, JPEG, PNG, AVIF, MP4, WebM.` },
      400,
    );
  }

  const maxVideoBytes = c.env.MEDIA_BUCKET ? MAX_VIDEO_BYTES_R2 : MAX_VIDEO_BYTES_KV;
  if (isImage && file.size > MAX_IMAGE_BYTES) {
    return c.json({ error: 'Image size must be 10 MB or smaller' }, 400);
  }
  if (isVideo && file.size > maxVideoBytes) {
    return c.json(
      { error: `Video size must be ${Math.round(maxVideoBytes / (1024 * 1024))} MB or smaller` },
      400,
    );
  }

  const entityTypeRaw = String(formData.get('entityType') ?? 'material');
  const entityType =
    entityTypeRaw === 'lot' || entityTypeRaw === 'avatar' ? entityTypeRaw : 'material';
  const entityId = formData.get('entityId') ? String(formData.get('entityId')) : null;
  const caption = formData.get('caption') ? String(formData.get('caption')).slice(0, 200) : '';
  const width = Number.parseInt(String(formData.get('width') ?? ''), 10) || null;
  const height = Number.parseInt(String(formData.get('height') ?? ''), 10) || null;

  const ext = mimeType.split('/')[1]?.replace('quicktime', 'mov') ?? 'bin';
  const assetId = generateId('med');
  const key = `${entityType}/${assetId}.${ext}`;
  const buffer = await file.arrayBuffer();

  if (c.env.MEDIA_BUCKET) {
    await c.env.MEDIA_BUCKET.put(key, buffer, {
      httpMetadata: {
        contentType: mimeType,
        cacheControl: 'public, max-age=31536000, immutable',
      },
      customMetadata: {
        entityType,
        entityId: entityId ?? '',
        uploadedBy: user.id,
        originalFilename: file.name.slice(0, 140),
      },
    });
  } else if (c.env.MEDIA_KV) {
    await c.env.MEDIA_KV.put(key, buffer, {
      metadata: {
        contentType: mimeType,
        entityType,
        entityId: entityId ?? '',
        uploadedBy: user.id,
        originalFilename: file.name.slice(0, 140),
      },
    });
  } else {
    return c.json({ error: 'No media storage binding (R2 or KV) is configured' }, 503);
  }

  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO media_assets (
      id, r2_key, entity_type, entity_id, media_type, mime_type,
      original_filename, size_bytes, width, height, uploaded_by, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      assetId,
      key,
      entityType,
      entityId,
      isImage ? 'image' : 'video',
      mimeType,
      file.name.slice(0, 140),
      file.size,
      width,
      height,
      user.id,
      now,
    )
    .run();

  const url = `/media/${key}`;
  return c.json(
    {
      asset: {
        id: assetId,
        url,
        mimeType,
        mediaType: isImage ? 'image' : 'video',
        sizeBytes: file.size,
        width: width ?? undefined,
        height: height ?? undefined,
        caption: caption || file.name.slice(0, 120),
      },
    },
    201,
  );
});

mediaApiRoutes.get('/swatches/:seed', (c) => {
  const seed = decodeURIComponent(c.req.param('seed')).replace(/\.svg$/i, '');
  const color = c.req.query('color') ?? 'Beige / Cream';
  const category = c.req.query('category') ?? 'Marble';
  const svg = generateStoneSvg(seed, color, category);

  return new Response(svg, {
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=86400',
    },
  });
});

mediaPublicRoutes.get('/*', async (c) => {
  const prefix = '/media/';
  const pathname = new URL(c.req.url).pathname;
  const key = decodeURIComponent(
    pathname.startsWith(prefix) ? pathname.slice(prefix.length) : pathname,
  );
  if (!key || key.includes('..')) {
    return c.json({ error: 'Invalid media key' }, 400);
  }

  // Try Cloudflare Edge Cache first
  let edgeCache: Cache | undefined;
  try {
    edgeCache = (caches as unknown as { default?: Cache }).default;
    if (edgeCache) {
      const cached = await edgeCache.match(c.req.raw);
      if (cached) return cached;
    }
  } catch {
    // Cache API unavailable in isolated test contexts
  }

  let response: Response | null = null;

  if (c.env.MEDIA_BUCKET) {
    const object = await c.env.MEDIA_BUCKET.get(key);
    if (object) {
      const headers = new Headers();
      object.writeHttpMetadata(headers);
      headers.set('etag', object.httpEtag);
      if (!headers.has('cache-control')) {
        headers.set('cache-control', 'public, max-age=31536000, immutable');
      }
      response = new Response(object.body, { headers });
    }
  }

  if (!response && c.env.MEDIA_KV) {
    const kvObj = await c.env.MEDIA_KV.getWithMetadata<{ contentType?: string }>(key, {
      type: 'arrayBuffer',
      cacheTtl: 86400,
    });
    if (kvObj.value) {
      response = new Response(kvObj.value, {
        headers: {
          'Content-Type': kvObj.metadata?.contentType ?? 'application/octet-stream',
          'Cache-Control': 'public, max-age=31536000, immutable',
          ETag: `"${key}"`,
        },
      });
    }
  }

  if (!response) {
    return c.json({ error: 'Media asset not found' }, 404);
  }

  try {
    if (edgeCache) {
      c.executionCtx.waitUntil(edgeCache.put(c.req.raw, response.clone()));
    }
  } catch {
    // Ignore when executionCtx is absent (e.g., direct app.request tests)
  }

  return response;
});

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function paletteForColor(color: string): [string, string, string] {
  const map: Record<string, [string, string, string]> = {
    'Beige / Cream': ['#EFE6D5', '#D6C3A5', '#9C7F58'],
    White: ['#F8FAFC', '#E2E8F0', '#94A3B8'],
    Black: ['#1E293B', '#0F172A', '#D4AF37'],
    Grey: ['#CBD5E1', '#94A3B8', '#475569'],
    Gold: ['#F6E7C1', '#D9B15F', '#8A6320'],
    Brown: ['#D7C3B3', '#8B5E3C', '#4A2C18'],
    Green: ['#D1E7DD', '#4F7963', '#1F4232'],
    Blue: ['#DBEAFE', '#4F7CAC', '#1E3A5F'],
    Red: ['#F5D0CE', '#B44C43', '#611D18'],
    Pink: ['#F8E1E7', '#D89AA8', '#8A4F5D'],
    Multi: ['#E7DDD3', '#8E735B', '#3E5C76'],
  };
  return map[color] ?? map['Beige / Cream'];
}

function generateStoneSvg(seed: string, color: string, category: string): string {
  const h = hashSeed(seed);
  const [bg, mid, vein] = paletteForColor(color);
  const y1 = 20 + (h % 50);
  const y2 = 90 + ((h >> 3) % 70);
  const y3 = 160 + ((h >> 5) % 60);
  const isGranular = category === 'Granite' || category === 'Sandstone';

  const speckles = isGranular
    ? Array.from({ length: 18 }, (_, i) => {
        const cx = ((h + i * 37) % 300) + 10;
        const cy = ((h + i * 53) % 210) + 15;
        const r = 1.5 + ((h + i) % 3);
        return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${i % 2 === 0 ? vein : mid}" opacity="0.45"/>`;
      }).join('')
    : `<path d="M-10 ${y1} Q 90 ${y1 + 28}, 180 ${y1 - 12} T 340 ${y1 + 18}" stroke="${vein}" stroke-width="2.4" fill="none" opacity="0.55"/>
       <path d="M-10 ${y2} Q 110 ${y2 - 30}, 200 ${y2 + 22} T 340 ${y2 - 14}" stroke="${mid}" stroke-width="4" fill="none" opacity="0.65"/>
       <path d="M-10 ${y3} Q 80 ${y3 + 18}, 210 ${y3 - 26} T 340 ${y3 + 10}" stroke="${vein}" stroke-width="1.6" fill="none" opacity="0.48"/>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240" width="320" height="240">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bg}"/>
        <stop offset="60%" stop-color="${mid}" stop-opacity="0.35"/>
        <stop offset="100%" stop-color="${bg}"/>
      </linearGradient>
    </defs>
    <rect width="320" height="240" fill="url(#g)"/>
    ${speckles}
    <rect x="0.5" y="0.5" width="319" height="239" fill="none" stroke="#CBD5E1" stroke-opacity="0.4"/>
  </svg>`;
}
