export interface GeoCoordinate {
  lat: number;
  lon: number;
}

export interface TileCoord {
  z: number;
  x: number;
  y: number;
}

export interface MumbaiLandmark {
  id: string;
  name: string;
  district: string;
  lat: number;
  lon: number;
  cameraHeightM: number;
  lookHeadingDeg: number;
  category: 'landmark' | 'station' | 'neighbourhood' | 'airport';
}

export interface RailwayStationStop {
  name: string;
  lat: number;
  lon: number;
  dwellSec: number;
}

export interface RailwayCorridorConfig {
  id: 'western' | 'central';
  name: string;
  waypoints: readonly [number, number][];
  stations: readonly RailwayStationStop[];
}

export const MUMBAI_ORIGIN: GeoCoordinate = {
  lat: 18.9322,
  lon: 72.8325,
};

export const MAP_DATA_SOURCES = {
  openFreeMapTileJson: 'https://tiles.openfreemap.org/planet',
  fallbackVectorTileTemplate:
    'https://tiles.openfreemap.org/planet/20261214_190122_pt/{z}/{x}/{y}.pbf',
  elevationTerrariumTemplate:
    'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
  attribution: '© OpenStreetMap contributors · OpenFreeMap · AWS SRTM Terrain',
} as const;

export const MAP_TILE_ZOOM = 14;
export const TERRAIN_TILE_ZOOM = 12;

/**
 * Greater Mumbai streaming grid center & initial 2x2 boot tiles
 * (TileManager streams surrounding tiles dynamically based on quality preset: 3x3 up to 5x5 = ~11.5 km x 11.5 km).
 */
export const PHASE1_INITIAL_TILES: readonly TileCoord[] = [
  { z: MAP_TILE_ZOOM, x: 11506, y: 7314 },
  { z: MAP_TILE_ZOOM, x: 11506, y: 7313 },
  { z: MAP_TILE_ZOOM, x: 11505, y: 7314 },
  { z: MAP_TILE_ZOOM, x: 11505, y: 7313 },
];

export const ROAD_STYLES: Record<
  string,
  { widthM: number; yOffset: number; color: number; hasCenterline?: boolean; drivable?: boolean }
> = {
  motorway: { widthM: 15, yOffset: 0.14, color: 0xb2b6bc, hasCenterline: true, drivable: true },
  trunk: { widthM: 14, yOffset: 0.13, color: 0xb8bcc2, hasCenterline: true, drivable: true },
  primary: { widthM: 12.5, yOffset: 0.12, color: 0xc0c4ca, hasCenterline: true, drivable: true },
  secondary: { widthM: 10.5, yOffset: 0.11, color: 0xc8ccd2, hasCenterline: true, drivable: true },
  tertiary: { widthM: 7.8, yOffset: 0.10, color: 0xa4a9b0, hasCenterline: true, drivable: true },
  minor: { widthM: 5.8, yOffset: 0.09, color: 0x9fa5ad, drivable: true },
  service: { widthM: 4.2, yOffset: 0.08, color: 0x9398a0 },
  track: { widthM: 3.3, yOffset: 0.072, color: 0x9b9080 },
  path: { widthM: 2.3, yOffset: 0.068, color: 0xa6a39c },
  rail: { widthM: 3.4, yOffset: 0.15, color: 0x5c524a },
};

export const HEIGHT_FALLBACK_CONFIG = {
  openMapTilesDefaultThresholdM: 5.1,
  minHeightM: 5.5,
  maxEstimatedHeightM: 28,
} as const;

export const MUMBAI_LANDMARKS: readonly MumbaiLandmark[] = [
  {
    id: 'horniman_circle',
    name: 'Horniman Circle',
    district: 'Fort · South Mumbai',
    lat: 18.9322,
    lon: 72.8325,
    cameraHeightM: 70,
    lookHeadingDeg: 315,
    category: 'landmark',
  },
  {
    id: 'csmt',
    name: 'CSMT Terminus',
    district: 'Fort · Central & Express Rail Hub',
    lat: 18.9398,
    lon: 72.8355,
    cameraHeightM: 85,
    lookHeadingDeg: 358,
    category: 'station',
  },
  {
    id: 'churchgate',
    name: 'Churchgate Station',
    district: 'Churchgate · Western Rail Terminus',
    lat: 18.9355,
    lon: 72.8273,
    cameraHeightM: 85,
    lookHeadingDeg: 350,
    category: 'station',
  },
  {
    id: 'marine_drive',
    name: 'Marine Drive',
    district: "Queen's Necklace · Back Bay",
    lat: 18.9403,
    lon: 72.82395,
    cameraHeightM: 95,
    lookHeadingDeg: 145,
    category: 'landmark',
  },
  {
    id: 'gateway_of_india',
    name: 'Gateway of India',
    district: 'Apollo Bunder · Colaba',
    lat: 18.9220,
    lon: 72.8347,
    cameraHeightM: 95,
    lookHeadingDeg: 225,
    category: 'landmark',
  },
  {
    id: 'nariman_point',
    name: 'Nariman Point',
    district: 'Back Bay Business District',
    lat: 18.9255,
    lon: 72.8242,
    cameraHeightM: 100,
    lookHeadingDeg: 20,
    category: 'neighbourhood',
  },
  {
    id: 'girgaon_chowpatty',
    name: 'Girgaon Chowpatty',
    district: 'Malabar Hill · Seafront',
    lat: 18.9543,
    lon: 72.8130,
    cameraHeightM: 100,
    lookHeadingDeg: 130,
    category: 'landmark',
  },
  {
    id: 'dadar_station',
    name: 'Dadar Junction',
    district: 'Dadar · Western & Central Hub',
    lat: 19.0178,
    lon: 72.8432,
    cameraHeightM: 95,
    lookHeadingDeg: 190,
    category: 'station',
  },
  {
    id: 'bandra_worli_sealink',
    name: 'Bandra-Worli Sea Link',
    district: 'Mahim Bay · Cable Bridge',
    lat: 19.0368,
    lon: 72.8172,
    cameraHeightM: 140,
    lookHeadingDeg: 155,
    category: 'landmark',
  },
  {
    id: 'bandra_west',
    name: 'Bandra West',
    district: 'Bandra · Suburban Promenade',
    lat: 19.0544,
    lon: 72.8402,
    cameraHeightM: 110,
    lookHeadingDeg: 200,
    category: 'neighbourhood',
  },
  {
    id: 'juhu_beach',
    name: 'Juhu Beach',
    district: 'Juhu · Western Coastline',
    lat: 19.0988,
    lon: 72.8264,
    cameraHeightM: 120,
    lookHeadingDeg: 240,
    category: 'landmark',
  },
  {
    id: 'flora_fountain',
    name: 'Flora Fountain',
    district: 'Hutatma Chowk · Fort Heritage',
    lat: 18.93242,
    lon: 72.83178,
    cameraHeightM: 55,
    lookHeadingDeg: 220,
    category: 'landmark',
  },
  {
    id: 'taj_mahal_palace',
    name: 'Taj Mahal Palace Hotel',
    district: 'Apollo Bunder · Seafront Heritage',
    lat: 18.92204,
    lon: 72.83313,
    cameraHeightM: 95,
    lookHeadingDeg: 110,
    category: 'landmark',
  },
  {
    id: 'haji_ali',
    name: 'Haji Ali Dargah',
    district: 'Worli Bay · Sea Causeway',
    lat: 18.98284,
    lon: 72.80881,
    cameraHeightM: 85,
    lookHeadingDeg: 335,
    category: 'landmark',
  },
  {
    id: 'dharavi_slums',
    name: 'Dharavi Slums & Bazaar',
    district: 'Dharavi · Bhangar, Fish & Kirana Market',
    lat: 19.0444,
    lon: 72.8582,
    cameraHeightM: 60,
    lookHeadingDeg: 25,
    category: 'neighbourhood',
  },
  {
    id: 'csia_airport',
    name: 'Mumbai Airport (CSIA)',
    district: 'Sahar · International Terminal',
    lat: 19.0896,
    lon: 72.8656,
    cameraHeightM: 150,
    lookHeadingDeg: 250,
    category: 'airport',
  },
];

/**
 * Real-world Mumbai Railway Corridors aligned directly to OpenStreetMap rail alignments
 * extracted from OpenFreeMap zoom-14 tiles (`Churchgate -> Bandra` & `CSMT -> Dadar -> Kurla`).
 */
export const MUMBAI_RAIL_CORRIDORS: readonly RailwayCorridorConfig[] = [
  {
    id: 'western',
    name: 'Western Line (Churchgate — Bandra)',
    waypoints: [
      [18.93645, 72.82695], // Churchgate Terminus
      [18.93714, 72.82715],
      [18.93824, 72.82704],
      [18.93974, 72.82673],
      [18.94170, 72.82615],
      [18.94295, 72.82561], // Marine Lines
      [18.94485, 72.82446],
      [18.94665, 72.82321],
      [18.94787, 72.82234],
      [18.95000, 72.82057],
      [18.95106, 72.81941],
      [18.95284, 72.81704], // Charni Road
      [18.95950, 72.81655],
      [18.96534, 72.81704], // Grant Road
      [18.96681, 72.81766],
      [18.96885, 72.81851],
      [18.96989, 72.81890], // Mumbai Central
      [18.97247, 72.81928],
      [18.97597, 72.82048],
      [18.97782, 72.82120],
      [18.97935, 72.82215],
      [18.98109, 72.82327], // Mahalaxmi
      [18.98351, 72.82494],
      [18.98617, 72.82609],
      [18.98952, 72.82754],
      [18.99271, 72.82895], // Lower Parel
      [18.99596, 72.83029],
      [18.99843, 72.83149],
      [19.00013, 72.83231],
      [19.00563, 72.83525],
      [19.00865, 72.83695], // Prabhadevi
      [19.01286, 72.83970],
      [19.01844, 72.84342], // Dadar Western
      [19.02261, 72.84488],
      [19.02945, 72.84740], // Matunga Road
      [19.03579, 72.84814],
      [19.04167, 72.84647], // Mahim Junction
      [19.05120, 72.84210],
      [19.05596, 72.84035], // Bandra Terminus
      [19.06244, 72.83923],
    ],
    stations: [
      { name: 'Churchgate', lat: 18.93645, lon: 72.82695, dwellSec: 4.5 },
      { name: 'Marine Lines', lat: 18.94295, lon: 72.82561, dwellSec: 2.8 },
      { name: 'Charni Road', lat: 18.95284, lon: 72.81704, dwellSec: 2.8 },
      { name: 'Grant Road', lat: 18.96534, lon: 72.81704, dwellSec: 2.8 },
      { name: 'Mumbai Central', lat: 18.96989, lon: 72.81890, dwellSec: 3.8 },
      { name: 'Mahalaxmi', lat: 18.98109, lon: 72.82327, dwellSec: 2.6 },
      { name: 'Lower Parel', lat: 18.99271, lon: 72.82895, dwellSec: 2.8 },
      { name: 'Prabhadevi', lat: 19.00865, lon: 72.83695, dwellSec: 2.6 },
      { name: 'Dadar (WR)', lat: 19.01844, lon: 72.84342, dwellSec: 4.2 },
      { name: 'Matunga Road', lat: 19.02945, lon: 72.84740, dwellSec: 2.5 },
      { name: 'Mahim Junction', lat: 19.04167, lon: 72.84647, dwellSec: 3.0 },
      { name: 'Bandra', lat: 19.05596, lon: 72.84035, dwellSec: 4.5 },
    ],
  },
  {
    id: 'central',
    name: 'Central & Express Line (CSMT — Dadar — Sion)',
    waypoints: [
      [18.94055, 72.83551], // CSMT Terminus
      [18.94254, 72.83530],
      [18.94399, 72.83527],
      [18.94463, 72.83546],
      [18.94557, 72.83610], // Masjid
      [18.94771, 72.83782],
      [18.95022, 72.83829],
      [18.95499, 72.83814],
      [18.95835, 72.83894], // Sandhurst Road
      [18.96051, 72.83952],
      [18.96218, 72.83940],
      [18.96389, 72.83876],
      [18.96531, 72.83754],
      [18.96793, 72.83474],
      [18.96970, 72.83364],
      [18.97092, 72.83313], // Byculla
      [18.97261, 72.83279],
      [18.97542, 72.83270],
      [18.97935, 72.83276],
      [18.98493, 72.83290], // Chinchpokli
      [18.98847, 72.83289],
      [18.99208, 72.83297],
      [18.99502, 72.83301], // Currey Road
      [18.99847, 72.83314],
      [19.00013, 72.83345],
      [19.00563, 72.83525],
      [19.00940, 72.83760], // Parel
      [19.01286, 72.83970],
      [19.01766, 72.84218], // Dadar Central
      [19.02090, 72.84412],
      [19.02760, 72.85050], // Matunga
      [19.03414, 72.85314],
      [19.04102, 72.85948],
      [19.04560, 72.86320], // Sion
    ],
    stations: [
      { name: 'CSMT Terminus', lat: 18.94055, lon: 72.83551, dwellSec: 5.0 },
      { name: 'Masjid', lat: 18.94557, lon: 72.83610, dwellSec: 2.5 },
      { name: 'Sandhurst Road', lat: 18.95835, lon: 72.83894, dwellSec: 2.5 },
      { name: 'Byculla', lat: 18.97092, lon: 72.83313, dwellSec: 3.2 },
      { name: 'Chinchpokli', lat: 18.98493, lon: 72.83290, dwellSec: 2.4 },
      { name: 'Currey Road', lat: 18.99502, lon: 72.83301, dwellSec: 2.4 },
      { name: 'Parel', lat: 19.00940, lon: 72.83760, dwellSec: 2.8 },
      { name: 'Dadar (CR)', lat: 19.01766, lon: 72.84218, dwellSec: 4.5 },
      { name: 'Matunga', lat: 19.02760, lon: 72.85050, dwellSec: 2.6 },
      { name: 'Sion', lat: 19.04560, lon: 72.86320, dwellSec: 4.0 },
    ],
  },
];
