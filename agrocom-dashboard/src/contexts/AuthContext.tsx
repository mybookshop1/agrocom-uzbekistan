import React, { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import type { User } from '../types';
import * as authApi from '../api/authApi';
import type { Account, LoginResult } from '../api/authApi';
import { refreshSession } from '../api/client';

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  /** true пока на старте восстанавливаем сессию через refresh-cookie. */
  bootstrapping: boolean;
  /** Вход по логину/паролю. Возвращает результат (ok | требуется смена пароля). */
  login: (login: string, password: string) => Promise<LoginResult>;
  /** Завершить принудительную смену пароля и сразу войти под новым. */
  completeForcedChange: (changeToken: string, loginStr: string, newPassword: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Backend Account → frontend User (чтобы все компоненты работали со старым типом).
function accountToUser(a: Account): User {
  return {
    id: a.id,
    name: a.full_name?.trim() || a.login,
    role: a.role,
    email: a.login,
    scopeId: a.scope_id ?? '',
  };
}

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [bootstrapping, setBootstrapping] = useState(true);

  // Восстановление сессии на старте: refresh по httpOnly-cookie.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      // подчистим легаси-ключ старого демо-логина
      try { localStorage.removeItem('agrocom_user'); } catch { /* ignore */ }
      const res = await refreshSession();
      if (!cancelled) {
        if (res) setUser(accountToUser(res.account));
        setBootstrapping(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Принудительный выход, если refresh окончательно протух (из apiFetch).
  useEffect(() => {
    const onExpired = () => setUser(null);
    window.addEventListener('auth:expired', onExpired);
    return () => window.removeEventListener('auth:expired', onExpired);
  }, []);

  const login = useCallback(async (loginStr: string, password: string): Promise<LoginResult> => {
    const res = await authApi.login(loginStr, password);
    if (res.kind === 'ok') setUser(accountToUser(res.account));
    return res;
  }, []);

  const completeForcedChange = useCallback(
    async (changeToken: string, loginStr: string, newPassword: string): Promise<void> => {
      await authApi.changePasswordForced(changeToken, newPassword);
      const res = await authApi.login(loginStr, newPassword);
      if (res.kind === 'ok') setUser(accountToUser(res.account));
      else throw new Error('login after password change failed');
    },
    [],
  );

  const logout = useCallback(() => {
    void authApi.logout();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, isAuthenticated: !!user, bootstrapping, login, completeForcedChange, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};
