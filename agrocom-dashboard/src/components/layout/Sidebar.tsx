import React, { useEffect } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  LayoutDashboard, Map, Users, Bell, Tractor, Leaf, LogOut,
  Building2, Building, ShieldCheck, Shield, Sprout, ChevronLeft, ChevronRight,
  Stethoscope, KeyRound, Radio,
} from 'lucide-react';
import { cn } from '../ui/GlassCard';
import { useLanguage } from '../../i18n/LanguageContext';
type Lang = 'uz' | 'ru';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useSidebar } from '../../contexts/SidebarContext';

export const Sidebar: React.FC = () => {
  const { t, language } = useLanguage();
  const { user, logout } = useAuth();
  const { theme } = useTheme();
  const { mode, isCollapsed, isHidden, toggle, autoSetMode } = useSidebar();
  const navigate = useNavigate();
  const location = useLocation();
  
  const lang = language as Lang;

  const handleLogout = () => { logout(); navigate('/login'); };

  const isLight = theme === 'light';

  const buildMenu = () => {
    if (!user) return [];
    if (user.role === 'super_admin') {
      return [
        { to: '/admin',             label: t('admin.dashboard'),   icon: LayoutDashboard, exact: true },
        { to: '/admin/districts',   label: t('admin.districts'),   icon: Building },
        { to: '/admin/farmers',     label: t('admin.farmers'),     icon: Users },
        { to: '/admin/plots',       label: t('admin.plots'),       icon: Sprout },
        { to: '/admin/agronomists', label: t('admin.agronomists'), icon: Stethoscope },
        { to: '/admin/stations',    label: language === 'uz' ? 'Stansiyalar' : 'Станции', icon: Radio },
        { to: '/admin/accounts',    label: language === 'uz' ? 'Hisoblar' : 'Аккаунты', icon: KeyRound },
      ];
    } else if (user.role === 'district_admin') {
      return [
        { to: `/admin/district/${user.scopeId}`, label: t('admin.dashboard'), icon: LayoutDashboard, exact: true },
        // farmers/plots ведут на общие admin-страницы (отдельных district-scoped роутов нет;
        // раньше ссылки шли на несуществующие /admin/district/:id/farmers|plots → 404).
        { to: '/admin/farmers', label: t('admin.farmers'), icon: Users },
        { to: '/admin/plots',   label: t('admin.plots'),   icon: Sprout },
      ];
    } else if (user.role === 'region') {
      return [
        { to: `/region/${user.scopeId}`, label: t('nav.region.dashboard'), icon: LayoutDashboard, exact: true },
      ];
    } else if (user.role === 'district') {
      return [
        { to: `/district/${user.scopeId}`,         label: t('nav.district.dashboard'), icon: LayoutDashboard, exact: true },
        { to: `/district/${user.scopeId}/map`,     label: t('nav.district.map'),       icon: Map },
        { to: `/district/${user.scopeId}/farmers`, label: t('nav.district.farmers'),   icon: Users },
        { to: `/district/${user.scopeId}/alerts`,  label: t('nav.district.alerts'),    icon: Bell },
      ];
    } else if (user.role === 'agronomist') {
      return [
        { to: '/agronomist/dashboard', label: t('agronomist.dashboard'), icon: LayoutDashboard, exact: true },
      ];
    } else {
      return [
        { to: `/farm/${user.scopeId}`, label: t('nav.farmer.dashboard'), icon: LayoutDashboard, exact: true },
      ];
    }
  };

  const menuItems = buildMenu();

  // Если в меню только один пункт — нет смысла занимать пространство:
  // навигация уже есть в Header (логотип + хлебные крошки). Авто-скрываем,
  // пока пользователь явно не запросил показ через Menu-кнопку в Header.
  const shouldAutoHide = menuItems.length <= 1;
  
  useEffect(() => {
    if (shouldAutoHide) {
      autoSetMode('hidden');
    } else if (mode === 'hidden') {
      // Роль изменилась на multi-item — показываем сайдбар
      autoSetMode('collapsed');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldAutoHide]);

  if (!user) return null;
  if (isHidden) return null;

  const ROLE_META: Record<string, { icon: typeof Building; darkColor: string; lightColor: string; label: string }> = {
    super_admin:    { icon: ShieldCheck, darkColor: 'text-rose-400 bg-rose-500/20 border-rose-500/30',         lightColor: 'text-rose-700 bg-rose-100 border-rose-300',         label: t('login.superAdmin') },
    district_admin: { icon: Shield,      darkColor: 'text-purple-400 bg-purple-500/20 border-purple-500/30',   lightColor: 'text-purple-700 bg-purple-100 border-purple-300',   label: t('login.districtAdminRole') },
    region:         { icon: Building2,   darkColor: 'text-blue-400 bg-blue-500/20 border-blue-500/30',         lightColor: 'text-blue-700 bg-blue-100 border-blue-300',         label: t('login.regionAdmin') },
    district:       { icon: Building,    darkColor: 'text-emerald-400 bg-emerald-500/20 border-emerald-500/30', lightColor: 'text-emerald-700 bg-emerald-100 border-emerald-300', label: t('login.districtAdmin') },
    farmer:         { icon: Tractor,     darkColor: 'text-amber-400 bg-amber-500/20 border-amber-500/30',      lightColor: 'text-amber-700 bg-amber-100 border-amber-300',      label: t('login.farmer') },
    agronomist:     { icon: Stethoscope, darkColor: 'text-cyan-400 bg-cyan-500/20 border-cyan-500/30',         lightColor: 'text-cyan-700 bg-cyan-100 border-cyan-300',         label: t('login.agronomist') },
  };

  const meta = ROLE_META[user.role] ?? ROLE_META.farmer;
  const RoleIcon = meta.icon;
  const roleColor = isLight ? meta.lightColor : meta.darkColor;

  // Light sidebar — тёмно-зелёный (forest) для роскошного контраста с sage-контентом
  const sidebarStyle = isLight
    ? { background: 'var(--sidebar-bg)', borderRight: '1px solid var(--sidebar-border)' }
    : {};
  const sidebarDividerClass = isLight ? '' : 'border-slate-700/50';
  const sidebarDividerStyle = isLight ? { borderColor: 'rgba(22,163,74,0.18)' } : {};

  const widthClass = isCollapsed ? 'w-16' : 'w-64';

  return (
    <aside
      className={cn(
        widthClass,
        "h-screen fixed left-0 top-0 z-50 flex flex-col transition-[width] duration-300 ease-out",
        isLight ? "" : "glass-panel border-l-0 border-y-0"
      )}
      style={sidebarStyle}
    >
      {/* === COLLAPSE TOGGLE — chevron на правом краю === */}
      <button
        onClick={toggle}
        title={isCollapsed
          ? (lang === 'uz' ? 'Yoyish' : 'Развернуть')
          : (lang === 'uz' ? 'Yigʻish' : 'Свернуть')}
        className={cn(
          "absolute -right-3 top-20 z-10 w-6 h-6 rounded-full flex items-center justify-center border transition-all duration-200 shadow-md hover:scale-110",
          isLight
            ? "bg-white border-emerald-200 text-emerald-700 hover:border-emerald-400 hover:shadow-emerald-200/60"
            : "bg-slate-800 border-slate-600 text-slate-300 hover:bg-slate-700 hover:text-emerald-400 hover:border-emerald-500/60"
        )}
      >
        {isCollapsed
          ? <ChevronRight className="w-3.5 h-3.5" />
          : <ChevronLeft className="w-3.5 h-3.5" />}
      </button>
      
      {/* === Logo === */}
      <div className={cn(
        "flex items-center border-b transition-all duration-300",
        isCollapsed ? "p-3 justify-center" : "p-6 gap-3",
        sidebarDividerClass
      )} style={sidebarDividerStyle}>
        <div className={cn(
          "w-9 h-9 rounded-lg flex items-center justify-center border transition-all flex-shrink-0",
          isLight
            ? "bg-emerald-500/25 border-emerald-400/40 shadow-[0_0_16px_rgba(22,163,74,0.3)]"
            : "bg-emerald-500/20 border-emerald-500/50"
        )}>
          <Leaf className={cn("w-5 h-5", isLight ? "text-emerald-300" : "text-emerald-400")} />
        </div>
        <AnimatePresence>
          {!isCollapsed && (
            <motion.h1
              initial={{ opacity: 0, width: 0 }}
              animate={{ opacity: 1, width: 'auto' }}
              exit={{ opacity: 0, width: 0 }}
              transition={{ duration: 0.2 }}
              className={cn(
                "text-xl font-bold tracking-wider whitespace-nowrap overflow-hidden",
                isLight ? "text-white" : "text-white neon-text-primary"
              )}
            >
              Agro<span className={isLight ? "text-emerald-300" : "text-emerald-400"}>Com</span>
            </motion.h1>
          )}
        </AnimatePresence>
      </div>

      {/* === Role Badge === */}
      {!isCollapsed && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.2 }}
          className={cn("px-4 py-3 border-b overflow-hidden", sidebarDividerClass)}
          style={sidebarDividerStyle}
        >
          <div className={cn(
            "flex items-center gap-2 px-3 py-2 rounded-lg border",
            isLight ? "" : roleColor
          )} style={isLight ? { background: 'rgba(22,163,74,0.15)', borderColor: 'rgba(22,163,74,0.30)', color: 'var(--sidebar-active-fg)' } : {}}>
            <RoleIcon className="w-4 h-4 flex-shrink-0" />
            <span className="text-xs font-semibold uppercase tracking-wider truncate">
              {meta.label}
            </span>
          </div>
          <div className={cn("text-xs mt-2 truncate px-1", isLight ? "" : "text-slate-400")}
               style={isLight ? { color: 'var(--sidebar-fg-muted)' } : {}}>
            {user.name}
          </div>
        </motion.div>
      )}
      
      {/* === Compact role icon (collapsed mode) === */}
      {isCollapsed && (
        <div className={cn("py-3 flex justify-center border-b", sidebarDividerClass)} style={sidebarDividerStyle}>
          <div
            className={cn(
              "w-9 h-9 rounded-lg flex items-center justify-center border",
              isLight ? "" : roleColor
            )}
            style={isLight ? { background: 'rgba(22,163,74,0.15)', borderColor: 'rgba(22,163,74,0.30)', color: 'var(--sidebar-active-fg)' } : {}}
            title={`${meta.label} · ${user.name}`}
          >
            <RoleIcon className="w-4 h-4" />
          </div>
        </div>
      )}

      {/* === Navigation === */}
      <nav className={cn(
        "flex-1 overflow-y-auto py-4 space-y-1",
        isCollapsed ? "px-2" : "px-3"
      )}>
        {menuItems.map((item) => {
          const Icon = item.icon;
          const isActive = item.exact
            ? location.pathname === item.to
            : location.pathname.startsWith(item.to);

          // Light theme
          if (isLight) {
            return (
              <NavLink
                key={item.to}
                to={item.to}
                title={isCollapsed ? item.label : undefined}
                className={cn(
                  "w-full flex items-center rounded-xl transition-all duration-200 group border",
                  isCollapsed
                    ? "justify-center p-2.5"
                    : "gap-3 px-4 py-3",
                  isActive
                    ? "border-emerald-400/30 shadow-[0_2px_12px_rgba(22,163,74,0.25)]"
                    : "border-transparent"
                )}
                style={isActive
                  ? { background: 'var(--sidebar-active-bg)', color: 'var(--sidebar-active-fg)' }
                  : { color: 'var(--sidebar-fg)' }
                }
              >
                <Icon className={cn(
                  "w-5 h-5 transition-colors flex-shrink-0",
                  isActive ? "text-emerald-300" : "opacity-70 group-hover:opacity-100"
                )} />
                {!isCollapsed && (
                  <span className="font-medium text-sm truncate">{item.label}</span>
                )}
              </NavLink>
            );
          }

          // Dark theme
          return (
            <NavLink
              key={item.to}
              to={item.to}
              title={isCollapsed ? item.label : undefined}
              className={cn(
                "w-full flex items-center rounded-xl transition-all duration-200 group border",
                isCollapsed
                  ? "justify-center p-2.5"
                  : "gap-3 px-4 py-3",
                isActive
                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20 shadow-[0_0_15px_rgba(16,185,129,0.1)]"
                  : "text-slate-400 hover:bg-slate-800/50 hover:text-slate-200 border-transparent"
              )}
            >
              <Icon className={cn(
                "w-5 h-5 transition-colors flex-shrink-0",
                isActive ? "text-emerald-400" : "text-slate-500 group-hover:text-slate-300"
              )} />
              {!isCollapsed && (
                <span className="font-medium text-sm truncate">{item.label}</span>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* === Logout === */}
      <div className={cn(
        "border-t",
        isCollapsed ? "p-2" : "p-3",
        sidebarDividerClass
      )} style={sidebarDividerStyle}>
        <button
          onClick={handleLogout}
          title={isCollapsed ? t('nav.logout') : undefined}
          className={cn(
            "w-full flex items-center rounded-xl transition-all border",
            isCollapsed
              ? "justify-center p-2.5"
              : "gap-3 px-4 py-3",
            isLight ? "border-transparent" : "text-slate-400 hover:bg-red-500/10 hover:text-red-400 border-transparent"
          )}
          style={isLight ? { color: 'var(--sidebar-fg-muted)' } : {}}
          onMouseEnter={e => {
            if (isLight) {
              e.currentTarget.style.background = 'rgba(239,68,68,0.12)';
              e.currentTarget.style.color = '#FCA5A5';
            }
          }}
          onMouseLeave={e => {
            if (isLight) {
              e.currentTarget.style.background = '';
              e.currentTarget.style.color = 'var(--sidebar-fg-muted)';
            }
          }}
        >
          <LogOut className="w-5 h-5 flex-shrink-0" />
          {!isCollapsed && (
            <span className="font-medium text-sm">{t('nav.logout')}</span>
          )}
        </button>
      </div>
    </aside>
  );
};
