import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { 
  Sun, Cloud, CloudRain, Snowflake, Droplets, Wind, 
  CloudFog, CloudSnow, CloudLightning, CloudDrizzle, 
  RefreshCw, Loader2, AlertCircle, ExternalLink, ChevronDown, ChevronUp,
  Thermometer, Sprout, Beaker, MapPin, Info
} from 'lucide-react';
import { GlassCard } from './GlassCard';
import { Badge } from './Badge';
import type { WeatherDay } from '../../types';
import { useLanguage } from '../../i18n/LanguageContext';
import { useWeatherForecast } from '../../hooks/useWeatherForecast';
import { codeToHumanText } from '../../services/openMeteo';

interface WeatherWidgetProps {
  // === Источник данных ===
  // Вариант 1: реальный (рекомендуется) — передаём координаты
  lat?: number;
  lon?: number;
  // Вариант 2: legacy — готовый массив прогноза (используется только как fallback)
  forecast?: WeatherDay[];
  
  title?: string;
  // Подпись локации, для которой берётся прогноз (например, "Каршинский район")
  locationLabel?: string;
  // показывать ли расширенную панель (current + agro sensors)
  expanded?: boolean;
}

// =====================================================================
// ИКОНКИ ПОГОДЫ — поддерживаем как WMO-коды, так и legacy WeatherDescription
// =====================================================================
function pickIcon(code: number | undefined, fallback: WeatherDay['description'] = 'sunny') {
  if (code === undefined) {
    return ICONS_BY_DESC[fallback] ?? ICONS_BY_DESC.sunny;
  }
  if (code === 0 || code === 1) return { Icon: Sun, color: 'text-amber-400' };
  if (code <= 3) return { Icon: Cloud, color: 'text-slate-400' };
  if (code === 45 || code === 48) return { Icon: CloudFog, color: 'text-slate-300' };
  if (code >= 51 && code <= 57) return { Icon: CloudDrizzle, color: 'text-blue-300' };
  if (code >= 61 && code <= 67) return { Icon: CloudRain, color: 'text-blue-400' };
  if (code >= 71 && code <= 77) return { Icon: CloudSnow, color: 'text-cyan-300' };
  if (code >= 80 && code <= 82) return { Icon: CloudRain, color: 'text-blue-500' };
  if (code === 85 || code === 86) return { Icon: CloudSnow, color: 'text-cyan-400' };
  if (code >= 95) return { Icon: CloudLightning, color: 'text-purple-400' };
  return { Icon: Cloud, color: 'text-slate-400' };
}

const ICONS_BY_DESC = {
  sunny:  { Icon: Sun, color: 'text-amber-400' },
  cloudy: { Icon: Cloud, color: 'text-slate-400' },
  rainy:  { Icon: CloudRain, color: 'text-blue-400' },
  snowy:  { Icon: Snowflake, color: 'text-cyan-300' },
} as const;

const WeatherIcon: React.FC<{ 
  code?: number; 
  desc?: WeatherDay['description']; 
  className?: string;
}> = ({ code, desc, className = "w-8 h-8" }) => {
  const { Icon, color } = pickIcon(code, desc);
  return <Icon className={`${className} ${color}`} />;
};

// =====================================================================
// MAIN
// =====================================================================
export const WeatherWidget: React.FC<WeatherWidgetProps> = ({ 
  lat, lon, forecast: legacyForecast, title, locationLabel, expanded: initialExpanded = false 
}) => {
  const { t, language } = useLanguage();
  const [expanded, setExpanded] = useState(initialExpanded);
  const [showCoordsTip, setShowCoordsTip] = useState(false);
  
  const useReal = lat !== undefined && lon !== undefined;
  const { data, loading, error, isCached, refetch } = useWeatherForecast(lat, lon, useReal);
  
  // Определяем эффективный массив дней
  // Если есть реальные данные → используем их, иначе fallback на legacy
  const days: WeatherDay[] = data?.daily ?? legacyForecast ?? [];
  
  const dayNames = {
    uz: ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'],
    ru: ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'],
  };
  
  // Сколько дней показывать в строке (compact = 7, иначе все)
  const visibleDays = expanded || days.length <= 7 ? days : days.slice(0, 7);
  
  return (
    <GlassCard>
      {/* === HEADER === */}
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          {data?.current ? (
            <WeatherIcon code={data.current.weather_code} className="w-9 h-9 flex-shrink-0" />
          ) : (
            <Sun className="text-amber-400 w-7 h-7 flex-shrink-0" />
          )}
          <div className="min-w-0">
            <h3 className="text-lg font-semibold text-white flex items-center gap-2 truncate">
              {title || t('district.weatherForecast')}
            </h3>
            {data?.current && (
              <p className="text-xs text-slate-400 mt-0.5">
                {Math.round(data.current.temp)}°C · {codeToHumanText(data.current.weather_code, language)}
                {' · '}
                <span className="text-slate-500">
                  {language === 'uz' ? 'his etadi' : 'ощущается'} {Math.round(data.current.apparent_temp)}°
                </span>
              </p>
            )}
          </div>
        </div>
        
        <div className="flex items-center gap-2">
          {useReal && (
            <>
              {loading && (
                <Badge variant="info" className="text-[10px]">
                  <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                  {t('common.loading')}
                </Badge>
              )}
              {!loading && data && !error && (
                <Badge variant="success" className="text-[10px]">
                  ● {language === 'uz' ? 'Real' : 'Реал.'}
                </Badge>
              )}
              {error && (
                <Badge variant="danger" className="text-[10px]">
                  <AlertCircle className="w-3 h-3 mr-1" />
                  {language === 'uz' ? 'Xato' : 'Ошибка'}
                </Badge>
              )}
              <button 
                onClick={refetch} 
                disabled={loading}
                title={language === 'uz' ? 'Yangilash' : 'Обновить'}
                className="p-1.5 rounded-lg bg-slate-800/50 hover:bg-slate-700/60 border border-slate-700/50 disabled:opacity-40 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-slate-400 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </>
          )}
        </div>
      </div>
      
      {/* === LOCATION & COORDS — гарантия что прогноз именно для нужной точки === */}
      {useReal && data && (
        <div className="mb-4 px-3 py-2 rounded-lg bg-emerald-500/5 border border-emerald-500/20">
          <div className="flex items-start gap-2 flex-wrap">
            <MapPin className="w-3.5 h-3.5 text-emerald-400 mt-0.5 flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="text-xs text-slate-300 leading-tight">
                {locationLabel && (
                  <span className="font-medium text-slate-200">{locationLabel} · </span>
                )}
                <span className="font-mono text-emerald-300">
                  {data.requested.lat.toFixed(4)}°N, {data.requested.lon.toFixed(4)}°E
                </span>
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5 flex items-center gap-1">
                <span>
                  {language === 'uz' 
                    ? `Model katakchasi: ${data.gridCell.lat.toFixed(3)}°N, ${data.gridCell.lon.toFixed(3)}°E`
                    : `Ячейка модели: ${data.gridCell.lat.toFixed(3)}°N, ${data.gridCell.lon.toFixed(3)}°E`}
                  {data.gridCell.elevation !== undefined && ` · ${Math.round(data.gridCell.elevation)} m`}
                  {' · '}
                  <span className={data.gridDistanceKm <= 5 ? 'text-emerald-400' : data.gridDistanceKm <= 15 ? 'text-amber-400' : 'text-orange-400'}>
                    Δ {data.gridDistanceKm} km
                  </span>
                </span>
                <button
                  type="button"
                  onMouseEnter={() => setShowCoordsTip(true)}
                  onMouseLeave={() => setShowCoordsTip(false)}
                  onClick={() => setShowCoordsTip(v => !v)}
                  className="text-slate-500 hover:text-slate-300 transition-colors"
                  title={language === 'uz' ? 'Tafsilot' : 'Подробнее'}
                >
                  <Info className="w-3 h-3" />
                </button>
              </div>
              {showCoordsTip && (
                <div className="mt-2 p-2 rounded border text-[10px] leading-relaxed" style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-default)', color: 'var(--fg-secondary)' }}>
                  {language === 'uz'
                    ? 'Open-Meteo global modellardan foydalanadi (ECMWF, GFS, ICON), ularda 9-25 km panjara mavjud. Bu prognoz aniq soʻralgan nuqta uchun, lekin maʼlumotlar eng yaqin model katakchasidan olinadi (Δ — ular orasidagi masofa).'
                    : 'Open-Meteo использует глобальные модели (ECMWF, GFS, ICON) с шагом сетки 9-25 км. Прогноз — для запрошенной точки, но данные берутся из ближайшей ячейки модели (Δ — расстояние между ними).'}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      
      {/* === ERROR STATE === */}
      {error && useReal && !data && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-center">
          <AlertCircle className="w-8 h-8 text-red-400 mx-auto mb-2" />
          <p className="text-sm text-red-300">{error}</p>
          <button 
            onClick={refetch}
            className="mt-3 px-3 py-1.5 text-xs bg-red-500/20 hover:bg-red-500/30 text-red-300 rounded-lg border border-red-500/40 transition-colors"
          >
            {language === 'uz' ? 'Qayta urinish' : 'Попробовать снова'}
          </button>
        </div>
      )}
      
      {/* === EXPANDED: AGRO SENSORS (виртуальные из модели) === */}
      {expanded && data?.modelSensors && (
        <div className="mb-5 p-3 rounded-xl bg-slate-800/40 border border-slate-700/40">
          <div className="text-[10px] uppercase tracking-wider text-slate-500 mb-2.5">
            {language === 'uz' ? 'Hozirgi sharoit (model)' : 'Текущие условия (модель)'}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="flex items-center gap-1.5">
              <Thermometer className="w-3.5 h-3.5 text-amber-400" />
              <div>
                <div className="text-slate-500 text-[10px]">
                  {language === 'uz' ? 'Tuproq harorat' : 'Темп. почвы'}
                </div>
                <div className="font-bold text-white">{data.modelSensors.soil_temp}°C</div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <Droplets className="w-3.5 h-3.5 text-blue-400" />
              <div>
                <div className="text-slate-500 text-[10px]">
                  {language === 'uz' ? 'Tuproq namlik' : 'Влажность почвы'}
                </div>
                <div className="font-bold text-white">{data.modelSensors.soil_moisture}%</div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <Sprout className="w-3.5 h-3.5 text-emerald-400" />
              <div>
                <div className="text-slate-500 text-[10px]" title="Эталонная эвапотранспирация (FAO-56)">
                  ET₀
                </div>
                <div className="font-bold text-white">{data.modelSensors.et0} mm</div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <Beaker className="w-3.5 h-3.5 text-purple-400" />
              <div>
                <div className="text-slate-500 text-[10px]" title="Vapour Pressure Deficit">
                  VPD
                </div>
                <div className="font-bold text-white">{data.modelSensors.vpd} kPa</div>
              </div>
            </div>
          </div>
        </div>
      )}
      
      {/* === FORECAST GRID === */}
      {days.length > 0 && (
        <div className={`grid gap-2 ${
          visibleDays.length <= 7 ? 'grid-cols-7' 
          : visibleDays.length <= 14 ? 'grid-cols-7 lg:grid-cols-14' 
          : 'grid-cols-7'
        }`}>
          {visibleDays.map((day, idx) => {
            const date = new Date(day.date);
            const dayName = dayNames[language][date.getDay()];
            const dayNum = date.getDate();
            const code = day.weather_code;
            
            return (
              <motion.div
                key={day.date}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.03 }}
                title={code !== undefined ? codeToHumanText(code, language) : undefined}
                className={`p-2.5 rounded-xl text-center transition-all hover:scale-[1.05] cursor-pointer ${
                  idx === 0 
                    ? 'bg-emerald-500/10 border border-emerald-500/30 shadow-[0_0_12px_rgba(16,185,129,0.15)]' 
                    : 'bg-slate-800/40 border border-slate-700/30 hover:border-slate-600/50'
                }`}
              >
                <div className={`text-[10px] font-medium mb-1 ${idx === 0 ? 'text-emerald-400' : 'text-slate-400'}`}>
                  {dayName}
                </div>
                <div className={`text-sm font-bold mb-1.5 ${idx === 0 ? 'text-emerald-300' : 'text-slate-300'}`}>
                  {dayNum}
                </div>
                
                <div className="flex justify-center mb-1.5">
                  <WeatherIcon code={code} desc={day.description} className="w-5 h-5" />
                </div>
                
                <div className="text-xs font-bold text-white leading-tight">
                  {Math.round(day.temp_max)}°
                </div>
                <div className="text-[10px] text-slate-500 leading-tight">
                  {Math.round(day.temp_min)}°
                </div>
                
                {day.precipitation > 0 && (
                  <div className="mt-1.5 flex items-center justify-center gap-0.5 text-blue-400">
                    <Droplets className="w-2.5 h-2.5" />
                    <span className="text-[9px] font-medium">{day.precipitation}</span>
                  </div>
                )}
                
                {day.wind_speed > 4 && (
                  <div className="mt-0.5 flex items-center justify-center gap-0.5 text-slate-400">
                    <Wind className="w-2.5 h-2.5" />
                    <span className="text-[9px]">{day.wind_speed}</span>
                  </div>
                )}
              </motion.div>
            );
          })}
        </div>
      )}
      
      {/* === FOOTER: expand toggle + attribution (CC BY 4.0) === */}
      {(days.length > 7 || data) && (
        <div className="mt-4 pt-3 border-t border-slate-700/30 flex items-center justify-between gap-3 flex-wrap">
          {days.length > 7 && (
            <button
              onClick={() => setExpanded(e => !e)}
              className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 transition-colors"
            >
              {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              {expanded 
                ? (language === 'uz' ? '7 kun koʻrsat' : 'Показать 7 дней')
                : (language === 'uz' ? `${days.length} kun va batafsil` : `Все ${days.length} дней + детали`)}
            </button>
          )}
          
          {/* Attribution — обязательное требование лицензии Open-Meteo CC BY 4.0 */}
          {data && (
            <a 
              href="https://open-meteo.com/" 
              target="_blank" 
              rel="noopener noreferrer"
              className="flex items-center gap-1 text-[10px] text-slate-500 hover:text-slate-300 transition-colors ml-auto"
              title="Лицензия CC BY 4.0 требует указания источника"
            >
              {language === 'uz' ? 'Maʼlumot' : 'Данные'}: Open-Meteo
              <ExternalLink className="w-2.5 h-2.5" />
              {isCached && (
                <span className="ml-1 text-slate-600">· {language === 'uz' ? 'kesh' : 'кеш'}</span>
              )}
            </a>
          )}
        </div>
      )}
    </GlassCard>
  );
};
