// =============================================================
// mocks/districts.ts — РЕАЛЬНЫЕ географические данные 14 районов
// Кашкадарьинской области (только id/name/center coordinates).
//
// НЕ содержит: random avgSensors, alertCount, weatherForecast,
// boundaryPolygon (рисует админ через PolygonDrawer), totalArea,
// totalPlots, totalFarmers — все эти поля derived от реальных данных.
// =============================================================

import type { District } from '../types';

// Реальные координаты центров районов Кашкадарьи (публичные геоданные)
const DISTRICT_BASE: Array<{
  id: string;
  uz: string;
  ru: string;
  center: [number, number];
}> = [
  { id: 'd-qarshi',     uz: 'Qarshi tumani',      ru: 'Каршинский район',    center: [65.7889, 38.8606] },
  { id: 'd-shahrisabz', uz: 'Shahrisabz tumani',  ru: 'Шахрисабзский район', center: [66.8344, 39.0578] },
  { id: 'd-kitob',      uz: 'Kitob tumani',       ru: 'Китабский район',     center: [66.8847, 39.1241] },
  { id: 'd-yakkabog',   uz: 'Yakkabogʻ tumani',   ru: 'Яккабагский район',   center: [66.6667, 38.9667] },
  { id: 'd-chiroqchi',  uz: 'Chiroqchi tumani',   ru: 'Чиракчинский район',  center: [66.4500, 39.0500] },
  { id: 'd-koson',      uz: 'Koson tumani',       ru: 'Касанский район',     center: [65.5947, 39.0392] },
  { id: 'd-kasbi',      uz: 'Kasbi tumani',       ru: 'Касбинский район',    center: [65.7000, 38.7500] },
  { id: 'd-mirishkor',  uz: 'Mirishkor tumani',   ru: 'Миришкорский район',  center: [65.6500, 38.8500] },
  { id: 'd-mubarak',    uz: 'Muborak tumani',     ru: 'Мубарекский район',   center: [65.1639, 39.2533] },
  { id: 'd-nishon',     uz: 'Nishon tumani',      ru: 'Нишанский район',     center: [65.6000, 38.6500] },
  { id: 'd-guzor',      uz: 'Gʻuzor tumani',      ru: 'Гузарский район',     center: [66.6422, 38.6133] },
  { id: 'd-dehqonobod', uz: 'Dehqonobod tumani',  ru: 'Дехканабадский район',center: [66.4111, 38.3333] },
  { id: 'd-qamashi',    uz: 'Qamashi tumani',     ru: 'Камашинский район',   center: [66.5747, 38.8156] },
  { id: 'd-kasan',      uz: 'Koʻkdala tumani',    ru: 'Кукдалинский район',  center: [65.4000, 38.9000] },
];

export const mockDistricts: District[] = DISTRICT_BASE.map(base => ({
  id: base.id,
  regionId: 'r-qashqadaryo',
  name_uz: base.uz,
  name_ru: base.ru,
  centerCoordinates: base.center,
  boundaryPolygon: null,  // админ рисует границу через PolygonDrawer
}));

export const getDistrictById = (id: string): District | undefined => {
  return mockDistricts.find(d => d.id === id);
};

export const getDistrictsByRegion = (regionId: string): District[] => {
  return mockDistricts.filter(d => d.regionId === regionId);
};
