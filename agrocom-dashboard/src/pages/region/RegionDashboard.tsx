import React from 'react';
import { useParams, Link, Navigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Map as MapIcon, Users, AlertTriangle, Droplets, Building, ArrowRight, TrendingUp, Activity, Brain } from 'lucide-react';
import { GlassCard } from '../../components/ui/GlassCard';
import { Badge } from '../../components/ui/Badge';
import { StatCard } from '../../components/ui/StatCard';
import { LeafletMap, type MapPolygon } from '../../components/map/LeafletMap';
import { WeatherWidget } from '../../components/ui/WeatherWidget';
import { useData } from '../../store/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { aggregateDistrict, aggregateRegion, statusColors, ndviColor as ndviColorClass } from '../../utils/derivedState';
import { generateAlertsForPlots } from '../../utils/alertGenerator';
import { useDerivedVersion } from '../../hooks/useDerivedVersion';
import { AgroSummaryStrip } from '../../components/agro/AgroAnalyticsPanel';
const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.08 }
  }
};

const itemVariants: any = {
  hidden: { y: 20, opacity: 0 },
  visible: { y: 0, opacity: 1, transition: { type: 'spring', stiffness: 100 } }
};

export const RegionDashboard: React.FC = () => {
  const { regionId } = useParams<{ regionId: string }>();
  const { language, t } = useLanguage();
  const data = useData();
  useDerivedVersion();  // ← перерендер при обновлении satellite кэша
  
  const region = data.regions.find(r => r.id === regionId);
  const districts = data.districts.filter(d => d.regionId === regionId);
  
  if (!region) {
    return <Navigate to="/login" replace />;
  }
  
  // === Агрегаты только по плотам РЕГИОНА (а не по всей системе) ===
  // Плот считается принадлежащим региону, если его геолокация попадает в один
  // из районов региона ИЛИ если его districtId соответствует существующему району региона.
  const regionDistrictIds = new Set(districts.map(d => d.id));
  const regionPlots = data.plots.filter(p => {
    if (p.districtId && regionDistrictIds.has(p.districtId)) return true;
    const detectedDistrictId = data.getDistrictForPolygon(p.polygon);
    return detectedDistrictId ? regionDistrictIds.has(detectedDistrictId) : false;
  });
  
  const totalAreaHa = regionPlots.reduce((s, p) => s + (p.area_ha || 0), 0);
  const regionAlerts = generateAlertsForPlots(regionPlots);
  const activeAlerts = regionAlerts.length;
  // Уникальные фермеры у которых есть плоты в этом регионе
  const totalFarmers = new Set(regionPlots.map(p => p.farmId).filter(Boolean)).size 
    || data.farms.length;
  
  // Адаптивный формат: до 1000 — целые гектары, выше — в тысячах
  const formatArea = (ha: number): string => {
    if (ha < 100) return `${ha.toFixed(1)} ${t('common.hectares')}`;
    if (ha < 1000) return `${Math.round(ha)} ${t('common.hectares')}`;
    if (ha < 10000) return `${(ha / 1000).toFixed(2)}k ${t('common.hectares')}`;
    return `${(ha / 1000).toFixed(1)}k ${t('common.hectares')}`;
  };
  
  // === Derived: для каждого района свой агрегат — единственный источник истины ===
  const districtAggregates = districts.map(d => ({
    district: d,
    agg: aggregateDistrict(data.getPlotsByDistrict(d.id)),
  }));
  
  const polygons: MapPolygon[] = districtAggregates
    .filter(({ district: d }) => d.boundaryPolygon != null)
    .map(({ district: d, agg }) => ({
      id: d.id,
      name: language === 'uz' ? d.name_uz : d.name_ru,
      coordinates: d.boundaryPolygon as [number, number][],
      status: agg.status,
      navigateTo: `/district/${d.id}`,
      tooltip: (
        <div className="text-sm">
          <div className="font-bold">{language === 'uz' ? d.name_uz : d.name_ru}</div>
          <div className="text-slate-300">NDVI: {agg.avgNDVI != null ? agg.avgNDVI.toFixed(2) : '—'}</div>
          <div className="text-slate-300">{agg.totalPlots} {language === 'uz' ? 'yer' : 'полей'}</div>
        </div>
      ),
    }));
  
  const sortedDistricts = [...districtAggregates].sort((a, b) => (b.agg.avgNDVI ?? -1) - (a.agg.avgNDVI ?? -1));
  
  // Derived agregates по всему региону — для прогноза урожая и сэкономленной воды
  const regionAgg = aggregateRegion(regionPlots, totalFarmers, districts.length);
  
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
            {language === 'uz' ? region.name_uz : region.name_ru}
          </h2>
          <p className="text-slate-400 mt-2">{t('region.subtitle')}</p>
        </div>
        <Badge variant="success" className="px-4 py-2 text-sm shadow-[0_0_15px_rgba(16,185,129,0.2)]">
          <Activity className="w-4 h-4 mr-2" /> AgTech 4.0
        </Badge>
      </div>
      
      {/* KPI Bento */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
        <motion.div variants={itemVariants}>
          <StatCard 
            title={t('region.totalDistricts')} 
            value={districts.length}
            icon={Building}
            color="info"
          />
        </motion.div>
        <motion.div variants={itemVariants}>
          <StatCard 
            title={t('region.totalArea')} 
            value={formatArea(totalAreaHa)}
            icon={MapIcon}
            color="primary"
          />
        </motion.div>
        <motion.div variants={itemVariants}>
          <StatCard 
            title={t('region.totalFarmers')} 
            value={totalFarmers}
            icon={Users}
            color="primary"
          />
        </motion.div>
        <motion.div variants={itemVariants}>
          <StatCard 
            title={t('region.activeAlerts')} 
            value={activeAlerts}
            icon={AlertTriangle}
            color="danger"
          />
        </motion.div>
      </div>
      
      {/* Big Stats — derived из реальных данных */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <motion.div variants={itemVariants}>
          <StatCard 
            title={t('region.avgYield')} 
            value={regionAgg.totalForecast_t > 0 
              ? `${regionAgg.totalForecast_t.toFixed(1)} ${language === 'uz' ? 'tonna (jami)' : 'тонн (всего)'}`
              : (language === 'uz' ? 'Maʼlumot yetarli emas' : 'Недостаточно данных')
            }
            icon={TrendingUp}
            color="primary"
          />
        </motion.div>
        <motion.div variants={itemVariants}>
          <StatCard 
            title={t('region.waterSaved')} 
            value={regionAgg.waterSaved_m3 > 0
              ? `${(regionAgg.waterSaved_m3 / 1000).toFixed(0)}k m³`
              : (language === 'uz' ? 'Sugʻorish maʼlumotlari yetarli emas' : 'Нет данных о поливе')
            }
            icon={Droplets}
            color="info"
          />
        </motion.div>
      </div>
      
      {/* Weather Forecast — реальные данные с Open-Meteo для центра области */}
      <motion.div variants={itemVariants}>
        <WeatherWidget 
          lat={region.centerCoordinates[1]} 
          lon={region.centerCoordinates[0]}
          locationLabel={language === 'uz' ? region.name_uz : region.name_ru}
          title={`${language === 'uz' ? 'Ob-havo prognozi' : 'Прогноз погоды'} — ${language === 'uz' ? region.name_uz : region.name_ru}`}
        />
      </motion.div>
      
      {/* === АГРО-АНАЛИТИКА: общая лента по всему региону === */}
      <motion.div variants={itemVariants} className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-lg font-semibold flex items-center gap-2" style={{ color: 'var(--fg-primary)' }}>
            <Brain className="text-emerald-400 w-5 h-5" />
            {language === 'uz' ? 'Viloyat boʻyicha agro-tahlil' : 'Агро-аналитика по области'}
          </h3>
          <span className="text-xs ml-auto px-2.5 py-1 rounded-full bg-gradient-to-r from-emerald-500/15 to-blue-500/15 border border-emerald-500/30 font-bold uppercase tracking-wider text-emerald-300">
            AI · Real-time
          </span>
        </div>
        <AgroSummaryStrip plots={regionPlots} language={language} />
      </motion.div>

      {/* Map + Districts list */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Map */}
        <motion.div variants={itemVariants} className="lg:col-span-2">
          <GlassCard className="p-0 overflow-hidden">
            <div className="p-4 border-b border-slate-700/50 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                <MapIcon className="text-emerald-400 w-5 h-5" /> {t('region.regionMap')}
              </h3>
              <div className="flex gap-2">
                <Badge variant="success">{t('status.optimal')}</Badge>
                <Badge variant="warning">{t('status.warning')}</Badge>
                <Badge variant="danger">{t('status.critical')}</Badge>
              </div>
            </div>
            <LeafletMap 
              center={region.centerCoordinates}
              zoom={8}
              polygons={polygons}
              height="500px"
              fitBounds={true}
            />
          </GlassCard>
        </motion.div>
        
        {/* Districts list */}
        <motion.div variants={itemVariants}>
          <GlassCard className="h-full max-h-[600px] flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-white">{t('region.districtsTitle')}</h3>
              <Badge variant="default">{districts.length}</Badge>
            </div>
            
            <div className="flex-1 overflow-y-auto pr-2 space-y-2 custom-scrollbar">
              {sortedDistricts.map(({ district, agg }, idx) => {
                const colors = statusColors(agg.status);
                const dFarmers = data.getFarmersByDistrict(district.id);
                
                return (
                  <Link
                    key={district.id}
                    to={`/district/${district.id}`}
                    className={`block p-3 rounded-xl bg-slate-800/30 border ${colors.border} hover:opacity-100 transition-all hover:scale-[1.02] group`}
                    style={{ animationDelay: `${idx * 30}ms` }}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <h4 className="text-white text-sm font-semibold truncate">
                        {language === 'uz' ? district.name_uz : district.name_ru}
                      </h4>
                      <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-emerald-400 group-hover:translate-x-1 transition-all flex-shrink-0" />
                    </div>
                    
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div className="text-center">
                        <div className="text-slate-500">NDVI</div>
                        <div className={`font-bold ${agg.avgNDVI != null ? ndviColorClass(agg.avgNDVI) : 'text-slate-500'}`}>
                          {agg.avgNDVI != null ? agg.avgNDVI.toFixed(2) : '—'}
                        </div>
                      </div>
                      <div className="text-center">
                        <div className="text-slate-500">{t('region.totalFarmers')}</div>
                        <div className="text-slate-200 font-bold">{dFarmers.length}</div>
                      </div>
                      <div className="text-center">
                        <div className="text-slate-500">⚠</div>
                        <div className={`font-bold ${agg.alertCount > 5 ? 'text-red-400' : agg.alertCount > 0 ? 'text-amber-400' : 'text-slate-400'}`}>
                          {agg.alertCount}
                        </div>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </GlassCard>
        </motion.div>
      </div>
    </motion.div>
  );
};
