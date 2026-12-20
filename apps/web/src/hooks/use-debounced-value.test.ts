import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDebouncedValue } from './use-debounced-value';

describe('useDebouncedValue', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns the initial value immediately and updates only after delayMs', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(
      ({ value, delay }) => useDebouncedValue(value, delay),
      { initialProps: { value: '', delay: 250 } },
    );

    expect(result.current).toBe('');

    rerender({ value: 'ng', delay: 250 });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(result.current).toBe('');

    rerender({ value: 'nguyen', delay: 250 });
    act(() => {
      vi.advanceTimersByTime(249);
    });
    expect(result.current).toBe('');

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe('nguyen');
  });
});
