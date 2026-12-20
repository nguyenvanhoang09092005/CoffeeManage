import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useRefreshFallback } from './use-refresh-fallback';

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
describe('pruned data refresh fallback', () => {
  it('polls slow data, coalesces focus/online, pauses hidden tabs and cleans up', async () => {
    vi.useFakeTimers();
    let hidden = false;
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
    const refresh = vi.fn();
    const { unmount } = renderHook(() => useRefreshFallback(refresh, true, 45000));
    await act(async () => { await vi.advanceTimersByTimeAsync(45000); });
    expect(refresh).toHaveBeenCalledTimes(1);
    act(() => { window.dispatchEvent(new Event('focus')); window.dispatchEvent(new Event('online')); vi.advanceTimersByTime(399); });
    expect(refresh).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(refresh).toHaveBeenCalledTimes(2);
    hidden = true;
    act(() => { document.dispatchEvent(new Event('visibilitychange')); vi.advanceTimersByTime(90000); });
    expect(refresh).toHaveBeenCalledTimes(2);
    hidden = false;
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); await vi.advanceTimersByTimeAsync(400); });
    expect(refresh).toHaveBeenCalledTimes(3);
    unmount();
    act(() => { vi.advanceTimersByTime(90000); window.dispatchEvent(new Event('focus')); vi.advanceTimersByTime(400); });
    expect(refresh).toHaveBeenCalledTimes(3);
  });
  it('uses the disconnected interval and latest callback without overlapping a slow refresh', async () => {
    vi.useFakeTimers();
    let complete!: () => void;
    const slow = vi.fn(() => new Promise<void>(r => { complete = r; }));
    const { rerender } = renderHook(({ ms }) => useRefreshFallback(slow, true, ms), { initialProps: { ms: 45000 } });
    rerender({ ms: 30000 });
    await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
    expect(slow).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
    expect(slow).toHaveBeenCalledTimes(1);
    await act(async () => { complete(); });
  });
});
