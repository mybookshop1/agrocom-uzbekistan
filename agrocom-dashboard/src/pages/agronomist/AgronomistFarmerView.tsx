// =============================================================================
// AgronomistFarmerView — guard-страница для агронома при просмотре фермера.
// =============================================================================
// При входе на /agronomist/farmer/:farmId:
//   1) проверяем что user — agronomist;
//   2) проверяем что этот фермер в его `assignedFarmIds`;
//   3) если ОК — редиректим на обычный URL фермера (/farm/:farmId).
//      FarmerDashboard сам определит роль и скроет управляющие действия
//      (FAB-дневник, кнопки изменения данных) для агронома.
//
// Если доступа нет — показываем явное сообщение (а не молчаливый 404),
// чтобы super_admin понял что забыл назначить фермера агроному.
// =============================================================================

import React from 'react';
import { useParams, Navigate, Link } from 'react-router-dom';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { GlassCard } from '../../components/ui/GlassCard';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';

export const AgronomistFarmerView: React.FC = () => {
  const { farmId } = useParams<{ farmId: string }>();
  const { user } = useAuth();
  const { language } = useLanguage();

  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'agronomist') return <Navigate to="/" replace />;
  if (!farmId) return <Navigate to="/agronomist/dashboard" replace />;

  const hasAccess = user.assignedFarmIds?.includes(farmId) ?? false;
  if (hasAccess) {
    return <Navigate to={`/farm/${farmId}`} replace />;
  }

  // === Доступа нет ===
  return (
    <div className="p-8 max-w-2xl">
      <Link
        to="/agronomist/dashboard"
        className="inline-flex items-center gap-2 mb-4 px-3 py-1.5 rounded-lg bg-slate-800/40 hover:bg-slate-800 border border-slate-700/60 text-slate-400 text-sm"
      >
        <ArrowLeft className="w-4 h-4" />
        {language === 'uz' ? 'Boshqaruv markaziga' : 'К панели управления'}
      </Link>
      <GlassCard>
        <div className="flex items-start gap-4 p-2">
          <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 flex-shrink-0">
            <ShieldAlert className="w-6 h-6 text-red-400" />
          </div>
          <div>
            <h3 className="text-base font-semibold mb-1" style={{ color: 'var(--fg-primary)' }}>
              {language === 'uz' ? 'Ruxsat yoʻq' : 'Нет доступа'}
            </h3>
            <p className="text-sm leading-relaxed" style={{ color: 'var(--fg-muted)' }}>
              {language === 'uz'
                ? 'Bu fermer sizga biriktirilmagan. Super-admin sizga ushbu fermerni biriktirgandan keyin koʻrishingiz mumkin.'
                : 'Этот фермер вам не назначен. Super-admin должен закрепить фермера за вами в разделе «Агрономы».'}
            </p>
          </div>
        </div>
      </GlassCard>
    </div>
  );
};
