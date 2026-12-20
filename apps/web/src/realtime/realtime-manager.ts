import type { QueryClient } from '@tanstack/react-query';
import {
  getDebounceMsForTable,
  getQueryKeysForTable,
  resolveDomainTables,
  domainRefreshTables,
} from './query-keys';
import type {
  ChannelSubscribeStatus,
  DomainEventListener,
  RealtimeChannelLike,
  RealtimeClientLike,
  RealtimeConnectionStatus,
  RealtimeDomain,
  RealtimeEventEnvelope,
  RealtimeEventType,
  RealtimeRoleContext,
  RealtimeSystemPayload,
  StatusChangeListener,
} from './realtime-types';

type TabBusMessage =
  | { t: 'E'; ev: RealtimeEventEnvelope[] }
  | { t: 'S'; st: RealtimeConnectionStatus }
  | { t: 'A' | 'R'; d: RealtimeDomain; id: string }
  | { t: 'H'; id: string; domains: RealtimeDomain[] }
  | { t: 'D'; id: string }
  | { t: 'X' };

interface ManagedChannel {
  key: string;
  domain: RealtimeDomain;
  channel: RealtimeChannelLike | null;
  consumers: Set<string>;
  status: 'idle' | 'connecting' | 'subscribed' | 'reconnecting' | 'paused' | 'disconnected';
  hadSubscribed: boolean;
  needsResync: boolean;
  retryAttempt: number;
  retryTimer: ReturnType<typeof setTimeout> | null;
  graceTimer: ReturnType<typeof setTimeout> | null;
}

export interface RealtimeManagerOptions {
  client: RealtimeClientLike;
  queryClient: QueryClient;
  context: RealtimeRoleContext;
  onSelfProfileChange?: (event: RealtimeEventEnvelope) => void;
  onForceSignOut?: () => void;
  gracePeriodMs?: number;
  backgroundPauseMs?: number;
  maxReconnectAttempts?: number;
  enableMultiTab?: boolean;
}

function generateTabId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function parseFailingTableFromSystemMessage(message?: string): string | null {
  if (!message) return null;
  const match = /\btable:\s*([a-zA-Z0-9_]+)/i.exec(message);
  return match?.[1] ?? null;
}

export class RealtimeManager {
  private readonly channels = new Map<RealtimeDomain, ManagedChannel>();
  private readonly domainListeners = new Map<RealtimeDomain, Set<DomainEventListener>>();
  private readonly statusListeners = new Set<StatusChangeListener>();
  private readonly pendingEvents = new Map<string, RealtimeEventEnvelope>();
  private readonly flushTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly localMutations = new Map<string, number>();
  private readonly unavailableTables = new Set<string>();
  private readonly lastFallbackRefresh = new Map<RealtimeDomain, number>();
  private readonly tabId = generateTabId();

  private bus: BroadcastChannel | null = null;
  private leader = true;
  private releaseLock: (() => void) | null = null;
  private bgPauseTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;
  private offline = typeof navigator !== 'undefined' ? !navigator.onLine : false;
  private status: RealtimeConnectionStatus = 'disconnected';
  private remoteStatus: RealtimeConnectionStatus | null = null;

  private readonly graceMs: number;
  private readonly bgPauseMs: number;
  private readonly maxRetries: number;

  constructor(private readonly opts: RealtimeManagerOptions) {
    this.graceMs = opts.gracePeriodMs ?? 5_000;
    this.bgPauseMs = opts.backgroundPauseMs ?? 60_000;
    this.maxRetries = opts.maxReconnectAttempts ?? 6;

    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.onOnline);
      window.addEventListener('offline', this.onOffline);
      window.addEventListener('pagehide', this.onPageHide);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibility);
    }

    if (opts.enableMultiTab ?? true) {
      this.initMultiTab(opts.context.userId);
    }
  }

  private initMultiTab(uid: string): void {
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.bus = new BroadcastChannel(`cm-rt:${uid}`);
        this.bus.onmessage = (e: MessageEvent<TabBusMessage>) => {
          if (!this.disposed && e.data) this.onBusMessage(e.data);
        };
      } catch {
        this.bus = null;
      }
    }
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    if (locks && typeof locks.request === 'function') {
      this.leader = false;
      this.postBus({ t: 'H', id: this.tabId, domains: this.getActiveDomains() });
      void locks
        .request(`cm-rt-l:${uid}`, () => {
          if (this.disposed) return;
          this.leader = true;
          this.remoteStatus = null;
          this.resumeChannels(true);
          this.recomputeStatus();
          return new Promise<void>((r) => {
            this.releaseLock = r;
          });
        })
        .catch(() => {
          if (!this.disposed && !this.leader) {
            this.leader = true;
            this.remoteStatus = null;
            this.resumeChannels(true);
            this.recomputeStatus();
          }
        });
    }
  }

  private getActiveDomains(): RealtimeDomain[] {
    const active: RealtimeDomain[] = [];
    for (const [domain, entry] of this.channels.entries()) {
      if (entry.consumers.size > 0) active.push(domain);
    }
    return active;
  }

  private postBus(msg: TabBusMessage): void {
    try {
      if (!this.disposed) this.bus?.postMessage(msg);
    } catch {
      // ignore unload error
    }
  }

  getStatus(): RealtimeConnectionStatus {
    return this.status;
  }

  refreshDomain(domain: RealtimeDomain): void {
    const now = Date.now();
    if (this.disposed || (this.lastFallbackRefresh.has(domain) && now - this.lastFallbackRefresh.get(domain)! < 400)) return;
    this.lastFallbackRefresh.set(domain, now);
    this.dispatch(domainRefreshTables(domain).map(table => ({ domain, table, eventType: 'UPDATE', branchId: this.opts.context.branchId, ts: now })), false);
  }

  getActiveChannelCount(): number {
    let n = 0;
    for (const e of this.channels.values()) if (e.channel) n += 1;
    return n;
  }

  onStatusChange(fn: StatusChangeListener): () => void {
    this.statusListeners.add(fn);
    fn(this.status);
    return () => {
      this.statusListeners.delete(fn);
    };
  }

  markLocalMutation(queryKey: readonly unknown[]): void {
    this.localMutations.set(JSON.stringify(queryKey), Date.now());
  }

  acquire(domain: RealtimeDomain, consumerId: string, listener?: DomainEventListener): () => void {
    if (this.disposed) return () => undefined;

    if (listener) {
      const set = this.domainListeners.get(domain) ?? new Set<DomainEventListener>();
      set.add(listener);
      this.domainListeners.set(domain, set);
    }

    if (resolveDomainTables(domain, this.opts.context).length === 0) {
      return () => {
        if (listener) this.domainListeners.get(domain)?.delete(listener);
      };
    }

    let entry = this.channels.get(domain);
    if (!entry) {
      const { userId, branchId } = this.opts.context;
      const key =
        domain === 'self'
          ? `rt:self:${userId}`
          : domain === 'admin'
            ? `rt:admin:${branchId ?? 'all'}`
            : `rt:${domain}:${branchId ?? 'none'}`;
      entry = {
        key,
        domain,
        channel: null,
        consumers: new Set(),
        status: 'idle',
        hadSubscribed: false,
        needsResync: false,
        retryAttempt: 0,
        retryTimer: null,
        graceTimer: null,
      };
      this.channels.set(domain, entry);
    }

    clearTimeout(entry.graceTimer ?? undefined);
    entry.graceTimer = null;

    const wasEmpty = entry.consumers.size === 0;
    entry.consumers.add(consumerId);

    if (wasEmpty) {
      if (this.leader) this.openChannel(entry);
      else this.postBus({ t: 'A', d: domain, id: this.tabId });
    }

    return () => {
      if (listener) this.domainListeners.get(domain)?.delete(listener);
      this.release(domain, consumerId);
    };
  }

  private release(domain: RealtimeDomain, consumerId: string): void {
    const entry = this.channels.get(domain);
    if (!entry) return;
    entry.consumers.delete(consumerId);
    if (entry.consumers.size > 0) return;

    if (!this.leader) {
      this.postBus({ t: 'R', d: domain, id: this.tabId });
      return;
    }

    clearTimeout(entry.graceTimer ?? undefined);
    if (this.graceMs <= 0) return this.teardown(entry, true);
    entry.graceTimer = setTimeout(() => {
      entry.graceTimer = null;
      if (entry.consumers.size === 0) this.teardown(entry, true);
    }, this.graceMs);
  }

  disconnectAll(): void {
    if (this.disposed) return;
    if (!this.leader) {
      this.postBus({ t: 'D', id: this.tabId });
    }
    this.disposed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.onOnline);
      window.removeEventListener('offline', this.onOffline);
      window.removeEventListener('pagehide', this.onPageHide);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibility);
    }
    clearTimeout(this.bgPauseTimer ?? undefined);
    this.bgPauseTimer = null;
    this.flushTimers.forEach((t) => clearTimeout(t));
    this.flushTimers.clear();
    this.pendingEvents.clear();
    this.channels.forEach((e) => this.teardown(e, false));
    this.channels.clear();
    this.domainListeners.clear();
    this.releaseLock?.();
    this.releaseLock = null;
    try {
      this.bus?.close();
    } catch {
      // ignore
    }
    this.bus = null;
    this.setStatus('disconnected');
    this.statusListeners.clear();
  }

  /**
   * Detaches the channel reference BEFORE calling removeChannel().
   * Supabase Realtime's removeChannel() synchronously invokes subscribe('CLOSED');
   * nulling entry.channel first prevents infinite synchronous recursion.
   */
  private detachChannel(entry: ManagedChannel): void {
    const ch = entry.channel;
    entry.channel = null;
    if (ch) {
      void this.opts.client.removeChannel(ch);
    }
  }

  private openChannel(entry: ManagedChannel): void {
    if (this.disposed || !this.leader || entry.channel) return;
    if (this.offline) {
      entry.status = 'disconnected';
      this.recomputeStatus();
      return;
    }

    clearTimeout(entry.retryTimer ?? undefined);
    entry.retryTimer = null;

    const allSpecs = resolveDomainTables(entry.domain, this.opts.context);
    const specs = allSpecs.filter((s) => !this.unavailableTables.has(s.table));
    if (specs.length === 0) {
      entry.status = 'disconnected';
      this.recomputeStatus();
      return;
    }

    entry.status = entry.hadSubscribed ? 'reconnecting' : 'connecting';
    this.recomputeStatus();

    const ch = this.opts.client.channel(entry.key);
    let callbackDetached = false;

    for (const s of specs) {
      ch.on(
        'postgres_changes',
        { event: s.event, schema: 'public', table: s.table, ...(s.filter ? { filter: s.filter } : {}) },
        (p) => {
          if (this.disposed || callbackDetached || entry.channel !== ch) return;
          const raw = p.new ?? p.old;
          this.enqueue({
            domain: entry.domain,
            table: s.table,
            eventType: (p.eventType || 'UPDATE') as RealtimeEventType,
            branchId: this.opts.context.branchId,
            recordId: typeof raw?.id === 'string' ? raw.id : undefined,
            ...(s.table === 'orders' && typeof raw?.status === 'string' ? { orderStatus: raw.status } : {}),
            ...(s.table === 'orders' && ['paid', 'void'].includes(String(raw?.status)) ? { affectsReports: true } : {}),
            ts: Date.now(),
          });
        },
      );
    }

    ch.on('system', {}, (payload: RealtimeSystemPayload) => {
      if (this.disposed || callbackDetached || entry.channel !== ch) return;
      if (payload?.status !== 'error') return;

      callbackDetached = true;
      const failingTable = parseFailingTableFromSystemMessage(payload.message);
      this.detachChannel(entry);

      if (failingTable && specs.some((s) => s.table === failingTable)) {
        // Isolate misconfigured table so valid tables on the channel keep working
        this.unavailableTables.add(failingTable);
        const remaining = specs.filter((s) => !this.unavailableTables.has(s.table));
        if (remaining.length > 0 && entry.consumers.size > 0 && !this.offline) {
          this.openChannel(entry);
          return;
        }
      }

      entry.status = 'disconnected';
      this.scheduleReconnect(entry);
    });

    entry.channel = ch;
    ch.subscribe((st: ChannelSubscribeStatus) => {
      if (this.disposed || callbackDetached || entry.channel !== ch) return;
      if (st === 'SUBSCRIBED') {
        const shouldResync = entry.hadSubscribed || entry.needsResync;
        entry.hadSubscribed = true;
        entry.needsResync = false;
        entry.retryAttempt = 0;
        entry.status = 'subscribed';
        this.recomputeStatus();
        if (shouldResync) {
          this.dispatch(
            specs.map((s) => ({
              domain: entry.domain,
              table: s.table,
              eventType: 'UPDATE' as const,
              branchId: this.opts.context.branchId,
              ts: Date.now(),
            })),
            true,
          );
        }
        return;
      }
      if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT' || st === 'CLOSED') {
        callbackDetached = true;
        this.detachChannel(entry);
        this.scheduleReconnect(entry);
      }
    });
  }

  private scheduleReconnect(entry: ManagedChannel): void {
    if (this.disposed || entry.consumers.size === 0 || this.offline || entry.retryAttempt >= this.maxRetries) {
      entry.status = 'disconnected';
      this.recomputeStatus();
      return;
    }
    entry.retryAttempt += 1;
    entry.status = 'reconnecting';
    this.recomputeStatus();

    const delay = Math.round(Math.min(30_000, 1_000 * 2 ** (entry.retryAttempt - 1)) * (0.5 + Math.random() * 0.5));
    if (entry.retryTimer) clearTimeout(entry.retryTimer);
    entry.retryTimer = setTimeout(() => {
      entry.retryTimer = null;
      if (!this.disposed && entry.consumers.size > 0 && !this.offline) this.openChannel(entry);
    }, delay);
  }

  private teardown(entry: ManagedChannel, del: boolean): void {
    clearTimeout(entry.retryTimer ?? undefined);
    clearTimeout(entry.graceTimer ?? undefined);
    entry.retryTimer = entry.graceTimer = null;
    this.detachChannel(entry);
    entry.status = 'idle';
    if (del) this.channels.delete(entry.domain);
    this.recomputeStatus();
  }

  private enqueue(ev: RealtimeEventEnvelope): void {
    if (this.disposed) return;
    if (ev.domain === 'self' && ev.table === 'profiles') {
      this.opts.onSelfProfileChange?.(ev);
    }
    const key = `${ev.domain}:${ev.table}`;
    const pending = this.pendingEvents.get(key);
    this.pendingEvents.set(key, pending?.affectsReports ? { ...ev, affectsReports: true } : ev);
    const timerKey = ev.domain;
    if (this.flushTimers.has(timerKey)) return;

    this.flushTimers.set(
      timerKey,
      setTimeout(() => {
        this.flushTimers.delete(timerKey);
        const batch = [...this.pendingEvents.values()].filter(item => item.domain === ev.domain);
        for (const item of batch) this.pendingEvents.delete(`${item.domain}:${item.table}`);
        this.dispatch(batch, true);
      }, getDebounceMsForTable(ev.table)),
    );
  }

  private dispatch(events: RealtimeEventEnvelope[], broadcast: boolean): void {
    if (this.disposed || events.length === 0) return;
    if (broadcast && this.leader) this.postBus({ t: 'E', ev: events });

    const now = Date.now();
    const byDomain = new Map<RealtimeDomain, RealtimeEventEnvelope[]>();
    const seenKeys = new Set<string>();

    for (const ev of events) {
      const list = byDomain.get(ev.domain) ?? [];
      list.push(ev);
      byDomain.set(ev.domain, list);

      for (const qk of getQueryKeysForTable(ev.table, ev.branchId ?? this.opts.context.branchId)) {
        const s = JSON.stringify(qk);
        if (seenKeys.has(s)) continue;
        const localTs = this.localMutations.get(s);
        if (localTs && now - localTs < 300) continue;
        seenKeys.add(s);
        void this.opts.queryClient.invalidateQueries({ queryKey: qk, refetchType: 'active' });
      }
    }

    for (const [d, list] of byDomain.entries()) {
      this.domainListeners.get(d)?.forEach((fn) => fn(list));
    }
  }

  private onBusMessage(msg: TabBusMessage): void {
    if (msg.t === 'X') {
      this.opts.onForceSignOut?.();
    } else if (msg.t === 'E' && !this.leader) {
      this.dispatch(msg.ev, false);
    } else if (msg.t === 'S' && !this.leader) {
      this.remoteStatus = msg.st;
      this.setStatus(msg.st);
    } else if (msg.t === 'A' && this.leader) {
      this.acquire(msg.d, `r:${msg.id}:${msg.d}`);
    } else if (msg.t === 'R' && this.leader) {
      this.release(msg.d, `r:${msg.id}:${msg.d}`);
    } else if (msg.t === 'H' && this.leader) {
      for (const d of msg.domains) {
        this.acquire(d, `r:${msg.id}:${d}`);
      }
      this.postBus({ t: 'S', st: this.status });
    } else if (msg.t === 'D' && this.leader) {
      const prefix = `r:${msg.id}:`;
      for (const entry of this.channels.values()) {
        for (const cid of [...entry.consumers]) {
          if (cid.startsWith(prefix)) {
            this.release(entry.domain, cid);
          }
        }
      }
    }
  }

  private recomputeStatus(): void {
    if (!this.leader && this.remoteStatus) {
      this.setStatus(this.remoteStatus);
      return;
    }
    if (this.offline) {
      this.setStatus('disconnected');
      return;
    }
    let activeCount = 0;
    let subscribedCount = 0;
    let connectingCount = 0;
    let reconnectingCount = 0;
    for (const e of this.channels.values()) {
      if (e.consumers.size === 0) continue;
      activeCount += 1;
      if (e.status === 'subscribed') subscribedCount += 1;
      else if (e.status === 'reconnecting') reconnectingCount += 1;
      else if (e.status === 'connecting') connectingCount += 1;
    }
    if (activeCount === 0) {
      this.setStatus('disconnected');
    } else if (reconnectingCount > 0) {
      this.setStatus('reconnecting');
    } else if (connectingCount > 0) {
      this.setStatus('connecting');
    } else if (subscribedCount === activeCount) {
      this.setStatus('connected');
    } else {
      this.setStatus('disconnected');
    }
  }

  private setStatus(next: RealtimeConnectionStatus): void {
    if (this.status === next) return;
    this.status = next;
    if (this.leader) this.postBus({ t: 'S', st: next });
    this.statusListeners.forEach((fn) => fn(next));
  }

  private resumeChannels(resetRetries: boolean): void {
    for (const e of this.channels.values()) {
      if (resetRetries) e.retryAttempt = 0;
      if (e.consumers.size > 0 && !e.channel && !this.offline && this.leader) this.openChannel(e);
    }
  }

  private readonly onPageHide = (): void => {
    if (!this.disposed && !this.leader) {
      this.postBus({ t: 'D', id: this.tabId });
    }
  };

  private readonly onOnline = (): void => {
    if (!this.offline) return;
    this.offline = false;
    if (this.leader) {
      this.resumeChannels(true);
    }
    this.recomputeStatus();
  };

  private readonly onOffline = (): void => {
    if (this.offline) return;
    this.offline = true;
    clearTimeout(this.bgPauseTimer ?? undefined);
    this.bgPauseTimer = null;
    this.channels.forEach((e) => {
      clearTimeout(e.retryTimer ?? undefined);
      e.retryTimer = null;
      if (e.consumers.size > 0 && (e.hadSubscribed || e.channel)) {
        e.needsResync = true;
      }
      this.detachChannel(e);
      e.status = 'disconnected';
    });
    this.recomputeStatus();
  };

  private readonly onVisibility = (): void => {
    if (typeof document === 'undefined' || !this.leader) return;
    clearTimeout(this.bgPauseTimer ?? undefined);
    this.bgPauseTimer = null;
    if (document.hidden) {
      this.bgPauseTimer = setTimeout(() => {
        this.bgPauseTimer = null;
        if (!document.hidden || this.disposed) return;
        this.channels.forEach((e) => {
          if (e.domain !== 'self' && e.channel) {
            e.needsResync = true;
            this.detachChannel(e);
            e.status = 'paused';
          }
        });
        this.recomputeStatus();
      }, this.bgPauseMs);
    } else if (!this.offline) {
      this.resumeChannels(true);
    }
  };
}
