import { memo, useState } from 'react';
import { Link } from 'react-router';
import { BarChart3, Coffee, Table2 } from 'lucide-react';
import {
  formatCompactVnd,
  formatDeltaPct,
  formatFullVnd,
  formatPctVN,
  type RankingDatum,
} from '../../features/reports/report-metrics';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';

export interface TopItemsRankingChartProps {
  topItems: RankingDatum[];
  topItemsConclusion: string;
  categories: RankingDatum[];
  categoriesConclusion: string;
  subtitle: string;
}

export default memo(function TopItemsRankingChart({
  topItems,
  topItemsConclusion,
  categories,
  categoriesConclusion,
  subtitle,
}: TopItemsRankingChartProps) {
  const [tab, setTab] = useState<'items' | 'categories'>('items');
  const [viewMode, setViewMode] = useState<'chart' | 'table'>('chart');
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const rows = tab === 'items' ? topItems : categories;
  const conclusion = tab === 'items' ? topItemsConclusion : categoriesConclusion;
  const maxVal = Math.max(...rows.map((r) => r.revenueVnd), 1);
  const activeRow = activeIdx !== null ? rows[activeIdx] ?? null : null;

  return (
    <Card className="border-border/70">
      <CardHeader className="flex flex-col gap-2 pb-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setTab('items');
                setActiveIdx(null);
              }}
              className={`rounded-md px-2 py-0.5 text-xs font-medium transition-colors ${
                tab === 'items'
                  ? 'bg-primary text-on-primary'
                  : 'bg-muted text-muted-foreground hover:text-foreground'
              }`}
            >
              Top món
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('categories');
                setActiveIdx(null);
              }}
              className={`rounded-md px-2 py-0.5 text-xs font-medium transition-colors ${
                tab === 'categories'
                  ? 'bg-primary text-on-primary'
                  : 'bg-muted text-muted-foreground hover:text-foreground'
              }`}
            >
              Nhóm món
            </button>
          </div>
          <CardTitle className="mt-1.5 text-base leading-snug">{conclusion}</CardTitle>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {subtitle} · Sắp giảm dần theo doanh thu
          </p>
        </div>

        {rows.length > 0 ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 shrink-0 px-2.5 text-xs"
            onClick={() => setViewMode((m) => (m === 'chart' ? 'table' : 'chart'))}
          >
            {viewMode === 'table' ? (
              <>
                <BarChart3 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                Thanh ngang
              </>
            ) : (
              <>
                <Table2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                Xem dạng bảng
              </>
            )}
          </Button>
        ) : null}
      </CardHeader>

      <CardContent className="space-y-3">
        {rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Chưa có dữ liệu bán hàng trong khoảng thời gian này.
          </p>
        ) : viewMode === 'chart' ? (
          <div
            role="img"
            aria-label={`${conclusion}. ${subtitle}`}
            className="space-y-2.5"
            onMouseLeave={() => setActiveIdx(null)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setActiveIdx(null);
              }
            }}
          >
            <ul className="space-y-2.5">
              {rows.map((row, idx) => {
                const widthPct = Math.max(3, Math.round((row.revenueVnd / maxVal) * 100));
                const delta = formatDeltaPct(row.revenueVnd, row.compareRevenueVnd);
                const barColor =
                  idx === 0
                    ? 'var(--chart-heat-4)'
                    : idx < 3
                      ? 'var(--chart-heat-3)'
                      : 'var(--chart-heat-2)';
                return (
                  <li key={row.id} className="space-y-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-xs">
                      <div className="min-w-0 truncate">
                        <span className="mr-1.5 font-semibold text-muted-foreground">{idx + 1}.</span>
                        <span className="font-medium text-foreground">{row.name}</span>
                        {row.subtitle ? (
                          <span className="ml-1.5 text-[11px] text-muted-foreground">
                            ({row.subtitle})
                          </span>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 items-baseline gap-2 tabular-nums">
                        <span className="font-semibold text-foreground">
                          {formatCompactVnd(row.revenueVnd)}
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          {row.qty} {tab === 'items' ? 'ly' : 'món'} · {formatPctVN(row.sharePct, 0)}
                        </span>
                        {delta.direction !== 'none' ? (
                          <span
                            className={`text-[11px] font-medium ${
                              delta.direction === 'up'
                                ? 'text-[var(--status-ok)]'
                                : delta.direction === 'down'
                                  ? 'text-[var(--status-critical)]'
                                  : 'text-muted-foreground'
                            }`}
                          >
                            {delta.text}
                            <span className="sr-only"> so với kỳ mốc</span>
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <div
                      tabIndex={0}
                      aria-label={`${row.name}: ${formatFullVnd(row.revenueVnd)}, ${row.qty} ${tab === 'items' ? 'ly' : 'món'}, ${formatPctVN(row.sharePct, 1)}`}
                      className="h-2.5 w-full cursor-pointer overflow-hidden rounded-full bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-ring)]"
                      onMouseEnter={() => setActiveIdx(idx)}
                      onFocus={() => setActiveIdx(idx)}
                      onBlur={() => setActiveIdx(null)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.stopPropagation();
                          setActiveIdx(null);
                        }
                      }}
                    >
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${widthPct}%`,
                          backgroundColor: barColor,
                        }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>

            {activeRow ? (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/50 px-3 py-1.5 text-xs"
              >
                <span className="font-semibold text-foreground">{activeRow.name}</span>
                <span className="tabular-nums">
                  <strong>{formatFullVnd(activeRow.revenueVnd)}</strong> · {activeRow.qty}{' '}
                  {tab === 'items' ? 'ly' : 'món'} ({formatPctVN(activeRow.sharePct, 1)})
                </span>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">
                Bảng xếp hạng {tab === 'items' ? 'top món bán chạy' : 'nhóm món'}: {conclusion} ({subtitle})
              </caption>
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-1.5 pr-2">{tab === 'items' ? 'Món' : 'Nhóm'}</th>
                  <th scope="col" className="py-1.5 pr-2 text-right">SL</th>
                  <th scope="col" className="py-1.5 pr-2 text-right">Tỷ trọng</th>
                  <th scope="col" className="py-1.5 pr-2 text-right">Doanh thu</th>
                  {rows.some((r) => r.compareRevenueVnd !== null) ? (
                    <th scope="col" className="py-1.5 text-right">So kỳ mốc</th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const hasCompareCol = rows.some((r) => r.compareRevenueVnd !== null);
                  const d = formatDeltaPct(row.revenueVnd, row.compareRevenueVnd);
                  return (
                    <tr key={row.id} className="border-b border-border/60 last:border-0">
                      <td className="py-1.5 pr-2 font-medium">{row.name}</td>
                      <td className="whitespace-nowrap py-1.5 pr-2 text-right tabular-nums">{row.qty}</td>
                      <td className="whitespace-nowrap py-1.5 pr-2 text-right tabular-nums text-muted-foreground">
                        {formatPctVN(row.sharePct, 1)}
                      </td>
                      <td className="whitespace-nowrap py-1.5 pr-2 text-right font-medium tabular-nums">
                        {formatFullVnd(row.revenueVnd)}
                      </td>
                      {hasCompareCol ? (
                        <td className="whitespace-nowrap py-1.5 text-right text-xs tabular-nums text-muted-foreground">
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
            to="/manager/menu"
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--chart-primary)] hover:underline"
          >
            <Coffee className="h-3.5 w-3.5" aria-hidden="true" />
            Quản lý thực đơn & giá bán →
          </Link>
        </div>
      </CardContent>
    </Card>
  );
});
