import React, { useMemo } from 'react';
import { useParams, Navigate, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Building, Users, Sprout, MapPin, Plus, AlertCircle, ArrowRight, Shield } from 'lucide-react';
import { GlassCard } from '../../components/ui/GlassCard';
import { StatCard } from '../../components/ui/StatCard';
import { LeafletMap, type MapPolygon } from '../../components/map/LeafletMap';
import { useData } from '../../store/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { derivePlotMetrics } from '../../utils/derivedState';
import { useDerivedVersion } from '../../hooks/useDerivedVersion';

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.06 } },
};

const itemVariants: any = {
  hidden: { y: 20, opacity: 0 },
  visible: { y: 0, opacity: 1, transition: { type: 'spring', stiffness: 110 } },
};

export const AdminDistrictDashboard: React.FC = () => {
  const { districtId } = useParams<{ districtId: string }>();
  const { language, t } = useLanguage();
  const data = useData();
  useDerivedVersion();
  
  const district = data.districts.find(d => d.id === districtId);
  if (!district) return <Navigate to="/admin" replace />;
  
  const districtName = language === 'uz' ? district.name_uz : district.name_ru;
  const plotsInDistrict = data.getPlotsByDistrict(district.id);
  const farmersInDistrict = data.getFarmersByDistrict(district.id);
  
  const stats = useMemo(() => {
    const assigned = plotsInDistrict.filter(p => p.farmId).length;
    const totalArea = plotsInDistrict.reduce((s, p) => s + p.area_ha, 0);
    return {
      plots: plotsInDistrict.length,
      farmers: farmersInDistrict.length,
      assigned,
      unassigned: plotsInDistrict.length - assigned,
      totalArea,
    };
  }, [plotsInDistrict, farmersInDistrict]);
  
  const polygons: MapPolygon[] = [
    ...(district.boundaryPolygon ? [{
      id: district.id,
      name: districtName,
      coordinates: district.boundaryPolygon,
      color: '#A855F7',
      fillOpacity: 0.08,
    }] : []),
    ...plotsInDistrict.map(p => {
      const m = derivePlotMetrics(p);
      return {
        id: p.id,
        name: language === 'uz' ? p.name_uz : p.name_ru,
        coordinates: p.polygon,
        status: m.status,                                  // ← derived
        navigateTo: `/admin/plots/${p.id}/edit`,
        tooltip: (
          <div className="text-xs">
            <div className="font-bold">{language === 'uz' ? p.name_uz : p.name_ru}</div>
            <div className="text-slate-300">{p.area_ha} {t('common.hectares')} • {p.crop}</div>
          </div>
        ),
      };
    }),
  ];
  
  return (
    <motion.div className="p-8 space-y-8" variants={containerVariants} initial="hidden" animate="visible">
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-purple-500/20 border border-purple-500/40 flex items-center justify-center">
              <Shield className="w-5 h-5 text-purple-400" />
            </div>
            <h2 className="text-3xl font-bold text-white tracking-tight">{districtName}</h2>
          </div>
          <p className="text-slate-400">{t('admin.title')} · {language === 'uz' ? 'Tuman boshqaruvi' : 'Управление районом'}</p>
        </div>
        
        <div className="flex gap-2">
          <Link to="/admin/farmers/new" className="flex items-center gap-2 px-3 py-2 text-xs bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/40 text-blue-300 rounded-xl">
            <Plus className="w-3 h-3" /> {t('admin.newFarmer')}
          </Link>
          <Link to="/admin/plots/new" className="flex items-center gap-2 px-3 py-2 text-xs bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 rounded-xl">
            <Plus className="w-3 h-3" /> {t('admin.newPlot')}
          </Link>
        </div>
      </div>
      
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <motion.div variants={itemVariants}>
          <StatCard title={t('admin.statsTotalFarmers')} value={stats.farmers} icon={Users} color="info" />
        </motion.div>
        <motion.div variants={itemVariants}>
          <StatCard title={t('admin.statsTotalPlots')} value={stats.plots} icon={Sprout} color="primary" />
        </motion.div>
        <motion.div variants={itemVariants}>
          <StatCard title={t('admin.statsAssignedPlots')} value={stats.assigned} icon={Building} color="primary" />
        </motion.div>
        <motion.div variants={itemVariants}>
          <StatCard 
            title={t('admin.statsTotalArea')} 
            value={`${stats.totalArea.toFixed(0)} ${t('common.hectares')}`} 
            icon={MapPin} 
            color="warning" 
          />
        </motion.div>
      </div>
      
      {stats.unassigned > 0 && (
        <Link to={`/admin/plots?filter=unassigned&district=${district.id}`} className="block">
          <GlassCard className="border-amber-500/30 hover:border-amber-500/60 transition-all">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-amber-500/15 rounded-xl">
                <AlertCircle className="w-6 h-6 text-amber-400" />
              </div>
              <div className="flex-1">
                <div className="text-2xl font-bold text-amber-300">{stats.unassigned}</div>
                <div className="text-xs text-slate-400">{t('admin.warningUnassignedPlots')}</div>
              </div>
              <ArrowRight className="w-4 h-4 text-amber-400" />
            </div>
          </GlassCard>
        </Link>
      )}
      
      <motion.div variants={itemVariants}>
        <GlassCard className="p-0 overflow-hidden">
          <div className="p-4 flex items-center justify-between">
            <h3 className="text-lg font-bold text-white">{language === 'uz' ? 'Tuman xaritasi' : 'Карта района'}</h3>
            <span className="text-xs text-slate-400">{stats.plots} {language === 'uz' ? 'yer' : 'полей'}</span>
          </div>
          <LeafletMap
            center={district.centerCoordinates}
            zoom={11}
            polygons={polygons}
            height="500px"
            fitBounds
            defaultLayer="hybrid"
          />
        </GlassCard>
      </motion.div>
    </motion.div>
  );
};
