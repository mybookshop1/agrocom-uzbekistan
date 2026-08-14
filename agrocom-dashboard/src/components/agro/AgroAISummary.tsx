// =============================================================================
// AgroAISummary — UI-компонент AI-агронома (Gemini)
// =============================================================================
// Используется в:
//   - PlotDetail (вкладка "analytics", scope = 'plot')
//   - FarmerDashboard (scope = 'farmer')
//
// Содержит:
//   - Кнопку "Получить AI-сводку" (или "Обновить" если уже есть кэш)
//   - Состояние загрузки / ошибки / отсутствия ключа
//   - Структурированный вывод: Score, Headline, Risks, Recommendations,
//     Yield Forecast, Next 7 days
//   - Свернутую панель истории прошлых сводок
// =============================================================================

import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Sparkles, Brain, Loader2, RefreshCw, AlertTriangle, CheckCircle2, Clock,
  TrendingUp, ListChecks, Calendar, ChevronDown, ChevronUp, History, Info,
  Bug, Droplets, Snowflake, Waves, Leaf, CloudRain, Sprout, Beaker,
  Settings2, Target, ThumbsUp, ThumbsDown, GitMerge, Stethoscope,
} from 'lucide-react';
import { GlassCard, cn } from '../ui/GlassCard';
import { useAgroSummary } from '../../hooks/useAgroSummary';
import { useLanguage } from '../../i18n/LanguageContext';
import { getCacheRemainingHours, type CachedAgroSummary } from '../../services/agroSummaryCache';
import type {
  AgroRisk, AgroRecommendation, AgroSummary, RiskLevel, Priority,
} from '../../services/geminiAgronomist';
import type {
  Plot, AgronomistAdviceCategory, AgronomistReactionKind,
} from '../../types';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../store/DataContext';
import { AgronomistAdviceForm } from '../agronomist/AgronomistAdviceForm';

interface AgroAISummaryProps {
  plots: Plot[];
  scope: 'plot' | 'farmer';
  scopeId: string;
  /** Заголовок объекта (название поля или фермера) — для UI. */
  scopeName?: string;
}

export const AgroAISummary: React.FC<AgroAISummaryProps> = ({
  plots, scope, scopeId, scopeName,
}) => {
  const { language } = useLanguage();
  const {
    summary, isStale, loading, error, configured,
    cachedAt, generate, history,
  } = useAgroSummary({ scope, scopeId, plots });
  
  const [historyOpen, setHistoryOpen] = useState(false);
  
  // === EMPTY STATE: ключ не настроен ===
  if (!configured) {
    return (
      <GlassCard>
        <div className="flex items-start gap-4 p-2">
          <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/30">
            <AlertTriangle className="w-6 h-6 text-amber-400" />
          </div>
          <div className="flex-1">
            <h3 className="text-base font-semibold mb-1" style={{ color: 'var(--fg-primary)' }}>
              {language === 'uz' ? 'AI-agronom sozlanmagan' : 'AI-агроном не настроен'}
            </h3>
            <p className="text-sm leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
              {language === 'uz'
                ? <>Gemini API kalitini <code className="px-1 py-0.5 rounded bg-slate-800/60 text-emerald-300 text-xs">.env</code> faylida <code className="px-1 py-0.5 rounded bg-slate-800/60 text-emerald-300 text-xs">VITE_GEMINI_API_KEY</code> sifatida sozlang.</>
                : <>Настройте API-ключ Gemini в <code className="px-1 py-0.5 rounded bg-slate-800/60 text-emerald-300 text-xs">.env</code> как <code className="px-1 py-0.5 rounded bg-slate-800/60 text-emerald-300 text-xs">VITE_GEMINI_API_KEY</code>.</>}
            </p>
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs mt-2 inline-block text-emerald-400 hover:text-emerald-300 underline"
            >
              {language === 'uz' ? 'Bepul kalit olish ↗' : 'Получить ключ бесплатно ↗'}
            </a>
          </div>
        </div>
      </GlassCard>
    );
  }
  
  // === HEADER + BUTTON ===
  return (
    <GlassCard className="overflow-hidden">
      {/* HEADER */}
      <div className="flex items-start justify-between gap-4 mb-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-gradient-to-br from-purple-500/20 to-pink-500/20 border border-purple-500/30 relative">
            <Brain className="w-6 h-6 text-purple-300" />
            <Sparkles className="w-3 h-3 text-pink-300 absolute -top-1 -right-1" />
          </div>
          <div>
            <h2 className="text-xl font-bold flex items-center gap-2" style={{ color: 'var(--fg-primary)' }}>
              {language === 'uz' ? 'AI-agronom' : 'AI-агроном'}
              <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-purple-500/20 text-purple-300 border border-purple-500/30 font-mono uppercase tracking-wider">
                Gemini
              </span>
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--fg-muted)' }}>
              {language === 'uz'
                ? `Sun'iy intellekt sizning ma'lumotlaringizni tahlil qiladi va tavsiyalar beradi`
                : 'Искусственный интеллект анализирует ваши данные и даёт рекомендации'}
              {scopeName && ` · ${scopeName}`}
            </p>
          </div>
        </div>
        
        <div className="flex items-center gap-2">
          {history.length > 0 && (
            <button
              onClick={() => setHistoryOpen(o => !o)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border transition-colors hover:bg-slate-700/30"
              style={{ borderColor: 'var(--border-default)', color: 'var(--fg-muted)' }}
              title={language === 'uz' ? 'Avvalgi tahlillar' : 'Прошлые сводки'}
            >
              <History className="w-3.5 h-3.5" />
              {history.length}
              {historyOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
          
          <button
            onClick={generate}
            disabled={loading || plots.length === 0}
            className={cn(
              'flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold shadow-lg transition-all',
              'bg-gradient-to-r from-purple-500 to-pink-500 text-white',
              'hover:shadow-xl hover:shadow-purple-500/30 hover:scale-[1.02]',
              'disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100',
            )}
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {language === 'uz' ? 'Tahlil qilmoqda...' : 'Анализирует...'}
              </>
            ) : summary ? (
              <>
                <RefreshCw className="w-4 h-4" />
                {language === 'uz' ? 'Yangilash' : 'Обновить'}
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                {language === 'uz' ? 'AI-tahlilni olish' : 'Получить AI-сводку'}
              </>
            )}
          </button>
        </div>
      </div>
      
      {/* CACHE/STALE BADGE */}
      {summary && cachedAt && (
        <div className="flex items-center gap-2 mb-4 text-xs" style={{ color: 'var(--fg-subtle)' }}>
          <Clock className="w-3 h-3" />
          {language === 'uz' ? 'Tahlil sanasi:' : 'Анализ от:'}{' '}
          <strong style={{ color: 'var(--fg-muted)' }}>
            {new Date(cachedAt).toLocaleString(language === 'uz' ? 'uz-UZ' : 'ru-RU')}
          </strong>
          {!isStale && (
            <span className="text-emerald-400">
              · {language === 'uz' ? 'Yangi' : 'Актуально'}
              {' '}({getCacheRemainingHours(cachedAt)}{language === 'uz' ? 'h qoldi' : 'ч осталось'})
            </span>
          )}
          {isStale && (
            <span className="text-amber-400">
              · {language === 'uz' ? "Eskirgan — yangilash tavsiya etiladi" : 'Устарело — рекомендуется обновить'}
            </span>
          )}
        </div>
      )}
      
      {/* ERROR */}
      {error && (
        <ErrorBlock error={error} language={language} onRetry={generate} />
      )}
      
      {/* EMPTY: нет сводки и нет загрузки */}
      {!summary && !loading && !error && (
        <div className="text-center py-10 px-4 rounded-xl border border-dashed"
          style={{ borderColor: 'var(--border-default)' }}>
          <Brain className="w-12 h-12 mx-auto mb-3 text-purple-400/60" />
          <p className="text-sm font-medium" style={{ color: 'var(--fg-primary)' }}>
            {language === 'uz' ? 'Hali tahlil qilinmagan' : 'Анализ ещё не получен'}
          </p>
          <p className="text-xs mt-1 max-w-md mx-auto" style={{ color: 'var(--fg-muted)' }}>
            {language === 'uz'
              ? "AI sensorlar, ob-havo, sun'iy yo'ldosh va kundalik ma'lumotlaringizni o'rganadi va shaxsiy tavsiyalar beradi."
              : 'AI изучит ваши датчики, погоду, спутник и дневник работ и даст персональные рекомендации.'}
          </p>
        </div>
      )}
      
      {/* LOADING SKELETON */}
      {loading && !summary && (
        <div className="space-y-3 py-6">
          <div className="flex items-center gap-3">
            <Loader2 className="w-6 h-6 text-purple-400 animate-spin" />
            <div>
              <p className="text-sm font-medium" style={{ color: 'var(--fg-primary)' }}>
                {language === 'uz' ? "AI ma'lumotlaringizni tahlil qilmoqda" : 'AI анализирует ваши данные'}
              </p>
              <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                {language === 'uz' ? '15-30 soniya kerak boʻladi...' : 'Это займёт 15-30 секунд...'}
              </p>
            </div>
          </div>
          <div className="space-y-2 mt-4">
            {['sensor', 'weather', 'satellite', 'activity', 'recommend'].map((k, i) => (
              <motion.div
                key={k}
                initial={{ opacity: 0.3 }}
                animate={{ opacity: [0.3, 0.7, 0.3] }}
                transition={{ duration: 1.5, delay: i * 0.2, repeat: Infinity }}
                className="h-2 rounded-full"
                style={{ background: 'var(--bg-elevated)', width: `${100 - i * 12}%` }}
              />
            ))}
          </div>
        </div>
      )}
      
      {/* === MAIN CONTENT === */}
      {summary && (
        <SummaryContent
          summary={summary}
          language={language}
          /* Для plot-scope разрешаем агроному реагировать на каждую AI-рекомендацию.
             Для farmer-scope скрываем — там нет одного "целевого" плота. */
          reactionContext={
            scope === 'plot' && plots.length === 1
              ? { plotId: plots[0].id, farmId: plots[0].farmId }
              : undefined
          }
        />
      )}
      
      {/* === HISTORY DROPDOWN === */}
      <AnimatePresence>
        {historyOpen && history.length > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden mt-6 pt-4 border-t"
            style={{ borderColor: 'var(--border-default)' }}
          >
            <h4 className="text-sm font-semibold mb-3 flex items-center gap-2" style={{ color: 'var(--fg-primary)' }}>
              <History className="w-4 h-4 text-purple-400" />
              {language === 'uz' ? 'Avvalgi AI-tahlillar' : 'История AI-сводок'}
            </h4>
            <div className="space-y-2">
              {[...history].reverse().map((h, idx) => (
                <HistoryItem key={`${h.cachedAt}-${idx}`} entry={h} language={language} />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      
      {/* PRIVACY DISCLAIMER */}
      <div className="mt-4 pt-3 border-t flex items-center gap-2 text-[10px]"
        style={{ borderColor: 'var(--border-subtle)', color: 'var(--fg-subtle)' }}>
        <Info className="w-3 h-3" />
        {language === 'uz'
          ? "Bepul rejada Google maʼlumotlardan model trening uchun foydalanishi mumkin. Maxfiy maʼlumotlarni kiritmang."
          : 'На бесплатном тарифе Google может использовать данные для обучения модели. Не вводите конфиденциальные данные.'}
      </div>
    </GlassCard>
  );
};

// =============================================================================
// ErrorBlock — детальная ошибка с подсказкой и таймером retry
// =============================================================================

const ErrorBlock: React.FC<{
  error: { message: string; cause?: string; retryAfterSec?: number; hint?: string };
  language: 'uz' | 'ru';
  onRetry: () => void;
}> = ({ error, language, onRetry }) => {
  const [secondsLeft, setSecondsLeft] = useState<number>(error.retryAfterSec ?? 0);
  
  useEffect(() => {
    setSecondsLeft(error.retryAfterSec ?? 0);
  }, [error.retryAfterSec]);
  
  useEffect(() => {
    if (secondsLeft <= 0) return;
    const t = setInterval(() => setSecondsLeft(s => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [secondsLeft > 0]);
  
  const isRateLimit = error.cause === 'rpm' || error.cause === 'tpm' || error.cause === 'rpd' || error.cause === 'billing';
  const colorClass = isRateLimit
    ? 'bg-amber-500/10 border-amber-500/30'
    : 'bg-red-500/10 border-red-500/30';
  const textClass = isRateLimit ? 'text-amber-300' : 'text-red-300';
  const iconClass = isRateLimit ? 'text-amber-400' : 'text-red-400';
  
  return (
    <div className={cn('mb-4 px-4 py-3 rounded-lg border', colorClass)}>
      <div className="flex items-start gap-3">
        <AlertTriangle className={cn('w-5 h-5 flex-shrink-0 mt-0.5', iconClass)} />
        <div className="flex-1 min-w-0">
          <p className={cn('text-sm font-semibold', textClass)}>{error.message}</p>
          {error.hint && (
            <p className="text-xs mt-1.5 leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
              {error.hint}
            </p>
          )}
          {secondsLeft > 0 && (
            <div className="mt-2 flex items-center gap-2">
              <Clock className="w-3 h-3 text-amber-400" />
              <span className="text-xs font-mono text-amber-300">
                {language === 'uz' ? 'Kuting' : 'Подождите'}: <strong>{secondsLeft}s</strong>
              </span>
            </div>
          )}
          {(error.cause === 'rpm' || error.cause === 'server') && secondsLeft === 0 && (
            <button
              onClick={onRetry}
              className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border border-amber-500/40 text-amber-300 hover:bg-amber-500/15 transition-colors"
            >
              <RefreshCw className="w-3 h-3" />
              {language === 'uz' ? "Qayta urinib koʻring" : 'Повторить попытку'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

// =============================================================================
// SummaryContent — рендер реального ответа AI
// =============================================================================

interface ReactionContext {
  plotId: string;
  farmId: string | null;
}

const SummaryContent: React.FC<{
  summary: AgroSummary;
  language: 'uz' | 'ru';
  reactionContext?: ReactionContext;
}> = ({
  summary, language, reactionContext,
}) => {
  const colorMap = {
    green: { bg: 'from-emerald-500/20 to-emerald-600/5', text: 'text-emerald-400', border: 'border-emerald-500/30', ring: 'ring-emerald-500/40' },
    amber: { bg: 'from-amber-500/20 to-amber-600/5', text: 'text-amber-400', border: 'border-amber-500/30', ring: 'ring-amber-500/40' },
    red:   { bg: 'from-red-500/20 to-red-600/5', text: 'text-red-400', border: 'border-red-500/30', ring: 'ring-red-500/40' },
  };
  const c = colorMap[summary.overall_color];
  
  return (
    <div className="space-y-6">
      {/* === OVERALL SCORE + HEADLINE === */}
      <div className={cn(
        'rounded-2xl p-5 border bg-gradient-to-br',
        c.bg, c.border,
      )}>
        <div className="flex items-center gap-5 flex-wrap">
          {/* Score circle */}
          <div className={cn(
            'flex items-center justify-center w-20 h-20 rounded-full ring-4 flex-shrink-0',
            c.ring,
          )} style={{ background: 'var(--bg-elevated)' }}>
            <div className="text-center">
              <div className={cn('text-2xl font-extrabold leading-none', c.text)}>
                {summary.overall_score}
              </div>
              <div className="text-[9px] uppercase tracking-wider mt-0.5" style={{ color: 'var(--fg-subtle)' }}>
                /100
              </div>
            </div>
          </div>
          {/* Label + headline */}
          <div className="flex-1 min-w-[200px]">
            <div className={cn('text-xs uppercase tracking-wider font-bold mb-1', c.text)}>
              {summary.overall_label}
            </div>
            <p className="text-base font-semibold leading-snug" style={{ color: 'var(--fg-primary)' }}>
              {summary.headline}
            </p>
          </div>
        </div>
        <p className="text-sm mt-4 leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
          {summary.condition_summary}
        </p>
      </div>
      
      {/* === YIELD FORECAST === */}
      <YieldForecastCard yf={summary.yield_forecast} language={language} />
      
      {/* === RISKS === */}
      {summary.risks.length > 0 && (
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wider mb-3 flex items-center gap-2" style={{ color: 'var(--fg-primary)' }}>
            <AlertTriangle className="w-4 h-4 text-red-400" />
            {language === 'uz' ? `Aniqlangan xavflar (${summary.risks.length})` : `Обнаруженные риски (${summary.risks.length})`}
          </h3>
          <div className="space-y-2">
            {summary.risks.map((r, i) => (
              <RiskCard key={i} risk={r} language={language} />
            ))}
          </div>
        </div>
      )}
      
      {/* === RECOMMENDATIONS === */}
      {summary.recommendations.length > 0 && (
        <div>
          <h3 className="text-sm font-bold uppercase tracking-wider mb-3 flex items-center gap-2" style={{ color: 'var(--fg-primary)' }}>
            <ListChecks className="w-4 h-4 text-emerald-400" />
            {language === 'uz' ? `Tavsiyalar (${summary.recommendations.length})` : `Рекомендации (${summary.recommendations.length})`}
          </h3>
          <div className="space-y-2">
            {summary.recommendations.map((rec, i) => (
              <RecommendationCard
                key={i}
                rec={rec}
                index={i + 1}
                language={language}
                reactionContext={reactionContext}
                summaryGeneratedAt={summary.generated_at}
              />
            ))}
          </div>
        </div>
      )}
      
      {/* === NEXT 7 DAYS === */}
      {summary.next_7_days.length > 0 && (
        <div className="rounded-xl border p-4"
          style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-default)' }}>
          <h3 className="text-sm font-bold uppercase tracking-wider mb-3 flex items-center gap-2" style={{ color: 'var(--fg-primary)' }}>
            <Calendar className="w-4 h-4 text-blue-400" />
            {language === 'uz' ? "Yaqin 7 kunda" : 'Ближайшие 7 дней'}
          </h3>
          <ol className="space-y-2 list-none">
            {summary.next_7_days.map((task, i) => (
              <li key={i} className="flex items-start gap-3">
                <span className="flex-shrink-0 w-5 h-5 rounded-full bg-blue-500/20 border border-blue-500/40 text-blue-300 text-[10px] font-bold flex items-center justify-center mt-0.5">
                  {i + 1}
                </span>
                <span className="text-sm leading-relaxed" style={{ color: 'var(--fg-primary)' }}>
                  {task}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
      
      {/* === DATA GAPS === */}
      {summary.data_gaps && summary.data_gaps.length > 0 && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
          <div className="flex items-start gap-2">
            <Info className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
            <div className="text-xs">
              <strong className="text-amber-300 block mb-1">
                {language === 'uz' ? "Yetishmayotgan ma'lumotlar:" : 'Недостающие данные:'}
              </strong>
              <ul className="list-disc pl-4 space-y-0.5" style={{ color: 'var(--fg-muted)' }}>
                {summary.data_gaps.map((g, i) => <li key={i}>{g}</li>)}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// =============================================================================
// Mini-cards
// =============================================================================

const RISK_LEVEL_COLORS: Record<RiskLevel, { bg: string; border: string; text: string; label: { uz: string; ru: string } }> = {
  low:      { bg: 'bg-blue-500/10',    border: 'border-blue-500/30',    text: 'text-blue-300',    label: { uz: 'Past',    ru: 'Низкий' } },
  medium:   { bg: 'bg-amber-500/10',   border: 'border-amber-500/30',   text: 'text-amber-300',   label: { uz: "O'rta",   ru: 'Средний' } },
  high:     { bg: 'bg-orange-500/10',  border: 'border-orange-500/30',  text: 'text-orange-300',  label: { uz: 'Yuqori',  ru: 'Высокий' } },
  critical: { bg: 'bg-red-500/10',     border: 'border-red-500/30',     text: 'text-red-300',     label: { uz: 'Tanqidiy',ru: 'Критичный' } },
};

const RISK_ICONS: Record<AgroRisk['category'], React.FC<{ className?: string }>> = {
  disease: Bug, pest: Sprout, water: Droplets, frost: Snowflake,
  salinity: Waves, nutrient: Beaker, weather: CloudRain, other: Info,
};

const RiskCard: React.FC<{ risk: AgroRisk; language: 'uz' | 'ru' }> = ({ risk, language }) => {
  const c = RISK_LEVEL_COLORS[risk.level];
  const Icon = RISK_ICONS[risk.category];
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn('rounded-xl border p-3 backdrop-blur-sm', c.bg, c.border)}
    >
      <div className="flex items-start gap-3">
        <div className={cn('p-2 rounded-lg flex-shrink-0', c.bg, c.border, 'border')}>
          <Icon className={cn('w-4 h-4', c.text)} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <h4 className="text-sm font-bold" style={{ color: 'var(--fg-primary)' }}>
              {risk.title}
            </h4>
            <span className={cn(
              'text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border',
              c.text, c.border, c.bg,
            )}>
              {c.label[language]}
            </span>
          </div>
          <p className="text-xs mb-2 leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
            {risk.explanation}
          </p>
          <div className="flex items-start gap-1.5 text-xs">
            <Settings2 className="w-3 h-3 mt-0.5 flex-shrink-0" style={{ color: 'var(--fg-subtle)' }} />
            <span style={{ color: 'var(--fg-primary)' }}>
              <strong>{language === 'uz' ? "Tavsiya:" : 'Совет:'}</strong> {risk.recommendation}
            </span>
          </div>
        </div>
      </div>
    </motion.div>
  );
};

const PRIORITY_COLORS: Record<Priority, { ring: string; text: string; label: { uz: string; ru: string } }> = {
  low:    { ring: 'ring-slate-500/40',  text: 'text-slate-400',  label: { uz: 'Past',    ru: 'Низкий' } },
  medium: { ring: 'ring-blue-500/40',   text: 'text-blue-400',   label: { uz: "O'rta",   ru: 'Средний' } },
  high:   { ring: 'ring-amber-500/40',  text: 'text-amber-400',  label: { uz: 'Yuqori',  ru: 'Высокий' } },
  urgent: { ring: 'ring-red-500/40',    text: 'text-red-400',    label: { uz: 'Shoshilinch', ru: 'Срочно' } },
};

const REC_ICONS: Record<AgroRecommendation['category'], React.FC<{ className?: string }>> = {
  irrigation: Droplets, fertilization: Leaf, pest_control: Bug, disease_treatment: Beaker,
  sowing: Sprout, tillage: Settings2, harvest: Target, monitoring: Brain, other: Info,
};

const RecommendationCard: React.FC<{
  rec: AgroRecommendation;
  index: number;
  language: 'uz' | 'ru';
  reactionContext?: ReactionContext;
  summaryGeneratedAt: string;
}> = ({
  rec, index, language, reactionContext, summaryGeneratedAt,
}) => {
  const p = PRIORITY_COLORS[rec.priority];
  const Icon = REC_ICONS[rec.category];
  return (
    <motion.div
      initial={{ opacity: 0, x: -8 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: index * 0.05 }}
      className="rounded-xl border p-3 flex gap-3"
      style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-default)' }}
    >
      <div className={cn(
        'flex-shrink-0 w-9 h-9 rounded-lg flex items-center justify-center ring-2',
        p.ring,
      )} style={{ background: 'var(--bg-base)' }}>
        <Icon className={cn('w-4 h-4', p.text)} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1 flex-wrap">
          <span className="text-xs font-mono font-bold" style={{ color: 'var(--fg-subtle)' }}>
            #{index}
          </span>
          <h4 className="text-sm font-bold" style={{ color: 'var(--fg-primary)' }}>
            {rec.action}
          </h4>
          <span className={cn(
            'text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border ring-1',
            p.text, p.ring,
          )}>
            {p.label[language]}
          </span>
        </div>
        <p className="text-xs mb-2 leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
          {rec.details}
        </p>
        <div className="flex items-center gap-3 text-[10px] flex-wrap">
          <span className="flex items-center gap-1" style={{ color: 'var(--fg-subtle)' }}>
            <Clock className="w-3 h-3" /> {rec.timeline}
          </span>
          <span className="flex items-center gap-1 text-emerald-400">
            <TrendingUp className="w-3 h-3" /> {rec.expected_impact}
          </span>
        </div>

        {/* Реакции агронома (только когда scope=plot и пользователь = agronomist) */}
        {reactionContext && (
          <AgronomistReactionButtons
            rec={rec}
            language={language}
            reactionContext={reactionContext}
            summaryGeneratedAt={summaryGeneratedAt}
          />
        )}
      </div>
    </motion.div>
  );
};

const YieldForecastCard: React.FC<{
  yf: AgroSummary['yield_forecast'];
  language: 'uz' | 'ru';
}> = ({ yf, language }) => {
  const vsTargetMeta = {
    above:    { text: 'text-emerald-400', icon: ThumbsUp,   label: { uz: 'Rejadan ortiq', ru: 'Выше плана' } },
    on_track: { text: 'text-blue-400',    icon: Target,     label: { uz: 'Rejada',        ru: 'По плану' } },
    below:    { text: 'text-red-400',     icon: ThumbsDown, label: { uz: 'Rejadan past',  ru: 'Ниже плана' } },
    no_target:{ text: 'text-slate-400',   icon: Info,       label: { uz: 'Reja yoʻq',     ru: 'План не задан' } },
  };
  const meta = vsTargetMeta[yf.vs_target ?? 'no_target'];
  const Icon = meta.icon;
  
  return (
    <div className="rounded-xl border p-4"
      style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-default)' }}>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-3">
        <h3 className="text-sm font-bold uppercase tracking-wider flex items-center gap-2" style={{ color: 'var(--fg-primary)' }}>
          <TrendingUp className="w-4 h-4 text-emerald-400" />
          {language === 'uz' ? 'Hosil prognozi' : 'Прогноз урожайности'}
        </h3>
        <div className={cn('flex items-center gap-1.5 text-xs font-semibold', meta.text)}>
          <Icon className="w-3.5 h-3.5" />
          {meta.label[language]}
        </div>
      </div>
      
      <div className="grid grid-cols-3 gap-3 mb-3">
        <div className="text-center">
          <div className="text-2xl font-extrabold text-emerald-400">{yf.predicted_centners_per_ha.toFixed(0)}</div>
          <div className="text-[10px] mt-0.5" style={{ color: 'var(--fg-subtle)' }}>
            {language === 'uz' ? 's/ga prognoz' : 'ц/га прогноз'}
          </div>
        </div>
        {yf.target_centners_per_ha != null && (
          <div className="text-center">
            <div className="text-2xl font-extrabold" style={{ color: 'var(--fg-primary)' }}>
              {yf.target_centners_per_ha}
            </div>
            <div className="text-[10px] mt-0.5" style={{ color: 'var(--fg-subtle)' }}>
              {language === 'uz' ? 's/ga reja' : 'ц/га план'}
            </div>
          </div>
        )}
        <div className="text-center">
          <div className="text-2xl font-extrabold text-blue-400">{yf.confidence_pct}%</div>
          <div className="text-[10px] mt-0.5" style={{ color: 'var(--fg-subtle)' }}>
            {language === 'uz' ? 'ishonch' : 'уверенность'}
          </div>
        </div>
      </div>
      
      {(yf.positive_factors.length > 0 || yf.negative_factors.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-3 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
          {yf.positive_factors.length > 0 && (
            <div>
              <div className="text-[10px] uppercase tracking-wider font-bold text-emerald-400 mb-1.5 flex items-center gap-1">
                <ThumbsUp className="w-3 h-3" />
                {language === 'uz' ? 'Ijobiy omillar' : 'Положительные факторы'}
              </div>
              <ul className="space-y-1">
                {yf.positive_factors.map((f, i) => (
                  <li key={i} className="text-xs flex items-start gap-1.5" style={{ color: 'var(--fg-primary)' }}>
                    <CheckCircle2 className="w-3 h-3 text-emerald-400 flex-shrink-0 mt-0.5" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {yf.negative_factors.length > 0 && (
            <div>
              <div className="text-[10px] uppercase tracking-wider font-bold text-red-400 mb-1.5 flex items-center gap-1">
                <ThumbsDown className="w-3 h-3" />
                {language === 'uz' ? 'Salbiy omillar' : 'Отрицательные факторы'}
              </div>
              <ul className="space-y-1">
                {yf.negative_factors.map((f, i) => (
                  <li key={i} className="text-xs flex items-start gap-1.5" style={{ color: 'var(--fg-primary)' }}>
                    <AlertTriangle className="w-3 h-3 text-red-400 flex-shrink-0 mt-0.5" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// =============================================================================
// HistoryItem — раскрывающийся элемент истории
// =============================================================================

const HistoryItem: React.FC<{
  entry: CachedAgroSummary;
  language: 'uz' | 'ru';
}> = ({ entry, language }) => {
  const [open, setOpen] = useState(false);
  const colorMap = {
    green: 'text-emerald-400',
    amber: 'text-amber-400',
    red:   'text-red-400',
  };
  return (
    <div className="rounded-lg border" style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-default)' }}>
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center gap-3 p-3 text-left hover:bg-slate-700/20 transition-colors rounded-lg"
      >
        <span className={cn('text-lg font-bold flex-shrink-0', colorMap[entry.summary.overall_color])}>
          {entry.summary.overall_score}
        </span>
        <div className="flex-1 min-w-0">
          <div className="text-xs font-medium truncate" style={{ color: 'var(--fg-primary)' }}>
            {entry.summary.headline}
          </div>
          <div className="text-[10px] mt-0.5" style={{ color: 'var(--fg-subtle)' }}>
            {new Date(entry.cachedAt).toLocaleString(language === 'uz' ? 'uz-UZ' : 'ru-RU')}
            {' · '}{entry.summary.recommendations.length} {language === 'uz' ? 'tavsiya' : 'реком.'}
            {' · '}{entry.summary.risks.length} {language === 'uz' ? 'xavf' : 'риск.'}
          </div>
        </div>
        {open ? <ChevronUp className="w-4 h-4" style={{ color: 'var(--fg-subtle)' }} /> : <ChevronDown className="w-4 h-4" style={{ color: 'var(--fg-subtle)' }} />}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden border-t"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="p-3">
              <p className="text-xs leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
                {entry.summary.condition_summary}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

// =============================================================================
// AgronomistReactionButtons — кнопки "Согласен / Не согласен / Дополнить"
// =============================================================================
// Видны только агроному, у которого этот фермер в `assignedFarmIds`.
// Если у плота нет владельца (farmId === null) — кнопки не показываем
// (нет фермера, для которого совет имел бы адресата).
// Также показываем счётчик уже-оставленных на этой рекомендации реакций
// для всех ролей (как индикатор активности агронома).

// Mapping из AI-категории в нашу AgronomistAdviceCategory
const AI_TO_ADVICE_CATEGORY: Record<AgroRecommendation['category'], AgronomistAdviceCategory> = {
  irrigation: 'irrigation',
  fertilization: 'fertilization',
  pest_control: 'pest_control',
  disease_treatment: 'disease_treatment',
  sowing: 'sowing',
  tillage: 'tillage',
  harvest: 'harvest',
  monitoring: 'monitoring',
  other: 'general',
};

const AgronomistReactionButtons: React.FC<{
  rec: AgroRecommendation;
  language: 'uz' | 'ru';
  reactionContext: ReactionContext;
  summaryGeneratedAt: string;
}> = ({ rec, language, reactionContext, summaryGeneratedAt }) => {
  const { user } = useAuth();
  const data = useData();
  const [formKind, setFormKind] = useState<AgronomistReactionKind | null>(null);

  const canReact = !!user
    && user.role === 'agronomist'
    && !!reactionContext.farmId
    && (user.assignedFarmIds?.includes(reactionContext.farmId) ?? false);

  // Существующие реакции на ЭТУ AI-рекомендацию (в рамках этого summary).
  // Сравниваем по тексту action — это устойчиво, т.к. иначе нужно было бы
  // хранить index, который меняется при перегенерации.
  const existingReactions = data
    .getAdviceForPlot(reactionContext.plotId)
    .filter(a =>
      a.aiReaction
      && a.aiReaction.aiSummaryGeneratedAt === summaryGeneratedAt
      && a.aiReaction.aiAction === rec.action
    );

  const myReactionKind = user
    ? existingReactions.find(a => a.agronomistId === user.id)?.aiReaction?.kind
    : undefined;

  const counts: Record<AgronomistReactionKind, number> = { agree: 0, disagree: 0, augment: 0 };
  for (const r of existingReactions) {
    if (r.aiReaction) counts[r.aiReaction.kind]++;
  }
  const totalReactions = counts.agree + counts.disagree + counts.augment;

  // Не показываем секцию вообще, если нет ни прав отвечать, ни существующих реакций.
  if (!canReact && totalReactions === 0) return null;

  const buttons: Array<{
    kind: AgronomistReactionKind;
    icon: React.FC<{ className?: string }>;
    label: { uz: string; ru: string };
    activeColor: string;
    hoverColor: string;
  }> = [
    {
      kind: 'agree',
      icon: ThumbsUp,
      label: { uz: 'Tasdiqlayman', ru: 'Согласен' },
      activeColor: 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300',
      hoverColor: 'hover:border-emerald-500/40 hover:text-emerald-300',
    },
    {
      kind: 'disagree',
      icon: ThumbsDown,
      label: { uz: 'Rozi emasman', ru: 'Не согласен' },
      activeColor: 'bg-red-500/20 border-red-500/40 text-red-300',
      hoverColor: 'hover:border-red-500/40 hover:text-red-300',
    },
    {
      kind: 'augment',
      icon: GitMerge,
      label: { uz: "Toʻldiraman", ru: 'Дополняю' },
      activeColor: 'bg-purple-500/20 border-purple-500/40 text-purple-300',
      hoverColor: 'hover:border-purple-500/40 hover:text-purple-300',
    },
  ];

  return (
    <>
      <div className="mt-3 pt-2.5 border-t border-slate-700/40 flex items-center gap-2 flex-wrap">
        <span className="text-[10px] uppercase tracking-wider flex items-center gap-1" style={{ color: 'var(--fg-subtle)' }}>
          <Stethoscope className="w-3 h-3" />
          {language === 'uz' ? 'Agronom:' : 'Агроном:'}
        </span>

        {canReact ? (
          // Режим ввода: 3 кнопки реакции
          buttons.map(b => {
            const Icon = b.icon;
            const isMine = myReactionKind === b.kind;
            return (
              <button
                key={b.kind}
                type="button"
                onClick={() => setFormKind(b.kind)}
                className={cn(
                  'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-all',
                  isMine
                    ? b.activeColor
                    : `bg-slate-800/40 border-slate-700/50 text-slate-400 ${b.hoverColor}`
                )}
                title={isMine
                  ? (language === 'uz' ? 'Reaksiyangizni tahrirlash' : 'Изменить вашу реакцию')
                  : b.label[language]}
              >
                <Icon className="w-3 h-3" />
                <span>{b.label[language]}</span>
                {counts[b.kind] > 0 && (
                  <span className="ml-1 text-[10px] font-mono opacity-80">{counts[b.kind]}</span>
                )}
              </button>
            );
          })
        ) : (
          // Режим просмотра: бейджи с числами реакций
          buttons.map(b => {
            if (counts[b.kind] === 0) return null;
            const Icon = b.icon;
            return (
              <span
                key={b.kind}
                className={cn(
                  'inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-medium',
                  b.activeColor.replace('bg-', 'bg-').replace('/20', '/10'),
                )}
              >
                <Icon className="w-3 h-3" />
                {counts[b.kind]}
              </span>
            );
          })
        )}
      </div>

      {/* Форма ввода реакции */}
      {formKind && user && (
        <AgronomistAdviceForm
          plotId={reactionContext.plotId}
          agronomistId={user.id}
          agronomistName={user.name}
          prefillReaction={{
            kind: formKind,
            aiAction: rec.action,
            aiCategory: rec.category,
            aiSummaryGeneratedAt: summaryGeneratedAt,
            suggestedCategory: AI_TO_ADVICE_CATEGORY[rec.category],
          }}
          onClose={() => setFormKind(null)}
        />
      )}
    </>
  );
};
