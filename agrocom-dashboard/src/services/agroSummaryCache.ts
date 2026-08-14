// =============================================================================
// Кэш и история AI-сводок
// =============================================================================
// - 24-часовой TTL: повторный клик в течение суток не делает запрос в Gemini
// - fingerprint: если данные изменились (новая запись в дневнике, новые
//   датчики, новый снимок NDVI) — кэш инвалидируется автоматически.
// - история: храним последние 10 сводок на каждый scope, чтобы фермер мог
//   сравнить как менялись рекомендации со временем.
// =============================================================================

import type { AgroSummary } from './geminiAgronomist';

const STORE_KEY = 'agrocom_ai_summary_v1';
const TTL_MS = 24 * 60 * 60 * 1000; // 24 часа
const MAX_HISTORY_PER_SCOPE = 10;
const MAX_TOTAL_SCOPES = 100; // защита от безудержного роста localStorage

export interface CachedAgroSummary {
  scope: 'plot' | 'farmer';
  scopeId: string;        // plotId или farmerId
  language: 'uz' | 'ru';
  fingerprint: string;
  summary: AgroSummary;
  cachedAt: number;       // ms
}

interface Store {
  /** Карта scopeId+lang → массив сводок (последняя в конце). */
  byScope: Record<string, CachedAgroSummary[]>;
}

function emptyStore(): Store { return { byScope: {} }; }

function makeKey(scopeId: string, language: 'uz' | 'ru'): string {
  return `${scopeId}::${language}`;
}

function loadStore(): Store {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return emptyStore();
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.byScope) return parsed as Store;
  } catch {
    // повреждённый JSON
  }
  return emptyStore();
}

function persistStore(store: Store): void {
  try {
    // защита: ограничиваем количество scopeов
    const keys = Object.keys(store.byScope);
    if (keys.length > MAX_TOTAL_SCOPES) {
      // удаляем самые старые scopes (по последнему cachedAt)
      const sorted = keys
        .map(k => ({ k, t: lastCachedAt(store.byScope[k]) }))
        .sort((a, b) => a.t - b.t);
      const toRemove = sorted.slice(0, sorted.length - MAX_TOTAL_SCOPES);
      for (const { k } of toRemove) delete store.byScope[k];
    }
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    // QuotaExceeded — самый агрессивный фолбэк: очищаем всё кроме последних 10 scope
    try {
      const keys = Object.keys(store.byScope);
      const trimmed: Store = { byScope: {} };
      for (const k of keys.slice(-10)) trimmed.byScope[k] = store.byScope[k];
      localStorage.setItem(STORE_KEY, JSON.stringify(trimmed));
    } catch {
      try { localStorage.removeItem(STORE_KEY); } catch { /* ignore */ }
    }
  }
}

function lastCachedAt(arr: CachedAgroSummary[]): number {
  if (!arr || arr.length === 0) return 0;
  return arr[arr.length - 1].cachedAt;
}

// =============================================================================
// PUBLIC API
// =============================================================================

/**
 * Возвращает кэш если:
 *  - есть запись для scope+lang
 *  - запись не старше TTL
 *  - fingerprint совпадает с текущим (данные не изменились)
 */
export function getCachedSummary(
  scopeId: string,
  language: 'uz' | 'ru',
  currentFingerprint: string,
): CachedAgroSummary | null {
  const store = loadStore();
  const arr = store.byScope[makeKey(scopeId, language)];
  if (!arr || arr.length === 0) return null;
  
  const last = arr[arr.length - 1];
  const age = Date.now() - last.cachedAt;
  if (age > TTL_MS) return null;
  if (last.fingerprint !== currentFingerprint) return null;
  return last;
}

/**
 * Возвращает последнюю кэшированную сводку независимо от свежести fingerprint.
 * Используется для отображения "истекшей" сводки пока идёт регенерация.
 */
export function getStaleSummary(
  scopeId: string,
  language: 'uz' | 'ru',
): CachedAgroSummary | null {
  const store = loadStore();
  const arr = store.byScope[makeKey(scopeId, language)];
  if (!arr || arr.length === 0) return null;
  return arr[arr.length - 1];
}

export function setCachedSummary(entry: CachedAgroSummary): void {
  const store = loadStore();
  const key = makeKey(entry.scopeId, entry.language);
  if (!store.byScope[key]) store.byScope[key] = [];
  store.byScope[key].push(entry);
  // Обрезаем историю
  if (store.byScope[key].length > MAX_HISTORY_PER_SCOPE) {
    store.byScope[key] = store.byScope[key].slice(-MAX_HISTORY_PER_SCOPE);
  }
  persistStore(store);
}

export function getSummaryHistory(
  scopeId: string,
  language: 'uz' | 'ru',
): CachedAgroSummary[] {
  const store = loadStore();
  return store.byScope[makeKey(scopeId, language)] ?? [];
}

export function clearScopeHistory(scopeId: string, language: 'uz' | 'ru'): void {
  const store = loadStore();
  delete store.byScope[makeKey(scopeId, language)];
  persistStore(store);
}

/** Сколько часов осталось до истечения TTL (округлённо вниз). 0 если нет кэша. */
export function getCacheRemainingHours(cachedAt: number): number {
  const remainingMs = TTL_MS - (Date.now() - cachedAt);
  if (remainingMs <= 0) return 0;
  return Math.floor(remainingMs / (60 * 60 * 1000));
}
