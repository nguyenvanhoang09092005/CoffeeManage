import { describe, expect, it, vi } from 'vitest';
import {
  attachRoutePrefetchListener,
  createRoutePrefetcher,
  ROUTE_INTENT_EVENT,
} from './route-prefetch';

describe('createRoutePrefetcher', () => {
  it('normalizes query strings and starts a known route loader once', async () => {
    const load = vi.fn(async () => ({ default: {} }));
    const prefetch = createRoutePrefetcher({ '/admin/users': load });

    const first = prefetch('/admin/users?branch=all');
    const second = prefetch('/admin/users');

    expect(first).toBe(second);
    expect(load).toHaveBeenCalledTimes(1);
    await expect(first).resolves.toEqual({ default: {} });
  });

  it('does not start a loader for an unknown path', () => {
    const load = vi.fn(async () => ({ default: {} }));
    const prefetch = createRoutePrefetcher({ '/admin/users': load });

    expect(prefetch('/admin/unknown')).toBeUndefined();
    expect(load).not.toHaveBeenCalled();
  });

  it('allows a failed prefetch to retry later', async () => {
    const load = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ default: {} });
    const prefetch = createRoutePrefetcher({ '/admin/users': load });

    await expect(prefetch('/admin/users')).rejects.toThrow('network');
    await expect(prefetch('/admin/users')).resolves.toEqual({ default: {} });
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('bridges a navigation intent event to the route loader', async () => {
    const load = vi.fn(async () => ({ default: {} }));
    const prefetch = createRoutePrefetcher({ '/admin/users': load });
    const target = new EventTarget();
    const detach = attachRoutePrefetchListener(prefetch, target);

    target.dispatchEvent(new CustomEvent(ROUTE_INTENT_EVENT, { detail: '/admin/users' }));
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    detach();
    target.dispatchEvent(new CustomEvent(ROUTE_INTENT_EVENT, { detail: '/admin/users' }));
    expect(load).toHaveBeenCalledTimes(1);
  });
});
