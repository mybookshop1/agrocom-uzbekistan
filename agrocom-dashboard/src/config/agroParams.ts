// =============================================================
// agroParams.ts — Агрономические параметры культур.
//
// Эти параметры — НАУЧНЫЕ КОНСТАНТЫ из публичных источников
// (FAO Irrigation and Drainage Paper 56, Allen et al. 1998;
// USDA NRCS soil parameters; региональные нормы Узбекистана).
//
// Хранятся как DEFAULTS в коде, но могут быть переопределены админом
// через страницу AdminAgroParams (сохраняются в localStorage).
// 
// Доступ к актуальным значениям — ТОЛЬКО через getAgroParam().
// Никогда не используйте константы напрямую — иначе UI-редактирование
// перестанет влиять на расчёты.
// =============================================================

import type { CropType } from '../types';

const STORAGE_KEY = 'agrocom_agro_params_v1';

// === Структура параметров одной культуры ===
export interface CropParams {
  /** Глубина корневой зоны, мм. Источник: FAO-56 Table 22 */
  rootDepth_mm: number;
  /** Полевая ёмкость почвы, % объёма. Источник: USDA по типу почвы (средняя) */
  fieldCapacity_pct: number;
  /** Точка увядания, % объёма. Источник: USDA */
  wiltingPoint_pct: number;
  /** Коэффициент культуры Kc (средне-сезонный). Источник: FAO-56 Table 12 */
  Kc: number;
  /** Базовая температура для GDD, °C. Источник: агрономическая литература */
  baseTemp_GDD: number;
  /** Толерантность к засолению, mS/cm (порог продуктивности). Источник: FAO-29 */
  ECTolerance_mS_cm: number;
  /** Типичное суточное потребление воды (мм/день) — приближение для Узбекистана */
  typicalDailyConsumption_mm: number;
  /** Базовая урожайность ц/га — региональная средняя по Узбекистану */
  baseYield_centners_per_ha: number;
  /** GDD-фазы развития (накопленные градусо-дни) */
  gddPhases: { name: string; gdd: number }[];
  /** Основной вредитель + триггер по GDD (если есть) */
  pest: { name_uz: string; name_ru: string; gddTrigger: number } | null;
  // === VPD thresholds (kPa) — культуроспецифичные ===
  // Источники: Reddy et al. (хлопок, 2017), Bauerle et al. (2003),
  // FAO Plant Production paper, Grange & Hand (1987, тепличные).
  // Все значения — для дневного среднего VPD (не для пика).
  /** Минимум оптимума: ниже — риск грибка/болезней */
  vpdOptimalMin_kPa: number;
  /** Максимум оптимума: выше — начинается умеренный стресс */
  vpdOptimalMax_kPa: number;
  /** Порог сильного стресса (фотосинтез заметно падает) */
  vpdStress_kPa: number;
  /** Критический порог (устьица закрываются, фотосинтез почти прекращается) */
  vpdCritical_kPa: number;
  // === NPK thresholds (mg/kg) — по шкале RS485 EC-сенсоров ===
  // Источник: PCBSync / DFRobot RS485 NPK sensor calibration table +
  // NMSU Circular CR676 (soil nitrate classification) + FAO y4711e (Uzbekistan).
  // Значения оптимизированы под культуры в условиях Кашкадарьи.
  // «Very Low» — очень бедно, critical; «Low» — бедно, warning.
  /** N: ниже — critical deficiency */
  npkN_critical_mg: number;
  /** N: ниже — warning (Low zone) */
  npkN_low_mg: number;
  /** P: ниже — critical */
  npkP_critical_mg: number;
  /** P: ниже — warning */
  npkP_low_mg: number;
  /** K: ниже — critical */
  npkK_critical_mg: number;
  /** K: ниже — warning */
  npkK_low_mg: number;
}

// === DEFAULTS — публичные источники указаны в комментариях выше ===
export const DEFAULT_AGRO_PARAMS: Record<CropType, CropParams> = {
  cotton: {
    rootDepth_mm: 900,
    fieldCapacity_pct: 32,
    wiltingPoint_pct: 12,
    Kc: 1.10,
    baseTemp_GDD: 15,
    ECTolerance_mS_cm: 1.7,
    typicalDailyConsumption_mm: 5.5,
    baseYield_centners_per_ha: 35,
    gddPhases: [
      { name: 'sowing',      gdd: 0 },
      { name: 'germination', gdd: 100 },
      { name: 'vegetative',  gdd: 400 },
      { name: 'flowering',   gdd: 800 },
      { name: 'fruiting',    gdd: 1300 },
      { name: 'maturation',  gdd: 1800 },
      { name: 'harvest',     gdd: 2300 },
    ],
    pest: { name_uz: 'Paxta tunlami', name_ru: 'Хлопковая совка', gddTrigger: 600 },
    // Хлопок — C3-культура, эволюционно адаптирован к жаркому сухому климату.
    // Источник: Reddy K.R., "Cotton Responses to High Temperature and CO2",
    // ВНИИССВ (Узбекистан): хлопок выдерживает дневной средний VPD до 3.5 kPa.
    vpdOptimalMin_kPa: 1.0,
    vpdOptimalMax_kPa: 2.5,
    vpdStress_kPa:     3.5,
    vpdCritical_kPa:   4.5,
    // Хлопок — тяжёлый потребитель NPK (FAO: ~230 kg N/ha/season).
    // Шкала: RS485 EC-сенсор (PCBSync / DFRobot SEN0605), mg/kg.
    // critical = нижняя треть «Very Low»; low_mg = граница Very Low / Low.
    npkN_critical_mg: 25,
    npkN_low_mg:      60,
    npkP_critical_mg: 3,
    npkP_low_mg:      8,
    npkK_critical_mg: 40,
    npkK_low_mg:      90,
  },
  wheat: {
    rootDepth_mm: 700,
    fieldCapacity_pct: 34,
    wiltingPoint_pct: 14,
    Kc: 0.95,
    baseTemp_GDD: 0,
    ECTolerance_mS_cm: 1.5,
    typicalDailyConsumption_mm: 3.8,
    baseYield_centners_per_ha: 50,
    gddPhases: [
      { name: 'sowing',      gdd: 0 },
      { name: 'germination', gdd: 150 },
      { name: 'vegetative',  gdd: 600 },
      { name: 'flowering',   gdd: 1100 },
      { name: 'fruiting',    gdd: 1500 },
      { name: 'maturation',  gdd: 1900 },
      { name: 'harvest',     gdd: 2200 },
    ],
    pest: { name_uz: 'Don oʻtloq qoʻngʻizi', name_ru: 'Хлебная жужелица', gddTrigger: 800 },
    // Пшеница — C3, прохладолюбивая. Чувствительна к VPD во время налива зерна.
    // Источник: Cossani & Reynolds (2012), CIMMYT.
    vpdOptimalMin_kPa: 0.5,
    vpdOptimalMax_kPa: 1.8,
    vpdStress_kPa:     2.5,
    vpdCritical_kPa:   3.5,
    // Пшеница — умеренный потребитель NPK (FAO: ~180 kg N/ha на орошении).
    npkN_critical_mg: 20,
    npkN_low_mg:      50,
    npkP_critical_mg: 2,
    npkP_low_mg:      6,
    npkK_critical_mg: 35,
    npkK_low_mg:      80,
  },
  tomato: {
    rootDepth_mm: 500,
    fieldCapacity_pct: 36,
    wiltingPoint_pct: 16,
    Kc: 1.15,
    baseTemp_GDD: 10,
    ECTolerance_mS_cm: 1.5,
    typicalDailyConsumption_mm: 5.0,
    baseYield_centners_per_ha: 400,
    gddPhases: [
      { name: 'sowing',      gdd: 0 },
      { name: 'germination', gdd: 80 },
      { name: 'vegetative',  gdd: 350 },
      { name: 'flowering',   gdd: 700 },
      { name: 'fruiting',    gdd: 1100 },
      { name: 'maturation',  gdd: 1500 },
      { name: 'harvest',     gdd: 1800 },
    ],
    pest: { name_uz: 'Pomidor tunlami', name_ru: 'Томатная моль (Tuta absoluta)', gddTrigger: 450 },
    // Помидор — самая чувствительная культура к VPD из набора. Закрытие устьиц
    // при VPD > 1.5; критичен > 2.5. Источник: Grange & Hand (1987), Bertin et al.
    vpdOptimalMin_kPa: 0.4,
    vpdOptimalMax_kPa: 1.2,
    vpdStress_kPa:     1.8,
    vpdCritical_kPa:   2.5,
    // Томат — интенсивный потребитель NPK, особенно в период плодоношения.
    npkN_critical_mg: 30,
    npkN_low_mg:      70,
    npkP_critical_mg: 4,
    npkP_low_mg:      12,
    npkK_critical_mg: 50,
    npkK_low_mg:      110,
  },
  corn: {
    rootDepth_mm: 800,
    fieldCapacity_pct: 33,
    wiltingPoint_pct: 13,
    Kc: 1.20,
    baseTemp_GDD: 10,
    ECTolerance_mS_cm: 1.0,
    typicalDailyConsumption_mm: 5.0,
    baseYield_centners_per_ha: 80,
    gddPhases: [
      { name: 'sowing',      gdd: 0 },
      { name: 'germination', gdd: 120 },
      { name: 'vegetative',  gdd: 500 },
      { name: 'flowering',   gdd: 900 },
      { name: 'fruiting',    gdd: 1400 },
      { name: 'maturation',  gdd: 1800 },
      { name: 'harvest',     gdd: 2200 },
    ],
    pest: { name_uz: 'Makka parvonasi', name_ru: 'Кукурузный мотылёк', gddTrigger: 600 },
    // Кукуруза — C4, эффективнее использует воду чем C3, но чувствительна
    // к VPD во время цветения и опыления. Источник: Lobell et al. (2014).
    vpdOptimalMin_kPa: 0.6,
    vpdOptimalMax_kPa: 2.0,
    vpdStress_kPa:     2.8,
    vpdCritical_kPa:   3.8,
    // Кукуруза — тяжёлый потребитель азота, умеренный по P и K.
    npkN_critical_mg: 28,
    npkN_low_mg:      65,
    npkP_critical_mg: 3,
    npkP_low_mg:      9,
    npkK_critical_mg: 45,
    npkK_low_mg:      95,
  },
  rice: {
    rootDepth_mm: 400,
    fieldCapacity_pct: 45,
    wiltingPoint_pct: 20,
    Kc: 1.20,
    baseTemp_GDD: 12,
    ECTolerance_mS_cm: 1.0,
    typicalDailyConsumption_mm: 8.0,
    baseYield_centners_per_ha: 60,
    gddPhases: [
      { name: 'sowing',      gdd: 0 },
      { name: 'germination', gdd: 100 },
      { name: 'vegetative',  gdd: 450 },
      { name: 'flowering',   gdd: 850 },
      { name: 'fruiting',    gdd: 1300 },
      { name: 'maturation',  gdd: 1700 },
      { name: 'harvest',     gdd: 2000 },
    ],
    pest: { name_uz: 'Sholi tunlami', name_ru: 'Рисовая огнёвка', gddTrigger: 500 },
    // Рис — водолюбивая C3, постоянно затоплено → пороги ниже всех.
    // Источник: Hatfield & Prueger (2015), Yoshida (1981).
    vpdOptimalMin_kPa: 0.5,
    vpdOptimalMax_kPa: 1.5,
    vpdStress_kPa:     2.2,
    vpdCritical_kPa:   3.0,
    // Рис — умеренный N, высокий K (нужен для регуляции воды в условиях затопления).
    npkN_critical_mg: 20,
    npkN_low_mg:      50,
    npkP_critical_mg: 3,
    npkP_low_mg:      8,
    npkK_critical_mg: 50,
    npkK_low_mg:      110,
  },
};

// === Загрузка/сохранение пользовательских переопределений ===
let _cachedParams: Record<CropType, CropParams> | null = null;
const subscribers: Set<() => void> = new Set();

function loadParams(): Record<CropType, CropParams> {
  if (_cachedParams) return _cachedParams;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const stored = JSON.parse(raw) as Partial<Record<CropType, CropParams>>;
      // Дефолты + переопределения
      const merged: Record<CropType, CropParams> = { ...DEFAULT_AGRO_PARAMS };
      for (const k of Object.keys(stored) as CropType[]) {
        if (stored[k]) merged[k] = { ...DEFAULT_AGRO_PARAMS[k], ...stored[k] };
      }
      _cachedParams = merged;
      return merged;
    }
  } catch {}
  _cachedParams = DEFAULT_AGRO_PARAMS;
  return DEFAULT_AGRO_PARAMS;
}

function persistParams(params: Record<CropType, CropParams>) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(params));
    _cachedParams = params;
    subscribers.forEach(cb => { try { cb(); } catch {} });
  } catch (e) {
    console.error('[agroParams] persist failed:', e);
  }
}

// === Публичное API ===

/** Получить актуальные параметры для культуры (с учётом override админа) */
export function getCropParams(crop: CropType): CropParams {
  return loadParams()[crop];
}

/** Получить значение конкретного параметра */
export function getAgroParam<K extends keyof CropParams>(crop: CropType, key: K): CropParams[K] {
  return getCropParams(crop)[key];
}

/** Получить ВСЕ параметры (для UI редактирования) */
export function getAllAgroParams(): Record<CropType, CropParams> {
  return loadParams();
}

/** Сохранить переопределение для культуры */
export function updateCropParams(crop: CropType, patch: Partial<CropParams>): void {
  const current = loadParams();
  const updated = { ...current, [crop]: { ...current[crop], ...patch } };
  persistParams(updated);
}

/** Сбросить все параметры к дефолтам */
export function resetAgroParams(): void {
  try { localStorage.removeItem(STORAGE_KEY); } catch {}
  _cachedParams = null;
  subscribers.forEach(cb => { try { cb(); } catch {} });
}

/** Подписаться на изменения параметров (для реактивности UI) */
export function subscribeToAgroParams(cb: () => void): () => void {
  subscribers.add(cb);
  return () => subscribers.delete(cb);
}
