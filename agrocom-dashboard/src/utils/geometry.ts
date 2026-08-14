// === Геометрические утилиты для работы с полигонами ===
// Полигоны хранятся как массив [lng, lat], как принято в GeoJSON.

export type LngLat = [number, number];

/**
 * Алгоритм Ray casting (PNPoly).
 * Возвращает true если точка находится внутри полигона.
 */
export function pointInPolygon(point: LngLat, polygon: LngLat[]): boolean {
  if (polygon.length < 3) return false;
  
  const [px, py] = point;
  let inside = false;
  
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    
    const intersect = ((yi > py) !== (yj > py))
      && (px < ((xj - xi) * (py - yi)) / (yj - yi) + xi);
    
    if (intersect) inside = !inside;
  }
  
  return inside;
}

/**
 * Центроид полигона по формуле Гаусса (для ориентированной площади).
 * Работает для произвольной формы.
 */
export function polygonCentroid(polygon: LngLat[]): LngLat {
  if (polygon.length === 0) return [0, 0];
  if (polygon.length === 1) return polygon[0];
  if (polygon.length === 2) {
    return [(polygon[0][0] + polygon[1][0]) / 2, (polygon[0][1] + polygon[1][1]) / 2];
  }
  
  let area = 0;
  let cx = 0;
  let cy = 0;
  
  const n = polygon.length;
  for (let i = 0; i < n; i++) {
    const [x0, y0] = polygon[i];
    const [x1, y1] = polygon[(i + 1) % n];
    const cross = x0 * y1 - x1 * y0;
    area += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }
  
  area /= 2;
  if (Math.abs(area) < 1e-10) {
    // Полигон вырожденный → возвращаем среднее
    const avg = polygon.reduce(
      (acc, [x, y]) => [acc[0] + x, acc[1] + y] as [number, number],
      [0, 0],
    );
    return [avg[0] / n, avg[1] / n];
  }
  
  cx /= 6 * area;
  cy /= 6 * area;
  return [cx, cy];
}

/**
 * Площадь полигона в квадратных километрах.
 * Использует формулу геодезического треугольника на сфере.
 * Подходит для небольших участков (до десятков км²).
 */
export function polygonAreaKm2(polygon: LngLat[]): number {
  if (polygon.length < 3) return 0;
  
  const R = 6371; // радиус Земли в км
  const toRad = (d: number) => (d * Math.PI) / 180;
  
  let area = 0;
  const n = polygon.length;
  
  for (let i = 0; i < n; i++) {
    const [lng1, lat1] = polygon[i];
    const [lng2, lat2] = polygon[(i + 1) % n];
    
    area += toRad(lng2 - lng1) * (2 + Math.sin(toRad(lat1)) + Math.sin(toRad(lat2)));
  }
  
  area = (area * R * R) / 2;
  return Math.abs(area);
}

/**
 * Площадь в гектарах (1 км² = 100 га).
 */
export function polygonAreaHa(polygon: LngLat[]): number {
  return polygonAreaKm2(polygon) * 100;
}

/**
 * Bounding box полигона: [minLng, minLat, maxLng, maxLat].
 */
export function polygonBbox(polygon: LngLat[]): [number, number, number, number] | null {
  if (polygon.length === 0) return null;
  let minLng = polygon[0][0], maxLng = polygon[0][0];
  let minLat = polygon[0][1], maxLat = polygon[0][1];
  for (const [lng, lat] of polygon) {
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  return [minLng, minLat, maxLng, maxLat];
}

/**
 * Ищет район в котором лежит точка (по boundaryPolygon).
 */
export function findDistrictForPoint<T extends { id: string; boundaryPolygon: LngLat[] }>(
  point: LngLat,
  districts: T[],
): T | null {
  for (const d of districts) {
    if (pointInPolygon(point, d.boundaryPolygon)) return d;
  }
  return null;
}

/**
 * Замыкает полигон если первая и последняя точки не совпадают.
 */
export function closePolygon(polygon: LngLat[]): LngLat[] {
  if (polygon.length < 3) return polygon;
  const first = polygon[0];
  const last = polygon[polygon.length - 1];
  if (first[0] === last[0] && first[1] === last[1]) return polygon;
  return [...polygon, first];
}

/**
 * Открывает полигон (убирает дублирующую последнюю точку).
 */
export function openPolygon(polygon: LngLat[]): LngLat[] {
  if (polygon.length < 2) return polygon;
  const first = polygon[0];
  const last = polygon[polygon.length - 1];
  if (first[0] === last[0] && first[1] === last[1]) {
    return polygon.slice(0, -1);
  }
  return polygon;
}

/**
 * Конвертирует [lng,lat] (GeoJSON) в [lat,lng] (Leaflet).
 */
export function lngLatToLatLng(point: LngLat): [number, number] {
  return [point[1], point[0]];
}

/**
 * Конвертирует [lat,lng] (Leaflet) в [lng,lat] (GeoJSON).
 */
export function latLngToLngLat(point: [number, number]): LngLat {
  return [point[1], point[0]];
}
