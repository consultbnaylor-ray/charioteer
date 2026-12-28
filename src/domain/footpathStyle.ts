import type { MapScheme } from '@/domain/outdoorRoute';

/**
 * OpenFreeMap draws footpaths as a thin white dash, which disappears on the pale green parks.
 * These overlays paint path, footway, track, bridleway, cycleway, and steps darker and thicker,
 * with a light casing on the light map so the dash reads on green.
 * Streams stay on the map, quieter than the paths.
 *
 * OpenMapTiles (the OpenFreeMap planet tiles) does not put ordinary footways in the
 * transportation layer below zoom 14. Zoom 12 includes highway=path and highway=track
 * only when the way is on a national or international hiking route. Zoom 13 adds named
 * paths, sac_scale, and regional routes. Zoom 11 and below include neither.
 * A 20–30 km loop is drawn around zoom 11, so the overlay starts at 11 and the map
 * fills that zoom from the zoom-12 tiles. Below 11 the dash fades out, so a
 * city-wide view stays clear. Widths at 11–14 are thick enough to read on that sketch.
 */

export const FOOTPATH_CASING_ID = 'charioteer-path-casing';
export const FOOTPATH_STROKE_ID = 'charioteer-path-stroke';
export const FOOTPATH_FAR_CASING_ID = 'charioteer-far-path-casing';
export const FOOTPATH_FAR_STROKE_ID = 'charioteer-far-path-stroke';

/** First zoom at which the zoomed-out path dash is drawn. */
export const FOOTPATH_MIN_ZOOM = 11;
/** Zoom-12 tiles are the first that contain path or track ways. */
export const FOOTPATH_TILE_ZOOM = 12;
/** Below this camera zoom the far-path dash is fully faded. */
export const FOOTPATH_FADE_ZOOM = 10;
/**
 * Layer maxzoom is exclusive. 24 keeps the dash visible at zoom 22, the top of the map.
 */
export const FOOTPATH_MAX_ZOOM = 24;

/** highway=path|footway|track|bridleway|cycleway|steps, including the OpenMapTiles class values. */
export const FOOTPATH_FILTER = [
  'all',
  ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false],
  ['any',
    ['match', ['get', 'class'], ['path', 'track', 'pedestrian'], true, false],
    ['match', ['get', 'subclass'], ['path', 'footway', 'track', 'bridleway', 'cycleway', 'steps', 'pedestrian'], true, false],
  ],
] as const;

/** Thick enough to read from zoom 11, then a stop at every zoom through 22. No stop is 0. */
export const FOOTPATH_STROKE_WIDTH = [
  'interpolate', ['linear'], ['zoom'],
  11, 2.2,
  12, 2.4,
  13, 2.8,
  14, 3.2,
  15, 3.6,
  16, 4.1,
  17, 4.6,
  18, 5.1,
  19, 5.6,
  20, 6.1,
  21, 6.6,
  22, 7.1,
] as const;

export const FOOTPATH_CASING_WIDTH = [
  'interpolate', ['linear'], ['zoom'],
  11, 4.0,
  12, 4.4,
  13, 4.9,
  14, 5.4,
  15, 5.9,
  16, 6.4,
  17, 6.9,
  18, 7.4,
  19, 7.9,
  20, 8.4,
  21, 8.9,
  22, 9.4,
] as const;

/** Fades out below the large-loop zoom. A stop of 0 hides the dash on a city-wide view. */
export const FOOTPATH_LINE_OPACITY = ['interpolate', ['linear'], ['zoom'], 10, 0, 11, 1, 22, 1] as const;

/**
 * The number a zoom expression evaluates to.
 * Outside the stops the nearest stop is used, which is how MapLibre clamps interpolate.
 */
export function zoomExpressionAt(expression: unknown, zoom: number): number {
  if (typeof expression === 'number' && Number.isFinite(expression)) return expression;
  if (!Array.isArray(expression) || expression[0] !== 'interpolate') return Number.NaN;
  const input = expression[2];
  const zoomInput = input === 'zoom' || (Array.isArray(input) && input[0] === 'zoom');
  if (!zoomInput || !Number.isFinite(zoom)) return Number.NaN;
  const stops: { at: number; value: number }[] = [];
  for (let index = 3; index + 1 < expression.length; index += 2) {
    const at = Number(expression[index]);
    const value = Number(expression[index + 1]);
    if (!Number.isFinite(at) || !Number.isFinite(value)) return Number.NaN;
    stops.push({ at, value });
  }
  if (stops.length === 0) return Number.NaN;
  if (zoom <= stops[0].at) return stops[0].value;
  const last = stops[stops.length - 1];
  if (!last || zoom >= last.at) return last?.value ?? Number.NaN;
  for (let index = 1; index < stops.length; index += 1) {
    const right = stops[index];
    const left = stops[index - 1];
    if (!right || !left || zoom > right.at) continue;
    const span = right.at - left.at;
    if (span <= 0) return right.value;
    const t = (zoom - left.at) / span;
    return left.value + (right.value - left.value) * t;
  }
  return last.value;
}

/** True while the camera is zoomed out past the zoom-12 tiles, including the fade below zoom 11. */
export function farFootpathsNeeded(zoom: number): boolean {
  return Number.isFinite(zoom) && zoom > FOOTPATH_FADE_ZOOM && zoom < FOOTPATH_TILE_ZOOM;
}

export function footpathPaint(scheme: MapScheme): { casing: Record<string, unknown>; stroke: Record<string, unknown> } {
  const light = scheme !== 'dark';
  return {
    casing: {
      'line-color': light ? '#FFF8EC' : '#3F3224',
      'line-width': [...FOOTPATH_CASING_WIDTH],
      'line-opacity': [...FOOTPATH_LINE_OPACITY],
    },
    stroke: {
      'line-color': light ? '#3B2A1C' : '#F6E2B8',
      'line-width': [...FOOTPATH_STROKE_WIDTH],
      'line-dasharray': [2.1, 0.85],
      'line-opacity': [...FOOTPATH_LINE_OPACITY],
    },
  };
}

type StyleLayer = {
  id?: string;
  type?: string;
  source?: string;
  'source-layer'?: string;
  minzoom?: number;
  maxzoom?: number;
  filter?: unknown;
  layout?: Record<string, unknown>;
  paint?: Record<string, unknown>;
};

function isLayer(value: unknown): value is StyleLayer {
  return Boolean(value) && typeof value === 'object';
}

/** Streams stay visible. On the light map they sit back so the darker paths lead. On the dark map they are no longer the same colour as the ground. */
function quietStream(layer: StyleLayer, scheme: MapScheme): StyleLayer {
  if (layer.type !== 'line' || layer['source-layer'] !== 'waterway') return layer;
  const paint = { ...(layer.paint ?? {}) };
  if (scheme === 'dark') {
    return {
      ...layer,
      paint: {
        ...paint,
        'line-color': '#8FB4D4',
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.5, 15, 1.1, 18, 1.8],
        'line-opacity': 0.8,
      },
    };
  }
  if (layer.id !== 'waterway_other') return layer;
  return { ...layer, paint: { ...paint, 'line-opacity': 0.75 } };
}

function transportSource(layers: readonly StyleLayer[]): string {
  const found = layers.find((layer) => layer.type === 'line' && layer['source-layer'] === 'transportation' && layer.source);
  return found?.source ?? 'openmaptiles';
}

/** Returns the style with path overlays inserted under the labels. A style that is not a MapLibre document is returned unchanged. */
export function emphasizeFootpaths(style: unknown, scheme: MapScheme): unknown {
  if (!style || typeof style !== 'object' || !Array.isArray((style as { layers?: unknown }).layers)) return style;
  const document = style as { layers: unknown[] };
  const layers = document.layers.filter(isLayer).filter((layer) => layer.id !== FOOTPATH_CASING_ID && layer.id !== FOOTPATH_STROKE_ID).map((layer) => quietStream(layer, scheme));
  const paint = footpathPaint(scheme);
  const source = transportSource(layers);
  const casing: StyleLayer = {
    id: FOOTPATH_CASING_ID,
    type: 'line',
    source,
    'source-layer': 'transportation',
    minzoom: FOOTPATH_MIN_ZOOM,
    maxzoom: FOOTPATH_MAX_ZOOM,
    filter: FOOTPATH_FILTER,
    layout: { 'line-cap': 'butt', 'line-join': 'round' },
    paint: paint.casing,
  };
  const stroke: StyleLayer = {
    id: FOOTPATH_STROKE_ID,
    type: 'line',
    source,
    'source-layer': 'transportation',
    minzoom: FOOTPATH_MIN_ZOOM,
    maxzoom: FOOTPATH_MAX_ZOOM,
    filter: FOOTPATH_FILTER,
    layout: { 'line-cap': 'butt', 'line-join': 'round' },
    paint: paint.stroke,
  };
  const symbolAt = layers.findIndex((layer) => layer.type === 'symbol');
  const at = symbolAt < 0 ? layers.length : symbolAt;
  const next = [...layers.slice(0, at), casing, stroke, ...layers.slice(at)];
  return { ...document, layers: next };
}

/** Fetches one OpenFreeMap style and emphasizes the paths. A failed fetch leaves the style URL in place. */
export async function loadEmphasizedFootpathStyle(url: string, scheme: MapScheme): Promise<unknown> {
  try {
    const response = await fetch(url);
    if (!response.ok) return url;
    return emphasizeFootpaths(await response.json(), scheme);
  } catch {
    return url;
  }
}
