// =====================================================================
// DERIVED STATE — единый источник истины для метрик во всей системе
// =====================================================================
//
// ПРОБЛЕМА: раньше каждый уровень (region/district/plot) хранил собственные
// "self-reported" метрики (status, avgNDVI, alertCount). Они НЕ были
// согласованы между уровнями → один и тот же район мог быть жёлтым на
// уровне области, зелёным на уровне района и красным на уровне земли.
//
// РЕШЕНИЕ: одна и та же formula = unifiedStatus(ndvi). Все верхние уровни
// агрегируются ИЗ земель, никогда не из своих собственных preset значений.
//
// ИСТОЧНИК NDVI ДЛЯ ЗЕМЛИ:
//   1. Кэш реальных Sentinel Hub статов (если уже загружали для этой земли)
//   2. plot.satellite.ndvi (мок) — fallback если реальных данных ещё нет
//
// =====================================================================

import type { Plot, Status, Alert } from '../types';
import { generateAlertsForPlot } from './alertGenerator';

// === Единая формула статуса по NDVI (используется ВЕЗДЕ) ===
export function unifiedStatus(ndvi: number): Status {
  if (ndvi >= 0.6) return 'optimal';
  if (ndvi >= 0.4) return 'warning';
  return 'critical';
}

// === Цветовые токены для UI (одна точка истины) ===
export function statusColors(status: Status): {
  text: string; border: string; bg: string; hex: string;
} {
  switch (status) {
    case 'optimal':  return { text: 'text-emerald-400', border: 'border-emerald-500/30', bg: 'bg-emerald-500/10', hex: '#10B981' };
    case 'warning':  return { text: 'text-amber-400',   border: 'border-amber-500/30',   bg: 'bg-amber-500/10',   hex: '#F59E0B' };
    case 'critical': return { text: 'text-red-400',     border: 'border-red-500/30',     bg: 'bg-red-500/10',     hex: '#EF4444' };
  }
}

export function ndviColor(ndvi: number): string {
  return statusColors(unifiedStatus(ndvi)).text;
}

// =====================================================================
// КЭША: чтение реальных Sentinel Hub stats напрямую из localStorage.
// Это снимок, который наполняется хуком useSatelliteStats при открытии
// страницы плота. Тут читаем без сетевых запросов.
// =====================================================================

const STATS_CACHE_KEY = 'agrocom_sat_stats_v3';

interface CachedSatStats {
  ndvi: number;
  ndmi: number;
  evi: number;
  /** min NDVI по полю (голые пятна при «нормальном» среднем) */
  ndviMin?: number;
  /** разброс NDVI (неоднородность поля) */
  ndviStd?: number;
  date: string;
  fetchedAt: number;
  cloudCoverage?: number;
  lastChecked?: string;
}

let _cachedSnapshot: Map<string, CachedSatStats> | null = null;
let _cachedSnapshotAt = 0;
const SNAPSHOT_TTL_MS = 5 * 1000;  // 5 сек: на одной странице читаем 1 раз

function loadStatsCache(): Map<string, CachedSatStats> {
  // Кэшируем сам снимок на 5 сек чтобы не парсить JSON 100 раз за рендер
  if (_cachedSnapshot && Date.now() - _cachedSnapshotAt < SNAPSHOT_TTL_MS) {
    return _cachedSnapshot;
  }
  try {
    const raw = localStorage.getItem(STATS_CACHE_KEY);
    if (raw) {
      const arr = JSON.parse(raw) as Array<[string, CachedSatStats]>;
      _cachedSnapshot = new Map(arr);
    } else {
      _cachedSnapshot = new Map();
    }
  } catch {
    _cachedSnapshot = new Map();
  }
  _cachedSnapshotAt = Date.now();
  return _cachedSnapshot;
}

// === Подписки: уведомляем все компоненты когда приходят новые satellite данные ===
const subscribers: Set<() => void> = new Set();

export function subscribeToDerivedChanges(cb: () => void): () => void {
  subscribers.add(cb);
  return () => subscribers.delete(cb);
}

// Сбросить in-memory snapshot (после refetch'а реальных данных)
export function resetDerivedSnapshot() {
  _cachedSnapshot = null;
  _cachedSnapshotAt = 0;
  // Уведомляем подписчиков — они перерендерятся с новыми агрегатами
  subscribers.forEach(cb => {
    try { cb(); } catch {}
  });
}

// =====================================================================
// CROSS-TAB SYNC — когда другая вкладка обновляет кэш Sentinel stats,
// нам нужно сбросить in-memory snapshot и уведомить все подписки.
// Иначе эта вкладка может до 5 сек показывать устаревшие NDVI/NDMI.
// =====================================================================
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === STATS_CACHE_KEY) {
      // Другая вкладка что-то записала в кэш satellite stats → перечитываем.
      resetDerivedSnapshot();
    }
  });
}

export function getCachedSatStatsForPlot(plotId: string): CachedSatStats | undefined {
  return loadStatsCache().get(plotId);
}

// =====================================================================
// PLOT-LEVEL EFFECTIVE METRICS
//
// Возвращает агрегированные показатели плота. Если ни Sentinel Hub
// данных, ни ручных значений нет — статус 'unknown' и hasData=false.
// =====================================================================
export interface EffectivePlotMetrics {
  ndvi: number | null;
  ndmi: number | null;
  evi: number | null;
  status: Status;
  isReal: boolean;          // true если данные из Sentinel Hub
  hasData: boolean;         // true если есть хоть какие-то спутниковые данные
  satelliteDate?: string;
  cloudCoverage?: number;
}

export function derivePlotMetrics(plot: Plot): EffectivePlotMetrics {
  const real = getCachedSatStatsForPlot(plot.id);
  if (real) {
    return {
      ndvi: real.ndvi,
      ndmi: real.ndmi,
      evi: real.evi,
      status: unifiedStatus(real.ndvi),
      isReal: true,
      hasData: true,
      satelliteDate: real.date,
      cloudCoverage: real.cloudCoverage,
    };
  }
  // Если есть сохранённые значения plot.satellite (например, импорт)
  if (plot.satellite) {
    return {
      ndvi: plot.satellite.ndvi,
      ndmi: plot.satellite.ndmi,
      evi: plot.satellite.evi ?? 0,
      status: unifiedStatus(plot.satellite.ndvi),
      isReal: false,
      hasData: true,
      satelliteDate: plot.satellite.lastImageDate,
    };
  }
  // Нет данных — статус "warning" по умолчанию (привлекает внимание),
  // но hasData=false означает что UI должен показать пустое состояние
  return {
    ndvi: null, ndmi: null, evi: null,
    status: 'warning', isReal: false, hasData: false,
  };
}

// =====================================================================
// DISTRICT-LEVEL AGGREGATES — derived из плотов района
// =====================================================================
export interface DistrictAggregates {
  avgNDVI: number | null;
  avgNDMI: number | null;
  avgEVI: number | null;
  status: Status;
  avgSensors: {
    air_temp: number;
    air_humidity: number;
    soil_moisture: number;
    soil_temp: number;
    soil_ec: number;
    soil_ph: number;
    soil_npk: { n: number; p: number; k: number };
  } | null;  // null если ни у одного плота нет sensors
  totalPlots: number;
  totalArea: number;
  statusCounts: { optimal: number; warning: number; critical: number };
  alertCount: number;
  alerts: Alert[];
  realDataRatio: number;
  /** Доля плотов где есть хоть какие-то ручные/датчик данные */
  sensorDataRatio: number;
}

export function aggregateDistrict(plots: Plot[]): DistrictAggregates {
  if (plots.length === 0) {
    return {
      avgNDVI: null, avgNDMI: null, avgEVI: null, status: 'optimal',
      avgSensors: null,
      totalPlots: 0, totalArea: 0,
      statusCounts: { optimal: 0, warning: 0, critical: 0 },
      alertCount: 0, alerts: [], realDataRatio: 0, sensorDataRatio: 0,
    };
  }
  
  let sumNDVI = 0, sumNDMI = 0, sumEVI = 0, sumArea = 0, realCount = 0;
  let satCount = 0;
  let sumAirTemp = 0, sumAirHum = 0, sumSoilMoist = 0, sumSoilTemp = 0;
  let sumSoilEC = 0, sumSoilPH = 0, sumN = 0, sumP = 0, sumK = 0;
  let sensorPlots = 0;
  const counts: Record<Status, number> = { optimal: 0, warning: 0, critical: 0 };
  const allAlerts: Alert[] = [];
  
  for (const plot of plots) {
    const m = derivePlotMetrics(plot);
    if (m.hasData && m.ndvi != null) {
      sumNDVI += m.ndvi;
      sumNDMI += m.ndmi ?? 0;
      sumEVI  += m.evi ?? 0;
      satCount++;
    }
    counts[m.status]++;
    if (m.isReal) realCount++;
    sumArea += plot.area_ha || 0;
    
    if (plot.sensors) {
      sensorPlots++;
      sumAirTemp   += plot.sensors.air_temp || 0;
      sumAirHum    += plot.sensors.air_humidity || 0;
      sumSoilMoist += plot.sensors.soil_moisture || 0;
      sumSoilTemp  += plot.sensors.soil_temp || 0;
      sumSoilEC    += plot.sensors.soil_ec || 0;
      sumSoilPH    += plot.sensors.soil_ph || 0;
      sumN += plot.sensors.soil_npk.n || 0;
      sumP += plot.sensors.soil_npk.p || 0;
      sumK += plot.sensors.soil_npk.k || 0;
    }
    
    // Авто-генерация алертов от реальных данных
    allAlerts.push(...generateAlertsForPlot(plot, m));
  }
  
  const n = plots.length;
  const avgNDVI = satCount > 0 ? sumNDVI / satCount : null;
  
  return {
    avgNDVI: avgNDVI != null ? Math.round(avgNDVI * 100) / 100 : null,
    avgNDMI: satCount > 0 ? Math.round((sumNDMI / satCount) * 100) / 100 : null,
    avgEVI:  satCount > 0 ? Math.round((sumEVI  / satCount) * 100) / 100 : null,
    status: avgNDVI != null ? unifiedStatus(avgNDVI) : 'warning',
    avgSensors: sensorPlots > 0 ? {
      air_temp:     Math.round((sumAirTemp   / sensorPlots) * 10) / 10,
      air_humidity: Math.round( sumAirHum    / sensorPlots),
      soil_moisture:Math.round( sumSoilMoist / sensorPlots),
      soil_temp:    Math.round((sumSoilTemp  / sensorPlots) * 10) / 10,
      soil_ec:      Math.round((sumSoilEC    / sensorPlots) * 100) / 100,
      soil_ph:      Math.round((sumSoilPH    / sensorPlots) * 10) / 10,
      soil_npk: {
        n: Math.round(sumN / sensorPlots),
        p: Math.round(sumP / sensorPlots),
        k: Math.round(sumK / sensorPlots),
      },
    } : null,
    totalPlots: n,
    totalArea: Math.round(sumArea * 10) / 10,
    statusCounts: counts,
    alertCount: allAlerts.length,
    alerts: allAlerts,
    realDataRatio: realCount / n,
    sensorDataRatio: sensorPlots / n,
  };
}

// =====================================================================
// REGION-LEVEL AGGREGATES — derived из районов и их земель
// =====================================================================
export interface RegionAggregates {
  avgNDVI: number | null;
  status: Status;
  totalDistricts: number;
  totalPlots: number;
  totalArea: number;
  totalFarmers: number;
  statusCounts: { optimal: number; warning: number; critical: number };
  alertCount: number;
  realDataRatio: number;
  sensorDataRatio: number;
  /** Прогноз урожая в тоннах (Σ по всем плотам) */
  totalForecast_t: number;
  /** Сэкономленная вода (м³) — derived из активити (irrigation) и benchmark */
  waterSaved_m3: number;
}

export function aggregateRegion(plots: Plot[], farmers: number, districts: number): RegionAggregates {
  if (plots.length === 0) {
    return {
      avgNDVI: null, status: 'optimal',
      totalDistricts: districts, totalPlots: 0, totalArea: 0, totalFarmers: farmers,
      statusCounts: { optimal: 0, warning: 0, critical: 0 },
      alertCount: 0, realDataRatio: 0, sensorDataRatio: 0,
      totalForecast_t: 0, waterSaved_m3: 0,
    };
  }
  const agg = aggregateDistrict(plots);
  const farmerAgg = aggregateFarmer(plots);
  return {
    avgNDVI: agg.avgNDVI,
    status: agg.status,
    totalDistricts: districts,
    totalPlots: agg.totalPlots,
    totalArea: agg.totalArea,
    totalFarmers: farmers,
    statusCounts: agg.statusCounts,
    alertCount: agg.alertCount,
    realDataRatio: agg.realDataRatio,
    sensorDataRatio: agg.sensorDataRatio,
    totalForecast_t: farmerAgg.totalForecast,
    waterSaved_m3: farmerAgg.waterSaved_m3,
  };
}

// =====================================================================
// FARMER-LEVEL AGGREGATES — для одного фермера в конкретном районе
// =====================================================================
export interface FarmerAggregates {
  avgNDVI: number | null;
  status: Status;
  plotCount: number;
  totalArea: number;
  totalForecast: number;     // прогноз урожая в тоннах
  alertCount: number;
  realDataRatio: number;
  /** Сэкономленная вода (м³) — оценка от irrigation активити */
  waterSaved_m3: number;
}

export function aggregateFarmer(plots: Plot[]): FarmerAggregates {
  if (plots.length === 0) {
    return { avgNDVI: null, status: 'optimal', plotCount: 0, totalArea: 0, totalForecast: 0, alertCount: 0, realDataRatio: 0, waterSaved_m3: 0 };
  }
  let sumNDVI = 0, satCount = 0, sumArea = 0, sumForecast = 0, alertCount = 0, realCount = 0;
  let waterSaved = 0;
  for (const plot of plots) {
    const m = derivePlotMetrics(plot);
    if (m.hasData && m.ndvi != null) {
      sumNDVI += m.ndvi;
      satCount++;
    }
    if (m.isReal) realCount++;
    sumArea += plot.area_ha || 0;
    
    // Прогноз: NDVI × baseYield ИЛИ план фермера, если задан
    if (m.hasData && m.ndvi != null) {
      const factor = Math.max(0.2, Math.min(1.3, m.ndvi / 0.7));
      // если есть план — используем как baseline, иначе нужно знать base из agroParams
      // здесь используем простую формулу с плотом данных, без import цикла:
      const baseYield = plot.target_yield_centners_per_ha ?? defaultYieldByCrop(plot.crop);
      const yieldCenters = baseYield * factor;
      sumForecast += yieldCenters * (plot.area_ha || 0) / 10;
    }
    
    alertCount += generateAlertsForPlot(plot, m).length;
    
    // Считаем сэкономленную воду от actually irrigated vs naive expected
    waterSaved += estimateWaterSavingsForPlot(plot);
  }
  const avgNDVI = satCount > 0 ? sumNDVI / satCount : null;
  return {
    avgNDVI: avgNDVI != null ? Math.round(avgNDVI * 100) / 100 : null,
    status: avgNDVI != null ? unifiedStatus(avgNDVI) : 'warning',
    plotCount: plots.length,
    totalArea: Math.round(sumArea * 10) / 10,
    totalForecast: Math.round(sumForecast * 10) / 10,
    alertCount,
    realDataRatio: realCount / plots.length,
    waterSaved_m3: Math.round(waterSaved),
  };
}

// Минимальная локальная копия baseYield (избегаем cyclic import).
// Источник истины — config/agroParams.ts.
function defaultYieldByCrop(crop: Plot['crop']): number {
  const fallback: Record<Plot['crop'], number> = {
    cotton: 35, wheat: 50, tomato: 400, corn: 80, rice: 60,
  };
  return fallback[crop];
}

// Оценка сэкономленной воды: сравниваем фактический расход (irrigation activities)
// с типичным ожидаемым расходом по культуре. Положительное число = экономия.
// Экспортируется, чтобы agroAnalytics.aggregateAgroAnalytics считал тот же м³,
// что и farmer/region-агрегаты (единый источник истины по экономии воды).
export function estimateWaterSavingsForPlot(plot: Plot): number {
  if (!plot.activityLog || plot.activityLog.length === 0) return 0;
  // Найдём дату посева, чтобы знать длительность сезона
  const sowing = plot.activityLog.find(a => a.type === 'sowing');
  const sowingDate = sowing ? new Date(sowing.date) : new Date(Date.now() - 90 * 86400000);
  const days = Math.max(1, Math.round((Date.now() - sowingDate.getTime()) / 86400000));
  
  const TYPICAL_MM_PER_DAY: Record<Plot['crop'], number> = {
    cotton: 5.5, wheat: 3.8, tomato: 5.0, corn: 5.0, rice: 8.0,
  };
  const expectedMM = TYPICAL_MM_PER_DAY[plot.crop] * days;
  // 1 мм * 1 га = 10 м³
  const expected_m3 = expectedMM * (plot.area_ha || 0) * 10;
  
  let actual_m3 = 0;
  for (const a of plot.activityLog) {
    if (a.type !== 'irrigation' || new Date(a.date) < sowingDate) continue;
    const m3 = a.data?.volume_m3 ?? (a.data?.volume_m3_per_ha ? a.data.volume_m3_per_ha * (plot.area_ha || 0) : 0);
    actual_m3 += m3;
  }
  return Math.max(0, expected_m3 - actual_m3);
}
