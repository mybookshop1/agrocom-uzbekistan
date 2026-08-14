import React, { createContext, useContext, useState, useCallback, useEffect, type ReactNode } from 'react';

// =============================================================
// HighlightContext — временная подсветка обновлённых полей.
// Используется чтобы пользователь видел, какие именно показатели
// изменились после внесения данных в дневник.
//
// Пример использования:
//   const { highlight, isHighlighted } = useHighlight();
//   highlight(['plot.X.soil_moisture', 'plot.X.water_reserve_days']);
//   <div className={isHighlighted('plot.X.soil_moisture') ? 'ring-2 ring-emerald-400' : ''}>...</div>
// =============================================================

interface HighlightContextType {
  /** Подсветить набор ключей на короткое время (по умолчанию 4с) */
  highlight: (keys: string[], durationMs?: number) => void;
  /** Проверить активна ли подсветка для ключа */
  isHighlighted: (key: string) => boolean;
  /** Текущий набор подсвеченных ключей (для перерисовки) */
  highlightedKeys: Set<string>;
  /** Версия — увеличивается при каждом highlight/clear для триггера ре-рендера */
  version: number;
}

const HighlightContext = createContext<HighlightContextType | null>(null);

export const HighlightProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [keys, setKeys] = useState<Set<string>>(() => new Set());
  const [version, setVersion] = useState(0);
  
  // Очищаем уже истёкшие ключи раз в секунду
  const [expiry] = useState<Map<string, number>>(() => new Map());
  
  useEffect(() => {
    const tick = setInterval(() => {
      const now = Date.now();
      let changed = false;
      for (const [key, exp] of expiry.entries()) {
        if (exp <= now) {
          expiry.delete(key);
          changed = true;
        }
      }
      if (changed) {
        setKeys(new Set(expiry.keys()));
        setVersion(v => v + 1);
      }
    }, 500);
    return () => clearInterval(tick);
  }, [expiry]);
  
  const highlight = useCallback((newKeys: string[], durationMs: number = 4000) => {
    const now = Date.now();
    for (const k of newKeys) {
      expiry.set(k, now + durationMs);
    }
    setKeys(new Set(expiry.keys()));
    setVersion(v => v + 1);
  }, [expiry]);
  
  const isHighlighted = useCallback((key: string) => keys.has(key), [keys]);
  
  return (
    <HighlightContext.Provider value={{ highlight, isHighlighted, highlightedKeys: keys, version }}>
      {children}
    </HighlightContext.Provider>
  );
};

export const useHighlight = (): HighlightContextType => {
  const ctx = useContext(HighlightContext);
  if (!ctx) {
    // Возвращаем no-op чтобы не падало если провайдер не подключён
    return {
      highlight: () => {},
      isHighlighted: () => false,
      highlightedKeys: new Set(),
      version: 0,
    };
  }
  return ctx;
};

/**
 * Утилита: возвращает CSS-классы для анимированной подсветки.
 * Использовать на любом UI элементе.
 */
export function highlightClass(active: boolean): string {
  if (!active) return '';
  return 'animate-pulse-highlight ring-2 ring-emerald-400/60 ring-offset-2 ring-offset-transparent';
}
