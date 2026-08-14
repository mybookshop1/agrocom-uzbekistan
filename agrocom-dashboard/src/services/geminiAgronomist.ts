// =============================================================================
// Gemini AI-агроном — основной сервис
// =============================================================================
// Делает запрос в Gemini и возвращает структурированный JSON со сводкой по полю
// или по фермеру (всем его полям).
//
// Архитектура:
//   buildAgroPayload(...)  — собирает «умную» выжимку данных
//   buildSystemInstruction — задаёт роль и язык AI
//   AGRO_SUMMARY_SCHEMA    — JSON Schema для structured output
//   requestAgroSummary(...) — единая точка вызова
// =============================================================================

import { GoogleGenAI, Type } from '@google/genai';
import {
  GEMINI_API_KEY, GEMINI_MODEL, GEMINI_MAX_OUTPUT_TOKENS, GEMINI_TEMPERATURE,
  isGeminiConfigured,
} from '../config/gemini';
import type {
  Plot, ActivityLog, SensorSnapshot, CropType, WeatherDay,
} from '../types';
import { fetchWeatherForecast } from './openMeteo';
import { getCachedSatStatsForPlot } from '../utils/derivedState';
import { ensureSatelliteStats } from '../hooks/useSatelliteStats';
import { getCropParams } from '../config/agroParams';
import { fmtIsoLocalMinutes } from '../utils/timeFormat';

// =============================================================================
// Output schema — гарантированный формат ответа от Gemini
// =============================================================================

export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';
export type Priority = 'low' | 'medium' | 'high' | 'urgent';

export interface AgroRisk {
  category: 'disease' | 'pest' | 'water' | 'frost' | 'salinity' | 'nutrient' | 'weather' | 'other';
  level: RiskLevel;
  title: string;
  explanation: string;
  recommendation: string;
  affected_plot_ids?: string[];
}

export interface AgroRecommendation {
  priority: Priority;
  category: 'irrigation' | 'fertilization' | 'pest_control' | 'disease_treatment'
          | 'sowing' | 'tillage' | 'harvest' | 'monitoring' | 'other';
  action: string;
  details: string;
  expected_impact: string;
  /** Когда выполнить: "сегодня", "в течение 3 дней", "до посева" и т.д. */
  timeline: string;
  affected_plot_ids?: string[];
}

export interface YieldForecast {
  /** Прогноз урожайности, ц/га. Если несколько полей — средневзвешенный. */
  predicted_centners_per_ha: number;
  /** Уверенность 0..100. */
  confidence_pct: number;
  /** План фермера (если задан). */
  target_centners_per_ha?: number;
  /** Сравнение с планом: above/on_track/below */
  vs_target?: 'above' | 'on_track' | 'below' | 'no_target';
  /** Главные положительные/отрицательные факторы. */
  positive_factors: string[];
  negative_factors: string[];
}

export interface AgroSummary {
  /** Общее состояние: 0..100. */
  overall_score: number;
  overall_label: string;       // "Хорошее" / "Требует внимания" / "Критическое"
  overall_color: 'green' | 'amber' | 'red';
  /** Краткая выжимка одной строкой (до 200 символов). */
  headline: string;
  /** Детальный обзор состояния (1-3 параграфа). */
  condition_summary: string;
  risks: AgroRisk[];
  recommendations: AgroRecommendation[];
  yield_forecast: YieldForecast;
  /** Что сделать в ближайшие 7 дней (упорядоченный список). */
  next_7_days: string[];
  /** Заметки от агронома, какие данные были недоступны. */
  data_gaps?: string[];
  /** Метаданные ответа — заполняются клиентом. */
  generated_at: string;
  language: 'uz' | 'ru';
}

// JSON Schema для responseJsonSchema (Gemini структурированный вывод)
const AGRO_SUMMARY_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    overall_score: { type: Type.INTEGER, minimum: 0, maximum: 100 },
    overall_label: { type: Type.STRING },
    overall_color: { type: Type.STRING, enum: ['green', 'amber', 'red'] },
    headline: { type: Type.STRING },
    condition_summary: { type: Type.STRING },
    risks: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          category: {
            type: Type.STRING,
            enum: ['disease', 'pest', 'water', 'frost', 'salinity', 'nutrient', 'weather', 'other'],
          },
          level: { type: Type.STRING, enum: ['low', 'medium', 'high', 'critical'] },
          title: { type: Type.STRING },
          explanation: { type: Type.STRING },
          recommendation: { type: Type.STRING },
          affected_plot_ids: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['category', 'level', 'title', 'explanation', 'recommendation'],
        propertyOrdering: ['category', 'level', 'title', 'explanation', 'recommendation', 'affected_plot_ids'],
      },
    },
    recommendations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          priority: { type: Type.STRING, enum: ['low', 'medium', 'high', 'urgent'] },
          category: {
            type: Type.STRING,
            enum: ['irrigation', 'fertilization', 'pest_control', 'disease_treatment',
                   'sowing', 'tillage', 'harvest', 'monitoring', 'other'],
          },
          action: { type: Type.STRING },
          details: { type: Type.STRING },
          expected_impact: { type: Type.STRING },
          timeline: { type: Type.STRING },
          affected_plot_ids: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['priority', 'category', 'action', 'details', 'expected_impact', 'timeline'],
        propertyOrdering: ['priority', 'category', 'action', 'details', 'expected_impact', 'timeline', 'affected_plot_ids'],
      },
    },
    yield_forecast: {
      type: Type.OBJECT,
      properties: {
        predicted_centners_per_ha: { type: Type.NUMBER, minimum: 0 },
        confidence_pct: { type: Type.INTEGER, minimum: 0, maximum: 100 },
        target_centners_per_ha: { type: Type.NUMBER },
        vs_target: { type: Type.STRING, enum: ['above', 'on_track', 'below', 'no_target'] },
        positive_factors: { type: Type.ARRAY, items: { type: Type.STRING } },
        negative_factors: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: ['predicted_centners_per_ha', 'confidence_pct', 'positive_factors', 'negative_factors', 'vs_target'],
      propertyOrdering: ['predicted_centners_per_ha', 'confidence_pct', 'target_centners_per_ha', 'vs_target', 'positive_factors', 'negative_factors'],
    },
    next_7_days: { type: Type.ARRAY, items: { type: Type.STRING } },
    data_gaps: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: [
    'overall_score', 'overall_label', 'overall_color', 'headline',
    'condition_summary', 'risks', 'recommendations', 'yield_forecast', 'next_7_days',
  ],
  propertyOrdering: [
    'overall_score', 'overall_label', 'overall_color', 'headline',
    'condition_summary', 'risks', 'recommendations', 'yield_forecast',
    'next_7_days', 'data_gaps',
  ],
} as const;

// =============================================================================
// Сборщик payload — «умная выжимка» данных для отправки в LLM
// =============================================================================

interface AgroPayload {
  scope: 'plot' | 'farmer';
  plots: Array<{
    id: string;
    name: string;
    crop: CropType;
    area_ha: number;
    target_yield_centners_per_ha?: number;
    coords: { lat: number; lon: number };
    sensors: Plot['sensors'];
    satellite: { ndvi?: number; ndmi?: number; evi?: number; ndvi_min?: number; ndvi_std?: number; date?: string } | null;
    sensors_history_14d: Array<Pick<SensorSnapshot, 'date' | 'sensors' | 'satellite'>>;
    activity_log_60d: ActivityLog[];
    crop_params_summary: {
      base_yield_centners_per_ha: number;
      Kc: number;
      ECTolerance_mS_cm: number;
      wiltingPoint_pct: number;
      fieldCapacity_pct: number;
    };
  }>;
  weather: {
    location: { lat: number; lon: number; label?: string };
    past_7d: WeatherDay[];
    forecast_14d: WeatherDay[];
    current: { temp: number; humidity: number };
    grid_distance_km: number;
  } | null;
  generated_at: string;
}

/**
 * Урезает activityLog до последних N дней.
 * Для одного плота берём 20 записей, для фермера — 8 на плот (чтобы не превысить TPM).
 */
function recentActivities(log: ActivityLog[], days: number, max: number): ActivityLog[] {
  const cutoff = Date.now() - days * 86400e3;
  return [...log]
    .filter(a => new Date(a.date).getTime() >= cutoff)
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, max);
}

/**
 * Урезает sensorsHistory до последних N дней.
 * Для одного плота — 7 дней, для фермера — 5 (TPM ограничение).
 */
function recentSnapshots(history: SensorSnapshot[] | undefined, days: number, max: number): SensorSnapshot[] {
  if (!history) return [];
  const cutoff = Date.now() - days * 86400e3;
  return history
    .filter(s => new Date(s.date).getTime() >= cutoff)
    .slice(-max);
}

/**
 * Сжимает SensorData до короткого формата без избыточных полей.
 * Помогает уменьшить размер payload в 2-3 раза.
 */
function compactSensors(s: { air_temp: number; air_humidity: number; soil_moisture: number; soil_temp: number; soil_ec: number; soil_ph: number; soil_npk: { n: number; p: number; k: number } }) {
  return {
    air_temp: round(s.air_temp, 1),
    air_hum: round(s.air_humidity, 0),
    soil_moist: round(s.soil_moisture, 0),
    soil_temp: round(s.soil_temp, 1),
    soil_ec: round(s.soil_ec, 2),
    soil_ph: round(s.soil_ph, 1),
    npk: [s.soil_npk.n, s.soil_npk.p, s.soil_npk.k],
  };
}

function compactActivity(a: ActivityLog) {
  return {
    date: a.date,
    type: a.type,
    desc: a.description_ru || a.description_uz,
    ...(a.data ? { data: a.data } : {}),
  };
}

function round(v: number | undefined | null, digits: number): number | null {
  if (v == null || Number.isNaN(v)) return null;
  const k = Math.pow(10, digits);
  return Math.round(v * k) / k;
}

export async function buildAgroPayload(
  plots: Plot[],
  scope: 'plot' | 'farmer',
): Promise<AgroPayload> {
  if (plots.length === 0) {
    throw new Error('No plots provided to buildAgroPayload');
  }

  // ГАРАНТИЯ «датчики + спутник вместе»: прогреваем Sentinel-кэш для каждого
  // поля ДО сборки payload (раньше спутник попадал к ИИ только если пользователь
  // случайно открывал PlotDetail — на farmer-scope он почти всегда был null).
  // ensureSatelliteStats дедуплицирует сам (daily short-circuit + inFlight).
  await Promise.allSettled(
    plots
      .filter(p => p.polygon && p.polygon.length >= 3)
      .map(p => ensureSatelliteStats(p.id, p.polygon)),
  );

  // Лимиты payload для контроля TPM (Free Tier = 250k tokens/min):
  //   - 1 plot:   7 дней snapshot, 20 activities, 7 дней past + 14 forecast
  //   - >1 plot:  3 дня snapshot, 8 activities, 5 дней past + 7 forecast
  // Это даёт ~3-5k токенов на plot → запас для farmer с 10 plots.
  const isMulti = plots.length > 1;
  const SNAP_DAYS = isMulti ? 3 : 7;
  const SNAP_MAX = isMulti ? 9 : 21;     // 3/день
  const ACT_DAYS = isMulti ? 30 : 60;
  const ACT_MAX = isMulti ? 8 : 20;
  
  const refLat = plots[0].centerCoordinates[1];
  const refLon = plots[0].centerCoordinates[0];
  
  let weather: AgroPayload['weather'] = null;
  try {
    const w = await fetchWeatherForecast(refLat, refLon);
    const pastDays = isMulti ? 5 : 7;
    const fcastDays = isMulti ? 7 : 14;
    weather = {
      location: { lat: refLat, lon: refLon },
      past_7d: w.past.slice(-pastDays).map(p => ({
        date: p.date,
        temp_min: round(p.temp_min, 1) as number,
        temp_max: round(p.temp_max, 1) as number,
        humidity: 0,
        precipitation: round(p.precipitation, 1) as number,
        wind_speed: 0,
        description: 'cloudy' as const,
      })),
      forecast_14d: w.daily.slice(0, fcastDays).map(d => ({
        ...d,
        temp_min: round(d.temp_min, 1) as number,
        temp_max: round(d.temp_max, 1) as number,
        humidity: round(d.humidity, 0) as number,
        precipitation: round(d.precipitation, 1) as number,
      })),
      current: {
        temp: round(w.current.temp, 1) as number,
        humidity: round(w.current.humidity, 0) as number,
      },
      grid_distance_km: round(w.gridDistanceKm, 1) as number,
    };
  } catch {
    weather = null;
  }
  
  return {
    scope,
    plots: plots.map(p => {
      const cropParams = getCropParams(p.crop);
      const cachedSat = getCachedSatStatsForPlot(p.id);
      return {
        id: p.id,
        name: p.name_ru || p.name_uz,
        crop: p.crop,
        area_ha: p.area_ha,
        target_yield_centners_per_ha: p.target_yield_centners_per_ha,
        coords: { lat: round(p.centerCoordinates[1], 4) as number, lon: round(p.centerCoordinates[0], 4) as number },
        // Только компактные текущие сенсоры (без lastUpdated/source)
        sensors: p.sensors ? compactSensors(p.sensors) as unknown as Plot['sensors'] : null,
        satellite: cachedSat
          ? {
              ndvi: round(cachedSat.ndvi, 2) ?? undefined,
              ndmi: round(cachedSat.ndmi, 2) ?? undefined,
              evi: round(cachedSat.evi, 2) ?? undefined,
              // неоднородность поля: низкий min при нормальном среднем = голые пятна
              ndvi_min: round(cachedSat.ndviMin, 2) ?? undefined,
              ndvi_std: round(cachedSat.ndviStd, 2) ?? undefined,
              date: cachedSat.date,
            }
          : (p.satellite
              ? { ndvi: round(p.satellite.ndvi, 2) ?? undefined, ndmi: round(p.satellite.ndmi, 2) ?? undefined, evi: p.satellite.evi != null ? round(p.satellite.evi, 2) ?? undefined : undefined, date: p.satellite.lastImageDate }
              : null),
        sensors_history_14d: recentSnapshots(p.sensorsHistory, SNAP_DAYS, SNAP_MAX).map(s => ({
          date: fmtIsoLocalMinutes(s.date),  // МЕСТНОЕ время (не UTC-нарезка — иначе ИИ судит о ночи/дне со сдвигом −5ч)
          sensors: compactSensors(s.sensors) as unknown as SensorSnapshot['sensors'],
          satellite: s.satellite,
        })),
        activity_log_60d: recentActivities(p.activityLog, ACT_DAYS, ACT_MAX).map(compactActivity) as unknown as ActivityLog[],
        crop_params_summary: {
          base_yield_centners_per_ha: cropParams.baseYield_centners_per_ha,
          Kc: cropParams.Kc,
          ECTolerance_mS_cm: cropParams.ECTolerance_mS_cm,
          wiltingPoint_pct: cropParams.wiltingPoint_pct,
          fieldCapacity_pct: cropParams.fieldCapacity_pct,
        },
      };
    }),
    weather,
    generated_at: new Date().toISOString(),
  };
}

// =============================================================================
// System instruction — задаёт роль и язык
// =============================================================================

function buildSystemInstruction(language: 'uz' | 'ru', scope: 'plot' | 'farmer'): string {
  const langName = language === 'uz' ? 'Uzbek (Latin script)' : 'Russian';
  const scopeText = scope === 'plot'
    ? 'a single plot of land'
    : 'all plots belonging to one farmer (aggregate analysis)';
  
  return `You are an experienced agronomist-expert specializing in agriculture in Uzbekistan,
particularly the Kashkadarya region (semi-arid climate, hot summers, irrigation-dependent farming).

You are analyzing ${scopeText}.

Your task: review the provided real sensor readings, satellite indices (NDVI/NDMI/EVI),
weather data (past 7 days + 14-day forecast), the farmer's activity log (irrigation,
fertilization, treatments), and crop-specific agronomic parameters. Then produce a
practical, actionable summary.

Rules:
1. ALWAYS respond in ${langName}. Use natural, professional but accessible language —
   the audience is farmers, not scientists. Avoid academic jargon.
2. Base every recommendation on the ACTUAL data provided. Cite specific numbers
   ("NDVI = 0.42, влажность почвы 18%"). Do NOT invent data.
3. Use the activity log dates to understand timing. If the last irrigation was 8 days
   ago and ET₀ is high, recommend irrigation. If a fungicide was just applied, do not
   recommend another one immediately.
4. Be honest about data gaps: if no sensors are connected, say so in data_gaps and
   give weather/satellite-based advice only.
4b. CROSS-CHECK sensors vs satellite — they measure different things and may disagree:
   a "normal" mean NDVI can hide bare patches. Use satellite.ndvi_min and
   satellite.ndvi_std when present: low ndvi_min or high ndvi_std (>0.15) means the
   field is UNEVEN (bare/degraded spots) even if the mean looks fine — flag it and
   say which part of the evidence (sensor or satellite) supports each conclusion.
5. For yield_forecast: use base_yield_centners_per_ha from crop_params as baseline,
   adjust by NDVI (0.6+ = good), water stress (NDMI), salinity (EC), and farmer activity.
   Be conservative — confidence_pct < 70 if data is partial.
6. risks should be SPECIFIC threats based on data. Don't list generic risks.
   Each risk must explain WHY (cite data) and give a clear MITIGATION.
7. recommendations: order by priority. "urgent" = needs action within 24h.
   Each must have a concrete action ("полив 350 м³/га через дрип-систему"),
   not vague advice ("улучшить полив").
8. next_7_days: 3-7 concrete short tasks, ordered by date.
9. headline: ONE sentence, max 200 chars, summarizing the most important finding.
10. overall_score: 80-100 = green, 50-79 = amber, 0-49 = red. Map overall_color
    accordingly. overall_label: short word like "Отлично", "Внимание", "Критично"
    (or in Uzbek: "Aʼlo", "Diqqat", "Tanqidiy").

Respond ONLY with valid JSON matching the provided schema. Do not wrap in markdown.`;
}

// =============================================================================
// User content — описание данных + сами данные
// =============================================================================

function buildUserContent(payload: AgroPayload, language: 'uz' | 'ru'): string {
  const intro = language === 'uz'
    ? `Quyida ${payload.scope === 'plot' ? 'bitta yer uchastkasi' : 'fermerning barcha uchastkalari'} boʻyicha real maʼlumotlar berilgan. Tahlil qiling va tavsiyalar bering.`
    : `Ниже — реальные данные ${payload.scope === 'plot' ? 'по одному участку' : 'по всем участкам фермера'}. Проанализируй и дай рекомендации.`;
  
  return `${intro}\n\nData:\n${JSON.stringify(payload, null, 2)}`;
}

// =============================================================================
// Главная функция — публичный API
// =============================================================================

interface RequestAgroSummaryInput {
  plots: Plot[];
  scope: 'plot' | 'farmer';
  language: 'uz' | 'ru';
}

let lazyClient: GoogleGenAI | null = null;
function getClient(): GoogleGenAI {
  if (!isGeminiConfigured()) {
    throw new Error('Gemini API key is not configured. Set VITE_GEMINI_API_KEY in .env');
  }
  if (!lazyClient) {
    lazyClient = new GoogleGenAI({ apiKey: GEMINI_API_KEY });
  }
  return lazyClient;
}

// Защищаем от двойных вызовов (React StrictMode, двойной клик):
// если идёт активный запрос для того же scope, возвращаем тот же Promise.
const inFlight: Map<string, Promise<AgroSummary>> = new Map();

/**
 * Структурированная ошибка Gemini.
 * Помогает UI решить — стоит ли retry, и какое сообщение показать.
 */
export class GeminiAgroError extends Error {
  status: number;
  grpcCode?: string;
  retryAfterSec?: number;
  cause?: 'rpm' | 'tpm' | 'rpd' | 'region' | 'auth' | 'server' | 'billing' | 'unknown';
  constructor(msg: string, opts: { status: number; grpcCode?: string; retryAfterSec?: number; cause?: GeminiAgroError['cause'] }) {
    super(msg);
    this.status = opts.status;
    this.grpcCode = opts.grpcCode;
    this.retryAfterSec = opts.retryAfterSec;
    this.cause = opts.cause;
  }
}

export function parseGeminiError(err: unknown): GeminiAgroError {
  // SDK выкидывает Error с .status (число), .code (число) и сообщением вида
  // "got status: 429. ..." с прицепленным JSON-телом.
  const e = err as { status?: number; code?: number; message?: string };
  const rawStatus = typeof e?.status === 'number'
    ? e.status
    : (typeof e?.code === 'number' ? e.code : 0);
  const message = String(e?.message ?? err);
  
  // Попытка вытащить JSON из сообщения
  let body: { error?: { status?: string; message?: string; details?: Array<{ '@type'?: string; retryDelay?: string; reason?: string }> } } | null = null;
  const jsonMatch = message.match(/\{[\s\S]*\}$/);
  if (jsonMatch) {
    try { body = JSON.parse(jsonMatch[0]); } catch { /* ignore */ }
  }
  const grpcCode = body?.error?.status;
  const grpcMessage = body?.error?.message ?? message;
  const details = body?.error?.details ?? [];
  
  // Гадаем: RPM vs TPM vs RPD по тексту сообщения
  let cause: GeminiAgroError['cause'] = 'unknown';
  let retryAfterSec: number | undefined;
  
  if (grpcCode === 'RESOURCE_EXHAUSTED' || rawStatus === 429) {
    if (/prepayment credits are depleted/i.test(grpcMessage)) cause = 'billing';
    else if (/per day|RPD|daily/i.test(grpcMessage)) cause = 'rpd';
    else if (/per minute|RPM|requests/i.test(grpcMessage) && !/token/i.test(grpcMessage)) cause = 'rpm';
    else if (/token|TPM/i.test(grpcMessage)) cause = 'tpm';
    else cause = 'rpm';
    
    // Парсим RetryInfo из details: "retryDelay": "23s"
    for (const d of details) {
      if (d['@type']?.includes('RetryInfo') && d.retryDelay) {
        const m = d.retryDelay.match(/(\d+(?:\.\d+)?)s/);
        if (m) retryAfterSec = Math.ceil(Number(m[1]));
      }
    }
  } else if (grpcCode === 'PERMISSION_DENIED' || rawStatus === 403) {
    cause = 'auth';
  } else if (grpcCode === 'FAILED_PRECONDITION' || rawStatus === 400) {
    cause = /region|country|location|billing/i.test(grpcMessage) ? 'region' : 'unknown';
  } else if (rawStatus >= 500) {
    cause = 'server';
  }
  
  return new GeminiAgroError(grpcMessage || message, {
    status: rawStatus,
    grpcCode,
    retryAfterSec,
    cause,
  });
}

const RETRYABLE = new Set([429, 500, 503, 504]);

interface CallOptions {
  model: string;
  systemInstruction: string;
  userContent: string;
}

async function callOnce(opts: CallOptions): Promise<string> {
  const ai = getClient();
  const response = await ai.models.generateContent({
    model: opts.model,
    contents: opts.userContent,
    config: {
      systemInstruction: opts.systemInstruction,
      temperature: GEMINI_TEMPERATURE,
      maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS,
      responseMimeType: 'application/json',
      responseJsonSchema: AGRO_SUMMARY_SCHEMA as unknown as object,
      // ВАЖНО: thinking-режим (Gemini 2.5) тратит токены на цепочку рассуждений
      // ДО ответа. Для structured-агро-сводки он избыточен и перерасходует TPM.
      thinkingConfig: { thinkingBudget: 0 },
    },
  });
  const text = response.text;
  if (!text) throw new GeminiAgroError('Empty response from Gemini', { status: 500, cause: 'server' });
  return text;
}

/**
 * Вызов с exponential backoff + автоматический fallback на gemini-2.5-flash-lite
 * (у lite свободный лимит 1000 RPD против 250 у flash).
 */
async function callWithRetry(opts: CallOptions): Promise<string> {
  const MAX_ATTEMPTS = 3;
  const FALLBACK_MODEL = 'gemini-2.5-flash-lite';
  const models = opts.model === FALLBACK_MODEL ? [opts.model] : [opts.model, FALLBACK_MODEL];
  
  let lastErr: GeminiAgroError | null = null;
  
  for (const model of models) {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      try {
        return await callOnce({ ...opts, model });
      } catch (err) {
        lastErr = parseGeminiError(err);
        // Если ошибка не retryable — сразу пробрасываем
        if (!RETRYABLE.has(lastErr.status)) throw lastErr;
        // Если это RPD (дневной лимит исчерпан) — retry бесполезен,
        // но мы можем переключиться на fallback-модель.
        if (lastErr.cause === 'rpd') break;
        // Если это последняя попытка для этой модели — переключаемся
        if (attempt === MAX_ATTEMPTS - 1) break;
        // Backoff: 2^attempt сек + jitter, либо retry-after из RetryInfo
        const baseSec = lastErr.retryAfterSec ?? Math.pow(2, attempt + 1);
        const jitter = Math.random() * 0.5;
        await sleep((baseSec + jitter) * 1000);
      }
    }
  }
  
  throw lastErr ?? new GeminiAgroError('Unknown error', { status: 500 });
}

function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}

export async function requestAgroSummary(input: RequestAgroSummaryInput): Promise<AgroSummary> {
  const { plots, scope, language } = input;
  
  // Дедупликация одновременных запросов: ключ = scope+plot ids
  const dedupKey = `${scope}::${language}::${plots.map(p => p.id).sort().join(',')}`;
  const existing = inFlight.get(dedupKey);
  if (existing) return existing;
  
  const promise = (async () => {
    try {
      const payload = await buildAgroPayload(plots, scope);
      const systemInstruction = buildSystemInstruction(language, scope);
      const userContent = buildUserContent(payload, language);
      
      const rawText = await callWithRetry({
        model: GEMINI_MODEL,
        systemInstruction,
        userContent,
      });
      
      let parsed: Partial<AgroSummary>;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        throw new GeminiAgroError('Gemini returned invalid JSON', { status: 500, cause: 'server' });
      }
      
      const summary: AgroSummary = {
        overall_score: clamp(Number(parsed.overall_score ?? 50), 0, 100),
        overall_label: String(parsed.overall_label ?? '—'),
        overall_color: (parsed.overall_color as AgroSummary['overall_color']) ?? 'amber',
        headline: String(parsed.headline ?? '—'),
        condition_summary: String(parsed.condition_summary ?? '—'),
        risks: Array.isArray(parsed.risks) ? parsed.risks : [],
        recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations : [],
        yield_forecast: parsed.yield_forecast ?? {
          predicted_centners_per_ha: 0,
          confidence_pct: 0,
          vs_target: 'no_target',
          positive_factors: [],
          negative_factors: [],
        },
        next_7_days: Array.isArray(parsed.next_7_days) ? parsed.next_7_days : [],
        data_gaps: Array.isArray(parsed.data_gaps) ? parsed.data_gaps : [],
        generated_at: new Date().toISOString(),
        language,
      };
      
      return summary;
    } finally {
      inFlight.delete(dedupKey);
    }
  })();
  
  inFlight.set(dedupKey, promise);
  return promise;
}

function clamp(v: number, min: number, max: number): number {
  if (Number.isNaN(v)) return min;
  return Math.max(min, Math.min(max, v));
}

// =============================================================================
// Helpers — для UI
// =============================================================================

/**
 * Считает «отпечаток» данных, чтобы понимать когда инвалидировать кэш.
 * Берём только то, что реально влияет на ответ.
 *
 * ВАЖНО: satellite-данные берём из Sentinel Hub кэша (getCachedSatStatsForPlot),
 * а НЕ из устаревшего поля plot.satellite — иначе при получении свежих снимков
 * fingerprint не меняется и кэш AI-сводки остаётся прежним.
 */
export function calcDataFingerprint(plots: Plot[]): string {
  const parts: string[] = [];
  for (const p of plots) {
    parts.push(p.id);
    parts.push(p.crop);
    // farmId: при смене владельца плота сводка перестаёт быть валидной
    // (возможны другие активности/план у нового фермера) — кэш должен протухнуть.
    parts.push(`farm:${p.farmId ?? 'null'}`);
    parts.push(`dist:${p.districtId ?? ''}`);
    parts.push(String(p.target_yield_centners_per_ha ?? ''));
    // Sensors: текущие + размер истории
    parts.push(p.sensors?.lastUpdated ?? 'no-sensors');
    parts.push(`hist:${p.sensorsHistory?.length ?? 0}`);
    // Activity log
    parts.push(`act:${p.activityLog.length}:${p.activityLog[p.activityLog.length - 1]?.date ?? ''}`);
    // Satellite — ПРИОРИТЕТ реального кэша Sentinel Hub над plot.satellite
    const realSat = getCachedSatStatsForPlot(p.id);
    if (realSat) {
      parts.push(`rsat:${realSat.date}:${realSat.ndvi.toFixed(3)}:${realSat.ndmi.toFixed(3)}`);
    } else if (p.satellite) {
      parts.push(`sat:${p.satellite.lastImageDate}:${p.satellite.ndvi.toFixed(3)}`);
    } else {
      parts.push('no-sat');
    }
  }
  // Простой быстрый хэш (djb2)
  let hash = 5381;
  const s = parts.join('|');
  for (let i = 0; i < s.length; i++) hash = ((hash << 5) + hash) + s.charCodeAt(i);
  return (hash >>> 0).toString(36);
}
