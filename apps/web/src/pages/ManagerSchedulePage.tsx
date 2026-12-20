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
  buildVietnamIso,
  evaluateUserScheduleCompliance,
  formatVietnamHm,
  getMondayDateKey,
  toVietnamDateKey,
  type ScheduleViolation,
  type WorkingTimeLegalParam,
} from '../features/scheduling/schedule-rules';
import { useScheduling } from '../features/scheduling/scheduling-context';
import {
  shiftSaveFormSchema,
  shiftTemplateSchema,
  type BranchCoworker,
  type LeaveRequestRecord,
  type ShiftRecord,
  type ShiftSwapRecord,
  type ShiftTemplateRecord,
} from '../features/scheduling/types';

const DAY_LABELS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

const LEAVE_KIND_LABEL: Record<string, string> = {
  annual: 'Phép năm',
  sick: 'Nghỉ ốm',
  unpaid: 'Không lương',
  other: 'Khác',
};

const STATUS_LABEL: Record<string, string> = {
  draft: 'Nháp',
  published: 'Đã công bố',
  cancelled: 'Đã hủy',
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt',
  rejected: 'Từ chối',
};

function monthRangeForWeek(weekStart: string): { startIso: string; endIso: string } {
  const ym = weekStart.slice(0, 7);
  const parts = ym.split('-').map(Number);
  const y = parts[0] ?? 2026;
  const m = parts[1] ?? 1;
  const nextMonth = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  const firstOfMonth = `${ym}-01`;
  const rangeStart = firstOfMonth < weekStart ? firstOfMonth : weekStart;
  const weekEnd = addDaysToDateKey(weekStart, 7);
  const rangeEnd = nextMonth > weekEnd ? nextMonth : weekEnd;
  return {
    startIso: `${rangeStart}T00:00:00+07:00`,
    endIso: `${rangeEnd}T00:00:00+07:00`,
  };
}

function buildShiftIsoPair(dateKey: string, startHm: string, endHm: string): { startAt: string; endAt: string } {
  const endDate = endHm <= startHm ? addDaysToDateKey(dateKey, 1) : dateKey;
  return {
    startAt: buildVietnamIso(dateKey, startHm),
    endAt: buildVietnamIso(endDate, endHm),
  };
}

interface ShiftFormState {
  shiftId: string | null;
  status: 'draft' | 'published';
  userId: string;
  date: string;
  templateId: string;
  startTime: string;
  endTime: string;
  roleLabel: string;
  note: string;
  changeReason: string;
}

export default function ManagerSchedulePage() {
  const { state } = useAuth();
  const { client } = useScheduling();
  const profile = state.profile;
  const branchId = profile?.branchId ?? '';

  const [weekStart, setWeekStart] = useState(() => getMondayDateKey(Date.now()));
  const [coworkers, setCoworkers] = useState<BranchCoworker[]>([]);
  const [legalParam, setLegalParam] = useState<WorkingTimeLegalParam | null>(null);
  const [templates, setTemplates] = useState<ShiftTemplateRecord[]>([]);
  const [shifts, setShifts] = useState<ShiftRecord[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequestRecord[]>([]);
  const [swaps, setSwaps] = useState<ShiftSwapRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dragShiftId, setDragShiftId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<
    { kind: 'draft_shift' | 'template'; id: string; label: string } | null
  >(null);

  const [form, setForm] = useState<ShiftFormState>({
    shiftId: null,
    status: 'draft',
    userId: '',
    date: weekStart,
    templateId: '',
    startTime: '07:00',
    endTime: '15:00',
    roleLabel: '',
    note: '',
    changeReason: '',
  });
  const [tplName, setTplName] = useState('');
  const [tplStart, setTplStart] = useState('07:00');
  const [tplEnd, setTplEnd] = useState('15:00');
  const [tplRole, setTplRole] = useState('');

  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDaysToDateKey(weekStart, i)),
    [weekStart],
  );
  const weekDaySet = useMemo(() => new Set(weekDays), [weekDays]);

  const coworkerNameById = useMemo(
    () => new Map(coworkers.map((c) => [c.id, c.fullName])),
    [coworkers],
  );

  const loadAll = useCallback(async () => {
    if (!branchId) return;
    setLoading(true);
    setError(null);
    try {
      const { startIso, endIso } = monthRangeForWeek(weekStart);
      const [cw, lp, tpls, sh, lv, sw] = await Promise.all([
        client.listCoworkers(branchId),
        client.getWorkingTimeLegalParam(),
        client.listTemplates(branchId),
        client.listShifts(startIso, endIso, branchId),
        client.listLeaveRequests(branchId),
        client.listShiftSwaps(branchId),
      ]);
      setCoworkers(cw);
      setLegalParam(lp);
      setTemplates(tpls);
      setShifts(sh);
      setLeaves(lv);
      setSwaps(sw);
      setForm((prev) => ({
        ...prev,
        userId: prev.userId || cw[0]?.id || '',
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được dữ liệu lịch');
    } finally {
      setLoading(false);
    }
  }, [branchId, client, weekStart]);

  const realtimeManager = useRealtimeManager();

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useRealtimeTables(
    'workforce',
    ['shifts', 'leave_requests', 'shift_swaps'],
    () => {
      setNotice('Lịch làm việc / đơn nghỉ phép vừa được cập nhật.');
      void loadAll();
    },
    Boolean(branchId),
  );

  // Fallback for mock-client unit tests without live Supabase RealtimeManager
  useEffect(() => {
    if (!branchId || realtimeManager) return;
    return client.subscribeChanges(branchId, (ev) => {
      setNotice(ev.summary);
      void loadAll();
    });
  }, [branchId, client, loadAll, realtimeManager]);

  const weekShifts = useMemo(
    () => shifts.filter((s) => weekDaySet.has(toVietnamDateKey(s.startAt))),
    [shifts, weekDaySet],
  );

  const draftCount = useMemo(
    () => weekShifts.filter((s) => s.status === 'draft').length,
    [weekShifts],
  );

  const complianceByUser = useMemo(() => {
    const map = new Map<string, ReturnType<typeof evaluateUserScheduleCompliance>>();
    for (const c of coworkers) {
      map.set(
        c.id,
        evaluateUserScheduleCompliance({
          userId: c.id,
          shifts,
          approvedLeaves: leaves,
          legalParam,
          weekStartDate: weekStart,
        }),
      );
    }
    return map;
  }, [coworkers, shifts, leaves, legalParam, weekStart]);

  const allViolations = useMemo(() => {
    const list: Array<ScheduleViolation & { userName: string }> = [];
    for (const [uid, res] of complianceByUser.entries()) {
      const userName = coworkerNameById.get(uid) ?? uid.slice(0, 8);
      for (const v of res.violations) {
        list.push({ ...v, userName });
      }
    }
    return list;
  }, [complianceByUser, coworkerNameById]);

  const shiftById = useMemo(() => new Map(shifts.map((s) => [s.id, s])), [shifts]);

  function openNewShift(userId: string, dateKey: string) {
    setError(null);
    setForm({
      shiftId: null,
      status: 'draft',
      userId,
      date: dateKey,
      templateId: '',
      startTime: '07:00',
      endTime: '15:00',
      roleLabel: '',
      note: '',
      changeReason: '',
    });
  }

  function openEditShift(shift: ShiftRecord, overrideUserId?: string, overrideDate?: string) {
    setError(null);
    setForm({
      shiftId: shift.id,
      status: shift.status === 'published' ? 'published' : 'draft',
      userId: overrideUserId ?? shift.userId,
      date: overrideDate ?? toVietnamDateKey(shift.startAt),
      templateId: shift.templateId ?? '',
      startTime: formatVietnamHm(shift.startAt),
      endTime: formatVietnamHm(shift.endAt),
      roleLabel: shift.roleLabel ?? '',
      note: shift.note ?? '',
      changeReason: '',
    });
  }

  function applyTemplate(tplId: string) {
    const tpl = templates.find((t) => t.id === tplId);
    if (!tpl) {
      setForm((prev) => ({ ...prev, templateId: '' }));
      return;
    }
    setForm((prev) => ({
      ...prev,
      templateId: tpl.id,
      startTime: tpl.startTime,
      endTime: tpl.endTime,
      roleLabel: tpl.roleLabel ?? prev.roleLabel,
    }));
  }

  async function handleSaveShift(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const parsed = shiftSaveFormSchema.safeParse(form);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Thông tin ca không hợp lệ');
      return;
    }
    if (form.shiftId && form.status === 'published') {
      const reason = form.changeReason.trim();
      if (reason.length < 3) {
        setError('Ca đã công bố: bắt buộc lý do thay đổi (tối thiểu 3 ký tự).');
        return;
      }
    }
    setBusy(true);
    try {
      const { startAt, endAt } = buildShiftIsoPair(form.date, form.startTime, form.endTime);
      await client.saveShift({
        shiftId: form.shiftId,
        branchId,
        userId: form.userId,
        startAt,
        endAt,
        templateId: form.templateId || null,
        roleLabel: form.roleLabel || null,
        note: form.note || null,
        changeReason: form.changeReason.trim() || null,
      });
      setNotice(form.shiftId ? 'Đã cập nhật ca làm việc.' : 'Đã thêm ca nháp mới.');
      openNewShift(form.userId, form.date);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu ca (kiểm tra trùng ca).');
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteOrCancelShift() {
    if (!form.shiftId) return;
    setError(null);
    setBusy(true);
    try {
      if (form.status === 'draft') {
        await client.deleteDraftShift(form.shiftId);
        setNotice('Đã xóa ca nháp.');
      } else {
        const reason = form.changeReason.trim();
        if (reason.length < 3) {
          setError('Ca đã công bố: bắt buộc lý do hủy (tối thiểu 3 ký tự).');
          setBusy(false);
          return;
        }
        await client.cancelShift(form.shiftId, reason);
        setNotice('Đã hủy ca công bố và lưu vết.');
      }
      openNewShift(form.userId, form.date);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể hủy/xóa ca.');
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setError(null);
    setBusy(true);
    try {
      if (deleteTarget.kind === 'draft_shift') {
        await client.deleteDraftShift(deleteTarget.id);
        openNewShift(form.userId, form.date);
        setNotice('Đã xóa ca nháp.');
      } else {
        await client.deleteTemplate(deleteTarget.id);
        setNotice('Đã xóa mẫu ca.');
      }
      setDeleteTarget(null);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa dữ liệu.');
    } finally {
      setBusy(false);
    }
  }

  async function handleDropOnCell(targetUserId: string, targetDate: string) {
    if (!dragShiftId) return;
    const shift = shiftById.get(dragShiftId);
    setDragShiftId(null);
    if (!shift) return;
    if (shift.userId === targetUserId && toVietnamDateKey(shift.startAt) === targetDate) return;

    if (shift.status === 'published') {
      openEditShift(shift, targetUserId, targetDate);
      setNotice('Ca đã công bố: nhập lý do thay đổi ở biểu mẫu để xác nhận chuyển ca.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const startHm = formatVietnamHm(shift.startAt);
      const endHm = formatVietnamHm(shift.endAt);
      const { startAt, endAt } = buildShiftIsoPair(targetDate, startHm, endHm);
      await client.saveShift({
        shiftId: shift.id,
        branchId,
        userId: targetUserId,
        startAt,
        endAt,
        templateId: shift.templateId,
        roleLabel: shift.roleLabel,
        note: shift.note,
      });
      setNotice('Đã chuyển ca nháp bằng kéo-thả.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể chuyển ca (có thể trùng giờ).');
    } finally {
      setBusy(false);
    }
  }

  async function handleCopyPreviousWeek() {
    setBusy(true);
    setError(null);
    try {
      const count = await client.copyPreviousWeek(branchId, weekStart);
      setNotice(`Đã sao chép ${count} ca từ tuần trước (trạng thái Nháp).`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không sao chép được tuần trước.');
    } finally {
      setBusy(false);
    }
  }

  async function handlePublishWeek() {
    setBusy(true);
    setError(null);
    try {
      const count = await client.publishWeek(branchId, weekStart);
      setNotice(`Đã công bố ${count} ca cho tuần ${weekStart}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể công bố tuần.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateTemplate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const parsed = shiftTemplateSchema.safeParse({
      name: tplName,
      startTime: tplStart,
      endTime: tplEnd,
      roleLabel: tplRole,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Mẫu ca không hợp lệ');
      return;
    }
    setBusy(true);
    try {
      await client.createTemplate({
        branchId,
        name: parsed.data.name,
        startTime: parsed.data.startTime,
        endTime: parsed.data.endTime,
        roleLabel: parsed.data.roleLabel || null,
      });
      setTplName('');
      setTplRole('');
      setNotice('Đã thêm mẫu ca mới.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tạo được mẫu ca.');
    } finally {
      setBusy(false);
    }
  }

  async function handleReviewLeave(leaveId: string, approved: boolean) {
    setBusy(true);
    setError(null);
    try {
      await client.reviewLeaveRequest(leaveId, approved, undefined);
      setNotice(approved ? 'Đã duyệt nghỉ phép và tự cập nhật lịch.' : 'Đã từ chối đơn nghỉ.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không xử lý được đơn nghỉ.');
    } finally {
      setBusy(false);
    }
  }

  async function handleReviewSwap(swapId: string, approved: boolean) {
    setBusy(true);
    setError(null);
    try {
      await client.reviewShiftSwap(swapId, approved, undefined);
      setNotice(approved ? 'Đã duyệt đổi ca và hoán đổi lịch.' : 'Đã từ chối yêu cầu đổi ca.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không duyệt được đổi ca (có thể trùng ca).');
    } finally {
      setBusy(false);
    }
  }

  const pendingLeaves = leaves.filter((l) => l.status === 'pending');
  const pendingSwaps = swaps.filter((s) => s.status === 'pending');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">Xếp lịch &amp; duyệt nghỉ / đổi ca</h1>
          <p className="text-sm text-muted-foreground">
            Tuần {weekStart} → {weekDays[6]} · {draftCount > 0 ? `${draftCount} ca nháp` : 'Đã công bố đủ'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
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
            onClick={() => setWeekStart(getMondayDateKey(Date.now()))}
          >
            Tuần này
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => setWeekStart(addDaysToDateKey(weekStart, 7))}
          >
            Tuần sau
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="min-h-11"
            disabled={busy}
            onClick={() => void handleCopyPreviousWeek()}
          >
            Sao chép tuần trước
          </Button>
          <Button
            type="button"
            className="min-h-11"
            disabled={busy}
            onClick={() => void handlePublishWeek()}
          >
            Công bố tuần ({draftCount})
          </Button>
        </div>
      </div>

      {error && <Alert variant="destructive">{error}</Alert>}
      {notice && <Alert variant="default">{notice}</Alert>}

      {allViolations.length > 0 && (
        <Alert variant={allViolations.some((v) => v.blocking) ? 'destructive' : 'default'}>
          <div className="space-y-1 text-sm">
            <p className="font-medium">
              Cảnh báo quy tắc giờ làm ({allViolations.length})
              {legalParam?.needsVerification
                ? ' — Tham số luật đang ở trạng thái cần xác minh (cảnh báo mềm, không chặn xếp ca).'
                : ''}
            </p>
            <ul className="list-disc pl-5">
              {allViolations.slice(0, 8).map((v, i) => (
                <li key={`${v.userId}-${v.code}-${i}`}>
                  <strong>{v.userName}:</strong> {v.message}
                </li>
              ))}
            </ul>
          </div>
        </Alert>
      )}

      {/* Lưới tuần Desktop (kéo-thả) */}
      <Card className="hidden md:block">
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Lưới lịch tuần (kéo-thả ca sang ô khác)</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {loading ? (
            <p className="py-4 text-sm text-muted-foreground">Đang tải lịch...</p>
          ) : (
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b">
                  <th className="p-2 text-left font-medium">Nhân viên</th>
                  {weekDays.map((day, idx) => (
                    <th key={day} className="p-2 text-left font-medium">
                      {DAY_LABELS[idx]} ({day.slice(5)})
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {coworkers.map((cw) => {
                  const comp = complianceByUser.get(cw.id);
                  return (
                    <tr key={cw.id} className="border-b align-top">
                      <td className="w-40 p-2">
                        <div className="font-medium">{cw.fullName}</div>
                        <div className="text-xs text-muted-foreground">
                          {comp?.weeklyHours ?? 0}h/tuần · OT {comp?.monthlyOtHours ?? 0}h/tháng
                        </div>
                        {(comp?.violations.length ?? 0) > 0 && (
                          <Badge variant={comp?.hasBlockingViolations ? 'destructive' : 'secondary'}>
                            {comp?.violations.length} cảnh báo
                          </Badge>
                        )}
                      </td>
                      {weekDays.map((day) => {
                        const cellShifts = weekShifts.filter(
                          (s) => s.userId === cw.id && toVietnamDateKey(s.startAt) === day,
                        );
                        return (
                          <td
                            key={day}
                            onDragOver={(ev) => ev.preventDefault()}
                            onDrop={() => void handleDropOnCell(cw.id, day)}
                            className="min-w-28 border-l p-1.5"
                          >
                            <div className="space-y-1">
                              {cellShifts.map((s) => (
                                <button
                                  key={s.id}
                                  type="button"
                                  draggable
                                  onDragStart={() => setDragShiftId(s.id)}
                                  onClick={() => openEditShift(s)}
                                  className="w-full cursor-pointer rounded border bg-card p-1.5 text-left text-xs hover:bg-muted"
                                >
                                  <div className="font-medium">
                                    {formatVietnamHm(s.startAt)}–{formatVietnamHm(s.endAt)}
                                  </div>
                                  <div className="flex items-center justify-between gap-1 text-[11px] text-muted-foreground">
                                    <span>{s.roleLabel || 'Ca làm'}</span>
                                    <Badge
                                      variant={s.status === 'published' ? 'default' : 'secondary'}
                                    >
                                      {STATUS_LABEL[s.status]}
                                    </Badge>
                                  </div>
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() => openNewShift(cw.id, day)}
                                className="w-full cursor-pointer rounded border border-dashed py-1 text-xs text-muted-foreground hover:bg-muted"
                              >
                                + Ca
                              </button>
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {/* Danh sách Mobile */}
      <div className="space-y-3 md:hidden">
        {weekDays.map((day, idx) => {
          const dayShifts = weekShifts.filter((s) => toVietnamDateKey(s.startAt) === day);
          return (
            <Card key={day}>
              <CardHeader className="flex-row items-center justify-between py-3">
                <CardTitle className="text-sm">
                  {DAY_LABELS[idx]} · {day}
                </CardTitle>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => openNewShift(coworkers[0]?.id ?? '', day)}
                >
                  + Thêm ca
                </Button>
              </CardHeader>
              <CardContent className="space-y-2 pt-0">
                {dayShifts.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Chưa có ca.</p>
                ) : (
                  dayShifts.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => openEditShift(s)}
                      className="flex min-h-11 w-full cursor-pointer items-center justify-between rounded border p-2 text-left text-sm"
                    >
                      <div>
                        <div className="font-medium">
                          {coworkerNameById.get(s.userId) ?? 'Nhân viên'} ·{' '}
                          {formatVietnamHm(s.startAt)}–{formatVietnamHm(s.endAt)}
                        </div>
                        <div className="text-xs text-muted-foreground">{s.roleLabel || 'Ca làm'}</div>
                      </div>
                      <Badge variant={s.status === 'published' ? 'default' : 'secondary'}>
                        {STATUS_LABEL[s.status]}
                      </Badge>
                    </button>
                  ))
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Form thêm / sửa ca + mẫu ca */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">
              {form.shiftId
                ? `Sửa ca (${STATUS_LABEL[form.status]})`
                : 'Thêm ca mới (Nháp)'}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleSaveShift(e)} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label htmlFor="shift-user">Nhân viên</Label>
                  <select
                    id="shift-user"
                    className="mt-1 h-11 w-full rounded-md border bg-background px-3 text-sm"
                    value={form.userId}
                    onChange={(e) => setForm((p) => ({ ...p, userId: e.target.value }))}
                  >
                    {coworkers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.fullName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label htmlFor="shift-date">Ngày làm việc</Label>
                  <Input
                    id="shift-date"
                    type="date"
                    className="mt-1 h-11"
                    value={form.date}
                    onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
                  />
                </div>
                <div>
                  <Label htmlFor="shift-tpl">Mẫu ca</Label>
                  <select
                    id="shift-tpl"
                    className="mt-1 h-11 w-full rounded-md border bg-background px-3 text-sm"
                    value={form.templateId}
                    onChange={(e) => applyTemplate(e.target.value)}
                  >
                    <option value="">-- Tự nhập giờ --</option>
                    {templates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.startTime}–{t.endTime})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label htmlFor="shift-role">Vị trí</Label>
                  <Input
                    id="shift-role"
                    className="mt-1 h-11"
                    placeholder="Pha chế / Phục vụ / Thu ngân"
                    value={form.roleLabel}
                    onChange={(e) => setForm((p) => ({ ...p, roleLabel: e.target.value }))}
                  />
                </div>
                <div>
                  <Label htmlFor="shift-start">Giờ bắt đầu</Label>
                  <Input
                    id="shift-start"
                    type="time"
                    className="mt-1 h-11"
                    value={form.startTime}
                    onChange={(e) => setForm((p) => ({ ...p, startTime: e.target.value }))}
                  />
                </div>
                <div>
                  <Label htmlFor="shift-end">Giờ kết thúc</Label>
                  <Input
                    id="shift-end"
                    type="time"
                    className="mt-1 h-11"
                    value={form.endTime}
                    onChange={(e) => setForm((p) => ({ ...p, endTime: e.target.value }))}
                  />
                </div>
              </div>

              {form.shiftId && form.status === 'published' && (
                <div>
                  <Label htmlFor="shift-reason">Lý do thay đổi sau công bố (bắt buộc)</Label>
                  <Input
                    id="shift-reason"
                    className="mt-1 h-11"
                    placeholder="Nhập lý do sửa/hủy ca đã công bố (lưu vết audit)"
                    value={form.changeReason}
                    onChange={(e) => setForm((p) => ({ ...p, changeReason: e.target.value }))}
                  />
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                <Button type="submit" className="min-h-11" disabled={busy}>
                  Lưu ca
                </Button>
                {form.shiftId && (
                  <>
                    <Button
                      type="button"
                      variant="destructive"
                      className="min-h-11"
                      disabled={busy}
                      onClick={() =>
                        form.status === 'draft'
                          ? setDeleteTarget({ kind: 'draft_shift', id: form.shiftId!, label: 'ca nháp' })
                          : void handleDeleteOrCancelShift()
                      }
                    >
                      {form.status === 'draft' ? 'Xóa ca nháp' : 'Hủy ca'}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      onClick={() => openNewShift(form.userId, form.date)}
                    >
                      Hủy chọn
                    </Button>
                  </>
                )}
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Mẫu ca chi nhánh</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {templates.map((t) => (
                <div key={t.id} className="flex items-center gap-2 rounded border px-2.5 py-1 text-xs">
                  <span>
                    <strong>{t.name}</strong> {t.startTime}–{t.endTime}
                  </span>
                  <Button
                    type="button"
                    className="cursor-pointer text-destructive hover:underline"
                    onClick={() => setDeleteTarget({ kind: 'template', id: t.id, label: `mẫu ca ${t.name}` })}
                  >
                    Xóa
                  </Button>
                </div>
              ))}
            </div>
            <form onSubmit={(e) => void handleCreateTemplate(e)} className="grid gap-2 sm:grid-cols-4">
              <Input
                aria-label="Tên mẫu ca"
                placeholder="Ca sáng"
                className="h-11"
                value={tplName}
                onChange={(e) => setTplName(e.target.value)}
              />
              <Input
                aria-label="Giờ bắt đầu mẫu"
                type="time"
                className="h-11"
                value={tplStart}
                onChange={(e) => setTplStart(e.target.value)}
              />
              <Input
                aria-label="Giờ kết thúc mẫu"
                type="time"
                className="h-11"
                value={tplEnd}
                onChange={(e) => setTplEnd(e.target.value)}
              />
              <Button type="submit" variant="secondary" className="min-h-11" disabled={busy}>
                Thêm mẫu
              </Button>
            </form>
          </CardContent>
        </Card>

        <ConfirmDeleteDialog
          open={deleteTarget !== null}
          title="Xác nhận xóa"
          description={
            deleteTarget
              ? `Bạn có chắc muốn xóa ${deleteTarget.label}? Hành động này không thể hoàn tác.`
              : undefined
          }
          busy={busy}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void handleConfirmDelete()}
        />
      </div>

      {/* Duyệt nghỉ phép & Đổi ca */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">
              Đơn xin nghỉ chờ duyệt ({pendingLeaves.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {pendingLeaves.length === 0 ? (
              <p className="text-sm text-muted-foreground">Không có đơn nghỉ phép chờ duyệt.</p>
            ) : (
              pendingLeaves.map((lv) => (
                <div key={lv.id} className="rounded border p-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">
                      {coworkerNameById.get(lv.userId) ?? 'Nhân viên'} · {LEAVE_KIND_LABEL[lv.kind]}
                    </span>
                    <Badge variant="secondary">{STATUS_LABEL[lv.status]}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {toVietnamDateKey(lv.startAt)} → {toVietnamDateKey(lv.endAt)} · {lv.reason}
                  </p>
                  <div className="mt-2 flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      className="min-h-11"
                      disabled={busy}
                      onClick={() => void handleReviewLeave(lv.id, true)}
                    >
                      Duyệt nghỉ
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-11"
                      disabled={busy}
                      onClick={() => void handleReviewLeave(lv.id, false)}
                    >
                      Từ chối
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">
              Yêu cầu đổi ca chờ duyệt ({pendingSwaps.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {pendingSwaps.length === 0 ? (
              <p className="text-sm text-muted-foreground">Không có yêu cầu đổi ca chờ duyệt.</p>
            ) : (
              pendingSwaps.map((sw) => {
                const reqSh = shiftById.get(sw.requesterShiftId);
                const tgtSh = sw.targetShiftId ? shiftById.get(sw.targetShiftId) : null;
                return (
                  <div key={sw.id} className="rounded border p-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">
                        {coworkerNameById.get(sw.requesterId) ?? 'NV'} ↔{' '}
                        {coworkerNameById.get(sw.targetUserId) ?? 'Đồng nghiệp'}
                      </span>
                      <Badge variant="secondary">
                        {sw.targetShiftId ? 'Đổi 2 chiều' : 'Nhường ca'}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {reqSh
                        ? `${toVietnamDateKey(reqSh.startAt)} ${formatVietnamHm(reqSh.startAt)}–${formatVietnamHm(reqSh.endAt)}`
                        : sw.requesterShiftId.slice(0, 8)}
                      {tgtSh
                        ? ` ↔ ${toVietnamDateKey(tgtSh.startAt)} ${formatVietnamHm(tgtSh.startAt)}–${formatVietnamHm(tgtSh.endAt)}`
                        : ''}
                    </p>
                    <p className="text-xs text-muted-foreground">Lý do: {sw.reason}</p>
                    <div className="mt-2 flex gap-2">
                      <Button
                        type="button"
                        size="sm"
                        className="min-h-11"
                        disabled={busy}
                        onClick={() => void handleReviewSwap(sw.id, true)}
                      >
                        Duyệt đổi ca
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="min-h-11"
                        disabled={busy}
                        onClick={() => void handleReviewSwap(sw.id, false)}
                      >
                        Từ chối
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
