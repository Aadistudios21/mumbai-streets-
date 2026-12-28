import { ROAD_STYLES } from '../config/mapConfig';
import type { GeoRoad } from '../map/MapDataProvider';

export type SignalColor = 'green' | 'yellow' | 'red';

export interface SignalIntersection {
  id: string;
  x: number;
  z: number;
  /** Normalized unit tangent of Axis A (major road). */
  axisAx: number;
  axisAz: number;
  /** Normalized unit tangent of Axis B (crossing road). */
  axisBx: number;
  axisBz: number;
  /** Half-width of Axis A carriageway (meters). */
  halfWidthA: number;
  /** Half-width of Axis B carriageway (meters). */
  halfWidthB: number;
  /** Staggered clock offset so neighboring junctions wave organically. */
  phaseOffsetSec: number;
}

export interface SignalPhaseState {
  axisA: SignalColor;
  axisB: SignalColor;
  pedestrianWalkA: boolean; // True when pedestrians can safely cross Axis A (cars on A are RED)
  pedestrianWalkB: boolean; // True when pedestrians can safely cross Axis B (cars on B are RED)
}

const SIGNAL_ELIGIBLE_CLASSES = new Set([
  'trunk',
  'primary',
  'secondary',
  'tertiary',
]);

// Total cycle = 34s: A green (13) + yellow (3) + all-red (1) + B green (13) + yellow (3) + all-red (1)
export const SIGNAL_CYCLE_SEC = 34;

export function computeSignalPhase(timeSec: number, phaseOffsetSec = 0): SignalPhaseState {
  const t = (((timeSec + phaseOffsetSec) % SIGNAL_CYCLE_SEC) + SIGNAL_CYCLE_SEC) % SIGNAL_CYCLE_SEC;
  if (t < 13) {
    return { axisA: 'green', axisB: 'red', pedestrianWalkA: false, pedestrianWalkB: true };
  }
  if (t < 16) {
    return { axisA: 'yellow', axisB: 'red', pedestrianWalkA: false, pedestrianWalkB: false };
  }
  if (t < 17) {
    return { axisA: 'red', axisB: 'red', pedestrianWalkA: false, pedestrianWalkB: false };
  }
  if (t < 30) {
    return { axisA: 'red', axisB: 'green', pedestrianWalkA: true, pedestrianWalkB: false };
  }
  if (t < 33) {
    return { axisA: 'red', axisB: 'yellow', pedestrianWalkA: false, pedestrianWalkB: false };
  }
  return { axisA: 'red', axisB: 'red', pedestrianWalkA: false, pedestrianWalkB: false };
}

function classRank(rc: string): number {
  if (rc === 'trunk') return 4;
  if (rc === 'primary') return 3;
  if (rc === 'secondary') return 2;
  if (rc === 'tertiary') return 1;
  return 0;
}

/**
 * Detects genuine arterial street intersections suitable for 3D traffic signals.
 * Requires two distinct road segments meeting/crossing at 35°–145° and deduplicates within minSpacingM.
 */
export function detectSignalIntersections(
  roads: GeoRoad[],
  centerX: number,
  centerZ: number,
  maxRadiusM = 520,
  minSpacingM = 95,
  maxCount = 18,
): SignalIntersection[] {
  interface RoadSeg {
    roadId: string;
    roadClass: string;
    ax: number;
    az: number;
    bx: number;
    bz: number;
    fx: number;
    fz: number;
    halfW: number;
  }

  const segs: RoadSeg[] = [];
  const padRadius = maxRadiusM + 60;
  for (const r of roads) {
    if (r.isBridge || !SIGNAL_ELIGIBLE_CLASSES.has(r.roadClass) || r.points.length < 2) continue;
    const hw = (ROAD_STYLES[r.roadClass]?.widthM ?? 8) * 0.5;
    for (let i = 0; i < r.points.length - 1; i++) {
      const a = r.points[i];
      const b = r.points[i + 1];
      const midX = (a.x + b.x) * 0.5;
      const midZ = (a.z + b.z) * 0.5;
      if (Math.abs(midX - centerX) > padRadius || Math.abs(midZ - centerZ) > padRadius) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 6) continue;
      segs.push({
        roadId: r.id,
        roadClass: r.roadClass,
        ax: a.x,
        az: a.z,
        bx: b.x,
        bz: b.z,
        fx: dx / len,
        fz: dz / len,
        halfW: hw,
      });
    }
  }

  const candidates: Array<SignalIntersection & { score: number; distToCenter: number }> = [];
  const rMaxSq = maxRadiusM * maxRadiusM;
  const cellSize = 80;
  const grid = new Map<string, number[]>();
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const minCx = Math.floor(Math.min(s.ax, s.bx) / cellSize);
    const maxCx = Math.floor(Math.max(s.ax, s.bx) / cellSize);
    const minCz = Math.floor(Math.min(s.az, s.bz) / cellSize);
    const maxCz = Math.floor(Math.max(s.az, s.bz) / cellSize);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const key = `${cx},${cz}`;
        let list = grid.get(key);
        if (!list) {
          list = [];
          grid.set(key, list);
        }
        list.push(i);
      }
    }
  }

  const testedPairs = new Set<string>();
  for (const list of grid.values()) {
    if (list.length < 2) continue;
    for (let a = 0; a < list.length; a++) {
      const i = list[a];
      const s1 = segs[i];
      for (let b = a + 1; b < list.length; b++) {
        const j = list[b];
        if (i === j) continue;
        const pKey = i < j ? `${i}:${j}` : `${j}:${i}`;
        if (testedPairs.has(pKey)) continue;
        testedPairs.add(pKey);

        const s2 = segs[j];
        if (s1.roadId === s2.roadId) continue;

        // Require clear angular separation (35° to 145°) so parallel lanes never spawn signals
        const dot = Math.abs(s1.fx * s2.fx + s1.fz * s2.fz);
        if (dot > 0.82) continue;

        // Check segment-segment intersection or near-meeting endpoint
        const denom = (s1.bx - s1.ax) * (s2.bz - s2.az) - (s1.bz - s1.az) * (s2.bx - s2.ax);
        let ix: number | null = null;
        let iz: number | null = null;

        if (Math.abs(denom) > 1e-4) {
          const t = ((s2.ax - s1.ax) * (s2.bz - s2.az) - (s2.az - s1.az) * (s2.bx - s2.ax)) / denom;
          const u = ((s2.ax - s1.ax) * (s1.bz - s1.az) - (s2.az - s1.az) * (s2.bx - s2.ax)) / denom;
          if (t >= -0.08 && t <= 1.08 && u >= -0.08 && u <= 1.08) {
            ix = s1.ax + (s1.bx - s1.ax) * Math.max(0, Math.min(1, t));
            iz = s1.az + (s1.bz - s1.az) * Math.max(0, Math.min(1, t));
          }
        }

        if (ix === null || iz === null) continue;
        const dSq = (ix - centerX) * (ix - centerX) + (iz - centerZ) * (iz - centerZ);
        if (dSq > rMaxSq) continue;

        const s1First = classRank(s1.roadClass) >= classRank(s2.roadClass);
        const major = s1First ? s1 : s2;
        const minor = s1First ? s2 : s1;
        const hash = Math.abs(Math.round(ix * 7 + iz * 13)) % SIGNAL_CYCLE_SEC;

        candidates.push({
          id: `sig_${Math.round(ix / 5)}_${Math.round(iz / 5)}`,
          x: ix,
          z: iz,
          axisAx: major.fx,
          axisAz: major.fz,
          axisBx: minor.fx,
          axisBz: minor.fz,
          halfWidthA: major.halfW,
          halfWidthB: minor.halfW,
          phaseOffsetSec: hash,
          score: classRank(major.roadClass) * 10 + classRank(minor.roadClass) * 6,
          distToCenter: Math.sqrt(dSq),
        });
      }
    }
  }

  // Prefer higher-class arterial junctions close to the player
  candidates.sort((a, b) => b.score - a.score || a.distToCenter - b.distToCenter);

  const accepted: SignalIntersection[] = [];
  const minSpSq = minSpacingM * minSpacingM;
  for (const c of candidates) {
    if (accepted.length >= maxCount) break;
    let tooClose = false;
    for (const ex of accepted) {
      const dx = ex.x - c.x;
      const dz = ex.z - c.z;
      if (dx * dx + dz * dz < minSpSq) {
        tooClose = true;
        break;
      }
    }
    if (!tooClose) {
      accepted.push({
        id: c.id,
        x: c.x,
        z: c.z,
        axisAx: c.axisAx,
        axisAz: c.axisAz,
        axisBx: c.axisBx,
        axisBz: c.axisBz,
        halfWidthA: c.halfWidthA,
        halfWidthB: c.halfWidthB,
        phaseOffsetSec: c.phaseOffsetSec,
      });
    }
  }

  return accepted;
}

/**
 * Pure traffic-signal braking check for NPC vehicles.
 * Returns true when an approaching vehicle should smoothly brake/hold at the stop line.
 * Vehicles already inside the intersection box never freeze mid-junction.
 */
export function shouldVehicleStopAtSignal(
  vx: number,
  vz: number,
  fx: number,
  fz: number,
  sig: SignalIntersection,
  phase: SignalPhaseState,
): { stop: boolean; stopDistM: number } {
  const dx = sig.x - vx;
  const dz = sig.z - vz;
  const dist = Math.hypot(dx, dz);
  if (dist > 30 || dist < 1) return { stop: false, stopDistM: dist };

  // Must be heading TOWARD the intersection
  const toSigDot = (dx / dist) * fx + (dz / dist) * fz;
  if (toSigDot < 0.72) return { stop: false, stopDistM: dist };

  // Determine which signal axis matches this vehicle's heading
  const alignA = Math.abs(fx * sig.axisAx + fz * sig.axisAz);
  const alignB = Math.abs(fx * sig.axisBx + fz * sig.axisBz);
  const isAxisA = alignA >= alignB;
  const color = isAxisA ? phase.axisA : phase.axisB;
  const stopLineM = (isAxisA ? sig.halfWidthB : sig.halfWidthA) + 4.8;

  // Already past stop line / inside intersection -> clear it safely!
  if (dist < stopLineM - 1.2) return { stop: false, stopDistM: dist };

  if (color === 'red' && dist <= stopLineM + 20) {
    return { stop: true, stopDistM: Math.max(0, dist - stopLineM) };
  }
  if (color === 'yellow' && dist >= stopLineM + 4 && dist <= stopLineM + 20) {
    return { stop: true, stopDistM: Math.max(0, dist - stopLineM) };
  }
  return { stop: false, stopDistM: dist };
}

/**
 * Pure pedestrian crossing rule: returns whether a pedestrian is allowed to step off the
 * footpath to cross a road at the nearest traffic signal (true = WALK / cars stopped on RED).
 */
export function canPedestrianCrossSignal(
  px: number,
  pz: number,
  roadFx: number,
  roadFz: number,
  signals: SignalIntersection[],
  timeSec: number,
): { hasNearbySignal: boolean; canCross: boolean } {
  let nearest: SignalIntersection | null = null;
  let bestD = 32;
  for (const sig of signals) {
    const d = Math.hypot(sig.x - px, sig.z - pz);
    if (d < bestD) {
      bestD = d;
      nearest = sig;
    }
  }
  if (!nearest) {
    return { hasNearbySignal: false, canCross: false };
  }

  const phase = computeSignalPhase(timeSec, nearest.phaseOffsetSec);
  const alignA = Math.abs(roadFx * nearest.axisAx + roadFz * nearest.axisAz);
  const alignB = Math.abs(roadFx * nearest.axisBx + roadFz * nearest.axisBz);
  const canCross = alignA >= alignB ? phase.pedestrianWalkA : phase.pedestrianWalkB;
  return { hasNearbySignal: true, canCross };
}
