import React, { useState, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Save, Trash2, Building, User, AlertCircle, QrCode } from 'lucide-react';
import { GlassCard } from '../../components/ui/GlassCard';
import { PolygonDrawer, type DrawMode, type BasePolygon } from '../../components/admin/PolygonDrawer';
import { QrCodeModal } from '../../components/admin/QrCodeModal';
import { useData } from '../../store/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { polygonAreaHa, type LngLat } from '../../utils/geometry';
import type { CropType } from '../../types';

const CROPS: Array<{ id: CropType; uz: string; ru: string; emoji: string }> = [
  { id: 'cotton', uz: 'Paxta', ru: 'Хлопок', emoji: '🌱' },
  { id: 'wheat', uz: 'Bugʻdoy', ru: 'Пшеница', emoji: '🌾' },
  { id: 'tomato', uz: 'Pomidor', ru: 'Помидор', emoji: '🍅' },
  { id: 'corn', uz: 'Makka', ru: 'Кукуруза', emoji: '🌽' },
  { id: 'rice', uz: 'Sholi', ru: 'Рис', emoji: '🍚' },
];

export const AdminPlotForm: React.FC = () => {
  const { plotId } = useParams<{ plotId: string }>();
  const navigate = useNavigate();
  const { t, language } = useLanguage();
  const data = useData();
  const region = data.regions[0];
  
  const isEdit = !!plotId;
  const existing = isEdit ? data.plots.find(p => p.id === plotId) : null;
  
  const [nameUz, setNameUz] = useState(existing?.name_uz ?? '');
  const [nameRu, setNameRu] = useState(existing?.name_ru ?? '');
  const [crop, setCrop] = useState<CropType>(existing?.crop ?? 'cotton');
  const [farmId, setFarmId] = useState<string>(existing?.farmId ?? '');
  const [polygon, setPolygon] = useState<LngLat[]>(existing?.polygon ?? []);
  const [mode, setMode] = useState<DrawMode>(existing ? 'edit' : 'draw');
  const [farmerSearch, setFarmerSearch] = useState('');
  const [showQr, setShowQr] = useState(false);
  const [targetYield, setTargetYield] = useState<string>(
    existing?.target_yield_centners_per_ha != null ? String(existing.target_yield_centners_per_ha) : ''
  );
  
  // === Опциональный ввод начальных показаний сенсоров ===
  const [showSensors, setShowSensors] = useState(!!existing?.sensors);
  const [airTemp, setAirTemp] = useState<string>(existing?.sensors?.air_temp != null ? String(existing.sensors.air_temp) : '');
  const [airHum, setAirHum] = useState<string>(existing?.sensors?.air_humidity != null ? String(existing.sensors.air_humidity) : '');
  const [soilMoist, setSoilMoist] = useState<string>(existing?.sensors?.soil_moisture != null ? String(existing.sensors.soil_moisture) : '');
  const [soilTemp, setSoilTemp] = useState<string>(existing?.sensors?.soil_temp != null ? String(existing.sensors.soil_temp) : '');
  const [soilEC, setSoilEC] = useState<string>(existing?.sensors?.soil_ec != null ? String(existing.sensors.soil_ec) : '');
  const [soilPH, setSoilPH] = useState<string>(existing?.sensors?.soil_ph != null ? String(existing.sensors.soil_ph) : '');
  const [npkN, setNpkN] = useState<string>(existing?.sensors?.soil_npk?.n != null ? String(existing.sensors.soil_npk.n) : '');
  const [npkP, setNpkP] = useState<string>(existing?.sensors?.soil_npk?.p != null ? String(existing.sensors.soil_npk.p) : '');
  const [npkK, setNpkK] = useState<string>(existing?.sensors?.soil_npk?.k != null ? String(existing.sensors.soil_npk.k) : '');
  
  // Контекст: показываем границы районов на карте серым пунктиром
  const districtBoundaries: BasePolygon[] = useMemo(() => 
    data.districts
      .filter(d => d.boundaryPolygon != null)
      .map(d => ({
        id: d.id,
        coordinates: d.boundaryPolygon as [number, number][],
        color: '#A855F7',
        fillOpacity: 0.04,
        label: language === 'uz' ? d.name_uz : d.name_ru,
      })),
    [data.districts, language]
  );
  
  // Авто-определение района по полигону
  const detectedDistrictId = useMemo(() => {
    if (polygon.length < 3) return null;
    return data.getDistrictForPolygon(polygon);
  }, [polygon, data]);
  
  const detectedDistrict = detectedDistrictId 
    ? data.districts.find(d => d.id === detectedDistrictId) 
    : null;
  
  // Фильтр фермеров по поиску
  const filteredFarmers = useMemo(() => {
    const q = farmerSearch.trim().toLowerCase();
    if (!q) return data.farms.slice(0, 50); // показываем первые 50
    return data.farms.filter(f => 
      f.ownerName.toLowerCase().includes(q) || 
      (f.email || '').toLowerCase().includes(q) ||
      f.contactPhone.includes(q)
    ).slice(0, 50);
  }, [data.farms, farmerSearch]);
  
  const selectedFarmer = farmId ? data.farms.find(f => f.id === farmId) : null;
  
  const canSave = !!(nameUz.trim() && nameRu.trim() && polygon.length >= 3 && detectedDistrictId);
  const area = polygon.length >= 3 ? polygonAreaHa(polygon) : 0;
  
  // Парсим введённые сенсоры. Если хоть одно поле заполнено — формируем SensorData.
  const parsedSensors = useMemo(() => {
    if (!showSensors) return null;
    const num = (v: string): number | null => {
      const s = v.trim();
      if (!s) return null;
      const n = Number(s);
      return Number.isFinite(n) ? n : null;
    };
    const at = num(airTemp), ah = num(airHum), sm = num(soilMoist),
          st = num(soilTemp), ec = num(soilEC), ph = num(soilPH),
          n = num(npkN), p = num(npkP), k = num(npkK);
    // Все основные поля должны быть заполнены
    if (at == null || ah == null || sm == null || st == null
        || ec == null || ph == null || n == null || p == null || k == null) return null;
    return {
      air_temp: at,
      air_humidity: ah,
      soil_moisture: sm,
      soil_temp: st,
      soil_ec: ec,
      soil_ph: ph,
      soil_npk: { n, p, k },
      lastUpdated: new Date().toISOString(),
      source: 'manual' as const,
    };
  }, [showSensors, airTemp, airHum, soilMoist, soilTemp, soilEC, soilPH, npkN, npkP, npkK]);
  
  const targetYieldNum = useMemo(() => {
    const s = targetYield.trim();
    if (!s) return undefined;
    const n = Number(s);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  }, [targetYield]);
  
  const handleSave = async () => {
    if (!canSave) return;
    try {
      if (isEdit && existing) {
        await data.updatePlot(existing.id, {
          name_uz: nameUz.trim(),
          name_ru: nameRu.trim(),
          crop,
          polygon,
          farmId: farmId || null,
          target_yield_centners_per_ha: targetYieldNum,
        });
        // Сенсоры — в локальный оверлей (история снапшотов)
        if (parsedSensors) {
          data.recordSensorReading(existing.id, parsedSensors);
        }
      } else {
        await data.createPlot({
          name_uz: nameUz.trim(),
          name_ru: nameRu.trim(),
          crop,
          polygon,
          farmId: farmId || null,
          target_yield_centners_per_ha: targetYieldNum,
          initialSensors: parsedSensors ?? undefined,
        });
      }
      navigate('/admin/plots');
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Error');
    }
  };

  const handleDelete = async () => {
    if (!existing) return;
    if (!confirm(t('admin.deletePlotConfirm'))) return;
    try {
      await data.deletePlot(existing.id);
      navigate('/admin/plots');
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Error');
    }
  };
  
  // Центр карты: либо центр существующего плота, либо центр района если выбран фермер, либо центр области
  const mapCenter: [number, number] = existing?.centerCoordinates ?? region?.centerCoordinates ?? [65.79, 38.86];
  const mapZoom = existing ? 14 : 9;
  
  return (
    <div className="p-8 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-4">
          <Link to="/admin/plots" className="p-2 rounded-xl bg-slate-800/40 hover:bg-slate-800 border border-slate-700/60 text-slate-400">
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h2 className="text-2xl font-bold text-white">
              {isEdit ? t('admin.editPlot') : t('admin.newPlot')}
            </h2>
            <p className="text-slate-400 text-sm">{t('admin.plotHelp')}</p>
          </div>
        </div>
        
        <div className="flex gap-2">
          {isEdit && (
            <button onClick={() => setShowQr(true)} className="flex items-center gap-2 px-3 py-2.5 bg-slate-800/60 hover:bg-slate-800 border border-slate-700/60 text-slate-300 rounded-xl text-sm">
              <QrCode className="w-4 h-4" /> QR
            </button>
          )}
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
        {/* Form column */}
        <div className="lg:col-span-1 space-y-4">
          <GlassCard>
            <div className="space-y-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1.5 uppercase tracking-wider">{t('admin.plotName')} (Oʻzbek) *</label>
                <input
                  type="text"
                  value={nameUz}
                  onChange={(e) => setNameUz(e.target.value)}
                  placeholder={language === 'uz' ? 'Masalan: Shimoliy yer' : 'Например: Shimoliy yer'}
                  className="w-full px-3 py-2.5 bg-slate-800/40 border border-slate-700/60 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/50"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1.5 uppercase tracking-wider">{t('admin.plotName')} (Русский) *</label>
                <input
                  type="text"
                  value={nameRu}
                  onChange={(e) => setNameRu(e.target.value)}
                  placeholder="Например: Северное поле"
                  className="w-full px-3 py-2.5 bg-slate-800/40 border border-slate-700/60 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/50"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1.5 uppercase tracking-wider">{t('admin.plotCrop')} *</label>
                <div className="grid grid-cols-5 gap-1.5">
                  {CROPS.map(c => (
                    <button
                      key={c.id}
                      onClick={() => setCrop(c.id)}
                      className={`p-2 rounded-xl border transition-all text-center ${
                        crop === c.id 
                          ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300' 
                          : 'bg-slate-800/40 border-slate-700/60 text-slate-400 hover:border-slate-500/60'
                      }`}
                      title={language === 'uz' ? c.uz : c.ru}
                    >
                      <div className="text-xl">{c.emoji}</div>
                      <div className="text-[9px] mt-0.5 truncate uppercase tracking-wider">{language === 'uz' ? c.uz : c.ru}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </GlassCard>
          
          {/* Auto-detected district */}
          <GlassCard>
            <div className="flex items-center gap-2 mb-2">
              <Building className="w-3.5 h-3.5 text-purple-400" />
              <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">{t('admin.plotDistrict')}</h3>
            </div>
            {detectedDistrict ? (
              <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/30">
                <div className="text-sm font-bold text-purple-200">
                  {language === 'uz' ? detectedDistrict.name_uz : detectedDistrict.name_ru}
                </div>
                <div className="text-[10px] text-purple-400 font-mono mt-0.5">{detectedDistrict.id}</div>
              </div>
            ) : polygon.length >= 3 ? (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30">
                <div className="flex items-center gap-2 text-xs text-amber-300">
                  <AlertCircle className="w-3.5 h-3.5" />
                  {language === 'uz' 
                    ? 'Yer hech qanday tuman chegarasiga tushmaydi'
                    : 'Поле не попадает ни в один район'}
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-slate-800/40 text-xs text-slate-500">
                {language === 'uz' ? 'Polygonni chizishni boshlang' : 'Нарисуйте полигон чтобы определить район'}
              </div>
            )}
          </GlassCard>
          
          {/* Farmer assignment */}
          <GlassCard>
            <div className="flex items-center gap-2 mb-3">
              <User className="w-3.5 h-3.5 text-blue-400" />
              <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">{t('admin.plotOwner')}</h3>
            </div>
            
            {selectedFarmer && (
              <div className="mb-3 p-3 rounded-xl bg-blue-500/10 border border-blue-500/30 flex items-center justify-between">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-blue-200 truncate">{selectedFarmer.ownerName}</div>
                  <div className="text-[10px] text-blue-400 mt-0.5">{selectedFarmer.contactPhone}</div>
                </div>
                <button onClick={() => setFarmId('')} className="p-1.5 rounded-lg hover:bg-blue-500/15 text-blue-300 ml-2">
                  ✕
                </button>
              </div>
            )}
            
            <input
              type="text"
              value={farmerSearch}
              onChange={(e) => setFarmerSearch(e.target.value)}
              placeholder={language === 'uz' ? 'Fermer qidirish...' : 'Поиск фермера...'}
              className="w-full px-3 py-2 mb-2 bg-slate-800/40 border border-slate-700/60 rounded-xl text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/50"
            />
            
            <div className="max-h-64 overflow-y-auto space-y-1 pr-1">
              {filteredFarmers.map(f => {
                const isSelected = farmId === f.id;
                return (
                  <button
                    key={f.id}
                    onClick={() => setFarmId(isSelected ? '' : f.id)}
                    className={`w-full text-left p-2 rounded-lg text-xs transition-colors ${
                      isSelected 
                        ? 'bg-blue-500/20 border border-blue-500/40 text-blue-200' 
                        : 'bg-slate-800/30 border border-transparent hover:border-slate-700 text-slate-300'
                    }`}
                  >
                    <div className="font-medium truncate">{f.ownerName}</div>
                    <div className="text-[10px] text-slate-500 mt-0.5">
                      {f.plotIds.length} {language === 'uz' ? 'yer' : 'полей'}
                    </div>
                  </button>
                );
              })}
              {filteredFarmers.length === 0 && (
                <div className="text-xs text-slate-500 text-center py-4">
                  {language === 'uz' ? 'Fermer topilmadi' : 'Фермеров не найдено'}
                </div>
              )}
            </div>
            
            <div className="mt-3 pt-3 border-t border-slate-700/40 flex items-center justify-between text-[10px] text-slate-500">
              <span>{language === 'uz' ? 'Egasi belgilanmagan ham mumkin' : 'Можно оставить без владельца'}</span>
              <Link to="/admin/farmers/new" className="text-blue-400 hover:text-blue-300">+ {language === 'uz' ? 'Yangi' : 'Новый'}</Link>
            </div>
          </GlassCard>
          
          {/* Area stats */}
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
          
          {/* Target yield (план фермера) */}
          <GlassCard>
            <div className="flex items-center gap-2 mb-2">
              <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                {language === 'uz' ? 'Hosildorlik rejasi' : 'План урожайности'}
              </h3>
            </div>
            <input
              type="number"
              value={targetYield}
              onChange={(e) => setTargetYield(e.target.value)}
              placeholder={language === 'uz' ? 'Masalan: 35' : 'Например: 35'}
              className="w-full px-3 py-2.5 bg-slate-800/40 border border-slate-700/60 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/50"
            />
            <div className="text-[10px] text-slate-500 mt-1.5">
              {language === 'uz' 
                ? 'Sentner/ga. Bu reja prognozni baholash uchun ishlatiladi'
                : 'Центнер/га. План используется для оценки прогноза'}
            </div>
          </GlassCard>
          
          {/* Sensors initial input — опциональный */}
          <GlassCard>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                {language === 'uz' ? 'Datchik koʻrsatkichlari' : 'Показания датчиков'}
              </h3>
              <label className="flex items-center gap-1.5 text-[10px] text-slate-400 cursor-pointer">
                <input type="checkbox" checked={showSensors} onChange={(e) => setShowSensors(e.target.checked)} />
                {language === 'uz' ? 'Yoqish' : 'Включить'}
              </label>
            </div>
            {showSensors ? (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">{language === 'uz' ? 'Havo harorati °C' : 'Темп. воздуха °C'}</label>
                    <input type="number" value={airTemp} onChange={(e) => setAirTemp(e.target.value)} className="w-full px-2.5 py-1.5 bg-slate-800/40 border border-slate-700/60 rounded-lg text-xs text-white" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">{language === 'uz' ? 'Havo namligi %' : 'Влажность воздуха %'}</label>
                    <input type="number" value={airHum} onChange={(e) => setAirHum(e.target.value)} className="w-full px-2.5 py-1.5 bg-slate-800/40 border border-slate-700/60 rounded-lg text-xs text-white" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">{language === 'uz' ? 'Tuproq namligi %' : 'Влажность почвы %'}</label>
                    <input type="number" value={soilMoist} onChange={(e) => setSoilMoist(e.target.value)} className="w-full px-2.5 py-1.5 bg-slate-800/40 border border-slate-700/60 rounded-lg text-xs text-white" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">{language === 'uz' ? 'Tuproq harorati °C' : 'Темп. почвы °C'}</label>
                    <input type="number" value={soilTemp} onChange={(e) => setSoilTemp(e.target.value)} className="w-full px-2.5 py-1.5 bg-slate-800/40 border border-slate-700/60 rounded-lg text-xs text-white" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">EC mS/cm</label>
                    <input type="number" step="0.01" value={soilEC} onChange={(e) => setSoilEC(e.target.value)} className="w-full px-2.5 py-1.5 bg-slate-800/40 border border-slate-700/60 rounded-lg text-xs text-white" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">pH</label>
                    <input type="number" step="0.1" value={soilPH} onChange={(e) => setSoilPH(e.target.value)} className="w-full px-2.5 py-1.5 bg-slate-800/40 border border-slate-700/60 rounded-lg text-xs text-white" />
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">N mg/kg</label>
                    <input type="number" value={npkN} onChange={(e) => setNpkN(e.target.value)} className="w-full px-2.5 py-1.5 bg-slate-800/40 border border-slate-700/60 rounded-lg text-xs text-white" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">P mg/kg</label>
                    <input type="number" value={npkP} onChange={(e) => setNpkP(e.target.value)} className="w-full px-2.5 py-1.5 bg-slate-800/40 border border-slate-700/60 rounded-lg text-xs text-white" />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">K mg/kg</label>
                    <input type="number" value={npkK} onChange={(e) => setNpkK(e.target.value)} className="w-full px-2.5 py-1.5 bg-slate-800/40 border border-slate-700/60 rounded-lg text-xs text-white" />
                  </div>
                </div>
                {!parsedSensors && (
                  <div className="text-[10px] text-amber-400">
                    {language === 'uz' 
                      ? 'Barcha maydonlarni toʻldiring (NPK ham). Aks holda saqlanmaydi.'
                      : 'Заполните все поля (включая NPK), иначе показания не сохранятся.'}
                  </div>
                )}
              </div>
            ) : (
              <div className="text-[10px] text-slate-500">
                {language === 'uz'
                  ? 'Yoqilsa siz kiritgan koʻrsatkichlar tarixga yoziladi va analitikada ishlatiladi'
                  : 'Если включить, введённые значения попадут в историю и аналитику'}
              </div>
            )}
          </GlassCard>
        </div>
        
        {/* Map column */}
        <div className="lg:col-span-2">
          <PolygonDrawer
            initialPolygon={polygon}
            center={mapCenter}
            zoom={mapZoom}
            mode={mode}
            onModeChange={setMode}
            onPolygonChange={setPolygon}
            color="#10B981"
            basePolygons={districtBoundaries}
            height="650px"
            defaultLayer="hybrid"
          />
        </div>
      </div>
      
      {showQr && existing && <QrCodeModal plot={existing} onClose={() => setShowQr(false)} />}
    </div>
  );
};
