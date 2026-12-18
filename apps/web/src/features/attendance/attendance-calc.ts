export type PunchKind = 'in' | 'out';

export interface AttendancePunchInput {
  kind: PunchKind;
  serverAt: string | Date;
}

export interface ScheduledShiftWindow {
  startAt: string | Date;
  endAt: string | Date;
}

export interface AttendanceCalculationOptions {
  /** Standard daily work minutes before OT when no shorter shift applies (default 480 = 8h). */
  standardDailyMinutes?: number;
  lateGraceMinutes?: number;
  earlyGraceMinutes?: number;
}

export type AttendanceDayStatus = 'open' | 'complete' | 'incomplete';

export interface AttendanceDayCalculation {
  firstInAt: string | null;
  lastOutAt: string | null;
  workedMinutes: number;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  otMinutes: number;
  nightMinutes: number;
  missingPunchOut: boolean;
  unpairedInCount: number;
  hasOrphanOut: boolean;
  pairedIntervalsCount: number;
  status: AttendanceDayStatus;
}

// Asia/Ho_Chi_Minh is permanently UTC+7 (no DST).
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

function toEpochMs(value: string | Date): number {
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  if (!Number.isFinite(ms)) {
    throw new Error(`Invalid timestamp: ${String(value)}`);
  }
  return ms;
}

/**
 * Pure calculation of minutes overlapping the Vietnam legal night window (22:00–06:00 Asia/Ho_Chi_Minh).
 */
export function calculateNightMinutes(
  startAt: string | Date,
  endAt: string | Date,
): number {
  const startMs = toEpochMs(startAt);
  const endMs = toEpochMs(endAt);
  if (endMs <= startMs) {
    return 0;
  }

  // Shift both endpoints into UTC+7 wall-clock space so day boundaries align to 00:00 VN time.
  const localStart = startMs + VN_OFFSET_MS;
  const localEnd = endMs + VN_OFFSET_MS;

  const firstDayIndex = Math.floor(localStart / DAY_MS);
  const lastDayIndex = Math.floor((localEnd - 1) / DAY_MS);

  let overlapMs = 0;
  for (let dayIdx = firstDayIndex; dayIdx <= lastDayIndex; dayIdx += 1) {
    const dayStart = dayIdx * DAY_MS;

    // 00:00 -> 06:00 VN time
    const earlyEnd = dayStart + 6 * HOUR_MS;
    const earlyOverlapStart = Math.max(localStart, dayStart);
    const earlyOverlapEnd = Math.min(localEnd, earlyEnd);
    if (earlyOverlapEnd > earlyOverlapStart) {
      overlapMs += earlyOverlapEnd - earlyOverlapStart;
    }

    // 22:00 -> 24:00 VN time
    const lateStart = dayStart + 22 * HOUR_MS;
    const lateEnd = dayStart + DAY_MS;
    const lateOverlapStart = Math.max(localStart, lateStart);
    const lateOverlapEnd = Math.min(localEnd, lateEnd);
    if (lateOverlapEnd > lateOverlapStart) {
      overlapMs += lateOverlapEnd - lateOverlapStart;
    }
  }

  return Math.floor(overlapMs / MINUTE_MS);
}

/**
 * Pure, deterministic daily attendance aggregator.
 * Handles overnight shifts, split shifts (multiple in/out pairs), orphan outs, and missing punch-outs.
 */
export function calculateAttendanceDay(params: {
  punches: AttendancePunchInput[];
  shift?: ScheduledShiftWindow | null;
  options?: AttendanceCalculationOptions;
}): AttendanceDayCalculation {
  const standardDailyMinutes = params.options?.standardDailyMinutes ?? 480;
  const lateGraceMinutes = params.options?.lateGraceMinutes ?? 0;
  const earlyGraceMinutes = params.options?.earlyGraceMinutes ?? 0;

  const sorted = params.punches
    .map((p, index) => ({
      kind: p.kind,
      ms: toEpochMs(p.serverAt),
      index,
    }))
    .sort((a, b) => (a.ms !== b.ms ? a.ms - b.ms : a.index - b.index));

  let openInMs: number | null = null;
  let firstInMs: number | null = null;
  let lastOutMs: number | null = null;
  let workedMs = 0;
  let nightMinutes = 0;
  let unpairedInCount = 0;
  let hasOrphanOut = false;
  let pairedIntervalsCount = 0;

  for (const punch of sorted) {
    if (punch.kind === 'in') {
      if (firstInMs === null) {
        firstInMs = punch.ms;
      }
      if (openInMs !== null) {
        unpairedInCount += 1;
      }
      openInMs = punch.ms;
    } else if (openInMs !== null && punch.ms >= openInMs) {
      workedMs += punch.ms - openInMs;
      nightMinutes += calculateNightMinutes(new Date(openInMs), new Date(punch.ms));
      lastOutMs = punch.ms;
      pairedIntervalsCount += 1;
      openInMs = null;
    } else {
      hasOrphanOut = true;
    }
  }

  const missingPunchOut = openInMs !== null;
  if (missingPunchOut) {
    unpairedInCount += 1;
  }

  const workedMinutes = Math.floor(workedMs / MINUTE_MS);

  let lateMinutes = 0;
  let earlyLeaveMinutes = 0;
  let otBaseline = standardDailyMinutes;

  if (params.shift) {
    const shiftStartMs = toEpochMs(params.shift.startAt);
    const shiftEndMs = toEpochMs(params.shift.endAt);
    if (shiftEndMs > shiftStartMs) {
      const shiftMinutes = Math.floor((shiftEndMs - shiftStartMs) / MINUTE_MS);
      otBaseline = Math.min(shiftMinutes, standardDailyMinutes);
    }

    if (firstInMs !== null && firstInMs > shiftStartMs) {
      const rawLate = Math.floor((firstInMs - shiftStartMs) / MINUTE_MS);
      lateMinutes = Math.max(0, rawLate - lateGraceMinutes);
    }

    if (lastOutMs !== null && !missingPunchOut && lastOutMs < shiftEndMs) {
      const rawEarly = Math.floor((shiftEndMs - lastOutMs) / MINUTE_MS);
      earlyLeaveMinutes = Math.max(0, rawEarly - earlyGraceMinutes);
    }
  }

  const otMinutes = Math.max(0, workedMinutes - otBaseline);

  let status: AttendanceDayStatus = 'open';
  if (firstInMs !== null || hasOrphanOut) {
    status =
      missingPunchOut || unpairedInCount > 0 || hasOrphanOut ? 'incomplete' : 'complete';
  }

  return {
    firstInAt: firstInMs !== null ? new Date(firstInMs).toISOString() : null,
    lastOutAt: lastOutMs !== null ? new Date(lastOutMs).toISOString() : null,
    workedMinutes,
    lateMinutes,
    earlyLeaveMinutes,
    otMinutes,
    nightMinutes,
    missingPunchOut,
    unpairedInCount,
    hasOrphanOut,
    pairedIntervalsCount,
    status,
  };
}
