import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/auth-context';
import { useRealtimeManager, useRealtimeTables } from '../realtime/RealtimeProvider';
import { Alert } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { ConfirmDeleteDialog } from '../components/ui/ConfirmDeleteDialog';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import {
  addDaysToDateKey,
  formatVietnamHm,
  getMondayDateKey,
  toVietnamDateKey,
} from '../features/scheduling/schedule-rules';
import { useScheduling } from '../features/scheduling/scheduling-context';
import {
  availabilityFormSchema,
  leaveRequestFormSchema,
  shiftSwapFormSchema,
  type AvailabilityRecord,
  type BranchCoworker,
  type LeaveKind,
  type LeaveRequestRecord,
  type ShiftRecord,
  type ShiftSwapRecord,
} from '../features/scheduling/types';

const WEEKDAYS = [
  { value: 1, label: 'Thứ 2' },
  { value: 2, label: 'Thứ 3' },
  { value: 3, label: 'Thứ 4' },
  { value: 4, label: 'Thứ 5' },
  { value: 5, label: 'Thứ 6' },
  { value: 6, label: 'Thứ 7' },
  { value: 7, label: 'Chủ nhật' },
];

const STATUS_LABEL: Record<string, string> = {
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt',
  rejected: 'Từ chối',
  cancelled: 'Đã hủy',
  published: 'Đã công bố',
};

export default function StaffShiftsPage() {
  const { state } = useAuth();
  const { client } = useScheduling();
  const profile = state.profile;
  const userId = profile?.id ?? '';
  const branchId = profile?.branchId ?? '';

  const [weekStart, setWeekStart] = useState(() => getMondayDateKey(Date.now()));
  const [scope, setScope] = useState<'mine' | 'branch'>('mine');
  const [coworkers, setCoworkers] = useState<BranchCoworker[]>([]);
  const [shifts, setShifts] = useState<ShiftRecord[]>([]);
  const [availability, setAvailability] = useState<AvailabilityRecord[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequestRecord[]>([]);
  const [swaps, setSwaps] = useState<ShiftSwapRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [realtimeNotice, setRealtimeNotice] = useState<string | null>(null);
  const [deleteAvailabilityTarget, setDeleteAvailabilityTarget] = useState<AvailabilityRecord | null>(null);

  // Form xin nghỉ
  const [leaveKind, setLeaveKind] = useState<LeaveKind>('annual');
  const [leaveStartDate, setLeaveStartDate] = useState(() => toVietnamDateKey(Date.now()));
  const [leaveEndDate, setLeaveEndDate] = useState(() => toVietnamDateKey(Date.now()));
  const [leaveReason, setLeaveReason] = useState('');

  // Form đổi ca
  const [reqShiftId, setReqShiftId] = useState('');
  const [targetUserId, setTargetUserId] = useState('');
  const [targetShiftId, setTargetShiftId] = useState('');
  const [swapReason, setSwapReason] = useState('');

  // Form giờ rảnh
  const [avWeekday, setAvWeekday] = useState(1);
  const [avStart, setAvStart] = useState('07:00');
  const [avEnd, setAvEnd] = useState('15:00');
  const [avNote, setAvNote] = useState('');

  const weekEnd = useMemo(() => addDaysToDateKey(weekStart, 7), [weekStart]);
  const coworkerNameById = useMemo(
    () => new Map(coworkers.map((c) => [c.id, c.fullName])),
    [coworkers],
  );

  const loadAll = useCallback(async () => {
    if (!branchId) return;
    setLoading(true);
    setError(null);
    try {
      const [cw, sh, av, lv, sw] = await Promise.all([
        client.listCoworkers(branchId),
        client.listShifts(`${weekStart}T00:00:00+07:00`, `${weekEnd}T00:00:00+07:00`, branchId),
        client.listAvailability(branchId),
        client.listLeaveRequests(branchId),
        client.listShiftSwaps(branchId),
      ]);
      setCoworkers(cw);
      setShifts(sh);
      setAvailability(av.filter((a) => a.userId === userId));
      setLeaves(lv);
      setSwaps(sw);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được lịch làm việc.');
    } finally {
      setLoading(false);
    }
  }, [branchId, client, userId, weekEnd, weekStart]);

  const realtimeManager = useRealtimeManager();

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useRealtimeTables(
    'workforce',
    ['shifts', 'leave_requests', 'shift_swaps'],
    () => {
      setRealtimeNotice('Lịch làm việc vừa được cập nhật tự động.');
      void loadAll();
    },
    Boolean(branchId),
  );

  // Fallback for mock-client unit tests without live Supabase RealtimeManager
  useEffect(() => {
    if (!branchId || realtimeManager) return;
    return client.subscribeChanges(branchId, (ev) => {
      setRealtimeNotice(ev.summary);
      void loadAll();
    });
  }, [branchId, client, loadAll, realtimeManager]);

  const publishedShifts = useMemo(
    () => shifts.filter((s) => s.status === 'published'),
    [shifts],
  );
  const myShifts = useMemo(
    () => publishedShifts.filter((s) => s.userId === userId),
    [publishedShifts, userId],
  );
  const visibleShifts = scope === 'mine' ? myShifts : publishedShifts;

  const otherCoworkers = useMemo(
    () => coworkers.filter((c) => c.id !== userId),
    [coworkers, userId],
  );
  const targetCoworkerShifts = useMemo(
    () => publishedShifts.filter((s) => s.userId === targetUserId),
    [publishedShifts, targetUserId],
  );

  async function handleRequestLeave(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = leaveRequestFormSchema.safeParse({
      kind: leaveKind,
      startDate: leaveStartDate,
      endDate: leaveEndDate,
      reason: leaveReason,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Thông tin đơn nghỉ chưa hợp lệ.');
      return;
    }
    setBusy(true);
    try {
      await client.requestLeave({
        kind: parsed.data.kind,
        startAt: `${parsed.data.startDate}T00:00:00+07:00`,
        endAt: `${parsed.data.endDate}T23:59:00+07:00`,
        reason: parsed.data.reason,
      });
      setLeaveReason('');
      setRealtimeNotice('Đã gửi đơn xin nghỉ, chờ quản lý duyệt.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không gửi được đơn xin nghỉ.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRequestSwap(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = shiftSwapFormSchema.safeParse({
      requesterShiftId: reqShiftId,
      targetUserId,
      targetShiftId: targetShiftId || undefined,
      reason: swapReason,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Thông tin đổi ca chưa hợp lệ.');
      return;
    }
    setBusy(true);
    try {
      await client.requestShiftSwap({
        requesterShiftId: parsed.data.requesterShiftId,
        targetUserId: parsed.data.targetUserId,
        targetShiftId: parsed.data.targetShiftId ?? null,
        reason: parsed.data.reason,
      });
      setSwapReason('');
      setTargetShiftId('');
      setRealtimeNotice('Đã gửi yêu cầu đổi ca, chờ quản lý duyệt.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không gửi được yêu cầu đổi ca.');
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveAvailability(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = availabilityFormSchema.safeParse({
      weekday: avWeekday,
      startTime: avStart,
      endTime: avEnd,
      isAvailable: true,
      note: avNote,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Khung giờ rảnh không hợp lệ.');
      return;
    }
    setBusy(true);
    try {
      await client.saveAvailability({
        branchId,
        userId,
        weekday: parsed.data.weekday,
        startTime: parsed.data.startTime,
        endTime: parsed.data.endTime,
        isAvailable: true,
        note: parsed.data.note || null,
      });
      setAvNote('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được giờ rảnh.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteAvailability() {
    if (!deleteAvailabilityTarget) return;
    setBusy(true);
    setError(null);
    try {
      await client.deleteAvailability(deleteAvailabilityTarget.id);
      setDeleteAvailabilityTarget(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không xóa được giờ rảnh.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">Ca của tôi &amp; Lịch chi nhánh</h1>
          <p className="text-sm text-muted-foreground">
            Tuần {weekStart} → {addDaysToDateKey(weekStart, 6)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant={scope === 'mine' ? 'default' : 'outline'}
            className="min-h-11"
            onClick={() => setScope('mine')}
          >
            Ca của tôi ({myShifts.length})
          </Button>
          <Button
            type="button"
            variant={scope === 'branch' ? 'default' : 'outline'}
            className="min-h-11"
            onClick={() => setScope('branch')}
          >
            Lịch chi nhánh ({publishedShifts.length})
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => setWeekStart(addDaysToDateKey(weekStart, -7))}
          >
            Tuần trước
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => setWeekStart(addDaysToDateKey(weekStart, 7))}
          >
            Tuần sau
          </Button>
        </div>
      </div>

      {error && <Alert variant="destructive">{error}</Alert>}
      {realtimeNotice && <Alert variant="default">{realtimeNotice}</Alert>}

      {/* Danh sách ca */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">
            {scope === 'mine' ? 'Lịch ca của tôi' : 'Lịch đã công bố toàn chi nhánh'}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {loading ? (
            <p className="text-sm text-muted-foreground">Đang tải lịch...</p>
          ) : visibleShifts.length === 0 ? (
            <p className="text-sm text-muted-foreground">Chưa có ca nào được công bố trong tuần này.</p>
          ) : (
            visibleShifts.map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded border p-3 text-sm"
              >
                <div>
                  <div className="font-medium">
                    {toVietnamDateKey(s.startAt)} · {formatVietnamHm(s.startAt)}–
                    {formatVietnamHm(s.endAt)}
                    {scope === 'branch' && (
                      <span className="ml-2 text-muted-foreground">
                        ({coworkerNameById.get(s.userId) ?? 'Đồng nghiệp'})
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {s.roleLabel || 'Ca làm việc'}
                    {s.lastChangeReason ? ` · Cập nhật: ${s.lastChangeReason}` : ''}
                  </div>
                </div>
                <Badge variant="default">{STATUS_LABEL[s.status]}</Badge>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Xin nghỉ phép & Xin đổi ca */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Xin nghỉ phép</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <form onSubmit={(e) => void handleRequestLeave(e)} className="space-y-3">
              <div className="grid gap-2 sm:grid-cols-3">
                <div>
                  <Label htmlFor="leave-kind">Loại nghỉ</Label>
                  <select
                    id="leave-kind"
                    className="mt-1 h-11 w-full rounded-md border bg-background px-3 text-sm"
                    value={leaveKind}
                    onChange={(e) => setLeaveKind(e.target.value as LeaveKind)}
                  >
                    <option value="annual">Phép năm</option>
                    <option value="sick">Nghỉ ốm</option>
                    <option value="unpaid">Không lương</option>
                    <option value="other">Khác</option>
                  </select>
                </div>
                <div>
                  <Label htmlFor="leave-start">Từ ngày</Label>
                  <Input
                    id="leave-start"
                    type="date"
                    className="mt-1 h-11"
                    value={leaveStartDate}
                    onChange={(e) => setLeaveStartDate(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="leave-end">Đến ngày</Label>
                  <Input
                    id="leave-end"
                    type="date"
                    className="mt-1 h-11"
                    value={leaveEndDate}
                    onChange={(e) => setLeaveEndDate(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="leave-reason">Lý do xin nghỉ</Label>
                <Input
                  id="leave-reason"
                  className="mt-1 h-11"
                  placeholder="Nhập lý do (tối thiểu 3 ký tự)"
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                />
              </div>
              <Button type="submit" className="min-h-11" disabled={busy}>
                Gửi đơn xin nghỉ
              </Button>
            </form>

            {leaves.length > 0 && (
              <div className="space-y-1.5 border-t pt-2">
                {leaves.slice(0, 5).map((lv) => (
                  <div key={lv.id} className="flex items-center justify-between text-xs">
                    <span>
                      {toVietnamDateKey(lv.startAt)} → {toVietnamDateKey(lv.endAt)}: {lv.reason}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="secondary">{STATUS_LABEL[lv.status]}</Badge>
                      {lv.status === 'pending' && (
                        <button
                          type="button"
                          className="cursor-pointer text-destructive hover:underline"
                          onClick={() => void client.cancelLeaveRequest(lv.id).then(loadAll)}
                        >
                          Hủy
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Xin đổi ca (1 chiều / 2 chiều)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <form onSubmit={(e) => void handleRequestSwap(e)} className="space-y-3">
              <div>
                <Label htmlFor="swap-my-shift">Ca muốn đổi</Label>
                <select
                  id="swap-my-shift"
                  className="mt-1 h-11 w-full rounded-md border bg-background px-3 text-sm"
                  value={reqShiftId}
                  onChange={(e) => setReqShiftId(e.target.value)}
                >
                  <option value="">-- Chọn ca của tôi --</option>
                  {myShifts.map((s) => (
                    <option key={s.id} value={s.id}>
                      {toVietnamDateKey(s.startAt)} {formatVietnamHm(s.startAt)}–
                      {formatVietnamHm(s.endAt)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <Label htmlFor="swap-target-user">Đồng nghiệp</Label>
                  <select
                    id="swap-target-user"
                    className="mt-1 h-11 w-full rounded-md border bg-background px-3 text-sm"
                    value={targetUserId}
                    onChange={(e) => {
                      setTargetUserId(e.target.value);
                      setTargetShiftId('');
                    }}
                  >
                    <option value="">-- Chọn đồng nghiệp --</option>
                    {otherCoworkers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.fullName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label htmlFor="swap-target-shift">Ca đổi lại (tùy chọn — 2 chiều)</Label>
                  <select
                    id="swap-target-shift"
                    className="mt-1 h-11 w-full rounded-md border bg-background px-3 text-sm"
                    value={targetShiftId}
                    onChange={(e) => setTargetShiftId(e.target.value)}
                  >
                    <option value="">Nhường ca (1 chiều)</option>
                    {targetCoworkerShifts.map((s) => (
                      <option key={s.id} value={s.id}>
                        {toVietnamDateKey(s.startAt)} {formatVietnamHm(s.startAt)}–
                        {formatVietnamHm(s.endAt)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <Label htmlFor="swap-reason">Lý do đổi ca</Label>
                <Input
                  id="swap-reason"
                  className="mt-1 h-11"
                  placeholder="Nhập lý do đổi ca (tối thiểu 3 ký tự)"
                  value={swapReason}
                  onChange={(e) => setSwapReason(e.target.value)}
                />
              </div>
              <Button type="submit" className="min-h-11" disabled={busy}>
                Gửi yêu cầu đổi ca
              </Button>
            </form>

            {swaps.length > 0 && (
              <div className="space-y-1.5 border-t pt-2">
                {swaps.slice(0, 5).map((sw) => (
                  <div key={sw.id} className="flex items-center justify-between text-xs">
                    <span>
                      {coworkerNameById.get(sw.requesterId) ?? 'NV'} ↔{' '}
                      {coworkerNameById.get(sw.targetUserId) ?? 'ĐN'} ({sw.reason})
                    </span>
                    <Badge variant="secondary">{STATUS_LABEL[sw.status]}</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Đăng ký giờ rảnh */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Đăng ký khung giờ có thể làm</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <form onSubmit={(e) => void handleSaveAvailability(e)} className="grid gap-2 sm:grid-cols-5">
            <select
              aria-label="Thứ trong tuần"
              className="h-11 rounded-md border bg-background px-3 text-sm"
              value={avWeekday}
              onChange={(e) => setAvWeekday(Number(e.target.value))}
            >
              {WEEKDAYS.map((w) => (
                <option key={w.value} value={w.value}>
                  {w.label}
                </option>
              ))}
            </select>
            <Input
              aria-label="Rảnh từ"
              type="time"
              className="h-11"
              value={avStart}
              onChange={(e) => setAvStart(e.target.value)}
            />
            <Input
              aria-label="Rảnh đến"
              type="time"
              className="h-11"
              value={avEnd}
              onChange={(e) => setAvEnd(e.target.value)}
            />
            <Input
              aria-label="Ghi chú giờ rảnh"
              placeholder="Ghi chú (tùy chọn)"
              className="h-11"
              value={avNote}
              onChange={(e) => setAvNote(e.target.value)}
            />
            <Button type="submit" variant="secondary" className="min-h-11" disabled={busy}>
              Lưu giờ rảnh
            </Button>
          </form>
          {availability.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {availability.map((a) => (
                <div key={a.id} className="flex items-center gap-2 rounded border px-2.5 py-1 text-xs">
                  <span>
                    {WEEKDAYS.find((w) => w.value === a.weekday)?.label}: {a.startTime}–{a.endTime}
                  </span>
                  <button
                    type="button"
                    className="cursor-pointer text-destructive hover:underline"
                    onClick={() => setDeleteAvailabilityTarget(a)}
                  >
                    Xóa
                  </button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      <ConfirmDeleteDialog
        open={deleteAvailabilityTarget !== null}
        title="Xóa khung giờ rảnh"
        description="Bạn có chắc muốn xóa khung giờ rảnh này? Hành động này không thể hoàn tác."
        busy={busy}
        onCancel={() => setDeleteAvailabilityTarget(null)}
        onConfirm={() => void handleDeleteAvailability()}
      />
    </div>
  );
}
