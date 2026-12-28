import type { VectorTile } from '@mapbox/vector-tile';
import {
  HEIGHT_FALLBACK_CONFIG,
  type TileCoord,
} from '../config/mapConfig';
import { tileExtentToLocal, type LocalPoint } from './CoordinateSystem';

export type BuildingHeightSource = 'osm_tag' | 'estimated_footprint';

export interface GeoBuilding {
  id: string;
  outer: LocalPoint[];
  holes: LocalPoint[][];
  heightM: number;
  minHeightM: number;
  heightSource: BuildingHeightSource;
  colorHex: string | null;
  centroid: LocalPoint;
  areaM2: number;
}

export interface GeoRoad {
  id: string;
  roadClass: string;
  points: LocalPoint[];
  isBridge: boolean;
  isTunnel: boolean;
}

export interface GeoPolygonFeature {
  id: string;
  kind: 'water' | 'park' | 'plot';
  subClass: string;
  outer: LocalPoint[];
  holes: LocalPoint[][];
}

export interface GeoLabelPoint {
  name: string;
  kind: 'place' | 'road' | 'poi';
  position: LocalPoint;
}

export interface ParsedTileData {
  key: string;
  coord: TileCoord;
  buildings: GeoBuilding[];
  roads: GeoRoad[];
  waterPolygons: GeoPolygonFeature[];
  parkPolygons: GeoPolygonFeature[];
  landusePlots: GeoPolygonFeature[];
  labels: GeoLabelPoint[];
  stats: {
    osmHeightCount: number;
    estimatedHeightCount: number;
  };
}

function signedArea(ring: LocalPoint[]): number {
  let area = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    area += (ring[j].x + ring[i].x) * (ring[j].z - ring[i].z);
  }
  return area * 0.5;
}

/**
 * Classifies MVT raw polygon rings into GeoJSON-style polygons ([outer, ...holes])
 * using signed shoelace area in local coordinates.
 * Note: in screen/MVT coordinates (+Y south / +Z south), CW/CCW flips vs standard Cartesian,
 * so we keep outer polygons positive/negative consistently via outer ring threshold.
 */
export function classifyLocalPolygons(rings: LocalPoint[][]): LocalPoint[][][] {
  if (rings.length === 0) return [];
  const polygons: LocalPoint[][][] = [];
  let current: LocalPoint[][] | null = null;
  let outerSign = 0;

  for (const ring of rings) {
    if (ring.length < 3) continue;
    const area = signedArea(ring);
    if (Math.abs(area) < 0.5) continue;

    // First valid ring defines outer winding sign in MVT standard
    if (outerSign === 0) {
      outerSign = area > 0 ? 1 : -1;
    }

    if ((area > 0 ? 1 : -1) === outerSign || current === null) {
      current = [ring];
      polygons.push(current);
    } else {
      current.push(ring);
    }
  }
  return polygons;
}

function convertRingToLocal(
  ring: Array<{ x: number; y: number }>,
  coord: TileCoord,
  extent: number,
): LocalPoint[] {
  const out: LocalPoint[] = [];
  for (let i = 0; i < ring.length; i++) {
    const pt = tileExtentToLocal(coord.z, coord.x, coord.y, ring[i].x, ring[i].y, extent);
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.z - prev.z) > 0.15) {
      out.push(pt);
    }
  }
  return out;
}

function computeCentroid(ring: LocalPoint[]): LocalPoint {
  let sx = 0;
  let sz = 0;
  for (const p of ring) {
    sx += p.x;
    sz += p.z;
  }
  const n = Math.max(1, ring.length);
  return { x: sx / n, z: sz / n };
}

function resolveBuildingHeight(
  rawHeight: number | undefined,
  areaM2: number,
): { heightM: number; source: BuildingHeightSource } {
  if (
    typeof rawHeight === 'number' &&
    Number.isFinite(rawHeight) &&
    rawHeight > HEIGHT_FALLBACK_CONFIG.openMapTilesDefaultThresholdM
  ) {
    return {
      heightM: Math.min(280, rawHeight),
      source: 'osm_tag',
    };
  }

  // Deterministic height estimation from actual building footprint area when OSM height tag is absent
  const areaBonus = Math.sqrt(Math.max(25, areaM2)) * 0.42;
  const estimated = Math.max(
    HEIGHT_FALLBACK_CONFIG.minHeightM,
    Math.min(HEIGHT_FALLBACK_CONFIG.maxEstimatedHeightM, 6.2 + areaBonus),
  );
  return {
    heightM: Number(estimated.toFixed(1)),
    source: 'estimated_footprint',
  };
}

export class MapDataProvider {
  parseVectorTile(coord: TileCoord, tile: VectorTile): ParsedTileData {
    const key = `${coord.z}/${coord.x}/${coord.y}`;
    const buildings: GeoBuilding[] = [];
    const roads: GeoRoad[] = [];
    const waterPolygons: GeoPolygonFeature[] = [];
    const parkPolygons: GeoPolygonFeature[] = [];
    const landusePlots: GeoPolygonFeature[] = [];
    const labels: GeoLabelPoint[] = [];

    let osmHeightCount = 0;
    let estimatedHeightCount = 0;

    // 1. Real OpenStreetMap Building Footprints
    const buildingLayer = tile.layers.building;
    if (buildingLayer) {
      const extent = buildingLayer.extent || 4096;
      for (let i = 0; i < buildingLayer.length; i++) {
        const feature = buildingLayer.feature(i);
        if (feature.type !== 3) continue;
        if (feature.properties.hide_3d) continue;

        const rawHeight =
          typeof feature.properties.render_height === 'number'
            ? feature.properties.render_height
            : undefined;
        const minHeightM =
          typeof feature.properties.render_min_height === 'number'
            ? Math.max(0, feature.properties.render_min_height)
            : 0;
        const colorHex =
          typeof feature.properties.colour === 'string' ? feature.properties.colour : null;

        const rawRings = feature.loadGeometry();
        const localRings = rawRings.map((r) => convertRingToLocal(r, coord, extent));
        const polys = classifyLocalPolygons(localRings);

        for (let pIdx = 0; pIdx < polys.length; pIdx++) {
          const poly = polys[pIdx];
          const outer = poly[0];
          if (!outer || outer.length < 3) continue;
          const areaM2 = Math.abs(signedArea(outer));
          if (areaM2 < 8) continue;

          const { heightM, source } = resolveBuildingHeight(rawHeight, areaM2);
          if (source === 'osm_tag') osmHeightCount++;
          else estimatedHeightCount++;

          buildings.push({
            id: `${key}_b_${i}_${pIdx}`,
            outer,
            holes: poly.slice(1),
            heightM: Math.max(heightM, minHeightM + 3),
            minHeightM,
            heightSource: source,
            colorHex,
            centroid: computeCentroid(outer),
            areaM2,
          });
        }
      }
    }

    // 2. Real OpenStreetMap Roads, Streets & Railways (`transportation`)
    const roadLayer = tile.layers.transportation;
    if (roadLayer) {
      const extent = roadLayer.extent || 4096;
      for (let i = 0; i < roadLayer.length; i++) {
        const feature = roadLayer.feature(i);
        if (feature.type !== 2) continue;

        const roadClass = String(feature.properties.class ?? 'minor');
        const brunnel = String(feature.properties.brunnel ?? '');
        const isBridge = brunnel === 'bridge';
        const isTunnel = brunnel === 'tunnel';
        // Skip submerged ferry routes or underground tunnels from surface road geometry
        if (roadClass === 'ferry' || isTunnel) continue;

        const lines = feature.loadGeometry();
        for (let lIdx = 0; lIdx < lines.length; lIdx++) {
          const pts = convertRingToLocal(lines[lIdx], coord, extent);
          if (pts.length < 2) continue;
          roads.push({
            id: `${key}_r_${i}_${lIdx}`,
            roadClass,
            points: pts,
            isBridge,
            isTunnel,
          });
        }
      }
    }

    // 3. Real Water Polygons (Arabian Sea, Back Bay, Docks, Reservoirs)
    const waterLayer = tile.layers.water;
    if (waterLayer) {
      const extent = waterLayer.extent || 4096;
      for (let i = 0; i < waterLayer.length; i++) {
        const feature = waterLayer.feature(i);
        if (feature.type !== 3) continue;
        const subClass = String(feature.properties.class ?? 'ocean');
        const rawRings = feature.loadGeometry();
        const localRings = rawRings.map((r) => convertRingToLocal(r, coord, extent));
        const polys = classifyLocalPolygons(localRings);
        for (let pIdx = 0; pIdx < polys.length; pIdx++) {
          const poly = polys[pIdx];
          if (!poly[0] || poly[0].length < 3) continue;
          waterPolygons.push({
            id: `${key}_w_${i}_${pIdx}`,
            kind: 'water',
            subClass,
            outer: poly[0],
            holes: poly.slice(1),
          });
        }
      }
    }

    // 4. Real Parks & Urban Green Spaces (`park` + green `landcover`/`landuse`)
    //    plus enclosed/under-construction non-green `landuse` plots so open lots get boundaries.
    const PLOT_CLASSES = new Set([
      'construction',
      'brownfield',
      'greenfield',
      'industrial',
      'commercial',
      'railway',
      'military',
      'depot',
      'garages',
      'retail',
      'farmland',
      'sand',
      'bare_rock',
      'quarry',
    ]);
    const GREEN_CLASSES = new Set([
      'grass',
      'wood',
      'park',
      'pitch',
      'garden',
      'cemetery',
      'recreation_ground',
    ]);
    const parkSources = [tile.layers.park, tile.layers.landcover, tile.layers.landuse];
    for (let sIdx = 0; sIdx < parkSources.length; sIdx++) {
      const layer = parkSources[sIdx];
      if (!layer) continue;
      const extent = layer.extent || 4096;
      for (let i = 0; i < layer.length; i++) {
        const feature = layer.feature(i);
        if (feature.type !== 3) continue;
        const cls = String(feature.properties.class ?? feature.properties.subclass ?? 'park');
        const isGreen = sIdx === 0 || GREEN_CLASSES.has(cls);
        const isPlot = !isGreen && sIdx === 2 && PLOT_CLASSES.has(cls);
        if (!isGreen && !isPlot) continue;
        const rawRings = feature.loadGeometry();
        const localRings = rawRings.map((r) => convertRingToLocal(r, coord, extent));
        const polys = classifyLocalPolygons(localRings);
        for (let pIdx = 0; pIdx < polys.length; pIdx++) {
          const poly = polys[pIdx];
          if (!poly[0] || poly[0].length < 3) continue;
          const area = Math.abs(signedArea(poly[0]));
          if (isGreen) {
            if (area < 35) continue;
            parkPolygons.push({
              id: `${key}_p_${sIdx}_${i}_${pIdx}`,
              kind: 'park',
              subClass: cls,
              outer: poly[0],
              holes: poly.slice(1),
            });
          } else {
            if (area < 60) continue;
            landusePlots.push({
              id: `${key}_lu_${i}_${pIdx}`,
              kind: 'plot',
              subClass: cls,
              outer: poly[0],
              holes: poly.slice(1),
            });
          }
        }
      }
    }

    // 5. Real Geographical Labels (`place` neighbourhoods & `transportation_name` streets)
    const placeLayer = tile.layers.place;
    if (placeLayer) {
      const extent = placeLayer.extent || 4096;
      for (let i = 0; i < placeLayer.length; i++) {
        const f = placeLayer.feature(i);
        const name = typeof f.properties.name === 'string' ? f.properties.name : '';
        if (!name) continue;
        const pts = f.loadGeometry();
        const p = pts[0]?.[0];
        if (!p) continue;
        labels.push({
          name,
          kind: 'place',
          position: tileExtentToLocal(coord.z, coord.x, coord.y, p.x, p.y, extent),
        });
      }
    }

    const streetLayer = tile.layers.transportation_name;
    if (streetLayer) {
      const extent = streetLayer.extent || 4096;
      for (let i = 0; i < streetLayer.length; i++) {
        const f = streetLayer.feature(i);
        const name = typeof f.properties.name === 'string' ? f.properties.name : '';
        if (!name) continue;
        const lines = f.loadGeometry();
        const line = lines[0];
        if (!line || line.length === 0) continue;
        const mid = line[Math.floor(line.length / 2)];
        labels.push({
          name,
          kind: 'road',
          position: tileExtentToLocal(coord.z, coord.x, coord.y, mid.x, mid.y, extent),
        });
      }
    }

    return {
      key,
      coord,
      buildings,
      roads,
      waterPolygons,
      parkPolygons,
      landusePlots,
      labels,
      stats: {
        osmHeightCount,
        estimatedHeightCount,
      },
    };
  }
}
