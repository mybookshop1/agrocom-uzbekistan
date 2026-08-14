// =============================================================
// mocks/regions.ts — Кашкадарьинская область, единственный регион.
// Все агрегированные показатели (totalArea, totalFarmers, ...) удалены —
// они вычисляются derived в utils/derivedState.ts → aggregateRegion().
// =============================================================

import type { Region } from '../types';

export const mockRegions: Region[] = [
  {
    id: 'r-qashqadaryo',
    name_uz: 'Qashqadaryo viloyati',
    name_ru: 'Кашкадарьинская область',
    centerCoordinates: [66.0, 38.85],
    // Упрощённые границы Кашкадарьинской области (публичные геоданные)
    boundaryPolygon: [
      [64.5, 39.5],
      [67.5, 39.5],
      [67.7, 38.5],
      [67.0, 37.5],
      [65.5, 37.7],
      [64.3, 38.5],
      [64.5, 39.5],
    ],
  },
];

export const getRegionById = (id: string): Region | undefined => {
  return mockRegions.find(r => r.id === id);
};
