import { Coffee, Eye, EyeOff, ImagePlus, Pencil } from 'lucide-react';
import { useState, type ChangeEvent } from 'react';
import { Badge } from '../../../components/ui/badge';
import { cn } from '../../../lib/utils';
import { buildCloudinaryMenuUrl } from '../cloudinary-url';
import { formatVnd } from '../format';
import type { MenuItem } from '../types';

const CATEGORY_GRADIENTS = [
  'from-amber-900/15 via-amber-700/10 to-stone-900/10 dark:from-amber-500/20 dark:via-amber-900/20 dark:to-stone-900/40',
  'from-emerald-900/15 via-teal-700/10 to-stone-900/10 dark:from-emerald-500/20 dark:via-teal-900/20 dark:to-stone-900/40',
  'from-rose-900/15 via-orange-700/10 to-stone-900/10 dark:from-rose-500/20 dark:via-orange-900/20 dark:to-stone-900/40',
  'from-sky-900/15 via-cyan-700/10 to-stone-900/10 dark:from-sky-500/20 dark:via-cyan-900/20 dark:to-stone-900/40',
  'from-stone-800/15 via-amber-800/10 to-stone-900/10 dark:from-stone-600/25 dark:via-amber-900/20 dark:to-stone-900/40',
  'from-orange-900/15 via-yellow-700/10 to-stone-900/10 dark:from-orange-500/20 dark:via-yellow-900/20 dark:to-stone-900/40',
] as const;

export function getCategoryGradient(category: string | null): string {
  if (!category) return CATEGORY_GRADIENTS[0];
  let hash = 0;
  for (let i = 0; i < category.length; i += 1) {
    hash = (hash * 31 + category.charCodeAt(i)) >>> 0;
  }
  return CATEGORY_GRADIENTS[hash % CATEGORY_GRADIENTS.length] ?? CATEGORY_GRADIENTS[0];
}

export interface MenuItemCardProps {
  item: MenuItem;
  onEdit: (item: MenuItem) => void;
  onToggleActive: (item: MenuItem) => void;
  onQuickUploadImage: (item: MenuItem, file: File) => void;
  isUploading?: boolean;
  isToggling?: boolean;
}

export function MenuItemCard({
  item,
  onEdit,
  onToggleActive,
  onQuickUploadImage,
  isUploading = false,
  isToggling = false,
}: MenuItemCardProps) {
  const imageSrc = buildCloudinaryMenuUrl(item.imageUrl, 600, { height: 450, crop: 'fill' });
  const [loaded, setLoaded] = useState(false);
  const [imgError, setImgError] = useState(false);

  const showImage = Boolean(imageSrc) && !imgError;

  function handleQuickFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    onQuickUploadImage(item, file);
  }

  return (
    <article
      className={cn(
        'group relative flex flex-col overflow-hidden rounded-xl border border-border bg-card transition-colors duration-150 hover:border-accent/60',
        !item.isActive && 'border-border/70 bg-card/75',
      )}
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted">
        {showImage && imageSrc ? (
          <button
            type="button"
            onClick={() => onEdit(item)}
            aria-label={`Xem và sửa món ${item.name}`}
            className="block h-full w-full text-left"
          >
            {!loaded ? <div className="ui-skeleton absolute inset-0 rounded-none" /> : null}
            <img
              src={imageSrc}
              alt={item.name}
              width={600}
              height={450}
              loading="lazy"
              decoding="async"
              onLoad={() => setLoaded(true)}
              onError={() => setImgError(true)}
              className={cn(
                'h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]',
                !loaded && 'opacity-0',
                !item.isActive && 'opacity-45 grayscale-[40%]',
              )}
            />
          </button>
        ) : (
          <div
            onClick={() => onEdit(item)}
            role="button"
            tabIndex={0}
            aria-label={`Xem và sửa món ${item.name}`}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onEdit(item);
              }
            }}
            className={cn(
              'flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br p-4 text-muted-foreground',
              getCategoryGradient(item.category),
              !item.isActive && 'opacity-50',
            )}
          >
            <Coffee className="h-9 w-9 opacity-60" aria-hidden="true" />
            <label
              onClick={(e) => e.stopPropagation()}
              className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border/80 bg-card/90 px-3 py-1 text-xs font-medium text-foreground shadow-xs transition-colors hover:bg-card"
            >
              <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isUploading ? 'Đang tải...' : 'Thêm ảnh'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                disabled={isUploading}
                aria-label={`Thêm ảnh nhanh cho ${item.name}`}
                onChange={handleQuickFile}
              />
            </label>
          </div>
        )}

        {!item.isActive ? (
          <Badge
            variant="secondary"
            className="pointer-events-none absolute top-2 left-2 shadow-xs"
          >
            Tạm ngưng
          </Badge>
        ) : null}

        <div className="absolute top-2 right-2 flex items-center gap-1.5 opacity-100 transition-opacity duration-150 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
          <button
            type="button"
            onClick={() => onEdit(item)}
            aria-label={`Sửa món ${item.name}`}
            title="Sửa món"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border/80 bg-card/95 text-foreground shadow-xs transition-colors hover:bg-muted"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={isToggling}
            onClick={() => onToggleActive(item)}
            aria-label={`${item.isActive ? 'Ẩn' : 'Mở bán'} món ${item.name}`}
            title={item.isActive ? 'Ẩn món' : 'Mở bán lại'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border/80 bg-card/95 text-foreground shadow-xs transition-colors hover:bg-muted disabled:opacity-50"
          >
            {item.isActive ? (
              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <button
        type="button"
        onClick={() => onEdit(item)}
        className="flex flex-1 flex-col justify-between gap-2 p-3 text-left"
      >
        <div className="space-y-1">
          <h3
            className={cn(
              'line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-snug text-foreground',
              !item.isActive && 'text-muted-foreground',
            )}
          >
            {item.name}
          </h3>
          <p className="text-base font-bold tabular-nums text-accent">
            {formatVnd(item.priceVnd)}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
          {item.category ? (
            <Badge variant="outline" className="max-w-[70%] truncate">
              {item.category}
            </Badge>
          ) : (
            <span className="text-xs text-muted-foreground">Chưa phân nhóm</span>
          )}
          <span
            className={cn(
              'inline-flex items-center gap-1 text-xs font-medium',
              item.isActive ? 'text-foreground' : 'text-muted-foreground',
            )}
          >
            <span
              className={cn(
                'h-2 w-2 rounded-full',
                item.isActive ? 'bg-[var(--status-ok)]' : 'bg-muted-foreground/50',
              )}
              aria-hidden="true"
            />
            {item.isActive ? 'Đang bán' : 'Đang ẩn'}
          </span>
        </div>
      </button>
    </article>
  );
}
