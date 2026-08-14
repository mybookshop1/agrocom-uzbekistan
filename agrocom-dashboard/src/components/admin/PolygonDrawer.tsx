import React, { useEffect, useRef, useState, useCallback } from 'react';
import { MapContainer, TileLayer, Polygon, Polyline, CircleMarker, useMap, useMapEvents } from 'react-leaflet';
import { Layers, Satellite, Map as MapIcon, Pencil, MousePointer, Eye, Trash2, Undo2, Check, Plus } from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useLanguage } from '../../i18n/LanguageContext';
import { polygonAreaHa, type LngLat } from '../../utils/geometry';
import type { MapLayer } from '../map/LeafletMap';

// Лeaflet usage pattern: координаты в Leaflet — [lat, lng], в нашем приложении — [lng, lat] (GeoJSON).

const LAYER_CONFIGS = {
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri',
    maxZoom: 19,
  },
  street: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OSM',
    maxZoom: 19,
  },
  dark: {
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; CARTO',
    maxZoom: 19,
  },
};

const HYBRID_LABELS_LAYER = {
  url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
  attribution: '',
  maxZoom: 19,
};

export type DrawMode = 'draw' | 'edit' | 'view';

export interface BasePolygon {
  id: string;
  coordinates: LngLat[]; // [lng, lat]
  color: string;
  label?: string;
  fillOpacity?: number;
}

interface PolygonDrawerProps {
  initialPolygon?: LngLat[];
  center: [number, number]; // [lng, lat]
  zoom?: number;
  mode: DrawMode;
  onModeChange?: (mode: DrawMode) => void;
  onPolygonChange: (polygon: LngLat[]) => void;
  color?: string;
  basePolygons?: BasePolygon[]; // существующие полигоны для контекста (например, чужие районы)
  height?: string;
  defaultLayer?: MapLayer;
  showModeSwitcher?: boolean;
}

// =================================================
// Карта инструментов рисования
// =================================================
interface DrawHandlerProps {
  mode: DrawMode;
  onAddPoint: (point: LngLat) => void;
}

const DrawHandler: React.FC<DrawHandlerProps> = ({ mode, onAddPoint }) => {
  useMapEvents({
    click(e) {
      if (mode !== 'draw') return;
      const { lat, lng } = e.latlng;
      onAddPoint([lng, lat]);
    },
  });
  return null;
};

// =================================================
// Утилиты для конвертации координат
// =================================================
const toLeaflet = (p: LngLat): [number, number] => [p[1], p[0]];
const toLeafletPoly = (poly: LngLat[]): [number, number][] => poly.map(toLeaflet);

// =================================================
// Главный компонент
// =================================================
export const PolygonDrawer: React.FC<PolygonDrawerProps> = ({
  initialPolygon = [],
  center,
  zoom = 13,
  mode,
  onModeChange,
  onPolygonChange,
  color = '#10B981',
  basePolygons = [],
  height = '500px',
  defaultLayer = 'hybrid',
  showModeSwitcher = true,
}) => {
  const { t, language } = useLanguage();
  const [polygon, setPolygon] = useState<LngLat[]>(initialPolygon);
  const [layer, setLayer] = useState<MapLayer>(defaultLayer);
  
  // Sync external changes
  const initialJsonRef = useRef(JSON.stringify(initialPolygon));
  useEffect(() => {
    const json = JSON.stringify(initialPolygon);
    if (json !== initialJsonRef.current) {
      initialJsonRef.current = json;
      setPolygon(initialPolygon);
    }
  }, [initialPolygon]);
  
  const updatePolygon = useCallback((next: LngLat[]) => {
    setPolygon(next);
    onPolygonChange(next);
  }, [onPolygonChange]);
  
  const addPoint = useCallback((point: LngLat) => {
    updatePolygon([...polygon, point]);
  }, [polygon, updatePolygon]);
  
  const removePoint = useCallback((index: number) => {
    if (mode !== 'edit') return;
    updatePolygon(polygon.filter((_, i) => i !== index));
  }, [polygon, mode, updatePolygon]);
  
  const movePoint = useCallback((index: number, newPos: LngLat) => {
    const next = [...polygon];
    next[index] = newPos;
    updatePolygon(next);
  }, [polygon, updatePolygon]);
  
  const insertPointBetween = useCallback((index: number) => {
    if (mode !== 'edit') return;
    const a = polygon[index];
    const b = polygon[(index + 1) % polygon.length];
    const mid: LngLat = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const next = [...polygon.slice(0, index + 1), mid, ...polygon.slice(index + 1)];
    updatePolygon(next);
  }, [polygon, mode, updatePolygon]);
  
  const undo = useCallback(() => {
    if (polygon.length === 0) return;
    updatePolygon(polygon.slice(0, -1));
  }, [polygon, updatePolygon]);
  
  const clear = useCallback(() => {
    updatePolygon([]);
  }, [updatePolygon]);
  
  const finish = useCallback(() => {
    if (polygon.length < 3) {
      alert(t('draw.notEnoughPoints'));
      return;
    }
    onModeChange?.('edit');
  }, [polygon.length, onModeChange, t]);
  
  // === Рендеринг ===
  const leafletCenter: [number, number] = [center[1], center[0]];
  const isHybrid = layer === 'hybrid';
  const baseConfig = isHybrid ? LAYER_CONFIGS.satellite : LAYER_CONFIGS[layer];
  
  const layerOptions: Array<{ id: MapLayer; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'hybrid', icon: Layers },
    { id: 'satellite', icon: Satellite },
    { id: 'street', icon: MapIcon },
  ];
  
  const modeOptions: Array<{ id: DrawMode; icon: React.ComponentType<{ className?: string }>; label: string }> = [
    { id: 'draw', icon: Pencil, label: t('draw.modeDraw') },
    { id: 'edit', icon: MousePointer, label: t('draw.modeEdit') },
    { id: 'view', icon: Eye, label: t('draw.modeView') },
  ];
  
  // Для draw-режима: показать предварительную линию
  const showPreviewLine = mode === 'draw' && polygon.length >= 1;
  // Для draw: показать замыкающую линию между последней и первой точкой
  const showClosingLine = polygon.length >= 3;
  
  const area = polygon.length >= 3 ? polygonAreaHa(polygon) : 0;
  
  return (
    <div className="relative rounded-2xl overflow-hidden border border-slate-700/50" style={{ height }}>
      <MapContainer
        center={leafletCenter}
        zoom={zoom}
        style={{ height: '100%', width: '100%', backgroundColor: '#0B1120' }}
        scrollWheelZoom={true}
        className={`z-0 ${mode === 'draw' ? 'cursor-crosshair' : ''}`}
        key={layer}
      >
        <TileLayer attribution={baseConfig.attribution} url={baseConfig.url} maxZoom={baseConfig.maxZoom} />
        {isHybrid && (
          <TileLayer attribution={HYBRID_LABELS_LAYER.attribution} url={HYBRID_LABELS_LAYER.url} maxZoom={HYBRID_LABELS_LAYER.maxZoom} />
        )}
        
        {/* Базовые полигоны (для контекста) */}
        {basePolygons.map(bp => (
          <Polygon
            key={bp.id}
            positions={toLeafletPoly(bp.coordinates)}
            pathOptions={{
              color: bp.color,
              fillColor: bp.color,
              fillOpacity: bp.fillOpacity ?? 0.1,
              weight: 1.5,
              dashArray: '4 4',
            }}
          />
        ))}
        
        {/* Главный полигон */}
        {polygon.length >= 3 && (
          <Polygon
            positions={toLeafletPoly(polygon)}
            pathOptions={{
              color,
              fillColor: color,
              fillOpacity: 0.25,
              weight: 2.5,
            }}
          />
        )}
        
        {/* Предварительная линия для draw-режима */}
        {showPreviewLine && polygon.length >= 2 && !showClosingLine && (
          <Polyline
            positions={toLeafletPoly(polygon)}
            pathOptions={{ color, weight: 2.5, dashArray: '6 4' }}
          />
        )}
        
        {/* Маркеры вершин */}
        {polygon.map((point, idx) => {
          const pos = toLeaflet(point);
          const isFirst = idx === 0;
          const isHovered = false;
          
          if (mode === 'view') {
            // в view-режиме маркеры не показываем
            return null;
          }
          
          return (
            <CircleMarker
              key={`v-${idx}`}
              center={pos}
              radius={isFirst && mode === 'draw' ? 9 : 7}
              pathOptions={{
                color: isFirst && mode === 'draw' ? '#FBBF24' : color,
                fillColor: isFirst && mode === 'draw' ? '#FBBF24' : '#FFFFFF',
                fillOpacity: 1,
                weight: 2,
              }}
              eventHandlers={{
                click: (e) => {
                  L.DomEvent.stopPropagation(e);
                  if (mode === 'edit') removePoint(idx);
                  else if (mode === 'draw' && isFirst && polygon.length >= 3) finish();
                },
                mousedown: (e) => {
                  if (mode !== 'edit') return;
                  L.DomEvent.stopPropagation(e);
                  const map = e.target._map as L.Map;
                  map.dragging.disable();
                  
                  const onMouseMove = (mv: L.LeafletMouseEvent) => {
                    movePoint(idx, [mv.latlng.lng, mv.latlng.lat]);
                  };
                  const onMouseUp = () => {
                    map.off('mousemove', onMouseMove);
                    map.off('mouseup', onMouseUp);
                    map.dragging.enable();
                  };
                  map.on('mousemove', onMouseMove);
                  map.on('mouseup', onMouseUp);
                },
              }}
            >
              {isHovered && (
                <div className="text-xs">{idx + 1}</div>
              )}
            </CircleMarker>
          );
        })}
        
        {/* Midpoints для добавления новой точки в edit-режиме */}
        {mode === 'edit' && polygon.length >= 3 && polygon.map((point, idx) => {
          const next = polygon[(idx + 1) % polygon.length];
          const mid: LngLat = [(point[0] + next[0]) / 2, (point[1] + next[1]) / 2];
          return (
            <CircleMarker
              key={`mid-${idx}`}
              center={toLeaflet(mid)}
              radius={4}
              pathOptions={{
                color: '#FFFFFF',
                fillColor: color,
                fillOpacity: 0.6,
                weight: 1,
              }}
              eventHandlers={{
                click: (e) => {
                  L.DomEvent.stopPropagation(e);
                  insertPointBetween(idx);
                },
              }}
            />
          );
        })}
        
        <DrawHandler mode={mode} onAddPoint={addPoint} />
        <FitBoundsHelper polygon={polygon} />
      </MapContainer>
      
      {/* === Top toolbar — режимы рисования === */}
      {showModeSwitcher && onModeChange && (
        <div className="absolute top-3 left-3 z-[1000] flex gap-1 backdrop-blur-md bg-slate-900/85 border border-slate-700/60 rounded-xl p-1 shadow-xl">
          {modeOptions.map(opt => {
            const Icon = opt.icon;
            const active = mode === opt.id;
            const disabled = opt.id !== 'draw' && polygon.length < 3;
            return (
              <button
                key={opt.id}
                onClick={() => !disabled && onModeChange(opt.id)}
                disabled={disabled}
                title={opt.label}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  active 
                    ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-500/50' 
                    : disabled 
                      ? 'text-slate-600 border border-transparent cursor-not-allowed'
                      : 'text-slate-300 hover:bg-slate-700/60 border border-transparent'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      )}
      
      {/* === Top right: layer switcher (компактный) === */}
      <div className="absolute top-3 right-3 z-[1000] flex gap-1 backdrop-blur-md bg-slate-900/85 border border-slate-700/60 rounded-xl p-1 shadow-xl">
        {layerOptions.map(opt => {
          const Icon = opt.icon;
          const active = layer === opt.id;
          return (
            <button
              key={opt.id}
              onClick={() => setLayer(opt.id)}
              className={`p-2 rounded-lg transition-all ${
                active 
                  ? 'bg-emerald-500/25 text-emerald-300' 
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-700/60'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
            </button>
          );
        })}
      </div>
      
      {/* === Bottom toolbar — действия + статистика === */}
      <div className="absolute bottom-3 left-3 right-3 z-[1000] flex items-center justify-between gap-3 pointer-events-none">
        {/* Statistics */}
        <div className="backdrop-blur-md bg-slate-900/85 border border-slate-700/60 rounded-xl px-4 py-2 shadow-xl pointer-events-auto">
          <div className="flex items-center gap-4 text-xs">
            <div>
              <span className="text-slate-500 mr-1.5">{t('draw.points')}:</span>
              <span className="text-emerald-300 font-bold">{polygon.length}</span>
            </div>
            <div className="h-3 w-px bg-slate-700"></div>
            <div>
              <span className="text-slate-500 mr-1.5">{t('draw.area')}:</span>
              <span className="text-emerald-300 font-bold">{area.toFixed(2)} {t('common.hectares')}</span>
            </div>
          </div>
        </div>
        
        {/* Actions */}
        <div className="flex gap-2 pointer-events-auto">
          {mode === 'draw' && polygon.length > 0 && (
            <>
              <button
                onClick={undo}
                className="flex items-center gap-1.5 backdrop-blur-md bg-slate-900/85 hover:bg-slate-800 border border-slate-700/60 rounded-xl px-3 py-2 text-xs text-slate-300 transition-colors shadow-xl"
              >
                <Undo2 className="w-3.5 h-3.5" />
                {t('draw.undo')}
              </button>
              <button
                onClick={clear}
                className="flex items-center gap-1.5 backdrop-blur-md bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 rounded-xl px-3 py-2 text-xs text-red-300 transition-colors shadow-xl"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {t('draw.clear')}
              </button>
              <button
                onClick={finish}
                disabled={polygon.length < 3}
                className="flex items-center gap-1.5 backdrop-blur-md bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-40 disabled:cursor-not-allowed border border-emerald-500/40 rounded-xl px-4 py-2 text-xs text-emerald-300 font-medium transition-colors shadow-xl"
              >
                <Check className="w-3.5 h-3.5" />
                {t('draw.finish')}
              </button>
            </>
          )}
        </div>
      </div>
      
      {/* === Tip panel === */}
      {(mode === 'draw' || mode === 'edit') && (
        <div className="absolute bottom-16 left-3 z-[1000] backdrop-blur-md bg-blue-500/15 border border-blue-500/40 rounded-xl px-3 py-1.5 shadow-xl max-w-md">
          <div className="flex items-center gap-2 text-[11px] text-blue-200">
            {mode === 'draw' ? <Plus className="w-3 h-3" /> : <MousePointer className="w-3 h-3" />}
            <span>{language === 'uz' ? (mode === 'draw' ? t('draw.tipDraw') : t('draw.tipEdit')) : (mode === 'draw' ? t('draw.tipDraw') : t('draw.tipEdit'))}</span>
          </div>
        </div>
      )}
    </div>
  );
};

// =================================================
// Помощник для авто-zoom при первом рендере
// =================================================
const FitBoundsHelper: React.FC<{ polygon: LngLat[] }> = ({ polygon }) => {
  const map = useMap();
  const fittedRef = useRef(false);
  
  useEffect(() => {
    if (fittedRef.current) return;
    if (polygon.length < 3) return;
    fittedRef.current = true;
    const bounds = L.latLngBounds(toLeafletPoly(polygon) as [number, number][]);
    map.fitBounds(bounds, { padding: [40, 40] });
  }, [polygon, map]);
  
  return null;
};
