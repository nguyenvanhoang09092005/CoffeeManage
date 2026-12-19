import type { InventoryClient, InventorySnapshot } from '../inventory/types';
import {
  ReportApiError,
  type ReportDashboardData,
  type ReportErrorKind,
  type RevenueHourlyRow,
} from './types';

export interface ClassifiedReportError {
  kind: ReportErrorKind;
  message: string;
  requiresLogin: boolean;
}

const REPORT_ERROR_MESSAGES: Record<ReportErrorKind, string> = {
  network: 'Không kết nối được máy chủ. Kiểm tra mạng rồi bấm Thử lại.',
  unauthorized: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tiếp tục xem báo cáo.',
  forbidden: 'Bạn không có quyền truy cập báo cáo này. Kiểm tra lại quyền tài khoản rồi bấm Thử lại.',
  server: 'Máy chủ báo cáo đang gặp sự cố. Vui lòng đợi một lát rồi bấm Thử lại.',
  invalid_data: 'Dữ liệu báo cáo trả về không hợp lệ. Kiểm tra lại bộ lọc hoặc bấm Thử lại.',
  unknown: 'Không tải được dữ liệu báo cáo. Vui lòng bấm Thử lại.',
};

function readErrorStatus(err: unknown): number | null {
  if (!err || typeof err !== 'object') return null;
  const candidate = err as { status?: unknown; statusCode?: unknown };
  if (typeof candidate.status === 'number' && Number.isFinite(candidate.status)) {
    return candidate.status;
  }
  if (typeof candidate.statusCode === 'number' && Number.isFinite(candidate.statusCode)) {
    return candidate.statusCode;
  }
  return null;
}

export function classifyReportError(err: unknown): ClassifiedReportError {
  if (err instanceof ReportApiError) {
    return {
      kind: err.kind,
      message: REPORT_ERROR_MESSAGES[err.kind],
      requiresLogin: err.kind === 'unauthorized',
    };
  }

  const status = readErrorStatus(err);
  if (status === 401) {
    return { kind: 'unauthorized', message: REPORT_ERROR_MESSAGES.unauthorized, requiresLogin: true };
  }
  if (status === 403) {
    return { kind: 'forbidden', message: REPORT_ERROR_MESSAGES.forbidden, requiresLogin: false };
  }
  if (status !== null && status >= 500) {
    return { kind: 'server', message: REPORT_ERROR_MESSAGES.server, requiresLogin: false };
  }
  if (status === 400 || status === 422) {
    return { kind: 'invalid_data', message: REPORT_ERROR_MESSAGES.invalid_data, requiresLogin: false };
  }

  if (err instanceof SyntaxError) {
    return { kind: 'invalid_data', message: REPORT_ERROR_MESSAGES.invalid_data, requiresLogin: false };
  }

  const rawMessage = err instanceof Error ? err.message : typeof err === 'string' ? err : '';

  if (
    err instanceof TypeError ||
    /failed to fetch|networkerror|load failed|network request failed|err_failed|err_connection|econnrefused|fetch failed|timeout|abort|mất kết nối|không kết nối/i.test(
      rawMessage,
    )
  ) {
    return { kind: 'network', message: REPORT_ERROR_MESSAGES.network, requiresLogin: false };
  }

  if (/401|unauthorized|hết hạn|hết phiên|invalid or expired token|authentication required/i.test(rawMessage)) {
    return { kind: 'unauthorized', message: REPORT_ERROR_MESSAGES.unauthorized, requiresLogin: true };
  }

  if (/403|forbidden|không có quyền|mfa_required|mfa \(aal2\)/i.test(rawMessage)) {
    return { kind: 'forbidden', message: REPORT_ERROR_MESSAGES.forbidden, requiresLogin: false };
  }

  if (/\b50[0-4]\b|\b5xx\b|internal server error|bad gateway|service unavailable|gateway timeout/i.test(rawMessage)) {
    return { kind: 'server', message: REPORT_ERROR_MESSAGES.server, requiresLogin: false };
  }

  if (/\b400\b|\b422\b|invalid|không hợp lệ|malformed|unexpected token|json/i.test(rawMessage)) {
    return { kind: 'invalid_data', message: REPORT_ERROR_MESSAGES.invalid_data, requiresLogin: false };
  }

  return { kind: 'unknown', message: REPORT_ERROR_MESSAGES.unknown, requiresLogin: false };
}

export type DatePreset = 'today' | '7d' | '30d' | 'month' | 'custom';
export type CompareMode = 'auto' | 'prev' | 'none';
export type StoreHealthLevel = 'ok' | 'warning' | 'critical' | 'insufficient';
export type ReconciliationStatus = 'exact' | 'mismatch' | 'missing';

export const REPORT_STATUS_THRESHOLDS = {
  defaultFoodCostMaxPct: 35,
  defaultLaborCostMaxPct: 25,
  revenueDropMinRatio: 0.7,
  targetWarnMinPct: 70,
  lateWarningMinCount: 3,
  missingPunchOutMaxCount: 0,
  openStockShortagesMaxCount: 0,
  maxCustomRangeDays: 366,
} as const;

export const AUTH_SIGNED_OUT_EVENT = 'coffeemanage:auth-signed-out';

export interface ReportTargets {
  dailyRevenueTargetVnd: number | null;
  foodCostMaxPct: number;
  laborCostMaxPct: number;
}

export const DEFAULT_REPORT_TARGETS: ReportTargets = {
  dailyRevenueTargetVnd: null,
  foodCostMaxPct: REPORT_STATUS_THRESHOLDS.defaultFoodCostMaxPct,
  laborCostMaxPct: REPORT_STATUS_THRESHOLDS.defaultLaborCostMaxPct,
};

const TARGETS_STORAGE_KEY = 'coffeemanage.reports.targets.v1';
const FILTERS_STORAGE_KEY = 'coffeemanage.reports.filters.v1';
const VN_TIMEZONE = 'Asia/Ho_Chi_Minh';
const DAY_MS = 24 * 60 * 60 * 1000;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value);
}

export interface VietnamNowParts {
  dateStr: string; // YYYY-MM-DD in Asia/Ho_Chi_Minh
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number; // 0..23
  minute: number; // 0..59
  timeLabel: string; // HH:mm
  weekdayShort: string; // CN, T2..T7
}

export function getVietnamNowParts(now: Date = new Date()): VietnamNowParts {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: VN_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const pick = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0');
  const year = pick('year');
  const month = pick('month');
  const day = pick('day');
  const rawHour = pick('hour');
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = pick('minute');

  const dateStr = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const timeLabel = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  const weekdayShort = getWeekdayShortVN(dateStr);

  return { dateStr, year, month, day, hour, minute, timeLabel, weekdayShort };
}

export function getWeekdayShortVN(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return '';
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const labels = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  return labels[dow] ?? '';
}

export function isValidIsoDate(dateStr: string | null | undefined): dateStr is string {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const parts = dateStr.split('-').map(Number);
  const y = parts[0];
  const m = parts[1];
  const d = parts[2];
  if (!y || !m || !d || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    !Number.isNaN(dt.getTime()) &&
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function parseIsoDateParts(dateStr: string): [number, number, number] {
  const parts = dateStr.split('-').map(Number);
  return [parts[0] ?? 1970, parts[1] ?? 1, parts[2] ?? 1];
}

export function addDaysIso(dateStr: string, deltaDays: number): string {
  if (!isValidIsoDate(dateStr)) return getVietnamNowParts().dateStr;
  const [y, m, d] = parseIsoDateParts(dateStr);
  const utc = Date.UTC(y, m - 1, d) + deltaDays * DAY_MS;
  if (!Number.isFinite(utc)) return dateStr;
  return new Date(utc).toISOString().slice(0, 10);
}

export function diffDaysInclusive(from: string, to: string): number {
  const [fy, fm, fd] = parseIsoDateParts(from);
  const [ty, tm, td] = parseIsoDateParts(to);
  const start = Date.UTC(fy, fm - 1, fd);
  const end = Date.UTC(ty, tm - 1, td);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return 1;
  return Math.floor((end - start) / DAY_MS) + 1;
}

export function formatShortDateVN(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}`;
}

export function formatTimeVN(isoString: string | null): string | null {
  if (!isoString) return null;
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: VN_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
}

export function formatPctVN(value: number, fractionDigits = 1): string {
  if (!Number.isFinite(value)) return '0%';
  const safe = Object.is(value, -0) ? 0 : value;
  return `${new Intl.NumberFormat('vi-VN', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(safe)}%`;
}

export function computeDatePresetRange(
  preset: Exclude<DatePreset, 'custom'>,
  now: Date = new Date(),
): { from: string; to: string } {
  const vn = getVietnamNowParts(now);
  if (preset === 'today') {
    return { from: vn.dateStr, to: vn.dateStr };
  }
  if (preset === '7d') {
    return { from: addDaysIso(vn.dateStr, -6), to: vn.dateStr };
  }
  if (preset === '30d') {
    return { from: addDaysIso(vn.dateStr, -29), to: vn.dateStr };
  }
  // month: 1st of current VN month -> today
  const from = `${String(vn.year).padStart(4, '0')}-${String(vn.month).padStart(2, '0')}-01`;
  return { from, to: vn.dateStr };
}

export interface ComparisonRangeResult {
  from: string;
  to: string;
  label: string;
  /**
   * Last COMPLETED VN hour (vn.hour - 1, or -1 during 00:00..00:59) when comparing
   * ongoing "today" against another day so both periods compare only full hours.
   */
  cutoffHour: number | null;
  cutoffTimeLabel: string | null;
}

export function computeComparisonRange(
  preset: DatePreset,
  from: string,
  to: string,
  compareMode: CompareMode,
  now: Date = new Date(),
): ComparisonRangeResult | null {
  if (compareMode === 'none') return null;
  if (!isValidIsoDate(from) || !isValidIsoDate(to)) return null;

  const vn = getVietnamNowParts(now);
  const safeFrom = from <= to ? from : to;
  const safeTo = from <= to ? to : from;
  const days = diffDaysInclusive(safeFrom, safeTo);
  const isTodaySingleDay = safeFrom === safeTo && safeFrom === vn.dateStr;

  if (preset === 'month' && compareMode === 'auto') {
    const [y, m, d] = parseIsoDateParts(safeTo);
    const prevMonthYear = m === 1 ? y - 1 : y;
    const prevMonth = m === 1 ? 12 : m - 1;
    const lastDayPrevMonth = new Date(Date.UTC(prevMonthYear, prevMonth, 0)).getUTCDate();
    const clampedDay = Math.min(d, lastDayPrevMonth);
    const prevFrom = `${String(prevMonthYear).padStart(4, '0')}-${String(prevMonth).padStart(2, '0')}-01`;
    const prevTo = `${String(prevMonthYear).padStart(4, '0')}-${String(prevMonth).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
    const isOngoingMonth = safeTo === vn.dateStr;
    return {
      from: prevFrom,
      to: prevTo,
      label: isOngoingMonth
        ? `so với cùng kỳ tháng trước (đến ngày ${String(clampedDay).padStart(2, '0')})`
        : `so với tháng trước`,
      cutoffHour: null,
      cutoffTimeLabel: null,
    };
  }

  // Completed-hour cutoff helper for ongoing today
  const buildTodayCutoff = () => {
    const completedHour = vn.hour - 1; // -1 during 00:00..00:59
    if (completedHour < 0) {
      return {
        cutoffHour: -1,
        cutoffTimeLabel: 'chưa hết giờ 00h',
        suffix: '(chưa hết giờ 00h)',
      };
    }
    const hh = String(completedHour).padStart(2, '0');
    return {
      cutoffHour: completedHour,
      cutoffTimeLabel: `đến hết ${hh}h`,
      suffix: `, đến hết ${hh}h (độ mịn 1 giờ)`,
    };
  };

  // Single-day 'auto' -> always same weekday last week (-7 days)
  if (compareMode === 'auto' && days === 1) {
    const compareDate = addDaysIso(safeFrom, -7);
    const weekday = getWeekdayShortVN(compareDate);
    if (isTodaySingleDay) {
      const cut = buildTodayCutoff();
      return {
        from: compareDate,
        to: compareDate,
        label:
          cut.cutoffHour < 0
            ? `so với ${weekday} tuần trước ${cut.suffix}`
            : `so với ${weekday} tuần trước${cut.suffix}`,
        cutoffHour: cut.cutoffHour,
        cutoffTimeLabel: cut.cutoffTimeLabel,
      };
    }
    return {
      from: compareDate,
      to: compareDate,
      label: `so với ${weekday} tuần trước (${formatShortDateVN(compareDate)})`,
      cutoffHour: null,
      cutoffTimeLabel: null,
    };
  }

  // Ongoing today with explicit 'prev' -> yesterday up to last completed hour
  if (compareMode === 'prev' && isTodaySingleDay) {
    const compareDate = addDaysIso(safeFrom, -1);
    const weekday = getWeekdayShortVN(compareDate);
    const cut = buildTodayCutoff();
    return {
      from: compareDate,
      to: compareDate,
      label:
        cut.cutoffHour < 0
          ? `so với hôm qua (${weekday}, chưa hết giờ 00h)`
          : `so với hôm qua (${weekday})${cut.suffix}`,
      cutoffHour: cut.cutoffHour,
      cutoffTimeLabel: cut.cutoffTimeLabel,
    };
  }

  // 7d, 30d, multi-day custom, or explicit 'prev' for past ranges
  const prevTo = addDaysIso(safeFrom, -1);
  const prevFrom = addDaysIso(prevTo, -(days - 1));
  const label =
    preset === '7d'
      ? 'so với 7 ngày trước'
      : preset === '30d'
        ? 'so với 30 ngày trước'
        : days === 1
          ? `so với ngày trước (${getWeekdayShortVN(prevFrom)} ${formatShortDateVN(prevFrom)})`
          : `so với ${days} ngày trước (${formatShortDateVN(prevFrom)}–${formatShortDateVN(prevTo)})`;

  return {
    from: prevFrom,
    to: prevTo,
    label,
    cutoffHour: null,
    cutoffTimeLabel: null,
  };
}

export interface TargetProgressInput {
  revenueVnd: number;
  dailyRevenueTargetVnd: number | null;
  from: string;
  to: string;
  now?: Date;
}

export interface TargetProgressResult {
  hasTarget: boolean;
  periodTargetVnd: number | null;
  expectedTargetVnd: number | null;
  actualPct: number | null;
  expectedPct: number | null;
  barWidthPct: number;
  isOngoingToday: boolean;
  isOngoingMultiDay: boolean;
  shouldWarn: boolean;
  status: 'unset' | 'met' | 'in_progress' | 'warn';
}

export function getTargetProgress(input: TargetProgressInput): TargetProgressResult {
  const { revenueVnd, dailyRevenueTargetVnd, from, to, now = new Date() } = input;
  if (
    dailyRevenueTargetVnd === null ||
    !Number.isFinite(dailyRevenueTargetVnd) ||
    dailyRevenueTargetVnd <= 0 ||
    !isValidIsoDate(from) ||
    !isValidIsoDate(to)
  ) {
    return {
      hasTarget: false,
      periodTargetVnd: null,
      expectedTargetVnd: null,
      actualPct: null,
      expectedPct: null,
      barWidthPct: 0,
      isOngoingToday: false,
      isOngoingMultiDay: false,
      shouldWarn: false,
      status: 'unset',
    };
  }

  const vn = getVietnamNowParts(now);
  const safeFrom = from <= to ? from : to;
  const safeTo = from <= to ? to : from;
  const periodDays = diffDaysInclusive(safeFrom, safeTo);
  const periodTargetVnd = Math.round(dailyRevenueTargetVnd * Math.max(periodDays, 1));
  const actualPct = periodTargetVnd > 0 ? Math.round((revenueVnd / periodTargetVnd) * 100) : 0;
  const barWidthPct = Math.min(100, Math.max(0, actualPct));

  const isOngoingToday = safeFrom === vn.dateStr && safeTo === vn.dateStr;
  const isEnded = safeTo < vn.dateStr;
  const isOngoingMultiDay = !isOngoingToday && !isEnded && safeFrom <= vn.dateStr;

  let expectedTargetVnd = periodTargetVnd;
  let expectedPct = actualPct;
  let shouldWarn = false;

  if (isOngoingToday) {
    // Ongoing today: never warn on daily target (use same-weekday same-hour comparison instead)
    expectedTargetVnd = periodTargetVnd;
    expectedPct = actualPct;
    shouldWarn = false;
  } else if (isEnded) {
    expectedTargetVnd = periodTargetVnd;
    expectedPct = actualPct;
    shouldWarn = actualPct < REPORT_STATUS_THRESHOLDS.targetWarnMinPct;
  } else if (isOngoingMultiDay) {
    const fullDaysBeforeToday = Math.max(0, diffDaysInclusive(safeFrom, vn.dateStr) - 1);
    const todayFraction = (vn.hour + vn.minute / 60) / 24;
    const elapsedDays = Math.min(periodDays, Math.max(todayFraction, fullDaysBeforeToday + todayFraction));
    expectedTargetVnd = Math.round(dailyRevenueTargetVnd * elapsedDays);
    expectedPct =
      expectedTargetVnd > 0 ? Math.round((revenueVnd / expectedTargetVnd) * 100) : actualPct;
    shouldWarn = expectedTargetVnd > 0 && expectedPct < REPORT_STATUS_THRESHOLDS.targetWarnMinPct;
  }

  const status: TargetProgressResult['status'] =
    actualPct >= 100 ? 'met' : shouldWarn ? 'warn' : 'in_progress';

  return {
    hasTarget: true,
    periodTargetVnd,
    expectedTargetVnd,
    actualPct,
    expectedPct,
    barWidthPct,
    isOngoingToday,
    isOngoingMultiDay,
    shouldWarn,
    status,
  };
}

export function formatCompactVnd(amount: number): string {
  if (!Number.isFinite(amount)) return '0';
  const normalized = Object.is(amount, -0) || Math.abs(amount) < 0.5 ? 0 : amount;
  const abs = Math.abs(normalized);
  const sign = normalized < 0 ? '-' : '';
  if (abs >= 999_950_000) {
    return `${sign}${(abs / 1_000_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}tỷ`;
  }
  if (abs >= 999_500) {
    return `${sign}${(abs / 1_000_000).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}tr`;
  }
  if (abs >= 1_000) {
    return `${sign}${Math.round(abs / 1_000).toLocaleString('vi-VN')}k`;
  }
  return `${sign}${Math.round(abs).toLocaleString('vi-VN')}`;
}

export function formatFullVnd(amount: number): string {
  if (!Number.isFinite(amount)) return '0 ₫';
  const rounded = Math.round(amount);
  const safe = Object.is(rounded, -0) ? 0 : rounded;
  return `${new Intl.NumberFormat('vi-VN').format(safe)} ₫`;
}

export function formatDeltaPct(current: number | null, previous: number | null): {
  pct: number | null;
  text: string;
  direction: 'up' | 'down' | 'flat' | 'none';
} {
  if (
    current === null ||
    !Number.isFinite(current) ||
    previous === null ||
    !Number.isFinite(previous) ||
    previous === 0
  ) {
    return { pct: null, text: 'Chưa có kỳ so sánh', direction: 'none' };
  }
  const pct = ((current - previous) / Math.abs(previous)) * 100;
  if (!Number.isFinite(pct)) {
    return { pct: null, text: 'Chưa có kỳ so sánh', direction: 'none' };
  }
  if (Math.abs(pct) < 0.05) {
    return { pct: 0, text: '0,0%', direction: 'flat' };
  }
  const absFormatted = formatPctVN(Math.abs(pct), 1);
  return {
    pct,
    text: `${pct > 0 ? '↑' : '↓'} ${absFormatted}`,
    direction: pct > 0 ? 'up' : 'down',
  };
}

export interface LowStockAlertItem {
  itemId: string;
  itemName: string;
  qtyBase: number;
  minQty: number;
  baseUnit: string;
}

export interface ExpiringBatchAlertItem {
  batchId: string;
  itemId: string;
  itemName: string;
  lotCode: string | null;
  expiryDate: string;
  daysLeft: number;
  qtyRemaining: number;
  baseUnit: string;
}

export interface OpenStockShortagesSummary {
  count: number;
  estimatedCostVnd: number;
  hasUnknownCost: boolean;
}

export interface InventoryAlertsData {
  lowStock: LowStockAlertItem[];
  expiringBatches: ExpiringBatchAlertItem[];
  openShortages?: OpenStockShortagesSummary;
}

export const EMPTY_INVENTORY_ALERTS: InventoryAlertsData = {
  lowStock: [],
  expiringBatches: [],
  openShortages: { count: 0, estimatedCostVnd: 0, hasUnknownCost: false },
};

export function extractInventoryAlerts(
  snapshot: InventorySnapshot,
  now: Date = new Date(),
): InventoryAlertsData {
  const vn = getVietnamNowParts(now);
  const [ny, nm, nd] = parseIsoDateParts(vn.dateStr);
  const todayUtc = Date.UTC(ny, nm - 1, nd);

  const itemMap = new Map(snapshot.items.map((item) => [item.id, item]));
  const levelMap = new Map<string, number>();
  for (const level of snapshot.levels) {
    levelMap.set(level.itemId, (levelMap.get(level.itemId) ?? 0) + level.qtyBase);
  }

  const lowStock: LowStockAlertItem[] = [];
  for (const item of snapshot.items) {
    if (!item.isActive || item.minQty <= 0) continue;
    const qtyBase = levelMap.get(item.id) ?? 0;
    if (qtyBase < item.minQty) {
      lowStock.push({
        itemId: item.id,
        itemName: item.name,
        qtyBase,
        minQty: item.minQty,
        baseUnit: item.baseUnit,
      });
    }
  }
  lowStock.sort((a, b) => a.qtyBase / a.minQty - b.qtyBase / b.minQty);

  const expiringBatches: ExpiringBatchAlertItem[] = [];
  for (const batch of snapshot.batches) {
    if (batch.qtyRemaining <= 0 || !batch.expiryDate) continue;
    const item = itemMap.get(batch.itemId);
    if (!item || !item.isActive) continue;
    const [ey, em, ed] = batch.expiryDate.slice(0, 10).split('-').map(Number);
    if (!ey || !em || !ed) continue;
    const expUtc = Date.UTC(ey, em - 1, ed);
    const daysLeft = Math.floor((expUtc - todayUtc) / DAY_MS);
    if (daysLeft <= item.expiryWarningDays) {
      expiringBatches.push({
        batchId: batch.id,
        itemId: item.id,
        itemName: item.name,
        lotCode: batch.lotCode,
        expiryDate: batch.expiryDate.slice(0, 10),
        daysLeft,
        qtyRemaining: batch.qtyRemaining,
        baseUnit: item.baseUnit,
      });
    }
  }
  expiringBatches.sort((a, b) => a.daysLeft - b.daysLeft);

  const openList = (snapshot.openShortages ?? []).filter((s) => s.status === 'open');
  const openShortages: OpenStockShortagesSummary = {
    count: openList.length,
    estimatedCostVnd: openList.reduce((acc, s) => acc + Math.max(0, Math.round(s.estimatedCostVnd)), 0),
    hasUnknownCost: openList.some((s) => s.costUnknown),
  };

  return { lowStock, expiringBatches, openShortages };
}

interface CacheEntry {
  fetchedAt: number;
  data: InventoryAlertsData;
}

const INVENTORY_ALERT_CACHE = new Map<string, CacheEntry>();
const INVENTORY_CACHE_TTL_MS = 60_000;

export function clearInventoryAlertCache(): void {
  INVENTORY_ALERT_CACHE.clear();
}

if (typeof window !== 'undefined') {
  window.addEventListener(AUTH_SIGNED_OUT_EVENT, clearInventoryAlertCache);
}

export async function fetchInventoryAlertsCached(
  inventoryClient: InventoryClient,
  branchId: string | null,
  userId = 'anonymous',
  forceRefresh = false,
): Promise<InventoryAlertsData> {
  const key = `${userId}:${branchId ?? '__all__'}`;
  const cached = INVENTORY_ALERT_CACHE.get(key);
  const nowMs = Date.now();
  if (!forceRefresh && cached && nowMs - cached.fetchedAt < INVENTORY_CACHE_TTL_MS) {
    return cached.data;
  }
  const snapshot = await inventoryClient.listSnapshot(branchId ?? undefined);
  const alerts = extractInventoryAlerts(snapshot);
  INVENTORY_ALERT_CACHE.set(key, { fetchedAt: Date.now(), data: alerts });
  return alerts;
}

export interface ActionAlertItem {
  id: string;
  severity: 'critical' | 'warning';
  category: 'reconciliation' | 'inventory' | 'cost' | 'attendance' | 'revenue';
  title: string;
  detail: string;
  thresholdText: string;
  actionLabel: string;
  actionTo: string;
}

export interface StoreStatusInput {
  revenueVnd: number;
  comparableRevenueVnd: number | null;
  compareRevenueVnd: number | null;
  foodCostPct: number | null;
  foodCostMaxPct: number;
  laborCostPct: number | null;
  laborCostMaxPct: number;
  laborActionTo: '/admin/payroll' | '/manager/schedule';
  targetProgress: TargetProgressResult;
  hasApprovedLabor: boolean;
  reconciliationStatus: ReconciliationStatus;
  paymentDiffTotalVnd: number;
  invoiceDiffTotalVnd: number;
  missingPunchOutCount: number;
  lateCount: number;
  absVarianceVnd: number;
  wasteCostVnd: number;
  inventoryAlerts: InventoryAlertsData | null;
  inventoryFailed: boolean;
  compareFailed: boolean;
  canViewInventory: boolean;
}

export interface StoreStatusResult {
  level: StoreHealthLevel;
  label: string;
  summary: string;
  reconciliationStatus: ReconciliationStatus;
  foodCostOver: boolean;
  laborCostOver: boolean;
  openShortagesCount: number;
  openShortagesEstimatedCostVnd: number;
  openShortagesHasUnknownCost: boolean;
  targetProgress: TargetProgressResult;
  alerts: ActionAlertItem[];
  missingDataReasons: string[];
}

export function computeStoreStatus(input: StoreStatusInput): StoreStatusResult {
  const alerts: ActionAlertItem[] = [];
  const inventoryPath = '/manager/inventory';
  const attendancePath = '/manager/attendance';
  const cashierPath = '/staff/cashier';
  const menuPath = '/manager/menu';

  const foodCostOver =
    input.foodCostPct !== null && input.foodCostPct > input.foodCostMaxPct;
  const laborCostOver =
    input.laborCostPct !== null && input.laborCostPct > input.laborCostMaxPct;

  // 1. CRITICAL: Reconciliation diff
  if (input.reconciliationStatus === 'mismatch') {
    const diffAmount = Math.abs(input.paymentDiffTotalVnd) + Math.abs(input.invoiceDiffTotalVnd);
    alerts.push({
      id: 'reconciliation-diff',
      severity: 'critical',
      category: 'reconciliation',
      title: 'Đối chiếu sổ gốc bị lệch',
      detail: `Chênh lệch thanh toán ${formatFullVnd(input.paymentDiffTotalVnd)}, HĐĐT ${formatFullVnd(input.invoiceDiffTotalVnd)}`,
      thresholdText: diffAmount > 0 ? `Lệch ${formatFullVnd(diffAmount)} / 0 ₫` : 'Khác 0 ₫',
      actionLabel: 'Kiểm tra thu ngân',
      actionTo: cashierPath,
    });
  }

  // 2. CRITICAL: Low stock below minQty (only if role can view inventory)
  if (input.canViewInventory && input.inventoryAlerts) {
    for (const item of input.inventoryAlerts.lowStock) {
      alerts.push({
        id: `low-stock-${item.itemId}`,
        severity: 'critical',
        category: 'inventory',
        title: `Tồn kho thấp: ${item.itemName}`,
        detail: `Còn ${item.qtyBase} ${item.baseUnit}`,
        thresholdText: `Dưới mức tối thiểu ${item.minQty} ${item.baseUnit}`,
        actionLabel: 'Tạo phiếu nhập',
        actionTo: inventoryPath,
      });
    }
  }

  // 3. WARNING: Food cost > max threshold
  if (foodCostOver && input.foodCostPct !== null) {
    alerts.push({
      id: 'food-cost-high',
      severity: 'warning',
      category: 'cost',
      title: 'Food cost vượt ngưỡng',
      detail: `Hiện tại ${formatPctVN(input.foodCostPct, 1)} giá vốn/doanh thu`,
      thresholdText: `Ngưỡng ≤ ${input.foodCostMaxPct}%`,
      actionLabel: 'Kiểm tra định lượng',
      actionTo: menuPath,
    });
  }

  // 4. WARNING: Labor cost > max threshold
  if (laborCostOver && input.laborCostPct !== null) {
    alerts.push({
      id: 'labor-cost-high',
      severity: 'warning',
      category: 'cost',
      title: 'Chi phí nhân công vượt ngưỡng',
      detail: `Hiện tại ${formatPctVN(input.laborCostPct, 1)} quỹ lương/doanh thu`,
      thresholdText: `Ngưỡng ≤ ${input.laborCostMaxPct}%`,
      actionLabel:
        input.laborActionTo === '/admin/payroll' ? 'Xem bảng lương' : 'Điều chỉnh xếp ca',
      actionTo: input.laborActionTo,
    });
  }

  // 5. WARNING: Revenue < 70% of comparison period (comparing comparable hours)
  if (
    input.comparableRevenueVnd !== null &&
    input.compareRevenueVnd !== null &&
    input.compareRevenueVnd > 0 &&
    input.comparableRevenueVnd < input.compareRevenueVnd * REPORT_STATUS_THRESHOLDS.revenueDropMinRatio
  ) {
    const ratioPct = Math.round((input.comparableRevenueVnd / input.compareRevenueVnd) * 100);
    const minPct = Math.round(REPORT_STATUS_THRESHOLDS.revenueDropMinRatio * 100);
    alerts.push({
      id: 'revenue-drop',
      severity: 'warning',
      category: 'revenue',
      title: 'Doanh thu giảm sâu so với mốc',
      detail: `Đạt ${formatFullVnd(input.comparableRevenueVnd)} (${ratioPct}% so với ${formatFullVnd(input.compareRevenueVnd)})`,
      thresholdText: `Ngưỡng ≥ ${minPct}% cùng kỳ`,
      actionLabel: 'Xem thực đơn',
      actionTo: menuPath,
    });
  }

  // 6. WARNING: Revenue behind target (< 70% expected target, never for ongoing today)
  if (input.targetProgress.shouldWarn && input.targetProgress.expectedTargetVnd !== null) {
    const pctText = `${input.targetProgress.expectedPct ?? 0}%`;
    alerts.push({
      id: 'target-behind',
      severity: 'warning',
      category: 'revenue',
      title: 'Doanh thu chậm tiến độ mục tiêu',
      detail: input.targetProgress.isOngoingMultiDay
        ? `Đạt ${formatFullVnd(input.revenueVnd)} (${pctText} so với tiến độ kỳ vọng ${formatFullVnd(input.targetProgress.expectedTargetVnd)})`
        : `Đạt ${formatFullVnd(input.revenueVnd)} (${pctText} mục tiêu ${formatFullVnd(input.targetProgress.expectedTargetVnd)})`,
      thresholdText: `Ngưỡng ≥ ${REPORT_STATUS_THRESHOLDS.targetWarnMinPct}% mục tiêu`,
      actionLabel: 'Xem thực đơn',
      actionTo: menuPath,
    });
  }

  // 7. WARNING: Expiring batches
  if (input.canViewInventory && input.inventoryAlerts) {
    for (const batch of input.inventoryAlerts.expiringBatches) {
      alerts.push({
        id: `expiring-${batch.batchId}`,
        severity: 'warning',
        category: 'inventory',
        title:
          batch.daysLeft < 0
            ? `Lô đã quá hạn: ${batch.itemName}`
            : `Lô sắp hết hạn: ${batch.itemName}`,
        detail: `Còn ${batch.qtyRemaining} ${batch.baseUnit} (HSD ${formatShortDateVN(batch.expiryDate)})`,
        thresholdText: batch.daysLeft < 0 ? `Quá hạn ${Math.abs(batch.daysLeft)} ngày` : `Còn ${batch.daysLeft} ngày`,
        actionLabel: 'Xem kho',
        actionTo: inventoryPath,
      });
    }
  }

  // 8. WARNING: Missing punch out
  if (input.missingPunchOutCount > REPORT_STATUS_THRESHOLDS.missingPunchOutMaxCount) {
    alerts.push({
      id: 'missing-punch-out',
      severity: 'warning',
      category: 'attendance',
      title: `${input.missingPunchOutCount} lượt thiếu chấm công ra`,
      detail: 'Cần xác nhận giờ tan ca để không sai bảng công',
      thresholdText: `Ngưỡng ${REPORT_STATUS_THRESHOLDS.missingPunchOutMaxCount} lượt`,
      actionLabel: 'Xử lý chấm công',
      actionTo: attendancePath,
    });
  }

  // 9. WARNING: Inventory variance / waste cost > 0
  if (input.canViewInventory && (input.absVarianceVnd > 0 || input.wasteCostVnd > 0)) {
    alerts.push({
      id: 'inventory-variance',
      severity: 'warning',
      category: 'inventory',
      title: 'Có chênh lệch kiểm kê / hao hụt kho',
      detail: `Chênh lệch ${formatFullVnd(input.absVarianceVnd)} · Hao hụt ${formatFullVnd(input.wasteCostVnd)}`,
      thresholdText: 'Cần duyệt & rà soát',
      actionLabel: 'Xem kho',
      actionTo: inventoryPath,
    });
  }

  // 9b. WARNING: Open stock shortages awaiting reconciliation
  const openShortages = input.canViewInventory ? input.inventoryAlerts?.openShortages : undefined;
  const openShortagesCount = openShortages?.count ?? 0;
  const openShortagesEstimatedCostVnd = openShortages?.estimatedCostVnd ?? 0;
  const openShortagesHasUnknownCost = openShortages?.hasUnknownCost ?? false;
  if (openShortagesCount > REPORT_STATUS_THRESHOLDS.openStockShortagesMaxCount) {
    const costPhrase =
      openShortagesHasUnknownCost && openShortagesEstimatedCostVnd <= 0
        ? 'chưa rõ giá vốn'
        : openShortagesHasUnknownCost
          ? `ước tính giá vốn thiếu ≈ ${formatFullVnd(openShortagesEstimatedCostVnd)} (có mục chưa rõ giá vốn)`
          : `ước tính giá vốn thiếu ≈ ${formatFullVnd(openShortagesEstimatedCostVnd)}`;
    alerts.push({
      id: 'stock-shortages-open',
      severity: 'warning',
      category: 'inventory',
      title: `${openShortagesCount} mục thiếu hụt tồn kho chưa đối chiếu, ${costPhrase}`,
      detail: 'Tồn kho hệ thống có thể cao hơn thực tế và giá vốn có thể thấp hơn thực tế cho tới khi đối chiếu xong',
      thresholdText: `Ngưỡng ${REPORT_STATUS_THRESHOLDS.openStockShortagesMaxCount} mục mở`,
      actionLabel: 'Xem kho',
      actionTo: inventoryPath,
    });
  }

  // 10. WARNING: Late count >= threshold
  if (input.lateCount >= REPORT_STATUS_THRESHOLDS.lateWarningMinCount) {
    alerts.push({
      id: 'late-attendance',
      severity: 'warning',
      category: 'attendance',
      title: `${input.lateCount} lượt đi muộn trong kỳ`,
      detail: 'Kiểm tra lịch phân ca và kỷ luật giờ giấc',
      thresholdText: `Ngưỡng < ${REPORT_STATUS_THRESHOLDS.lateWarningMinCount} lượt`,
      actionLabel: 'Xem chấm công',
      actionTo: attendancePath,
    });
  }

  // Sort strictly by severity: critical first, then warning
  const severityRank: Record<'critical' | 'warning', number> = { critical: 0, warning: 1 };
  alerts.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);

  const criticalAlerts = alerts.filter((a) => a.severity === 'critical');
  const warningAlerts = alerts.filter((a) => a.severity === 'warning');

  const missingDataReasons: string[] = [];
  if (!input.targetProgress.hasTarget) missingDataReasons.push('chưa đặt mục tiêu doanh thu');
  if (!input.hasApprovedLabor) missingDataReasons.push('chưa chốt lương kỳ này');
  if (input.reconciliationStatus === 'missing') {
    missingDataReasons.push('chưa có dữ liệu đối chiếu sổ gốc');
  }
  if (input.canViewInventory && input.inventoryFailed) {
    missingDataReasons.push('không tải được cảnh báo tồn kho');
  }
  if (input.compareFailed) {
    missingDataReasons.push('không tải được dữ liệu kỳ so sánh');
  }

  const baseResult = {
    reconciliationStatus: input.reconciliationStatus,
    foodCostOver,
    laborCostOver,
    openShortagesCount,
    openShortagesEstimatedCostVnd,
    openShortagesHasUnknownCost,
    targetProgress: input.targetProgress,
  };

  if (criticalAlerts.length > 0) {
    const countPrefix =
      warningAlerts.length > 0
        ? `${criticalAlerts.length} khẩn cấp, ${warningAlerts.length} cần chú ý`
        : `${criticalAlerts.length} khẩn cấp`;
    const details: string[] = [];
    if (input.reconciliationStatus === 'mismatch') details.push('lệch đối chiếu sổ gốc');
    const lowStockCount = criticalAlerts.filter((a) => a.category === 'inventory').length;
    if (lowStockCount > 0) details.push(`${lowStockCount} nguyên liệu dưới mức tối thiểu`);
    const summary =
      details.length > 0 ? `${countPrefix} — ${details.join(', ')}.` : `${countPrefix}.`;
    return {
      ...baseResult,
      level: 'critical',
      label: 'Khẩn cấp',
      summary,
      alerts,
      missingDataReasons,
    };
  }

  if (warningAlerts.length > 0) {
    const topTitles = warningAlerts.slice(0, 2).map((a) => a.title.toLowerCase());
    const more = warningAlerts.length > 2 ? ` và ${warningAlerts.length - 2} mục khác` : '';
    return {
      ...baseResult,
      level: 'warning',
      label: 'Cần chú ý',
      summary: `${warningAlerts.length} cần chú ý — ${topTitles.join(', ')}${more}.`,
      alerts,
      missingDataReasons,
    };
  }

  if (missingDataReasons.length > 0 || input.revenueVnd === 0) {
    const reasons =
      input.revenueVnd === 0
        ? ['chưa có doanh thu trong kỳ', ...missingDataReasons]
        : missingDataReasons;
    return {
      ...baseResult,
      level: 'insufficient',
      label: 'Chưa đủ dữ liệu',
      summary: `Chưa đủ dữ liệu để đánh giá tổng thể (${reasons.join(', ')}).`,
      alerts,
      missingDataReasons: reasons,
    };
  }

  const targetPct = input.targetProgress.actualPct;
  const okSummary =
    targetPct !== null
      ? `Quán đang ổn: doanh thu đạt ${formatFullVnd(input.revenueVnd)} (${targetPct}% mục tiêu).`
      : `Quán đang ổn: doanh thu đạt ${formatFullVnd(input.revenueVnd)}, các chỉ số trong ngưỡng.`;

  return {
    ...baseResult,
    level: 'ok',
    label: 'Ổn',
    summary: okSummary,
    alerts,
    missingDataReasons: [],
  };
}

export interface DailySeriesPoint {
  date: string;
  label: string;
  weekday: string;
  revenueVnd: number;
  compareRevenueVnd: number | null;
  orderCount: number;
}

export interface HourlyDensityPoint {
  hour: number;
  label: string;
  revenueVnd: number;
  orderCount: number;
  intensity: number; // 0..1
}

export interface RankingDatum {
  id: string;
  name: string;
  subtitle?: string;
  qty: number;
  revenueVnd: number;
  sharePct: number;
  compareRevenueVnd: number | null;
}

export interface DashboardComputedMetrics {
  revenueVnd: number;
  comparableRevenueVnd: number | null;
  compareRevenueVnd: number | null;
  cashVnd: number;
  vietqrVnd: number;
  otherVnd: number;
  cashPct: number;
  vietqrPct: number;
  otherPct: number;
  orderCount: number;
  comparableOrderCount: number | null;
  compareOrderCount: number | null;
  aovVnd: number;
  compareAovVnd: number | null;
  cogsVnd: number;
  grossProfitVnd: number;
  grossMarginPct: number | null;
  compareGrossMarginPct: number | null;
  foodCostPct: number | null;
  compareFoodCostPct: number | null;
  hasApprovedLabor: boolean;
  laborCostPct: number | null;
  laborCostVnd: number | null;
  laborPeriodLabel: string | null;
  absVarianceVnd: number;
  wasteCostVnd: number;
  lateCount: number;
  missingOutCount: number;
  reconciliationStatus: ReconciliationStatus;
  paymentDiffTotalVnd: number;
  invoiceDiffTotalVnd: number;
  revenueSparkline: number[];
  orderSparkline: number[];
  trendPoints: DailySeriesPoint[];
  trendConclusion: string;
  hourlyPoints: HourlyDensityPoint[];
  hourlyAvgRevenueVnd: number;
  hourlyConclusion: string;
  topItems: RankingDatum[];
  topItemsConclusion: string;
  categories: RankingDatum[];
  categoriesConclusion: string;
}

function sumHourlyUpTo(rows: RevenueHourlyRow[], cutoffHour: number): {
  revenueVnd: number;
  orderCount: number;
} {
  if (cutoffHour < 0) return { revenueVnd: 0, orderCount: 0 };
  return rows.reduce(
    (acc, row) => {
      if (row.report_hour > cutoffHour) return acc;
      return {
        revenueVnd: acc.revenueVnd + row.revenue_vnd,
        orderCount: acc.orderCount + row.order_count,
      };
    },
    { revenueVnd: 0, orderCount: 0 },
  );
}

export function computeDashboardMetrics(
  current: ReportDashboardData,
  compare: ReportDashboardData | null,
  comparisonMeta: ComparisonRangeResult | null,
): DashboardComputedMetrics {
  const revenueVnd = current.revenueDaily.reduce((s, r) => s + r.revenue_vnd, 0);
  const cashVnd = current.revenueDaily
    .filter((r) => r.method === 'cash')
    .reduce((s, r) => s + r.revenue_vnd, 0);
  const vietqrVnd = current.revenueDaily
    .filter((r) => r.method === 'vietqr')
    .reduce((s, r) => s + r.revenue_vnd, 0);
  const otherVnd = Math.max(0, revenueVnd - cashVnd - vietqrVnd);

  const cashPct = revenueVnd > 0 ? Math.round((cashVnd / revenueVnd) * 100) : 0;
  const vietqrPct =
    revenueVnd > 0
      ? otherVnd === 0
        ? Math.max(0, 100 - cashPct)
        : Math.round((vietqrVnd / revenueVnd) * 100)
      : 0;
  const otherPct =
    revenueVnd > 0 && otherVnd > 0 ? Math.max(0, 100 - cashPct - vietqrPct) : 0;

  const orderCount = current.revenueDaily.reduce((s, r) => s + r.order_count, 0);
  const aovVnd = orderCount > 0 ? Math.round(revenueVnd / orderCount) : 0;

  let comparableRevenueVnd: number | null = revenueVnd;
  let comparableOrderCount: number | null = orderCount;
  let compareRevenueVnd: number | null = null;
  let compareOrderCount: number | null = null;

  if (compare) {
    const cutoff = comparisonMeta?.cutoffHour;
    if (cutoff !== null && cutoff !== undefined) {
      if (cutoff < 0) {
        // Before 01:00 VN: no completed hour to compare fairly
        comparableRevenueVnd = null;
        comparableOrderCount = null;
        compareRevenueVnd = null;
        compareOrderCount = null;
      } else {
        const curPartial = sumHourlyUpTo(current.revenueHourly, cutoff);
        const cmpPartial = sumHourlyUpTo(compare.revenueHourly, cutoff);
        comparableRevenueVnd = curPartial.revenueVnd;
        comparableOrderCount = curPartial.orderCount;
        compareRevenueVnd = cmpPartial.revenueVnd;
        compareOrderCount = cmpPartial.orderCount;
      }
    } else {
      compareRevenueVnd = compare.revenueDaily.reduce((s, r) => s + r.revenue_vnd, 0);
      compareOrderCount = compare.revenueDaily.reduce((s, r) => s + r.order_count, 0);
    }
  }
  const compareAovVnd =
    compareRevenueVnd !== null && compareOrderCount !== null && compareOrderCount > 0
      ? Math.round(compareRevenueVnd / compareOrderCount)
      : null;

  const cogsVnd = current.cogsMargin.reduce((s, r) => s + r.cogs_vnd, 0);
  const grossProfitVnd = revenueVnd - cogsVnd;
  const grossMarginPct = revenueVnd > 0 ? (grossProfitVnd / revenueVnd) * 100 : null;
  const foodCostPct = revenueVnd > 0 ? (cogsVnd / revenueVnd) * 100 : null;

  let compareGrossMarginPct: number | null = null;
  let compareFoodCostPct: number | null = null;
  if (compare) {
    const cmpRev = compare.revenueDaily.reduce((s, r) => s + r.revenue_vnd, 0);
    const cmpCogs = compare.cogsMargin.reduce((s, r) => s + r.cogs_vnd, 0);
    if (cmpRev > 0) {
      compareFoodCostPct = (cmpCogs / cmpRev) * 100;
      compareGrossMarginPct = ((cmpRev - cmpCogs) / cmpRev) * 100;
    }
  }

  const hasApprovedLabor = current.laborCost.length > 0;
  let laborCostPct: number | null = null;
  let laborCostVnd: number | null = null;
  let laborPeriodLabel: string | null = null;
  if (hasApprovedLabor) {
    const latest = current.laborCost[0];
    laborPeriodLabel =
      current.laborCost.length === 1 && latest
        ? `Kỳ ${latest.period_code}`
        : `${current.laborCost.length} kỳ lương`;
    const totalLaborVnd = current.laborCost.reduce((s, r) => s + (r.labor_cost_vnd ?? 0), 0);
    const totalLaborRev = current.laborCost.reduce((s, r) => s + r.revenue_vnd, 0);
    laborCostVnd = current.laborCost.every((r) => r.labor_cost_vnd !== null) ? totalLaborVnd : null;
    if (totalLaborRev > 0 && laborCostVnd !== null) {
      laborCostPct = (totalLaborVnd / totalLaborRev) * 100;
    } else if (totalLaborRev > 0) {
      // Weighted average by branch/period revenue when labor_cost_vnd is hidden (e.g. manager role)
      const weightedBps =
        current.laborCost.reduce((s, r) => s + r.labor_cost_bps * r.revenue_vnd, 0) /
        totalLaborRev;
      laborCostPct = weightedBps / 100;
    } else {
      const avgBps =
        current.laborCost.reduce((s, r) => s + r.labor_cost_bps, 0) / current.laborCost.length;
      laborCostPct = avgBps / 100;
    }
  }

  const absVarianceVnd = current.inventoryVariance.reduce((s, r) => s + r.abs_variance_vnd, 0);
  const wasteCostVnd = current.inventoryVariance.reduce((s, r) => s + r.waste_cost_vnd, 0);
  const lateCount = current.attendanceSummary.reduce((s, r) => s + r.late_count, 0);
  const missingOutCount = current.attendanceSummary.reduce(
    (s, r) => s + r.missing_punch_out_count,
    0,
  );

  const paymentDiffTotalVnd = current.reconciliation.reduce((s, r) => s + r.payment_diff_vnd, 0);
  const invoiceDiffTotalVnd = current.reconciliation.reduce((s, r) => s + r.invoice_diff_vnd, 0);
  const reconciliationStatus: ReconciliationStatus =
    current.reconciliation.length === 0
      ? 'missing'
      : current.reconciliation.every((r) => r.payment_diff_vnd === 0 && r.invoice_diff_vnd === 0)
        ? 'exact'
        : 'mismatch';

  // Build daily trend series with calendar-day offset alignment for comparison
  const dailyMap = new Map<string, { revenueVnd: number; orderCount: number }>();
  for (const row of current.revenueDaily) {
    const cur = dailyMap.get(row.report_date) ?? { revenueVnd: 0, orderCount: 0 };
    cur.revenueVnd += row.revenue_vnd;
    cur.orderCount += row.order_count;
    dailyMap.set(row.report_date, cur);
  }
  const sortedDates = Array.from(dailyMap.keys()).sort();

  const cmpMap = new Map<string, number>();
  if (compare) {
    for (const row of compare.revenueDaily) {
      cmpMap.set(row.report_date, (cmpMap.get(row.report_date) ?? 0) + row.revenue_vnd);
    }
  }
  const currentBaseFrom = isValidIsoDate(current.filters.from)
    ? current.filters.from
    : (sortedDates[0] ?? null);
  const compareBaseFrom = compare
    ? isValidIsoDate(comparisonMeta?.from)
      ? comparisonMeta.from
      : isValidIsoDate(compare.filters.from)
        ? compare.filters.from
        : null
    : null;

  const trendPoints: DailySeriesPoint[] = sortedDates.map((date) => {
    const val = dailyMap.get(date)!;
    let compareDayRev: number | null = null;
    if (compare && currentBaseFrom && compareBaseFrom) {
      const offsetDays = diffDaysInclusive(currentBaseFrom, date) - 1;
      const cmpDate = addDaysIso(compareBaseFrom, offsetDays);
      compareDayRev = cmpMap.get(cmpDate) ?? 0;
    }
    return {
      date,
      label: formatShortDateVN(date),
      weekday: getWeekdayShortVN(date),
      revenueVnd: val.revenueVnd,
      compareRevenueVnd: compareDayRev,
      orderCount: val.orderCount,
    };
  });

  const revenueSparkline =
    trendPoints.length >= 2
      ? trendPoints.slice(-7).map((p) => p.revenueVnd)
      : current.revenueHourly.map((h) => h.revenue_vnd);
  const orderSparkline =
    trendPoints.length >= 2
      ? trendPoints.slice(-7).map((p) => p.orderCount)
      : current.revenueHourly.map((h) => h.order_count);

  // Trend conclusion title
  let trendConclusion = 'Xu hướng doanh thu theo ngày';
  const firstTrend = trendPoints[0];
  if (!firstTrend) {
    trendConclusion = 'Chưa có dữ liệu doanh thu trong kỳ';
  } else {
    const delta = formatDeltaPct(comparableRevenueVnd, compareRevenueVnd);
    const peak = trendPoints.reduce((best, p) => (p.revenueVnd > best.revenueVnd ? p : best), firstTrend);
    if (delta.direction === 'up') {
      trendConclusion = `Doanh thu tăng ${delta.text.replace('↑ ', '')}, đỉnh vào ${peak.weekday} ${peak.label} (${formatCompactVnd(peak.revenueVnd)})`;
    } else if (delta.direction === 'down') {
      trendConclusion = `Doanh thu giảm ${delta.text.replace('↓ ', '')}, cao nhất vào ${peak.weekday} ${peak.label} (${formatCompactVnd(peak.revenueVnd)})`;
    } else {
      trendConclusion = `Đỉnh doanh thu vào ${peak.weekday} ${peak.label} đạt ${formatCompactVnd(peak.revenueVnd)}`;
    }
  }

  // Peak hours (0h-23h, aggregated by report_hour to safely handle multi-branch rows)
  const hourlyMap = new Map<number, { revenue_vnd: number; order_count: number }>();
  for (const h of current.revenueHourly) {
    const prev = hourlyMap.get(h.report_hour) ?? { revenue_vnd: 0, order_count: 0 };
    prev.revenue_vnd += h.revenue_vnd;
    prev.order_count += h.order_count;
    hourlyMap.set(h.report_hour, prev);
  }
  const aggregatedHours = Array.from(hourlyMap.entries()).map(([report_hour, val]) => ({
    report_hour,
    revenue_vnd: val.revenue_vnd,
    order_count: val.order_count,
  }));
  const maxHourRev = Math.max(...aggregatedHours.map((h) => h.revenue_vnd), 0);
  const activeHours = aggregatedHours.map((h) => h.report_hour).sort((a, b) => a - b);
  const firstActiveHour = activeHours[0];
  const lastActiveHour = activeHours[activeHours.length - 1];
  const minHour = firstActiveHour !== undefined ? Math.min(firstActiveHour, 7) : 7;
  const maxHour = lastActiveHour !== undefined ? Math.max(lastActiveHour, 21) : 21;

  const hourlyPoints: HourlyDensityPoint[] = [];
  if (activeHours.length > 0) {
    for (let h = minHour; h <= maxHour; h += 1) {
      const row = hourlyMap.get(h);
      const rev = row?.revenue_vnd ?? 0;
      hourlyPoints.push({
        hour: h,
        label: `${String(h).padStart(2, '0')}h`,
        revenueVnd: rev,
        orderCount: row?.order_count ?? 0,
        intensity: maxHourRev > 0 ? rev / maxHourRev : 0,
      });
    }
  }
  const hourlyAvgRevenueVnd =
    activeHours.length > 0
      ? Math.round(
          aggregatedHours.reduce((s, r) => s + r.revenue_vnd, 0) / activeHours.length,
        )
      : 0;

  let hourlyConclusion = 'Khung giờ cao điểm';
  const firstHourly = aggregatedHours[0];
  if (firstHourly) {
    const topHour = aggregatedHours.reduce(
      (best, h) => (h.revenue_vnd > best.revenue_vnd ? h : best),
      firstHourly,
    );
    hourlyConclusion = `Cao điểm lúc ${String(topHour.report_hour).padStart(2, '0')}h–${String((topHour.report_hour + 1) % 24).padStart(2, '0')}h (${topHour.order_count} đơn, ${formatCompactVnd(topHour.revenue_vnd)})`;
  }

  // Top items with comparison
  const compareItemMap = new Map(
    (compare?.topItems ?? []).map((item) => [item.menu_item_id, item.revenue_vnd]),
  );
  const totalTopRev = Math.max(
    revenueVnd,
    current.topItems.reduce((s, i) => s + i.revenue_vnd, 0),
  );
  const topItems: RankingDatum[] = [...current.topItems]
    .sort((a, b) => b.revenue_vnd - a.revenue_vnd)
    .slice(0, 7)
    .map((item) => ({
      id: item.menu_item_id,
      name: item.menu_item_name,
      subtitle: item.category_name,
      qty: item.qty_sold,
      revenueVnd: item.revenue_vnd,
      sharePct: totalTopRev > 0 ? (item.revenue_vnd / totalTopRev) * 100 : 0,
      compareRevenueVnd: compare ? (compareItemMap.get(item.menu_item_id) ?? 0) : null,
    }));

  const leadItem = topItems[0];
  const topItemsConclusion = leadItem
    ? `${leadItem.name} dẫn đầu (${leadItem.qty} ly, chiếm ${formatPctVN(leadItem.sharePct, 0)} doanh thu)`
    : 'Chưa có món bán ra trong kỳ';

  // Categories ranking
  const compareCatMap = new Map(
    (compare?.revenueByCategory ?? []).map((c) => [c.category_name, c.revenue_vnd]),
  );
  const totalCatRev = Math.max(
    revenueVnd,
    current.revenueByCategory.reduce((s, c) => s + c.revenue_vnd, 0),
  );
  const categories: RankingDatum[] = [...current.revenueByCategory]
    .sort((a, b) => b.revenue_vnd - a.revenue_vnd)
    .slice(0, 7)
    .map((c) => ({
      id: c.category_name,
      name: c.category_name,
      qty: c.items_sold,
      revenueVnd: c.revenue_vnd,
      sharePct: totalCatRev > 0 ? (c.revenue_vnd / totalCatRev) * 100 : 0,
      compareRevenueVnd: compare ? (compareCatMap.get(c.category_name) ?? 0) : null,
    }));

  const leadCat = categories[0];
  const categoriesConclusion = leadCat
    ? `Nhóm ${leadCat.name} chiếm ${formatPctVN(leadCat.sharePct, 0)} doanh thu (${formatCompactVnd(leadCat.revenueVnd)})`
    : 'Chưa có dữ liệu nhóm món';

  return {
    revenueVnd,
    comparableRevenueVnd,
    compareRevenueVnd,
    cashVnd,
    vietqrVnd,
    otherVnd,
    cashPct,
    vietqrPct,
    otherPct,
    orderCount,
    comparableOrderCount,
    compareOrderCount,
    aovVnd,
    compareAovVnd,
    cogsVnd,
    grossProfitVnd,
    grossMarginPct,
    compareGrossMarginPct,
    foodCostPct,
    compareFoodCostPct,
    hasApprovedLabor,
    laborCostPct,
    laborCostVnd,
    laborPeriodLabel,
    absVarianceVnd,
    wasteCostVnd,
    lateCount,
    missingOutCount,
    reconciliationStatus,
    paymentDiffTotalVnd,
    invoiceDiffTotalVnd,
    revenueSparkline,
    orderSparkline,
    trendPoints,
    trendConclusion,
    hourlyPoints,
    hourlyAvgRevenueVnd,
    hourlyConclusion,
    topItems,
    topItemsConclusion,
    categories,
    categoriesConclusion,
  };
}

export function loadReportTargets(): ReportTargets {
  try {
    const raw = window.localStorage.getItem(TARGETS_STORAGE_KEY);
    if (!raw) return DEFAULT_REPORT_TARGETS;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return DEFAULT_REPORT_TARGETS;
    }
    const obj = parsed as Partial<ReportTargets>;
    return {
      dailyRevenueTargetVnd:
        typeof obj.dailyRevenueTargetVnd === 'number' &&
        Number.isFinite(obj.dailyRevenueTargetVnd) &&
        obj.dailyRevenueTargetVnd > 0
          ? Math.round(obj.dailyRevenueTargetVnd)
          : null,
      foodCostMaxPct:
        typeof obj.foodCostMaxPct === 'number' &&
        Number.isFinite(obj.foodCostMaxPct) &&
        obj.foodCostMaxPct > 0 &&
        obj.foodCostMaxPct <= 100
          ? obj.foodCostMaxPct
          : DEFAULT_REPORT_TARGETS.foodCostMaxPct,
      laborCostMaxPct:
        typeof obj.laborCostMaxPct === 'number' &&
        Number.isFinite(obj.laborCostMaxPct) &&
        obj.laborCostMaxPct > 0 &&
        obj.laborCostMaxPct <= 100
          ? obj.laborCostMaxPct
          : DEFAULT_REPORT_TARGETS.laborCostMaxPct,
    };
  } catch {
    return DEFAULT_REPORT_TARGETS;
  }
}

export function saveReportTargets(targets: ReportTargets): void {
  try {
    window.localStorage.setItem(TARGETS_STORAGE_KEY, JSON.stringify(targets));
  } catch {
    // ignore storage quota / private mode
  }
}

export interface PersistedReportFilters {
  preset: DatePreset;
  from: string;
  to: string;
  branchId: string;
  compareMode: CompareMode;
}

export function loadSavedReportFilters(): Partial<PersistedReportFilters> | null {
  try {
    const raw = window.localStorage.getItem(FILTERS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    const obj = parsed as Record<string, unknown>;
    const out: Partial<PersistedReportFilters> = {};
    if (
      obj.preset === 'today' ||
      obj.preset === '7d' ||
      obj.preset === '30d' ||
      obj.preset === 'month' ||
      obj.preset === 'custom'
    ) {
      out.preset = obj.preset;
    }
    if (typeof obj.from === 'string' && isValidIsoDate(obj.from)) {
      out.from = obj.from;
    }
    if (typeof obj.to === 'string' && isValidIsoDate(obj.to)) {
      out.to = obj.to;
    }
    if (typeof obj.branchId === 'string' && (obj.branchId === '' || isValidUuid(obj.branchId))) {
      out.branchId = obj.branchId;
    }
    if (obj.compareMode === 'auto' || obj.compareMode === 'prev' || obj.compareMode === 'none') {
      out.compareMode = obj.compareMode;
    }
    return out;
  } catch {
    return null;
  }
}

export function saveReportFilters(filters: PersistedReportFilters): void {
  try {
    window.localStorage.setItem(FILTERS_STORAGE_KEY, JSON.stringify(filters));
  } catch {
    // ignore
  }
}
