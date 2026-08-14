// =============================================================
// mocks/plots.ts — НЕ СОДЕРЖИТ ДЕМО-ДАННЫХ.
//
// Все плоты создаются админом через UI (форма AdminPlotForm).
// Полностью отказались от Math.random()-генерации, чтобы статистики
// и аналитика отражали ТОЛЬКО реальные данные.
// =============================================================

import type { Plot } from '../types';

export const mockPlots: Plot[] = [];

// === Утилиты — оставлены для обратной совместимости с существующим кодом ===
// Возвращают пустые массивы, т.к. данных нет.

export const getPlotById = (id: string): Plot | undefined => {
  return mockPlots.find(p => p.id === id);
};

export const getPlotsByFarm = (farmId: string): Plot[] => {
  return mockPlots.filter(p => p.farmId === farmId);
};

export const getPlotsByDistrict = (districtId: string): Plot[] => {
  return mockPlots.filter(p => p.districtId === districtId);
};

export const getAllAlerts = () => [];
export const getDistrictAlerts = (_districtId: string) => [];
export const getFarmAlerts = (_farmId: string) => [];
