// =============================================================
// cacheRegistry.ts — единая точка управления кэшами данных полей.
//
// Проблема:
//   В системе 13+ localStorage-ключей (satellite stats, satellite images,
//   weather, AI summary, irrigation queue, catalog и т.д.). При удалении
//   плота/фермера/района записи в этих кэшах оставались навсегда →
//   утечка места и некорректные данные после reset/import.
//
// Решение:
//   Все кэши, завязанные на plotId/scopeId, чистятся централизованно
//   через один вызов. Каждый "владелец" регистрирует хук очистки.
//   DataContext вызывает эти функции при всех delete/reset/import.
// =============================================================

import { resetDerivedSnapshot } from './derivedState';

// ===== Ключи всех кэшей (единое место) =====
export const CACHE_KEYS = {
  SAT_STATS:         'agrocom_sat_stats_v3',
  SAT_IMAGES:        'agrocom_sat_images_v2',
  SH_CATALOG:        'agrocom_sh_catalog_v1',
  WEATHER:           'agrocom_weather_v3',
  AI_SUMMARY:        'agrocom_ai_summary_v1',
  IRR_QUEUE:         'agrocom_irr_queue_v1',
  SNAPSHOT_LAST_RUN: 'agrocom_snapshot_last_run',
} as const;

// ===== Утилиты удаления по префиксу plot/scope =====

function safeReadJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // quota / disabled storage — скорее всего запись с plotId уже исчезла
    try { localStorage.removeItem(key); } catch { /* ignore */ }
  }
}

/** Формат кэшей AgroSummary и IrrigationQueue — { byScope: { "scopeId::lang": [...] } } */
interface ScopedStore {
  byScope: Record<string, unknown[]>;
}

/**
 * Очистить все кэши, связанные с конкретными plotIds.
 * Вызывается в DataContext при deletePlot / bulkDeletePlots / импорте.
 */
export function purgeCachesForPlots(plotIds: string[]): void {
  if (plotIds.length === 0) return;
  const idSet = new Set(plotIds);

  // 1. Satellite stats (Map<plotId, stats> → Array<[plotId, stats]>)
  const satStats = safeReadJson<Array<[string, unknown]>>(CACHE_KEYS.SAT_STATS);
  if (satStats) {
    const filtered = satStats.filter(([pid]) => !idSet.has(pid));
    if (filtered.length !== satStats.length) {
      safeWriteJson(CACHE_KEYS.SAT_STATS, filtered);
    }
  }

  // 2. Satellite images (Map<`${plotId}__${indexType}`, entry>)
  const satImages = safeReadJson<Array<[string, unknown]>>(CACHE_KEYS.SAT_IMAGES);
  if (satImages) {
    const filtered = satImages.filter(([k]) => {
      const plotId = k.split('__')[0];
      return !idSet.has(plotId);
    });
    if (filtered.length !== satImages.length) {
      safeWriteJson(CACHE_KEYS.SAT_IMAGES, filtered);
    }
  }

  // 3. AI summary (scope='plot') — если когда-нибудь будем делать сводку на
  //    конкретный плот, она попадёт сюда. Сейчас scope='farmer'|'district',
  //    но сделаем future-proof: чистим по scopeId==plotId.
  purgeCachesForScopes(plotIds);

  // 4. Уведомляем подписчиков derived metrics (cached snapshot в памяти больше неактуален)
  resetDerivedSnapshot();
}

/**
 * Очистить кэши AI (summary/irrigation), связанные с конкретным scopeId
 * (district/farmer/plot). Вызывается при deleteDistrict / deleteFarmer / deletePlot.
 * Формат кэшей: { byScope: { "<scopeId>::<lang>": [...] } }
 */
export function purgeCachesForScopes(scopeIds: string[]): void {
  if (scopeIds.length === 0) return;
  const idSet = new Set(scopeIds);

  for (const key of [CACHE_KEYS.AI_SUMMARY, CACHE_KEYS.IRR_QUEUE]) {
    const store = safeReadJson<ScopedStore>(key);
    if (!store?.byScope) continue;
    let changed = false;
    for (const composite of Object.keys(store.byScope)) {
      const scopeId = composite.split('::')[0];
      if (idSet.has(scopeId)) {
        delete store.byScope[composite];
        changed = true;
      }
    }
    if (changed) {
      safeWriteJson(key, store);
    }
  }
}

/**
 * Полный сброс всех кэшей плотов (вызывается на resetToMocks).
 * Не удаляет пользовательские настройки (theme, language, sidebar, auth).
 */
export function purgeAllDataCaches(): void {
  for (const key of Object.values(CACHE_KEYS)) {
    try { localStorage.removeItem(key); } catch { /* ignore */ }
  }
  resetDerivedSnapshot();
}
