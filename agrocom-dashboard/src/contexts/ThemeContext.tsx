import React, { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';

export type Theme = 'dark' | 'light';

interface ThemeContextType {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  /** true если тема загружена из localStorage, false если используется system preference */
  isExplicit: boolean;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);
const STORAGE_KEY = 'agrocom_theme';

// =============================================================
// Применение темы к <html>: ставим класс .dark или .light
// =============================================================
function applyThemeClass(theme: Theme) {
  const html = document.documentElement;
  // Плавный переход на момент переключения
  html.classList.add('theme-transition');
  
  if (theme === 'light') {
    html.classList.add('light');
    html.classList.remove('dark');
  } else {
    html.classList.add('dark');
    html.classList.remove('light');
  }
  
  // Снимаем transition-класс после анимации
  window.setTimeout(() => {
    html.classList.remove('theme-transition');
  }, 350);
}

// =============================================================
// Резолвим тему: сначала localStorage, потом prefers-color-scheme
// =============================================================
function resolveInitialTheme(): { theme: Theme; isExplicit: boolean } {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') {
      return { theme: stored, isExplicit: true };
    }
  } catch {}
  
  // Системные настройки
  if (typeof window !== 'undefined' && window.matchMedia) {
    const prefersLight = window.matchMedia('(prefers-color-scheme: light)').matches;
    return { theme: prefersLight ? 'light' : 'dark', isExplicit: false };
  }
  
  return { theme: 'dark', isExplicit: false };
}

// =============================================================
// PROVIDER
// =============================================================
export const ThemeProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  // Инициализируем сразу до первой отрисовки, чтобы избежать FOUC
  const [{ theme, isExplicit }, setState] = useState(() => {
    const initial = resolveInitialTheme();
    // Применяем класс СИНХРОННО до рендера
    if (typeof document !== 'undefined') {
      const html = document.documentElement;
      if (initial.theme === 'light') {
        html.classList.add('light');
        html.classList.remove('dark');
      } else {
        html.classList.add('dark');
        html.classList.remove('light');
      }
    }
    return initial;
  });
  
  const setTheme = useCallback((next: Theme) => {
    setState({ theme: next, isExplicit: true });
    try { localStorage.setItem(STORAGE_KEY, next); } catch {}
    applyThemeClass(next);
  }, []);
  
  const toggleTheme = useCallback(() => {
    setTheme(theme === 'dark' ? 'light' : 'dark');
  }, [theme, setTheme]);
  
  // Слушаем изменение системной темы — но только если у пользователя нет
  // явного выбора (не сохранено в localStorage)
  useEffect(() => {
    if (isExplicit) return;
    if (typeof window === 'undefined' || !window.matchMedia) return;
    
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const handler = (e: MediaQueryListEvent) => {
      const next: Theme = e.matches ? 'light' : 'dark';
      setState(s => ({ ...s, theme: next }));
      applyThemeClass(next);
    };
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [isExplicit]);
  
  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme, isExplicit }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
};
