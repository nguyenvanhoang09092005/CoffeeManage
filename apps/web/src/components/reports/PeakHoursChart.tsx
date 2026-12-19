import { memo, useState } from 'react';
import { Link } from 'react-router';
import { BarChart3, CalendarClock, Table2 } from 'lucide-react';
import {
  formatCompactVnd,
  formatFullVnd,
  type HourlyDensityPoint,
} from '../../features/reports/report-metrics';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';

export interface PeakHoursChartProps {
  points: HourlyDensityPoint[];
  avgRevenueVnd: number;
  conclusion: string;
  subtitle: string;
}

export default memo(function PeakHoursChart({
  points,
  avgRevenueVnd,
  conclusion,
  subtitle,
}: PeakHoursChartProps) {
  const [viewMode, setViewMode] = useState<'chart' | 'table'>('chart');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (points.length === 0) {
    return (
      <Card className="border-border/70">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Khung giờ cao điểm</CardTitle>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </CardHeader>
        <CardContent className="py-8 text-center text-sm text-muted-foreground">
          Chưa có dữ liệu đơn hàng theo giờ trong khoảng thời gian này.
        </CardContent>
      </Card>
    );
  }

  const maxRev = Math.max(...points.map((p) => p.revenueVnd), 1);
  const peakIdx = points.reduce(
    (best, p, idx) => (p.revenueVnd > (points[best]?.revenueVnd ?? -1) ? idx : best),
    0,
  );
  const active = hoveredIdx !== null ? points[hoveredIdx] : null;

  const width = 520;
  const height = 210;
  const padLeft = 44;
  const padRight = 12;
  const padTop = 22;
  const padBottom = 28;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;
  const slotW = innerW / points.length;
  const barW = Math.max(10, Math.min(28, slotW - 4));
  const yMax = Math.ceil((maxRev * 1.15) / 1000) * 1000 || maxRev;
  const yFor = (val: number) => padTop + innerH - (val / yMax) * innerH;
  const yTicks = [0, 0.5, 1].map((t) => Math.round(yMax * t));

  const HEAT_STEPS = [
    'var(--chart-heat-1)',
    'var(--chart-heat-2)',
    'var(--chart-heat-3)',
    'var(--chart-heat-4)',
  ] as const;

  const heatFillFor = (revenueVnd: number, intensity: number): string => {
    if (revenueVnd <= 0) return 'var(--chart-heat-0)';
    if (intensity >= 0.75) return HEAT_STEPS[3];
    if (intensity >= 0.5) return HEAT_STEPS[2];
    if (intensity >= 0.25) return HEAT_STEPS[1];
    return HEAT_STEPS[0];
  };

  return (
    <Card className="border-border/70">
      <CardHeader className="flex flex-col gap-2 pb-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-muted-foreground">Khung giờ cao điểm</p>
          <CardTitle className="mt-0.5 text-base leading-snug">{conclusion}</CardTitle>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {subtitle} · Múi giờ VN (GMT+7)
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 px-2.5 text-xs"
            onClick={() => setViewMode((m) => (m === 'chart' ? 'table' : 'chart'))}
          >
            {viewMode === 'table' ? (
              <>
                <BarChart3 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                Biểu đồ
              </>
            ) : (
              <>
                <Table2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                Xem dạng bảng
              </>
            )}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {viewMode === 'chart' ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
              <div className="flex items-center gap-2">
                <span>Mật độ:</span>
                <span className="inline-flex items-center gap-1">
                  Thấp
                  <span className="inline-flex h-2.5 overflow-hidden rounded-sm">
                    {HEAT_STEPS.map((colorVar) => (
                      <span
                        key={colorVar}
                        className="inline-block h-full w-3.5"
                        style={{ backgroundColor: colorVar }}
                      />
                    ))}
                  </span>
                  Cao
                </span>
              </div>
              {avgRevenueVnd > 0 ? (
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block h-0.5 w-3.5 border-t-2 border-dashed"
                    style={{ borderColor: 'var(--chart-compare)' }}
                    aria-hidden="true"
                  />
                  TB giờ có đơn: {formatCompactVnd(avgRevenueVnd)}
                </span>
              ) : null}
            </div>

            <div
              className="w-full"
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setHoveredIdx(null);
                }
              }}
            >
              <svg
                role="img"
                aria-label={`Khung giờ cao điểm: ${conclusion}`}
                viewBox={`0 0 ${width} ${height}`}
                className="h-40 w-full select-none overflow-visible sm:h-48"
                onMouseLeave={() => setHoveredIdx(null)}
              >
              {yTicks.map((tick) => {
                const y = yFor(tick);
                return (
                  <g key={tick}>
                    <line
                      x1={padLeft}
                      x2={width - padRight}
                      y1={y}
                      y2={y}
                      stroke="var(--chart-grid)"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={padLeft - 6}
                      y={y + 3.5}
                      textAnchor="end"
                      className="fill-muted-foreground text-[10px]"
                    >
                      {formatCompactVnd(tick)}
                    </text>
                  </g>
                );
              })}

              {avgRevenueVnd > 0 && avgRevenueVnd <= yMax ? (
                <line
                  x1={padLeft}
                  x2={width - padRight}
                  y1={yFor(avgRevenueVnd)}
                  y2={yFor(avgRevenueVnd)}
                  stroke="var(--chart-compare)"
                  strokeDasharray="4 3"
                  strokeWidth="1.25"
                />
              ) : null}

              {points.map((p, idx) => {
                const cx = padLeft + idx * slotW + slotW / 2;
                const x = cx - barW / 2;
                const barH = p.revenueVnd > 0 ? Math.max(3, (p.revenueVnd / yMax) * innerH) : 0;
                const y = padTop + innerH - barH;
                const fillColor = heatFillFor(p.revenueVnd, p.intensity);
                const isPeak = idx === peakIdx && p.revenueVnd > 0;
                const isActive = hoveredIdx === idx;
                const showLabel = idx % 2 === 0 || isPeak;

                return (
                  <g key={p.hour}>
                    <rect
                      x={x}
                      y={barH > 0 ? y : padTop + innerH - 2}
                      width={barW}
                      height={barH > 0 ? barH : 2}
                      rx={4}
                      fill={fillColor}
                      stroke={isActive ? 'var(--color-ring)' : 'none'}
                      strokeWidth={isActive ? 2 : 0}
                      tabIndex={0}
                      className="cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--color-ring)]"
                      aria-label={`${p.label}: ${formatFullVnd(p.revenueVnd)}, ${p.orderCount} đơn`}
                      onMouseEnter={() => setHoveredIdx(idx)}
                      onFocus={() => setHoveredIdx(idx)}
                      onBlur={() => setHoveredIdx(null)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.stopPropagation();
                          setHoveredIdx(null);
                        }
                      }}
                    />
                    {isPeak ? (
                      <text
                        x={cx}
                        y={Math.max(12, y - 6)}
                        textAnchor="middle"
                        className="fill-foreground text-[10px] font-semibold"
                      >
                        {formatCompactVnd(p.revenueVnd)}
                      </text>
                    ) : null}
                    {showLabel ? (
                      <text
                        x={cx}
                        y={height - 8}
                        textAnchor="middle"
                        className="fill-muted-foreground text-[10px]"
                      >
                        {p.label}
                      </text>
                    ) : null}
                  </g>
                );
              })}
            </svg>
            </div>

            {active ? (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/50 px-3 py-1.5 text-xs"
              >
                <span className="font-semibold text-foreground">
                  Khung {active.label}–{String((active.hour + 1) % 24).padStart(2, '0')}h
                </span>
                <span>
                  <strong>{formatFullVnd(active.revenueVnd)}</strong> · {active.orderCount} đơn
                </span>
              </div>
            ) : null}
          </>
        ) : (
          <div className="max-h-56 overflow-y-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">
                Bảng dữ liệu khung giờ cao điểm: {conclusion} ({subtitle})
              </caption>
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-1.5 pr-2">Khung giờ</th>
                  <th scope="col" className="py-1.5 pr-2 text-right">Số đơn</th>
                  <th scope="col" className="py-1.5 text-right">Doanh thu</th>
                </tr>
              </thead>
              <tbody>
                {[...points]
                  .filter((p) => p.revenueVnd > 0 || p.orderCount > 0)
                  .sort((a, b) => b.revenueVnd - a.revenueVnd)
                  .map((p) => (
                    <tr key={p.hour} className="border-b border-border/60 last:border-0">
                      <td className="py-1.5 pr-2 font-medium">
                        {p.label}–{String((p.hour + 1) % 24).padStart(2, '0')}h
                      </td>
                      <td className="py-1.5 pr-2 text-right">{p.orderCount}</td>
                      <td className="py-1.5 text-right font-medium">
                        {formatFullVnd(p.revenueVnd)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex justify-end pt-1">
          <Link
            to="/manager/schedule"
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--chart-primary)] hover:underline"
          >
            <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            Điều chỉnh xếp ca theo giờ cao điểm →
          </Link>
        </div>
      </CardContent>
    </Card>
  );
});
