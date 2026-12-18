import type { SupabaseClient } from '@supabase/supabase-js';
import type { WorkingTimeLegalParam, WorkingTimeThresholds } from './schedule-rules';
import type {
  AvailabilityRecord,
  BranchCoworker,
  LeaveKind,
  LeaveRequestRecord,
  LeaveStatus,
  SchedulingClient,
  ShiftRecord,
  ShiftStatus,
  ShiftSwapRecord,
  ShiftTemplateRecord,
  SwapStatus,
} from './types';

function throwIfError(error: { message: string } | null): void {
  if (error) throw new Error(error.message);
}

function trimHm(timeStr: string): string {
  return timeStr.slice(0, 5);
}

function mapTemplate(row: Record<string, unknown>): ShiftTemplateRecord {
  return {
    id: String(row.id),
    branchId: String(row.branch_id),
    name: String(row.name),
    startTime: trimHm(String(row.start_time)),
    endTime: trimHm(String(row.end_time)),
    roleLabel: row.role_label ? String(row.role_label) : null,
    isActive: Boolean(row.is_active),
  };
}

function mapShift(row: Record<string, unknown>): ShiftRecord {
  return {
    id: String(row.id),
    branchId: String(row.branch_id),
    userId: String(row.user_id),
    templateId: row.template_id ? String(row.template_id) : null,
    startAt: String(row.start_at),
    endAt: String(row.end_at),
    status: String(row.status) as ShiftStatus,
    roleLabel: row.role_label ? String(row.role_label) : null,
    note: row.note ? String(row.note) : null,
    publishedAt: row.published_at ? String(row.published_at) : null,
    lastChangeReason: row.last_change_reason ? String(row.last_change_reason) : null,
  };
}

function mapAvailability(row: Record<string, unknown>): AvailabilityRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    branchId: String(row.branch_id),
    weekday: Number(row.weekday),
    startTime: trimHm(String(row.start_time)),
    endTime: trimHm(String(row.end_time)),
    isAvailable: Boolean(row.is_available),
    note: row.note ? String(row.note) : null,
  };
}

function mapLeave(row: Record<string, unknown>): LeaveRequestRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    branchId: String(row.branch_id),
    kind: String(row.kind) as LeaveKind,
    startAt: String(row.start_at),
    endAt: String(row.end_at),
    reason: String(row.reason),
    status: String(row.status) as LeaveStatus,
    reviewNote: row.review_note ? String(row.review_note) : null,
    createdAt: String(row.created_at),
  };
}

function mapSwap(row: Record<string, unknown>): ShiftSwapRecord {
  return {
    id: String(row.id),
    branchId: String(row.branch_id),
    requesterId: String(row.requester_id),
    requesterShiftId: String(row.requester_shift_id),
    targetUserId: String(row.target_user_id),
    targetShiftId: row.target_shift_id ? String(row.target_shift_id) : null,
    reason: String(row.reason),
    status: String(row.status) as SwapStatus,
    reviewNote: row.review_note ? String(row.review_note) : null,
    createdAt: String(row.created_at),
  };
}

export function createSupabaseSchedulingClient(supabase: SupabaseClient): SchedulingClient {
  return {
    async listCoworkers(branchId) {
      const { data, error } = await supabase.rpc('list_branch_coworkers', {
        p_branch_id: branchId ?? null,
      });
      throwIfError(error);
      return ((data as Array<Record<string, unknown>> | null) ?? []).map((row) => ({
        id: String(row.id),
        fullName: String(row.full_name),
        role: String(row.role) as BranchCoworker['role'],
      }));
    },

    async getWorkingTimeLegalParam(): Promise<WorkingTimeLegalParam | null> {
      const { data, error } = await supabase
        .from('legal_params')
        .select('value, needs_verification, effective_from, note')
        .eq('key', 'working_time_rules')
        .order('effective_from', { ascending: false })
        .limit(1);
      throwIfError(error);
      const row = (data as Array<Record<string, unknown>> | null)?.[0];
      if (!row) return null;
      return {
        value: (row.value as WorkingTimeThresholds) ?? {},
        needsVerification: Boolean(row.needs_verification),
        effectiveFrom: String(row.effective_from),
        note: row.note ? String(row.note) : null,
      };
    },

    async listTemplates(branchId) {
      let query = supabase
        .from('shift_templates')
        .select('id, branch_id, name, start_time, end_time, role_label, is_active')
        .eq('is_active', true)
        .order('start_time', { ascending: true });
      if (branchId) query = query.eq('branch_id', branchId);
      const { data, error } = await query;
      throwIfError(error);
      return ((data as Array<Record<string, unknown>> | null) ?? []).map(mapTemplate);
    },

    async createTemplate(input) {
      const { data, error } = await supabase
        .from('shift_templates')
        .insert({
          branch_id: input.branchId,
          name: input.name.trim(),
          start_time: input.startTime,
          end_time: input.endTime,
          role_label: input.roleLabel?.trim() || null,
        })
        .select('id, branch_id, name, start_time, end_time, role_label, is_active')
        .single();
      throwIfError(error);
      return mapTemplate(data as Record<string, unknown>);
    },

    async deleteTemplate(templateId) {
      const { error } = await supabase.from('shift_templates').delete().eq('id', templateId);
      throwIfError(error);
    },

    async listShifts(rangeStartIso, rangeEndIso, branchId) {
      let query = supabase
        .from('shifts')
        .select(
          'id, branch_id, user_id, template_id, start_at, end_at, status, role_label, note, published_at, last_change_reason',
        )
        .gte('start_at', rangeStartIso)
        .lt('start_at', rangeEndIso)
        .neq('status', 'cancelled')
        .order('start_at', { ascending: true });
      if (branchId) query = query.eq('branch_id', branchId);
      const { data, error } = await query;
      throwIfError(error);
      return ((data as Array<Record<string, unknown>> | null) ?? []).map(mapShift);
    },

    async saveShift(input) {
      const { data, error } = await supabase.rpc('save_shift', {
        p_shift_id: input.shiftId ?? null,
        p_branch_id: input.branchId,
        p_user_id: input.userId,
        p_start_at: input.startAt,
        p_end_at: input.endAt,
        p_template_id: input.templateId ?? null,
        p_role_label: input.roleLabel ?? null,
        p_note: input.note ?? null,
        p_change_reason: input.changeReason ?? null,
      });
      throwIfError(error);
      return mapShift(data as Record<string, unknown>);
    },

    async cancelShift(shiftId, reason) {
      const { data, error } = await supabase.rpc('cancel_shift', {
        p_shift_id: shiftId,
        p_reason: reason,
      });
      throwIfError(error);
      return mapShift(data as Record<string, unknown>);
    },

    async deleteDraftShift(shiftId) {
      const { error } = await supabase.rpc('delete_draft_shift', { p_shift_id: shiftId });
      throwIfError(error);
    },

    async publishWeek(branchId, weekStartDate) {
      const { data, error } = await supabase.rpc('publish_week_shifts', {
        p_branch_id: branchId,
        p_week_start: weekStartDate,
      });
      throwIfError(error);
      return Number(data ?? 0);
    },

    async copyPreviousWeek(branchId, targetWeekStartDate) {
      const { data, error } = await supabase.rpc('copy_previous_week_shifts', {
        p_branch_id: branchId,
        p_target_week_start: targetWeekStartDate,
      });
      throwIfError(error);
      return Number(data ?? 0);
    },

    async listAvailability(branchId) {
      let query = supabase
        .from('availability')
        .select('id, user_id, branch_id, weekday, start_time, end_time, is_available, note')
        .order('weekday', { ascending: true })
        .order('start_time', { ascending: true });
      if (branchId) query = query.eq('branch_id', branchId);
      const { data, error } = await query;
      throwIfError(error);
      return ((data as Array<Record<string, unknown>> | null) ?? []).map(mapAvailability);
    },

    async saveAvailability(input) {
      const { data, error } = await supabase
        .from('availability')
        .insert({
          branch_id: input.branchId,
          user_id: input.userId,
          weekday: input.weekday,
          start_time: input.startTime,
          end_time: input.endTime,
          is_available: input.isAvailable,
          note: input.note?.trim() || null,
        })
        .select('id, user_id, branch_id, weekday, start_time, end_time, is_available, note')
        .single();
      throwIfError(error);
      return mapAvailability(data as Record<string, unknown>);
    },

    async deleteAvailability(id) {
      const { error } = await supabase.from('availability').delete().eq('id', id);
      throwIfError(error);
    },

    async listLeaveRequests(branchId) {
      let query = supabase
        .from('leave_requests')
        .select('id, user_id, branch_id, kind, start_at, end_at, reason, status, review_note, created_at')
        .order('created_at', { ascending: false })
        .limit(100);
      if (branchId) query = query.eq('branch_id', branchId);
      const { data, error } = await query;
      throwIfError(error);
      return ((data as Array<Record<string, unknown>> | null) ?? []).map(mapLeave);
    },

    async requestLeave(input) {
      const { data, error } = await supabase.rpc('request_leave', {
        p_kind: input.kind,
        p_start_at: input.startAt,
        p_end_at: input.endAt,
        p_reason: input.reason,
      });
      throwIfError(error);
      return mapLeave(data as Record<string, unknown>);
    },

    async cancelLeaveRequest(leaveId) {
      const { data, error } = await supabase.rpc('cancel_leave_request', { p_leave_id: leaveId });
      throwIfError(error);
      return mapLeave(data as Record<string, unknown>);
    },

    async reviewLeaveRequest(leaveId, approved, reviewNote) {
      const { data, error } = await supabase.rpc('review_leave_request', {
        p_leave_id: leaveId,
        p_approved: approved,
        p_review_note: reviewNote ?? null,
      });
      throwIfError(error);
      return mapLeave(data as Record<string, unknown>);
    },

    async listShiftSwaps(branchId) {
      let query = supabase
        .from('shift_swaps')
        .select(
          'id, branch_id, requester_id, requester_shift_id, target_user_id, target_shift_id, reason, status, review_note, created_at',
        )
        .order('created_at', { ascending: false })
        .limit(100);
      if (branchId) query = query.eq('branch_id', branchId);
      const { data, error } = await query;
      throwIfError(error);
      return ((data as Array<Record<string, unknown>> | null) ?? []).map(mapSwap);
    },

    async requestShiftSwap(input) {
      const { data, error } = await supabase.rpc('request_shift_swap', {
        p_requester_shift_id: input.requesterShiftId,
        p_target_user_id: input.targetUserId,
        p_target_shift_id: input.targetShiftId ?? null,
        p_reason: input.reason,
      });
      throwIfError(error);
      return mapSwap(data as Record<string, unknown>);
    },

    async cancelShiftSwap(swapId) {
      const { data, error } = await supabase.rpc('cancel_shift_swap', { p_swap_id: swapId });
      throwIfError(error);
      return mapSwap(data as Record<string, unknown>);
    },

    async reviewShiftSwap(swapId, approved, reviewNote) {
      const { data, error } = await supabase.rpc('review_shift_swap', {
        p_swap_id: swapId,
        p_approved: approved,
        p_review_note: reviewNote ?? null,
      });
      throwIfError(error);
      return mapSwap(data as Record<string, unknown>);
    },

    subscribeChanges(branchId, onEvent) {
      const filter = `branch_id=eq.${branchId}`;
      const channel = supabase
        .channel(`scheduling-${branchId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'shifts', filter }, (p) => {
          onEvent({
            table: 'shifts',
            eventType: p.eventType,
            summary: 'Lịch ca làm việc vừa được cập nhật.',
          });
        })
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'leave_requests', filter },
          (p) => {
            onEvent({
              table: 'leave_requests',
              eventType: p.eventType,
              summary: 'Trạng thái đơn xin nghỉ vừa thay đổi.',
            });
          },
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'shift_swaps', filter },
          (p) => {
            onEvent({
              table: 'shift_swaps',
              eventType: p.eventType,
              summary: 'Yêu cầu đổi ca vừa được cập nhật.',
            });
          },
        )
        .subscribe();

      return () => {
        void supabase.removeChannel(channel);
      };
    },
  };
}
