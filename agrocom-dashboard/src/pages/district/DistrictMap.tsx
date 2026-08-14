import React, { useState } from 'react';
import { useParams, Navigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Filter, Layers } from 'lucide-react';
import { GlassCard } from '../../components/ui/GlassCard';
import { Badge } from '../../components/ui/Badge';
import { LeafletMap, type MapPolygon } from '../../components/map/LeafletMap';
import { useData } from '../../store/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { derivePlotMetrics } from '../../utils/derivedState';
import { useDerivedVersion } from '../../hooks/useDerivedVersion';
import type { CropType, Status } from '../../types';

export const DistrictMap: React.FC = () => {
  const { districtId } = useParams<{ districtId: string }>();
  const { language, t } = useLanguage();
  const data = useData();
  useDerivedVersion();
  const [cropFilter, setCropFilter] = useState<CropType | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<Status | 'all'>('all');
  
  const district = data.districts.find(d => d.id === districtId);
  if (!district) return <Navigate to="/login" replace />;
  
  let plots = data.getPlotsByDistrict(districtId || '');
  // Аннотируем каждый плот его derived статусом (единый источник истины)
  let plotsWithMetrics = plots.map(p => ({ plot: p, metrics: derivePlotMetrics(p) }));
  if (cropFilter !== 'all')   plotsWithMetrics = plotsWithMetrics.filter(({ plot }) => plot.crop === cropFilter);
  if (statusFilter !== 'all') plotsWithMetrics = plotsWithMetrics.filter(({ metrics }) => metrics.status === statusFilter);
  
  const polygons: MapPolygon[] = plotsWithMetrics.map(({ plot: p, metrics: m }) => ({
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
        {p.target_yield_centners_per_ha != null && (
          <div className="text-emerald-400">{p.target_yield_centners_per_ha} ц/га (план)</div>
        )}
      </div>
    ),
  }));
  
  // Счётчики статусов — из derived
  const statusCounts = {
    optimal:  plotsWithMetrics.filter(({ metrics }) => metrics.status === 'optimal').length,
    warning:  plotsWithMetrics.filter(({ metrics }) => metrics.status === 'warning').length,
    critical: plotsWithMetrics.filter(({ metrics }) => metrics.status === 'critical').length,
  };
  
  const districtName = language === 'uz' ? district.name_uz : district.name_ru;
  const crops: (CropType | 'all')[] = ['all', 'cotton', 'wheat', 'tomato', 'corn', 'rice'];
  const statuses: (Status | 'all')[] = ['all', 'optimal', 'warning', 'critical'];
  
  return (
    <motion.div
      className="p-8 space-y-6 h-[calc(100vh-80px)] flex flex-col"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold text-white tracking-tight neon-text-primary">
            {districtName} — {t('district.mapTitle')}
          </h2>
          <p className="text-slate-400 mt-2">{plotsWithMetrics.length} {language === 'uz' ? 'yer ko\'rsatilmoqda' : 'полей показано'}</p>
        </div>
      </div>
      
      {/* Filters */}
      <GlassCard className="flex flex-wrap items-center gap-4 py-4">
        <div className="flex items-center gap-2 text-slate-400 text-sm">
          <Filter className="w-4 h-4" /> 
          <span>{t('common.filter')}:</span>
        </div>
        
        {/* Crop Filter */}
        <div className="flex flex-wrap gap-2">
          {crops.map(crop => (
            <button
              key={crop}
              onClick={() => setCropFilter(crop)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-all ${
                cropFilter === crop 
                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/50' 
                  : 'bg-slate-800/50 text-slate-400 border-slate-700/50 hover:border-slate-500'
              }`}
            >
              {crop === 'all' ? (language === 'uz' ? 'Barchasi' : 'Все') : t(`crop.${crop}` as any)}
            </button>
          ))}
        </div>
        
        <div className="h-6 w-px bg-slate-700/50"></div>
        
        {/* Status Filter */}
        <div className="flex flex-wrap gap-2">
          {statuses.map(s => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-all ${
                statusFilter === s 
                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/50' 
                  : 'bg-slate-800/50 text-slate-400 border-slate-700/50 hover:border-slate-500'
              }`}
            >
              {s === 'all' ? (language === 'uz' ? 'Barchasi' : 'Все') : t(`status.${s}` as any)}
            </button>
          ))}
        </div>
        
        <div className="h-6 w-px bg-slate-700/50"></div>
        
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-slate-400" />
          <Badge variant="success">{statusCounts.optimal} OK</Badge>
          <Badge variant="warning">{statusCounts.warning}</Badge>
          <Badge variant="danger">{statusCounts.critical}</Badge>
        </div>
      </GlassCard>
      
      {/* Map */}
      <div className="flex-1">
        <GlassCard className="h-full p-0 overflow-hidden">
          <LeafletMap 
            center={district.centerCoordinates}
            zoom={11}
            polygons={polygons}
            height="100%"
            fitBounds={true}
          />
        </GlassCard>
      </div>
    </motion.div>
  );
};
