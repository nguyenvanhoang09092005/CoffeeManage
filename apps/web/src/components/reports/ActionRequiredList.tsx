import { memo, useState } from 'react';
import { Link } from 'react-router';
import { AlertTriangle, CheckCircle2, ChevronRight, XCircle } from 'lucide-react';
import type { ActionAlertItem } from '../../features/reports/report-metrics';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';

export interface ActionRequiredListProps {
  alerts: ActionAlertItem[];
  inventoryError: string | null;
  onRetryInventory?: () => void;
}

export default memo(function ActionRequiredList({
  alerts,
  inventoryError,
  onRetryInventory,
}: ActionRequiredListProps) {
  const [expanded, setExpanded] = useState(false);
  const visibleAlerts = expanded ? alerts : alerts.slice(0, 6);

  return (
    <Card className="border-border/70">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
        <div>
          <CardTitle className="text-base">Cần xử lý ngay</CardTitle>
          <p className="text-xs text-muted-foreground">
            Sắp xếp theo mức độ nghiêm trọng (Khẩn cấp trước, Cần chú ý sau)
          </p>
        </div>
        {alerts.length > 6 ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            onClick={() => setExpanded((e) => !e)}
          >
            {expanded ? 'Thu gọn' : `Xem tất cả (${alerts.length})`}
          </Button>
        ) : null}
      </CardHeader>

      <CardContent className="space-y-2.5">
        {inventoryError ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3 py-2 text-xs text-[var(--status-warn)]">
            <span>Không tải được cảnh báo tồn kho: {inventoryError}</span>
            {onRetryInventory ? (
              <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={onRetryInventory}>
                Thử lại
              </Button>
            ) : null}
          </div>
        ) : null}

        {alerts.length === 0 ? (
          <div className="flex items-center gap-2.5 rounded-lg border border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] px-3.5 py-3 text-sm text-[var(--status-ok)]">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Không có cảnh báo khẩn cấp hay mục cần xử lý ngay trong kỳ này.</span>
          </div>
        ) : (
          <ul className="divide-y divide-border/70 rounded-lg border border-border/70">
            {visibleAlerts.map((alert) => {
              const isCritical = alert.severity === 'critical';
              return (
                <li
                  key={alert.id}
                  className="flex flex-col items-stretch gap-2.5 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    {isCritical ? (
                      <XCircle
                        className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-critical)]"
                        aria-hidden="true"
                      />
                    ) : (
                      <AlertTriangle
                        className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warn)]"
                        aria-hidden="true"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            isCritical
                              ? 'bg-[var(--status-critical-bg)] text-[var(--status-critical)]'
                              : 'bg-[var(--status-warn-bg)] text-[var(--status-warn)]'
                          }`}
                        >
                          {isCritical ? 'Khẩn cấp' : 'Cần chú ý'}
                        </span>
                        <span className="text-sm font-medium text-foreground">{alert.title}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {alert.detail} · <span className="font-medium">{alert.thresholdText}</span>
                      </p>
                    </div>
                  </div>

                  <Link
                    to={alert.actionTo}
                    className="inline-flex min-h-9 shrink-0 self-start items-center gap-1 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted sm:self-auto"
                  >
                    {alert.actionLabel}
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
});
