// =============================================================================
// AgronomistAdvicePanel — единая панель советов агронома по конкретному плоту.
// =============================================================================
// Используется на:
//   - PlotDetail (вкладка "analytics" или отдельный блок)
//   - FarmerDashboard (агрегировано по всем плотам фермера)
//
// Поведение:
//   - Видна всем ролям (read-only).
//   - Если текущий пользователь — агроном, у которого этот плот в scope,
//     показывается кнопка "Написать совет".
//   - Если совет — реакция на AI-рекомендацию, рядом отображается снимок
//     исходной AI-рекомендации (что именно агроном комментирует).
//
// Совет состоит из:
//   - категория (иконка)
//   - приоритет (бейдж)
//   - имя автора + дата
//   - текст
//   - опц. альтернативный план (если несогласие/дополнение)
//   - опц. ссылка на AI-рекомендацию
// =============================================================================

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Stethoscope, Plus, Edit2, Trash2, MessageSquareText, Brain,
  Droplets, Leaf, Bug, Beaker, Sprout, Settings2, Target, Info,
  ThumbsUp, ThumbsDown, GitMerge, AlertTriangle, AlertCircle, AlertOctagon,
  CalendarClock, User as UserIcon,
} from 'lucide-react';
import { GlassCard, cn } from '../ui/GlassCard';
import { useData } from '../../store/DataContext';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../i18n/LanguageContext';
import { AgronomistAdviceForm } from './AgronomistAdviceForm';
import type {
  AgronomistAdvice, AgronomistAdviceCategory, AgronomistAdvicePriority,
  AgronomistReactionKind,
} from '../../types';

interface AgronomistAdvicePanelProps {
  plotId: string;
  /** ID фермера-владельца плота. Используется для guard'а (агроном видит
   *  плот только если его фермер в `assignedFarmIds`). */
  farmId: string | null;
  /** Опционально: уже-существующая реакция на конкретную AI-рекомендацию,
   *  если форма открыта именно "ответом" на AI-совет. */
  prefillReaction?: {
    kind: AgronomistReactionKind;
    aiAction: string;
    aiCategory: string;
    aiSummaryGeneratedAt: string;
    suggestedCategory?: AgronomistAdviceCategory;
  };
  /** Скрыть кнопку "Написать совет" даже у агронома (например, если рендер
   *  идёт внутри другой формы или это страница только-просмотра). */
  hideAuthorButton?: boolean;
}

export const AgronomistAdvicePanel: React.FC<AgronomistAdvicePanelProps> = ({
  plotId, farmId, prefillReaction, hideAuthorButton,
}) => {
  const { user } = useAuth();
  const { language } = useLanguage();
  const data = useData();
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const adviceList = data.getAdviceForPlot(plotId);
  const editingAdvice = editingId ? adviceList.find(a => a.id === editingId) : null;

  // Может ли текущий пользователь оставить совет?
  // Только агроном, у которого этот фермер в `assignedFarmIds`.
  const canAuthor = !!user
    && user.role === 'agronomist'
    && !!farmId
    && (user.assignedFarmIds?.includes(farmId) ?? false);

  // Может ли текущий пользователь редактировать конкретный совет?
  // Автор-агроном или super_admin.
  const canEdit = (advice: AgronomistAdvice): boolean => {
    if (!user) return false;
    if (user.role === 'super_admin') return true;
    return user.role === 'agronomist' && advice.agronomistId === user.id;
  };

  const handleNewAdvice = () => {
    setEditingId(null);
    setFormOpen(true);
  };

  const handleEdit = (id: string) => {
    setEditingId(id);
    setFormOpen(true);
  };

  const handleDelete = (id: string) => {
    const confirmText = language === 'uz' ? 'Tavsiyani oʻchirishni tasdiqlaysizmi?' : 'Удалить этот совет?';
    if (!confirm(confirmText)) return;
    data.deleteAgronomistAdvice(id);
  };

  return (
    <>
      <GlassCard>
        {/* Header */}
        <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-cyan-500/15 border border-cyan-500/30">
              <Stethoscope className="w-5 h-5 text-cyan-400" />
            </div>
            <div>
              <h3 className="text-lg font-bold flex items-center gap-2" style={{ color: 'var(--fg-primary)' }}>
                {language === 'uz' ? 'Agronom tavsiyalari' : 'Советы агронома'}
                <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 font-mono">
                  {adviceList.length}
                </span>
              </h3>
              <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                {language === 'uz'
                  ? 'Sertifikatlangan agronom tavsiyalari va AI-tavsiyalariga reaksiyalar'
                  : 'Рекомендации сертифицированного агронома и реакции на AI-советы'}
              </p>
            </div>
          </div>
          {canAuthor && !hideAuthorButton && (
            <button
              onClick={handleNewAdvice}
              className="flex items-center gap-2 px-4 py-2 bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 rounded-xl text-sm font-medium transition-all"
            >
              <Plus className="w-4 h-4" />
              {language === 'uz' ? 'Tavsiya yozish' : 'Написать совет'}
            </button>
          )}
        </div>

        {/* Empty state */}
        {adviceList.length === 0 && (
          <div className="text-center py-10">
            <MessageSquareText className="w-10 h-10 mx-auto mb-3 opacity-30" style={{ color: 'var(--fg-subtle)' }} />
            <p className="text-sm" style={{ color: 'var(--fg-muted)' }}>
              {canAuthor
                ? (language === 'uz' ? 'Hali tavsiyalar yoʻq. Birinchi tavsiyani yozing.' : 'Советов пока нет. Напишите первый.')
                : (language === 'uz' ? 'Hali agronom tavsiyalari yoʻq' : 'Советов от агронома пока нет')}
            </p>
          </div>
        )}

        {/* Advice list */}
        {adviceList.length > 0 && (
          <div className="space-y-3">
            <AnimatePresence>
              {adviceList.map((advice, i) => (
                <AdviceCard
                  key={advice.id}
                  advice={advice}
                  language={language}
                  index={i}
                  canEdit={canEdit(advice)}
                  onEdit={() => handleEdit(advice.id)}
                  onDelete={() => handleDelete(advice.id)}
                />
              ))}
            </AnimatePresence>
          </div>
        )}
      </GlassCard>

      {/* Modal: form */}
      {formOpen && user && (
        <AgronomistAdviceForm
          plotId={plotId}
          agronomistId={user.id}
          agronomistName={user.name}
          existing={editingAdvice ?? undefined}
          prefillReaction={!editingAdvice ? prefillReaction : undefined}
          onClose={() => { setFormOpen(false); setEditingId(null); }}
        />
      )}
    </>
  );
};

// =============================================================================
// AdviceCard — одна карточка совета (с возможной AI-реакцией).
// =============================================================================

const CATEGORY_ICONS: Record<AgronomistAdviceCategory, React.FC<{ className?: string }>> = {
  irrigation: Droplets,
  fertilization: Leaf,
  pest_control: Bug,
  disease_treatment: Beaker,
  sowing: Sprout,
  tillage: Settings2,
  harvest: Target,
  monitoring: Brain,
  general: Info,
};

const CATEGORY_LABELS: Record<AgronomistAdviceCategory, { uz: string; ru: string }> = {
  irrigation:        { uz: "Sugʻorish",       ru: 'Полив' },
  fertilization:     { uz: "Oʻgʻitlash",      ru: 'Удобрение' },
  pest_control:      { uz: 'Zararkunandalar', ru: 'Вредители' },
  disease_treatment: { uz: 'Kasalliklar',     ru: 'Болезни' },
  sowing:            { uz: 'Ekish',           ru: 'Посев' },
  tillage:           { uz: 'Ishlov',          ru: 'Обработка' },
  harvest:           { uz: 'Hosil',           ru: 'Урожай' },
  monitoring:        { uz: 'Kuzatuv',         ru: 'Мониторинг' },
  general:           { uz: 'Umumiy',          ru: 'Общее' },
};

const PRIORITY_META: Record<AgronomistAdvicePriority, {
  bg: string; border: string; text: string; icon: React.FC<{ className?: string }>;
  label: { uz: string; ru: string };
}> = {
  low:    { bg: 'bg-slate-500/10',  border: 'border-slate-500/30',  text: 'text-slate-300', icon: Info,           label: { uz: 'Past',         ru: 'Низкий' } },
  medium: { bg: 'bg-blue-500/10',   border: 'border-blue-500/30',   text: 'text-blue-300',  icon: AlertCircle,    label: { uz: "Oʻrta",        ru: 'Средний' } },
  high:   { bg: 'bg-amber-500/10',  border: 'border-amber-500/30',  text: 'text-amber-300', icon: AlertTriangle,  label: { uz: 'Yuqori',       ru: 'Высокий' } },
  urgent: { bg: 'bg-red-500/10',    border: 'border-red-500/30',    text: 'text-red-300',   icon: AlertOctagon,   label: { uz: 'Shoshilinch',  ru: 'Срочно' } },
};

const REACTION_META: Record<AgronomistReactionKind, {
  icon: React.FC<{ className?: string }>;
  text: string; bg: string; border: string;
  label: { uz: string; ru: string };
}> = {
  agree:    { icon: ThumbsUp,   text: 'text-emerald-300', bg: 'bg-emerald-500/10', border: 'border-emerald-500/30', label: { uz: 'Tasdiqlayman', ru: 'Согласен' } },
  disagree: { icon: ThumbsDown, text: 'text-red-300',     bg: 'bg-red-500/10',     border: 'border-red-500/30',     label: { uz: 'Rozi emasman', ru: 'Не согласен' } },
  augment:  { icon: GitMerge,   text: 'text-purple-300',  bg: 'bg-purple-500/10',  border: 'border-purple-500/30',  label: { uz: 'Toʻldiraman',  ru: 'Дополняю' } },
};

const AdviceCard: React.FC<{
  advice: AgronomistAdvice;
  language: 'uz' | 'ru';
  index: number;
  canEdit: boolean;
  onEdit: () => void;
  onDelete: () => void;
}> = ({ advice, language, index, canEdit, onEdit, onDelete }) => {
  const CategoryIcon = CATEGORY_ICONS[advice.category];
  const p = PRIORITY_META[advice.priority];
  const PriorityIcon = p.icon;
  const r = advice.aiReaction ? REACTION_META[advice.aiReaction.kind] : null;
  const ReactionIcon = r?.icon;

  const dateStr = new Date(advice.createdAt).toLocaleDateString(
    language === 'uz' ? 'uz-UZ' : 'ru-RU',
    { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0, marginBottom: 0 }}
      transition={{ delay: Math.min(index * 0.04, 0.3) }}
      className="rounded-xl border p-4 backdrop-blur-sm"
      style={{ background: 'var(--bg-elevated)', borderColor: 'var(--border-default)' }}
    >
      {/* AI reaction badge (если есть) */}
      {advice.aiReaction && r && ReactionIcon && (
        <div className={cn('rounded-lg border px-3 py-2 mb-3 flex items-start gap-2', r.bg, r.border)}>
          <ReactionIcon className={cn('w-4 h-4 mt-0.5 flex-shrink-0', r.text)} />
          <div className="text-xs flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={cn('font-bold uppercase tracking-wider text-[10px]', r.text)}>
                {r.label[language]}
              </span>
              <span style={{ color: 'var(--fg-subtle)' }}>
                {language === 'uz' ? 'AI-tavsiyaga' : 'AI-совет'}:
              </span>
            </div>
            <div className="mt-1 italic line-clamp-2" style={{ color: 'var(--fg-muted)' }}>
              «{advice.aiReaction.aiAction}»
            </div>
          </div>
        </div>
      )}

      {/* Title row */}
      <div className="flex items-start justify-between gap-3 mb-2 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="p-1.5 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex-shrink-0">
            <CategoryIcon className="w-4 h-4 text-cyan-300" />
          </div>
          <span className="text-sm font-semibold" style={{ color: 'var(--fg-primary)' }}>
            {CATEGORY_LABELS[advice.category][language]}
          </span>
          <span className={cn(
            'flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border',
            p.text, p.border, p.bg,
          )}>
            <PriorityIcon className="w-3 h-3" />
            {p.label[language]}
          </span>
        </div>

        {canEdit && (
          <div className="flex items-center gap-1">
            <button
              onClick={onEdit}
              className="p-1.5 rounded-lg hover:bg-slate-700/60 text-slate-400 hover:text-cyan-300"
              title={language === 'uz' ? 'Tahrirlash' : 'Редактировать'}
            >
              <Edit2 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={onDelete}
              className="p-1.5 rounded-lg hover:bg-red-500/15 text-slate-400 hover:text-red-300"
              title={language === 'uz' ? "Oʻchirish" : 'Удалить'}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Text */}
      <p className="text-sm leading-relaxed mb-2 whitespace-pre-wrap" style={{ color: 'var(--fg-primary)' }}>
        {advice.text}
      </p>

      {/* Alternative action (if any) */}
      {advice.alternativeAction && (
        <div className="mt-2 mb-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-2.5">
          <div className="flex items-start gap-2">
            <Target className="w-3.5 h-3.5 text-emerald-400 mt-0.5 flex-shrink-0" />
            <div className="text-xs flex-1">
              <strong className="text-emerald-300">
                {language === 'uz' ? 'Tavsiya etilgan amal:' : 'Рекомендуемое действие:'}
              </strong>{' '}
              <span style={{ color: 'var(--fg-primary)' }}>{advice.alternativeAction}</span>
            </div>
          </div>
        </div>
      )}

      {/* Footer: автор и дата */}
      <div className="flex items-center justify-between gap-2 mt-3 pt-2.5 border-t border-slate-700/40 text-[11px] flex-wrap" style={{ color: 'var(--fg-subtle)' }}>
        <span className="flex items-center gap-1">
          <UserIcon className="w-3 h-3" />
          {advice.agronomistName}
        </span>
        <span className="flex items-center gap-1">
          <CalendarClock className="w-3 h-3" />
          {dateStr}
          {advice.updatedAt && (
            <span className="ml-1 italic">
              · {language === 'uz' ? 'tahrirlangan' : 'изм.'}
            </span>
          )}
        </span>
      </div>
    </motion.div>
  );
};
