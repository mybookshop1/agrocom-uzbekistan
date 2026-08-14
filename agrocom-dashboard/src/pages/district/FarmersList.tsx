import React, { useState, useMemo } from 'react';
import { useParams, Link, Navigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Search, Users, Star, Phone, ArrowRight } from 'lucide-react';
import { GlassCard } from '../../components/ui/GlassCard';
import { useData } from '../../store/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { aggregateFarmer, ndviColor as ndviColorClass } from '../../utils/derivedState';
import { useDerivedVersion } from '../../hooks/useDerivedVersion';

export const FarmersList: React.FC = () => {
  const { districtId } = useParams<{ districtId: string }>();
  const { language, t } = useLanguage();
  const data = useData();
  const derivedVersion = useDerivedVersion();
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'area' | 'score' | 'plots'>('score');
  
  const district = data.districts.find(d => d.id === districtId);
  
  const farmsWithStats = useMemo(() => {
    if (!districtId) return [];
    const farms = data.getFarmersByDistrict(districtId);
    return farms
      .map(f => {
        const plots = data.getPlotsForFarmerInDistrict(f.id, districtId);
        const agg = aggregateFarmer(plots);
        // computedScore: NDVI-based 0-1000 (либо null если данных нет)
        const computedScore = agg.avgNDVI != null
          ? Math.round(Math.max(0, Math.min(1, (agg.avgNDVI - 0.2) / 0.6)) * 1000)
          : null;
        return { ...f, ...agg, computedScore };
      })
      .filter(f => !search || f.ownerName.toLowerCase().includes(search.toLowerCase()))
      .sort((a, b) => {
        if (sortBy === 'name') return a.ownerName.localeCompare(b.ownerName);
        if (sortBy === 'area') return b.totalArea - a.totalArea;
        if (sortBy === 'score') return (b.computedScore ?? -1) - (a.computedScore ?? -1);
        return b.plotCount - a.plotCount;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [districtId, data, search, sortBy, derivedVersion]);
  
  if (!district) return <Navigate to="/login" replace />;
  
  const districtName = language === 'uz' ? district.name_uz : district.name_ru;
  
  const getScoreColor = (score: number) => {
    if (score >= 800) return 'text-emerald-400';
    if (score >= 600) return 'text-amber-400';
    return 'text-red-400';
  };
  
  const getScoreLetter = (score: number) => {
    if (score >= 900) return 'A+';
    if (score >= 800) return 'A';
    if (score >= 700) return 'B+';
    if (score >= 600) return 'B';
    if (score >= 500) return 'C';
    return 'D';
  };
  
  return (
    <motion.div
      className="p-8 space-y-6"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-3xl font-bold text-white tracking-tight neon-text-primary flex items-center gap-3">
            <Users className="text-emerald-400" /> {districtName}
          </h2>
          <p className="text-slate-400 mt-2">{farmsWithStats.length} {language === 'uz' ? 'fermer topildi' : 'фермеров найдено'}</p>
        </div>
      </div>
      
      {/* Search + Filters */}
      <GlassCard className="flex flex-wrap items-center gap-4">
        <div className="relative flex-1 min-w-[300px]">
          <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
            <Search className="h-4 w-4 text-slate-500" />
          </div>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="block w-full pl-11 pr-4 py-2.5 bg-slate-800/50 border border-slate-700/50 rounded-xl text-sm placeholder-slate-500 text-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
            placeholder={t('common.search')}
          />
        </div>
        
        <div className="flex gap-2 text-sm">
          {(['score', 'area', 'plots', 'name'] as const).map(s => (
            <button
              key={s}
              onClick={() => setSortBy(s)}
              className={`px-3 py-2 rounded-lg border transition-all ${
                sortBy === s 
                  ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/50' 
                  : 'bg-slate-800/50 text-slate-400 border-slate-700/50 hover:border-slate-500'
              }`}
            >
              {s === 'score' ? (language === 'uz' ? 'Reyting' : 'Рейтинг') 
               : s === 'area' ? t('common.hectares') 
               : s === 'plots' ? (language === 'uz' ? 'Yerlar' : 'Поля')
               : (language === 'uz' ? 'Ism' : 'Имя')}
            </button>
          ))}
        </div>
      </GlassCard>
      
      {/* Farmers Table */}
      <GlassCard className="p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-slate-900/50 border-b border-slate-700/50">
              <tr className="text-slate-400 text-xs font-semibold uppercase tracking-wider">
                <th className="px-6 py-4">{language === 'uz' ? 'Fermer' : 'Фермер'}</th>
                <th className="px-6 py-4 text-center">{language === 'uz' ? 'Yerlar' : 'Поля'}</th>
                <th className="px-6 py-4 text-center">{t('common.hectares')}</th>
                <th className="px-6 py-4 text-center">NDVI</th>
                <th className="px-6 py-4 text-center">{language === 'uz' ? 'Prognoz' : 'Прогноз'}</th>
                <th className="px-6 py-4 text-center">{language === 'uz' ? 'Reyting' : 'Скоринг'}</th>
                <th className="px-6 py-4 text-right">{language === 'uz' ? 'Amal' : 'Действие'}</th>
              </tr>
            </thead>
            <tbody>
              {farmsWithStats.map((farm, idx) => (
                <motion.tr
                  key={farm.id}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: idx * 0.02 }}
                  className="border-b border-slate-800/50 hover:bg-slate-800/40 transition-colors"
                >
                  <td className="px-6 py-4">
                    <div>
                      <div className="text-sm font-medium text-slate-200">{farm.ownerName}</div>
                      <div className="text-xs text-slate-500 flex items-center gap-1 mt-1">
                        <Phone className="w-3 h-3" /> {farm.contactPhone}
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4 text-center text-sm text-slate-200 font-medium">
                    {farm.plotCount}
                  </td>
                  <td className="px-6 py-4 text-center text-sm text-slate-200 font-medium">
                    {farm.totalArea.toFixed(1)}
                  </td>
                  <td className="px-6 py-4 text-center">
                    <span className={`text-sm font-bold ${farm.avgNDVI != null ? ndviColorClass(farm.avgNDVI) : 'text-slate-500'}`}>
                      {farm.avgNDVI != null ? farm.avgNDVI.toFixed(2) : '—'}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-center text-sm text-slate-200">
                    {farm.totalForecast.toFixed(1)} т
                  </td>
                  <td className="px-6 py-4 text-center">
                    {farm.computedScore != null ? (
                      <div className="flex items-center justify-center gap-2">
                        <Star className={`w-4 h-4 ${getScoreColor(farm.computedScore)}`} />
                        <span className={`text-sm font-bold ${getScoreColor(farm.computedScore)}`}>
                          {getScoreLetter(farm.computedScore)} ({farm.computedScore})
                        </span>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-500">—</span>
                    )}
                  </td>
                  <td className="px-6 py-4 text-right">
                    <Link
                      to={`/farm/${farm.id}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 rounded-lg border border-emerald-500/30 transition-all text-xs font-medium"
                    >
                      {t('district.viewFarmer')} <ArrowRight className="w-3 h-3" />
                    </Link>
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>
        
        {farmsWithStats.length === 0 && (
          <div className="text-center text-slate-500 py-12 text-sm">
            {t('common.noData')}
          </div>
        )}
      </GlassCard>
    </motion.div>
  );
};
