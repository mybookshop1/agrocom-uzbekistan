import React from 'react';
import { motion } from 'framer-motion';
import { type LucideIcon, ChevronRight } from 'lucide-react';
import { cn } from '../ui/GlassCard';
import type { RiskLevel } from '../../utils/agroAnalytics';

// =============================================================
// AgroInsightTile — универсальная карточка для отображения
// агро-показателя на любом уровне (поле/ферма/район/область).
//
// 3 размера: 'compact' | 'default' | 'detailed'
//   - compact:  для списков — иконка + значение + статус
//   - default:  средний — с заголовком, значением, маленьким описанием
//   - detailed: для PlotDetail — полная карточка с действием
// =============================================================

export interface AgroInsightTileProps {
  icon: LucideIcon;
  title: string;
  /** Главное значение (число + единица) */
  value: string;
  /** Описание/единица под значением */
  unit?: string;
  /** Уровень риска */
  level: RiskLevel;
  /** Текст рекомендации (для default/detailed) */
  recommendation?: string;
  /** Доп. лейблы внутри карточки (например "EC: 1.5", "ET₀: 4 mm") */
  metrics?: { label: string; value: string }[];
  size?: 'compact' | 'default' | 'detailed';
  onClick?: () => void;
  className?: string;
  loading?: boolean;
}

// Цветовая палитра по уровню риска — единая для всей системы
export const RISK_COLORS: Record<RiskLevel, {
  bg: string; border: string; text: string; icon: string; pill: string; pillText: string;
}> = {
  safe: {
    bg: 'bg-emerald-500/8',
    border: 'border-emerald-500/30',
    text: 'text-emerald-400',
    icon: 'text-emerald-400',
    pill: 'bg-emerald-500/15',
    pillText: 'text-emerald-400',
  },
  warning: {
    bg: 'bg-amber-500/8',
    border: 'border-amber-500/35',
    text: 'text-amber-400',
    icon: 'text-amber-400',
    pill: 'bg-amber-500/15',
    pillText: 'text-amber-400',
  },
  critical: {
    bg: 'bg-red-500/8',
    border: 'border-red-500/40',
    text: 'text-red-400',
    icon: 'text-red-400',
    pill: 'bg-red-500/15',
    pillText: 'text-red-400',
  },
};

export const RISK_LABELS_UZ: Record<RiskLevel, string> = {
  safe: 'Norma',
  warning: 'Diqqat',
  critical: 'Kritik',
};
export const RISK_LABELS_RU: Record<RiskLevel, string> = {
  safe: 'Норма',
  warning: 'Внимание',
  critical: 'Критично',
};

export const AgroInsightTile: React.FC<AgroInsightTileProps> = ({
  icon: Icon, title, value, unit, level, recommendation, metrics, size = 'default',
  onClick, className, loading,
}) => {
  const c = RISK_COLORS[level];
  
  if (size === 'compact') {
    return (
      <motion.div
        whileHover={onClick ? { scale: 1.02 } : undefined}
        whileTap={onClick ? { scale: 0.98 } : undefined}
        onClick={onClick}
        className={cn(
          "flex items-center gap-3 p-3 rounded-xl border backdrop-blur-md transition-all",
          c.bg, c.border,
          onClick && "cursor-pointer hover:shadow-md",
          loading && "animate-pulse opacity-60",
          className
        )}
      >
        <div className={cn("p-2 rounded-lg flex-shrink-0", c.pill)}>
          <Icon className={cn("w-4 h-4", c.icon)} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-xs font-medium truncate" style={{ color: 'var(--fg-muted)' }}>
            {title}
          </div>
          <div className="flex items-baseline gap-1">
            <span className="text-base font-bold" style={{ color: 'var(--fg-primary)' }}>{value}</span>
            {unit && <span className="text-[10px]" style={{ color: 'var(--fg-subtle)' }}>{unit}</span>}
          </div>
        </div>
        {onClick && <ChevronRight className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--fg-subtle)' }} />}
      </motion.div>
    );
  }
  
  return (
    <motion.div
      whileHover={onClick ? { y: -2 } : undefined}
      onClick={onClick}
      className={cn(
        "p-4 rounded-2xl border backdrop-blur-md transition-all",
        c.bg, c.border,
        onClick && "cursor-pointer hover:shadow-lg",
        loading && "animate-pulse opacity-60",
        className
      )}
    >
      <div className="flex items-start gap-3 mb-3">
        <div className={cn("p-2.5 rounded-xl flex-shrink-0", c.pill)}>
          <Icon className={cn("w-5 h-5", c.icon)} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-xs font-medium uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
            {title}
          </div>
          <div className="flex items-baseline gap-1.5 mt-1">
            <span className="text-2xl font-bold" style={{ color: 'var(--fg-primary)' }}>{value}</span>
            {unit && <span className="text-xs font-medium" style={{ color: 'var(--fg-muted)' }}>{unit}</span>}
          </div>
        </div>
      </div>
      
      {/* Дополнительные метрики (Field Capacity, etc.) */}
      {metrics && metrics.length > 0 && (
        <div className="grid grid-cols-2 gap-2 mb-3">
          {metrics.map((m, i) => (
            <div
              key={i}
              className="px-2 py-1.5 rounded-lg border text-[11px]"
              style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)' }}
            >
              <span style={{ color: 'var(--fg-subtle)' }}>{m.label}: </span>
              <span className="font-semibold" style={{ color: 'var(--fg-primary)' }}>{m.value}</span>
            </div>
          ))}
        </div>
      )}
      
      {recommendation && (
        <div
          className={cn(
            "text-xs leading-relaxed pt-3 border-t",
            size === 'detailed' ? 'text-sm' : ''
          )}
          style={{ color: 'var(--fg-secondary)', borderColor: 'var(--border-subtle)' }}
        >
          {recommendation}
        </div>
      )}
    </motion.div>
  );
};
