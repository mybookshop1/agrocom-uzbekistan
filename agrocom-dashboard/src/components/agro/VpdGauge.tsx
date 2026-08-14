import React from 'react';
import { cn } from '../ui/GlassCard';
import type { VpdAnalysis } from '../../utils/agroAnalytics';
import type { CropType } from '../../types';

interface VpdGaugeProps {
  analysis: VpdAnalysis;
  language: 'uz' | 'ru';
  /** Культура — для подписи в шкале */
  crop?: CropType;
  className?: string;
}

// =============================================================
// VpdGauge — горизонтальная шкала VPD с КУЛЬТУРОСПЕЦИФИЧНЫМИ
// зонами, основанная на agroParams.vpdOptimal/Stress/Critical.
//
// Показываются 2 маркера:
//   • основной (peak / current) — насыщенный
//   • daily mean (если есть) — пунктирный, для контекста
//
// Подпись культуры объясняет, что пороги именно для этой культуры
// (т.е. 4.16 kPa для хлопка ≠ катастрофа, для помидора — да).
// =============================================================

const CROP_LABEL: Record<CropType, { uz: string; ru: string }> = {
  cotton: { uz: 'paxta',     ru: 'хлопок' },
  wheat:  { uz: 'bugʻdoy',   ru: 'пшеница' },
  tomato: { uz: 'pomidor',   ru: 'помидор' },
  corn:   { uz: 'makka',     ru: 'кукуруза' },
  rice:   { uz: 'sholi',     ru: 'рис' },
};

export const VpdGauge: React.FC<VpdGaugeProps> = ({ analysis, language, crop, className }) => {
  const {
    vpd_kPa, vpd_daily_mean_kPa, vpd_daily_max_kPa, peakHour,
    level, message_uz, message_ru, thresholds,
  } = analysis;
  
  // Главное значение для отображения: дневное среднее (если есть) или текущее
  const primaryValue = vpd_daily_mean_kPa ?? vpd_kPa;
  // Доп. значение (дневной пик или текущее значение, если приоритетно среднее)
  const secondaryValue = vpd_daily_max_kPa ?? (vpd_daily_mean_kPa != null ? vpd_kPa : null);
  
  // Шкала: от 0 до max(critical+1, secondary+0.5) — чтобы крайние значения были видны
  const min = 0;
  const max = Math.max(thresholds.critical + 1, (secondaryValue ?? 0) + 0.5, 4);
  
  const toPct = (v: number) =>
    Math.max(0, Math.min(100, ((v - min) / (max - min)) * 100));
  
  // Динамические зоны на основе порогов культуры
  const zones = [
    { from: 0, to: thresholds.optimalMin,
      color: '#3B82F6', label: language === 'uz' ? 'Zamburugʻ' : 'Грибки' },
    { from: thresholds.optimalMin, to: thresholds.optimalMax,
      color: '#10B981', label: language === 'uz' ? 'Optimal' : 'Оптимум' },
    { from: thresholds.optimalMax, to: thresholds.stress,
      color: '#FBBF24', label: language === 'uz' ? 'Yengil' : 'Лёгкий' },
    { from: thresholds.stress, to: thresholds.critical,
      color: '#F59E0B', label: language === 'uz' ? 'Stress' : 'Стресс' },
    { from: thresholds.critical, to: max,
      color: '#EF4444', label: language === 'uz' ? 'Kritik' : 'Критично' },
  ];
  
  const message = language === 'uz' ? message_uz : message_ru;
  const cropLabel = crop ? CROP_LABEL[crop][language] : null;
  
  // Метка для главного значения
  const primaryLabel = vpd_daily_mean_kPa != null
    ? (language === 'uz' ? 'Kunlik oʻrtacha' : 'Среднее за день')
    : (language === 'uz' ? 'Hozir' : 'Сейчас');
  // Метка для второстепенного значения (пик или текущий)
  const secondaryLabel = vpd_daily_max_kPa != null
    ? (language === 'uz'
        ? `Pik ${peakHour != null ? `(${String(peakHour).padStart(2, '0')}:00)` : ''}`
        : `Пик ${peakHour != null ? `(${String(peakHour).padStart(2, '0')}:00)` : ''}`)
    : (language === 'uz' ? 'Hozir' : 'Сейчас');
  
  return (
    <div className={cn("space-y-3", className)}>
      {/* Header: title + main value (primary) + secondary value */}
      <div className="flex items-baseline justify-between flex-wrap gap-2">
        <div>
          <div className="text-xs font-medium uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
            VPD — Vapour Pressure Deficit
          </div>
          {cropLabel && (
            <div className="text-[10px] mt-0.5" style={{ color: 'var(--fg-subtle)' }}>
              {language === 'uz'
                ? `${cropLabel} uchun chegaralar`
                : `пороги для культуры: ${cropLabel}`}
            </div>
          )}
        </div>
        <div className="text-right">
          <div className="text-xl font-bold" style={{ color: 'var(--fg-primary)' }}>
            {primaryValue.toFixed(2)}
            <span className="text-xs font-normal ml-1" style={{ color: 'var(--fg-subtle)' }}>kPa</span>
          </div>
          <div className="text-[10px]" style={{ color: 'var(--fg-subtle)' }}>{primaryLabel}</div>
        </div>
      </div>
      
      {/* Bar with zones */}
      <div className="relative pt-2 pb-1">
        <div className="flex h-2.5 rounded-full overflow-hidden">
          {zones.map((z, i) => {
            const w = ((z.to - z.from) / (max - min)) * 100;
            if (w <= 0) return null;
            return (
              <div
                key={i}
                style={{
                  width: `${w}%`,
                  background: z.color,
                  opacity: 0.55,
                }}
              />
            );
          })}
        </div>
        
        {/* Primary marker (daily mean / current) — solid */}
        <div
          className="absolute top-1/2 -translate-y-1/2 w-1 h-5 rounded-sm shadow-lg transition-all duration-500 z-10"
          style={{
            left: `${toPct(primaryValue)}%`,
            background: level === 'safe' ? '#10B981' : level === 'warning' ? '#F59E0B' : '#EF4444',
            boxShadow: '0 0 8px rgba(0,0,0,0.4)',
          }}
          title={`${primaryLabel}: ${primaryValue.toFixed(2)} kPa`}
        />
        
        {/* Secondary marker (peak) — outlined ghost */}
        {secondaryValue != null && Math.abs(secondaryValue - primaryValue) > 0.05 && (
          <div
            className="absolute top-1/2 -translate-y-1/2 w-0.5 h-5 transition-all duration-500"
            style={{
              left: `${toPct(secondaryValue)}%`,
              background: 'transparent',
              borderLeft: '2px dashed rgba(248,250,252,0.7)',
              boxShadow: '0 0 4px rgba(0,0,0,0.5)',
            }}
            title={`${secondaryLabel}: ${secondaryValue.toFixed(2)} kPa`}
          />
        )}
      </div>
      
      {/* Zone labels */}
      <div className="flex justify-between text-[9px] font-medium" style={{ color: 'var(--fg-subtle)' }}>
        {zones.map((z, i) => (
          <span key={i} style={{ color: z.color, opacity: 0.85 }}>{z.label}</span>
        ))}
      </div>
      
      {/* Secondary value (small) */}
      {secondaryValue != null && Math.abs(secondaryValue - primaryValue) > 0.05 && (
        <div className="flex items-center gap-2 text-[11px]" style={{ color: 'var(--fg-muted)' }}>
          <span className="w-3 border-t-2 border-dashed inline-block" style={{ borderColor: 'rgba(148,163,184,0.7)' }} />
          {secondaryLabel}:
          <strong className="font-mono" style={{ color: 'var(--fg-primary)' }}>
            {secondaryValue.toFixed(2)} kPa
          </strong>
        </div>
      )}
      
      {/* Message */}
      <div
        className="text-xs leading-relaxed pt-2 border-t"
        style={{
          color: level === 'safe' ? 'var(--fg-secondary)'
            : level === 'warning' ? '#D97706'
            : '#DC2626',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {message}
      </div>
    </div>
  );
};
