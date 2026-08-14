import React, { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

type SidebarMode = 'collapsed' | 'expanded' | 'hidden';

interface SidebarContextType {
  /** Текущий режим сайдбара */
  mode: SidebarMode;
  /** Переключение между collapsed и expanded (явное действие пользователя) */
  toggle: () => void;
  /** Полное скрытие/показ (явное действие пользователя) */
  setHidden: (hidden: boolean) => void;
  /** Программная установка режима без явного действия (auto-hide) */
  autoSetMode: (mode: SidebarMode) => void;
  /** Явно ли пользователь управлял сайдбаром (тогда не auto-hide) */
  userOverride: boolean;
  /** Удобные булевы */
  isCollapsed: boolean;
  isHidden: boolean;
}

const SidebarContext = createContext<SidebarContextType | null>(null);

const STORAGE_KEY = 'agrocom_sidebar_mode';
const OVERRIDE_KEY = 'agrocom_sidebar_user_override';

export const SidebarProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [mode, setMode] = useState<SidebarMode>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored === 'collapsed' || stored === 'expanded' || stored === 'hidden') {
        return stored;
      }
    } catch {
      // ignore
    }
    return 'collapsed';
  });

  const [userOverride, setUserOverride] = useState<boolean>(() => {
    try {
      return localStorage.getItem(OVERRIDE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, mode); } catch { /* ignore */ }
  }, [mode]);

  useEffect(() => {
    try { localStorage.setItem(OVERRIDE_KEY, String(userOverride)); } catch { /* ignore */ }
  }, [userOverride]);

  const toggle = () => {
    setUserOverride(true);
    setMode(current => {
      if (current === 'hidden') return 'collapsed';
      return current === 'collapsed' ? 'expanded' : 'collapsed';
    });
  };

  const setHidden = (hidden: boolean) => {
    setUserOverride(true);
    setMode(hidden ? 'hidden' : 'collapsed');
  };

  // Программная установка (auto-hide для single-item ролей).
  // Не помечает userOverride.
  const autoSetMode = (next: SidebarMode) => {
    if (!userOverride) {
      setMode(next);
    }
  };

  return (
    <SidebarContext.Provider
      value={{
        mode,
        toggle,
        setHidden,
        autoSetMode,
        userOverride,
        isCollapsed: mode === 'collapsed',
        isHidden: mode === 'hidden',
      }}
    >
      {children}
    </SidebarContext.Provider>
  );
};

export const useSidebar = (): SidebarContextType => {
  const ctx = useContext(SidebarContext);
  if (!ctx) {
    throw new Error('useSidebar must be used within SidebarProvider');
  }
  return ctx;
};
