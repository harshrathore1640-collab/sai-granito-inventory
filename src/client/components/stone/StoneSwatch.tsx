import { useState } from 'react';
import { Layers } from 'lucide-react';
import { cn } from '@/client/lib/utils';

export function StoneSwatch({
  src,
  alt,
  color,
  className,
}: {
  src?: string | null;
  alt: string;
  color?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={cn(
          'flex items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-400',
          className,
        )}
        title={`${alt}${color ? ` (${color})` : ''}`}
      >
        <Layers className="h-4 w-4" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
      className={cn(
        'rounded-lg border border-slate-200/80 bg-slate-100 object-cover',
        className,
      )}
    />
  );
}
