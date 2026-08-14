import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { MapPin, Droplets, Activity, ArrowRight, Leaf } from 'lucide-react';
import { Badge } from './Badge';
import { cn } from './GlassCard';
import type { Plot } from '../../types';
import { useLanguage } from '../../i18n/LanguageContext';
import { derivePlotMetrics, statusColors as derivedColors } from '../../utils/derivedState';

interface PlotCardProps {
  plot: Plot;
  index?: number;
}

export const PlotCard: React.FC<PlotCardProps> = ({ plot, index = 0 }) => {
  const { language, t } = useLanguage();

  const m = derivePlotMetrics(plot);
  const colors = derivedColors(m.status);

  const statusBorderHover: Record<string, string> = {
    optimal:  'border-emerald-500/30 hover:border-emerald-500/60',
    warning:  'border-amber-500/30 hover:border-amber-500/60',
    critical: 'border-red-500/30 hover:border-red-500/60',
  };

  const statusBadgeVariant: Record<string, 'success' | 'warning' | 'danger'> = {
    optimal:  'success',
    warning:  'warning',
    critical: 'danger',
  };

  const ndviColor = colors.hex;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05 }}
    >
      <Link
        to={`/plot/${plot.id}`}
        className={cn(
          "block p-4 rounded-2xl border-2 backdrop-blur-md transition-all hover:scale-[1.02] group",
          statusBorderHover[m.status]
        )}
        style={{ background: 'var(--bg-elevated)' }}
      >
        {/* Header */}
        <div className="flex justify-between items-start mb-4">
          <div className="flex-1 min-w-0">
            <h4
              className="font-semibold truncate group-hover:text-emerald-400 transition-colors"
              style={{ color: 'var(--fg-primary)' }}
            >
              {language === 'uz' ? plot.name_uz : plot.name_ru}
            </h4>
            <p className="text-xs mt-0.5" style={{ color: 'var(--fg-muted)' }}>
              {t(`crop.${plot.crop}` as any)} • {plot.area_ha} {t('common.hectares')}
            </p>
          </div>
          <Badge variant={statusBadgeVariant[m.status]}>
            {t(`status.${m.status}` as any)}
          </Badge>
        </div>

        {/* Mini visual */}
        <div
          className="relative h-24 rounded-xl border overflow-hidden mb-4"
          style={{ background: 'var(--bg-app-2)', borderColor: 'var(--border-default)' }}
        >
          <div className="absolute inset-0 bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:16px_16px]" />
          <svg className="absolute inset-0 w-full h-full" preserveAspectRatio="none" viewBox="0 0 100 100">
            <polygon
              points="20,20 75,15 85,55 70,80 25,75 10,40"
              fill={ndviColor}
              fillOpacity={0.3}
              stroke={ndviColor}
              strokeWidth={1.5}
              style={{ filter: `drop-shadow(0 0 6px ${ndviColor})` }}
            />
          </svg>
          {/* NDVI label */}
          <div
            className="absolute top-2 right-2 px-2 py-1 rounded-md backdrop-blur-md border text-xs flex items-center gap-1"
            style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}
          >
            <span style={{ color: 'var(--fg-muted)' }}>NDVI:</span>
            <span className="font-bold" style={{ color: 'var(--fg-primary)' }}>{m.ndvi != null ? m.ndvi.toFixed(2) : '—'}</span>
            {m.isReal && (
              <span className="text-emerald-400 text-[9px]" title="Реальные спутниковые данные">●</span>
            )}
          </div>
        </div>

        {/* Mini-stats */}
        <div className="grid grid-cols-3 gap-2 mb-3">
          {[
            { icon: Droplets, color: 'text-blue-400', val: plot.sensors ? `${plot.sensors.soil_moisture}%` : '—' },
            { icon: Activity, color: 'text-amber-400', val: plot.sensors ? String(plot.sensors.soil_ec) : '—' },
            { icon: Leaf,     color: 'text-emerald-400', val: plot.target_yield_centners_per_ha != null ? `${plot.target_yield_centners_per_ha}ц` : '—' },
          ].map(({ icon: Icon, color, val }, i) => (
            <div
              key={i}
              className="rounded-lg p-2 flex flex-col items-center justify-center border"
              style={{ background: 'var(--bg-app-2)', borderColor: 'var(--border-subtle)' }}
            >
              <Icon className={`w-3.5 h-3.5 ${color} mb-1`} />
              <span className="text-xs font-bold" style={{ color: 'var(--fg-primary)' }}>{val}</span>
            </div>
          ))}
        </div>

        {/* Action footer */}
        <div
          className="flex items-center justify-between text-xs pt-3 border-t"
          style={{ color: 'var(--fg-muted)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-1.5">
            <MapPin className="w-3 h-3" />
            <span>{plot.centerCoordinates[0].toFixed(3)}, {plot.centerCoordinates[1].toFixed(3)}</span>
          </div>
          <ArrowRight className="w-3.5 h-3.5 group-hover:text-emerald-400 group-hover:translate-x-1 transition-all"
            style={{ color: 'var(--fg-subtle)' }} />
        </div>
      </Link>
    </motion.div>
  );
};
