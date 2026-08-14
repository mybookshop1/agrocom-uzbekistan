// =============================================================
// snapshotScheduler.ts — автоматическая запись snapshot-ов
// показаний полей 3 раза в день (06:00 / 14:00 / 22:00 локального
// времени) для построения исторических трендов.
//
// Snapshot включает:
//   - sensors (текущие, из plot.sensors — то что ввёл админ или физ. датчик)
//   - weather (current temp/humidity/precip за 24ч из Open-Meteo)
//   - satellite (последние NDVI/NDMI из cache Sentinel Hub если есть)
//
// Хранится в plot.sensorsHistory (через DataContext.recordSensorSnapshot).
// Защита от дубликатов: один snapshot в одно время-окно.
// =============================================================

import type { Plot, SensorSnapshot } from '../types';
import { fetchWeatherForecast } from './openMeteo';
import { getCachedSatStatsForPlot } from '../utils/derivedState';

// Окна записи snapshot (часы локального времени)
const SNAPSHOT_HOURS = [6, 14, 22];
// Проверка раз в 30 минут
const CHECK_INTERVAL_MS = 30 * 60 * 1000;
// Окно толерантности — снимок может опоздать на 30 мин
const WINDOW_TOLERANCE_MIN = 30;

const LAST_RUN_KEY = 'agrocom_snapshot_last_run';

/**
 * Определяет, какой "слот" snapshot-а актуален сейчас.
 * Возвращает строку вида "2026-04-30-06" (локальная дата + локальный час)
 * или null, если сейчас не время.
 *
 * ВАЖНО: локальная дата, не UTC — иначе около полуночи UTC слот "уезжает"
 * на следующий день. Пользователь в Ташкенте (+05) в 23:00 локально
 * видит UTC 18:00 — в ISO-строке это ещё "сегодня", но в другом регионе
 * может быть уже завтра.
 */
function currentSnapshotSlot(now: Date = new Date()): string | null {
  const h = now.getHours();
  const m = now.getMinutes();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  for (const slotH of SNAPSHOT_HOURS) {
    if (h === slotH && m < WINDOW_TOLERANCE_MIN) {
      return `${yyyy}-${mm}-${dd}-${String(slotH).padStart(2, '0')}`;
    }
  }
  return null;
}

/** Слот для уже записанной истории (локальное время). */
function slotForDate(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}-${hh}`;
}

/**
 * Выполняет одну итерацию: для каждого плота с sensors собирает snapshot
 * (если ещё нет за этот слот) и вызывает callback для записи в стейт.
 */
export async function runSnapshotIteration(
  plots: Plot[],
  recordFn: (plotId: string, snapshot: SensorSnapshot) => void,
): Promise<{ recorded: number; skipped: number }> {
  const slot = currentSnapshotSlot();
  if (!slot) return { recorded: 0, skipped: 0 };

  // === Защита от дублей между вкладками ===
  // Если другая вкладка только что (в пределах CHECK_INTERVAL_MS)
  // записала slot — пропускаем итерацию целиком. Это не атомарно, но
  // окно гонки сжимается до нескольких миллисекунд между read+write.
  try {
    const rawLast = localStorage.getItem(LAST_RUN_KEY);
    if (rawLast) {
      const parsed = JSON.parse(rawLast) as { slot: string; at: number };
      if (parsed.slot === slot && Date.now() - parsed.at < CHECK_INTERVAL_MS) {
        return { recorded: 0, skipped: plots.length };
      }
    }
  } catch { /* ignore */ }

  // Резервируем слот заранее чтобы другие вкладки увидели и вышли.
  try {
    localStorage.setItem(LAST_RUN_KEY, JSON.stringify({ slot, recorded: 0, at: Date.now() }));
  } catch { /* ignore */ }

  let recorded = 0;
  let skipped = 0;

  for (const plot of plots) {
    if (!plot.sensors) {
      skipped++;
      continue;
    }

    // Проверка: уже есть snapshot за этот слот (локальное время)?
    const has = (plot.sensorsHistory || []).some(s => slotForDate(new Date(s.date)) === slot);
    if (has) {
      skipped++;
      continue;
    }

    // Собираем enriched snapshot
    let weatherData: SensorSnapshot['weather'] | undefined;
    try {
      const w = await fetchWeatherForecast(plot.centerCoordinates[1], plot.centerCoordinates[0]);
      weatherData = {
        temp: w.current.temp,
        humidity: w.current.humidity,
        precipitation_24h: w.modelSensors.precipitation_24h,
      };
    } catch {
      // Без погоды — это нормально, продолжаем
    }

    // Приоритет: реальный Sentinel → fallback на plot.satellite (мок/импорт).
    let satData: SensorSnapshot['satellite'] | undefined;
    const cached = getCachedSatStatsForPlot(plot.id);
    if (cached) {
      satData = { ndvi: cached.ndvi, ndmi: cached.ndmi };
    } else if (plot.satellite) {
      satData = { ndvi: plot.satellite.ndvi, ndmi: plot.satellite.ndmi };
    }

    const snapshot: SensorSnapshot = {
      date: new Date().toISOString(),
      sensors: plot.sensors,
      weather: weatherData,
      satellite: satData,
    };

    recordFn(plot.id, snapshot);
    recorded++;
  }

  if (recorded > 0) {
    try { localStorage.setItem(LAST_RUN_KEY, JSON.stringify({ slot, recorded, at: Date.now() })); } catch {}
  }

  return { recorded, skipped };
}

/**
 * Запускает планировщик: раз в 30 минут проверяет, не пора ли сделать snapshot.
 * Возвращает функцию-отписку.
 */
export function startSnapshotScheduler(
  getPlots: () => Plot[],
  recordFn: (plotId: string, snapshot: SensorSnapshot) => void,
): () => void {
  // Первый запуск через 5 секунд (даём приложению загрузиться)
  const initialTimer = setTimeout(() => {
    runSnapshotIteration(getPlots(), recordFn).catch(e => {
      console.warn('[SnapshotScheduler] initial run failed:', e);
    });
  }, 5000);
  
  // Регулярные проверки
  const intervalId = setInterval(() => {
    runSnapshotIteration(getPlots(), recordFn).catch(e => {
      console.warn('[SnapshotScheduler] iteration failed:', e);
    });
  }, CHECK_INTERVAL_MS);
  
  return () => {
    clearTimeout(initialTimer);
    clearInterval(intervalId);
  };
}
