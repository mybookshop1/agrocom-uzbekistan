// =====================================================================
// OPEN-METEO SERVICE — реальные погодные данные для AgroCom
// =====================================================================
//
// Документация: https://open-meteo.com/en/docs
// Лицензия: CC BY 4.0 (требуется атрибуция в UI: см. WeatherWidget)
//
// Источники моделей: ECMWF IFS/AIFS, NOAA GFS, DWD ICON — лучшие
// глобальные модели в мире. Для каждой точки автоматически выбирается
// оптимальная.
//
// Возможности:
//   - Прогноз до 16 дней (daily + hourly)
//   - Агро-параметры: ET₀, soil_moisture, soil_temp, VPD, GDD
//   - Текущие условия (current)
//   - Batch-запросы (несколько координат за один HTTP-вызов)
//   - Бесплатный режим: 10 000 req/день, 300 000/мес
//
// Кэш: 1 час (модели обновляются раз в 1-3 часа), persist в localStorage.
// Deduplication для in-flight запросов.
// =====================================================================

import type { WeatherDay, WeatherDescription } from '../types';

const API_BASE = 'https://api.open-meteo.com/v1/forecast';

// === Кэш ===
// v3: добавлен past (история за прошлые дни) для аналитики (leaching, GDD).
// При смене версии старый кэш будет отброшен автоматически.
const CACHE_KEY = 'agrocom_weather_v3';
const OLD_CACHE_KEYS = ['agrocom_weather_v1', 'agrocom_weather_v2'];
const TTL_MS = 60 * 60 * 1000;     // 1 час
const FORECAST_DAYS = 14;          // запрашиваем 14 дней прогноза
const PAST_DAYS = 7;               // история за прошлые 7 дней (для leaching/GDD)

// =====================================================================
// ТИПЫ
// =====================================================================
export interface CurrentWeather {
  temp: number;              // °C
  humidity: number;          // %
  apparent_temp: number;     // °C
  precipitation: number;     // mm/h
  wind_speed: number;        // km/h
  wind_gusts: number;        // km/h
  wind_direction: number;    // °
  weather_code: number;      // WMO
  cloud_cover: number;       // %
  pressure: number;          // hPa
  is_day: boolean;
  time: string;              // ISO
}

// Усреднённые «виртуальные сенсоры» из модели — пока нет физических датчиков
export interface ModelSensors {
  air_temp: number;          // °C (прямо сейчас)
  air_humidity: number;      // %
  soil_moisture: number;     // % (m³/m³ × 100, слой 0-9 см)
  soil_temp: number;         // °C (слой 6 см)
  et0: number;               // mm/day — эталонная ET₀ FAO-56
  vpd: number;               // kPa — vapour pressure deficit (current hour)
  /** Среднее VPD за СЕГОДНЯ (24 часа) — физиологически осмысленный показатель */
  vpd_daily_mean: number;    // kPa
  /** Пик VPD за сегодня + час пика (0-23) */
  vpd_daily_max: number;     // kPa
  vpd_peak_hour: number;     // 0-23 (локальное)
  solar_radiation: number;   // W/m²
  precipitation_24h: number; // mm за прошедшие 24ч
  lastUpdated: string;       // ISO
}

// === История погоды за прошлые дни ===
// Используется для агро-аналитики (leaching, GDD, реальный полив vs ET₀).
export interface PastWeatherDay {
  date: string;          // ISO yyyy-mm-dd
  temp_min: number;
  temp_max: number;
  precipitation: number; // mm
  et0: number;           // mm/day (FAO-56)
}

export interface WeatherForecastResult {
  current: CurrentWeather;
  daily: WeatherDay[];                       // legacy WeatherDay для WeatherWidget
  past: PastWeatherDay[];                    // прошлые N дней (для аналитики)
  modelSensors: ModelSensors;                // «виртуальные» сенсоры
  hourly: HourlyPoint[];                     // 24 часа вперёд по часам
  fetchedAt: number;
  source: 'live' | 'cache';
  attribution: string;
  // === Точность данных ===
  // Координаты, которые мы запросили (центр района / поля)
  requested: { lat: number; lon: number };
  // Координаты центра ячейки модели, откуда фактически взяты данные.
  // Глобальные модели имеют сетку 9-25 км, поэтому актуальные координаты
  // могут отличаться от запрошенных на несколько км. Это нормально.
  gridCell: { lat: number; lon: number; elevation?: number };
  // Расстояние между запросом и центром grid-cell (км) — для прозрачности
  gridDistanceKm: number;
  // Часовой пояс, в котором сервер вернул прогноз
  timezone: string;
  // Идентификатор модели, использованной для региона (если доступен)
  model?: string;
}

export interface HourlyPoint {
  time: string;
  temp: number;
  humidity: number;
  precipitation_probability: number;
  precipitation: number;
  weather_code: number;
  wind_speed: number;
  is_day: boolean;
}

interface CacheEntry extends Omit<WeatherForecastResult, 'source'> {}

// =====================================================================
// LRU + persist cache
// =====================================================================
const memoryCache: Map<string, CacheEntry> = (() => {
  // Чистим устаревшие версии
  for (const oldKey of OLD_CACHE_KEYS) {
    try { localStorage.removeItem(oldKey); } catch {}
  }
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) {
      const entries: Array<[string, CacheEntry]> = JSON.parse(raw);
      // Защита: пропускаем записи без requested (миграция со старого формата)
      return new Map(entries.filter(([, v]) => v && v.requested && v.gridCell));
    }
  } catch {}
  return new Map();
})();

const persistCache = () => {
  try {
    // оставляем только 100 последних точек
    const entries = Array.from(memoryCache.entries()).slice(-100);
    localStorage.setItem(CACHE_KEY, JSON.stringify(entries));
  } catch {
    // QuotaExceeded — чистим
    memoryCache.clear();
    try { localStorage.removeItem(CACHE_KEY); } catch {}
  }
};

const inFlight: Map<string, Promise<WeatherForecastResult>> = new Map();

const cacheKey = (lat: number, lon: number): string => 
  `${lat.toFixed(3)},${lon.toFixed(3)}`;

// =====================================================================
// MAPPING: WMO weather_code → наш WeatherDescription
// =====================================================================
// Полный список: https://open-meteo.com/en/docs#weathervariables
function codeToDescription(code: number): WeatherDescription {
  if (code === 0 || code === 1) return 'sunny';
  if (code <= 3) return 'cloudy';
  if (code === 45 || code === 48) return 'cloudy';        // туман
  if (code >= 51 && code <= 67) return 'rainy';           // морось/дождь
  if (code >= 71 && code <= 77) return 'snowy';           // снег
  if (code >= 80 && code <= 82) return 'rainy';           // ливни
  if (code === 85 || code === 86) return 'snowy';         // снежные ливни
  if (code >= 95) return 'rainy';                         // гроза
  return 'cloudy';
}

// === Расширенное описание для UI (для подсказок) ===
export function codeToHumanText(code: number, lang: 'uz' | 'ru'): string {
  const map: Record<number, [string, string]> = {
    0:  ['Quyoshli',                    'Ясно'],
    1:  ['Asosan quyoshli',             'Преимущественно ясно'],
    2:  ['Qisman bulutli',              'Переменная облачность'],
    3:  ['Bulutli',                     'Облачно'],
    45: ['Tuman',                       'Туман'],
    48: ['Sovuq tuman',                 'Изморозь'],
    51: ['Yengil shibirgʻa',            'Лёгкая морось'],
    53: ['Oʻrtacha shibirgʻa',          'Морось'],
    55: ['Kuchli shibirgʻa',            'Сильная морось'],
    56: ['Muzlatuvchi shibirgʻa',       'Ледяная морось'],
    57: ['Kuchli muzlatuvchi shibirgʻa','Сильная ледяная морось'],
    61: ['Yengil yomgʻir',              'Небольшой дождь'],
    63: ['Yomgʻir',                     'Дождь'],
    65: ['Kuchli yomgʻir',              'Сильный дождь'],
    66: ['Muzlatuvchi yomgʻir',         'Ледяной дождь'],
    67: ['Kuchli muzlatuvchi yomgʻir',  'Сильный ледяной дождь'],
    71: ['Yengil qor',                  'Небольшой снег'],
    73: ['Qor',                         'Снег'],
    75: ['Kuchli qor',                  'Сильный снег'],
    77: ['Qor donalar',                 'Снежные крупы'],
    80: ['Yengil yomgʻir jalalari',     'Небольшие ливни'],
    81: ['Yomgʻir jalalari',            'Ливни'],
    82: ['Kuchli yomgʻir jalalari',     'Сильные ливни'],
    85: ['Yengil qor jalalari',         'Небольшой снегопад'],
    86: ['Kuchli qor jalalari',         'Сильный снегопад'],
    95: ['Momaqaldiroq',                'Гроза'],
    96: ['Doli bilan momaqaldiroq',     'Гроза с градом'],
    99: ['Kuchli doli bilan momaqaldiroq', 'Сильная гроза с градом'],
  };
  const entry = map[code];
  if (!entry) return lang === 'uz' ? 'Nomaʼlum' : 'Неизвестно';
  return lang === 'uz' ? entry[0] : entry[1];
}

// =====================================================================
// MAIN FETCH
// =====================================================================
export async function fetchWeatherForecast(
  lat: number,
  lon: number,
  forceRefresh = false,
): Promise<WeatherForecastResult> {
  const key = cacheKey(lat, lon);
  
  // 1. Cache hit?
  const cached = memoryCache.get(key);
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < TTL_MS) {
    return { ...cached, source: 'cache' };
  }
  
  // 2. In-flight dedup
  const existing = inFlight.get(key);
  if (existing && !forceRefresh) return existing;
  
  // 3. Build request
  // Open-Meteo принимает все параметры в одном GET-запросе
  const params = new URLSearchParams({
    latitude:  String(lat),
    longitude: String(lon),
    timezone:  'auto',
    forecast_days: String(FORECAST_DAYS),
    past_days: String(PAST_DAYS),
    
    // current — текущие условия
    current: [
      'temperature_2m',
      'relative_humidity_2m',
      'apparent_temperature',
      'precipitation',
      'weather_code',
      'cloud_cover',
      'pressure_msl',
      'wind_speed_10m',
      'wind_gusts_10m',
      'wind_direction_10m',
      'is_day',
    ].join(','),
    
    // daily — дневные агрегаты
    daily: [
      'weather_code',
      'temperature_2m_max',
      'temperature_2m_min',
      'apparent_temperature_max',
      'precipitation_sum',
      'precipitation_probability_max',
      'wind_speed_10m_max',
      'wind_gusts_10m_max',
      'shortwave_radiation_sum',
      'et0_fao_evapotranspiration',
      'uv_index_max',
      'sunrise',
      'sunset',
    ].join(','),
    
    // hourly — почасовые на сегодня и завтра
    hourly: [
      'temperature_2m',
      'relative_humidity_2m',
      'precipitation_probability',
      'precipitation',
      'weather_code',
      'wind_speed_10m',
      'is_day',
      // агрономические:
      'soil_temperature_6cm',
      'soil_moisture_3_to_9cm',
      'et0_fao_evapotranspiration',
      'vapour_pressure_deficit',
      'shortwave_radiation',
    ].join(','),
    
    forecast_hours: '48',  // 48 часов hourly
  });
  
  const url = `${API_BASE}?${params.toString()}`;
  
  const promise = (async (): Promise<WeatherForecastResult> => {
    const response = await fetch(url);
    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(`Open-Meteo API ${response.status}: ${errorText}`);
    }
    const data = await response.json();
    
    return parseResponse(data, lat, lon);
  })()
    .then(result => {
      memoryCache.set(key, result);
      persistCache();
      return { ...result, source: 'live' as const };
    })
    .finally(() => {
      inFlight.delete(key);
    });
  
  inFlight.set(key, promise);
  return promise;
}

// =====================================================================
// BATCH: несколько координат одним запросом (Open-Meteo поддерживает!)
// =====================================================================
/**
 * Запрос погоды для нескольких локаций одним HTTP-вызовом.
 * Возвращает Map<index, result>. Намного дешевле чем N отдельных запросов.
 */
export async function fetchWeatherBatch(
  locations: Array<{ lat: number; lon: number; id?: string }>,
): Promise<Map<string, WeatherForecastResult>> {
  if (locations.length === 0) return new Map();
  
  // Сначала пробуем взять из кеша всё что можем
  const result = new Map<string, WeatherForecastResult>();
  const need: typeof locations = [];
  
  for (const loc of locations) {
    const id = loc.id ?? cacheKey(loc.lat, loc.lon);
    const cached = memoryCache.get(cacheKey(loc.lat, loc.lon));
    if (cached && Date.now() - cached.fetchedAt < TTL_MS) {
      result.set(id, { ...cached, source: 'cache' });
    } else {
      need.push(loc);
    }
  }
  
  if (need.length === 0) return result;
  
  // Batch-запрос
  const params = new URLSearchParams({
    latitude:  need.map(l => l.lat).join(','),
    longitude: need.map(l => l.lon).join(','),
    timezone:  'auto',
    forecast_days: String(FORECAST_DAYS),
    past_days: String(PAST_DAYS),
    current: 'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_gusts_10m,wind_direction_10m,is_day',
    daily:   'weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,shortwave_radiation_sum,et0_fao_evapotranspiration,uv_index_max,sunrise,sunset',
    hourly:  'temperature_2m,relative_humidity_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m,is_day,soil_temperature_6cm,soil_moisture_3_to_9cm,et0_fao_evapotranspiration,vapour_pressure_deficit,shortwave_radiation',
    forecast_hours: '48',
  });
  
  const response = await fetch(`${API_BASE}?${params.toString()}`);
  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(`Open-Meteo Batch API ${response.status}: ${errorText}`);
  }
  
  const json = await response.json();
  // При batch Open-Meteo возвращает массив объектов
  const items: any[] = Array.isArray(json) ? json : [json];
  
  items.forEach((item, idx) => {
    if (idx >= need.length) return;
    const loc = need[idx];
    const id = loc.id ?? cacheKey(loc.lat, loc.lon);
    try {
      const parsed = parseResponse(item, loc.lat, loc.lon);
      memoryCache.set(cacheKey(loc.lat, loc.lon), parsed);
      result.set(id, { ...parsed, source: 'live' });
    } catch (e) {
      console.warn('[OpenMeteo batch] parse failed for index', idx, e);
    }
  });
  
  persistCache();
  return result;
}

// =====================================================================
// PARSE Open-Meteo JSON → наша структура
// =====================================================================
function parseResponse(data: any, requestedLat: number, requestedLon: number): WeatherForecastResult {
  const now = Date.now();
  
  // ============ КООРДИНАТЫ ИЗ ОТВЕТА ============
  // Open-Meteo всегда возвращает actual lat/lon ячейки модели
  const actualLat = typeof data.latitude === 'number' ? data.latitude : requestedLat;
  const actualLon = typeof data.longitude === 'number' ? data.longitude : requestedLon;
  const elevation = typeof data.elevation === 'number' ? data.elevation : undefined;
  const timezone = typeof data.timezone === 'string' ? data.timezone : 'UTC';
  
  // Расстояние между запросом и центром grid-cell (Haversine)
  const gridDistanceKm = haversineKm(requestedLat, requestedLon, actualLat, actualLon);
  
  // ============ CURRENT ============
  const c = data.current ?? {};
  const current: CurrentWeather = {
    temp: c.temperature_2m ?? 0,
    humidity: c.relative_humidity_2m ?? 0,
    apparent_temp: c.apparent_temperature ?? c.temperature_2m ?? 0,
    precipitation: c.precipitation ?? 0,
    wind_speed: c.wind_speed_10m ?? 0,
    wind_gusts: c.wind_gusts_10m ?? 0,
    wind_direction: c.wind_direction_10m ?? 0,
    weather_code: c.weather_code ?? 0,
    cloud_cover: c.cloud_cover ?? 0,
    pressure: c.pressure_msl ?? 1013,
    is_day: !!c.is_day,
    time: c.time ?? new Date().toISOString(),
  };
  
  // ============ DAILY (past + forecast) ============
  // Когда передан past_days=N, Open-Meteo возвращает в `daily` сначала N дней истории
  // а потом FORECAST_DAYS дней вперёд. Разделяем их по сегодняшней дате.
  const d = data.daily ?? {};
  const dates: string[] = d.time ?? [];
  const todayStr = new Date().toISOString().slice(0, 10);
  
  const allDays = dates.map((date, i) => {
    const code = d.weather_code?.[i] ?? 0;
    return {
      date,
      temp_min: roundTo(d.temperature_2m_min?.[i] ?? 0, 1),
      temp_max: roundTo(d.temperature_2m_max?.[i] ?? 0, 1),
      humidity: 0,
      precipitation: roundTo(d.precipitation_sum?.[i] ?? 0, 1),
      wind_speed: Math.round(d.wind_speed_10m_max?.[i] ?? 0),
      description: codeToDescription(code),
      weather_code: code,
      et0: roundTo(d.et0_fao_evapotranspiration?.[i] ?? 0, 2),
    };
  });
  
  // Прошлое: всё ДО сегодня
  const past: PastWeatherDay[] = allDays
    .filter(day => day.date < todayStr)
    .map(day => ({
      date: day.date,
      temp_min: day.temp_min,
      temp_max: day.temp_max,
      precipitation: day.precipitation,
      et0: day.et0,
    }));
  
  // Прогноз: сегодня и далее
  const daily: WeatherDay[] = allDays
    .filter(day => day.date >= todayStr)
    .map(({ et0: _et0, ...day }) => day);
  
  // ============ HOURLY (48 ч) ============
  const h = data.hourly ?? {};
  const hourlyTimes: string[] = h.time ?? [];
  const hourly: HourlyPoint[] = hourlyTimes.map((time, i) => ({
    time,
    temp: h.temperature_2m?.[i] ?? 0,
    humidity: h.relative_humidity_2m?.[i] ?? 0,
    precipitation_probability: h.precipitation_probability?.[i] ?? 0,
    precipitation: h.precipitation?.[i] ?? 0,
    weather_code: h.weather_code?.[i] ?? 0,
    wind_speed: h.wind_speed_10m?.[i] ?? 0,
    is_day: !!h.is_day?.[i],
  }));
  
  // ============ MODEL SENSORS (виртуальные) ============
  // Берём показатели на ближайший час (текущий)
  const nowIdx = findCurrentHourIdx(hourlyTimes);
  
  // Сумма осадков за прошедшие 24 часа = вчерашний день из past
  const precip24h = past.length > 0 ? past[past.length - 1].precipitation : 0;
  // Индекс сегодня в полном массиве daily
  const todayIdx = dates.findIndex(date => date >= todayStr);
  const todayEt0 = todayIdx >= 0 ? (d.et0_fao_evapotranspiration?.[todayIdx] ?? 0) : 0;
  
  // === Расчёт дневных агрегатов VPD: mean / max / peak hour ===
  // Берём 24 часовых значения сегодня (нулевой час сегодняшней даты до полуночи)
  const todayDateStr = todayStr;
  const vpdHourly = h.vapour_pressure_deficit ?? [];
  let vpdSum = 0;
  let vpdCount = 0;
  let vpdMax = 0;
  let vpdPeakHour = 0;
  for (let i = 0; i < hourlyTimes.length; i++) {
    if (!hourlyTimes[i].startsWith(todayDateStr)) continue;
    const v = vpdHourly[i];
    if (v == null || Number.isNaN(v)) continue;
    vpdSum += v;
    vpdCount++;
    if (v > vpdMax) {
      vpdMax = v;
      // Парсим час из ISO "2026-04-30T14:00"
      const hourPart = hourlyTimes[i].slice(11, 13);
      vpdPeakHour = parseInt(hourPart, 10);
    }
  }
  const vpdMean = vpdCount > 0 ? vpdSum / vpdCount : 0;
  
  const modelSensors: ModelSensors = {
    air_temp:           roundTo(current.temp, 1),
    air_humidity:       Math.round(current.humidity),
    soil_moisture:      Math.round((h.soil_moisture_3_to_9cm?.[nowIdx] ?? 0) * 100),
    soil_temp:          roundTo(h.soil_temperature_6cm?.[nowIdx] ?? current.temp, 1),
    et0:                roundTo(todayEt0, 2),
    vpd:                roundTo(h.vapour_pressure_deficit?.[nowIdx] ?? 0, 2),
    vpd_daily_mean:     roundTo(vpdMean, 2),
    vpd_daily_max:      roundTo(vpdMax, 2),
    vpd_peak_hour:      vpdPeakHour,
    solar_radiation:    Math.round(h.shortwave_radiation?.[nowIdx] ?? 0),
    precipitation_24h:  roundTo(precip24h, 1),
    lastUpdated:        current.time,
  };
  
  return {
    current,
    daily,
    past,
    hourly,
    modelSensors,
    fetchedAt: now,
    source: 'live',
    attribution: 'Weather data by Open-Meteo.com',
    requested: { lat: requestedLat, lon: requestedLon },
    gridCell: { lat: actualLat, lon: actualLon, elevation },
    gridDistanceKm: roundTo(gridDistanceKm, 2),
    timezone,
  };
}

// =====================================================================
// Haversine distance — расстояние между двумя точками на Земле (км)
// =====================================================================
function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // радиус Земли, км
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
            Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// =====================================================================
// HELPERS
// =====================================================================
function roundTo(n: number, decimals: number): number {
  const f = Math.pow(10, decimals);
  return Math.round(n * f) / f;
}

function findCurrentHourIdx(times: string[]): number {
  const now = Date.now();
  let best = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < times.length; i++) {
    const t = new Date(times[i]).getTime();
    const diff = Math.abs(t - now);
    if (diff < bestDiff) { bestDiff = diff; best = i; }
  }
  return best;
}

// === Утилита: принудительно очистить кеш (для refetch) ===
export function invalidateWeatherCache(lat?: number, lon?: number) {
  if (lat !== undefined && lon !== undefined) {
    memoryCache.delete(cacheKey(lat, lon));
  } else {
    memoryCache.clear();
  }
  persistCache();
}
