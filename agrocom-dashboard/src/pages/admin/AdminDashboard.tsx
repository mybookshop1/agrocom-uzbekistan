import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { 
  Building, Users, Sprout, AlertCircle, MapPin, Plus, ArrowRight,
  ShieldCheck, Database, Download, Upload, RotateCcw, FileText, CalendarClock,
} from 'lucide-react';
import { GlassCard } from '../../components/ui/GlassCard';
import { StatCard } from '../../components/ui/StatCard';
import { LeafletMap, type MapPolygon } from '../../components/map/LeafletMap';
import { useData } from '../../store/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.06 } },
};

const itemVariants: any = {
  hidden: { y: 20, opacity: 0 },
  visible: { y: 0, opacity: 1, transition: { type: 'spring', stiffness: 110 } },
};

export const AdminDashboard: React.FC = () => {
  const { language, t } = useLanguage();
  const data = useData();
  
  const region = data.regions[0];
  
  const stats = useMemo(() => {
    const assigned = data.plots.filter(p => p.farmId).length;
    const unassigned = data.plots.length - assigned;
    const totalArea = data.plots.reduce((s, p) => s + (p.area_ha || 0), 0);
    const orphanFarmers = data.farms.filter(f => f.plotIds.length === 0).length;
    return {
      districts: data.districts.length,
      farmers: data.farms.length,
      plots: data.plots.length,
      assigned,
      unassigned,
      totalArea,
      orphanFarmers,
    };
  }, [data]);
  
  const formatArea = (ha: number): string => {
    if (ha < 100) return `${ha.toFixed(1)} ${t('common.hectares')}`;
    if (ha < 1000) return `${Math.round(ha)} ${t('common.hectares')}`;
    if (ha < 10000) return `${(ha / 1000).toFixed(2)}K ${t('common.hectares')}`;
    return `${(ha / 1000).toFixed(1)}K ${t('common.hectares')}`;
  };
  
  const polygons: MapPolygon[] = data.districts
    .filter(d => d.boundaryPolygon != null)
    .map(d => ({
      id: d.id,
      name: language === 'uz' ? d.name_uz : d.name_ru,
      coordinates: d.boundaryPolygon as [number, number][],
      color: '#8B5CF6',
      fillOpacity: 0.18,
      navigateTo: `/admin/district/${d.id}`,
      tooltip: (
        <div className="text-sm">
          <div className="font-bold text-white">{language === 'uz' ? d.name_uz : d.name_ru}</div>
          <div className="text-slate-300">{data.getPlotsByDistrict(d.id).length} {language === 'uz' ? 'yer' : 'полей'}</div>
          <div className="text-slate-300">{data.getFarmersByDistrict(d.id).length} {language === 'uz' ? 'fermer' : 'фермеров'}</div>
        </div>
      ),
    }));
  
  const handleExport = () => {
    const json = data.exportJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `agrocom-backup-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };
  
  const handleImport = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json';
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const text = await file.text();
      const ok = data.importJson(text);
      alert(ok ? 'Импорт завершён' : 'Ошибка импорта: проверьте формат файла');
    };
    input.click();
  };
  
  return (
    <motion.div className="p-8 space-y-8" variants={containerVariants} initial="hidden" animate="visible">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-rose-400" />
            </div>
            <h2 className="text-3xl font-bold text-white tracking-tight">{t('admin.title')}</h2>
          </div>
          <p className="text-slate-400">{region ? (language === 'uz' ? region.name_uz : region.name_ru) : ''}</p>
        </div>
        
        <div className="flex gap-2">
          <button onClick={handleExport} className="flex items-center gap-2 px-3 py-2 text-xs bg-slate-800/60 hover:bg-slate-800 border border-slate-700/60 rounded-xl text-slate-300">
            <Download className="w-3.5 h-3.5" /> {t('common.export')}
          </button>
          <button onClick={handleImport} className="flex items-center gap-2 px-3 py-2 text-xs bg-slate-800/60 hover:bg-slate-800 border border-slate-700/60 rounded-xl text-slate-300">
            <Upload className="w-3.5 h-3.5" /> {t('common.import')}
          </button>
          <button onClick={data.resetToMocks} className="flex items-center gap-2 px-3 py-2 text-xs bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 rounded-xl text-rose-300">
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </button>
        </div>
      </div>

      {/* Напоминание об оплате SIM */}
      {(() => {
        const due = data.stations
          .filter(s => s.sim_payment_due)
          .map(s => ({ s, days: Math.ceil((new Date((s.sim_payment_due as string) + 'T00:00:00').getTime() - Date.now()) / 86400000) }))
          .filter(x => x.days <= 14);
        if (due.length === 0) return null;
        const overdue = due.filter(x => x.days < 0).length;
        const soon = due.length - overdue;
        return (
          <Link to="/admin/stations" className="block">
            <div className="flex items-center gap-3 px-4 py-3 rounded-xl border border-amber-500/30 bg-amber-500/5 hover:bg-amber-500/10 transition-colors">
              <CalendarClock className="w-5 h-5 text-amber-400 flex-shrink-0" />
              <div className="text-sm">
                <span className="text-amber-200 font-semibold">{language === 'uz' ? 'SIM toʻlovi' : 'Оплата связи (SIM)'}: </span>
                <span className="text-slate-300">
                  {overdue > 0 && <span className="text-red-400">{language === 'uz' ? `${overdue} ta muddati oʻtgan` : `${overdue} просрочено`}</span>}
                  {overdue > 0 && soon > 0 && ', '}
                  {soon > 0 && (language === 'uz' ? `${soon} ta yaqinlashmoqda` : `${soon} скоро`)}
                </span>
                <span className="text-slate-500 ml-1">→ {language === 'uz' ? 'Stansiyalar' : 'Станции'}</span>
              </div>
            </div>
          </Link>
        );
      })()}

      {/* KPI Bento */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <motion.div variants={itemVariants}>
          <StatCard title={t('admin.statsTotalDistricts')} value={stats.districts} icon={Building} color="info" />
        </motion.div>
        <motion.div variants={itemVariants}>
          <StatCard title={t('admin.statsTotalFarmers')} value={stats.farmers} icon={Users} color="primary" />
        </motion.div>
        <motion.div variants={itemVariants}>
          <StatCard title={t('admin.statsTotalPlots')} value={stats.plots} icon={Sprout} color="primary" />
        </motion.div>
        <motion.div variants={itemVariants}>
          <StatCard 
            title={t('admin.statsTotalArea')} 
            value={formatArea(stats.totalArea)}
            icon={MapPin} 
            color="warning" 
          />
        </motion.div>
      </div>
      
      {/* Warnings */}
      {(stats.unassigned > 0 || stats.orphanFarmers > 0) && (
        <motion.div variants={itemVariants} className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {stats.unassigned > 0 && (
            <Link to="/admin/plots?filter=unassigned" className="block">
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
          {stats.orphanFarmers > 0 && (
            <Link to="/admin/farmers" className="block">
              <GlassCard className="border-blue-500/30 hover:border-blue-500/60 transition-all">
                <div className="flex items-center gap-3">
                  <div className="p-3 bg-blue-500/15 rounded-xl">
                    <Users className="w-6 h-6 text-blue-400" />
                  </div>
                  <div className="flex-1">
                    <div className="text-2xl font-bold text-blue-300">{stats.orphanFarmers}</div>
                    <div className="text-xs text-slate-400">{t('admin.warningOrphanFarmers')}</div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-blue-400" />
                </div>
              </GlassCard>
            </Link>
          )}
        </motion.div>
      )}
      
      {/* Quick Actions */}
      <motion.div variants={itemVariants} className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Link to="/admin/districts/new" className="group">
          <div className="rounded-2xl border border-slate-700/60 bg-gradient-to-br from-purple-500/15 to-purple-600/5 hover:from-purple-500/25 hover:border-purple-500/50 p-5 transition-all">
            <div className="flex items-center gap-3 mb-2">
              <div className="p-2 bg-purple-500/20 rounded-lg"><Plus className="w-4 h-4 text-purple-300" /></div>
              <div className="text-sm font-medium text-white">{t('admin.newDistrict')}</div>
            </div>
            <div className="text-xs text-slate-400">{language === 'uz' ? 'Tuman chegarasini chizing' : 'Нарисуйте границы района'}</div>
          </div>
        </Link>
        <Link to="/admin/farmers/new" className="group">
          <div className="rounded-2xl border border-slate-700/60 bg-gradient-to-br from-blue-500/15 to-blue-600/5 hover:from-blue-500/25 hover:border-blue-500/50 p-5 transition-all">
            <div className="flex items-center gap-3 mb-2">
              <div className="p-2 bg-blue-500/20 rounded-lg"><Plus className="w-4 h-4 text-blue-300" /></div>
              <div className="text-sm font-medium text-white">{t('admin.newFarmer')}</div>
            </div>
            <div className="text-xs text-slate-400">{language === 'uz' ? 'Yangi fermer roʻyxatga olish' : 'Зарегистрировать фермера'}</div>
          </div>
        </Link>
        <Link to="/admin/plots/new" className="group">
          <div className="rounded-2xl border border-slate-700/60 bg-gradient-to-br from-emerald-500/15 to-emerald-600/5 hover:from-emerald-500/25 hover:border-emerald-500/50 p-5 transition-all">
            <div className="flex items-center gap-3 mb-2">
              <div className="p-2 bg-emerald-500/20 rounded-lg"><Plus className="w-4 h-4 text-emerald-300" /></div>
              <div className="text-sm font-medium text-white">{t('admin.newPlot')}</div>
            </div>
            <div className="text-xs text-slate-400">{language === 'uz' ? 'Yer chegarasini chizing va belgilang' : 'Нарисуйте границы поля'}</div>
          </div>
        </Link>
      </motion.div>
      
      {/* Map + assignment stats */}
      <motion.div variants={itemVariants} className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <GlassCard className="p-0 overflow-hidden">
            <div className="p-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">{t('region.regionMap')}</h3>
              <span className="text-xs text-slate-400">{stats.districts} {language === 'uz' ? 'tuman' : 'районов'}</span>
            </div>
            <LeafletMap
              center={region?.centerCoordinates ?? [65.79, 38.86]}
              zoom={8}
              polygons={polygons}
              height="500px"
              fitBounds
              defaultLayer="hybrid"
            />
          </GlassCard>
        </div>
        
        <div className="space-y-4">
          {/* Распределение земель */}
          <GlassCard>
            <div className="flex items-center gap-2 mb-4">
              <Database className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-bold text-white">{language === 'uz' ? 'Yerlar taqsimoti' : 'Распределение земель'}</h3>
            </div>
            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs text-slate-400">{t('admin.statsAssignedPlots')}</span>
                  <span className="text-xs text-emerald-300 font-bold">{stats.assigned}</span>
                </div>
                <div className="h-2 rounded-full bg-slate-800/60 overflow-hidden">
                  <div className="h-full bg-emerald-400/80 rounded-full transition-all" style={{ width: `${stats.plots ? (stats.assigned / stats.plots) * 100 : 0}%` }} />
                </div>
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs text-slate-400">{t('admin.statsUnassignedPlots')}</span>
                  <span className="text-xs text-amber-300 font-bold">{stats.unassigned}</span>
                </div>
                <div className="h-2 rounded-full bg-slate-800/60 overflow-hidden">
                  <div className="h-full bg-amber-400/80 rounded-full transition-all" style={{ width: `${stats.plots ? (stats.unassigned / stats.plots) * 100 : 0}%` }} />
                </div>
              </div>
            </div>
          </GlassCard>
          
          {/* Quick links */}
          <GlassCard>
            <div className="flex items-center gap-2 mb-3">
              <FileText className="w-4 h-4 text-emerald-400" />
              <h3 className="text-sm font-bold text-white">{language === 'uz' ? 'Tezkor havolalar' : 'Быстрые ссылки'}</h3>
            </div>
            <div className="space-y-1">
              <Link to="/admin/districts" className="flex items-center justify-between p-2.5 rounded-lg hover:bg-slate-800/50 text-sm text-slate-300 transition-colors">
                <span>{t('admin.districts')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <Link to="/admin/farmers" className="flex items-center justify-between p-2.5 rounded-lg hover:bg-slate-800/50 text-sm text-slate-300 transition-colors">
                <span>{t('admin.farmers')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
              <Link to="/admin/plots" className="flex items-center justify-between p-2.5 rounded-lg hover:bg-slate-800/50 text-sm text-slate-300 transition-colors">
                <span>{t('admin.plots')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </GlassCard>
        </div>
      </motion.div>
    </motion.div>
  );
};
