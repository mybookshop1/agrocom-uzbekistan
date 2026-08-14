import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Zap, ChevronDown, ChevronUp, X, Database } from 'lucide-react';
import { puTracker, type PuEvent } from '../services/puTracker';

const TYPE_LABEL = {
  process_image: 'IMG',
  statistics:    'STAT',
  catalog:       'CAT',
  token:         'TKN',
};

const TYPE_COLOR = {
  process_image: 'text-amber-400',
  statistics:    'text-blue-400',
  catalog:       'text-emerald-400',
  token:         'text-slate-400',
};

export const PuCounter: React.FC = () => {
  const [stats, setStats] = useState(puTracker.getStats());
  const [expanded, setExpanded] = useState(false);
  const [hidden, setHidden] = useState(false);
  
  useEffect(() => {
    return puTracker.subscribe(() => {
      setStats(puTracker.getStats());
    });
  }, []);
  
  if (hidden) return null;
  
  // Не показываем если ничего не было
  if (stats.callCount === 0 && stats.cacheHits === 0) return null;
  
  return (
    <div className="fixed bottom-4 right-4 z-[9999]">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="backdrop-blur-md bg-slate-900/90 border border-slate-700/60 rounded-2xl shadow-2xl overflow-hidden"
        style={{ minWidth: 240, maxWidth: 380 }}
      >
        {/* Compact header */}
        <button
          onClick={() => setExpanded(!expanded)}
          className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-800/50 transition-colors group"
        >
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-500/40 flex items-center justify-center">
              <Zap className="w-4 h-4 text-amber-400" />
            </div>
            <div className="text-left">
              <div className="text-[10px] text-slate-500 uppercase tracking-wider">Sentinel Hub PU</div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold text-amber-400">{stats.totalSpent.toFixed(2)}</span>
                <span className="text-xs text-slate-500">spent</span>
                {stats.totalSaved > 0 && (
                  <>
                    <span className="text-slate-600">•</span>
                    <Database className="w-3 h-3 text-emerald-400" />
                    <span className="text-sm font-bold text-emerald-400">{stats.totalSaved.toFixed(2)}</span>
                    <span className="text-xs text-slate-500">saved</span>
                  </>
                )}
              </div>
            </div>
          </div>
          
          <div className="flex items-center gap-1">
            <span className="text-[10px] text-slate-500 group-hover:text-slate-400">
              {expanded ? 'less' : 'more'}
            </span>
            {expanded ? (
              <ChevronDown className="w-4 h-4 text-slate-500" />
            ) : (
              <ChevronUp className="w-4 h-4 text-slate-500" />
            )}
          </div>
        </button>
        
        {/* Expanded log */}
        <AnimatePresence>
          {expanded && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="border-t border-slate-700/50 overflow-hidden"
            >
              <div className="px-4 py-2 grid grid-cols-2 gap-2 text-xs border-b border-slate-700/30">
                <div className="bg-amber-500/5 rounded-lg p-2 border border-amber-500/20">
                  <div className="text-[9px] text-slate-500 uppercase">API calls</div>
                  <div className="text-amber-400 font-bold text-lg">{stats.callCount}</div>
                </div>
                <div className="bg-emerald-500/5 rounded-lg p-2 border border-emerald-500/20">
                  <div className="text-[9px] text-slate-500 uppercase">Cache hits</div>
                  <div className="text-emerald-400 font-bold text-lg">{stats.cacheHits}</div>
                </div>
              </div>
              
              <div className="max-h-[200px] overflow-y-auto custom-scrollbar">
                {stats.events.map((e: PuEvent, idx: number) => {
                  const isSaved = (e.saved || 0) > 0;
                  return (
                    <div
                      key={idx}
                      className="flex items-center gap-2 px-4 py-2 text-xs border-b border-slate-800/40 hover:bg-slate-800/30"
                    >
                      <span className={`w-9 text-center text-[9px] font-bold rounded px-1 py-0.5 bg-slate-800/60 ${TYPE_COLOR[e.type]}`}>
                        {TYPE_LABEL[e.type]}
                      </span>
                      <span className="flex-1 text-slate-300 truncate" title={e.description}>
                        {e.description}
                      </span>
                      {isSaved ? (
                        <span className="text-emerald-400 font-mono text-[10px]">−{e.saved}</span>
                      ) : e.cost > 0 ? (
                        <span className="text-amber-400 font-mono text-[10px]">+{e.cost}</span>
                      ) : (
                        <span className="text-slate-600 font-mono text-[10px]">free</span>
                      )}
                    </div>
                  );
                })}
              </div>
              
              <div className="flex items-center justify-between px-4 py-2 border-t border-slate-700/50">
                <button
                  onClick={() => puTracker.reset()}
                  className="text-[10px] text-slate-500 hover:text-slate-300 uppercase tracking-wider"
                >
                  Reset
                </button>
                <button
                  onClick={() => setHidden(true)}
                  className="text-slate-500 hover:text-slate-300"
                  title="Hide widget"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
};
