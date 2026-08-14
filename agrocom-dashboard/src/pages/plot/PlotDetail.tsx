import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Leaf, Eye, Activity, History, BookOpen, 
  Droplets, Thermometer, Beaker, FlaskConical, Sprout, 
  TrendingUp, TrendingDown, AlertTriangle, Sparkles, MapPin, RefreshCw, Loader2,
  CheckCircle2, Database, Maximize2, X, Satellite, Info, Brain, Plus, Trash2,
  Wind, CloudRain, Clock, Wifi, WifiOff,
} from 'lucide-react';
import { AgroAnalyticsPanel } from '../../components/agro/AgroAnalyticsPanel';
import { AgroAISummary } from '../../components/agro/AgroAISummary';
import { AgronomistAdvicePanel } from '../../components/agronomist/AgronomistAdvicePanel';
import { ActivityLogger } from '../../components/activity/ActivityLogger';
import { ACTIVITY_META } from '../../utils/activityEffects';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Area, AreaChart, BarChart, Bar } from 'recharts';
import { GlassCard, cn } from '../../components/ui/GlassCard';
import { Badge } from '../../components/ui/Badge';
import { StatCard } from '../../components/ui/StatCard';
import { SensorGauge } from '../../components/ui/SensorGauge';
import { LeafletMap, type MapPolygon } from '../../components/map/LeafletMap';
import { WeatherWidget } from '../../components/ui/WeatherWidget';
import { useData } from '../../store/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useHighlight } from '../../contexts/HighlightContext';
import { useAuth } from '../../contexts/AuthContext';
import { isApiConfigured } from '../../services/sentinelHub';
import type { IndexType } from '../../services/sentinelHub';
import { useSatelliteStats, calcRealYieldForecast, calcRealStatus, calcWaterStress, type UseSatelliteStatsResult } from '../../hooks/useSatelliteStats';
import { useSatelliteImage } from '../../hooks/useSatelliteImage';
import { useAgroAnalytics } from '../../hooks/useAgroAnalytics';
import { derivePlotMetrics } from '../../utils/derivedState';
import { fmtDateTimeLocal, fmtChartLabel } from '../../utils/timeFormat';
import { generateAlertsForPlot } from '../../utils/alertGenerator';
import type { Plot } from '../../types';

// =====================================
// DATA-SOURCE BADGE
// =====================================
const DataSourceBadge: React.FC<{ stats: UseSatelliteStatsResult }> = ({ stats }) => {
  const { t } = useLanguage();
  
  if (stats.loading) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-blue-500/10 text-blue-300 border border-blue-500/30">
        <Loader2 className="w-2.5 h-2.5 animate-spin" />
        {t('common.loading')}
      </span>
    );
  }
  
  if (stats.isReal) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/10 text-emerald-300 border border-emerald-500/30" title={t('plot.realDataInfo')}>
        <CheckCircle2 className="w-2.5 h-2.5" />
        {t('plot.realData')}
        {stats.isCached && <Database className="w-2.5 h-2.5 ml-0.5 opacity-60" />}
      </span>
    );
  }
  
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-700/50 text-slate-400 border border-slate-600/50" title={t('plot.estimatedInfo')}>
      {t('plot.estimatedData')}
    </span>
  );
};

type TabId = 'overview' | 'analytics' | 'sensors' | 'history' | 'activity';

// =====================================
// MAIN COMPONENT
// =====================================
export const PlotDetail: React.FC = () => {
  const { plotId } = useParams<{ plotId: string }>();
  const { language, t } = useLanguage();
  const data = useData();
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<TabId>('overview');
  
  const plot = data.plots.find(p => p.id === plotId);
  const farm = plot && plot.farmId ? data.farms.find(f => f.id === plot.farmId) : null;
  
  const satStats = useSatelliteStats(plot?.id || '', plot?.polygon || []);
  // Все хуки должны вызываться до любого early return, иначе нарушаются rules-of-hooks.
  const { highlightedKeys } = useHighlight();

  // === Guard для агронома: видеть может только свои фермерские плоты ===
  if (plot && user?.role === 'agronomist') {
    const fid = plot.farmId;
    const allowed = !!fid && (user.assignedFarmIds?.includes(fid) ?? false);
    if (!allowed) {
      return (
        <div className="p-8 max-w-2xl mx-auto">
          <div className="rounded-2xl border border-red-500/30 bg-red-500/5 p-8 text-center">
            <AlertTriangle className="w-12 h-12 text-red-400 mx-auto mb-4" />
            <h2 className="text-xl font-bold mb-2" style={{ color: 'var(--fg-primary)' }}>
              {language === 'uz' ? 'Ruxsat yoʻq' : 'Нет доступа'}
            </h2>
            <p className="text-sm" style={{ color: 'var(--fg-muted)' }}>
              {language === 'uz'
                ? 'Bu yer sizga biriktirilgan fermerlardan birortasiga tegishli emas.'
                : 'Этот участок не принадлежит ни одному из закреплённых за вами фермеров.'}
            </p>
          </div>
        </div>
      );
    }
  }
  
  if (!plot) {
    return (
      <div className="p-8 max-w-2xl mx-auto">
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-8 text-center">
          <AlertTriangle className="w-12 h-12 text-amber-400 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-white mb-2">
            {language === 'uz' ? 'Yer topilmadi' : 'Земля не найдена'}
          </h2>
          <p className="text-sm text-slate-400 mb-1">
            {language === 'uz' 
              ? 'Bu yer oʻchirilgan yoki ID notoʻgʻri.' 
              : 'Эта земля удалена или ID некорректный.'}
          </p>
          <p className="text-xs text-slate-500 font-mono">{plotId}</p>
        </div>
      </div>
    );
  }
  
  const plotName = language === 'uz' ? plot.name_uz : plot.name_ru;
  const ownerLabel = farm ? farm.ownerName : (language === 'uz' ? 'Egasi belgilanmagan' : 'Без владельца');
  
  const effectiveNDVI = satStats.stats?.ndvi ?? plot.satellite?.ndvi ?? 0;
  const effectiveStatus = satStats.stats || plot.satellite ? calcRealStatus(effectiveNDVI) : 'warning';
  
  // Подсветка табов: какие табы содержат недавно обновлённые поля
  const plotPrefix = `plot.${plot.id}.`;
  const hasSensorUpdate = Array.from(highlightedKeys).some(k => k.startsWith(plotPrefix + 'sensors.'));
  const hasAiUpdate = Array.from(highlightedKeys).some(k => k.startsWith(plotPrefix + 'ai.'));
  const tabHasUpdate: Record<TabId, boolean> = {
    overview: hasAiUpdate,
    analytics: hasSensorUpdate || hasAiUpdate,
    sensors: hasSensorUpdate,
    history: false,
    activity: false,
  };
  
  // === Объединённые табы (Overview включает Спутник) ===
  const tabs: Array<{ id: TabId; label: string; icon: React.ComponentType<{ className?: string }>; badge?: boolean }> = [
    { id: 'overview', label: t('plot.tabOverview'), icon: Eye },
    { id: 'analytics', label: language === 'uz' ? 'Aqlli tahlil' : 'Умная аналитика', icon: Brain, badge: true },
    { id: 'sensors', label: t('plot.tabSensors'), icon: Activity },
    { id: 'history', label: t('plot.tabHistory'), icon: History },
    { id: 'activity', label: t('plot.tabActivity'), icon: BookOpen },
  ];
  
  return (
    <motion.div
      className="p-8 space-y-6"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-3xl font-bold text-white tracking-tight neon-text-primary flex items-center gap-3">
            <Leaf className="text-emerald-400" /> {plotName}
          </h2>
          <div className="flex items-center gap-4 mt-3 text-sm text-slate-400 flex-wrap">
            <span><strong className="text-slate-300">{t('plot.crop')}:</strong> {t(`crop.${plot.crop}` as any)}</span>
            <span><strong className="text-slate-300">{t('plot.area')}:</strong> {plot.area_ha} {t('common.hectares')}</span>
            <span>
              <strong className="text-slate-300">{t('plot.owner')}:</strong>{' '}
              {farm 
                ? ownerLabel 
                : <span className="text-amber-300/80">{ownerLabel}</span>}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <DataSourceBadge stats={satStats} />
          <Badge 
            variant={effectiveStatus === 'optimal' ? 'success' : effectiveStatus === 'warning' ? 'warning' : 'danger'}
            className="px-4 py-2 text-sm"
          >
            {t(`status.${effectiveStatus}` as any)}
          </Badge>
        </div>
      </div>

      {/* Станция: статус + последние данные */}
      {(() => {
        const st = data.getStationForPlot(plot.id);
        if (!st) return null;
        const fmt = (s: string | null) => fmtDateTimeLocal(s);
        return (
          <div className={`flex items-center gap-3 px-4 py-2.5 rounded-xl border text-sm flex-wrap ${st.online ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-slate-700/20 border-slate-600/40'}`}>
            {st.online ? <Wifi className="w-4 h-4 text-emerald-400" /> : <WifiOff className="w-4 h-4 text-slate-400" />}
            <span className={st.online ? 'text-emerald-300 font-medium' : 'text-slate-300 font-medium'}>
              {st.name || st.station_uid} — {st.online ? (language === 'uz' ? 'ishlamoqda' : 'в работе') : (language === 'uz' ? 'oʻchiq' : 'выключена')}
            </span>
            <span className="text-slate-400 text-xs">
              {(st.online ? (language === 'uz' ? 'oxirgi aloqa' : 'последняя связь') : (language === 'uz' ? 'oxirgi maʼlumot' : 'последние данные'))}: {fmt(st.last_seen)}
            </span>
            {!st.online && (
              <span className="text-amber-400/80 text-xs">
                ({language === 'uz' ? 'oxirgi maʼlumotlar koʻrsatilmoqda' : 'показаны последние данные'})
              </span>
            )}
          </div>
        );
      })()}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-700/50">
        {tabs.map(tab => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-5 py-3 rounded-t-lg font-medium text-sm transition-all border-b-2 ${
                activeTab === tab.id
                  ? 'text-emerald-400 border-emerald-400 bg-emerald-500/5'
                  : 'text-slate-400 border-transparent hover:text-slate-200 hover:bg-slate-800/30'
              }`}
            >
              <Icon className="w-4 h-4" />
              {tab.label}
              {tab.badge && (
                <span className="ml-1 text-[9px] font-bold bg-gradient-to-r from-emerald-500 to-blue-500 text-white px-1.5 py-0.5 rounded uppercase tracking-wider">
                  AI
                </span>
              )}
              {tabHasUpdate[tab.id] && (
                <span className="ml-1 inline-flex w-2 h-2 rounded-full bg-emerald-400 animate-pulse" 
                      title={language === 'uz' ? 'Yangilandi' : 'Обновлено'} />
              )}
            </button>
          );
        })}
      </div>
      
      {/* Tab Content */}
      {activeTab === 'overview' && <OverviewTab plot={plot} satStats={satStats} />}
      {activeTab === 'analytics' && (
        <div className="space-y-6">
          <AgroAISummary
            plots={[plot]}
            scope="plot"
            scopeId={plot.id}
            scopeName={language === 'uz' ? plot.name_uz : plot.name_ru}
          />
          <AgronomistAdvicePanel plotId={plot.id} farmId={plot.farmId} />
          <AgroAnalyticsPanel plot={plot} />
        </div>
      )}
      {activeTab === 'sensors' && <SensorsTab plot={plot} />}
      {activeTab === 'history' && <HistoryTab plot={plot} />}
      {activeTab === 'activity' && <ActivityTab plot={plot} />}
    </motion.div>
  );
};

// =====================================
// LIGHTBOX MODAL — full-screen view of any map
// =====================================
interface LightboxProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

const Lightbox: React.FC<LightboxProps> = ({ open, onClose, title, subtitle, children }) => {
  const { t } = useLanguage();
  
  // Закрытие по Escape
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);
  
  // ВАЖНО: рендерим через Portal в document.body, чтобы выйти из stacking
  // context родителя (motion.div в PlotDetail создаёт will-change: transform,
  // что превращает его в containing block для position: fixed потомков).
  // Без Portal модалка позиционируется относительно motion.div, а сайдбар
  // (z-50, fixed на body) оказывается «над» модалкой.
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div 
          className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 sm:p-8"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            className="relative w-full h-full max-w-[1600px] max-h-[95vh] border border-slate-700/60 rounded-2xl overflow-hidden flex flex-col shadow-2xl"
            style={{ background: 'var(--bg-app-2)' }}
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={e => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-700/50 flex items-center justify-between flex-wrap gap-2">
              <div>
                <h3 className="text-xl font-bold text-white">{title}</h3>
                {subtitle && <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>}
              </div>
              <button
                onClick={onClose}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-800/60 hover:bg-slate-700/80 border border-slate-700/60 text-slate-300 text-sm transition-all"
              >
                <X className="w-4 h-4" />
                {t('plot.exitFullscreen')}
              </button>
            </div>
            <div className="flex-1 min-h-0 relative bg-slate-950/40">
              {children}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};

// =====================================
// INDEX KNOWLEDGE BASE — описание + цветовая шкала каждого спутникового индекса
// =====================================
interface ScaleStop {
  range: string;             // "0.5 — 0.7"
  color: string;             // CSS color (для образца)
  label_uz: string;
  label_ru: string;
  meaning_uz: string;        // что это значит для агронома
  meaning_ru: string;
}

interface IndexInfo {
  fullName_uz: string;
  fullName_ru: string;
  short_uz: string;          // короткое описание (1 строка)
  short_ru: string;
  long_uz: string;           // развёрнутое описание (2-3 предложения)
  long_ru: string;
  formula: string;           // математика индекса
  range: string;             // допустимый диапазон значений
  scale: ScaleStop[];        // цветовая шкала + интерпретация
}

const INDEX_INFO: Record<IndexType, IndexInfo> = {
  NDVI: {
    fullName_uz: 'NDVI — Normallashtirilgan vegetatsiya indeksi',
    fullName_ru: 'NDVI — Нормализованный вегетационный индекс',
    short_uz: 'Oʻsimlik salomatligi va biomassasi',
    short_ru: 'Здоровье и биомасса растений',
    long_uz: 'Yaproqdagi xlorofill miqdorini oʻlchaydi. Yashil tuproq qancha koʻp boʻlsa, qiymat shuncha yuqori. Bu — agronomiyada eng asosiy spektral indeks.',
    long_ru: 'Измеряет содержание хлорофилла в листьях. Чем больше зелёной растительной массы, тем выше значение. Это базовый индекс в спутниковой агрономии.',
    formula: '(NIR − RED) / (NIR + RED)',
    range: '−1 ... +1',
    scale: [
      { range: '< 0.1',    color: '#99320d', label_uz: 'Yalangoch yer / suv', label_ru: 'Голая земля / вода',
        meaning_uz: 'Yer ekilmagan yoki oʻsimlik yoʻq', meaning_ru: 'Поле не засеяно или растительности нет' },
      { range: '0.1 — 0.3', color: '#f29933', label_uz: 'Zaif oʻsimlik',     label_ru: 'Слабая растительность',
        meaning_uz: 'Stress, yetishmovchilik yoki yangi ekilgan', meaning_ru: 'Стресс, дефицит или только что посеяно' },
      { range: '0.3 — 0.5', color: '#f3e64d', label_uz: 'Oʻrtacha',         label_ru: 'Средняя',
        meaning_uz: 'Yosh oʻsimlik, oʻsayotgan davr', meaning_ru: 'Молодые растения, фаза роста' },
      { range: '0.5 — 0.7', color: '#80d94d', label_uz: 'Yaxshi',           label_ru: 'Хорошо',
        meaning_uz: 'Faol vegetatsiya, sogʻlom oʻsimlik', meaning_ru: 'Активная вегетация, здоровое растение' },
      { range: '> 0.7',    color: '#1a9933', label_uz: 'Aʼlo',              label_ru: 'Отлично',
        meaning_uz: 'Maksimal biomassa, pik oʻsish', meaning_ru: 'Максимальная биомасса, пик роста' },
    ],
  },
  NDMI: {
    fullName_uz: 'NDMI — Normallashtirilgan namlik indeksi',
    fullName_ru: 'NDMI — Нормализованный индекс влажности',
    short_uz: 'Oʻsimlik va tuproqdagi suv',
    short_ru: 'Влажность растений и почвы',
    long_uz: 'Oʻsimlik va tuproqdagi suv miqdorini baholaydi. NDVIʼdan farqli oʻlaroq, qisqa toʻlqinli infraqizilni qoʻllaydi va sugʻorish kerakligini koʻrsatadi.',
    long_ru: 'Оценивает количество воды в растениях и поверхностном слое почвы. В отличие от NDVI использует коротковолновый ИК и помогает решить, нужен ли полив.',
    formula: '(NIR − SWIR) / (NIR + SWIR)',
    range: '−1 ... +1',
    scale: [
      { range: '< −0.2',   color: '#cc6619', label_uz: 'Juda quruq',        label_ru: 'Очень сухо',
        meaning_uz: 'Suv tanqisligi, zudlik bilan sugʻorish', meaning_ru: 'Дефицит воды, нужен срочный полив' },
      { range: '−0.2 … 0', color: '#f2b34d', label_uz: 'Quruq',             label_ru: 'Сухо',
        meaning_uz: 'Stress boshlanyapti, sugʻorishni rejalashtiring', meaning_ru: 'Начинается стресс, спланируйте полив' },
      { range: '0 — 0.2',  color: '#80b3e6', label_uz: 'Yetarli',           label_ru: 'Достаточно',
        meaning_uz: 'Normal namlik, sugʻorish kerak emas', meaning_ru: 'Нормальная влажность, полив не нужен' },
      { range: '> 0.2',    color: '#1a66cc', label_uz: 'Yuqori namlik',     label_ru: 'Высокая влажность',
        meaning_uz: 'Toʻyingan tuproq, oʻsimliklar yaxshi taʼminlangan', meaning_ru: 'Насыщенная почва, растения обеспечены' },
    ],
  },
  EVI: {
    fullName_uz: 'EVI — Yaxshilangan vegetatsiya indeksi',
    fullName_ru: 'EVI — Усиленный (улучшенный) вегетационный индекс',
    short_uz: 'NDVIʼning yaxshilangan versiyasi',
    short_ru: 'Улучшенная версия NDVI',
    long_uz: 'NDVIʼga oʻxshash, lekin koʻk band qoʻshilgan: atmosfera buzilishlari va tuproq fonidan zararli taʼsirni kamaytiradi. Quyuq yashil oʻrmonlar va qalin oʻsimliklar uchun aniqroq.',
    long_ru: 'Похож на NDVI, но добавлен синий канал — снижает влияние атмосферы и фона почвы. Точнее работает на густой растительности, где NDVI «насыщается».',
    formula: '2.5 × (NIR − RED) / (NIR + 6×RED − 7.5×BLUE + 1)',
    range: '−1 ... +1',
    scale: [
      { range: '< 0.2',   color: '#ff3333', label_uz: 'Past', label_ru: 'Низкий',
        meaning_uz: 'Kam vegetatsiya yoki stress', meaning_ru: 'Слабая вегетация или стресс' },
      { range: '0.2 — 0.4', color: '#ffaa33', label_uz: 'Oʻrtacha', label_ru: 'Средний',
        meaning_uz: 'Yosh ekin, oʻsayotgan', meaning_ru: 'Молодые посевы, фаза роста' },
      { range: '> 0.4',   color: '#33cc33', label_uz: 'Yuqori', label_ru: 'Высокий',
        meaning_uz: 'Sogʻlom va zich oʻsimlik', meaning_ru: 'Здоровая и густая растительность' },
    ],
  },
  TRUE_COLOR: {
    fullName_uz: 'True Color — Haqiqiy rang',
    fullName_ru: 'True Color — Натуральный цвет',
    short_uz: 'Inson koʻzi koʻradigan tasvir',
    short_ru: 'Изображение как видит человеческий глаз',
    long_uz: 'Sentinel-2 koʻrish diapazonidagi (RGB) toʻgʻridan-toʻgʻri snimkasi. Bulutlar, soya, suv havzalari, ekin maydonlari koʻrinishini tekshirish uchun foydalaniladi.',
    long_ru: 'Прямой снимок Sentinel-2 в видимом диапазоне (RGB). Используется для визуальной проверки облачности, теней, водоёмов и общей картины полей.',
    formula: 'B04 (Red) + B03 (Green) + B02 (Blue)',
    range: '0 ... 255 (RGB)',
    scale: [
      { range: '🟢', color: '#10b981', label_uz: 'Yashil', label_ru: 'Зелёный',
        meaning_uz: 'Sogʻlom oʻsimlik', meaning_ru: 'Здоровая растительность' },
      { range: '🟡', color: '#fbbf24', label_uz: 'Sariq / jigarrang', label_ru: 'Жёлтый / коричневый',
        meaning_uz: 'Quruq tuproq, oʻrim-yigʻim yoki haydalgan dala', meaning_ru: 'Сухая почва, убранное или вспаханное поле' },
      { range: '⚪', color: '#f8fafc', label_uz: 'Oq', label_ru: 'Белый',
        meaning_uz: 'Bulut yoki qor', meaning_ru: 'Облака или снег' },
      { range: '🔵', color: '#3b82f6', label_uz: 'Koʻk', label_ru: 'Синий',
        meaning_uz: 'Suv havzasi yoki sugʻorilgan dala', meaning_ru: 'Водоём или сильно увлажнённое поле' },
    ],
  },
};

// =====================================
// INDEX INFO PANEL — раскрывающийся блок с пояснениями (compact + lightbox versions)
// =====================================
const IndexInfoPanel: React.FC<{
  index: IndexType;
  variant?: 'overlay' | 'lightbox';
  onClose?: () => void;
}> = ({ index, variant = 'overlay', onClose }) => {
  const { language } = useLanguage();
  const info = INDEX_INFO[index];
  const isOverlay = variant === 'overlay';
  
  return (
    <motion.div
      className={
        isOverlay
          ? 'absolute inset-0 z-10 backdrop-blur-md bg-slate-950/92 overflow-y-auto custom-scrollbar p-4'
          : 'p-5'
      }
      initial={{ opacity: 0, y: isOverlay ? 0 : 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="min-w-0">
          <h4 className="text-sm font-bold text-white leading-tight">
            {language === 'uz' ? info.fullName_uz : info.fullName_ru}
          </h4>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {language === 'uz' ? info.short_uz : info.short_ru}
          </p>
        </div>
        {isOverlay && onClose && (
          <button
            onClick={onClose}
            className="flex-shrink-0 p-1 rounded hover:bg-slate-700/60 text-slate-400 hover:text-white"
            aria-label="close"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
      
      {/* Description */}
      <p className="text-xs text-slate-300 leading-relaxed mb-3">
        {language === 'uz' ? info.long_uz : info.long_ru}
      </p>
      
      {/* Formula + Range */}
      <div className="grid grid-cols-2 gap-2 mb-3 text-[10px]">
        <div className="bg-slate-800/50 rounded-lg p-2 border border-slate-700/40">
          <div className="text-slate-500 uppercase text-[9px] mb-0.5">{language === 'uz' ? 'Formula' : 'Формула'}</div>
          <code className="text-emerald-300 font-mono break-all">{info.formula}</code>
        </div>
        <div className="bg-slate-800/50 rounded-lg p-2 border border-slate-700/40">
          <div className="text-slate-500 uppercase text-[9px] mb-0.5">{language === 'uz' ? 'Diapazon' : 'Диапазон'}</div>
          <code className="text-blue-300 font-mono">{info.range}</code>
        </div>
      </div>
      
      {/* Color scale with meanings */}
      <div className="space-y-1.5">
        <div className="text-[10px] text-slate-500 uppercase font-semibold mb-1">
          {language === 'uz' ? 'Rang shkalasi' : 'Цветовая шкала'}
        </div>
        {info.scale.map((stop, i) => (
          <div key={i} className="flex items-center gap-2 text-[11px] bg-slate-800/30 rounded-lg p-2 border border-slate-700/30">
            <div 
              className="w-7 h-7 rounded-md flex-shrink-0 border border-white/10 shadow-inner"
              style={{ background: stop.color }}
            />
            <div className="flex-1 min-w-0">
              <div className="flex items-baseline gap-2">
                <code className="text-slate-200 font-mono font-bold text-[11px]">{stop.range}</code>
                <span className="text-slate-300 font-semibold truncate">
                  {language === 'uz' ? stop.label_uz : stop.label_ru}
                </span>
              </div>
              <p className="text-slate-500 text-[10px] leading-tight">
                {language === 'uz' ? stop.meaning_uz : stop.meaning_ru}
              </p>
            </div>
          </div>
        ))}
      </div>
    </motion.div>
  );
};

// =====================================
// SCALE BAR — колоризованная шкала с подписями диапазонов под цветами
// =====================================
const ScaleBar: React.FC<{ index: IndexType; compact?: boolean }> = ({ index, compact = false }) => {
  const { language } = useLanguage();
  const info = INDEX_INFO[index];
  if (index === 'TRUE_COLOR') return null;
  
  return (
    <div className="w-full">
      {/* Цветной бар, разделённый на сегменты по интервалам — каждый сегмент свой цвет */}
      <div className="flex h-2 rounded-full overflow-hidden border border-slate-700/40">
        {info.scale.map((stop, i) => (
          <div 
            key={i} 
            className="flex-1 first:rounded-l-full last:rounded-r-full"
            style={{ background: stop.color }}
            title={`${stop.range}: ${language === 'uz' ? stop.label_uz : stop.label_ru}`}
          />
        ))}
      </div>
      {/* Подписи под цветами (компактные) */}
      {!compact && (
        <div className="flex justify-between mt-1 text-[8.5px] text-slate-500 leading-tight gap-0.5">
          {info.scale.map((stop, i) => (
            <div 
              key={i} 
              className="flex-1 text-center truncate" 
              title={language === 'uz' ? stop.meaning_uz : stop.meaning_ru}
            >
              {language === 'uz' ? stop.label_uz : stop.label_ru}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// =====================================
// SATELLITE CARD — one index card with image + value + legend
// =====================================
interface SatelliteCardProps {
  plot: Plot;
  index: IndexType;
  satStats: UseSatelliteStatsResult;
  onExpand: () => void;
}

const SatelliteCard: React.FC<SatelliteCardProps> = ({ plot, index, satStats, onExpand }) => {
  const { language, t } = useLanguage();
  const apiReady = isApiConfigured();
  const [showInfo, setShowInfo] = useState(false);
  const { imageUrl, dataDate, loading, error, fromCache, refetch } = useSatelliteImage(
    plot.id, plot.polygon, index
  );
  
  const indexMeta: Record<IndexType, { label: string; descKey: string; color: string }> = {
    NDVI:       { label: 'NDVI',  descKey: 'plot.indexNdviDesc',      color: 'emerald' },
    NDMI:       { label: 'NDMI',  descKey: 'plot.indexNdmiDesc',      color: 'blue' },
    EVI:        { label: 'EVI',   descKey: 'plot.indexEviDesc',       color: 'amber' },
    TRUE_COLOR: { label: 'RGB',   descKey: 'plot.indexTrueColorDesc', color: 'slate' },
  };
  const meta = indexMeta[index];
  
  const meanValue: number | null = index === 'NDVI' ? (satStats.stats?.ndvi ?? plot.satellite?.ndvi ?? null)
                  : index === 'NDMI' ? (satStats.stats?.ndmi ?? plot.satellite?.ndmi ?? null)
                  : index === 'EVI'  ? (satStats.stats?.evi  ?? plot.satellite?.evi  ?? null)
                  : null;
  
  const colorClasses: Record<string, { text: string; border: string; bg: string }> = {
    emerald: { text: 'text-emerald-400', border: 'border-emerald-500/40', bg: 'bg-emerald-500/5' },
    blue:    { text: 'text-blue-400',    border: 'border-blue-500/40',    bg: 'bg-blue-500/5'    },
    amber:   { text: 'text-amber-400',   border: 'border-amber-500/40',   bg: 'bg-amber-500/5'   },
    slate:   { text: 'text-slate-300',   border: 'border-slate-500/40',   bg: 'bg-slate-500/5'   },
  };
  const cc = colorClasses[meta.color];
  
  return (
    <GlassCard className="p-0 overflow-hidden flex flex-col h-full">
      {/* Header */}
      <div className={`px-4 py-3 border-b border-slate-700/40 ${cc.bg} flex items-center justify-between gap-2 flex-wrap`}>
        <div className="flex items-center gap-2 min-w-0">
          <div className={`text-base font-bold ${cc.text}`}>{meta.label}</div>
          <div className="text-xs text-slate-400 truncate">{t(meta.descKey as any)}</div>
        </div>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          {meanValue !== null && (
            <code className={`px-2 py-0.5 rounded bg-slate-900/60 ${cc.text} font-mono text-xs font-bold`}>
              {meanValue.toFixed(2)}
            </code>
          )}
          {fromCache && (
            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-500/10 text-emerald-300 border border-emerald-500/30" title={language === 'uz' ? 'Keshdan' : 'Из кэша'}>
              <Database className="w-2.5 h-2.5" />
            </span>
          )}
          {apiReady && (
            <button
              onClick={refetch}
              disabled={loading}
              className="p-1 rounded hover:bg-slate-700/60 text-slate-400 hover:text-emerald-400 disabled:opacity-50"
              title={language === 'uz' ? 'Yangilash' : 'Обновить'}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          )}
          <button
            onClick={() => setShowInfo(s => !s)}
            className={`p-1 rounded hover:bg-slate-700/60 transition-colors ${showInfo ? 'text-emerald-400 bg-slate-700/40' : 'text-slate-400 hover:text-emerald-400'}`}
            title={language === 'uz' ? 'Maʼlumot' : 'Что это?'}
          >
            <Info className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onExpand}
            className="p-1 rounded hover:bg-slate-700/60 text-slate-400 hover:text-emerald-400"
            title={t('plot.fullscreen')}
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
      
      {/* Image area */}
      <div className="aspect-square bg-slate-950 relative flex items-center justify-center cursor-zoom-in" onClick={() => !showInfo && onExpand()}>
        {apiReady && imageUrl && !loading && !error && (
          <img 
            src={imageUrl} 
            alt={`${meta.label} satellite image`}
            className="w-full h-full object-contain"
          />
        )}
        
        {apiReady && loading && (
          <div className="text-center px-4">
            <Loader2 className={`w-8 h-8 ${cc.text} mx-auto mb-2 animate-spin`} />
            <div className="text-xs text-slate-500">
              {language === 'uz' ? 'Yuklanmoqda...' : 'Загрузка...'}
            </div>
          </div>
        )}
        
        {apiReady && error && !loading && (
          <div className="text-center px-4">
            <AlertTriangle className="w-8 h-8 text-red-400 mx-auto mb-2" />
            <div className="text-[10px] text-red-300 font-mono break-all max-h-20 overflow-auto">
              {error}
            </div>
            <button
              onClick={(e) => { e.stopPropagation(); refetch(); }}
              className="mt-2 px-2 py-1 text-[10px] bg-red-500/20 hover:bg-red-500/30 text-red-300 rounded border border-red-500/30"
            >
              {language === 'uz' ? 'Qayta urinish' : 'Повторить'}
            </button>
          </div>
        )}
        
        {!apiReady && (
          <DemoSatPlaceholder index={index} value={meanValue ?? 0} />
        )}
        
        {/* date overlay */}
        {dataDate && !showInfo && (
          <div className="absolute top-2 right-2 backdrop-blur-md bg-slate-900/70 px-2 py-0.5 rounded text-[9px] text-slate-300 font-mono">
            {dataDate}
          </div>
        )}
        
        {/* Info overlay (covers image when "i" toggled) */}
        <AnimatePresence>
          {showInfo && (
            <IndexInfoPanel
              index={index}
              variant="overlay"
              onClose={() => setShowInfo(false)}
            />
          )}
        </AnimatePresence>
      </div>
      
      {/* Color scale with per-segment labels */}
      {index !== 'TRUE_COLOR' && (
        <div className="px-3 py-2 border-t border-slate-700/40">
          <ScaleBar index={index} />
        </div>
      )}
      {index === 'TRUE_COLOR' && (
        <div className="px-3 py-2 border-t border-slate-700/40 text-[10px] text-slate-500 text-center">
          {language === 'uz' ? 'RGB — vizual tekshirish (bulutlar, oʻrim, suv)' : 'RGB — визуальный осмотр (облачность, уборка, вода)'}
        </div>
      )}
    </GlassCard>
  );
};

// === Demo placeholder when API not configured ===
const DemoSatPlaceholder: React.FC<{ index: IndexType; value: number }> = ({ index, value }) => (
  <div className="absolute inset-0 flex items-center justify-center">
    <div className="absolute inset-0 bg-[linear-gradient(135deg,rgba(16,185,129,0.1)_0%,rgba(245,158,11,0.1)_50%,rgba(239,68,68,0.1)_100%)]"></div>
    <div className="absolute inset-0 bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:30px_30px]"></div>
    <div className="relative z-10 text-center backdrop-blur-md bg-slate-900/70 px-5 py-3 rounded-xl border border-slate-700/50">
      <Satellite className="w-6 h-6 text-emerald-400 mx-auto mb-1" />
      <div className="text-xs font-bold text-white">{index}</div>
      <div className="text-lg font-bold text-emerald-400">{value.toFixed(2)}</div>
    </div>
  </div>
);

// =====================================
// OVERVIEW TAB — Hybrid map + 4 satellite indexes + sidebar + recommendations
// =====================================
const OverviewTab: React.FC<{ plot: Plot; satStats: UseSatelliteStatsResult }> = ({ plot, satStats }) => {
  const { language, t } = useLanguage();
  const { theme } = useTheme();
  const { isHighlighted } = useHighlight();
  const hl = (field: string) => isHighlighted(`plot.${plot.id}.${field}`);
  // Используем тот же расчёт что и в Smart Analytics — чтобы значения везде совпадали
  const analytics = useAgroAnalytics(plot);
  const isLight = theme === 'light';
  const chartTooltipStyle = {
    background: isLight ? '#ffffff' : '#0F172A',
    border: `1px solid ${isLight ? '#E2E8F0' : '#334155'}`,
    borderRadius: '8px',
    color: isLight ? '#1E293B' : '#F8FAFC',
  };
  const chartAxisColor = isLight ? '#64748B' : '#94A3B8';
  const chartGridColor = isLight ? 'rgba(148,163,184,0.3)' : 'rgba(51,65,85,0.5)';
  const apiReady = isApiConfigured();
  
  // Lightbox state — null means closed; otherwise hold the active map id
  const [lightbox, setLightbox] = useState<null | { kind: 'hybrid' } | { kind: 'sat'; index: IndexType }>(null);
  
  const realNDVI = satStats.stats?.ndvi ?? plot.satellite?.ndvi ?? null;
  const realNDMI = satStats.stats?.ndmi ?? plot.satellite?.ndmi ?? null;
  const realStatus: 'optimal' | 'warning' | 'critical' = realNDVI != null
    ? calcRealStatus(realNDVI)
    : 'warning';
  // Прогноз урожайности: реально из NDVI или из target (план фермера) или null
  const realYieldCentners: number | null = realNDVI != null
    ? calcRealYieldForecast(realNDVI, plot.crop, plot.target_yield_centners_per_ha)
    : (plot.target_yield_centners_per_ha ?? null);
  const totalForecastTons = realYieldCentners != null
    ? (realYieldCentners * plot.area_ha) / 10
    : null;
  const waterStress = realNDMI != null ? calcWaterStress(realNDMI) : null;
  
  const polygons: MapPolygon[] = [{
    id: plot.id,
    name: language === 'uz' ? plot.name_uz : plot.name_ru,
    coordinates: plot.polygon,
    status: realStatus,
  }];
  
  const irrigationAdvice = (() => {
    if (realNDMI == null) {
      return language === 'uz'
        ? 'Maʼlumot yetarli emas. Sun\'iy yo\'ldosh maʼlumotlarini yuklang yoki sensorlarni ulang.'
        : 'Недостаточно данных. Загрузите спутниковые показатели или подключите датчики.';
    }
    if (waterStress === 'high') {
      return language === 'uz' 
        ? `NDMI=${realNDMI.toFixed(2)}: tuproqda namlik tanqis, zudlik bilan sugʻorish kerak.`
        : `NDMI=${realNDMI.toFixed(2)}: дефицит влаги в почве, требуется срочный полив.`;
    }
    if (waterStress === 'moderate') {
      return language === 'uz' 
        ? `NDMI=${realNDMI.toFixed(2)}: oʻrtacha namlik, 2-3 kunda sugʻorishni rejalashtiring.`
        : `NDMI=${realNDMI.toFixed(2)}: умеренная влажность, спланируйте полив через 2-3 дня.`;
    }
    return language === 'uz' 
      ? `NDMI=${realNDMI.toFixed(2)}: namlik yetarli, sugʻorish hozircha kerak emas.`
      : `NDMI=${realNDMI.toFixed(2)}: влажности достаточно, полив пока не требуется.`;
  })();
  
  const fertAdvice = (() => {
    if (realNDVI == null) {
      return language === 'uz'
        ? 'NDVI yoʻq. Tavsiya berish uchun sun\'iy yo\'ldosh maʼlumotlari kerak.'
        : 'Нет NDVI. Для рекомендации требуются спутниковые показатели.';
    }
    if (realNDVI < 0.4) {
      return language === 'uz' 
        ? 'NDVI past — tuproq oziqlantirilishi kerak (NPK 20-10-15, 100 kg/ga).'
        : 'NDVI низкий — требуется подкормка (NPK 20-10-15, 100 кг/га).';
    }
    if (realNDVI < 0.6) {
      return language === 'uz' 
        ? 'NDVI oʻrtacha — qoʻshimcha azot (60 kg/ga) tavsiya etiladi.'
        : 'NDVI средний — рекомендуется доп. азот (60 кг/га).';
    }
    return language === 'uz' 
      ? 'NDVI yuqori — qoʻshimcha oʻgʻit hozircha kerak emas.'
      : 'NDVI высокий — дополнительные удобрения пока не требуются.';
  })();
  
  const allIndexes: IndexType[] = ['NDVI', 'NDMI', 'EVI', 'TRUE_COLOR'];
  
  return (
    <motion.div 
      className="space-y-6"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
    >
      {/* === API STATUS === */}
      {!apiReady && (
        <GlassCard className="border-amber-500/40 bg-amber-500/5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
            <div>
              <h4 className="text-amber-300 font-semibold mb-1">
                {language === 'uz' ? 'Demo rejim' : 'Демо режим'}
              </h4>
              <p className="text-sm text-slate-300">{t('plot.satNoKey')}</p>
            </div>
          </div>
        </GlassCard>
      )}
      
      {apiReady && (
        <GlassCard className="border-emerald-500/40 bg-emerald-500/5 py-3">
          <div className="flex items-center gap-3 text-sm flex-wrap">
            <div className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse flex-shrink-0"></div>
            <span className="text-emerald-300 font-medium">
              {language === 'uz' ? 'Sentinel Hub API faol' : 'Sentinel Hub API активен'}
            </span>
            <span className="text-slate-500">•</span>
            <span className="text-slate-400 text-xs">Sentinel-2 L2A • 10m/px</span>
            
            {satStats.stats && (
              <>
                <span className="text-slate-500 ml-auto">•</span>
                <code className="px-2 py-0.5 rounded bg-slate-900/50 text-emerald-300 font-mono text-xs">NDVI {satStats.stats.ndvi.toFixed(2)}</code>
                <code className="px-2 py-0.5 rounded bg-slate-900/50 text-blue-300 font-mono text-xs">NDMI {satStats.stats.ndmi.toFixed(2)}</code>
                <code className="px-2 py-0.5 rounded bg-slate-900/50 text-amber-300 font-mono text-xs">EVI {satStats.stats.evi.toFixed(2)}</code>
                <button 
                  onClick={() => satStats.refetch()}
                  disabled={satStats.loading}
                  className="ml-1 p-1 rounded hover:bg-slate-700/50 text-slate-400 hover:text-emerald-400 disabled:opacity-50"
                  title={language === 'uz' ? 'Statistikani yangilash' : 'Обновить статистику'}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${satStats.loading ? 'animate-spin' : ''}`} />
                </button>
              </>
            )}
            
            {satStats.error && (
              <>
                <span className="text-slate-500 ml-auto">•</span>
                <AlertTriangle className="w-3.5 h-3.5 text-red-400" />
                <span className="text-red-300 text-xs">{t('plot.statsError')}</span>
              </>
            )}
          </div>
        </GlassCard>
      )}
      
      {/* === ROW 1: HYBRID MAP (2/3) + HEALTH SIDEBAR (1/3) === */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Hybrid map */}
        <div className="xl:col-span-2">
          <GlassCard className="p-0 overflow-hidden h-full flex flex-col">
            <div className="px-4 py-3 border-b border-slate-700/50 flex items-center justify-between flex-wrap gap-2">
              <h3 className="text-base font-semibold text-white flex items-center gap-2">
                <MapPin className="text-emerald-400 w-5 h-5" /> 
                {t('plot.mapHybrid')}
              </h3>
              <div className="flex items-center gap-3">
                <span className="text-xs text-slate-400 font-mono hidden sm:inline">
                  {plot.centerCoordinates[0].toFixed(4)}, {plot.centerCoordinates[1].toFixed(4)}
                </span>
                <button
                  onClick={() => setLightbox({ kind: 'hybrid' })}
                  className="p-1.5 rounded-lg hover:bg-slate-700/60 text-slate-400 hover:text-emerald-400 transition-all"
                  title={t('plot.fullscreen')}
                >
                  <Maximize2 className="w-4 h-4" />
                </button>
              </div>
            </div>
            <LeafletMap 
              center={plot.centerCoordinates}
              zoom={15}
              polygons={polygons}
              height="480px"
              fitBounds={true}
            />
          </GlassCard>
        </div>
        
        {/* Health Score sidebar */}
        <div className="space-y-4">
          <GlassCard>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-semibold text-white flex items-center gap-2">
                <Sparkles className="text-amber-400 w-5 h-5" /> {t('plot.healthScore')}
              </h3>
              <DataSourceBadge stats={satStats} />
            </div>
            
            <div className="text-center">
              {realNDVI != null ? (
                <>
                  <div className={`text-5xl font-bold mb-1 ${
                    realNDVI >= 0.6 ? 'text-emerald-400 neon-text-primary'
                    : realNDVI >= 0.4 ? 'text-amber-400 neon-text-warning'
                    : 'text-red-400 neon-text-danger'
                  }`}>
                    {(realNDVI * 100).toFixed(0)}
                  </div>
                  <div className="text-xs text-slate-400">
                    NDVI <span className="font-mono font-bold">{realNDVI.toFixed(3)}</span>
                  </div>
                </>
              ) : (
                <>
                  <div className="text-5xl font-bold mb-1 text-slate-500">—</div>
                  <div className="text-xs text-slate-500">
                    {language === 'uz' ? 'NDVI yoʻq' : 'Нет NDVI'}
                  </div>
                </>
              )}
              {satStats.stats?.date && (
                <div className="mt-2 text-[10px] text-slate-600 font-mono">
                  {t('plot.satImageDate')}: {satStats.stats.date}
                </div>
              )}
            </div>
            
            {satStats.stats && realNDMI != null && (
              <div className="grid grid-cols-2 gap-2 mt-4 pt-4 border-t border-slate-700/30">
                <div className="text-center bg-slate-800/40 rounded-lg p-2">
                  <div className="text-[10px] text-slate-500">NDMI</div>
                  <div className={`text-sm font-bold ${realNDMI > 0.3 ? 'text-blue-400' : realNDMI > 0 ? 'text-amber-400' : 'text-red-400'}`}>
                    {realNDMI.toFixed(2)}
                  </div>
                </div>
                <div className="text-center bg-slate-800/40 rounded-lg p-2">
                  <div className="text-[10px] text-slate-500">EVI</div>
                  <div className={`text-sm font-bold ${(satStats.stats.evi) > 0.4 ? 'text-emerald-400' : 'text-amber-400'}`}>
                    {satStats.stats.evi.toFixed(2)}
                  </div>
                </div>
              </div>
            )}
            
            {satStats.error && (
              <div className="mt-3 px-3 py-2 bg-red-500/10 border border-red-500/30 rounded-lg text-[10px] text-red-300 break-all">
                {satStats.error}
              </div>
            )}
          </GlassCard>
          
          {/* Quick stats: forecast + plan */}
          <div className="grid grid-cols-2 gap-2">
            <StatCard 
              title={language === 'uz' ? 'Prognoz (s/ga)' : 'Прогноз (ц/га)'}
              value={realYieldCentners != null ? realYieldCentners.toFixed(0) : '—'}
              icon={TrendingUp}
              color={realNDVI != null ? (realNDVI > 0.6 ? 'primary' : realNDVI > 0.4 ? 'warning' : 'danger') : 'info'}
            />
            <StatCard 
              title={language === 'uz' ? 'Reja (s/ga)' : 'План (ц/га)'}
              value={plot.target_yield_centners_per_ha != null ? String(plot.target_yield_centners_per_ha) : '—'}
              icon={Leaf}
              color="info"
            />
          </div>
          {/* Total forecast in tons */}
          {totalForecastTons != null && (
            <div className="text-xs text-slate-400 text-center">
              {language === 'uz' ? 'Jami prognoz:' : 'Всего прогноз:'} <strong className="text-white">{totalForecastTons.toFixed(1)} {language === 'uz' ? 'tonna' : 'тонн'}</strong>
            </div>
          )}
          
          {/* Risks compact — derived from generateAlertsForPlot */}
          {(() => {
            const plotAlerts = generateAlertsForPlot(plot, derivePlotMetrics(plot));
            if (plotAlerts.length === 0) return null;
            return (
              <div className="space-y-2">
                {plotAlerts.slice(0, 3).map(a => (
                  <div key={a.id} className={cn(
                    'flex items-center gap-2 p-2 rounded-lg border',
                    a.level === 'critical' ? 'bg-red-500/10 border-red-500/30' : 'bg-amber-500/10 border-amber-500/30',
                  )}>
                    <AlertTriangle className={cn('w-4 h-4 flex-shrink-0', a.level === 'critical' ? 'text-red-400' : 'text-amber-400')} />
                    <span className={cn('text-xs', a.level === 'critical' ? 'text-red-300' : 'text-amber-300')}>
                      {language === 'uz' ? a.message_uz : a.message_ru}
                    </span>
                  </div>
                ))}
              </div>
            );
          })()}
        </div>
      </div>
      
      {/* === ROW 2: 4 SATELLITE MAPS — comparison grid === */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-base font-semibold text-white flex items-center gap-2">
            <Satellite className="text-emerald-400 w-5 h-5" />
            {t('plot.mapsCompare')}
          </h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {allIndexes.map(idx => (
            <SatelliteCard 
              key={idx}
              plot={plot}
              index={idx}
              satStats={satStats}
              onExpand={() => setLightbox({ kind: 'sat', index: idx })}
            />
          ))}
        </div>
      </div>
      
      {/* === ROW 3: AI Recommendations + NDVI history === */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <GlassCard>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <Sparkles className="text-emerald-400 w-5 h-5" /> {t('plot.aiRecommendation')}
            </h3>
            <DataSourceBadge stats={satStats} />
          </div>
          
          <div className="space-y-3">
            <div className="p-3 bg-blue-500/10 border border-blue-500/30 rounded-lg">
              <div className="flex items-center gap-2 mb-2">
                <Droplets className="w-4 h-4 text-blue-400" />
                <span className="text-xs font-semibold text-blue-300 uppercase">
                  {language === 'uz' ? 'Sugʻorish' : 'Полив'}
                </span>
              </div>
              <p className="text-sm text-slate-300">{irrigationAdvice}</p>
            </div>
            
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-lg">
              <div className="flex items-center gap-2 mb-2">
                <Sprout className="w-4 h-4 text-emerald-400" />
                <span className="text-xs font-semibold text-emerald-300 uppercase">
                  {language === 'uz' ? 'Oʻgʻit' : 'Удобрения'}
                </span>
              </div>
              <p className="text-sm text-slate-300">{fertAdvice}</p>
            </div>
            
            <div className="p-3 bg-slate-800/50 rounded-lg border border-slate-700/30 grid grid-cols-2 gap-2 text-center">
              <div className={cn('rounded-md p-1', hl('ai.water_reserve_days') && 'animate-pulse-highlight')}>
                <div className="text-xs text-slate-500">{language === 'uz' ? 'Suv zaxirasi' : 'Запас воды'}</div>
                <div className="text-lg font-bold text-white">
                  {analytics.irrigation?.daysRemaining != null ? `${analytics.irrigation.daysRemaining} ${t('common.days')}` : '—'}
                </div>
                {analytics.hasRealWeather && analytics.irrigation && (
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    ET₀ {analytics.irrigation.recommendedM3PerHa > 0 ? `≈ ${analytics.irrigation.recommendedM3PerHa} m³/ga` : 'OK'}
                  </div>
                )}
              </div>
              <div className={cn('rounded-md p-1', hl('ai.carbon_credits_earned') && 'animate-pulse-highlight')}>
                <div className="text-xs text-slate-500">{language === 'uz' ? 'Karbon kreditlari' : 'Карбон-кредиты'}</div>
                <div className="text-lg font-bold text-emerald-400">
                  {analytics.carbon ? analytics.carbon.credits_tCO2 : '—'}
                </div>
                {analytics.carbon && (
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    {language === 'uz' ? 'tCO₂' : 'тCO₂'} • ${analytics.carbon.estimatedValueUSD}
                  </div>
                )}
              </div>
            </div>
          </div>
        </GlassCard>
        
        <GlassCard>
          <h3 className="text-base font-semibold text-white mb-4">
            {language === 'uz' ? 'NDVI dinamikasi' : 'Динамика NDVI'}
          </h3>
          {(() => {
            const ndviSeries = (plot.sensorsHistory ?? [])
              .filter(s => s.satellite?.ndvi != null)
              .map(s => ({ date: s.date.slice(5, 10), value: s.satellite!.ndvi! }));
            if (ndviSeries.length < 2) {
              return (
                <div className="flex flex-col items-center justify-center h-[280px] text-center">
                  <Satellite className="w-10 h-10 text-slate-600 mb-2" />
                  <p className="text-sm text-slate-400">
                    {language === 'uz' ? 'Tarix yetarli emas' : 'Недостаточно истории'}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {language === 'uz'
                      ? 'Snapshotlar 3 marta/kun yigʻiladi'
                      : 'Snapshot собирается 3 раза/день'}
                  </p>
                </div>
              );
            }
            return (
              <ResponsiveContainer width="100%" height={280}>
                <AreaChart data={ndviSeries}>
                  <defs>
                    <linearGradient id="ndviTrend" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.7}/>
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
                  <XAxis dataKey="date" stroke={chartAxisColor} tick={{ fontSize: 10 }} />
                  <YAxis stroke={chartAxisColor} domain={[0, 1]} tick={{ fontSize: 11 }} />
                  <Tooltip contentStyle={chartTooltipStyle} labelStyle={{ color: chartAxisColor }} />
                  <Area type="monotone" dataKey="value" stroke="#10B981" strokeWidth={2} fill="url(#ndviTrend)" />
                </AreaChart>
              </ResponsiveContainer>
            );
          })()}
        </GlassCard>
      </div>
      
      {/* === WEATHER FORECAST — Open-Meteo для конкретного поля === */}
      <WeatherWidget 
        lat={plot.centerCoordinates[1]}
        lon={plot.centerCoordinates[0]}
        locationLabel={language === 'uz' ? plot.name_uz : plot.name_ru}
        expanded
      />
      
      {/* === LIGHTBOX === */}
      <Lightbox
        open={lightbox?.kind === 'hybrid'}
        onClose={() => setLightbox(null)}
        title={t('plot.mapHybrid')}
        subtitle={`${plot.centerCoordinates[0].toFixed(4)}, ${plot.centerCoordinates[1].toFixed(4)}`}
      >
        <LeafletMap 
          center={plot.centerCoordinates}
          zoom={15}
          polygons={polygons}
          height="100%"
          fitBounds={true}
        />
      </Lightbox>
      
      {lightbox?.kind === 'sat' && (
        <SatelliteLightbox
          plot={plot}
          index={lightbox.index}
          satStats={satStats}
          onClose={() => setLightbox(null)}
        />
      )}
    </motion.div>
  );
};

// =====================================
// SATELLITE LIGHTBOX — full-size view of a single satellite index
// =====================================
const SatelliteLightbox: React.FC<{
  plot: Plot;
  index: IndexType;
  satStats: UseSatelliteStatsResult;
  onClose: () => void;
}> = ({ plot, index, satStats, onClose }) => {
  const { language, t } = useLanguage();
  const apiReady = isApiConfigured();
  const { imageUrl, dataDate, loading, error, refetch } = useSatelliteImage(plot.id, plot.polygon, index);
  
  const meanValue: number | null = index === 'NDVI' ? (satStats.stats?.ndvi ?? plot.satellite?.ndvi ?? null)
                  : index === 'NDMI' ? (satStats.stats?.ndmi ?? plot.satellite?.ndmi ?? null)
                  : index === 'EVI'  ? (satStats.stats?.evi  ?? plot.satellite?.evi  ?? null)
                  : null;
  
  const indexLabel = index === 'TRUE_COLOR' ? t('plot.satTrueColor')
                   : index === 'NDVI' ? t('plot.satNDVI')
                   : index === 'NDMI' ? t('plot.satNDMI')
                   : t('plot.satEVI');
  
  return (
    <Lightbox
      open={true}
      onClose={onClose}
      title={indexLabel}
      subtitle={dataDate ? `${t('plot.satImageDate')}: ${dataDate}` : undefined}
    >
      <div className="w-full h-full grid grid-cols-1 lg:grid-cols-[1fr_360px]">
        {/* === LEFT: Image === */}
        <div className="relative flex items-center justify-center bg-slate-950 min-h-0 overflow-hidden">
          {apiReady && imageUrl && !loading && !error && (
            <>
              <img 
                src={imageUrl} 
                alt={`${index} satellite image fullscreen`}
                className="max-w-full max-h-full object-contain"
              />
              {meanValue !== null && (
                <div className="absolute bottom-4 right-4 backdrop-blur-md bg-slate-900/85 px-5 py-3 rounded-xl border border-slate-700/50 shadow-2xl">
                  <div className="text-xs text-slate-400">{index}</div>
                  <div className="text-3xl font-bold text-emerald-400">{meanValue.toFixed(2)}</div>
                </div>
              )}
              <div className="absolute top-4 left-4 backdrop-blur-md bg-slate-900/80 px-3 py-1.5 rounded-lg border border-slate-700/50 text-[11px] text-slate-300 font-mono">
                © Copernicus Sentinel-2
              </div>
            </>
          )}
          
          {apiReady && loading && (
            <div className="text-center">
              <Loader2 className="w-12 h-12 text-emerald-400 mx-auto mb-3 animate-spin" />
              <div className="text-sm text-slate-400">
                {language === 'uz' ? 'Sunʼiy yoʻldosh tasviri yuklanmoqda...' : 'Загрузка снимка со спутника...'}
              </div>
            </div>
          )}
          
          {apiReady && error && !loading && (
            <div className="text-center max-w-md px-6">
              <AlertTriangle className="w-12 h-12 text-red-400 mx-auto mb-3" />
              <div className="text-sm text-red-300 font-semibold mb-2">
                {language === 'uz' ? 'Xatolik yuz berdi' : 'Произошла ошибка'}
              </div>
              <div className="text-xs text-slate-400 mb-4 font-mono break-all">{error}</div>
              <button
                onClick={refetch}
                className="px-4 py-2 bg-red-500/20 hover:bg-red-500/30 text-red-300 rounded-lg border border-red-500/30 text-sm font-medium"
              >
                {language === 'uz' ? 'Qayta urinish' : 'Попробовать снова'}
              </button>
            </div>
          )}
          
          {!apiReady && (
            <DemoSatPlaceholder index={index} value={meanValue ?? 0} />
          )}
        </div>
        
        {/* === RIGHT: Info panel (always visible in lightbox) === */}
        <aside className="border-l border-slate-700/50 bg-slate-900/60 overflow-y-auto custom-scrollbar">
          {/* Current value highlight */}
          {meanValue !== null && (() => {
            const info = INDEX_INFO[index];
            const currentStop = info.scale.find((_stop, i) => {
              if (i === info.scale.length - 1) return true;
              const next = info.scale[i + 1];
              const nextLow = parseFloat(next.range.split(/[\s—…-]/)[0]);
              return meanValue < nextLow;
            }) || info.scale[0];
            
            return (
              <div className="px-5 pt-5">
                <div 
                  className="rounded-xl p-4 border-2 mb-3"
                  style={{ borderColor: currentStop.color, background: `${currentStop.color}15` }}
                >
                  <div className="text-[10px] uppercase font-semibold text-slate-400 mb-1">
                    {language === 'uz' ? 'Joriy qiymat' : 'Текущее значение'}
                  </div>
                  <div className="flex items-baseline gap-2 mb-2">
                    <span className="text-3xl font-bold" style={{ color: currentStop.color }}>
                      {meanValue.toFixed(2)}
                    </span>
                    <span className="text-sm font-semibold text-white">
                      {language === 'uz' ? currentStop.label_uz : currentStop.label_ru}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {language === 'uz' ? currentStop.meaning_uz : currentStop.meaning_ru}
                  </p>
                </div>
              </div>
            );
          })()}
          
          <IndexInfoPanel index={index} variant="lightbox" />
        </aside>
      </div>
    </Lightbox>
  );
};

// =====================================
// SENSORS TAB
// =====================================
const SensorsTab: React.FC<{ plot: Plot }> = ({ plot }) => {
  const { language, t } = useLanguage();
  const { theme } = useTheme();
  const { isHighlighted } = useHighlight();
  const hl = (field: string) => isHighlighted(`plot.${plot.id}.${field}`);
  const isLight = theme === 'light';
  const chartTooltipStyle = {
    background: isLight ? '#ffffff' : '#0F172A',
    border: `1px solid ${isLight ? '#E2E8F0' : '#334155'}`,
    borderRadius: '8px',
    color: isLight ? '#1E293B' : '#F8FAFC',
  };
  const chartAxisColor = isLight ? '#64748B' : '#94A3B8';
  const chartGridColor = isLight ? 'rgba(148,163,184,0.3)' : 'rgba(51,65,85,0.5)';
  const s = plot.sensors;
  
  if (!s) {
    return (
      <GlassCard>
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <Activity className="w-16 h-16 text-slate-600 mb-4" />
          <h3 className="text-lg font-semibold mb-2" style={{ color: 'var(--fg-primary)' }}>
            {language === 'uz' ? 'Sensor maʼlumotlari yoʻq' : 'Нет данных датчиков'}
          </h3>
          <p className="text-sm max-w-md" style={{ color: 'var(--fg-muted)' }}>
            {language === 'uz'
              ? 'Yerga agrostansiya bogʻlang (Admin → Stansiyalar) — koʻrsatkichlar avtomatik keladi. Yoki admin panelidan qoʻlda kiriting.'
              : 'Привяжите к полю агростанцию (Админ → Станции) — показания придут автоматически. Либо введите вручную через админ-панель.'}
          </p>
        </div>
      </GlassCard>
    );
  }
  
  const npkData = [
    { name: t('plot.sensorN'), value: s.soil_npk.n, fill: '#10B981' },
    { name: t('plot.sensorP'), value: s.soil_npk.p, fill: '#F59E0B' },
    { name: t('plot.sensorK'), value: s.soil_npk.k, fill: '#3B82F6' },
  ];
  
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <GlassCard>
          <h3 className="text-lg font-semibold text-white mb-6 flex items-center gap-2">
            <Thermometer className="text-amber-400" /> {t('plot.sensorAir')}
          </h3>
          <div className="grid grid-cols-2 gap-4">
            <SensorGauge 
              label={t('district.airTemp')}
              value={s.air_temp}
              unit="°C"
              min={0} max={50}
              optimalMin={20} optimalMax={32}
              icon={Thermometer}
            />
            <SensorGauge 
              label={t('district.airHumidity')}
              value={s.air_humidity}
              unit="%"
              min={0} max={100}
              optimalMin={40} optimalMax={70}
              icon={Droplets}
              precision={0}
            />
          </div>
        </GlassCard>
        
        <GlassCard>
          <h3 className="text-lg font-semibold text-white mb-6 flex items-center gap-2">
            <Sprout className="text-emerald-400" /> {t('plot.sensorSoil')}
          </h3>
          <div className="grid grid-cols-2 gap-4">
            <div className={cn('rounded-lg', hl('sensors.soil_moisture') && 'animate-pulse-highlight')}>
              <SensorGauge 
                label={t('district.soilMoisture')}
                value={s.soil_moisture}
                unit="%"
                min={0} max={60}
                optimalMin={25} optimalMax={45}
                icon={Droplets}
                precision={0}
              />
            </div>
            <div className={cn('rounded-lg', hl('sensors.soil_temp') && 'animate-pulse-highlight')}>
              <SensorGauge 
                label={t('district.soilTemp')}
                value={s.soil_temp}
                unit="°C"
                min={0} max={40}
                optimalMin={18} optimalMax={28}
                icon={Thermometer}
              />
            </div>
            <div className={cn('rounded-lg', hl('sensors.soil_ec') && 'animate-pulse-highlight')}>
              <SensorGauge 
                label={t('district.soilEC')}
                value={s.soil_ec}
                unit="mS/cm"
                min={0} max={4}
                optimalMin={0.8} optimalMax={2.0}
                icon={Beaker}
                precision={2}
              />
            </div>
            <div className={cn('rounded-lg', hl('sensors.soil_ph') && 'animate-pulse-highlight')}>
              <SensorGauge 
                label={t('district.soilPH')}
                value={s.soil_ph}
                unit="pH"
                min={4} max={10}
                optimalMin={6.5} optimalMax={7.5}
                icon={FlaskConical}
              />
            </div>
          </div>
        </GlassCard>
      </div>
      
      <div className={cn('rounded-xl', (hl('sensors.npk.n') || hl('sensors.npk.p') || hl('sensors.npk.k') || hl('sensors.soil_ec')) && 'animate-pulse-highlight')}>
      <GlassCard>
        <h3 className="text-lg font-semibold text-white mb-6 flex items-center gap-2">
          <Sprout className="text-emerald-400" /> {t('plot.sensorNPK')} 
          <span className="text-xs text-slate-400 font-normal">({language === 'uz' ? 'mg/kg' : 'мг/кг'})</span>
        </h3>
        <ResponsiveContainer width="100%" height={250}>
          <BarChart data={npkData}>
            <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
            <XAxis dataKey="name" stroke={chartAxisColor} tick={{ fontSize: 12 }} />
            <YAxis stroke={chartAxisColor} tick={{ fontSize: 11 }} />
            <Tooltip 
              contentStyle={chartTooltipStyle}
              labelStyle={{ color: chartAxisColor }}
              cursor={{ fill: 'rgba(100,116,139,0.1)' }}
            />
            <Bar dataKey="value" radius={[8, 8, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </GlassCard>
      </div>
      
      <div className="text-xs text-slate-500 text-right">
        {language === 'uz' ? 'Soʻnggi yangilanish' : 'Последнее обновление'}: 
        {' '}{new Date(s.lastUpdated).toLocaleString(language === 'uz' ? 'uz-UZ' : 'ru-RU')}
      </div>
    </div>
  );
};

// =====================================
// HISTORY TAB
// =====================================
// =====================================
// HISTORY TAB — динамика всех измеряемых параметров
// =====================================
//
// Показывает тренд каждого параметра, который собирает snapshotScheduler
// (3 раза в день в plot.sensorsHistory):
//   ▸ Воздух: температура, влажность
//   ▸ Почва:  влажность, температура, EC, pH
//   ▸ NPK:    азот, фосфор, калий
//   ▸ Погода: внешняя температура (Open-Meteo), осадки за 24ч, влажность
//   ▸ Спутник: NDVI, NDMI (из кэша Sentinel Hub)
//
// Каждый параметр — карточка с мини-графиком, текущим значением,
// статистикой (min/avg/max) и стрелкой тренда (% изменения за период).

interface ParamSpec {
  key: string;           // ключ в объекте history
  title_uz: string;
  title_ru: string;
  unit: string;
  color: string;         // основной цвет (hex)
  decimals?: number;     // знаков после запятой (default 1)
  /** Опциональный второй ряд для overlay (например, weather_temp поверх temp) */
  overlayKey?: string;
  overlayLabel_uz?: string;
  overlayLabel_ru?: string;
  /** Y-axis range. Если не задан — auto */
  domain?: [number, number];
  /** Тип графика: line | area | bar (для осадков) */
  chart?: 'line' | 'area' | 'bar';
}

type HistoryRow = {
  date: string;
  ts: number;
  air_temp: number;
  air_humidity: number;
  soil_moisture: number;
  soil_temp: number;
  soil_ec: number;
  soil_ph: number;
  npk_n: number;
  npk_p: number;
  npk_k: number;
  weather_temp?: number;
  weather_humidity?: number;
  precipitation?: number;
  ndvi?: number;
  ndmi?: number;
};

const HistoryTab: React.FC<{ plot: Plot }> = ({ plot }) => {
  const { language } = useLanguage();
  const { theme } = useTheme();
  const isLight = theme === 'light';
  const chartTooltipStyle = {
    background: isLight ? '#ffffff' : '#0F172A',
    border: `1px solid ${isLight ? '#E2E8F0' : '#334155'}`,
    borderRadius: '8px',
    color: isLight ? '#1E293B' : '#F8FAFC',
    fontSize: '12px',
  };
  const chartAxisColor = isLight ? '#64748B' : '#94A3B8';
  const chartGridColor = isLight ? 'rgba(148,163,184,0.3)' : 'rgba(51,65,85,0.5)';
  
  // Реальная история: snapshotScheduler собирает 3 раза/день в plot.sensorsHistory
  const history: HistoryRow[] = (plot.sensorsHistory ?? []).map(s => ({
    date: fmtChartLabel(s.date),
    ts: new Date(s.date).getTime(),
    air_temp: s.sensors.air_temp,
    air_humidity: s.sensors.air_humidity,
    soil_moisture: s.sensors.soil_moisture,
    soil_temp: s.sensors.soil_temp,
    soil_ec: s.sensors.soil_ec,
    soil_ph: s.sensors.soil_ph,
    npk_n: s.sensors.soil_npk.n,
    npk_p: s.sensors.soil_npk.p,
    npk_k: s.sensors.soil_npk.k,
    weather_temp: s.weather?.temp,
    weather_humidity: s.weather?.humidity,
    precipitation: s.weather?.precipitation_24h,
    ndvi: s.satellite?.ndvi,
    ndmi: s.satellite?.ndmi,
  }));
  
  if (history.length < 2) {
    return (
      <GlassCard>
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <Activity className="w-16 h-16 text-slate-600 mb-4" />
          <h3 className="text-lg font-semibold mb-2" style={{ color: 'var(--fg-primary)' }}>
            {language === 'uz' ? 'Tarix shakllanmoqda' : 'История накапливается'}
          </h3>
          <p className="text-sm max-w-md" style={{ color: 'var(--fg-muted)' }}>
            {language === 'uz'
              ? 'Agrostansiya bogʻlangan boʻlsa — tarix serverdan avtomatik yuklanadi (bir necha soat kutish kerak boʻlishi mumkin). Aks holda tizim kuniga 3 marta (06:00, 14:00, 22:00) snapshot saqlaydi.'
              : 'Если к полю привязана агростанция — история подгружается с сервера автоматически (нужно немного накопленных данных). Иначе система сохраняет снимки 3 раза в день (06:00, 14:00, 22:00).'}
          </p>
          <p className="text-xs mt-3" style={{ color: 'var(--fg-subtle)' }}>
            {language === 'uz' ? 'Hozirgi yozuvlar:' : 'Текущих записей:'} <strong>{history.length}</strong>
          </p>
        </div>
      </GlassCard>
    );
  }
  
  // Метаданные периода истории
  const firstTs = history[0].ts;
  const lastTs = history[history.length - 1].ts;
  const periodDays = Math.max(1, Math.round((lastTs - firstTs) / 86400e3));
  
  // Группы параметров
  const airParams: ParamSpec[] = [
    {
      key: 'air_temp', title_uz: 'Havo harorati', title_ru: 'Температура воздуха',
      unit: '°C', color: '#F59E0B', overlayKey: 'weather_temp',
      overlayLabel_uz: 'Ob-havo modeli', overlayLabel_ru: 'Модель погоды',
    },
    {
      key: 'air_humidity', title_uz: 'Havo namligi', title_ru: 'Влажность воздуха',
      unit: '%', color: '#06B6D4', decimals: 0, overlayKey: 'weather_humidity',
      overlayLabel_uz: 'Ob-havo modeli', overlayLabel_ru: 'Модель погоды',
      domain: [0, 100],
    },
  ];
  const soilParams: ParamSpec[] = [
    {
      key: 'soil_moisture', title_uz: 'Tuproq namligi', title_ru: 'Влажность почвы',
      unit: '%', color: '#3B82F6', decimals: 0, chart: 'area', domain: [0, 100],
    },
    {
      key: 'soil_temp', title_uz: 'Tuproq harorati', title_ru: 'Температура почвы',
      unit: '°C', color: '#EF4444',
    },
    {
      key: 'soil_ec', title_uz: 'Tuproq EC', title_ru: 'EC почвы',
      unit: 'mS/cm', color: '#A855F7', decimals: 2,
    },
    {
      key: 'soil_ph', title_uz: 'Tuproq pH', title_ru: 'pH почвы',
      unit: 'pH', color: '#EC4899', decimals: 1, domain: [4, 10],
    },
  ];
  const npkParams: ParamSpec[] = [
    {
      key: 'npk_n', title_uz: 'Azot (N)', title_ru: 'Азот (N)',
      unit: 'mg/kg', color: '#10B981', decimals: 0, chart: 'area',
    },
    {
      key: 'npk_p', title_uz: 'Fosfor (P)', title_ru: 'Фосфор (P)',
      unit: 'mg/kg', color: '#F97316', decimals: 0, chart: 'area',
    },
    {
      key: 'npk_k', title_uz: 'Kaliy (K)', title_ru: 'Калий (K)',
      unit: 'mg/kg', color: '#8B5CF6', decimals: 0, chart: 'area',
    },
  ];
  
  // Погода и спутник — только если данные есть
  const hasPrecip = history.some(h => h.precipitation != null && h.precipitation > 0);
  const hasNDVI = history.some(h => h.ndvi != null);
  
  const weatherParams: ParamSpec[] = hasPrecip ? [{
    key: 'precipitation', title_uz: 'Yogʻin (24s)', title_ru: 'Осадки (24ч)',
    unit: 'mm', color: '#0EA5E9', decimals: 1, chart: 'bar',
  }] : [];
  
  const satParams: ParamSpec[] = hasNDVI ? [
    {
      key: 'ndvi', title_uz: 'NDVI', title_ru: 'NDVI',
      unit: '', color: '#10B981', decimals: 2, domain: [-0.2, 1],
    },
    {
      key: 'ndmi', title_uz: 'NDMI', title_ru: 'NDMI',
      unit: '', color: '#06B6D4', decimals: 2, domain: [-1, 1],
    },
  ] : [];
  
  const sectionDef = [
    { id: 'air', icon: Wind, color: '#06B6D4',
      title_uz: 'Havo', title_ru: 'Воздух', params: airParams },
    { id: 'soil', icon: Sprout, color: '#3B82F6',
      title_uz: 'Tuproq', title_ru: 'Почва', params: soilParams },
    { id: 'npk', icon: FlaskConical, color: '#10B981',
      title_uz: 'Oziq moddalar (NPK)', title_ru: 'Питательные вещества (NPK)', params: npkParams },
    ...(weatherParams.length > 0
      ? [{ id: 'weather', icon: CloudRain, color: '#0EA5E9',
          title_uz: 'Ob-havo', title_ru: 'Погода', params: weatherParams }]
      : []),
    ...(satParams.length > 0
      ? [{ id: 'satellite', icon: Satellite, color: '#10B981',
          title_uz: "Sun'iy yo'ldosh", title_ru: 'Спутник', params: satParams }]
      : []),
  ];
  
  return (
    <div className="space-y-6">
      {/* === HEADER: сводка по периоду === */}
      <GlassCard>
        <div className="flex items-start justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-gradient-to-br from-blue-500/20 to-cyan-500/20 border border-blue-500/30">
              <TrendingUp className="w-6 h-6 text-cyan-300" />
            </div>
            <div>
              <h2 className="text-xl font-bold" style={{ color: 'var(--fg-primary)' }}>
                {language === 'uz' ? 'Parametrlar dinamikasi' : 'Динамика параметров'}
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--fg-muted)' }}>
                {language === 'uz'
                  ? `${history.length} ta yozuv · ${periodDays} kun · har bir parametr boʻyicha trend`
                  : `${history.length} записей · ${periodDays} дней · тренд по каждому параметру`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-md border"
            style={{ borderColor: 'var(--border-default)', color: 'var(--fg-muted)' }}>
            <Clock className="w-3 h-3" />
            {new Date(firstTs).toLocaleDateString(language === 'uz' ? 'uz-UZ' : 'ru-RU')}
            {' → '}
            {new Date(lastTs).toLocaleDateString(language === 'uz' ? 'uz-UZ' : 'ru-RU')}
          </div>
        </div>
      </GlassCard>
      
      {/* === Секции параметров === */}
      {sectionDef.map(section => {
        const SectionIcon = section.icon;
        return (
          <div key={section.id} className="space-y-3">
            <div className="flex items-center gap-2 px-1">
              <SectionIcon className="w-5 h-5" style={{ color: section.color }} />
              <h3 className="text-base font-bold uppercase tracking-wider" style={{ color: 'var(--fg-primary)' }}>
                {language === 'uz' ? section.title_uz : section.title_ru}
              </h3>
              <div className="flex-1 h-px" style={{ background: 'var(--border-subtle)' }} />
              <span className="text-[10px] font-mono" style={{ color: 'var(--fg-subtle)' }}>
                {section.params.length} {language === 'uz' ? 'parametr' : 'парам.'}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {section.params.map(param => (
                <ParamTrendCard
                  key={param.key}
                  param={param}
                  history={history}
                  language={language}
                  tooltipStyle={chartTooltipStyle}
                  axisColor={chartAxisColor}
                  gridColor={chartGridColor}
                />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
};

// ParamTrendCard — карточка с трендом одного параметра
const ParamTrendCard: React.FC<{
  param: ParamSpec;
  history: HistoryRow[];
  language: 'uz' | 'ru';
  tooltipStyle: React.CSSProperties;
  axisColor: string;
  gridColor: string;
}> = ({ param, history, language, tooltipStyle, axisColor, gridColor }) => {
  // Фильтруем точки где значение определено (для NDVI/NDMI/precip некоторые могут быть undefined)
  const data = history.filter(h => (h as unknown as Record<string, unknown>)[param.key] != null);
  if (data.length < 2) {
    return (
      <GlassCard className="opacity-50">
        <div className="flex flex-col items-center justify-center py-8 text-center">
          <div className="text-xs" style={{ color: 'var(--fg-muted)' }}>
            {language === 'uz' ? param.title_uz : param.title_ru}
          </div>
          <div className="text-[10px] mt-1" style={{ color: 'var(--fg-subtle)' }}>
            {language === 'uz' ? "Ma'lumot yetarli emas" : 'Недостаточно данных'}
          </div>
        </div>
      </GlassCard>
    );
  }
  
  // Статистика
  const values = data.map(h => (h as unknown as Record<string, number>)[param.key]);
  const first = values[0];
  const last = values[values.length - 1];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  const change = first !== 0 ? ((last - first) / Math.abs(first)) * 100 : 0;
  const decimals = param.decimals ?? 1;
  
  const trendColor = Math.abs(change) < 1
    ? 'text-slate-400'
    : change > 0 ? 'text-emerald-400' : 'text-rose-400';
  const TrendIcon = Math.abs(change) < 1 ? Activity : (change > 0 ? TrendingUp : TrendingDown);
  
  const chartType = param.chart ?? 'line';
  
  // Уникальный id для градиента
  const gradId = `grad-${param.key}`;
  
  return (
    <GlassCard className="overflow-hidden">
      {/* Header: title + current value + trend */}
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
            {language === 'uz' ? param.title_uz : param.title_ru}
          </div>
          <div className="flex items-baseline gap-1.5 mt-1">
            <span className="text-2xl font-bold" style={{ color: 'var(--fg-primary)' }}>
              {last.toFixed(decimals)}
            </span>
            {param.unit && (
              <span className="text-xs font-medium" style={{ color: 'var(--fg-subtle)' }}>
                {param.unit}
              </span>
            )}
          </div>
        </div>
        <div className={cn('flex items-center gap-1 text-xs font-bold px-2 py-1 rounded-md border', trendColor)}
          style={{ borderColor: 'currentColor', background: 'transparent' }}>
          <TrendIcon className="w-3 h-3" />
          {change > 0 ? '+' : ''}{change.toFixed(1)}%
        </div>
      </div>
      
      {/* Mini chart */}
      <div className="h-[110px] -mx-2 -mb-1">
        <ResponsiveContainer width="100%" height="100%">
          {chartType === 'area' ? (
            <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={param.color} stopOpacity={0.5}/>
                  <stop offset="95%" stopColor={param.color} stopOpacity={0}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
              <XAxis dataKey="date" stroke={axisColor} tick={{ fontSize: 9 }} interval="preserveStartEnd" />
              <YAxis stroke={axisColor} tick={{ fontSize: 9 }} domain={param.domain ?? ['auto', 'auto']} width={30} />
              <Tooltip contentStyle={tooltipStyle} formatter={(v) => `${Number(v).toFixed(decimals)} ${param.unit}`} />
              <Area type="monotone" dataKey={param.key} stroke={param.color} strokeWidth={2} fill={`url(#${gradId})`} />
            </AreaChart>
          ) : chartType === 'bar' ? (
            <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
              <XAxis dataKey="date" stroke={axisColor} tick={{ fontSize: 9 }} interval="preserveStartEnd" />
              <YAxis stroke={axisColor} tick={{ fontSize: 9 }} width={30} />
              <Tooltip contentStyle={tooltipStyle} formatter={(v) => `${Number(v).toFixed(decimals)} ${param.unit}`} />
              <Bar dataKey={param.key} fill={param.color} radius={[3, 3, 0, 0]} />
            </BarChart>
          ) : (
            <LineChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
              <XAxis dataKey="date" stroke={axisColor} tick={{ fontSize: 9 }} interval="preserveStartEnd" />
              <YAxis stroke={axisColor} tick={{ fontSize: 9 }} domain={param.domain ?? ['auto', 'auto']} width={30} />
              <Tooltip contentStyle={tooltipStyle} formatter={(v) => `${Number(v).toFixed(decimals)} ${param.unit}`} />
              <Line type="monotone" dataKey={param.key} stroke={param.color} strokeWidth={2} dot={false}
                name={language === 'uz' ? 'Sensor' : 'Сенсор'} />
              {param.overlayKey && history.some(h => (h as unknown as Record<string, unknown>)[param.overlayKey!] != null) && (
                <Line type="monotone" dataKey={param.overlayKey} stroke={param.color} strokeWidth={1.2}
                  strokeDasharray="3 3" strokeOpacity={0.6} dot={false}
                  name={language === 'uz' ? param.overlayLabel_uz : param.overlayLabel_ru} />
              )}
            </LineChart>
          )}
        </ResponsiveContainer>
      </div>
      
      {/* Stats grid: min / avg / max */}
      <div className="grid grid-cols-3 gap-2 mt-3 pt-3 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
        <div className="text-center">
          <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--fg-subtle)' }}>min</div>
          <div className="text-sm font-mono font-bold" style={{ color: 'var(--fg-primary)' }}>
            {min.toFixed(decimals)}
          </div>
        </div>
        <div className="text-center">
          <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--fg-subtle)' }}>
            {language === 'uz' ? "o'rtacha" : 'средн.'}
          </div>
          <div className="text-sm font-mono font-bold" style={{ color: param.color }}>
            {avg.toFixed(decimals)}
          </div>
        </div>
        <div className="text-center">
          <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--fg-subtle)' }}>max</div>
          <div className="text-sm font-mono font-bold" style={{ color: 'var(--fg-primary)' }}>
            {max.toFixed(decimals)}
          </div>
        </div>
      </div>
    </GlassCard>
  );
};

// =====================================
// ACTIVITY TAB — расширенный дневник с быстрым вводом и структурированными данными
// =====================================
const ActivityTab: React.FC<{ plot: Plot }> = ({ plot }) => {
  const { language, t } = useLanguage();
  const data = useData();
  const { user } = useAuth();
  const isReadOnly = user?.role === 'agronomist';
  const [loggerOpen, setLoggerOpen] = useState(false);
  const [filterType, setFilterType] = useState<'all' | string>('all');
  
  // Подсчёт по типам для фильтра
  const typeCounts = plot.activityLog.reduce((acc, a) => {
    acc[a.type] = (acc[a.type] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);
  
  const filtered = filterType === 'all'
    ? plot.activityLog
    : plot.activityLog.filter(a => a.type === filterType);
  
  // Группировка по месяцу для удобной навигации
  const grouped = filtered.reduce<Record<string, typeof filtered>>((acc, activity) => {
    const monthKey = activity.date.slice(0, 7); // YYYY-MM
    if (!acc[monthKey]) acc[monthKey] = [];
    acc[monthKey].push(activity);
    return acc;
  }, {});
  
  const sortedMonths = Object.keys(grouped).sort((a, b) => b.localeCompare(a));
  
  // Подсчёт статистики (за всё время)
  const stats = plot.activityLog.reduce((acc, a) => {
    if (a.type === 'irrigation' && a.data?.volume_m3) acc.totalWater += a.data.volume_m3;
    if (a.type === 'fertilization' && a.data?.fertilizer_amount_kg) acc.totalFertilizer += a.data.fertilizer_amount_kg;
    if (a.cost) acc.totalCost += a.cost;
    return acc;
  }, { totalWater: 0, totalFertilizer: 0, totalCost: 0 });
  
  const handleDelete = (activityId: string) => {
    if (!confirm(language === 'uz' ? 'Ushbu yozuvni oʻchirish?' : 'Удалить эту запись?')) return;
    data.deleteActivity(plot.id, activityId);
  };
  
  return (
    <div className="space-y-6">
      {/* === HEADER + ADD BUTTON === */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h3 className="text-xl font-semibold flex items-center gap-2" style={{ color: 'var(--fg-primary)' }}>
            <BookOpen className="text-emerald-400" /> {t('plot.tabActivity')}
          </h3>
          <p className="text-xs mt-1" style={{ color: 'var(--fg-muted)' }}>
            {language === 'uz'
              ? `Jami ${plot.activityLog.length} ta yozuv · har bir tadbir avtomatik sensorlarga qoʻllaniladi`
              : `Всего ${plot.activityLog.length} записей · каждое мероприятие автоматически применяется к датчикам`}
          </p>
        </div>
        {!isReadOnly && (
          <button
            onClick={() => setLoggerOpen(true)}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-gradient-to-r from-emerald-500 to-emerald-600 text-white shadow-lg shadow-emerald-500/30 hover:shadow-xl hover:shadow-emerald-500/40 hover:scale-105 transition-all"
          >
            <Plus className="w-4 h-4" />
            {language === 'uz' ? 'Tadbir qoʻshish' : 'Добавить мероприятие'}
          </button>
        )}
      </div>
      
      {/* === STATISTICS === */}
      {plot.activityLog.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <StatTile
            icon={Droplets} color="#3B82F6"
            label={language === 'uz' ? 'Jami suv' : 'Всего воды'}
            value={`${stats.totalWater.toLocaleString()} m³`}
          />
          <StatTile
            icon={FlaskConical} color="#F59E0B"
            label={language === 'uz' ? 'Jami oʻgʻit' : 'Всего удобрений'}
            value={`${stats.totalFertilizer.toLocaleString()} kg`}
          />
          <StatTile
            icon={BookOpen} color="#10B981"
            label={language === 'uz' ? 'Yozuvlar' : 'Записей'}
            value={`${plot.activityLog.length}`}
          />
          <StatTile
            icon={TrendingUp} color="#A855F7"
            label={language === 'uz' ? 'Xarajat' : 'Расходы'}
            value={stats.totalCost > 0 ? `${(stats.totalCost / 1000).toFixed(0)}k ${language === 'uz' ? 'soʻm' : 'сум'}` : '—'}
          />
        </div>
      )}
      
      {/* === FILTERS === */}
      {plot.activityLog.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <FilterChip
            label={language === 'uz' ? 'Hammasi' : 'Все'}
            count={plot.activityLog.length}
            active={filterType === 'all'}
            onClick={() => setFilterType('all')}
          />
          {Object.entries(typeCounts).map(([type, count]) => {
            const meta = ACTIVITY_META[type as keyof typeof ACTIVITY_META];
            if (!meta) return null;
            return (
              <FilterChip
                key={type}
                label={`${meta.emoji} ${t(`plot.activityType.${type}` as any) || type}`}
                count={count}
                active={filterType === type}
                onClick={() => setFilterType(type)}
                color={meta.colorText}
              />
            );
          })}
        </div>
      )}
      
      {/* === EMPTY STATE === */}
      {plot.activityLog.length === 0 && (
        <GlassCard>
          <div className="py-12 text-center">
            <div className="w-16 h-16 mx-auto rounded-full bg-emerald-500/10 border-2 border-emerald-500/30 flex items-center justify-center mb-4">
              <BookOpen className="w-8 h-8 text-emerald-400" />
            </div>
            <h4 className="text-lg font-bold mb-2" style={{ color: 'var(--fg-primary)' }}>
              {language === 'uz' ? 'Dnevnik boʻsh' : 'Дневник пуст'}
            </h4>
            <p className="text-sm mb-6 max-w-md mx-auto" style={{ color: 'var(--fg-muted)' }}>
              {language === 'uz'
                ? 'Sugʻorish, oʻgʻitlash, zararkunandalarga qarshi kurash va boshqa tadbirlarni yozib boring. Sensorlar avtomatik yangilanadi.'
                : 'Записывайте полив, удобрения, борьбу с вредителями и другие мероприятия. Датчики обновятся автоматически.'}
            </p>
            {!isReadOnly && (
              <button
                onClick={() => setLoggerOpen(true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold bg-gradient-to-r from-emerald-500 to-emerald-600 text-white shadow-lg shadow-emerald-500/30 hover:scale-105 transition-all"
              >
                <Plus className="w-4 h-4" />
                {language === 'uz' ? 'Birinchi yozuvni qoʻshish' : 'Добавить первую запись'}
              </button>
            )}
          </div>
        </GlassCard>
      )}
      
      {/* === TIMELINE === */}
      {sortedMonths.map(month => (
        <div key={month} className="space-y-3">
          <div className="flex items-center gap-3">
            <div className="text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-full"
              style={{ background: 'var(--bg-elevated)', color: 'var(--fg-muted)' }}>
              {new Date(month + '-01').toLocaleDateString(language === 'uz' ? 'uz-UZ' : 'ru-RU', { month: 'long', year: 'numeric' })}
            </div>
            <div className="flex-1 h-px" style={{ background: 'var(--border-subtle)' }} />
            <span className="text-xs" style={{ color: 'var(--fg-subtle)' }}>
              {grouped[month].length} {language === 'uz' ? 'ta' : 'шт'}
            </span>
          </div>
          
          <div className="relative pl-8 space-y-3">
            <div className="absolute left-3 top-2 bottom-2 w-0.5" style={{ background: 'var(--border-default)' }} />
            
            {grouped[month].map((activity, idx) => {
              const meta = ACTIVITY_META[activity.type];
              return (
                <motion.div
                  key={activity.id}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: idx * 0.04 }}
                  className="relative"
                >
                  <div
                    className={`absolute -left-7 top-4 w-5 h-5 rounded-full ${meta.colorDot} border-4 flex items-center justify-center text-[10px] shadow-md`}
                    style={{ borderColor: 'var(--bg-app)' }}
                  >
                    <span className="absolute">{meta.emoji}</span>
                  </div>
                  
                  <div
                    className={`relative p-4 rounded-xl border ${meta.colorBg} ${meta.colorBorder} group`}
                  >
                    <div className="flex justify-between items-start mb-2 gap-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge variant="default" className={`${meta.colorText} bg-slate-800/50`}>
                          {meta.emoji} {t(`plot.activityType.${activity.type}` as any) || activity.type}
                        </Badge>
                        <span className="text-xs" style={{ color: 'var(--fg-subtle)' }}>
                          {new Date(activity.date).toLocaleDateString(language === 'uz' ? 'uz-UZ' : 'ru-RU', { day: '2-digit', month: 'short' })}
                        </span>
                      </div>
                      {!isReadOnly && (
                        <button
                          onClick={() => handleDelete(activity.id)}
                          className="p-1.5 rounded-md opacity-0 group-hover:opacity-100 transition-all hover:bg-red-500/15 hover:text-red-400"
                          style={{ color: 'var(--fg-subtle)' }}
                          title={language === 'uz' ? 'Oʻchirish' : 'Удалить'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    
                    <p className="text-sm mb-2" style={{ color: 'var(--fg-primary)' }}>
                      {language === 'uz' ? activity.description_uz : activity.description_ru}
                    </p>
                    
                    {/* Структурированные мини-метрики */}
                    {activity.data && <ActivityDataChips data={activity.data} type={activity.type} language={language} />}
                    
                    {activity.cost && (
                      <div className="text-xs mt-2 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)', color: 'var(--fg-muted)' }}>
                        {language === 'uz' ? 'Xarajat' : 'Расход'}:{' '}
                        <span className="text-amber-400 font-bold ml-1">
                          {activity.cost.toLocaleString()} {language === 'uz' ? 'soʻm' : 'сум'}
                        </span>
                      </div>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      ))}
      
      {/* === MODAL === */}
      <ActivityLogger
        open={loggerOpen}
        onClose={() => setLoggerOpen(false)}
        plotId={plot.id}
      />
    </div>
  );
};

// =====================================
// Маленькие подкомпоненты для ActivityTab
// =====================================
const StatTile: React.FC<{
  icon: React.ComponentType<{ className?: string }>; color: string; label: string; value: string;
}> = ({ icon: Icon, color, label, value }) => (
  <div className="p-3 rounded-xl border backdrop-blur-md"
    style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-default)' }}>
    <div className="flex items-center gap-2 mb-1.5">
      <span className="flex-shrink-0" style={{ color }}>
        <Icon className="w-4 h-4" />
      </span>
      <span className="text-[10px] font-medium uppercase tracking-wider truncate" style={{ color: 'var(--fg-muted)' }}>
        {label}
      </span>
    </div>
    <div className="text-lg font-bold" style={{ color: 'var(--fg-primary)' }}>
      {value}
    </div>
  </div>
);

const FilterChip: React.FC<{
  label: string; count: number; active: boolean; onClick: () => void; color?: string;
}> = ({ label, count, active, onClick, color }) => (
  <button
    onClick={onClick}
    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${
      active ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-400' : ''
    }`}
    style={!active ? { background: 'var(--bg-elevated)', borderColor: 'var(--border-default)', color: color || 'var(--fg-secondary)' } : undefined}
  >
    {label}
    <span className={`px-1.5 py-0.5 rounded text-[10px] ${
      active ? 'bg-emerald-500/30 text-emerald-300' : ''
    }`} style={!active ? { background: 'var(--bg-app-2)', color: 'var(--fg-subtle)' } : undefined}>
      {count}
    </span>
  </button>
);

const ActivityDataChips: React.FC<{
  data: NonNullable<Plot['activityLog'][0]['data']>;
  type: Plot['activityLog'][0]['type'];
  language: string;
}> = ({ data, type, language }) => {
  const chips: { label: string; value: string }[] = [];
  
  if (type === 'irrigation') {
    if (data.volume_m3_per_ha) chips.push({
      label: language === 'uz' ? 'Norma' : 'Норма',
      value: `${data.volume_m3_per_ha} m³/ga`,
    });
    if (data.irrigation_method) {
      const labels = language === 'uz'
        ? { drip: 'Tomchilatib', sprinkler: 'Yomgʻir', flood: 'Oqim', manual: 'Qoʻlda' }
        : { drip: 'Капельный', sprinkler: 'Дождь', flood: 'Затопл.', manual: 'Ручной' };
      chips.push({ label: language === 'uz' ? 'Usul' : 'Метод', value: labels[data.irrigation_method] });
    }
  }
  if (type === 'fertilization') {
    if (data.fertilizer_amount_kg_per_ha) chips.push({
      label: language === 'uz' ? 'Norma' : 'Норма',
      value: `${data.fertilizer_amount_kg_per_ha} kg/ga`,
    });
    if (data.fertilizer_npk_percent) chips.push({
      label: 'NPK',
      value: `${data.fertilizer_npk_percent.n}-${data.fertilizer_npk_percent.p}-${data.fertilizer_npk_percent.k}`,
    });
  }
  if ((type === 'pest_control' || type === 'disease_treatment' || type === 'spraying') && data.chemical_amount_l_per_ha) {
    chips.push({
      label: language === 'uz' ? 'Norma' : 'Норма',
      value: `${data.chemical_amount_l_per_ha} l/ga`,
    });
  }
  if (type === 'sowing' && data.sowing_density_kg_per_ha) {
    chips.push({
      label: language === 'uz' ? 'Norma' : 'Норма',
      value: `${data.sowing_density_kg_per_ha} kg/ga`,
    });
  }
  if (type === 'harvest' && data.harvested_centners_per_ha) {
    chips.push({
      label: language === 'uz' ? 'Hosil' : 'Урожай',
      value: `${data.harvested_centners_per_ha} ts/ga`,
    });
  }
  
  if (chips.length === 0) return null;
  
  return (
    <div className="flex flex-wrap gap-1.5 mt-2">
      {chips.map((chip, i) => (
        <span
          key={i}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium border"
          style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--fg-secondary)' }}
        >
          <span style={{ color: 'var(--fg-subtle)' }}>{chip.label}:</span>
          <span style={{ color: 'var(--fg-primary)' }} className="font-bold">{chip.value}</span>
        </span>
      ))}
    </div>
  );
};
