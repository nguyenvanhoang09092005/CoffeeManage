import { useEffect, useState } from 'react';

type SyncEvent = CustomEvent<{ active?: boolean }>;

export function BackgroundSyncIndicator() {
  const [activeCount, setActiveCount] = useState(0);

  useEffect(() => {
    const onSync = (event: Event) => {
      const active = (event as SyncEvent).detail?.active === true;
      setActiveCount((count) => Math.max(0, count + (active ? 1 : -1)));
    };
    window.addEventListener('coffeemanage:sync-state', onSync);
    return () => window.removeEventListener('coffeemanage:sync-state', onSync);
  }, []);

  if (activeCount === 0) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed right-3 top-3 z-50 rounded-full border border-border bg-card/95 px-2.5 py-1 text-xs text-muted-foreground shadow-sm"
    >
      Đang đồng bộ…
    </div>
  );
}
