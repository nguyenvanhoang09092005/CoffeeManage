import { useEffect, useRef } from 'react';

/** Focus/reconnect resync plus visible-only polling, including intentionally pruned data. */
export function useRefreshFallback(refresh: () => unknown, enabled: boolean, pollMs = 45000) {
  const latest = useRef(refresh);
  latest.current = refresh;
  useEffect(() => {
    if (!enabled) return;
    let pending: ReturnType<typeof setTimeout> | undefined;
    let running = false;
    let disposed = false;
    const run = () => {
      if (disposed || document.hidden || !navigator.onLine || running) return;
      running = true;
      void Promise.resolve().then(() => latest.current()).catch(() => undefined).finally(() => { running = false; });
    };
    const schedule = () => {
      clearTimeout(pending);
      if (!document.hidden) pending = setTimeout(run, 400);
    };
    const interval = setInterval(run, pollMs);
    document.addEventListener('visibilitychange', schedule);
    window.addEventListener('focus', schedule);
    window.addEventListener('online', schedule);
    return () => {
      disposed = true;
      clearInterval(interval);
      clearTimeout(pending);
      document.removeEventListener('visibilitychange', schedule);
      window.removeEventListener('focus', schedule);
      window.removeEventListener('online', schedule);
    };
  }, [enabled, pollMs]);
}
