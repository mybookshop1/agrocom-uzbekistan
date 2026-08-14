import React from 'react';
import { GlassCard } from './GlassCard';
import { type LucideIcon } from 'lucide-react';

interface StatCardProps {
  title: string;
  value: string | number;
  icon: LucideIcon;
  trend?: string;
  trendUp?: boolean;
  color?: 'primary' | 'danger' | 'warning' | 'info';
}

export const StatCard: React.FC<StatCardProps> = ({
  title, value, icon: Icon, trend, trendUp, color = 'primary'
}) => {
  const iconColors = {
    primary: 'text-emerald-400',
    danger:  'text-red-400',
    warning: 'text-amber-400',
    info:    'text-blue-400',
  };
  const bgColors = {
    primary: 'bg-emerald-500/10',
    danger:  'bg-red-500/10',
    warning: 'bg-amber-500/10',
    info:    'bg-blue-500/10',
  };

  return (
    <GlassCard className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        {/* title — адаптируется через global :where(.light) в index.css */}
        <span className="text-sm font-medium text-slate-400">{title}</span>
        <div className={`p-2 rounded-lg ${bgColors[color]}`}>
          <Icon className={`w-5 h-5 ${iconColors[color]}`} />
        </div>
      </div>
      <div className="flex items-end justify-between">
        {/* Крупное значение: text-fg-primary адаптируется автоматически */}
        <div className="text-3xl font-bold tracking-tight" style={{ color: 'var(--fg-primary)' }}>
          {value}
        </div>
        {trend && (
          <div className={`text-sm font-medium ${trendUp ? 'text-emerald-400' : 'text-red-400'}`}>
            {trendUp ? '+' : '-'}{trend}
          </div>
        )}
      </div>
    </GlassCard>
  );
};
