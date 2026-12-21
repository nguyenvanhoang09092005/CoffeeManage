import type { MenuItem } from './types';

/** Normalize Vietnamese text for accent-insensitive, case-insensitive search. */
export function normalizeVietnamese(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .trim();
}

export function matchesVietnameseSearch(item: Pick<MenuItem, 'name' | 'category'>, query: string): boolean {
  const needle = normalizeVietnamese(query);
  if (!needle) return true;
  const hay = normalizeVietnamese(`${item.name} ${item.category ?? ''}`);
  return hay.includes(needle);
}

const POPULAR_KEY_PREFIX = 'cm:popular-items:';
const DRAFT_CART_PREFIX = 'cm:order-draft:';

export function readPopularItemCounts(branchId: string): Record<string, number> {
  if (typeof window === 'undefined' || !branchId) return {};
  try {
    const raw = window.localStorage.getItem(`${POPULAR_KEY_PREFIX}${branchId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, number>;
    }
  } catch {
    // ignore corrupted storage
  }
  return {};
}

export function recordPopularItems(branchId: string, itemIds: string[]): Record<string, number> {
  const counts = readPopularItemCounts(branchId);
  for (const id of itemIds) {
    counts[id] = (counts[id] ?? 0) + 1;
  }
  if (typeof window !== 'undefined' && branchId) {
    try {
      window.localStorage.setItem(`${POPULAR_KEY_PREFIX}${branchId}`, JSON.stringify(counts));
    } catch {
      // ignore quota error
    }
  }
  return counts;
}

export interface PersistedDraftLine {
  menuItemId: string;
  qty: number;
  note: string;
}

export interface PersistedOrderDraft {
  tableLabel: string;
  lines: PersistedDraftLine[];
  savedAt: string;
}

export function readOrderDraft(branchId: string, ownerId = 'legacy'): PersistedOrderDraft | null {
  if (typeof window === 'undefined' || !branchId) return null;
  try {
    const raw = window.localStorage.getItem(`${DRAFT_CART_PREFIX}${ownerId}:${branchId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedOrderDraft;
    if (!parsed || !Array.isArray(parsed.lines)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveOrderDraft(branchId: string, draft: PersistedOrderDraft | null, ownerId = 'legacy'): void {
  if (typeof window === 'undefined' || !branchId) return;
  try {
    if (!draft || draft.lines.length === 0) {
      window.localStorage.removeItem(`${DRAFT_CART_PREFIX}${ownerId}:${branchId}`);
    } else {
      window.localStorage.setItem(`${DRAFT_CART_PREFIX}${ownerId}:${branchId}`, JSON.stringify(draft));
    }
  } catch {
    // ignore storage errors
  }
}
