import React, { useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Save, Trash2, User, Phone, Mail, Award, Building } from 'lucide-react';
import { GlassCard } from '../../components/ui/GlassCard';
import { useData } from '../../store/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';

export const AdminFarmerForm: React.FC = () => {
  const { farmerId } = useParams<{ farmerId: string }>();
  const navigate = useNavigate();
  const { t, language } = useLanguage();
  const data = useData();
  
  const isEdit = !!farmerId;
  const existing = isEdit ? data.farms.find(f => f.id === farmerId) : null;
  
  const [ownerName, setOwnerName] = useState(existing?.ownerName ?? '');
  const [contactPhone, setContactPhone] = useState(existing?.contactPhone ?? '+998 ');
  const [email, setEmail] = useState(existing?.email ?? '');
  const [districtId, setDistrictId] = useState(existing?.districtId ?? '');

  const farmerPlots = existing ? data.plots.filter(p => p.farmId === existing.id) : [];
  const farmerDistricts = existing ? data.getDistrictsForFarmer(existing.id) : [];

  const canSave = !!(ownerName.trim() && contactPhone.trim() && districtId);

  const handleSave = async () => {
    if (!canSave) return;
    try {
      if (isEdit && existing) {
        await data.updateFarmer(existing.id, {
          ownerName: ownerName.trim(),
          contactPhone: contactPhone.trim(),
          email: email.trim() || undefined,
          districtId,
        });
      } else {
        await data.createFarmer({
          ownerName: ownerName.trim(),
          contactPhone: contactPhone.trim(),
          email: email.trim() || undefined,
          districtId,
        });
      }
      navigate('/admin/farmers');
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Error');
    }
  };

  const handleDelete = async () => {
    if (!existing) return;
    if (!confirm(t('admin.deleteFarmerConfirm'))) return;
    try {
      await data.deleteFarmer(existing.id);
      navigate('/admin/farmers');
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Error');
    }
  };
  
  return (
    <div className="p-8 space-y-6 max-w-4xl">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-4">
          <Link to="/admin/farmers" className="p-2 rounded-xl bg-slate-800/40 hover:bg-slate-800 border border-slate-700/60 text-slate-400">
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h2 className="text-2xl font-bold text-white">
              {isEdit ? t('admin.editFarmer') : t('admin.newFarmer')}
            </h2>
            <p className="text-slate-400 text-sm mt-0.5">
              {language === 'uz'
                ? 'Fermer maʼlumotlari. Tumanni tanlang.'
                : 'Данные фермера. Выберите район.'}
            </p>
          </div>
        </div>
        
        <div className="flex gap-2">
          {isEdit && (
            <button onClick={handleDelete} className="flex items-center gap-2 px-4 py-2.5 bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-300 rounded-xl text-sm font-medium">
              <Trash2 className="w-4 h-4" /> {t('common.delete')}
            </button>
          )}
          <button onClick={handleSave} disabled={!canSave} className="flex items-center gap-2 px-5 py-2.5 bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-40 disabled:cursor-not-allowed border border-emerald-500/40 text-emerald-300 rounded-xl text-sm font-medium shadow-[0_0_15px_rgba(16,185,129,0.2)]">
            <Save className="w-4 h-4" /> {t('common.save')}
          </button>
        </div>
      </div>
      
      <GlassCard>
        <div className="space-y-4">
          <div>
            <label className="text-xs text-slate-400 mb-1.5 uppercase tracking-wider flex items-center gap-1.5">
              <User className="w-3 h-3" /> {t('admin.farmerName')} *
            </label>
            <input
              type="text"
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              placeholder={language === 'uz' ? 'Masalan: Karimov Akmal (fermer xoʻjaligi)' : 'Например: Каримов Акмал (фермерское хозяйство)'}
              className="w-full px-3 py-2.5 bg-slate-800/40 border border-slate-700/60 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/50"
            />
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-slate-400 mb-1.5 uppercase tracking-wider flex items-center gap-1.5">
                <Phone className="w-3 h-3" /> {t('admin.farmerPhone')} *
              </label>
              <input
                type="tel"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="+998 90 123-45-67"
                className="w-full px-3 py-2.5 bg-slate-800/40 border border-slate-700/60 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/50"
              />
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1.5 uppercase tracking-wider flex items-center gap-1.5">
                <Mail className="w-3 h-3" /> {t('admin.farmerEmail')} <span className="text-slate-600">({t('common.optional')})</span>
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="farmer@example.com"
                className="w-full px-3 py-2.5 bg-slate-800/40 border border-slate-700/60 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/50"
              />
            </div>
          </div>

          <div>
            <label className="text-xs text-slate-400 mb-1.5 uppercase tracking-wider flex items-center gap-1.5">
              <Building className="w-3 h-3" /> {language === 'uz' ? 'Tuman' : 'Район'} *
            </label>
            <select
              value={districtId}
              onChange={(e) => setDistrictId(e.target.value)}
              className="w-full px-3 py-2.5 bg-slate-800/40 border border-slate-700/60 rounded-xl text-sm text-white focus:outline-none focus:border-emerald-500/50"
            >
              <option value="">{language === 'uz' ? '— tanlang —' : '— выберите —'}</option>
              {data.districts.map(d => (
                <option key={d.id} value={d.id}>{language === 'uz' ? d.name_uz : d.name_ru}</option>
              ))}
            </select>
            {data.districts.length === 0 && (
              <div className="text-[10px] text-amber-400 mt-1">
                {language === 'uz' ? 'Avval tuman yarating' : 'Сначала создайте район'}
              </div>
            )}
          </div>

          {isEdit && (
            <div className="text-xs text-slate-500 italic">
              <Award className="w-3 h-3 inline mr-1" />
              {language === 'uz'
                ? 'AgroScore endi yer datchiklari, NDVI va dnevnik faolligidan avtomatik hisoblanadi'
                : 'AgroScore теперь вычисляется автоматически из показаний датчиков, NDVI и активности дневника'}
            </div>
          )}
        </div>
      </GlassCard>
      
      {isEdit && (
        <GlassCard>
          <h3 className="text-sm font-bold text-white mb-3">
            {t('admin.farmerPlots')}: {farmerPlots.length}
          </h3>
          {farmerPlots.length === 0 ? (
            <div className="text-sm text-slate-500 py-4 text-center">
              {language === 'uz' ? 'Bu fermerda yerlar yoʻq' : 'У фермера нет земель'}
            </div>
          ) : (
            <>
              {farmerDistricts.length > 0 && (
                <div className="mb-3 flex flex-wrap gap-1.5">
                  <span className="text-xs text-slate-400 mr-2">{t('admin.farmerDistricts')}:</span>
                  {farmerDistricts.map(d => (
                    <Link key={d.id} to={`/admin/district/${d.id}`} className="px-2 py-0.5 rounded-md text-[11px] bg-purple-500/15 text-purple-300 hover:bg-purple-500/25 border border-purple-500/25">
                      {language === 'uz' ? d.name_uz : d.name_ru}
                    </Link>
                  ))}
                </div>
              )}
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                {farmerPlots.map(p => (
                  <Link key={p.id} to={`/admin/plots/${p.id}/edit`} className="block p-2.5 rounded-lg bg-slate-800/40 hover:bg-slate-800 border border-slate-700/40 hover:border-emerald-500/30 transition-colors">
                    <div className="text-xs font-medium text-white truncate">{language === 'uz' ? p.name_uz : p.name_ru}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">{p.area_ha} {t('common.hectares')} • {p.crop}</div>
                  </Link>
                ))}
              </div>
            </>
          )}
        </GlassCard>
      )}
    </div>
  );
};
