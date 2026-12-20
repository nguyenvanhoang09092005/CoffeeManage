import { Coffee, Minus, Plus, SlidersHorizontal } from 'lucide-react';
import { memo, useRef, useState } from 'react';
import { Badge } from '../../../components/ui/badge';
import { cn } from '../../../lib/utils';
import { buildCloudinaryMenuUrl } from '../cloudinary-url';
import { formatVnd, getCategoryGradient } from '../format';
import type { MenuItem } from '../types';

export interface OrderMenuCardProps {
  item: MenuItem;
  cartQty: number;
  isPopular?: boolean;
  onAdd: (item: MenuItem) => void;
  onAdjustQty: (menuItemId: string, delta: number) => void;
  onOpenOptions: (item: MenuItem) => void;
}

export const OrderMenuCard = memo(function OrderMenuCard({
  item,
  cartQty,
  isPopular = false,
  onAdd,
  onAdjustQty,
  onOpenOptions,
}: OrderMenuCardProps) {
  const imageSrc = buildCloudinaryMenuUrl(item.imageUrl, 400, { height: 300, crop: 'fill' });
  const [loaded, setLoaded] = useState(false);
  const [imgError, setImgError] = useState(false);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);

  const showImage = Boolean(imageSrc) && !imgError;
  const isSoldOut = !item.isActive;

  function clearLongPress() {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }

  function handlePointerDown() {
    longPressTriggeredRef.current = false;
    clearLongPress();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      onOpenOptions(item);
    }, 500);
  }

  function handleCardClick() {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    if (isSoldOut) return;
    onAdd(item);
  }

  return (
    <article
      style={{ contentVisibility: 'auto', containIntrinsicSize: '260px' }}
      className={cn(
        'group relative flex flex-col overflow-hidden rounded-xl border bg-card transition-colors duration-150 select-none',
        isSoldOut
          ? 'border-border/70 opacity-60'
          : cartQty > 0
            ? 'border-accent ring-1 ring-accent/40'
            : 'border-border hover:border-primary/70',
      )}
    >
      <button
        type="button"
        disabled={isSoldOut}
        onClick={handleCardClick}
        onPointerDown={handlePointerDown}
        onPointerUp={clearLongPress}
        onPointerLeave={clearLongPress}
        onPointerCancel={clearLongPress}
        onContextMenu={(e) => {
          e.preventDefault();
          onOpenOptions(item);
        }}
        aria-label={isSoldOut ? `${item.name} (Hết món)` : `${item.name} - ${formatVnd(item.priceVnd)}`}
        className="flex flex-1 flex-col text-left active:bg-muted/40 disabled:cursor-not-allowed"
      >
        <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted">
          {showImage && imageSrc ? (
            <>
              {!loaded ? <div className="ui-skeleton absolute inset-0 rounded-none" /> : null}
              <img
                src={imageSrc}
                alt={item.name}
                width={400}
                height={300}
                loading="lazy"
                decoding="async"
                onLoad={() => setLoaded(true)}
                onError={() => setImgError(true)}
                className={cn(
                  'h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]',
                  !loaded && 'opacity-0',
                  isSoldOut && 'grayscale',
                )}
              />
            </>
          ) : (
            <div
              className={cn(
                'flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br p-3 text-center',
                getCategoryGradient(item.category),
                isSoldOut && 'grayscale',
              )}
            >
              <Coffee className="h-9 w-9 text-foreground/65" aria-hidden="true" />
              <span className="line-clamp-2 text-base font-bold leading-tight text-foreground/90">
                {item.name}
              </span>
            </div>
          )}

          {isSoldOut ? (
            <Badge
              variant="destructive"
              className="pointer-events-none absolute top-2 left-2 shadow-xs"
            >
              Hết món
            </Badge>
          ) : isPopular ? (
            <Badge
              variant="secondary"
              className="pointer-events-none absolute top-2 left-2 bg-card/90 text-foreground shadow-xs"
            >
              Bán chạy
            </Badge>
          ) : null}

          {cartQty > 0 && !isSoldOut ? (
            <Badge
              variant="accent"
              data-testid={`card-qty-${item.id}`}
              className="pointer-events-none absolute right-2 bottom-2 px-2.5 py-0.5 text-sm font-bold shadow-sm"
            >
              x{cartQty}
            </Badge>
          ) : null}
        </div>

        <div className="flex flex-1 flex-col justify-between gap-1.5 p-3">
          <h3 className="line-clamp-2 min-h-[2.75rem] text-base font-bold leading-snug text-foreground sm:text-[17px]">
            {item.name}
          </h3>
          <p className="text-lg font-extrabold tabular-nums text-accent">
            {formatVnd(item.priceVnd)}
          </p>
        </div>
      </button>

      {/* Quick options / sold-out trigger */}
      <button
        type="button"
        data-testid={`item-options-${item.id}`}
        onClick={(e) => {
          e.stopPropagation();
          onOpenOptions(item);
        }}
        aria-label="Tùy chọn món"
        title={`Tùy chọn cho ${item.name} (Size / Ghi chú / Báo hết món)`}
        className="absolute top-1.5 right-1.5 inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border/80 bg-card/90 text-foreground shadow-xs backdrop-blur-xs transition-colors hover:bg-muted"
      >
        <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
      </button>

      {/* Quick +/- controls right on card when item is in cart */}
      {cartQty > 0 && !isSoldOut ? (
        <div
          className="flex items-center justify-between gap-1 border-t border-border/80 bg-muted/40 px-2 py-1.5"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            aria-label={`Giảm nhanh ${item.name}`}
            onClick={() => onAdjustQty(item.id, -1)}
            className="inline-flex h-11 min-w-11 items-center justify-center rounded-lg border border-border bg-card text-foreground hover:bg-muted active:scale-95"
          >
            <Minus className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="min-w-8 text-center text-base font-bold tabular-nums">{cartQty}</span>
          <button
            type="button"
            aria-label={`Tăng nhanh ${item.name}`}
            onClick={() => onAdjustQty(item.id, 1)}
            className="inline-flex h-11 min-w-11 items-center justify-center rounded-lg border border-primary bg-primary text-on-primary hover:opacity-90 active:scale-95"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </article>
  );
});
