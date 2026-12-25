/**
 * Optimizes stone photography in-browser before uploading to Cloudflare R2:
 * resizes oversized camera photos to max 1600px width and compresses to WebP.
 */
export async function optimizeImageForUpload(
  file: File,
  maxWidth = 1600,
  quality = 0.84,
): Promise<{ file: File; width?: number; height?: number }> {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') {
    return { file };
  }

  try {
    const bitmap = await createImageBitmap(file);
    const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
    const targetWidth = Math.max(1, Math.round(bitmap.width * scale));
    const targetHeight = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return { file };
    }
    ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/webp', quality),
    );
    if (!blob) {
      return { file };
    }

    const baseName = file.name.replace(/\.[^.]+$/, '');
    const optimized = new File([blob], `${baseName}.webp`, { type: 'image/webp' });
    return {
      file: optimized.size < file.size || file.type !== 'image/webp' ? optimized : file,
      width: targetWidth,
      height: targetHeight,
    };
  } catch {
    return { file };
  }
}
