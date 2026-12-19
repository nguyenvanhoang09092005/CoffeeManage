import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  Smartphone,
} from 'lucide-react';
import { useAuth } from '../auth/auth-context';
import { useRealtimeTables } from '../realtime/RealtimeProvider';
import { Alert } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { useAttendance } from '../features/attendance/attendance-context';
import {
  getDefaultDeviceLabel,
  getOrCreateLocalDeviceId,
} from '../features/attendance/device-id';
import {
  combineVnDateAndTimeToIso,
  formatMinutesToHours,
  formatVnDateTime,
  formatVnTime,
  getTodayVnDateString,
} from '../features/attendance/format';
import {
  CorrectionRequestSchema,
  SELFIE_CONSENT_VERSION,
  type AttendanceCorrectionRecord,
  type AttendanceDayRecord,
  type AttendancePunchRecord,
  type BranchAttendanceConfig,
  type DeviceRecord,
  type SelfieConsentRecord,
} from '../features/attendance/types';

function readCurrentPosition(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Trình duyệt không hỗ trợ định vị GPS.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      },
      () => {
        reject(new Error('Không lấy được vị trí GPS. Hãy cấp quyền vị trí để chấm công.'));
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  });
}

function mapRejectReason(
  reason: 'out_of_geofence' | 'shared_device' | 'device_not_registered' | null,
  distanceM: number | null,
  geofenceM: number,
): string {
  switch (reason) {
    case 'out_of_geofence':
      return `Vị trí hiện tại cách quán ${distanceM ?? '?'}m (giới hạn ${geofenceM}m). Không thể chấm công ngoài phạm vi quán.`;
    case 'shared_device':
      return 'Thiết bị này đang gắn với nhân viên khác. Hệ thống đã ghi nhận cảnh báo bất thường.';
    case 'device_not_registered':
      return 'Thiết bị chưa được kích hoạt hoặc đang chờ quản lý duyệt đổi thiết bị.';
    default:
      return 'Không thể chấm công. Vui lòng thử lại.';
  }
}

export default function StaffAttendancePage() {
  const { state } = useAuth();
  const profile = state.profile;
  const { client, selfieFlagEnabled } = useAttendance();

  const localDeviceId = useMemo(() => getOrCreateLocalDeviceId(), []);
  const todayVn = useMemo(() => getTodayVnDateString(), []);

  const [branchConfig, setBranchConfig] = useState<BranchAttendanceConfig | null>(null);
  const [devices, setDevices] = useState<DeviceRecord[]>([]);
  const [punches, setPunches] = useState<AttendancePunchRecord[]>([]);
  const [days, setDays] = useState<AttendanceDayRecord[]>([]);
  const [corrections, setCorrections] = useState<AttendanceCorrectionRecord[]>([]);
  const [selfieConsent, setSelfieConsent] = useState<SelfieConsentRecord | null>(null);
  const [consentChecked, setConsentChecked] = useState(false);
  const [selfieFile, setSelfieFile] = useState<File | null>(null);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    variant: 'default' | 'destructive' | 'warning';
    text: string;
  } | null>(null);

  // Form đề xuất sửa công
  const [corrDate, setCorrDate] = useState(todayVn);
  const [corrInTime, setCorrInTime] = useState('08:00');
  const [corrOutTime, setCorrOutTime] = useState('16:00');
  const [corrReason, setCorrReason] = useState('');
  const [corrSubmitting, setCorrSubmitting] = useState(false);

  const refresh = useCallback(async () => {
    if (!profile) return;
    try {
      const [cfg, devList, punchList, dayList, corrList, consent] = await Promise.all([
        profile.branchId ? client.getBranchConfig(profile.branchId) : Promise.resolve(null),
        client.listDevices(),
        client.listPunches(30),
        client.listAttendanceDays(14),
        client.listCorrections(),
        client.getSelfieConsent(),
      ]);
      setBranchConfig(cfg);
      setDevices(devList);
      setPunches(punchList);
      setDays(dayList);
      setCorrections(corrList);
      setSelfieConsent(consent);
    } catch (err) {
      setFeedback({
        variant: 'destructive',
        text: err instanceof Error ? err.message : 'Không tải được dữ liệu chấm công.',
      });
    } finally {
      setLoading(false);
    }
  }, [client, profile]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useRealtimeTables('self', ['devices'], () => void refresh(), Boolean(profile));
  useRealtimeTables('workforce', ['attendance_corrections'], () => void refresh(), Boolean(profile?.branchId));

  const selfieEnabled = Boolean(branchConfig?.selfieRequired || selfieFlagEnabled);

  const currentDevice = useMemo(
    () => devices.find((d) => d.deviceId === localDeviceId) ?? null,
    [devices, localDeviceId],
  );
  const activeDevice = useMemo(
    () => devices.find((d) => d.status === 'active') ?? null,
    [devices],
  );
  const isCurrentDeviceActive = currentDevice?.status === 'active';
  const isCurrentDevicePending = currentDevice?.status === 'pending';

  const latestPunch = punches[0] ?? null;
  const nextKind: 'in' | 'out' = latestPunch?.kind === 'in' ? 'out' : 'in';

  const todayRecord = useMemo(
    () => days.find((d) => d.workDate === todayVn) ?? null,
    [days, todayVn],
  );

  const handleRegisterDevice = async () => {
    setSubmitting(true);
    setFeedback(null);
    try {
      const registered = await client.registerDevice({
        deviceId: localDeviceId,
        deviceLabel: getDefaultDeviceLabel(),
      });
      await refresh();
      if (registered.status === 'active') {
        setFeedback({
          variant: 'default',
          text: 'Đã đăng ký thiết bị chấm công thành công.',
        });
      } else {
        setFeedback({
          variant: 'warning',
          text: 'Đã gửi yêu cầu đổi thiết bị. Vui lòng chờ quản lý duyệt trước khi chấm công.',
        });
      }
    } catch (err) {
      setFeedback({
        variant: 'destructive',
        text: err instanceof Error ? err.message : 'Đăng ký thiết bị thất bại.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAcceptSelfieConsent = async () => {
    if (!consentChecked) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const saved = await client.recordSelfieConsent(SELFIE_CONSENT_VERSION);
      setSelfieConsent(saved);
      setFeedback({
        variant: 'default',
        text: 'Đã lưu đồng ý chụp ảnh chấm công (phiên bản v1).',
      });
    } catch (err) {
      setFeedback({
        variant: 'destructive',
        text: err instanceof Error ? err.message : 'Không lưu được bản ghi đồng ý.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handlePunch = async () => {
    if (!profile) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      let photoPath: string | null = null;
      if (selfieEnabled) {
        if (!selfieConsent) {
          throw new Error('Bạn cần xác nhận đồng ý chụp ảnh chấm công trước.');
        }
        if (!selfieFile) {
          throw new Error('Vui lòng chọn/chụp ảnh selfie trước khi chấm công.');
        }
        if (!profile.branchId) {
          throw new Error('Tài khoản chưa gắn chi nhánh.');
        }
        photoPath = await client.uploadSelfie({
          branchId: profile.branchId,
          userId: profile.id,
          file: selfieFile,
        });
      }

      const coords = await readCurrentPosition();
      const result = await client.punch({
        kind: nextKind,
        lat: coords.lat,
        lng: coords.lng,
        deviceId: localDeviceId,
        photoPath,
      });

      await refresh();
      setSelfieFile(null);

      if (!result.accepted) {
        setFeedback({
          variant: 'destructive',
          text: mapRejectReason(
            result.rejectReason,
            result.distanceM,
            branchConfig?.geofenceM ?? 100,
          ),
        });
        return;
      }

      const label = nextKind === 'in' ? 'Vào ca' : 'Ra ca';
      const warningSuffix =
        result.alertIds.length > 0 ? ' (Lưu ý: có cảnh báo ngoài khung ca đã xếp).' : '';
      setFeedback({
        variant: result.alertIds.length > 0 ? 'warning' : 'default',
        text: `${label} thành công lúc ${formatVnTime(result.serverAt)} (cách quán ${result.distanceM ?? 0}m).${warningSuffix}`,
      });
    } catch (err) {
      setFeedback({
        variant: 'destructive',
        text: err instanceof Error ? err.message : 'Chấm công thất bại.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestCorrection = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const parsed = CorrectionRequestSchema.safeParse({
      workDate: corrDate,
      newFirstInAt: combineVnDateAndTimeToIso(corrDate, corrInTime),
      newLastOutAt: combineVnDateAndTimeToIso(corrDate, corrOutTime),
      reason: corrReason,
    });
    if (!parsed.success) {
      setFeedback({
        variant: 'destructive',
        text: parsed.error.issues[0]?.message ?? 'Dữ liệu đề xuất sửa công chưa hợp lệ.',
      });
      return;
    }

    setCorrSubmitting(true);
    try {
      await client.requestCorrection(parsed.data);
      setCorrReason('');
      await refresh();
      setFeedback({
        variant: 'default',
        text: 'Đã gửi đề xuất sửa công tới quản lý chi nhánh.',
      });
    } catch (err) {
      setFeedback({
        variant: 'destructive',
        text: err instanceof Error ? err.message : 'Gửi đề xuất sửa công thất bại.',
      });
    } finally {
      setCorrSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl py-8 text-center text-sm text-muted-foreground">
        Đang tải dữ liệu chấm công...
      </div>
    );
  }

  const todayLocked = Boolean(todayRecord?.isLocked);

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-foreground">Chấm công</h1>
          <p className="text-sm text-muted-foreground">
            {branchConfig?.name ?? 'Chi nhánh'} · Giờ máy chủ &amp; xác thực vị trí
          </p>
        </div>
        <Badge variant={nextKind === 'out' ? 'default' : 'outline'}>
          {nextKind === 'out' ? 'Đang trong ca' : 'Chưa vào ca'}
        </Badge>
      </div>

      {feedback ? (
        <Alert variant={feedback.variant}>{feedback.text}</Alert>
      ) : null}

      {/* Trạng thái thiết bị */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Smartphone className="h-4 w-4 text-accent" aria-hidden="true" />
              Thiết bị chấm công
            </CardTitle>
            {isCurrentDeviceActive ? (
              <Badge variant="default">Đã xác thực</Badge>
            ) : isCurrentDevicePending ? (
              <Badge variant="accent">Chờ quản lý duyệt</Badge>
            ) : (
              <Badge variant="outline">Chưa đăng ký</Badge>
            )}
          </div>
          <CardDescription>
            {isCurrentDeviceActive
              ? 'Thiết bị hiện tại đã gắn với tài khoản của bạn.'
              : isCurrentDevicePending
                ? 'Yêu cầu đổi sang thiết bị này đang chờ quản lý chi nhánh phê duyệt.'
                : activeDevice
                  ? 'Bạn đã có thiết bị khác đang hoạt động. Đổi sang máy này cần quản lý duyệt.'
                  : 'Đăng ký thiết bị này để bắt đầu chấm công.'}
          </CardDescription>
        </CardHeader>
        {!isCurrentDeviceActive && !isCurrentDevicePending ? (
          <CardContent className="pt-0">
            <Button
              type="button"
              variant="secondary"
              disabled={submitting}
              onClick={handleRegisterDevice}
              className="w-full"
            >
              {activeDevice ? 'Gửi yêu cầu đổi sang thiết bị này' : 'Đăng ký thiết bị này'}
            </Button>
          </CardContent>
        ) : null}
      </Card>

      {/* Selfie Consent (chỉ hiển thị khi chi nhánh hoặc cờ cấu hình BẬT selfie) */}
      {selfieEnabled && !selfieConsent ? (
        <Card className="border-warning/60">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Camera className="h-4 w-4 text-accent" aria-hidden="true" />
              Đồng ý chụp ảnh chấm công (Dữ liệu nhạy cảm)
            </CardTitle>
            <CardDescription>
              Theo Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15 và NĐ 356/2025/NĐ-CP:
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm text-foreground">
            <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
              <li>Mục đích: đối chiếu xác thực ca làm việc tại chi nhánh.</li>
              <li>Lưu trữ: bucket riêng tư (private), chỉ bạn, quản lý chi nhánh và quản trị viên được phép xem.</li>
              <li>Thời hạn lưu trữ ngắn theo chính sách lưu trữ và tự xóa khi hết hạn hoặc khi rút lại đồng ý.</li>
            </ul>
            <label className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-lg border border-border p-3">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
              />
              <span>
                Tôi đã đọc rõ và tự nguyện đồng ý cho phép lưu ảnh selfie chấm công (phiên bản{' '}
                {SELFIE_CONSENT_VERSION}).
              </span>
            </label>
            <Button
              type="button"
              disabled={!consentChecked || submitting}
              onClick={handleAcceptSelfieConsent}
            >
              Tôi đồng ý
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {/* Nút Vào / Ra ca lớn */}
      <Card>
        <CardContent className="flex flex-col gap-4 pt-6">
          {selfieEnabled && selfieConsent ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="attendance-selfie-input">Ảnh selfie chấm công</Label>
              <Input
                id="attendance-selfie-input"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="user"
                onChange={(e) => setSelfieFile(e.target.files?.[0] ?? null)}
              />
            </div>
          ) : null}

          <Button
            type="button"
            size="lg"
            disabled={
              submitting ||
              todayLocked ||
              !isCurrentDeviceActive ||
              (selfieEnabled && !selfieConsent)
            }
            onClick={handlePunch}
            variant={nextKind === 'in' ? 'default' : 'accent'}
            className="min-h-16 w-full text-lg font-bold"
          >
            {nextKind === 'in' ? (
              <>
                <LogIn className="h-5 w-5" aria-hidden="true" />
                {submitting ? 'Đang xác thực vị trí...' : 'Vào ca'}
              </>
            ) : (
              <>
                <LogOut className="h-5 w-5" aria-hidden="true" />
                {submitting ? 'Đang xác thực vị trí...' : 'Ra ca'}
              </>
            )}
          </Button>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              Phạm vi hợp lệ: {branchConfig?.geofenceM ?? 100}m quanh quán
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              Dấu giờ do máy chủ ghi nhận
            </span>
          </div>
        </CardContent>
      </Card>

      {/* Tổng hợp ca hôm nay */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-base">Trạng thái hôm nay ({todayVn})</CardTitle>
            {todayLocked ? (
              <Badge variant="outline" className="gap-1">
                <Lock className="h-3 w-3" aria-hidden="true" />
                Đã khóa kỳ lương
              </Badge>
            ) : todayRecord?.missingPunchOut ? (
              <Badge variant="accent">Thiếu chấm ra</Badge>
            ) : todayRecord?.status === 'complete' || todayRecord?.status === 'adjusted' ? (
              <Badge variant="default">Đủ công</Badge>
            ) : (
              <Badge variant="outline">Chưa có công</Badge>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            <div className="rounded-lg bg-muted/60 p-2.5">
              <dt className="text-xs text-muted-foreground">Vào đầu tiên</dt>
              <dd className="font-semibold">{formatVnTime(todayRecord?.firstInAt)}</dd>
            </div>
            <div className="rounded-lg bg-muted/60 p-2.5">
              <dt className="text-xs text-muted-foreground">Ra sau cùng</dt>
              <dd className="font-semibold">{formatVnTime(todayRecord?.lastOutAt)}</dd>
            </div>
            <div className="rounded-lg bg-muted/60 p-2.5">
              <dt className="text-xs text-muted-foreground">Giờ làm</dt>
              <dd className="font-semibold">
                {formatMinutesToHours(todayRecord?.workedMinutes ?? 0)}
              </dd>
            </div>
            <div className="rounded-lg bg-muted/60 p-2.5">
              <dt className="text-xs text-muted-foreground">Muộn / Sớm</dt>
              <dd className="font-semibold">
                {todayRecord?.lateMinutes ?? 0}p / {todayRecord?.earlyLeaveMinutes ?? 0}p
              </dd>
            </div>
            <div className="rounded-lg bg-muted/60 p-2.5">
              <dt className="text-xs text-muted-foreground">Tăng ca (OT)</dt>
              <dd className="font-semibold">
                {formatMinutesToHours(todayRecord?.otMinutes ?? 0)}
              </dd>
            </div>
            <div className="rounded-lg bg-muted/60 p-2.5">
              <dt className="text-xs text-muted-foreground">Giờ đêm (22h–06h)</dt>
              <dd className="font-semibold">
                {formatMinutesToHours(todayRecord?.nightMinutes ?? 0)}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      {/* Lịch sử chấm công cá nhân */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Lịch sử chấm công của tôi</CardTitle>
        </CardHeader>
        <CardContent>
          {punches.length === 0 ? (
            <p className="text-sm text-muted-foreground">Chưa có lượt chấm công nào.</p>
          ) : (
            <ul className="divide-y divide-border text-sm">
              {punches.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 py-2.5">
                  <div className="flex items-center gap-2">
                    <Badge variant={p.kind === 'in' ? 'default' : 'outline'}>
                      {p.kind === 'in' ? 'Vào ca' : 'Ra ca'}
                    </Badge>
                    <span className="font-medium">{formatVnDateTime(p.serverAt)}</span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {p.distanceM !== null ? `${p.distanceM}m` : 'GPS'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Đề xuất sửa công */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Đề xuất sửa công</CardTitle>
          <CardDescription>
            Lượt chấm công gốc không thể xóa. Mọi điều chỉnh cần quản lý duyệt và lưu đủ giá trị cũ/mới.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <form onSubmit={handleRequestCorrection} className="flex flex-col gap-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="flex flex-col gap-1">
                <Label htmlFor="corr-date">Ngày công</Label>
                <Input
                  id="corr-date"
                  type="date"
                  value={corrDate}
                  onChange={(e) => setCorrDate(e.target.value)}
                  required
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="corr-in">Giờ vào mới</Label>
                <Input
                  id="corr-in"
                  type="time"
                  value={corrInTime}
                  onChange={(e) => setCorrInTime(e.target.value)}
                  required
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="corr-out">Giờ ra mới</Label>
                <Input
                  id="corr-out"
                  type="time"
                  value={corrOutTime}
                  onChange={(e) => setCorrOutTime(e.target.value)}
                  required
                />
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="corr-reason">Lý do sửa công</Label>
              <Input
                id="corr-reason"
                type="text"
                placeholder="Ví dụ: Quên bấm ra ca khi đóng quán"
                value={corrReason}
                onChange={(e) => setCorrReason(e.target.value)}
                required
              />
            </div>
            <Button type="submit" variant="secondary" disabled={corrSubmitting}>
              {corrSubmitting ? 'Đang gửi...' : 'Gửi đề xuất sửa công'}
            </Button>
          </form>

          {corrections.length > 0 ? (
            <ul className="divide-y divide-border border-t border-border pt-2 text-sm">
              {corrections.map((c) => (
                <li key={c.id} className="flex flex-col gap-1 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">Ngày {c.workDate}</span>
                    <Badge
                      variant={
                        c.status === 'approved'
                          ? 'default'
                          : c.status === 'rejected'
                            ? 'destructive'
                            : 'accent'
                      }
                    >
                      {c.status === 'approved'
                        ? 'Đã duyệt'
                        : c.status === 'rejected'
                          ? 'Từ chối'
                          : 'Chờ duyệt'}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Cũ: {formatVnTime(c.oldValues.first_in_at)} –{' '}
                    {formatVnTime(c.oldValues.last_out_at)} → Mới:{' '}
                    {formatVnTime(c.newValues.first_in_at)} –{' '}
                    {formatVnTime(c.newValues.last_out_at)}
                  </p>
                  <p className="text-xs text-foreground">Lý do: {c.reason}</p>
                  {c.reviewNote ? (
                    <p className="text-xs text-muted-foreground">
                      <CheckCircle2 className="mr-1 inline h-3 w-3" aria-hidden="true" />
                      Ghi chú quản lý: {c.reviewNote}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              Chưa có đề xuất sửa công nào.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
