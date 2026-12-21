import { useEffect, useMemo, useState } from 'react';
import { cn } from '../../lib/utils';
import { formatVnd } from '../operations/format';
import { TABLE_STATUS_META, formatSeatedDuration } from './table-status';
import type { CafeTable, FloorplanSnapshot, FloorZone, TableStatusInfo } from './types';
import { FloorplanCanvas } from './FloorplanCanvas';

const EMPTY_ZONES: FloorZone[] = [];
const EMPTY_TABLES: CafeTable[] = [];

export interface TablePickerProps {
  snapshot: FloorplanSnapshot | null;
  statusByTableId: ReadonlyMap<string, TableStatusInfo>;
  selectedTableId: string | null;
  onSelect: (table: CafeTable) => void;
  compact?: boolean;
  title?: string;
}

export function TablePicker({
  snapshot,
  statusByTableId,
  selectedTableId,
  onSelect,
  compact = false,
  title = 'Chọn bàn',
}: TablePickerProps) {
  const zones = snapshot?.zones ?? EMPTY_ZONES;
  const tables = snapshot?.tables ?? EMPTY_TABLES;
  const [zoneId, setZoneId] = useState(zones[0]?.id ?? '');
  const [view, setView] = useState<'map' | 'list'>(() => {
    try {
      return window.localStorage.getItem('cm:table-picker:view') === 'list' ? 'list' : 'map';
    } catch {
      return 'map';
    }
  });

  useEffect(() => {
    if (!zones.some((zone) => zone.id === zoneId)) setZoneId(zones[0]?.id ?? '');
  }, [zoneId, zones]);

  const activeZone = zones.find((zone) => zone.id === zoneId) ?? zones[0] ?? null;
  const visibleTables = useMemo(
    () => tables.filter((table) => table.zoneId === activeZone?.id).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
    [activeZone?.id, tables],
  );

  function setViewMode(next: 'map' | 'list') {
    setView(next);
    try { window.localStorage.setItem('cm:table-picker:view', next); } catch { /* storage can be disabled */ }
  }

  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-muted-foreground">{title}</p>
        <div className="flex min-h-10 gap-1 rounded-lg border border-border p-0.5" role="group" aria-label="Cách chọn bàn">
          <button type="button" aria-pressed={view === 'map'} onClick={() => setViewMode('map')} className={cn('min-h-9 rounded-md px-3 text-xs font-semibold', view === 'map' ? 'bg-primary text-on-primary' : 'hover:bg-muted')}>Sơ đồ</button>
          <button type="button" aria-pressed={view === 'list'} onClick={() => setViewMode('list')} className={cn('min-h-9 rounded-md px-3 text-xs font-semibold', view === 'list' ? 'bg-primary text-on-primary' : 'hover:bg-muted')}>Danh sách</button>
        </div>
      </div>

      {zones.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto pb-0.5" role="tablist" aria-label="Khu vực">
          {zones.map((zone) => (
            <button key={zone.id} type="button" role="tab" aria-selected={zone.id === activeZone?.id} onClick={() => setZoneId(zone.id)} className={cn('min-h-10 shrink-0 rounded-lg border px-3 text-xs font-semibold', zone.id === activeZone?.id ? 'border-primary bg-primary text-on-primary' : 'border-border bg-card hover:bg-muted')}>{zone.name}</button>
          ))}
        </div>
      )}

      {view === 'map' && activeZone ? (
        <FloorplanCanvas
          zone={activeZone}
          tables={visibleTables}
          decor={(snapshot?.decor ?? []).filter((item) => item.zoneId === activeZone.id)}
          statusByTableId={statusByTableId}
          selectedIds={selectedTableId ? new Set([selectedTableId]) : undefined}
          compact={compact}
          onSelect={(table) => onSelect(table)}
        />
      ) : (
        <div className={cn('grid gap-2', compact ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4')}>
          {visibleTables.map((table) => {
            const status = statusByTableId.get(table.id) ?? { status: table.isLocked ? 'locked' : 'free', orderId: null, totalVnd: 0, since: null };
            const meta = TABLE_STATUS_META[status.status];
            return (
              <button key={table.id} type="button" aria-label={`${table.name}, ${meta.label}`} aria-pressed={selectedTableId === table.id} onClick={() => onSelect(table)} className={cn('flex min-h-14 flex-col items-start justify-center rounded-lg border px-3 py-2 text-left text-xs', meta.className, selectedTableId === table.id && 'ring-2 ring-primary ring-offset-1')}>
                <span className="flex w-full items-center justify-between gap-2 font-semibold"><span className="truncate">{table.name} · {table.seats} chỗ</span><span className={cn('h-2 w-2 shrink-0 rounded-full', meta.dotClassName)} /></span>
                {status.totalVnd > 0 && <span className="mt-1 font-bold tabular-nums">{formatVnd(status.totalVnd)}{status.since ? ` · ${formatSeatedDuration(status.since, Date.now())}` : ''}</span>}
              </button>
            );
          })}
          {visibleTables.length === 0 && <p className="col-span-full rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">Khu vực này chưa có bàn.</p>}
        </div>
      )}
    </section>
  );
}
