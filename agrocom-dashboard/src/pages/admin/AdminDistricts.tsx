import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Plus, Search, Edit2, Trash2, MapPin, Users, Sprout, Building } from 'lucide-react';
import { GlassCard } from '../../components/ui/GlassCard';
import { LeafletMap, type MapPolygon } from '../../components/map/LeafletMap';
import { useData } from '../../store/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';

export const AdminDistricts: React.FC = () => {
  const { language, t } = useLanguage();
  const data = useData();
  const region = data.regions[0];
  const [search, setSearch] = useState('');
  
  const filteredDistricts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return data.districts;
    return data.districts.filter(d => 
      d.name_uz.toLowerCase().includes(q) || 
      d.name_ru.toLowerCase().includes(q)
    );
  }, [data.districts, search]);
  
  const polygons: MapPolygon[] = data.districts
    .filter(d => d.boundaryPolygon != null)
    .map(d => ({
      id: d.id,
      name: language === 'uz' ? d.name_uz : d.name_ru,
      coordinates: d.boundaryPolygon as [number, number][],
      color: '#8B5CF6',
      fillOpacity: 0.18,
    }));
  
  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`${t('admin.deleteDistrictConfirm')} (${name})`)) return;
    try { await data.deleteDistrict(id); } catch (e) { alert(e instanceof Error ? e.message : 'Error'); }
  };
  
  return (
    <div className="p-8 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <div className="w-9 h-9 rounded-xl bg-purple-500/20 border border-purple-500/40 flex items-center justify-center">
              <Building className="w-4 h-4 text-purple-400" />
            </div>
            <h2 className="text-2xl font-bold text-white">{t('admin.districts')}</h2>
          </div>
          <p className="text-slate-400 text-sm">{filteredDistricts.length} {language === 'uz' ? 'tuman' : 'районов'}</p>
        </div>
        
        <Link to="/admin/districts/new" className="flex items-center gap-2 px-4 py-2.5 bg-purple-500/20 hover:bg-purple-500/30 text-purple-300 border border-purple-500/40 rounded-xl text-sm font-medium transition-all shadow-[0_0_15px_rgba(139,92,246,0.2)]">
          <Plus className="w-4 h-4" />
          {t('admin.newDistrict')}
        </Link>
      </div>
      
      <GlassCard className="p-0 overflow-hidden">
        <LeafletMap center={region?.centerCoordinates ?? [65.79, 38.86]} zoom={8} polygons={polygons} height="380px" fitBounds defaultLayer="hybrid" />
      </GlassCard>
      
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('common.search')}
          className="w-full pl-10 pr-4 py-2.5 bg-slate-800/40 border border-slate-700/60 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/50"
        />
      </div>
      
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredDistricts.map((d, idx) => {
          const districtPlots = data.getPlotsByDistrict(d.id);
          const plotCount = districtPlots.length;
          const farmerCount = data.getFarmersByDistrict(d.id).length;
          const totalArea = districtPlots.reduce((s, p) => s + (p.area_ha || 0), 0);
          const name = language === 'uz' ? d.name_uz : d.name_ru;
          
          return (
            <motion.div
              key={d.id}
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.03 }}
            >
              <GlassCard className="hover:border-emerald-500/40 transition-all">
                <div className="flex items-start justify-between mb-3">
                  <div className="flex-1 min-w-0">
                    <h3 className="text-base font-bold text-white truncate">{name}</h3>
                    <div className="text-xs text-slate-500 font-mono mt-0.5">{d.id}</div>
                  </div>
                  <div className="flex gap-1 ml-2">
                    <Link to={`/admin/districts/${d.id}/edit`} className="p-2 rounded-lg hover:bg-slate-700/60 text-slate-400 hover:text-emerald-300 transition-colors" title={t('common.edit')}>
                      <Edit2 className="w-3.5 h-3.5" />
                    </Link>
                    <button onClick={() => handleDelete(d.id, name)} className="p-2 rounded-lg hover:bg-red-500/15 text-slate-400 hover:text-red-300 transition-colors" title={t('common.delete')}>
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 rounded-lg bg-slate-800/40">
                    <Sprout className="w-3.5 h-3.5 text-emerald-400 mx-auto mb-1" />
                    <div className="text-sm font-bold text-white">{plotCount}</div>
                    <div className="text-[9px] text-slate-500 uppercase">{language === 'uz' ? 'yer' : 'поля'}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-800/40">
                    <Users className="w-3.5 h-3.5 text-blue-400 mx-auto mb-1" />
                    <div className="text-sm font-bold text-white">{farmerCount}</div>
                    <div className="text-[9px] text-slate-500 uppercase">{language === 'uz' ? 'fermer' : 'фермер'}</div>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-800/40">
                    <MapPin className="w-3.5 h-3.5 text-amber-400 mx-auto mb-1" />
                    <div className="text-sm font-bold text-white">
                      {totalArea < 1000 
                        ? Math.round(totalArea)
                        : `${(totalArea / 1000).toFixed(1)}K`
                      }
                    </div>
                    <div className="text-[9px] text-slate-500 uppercase">{t('common.hectares')}</div>
                  </div>
                </div>
              </GlassCard>
            </motion.div>
          );
        })}
      </div>
      
      {filteredDistricts.length === 0 && (
        <div className="text-center py-16 text-slate-500">
          <Building className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <div className="text-sm">{t('common.noData')}</div>
        </div>
      )}
    </div>
  );
};
