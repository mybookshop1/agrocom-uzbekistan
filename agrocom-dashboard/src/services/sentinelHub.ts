// === Sentinel Hub API Service ===
// 
// Полностью готов к подключению реальных API-ключей через .env переменные:
//   VITE_SENTINEL_HUB_CLIENT_ID=your-client-id
//   VITE_SENTINEL_HUB_CLIENT_SECRET=your-client-secret
//
// Workflow:
// 1) OAuth2 token (Client Credentials)
// 2) Process API запрос с GeoJSON polygon + Evalscript
// 3) Возврат PNG/Tiff/Statistics

import { puTracker } from './puTracker';
import { authFetch } from '../api/client';

// Запросы идут через НАШ серверный прокси (/api/v1/sat/*). Ключи Sentinel Hub
// живут ТОЛЬКО на сервере (.env, chmod 600) и в браузерный бандл не попадают.
// OAuth делает сервер; authFetch добавляет наш app-токен (квота — только своим).
const PROCESS_API_URL = '/sat/process';
const STATISTICAL_API_URL = '/sat/statistics';
const CATALOG_API_URL = '/sat/catalog';

/**
 * Отказ спутникового прокси (500/502/503…) — в отличие от «каталог пуст».
 * Различать критично: пустой каталог — нормальный агрономический исход
 * (сплошная облачность), а ошибка прокси означает поломку конфигурации и
 * не должна маскироваться под отсутствие снимков.
 */
export class SatelliteApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, body: string) {
    let code: string | undefined;
    let detail: string | undefined;
    try {
      const p = JSON.parse(body);
      code = p?.code ?? (typeof p?.type === 'string' ? p.type.split('/').pop() : undefined);
      detail = p?.detail ?? p?.title;
    } catch { /* тело не problem+json — оставляем как есть */ }
    super(detail || `Спутниковый сервис недоступен (HTTP ${status})`);
    this.name = 'SatelliteApiError';
    this.status = status;
    this.code = code;
  }
}

export type IndexType = 'NDVI' | 'NDMI' | 'EVI' | 'TRUE_COLOR';

export interface SatelliteImageRequest {
  polygon: [number, number][]; // [lng, lat]
  fromDate: string; // YYYY-MM-DD
  toDate: string;
  index: IndexType;
  width?: number;
  height?: number;
  /**
   * Максимальная облачность сцены (0-100). По умолчанию 60 — допускаем
   * умеренно облачные сцены, потому что `mosaickingOrder=leastCC` всё равно
   * выберет самый ясный снимок в окне, а SCL-маска отфильтрует облачные
   * пиксели. Жёсткий порог 30% заставлял API возвращать пустые картинки
   * при любой весенне-осенней облачности в Узбекистане.
   */
  maxCloudCoverage?: number;
}

export interface SatelliteImageResponse {
  imageUrl: string; // base64 data URL or URL
  /**
   * Тот же снимок, что и в imageUrl, но без обёртки в object-URL. Нужен, чтобы
   * потребителю не приходилось делать fetch(blob:…) ради байтов, которые у нас
   * уже есть: на проде CSP `connect-src` не содержит blob:, и такой fetch
   * падал с «Load failed» (в Safari) — спутник не отображался вообще.
   */
  blob?: Blob;
  date: string;
  index: IndexType;
  cloudCoverage?: number;
  meanValue?: number;
}

// OAuth делает сервер (см. backend app/modules/satellite). Браузер токен не трогает.

// === Catalog API: поиск метаданных снимков (БЕСПЛАТНО, без PU) ===
// Возвращает дату и cloud cover последнего доступного снимка для полигона.
// Используется для проверки "есть ли новые снимки?" перед платными запросами.
export interface CatalogScene {
  date: string;          // YYYY-MM-DD
  cloudCoverage: number; // 0-100 %
  sceneId: string;
}

const polygonToBbox = (polygon: [number, number][]): [number, number, number, number] => {
  const lngs = polygon.map(p => p[0]);
  const lats = polygon.map(p => p[1]);
  return [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
};

// === Нормализация полигона для Sentinel Hub GeoJSON ===
// 1) Замыкает (первая === последняя точка)
// 2) Удаляет дубликаты подряд
// 3) Валидирует координаты ([lng, lat] в допустимых диапазонах, нет NaN)
// 4) Проверяет минимальный размер для аналитики на 10m/pixel
function normalizePolygonForSH(polygon: [number, number][]): [number, number][] {
  if (!Array.isArray(polygon) || polygon.length < 3) {
    throw new Error(`POLYGON_TOO_FEW_POINTS: ${polygon?.length ?? 0} points (min 3 required)`);
  }
  
  // Step 1: валидация каждой точки
  for (const [lng, lat] of polygon) {
    if (typeof lng !== 'number' || typeof lat !== 'number' || !isFinite(lng) || !isFinite(lat)) {
      throw new Error(`POLYGON_INVALID_COORD: [${lng}, ${lat}] (must be finite numbers)`);
    }
    if (lng < -180 || lng > 180 || lat < -90 || lat > 90) {
      throw new Error(`POLYGON_OUT_OF_RANGE: [${lng}, ${lat}] (expected [lng=-180..180, lat=-90..90])`);
    }
  }
  
  // Step 2: удаляем дубликаты идущие подряд (терпимость 1e-9)
  const cleaned: [number, number][] = [polygon[0]];
  for (let i = 1; i < polygon.length; i++) {
    const prev = cleaned[cleaned.length - 1];
    const cur = polygon[i];
    if (Math.abs(prev[0] - cur[0]) > 1e-9 || Math.abs(prev[1] - cur[1]) > 1e-9) {
      cleaned.push(cur);
    }
  }
  
  if (cleaned.length < 3) {
    throw new Error(`POLYGON_DEGENERATE: only ${cleaned.length} unique points after dedup`);
  }
  
  // Step 3: замыкаем полигон если не замкнут (Sentinel Hub требует)
  const first = cleaned[0];
  const last = cleaned[cleaned.length - 1];
  if (Math.abs(first[0] - last[0]) > 1e-9 || Math.abs(first[1] - last[1]) > 1e-9) {
    cleaned.push([first[0], first[1]]);
  }
  
  // Step 4: проверка размера через bbox — для Statistical API нужно >= 1 пикселя при 10m
  const bbox = polygonToBbox(cleaned);
  const widthMeters  = (bbox[2] - bbox[0]) * 111320 * Math.cos((bbox[1] + bbox[3]) / 2 * Math.PI / 180);
  const heightMeters = (bbox[3] - bbox[1]) * 110540;
  if (widthMeters < 30 || heightMeters < 30) {
    throw new Error(`POLYGON_TOO_SMALL: bbox ~${Math.round(widthMeters)}m × ${Math.round(heightMeters)}m (min 30m needed for satellite analytics)`);
  }
  
  // Step 5: ориентация — exterior ring должен быть counter-clockwise (right-hand rule, GeoJSON RFC 7946)
  // Считаем signed area: positive = CCW, negative = CW.
  let signedArea = 0;
  for (let i = 0; i < cleaned.length - 1; i++) {
    signedArea += (cleaned[i + 1][0] - cleaned[i][0]) * (cleaned[i + 1][1] + cleaned[i][1]);
  }
  if (signedArea > 0) {
    // CW → разворачиваем в CCW (сохраняя замыкающую точку в конце)
    const reversed = [...cleaned].reverse();
    return reversed;
  }
  
  return cleaned;
}

// === Глобальный кэш Catalog API ===
// Цель: при 4 параллельных хук-запросах для одного полигона → 1 сетевой запрос.
// + persist в localStorage с TTL 2h, чтобы в день пролёта Sentinel-2 быстро
// подхватить новый снимок (раньше было 6 часов — пропускали вечерние пролёты).
// v3 — после ввода cc<=90 fallback в узком окне (см. getLatestScene).
// v2 мог залипнуть с результатом 11.04 потому что при cc<=60 за 30 дней
// действительно нашёлся один снимок, и attempt'ы не доходили до cc<=90.
// v1 — до pagination/fields.
// v4 — после инцидента 2026-08-04: отозванные ключи Sentinel Hub отдавали 500,
// старый код превращал это в result:null, и «снимков нет» ложилось в localStorage
// на 2 часа. Спутник оставался пустым у всех, кто открыл дашборд во время аварии,
// даже после починки сервера. Ключ поднят, чтобы отравленные записи ушли сами.
const CATALOG_CACHE_KEY = 'agrocom_sh_catalog_v4';
const CATALOG_TTL_MS = 2 * 60 * 60 * 1000;  // 2 часа — для НАЙДЕННОГО снимка
// Отрицательный результат живёт заметно меньше и только в памяти (см.
// persistCatalog): «снимков нет» дёшево перепросить, но дорого залипнуть.
const CATALOG_NEG_TTL_MS = 15 * 60 * 1000;  // 15 минут

// Разовая миграция: чистим старые версии кэша.
try {
  localStorage.removeItem('agrocom_sh_catalog_v1');
  localStorage.removeItem('agrocom_sh_catalog_v2');
  localStorage.removeItem('agrocom_sh_catalog_v3');
} catch {}

interface CatalogCacheEntry {
  result: CatalogScene | null;
  fetchedAt: number;
}

const catalogMemCache: Map<string, CatalogCacheEntry> = (() => {
  try {
    const raw = localStorage.getItem(CATALOG_CACHE_KEY);
    if (raw) {
      const arr = JSON.parse(raw) as Array<[string, CatalogCacheEntry]>;
      return new Map(arr);
    }
  } catch {}
  return new Map();
})();

const persistCatalog = () => {
  try {
    // Сохраняем ТОЛЬКО положительные результаты. Отрицательные («снимков нет»)
    // остаются в памяти вкладки: переживи они перезагрузку — любая временная
    // поломка бэкенда замораживала бы спутник на часы, а перезагрузка страницы
    // (первое, что делает пользователь) переставала бы помогать.
    const positives = Array.from(catalogMemCache.entries()).filter(([, v]) => v.result !== null);
    localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify(positives));
  } catch {}
};

const catalogInFlight: Map<string, Promise<CatalogScene | null>> = new Map();

const polygonHash = (polygon: [number, number][]): string => {
  // Грубое округление до 4 знаков (~10м) — устойчиво к мельчайшим правкам
  return polygon.map(([lng, lat]) => `${lng.toFixed(4)},${lat.toFixed(4)}`).join('|');
};

/**
 * Один "сырой" запрос в Catalog API.
 *
 * КРИТИЧНО: Sentinel Hub Catalog:
 *  1) НЕ поддерживает `sortby` (возвращает 400 "problematic key 'sortby'")
 *  2) По STAC-спеке default порядок — `datetime ASC` (от старых к новым)
 *  3) Default `limit=10`, максимум ~100
 *
 * Это значит: если в окне сцен больше чем `limit`, сервер отдаст САМЫЕ СТАРЫЕ,
 * а свежие никогда не попадут в ответ. Sentinel-2 над одной точкой даёт
 * ~12 пролётов за 60 дней, с перекрытием тайлов это до ~72 сцен.
 * С limit=10 (default) или 50 мы рискуем пропустить свежие.
 *
 * Решение: используем pagination — читаем все страницы пока сервер не
 * перестанет отдавать `next`. Среди всех найденных берём самую свежую.
 * Для стандартного окна 14 дней это 1–2 страницы, т.е. 1–2 бесплатных
 * catalog-запроса.
 */
async function queryCatalogRaw(
  normalized: [number, number][],
  daysBack: number,
  maxCloudCoverage: number,
): Promise<CatalogScene | null> {
  const today = new Date();
  const fromDate = new Date(today);
  fromDate.setDate(fromDate.getDate() - daysBack);

  const baseBody = {
    bbox: polygonToBbox(normalized),
    datetime: `${fromDate.toISOString().split('.')[0]}Z/${today.toISOString().split('.')[0]}Z`,
    collections: ['sentinel-2-l2a'],
    limit: 100,
    'filter-lang': 'cql2-json',
    filter: {
      op: '<=',
      args: [{ property: 'eo:cloud_cover' }, maxCloudCoverage],
    },
    // `fields`: забираем только то, что нам нужно — меньше payload,
    // быстрее парсинг, дешевле память. eo:cloud_cover нужен для UI.
    fields: {
      include: ['id', 'properties.datetime', 'properties.eo:cloud_cover'],
    },
  };

  // Aккумулируем все страницы, максимум 5 страниц (500 сцен) — защита
  // от бесконечного цикла в странных случаях.
  const allFeatures: any[] = [];
  let next: number | undefined = undefined;
  const MAX_PAGES = 5;
  for (let page = 0; page < MAX_PAGES; page++) {
    const body: Record<string, unknown> = next !== undefined ? { ...baseBody, next } : { ...baseBody };

    const response: Response = await authFetch(CATALOG_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      console.warn('[SentinelHub] Catalog API error:', response.status, text);
      // ВАЖНО: отказ сервера — это НЕ «снимков нет». Раньше здесь возвращался
      // null, неотличимый от пустого каталога: эскалирующая лестница прогоняла
      // все 7 попыток впустую и заканчивалась выводом «нет снимков даже при
      // daysBack=120 — очень необычно для Sentinel-2», хотя причина была в
      // 500/401 от прокси. Бросаем — лестница обрывается на первой же ошибке.
      throw new SatelliteApiError(response.status, text);
    }

    puTracker.spent('catalog', `Catalog API search (days=${daysBack}, cc<=${maxCloudCoverage}, page=${page})`);

    const data: { features?: any[]; context?: { next?: number } } = await response.json();
    const features: any[] = data.features || [];
    allFeatures.push(...features);

    // STAC pagination: если context.next отсутствует — страниц больше нет.
    next = data.context?.next;
    if (next === undefined || next === null || features.length === 0) break;
  }

  if (allFeatures.length === 0) {
    console.log(`[SentinelHub] Catalog: 0 снимков (days=${daysBack}, cc<=${maxCloudCoverage}%) — попробуем следующий attempt`);
    return null;
  }

  // Сортируем локально от свежего к старому и берём первый.
  allFeatures.sort((a, b) =>
    new Date(b.properties.datetime).getTime() - new Date(a.properties.datetime).getTime()
  );

  const latest = allFeatures[0];
  // Диагностика: показываем даты всех найденных сцен, чтобы увидеть есть ли
  // более свежие снимки в каталоге или единственный снимок реально один.
  const allDates = allFeatures.slice(0, 10).map(f =>
    `${f.properties.datetime.split('T')[0]} (cc=${(f.properties['eo:cloud_cover'] ?? 0).toFixed(0)}%)`
  ).join(', ');
  console.log(`[SentinelHub] Catalog нашёл ${allFeatures.length} снимков (days=${daysBack}, cc<=${maxCloudCoverage}%)`);
  console.log(`[SentinelHub]   все сцены (до 10): ${allDates}`);
  console.log(`[SentinelHub]   свежайший: ${latest.properties.datetime.split('T')[0]} (cloud=${(latest.properties['eo:cloud_cover'] ?? 0).toFixed(0)}%)`);
  return {
    date: latest.properties.datetime.split('T')[0],
    cloudCoverage: latest.properties['eo:cloud_cover'] ?? 0,
    sceneId: latest.id,
  };
}

export async function getLatestScene(
  polygon: [number, number][],
  daysBack: number = 60,
  maxCloudCoverage: number = 30,
): Promise<CatalogScene | null> {
  const normalized = normalizePolygonForSH(polygon);
  const cacheKey = `${polygonHash(normalized)}_${daysBack}_${maxCloudCoverage}`;

  // === 0. Кэш-хит ===
  const cached = catalogMemCache.get(cacheKey);
  const ttl = cached?.result === null ? CATALOG_NEG_TTL_MS : CATALOG_TTL_MS;
  if (cached && Date.now() - cached.fetchedAt < ttl) {
    puTracker.saved('catalog', `Catalog cache hit (age ${Math.round((Date.now() - cached.fetchedAt) / 60000)}m)`);
    return cached.result;
  }

  // === 0.5 Дедупликация одновременных запросов ===
  if (catalogInFlight.has(cacheKey)) {
    return catalogInFlight.get(cacheKey)!;
  }

  const promise = (async (): Promise<CatalogScene | null> => {
    // === Эскалирующий поиск: ПРИОРИТЕТ СВЕЖЕСТИ НАД ОБЛАЧНОСТЬЮ ===
    //
    // Весной/осенью в Узбекистане ясных снимков (cc<=30%) может не быть по
    // 2–3 недели подряд. В то же время 5–10-дневные снимки с умеренной
    // облачностью (40–60%) часто содержат совершенно ясные пиксели над
    // конкретным полем: eo:cloud_cover — это процент облаков над ВСЕЙ
    // сценой 100x100 км, а не над нашим плотом. Statistical API затем
    // отфильтровывает облачные пиксели через SCL-маску.
    //
    // Поэтому лучше взять свежий снимок с cc<=90%, чем 3-недельный с cc<=30%.
    // Стратегия:
    //   1) идеал (узко + строго)   — 14 дн, cc<=30
    //   2) свежий важнее ясности   — 14 дн, cc<=60
    //   3) очень облачный но свежий — 14 дн, cc<=90 (весенние фронты)
    //   4) расширяем окно          — 30 дн, cc<=60
    //   5) ещё шире + облачно      — 30 дн, cc<=90
    //   6) очень широко            — 60 дн, cc<=60
    //   7) последний шанс          — 120 дн, cc<=95
    //
    // Добавили 14дн×cc=90 ПЕРЕД расширением окна: лучше получить сегодняшний
    // снимок со сплошной облачностью (даже 80%) и увидеть свою часть поля
    // через просветы, чем 3-недельный. SCL-маска в evalscript отфильтрует
    // облака, и mosaickingOrder=leastCC в Statistical API сам возьмёт лучший.
    const strictCc = maxCloudCoverage;
    const moderateCc = Math.max(maxCloudCoverage, 60);
    const attempts: Array<{ days: number; cc: number }> = [
      { days: 14,                      cc: strictCc },
      { days: 14,                      cc: moderateCc },
      { days: 14,                      cc: 90 },
      { days: 30,                      cc: moderateCc },
      { days: 30,                      cc: 90 },
      { days: Math.max(daysBack, 60),  cc: moderateCc },
      { days: Math.max(daysBack, 120), cc: 95 },
    ];
    for (const { days, cc } of attempts) {
      const result = await queryCatalogRaw(normalized, days, cc);
      if (result) {
        if (days !== 14 || cc !== strictCc) {
          console.log(`[SentinelHub] Catalog fallback сработал: days=${days}, cc<=${cc}%, найден снимок от ${result.date} (cloud=${result.cloudCoverage.toFixed(0)}%)`);
        }
        return result;
      }
    }
    console.warn('[SentinelHub] Catalog: нет снимков даже при daysBack=120 и cc<=95%. Это очень необычно для Sentinel-2.');
    return null;
  })();

  catalogInFlight.set(cacheKey, promise);

  try {
    const result = await promise;
    catalogMemCache.set(cacheKey, { result, fetchedAt: Date.now() });
    persistCatalog();
    return result;
  } finally {
    catalogInFlight.delete(cacheKey);
  }
}

// === Утилита для UI: принудительный сброс catalog кэша (например, кнопка Refresh) ===
export function invalidateCatalogCache(polygon?: [number, number][]) {
  if (!polygon) {
    catalogMemCache.clear();
  } else {
    try {
      const normalized = normalizePolygonForSH(polygon);
      const prefix = polygonHash(normalized);
      Array.from(catalogMemCache.keys())
        .filter(k => k.startsWith(prefix))
        .forEach(k => catalogMemCache.delete(k));
    } catch (e) {
      // Fallback: если полигон невалидный и нормализация упала — чистим ВЕСЬ
      // catalog. Лучше переспросить у Sentinel Hub лишний раз, чем вернуть
      // устаревшие данные из-за silent no-op.
      console.warn('[sentinelHub] invalidateCatalogCache: polygon normalize failed, clearing full catalog', e);
      catalogMemCache.clear();
    }
  }
  persistCatalog();
}

// === Evalscript генератор ===
function getEvalscript(index: IndexType): string {
  const scripts = {
    NDVI: `
      //VERSION=3
      function setup() {
        return {
          input: ["B04", "B08"],
          output: { bands: 4 }
        };
      }
      function evaluatePixel(sample) {
        let ndvi = (sample.B08 - sample.B04) / (sample.B08 + sample.B04);
        if (ndvi < 0.1) return [0.6, 0.2, 0.1, 1];
        if (ndvi < 0.3) return [0.95, 0.6, 0.2, 1];
        if (ndvi < 0.5) return [0.95, 0.9, 0.3, 1];
        if (ndvi < 0.7) return [0.5, 0.85, 0.3, 1];
        return [0.1, 0.6, 0.2, 1];
      }
    `,
    NDMI: `
      //VERSION=3
      function setup() {
        return {
          input: ["B08", "B11"],
          output: { bands: 4 }
        };
      }
      function evaluatePixel(sample) {
        let ndmi = (sample.B08 - sample.B11) / (sample.B08 + sample.B11);
        if (ndmi < -0.2) return [0.8, 0.4, 0.1, 1];
        if (ndmi < 0) return [0.95, 0.7, 0.3, 1];
        if (ndmi < 0.2) return [0.5, 0.7, 0.9, 1];
        return [0.1, 0.4, 0.8, 1];
      }
    `,
    EVI: `
      //VERSION=3
      function setup() {
        return {
          input: ["B02", "B04", "B08"],
          output: { bands: 4 }
        };
      }
      function evaluatePixel(sample) {
        let evi = 2.5 * ((sample.B08 - sample.B04) / (sample.B08 + 6 * sample.B04 - 7.5 * sample.B02 + 1));
        let v = Math.max(0, Math.min(1, evi));
        return [1 - v, v, 0.2, 1];
      }
    `,
    TRUE_COLOR: `
      //VERSION=3
      function setup() {
        return {
          input: ["B02", "B03", "B04"],
          output: { bands: 3 }
        };
      }
      function evaluatePixel(sample) {
        return [2.5 * sample.B04, 2.5 * sample.B03, 2.5 * sample.B02];
      }
    `,
  };
  
  return scripts[index];
}

// === Получение спутникового снимка ===
export async function getSatelliteImage(req: SatelliteImageRequest): Promise<SatelliteImageResponse> {
  const normalized = normalizePolygonForSH(req.polygon);
  
  // Конвертация polygon из [lng, lat] в GeoJSON
  const geometry = {
    type: 'Polygon',
    coordinates: [normalized],
  };
  
  const requestBody = {
    input: {
      bounds: {
        geometry,
        properties: { crs: 'http://www.opengis.net/def/crs/OGC/1.3/CRS84' },
      },
      data: [{
        type: 'sentinel-2-l2a',
        dataFilter: {
          timeRange: {
            from: `${req.fromDate}T00:00:00Z`,
            to: `${req.toDate}T23:59:59Z`,
          },
          maxCloudCoverage: req.maxCloudCoverage ?? 60,
          mosaickingOrder: 'leastCC',
        },
      }],
    },
    output: {
      width: req.width || 512,
      height: req.height || 512,
      responses: [{
        identifier: 'default',
        format: { type: 'image/png' },
      }],
    },
    evalscript: getEvalscript(req.index),
  };
  
  console.log('[SentinelHub] Запрос снимка', req.index, 'для полигона', req.polygon.length, 'точек');
  const response = await authFetch(PROCESS_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(requestBody),
  });
  
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    console.error('[SentinelHub] Process API error:', response.status, text);
    throw new Error(`Process API (${response.status}): ${text.slice(0, 200) || response.statusText}`);
  }
  
  const blob = await response.blob();
  if (blob.size < 100) {
    console.warn('[SentinelHub] Получено очень маленькое изображение, возможно нет данных за период');
  }
  console.log('[SentinelHub] Снимок получен, размер:', (blob.size / 1024).toFixed(1), 'KB');
  puTracker.spent('process_image', `${req.index} image (512x512)`);
  const imageUrl = URL.createObjectURL(blob);
  
  return {
    imageUrl,
    blob,
    date: req.toDate,
    index: req.index,
  };
}

// === Получение статистики по нескольким индексам сразу (NDVI + NDMI + EVI) ===
export interface RealSatelliteStats {
  ndvi: number;
  ndmi: number;
  evi: number;
  /** минимальный NDVI по полю — ловит голые/выпавшие участки при «нормальном» среднем */
  ndviMin?: number;
  /** стандартное отклонение NDVI — мера неоднородности поля */
  ndviStd?: number;
  date: string;        // дата фактического снимка
  cloudCoverage?: number;
}

const MULTI_INDEX_EVALSCRIPT = `
//VERSION=3
function setup() {
  return {
    input: [{ bands: ["B02", "B04", "B08", "B11", "dataMask"], units: "REFLECTANCE" }],
    output: [
      { id: "ndvi", bands: 1, sampleType: "FLOAT32" },
      { id: "ndmi", bands: 1, sampleType: "FLOAT32" },
      { id: "evi",  bands: 1, sampleType: "FLOAT32" },
      { id: "dataMask", bands: 1 }
    ]
  };
}
function evaluatePixel(samples) {
  let ndvi = (samples.B08 - samples.B04) / (samples.B08 + samples.B04);
  let ndmi = (samples.B08 - samples.B11) / (samples.B08 + samples.B11);
  let evi  = 2.5 * ((samples.B08 - samples.B04) / (samples.B08 + 6 * samples.B04 - 7.5 * samples.B02 + 1));
  return {
    ndvi: [isFinite(ndvi) ? ndvi : 0],
    ndmi: [isFinite(ndmi) ? ndmi : 0],
    evi:  [isFinite(evi)  ? evi  : 0],
    dataMask: [samples.dataMask]
  };
}
`;

export async function getMultiIndexStatistics(
  polygon: [number, number][],
  fromDate: string,
  toDate: string,
  /**
   * Порог облачности. По умолчанию 60% — чтобы зимой в Узбекистане
   * не получать "нет данных" при 35-40% облачности. При этом Statistical
   * API с mosaickingOrder=leastCC сам выберет менее облачный снимок в окне.
   */
  maxCloudCoverage: number = 60,
): Promise<RealSatelliteStats> {
  const normalized = normalizePolygonForSH(polygon);

  const body = {
    input: {
      bounds: {
        geometry: { type: 'Polygon', coordinates: [normalized] },
        properties: { crs: 'http://www.opengis.net/def/crs/OGC/1.3/CRS84' },
      },
      data: [{
        type: 'sentinel-2-l2a',
        dataFilter: { mosaickingOrder: 'leastCC', maxCloudCoverage },
      }],
    },
    aggregation: {
      timeRange: {
        from: `${fromDate}T00:00:00Z`,
        to: `${toDate}T23:59:59Z`,
      },
      aggregationInterval: { of: 'P1D' },
      evalscript: MULTI_INDEX_EVALSCRIPT,
      // ⚠️ resx/resy — в ЕДИНИЦАХ CRS. Мы шлём CRS84 (ГРАДУСЫ): прежние 10/10
      // означали сетку 10°×10° → всё поле сворачивалось в ОДИН пиксель
      // (mean верный, но min=mean, stDev=0 — «голые пятна» были невидимы).
      // 0.0001° ≈ 10 м — родное разрешение Sentinel-2: честные min/разброс.
      resx: 0.0001,
      resy: 0.0001,
    },
  };
  
  console.log('[SentinelHub] Запрос мульти-индексной статистики (NDVI+NDMI+EVI)...');
  const response = await authFetch(STATISTICAL_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    console.error('[SentinelHub] Statistical API error:', response.status, text);
    throw new Error(`Statistical API (${response.status}): ${text.slice(0, 200) || response.statusText}`);
  }
  
  const result = await response.json();
  
  // Берём последний интервал с валидными данными (наиболее свежий снимок)
  const intervals: any[] = result.data || [];
  let latest: any = null;
  for (let i = intervals.length - 1; i >= 0; i--) {
    const out = intervals[i].outputs;
    if (out?.ndvi?.bands?.B0?.stats && out.ndvi.bands.B0.stats.sampleCount > 0) {
      latest = intervals[i];
      break;
    }
  }
  
  if (!latest) {
    throw new Error('NO_VALID_SATELLITE_DATA');
  }
  
  const ndviStats = latest.outputs.ndvi.bands.B0.stats;
  const ndvi = ndviStats.mean;
  const ndmi = latest.outputs.ndmi?.bands?.B0?.stats?.mean ?? 0;
  const evi  = latest.outputs.evi?.bands?.B0?.stats?.mean  ?? 0;

  console.log('[SentinelHub] Статистика получена:', { ndvi, ndmi, evi, date: latest.interval.from });
  puTracker.spent('statistics', `Multi-index stats (NDVI+NDMI+EVI)`);

  return {
    ndvi: Math.round(ndvi * 100) / 100,
    ndmi: Math.round(ndmi * 100) / 100,
    evi:  Math.round(evi  * 100) / 100,
    // min и разброс NDVI по полю: среднее может быть «нормальным», когда часть
    // поля голая — низкий min + высокий std выдают неоднородность (для ИИ и UI).
    ndviMin: ndviStats.min != null ? Math.round(ndviStats.min * 100) / 100 : undefined,
    ndviStd: ndviStats.stDev != null ? Math.round(ndviStats.stDev * 100) / 100 : undefined,
    date: latest.interval.from.split('T')[0],
  };
}

// === Старая функция (legacy) — оставлена для совместимости ===
export async function getStatistics(req: SatelliteImageRequest): Promise<{ mean: number; min: number; max: number }> {
  const normalized = normalizePolygonForSH(req.polygon);
  
  const geometry = {
    type: 'Polygon',
    coordinates: [normalized],
  };
  
  const evalscript = `
    //VERSION=3
    function setup() {
      return {
        input: [{ bands: ["B04", "B08"] }],
        output: [{ id: "data", bands: 1 }]
      };
    }
    function evaluatePixel(sample) {
      return [(sample.B08 - sample.B04) / (sample.B08 + sample.B04)];
    }
  `;
  
  const body = {
    input: {
      bounds: { geometry },
      data: [{
        type: 'sentinel-2-l2a',
        dataFilter: { mosaickingOrder: 'leastCC', maxCloudCoverage: 30 },
      }],
    },
    aggregation: {
      timeRange: {
        from: `${req.fromDate}T00:00:00Z`,
        to: `${req.toDate}T23:59:59Z`,
      },
      aggregationInterval: { of: 'P1D' },
      evalscript,
      resx: 10,
      resy: 10,
    },
  };
  
  const response = await authFetch(STATISTICAL_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    throw new Error(`Sentinel Hub Statistical API failed: ${response.status}`);
  }
  
  const data = await response.json();
  const stats = data.data?.[0]?.outputs?.data?.bands?.B0?.stats || { mean: 0, min: 0, max: 0 };
  return stats;
}

// === Хелпер: API сконфигурирован? ===
// Конфигурация теперь на сервере (ключи там). Браузер всегда «готов» — если
// сервер не настроен, прокси вернёт 503, и это покажется как ошибка загрузки.
export function isApiConfigured(): boolean {
  return true;
}
