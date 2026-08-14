import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Plus, Search, Edit2, Trash2, Phone, Mail, Sprout, MapPin, Users, Award, AlertCircle } from 'lucide-react';
import { GlassCard } from '../../components/ui/GlassCard';
import { useData } from '../../store/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';

type SortField = 'name' | 'plots' | 'area' | 'score';

export const AdminFarmers: React.FC = () => {
  const { language, t } = useLanguage();
  const data = useData();
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortField>('name');
  const [showOnlyOrphans, setShowOnlyOrphans] = useState(false);
  
  const farmersList = useMemo(() => {
    let result = data.farms.map(f => {
      const plots = data.plots.filter(p => p.farmId === f.id);
      const districts = data.getDistrictsForFarmer(f.id);
      const totalArea = plots.reduce((s, p) => s + p.area_ha, 0);
      return { farmer: f, plotCount: plots.length, districts, totalArea };
    });
    
    if (showOnlyOrphans) result = result.filter(r => r.plotCount === 0);
    
    const q = search.trim().toLowerCase();
    if (q) {
      result = result.filter(r => 
        r.farmer.ownerName.toLowerCase().includes(q) ||
        (r.farmer.email || '').toLowerCase().includes(q) ||
        r.farmer.contactPhone.includes(q)
      );
    }
    
    result.sort((a, b) => {
      switch (sortBy) {
        case 'plots': return b.plotCount - a.plotCount;
        case 'area': return b.totalArea - a.totalArea;
        // 'score' больше не используется — сортируем по площади как fallback
        case 'score': return b.totalArea - a.totalArea;
        default: return a.farmer.ownerName.localeCompare(b.farmer.ownerName);
      }
    });
    
    return result;
  }, [data, search, sortBy, showOnlyOrphans]);
  
  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`${t('admin.deleteFarmerConfirm')}\n\n${name}`)) return;
    try { await data.deleteFarmer(id); } catch (e) { alert(e instanceof Error ? e.message : 'Error'); }
  };
  
  return (
    <div className="p-8 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <div className="w-9 h-9 rounded-xl bg-blue-500/20 border border-blue-500/40 flex items-center justify-center">
              <Users className="w-4 h-4 text-blue-400" />
            </div>
            <h2 className="text-2xl font-bold text-white">{t('admin.farmers')}</h2>
          </div>
          <p className="text-slate-400 text-sm">{farmersList.length} / {data.farms.length}</p>
        </div>
        
        <Link to="/admin/farmers/new" className="flex items-center gap-2 px-4 py-2.5 bg-blue-500/20 hover:bg-blue-500/30 text-blue-300 border border-blue-500/40 rounded-xl text-sm font-medium transition-all shadow-[0_0_15px_rgba(59,130,246,0.2)]">
          <Plus className="w-4 h-4" />
          {t('admin.newFarmer')}
        </Link>
      </div>
      
      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[280px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('common.search')}
            className="w-full pl-10 pr-4 py-2.5 bg-slate-800/40 border border-slate-700/60 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/50"
          />
        </div>
        
        <div className="flex items-center gap-1 p-1 bg-slate-800/40 border border-slate-700/60 rounded-xl">
          {(['name', 'plots', 'area', 'score'] as SortField[]).map(s => (
            <button
              key={s}
              onClick={() => setSortBy(s)}
              className={`px-3 py-1.5 text-xs rounded-lg transition-colors ${
                sortBy === s 
                  ? 'bg-emerald-500/20 text-emerald-300' 
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {s === 'name' && (language === 'uz' ? 'Ism' : 'Имя')}
              {s === 'plots' && (language === 'uz' ? 'Yerlar' : 'Земель')}
              {s === 'area' && (language === 'uz' ? 'Maydon' : 'Площадь')}
              {s === 'score' && 'Score'}
            </button>
          ))}
        </div>
        
        <button
          onClick={() => setShowOnlyOrphans(!showOnlyOrphans)}
          className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs transition-all border ${
            showOnlyOrphans 
              ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' 
              : 'bg-slate-800/40 text-slate-400 border-slate-700/60 hover:border-amber-500/30'
          }`}
        >
          <AlertCircle className="w-3.5 h-3.5" />
          {language === 'uz' ? 'Yersiz fermerlar' : 'Без земель'}
        </button>
      </div>
      
      {/* List */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {farmersList.map(({ farmer, plotCount, districts, totalArea }, idx) => (
          <motion.div
            key={farmer.id}
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: Math.min(idx * 0.02, 0.5) }}
          >
            <GlassCard className="hover:border-emerald-500/40 transition-all">
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center flex-shrink-0">
                    <span className="text-sm font-bold text-blue-300">{farmer.ownerName.split(' ')[0][0]}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-bold text-white truncate">{farmer.ownerName}</h3>
                    <div className="flex items-center gap-2 mt-0.5 text-xs text-slate-500">
                      <Award className="w-3 h-3" />
                      <span>{plotCount} {language === 'uz' ? 'yer' : 'полей'}</span>
                    </div>
                  </div>
                </div>
                <div className="flex gap-1 flex-shrink-0">
                  <Link to={`/admin/farmers/${farmer.id}/edit`} className="p-1.5 rounded-lg hover:bg-slate-700/60 text-slate-400 hover:text-emerald-300" title={t('common.edit')}>
                    <Edit2 className="w-3.5 h-3.5" />
                  </Link>
                  <button onClick={() => handleDelete(farmer.id, farmer.ownerName)} className="p-1.5 rounded-lg hover:bg-red-500/15 text-slate-400 hover:text-red-300" title={t('common.delete')}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              
              <div className="space-y-1.5 text-xs text-slate-300 mb-3">
                <div className="flex items-center gap-2">
                  <Phone className="w-3 h-3 text-slate-500" />
                  <span className="truncate">{farmer.contactPhone}</span>
                </div>
                {farmer.email && (
                  <div className="flex items-center gap-2">
                    <Mail className="w-3 h-3 text-slate-500" />
                    <span className="truncate">{farmer.email}</span>
                  </div>
                )}
              </div>
              
              <div className="grid grid-cols-3 gap-2 text-center pt-3 border-t border-slate-700/40">
                <div>
                  <Sprout className="w-3.5 h-3.5 text-emerald-400 mx-auto mb-1" />
                  <div className="text-xs font-bold text-white">{plotCount}</div>
                  <div className="text-[9px] text-slate-500 uppercase">{language === 'uz' ? 'yer' : 'поля'}</div>
                </div>
                <div>
                  <MapPin className="w-3.5 h-3.5 text-amber-400 mx-auto mb-1" />
                  <div className="text-xs font-bold text-white">{totalArea.toFixed(0)}</div>
                  <div className="text-[9px] text-slate-500 uppercase">{t('common.hectares')}</div>
                </div>
                <div>
                  <Users className="w-3.5 h-3.5 text-purple-400 mx-auto mb-1" />
                  <div className="text-xs font-bold text-white">{districts.length}</div>
                  <div className="text-[9px] text-slate-500 uppercase">{language === 'uz' ? 'tuman' : 'районы'}</div>
                </div>
              </div>
              
              {districts.length > 0 && (
                <div className="mt-3 pt-3 border-t border-slate-700/40 flex flex-wrap gap-1">
                  {districts.map(d => (
                    <Link key={d.id} to={`/admin/district/${d.id}`} className="px-2 py-0.5 rounded-md text-[10px] bg-purple-500/15 text-purple-300 hover:bg-purple-500/25 border border-purple-500/25">
                      {language === 'uz' ? d.name_uz : d.name_ru}
                    </Link>
                  ))}
                </div>
              )}
            </GlassCard>
          </motion.div>
        ))}
      </div>
      
      {farmersList.length === 0 && (
        <div className="text-center py-16 text-slate-500">
          <Users className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <div className="text-sm">{t('common.noData')}</div>
        </div>
      )}
    </div>
  );
};
