import type { AppRole } from '../auth/types';

export type RealtimeConnectionStatus =
  | 'connected'
  | 'connecting'
  | 'reconnecting'
  | 'disconnected';

export type RealtimeDomain = 'self' | 'ops' | 'workforce' | 'admin';

export type RealtimeEventType = 'INSERT' | 'UPDATE' | 'DELETE';

export interface RealtimeRoleContext {
  userId: string;
  role: AppRole;
  branchId: string | null;
}

export interface TableSubscriptionSpec {
  table: string;
  event: '*' | RealtimeEventType;
  filter?: string;
}

export interface RealtimeEventEnvelope {
  domain: RealtimeDomain;
  table: string;
  eventType: RealtimeEventType;
  branchId: string | null;
  recordId?: string;
  orderStatus?: string;
  affectsReports?: boolean;
  ts: number;
}

export type ChannelSubscribeStatus =
  | 'SUBSCRIBED'
  | 'TIMED_OUT'
  | 'CLOSED'
  | 'CHANNEL_ERROR';

export interface RealtimeSystemPayload {
  status?: string;
  extension?: string;
  message?: string;
}

export interface RealtimeChannelLike {
  on(
    type: 'postgres_changes',
    filter: {
      event: '*' | RealtimeEventType;
      schema: string;
      table: string;
      filter?: string;
    },
    callback: (payload: {
      eventType: string;
      new?: Record<string, unknown>;
      old?: Record<string, unknown>;
    }) => void,
  ): RealtimeChannelLike;
  on(
    type: 'system',
    filter: Record<string, never>,
    callback: (payload: RealtimeSystemPayload) => void,
  ): RealtimeChannelLike;
  subscribe(callback?: (status: ChannelSubscribeStatus, err?: Error) => void): RealtimeChannelLike;
}

export interface RealtimeClientLike {
  channel(name: string): RealtimeChannelLike;
  removeChannel(channel: RealtimeChannelLike): Promise<unknown> | unknown;
  realtime?: {
    setAuth?: (token: string) => void;
  };
}

export type DomainEventListener = (events: RealtimeEventEnvelope[]) => void;
export type StatusChangeListener = (status: RealtimeConnectionStatus) => void;
