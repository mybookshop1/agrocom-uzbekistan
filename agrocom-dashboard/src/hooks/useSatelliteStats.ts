import { useEffect, useState, useCallback } from 'react';
import { 
  getMultiIndexStatistics, 
  getLatestScene,
  invalidateCatalogCache,
  isApiConfigured, 
  type RealSatelliteStats 
} from '../services/sentinelHub';
import { puTracker } from '../services/puTracker';
import { resetDerivedSnapshot } from '../utils/derivedState';

const CACHE_KEY = 'agrocom_sat_stats_v3';
// Окно поиска Sentinel-2: увеличено с 30 до 60 дней. Причина: в Узбекистане
// зимой (ноябрь–март) бывают долгие периоды сплошной облачности, при которых
// за 30 дней может не быть ни одного снимка с cloud<30%.
const STATS_PERIOD_DAYS = 60;
// Если cached.date старше этого порога — даже при "daily cache hit" делаем
// новый catalog-запрос. Sentinel-2 проходит над точкой раз в ~5 дней, поэтому
// считать "нет свежих данных" если прошло >7 дней — значит реально что-то не так.
const STALE_AFTER_DAYS = 7;
// Если даже catalog не нашёл свежих снимков, но в кэше есть очень старая
// запись — НЕ отдаём её молча, а бросаем ошибку. Иначе пользователь
// неделями/месяцами видит устаревший NDVI.
const MAX_ACCEPTABLE_STALE_DAYS = 30;

function daysSince(isoDate: string): number {
  try {
    const ms = Date.now() - new Date(isoDate).getTime();
    return Math.max(0, Math.floor(ms / 86400000));
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

interface CacheEntry extends RealSatelliteStats {
  fetchedAt: number;
  cloudCoverage?: number;
  // === Daily-bound check ===
  // ISO-дата (YYYY-MM-DD) последней проверки catalog для этого plotId.
  // Если совпадает с сегодняшней — НЕ делаем НИ ОДНОГО запроса (даже catalog).
  lastChecked?: string;
}

const memoryCache: Map<string, CacheEntry> = (() => {
  try {
    const stored = localStorage.getItem(CACHE_KEY);
    if (stored) {
      const arr = JSON.parse(stored) as Array<[string, CacheEntry]>;
      return new Map(arr);
    }
  } catch {}
  return new Map();
})();

const persistCache = () => {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(Array.from(memoryCache.entries())));
  } catch (e) {
    // Quota exceeded — даже если не смогли сохранить, memoryCache обновился,
    // и мы обязаны уведомить подписчиков, иначе fingerprint AI не заметит
    // новые данные в этой сессии.
    console.warn('[useSatelliteStats] persist failed (quota?)', e);
  } finally {
    // ВАЖНО: reset подписок делаем всегда, даже при ошибке записи.
    resetDerivedSnapshot();
  }
};

// === Cross-tab sync: если другая вкладка обновила кэш, перечитываем в эту ===
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === CACHE_KEY) {
      try {
        memoryCache.clear();
        if (e.newValue) {
          const arr = JSON.parse(e.newValue) as Array<[string, CacheEntry]>;
          for (const [k, v] of arr) memoryCache.set(k, v);
        }
        resetDerivedSnapshot();
      } catch { /* ignore */ }
    }
  });
}

const todayUTC = (): string => new Date().toISOString().split('T')[0];

const inFlight: Map<string, Promise<CacheEntry>> = new Map();

/**
 * Гарантирует что в кэше есть свежие Sentinel Hub данные для плота.
 * Можно вызывать императивно (не только из React-компонента), например
 * перед отправкой в Gemini на DistrictDashboard, где большинство плотов
 * никогда не открывали через PlotDetail.
 */
export async function ensureSatelliteStats(
  plotId: string,
  polygon: [number, number][],
  forceRefresh = false,
): Promise<CacheEntry | null> {
  if (!isApiConfigured() || !plotId || polygon.length === 0) return null;
  try {
    return await fetchOrCache(plotId, polygon, forceRefresh);
  } catch (e) {
    console.warn(`[ensureSatelliteStats] Failed for ${plotId}:`, e);
    return null;
  }
}

async function fetchOrCache(
  plotId: string, 
  polygon: [number, number][],
  forceRefresh: boolean,
): Promise<CacheEntry> {
  if (inFlight.has(plotId) && !forceRefresh) {
    return inFlight.get(plotId)!;
  }
  
  const promise = (async () => {
    const cached = memoryCache.get(plotId);
    const today = todayUTC();

    // === ПРАВИЛО №1 (daily short-circuit) ===
    // Если сегодня уже проверяли И данные достаточно свежие (≤ STALE_AFTER_DAYS)
    // — не делаем сетевых запросов. Раньше условие было "lastChecked===today"
    // без проверки возраста данных → если catalog однажды вернул очень старую
    // дату (например зимой при сплошной облачности), эта дата "застревала"
    // на днях/неделях без попытки обновиться.
    if (!forceRefresh && cached && cached.lastChecked === today) {
      const age = daysSince(cached.date);
      if (age <= STALE_AFTER_DAYS) {
        console.log(`[useSatelliteStats] ✓ Daily cache hit для ${plotId} (снимок от ${cached.date}, ${age} дн)`);
        puTracker.saved('catalog', `Stats daily check skipped`);
        puTracker.saved('statistics', `Stats payload reused (daily)`);
        return cached;
      }
      console.log(`[useSatelliteStats] Cached snapshot устарел (${cached.date}, ${age} дн) — принудительно проверяем catalog`);
    }

    // === ПРАВИЛО №2: проверяем catalog ===
    // Увеличили default daysBack до 90 — в зимнем Узбекистане при жёстком
    // maxCloudCoverage=30 за 30 дней может не быть ни одного снимка.
    const latestScene = await getLatestScene(polygon, STATS_PERIOD_DAYS, 30);

    if (!latestScene) {
      // Catalog вернул null даже с fallback'ом (см. getLatestScene — там уже
      // эскалация до 120 дней и cc<=90%). Если кэш есть и он не слишком стар —
      // отдадим его. Но если он старше MAX_ACCEPTABLE_STALE_DAYS → это уже
      // не данные, а руина → бросаем ошибку, чтобы UI показал "нет данных".
      if (cached) {
        const age = daysSince(cached.date);
        if (age <= MAX_ACCEPTABLE_STALE_DAYS) {
          console.warn(`[useSatelliteStats] Catalog пуст, отдаём кэш от ${cached.date} (${age} дн) для ${plotId}`);
          return cached;
        }
        console.error(`[useSatelliteStats] Catalog пуст И кэш слишком старый (${cached.date}, ${age} дн) для ${plotId} → отказ`);
      }
      throw new Error('NO_SATELLITE_DATA_AVAILABLE');
    }

    // === ПРАВИЛО №3: catalog показал ту же дату что и в кэше ===
    if (!forceRefresh && cached && cached.date === latestScene.date) {
      console.log(`[useSatelliteStats] ✓ Catalog подтвердил, snapshot тот же (${cached.date}), статистика не запрашивается`);
      puTracker.saved('statistics', `Stats reused (catalog confirmed same date)`);
      const updated: CacheEntry = { ...cached, lastChecked: today };
      memoryCache.set(plotId, updated);
      persistCache();
      return updated;
    }

    // === ПРАВИЛО №4: новый снимок → запрос статистики ===
    const today_d = new Date();
    const fromDate = new Date(today_d);
    fromDate.setDate(fromDate.getDate() - STATS_PERIOD_DAYS);

    // Передаём catalog-овый maxCloudCoverage+буфер в Statistical API, иначе
    // при catalog=45% cloud он бы не увидел этот снимок (раньше был жёсткий
    // default 30%).
    const statsCloudThreshold = Math.max(60, Math.ceil(latestScene.cloudCoverage + 10));
    const stats = await getMultiIndexStatistics(
      polygon,
      fromDate.toISOString().split('T')[0],
      today_d.toISOString().split('T')[0],
      statsCloudThreshold,
    );

    const entry: CacheEntry = {
      ...stats,
      fetchedAt: Date.now(),
      cloudCoverage: latestScene.cloudCoverage,
      lastChecked: today,
    };
    memoryCache.set(plotId, entry);
    persistCache();
    return entry;
  })();
  
  inFlight.set(plotId, promise);
  // .finally() возвращает НОВЫЙ промис: при отклонении `promise` дериват тоже
  // отклоняется и остаётся без обработчика → «Unhandled Promise Rejection» в
  // консоли. Саму ошибку обрабатывает вызывающий (ему возвращается `promise`),
  // поэтому здесь гасим только дериват.
  promise.finally(() => inFlight.delete(plotId)).catch(() => {});
  return promise;
}

export interface UseSatelliteStatsResult {
  stats: RealSatelliteStats | null;
  loading: boolean;
  error: string | null;
  isReal: boolean;
  isCached: boolean;
  cloudCoverage?: number;
  refetch: () => void;
}

export function useSatelliteStats(
  plotId: string,
  polygon: [number, number][],
): UseSatelliteStatsResult {
  const cached = memoryCache.get(plotId);
  const [stats, setStats] = useState<RealSatelliteStats | null>(cached || null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isCached, setIsCached] = useState(!!cached);
  const [cloudCoverage, setCloudCoverage] = useState<number | undefined>(cached?.cloudCoverage);
  const [reloadKey, setReloadKey] = useState(0);

  // Стабильный ключ полигона для зависимостей useEffect.
  // Без этого смена геометрии плота при том же plotId не триггерит перезапрос.
  const polyKey = polygon.map(([a, b]) => `${a.toFixed(5)},${b.toFixed(5)}`).join(';');

  const refetch = useCallback(() => {
    memoryCache.delete(plotId);
    persistCache();
    invalidateCatalogCache(polygon);  // также сбрасываем catalog
    setReloadKey(k => k + 1);
  }, [plotId, polygon]);

  useEffect(() => {
    if (!isApiConfigured() || !plotId || polygon.length === 0) return;

    const cur = memoryCache.get(plotId);

    // === SHORT-CIRCUIT: проверяли сегодня И данные свежие → UI без запросов ===
    // Если данные старше STALE_AFTER_DAYS, короткий путь не срабатывает и мы
    // идём в fetchOrCache, где catalog проверит есть ли свежие снимки.
    if (cur && cur.lastChecked === todayUTC() && reloadKey === 0 && daysSince(cur.date) <= STALE_AFTER_DAYS) {
      setStats(cur);
      setCloudCoverage(cur.cloudCoverage);
      setIsCached(true);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchOrCache(plotId, polygon, reloadKey > 0)
      .then(entry => {
        if (cancelled) return;
        setStats(entry);
        setCloudCoverage(entry.cloudCoverage);
        setIsCached(entry.lastChecked === todayUTC() && Date.now() - entry.fetchedAt > 1000);
        setLoading(false);
      })
      .catch(err => {
        if (cancelled) return;
        console.error('[useSatelliteStats] Error:', err);
        setError(err.message || 'Failed to fetch satellite stats');
        setLoading(false);
      });

    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plotId, polyKey, reloadKey]);
  
  return {
    stats,
    loading,
    error,
    isReal: !!stats,
    isCached: isCached && !!stats,
    cloudCoverage,
    refetch,
  };
}

// === Утилиты для пересчёта зависимых метрик от реального NDVI ===

/**
 * Прогноз урожайности (ц/га) на основе текущего NDVI и базовой урожайности
 * для культуры. БАЗОВАЯ УРОЖАЙНОСТЬ берётся из настраиваемых agroParams
 * или из target_yield_centners_per_ha (план фермера, если задан).
 *
 * Если задан план фермера — он используется как baseline (NDVI=0.7 ≈ план).
 * Иначе используется региональная средняя из agroParams.
 */
import { getAgroParam } from '../config/agroParams';
import type { CropType } from '../types';

export function calcRealYieldForecast(
  realNDVI: number,
  crop: CropType,
  targetYield_centners_per_ha?: number,
): number {
  const base = targetYield_centners_per_ha ?? getAgroParam(crop, 'baseYield_centners_per_ha');
  // factor: NDVI 0.7 → 1.0 (план); 0.4 → 0.57; 0.85 → 1.21
  const factor = Math.max(0.2, Math.min(1.3, realNDVI / 0.7));
  return Math.round(base * factor * 10) / 10;
}

// Backward-compat re-export единой формулы из derivedState
export { unifiedStatus as calcRealStatus } from '../utils/derivedState';

export function calcWaterStress(ndmi: number): 'good' | 'moderate' | 'high' {
  if (ndmi >= 0.3) return 'good';
  if (ndmi >= 0) return 'moderate';
  return 'high';
}
