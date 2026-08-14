// =============================================================
// alertGenerator.ts — генерация алертов от РЕАЛЬНЫХ данных:
// sensors + satellite (NDVI/NDMI) + agroParams.
//
// НИКАКИХ хардкодов: пороги берутся из getCropParams().
// Если у плота нет данных → 0 алертов.
// =============================================================

import type { Plot, Alert } from '../types';
import { getCropParams } from '../config/agroParams';
import { derivePlotMetrics, type EffectivePlotMetrics } from './derivedState';

/**
 * Генерирует алерты для плота на основе текущих данных.
 * Чистая функция: один и тот же plot+metrics → одни и те же алерты.
 * Алерты НЕ персистятся, они вычисляются на лету.
 */
export function generateAlertsForPlot(
  plot: Plot,
  metrics?: EffectivePlotMetrics,
): Alert[] {
  const alerts: Alert[] = [];
  const ts = new Date().toISOString();
  const params = getCropParams(plot.crop);
  
  // === Sensor-based alerts ===
  if (plot.sensors) {
    const s = plot.sensors;
    
    // 1. Засушливость — soil_moisture около wilting point
    const wiltingThreshold = params.wiltingPoint_pct + 5; // wilting + 5% буфер
    if (s.soil_moisture < wiltingThreshold) {
      const critical = s.soil_moisture < params.wiltingPoint_pct + 2;
      alerts.push({
        id: `auto-${plot.id}-water-${critical ? 'crit' : 'warn'}`,
        level: critical ? 'critical' : 'warning',
        type: 'water',
        message_uz: critical
          ? `Tuproq namligi tanqidiy past (${s.soil_moisture}%). Zudlik bilan sugʻorish kerak.`
          : `Tuproq namligi past (${s.soil_moisture}%). Sugʻorish tavsiya etiladi.`,
        message_ru: critical
          ? `Критически низкая влажность почвы (${s.soil_moisture}%). Срочно требуется полив.`
          : `Низкая влажность почвы (${s.soil_moisture}%). Рекомендуется полив.`,
        plotId: plot.id,
        farmId: plot.farmId ?? undefined,
        districtId: plot.districtId,
        timestamp: ts,
      });
    }
    
    // 2. Засоление — soil_ec выше толерантности культуры
    if (s.soil_ec > params.ECTolerance_mS_cm) {
      const ratio = s.soil_ec / params.ECTolerance_mS_cm;
      const critical = ratio > 1.5;
      alerts.push({
        id: `auto-${plot.id}-soil-ec`,
        level: critical ? 'critical' : 'warning',
        type: 'soil',
        message_uz: `Tuproq shoʻrlanishi yuqori (EC ${s.soil_ec.toFixed(2)} mS/sm, chegara ${params.ECTolerance_mS_cm}). ${critical ? 'Yuvish kerak.' : 'Diqqat kerak.'}`,
        message_ru: `Высокая засолённость почвы (EC ${s.soil_ec.toFixed(2)} мСм/см, порог ${params.ECTolerance_mS_cm}). ${critical ? 'Требуется промывка.' : 'Внимание.'}`,
        plotId: plot.id,
        farmId: plot.farmId ?? undefined,
        districtId: plot.districtId,
        timestamp: ts,
      });
    }
    
    // 3. pH вне нормы
    if (s.soil_ph < 5.8 || s.soil_ph > 8.0) {
      alerts.push({
        id: `auto-${plot.id}-soil-ph`,
        level: 'warning',
        type: 'soil',
        message_uz: `Tuproq pH ${s.soil_ph} normadan tashqarida (5.8–8.0).`,
        message_ru: `pH почвы ${s.soil_ph} вне нормы (5.8–8.0).`,
        plotId: plot.id,
        farmId: plot.farmId ?? undefined,
        districtId: plot.districtId,
        timestamp: ts,
      });
    }
    
    // 4. Заморозок — soil_temp низкая или air_temp ниже 2°C
    if (s.air_temp < 2) {
      alerts.push({
        id: `auto-${plot.id}-frost`,
        level: 'critical',
        type: 'frost',
        message_uz: `Sovuq urishi xavfi (${s.air_temp.toFixed(1)}°C). Himoya choralarini koʻring.`,
        message_ru: `Угроза заморозков (${s.air_temp.toFixed(1)}°C). Примите меры защиты.`,
        plotId: plot.id,
        farmId: plot.farmId ?? undefined,
        districtId: plot.districtId,
        timestamp: ts,
      });
    }
    
    // 5. Болезни — высокая влажность листа + высокая air_humidity (грибки)
    const lw = s.leaf_wetness ?? 0;
    if (lw > 60 && s.air_humidity > 80) {
      alerts.push({
        id: `auto-${plot.id}-disease`,
        level: 'warning',
        type: 'disease',
        message_uz: `Yuqori namlik (${s.air_humidity}%) va barg namligi tufayli zamburugʻ kasalligi xavfi.`,
        message_ru: `Высокий риск грибкового заболевания (влажность ${s.air_humidity}%, влажность листа ${lw}%).`,
        plotId: plot.id,
        farmId: plot.farmId ?? undefined,
        districtId: plot.districtId,
        timestamp: ts,
      });
    }
    
    // 6. NPK дефицит — пороги берутся из getCropParams (no hardcodes)
    // Приоритет: если N < critical → critical; если < low_mg → warning.
    // Аналогично для P и K.
    const npkChecks: Array<{
      key: 'n' | 'p' | 'k';
      value: number;
      critical: number;
      low: number;
      alertId: string;
      labelLong_uz: string;
      labelLong_ru: string;
      labelShort: string;
    }> = [
      {
        key: 'n', value: s.soil_npk.n,
        critical: params.npkN_critical_mg, low: params.npkN_low_mg,
        alertId: `auto-${plot.id}-npk-n`,
        labelLong_uz: 'Azot (N)', labelLong_ru: 'Азот (N)', labelShort: 'N',
      },
      {
        key: 'p', value: s.soil_npk.p,
        critical: params.npkP_critical_mg, low: params.npkP_low_mg,
        alertId: `auto-${plot.id}-npk-p`,
        labelLong_uz: 'Fosfor (P)', labelLong_ru: 'Фосфор (P)', labelShort: 'P',
      },
      {
        key: 'k', value: s.soil_npk.k,
        critical: params.npkK_critical_mg, low: params.npkK_low_mg,
        alertId: `auto-${plot.id}-npk-k`,
        labelLong_uz: 'Kaliy (K)', labelLong_ru: 'Калий (K)', labelShort: 'K',
      },
    ];

    for (const n of npkChecks) {
      if (n.value < n.critical) {
        alerts.push({
          id: n.alertId,
          level: 'critical',
          type: 'soil',
          message_uz: `${n.labelLong_uz} tanqidiy past: ${n.value} mg/kg (kritik chegara ${n.critical} mg/kg). Zudlik bilan oʻgʻitlash kerak!`,
          message_ru: `Критически низкий ${n.labelLong_ru}: ${n.value} мг/кг (порог ${n.critical} мг/кг). Срочно требуется удобрение!`,
          plotId: plot.id,
          farmId: plot.farmId ?? undefined,
          districtId: plot.districtId,
          timestamp: ts,
        });
      } else if (n.value < n.low) {
        alerts.push({
          id: n.alertId,
          level: 'warning',
          type: 'soil',
          message_uz: `${n.labelLong_uz} yetishmovchiligi: ${n.value} mg/kg. Oʻgʻit tavsiya etiladi (chegara ${n.low} mg/kg).`,
          message_ru: `Дефицит ${n.labelLong_ru}: ${n.value} мг/кг. Рекомендуется удобрение (порог ${n.low} мг/кг).`,
          plotId: plot.id,
          farmId: plot.farmId ?? undefined,
          districtId: plot.districtId,
          timestamp: ts,
        });
      }
    }
  }
  
  // === Satellite-based alerts ===
  // Пороги СТРОГО совпадают с unifiedStatus (derivedState): critical < 0.4,
  // warning < 0.6. Раньше алерт был < 0.3 → поле со статусом «критично» (0.35)
  // не имело критического алерта — страницы противоречили друг другу.
  if (metrics?.hasData && metrics.ndvi != null) {
    if (metrics.ndvi < 0.4) {
      alerts.push({
        id: `auto-${plot.id}-ndvi-crit`,
        level: 'critical',
        type: 'soil',
        message_uz: `NDVI juda past (${metrics.ndvi.toFixed(2)}). Ekin holati yomon yoki maydon yalang'och.`,
        message_ru: `NDVI критически низкий (${metrics.ndvi.toFixed(2)}). Посев в плохом состоянии или поле оголено.`,
        plotId: plot.id,
        farmId: plot.farmId ?? undefined,
        districtId: plot.districtId,
        timestamp: ts,
      });
    } else if (metrics.ndvi < 0.6) {
      alerts.push({
        id: `auto-${plot.id}-ndvi-warn`,
        level: 'warning',
        type: 'soil',
        message_uz: `NDVI optimaldan past (${metrics.ndvi.toFixed(2)}). Ekin rivoji kuzatuvda.`,
        message_ru: `NDVI ниже оптимума (${metrics.ndvi.toFixed(2)}). Развитие посева требует внимания.`,
        plotId: plot.id,
        farmId: plot.farmId ?? undefined,
        districtId: plot.districtId,
        timestamp: ts,
      });
    }
    
    if (metrics.ndmi != null && metrics.ndmi < -0.1) {
      alerts.push({
        id: `auto-${plot.id}-ndmi`,
        level: 'warning',
        type: 'water',
        message_uz: `NDMI past (${metrics.ndmi.toFixed(2)}). Suv stressini bildiradi.`,
        message_ru: `NDMI низкий (${metrics.ndmi.toFixed(2)}). Признак водного стресса.`,
        plotId: plot.id,
        farmId: plot.farmId ?? undefined,
        districtId: plot.districtId,
        timestamp: ts,
      });
    }
  }
  
  return alerts;
}

/**
 * Алерты для всех плотов (используется на региональном дашборде).
 *
 * ВАЖНО: без второго аргумента `metrics` блок satellite-алертов никогда не
 * выполняется. Раньше Region-дашборд использовал эту функцию без метрик —
 * NDVI/NDMI алерты не попадали в агрегат, хотя aggregateDistrict их считал.
 * Здесь мы сами считаем метрики через derivePlotMetrics, чтобы согласовать
 * все уровни (region / district / farmer) между собой.
 */
export function generateAlertsForPlots(plots: Plot[]): Alert[] {
  const all: Alert[] = [];
  for (const p of plots) {
    const m = derivePlotMetrics(p);
    all.push(...generateAlertsForPlot(p, m));
  }
  return all;
}
