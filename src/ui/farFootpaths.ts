import { useEffect, useState } from 'react';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';

import {
  emptyPathCollection,
  pathLinesFromGeoJson,
  pathTilesForView,
  tileUrl,
  type PathCollection,
  type PathTileId,
} from '@/domain/footpathTiles';
import { OPENFREEMAP_HOST } from '@/domain/outdoorRoute';

const tileCache = new Map<string, PathCollection['features']>();
let templateCache: { styleUrl: string; template: string } | null = null;

async function tileTemplate(styleUrl: string): Promise<string | null> {
  if (templateCache?.styleUrl === styleUrl) return templateCache.template;
  const styleResponse = await fetch(styleUrl);
  if (!styleResponse.ok) return null;
  const style = await styleResponse.json() as { sources?: { openmaptiles?: { url?: string; tiles?: string[] } } };
  const source = style.sources?.openmaptiles;
  let template = source?.tiles?.[0] ?? null;
  if (!template && source?.url) {
    const tileJson = await fetch(source.url);
    if (!tileJson.ok) return null;
    const body = await tileJson.json() as { tiles?: string[] };
    template = body.tiles?.[0] ?? null;
  }
  if (!template || !template.includes(OPENFREEMAP_HOST)) return null;
  templateCache = { styleUrl, template };
  return template;
}

async function loadTile(template: string, tile: PathTileId): Promise<PathCollection['features']> {
  const key = `${tile.z}/${tile.x}/${tile.y}`;
  const cached = tileCache.get(key);
  if (cached) return cached;
  const response = await fetch(tileUrl(template, tile));
  if (!response.ok) return [];
  const bytes = new Uint8Array(await response.arrayBuffer());
  const decoded = new VectorTile(new PbfReader(bytes));
  const layer = decoded.layers.transportation;
  if (!layer) {
    tileCache.set(key, []);
    return [];
  }
  const features = [];
  for (let index = 0; index < layer.length; index += 1) {
    features.push(layer.feature(index).toGeoJSON(tile.x, tile.y, tile.z));
  }
  const lines = pathLinesFromGeoJson(features);
  tileCache.set(key, lines);
  if (tileCache.size > 48) {
    const oldest = tileCache.keys().next().value;
    if (oldest) tileCache.delete(oldest);
  }
  return lines;
}

/** Paths from the zoom-12 tiles while the camera is zoomed out to draw a large loop. */
export function useFarFootpaths(input: {
  styleUrl: string;
  longitude: number;
  latitude: number;
  zoom: number;
  width: number;
  height: number;
}): PathCollection {
  const [paths, setPaths] = useState<PathCollection>(emptyPathCollection);
  useEffect(() => {
    const tiles = pathTilesForView({
      lng: input.longitude,
      lat: input.latitude,
      zoom: input.zoom,
      width: input.width,
      height: input.height,
    });
    if (tiles.length === 0) {
      setPaths(emptyPathCollection());
      return undefined;
    }
    let live = true;
    const handle = setTimeout(() => {
      void (async () => {
        try {
          const template = await tileTemplate(input.styleUrl);
          if (!template || !live) return;
          const lines = (await Promise.all(tiles.map((tile) => loadTile(template, tile)))).flat();
          if (live) setPaths({ type: 'FeatureCollection', features: lines });
        } catch {
          if (live) setPaths(emptyPathCollection());
        }
      })();
    }, 120);
    return () => {
      live = false;
      clearTimeout(handle);
    };
  }, [input.styleUrl, input.longitude, input.latitude, input.zoom, input.width, input.height]);
  return paths;
}
