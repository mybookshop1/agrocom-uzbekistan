import React from 'react';
import { User, Globe, ChevronRight, Home, Sun, Moon, Menu } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useLanguage } from '../../i18n/LanguageContext';
import { useAuth } from '../../contexts/AuthContext';
import { useData } from '../../store/DataContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useSidebar } from '../../contexts/SidebarContext';
import { cn } from '../ui/GlassCard';

export const Header: React.FC = () => {
  const { language, setLanguage } = useLanguage();
  const { user } = useAuth();
  const data = useData();
  const { theme, toggleTheme } = useTheme();
  const { isCollapsed, isHidden, setHidden } = useSidebar();
  const location = useLocation();

  const toggleLanguage = () => {
    setLanguage(language === 'uz' ? 'ru' : 'uz');
  };

  // Построение хлебных крошек по URL
  const buildBreadcrumbs = () => {
    const path = location.pathname;
    const crumbs: { label: string; to: string }[] = [];
    
    const matchRegion = path.match(/\/region\/([^/]+)/);
    const matchDistrict = path.match(/\/district\/([^/]+)/);
    const matchFarm = path.match(/\/farm\/([^/]+)/);
    const matchPlot = path.match(/\/plot\/([^/]+)/);
    
    if (matchRegion) {
      const region = data.regions.find(r => r.id === matchRegion[1]);
      if (region) crumbs.push({ 
        label: language === 'uz' ? region.name_uz : region.name_ru, 
        to: `/region/${region.id}` 
      });
    }
    
    if (matchDistrict) {
      const district = data.districts.find(d => d.id === matchDistrict[1]);
      if (district) {
        if (user?.role === 'region' && !matchRegion) {
          const region = data.regions.find(r => r.id === district.regionId);
          if (region) crumbs.push({ 
            label: language === 'uz' ? region.name_uz : region.name_ru, 
            to: `/region/${region.id}` 
          });
        }
        crumbs.push({ 
          label: language === 'uz' ? district.name_uz : district.name_ru, 
          to: `/district/${district.id}` 
        });
      }
    }
    
    if (matchFarm) {
      const farm = data.farms.find(f => f.id === matchFarm[1]);
      if (farm) {
        if (user?.role !== 'farmer') {
          const districts = data.getDistrictsForFarmer(farm.id);
          const district = districts[0];
          if (district) crumbs.push({ 
            label: language === 'uz' ? district.name_uz : district.name_ru, 
            to: `/district/${district.id}` 
          });
        }
        crumbs.push({ label: farm.ownerName, to: `/farm/${farm.id}` });
      }
    }
    
    if (matchPlot) {
      const plot = data.plots.find(p => p.id === matchPlot[1]);
      if (plot) {
        const districtId = data.getDistrictForPolygon(plot.polygon);
        const district = districtId ? data.districts.find(d => d.id === districtId) : null;
        const farm = plot.farmId ? data.farms.find(f => f.id === plot.farmId) : null;
        
        if (user?.role !== 'farmer') {
          if (district) crumbs.push({ 
            label: language === 'uz' ? district.name_uz : district.name_ru, 
            to: `/district/${district.id}` 
          });
          if (farm) crumbs.push({ label: farm.ownerName, to: `/farm/${farm.id}` });
        }
        crumbs.push({ 
          label: language === 'uz' ? plot.name_uz : plot.name_ru, 
          to: `/plot/${plot.id}` 
        });
      }
    }
    
    return crumbs;
  };

  const breadcrumbs = buildBreadcrumbs();
  const homeLink = user?.role === 'super_admin'    ? '/admin'
                 : user?.role === 'district_admin' ? `/admin/district/${user.scopeId}`
                 : user?.role === 'region'         ? `/region/${user.scopeId}` 
                 : user?.role === 'district'       ? `/district/${user.scopeId}` 
                 : user?.role === 'agronomist'     ? '/agronomist/dashboard'
                 : `/farm/${user?.scopeId}`;

  const isLight = theme === 'light';

  // Динамический left: hidden=0, collapsed=64px (left-16), expanded=256px (left-64)
  const headerLeft = isHidden ? 'left-0' : isCollapsed ? 'left-16' : 'left-64';

  return (
    <header
      className={cn(
        "h-20 fixed top-0 right-0 z-40 flex items-center justify-between px-6 gap-4 transition-[left] duration-300 ease-out",
        headerLeft
      )}
      style={isLight ? {
        background: 'rgba(232, 248, 228, 0.82)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        borderBottom: '1px solid rgba(110, 165, 100, 0.22)',
        boxShadow: '0 2px 20px rgba(22, 163, 74, 0.08)',
      } : undefined}
    >
      {!isLight && <div className="absolute inset-0 glass-panel border-t-0 border-x-0 -z-10" />}
      
      {/* Show-sidebar button — только если сайдбар скрыт автоматически (single-item роли) */}
      {isHidden && (
        <button
          onClick={() => setHidden(false)}
          title={language === 'uz' ? 'Menyuni koʻrsatish' : 'Показать меню'}
          className={cn(
            "p-2 rounded-lg transition-colors flex-shrink-0",
            isLight
              ? "text-slate-600 hover:bg-emerald-100/60 hover:text-emerald-700"
              : "text-slate-300 hover:bg-slate-800/50 hover:text-emerald-400"
          )}
        >
          <Menu className="w-5 h-5" />
        </button>
      )}
      
      {/* Breadcrumbs */}
      <div className="flex items-center gap-2 flex-1 overflow-x-auto scrollbar-thin min-w-0">
        <Link 
          to={homeLink}
          className={cn(
            "p-2 rounded-lg transition-colors flex-shrink-0",
            isLight
              ? "text-slate-500 hover:bg-slate-200/60 hover:text-emerald-700"
              : "text-slate-400 hover:bg-slate-800/50 hover:text-emerald-400"
          )}
        >
          <Home className="w-4 h-4" />
        </Link>
        
        {breadcrumbs.map((crumb, idx) => (
          <React.Fragment key={crumb.to}>
            <ChevronRight className="w-3 h-3 text-slate-400 dark:text-slate-600 flex-shrink-0" />
            <Link
              to={crumb.to}
              className={cn(
                "text-sm font-medium px-2 py-1 rounded transition-colors whitespace-nowrap",
                idx === breadcrumbs.length - 1 
                  ? isLight ? "text-emerald-700" : "text-emerald-400"
                  : isLight ? "text-slate-500 hover:text-slate-900" : "text-slate-400 hover:text-slate-200"
              )}
            >
              {crumb.label}
            </Link>
          </React.Fragment>
        ))}
      </div>

      {/* Right side controls */}
      <div className="flex items-center gap-3 flex-shrink-0">
        {/* Theme toggle */}
        <button
          onClick={toggleTheme}
          title={isLight
            ? (language === 'uz' ? "Qoʻngʻir tema" : "Тёмная тема")
            : (language === 'uz' ? "Yorugʻ tema" : "Светлая тема")}
          className={cn(
            "relative p-2 rounded-xl border transition-all duration-300 group",
            isLight
              ? "bg-amber-50/80 border-amber-200/70 text-amber-600 hover:bg-amber-100 hover:border-amber-300"
              : "bg-slate-800/50 border-slate-700/50 text-slate-300 hover:bg-slate-700/50 hover:text-amber-400 hover:border-amber-500/40"
          )}
        >
          <span className="relative block w-5 h-5">
            <Sun
              className={cn(
                "absolute inset-0 w-5 h-5 transition-all duration-300",
                isLight ? "opacity-100 rotate-0 scale-100" : "opacity-0 rotate-90 scale-50"
              )}
            />
            <Moon
              className={cn(
                "absolute inset-0 w-5 h-5 transition-all duration-300",
                isLight ? "opacity-0 -rotate-90 scale-50" : "opacity-100 rotate-0 scale-100"
              )}
            />
          </span>
        </button>

        {/* Language toggle */}
        <button 
          onClick={toggleLanguage}
          className={cn(
            "flex items-center gap-2 px-3 py-1.5 rounded-lg border transition-all",
            isLight
              ? "bg-white/70 border-slate-200/70 text-slate-700 hover:border-emerald-500/50 hover:text-emerald-700"
              : "bg-slate-800/50 border-slate-700/50 text-slate-300 hover:border-emerald-500/50"
          )}
        >
          <Globe className={cn("w-4 h-4", isLight ? "text-emerald-600" : "text-emerald-400")} />
          <span className="text-sm font-medium uppercase">{language}</span>
        </button>

        <div className={cn("h-8 w-px", isLight ? "bg-slate-200" : "bg-slate-700/50")} />

        {/* User info */}
        <div className="flex items-center gap-3">
          <div className="text-right hidden md:block">
            <p className={cn("text-sm font-medium", isLight ? "text-slate-800" : "text-slate-200")}>
              {user?.name}
            </p>
            <p className={cn("text-xs font-medium", isLight ? "text-emerald-700" : "text-emerald-400")}>
              {user?.email}
            </p>
          </div>
          <div className={cn(
            "w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-500 to-blue-500 p-0.5",
            isLight ? "shadow-[0_2px_12px_rgba(5,150,105,0.25)]" : "shadow-[0_0_15px_rgba(16,185,129,0.2)]"
          )}>
            <div className={cn(
              "w-full h-full rounded-[10px] flex items-center justify-center",
              isLight ? "bg-white" : "bg-slate-900"
            )}>
              <User className={cn("w-5 h-5", isLight ? "text-slate-600" : "text-slate-300")} />
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
