import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Trophy, ArrowUp, ArrowDown, Award, Droplets, Sprout, AlertTriangle,
  TrendingUp, ChevronRight,
} from 'lucide-react';
import { GlassCard } from '../ui/GlassCard';
import { aggregateDistrict } from '../../utils/derivedState';
import { aggregateAgroAnalytics } from '../../utils/agroAnalytics';
import type { District, Plot } from '../../types';

interface DistrictBenchmarkTableProps {
  districts: District[];
  /** Все поля региона — для расчёта агрегатов по каждому району */
  allPlots: Plot[];
  language: 'uz' | 'ru';
}

type SortKey = 'score' | 'area' | 'plots' | 'water' | 'carbon';

// =============================================================
// DistrictBenchmarkTable — таблица-рейтинг районов области
//
// Каждая строка показывает:
//   - № места
//   - Название района
//   - Общий рейтинг (A+/A/B/C)
//   - Кол-во полей и га
//   - Сэкономлено воды
//   - Углеродные кредиты
//   - Кол-во рисков (критические алерты)
// =============================================================

export const DistrictBenchmarkTable: React.FC<DistrictBenchmarkTableProps> = ({
  districts, allPlots, language,
}) => {
  const navigate = useNavigate();
  const [sortBy, setSortBy] = useState<SortKey>('score');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  
  // Считаем для каждого района агрегированные показатели
  const rows = useMemo(() => {
    return districts.map(d => {
      const plots = allPlots.filter(p => p.districtId === d.id);
      const agro = aggregateAgroAnalytics(plots);
      const derived = aggregateDistrict(plots);
      
      return {
        district: d,
        score: agro.avgBenchmarkScore,
        plotCount: plots.length,
        // totalArea теперь derived (из плотов), а не из district.totalArea (поле удалено)
        totalArea: derived.totalArea,
        waterSaved: agro.totalWaterSaved_m3,
        carbon: agro.totalCarbonCredits_t,
        risks: agro.frostCritical + agro.waterCritical + agro.pestActive + agro.salinityIssues,
        avgNDVI: derived.avgNDVI ?? 0,
      };
    });
  }, [districts, allPlots]);
  
  const sortedRows = useMemo(() => {
    const copy = [...rows];
    copy.sort((a, b) => {
      let av = 0, bv = 0;
      switch (sortBy) {
        case 'score':  av = a.score; bv = b.score; break;
        case 'area':   av = a.totalArea; bv = b.totalArea; break;
        case 'plots':  av = a.plotCount; bv = b.plotCount; break;
        case 'water':  av = a.waterSaved; bv = b.waterSaved; break;
        case 'carbon': av = a.carbon; bv = b.carbon; break;
      }
      return sortDir === 'desc' ? bv - av : av - bv;
    });
    return copy;
  }, [rows, sortBy, sortDir]);
  
  const handleSort = (key: SortKey) => {
    if (sortBy === key) setSortDir(d => d === 'desc' ? 'asc' : 'desc');
    else { setSortBy(key); setSortDir('desc'); }
  };
  
  const SortHeader: React.FC<{
    label: string; sortKey: SortKey; align?: 'left' | 'right'; className?: string;
  }> = ({ label, sortKey, align = 'right', className }) => (
    <button
      onClick={() => handleSort(sortKey)}
      className={`flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider transition-colors hover:text-emerald-400 ${
        align === 'right' ? 'justify-end ml-auto' : 'justify-start'
      } ${className ?? ''}`}
      style={{ color: sortBy === sortKey ? '#10B981' : 'var(--fg-muted)' }}
    >
      {label}
      {sortBy === sortKey && (
        sortDir === 'desc'
          ? <ArrowDown className="w-3 h-3" />
          : <ArrowUp className="w-3 h-3" />
      )}
    </button>
  );
  
  const getGrade = (score: number) => {
    if (score >= 90) return { letter: 'A+', color: 'text-emerald-400', bg: 'bg-emerald-500/15' };
    if (score >= 80) return { letter: 'A',  color: 'text-emerald-400', bg: 'bg-emerald-500/10' };
    if (score >= 70) return { letter: 'B+', color: 'text-amber-400',   bg: 'bg-amber-500/10' };
    if (score >= 60) return { letter: 'B',  color: 'text-amber-400',   bg: 'bg-amber-500/10' };
    if (score >= 45) return { letter: 'C',  color: 'text-orange-400',  bg: 'bg-orange-500/10' };
    return { letter: 'D', color: 'text-red-400', bg: 'bg-red-500/10' };
  };
  
  return (
    <GlassCard>
      <div className="flex items-center gap-3 mb-5">
        <div className="p-2.5 rounded-xl bg-gradient-to-br from-amber-500/20 to-orange-500/20 border border-amber-500/30">
          <Trophy className="w-5 h-5 text-amber-400" />
        </div>
        <div>
          <h3 className="text-lg font-bold" style={{ color: 'var(--fg-primary)' }}>
            {language === 'uz' ? 'Tumanlar reytingi' : 'Рейтинг районов'}
          </h3>
          <p className="text-xs" style={{ color: 'var(--fg-muted)' }}>
            {language === 'uz'
              ? 'Hosildorlik, suv samaradorligi va alertlar boʻyicha'
              : 'По продуктивности, эффективности воды и тревогам'}
          </p>
        </div>
      </div>
      
      {/* Header — desktop */}
      <div className="hidden md:grid grid-cols-12 gap-3 px-3 pb-2 mb-1 border-b" style={{ borderColor: 'var(--border-subtle)' }}>
        <div className="col-span-1 text-[11px] font-semibold uppercase" style={{ color: 'var(--fg-muted)' }}>
          №
        </div>
        <div className="col-span-3">
          <SortHeader label={language === 'uz' ? 'Tuman' : 'Район'} sortKey="score" align="left" />
        </div>
        <div className="col-span-1">
          <SortHeader label={language === 'uz' ? 'Reyting' : 'Балл'} sortKey="score" />
        </div>
        <div className="col-span-2">
          <SortHeader label={language === 'uz' ? 'Yer' : 'Поля'} sortKey="plots" />
        </div>
        <div className="col-span-2">
          <SortHeader label={language === 'uz' ? 'Suv tejaldi' : 'Вода'} sortKey="water" />
        </div>
        <div className="col-span-2">
          <SortHeader label={language === 'uz' ? 'Karbon' : 'Карбон'} sortKey="carbon" />
        </div>
        <div className="col-span-1 text-right">
          <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
            {language === 'uz' ? 'Xavf' : 'Риски'}
          </span>
        </div>
      </div>
      
      {/* Rows */}
      <div className="space-y-1.5">
        {sortedRows.map((row, idx) => {
          const grade = getGrade(row.score);
          const isTop3 = idx < 3 && sortBy === 'score' && sortDir === 'desc';
          const medalColor = idx === 0 ? '#FBBF24' : idx === 1 ? '#9CA3AF' : '#A16207';
          
          return (
            <motion.div
              key={row.district.id}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: idx * 0.03 }}
              onClick={() => navigate(`/district/${row.district.id}`)}
              className="grid grid-cols-12 gap-3 px-3 py-3 rounded-xl border cursor-pointer transition-all hover:scale-[1.005] hover:shadow-md group"
              style={{
                background: isTop3 ? 'var(--bg-elevated)' : 'transparent',
                borderColor: isTop3 ? 'var(--accent-soft)' : 'var(--border-subtle)',
              }}
            >
              {/* № */}
              <div className="col-span-1 flex items-center">
                {isTop3 ? (
                  <div className="flex items-center gap-1">
                    <Trophy className="w-3.5 h-3.5" style={{ color: medalColor }} />
                    <span className="text-sm font-bold" style={{ color: medalColor }}>{idx + 1}</span>
                  </div>
                ) : (
                  <span className="text-sm font-bold" style={{ color: 'var(--fg-subtle)' }}>{idx + 1}</span>
                )}
              </div>
              
              {/* Name */}
              <div className="col-span-3 md:col-span-3 col-start-1 md:col-start-auto flex items-center min-w-0">
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate" style={{ color: 'var(--fg-primary)' }}>
                    {language === 'uz' ? row.district.name_uz : row.district.name_ru}
                  </div>
                  <div className="text-[10px]" style={{ color: 'var(--fg-subtle)' }}>
                    NDVI: {row.avgNDVI.toFixed(2)}
                  </div>
                </div>
              </div>
              
              {/* Grade */}
              <div className="col-span-1 flex items-center justify-end md:justify-end">
                <div className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg ${grade.bg}`}>
                  <span className={`text-sm font-extrabold ${grade.color}`}>{grade.letter}</span>
                  <span className="text-[10px] font-medium" style={{ color: 'var(--fg-muted)' }}>
                    {row.score}
                  </span>
                </div>
              </div>
              
              {/* Plots */}
              <div className="col-span-2 flex items-center justify-end gap-1.5">
                <Sprout className="w-3.5 h-3.5 text-emerald-400" />
                <div className="text-right">
                  <div className="text-sm font-semibold" style={{ color: 'var(--fg-primary)' }}>
                    {row.plotCount}
                  </div>
                  <div className="text-[10px]" style={{ color: 'var(--fg-subtle)' }}>
                    {(row.totalArea / 1000).toFixed(1)}k ha
                  </div>
                </div>
              </div>
              
              {/* Water saved */}
              <div className="col-span-2 flex items-center justify-end gap-1.5">
                <Droplets className="w-3.5 h-3.5 text-blue-400" />
                <div className="text-right">
                  <div className="text-sm font-semibold" style={{ color: 'var(--fg-primary)' }}>
                    {(row.waterSaved / 1000).toFixed(0)}k
                  </div>
                  <div className="text-[10px]" style={{ color: 'var(--fg-subtle)' }}>m³</div>
                </div>
              </div>
              
              {/* Carbon */}
              <div className="col-span-2 flex items-center justify-end gap-1.5">
                <Award className="w-3.5 h-3.5 text-amber-400" />
                <div className="text-right">
                  <div className="text-sm font-semibold" style={{ color: 'var(--fg-primary)' }}>
                    {row.carbon.toFixed(1)}
                  </div>
                  <div className="text-[10px]" style={{ color: 'var(--fg-subtle)' }}>tCO₂</div>
                </div>
              </div>
              
              {/* Risks */}
              <div className="col-span-1 flex items-center justify-end gap-1.5">
                {row.risks > 0 ? (
                  <>
                    <AlertTriangle className={`w-3.5 h-3.5 ${row.risks > 5 ? 'text-red-400' : 'text-amber-400'}`} />
                    <span className={`text-sm font-bold ${row.risks > 5 ? 'text-red-400' : 'text-amber-400'}`}>
                      {row.risks}
                    </span>
                  </>
                ) : (
                  <span className="text-emerald-400 text-xs font-semibold">✓</span>
                )}
                <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform"
                  style={{ color: 'var(--fg-subtle)' }} />
              </div>
            </motion.div>
          );
        })}
      </div>
      
      {/* Summary footer */}
      <div className="mt-5 pt-4 border-t flex flex-wrap items-center justify-between gap-3"
        style={{ borderColor: 'var(--border-subtle)' }}>
        <div className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--fg-muted)' }}>
          <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
          {language === 'uz' ? 'Jami:' : 'Итого:'}
          <span className="font-bold" style={{ color: 'var(--fg-primary)' }}>
            {(rows.reduce((s, r) => s + r.waterSaved, 0) / 1000000).toFixed(2)}M m³
          </span>
          <span style={{ color: 'var(--fg-subtle)' }}>
            {language === 'uz' ? 'suv tejaldi' : 'воды сохранено'}
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--fg-muted)' }}>
          <Award className="w-3.5 h-3.5 text-amber-400" />
          <span className="font-bold" style={{ color: 'var(--fg-primary)' }}>
            {rows.reduce((s, r) => s + r.carbon, 0).toFixed(1)}
          </span>
          <span style={{ color: 'var(--fg-subtle)' }}>
            {language === 'uz' ? 't CO₂ kreditlar' : 'т CO₂ кредитов'}
          </span>
        </div>
      </div>
    </GlassCard>
  );
};
