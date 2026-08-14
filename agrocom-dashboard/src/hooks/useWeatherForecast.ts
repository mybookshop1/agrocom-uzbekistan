import { useEffect, useState, useCallback } from 'react';
import { 
  fetchWeatherForecast, 
  invalidateWeatherCache,
  type WeatherForecastResult,
} from '../services/openMeteo';

export interface UseWeatherForecastResult {
  data: WeatherForecastResult | null;
  loading: boolean;
  error: string | null;
  isCached: boolean;
  refetch: () => void;
}

/**
 * Хук для получения 14-дневного прогноза погоды для конкретной точки.
 * Кеширует результаты на 1 час (модели обновляются раз в 1-3 часа).
 *
 * @param lat - широта (например 38.85 для Карши)
 * @param lon - долгота (например 65.79)
 * @param enabled - можно отключить хук для оптимизации
 */
export function useWeatherForecast(
  lat: number | null | undefined,
  lon: number | null | undefined,
  enabled: boolean = true,
): UseWeatherForecastResult {
  const [data, setData] = useState<WeatherForecastResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  
  const refetch = useCallback(() => {
    if (lat != null && lon != null) {
      invalidateWeatherCache(lat, lon);
    }
    setReloadKey(k => k + 1);
  }, [lat, lon]);
  
  useEffect(() => {
    if (!enabled || lat == null || lon == null) return;
    if (Number.isNaN(lat) || Number.isNaN(lon)) return;
    
    let cancelled = false;
    setLoading(true);
    setError(null);
    
    fetchWeatherForecast(lat, lon, reloadKey > 0)
      .then(result => {
        if (cancelled) return;
        setData(result);
        setLoading(false);
      })
      .catch(err => {
        if (cancelled) return;
        console.error('[useWeatherForecast] Error:', err);
        setError(err.message || 'Failed to fetch weather forecast');
        setLoading(false);
      });
    
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lat, lon, enabled, reloadKey]);
  
  return {
    data,
    loading,
    error,
    isCached: data?.source === 'cache',
    refetch,
  };
}
