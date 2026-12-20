import * as z from 'zod/v4-mini';
import type { PunchKind } from './attendance-calc';

export type DeviceStatus = 'pending' | 'active' | 'revoked' | 'rejected';
export type CorrectionStatus = 'pending' | 'approved' | 'rejected';
export type AlertKind =
  | 'out_of_geofence'
  | 'shared_device'
  | 'off_shift'
  | 'rapid_punch'
  | 'unregistered_device';
export type AlertStatus = 'open' | 'acknowledged' | 'resolved';
export type AttendanceDayDbStatus = 'open' | 'complete' | 'incomplete' | 'adjusted';

export const SELFIE_CONSENT_PURPOSE = 'attendance_selfie';
export const SELFIE_CONSENT_VERSION = 'v1';
export const MAX_SELFIE_BYTES = 20 * 1024 * 1024;
export const ALLOWED_SELFIE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export const RegisterDeviceSchema = z.object({
  deviceId: z.string().check(z.trim(), z.minLength(4), z.maxLength(128)),
  deviceLabel: z.optional(z.string().check(z.trim(), z.maxLength(120))),
});

export const PunchInputSchema = z.object({
  kind: z.enum(['in', 'out']),
  lat: z.number().check(z.gte(-90), z.lte(90)),
  lng: z.number().check(z.gte(-180), z.lte(180)),
  deviceId: z.string().check(z.trim(), z.minLength(4), z.maxLength(128)),
  photoPath: z.optional(z.nullable(z.string().check(z.trim(), z.maxLength(500)))),
});

export const CorrectionRequestSchema = z
  .object({
    workDate: z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày công không hợp lệ')),
    newFirstInAt: z.iso.datetime({ offset: true }),
    newLastOutAt: z.iso.datetime({ offset: true }),
    reason: z
      .string()
      .check(z.trim(), z.minLength(3, 'Lý do cần ít nhất 3 ký tự'), z.maxLength(500)),
    punchId: z.optional(z.nullable(z.guid())),
  })
  .check(
    z.refine((val) => Date.parse(val.newLastOutAt) > Date.parse(val.newFirstInAt), {
      error: 'Giờ ra ca phải sau giờ vào ca',
      path: ['newLastOutAt'],
    }),
  );

export const ReviewNoteSchema = z.object({
  note: z.optional(z.string().check(z.trim(), z.maxLength(500))),
});

export interface BranchAttendanceConfig {
  id: string;
  name: string;
  lat: number | null;
  lng: number | null;
  geofenceM: number;
  selfieRequired: boolean;
}

export interface DeviceRecord {
  id: string;
  userId: string;
  branchId: string;
  deviceId: string;
  deviceLabel: string | null;
  status: DeviceStatus;
  requestedAt: string;
  approvedBy: string | null;
  approvedAt: string | null;
  note: string | null;
}

export interface AttendancePunchRecord {
  id: string;
  userId: string;
  branchId: string;
  kind: PunchKind;
  serverAt: string;
  workDate: string;
  lat: number | null;
  lng: number | null;
  distanceM: number | null;
  deviceId: string;
  method: 'gps' | 'gps_selfie';
  photoPath: string | null;
}

export interface AttendanceDayRecord {
  id: string;
  userId: string;
  branchId: string;
  workDate: string;
  scheduledStartAt: string | null;
  scheduledEndAt: string | null;
  firstInAt: string | null;
  lastOutAt: string | null;
  lateMinutes: number;
  earlyLeaveMinutes: number;
  workedMinutes: number;
  otMinutes: number;
  nightMinutes: number;
  missingPunchOut: boolean;
  status: AttendanceDayDbStatus;
  isLocked: boolean;
}

export interface AttendanceCorrectionValues {
  first_in_at?: string | null;
  last_out_at?: string | null;
  worked_minutes?: number;
  late_minutes?: number;
  early_leave_minutes?: number;
  ot_minutes?: number;
  night_minutes?: number;
  status?: string;
}

export interface AttendanceCorrectionRecord {
  id: string;
  userId: string;
  branchId: string;
  workDate: string;
  oldValues: AttendanceCorrectionValues;
  newValues: AttendanceCorrectionValues;
  reason: string;
  status: CorrectionStatus;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  createdAt: string;
}

export interface AttendanceAlertRecord {
  id: string;
  branchId: string;
  userId: string | null;
  kind: AlertKind;
  severity: 'info' | 'warning' | 'critical';
  message: string;
  metadata: Record<string, unknown>;
  status: AlertStatus;
  resolvedBy: string | null;
  resolvedAt: string | null;
  resolutionNote: string | null;
  createdAt: string;
}

export interface PunchRpcResult {
  accepted: boolean;
  rejectReason: 'out_of_geofence' | 'shared_device' | 'device_not_registered' | null;
  punchId: string | null;
  serverAt: string;
  workDate: string;
  distanceM: number | null;
  alertIds: string[];
}

export interface SelfieConsentRecord {
  id: string;
  version: string;
  purpose: string;
  acceptedAt: string;
}

export interface AttendanceClient {
  getBranchConfig(branchId: string): Promise<BranchAttendanceConfig | null>;
  listDevices(): Promise<DeviceRecord[]>;
  registerDevice(input: { deviceId: string; deviceLabel?: string }): Promise<DeviceRecord>;
  reviewDeviceChange(input: {
    deviceRowId: string;
    approve: boolean;
    note?: string;
  }): Promise<DeviceRecord>;
  punch(input: {
    kind: PunchKind;
    lat: number;
    lng: number;
    deviceId: string;
    photoPath?: string | null;
  }): Promise<PunchRpcResult>;
  listPunches(limit?: number): Promise<AttendancePunchRecord[]>;
  listAttendanceDays(limit?: number): Promise<AttendanceDayRecord[]>;
  listCorrections(): Promise<AttendanceCorrectionRecord[]>;
  requestCorrection(input: {
    workDate: string;
    newFirstInAt: string;
    newLastOutAt: string;
    reason: string;
    punchId?: string | null;
  }): Promise<AttendanceCorrectionRecord>;
  reviewCorrection(input: {
    correctionId: string;
    approve: boolean;
    note?: string;
  }): Promise<AttendanceCorrectionRecord>;
  listAlerts(): Promise<AttendanceAlertRecord[]>;
  resolveAlert(input: {
    alertId: string;
    status: 'acknowledged' | 'resolved';
    note?: string;
  }): Promise<AttendanceAlertRecord>;
  getSelfieConsent(): Promise<SelfieConsentRecord | null>;
  recordSelfieConsent(version: string): Promise<SelfieConsentRecord>;
  uploadSelfie(input: {
    branchId: string;
    userId: string;
    file: File;
  }): Promise<string>;
}
