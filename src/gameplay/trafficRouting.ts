import type { GeoRoad } from '../map/MapDataProvider';

export const DRIVABLE_ROAD_CLASSES = new Set([
  'primary',
  'secondary',
  'tertiary',
  'trunk',
  'motorway',
]);

export const ARTERIAL_ROAD_CLASSES = new Set(['motorway', 'trunk', 'primary']);

/** Minimum total polyline length (meters) for regular NPC traffic (blocks median cuts & tiny stubs). */
export const MIN_TRAFFIC_ROAD_LENGTH_M = 48;

/** Minimum total polyline length (meters) for 3-vehicle VIP convoys. */
export const MIN_CONVOY_ROAD_LENGTH_M = 95;

/** Maximum history length of recently traversed road IDs to prevent A->B->A and short cycles. */
export const MAX_RECENT_ROAD_HISTORY = 5;

export interface TrafficRoadTransition {
  road: GeoRoad;
  segIdx: number;
  dir: 1 | -1;
  t: number;
}

export interface AgentPosition {
  x: number;
  z: number;
}

/** Computes total polyline length of a road in meters. */
export function computeRoadLengthM(road: GeoRoad): number {
  const pts = road.points;
  if (pts.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    total += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
  }
  return total;
}

/**
 * Returns true when a road is suitable for continuous vehicle traffic
 * (drivable class and long enough to exclude median U-turn cuts & crosswalk stubs).
 */
export function isDrivableTrafficRoad(
  road: GeoRoad,
  minLengthM = MIN_TRAFFIC_ROAD_LENGTH_M,
): boolean {
  if (road.points.length < 2) return false;
  if (!DRIVABLE_ROAD_CLASSES.has(road.roadClass)) return false;
  return computeRoadLengthM(road) >= minLengthM;
}

/**
 * Checks whether a candidate spawn position keeps healthy clearance from existing vehicles.
 */
export function isClearForSpawn(
  x: number,
  z: number,
  existing: AgentPosition[],
  minClearanceM = 18,
): boolean {
  const minSq = minClearanceM * minClearanceM;
  for (let i = 0; i < existing.length; i++) {
    const dx = existing[i].x - x;
    const dz = existing[i].z - z;
    if (dx * dx + dz * dz < minSq) return false;
  }
  return true;
}

/**
 * Finds the best forward-continuing road from a road endpoint without ever bouncing
 * back onto the current road, recently visited roads, sharp hairpin turns, or short stub segments.
 */
export function findNextTrafficRoad(
  currentRoad: GeoRoad,
  endX: number,
  endZ: number,
  curFx: number,
  curFz: number,
  roads: GeoRoad[],
  recentRoadIds: readonly string[],
  minLengthM = MIN_TRAFFIC_ROAD_LENGTH_M,
  maxGapM = 16,
  minForwardDot = 0.25,
): TrafficRoadTransition | null {
  const recentSet = new Set(recentRoadIds);
  recentSet.add(currentRoad.id);

  let best: TrafficRoadTransition | null = null;
  let bestScore = Infinity;

  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    if (recentSet.has(r.id)) continue;
    if (!isDrivableTrafficRoad(r, minLengthM)) continue;

    const rLen = computeRoadLengthM(r);
    const sameClassBonus = r.roadClass === currentRoad.roadClass ? 4.0 : 0;
    const arterialBonus = ARTERIAL_ROAD_CLASSES.has(r.roadClass) ? 2.0 : 0;
    const lengthBonus = Math.min(4.0, rLen / 120);

    // Check road start -> travel forward (+1)
    const pStart = r.points[0];
    const pStartNext = r.points[1];
    const dStart = Math.hypot(pStart.x - endX, pStart.z - endZ);
    if (dStart < maxGapM) {
      const sLen = Math.hypot(pStartNext.x - pStart.x, pStartNext.z - pStart.z) || 1;
      const dot =
        ((pStartNext.x - pStart.x) / sLen) * curFx +
        ((pStartNext.z - pStart.z) / sLen) * curFz;
      if (dot >= minForwardDot) {
        const score = dStart - dot * 6.5 - sameClassBonus - arterialBonus - lengthBonus;
        if (score < bestScore) {
          bestScore = score;
          best = { road: r, segIdx: 0, dir: 1, t: 0.02 };
        }
      }
    }

    // Check road end -> travel backward (-1)
    const last = r.points.length - 1;
    const pEnd = r.points[last];
    const pEndPrev = r.points[last - 1];
    const dEnd = Math.hypot(pEnd.x - endX, pEnd.z - endZ);
    if (dEnd < maxGapM) {
      const sLen = Math.hypot(pEndPrev.x - pEnd.x, pEndPrev.z - pEnd.z) || 1;
      const dot =
        ((pEndPrev.x - pEnd.x) / sLen) * curFx +
        ((pEndPrev.z - pEnd.z) / sLen) * curFz;
      if (dot >= minForwardDot) {
        const score = dEnd - dot * 6.5 - sameClassBonus - arterialBonus - lengthBonus;
        if (score < bestScore) {
          bestScore = score;
          best = { road: r, segIdx: last - 1, dir: -1, t: 0.98 };
        }
      }
    }
  }

  return best;
}

/** Records a road ID into a bounded sliding history (most recent at the end). */
export function pushRecentRoadId(
  history: readonly string[],
  roadId: string,
  maxItems = MAX_RECENT_ROAD_HISTORY,
): string[] {
  const next = history.filter((id) => id !== roadId);
  next.push(roadId);
  if (next.length > maxItems) {
    return next.slice(next.length - maxItems);
  }
  return next;
}

export type StuckDecision = 'ok' | 'recycle';

/**
 * Prevents vehicles from sitting permanently jammed or looping in place against static props,
 * sideways cars, or dead ends. Vehicles legitimately waiting at closed rail gates or directly
 * yielding to the player are exempt.
 */
export function evaluateStuckDecision(
  stuckTimerSec: number,
  isWaitingAtGate: boolean,
  isYieldingToPlayer: boolean,
  maxStuckSec = 4.2,
): StuckDecision {
  if (isWaitingAtGate || isYieldingToPlayer) return 'ok';
  return stuckTimerSec >= maxStuckSec ? 'recycle' : 'ok';
}
