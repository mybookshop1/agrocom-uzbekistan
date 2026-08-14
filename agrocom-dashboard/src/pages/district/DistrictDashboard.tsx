import React from 'react';
import { useParams, Link, Navigate, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { 
  MapPin, Users, AlertTriangle, Droplets, Activity, 
  Thermometer, Beaker, Sprout, FlaskConical, ArrowRight, Bell, Brain
} from 'lucide-react';
import { GlassCard } from '../../components/ui/GlassCard';
import { Badge } from '../../components/ui/Badge';
import { StatCard } from '../../components/ui/StatCard';
import { SensorGauge } from '../../components/ui/SensorGauge';
import { WeatherWidget } from '../../components/ui/WeatherWidget';
import { LeafletMap, type MapPolygon } from '../../components/map/LeafletMap';
import { useData } from '../../store/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { aggregateDistrict, derivePlotMetrics, aggregateFarmer, ndviColor as ndviColorClass } from '../../utils/derivedState';
import { useDerivedVersion } from '../../hooks/useDerivedVersion';
import { AgroSummaryStrip, AgroRisksList } from '../../components/agro/AgroAnalyticsPanel';
import { IrrigationQueuePanel } from '../../components/irrigation/IrrigationQueuePanel';

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.08 } }
};

const itemVariants: any = {
  hidden: { y: 20, opacity: 0 },
  visible: { y: 0, opacity: 1, transition: { type: 'spring', stiffness: 100 } }
};

export const DistrictDashboard: React.FC = () => {
  const { districtId } = useParams<{ districtId: string }>();
  const { language, t } = useLanguage();
  const navigate = useNavigate();
  const data = useData();
  useDerivedVersion();
  
  const district = data.districts.find(d => d.id === districtId);
  // === Геолокационная фильтрация: фермер виден в районе только если его земли там физически находятся ===
  const plots = districtId ? data.getPlotsByDistrict(districtId) : [];
  const farms = districtId ? data.getFarmersByDistrict(districtId) : [];
  
  // === DERIVED STATE: единый источник истины для всех показателей ===
  const districtAgg = aggregateDistrict(plots);
  const alerts = districtAgg.alerts.slice(0, 5);
  
  if (!district) {
    return <Navigate to="/login" replace />;
  }
  
  const districtName = language === 'uz' ? district.name_uz : district.name_ru;
  
  // Полигоны полей для карты — статус из derived metrics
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
  
  return (
    <motion.div
      className="p-8 space-y-8"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold text-white tracking-tight neon-text-primary">
            {districtName}
          </h2>
          <p className="text-slate-400 mt-2">{t('district.subtitle')}</p>
        </div>
        <Badge 
          variant={districtAgg.status === 'optimal' ? 'success' : districtAgg.status === 'warning' ? 'warning' : 'danger'}
          className="px-4 py-2 text-sm"
        >
          <Activity className="w-4 h-4 mr-2" /> {t(`status.${districtAgg.status}` as any)}
        </Badge>
      </div>
      
      {/* KPI Bento */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <motion.div variants={itemVariants}>
          <StatCard 
            title={t('district.totalPlots')} 
            value={plots.length}
            icon={MapPin}
            color="primary"
          />
        </motion.div>
        <motion.div variants={itemVariants}>
          <StatCard 
            title={t('district.totalFarmers')} 
            value={farms.length}
            icon={Users}
            color="info"
          />
        </motion.div>
        <motion.div variants={itemVariants}>
          <StatCard 
            title={t('district.avgNDVI')} 
            value={districtAgg.avgNDVI != null ? districtAgg.avgNDVI.toFixed(2) : '—'}
            icon={Sprout}
            color={districtAgg.status === 'optimal' ? 'primary' : districtAgg.status === 'warning' ? 'warning' : 'danger'}
          />
        </motion.div>
        <motion.div variants={itemVariants}>
          <StatCard 
            title={t('district.activeAlerts')} 
            value={districtAgg.alertCount}
            icon={AlertTriangle}
            color="danger"
          />
        </motion.div>
      </div>
      
      {/* Weather Forecast — реальные данные с Open-Meteo для центра района */}
      <motion.div variants={itemVariants}>
        <WeatherWidget 
          lat={district.centerCoordinates[1]} 
          lon={district.centerCoordinates[0]}
          locationLabel={language === 'uz' ? district.name_uz : district.name_ru}
          expanded
        />
      </motion.div>
      
      {/* Sensors Bento — только если есть данные хотя бы с одного плота */}
      {districtAgg.avgSensors ? (
        <motion.div variants={itemVariants}>
          <GlassCard>
            <h3 className="text-lg font-semibold text-white mb-6 flex items-center gap-2">
              <Activity className="text-emerald-400" /> {t('district.avgSensors')}
            </h3>
            
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-4">
              <SensorGauge 
                label={t('district.airTemp')} 
                value={districtAgg.avgSensors.air_temp} 
                unit="°C" min={0} max={50} optimalMin={20} optimalMax={32} icon={Thermometer}
              />
              <SensorGauge 
                label={t('district.airHumidity')} 
                value={districtAgg.avgSensors.air_humidity} 
                unit="%" min={0} max={100} optimalMin={40} optimalMax={70} icon={Droplets} precision={0}
              />
              <SensorGauge 
                label={t('district.soilMoisture')} 
                value={districtAgg.avgSensors.soil_moisture} 
                unit="%" min={0} max={60} optimalMin={25} optimalMax={45} icon={Droplets} precision={0}
              />
              <SensorGauge 
                label={t('district.soilTemp')} 
                value={districtAgg.avgSensors.soil_temp} 
                unit="°C" min={0} max={40} optimalMin={18} optimalMax={28} icon={Thermometer}
              />
              <SensorGauge 
                label={t('district.soilEC')} 
                value={districtAgg.avgSensors.soil_ec} 
                unit="mS/cm" min={0} max={4} optimalMin={0.8} optimalMax={2.0} icon={Beaker} precision={2}
              />
              <SensorGauge 
                label={t('district.soilPH')} 
                value={districtAgg.avgSensors.soil_ph} 
                unit="pH" min={4} max={10} optimalMin={6.5} optimalMax={7.5} icon={FlaskConical}
              />
              <div className="col-span-2 md:col-span-1 p-4 rounded-xl bg-slate-800/30 border border-slate-700/50 flex flex-col">
                <div className="flex items-center gap-1.5 text-slate-400 text-xs font-medium mb-3">
                  <Sprout className="w-3.5 h-3.5" />
                  <span>NPK</span>
                </div>
                <div className="flex-1 flex flex-col justify-center space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-500">N</span>
                    <span className="text-sm font-bold text-emerald-400">{districtAgg.avgSensors.soil_npk.n}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-500">P</span>
                    <span className="text-sm font-bold text-amber-400">{districtAgg.avgSensors.soil_npk.p}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-500">K</span>
                    <span className="text-sm font-bold text-blue-400">{districtAgg.avgSensors.soil_npk.k}</span>
                  </div>
                </div>
                <div className="text-[10px] text-slate-500 mt-2 text-center">мг/кг</div>
              </div>
            </div>
          </GlassCard>
        </motion.div>
      ) : (
        <motion.div variants={itemVariants}>
          <GlassCard>
            <div className="flex items-center gap-3 py-6 px-4">
              <Activity className="w-8 h-8 text-slate-500" />
              <div>
                <div className="text-sm font-semibold" style={{ color: 'var(--fg-primary)' }}>
                  {language === 'uz' ? 'Sensor maʼlumotlari yoʻq' : 'Нет данных датчиков'}
                </div>
                <div className="text-xs mt-0.5" style={{ color: 'var(--fg-muted)' }}>
                  {language === 'uz'
                    ? 'Admin panelidan yer uchun sensorlarni qoʻshing'
                    : 'Добавьте датчики для участка через админ-панель'}
                </div>
              </div>
            </div>
          </GlassCard>
        </motion.div>
      )}
      
      {/* === АГРО-АНАЛИТИКА: общая лента + ТОП проблемных полей === */}
      <motion.div variants={itemVariants} className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-lg font-semibold flex items-center gap-2" style={{ color: 'var(--fg-primary)' }}>
            <Brain className="text-emerald-400 w-5 h-5" />
            {language === 'uz' ? 'Tuman boʻyicha agro-tahlil' : 'Агро-аналитика по району'}
          </h3>
          <span className="text-xs ml-auto px-2.5 py-1 rounded-full bg-gradient-to-r from-emerald-500/15 to-blue-500/15 border border-emerald-500/30 font-bold uppercase tracking-wider text-emerald-300">
            AI · Real-time
          </span>
        </div>
        <AgroSummaryStrip plots={plots} language={language} />
      </motion.div>
      
      {/* === ТОП проблемных полей в районе === */}
      <motion.div variants={itemVariants}>
        <GlassCard>
          <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
            <h3 className="text-lg font-semibold flex items-center gap-2" style={{ color: 'var(--fg-primary)' }}>
              <AlertTriangle className="text-red-400 w-5 h-5" />
              {language === 'uz' ? 'Eng yuqori xavfli yerlar' : 'Поля с наивысшим риском'}
            </h3>
            <span className="text-xs" style={{ color: 'var(--fg-subtle)' }}>
              {language === 'uz'
                ? 'Tezkor aralashish kerak'
                : 'Требуют срочного вмешательства'}
            </span>
          </div>
          <AgroRisksList
            plots={plots}
            language={language}
            onPlotClick={(plotId) => navigate(`/plot/${plotId}`)}
            limit={8}
          />
        </GlassCard>
      </motion.div>
      
      {/* Map + Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Map */}
        <motion.div variants={itemVariants} className="lg:col-span-2">
          <GlassCard className="p-0 overflow-hidden">
            <div className="p-4 border-b border-slate-700/50 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                <MapPin className="text-emerald-400 w-5 h-5" /> {t('district.mapTitle')}
              </h3>
              <Link 
                to={`/district/${district.id}/map`}
                className="text-sm text-emerald-400 hover:text-emerald-300 flex items-center gap-1"
              >
                {t('common.viewMore')} <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
            <LeafletMap 
              center={district.centerCoordinates}
              zoom={11}
              polygons={polygons}
              height="500px"
              fitBounds={true}
            />
          </GlassCard>
        </motion.div>
        
        {/* Alerts Feed */}
        <motion.div variants={itemVariants}>
          <GlassCard className="h-full max-h-[600px] flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                <Bell className="text-amber-400 w-5 h-5" /> {t('district.alertsFeed')}
              </h3>
              <Badge variant="warning">{alerts.length}</Badge>
            </div>
            
            <div className="flex-1 overflow-y-auto pr-2 space-y-3 custom-scrollbar">
              {alerts.length === 0 && (
                <div className="text-center text-slate-500 py-8 text-sm">
                  {t('common.noData')}
                </div>
              )}
              {alerts.map(alert => {
                const colorClass = alert.level === 'critical' 
                  ? 'bg-red-500/10 border-red-500/30' 
                  : 'bg-amber-500/10 border-amber-500/30';
                
                return (
                  <Link
                    key={alert.id}
                    to={`/plot/${alert.plotId}`}
                    className={`block p-3 rounded-xl border ${colorClass} transition-all hover:scale-[1.02]`}
                  >
                    <div className="flex justify-between items-start mb-2">
                      <Badge variant={alert.level === 'critical' ? 'danger' : 'warning'}>
                        {t(`alert.${alert.type}` as any)}
                      </Badge>
                      <span className="text-xs text-slate-500">
                        {new Date(alert.timestamp).toLocaleTimeString(language === 'uz' ? 'uz-UZ' : 'ru-RU', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <p className="text-xs text-slate-200 leading-relaxed">
                      {language === 'uz' ? alert.message_uz : alert.message_ru}
                    </p>
                  </Link>
                );
              })}
            </div>
            
            <Link
              to={`/district/${district.id}/alerts`}
              className="mt-4 w-full py-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 rounded-lg border border-amber-500/30 transition-all text-sm font-medium flex items-center justify-center gap-2"
            >
              {t('common.viewMore')} <ArrowRight className="w-3 h-3" />
            </Link>
          </GlassCard>
        </motion.div>
      </div>
      
      {/* AI Irrigation Queue */}
      <motion.div variants={itemVariants}>
        <IrrigationQueuePanel
          plots={plots}
          scope="district"
          scopeId={district.id}
        />
      </motion.div>

      {/* Farmers Quick List */}
      <motion.div variants={itemVariants}>
        <GlassCard>
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-lg font-semibold text-white flex items-center gap-2">
              <Users className="text-emerald-400" /> {t('district.farmersList')}
            </h3>
            <Link 
              to={`/district/${district.id}/farmers`}
              className="text-sm text-emerald-400 hover:text-emerald-300 flex items-center gap-1"
            >
              {t('common.viewMore')} <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {farms.slice(0, 6).map((farm, idx) => {
              const farmPlotsHere = data.getPlotsForFarmerInDistrict(farm.id, district.id);
              const farmAgg = aggregateFarmer(farmPlotsHere);
              const totalDistricts = data.getDistrictsForFarmer(farm.id).length;
              
              return (
                <Link
                  key={farm.id}
                  to={`/farm/${farm.id}`}
                  className="p-4 rounded-xl bg-slate-800/30 border border-slate-700/50 hover:border-emerald-500/50 transition-all group"
                  style={{ animationDelay: `${idx * 30}ms` }}
                >
                  <div className="flex justify-between items-start mb-3">
                    <div className="flex-1 min-w-0">
                      <h4 className="text-white text-sm font-semibold truncate">{farm.ownerName}</h4>
                      <p className="text-xs text-slate-500 mt-1">{farm.contactPhone}</p>
                      {totalDistricts > 1 && (
                        <span className="inline-block mt-1 px-1.5 py-0.5 rounded-md text-[9px] bg-purple-500/15 text-purple-300 border border-purple-500/25">
                          {language === 'uz' ? `${totalDistricts} tumanda` : `в ${totalDistricts} районах`}
                        </span>
                      )}
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-emerald-400 group-hover:translate-x-1 transition-all flex-shrink-0" />
                  </div>
                  
                  <div className="grid grid-cols-3 gap-2 text-xs pt-2 border-t border-slate-700/30">
                    <div className="text-center">
                      <div className="text-slate-500">{language === 'uz' ? 'Yer' : 'Полей'}</div>
                      <div className="text-slate-200 font-bold">{farmAgg.plotCount}</div>
                    </div>
                    <div className="text-center">
                      <div className="text-slate-500">{t('common.hectares')}</div>
                      <div className="text-slate-200 font-bold">{farmAgg.totalArea.toFixed(0)}</div>
                    </div>
                    <div className="text-center">
                      <div className="text-slate-500">NDVI</div>
                      <div className={`font-bold ${farmAgg.avgNDVI != null ? ndviColorClass(farmAgg.avgNDVI) : 'text-slate-500'}`}>
                        {farmAgg.avgNDVI != null ? farmAgg.avgNDVI.toFixed(2) : '—'}
                      </div>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </GlassCard>
      </motion.div>
    </motion.div>
  );
};
