import { describe, expect, it } from 'vitest';

import { farFootpathsNeeded } from '@/domain/footpathStyle';
import {
  isPathFeature,
  pathLinesFromGeoJson,
  pathTilesForView,
  tileUrl,
  viewBounds,
} from '@/domain/footpathTiles';

const EDALE = { lng: -1.8166, lat: 53.3647 };

describe('zoomed-out path tiles', () => {
  it('asks for zoom-12 tiles only while a large loop is drawn around zoom 11', () => {
    expect(farFootpathsNeeded(11)).toBe(true);
    expect(farFootpathsNeeded(11.4)).toBe(true);
    expect(pathTilesForView({ ...EDALE, zoom: 12, width: 390, height: 640 })).toEqual([]);
    expect(pathTilesForView({ ...EDALE, zoom: 10, width: 390, height: 640 })).toEqual([]);
    expect(pathTilesForView({ ...EDALE, zoom: 10.5, width: 390, height: 640 }).length).toBeGreaterThan(0);
    const tiles = pathTilesForView({ ...EDALE, zoom: 11, width: 390, height: 640 });
    expect(tiles.length).toBeGreaterThan(0);
    expect(tiles.every((tile) => tile.z === 12)).toBe(true);
    expect(tiles.some((tile) => tile.x === 2027 && tile.y === 1327)).toBe(true);
  });

  it('covers the camera with a margin and builds the OpenFreeMap tile URL', () => {
    const bounds = viewBounds({ ...EDALE, zoom: 11, width: 390, height: 640 });
    expect(bounds).not.toBeNull();
    expect(bounds!.west).toBeLessThan(EDALE.lng);
    expect(bounds!.east).toBeGreaterThan(EDALE.lng);
    expect(bounds!.south).toBeLessThan(EDALE.lat);
    expect(bounds!.north).toBeGreaterThan(EDALE.lat);
    expect(tileUrl('https://tiles.openfreemap.org/planet/x/{z}/{x}/{y}.pbf', { z: 12, x: 2027, y: 1327 }))
      .toBe('https://tiles.openfreemap.org/planet/x/12/2027/1327.pbf');
  });

  it('keeps path, track, and footway lines and drops roads', () => {
    expect(isPathFeature({ class: 'path', subclass: 'footway' })).toBe(true);
    expect(isPathFeature({ class: 'track' })).toBe(true);
    expect(isPathFeature({ class: 'primary' })).toBe(false);
    const lines = pathLinesFromGeoJson([
      { properties: { class: 'path', subclass: 'bridleway' }, geometry: { type: 'LineString', coordinates: [[-1.82, 53.36], [-1.83, 53.37]] } },
      { properties: { class: 'secondary' }, geometry: { type: 'LineString', coordinates: [[-1.82, 53.36], [-1.81, 53.36]] } },
      { properties: { class: 'track' }, geometry: { type: 'MultiLineString', coordinates: [[[-1.84, 53.35], [-1.85, 53.35]]] } },
    ]);
    expect(lines).toHaveLength(2);
    expect(lines[0]?.geometry.coordinates).toHaveLength(2);
  });
});
