import { memo, useCallback, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from 'react';
import { cn } from '../../lib/utils';
import { formatVnd } from '../operations/format';
import { TABLE_STATUS_META, formatSeatedDuration } from './table-status';
import type { CafeTable, FloorDecor, FloorZone, TableStatusInfo } from './types';

export interface FloorplanCanvasProps {
  zone: FloorZone;
  tables: CafeTable[];
  decor?: FloorDecor[];
  statusByTableId?: ReadonlyMap<string, TableStatusInfo>;
  selectedIds?: ReadonlySet<string>;
  editable?: boolean;
  compact?: boolean;
  onSelect?: (table: CafeTable, multi: boolean) => void;
  onInteractionStart?: () => void;
  onInteractionEnd?: () => void;
  onMove?: (tableId: string, posX: number, posY: number) => void;
  onResize?: (tableId: string, width: number, height: number) => void;
  onMoveDecor?: (decorId: string, posX: number, posY: number) => void;
}

type DragState = {
  kind: 'table' | 'decor';
  id: string;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  width: number;
  height: number;
  resize: boolean;
};

interface FloorplanTableProps {
  table: CafeTable;
  status: TableStatusInfo;
  selected: boolean;
  editable: boolean;
  compact: boolean;
  onPointerDown: (event: ReactPointerEvent<HTMLElement>, table: CafeTable, resize: boolean) => void;
  canvasWidth: number;
  canvasHeight: number;
  onSelect?: (table: CafeTable, multi: boolean) => void;
}

function sameTableProps(
  previous: FloorplanTableProps,
  next: FloorplanTableProps,
) {
  return previous.table === next.table && previous.status.status === next.status.status &&
    previous.status.orderId === next.status.orderId && previous.status.totalVnd === next.status.totalVnd &&
    previous.status.since === next.status.since && previous.selected === next.selected &&
    previous.editable === next.editable && previous.compact === next.compact && previous.canvasWidth === next.canvasWidth &&
    previous.canvasHeight === next.canvasHeight && previous.onPointerDown === next.onPointerDown && previous.onSelect === next.onSelect;
}

const FloorplanTable = memo(function FloorplanTable({
  table,
  status,
  selected,
  editable,
  compact,
  canvasWidth,
  canvasHeight,
  onPointerDown,
  onSelect,
}: FloorplanTableProps) {
  const meta = TABLE_STATUS_META[status.status];
  const shape = table.shape === 'round' ? 'rounded-full' : table.shape === 'oval' ? 'rounded-[50%]' : table.shape === 'sofa' ? 'rounded-2xl' : table.shape === 'bar' ? 'rounded-md' : table.shape === 'rectangle' ? 'rounded-lg' : 'rounded-xl';
  return (
    <button
      type="button"
      aria-label={`${table.name}, ${meta.label}${status.totalVnd ? `, ${formatVnd(status.totalVnd)}` : ''}`}
      aria-pressed={selected}
      onClick={(event) => onSelect?.(table, event.shiftKey || event.ctrlKey || event.metaKey)}
      onPointerDown={(event) => editable && onPointerDown(event, table, false)}
      className={cn(
        'absolute z-10 flex select-none flex-col items-center justify-center border-2 px-1 text-center shadow-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        shape,
        meta.className,
        selected && 'z-20 ring-2 ring-primary ring-offset-2 ring-offset-background',
        editable ? 'cursor-grab touch-none active:cursor-grabbing' : 'cursor-pointer hover:brightness-95',
        compact ? 'gap-0 text-[10px]' : 'gap-0.5 text-xs',
      )}
      style={{
        left: `${(table.posX / canvasWidth) * 100}%`,
        top: `${(table.posY / canvasHeight) * 100}%`,
        width: `${(table.width / canvasWidth) * 100}%`,
        height: `${(table.height / canvasHeight) * 100}%`,
        transform: `rotate(${table.rotation}deg)`,
        ...(table.color ? { borderColor: table.color } : {}),
      }}
    >
      <span className="max-w-full truncate font-bold leading-tight">{table.name}</span>
      {!compact && <span className="leading-tight opacity-75">{table.seats} chỗ</span>}
      {status.orderId && status.totalVnd > 0 && (
        <span className="max-w-full truncate font-semibold tabular-nums">{formatVnd(status.totalVnd)}</span>
      )}
      {!compact && status.since && (
        <span className="leading-tight opacity-80">{formatSeatedDuration(status.since, Date.now())}</span>
      )}
      {table.badgeLabel && !compact && <span className="max-w-full truncate rounded bg-black/10 px-1 text-[9px]">{table.badgeLabel}</span>}
      {editable && selected && (
        <span
          role="presentation"
          onPointerDown={(event) => onPointerDown(event, table, true)}
          className="absolute -right-2 -bottom-2 h-4 w-4 touch-none rounded-sm border-2 border-background bg-primary"
        />
      )}
    </button>
  );
}, sameTableProps);

const DECOR_LABEL: Record<FloorDecor['kind'], string> = {
  wall: 'Tường', door: 'Cửa', counter: 'Quầy', plant: 'Cây', window: 'Cửa sổ', pillar: 'Cột',
};

export function FloorplanCanvas({
  zone,
  tables,
  decor = [],
  statusByTableId,
  selectedIds = new Set<string>(),
  editable = false,
  compact = false,
  onSelect,
  onInteractionStart,
  onInteractionEnd,
  onMove,
  onResize,
  onMoveDecor,
}: FloorplanCanvasProps) {
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const panRef = useRef<{ x: number; y: number; originX: number; originY: number } | null>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const selectTable = useCallback((table: CafeTable, multi: boolean) => onSelectRef.current?.(table, multi), []);

  const point = useCallback((event: ReactPointerEvent) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const x = (event.clientX - rect.left - rect.width / 2 - pan.x) / zoom + rect.width / 2;
    const y = (event.clientY - rect.top - rect.height / 2 - pan.y) / zoom + rect.height / 2;
    return { x: x / rect.width * zone.canvasWidth, y: y / rect.height * zone.canvasHeight };
  }, [pan.x, pan.y, zoom, zone.canvasHeight, zone.canvasWidth]);

  const startTableDrag = useCallback((event: ReactPointerEvent<HTMLElement>, table: CafeTable, resize: boolean) => {
    if (!editable || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    onInteractionStart?.();
    const p = point(event);
    dragRef.current = { kind: 'table', id: table.id, startX: p.x, startY: p.y, originX: table.posX, originY: table.posY, width: table.width, height: table.height, resize };
  }, [editable, onInteractionStart, point]);

  const startDecorDrag = useCallback((event: ReactPointerEvent<HTMLDivElement>, item: FloorDecor) => {
    if (!editable || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    onInteractionStart?.();
    const p = point(event);
    dragRef.current = { kind: 'decor', id: item.id, startX: p.x, startY: p.y, originX: item.posX, originY: item.posY, width: item.width, height: item.height, resize: false };
  }, [editable, onInteractionStart, point]);

  const handlePointerMove = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current) {
      const drag = dragRef.current;
      const p = point(event);
      const snap = Math.max(1, zone.gridSize);
      const snapToGrid = (value: number) => Math.max(0, Math.round(value / snap) * snap);
      if (drag.kind === 'decor') {
        onMoveDecor?.(
          drag.id,
          Math.min(zone.canvasWidth - drag.width, snapToGrid(drag.originX + p.x - drag.startX)),
          Math.min(zone.canvasHeight - drag.height, snapToGrid(drag.originY + p.y - drag.startY)),
        );
      } else if (drag.resize) {
        onResize?.(
          drag.id,
          Math.min(600, zone.canvasWidth - drag.originX, Math.max(40, snapToGrid(drag.width + p.x - drag.startX))),
          Math.min(600, zone.canvasHeight - drag.originY, Math.max(40, snapToGrid(drag.height + p.y - drag.startY))),
        );
      } else {
        onMove?.(
          drag.id,
          Math.min(zone.canvasWidth - drag.width, snapToGrid(drag.originX + p.x - drag.startX)),
          Math.min(zone.canvasHeight - drag.height, snapToGrid(drag.originY + p.y - drag.startY)),
        );
      }
      return;
    }
    if (panRef.current) {
      setPan({ x: panRef.current.originX + event.clientX - panRef.current.x, y: panRef.current.originY + event.clientY - panRef.current.y });
    }
  }, [onMove, onMoveDecor, onResize, point, zone.canvasHeight, zone.canvasWidth, zone.gridSize]);

  const stopPointer = useCallback(() => {
    dragRef.current = null;
    panRef.current = null;
    onInteractionEnd?.();
  }, [onInteractionEnd]);

  const onWheel = useCallback((event: ReactWheelEvent<HTMLDivElement>) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    setZoom((current) => Math.min(2.5, Math.max(0.5, current + (event.deltaY < 0 ? 0.1 : -0.1))));
  }, []);

  return (
    <div className="relative overflow-hidden rounded-xl border border-border bg-card" onWheel={onWheel}>
      <div className="absolute right-2 top-2 z-30 flex items-center gap-1 rounded-lg border border-border bg-card/95 p-1 shadow-sm">
        <button type="button" aria-label="Thu nhỏ sơ đồ" className="h-9 w-9 rounded hover:bg-muted" onClick={() => setZoom((v) => Math.max(0.5, v - 0.1))}>−</button>
        <span className="min-w-10 text-center text-xs tabular-nums">{Math.round(zoom * 100)}%</span>
        <button type="button" aria-label="Phóng to sơ đồ" className="h-9 w-9 rounded hover:bg-muted" onClick={() => setZoom((v) => Math.min(2.5, v + 0.1))}>+</button>
        <button type="button" aria-label="Đặt lại khung sơ đồ" className="h-9 rounded px-2 text-xs hover:bg-muted" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}>Vừa khung</button>
      </div>
      <div
        ref={canvasRef}
        className="relative min-h-64 w-full touch-none overflow-hidden bg-muted/20"
        style={{ aspectRatio: `${zone.canvasWidth} / ${zone.canvasHeight}` }}
        onPointerDown={(event) => {
          if (!(event.target as HTMLElement).closest('button') && editable && event.button === 0) {
            panRef.current = { x: event.clientX, y: event.clientY, originX: pan.x, originY: pan.y };
            event.currentTarget.setPointerCapture(event.pointerId);
          }
        }}
        onPointerMove={handlePointerMove}
        onPointerUp={stopPointer}
        onPointerCancel={stopPointer}
      >
        <div
          className="absolute left-1/2 top-1/2 origin-center bg-background"
          style={{
            width: '100%',
            height: '100%',
            transform: `translate(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y}px)) scale(${zoom})`,
            backgroundImage: `linear-gradient(to right, var(--color-border) 1px, transparent 1px), linear-gradient(to bottom, var(--color-border) 1px, transparent 1px)`,
            backgroundSize: `${Math.max(10, zone.gridSize)}px ${Math.max(10, zone.gridSize)}px`,
          }}
        >
          {decor.map((item) => (
            <div key={item.id} aria-label={item.label ?? DECOR_LABEL[item.kind]} onPointerDown={editable ? (event) => startDecorDrag(event, item) : undefined} className={cn('absolute flex items-center justify-center overflow-hidden text-[10px] text-muted-foreground', editable ? 'cursor-grab touch-none active:cursor-grabbing' : 'pointer-events-none', item.kind === 'plant' ? 'rounded-full border border-emerald-700/50 bg-emerald-100/70' : item.kind === 'door' ? 'rounded-full border border-amber-700/40 bg-amber-100/50' : 'border border-stone-500/50 bg-stone-300/70')} style={{ left: `${item.posX / zone.canvasWidth * 100}%`, top: `${item.posY / zone.canvasHeight * 100}%`, width: `${item.width / zone.canvasWidth * 100}%`, height: `${item.height / zone.canvasHeight * 100}%`, transform: `rotate(${item.rotation}deg)`, ...(item.color ? { backgroundColor: item.color } : {}) }}>{item.label ?? DECOR_LABEL[item.kind]}</div>
          ))}
          {tables.map((table) => (
            <FloorplanTable
              key={table.id}
              table={table}
              status={statusByTableId?.get(table.id) ?? { status: table.isLocked ? 'locked' : 'free', orderId: null, totalVnd: 0, since: null }}
              selected={selectedIds.has(table.id)}
              editable={editable}
              compact={compact}
              canvasWidth={zone.canvasWidth}
              canvasHeight={zone.canvasHeight}
              onPointerDown={startTableDrag}
              onSelect={selectTable}
            />
          ))}
        </div>
      </div>
      {!compact && (
        <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-border px-3 py-2 text-[11px] text-muted-foreground">
          {Object.values(TABLE_STATUS_META).map((status) => <span key={status.label} className="inline-flex items-center gap-1"><span className={cn('h-2 w-2 rounded-full', status.dotClassName)} />{status.label}</span>)}
          {editable && <span className="ml-auto">Kéo bàn để di chuyển · ⌘/Ctrl + cuộn để zoom</span>}
        </div>
      )}
    </div>
  );
}
