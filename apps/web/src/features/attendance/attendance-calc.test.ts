import { describe, expect, it } from 'vitest';
import {
  calculateAttendanceDay,
  calculateNightMinutes,
  type AttendancePunchInput,
} from './attendance-calc';

describe('calculateNightMinutes (Asia/Ho_Chi_Minh 22:00–06:00)', () => {
  it('returns 0 for pure daytime shift 08:00–17:00 VN time', () => {
    expect(
      calculateNightMinutes('2026-05-10T08:00:00+07:00', '2026-05-10T17:00:00+07:00'),
    ).toBe(0);
  });

  it('calculates overnight shift 21:00–05:00 VN time as 420 night minutes (22:00–05:00)', () => {
    expect(
      calculateNightMinutes('2026-05-10T21:00:00+07:00', '2026-05-11T05:00:00+07:00'),
    ).toBe(420);
  });

  it('caps night overlap at 480 minutes for 18:00–07:00 VN time (full 22:00–06:00 window)', () => {
    expect(
      calculateNightMinutes('2026-05-10T18:00:00+07:00', '2026-05-11T07:00:00+07:00'),
    ).toBe(480);
  });

  it('handles UTC timestamps accurately in Asia/Ho_Chi_Minh (15:00Z = 22:00+07, 23:00Z = 06:00+07)', () => {
    // 14:30Z (21:30 VN) -> 20:00Z (03:00 VN next day) => 22:00..03:00 = 300 min
    expect(
      calculateNightMinutes('2026-05-10T14:30:00Z', '2026-05-10T20:00:00Z'),
    ).toBe(300);
  });

  it('handles early morning shift 04:30–08:00 VN time as 90 night minutes', () => {
    expect(
      calculateNightMinutes('2026-05-10T04:30:00+07:00', '2026-05-10T08:00:00+07:00'),
    ).toBe(90);
  });
});

describe('calculateAttendanceDay', () => {
  it('computes on-time standard 8h day shift with zero late/early/OT/night', () => {
    const punches: AttendancePunchInput[] = [
      { kind: 'in', serverAt: '2026-05-10T08:00:00+07:00' },
      { kind: 'out', serverAt: '2026-05-10T16:00:00+07:00' },
    ];
    const result = calculateAttendanceDay({
      punches,
      shift: {
        startAt: '2026-05-10T08:00:00+07:00',
        endAt: '2026-05-10T16:00:00+07:00',
      },
    });

    expect(result).toMatchObject({
      workedMinutes: 480,
      lateMinutes: 0,
      earlyLeaveMinutes: 0,
      otMinutes: 0,
      nightMinutes: 0,
      missingPunchOut: false,
      pairedIntervalsCount: 1,
      status: 'complete',
    });
  });

  it('computes late arrival and early leave accurately against scheduled shift', () => {
    const punches: AttendancePunchInput[] = [
      { kind: 'in', serverAt: '2026-05-10T08:17:00+07:00' },
      { kind: 'out', serverAt: '2026-05-10T15:40:00+07:00' },
    ];
    const result = calculateAttendanceDay({
      punches,
      shift: {
        startAt: '2026-05-10T08:00:00+07:00',
        endAt: '2026-05-10T16:00:00+07:00',
      },
    });

    expect(result.lateMinutes).toBe(17);
    expect(result.earlyLeaveMinutes).toBe(20);
    expect(result.workedMinutes).toBe(443);
    expect(result.otMinutes).toBe(0);
    expect(result.status).toBe('complete');
  });

  it('handles overnight shift crossing midnight with OT and night minutes', () => {
    const punches: AttendancePunchInput[] = [
      { kind: 'in', serverAt: '2026-05-10T21:15:00+07:00' },
      { kind: 'out', serverAt: '2026-05-11T06:30:00+07:00' },
    ];
    const result = calculateAttendanceDay({
      punches,
      shift: {
        startAt: '2026-05-10T21:00:00+07:00',
        endAt: '2026-05-11T05:00:00+07:00',
      },
    });

    // Worked: 21:15 -> 06:30 = 9h15m = 555 min
    // Scheduled: 8h = 480 min => OT = 75 min
    // Late: 15 min, Early leave: 0
    // Night: 22:00 -> 06:00 = 480 min
    expect(result).toMatchObject({
      workedMinutes: 555,
      lateMinutes: 15,
      earlyLeaveMinutes: 0,
      otMinutes: 75,
      nightMinutes: 480,
      missingPunchOut: false,
      status: 'complete',
    });
  });

  it('handles multiple split punches in a day including an unpaired trailing punch in', () => {
    const punches: AttendancePunchInput[] = [
      { kind: 'in', serverAt: '2026-05-10T07:00:00+07:00' },
      { kind: 'out', serverAt: '2026-05-10T11:30:00+07:00' },
      { kind: 'in', serverAt: '2026-05-10T14:00:00+07:00' },
      { kind: 'out', serverAt: '2026-05-10T18:00:00+07:00' },
      { kind: 'in', serverAt: '2026-05-10T21:30:00+07:00' }, // thiếu punch ra
    ];
    const result = calculateAttendanceDay({
      punches,
      shift: {
        startAt: '2026-05-10T07:00:00+07:00',
        endAt: '2026-05-10T15:00:00+07:00',
      },
    });

    // Two paired intervals: 4h30m (270) + 4h (240) = 510 min; OT = 510 - 480 = 30 min
    expect(result).toMatchObject({
      workedMinutes: 510,
      otMinutes: 30,
      nightMinutes: 0,
      missingPunchOut: true,
      unpairedInCount: 1,
      pairedIntervalsCount: 2,
      earlyLeaveMinutes: 0, // do not charge early leave when punch-out is missing
      status: 'incomplete',
    });
  });

  it('handles missing punch out on a single punch-in day', () => {
    const result = calculateAttendanceDay({
      punches: [{ kind: 'in', serverAt: '2026-05-10T08:10:00+07:00' }],
      shift: {
        startAt: '2026-05-10T08:00:00+07:00',
        endAt: '2026-05-10T16:00:00+07:00',
      },
    });

    expect(result).toMatchObject({
      workedMinutes: 0,
      lateMinutes: 10,
      earlyLeaveMinutes: 0,
      otMinutes: 0,
      nightMinutes: 0,
      missingPunchOut: true,
      unpairedInCount: 1,
      pairedIntervalsCount: 0,
      status: 'incomplete',
    });
  });

  it('handles unsorted punches, orphan out, and consecutive duplicate in defensively', () => {
    const punches: AttendancePunchInput[] = [
      { kind: 'out', serverAt: '2026-05-10T07:30:00+07:00' }, // orphan out
      { kind: 'out', serverAt: '2026-05-10T16:00:00+07:00' },
      { kind: 'in', serverAt: '2026-05-10T08:00:00+07:00' },
      { kind: 'in', serverAt: '2026-05-10T09:00:00+07:00' }, // consecutive in
    ];

    const result = calculateAttendanceDay({ punches });
    // First in at 08:00 is unpaired (replaced by 09:00 -> 16:00 = 420 min) OR paired cleanly:
    expect(result.hasOrphanOut).toBe(true);
    expect(result.unpairedInCount).toBe(1);
    expect(result.pairedIntervalsCount).toBe(1);
    expect(result.workedMinutes).toBe(420);
    expect(result.missingPunchOut).toBe(false);
    expect(result.status).toBe('incomplete');
  });

  it('computes OT without scheduled shift using standardDailyMinutes (default 480)', () => {
    const result = calculateAttendanceDay({
      punches: [
        { kind: 'in', serverAt: '2026-05-10T08:00:00+07:00' },
        { kind: 'out', serverAt: '2026-05-10T18:30:00+07:00' },
      ],
    });

    // 10h30m = 630m -> OT = 150m
    expect(result.workedMinutes).toBe(630);
    expect(result.otMinutes).toBe(150);
    expect(result.lateMinutes).toBe(0);
    expect(result.earlyLeaveMinutes).toBe(0);
    expect(result.status).toBe('complete');
  });
});
