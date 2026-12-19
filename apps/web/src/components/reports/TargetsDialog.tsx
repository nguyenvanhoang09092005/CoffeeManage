import { useState } from 'react';
import { X } from 'lucide-react';
import {
  REPORT_STATUS_THRESHOLDS,
  type ReportTargets,
} from '../../features/reports/report-metrics';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Input } from '../ui/input';
import { Label } from '../ui/label';

export interface TargetsDialogProps {
  targets: ReportTargets;
  onSave: (next: ReportTargets) => void;
  onClose: () => void;
}

export function TargetsDialog({ targets, onSave, onClose }: TargetsDialogProps) {
  const [dailyRev, setDailyRev] = useState(
    targets.dailyRevenueTargetVnd !== null ? String(targets.dailyRevenueTargetVnd) : '',
  );
  const [foodMax, setFoodMax] = useState(String(targets.foodCostMaxPct));
  const [laborMax, setLaborMax] = useState(String(targets.laborCostMaxPct));
  const [validationError, setValidationError] = useState<string | null>(null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmedRev = dailyRev.trim();
    let parsedRev: number | null = null;
    if (trimmedRev !== '') {
      // Allow spaces or thousand-separator dots/commas, but reject negative signs or letters
      const normalized = trimmedRev.replace(/[\s.,]/g, '');
      if (!/^\d+$/.test(normalized)) {
        setValidationError('Mục tiêu doanh thu phải là số nguyên dương (VNĐ) hoặc để trống.');
        return;
      }
      const numVal = Number(normalized);
      if (!Number.isSafeInteger(numVal) || numVal <= 0) {
        setValidationError('Mục tiêu doanh thu phải lớn hơn 0 VNĐ.');
        return;
      }
      parsedRev = numVal;
    }

    const parsedFood = Number(foodMax);
    if (!Number.isFinite(parsedFood) || parsedFood < 5 || parsedFood > 95) {
      setValidationError('Ngưỡng Food cost phải nằm trong khoảng 5% đến 95%.');
      return;
    }

    const parsedLabor = Number(laborMax);
    if (!Number.isFinite(parsedLabor) || parsedLabor < 5 || parsedLabor > 95) {
      setValidationError('Ngưỡng Chi phí nhân công phải nằm trong khoảng 5% đến 95%.');
      return;
    }

    setValidationError(null);
    onSave({
      dailyRevenueTargetVnd: parsedRev,
      foodCostMaxPct: parsedFood,
      laborCostMaxPct: parsedLabor,
    });
    onClose();
  }

  const minRevPct = Math.round(REPORT_STATUS_THRESHOLDS.revenueDropMinRatio * 100);

  return (
    <Card className="border-border bg-card shadow-sm">
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
        <div>
          <CardTitle className="text-sm font-semibold">
            Cài đặt mục tiêu & ngưỡng cảnh báo
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            Dùng để tính tiến độ và trạng thái quán (lưu trên thiết bị này).
          </p>
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={onClose} aria-label="Đóng cài đặt mục tiêu">
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        <form onSubmit={handleSubmit} noValidate className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="target-daily-rev" className="text-xs">
              Mục tiêu doanh thu / ngày (VNĐ)
            </Label>
            <Input
              id="target-daily-rev"
              inputMode="numeric"
              placeholder="VD: 5000000"
              value={dailyRev}
              onChange={(e) => {
                setDailyRev(e.target.value);
                setValidationError(null);
              }}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="target-food-cost" className="text-xs">
              Ngưỡng Food cost tối đa (%)
            </Label>
            <Input
              id="target-food-cost"
              type="number"
              min={5}
              max={95}
              step={1}
              value={foodMax}
              onChange={(e) => {
                setFoodMax(e.target.value);
                setValidationError(null);
              }}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="target-labor-cost" className="text-xs">
              Ngưỡng Chi phí nhân công (%)
            </Label>
            <Input
              id="target-labor-cost"
              type="number"
              min={5}
              max={95}
              step={1}
              value={laborMax}
              onChange={(e) => {
                setLaborMax(e.target.value);
                setValidationError(null);
              }}
            />
          </div>

          {validationError ? (
            <p
              role="alert"
              className="rounded-md border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] px-2.5 py-1.5 text-xs text-[var(--status-critical)] sm:col-span-3"
            >
              {validationError}
            </p>
          ) : null}

          <p className="rounded-md bg-muted/50 px-2.5 py-2 text-[11px] leading-relaxed text-muted-foreground sm:col-span-3">
            <strong className="text-foreground">Quy tắc 4 trạng thái:</strong>{' '}
            <strong>Khẩn cấp</strong> khi lệch đối chiếu hoặc tồn kho dưới tối thiểu;{' '}
            <strong>Cần chú ý</strong> khi food cost/nhân công vượt ngưỡng, doanh thu &lt; {minRevPct}% mốc hoặc chậm tiến độ &lt; {REPORT_STATUS_THRESHOLDS.targetWarnMinPct}% mục tiêu (không áp dụng cho hôm nay đang chạy), lô sắp hết hạn, thiếu chấm công ra hoặc đi muộn ≥ {REPORT_STATUS_THRESHOLDS.lateWarningMinCount} lượt;{' '}
            <strong>Chưa đủ dữ liệu</strong> khi thiếu mục tiêu, chưa chốt lương, chưa có đối chiếu hoặc lỗi tải kho/kỳ mốc;{' '}
            <strong>Ổn</strong> khi đủ dữ liệu và không có cảnh báo.
          </p>

          <div className="flex flex-wrap items-center justify-end gap-2 sm:col-span-3">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Hủy
            </Button>
            <Button type="submit" size="sm">
              Lưu mục tiêu
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
