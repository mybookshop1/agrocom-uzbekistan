// === Stations API (агростанции) ===
import { apiFetch } from './client';

export type SimOperator = 'uzmobile' | 'ucell' | 'beeline' | 'ums';

export interface StationReading {
  ts: string;
  air_temp: number | null;
  air_humidity: number | null;
  soil_temp: number | null;
  soil_moisture: number | null;
  soil_ec: number | null;
  soil_salinity: number | null;
  soil_tds: number | null;
  water_level: number | null;
  battery_v: number | null;
  battery_soc: number | null;
}

export interface Station {
  id: number;
  station_uid: string;
  name: string | null;
  plot_id: string | null;
  created_at: string | null;
  last_seen: string | null;
  online: boolean;
  sim_operator: SimOperator | null;
  sim_phone: string | null;
  sim_payment_amount: number | null;
  sim_payment_due: string | null;   // YYYY-MM-DD
  install_lat: number | null;
  install_lng: number | null;
  notes: string | null;
  latest: StationReading | null;
}

export interface StationUpdateDto {
  name?: string | null;
  plot_id?: string | null;
  sim_operator?: SimOperator | null;
  sim_phone?: string | null;
  sim_payment_amount?: number | null;
  sim_payment_due?: string | null;
  install_lat?: number | null;
  install_lng?: number | null;
  notes?: string | null;
}

export const SIM_OPERATORS: SimOperator[] = ['uzmobile', 'ucell', 'beeline', 'ums'];

export async function listStations(): Promise<Station[]> {
  return apiFetch<Station[]>('/stations');
}
export async function getStation(id: number): Promise<Station> {
  return apiFetch<Station>(`/stations/${id}`);
}
export async function createStation(dto: { station_uid: string; name?: string }): Promise<Station> {
  return apiFetch<Station>('/stations', { method: 'POST', body: dto });
}
export async function updateStation(id: number, dto: StationUpdateDto): Promise<Station> {
  return apiFetch<Station>(`/stations/${id}`, { method: 'PATCH', body: dto });
}
export async function deleteStation(id: number): Promise<void> {
  return apiFetch<void>(`/stations/${id}`, { method: 'DELETE' });
}
export async function getStationReadings(id: number, days = 14): Promise<StationReading[]> {
  return apiFetch<StationReading[]>(`/stations/${id}/readings?days=${days}`);
}

// === «Получить данные»: внеочередной опрос шины прямо сейчас ===
export interface PollCycle {
  peer?: string;
  ok?: number;
  /** имя датчика (вода/воздух/грунт) -> поля-значения | null (нет ответа) */
  results?: Record<string, Record<string, number> | null>;
}
export interface PollResult {
  completed: boolean;
  online: boolean;
  at?: string | null;
  cycle?: PollCycle | null;
  message?: string;
}
export async function pollStation(id: number): Promise<PollResult> {
  return apiFetch<PollResult>(`/stations/${id}/poll`, { method: 'POST' });
}
