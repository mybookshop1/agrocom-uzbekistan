import React, { useState, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Save, Trash2 } from 'lucide-react';
import { GlassCard } from '../../components/ui/GlassCard';
import { PolygonDrawer, type DrawMode, type BasePolygon } from '../../components/admin/PolygonDrawer';
import { useData } from '../../store/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { polygonAreaHa, type LngLat } from '../../utils/geometry';

export const AdminDistrictForm: React.FC = () => {
  const { districtId } = useParams<{ districtId: string }>();
  const navigate = useNavigate();
  const { t, language } = useLanguage();
  const data = useData();
  const region = data.regions[0];
  
  const isEdit = !!districtId;
  const existing = isEdit ? data.districts.find(d => d.id === districtId) : null;
  
  const [nameUz, setNameUz] = useState(existing?.name_uz ?? '');
  const [nameRu, setNameRu] = useState(existing?.name_ru ?? '');
  const [polygon, setPolygon] = useState<LngLat[]>(existing?.boundaryPolygon ?? []);
  const [mode, setMode] = useState<DrawMode>(existing ? 'edit' : 'draw');
  
  const otherDistricts: BasePolygon[] = useMemo(() => 
    data.districts
      .filter(d => d.id !== districtId && d.boundaryPolygon != null)
      .map(d => ({
        id: d.id,
        coordinates: d.boundaryPolygon as [number, number][],
        color: '#475569',
        fillOpacity: 0.05,
        label: language === 'uz' ? d.name_uz : d.name_ru,
      })),
    [data.districts, districtId, language]
  );
  
  const canSave = nameUz.trim() && nameRu.trim() && polygon.length >= 3;
  const area = polygon.length >= 3 ? polygonAreaHa(polygon) : 0;
  
  const handleSave = async () => {
    if (!canSave) return;
    try {
      if (isEdit && existing) {
        await data.updateDistrict(existing.id, {
          name_uz: nameUz.trim(),
          name_ru: nameRu.trim(),
          boundaryPolygon: polygon,
        });
      } else {
        if (!region) { alert(language === 'uz' ? 'Viloyat hali yuklanmadi' : 'Область ещё не загружена'); return; }
        await data.createDistrict({
          name_uz: nameUz.trim(),
          name_ru: nameRu.trim(),
          regionId: region.id,
          boundaryPolygon: polygon,
        });
      }
      navigate('/admin/districts');
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Error');
    }
  };

  const handleDelete = async () => {
    if (!existing) return;
    if (!confirm(`${t('admin.deleteDistrictConfirm')}`)) return;
    try {
      await data.deleteDistrict(existing.id);
      navigate('/admin/districts');
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Error');
    }
  };
  
  return (
    <div className="p-8 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-4">
          <Link to="/admin/districts" className="p-2 rounded-xl bg-slate-800/40 hover:bg-slate-800 border border-slate-700/60 text-slate-400">
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h2 className="text-2xl font-bold text-white">
              {isEdit ? t('admin.editDistrict') : t('admin.newDistrict')}
            </h2>
            <p className="text-slate-400 text-sm">{t('admin.boundaryHelp')}</p>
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
      
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Form */}
        <div className="lg:col-span-1 space-y-4">
          <GlassCard>
            <div className="space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1.5 uppercase tracking-wider">{t('admin.districtNameUz')} *</label>
                <input
                  type="text"
                  value={nameUz}
                  onChange={(e) => setNameUz(e.target.value)}
                  placeholder="Masalan: Yangi tuman"
                  className="w-full px-3 py-2.5 bg-slate-800/40 border border-slate-700/60 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/50"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1.5 uppercase tracking-wider">{t('admin.districtNameRu')} *</label>
                <input
                  type="text"
                  value={nameRu}
                  onChange={(e) => setNameRu(e.target.value)}
                  placeholder="Например: Новый район"
                  className="w-full px-3 py-2.5 bg-slate-800/40 border border-slate-700/60 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/50"
                />
              </div>
            </div>
          </GlassCard>
          
          <GlassCard>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-400">{t('draw.points')}</span>
                <span className="text-emerald-300 font-bold">{polygon.length}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">{t('draw.area')}</span>
                <span className="text-emerald-300 font-bold">{area.toFixed(2)} {t('common.hectares')}</span>
              </div>
            </div>
          </GlassCard>
          
          <GlassCard className="bg-blue-500/5 border-blue-500/30">
            <div className="text-xs text-blue-200 leading-relaxed space-y-2">
              <p><strong className="text-blue-300">{t('admin.drawBoundary')}:</strong></p>
              <p>{t('draw.tipDraw')}</p>
              <p>{t('draw.tipEdit')}</p>
            </div>
          </GlassCard>
        </div>
        
        {/* Map */}
        <div className="lg:col-span-2">
          <PolygonDrawer
            initialPolygon={polygon}
            center={existing?.centerCoordinates ?? region?.centerCoordinates ?? [65.79, 38.86]}
            zoom={existing ? 11 : 8}
            mode={mode}
            onModeChange={setMode}
            onPolygonChange={setPolygon}
            color="#A855F7"
            basePolygons={otherDistricts}
            height="600px"
          />
        </div>
      </div>
    </div>
  );
};
