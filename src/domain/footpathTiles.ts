/**
 * Zoom-12 path ways for a camera that is zoomed out to draw a large loop.
 * OpenMapTiles leaves those ways out of the zoom-11 tiles, so the map asks for
 * the zoom-12 tiles and draws the paths itself until the camera reaches zoom 12.
 */

import { FOOTPATH_TILE_ZOOM, farFootpathsNeeded } from '@/domain/footpathStyle';

export type PathTileId = { z: number; x: number; y: number };

export type PathLine = {
  type: 'Feature';
  properties: Record<string, never>;
  geometry: { type: 'LineString'; coordinates: [number, number][] };
};

export type PathCollection = {
  type: 'FeatureCollection';
  features: PathLine[];
};

const PATH_CLASSES = new Set(['path', 'track', 'pedestrian']);
const PATH_SUBCLASSES = new Set(['path', 'footway', 'track', 'bridleway', 'cycleway', 'steps', 'pedestrian']);

export function emptyPathCollection(): PathCollection {
  return { type: 'FeatureCollection', features: [] };
}

function mercatorX(lng: number): number {
  return (lng + 180) / 360;
}

function mercatorY(lat: number): number {
  const radians = (lat * Math.PI) / 180;
  const y = Math.log(Math.tan(Math.PI / 4 + radians / 2));
  return (1 - y / Math.PI) / 2;
}

function unmercatorX(x: number): number {
  return x * 360 - 180;
}

function unmercatorY(y: number): number {
  const radians = Math.atan(Math.sinh(Math.PI * (1 - 2 * y)));
  return (radians * 180) / Math.PI;
}

/** Ground box covered by the camera, with a small margin so a pan does not flash empty edges. */
export function viewBounds(input: {
  lng: number;
  lat: number;
  zoom: number;
  width: number;
  height: number;
}): { west: number; south: number; east: number; north: number } | null {
  if (!(input.width > 0) || !(input.height > 0) || !Number.isFinite(input.zoom)) return null;
  if (!Number.isFinite(input.lng) || !Number.isFinite(input.lat)) return null;
  const scale = 512 * 2 ** input.zoom;
  const cx = mercatorX(input.lng) * scale;
  const cy = mercatorY(input.lat) * scale;
  const padX = input.width / 2 + 32;
  const padY = input.height / 2 + 32;
  return {
    west: unmercatorX((cx - padX) / scale),
    east: unmercatorX((cx + padX) / scale),
    north: unmercatorY((cy - padY) / scale),
    south: unmercatorY((cy + padY) / scale),
  };
}

export function pathTilesForView(input: {
  lng: number;
  lat: number;
  zoom: number;
  width: number;
  height: number;
}): PathTileId[] {
  if (!farFootpathsNeeded(input.zoom)) return [];
  const bounds = viewBounds(input);
  if (!bounds) return [];
  const z = FOOTPATH_TILE_ZOOM;
  const n = 2 ** z;
  const x0 = Math.max(0, Math.floor(mercatorX(bounds.west) * n));
  const x1 = Math.min(n - 1, Math.floor(mercatorX(bounds.east) * n));
  const y0 = Math.max(0, Math.floor(mercatorY(bounds.north) * n));
  const y1 = Math.min(n - 1, Math.floor(mercatorY(bounds.south) * n));
  const tiles: PathTileId[] = [];
  for (let x = x0; x <= x1; x += 1) {
    for (let y = y0; y <= y1; y += 1) tiles.push({ z, x, y });
  }
  return tiles;
}

export function isPathFeature(properties: { class?: unknown; subclass?: unknown } | null | undefined): boolean {
  if (!properties) return false;
  const cls = typeof properties.class === 'string' ? properties.class : '';
  const subclass = typeof properties.subclass === 'string' ? properties.subclass : '';
  return PATH_CLASSES.has(cls) || PATH_SUBCLASSES.has(subclass);
}

export function tileUrl(template: string, tile: PathTileId): string {
  return template
    .replace('{z}', String(tile.z))
    .replace('{x}', String(tile.x))
    .replace('{y}', String(tile.y));
}

export function pathLinesFromGeoJson(features: readonly {
  properties?: { class?: unknown; subclass?: unknown } | null;
  geometry?: { type?: string; coordinates?: unknown } | null;
}[]): PathLine[] {
  const lines: PathLine[] = [];
  for (const feature of features) {
    if (!isPathFeature(feature.properties)) continue;
    const geometry = feature.geometry;
    if (!geometry) continue;
    if (geometry.type === 'LineString' && Array.isArray(geometry.coordinates)) {
      const coordinates = geometry.coordinates.filter((pair): pair is [number, number] => (
        Array.isArray(pair) && pair.length >= 2 && Number.isFinite(pair[0]) && Number.isFinite(pair[1])
      ));
      if (coordinates.length >= 2) {
        lines.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } });
      }
      continue;
    }
    if (geometry.type === 'MultiLineString' && Array.isArray(geometry.coordinates)) {
      for (const part of geometry.coordinates) {
        if (!Array.isArray(part)) continue;
        const coordinates = part.filter((pair): pair is [number, number] => (
          Array.isArray(pair) && pair.length >= 2 && Number.isFinite(pair[0]) && Number.isFinite(pair[1])
        ));
        if (coordinates.length >= 2) {
          lines.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } });
        }
      }
    }
  }
  return lines;
}
