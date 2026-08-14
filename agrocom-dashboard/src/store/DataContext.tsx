import React, { createContext, useContext, useState, useCallback, useMemo, useEffect, useRef, type ReactNode } from 'react';
import type {
  Region, District, Farm, Plot, ActivityLog, SensorData, SensorSnapshot,
  User, AgronomistAdvice, AgronomistAdviceCategory, AgronomistAdvicePriority,
  AgronomistReactionKind,
} from '../types';
import { startSnapshotScheduler } from '../services/snapshotScheduler';
import {
  pointInPolygon,
  polygonCentroid,
  polygonAreaHa,
  closePolygon,
  type LngLat,
} from '../utils/geometry';
import { applyActivityEffects, type ApplyResult } from '../utils/activityEffects';
import { resetDerivedSnapshot, subscribeToDerivedChanges, getCachedSatStatsForPlot } from './../utils/derivedState';
import { ensureSatelliteStats } from '../hooks/useSatelliteStats';
import {
  purgeAllDataCaches,
  purgeCachesForPlots,
  purgeCachesForScopes,
} from '../utils/cacheRegistry';
import { regionsApi, districtsApi, farmsApi, plotsApi } from '../api/catalogApi';
import { listStations, getStationReadings, type Station } from '../api/stationsApi';
import { buildSnapshotsFromReadings } from '../services/stationHistory';
import { useAuth } from '../contexts/AuthContext';

// === Версии стораджа ===
// Каталог (region/district/farm/plot) теперь на БЭКЕНДЕ.
// localStorage хранит только ОВЕРЛЕЙ того, что у бэкенда пока нет:
// показания датчиков (ручной ввод), история снапшотов, дневник работ,
// агрономы и их советы. Ключуется по backend-UUID плотов/ферм.
const OVERLAY_KEY = 'agrocom_overlay_v1';
const LEGACY_KEYS = ['agrocom_data_v2', 'agrocom_data_v1', 'agrocom_user'];

interface OverlayState {
  agronomists: User[];
  agronomistAdvice: AgronomistAdvice[];
  sensors: Record<string, SensorData>;
  history: Record<string, SensorSnapshot[]>;
  activity: Record<string, ActivityLog[]>;
}

const EMPTY_OVERLAY: OverlayState = { agronomists: [], agronomistAdvice: [], sensors: {}, history: {}, activity: {} };

function loadOverlay(): OverlayState {
  try {
    const raw = localStorage.getItem(OVERLAY_KEY);
    if (!raw) return EMPTY_OVERLAY;
    const p = JSON.parse(raw);
    return {
      agronomists: Array.isArray(p.agronomists) ? p.agronomists : [],
      agronomistAdvice: Array.isArray(p.agronomistAdvice) ? p.agronomistAdvice : [],
      sensors: p.sensors ?? {},
      history: p.history ?? {},
      activity: p.activity ?? {},
    };
  } catch {
    return EMPTY_OVERLAY;
  }
}

// === CRUD inputs ===
export interface CreateRegionInput {
  name_uz: string;
  name_ru: string;
  boundaryPolygon?: LngLat[];
}
export interface CreateDistrictInput {
  name_uz: string;
  name_ru: string;
  regionId: string;
  boundaryPolygon: LngLat[];
}
export interface CreateFarmerInput {
  ownerName: string;
  contactPhone: string;
  email?: string;
  /** Район обязателен — бэкенд требует district_id у фермы. */
  districtId: string;
}
export interface CreatePlotInput {
  name_uz: string;
  name_ru: string;
  crop: Plot['crop'];
  polygon: LngLat[];
  farmId?: string | null;
  initialSensors?: SensorData;
  target_yield_centners_per_ha?: number;
}

// === Агрономы / советы (overlay) ===
export interface CreateAgronomistInput {
  name: string;
  email?: string;
  phone?: string;
  bio?: string;
  scopeId: string;
  assignedFarmIds: string[];
}
export interface CreateAdviceInput {
  agronomistId: string;
  agronomistName: string;
  plotId: string;
  category: AgronomistAdviceCategory;
  priority: AgronomistAdvicePriority;
  text: string;
  alternativeAction?: string;
  aiReaction?: {
    kind: AgronomistReactionKind;
    aiAction: string;
    aiCategory: string;
    aiSummaryGeneratedAt: string;
  };
}

const newId = (prefix: string): string => `${prefix}-${Date.now().toString(36)}-${Math.floor(Math.random() * 10000).toString(36)}`;

// === Context interface ===
export interface DataContextType {
  // Raw data (catalog from backend; plots merged with overlay sensors/activity)
  regions: Region[];
  districts: District[];
  farms: Farm[];
  plots: Plot[];
  agronomists: User[];
  agronomistAdvice: AgronomistAdvice[];
  /** Агростанции (с последними показаниями + online). */
  stations: Station[];
  getStationForPlot: (plotId: string) => Station | undefined;
  /** Каталог грузится с бэкенда. */
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;

  // === CRUD: regions ===
  createRegion: (input: CreateRegionInput) => Promise<Region>;
  updateRegion: (id: string, patch: Partial<Region>) => Promise<void>;
  deleteRegion: (id: string) => Promise<void>;

  // === CRUD: districts ===
  createDistrict: (input: CreateDistrictInput) => Promise<District>;
  updateDistrict: (id: string, patch: Partial<District>) => Promise<void>;
  deleteDistrict: (id: string) => Promise<void>;

  // === CRUD: farmers ===
  createFarmer: (input: CreateFarmerInput) => Promise<Farm>;
  updateFarmer: (id: string, patch: Partial<Farm>) => Promise<void>;
  deleteFarmer: (id: string) => Promise<void>;

  // === CRUD: plots ===
  createPlot: (input: CreatePlotInput) => Promise<Plot>;
  updatePlot: (id: string, patch: Partial<Plot>) => Promise<void>;
  deletePlot: (id: string) => Promise<void>;

  // === CRUD: agronomists (overlay) ===
  createAgronomist: (input: CreateAgronomistInput) => User;
  updateAgronomist: (id: string, patch: Partial<User>) => void;
  deleteAgronomist: (id: string) => void;
  setAgronomistFarms: (agronomistId: string, farmIds: string[]) => void;

  // === CRUD: agronomist advice (overlay) ===
  addAgronomistAdvice: (input: CreateAdviceInput) => AgronomistAdvice;
  updateAgronomistAdvice: (id: string, patch: Partial<AgronomistAdvice>) => void;
  deleteAgronomistAdvice: (id: string) => void;
  markAdviceReadByFarmer: (id: string) => void;
  getAdviceForPlot: (plotId: string) => AgronomistAdvice[];
  getAdviceForFarmer: (farmerId: string) => AgronomistAdvice[];
  getAgronomistsForFarmer: (farmerId: string) => User[];
  canAgronomistAccessFarm: (agronomistId: string, farmId: string) => boolean;

  // === Plot data (overlay) ===
  recordSensorReading: (plotId: string, sensors: SensorData) => void;
  recordSensorSnapshot: (plotId: string, snapshot: SensorSnapshot) => void;
  setTargetYield: (plotId: string, centersPerHa: number | undefined) => Promise<void>;

  // Bulk (backend)
  bulkAssignPlots: (plotIds: string[], farmId: string | null) => Promise<void>;
  bulkDeletePlots: (plotIds: string[]) => Promise<void>;

  // === Activity Log (overlay) ===
  addActivity: (plotId: string, activity: Omit<ActivityLog, 'id'>) => ApplyResult | null;
  deleteActivity: (plotId: string, activityId: string) => void;

  // === Гео-хелперы ===
  getDistrictForPolygon: (polygon: LngLat[]) => string | null;
  getPlotsByDistrict: (districtId: string) => Plot[];
  getFarmersByDistrict: (districtId: string) => Farm[];
  getDistrictsForFarmer: (farmerId: string) => District[];
  getPlotsForFarmerInDistrict: (farmerId: string, districtId: string) => Plot[];
  getUnassignedPlots: () => Plot[];

  // === Управление (overlay) ===
  resetToMocks: () => void;
  exportJson: () => string;
  importJson: (json: string) => boolean;
}

const DataContext = createContext<DataContextType | undefined>(undefined);

export const DataProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { isAuthenticated } = useAuth();

  // --- backend catalog ---
  const [regions, setRegions] = useState<Region[]>([]);
  const [districts, setDistricts] = useState<District[]>([]);
  const [farms, setFarms] = useState<Farm[]>([]);
  const [plotsRaw, setPlotsRaw] = useState<Plot[]>([]);
  const [stations, setStations] = useState<Station[]>([]);
  // Реальная история показаний из БД (plotId -> снапшоты) — источник трендов
  const [stationHistory, setStationHistory] = useState<Record<string, SensorSnapshot[]>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // --- overlay (localStorage) ---
  const [agronomists, setAgronomists] = useState<User[]>(() => loadOverlay().agronomists);
  const [agronomistAdvice, setAgronomistAdvice] = useState<AgronomistAdvice[]>(() => loadOverlay().agronomistAdvice);
  const [sensorsMap, setSensorsMap] = useState<Record<string, SensorData>>(() => loadOverlay().sensors);
  const [historyMap, setHistoryMap] = useState<Record<string, SensorSnapshot[]>>(() => loadOverlay().history);
  const [activityMap, setActivityMap] = useState<Record<string, ActivityLog[]>>(() => loadOverlay().activity);

  // подчистить легаси-ключи один раз
  useEffect(() => { for (const k of LEGACY_KEYS) { try { localStorage.removeItem(k); } catch { /* ignore */ } } }, []);

  // persist overlay (debounced)
  const overlaySaveRef = useRef<number | null>(null);
  useEffect(() => {
    if (overlaySaveRef.current) clearTimeout(overlaySaveRef.current);
    overlaySaveRef.current = window.setTimeout(() => {
      try {
        const state: OverlayState = { agronomists, agronomistAdvice, sensors: sensorsMap, history: historyMap, activity: activityMap };
        localStorage.setItem(OVERLAY_KEY, JSON.stringify(state));
      } catch (e) { console.error('[overlay] persist error', e); }
    }, 200);
  }, [agronomists, agronomistAdvice, sensorsMap, historyMap, activityMap]);

  // ref на ручной ввод (pH/NPK) для гидрации истории без лишних пересозданий колбэков
  const sensorsMapRef = useRef(sensorsMap);
  useEffect(() => { sensorsMapRef.current = sensorsMap; }, [sensorsMap]);

  // --- история показаний из БД: /stations/{id}/readings → SensorSnapshot[] ---
  const hydrateStationHistory = useCallback(async (sts: Station[]) => {
    const bound = sts.filter(s => s.plot_id);
    if (!bound.length) { setStationHistory({}); return; }
    const entries = await Promise.all(bound.map(async st => {
      try {
        const rows = await getStationReadings(st.id, 14);
        const manual = sensorsMapRef.current[st.plot_id as string] ?? null;
        return [st.plot_id as string, buildSnapshotsFromReadings(rows, manual)] as const;
      } catch {
        return [st.plot_id as string, []] as const;
      }
    }));
    setStationHistory(Object.fromEntries(entries.filter(([, v]) => v.length > 0)));
  }, []);

  // --- лёгкое обновление станций (текущие значения на всех страницах) ---
  const refreshStations = useCallback(async () => {
    try {
      const st = await listStations();
      setStations(st);
      return st;
    } catch {
      return null; // сеть моргнула — молча, следующий тик обновит
    }
  }, []);

  // --- загрузка каталога с бэкенда ---
  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [r, d, f, p, st] = await Promise.all([
        regionsApi.list(), districtsApi.list(), farmsApi.list(), plotsApi.list(), listStations(),
      ]);
      setRegions(r); setDistricts(d); setFarms(f); setPlotsRaw(p); setStations(st);
      void hydrateStationHistory(st);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'load error');
    } finally {
      setLoading(false);
    }
  }, [hydrateStationHistory]);

  useEffect(() => {
    if (isAuthenticated) {
      void reload();
    } else {
      setRegions([]); setDistricts([]); setFarms([]); setPlotsRaw([]); setStations([]); setStationHistory({});
    }
  }, [isAuthenticated, reload]);

  // Живые данные: станции каждые 60с (+при возврате на вкладку), история из БД — каждые 15 мин.
  const stationsRef = useRef(stations);
  useEffect(() => { stationsRef.current = stations; }, [stations]);
  useEffect(() => {
    if (!isAuthenticated) return;
    const tick = () => { if (document.visibilityState === 'visible') void refreshStations(); };
    const stId = window.setInterval(tick, 60_000);
    const histId = window.setInterval(() => {
      if (document.visibilityState === 'visible') void hydrateStationHistory(stationsRef.current);
    }, 15 * 60_000);
    const onFocus = () => { void refreshStations(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      clearInterval(stId); clearInterval(histId);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [isAuthenticated, refreshStations, hydrateStationHistory]);

  // --- станция, привязанная к земле (plot_id) ---
  const stationByPlot = useMemo(() => {
    const m = new Map<string, Station>();
    for (const st of stations) if (st.plot_id) m.set(st.plot_id, st);
    return m;
  }, [stations]);

  // === ЕДИНЫЙ ИСТОЧНИК СПУТНИКА ===
  // Раньше plot.satellite был вечным null (catalogApi), а кэш Sentinel наполнял
  // только PlotDetail → каждая страница показывала своё («нет данных» vs реальный
  // NDVI). Теперь: (1) satVersion подписан на изменения спутникового кэша,
  // (2) plots-мердж кладёт кэш в plot.satellite → ВСЕ потребители (карточки,
  // карта, бенчмарк, алерты, ИИ) читают одни и те же числа.
  const [satVersion, setSatVersion] = useState(0);
  useEffect(() => subscribeToDerivedChanges(() => setSatVersion(v => v + 1)), []);

  // Фоновый прогрев: подтягиваем Sentinel-статистику для КАЖДОГО поля (не только
  // открытых в PlotDetail). ensureSatelliteStats сам дедуплицирует (daily
  // short-circuit + inFlight), поэтому повторные проходы бесплатны; щадящий темп.
  useEffect(() => {
    if (!isAuthenticated || plotsRaw.length === 0) return;
    let cancelled = false;
    (async () => {
      for (const p of plotsRaw) {
        if (cancelled) break;
        if (!p.polygon || p.polygon.length < 3) continue;
        try { await ensureSatelliteStats(p.id, p.polygon); } catch { /* прогрев не критичен */ }
        await new Promise(r => setTimeout(r, 800));
      }
    })();
    return () => { cancelled = true; };
  }, [isAuthenticated, plotsRaw]);

  // --- merged plots: backend + станция (live) ИЛИ ручной overlay ---
  // Если к земле привязана станция с показаниями — sensors берём из неё
  // (живые поля), pH/NPK — из ручного/лабораторного overlay. Источник истины —
  // датчик: аналитика/алерты/ИИ читают plot.sensors как обычно.
  // История: для станционных полей — РЕАЛЬНЫЕ данные из БД (stationHistory),
  // плюс погодно-спутниковые снапшоты из overlay; для остальных — overlay.
  const plots = useMemo<Plot[]>(() => {
    void satVersion; // пересобрать мердж при обновлении спутникового кэша
    return plotsRaw.map(p => {
    const manual = sensorsMap[p.id] ?? null;
    const st = stationByPlot.get(p.id);
    let sensors: SensorData | null = manual;
    if (st && st.latest) {
      const r = st.latest;
      // Станция «говорит», только если есть хоть одно живое значение.
      // Полностью молчащая шина НЕ фабрикует нули (иначе ложные критические алёрты).
      const hasLive = [r.air_temp, r.air_humidity, r.soil_moisture, r.soil_temp, r.soil_ec]
        .some(v => v != null);
      if (hasLive) {
        sensors = {
          air_temp: r.air_temp ?? manual?.air_temp ?? 0,
          air_humidity: r.air_humidity ?? manual?.air_humidity ?? 0,
          soil_moisture: r.soil_moisture ?? manual?.soil_moisture ?? 0,
          soil_temp: r.soil_temp ?? manual?.soil_temp ?? 0,
          soil_ec: r.soil_ec ?? manual?.soil_ec ?? 0,
          soil_ph: manual?.soil_ph ?? 7,                       // pH — из лаборатории (overlay)
          soil_npk: manual?.soil_npk ?? { n: 0, p: 0, k: 0 },  // NPK — из лаборатории (overlay)
          lastUpdated: r.ts,
          source: 'sensor',
        };
      }
    }
    const dbHist = stationHistory[p.id];
    const sensorsHistory = dbHist
      ? [...dbHist, ...(historyMap[p.id] ?? []).filter(s => s.weather || s.satellite)]
          .sort((a, b) => a.date.localeCompare(b.date))
      : (historyMap[p.id] ?? []);
    // спутник — из ЕДИНОГО кэша Sentinel (тот же, что читает derivePlotMetrics):
    // benchmark/алерты/любой `plot.satellite` теперь совпадают с PlotDetail.
    const sat = getCachedSatStatsForPlot(p.id);
    const satellite = sat ? {
      ndvi: sat.ndvi,
      ndmi: sat.ndmi,
      evi: sat.evi,
      lastImageUrl: p.satellite?.lastImageUrl ?? '',
      lastImageDate: sat.date,
      historicalNDVI: p.satellite?.historicalNDVI ?? [],
    } : (p.satellite ?? null);
    return {
      ...p,
      sensors,
      sensorsHistory,
      satellite,
      activityLog: activityMap[p.id] ?? [],
    };
  });
  }, [plotsRaw, sensorsMap, historyMap, activityMap, stationByPlot, stationHistory, satVersion]);

  // --- farms with derived plotIds ---
  const farmsWithPlots = useMemo<Farm[]>(() => {
    const byFarm = new Map<string, string[]>();
    for (const p of plotsRaw) {
      if (p.farmId) {
        const arr = byFarm.get(p.farmId) ?? [];
        arr.push(p.id);
        byFarm.set(p.farmId, arr);
      }
    }
    return farms.map(f => ({ ...f, plotIds: byFarm.get(f.id) ?? [] }));
  }, [farms, plotsRaw]);

  // === snapshot scheduler ===
  const plotsRef = useRef(plots);
  const recordSnapshotRef = useRef<(plotId: string, snap: SensorSnapshot) => void>(() => {});
  useEffect(() => { plotsRef.current = plots; }, [plots]);
  useEffect(() => {
    const stop = startSnapshotScheduler(() => plotsRef.current, (plotId, snap) => recordSnapshotRef.current(plotId, snap));
    return stop;
  }, []);

  // === гео-поиск района по полигону (по нарисованным границам районов) ===
  const getDistrictForPolygon = useCallback((polygon: LngLat[]): string | null => {
    if (polygon.length < 3) return null;
    const center = polygonCentroid(polygon);
    for (const d of districts) {
      if (d.boundaryPolygon && pointInPolygon(center, d.boundaryPolygon)) return d.id;
    }
    return null;
  }, [districts]);

  // === гео-хелперы по ЯВНЫМ FK (бэкенд авторитетен) ===
  const getPlotsByDistrict = useCallback((districtId: string): Plot[] =>
    plots.filter(p => p.districtId === districtId), [plots]);

  const getFarmersByDistrict = useCallback((districtId: string): Farm[] => {
    const fromFarms = farmsWithPlots.filter(f => f.districtId === districtId).map(f => f.id);
    const fromPlots = plotsRaw.filter(p => p.districtId === districtId && p.farmId).map(p => p.farmId as string);
    const ids = new Set<string>([...fromFarms, ...fromPlots]);
    return farmsWithPlots.filter(f => ids.has(f.id));
  }, [farmsWithPlots, plotsRaw]);

  const getDistrictsForFarmer = useCallback((farmerId: string): District[] => {
    const ids = new Set<string>();
    const home = farms.find(f => f.id === farmerId)?.districtId;
    if (home) ids.add(home);
    for (const p of plotsRaw) if (p.farmId === farmerId) ids.add(p.districtId);
    return districts.filter(d => ids.has(d.id));
  }, [districts, farms, plotsRaw]);

  const getPlotsForFarmerInDistrict = useCallback((farmerId: string, districtId: string): Plot[] =>
    plots.filter(p => p.farmId === farmerId && p.districtId === districtId), [plots]);

  const getUnassignedPlots = useCallback((): Plot[] => plots.filter(p => !p.farmId), [plots]);

  const getStationForPlot = useCallback((plotId: string): Station | undefined => stationByPlot.get(plotId), [stationByPlot]);

  // === CRUD: Regions ===
  const createRegion = useCallback(async (input: CreateRegionInput): Promise<Region> => {
    const closed = input.boundaryPolygon ? closePolygon(input.boundaryPolygon) : undefined;
    const payload: Record<string, unknown> = { name_uz: input.name_uz, name_ru: input.name_ru };
    if (closed) { payload.boundary = closed; payload.center = polygonCentroid(closed); }
    const created = await regionsApi.create(payload);
    setRegions(prev => [...prev, created]);
    return created;
  }, []);

  const updateRegion = useCallback(async (id: string, patch: Partial<Region>): Promise<void> => {
    const payload: Record<string, unknown> = {};
    if (patch.name_uz != null) payload.name_uz = patch.name_uz;
    if (patch.name_ru != null) payload.name_ru = patch.name_ru;
    if (patch.boundaryPolygon) { const c = closePolygon(patch.boundaryPolygon); payload.boundary = c; payload.center = polygonCentroid(c); }
    else if (patch.centerCoordinates) payload.center = patch.centerCoordinates;
    const updated = await regionsApi.update(id, payload);
    setRegions(prev => prev.map(r => r.id === id ? updated : r));
  }, []);

  const deleteRegion = useCallback(async (id: string): Promise<void> => {
    await regionsApi.remove(id);
    setRegions(prev => prev.filter(r => r.id !== id));
    purgeCachesForScopes([id]);
  }, []);

  // === CRUD: Districts ===
  const createDistrict = useCallback(async (input: CreateDistrictInput): Promise<District> => {
    const closed = closePolygon(input.boundaryPolygon);
    const created = await districtsApi.create({
      region_id: input.regionId, name_uz: input.name_uz, name_ru: input.name_ru,
      center: polygonCentroid(closed), boundary: closed,
    });
    setDistricts(prev => [...prev, created]);
    queueMicrotask(() => resetDerivedSnapshot());
    return created;
  }, []);

  const updateDistrict = useCallback(async (id: string, patch: Partial<District>): Promise<void> => {
    const payload: Record<string, unknown> = {};
    if (patch.name_uz != null) payload.name_uz = patch.name_uz;
    if (patch.name_ru != null) payload.name_ru = patch.name_ru;
    if (patch.boundaryPolygon) { const c = closePolygon(patch.boundaryPolygon); payload.boundary = c; payload.center = polygonCentroid(c); }
    else if (patch.centerCoordinates) payload.center = patch.centerCoordinates;
    const updated = await districtsApi.update(id, payload);
    setDistricts(prev => prev.map(d => d.id === id ? updated : d));
    queueMicrotask(() => resetDerivedSnapshot());
  }, []);

  const deleteDistrict = useCallback(async (id: string): Promise<void> => {
    await districtsApi.remove(id);
    setDistricts(prev => prev.filter(d => d.id !== id));
    purgeCachesForScopes([id]);
  }, []);

  // === CRUD: Farmers ===
  const createFarmer = useCallback(async (input: CreateFarmerInput): Promise<Farm> => {
    const created = await farmsApi.create({
      district_id: input.districtId, owner_name: input.ownerName,
      contact_phone: input.contactPhone || null, email: input.email || null,
    });
    setFarms(prev => [...prev, created]);
    return created;
  }, []);

  const updateFarmer = useCallback(async (id: string, patch: Partial<Farm>): Promise<void> => {
    const payload: Record<string, unknown> = {};
    if (patch.ownerName != null) payload.owner_name = patch.ownerName;
    if (patch.contactPhone != null) payload.contact_phone = patch.contactPhone;
    if (patch.email !== undefined) payload.email = patch.email || null;
    if (patch.districtId != null) payload.district_id = patch.districtId;
    const updated = await farmsApi.update(id, payload);
    setFarms(prev => prev.map(f => f.id === id ? updated : f));
  }, []);

  const deleteFarmer = useCallback(async (id: string): Promise<void> => {
    await farmsApi.remove(id);
    setFarms(prev => prev.filter(f => f.id !== id));
    // открепляем плоты локально (бэкенд сам ставит farm_id=NULL через ON DELETE SET NULL)
    setPlotsRaw(prev => prev.map(p => p.farmId === id ? { ...p, farmId: null } : p));
    purgeCachesForScopes([id]);
  }, []);

  // === CRUD: Plots ===
  const createPlot = useCallback(async (input: CreatePlotInput): Promise<Plot> => {
    const closed = closePolygon(input.polygon);
    const districtId = getDistrictForPolygon(closed);
    if (!districtId) throw new Error('Поле не попадает ни в один район. Нарисуйте границу района сначала.');
    const created = await plotsApi.create({
      district_id: districtId,
      farm_id: input.farmId || null,
      name_uz: input.name_uz, name_ru: input.name_ru,
      crop: input.crop,
      area_ha: Math.round(polygonAreaHa(closed) * 10) / 10,
      polygon: closed,
      center: polygonCentroid(closed),
      target_yield_centners_per_ha: input.target_yield_centners_per_ha ?? null,
    });
    setPlotsRaw(prev => [...prev, created]);
    if (input.initialSensors) {
      const s = input.initialSensors;
      setSensorsMap(prev => ({ ...prev, [created.id]: s }));
      setHistoryMap(prev => ({ ...prev, [created.id]: [{ date: s.lastUpdated, sensors: s }] }));
    }
    queueMicrotask(() => resetDerivedSnapshot());
    return created;
  }, [getDistrictForPolygon]);

  const updatePlot = useCallback(async (id: string, patch: Partial<Plot>): Promise<void> => {
    const payload: Record<string, unknown> = {};
    if (patch.name_uz != null) payload.name_uz = patch.name_uz;
    if (patch.name_ru != null) payload.name_ru = patch.name_ru;
    if (patch.crop != null) payload.crop = patch.crop;
    if (patch.farmId !== undefined) payload.farm_id = patch.farmId || null;
    if (patch.target_yield_centners_per_ha !== undefined) payload.target_yield_centners_per_ha = patch.target_yield_centners_per_ha ?? null;
    if (patch.polygon) {
      const c = closePolygon(patch.polygon);
      payload.polygon = c;
      payload.center = polygonCentroid(c);
      payload.area_ha = Math.round(polygonAreaHa(c) * 10) / 10;
    }
    const updated = await plotsApi.update(id, payload);
    setPlotsRaw(prev => prev.map(p => p.id === id ? updated : p));
    queueMicrotask(() => resetDerivedSnapshot());
  }, []);

  const deletePlot = useCallback(async (id: string): Promise<void> => {
    await plotsApi.remove(id);
    setPlotsRaw(prev => prev.filter(p => p.id !== id));
    purgeCachesForPlots([id]);
  }, []);

  // === Bulk ===
  const bulkAssignPlots = useCallback(async (plotIds: string[], farmId: string | null): Promise<void> => {
    await Promise.all(plotIds.map(id => plotsApi.update(id, { farm_id: farmId || null })));
    const idSet = new Set(plotIds);
    setPlotsRaw(prev => prev.map(p => idSet.has(p.id) ? { ...p, farmId: farmId || null } : p));
    queueMicrotask(() => resetDerivedSnapshot());
  }, []);

  const bulkDeletePlots = useCallback(async (plotIds: string[]): Promise<void> => {
    await Promise.all(plotIds.map(id => plotsApi.remove(id)));
    const idSet = new Set(plotIds);
    setPlotsRaw(prev => prev.filter(p => !idSet.has(p.id)));
    purgeCachesForPlots(plotIds);
  }, []);

  // === Plot data (overlay) ===
  const stationByPlotRef = useRef(stationByPlot);
  useEffect(() => { stationByPlotRef.current = stationByPlot; }, [stationByPlot]);

  const recordSensorReading = useCallback((plotId: string, sensors: SensorData) => {
    setSensorsMap(prev => ({ ...prev, [plotId]: sensors }));
    // Для станционных полей ручной ввод = только pH/NPK (лаборатория) — в историю
    // НЕ пишем: реальная история идёт из БД, а снапшот с устаревшими живыми полями
    // был бы мусорной точкой на графике.
    if (!stationByPlotRef.current.has(plotId)) {
      setHistoryMap(prev => {
        const hist = [...(prev[plotId] ?? [])];
        const last = hist[hist.length - 1];
        if (!last || last.date !== sensors.lastUpdated) {
          hist.push({ date: sensors.lastUpdated, sensors });
          if (hist.length > 200) hist.splice(0, hist.length - 200);
        }
        return { ...prev, [plotId]: hist };
      });
    }
    queueMicrotask(() => resetDerivedSnapshot());
  }, []);

  const recordSensorSnapshot = useCallback((plotId: string, snapshot: SensorSnapshot) => {
    setHistoryMap(prev => {
      const hist = [...(prev[plotId] ?? []), snapshot];
      if (hist.length > 200) hist.splice(0, hist.length - 200);
      return { ...prev, [plotId]: hist };
    });
    queueMicrotask(() => resetDerivedSnapshot());
  }, []);
  useEffect(() => { recordSnapshotRef.current = recordSensorSnapshot; }, [recordSensorSnapshot]);

  const setTargetYield = useCallback(async (plotId: string, centersPerHa: number | undefined): Promise<void> => {
    const updated = await plotsApi.update(plotId, { target_yield_centners_per_ha: centersPerHa ?? null });
    setPlotsRaw(prev => prev.map(p => p.id === plotId ? updated : p));
    queueMicrotask(() => resetDerivedSnapshot());
  }, []);

  // === Activity Log (overlay) ===
  const addActivity = useCallback((plotId: string, activity: Omit<ActivityLog, 'id'>): ApplyResult | null => {
    const base = plotsRaw.find(p => p.id === plotId);
    if (!base) return null;
    const merged: Plot = {
      ...base,
      sensors: sensorsMap[plotId] ?? null,
      sensorsHistory: historyMap[plotId] ?? [],
      activityLog: activityMap[plotId] ?? [],
    };
    const apply = applyActivityEffects(merged, activity);
    const newLog: ActivityLog = {
      ...activity,
      id: newId('act'),
      description_uz: activity.description_uz?.trim() || apply.autoDescription_uz,
      description_ru: activity.description_ru?.trim() || apply.autoDescription_ru,
    };
    if (apply.updatedPlot.sensors) {
      const s = apply.updatedPlot.sensors;
      setSensorsMap(prev => ({ ...prev, [plotId]: s }));
    }
    setActivityMap(prev => ({ ...prev, [plotId]: [newLog, ...(prev[plotId] ?? [])] }));
    queueMicrotask(() => resetDerivedSnapshot());
    return apply;
  }, [plotsRaw, sensorsMap, historyMap, activityMap]);

  const deleteActivity = useCallback((plotId: string, activityId: string) => {
    setActivityMap(prev => ({ ...prev, [plotId]: (prev[plotId] ?? []).filter(a => a.id !== activityId) }));
    queueMicrotask(() => resetDerivedSnapshot());
  }, []);

  // === CRUD: Agronomists (overlay) ===
  const createAgronomist = useCallback((input: CreateAgronomistInput): User => {
    const a: User = {
      id: newId('user-agro'), name: input.name.trim(), role: 'agronomist',
      email: input.email?.trim(), phone: input.phone?.trim(), bio: input.bio?.trim(),
      scopeId: input.scopeId, assignedFarmIds: [...new Set(input.assignedFarmIds)],
    };
    setAgronomists(prev => [...prev, a]);
    return a;
  }, []);
  const updateAgronomist = useCallback((id: string, patch: Partial<User>) => {
    setAgronomists(prev => prev.map(a => a.id === id ? { ...a, ...patch } : a));
  }, []);
  const deleteAgronomist = useCallback((id: string) => {
    setAgronomists(prev => prev.filter(a => a.id !== id));
  }, []);
  const setAgronomistFarms = useCallback((agronomistId: string, farmIds: string[]) => {
    setAgronomists(prev => prev.map(a => a.id === agronomistId ? { ...a, assignedFarmIds: [...new Set(farmIds)] } : a));
  }, []);

  // === CRUD: Advice (overlay) ===
  const addAgronomistAdvice = useCallback((input: CreateAdviceInput): AgronomistAdvice => {
    const snapshotFarmId = plotsRaw.find(p => p.id === input.plotId)?.farmId ?? null;
    const advice: AgronomistAdvice = {
      id: newId('adv'), agronomistId: input.agronomistId, agronomistName: input.agronomistName,
      plotId: input.plotId, farmId: snapshotFarmId, category: input.category, priority: input.priority,
      text: input.text.trim(), alternativeAction: input.alternativeAction?.trim() || undefined,
      aiReaction: input.aiReaction, createdAt: new Date().toISOString(), readByFarmer: false,
    };
    setAgronomistAdvice(prev => [advice, ...prev]);
    return advice;
  }, [plotsRaw]);
  const updateAgronomistAdvice = useCallback((id: string, patch: Partial<AgronomistAdvice>) => {
    setAgronomistAdvice(prev => prev.map(a => a.id === id ? { ...a, ...patch, updatedAt: new Date().toISOString() } : a));
  }, []);
  const deleteAgronomistAdvice = useCallback((id: string) => {
    setAgronomistAdvice(prev => prev.filter(a => a.id !== id));
  }, []);
  const markAdviceReadByFarmer = useCallback((id: string) => {
    setAgronomistAdvice(prev => prev.map(a => a.id === id && !a.readByFarmer ? { ...a, readByFarmer: true } : a));
  }, []);
  const getAdviceForPlot = useCallback((plotId: string): AgronomistAdvice[] =>
    agronomistAdvice.filter(a => a.plotId === plotId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [agronomistAdvice]);
  const getAdviceForFarmer = useCallback((farmerId: string): AgronomistAdvice[] => {
    const plotIds = new Set(plotsRaw.filter(p => p.farmId === farmerId).map(p => p.id));
    return agronomistAdvice.filter(a => plotIds.has(a.plotId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [agronomistAdvice, plotsRaw]);
  const getAgronomistsForFarmer = useCallback((farmerId: string): User[] =>
    agronomists.filter(a => a.assignedFarmIds?.includes(farmerId)), [agronomists]);
  const canAgronomistAccessFarm = useCallback((agronomistId: string, farmId: string): boolean =>
    !!agronomists.find(x => x.id === agronomistId)?.assignedFarmIds?.includes(farmId), [agronomists]);

  // === Reset / Export / Import (overlay only) ===
  const resetToMocks = useCallback(() => {
    if (!confirm('Очистить локальные данные (датчики/дневник/агрономы)? Каталог на сервере не затрагивается.')) return;
    setAgronomists([]); setAgronomistAdvice([]); setSensorsMap({}); setHistoryMap({}); setActivityMap({});
    try { localStorage.removeItem(OVERLAY_KEY); } catch { /* ignore */ }
    purgeAllDataCaches();
  }, []);

  const exportJson = useCallback((): string => JSON.stringify({
    version: 'overlay-1', agronomists, agronomistAdvice, sensors: sensorsMap, history: historyMap, activity: activityMap,
    savedAt: new Date().toISOString(),
  }, null, 2), [agronomists, agronomistAdvice, sensorsMap, historyMap, activityMap]);

  const importJson = useCallback((json: string): boolean => {
    try {
      const p = JSON.parse(json);
      setAgronomists(Array.isArray(p.agronomists) ? p.agronomists : []);
      setAgronomistAdvice(Array.isArray(p.agronomistAdvice) ? p.agronomistAdvice : []);
      setSensorsMap(p.sensors ?? {});
      setHistoryMap(p.history ?? {});
      setActivityMap(p.activity ?? {});
      purgeAllDataCaches();
      return true;
    } catch { return false; }
  }, []);

  const value = useMemo<DataContextType>(() => ({
    regions, districts, farms: farmsWithPlots, plots, agronomists, agronomistAdvice,
    stations, getStationForPlot, loading, error, reload,
    createRegion, updateRegion, deleteRegion,
    createDistrict, updateDistrict, deleteDistrict,
    createFarmer, updateFarmer, deleteFarmer,
    createPlot, updatePlot, deletePlot,
    recordSensorReading, recordSensorSnapshot, setTargetYield,
    bulkAssignPlots, bulkDeletePlots,
    addActivity, deleteActivity,
    createAgronomist, updateAgronomist, deleteAgronomist, setAgronomistFarms,
    addAgronomistAdvice, updateAgronomistAdvice, deleteAgronomistAdvice, markAdviceReadByFarmer,
    getAdviceForPlot, getAdviceForFarmer, getAgronomistsForFarmer, canAgronomistAccessFarm,
    getDistrictForPolygon, getPlotsByDistrict, getFarmersByDistrict,
    getDistrictsForFarmer, getPlotsForFarmerInDistrict, getUnassignedPlots,
    resetToMocks, exportJson, importJson,
  }), [
    regions, districts, farmsWithPlots, plots, agronomists, agronomistAdvice,
    stations, getStationForPlot, loading, error, reload,
    createRegion, updateRegion, deleteRegion,
    createDistrict, updateDistrict, deleteDistrict,
    createFarmer, updateFarmer, deleteFarmer,
    createPlot, updatePlot, deletePlot,
    recordSensorReading, recordSensorSnapshot, setTargetYield,
    bulkAssignPlots, bulkDeletePlots,
    addActivity, deleteActivity,
    createAgronomist, updateAgronomist, deleteAgronomist, setAgronomistFarms,
    addAgronomistAdvice, updateAgronomistAdvice, deleteAgronomistAdvice, markAdviceReadByFarmer,
    getAdviceForPlot, getAdviceForFarmer, getAgronomistsForFarmer, canAgronomistAccessFarm,
    getDistrictForPolygon, getPlotsByDistrict, getFarmersByDistrict,
    getDistrictsForFarmer, getPlotsForFarmerInDistrict, getUnassignedPlots,
    resetToMocks, exportJson, importJson,
  ]);

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
};

export const useData = (): DataContextType => {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used within DataProvider');
  return ctx;
};
