// =============================================================================
// AgronomistDashboard — стартовая страница агронома.
// =============================================================================
// Показывает список курируемых фермеров с краткой сводкой:
//   - сколько участков
//   - агрегированный NDVI
//   - сколько активных алертов
//   - сколько советов агроном уже оставил
// При клике на карточку — переход на /agronomist/farmer/:farmerId.
// =============================================================================

import React, { useMemo } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Stethoscope, Users, Sprout, AlertTriangle, MessageSquare, ArrowRight,
  Activity, MapPin, Phone, Mail, Bell,
} from 'lucide-react';
import { GlassCard } from '../../components/ui/GlassCard';
import { useData } from '../../store/DataContext';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { useDerivedVersion } from '../../hooks/useDerivedVersion';
import { aggregateFarmer, ndviColor as ndviColorClass } from '../../utils/derivedState';
import { generateAlertsForPlots } from '../../utils/alertGenerator';

export const AgronomistDashboard: React.FC = () => {
  const { user } = useAuth();
  const data = useData();
  const { language, t } = useLanguage();
  useDerivedVersion();

  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'agronomist') return <Navigate to="/" replace />;

  // === Сводка по каждому курируемому фермеру ===
  const farmerSummaries = useMemo(() => {
    const ids = user.assignedFarmIds ?? [];
    const list = ids
      .map(id => data.farms.find(f => f.id === id))
      .filter((f): f is NonNullable<typeof f> => !!f);

    return list.map(farm => {
      const plots = data.plots.filter(p => p.farmId === farm.id);
      const agg = aggregateFarmer(plots);
      const alerts = generateAlertsForPlots(plots);
      const adviceList = data.getAdviceForFarmer(farm.id);
      const districts = data.getDistrictsForFarmer(farm.id);
      return { farm, plots, agg, alerts, adviceList, districts };
    });
  }, [user.assignedFarmIds, data]);

  // === Глобальная статистика агронома ===
  const totalPlots = farmerSummaries.reduce((s, x) => s + x.plots.length, 0);
  const totalArea = farmerSummaries.reduce((s, x) => s + x.agg.totalArea, 0);
  const totalAlerts = farmerSummaries.reduce((s, x) => s + x.alerts.length, 0);
  const totalAdvice = farmerSummaries.reduce((s, x) => s + x.adviceList.length, 0);

  if (farmerSummaries.length === 0) {
    return (
      <div className="p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-500/40 flex items-center justify-center">
            <Stethoscope className="w-5 h-5 text-cyan-400" />
          </div>
          <div>
            <h2 className="text-2xl font-bold" style={{ color: 'var(--fg-primary)' }}>
              {user.name}
            </h2>
            <p className="text-sm" style={{ color: 'var(--fg-muted)' }}>
              {t('agronomist.role')}
            </p>
          </div>
        </div>
        <GlassCard>
          <div className="text-center py-12">
            <Users className="w-12 h-12 mx-auto mb-3 opacity-30" style={{ color: 'var(--fg-subtle)' }} />
            <h3 className="text-lg font-semibold mb-2" style={{ color: 'var(--fg-primary)' }}>
              {t('agronomist.noFarmers')}
            </h3>
            <p className="text-sm max-w-md mx-auto" style={{ color: 'var(--fg-muted)' }}>
              {t('agronomist.noFarmersHint')}
            </p>
          </div>
        </GlassCard>
      </div>
    );
  }

  return (
    <div className="p-8 space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-cyan-500/20 border border-cyan-500/40 flex items-center justify-center">
            <Stethoscope className="w-5 h-5 text-cyan-400" />
          </div>
          <div>
            <h2 className="text-2xl font-bold flex items-center gap-2" style={{ color: 'var(--fg-primary)' }}>
              {user.name}
              <span className="text-[10px] px-2 py-0.5 rounded-md bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 font-mono uppercase tracking-wider">
                {t('agronomist.role')}
              </span>
            </h2>
            {user.bio && (
              <p className="text-sm mt-1" style={{ color: 'var(--fg-muted)' }}>{user.bio}</p>
            )}
          </div>
        </div>
      </div>

      {/* KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          icon={Users}
          label={language === 'uz' ? 'Fermerlar' : 'Фермеров'}
          value={farmerSummaries.length}
          color="text-blue-400"
        />
        <KpiCard
          icon={Sprout}
          label={language === 'uz' ? 'Yerlar' : 'Участков'}
          value={totalPlots}
          subtitle={`${totalArea.toFixed(1)} ${t('common.hectares')}`}
          color="text-emerald-400"
        />
        <KpiCard
          icon={AlertTriangle}
          label={language === 'uz' ? 'Faol alertlar' : 'Активных алертов'}
          value={totalAlerts}
          color={totalAlerts > 0 ? 'text-amber-400' : 'text-emerald-400'}
        />
        <KpiCard
          icon={MessageSquare}
          label={language === 'uz' ? 'Berilgan tavsiyalar' : 'Дано советов'}
          value={totalAdvice}
          color="text-cyan-400"
        />
      </div>

      {/* Список фермеров */}
      <div>
        <h3 className="text-lg font-semibold mb-4 flex items-center gap-2" style={{ color: 'var(--fg-primary)' }}>
          <Users className="text-blue-400 w-5 h-5" />
          {t('agronomist.farmersUnderCare')}
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {farmerSummaries.map(({ farm, plots, agg, alerts, adviceList, districts }, idx) => (
            <motion.div
              key={farm.id}
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(idx * 0.05, 0.4) }}
            >
              <Link to={`/agronomist/farmer/${farm.id}`} className="block">
                <GlassCard className="hover:border-cyan-500/40 transition-all cursor-pointer">
                  {/* Шапка */}
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-11 h-11 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center flex-shrink-0">
                        <span className="text-base font-bold text-amber-300">
                          {farm.ownerName.split(' ')[0][0]}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <h4 className="font-semibold truncate" style={{ color: 'var(--fg-primary)' }}>
                          {farm.ownerName}
                        </h4>
                        <div className="text-xs flex items-center gap-3 mt-0.5 flex-wrap" style={{ color: 'var(--fg-muted)' }}>
                          {farm.contactPhone && (
                            <span className="flex items-center gap-1"><Phone className="w-3 h-3" /> {farm.contactPhone}</span>
                          )}
                          {farm.email && (
                            <span className="flex items-center gap-1 truncate"><Mail className="w-3 h-3" /> {farm.email}</span>
                          )}
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-500 flex-shrink-0" />
                  </div>

                  {/* Районы */}
                  {districts.length > 0 && (
                    <div className="mb-3 flex flex-wrap gap-1">
                      {districts.map(d => (
                        <span
                          key={d.id}
                          className="px-2 py-0.5 rounded-md text-[10px] bg-purple-500/15 text-purple-300 border border-purple-500/25 flex items-center gap-1"
                        >
                          <MapPin className="w-3 h-3" />
                          {language === 'uz' ? d.name_uz : d.name_ru}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Метрики */}
                  <div className="grid grid-cols-4 gap-2 text-center pt-3 border-t border-slate-700/40">
                    <Metric icon={Sprout} label={language === 'uz' ? 'yer' : 'полей'} value={plots.length} color="text-emerald-400" />
                    <Metric
                      icon={Activity}
                      label="NDVI"
                      value={agg.avgNDVI != null ? agg.avgNDVI.toFixed(2) : '—'}
                      colorClass={agg.avgNDVI != null ? ndviColorClass(agg.avgNDVI) : 'text-slate-400'}
                    />
                    <Metric icon={Bell} label={language === 'uz' ? 'alert' : 'алерт.'} value={alerts.length} color={alerts.length > 0 ? 'text-amber-400' : 'text-slate-500'} />
                    <Metric icon={MessageSquare} label={language === 'uz' ? 'tavs.' : 'сов.'} value={adviceList.length} color="text-cyan-400" />
                  </div>
                </GlassCard>
              </Link>
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  );
};

// ===== Helper components =====

const KpiCard: React.FC<{
  icon: React.FC<{ className?: string }>;
  label: string;
  value: number;
  subtitle?: string;
  color: string;
}> = ({ icon: Icon, label, value, subtitle, color }) => (
  <GlassCard>
    <div className="flex items-start justify-between gap-3">
      <div>
        <div className="text-xs uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>{label}</div>
        <div className="text-2xl font-bold mt-1" style={{ color: 'var(--fg-primary)' }}>{value}</div>
        {subtitle && (
          <div className="text-[11px] mt-0.5" style={{ color: 'var(--fg-subtle)' }}>{subtitle}</div>
        )}
      </div>
      <Icon className={`w-5 h-5 ${color} flex-shrink-0`} />
    </div>
  </GlassCard>
);

const Metric: React.FC<{
  icon: React.FC<{ className?: string }>;
  label: string;
  value: string | number;
  color?: string;
  colorClass?: string;
}> = ({ icon: Icon, label, value, color, colorClass }) => (
  <div>
    <Icon className={`w-3.5 h-3.5 mx-auto mb-1 ${color || 'text-slate-400'}`} />
    <div className={`text-xs font-bold ${colorClass || ''}`} style={!colorClass ? { color: 'var(--fg-primary)' } : undefined}>
      {value}
    </div>
    <div className="text-[9px] uppercase" style={{ color: 'var(--fg-subtle)' }}>{label}</div>
  </div>
);
