import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  Lock,
  ShieldAlert,
  Smartphone,
  X,
} from 'lucide-react';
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
import { useAttendance } from '../features/attendance/attendance-context';
import { useRealtimeTables } from '../realtime/RealtimeProvider';
import {
  formatMinutesToHours,
  formatVnDateTime,
  formatVnTime,
} from '../features/attendance/format';
import type {
  AlertKind,
  AttendanceAlertRecord,
  AttendanceCorrectionRecord,
  AttendanceDayRecord,
  DeviceRecord,
} from '../features/attendance/types';

function alertKindLabel(kind: AlertKind): string {
  switch (kind) {
    case 'out_of_geofence':
      return 'Xa quán';
    case 'shared_device':
      return 'Cùng thiết bị nhiều người';
    case 'off_shift':
      return 'Ngoài ca';
    case 'unregistered_device':
      return 'Thiết bị chưa kích hoạt';
    case 'rapid_punch':
      return 'Chấm công quá nhanh';
  }
}

export default function ManagerAttendancePage() {
  const { client } = useAttendance();

  const [alerts, setAlerts] = useState<AttendanceAlertRecord[]>([]);
  const [corrections, setCorrections] = useState<AttendanceCorrectionRecord[]>([]);
  const [devices, setDevices] = useState<DeviceRecord[]>([]);
  const [days, setDays] = useState<AttendanceDayRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{
    variant: 'default' | 'destructive';
    text: string;
  } | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [alertList, corrList, devList, dayList] = await Promise.all([
        client.listAlerts(),
        client.listCorrections(),
        client.listDevices(),
        client.listAttendanceDays(50),
      ]);
      setAlerts(alertList);
      setCorrections(corrList);
      setDevices(devList);
      setDays(dayList);
    } catch (err) {
      setFeedback({
        variant: 'destructive',
        text: err instanceof Error ? err.message : 'Không tải được dữ liệu chấm công chi nhánh.',
      });
    } finally {
      setLoading(false);
    }
  }, [client]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useRealtimeTables(
    'workforce',
    ['attendance_punches', 'attendance_corrections', 'devices', 'alerts'],
    () => void refresh(),
  );

  const lockedDayKeys = useMemo(() => {
    const set = new Set<string>();
    for (const d of days) {
      if (d.isLocked) {
        set.add(`${d.userId}:${d.workDate}`);
      }
    }
    return set;
  }, [days]);

  const pendingDevices = useMemo(
    () => devices.filter((d) => d.status === 'pending'),
    [devices],
  );
  const openAlertsCount = useMemo(
    () => alerts.filter((a) => a.status === 'open').length,
    [alerts],
  );
  const pendingCorrectionsCount = useMemo(
    () => corrections.filter((c) => c.status === 'pending').length,
    [corrections],
  );

  const handleResolveAlert = async (
    alertId: string,
    status: 'acknowledged' | 'resolved',
  ) => {
    setBusyId(alertId);
    setFeedback(null);
    try {
      await client.resolveAlert({ alertId, status, note: notes[alertId] });
      await refresh();
      setFeedback({
        variant: 'default',
        text: status === 'resolved' ? 'Đã xử lý cảnh báo.' : 'Đã xác nhận đã xem cảnh báo.',
      });
    } catch (err) {
      setFeedback({
        variant: 'destructive',
        text: err instanceof Error ? err.message : 'Không cập nhật được cảnh báo.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleReviewCorrection = async (correctionId: string, approve: boolean) => {
    setBusyId(correctionId);
    setFeedback(null);
    try {
      await client.reviewCorrection({
        correctionId,
        approve,
        note: notes[correctionId],
      });
      await refresh();
      setFeedback({
        variant: 'default',
        text: approve ? 'Đã duyệt đề xuất sửa công.' : 'Đã từ chối đề xuất sửa công.',
      });
    } catch (err) {
      setFeedback({
        variant: 'destructive',
        text: err instanceof Error ? err.message : 'Không xử lý được đề xuất sửa công.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleReviewDevice = async (deviceRowId: string, approve: boolean) => {
    setBusyId(deviceRowId);
    setFeedback(null);
    try {
      await client.reviewDeviceChange({
        deviceRowId,
        approve,
        note: notes[deviceRowId],
      });
      await refresh();
      setFeedback({
        variant: 'default',
        text: approve ? 'Đã duyệt đổi thiết bị.' : 'Đã từ chối yêu cầu đổi thiết bị.',
      });
    } catch (err) {
      setFeedback({
        variant: 'destructive',
        text: err instanceof Error ? err.message : 'Không xử lý được yêu cầu đổi thiết bị.',
      });
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl py-8 text-center text-sm text-muted-foreground">
        Đang tải dữ liệu quản lý chấm công...
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-foreground">Quản lý chấm công</h1>
          <p className="text-sm text-muted-foreground">
            Cảnh báo bất thường, duyệt sửa công, duyệt đổi thiết bị và tổng hợp ngày công
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant={openAlertsCount > 0 ? 'destructive' : 'outline'}>
            {openAlertsCount} cảnh báo mở
          </Badge>
          <Badge variant={pendingCorrectionsCount > 0 ? 'accent' : 'outline'}>
            {pendingCorrectionsCount} sửa công chờ duyệt
          </Badge>
          <Badge variant={pendingDevices.length > 0 ? 'accent' : 'outline'}>
            {pendingDevices.length} thiết bị chờ duyệt
          </Badge>
        </div>
      </div>

      {feedback ? <Alert variant={feedback.variant}>{feedback.text}</Alert> : null}

      {/* 1. Cảnh báo bất thường */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldAlert className="h-4 w-4 text-destructive" aria-hidden="true" />
            Cảnh báo bất thường
          </CardTitle>
          <CardDescription>
            Xa quán, cùng thiết bị nhiều người, chấm ngoài ca hoặc thiết bị chưa đăng ký
          </CardDescription>
        </CardHeader>
        <CardContent>
          {alerts.length === 0 ? (
            <p className="text-sm text-muted-foreground">Không có cảnh báo bất thường.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {alerts.map((a) => (
                <li
                  key={a.id}
                  className="flex flex-col gap-2 rounded-lg border border-border p-3 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={a.severity === 'critical' ? 'destructive' : 'accent'}
                      >
                        {alertKindLabel(a.kind)}
                      </Badge>
                      <Badge variant={a.status === 'resolved' ? 'default' : 'outline'}>
                        {a.status === 'resolved'
                          ? 'Đã xử lý'
                          : a.status === 'acknowledged'
                            ? 'Đã xem'
                            : 'Mở'}
                      </Badge>
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {formatVnDateTime(a.createdAt)}
                    </span>
                  </div>
                  <p className="font-medium text-foreground">{a.message}</p>
                  {a.status !== 'resolved' ? (
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <Input
                        type="text"
                        placeholder="Ghi chú xử lý (tùy chọn)"
                        value={notes[a.id] ?? ''}
                        onChange={(e) =>
                          setNotes((prev) => ({ ...prev, [a.id]: e.target.value }))
                        }
                      />
                      <div className="flex gap-2">
                        {a.status === 'open' ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busyId === a.id}
                            onClick={() => handleResolveAlert(a.id, 'acknowledged')}
                          >
                            Đã xem
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          size="sm"
                          disabled={busyId === a.id}
                          onClick={() => handleResolveAlert(a.id, 'resolved')}
                        >
                          Đánh dấu đã xử lý
                        </Button>
                      </div>
                    </div>
                  ) : a.resolutionNote ? (
                    <p className="text-xs text-muted-foreground">
                      Ghi chú xử lý: {a.resolutionNote}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* 2. Duyệt đề xuất sửa công */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <AlertTriangle className="h-4 w-4 text-accent" aria-hidden="true" />
            Đề xuất sửa công
          </CardTitle>
          <CardDescription>
            Đối chiếu giá trị cũ và mới. Kỳ lương đã khóa sẽ tự động chặn phê duyệt.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {corrections.length === 0 ? (
            <p className="text-sm text-muted-foreground">Chưa có đề xuất sửa công.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {corrections.map((c) => {
                const isLocked = lockedDayKeys.has(`${c.userId}:${c.workDate}`);
                return (
                  <li
                    key={c.id}
                    className="flex flex-col gap-2 rounded-lg border border-border p-3 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">
                        Ngày {c.workDate} · NV {c.userId.slice(0, 8)}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {isLocked ? (
                          <Badge variant="outline" className="gap-1">
                            <Lock className="h-3 w-3" aria-hidden="true" />
                            Kỳ lương đã khóa
                          </Badge>
                        ) : null}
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
                    </div>
                    <div className="grid grid-cols-1 gap-2 rounded-md bg-muted/50 p-2 text-xs sm:grid-cols-2">
                      <div>
                        <span className="font-medium text-muted-foreground">Giá trị cũ: </span>
                        {formatVnTime(c.oldValues.first_in_at)} –{' '}
                        {formatVnTime(c.oldValues.last_out_at)}
                      </div>
                      <div>
                        <span className="font-medium text-foreground">Giá trị mới: </span>
                        {formatVnTime(c.newValues.first_in_at)} –{' '}
                        {formatVnTime(c.newValues.last_out_at)}
                      </div>
                    </div>
                    <p className="text-xs text-foreground">Lý do: {c.reason}</p>
                    {c.status === 'pending' ? (
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <Input
                          type="text"
                          placeholder="Ghi chú duyệt (tùy chọn)"
                          value={notes[c.id] ?? ''}
                          onChange={(e) =>
                            setNotes((prev) => ({ ...prev, [c.id]: e.target.value }))
                          }
                          disabled={isLocked}
                        />
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            size="sm"
                            disabled={busyId === c.id || isLocked}
                            onClick={() => handleReviewCorrection(c.id, true)}
                          >
                            <Check className="h-4 w-4" aria-hidden="true" />
                            Duyệt sửa công
                          </Button>
                          <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            disabled={busyId === c.id || isLocked}
                            onClick={() => handleReviewCorrection(c.id, false)}
                          >
                            <X className="h-4 w-4" aria-hidden="true" />
                            Từ chối
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* 3. Duyệt đổi thiết bị */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Smartphone className="h-4 w-4 text-accent" aria-hidden="true" />
            Yêu cầu đổi thiết bị chờ duyệt
          </CardTitle>
        </CardHeader>
        <CardContent>
          {pendingDevices.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Không có yêu cầu đổi thiết bị đang chờ.
            </p>
          ) : (
            <ul className="flex flex-col gap-3">
              {pendingDevices.map((d) => (
                <li
                  key={d.id}
                  className="flex flex-col gap-2 rounded-lg border border-border p-3 text-sm sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="font-semibold">
                      {d.deviceLabel ?? 'Thiết bị mới'} · NV {d.userId.slice(0, 8)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Mã thiết bị: {d.deviceId.slice(0, 16)} · Yêu cầu lúc{' '}
                      {formatVnDateTime(d.requestedAt)}
                    </p>
                    {d.note ? (
                      <p className="text-xs text-destructive">{d.note}</p>
                    ) : null}
                  </div>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      disabled={busyId === d.id}
                      onClick={() => handleReviewDevice(d.id, true)}
                    >
                      Duyệt thiết bị
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busyId === d.id}
                      onClick={() => handleReviewDevice(d.id, false)}
                    >
                      Từ chối
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* 4. Tổng hợp công ngày chi nhánh */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <Clock className="h-4 w-4 text-accent" aria-hidden="true" />
            Tổng hợp ngày công chi nhánh
          </CardTitle>
        </CardHeader>
        <CardContent>
          {days.length === 0 ? (
            <p className="text-sm text-muted-foreground">Chưa có dữ liệu ngày công.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border text-xs text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3">Ngày</th>
                    <th className="py-2 pr-3">NV</th>
                    <th className="py-2 pr-3">Vào – Ra</th>
                    <th className="py-2 pr-3">Làm / OT / Đêm</th>
                    <th className="py-2 pr-3">Muộn / Sớm</th>
                    <th className="py-2">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {days.map((d) => (
                    <tr key={d.id}>
                      <td className="py-2 pr-3 font-medium">{d.workDate}</td>
                      <td className="py-2 pr-3 text-xs text-muted-foreground">
                        {d.userId.slice(0, 8)}
                      </td>
                      <td className="py-2 pr-3">
                        {formatVnTime(d.firstInAt)} – {formatVnTime(d.lastOutAt)}
                      </td>
                      <td className="py-2 pr-3">
                        {formatMinutesToHours(d.workedMinutes)} /{' '}
                        {formatMinutesToHours(d.otMinutes)} /{' '}
                        {formatMinutesToHours(d.nightMinutes)}
                      </td>
                      <td className="py-2 pr-3">
                        {d.lateMinutes}p / {d.earlyLeaveMinutes}p
                      </td>
                      <td className="py-2">
                        <div className="flex items-center gap-1.5">
                          <Badge
                            variant={
                              d.missingPunchOut
                                ? 'accent'
                                : d.status === 'complete' || d.status === 'adjusted'
                                  ? 'default'
                                  : 'outline'
                            }
                          >
                            {d.missingPunchOut
                              ? 'Thiếu ra'
                              : d.status === 'adjusted'
                                ? 'Đã sửa'
                                : d.status === 'complete'
                                  ? 'Đủ công'
                                  : 'Mở'}
                          </Badge>
                          {d.isLocked ? (
                            <Lock
                              className="h-3.5 w-3.5 text-muted-foreground"
                              aria-label="Đã khóa"
                            />
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
