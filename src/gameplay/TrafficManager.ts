import * as THREE from 'three';
import { ROAD_STYLES } from '../config/mapConfig';
import {
  computeDeckPitchRad,
  resolveSurfaceElevation,
  type BridgeElevationSample,
} from '../map/bridgeLogic';
import type { GeoRoad } from '../map/MapDataProvider';
import type { CrossingGateState } from './TrainManager';
import {
  ARTERIAL_ROAD_CLASSES,
  DRIVABLE_ROAD_CLASSES,
  evaluateStuckDecision,
  findNextTrafficRoad,
  isClearForSpawn,
  isDrivableTrafficRoad,
  MIN_CONVOY_ROAD_LENGTH_M,
  MIN_TRAFFIC_ROAD_LENGTH_M,
  pushRecentRoadId,
  type TrafficRoadTransition,
} from './trafficRouting';
import {
  computeFootpathBand,
  computeFootpathOffsetM,
  computeFootpathWorldPos,
  evaluateBystanderResponse,
  evaluateFightExchange,
  isPedestrianAllowedRoad,
  isPointOnAnyOtherCarriageway,
  isPointOnHighwayCarriageway,
  pickHornReaction,
  pickIdleHumanAction,
  shouldBreakUpFight,
  type FightRole,
  type HornReactionKind,
  type HumanBehaviorAction,
} from './pedestrianBehavior';
import { evaluateMeleeHit } from './playerCombat';
import type { StreetVoiceCategory } from './streetVoices';
import {
  canPedestrianCrossSignal,
  computeSignalPhase,
  shouldVehicleStopAtSignal,
  type SignalIntersection,
} from './trafficSignalLogic';
import {
  createPedestrianCharacter,
  createPoliceOfficerCharacter,
  createStreetAnimalModel,
  createVehicleModel,
  VEHICLE_SPECS,
  type BuiltAnimalModel,
  type BuiltPlayerCharacter,
  type BuiltVehicleModel,
  type VehicleKind,
} from './VehicleModels';

type PedestrianAction = HumanBehaviorAction;

type AnimalAction = 'trot' | 'sniff' | 'sit_idle' | 'scamper';

export interface TrafficAgent {
  id: string;
  model: BuiltVehicleModel;
  kind: VehicleKind;
  road: GeoRoad;
  segIdx: number;
  t: number;
  dir: 1 | -1;
  cruiseSpeedMs: number;
  speedMs: number;
  laneOffsetM: number;
  fx: number;
  fz: number;
  x: number;
  z: number;
  braking: boolean;
  isPolicePatrol: boolean;
  isConvoyMember: boolean;
  convoyRole?: 'lead' | 'vip' | 'rear';
  recoilVx: number;
  recoilVz: number;
  spinOffset: number;
  spinVel: number;
  hitCooldown: number;
  wasChasing?: boolean;
  recentRoadIds: string[];
  convoyId?: number;
  stuckTimer: number;
  progressX: number;
  progressZ: number;
  avoidOffsetM: number;
}

interface PedestrianAgent {
  actor: BuiltPlayerCharacter;
  road: GeoRoad;
  segIdx: number;
  t: number;
  dir: 1 | -1;
  baseSpeedMs: number;
  sidewalkSign: 1 | -1;
  curbDistM: number;
  phase: number;
  action: PedestrianAction;
  actionTimer: number;
  x: number;
  z: number;
  facingYaw: number;
  knockTimer: number;
  knockVx: number;
  knockVz: number;
  fightId?: number;
  fightRole?: FightRole;
  watchFightId?: number;
  watchAngle?: number;
  hornReactionKind?: HornReactionKind;
  phoneSeed: number;
}

interface StreetFight {
  id: number;
  road: GeoRoad;
  x: number;
  z: number;
  axisX: number;
  axisZ: number;
  fighterA: PedestrianAgent;
  fighterB: PedestrianAgent;
  phase: number;
  durationSec: number;
  impactCooldown: number;
  brokenUp: boolean;
}

interface PoliceOfficerAgent {
  actor: BuiltPlayerCharacter;
  x: number;
  z: number;
  groundY?: number;
  yaw: number;
  phase: number;
  whistleTimer: number;
  knockTimer: number;
  knockVx: number;
  knockVz: number;
}

interface AnimalAgent {
  model: BuiltAnimalModel;
  road: GeoRoad;
  segIdx: number;
  t: number;
  dir: 1 | -1;
  sidewalkSign: 1 | -1;
  curbDistM: number;
  baseSpeedMs: number;
  phase: number;
  action: AnimalAction;
  actionTimer: number;
  x: number;
  z: number;
  facingYaw: number;
}

export interface HijackResult {
  kind: VehicleKind;
  x: number;
  z: number;
  yawRad: number;
  model: BuiltVehicleModel;
  wasPoliceOrVip: boolean;
}

export interface TrafficCollisionResult {
  collided: boolean;
  impactX: number;
  impactZ: number;
  intensity: number;
  hitPoliceOrVip: boolean;
  nx: number;
  nz: number;
  overlap: number;
}

export interface PedestrianCollisionResult {
  hit: boolean;
  impactX: number;
  impactZ: number;
  intensity: number;
  hitPoliceOfficer: boolean;
  label: string;
}

const DRIVABLE_CLASSES = DRIVABLE_ROAD_CLASSES;
const ARTERIAL_CLASSES = ARTERIAL_ROAD_CLASSES;
const NPC_KINDS: VehicleKind[] = [
  'taxi',
  'auto',
  'van',
  'blue_coupe',
  'bus',
  'taxi',
  'van',
  'red_suv',
  'yellow_suv',
  'bus',
  'truck',
  'police',
];

/**
 * Simulates living Mumbai streets:
 * - Lifelike NPC pedestrians (natural gait sway, chatting pairs, phone calls, hailing taxis, fleeing impacts)
 * - Roaming Indian street dogs & street cats (trotting, sniffing, wagging tails, scampering from cars)
 * - Indian Khaki Traffic Police at intersections + pursuing Mumbai Police Patrol SUVs
 * - Politician VVIP Motorcade Convoys (Escort Police -> Netaji White VIP SUV w/ Tricolor Flag -> Black Security Escort)
 * - GTA-style Carjacking (hijacking moving/parked traffic ejects driver & alerts Police) & Collision Physics
 */
export class TrafficManager {
  readonly rootGroup = new THREE.Group();

  private readonly agents: TrafficAgent[] = [];
  private readonly pedestrians: PedestrianAgent[] = [];
  private readonly policeOfficers: PoliceOfficerAgent[] = [];
  private readonly animals: AnimalAgent[] = [];
  private readonly streetFights: StreetFight[] = [];

  private maxVehicles = 26;
  private maxPedestrians = 48;
  private maxAnimals = 14;
  private maxOfficers = 6;
  private maxStreetFights = 1;
  private fightSpawnCooldown = 14;
  private voiceCheckCooldown = 1.8;
  private hasInitialCrowdSeed = false;
  private fightIdCounter = 1;
  private seedCounter = 1;
  private idCounter = 1;
  private convoySeq = 1;
  private convoyCooldown = 2.5;
  private pulseClock = 0;
  private readonly convoyTransitions = new Map<string, TrafficRoadTransition>();

  // Spatial cache of nearby roads so spawning & clearance never scan all 6,495+ city roads per frame
  private cachedRoadsRef: GeoRoad[] | null = null;
  private cachedRoadsLen = -1;
  private cachedFocusX = Infinity;
  private cachedFocusZ = Infinity;
  private cachedLocalAll: GeoRoad[] = [];
  private cachedLocalFootpath: GeoRoad[] = [];
  private cachedLocalGround: GeoRoad[] = [];
  private cachedLocalDrivable: GeoRoad[] = [];
  private cachedLocalArterial: GeoRoad[] = [];

  constructor() {
    this.rootGroup.name = 'mumbai-road-traffic';
  }

  private nextRand(): number {
    this.seedCounter = (this.seedCounter * 1664525 + 1013904223) >>> 0;
    return this.seedCounter / 4294967296;
  }

  setLimits(maxVehicles: number, maxPedestrians: number): void {
    this.maxVehicles = maxVehicles;
    this.maxPedestrians = maxPedestrians;
    this.maxAnimals = Math.max(6, Math.round(maxPedestrians * 0.34));
    this.maxOfficers = Math.max(3, Math.round(maxVehicles * 0.25));
    // Keep street fights rare & authentic — at most 1 active brawl in the visible area
    this.maxStreetFights = 1;

    while (this.agents.length > this.maxVehicles + 4) {
      const a = this.agents.pop()!;
      this.rootGroup.remove(a.model.group);
    }
    while (this.pedestrians.length > this.maxPedestrians) {
      const p = this.pedestrians.pop()!;
      if (p.fightId !== undefined) continue;
      this.rootGroup.remove(p.actor.group);
    }
    while (this.animals.length > this.maxAnimals) {
      const an = this.animals.pop()!;
      this.rootGroup.remove(an.model.group);
    }
    while (this.policeOfficers.length > this.maxOfficers) {
      const po = this.policeOfficers.pop()!;
      this.rootGroup.remove(po.actor.group);
    }
  }

  private pickRoadInBand(
    roads: GeoRoad[],
    centerX: number,
    centerZ: number,
    minDist: number,
    maxDist: number,
    filterMode: 'drivable' | 'arterial' | 'any_street',
  ): GeoRoad | null {
    const candidates: GeoRoad[] = [];
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      if (r.points.length < 2) continue;
      if (filterMode === 'drivable' && !isDrivableTrafficRoad(r, MIN_TRAFFIC_ROAD_LENGTH_M)) {
        continue;
      }
      if (
        filterMode === 'arterial' &&
        (!ARTERIAL_CLASSES.has(r.roadClass) || !isDrivableTrafficRoad(r, MIN_CONVOY_ROAD_LENGTH_M))
      ) {
        continue;
      }
      if (filterMode === 'any_street' && (r.roadClass === 'rail' || r.isBridge)) continue;

      const mid = r.points[Math.floor(r.points.length / 2)];
      const d = Math.hypot(mid.x - centerX, mid.z - centerZ);
      if (d >= minDist && d <= maxDist) {
        candidates.push(r);
      }
    }
    if (candidates.length === 0) return null;
    const idx = Math.floor(this.nextRand() * candidates.length);
    return candidates[idx];
  }

  private spawnPoliticianConvoy(roads: GeoRoad[], focusX: number, focusZ: number): void {
    const hasConvoy = this.agents.some((a) => a.isConvoyMember);
    if (hasConvoy) return;

    const road =
      this.pickRoadInBand(roads, focusX, focusZ, 65, 360, 'arterial') ??
      this.pickRoadInBand(roads, focusX, focusZ, 65, 360, 'drivable');
    if (!road || !isDrivableTrafficRoad(road, MIN_CONVOY_ROAD_LENGTH_M)) return;

    const p0 = road.points[0];
    const p1 = road.points[1];
    const segLen = Math.hypot(p1.x - p0.x, p1.z - p0.z);
    if (segLen < 26) return;

    const fx = (p1.x - p0.x) / segLen;
    const fz = (p1.z - p0.z) / segLen;
    const leftX = fz;
    const leftZ = -fx;
    const leadX = p0.x + fx * Math.min(segLen * 0.85, 22) + leftX * 2.35;
    const leadZ = p0.z + fz * Math.min(segLen * 0.85, 22) + leftZ * 2.35;
    if (!isClearForSpawn(leadX, leadZ, this.agents, 22)) return;

    const convoyId = this.convoySeq++;
    // Clear stale hints from prior convoys so the map stays tiny
    if (this.convoyTransitions.size > 40) this.convoyTransitions.clear();

    // Convoy: Lead Police Escort -> Netaji VIP White SUV -> Rear Black Security Escort
    const convoySpecs: Array<{
      kind: VehicleKind;
      role: 'lead' | 'vip' | 'rear';
      tOffset: number;
    }> = [
      { kind: 'police', role: 'lead', tOffset: Math.min(0.85, 21 / segLen) },
      { kind: 'vip_suv', role: 'vip', tOffset: Math.min(0.5, 11 / segLen) },
      { kind: 'vip_escort', role: 'rear', tOffset: 0.04 },
    ];

    for (const item of convoySpecs) {
      const x = p0.x + (p1.x - p0.x) * item.tOffset + leftX * 2.35;
      const z = p0.z + (p1.z - p0.z) * item.tOffset + leftZ * 2.35;
      const model = createVehicleModel(item.kind);
      model.group.rotation.order = 'YXZ';
      this.rootGroup.add(model.group);
      this.agents.push({
        id: `convoy_${item.role}_${this.idCounter++}`,
        model,
        kind: item.kind,
        road,
        segIdx: 0,
        t: item.tOffset,
        dir: 1,
        cruiseSpeedMs: 14.5,
        speedMs: 13.5,
        laneOffsetM: 2.35,
        fx,
        fz,
        x,
        z,
        braking: false,
        isPolicePatrol: item.role === 'lead',
        isConvoyMember: true,
        convoyRole: item.role,
        convoyId,
        recoilVx: 0,
        recoilVz: 0,
        spinOffset: 0,
        spinVel: 0,
        hitCooldown: 0,
        recentRoadIds: [road.id],
        stuckTimer: 0,
        progressX: x,
        progressZ: z,
        avoidOffsetM: 0,
      });
    }
  }

  /**
   * Finds nearest hijackable moving or paused Mumbai street vehicle within GTA grab range.
   */
  findNearestHijackable(x: number, z: number, maxDistM = 7.4): TrafficAgent | null {
    let best: TrafficAgent | null = null;
    let bestD = maxDistM;
    for (const a of this.agents) {
      const d = Math.hypot(a.x - x, a.z - z);
      if (d < bestD) {
        bestD = d;
        best = a;
      }
    }
    return best;
  }

  /**
   * GTA-style Carjacking: transfers the NPC vehicle's live 3D model to PlayerController
   * and spawns a panicked ejected driver sprinting away onto the footpath.
   */
  hijackAgent(
    agentId: string,
    isBlocked?: (x: number, z: number) => boolean,
  ): HijackResult | null {
    const idx = this.agents.findIndex((a) => a.id === agentId);
    if (idx < 0) return null;
    const a = this.agents[idx];
    this.agents.splice(idx, 1);

    // Detach cleanly from TrafficManager root so PlayerController owns the model
    this.rootGroup.remove(a.model.group);
    const yawRad = Math.atan2(a.fx, a.fz);

    // Spawn panicked ejected driver beside the vehicle door when within pedestrian cap
    if (this.pedestrians.length < this.maxPedestrians + 6) {
      const leftX = a.x - Math.cos(yawRad) * 1.9;
      const leftZ = a.z + Math.sin(yawRad) * 1.9;
      const rightX = a.x + Math.cos(yawRad) * 1.9;
      const rightZ = a.z - Math.sin(yawRad) * 1.9;
      let ejectX = leftX;
      let ejectZ = leftZ;
      if (isBlocked && isBlocked(leftX, leftZ)) {
        if (!isBlocked(rightX, rightZ)) {
          ejectX = rightX;
          ejectZ = rightZ;
        } else {
          ejectX = a.x - a.fx * 2.4;
          ejectZ = a.z - a.fz * 2.4;
        }
      }
      if (!isBlocked || !isBlocked(ejectX, ejectZ)) {
        const driver = createPedestrianCharacter(Math.floor(this.nextRand() * 100));
        driver.group.position.set(ejectX, a.model.group.position.y, ejectZ);
        this.rootGroup.add(driver.group);
        this.pedestrians.push({
          actor: driver,
          road: a.road,
          segIdx: a.segIdx,
          t: a.t,
          dir: a.dir === 1 ? -1 : 1,
          baseSpeedMs: 2.2,
          sidewalkSign: -1,
          curbDistM: computeFootpathOffsetM(a.road.roadClass, 0.5),
          phase: 0,
          action: 'hurry_dodge',
          actionTimer: 4.2,
          x: ejectX,
          z: ejectZ,
          facingYaw: yawRad + Math.PI,
          knockTimer: 0,
          knockVx: 0,
          knockVz: 0,
          phoneSeed: this.nextRand(),
        });
      }
    }

    return {
      kind: a.kind,
      x: a.x,
      z: a.z,
      yawRad,
      model: a.model,
      wasPoliceOrVip: a.isPolicePatrol || a.isConvoyMember || a.kind === 'vip_suv' || a.kind === 'police',
    };
  }

  /**
   * Checks Player Vehicle against all NPC traffic & convoys and applies GTA recoil + spin physics.
   */
  checkAndApplyVehicleCollision(
    px: number,
    pz: number,
    pSpeedMs: number,
    pYawRad: number,
    pRadiusM: number,
    py = 0,
    isBlocked?: (x: number, z: number, r: number, y: number, prevX: number, prevZ: number) => boolean,
  ): TrafficCollisionResult {
    const pFx = Math.sin(pYawRad);
    const pFz = Math.cos(pYawRad);

    for (const a of this.agents) {
      if (Math.abs(py - a.model.group.position.y) > 2.6) continue;
      const aRadius = VEHICLE_SPECS[a.kind].widthM * 0.56;
      const dx = a.x - px;
      const dz = a.z - pz;
      const dist = Math.hypot(dx, dz);
      const minSep = pRadiusM + aRadius + 0.4;

      if (dist < minSep) {
        const nx = dist > 0.05 ? dx / dist : pFx;
        const nz = dist > 0.05 ? dz / dist : pFz;
        const overlap = minSep - dist;
        const impactVel = Math.max(Math.abs(pSpeedMs), Math.abs(pSpeedMs - a.speedMs));

        if (a.hitCooldown <= 0 && impactVel >= 1.5) {
          const intensity = THREE.MathUtils.clamp(impactVel / 14, 0.4, 2.0);
          // Apply physical push-away recoil & spin impulse to struck NPC car (never NaN)
          const push = Math.min(18, 4.5 + impactVel * 0.65);
          a.recoilVx = THREE.MathUtils.clamp(a.recoilVx + (nx * 0.65 + pFx * 0.35) * push, -22, 22);
          a.recoilVz = THREE.MathUtils.clamp(a.recoilVz + (nz * 0.65 + pFz * 0.35) * push, -22, 22);
          a.spinVel = (this.nextRand() > 0.5 ? 1 : -1) * (2.2 + intensity * 2.2);
          a.speedMs *= 0.25;
          a.hitCooldown = 0.55;

          return {
            collided: true,
            impactX: px + nx * (dist * 0.5),
            impactZ: pz + nz * (dist * 0.5),
            intensity,
            hitPoliceOrVip:
              a.isPolicePatrol || a.isConvoyMember || a.kind === 'police' || a.kind === 'vip_suv',
            nx,
            nz,
            overlap,
          };
        }
        // Still push apart gently when touching even on cooldown, without clipping through walls
        const nextAx = a.x + nx * overlap * 0.5;
        const nextAz = a.z + nz * overlap * 0.5;
        if (!isBlocked || !isBlocked(nextAx, nextAz, aRadius, a.model.group.position.y, a.x, a.z)) {
          a.x = nextAx;
          a.z = nextAz;
        }
      }
    }

    return {
      collided: false,
      impactX: 0,
      impactZ: 0,
      intensity: 0,
      hitPoliceOrVip: false,
      nx: 0,
      nz: 0,
      overlap: 0,
    };
  }

  /**
   * Checks Player (driving or sprinting on foot) against live Mumbai NPC pedestrians & Khaki Traffic Police.
   */
  checkAndApplyPedestrianCollision(
    px: number,
    pz: number,
    pSpeedMs: number,
    pYawRad: number,
    pRadiusM: number,
    isDriving: boolean,
    py = 0,
  ): PedestrianCollisionResult {
    const absSpeed = Math.abs(pSpeedMs);
    const pFx = Math.sin(pYawRad);
    const pFz = Math.cos(pYawRad);

    // 1. Check Khaki Indian Traffic Police at junctions
    for (const po of this.policeOfficers) {
      if (po.knockTimer > 0) continue;
      if (Math.abs(py - po.actor.group.position.y) > 2.4) continue;
      const dx = po.x - px;
      const dz = po.z - pz;
      const dist = Math.hypot(dx, dz);
      if (dist < pRadiusM + 0.68 && absSpeed > 1.8) {
        const nx = dist > 0.05 ? dx / dist : pFx;
        const nz = dist > 0.05 ? dz / dist : pFz;
        const push = isDriving ? Math.min(14, 4.5 + absSpeed * 0.55) : 3.2;
        po.knockVx = (nx * 0.7 + pFx * 0.3) * push;
        po.knockVz = (nz * 0.7 + pFz * 0.3) * push;
        po.knockTimer = isDriving ? 3.5 : 0.45;
        return {
          hit: true,
          impactX: po.x,
          impactZ: po.z,
          intensity: isDriving ? THREE.MathUtils.clamp(absSpeed / 12, 0.45, 1.4) : 0.3,
          hitPoliceOfficer: true,
          label: 'TRAFFIC POLICE OFFICER',
        };
      }
    }

    // 2. Check Mumbai street pedestrians
    for (const p of this.pedestrians) {
      if (p.knockTimer > 0) continue;
      if (Math.abs(py - p.actor.group.position.y) > 2.4) continue;
      const dx = p.x - px;
      const dz = p.z - pz;
      const dist = Math.hypot(dx, dz);
      if (dist < pRadiusM + 0.65 && absSpeed > 1.6) {
        const nx = dist > 0.05 ? dx / dist : pFx;
        const nz = dist > 0.05 ? dz / dist : pFz;
        const push = isDriving ? Math.min(15, 4.2 + absSpeed * 0.6) : 3.4;
        p.knockVx = (nx * 0.7 + pFx * 0.3) * push;
        p.knockVz = (nz * 0.7 + pFz * 0.3) * push;
        p.knockTimer = isDriving ? 3.2 : 0.55;
        p.action = 'hurry_dodge';
        p.actionTimer = 4.0;

        // Nearby bystanders panic and dodge away!
        if (isDriving) {
          for (const other of this.pedestrians) {
            if (other !== p && Math.hypot(other.x - p.x, other.z - p.z) < 15) {
              other.action = 'hurry_dodge';
              other.actionTimer = 2.6;
            }
          }
        }

        return {
          hit: true,
          impactX: p.x,
          impactZ: p.z,
          intensity: isDriving ? THREE.MathUtils.clamp(absSpeed / 13, 0.35, 1.3) : 0.25,
          hitPoliceOfficer: false,
          label: 'MUMBAI PEDESTRIAN',
        };
      }
    }

    return {
      hit: false,
      impactX: 0,
      impactZ: 0,
      intensity: 0,
      hitPoliceOfficer: false,
      label: '',
    };
  }

  getTrafficLocations(): Array<{ x: number; z: number; isPolice: boolean; isConvoy: boolean }> {
    return this.agents.map((a) => ({
      x: a.x,
      z: a.z,
      isPolice: a.isPolicePatrol || a.kind === 'police',
      isConvoy: a.isConvoyMember,
    }));
  }

  getActiveStreetFights(): Array<{ x: number; z: number; id: number }> {
    return this.streetFights.map((f) => ({ x: f.x, z: f.z, id: f.id }));
  }

  getNearestPoliceDistance(x: number, z: number): number {
    let best = Infinity;
    for (const a of this.agents) {
      if (a.isPolicePatrol || a.kind === 'police') {
        best = Math.min(best, Math.hypot(a.x - x, a.z - z));
      }
    }
    for (const po of this.policeOfficers) {
      best = Math.min(best, Math.hypot(po.x - x, po.z - z));
    }
    return best;
  }

  private rebindAgentToNearestRoad(a: TrafficAgent, loadedRoads: GeoRoad[]): void {
    let bestD = Infinity;
    let bestRoad: GeoRoad | null = null;
    let bestSeg = 0;
    let bestT = 0;
    let bestDir: 1 | -1 = a.dir;
    for (const r of loadedRoads) {
      if (!isDrivableTrafficRoad(r, MIN_TRAFFIC_ROAD_LENGTH_M)) continue;
      for (let i = 0; i < r.points.length - 1; i++) {
        const p0 = r.points[i];
        const p1 = r.points[i + 1];
        const vx = p1.x - p0.x;
        const vz = p1.z - p0.z;
        const lenSq = vx * vx + vz * vz;
        if (lenSq < 1) continue;
        const t = THREE.MathUtils.clamp(((a.x - p0.x) * vx + (a.z - p0.z) * vz) / lenSq, 0, 1);
        const d = Math.hypot(a.x - (p0.x + vx * t), a.z - (p0.z + vz * t));
        if (d < bestD) {
          bestD = d;
          bestRoad = r;
          bestSeg = i;
          bestT = t;
          const dot = vx * a.fx + vz * a.fz;
          bestDir = dot >= 0 ? 1 : -1;
        }
      }
    }
    if (bestRoad) {
      a.road = bestRoad;
      a.segIdx = bestSeg;
      a.t = bestT;
      a.dir = bestDir;
      a.recentRoadIds = pushRecentRoadId(a.recentRoadIds, bestRoad.id);
      a.stuckTimer = 0;
      a.progressX = a.x;
      a.progressZ = a.z;
      a.avoidOffsetM = 0;
    }
  }

  update(
    dt: number,
    focusX: number,
    focusZ: number,
    loadedRoads: GeoRoad[],
    isNightOrSunset: boolean,
    playerX = focusX,
    playerZ = focusZ,
    playerSpeedMs = 0,
    crossingGates: CrossingGateState[] = [],
    wantedStars = 0,
    onPoliceWhistle?: () => void,
    isBlocked?: (
      x: number,
      z: number,
      radius: number,
      y?: number,
      prevX?: number,
      prevZ?: number,
    ) => boolean,
    sampleElevation?: (x: number, z: number, preferredY?: number) => BridgeElevationSample,
    onFightImpact?: (x: number, y: number, z: number) => void,
    onStreetVoice?: (category: StreetVoiceCategory, distanceM: number) => void,
    trafficSignals: SignalIntersection[] = [],
    signalClockSec = 0,
  ): void {
    const getElevation = (x: number, z: number, preferredY?: number): BridgeElevationSample =>
      sampleElevation
        ? sampleElevation(x, z, preferredY)
        : { y: 0, slopeRad: 0, onBridge: false, bridgeId: null };
    const getRoadY = (
      x: number,
      z: number,
      onRoad?: GeoRoad,
      currentY = 0,
    ): { y: number; sample: BridgeElevationSample } => {
      const groundLift = onRoad ? (ROAD_STYLES[onRoad.roadClass]?.yOffset ?? 0.12) : 0.12;
      const sample = getElevation(x, z, currentY);
      // If a ground-level road passes directly beneath a tall bridge viaduct, stay on ground!
      if (onRoad && !onRoad.isBridge && sample.y >= 2.2) {
        return { y: groundLift, sample: { y: 0, slopeRad: 0, onBridge: false, bridgeId: null } };
      }
      if (onRoad?.isBridge && sample.onBridge) {
        return { y: sample.y + 0.14, sample };
      }
      const res = resolveSurfaceElevation(currentY, sample, 0.14);
      return { y: res.onDeck ? res.y : groundLift, sample: res.slopeSample };
    };
    this.pulseClock += dt * (wantedStars > 0 ? 15 : 7.5);

    // Refresh local road cache (<= 560m around focus) only when tiles stream or focus shifts >110m
    if (
      loadedRoads !== this.cachedRoadsRef ||
      loadedRoads.length !== this.cachedRoadsLen ||
      Math.hypot(focusX - this.cachedFocusX, focusZ - this.cachedFocusZ) > 110
    ) {
      this.cachedRoadsRef = loadedRoads;
      this.cachedRoadsLen = loadedRoads.length;
      this.cachedFocusX = focusX;
      this.cachedFocusZ = focusZ;
      this.cachedLocalAll = [];
      this.cachedLocalFootpath = [];
      this.cachedLocalGround = [];
      this.cachedLocalDrivable = [];
      this.cachedLocalArterial = [];
      const rSq = 560 * 560;
      for (let i = 0; i < loadedRoads.length; i++) {
        const r = loadedRoads[i];
        if (r.points.length < 2) continue;
        const mid = r.points[Math.floor(r.points.length / 2)];
        const dx = mid.x - focusX;
        const dz = mid.z - focusZ;
        if (dx * dx + dz * dz > rSq) continue;
        this.cachedLocalAll.push(r);
        if (!r.isBridge) this.cachedLocalGround.push(r);
        if (isPedestrianAllowedRoad(r)) this.cachedLocalFootpath.push(r);
        if (isDrivableTrafficRoad(r, MIN_TRAFFIC_ROAD_LENGTH_M)) {
          this.cachedLocalDrivable.push(r);
          if (ARTERIAL_CLASSES.has(r.roadClass) && isDrivableTrafficRoad(r, MIN_CONVOY_ROAD_LENGTH_M)) {
            this.cachedLocalArterial.push(r);
          }
        }
      }
    }
    const localRoads = this.cachedLocalAll.length > 0 ? this.cachedLocalAll : loadedRoads;
    const localDrivable = this.cachedLocalDrivable;
    const footpathRoads = this.cachedLocalFootpath;
    const groundRoads = this.cachedLocalGround;

    // 1. Prune distant entities cleanly
    for (let i = this.agents.length - 1; i >= 0; i--) {
      const a = this.agents[i];
      if (Math.hypot(a.x - focusX, a.z - focusZ) > 680) {
        this.rootGroup.remove(a.model.group);
        this.agents.splice(i, 1);
      }
    }
    for (let i = this.pedestrians.length - 1; i >= 0; i--) {
      const p = this.pedestrians[i];
      if (p.fightId !== undefined) continue;
      if (Math.hypot(p.x - focusX, p.z - focusZ) > 380) {
        this.rootGroup.remove(p.actor.group);
        this.pedestrians.splice(i, 1);
      }
    }
    for (let i = this.streetFights.length - 1; i >= 0; i--) {
      const f = this.streetFights[i];
      if (f.brokenUp || Math.hypot(f.x - focusX, f.z - focusZ) > 320) {
        if (!f.brokenUp) {
          this.rootGroup.remove(f.fighterA.actor.group);
          this.rootGroup.remove(f.fighterB.actor.group);
          const idxA = this.pedestrians.indexOf(f.fighterA);
          if (idxA >= 0) this.pedestrians.splice(idxA, 1);
          const idxB = this.pedestrians.indexOf(f.fighterB);
          if (idxB >= 0) this.pedestrians.splice(idxB, 1);
        }
        this.streetFights.splice(i, 1);
      }
    }
    for (let i = this.animals.length - 1; i >= 0; i--) {
      const an = this.animals[i];
      if (Math.hypot(an.x - focusX, an.z - focusZ) > 260) {
        this.rootGroup.remove(an.model.group);
        this.animals.splice(i, 1);
      }
    }
    for (let i = this.policeOfficers.length - 1; i >= 0; i--) {
      const po = this.policeOfficers[i];
      if (Math.hypot(po.x - focusX, po.z - focusZ) > 360) {
        this.rootGroup.remove(po.actor.group);
        this.policeOfficers.splice(i, 1);
      }
    }

    // 2. Spawn Politician VIP Convoy periodically on arterials
    this.convoyCooldown -= dt;
    if (localDrivable.length > 0 && this.convoyCooldown <= 0) {
      this.spawnPoliticianConvoy(
        this.cachedLocalArterial.length > 0 ? this.cachedLocalArterial : localDrivable,
        focusX,
        focusZ,
      );
      this.convoyCooldown = 14;
    }

    // 3. Spawn road traffic (burst-fill nearby streets after spawn/teleport so avenues never look deserted)
    let nearbyVehicles = 0;
    for (const ag of this.agents) {
      if (Math.hypot(ag.x - focusX, ag.z - focusZ) < 220) nearbyVehicles++;
    }
    const vehSpawnBudget = localDrivable.length > 0 && nearbyVehicles < 6 ? 6 : 1;
    for (let vs = 0; vs < vehSpawnBudget && localDrivable.length > 0 && this.agents.length < this.maxVehicles; vs++) {
      const road =
        nearbyVehicles < 6
          ? this.pickRoadInBand(localDrivable, focusX, focusZ, 30, 210, 'drivable') ??
            this.pickRoadInBand(localDrivable, focusX, focusZ, 75, 440, 'drivable')
          : this.pickRoadInBand(localDrivable, focusX, focusZ, 75, 440, 'drivable');
      if (road) {
        const dir: 1 | -1 = this.nextRand() > 0.5 ? 1 : -1;
        const segIdx = Math.floor(this.nextRand() * Math.max(1, road.points.length - 1));
        const t = 0.15 + this.nextRand() * 0.7;
        const p0 = road.points[segIdx];
        const p1 = road.points[segIdx + 1];
        const segTx = (p1.x - p0.x) * dir;
        const segTz = (p1.z - p0.z) * dir;
        const segLen = Math.hypot(segTx, segTz) || 1;
        const fx = segTx / segLen;
        const fz = segTz / segLen;
        const laneOffset =
          road.roadClass === 'motorway' ||
          road.roadClass === 'trunk' ||
          road.roadClass === 'primary' ||
          road.roadClass === 'secondary'
            ? 2.2
            : road.roadClass === 'tertiary'
              ? 1.35
              : 0.65;
        const sx = p0.x + (p1.x - p0.x) * t + fz * laneOffset;
        const sz = p0.z + (p1.z - p0.z) * t - fx * laneOffset;

        if (isClearForSpawn(sx, sz, this.agents, 20)) {
          const forcePolice =
            wantedStars > 0 && this.agents.filter((x) => x.isPolicePatrol).length < wantedStars + 1;
          const kind = forcePolice
            ? 'police'
            : NPC_KINDS[Math.floor(this.nextRand() * NPC_KINDS.length)];
          const model = createVehicleModel(kind);
          model.group.rotation.order = 'YXZ';
          const cruise =
            kind === 'police'
              ? 15.5
              : kind === 'bus' || kind === 'truck'
                ? 8.5 + this.nextRand() * 2.5
                : kind === 'auto'
                  ? 10.5 + this.nextRand() * 2.5
                  : 12.0 + this.nextRand() * 4.0;

          this.rootGroup.add(model.group);
          this.agents.push({
            id: `npc_${kind}_${this.idCounter++}`,
            model,
            kind,
            road,
            segIdx,
            t,
            dir,
            cruiseSpeedMs: cruise,
            speedMs: cruise * 0.75,
            laneOffsetM: laneOffset,
            fx,
            fz,
            x: sx,
            z: sz,
            braking: false,
            isPolicePatrol: kind === 'police',
            isConvoyMember: false,
            recoilVx: 0,
            recoilVz: 0,
            spinOffset: 0,
            spinVel: 0,
            hitCooldown: 0,
            recentRoadIds: [road.id],
            stuckTimer: 0,
            progressX: sx,
            progressZ: sz,
            avoidOffsetM: 0,
          });
          nearbyVehicles++;
        }
      }
    }

    // 4. Spawn Natural Pedestrians on Exact Raised Footpaths (burst-seed on first load OR whenever teleport leaves street empty)
    let nearbyPeds = 0;
    for (const ped of this.pedestrians) {
      if (Math.hypot(ped.x - focusX, ped.z - focusZ) < 140) nearbyPeds++;
    }
    const pedSpawnBudget =
      loadedRoads.length > 0 && !this.hasInitialCrowdSeed
        ? Math.min(18, this.maxPedestrians)
        : loadedRoads.length > 0 && nearbyPeds < 10
          ? Math.min(8, this.maxPedestrians - this.pedestrians.length)
          : 1;
    if (loadedRoads.length > 0 && !this.hasInitialCrowdSeed) {
      this.hasInitialCrowdSeed = true;
    }
    for (let ps = 0; ps < pedSpawnBudget && footpathRoads.length > 0 && this.pedestrians.length < this.maxPedestrians; ps++) {
      const road =
        this.pickRoadInBand(footpathRoads, focusX, focusZ, 8, 125, 'any_street') ??
        this.pickRoadInBand(footpathRoads, focusX, focusZ, 18, 250, 'any_street');
      if (road) {
        const dir: 1 | -1 = this.nextRand() > 0.5 ? 1 : -1;
        const segIdx = Math.floor(this.nextRand() * Math.max(1, road.points.length - 1));
        const t = 0.15 + this.nextRand() * 0.7;
        const p0 = road.points[segIdx];
        const p1 = road.points[Math.min(road.points.length - 1, segIdx + 1)];
        let sidewalkSign: 1 | -1 = this.nextRand() > 0.5 ? 1 : -1;
        const curbDistM = computeFootpathOffsetM(road.roadClass, 0.18 + this.nextRand() * 0.64);
        const segDx = p1.x - p0.x;
        const segDz = p1.z - p0.z;
        const segL = Math.hypot(segDx, segDz) || 1;
        const sideX = -segDz / segL;
        const sideZ = segDx / segL;
        let sx = p0.x + segDx * t + sideX * sidewalkSign * curbDistM;
        let sz = p0.z + segDz * t + sideZ * sidewalkSign * curbDistM;
        if (
          isPointOnHighwayCarriageway(sx, sz, groundRoads, 1.8) ||
          isPointOnAnyOtherCarriageway(sx, sz, road, groundRoads, 1.25)
        ) {
          sidewalkSign = sidewalkSign === 1 ? -1 : 1;
          sx = p0.x + segDx * t + sideX * sidewalkSign * curbDistM;
          sz = p0.z + segDz * t + sideZ * sidewalkSign * curbDistM;
          if (
            isPointOnHighwayCarriageway(sx, sz, groundRoads, 1.8) ||
            isPointOnAnyOtherCarriageway(sx, sz, road, groundRoads, 1.25)
          ) {
            continue;
          }
        }
        const variant = Math.floor(this.nextRand() * 1000);
        const actor = createPedestrianCharacter(variant);
        this.rootGroup.add(actor.group);
        const initialRoll = this.nextRand();
        const ped: PedestrianAgent = {
          actor,
          road,
          segIdx,
          t,
          dir,
          baseSpeedMs: 1.2 + this.nextRand() * 0.55,
          sidewalkSign,
          curbDistM,
          phase: this.nextRand() * Math.PI * 2,
          action: initialRoll < 0.16 ? 'phone_call' : initialRoll < 0.3 ? 'browse_stall' : 'walk',
          actionTimer: 4 + this.nextRand() * 7,
          x: sx,
          z: sz,
          facingYaw: Math.atan2(segDx * dir, segDz * dir),
          knockTimer: 0,
          knockVx: 0,
          knockVz: 0,
          phoneSeed: this.nextRand(),
        };
        this.pedestrians.push(ped);

        // Occasionally spawn a real companion walking & chatting right beside them on the same footpath
        if (initialRoll > 0.74 && this.pedestrians.length < this.maxPedestrians) {
          const band = computeFootpathBand(road.roadClass);
          const compOffset = THREE.MathUtils.clamp(
            curbDistM + (curbDistM > band.centerM ? -0.62 : 0.62),
            band.innerM,
            band.outerM,
          );
          const cx = p0.x + segDx * t + sideX * sidewalkSign * compOffset;
          const cz = p0.z + segDz * t + sideZ * sidewalkSign * compOffset;
          if (
            !isPointOnHighwayCarriageway(cx, cz, groundRoads, 1.8) &&
            !isPointOnAnyOtherCarriageway(cx, cz, road, groundRoads, 1.25)
          ) {
            const compActor = createPedestrianCharacter(variant + 17);
            this.rootGroup.add(compActor.group);
            this.pedestrians.push({
              actor: compActor,
              road,
              segIdx,
              t,
              dir,
              baseSpeedMs: ped.baseSpeedMs,
              sidewalkSign,
              curbDistM: compOffset,
              phase: ped.phase + 1.1,
              action: 'walk',
              actionTimer: ped.actionTimer,
              x: cx,
              z: cz,
              facingYaw: ped.facingYaw,
              knockTimer: 0,
              knockVx: 0,
              knockVz: 0,
              phoneSeed: this.nextRand(),
            });
          }
        }
      }
    }

    // 4b. Spawn occasional rare Indian roadside street fights (max 1 active, long cooldown)
    this.fightSpawnCooldown -= dt;
    if (
      groundRoads.length > 0 &&
      this.fightSpawnCooldown <= 0 &&
      this.streetFights.length < this.maxStreetFights &&
      this.pedestrians.length + 2 <= this.maxPedestrians + 6
    ) {
      this.fightSpawnCooldown = 32 + this.nextRand() * 23;
      const mainFootpathRoads = groundRoads.filter(
        (r) =>
          r.roadClass === 'primary' ||
          r.roadClass === 'secondary' ||
          r.roadClass === 'tertiary',
      );
      const road =
        mainFootpathRoads.length > 0
          ? this.pickRoadInBand(mainFootpathRoads, playerX, playerZ, 16, 105, 'drivable') ??
            this.pickRoadInBand(mainFootpathRoads, focusX, focusZ, 18, 140, 'drivable')
          : null;
      if (road && !road.isBridge && road.points.length >= 2) {
        const segIdx = Math.floor(this.nextRand() * Math.max(1, road.points.length - 1));
        const p0 = road.points[segIdx];
        const p1 = road.points[segIdx + 1];
        const dx = p1.x - p0.x;
        const dz = p1.z - p0.z;
        const segL = Math.hypot(dx, dz);
        if (segL >= 10) {
          const fx = dx / segL;
          const fz = dz / segL;
          const sideX = -fz;
          const sideZ = fx;
          const sidewalkSign: 1 | -1 = this.nextRand() > 0.5 ? 1 : -1;
          const band = computeFootpathBand(road.roadClass);
          const t = 0.25 + this.nextRand() * 0.5;
          const cx = p0.x + dx * t + sideX * sidewalkSign * band.centerM;
          const cz = p0.z + dz * t + sideZ * sidewalkSign * band.centerM;
          const tooCloseToOtherFight = this.streetFights.some(
            (sf) => Math.hypot(sf.x - cx, sf.z - cz) < 160,
          );
          if (
            !tooCloseToOtherFight &&
            !isPointOnHighwayCarriageway(cx, cz, groundRoads, 2.5) &&
            !isPointOnAnyOtherCarriageway(cx, cz, road, groundRoads, 1.6) &&
            (!isBlocked || !isBlocked(cx, cz, 1.35, 0, cx, cz))
          ) {
            const fightId = this.fightIdCounter++;
            const sep = 0.68;
            const vA = Math.floor(this.nextRand() * 1000);
            const actorA = createPedestrianCharacter(vA);
            const actorB = createPedestrianCharacter(vA + 43);
            this.rootGroup.add(actorA.group, actorB.group);
            const fighterA: PedestrianAgent = {
              actor: actorA,
              road,
              segIdx,
              t,
              dir: 1,
              baseSpeedMs: 1.4,
              sidewalkSign,
              curbDistM: band.centerM,
              phase: this.nextRand() * 4,
              action: 'street_fight',
              actionTimer: 28,
              x: cx - fx * sep,
              z: cz - fz * sep,
              facingYaw: Math.atan2(fx, fz),
              knockTimer: 0,
              knockVx: 0,
              knockVz: 0,
              fightId,
              fightRole: 'fighter_a',
              phoneSeed: 0.9,
            };
            const fighterB: PedestrianAgent = {
              actor: actorB,
              road,
              segIdx,
              t,
              dir: -1,
              baseSpeedMs: 1.4,
              sidewalkSign,
              curbDistM: band.centerM,
              phase: fighterA.phase,
              action: 'street_fight',
              actionTimer: 28,
              x: cx + fx * sep,
              z: cz + fz * sep,
              facingYaw: Math.atan2(-fx, -fz),
              knockTimer: 0,
              knockVx: 0,
              knockVz: 0,
              fightId,
              fightRole: 'fighter_b',
              phoneSeed: 0.9,
            };
            this.pedestrians.push(fighterA, fighterB);
            this.streetFights.push({
              id: fightId,
              road,
              x: cx,
              z: cz,
              axisX: fx,
              axisZ: fz,
              fighterA,
              fighterB,
              phase: fighterA.phase,
              durationSec: 22 + this.nextRand() * 16,
              impactCooldown: 0,
              brokenUp: false,
            });

            // Spawn 2–3 immediate bystanders standing right near the brawl watching & filming on phones!
            const watcherCount = 2 + (fightId % 2);
            for (let w = 0; w < watcherCount && this.pedestrians.length < this.maxPedestrians + 6; w++) {
              const angle = (w === 0 ? 0.5 : w === 1 ? -0.58 : 1.38) + (this.nextRand() - 0.5) * 0.22;
              const dist = 1.95 + this.nextRand() * 0.55;
              const wx = cx + (sideX * sidewalkSign * Math.cos(angle) + fx * Math.sin(angle)) * dist;
              const wz = cz + (sideZ * sidewalkSign * Math.cos(angle) + fz * Math.sin(angle)) * dist;
              if (
                isPointOnHighwayCarriageway(wx, wz, groundRoads, 1.8) ||
                isPointOnAnyOtherCarriageway(wx, wz, road, groundRoads, 1.25)
              ) {
                continue;
              }
              const wActor = createPedestrianCharacter(vA + 91 + w * 29);
              this.rootGroup.add(wActor.group);
              this.pedestrians.push({
                actor: wActor,
                road,
                segIdx,
                t,
                dir: 1,
                baseSpeedMs: 1.35,
                sidewalkSign,
                curbDistM: band.centerM,
                phase: this.nextRand() * 6,
                action: w === 0 ? 'film_phone' : 'crowd_watch',
                actionTimer: 22 + this.nextRand() * 14,
                x: wx,
                z: wz,
                facingYaw: Math.atan2(cx - wx, cz - wz),
                knockTimer: 0,
                knockVx: 0,
                knockVz: 0,
                watchFightId: fightId,
                watchAngle: angle,
                phoneSeed: w === 0 ? 0.12 : 0.72,
              });
            }
          }
        }
      }
    }

    if (footpathRoads.length > 0 && this.animals.length < this.maxAnimals) {
      const road = this.pickRoadInBand(footpathRoads, focusX, focusZ, 18, 190, 'any_street');
      if (road && road.points.length >= 2) {
        const segIdx = Math.floor(this.nextRand() * Math.max(1, road.points.length - 1));
        const p0 = road.points[segIdx];
        const p1 = road.points[Math.min(road.points.length - 1, segIdx + 1)];
        const adx = p1.x - p0.x;
        const adz = p1.z - p0.z;
        const alen = Math.hypot(adx, adz) || 1;
        const aSideX = -adz / alen;
        const aSideZ = adx / alen;
        const curbDistM = computeFootpathOffsetM(road.roadClass, 0.25 + this.nextRand() * 0.6);
        let aSign: 1 | -1 = this.nextRand() > 0.5 ? 1 : -1;
        let ax = p0.x + aSideX * aSign * curbDistM;
        let az = p0.z + aSideZ * aSign * curbDistM;
        if (
          isPointOnHighwayCarriageway(ax, az, groundRoads, 1.8) ||
          isPointOnAnyOtherCarriageway(ax, az, road, groundRoads, 1.25)
        ) {
          aSign = aSign === 1 ? -1 : 1;
          ax = p0.x + aSideX * aSign * curbDistM;
          az = p0.z + aSideZ * aSign * curbDistM;
        }
        if (
          !isPointOnHighwayCarriageway(ax, az, groundRoads, 1.8) &&
          !isPointOnAnyOtherCarriageway(ax, az, road, groundRoads, 1.25)
        ) {
          const kind: 'dog' | 'cat' = this.nextRand() < 0.62 ? 'dog' : 'cat';
          const model = createStreetAnimalModel(kind, Math.floor(this.nextRand() * 10));
          this.rootGroup.add(model.group);
          this.animals.push({
            model,
            road,
            segIdx,
            t: 0.15 + this.nextRand() * 0.7,
            dir: this.nextRand() > 0.5 ? 1 : -1,
            sidewalkSign: aSign,
            curbDistM,
            baseSpeedMs: kind === 'dog' ? 1.85 : 1.35,
            phase: this.nextRand() * Math.PI * 2,
            action: 'trot',
            actionTimer: 3 + this.nextRand() * 6,
            x: ax,
            z: az,
            facingYaw: 0,
          });
        }
      }
    }

    if (footpathRoads.length > 0 && this.policeOfficers.length < this.maxOfficers) {
      const road = this.pickRoadInBand(footpathRoads, focusX, focusZ, 30, 260, 'drivable');
      if (road && !road.isBridge && road.points.length >= 2) {
        const p0 = road.points[0];
        const p1 = road.points[1];
        const dx = p1.x - p0.x;
        const dz = p1.z - p0.z;
        const len = Math.hypot(dx, dz) || 1;
        const poOffset = computeFootpathBand(road.roadClass).innerM;
        let ox = p0.x + (-dz / len) * poOffset;
        let oz = p0.z + (dx / len) * poOffset;
        if (
          isPointOnHighwayCarriageway(ox, oz, groundRoads, 1.8) ||
          isPointOnAnyOtherCarriageway(ox, oz, road, groundRoads, 1.25)
        ) {
          ox = p0.x - (-dz / len) * poOffset;
          oz = p0.z - (dx / len) * poOffset;
        }
        if (
          !isPointOnHighwayCarriageway(ox, oz, groundRoads, 1.8) &&
          !isPointOnAnyOtherCarriageway(ox, oz, road, groundRoads, 1.25)
        ) {
          const officer = createPoliceOfficerCharacter();
          officer.group.position.set(ox, 0, oz);
          this.rootGroup.add(officer.group);
          this.policeOfficers.push({
            actor: officer,
            x: ox,
            z: oz,
            yaw: Math.atan2(dx, dz),
            phase: this.nextRand() * 6,
            whistleTimer: 0,
            knockTimer: 0,
            knockVx: 0,
            knockVz: 0,
          });
        }
      }
    }

    // 5. Update Traffic + Police Pursuit + Politician Motorcade
    for (let i = this.agents.length - 1; i >= 0; i--) {
      const a = this.agents[i];
      if (a.hitCooldown > 0) a.hitCooldown = Math.max(0, a.hitCooldown - dt);
      a.model.headlights.color.setHex(isNightOrSunset ? 0xfef08a : 0xfaf5d8);

      // Flash police/escort red-blue bars & wave Politician sunroof arm
      if (a.model.policeLightBar) {
        const chasingOrConvoy = (a.isPolicePatrol && wantedStars > 0) || a.isConvoyMember;
        const flash = Math.sin(this.pulseClock * (chasingOrConvoy ? 1.8 : 0.7)) > 0;
        if (chasingOrConvoy || (i % 2 === 0)) {
          a.model.policeLightBar.red.color.setHex(flash ? 0xff2222 : 0x450a0a);
          a.model.policeLightBar.blue.color.setHex(flash ? 0x1e3a8a : 0x38bdf8);
        }
      }
      if (a.model.wavingArm) {
        a.model.wavingArm.rotation.z = -0.35 + Math.sin(this.pulseClock * 0.65) * 0.35;
      }

      // Apply post-crash recoil & spin decay cleanly
      if (Math.hypot(a.recoilVx, a.recoilVz) > 0.1 || Math.abs(a.spinVel) > 0.05) {
        a.x += a.recoilVx * dt;
        a.z += a.recoilVz * dt;
        a.recoilVx = THREE.MathUtils.damp(a.recoilVx, 0, 5.2, dt);
        a.recoilVz = THREE.MathUtils.damp(a.recoilVz, 0, 5.2, dt);
        a.spinOffset += a.spinVel * dt;
        a.spinVel = THREE.MathUtils.damp(a.spinVel, 0, 4.5, dt);
        const curY = a.model.group.position.y;
        const recElev = getRoadY(a.x, a.z, a.road, curY);
        a.model.group.rotation.order = 'YXZ';
        a.model.group.position.set(a.x, recElev.y, a.z);
        a.model.group.rotation.y = Math.atan2(a.fx, a.fz) + a.spinOffset;
        a.model.group.rotation.x = -computeDeckPitchRad(recElev.sample, a.fx, a.fz);
        continue;
      }
      a.spinOffset = THREE.MathUtils.damp(a.spinOffset, 0, 5, dt);

      // Active Police Pursuit Steering when Wanted Stars > 0 & within range (never teleport back to old road!)
      if (a.isPolicePatrol && !a.isConvoyMember && wantedStars > 0) {
        const dxP = playerX - a.x;
        const dzP = playerZ - a.z;
        const distP = Math.hypot(dxP, dzP);
        if (distP < 280) {
          a.wasChasing = true;
          if (distP > 4.8) {
            const chaseSpeed = Math.min(26, 16 + wantedStars * 3.5);
            const targetFx = dxP / distP;
            const targetFz = dzP / distP;
            a.fx = THREE.MathUtils.damp(a.fx, targetFx, 4.8, dt);
            a.fz = THREE.MathUtils.damp(a.fz, targetFz, 4.8, dt);
            const fLen = Math.hypot(a.fx, a.fz) || 1;
            a.fx /= fLen;
            a.fz /= fLen;
            a.speedMs = THREE.MathUtils.damp(a.speedMs, chaseSpeed, 4.2, dt);

            const prevChaseX = a.x;
            const prevChaseZ = a.z;
            const prevChaseY = a.model.group.position.y;
            const chaseY = resolveSurfaceElevation(
              prevChaseY,
              getElevation(prevChaseX, prevChaseZ, prevChaseY),
              0.14,
            ).y;
            const nx = a.x + a.fx * a.speedMs * dt;
            const nz = a.z + a.fz * a.speedMs * dt;
            if (!isBlocked || !isBlocked(nx, nz, 1.3, chaseY, prevChaseX, prevChaseZ)) {
              a.x = nx;
              a.z = nz;
            } else if (!isBlocked(nx, a.z, 1.3, chaseY, prevChaseX, prevChaseZ)) {
              a.x = nx;
              a.speedMs *= 0.65;
            } else if (!isBlocked(a.x, nz, 1.3, chaseY, prevChaseX, prevChaseZ)) {
              a.z = nz;
              a.speedMs *= 0.65;
            } else {
              a.speedMs *= 0.2;
            }
          } else {
            // Stay right beside player on pursuit intercept instead of falling through & vanishing!
            a.speedMs = THREE.MathUtils.damp(a.speedMs, 0, 9.0, dt);
          }

          const policeCurY = a.model.group.position.y;
          const policeSurf = resolveSurfaceElevation(
            policeCurY,
            getElevation(a.x, a.z, policeCurY),
            0.14,
          );
          a.model.group.rotation.order = 'YXZ';
          a.model.group.position.set(a.x, policeSurf.y, a.z);
          a.model.group.rotation.y = Math.atan2(a.fx, a.fz) + a.spinOffset;
          const policePitch = -computeDeckPitchRad(policeSurf.slopeSample, a.fx, a.fz);
          a.model.group.rotation.x = THREE.MathUtils.damp(a.model.group.rotation.x, policePitch, 9, dt);
          const spin = a.speedMs * dt * 2.5;
          for (const w of a.model.wheels) w.rotation.x += spin;
          continue;
        }
      }
      if (a.wasChasing) {
        a.wasChasing = false;
        this.rebindAgentToNearestRoad(a, localRoads);
      }

      let targetSpeed = a.cruiseSpeedMs;
      let shouldBrake = false;

      // (a) Yield to player car in forward lane cone
      let yieldingToPlayer = false;
      const pDx = playerX - a.x;
      const pDz = playerZ - a.z;
      const pDist = Math.hypot(pDx, pDz);
      if (pDist < 16 && pDist > 0.5) {
        const dot = (pDx / pDist) * a.fx + (pDz / pDist) * a.fz;
        if (dot > 0.78) {
          yieldingToPlayer = true;
          targetSpeed = Math.min(targetSpeed, pDist < 8 ? 0 : Math.max(0, playerSpeedMs * 0.85));
          if (pDist < 10) shouldBrake = true;
        }
      }

      // (b) Stop smoothly for closed railway crossing gates
      let waitingAtGate = false;
      for (let g = 0; g < crossingGates.length; g++) {
        const gate = crossingGates[g];
        if (!gate.isClosed) continue;
        const gDx = gate.x - a.x;
        const gDz = gate.z - a.z;
        const gDist = Math.hypot(gDx, gDz);
        if (gDist < 22 && gDist > 0.5) {
          const dot = (gDx / gDist) * a.fx + (gDz / gDist) * a.fz;
          if (dot > 0.65) {
            waitingAtGate = true;
            targetSpeed = 0;
            shouldBrake = true;
          }
        }
      }

      // (b2) Stop smoothly at RED / YELLOW arterial traffic signals (except active police chase / VIP convoy)
      let waitingAtSignal = false;
      if (!a.isConvoyMember && trafficSignals.length > 0) {
        for (let sIdx = 0; sIdx < trafficSignals.length; sIdx++) {
          const sig = trafficSignals[sIdx];
          const phase = computeSignalPhase(signalClockSec, sig.phaseOffsetSec);
          const check = shouldVehicleStopAtSignal(a.x, a.z, a.fx, a.fz, sig, phase);
          if (check.stop) {
            waitingAtSignal = true;
            const safeApproach = check.stopDistM < 2.2 ? 0 : Math.min(targetSpeed, check.stopDistM * 0.58);
            targetSpeed = Math.min(targetSpeed, safeApproach);
            shouldBrake = true;
          }
        }
      }

      // (c) Maintain headway behind any blocking vehicle ahead (including sideways/stopped vehicles)
      for (let j = 0; j < this.agents.length; j++) {
        if (i === j) continue;
        const other = this.agents[j];
        const oDx = other.x - a.x;
        const oDz = other.z - a.z;
        const oDist = Math.hypot(oDx, oDz);
        const followDist = a.isConvoyMember && other.isConvoyMember ? 9.5 : 14.5;
        if (oDist < followDist && oDist > 0.5) {
          const fwdDot = (oDx / oDist) * a.fx + (oDz / oDist) * a.fz;
          const sameHeading = a.fx * other.fx + a.fz * other.fz;
          if (fwdDot > 0.74) {
            const safeSpeed = sameHeading > 0.35 ? other.speedMs * 0.92 : 0;
            targetSpeed = Math.min(targetSpeed, oDist < 8.5 ? 0 : safeSpeed);
            if (oDist < 10.5) shouldBrake = true;
          }
        }
      }

      a.braking = shouldBrake || targetSpeed < a.speedMs - 1.2;
      a.speedMs = THREE.MathUtils.damp(a.speedMs, targetSpeed, a.braking ? 6.5 : 2.8, dt);
      if (a.model.brakeLights) {
        a.model.brakeLights.color.setHex(a.braking ? 0xff2a22 : 0x7f1d1d);
      }

      const pts = a.road.points;
      const pA = pts[a.segIdx];
      const pB = pts[a.segIdx + 1];
      if (!pA || !pB) {
        this.rootGroup.remove(a.model.group);
        this.agents.splice(i, 1);
        continue;
      }

      const segLen = Math.hypot(pB.x - pA.x, pB.z - pA.z) || 1;
      a.t += (a.dir * a.speedMs * dt) / segLen;

      const tryTransitionFromEnd = (endX: number, endZ: number): boolean => {
        const minLen = a.isConvoyMember ? MIN_CONVOY_ROAD_LENGTH_M : MIN_TRAFFIC_ROAD_LENGTH_M;
        const hintKey =
          a.convoyId !== undefined ? `${a.convoyId}:${a.road.id}:${a.dir}` : null;
        let next: TrafficRoadTransition | null = null;
        if (hintKey && a.convoyRole !== 'lead') {
          next = this.convoyTransitions.get(hintKey) ?? null;
        }
        if (!next) {
          next = findNextTrafficRoad(
            a.road,
            endX,
            endZ,
            a.fx,
            a.fz,
            localRoads,
            a.recentRoadIds,
            minLen,
            16,
            0.25,
          );
          if (hintKey && next && a.convoyRole === 'lead') {
            this.convoyTransitions.set(hintKey, next);
          }
        }
        if (!next) {
          return false;
        }
        a.road = next.road;
        a.segIdx = next.segIdx;
        a.dir = next.dir;
        a.t = next.t;
        a.avoidOffsetM = 0;
        a.recentRoadIds = pushRecentRoadId(a.recentRoadIds, next.road.id);
        return true;
      };

      let reachedDeadEnd = false;
      if (a.t > 1) {
        if (a.segIdx + 1 < pts.length - 1) {
          a.segIdx++;
          a.t -= 1;
        } else {
          const endPt = pts[pts.length - 1];
          if (!tryTransitionFromEnd(endPt.x, endPt.z)) reachedDeadEnd = true;
        }
      } else if (a.t < 0) {
        if (a.segIdx > 0) {
          a.segIdx--;
          a.t += 1;
        } else {
          const startPt = pts[0];
          if (!tryTransitionFromEnd(startPt.x, startPt.z)) reachedDeadEnd = true;
        }
      }

      // Cleanly recycle dead-end traffic instead of reversing into an infinite loop!
      if (reachedDeadEnd) {
        this.rootGroup.remove(a.model.group);
        this.agents.splice(i, 1);
        continue;
      }

      const curA = a.road.points[a.segIdx];
      const curB = a.road.points[a.segIdx + 1];
      if (!curA || !curB) continue;

      const tx = (curB.x - curA.x) * a.dir;
      const tz = (curB.z - curA.z) * a.dir;
      const len = Math.hypot(tx, tz) || 1;
      a.fx = tx / len;
      a.fz = tz / len;
      const leftX = a.fz;
      const leftZ = -a.fx;

      const baseX = curA.x + (curB.x - curA.x) * a.t + leftX * a.laneOffsetM;
      const baseZ = curA.z + (curB.z - curA.z) * a.t + leftZ * a.laneOffsetM;
      let nextX = baseX + leftX * a.avoidOffsetM;
      let nextZ = baseZ + leftZ * a.avoidOffsetM;
      const agentElev = getRoadY(nextX, nextZ, a.road, a.model.group.position.y);
      let finalElev = agentElev;

      // Steer smoothly around road-side static blockers (gantry poles/trees/fences) instead of bouncing dir!
      if (!a.road.isBridge && agentElev.y < 1.5 && isBlocked && isBlocked(nextX, nextZ, 1.1, 0, a.x, a.z)) {
        const altRightX = baseX - leftX * 1.6;
        const altRightZ = baseZ - leftZ * 1.6;
        const altLeftX = baseX + leftX * 1.6;
        const altLeftZ = baseZ + leftZ * 1.6;
        if (!isBlocked(altRightX, altRightZ, 1.0, 0, a.x, a.z)) {
          a.avoidOffsetM = THREE.MathUtils.damp(a.avoidOffsetM, -1.6, 8, dt);
          a.x = baseX + leftX * a.avoidOffsetM;
          a.z = baseZ + leftZ * a.avoidOffsetM;
          finalElev = getRoadY(a.x, a.z, a.road, a.model.group.position.y);
        } else if (!isBlocked(altLeftX, altLeftZ, 1.0, 0, a.x, a.z)) {
          a.avoidOffsetM = THREE.MathUtils.damp(a.avoidOffsetM, 1.6, 8, dt);
          a.x = baseX + leftX * a.avoidOffsetM;
          a.z = baseZ + leftZ * a.avoidOffsetM;
          finalElev = getRoadY(a.x, a.z, a.road, a.model.group.position.y);
        } else {
          a.speedMs = Math.max(0, a.speedMs * 0.4);
          a.braking = true;
        }
      } else {
        a.avoidOffsetM = THREE.MathUtils.damp(a.avoidOffsetM, 0, 2.2, dt);
        nextX = baseX + leftX * a.avoidOffsetM;
        nextZ = baseZ + leftZ * a.avoidOffsetM;
        a.x = nextX;
        a.z = nextZ;
      }

      // Stuck-vehicle watchdog: cleanly recycle permanently stalled/jammed vehicles
      if (Math.hypot(a.x - a.progressX, a.z - a.progressZ) >= 2.2) {
        a.progressX = a.x;
        a.progressZ = a.z;
        a.stuckTimer = 0;
      } else if (!waitingAtGate && !waitingAtSignal && !yieldingToPlayer) {
        a.stuckTimer += dt;
        if (evaluateStuckDecision(a.stuckTimer, waitingAtGate || waitingAtSignal, yieldingToPlayer) === 'recycle') {
          this.rootGroup.remove(a.model.group);
          this.agents.splice(i, 1);
          continue;
        }
      }

      a.model.group.rotation.order = 'YXZ';
      a.model.group.position.set(a.x, finalElev.y, a.z);
      a.model.group.rotation.y = Math.atan2(a.fx, a.fz) + a.spinOffset;
      const targetPitch = -computeDeckPitchRad(finalElev.sample, a.fx, a.fz);
      a.model.group.rotation.x = THREE.MathUtils.damp(a.model.group.rotation.x, targetPitch, 10, dt);

      const spin = a.speedMs * dt * 2.5;
      for (const w of a.model.wheels) w.rotation.x += spin;
    }

    // 5b. Update Active Indian Street Fights (alternating jab/hook/shove/guard/recoil choreography + impact bursts)
    for (let i = this.streetFights.length - 1; i >= 0; i--) {
      const f = this.streetFights[i];
      if (f.brokenUp) continue;
      f.durationSec -= dt;
      f.phase += dt * 3.85;
      if (f.impactCooldown > 0) f.impactCooldown = Math.max(0, f.impactCooldown - dt);

      const dPlayer = Math.hypot(playerX - f.x, playerZ - f.z);
      if (
        f.durationSec <= 0 ||
        f.fighterA.knockTimer > 0 ||
        f.fighterB.knockTimer > 0 ||
        shouldBreakUpFight(dPlayer, playerSpeedMs, false)
      ) {
        f.brokenUp = true;
        f.fighterA.fightId = undefined;
        f.fighterB.fightId = undefined;
        f.fighterA.action = 'hurry_dodge';
        f.fighterB.action = 'hurry_dodge';
        f.fighterA.actionTimer = 2.6;
        f.fighterB.actionTimer = 2.6;
        continue;
      }

      const floorY = getRoadY(f.x, f.z, f.road).y;
      const sep = 0.68;
      for (const fighter of [f.fighterA, f.fighterB]) {
        const isA = fighter.fightRole === 'fighter_a';
        const role: FightRole = isA ? 'fighter_a' : 'fighter_b';
        const dirSign = isA ? 1 : -1;
        const pose = evaluateFightExchange(f.phase, role);

        const lx = f.x + f.axisX * (-dirSign * sep + dirSign * pose.lungeZ);
        const lz = f.z + f.axisZ * (-dirSign * sep + dirSign * pose.lungeZ);
        fighter.x = lx;
        fighter.z = lz;
        fighter.facingYaw = Math.atan2(f.axisX * dirSign, f.axisZ * dirSign);

        fighter.actor.group.position.set(lx, floorY + pose.bodyBobY, lz);
        fighter.actor.group.rotation.y = fighter.facingYaw;
        fighter.actor.group.rotation.x = 0;

        if (fighter.actor.torsoPivot) {
          fighter.actor.torsoPivot.rotation.x = pose.torsoLeanX;
          fighter.actor.torsoPivot.rotation.y = pose.torsoTwistY;
          fighter.actor.torsoPivot.rotation.z = 0;
        }
        if (fighter.actor.head) {
          fighter.actor.head.rotation.x = pose.headRecoilX;
          fighter.actor.head.rotation.y = pose.headTurnY;
        }
        fighter.actor.leftArm.rotation.x = pose.leftArmX;
        fighter.actor.leftArm.rotation.z = pose.leftArmZ;
        fighter.actor.rightArm.rotation.x = pose.rightArmX;
        fighter.actor.rightArm.rotation.z = pose.rightArmZ;
        fighter.actor.leftLeg.rotation.x = pose.leftLegX;
        fighter.actor.rightLeg.rotation.x = pose.rightLegX;
        if (fighter.actor.heldPhone) fighter.actor.heldPhone.visible = false;

        if (pose.isStrikePeak && f.impactCooldown <= 0 && dPlayer < 130) {
          f.impactCooldown = 0.65;
          onFightImpact?.(
            f.x + (this.nextRand() - 0.5) * 0.25,
            floorY + 1.32,
            f.z + (this.nextRand() - 0.5) * 0.25,
          );
          if (dPlayer < 30 && this.nextRand() < 0.55) {
            onStreetVoice?.('fight', dPlayer);
          }
        }
      }
    }

    // 5b. Ambient Mumbai street voice barks (chatting pedestrians, crowd reactions, police chase callouts)
    if (onStreetVoice) {
      this.voiceCheckCooldown -= dt;
      if (this.voiceCheckCooldown <= 0) {
        this.voiceCheckCooldown = 2.1 + this.nextRand() * 1.4;
        let activeFightNearDist = Infinity;
        for (const sf of this.streetFights) {
          if (sf.brokenUp) continue;
          const d = Math.hypot(playerX - sf.x, playerZ - sf.z);
          if (d < activeFightNearDist) activeFightNearDist = d;
        }
        if (activeFightNearDist < 30) {
          onStreetVoice(this.nextRand() < 0.62 ? 'fight' : 'crowd', activeFightNearDist);
        } else if (wantedStars > 0) {
          const policeD = this.getNearestPoliceDistance(playerX, playerZ);
          if (policeD < 34) {
            onStreetVoice('police', policeD);
          }
        } else {
          // Pick closest normal footpath pedestrian talking/walking nearby
          let bestPedDist = 24;
          for (const ped of this.pedestrians) {
            if (ped.knockTimer > 0) continue;
            const d = Math.hypot(playerX - ped.x, playerZ - ped.z);
            if (d < bestPedDist) bestPedDist = d;
          }
          if (bestPedDist < 24) {
            onStreetVoice('chat', bestPedDist);
          }
        }
      }
    }

    // 6. Update Natural Human Pedestrians (footpath-accurate walking, crowds watching fights, phone calls, stall browsing)
    for (let i = this.pedestrians.length - 1; i >= 0; i--) {
      const p = this.pedestrians[i];
      if (p.fightId !== undefined && p.knockTimer <= 0) continue;

      if (p.knockTimer > 0) {
        p.knockTimer = Math.max(0, p.knockTimer - dt);
        p.x += p.knockVx * dt;
        p.z += p.knockVz * dt;
        p.knockVx = THREE.MathUtils.damp(p.knockVx, 0, 5.5, dt);
        p.knockVz = THREE.MathUtils.damp(p.knockVz, 0, 5.5, dt);
        const kElev = getRoadY(p.x, p.z, p.road).y;
        p.actor.group.position.set(p.x, kElev + (p.knockTimer > 0.35 ? 0.24 : 0), p.z);
        p.actor.group.rotation.x = p.knockTimer > 0.35 ? Math.PI * 0.46 : 0;
        if (p.knockTimer === 0) {
          p.actor.group.rotation.x = 0;
          p.actor.group.position.y = kElev;
        }
        continue;
      }
      p.actor.group.rotation.x = 0;

      const pts = p.road.points;
      const pA = pts[p.segIdx];
      const pB = pts[p.segIdx + 1];
      if (!pA || !pB || !isPedestrianAllowedRoad(p.road)) {
        this.rootGroup.remove(p.actor.group);
        this.pedestrians.splice(i, 1);
        continue;
      }

      // Canonical undirected road normal so flipping travel direction never teleports across the road!
      const segDx = pB.x - pA.x;
      const segDz = pB.z - pA.z;
      const curLen = Math.hypot(segDx, segDz) || 1;
      const segFx = segDx / curLen;
      const segFz = segDz / curLen;
      const fx = segFx * p.dir;
      const fz = segFz * p.dir;
      const sideX = -segFz;
      const sideZ = segFx;

      const band = computeFootpathBand(p.road.roadClass);
      const distToPlayer = Math.hypot(playerX - p.x, playerZ - p.z);

      // Check if an active street fight is right nearby for organic crowd-gathering behavior
      let activeFight: StreetFight | null = null;
      let fightDist = Infinity;
      for (const sf of this.streetFights) {
        if (sf.brokenUp) continue;
        const fd = Math.hypot(sf.x - p.x, sf.z - p.z);
        if (p.watchFightId === sf.id || fd < fightDist) {
          fightDist = fd;
          activeFight = sf;
          if (p.watchFightId === sf.id) break;
        }
      }

      p.actionTimer -= dt;

      if (activeFight && (p.watchFightId === activeFight.id || fightDist < 11.5)) {
        const resp = evaluateBystanderResponse(fightDist, distToPlayer, playerSpeedMs, p.phoneSeed);
        if (resp === 'scatter') {
          p.watchFightId = undefined;
          p.action = 'hurry_dodge';
          p.actionTimer = 2.0;
        } else if (resp === 'film_phone' || resp === 'crowd_watch') {
          p.watchFightId = activeFight.id;
          p.action = resp;
          p.actionTimer = Math.max(p.actionTimer, 1.5);
        }
      } else if (p.watchFightId !== undefined) {
        p.watchFightId = undefined;
        p.action = 'walk';
        p.actionTimer = 4 + this.nextRand() * 5;
      }

      if (distToPlayer < 10.5 && Math.abs(playerSpeedMs) > 4.5 && p.action !== 'hurry_dodge') {
        p.action = 'hurry_dodge';
        p.actionTimer = 1.8;
        p.hornReactionKind = undefined;
        onStreetVoice?.('dodge', distToPlayer);
      } else if (
        p.watchFightId === undefined &&
        p.action !== 'horn_react' &&
        distToPlayer < 16 &&
        Math.abs(playerSpeedMs) < 3.5 &&
        (p.action === 'walk' || p.action === 'pause_look') &&
        i % 5 === 0
      ) {
        p.action = 'hail_taxi';
        p.actionTimer = 2.6;
      } else if (p.actionTimer <= 0 && p.watchFightId === undefined) {
        if (p.action === 'walk') {
          const crossRule = canPedestrianCrossSignal(
            p.x,
            p.z,
            segFx,
            segFz,
            trafficSignals,
            signalClockSec,
          );
          const picked = pickIdleHumanAction(
            this.nextRand(),
            distToPlayer > 16 &&
              p.road.roadClass !== 'primary' &&
              isPedestrianAllowedRoad(p.road) &&
              crossRule.hasNearbySignal,
            band.hasRaisedFootpath,
          );
          if (picked.action === 'cross_street' && crossRule.hasNearbySignal && !crossRule.canCross) {
            // Wait politely on the raised footpath until traffic stops on RED!
            p.action = 'wait_signal';
            p.actionTimer = 2.6;
          } else {
            p.action = picked.action;
            p.actionTimer = picked.durationSec;
          }
        } else if (p.action === 'wait_signal') {
          const crossRule = canPedestrianCrossSignal(
            p.x,
            p.z,
            segFx,
            segFz,
            trafficSignals,
            signalClockSec,
          );
          if (crossRule.canCross || !crossRule.hasNearbySignal) {
            p.action = 'cross_street';
            p.actionTimer = 3.8;
          } else {
            p.actionTimer = 1.6;
          }
        } else {
          if (p.action === 'cross_street') {
            p.sidewalkSign = p.sidewalkSign === 1 ? -1 : 1;
          }
          p.hornReactionKind = undefined;
          p.action = 'walk';
          p.actionTimer = 6 + this.nextRand() * 8;
        }
      }

      // Hold position watching a brawl (no snapping back onto the road polyline)
      if (activeFight && (p.action === 'crowd_watch' || p.action === 'film_phone')) {
        const targetYaw = Math.atan2(activeFight.x - p.x, activeFight.z - p.z);
        let yawDiff = targetYaw - p.facingYaw;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        p.facingYaw += yawDiff * Math.min(1, 7.5 * dt);
        p.phase += dt * 3.1;

        const pedFloorY = getRoadY(p.x, p.z, p.road).y;
        p.actor.group.position.set(p.x, pedFloorY, p.z);
        p.actor.group.rotation.y = p.facingYaw;
        if (p.actor.torsoPivot) {
          p.actor.torsoPivot.rotation.x = 0.06;
          p.actor.torsoPivot.rotation.y = Math.sin(p.phase * 0.6) * 0.1;
          p.actor.torsoPivot.rotation.z = Math.sin(p.phase * 0.8) * 0.03;
        }
        p.actor.leftLeg.rotation.x = THREE.MathUtils.damp(p.actor.leftLeg.rotation.x, 0.08, 10, dt);
        p.actor.rightLeg.rotation.x = THREE.MathUtils.damp(p.actor.rightLeg.rotation.x, -0.08, 10, dt);
        if (p.action === 'film_phone') {
          p.actor.rightArm.rotation.x = -1.52 + Math.sin(p.phase * 0.7) * 0.08;
          p.actor.rightArm.rotation.z = 0.12;
          p.actor.leftArm.rotation.x = -1.15;
          if (p.actor.heldPhone) p.actor.heldPhone.visible = true;
        } else {
          p.actor.leftArm.rotation.x = -0.85 + Math.sin(p.phase * 1.4) * 0.32;
          p.actor.rightArm.rotation.x = -1.05 + Math.cos(p.phase * 1.6) * 0.38;
          p.actor.rightArm.rotation.z = -0.1;
          if (p.actor.heldPhone) p.actor.heldPhone.visible = false;
        }
        if (p.actor.head) {
          p.actor.head.rotation.x = 0;
          p.actor.head.rotation.y = Math.sin(p.phase * 0.85) * 0.2;
        }
        continue;
      }

      if (p.actor.heldPhone) {
        p.actor.heldPhone.visible = p.action === 'phone_call';
      }

      // Clamp normal walking position strictly inside raised footpath width
      p.curbDistM = THREE.MathUtils.clamp(p.curbDistM, band.innerM, band.outerM);

      let moveSpeed = 0;
      let lateralPos = p.sidewalkSign * p.curbDistM;
      let targetYaw = Math.atan2(fx, fz);

      if (p.action === 'walk') {
        moveSpeed = p.baseSpeedMs;
      } else if (p.action === 'horn_react') {
        const hKind = p.hornReactionKind ?? 'step_aside';
        // Smoothly step toward outer edge of the SAME footpath to give side
        p.curbDistM = THREE.MathUtils.damp(p.curbDistM, band.outerM, 6.5, dt);
        lateralPos = p.sidewalkSign * p.curbDistM;
        if (hKind === 'hurry_step') {
          moveSpeed = p.baseSpeedMs * 1.45;
          targetYaw = Math.atan2(fx, fz);
        } else if (hKind === 'step_aside') {
          moveSpeed = p.baseSpeedMs * 0.25;
          targetYaw = Math.atan2(playerX - p.x, playerZ - p.z);
        } else {
          moveSpeed = 0;
          targetYaw = Math.atan2(playerX - p.x, playerZ - p.z);
        }
      } else if (p.action === 'hurry_dodge') {
        moveSpeed = p.baseSpeedMs * 1.85;
        p.curbDistM = THREE.MathUtils.damp(p.curbDistM, band.outerM, 8, dt);
        lateralPos = p.sidewalkSign * p.curbDistM;
        targetYaw = Math.atan2(fx, fz);
      } else if (p.action === 'wait_signal') {
        // Stand neatly on the inner curb edge of the footpath facing across the street
        p.curbDistM = THREE.MathUtils.damp(p.curbDistM, band.innerM, 6.0, dt);
        lateralPos = p.sidewalkSign * p.curbDistM;
        moveSpeed = 0;
        targetYaw = Math.atan2(sideX * -p.sidewalkSign, sideZ * -p.sidewalkSign);
      } else if (p.action === 'cross_street') {
        const progress = THREE.MathUtils.clamp(1 - p.actionTimer / 3.8, 0, 1);
        lateralPos = THREE.MathUtils.lerp(
          p.sidewalkSign * p.curbDistM,
          -p.sidewalkSign * p.curbDistM,
          progress,
        );
        moveSpeed = 0.25;
        targetYaw = Math.atan2(sideX * -p.sidewalkSign, sideZ * -p.sidewalkSign);
      } else if (p.action === 'hail_taxi') {
        targetYaw = Math.atan2(playerX - p.x, playerZ - p.z);
      } else if (p.action === 'chat_companion') {
        targetYaw = Math.atan2(sideX * p.sidewalkSign * 0.65 + fx * 0.4, sideZ * p.sidewalkSign * 0.65 + fz * 0.4);
      } else if (p.action === 'browse_stall') {
        // Face outward toward roadside shops/thelas/kiosks
        targetYaw = Math.atan2(sideX * p.sidewalkSign, sideZ * p.sidewalkSign);
      } else {
        targetYaw = Math.atan2(
          fx * 0.4 - sideX * p.sidewalkSign * 0.85,
          fz * 0.4 - sideZ * p.sidewalkSign * 0.85,
        );
      }

      if (moveSpeed > 0.05) {
        p.t += (p.dir * moveSpeed * dt) / curLen;
        if (p.t > 1) {
          if (p.segIdx + 1 < pts.length - 1) {
            p.segIdx++;
            p.t -= 1;
          } else {
            p.dir = -1;
            p.t = 1;
          }
        } else if (p.t < 0) {
          if (p.segIdx > 0) {
            p.segIdx--;
            p.t += 1;
          } else {
            p.dir = 1;
            p.t = 0;
          }
        }
      }

      const nowA = pts[p.segIdx];
      const nowB = pts[p.segIdx + 1];
      if (!nowA || !nowB) continue;

      const targetPos = computeFootpathWorldPos(
        nowA.x,
        nowA.z,
        nowB.x,
        nowB.z,
        p.t,
        p.action === 'cross_street' ? (lateralPos >= 0 ? 1 : -1) : p.sidewalkSign,
        Math.abs(lateralPos),
      );
      // Smoothly move to footpath target instead of hard-snapping across roads after fights/horns
      if (
        p.action !== 'cross_street' &&
        (isPointOnHighwayCarriageway(targetPos.x, targetPos.z, groundRoads, 1.0) ||
          isPointOnAnyOtherCarriageway(targetPos.x, targetPos.z, p.road, groundRoads, 0.75))
      ) {
        this.rootGroup.remove(p.actor.group);
        this.pedestrians.splice(i, 1);
        continue;
      }
      const jumpDist = Math.hypot(targetPos.x - p.x, targetPos.z - p.z);
      if (jumpDist > 0.8 && jumpDist < 22) {
        p.x = THREE.MathUtils.damp(p.x, targetPos.x, 5.2, dt);
        p.z = THREE.MathUtils.damp(p.z, targetPos.z, 5.2, dt);
      } else {
        p.x = targetPos.x;
        p.z = targetPos.z;
      }

      let yawDiff = targetYaw - p.facingYaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      p.facingYaw += yawDiff * Math.min(1, 8.5 * dt);

      p.phase += dt * (moveSpeed > 0.1 ? 7.2 : 3.2);
      const bobY =
        p.action === 'walk' ||
        p.action === 'cross_street' ||
        p.action === 'hurry_dodge' ||
        (p.action === 'horn_react' && moveSpeed > 0.1)
          ? Math.abs(Math.sin(p.phase)) * 0.042
          : 0;

      const pedFloorY = distToPlayer < 130 ? getRoadY(p.x, p.z, p.road).y : p.actor.group.position.y - bobY;
      p.actor.group.position.set(p.x, pedFloorY + bobY, p.z);
      p.actor.group.rotation.y = p.facingYaw;

      // Subtle natural torso shoulder sway so walk looks fluid & organic
      if (p.actor.torsoPivot) {
        p.actor.torsoPivot.rotation.x =
          p.action === 'hurry_dodge'
            ? 0.14
            : p.action === 'horn_react' && p.hornReactionKind === 'glare_talk'
              ? 0.08
              : 0;
        p.actor.torsoPivot.rotation.z =
          moveSpeed > 0.1 ? Math.sin(p.phase) * 0.045 : Math.sin(p.phase * 0.5) * 0.015;
        p.actor.torsoPivot.rotation.y =
          moveSpeed > 0.1
            ? Math.sin(p.phase) * 0.08
            : p.action === 'horn_react'
              ? Math.sin(p.phase * 1.1) * 0.1
              : 0;
      }

      if (p.action === 'horn_react') {
        const hKind = p.hornReactionKind ?? 'step_aside';
        if (hKind === 'hurry_step') {
          const swing = Math.sin(p.phase) * 0.58;
          p.actor.leftLeg.rotation.x = swing;
          p.actor.rightLeg.rotation.x = -swing;
          p.actor.leftArm.rotation.x = -swing * 0.6;
          p.actor.rightArm.rotation.x = -1.65 + Math.sin(p.phase * 1.6) * 0.24;
          p.actor.rightArm.rotation.z = 0.22;
          if (p.actor.head) {
            p.actor.head.rotation.x = 0;
            p.actor.head.rotation.y = 0.45 + Math.sin(p.phase * 0.8) * 0.18;
          }
        } else if (hKind === 'glare_talk') {
          p.actor.leftLeg.rotation.x = THREE.MathUtils.damp(p.actor.leftLeg.rotation.x, 0.05, 10, dt);
          p.actor.rightLeg.rotation.x = THREE.MathUtils.damp(p.actor.rightLeg.rotation.x, -0.05, 10, dt);
          p.actor.leftArm.rotation.x = -0.95 + Math.sin(p.phase * 2.4) * 0.34;
          p.actor.rightArm.rotation.x = -1.15 + Math.cos(p.phase * 2.6) * 0.38;
          p.actor.rightArm.rotation.z = -0.18;
          if (p.actor.head) {
            p.actor.head.rotation.x = 0.04;
            p.actor.head.rotation.y = Math.sin(p.phase * 2.8) * 0.36;
          }
        } else if (hKind === 'wave_back') {
          p.actor.leftLeg.rotation.x = THREE.MathUtils.damp(p.actor.leftLeg.rotation.x, 0, 10, dt);
          p.actor.rightLeg.rotation.x = THREE.MathUtils.damp(p.actor.rightLeg.rotation.x, 0, 10, dt);
          p.actor.leftArm.rotation.x = THREE.MathUtils.damp(p.actor.leftArm.rotation.x, 0.12, 10, dt);
          p.actor.rightArm.rotation.x = -1.55 + Math.sin(p.phase * 1.9) * 0.22;
          p.actor.rightArm.rotation.z = 0.32 + Math.sin(p.phase * 2.2) * 0.22;
          if (p.actor.head) {
            p.actor.head.rotation.x = Math.sin(p.phase * 1.8) * 0.14;
            p.actor.head.rotation.y = 0;
          }
        } else {
          // step_aside: open palm gesturing "go ahead / side diya"
          const stepSwing = Math.sin(p.phase) * 0.28;
          p.actor.leftLeg.rotation.x = stepSwing;
          p.actor.rightLeg.rotation.x = -stepSwing;
          p.actor.leftArm.rotation.x = THREE.MathUtils.damp(p.actor.leftArm.rotation.x, -0.35, 10, dt);
          p.actor.rightArm.rotation.x = -1.25 + Math.sin(p.phase * 1.6) * 0.18;
          p.actor.rightArm.rotation.z = 0.25 + Math.cos(p.phase * 1.4) * 0.15;
          if (p.actor.head) {
            p.actor.head.rotation.x = Math.sin(p.phase * 1.5) * 0.1;
            p.actor.head.rotation.y = Math.sin(p.phase * 0.9) * 0.18;
          }
        }
      } else if (p.action === 'phone_call') {
        p.actor.leftLeg.rotation.x = THREE.MathUtils.damp(p.actor.leftLeg.rotation.x, 0, 10, dt);
        p.actor.rightLeg.rotation.x = THREE.MathUtils.damp(p.actor.rightLeg.rotation.x, 0, 10, dt);
        p.actor.leftArm.rotation.x = THREE.MathUtils.damp(p.actor.leftArm.rotation.x, 0.14, 10, dt);
        p.actor.rightArm.rotation.x = THREE.MathUtils.damp(p.actor.rightArm.rotation.x, -2.02, 10, dt);
        p.actor.rightArm.rotation.z = THREE.MathUtils.damp(p.actor.rightArm.rotation.z, 0.28, 10, dt);
        if (p.actor.head) {
          p.actor.head.rotation.x = 0;
          p.actor.head.rotation.y = Math.sin(p.phase * 0.45) * 0.22;
        }
      } else if (p.action === 'hail_taxi' || p.action === 'hurry_dodge') {
        const amp = p.action === 'hurry_dodge' ? 0.72 : 0;
        p.actor.leftLeg.rotation.x = Math.sin(p.phase) * amp;
        p.actor.rightLeg.rotation.x = -Math.sin(p.phase) * amp;
        p.actor.leftArm.rotation.x = -1.9 + Math.sin(p.phase * 2.2) * 0.25;
        p.actor.rightArm.rotation.x = -2.25 + Math.sin(p.phase * 2.0) * 0.34;
        if (p.actor.head) {
          p.actor.head.rotation.x = 0;
          p.actor.head.rotation.y = 0;
        }
      } else if (p.action === 'chat_companion') {
        p.actor.leftLeg.rotation.x = THREE.MathUtils.damp(p.actor.leftLeg.rotation.x, 0, 10, dt);
        p.actor.rightLeg.rotation.x = THREE.MathUtils.damp(p.actor.rightLeg.rotation.x, 0, 10, dt);
        p.actor.leftArm.rotation.x = -0.45 + Math.sin(p.phase * 1.4) * 0.24;
        p.actor.rightArm.rotation.x = -0.65 + Math.cos(p.phase * 1.7) * 0.3;
        if (p.actor.head) {
          p.actor.head.rotation.y = Math.sin(p.phase * 0.7) * 0.32;
          p.actor.head.rotation.x = Math.sin(p.phase * 1.2) * 0.08;
        }
      } else if (p.action === 'browse_stall') {
        p.actor.leftLeg.rotation.x = THREE.MathUtils.damp(p.actor.leftLeg.rotation.x, 0, 10, dt);
        p.actor.rightLeg.rotation.x = THREE.MathUtils.damp(p.actor.rightLeg.rotation.x, 0, 10, dt);
        p.actor.leftArm.rotation.x = -0.55 + Math.sin(p.phase * 0.8) * 0.12;
        p.actor.rightArm.rotation.x = -0.82 + Math.sin(p.phase * 1.3) * 0.22;
        p.actor.rightArm.rotation.z = THREE.MathUtils.damp(p.actor.rightArm.rotation.z, 0, 10, dt);
        if (p.actor.head) {
          p.actor.head.rotation.x = 0.08;
          p.actor.head.rotation.y = Math.sin(p.phase * 0.55) * 0.36;
        }
      } else if (p.action === 'pause_look' || p.action === 'wait_signal') {
        p.actor.leftLeg.rotation.x = THREE.MathUtils.damp(p.actor.leftLeg.rotation.x, 0, 10, dt);
        p.actor.rightLeg.rotation.x = THREE.MathUtils.damp(p.actor.rightLeg.rotation.x, 0, 10, dt);
        p.actor.leftArm.rotation.x = THREE.MathUtils.damp(p.actor.leftArm.rotation.x, 0.08, 10, dt);
        p.actor.rightArm.rotation.x = THREE.MathUtils.damp(p.actor.rightArm.rotation.x, 0.08, 10, dt);
        if (p.actor.head) {
          p.actor.head.rotation.x = 0;
          p.actor.head.rotation.y = Math.sin(p.phase * 0.85) * (p.action === 'wait_signal' ? 0.34 : 0.58);
        }
      } else {
        const swing = Math.sin(p.phase) * 0.46;
        p.actor.leftLeg.rotation.x = swing;
        p.actor.rightLeg.rotation.x = -swing;
        p.actor.leftArm.rotation.x = -swing * 0.72;
        p.actor.rightArm.rotation.x = swing * 0.72;
        p.actor.rightArm.rotation.z = THREE.MathUtils.damp(p.actor.rightArm.rotation.z, 0, 10, dt);
        if (p.actor.head) {
          p.actor.head.rotation.x = 0;
          p.actor.head.rotation.y =
            p.action === 'cross_street'
              ? Math.sin(p.phase * 0.6) * 0.45
              : Math.sin(p.phase * 0.3) * 0.14;
        }
      }
    }

    // 7. Update Khaki Indian Traffic Police at Intersections
    for (const po of this.policeOfficers) {
      if (po.knockTimer > 0) {
        po.knockTimer = Math.max(0, po.knockTimer - dt);
        po.x += po.knockVx * dt;
        po.z += po.knockVz * dt;
        po.knockVx = THREE.MathUtils.damp(po.knockVx, 0, 5.5, dt);
        po.knockVz = THREE.MathUtils.damp(po.knockVz, 0, 5.5, dt);
        const poKnockY = getElevation(po.x, po.z).y;
        po.groundY = undefined;
        po.actor.group.position.set(po.x, poKnockY + (po.knockTimer > 0.35 ? 0.24 : 0), po.z);
        po.actor.group.rotation.x = po.knockTimer > 0.35 ? Math.PI * 0.46 : 0;
        continue;
      }
      po.actor.group.rotation.x = 0;
      if (po.groundY === undefined) {
        const poElev = getElevation(po.x, po.z);
        po.groundY = poElev.onBridge && poElev.y < 4.2 ? poElev.y + 0.14 : 0.12;
      }
      po.actor.group.position.set(po.x, po.groundY, po.z);

      po.phase += dt * (wantedStars > 0 ? 7.5 : 3.2);
      if (po.whistleTimer > 0) po.whistleTimer = Math.max(0, po.whistleTimer - dt);

      const dPlayer = Math.hypot(playerX - po.x, playerZ - po.z);
      const nearFight = this.streetFights.find(
        (sf) => !sf.brokenUp && Math.hypot(sf.x - po.x, sf.z - po.z) < 38,
      );
      if (wantedStars > 0 && dPlayer < 65) {
        po.actor.group.rotation.y = Math.atan2(playerX - po.x, playerZ - po.z);
        po.actor.rightArm.rotation.x = -1.6 + Math.sin(po.phase * 1.4) * 0.4;
        po.actor.leftArm.rotation.x = -0.9;
        if (po.whistleTimer <= 0 && dPlayer < 45) {
          po.whistleTimer = 5.5;
          onPoliceWhistle?.();
        }
      } else if (nearFight) {
        po.actor.group.rotation.y = Math.atan2(nearFight.x - po.x, nearFight.z - po.z);
        po.actor.rightArm.rotation.x = -1.75 + Math.sin(po.phase * 2.1) * 0.36;
        po.actor.leftArm.rotation.x = -1.1;
        if (po.whistleTimer <= 0 && dPlayer < 45) {
          po.whistleTimer = 7.5;
          onPoliceWhistle?.();
        }
      } else {
        po.actor.group.rotation.y = po.yaw;
        po.actor.rightArm.rotation.x = -1.1 + Math.sin(po.phase) * 0.35;
        po.actor.leftArm.rotation.x = -0.25 + Math.cos(po.phase) * 0.18;
      }
    }

    // 8. Update Roaming Mumbai Street Dogs & Cats
    for (let i = this.animals.length - 1; i >= 0; i--) {
      const an = this.animals[i];
      const pts = an.road.points;
      const pA = pts[an.segIdx];
      const pB = pts[an.segIdx + 1];
      if (!pA || !pB) {
        this.rootGroup.remove(an.model.group);
        this.animals.splice(i, 1);
        continue;
      }

      // Canonical undirected road normal so turning around never jumps across the street
      const aSegDx = pB.x - pA.x;
      const aSegDz = pB.z - pA.z;
      const curLen = Math.hypot(aSegDx, aSegDz) || 1;
      const fx = (aSegDx / curLen) * an.dir;
      const fz = (aSegDz / curLen) * an.dir;

      an.actionTimer -= dt;
      const dPlayer = Math.hypot(playerX - an.x, playerZ - an.z);
      if (dPlayer < 9.5 && Math.abs(playerSpeedMs) > 2.8 && an.action !== 'scamper') {
        an.action = 'scamper';
        an.actionTimer = 1.8;
      } else if (an.actionTimer <= 0) {
        const roll = this.nextRand();
        if (roll < 0.35) {
          an.action = 'sniff';
          an.actionTimer = 2.0 + this.nextRand() * 2.5;
        } else if (roll < 0.52) {
          an.action = 'sit_idle';
          an.actionTimer = 2.5 + this.nextRand() * 3.0;
        } else {
          an.action = 'trot';
          an.actionTimer = 4 + this.nextRand() * 6;
        }
      }

      let moveSpeed = 0;
      let targetYaw = Math.atan2(fx, fz);
      if (an.action === 'trot') {
        moveSpeed = an.baseSpeedMs;
      } else if (an.action === 'scamper') {
        moveSpeed = an.baseSpeedMs * 1.9;
        targetYaw = Math.atan2(fx, fz);
      }

      if (moveSpeed > 0.05) {
        an.t += (an.dir * moveSpeed * dt) / curLen;
        if (an.t > 1) {
          if (an.segIdx + 1 < pts.length - 1) {
            an.segIdx++;
            an.t -= 1;
          } else {
            an.dir = -1;
            an.t = 1;
          }
        } else if (an.t < 0) {
          if (an.segIdx > 0) {
            an.segIdx--;
            an.t += 1;
          } else {
            an.dir = 1;
            an.t = 0;
          }
        }
      }

      const nowA = pts[an.segIdx];
      const nowB = pts[an.segIdx + 1];
      if (!nowA || !nowB) continue;

      const anPos = computeFootpathWorldPos(
        nowA.x,
        nowA.z,
        nowB.x,
        nowB.z,
        an.t,
        an.sidewalkSign,
        an.curbDistM,
      );
      an.x = anPos.x;
      an.z = anPos.z;

      let yDiff = targetYaw - an.facingYaw;
      while (yDiff > Math.PI) yDiff -= Math.PI * 2;
      while (yDiff < -Math.PI) yDiff += Math.PI * 2;
      an.facingYaw += yDiff * Math.min(1, 10 * dt);

      an.phase += dt * (moveSpeed > 0.1 ? (an.action === 'scamper' ? 14 : 9) : 5);
      const anFloorY = dPlayer < 120 ? getRoadY(an.x, an.z, an.road).y : an.model.group.position.y;
      an.model.group.position.set(an.x, anFloorY, an.z);
      an.model.group.rotation.y = an.facingYaw;

      // Tail wag & 4-leg trot/scamper gait
      an.model.tail.rotation.z =
        an.model.kind === 'dog'
          ? Math.sin(an.phase * 1.4) * 0.45
          : Math.sin(an.phase * 0.7) * 0.22;

      if (an.action === 'sniff') {
        an.model.head.rotation.x = 0.45 + Math.sin(an.phase) * 0.12;
        an.model.legs.forEach((l) => (l.rotation.x = 0));
      } else if (an.action === 'sit_idle') {
        an.model.head.rotation.x = 0;
        an.model.head.rotation.y = Math.sin(an.phase * 0.4) * 0.35;
        an.model.legs.forEach((l) => (l.rotation.x = 0));
      } else {
        an.model.head.rotation.x = 0;
        const swing = Math.sin(an.phase) * (an.action === 'scamper' ? 0.65 : 0.42);
        an.model.legs[0].rotation.x = swing;
        an.model.legs[1].rotation.x = -swing;
        an.model.legs[2].rotation.x = -swing;
        an.model.legs[3].rotation.x = swing;
      }
    }
  }

  /**
   * Authentic Indian street reaction: honking near pedestrians or animals makes them briskly step
   * away or scamper out of the vehicle's path.
   */
  /**
   * Resolves a player melee strike (jab, hook, heavy kick) against nearby NPC pedestrians,
   * active street fighters, and police officers within the forward attack cone.
   */
  performPlayerMeleeStrike(
    px: number,
    pz: number,
    pYaw: number,
    rangeM = 2.4,
    power = 1.0,
    py = 0,
  ): {
    hit: boolean;
    impactX: number;
    impactZ: number;
    hitPolice: boolean;
    hitFighter: boolean;
    label: string;
    intensity: number;
  } | null {
    const pushDirX = Math.sin(pYaw);
    const pushDirZ = Math.cos(pYaw);

    // 1. Check police officers
    for (const po of this.policeOfficers) {
      if (po.knockTimer > 0) continue;
      if (Math.abs(po.actor.group.position.y - py) > 2.2) continue;
      const check = evaluateMeleeHit(px, pz, pYaw, po.x, po.z, rangeM);
      if (check.hit) {
        const knock = 4.8 * power;
        po.knockTimer = 1.2 + power * 0.5;
        po.knockVx = pushDirX * knock;
        po.knockVz = pushDirZ * knock;
        return {
          hit: true,
          impactX: po.x,
          impactZ: po.z,
          hitPolice: true,
          hitFighter: false,
          label: 'Mumbai Police Officer',
          intensity: Math.min(1.5, 0.75 * power),
        };
      }
    }

    // 2. Check pedestrians & active street fighters
    let bestPed: PedestrianAgent | null = null;
    let bestDist = rangeM + 0.1;
    for (const p of this.pedestrians) {
      if (p.knockTimer > 0) continue;
      if (Math.abs(p.actor.group.position.y - py) > 2.2) continue;
      const check = evaluateMeleeHit(px, pz, pYaw, p.x, p.z, rangeM);
      if (check.hit && check.dist < bestDist) {
        bestDist = check.dist;
        bestPed = p;
      }
    }

    if (bestPed) {
      const wasFighter = bestPed.fightId !== undefined;
      const knock = 5.4 * power;
      bestPed.knockTimer = 1.35 + power * 0.55;
      bestPed.knockVx = pushDirX * knock;
      bestPed.knockVz = pushDirZ * knock;
      bestPed.watchFightId = undefined;
      bestPed.fightId = undefined;

      // Nearby bystanders panic & step away from the player's brawl
      for (const other of this.pedestrians) {
        if (other !== bestPed && other.knockTimer <= 0 && other.fightId === undefined) {
          if (Math.hypot(other.x - bestPed.x, other.z - bestPed.z) < 9.5) {
            other.watchFightId = undefined;
            other.action = 'hurry_dodge';
            other.actionTimer = 2.6;
            other.baseSpeedMs = Math.max(other.baseSpeedMs, 2.8);
          }
        }
      }

      return {
        hit: true,
        impactX: bestPed.x,
        impactZ: bestPed.z,
        hitPolice: false,
        hitFighter: wasFighter,
        label: wasFighter ? 'Street Fighter' : 'Pedestrian',
        intensity: Math.min(1.5, 0.7 * power),
      };
    }

    return null;
  }

  /**
   * Returns how many active pedestrians are standing within `radiusM` of (px, pz).
   * Used to modulate ambient Mumbai street crowd murmur volume smoothly.
   */
  getNearbyPedestrianCount(px: number, pz: number, radiusM = 26): number {
    const rSq = radiusM * radiusM;
    let count = 0;
    for (const ped of this.pedestrians) {
      if (ped.knockTimer > 0) continue;
      const dx = ped.x - px;
      const dz = ped.z - pz;
      if (dx * dx + dz * dz <= rSq) count++;
    }
    return count;
  }

  triggerHornReaction(px: number, pz: number, radiusM = 28): { reacted: number; nearestDist: number } {
    let reacted = 0;
    let nearestDist = Infinity;
    const rSq = radiusM * radiusM;

    for (const sf of this.streetFights) {
      if (sf.brokenUp) continue;
      const fd = Math.hypot(sf.x - px, sf.z - pz);
      if (shouldBreakUpFight(fd, 0, true)) {
        sf.brokenUp = true;
        sf.fighterA.fightId = undefined;
        sf.fighterB.fightId = undefined;
        sf.fighterA.action = 'horn_react';
        sf.fighterB.action = 'horn_react';
        sf.fighterA.hornReactionKind = 'step_aside';
        sf.fighterB.hornReactionKind = 'glare_talk';
        sf.fighterA.actionTimer = 3.0;
        sf.fighterB.actionTimer = 3.0;
        nearestDist = Math.min(nearestDist, fd);
        reacted += 2;
      }
    }

    // Pedestrians stay on the exact SAME footpath, turn toward the player, give side & talk!
    for (const ped of this.pedestrians) {
      if (ped.knockTimer > 0 || ped.fightId !== undefined) continue;
      const dx = ped.x - px;
      const dz = ped.z - pz;
      const dSq = dx * dx + dz * dz;
      if (dSq < rSq) {
        const d = Math.sqrt(dSq);
        nearestDist = Math.min(nearestDist, d);
        const choice = pickHornReaction(this.nextRand());
        ped.watchFightId = undefined;
        ped.action = 'horn_react';
        ped.hornReactionKind = choice.kind;
        ped.actionTimer = choice.durationSec;
        reacted++;
      }
    }

    // Nearby NPC vehicles gently edge slightly outward to give side to the horn
    for (const a of this.agents) {
      if (a.isConvoyMember) continue;
      const dx = a.x - px;
      const dz = a.z - pz;
      const dSq = dx * dx + dz * dz;
      if (dSq < 22 * 22 && dSq > 4) {
        a.avoidOffsetM = Math.max(-1.45, Math.min(1.45, a.avoidOffsetM + 1.1));
        a.braking = true;
      }
    }

    // Street dogs/cats perk up and trot briskly along the SAME footpath (never flipping roads)
    for (const an of this.animals) {
      const dx = an.x - px;
      const dz = an.z - pz;
      if (dx * dx + dz * dz < rSq) {
        an.action = 'scamper';
        an.actionTimer = 2.0;
        reacted++;
      }
    }

    return { reacted, nearestDist };
  }

  dispose(): void {
    this.rootGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.geometry.dispose();
    });
  }
}
