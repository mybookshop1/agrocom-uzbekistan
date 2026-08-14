import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X, Sprout, Droplets, FlaskConical, Bug, Leaf, Wind, Pickaxe, Wheat, FileText,
  Check, ChevronLeft, MapPin, Calendar, DollarSign, Loader2, CheckCircle2, ArrowRight,
} from 'lucide-react';
import { useData } from '../../store/DataContext';
import { useHighlight } from '../../contexts/HighlightContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { cn } from '../ui/GlassCard';
import type { ActivityType, ActivityData, IrrigationMethod, CropType, Plot } from '../../types';
import type { ApplyResult } from '../../utils/activityEffects';

// =============================================================
// ActivityLogger — модалка быстрого ввода мероприятий дневника.
// Шаги:
//   1. Выбор поля (если не задано props.plotId, берём из farmId или открытого plot)
//   2. Выбор типа мероприятия (большие иконки-кнопки)
//   3. Динамическая форма по типу с пресетами для быстрого ввода
//   4. Подтверждение + показ применённых эффектов
// =============================================================

interface ActivityLoggerProps {
  open: boolean;
  onClose: () => void;
  /** Если задан — поле уже выбрано (вызов из PlotDetail) */
  plotId?: string;
  /** Если задан — список полей фермера для выбора */
  farmId?: string;
  /** Колбэк после успешного добавления */
  onSuccess?: () => void;
}

type Step = 'select-plot' | 'select-type' | 'fill-form' | 'success';

interface ActivityTypeConfig {
  type: ActivityType;
  icon: React.ComponentType<{ className?: string }>;
  label_uz: string;
  label_ru: string;
  desc_uz: string;
  desc_ru: string;
  bgGradient: string;
  iconColor: string;
  borderColor: string;
}

const ACTIVITY_TYPES: ActivityTypeConfig[] = [
  {
    type: 'irrigation',
    icon: Droplets,
    label_uz: 'Sugʻorish', label_ru: 'Полив',
    desc_uz: 'Suv miqdori va usuli', desc_ru: 'Объём и метод полива',
    bgGradient: 'from-blue-500/20 to-cyan-500/10',
    iconColor: 'text-blue-400', borderColor: 'border-blue-500/40',
  },
  {
    type: 'fertilization',
    icon: FlaskConical,
    label_uz: 'Oʻgʻitlash', label_ru: 'Удобрение',
    desc_uz: 'Oʻgʻit turi va miqdori', desc_ru: 'Тип и количество',
    bgGradient: 'from-amber-500/20 to-yellow-500/10',
    iconColor: 'text-amber-400', borderColor: 'border-amber-500/40',
  },
  {
    type: 'pest_control',
    icon: Bug,
    label_uz: 'Zararkunandalarga qarshi', label_ru: 'От вредителей',
    desc_uz: 'Insektitsidlar', desc_ru: 'Инсектициды',
    bgGradient: 'from-orange-500/20 to-red-500/10',
    iconColor: 'text-orange-400', borderColor: 'border-orange-500/40',
  },
  {
    type: 'disease_treatment',
    icon: Leaf,
    label_uz: 'Kasalliklarga qarshi', label_ru: 'От болезней',
    desc_uz: 'Fungitsidlar, davolash', desc_ru: 'Фунгициды, лечение',
    bgGradient: 'from-rose-500/20 to-pink-500/10',
    iconColor: 'text-rose-400', borderColor: 'border-rose-500/40',
  },
  {
    type: 'sowing',
    icon: Sprout,
    label_uz: 'Ekish', label_ru: 'Посев',
    desc_uz: 'Yangi mavsum', desc_ru: 'Новый сезон',
    bgGradient: 'from-emerald-500/20 to-green-500/10',
    iconColor: 'text-emerald-400', borderColor: 'border-emerald-500/40',
  },
  {
    type: 'spraying',
    icon: Wind,
    label_uz: 'Dori purkash', label_ru: 'Опрыскивание',
    desc_uz: 'Gerbitsid, boshqa', desc_ru: 'Гербицид, прочее',
    bgGradient: 'from-purple-500/20 to-fuchsia-500/10',
    iconColor: 'text-purple-400', borderColor: 'border-purple-500/40',
  },
  {
    type: 'tillage',
    icon: Pickaxe,
    label_uz: 'Tuproqqa ishlov', label_ru: 'Обработка почвы',
    desc_uz: 'Yumshatish, oʻtoq', desc_ru: 'Рыхление, прополка',
    bgGradient: 'from-stone-500/20 to-zinc-500/10',
    iconColor: 'text-stone-400', borderColor: 'border-stone-500/40',
  },
  {
    type: 'harvest',
    icon: Wheat,
    label_uz: 'Yigʻim-terim', label_ru: 'Сбор урожая',
    desc_uz: 'Hosil miqdori', desc_ru: 'Количество урожая',
    bgGradient: 'from-yellow-500/20 to-amber-500/10',
    iconColor: 'text-yellow-400', borderColor: 'border-yellow-500/40',
  },
  {
    type: 'other',
    icon: FileText,
    label_uz: 'Boshqa', label_ru: 'Другое',
    desc_uz: 'Erkin yozuv', desc_ru: 'Свободная запись',
    bgGradient: 'from-slate-500/20 to-gray-500/10',
    iconColor: 'text-slate-400', borderColor: 'border-slate-500/40',
  },
];

// Часто используемые пресеты по типам
const FERTILIZER_PRESETS = [
  { label: 'Karbamid (N 46%)',          npk: { n: 46, p: 0,  k: 0 } },
  { label: 'Ammofos (N 12, P 52)',      npk: { n: 12, p: 52, k: 0 } },
  { label: 'NPK 16-16-16',              npk: { n: 16, p: 16, k: 16 } },
  { label: 'Kaliy sulfat (K 50%)',      npk: { n: 0,  p: 0,  k: 50 } },
  { label: 'Suprefosfat (P 19%)',       npk: { n: 0,  p: 19, k: 0 } },
];

const PEST_PRESETS_UZ = ['Tunlami', 'Shiralar', 'Kanalar', 'Beloqanot', 'Triplar'];
const PEST_PRESETS_RU = ['Совка', 'Тля', 'Клещи', 'Белокрылка', 'Трипсы'];

const DISEASE_PRESETS_UZ = ['Mildyu', 'Fuzarioz', 'Vertitsillyoz', 'Antraknoz', 'Kulrang chirish'];
const DISEASE_PRESETS_RU = ['Мильдью', 'Фузариоз', 'Вертициллёз', 'Антракноз', 'Серая гниль'];

const CROP_LABELS_UZ: Record<CropType, string> = {
  cotton: 'Paxta', wheat: 'Bugʻdoy', tomato: 'Pomidor', corn: 'Makka', rice: 'Sholi',
};
const CROP_LABELS_RU: Record<CropType, string> = {
  cotton: 'Хлопок', wheat: 'Пшеница', tomato: 'Помидор', corn: 'Кукуруза', rice: 'Рис',
};

export const ActivityLogger: React.FC<ActivityLoggerProps> = ({ open, onClose, plotId, farmId, onSuccess }) => {
  const { language } = useLanguage();
  const lang = language as 'uz' | 'ru';
  const data = useData();
  const { highlight } = useHighlight();
  
  // Plots для выбора (если farmId передан — фильтр по нему)
  const availablePlots = useMemo(() => {
    if (plotId) {
      const p = data.plots.find(plot => plot.id === plotId);
      return p ? [p] : [];
    }
    if (farmId) {
      return data.plots.filter(p => p.farmId === farmId);
    }
    return data.plots;
  }, [plotId, farmId, data.plots]);
  
  // Шаги
  const [step, setStep] = useState<Step>('select-type');
  const [selectedPlotId, setSelectedPlotId] = useState<string | null>(plotId ?? null);
  const [selectedType, setSelectedType] = useState<ActivityType | null>(null);
  const [formData, setFormData] = useState<ActivityData>({});
  const [date, setDate] = useState<string>(new Date().toISOString().split('T')[0]);
  const [cost, setCost] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<ApplyResult | null>(null);
  
  // Сброс при открытии
  useEffect(() => {
    if (open) {
      const initialPlot = plotId ?? (availablePlots.length === 1 ? availablePlots[0].id : null);
      setSelectedPlotId(initialPlot);
      setStep(initialPlot ? 'select-type' : 'select-plot');
      setSelectedType(null);
      setFormData({});
      setDate(new Date().toISOString().split('T')[0]);
      setCost('');
      setResult(null);
      setSubmitting(false);
    }
  }, [open, plotId, availablePlots]);
  
  // Закрытие по Esc
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);
  
  const selectedPlot = availablePlots.find(p => p.id === selectedPlotId) ?? null;
  
  const handleSelectType = (type: ActivityType) => {
    setSelectedType(type);
    // Префилл для удобства
    if (type === 'irrigation') {
      setFormData({ irrigation_method: 'drip', volume_m3_per_ha: 250 });
    } else if (type === 'fertilization') {
      setFormData({ fertilizer_type: '', fertilizer_amount_kg_per_ha: 100 });
    } else if (type === 'sowing' && selectedPlot) {
      setFormData({ crop: selectedPlot.crop });
    } else {
      setFormData({});
    }
    setStep('fill-form');
  };
  
  const handleSubmit = async () => {
    if (!selectedPlotId || !selectedType) return;
    setSubmitting(true);
    
    // Чтобы UI показал лоадер
    await new Promise(r => setTimeout(r, 250));
    
    const res = data.addActivity(selectedPlotId, {
      date,
      type: selectedType,
      description_uz: '',
      description_ru: '',
      cost: cost ? Number(cost) : undefined,
      data: formData,
    });
    
    setResult(res);
    setSubmitting(false);
    setStep('success');
    
    // Подсвечиваем все обновлённые поля плота — на 8 секунд
    // чтобы пользователь визуально увидел где именно изменилось
    if (res?.affectedKeys && res.affectedKeys.length > 0) {
      highlight(res.affectedKeys, 8000);
    }
    
    // Авто-закрытие через 2.5с
    setTimeout(() => {
      onSuccess?.();
      onClose();
    }, 2500);
  };
  
  if (!open) return null;
  
  // Portal в document.body — чтобы выйти из stacking-контекста родителя
  // (motion.div PlotDetail создаёт will-change: transform, ловит fixed)
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-md flex items-center justify-center p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            className="relative w-full max-w-2xl max-h-[92vh] rounded-3xl overflow-hidden flex flex-col shadow-2xl border"
            style={{ background: 'var(--bg-app-2)', borderColor: 'var(--border-strong)' }}
            initial={{ scale: 0.95, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0, y: 20 }}
            transition={{ duration: 0.2 }}
            onClick={e => e.stopPropagation()}
          >
            {/* === HEADER === */}
            <div className="px-6 py-5 border-b flex items-center justify-between gap-3"
              style={{ borderColor: 'var(--border-default)' }}>
              <div className="flex items-center gap-3 min-w-0">
                {step !== 'select-type' && step !== 'select-plot' && step !== 'success' && (
                  <button
                    onClick={() => setStep(plotId ? 'select-type' : selectedPlotId ? 'select-type' : 'select-plot')}
                    className="p-1.5 rounded-lg transition-colors hover:bg-slate-700/30"
                    style={{ color: 'var(--fg-muted)' }}
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                )}
                <div className="min-w-0">
                  <h3 className="text-lg font-bold truncate" style={{ color: 'var(--fg-primary)' }}>
                    {step === 'select-plot' && (lang === 'uz' ? 'Yer tanlang' : 'Выберите поле')}
                    {step === 'select-type' && (lang === 'uz' ? 'Tadbir turi' : 'Тип мероприятия')}
                    {step === 'fill-form' && selectedType && (
                      lang === 'uz'
                        ? ACTIVITY_TYPES.find(t => t.type === selectedType)?.label_uz
                        : ACTIVITY_TYPES.find(t => t.type === selectedType)?.label_ru
                    )}
                    {step === 'success' && (lang === 'uz' ? 'Saqlandi!' : 'Сохранено!')}
                  </h3>
                  {selectedPlot && step !== 'success' && (
                    <p className="text-xs mt-0.5 truncate" style={{ color: 'var(--fg-subtle)' }}>
                      <MapPin className="w-3 h-3 inline mr-1" />
                      {lang === 'uz' ? selectedPlot.name_uz : selectedPlot.name_ru}
                      {' · '}
                      {selectedPlot.area_ha} {lang === 'uz' ? 'ga' : 'га'}
                    </p>
                  )}
                </div>
              </div>
              <button
                onClick={onClose}
                className="p-2 rounded-lg transition-colors hover:bg-slate-700/30 flex-shrink-0"
                style={{ color: 'var(--fg-muted)' }}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            {/* === BODY === */}
            <div className="flex-1 overflow-y-auto custom-scrollbar p-6">
              {/* === STEP: SELECT PLOT === */}
              {step === 'select-plot' && (
                <div className="space-y-2">
                  <p className="text-sm mb-4" style={{ color: 'var(--fg-muted)' }}>
                    {lang === 'uz'
                      ? 'Tadbirni qaysi yerga qoʻshmoqchisiz?'
                      : 'К какому полю относится мероприятие?'}
                  </p>
                  {availablePlots.map(p => (
                    <button
                      key={p.id}
                      onClick={() => { setSelectedPlotId(p.id); setStep('select-type'); }}
                      className="w-full flex items-center justify-between p-4 rounded-xl border transition-all hover:scale-[1.01] hover:shadow-md group"
                      style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-default)' }}
                    >
                      <div className="text-left min-w-0">
                        <div className="font-semibold" style={{ color: 'var(--fg-primary)' }}>
                          {lang === 'uz' ? p.name_uz : p.name_ru}
                        </div>
                        <div className="text-xs" style={{ color: 'var(--fg-subtle)' }}>
                          {lang === 'uz' ? CROP_LABELS_UZ[p.crop] : CROP_LABELS_RU[p.crop]} · {p.area_ha} {lang === 'uz' ? 'ga' : 'га'}
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" style={{ color: 'var(--fg-subtle)' }} />
                    </button>
                  ))}
                </div>
              )}
              
              {/* === STEP: SELECT TYPE === */}
              {step === 'select-type' && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {ACTIVITY_TYPES.map(t => {
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.type}
                        onClick={() => handleSelectType(t.type)}
                        className={cn(
                          "relative p-4 rounded-2xl border-2 transition-all text-left group hover:scale-[1.03] hover:shadow-xl",
                          `bg-gradient-to-br ${t.bgGradient}`,
                          t.borderColor,
                        )}
                      >
                        <Icon className={cn("w-7 h-7 mb-2", t.iconColor)} />
                        <div className="text-sm font-bold leading-tight" style={{ color: 'var(--fg-primary)' }}>
                          {lang === 'uz' ? t.label_uz : t.label_ru}
                        </div>
                        <div className="text-[10px] mt-1 leading-tight" style={{ color: 'var(--fg-muted)' }}>
                          {lang === 'uz' ? t.desc_uz : t.desc_ru}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
              
              {/* === STEP: FILL FORM === */}
              {step === 'fill-form' && selectedType && selectedPlot && (
                <ActivityForm
                  type={selectedType}
                  plot={selectedPlot}
                  data={formData}
                  setData={setFormData}
                  date={date}
                  setDate={setDate}
                  cost={cost}
                  setCost={setCost}
                  lang={lang}
                />
              )}
              
              {/* === STEP: SUCCESS === */}
              {step === 'success' && result && (
                <div className="py-6 text-center space-y-5">
                  <motion.div
                    initial={{ scale: 0, rotate: -180 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ type: 'spring', duration: 0.5 }}
                    className="w-20 h-20 mx-auto rounded-full bg-emerald-500/15 border-2 border-emerald-500/40 flex items-center justify-center"
                  >
                    <CheckCircle2 className="w-10 h-10 text-emerald-400" />
                  </motion.div>
                  
                  <div>
                    <h4 className="text-xl font-bold" style={{ color: 'var(--fg-primary)' }}>
                      {lang === 'uz' ? 'Tadbir saqlandi!' : 'Мероприятие сохранено!'}
                    </h4>
                    <p className="text-sm mt-1" style={{ color: 'var(--fg-muted)' }}>
                      {lang === 'uz' ? result.autoDescription_uz : result.autoDescription_ru}
                    </p>
                  </div>
                  
                  {result.changes.length > 0 && (
                    <div className="space-y-2 max-w-md mx-auto">
                      <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--fg-subtle)' }}>
                        {lang === 'uz' ? 'Yangilangan koʻrsatkichlar:' : 'Обновлённые показатели:'}
                      </p>
                      {result.changes.map((c, i) => (
                        <motion.div
                          key={i}
                          initial={{ opacity: 0, x: -10 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: 0.2 + i * 0.08 }}
                          className={cn(
                            "flex items-center gap-2 px-3 py-2 rounded-lg border text-sm",
                            c.sign === 'positive' ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                            : c.sign === 'negative' ? 'bg-red-500/10 border-red-500/30 text-red-400'
                            : 'bg-slate-500/10 border-slate-500/30'
                          )}
                          style={c.sign === 'neutral' ? { color: 'var(--fg-secondary)' } : undefined}
                        >
                          <Check className="w-4 h-4 flex-shrink-0" />
                          <span>{lang === 'uz' ? c.label_uz : c.label_ru}</span>
                        </motion.div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
            
            {/* === FOOTER === */}
            {step === 'fill-form' && (
              <div className="px-6 py-4 border-t flex items-center justify-end gap-3"
                style={{ borderColor: 'var(--border-default)' }}>
                <button
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl text-sm font-medium transition-colors"
                  style={{ color: 'var(--fg-muted)' }}
                >
                  {lang === 'uz' ? 'Bekor qilish' : 'Отмена'}
                </button>
                <button
                  onClick={handleSubmit}
                  disabled={submitting}
                  className="px-6 py-2.5 rounded-xl text-sm font-bold bg-gradient-to-r from-emerald-500 to-emerald-600 text-white shadow-lg shadow-emerald-500/30 hover:shadow-xl hover:shadow-emerald-500/40 transition-all disabled:opacity-60 flex items-center gap-2"
                >
                  {submitting
                    ? <><Loader2 className="w-4 h-4 animate-spin" /> {lang === 'uz' ? 'Saqlanmoqda...' : 'Сохранение...'}</>
                    : <><Check className="w-4 h-4" /> {lang === 'uz' ? 'Saqlash' : 'Сохранить'}</>}
                </button>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};

// =====================================================================
// ActivityForm — динамическая форма, зависящая от выбранного типа
// =====================================================================
interface ActivityFormProps {
  type: ActivityType;
  plot: Plot;
  data: ActivityData;
  setData: React.Dispatch<React.SetStateAction<ActivityData>>;
  date: string;
  setDate: (d: string) => void;
  cost: string;
  setCost: (c: string) => void;
  lang: 'uz' | 'ru';
}

const ActivityForm: React.FC<ActivityFormProps> = ({ type, plot, data, setData, date, setDate, cost, setCost, lang }) => {
  const updateField = <K extends keyof ActivityData>(key: K, value: ActivityData[K]) => {
    setData(prev => ({ ...prev, [key]: value }));
  };
  
  return (
    <div className="space-y-5">
      {/* === ИРРИГАЦИЯ === */}
      {type === 'irrigation' && (
        <>
          <FormBlock label={lang === 'uz' ? 'Sugʻorish usuli' : 'Метод полива'}>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(['drip', 'sprinkler', 'flood', 'manual'] as IrrigationMethod[]).map(m => {
                const labels_uz: Record<IrrigationMethod, string> = { drip: 'Tomchilatib', sprinkler: 'Yomgʻirlatkich', flood: 'Oqim', manual: 'Qoʻlda' };
                const labels_ru: Record<IrrigationMethod, string> = { drip: 'Капельный', sprinkler: 'Дождеватель', flood: 'Затопление', manual: 'Ручной' };
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => updateField('irrigation_method', m)}
                    className={cn(
                      "px-3 py-2.5 rounded-lg text-sm font-medium transition-all border",
                      data.irrigation_method === m
                        ? "bg-blue-500/20 border-blue-500/50 text-blue-400 shadow-md shadow-blue-500/20"
                        : "border-transparent hover:bg-slate-700/30"
                    )}
                    style={data.irrigation_method !== m ? { background: 'var(--bg-elevated)', color: 'var(--fg-secondary)' } : undefined}
                  >
                    {lang === 'uz' ? labels_uz[m] : labels_ru[m]}
                  </button>
                );
              })}
            </div>
          </FormBlock>
          
          <FormBlock
            label={lang === 'uz' ? 'Norma (m³/ga)' : 'Норма (м³/га)'}
            hint={lang === 'uz' ? `Maydon: ${plot.area_ha} ga` : `Площадь: ${plot.area_ha} га`}
          >
            <PresetButtons
              presets={[100, 250, 500, 750, 1000]}
              selected={data.volume_m3_per_ha}
              onSelect={v => {
                updateField('volume_m3_per_ha', v);
                updateField('volume_m3', Math.round(v * plot.area_ha));
              }}
              suffix="m³"
            />
            <NumberInput
              value={data.volume_m3_per_ha ?? ''}
              onChange={v => {
                updateField('volume_m3_per_ha', v);
                updateField('volume_m3', v ? Math.round(v * plot.area_ha) : undefined);
              }}
              placeholder={lang === 'uz' ? 'm³/ga' : 'м³/га'}
            />
            {data.volume_m3 ? (
              <div className="text-xs mt-2 px-3 py-2 rounded-lg bg-blue-500/10 border border-blue-500/20" style={{ color: 'var(--fg-secondary)' }}>
                {lang === 'uz' ? 'Jami:' : 'Всего:'}{' '}
                <span className="font-bold text-blue-400">{data.volume_m3.toLocaleString()} m³</span>
                {' '}
                <span style={{ color: 'var(--fg-subtle)' }}>({plot.area_ha} ga × {data.volume_m3_per_ha} m³/ga)</span>
              </div>
            ) : null}
          </FormBlock>
        </>
      )}
      
      {/* === УДОБРЕНИЕ === */}
      {type === 'fertilization' && (
        <>
          <FormBlock label={lang === 'uz' ? 'Oʻgʻit turi' : 'Тип удобрения'}>
            <div className="space-y-1.5">
              {FERTILIZER_PRESETS.map(p => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    updateField('fertilizer_type', p.label);
                    updateField('fertilizer_npk_percent', p.npk);
                  }}
                  className={cn(
                    "w-full flex items-center justify-between px-3 py-2 rounded-lg border text-sm transition-all",
                    data.fertilizer_type === p.label
                      ? "bg-amber-500/20 border-amber-500/50 text-amber-400"
                      : "border-transparent hover:bg-slate-700/30"
                  )}
                  style={data.fertilizer_type !== p.label ? { background: 'var(--bg-elevated)', color: 'var(--fg-secondary)' } : undefined}
                >
                  <span className="font-medium">{p.label}</span>
                  <span className="text-[10px] opacity-70">N{p.npk.n} P{p.npk.p} K{p.npk.k}</span>
                </button>
              ))}
            </div>
            <input
              type="text"
              value={data.fertilizer_type ?? ''}
              onChange={e => updateField('fertilizer_type', e.target.value)}
              placeholder={lang === 'uz' ? 'Yoki oʻzingiz yozing...' : 'Или введите своё...'}
              className="w-full px-3 py-2 mt-2 rounded-lg border text-sm focus:outline-none focus:border-amber-500/50"
              style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-default)', color: 'var(--fg-primary)' }}
            />
          </FormBlock>
          
          <FormBlock
            label={lang === 'uz' ? 'Norma (kg/ga)' : 'Норма (кг/га)'}
            hint={lang === 'uz' ? `Maydon: ${plot.area_ha} ga` : `Площадь: ${plot.area_ha} га`}
          >
            <PresetButtons
              presets={[50, 100, 150, 200, 300]}
              selected={data.fertilizer_amount_kg_per_ha}
              onSelect={v => {
                updateField('fertilizer_amount_kg_per_ha', v);
                updateField('fertilizer_amount_kg', Math.round(v * plot.area_ha));
              }}
              suffix="kg"
            />
            <NumberInput
              value={data.fertilizer_amount_kg_per_ha ?? ''}
              onChange={v => {
                updateField('fertilizer_amount_kg_per_ha', v);
                updateField('fertilizer_amount_kg', v ? Math.round(v * plot.area_ha) : undefined);
              }}
              placeholder={lang === 'uz' ? 'kg/ga' : 'кг/га'}
            />
            {data.fertilizer_amount_kg ? (
              <div className="text-xs mt-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/20" style={{ color: 'var(--fg-secondary)' }}>
                {lang === 'uz' ? 'Jami:' : 'Всего:'}{' '}
                <span className="font-bold text-amber-400">{data.fertilizer_amount_kg.toLocaleString()} kg</span>
              </div>
            ) : null}
          </FormBlock>
        </>
      )}
      
      {/* === БОРЬБА С ВРЕДИТЕЛЯМИ === */}
      {type === 'pest_control' && (
        <>
          <FormBlock label={lang === 'uz' ? 'Zararkunanda turi' : 'Вид вредителя'}>
            <div className="flex flex-wrap gap-2">
              {(lang === 'uz' ? PEST_PRESETS_UZ : PEST_PRESETS_RU).map((label, i) => {
                const isActive = lang === 'uz' ? data.target_uz === label : data.target_ru === label;
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => {
                      updateField('target_uz', PEST_PRESETS_UZ[i]);
                      updateField('target_ru', PEST_PRESETS_RU[i]);
                    }}
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-sm font-medium transition-all border",
                      isActive
                        ? "bg-orange-500/20 border-orange-500/50 text-orange-400"
                        : "border-transparent hover:bg-slate-700/30"
                    )}
                    style={!isActive ? { background: 'var(--bg-elevated)', color: 'var(--fg-secondary)' } : undefined}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              value={(lang === 'uz' ? data.target_uz : data.target_ru) ?? ''}
              onChange={e => updateField(lang === 'uz' ? 'target_uz' : 'target_ru', e.target.value)}
              placeholder={lang === 'uz' ? 'Yoki oʻzingiz yozing...' : 'Или введите своё...'}
              className="w-full px-3 py-2 mt-2 rounded-lg border text-sm focus:outline-none focus:border-orange-500/50"
              style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-default)', color: 'var(--fg-primary)' }}
            />
          </FormBlock>
          
          <ChemicalBlock data={data} updateField={updateField} lang={lang} accent="orange" plotArea={plot.area_ha} />
        </>
      )}
      
      {/* === ЛЕЧЕНИЕ БОЛЕЗНЕЙ === */}
      {type === 'disease_treatment' && (
        <>
          <FormBlock label={lang === 'uz' ? 'Kasallik' : 'Заболевание'}>
            <div className="flex flex-wrap gap-2">
              {(lang === 'uz' ? DISEASE_PRESETS_UZ : DISEASE_PRESETS_RU).map((label, i) => {
                const isActive = lang === 'uz' ? data.target_uz === label : data.target_ru === label;
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => {
                      updateField('target_uz', DISEASE_PRESETS_UZ[i]);
                      updateField('target_ru', DISEASE_PRESETS_RU[i]);
                    }}
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-sm font-medium transition-all border",
                      isActive
                        ? "bg-rose-500/20 border-rose-500/50 text-rose-400"
                        : "border-transparent hover:bg-slate-700/30"
                    )}
                    style={!isActive ? { background: 'var(--bg-elevated)', color: 'var(--fg-secondary)' } : undefined}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              value={(lang === 'uz' ? data.target_uz : data.target_ru) ?? ''}
              onChange={e => updateField(lang === 'uz' ? 'target_uz' : 'target_ru', e.target.value)}
              placeholder={lang === 'uz' ? 'Yoki oʻzingiz yozing...' : 'Или введите своё...'}
              className="w-full px-3 py-2 mt-2 rounded-lg border text-sm focus:outline-none focus:border-rose-500/50"
              style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-default)', color: 'var(--fg-primary)' }}
            />
          </FormBlock>
          
          <ChemicalBlock data={data} updateField={updateField} lang={lang} accent="rose" plotArea={plot.area_ha} />
        </>
      )}
      
      {/* === ОПРЫСКИВАНИЕ === */}
      {type === 'spraying' && (
        <ChemicalBlock data={data} updateField={updateField} lang={lang} accent="purple" plotArea={plot.area_ha} />
      )}
      
      {/* === ПОСЕВ === */}
      {type === 'sowing' && (
        <>
          <FormBlock label={lang === 'uz' ? 'Ekin turi' : 'Культура'}>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
              {(['cotton', 'wheat', 'tomato', 'corn', 'rice'] as CropType[]).map(c => (
                <button
                  key={c}
                  type="button"
                  onClick={() => updateField('crop', c)}
                  className={cn(
                    "px-3 py-2 rounded-lg text-sm font-medium transition-all border",
                    data.crop === c
                      ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-400"
                      : "border-transparent hover:bg-slate-700/30"
                  )}
                  style={data.crop !== c ? { background: 'var(--bg-elevated)', color: 'var(--fg-secondary)' } : undefined}
                >
                  {lang === 'uz' ? CROP_LABELS_UZ[c] : CROP_LABELS_RU[c]}
                </button>
              ))}
            </div>
          </FormBlock>
          
          <FormBlock label={lang === 'uz' ? 'Sort (ixtiyoriy)' : 'Сорт (опционально)'}>
            <input
              type="text"
              value={data.seed_variety ?? ''}
              onChange={e => updateField('seed_variety', e.target.value)}
              placeholder={lang === 'uz' ? 'Masalan: «Bukhara-102»' : 'Например: «Бухара-102»'}
              className="w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:border-emerald-500/50"
              style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-default)', color: 'var(--fg-primary)' }}
            />
          </FormBlock>
          
          <FormBlock label={lang === 'uz' ? 'Norma (kg/ga, ixtiyoriy)' : 'Норма высева (кг/га, опц.)'}>
            <NumberInput
              value={data.sowing_density_kg_per_ha ?? ''}
              onChange={v => updateField('sowing_density_kg_per_ha', v)}
              placeholder={lang === 'uz' ? 'kg/ga' : 'кг/га'}
            />
          </FormBlock>
        </>
      )}
      
      {/* === СБОР УРОЖАЯ === */}
      {type === 'harvest' && (
        <FormBlock
          label={lang === 'uz' ? 'Hosil (ts/ga)' : 'Урожайность (ц/га)'}
          hint={lang === 'uz' ? `Maydon: ${plot.area_ha} ga` : `Площадь: ${plot.area_ha} га`}
        >
          <PresetButtons
            presets={[20, 30, 40, 50, 80]}
            selected={data.harvested_centners_per_ha}
            onSelect={v => {
              updateField('harvested_centners_per_ha', v);
              updateField('harvested_centners', Math.round(v * plot.area_ha));
            }}
            suffix="ts"
          />
          <NumberInput
            value={data.harvested_centners_per_ha ?? ''}
            onChange={v => {
              updateField('harvested_centners_per_ha', v);
              updateField('harvested_centners', v ? Math.round(v * plot.area_ha) : undefined);
            }}
            placeholder={lang === 'uz' ? 'ts/ga' : 'ц/га'}
          />
          {data.harvested_centners ? (
            <div className="text-xs mt-2 px-3 py-2 rounded-lg bg-yellow-500/10 border border-yellow-500/20" style={{ color: 'var(--fg-secondary)' }}>
              {lang === 'uz' ? 'Jami:' : 'Всего:'}{' '}
              <span className="font-bold text-yellow-400">{data.harvested_centners.toLocaleString()} ts</span>
            </div>
          ) : null}
        </FormBlock>
      )}
      
      {/* === ОБРАБОТКА ПОЧВЫ / ДРУГОЕ === */}
      {(type === 'tillage' || type === 'other') && (
        <FormBlock label={lang === 'uz' ? 'Tafsilot' : 'Описание'}>
          <textarea
            value={data.notes ?? ''}
            onChange={e => updateField('notes', e.target.value)}
            placeholder={lang === 'uz' ? 'Qisqa tavsif...' : 'Краткое описание...'}
            rows={3}
            className="w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:border-emerald-500/50 resize-none"
            style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-default)', color: 'var(--fg-primary)' }}
          />
        </FormBlock>
      )}
      
      {/* === ОБЩИЕ ПОЛЯ: дата и стоимость === */}
      <div className="grid grid-cols-2 gap-4 pt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
        <FormBlock label={lang === 'uz' ? 'Sana' : 'Дата'} icon={Calendar}>
          <input
            type="date"
            value={date}
            max={new Date().toISOString().split('T')[0]}
            onChange={e => setDate(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:border-emerald-500/50"
            style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-default)', color: 'var(--fg-primary)' }}
          />
        </FormBlock>
        
        <FormBlock label={lang === 'uz' ? 'Xarajat (ixtiyoriy)' : 'Расходы (опц.)'} icon={DollarSign}>
          <input
            type="number"
            value={cost}
            onChange={e => setCost(e.target.value)}
            placeholder={lang === 'uz' ? 'soʻm' : 'сум'}
            min={0}
            className="w-full px-3 py-2 rounded-lg border text-sm focus:outline-none focus:border-emerald-500/50"
            style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-default)', color: 'var(--fg-primary)' }}
          />
        </FormBlock>
      </div>
    </div>
  );
};

// =====================================================================
// Подкомпоненты-помощники
// =====================================================================
const FormBlock: React.FC<{
  label: string; hint?: string; icon?: React.ComponentType<{ className?: string }>; children: React.ReactNode;
}> = ({ label, hint, icon: Icon, children }) => (
  <div className="space-y-2">
    <div className="flex items-baseline justify-between gap-3">
      <label className="text-xs font-semibold uppercase tracking-wider flex items-center gap-1.5" style={{ color: 'var(--fg-muted)' }}>
        {Icon && <Icon className="w-3.5 h-3.5" />}
        {label}
      </label>
      {hint && <span className="text-[10px]" style={{ color: 'var(--fg-subtle)' }}>{hint}</span>}
    </div>
    {children}
  </div>
);

const PresetButtons: React.FC<{
  presets: number[]; selected: number | undefined; onSelect: (v: number) => void; suffix?: string;
}> = ({ presets, selected, onSelect, suffix }) => (
  <div className="flex flex-wrap gap-1.5">
    {presets.map(p => (
      <button
        key={p}
        type="button"
        onClick={() => onSelect(p)}
        className={cn(
          "px-2.5 py-1 rounded-md text-xs font-medium transition-all border",
          selected === p
            ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-400"
            : "border-transparent hover:bg-slate-700/30"
        )}
        style={selected !== p ? { background: 'var(--bg-elevated)', color: 'var(--fg-secondary)' } : undefined}
      >
        {p} {suffix}
      </button>
    ))}
  </div>
);

const NumberInput: React.FC<{
  value: number | string; onChange: (v: number | undefined) => void; placeholder?: string;
}> = ({ value, onChange, placeholder }) => (
  <input
    type="number"
    value={value}
    onChange={e => {
      const v = e.target.value;
      onChange(v ? Number(v) : undefined);
    }}
    placeholder={placeholder}
    min={0}
    className="w-full px-3 py-2 mt-2 rounded-lg border text-sm focus:outline-none focus:border-emerald-500/50"
    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-default)', color: 'var(--fg-primary)' }}
  />
);

const ChemicalBlock: React.FC<{
  data: ActivityData;
  updateField: <K extends keyof ActivityData>(key: K, value: ActivityData[K]) => void;
  lang: 'uz' | 'ru';
  accent: 'orange' | 'rose' | 'purple';
  plotArea: number;
}> = ({ data, updateField, lang, accent, plotArea }) => {
  const accentColor = {
    orange: 'border-orange-500/50',
    rose:   'border-rose-500/50',
    purple: 'border-purple-500/50',
  }[accent];
  
  return (
    <>
      <FormBlock label={lang === 'uz' ? 'Preparat nomi' : 'Название препарата'}>
        <input
          type="text"
          value={data.chemical_name ?? ''}
          onChange={e => updateField('chemical_name', e.target.value)}
          placeholder={lang === 'uz' ? 'Masalan: Aktara, Tanos...' : 'Например: Актара, Танос...'}
          className={cn("w-full px-3 py-2 rounded-lg border text-sm focus:outline-none transition-colors", `focus:${accentColor}`)}
          style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-default)', color: 'var(--fg-primary)' }}
        />
      </FormBlock>
      
      <FormBlock
        label={lang === 'uz' ? 'Hajm (l/ga)' : 'Норма (л/га)'}
        hint={lang === 'uz' ? `Maydon: ${plotArea} ga` : `Площадь: ${plotArea} га`}
      >
        <PresetButtons
          presets={[1, 2, 3, 5, 8]}
          selected={data.chemical_amount_l_per_ha}
          onSelect={v => {
            updateField('chemical_amount_l_per_ha', v);
            updateField('chemical_amount_l', Math.round(v * plotArea * 10) / 10);
          }}
          suffix="l"
        />
        <NumberInput
          value={data.chemical_amount_l_per_ha ?? ''}
          onChange={v => {
            updateField('chemical_amount_l_per_ha', v);
            updateField('chemical_amount_l', v ? Math.round(v * plotArea * 10) / 10 : undefined);
          }}
          placeholder={lang === 'uz' ? 'l/ga' : 'л/га'}
        />
        {data.chemical_amount_l ? (
          <div className="text-xs mt-2 px-3 py-2 rounded-lg border" style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-default)', color: 'var(--fg-secondary)' }}>
            {lang === 'uz' ? 'Jami:' : 'Всего:'}{' '}
            <span className="font-bold" style={{ color: 'var(--fg-primary)' }}>{data.chemical_amount_l} l</span>
          </div>
        ) : null}
      </FormBlock>
    </>
  );
};
