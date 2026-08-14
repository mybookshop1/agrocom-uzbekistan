// =============================================================================
// AdminAgronomists — управление аккаунтами агрономов (только super_admin).
// =============================================================================
// Список всех агрономов с количеством курируемых фермеров и кнопками
// редактирования/удаления. Создание — переход на /admin/agronomists/new.
// =============================================================================

import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Plus, Search, Edit2, Trash2, Phone, Mail, Users, Stethoscope, AlertCircle } from 'lucide-react';
import { GlassCard } from '../../components/ui/GlassCard';
import { useData } from '../../store/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';

export const AdminAgronomists: React.FC = () => {
  const { language, t } = useLanguage();
  const data = useData();
  const [search, setSearch] = useState('');
  const [showOnlyEmpty, setShowOnlyEmpty] = useState(false);

  const agronomistsList = useMemo(() => {
    let result = data.agronomists.map(a => {
      const assignedFarms = data.farms.filter(f => a.assignedFarmIds?.includes(f.id));
      const totalPlots = data.plots.filter(p => p.farmId && a.assignedFarmIds?.includes(p.farmId)).length;
      return { agronomist: a, assignedFarms, totalPlots };
    });

    if (showOnlyEmpty) {
      result = result.filter(r => r.assignedFarms.length === 0);
    }

    const q = search.trim().toLowerCase();
    if (q) {
      result = result.filter(r =>
        r.agronomist.name.toLowerCase().includes(q) ||
        (r.agronomist.email || '').toLowerCase().includes(q) ||
        (r.agronomist.phone || '').includes(q)
      );
    }

    result.sort((a, b) => a.agronomist.name.localeCompare(b.agronomist.name));
    return result;
  }, [data, search, showOnlyEmpty]);

  const handleDelete = (id: string, name: string) => {
    const confirmText = language === 'uz'
      ? `"${name}" agronomini oʻchirishni tasdiqlaysizmi? Uning yozgan tavsiyalari saqlanib qoladi (tarix sifatida).`
      : `Удалить агронома "${name}"? Его советы останутся в системе как история.`;
    if (!confirm(confirmText)) return;
    data.deleteAgronomist(id);
  };

  return (
    <div className="p-8 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/20 border border-cyan-500/40 flex items-center justify-center">
              <Stethoscope className="w-4 h-4 text-cyan-400" />
            </div>
            <h2 className="text-2xl font-bold" style={{ color: 'var(--fg-primary)' }}>
              {t('admin.agronomists')}
            </h2>
          </div>
          <p className="text-sm" style={{ color: 'var(--fg-muted)' }}>
            {agronomistsList.length} / {data.agronomists.length}
          </p>
        </div>

        <Link
          to="/admin/agronomists/new"
          className="flex items-center gap-2 px-4 py-2.5 bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 rounded-xl text-sm font-medium transition-all shadow-[0_0_15px_rgba(6,182,212,0.2)]"
        >
          <Plus className="w-4 h-4" />
          {t('admin.newAgronomist')}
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
            className="w-full pl-10 pr-4 py-2.5 bg-slate-800/40 border border-slate-700/60 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/50"
          />
        </div>
        <button
          onClick={() => setShowOnlyEmpty(!showOnlyEmpty)}
          className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs transition-all border ${
            showOnlyEmpty
              ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
              : 'bg-slate-800/40 text-slate-400 border-slate-700/60 hover:border-amber-500/30'
          }`}
        >
          <AlertCircle className="w-3.5 h-3.5" />
          {language === 'uz' ? 'Fermersiz agronomlar' : 'Без фермеров'}
        </button>
      </div>

      {/* List */}
      {agronomistsList.length === 0 ? (
        <div className="text-center py-16" style={{ color: 'var(--fg-subtle)' }}>
          <Stethoscope className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <div className="text-sm mb-2">
            {data.agronomists.length === 0
              ? (language === 'uz' ? 'Hali agronomlar qoʻshilmagan' : 'Агрономы пока не добавлены')
              : t('common.noData')}
          </div>
          {data.agronomists.length === 0 && (
            <Link
              to="/admin/agronomists/new"
              className="inline-flex items-center gap-2 mt-2 px-4 py-2 bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 rounded-xl text-sm"
            >
              <Plus className="w-4 h-4" />
              {t('admin.newAgronomist')}
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {agronomistsList.map(({ agronomist, assignedFarms, totalPlots }, idx) => (
            <motion.div
              key={agronomist.id}
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(idx * 0.02, 0.5) }}
            >
              <GlassCard className="hover:border-cyan-500/40 transition-all">
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center flex-shrink-0">
                      <Stethoscope className="w-4 h-4 text-cyan-300" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-sm font-bold truncate" style={{ color: 'var(--fg-primary)' }}>
                        {agronomist.name}
                      </h3>
                      {agronomist.bio && (
                        <div className="text-xs mt-0.5 truncate" style={{ color: 'var(--fg-subtle)' }}>
                          {agronomist.bio}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex gap-1 flex-shrink-0">
                    <Link
                      to={`/admin/agronomists/${agronomist.id}/edit`}
                      className="p-1.5 rounded-lg hover:bg-slate-700/60 text-slate-400 hover:text-cyan-300"
                      title={t('common.edit')}
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </Link>
                    <button
                      onClick={() => handleDelete(agronomist.id, agronomist.name)}
                      className="p-1.5 rounded-lg hover:bg-red-500/15 text-slate-400 hover:text-red-300"
                      title={t('common.delete')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 text-xs mb-3" style={{ color: 'var(--fg-muted)' }}>
                  {agronomist.phone && (
                    <div className="flex items-center gap-2">
                      <Phone className="w-3 h-3 text-slate-500" />
                      <span className="truncate">{agronomist.phone}</span>
                    </div>
                  )}
                  {agronomist.email && (
                    <div className="flex items-center gap-2">
                      <Mail className="w-3 h-3 text-slate-500" />
                      <span className="truncate">{agronomist.email}</span>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 text-center pt-3 border-t border-slate-700/40">
                  <div>
                    <Users className="w-3.5 h-3.5 text-blue-400 mx-auto mb-1" />
                    <div className="text-xs font-bold" style={{ color: 'var(--fg-primary)' }}>
                      {assignedFarms.length}
                    </div>
                    <div className="text-[9px] text-slate-500 uppercase">
                      {language === 'uz' ? 'fermerlar' : 'фермеров'}
                    </div>
                  </div>
                  <div>
                    <div className="w-3.5 h-3.5 mx-auto mb-1 text-emerald-400 flex items-center justify-center text-base">⌗</div>
                    <div className="text-xs font-bold" style={{ color: 'var(--fg-primary)' }}>
                      {totalPlots}
                    </div>
                    <div className="text-[9px] text-slate-500 uppercase">
                      {language === 'uz' ? 'yerlar' : 'участков'}
                    </div>
                  </div>
                </div>

                {assignedFarms.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-slate-700/40 flex flex-wrap gap-1">
                    {assignedFarms.slice(0, 4).map(f => (
                      <span
                        key={f.id}
                        className="px-2 py-0.5 rounded-md text-[10px] bg-blue-500/15 text-blue-300 border border-blue-500/25"
                      >
                        {f.ownerName}
                      </span>
                    ))}
                    {assignedFarms.length > 4 && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] text-slate-400">
                        +{assignedFarms.length - 4}
                      </span>
                    )}
                  </div>
                )}
              </GlassCard>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
};
