import * as z from 'zod/v4-mini';

export const CURRENT_CONSENT_VERSION = 'v2026.1';
export const DEFAULT_CONSENT_PURPOSE = 'employment_and_operations';

export type DataRequestKind = 'access' | 'rectify' | 'delete' | 'export';
export type DataRequestStatus = 'pending' | 'in_review' | 'completed' | 'rejected';

export interface ConsentRecord {
  id: string;
  userId: string;
  version: string;
  purpose: string;
  acceptedAt: string;
}

export interface DataRequestRecord {
  id: string;
  userId: string;
  kind: DataRequestKind;
  status: DataRequestStatus;
  reason: string | null;
  resolutionNote: string | null;
  handledBy: string | null;
  handledAt: string | null;
  createdAt: string;
}

export interface RetentionRunRecord {
  id: string;
  ranAt: string;
  dryRun: boolean;
  anonymizedProfiles: number;
  prunedIdempotencyKeys: number;
  note: string | null;
}

export const CreateDataRequestSchema = z.object({
  kind: z.enum(['access', 'rectify', 'delete', 'export']),
  reason: z.string().check(z.minLength(5), z.maxLength(1000)),
});

export const ResolveDataRequestSchema = z.object({
  status: z.enum(['in_review', 'completed', 'rejected']),
  resolutionNote: z.string().check(z.minLength(3), z.maxLength(1000)),
});

export interface PrivacyClient {
  listMyConsents(): Promise<ConsentRecord[]>;
  listAllConsents(): Promise<ConsentRecord[]>;
  acceptConsent(version: string, purpose?: string): Promise<ConsentRecord>;
  listMyDataRequests(): Promise<DataRequestRecord[]>;
  listAllDataRequests(): Promise<DataRequestRecord[]>;
  createDataRequest(kind: DataRequestKind, reason: string): Promise<DataRequestRecord>;
  resolveDataRequest(
    requestId: string,
    status: Exclude<DataRequestStatus, 'pending'>,
    resolutionNote: string,
  ): Promise<DataRequestRecord>;
  listRetentionRuns(): Promise<RetentionRunRecord[]>;
  runRetentionJob(dryRun: boolean, note?: string): Promise<RetentionRunRecord>;
}
