import React, { useEffect, useMemo, useState } from 'react';
import {
  UserPlus, Shield, RefreshCw, Copy, Check, Loader2, AlertCircle, KeyRound,
  Ban, CircleCheck, Dices, X,
} from 'lucide-react';
import { GlassCard } from '../../components/ui/GlassCard';
import { useLanguage } from '../../i18n/LanguageContext';
import { ApiError } from '../../api/client';
import { regionsApi, districtsApi, farmsApi } from '../../api/catalogApi';
import { createUser, listUsers, setStatus, resetPassword, type CreateUserDto } from '../../api/usersApi';
import type { Account } from '../../api/authApi';
import type { District, Farm, Region, UserRole } from '../../types';

type ScopeType = 'region' | 'district' | 'farm';
type ProvisionRole = Exclude<UserRole, 'super_admin' | 'agronomist'>;

const ROLE_DEFS: Array<{ id: ProvisionRole; ru: string; uz: string; scope: ScopeType }> = [
  { id: 'region',         ru: 'Область (Хокимият)', uz: 'Viloyat (Hokimiyat)', scope: 'region' },
  { id: 'district',       ru: 'Район — надзор',     uz: 'Tuman — nazorat',     scope: 'district' },
  { id: 'district_admin', ru: 'Админ района',       uz: 'Tuman admini',        scope: 'district' },
  { id: 'farmer',         ru: 'Фермер',             uz: 'Fermer',              scope: 'farm' },
];

function genPassword(len = 16): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const arr = new Uint32Array(len);
  crypto.getRandomValues(arr);
  let out = '';
  for (let i = 0; i < len; i++) out += chars[arr[i] % chars.length];
  return out;
}

const CopyBtn: React.FC<{ value: string }> = ({ value }) => {
  const [done, setDone] = useState(false);
  return (
    <button
      onClick={() => { navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500); }}
      className="p-1.5 rounded-lg bg-slate-700/50 hover:bg-slate-700 text-slate-300"
      title="Copy"
    >
      {done ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
    </button>
  );
};

export const AdminAccounts: React.FC = () => {
  const { language } = useLanguage();
  const uz = language === 'uz';
  const tr = (ru: string, u: string) => (uz ? u : ru);

  const [regions, setRegions] = useState<Region[]>([]);
  const [districts, setDistricts] = useState<District[]>([]);
  const [farms, setFarms] = useState<Farm[]>([]);
  const [users, setUsers] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);

  const [loginStr, setLoginStr] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState(genPassword());
  const [role, setRole] = useState<ProvisionRole>('farmer');
  const [scopeId, setScopeId] = useState('');

  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdCreds, setCreatedCreds] = useState<{ login: string; password: string } | null>(null);
  const [resetCreds, setResetCreds] = useState<{ login: string; password: string } | null>(null);

  const roleDef = ROLE_DEFS.find(r => r.id === role)!;

  const scopeOptions = useMemo(() => {
    if (roleDef.scope === 'region') return regions.map(r => ({ id: r.id, label: uz ? r.name_uz : r.name_ru }));
    if (roleDef.scope === 'district') return districts.map(d => ({ id: d.id, label: uz ? d.name_uz : d.name_ru }));
    return farms.map(f => ({ id: f.id, label: `${f.ownerName} — ${f.contactPhone}` }));
  }, [roleDef.scope, regions, districts, farms, uz]);

  const reloadUsers = async () => {
    try { setUsers(await listUsers()); } catch { /* ignore */ }
  };

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const [r, d, f, u] = await Promise.all([
          regionsApi.list(), districtsApi.list(), farmsApi.list(), listUsers(),
        ]);
        setRegions(r); setDistricts(d); setFarms(f); setUsers(u);
      } catch (e) {
        setError(e instanceof ApiError ? (e.problem.detail || e.message) : tr('Не удалось загрузить данные', 'Maʼlumotlarni yuklab boʻlmadi'));
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // сбросить выбранный scope при смене типа роли
  useEffect(() => { setScopeId(''); }, [roleDef.scope]);

  const canCreate = loginStr.trim().length >= 3 && password.length >= 12 && !!scopeId && !creating;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!canCreate) return;
    setCreating(true);
    try {
      const dto: CreateUserDto = {
        login: loginStr.trim(),
        password,
        role,
        scope_type: roleDef.scope,
        scope_id: scopeId,
        full_name: fullName.trim() || undefined,
      };
      await createUser(dto);
      setCreatedCreds({ login: dto.login, password });
      setLoginStr(''); setFullName(''); setPassword(genPassword()); setScopeId('');
      await reloadUsers();
    } catch (err) {
      setError(err instanceof ApiError
        ? (err.status === 409 ? tr('Такой логин уже занят', 'Bunday login band')
           : err.problem.detail || err.message)
        : tr('Ошибка сети', 'Tarmoq xatosi'));
    } finally {
      setCreating(false);
    }
  };

  const handleToggle = async (a: Account) => {
    try {
      await setStatus(a.id, a.status === 'active' ? 'disabled' : 'active');
      await reloadUsers();
    } catch { /* ignore */ }
  };

  const handleReset = async (a: Account) => {
    try {
      const res = await resetPassword(a.id);
      setResetCreds({ login: a.login, password: res.temporary_password });
    } catch { /* ignore */ }
  };

  const roleLabel = (r: UserRole) => ROLE_DEFS.find(x => x.id === r)?.[uz ? 'uz' : 'ru'] ?? r;
  const scopeLabel = (a: Account): string => {
    if (a.scope_type === 'global') return '—';
    if (a.scope_type === 'region') return regions.find(r => r.id === a.scope_id)?.[uz ? 'name_uz' : 'name_ru'] ?? a.scope_id ?? '';
    if (a.scope_type === 'district') return districts.find(d => d.id === a.scope_id)?.[uz ? 'name_uz' : 'name_ru'] ?? a.scope_id ?? '';
    return farms.find(f => f.id === a.scope_id)?.ownerName ?? a.scope_id ?? '';
  };

  const inputCls = 'w-full px-3 py-2.5 bg-slate-800/40 border border-slate-700/60 rounded-xl text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500/50';

  return (
    <div className="p-8 space-y-6 max-w-6xl">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center">
          <Shield className="w-5 h-5 text-rose-400" />
        </div>
        <div>
          <h2 className="text-2xl font-bold text-white">{tr('Аккаунты пользователей', 'Foydalanuvchi hisoblari')}</h2>
          <p className="text-slate-400 text-sm">
            {tr('Создание логинов и паролей для ролей. Пользователь сменит пароль при первом входе.',
                'Rollar uchun login va parol yaratish. Foydalanuvchi birinchi kirishda parolni almashtiradi.')}
          </p>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 px-4 py-3 rounded-xl bg-red-500/12 border border-red-500/35 text-red-300 text-sm">
          <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" /><span>{error}</span>
        </div>
      )}

      {/* Создание */}
      <GlassCard>
        <h3 className="text-sm font-bold text-white mb-4 flex items-center gap-2">
          <UserPlus className="w-4 h-4 text-emerald-400" /> {tr('Новый аккаунт', 'Yangi hisob')}
        </h3>
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5 uppercase tracking-wider">{tr('Логин', 'Login')} *</label>
              <input type="text" value={loginStr} onChange={e => setLoginStr(e.target.value)} placeholder="koson_admin" className={inputCls} autoComplete="off" />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5 uppercase tracking-wider">{tr('Имя (ФИО)', 'Ism (FISH)')}</label>
              <input type="text" value={fullName} onChange={e => setFullName(e.target.value)} placeholder={tr('Каримов Акмал', 'Karimov Akmal')} className={inputCls} />
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1.5 uppercase tracking-wider">{tr('Пароль', 'Parol')} *</label>
            <div className="flex gap-2">
              <input type="text" value={password} onChange={e => setPassword(e.target.value)} className={`${inputCls} font-mono`} />
              <button type="button" onClick={() => setPassword(genPassword())} className="px-3 rounded-xl bg-slate-700/50 hover:bg-slate-700 text-slate-300 flex items-center gap-1.5 text-xs" title={tr('Сгенерировать', 'Yaratish')}>
                <Dices className="w-4 h-4" />
              </button>
            </div>
            <div className="text-[10px] text-slate-500 mt-1">{tr('Минимум 12 символов, буквы и цифры', 'Kamida 12 belgi, harf va raqam')}</div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5 uppercase tracking-wider">{tr('Роль', 'Rol')} *</label>
              <select value={role} onChange={e => setRole(e.target.value as typeof role)} className={inputCls}>
                {ROLE_DEFS.map(r => <option key={r.id} value={r.id}>{uz ? r.uz : r.ru}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1.5 uppercase tracking-wider">
                {roleDef.scope === 'region' ? tr('Область', 'Viloyat')
                  : roleDef.scope === 'district' ? tr('Район', 'Tuman')
                  : tr('Ферма', 'Ferma')} *
              </label>
              <select value={scopeId} onChange={e => setScopeId(e.target.value)} className={inputCls}>
                <option value="">{tr('— выберите —', '— tanlang —')}</option>
                {scopeOptions.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
              {scopeOptions.length === 0 && (
                <div className="text-[10px] text-amber-400 mt-1">
                  {roleDef.scope === 'farm'
                    ? tr('Нет ферм. Сначала создайте ферму.', 'Ferma yoʻq. Avval ferma yarating.')
                    : tr('Нет объектов для привязки.', 'Bogʻlash uchun obyekt yoʻq.')}
                </div>
              )}
            </div>
          </div>

          <button type="submit" disabled={!canCreate}
            className="flex items-center gap-2 px-5 py-2.5 bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-40 disabled:cursor-not-allowed border border-emerald-500/40 text-emerald-300 rounded-xl text-sm font-medium">
            {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
            {tr('Создать аккаунт', 'Hisob yaratish')}
          </button>
        </form>
      </GlassCard>

      {/* Список */}
      <GlassCard>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-bold text-white">{tr('Аккаунты', 'Hisoblar')}: {users.length}</h3>
          <button onClick={reloadUsers} className="p-2 rounded-lg bg-slate-800/50 hover:bg-slate-700 text-slate-400" title={tr('Обновить', 'Yangilash')}>
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
        {loading ? (
          <div className="py-8 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-slate-500" /></div>
        ) : users.length === 0 ? (
          <div className="text-sm text-slate-500 py-6 text-center">{tr('Пока нет аккаунтов', 'Hozircha hisoblar yoʻq')}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-700/50">
                  <th className="py-2 pr-3">{tr('Логин', 'Login')}</th>
                  <th className="py-2 pr-3">{tr('Роль', 'Rol')}</th>
                  <th className="py-2 pr-3">{tr('Зона', 'Hudud')}</th>
                  <th className="py-2 pr-3">{tr('Статус', 'Holat')}</th>
                  <th className="py-2 pr-3 text-right">{tr('Действия', 'Amallar')}</th>
                </tr>
              </thead>
              <tbody>
                {users.map(a => (
                  <tr key={a.id} className="border-b border-slate-800/50 hover:bg-slate-800/20">
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-white">{a.login}</div>
                      {a.full_name && <div className="text-[11px] text-slate-500">{a.full_name}</div>}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-300">{roleLabel(a.role)}</td>
                    <td className="py-2.5 pr-3 text-slate-400 text-xs">{scopeLabel(a)}</td>
                    <td className="py-2.5 pr-3">
                      {a.role === 'super_admin' ? (
                        <span className="px-2 py-0.5 rounded-md text-[11px] bg-rose-500/15 text-rose-300">super_admin</span>
                      ) : a.status === 'active' ? (
                        <span className="px-2 py-0.5 rounded-md text-[11px] bg-emerald-500/15 text-emerald-300">{tr('активен', 'faol')}</span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md text-[11px] bg-slate-600/30 text-slate-400">{tr('заблокирован', 'bloklangan')}</span>
                      )}
                      {a.must_change_password && a.role !== 'super_admin' && (
                        <span className="ml-1 px-1.5 py-0.5 rounded-md text-[10px] bg-amber-500/15 text-amber-300">{tr('сменить пароль', 'parol almashtirish')}</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-1">
                      {a.role !== 'super_admin' && (
                        <div className="flex items-center justify-end gap-1.5">
                          <button onClick={() => handleReset(a)} className="p-1.5 rounded-lg bg-slate-800/50 hover:bg-amber-500/15 text-slate-400 hover:text-amber-300" title={tr('Сбросить пароль', 'Parolni tiklash')}>
                            <KeyRound className="w-3.5 h-3.5" />
                          </button>
                          <button onClick={() => handleToggle(a)}
                            className={`p-1.5 rounded-lg bg-slate-800/50 ${a.status === 'active' ? 'hover:bg-red-500/15 text-slate-400 hover:text-red-300' : 'hover:bg-emerald-500/15 text-slate-400 hover:text-emerald-300'}`}
                            title={a.status === 'active' ? tr('Заблокировать', 'Bloklash') : tr('Разблокировать', 'Faollashtirish')}>
                            {a.status === 'active' ? <Ban className="w-3.5 h-3.5" /> : <CircleCheck className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassCard>

      {/* Модалка с созданными креденшелами */}
      {(createdCreds || resetCreds) && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4" onClick={() => { setCreatedCreds(null); setResetCreds(null); }}>
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700 p-6" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-emerald-400" />
                {createdCreds ? tr('Аккаунт создан', 'Hisob yaratildi') : tr('Пароль сброшен', 'Parol tiklandi')}
              </h3>
              <button onClick={() => { setCreatedCreds(null); setResetCreds(null); }} className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-xs text-amber-300 mb-4">
              {tr('Передайте эти данные пользователю. Пароль показывается ОДИН раз — при первом входе его попросят сменить.',
                  'Bu maʼlumotni foydalanuvchiga bering. Parol BIR marta koʻrsatiladi — birinchi kirishda almashtirish soʻraladi.')}
            </p>
            {(() => {
              const creds = createdCreds ?? resetCreds!;
              return (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-800/60 border border-slate-700">
                    <div className="min-w-0"><div className="text-[10px] text-slate-500 uppercase">{tr('Логин', 'Login')}</div><div className="font-mono text-sm text-white truncate">{creds.login}</div></div>
                    <CopyBtn value={creds.login} />
                  </div>
                  <div className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-800/60 border border-slate-700">
                    <div className="min-w-0"><div className="text-[10px] text-slate-500 uppercase">{tr('Пароль', 'Parol')}</div><div className="font-mono text-sm text-white truncate">{creds.password}</div></div>
                    <CopyBtn value={creds.password} />
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
};
