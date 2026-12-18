import * as z from 'zod/v4-mini';
import type { WorkingTimeLegalParam } from './schedule-rules';

export type ShiftStatus = 'draft' | 'published' | 'cancelled';
export type LeaveKind = 'annual' | 'sick' | 'unpaid' | 'other';
export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export type SwapStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface BranchCoworker {
  id: string;
  fullName: string;
  role: 'admin' | 'manager' | 'staff';
}

export interface ShiftTemplateRecord {
  id: string;
  branchId: string;
  name: string;
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  roleLabel: string | null;
  isActive: boolean;
}

export interface ShiftRecord {
  id: string;
  branchId: string;
  userId: string;
  templateId: string | null;
  startAt: string;
  endAt: string;
  status: ShiftStatus;
  roleLabel: string | null;
  note: string | null;
  publishedAt: string | null;
  lastChangeReason: string | null;
}

export interface AvailabilityRecord {
  id: string;
  userId: string;
  branchId: string;
  weekday: number; // 1=T2 .. 7=CN
  startTime: string;
  endTime: string;
  isAvailable: boolean;
  note: string | null;
}

export interface LeaveRequestRecord {
  id: string;
  userId: string;
  branchId: string;
  kind: LeaveKind;
  startAt: string;
  endAt: string;
  reason: string;
  status: LeaveStatus;
  reviewNote: string | null;
  createdAt: string;
}

export interface ShiftSwapRecord {
  id: string;
  branchId: string;
  requesterId: string;
  requesterShiftId: string;
  targetUserId: string;
  targetShiftId: string | null;
  reason: string;
  status: SwapStatus;
  reviewNote: string | null;
  createdAt: string;
}

export interface SchedulingRealtimeEvent {
  table: 'shifts' | 'leave_requests' | 'shift_swaps';
  eventType: string;
  summary: string;
}

export interface SaveShiftInput {
  shiftId?: string | null;
  branchId: string;
  userId: string;
  startAt: string;
  endAt: string;
  templateId?: string | null;
  roleLabel?: string | null;
  note?: string | null;
  changeReason?: string | null;
}

export interface CreateTemplateInput {
  branchId: string;
  name: string;
  startTime: string;
  endTime: string;
  roleLabel?: string | null;
}

export interface SaveAvailabilityInput {
  branchId: string;
  userId: string;
  weekday: number;
  startTime: string;
  endTime: string;
  isAvailable: boolean;
  note?: string | null;
}

export interface RequestLeaveInput {
  kind: LeaveKind;
  startAt: string;
  endAt: string;
  reason: string;
}

export interface RequestShiftSwapInput {
  requesterShiftId: string;
  targetUserId: string;
  targetShiftId?: string | null;
  reason: string;
}

export interface SchedulingClient {
  listCoworkers(branchId?: string): Promise<BranchCoworker[]>;
  getWorkingTimeLegalParam(): Promise<WorkingTimeLegalParam | null>;
  listTemplates(branchId?: string): Promise<ShiftTemplateRecord[]>;
  createTemplate(input: CreateTemplateInput): Promise<ShiftTemplateRecord>;
  deleteTemplate(templateId: string): Promise<void>;
  listShifts(rangeStartIso: string, rangeEndIso: string, branchId?: string): Promise<ShiftRecord[]>;
  saveShift(input: SaveShiftInput): Promise<ShiftRecord>;
  cancelShift(shiftId: string, reason: string): Promise<ShiftRecord>;
  deleteDraftShift(shiftId: string): Promise<void>;
  publishWeek(branchId: string, weekStartDate: string): Promise<number>;
  copyPreviousWeek(branchId: string, targetWeekStartDate: string): Promise<number>;
  listAvailability(branchId?: string): Promise<AvailabilityRecord[]>;
  saveAvailability(input: SaveAvailabilityInput): Promise<AvailabilityRecord>;
  deleteAvailability(id: string): Promise<void>;
  listLeaveRequests(branchId?: string): Promise<LeaveRequestRecord[]>;
  requestLeave(input: RequestLeaveInput): Promise<LeaveRequestRecord>;
  cancelLeaveRequest(leaveId: string): Promise<LeaveRequestRecord>;
  reviewLeaveRequest(
    leaveId: string,
    approved: boolean,
    reviewNote?: string,
  ): Promise<LeaveRequestRecord>;
  listShiftSwaps(branchId?: string): Promise<ShiftSwapRecord[]>;
  requestShiftSwap(input: RequestShiftSwapInput): Promise<ShiftSwapRecord>;
  cancelShiftSwap(swapId: string): Promise<ShiftSwapRecord>;
  reviewShiftSwap(
    swapId: string,
    approved: boolean,
    reviewNote?: string,
  ): Promise<ShiftSwapRecord>;
  subscribeChanges(branchId: string, onEvent: (event: SchedulingRealtimeEvent) => void): () => void;
}

const hmPattern = /^([01]\d|2[0-3]):[0-5]\d$/;

export const shiftTemplateSchema = z
  .object({
    name: z.string().check(z.trim(), z.minLength(1, 'Nhập tên mẫu ca'), z.maxLength(100)),
    startTime: z.string().check(z.regex(hmPattern, 'Giờ bắt đầu không hợp lệ')),
    endTime: z.string().check(z.regex(hmPattern, 'Giờ kết thúc không hợp lệ')),
    roleLabel: z.optional(z.string().check(z.trim(), z.maxLength(60))),
  })
  .check(
    z.refine((v) => v.startTime !== v.endTime, {
      error: 'Giờ kết thúc phải khác giờ bắt đầu',
      path: ['endTime'],
    }),
  );

export const shiftSaveFormSchema = z.object({
  userId: z.string().check(z.minLength(1, 'Chọn nhân viên')),
  date: z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ')),
  startTime: z.string().check(z.regex(hmPattern, 'Giờ bắt đầu không hợp lệ')),
  endTime: z.string().check(z.regex(hmPattern, 'Giờ kết thúc không hợp lệ')),
  roleLabel: z.optional(z.string().check(z.trim(), z.maxLength(60))),
  note: z.optional(z.string().check(z.trim(), z.maxLength(500))),
  changeReason: z.optional(z.string().check(z.trim(), z.maxLength(500))),
});

export const leaveRequestFormSchema = z
  .object({
    kind: z.enum(['annual', 'sick', 'unpaid', 'other']),
    startDate: z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}$/, 'Chọn ngày bắt đầu')),
    endDate: z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}$/, 'Chọn ngày kết thúc')),
    reason: z
      .string()
      .check(z.trim(), z.minLength(3, 'Lý do tối thiểu 3 ký tự'), z.maxLength(500)),
  })
  .check(
    z.refine((v) => v.endDate >= v.startDate, {
      error: 'Ngày kết thúc phải sau hoặc bằng ngày bắt đầu',
      path: ['endDate'],
    }),
  );

export const shiftSwapFormSchema = z.object({
  requesterShiftId: z.string().check(z.minLength(1, 'Chọn ca muốn đổi')),
  targetUserId: z.string().check(z.minLength(1, 'Chọn đồng nghiệp')),
  targetShiftId: z.optional(z.string()),
  reason: z
    .string()
    .check(z.trim(), z.minLength(3, 'Lý do tối thiểu 3 ký tự'), z.maxLength(500)),
});

export const availabilityFormSchema = z
  .object({
    weekday: z.number().check(z.int(), z.gte(1), z.lte(7)),
    startTime: z.string().check(z.regex(hmPattern, 'Giờ bắt đầu không hợp lệ')),
    endTime: z.string().check(z.regex(hmPattern, 'Giờ kết thúc không hợp lệ')),
    isAvailable: z.boolean(),
    note: z.optional(z.string().check(z.trim(), z.maxLength(300))),
  })
  .check(
    z.refine((v) => v.endTime > v.startTime, {
      error: 'Giờ kết thúc phải sau giờ bắt đầu',
      path: ['endTime'],
    }),
  );
