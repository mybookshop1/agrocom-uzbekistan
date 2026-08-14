// =============================================================================
// IrrigationQueuePanel — AI-очередь полива
// =============================================================================
// Использует Gemini для анализа влажности (датчики + NDMI + погода)
// и составления приоритетного списка полива.
// Показывается в DistrictDashboard и FarmerDashboard.
// =============================================================================

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Droplets, Sparkles, Loader2, AlertTriangle, RefreshCw, Clock,
  CheckCircle2, ChevronDown, ChevronUp, History, Flame,
  Droplet, CloudRain, Leaf, Timer, ListOrdered,
} from 'lucide-react';
import { GlassCard, cn } from '../ui/GlassCard';
import { useIrrigationQueue } from '../../hooks/useIrrigationQueue';
import { useLanguage } from '../../i18n/LanguageContext';
import { LeafletMap, type MapPolygon } from '../map/LeafletMap';
import {
  getCacheRemainingHours, getCacheRemainingMinutes,
  type CachedIrrigationQueue,
} from '../../utils/irrigationQueueCache';
import type { Plot } from '../../types';
import type { IrrigationQueueItem, IrrigationUrgency } from '../../services/geminiIrrigationQueue';

// =============================================================================
// Props
// =============================================================================

interface IrrigationQueuePanelProps {
  plots: Plot[];
  scope: 'district' | 'farmer';
  scopeId: string;
}

// =============================================================================
// Urgency helpers
// =============================================================================

const URGENCY_CONFIG: Record<IrrigationUrgency, {
  color: string;
  bg: string;
  border: string;
  hex: string;
  label_uz: string;
  label_ru: string;
  icon: React.ReactNode;
}> = {
  critical: {
    color: 'text-red-400',
    bg: 'bg-red-500/15',
    border: 'border-red-500/30',
    hex: '#EF4444',
    label_uz: 'Tanqidiy',
    label_ru: 'Критично',
    icon: <Flame className="w-3.5 h-3.5" />,
  },
  high: {
    color: 'text-orange-400',
    bg: 'bg-orange-500/15',
    border: 'border-orange-500/30',
    hex: '#F97316',
    label_uz: 'Yuqori',
    label_ru: 'Высокий',
    icon: <AlertTriangle className="w-3.5 h-3.5" />,
  },
  medium: {
    color: 'text-amber-400',
    bg: 'bg-amber-500/15',
    border: 'border-amber-500/30',
    hex: '#F59E0B',
    label_uz: 'Oʻrta',
    label_ru: 'Средний',
    icon: <Droplet className="w-3.5 h-3.5" />,
  },
  low: {
    color: 'text-emerald-400',
    bg: 'bg-emerald-500/15',
    border: 'border-emerald-500/30',
    hex: '#10B981',
    label_uz: 'Past',
    label_ru: 'Низкий',
    icon: <CheckCircle2 className="w-3.5 h-3.5" />,
  },
};

function UrgencyBadge({ urgency, language }: { urgency: IrrigationUrgency; language: 'uz' | 'ru' }) {
  const c = URGENCY_CONFIG[urgency];
  return (
    <span className={cn(
      'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold border',
      c.bg, c.border, c.color,
    )}>
      {c.icon}
      {language === 'uz' ? c.label_uz : c.label_ru}
    </span>
  );
}

// =============================================================================
// RankBadge
// =============================================================================

function RankBadge({ rank, urgency }: { rank: number; urgency: IrrigationUrgency }) {
  const c = URGENCY_CONFIG[urgency];
  return (
    <div
      className={cn(
        'flex-shrink-0 w-9 h-9 rounded-full flex items-center justify-center',
        'text-sm font-black border-2',
        c.bg, c.border, c.color,
      )}
    >
      {rank}
    </div>
  );
}

// =============================================================================
// QueueItem card
// =============================================================================

function QueueItemCard({ item, language, plotsById }: {
  item: IrrigationQueueItem;
  language: 'uz' | 'ru';
  plotsById: Map<string, Plot>;
}) {
  const [expanded, setExpanded] = useState(false);
  const c = URGENCY_CONFIG[item.urgency];
  const plot = plotsById.get(item.plot_id);
  const plotName = plot
    ? (language === 'uz' ? plot.name_uz : plot.name_ru)
    : item.plot_name;

  const canWaitText = item.can_wait_hours < 1
    ? (language === 'uz' ? 'Darhol sugʻorish!' : 'Полить немедленно!')
    : item.can_wait_hours < 24
      ? (language === 'uz'
          ? `${Math.round(item.can_wait_hours)} soat ichida`
          : `В течение ${Math.round(item.can_wait_hours)} ч`)
      : (language === 'uz'
          ? `${Math.round(item.can_wait_hours / 24)} kun ichida`
          : `В течение ${Math.round(item.can_wait_hours / 24)} дн`);

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn(
        'rounded-xl border p-3 transition-colors',
        c.bg, c.border,
      )}
    >
      {/* Header row */}
      <div className="flex items-start gap-3">
        <RankBadge rank={item.rank} urgency={item.urgency} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
            <span className="font-semibold text-sm truncate" style={{ color: 'var(--fg-primary)' }}>
              {plotName}
            </span>
            <UrgencyBadge urgency={item.urgency} language={language} />
          </div>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
            {item.reason}
          </p>
        </div>
      </div>

      {/* Key metrics row */}
      <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
        <MetricChip
          icon={<Droplets className="w-3.5 h-3.5" />}
          label={language === 'uz' ? 'Norma' : 'Норма'}
          value={`${Math.round(item.recommended_volume_m3_per_ha)} м³/га`}
          color="text-cyan-400"
        />
        <MetricChip
          icon={<Timer className="w-3.5 h-3.5" />}
          label={language === 'uz' ? 'Kutish' : 'Подождать'}
          value={canWaitText}
          color={item.can_wait_hours < 12 ? 'text-red-400' : item.can_wait_hours < 48 ? 'text-amber-400' : 'text-emerald-400'}
        />
        {item.soil_moisture_pct != null && item.soil_moisture_pct >= 0 && (
          <MetricChip
            icon={<Droplet className="w-3.5 h-3.5" />}
            label={language === 'uz' ? 'Namlik' : 'Влажность'}
            value={`${Math.round(item.soil_moisture_pct)}%`}
            color="text-blue-400"
          />
        )}
        {item.days_since_irrigation != null && item.days_since_irrigation >= 0 && (
          <MetricChip
            icon={<Clock className="w-3.5 h-3.5" />}
            label={language === 'uz' ? 'Sugʻorilmagan' : 'Без полива'}
            value={language === 'uz'
              ? `${item.days_since_irrigation} kun`
              : `${item.days_since_irrigation} дн`}
            color={item.days_since_irrigation > 7 ? 'text-orange-400' : 'text-slate-400'}
          />
        )}
      </div>

      {/* Expandable extra metrics */}
      {(item.ndmi != null || item.et0_today_mm != null || item.rain_forecast_48h_mm != null) && (
        <button
          onClick={() => setExpanded(!expanded)}
          className="mt-2 flex items-center gap-1 text-xs hover:underline"
          style={{ color: 'var(--fg-muted)' }}
        >
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          {language === 'uz' ? 'Qoʻshimcha' : 'Подробнее'}
        </button>
      )}
      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="mt-2 grid grid-cols-2 sm:grid-cols-3 gap-2">
              {item.ndmi != null && item.ndmi > -2 && (
                <MetricChip
                  icon={<Leaf className="w-3.5 h-3.5" />}
                  label="NDMI"
                  value={item.ndmi.toFixed(2)}
                  color={item.ndmi < -0.1 ? 'text-orange-400' : 'text-emerald-400'}
                />
              )}
              {item.et0_today_mm != null && item.et0_today_mm > 0 && (
                <MetricChip
                  icon={<Flame className="w-3.5 h-3.5" />}
                  label="ET₀"
                  value={`${item.et0_today_mm.toFixed(1)} мм`}
                  color="text-amber-400"
                />
              )}
              {item.rain_forecast_48h_mm != null && item.rain_forecast_48h_mm >= 0 && (
                <MetricChip
                  icon={<CloudRain className="w-3.5 h-3.5" />}
                  label={language === 'uz' ? 'Yomgʻir (48h)' : 'Дождь (48ч)'}
                  value={`${item.rain_forecast_48h_mm.toFixed(1)} мм`}
                  color={item.rain_forecast_48h_mm > 10 ? 'text-blue-400' : 'text-slate-400'}
                />
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function MetricChip({
  icon, label, value, color,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  color: string;
}) {
  return (
    <div className="flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-black/20">
      <span className={color}>{icon}</span>
      <div className="min-w-0">
        <div className="text-[10px] leading-none mb-0.5" style={{ color: 'var(--fg-muted)' }}>
          {label}
        </div>
        <div className={cn('text-xs font-semibold truncate', color)}>
          {value}
        </div>
      </div>
    </div>
  );
}

// =============================================================================
// Summary stats
// =============================================================================

function SummaryStats({ queue, language }: {
  queue: import('../../services/geminiIrrigationQueue').IrrigationQueue;
  language: 'uz' | 'ru';
}) {
  const criticalCount = queue.queue.filter(q => q.urgency === 'critical').length;
  const highCount = queue.queue.filter(q => q.urgency === 'high').length;
  const mediumCount = queue.queue.filter(q => q.urgency === 'medium').length;

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
      <StatTile
        value={queue.total_plots_analyzed}
        label={language === 'uz' ? 'Tahlil qilindi' : 'Проанализировано'}
        color="text-slate-300"
        icon={<ListOrdered className="w-4 h-4" />}
      />
      <StatTile
        value={queue.plots_needing_irrigation}
        label={language === 'uz' ? 'Sugʻorish kerak' : 'Нуждаются в поливе'}
        color="text-cyan-400"
        icon={<Droplets className="w-4 h-4" />}
      />
      <StatTile
        value={criticalCount + highCount}
        label={language === 'uz' ? 'Shoshilinch' : 'Срочно'}
        color="text-red-400"
        icon={<Flame className="w-4 h-4" />}
      />
      <StatTile
        value={mediumCount}
        label={language === 'uz' ? 'Rejalashtirilgan' : 'Запланировано'}
        color="text-amber-400"
        icon={<Clock className="w-4 h-4" />}
      />
    </div>
  );
}

function StatTile({ value, label, color, icon }: {
  value: number;
  label: string;
  color: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-xl px-3 py-2.5 border"
      style={{ background: 'var(--card-bg)', borderColor: 'var(--border-color)' }}
    >
      <div className={cn('flex items-center gap-1.5 mb-1', color)}>
        {icon}
        <span className="text-xs font-medium">{label}</span>
      </div>
      <div className={cn('text-2xl font-black', color)}>{value}</div>
    </div>
  );
}

// =============================================================================
// History panel
// =============================================================================

function HistoryPanel({ history, language }: {
  history: CachedIrrigationQueue[];
  language: 'uz' | 'ru';
}) {
  const past = [...history].reverse().slice(1, 6); // skip current (last), show previous
  if (!past.length) return null;

  return (
    <div className="mt-4">
      <div className="text-xs font-semibold mb-2 flex items-center gap-1.5" style={{ color: 'var(--fg-muted)' }}>
        <History className="w-3.5 h-3.5" />
        {language === 'uz' ? 'Oldingi hisob-kitoblar' : 'Предыдущие расчёты'}
      </div>
      <div className="space-y-1.5">
        {past.map((entry, i) => (
          <div
            key={i}
            className="flex items-center justify-between px-3 py-2 rounded-lg border text-xs"
            style={{ background: 'var(--card-bg)', borderColor: 'var(--border-color)', color: 'var(--fg-muted)' }}
          >
            <span>{new Date(entry.cachedAt).toLocaleString(language === 'uz' ? 'uz-UZ' : 'ru-RU', {
              day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
            })}</span>
            <span className="text-cyan-400 font-semibold">
              {entry.queue.plots_needing_irrigation}/{entry.queue.total_plots_analyzed}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// =============================================================================
// Error block (same pattern as AgroAISummary)
// =============================================================================

function ErrorBlock({ error, language, onRetry }: {
  error: { message: string; cause?: string; retryAfterSec?: number; hint?: string };
  language: 'uz' | 'ru';
  onRetry: () => void;
}) {
  const isRateLimit = ['rpm', 'tpm', 'rpd', 'billing'].includes(error.cause ?? '');
  const colorClass = isRateLimit ? 'bg-amber-500/10 border-amber-500/30' : 'bg-red-500/10 border-red-500/30';
  const iconColor = isRateLimit ? 'text-amber-400' : 'text-red-400';

  return (
    <div className={cn('rounded-xl border p-4', colorClass)}>
      <div className="flex items-start gap-3 mb-3">
        <AlertTriangle className={cn('w-5 h-5 flex-shrink-0 mt-0.5', iconColor)} />
        <div>
          <p className="text-sm font-semibold mb-1" style={{ color: 'var(--fg-primary)' }}>
            {error.message}
          </p>
          {error.hint && (
            <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>{error.hint}</p>
          )}
        </div>
      </div>
      <button
        onClick={onRetry}
        className={cn(
          'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-opacity',
          isRateLimit
            ? 'bg-amber-500/20 text-amber-300 hover:bg-amber-500/30'
            : 'bg-red-500/20 text-red-300 hover:bg-red-500/30',
        )}
      >
        <RefreshCw className="w-3.5 h-3.5" />
        {language === 'uz' ? 'Qayta urinish' : 'Повторить'}
      </button>
    </div>
  );
}

// =============================================================================
// Main component
// =============================================================================

export const IrrigationQueuePanel: React.FC<IrrigationQueuePanelProps> = ({
  plots, scope, scopeId,
}) => {
  const { language } = useLanguage();
  const {
    queue, isStale, loading, error, configured,
    cachedAt, generate, history, satProgress,
  } = useIrrigationQueue({ scope, scopeId, plots });

  const [historyOpen, setHistoryOpen] = useState(false);

  // Центр карты — берём центр первого доступного плота
  const mapCenter: [number, number] = plots.length > 0
    ? [plots[0].centerCoordinates[1], plots[0].centerCoordinates[0]]
    : [39.0, 65.0];

  // Карта: ищем IrrigationQueueItem для каждого плота
  const queueByPlotId = new Map(
    (queue?.queue ?? []).map(item => [item.plot_id, item]),
  );

  const mapPolygons: MapPolygon[] = plots.map(p => {
    const item = queueByPlotId.get(p.id);
    const name = language === 'uz' ? p.name_uz : p.name_ru;
    if (!item) {
      return { id: p.id, name, coordinates: p.polygon };
    }
    const c = URGENCY_CONFIG[item.urgency];
    return {
      id: p.id,
      name,
      coordinates: p.polygon,
      color: c.hex,
      fillOpacity: 0.45,
      tooltip: (
        <div className="text-xs">
          <div className="font-bold mb-0.5">#{item.rank} — {name}</div>
          <div>{language === 'uz' ? c.label_uz : c.label_ru}</div>
        </div>
      ),
    };
  });

  const plotsById = new Map(plots.map(p => [p.id, p]));

  const T = {
    title: language === 'uz' ? 'Sugʻorish navbati' : 'Очередь полива',
    subtitle: language === 'uz'
      ? 'AI barcha yerlarni tahlil qilib, sugʻorish tartibini tuzadi'
      : 'AI анализирует все участки и составляет порядок полива',
    generateBtn: language === 'uz' ? 'Sugʻorish navbatini hisoblash' : 'Рассчитать очередь полива',
    updateBtn: language === 'uz' ? 'Yangilash' : 'Обновить',
    loading: language === 'uz' ? 'AI tahlil qilmoqda...' : 'AI анализирует...',
    noPlotsMsg: language === 'uz'
      ? 'Tahlil uchun yer uchastkasi yoʻq'
      : 'Нет участков для анализа',
    noApiKey: language === 'uz' ? 'AI-kalit sozlanmagan' : 'AI-ключ не настроен',
    stale: language === 'uz' ? 'Eskirgan maʼlumot' : 'Устаревшие данные',
    cachedFor: language === 'uz' ? 'Kesh:' : 'Кэш:',
    weatherNote: language === 'uz' ? 'Ob-havo:' : 'Погода:',
    history: language === 'uz' ? 'Tarix' : 'История',
  };

  // === NOT CONFIGURED ===
  if (!configured) {
    return (
      <GlassCard>
        <div className="flex items-start gap-4 p-2">
          <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30">
            <AlertTriangle className="w-6 h-6 text-amber-400" />
          </div>
          <div>
            <h3 className="text-base font-semibold mb-1" style={{ color: 'var(--fg-primary)' }}>
              {T.noApiKey}
            </h3>
            <p className="text-sm" style={{ color: 'var(--fg-muted)' }}>
              {language === 'uz'
                ? 'Gemini API kalitini .env faylida VITE_GEMINI_API_KEY sifatida qoʻying.'
                : 'Добавьте VITE_GEMINI_API_KEY в файл .env.'}
            </p>
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank" rel="noopener noreferrer"
              className="text-xs mt-2 inline-block text-emerald-400 hover:underline"
            >
              {language === 'uz' ? 'Bepul kalit olish ↗' : 'Получить ключ бесплатно ↗'}
            </a>
          </div>
        </div>
      </GlassCard>
    );
  }

  // === NO PLOTS ===
  if (plots.length === 0) {
    return (
      <GlassCard>
        <div className="flex items-center gap-3 p-2 text-sm" style={{ color: 'var(--fg-muted)' }}>
          <Droplets className="w-5 h-5 text-cyan-400" />
          {T.noPlotsMsg}
        </div>
      </GlassCard>
    );
  }

  return (
    <GlassCard>
      {/* === Header === */}
      <div className="flex items-start justify-between gap-4 mb-5">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex-shrink-0">
            <Droplets className="w-5 h-5 text-cyan-400" />
          </div>
          <div>
            <h2 className="text-lg font-bold flex items-center gap-2" style={{ color: 'var(--fg-primary)' }}>
              {T.title}
              <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-cyan-500/15 border border-cyan-500/30 text-cyan-400 flex items-center gap-1">
                <Sparkles className="w-3 h-3" /> AI
              </span>
            </h2>
            <p className="text-sm mt-0.5" style={{ color: 'var(--fg-muted)' }}>{T.subtitle}</p>
          </div>
        </div>

        {/* Generate / Update button */}
        <button
          onClick={generate}
          disabled={loading}
          className={cn(
            'flex-shrink-0 flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold',
            'border transition-all active:scale-95',
            loading
              ? 'opacity-60 cursor-not-allowed bg-cyan-500/10 border-cyan-500/30 text-cyan-300'
              : 'bg-cyan-500/20 border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/30',
          )}
        >
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : queue ? (
            <RefreshCw className="w-4 h-4" />
          ) : (
            <Sparkles className="w-4 h-4" />
          )}
          {loading ? T.loading : (queue ? T.updateBtn : T.generateBtn)}
        </button>
      </div>

      {/* === Cache status strip === */}
      {cachedAt && !loading && (
        <div className="flex items-center gap-3 mb-4 text-xs px-3 py-2 rounded-lg border"
          style={{ background: 'var(--card-bg)', borderColor: 'var(--border-color)', color: 'var(--fg-muted)' }}
        >
          <Clock className="w-3.5 h-3.5 flex-shrink-0 text-cyan-400" />
          <span>
            {T.cachedFor}{' '}
            {new Date(cachedAt).toLocaleString(language === 'uz' ? 'uz-UZ' : 'ru-RU', {
              day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
            })}
          </span>
          {isStale && (
            <span className="ml-auto px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/30 text-amber-400 font-semibold">
              {T.stale}
            </span>
          )}
          {!isStale && (
            <span className="ml-auto text-cyan-400">
              {(() => {
                const h = getCacheRemainingHours(cachedAt);
                const m = getCacheRemainingMinutes(cachedAt);
                return h > 0
                  ? (language === 'uz' ? `${h} soat qoldi` : `ещё ${h} ч`)
                  : (language === 'uz' ? `${m} daqiqa qoldi` : `ещё ${m} мин`);
              })()}
            </span>
          )}
        </div>
      )}

      {/* === Loading state === */}
      <AnimatePresence>
        {loading && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex flex-col items-center py-10 gap-4"
          >
            <div className="relative">
              <div className="w-16 h-16 rounded-full bg-cyan-500/10 border-2 border-cyan-500/30 flex items-center justify-center">
                <Droplets className="w-7 h-7 text-cyan-400 animate-pulse" />
              </div>
              <Loader2 className="absolute -top-1 -right-1 w-5 h-5 text-cyan-400 animate-spin" />
            </div>

            {/* Пре-загрузка Sentinel Hub */}
            {satProgress && satProgress.done < satProgress.total && (
              <div className="w-full max-w-sm px-4">
                <div className="flex items-center justify-between mb-1.5 text-xs">
                  <span className="flex items-center gap-1.5" style={{ color: 'var(--fg-primary)' }}>
                    <Leaf className="w-3.5 h-3.5 text-emerald-400" />
                    {language === 'uz' ? 'Sputnik maʼlumotlari yangilanmoqda' : 'Обновляем спутниковые данные'}
                  </span>
                  <span className="text-emerald-400 font-semibold">
                    {satProgress.done}/{satProgress.total}
                  </span>
                </div>
                <div className="w-full h-1.5 rounded-full overflow-hidden bg-emerald-500/10">
                  <motion.div
                    className="h-full bg-gradient-to-r from-emerald-500 to-cyan-500"
                    initial={{ width: 0 }}
                    animate={{
                      width: `${(satProgress.done / Math.max(1, satProgress.total)) * 100}%`,
                    }}
                    transition={{ duration: 0.3 }}
                  />
                </div>
              </div>
            )}

            <div className="text-center">
              <p className="text-sm font-semibold" style={{ color: 'var(--fg-primary)' }}>
                {satProgress && satProgress.done < satProgress.total
                  ? (language === 'uz' ? 'Yangi NDMI / NDVI olinmoqda...' : 'Получаем свежие NDMI / NDVI...')
                  : (language === 'uz' ? 'AI sugʻorish navbatini tuzmoqda...' : 'AI составляет очередь полива...')}
              </p>
              <p className="text-xs mt-1 max-w-md" style={{ color: 'var(--fg-muted)' }}>
                {language === 'uz'
                  ? 'Tuproq namligi, NDMI, ET₀ va ob-havo tahlil qilinmoqda'
                  : 'Анализируется влажность почвы, NDMI, ET₀ и прогноз погоды'}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* === Error === */}
      {error && !loading && (
        <ErrorBlock error={error} language={language} onRetry={generate} />
      )}

      {/* === Queue result === */}
      {queue && !loading && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.3 }}
        >
          {/* Summary stats */}
          <SummaryStats queue={queue} language={language} />

          {/* Weather note */}
          {queue.weather_note && (
            <div className="flex items-start gap-2 mb-4 px-3 py-2 rounded-xl border bg-blue-500/10 border-blue-500/20 text-xs text-blue-300">
              <CloudRain className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span><strong>{T.weatherNote}</strong> {queue.weather_note}</span>
            </div>
          )}

          {/* Map + List layout */}
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
            {/* Mini map with numbered polygons */}
            <div className="lg:col-span-2">
              <div className="rounded-xl overflow-hidden border"
                style={{ borderColor: 'var(--border-color)' }}>
                <LeafletMap
                  center={mapCenter}
                  polygons={mapPolygons}
                  height="320px"
                  fitBounds
                  defaultLayer="hybrid"
                  showLayerSwitcher={false}
                />
              </div>
              {/* Urgency legend */}
              <div className="mt-2 flex flex-wrap gap-2">
                {(Object.entries(URGENCY_CONFIG) as Array<[IrrigationUrgency, typeof URGENCY_CONFIG['critical']]>).map(([key, c]) => (
                  <div key={key} className="flex items-center gap-1 text-xs">
                    <div className="w-2.5 h-2.5 rounded-full" style={{ background: c.hex }} />
                    <span style={{ color: 'var(--fg-muted)' }}>
                      {language === 'uz' ? c.label_uz : c.label_ru}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Ranked list */}
            <div className="lg:col-span-3 space-y-2 max-h-[400px] overflow-y-auto pr-1 custom-scrollbar">
              {queue.queue.length === 0 ? (
                <div className="flex items-center gap-2 text-sm py-8 justify-center"
                  style={{ color: 'var(--fg-muted)' }}>
                  <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                  {language === 'uz'
                    ? 'Barcha yerlar yaxshi namlangan!'
                    : 'Все участки хорошо увлажнены!'}
                </div>
              ) : (
                queue.queue.map(item => (
                  <QueueItemCard
                    key={item.plot_id}
                    item={item}
                    language={language}
                    plotsById={plotsById}
                  />
                ))
              )}
            </div>
          </div>

          {/* Summary caption */}
          <p className="mt-3 text-xs text-center" style={{ color: 'var(--fg-muted)' }}>
            {queue.summary}
          </p>

          {/* History toggle */}
          {history.length > 1 && (
            <div className="mt-4 border-t pt-4" style={{ borderColor: 'var(--border-color)' }}>
              <button
                onClick={() => setHistoryOpen(v => !v)}
                className="flex items-center gap-1.5 text-xs font-semibold hover:underline"
                style={{ color: 'var(--fg-muted)' }}
              >
                <History className="w-3.5 h-3.5" />
                {T.history} ({history.length - 1})
                {historyOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
              <AnimatePresence>
                {historyOpen && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="overflow-hidden"
                  >
                    <HistoryPanel history={history} language={language} />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}
        </motion.div>
      )}

      {/* === Empty state (no queue yet) === */}
      {!queue && !loading && !error && (
        <div className="flex flex-col items-center py-10 gap-3">
          <div className="w-16 h-16 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center">
            <Droplets className="w-8 h-8 text-cyan-400/60" />
          </div>
          <p className="text-sm font-medium" style={{ color: 'var(--fg-muted)' }}>
            {language === 'uz'
              ? 'Sugʻorish navbatini hisoblash uchun yuqoridagi tugmani bosing'
              : 'Нажмите кнопку выше, чтобы рассчитать очередь полива'}
          </p>
          <p className="text-xs text-center max-w-sm" style={{ color: 'var(--fg-muted)' }}>
            {language === 'uz'
              ? `AI ${plots.length} ta yer uchastkasini tahlil qiladi: tuproq namligi, NDMI, ET₀ va yomgʻir prognozi`
              : `AI проанализирует ${plots.length} участков: влажность почвы, NDMI, ET₀ и прогноз осадков`}
          </p>
        </div>
      )}
    </GlassCard>
  );
};
