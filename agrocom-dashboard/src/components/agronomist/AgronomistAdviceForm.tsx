// =============================================================================
// AgronomistAdviceForm — модалка для создания/редактирования совета агронома.
// =============================================================================
// Открывается:
//   - из AgronomistAdvicePanel по кнопке "Написать совет"
//   - из AI-recommendation (через кнопку реакции)
//
// Поля:
//   - категория (radio-кнопки с иконками)
//   - приоритет (low/medium/high/urgent)
//   - текст совета (обязательно)
//   - альтернативное действие (опционально, если несогласие/дополнение)
//   - реакция на AI (если prefillReaction задано — read-only display)
// =============================================================================

import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X, Save, Stethoscope, Brain, AlertCircle, AlertTriangle, AlertOctagon, Info,
  Droplets, Leaf, Bug, Beaker, Sprout, Settings2, Target,
  ThumbsUp, ThumbsDown, GitMerge,
} from 'lucide-react';
import { cn } from '../ui/GlassCard';
import { useData } from '../../store/DataContext';
import { useLanguage } from '../../i18n/LanguageContext';
import type {
  AgronomistAdvice, AgronomistAdviceCategory, AgronomistAdvicePriority,
  AgronomistReactionKind,
} from '../../types';

interface AgronomistAdviceFormProps {
  plotId: string;
  agronomistId: string;
  agronomistName: string;
  /** Если передано — режим редактирования. */
  existing?: AgronomistAdvice;
  /** Если открыта как реакция на AI-совет — снимок исходной рекомендации. */
  prefillReaction?: {
    kind: AgronomistReactionKind;
    aiAction: string;
    aiCategory: string;
    aiSummaryGeneratedAt: string;
    suggestedCategory?: AgronomistAdviceCategory;
  };
  onClose: () => void;
}

const CATEGORIES: Array<{
  id: AgronomistAdviceCategory;
  icon: React.FC<{ className?: string }>;
  label: { uz: string; ru: string };
}> = [
  { id: 'irrigation',        icon: Droplets,   label: { uz: "Sugʻorish",       ru: 'Полив' } },
  { id: 'fertilization',     icon: Leaf,       label: { uz: "Oʻgʻitlash",      ru: 'Удобрение' } },
  { id: 'pest_control',      icon: Bug,        label: { uz: 'Zararkunandalar', ru: 'Вредители' } },
  { id: 'disease_treatment', icon: Beaker,     label: { uz: 'Kasalliklar',     ru: 'Болезни' } },
  { id: 'sowing',            icon: Sprout,     label: { uz: 'Ekish',           ru: 'Посев' } },
  { id: 'tillage',           icon: Settings2,  label: { uz: 'Ishlov',          ru: 'Обработка' } },
  { id: 'harvest',           icon: Target,     label: { uz: 'Hosil',           ru: 'Урожай' } },
  { id: 'monitoring',        icon: Brain,      label: { uz: 'Kuzatuv',         ru: 'Мониторинг' } },
  { id: 'general',           icon: Info,       label: { uz: 'Umumiy',          ru: 'Общее' } },
];

const PRIORITIES: Array<{
  id: AgronomistAdvicePriority;
  icon: React.FC<{ className?: string }>;
  label: { uz: string; ru: string };
  color: string;
}> = [
  { id: 'low',    icon: Info,          label: { uz: 'Past',        ru: 'Низкий' },  color: 'text-slate-300 border-slate-500/40 bg-slate-500/10' },
  { id: 'medium', icon: AlertCircle,   label: { uz: "Oʻrta",       ru: 'Средний' }, color: 'text-blue-300 border-blue-500/40 bg-blue-500/10' },
  { id: 'high',   icon: AlertTriangle, label: { uz: 'Yuqori',      ru: 'Высокий' }, color: 'text-amber-300 border-amber-500/40 bg-amber-500/10' },
  { id: 'urgent', icon: AlertOctagon,  label: { uz: 'Shoshilinch', ru: 'Срочно' },  color: 'text-red-300 border-red-500/40 bg-red-500/10' },
];

const REACTION_META: Record<AgronomistReactionKind, {
  icon: React.FC<{ className?: string }>;
  text: string; label: { uz: string; ru: string };
}> = {
  agree:    { icon: ThumbsUp,   text: 'text-emerald-300', label: { uz: 'Tasdiqlayman', ru: 'Согласен' } },
  disagree: { icon: ThumbsDown, text: 'text-red-300',     label: { uz: 'Rozi emasman', ru: 'Не согласен' } },
  augment:  { icon: GitMerge,   text: 'text-purple-300',  label: { uz: 'Toʻldiraman',  ru: 'Дополняю' } },
};

export const AgronomistAdviceForm: React.FC<AgronomistAdviceFormProps> = ({
  plotId, agronomistId, agronomistName, existing, prefillReaction, onClose,
}) => {
  const { language } = useLanguage();
  const data = useData();

  const isEdit = !!existing;
  const reaction = existing?.aiReaction ?? prefillReaction;

  const [category, setCategory] = useState<AgronomistAdviceCategory>(
    existing?.category
      ?? prefillReaction?.suggestedCategory
      ?? mapAiCategoryToAdviceCategory(prefillReaction?.aiCategory)
      ?? 'general'
  );
  const [priority, setPriority] = useState<AgronomistAdvicePriority>(
    existing?.priority
      ?? (prefillReaction?.kind === 'disagree' ? 'high' : 'medium')
  );
  const [text, setText] = useState(existing?.text ?? '');
  const [alternativeAction, setAlternativeAction] = useState(existing?.alternativeAction ?? '');

  const canSave = text.trim().length >= 10;

  const handleSave = () => {
    if (!canSave) return;
    if (isEdit && existing) {
      data.updateAgronomistAdvice(existing.id, {
        category,
        priority,
        text: text.trim(),
        alternativeAction: alternativeAction.trim() || undefined,
      });
    } else {
      data.addAgronomistAdvice({
        agronomistId,
        agronomistName,
        plotId,
        category,
        priority,
        text: text.trim(),
        alternativeAction: alternativeAction.trim() || undefined,
        aiReaction: reaction
          ? {
              kind: reaction.kind,
              aiAction: reaction.aiAction,
              aiCategory: reaction.aiCategory,
              aiSummaryGeneratedAt: reaction.aiSummaryGeneratedAt,
            }
          : undefined,
      });
    }
    onClose();
  };

  const r = reaction ? REACTION_META[reaction.kind] : null;
  const ReactionIcon = r?.icon;

  return createPortal(
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      >
        <motion.div
          initial={{ scale: 0.94, y: 16, opacity: 0 }}
          animate={{ scale: 1, y: 0, opacity: 1 }}
          exit={{ scale: 0.94, y: 16, opacity: 0 }}
          onClick={(e) => e.stopPropagation()}
          className="glass-panel rounded-2xl w-full max-w-2xl my-8 overflow-hidden border"
          style={{ borderColor: 'var(--border-default)', background: 'var(--bg-base)' }}
        >
          {/* Header */}
          <div className="flex items-start justify-between p-5 border-b" style={{ borderColor: 'var(--border-default)' }}>
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-cyan-500/15 border border-cyan-500/30">
                <Stethoscope className="w-5 h-5 text-cyan-400" />
              </div>
              <div>
                <h3 className="text-lg font-bold" style={{ color: 'var(--fg-primary)' }}>
                  {isEdit
                    ? (language === 'uz' ? 'Tavsiyani tahrirlash' : 'Редактировать совет')
                    : (language === 'uz' ? 'Yangi tavsiya' : 'Новый совет')}
                </h3>
                <p className="text-xs mt-0.5" style={{ color: 'var(--fg-muted)' }}>
                  {agronomistName}
                </p>
              </div>
            </div>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-700/60 text-slate-400" title="Close">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-5 max-h-[calc(100vh-220px)] overflow-y-auto">
            {/* AI reaction snapshot (read-only) */}
            {reaction && r && ReactionIcon && (
              <div className="rounded-xl border border-purple-500/30 bg-purple-500/5 p-3">
                <div className="flex items-start gap-3">
                  <Brain className="w-4 h-4 text-purple-400 mt-0.5 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <span className={cn('flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider', r.text)}>
                        <ReactionIcon className="w-3 h-3" />
                        {r.label[language]}
                      </span>
                      <span className="text-xs" style={{ color: 'var(--fg-muted)' }}>
                        {language === 'uz' ? "AI-tavsiyaga reaksiya" : 'Реакция на AI-совет'}
                      </span>
                    </div>
                    <p className="text-sm italic" style={{ color: 'var(--fg-primary)' }}>
                      «{reaction.aiAction}»
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Category */}
            <div>
              <label className="text-xs uppercase tracking-wider mb-2 block" style={{ color: 'var(--fg-muted)' }}>
                {language === 'uz' ? 'Kategoriya' : 'Категория'}
              </label>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                {CATEGORIES.map(c => {
                  const Icon = c.icon;
                  const active = category === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setCategory(c.id)}
                      className={cn(
                        'flex flex-col items-center gap-1 px-2 py-2.5 rounded-lg border transition-all text-[11px]',
                        active
                          ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-200 shadow-[0_0_10px_rgba(6,182,212,0.18)]'
                          : 'bg-slate-800/40 border-slate-700/50 text-slate-400 hover:border-slate-500/60 hover:text-slate-200'
                      )}
                    >
                      <Icon className="w-4 h-4" />
                      <span className="text-center leading-tight">{c.label[language]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Priority */}
            <div>
              <label className="text-xs uppercase tracking-wider mb-2 block" style={{ color: 'var(--fg-muted)' }}>
                {language === 'uz' ? 'Muhimlik darajasi' : 'Приоритет'}
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {PRIORITIES.map(p => {
                  const Icon = p.icon;
                  const active = priority === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPriority(p.id)}
                      className={cn(
                        'flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border transition-all text-xs font-medium',
                        active
                          ? p.color + ' ring-2 ring-current/40'
                          : 'bg-slate-800/40 border-slate-700/50 text-slate-400 hover:text-slate-200'
                      )}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{p.label[language]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Text */}
            <div>
              <label className="text-xs uppercase tracking-wider mb-2 block" style={{ color: 'var(--fg-muted)' }}>
                {language === 'uz' ? 'Tavsiya matni' : 'Текст совета'} *
              </label>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={5}
                placeholder={language === 'uz'
                  ? 'Vaziyatni tushuntiring va aniq tavsiya bering...'
                  : 'Опишите ситуацию и дайте конкретный совет...'}
                className="w-full px-3 py-2.5 bg-slate-800/40 border border-slate-700/60 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/50 resize-y"
              />
              <div className="text-[10px] text-right mt-1" style={{ color: 'var(--fg-subtle)' }}>
                {text.length} / 2000
              </div>
            </div>

            {/* Alternative action — особенно полезно для disagree/augment */}
            <div>
              <label className="text-xs uppercase tracking-wider mb-2 block" style={{ color: 'var(--fg-muted)' }}>
                {language === 'uz' ? 'Tavsiya etilgan amal (ixtiyoriy)' : 'Рекомендуемое действие (опционально)'}
              </label>
              <input
                type="text"
                value={alternativeAction}
                onChange={(e) => setAlternativeAction(e.target.value)}
                placeholder={language === 'uz'
                  ? 'Masalan: 3 kun ichida 250 m³/ga sugʻorish'
                  : 'Например: полив 250 м³/га в течение 3 дней'}
                className="w-full px-3 py-2.5 bg-slate-800/40 border border-slate-700/60 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/50"
              />
              <p className="text-[10px] mt-1" style={{ color: 'var(--fg-subtle)' }}>
                {language === 'uz'
                  ? 'Qisqa, aniq amal — fermerga osongina bajarish mumkin.'
                  : 'Краткое конкретное действие, которое фермер может выполнить.'}
              </p>
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2 p-4 border-t" style={{ borderColor: 'var(--border-default)' }}>
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-700/40 hover:bg-slate-700/60 border border-slate-600/50 text-slate-200 text-sm"
            >
              {language === 'uz' ? 'Bekor qilish' : 'Отмена'}
            </button>
            <button
              onClick={handleSave}
              disabled={!canSave}
              className="flex items-center gap-2 px-5 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 disabled:opacity-40 disabled:cursor-not-allowed border border-cyan-500/40 text-cyan-300 text-sm font-medium shadow-[0_0_15px_rgba(6,182,212,0.18)]"
            >
              <Save className="w-4 h-4" />
              {isEdit
                ? (language === 'uz' ? 'Saqlash' : 'Сохранить')
                : (language === 'uz' ? 'Yuborish' : 'Опубликовать')}
            </button>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>,
    document.body
  );
};

// AI category strings (`AgroRecommendation.category`) → наши категории советов.
function mapAiCategoryToAdviceCategory(aiCat?: string): AgronomistAdviceCategory | undefined {
  if (!aiCat) return undefined;
  const map: Record<string, AgronomistAdviceCategory> = {
    irrigation: 'irrigation',
    fertilization: 'fertilization',
    pest_control: 'pest_control',
    disease_treatment: 'disease_treatment',
    sowing: 'sowing',
    tillage: 'tillage',
    harvest: 'harvest',
    monitoring: 'monitoring',
  };
  return map[aiCat];
}
