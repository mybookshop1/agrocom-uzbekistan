// =============================================================
// AGRO ANALYTICS — движок агро-аналитики
//
// Содержит все формулы и расчёты, необходимые для функций фазы 1-3
// концепции платформы. Все функции — чистые (pure), не зависят от
// React или DOM, могут применяться на любом уровне (поле/ферма/район).
//
// Каждая формула возвращает не только число, но и:
//   - level: 'safe' | 'warning' | 'critical'
//   - message: человекочитаемая интерпретация
//   - action: конкретное действие для пользователя
//   - confidence: достоверность (для UI индикации)
// =============================================================

import type { CropType, SensorData, Plot, WeatherDay } from '../types';
import { getCropParams, getAgroParam } from '../config/agroParams';
import { estimateWaterSavingsForPlot } from './derivedState';

export type RiskLevel = 'safe' | 'warning' | 'critical';

// =====================================================================
// 1. FROST PROTECTION — точка росы и риск заморозка
// =====================================================================
export interface FrostAnalysis {
  /** Точка росы прямо сейчас (°C) */
  dewPoint: number;
  /** Минимальная температура из прогноза на ночь (°C) */
  forecastMinTemp: number;
  /** Часов до критического момента (если есть риск) */
  hoursUntilFrost: number | null;
  /** Дата ночи с риском (или null) */
  riskDate: string | null;
  /** Уровень риска */
  level: RiskLevel;
  /** Действие */
  recommendation_uz: string;
  recommendation_ru: string;
}

/** Точка росы по формуле Magnus-Tetens (точная для T -45..+60°C) */
export function calculateDewPoint(airTemp: number, humidity: number): number {
  const a = 17.625;
  const b = 243.04;
  const rh = Math.max(1, Math.min(100, humidity));
  const alpha = Math.log(rh / 100) + (a * airTemp) / (b + airTemp);
  return (b * alpha) / (a - alpha);
}

/**
 * Анализирует риск заморозка для поля.
 * Использует датчик (текущая температура+влажность) и 14-дневный прогноз.
 */
export function analyzeFrostRisk(
  sensors: SensorData,
  forecast: WeatherDay[],
): FrostAnalysis {
  const dewPoint = calculateDewPoint(sensors.air_temp, sensors.air_humidity);
  
  // Ищем ближайшую ночь с угрозой (до +3°C — уже опасно для всходов)
  let riskDate: string | null = null;
  let forecastMinTemp = sensors.air_temp;
  let hoursUntilFrost: number | null = null;
  let level: RiskLevel = 'safe';
  
  for (let i = 0; i < Math.min(forecast.length, 7); i++) {
    const day = forecast[i];
    if (day.temp_min < forecastMinTemp) forecastMinTemp = day.temp_min;
    
    // Критично: < 0°C; Внимание: < +3°C; Опасно если точка росы тоже низкая
    if (day.temp_min < 0 || (day.temp_min < 3 && dewPoint < 2)) {
      const candidateLevel: RiskLevel = day.temp_min < -2 ? 'critical' : 'warning';
      if (riskDate === null) {
        riskDate = day.date;
        level = candidateLevel;
        hoursUntilFrost = Math.round(((new Date(day.date).getTime() - Date.now()) / (1000 * 60 * 60)) + 3); // +3ч до 03:00
      } else if (candidateLevel === 'critical' && level !== 'critical') {
        level = 'critical';
      }
    }
  }
  
  let recommendation_uz = 'Ayoz xavfi yoʻq.';
  let recommendation_ru = 'Угрозы заморозка нет.';
  
  if (level === 'warning') {
    recommendation_uz = `${riskDate} kechasi yengil ayoz mumkin. Ekinlarni tekshiring.`;
    recommendation_ru = `В ночь на ${formatDateRu(riskDate!)} возможен лёгкий заморозок. Проверьте посевы.`;
  } else if (level === 'critical') {
    recommendation_uz = `OGOHLANTIRISH! ${riskDate} kechasi kuchli ayoz (${forecastMinTemp.toFixed(1)}°C). Yomgʻirlatkichlarni tayyorlang yoki yopqichlardan foydalaning.`;
    recommendation_ru = `ВНИМАНИЕ! В ночь на ${formatDateRu(riskDate!)} сильный заморозок (${forecastMinTemp.toFixed(1)}°C). Подготовьте дождеватели или укрывные материалы.`;
  }
  
  return {
    dewPoint: roundTo(dewPoint, 1),
    forecastMinTemp: roundTo(forecastMinTemp, 1),
    hoursUntilFrost,
    riskDate,
    level,
    recommendation_uz,
    recommendation_ru,
  };
}

// =====================================================================
// 2. SMART IRRIGATION — расчёт запаса воды и нормы полива
// =====================================================================
export interface IrrigationAnalysis {
  /** Запас воды в днях (на основе текущей влажности и ET₀) */
  daysRemaining: number;
  /** Дата следующего полива */
  nextIrrigationDate: string;
  /** Норма полива, м³/га */
  recommendedM3PerHa: number;
  /** Общий объём для всего поля, м³ */
  totalM3: number;
  /** Уровень срочности */
  level: RiskLevel;
  recommendation_uz: string;
  recommendation_ru: string;
}

/**
 * Получает параметры почвы для культуры из конфигурации (через getCropParams).
 * Используется во всех расчётах (полив, засоление, leaching).
 */
function soilParamsFor(crop: CropType): { wilting: number; fieldCap: number; rootDepth_mm: number } {
  const p = getCropParams(crop);
  return {
    wilting: p.wiltingPoint_pct,
    fieldCap: p.fieldCapacity_pct,
    rootDepth_mm: p.rootDepth_mm,
  };
}

/**
 * Расчёт запаса воды и нормы полива на основе:
 *  - текущей влажности почвы (датчик),
 *  - ET₀ из Open-Meteo (FAO-56),
 *  - прогноза осадков на 7 дней,
 *  - типа культуры.
 */
export function analyzeIrrigation(
  soilMoisturePercent: number,
  et0Daily_mm: number,
  precipForecast_mm: number[],   // прогноз осадков по дням
  crop: CropType,
  areaHa: number,
): IrrigationAnalysis {
  const params = soilParamsFor(crop);
  // Доступная вода в корневой зоне (мм водяного слоя)
  const moistureMM = (soilMoisturePercent / 100) * params.rootDepth_mm;
  const wiltingMM  = (params.wilting / 100) * params.rootDepth_mm;
  const fieldCapMM = (params.fieldCap / 100) * params.rootDepth_mm;
  
  let availableMM = Math.max(0, moistureMM - wiltingMM);
  
  // Эмулируем дни вперёд: каждый день потребляется ET₀, прибавляется precip
  let daysRemaining = 0;
  for (let i = 0; i < 14 && availableMM > 0; i++) {
    const consumed = et0Daily_mm * cropCoefficient(crop);
    const added = precipForecast_mm[i] ?? 0;
    availableMM = Math.max(0, availableMM + added - consumed);
    if (availableMM > 0) daysRemaining++;
    else break;
  }
  
  // Норма полива: восстановить влажность до field capacity
  const deficitMM = Math.max(0, fieldCapMM - moistureMM);
  const recommendedM3PerHa = Math.round(deficitMM * 10); // 1 мм/га = 10 м³/га
  const totalM3 = Math.round(recommendedM3PerHa * areaHa);
  
  let level: RiskLevel = 'safe';
  if (daysRemaining <= 1) level = 'critical';
  else if (daysRemaining <= 3) level = 'warning';
  
  const nextDate = new Date();
  nextDate.setDate(nextDate.getDate() + daysRemaining);
  const nextIrrigationDate = nextDate.toISOString().split('T')[0];
  
  let recommendation_uz = `Suv ${daysRemaining} kunga yetadi. Keyingi sugʻorish: ${nextIrrigationDate}, norma: ${recommendedM3PerHa} m³/ga.`;
  let recommendation_ru = `Воды хватит на ${daysRemaining} дн. Следующий полив: ${formatDateRu(nextIrrigationDate)}, норма: ${recommendedM3PerHa} м³/га.`;
  
  if (level === 'critical') {
    recommendation_uz = `ZUDLIK BILAN sugʻorish kerak! Norma: ${recommendedM3PerHa} m³/ga (${totalM3.toLocaleString()} m³ butun maydon uchun).`;
    recommendation_ru = `СРОЧНО полить! Норма: ${recommendedM3PerHa} м³/га (${totalM3.toLocaleString()} м³ на всё поле).`;
  } else if (level === 'warning') {
    recommendation_uz = `${daysRemaining} kun ichida sugʻorish kerak. Norma: ${recommendedM3PerHa} m³/ga.`;
    recommendation_ru = `Полив требуется в течение ${daysRemaining} дн. Норма: ${recommendedM3PerHa} м³/га.`;
  }
  
  return {
    daysRemaining,
    nextIrrigationDate,
    recommendedM3PerHa,
    totalM3,
    level,
    recommendation_uz,
    recommendation_ru,
  };
}

/** Коэффициент культуры Kc для FAO-56 (берётся из настраиваемых agroParams) */
function cropCoefficient(crop: CropType): number {
  return getAgroParam(crop, 'Kc');
}

// =====================================================================
// 3. VPD MODULE — Vapour Pressure Deficit
// =====================================================================
//
// VPD по-настоящему нужно интерпретировать по ДВУМ измерениям:
//   1. Дневное среднее VPD — сколько растение испытывает в среднем за день
//   2. Дневной пик VPD — насколько острый стресс в самые жаркие часы
//
// А пороги «оптимально / стресс / критично» зависят от КУЛЬТУРЫ.
// Универсальный «> 2.5 = критично» — это пороги для теплолюбивых
// овощей (помидор), которые ложно срабатывают для хлопка/пшеницы.
//
// Поэтому analyzeVPD теперь принимает crop и берёт пороги из agroParams.

export interface VpdAnalysis {
  /** Текущее значение (peak или single, в зависимости от того что передали) */
  vpd_kPa: number;
  /** Среднее за день (если передано) */
  vpd_daily_mean_kPa?: number;
  /** Максимум за день (если передано) */
  vpd_daily_max_kPa?: number;
  /** Час пика (0-23, если передан) */
  peakHour?: number;
  /** Уровень — рассчитан по дневному среднему (не по пику!) */
  level: RiskLevel;
  /** Тип риска для понимания иконки */
  riskType: 'fungal' | 'heat_stress' | 'optimal';
  message_uz: string;
  message_ru: string;
  /** Пороги, которые использовались (для отрисовки шкалы в UI) */
  thresholds: {
    optimalMin: number;
    optimalMax: number;
    stress: number;
    critical: number;
  };
}

/**
 * Расчёт VPD из температуры и влажности воздуха (если нет от Open-Meteo).
 * VPD = es * (1 - RH/100), где es — давление насыщения пара (kPa)
 */
export function calculateVPD(airTemp: number, humidity: number): number {
  const es = 0.6108 * Math.exp((17.27 * airTemp) / (airTemp + 237.3));
  return roundTo(es * (1 - humidity / 100), 2);
}

interface AnalyzeVpdInput {
  /** Текущее (моментальное) значение, kPa */
  vpd_kPa: number;
  crop: CropType;
  /** Опционально: среднее за день (если есть массив hourly) */
  vpd_daily_mean_kPa?: number;
  vpd_daily_max_kPa?: number;
  peakHour?: number;
}

/**
 * Интерпретация VPD для агрономии — учитывает культуру и предпочитает
 * дневное среднее (если оно передано) для классификации уровня.
 *
 * Логика:
 *   - Если dailyMean есть — классифицируем по нему (наиболее физиологически осмысленно)
 *   - Если нет — классифицируем по моментальному vpd_kPa
 *   - Пороги читаются из getCropParams(crop): vpdOptimalMin/Max, vpdStress, vpdCritical
 */
export function analyzeVPD(input: AnalyzeVpdInput | number, cropArg?: CropType): VpdAnalysis {
  // Backward compatibility: старые вызовы analyzeVPD(value) или analyzeVPD(value, crop)
  const params: AnalyzeVpdInput = typeof input === 'number'
    ? { vpd_kPa: input, crop: cropArg ?? 'cotton' }
    : input;
  
  const crop = params.crop;
  const cropParams = getCropParams(crop);
  const thresholds = {
    optimalMin: cropParams.vpdOptimalMin_kPa,
    optimalMax: cropParams.vpdOptimalMax_kPa,
    stress:     cropParams.vpdStress_kPa,
    critical:   cropParams.vpdCritical_kPa,
  };
  
  // Для классификации уровня используем дневное среднее, если есть.
  // Это наиболее физиологически правильно — растение интегрирует стресс за день,
  // а не реагирует на каждый часовой пик.
  const classifyValue = params.vpd_daily_mean_kPa ?? params.vpd_kPa;
  
  let level: RiskLevel = 'safe';
  let riskType: VpdAnalysis['riskType'] = 'optimal';
  let message_uz = `Optimal — oʻsimliklar ravon nafas oladi.`;
  let message_ru = `Оптимально — растения нормально дышат.`;
  
  if (classifyValue < thresholds.optimalMin) {
    level = 'warning';
    riskType = 'fungal';
    message_uz = `Yuqori namlik — zamburugʻ kasalliklari xavfi (${crop} uchun min ${thresholds.optimalMin} kPa).`;
    message_ru = `Высокая влажность — риск грибковых заболеваний (для ${crop} мин. ${thresholds.optimalMin} kPa).`;
  } else if (classifyValue > thresholds.critical) {
    level = 'critical';
    riskType = 'heat_stress';
    message_uz = `Issiqlik stressi! Fotosintez toʻxtagan, ogʻiz shimishlar yopilgan (${crop} uchun > ${thresholds.critical} kPa).`;
    message_ru = `Тепловой стресс! Фотосинтез остановлен, устьица закрыты (для ${crop} > ${thresholds.critical} kPa).`;
  } else if (classifyValue > thresholds.stress) {
    level = 'warning';
    riskType = 'heat_stress';
    message_uz = `Havo quruq — sugʻorishni koʻpaytiring (${crop} uchun stress > ${thresholds.stress} kPa).`;
    message_ru = `Воздух сухой — увеличьте полив (для ${crop} стресс > ${thresholds.stress} kPa).`;
  } else if (classifyValue > thresholds.optimalMax) {
    // Между optimalMax и stress — лёгкая нагрузка
    level = 'safe';
    riskType = 'optimal';
    message_uz = `Yuqori cheklangan ko'rsatkich, lekin ${crop} bunga toqat qila oladi.`;
    message_ru = `Повышенный показатель, но ${crop} это переносит нормально.`;
  }
  
  return {
    vpd_kPa: params.vpd_kPa,
    vpd_daily_mean_kPa: params.vpd_daily_mean_kPa,
    vpd_daily_max_kPa: params.vpd_daily_max_kPa,
    peakHour: params.peakHour,
    level, riskType, message_uz, message_ru, thresholds,
  };
}

// =====================================================================
// 4. GDD — Growing Degree Days (накопление эффективных температур)
// =====================================================================
export interface GddAnalysis {
  /** Накоплено GDD с начала сезона */
  accumulated: number;
  /** Текущая фаза развития */
  currentPhase: GrowthPhase;
  /** Дней до следующей фазы */
  daysToNextPhase: number | null;
  /** Прогноз вылета вредителей: дней (или null если нет данных) */
  pestETA_days: number | null;
  pestName_uz: string | null;
  pestName_ru: string | null;
  level: RiskLevel;
  recommendation_uz: string;
  recommendation_ru: string;
}

export type GrowthPhase = 'sowing' | 'germination' | 'vegetative' | 'flowering' | 'fruiting' | 'maturation' | 'harvest';

/** GDD-параметры берутся из agroParams.ts (можно редактировать админом) */
function getGddParams(crop: CropType) {
  const p = getCropParams(crop);
  return {
    baseTemp: p.baseTemp_GDD,
    phases: p.gddPhases.map(ph => ({ name: ph.name as GrowthPhase, gdd: ph.gdd })),
    pest: p.pest,
  };
}

/**
 * Анализирует GDD: текущую фазу + прогноз вредителей.
 * @param crop — тип культуры
 * @param sowingDate — дата посева (ISO, опционально). Если нет — берём 90 дней назад.
 * @param historicalDailyTemps — массив средних температур по дням с момента посева
 * @param forecastDays — прогноз температур на ближайшие 14 дней
 */
export function analyzeGDD(
  crop: CropType,
  sowingDate: string | null,
  historicalDailyTemps: { tmin: number; tmax: number }[],
  forecastDays: WeatherDay[],
): GddAnalysis {
  const params = getGddParams(crop);
  
  // Накопленные GDD на сегодня
  let accumulated = 0;
  for (const day of historicalDailyTemps) {
    const avg = (day.tmin + day.tmax) / 2;
    accumulated += Math.max(0, avg - params.baseTemp);
  }
  
  // Если нет истории — используем эвристику для активного сезона
  if (historicalDailyTemps.length === 0 && sowingDate) {
    const daysSinceSowing = Math.max(0, (Date.now() - new Date(sowingDate).getTime()) / (1000 * 60 * 60 * 24));
    accumulated = daysSinceSowing * 8; // среднесуточная эффективная температура ~8 GDD/день
  }
  
  // Текущая фаза
  let currentPhase: GrowthPhase = 'sowing';
  let nextPhaseGdd = params.phases[0].gdd;
  for (let i = 0; i < params.phases.length; i++) {
    if (accumulated >= params.phases[i].gdd) {
      currentPhase = params.phases[i].name;
      nextPhaseGdd = params.phases[i + 1]?.gdd ?? params.phases[i].gdd;
    } else break;
  }
  
  // Сколько GDD до следующей фазы — пересчёт в дни
  const gddRemaining = nextPhaseGdd - accumulated;
  let dailyGddEstimate = 8;
  if (forecastDays.length > 0) {
    const avgFromForecast = forecastDays.slice(0, 7).reduce((s, d) => {
      return s + Math.max(0, ((d.temp_min + d.temp_max) / 2) - params.baseTemp);
    }, 0) / Math.min(forecastDays.length, 7);
    dailyGddEstimate = Math.max(1, avgFromForecast);
  }
  const daysToNextPhase: number = gddRemaining > 0 ? Math.ceil(gddRemaining / dailyGddEstimate) : 0;
  
  // Прогноз вредителей
  let pestETA_days: number | null = null;
  let pestName_uz: string | null = null;
  let pestName_ru: string | null = null;
  let level: RiskLevel = 'safe';
  let recommendation_uz = 'Ekin sogʻlom rivojlanmoqda.';
  let recommendation_ru = 'Растения развиваются нормально.';
  
  if (params.pest) {
    const gddToTrigger = params.pest.gddTrigger - accumulated;
    if (gddToTrigger <= 0) {
      pestETA_days = 0;
      pestName_uz = params.pest.name_uz;
      pestName_ru = params.pest.name_ru;
      level = 'critical';
      recommendation_uz = `${params.pest.name_uz} chiqishi boshlangan! Insektitsidlarni qoʻllang.`;
      recommendation_ru = `${params.pest.name_ru} уже активна! Применяйте инсектициды.`;
    } else if (gddToTrigger <= 100) {
      pestETA_days = Math.ceil(gddToTrigger / dailyGddEstimate);
      pestName_uz = params.pest.name_uz;
      pestName_ru = params.pest.name_ru;
      level = 'warning';
      recommendation_uz = `${pestETA_days} kun ichida ${params.pest.name_uz} chiqishi kutilmoqda. Insektitsidlarni tayyorlang.`;
      recommendation_ru = `Через ${pestETA_days} дн. ожидается вылет вредителя «${params.pest.name_ru}». Подготовьте инсектициды.`;
    }
  }
  
  return {
    accumulated: Math.round(accumulated),
    currentPhase,
    daysToNextPhase,
    pestETA_days,
    pestName_uz,
    pestName_ru,
    level,
    recommendation_uz,
    recommendation_ru,
  };
}

// =====================================================================
// 5. EC LEACHING — обнаружение вымывания удобрений после дождя
// =====================================================================
export interface LeachingAnalysis {
  detected: boolean;
  /** Падение EC (mS/cm) за последние 3-7 дней */
  ecDrop: number;
  /** Сумма осадков за период (мм) */
  rainSum_mm: number;
  level: RiskLevel;
  recommendation_uz: string;
  recommendation_ru: string;
}

/**
 * Обнаружение вымывания удобрений: если за последние дни выпало много осадков
 * И EC упал больше чем на 0.3 мS/cm — тревога.
 */
export function analyzeLeaching(
  currentEC: number,
  ecHistoryAvg: number,         // средний EC до дождя (например за 14 дней до)
  recentRain_mm: number,        // сумма осадков за 3-5 дней (можно из daily forecast прошлых дней)
): LeachingAnalysis {
  const ecDrop = ecHistoryAvg - currentEC;
  const detected = recentRain_mm > 15 && ecDrop > 0.3;
  
  let level: RiskLevel = 'safe';
  let recommendation_uz = 'EC normada — yengil yuvilish kuzatilmadi.';
  let recommendation_ru = 'EC в норме — вымывания удобрений не обнаружено.';
  
  if (detected) {
    if (ecDrop > 0.6) {
      level = 'critical';
      recommendation_uz = `EC ${ecDrop.toFixed(2)} mS/cm ga tushdi! Yomgʻir oʻgʻitlarni yuvib ketdi (${recentRain_mm} mm). Tezkor azotli oʻgʻit (50 kg/ga) qoʻllang.`;
      recommendation_ru = `EC упал на ${ecDrop.toFixed(2)} мS/cm! Дождь (${recentRain_mm} мм) вымыл удобрения. Срочная подкормка азотом 50 кг/га.`;
    } else {
      level = 'warning';
      recommendation_uz = `EC ${ecDrop.toFixed(2)} mS/cm ga tushdi (${recentRain_mm} mm yomgʻirdan keyin). Qoʻshimcha NPK qoʻshish foydali.`;
      recommendation_ru = `EC упал на ${ecDrop.toFixed(2)} мS/cm (после ${recentRain_mm} мм дождя). Рекомендуется внеплановая подкормка NPK.`;
    }
  }
  
  return { detected, ecDrop: roundTo(ecDrop, 2), rainSum_mm: recentRain_mm, level, recommendation_uz, recommendation_ru };
}

// =====================================================================
// 6. SALINITY — засоление и расчёт промывки
// =====================================================================
export interface SalinityAnalysis {
  /** Текущий EC — критерий засоления (mS/cm) */
  currentEC: number;
  /** Уровень засоления */
  level: RiskLevel;
  /** Целевой EC */
  targetEC: number;
  /** Объём воды для промывки на гектар (м³/га) */
  washingM3PerHa: number;
  /** Общий объём для всего поля (м³) */
  totalWashingM3: number;
  recommendation_uz: string;
  recommendation_ru: string;
}

/**
 * Расчёт промывки засолённых почв (Leaching Requirement, LR).
 * Используется упрощённая формула FAO:
 *   LR = (EC_текущий - EC_целевой) / (EC_целевой * (1 - выщелачивание_коэф))
 *   Объём промывки = LR * полевая_ёмкость * корневая_зона
 */
export function analyzeSalinity(
  currentEC: number,
  crop: CropType,
  areaHa: number,
): SalinityAnalysis {
  // Толерантность культур к засолению (mS/cm) — из настраиваемых agroParams
  const targetEC = getAgroParam(crop, 'ECTolerance_mS_cm');
  const params = soilParamsFor(crop);
  
  let level: RiskLevel = 'safe';
  let washingM3PerHa = 0;
  let recommendation_uz = `EC ${currentEC} mS/cm — normal. Yuvish talab qilinmaydi.`;
  let recommendation_ru = `EC ${currentEC} мS/cm — норма. Промывка не требуется.`;
  
  if (currentEC > targetEC) {
    // Leaching Requirement (FAO 29)
    const LR = (currentEC - targetEC) / (5 * targetEC - currentEC + 0.001);
    const lrSafe = Math.max(0.05, Math.min(0.5, LR));
    
    // Field capacity * root depth = объём воды в корневой зоне (мм)
    const rootZoneMM = (params.fieldCap / 100) * params.rootDepth_mm;
    // Объём промывки = (1 + LR) * rootZone (FAO упрощённая формула)
    const washingMM = rootZoneMM * (1 + lrSafe);
    washingM3PerHa = Math.round(washingMM * 10);
    
    if (currentEC > targetEC * 1.5) {
      level = 'critical';
      recommendation_uz = `Yuqori shoʻrlanish! EC ${currentEC} mS/cm. Yuvish uchun ${washingM3PerHa} m³/ga suv kerak.`;
      recommendation_ru = `Сильное засоление! EC ${currentEC} мS/cm. Для промывки требуется ${washingM3PerHa} м³/га воды.`;
    } else {
      level = 'warning';
      recommendation_uz = `Yengil shoʻrlanish boshlanmoqda. Tavsiya: ${washingM3PerHa} m³/ga yuvish.`;
      recommendation_ru = `Начало засоления. Рекомендуется промывка ${washingM3PerHa} м³/га.`;
    }
  }
  
  return {
    currentEC,
    targetEC,
    level,
    washingM3PerHa,
    totalWashingM3: Math.round(washingM3PerHa * areaHa),
    recommendation_uz,
    recommendation_ru,
  };
}

// =====================================================================
// 7. CARBON CREDITS — реальный расчёт углеродных кредитов
// =====================================================================
export interface CarbonAnalysis {
  /** Сэкономлено воды (м³) за весь период — naive_total - actual_total */
  waterSaved_m3: number;
  /** Сэкономлено CO2 (кг) — упрощённый коэффициент 0.6 кг CO2 на м³ воды (электричество для насосов) */
  co2Saved_kg: number;
  /** Углеродные кредиты (тонн CO2) */
  credits_tCO2: number;
  /** Денежная оценка (USD по средней цене $40/тCO2) */
  estimatedValueUSD: number;
  /** Фактически использованная вода (м³) — из дневника фермера */
  actualUsed_m3: number;
  /** Наивная норма (м³) — что потратили бы без датчиков */
  naiveExpected_m3: number;
  /** За сколько дней считается */
  daysInSeason: number;
  /** Уровень эффективности */
  level: RiskLevel;
}

/**
 * Расчёт углеродных кредитов на основе РЕАЛЬНОГО полива vs наивного.
 *
 * Если фермер использовал меньше воды чем нужно по «наивной» норме
 * (ET₀ × Kc × 1.3) — он экономит воду, электричество и CO₂ → получает кредиты.
 *
 * @param et0Daily_mm    Среднее ET₀ за период (mm/day)
 * @param crop           Культура (для коэффициента Kc)
 * @param areaHa         Площадь поля в гектарах
 * @param daysInSeason   За какой период считать (дни)
 * @param actualUsed_m3  Фактически использованная вода (из activityLog) за этот период
 */
export function analyzeCarbonCredits(
  et0Daily_mm: number,
  crop: CropType,
  areaHa: number,
  daysInSeason: number,
  actualUsed_m3: number,
): CarbonAnalysis {
  // Наивная норма: ET₀ × Kc × 1.3 (избыточный полив без датчиков)
  const naiveDaily_mm = et0Daily_mm * cropCoefficient(crop) * 1.3;
  const naiveExpected_m3 = Math.round(naiveDaily_mm * 10 * areaHa * daysInSeason);
  
  // Сэкономленная вода = naive - actual (если positive, фермер экономит)
  const waterSaved_m3 = Math.max(0, naiveExpected_m3 - actualUsed_m3);
  
  // 0.6 кг CO2/м³ (Узбекские нормы для электронасосов)
  const co2Saved_kg = Math.round(waterSaved_m3 * 0.6);
  const credits_tCO2 = roundTo(co2Saved_kg / 1000, 3);
  // $40/tCO2 — средняя цена на международных биржах
  const estimatedValueUSD = Math.round(credits_tCO2 * 40);
  
  // Уровень: считаем относительную экономию
  let level: RiskLevel = 'safe';
  if (naiveExpected_m3 > 0) {
    const savingRatio = waterSaved_m3 / naiveExpected_m3;
    if (savingRatio < 0.05) level = 'warning';   // мало экономии
    if (actualUsed_m3 > naiveExpected_m3 * 1.2) level = 'critical'; // перерасход
  }
  
  return {
    waterSaved_m3,
    co2Saved_kg,
    credits_tCO2,
    estimatedValueUSD,
    actualUsed_m3,
    naiveExpected_m3,
    daysInSeason,
    level,
  };
}

// =====================================================================
// 8. BENCHMARKING — рейтинг полей и районов
// =====================================================================
export interface BenchmarkScore {
  /** Итоговый балл 0-100 */
  total: number;
  /** Балл за NDVI (0-30) */
  ndviScore: number;
  /** Балл за эффективность воды (0-30) */
  waterScore: number;
  /** Балл за здоровье датчиков (0-25) */
  sensorScore: number;
  /** Балл за отсутствие алертов (0-15) */
  alertScore: number;
  /** Буква-рейтинг */
  grade: 'A+' | 'A' | 'B+' | 'B' | 'C' | 'D';
}

/**
 * Расчёт рейтинга поля для benchmarking.
 * Объединяет все показатели в единый балл 0-100.
 *
 * Если каких-то данных нет (sensors=null, satellite=null) — соответствующая
 * компонента = 0 баллов. Это честно: нельзя получить высокий рейтинг
 * без подключённых датчиков.
 */
export function calculateBenchmarkScore(
  plot: Plot,
  opts?: { criticalAlertsCount?: number },
): BenchmarkScore {
  // 1. NDVI (0-30 баллов): 0.7 = 30, 0.3 = 0
  const ndvi = plot.satellite?.ndvi;
  const ndviScore = ndvi != null
    ? Math.round(Math.max(0, Math.min(30, ((ndvi - 0.3) / 0.4) * 30)))
    : 0;
  
  // 2. Water (0-30): берём из irrigation analytics; здесь упрощение через soil_moisture
  const sensors = plot.sensors;
  const waterScore = sensors
    ? Math.round(Math.max(0, Math.min(30, ((sensors.soil_moisture - 12) / 28) * 30)))
    : 0;
  
  // 3. Sensors (0-25): pH, EC, NPK в норме
  let sensorScore = 0;
  if (sensors) {
    const phOk = sensors.soil_ph >= 6.2 && sensors.soil_ph <= 7.5 ? 1 : 0;
    const ecOk = sensors.soil_ec < getAgroParam(plot.crop, 'ECTolerance_mS_cm') ? 1 : 0;
    const moistOk = sensors.soil_moisture > getAgroParam(plot.crop, 'wiltingPoint_pct') + 6 ? 1 : 0;
    const npkOk = sensors.soil_npk.n > 60 ? 1 : 0;
    sensorScore = (phOk + ecOk + moistOk + npkOk) * 6.25;
  }
  
  // 4. Alerts (0-15): меньше критических алертов — больше баллов
  const criticalAlerts = opts?.criticalAlertsCount ?? 0;
  const alertScore = Math.max(0, 15 - criticalAlerts * 5);
  
  const total = Math.round(ndviScore + waterScore + sensorScore + alertScore);
  let grade: BenchmarkScore['grade'] = 'D';
  if (total >= 90) grade = 'A+';
  else if (total >= 80) grade = 'A';
  else if (total >= 70) grade = 'B+';
  else if (total >= 60) grade = 'B';
  else if (total >= 45) grade = 'C';
  
  return { total, ndviScore, waterScore, sensorScore, alertScore, grade };
}

// =====================================================================
// HELPERS
// =====================================================================
function roundTo(n: number, decimals: number): number {
  const f = Math.pow(10, decimals);
  return Math.round(n * f) / f;
}

function formatDateRu(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' });
}

// =====================================================================
// AGGREGATE — для уровня района/области
// =====================================================================
export interface AgroAggregates {
  /** Кол-во полей с критическим заморозком */
  frostCritical: number;
  /** Кол-во полей с дефицитом воды */
  waterCritical: number;
  /** Кол-во полей с активными вредителями */
  pestActive: number;
  /** Кол-во полей с засолением */
  salinityIssues: number;
  /** Сэкономлено воды всего, м³ */
  totalWaterSaved_m3: number;
  /** Углеродных кредитов всего, тонн */
  totalCarbonCredits_t: number;
  /** Средний benchmark score */
  avgBenchmarkScore: number;
}

/** Агрегация показателей по массиву полей (используется в районе/области) */
export function aggregateAgroAnalytics(plots: Plot[]): AgroAggregates {
  let frostCritical = 0;
  let waterCritical = 0;
  let pestActive = 0;
  let salinityIssues = 0;
  let totalScore = 0;
  let scoredPlots = 0;
  let totalWaterSaved_m3 = 0;

  for (const plot of plots) {
    // Экономия воды зависит от activityLog (полив), а не от наличия датчиков —
    // считаем до фильтра по sensors, иначе поля без датчиков выпадут из суммы.
    totalWaterSaved_m3 += estimateWaterSavingsForPlot(plot);

    if (!plot.sensors) continue;  // нет данных — пропускаем

    // Заморозок: воздух < 2°C
    if (plot.sensors.air_temp < 2) frostCritical++;
    // Критическая засуха: влажность ниже wilting + 2%
    const params = soilParamsFor(plot.crop);
    if (plot.sensors.soil_moisture < params.wilting + 2) waterCritical++;
    // Засоление: EC выше толерантности
    if (plot.sensors.soil_ec > getAgroParam(plot.crop, 'ECTolerance_mS_cm')) salinityIssues++;
    
    const score = calculateBenchmarkScore(plot);
    totalScore += score.total;
    scoredPlots++;
  }
  
  // Углеродные кредиты выводятся из сэкономленной воды тем же коэффициентом,
  // что и в analyzeCarbonCredits: 0.6 кг CO₂ на м³ (электричество насосов), кг → т.
  const totalCarbonCredits_t = (totalWaterSaved_m3 * 0.6) / 1000;

  return {
    frostCritical,
    waterCritical,
    pestActive,
    salinityIssues,
    totalWaterSaved_m3: Math.round(totalWaterSaved_m3),
    totalCarbonCredits_t: roundTo(totalCarbonCredits_t, 2),
    avgBenchmarkScore: scoredPlots > 0 ? Math.round(totalScore / scoredPlots) : 0,
  };
}
