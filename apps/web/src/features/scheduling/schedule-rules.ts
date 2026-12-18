export interface WorkingTimeThresholds {
  min_rest_between_shifts_hours?: number;
  max_hours_per_day?: number;
  max_total_hours_per_day?: number;
  max_hours_per_week?: number;
  max_ot_hours_per_day_ratio?: number;
  max_ot_hours_per_month?: number;
  max_ot_hours_per_year?: number;
  min_weekly_rest_hours?: number;
}

export interface WorkingTimeLegalParam {
  value: WorkingTimeThresholds;
  needsVerification: boolean;
  effectiveFrom?: string;
  note?: string | null;
}

export interface ScheduleShiftInput {
  id: string;
  userId: string;
  startAt: string;
  endAt: string;
  status: 'draft' | 'published' | 'cancelled';
}

export interface ApprovedLeaveInput {
  id: string;
  userId: string;
  startAt: string;
  endAt: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
}

export type ScheduleViolationCode =
  | 'SHIFT_OVERLAP'
  | 'APPROVED_LEAVE_CONFLICT'
  | 'MIN_REST_BETWEEN_SHIFTS'
  | 'MAX_HOURS_PER_DAY'
  | 'MAX_HOURS_PER_WEEK'
  | 'MAX_OT_PER_MONTH'
  | 'MIN_WEEKLY_REST';

export interface ScheduleViolation {
  code: ScheduleViolationCode;
  userId: string;
  shiftIds: string[];
  severity: 'warning' | 'error';
  blocking: boolean;
  needsVerification: boolean;
  actualValue: number;
  limitValue: number;
  message: string;
}

export interface UserScheduleComplianceResult {
  userId: string;
  weeklyHours: number;
  monthlyOtHours: number;
  maxWeeklyRestHours: number;
  violations: ScheduleViolation[];
  hasBlockingViolations: boolean;
}

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function toVietnamDateKey(isoOrMs: string | number): string {
  const ms = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(isoOrMs);
  const d = new Date(ms + VN_OFFSET_MS);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function dateKeyToVnMidnightMs(dateKey: string): number {
  const parts = dateKey.split('-').map(Number);
  const y = parts[0] ?? 1970;
  const m = parts[1] ?? 1;
  const d = parts[2] ?? 1;
  return Date.UTC(y, m - 1, d, 0, 0, 0) - VN_OFFSET_MS;
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  return toVietnamDateKey(dateKeyToVnMidnightMs(dateKey) + days * DAY_MS);
}

export function getMondayDateKey(referenceIsoOrMs: string | number = Date.now()): string {
  const dateKey = toVietnamDateKey(referenceIsoOrMs);
  const ms = dateKeyToVnMidnightMs(dateKey);
  const vnDate = new Date(ms + VN_OFFSET_MS);
  const dow = vnDate.getUTCDay(); // 0=Sun..6=Sat
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  return addDaysToDateKey(dateKey, diffToMon);
}

export function buildVietnamIso(dateKey: string, hm: string): string {
  const cleanHm = hm.length === 5 ? `${hm}:00` : hm;
  return `${dateKey}T${cleanHm}+07:00`;
}

export function formatVietnamHm(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '--:--';
  const d = new Date(ms + VN_OFFSET_MS);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

interface ParsedShift {
  id: string;
  startMs: number;
  endMs: number;
}

function splitHoursByVnDay(shifts: ParsedShift[]): Map<string, { hours: number; shiftIds: string[] }> {
  const map = new Map<string, { hours: number; shiftIds: string[] }>();
  for (const s of shifts) {
    let cur = s.startMs;
    while (cur < s.endMs) {
      const dayKey = toVietnamDateKey(cur);
      const nextMidnight = dateKeyToVnMidnightMs(dayKey) + DAY_MS;
      const sliceEnd = Math.min(s.endMs, nextMidnight);
      const hrs = (sliceEnd - cur) / HOUR_MS;
      const entry = map.get(dayKey) ?? { hours: 0, shiftIds: [] };
      entry.hours += hrs;
      if (!entry.shiftIds.includes(s.id)) entry.shiftIds.push(s.id);
      map.set(dayKey, entry);
      cur = sliceEnd;
    }
  }
  return map;
}

function legalSeverity(legalParam: WorkingTimeLegalParam | null | undefined): {
  severity: 'warning' | 'error';
  blocking: boolean;
  needsVerification: boolean;
} {
  const needsVerification = legalParam?.needsVerification ?? true;
  return {
    severity: needsVerification ? 'warning' : 'error',
    blocking: !needsVerification,
    needsVerification,
  };
}

export interface EvaluateComplianceInput {
  userId: string;
  shifts: ScheduleShiftInput[];
  approvedLeaves?: ApprovedLeaveInput[];
  legalParam: WorkingTimeLegalParam | null | undefined;
  weekStartDate: string; // YYYY-MM-DD (Thứ 2 theo Asia/Ho_Chi_Minh)
}

export function evaluateUserScheduleCompliance(
  input: EvaluateComplianceInput,
): UserScheduleComplianceResult {
  const { userId, legalParam, weekStartDate } = input;
  const thresholds = legalParam?.value ?? {};
  const ruleFlag = legalSeverity(legalParam);
  const violations: ScheduleViolation[] = [];

  const activeShifts: ParsedShift[] = input.shifts
    .filter((s) => s.userId === userId && s.status !== 'cancelled')
    .map((s) => ({ id: s.id, startMs: Date.parse(s.startAt), endMs: Date.parse(s.endAt) }))
    .filter((s) => !Number.isNaN(s.startMs) && !Number.isNaN(s.endMs) && s.endMs > s.startMs)
    .sort((a, b) => a.startMs - b.startMs);

  const weekStartMs = dateKeyToVnMidnightMs(weekStartDate);
  const weekEndMs = weekStartMs + 7 * DAY_MS;
  const targetMonthKey = weekStartDate.slice(0, 7);

  // 1. Trùng ca (luôn chặn - khớp EXCLUDE constraint) & nghỉ tối thiểu giữa 2 ca
  for (let i = 1; i < activeShifts.length; i += 1) {
    const prev = activeShifts[i - 1];
    const curr = activeShifts[i];
    if (!prev || !curr) continue;
    if (curr.startMs < prev.endMs) {
      violations.push({
        code: 'SHIFT_OVERLAP',
        userId,
        shiftIds: [prev.id, curr.id],
        severity: 'error',
        blocking: true,
        needsVerification: false,
        actualValue: 0,
        limitValue: 0,
        message: 'Hai ca làm việc bị trùng giờ nhau.',
      });
    } else if (typeof thresholds.min_rest_between_shifts_hours === 'number') {
      const gapHours = round2((curr.startMs - prev.endMs) / HOUR_MS);
      if (gapHours < thresholds.min_rest_between_shifts_hours) {
        violations.push({
          code: 'MIN_REST_BETWEEN_SHIFTS',
          userId,
          shiftIds: [prev.id, curr.id],
          ...ruleFlag,
          actualValue: gapHours,
          limitValue: thresholds.min_rest_between_shifts_hours,
          message: `Nghỉ giữa ca chỉ ${gapHours}h (tối thiểu ${thresholds.min_rest_between_shifts_hours}h${ruleFlag.needsVerification ? ' — cần xác minh' : ''}).`,
        });
      }
    }
  }

  // 2. Xung đột với nghỉ phép đã duyệt
  const userLeaves = (input.approvedLeaves ?? []).filter(
    (l) => l.userId === userId && l.status === 'approved',
  );
  for (const leave of userLeaves) {
    const lStart = Date.parse(leave.startAt);
    const lEnd = Date.parse(leave.endAt);
    if (Number.isNaN(lStart) || Number.isNaN(lEnd)) continue;
    const conflicting = activeShifts.filter((s) => s.startMs < lEnd && s.endMs > lStart);
    if (conflicting.length > 0) {
      violations.push({
        code: 'APPROVED_LEAVE_CONFLICT',
        userId,
        shiftIds: conflicting.map((s) => s.id),
        severity: 'error',
        blocking: true,
        needsVerification: false,
        actualValue: conflicting.length,
        limitValue: 0,
        message: 'Nhân viên đang có đơn nghỉ phép đã duyệt trong khoảng giờ ca này.',
      });
    }
  }

  // 3. Giới hạn giờ/ngày (chia theo ngày giờ VN để chính xác với ca qua đêm)
  const hoursByDay = splitHoursByVnDay(activeShifts);
  const effectiveMaxDay =
    typeof thresholds.max_total_hours_per_day === 'number'
      ? thresholds.max_total_hours_per_day
      : typeof thresholds.max_hours_per_day === 'number'
        ? thresholds.max_hours_per_day * (1 + (thresholds.max_ot_hours_per_day_ratio ?? 0))
        : undefined;

  if (typeof effectiveMaxDay === 'number') {
    for (const [dayKey, info] of hoursByDay.entries()) {
      const actual = round2(info.hours);
      if (actual > effectiveMaxDay) {
        violations.push({
          code: 'MAX_HOURS_PER_DAY',
          userId,
          shiftIds: info.shiftIds,
          ...ruleFlag,
          actualValue: actual,
          limitValue: effectiveMaxDay,
          message: `Ngày ${dayKey} xếp ${actual}h vượt mức ${effectiveMaxDay}h/ngày${ruleFlag.needsVerification ? ' (cần xác minh)' : ''}.`,
        });
      }
    }
  }

  // 4. Tổng giờ trong tuần đang xét & giới hạn giờ/tuần
  const weekShiftsClipped = activeShifts
    .map((s) => ({
      id: s.id,
      startMs: Math.max(s.startMs, weekStartMs),
      endMs: Math.min(s.endMs, weekEndMs),
    }))
    .filter((s) => s.endMs > s.startMs);

  const weeklyHours = round2(
    weekShiftsClipped.reduce((sum, s) => sum + (s.endMs - s.startMs) / HOUR_MS, 0),
  );

  if (typeof thresholds.max_hours_per_week === 'number' && weeklyHours > thresholds.max_hours_per_week) {
    violations.push({
      code: 'MAX_HOURS_PER_WEEK',
      userId,
      shiftIds: weekShiftsClipped.map((s) => s.id),
      ...ruleFlag,
      actualValue: weeklyHours,
      limitValue: thresholds.max_hours_per_week,
      message: `Tổng tuần ${weeklyHours}h vượt mức ${thresholds.max_hours_per_week}h/tuần${ruleFlag.needsVerification ? ' (cần xác minh)' : ''}.`,
    });
  }

  // 5. Tổng OT trong tháng (phần vượt giờ chuẩn/ngày + vượt giờ chuẩn/tuần nếu có)
  const standardDaily = thresholds.max_hours_per_day;
  let monthlyOtHours = 0;
  const monthOtShiftIds = new Set<string>();
  if (typeof standardDaily === 'number') {
    for (const [dayKey, info] of hoursByDay.entries()) {
      if (!dayKey.startsWith(targetMonthKey)) continue;
      if (info.hours > standardDaily) {
        monthlyOtHours += info.hours - standardDaily;
        for (const id of info.shiftIds) monthOtShiftIds.add(id);
      }
    }
  }
  monthlyOtHours = round2(monthlyOtHours);

  if (
    typeof thresholds.max_ot_hours_per_month === 'number' &&
    monthlyOtHours > thresholds.max_ot_hours_per_month
  ) {
    violations.push({
      code: 'MAX_OT_PER_MONTH',
      userId,
      shiftIds: Array.from(monthOtShiftIds),
      ...ruleFlag,
      actualValue: monthlyOtHours,
      limitValue: thresholds.max_ot_hours_per_month,
      message: `Tổng OT tháng ${targetMonthKey} là ${monthlyOtHours}h vượt mức ${thresholds.max_ot_hours_per_month}h/tháng${ruleFlag.needsVerification ? ' (cần xác minh)' : ''}.`,
    });
  }

  // 6. Nghỉ hằng tuần liên tục >= min_weekly_rest_hours (mặc định BLLĐ 24h)
  let maxWeeklyRestHours = 168;
  if (weekShiftsClipped.length > 0) {
    const merged: Array<{ startMs: number; endMs: number }> = [];
    for (const s of weekShiftsClipped) {
      const last = merged[merged.length - 1];
      if (!last || s.startMs > last.endMs) {
        merged.push({ startMs: s.startMs, endMs: s.endMs });
      } else if (s.endMs > last.endMs) {
        last.endMs = s.endMs;
      }
    }

    const firstMerged = merged[0];
    const lastMerged = merged[merged.length - 1];
    let maxGapMs = firstMerged ? firstMerged.startMs - weekStartMs : 7 * DAY_MS;
    for (let i = 1; i < merged.length; i += 1) {
      const currSeg = merged[i];
      const prevSeg = merged[i - 1];
      if (!currSeg || !prevSeg) continue;
      const gap = currSeg.startMs - prevSeg.endMs;
      if (gap > maxGapMs) maxGapMs = gap;
    }
    const tailGap = lastMerged ? weekEndMs - lastMerged.endMs : 0;
    if (tailGap > maxGapMs) maxGapMs = tailGap;
    maxWeeklyRestHours = round2(Math.max(0, maxGapMs) / HOUR_MS);

    if (
      typeof thresholds.min_weekly_rest_hours === 'number' &&
      maxWeeklyRestHours < thresholds.min_weekly_rest_hours
    ) {
      violations.push({
        code: 'MIN_WEEKLY_REST',
        userId,
        shiftIds: weekShiftsClipped.map((s) => s.id),
        ...ruleFlag,
        actualValue: maxWeeklyRestHours,
        limitValue: thresholds.min_weekly_rest_hours,
        message: `Khoảng nghỉ liên tục lớn nhất trong tuần chỉ ${maxWeeklyRestHours}h (< ${thresholds.min_weekly_rest_hours}h${ruleFlag.needsVerification ? ' — cần xác minh' : ''}).`,
      });
    }
  }

  return {
    userId,
    weeklyHours,
    monthlyOtHours,
    maxWeeklyRestHours,
    violations,
    hasBlockingViolations: violations.some((v) => v.blocking),
  };
}
