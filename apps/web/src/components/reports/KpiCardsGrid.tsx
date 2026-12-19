import { memo } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, CheckCircle2, Info, Target } from 'lucide-react';
import {
  formatCompactVnd,
  formatDeltaPct,
  formatFullVnd,
  formatPctVN,
  type DashboardComputedMetrics,
  type ReportTargets,
  type StoreStatusResult,
} from '../../features/reports/report-metrics';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';

export interface KpiCardsGridProps {
  metrics: DashboardComputedMetrics;
  storeStatus: StoreStatusResult;
  compareLabel: string | null;
  targets: ReportTargets;
  isAdmin: boolean;
  onOpenTargets: () => void;
}

function MiniSparkline({ values, label }: { values: number[]; label: string }) {
  if (values.length < 2) return null;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = Math.max(max - min, 1);
  const w = 120;
  const h = 28;
  const pad = 3;
  const pts = values.map((v, i) => {
    const x = pad + (i / (values.length - 1)) * (w - pad * 2);
    const y = h - pad - ((v - min) / span) * (h - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const lastPt = pts[pts.length - 1]?.split(',') ?? ['0', '0'];
  const areaPoints = `${pad},${h - pad} ${pts.join(' ')} ${w - pad},${h - pad}`;

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${w} ${h}`}
      className="h-7 w-full overflow-visible"
    >
      <polygon points={areaPoints} fill="var(--chart-primary-soft)" />
      <polyline
        fill="none"
        stroke="var(--chart-primary)"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts.join(' ')}
      />
      <circle cx={lastPt[0]} cy={lastPt[1]} r="2.5" fill="var(--chart-primary)" />
    </svg>
  );
}

function DeltaBadge({
  current,
  previous,
  compareLabel,
  invertGood = false,
}: {
  current: number | null;
  previous: number | null;
  compareLabel: string | null;
  invertGood?: boolean;
}) {
  if (!compareLabel) {
    return <span className="text-xs text-muted-foreground">Không bật so sánh</span>;
  }
  const delta = formatDeltaPct(current, previous);
  if (delta.direction === 'none') {
    return <span className="text-xs text-muted-foreground">Chưa có kỳ so sánh ({compareLabel})</span>;
  }
  const isGood = invertGood ? delta.direction === 'down' : delta.direction === 'up';
  const isBad = invertGood ? delta.direction === 'up' : delta.direction === 'down';
  const toneClass =
    delta.direction === 'flat'
      ? 'text-muted-foreground'
      : isGood
        ? 'text-[var(--status-ok)]'
        : isBad
          ? 'text-[var(--status-critical)]'
          : 'text-muted-foreground';

  return (
    <p className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-xs">
      <span className={`font-semibold ${toneClass}`}>{delta.text}</span>
      <span className="text-muted-foreground">{compareLabel}</span>
    </p>
  );
}

export const KpiCardsGrid = memo(function KpiCardsGrid({
  metrics,
  storeStatus,
  compareLabel,
  targets,
  isAdmin,
  onOpenTargets,
}: KpiCardsGridProps) {
  const { targetProgress, foodCostOver, laborCostOver } = storeStatus;
  const periodTargetVnd = targetProgress.periodTargetVnd;
  const targetPct = targetProgress.actualPct;

  return (
    <section
      aria-label="Chỉ số hiệu quả chính"
      className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
    >
      {/* KPI 1: Doanh thu + thanh xếp chồng Tiền mặt / VietQR + mục tiêu + sparkline */}
      <Card className="border-border/70">
        <CardHeader className="pb-1.5">
          <CardTitle className="text-xs font-medium text-muted-foreground">
            Doanh thu
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2.5">
          <div>
            <p className="whitespace-nowrap text-[clamp(1rem,1.25vw,1.375rem)] font-bold tracking-tight tabular-nums text-foreground">
              {formatFullVnd(metrics.revenueVnd)}
            </p>
            <div className="mt-1">
              <DeltaBadge
                current={metrics.comparableRevenueVnd}
                previous={metrics.compareRevenueVnd}
                compareLabel={compareLabel}
              />
            </div>
          </div>

          {/* Stacked percentage bar: Tiền mặt vs VietQR (+ Khác nếu có) */}
          <div className="space-y-1">
            <div
              role="img"
              aria-label={
                metrics.otherVnd > 0
                  ? `Thanh toán: Tiền mặt ${metrics.cashPct}%, VietQR ${metrics.vietqrPct}%, Khác ${metrics.otherPct}%`
                  : `Thanh toán: Tiền mặt ${metrics.cashPct}%, VietQR ${metrics.vietqrPct}%`
              }
              className="flex h-2 w-full overflow-hidden rounded-full bg-muted"
            >
              {metrics.revenueVnd > 0 ? (
                <>
                  <div
                    style={{ width: `${metrics.cashPct}%`, backgroundColor: 'var(--chart-cash)' }}
                    className="h-full"
                    title={`Tiền mặt: ${formatFullVnd(metrics.cashVnd)} (${metrics.cashPct}%)`}
                  />
                  <div
                    style={{ width: `${metrics.vietqrPct}%`, backgroundColor: 'var(--chart-vietqr)' }}
                    className="h-full border-l border-card"
                    title={`VietQR: ${formatFullVnd(metrics.vietqrVnd)} (${metrics.vietqrPct}%)`}
                  />
                  {metrics.otherVnd > 0 ? (
                    <div
                      style={{ width: `${metrics.otherPct}%`, backgroundColor: 'var(--chart-compare)' }}
                      className="h-full border-l border-card"
                      title={`Khác: ${formatFullVnd(metrics.otherVnd)} (${metrics.otherPct}%)`}
                    />
                  ) : null}
                </>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: 'var(--chart-cash)' }}
                  aria-hidden="true"
                />
                Tiền mặt {metrics.cashPct}% ({formatCompactVnd(metrics.cashVnd)})
              </span>
              <span className="inline-flex items-center gap-1">
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: 'var(--chart-vietqr)' }}
                  aria-hidden="true"
                />
                VietQR {metrics.vietqrPct}% ({formatCompactVnd(metrics.vietqrVnd)})
              </span>
              {metrics.otherVnd > 0 ? (
                <span className="inline-flex items-center gap-1">
                  <span
                    className="inline-block h-2 w-2 rounded-full"
                    style={{ backgroundColor: 'var(--chart-compare)' }}
                    aria-hidden="true"
                  />
                  Khác {metrics.otherPct}% ({formatCompactVnd(metrics.otherVnd)})
                </span>
              ) : null}
            </div>
          </div>

          {/* Target progress or prompt (single source of truth via targetProgress) */}
          {periodTargetVnd !== null && targetPct !== null ? (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-muted-foreground">
                  Mục tiêu {formatCompactVnd(periodTargetVnd)}
                </span>
                <span
                  className={`font-semibold whitespace-nowrap ${
                    targetProgress.status === 'met'
                      ? 'text-[var(--status-ok)]'
                      : targetProgress.shouldWarn
                        ? 'text-[var(--status-warn)]'
                        : 'text-foreground'
                  }`}
                >
                  {targetProgress.status === 'met'
                    ? `✓ ${targetPct}%`
                    : targetProgress.shouldWarn
                      ? `⚠ ${targetPct}%`
                      : `${targetPct}%`}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${targetProgress.barWidthPct}%`,
                    backgroundColor:
                      targetProgress.status === 'met' ? 'var(--status-ok)' : 'var(--chart-primary)',
                  }}
                />
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenTargets}
              className="inline-flex items-start gap-1.5 text-left text-xs font-medium text-[var(--chart-primary)] hover:underline"
            >
              <Target className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Đặt mục tiêu doanh thu để theo dõi tiến độ</span>
            </button>
          )}

          <MiniSparkline values={metrics.revenueSparkline} label="Xu hướng doanh thu gần đây" />
        </CardContent>
      </Card>

      {/* KPI 2: Số đơn & AOV */}
      <Card className="border-border/70">
        <CardHeader className="pb-1.5">
          <CardTitle className="text-xs font-medium text-muted-foreground">
            Số đơn & Giá trị đơn TB (AOV)
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2.5">
          <div>
            <p className="whitespace-nowrap text-[clamp(1rem,1.25vw,1.375rem)] font-bold tracking-tight tabular-nums text-foreground">
              {metrics.orderCount.toLocaleString('vi-VN')} đơn
            </p>
            <div className="mt-1">
              <DeltaBadge
                current={metrics.comparableOrderCount}
                previous={metrics.compareOrderCount}
                compareLabel={compareLabel}
              />
            </div>
          </div>

          <div className="rounded-lg bg-muted/50 px-2.5 py-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <span className="text-muted-foreground">Giá trị đơn TB</span>
              <span className="whitespace-nowrap font-semibold tabular-nums text-foreground">
                {formatFullVnd(metrics.aovVnd)}
              </span>
            </div>
            {metrics.compareAovVnd !== null ? (
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                Kỳ mốc: {formatFullVnd(metrics.compareAovVnd)}
              </p>
            ) : null}
          </div>

          <MiniSparkline values={metrics.orderSparkline} label="Xu hướng số đơn gần đây" />
        </CardContent>
      </Card>

      {/* KPI 3: Lợi nhuận gộp & Food cost % */}
      <Card className="border-border/70">
        <CardHeader className="pb-1.5">
          <CardTitle className="text-xs font-medium text-muted-foreground">
            Biên LN gộp & Food cost
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2.5">
          <div>
            <p className="text-2xl font-bold tracking-tight text-foreground">
              {metrics.grossMarginPct !== null
                ? formatPctVN(metrics.grossMarginPct, 1)
                : '—'}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              LN gộp: <strong className="text-foreground">{formatCompactVnd(metrics.grossProfitVnd)}</strong> · Giá vốn:{' '}
              {formatCompactVnd(metrics.cogsVnd)}
            </p>
          </div>

          <div
            className={`flex flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-lg border px-2.5 py-2 text-xs ${
              metrics.foodCostPct === null
                ? 'border-border bg-muted/40 text-muted-foreground'
                : foodCostOver
                  ? 'border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn)]'
                  : 'border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok)]'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 font-medium">
              {metrics.foodCostPct === null ? (
                <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : foodCostOver ? (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              Food cost:{' '}
              {metrics.foodCostPct !== null
                ? formatPctVN(metrics.foodCostPct, 1)
                : 'Chưa có'}
            </span>
            <span className="text-[11px] opacity-90">Ngưỡng ≤ {targets.foodCostMaxPct}%</span>
          </div>

          {storeStatus.openShortagesCount > 0 ? (
            <p
              data-testid="food-cost-shortage-note"
              className="rounded-md border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-2 py-1.5 text-[11px] text-[var(--status-warn)]"
            >
              Lưu ý: còn {storeStatus.openShortagesCount} mục thiếu hụt tồn kho mở — giá vốn có thể
              thấp hơn thực tế cho tới khi đối chiếu kho.
            </p>
          ) : null}

          {metrics.compareFoodCostPct !== null && metrics.foodCostPct !== null ? (
            <p className="text-[11px] text-muted-foreground">
              Kỳ mốc: Food cost {formatPctVN(metrics.compareFoodCostPct, 1)}
            </p>
          ) : null}

          <Link
            to="/manager/menu"
            className="inline-block text-xs font-medium text-[var(--chart-primary)] hover:underline"
          >
            Kiểm tra thực đơn & định lượng →
          </Link>
        </CardContent>
      </Card>

      {/* KPI 4: Chi phí nhân công % */}
      <Card className="border-border/70">
        <CardHeader className="pb-1.5">
          <CardTitle className="text-xs font-medium text-muted-foreground">
            Chi phí nhân công %
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2.5">
          {!metrics.hasApprovedLabor ? (
            <div className="space-y-2 py-1">
              <div className="inline-flex items-center gap-1.5 rounded-md bg-muted/60 px-2.5 py-1.5 text-sm font-medium text-muted-foreground">
                <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Chưa chốt lương kỳ này</span>
              </div>
              <p className="text-xs text-muted-foreground">
                Chỉ số hiển thị sau khi duyệt hoặc khóa bảng lương kỳ tương ứng.
              </p>
              {isAdmin ? (
                <Link
                  to="/admin/payroll"
                  className="inline-block text-xs font-medium text-[var(--chart-primary)] hover:underline"
                >
                  Đi tới bảng lương →
                </Link>
              ) : null}
            </div>
          ) : (
            <>
              <div>
                <p className="text-2xl font-bold tracking-tight text-foreground">
                  {metrics.laborCostPct !== null
                    ? formatPctVN(metrics.laborCostPct, 1)
                    : '—'}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {metrics.laborPeriodLabel}
                  {metrics.laborCostVnd !== null ? ` · ${formatCompactVnd(metrics.laborCostVnd)}` : ''}
                </p>
              </div>

              <div
                className={`flex flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-lg border px-2.5 py-2 text-xs ${
                  laborCostOver
                    ? 'border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn)]'
                    : 'border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok)]'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 font-medium">
                  {laborCostOver ? (
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  )}
                  {laborCostOver ? 'Vượt ngưỡng' : 'Trong ngưỡng'}
                </span>
                <span className="text-[11px] opacity-90">Ngưỡng ≤ {targets.laborCostMaxPct}%</span>
              </div>

              {isAdmin ? (
                <Link
                  to="/admin/payroll"
                  className="inline-block text-xs font-medium text-[var(--chart-primary)] hover:underline"
                >
                  Chi tiết bảng lương →
                </Link>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>
    </section>
  );
});
