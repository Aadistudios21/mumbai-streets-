import { MUMBAI_ORIGIN, type GeoCoordinate, type TileCoord } from '../config/mapConfig';

export const EARTH_RADIUS_M = 6378137;
export const EARTH_CIRCUMFERENCE_M = 2 * Math.PI * EARTH_RADIUS_M;
export const MAX_MERCATOR_LAT = 85.05112878;

export interface LocalPoint {
  x: number;
  z: number;
}

export interface TileBounds {
  north: number;
  south: number;
  west: number;
  east: number;
}

/**
 * Normalizes longitude/latitude into Web Mercator unit space [0, 1] x [0, 1].
 * X increases Eastward; Y increases Southward (slippy tile convention).
 */
export function latLonToMercatorNorm(lat: number, lon: number): { mx: number; my: number } {
  const clampedLat = Math.max(-MAX_MERCATOR_LAT, Math.min(MAX_MERCATOR_LAT, lat));
  const latRad = (clampedLat * Math.PI) / 180;
  const mx = (lon + 180) / 360;
  const my = (1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2;
  return { mx, my };
}

export function mercatorNormToLatLon(mx: number, my: number): GeoCoordinate {
  const lon = mx * 360 - 180;
  const n = Math.PI - 2 * Math.PI * my;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat, lon };
}

/**
 * Converts real-world WGS84 (lat, lon) into Three.js local meters relative to `origin`.
 * Coordinate convention:
 * - +X = East (meters)
 * - +Y = Up (meters)
 * - -Z = North (meters), +Z = South (meters)
 * Uses conformal Mercator scaling at origin latitude so footprints preserve true shapes & zero seam gaps.
 */
export function latLonToLocal(
  lat: number,
  lon: number,
  origin: GeoCoordinate = MUMBAI_ORIGIN,
): LocalPoint {
  const scaleMeters = EARTH_CIRCUMFERENCE_M * Math.cos((origin.lat * Math.PI) / 180);
  const o = latLonToMercatorNorm(origin.lat, origin.lon);
  const p = latLonToMercatorNorm(lat, lon);
  return {
    x: (p.mx - o.mx) * scaleMeters,
    z: (p.my - o.my) * scaleMeters,
  };
}

export function localToLatLon(
  x: number,
  z: number,
  origin: GeoCoordinate = MUMBAI_ORIGIN,
): GeoCoordinate {
  const scaleMeters = EARTH_CIRCUMFERENCE_M * Math.cos((origin.lat * Math.PI) / 180);
  const o = latLonToMercatorNorm(origin.lat, origin.lon);
  const mx = o.mx + x / scaleMeters;
  const my = o.my + z / scaleMeters;
  return mercatorNormToLatLon(mx, my);
}

export function latLonToTile(lat: number, lon: number, z: number): TileCoord {
  const { mx, my } = latLonToMercatorNorm(lat, lon);
  const n = 1 << z;
  return {
    z,
    x: Math.max(0, Math.min(n - 1, Math.floor(mx * n))),
    y: Math.max(0, Math.min(n - 1, Math.floor(my * n))),
  };
}

export function tileToBounds(z: number, x: number, y: number): TileBounds {
  const n = 1 << z;
  const nw = mercatorNormToLatLon(x / n, y / n);
  const se = mercatorNormToLatLon((x + 1) / n, (y + 1) / n);
  return {
    north: nw.lat,
    west: nw.lon,
    south: se.lat,
    east: se.lon,
  };
}

/**
 * Converts Mapbox Vector Tile local integer coordinates (ex, ey in [0..extent])
 * directly into conformal local 3D world meters (x, z) with seamless tile boundaries.
 */
export function tileExtentToLocal(
  z: number,
  tileX: number,
  tileY: number,
  ex: number,
  ey: number,
  extent = 4096,
  origin: GeoCoordinate = MUMBAI_ORIGIN,
): LocalPoint {
  const n = 1 << z;
  const mx = (tileX + ex / extent) / n;
  const my = (tileY + ey / extent) / n;
  const scaleMeters = EARTH_CIRCUMFERENCE_M * Math.cos((origin.lat * Math.PI) / 180);
  const o = latLonToMercatorNorm(origin.lat, origin.lon);
  return {
    x: (mx - o.mx) * scaleMeters,
    z: (my - o.my) * scaleMeters,
  };
}
