// =============================================================
// mocks/farms.ts — НЕ СОДЕРЖИТ ДЕМО-ДАННЫХ.
//
// Все фермеры создаются админом через UI (форма AdminFarmerForm).
// =============================================================

import type { Farm } from '../types';

export const mockFarms: Farm[] = [];

export const getFarmById = (id: string): Farm | undefined => {
  return mockFarms.find(f => f.id === id);
};

export const getFarmsByDistrict = (districtId: string): Farm[] => {
  return mockFarms.filter(f => f.districtId === districtId);
};
