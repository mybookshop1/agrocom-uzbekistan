import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

interface ProtectedRouteProps {
  children: React.ReactNode;
}

// === Минимальный scope-guard ===
// Изначально ProtectedRoute проверял только факт логина. Сейчас расширен
// для роли `agronomist` — он может видеть только свой dashboard, страницы
// своих фермеров и плоты этих фермеров. Запрещаем прямой переход на admin,
// region, district страницы (даже по введённому в адресной строке URL).
// Для других ролей поведение не меняется.
const isPathAllowedForAgronomist = (pathname: string): boolean => {
  // Разрешённые префиксы:
  const allowed = [
    '/agronomist/',          // свои страницы
    '/farm/',                // просмотр карточки фермера (через AgronomistFarmerView редирект)
    '/plot/',                // конкретный плот (PlotDetail сам проверит assignedFarmIds)
    '/login',
  ];
  return allowed.some(prefix => pathname.startsWith(prefix));
};

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children }) => {
  const { isAuthenticated, user } = useAuth();
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (user?.role === 'agronomist' && !isPathAllowedForAgronomist(location.pathname)) {
    return <Navigate to="/agronomist/dashboard" replace />;
  }

  return <>{children}</>;
};
