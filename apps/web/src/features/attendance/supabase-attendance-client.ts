import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ALLOWED_SELFIE_MIMES,
  CorrectionRequestSchema,
  MAX_SELFIE_BYTES,
  PunchInputSchema,
  RegisterDeviceSchema,
  ReviewNoteSchema,
  SELFIE_CONSENT_PURPOSE,
  type AttendanceAlertRecord,
  type AttendanceClient,
  type AttendanceCorrectionRecord,
  type AttendanceCorrectionValues,
  type AttendanceDayRecord,
  type AttendancePunchRecord,
  type BranchAttendanceConfig,
  type DeviceRecord,
  type PunchRpcResult,
  type SelfieConsentRecord,
} from './types';

function mapDevice(row: Record<string, unknown>): DeviceRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    branchId: String(row.branch_id),
    deviceId: String(row.device_id),
    deviceLabel: row.device_label ? String(row.device_label) : null,
    status: row.status as DeviceRecord['status'],
    requestedAt: String(row.requested_at),
    approvedBy: row.approved_by ? String(row.approved_by) : null,
    approvedAt: row.approved_at ? String(row.approved_at) : null,
    note: row.note ? String(row.note) : null,
  };
}

function mapPunch(row: Record<string, unknown>): AttendancePunchRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    branchId: String(row.branch_id),
    kind: row.kind as AttendancePunchRecord['kind'],
    serverAt: String(row.server_at),
    workDate: String(row.work_date),
    lat: typeof row.lat === 'number' ? row.lat : null,
    lng: typeof row.lng === 'number' ? row.lng : null,
    distanceM: typeof row.distance_m === 'number' ? row.distance_m : null,
    deviceId: String(row.device_id),
    method: (row.method === 'gps_selfie' ? 'gps_selfie' : 'gps') as AttendancePunchRecord['method'],
    photoPath: row.photo_path ? String(row.photo_path) : null,
  };
}

function mapDay(row: Record<string, unknown>): AttendanceDayRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    branchId: String(row.branch_id),
    workDate: String(row.work_date),
    scheduledStartAt: row.scheduled_start_at ? String(row.scheduled_start_at) : null,
    scheduledEndAt: row.scheduled_end_at ? String(row.scheduled_end_at) : null,
    firstInAt: row.first_in_at ? String(row.first_in_at) : null,
    lastOutAt: row.last_out_at ? String(row.last_out_at) : null,
    lateMinutes: Number(row.late_minutes ?? 0),
    earlyLeaveMinutes: Number(row.early_leave_minutes ?? 0),
    workedMinutes: Number(row.worked_minutes ?? 0),
    otMinutes: Number(row.ot_minutes ?? 0),
    nightMinutes: Number(row.night_minutes ?? 0),
    missingPunchOut: Boolean(row.missing_punch_out),
    status: row.status as AttendanceDayRecord['status'],
    isLocked: Boolean(row.is_locked),
  };
}

function mapCorrection(row: Record<string, unknown>): AttendanceCorrectionRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    branchId: String(row.branch_id),
    workDate: String(row.work_date),
    oldValues: (row.old_values ?? {}) as AttendanceCorrectionValues,
    newValues: (row.new_values ?? {}) as AttendanceCorrectionValues,
    reason: String(row.reason),
    status: row.status as AttendanceCorrectionRecord['status'],
    reviewedBy: row.reviewed_by ? String(row.reviewed_by) : null,
    reviewedAt: row.reviewed_at ? String(row.reviewed_at) : null,
    reviewNote: row.review_note ? String(row.review_note) : null,
    createdAt: String(row.created_at),
  };
}

function mapAlert(row: Record<string, unknown>): AttendanceAlertRecord {
  return {
    id: String(row.id),
    branchId: String(row.branch_id),
    userId: row.user_id ? String(row.user_id) : null,
    kind: row.kind as AttendanceAlertRecord['kind'],
    severity: row.severity as AttendanceAlertRecord['severity'],
    message: String(row.message),
    metadata: (row.metadata ?? {}) as Record<string, unknown>,
    status: row.status as AttendanceAlertRecord['status'],
    resolvedBy: row.resolved_by ? String(row.resolved_by) : null,
    resolvedAt: row.resolved_at ? String(row.resolved_at) : null,
    resolutionNote: row.resolution_note ? String(row.resolution_note) : null,
    createdAt: String(row.created_at),
  };
}

function extensionFromMime(mime: string): string {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return 'jpg';
}

export function createSupabaseAttendanceClient(
  supabase: SupabaseClient,
): AttendanceClient {
  return {
    async getBranchConfig(branchId: string): Promise<BranchAttendanceConfig | null> {
      const { data, error } = await supabase
        .from('branches')
        .select('id, name, lat, lng, geofence_m, selfie_required')
        .eq('id', branchId)
        .maybeSingle();

      if (error) throw new Error(error.message);
      if (!data) return null;

      return {
        id: String(data.id),
        name: String(data.name),
        lat: typeof data.lat === 'number' ? data.lat : null,
        lng: typeof data.lng === 'number' ? data.lng : null,
        geofenceM: Number(data.geofence_m ?? 100),
        selfieRequired: Boolean(data.selfie_required),
      };
    },

    async listDevices(): Promise<DeviceRecord[]> {
      const { data, error } = await supabase
        .from('devices')
        .select('*')
        .order('requested_at', { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []).map((row) => mapDevice(row as Record<string, unknown>));
    },

    async registerDevice(input): Promise<DeviceRecord> {
      const parsed = RegisterDeviceSchema.parse(input);
      const { data, error } = await supabase.rpc('register_device', {
        p_device_id: parsed.deviceId,
        p_device_label: parsed.deviceLabel ?? null,
      });
      if (error) throw new Error(error.message);
      return mapDevice(data as Record<string, unknown>);
    },

    async reviewDeviceChange(input): Promise<DeviceRecord> {
      const noteParsed = ReviewNoteSchema.parse({ note: input.note });
      const { data, error } = await supabase.rpc('review_device_change', {
        p_device_row_id: input.deviceRowId,
        p_approve: input.approve,
        p_note: noteParsed.note ?? null,
      });
      if (error) throw new Error(error.message);
      return mapDevice(data as Record<string, unknown>);
    },

    async punch(input): Promise<PunchRpcResult> {
      const parsed = PunchInputSchema.parse(input);
      const { data, error } = await supabase.rpc('punch', {
        p_kind: parsed.kind,
        p_lat: parsed.lat,
        p_lng: parsed.lng,
        p_device_id: parsed.deviceId,
        p_photo_path: parsed.photoPath ?? null,
      });
      if (error) throw new Error(error.message);
      const payload = (data ?? {}) as Record<string, unknown>;
      return {
        accepted: Boolean(payload.accepted),
        rejectReason: (payload.reject_reason as PunchRpcResult['rejectReason']) ?? null,
        punchId: payload.punch_id ? String(payload.punch_id) : null,
        serverAt: String(payload.server_at ?? ''),
        workDate: String(payload.work_date ?? ''),
        distanceM: typeof payload.distance_m === 'number' ? payload.distance_m : null,
        alertIds: Array.isArray(payload.alert_ids)
          ? payload.alert_ids.map((id) => String(id))
          : [],
      };
    },

    async listPunches(limit = 30): Promise<AttendancePunchRecord[]> {
      const { data, error } = await supabase
        .from('attendance_punches')
        .select('*')
        .order('server_at', { ascending: false })
        .limit(limit);
      if (error) throw new Error(error.message);
      return (data ?? []).map((row) => mapPunch(row as Record<string, unknown>));
    },

    async listAttendanceDays(limit = 30): Promise<AttendanceDayRecord[]> {
      const { data, error } = await supabase
        .from('attendance_days')
        .select('*')
        .order('work_date', { ascending: false })
        .limit(limit);
      if (error) throw new Error(error.message);
      return (data ?? []).map((row) => mapDay(row as Record<string, unknown>));
    },

    async listCorrections(): Promise<AttendanceCorrectionRecord[]> {
      const { data, error } = await supabase
        .from('attendance_corrections')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []).map((row) => mapCorrection(row as Record<string, unknown>));
    },

    async requestCorrection(input): Promise<AttendanceCorrectionRecord> {
      const parsed = CorrectionRequestSchema.parse(input);
      const { data, error } = await supabase.rpc('request_attendance_correction', {
        p_work_date: parsed.workDate,
        p_new_first_in_at: parsed.newFirstInAt,
        p_new_last_out_at: parsed.newLastOutAt,
        p_reason: parsed.reason,
        p_punch_id: parsed.punchId ?? null,
      });
      if (error) throw new Error(error.message);
      return mapCorrection(data as Record<string, unknown>);
    },

    async reviewCorrection(input): Promise<AttendanceCorrectionRecord> {
      const noteParsed = ReviewNoteSchema.parse({ note: input.note });
      const { data, error } = await supabase.rpc('review_attendance_correction', {
        p_correction_id: input.correctionId,
        p_approve: input.approve,
        p_note: noteParsed.note ?? null,
      });
      if (error) throw new Error(error.message);
      return mapCorrection(data as Record<string, unknown>);
    },

    async listAlerts(): Promise<AttendanceAlertRecord[]> {
      const { data, error } = await supabase
        .from('alerts')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []).map((row) => mapAlert(row as Record<string, unknown>));
    },

    async resolveAlert(input): Promise<AttendanceAlertRecord> {
      const noteParsed = ReviewNoteSchema.parse({ note: input.note });
      const { data, error } = await supabase.rpc('resolve_alert', {
        p_alert_id: input.alertId,
        p_status: input.status,
        p_note: noteParsed.note ?? null,
      });
      if (error) throw new Error(error.message);
      return mapAlert(data as Record<string, unknown>);
    },

    async getSelfieConsent(): Promise<SelfieConsentRecord | null> {
      const { data, error } = await supabase
        .from('consents')
        .select('id, version, purpose, accepted_at')
        .eq('purpose', SELFIE_CONSENT_PURPOSE)
        .order('accepted_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return null;
      return {
        id: String(data.id),
        version: String(data.version),
        purpose: String(data.purpose),
        acceptedAt: String(data.accepted_at),
      };
    },

    async recordSelfieConsent(version: string): Promise<SelfieConsentRecord> {
      // Theo 0003_p1_fixes.sql, authenticated chỉ được INSERT (version, purpose); user_id & accepted_at do server ép.
      const { data, error } = await supabase
        .from('consents')
        .insert({ version, purpose: SELFIE_CONSENT_PURPOSE })
        .select('id, version, purpose, accepted_at')
        .single();
      if (error) throw new Error(error.message);
      return {
        id: String(data.id),
        version: String(data.version),
        purpose: String(data.purpose),
        acceptedAt: String(data.accepted_at),
      };
    },

    async uploadSelfie(input): Promise<string> {
      if (!ALLOWED_SELFIE_MIMES.has(input.file.type)) {
        throw new Error('Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP.');
      }
      if (input.file.size > MAX_SELFIE_BYTES) {
        throw new Error('Ảnh selfie vượt quá dung lượng tối đa 2 MB.');
      }

      const fileId =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}`;
      const ext = extensionFromMime(input.file.type);
      const path = `${input.branchId}/${input.userId}/${fileId}.${ext}`;

      const { error } = await supabase.storage
        .from('attendance-selfies')
        .upload(path, input.file, {
          contentType: input.file.type,
          upsert: false,
        });
      if (error) throw new Error(error.message);
      return path;
    },
  };
}
