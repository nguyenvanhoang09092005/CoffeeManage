import { memo } from 'react';
import { Link } from 'react-router';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  LogIn,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import type {
  ClassifiedReportError,
  StoreHealthLevel,
  StoreStatusResult,
} from '../../features/reports/report-metrics';
import { Button } from '../ui/button';

export interface StatusBannerProps {
  status: StoreStatusResult | null;
  updatedTimeLabel: string | null;
  staleError: boolean;
  loadError?: ClassifiedReportError | null;
  hasDisplayedData?: boolean;
  busy: boolean;
  onRefresh: () => void;
  onRetry?: () => void;
}

const LEVEL_STYLES: Record<
  StoreHealthLevel,
  { container: string; badge: string; Icon: typeof CheckCircle2 }
> = {
  ok: {
    container: 'border-[var(--status-ok-border)] bg-[var(--status-ok-bg)]',
    badge: 'text-[var(--status-ok)]',
    Icon: CheckCircle2,
  },
  warning: {
    container: 'border-[var(--status-warn-border)] bg-[var(--status-warn-bg)]',
    badge: 'text-[var(--status-warn)]',
    Icon: AlertTriangle,
  },
  critical: {
    container: 'border-[var(--status-critical-border)] bg-[var(--status-critical-bg)]',
    badge: 'text-[var(--status-critical)]',
    Icon: XCircle,
  },
  insufficient: {
    container: 'border-border bg-card',
    badge: 'text-muted-foreground',
    Icon: Info,
  },
};

const STATUS_RULE_TOOLTIP =
  'Quy tắc xếp loại: Khẩn cấp (lệch đối chiếu hoặc tồn kho dưới tối thiểu) · Cần chú ý (food cost / nhân công vượt ngưỡng, doanh thu < 70% mốc/mục tiêu, lô sắp hết hạn, thiếu chấm công ra, đi muộn ≥ 3) · Chưa đủ dữ liệu (thiếu mục tiêu, chưa chốt lương, chưa có đối chiếu hoặc lỗi tải dữ liệu) · Ổn (không cảnh báo và đủ dữ liệu).';

export const StatusBanner = memo(function StatusBanner({
  status,
  updatedTimeLabel,
  staleError,
  loadError = null,
  hasDisplayedData = status !== null,
  busy,
  onRefresh,
  onRetry,
}: StatusBannerProps) {
  if (loadError) {
    const timeText =
      hasDisplayedData && updatedTimeLabel
        ? `Dữ liệu cũ từ ${updatedTimeLabel}`
        : updatedTimeLabel
          ? `Cập nhật gần nhất ${updatedTimeLabel}`
          : 'Chưa có mốc cập nhật';

    return (
      <section
        role="alert"
        aria-label="Trạng thái tổng quan của quán"
        className="flex min-h-14 flex-col gap-2.5 rounded-xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] px-3.5 py-2.5 xl:flex-row xl:items-center xl:justify-between xl:px-4"
      >
        <div className="flex min-w-0 flex-1 items-start gap-2.5 xl:items-center">
          <XCircle
            className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-critical)] xl:mt-0"
            aria-hidden="true"
          />
          <p
            className="min-w-0 text-sm leading-snug text-foreground"
            title={`Chưa tải được dữ liệu: ${loadError.message}`}
          >
            <span className="mr-1.5 font-semibold text-[var(--status-critical)]">
              Chưa tải được dữ liệu
            </span>
            <span>{loadError.message}</span>
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2 text-xs">
          <span className="whitespace-nowrap text-muted-foreground">{timeText}</span>

          {loadError.requiresLogin ? (
            <Link
              to="/login"
              className="inline-flex h-8 min-h-8 items-center rounded-md bg-primary px-2.5 text-xs font-medium text-on-primary transition-colors hover:opacity-90"
            >
              <LogIn className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Đăng nhập lại
            </Link>
          ) : null}

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={onRetry ?? onRefresh}
            className="h-8 min-h-8 px-2.5 text-xs"
          >
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
            Thử lại
          </Button>
        </div>
      </section>
    );
  }

  if (!status) return null;

  const style = LEVEL_STYLES[status.level];
  const Icon = style.Icon;

  return (
    <section
      aria-label="Trạng thái tổng quan của quán"
      className={`flex min-h-14 flex-col gap-2.5 rounded-xl border px-3.5 py-2.5 xl:flex-row xl:items-center xl:justify-between xl:px-4 ${style.container}`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-2.5 xl:items-center">
        <Icon className={`mt-0.5 h-5 w-5 shrink-0 xl:mt-0 ${style.badge}`} aria-hidden="true" />
        <p
          className="line-clamp-2 min-w-0 text-sm leading-snug text-foreground sm:line-clamp-none"
          title={`${status.label}: ${status.summary}\n${STATUS_RULE_TOOLTIP}`}
        >
          <span
            className={`mr-1.5 font-semibold ${style.badge}`}
            title={STATUS_RULE_TOOLTIP}
          >
            {status.label}
          </span>
          <span>{status.summary}</span>
        </p>
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-2 text-xs">
        {status.reconciliationStatus === 'exact' ? (
          <span
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] px-2.5 py-0.5 font-medium text-[var(--status-ok)]"
            title="Doanh thu khớp 100% với Thanh toán và Hóa đơn điện tử"
          >
            Đối chiếu: Khớp ✓
          </span>
        ) : status.reconciliationStatus === 'mismatch' ? (
          <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] px-2.5 py-0.5 font-medium text-[var(--status-critical)]">
            Đối chiếu: Lệch ✕
          </span>
        ) : (
          <span
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-border bg-muted/60 px-2.5 py-0.5 font-medium text-muted-foreground"
            title="Chưa có dòng đối chiếu sổ gốc trong kỳ đã chọn"
          >
            Đối chiếu: Chưa có
          </span>
        )}

        <span className="whitespace-nowrap text-muted-foreground">
          {staleError && updatedTimeLabel
            ? `Dữ liệu cũ từ ${updatedTimeLabel}`
            : updatedTimeLabel
              ? `Cập nhật ${updatedTimeLabel}`
              : 'Chưa có mốc cập nhật'}
        </span>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={onRefresh}
          className="h-8 min-h-8 px-2.5 text-xs"
        >
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
          Làm mới số liệu
        </Button>
      </div>
    </section>
  );
});
