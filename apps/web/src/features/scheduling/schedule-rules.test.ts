import { describe, expect, it } from 'vitest';
import {
  evaluateUserScheduleCompliance,
  type ApprovedLeaveInput,
  type ScheduleShiftInput,
  type WorkingTimeLegalParam,
} from './schedule-rules';

const DEFAULT_LEGAL_PARAM_UNVERIFIED: WorkingTimeLegalParam = {
  effectiveFrom: '2026-01-01',
  needsVerification: true,
  value: {
    min_rest_between_shifts_hours: 12,
    max_hours_per_day: 8,
    max_total_hours_per_day: 12,
    max_hours_per_week: 48,
    max_ot_hours_per_day_ratio: 0.5,
    max_ot_hours_per_month: 40,
    min_weekly_rest_hours: 24,
  },
};

const VERIFIED_LEGAL_PARAM: WorkingTimeLegalParam = {
  ...DEFAULT_LEGAL_PARAM_UNVERIFIED,
  needsVerification: false,
};

function makeShift(
  id: string,
  day: string,
  startHm: string,
  endHm: string,
  userId = 'u1',
  endDay?: string,
): ScheduleShiftInput {
  return {
    id,
    userId,
    startAt: `${day}T${startHm}:00+07:00`,
    endAt: `${endDay ?? day}T${endHm}:00+07:00`,
    status: 'draft',
  };
}

describe('evaluateUserScheduleCompliance', () => {
  it('returns no violations for a valid 5-day 8h/day schedule with full weekend rest', () => {
    const shifts: ScheduleShiftInput[] = [
      makeShift('s1', '2026-12-21', '07:00', '15:00'),
      makeShift('s2', '2026-12-22', '07:00', '15:00'),
      makeShift('s3', '2026-12-23', '07:00', '15:00'),
      makeShift('s4', '2026-12-24', '07:00', '15:00'),
      makeShift('s5', '2026-12-25', '07:00', '15:00'),
    ];

    const result = evaluateUserScheduleCompliance({
      userId: 'u1',
      shifts,
      legalParam: DEFAULT_LEGAL_PARAM_UNVERIFIED,
      weekStartDate: '2026-12-21',
    });

    expect(result.violations).toEqual([]);
    expect(result.hasBlockingViolations).toBe(false);
    expect(result.weeklyHours).toBe(40);
  });

  it('flags MIN_REST_BETWEEN_SHIFTS as soft warning when needs_verification=true and blocking when false', () => {
    // Ca chiều kết thúc 23:00 T2, ca sáng bắt đầu 07:00 T3 -> chỉ nghỉ 8h (< 12h)
    const shifts: ScheduleShiftInput[] = [
      makeShift('s1', '2026-12-21', '15:00', '23:00'),
      makeShift('s2', '2026-12-22', '07:00', '15:00'),
    ];

    const soft = evaluateUserScheduleCompliance({
      userId: 'u1',
      shifts,
      legalParam: DEFAULT_LEGAL_PARAM_UNVERIFIED,
      weekStartDate: '2026-12-21',
    });
    const minRestSoft = soft.violations.find((v) => v.code === 'MIN_REST_BETWEEN_SHIFTS');
    expect(minRestSoft).toBeDefined();
    expect(minRestSoft?.severity).toBe('warning');
    expect(minRestSoft?.blocking).toBe(false);
    expect(minRestSoft?.needsVerification).toBe(true);
    expect(minRestSoft?.actualValue).toBe(8);
    expect(minRestSoft?.limitValue).toBe(12);
    expect(soft.hasBlockingViolations).toBe(false);

    const strict = evaluateUserScheduleCompliance({
      userId: 'u1',
      shifts,
      legalParam: VERIFIED_LEGAL_PARAM,
      weekStartDate: '2026-12-21',
    });
    const minRestStrict = strict.violations.find((v) => v.code === 'MIN_REST_BETWEEN_SHIFTS');
    expect(minRestStrict?.severity).toBe('error');
    expect(minRestStrict?.blocking).toBe(true);
    expect(strict.hasBlockingViolations).toBe(true);
  });

  it('flags MAX_HOURS_PER_DAY when daily hours exceed legal_params threshold', () => {
    // 13 giờ trong 1 ngày > 12h (8h chuẩn + 50% OT)
    const shifts: ScheduleShiftInput[] = [makeShift('s1', '2026-12-21', '07:00', '20:00')];

    const result = evaluateUserScheduleCompliance({
      userId: 'u1',
      shifts,
      legalParam: DEFAULT_LEGAL_PARAM_UNVERIFIED,
      weekStartDate: '2026-12-21',
    });

    const daily = result.violations.find((v) => v.code === 'MAX_HOURS_PER_DAY');
    expect(daily).toBeDefined();
    expect(daily?.actualValue).toBe(13);
    expect(daily?.limitValue).toBe(12);
    expect(daily?.severity).toBe('warning');
    expect(daily?.blocking).toBe(false);
  });

  it('flags MAX_HOURS_PER_WEEK when weekly hours exceed 48h from legal_params', () => {
    // 6 ngày × 9h = 54h > 48h/tuần (CN nghỉ đủ >=24h)
    const shifts: ScheduleShiftInput[] = [
      makeShift('s1', '2026-12-21', '07:00', '16:00'),
      makeShift('s2', '2026-12-22', '07:00', '16:00'),
      makeShift('s3', '2026-12-23', '07:00', '16:00'),
      makeShift('s4', '2026-12-24', '07:00', '16:00'),
      makeShift('s5', '2026-12-25', '07:00', '16:00'),
      makeShift('s6', '2026-12-26', '07:00', '16:00'),
    ];

    const result = evaluateUserScheduleCompliance({
      userId: 'u1',
      shifts,
      legalParam: DEFAULT_LEGAL_PARAM_UNVERIFIED,
      weekStartDate: '2026-12-21',
    });

    const weekly = result.violations.find((v) => v.code === 'MAX_HOURS_PER_WEEK');
    expect(weekly).toBeDefined();
    expect(weekly?.actualValue).toBe(54);
    expect(weekly?.limitValue).toBe(48);
    expect(weekly?.severity).toBe('warning');
    expect(weekly?.blocking).toBe(false);
  });

  it('flags MAX_OT_PER_MONTH when monthly OT exceeds 40h from legal_params', () => {
    // 11 ngày trong tháng 12/2026, mỗi ngày làm 12h (8h chuẩn + 4h OT) -> 44h OT/tháng > 40h
    const days = [
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
    ];
    const shifts = days.map((d, idx) => makeShift(`ot-${idx}`, d, '07:00', '19:00'));

    const result = evaluateUserScheduleCompliance({
      userId: 'u1',
      shifts,
      legalParam: DEFAULT_LEGAL_PARAM_UNVERIFIED,
      weekStartDate: '2026-12-21',
    });

    const monthlyOt = result.violations.find((v) => v.code === 'MAX_OT_PER_MONTH');
    expect(monthlyOt).toBeDefined();
    expect(monthlyOt?.actualValue).toBe(44);
    expect(monthlyOt?.limitValue).toBe(40);
    expect(monthlyOt?.severity).toBe('warning');
    expect(monthlyOt?.blocking).toBe(false);
    expect(result.monthlyOtHours).toBe(44);
  });

  it('flags MIN_WEEKLY_REST when user works all 7 days without a continuous 24h rest window', () => {
    // Làm 07:00-13:00 cả 7 ngày (42h/tuần <= 48h, nghỉ giữa ca 18h >= 12h) nhưng nghỉ liên tục tối đa chỉ 18h (< 24h)
    const shifts: ScheduleShiftInput[] = [
      makeShift('d1', '2026-12-21', '07:00', '13:00'),
      makeShift('d2', '2026-12-22', '07:00', '13:00'),
      makeShift('d3', '2026-12-23', '07:00', '13:00'),
      makeShift('d4', '2026-12-24', '07:00', '13:00'),
      makeShift('d5', '2026-12-25', '07:00', '13:00'),
      makeShift('d6', '2026-12-26', '07:00', '13:00'),
      makeShift('d7', '2026-12-27', '07:00', '13:00'),
    ];

    const result = evaluateUserScheduleCompliance({
      userId: 'u1',
      shifts,
      legalParam: DEFAULT_LEGAL_PARAM_UNVERIFIED,
      weekStartDate: '2026-12-21',
    });

    const weeklyRest = result.violations.find((v) => v.code === 'MIN_WEEKLY_REST');
    expect(weeklyRest).toBeDefined();
    expect(weeklyRest?.actualValue).toBe(18);
    expect(weeklyRest?.limitValue).toBe(24);
    expect(weeklyRest?.severity).toBe('warning');
    expect(weeklyRest?.blocking).toBe(false);
  });

  it('always flags SHIFT_OVERLAP and APPROVED_LEAVE_CONFLICT as blocking errors', () => {
    const shifts: ScheduleShiftInput[] = [
      makeShift('s1', '2026-12-21', '07:00', '15:00'),
      makeShift('s2', '2026-12-21', '13:00', '19:00'),
    ];
    const approvedLeaves: ApprovedLeaveInput[] = [
      {
        id: 'l1',
        userId: 'u1',
        startAt: '2026-12-21T00:00:00+07:00',
        endAt: '2026-12-21T23:59:00+07:00',
        status: 'approved',
      },
    ];

    const result = evaluateUserScheduleCompliance({
      userId: 'u1',
      shifts,
      approvedLeaves,
      legalParam: DEFAULT_LEGAL_PARAM_UNVERIFIED,
      weekStartDate: '2026-12-21',
    });

    expect(result.violations.some((v) => v.code === 'SHIFT_OVERLAP' && v.blocking)).toBe(true);
    expect(result.violations.some((v) => v.code === 'APPROVED_LEAVE_CONFLICT' && v.blocking)).toBe(
      true,
    );
    expect(result.hasBlockingViolations).toBe(true);
  });

  it('respects custom thresholds dynamically read from legal_params (never hardcoded)', () => {
    // Nếu legal_params đặt max_hours_per_week = 30 và min_rest_between_shifts_hours = 14
    const customLegal: WorkingTimeLegalParam = {
      effectiveFrom: '2027-01-01',
      needsVerification: false,
      value: {
        min_rest_between_shifts_hours: 14,
        max_hours_per_day: 8,
        max_total_hours_per_day: 10,
        max_hours_per_week: 30,
        max_ot_hours_per_month: 20,
        min_weekly_rest_hours: 36,
      },
    };
    const shifts: ScheduleShiftInput[] = [
      makeShift('s1', '2026-12-21', '07:00', '15:00'),
      makeShift('s2', '2026-12-22', '04:00', '12:00'), // nghỉ 13h (< 14h custom)
      makeShift('s3', '2026-12-23', '07:00', '15:00'),
      makeShift('s4', '2026-12-24', '07:00', '15:00'), // tổng 32h (> 30h custom)
    ];

    const result = evaluateUserScheduleCompliance({
      userId: 'u1',
      shifts,
      legalParam: customLegal,
      weekStartDate: '2026-12-21',
    });

    expect(result.violations.some((v) => v.code === 'MIN_REST_BETWEEN_SHIFTS')).toBe(true);
    expect(result.violations.some((v) => v.code === 'MAX_HOURS_PER_WEEK')).toBe(true);
  });
});
