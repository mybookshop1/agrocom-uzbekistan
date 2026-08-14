import React from 'react';
import { type LucideIcon } from 'lucide-react';

interface SensorGaugeProps {
  label: string;
  value: number;
  unit: string;
  min: number;
  max: number;
  optimalMin: number;
  optimalMax: number;
  icon?: LucideIcon;
  precision?: number;
}

export const SensorGauge: React.FC<SensorGaugeProps> = ({
  label, value, unit, min, max, optimalMin, optimalMax, icon: Icon, precision = 1
}) => {
  const range = max - min;
  const percent = Math.max(0, Math.min(1, (value - min) / range));
  const angle = -90 + percent * 180;

  const status =
    value < optimalMin || value > optimalMax ? 'critical'
    : value < optimalMin + (optimalMax - optimalMin) * 0.2 || value > optimalMax - (optimalMax - optimalMin) * 0.2
      ? 'warning' : 'optimal';

  const colorMap = {
    optimal:  { stroke: '#10B981', text: 'text-emerald-400', glow: 'rgba(16,185,129,0.3)' },
    warning:  { stroke: '#F59E0B', text: 'text-amber-400',   glow: 'rgba(245,158,11,0.3)' },
    critical: { stroke: '#EF4444', text: 'text-red-400',     glow: 'rgba(239,68,68,0.3)' },
  };
  const colors = colorMap[status];

  const size = 120;
  const strokeWidth = 8;
  const radius = (size - strokeWidth) / 2;
  const circumference = Math.PI * radius;
  const offset = circumference - percent * circumference;

  return (
    <div
      className="flex flex-col items-center p-4 rounded-xl border"
      style={{
        background: 'var(--bg-elevated)',
        borderColor: 'var(--border-default)',
      }}
    >
      {/* Label */}
      <div className="flex items-center gap-1.5 text-xs font-medium mb-2 text-center"
           style={{ color: 'var(--fg-muted)' }}>
        {Icon && <Icon className="w-3.5 h-3.5" />}
        <span>{label}</span>
      </div>

      {/* SVG Gauge */}
      <div className="relative" style={{ width: size, height: size / 2 + 20 }}>
        <svg width={size} height={size / 2 + 10} viewBox={`0 0 ${size} ${size / 2 + 10}`}>
          {/* Background arc — адаптивный цвет через currentColor + var */}
          <path
            d={`M ${strokeWidth / 2} ${size / 2} A ${radius} ${radius} 0 0 1 ${size - strokeWidth / 2} ${size / 2}`}
            fill="none"
            stroke="var(--border-strong)"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
          />
          {/* Foreground arc */}
          <path
            d={`M ${strokeWidth / 2} ${size / 2} A ${radius} ${radius} 0 0 1 ${size - strokeWidth / 2} ${size / 2}`}
            fill="none"
            stroke={colors.stroke}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            style={{
              transition: 'stroke-dashoffset 1s ease-out',
              filter: `drop-shadow(0 0 5px ${colors.glow})`,
            }}
          />
          {/* Needle */}
          <line
            x1={size / 2}
            y1={size / 2}
            x2={size / 2 + (radius - 5) * Math.cos((angle - 90) * Math.PI / 180)}
            y2={size / 2 + (radius - 5) * Math.sin((angle - 90) * Math.PI / 180)}
            stroke="var(--fg-primary)"
            strokeWidth={2}
            strokeLinecap="round"
            style={{ transition: 'all 1s ease-out' }}
          />
          <circle cx={size / 2} cy={size / 2} r={4} fill="var(--fg-primary)" />
        </svg>
      </div>

      {/* Value */}
      <div className="mt-2 text-center">
        <div className={`text-2xl font-bold ${colors.text} leading-none`}>
          {value.toFixed(precision)}
        </div>
        <div className="text-xs mt-1" style={{ color: 'var(--fg-subtle)' }}>{unit}</div>
      </div>
    </div>
  );
};
