import { RefreshCw } from 'lucide-react';
import { Button } from './ui/button';

export interface PwaUpdateBannerProps {
  needRefresh: boolean;
  onUpdate: () => void;
  onDismiss: () => void;
}

export function PwaUpdateBanner({
  needRefresh,
  onUpdate,
  onDismiss,
}: PwaUpdateBannerProps) {
  if (!needRefresh) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-4 bottom-20 z-50 mx-auto flex max-w-md flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-primary px-4 py-3 text-on-primary md:bottom-6"
    >
      <div className="flex items-center gap-2 text-sm font-medium">
        <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Đã có bản mới của ứng dụng.</span>
      </div>
      <div className="flex items-center gap-2">
        <Button type="button" variant="accent" size="sm" onClick={onUpdate}>
          Cập nhật
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="border-on-primary/30 bg-transparent text-on-primary hover:bg-secondary"
          onClick={onDismiss}
        >
          Để sau
        </Button>
      </div>
    </div>
  );
}
