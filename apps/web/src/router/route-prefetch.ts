export type RouteLoader = () => Promise<unknown>;
export const ROUTE_INTENT_EVENT = 'coffeemanage:route-intent';

function normalizeRoutePath(to: string): string {
  const path = to.split(/[?#]/, 1)[0] || '/';
  return path.length > 1 ? path.replace(/\/$/, '') : path;
}

export function createRoutePrefetcher(loaders: Readonly<Record<string, RouteLoader>>) {
  const pending = new Map<string, Promise<unknown>>();

  return (to: string): Promise<unknown> | undefined => {
    const path = normalizeRoutePath(to);
    const loader = loaders[path];
    if (!loader) return undefined;

    const existing = pending.get(path);
    if (existing) return existing;

    const promise = loader().catch((error: unknown) => {
      pending.delete(path);
      throw error;
    });
    pending.set(path, promise);
    return promise;
  };
}

export function attachRoutePrefetchListener(
  prefetch: (to: string) => Promise<unknown> | undefined,
  target: EventTarget | undefined = typeof window === 'undefined' ? undefined : window,
): () => void {
  if (!target) return () => undefined;
  const listener = (event: Event) => {
    const to = (event as CustomEvent<string>).detail;
    if (typeof to !== 'string') return;
    const promise = prefetch(to);
    if (promise) void promise.catch(() => undefined);
  };
  target.addEventListener(ROUTE_INTENT_EVENT, listener);
  return () => target.removeEventListener(ROUTE_INTENT_EVENT, listener);
}
