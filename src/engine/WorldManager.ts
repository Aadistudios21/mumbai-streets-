import * as THREE from 'three';
import {
  MAP_TILE_ZOOM,
  MUMBAI_RAIL_CORRIDORS,
  PHASE1_INITIAL_TILES,
  ROAD_STYLES,
  type TileCoord,
} from '../config/mapConfig';
import {
  buildBuildingsGroup,
  BuildingMaterialLibrary,
  extractBuildingColliders,
  sanitizeBuildingsAgainstCorridors,
  type BuildingCollider,
} from '../map/BuildingGenerator';
import {
  buildOsmBridgeProfile,
  computeBridgeEndpointConnectivity,
  getOsmBridgeYBase,
  isBlockedByBridgeStructure,
  isBlockedByGroundRail,
  isBlockedByProps,
  sampleOsmBridgeElevation,
  type BridgeElevationSample,
  type CrossingZone2D,
  type GroundRoadClearanceSeg2D,
  type OsmBridgeProfile,
  type PropCollider,
  type RailSegment2D,
} from '../map/bridgeLogic';
import { latLonToLocal, latLonToTile, localToLatLon, tileToBounds } from '../map/CoordinateSystem';
import { buildEnvironmentGroup, EnvironmentMaterialLibrary } from '../map/EnvironmentGenerator';
import {
  MapDataProvider,
  type GeoLabelPoint,
  type GeoPolygonFeature,
  type GeoRoad,
  type ParsedTileData,
} from '../map/MapDataProvider';
import { buildMumbaiHeroLandmarks, type MumbaiHeroLandmarks } from '../map/MumbaiLandmarksGenerator';
import { buildDharaviDistrict, type DharaviDistrictHandle } from '../map/DharaviDistrictGenerator';
import { buildRoadsGroup, RoadMaterialLibrary } from '../map/RoadGenerator';
import { buildTileStreetPropsGroup, StreetPropsMaterialLibrary } from '../map/StreetPropsGenerator';
import { TerrainProvider } from '../map/TerrainProvider';
import { CacheService } from '../services/CacheService';
import { MapTileService } from '../services/MapTileService';

export interface WorldLoadSummary {
  status: 'idle' | 'loading' | 'ready' | 'error';
  loadedTileCount: number;
  totalTileCount: number;
  pendingTileCount: number;
  buildingCount: number;
  roadCount: number;
  osmHeightCount: number;
  estimatedHeightCount: number;
  errorMessage: string | null;
}

interface LoadedTileEntry {
  key: string;
  coord: TileCoord;
  group: THREE.Group;
  parsed: ParsedTileData;
  colliders: BuildingCollider[];
  propColliders: PropCollider[];
  bridgeProfiles: OsmBridgeProfile[];
  railSegments: RailSegment2D[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  shadowCasters: THREE.Mesh[];
  facadeTrims: THREE.Mesh[];
  shadowsEnabled: boolean;
  trimsVisible: boolean;
}

function pointInRing(x: number, z: number, ring: Array<{ x: number; z: number }>): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x;
    const zi = ring[i].z;
    const xj = ring[j].x;
    const zj = ring[j].z;
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function hitsPolygonRadius(
  x: number,
  z: number,
  radius: number,
  ring: Array<{ x: number; z: number }>,
): boolean {
  if (pointInRing(x, z, ring)) return true;
  const rSq = radius * radius;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const vx = b.x - a.x;
    const vz = b.z - a.z;
    const lenSq = vx * vx + vz * vz;
    if (lenSq < 1e-6) {
      const dx = x - a.x;
      const dz = z - a.z;
      if (dx * dx + dz * dz < rSq) return true;
      continue;
    }
    const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / lenSq));
    const dx = x - (a.x + vx * t);
    const dz = z - (a.z + vz * t);
    if (dx * dx + dz * dz < rSq) return true;
  }
  return false;
}

export class WorldManager {
  readonly rootGroup = new THREE.Group();
  readonly terrainProvider = new TerrainProvider();

  private readonly tileService = new MapTileService();
  private readonly dataProvider = new MapDataProvider();
  private readonly parsedCache = new CacheService<ParsedTileData>(192);

  private readonly buildingMaterials: BuildingMaterialLibrary;
  private readonly roadMaterials: RoadMaterialLibrary;
  private readonly environmentMaterials = new EnvironmentMaterialLibrary();
  private readonly streetPropsMaterials = new StreetPropsMaterialLibrary();
  private readonly heroLandmarks: MumbaiHeroLandmarks;
  private readonly dharaviDistrict: DharaviDistrictHandle;
  private readonly coreRailSegments: RailSegment2D[] = [];
  private readonly crossingZones: CrossingZone2D[] = [];

  private readonly loadedTiles = new Map<string, LoadedTileEntry>();
  private readonly inflightTileKeys = new Set<string>();

  private lastCenterTileKey = '';
  private currentStreamRadius = 1;
  private cachedSnapshot: {
    roads: GeoRoad[];
    waterPolygons: GeoPolygonFeature[];
    parkPolygons: GeoPolygonFeature[];
    labels: GeoLabelPoint[];
  } | null = null;
  private snapshotVersion = 0;
  private lastContextVersion = -1;
  private lastContextX = Infinity;
  private lastContextZ = Infinity;
  private lastContextResult = { areaName: 'Mumbai', streetName: 'Mumbai Street' };
  private lastLodVersion = -1;
  private lastLodX = Infinity;
  private lastLodZ = Infinity;

  private summary: WorldLoadSummary = {
    status: 'idle',
    loadedTileCount: 0,
    totalTileCount: PHASE1_INITIAL_TILES.length,
    pendingTileCount: 0,
    buildingCount: 0,
    roadCount: 0,
    osmHeightCount: 0,
    estimatedHeightCount: 0,
    errorMessage: null,
  };

  constructor(maxAnisotropy: number) {
    this.rootGroup.name = 'mumbai-gis-world';
    this.buildingMaterials = new BuildingMaterialLibrary(maxAnisotropy);
    this.roadMaterials = new RoadMaterialLibrary(maxAnisotropy);
    this.heroLandmarks = buildMumbaiHeroLandmarks();
    this.dharaviDistrict = buildDharaviDistrict();
    this.rootGroup.add(this.heroLandmarks.group);
    this.rootGroup.add(this.dharaviDistrict.group);

    for (const cfg of MUMBAI_RAIL_CORRIDORS) {
      const pts = cfg.waypoints.map(([lat, lon]) => latLonToLocal(lat, lon));
      const curve = new THREE.CatmullRomCurve3(
        pts.map((p) => new THREE.Vector3(p.x, 0, p.z)),
        false,
        'centripetal',
        0.45,
      );
      const n = 220;
      let prev = curve.getPointAt(0);
      for (let i = 1; i <= n; i++) {
        const curr = curve.getPointAt(i / n);
        this.coreRailSegments.push({
          ax: prev.x,
          az: prev.z,
          bx: curr.x,
          bz: curr.z,
          halfBlockM: 4.9,
        });
        prev = curr;
      }
    }

    const crossingCoords: Array<[number, number]> = [
      [18.9927, 72.8289], // Lower Parel level crossing
      [18.9709, 72.8331], // Byculla level crossing
    ];
    for (const [lat, lon] of crossingCoords) {
      const cp = latLonToLocal(lat, lon);
      this.crossingZones.push({ x: cp.x, z: cp.z, radiusM: 14 });
    }
  }

  setNightEmissive(intensity: number): void {
    this.buildingMaterials.setWindowEmissiveIntensity(intensity);
    this.streetPropsMaterials.setNightMode(intensity);
    this.heroLandmarks.setNightMode(intensity);
    this.dharaviDistrict.setNightMode(intensity);
    this.roadMaterials.setNightMode(intensity);
  }

  setRoadWetness(roughness: number): void {
    this.roadMaterials.setRoadWetness(roughness);
  }

  updateDharavi(
    dt: number,
    playerX: number,
    playerZ: number,
    playerSpeedMs: number,
    onGundaEvent?: (message: string, shouldShake: boolean) => void,
    playerY = 0,
  ): void {
    this.dharaviDistrict.update(dt, playerX, playerZ, playerSpeedMs, onGundaEvent, playerY);
  }

  updateEnvironment(elapsedSec: number): void {
    this.environmentMaterials.updateWaterTime(elapsedSec);
  }

  /**
   * Disables shadow casting on tiles outside the directional shadow frustum (zero visible change)
   * and hides sub-pixel 10cm facade trims beyond 650m to slash GPU triangle throughput.
   */
  updateTileLOD(focusX: number, focusZ: number, shadowRangeM = 175): void {
    const movedSq = (focusX - this.lastLodX) ** 2 + (focusZ - this.lastLodZ) ** 2;
    if (this.lastLodVersion === this.snapshotVersion && movedSq < 400) return;
    this.lastLodVersion = this.snapshotVersion;
    this.lastLodX = focusX;
    this.lastLodZ = focusZ;

    const trimDist = 650;
    for (const entry of this.loadedTiles.values()) {
      const dx = Math.max(entry.minX - focusX, 0, focusX - entry.maxX);
      const dz = Math.max(entry.minZ - focusZ, 0, focusZ - entry.maxZ);
      const dist = Math.hypot(dx, dz);

      const wantShadows = dist <= shadowRangeM;
      if (wantShadows !== entry.shadowsEnabled) {
        entry.shadowsEnabled = wantShadows;
        for (const m of entry.shadowCasters) m.castShadow = wantShadows;
      }

      const wantTrims = dist <= trimDist;
      if (wantTrims !== entry.trimsVisible) {
        entry.trimsVisible = wantTrims;
        for (const m of entry.facadeTrims) m.visible = wantTrims;
      }
    }
  }

  async loadInitialRegion(onProgress?: (summary: WorldLoadSummary) => void): Promise<void> {
    this.summary = {
      ...this.summary,
      status: 'loading',
      errorMessage: null,
    };
    onProgress?.(this.getSummary());

    try {
      await Promise.all(
        PHASE1_INITIAL_TILES.map(async (coord) => {
          await this.loadSingleTile(coord);
          onProgress?.(this.getSummary());
        }),
      );
      this.summary.status = 'ready';
      onProgress?.(this.getSummary());
      // Begin background radius streaming around origin immediately after initial 4 tiles render
      void this.updateStreamingFocus(0, 0, this.currentStreamRadius, onProgress);
    } catch (err) {
      this.summary.status = 'error';
      this.summary.errorMessage =
        err instanceof Error ? err.message : 'Unable to fetch OpenFreeMap Mumbai vector tiles';
      onProgress?.(this.getSummary());
    }
  }

  setStreamRadius(radius: number, focusX: number, focusZ: number, onProgress?: (s: WorldLoadSummary) => void): void {
    this.currentStreamRadius = Math.max(1, Math.min(2, radius));
    this.lastCenterTileKey = '';
    void this.updateStreamingFocus(focusX, focusZ, this.currentStreamRadius, onProgress);
  }

  async updateStreamingFocus(
    focusX: number,
    focusZ: number,
    radius = this.currentStreamRadius,
    onProgress?: (summary: WorldLoadSummary) => void,
  ): Promise<void> {
    const gps = localToLatLon(focusX, focusZ);
    const centerTile = latLonToTile(gps.lat, gps.lon, MAP_TILE_ZOOM);
    const centerKey = `${centerTile.z}/${centerTile.x}/${centerTile.y}:${radius}`;
    if (centerKey === this.lastCenterTileKey) return;
    this.lastCenterTileKey = centerKey;

    void this.terrainProvider.preloadElevationForLatLon(gps.lat, gps.lon);

    const desiredCoords: TileCoord[] = [];
    const desiredKeys = new Set<string>();
    const maxTile = (1 << MAP_TILE_ZOOM) - 1;

    // Spiral order from center outward so immediate player block always renders first
    for (let ring = 0; ring <= radius; ring++) {
      for (let dy = -ring; dy <= ring; dy++) {
        for (let dx = -ring; dx <= ring; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
          const tx = centerTile.x + dx;
          const ty = centerTile.y + dy;
          if (tx < 0 || tx > maxTile || ty < 0 || ty > maxTile) continue;
          const c = { z: MAP_TILE_ZOOM, x: tx, y: ty };
          desiredCoords.push(c);
          desiredKeys.add(MapTileService.tileKey(c));
        }
      }
    }

    // Evict tiles tightly on radius 1 so laptop RAM & draw calls stay bounded at 9 tiles (~7km)
    const evictThreshold = radius >= 2 ? radius + 1 : radius;
    for (const [key, entry] of this.loadedTiles.entries()) {
      const dist = Math.max(
        Math.abs(entry.coord.x - centerTile.x),
        Math.abs(entry.coord.y - centerTile.y),
      );
      if (dist > evictThreshold) {
        this.unloadTile(key);
      }
    }

    const toLoad = desiredCoords.filter((c) => {
      const k = MapTileService.tileKey(c);
      return !this.loadedTiles.has(k) && !this.inflightTileKeys.has(k);
    });

    this.summary.totalTileCount = desiredCoords.length;
    this.summary.pendingTileCount = toLoad.length;
    this.recomputeStats();
    onProgress?.(this.getSummary());

    if (toLoad.length === 0) return;

    // Stream in small concurrent batches so frame times stay butter smooth
    const concurrency = 4;
    for (let i = 0; i < toLoad.length; i += concurrency) {
      const batch = toLoad.slice(i, i + concurrency);
      await Promise.all(
        batch.map(async (coord) => {
          try {
            await this.loadSingleTile(coord);
          } catch {
            // Keep world resilient if an individual peripheral ocean/remote tile fails momentarily
          } finally {
            this.summary.pendingTileCount = Math.max(0, this.summary.pendingTileCount - 1);
            this.recomputeStats();
            onProgress?.(this.getSummary());
          }
        }),
      );
    }
  }

  private async loadSingleTile(coord: TileCoord): Promise<void> {
    const key = MapTileService.tileKey(coord);
    if (this.loadedTiles.has(key) || this.inflightTileKeys.has(key)) return;
    this.inflightTileKeys.add(key);

    try {
      const parsed = await this.parsedCache.getOrLoad(key, async () => {
        const raw = await this.tileService.fetchAndDecodeTile(coord);
        return this.dataProvider.parseVectorTile(coord, raw.tile);
      });

      const roadCleanBuildings = sanitizeBuildingsAgainstCorridors(parsed.buildings, parsed.roads);
      const waterBoxes = parsed.waterPolygons.map((w) => {
        let minX = Infinity;
        let maxX = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;
        for (const p of w.outer) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.z < minZ) minZ = p.z;
          if (p.z > maxZ) maxZ = p.z;
        }
        return { outer: w.outer, holes: w.holes, minX, maxX, minZ, maxZ };
      });
      const cleanBuildings =
        waterBoxes.length === 0
          ? roadCleanBuildings
          : roadCleanBuildings.filter((b) => {
              if (!b.outer || b.outer.length < 3) return true;
              let cx = 0;
              let cz = 0;
              for (const p of b.outer) {
                cx += p.x;
                cz += p.z;
              }
              cx /= b.outer.length;
              cz /= b.outer.length;
              for (const wb of waterBoxes) {
                if (cx < wb.minX || cx > wb.maxX || cz < wb.minZ || cz > wb.maxZ) continue;
                if (pointInRing(cx, cz, wb.outer)) {
                  const inHole = wb.holes.some((h) => pointInRing(cx, cz, h));
                  if (!inHole) return false;
                }
              }
              return true;
            });
      const colliders = extractBuildingColliders(cleanBuildings);
      const geoBounds = tileToBounds(coord.z, coord.x, coord.y);
      const nw = latLonToLocal(geoBounds.north, geoBounds.west);
      const se = latLonToLocal(geoBounds.south, geoBounds.east);
      const tileBounds = {
        minX: Math.min(nw.x, se.x),
        maxX: Math.max(nw.x, se.x),
        minZ: Math.min(nw.z, se.z),
        maxZ: Math.max(nw.z, se.z),
      };

      const tileRailSegments: RailSegment2D[] = [];
      const groundRoadSegs: GroundRoadClearanceSeg2D[] = [];
      for (const r of parsed.roads) {
        if (r.points.length < 2) continue;
        const style = ROAD_STYLES[r.roadClass];
        if (r.roadClass === 'rail' && !r.isBridge) {
          for (let i = 0; i < r.points.length - 1; i++) {
            tileRailSegments.push({
              ax: r.points[i].x,
              az: r.points[i].z,
              bx: r.points[i + 1].x,
              bz: r.points[i + 1].z,
              halfBlockM: 2.8,
            });
          }
        } else if (style?.drivable && !r.isBridge) {
          for (let i = 0; i < r.points.length - 1; i++) {
            groundRoadSegs.push({
              ax: r.points[i].x,
              az: r.points[i].z,
              bx: r.points[i + 1].x,
              bz: r.points[i + 1].z,
              halfW: style.widthM * 0.5 + 0.5,
            });
          }
        }
      }

      // Include nearby Western & Central corridor segments so rendered bridges, fences & physics match 1:1 across tile seams
      const pad = 45;
      const coreNearbyRails: RailSegment2D[] = [];
      for (const seg of this.coreRailSegments) {
        const sMaxX = Math.max(seg.ax, seg.bx);
        const sMinX = Math.min(seg.ax, seg.bx);
        const sMaxZ = Math.max(seg.az, seg.bz);
        const sMinZ = Math.min(seg.az, seg.bz);
        if (
          sMaxX >= tileBounds.minX - pad &&
          sMinX <= tileBounds.maxX + pad &&
          sMaxZ >= tileBounds.minZ - pad &&
          sMinZ <= tileBounds.maxZ + pad
        ) {
          coreNearbyRails.push(seg);
        }
      }
      const nearbyRails: RailSegment2D[] = [...tileRailSegments, ...coreNearbyRails];

      const tileGroup = new THREE.Group();
      tileGroup.name = `tile-${key}`;
      tileGroup.add(
        buildEnvironmentGroup(
          parsed.waterPolygons,
          parsed.parkPolygons,
          this.environmentMaterials,
          parsed.landusePlots,
          parsed.roads,
        ),
      );
      tileGroup.add(
        buildRoadsGroup(parsed.roads, this.roadMaterials, {
          extraRailSegs: coreNearbyRails,
          tileBounds,
        }),
      );
      tileGroup.add(
        buildBuildingsGroup(
          cleanBuildings,
          this.buildingMaterials,
          parsed.roads,
          parsed.landusePlots,
          parsed.parkPolygons,
          parsed.waterPolygons,
        ),
      );
      const streetProps = buildTileStreetPropsGroup(
        parsed.roads,
        parsed.parkPolygons,
        parsed.waterPolygons,
        colliders,
        this.streetPropsMaterials,
        tileBounds,
        this.heroLandmarks.restrictedColliders,
      );
      tileGroup.add(streetProps.group);

      const bridgeConnectivity = computeBridgeEndpointConnectivity(
        parsed.roads,
        tileBounds,
        nearbyRails,
      );
      const bridgeProfiles: OsmBridgeProfile[] = [];
      for (let rIdx = 0; rIdx < parsed.roads.length; rIdx++) {
        const r = parsed.roads[rIdx];
        if (!r.isBridge || r.roadClass === 'rail' || r.roadClass === 'path' || r.roadClass === 'track') {
          continue;
        }
        const style = ROAD_STYLES[r.roadClass] ?? ROAD_STYLES.minor;
        const prof = buildOsmBridgeProfile(
          r.points,
          style.widthM,
          getOsmBridgeYBase(style.yOffset),
          nearbyRails,
          groundRoadSegs,
          bridgeConnectivity.get(rIdx),
        );
        if (prof) bridgeProfiles.push(prof);
      }

      const shadowCasters: THREE.Mesh[] = [];
      const facadeTrims: THREE.Mesh[] = [];
      tileGroup.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          if (obj.castShadow) shadowCasters.push(obj);
          if (obj.name === 'buildings-facade-trims') facadeTrims.push(obj);
        }
      });

      const entry: LoadedTileEntry = {
        key,
        coord,
        group: tileGroup,
        parsed,
        colliders,
        propColliders: streetProps.propColliders,
        bridgeProfiles,
        railSegments: tileRailSegments,
        minX: tileBounds.minX,
        maxX: tileBounds.maxX,
        minZ: tileBounds.minZ,
        maxZ: tileBounds.maxZ,
        shadowCasters,
        facadeTrims,
        shadowsEnabled: true,
        trimsVisible: true,
      };

      this.loadedTiles.set(key, entry);
      this.rootGroup.add(tileGroup);
      this.cachedSnapshot = null;
      this.snapshotVersion++;
      this.recomputeStats();
    } finally {
      this.inflightTileKeys.delete(key);
    }
  }

  private unloadTile(key: string): void {
    const entry = this.loadedTiles.get(key);
    if (!entry) return;
    entry.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh && !(obj instanceof THREE.InstancedMesh)) {
        obj.geometry.dispose();
      }
    });
    this.rootGroup.remove(entry.group);
    this.loadedTiles.delete(key);
    this.cachedSnapshot = null;
    this.snapshotVersion++;
    this.recomputeStats();
  }

  private recomputeStats(): void {
    let buildings = 0;
    let roads = 0;
    let osmH = 0;
    let estH = 0;
    for (const entry of this.loadedTiles.values()) {
      buildings += entry.parsed.buildings.length;
      roads += entry.parsed.roads.length;
      osmH += entry.parsed.stats.osmHeightCount;
      estH += entry.parsed.stats.estimatedHeightCount;
    }
    this.summary.loadedTileCount = this.loadedTiles.size;
    this.summary.buildingCount = buildings;
    this.summary.roadCount = roads;
    this.summary.osmHeightCount = osmH;
    this.summary.estimatedHeightCount = estH;
    if (this.loadedTiles.size > 0 && this.summary.status !== 'error') {
      this.summary.status = 'ready';
    }
  }

  /**
   * Checks exact 2D polygon building collision against real loaded OSM buildings (AABB broad-phase -> polygon exact).
   */
  isBlockedByBuilding(x: number, z: number, radius: number): boolean {
    for (const c of this.heroLandmarks.restrictedColliders) {
      if (
        x + radius > c.minX &&
        x - radius < c.maxX &&
        z + radius > c.minZ &&
        z - radius < c.maxZ
      ) {
        return true;
      }
    }
    for (const c of this.dharaviDistrict.restrictedColliders) {
      if (
        x + radius > c.minX &&
        x - radius < c.maxX &&
        z + radius > c.minZ &&
        z - radius < c.maxZ
      ) {
        return true;
      }
    }
    const gps = localToLatLon(x, z);
    const tile = latLonToTile(gps.lat, gps.lon, MAP_TILE_ZOOM);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const entry = this.loadedTiles.get(`${MAP_TILE_ZOOM}/${tile.x + dx}/${tile.y + dy}`);
        if (!entry) continue;
        for (const c of entry.colliders) {
          if (
            x + radius > c.minX &&
            x - radius < c.maxX &&
            z + radius > c.minZ &&
            z - radius < c.maxZ &&
            (!c.outer || hitsPolygonRadius(x, z, radius, c.outer))
          ) {
            return true;
          }
        }
      }
    }
    return false;
  }

  /**
   * Height-aware exact 3D building polygon check for third-person camera occlusion push-in.
   */
  isPointInsideBuildingVolume(x: number, y: number, z: number, margin = 0.85): boolean {
    const gps = localToLatLon(x, z);
    const tile = latLonToTile(gps.lat, gps.lon, MAP_TILE_ZOOM);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const entry = this.loadedTiles.get(`${MAP_TILE_ZOOM}/${tile.x + dx}/${tile.y + dy}`);
        if (!entry) continue;
        for (const c of entry.colliders) {
          if (
            y < c.heightM + 0.8 &&
            x + margin > c.minX &&
            x - margin < c.maxX &&
            z + margin > c.minZ &&
            z - margin < c.maxZ &&
            (!c.outer || hitsPolygonRadius(x, z, margin, c.outer))
          ) {
            return true;
          }
        }
      }
    }
    return false;
  }

  /**
   * Samples smooth elevated road deck height on ANY real loaded OpenStreetMap bridge or flyover.
   * Pass `preferredY` when tracking an active entity across multi-layer overlapping viaducts.
   */
  sampleBridgeElevation(x: number, z: number, preferredY?: number): BridgeElevationSample {
    const gps = localToLatLon(x, z);
    const tile = latLonToTile(gps.lat, gps.lon, MAP_TILE_ZOOM);
    let best: BridgeElevationSample = { y: 0, slopeRad: 0, onBridge: false, bridgeId: null };
    let bestDiff = Infinity;
    let matchedPreferred = false;
    const wantLayer = preferredY !== undefined && preferredY >= 0.4;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const entry = this.loadedTiles.get(`${MAP_TILE_ZOOM}/${tile.x + dx}/${tile.y + dy}`);
        if (!entry || entry.bridgeProfiles.length === 0) continue;
        const s = sampleOsmBridgeElevation(x, z, entry.bridgeProfiles, 0.85, preferredY);
        if (!s.onBridge) continue;
        if (wantLayer) {
          const diff = Math.abs(s.y - preferredY);
          const within = diff <= 2.4;
          if (within && (!matchedPreferred || diff < bestDiff)) {
            matchedPreferred = true;
            bestDiff = diff;
            best = s;
            continue;
          }
          if (matchedPreferred) continue;
        }
        if (s.y >= best.y) {
          best = s;
        }
      }
    }
    return best;
  }

  /**
   * Solid circular collision check against placed tree trunks, palms, planters, lamps, bus shelters & kiosks.
   */
  isBlockedByProp(x: number, z: number, radius: number, y = 0): boolean {
    if (y >= 2.8) return false;
    const gps = localToLatLon(x, z);
    const tile = latLonToTile(gps.lat, gps.lon, MAP_TILE_ZOOM);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const entry = this.loadedTiles.get(`${MAP_TILE_ZOOM}/${tile.x + dx}/${tile.y + dy}`);
        if (!entry || entry.propColliders.length === 0) continue;
        if (isBlockedByProps(x, z, radius, entry.propColliders)) return true;
      }
    }
    return false;
  }

  /**
   * Physical solid collision check against bridge piers, closed approach ramp embankment walls, and elevated parapets.
   */
  isBlockedByBridgeStructure(
    x: number,
    z: number,
    prevX: number,
    prevZ: number,
    radius: number,
    y: number,
  ): boolean {
    const gps = localToLatLon(x, z);
    const tile = latLonToTile(gps.lat, gps.lon, MAP_TILE_ZOOM);
    const nearbyProfiles: OsmBridgeProfile[] = [];
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const entry = this.loadedTiles.get(`${MAP_TILE_ZOOM}/${tile.x + dx}/${tile.y + dy}`);
        if (!entry || entry.bridgeProfiles.length === 0) continue;
        for (const p of entry.bridgeProfiles) nearbyProfiles.push(p);
      }
    }
    if (nearbyProfiles.length === 0) return false;
    return isBlockedByBridgeStructure(x, z, prevX, prevZ, radius, y, nearbyProfiles);
  }

  /**
   * Physically blocks ground-level vehicles and pedestrians from entering fenced railway corridors,
   * while allowing smooth crossing over elevated OSM bridges/ROBs and active level crossings.
   */
  isBlockedByGroundRail(x: number, z: number, radius: number, y: number): boolean {
    if (y >= 2.2) return false;
    const br = this.sampleBridgeElevation(x, z, y);
    if (br.onBridge && br.y >= 1.5 && Math.abs(y - br.y) <= 1.85) return false;

    if (
      isBlockedByGroundRail(
        x,
        z,
        radius,
        y,
        this.coreRailSegments,
        this.crossingZones,
        [],
      )
    ) {
      return true;
    }

    const gps = localToLatLon(x, z);
    const tile = latLonToTile(gps.lat, gps.lon, MAP_TILE_ZOOM);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const entry = this.loadedTiles.get(`${MAP_TILE_ZOOM}/${tile.x + dx}/${tile.y + dy}`);
        if (!entry || entry.railSegments.length === 0) continue;
        if (
          isBlockedByGroundRail(
            x,
            z,
            radius,
            y,
            entry.railSegments,
            this.crossingZones,
            [],
          )
        ) {
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Returns true if any live loaded OpenStreetMap ground railway track passes within `radiusM` of `(x, z)`.
   * Used to prevent synthetic station platform slabs from clipping across parallel multi-track yards.
   */
  isOsmRailNear(x: number, z: number, radiusM: number): boolean {
    const gps = localToLatLon(x, z);
    const tile = latLonToTile(gps.lat, gps.lon, MAP_TILE_ZOOM);
    const rSq = radiusM * radiusM;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const entry = this.loadedTiles.get(`${MAP_TILE_ZOOM}/${tile.x + dx}/${tile.y + dy}`);
        if (!entry || entry.railSegments.length === 0) continue;
        for (const seg of entry.railSegments) {
          const minX = Math.min(seg.ax, seg.bx) - radiusM;
          const maxX = Math.max(seg.ax, seg.bx) + radiusM;
          const minZ = Math.min(seg.az, seg.bz) - radiusM;
          const maxZ = Math.max(seg.az, seg.bz) + radiusM;
          if (x < minX || x > maxX || z < minZ || z > maxZ) continue;
          const vx = seg.bx - seg.ax;
          const vz = seg.bz - seg.az;
          const lenSq = vx * vx + vz * vz;
          const t =
            lenSq < 1e-6
              ? 0
              : Math.max(0, Math.min(1, ((x - seg.ax) * vx + (z - seg.az) * vz) / lenSq));
          const px = x - (seg.ax + vx * t);
          const pz = z - (seg.az + vz * t);
          if (px * px + pz * pz <= rSq) return true;
        }
      }
    }
    return false;
  }

  /**
   * Returns true if any live loaded OpenStreetMap ground-level drivable road (including its
   * kerb and footpath zone on arterial/street classes) lies within `radiusM` of `(x, z)`.
   * Used to prevent railway station platforms from ever encroaching onto live traffic lanes.
   */
  isDrivableRoadNear(x: number, z: number, radiusM = 0, skipService = false): boolean {
    const gps = localToLatLon(x, z);
    const tile = latLonToTile(gps.lat, gps.lon, MAP_TILE_ZOOM);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const entry = this.loadedTiles.get(`${MAP_TILE_ZOOM}/${tile.x + dx}/${tile.y + dy}`);
        if (!entry) continue;
        for (const r of entry.parsed.roads) {
          if (r.isBridge) continue;
          if (r.roadClass === 'rail' || r.roadClass === 'path' || r.roadClass === 'track') {
            continue;
          }
          if (skipService && r.roadClass === 'service') {
            continue;
          }
          const style = ROAD_STYLES[r.roadClass] ?? ROAD_STYLES.minor;
          const hasWideFootpath =
            r.roadClass === 'primary' ||
            r.roadClass === 'secondary' ||
            r.roadClass === 'tertiary' ||
            r.roadClass === 'trunk';
          const clearance = style.widthM * 0.5 + (hasWideFootpath ? 1.85 : 0.65) + radiusM;
          const cSq = clearance * clearance;
          for (let i = 0; i < r.points.length - 1; i++) {
            const a = r.points[i];
            const b = r.points[i + 1];
            const minX = Math.min(a.x, b.x) - clearance;
            const maxX = Math.max(a.x, b.x) + clearance;
            const minZ = Math.min(a.z, b.z) - clearance;
            const maxZ = Math.max(a.z, b.z) + clearance;
            if (x < minX || x > maxX || z < minZ || z > maxZ) continue;
            const vx = b.x - a.x;
            const vz = b.z - a.z;
            const lenSq = vx * vx + vz * vz;
            const t =
              lenSq < 1e-6
                ? 0
                : Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / lenSq));
            const px = x - (a.x + vx * t);
            const pz = z - (a.z + vz * t);
            if (px * px + pz * pz <= cSq) return true;
          }
        }
      }
    }
    return false;
  }

  /**
   * Unified real-world obstacle check for vehicles, pedestrians, and police pursuit SUVs:
   * checks OSM buildings, solid trees/props, water bodies, fenced ground rail corridors,
   * concrete bridge piers, closed ramp embankment walls, and elevated parapet guardrails.
   */
  isSolidObstacleAt(
    x: number,
    z: number,
    radius: number,
    y = 0,
    prevX = x,
    prevZ = z,
  ): boolean {
    if (
      y < 2.2 &&
      this.isWaterAt(x, z) &&
      !(this.sampleBridgeElevation(x, z, y).onBridge && Math.abs(y - this.sampleBridgeElevation(x, z, y).y) <= 1.85)
    ) {
      return true;
    }
    if (this.isBlockedByBuilding(x, z, radius)) return true;
    if (this.isBlockedByProp(x, z, radius, y)) return true;
    if (this.isBlockedByGroundRail(x, z, radius, y)) return true;
    if (this.isBlockedByBridgeStructure(x, z, prevX, prevZ, radius, y)) return true;
    return false;
  }

  /**
   * Checks whether (x, z) falls inside a real loaded OSM ocean/water polygon (not bridged over road).
   */
  isWaterAt(x: number, z: number): boolean {
    const gps = localToLatLon(x, z);
    const tile = latLonToTile(gps.lat, gps.lon, MAP_TILE_ZOOM);
    const entry = this.loadedTiles.get(`${MAP_TILE_ZOOM}/${tile.x}/${tile.y}`);
    if (!entry) return false;
    for (const w of entry.parsed.waterPolygons) {
      if (pointInRing(x, z, w.outer)) {
        const inHole = w.holes.some((h) => pointInRing(x, z, h));
        if (!inHole) return true;
      }
    }
    return false;
  }

  /**
   * Returns real loaded roads, water polygons, parks, and labels for road-aware traffic & Minimap rendering.
   */
  getLoadedSnapshot(): {
    roads: GeoRoad[];
    waterPolygons: GeoPolygonFeature[];
    parkPolygons: GeoPolygonFeature[];
    labels: GeoLabelPoint[];
  } {
    if (this.cachedSnapshot) return this.cachedSnapshot;
    const roads: GeoRoad[] = [];
    const waterPolygons: GeoPolygonFeature[] = [];
    const parkPolygons: GeoPolygonFeature[] = [];
    const labels: GeoLabelPoint[] = [];

    for (const entry of this.loadedTiles.values()) {
      for (const r of entry.parsed.roads) roads.push(r);
      for (const w of entry.parsed.waterPolygons) waterPolygons.push(w);
      for (const p of entry.parsed.parkPolygons) parkPolygons.push(p);
      for (const l of entry.parsed.labels) labels.push(l);
    }
    this.cachedSnapshot = { roads, waterPolygons, parkPolygons, labels };
    return this.cachedSnapshot;
  }

  /**
   * Finds the closest open, drivable OpenStreetMap road centerline point near (x, z)
   * that is outside building footprints, returning position + road tangent heading.
   */
  findNearestDrivableRoadPoint(
    x: number,
    z: number,
    maxDistM = 160,
    clearanceM = 1.6,
  ): { x: number; z: number; yawRad: number } | null {
    const gps = localToLatLon(x, z);
    const tile = latLonToTile(gps.lat, gps.lon, MAP_TILE_ZOOM);
    let bestScore = maxDistM;
    let best: { x: number; z: number; yawRad: number } | null = null;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const entry = this.loadedTiles.get(`${MAP_TILE_ZOOM}/${tile.x + dx}/${tile.y + dy}`);
        if (!entry) continue;
        for (const r of entry.parsed.roads) {
          if (
            r.roadClass === 'rail' ||
            r.roadClass === 'path' ||
            r.roadClass === 'track'
          ) {
            continue;
          }
          const isService = r.roadClass === 'service';
          const isMinor = r.roadClass === 'minor' || r.roadClass === 'residential';
          const classPenalty = (isService ? 85 : isMinor ? 42 : 0) + (r.isBridge ? 120 : 0);
          const isWide =
            r.roadClass === 'motorway' ||
            r.roadClass === 'trunk' ||
            r.roadClass === 'primary' ||
            r.roadClass === 'secondary';
          for (let i = 0; i < r.points.length - 1; i++) {
            const a = r.points[i];
            const b = r.points[i + 1];
            const vx = b.x - a.x;
            const vz = b.z - a.z;
            const lenSq = vx * vx + vz * vz;
            if (lenSq < 1) continue;
            const len = Math.sqrt(lenSq);
            const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / lenSq));
            const laneOffset = isWide ? 2.4 : 0;
            const lx = (vz / len) * laneOffset;
            const lz = (-vx / len) * laneOffset;
            const px = a.x + vx * t + lx;
            const pz = a.z + vz * t + lz;
            const d = Math.hypot(px - x, pz - z);
            const score = d + classPenalty;
            if (score < bestScore) {
              const checkY = r.isBridge ? this.sampleBridgeElevation(px, pz).y : 0;
              if (!this.isSolidObstacleAt(px, pz, clearanceM, checkY)) {
                bestScore = score;
                best = { x: px, z: pz, yawRad: Math.atan2(vx, vz) };
              }
            }
          }
        }
      }
    }
    return best;
  }

  findNearestContext(x: number, z: number): { areaName: string; streetName: string } {
    if (
      this.lastContextVersion === this.snapshotVersion &&
      Math.hypot(x - this.lastContextX, z - this.lastContextZ) < 16
    ) {
      return this.lastContextResult;
    }

    let bestPlace = 'Mumbai';
    let bestPlaceDist = Infinity;
    let bestStreet = 'Mumbai Street';
    let bestStreetDist = Infinity;

    for (const entry of this.loadedTiles.values()) {
      for (const l of entry.parsed.labels) {
        const dx = l.position.x - x;
        const dz = l.position.z - z;
        const dSq = dx * dx + dz * dz;
        if (l.kind === 'place' && dSq < bestPlaceDist) {
          bestPlaceDist = dSq;
          bestPlace = l.name;
        } else if (l.kind === 'road' && dSq < bestStreetDist) {
          bestStreetDist = dSq;
          bestStreet = l.name;
        }
      }
    }

    this.lastContextVersion = this.snapshotVersion;
    this.lastContextX = x;
    this.lastContextZ = z;
    this.lastContextResult = {
      areaName: bestPlace,
      streetName: bestStreet,
    };
    return this.lastContextResult;
  }

  getSummary(): WorldLoadSummary {
    return { ...this.summary };
  }

  dispose(): void {
    for (const key of Array.from(this.loadedTiles.keys())) {
      this.unloadTile(key);
    }
    this.parsedCache.clear();
    this.heroLandmarks.dispose();
    this.dharaviDistrict.dispose();
    this.buildingMaterials.dispose();
    this.roadMaterials.dispose();
    this.environmentMaterials.dispose();
    this.streetPropsMaterials.dispose();
  }
}
