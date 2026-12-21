export type TableShape = 'square' | 'rectangle' | 'round' | 'oval' | 'bar' | 'sofa';
export type FloorDecorKind = 'wall' | 'door' | 'counter' | 'plant' | 'window' | 'pillar';

export interface FloorZone {
  id: string;
  branchId: string;
  name: string;
  sortOrder: number;
  canvasWidth: number;
  canvasHeight: number;
  gridSize: number;
  version: number;
}

export interface CafeTable {
  id: string;
  branchId: string;
  zoneId: string;
  name: string;
  seats: number;
  shape: TableShape;
  width: number;
  height: number;
  posX: number;
  posY: number;
  rotation: number;
  color: string | null;
  badgeLabel: string | null;
  isLocked: boolean;
  sortOrder: number;
  version: number;
}

export interface FloorDecor {
  id: string;
  branchId: string;
  zoneId: string;
  kind: FloorDecorKind;
  label: string | null;
  posX: number;
  posY: number;
  width: number;
  height: number;
  rotation: number;
  color: string | null;
  sortOrder: number;
}

export interface FloorplanSnapshot {
  branchId: string;
  etag: string | null;
  zones: FloorZone[];
  tables: CafeTable[];
  decor: FloorDecor[];
}

export type FloorplanFetchResult =
  | { notModified: true }
  | { notModified: false; snapshot: FloorplanSnapshot };

/** Draft item used by the editor; id is null for unsaved items. */
export interface LayoutTableInput {
  id: string | null;
  name: string;
  seats: number;
  shape: TableShape;
  width: number;
  height: number;
  posX: number;
  posY: number;
  rotation: number;
  color: string | null;
  badgeLabel: string | null;
  isLocked: boolean;
  sortOrder: number;
}

export interface LayoutDecorInput {
  id: string | null;
  kind: FloorDecorKind;
  label: string | null;
  posX: number;
  posY: number;
  width: number;
  height: number;
  rotation: number;
  color: string | null;
  sortOrder: number;
}

export interface SaveZoneLayoutInput {
  branchId: string;
  zoneId: string;
  expectedVersion: number;
  tables: LayoutTableInput[];
  decor: LayoutDecorInput[];
}

export interface SaveZoneLayoutResult {
  zone: FloorZone;
  tables: CafeTable[];
  decor: FloorDecor[];
}

export interface BulkCreateTablesInput {
  branchId: string;
  zoneId: string;
  prefix: string;
  startNum: number;
  count: number;
  seats: number;
  shape: TableShape;
}

export interface ZoneInput {
  name: string;
  canvasWidth?: number;
  canvasHeight?: number;
  gridSize?: number;
  sortOrder?: number;
}

export interface FloorplanClient {
  getFloorplan(branchId: string, etag?: string | null): Promise<FloorplanFetchResult>;
  createZone(branchId: string, input: ZoneInput): Promise<FloorZone>;
  updateZone(zoneId: string, patch: Partial<ZoneInput>): Promise<FloorZone>;
  archiveZone(zoneId: string): Promise<void>;
  bulkCreateTables(input: BulkCreateTablesInput): Promise<{ created: CafeTable[]; skipped: string[] }>;
  saveZoneLayout(input: SaveZoneLayoutInput): Promise<SaveZoneLayoutResult>;
}

export type TableStatus = 'free' | 'occupied' | 'awaiting_payment' | 'locked';

export interface TableStatusInfo {
  status: TableStatus;
  orderId: string | null;
  totalVnd: number;
  since: string | null;
}

export const TABLE_SHAPE_LABELS: Record<TableShape, string> = {
  square: 'Vuông',
  rectangle: 'Chữ nhật',
  round: 'Tròn',
  oval: 'Bầu dục',
  bar: 'Quầy bar',
  sofa: 'Sofa',
};

export const DECOR_KIND_LABELS: Record<FloorDecorKind, string> = {
  wall: 'Tường',
  door: 'Cửa',
  counter: 'Quầy',
  plant: 'Cây',
  window: 'Cửa sổ',
  pillar: 'Cột',
};
