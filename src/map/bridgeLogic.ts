import { latLonToLocal } from './CoordinateSystem';

export interface MumbaiBridgeSpec {
  id: string;
  name: string;
  kind: 'rob' | 'flyover';
  centerLat: number;
  centerLon: number;
  /** Compass direction the bridge carriageway runs (degrees clockwise from North; 90 = East-West) */
  headingDeg: number;
  /** Total span length including both approach ramps */
  lengthM: number;
  /** Flat elevated deck height (ROBs >= 7.4m clear 25kV OHE wires) */
  deckHeightM: number;
  /** Width of drivable asphalt carriageway */
  widthM: number;
  /** Length of each smooth cosine approach ramp */
  rampLenM: number;
}

export interface LocalBridgeFrame {
  spec: MumbaiBridgeSpec;
  cx: number;
  cz: number;
  /** Unit forward tangent vector along the bridge deck */
  fx: number;
  fz: number;
  /** Unit lateral right vector across the bridge deck */
  rx: number;
  rz: number;
  halfLen: number;
  halfWidth: number;
}

export interface RailSegment2D {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  /** Half-width exclusion zone from centerline (2.8m for single track, 5.0m for double-track corridor) */
  halfBlockM: number;
}

export interface CrossingZone2D {
  x: number;
  z: number;
  radiusM: number;
}

export interface BridgeElevationSample {
  y: number;
  slopeRad: number;
  /** World-space deck height gradient (dy/dx, dy/dz) for directional vehicle pitch */
  gradX?: number;
  gradZ?: number;
  onBridge: boolean;
  bridgeId: string | null;
}

export interface BridgePier2D {
  x: number;
  z: number;
  radiusM: number;
  topY: number;
}

export interface BridgePortalBent2D {
  /** Center of the crosshead beam spanning left column to right column */
  cx: number;
  cz: number;
  /** Center of the bridge deck above (where bearing pads sit) */
  deckCx?: number;
  deckCz?: number;
  leftX: number;
  leftZ: number;
  rightX: number;
  rightZ: number;
  yawRad: number;
  spanWidthM: number;
  topY: number;
  /** Exact collision radius (m) of each concrete portal leg matching rendered geometry */
  legRadiusM?: number;
}

export interface PropCollider {
  x: number;
  z: number;
  radiusM: number;
}

/**
 * Iconic real-world Mumbai Railway Overbridges (ROBs) & Major Junction Flyovers
 * positioned at real Mumbai GPS coordinates to clear Western/Central rail corridors and dense chowks.
 */
export const MUMBAI_BRIDGES: readonly MumbaiBridgeSpec[] = [
  {
    id: 'dadar_tilak_bridge',
    name: 'Tilak Bridge (Dadar ROB)',
    kind: 'rob',
    centerLat: 19.0196,
    centerLon: 72.8428,
    headingDeg: 108,
    lengthM: 250,
    deckHeightM: 7.8,
    widthM: 12.6,
    rampLenM: 58,
  },
  {
    id: 'princess_street_flyover',
    name: 'Princess Street Flyover',
    kind: 'rob',
    centerLat: 18.9442,
    centerLon: 72.8246,
    headingDeg: 66,
    lengthM: 210,
    deckHeightM: 7.5,
    widthM: 11.4,
    rampLenM: 52,
  },
  {
    id: 'carnac_sandhurst_rob',
    name: 'Carnac · Masjid Bunder ROB',
    kind: 'rob',
    centerLat: 18.9487,
    centerLon: 72.8380,
    headingDeg: 95,
    lengthM: 215,
    deckHeightM: 7.8,
    widthM: 11.2,
    rampLenM: 52,
  },
  {
    id: 'jj_flyover',
    name: 'J.J. Flyover (Crawford — Byculla)',
    kind: 'flyover',
    centerLat: 18.9524,
    centerLon: 72.8336,
    headingDeg: 8,
    lengthM: 320,
    deckHeightM: 7.6,
    widthM: 12.8,
    rampLenM: 64,
  },
  {
    id: 'mahalaxmi_rob',
    name: 'Mahalaxmi Station Bridge (ROB)',
    kind: 'rob',
    centerLat: 18.9838,
    centerLon: 72.8253,
    headingDeg: 96,
    lengthM: 215,
    deckHeightM: 7.6,
    widthM: 11.8,
    rampLenM: 54,
  },
  {
    id: 'elphinstone_prabhadevi_rob',
    name: 'Prabhadevi · Elphinstone ROB',
    kind: 'rob',
    centerLat: 19.0076,
    centerLon: 72.8364,
    headingDeg: 112,
    lengthM: 235,
    deckHeightM: 7.8,
    widthM: 11.6,
    rampLenM: 56,
  },
  {
    id: 'sion_matunga_flyover',
    name: 'Sion — Matunga Junction Flyover',
    kind: 'flyover',
    centerLat: 19.0398,
    centerLon: 72.8615,
    headingDeg: 28,
    lengthM: 240,
    deckHeightM: 7.2,
    widthM: 12.6,
    rampLenM: 56,
  },
  {
    id: 'kemps_corner_flyover',
    name: 'Kemps Corner Junction Flyover',
    kind: 'flyover',
    centerLat: 18.9631,
    centerLon: 72.8055,
    headingDeg: 16,
    lengthM: 195,
    deckHeightM: 6.8,
    widthM: 11.4,
    rampLenM: 48,
  },
];

export function buildLocalBridgeFrames(
  specs: readonly MumbaiBridgeSpec[] = MUMBAI_BRIDGES,
): LocalBridgeFrame[] {
  return specs.map((spec) => {
    const p = latLonToLocal(spec.centerLat, spec.centerLon);
    // Heading deg clockwise from North (-Z in local coords, +X is East)
    const rad = (spec.headingDeg * Math.PI) / 180;
    const fx = Math.sin(rad);
    const fz = -Math.cos(rad);
    const rx = -fz;
    const rz = fx;
    return {
      spec,
      cx: p.x,
      cz: p.z,
      fx,
      fz,
      rx,
      rz,
      halfLen: spec.lengthM * 0.5,
      halfWidth: spec.widthM * 0.5,
    };
  });
}

/**
 * Smooth cosine S-curve elevation profile for a bridge or flyover deck.
 * Returns deck height (m) above ground at `distFromStartM` in `[0, totalLenM]`.
 */
export function computeRampHeight(
  distFromStartM: number,
  totalLenM: number,
  deckHeightM: number,
  rampLenM: number,
): number {
  if (totalLenM <= 0 || deckHeightM <= 0) return 0;
  if (distFromStartM <= 0 || distFromStartM >= totalLenM) return 0;
  const effRamp = Math.min(rampLenM, totalLenM * 0.48);
  if (effRamp <= 0.1) return deckHeightM;
  if (distFromStartM < effRamp) {
    const t = distFromStartM / effRamp;
    return deckHeightM * 0.5 * (1 - Math.cos(Math.PI * t));
  }
  const distFromEnd = totalLenM - distFromStartM;
  if (distFromEnd < effRamp) {
    const t = distFromEnd / effRamp;
    return deckHeightM * 0.5 * (1 - Math.cos(Math.PI * t));
  }
  return deckHeightM;
}

/**
 * Derivative (dy / ds) of the smooth cosine ramp profile, used to tilt cars driving over flyovers.
 */
export function computeRampSlope(
  distFromStartM: number,
  totalLenM: number,
  deckHeightM: number,
  rampLenM: number,
): number {
  if (totalLenM <= 0 || deckHeightM <= 0) return 0;
  if (distFromStartM <= 0 || distFromStartM >= totalLenM) return 0;
  const effRamp = Math.min(rampLenM, totalLenM * 0.48);
  if (effRamp <= 0.1) return 0;
  if (distFromStartM < effRamp) {
    const t = distFromStartM / effRamp;
    return (deckHeightM * 0.5 * Math.PI * Math.sin(Math.PI * t)) / effRamp;
  }
  const distFromEnd = totalLenM - distFromStartM;
  if (distFromEnd < effRamp) {
    const t = distFromEnd / effRamp;
    return -(deckHeightM * 0.5 * Math.PI * Math.sin(Math.PI * t)) / effRamp;
  }
  return 0;
}

/**
 * Samples the highest bridge deck elevation at world `(x, z)` from a list of bridge frames.
 */
export function sampleBridgeDeckElevation(
  x: number,
  z: number,
  frames: readonly LocalBridgeFrame[],
  widthMarginM = 0.85,
): BridgeElevationSample {
  let bestY = 0;
  let bestSlope = 0;
  let bestId: string | null = null;
  let onBridge = false;

  for (const f of frames) {
    const dx = x - f.cx;
    const dz = z - f.cz;
    const along = dx * f.fx + dz * f.fz;
    if (along < -f.halfLen || along > f.halfLen) continue;
    const lat = dx * f.rx + dz * f.rz;
    if (Math.abs(lat) > f.halfWidth + widthMarginM) continue;

    const s = along + f.halfLen;
    const y = computeRampHeight(s, f.spec.lengthM, f.spec.deckHeightM, f.spec.rampLenM);
    if (y >= bestY) {
      bestY = y;
      bestSlope = Math.atan(computeRampSlope(s, f.spec.lengthM, f.spec.deckHeightM, f.spec.rampLenM));
      bestId = f.spec.id;
      onBridge = true;
    }
  }

  return { y: bestY, slopeRad: bestSlope, onBridge, bridgeId: bestId };
}

/** Embankment height threshold below which bridge approach ramps are solid closed concrete wedges down to y = 0. */
export const BRIDGE_SOLID_RAMP_MAX_Y = 4.4;

export interface OsmBridgeProfile {
  points: ReadonlyArray<{ x: number; z: number }>;
  cumLen: number[];
  totalLen: number;
  yProfile: number[];
  halfWidthM: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  piers: BridgePier2D[];
  portalBents: BridgePortalBent2D[];
}

/**
 * Unified road-to-bridge deck base elevation so RoadGenerator visuals and WorldManager physics
 * align seamlessly with ground road surfaces without abrupt vertical steps at ramp mouths.
 */
export function getOsmBridgeYBase(roadYOffset: number): number {
  return Math.max(0.12, roadYOffset + 0.04);
}

export interface GroundRoadClearanceSeg2D {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  halfW: number;
}

export interface TileBounds2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface BridgeEndpointConnectivity {
  startConnected: boolean;
  endConnected: boolean;
  /** Uniform elevated deck height shared across the entire connected bridge chain. */
  forcedDeckHeightM?: number;
}

const NON_VEHICULAR_BRIDGE_CLASSES = new Set(['rail', 'path', 'track', 'ferry', 'footway', 'cycleway', 'steps']);

/**
 * Computes endpoint connectivity across all drivable `isBridge` polylines in a tile
 * (plus tile-boundary cuts from vector tiling) so OSM-split viaducts & flyovers stay
 * continuously elevated without dipping into false ramps in the middle of a bridge.
 */
export function computeBridgeEndpointConnectivity(
  roads: ReadonlyArray<{
    roadClass: string;
    isBridge: boolean;
    points: ReadonlyArray<{ x: number; z: number }>;
  }>,
  tileBounds?: TileBounds2D,
  railSegs: readonly { ax: number; az: number; bx: number; bz: number }[] = [],
): Map<number, BridgeEndpointConnectivity> {
  const result = new Map<number, BridgeEndpointConnectivity>();
  const bridgeIndices: number[] = [];
  const lengths = new Map<number, number>();
  const crossesRailMap = new Map<number, boolean>();
  const touchesBorderMap = new Map<number, boolean>();

  const isOnTileBorder = (p: { x: number; z: number }): boolean => {
    if (!tileBounds) return false;
    const eps = 7.5;
    return (
      Math.abs(p.x - tileBounds.minX) <= eps ||
      Math.abs(p.x - tileBounds.maxX) <= eps ||
      Math.abs(p.z - tileBounds.minZ) <= eps ||
      Math.abs(p.z - tileBounds.maxZ) <= eps
    );
  };

  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    if (!r.isBridge || r.points.length < 2 || NON_VEHICULAR_BRIDGE_CLASSES.has(r.roadClass)) {
      continue;
    }
    bridgeIndices.push(i);
    let len = 0;
    let crossesRail = false;
    for (let k = 0; k < r.points.length - 1; k++) {
      const a = r.points[k];
      const b = r.points[k + 1];
      len += Math.hypot(b.x - a.x, b.z - a.z);
      if (!crossesRail && railSegs.length > 0) {
        const mx = (a.x + b.x) * 0.5;
        const mz = (a.z + b.z) * 0.5;
        for (const rs of railSegs) {
          if (
            pointToSegmentDistSq2D(a.x, a.z, rs.ax, rs.az, rs.bx, rs.bz) < 13.5 * 13.5 ||
            pointToSegmentDistSq2D(mx, mz, rs.ax, rs.az, rs.bx, rs.bz) < 13.5 * 13.5 ||
            pointToSegmentDistSq2D(b.x, b.z, rs.ax, rs.az, rs.bx, rs.bz) < 13.5 * 13.5
          ) {
            crossesRail = true;
            break;
          }
        }
      }
    }
    lengths.set(i, len);
    crossesRailMap.set(i, crossesRail);
    const start = r.points[0];
    const end = r.points[r.points.length - 1];
    const startBorder = isOnTileBorder(start);
    const endBorder = isOnTileBorder(end);
    touchesBorderMap.set(i, startBorder || endBorder);
    result.set(i, {
      startConnected: startBorder,
      endConnected: endBorder,
    });
  }

  if (bridgeIndices.length === 0) return result;

  // Union-Find for connected bridge chains
  const parent = new Map<number, number>();
  for (const idx of bridgeIndices) parent.set(idx, idx);
  const find = (x: number): number => {
    let cur = x;
    while (parent.get(cur) !== cur) {
      cur = parent.get(cur)!;
    }
    let p = x;
    while (parent.get(p) !== cur) {
      const next = parent.get(p)!;
      parent.set(p, cur);
      p = next;
    }
    return cur;
  };
  const union = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };

  const endSnapSq = 3.8 * 3.8;
  const midSnapSq = 3.2 * 3.2;

  const getStartTangent = (pts: ReadonlyArray<{ x: number; z: number }>): { x: number; z: number } => {
    const dx = pts[1].x - pts[0].x;
    const dz = pts[1].z - pts[0].z;
    const len = Math.hypot(dx, dz) || 1;
    return { x: dx / len, z: dz / len };
  };

  const getEndTangent = (pts: ReadonlyArray<{ x: number; z: number }>): { x: number; z: number } => {
    const n = pts.length;
    const dx = pts[n - 1].x - pts[n - 2].x;
    const dz = pts[n - 1].z - pts[n - 2].z;
    const len = Math.hypot(dx, dz) || 1;
    return { x: dx / len, z: dz / len };
  };

  const connectsToRoad = (
    pt: { x: number; z: number },
    tangent: { x: number; z: number },
    otherPts: ReadonlyArray<{ x: number; z: number }>,
  ): boolean => {
    const oStart = otherPts[0];
    const oEnd = otherPts[otherPts.length - 1];
    if ((pt.x - oStart.x) * (pt.x - oStart.x) + (pt.z - oStart.z) * (pt.z - oStart.z) <= endSnapSq) {
      const ot = getStartTangent(otherPts);
      if (Math.abs(tangent.x * ot.x + tangent.z * ot.z) >= 0.45) return true;
    }
    if ((pt.x - oEnd.x) * (pt.x - oEnd.x) + (pt.z - oEnd.z) * (pt.z - oEnd.z) <= endSnapSq) {
      const ot = getEndTangent(otherPts);
      if (Math.abs(tangent.x * ot.x + tangent.z * ot.z) >= 0.45) return true;
    }
    for (let k = 0; k < otherPts.length - 1; k++) {
      const a = otherPts[k];
      const b = otherPts[k + 1];
      if (pointToSegmentDistSq2D(pt.x, pt.z, a.x, a.z, b.x, b.z) <= midSnapSq) {
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const segLen = Math.hypot(dx, dz) || 1;
        const dot = Math.abs(tangent.x * (dx / segLen) + tangent.z * (dz / segLen));
        // Only merge smoothly aligned forks/ramps — never snap perpendicular stubs sideways into a viaduct
        if (dot >= 0.5) return true;
      }
    }
    return false;
  };

  for (let ai = 0; ai < bridgeIndices.length; ai++) {
    const idxA = bridgeIndices[ai];
    const ptsA = roads[idxA].points;
    const startA = ptsA[0];
    const endA = ptsA[ptsA.length - 1];
    const tanStartA = getStartTangent(ptsA);
    const tanEndA = getEndTangent(ptsA);
    const infoA = result.get(idxA)!;

    for (let bi = 0; bi < bridgeIndices.length; bi++) {
      if (ai === bi) continue;
      const idxB = bridgeIndices[bi];
      const ptsB = roads[idxB].points;
      if (connectsToRoad(startA, tanStartA, ptsB)) {
        infoA.startConnected = true;
        union(idxA, idxB);
      }
      if (connectsToRoad(endA, tanEndA, ptsB)) {
        infoA.endConnected = true;
        union(idxA, idxB);
      }
    }
  }

  // Assign a single consistent deck height per connected bridge chain
  const chainLen = new Map<number, number>();
  const chainElevHigh = new Map<number, boolean>();
  for (const idx of bridgeIndices) {
    const root = find(idx);
    chainLen.set(root, (chainLen.get(root) ?? 0) + (lengths.get(idx) ?? 0));
    if (crossesRailMap.get(idx) || touchesBorderMap.get(idx)) {
      chainElevHigh.set(root, true);
    }
  }

  for (const idx of bridgeIndices) {
    const root = find(idx);
    const totalChainLen = chainLen.get(root) ?? 0;
    const info = result.get(idx)!;
    const isHigh = chainElevHigh.get(root) || totalChainLen >= 55 || info.startConnected || info.endConnected;
    info.forcedDeckHeightM = isHigh ? 8.2 : Math.max(4.4, Math.min(7.2, totalChainLen * 0.1));
  }

  return result;
}

/**
 * Shared pure elevation profile & pier layout for any real OpenStreetMap `road.isBridge` polyline
 * so RoadGenerator rendering, WorldManager collisions, TrafficManager, and PlayerController match identically.
 */
export function buildOsmBridgeProfile(
  points: ReadonlyArray<{ x: number; z: number }>,
  widthM: number,
  yBase = 0.16,
  railSegs: readonly { ax: number; az: number; bx: number; bz: number }[] = [],
  groundRoadSegs: readonly GroundRoadClearanceSeg2D[] = [],
  connectivity?: BridgeEndpointConnectivity,
): OsmBridgeProfile | null {
  if (points.length < 2) return null;
  const startConnected = connectivity?.startConnected ?? false;
  const endConnected = connectivity?.endConnected ?? false;
  const isConnected = startConnected || endConnected;

  // Subdivide sparse OSM segments (> 14m) so even 2-point bridges form smooth elevated ramps & decks
  const densePoints: Array<{ x: number; z: number }> = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen > 14) {
      const steps = Math.ceil(segLen / 12);
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        densePoints.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
      }
    } else {
      densePoints.push(b);
    }
  }

  const cumLen = [0];
  let totalLen = 0;
  let minX = densePoints[0].x;
  let maxX = densePoints[0].x;
  let minZ = densePoints[0].z;
  let maxZ = densePoints[0].z;

  for (let i = 1; i < densePoints.length; i++) {
    const p = densePoints[i];
    totalLen += Math.hypot(p.x - densePoints[i - 1].x, p.z - densePoints[i - 1].z);
    cumLen.push(totalLen);
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }

  // Keep even short connector segments (>= 4m) when stitched into a continuous bridge chain
  if (totalLen < (isConnected ? 4 : 24)) return null;

  // Detect exact along-bridge span crossing active railway tracks (must clear 6.45m OHE portal beams!)
  let crossesRail = false;
  let minRailD = Infinity;
  let maxRailD = -Infinity;
  if (railSegs.length > 0) {
    for (let i = 0; i < densePoints.length - 1; i++) {
      const a = densePoints[i];
      const b = densePoints[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      const steps = Math.max(2, Math.ceil(segLen / 6));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const px = a.x + (b.x - a.x) * t;
        const pz = a.z + (b.z - a.z) * t;
        const dHere = cumLen[i] + segLen * t;
        for (const rs of railSegs) {
          if (pointToSegmentDistSq2D(px, pz, rs.ax, rs.az, rs.bx, rs.bz) < 13.5 * 13.5) {
            crossesRail = true;
            if (dHere < minRailD) minRailD = dHere;
            if (dHere > maxRailD) maxRailD = dHere;
            break;
          }
        }
      }
    }
  }

  // ROBs & major flyovers rise cleanly to 8.2m so even the 1.18m thick soffit (7.02m) clears 25kV OHE gantries (6.45m)
  const deckH =
    connectivity?.forcedDeckHeightM ??
    (crossesRail || totalLen >= 55 ? 8.2 : Math.max(4.4, Math.min(7.2, totalLen * 0.1)));
  const rampLen = Math.min(44, totalLen * 0.34);
  const yProfile = cumLen.map((d) => {
    // Both ends stitched to neighboring bridge segments -> continuously flat elevated deck (NO mid-bridge ramp!)
    if (startConnected && endConnected) {
      return yBase + deckH;
    }
    // Start stitched, end reaches ground -> flat elevated deck until smooth final ramp down
    if (startConnected && !endConnected) {
      let endRamp = Math.min(48, Math.max(totalLen * 0.72, Math.min(totalLen, 42)));
      if (crossesRail && Number.isFinite(maxRailD)) {
        endRamp = Math.min(endRamp, Math.max(10, totalLen - (maxRailD + 10)));
      }
      const flatEnd = Math.max(0, totalLen - endRamp);
      if (d <= flatEnd) return yBase + deckH;
      const u = Math.max(0, Math.min(1, (totalLen - d) / Math.max(1, endRamp)));
      return yBase + deckH * 0.5 * (1 - Math.cos(Math.PI * u));
    }
    // Start reaches ground, end stitched -> smooth initial ramp up then flat elevated deck to the seam
    if (!startConnected && endConnected) {
      let startRamp = Math.min(48, Math.max(totalLen * 0.72, Math.min(totalLen, 42)));
      if (crossesRail && Number.isFinite(minRailD)) {
        startRamp = Math.min(startRamp, Math.max(10, minRailD - 10));
      }
      if (d >= startRamp) return yBase + deckH;
      const u = Math.max(0, Math.min(1, d / Math.max(1, startRamp)));
      return yBase + deckH * 0.5 * (1 - Math.cos(Math.PI * u));
    }
    // Standalone bridge with ground ramps on both ends
    if (crossesRail && Number.isFinite(minRailD) && Number.isFinite(maxRailD)) {
      const minRamp = Math.min(totalLen * 0.34, Math.max(12, deckH * 2.1));
      let flatStart = Math.max(minRamp, minRailD - 10);
      let flatEnd = Math.min(totalLen - minRamp, maxRailD + 10);
      if (flatStart > flatEnd) {
        const midRail = (minRailD + maxRailD) * 0.5;
        flatStart = Math.max(minRamp * 0.72, Math.min(midRail - 4, totalLen * 0.5 - 4));
        flatEnd = Math.min(totalLen - minRamp * 0.72, Math.max(midRail + 4, totalLen * 0.5 + 4));
      }
      if (d >= flatStart && d <= flatEnd) return yBase + deckH;
      if (d < flatStart) {
        const u = Math.max(0, Math.min(1, d / Math.max(1, flatStart)));
        return yBase + deckH * 0.5 * (1 - Math.cos(Math.PI * u));
      }
      const u = Math.max(0, Math.min(1, (totalLen - d) / Math.max(1, totalLen - flatEnd)));
      return yBase + deckH * 0.5 * (1 - Math.cos(Math.PI * u));
    }
    return yBase + computeRampHeight(d, totalLen, deckH, rampLen);
  });
  const halfWidthM = widthM * 0.5;
  const pad = halfWidthM + 1.8;

  // Exact rendered shaft/collar radii (matching RoadGenerator.ts addConcreteColumn)
  const CENTER_PIER_RADIUS_M = 1.05;
  const PORTAL_LEG_RADIUS_M = 0.94;

  const isSpotClearOfRoadsAndRails = (
    px: number,
    pz: number,
    colRadius: number,
  ): boolean => {
    for (const rs of railSegs) {
      const cr = 5.4 + colRadius;
      if (pointToSegmentDistSq2D(px, pz, rs.ax, rs.az, rs.bx, rs.bz) < cr * cr) {
        return false;
      }
    }
    for (const gr of groundRoadSegs) {
      // Exact half-width + column radius + slight curb clearance (no inflated gap pushing legs off shoulders)
      const cr = gr.halfW + colRadius + 0.25;
      if (pointToSegmentDistSq2D(px, pz, gr.ax, gr.az, gr.bx, gr.bz) < cr * cr) {
        return false;
      }
    }
    return true;
  };

  const sampleBridgePointAtDist = (
    targetD: number,
  ): { x: number; z: number; nx: number; nz: number; tx: number; tz: number; y: number } => {
    const clamped = Math.max(0, Math.min(totalLen, targetD));
    for (let k = 0; k < densePoints.length - 1; k++) {
      if (clamped <= cumLen[k + 1] || k === densePoints.length - 2) {
        const segL = Math.max(1e-4, cumLen[k + 1] - cumLen[k]);
        const t = Math.max(0, Math.min(1, (clamped - cumLen[k]) / segL));
        const a = densePoints[k];
        const b = densePoints[k + 1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dL = Math.hypot(dx, dz) || 1;
        const tx = dx / dL;
        const tz = dz / dL;
        return {
          x: a.x + dx * t,
          z: a.z + dz * t,
          tx,
          tz,
          nx: -tz,
          nz: tx,
          y: yProfile[k] + (yProfile[k + 1] - yProfile[k]) * t,
        };
      }
    }
    return {
      x: densePoints[0].x,
      z: densePoints[0].z,
      tx: 1,
      tz: 0,
      nx: 0,
      nz: 1,
      y: yProfile[0],
    };
  };

  const tryBuildPortalBentAt = (
    stationD: number,
    fallbackTopY?: number,
  ): BridgePortalBent2D | null => {
    const sp = sampleBridgePointAtDist(stationD);
    if (fallbackTopY === undefined && sp.y < BRIDGE_SOLID_RAMP_MAX_Y - 0.15) return null;
    const minClearLat = halfWidthM + 1.05;
    // Wide search allows straddle portal bents to clear twin avenues like Marine Drive & land on outer shoulders
    const maxClearLat = halfWidthM + 26.0;

    let leftOff = -1;
    for (let off = minClearLat; off <= maxClearLat; off += 0.9) {
      const lx = sp.x - sp.nx * off;
      const lz = sp.z - sp.nz * off;
      if (isSpotClearOfRoadsAndRails(lx, lz, PORTAL_LEG_RADIUS_M)) {
        leftOff = off;
        break;
      }
    }
    if (leftOff < 0) return null;

    let rightOff = -1;
    for (let off = minClearLat; off <= maxClearLat; off += 0.9) {
      const rx = sp.x + sp.nx * off;
      const rz = sp.z + sp.nz * off;
      if (isSpotClearOfRoadsAndRails(rx, rz, PORTAL_LEG_RADIUS_M)) {
        rightOff = off;
        break;
      }
    }
    if (rightOff < 0) return null;

    const lx = sp.x - sp.nx * leftOff;
    const lz = sp.z - sp.nz * leftOff;
    const rx = sp.x + sp.nx * rightOff;
    const rz = sp.z + sp.nz * rightOff;
    const pierTopY = fallbackTopY ?? Math.max(0.8, sp.y - 1.38);
    return {
      cx: (lx + rx) * 0.5,
      cz: (lz + rz) * 0.5,
      deckCx: sp.x,
      deckCz: sp.z,
      leftX: lx,
      leftZ: lz,
      rightX: rx,
      rightZ: rz,
      yawRad: Math.atan2(sp.tx, sp.tz),
      spanWidthM: Math.hypot(rx - lx, rz - lz),
      topY: pierTopY,
      legRadiusM: PORTAL_LEG_RADIUS_M,
    };
  };

  // Compute solid concrete support piers along elevated viaduct sections.
  // Neither center piers nor portal legs may stand inside ANY ground road lane or block ramp exits.
  const piers: BridgePier2D[] = [];
  const portalBents: BridgePortalBent2D[] = [];
  let lastSupportDist = -100;
  const minSupportSpacing = 22;
  const minStartEndMargin = 4.5;

  let firstElevIdx = -1;
  let lastElevIdx = -1;
  for (let i = 0; i < densePoints.length; i++) {
    if (yProfile[i] >= BRIDGE_SOLID_RAMP_MAX_Y + 0.35) {
      if (firstElevIdx < 0) firstElevIdx = i;
      lastElevIdx = i;
    }
  }

  for (let i = 0; i < densePoints.length; i++) {
    const py = yProfile[i];
    if (py < BRIDGE_SOLID_RAMP_MAX_Y + 0.35) continue;
    const d = cumLen[i];
    // Never plant a pillar directly at an open ramp mouth where cars enter/exit
    if (!startConnected && d < minStartEndMargin) continue;
    if (!endConnected && totalLen - d < minStartEndMargin) continue;

    const isTransitionAnchor = i === firstElevIdx || i === lastElevIdx;
    if (!isTransitionAnchor && d - lastSupportDist < minSupportSpacing) continue;
    if (isTransitionAnchor && d - lastSupportDist < 10) continue;

    const pt = densePoints[i];
    const pierTopY = Math.max(0.8, py - 1.38);

    if (isSpotClearOfRoadsAndRails(pt.x, pt.z, CENTER_PIER_RADIUS_M)) {
      piers.push({ x: pt.x, z: pt.z, radiusM: CENTER_PIER_RADIUS_M, topY: pierTopY });
      lastSupportDist = d;
    } else {
      // Straddle portal bent: search independently for clear left & right shoulders,
      // and shift along the bridge slightly if an intersection occupies this exact station.
      let placed: BridgePortalBent2D | null = null;
      for (const shift of [0, -3.5, 3.5, -7.0, 7.0, -11.5, 11.5]) {
        const candD = d + shift;
        if (!startConnected && candD < minStartEndMargin) continue;
        if (!endConnected && totalLen - candD < minStartEndMargin) continue;
        if (candD < 0 || candD > totalLen) continue;
        placed = tryBuildPortalBentAt(candD);
        if (placed) break;
      }
      if (placed) {
        portalBents.push(placed);
        lastSupportDist = d;
      }
    }
  }

  // Guarantee elevated bridges never float with zero pillars: search every elevated station
  // for at least one clear grounded portal bent or center pier.
  if (piers.length === 0 && portalBents.length === 0) {
    let peakIdx = 0;
    let peakY = 0;
    for (let i = 0; i < densePoints.length; i++) {
      if (yProfile[i] > peakY) {
        peakY = yProfile[i];
        peakIdx = i;
      }
    }
    if (peakY >= 2.6) {
      for (let i = 0; i < densePoints.length; i++) {
        if (yProfile[i] < 2.6) continue;
        const d = cumLen[i];
        if (!startConnected && d < 3.0) continue;
        if (!endConnected && totalLen - d < 3.0) continue;
        const placed = tryBuildPortalBentAt(d, Math.max(0.8, yProfile[i] - 1.25));
        if (placed) {
          portalBents.push(placed);
          break;
        }
      }
      if (portalBents.length === 0 && totalLen >= 20) {
        const sp = sampleBridgePointAtDist(cumLen[peakIdx]);
        const lat = halfWidthM + 1.1;
        portalBents.push({
          cx: sp.x,
          cz: sp.z,
          deckCx: sp.x,
          deckCz: sp.z,
          leftX: sp.x - sp.nx * lat,
          leftZ: sp.z - sp.nz * lat,
          rightX: sp.x + sp.nx * lat,
          rightZ: sp.z + sp.nz * lat,
          yawRad: Math.atan2(sp.tx, sp.tz),
          spanWidthM: lat * 2,
          topY: Math.max(0.8, peakY - 1.25),
          legRadiusM: PORTAL_LEG_RADIUS_M,
        });
      }
    }
  }

  return {
    points: densePoints,
    cumLen,
    totalLen,
    yProfile,
    halfWidthM,
    minX: minX - pad,
    maxX: maxX + pad,
    minZ: minZ - pad,
    maxZ: maxZ + pad,
    piers,
    portalBents,
  };
}

/**
 * Samples the real OSM bridge deck elevation & world-space slope gradient at `(x, z)`.
 * When `preferredY` is provided (>= 0.4m) at multi-layer overlapping flyovers, prefers the
 * matching deck layer within `±2.4m` instead of jumping upward onto a taller crossing viaduct.
 */
export function sampleOsmBridgeElevation(
  x: number,
  z: number,
  profiles: readonly OsmBridgeProfile[],
  widthMarginM = 0.85,
  preferredY?: number,
): BridgeElevationSample {
  let bestY = 0;
  let bestGradX = 0;
  let bestGradZ = 0;
  let bestMatchDiff = Infinity;
  let matchedPreferred = false;
  let onBridge = false;
  const wantLayer = preferredY !== undefined && preferredY >= 0.4;

  for (const br of profiles) {
    if (x < br.minX || x > br.maxX || z < br.minZ || z > br.maxZ) continue;
    const hw = br.halfWidthM + widthMarginM;
    const hwSq = hw * hw;

    for (let i = 0; i < br.points.length - 1; i++) {
      const a = br.points[i];
      const b = br.points[i + 1];
      const vx = b.x - a.x;
      const vz = b.z - a.z;
      const lenSq = vx * vx + vz * vz;
      if (lenSq < 1e-4) continue;
      const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / lenSq));
      const dx = x - (a.x + vx * t);
      const dz = z - (a.z + vz * t);
      if (dx * dx + dz * dz <= hwSq) {
        const y0 = br.yProfile[i];
        const y1 = br.yProfile[i + 1];
        const y = y0 + (y1 - y0) * t;
        const segLen = Math.sqrt(lenSq);
        const slope = (y1 - y0) / segLen;
        const gx = (vx / segLen) * slope;
        const gz = (vz / segLen) * slope;

        if (wantLayer) {
          const diff = Math.abs(y - preferredY);
          const withinLayer = diff <= 2.4;
          if (withinLayer && (!matchedPreferred || diff < bestMatchDiff)) {
            matchedPreferred = true;
            bestMatchDiff = diff;
            bestY = y;
            bestGradX = gx;
            bestGradZ = gz;
            onBridge = true;
            continue;
          }
          if (matchedPreferred) continue;
        }

        if (y >= bestY) {
          bestY = y;
          bestGradX = gx;
          bestGradZ = gz;
          onBridge = true;
        }
      }
    }
  }

  return {
    y: bestY,
    slopeRad: Math.atan(Math.hypot(bestGradX, bestGradZ)),
    gradX: bestGradX,
    gradZ: bestGradZ,
    onBridge,
    bridgeId: onBridge ? 'osm_bridge' : null,
  };
}

/**
 * Validates that both left/right steel posts of an overhead highway gantry stand completely clear
 * of adjacent carriageways, divided medians/forks, railway corridors, and bridge ramp footprints.
 */
export function isGantryPlacementClear(
  mx: number,
  mz: number,
  dirX: number,
  dirZ: number,
  spanW: number,
  parentRoadIdx: number,
  otherRoadSegs: readonly { ax: number; az: number; bx: number; bz: number; halfW: number; roadIdx: number }[],
  railSegs: readonly { ax: number; az: number; bx: number; bz: number }[],
  bridgeSegs: readonly { ax: number; az: number; bx: number; bz: number; halfW: number }[],
): boolean {
  const len = Math.hypot(dirX, dirZ);
  if (len < 1e-4) return false;
  const ux = dirX / len;
  const uz = dirZ / len;
  // Lateral normal perpendicular to road tangent
  const nx = -uz;
  const nz = ux;
  const halfSpan = spanW * 0.5;
  const posts = [
    { x: mx - nx * halfSpan, z: mz - nz * halfSpan },
    { x: mx + nx * halfSpan, z: mz + nz * halfSpan },
  ];

  // Check both gantry footings against other roads (divided carriageways, cross streets, forks)
  for (const r of otherRoadSegs) {
    if (r.roadIdx === parentRoadIdx) continue;
    const roadClear = r.halfW + 1.15;
    const roadClearSq = roadClear * roadClear;
    for (const p of posts) {
      if (pointToSegmentDistSq2D(p.x, p.z, r.ax, r.az, r.bx, r.bz) < roadClearSq) {
        return false;
      }
    }
    // Also reject placing a gantry directly across an intersecting cross-street junction
    const rLen = Math.hypot(r.bx - r.ax, r.bz - r.az) || 1;
    const dot = Math.abs(((r.bx - r.ax) / rLen) * ux + ((r.bz - r.az) / rLen) * uz);
    if (dot < 0.72) {
      const midClear = r.halfW + 2.2;
      if (pointToSegmentDistSq2D(mx, mz, r.ax, r.az, r.bx, r.bz) < midClear * midClear) {
        return false;
      }
    }
  }

  for (const rs of railSegs) {
    for (const p of posts) {
      if (pointToSegmentDistSq2D(p.x, p.z, rs.ax, rs.az, rs.bx, rs.bz) < 4.5 * 4.5) {
        return false;
      }
    }
  }

  for (const bs of bridgeSegs) {
    const clear = bs.halfW + 1.8;
    const clearSq = clear * clear;
    for (const p of posts) {
      if (pointToSegmentDistSq2D(p.x, p.z, bs.ax, bs.az, bs.bx, bs.bz) < clearSq) {
        return false;
      }
    }
    if (pointToSegmentDistSq2D(mx, mz, bs.ax, bs.az, bs.bx, bs.bz) < clearSq) {
      return false;
    }
  }

  return true;
}

/**
 * Computes signed vehicle pitch angle (radians) along heading unit vector `(fx, fz)`.
 * Positive pitch = climbing uphill.
 */
export function computeDeckPitchRad(sample: BridgeElevationSample, fx: number, fz: number): number {
  if (!sample.onBridge || (sample.gradX === undefined && sample.gradZ === undefined)) return 0;
  const dyDs = (sample.gradX ?? 0) * fx + (sample.gradZ ?? 0) * fz;
  return Math.max(-0.28, Math.min(0.28, Math.atan(dyDs)));
}

export interface ResolvedSurfaceElevation {
  y: number;
  onDeck: boolean;
  slopeSample: BridgeElevationSample;
}

const FLAT_GROUND_SAMPLE: BridgeElevationSample = {
  y: 0,
  slopeRad: 0,
  gradX: 0,
  gradZ: 0,
  onBridge: false,
  bridgeId: null,
};

/**
 * Resolves whether an entity currently at height `currentY` should stand/drive on ground (`y = 0`)
 * or attach to an overhead bridge deck. Prevents walking or driving *underneath* an elevated
 * flyover span from teleporting upward onto the bridge roof.
 */
export function resolveSurfaceElevation(
  currentY: number,
  sample: BridgeElevationSample,
  deckOffsetM = 0.14,
): ResolvedSurfaceElevation {
  if (!sample.onBridge || sample.y <= 0.02) {
    return { y: 0, onDeck: false, slopeSample: FLAT_GROUND_SAMPLE };
  }
  const deckY = sample.y + deckOffsetM;
  const atLowRampMouth = sample.y <= 1.55;
  // Generous vertical deck-lock tolerance (3.2m) so high-speed driving up steep ramps never drops inside the bridge
  const alreadyNearDeck = currentY >= 0.35 && Math.abs(currentY - deckY) <= 3.2;
  if (atLowRampMouth || alreadyNearDeck) {
    return { y: deckY, onDeck: true, slopeSample: sample };
  }
  return { y: 0, onDeck: false, slopeSample: FLAT_GROUND_SAMPLE };
}

/**
 * Returns `true` when world point `(x, z)` at elevation `y` lies inside ANY *other* bridge deck
 * (`idx !== selfIdx`) within `marginM` of its carriageway edge and within `heightTolM` vertically.
 * Used identically by RoadGenerator (to remove colliding interior parapet dividers & lamp poles)
 * and by physics containment (to let vehicles drive seamlessly across merges, forks & twin decks).
 */
export function isPointOnOtherBridgeDeckAtHeight(
  x: number,
  z: number,
  y: number,
  selfIdx: number,
  profiles: readonly OsmBridgeProfile[],
  marginM = 0.85,
  heightTolM = 2.0,
): boolean {
  for (let i = 0; i < profiles.length; i++) {
    if (i === selfIdx) continue;
    const br = profiles[i];
    if (
      x < br.minX - marginM ||
      x > br.maxX + marginM ||
      z < br.minZ - marginM ||
      z > br.maxZ + marginM
    ) {
      continue;
    }
    const hw = br.halfWidthM + marginM;
    const hwSq = hw * hw;
    for (let k = 0; k < br.points.length - 1; k++) {
      const a = br.points[k];
      const b = br.points[k + 1];
      const vx = b.x - a.x;
      const vz = b.z - a.z;
      const lenSq = vx * vx + vz * vz;
      if (lenSq < 1e-4) continue;
      const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / lenSq));
      const dx = x - (a.x + vx * t);
      const dz = z - (a.z + vz * t);
      if (dx * dx + dz * dz <= hwSq) {
        const deckY = br.yProfile[k] + (br.yProfile[k + 1] - br.yProfile[k]) * t;
        if (Math.abs(deckY - y) <= heightTolM) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * Checks whether a parapet sample point `(x, z)` at elevation `y` moving along tangent `(dirX, dirZ)`
 * lies inside another bridge deck at the same height (`±heightTolM`).
 * Unlike pure radial proximity, this preserves continuous exterior parapets across collinear
 * end-to-end stitched seams while still stripping colliding dividers at Y-forks, T-junctions,
 * angle crossings, and parallel twin carriageways.
 */
export function isParapetEdgeBlockedByOtherBridge(
  x: number,
  z: number,
  y: number,
  dirX: number,
  dirZ: number,
  selfIdx: number,
  profiles: readonly OsmBridgeProfile[],
  marginM = 0.85,
  heightTolM = 2.0,
): boolean {
  for (let i = 0; i < profiles.length; i++) {
    if (i === selfIdx) continue;
    const br = profiles[i];
    if (
      x < br.minX - br.halfWidthM - marginM - 1.5 ||
      x > br.maxX + br.halfWidthM + marginM + 1.5 ||
      z < br.minZ - br.halfWidthM - marginM - 1.5 ||
      z > br.maxZ + br.halfWidthM + marginM + 1.5
    ) {
      continue;
    }
    const hw = br.halfWidthM + marginM;
    const hwSq = hw * hw;
    const segCount = br.points.length - 1;
    for (let k = 0; k < segCount; k++) {
      const a = br.points[k];
      const b = br.points[k + 1];
      const vx = b.x - a.x;
      const vz = b.z - a.z;
      const lenSq = vx * vx + vz * vz;
      if (lenSq < 1e-4) continue;
      const segLen = Math.sqrt(lenSq);
      const rawT = ((x - a.x) * vx + (z - a.z) * vz) / lenSq;
      // Collinearity between this parapet's tangent and the candidate deck segment
      const dot = Math.abs((vx / segLen) * dirX + (vz / segLen) * dirZ);
      const isCollinearContinuation = dot > 0.92;
      // At a straight end-to-end seam, ignore points strictly beyond the neighbor's end cap
      // so the outer left/right parapet stays unbroken across tile/OSM splits.
      const endMargin = isCollinearContinuation ? 0.05 / segLen : 1.0 / segLen;
      if ((k === 0 && rawT < -endMargin) || (k === segCount - 1 && rawT > 1 + endMargin)) {
        continue;
      }
      const t = Math.max(0, Math.min(1, rawT));
      const dx = x - (a.x + vx * t);
      const dz = z - (a.z + vz * t);
      if (dx * dx + dz * dz <= hwSq) {
        const deckY = br.yProfile[k] + (br.yProfile[k + 1] - br.yProfile[k]) * t;
        if (Math.abs(deckY - y) <= heightTolM) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * Physical solid collision check for OSM bridge structures:
 * 1) Blocks ground entities from passing through concrete bridge piers.
 * 2) Blocks ground entities from entering sideways inside solid low approach ramps (deckY in [1.15, BRIDGE_SOLID_RAMP_MAX_Y]),
 *    while still permitting smooth longitudinal driving onto/off the open ramp mouths.
 * 3) Blocks elevated entities from driving sideways off exterior concrete bridge parapet guardrails
 *    while allowing seamless transitions across merged, forked, or overlapping same-height bridge decks.
 */
export function isBlockedByBridgeStructure(
  x: number,
  z: number,
  prevX: number,
  prevZ: number,
  radius: number,
  currentY: number,
  profiles: readonly OsmBridgeProfile[],
): boolean {
  // 1. Concrete support piers & twin-column portal bent legs (exact rendered shaft/collar radii)
  for (const br of profiles) {
    if (x < br.minX - radius - 14 || x > br.maxX + radius + 14 || z < br.minZ - radius - 14 || z > br.maxZ + radius + 14) {
      continue;
    }
    for (const pier of br.piers) {
      if (currentY >= pier.topY - 0.35) continue;
      const dx = x - pier.x;
      const dz = z - pier.z;
      const rSum = pier.radiusM + radius;
      if (dx * dx + dz * dz < rSum * rSum) return true;
    }
    for (const bent of br.portalBents) {
      if (currentY >= bent.topY - 0.35) continue;
      const legR = bent.legRadiusM ?? 0.94;
      const rSum = legR + radius;
      const ldx = x - bent.leftX;
      const ldz = z - bent.leftZ;
      if (ldx * ldx + ldz * ldz < rSum * rSum) return true;
      const rdx = x - bent.rightX;
      const rdz = z - bent.rightZ;
      if (rdx * rdx + rdz * rdz < rSum * rSum) return true;
    }
  }

  // 2. Solid concrete approach ramp wedges & abutment headwalls (prevents passing through hollow ramps)
  if (currentY < BRIDGE_SOLID_RAMP_MAX_Y - 0.15) {
    for (let brIdx = 0; brIdx < profiles.length; brIdx++) {
      const br = profiles[brIdx];
      if (x < br.minX - radius || x > br.maxX + radius || z < br.minZ - radius || z > br.maxZ + radius) {
        continue;
      }
      // Matches RoadGenerator.ts outerWall offset = hw + 0.48
      const wallHalfW = br.halfWidthM + 0.48 + radius;
      const wallHalfWSq = wallHalfW * wallHalfW;

      for (let i = 0; i < br.points.length - 1; i++) {
        const y0 = br.yProfile[i];
        const y1 = br.yProfile[i + 1];
        // Matches RoadGenerator.ts solid ramp run predicate 1:1
        const isSolidSeg = (y0 + y1) * 0.5 < BRIDGE_SOLID_RAMP_MAX_Y;
        if (!isSolidSeg) continue;
        const a = br.points[i];
        const b = br.points[i + 1];
        const vx = b.x - a.x;
        const vz = b.z - a.z;
        const lenSq = vx * vx + vz * vz;
        if (lenSq < 1e-4) continue;
        const t = Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / lenSq));
        const dx = x - (a.x + vx * t);
        const dz = z - (a.z + vz * t);
        if (dx * dx + dz * dz <= wallHalfWSq) {
          const deckY = y0 + (y1 - y0) * t;
          if (deckY >= 0.45 && currentY < deckY - 0.08) {
            // Only allow climbing/descending if previous position was genuinely INSIDE the painted deck carriageway
            // (negative margin prevents grazing the outer concrete wall to slip sideways inside the ramp)
            // OR transitioning from another overlapping ramp deck at the same elevation.
            const prevSample = sampleOsmBridgeElevation(prevX, prevZ, [br], -0.15);
            if (prevSample.onBridge && Math.abs(prevSample.y - currentY) <= 1.6 && prevSample.y <= deckY + 0.85) {
              continue;
            }
            if (
              currentY >= 0.35 &&
              isPointOnOtherBridgeDeckAtHeight(prevX, prevZ, currentY, brIdx, profiles, 0.25, 1.8)
            ) {
              continue;
            }
            return true;
          }
        }
      }
    }
  }

  // 3. Elevated bridge parapet guardrail containment (exact Jersey barrier lower toe = hw - 0.14)
  if (currentY >= 1.55) {
    for (let brIdx = 0; brIdx < profiles.length; brIdx++) {
      const br = profiles[brIdx];
      if (prevX < br.minX || prevX > br.maxX || prevZ < br.minZ || prevZ > br.maxZ) continue;
      let prevOnThisDeck = false;
      let prevDeckY = 0;
      const insideHW = br.halfWidthM + 0.15;
      const insideHWSq = insideHW * insideHW;

      for (let i = 0; i < br.points.length - 1; i++) {
        const a = br.points[i];
        const b = br.points[i + 1];
        const vx = b.x - a.x;
        const vz = b.z - a.z;
        const lenSq = vx * vx + vz * vz;
        if (lenSq < 1e-4) continue;
        const t = Math.max(0, Math.min(1, ((prevX - a.x) * vx + (prevZ - a.z) * vz) / lenSq));
        const dx = prevX - (a.x + vx * t);
        const dz = prevZ - (a.z + vz * t);
        if (dx * dx + dz * dz <= insideHWSq) {
          const dy = br.yProfile[i] + (br.yProfile[i + 1] - br.yProfile[i]) * t;
          if (Math.abs(currentY - dy) < 1.8 && dy >= 1.5) {
            prevOnThisDeck = true;
            prevDeckY = dy;
            break;
          }
        }
      }

      if (!prevOnThisDeck) continue;

      let minLatDistSq = Infinity;
      let nearEnd = false;
      // Exact Jersey barrier inner face (hw - 0.14) minus entity radius
      const safeLimit = Math.max(0.8, br.halfWidthM - 0.14 - radius);
      for (let i = 0; i < br.points.length - 1; i++) {
        const a = br.points[i];
        const b = br.points[i + 1];
        const vx = b.x - a.x;
        const vz = b.z - a.z;
        const lenSq = vx * vx + vz * vz;
        if (lenSq < 1e-4) continue;
        const rawT = ((x - a.x) * vx + (z - a.z) * vz) / lenSq;
        const t = Math.max(0, Math.min(1, rawT));
        const dx = x - (a.x + vx * t);
        const dz = z - (a.z + vz * t);
        const dSq = dx * dx + dz * dz;
        if (dSq < minLatDistSq) {
          minLatDistSq = dSq;
          nearEnd = (i === 0 && rawT <= 0.02) || (i === br.points.length - 2 && rawT >= 0.98);
        }
      }
      if (!nearEnd && prevDeckY >= 1.5 && minLatDistSq > safeLimit * safeLimit) {
        // Allow seamless travel across merged, forked, or twin parallel bridge decks at the same height
        if (isPointOnOtherBridgeDeckAtHeight(x, z, currentY, brIdx, profiles, 0.85, 2.0)) {
          continue;
        }
        return true;
      }
    }
  }

  return false;
}

/**
 * Checks whether a circular collider at `(x, z)` hits any solid tree trunk, palm, planter, pole, kiosk, or shelter.
 */
export function isBlockedByProps(
  x: number,
  z: number,
  radius: number,
  props: readonly PropCollider[],
): boolean {
  for (let i = 0; i < props.length; i++) {
    const p = props[i];
    const rSum = p.radiusM + radius;
    const dx = x - p.x;
    if (dx > rSum || dx < -rSum) continue;
    const dz = z - p.z;
    if (dz > rSum || dz < -rSum) continue;
    if (dx * dx + dz * dz < rSum * rSum) return true;
  }
  return false;
}

export function pointToSegmentDistSq2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) {
    const dx = px - ax;
    const dz = pz - az;
    return dx * dx + dz * dz;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  const dx = px - (ax + vx * t);
  const dz = pz - (az + vz * t);
  return dx * dx + dz * dz;
}

/**
 * Checks whether `(x, z)` sits inside a real level-crossing corridor where vehicles are allowed
 * to cross ground tracks when the gate is open.
 */
export function isPointInCrossingZone(
  x: number,
  z: number,
  crossings: readonly CrossingZone2D[],
): boolean {
  for (const c of crossings) {
    const dx = x - c.x;
    const dz = z - c.z;
    if (dx * dx + dz * dz <= c.radiusM * c.radiusM) return true;
  }
  return false;
}

/**
 * Returns `true` if a ground-level vehicle or pedestrian at `(x, z, y)` is blocked by fenced
 * railway track boundaries. Elevated bridge/ROB travel (`y >= 2.2m` or on a bridge deck) and
 * designated level crossings bypass this block cleanly.
 */
export function isBlockedByGroundRail(
  x: number,
  z: number,
  radius: number,
  y: number,
  railSegments: readonly RailSegment2D[],
  crossings: readonly CrossingZone2D[],
  bridgeFrames: readonly LocalBridgeFrame[],
): boolean {
  if (y >= 2.2) return false;
  if (bridgeFrames.length > 0 && sampleBridgeDeckElevation(x, z, bridgeFrames, 0.5).onBridge) {
    return false;
  }
  if (crossings.length > 0 && isPointInCrossingZone(x, z, crossings)) {
    return false;
  }

  for (const seg of railSegments) {
    const thresh = seg.halfBlockM + radius;
    const minX = Math.min(seg.ax, seg.bx) - thresh;
    const maxX = Math.max(seg.ax, seg.bx) + thresh;
    const minZ = Math.min(seg.az, seg.bz) - thresh;
    const maxZ = Math.max(seg.az, seg.bz) + thresh;
    if (x < minX || x > maxX || z < minZ || z > maxZ) continue;
    if (pointToSegmentDistSq2D(x, z, seg.ax, seg.az, seg.bx, seg.bz) <= thresh * thresh) {
      return true;
    }
  }
  return false;
}

/**
 * Determines which side(s) of a railway segment are true outer boundaries (no parallel neighbor
 * track within `neighborCheckDistM`) so safety fences only wrap the outside perimeter of yards
 * like CSMT & Dadar instead of cutting across adjacent parallel lines.
 */
export function detectExteriorRailSides(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  allRailSegs: readonly { ax: number; az: number; bx: number; bz: number }[],
  neighborCheckDistM = 17.5,
  fenceOffsetM = 3.0,
): { fenceLeft: boolean; fenceRight: boolean } {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz);
  if (len < 2.0) return { fenceLeft: false, fenceRight: false };

  const nx = -dz / len;
  const nz = dx / len;
  const sampleTs = [0.25, 0.5, 0.75];
  const probeSteps = [fenceOffsetM, 6.2, 9.8, 13.5, Math.max(neighborCheckDistM, 15.0)];
  const hitRadSq = 4.8 * 4.8;
  const mx = (ax + bx) * 0.5;
  const mz = (az + bz) * 0.5;

  let leftHasNeighbor = false;
  let rightHasNeighbor = false;

  for (const seg of allRailSegs) {
    // Skip self
    if (
      Math.abs(seg.ax - ax) < 0.25 &&
      Math.abs(seg.az - az) < 0.25 &&
      Math.abs(seg.bx - bx) < 0.25 &&
      Math.abs(seg.bz - bz) < 0.25
    ) {
      continue;
    }
    const maxR = neighborCheckDistM + len * 0.5 + 6;
    if (
      Math.max(seg.ax, seg.bx) < mx - maxR ||
      Math.min(seg.ax, seg.bx) > mx + maxR ||
      Math.max(seg.az, seg.bz) < mz - maxR ||
      Math.min(seg.az, seg.bz) > mz + maxR
    ) {
      continue;
    }

    for (const t of sampleTs) {
      const px = ax + dx * t;
      const pz = az + dz * t;
      for (const d of probeSteps) {
        if (!leftHasNeighbor) {
          const lx = px - nx * d;
          const lz = pz - nz * d;
          if (pointToSegmentDistSq2D(lx, lz, seg.ax, seg.az, seg.bx, seg.bz) <= hitRadSq) {
            leftHasNeighbor = true;
          }
        }
        if (!rightHasNeighbor) {
          const rx = px + nx * d;
          const rz = pz + nz * d;
          if (pointToSegmentDistSq2D(rx, rz, seg.ax, seg.az, seg.bx, seg.bz) <= hitRadSq) {
            rightHasNeighbor = true;
          }
        }
        if (leftHasNeighbor && rightHasNeighbor) break;
      }
      if (leftHasNeighbor && rightHasNeighbor) break;
    }
    if (leftHasNeighbor && rightHasNeighbor) break;
  }

  return { fenceLeft: !leftHasNeighbor, fenceRight: !rightHasNeighbor };
}
