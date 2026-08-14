import React, { useMemo, useState } from 'react';
import { useParams, Navigate, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { 
  Tractor, MapPin, TrendingUp, Bell, Activity, Phone, Mail, Star, AlertTriangle, AlertCircle, Plus, BookOpen, Stethoscope
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { GlassCard } from '../../components/ui/GlassCard';
import { Badge } from '../../components/ui/Badge';
import { StatCard } from '../../components/ui/StatCard';
import { PlotCard } from '../../components/ui/PlotCard';
import { LeafletMap, type MapPolygon } from '../../components/map/LeafletMap';
import { WeatherWidget } from '../../components/ui/WeatherWidget';
import { useData } from '../../store/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { aggregateFarmer, derivePlotMetrics, ndviColor as ndviColorClass } from '../../utils/derivedState';
import { generateAlertsForPlots } from '../../utils/alertGenerator';
import { useDerivedVersion } from '../../hooks/useDerivedVersion';
import { AgroRisksList, AgroSummaryStrip } from '../../components/agro/AgroAnalyticsPanel';
import { AgroAISummary } from '../../components/agro/AgroAISummary';
import { ActivityLogger } from '../../components/activity/ActivityLogger';
import { IrrigationQueuePanel } from '../../components/irrigation/IrrigationQueuePanel';

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.08 } }
};

const itemVariants: any = {
  hidden: { y: 20, opacity: 0 },
  visible: { y: 0, opacity: 1, transition: { type: 'spring', stiffness: 100 } }
};

export const FarmerDashboard: React.FC = () => {
  const { farmId } = useParams<{ farmId: string }>();
  const { language, t } = useLanguage();
  const navigate = useNavigate();
  const data = useData();
  const { user } = useAuth();
  useDerivedVersion();
  const [loggerOpen, setLoggerOpen] = useState(false);
  
  const farm = data.farms.find(f => f.id === farmId);
  const plots = data.plots.filter(p => p.farmId === farmId);
  // Все районы где находятся земли фермера
  const farmerDistricts = farm ? data.getDistrictsForFarmer(farm.id) : [];
  const district = farmerDistricts[0] ?? null;
  // Алерты автоматически генерируются из реальных данных
  const alerts = generateAlertsForPlots(plots);

  // === Агроном: проверка доступа ===
  // Если пользователь — агроном, он может смотреть только своих фермеров.
  // Также для агронома мы скрываем FAB дневника и блокируем ActivityLogger.
  const isAgronomist = user?.role === 'agronomist';
  const agronomistHasAccess = isAgronomist
    ? (farm ? (user?.assignedFarmIds?.includes(farm.id) ?? false) : false)
    : true;

  // Список советов агронома по всем плотам фермера (для агрегированного блока).
  const farmerAdvice = useMemo(
    () => farmId ? data.getAdviceForFarmer(farmId) : [],
    [farmId, data]
  );
  const recentAdvice = farmerAdvice.slice(0, 5);

  if (!farm) return <Navigate to="/login" replace />;
  if (isAgronomist && !agronomistHasAccess) return <Navigate to="/agronomist/dashboard" replace />;
  
  // === DERIVED: единый источник истины для всех метрик фермера ===
  const farmerAgg = aggregateFarmer(plots);
  
  const polygons: MapPolygon[] = plots.map(p => {
    const m = derivePlotMetrics(p);
    return {
      id: p.id,
      name: language === 'uz' ? p.name_uz : p.name_ru,
      coordinates: p.polygon,
      status: m.status,                                  // ← derived
      navigateTo: `/plot/${p.id}`,
      tooltip: (
        <div className="text-xs">
          <div className="font-bold">{language === 'uz' ? p.name_uz : p.name_ru}</div>
          <div>{t(`crop.${p.crop}` as any)} • {p.area_ha} ha</div>
          <div>NDVI: {m.ndvi != null ? m.ndvi.toFixed(2) : '—'}{m.isReal && ' ✓'}</div>
        </div>
      ),
    };
  });
  
  // === Точный центр для прогноза погоды ===
  // Берём геометрический центр ВСЕХ полей фермера (среднее их центров),
  // чтобы прогноз отражал именно ту географическую точку, где
  // реально находится хозяйство, а не координаты случайного первого поля.
  const center: [number, number] = (() => {
    if (plots.length > 0) {
      const lng = plots.reduce((s, p) => s + p.centerCoordinates[0], 0) / plots.length;
      const lat = plots.reduce((s, p) => s + p.centerCoordinates[1], 0) / plots.length;
      return [lng, lat];
    }
    return district?.centerCoordinates ?? [66, 38.85];
  })();
  
  // Подпись локации, которую покажем рядом с прогнозом
  const weatherLocationLabel = plots.length > 0
    ? (language === 'uz' 
        ? `${farm.ownerName} — barcha yerlar markazi`
        : `${farm.ownerName} — центр всех полей`)
    : (district 
        ? (language === 'uz' ? district.name_uz : district.name_ru)
        : (language === 'uz' ? 'Qashqadaryo' : 'Кашкадарья'));
  
  return (
    <motion.div
      className="p-8 space-y-8"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-3xl font-bold text-white tracking-tight neon-text-primary flex items-center gap-3">
            <Tractor className="text-amber-400" /> {farm.ownerName}
          </h2>
          <div className="flex items-center gap-4 mt-3 text-sm text-slate-400 flex-wrap">
            <span className="flex items-center gap-1.5"><Phone className="w-4 h-4" /> {farm.contactPhone}</span>
            {farm.email && <span className="flex items-center gap-1.5"><Mail className="w-4 h-4" /> {farm.email}</span>}
            {district && (
              <span className="flex items-center gap-1.5">
                <MapPin className="w-4 h-4" /> {language === 'uz' ? district.name_uz : district.name_ru}
              </span>
            )}
          </div>
        </div>
        
        {farmerAgg.avgNDVI != null && (
          <div className="flex items-center gap-2 px-4 py-2 bg-slate-800/50 rounded-xl border border-emerald-500/30">
            <Star className="w-5 h-5 text-amber-400" />
            <div>
              <div className="text-xs text-slate-400">{language === 'uz' ? 'NDVI' : 'NDVI'}</div>
              <div className="text-lg font-bold text-emerald-400">{farmerAgg.avgNDVI.toFixed(2)}</div>
            </div>
          </div>
        )}
      </div>
      
      {/* KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <motion.div variants={itemVariants}>
          <StatCard 
            title={t('farmer.totalPlots')} 
            value={plots.length}
            icon={MapPin}
            color="primary"
          />
        </motion.div>
        <motion.div variants={itemVariants}>
          <StatCard 
            title={t('farmer.totalArea')} 
            value={`${farmerAgg.totalArea.toFixed(1)} ${t('common.hectares')}`}
            icon={Activity}
            color="info"
          />
        </motion.div>
        <motion.div variants={itemVariants}>
          <StatCard 
            title={t('farmer.yieldForecast')}
            value={`${farmerAgg.totalForecast.toFixed(1)} ${t('common.tons')}`}
            icon={TrendingUp}
            color="primary"
          />
        </motion.div>
        <motion.div variants={itemVariants}>
          <StatCard 
            title={language === 'uz' ? 'Faol alertlar' : 'Активные алерты'} 
            value={farmerAgg.alertCount}
            icon={AlertTriangle}
            color={farmerAgg.alertCount > 0 ? 'danger' : 'primary'}
          />
        </motion.div>
      </div>
      
      {/* Weather Forecast — Open-Meteo для центра ферм */}
      <motion.div variants={itemVariants}>
        <WeatherWidget 
          lat={center[1]} 
          lon={center[0]}
          locationLabel={weatherLocationLabel}
          expanded
        />
      </motion.div>
      
      {/* Map of farm */}
      <motion.div variants={itemVariants}>
        <GlassCard className="p-0 overflow-hidden">
          <div className="p-4 border-b border-slate-700/50 flex items-center justify-between">
            <h3 className="text-lg font-semibold text-white flex items-center gap-2">
              <MapPin className="text-emerald-400 w-5 h-5" /> 
              {language === 'uz' ? 'Mening yerlarim xaritasi' : 'Карта моих полей'}
            </h3>
            <Badge variant="info">NDVI: {farmerAgg.avgNDVI != null
              ? <span className={ndviColorClass(farmerAgg.avgNDVI).replace('-400', '-300')}>{farmerAgg.avgNDVI.toFixed(2)}</span>
              : <span className="text-slate-400">—</span>
            }</Badge>
          </div>
          <LeafletMap 
            center={center}
            zoom={13}
            polygons={polygons}
            height="400px"
            fitBounds={true}
          />
        </GlassCard>
      </motion.div>
      
      {/* === AI ОЧЕРЕДЬ ПОЛИВА === */}
      {plots.length > 0 && (
        <motion.div variants={itemVariants}>
          <IrrigationQueuePanel
            plots={plots}
            scope="farmer"
            scopeId={farm.id}
          />
        </motion.div>
      )}

      {/* === AI-АГРОНОМ — Gemini сводка === */}
      {plots.length > 0 && (
        <motion.div variants={itemVariants}>
          <AgroAISummary
            plots={plots}
            scope="farmer"
            scopeId={farm.id}
            scopeName={farm.ownerName}
          />
        </motion.div>
      )}

      {/* === Свежие советы агронома по всем полям === */}
      {recentAdvice.length > 0 && (
        <motion.div variants={itemVariants}>
          <GlassCard>
            <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
              <h3 className="text-lg font-semibold flex items-center gap-2" style={{ color: 'var(--fg-primary)' }}>
                <Stethoscope className="w-5 h-5 text-cyan-400" />
                {language === 'uz' ? 'Agronomning oxirgi tavsiyalari' : 'Свежие советы агронома'}
                <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 font-mono">
                  {farmerAdvice.length}
                </span>
              </h3>
            </div>
            <div className="space-y-2">
              {recentAdvice.map(adv => {
                const plot = plots.find(p => p.id === adv.plotId);
                return (
                  <button
                    key={adv.id}
                    onClick={() => navigate(`/plot/${adv.plotId}`)}
                    className="w-full text-left rounded-xl border p-3 hover:border-cyan-500/40 transition-all"
                    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-default)' }}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
                      <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--fg-muted)' }}>
                        <span className="font-semibold" style={{ color: 'var(--fg-primary)' }}>
                          {adv.agronomistName}
                        </span>
                        {plot && (
                          <span>· {language === 'uz' ? plot.name_uz : plot.name_ru}</span>
                        )}
                        {adv.aiReaction && (
                          <span className="px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-300 border border-purple-500/30 text-[9px] uppercase font-bold tracking-wider">
                            {language === 'uz' ? 'AI-reaksiya' : 'AI-реакция'}
                          </span>
                        )}
                      </div>
                      <span className="text-[10px]" style={{ color: 'var(--fg-subtle)' }}>
                        {new Date(adv.createdAt).toLocaleDateString(language === 'uz' ? 'uz-UZ' : 'ru-RU')}
                      </span>
                    </div>
                    <p className="text-sm line-clamp-2" style={{ color: 'var(--fg-primary)' }}>
                      {adv.text}
                    </p>
                  </button>
                );
              })}
            </div>
          </GlassCard>
        </motion.div>
      )}
      
      {/* === АГРО-АНАЛИТИКА: сводная лента + список рисков === */}
      <motion.div variants={itemVariants} className="space-y-4">
        <h3 className="text-lg font-semibold flex items-center gap-2" style={{ color: 'var(--fg-primary)' }}>
          <Activity className="text-emerald-400 w-5 h-5" />
          {language === 'uz' ? 'Agro-tahlil — barcha yerlar boʻyicha' : 'Агро-аналитика — по всем полям'}
        </h3>
        <AgroSummaryStrip plots={plots} language={language} />
      </motion.div>
      
      {/* Список рисков по полям — что требует немедленного внимания */}
      <motion.div variants={itemVariants}>
        <GlassCard>
          <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
            <h3 className="text-lg font-semibold flex items-center gap-2" style={{ color: 'var(--fg-primary)' }}>
              <AlertCircle className="text-amber-400 w-5 h-5" />
              {language === 'uz' ? 'Diqqat talab qiluvchi yerlar' : 'Поля, требующие внимания'}
            </h3>
            <span className="text-xs" style={{ color: 'var(--fg-subtle)' }}>
              {language === 'uz'
                ? 'Sensorlar va prognoz asosida'
                : 'На основе датчиков и прогноза'}
            </span>
          </div>
          <AgroRisksList
            plots={plots}
            language={language}
            onPlotClick={(plotId) => navigate(`/plot/${plotId}`)}
            limit={6}
          />
        </GlassCard>
      </motion.div>
      
      {/* Plots Grid */}
      <motion.div variants={itemVariants}>
        <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
          <Tractor className="text-emerald-400" /> {t('farmer.plotsList')}
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {plots.map((plot, idx) => (
            <PlotCard key={plot.id} plot={plot} index={idx} />
          ))}
        </div>
      </motion.div>
      
      {/* Alerts (if any) */}
      {alerts.length > 0 && (
        <motion.div variants={itemVariants}>
          <GlassCard>
            <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
              <Bell className="text-amber-400" /> {language === 'uz' ? 'Hozirgi ogohlantirishlar' : 'Текущие уведомления'}
            </h3>
            
            <div className="space-y-3">
              {alerts.slice(0, 5).map(alert => (
                <div key={alert.id} className={`p-3 rounded-xl border ${alert.level === 'critical' ? 'bg-red-500/10 border-red-500/30' : 'bg-amber-500/10 border-amber-500/30'}`}>
                  <div className="flex justify-between items-start mb-1">
                    <Badge variant={alert.level === 'critical' ? 'danger' : 'warning'}>
                      {t(`alert.${alert.type}` as any)}
                    </Badge>
                    <span className="text-xs text-slate-500">
                      {new Date(alert.timestamp).toLocaleTimeString(language === 'uz' ? 'uz-UZ' : 'ru-RU', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <p className="text-sm text-slate-200">
                    {language === 'uz' ? alert.message_uz : alert.message_ru}
                  </p>
                </div>
              ))}
            </div>
          </GlassCard>
        </motion.div>
      )}
      
      {/* === FAB: Quick Add Activity ===
          Агроному не показываем — он read-only и не вносит записи в дневник. */}
      {!isAgronomist && (
        <>
          <motion.button
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 0.3, type: 'spring' }}
            onClick={() => setLoggerOpen(true)}
            className="fixed bottom-8 right-8 z-30 flex items-center gap-2 px-5 py-3.5 rounded-full bg-gradient-to-r from-emerald-500 to-emerald-600 text-white shadow-2xl shadow-emerald-500/40 hover:shadow-emerald-500/60 hover:scale-105 transition-all font-bold"
            title={language === 'uz' ? 'Dnevnikga yozuv qoʻshish' : 'Добавить запись в дневник'}
          >
            <BookOpen className="w-5 h-5" />
            <Plus className="w-4 h-4 -ml-1" />
            <span className="hidden sm:inline text-sm">
              {language === 'uz' ? 'Dnevnik' : 'Дневник'}
            </span>
          </motion.button>

          <ActivityLogger
            open={loggerOpen}
            onClose={() => setLoggerOpen(false)}
            farmId={farm.id}
          />
        </>
      )}
    </motion.div>
  );
};
