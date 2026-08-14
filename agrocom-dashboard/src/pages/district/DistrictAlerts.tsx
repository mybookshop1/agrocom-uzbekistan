import React, { useState, useMemo } from 'react';
import { useParams, Link, Navigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Bell, MapPin, Clock, ArrowRight, AlertCircle } from 'lucide-react';
import { GlassCard } from '../../components/ui/GlassCard';
import { Badge } from '../../components/ui/Badge';
import { useData } from '../../store/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import type { AlertType } from '../../types';
import { generateAlertsForPlots } from '../../utils/alertGenerator';

export const DistrictAlerts: React.FC = () => {
  const { districtId } = useParams<{ districtId: string }>();
  const { language, t } = useLanguage();
  const data = useData();
  const [filter, setFilter] = useState<AlertType | 'all'>('all');
  
  const district = data.districts.find(d => d.id === districtId);
  
  const alerts = useMemo(() => {
    if (!districtId) return [];
    const districtPlots = data.getPlotsByDistrict(districtId);
    let list = generateAlertsForPlots(districtPlots);
    if (filter !== 'all') list = list.filter(a => a.type === filter);
    return list.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [districtId, data, filter]);
  
  if (!district) return <Navigate to="/login" replace />;
  
  const districtName = language === 'uz' ? district.name_uz : district.name_ru;
  const types: (AlertType | 'all')[] = ['all', 'frost', 'pest', 'water', 'disease', 'soil', 'weather'];
  
  return (
    <motion.div
      className="p-8 space-y-6"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold text-white tracking-tight neon-text-danger flex items-center gap-3">
            <Bell className="text-amber-400" /> {districtName}
          </h2>
          <p className="text-slate-400 mt-2">{alerts.length} {language === 'uz' ? 'alert' : 'алертов'}</p>
        </div>
      </div>
      
      {/* Filters */}
      <GlassCard className="flex flex-wrap items-center gap-3">
        <span className="text-slate-400 text-sm">{t('common.filter')}:</span>
        {types.map(type => (
          <button
            key={type}
            onClick={() => setFilter(type)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-all ${
              filter === type 
                ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/50' 
                : 'bg-slate-800/50 text-slate-400 border-slate-700/50 hover:border-slate-500'
            }`}
          >
            {type === 'all' ? (language === 'uz' ? 'Barchasi' : 'Все') : t(`alert.${type}` as any)}
          </button>
        ))}
      </GlassCard>
      
      {/* Alerts List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {alerts.map((alert, idx) => {
          const plot = data.plots.find(p => p.id === alert.plotId);
          const colorClass = alert.level === 'critical' 
            ? 'border-red-500/40 bg-red-500/5' 
            : 'border-amber-500/40 bg-amber-500/5';
          
          return (
            <motion.div
              key={alert.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.03 }}
            >
              <Link
                to={`/plot/${alert.plotId}`}
                className={`block p-5 rounded-2xl border-2 ${colorClass} hover:scale-[1.02] transition-all group`}
              >
                <div className="flex justify-between items-start mb-3">
                  <Badge variant={alert.level === 'critical' ? 'danger' : 'warning'} className="px-3 py-1">
                    <AlertCircle className="w-3 h-3 mr-1.5" /> 
                    {t(`alert.${alert.type}` as any)}
                  </Badge>
                  <div className="flex items-center gap-1 text-xs text-slate-500">
                    <Clock className="w-3 h-3" /> 
                    {new Date(alert.timestamp).toLocaleString(language === 'uz' ? 'uz-UZ' : 'ru-RU', { 
                      day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' 
                    })}
                  </div>
                </div>
                
                <p className="text-sm text-slate-200 leading-relaxed mb-4">
                  {language === 'uz' ? alert.message_uz : alert.message_ru}
                </p>
                
                {plot && (
                  <div className="flex items-center justify-between pt-3 border-t border-slate-700/30 text-xs">
                    <div className="flex items-center gap-2 text-slate-400">
                      <MapPin className="w-3 h-3" />
                      <span>{language === 'uz' ? plot.name_uz : plot.name_ru} • {plot.area_ha} ha</span>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-500 group-hover:text-emerald-400 group-hover:translate-x-1 transition-all" />
                  </div>
                )}
              </Link>
            </motion.div>
          );
        })}
      </div>
      
      {alerts.length === 0 && (
        <GlassCard className="py-16 text-center">
          <Bell className="w-16 h-16 text-slate-600 mx-auto mb-4" />
          <p className="text-slate-500">{t('common.noData')}</p>
        </GlassCard>
      )}
    </motion.div>
  );
};
