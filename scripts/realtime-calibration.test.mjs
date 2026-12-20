import { describe, expect, it } from 'vitest';
import { correctedDeliveryLag, median, percentile, summarize } from '../tests/perf/run-realtime-calibration.mjs';

describe('Realtime delivery calibration', () => {
  it('converts a DB commit timestamp with measured DB-local offset', () => {
    expect(correctedDeliveryLag(10_500, 10_000, -200)).toBe(300);
    expect(correctedDeliveryLag(10_500, 10_000, 200)).toBe(700);
  });

  it('summarizes calibrated samples deterministically', () => {
    expect(median([30, 10, 20])).toBe(20);
    expect(percentile([10, 20, 30, 40], 95)).toBe(40);
    expect(summarize([10, 20, 30, 40])).toEqual({ count: 4, p50: 25, p95: 40, max: 40 });
  });
});
