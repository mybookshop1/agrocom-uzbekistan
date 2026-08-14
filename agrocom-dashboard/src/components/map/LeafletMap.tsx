import React, { useEffect, useState } from 'react';
import { MapContainer, TileLayer, Polygon, Tooltip, useMap } from 'react-leaflet';
import { useNavigate } from 'react-router-dom';
import { Layers, Satellite, Map as MapIcon, Globe } from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Status } from '../../types';

// Исправление иконок Leaflet (стандартный bug)
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

const STATUS_COLORS = {
  optimal: '#10B981',
  warning: '#F59E0B',
  critical: '#EF4444',
};

export type MapLayer = 'hybrid' | 'satellite' | 'street' | 'dark';

export interface MapPolygon {
  id: string;
  name: string;
  coordinates: [number, number][];
  status?: Status;
  color?: string;
  fillOpacity?: number;
  navigateTo?: string;
  tooltip?: React.ReactNode;
}

interface LeafletMapProps {
  center: [number, number];
  zoom?: number;
  polygons?: MapPolygon[];
  height?: string;
  className?: string;
  fitBounds?: boolean;
  defaultLayer?: MapLayer;
  showLayerSwitcher?: boolean;
}

const toLeafletCoords = (coords: [number, number][]): [number, number][] => {
  return coords.map(([lng, lat]) => [lat, lng] as [number, number]);
};

const FitBoundsComponent: React.FC<{ polygons: MapPolygon[] }> = ({ polygons }) => {
  const map = useMap();
  
  useEffect(() => {
    if (polygons.length > 0) {
      const allCoords = polygons.flatMap(p => p.coordinates);
      if (allCoords.length > 0) {
        const leafletCoords = toLeafletCoords(allCoords);
        const bounds = L.latLngBounds(leafletCoords as [number, number][]);
        map.fitBounds(bounds, { padding: [50, 50] });
      }
    }
  }, [polygons, map]);
  
  return null;
};

// === Конфигурация базовых слоёв ===
const LAYER_CONFIGS = {
  satellite: {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; Sources: Esri, Maxar, Earthstar Geographics',
    maxZoom: 19,
  },
  street: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>',
    maxZoom: 19,
  },
  dark: {
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a> &copy; CARTO',
    maxZoom: 19,
  },
};

// Подписи поверх спутника (для гибридного режима)
const HYBRID_LABELS_LAYER = {
  url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
  attribution: '',
  maxZoom: 19,
};

export const LeafletMap: React.FC<LeafletMapProps> = ({ 
  center, 
  zoom = 10, 
  polygons = [],
  height = '500px',
  className = '',
  fitBounds = false,
  defaultLayer = 'hybrid',
  showLayerSwitcher = true,
}) => {
  const navigate = useNavigate();
  const [layer, setLayer] = useState<MapLayer>(defaultLayer);
  
  const leafletCenter: [number, number] = [center[1], center[0]];
  
  // Гибрид = спутник + подписи поверх
  const isHybrid = layer === 'hybrid';
  const baseConfig = isHybrid ? LAYER_CONFIGS.satellite : LAYER_CONFIGS[layer];
  
  const layerOptions: Array<{ id: MapLayer; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'hybrid', label: 'Hybrid', icon: Layers },
    { id: 'satellite', label: 'Satellite', icon: Satellite },
    { id: 'street', label: 'Street', icon: MapIcon },
    { id: 'dark', label: 'Dark', icon: Globe },
  ];
  
  return (
    <div className={`relative rounded-2xl overflow-hidden border border-slate-700/50 ${className}`} style={{ height }}>
      <MapContainer
        center={leafletCenter}
        zoom={zoom}
        style={{ height: '100%', width: '100%', backgroundColor: '#0B1120' }}
        scrollWheelZoom={true}
        className="z-0"
        // key пересоздаёт контейнер при смене слоя — гарантирует чистую перерисовку
        key={layer}
      >
        {/* Базовый слой */}
        <TileLayer
          attribution={baseConfig.attribution}
          url={baseConfig.url}
          maxZoom={baseConfig.maxZoom}
        />
        
        {/* Накладка-подписи для гибридного режима */}
        {isHybrid && (
          <TileLayer
            attribution=""
            url={HYBRID_LABELS_LAYER.url}
            maxZoom={HYBRID_LABELS_LAYER.maxZoom}
          />
        )}
        
        {polygons.map(poly => {
          const color = poly.color || (poly.status ? STATUS_COLORS[poly.status] : '#10B981');
          const fillOpacity = poly.fillOpacity ?? 0.3;
          
          return (
            <Polygon
              key={poly.id}
              positions={toLeafletCoords(poly.coordinates)}
              pathOptions={{
                color,
                fillColor: color,
                fillOpacity,
                weight: 2,
              }}
              eventHandlers={{
                click: () => {
                  if (poly.navigateTo) navigate(poly.navigateTo);
                },
                mouseover: (e) => {
                  e.target.setStyle({ fillOpacity: 0.6, weight: 3 });
                },
                mouseout: (e) => {
                  e.target.setStyle({ fillOpacity, weight: 2 });
                },
              }}
            >
              {poly.tooltip && (
                <Tooltip direction="top" sticky>
                  {poly.tooltip}
                </Tooltip>
              )}
            </Polygon>
          );
        })}
        
        {fitBounds && <FitBoundsComponent polygons={polygons} />}
      </MapContainer>
      
      {/* Layer Switcher */}
      {showLayerSwitcher && (
        <div className="absolute top-3 right-3 z-[1000] flex flex-col gap-1 backdrop-blur-md border rounded-xl p-1 shadow-xl" style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-default)' }}>
          {layerOptions.map(opt => {
            const Icon = opt.icon;
            const isActive = layer === opt.id;
            return (
              <button
                key={opt.id}
                onClick={() => setLayer(opt.id)}
                title={opt.label}
                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  isActive 
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' 
                    : 'border border-transparent'
                }`}
                style={!isActive ? { color: 'var(--fg-muted)' } : {}}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
