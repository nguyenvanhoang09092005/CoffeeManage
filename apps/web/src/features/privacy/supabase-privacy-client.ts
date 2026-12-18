import type { SupabaseClient } from '@supabase/supabase-js';
import {
  DEFAULT_CONSENT_PURPOSE,
  type ConsentRecord,
  type DataRequestKind,
  type DataRequestRecord,
  type DataRequestStatus,
  type PrivacyClient,
  type RetentionRunRecord,
} from './types';

function mapConsent(row: Record<string, unknown>): ConsentRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    version: String(row.version),
    purpose: String(row.purpose),
    acceptedAt: String(row.accepted_at),
  };
}

function mapDataRequest(row: Record<string, unknown>): DataRequestRecord {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    kind: row.kind as DataRequestKind,
    status: row.status as DataRequestStatus,
    reason: row.reason ? String(row.reason) : null,
    resolutionNote: row.resolution_note ? String(row.resolution_note) : null,
    handledBy: row.handled_by ? String(row.handled_by) : null,
    handledAt: row.handled_at ? String(row.handled_at) : null,
    createdAt: String(row.created_at),
  };
}

function mapRetentionRun(row: Record<string, unknown>): RetentionRunRecord {
  return {
    id: String(row.id),
    ranAt: String(row.ran_at),
    dryRun: Boolean(row.dry_run),
    anonymizedProfiles: Number(row.anonymized_profiles ?? 0),
    prunedIdempotencyKeys: Number(row.pruned_idempotency_keys ?? 0),
    note: row.note ? String(row.note) : null,
  };
}

export function createSupabasePrivacyClient(supabase: SupabaseClient): PrivacyClient {
  return {
    async listMyConsents() {
      const { data, error } = await supabase
        .from('consents')
        .select('id, user_id, version, purpose, accepted_at')
        .order('accepted_at', { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []).map((r) => mapConsent(r as Record<string, unknown>));
    },

    async listAllConsents() {
      const { data, error } = await supabase
        .from('consents')
        .select('id, user_id, version, purpose, accepted_at')
        .order('accepted_at', { ascending: false })
        .limit(200);
      if (error) throw new Error(error.message);
      return (data ?? []).map((r) => mapConsent(r as Record<string, unknown>));
    },

    async acceptConsent(version: string, purpose = DEFAULT_CONSENT_PURPOSE) {
      const { data, error } = await supabase
        .from('consents')
        .insert({
          version,
          purpose,
          user_agent: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 300) : null,
        })
        .select('id, user_id, version, purpose, accepted_at')
        .single();
      if (error || !data) throw new Error(error?.message ?? 'Không thể ghi nhận đồng ý');
      return mapConsent(data as Record<string, unknown>);
    },

    async listMyDataRequests() {
      const { data, error } = await supabase
        .from('data_requests')
        .select('id, user_id, kind, status, reason, resolution_note, handled_by, handled_at, created_at')
        .order('created_at', { ascending: false });
      if (error) throw new Error(error.message);
      return (data ?? []).map((r) => mapDataRequest(r as Record<string, unknown>));
    },

    async listAllDataRequests() {
      const { data, error } = await supabase
        .from('data_requests')
        .select('id, user_id, kind, status, reason, resolution_note, handled_by, handled_at, created_at')
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) throw new Error(error.message);
      return (data ?? []).map((r) => mapDataRequest(r as Record<string, unknown>));
    },

    async createDataRequest(kind, reason) {
      const { data, error } = await supabase
        .from('data_requests')
        .insert({ kind, reason: reason.trim() })
        .select('id, user_id, kind, status, reason, resolution_note, handled_by, handled_at, created_at')
        .single();
      if (error || !data) throw new Error(error?.message ?? 'Không thể gửi yêu cầu dữ liệu');
      return mapDataRequest(data as Record<string, unknown>);
    },

    async resolveDataRequest(requestId, status, resolutionNote) {
      const { data: userRes } = await supabase.auth.getUser();
      const { data, error } = await supabase
        .from('data_requests')
        .update({
          status,
          resolution_note: resolutionNote.trim(),
          handled_by: userRes.user?.id ?? null,
          handled_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', requestId)
        .select('id, user_id, kind, status, reason, resolution_note, handled_by, handled_at, created_at')
        .single();
      if (error || !data) throw new Error(error?.message ?? 'Không thể cập nhật yêu cầu dữ liệu');
      return mapDataRequest(data as Record<string, unknown>);
    },

    async listRetentionRuns() {
      const { data, error } = await supabase
        .from('data_retention_runs')
        .select('id, ran_at, dry_run, anonymized_profiles, pruned_idempotency_keys, note')
        .order('ran_at', { ascending: false })
        .limit(50);
      if (error) throw new Error(error.message);
      return (data ?? []).map((r) => mapRetentionRun(r as Record<string, unknown>));
    },

    async runRetentionJob(dryRun, note) {
      const { data, error } = await supabase.rpc('run_data_retention_job', {
        p_dry_run: dryRun,
        p_note: note ?? null,
      });
      if (error || !data) throw new Error(error?.message ?? 'Không thể chạy tác vụ lưu trữ/ẩn danh');
      return mapRetentionRun(data as Record<string, unknown>);
    },
  };
}
