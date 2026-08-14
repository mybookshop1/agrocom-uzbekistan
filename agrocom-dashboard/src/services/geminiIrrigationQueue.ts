// =============================================================================
// geminiIrrigationQueue.ts — AI-расчёт очереди полива
// =============================================================================
// ОТДЕЛЬНЫЙ сервис от geminiAgronomist.ts.
// Использует тот же Gemini API, но:
//   — специализированный промпт на водный менеджмент
//   — компактный payload (только данные о влажности)
//   — своя JSON-схема и свои типы вывода
//   — кэш 4 часа (данные влажности меняются быстрее чем сводка)
// =============================================================================

import { GoogleGenAI, Type } from '@google/genai';
import {
  GEMINI_API_KEY, GEMINI_MODEL, GEMINI_TEMPERATURE,
  isGeminiConfigured,
} from '../config/gemini';
import { GeminiAgroError, parseGeminiError } from './geminiAgronomist';
import { fetchWeatherForecast } from './openMeteo';
import { getCachedSatStatsForPlot } from '../utils/derivedState';
import { getCropParams } from '../config/agroParams';
import { ensureSatelliteStats } from '../hooks/useSatelliteStats';
import { isApiConfigured as isSentinelConfigured } from './sentinelHub';
import { fmtIsoLocalMinutes } from '../utils/timeFormat';
import type { Plot, CropType, ActivityLog } from '../types';

// =============================================================================
// Output types
// =============================================================================

export type IrrigationUrgency = 'critical' | 'high' | 'medium' | 'low';

export interface IrrigationQueueItem {
  rank: number;
  plot_id: string;
  plot_name: string;
  urgency: IrrigationUrgency;
  /** Краткое объяснение с конкретными цифрами. */
  reason: string;
  /** Рекомендуемый объём полива, м³/га. */
  recommended_volume_m3_per_ha: number;
  /** Сколько часов можно подождать без ущерба для урожая. */
  can_wait_hours: number;
  /** Крайний срок — через сколько часов наступит необратимый стресс. */
  deadline_hours: number;
  // Ключевые метрики, использованные для ранжирования (опциональные)
  soil_moisture_pct?: number;
  ndmi?: number;
  days_since_irrigation?: number;
  et0_today_mm?: number;
  rain_forecast_48h_mm?: number;
}

export interface IrrigationQueue {
  /** Всего полей проанализировано. */
  total_plots_analyzed: number;
  /** Полей, которым требуется полив (urgency !== 'low'). */
  plots_needing_irrigation: number;
  /** Краткое резюме: "5 из 12 участков нуждаются в поливе" */
  summary: string;
  /** Заметка о погоде: "Осадков нет в ближайшие 7 дней" */
  weather_note: string;
  /** Упорядоченный список, 1 = самый срочный. */
  queue: IrrigationQueueItem[];
  generated_at: string;
  language: 'uz' | 'ru';
}

// =============================================================================
// JSON Schema (Gemini structured output)
// =============================================================================

const IRRIGATION_QUEUE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    total_plots_analyzed: { type: Type.INTEGER, minimum: 0 },
    plots_needing_irrigation: { type: Type.INTEGER, minimum: 0 },
    summary: { type: Type.STRING },
    weather_note: { type: Type.STRING },
    queue: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          rank:                       { type: Type.INTEGER, minimum: 1 },
          plot_id:                    { type: Type.STRING },
          plot_name:                  { type: Type.STRING },
          urgency:                    { type: Type.STRING, enum: ['critical', 'high', 'medium', 'low'] },
          reason:                     { type: Type.STRING },
          recommended_volume_m3_per_ha: { type: Type.NUMBER, minimum: 0 },
          can_wait_hours:             { type: Type.NUMBER, minimum: 0 },
          deadline_hours:             { type: Type.NUMBER, minimum: 0 },
          soil_moisture_pct:          { type: Type.NUMBER },
          ndmi:                       { type: Type.NUMBER },
          days_since_irrigation:      { type: Type.NUMBER },
          et0_today_mm:               { type: Type.NUMBER },
          rain_forecast_48h_mm:       { type: Type.NUMBER },
        },
        required: [
          'rank', 'plot_id', 'plot_name', 'urgency', 'reason',
          'recommended_volume_m3_per_ha', 'can_wait_hours', 'deadline_hours',
        ],
        propertyOrdering: [
          'rank', 'plot_id', 'plot_name', 'urgency', 'reason',
          'recommended_volume_m3_per_ha', 'can_wait_hours', 'deadline_hours',
          'soil_moisture_pct', 'ndmi', 'days_since_irrigation',
          'et0_today_mm', 'rain_forecast_48h_mm',
        ],
      },
    },
  },
  required: [
    'total_plots_analyzed', 'plots_needing_irrigation',
    'summary', 'weather_note', 'queue',
  ],
  propertyOrdering: [
    'total_plots_analyzed', 'plots_needing_irrigation',
    'summary', 'weather_note', 'queue',
  ],
} as const;

// =============================================================================
// Payload builder
// =============================================================================

function round(v: number | undefined | null, d: number): number | null {
  if (v == null || Number.isNaN(v)) return null;
  const k = Math.pow(10, d);
  return Math.round(v * k) / k;
}

/** Дней с момента последнего полива (из activityLog). -1 = неизвестно. */
function daysSinceLastIrrigation(log: ActivityLog[]): number {
  const irrigations = log
    .filter(a => a.type === 'irrigation')
    .sort((a, b) => b.date.localeCompare(a.date));
  if (!irrigations.length) return -1;
  const lastDate = new Date(irrigations[0].date);
  const diffMs = Date.now() - lastDate.getTime();
  return Math.floor(diffMs / 86400e3);
}

/** Норма последнего полива, м³/га */
function lastIrrigationVolume(log: ActivityLog[]): number | null {
  const last = [...log]
    .filter(a => a.type === 'irrigation')
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  return last?.data?.volume_m3_per_ha ?? null;
}

/** Последние N записей влажности из sensorsHistory */
function recentMoistureTrend(
  plot: Plot,
  max = 5,
): Array<{ dt: string; sm: number | null; ndmi: number | null }> {
  const history = plot.sensorsHistory ?? [];
  return history
    .slice(-max)
    .map(s => ({
      dt: fmtIsoLocalMinutes(s.date),  // местное время для ИИ (не UTC-нарезка)
      sm: round(s.sensors?.soil_moisture, 0),
      ndmi: round(s.satellite?.ndmi, 2),
    }));
}

interface IrrigationPayload {
  scope: 'district' | 'farmer';
  plots: Array<{
    id: string;
    name: string;
    crop: CropType;
    area_ha: number;
    soil_moisture_pct: number | null;
    field_capacity_pct: number;
    wilting_point_pct: number;
    typical_daily_consumption_mm: number;
    kc: number;
    ndmi: number | null;
    ndvi: number | null;
    days_since_last_irrigation: number;
    last_irrigation_volume_m3_per_ha: number | null;
    moisture_trend: Array<{ dt: string; sm: number | null; ndmi: number | null }>;
  }>;
  weather: {
    current_temp_c: number;
    current_humidity_pct: number;
    et0_today_mm: number;
    precip_past_3d_mm: number;
    precip_forecast_48h_mm: number;
    precip_forecast_7d_mm: number;
    hot_days_next7: number;
  } | null;
  generated_at: string;
}

export interface BuildPayloadOptions {
  /** Callback для прогресса пре-загрузки Sentinel Hub данных (0..1). */
  onSatelliteProgress?: (done: number, total: number) => void;
}

export async function buildIrrigationPayload(
  plots: Plot[],
  scope: 'district' | 'farmer',
  options: BuildPayloadOptions = {},
): Promise<IrrigationPayload> {
  const refLat = plots[0].centerCoordinates[1];
  const refLon = plots[0].centerCoordinates[0];

  // === ПРЕ-ЗАГРУЗКА Sentinel Hub данных ДЛЯ ВСЕХ плотов ===
  // На DistrictDashboard пользователь обычно не открывает каждый плот,
  // поэтому satellite-кэш пуст. Без этого шага Gemini получает NDMI=null
  // для большинства плотов и строит очередь только на influence of sensors.
  if (isSentinelConfigured()) {
    let done = 0;
    const total = plots.length;
    options.onSatelliteProgress?.(0, total);
    // Параллельно, но с лимитом конкурентности чтобы не забивать Sentinel rate limit
    const BATCH_SIZE = 4;
    for (let i = 0; i < plots.length; i += BATCH_SIZE) {
      const batch = plots.slice(i, i + BATCH_SIZE);
      await Promise.all(batch.map(async p => {
        await ensureSatelliteStats(p.id, p.polygon);
        done++;
        options.onSatelliteProgress?.(done, total);
      }));
    }
  }

  let weather: IrrigationPayload['weather'] = null;
  try {
    const w = await fetchWeatherForecast(refLat, refLon);
    const precip3d = w.past.slice(-3).reduce((s, d) => s + d.precipitation, 0);
    const precip48h = w.daily.slice(0, 2).reduce((s, d) => s + d.precipitation, 0);
    const precip7d = w.daily.slice(0, 7).reduce((s, d) => s + d.precipitation, 0);
    const hotDays = w.daily.slice(0, 7).filter(d => d.temp_max >= 35).length;
    weather = {
      current_temp_c:        round(w.current.temp, 1) as number,
      current_humidity_pct:  round(w.current.humidity, 0) as number,
      et0_today_mm:          round(w.modelSensors.et0, 2) as number,
      precip_past_3d_mm:     round(precip3d, 1) as number,
      precip_forecast_48h_mm: round(precip48h, 1) as number,
      precip_forecast_7d_mm: round(precip7d, 1) as number,
      hot_days_next7:        hotDays,
    };
  } catch {
    weather = null;
  }

  return {
    scope,
    plots: plots.map(p => {
      const cp = getCropParams(p.crop);
      const sat = getCachedSatStatsForPlot(p.id);
      const ndmi = sat ? round(sat.ndmi, 2) : (p.satellite ? round(p.satellite.ndmi, 2) : null);
      const ndvi = sat ? round(sat.ndvi, 2) : (p.satellite ? round(p.satellite.ndvi, 2) : null);
      return {
        id: p.id,
        name: p.name_ru || p.name_uz,
        crop: p.crop,
        area_ha: p.area_ha,
        soil_moisture_pct: p.sensors ? round(p.sensors.soil_moisture, 0) : null,
        field_capacity_pct: cp.fieldCapacity_pct,
        wilting_point_pct: cp.wiltingPoint_pct,
        typical_daily_consumption_mm: cp.typicalDailyConsumption_mm,
        kc: cp.Kc,
        ndmi,
        ndvi,
        days_since_last_irrigation: daysSinceLastIrrigation(p.activityLog),
        last_irrigation_volume_m3_per_ha: lastIrrigationVolume(p.activityLog),
        moisture_trend: recentMoistureTrend(p),
      };
    }),
    weather,
    generated_at: new Date().toISOString(),
  };
}

// =============================================================================
// System instruction
// =============================================================================

function buildSystemInstruction(language: 'uz' | 'ru'): string {
  const lang = language === 'uz' ? 'Uzbek (Latin script)' : 'Russian';
  return `You are an expert agricultural water manager specializing in irrigation scheduling for Uzbekistan's Kashkadarya region (semi-arid, hot summers, irrigation-dependent farming).

Your task: analyze soil moisture, satellite NDMI indices, ET₀, rainfall history/forecast, and irrigation history for multiple plots, then create an OPTIMAL IRRIGATION QUEUE — a ranked list of plots in the order they should be irrigated.

RANKING RULES (evaluate all plots against these criteria):
- urgency='critical': soil_moisture < wilting_point + 2% OR NDMI < -0.2 OR (no irrigation data AND soil_moisture < wilting_point + 5%)
- urgency='high': soil_moisture < wilting_point + 5% OR NDMI < -0.1 OR days_since_irrigation > 9
- urgency='medium': soil_moisture < field_capacity × 0.55 OR days_since_irrigation in 5-9 days
- urgency='low': everything else (pre-emptive planning if expected to need irrigation in next 7 days)
- RAIN OVERRIDE: if precip_forecast_48h > 10mm → downgrade urgency by one level (never higher than 'medium'); if > 20mm → max urgency = 'low'
- CROP ADJUSTMENT: cotton tolerates dryness better than tomato/corn; wheat in heading stage is especially sensitive

FOR EACH PLOT PROVIDE:
- rank: 1 = most urgent
- reason: ONE concise sentence with specific numbers, e.g. "Tuproq namligi 12% (soʻlish nuqtasi 14%), 6 kun sugʻorilmagan, ET₀=7mm/kun" OR "Влажность почвы 12% (точка увядания 14%), 6 дней без полива, ET₀=7мм/день"
- recommended_volume_m3_per_ha: estimate using ET₀ × Kc × days_deficit × 10 (10mm = 100m³/ha), minimum 150, maximum 700
- can_wait_hours: estimate hours before yield/plant damage. Use: (soil_moisture - wilting_point) / (ET₀ × Kc / 24) × field_capacity × root_factor. Be conservative (round down by 20%).
- deadline_hours: same as can_wait_hours but without the safety margin
- Echo soil_moisture_pct, ndmi, days_since_irrigation, et0_today_mm, rain_forecast_48h_mm as provided in input (use -1 if unknown)

INCLUDE ALL PLOTS in the queue (even low urgency ones — they are pre-scheduled).

ALWAYS respond in ${lang}. Use concise professional language for farmers.
Respond ONLY with valid JSON matching the schema. No markdown.`;
}

// =============================================================================
// User content
// =============================================================================

function buildUserContent(payload: IrrigationPayload, language: 'uz' | 'ru'): string {
  const intro = language === 'uz'
    ? `Quyida ${payload.plots.length} ta yer uchastkalari boʻyicha real maʼlumotlar berilgan. Sugʻorish navbatini tuzing.`
    : `Ниже — реальные данные по ${payload.plots.length} участкам. Составьте очередь полива.`;
  return `${intro}\n\nData:\n${JSON.stringify(payload, null, 0)}`;
}

// =============================================================================
// Fingerprint — для кэша.
// ВКЛЮЧАЕМ ВСЕ источники данных о влажности:
//   - soil_moisture из sensors
//   - реальный NDMI/NDVI из Sentinel Hub cache
//   - lastUpdated от датчиков
//   - дата последней активности (особенно полив)
//   - текущая дата — чтобы раз в сутки очередь пересчиталась даже
//     если другие параметры не менялись (ET₀ / дожди могут измениться)
// =============================================================================

export function calcIrrigationFingerprint(plots: Plot[]): string {
  const parts: string[] = [];
  for (const p of plots) {
    parts.push(p.id);
    // farmId/districtId важны: при перераспределении плотов кэш очереди
    // полива между владельцами не должен переиспользоваться.
    parts.push(`farm:${p.farmId ?? 'null'}`);
    parts.push(`dist:${p.districtId ?? ''}`);
    parts.push(String(p.sensors?.soil_moisture ?? -1));
    parts.push(p.sensors?.lastUpdated ?? 'no-sens');
    // Реальный кэш Sentinel Hub имеет приоритет
    const realSat = getCachedSatStatsForPlot(p.id);
    if (realSat) {
      parts.push(`rsat:${realSat.date}:${realSat.ndmi.toFixed(3)}:${realSat.ndvi.toFixed(3)}`);
    } else if (p.satellite) {
      parts.push(`sat:${p.satellite.lastImageDate}:${p.satellite.ndmi.toFixed(3)}`);
    } else {
      parts.push('no-sat');
    }
    const lastIrr = [...p.activityLog]
      .filter(a => a.type === 'irrigation')
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    parts.push(`lastIrr:${lastIrr?.date ?? '?'}`);
    parts.push(`act:${p.activityLog.length}`);
  }
  const today = new Date().toISOString().slice(0, 10);
  return `${today}|${parts.join('|')}`;
}

// =============================================================================
// Gemini client (shared lazy instance)
// =============================================================================

let lazyClient: GoogleGenAI | null = null;
function getClient(): GoogleGenAI {
  if (!isGeminiConfigured()) throw new Error('Gemini API key not configured. Set VITE_GEMINI_API_KEY in .env');
  if (!lazyClient) lazyClient = new GoogleGenAI({ apiKey: GEMINI_API_KEY });
  return lazyClient;
}

// =============================================================================
// Core request with retry
// =============================================================================

async function callWithRetry(
  systemInstruction: string,
  userContent: string,
  schema: object,
): Promise<string> {
  const RETRYABLE = new Set([429, 500, 503, 504]);
  const FALLBACK_MODEL = 'gemini-2.5-flash-lite';
  const BASE_DELAY_MS = 2000;
  const MAX_ATTEMPTS = 3;

  let lastError: GeminiAgroError | null = null;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    // На 3-й попытке пробуем fallback-модель
    const model = attempt === MAX_ATTEMPTS - 1 ? FALLBACK_MODEL : GEMINI_MODEL;
    try {
      const ai = getClient();
      const response = await ai.models.generateContent({
        model,
        contents: userContent,
        config: {
          systemInstruction,
          temperature: GEMINI_TEMPERATURE,
          maxOutputTokens: 3072,
          responseMimeType: 'application/json',
          responseJsonSchema: schema,
          thinkingConfig: { thinkingBudget: 0 },
        },
      });
      const text = response.text ?? '';
      if (!text) throw new Error('Empty response from Gemini');
      return text;
    } catch (err: unknown) {
      lastError = parseGeminiError(err);
      if (!RETRYABLE.has(lastError.status) || attempt === MAX_ATTEMPTS - 1) throw lastError;
      const delay = lastError.retryAfterSec
        ? lastError.retryAfterSec * 1000
        : BASE_DELAY_MS * Math.pow(2, attempt) * (0.8 + Math.random() * 0.4);
      await new Promise(r => setTimeout(r, delay));
    }
  }
  throw lastError ?? new GeminiAgroError('Failed after retries', { status: 0 });
}

// =============================================================================
// In-flight deduplication
// =============================================================================

const inFlight: Map<string, Promise<IrrigationQueue>> = new Map();

// =============================================================================
// Public API
// =============================================================================

export interface RequestIrrigationQueueInput {
  plots: Plot[];
  scope: 'district' | 'farmer';
  scopeId: string;
  language: 'uz' | 'ru';
  /** Прогресс пре-загрузки Sentinel Hub (0..1). Вызывается до запроса в Gemini. */
  onSatelliteProgress?: (done: number, total: number) => void;
}

export async function requestIrrigationQueue(
  input: RequestIrrigationQueueInput,
): Promise<IrrigationQueue> {
  const key = `${input.scopeId}::${input.language}`;
  const existing = inFlight.get(key);
  if (existing) return existing;

  const promise = (async () => {
    const payload = await buildIrrigationPayload(input.plots, input.scope, {
      onSatelliteProgress: input.onSatelliteProgress,
    });
    const sysInstr = buildSystemInstruction(input.language);
    const userContent = buildUserContent(payload, input.language);
    const raw = await callWithRetry(sysInstr, userContent, IRRIGATION_QUEUE_SCHEMA as unknown as object);
    const parsed = JSON.parse(raw) as IrrigationQueue;
    parsed.generated_at = new Date().toISOString();
    parsed.language = input.language;
    return parsed;
  })();

  inFlight.set(key, promise);
  try {
    return await promise;
  } finally {
    inFlight.delete(key);
  }
}
