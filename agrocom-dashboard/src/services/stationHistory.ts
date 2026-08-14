// =============================================================
// stationHistory.ts — превращает сырые строки public.readings
// (ОДНА СТРОКА = ОДИН ДАТЧИК: воздух | грунт | вода) в историю
// SensorSnapshot[] для трендов/графиков/AI.
//
// Алгоритм: сортировка по времени → forward-fill (держим последнее
// известное значение каждого поля) → почасовые бакеты (состояние на
// конец часа) → даунсемпл до ≤200 точек.
//
// pH/NPK станция не измеряет (лаборатория 2×/год) — берутся из
// ручного ввода (manual), иначе нейтральные значения.
// =============================================================
import type { SensorData, SensorSnapshot } from '../types';
import type { StationReading } from '../api/stationsApi';

const MAX_POINTS = 200;

interface Running {
  air_temp?: number;
  air_humidity?: number;
  soil_temp?: number;
  soil_moisture?: number;
  soil_ec?: number;
}

const LIVE_FIELDS: (keyof Running)[] = ['air_temp', 'air_humidity', 'soil_temp', 'soil_moisture', 'soil_ec'];

export function buildSnapshotsFromReadings(
  rows: StationReading[],
  manual: SensorData | null,
): SensorSnapshot[] {
  if (!rows.length) return [];

  const sorted = [...rows].sort((a, b) => a.ts.localeCompare(b.ts));

  // forward-fill + почасовые бакеты (Map сохраняет порядок вставки)
  const buckets = new Map<string, { ts: string; state: Running }>();
  const running: Running = {};
  for (const r of sorted) {
    for (const f of LIVE_FIELDS) {
      const v = r[f];
      if (v != null && Number.isFinite(v)) running[f] = v;
    }
    if (!LIVE_FIELDS.some(f => running[f] !== undefined)) continue; // ещё нет ни одного значения
    const hourKey = r.ts.slice(0, 13); // YYYY-MM-DDTHH
    buckets.set(hourKey, { ts: r.ts, state: { ...running } });
  }

  let points = Array.from(buckets.values());

  // даунсемпл: равномерно прореживаем, последнюю точку сохраняем всегда
  if (points.length > MAX_POINTS) {
    const stride = Math.ceil(points.length / MAX_POINTS);
    const last = points[points.length - 1];
    points = points.filter((_, i) => i % stride === 0);
    if (points[points.length - 1] !== last) points.push(last);
  }

  return points.map(({ ts, state }) => ({
    date: ts,
    sensors: {
      air_temp: state.air_temp ?? manual?.air_temp ?? 0,
      air_humidity: state.air_humidity ?? manual?.air_humidity ?? 0,
      soil_temp: state.soil_temp ?? manual?.soil_temp ?? 0,
      soil_moisture: state.soil_moisture ?? manual?.soil_moisture ?? 0,
      soil_ec: state.soil_ec ?? manual?.soil_ec ?? 0,
      soil_ph: manual?.soil_ph ?? 7,
      soil_npk: manual?.soil_npk ?? { n: 0, p: 0, k: 0 },
      lastUpdated: ts,
      source: 'sensor',
    },
  }));
}
