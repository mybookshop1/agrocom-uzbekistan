import React, { useMemo, useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Plus, Search, Edit2, Trash2, Sprout, User, 
  CheckSquare, Square, X, QrCode, AlertCircle, Building,
} from 'lucide-react';
import { GlassCard } from '../../components/ui/GlassCard';
import { useData } from '../../store/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { QrCodeModal } from '../../components/admin/QrCodeModal';
import type { Plot, CropType } from '../../types';

const CROPS: CropType[] = ['cotton', 'wheat', 'tomato', 'corn', 'rice'];

export const AdminPlots: React.FC = () => {
  const { language, t } = useLanguage();
  const data = useData();
  const [searchParams] = useSearchParams();
  
  const [search, setSearch] = useState('');
  const [filterCrop, setFilterCrop] = useState<CropType | 'all'>('all');
  const [filterDistrict, setFilterDistrict] = useState<string>('all');
  const [filterAssignment, setFilterAssignment] = useState<'all' | 'assigned' | 'unassigned'>(
    searchParams.get('filter') === 'unassigned' ? 'unassigned' : 'all'
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkFarmId, setBulkFarmId] = useState<string>('');
  const [qrPlot, setQrPlot] = useState<Plot | null>(null);
  
  // Сброс выбора при изменении фильтров
  useEffect(() => {
    setSelectedIds(new Set());
  }, [filterCrop, filterDistrict, filterAssignment, search]);
  
  const plotsList = useMemo(() => {
    let list = data.plots;
    
    if (filterCrop !== 'all') list = list.filter(p => p.crop === filterCrop);
    if (filterAssignment === 'assigned') list = list.filter(p => p.farmId);
    if (filterAssignment === 'unassigned') list = list.filter(p => !p.farmId);
    
    if (filterDistrict !== 'all') {
      const distSet = new Set(data.getPlotsByDistrict(filterDistrict).map(p => p.id));
      list = list.filter(p => distSet.has(p.id));
    }
    
    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter(p => 
        p.name_uz.toLowerCase().includes(q) || 
        p.name_ru.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q)
      );
    }
    
    return list;
  }, [data.plots, data, filterCrop, filterDistrict, filterAssignment, search]);
  
  const toggleSelect = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };
  
  const toggleSelectAll = () => {
    if (selectedIds.size === plotsList.length) setSelectedIds(new Set());
    else setSelectedIds(new Set(plotsList.map(p => p.id)));
  };
  
  const handleBulkAssign = async () => {
    if (selectedIds.size === 0 || !bulkFarmId) return;
    try { await data.bulkAssignPlots(Array.from(selectedIds), bulkFarmId); setSelectedIds(new Set()); setBulkFarmId(''); }
    catch (e) { alert(e instanceof Error ? e.message : 'Error'); }
  };

  const handleBulkUnassign = async () => {
    if (selectedIds.size === 0) return;
    if (!confirm(`Убрать владельцев у ${selectedIds.size} земель?`)) return;
    try { await data.bulkAssignPlots(Array.from(selectedIds), null); setSelectedIds(new Set()); }
    catch (e) { alert(e instanceof Error ? e.message : 'Error'); }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    if (!confirm(`${language === 'uz' ? 'Tanlangan' : 'Удалить'} ${selectedIds.size} ${language === 'uz' ? 'yer oʻchirilsinmi?' : 'земель?'}`)) return;
    try { await data.bulkDeletePlots(Array.from(selectedIds)); setSelectedIds(new Set()); }
    catch (e) { alert(e instanceof Error ? e.message : 'Error'); }
  };

  const handleDeletePlot = async (id: string, name: string) => {
    if (!confirm(`${t('admin.deletePlotConfirm')} (${name})`)) return;
    try { await data.deletePlot(id); } catch (e) { alert(e instanceof Error ? e.message : 'Error'); }
  };
  
  return (
    <div className="p-8 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center">
              <Sprout className="w-4 h-4 text-emerald-400" />
            </div>
            <h2 className="text-2xl font-bold text-white">{t('admin.plots')}</h2>
          </div>
          <p className="text-slate-400 text-sm">{plotsList.length} / {data.plots.length}</p>
        </div>
        
        <Link to="/admin/plots/new" className="flex items-center gap-2 px-4 py-2.5 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 rounded-xl text-sm font-medium transition-all shadow-[0_0_15px_rgba(16,185,129,0.2)]">
          <Plus className="w-4 h-4" />
          {t('admin.newPlot')}
        </Link>
      </div>
      
      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[260px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('common.search')}
            className="w-full pl-10 pr-4 py-2.5 bg-slate-800/40 border border-slate-700/60 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/50"
          />
        </div>
        
        <select
          value={filterCrop}
          onChange={(e) => setFilterCrop(e.target.value as any)}
          className="px-3 py-2.5 bg-slate-800/40 border border-slate-700/60 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500/50"
        >
          <option value="all">{language === 'uz' ? 'Hamma ekinlar' : 'Все культуры'}</option>
          {CROPS.map(c => <option key={c} value={c}>{c}</option>)}
        </select>
        
        <select
          value={filterDistrict}
          onChange={(e) => setFilterDistrict(e.target.value)}
          className="px-3 py-2.5 bg-slate-800/40 border border-slate-700/60 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500/50 max-w-[200px]"
        >
          <option value="all">{language === 'uz' ? 'Hamma tumanlar' : 'Все районы'}</option>
          {data.districts.map(d => (
            <option key={d.id} value={d.id}>{language === 'uz' ? d.name_uz : d.name_ru}</option>
          ))}
        </select>
        
        <div className="flex items-center gap-1 p-1 bg-slate-800/40 border border-slate-700/60 rounded-xl">
          {(['all', 'assigned', 'unassigned'] as const).map(f => (
            <button
              key={f}
              onClick={() => setFilterAssignment(f)}
              className={`px-3 py-1.5 text-xs rounded-lg transition-colors ${
                filterAssignment === f 
                  ? f === 'unassigned' ? 'bg-amber-500/20 text-amber-300' : 'bg-emerald-500/20 text-emerald-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {f === 'all' && (language === 'uz' ? 'Hamma' : 'Все')}
              {f === 'assigned' && (language === 'uz' ? 'Egasi bor' : 'С владельцем')}
              {f === 'unassigned' && (
                <span className="flex items-center gap-1.5">
                  <AlertCircle className="w-3 h-3" />
                  {language === 'uz' ? 'Egasiz' : 'Без владельца'}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
      
      {/* Bulk action bar */}
      <AnimatePresence>
        {selectedIds.size > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="sticky top-4 z-30 backdrop-blur-md bg-emerald-500/10 border border-emerald-500/40 rounded-2xl px-4 py-3 flex items-center justify-between flex-wrap gap-3 shadow-xl"
          >
            <div className="flex items-center gap-3">
              <CheckSquare className="w-4 h-4 text-emerald-300" />
              <span className="text-sm text-emerald-200 font-medium">
                {selectedIds.size} {t('admin.bulkSelected')}
              </span>
              <button onClick={() => setSelectedIds(new Set())} className="p-1 rounded-lg hover:bg-emerald-500/20 text-emerald-300">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={bulkFarmId}
                onChange={(e) => setBulkFarmId(e.target.value)}
                className="px-3 py-2 bg-slate-900/60 border border-slate-700/60 rounded-xl text-xs text-white focus:outline-none max-w-[200px]"
              >
                <option value="">{t('admin.bulkAssignTo')}...</option>
                {data.farms.map(f => (
                  <option key={f.id} value={f.id}>{f.ownerName}</option>
                ))}
              </select>
              <button
                onClick={handleBulkAssign}
                disabled={!bulkFarmId}
                className="px-3 py-2 bg-emerald-500/25 hover:bg-emerald-500/35 disabled:opacity-40 border border-emerald-500/40 text-emerald-200 rounded-xl text-xs font-medium"
              >
                {t('common.confirm')}
              </button>
              <button onClick={handleBulkUnassign} className="px-3 py-2 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 rounded-xl text-xs">
                {t('admin.bulkUnassign')}
              </button>
              <button onClick={handleBulkDelete} className="px-3 py-2 bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-300 rounded-xl text-xs">
                <Trash2 className="w-3 h-3 inline mr-1" />
                {t('admin.bulkDelete')}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      
      {/* Select all */}
      <div className="flex items-center gap-2 text-xs text-slate-400">
        <button onClick={toggleSelectAll} className="flex items-center gap-2 hover:text-emerald-300 transition-colors">
          {selectedIds.size === plotsList.length && plotsList.length > 0 ? (
            <CheckSquare className="w-3.5 h-3.5 text-emerald-400" />
          ) : (
            <Square className="w-3.5 h-3.5" />
          )}
          <span>{language === 'uz' ? 'Hammasini tanlash' : 'Выбрать всё'}</span>
        </button>
      </div>
      
      {/* Table */}
      <GlassCard className="p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-700/40 bg-slate-800/30">
                <th className="text-left px-4 py-3 w-10"></th>
                <th className="text-left px-4 py-3 text-xs uppercase tracking-wider text-slate-400">{t('common.name')}</th>
                <th className="text-left px-4 py-3 text-xs uppercase tracking-wider text-slate-400">{t('admin.plotCrop')}</th>
                <th className="text-left px-4 py-3 text-xs uppercase tracking-wider text-slate-400">{t('common.area')}</th>
                <th className="text-left px-4 py-3 text-xs uppercase tracking-wider text-slate-400">{t('admin.plotOwner')}</th>
                <th className="text-left px-4 py-3 text-xs uppercase tracking-wider text-slate-400">{language === 'uz' ? 'Tuman' : 'Район'}</th>
                <th className="text-right px-4 py-3 text-xs uppercase tracking-wider text-slate-400">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {plotsList.slice(0, 200).map((plot) => {
                const farmer = plot.farmId ? data.farms.find(f => f.id === plot.farmId) : null;
                const dId = data.getDistrictForPolygon(plot.polygon);
                const district = dId ? data.districts.find(d => d.id === dId) : null;
                const isSelected = selectedIds.has(plot.id);
                const name = language === 'uz' ? plot.name_uz : plot.name_ru;
                
                return (
                  <tr 
                    key={plot.id} 
                    className={`border-b border-slate-800/40 hover:bg-slate-800/30 transition-colors ${isSelected ? 'bg-emerald-500/5' : ''}`}
                  >
                    <td className="px-4 py-3">
                      <button onClick={() => toggleSelect(plot.id)} className="text-slate-400 hover:text-emerald-300">
                        {isSelected ? <CheckSquare className="w-4 h-4 text-emerald-400" /> : <Square className="w-4 h-4" />}
                      </button>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-sm font-medium text-white">{name}</div>
                      <div className="text-[10px] text-slate-500 font-mono">{plot.id}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-md text-xs bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 capitalize">
                        {plot.crop}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-sm text-slate-200">{plot.area_ha} <span className="text-xs text-slate-500">{t('common.hectares')}</span></div>
                    </td>
                    <td className="px-4 py-3">
                      {farmer ? (
                        <Link to={`/admin/farmers/${farmer.id}/edit`} className="flex items-center gap-1.5 text-xs text-blue-300 hover:text-blue-200">
                          <User className="w-3 h-3" />
                          {farmer.ownerName.length > 30 ? farmer.ownerName.slice(0, 30) + '…' : farmer.ownerName}
                        </Link>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs bg-amber-500/15 text-amber-300 border border-amber-500/25">
                          <AlertCircle className="w-3 h-3" />
                          {t('common.unassigned')}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {district ? (
                        <span className="text-xs text-slate-300 inline-flex items-center gap-1">
                          <Building className="w-3 h-3 text-purple-400" />
                          {language === 'uz' ? district.name_uz : district.name_ru}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-500">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => setQrPlot(plot)} className="p-1.5 rounded-lg hover:bg-slate-700/60 text-slate-400 hover:text-emerald-300" title={t('common.qrCode')}>
                          <QrCode className="w-3.5 h-3.5" />
                        </button>
                        <Link to={`/admin/plots/${plot.id}/edit`} className="p-1.5 rounded-lg hover:bg-slate-700/60 text-slate-400 hover:text-emerald-300" title={t('common.edit')}>
                          <Edit2 className="w-3.5 h-3.5" />
                        </Link>
                        <button onClick={() => handleDeletePlot(plot.id, name)} className="p-1.5 rounded-lg hover:bg-red-500/15 text-slate-400 hover:text-red-300" title={t('common.delete')}>
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          
          {plotsList.length > 200 && (
            <div className="px-4 py-3 text-center text-xs text-slate-500 border-t border-slate-800/40">
              {language === 'uz' 
                ? `Avval 200 ta yer koʻrsatildi. Filtrlardan foydalaning (jami: ${plotsList.length})`
                : `Показаны первые 200 земель. Используйте фильтры (всего: ${plotsList.length})`}
            </div>
          )}
          
          {plotsList.length === 0 && (
            <div className="text-center py-16 text-slate-500">
              <Sprout className="w-12 h-12 mx-auto mb-3 opacity-30" />
              <div className="text-sm">{t('common.noData')}</div>
            </div>
          )}
        </div>
      </GlassCard>
      
      {qrPlot && <QrCodeModal plot={qrPlot} onClose={() => setQrPlot(null)} />}
    </div>
  );
};
