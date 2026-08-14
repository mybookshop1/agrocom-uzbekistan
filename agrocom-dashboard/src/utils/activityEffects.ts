// =============================================================
// activityEffects.ts — расчёт побочных эффектов мероприятий
// дневника на состояние сенсоров поля.
//
// Когда фермер регистрирует мероприятие, мы не просто пишем запись,
// но и обновляем измеримые показатели поля (sensors), чтобы аналитика
// (useAgroAnalytics) сразу пересчитала свои значения.
//
// ВАЖНО: ai_insights удалены — все рекомендации/прогнозы теперь
// derived через useAgroAnalytics, не хранятся в Plot.
// Все агроконстанты (root depth, FC, wilting и т.п.) берутся
// из настраиваемых agroParams.
// Если plot.sensors = null — мероприятие записывается, но эффекты не применяются.
// =============================================================

import type { Plot, ActivityLog, SensorData, NPK, AlertLevel, AlertType } from '../types';
import { getCropParams } from '../config/agroParams';

/**
 * Быстрый расчёт запаса воды в днях на основе текущей влажности.
 * Используется ТОЛЬКО для авто-описания изменения (changes[]),
 * настоящий water_reserve_days считается в useAgroAnalytics через FAO ET₀.
 */
function quickWaterReserveDays(moisturePercent: number, crop: Plot['crop']): number {
  const p = getCropParams(crop);
  const moistureMm = (moisturePercent / 100) * p.rootDepth_mm;
  const wiltingMm  = (p.wiltingPoint_pct / 100) * p.rootDepth_mm;
  const availableMm = Math.max(0, moistureMm - wiltingMm);
  const days = availableMm / p.typicalDailyConsumption_mm;
  return Math.max(0, Math.min(30, Math.round(days)));
}

// =============================================================
export interface ApplyResult {
  updatedPlot: Plot;
  autoDescription_uz: string;
  autoDescription_ru: string;
  changes: { label_uz: string; label_ru: string; sign: 'positive' | 'negative' | 'neutral' }[];
  affectedKeys: string[];
}

export function plotFieldKey(plotId: string, field: string): string {
  return `plot.${plotId}.${field}`;
}

export function applyActivityEffects(plot: Plot, activity: Omit<ActivityLog, 'id'>): ApplyResult {
  const data = activity.data || {};
  const changes: ApplyResult['changes'] = [];
  let autoDescription_uz = '';
  let autoDescription_ru = '';
  
  // Если у плота нет показаний датчиков — мероприятие просто записывается
  // без изменения sensors (нечего обновлять).
  const hasSensors = plot.sensors !== null;
  let newSensors: SensorData | null = hasSensors
    ? { ...plot.sensors!, soil_npk: { ...plot.sensors!.soil_npk }, lastUpdated: new Date().toISOString() }
    : null;
  
  switch (activity.type) {
    case 'irrigation': {
      const m3 = data.volume_m3 ?? (data.volume_m3_per_ha ? data.volume_m3_per_ha * plot.area_ha : 0);
      const m3perHa = data.volume_m3_per_ha ?? (m3 > 0 ? m3 / plot.area_ha : 0);
      
      if (m3perHa > 0 && newSensors && plot.sensors) {
        const params = getCropParams(plot.crop);
        // 1 м³/га = 0.1 мм водяного слоя (т.к. 1 га = 10 000 м²)
        const mmAdded = m3perHa / 10;
        const moisturePctIncrease = (mmAdded / params.rootDepth_mm) * 100;
        const newMoist = Math.min(params.fieldCapacity_pct + 2, plot.sensors.soil_moisture + moisturePctIncrease);
        const actualDelta = newMoist - plot.sensors.soil_moisture;
        
        newSensors.soil_moisture = round1(newMoist);
        newSensors.soil_temp = round1(plot.sensors.soil_temp - 0.5);
        
        const oldDays = quickWaterReserveDays(plot.sensors.soil_moisture, plot.crop);
        const newDays = quickWaterReserveDays(newSensors.soil_moisture, plot.crop);
        const daysDelta = newDays - oldDays;
        
        if (actualDelta > 0.5) {
          changes.push({
            label_uz: `Tuproq namligi +${actualDelta.toFixed(1)}%`,
            label_ru: `Влажность почвы +${actualDelta.toFixed(1)}%`,
            sign: 'positive',
          });
        }
        if (daysDelta > 0) {
          changes.push({
            label_uz: `Suv zaxirasi: +${daysDelta} kun (jami ${newDays} kun)`,
            label_ru: `Запас воды: +${daysDelta} дн. (всего ${newDays} дн.)`,
            sign: 'positive',
          });
        }
      }
      
      const methodLabel_uz = data.irrigation_method
        ? ({ drip: 'tomchilatib', sprinkler: 'yomgʻirlatkich', flood: 'oqim', manual: 'qoʻlda' }[data.irrigation_method])
        : '';
      const methodLabel_ru = data.irrigation_method
        ? ({ drip: 'капельный', sprinkler: 'дождевание', flood: 'затопление', manual: 'ручной' }[data.irrigation_method])
        : '';
      
      autoDescription_uz = `Sugʻorish${methodLabel_uz ? ' (' + methodLabel_uz + ')' : ''}: ${m3.toLocaleString()} m³ (${m3perHa.toFixed(0)} m³/ga)`;
      autoDescription_ru = `Полив${methodLabel_ru ? ' (' + methodLabel_ru + ')' : ''}: ${m3.toLocaleString()} м³ (${m3perHa.toFixed(0)} м³/га)`;
      break;
    }
    
    case 'fertilization': {
      const kg = data.fertilizer_amount_kg ?? (data.fertilizer_amount_kg_per_ha ? data.fertilizer_amount_kg_per_ha * plot.area_ha : 0);
      const kgPerHa = data.fertilizer_amount_kg_per_ha ?? (kg > 0 ? kg / plot.area_ha : 0);
      const npkPct = data.fertilizer_npk_percent;
      
      if (kgPerHa > 0 && newSensors && plot.sensors) {
        // Эффект на NPK почвы (мг/кг): упрощённая модель
        const factor = 0.5;
        const dN = npkPct ? Math.round(kgPerHa * (npkPct.n / 100) * factor) : Math.round(kgPerHa * 0.05);
        const dP = npkPct ? Math.round(kgPerHa * (npkPct.p / 100) * factor) : Math.round(kgPerHa * 0.025);
        const dK = npkPct ? Math.round(kgPerHa * (npkPct.k / 100) * factor) : Math.round(kgPerHa * 0.04);
        
        const npk: NPK = {
          n: Math.min(200, plot.sensors.soil_npk.n + dN),
          p: Math.min(120, plot.sensors.soil_npk.p + dP),
          k: Math.min(300, plot.sensors.soil_npk.k + dK),
        };
        newSensors.soil_npk = npk;
        newSensors.soil_ec = round2(Math.min(3.5, plot.sensors.soil_ec + (kgPerHa * 0.0008)));
        
        if (dN > 0) changes.push({ label_uz: `Azot (N): +${dN}`, label_ru: `Азот (N): +${dN}`, sign: 'positive' });
        if (dP > 0) changes.push({ label_uz: `Fosfor (P): +${dP}`, label_ru: `Фосфор (P): +${dP}`, sign: 'positive' });
        if (dK > 0) changes.push({ label_uz: `Kaliy (K): +${dK}`, label_ru: `Калий (K): +${dK}`, sign: 'positive' });
      }
      
      const fname = data.fertilizer_type || (npkPct ? `NPK ${npkPct.n}-${npkPct.p}-${npkPct.k}` : 'oʻgʻit');
      autoDescription_uz = `Oʻgʻitlash: ${fname} — ${kg} kg (${kgPerHa.toFixed(0)} kg/ga)`;
      autoDescription_ru = `Удобрение: ${fname} — ${kg} кг (${kgPerHa.toFixed(0)} кг/га)`;
      break;
    }
    
    case 'pest_control': {
      changes.push({
        label_uz: 'Zararkunanda xavfi yoʻq qilindi',
        label_ru: 'Угроза вредителей нейтрализована',
        sign: 'positive',
      });
      const target = data.target_uz || data.target_ru;
      const chem = data.chemical_name ?? '';
      const amount = data.chemical_amount_l ?? 0;
      autoDescription_uz = `Zararkunandaga qarshi kurash${data.target_uz ? ' (' + data.target_uz + ')' : target ? ' (' + target + ')' : ''}: ${chem}${amount ? ' — ' + amount + ' l' : ''}`;
      autoDescription_ru = `Борьба с вредителями${data.target_ru ? ' (' + data.target_ru + ')' : target ? ' (' + target + ')' : ''}: ${chem}${amount ? ' — ' + amount + ' л' : ''}`;
      break;
    }
    
    case 'disease_treatment': {
      changes.push({
        label_uz: 'Kasallik xavfi: past',
        label_ru: 'Риск заболевания: низкий',
        sign: 'positive',
      });
      if (newSensors && plot.sensors) {
        newSensors.leaf_wetness = Math.max(0, (plot.sensors.leaf_wetness ?? 30) - 15);
      }
      const target = data.target_uz || data.target_ru;
      const chem = data.chemical_name ?? '';
      const amount = data.chemical_amount_l ?? 0;
      autoDescription_uz = `Kasallikka qarshi davolash${data.target_uz ? ' (' + data.target_uz + ')' : target ? ' (' + target + ')' : ''}: ${chem}${amount ? ' — ' + amount + ' l' : ''}`;
      autoDescription_ru = `Лечение заболевания${data.target_ru ? ' (' + data.target_ru + ')' : target ? ' (' + target + ')' : ''}: ${chem}${amount ? ' — ' + amount + ' л' : ''}`;
      break;
    }
    
    case 'spraying': {
      const chem = data.chemical_name ?? '';
      const amount = data.chemical_amount_l ?? 0;
      autoDescription_uz = `Dori purkash: ${chem}${amount ? ' — ' + amount + ' l' : ''}`;
      autoDescription_ru = `Опрыскивание: ${chem}${amount ? ' — ' + amount + ' л' : ''}`;
      break;
    }
    
    case 'sowing': {
      const variety = data.seed_variety || '';
      const density = data.sowing_density_kg_per_ha ?? 0;
      autoDescription_uz = `Ekish: ${variety || 'asosiy nav'}${density ? ' — ' + density + ' kg/ga' : ''}`;
      autoDescription_ru = `Посев: ${variety || 'основной сорт'}${density ? ' — ' + density + ' кг/га' : ''}`;
      changes.push({ label_uz: 'Yangi mavsum boshlandi', label_ru: 'Начат новый сезон', sign: 'neutral' });
      break;
    }
    
    case 'tillage': {
      if (newSensors && plot.sensors) {
        newSensors.soil_moisture = round1(Math.max(plot.sensors.soil_moisture - 2, getCropParams(plot.crop).wiltingPoint_pct + 1));
      }
      changes.push({ label_uz: 'Tuproq yumshatilgan', label_ru: 'Почва разрыхлена', sign: 'positive' });
      autoDescription_uz = 'Tuproqqa ishlov berish / begona oʻtlardan tozalash';
      autoDescription_ru = 'Обработка почвы / прополка';
      break;
    }
    
    case 'harvest': {
      const cents = data.harvested_centners ?? (data.harvested_centners_per_ha ? data.harvested_centners_per_ha * plot.area_ha : 0);
      const centsPerHa = data.harvested_centners_per_ha ?? (cents > 0 ? cents / plot.area_ha : 0);
      autoDescription_uz = `Yigʻim-terim: ${cents} ts (${centsPerHa.toFixed(1)} ts/ga)`;
      autoDescription_ru = `Сбор урожая: ${cents} ц (${centsPerHa.toFixed(1)} ц/га)`;
      
      if (centsPerHa > 0) {
        changes.push({
          label_uz: `Hosildorlik tasdiqlandi: ${centsPerHa.toFixed(1)} ts/ga`,
          label_ru: `Подтверждён урожай: ${centsPerHa.toFixed(1)} ц/га`,
          sign: 'positive',
        });
      }
      break;
    }
    
    case 'other':
    default: {
      autoDescription_uz = data.notes || 'Boshqa tadbir';
      autoDescription_ru = data.notes || 'Прочее мероприятие';
      break;
    }
  }
  
  // === Какие поля изменились (для UI подсветки) ===
  const affectedKeys: string[] = [];
  if (newSensors && plot.sensors) {
    const sensorFields: Array<keyof SensorData> = [
      'soil_moisture', 'soil_temp', 'soil_ec', 'soil_ph',
      'air_temp', 'air_humidity', 'leaf_wetness',
    ];
    for (const f of sensorFields) {
      const oldVal = plot.sensors[f];
      const newVal = newSensors[f];
      if (typeof oldVal === 'number' && typeof newVal === 'number' && Math.abs(oldVal - newVal) > 0.01) {
        affectedKeys.push(plotFieldKey(plot.id, `sensors.${f}`));
      }
    }
    if (plot.sensors.soil_npk.n !== newSensors.soil_npk.n) affectedKeys.push(plotFieldKey(plot.id, 'sensors.npk.n'));
    if (plot.sensors.soil_npk.p !== newSensors.soil_npk.p) affectedKeys.push(plotFieldKey(plot.id, 'sensors.npk.p'));
    if (plot.sensors.soil_npk.k !== newSensors.soil_npk.k) affectedKeys.push(plotFieldKey(plot.id, 'sensors.npk.k'));
  }
  
  return {
    updatedPlot: {
      ...plot,
      sensors: newSensors,
    },
    autoDescription_uz,
    autoDescription_ru,
    changes,
    affectedKeys,
  };
}

// Маппинг цвета и иконки активности — для UI (одно место истины)
export const ACTIVITY_META: Record<ActivityLog['type'], {
  emoji: string;
  colorBg: string;
  colorText: string;
  colorBorder: string;
  colorDot: string;
  alertType: AlertType;
  alertLevel: AlertLevel;
}> = {
  sowing:            { emoji: '🌱', colorBg: 'bg-emerald-500/10', colorText: 'text-emerald-400', colorBorder: 'border-emerald-500/30', colorDot: 'bg-emerald-400', alertType: 'soil',    alertLevel: 'info' },
  irrigation:        { emoji: '💧', colorBg: 'bg-blue-500/10',    colorText: 'text-blue-400',    colorBorder: 'border-blue-500/30',    colorDot: 'bg-blue-400',    alertType: 'water',   alertLevel: 'info' },
  fertilization:     { emoji: '🧪', colorBg: 'bg-amber-500/10',   colorText: 'text-amber-400',   colorBorder: 'border-amber-500/30',   colorDot: 'bg-amber-400',   alertType: 'soil',    alertLevel: 'info' },
  pest_control:      { emoji: '🐛', colorBg: 'bg-orange-500/10',  colorText: 'text-orange-400',  colorBorder: 'border-orange-500/30',  colorDot: 'bg-orange-400',  alertType: 'pest',    alertLevel: 'info' },
  disease_treatment: { emoji: '🍂', colorBg: 'bg-rose-500/10',    colorText: 'text-rose-400',    colorBorder: 'border-rose-500/30',    colorDot: 'bg-rose-400',    alertType: 'disease', alertLevel: 'info' },
  spraying:          { emoji: '🌫️', colorBg: 'bg-purple-500/10',  colorText: 'text-purple-400',  colorBorder: 'border-purple-500/30',  colorDot: 'bg-purple-400',  alertType: 'soil',    alertLevel: 'info' },
  tillage:           { emoji: '⛏️', colorBg: 'bg-stone-500/10',   colorText: 'text-stone-400',   colorBorder: 'border-stone-500/30',   colorDot: 'bg-stone-400',   alertType: 'soil',    alertLevel: 'info' },
  harvest:           { emoji: '🌾', colorBg: 'bg-yellow-500/10',  colorText: 'text-yellow-400',  colorBorder: 'border-yellow-500/30',  colorDot: 'bg-yellow-400',  alertType: 'soil',    alertLevel: 'info' },
  other:             { emoji: '📋', colorBg: 'bg-slate-500/10',   colorText: 'text-slate-400',   colorBorder: 'border-slate-500/30',   colorDot: 'bg-slate-400',   alertType: 'soil',    alertLevel: 'info' },
};

function round1(n: number): number { return Math.round(n * 10) / 10; }
function round2(n: number): number { return Math.round(n * 100) / 100; }
