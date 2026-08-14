import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Leaf, Globe, Sun, Moon, LogIn, KeyRound, Loader2, ArrowRight, AlertCircle } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';
import { useTheme } from '../contexts/ThemeContext';
import { cn } from '../components/ui/GlassCard';
import { ApiError } from '../api/client';
import * as authApi from '../api/authApi';

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { login } = useAuth();
  const { language, setLanguage } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const isLight = theme === 'light';
  const uz = language === 'uz';

  const [view, setView] = useState<'login' | 'change'>('login');
  const [loginStr, setLoginStr] = useState('');
  const [password, setPassword] = useState('');
  const [changeToken, setChangeToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const tr = (ru: string, u: string) => (uz ? u : ru);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await login(loginStr.trim(), password);
      if (res.kind === 'change_required') {
        setChangeToken(res.change_token);
        setPassword('');
        setView('change');
      } else {
        navigate('/');
      }
    } catch (err) {
      const msg = err instanceof ApiError
        ? (err.status === 401 ? tr('Неверный логин или пароль', 'Login yoki parol notoʻgʻri')
           : err.status === 429 ? tr('Слишком много попыток. Подождите минуту.', 'Juda koʻp urinish. Bir daqiqa kuting.')
           : err.problem.code === 'api_base_misconfigured'
             ? tr('API-сервер недоступен по адресу этого сайта — ошибка деплоя, а не сети.',
                  'API server bu sayt manzilida mavjud emas — bu deploy xatosi, tarmoq emas.')
           : err.problem.detail || err.message)
        : tr('Ошибка сети. Сервер недоступен?', 'Tarmoq xatosi. Server ishlamayaptimi?');
      setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 12) {
      setError(tr('Пароль — минимум 12 символов', 'Parol — kamida 12 belgi'));
      return;
    }
    // буква (любой алфавит, в т.ч. кириллица) + цифра — как на сервере
    if (!/\p{L}/u.test(newPassword) || !/[0-9]/.test(newPassword)) {
      setError(tr('Пароль должен содержать хотя бы одну букву и одну цифру',
                  'Parolda kamida bitta harf va bitta raqam boʻlishi shart'));
      return;
    }
    if (newPassword !== confirm) {
      setError(tr('Пароли не совпадают', 'Parollar mos kelmadi'));
      return;
    }
    setBusy(true);
    // Шаг 1: собственно смена пароля (тут показываем точную ошибку сервера).
    try {
      await authApi.changePasswordForced(changeToken, newPassword);
    } catch (err) {
      setBusy(false);
      const msg = err instanceof ApiError
        ? (err.problem.detail || err.problem.title || `${tr('Ошибка', 'Xato')} ${err.status}`)
        : tr('Сеть недоступна. Проверьте соединение.', 'Tarmoq xatosi.');
      setError(msg);
      return;
    }
    // Шаг 2: пароль уже сменён — пробуем войти автоматически.
    try {
      const res = await login(loginStr.trim(), newPassword);
      if (res.kind === 'ok') { navigate('/'); return; }
    } catch {
      /* не критично — пароль уже изменён, попросим войти вручную */
    }
    setBusy(false);
    setView('login');
    setPassword('');
    setNewPassword('');
    setConfirm('');
    setError(tr('Пароль изменён. Войдите с новым паролем.', 'Parol almashtirildi. Yangi parol bilan kiring.'));
  };

  const inputCls = cn(
    'w-full px-4 py-3 rounded-xl border text-sm transition-all focus:outline-none',
    isLight
      ? 'bg-white/80 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:border-emerald-400'
      : 'bg-slate-800/50 border-slate-700/60 text-white placeholder:text-slate-500 focus:border-emerald-500/60',
  );

  return (
    <div
      className="min-h-screen font-sans relative overflow-hidden flex items-center justify-center p-6 transition-colors duration-300"
      style={{ background: 'var(--bg-app)', color: 'var(--fg-primary)' }}
    >
      {/* Ambient blobs */}
      <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
        <div className="absolute top-[-10%] left-[-10%] w-[60%] h-[60%] rounded-full blur-[150px]" style={{ backgroundColor: 'var(--blob-1)' }} />
        <div className="absolute bottom-[-10%] right-[-10%] w-[60%] h-[60%] rounded-full blur-[150px]" style={{ backgroundColor: 'var(--blob-2)' }} />
      </div>

      {/* Controls */}
      <div className="absolute top-6 right-6 z-20 flex items-center gap-2">
        <button
          onClick={toggleTheme}
          className={cn('p-2.5 rounded-xl border backdrop-blur-md transition-all',
            isLight ? 'bg-white/80 border-slate-200/80 text-amber-600 hover:bg-amber-50'
                    : 'bg-slate-800/50 border-slate-700/50 text-slate-300 hover:text-amber-400')}
        >
          {isLight ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
        <button
          onClick={() => setLanguage(uz ? 'ru' : 'uz')}
          className={cn('flex items-center gap-2 px-4 py-2.5 rounded-xl border backdrop-blur-md transition-all',
            isLight ? 'bg-white/80 border-slate-200/80 text-slate-700 hover:border-emerald-400'
                    : 'bg-slate-800/50 border-slate-700/50 text-slate-300 hover:border-emerald-500/50')}
        >
          <Globe className={cn('w-4 h-4', isLight ? 'text-emerald-600' : 'text-emerald-400')} />
          <span className="text-sm font-medium uppercase">{language}</span>
        </button>
      </div>

      <motion.div
        className="relative z-10 w-full max-w-md"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center gap-3 mb-5">
            <div className={cn('w-12 h-12 rounded-2xl flex items-center justify-center border',
              isLight ? 'bg-emerald-100 border-emerald-300' : 'bg-emerald-500/20 border-emerald-500/50')}>
              <Leaf className={cn('w-7 h-7', isLight ? 'text-emerald-700' : 'text-emerald-400')} />
            </div>
            <h1 className={cn('text-3xl font-bold tracking-wider', isLight ? 'text-slate-900' : 'text-white')}>
              Agro<span className={isLight ? 'text-emerald-700' : 'text-emerald-400'}>Com</span>
            </h1>
          </div>
          <p className="text-base" style={{ color: 'var(--fg-muted)' }}>
            {view === 'login'
              ? tr('Вход в платформу', 'Platformaga kirish')
              : tr('Смените пароль для первого входа', 'Birinchi kirish uchun parolni almashtiring')}
          </p>
        </div>

        {/* Card */}
        <div
          className={cn('rounded-2xl border backdrop-blur-md p-6',
            isLight ? 'bg-white/70 border-slate-200/80 shadow-[0_8px_40px_rgba(0,0,0,0.06)]'
                    : 'bg-slate-900/40 border-slate-700/50')}
        >
          {error && (
            <div className="mb-4 flex items-start gap-2 px-3 py-2.5 rounded-xl bg-red-500/12 border border-red-500/35 text-red-400 text-sm">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {view === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs mb-1.5 uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
                  {tr('Логин', 'Login')}
                </label>
                <input
                  type="text"
                  autoFocus
                  autoComplete="username"
                  value={loginStr}
                  onChange={(e) => setLoginStr(e.target.value)}
                  placeholder="superadmin"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs mb-1.5 uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
                  {tr('Пароль', 'Parol')}
                </label>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className={inputCls}
                />
              </div>
              <button
                type="submit"
                disabled={busy || !loginStr.trim() || !password}
                className="w-full mt-2 py-3 rounded-xl font-semibold flex items-center justify-center gap-2 text-sm text-white transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                style={{ background: 'var(--accent, #059669)', boxShadow: '0 6px 20px rgba(5,150,105,0.25)' }}
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
                {tr('Войти', 'Kirish')}
              </button>
            </form>
          ) : (
            <form onSubmit={handleChange} className="space-y-4">
              <div className="flex items-center gap-2 text-sm mb-1" style={{ color: 'var(--fg-muted)' }}>
                <KeyRound className="w-4 h-4 text-amber-400" />
                {tr('Задайте новый пароль (мин. 12 символов, буквы и цифры)',
                    'Yangi parol kiriting (kamida 12 belgi, harf va raqam)')}
              </div>
              <div>
                <label className="block text-xs mb-1.5 uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
                  {tr('Новый пароль', 'Yangi parol')}
                </label>
                <input
                  type="password"
                  autoFocus
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs mb-1.5 uppercase tracking-wider" style={{ color: 'var(--fg-muted)' }}>
                  {tr('Повторите пароль', 'Parolni takrorlang')}
                </label>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  className={inputCls}
                />
              </div>
              <button
                type="submit"
                disabled={busy || !newPassword || !confirm}
                className="w-full mt-2 py-3 rounded-xl font-semibold flex items-center justify-center gap-2 text-sm text-white transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                style={{ background: 'var(--accent, #059669)', boxShadow: '0 6px 20px rgba(5,150,105,0.25)' }}
              >
                {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
                {tr('Сохранить и войти', 'Saqlash va kirish')}
              </button>
            </form>
          )}
        </div>

        <div className="text-center mt-8 text-sm" style={{ color: 'var(--fg-subtle)' }}>
          AgroCom — AgTech 4.0 Platform • © 2026
        </div>
      </motion.div>
    </div>
  );
};
