// === Catalog API (region/district/farm/plot) ===
// Маппинг backend snake_case ↔ frontend camelCase живёт ТУТ, чтобы компоненты
// продолжали работать со старыми типами. Координаты остаются [lng,lat] (GeoJSON),
// как и на бэкенде — никаких разворотов.
import { apiFetch } from './client';
import type { CropType, District, Farm, Plot, Region } from '../types';

// ---- response mappers: backend -> frontend ----
function regionFromApi(o: any): Region {
  return {
    id: o.id,
    name_uz: o.name_uz,
    name_ru: o.name_ru,
    centerCoordinates: o.center ?? [0, 0],
    boundaryPolygon: o.boundary ?? null,
  };
}
function districtFromApi(o: any): District {
  return {
    id: o.id,
    regionId: o.region_id,
    name_uz: o.name_uz,
    name_ru: o.name_ru,
    centerCoordinates: o.center ?? [0, 0],
    boundaryPolygon: o.boundary ?? null,
  };
}
function farmFromApi(o: any): Farm {
  return {
    id: o.id,
    districtId: o.district_id,
    ownerName: o.owner_name,
    contactPhone: o.contact_phone ?? '',
    email: o.email ?? undefined,
    plotIds: [],  // derived в DataContext из plots
  };
}
function plotFromApi(o: any): Plot {
  return {
    id: o.id,
    farmId: o.farm_id ?? null,
    districtId: o.district_id,
    name_uz: o.name_uz,
    name_ru: o.name_ru,
    crop: o.crop as CropType,
    area_ha: o.area_ha,
    polygon: o.polygon ?? [],
    centerCoordinates: o.center ?? [0, 0],
    target_yield_centners_per_ha: o.target_yield_centners_per_ha ?? undefined,
    sensors: null,
    satellite: null,
    sensorsHistory: [],
    activityLog: [],
  };
}

// payload-типы (frontend → backend, snake_case строит вызывающий)
function makeApi<T>(base: string, fromApi: (o: any) => T) {
  return {
    list: async (): Promise<T[]> => (await apiFetch<any[]>(base)).map(fromApi),
    get: async (id: string): Promise<T> => fromApi(await apiFetch(`${base}/${id}`)),
    create: async (payload: Record<string, unknown>): Promise<T> =>
      fromApi(await apiFetch(base, { method: 'POST', body: payload })),
    update: async (id: string, payload: Record<string, unknown>): Promise<T> =>
      fromApi(await apiFetch(`${base}/${id}`, { method: 'PATCH', body: payload })),
    remove: async (id: string): Promise<void> => {
      await apiFetch(`${base}/${id}`, { method: 'DELETE' });
    },
  };
}

export const regionsApi = makeApi<Region>('/catalog/regions', regionFromApi);
export const districtsApi = makeApi<District>('/catalog/districts', districtFromApi);
export const farmsApi = makeApi<Farm>('/catalog/farms', farmFromApi);
export const plotsApi = makeApi<Plot>('/catalog/plots', plotFromApi);
