import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Download, Moon, Sun, Target } from 'lucide-react';
import { useAuth } from '../auth/auth-context';
import { useRealtimeManager, useRealtimeTables } from '../realtime/RealtimeProvider';
import { KpiCardsGrid } from '../components/reports/KpiCardsGrid';
import { StatusBanner } from '../components/reports/StatusBanner';
import { TargetsDialog } from '../components/reports/TargetsDialog';
import { WidgetErrorBoundary } from '../components/reports/WidgetErrorBoundary';
import {
  ActionListSkeleton,
  ChartCardSkeleton,
  KpiGridSkeleton,
  StatusBannerSkeleton,
} from '../components/reports/WidgetSkeletons';
import { Button } from '../components/ui/button';
import { Input } from '../components/ui/input';
import { useInventory } from '../features/inventory/inventory-context';
import {
  classifyReportError,
  computeComparisonRange,
  computeDashboardMetrics,
  computeDatePresetRange,
  computeStoreStatus,
  diffDaysInclusive,
  EMPTY_INVENTORY_ALERTS,
  fetchInventoryAlertsCached,
  formatShortDateVN,
  formatTimeVN,
  getTargetProgress,
  getVietnamNowParts,
  isValidIsoDate,
  isValidUuid,
  loadReportTargets,
  loadSavedReportFilters,
  REPORT_STATUS_THRESHOLDS,
  saveReportFilters,
  saveReportTargets,
  type ClassifiedReportError,
  type CompareMode,
  type DatePreset,
  type InventoryAlertsData,
  type ReportTargets,
} from '../features/reports/report-metrics';
import { useReports } from '../features/reports/reports-context';
import { ReportApiError, type BranchOption, type ReportDashboardData } from '../features/reports/types';

const RevenueTrendChart = lazy(() => import('../components/reports/RevenueTrendChart'));
const PeakHoursChart = lazy(() => import('../components/reports/PeakHoursChart'));
const TopItemsRankingChart = lazy(() => import('../components/reports/TopItemsRankingChart'));
const ActionRequiredList = lazy(() => import('../components/reports/ActionRequiredList'));

const PRESET_OPTIONS: Array<{ value: DatePreset; label: string }> = [
  { value: 'today', label: 'Hôm nay' },
  { value: '7d', label: '7 ngày' },
  { value: '30d', label: '30 ngày' },
  { value: 'month', label: 'Tháng này' },
  { value: 'custom', label: 'Tùy chọn' },
];

const THEME_STORAGE_KEY = 'coffeemanage.theme.v1';

function parsePreset(raw: string | null): DatePreset | null {
  if (raw === 'today' || raw === '7d' || raw === '30d' || raw === 'month' || raw === 'custom') {
    return raw;
  }
  return null;
}

function parseCompare(raw: string | null): CompareMode | null {
  if (raw === 'auto' || raw === 'prev' || raw === 'none') return raw;
  return null;
}

function validateDateRange(rawFrom: string, rawTo: string): string | null {
  if (!isValidIsoDate(rawFrom) || !isValidIsoDate(rawTo)) {
    return 'Vui lòng chọn ngày hợp lệ (định dạng YYYY-MM-DD).';
  }
  if (rawFrom > rawTo) {
    return 'Ngày bắt đầu không được lớn hơn ngày kết thúc.';
  }
  if (diffDaysInclusive(rawFrom, rawTo) > REPORT_STATUS_THRESHOLDS.maxCustomRangeDays) {
    return `Khoảng thời gian tối đa là ${REPORT_STATUS_THRESHOLDS.maxCustomRangeDays} ngày.`;
  }
  return null;
}

function resolveSafeDateRange(
  rawFrom: string | null | undefined,
  rawTo: string | null | undefined,
  fallback: { from: string; to: string },
): { from: string; to: string } {
  if (!isValidIsoDate(rawFrom) || !isValidIsoDate(rawTo)) {
    return fallback;
  }
  if (validateDateRange(rawFrom, rawTo) !== null) {
    return fallback;
  }
  return { from: rawFrom, to: rawTo };
}

export default function ReportsDashboardPage() {
  const { state } = useAuth();
  const reportsClient = useReports();
  const { client: inventoryClient } = useInventory();
  const [searchParams, setSearchParams] = useSearchParams();

  const profile = state.status === 'authenticated' ? state.profile : null;
  const profileId = profile?.id ?? null;
  const isAdmin = profile?.role === 'admin';
  const canViewInventory = profile?.role === 'admin' || profile?.role === 'manager';

  // Resolve initial filters: URL query > localStorage > default (7d)
  const initialFilters = useMemo(() => {
    const saved = loadSavedReportFilters();
    const urlPreset = parsePreset(searchParams.get('preset'));
    const savedPreset = parsePreset(saved?.preset ?? null);
    const preset: DatePreset = urlPreset ?? savedPreset ?? '7d';
    const defaultRange =
      preset === 'custom'
        ? computeDatePresetRange('30d')
        : computeDatePresetRange(preset);

    const { from, to } =
      preset === 'custom'
        ? resolveSafeDateRange(
            searchParams.get('from') || saved?.from,
            searchParams.get('to') || saved?.to,
            defaultRange,
          )
        : defaultRange;

    const rawBranch = searchParams.get('branch') ?? saved?.branchId ?? '';
    const branchId = isValidUuid(rawBranch) ? rawBranch : '';

    const compareMode: CompareMode =
      parseCompare(searchParams.get('compare')) ??
      parseCompare(saved?.compareMode ?? null) ??
      'auto';

    return { preset, from, to, branchId, compareMode };
    // Only run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [preset, setPreset] = useState<DatePreset>(initialFilters.preset);
  const [from, setFrom] = useState(initialFilters.from);
  const [to, setTo] = useState(initialFilters.to);
  const [selectedBranchId, setSelectedBranchId] = useState(initialFilters.branchId);
  const [compareMode, setCompareMode] = useState<CompareMode>(initialFilters.compareMode);
  const [nowTick, setNowTick] = useState<Date>(() => new Date());

  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [data, setData] = useState<ReportDashboardData | null>(null);
  const [compareData, setCompareData] = useState<ReportDashboardData | null>(null);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [inventoryAlerts, setInventoryAlerts] = useState<InventoryAlertsData>(EMPTY_INVENTORY_ALERTS);
  const [inventoryError, setInventoryError] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [summaryError, setSummaryError] = useState<ClassifiedReportError | null>(null);
  const [lastSuccessIso, setLastSuccessIso] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [staleError, setStaleError] = useState(false);

  const [targets, setTargets] = useState<ReportTargets>(() => loadReportTargets());
  const [showTargets, setShowTargets] = useState(false);

  const hasDataRef = useRef(false);
  const mountedRef = useRef(true);
  const summaryReqIdRef = useRef(0);
  const inventoryReqIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (savedTheme === 'dark') return true;
      if (savedTheme === 'light') return false;
      return document.documentElement.classList.contains('dark');
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [isDark]);

  const safeSelectedBranchId = isValidUuid(selectedBranchId) ? selectedBranchId : '';
  const effectiveBranchId = isAdmin ? safeSelectedBranchId || null : (profile?.branchId ?? null);
  const dateRangeError = useMemo(() => validateDateRange(from, to), [from, to]);

  // Sync valid filters to URL query and localStorage
  useEffect(() => {
    if (dateRangeError !== null) return;
    const nextParams = new URLSearchParams();
    nextParams.set('preset', preset);
    nextParams.set('from', from);
    nextParams.set('to', to);
    nextParams.set('compare', compareMode);
    if (isAdmin && safeSelectedBranchId) {
      nextParams.set('branch', safeSelectedBranchId);
    }
    setSearchParams(nextParams, { replace: true });
    saveReportFilters({
      preset,
      from,
      to,
      branchId: safeSelectedBranchId,
      compareMode,
    });
  }, [preset, from, to, compareMode, isAdmin, safeSelectedBranchId, dateRangeError, setSearchParams]);

  // Load branches for admin and reconcile invalid branch IDs from URL/storage
  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    void reportsClient.listBranches().then((items) => {
      if (!active) return;
      setBranches(items);
      setSelectedBranchId((current) => {
        if (!current) return '';
        return items.some((b) => b.id === current) ? current : '';
      });
    });
    return () => {
      active = false;
    };
  }, [isAdmin, reportsClient]);

  const comparisonMeta = useMemo(
    () =>
      dateRangeError === null
        ? computeComparisonRange(preset, from, to, compareMode, nowTick)
        : null,
    [preset, from, to, compareMode, nowTick, dateRangeError],
  );

  const compareFrom = comparisonMeta?.from ?? null;
  const compareTo = comparisonMeta?.to ?? null;

  const formatSubRequestError = useCallback((err: unknown): string => {
    const classified = classifyReportError(err);
    if (classified.kind !== 'unknown') return classified.message;
    if (err instanceof Error && /[\u0080-\uFFFF]/.test(err.message)) {
      return err.message;
    }
    return classified.message;
  }, []);

  const loadSummary = useCallback(
    async (silent = false) => {
      if (!profileId || dateRangeError !== null) return;
      const reqId = ++summaryReqIdRef.current;

      if (!silent) {
        setLoading(true);
        setSummaryError(null);
      }
      try {
        const currentPromise = reportsClient.getSummary({
          from,
          to,
          branchId: effectiveBranchId,
        });
        const comparePromise: Promise<{ data: ReportDashboardData | null; error: string | null }> =
          compareFrom && compareTo
            ? reportsClient
                .getSummary({
                  from: compareFrom,
                  to: compareTo,
                  branchId: effectiveBranchId,
                })
                .then((res) => ({ data: res, error: null }))
                .catch((err) => ({
                  data: null,
                  error: formatSubRequestError(err),
                }))
            : Promise.resolve({ data: null, error: null });

        const [currentRes, compareOutcome] = await Promise.all([currentPromise, comparePromise]);
        if (!mountedRef.current || reqId !== summaryReqIdRef.current) return;

        hasDataRef.current = true;
        setData(currentRes);
        setLastSuccessIso(currentRes.lastRefreshedAt ?? new Date().toISOString());
        setCompareData(compareOutcome.data);
        setCompareError(compareOutcome.error);
        setStaleError(false);
        setSummaryError(null);
      } catch (err) {
        if (!mountedRef.current || reqId !== summaryReqIdRef.current) return;
        setSummaryError(classifyReportError(err));
        if (hasDataRef.current) setStaleError(true);
      } finally {
        if (mountedRef.current && reqId === summaryReqIdRef.current && !silent) {
          setLoading(false);
        }
      }
    },
    [
      compareFrom,
      compareTo,
      dateRangeError,
      effectiveBranchId,
      formatSubRequestError,
      from,
      profileId,
      reportsClient,
      to,
    ],
  );

  const retryCompareOnly = useCallback(async () => {
    if (!profileId || !compareFrom || !compareTo) return;
    const reqId = summaryReqIdRef.current;
    try {
      const res = await reportsClient.getSummary({
        from: compareFrom,
        to: compareTo,
        branchId: effectiveBranchId,
      });
      if (!mountedRef.current || reqId !== summaryReqIdRef.current) return;
      setCompareData(res);
      setCompareError(null);
    } catch (err) {
      if (!mountedRef.current || reqId !== summaryReqIdRef.current) return;
      setCompareError(formatSubRequestError(err));
    }
  }, [compareFrom, compareTo, effectiveBranchId, formatSubRequestError, profileId, reportsClient]);

  const loadInventoryAlerts = useCallback(
    async (forceRefresh = false) => {
      if (!profileId || !canViewInventory) {
        setInventoryAlerts(EMPTY_INVENTORY_ALERTS);
        setInventoryError(null);
        return;
      }
      const reqId = ++inventoryReqIdRef.current;
      try {
        const alerts = await fetchInventoryAlertsCached(
          inventoryClient,
          effectiveBranchId,
          profileId,
          forceRefresh,
        );
        if (!mountedRef.current || reqId !== inventoryReqIdRef.current) return;
        setInventoryAlerts(alerts);
        setInventoryError(null);
      } catch (err) {
        if (!mountedRef.current || reqId !== inventoryReqIdRef.current) return;
        setInventoryError(
          err instanceof Error ? err.message : 'Không thể kiểm tra cảnh báo kho.',
        );
      }
    },
    [canViewInventory, effectiveBranchId, inventoryClient, profileId],
  );

  useEffect(() => {
    void loadSummary(false);
  }, [loadSummary]);

  useEffect(() => {
    void loadInventoryAlerts(false);
  }, [loadInventoryAlerts]);

  const syncTodayClock = useCallback((): boolean => {
    const now = new Date();
    setNowTick(now);
    if (preset === 'today') {
      const todayVN = getVietnamNowParts(now).dateStr;
      if (from !== todayVN || to !== todayVN) {
        setFrom(todayVN);
        setTo(todayVN);
        return true;
      }
    }
    return false;
  }, [from, preset, to]);

  const loadSummaryRef = useRef(loadSummary);
  loadSummaryRef.current = loadSummary;
  const syncTodayClockRef = useRef(syncTodayClock);
  syncTodayClockRef.current = syncTodayClock;

  const realtimeManager = useRealtimeManager();
  const rtRefreshInFlightRef = useRef(false);

  // Realtime-driven dashboard refresh: replaces blind 60s polling when RealtimeManager is active.
  const syncDashboard = () => {
    if (!syncTodayClockRef.current()) void loadSummaryRef.current(true);
    void loadInventoryAlerts(true);
  };
  useRealtimeTables('admin', ['report_refresh_log'], syncDashboard);
  useRealtimeTables(
    'ops',
    ['orders', 'cash_shifts', 'stock_shortages'],
    (events) => {
      if (events.every(e => e.table === 'orders' && e.orderStatus && !e.affectsReports)) return;
      const paidChanged = events.some(e => e.affectsReports);
      if (preset !== 'today' || !paidChanged) { syncDashboard(); return; }
      if (rtRefreshInFlightRef.current) return;
      rtRefreshInFlightRef.current = true;
      void reportsClient.refreshReports({ fastOnly: true }).catch(() => undefined).finally(() => {
        rtRefreshInFlightRef.current = false;
        syncDashboard();
      });
    },
    Boolean(state.profile?.branchId),
  );

  // Sync date rollover on visibility return; only fall back to 60s interval when Realtime is unavailable
  useEffect(() => {
    if (preset !== 'today') return;
    let timerId: number | null = null;

    const triggerSync = () => {
      const dateRolledOver = syncTodayClockRef.current();
      if (!dateRolledOver) {
        void loadSummaryRef.current(true);
      }
    };

    const startFallbackPoll = () => {
      if (realtimeManager || timerId !== null || document.hidden) return;
      timerId = window.setInterval(() => {
        if (!document.hidden) {
          triggerSync();
        }
      }, 60_000);
    };

    const stopFallbackPoll = () => {
      if (timerId !== null) {
        window.clearInterval(timerId);
        timerId = null;
      }
    };

    const handleVisibility = () => {
      if (document.hidden) {
        stopFallbackPoll();
      } else {
        triggerSync();
        startFallbackPoll();
      }
    };

    startFallbackPoll();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      stopFallbackPoll();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [preset, realtimeManager]);

  const handlePresetChange = useCallback((next: DatePreset) => {
    setPreset(next);
    if (next !== 'custom') {
      const now = new Date();
      setNowTick(now);
      const range = computeDatePresetRange(next, now);
      setFrom(range.from);
      setTo(range.to);
    }
  }, []);

  const handleChangePreset7d = useCallback(() => {
    handlePresetChange('7d');
  }, [handlePresetChange]);

  const handleRefresh = useCallback(async () => {
    setBusy(true);
    setStatusMessage(null);
    try {
      const res = await reportsClient.refreshReports();
      const dateRolledOver = syncTodayClockRef.current();
      setStatusMessage(`Đã làm mới báo cáo (${res.durationMs} ms).`);
      if (dateRolledOver) {
        await loadInventoryAlerts(true);
      } else {
        await Promise.all([loadSummaryRef.current(false), loadInventoryAlerts(true)]);
      }
    } catch (err) {
      const classified = classifyReportError(err);
      setStatusMessage(classified.message);
      if (hasDataRef.current) {
        setStaleError(true);
        setSummaryError(classified);
      }
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }, [loadInventoryAlerts, reportsClient]);

  const handleExport = useCallback(
    async (format: 'csv' | 'xlsx') => {
      if (dateRangeError !== null) return;
      setBusy(true);
      setStatusMessage(null);
      try {
        await reportsClient.exportReport({
          format,
          from,
          to,
          branchId: effectiveBranchId,
        });
        setStatusMessage(`Đã xuất tệp ${format.toUpperCase()} thành công.`);
      } catch (err) {
        if (err instanceof ReportApiError && err.code === 'MFA_REQUIRED') {
          setStatusMessage('Cần xác thực 2 bước (MFA aal2) để xuất báo cáo.');
        } else {
          setStatusMessage(classifyReportError(err).message);
        }
      } finally {
        if (mountedRef.current) setBusy(false);
      }
    },
    [dateRangeError, effectiveBranchId, from, reportsClient, to],
  );

  const handleSaveTargets = useCallback((next: ReportTargets) => {
    setTargets(next);
    saveReportTargets(next);
  }, []);

  const handleOpenTargets = useCallback(() => {
    setShowTargets(true);
  }, []);

  const handleCloseTargets = useCallback(() => {
    setShowTargets(false);
  }, []);

  const handleRetryInventory = useCallback(() => {
    void loadInventoryAlerts(true);
  }, [loadInventoryAlerts]);

  const handleStatusRefresh = useCallback(() => {
    void handleRefresh();
  }, [handleRefresh]);

  const handleRetrySummary = useCallback(() => {
    void loadSummary(false);
  }, [loadSummary]);

  const metrics = useMemo(
    () => (data ? computeDashboardMetrics(data, compareData, comparisonMeta) : null),
    [data, compareData, comparisonMeta],
  );

  const storeStatus = useMemo(() => {
    if (!metrics) return null;
    const effectiveFrom = isValidIsoDate(from) ? from : (data?.filters.from ?? from);
    const effectiveTo = isValidIsoDate(to) ? to : (data?.filters.to ?? to);
    const targetProgress = getTargetProgress({
      revenueVnd: metrics.revenueVnd,
      dailyRevenueTargetVnd: targets.dailyRevenueTargetVnd,
      from: effectiveFrom,
      to: effectiveTo,
      now: nowTick,
    });
    return computeStoreStatus({
      revenueVnd: metrics.revenueVnd,
      comparableRevenueVnd: metrics.comparableRevenueVnd,
      compareRevenueVnd: metrics.compareRevenueVnd,
      foodCostPct: metrics.foodCostPct,
      foodCostMaxPct: targets.foodCostMaxPct,
      laborCostPct: metrics.laborCostPct,
      laborCostMaxPct: targets.laborCostMaxPct,
      laborActionTo: isAdmin ? '/admin/payroll' : '/manager/schedule',
      targetProgress,
      hasApprovedLabor: metrics.hasApprovedLabor,
      reconciliationStatus: metrics.reconciliationStatus,
      paymentDiffTotalVnd: metrics.paymentDiffTotalVnd,
      invoiceDiffTotalVnd: metrics.invoiceDiffTotalVnd,
      missingPunchOutCount: metrics.missingOutCount,
      lateCount: metrics.lateCount,
      absVarianceVnd: metrics.absVarianceVnd,
      wasteCostVnd: metrics.wasteCostVnd,
      inventoryAlerts: canViewInventory ? inventoryAlerts : null,
      inventoryFailed: canViewInventory && inventoryError !== null,
      compareFailed: compareError !== null,
      canViewInventory,
    });
  }, [
    canViewInventory,
    compareError,
    data?.filters.from,
    data?.filters.to,
    from,
    inventoryAlerts,
    inventoryError,
    isAdmin,
    metrics,
    nowTick,
    targets,
    to,
  ]);

  const updatedTimeLabel = useMemo(
    () => formatTimeVN(data?.lastRefreshedAt ?? lastSuccessIso),
    [data?.lastRefreshedAt, lastSuccessIso],
  );

  const isStaleDisplay = staleError && data !== null;
  const isFullPageError = summaryError !== null && data === null;

  const periodSubtitle = useMemo(() => {
    const rangeStr =
      from === to
        ? `Ngày ${formatShortDateVN(from)}`
        : `${formatShortDateVN(from)} – ${formatShortDateVN(to)}`;
    return comparisonMeta ? `${rangeStr} · ${comparisonMeta.label}` : rangeStr;
  }, [comparisonMeta, from, to]);

  return (
    <div className="space-y-4">
      {/* Header + compact actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-foreground">
            {isAdmin ? 'Báo cáo tổng hợp toàn hệ thống' : 'Báo cáo vận hành chi nhánh'}
          </h1>
          <p className="text-xs text-muted-foreground">
            Nhìn nhanh tình trạng quán, KPI so mốc và việc cần xử lý ngay.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsDark((d) => !d)}
            aria-label={isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
            className="h-9 px-2.5 text-xs"
          >
            {isDark ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowTargets((s) => !s)}
            className="h-9 px-2.5 text-xs"
          >
            <Target className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Mục tiêu
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy || loading || dateRangeError !== null}
            onClick={() => void handleExport('csv')}
            className="h-9 px-2.5 text-xs"
          >
            <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Xuất CSV
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={busy || loading || dateRangeError !== null}
            onClick={() => void handleExport('xlsx')}
            className="h-9 px-2.5 text-xs"
          >
            <Download className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            Xuất XLSX
          </Button>
        </div>
      </div>

      {/* Single-row Filter Bar */}
      <section
        aria-label="Bộ lọc báo cáo"
        className="flex flex-wrap items-center gap-2 rounded-xl border border-border/70 bg-card p-2.5"
      >
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Chọn kỳ báo cáo">
          {PRESET_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => handlePresetChange(opt.value)}
              className={`min-h-9 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                preset === opt.value
                  ? 'bg-primary text-on-primary'
                  : 'bg-muted/60 text-foreground hover:bg-muted'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {preset === 'custom' ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <Input
              id="report-from"
              aria-label="Từ ngày"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="h-9 w-36 text-xs"
            />
            <span className="text-xs text-muted-foreground">–</span>
            <Input
              id="report-to"
              aria-label="Đến ngày"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="h-9 w-36 text-xs"
            />
          </div>
        ) : null}

        <div className="ml-auto flex w-full flex-wrap items-center gap-2 sm:w-auto">
          {isAdmin ? (
            <select
              id="report-branch"
              aria-label="Chi nhánh"
              className="h-9 w-full max-w-full rounded-lg border border-border bg-background px-2.5 text-xs text-foreground sm:w-auto"
              value={safeSelectedBranchId}
              onChange={(e) => setSelectedBranchId(e.target.value)}
            >
              <option value="">Tất cả chi nhánh</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          ) : null}

          <select
            id="report-compare"
            aria-label="Mốc so sánh"
            className="h-9 w-full max-w-full rounded-lg border border-border bg-background px-2.5 text-xs text-foreground sm:w-auto"
            value={compareMode}
            onChange={(e) => setCompareMode(e.target.value as CompareMode)}
          >
            <option value="auto">So sánh: Tự động (cùng thứ / cùng kỳ)</option>
            <option value="prev">So sánh: Kỳ liền trước (hôm qua / kỳ trước)</option>
            <option value="none">Không so sánh</option>
          </select>
        </div>
      </section>

      {dateRangeError ? (
        <p
          role="alert"
          className="rounded-lg border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3 py-2 text-xs text-[var(--status-warn)]"
        >
          {dateRangeError} Đang giữ dữ liệu trước đó.
        </p>
      ) : null}

      {showTargets ? (
        <TargetsDialog
          targets={targets}
          onSave={handleSaveTargets}
          onClose={handleCloseTargets}
        />
      ) : null}

      {statusMessage ? (
        <p role="status" className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-foreground">
          {statusMessage}
        </p>
      ) : null}

      {compareError && data ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3 py-2 text-xs text-[var(--status-warn)]"
        >
          <span>Không tải được dữ liệu kỳ so sánh: {compareError}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 text-xs"
            onClick={() => void retryCompareOnly()}
          >
            Thử lại
          </Button>
        </div>
      ) : null}

      {/* Main Dashboard Tiers A -> B -> C/D (mobile puts Action Required before Charts) */}
      <div className="flex flex-col gap-5">
        {/* Tier A: Status Banner (always shown on error too, never blank or "Ổn") */}
        <div className="order-1">
          <WidgetErrorBoundary title="dải trạng thái">
            {loading && !storeStatus && !summaryError ? (
              <StatusBannerSkeleton />
            ) : storeStatus || summaryError ? (
              <StatusBanner
                status={storeStatus}
                updatedTimeLabel={updatedTimeLabel}
                staleError={staleError}
                loadError={summaryError}
                hasDisplayedData={data !== null}
                busy={busy || loading}
                onRefresh={handleStatusRefresh}
                onRetry={handleRetrySummary}
              />
            ) : null}
          </WidgetErrorBoundary>
        </div>

        {/* Tier B: 4 KPI Cards */}
        <div
          className={`order-2 transition-opacity ${isStaleDisplay ? 'opacity-60' : ''}`}
          data-stale={isStaleDisplay ? 'true' : undefined}
        >
          <WidgetErrorBoundary title="chỉ số KPI">
            {loading && !metrics ? (
              <KpiGridSkeleton />
            ) : metrics && storeStatus ? (
              <KpiCardsGrid
                metrics={metrics}
                storeStatus={storeStatus}
                compareLabel={comparisonMeta?.label ?? null}
                targets={targets}
                isAdmin={isAdmin}
                onOpenTargets={handleOpenTargets}
              />
            ) : null}
          </WidgetErrorBoundary>
        </div>

        {/* Tier C: Main Insights (placed before Tier D in DOM for logical desktop Tab order; order-4 on mobile) */}
        <div
          data-report-section="charts"
          data-stale={isStaleDisplay ? 'true' : undefined}
          className={`order-4 space-y-4 transition-opacity lg:order-3 ${isStaleDisplay ? 'opacity-60' : ''}`}
        >
          <WidgetErrorBoundary title="biểu đồ xu hướng doanh thu">
            {loading && !metrics ? (
              <ChartCardSkeleton tall />
            ) : metrics ? (
              <Suspense fallback={<ChartCardSkeleton tall />}>
                <RevenueTrendChart
                  points={metrics.trendPoints}
                  conclusion={metrics.trendConclusion}
                  subtitle={periodSubtitle}
                  dailyTargetVnd={targets.dailyRevenueTargetVnd}
                  compareLabel={comparisonMeta?.label ?? null}
                  onChangePreset7d={handleChangePreset7d}
                />
              </Suspense>
            ) : null}
          </WidgetErrorBoundary>

          <div className="grid gap-4 lg:grid-cols-2">
            <WidgetErrorBoundary title="khung giờ cao điểm">
              {loading && !metrics ? (
                <ChartCardSkeleton />
              ) : metrics ? (
                <Suspense fallback={<ChartCardSkeleton />}>
                  <PeakHoursChart
                    points={metrics.hourlyPoints}
                    avgRevenueVnd={metrics.hourlyAvgRevenueVnd}
                    conclusion={metrics.hourlyConclusion}
                    subtitle={periodSubtitle}
                  />
                </Suspense>
              ) : null}
            </WidgetErrorBoundary>

            <WidgetErrorBoundary title="xếp hạng top món">
              {loading && !metrics ? (
                <ChartCardSkeleton />
              ) : metrics ? (
                <Suspense fallback={<ChartCardSkeleton />}>
                  <TopItemsRankingChart
                    topItems={metrics.topItems}
                    topItemsConclusion={metrics.topItemsConclusion}
                    categories={metrics.categories}
                    categoriesConclusion={metrics.categoriesConclusion}
                    subtitle={periodSubtitle}
                  />
                </Suspense>
              ) : null}
            </WidgetErrorBoundary>
          </div>
        </div>

        {/* Tier D: Action Required (order-3 on mobile 375px, order-4 on desktop lg+) */}
        <div
          data-report-section="actions"
          data-stale={isStaleDisplay ? 'true' : undefined}
          className={`order-3 transition-opacity lg:order-4 ${isStaleDisplay ? 'opacity-60' : ''}`}
        >
          <WidgetErrorBoundary title="danh sách cần xử lý ngay">
            {loading && !storeStatus ? (
              <ActionListSkeleton />
            ) : storeStatus ? (
              <Suspense fallback={<ActionListSkeleton />}>
                <ActionRequiredList
                  alerts={storeStatus.alerts}
                  inventoryError={canViewInventory ? inventoryError : null}
                  onRetryInventory={handleRetryInventory}
                />
              </Suspense>
            ) : null}
          </WidgetErrorBoundary>
        </div>
      </div>

      {/* Transparent data availability note (hidden during full-page error state) */}
      {!isFullPageError ? (
        <footer className="rounded-lg border border-border/60 bg-muted/30 px-3.5 py-2.5 text-xs text-muted-foreground">
          <strong>Dữ liệu chưa khả dụng từ API hiện tại:</strong> chiều thứ trong tuần (ma trận giờ × thứ), tỷ lệ đơn hủy/hoàn, và thời gian pha chế trung bình. Mục tiêu doanh thu và ngưỡng cảnh báo được lưu trên thiết bị này.
        </footer>
      ) : null}
    </div>
  );
}
