import React from 'react';
import { motion } from 'framer-motion';
import {
  Snowflake, Droplets, Sprout, Beaker, Waves, Leaf, TrendingUp, Award,
  AlertTriangle, Brain, Loader2,
} from 'lucide-react';
import { GlassCard } from '../ui/GlassCard';
import { AgroInsightTile, RISK_LABELS_RU, RISK_LABELS_UZ } from './AgroInsightTile';
import { VpdGauge } from './VpdGauge';
import { GddTimeline } from './GddTimeline';
import { useAgroAnalytics } from '../../hooks/useAgroAnalytics';
import { useDerivedVersion } from '../../hooks/useDerivedVersion';
import { useLanguage } from '../../i18n/LanguageContext';
import { generateAlertsForPlot } from '../../utils/alertGenerator';
import { derivePlotMetrics } from '../../utils/derivedState';
import { aggregateAgroAnalytics } from '../../utils/agroAnalytics';
import type { Plot } from '../../types';

// =============================================================
// AgroAnalyticsPanel — главная панель агро-аналитики (для PlotDetail).
// 
// Содержит все 8 показателей в виде красивых карточек:
//   - Frost Protection      ❄️
//   - Smart Irrigation      💧
//   - VPD                   🌬️
//   - GDD + вредители       🌱🐛
//   - EC Leaching           🧪
//   - Salinity              🌊
//   - Carbon Credits        🍃
//   - Benchmark Score       🏆
// =============================================================

interface AgroAnalyticsPanelProps {
  plot: Plot;
}

export const AgroAnalyticsPanel: React.FC<AgroAnalyticsPanelProps> = ({ plot }) => {
  const { language } = useLanguage();
  const a = useAgroAnalytics(plot);
  const RISK_LABELS = language === 'uz' ? RISK_LABELS_UZ : RISK_LABELS_RU;
  
  if (a.loading && !a.frost) {
    return (
      <GlassCard>
        <div className="flex items-center justify-center py-12 gap-3" style={{ color: 'var(--fg-muted)' }}>
          <Loader2 className="w-5 h-5 animate-spin" />
          <span>{language === 'uz' ? 'Agro-tahlil yuklanmoqda...' : 'Загрузка агро-аналитики...'}</span>
        </div>
      </GlassCard>
    );
  }
  
  return (
    <div className="space-y-6">
      {/* === ЗАГОЛОВОК + BENCHMARK === */}
      <GlassCard>
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-gradient-to-br from-emerald-500/20 to-blue-500/20 border border-emerald-500/30">
              <Brain className="w-6 h-6 text-emerald-400" />
            </div>
            <div>
              <h2 className="text-xl font-bold" style={{ color: 'var(--fg-primary)' }}>
                {language === 'uz' ? 'Aqlli agro-tahlil' : 'Умная агро-аналитика'}
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--fg-muted)' }}>
                {language === 'uz'
                  ? 'Sensorlar + Ob-havo + Sun\'iy yo\'ldosh + Dehqon kundaligi'
                  : 'Датчики + Погода + Спутник + Дневник фермера'}
                {!a.hasRealWeather && ' · ' + (language === 'uz' ? 'Demo' : 'Демо-данные')}
              </p>
              {plot.activityLog && plot.activityLog.length > 0 && (
                <div className="text-[10px] mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  {language === 'uz'
                    ? `Dehqon kundaligidan ${plot.activityLog.length} yozuv hisobga olindi`
                    : `Учтено ${plot.activityLog.length} записей дневника`}
                </div>
              )}
            </div>
          </div>
          
          {/* Benchmark Score */}
          <div className="flex items-center gap-3 px-4 py-2.5 rounded-xl border"
            style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-default)' }}>
            <Award className="w-5 h-5 text-amber-400" />
            <div>
              <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--fg-subtle)' }}>
                {language === 'uz' ? 'Reyting' : 'Рейтинг'}
              </div>
              <div className="flex items-baseline gap-1">
                <span className="text-2xl font-extrabold text-emerald-400">{a.benchmark.grade}</span>
                <span className="text-sm font-bold" style={{ color: 'var(--fg-primary)' }}>
                  {a.benchmark.total}<span className="text-xs" style={{ color: 'var(--fg-subtle)' }}>/100</span>
                </span>
              </div>
            </div>
          </div>
        </div>
      </GlassCard>
      
      {/* === ОСНОВНЫЕ ПОКАЗАТЕЛИ — 4 карточки в ряд === */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Frost */}
        {a.frost && (
          <AgroInsightTile
            icon={Snowflake}
            title={language === 'uz' ? 'Ayoz xavfi' : 'Угроза заморозка'}
            value={a.frost.level === 'safe' ? RISK_LABELS.safe : `${a.frost.forecastMinTemp}°C`}
            unit={a.frost.level === 'safe' ? undefined : (language === 'uz' ? 'minimal' : 'минимум')}
            level={a.frost.level}
            recommendation={language === 'uz' ? a.frost.recommendation_uz : a.frost.recommendation_ru}
            metrics={[
              { label: language === 'uz' ? 'Shudring nuqtasi' : 'Точка росы', value: `${a.frost.dewPoint}°C` },
            ]}
          />
        )}
        
        {/* Irrigation */}
        {a.irrigation && (
          <AgroInsightTile
            icon={Droplets}
            title={language === 'uz' ? 'Sugʻorish' : 'Полив'}
            value={a.irrigation.daysRemaining > 0 ? `${a.irrigation.daysRemaining}` : '0'}
            unit={language === 'uz' ? 'kun qoldi' : 'дн. запаса'}
            level={a.irrigation.level}
            recommendation={language === 'uz' ? a.irrigation.recommendation_uz : a.irrigation.recommendation_ru}
            metrics={[
              { label: language === 'uz' ? 'Norma' : 'Норма', value: `${a.irrigation.recommendedM3PerHa} m³/ha` },
              { label: language === 'uz' ? 'Jami' : 'Всего', value: `${a.irrigation.totalM3.toLocaleString()} m³` },
            ]}
          />
        )}
        
        {/* Salinity */}
        {a.salinity && (
          <AgroInsightTile
            icon={Waves}
            title={language === 'uz' ? 'Shoʻrlanish' : 'Засоление'}
            value={`${a.salinity.currentEC}`}
            unit="mS/cm"
            level={a.salinity.level}
            recommendation={language === 'uz' ? a.salinity.recommendation_uz : a.salinity.recommendation_ru}
            metrics={[
              { label: language === 'uz' ? 'Maqsad' : 'Цель', value: `${a.salinity.targetEC} mS/cm` },
              ...(a.salinity.washingM3PerHa > 0
                ? [{ label: language === 'uz' ? 'Yuvish' : 'Промывка', value: `${a.salinity.washingM3PerHa} m³/ha` }]
                : []),
            ]}
          />
        )}
        
        {/* Carbon */}
        {a.carbon && (
          <AgroInsightTile
            icon={Leaf}
            title={language === 'uz' ? 'Karbon kreditlari' : 'Углеродные кредиты'}
            value={`${a.carbon.credits_tCO2}`}
            unit={language === 'uz' ? 't CO₂' : 'т CO₂'}
            level={a.carbon.level}
            recommendation={
              a.carbon.level === 'critical'
                ? (language === 'uz'
                    ? `Suv koʻp ishlatildi (${a.carbon.actualUsed_m3.toLocaleString()} m³ vs ${a.carbon.naiveExpected_m3.toLocaleString()} m³ norma). Sugʻorishni optimizatsiya qiling.`
                    : `Перерасход воды (${a.carbon.actualUsed_m3.toLocaleString()} м³ vs ${a.carbon.naiveExpected_m3.toLocaleString()} м³ нормы). Оптимизируйте полив.`)
                : a.carbon.waterSaved_m3 > 0
                  ? (language === 'uz'
                      ? `${a.carbon.daysInSeason} kun ichida ${a.carbon.waterSaved_m3.toLocaleString()} m³ suv tejaldi (~$${a.carbon.estimatedValueUSD}).`
                      : `За ${a.carbon.daysInSeason} дн. сэкономлено ${a.carbon.waterSaved_m3.toLocaleString()} м³ воды (~$${a.carbon.estimatedValueUSD}).`)
                  : (language === 'uz'
                      ? `Hali tejash yoʻq — sugʻorish davom etmoqda.`
                      : `Пока без экономии — полив продолжается.`)
            }
            metrics={[
              { label: language === 'uz' ? 'Ishlatildi' : 'Использовано', value: `${(a.carbon.actualUsed_m3 / 1000).toFixed(1)}k m³` },
              { label: language === 'uz' ? 'Norma' : 'Норма', value: `${(a.carbon.naiveExpected_m3 / 1000).toFixed(1)}k m³` },
              { label: language === 'uz' ? 'Tejaldi' : 'Сэконом.', value: `${(a.carbon.waterSaved_m3 / 1000).toFixed(1)}k m³` },
              { label: language === 'uz' ? 'Qiymati' : 'Стоимость', value: `$${a.carbon.estimatedValueUSD}` },
            ]}
          />
        )}
      </div>
      
      {/* === EC LEACHING — отдельный алерт если обнаружено === */}
      {a.leaching?.detected && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <GlassCard className={`!p-4 border-l-4 ${a.leaching.level === 'critical' ? 'border-l-red-500' : 'border-l-amber-500'}`}>
            <div className="flex items-start gap-4">
              <div className={`p-3 rounded-xl ${a.leaching.level === 'critical' ? 'bg-red-500/15' : 'bg-amber-500/15'}`}>
                <Beaker className={`w-6 h-6 ${a.leaching.level === 'critical' ? 'text-red-400' : 'text-amber-400'}`} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-base font-bold" style={{ color: 'var(--fg-primary)' }}>
                    {language === 'uz' ? 'Oʻgʻit yuvilishi aniqlandi' : 'Обнаружено вымывание удобрений'}
                  </span>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase
                    ${a.leaching.level === 'critical' ? 'bg-red-500/20 text-red-400' : 'bg-amber-500/20 text-amber-400'}`}>
                    {RISK_LABELS[a.leaching.level]}
                  </span>
                </div>
                <p className="text-sm" style={{ color: 'var(--fg-secondary)' }}>
                  {language === 'uz' ? a.leaching.recommendation_uz : a.leaching.recommendation_ru}
                </p>
              </div>
            </div>
          </GlassCard>
        </motion.div>
      )}
      
      {/* === GDD + ВРЕДИТЕЛИ === */}
      {a.gdd && (
        <GlassCard>
          <GddTimeline analysis={a.gdd} crop={plot.crop} language={language} />
        </GlassCard>
      )}
      
      {/* === VPD GAUGE === */}
      {a.vpd && (
        <GlassCard>
          <VpdGauge analysis={a.vpd} language={language} crop={plot.crop} />
        </GlassCard>
      )}
      
      {/* === BENCHMARK BREAKDOWN === */}
      <GlassCard>
        <div className="flex items-center gap-3 mb-4">
          <Award className="w-5 h-5 text-amber-400" />
          <h3 className="text-base font-semibold" style={{ color: 'var(--fg-primary)' }}>
            {language === 'uz' ? 'Reyting tafsiloti' : 'Детализация рейтинга'}
          </h3>
          <span className="text-xs ml-auto" style={{ color: 'var(--fg-subtle)' }}>
            {a.benchmark.total}/100
          </span>
        </div>
        <div className="space-y-2.5">
          {[
            { label: 'NDVI',
              uz: 'Yashil massa',
              ru: 'Зелёная масса',
              v: a.benchmark.ndviScore, max: 30, color: '#10B981' },
            { label: 'Water',
              uz: 'Suv samaradorligi',
              ru: 'Эффективность воды',
              v: a.benchmark.waterScore, max: 30, color: '#3B82F6' },
            { label: 'Sensors',
              uz: 'Sensorlar normada',
              ru: 'Датчики в норме',
              v: a.benchmark.sensorScore, max: 25, color: '#F59E0B' },
            { label: 'Alerts',
              uz: 'Ogohlantirishlar yoʻq',
              ru: 'Нет тревог',
              v: a.benchmark.alertScore, max: 15, color: '#A855F7' },
          ].map((row, i) => (
            <div key={i} className="space-y-1">
              <div className="flex items-baseline justify-between text-xs">
                <span style={{ color: 'var(--fg-secondary)' }}>{language === 'uz' ? row.uz : row.ru}</span>
                <span className="font-bold" style={{ color: 'var(--fg-primary)' }}>
                  {row.v}<span className="text-[10px]" style={{ color: 'var(--fg-subtle)' }}>/{row.max}</span>
                </span>
              </div>
              <div className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--bg-elevated)' }}>
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${(row.v / row.max) * 100}%` }}
                  transition={{ duration: 0.7, delay: i * 0.1 }}
                  className="h-full rounded-full"
                  style={{ background: row.color }}
                />
              </div>
            </div>
          ))}
        </div>
      </GlassCard>
    </div>
  );
};

// =====================================================================
// AgroRisksList — компактный список ключевых рисков для Farmer/District
// =====================================================================
interface AgroRisksListProps {
  plots: Plot[];
  language: 'uz' | 'ru';
  /** Обработчик клика по полю */
  onPlotClick?: (plotId: string) => void;
  /** Лимит показываемых полей */
  limit?: number;
}

interface RiskRow {
  plot: Plot;
  risks: { type: string; icon: React.ComponentType<any>; level: 'warning' | 'critical'; label: string }[];
}

export const AgroRisksList: React.FC<AgroRisksListProps> = ({
  plots, language, onPlotClick, limit = 5,
}) => {
  // Собираем риски через автогенератор алертов (от реальных sensors+satellite)
  const rows: RiskRow[] = plots
    .map(plot => {
      const alerts = generateAlertsForPlot(plot);
      const risks: RiskRow['risks'] = alerts.map(a => {
        const iconMap: Record<string, React.FC<any>> = {
          frost: Snowflake, water: Droplets, pest: Sprout,
          disease: Sprout, soil: Waves, weather: Snowflake,
        };
        return {
          type: a.type,
          icon: iconMap[a.type] || AlertTriangle,
          level: a.level === 'critical' ? 'critical' : 'warning',
          label: language === 'uz' ? a.message_uz : a.message_ru,
        };
      });
      return { plot, risks };
    })
    .filter(r => r.risks.length > 0)
    .sort((a, b) => {
      const aCrit = a.risks.filter(r => r.level === 'critical').length;
      const bCrit = b.risks.filter(r => r.level === 'critical').length;
      if (aCrit !== bCrit) return bCrit - aCrit;
      return b.risks.length - a.risks.length;
    })
    .slice(0, limit);
  
  if (rows.length === 0) {
    return (
      <div className="flex items-center justify-center py-8 px-4 rounded-xl border"
        style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}>
        <div className="text-center">
          <Award className="w-8 h-8 text-emerald-400 mx-auto mb-2" />
          <p className="text-sm font-medium" style={{ color: 'var(--fg-primary)' }}>
            {language === 'uz' ? 'Hech qanday muhim xavf yoʻq' : 'Серьёзных рисков не обнаружено'}
          </p>
          <p className="text-xs mt-1" style={{ color: 'var(--fg-subtle)' }}>
            {language === 'uz' ? 'Barcha yerlar normada' : 'Все поля в норме'}
          </p>
        </div>
      </div>
    );
  }
  
  return (
    <div className="space-y-2">
      {rows.map((row, idx) => (
        <motion.div
          key={row.plot.id}
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: idx * 0.05 }}
          onClick={() => onPlotClick?.(row.plot.id)}
          className="flex items-center gap-3 p-3 rounded-xl border backdrop-blur-md cursor-pointer transition-all hover:scale-[1.01] hover:shadow-md"
          style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-default)' }}
        >
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1.5">
              <AlertTriangle className={`w-3.5 h-3.5 flex-shrink-0
                ${row.risks.some(r => r.level === 'critical') ? 'text-red-400' : 'text-amber-400'}`} />
              <span className="text-sm font-semibold truncate" style={{ color: 'var(--fg-primary)' }}>
                {language === 'uz' ? row.plot.name_uz : row.plot.name_ru}
              </span>
              <span className="text-[10px]" style={{ color: 'var(--fg-subtle)' }}>
                · {row.plot.area_ha} ha
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {row.risks.map((r, i) => {
                const Icon = r.icon;
                return (
                  <span
                    key={i}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium border
                      ${r.level === 'critical'
                        ? 'bg-red-500/15 text-red-400 border-red-500/30'
                        : 'bg-amber-500/15 text-amber-400 border-amber-500/30'}`}
                  >
                    <Icon className="w-3 h-3" />
                    {r.label}
                  </span>
                );
              })}
            </div>
          </div>
        </motion.div>
      ))}
    </div>
  );
};

// =====================================================================
// AgroSummaryStrip — горизонтальная "лента" агрегированных метрик
// (для Region/District: 4 счётчика в ряд)
// =====================================================================
interface AgroSummaryStripProps {
  plots: Plot[];
  language: 'uz' | 'ru';
}

export const AgroSummaryStrip: React.FC<AgroSummaryStripProps> = ({ plots, language }) => {
  // Подписка на обновления Sentinel cache — если пришли новые NDVI/NDMI,
  // satellite-алерты должны пересчитаться даже при стабильной ссылке `plots`.
  const derivedVersion = useDerivedVersion();
  const aggregate = React.useMemo(() => {
    let frost = 0, water = 0, pest = 0, salinity = 0;

    for (const p of plots) {
      // Передаём метрики, чтобы блок satellite-алертов (NDVI/NDMI) тоже учитывался.
      const m = derivePlotMetrics(p);
      const alerts = generateAlertsForPlot(p, m);
      for (const a of alerts) {
        if (a.type === 'frost') frost++;
        else if (a.type === 'water') water++;
        else if (a.type === 'pest') pest++;
        else if (a.type === 'soil' && a.message_ru.toLowerCase().includes('засол')) salinity++;
      }
    }
    // Углеродные кредиты (т CO₂) и сэкономленная вода (м³) — из единого агрегатора,
    // того же, что питает DistrictBenchmarkTable (источник истины по activityLog).
    const agro = aggregateAgroAnalytics(plots);
    return {
      frost, water, pest, salinity,
      totalCarbon: agro.totalCarbonCredits_t,
      totalWaterSaved: agro.totalWaterSaved_m3,
      total: plots.length,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plots, derivedVersion]);
  
  const items = [
    {
      icon: Snowflake, color: '#3B82F6',
      label: language === 'uz' ? 'Ayoz xavfi' : 'Угроза заморозка',
      value: aggregate.frost, total: aggregate.total,
      level: aggregate.frost > 0 ? 'warning' : 'safe',
    },
    {
      icon: Droplets, color: '#06B6D4',
      label: language === 'uz' ? 'Sugʻorish zarur' : 'Требуется полив',
      value: aggregate.water, total: aggregate.total,
      level: aggregate.water > 5 ? 'critical' : aggregate.water > 0 ? 'warning' : 'safe',
    },
    {
      icon: Sprout, color: '#F59E0B',
      label: language === 'uz' ? 'Zararkunanda xavfi' : 'Угроза вредителей',
      value: aggregate.pest, total: aggregate.total,
      level: aggregate.pest > 3 ? 'critical' : aggregate.pest > 0 ? 'warning' : 'safe',
    },
    {
      icon: Waves, color: '#A855F7',
      label: language === 'uz' ? 'Shoʻrlangan' : 'Засоленных полей',
      value: aggregate.salinity, total: aggregate.total,
      level: aggregate.salinity > 5 ? 'critical' : aggregate.salinity > 0 ? 'warning' : 'safe',
    },
    {
      icon: Leaf, color: '#10B981',
      label: language === 'uz' ? 'Karbon kreditlari' : 'Углерод. кредиты',
      value: aggregate.totalCarbon, isFloat: true, unit: language === 'uz' ? 't CO₂' : 'т CO₂',
      level: 'safe',
    },
    {
      icon: TrendingUp, color: '#10B981',
      label: language === 'uz' ? 'Suv tejaldi' : 'Сэкономлено воды',
      value: aggregate.totalWaterSaved, isInt: true, unit: 'm³',
      level: 'safe',
    },
  ];
  
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
      {items.map((item, idx) => {
        const Icon = item.icon;
        const ringColor =
          item.level === 'critical' ? 'border-red-500/40 bg-red-500/5'
          : item.level === 'warning' ? 'border-amber-500/40 bg-amber-500/5'
          : 'border-emerald-500/30 bg-emerald-500/5';
        
        const formatted = item.isInt
          ? (item.value as number).toLocaleString()
          : item.isFloat
          ? (item.value as number).toFixed(2)
          : `${item.value}${item.total !== undefined ? ` / ${item.total}` : ''}`;
        
        return (
          <motion.div
            key={idx}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: idx * 0.05 }}
            className={`p-3 rounded-xl border backdrop-blur-md ${ringColor}`}
          >
            <div className="flex items-center gap-2 mb-1.5">
              <Icon className="w-4 h-4 flex-shrink-0" style={{ color: item.color }} />
              <span className="text-[10px] font-medium uppercase tracking-wider truncate"
                style={{ color: 'var(--fg-muted)' }}>
                {item.label}
              </span>
            </div>
            <div className="flex items-baseline gap-1">
              <span className="text-xl font-bold" style={{ color: 'var(--fg-primary)' }}>
                {formatted}
              </span>
              {item.unit && (
                <span className="text-[10px]" style={{ color: 'var(--fg-subtle)' }}>{item.unit}</span>
              )}
            </div>
          </motion.div>
        );
      })}
    </div>
  );
};
