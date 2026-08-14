// =============================================================================
// AdminAgronomistForm — создание / редактирование агронома (только super_admin).
// =============================================================================
// Позволяет:
//   - задать имя/email/телефон/bio агронома;
//   - назначить ему список фермеров (мульти-селект с поиском по имени).
// =============================================================================

import React, { useMemo, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Save, Trash2, User, Phone, Mail, Stethoscope, Search, Check, X } from 'lucide-react';
import { GlassCard } from '../../components/ui/GlassCard';
import { useData } from '../../store/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { useAuth } from '../../contexts/AuthContext';

export const AdminAgronomistForm: React.FC = () => {
  const { agronomistId } = useParams<{ agronomistId: string }>();
  const navigate = useNavigate();
  const { t, language } = useLanguage();
  const data = useData();
  const { user } = useAuth();

  const isEdit = !!agronomistId;
  const existing = isEdit ? data.agronomists.find(a => a.id === agronomistId) : null;

  const [name, setName] = useState(existing?.name ?? '');
  const [email, setEmail] = useState(existing?.email ?? '');
  const [phone, setPhone] = useState(existing?.phone ?? '+998 ');
  const [bio, setBio] = useState(existing?.bio ?? '');
  const [assignedFarmIds, setAssignedFarmIds] = useState<string[]>(existing?.assignedFarmIds ?? []);
  const [farmSearch, setFarmSearch] = useState('');

  const canSave = name.trim().length >= 2;

  const filteredFarms = useMemo(() => {
    const q = farmSearch.trim().toLowerCase();
    let list = [...data.farms];
    if (q) {
      list = list.filter(f =>
        f.ownerName.toLowerCase().includes(q) ||
        f.contactPhone.includes(q) ||
        (f.email || '').toLowerCase().includes(q)
      );
    }
    list.sort((a, b) => a.ownerName.localeCompare(b.ownerName));
    return list;
  }, [data.farms, farmSearch]);

  const toggleFarm = (id: string) => {
    setAssignedFarmIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleSave = () => {
    if (!canSave) return;
    if (isEdit && existing) {
      data.updateAgronomist(existing.id, {
        name: name.trim(),
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        bio: bio.trim() || undefined,
        assignedFarmIds: [...new Set(assignedFarmIds)],
      });
    } else {
      // scopeId — регион super_admin'а (он создаёт агронома в своей области)
      data.createAgronomist({
        name: name.trim(),
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        bio: bio.trim() || undefined,
        scopeId: user?.scopeId ?? '',
        assignedFarmIds: [...new Set(assignedFarmIds)],
      });
    }
    navigate('/admin/agronomists');
  };

  const handleDelete = () => {
    if (!existing) return;
    const confirmText = language === 'uz'
      ? `"${existing.name}" agronomini oʻchirishni tasdiqlaysizmi?`
      : `Удалить агронома "${existing.name}"?`;
    if (!confirm(confirmText)) return;
    data.deleteAgronomist(existing.id);
    navigate('/admin/agronomists');
  };

  return (
    <div className="p-8 space-y-6 max-w-5xl">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-4">
          <Link
            to="/admin/agronomists"
            className="p-2 rounded-xl bg-slate-800/40 hover:bg-slate-800 border border-slate-700/60 text-slate-400"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h2 className="text-2xl font-bold" style={{ color: 'var(--fg-primary)' }}>
              {isEdit ? t('admin.editAgronomist') : t('admin.newAgronomist')}
            </h2>
            <p className="text-sm mt-0.5" style={{ color: 'var(--fg-muted)' }}>
              {language === 'uz'
                ? 'Agronom maʼlumotlari va biriktirilgan fermerlar.'
                : 'Данные агронома и список курируемых фермеров.'}
            </p>
          </div>
        </div>

        <div className="flex gap-2">
          {isEdit && (
            <button
              onClick={handleDelete}
              className="flex items-center gap-2 px-4 py-2.5 bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-300 rounded-xl text-sm font-medium"
            >
              <Trash2 className="w-4 h-4" /> {t('common.delete')}
            </button>
          )}
          <button
            onClick={handleSave}
            disabled={!canSave}
            className="flex items-center gap-2 px-5 py-2.5 bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-40 disabled:cursor-not-allowed border border-emerald-500/40 text-emerald-300 rounded-xl text-sm font-medium shadow-[0_0_15px_rgba(16,185,129,0.2)]"
          >
            <Save className="w-4 h-4" /> {t('common.save')}
          </button>
        </div>
      </div>

      {/* Форма данных */}
      <GlassCard>
        <div className="space-y-4">
          <div>
            <label className="text-xs text-slate-400 mb-1.5 uppercase tracking-wider flex items-center gap-1.5">
              <User className="w-3 h-3" /> {t('admin.agronomistName')} *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={language === 'uz' ? 'Masalan: Doniyor Rashidov' : 'Например: Дониёр Рашидов'}
              className="w-full px-3 py-2.5 bg-slate-800/40 border border-slate-700/60 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/50"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-slate-400 mb-1.5 uppercase tracking-wider flex items-center gap-1.5">
                <Phone className="w-3 h-3" /> {t('admin.agronomistPhone')}
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+998 90 123-45-67"
                className="w-full px-3 py-2.5 bg-slate-800/40 border border-slate-700/60 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/50"
              />
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1.5 uppercase tracking-wider flex items-center gap-1.5">
                <Mail className="w-3 h-3" /> {t('admin.agronomistEmail')}
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="agronom@example.uz"
                className="w-full px-3 py-2.5 bg-slate-800/40 border border-slate-700/60 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/50"
              />
            </div>
          </div>

          <div>
            <label className="text-xs text-slate-400 mb-1.5 uppercase tracking-wider flex items-center gap-1.5">
              <Stethoscope className="w-3 h-3" /> {t('admin.agronomistBio')}
            </label>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              rows={2}
              placeholder={language === 'uz'
                ? 'Masalan: 12 yil tajriba, paxta va bugʻdoy ekinlari'
                : 'Например: 12 лет опыта, специализация — хлопок и пшеница'}
              className="w-full px-3 py-2.5 bg-slate-800/40 border border-slate-700/60 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/50 resize-none"
            />
          </div>
        </div>
      </GlassCard>

      {/* Назначение фермеров */}
      <GlassCard>
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <h3 className="text-sm font-bold flex items-center gap-2" style={{ color: 'var(--fg-primary)' }}>
            <User className="w-4 h-4 text-blue-400" />
            {t('admin.agronomistAssignedFarms')}
          </h3>
          <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--fg-muted)' }}>
            <span>{language === 'uz' ? 'Tanlangan:' : 'Выбрано:'}</span>
            <span className="px-2 py-0.5 rounded-md bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 font-mono">
              {assignedFarmIds.length} / {data.farms.length}
            </span>
            {assignedFarmIds.length > 0 && (
              <button
                onClick={() => setAssignedFarmIds([])}
                className="text-red-300 hover:text-red-400 underline ml-1"
              >
                {language === 'uz' ? 'Tozalash' : 'Очистить'}
              </button>
            )}
          </div>
        </div>

        <div className="relative mb-3">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={farmSearch}
            onChange={(e) => setFarmSearch(e.target.value)}
            placeholder={language === 'uz' ? 'Fermer izlash...' : 'Поиск фермера...'}
            className="w-full pl-10 pr-4 py-2 bg-slate-800/40 border border-slate-700/60 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/50"
          />
        </div>

        {data.farms.length === 0 ? (
          <div className="text-center py-6 text-sm" style={{ color: 'var(--fg-subtle)' }}>
            {language === 'uz' ? 'Fermerlar yoʻq' : 'Нет фермеров в системе'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-[420px] overflow-y-auto pr-1">
            {filteredFarms.map(f => {
              const checked = assignedFarmIds.includes(f.id);
              const farmPlots = data.plots.filter(p => p.farmId === f.id);
              const farmDistricts = data.getDistrictsForFarmer(f.id);
              return (
                <button
                  type="button"
                  key={f.id}
                  onClick={() => toggleFarm(f.id)}
                  className={`flex items-start gap-3 p-3 rounded-xl border transition-all text-left ${
                    checked
                      ? 'bg-cyan-500/15 border-cyan-500/50 shadow-[0_0_12px_rgba(6,182,212,0.18)]'
                      : 'bg-slate-800/40 border-slate-700/50 hover:border-slate-500/60'
                  }`}
                >
                  <div className={`w-5 h-5 rounded-md border flex items-center justify-center flex-shrink-0 mt-0.5 ${
                    checked
                      ? 'bg-cyan-500/30 border-cyan-400 text-cyan-100'
                      : 'border-slate-600'
                  }`}>
                    {checked ? <Check className="w-3.5 h-3.5" /> : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium truncate" style={{ color: 'var(--fg-primary)' }}>
                      {f.ownerName}
                    </div>
                    <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--fg-muted)' }}>
                      {farmPlots.length} {language === 'uz' ? 'yer' : 'участков'}
                      {farmDistricts.length > 0 && (
                        <> · {farmDistricts.map(d => language === 'uz' ? d.name_uz : d.name_ru).join(', ')}</>
                      )}
                    </div>
                    {f.contactPhone && (
                      <div className="text-[10px] mt-0.5 font-mono" style={{ color: 'var(--fg-subtle)' }}>
                        {f.contactPhone}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
            {filteredFarms.length === 0 && (
              <div className="col-span-full text-center py-6 text-sm" style={{ color: 'var(--fg-subtle)' }}>
                <X className="w-6 h-6 mx-auto mb-2 opacity-40" />
                {language === 'uz' ? 'Fermer topilmadi' : 'Фермеры не найдены'}
              </div>
            )}
          </div>
        )}
      </GlassCard>
    </div>
  );
};
