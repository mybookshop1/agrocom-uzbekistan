import { useEffect, useState, useCallback } from 'react';
import { 
  getSatelliteImage, 
  getLatestScene,
  invalidateCatalogCache,
  isApiConfigured, 
  type IndexType 
} from '../services/sentinelHub';
import { puTracker } from '../services/puTracker';

const CACHE_KEY = 'agrocom_sat_images_v2';
// Окно поиска увеличено с 30 до 60 дней — то же что и в useSatelliteStats.
// Зимой в Узбекистане часты длинные периоды сплошной облачности.
const STATS_PERIOD_DAYS = 60;
const STALE_AFTER_DAYS = 7;              // >7 дней без нового снимка → проверяем catalog заново
const MAX_CACHE_ENTRIES = 80;            // ~80 кадров × ~80КБ ≈ 6 МБ — в пределах localStorage
const MAX_DATAURL_LENGTH = 600 * 1024;   // 600 КБ на 1 кадр (на случай странно больших PNG)

function daysSinceDate(isoDate: string): number {
  try {
    const ms = Date.now() - new Date(isoDate).getTime();
    return Math.max(0, Math.floor(ms / 86400000));
  } catch { return Number.POSITIVE_INFINITY; }
}

// === Persistent cache в localStorage ===
// Ключ: `${plotId}__${indexType}` (БЕЗ даты — всегда хранится 1 запись на (plot, index)).
// Когда catalog показывает новую дату — старая запись перезаписывается.
interface ImageCacheEntry {
  dataUrl: string;        // base64-кодированное PNG (отлично хранится в localStorage)
  dataDate: string;       // дата фактического снимка от Catalog
  fetchedAt: number;      // когда мы это скачали (ms epoch)
  lastChecked?: string;   // ISO YYYY-MM-DD — последняя проверка catalog
}

const memoryCache: Map<string, ImageCacheEntry> = (() => {
  try {
    const stored = localStorage.getItem(CACHE_KEY);
    if (stored) {
      const arr = JSON.parse(stored) as Array<[string, ImageCacheEntry]>;
      return new Map(arr);
    }
  } catch (e) {
    console.warn('[useSatelliteImage] cache load failed', e);
  }
  return new Map();
})();

const persistCache = () => {
  try {
    // LRU eviction перед сохранением
    if (memoryCache.size > MAX_CACHE_ENTRIES) {
      const entries = Array.from(memoryCache.entries())
        .sort((a, b) => a[1].fetchedAt - b[1].fetchedAt);
      const toRemove = entries.slice(0, entries.length - MAX_CACHE_ENTRIES);
      toRemove.forEach(([k]) => memoryCache.delete(k));
    }
    localStorage.setItem(CACHE_KEY, JSON.stringify(Array.from(memoryCache.entries())));
  } catch (e) {
    // Quota exceeded → пробуем сократить и сохранить заново
    console.warn('[useSatelliteImage] persist failed (quota?), сокращаем кэш', e);
    const entries = Array.from(memoryCache.entries())
      .sort((a, b) => a[1].fetchedAt - b[1].fetchedAt);
    const half = Math.ceil(entries.length / 2);
    entries.slice(0, half).forEach(([k]) => memoryCache.delete(k));
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(Array.from(memoryCache.entries())));
    } catch {}
  }
};

const todayUTC = (): string => new Date().toISOString().split('T')[0];

const blobToDataUrl = (blob: Blob): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result as string);
  reader.onerror = reject;
  reader.readAsDataURL(blob);
});

// === Дедупликация одновременных запросов ===
const inFlight: Map<string, Promise<ImageCacheEntry>> = new Map();

async function fetchOrCacheImage(
  plotId: string,
  polygon: [number, number][],
  indexType: IndexType,
  forceRefresh: boolean,
): Promise<ImageCacheEntry> {
  const cacheKey = `${plotId}__${indexType}`;
  const cached = memoryCache.get(cacheKey);
  const today = todayUTC();
  
  // === ПРАВИЛО №1 (daily cache hit) ===
  // Пропускаем сеть, только если снимок не устарел (≤ STALE_AFTER_DAYS).
  // Иначе при зимней облачности "устаревшая" дата могла залипать неделями.
  if (!forceRefresh && cached && cached.lastChecked === today && cached.dataUrl && daysSinceDate(cached.dataDate) <= STALE_AFTER_DAYS) {
    console.log(`[useSatelliteImage] ✓ Daily cache hit: ${indexType} для ${plotId}`);
    puTracker.saved('process_image', `${indexType} daily cache hit`);
    return cached;
  }
  
  if (inFlight.has(cacheKey) && !forceRefresh) {
    return inFlight.get(cacheKey)!;
  }
  
  const promise = (async (): Promise<ImageCacheEntry> => {
    // === ПРАВИЛО №2: спрашиваем catalog (он сам кэшируется) ===
    const latestScene = await getLatestScene(polygon, STATS_PERIOD_DAYS, 30);
    if (!latestScene) {
      // Если caталог пустой, но у нас есть старый кэш — отдадим его
      if (cached && cached.dataUrl) {
        console.warn(`[useSatelliteImage] Catalog без данных, отдаём старый кэш для ${cacheKey}`);
        return cached;
      }
      throw new Error('NO_SATELLITE_DATA_AVAILABLE');
    }
    
    // === ПРАВИЛО №3: catalog показал ту же дату — снимок уже у нас, обновляем lastChecked ===
    if (!forceRefresh && cached && cached.dataDate === latestScene.date && cached.dataUrl) {
      console.log(`[useSatelliteImage] ✓ Catalog подтвердил, snapshot тот же (${cached.dataDate}) для ${cacheKey}, не качаем`);
      puTracker.saved('process_image', `${indexType} reused (catalog confirmed)`);
      const updated: ImageCacheEntry = { ...cached, lastChecked: today };
      memoryCache.set(cacheKey, updated);
      persistCache();
      return updated;
    }
    
    // === ПРАВИЛО №4: новый снимок → платный Process API ===
    const today_d = new Date();
    const fromDate = new Date(today_d);
    fromDate.setDate(fromDate.getDate() - STATS_PERIOD_DAYS);
    
    // Порог облачности для Process API: берём из catalog-скены + 10%
    // буфер (min 60), чтобы если catalog нашёл свежий снимок с cc=45,
    // Process API его увидел. leastCC всё равно выберет самый ясный в окне.
    const imageCloudThreshold = Math.max(60, Math.ceil(latestScene.cloudCoverage + 10));

    const result = await getSatelliteImage({
      polygon,
      fromDate: fromDate.toISOString().split('T')[0],
      toDate: today_d.toISOString().split('T')[0],
      index: indexType,
      width: 512,
      height: 512,
      maxCloudCoverage: imageCloudThreshold,
    });
    
    // result.imageUrl это blob: URL → конвертируем в dataURL для persist
    // Берём байты напрямую из ответа сервиса. Раньше здесь был обратный
    // fetch(result.imageUrl) по blob:-ссылке — лишний круг, который на проде
    // блокировал CSP (`connect-src` без blob:): запрос падал с «Load failed»,
    // и ни один снимок не отображался, хотя сервер отдавал корректный PNG.
    const blob: Blob = result.blob ?? (await fetch(result.imageUrl).then(r => r.blob()));
    URL.revokeObjectURL(result.imageUrl);  // больше не нужен
    
    let dataUrl = await blobToDataUrl(blob);
    if (dataUrl.length > MAX_DATAURL_LENGTH) {
      console.warn(`[useSatelliteImage] изображение ${dataUrl.length / 1024}КБ слишком большое, не сохраняем в localStorage`);
      // оставим в памяти, но с пометкой не persist
    }
    
    const entry: ImageCacheEntry = {
      dataUrl,
      dataDate: latestScene.date,
      fetchedAt: Date.now(),
      lastChecked: today,
    };
    memoryCache.set(cacheKey, entry);
    persistCache();
    return entry;
  })();
  
  inFlight.set(cacheKey, promise);
  // .finally() возвращает НОВЫЙ промис — без .catch() его отклонение всплывает
  // как «Unhandled Promise Rejection». Ошибку разбирает вызывающий.
  promise.finally(() => inFlight.delete(cacheKey)).catch(() => {});
  return promise;
}

export interface UseSatelliteImageResult {
  imageUrl: string | null;     // dataURL (готов для <img src>)
  dataDate: string | null;
  loading: boolean;
  error: string | null;
  fromCache: boolean;
  refetch: () => void;
}

export function useSatelliteImage(
  plotId: string,
  polygon: [number, number][],
  indexType: IndexType,
): UseSatelliteImageResult {
  const cacheKey = `${plotId}__${indexType}`;
  const initial = memoryCache.get(cacheKey);
  
  const [imageUrl, setImageUrl] = useState<string | null>(initial?.dataUrl || null);
  const [dataDate, setDataDate] = useState<string | null>(initial?.dataDate || null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(!!initial);
  const [reloadKey, setReloadKey] = useState(0);
  
  const refetch = useCallback(() => {
    memoryCache.delete(cacheKey);
    persistCache();
    invalidateCatalogCache(polygon);
    setReloadKey(k => k + 1);
  }, [cacheKey, polygon]);
  
  useEffect(() => {
    if (!isApiConfigured() || !plotId || polygon.length === 0) return;
    
    const cur = memoryCache.get(cacheKey);
    
    // === SHORT-CIRCUIT: проверяли сегодня И снимок не протух — без сети ===
    if (cur && cur.lastChecked === todayUTC() && cur.dataUrl && reloadKey === 0 && daysSinceDate(cur.dataDate) <= STALE_AFTER_DAYS) {
      setImageUrl(cur.dataUrl);
      setDataDate(cur.dataDate);
      setFromCache(true);
      return;
    }
    
    let cancelled = false;
    setLoading(true);
    setError(null);
    
    fetchOrCacheImage(plotId, polygon, indexType, reloadKey > 0)
      .then(entry => {
        if (cancelled) return;
        setImageUrl(entry.dataUrl);
        setDataDate(entry.dataDate);
        // Если fetched более 1 секунды назад → это был кэш-хит
        setFromCache(Date.now() - entry.fetchedAt > 1000);
        setLoading(false);
      })
      .catch(err => {
        if (cancelled) return;
        console.error('[useSatelliteImage] Error:', err);
        setError(err.message || 'Failed to fetch satellite image');
        setLoading(false);
      });
    
    return () => { cancelled = true; };
  }, [cacheKey, indexType, reloadKey]);
  
  return {
    imageUrl,
    dataDate,
    loading,
    error,
    fromCache,
    refetch,
  };
}
