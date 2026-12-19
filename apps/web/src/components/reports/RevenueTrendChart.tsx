import { memo, useState } from 'react';
import { Link } from 'react-router';
import { BarChart3, Receipt, Table2 } from 'lucide-react';
import {
  formatCompactVnd,
  formatDeltaPct,
  formatFullVnd,
  type DailySeriesPoint,
} from '../../features/reports/report-metrics';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';

export interface RevenueTrendChartProps {
  points: DailySeriesPoint[];
  conclusion: string;
  subtitle: string;
  dailyTargetVnd: number | null;
  compareLabel: string | null;
  onChangePreset7d?: () => void;
}

export default memo(function RevenueTrendChart({
  points,
  conclusion,
  subtitle,
  dailyTargetVnd,
  compareLabel,
  onChangePreset7d,
}: RevenueTrendChartProps) {
  const [viewMode, setViewMode] = useState<'chart' | 'table'>('chart');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const hasCompare = points.some((p) => p.compareRevenueVnd !== null);
  const forceTable = points.length > 0 && points.length < 3;
  const showTable = viewMode === 'table' || forceTable;

  if (points.length === 0) {
    return (
      <Card className="border-border/70">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">{conclusion}</CardTitle>
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </CardHeader>
        <CardContent className="flex flex-col items-center justify-center gap-2 py-8 text-center">
          <p className="text-sm text-muted-foreground">
            Chưa có dữ liệu doanh thu trong khoảng thời gian này.
          </p>
          {onChangePreset7d ? (
            <Button type="button" variant="outline" size="sm" onClick={onChangePreset7d}>
              Xem 7 ngày gần nhất
            </Button>
          ) : null}
        </CardContent>
      </Card>
    );
  }

  // SVG coordinate system
  const width = 760;
  const height = 240;
  const padLeft = 52;
  const padRight = 24;
  const padTop = 22;
  const padBottom = 32;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const maxVal = Math.max(
    ...points.map((p) => Math.max(p.revenueVnd, p.compareRevenueVnd ?? 0)),
    dailyTargetVnd ?? 0,
    1,
  );
  const yMax = Math.ceil((maxVal * 1.12) / 1000) * 1000 || maxVal;
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(yMax * t));

  const xFor = (i: number) =>
    points.length === 1 ? padLeft + innerW / 2 : padLeft + (i / (points.length - 1)) * innerW;
  const yFor = (val: number) => padTop + innerH - (val / yMax) * innerH;

  const currentLine = points.map((p, i) => `${xFor(i).toFixed(1)},${yFor(p.revenueVnd).toFixed(1)}`).join(' ');
  const areaPolygon = `${xFor(0).toFixed(1)},${(padTop + innerH).toFixed(1)} ${currentLine} ${xFor(points.length - 1).toFixed(1)},${(padTop + innerH).toFixed(1)}`;

  const compareLine = hasCompare
    ? points
        .map((p, i) =>
          p.compareRevenueVnd !== null
            ? `${xFor(i).toFixed(1)},${yFor(p.compareRevenueVnd).toFixed(1)}`
            : null,
        )
        .filter(Boolean)
        .join(' ')
    : '';

  const peakIdx = points.reduce(
    (best, p, idx) => (p.revenueVnd > (points[best]?.revenueVnd ?? -1) ? idx : best),
    0,
  );
  const lastIdx = points.length - 1;
  const xLabelStep = Math.max(1, Math.ceil(points.length / 7));
  const activePoint = hoveredIdx !== null ? points[hoveredIdx] : null;
  const activeDelta = activePoint
    ? formatDeltaPct(activePoint.revenueVnd, activePoint.compareRevenueVnd)
    : null;

  return (
    <Card className="border-border/70">
      <CardHeader className="flex flex-col gap-2 pb-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <CardTitle className="text-base leading-snug">{conclusion}</CardTitle>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {subtitle} · Đơn vị: VNĐ
            {forceTable ? ' · Dưới 3 điểm nên hiển thị dạng bảng để dễ đọc số' : ''}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {!forceTable ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 px-2.5 text-xs"
              onClick={() => setViewMode((m) => (m === 'chart' ? 'table' : 'chart'))}
            >
              {showTable ? (
                <>
                  <BarChart3 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  Xem biểu đồ
                </>
              ) : (
                <>
                  <Table2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  Xem dạng bảng
                </>
              )}
            </Button>
          ) : null}
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {!showTable ? (
          <>
            {/* Legend */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block h-0.5 w-4 rounded"
                  style={{ backgroundColor: 'var(--chart-primary)' }}
                  aria-hidden="true"
                />
                Kỳ hiện tại
              </span>
              {hasCompare && compareLabel ? (
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block h-0.5 w-4 rounded border-t-2 border-dashed"
                    style={{ borderColor: 'var(--chart-compare)' }}
                    aria-hidden="true"
                  />
                  Kỳ mốc ({compareLabel})
                </span>
              ) : null}
              {dailyTargetVnd !== null ? (
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block h-0.5 w-4 border-t-2 border-dotted"
                    style={{ borderColor: 'var(--chart-target)' }}
                    aria-hidden="true"
                  />
                  Mục tiêu ngày ({formatCompactVnd(dailyTargetVnd)})
                </span>
              ) : null}
            </div>

            {/* Interactive SVG chart */}
            <div
              className="relative w-full"
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setHoveredIdx(null);
                }
              }}
            >
              <svg
                role="img"
                aria-label={`${conclusion}. ${subtitle}`}
                viewBox={`0 0 ${width} ${height}`}
                className="h-44 w-full select-none overflow-visible sm:h-56"
                onMouseLeave={() => setHoveredIdx(null)}
              >
                {/* Horizontal gridlines */}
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
                        strokeWidth="1"
                      />
                      <text
                        x={padLeft - 8}
                        y={y + 3.5}
                        textAnchor="end"
                        className="fill-muted-foreground text-[11px]"
                      >
                        {formatCompactVnd(tick)}
                      </text>
                    </g>
                  );
                })}

                {/* Target reference line */}
                {dailyTargetVnd !== null && dailyTargetVnd <= yMax ? (
                  <g>
                    <line
                      x1={padLeft}
                      x2={width - padRight}
                      y1={yFor(dailyTargetVnd)}
                      y2={yFor(dailyTargetVnd)}
                      stroke="var(--chart-target)"
                      strokeDasharray="4 4"
                      strokeWidth="1.25"
                    />
                  </g>
                ) : null}

                {/* Area fill */}
                <polygon points={areaPolygon} fill="var(--chart-primary-soft)" />

                {/* Compare line */}
                {compareLine ? (
                  <polyline
                    fill="none"
                    stroke="var(--chart-compare)"
                    strokeWidth="1.75"
                    strokeDasharray="4 3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={compareLine}
                  />
                ) : null}

                {/* Current line */}
                <polyline
                  fill="none"
                  stroke="var(--chart-primary)"
                  strokeWidth="2.25"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={currentLine}
                />

                {/* Direct value labels on peak and last point */}
                {[peakIdx, lastIdx]
                  .filter((v, idx, arr) => arr.indexOf(v) === idx)
                  .map((idx) => {
                    const p = points[idx];
                    if (!p) return null;
                    const x = xFor(idx);
                    const y = yFor(p.revenueVnd);
                    return (
                      <g key={`lbl-${p.date}`}>
                        <circle cx={x} cy={y} r="3.5" fill="var(--chart-primary)" />
                        <text
                          x={x}
                          y={Math.max(12, y - 8)}
                          textAnchor={idx === lastIdx ? 'end' : 'middle'}
                          className="fill-foreground text-[11px] font-semibold"
                        >
                          {formatCompactVnd(p.revenueVnd)}
                        </text>
                      </g>
                    );
                  })}

                {/* X-axis labels */}
                {points.map((p, idx) => {
                  if (idx % xLabelStep !== 0 && idx !== lastIdx) return null;
                  return (
                    <text
                      key={`x-${p.date}`}
                      x={xFor(idx)}
                      y={height - 8}
                      textAnchor="middle"
                      className="fill-muted-foreground text-[11px]"
                    >
                      {p.label}
                    </text>
                  );
                })}

                {/* Large hit targets for hover & keyboard focus */}
                {points.map((p, idx) => {
                  const x = xFor(idx);
                  const bandW = points.length > 1 ? innerW / (points.length - 1) : innerW;
                  const isActive = hoveredIdx === idx;
                  return (
                    <g key={`hit-${p.date}`}>
                      {isActive ? (
                        <>
                          <line
                            x1={x}
                            x2={x}
                            y1={padTop}
                            y2={padTop + innerH}
                            stroke="var(--chart-primary)"
                            strokeDasharray="2 2"
                            strokeWidth="1"
                          />
                          <circle
                            cx={x}
                            cy={yFor(p.revenueVnd)}
                            r="5"
                            fill="var(--chart-primary)"
                            stroke="var(--color-card)"
                            strokeWidth="2"
                          />
                        </>
                      ) : null}
                      <rect
                        x={Math.max(padLeft, x - bandW / 2)}
                        y={padTop}
                        width={bandW}
                        height={innerH}
                        fill="transparent"
                        tabIndex={0}
                        className="cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--color-ring)]"
                        aria-label={`${p.weekday} ${p.label}: ${formatFullVnd(p.revenueVnd)}, ${p.orderCount} đơn`}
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
                    </g>
                  );
                })}
              </svg>

              {/* Accessible live tooltip bar */}
              {activePoint ? (
                <div
                  role="status"
                  className="mt-1 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/50 px-3 py-1.5 text-xs"
                >
                  <span className="font-semibold text-foreground">
                    {activePoint.weekday}, {activePoint.label}
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-semibold text-foreground">
                      {formatFullVnd(activePoint.revenueVnd)}
                    </span>
                    <span className="text-muted-foreground">{activePoint.orderCount} đơn</span>
                    {activeDelta && activeDelta.direction !== 'none' ? (
                      <span
                        className={
                          activeDelta.direction === 'up'
                            ? 'font-medium text-[var(--status-ok)]'
                            : activeDelta.direction === 'down'
                              ? 'font-medium text-[var(--status-critical)]'
                              : 'text-muted-foreground'
                        }
                      >
                        {activeDelta.text} so với kỳ mốc
                      </span>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
          </>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">
                Bảng dữ liệu xu hướng doanh thu: {conclusion} ({subtitle})
              </caption>
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2 pr-3">Ngày</th>
                  <th scope="col" className="py-2 pr-3 text-right">Số đơn</th>
                  <th scope="col" className="py-2 pr-3 text-right">Doanh thu</th>
                  {hasCompare ? <th scope="col" className="py-2 text-right">So kỳ mốc</th> : null}
                </tr>
              </thead>
              <tbody>
                {points.map((p) => {
                  const d = formatDeltaPct(p.revenueVnd, p.compareRevenueVnd);
                  return (
                    <tr key={p.date} className="border-b border-border/60 last:border-0">
                      <td className="py-2 pr-3 font-medium">
                        {p.weekday}, {p.label}
                      </td>
                      <td className="py-2 pr-3 text-right">{p.orderCount}</td>
                      <td className="py-2 pr-3 text-right font-medium">
                        {formatFullVnd(p.revenueVnd)}
                      </td>
                      {hasCompare ? (
                        <td className="py-2 text-right text-xs text-muted-foreground">
                          {d.direction === 'none' ? '—' : d.text}
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex justify-end pt-1">
          <Link
            to="/staff/cashier"
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--chart-primary)] hover:underline"
          >
            <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
            Xem sổ thu ngân & chi tiết đơn →
          </Link>
        </div>
      </CardContent>
    </Card>
  );
});
