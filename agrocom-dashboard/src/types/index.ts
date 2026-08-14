// === User Roles ===
export type UserRole = 'super_admin' | 'district_admin' | 'region' | 'district' | 'farmer' | 'agronomist';

export interface User {
  id: string;
  name: string;
  role: UserRole;
  email?: string;
  // ID объекта (region, district, farm) к которому привязан пользователь
  // Для super_admin: regionId; для district_admin: districtId
  // Для agronomist: regionId (район/область куратора), фактический scope —
  //   через `assignedFarmIds` ниже.
  scopeId: string;
  avatar?: string;
  /**
   * Только для роли `agronomist`: список ID фермеров, которых ему назначил
   * super_admin. Агроном видит ВСЕ их земли (read-only) и может оставлять
   * советы. Если массив пуст — у агронома пока нет назначенных фермеров.
   */
  assignedFarmIds?: string[];
  /** Опциональные контактные данные (для контактной карточки в UI). */
  phone?: string;
  /** Свободный текст: специализация, опыт, заметки админа. */
  bio?: string;
}

// === Agronomist Advice ===
//
// Совет агронома привязывается к плоту. Видит его любой, кто видит этот плот
// (фермер, район, область, админ, сам агроном). Создавать/редактировать может
// только автор-агроном (или super_admin).
//
// Два режима:
//   1) `standalone` — независимый совет агронома (свободная форма + категория).
//   2) `reaction`   — реакция на конкретную AI-рекомендацию из последней
//      AgroSummary этого плота. Хранится снимок текста AI-совета на момент
//      реакции, чтобы при обновлении AI-сводки реакция не "оторвалась".

export type AgronomistAdviceCategory =
  | 'irrigation' | 'fertilization' | 'pest_control' | 'disease_treatment'
  | 'sowing' | 'tillage' | 'harvest' | 'monitoring' | 'general';

export type AgronomistAdvicePriority = 'low' | 'medium' | 'high' | 'urgent';

export type AgronomistReactionKind = 'agree' | 'disagree' | 'augment';

export interface AgronomistAdvice {
  id: string;
  /** ID агронома (User.id), создавшего совет. */
  agronomistId: string;
  /** Снимок имени агронома на момент создания (для UI без подгрузки User). */
  agronomistName: string;
  /** Целевой плот. */
  plotId: string;
  /** ID фермера-владельца плота (на момент создания) — для быстрой выборки. */
  farmId: string | null;

  category: AgronomistAdviceCategory;
  priority: AgronomistAdvicePriority;

  /** Свободный текст совета (то, что хочет донести агроном). */
  text: string;
  /** Если несогласие/дополнение — что предложить вместо. */
  alternativeAction?: string;

  /**
   * Если совет — реакция на AI-рекомендацию: в каком ключе и снимок исходной
   * рекомендации. Если не задано — это standalone-совет агронома.
   */
  aiReaction?: {
    kind: AgronomistReactionKind;
    /** Сжатое название AI-совета (`AgroRecommendation.action`) на момент реакции. */
    aiAction: string;
    /** Категория AI-рекомендации (для иконки в UI). */
    aiCategory: string;
    /** ISO-дата AgroSummary, к которой относится реакция. */
    aiSummaryGeneratedAt: string;
  };

  createdAt: string;          // ISO datetime
  updatedAt?: string;         // ISO datetime последнего редактирования
  /** Прочитан фермером (отметка для бейджа "новое"). */
  readByFarmer?: boolean;
}

// === Crops ===
export type CropType = 'cotton' | 'wheat' | 'tomato' | 'corn' | 'rice';

// === Status ===
export type Status = 'optimal' | 'warning' | 'critical';

// === Alerts ===
export type AlertLevel = 'info' | 'warning' | 'critical';
export type AlertType = 'frost' | 'pest' | 'water' | 'disease' | 'soil' | 'weather';

export interface Alert {
  id: string;
  level: AlertLevel;
  type: AlertType;
  message_uz: string;
  message_ru: string;
  plotId?: string;
  farmId?: string;
  districtId?: string;
  timestamp: string;
}

// === Weather ===
export type WeatherDescription = 'sunny' | 'cloudy' | 'rainy' | 'snowy';

export interface WeatherDay {
  date: string;
  temp_min: number;
  temp_max: number;
  humidity: number;
  precipitation: number;
  wind_speed: number;
  description: WeatherDescription;
  // WMO weather code (0-99) — присутствует если данные с Open-Meteo
  weather_code?: number;
}

// === Sensors ===
export interface NPK {
  n: number; // мг/кг (азот)
  p: number; // мг/кг (фосфор)
  k: number; // мг/кг (калий)
}

export type SensorSource = 'manual' | 'sensor' | 'model';

export interface SensorData {
  air_temp: number;
  air_humidity: number;
  soil_moisture: number;
  soil_temp: number;
  soil_ec: number;
  soil_ph: number;
  soil_npk: NPK;
  leaf_wetness?: number;
  solar_radiation?: number;
  lastUpdated: string;
  /** Источник данных: ручной ввод админом / физический датчик / погодная модель */
  source: SensorSource;
}

// История снимков сенсоров — собирается 3 раза в день, хранится в localStorage
export interface SensorSnapshot {
  date: string;        // ISO datetime
  sensors: SensorData;
  weather?: {
    temp: number;
    humidity: number;
    precipitation_24h: number;
  };
  satellite?: {
    ndvi: number;
    ndmi: number;
  };
}

// === Satellite ===
export interface SatelliteData {
  ndvi: number;
  ndmi: number;
  evi?: number;
  lastImageUrl: string;
  lastImageDate: string;
  historicalNDVI: { date: string; value: number }[];
}

// === AI Insights ===
//
// УДАЛЕНО: всё что было в AIInsights теперь вычисляется реактивно
// через useAgroAnalytics() (см. hooks/useAgroAnalytics.ts) от реальных
// данных sensors + weather (Open-Meteo) + satellite (Sentinel Hub) + activityLog.
// Это исключает конфликты "одно число в одном виджете, другое в другом".
//
// Если нужно хранить рекомендации (например для оффлайн-показа) —
// используйте production analytics с TTL-кэшем, не статическое поле.

// === Activity Log ===
export type ActivityType =
  | 'sowing'             // Посев
  | 'irrigation'         // Полив
  | 'fertilization'      // Удобрение
  | 'pest_control'       // Борьба с вредителями (инсектициды)
  | 'disease_treatment'  // Лечение болезней (фунгициды/бактерициды)
  | 'spraying'           // Общее опрыскивание (гербициды и т.п.)
  | 'tillage'            // Обработка почвы / прополка
  | 'harvest'            // Сбор урожая
  | 'other';             // Прочее

export type IrrigationMethod = 'drip' | 'sprinkler' | 'flood' | 'manual';

export interface ActivityData {
  // === Полив ===
  /** Общий объём воды, м³ */
  volume_m3?: number;
  /** Норма полива, м³/га */
  volume_m3_per_ha?: number;
  /** Метод полива */
  irrigation_method?: IrrigationMethod;
  
  // === Удобрение ===
  /** Название удобрения, например "Карбамид" / "NPK 16-16-16" */
  fertilizer_type?: string;
  /** Количество, кг (общее) */
  fertilizer_amount_kg?: number;
  /** Норма, кг/га */
  fertilizer_amount_kg_per_ha?: number;
  /** Содержание NPK, % (если известно — для расчёта эффекта) */
  fertilizer_npk_percent?: NPK;
  
  // === Посев ===
  /** Тип культуры (если вместо текущей) */
  crop?: CropType;
  /** Сорт семян */
  seed_variety?: string;
  /** Норма высева, кг/га */
  sowing_density_kg_per_ha?: number;
  
  // === Борьба с вредителями / болезнями / опрыскивание ===
  /** Название химиката, например "Актара", "Танос" */
  chemical_name?: string;
  /** Объём раствора, л */
  chemical_amount_l?: number;
  /** Норма расхода, л/га */
  chemical_amount_l_per_ha?: number;
  /** Целевой вредитель/болезнь (uz/ru) */
  target_uz?: string;
  target_ru?: string;
  
  // === Сбор урожая ===
  /** Собрано всего, ц */
  harvested_centners?: number;
  /** Собрано, ц/га */
  harvested_centners_per_ha?: number;
  
  // === Любое ===
  /** Свободные заметки */
  notes?: string;
}

export interface ActivityLog {
  id: string;
  date: string;            // ISO date (YYYY-MM-DD)
  type: ActivityType;
  description_uz: string;
  description_ru: string;
  cost?: number;
  /** Структурированные данные мероприятия (опционально для обратной совместимости) */
  data?: ActivityData;
}

// === Plot (Поле/Участок) ===
//
// ВАЖНО: sensors, satellite, ai_insights, status — теперь nullable.
// Они появляются только когда:
//   - sensors:   админ ввёл показания вручную (или поступили с физ. датчика)
//   - satellite: пришёл успешный ответ от Sentinel Hub
//   - ai_insights: УДАЛЕНО — все рекомендации вычисляются через useAgroAnalytics
//   - status:    derived из sensors/satellite (см. utils/derivedState.ts)
//
// alerts удалены из Plot — они генерируются автоматически из sensors+weather+analytics
// (см. utils/alertGenerator.ts).
export interface Plot {
  id: string;
  farmId: string | null;        // null = свободный участок (без владельца)
  districtId: string;
  name_uz: string;
  name_ru: string;
  crop: CropType;
  area_ha: number;
  polygon: [number, number][]; // [lng, lat]
  centerCoordinates: [number, number];
  /** План фермера по урожайности (ц/га). Если не задан — прогноз даётся без сравнения с планом. */
  target_yield_centners_per_ha?: number;
  /** Текущие показания датчиков (введены админом или с физ. датчика). null = "нет данных" */
  sensors: SensorData | null;
  /** Спутниковые показатели от Sentinel Hub. null = "не загружено" */
  satellite: SatelliteData | null;
  /** История snapshot-ов (накапливается 3 раза/день для построения трендов) */
  sensorsHistory?: SensorSnapshot[];
  /** Дневник работ */
  activityLog: ActivityLog[];
}

// === Farm (Фермерское хозяйство) ===
//
// ВАЖНО: agroScore удалён — это вычисляется из реальных показателей
// (calculateBenchmarkScore в agroAnalytics.ts).
// totalArea = сумма площадей плотов (вычисляется в DataContext).
export interface Farm {
  id: string;
  districtId: string;
  ownerName: string;
  contactPhone: string;
  plotIds: string[];
  email?: string;
}

// === District (Район) ===
//
// Все агрегированные поля (totalArea, totalPlots, avgSensors и т.д.)
// УДАЛЕНЫ из этой структуры — они вычисляются derived через
// utils/derivedState.ts → aggregateDistrict(). Это гарантирует что
// показатели района всегда соответствуют реальным данным плотов.
export interface District {
  id: string;
  regionId: string;
  name_uz: string;
  name_ru: string;
  centerCoordinates: [number, number];
  /** Граница района — рисует админ через PolygonDrawer. null = ещё не нарисована */
  boundaryPolygon: [number, number][] | null;
}

// === Region (Область) ===
//
// Все агрегированные поля удалены — derived через aggregateRegion().
export interface Region {
  id: string;
  name_uz: string;
  name_ru: string;
  centerCoordinates: [number, number];
  boundaryPolygon: [number, number][] | null;
}
