import React from 'react';
import { cn } from './GlassCard';

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: 'success' | 'warning' | 'danger' | 'info' | 'default';
}

export const Badge: React.FC<BadgeProps> = ({ children, variant = 'default', className, ...props }) => {
  // Используем CSS-переменные через классы: они уже инвертируются в .light через index.css
  // Для дополнительной чёткости — чуть усилены значения насыщенности для обеих тем
  const variants = {
    success: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    warning: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    danger:  'bg-red-500/15 text-red-400 border-red-500/30',
    info:    'bg-blue-500/15 text-blue-400 border-blue-500/30',
    default: 'bg-slate-700/50 text-slate-300 border-slate-600/50',
  };

  return (
    <span
      className={cn(
        "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border",
        variants[variant],
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
};
