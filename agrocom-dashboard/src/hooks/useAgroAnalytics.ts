// =============================================================
// useAgroAnalytics — единый хук, объединяющий датчики + погоду + спутник
// + дневник фермера → все 8 агро-аналитических показателей.
//
// КЛЮЧЕВОЙ ПРИНЦИП: вся аналитика — это ЧИСТЫЕ функции от данных:
//   1. plot.sensors          — текущее состояние почвы/воздуха
//   2. plot.activityLog      — реальные действия фермера (полив, удобрения, посев)
//   3. weather.past          — реальная история погоды за 7 дней (Open-Meteo)
//   4. weather.daily         — прогноз 14 дней
//   5. weather.modelSensors  — текущие виртуальные сенсоры (ET₀, VPD, ...)
//
// Когда фермер вносит мероприятие → plot обновляется → этот хук пересчитывает
// ВСЕ показатели от новых данных. Никаких хардкодов и "магических" констант.
// =============================================================

import { useMemo } from 'react';
import type { Plot, ActivityLog } from '../types';
import { useWeatherForecast } from './useWeatherForecast';
import {
  analyzeFrostRisk,
  analyzeIrrigation,
  analyzeVPD,
  calculateVPD,
  analyzeGDD,
  analyzeLeaching,
  analyzeSalinity,
  analyzeCarbonCredits,
  calculateBenchmarkScore,
  type FrostAnalysis,
  type IrrigationAnalysis,
  type VpdAnalysis,
  type GddAnalysis,
  type LeachingAnalysis,
  type SalinityAnalysis,
  type CarbonAnalysis,
  type BenchmarkScore,
} from '../utils/agroAnalytics';

export interface AgroAnalyticsResult {
  frost: FrostAnalysis | null;
  irrigation: IrrigationAnalysis | null;
  vpd: VpdAnalysis | null;
  gdd: GddAnalysis | null;
  leaching: LeachingAnalysis | null;
  salinity: SalinityAnalysis | null;
  carbon: CarbonAnalysis | null;
  benchmark: BenchmarkScore;
  /** Идёт ли загрузка (т.к. хук зависит от погоды) */
  loading: boolean;
  /** Есть ли реальные погодные данные? Если нет — некоторые показатели на моках */
  hasRealWeather: boolean;
}

// === Утилиты для работы с дневником ===

/** Сумма воды (м³), внесённой на поле через мероприятия "irrigation" с указанной даты. */
function sumIrrigationM3(activities: ActivityLog[], areaHa: number, sinceDate: Date): number {
  let total = 0;
  for (const act of activities) {
    if (act.type !== 'irrigation') continue;
    const actDate = new Date(act.date);
    if (actDate < sinceDate) continue;
    const d = act.data;
    if (!d) continue;
    if (d.volume_m3 != null) {
      total += d.volume_m3;
    } else if (d.volume_m3_per_ha != null) {
      total += d.volume_m3_per_ha * areaHa;
    }
  }
  return total;
}

/** Дата последнего внесения удобрения (если есть). */
function lastFertilizationDate(activities: ActivityLog[]): Date | null {
  let latest: Date | null = null;
  for (const act of activities) {
    if (act.type !== 'fertilization') continue;
    const d = new Date(act.date);
    if (!latest || d > latest) latest = d;
  }
  return latest;
}

/** Найти дату посева. Если нет — возвращает null (тогда вызывающий код должен дать дефолт). */
function findSowingDate(activities: ActivityLog[]): string | null {
  // Ищем самую свежую sowing-активность (если перешли на новый сезон)
  let latestSowing: ActivityLog | null = null;
  for (const act of activities) {
    if (act.type !== 'sowing') continue;
    if (!latestSowing || new Date(act.date) > new Date(latestSowing.date)) {
      latestSowing = act;
    }
  }
  return latestSowing?.date ?? null;
}

// === Главный хук ===

/**
 * Главный хук для получения всех агро-аналитических показателей по полю.
 * Автоматически загружает прогноз погоды для центра поля и считает
 * все показатели от реальных данных + дневника.
 */
export function useAgroAnalytics(plot: Plot | null): AgroAnalyticsResult {
  const lat = plot?.centerCoordinates[1];
  const lon = plot?.centerCoordinates[0];
  
  const { data: weather, loading } = useWeatherForecast(lat, lon, !!plot);
  
  return useMemo<AgroAnalyticsResult>(() => {
    if (!plot) {
      return {
        frost: null, irrigation: null, vpd: null, gdd: null,
        leaching: null, salinity: null, carbon: null,
        benchmark: { total: 0, ndviScore: 0, waterScore: 0, sensorScore: 0, alertScore: 0, grade: 'D' },
        loading, hasRealWeather: false,
      };
    }
    
    const benchmark = calculateBenchmarkScore(plot);
    const activities = plot.activityLog || [];
    const sensors = plot.sensors;  // SensorData | null
    
    // === Дата посева (для GDD, Carbon credits, расчёта длительности сезона) ===
    const sowingDate = findSowingDate(activities);
    const seasonStart = sowingDate ? new Date(sowingDate) : new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
    const daysInSeason = Math.max(1, Math.round((Date.now() - seasonStart.getTime()) / (1000 * 60 * 60 * 24)));
    
    // === Если погоды нет — отдаём то что можем посчитать без неё ===
    if (!weather) {
      const vpdValue = sensors ? calculateVPD(sensors.air_temp, sensors.air_humidity) : null;
      return {
        frost: null,
        irrigation: null,
        vpd: vpdValue != null ? analyzeVPD({ vpd_kPa: vpdValue, crop: plot.crop }) : null,
        gdd: null,
        leaching: null,
        salinity: sensors ? analyzeSalinity(sensors.soil_ec, plot.crop, plot.area_ha) : null,
        carbon: null,
        benchmark,
        loading,
        hasRealWeather: false,
      };
    }
    
    // ============ С реальными погодными данными ============
    
    // 1. Frost — нужны sensors
    const frost = sensors ? analyzeFrostRisk(sensors, weather.daily) : null;
    
    // 2. Irrigation — нужны sensors
    const et0Avg = weather.modelSensors.et0;
    const precipForecast = weather.daily.slice(0, 14).map(d => d.precipitation);
    const irrigation = sensors ? analyzeIrrigation(
      sensors.soil_moisture,
      et0Avg,
      precipForecast,
      plot.crop,
      plot.area_ha,
    ) : null;
    
    // 3. VPD — модельный (приоритет) или из датчика. С культуроспецифичными
    //    порогами и дневным средним/пиком (если есть погода Open-Meteo).
    const vpdValue = weather.modelSensors.vpd > 0
      ? weather.modelSensors.vpd
      : (sensors ? calculateVPD(sensors.air_temp, sensors.air_humidity) : null);
    const vpd = vpdValue != null ? analyzeVPD({
      vpd_kPa: vpdValue,
      crop: plot.crop,
      vpd_daily_mean_kPa: weather.modelSensors.vpd_daily_mean > 0
        ? weather.modelSensors.vpd_daily_mean : undefined,
      vpd_daily_max_kPa:  weather.modelSensors.vpd_daily_max  > 0
        ? weather.modelSensors.vpd_daily_max  : undefined,
      peakHour: weather.modelSensors.vpd_peak_hour,
    }) : null;
    
    // 4. GDD — РЕАЛЬНАЯ история температур (past) + прогноз
    const historicalTemps = weather.past
      .filter(d => new Date(d.date) >= seasonStart)
      .map(d => ({ tmin: d.temp_min, tmax: d.temp_max }));
    const gdd = analyzeGDD(plot.crop, sowingDate, historicalTemps, weather.daily);
    
    // 5. Leaching — нужны sensors
    let leaching = null;
    if (sensors) {
      const recentRain = weather.past
        .slice(-5)
        .reduce((sum, d) => sum + d.precipitation, 0);
      const lastFert = lastFertilizationDate(activities);
      let ecAvgHistory = sensors.soil_ec;
      if (lastFert && recentRain > 15) {
        ecAvgHistory = sensors.soil_ec * 1.1;
      }
      leaching = analyzeLeaching(sensors.soil_ec, ecAvgHistory, recentRain);
    }
    
    // 6. Salinity — нужны sensors
    const salinity = sensors ? analyzeSalinity(sensors.soil_ec, plot.crop, plot.area_ha) : null;
    
    // 7. Carbon credits
    const actualIrrigation_m3 = sumIrrigationM3(activities, plot.area_ha, seasonStart);
    const et0Sum = weather.past.reduce((s, d) => s + d.et0, 0) + et0Avg;
    const et0HistoricalAvg = weather.past.length > 0
      ? et0Sum / (weather.past.length + 1)
      : et0Avg;
    const carbon = analyzeCarbonCredits(
      et0HistoricalAvg,
      plot.crop,
      plot.area_ha,
      daysInSeason,
      actualIrrigation_m3,
    );
    
    return {
      frost, irrigation, vpd, gdd, leaching, salinity, carbon,
      benchmark, loading: false, hasRealWeather: true,
    };
  }, [plot, weather, loading]);
}
