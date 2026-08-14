// =============================================================================
// irrigationQueueCache.ts — кэш очереди полива
// =============================================================================
// TTL: 4 часа (данные влажности меняются быстро)
// История: до 10 расчётов на каждый scope
// Хранилище: localStorage
// =============================================================================

import type { IrrigationQueue } from '../services/geminiIrrigationQueue';

const STORE_KEY = 'agrocom_irr_queue_v1';
const TTL_MS = 4 * 60 * 60 * 1000;        // 4 часа
const MAX_HISTORY_PER_SCOPE = 10;
const MAX_TOTAL_SCOPES = 50;

export interface CachedIrrigationQueue {
  scopeType: 'district' | 'farmer';
  scopeId: string;
  language: 'uz' | 'ru';
  fingerprint: string;
  queue: IrrigationQueue;
  cachedAt: number;
}

interface Store {
  byScope: Record<string, CachedIrrigationQueue[]>;
}

function emptyStore(): Store { return { byScope: {} }; }

function makeKey(scopeId: string, lang: 'uz' | 'ru'): string {
  return `${scopeId}::${lang}`;
}

function loadStore(): Store {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return emptyStore();
    const p = JSON.parse(raw);
    if (p?.byScope) return p as Store;
  } catch { /* ignore */ }
  return emptyStore();
}

function persistStore(store: Store): void {
  try {
    const keys = Object.keys(store.byScope);
    if (keys.length > MAX_TOTAL_SCOPES) {
      const sorted = keys
        .map(k => ({ k, t: lastAt(store.byScope[k]) }))
        .sort((a, b) => a.t - b.t);
      sorted.slice(0, sorted.length - MAX_TOTAL_SCOPES).forEach(({ k }) => delete store.byScope[k]);
    }
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    try {
      const trimmed: Store = { byScope: {} };
      Object.keys(store.byScope).slice(-10).forEach(k => { trimmed.byScope[k] = store.byScope[k]; });
      localStorage.setItem(STORE_KEY, JSON.stringify(trimmed));
    } catch {
      try { localStorage.removeItem(STORE_KEY); } catch { /* ignore */ }
    }
  }
}

function lastAt(arr: CachedIrrigationQueue[]): number {
  return arr?.length ? arr[arr.length - 1].cachedAt : 0;
}

// =============================================================================
// Public API
// =============================================================================

/**
 * Возвращает свежий кэш (TTL + fingerprint не изменился).
 */
export function getCachedQueue(
  scopeId: string,
  language: 'uz' | 'ru',
  fingerprint: string,
): CachedIrrigationQueue | null {
  const store = loadStore();
  const arr = store.byScope[makeKey(scopeId, language)];
  if (!arr?.length) return null;
  const last = arr[arr.length - 1];
  if (Date.now() - last.cachedAt > TTL_MS) return null;
  if (last.fingerprint !== fingerprint) return null;
  return last;
}

/**
 * Возвращает последний кэш независимо от TTL (для stale-while-revalidate).
 */
export function getStaleQueue(
  scopeId: string,
  language: 'uz' | 'ru',
): CachedIrrigationQueue | null {
  const store = loadStore();
  const arr = store.byScope[makeKey(scopeId, language)];
  return arr?.length ? arr[arr.length - 1] : null;
}

export function setCachedQueue(entry: CachedIrrigationQueue): void {
  const store = loadStore();
  const key = makeKey(entry.scopeId, entry.language);
  if (!store.byScope[key]) store.byScope[key] = [];
  store.byScope[key].push(entry);
  if (store.byScope[key].length > MAX_HISTORY_PER_SCOPE) {
    store.byScope[key] = store.byScope[key].slice(-MAX_HISTORY_PER_SCOPE);
  }
  persistStore(store);
}

export function getQueueHistory(
  scopeId: string,
  language: 'uz' | 'ru',
): CachedIrrigationQueue[] {
  return loadStore().byScope[makeKey(scopeId, language)] ?? [];
}

/** Сколько часов осталось до окончания TTL. */
export function getCacheRemainingHours(cachedAt: number): number {
  const ms = TTL_MS - (Date.now() - cachedAt);
  return ms <= 0 ? 0 : Math.floor(ms / 3600000);
}

/** Сколько минут осталось (для более точного отображения < 1 ч). */
export function getCacheRemainingMinutes(cachedAt: number): number {
  const ms = TTL_MS - (Date.now() - cachedAt);
  return ms <= 0 ? 0 : Math.ceil(ms / 60000);
}
