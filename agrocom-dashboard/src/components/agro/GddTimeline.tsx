import React from 'react';
import { motion } from 'framer-motion';
import { Sprout, Flower, Apple, Wheat, Bug } from 'lucide-react';
import { cn } from '../ui/GlassCard';
import type { GddAnalysis, GrowthPhase } from '../../utils/agroAnalytics';
import type { CropType } from '../../types';

interface GddTimelineProps {
  analysis: GddAnalysis;
  crop: CropType;
  language: 'uz' | 'ru';
  className?: string;
}

// =============================================================
// GddTimeline — горизонтальный таймлайн фаз развития культуры
// с маркером текущей позиции (по GDD), и иконкой вредителя
// если близок его вылет.
// =============================================================

const PHASE_ICONS: Record<GrowthPhase, React.ComponentType<any>> = {
  sowing: Sprout,
  germination: Sprout,
  vegetative: Sprout,
  flowering: Flower,
  fruiting: Apple,
  maturation: Wheat,
  harvest: Wheat,
};

const PHASE_LABELS_UZ: Record<GrowthPhase, string> = {
  sowing: 'Ekish',
  germination: 'Unish',
  vegetative: 'Vegetatsiya',
  flowering: 'Gullash',
  fruiting: 'Tugun bogʻlash',
  maturation: 'Pishish',
  harvest: 'Yigʻim-terim',
};
const PHASE_LABELS_RU: Record<GrowthPhase, string> = {
  sowing: 'Посев',
  germination: 'Всходы',
  vegetative: 'Вегетация',
  flowering: 'Цветение',
  fruiting: 'Плодообразование',
  maturation: 'Созревание',
  harvest: 'Сбор урожая',
};

// Все фазы для линейки
const ALL_PHASES: GrowthPhase[] = ['sowing', 'germination', 'vegetative', 'flowering', 'fruiting', 'maturation', 'harvest'];

export const GddTimeline: React.FC<GddTimelineProps> = ({ analysis, language, className }) => {
  const labels = language === 'uz' ? PHASE_LABELS_UZ : PHASE_LABELS_RU;
  const currentIdx = ALL_PHASES.indexOf(analysis.currentPhase);
  
  return (
    <div className={cn("space-y-4", className)}>
      {/* Header */}
      <div className="flex items-baseline justify-between flex-wrap gap-2">
        <div>
          <div className="text-xs font-medium uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
            {language === 'uz' ? 'Ekin rivojlanish bosqichi' : 'Фаза развития культуры'}
          </div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-lg font-bold" style={{ color: 'var(--fg-primary)' }}>
              {labels[analysis.currentPhase]}
            </span>
            <span className="text-xs" style={{ color: 'var(--fg-subtle)' }}>
              · GDD {analysis.accumulated}
            </span>
          </div>
        </div>
        {analysis.daysToNextPhase !== null && analysis.daysToNextPhase > 0 && (
          <div className="text-right">
            <div className="text-[10px] uppercase tracking-wider" style={{ color: 'var(--fg-subtle)' }}>
              {language === 'uz' ? 'Keyingi bosqichgacha' : 'До след. фазы'}
            </div>
            <div className="text-sm font-bold text-emerald-400">
              {analysis.daysToNextPhase} {language === 'uz' ? 'kun' : 'дн.'}
            </div>
          </div>
        )}
      </div>
      
      {/* Timeline */}
      <div className="relative pt-1 pb-6">
        {/* Background line */}
        <div className="absolute top-4 left-0 right-0 h-0.5" style={{ background: 'var(--border-default)' }} />
        {/* Active progress */}
        <motion.div
          className="absolute top-4 left-0 h-0.5 bg-gradient-to-r from-emerald-500 to-emerald-400"
          initial={{ width: 0 }}
          animate={{ width: `${(currentIdx / (ALL_PHASES.length - 1)) * 100}%` }}
          transition={{ duration: 1, ease: 'easeOut' }}
        />
        
        {/* Phase markers */}
        <div className="relative grid" style={{ gridTemplateColumns: `repeat(${ALL_PHASES.length}, 1fr)` }}>
          {ALL_PHASES.map((phase, i) => {
            const Icon = PHASE_ICONS[phase];
            const isPast = i < currentIdx;
            const isCurrent = i === currentIdx;
            
            return (
              <div key={phase} className="flex flex-col items-center">
                <motion.div
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ delay: i * 0.05 }}
                  className={cn(
                    "w-9 h-9 rounded-full flex items-center justify-center border-2 transition-all relative z-10",
                    isCurrent
                      ? "bg-emerald-500 border-emerald-300 shadow-[0_0_16px_rgba(16,185,129,0.5)]"
                      : isPast
                      ? "bg-emerald-500/30 border-emerald-500/60"
                      : ""
                  )}
                  style={!isCurrent && !isPast ? {
                    background: 'var(--bg-elevated)',
                    borderColor: 'var(--border-default)',
                  } : undefined}
                >
                  <Icon className={cn("w-4 h-4",
                    isCurrent ? "text-white"
                    : isPast ? "text-emerald-400"
                    : ""
                  )} style={!isCurrent && !isPast ? { color: 'var(--fg-subtle)' } : undefined} />
                </motion.div>
                <span
                  className={cn("mt-2 text-[9px] text-center font-medium leading-tight",
                    isCurrent ? "text-emerald-400" : ""
                  )}
                  style={!isCurrent ? { color: 'var(--fg-muted)' } : undefined}
                >
                  {labels[phase]}
                </span>
              </div>
            );
          })}
        </div>
      </div>
      
      {/* Pest forecast */}
      {analysis.pestETA_days !== null && analysis.pestName_uz && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className={cn(
            "flex items-start gap-3 p-3 rounded-xl border",
            analysis.level === 'critical'
              ? "bg-red-500/10 border-red-500/40"
              : "bg-amber-500/10 border-amber-500/40"
          )}
        >
          <div className={cn(
            "p-2 rounded-lg flex-shrink-0",
            analysis.level === 'critical' ? "bg-red-500/20" : "bg-amber-500/20"
          )}>
            <Bug className={cn("w-4 h-4",
              analysis.level === 'critical' ? "text-red-400" : "text-amber-400"
            )} />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-bold mb-0.5"
              style={{ color: analysis.level === 'critical' ? '#DC2626' : '#D97706' }}>
              {language === 'uz' ? 'Zararkunanda prognozi' : 'Прогноз вредителя'}
            </div>
            <div className="text-sm" style={{ color: 'var(--fg-primary)' }}>
              {language === 'uz' ? analysis.pestName_uz : analysis.pestName_ru}
              {' · '}
              <span className="font-bold">
                {analysis.pestETA_days === 0
                  ? (language === 'uz' ? 'Faol' : 'Активна сейчас')
                  : `${analysis.pestETA_days} ${language === 'uz' ? 'kun' : 'дн.'}`}
              </span>
            </div>
            <div className="text-xs mt-1" style={{ color: 'var(--fg-secondary)' }}>
              {language === 'uz' ? analysis.recommendation_uz : analysis.recommendation_ru}
            </div>
          </div>
        </motion.div>
      )}
    </div>
  );
};
