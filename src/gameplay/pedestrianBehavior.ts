import { ROAD_STYLES } from '../config/mapConfig';

export type HumanBehaviorAction =
  | 'walk'
  | 'pause_look'
  | 'phone_call'
  | 'hail_taxi'
  | 'cross_street'
  | 'wait_signal'
  | 'hurry_dodge'
  | 'horn_react'
  | 'chat_companion'
  | 'browse_stall'
  | 'crowd_watch'
  | 'film_phone'
  | 'street_fight';

export type HornReactionKind = 'step_aside' | 'wave_back' | 'glare_talk' | 'hurry_step';

export type FightRole = 'fighter_a' | 'fighter_b';

export type FightMove =
  | 'stance'
  | 'jab_left'
  | 'hook_right'
  | 'shove'
  | 'guard'
  | 'recoil';

export interface FightPose {
  move: FightMove;
  leftArmX: number;
  leftArmZ: number;
  rightArmX: number;
  rightArmZ: number;
  torsoLeanX: number;
  torsoTwistY: number;
  headRecoilX: number;
  headTurnY: number;
  leftLegX: number;
  rightLegX: number;
  bodyBobY: number;
  lungeZ: number;
  /** True during the narrow peak moment when a punch/shove connects. */
  isStrikePeak: boolean;
}

export interface FootpathBand {
  /** Whether the road has a raised paved footpath ribbon built by RoadGenerator. */
  hasRaisedFootpath: boolean;
  /** Distance from road centerline to inner kerb edge (meters). */
  innerM: number;
  /** Distance from road centerline to outer edge of footpath (meters). */
  outerM: number;
  /** Exact centerline offset matching RoadGenerator's footpath mesh (meters). */
  centerM: number;
}

/**
 * Returns the exact lateral offset band (in meters from road centerline) for a road class's
 * raised footpath ("phut path"), matching RoadGenerator.ts geometry 1:1 so pedestrians never
 * drift onto active asphalt traffic lanes.
 */
export function computeFootpathBand(roadClass: string): FootpathBand {
  const style = ROAD_STYLES[roadClass] ?? ROAD_STYLES.minor;
  const halfW = style.widthM * 0.5;

  if (roadClass === 'path') {
    return {
      hasRaisedFootpath: false,
      innerM: 0,
      outerM: Math.max(0.6, halfW - 0.15),
      centerM: 0,
    };
  }

  if (
    roadClass === 'primary' ||
    roadClass === 'secondary' ||
    roadClass === 'tertiary' ||
    roadClass === 'minor'
  ) {
    // Matches RoadGenerator.ts:
    //   const fpHalf = styleKey === 'minor' ? 0.56 : 1.02;
    //   const fpOffset = halfW + 0.28 + fpHalf;
    const fpHalf = roadClass === 'minor' ? 0.56 : 1.02;
    const centerM = halfW + 0.28 + fpHalf;
    return {
      hasRaisedFootpath: true,
      innerM: centerM - fpHalf + 0.18,
      outerM: centerM + fpHalf - 0.18,
      centerM,
    };
  }

  // Motorway, trunk highways, service, track: no pedestrian footpaths along active highway lanes
  const shoulderCenter = halfW + (roadClass === 'motorway' || roadClass === 'trunk' ? 1.85 : 0.85);
  return {
    hasRaisedFootpath: false,
    innerM: shoulderCenter - 0.25,
    outerM: shoulderCenter + 0.45,
    centerM: shoulderCenter,
  };
}

/**
 * Returns true only for ground-level city streets with raised footpaths.
 * Excludes highways (motorway, trunk) and all elevated bridges/flyovers.
 */
export function isPedestrianAllowedRoad(road: {
  roadClass: string;
  isBridge?: boolean;
}): boolean {
  if (road.isBridge) return false;
  if (road.roadClass === 'motorway' || road.roadClass === 'trunk') return false;
  return computeFootpathBand(road.roadClass).hasRaisedFootpath;
}

/**
 * Checks whether a world point sits inside the carriageway (plus safety margin)
 * of any ground-level motorway or trunk highway segment.
 */
export function isPointOnHighwayCarriageway(
  x: number,
  z: number,
  roads: ReadonlyArray<{
    roadClass: string;
    isBridge?: boolean;
    points: ReadonlyArray<{ x: number; z: number }>;
  }>,
  marginM = 1.6,
): boolean {
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    if (r.isBridge) continue;
    if (r.roadClass !== 'motorway' && r.roadClass !== 'trunk') continue;
    const style = ROAD_STYLES[r.roadClass] ?? ROAD_STYLES.trunk;
    const maxD = style.widthM * 0.5 + marginM;
    const maxDSq = maxD * maxD;
    const pts = r.points;
    for (let j = 0; j < pts.length - 1; j++) {
      const a = pts[j];
      const b = pts[j + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const lenSq = dx * dx + dz * dz;
      let t = 0;
      if (lenSq > 0.0001) {
        t = ((x - a.x) * dx + (z - a.z) * dz) / lenSq;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
      }
      const px = a.x + dx * t;
      const pz = a.z + dz * t;
      const ddx = x - px;
      const ddz = z - pz;
      if (ddx * ddx + ddz * ddz <= maxDSq) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Checks whether a footpath point `(x, z)` belonging to `ownerRoad` overlaps the asphalt
 * carriageway (plus margin) of ANY other ground-level drivable road — preventing pedestrians
 * from spawning or walking inside divided avenue medians (like Marine Drive) or highway lanes.
 */
export function isPointOnAnyOtherCarriageway(
  x: number,
  z: number,
  ownerRoad: { points: ReadonlyArray<{ x: number; z: number }> },
  roads: ReadonlyArray<{
    roadClass: string;
    isBridge?: boolean;
    points: ReadonlyArray<{ x: number; z: number }>;
  }>,
  marginM = 1.15,
): boolean {
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    if (r === ownerRoad || r.isBridge) continue;
    if (
      r.roadClass !== 'motorway' &&
      r.roadClass !== 'trunk' &&
      r.roadClass !== 'primary' &&
      r.roadClass !== 'secondary' &&
      r.roadClass !== 'tertiary'
    ) {
      continue;
    }
    const style = ROAD_STYLES[r.roadClass] ?? ROAD_STYLES.primary;
    const maxD = style.widthM * 0.5 + marginM;
    const maxDSq = maxD * maxD;
    const pts = r.points;
    for (let j = 0; j < pts.length - 1; j++) {
      const a = pts[j];
      const b = pts[j + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const lenSq = dx * dx + dz * dz;
      let t = 0;
      if (lenSq > 0.0001) {
        t = ((x - a.x) * dx + (z - a.z) * dz) / lenSq;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
      }
      const px = a.x + dx * t;
      const pz = a.z + dz * t;
      const ddx = x - px;
      const ddz = z - pz;
      if (ddx * ddx + ddz * ddz <= maxDSq) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Convenience helper returning a pedestrian's target lateral distance (meters) from road centerline,
 * deterministically jittered inside the valid raised footpath width.
 */
export function computeFootpathOffsetM(roadClass: string, laneJitter01 = 0.5): number {
  const band = computeFootpathBand(roadClass);
  const t = Math.max(0, Math.min(1, laneJitter01));
  return band.innerM + (band.outerM - band.innerM) * t;
}

/**
 * Computes a pedestrian or animal world position strictly from the undirected road segment
 * (pA -> pB). Never depends on travel direction `dir`, so turning around or reacting to a
 * horn can never teleport an entity across the street onto the opposite footpath.
 */
export function computeFootpathWorldPos(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  t: number,
  sidewalkSign: 1 | -1,
  curbDistM: number,
): { x: number; z: number; sideX: number; sideZ: number; segLen: number; segFx: number; segFz: number } {
  const dx = bx - ax;
  const dz = bz - az;
  const segLen = Math.hypot(dx, dz) || 1;
  const segFx = dx / segLen;
  const segFz = dz / segLen;
  const sideX = -segFz;
  const sideZ = segFx;
  const lat = sidewalkSign * curbDistM;
  return {
    x: ax + dx * t + sideX * lat,
    z: az + dz * t + sideZ * lat,
    sideX,
    sideZ,
    segLen,
    segFx,
    segFz,
  };
}

/**
 * Picks a natural Indian street reaction when a driver blows the horn nearby.
 */
export function pickHornReaction(roll01: number): {
  kind: HornReactionKind;
  durationSec: number;
  shouldTurnToPlayer: boolean;
  speedMult: number;
} {
  const r = Math.max(0, Math.min(0.99999, roll01));
  if (r < 0.34) {
    return { kind: 'step_aside', durationSec: 2.8, shouldTurnToPlayer: true, speedMult: 0.25 };
  }
  if (r < 0.6) {
    return { kind: 'wave_back', durationSec: 2.4, shouldTurnToPlayer: true, speedMult: 0.0 };
  }
  if (r < 0.82) {
    return { kind: 'glare_talk', durationSec: 2.7, shouldTurnToPlayer: true, speedMult: 0.0 };
  }
  return { kind: 'hurry_step', durationSec: 2.5, shouldTurnToPlayer: false, speedMult: 1.45 };
}

/**
 * Evaluates a dynamic two-person street-fight exchange so both fighters alternate punches,
 * shoves, guards, lunges, and recoils instead of waving symmetrically.
 */
export function evaluateFightExchange(phaseRad: number, role: FightRole): FightPose {
  // Normalize into a repeating 8-radian choreographed cycle (~2.5s per full exchange at speed 3.2)
  const period = Math.PI * 4;
  const local =
    ((phaseRad + (role === 'fighter_b' ? period * 0.5 : 0)) % period + period) % period;
  const cyclePos = local / period; // [0, 1)

  // Subtle aggressive bobbing footwork throughout
  const footBob = Math.abs(Math.sin(phaseRad * 1.4)) * 0.045;
  const stanceSwing = Math.sin(phaseRad * 0.8) * 0.14;

  // Fighter attacks in [0.00..0.20) (jab), [0.22..0.44) (hook/shove), then defends [0.50..0.72) (guard/recoil)
  if (cyclePos < 0.18) {
    const u = cyclePos / 0.18;
    const snap = Math.sin(u * Math.PI);
    return {
      move: 'jab_left',
      leftArmX: -1.18 - snap * 0.52,
      leftArmZ: 0.12 - snap * 0.1,
      rightArmX: -1.05 + snap * 0.28,
      rightArmZ: -0.22,
      torsoLeanX: 0.1 + snap * 0.24,
      torsoTwistY: -0.28 + snap * 0.62,
      headRecoilX: -0.06,
      headTurnY: -0.1,
      leftLegX: 0.28 + stanceSwing,
      rightLegX: -0.34 - stanceSwing,
      bodyBobY: footBob,
      lungeZ: snap * 0.18,
      isStrikePeak: u >= 0.42 && u <= 0.62,
    };
  }

  if (cyclePos < 0.36) {
    const u = (cyclePos - 0.18) / 0.18;
    const snap = Math.sin(u * Math.PI);
    return {
      move: 'hook_right',
      leftArmX: -1.0 + snap * 0.2,
      leftArmZ: 0.24,
      rightArmX: -1.12 - snap * 0.68,
      rightArmZ: -0.45 + snap * 0.65,
      torsoLeanX: 0.12 + snap * 0.28,
      torsoTwistY: 0.35 - snap * 0.82,
      headRecoilX: -0.08,
      headTurnY: 0.16,
      leftLegX: 0.32 - stanceSwing,
      rightLegX: -0.36 + stanceSwing,
      bodyBobY: footBob,
      lungeZ: snap * 0.22,
      isStrikePeak: u >= 0.42 && u <= 0.62,
    };
  }

  if (cyclePos < 0.5) {
    const u = (cyclePos - 0.36) / 0.14;
    const push = Math.sin(u * Math.PI);
    return {
      move: 'shove',
      leftArmX: -1.25 - push * 0.38,
      leftArmZ: 0.15,
      rightArmX: -1.25 - push * 0.38,
      rightArmZ: -0.15,
      torsoLeanX: 0.18 + push * 0.22,
      torsoTwistY: 0,
      headRecoilX: -0.04,
      headTurnY: 0,
      leftLegX: 0.3,
      rightLegX: -0.34,
      bodyBobY: footBob * 0.6,
      lungeZ: push * 0.16,
      isStrikePeak: u >= 0.45 && u <= 0.6,
    };
  }

  // Opponent is attacking during [0.50..0.90): react with guard and recoil
  if (cyclePos >= 0.54 && cyclePos < 0.68) {
    const u = (cyclePos - 0.54) / 0.14;
    const hit = Math.sin(u * Math.PI);
    return {
      move: 'recoil',
      leftArmX: -1.45,
      leftArmZ: 0.32,
      rightArmX: -1.35,
      rightArmZ: -0.3,
      torsoLeanX: -0.16 - hit * 0.22,
      torsoTwistY: -0.22 * hit,
      headRecoilX: -0.32 * hit,
      headTurnY: 0.28 * hit,
      leftLegX: 0.16,
      rightLegX: -0.24,
      bodyBobY: footBob * 0.3,
      lungeZ: -hit * 0.19,
      isStrikePeak: false,
    };
  }

  if (cyclePos >= 0.72 && cyclePos < 0.88) {
    const u = (cyclePos - 0.72) / 0.16;
    const hit = Math.sin(u * Math.PI);
    return {
      move: 'guard',
      leftArmX: -1.58 - hit * 0.14,
      leftArmZ: 0.36,
      rightArmX: -1.58 - hit * 0.14,
      rightArmZ: -0.36,
      torsoLeanX: -0.06 - hit * 0.12,
      torsoTwistY: 0.15 * hit,
      headRecoilX: -0.12 * hit,
      headTurnY: -0.14 * hit,
      leftLegX: 0.24 + stanceSwing,
      rightLegX: -0.28 - stanceSwing,
      bodyBobY: footBob,
      lungeZ: -hit * 0.1,
      isStrikePeak: false,
    };
  }

  return {
    move: 'stance',
    leftArmX: -1.25 + Math.sin(phaseRad * 1.1) * 0.14,
    leftArmZ: 0.24,
    rightArmX: -1.32 - Math.cos(phaseRad * 1.1) * 0.14,
    rightArmZ: -0.24,
    torsoLeanX: 0.1,
    torsoTwistY: Math.sin(phaseRad * 0.6) * 0.12,
    headRecoilX: 0.02,
    headTurnY: Math.sin(phaseRad * 0.5) * 0.08,
    leftLegX: 0.24 + stanceSwing,
    rightLegX: -0.28 - stanceSwing,
    bodyBobY: footBob,
    lungeZ: 0,
    isStrikePeak: false,
  };
}

export type BystanderResponse = 'scatter' | 'film_phone' | 'crowd_watch' | 'ignore';

/**
 * Decides how a nearby pedestrian responds to an active roadside street fight and oncoming player vehicle.
 */
export function evaluateBystanderResponse(
  distToFightM: number,
  distToPlayerM: number,
  playerSpeedMs: number,
  seed01: number,
): BystanderResponse {
  if (distToPlayerM < 9.5 && Math.abs(playerSpeedMs) > 4.2) {
    return 'scatter';
  }
  if (distToFightM <= 11.5) {
    return seed01 < 0.36 ? 'film_phone' : 'crowd_watch';
  }
  return 'ignore';
}

/**
 * Picks a natural Indian street pedestrian routine when transitioning out of normal walking.
 */
export function pickIdleHumanAction(
  roll01: number,
  allowCrossStreet: boolean,
  isNearRoadWithFootpath: boolean,
): { action: HumanBehaviorAction; durationSec: number } {
  if (roll01 < 0.2) {
    return { action: 'pause_look', durationSec: 2.2 + roll01 * 8 };
  }
  if (roll01 < 0.38) {
    return { action: 'phone_call', durationSec: 3.4 + (roll01 - 0.2) * 14 };
  }
  if (roll01 < 0.56) {
    return { action: 'chat_companion', durationSec: 3.8 + (roll01 - 0.38) * 16 };
  }
  if (roll01 < 0.72 && isNearRoadWithFootpath) {
    return { action: 'browse_stall', durationSec: 3.5 + (roll01 - 0.56) * 16 };
  }
  if (roll01 < 0.84 && allowCrossStreet) {
    return { action: 'cross_street', durationSec: 3.8 };
  }
  return { action: 'walk', durationSec: 5.5 + roll01 * 5.0 };
}

/**
 * Returns whether a vehicle distance + speed or horn should break up a street fight.
 */
export function shouldBreakUpFight(
  distToPlayerM: number,
  playerSpeedMs: number,
  hornActive: boolean,
): boolean {
  if (hornActive && distToPlayerM < 18) return true;
  return distToPlayerM < 6.8 && Math.abs(playerSpeedMs) > 3.2;
}
