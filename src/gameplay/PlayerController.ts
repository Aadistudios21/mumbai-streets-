import * as THREE from 'three';
import { latLonToLocal, localToLatLon } from '../map/CoordinateSystem';
import { resolveSurfaceElevation } from '../map/bridgeLogic';
import type { WorldManager } from '../engine/WorldManager';
import type { AudioService } from '../services/AudioService';
import type { EffectsManager } from './EffectsManager';
import type { TrafficManager } from './TrafficManager';
import type { ActiveTrainTelemetry, TrainManager } from './TrainManager';
import {
  applyVehicleLongitudinalPhysics,
  computeGroundSpeedMs,
  computeSteeringSpeedFactor,
  getWheelRadiusM,
  msToKmh,
  resolveBlockedSpeedMs,
  smoothSpeedMs,
} from './speedMath';
import {
  createInitialCombatState,
  evaluatePlayerCombatPose,
  startNextComboStrike,
  stepCombatState,
} from './playerCombat';
import {
  computeGearAndRpm,
  loadArcadeState,
  saveArcadeState,
  stepDriftCombo,
  stepNitroState,
  TURBO_TIERS,
  type DriftState,
  type NitroState,
} from './drivingArcade';
import { applyImpactDamage, pickSafeExitPoint } from './weatherLogic';
import {
  createPlayerCharacter,
  createVehicleModel,
  VEHICLE_SPECS,
  type BuiltPlayerCharacter,
  type BuiltVehicleModel,
  type VehicleKind,
} from './VehicleModels';

export interface PlayerActionCallbacks {
  onVehicleCrash?: (
    impactX: number,
    impactZ: number,
    intensity: number,
    hitPoliceOrVip: boolean,
  ) => void;
  onPedestrianHit?: (
    impactX: number,
    impactZ: number,
    intensity: number,
    hitPoliceOfficer: boolean,
    label: string,
  ) => void;
  onVehicleHijacked?: (
    label: string,
    kind: VehicleKind,
    wasPoliceOrVip: boolean,
  ) => void;
  onHornPressed?: () => void;
  onDriftBanked?: (bankedScore: number, rewardInr: number, newRecord: boolean) => void;
}

export type ControlMode = 'walk' | 'drive' | 'train' | 'fly';

export interface ParkedVehicle {
  id: string;
  kind: VehicleKind;
  label: string;
  x: number;
  y: number;
  z: number;
  yawRad: number;
  speedMs: number;
  steerAngle: number;
  health: number;
  model: BuiltVehicleModel;
}

export interface PlayerStateSnapshot {
  mode: ControlMode;
  x: number;
  y: number;
  z: number;
  yawRad: number;
  speedKmh: number;
  activeVehicleKind: VehicleKind | null;
  activeVehicleLabel: string | null;
  activeVehicleHasSiren: boolean;
  sirenActive: boolean;
  vehicleHealth: number;
  activeTrainName: string | null;
  nearbyPrompt: string | null;
  nitro?: number;
  isBoosting?: boolean;
  gear?: string;
  rpm01?: number;
  headlightsOn?: boolean;
  paintHex?: number;
  neonHex?: number | null;
  turboLevel?: number;
  isDrifting?: boolean;
  driftScore?: number;
  driftMultiplier?: number;
  bestDriftScore?: number;
}

export class PlayerController {
  readonly rootGroup = new THREE.Group();

  private readonly character: BuiltPlayerCharacter;
  private readonly parkedVehicles: ParkedVehicle[] = [];
  private readonly world: WorldManager;
  private readonly trainManager: TrainManager;
  private readonly audio: AudioService;
  private readonly trafficManager?: TrafficManager;
  private readonly effectsManager?: EffectsManager;
  private readonly callbacks?: PlayerActionCallbacks;

  private mode: ControlMode = 'walk';
  private x = 0;
  private y = 0;
  private z = 0;
  private verticalVel = 0;
  private yawRad = Math.PI;
  private walkCycle = 0;
  private currentSpeedMs = 0;
  private displaySpeedMs = 0;

  private activeVehicle: ParkedVehicle | null = null;
  private ridingTrainId: string | null = null;
  private policePulse = 0;
  private sirenActive = false;
  private crashCooldown = 0;
  private damageSmokeTimer = 0;
  private smokeAccum = 0;
  private prevDriveSpeedMs = 0;
  private suspPitch = 0;
  private suspRoll = 0;
  private wetGripFactor = 1.0;
  private lastNearbyPrompt: string | null = null;
  private lastActiveTrainName: string | null = null;
  private combatState = createInitialCombatState();
  private jumpWasDown = false;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private wasGrounded = true;
  private landingSquash = 0;
  private slipYawVel = 0;

  // Arcade Garage & Stunt state (Nitro boost, drift combos, headlights, live paint, neon, turbo)
  private nitroState: NitroState = { amount: 100, active: false };
  private driftState: DriftState = {
    score: 0,
    multiplier: 1,
    comboTimer: 0,
    isDrifting: false,
    bestScore: 0,
  };
  private paintHex = 0x1452f0;
  private neonHex: number | null = null;
  private turboLevel = 0;
  private headlightsManualOn = false;
  private currentGear = 'N';
  private currentRpm01 = 0.14;
  private driftSmokeAccum = 0;
  private lastHeadlightsActive = false;

  // Reusable 3D FX rig attached cleanly to the active vehicle
  private readonly activeFxGroup = new THREE.Group();
  private readonly nitroFlameLeft: THREE.Mesh;
  private readonly nitroFlameRight: THREE.Mesh;
  private readonly neonGlowMesh: THREE.Mesh;
  private readonly headlightConeLeft: THREE.Mesh;
  private readonly headlightConeRight: THREE.Mesh;

  private visualGroundLift(onBridgeDeck: boolean): number {
    return onBridgeDeck ? 0 : 0.115;
  }

  private sampleSurfaceForGroundRoad(x: number, z: number): { y: number; onBridge: boolean } {
    const br = this.world.sampleBridgeElevation(x, z, 0);
    // Avoid snapping ground street spawns/teleports onto overhead viaduct roofs (>= 2.2m above grade)
    if (br.onBridge && br.y < 2.2) {
      return { y: br.y, onBridge: true };
    }
    return { y: 0, onBridge: false };
  }

  constructor(
    world: WorldManager,
    trainManager: TrainManager,
    audio: AudioService,
    trafficManager?: TrafficManager,
    effectsManager?: EffectsManager,
    callbacks?: PlayerActionCallbacks,
  ) {
    this.world = world;
    this.trainManager = trainManager;
    this.audio = audio;
    this.trafficManager = trafficManager;
    this.effectsManager = effectsManager;
    this.callbacks = callbacks;
    this.rootGroup.name = 'player-and-fleet';

    this.character = createPlayerCharacter();

    const savedArcade = loadArcadeState();
    this.paintHex = savedArcade.paintHex;
    this.neonHex = savedArcade.neonHex;
    this.turboLevel = savedArcade.turboLevel;
    this.driftState.bestScore = savedArcade.bestDriftScore;

    // Build reusable active-vehicle FX rig (twin Nitro exhaust flames, feathered underglow neon, forward high-beam cones)
    const flameGeo = new THREE.ConeGeometry(0.14, 1.35, 10);
    flameGeo.rotateX(-Math.PI / 2);
    flameGeo.translate(0, 0, -0.68);
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.nitroFlameLeft = new THREE.Mesh(flameGeo, flameMat);
    this.nitroFlameRight = new THREE.Mesh(flameGeo, flameMat);
    this.nitroFlameLeft.visible = false;
    this.nitroFlameRight.visible = false;

    const neonTex = createSoftRadialGlowTexture();
    const neonGeo = new THREE.PlaneGeometry(2.6, 5.2);
    neonGeo.rotateX(-Math.PI / 2);
    const neonMat = new THREE.MeshBasicMaterial({
      color: this.neonHex ?? 0x22d3ee,
      map: neonTex,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.neonGlowMesh = new THREE.Mesh(neonGeo, neonMat);
    this.neonGlowMesh.visible = this.neonHex !== null;

    const beamTex = createHeadlightBeamTexture();
    const beamGeo = new THREE.ConeGeometry(1.15, 10.5, 14, 1, true);
    // Flip so narrow apex (lens) sits at local z=0 and widens forward along +Z
    beamGeo.rotateX(-Math.PI / 2);
    beamGeo.translate(0, 0, 5.25);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfff7d6,
      map: beamTex,
      transparent: true,
      opacity: 0.26,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.headlightConeLeft = new THREE.Mesh(beamGeo, beamMat);
    this.headlightConeRight = new THREE.Mesh(beamGeo, beamMat);
    this.headlightConeLeft.visible = false;
    this.headlightConeRight.visible = false;

    this.activeFxGroup.add(
      this.nitroFlameLeft,
      this.nitroFlameRight,
      this.neonGlowMesh,
      this.headlightConeLeft,
      this.headlightConeRight,
    );
    // Spawn on dry Marine Drive promenade boulevard (east of seawall tetrapods)
    const startPos = latLonToLocal(18.9403, 72.82395);
    this.x = startPos.x;
    this.z = startPos.z;
    this.character.group.position.set(this.x, 0.115, this.z);
    this.rootGroup.add(this.character.group);

    this.spawnInitialMumbaiFleet();
  }

  private spawnInitialMumbaiFleet(): void {
    const spawns: Array<{ kind: VehicleKind; lat: number; lon: number; yawDeg: number }> = [
      { kind: 'blue_coupe', lat: 18.94035, lon: 72.82392, yawDeg: 350 }, // Marine Drive Hero Coupe
      { kind: 'yellow_suv', lat: 18.9325, lon: 72.8321, yawDeg: 280 },
      { kind: 'taxi', lat: 18.9321, lon: 72.8329, yawDeg: 10 },
      { kind: 'auto', lat: 18.9319, lon: 72.8322, yawDeg: 95 },
      { kind: 'van', lat: 18.9334, lon: 72.8311, yawDeg: 35 }, // Horniman / Fort west
      { kind: 'fire_truck', lat: 18.9372, lon: 72.8337, yawDeg: 180 }, // Fort Fire Station
      { kind: 'red_suv', lat: 18.94068, lon: 72.82384, yawDeg: 350 }, // Marine Drive
      { kind: 'bus', lat: 18.9394, lon: 72.8348, yawDeg: 15 }, // CSMT Approach
      { kind: 'police', lat: 18.9224, lon: 72.8341, yawDeg: 210 }, // Gateway of India
      { kind: 'ambulance', lat: 18.9631, lon: 72.8336, yawDeg: 5 }, // JJ Hospital / Byculla
      { kind: 'truck', lat: 18.9532, lon: 72.8421, yawDeg: 190 }, // Eastern Harbour Freeway
      { kind: 'motorcycle', lat: 18.9353, lon: 72.8276, yawDeg: 185 }, // Churchgate
    ];

    spawns.forEach((s, idx) => {
      const p = latLonToLocal(s.lat, s.lon);
      this.addVehicle(s.kind, p.x, p.z, THREE.MathUtils.degToRad(s.yawDeg), `fleet_${idx}`);
    });
  }

  private addVehicle(
    kind: VehicleKind,
    x: number,
    z: number,
    yawRad: number,
    id: string,
  ): ParkedVehicle {
    const model = createVehicleModel(kind);
    model.group.rotation.order = 'YXZ';
    model.group.position.set(x, 0.115, z);
    model.group.rotation.y = yawRad;
    this.rootGroup.add(model.group);

    const vehicle: ParkedVehicle = {
      id,
      kind,
      label: VEHICLE_SPECS[kind].label,
      x,
      y: 0,
      z,
      yawRad,
      speedMs: 0,
      steerAngle: 0,
      health: 100,
      model,
    };
    this.parkedVehicles.push(vehicle);
    return vehicle;
  }

  private enforceCustomVehicleCap(maxCustom = 6): void {
    const customIds = this.parkedVehicles
      .filter((v) => v.id.startsWith('custom_') && v !== this.activeVehicle)
      .map((v) => v.id);
    while (customIds.length >= maxCustom) {
      const oldestId = customIds.shift()!;
      const idx = this.parkedVehicles.findIndex((v) => v.id === oldestId);
      if (idx < 0) continue;
      const [removed] = this.parkedVehicles.splice(idx, 1);
      this.rootGroup.remove(removed.model.group);
      removed.model.group.traverse((obj) => {
        if (obj instanceof THREE.Mesh) obj.geometry.dispose();
      });
    }
  }

  setWetGrip(gripFactor: number): void {
    this.wetGripFactor = Math.max(0.55, Math.min(1.0, gripFactor));
  }

  /**
   * Ensures the player never starts standing in coastal water (snaps once to nearest dry road).
   */
  ensureDrySpawn(): boolean {
    if (this.mode !== 'walk') return false;
    if (!this.world.isWaterAt(this.x, this.z)) return false;
    const road = this.world.findNearestDrivableRoadPoint(this.x, this.z, 260);
    if (!road) return false;
    this.x = road.x;
    this.z = road.z;
    this.y = 0;
    this.verticalVel = 0;
    this.yawRad = road.yawRad;
    this.character.group.position.set(this.x, 0.115, this.z);
    this.character.group.rotation.y = this.yawRad;
    return true;
  }

  /** Triggers the next punch/kick in the player's 3-hit melee combo when on foot. */
  triggerFightAttack(): void {
    if (this.mode !== 'walk') return;
    this.audio.unlock();
    this.combatState = startNextComboStrike(this.combatState);
  }

  repairActiveVehicle(): boolean {
    if (!this.activeVehicle) return false;
    this.activeVehicle.health = 100;
    this.damageSmokeTimer = 0;
    return true;
  }

  private isBlockedByParkedVehicles(
    x: number,
    z: number,
    radius: number,
    y: number,
    excludeId?: string,
  ): ParkedVehicle | null {
    for (let i = 0; i < this.parkedVehicles.length; i++) {
      const pv = this.parkedVehicles[i];
      if (pv.id === excludeId) continue;
      if (Math.abs(pv.y - y) > 2.4) continue;
      const pvSpec = VEHICLE_SPECS[pv.kind];
      const pvRadius = Math.max(0.85, pvSpec.widthM * 0.52);
      const dx = x - pv.x;
      const dz = z - pv.z;
      const rSum = radius + pvRadius;
      if (dx * dx + dz * dz < rSum * rSum) return pv;
    }
    return null;
  }

  private isAnyObstacleAt(
    x: number,
    z: number,
    radius: number,
    y: number,
    prevX: number,
    prevZ: number,
    excludeVehicleId?: string,
  ): boolean {
    if (this.world.isSolidObstacleAt(x, z, radius, y, prevX, prevZ)) return true;
    return this.isBlockedByParkedVehicles(x, z, radius, y, excludeVehicleId) !== null;
  }

  /**
   * Resolves smooth glancing deflection along curved/diagonal walls, piers, parapets & trees
   * instead of dead-stopping on crude X/Z axes.
   */
  private tryDeflectStep(
    prevX: number,
    prevZ: number,
    moveX: number,
    moveZ: number,
    radius: number,
    y: number,
    excludeVehicleId?: string,
  ): { x: number; z: number; movedRatio: number } | null {
    const dist = Math.hypot(moveX, moveZ);
    if (dist < 1e-4) return null;
    const baseAngle = Math.atan2(moveX, moveZ);
    const angles = [0.35, -0.35, 0.72, -0.72, 1.08, -1.08, 1.38, -1.38];
    for (const delta of angles) {
      const ang = baseAngle + delta;
      const scale = Math.max(0.35, Math.cos(delta));
      const tx = prevX + Math.sin(ang) * dist * scale;
      const tz = prevZ + Math.cos(ang) * dist * scale;
      if (!this.isAnyObstacleAt(tx, tz, radius, y, prevX, prevZ, excludeVehicleId)) {
        return { x: tx, z: tz, movedRatio: scale };
      }
    }
    // Fallback axis slide
    if (!this.isAnyObstacleAt(prevX + moveX, prevZ, radius, y, prevX, prevZ, excludeVehicleId)) {
      return { x: prevX + moveX, z: prevZ, movedRatio: 0.55 };
    }
    if (!this.isAnyObstacleAt(prevX, prevZ + moveZ, radius, y, prevX, prevZ, excludeVehicleId)) {
      return { x: prevX, z: prevZ + moveZ, movedRatio: 0.55 };
    }
    return null;
  }

  /**
   * Aligns the player and parked Mumbai fleet onto real loaded OSM roads outside building AABBs.
   */
  relocateToSafeStreets(): void {
    const safePlayer = this.world.findNearestDrivableRoadPoint(this.x, this.z, 180);
    if (safePlayer && this.mode === 'walk') {
      this.x = safePlayer.x;
      this.z = safePlayer.z;
      this.yawRad = safePlayer.yawRad;
      this.character.group.position.set(this.x, 0.115, this.z);
      this.character.group.rotation.y = this.yawRad;
    }

    for (const v of this.parkedVehicles) {
      const safeV = this.world.findNearestDrivableRoadPoint(v.x, v.z, 180);
      if (safeV) {
        v.x = safeV.x;
        v.y = 0;
        v.z = safeV.z;
        v.yawRad = safeV.yawRad;
        v.model.group.position.set(v.x, 0.115, v.z);
        v.model.group.rotation.y = v.yawRad;
      }
    }
  }

  /**
   * Spawns or switches immediately to the chosen vehicle kind right on the nearest open street!
   */
  spawnAndEnterVehicle(kind: VehicleKind): void {
    this.audio.unlock();
    if (this.mode === 'fly') this.mode = 'walk';
    if (this.mode === 'train') this.exitTrain();
    if (this.activeVehicle) {
      const prev = this.activeVehicle;
      prev.speedMs = 0;
      this.activeVehicle = null;
      // Move the previous vehicle cleanly aside so the newly spawned vehicle never overlaps it
      const sideX = Math.cos(prev.yawRad);
      const sideZ = -Math.sin(prev.yawRad);
      prev.x += sideX * 3.8;
      prev.z += sideZ * 3.8;
      prev.model.group.position.set(prev.x, prev.y + this.visualGroundLift(prev.y > 0.25), prev.z);
    }

    const clearance = Math.max(1.8, VEHICLE_SPECS[kind].widthM * 0.9);
    const roadSpot = this.world.findNearestDrivableRoadPoint(this.x, this.z, 180, clearance);
    const spawnX = roadSpot ? roadSpot.x : this.x;
    const spawnZ = roadSpot ? roadSpot.z : this.z;
    const spawnYaw = roadSpot ? roadSpot.yawRad : this.yawRad;

    // Also clear any other parked vehicle already occupying this exact spawn slot
    for (const pv of this.parkedVehicles) {
      if (pv.kind !== kind && Math.hypot(pv.x - spawnX, pv.z - spawnZ) < 4.5) {
        const offX = -Math.sin(spawnYaw) * 6.5;
        const offZ = -Math.cos(spawnYaw) * 6.5;
        pv.x += offX;
        pv.z += offZ;
        pv.model.group.position.set(pv.x, pv.y + this.visualGroundLift(pv.y > 0.25), pv.z);
      }
    }

    const spawnBr = this.sampleSurfaceForGroundRoad(spawnX, spawnZ);
    const spawnY = spawnBr.y;
    const spawnVisY = spawnY + this.visualGroundLift(spawnBr.onBridge);

    const existing = this.parkedVehicles.find(
      (v) => v.kind === kind && Math.hypot(v.x - spawnX, v.z - spawnZ) < 18,
    );
    if (existing) {
      existing.y = spawnY;
      existing.model.group.position.set(existing.x, spawnVisY, existing.z);
      this.enterVehicle(existing);
      return;
    }

    this.enforceCustomVehicleCap(6);
    const vehicle = this.addVehicle(
      kind,
      spawnX,
      spawnZ,
      spawnYaw,
      `custom_${kind}_${Date.now()}`,
    );
    vehicle.y = spawnY;
    vehicle.model.group.position.set(spawnX, spawnVisY, spawnZ);
    this.enterVehicle(vehicle);
  }

  private enterVehicle(v: ParkedVehicle): void {
    v.model.group.rotation.order = 'YXZ';
    this.activeVehicle = v;
    this.mode = 'drive';
    this.x = v.x;
    this.y = v.y;
    this.z = v.z;
    this.yawRad = v.yawRad;
    this.prevDriveSpeedMs = v.speedMs;
    this.suspPitch = 0;
    this.suspRoll = 0;
    this.slipYawVel = 0;
    this.verticalVel = 0;
    this.displaySpeedMs = Math.abs(v.speedMs);
    this.sirenActive = false;
    this.audio.setSirenActive(false);
    this.character.group.visible = false;
    this.attachActiveFxRig(v);
    const spec = VEHICLE_SPECS[v.kind];
    this.lastNearbyPrompt = spec.hasSiren
      ? `[E] Exit ${v.label} · [G] Siren On · [H] Horn`
      : `[E] Exit ${v.label} · [H] Horn`;
  }

  private attachActiveFxRig(v: ParkedVehicle): void {
    const spec = VEHICLE_SPECS[v.kind];
    const rearZ = -spec.lengthM * 0.49;
    const frontZ = spec.lengthM * 0.46;
    const halfW = spec.widthM * 0.28;
    const exhaustX = Math.min(0.46, spec.widthM * 0.22);

    this.nitroFlameLeft.position.set(-exhaustX, 0.34, rearZ);
    this.nitroFlameRight.position.set(exhaustX, 0.34, rearZ);
    this.nitroFlameLeft.visible = false;
    this.nitroFlameRight.visible = false;

    this.neonGlowMesh.scale.set(spec.widthM * 0.62, 1, spec.lengthM * 0.25);
    this.neonGlowMesh.position.set(0, 0.055, 0);
    this.neonGlowMesh.visible = this.neonHex !== null;
    if (this.neonHex !== null) {
      (this.neonGlowMesh.material as THREE.MeshBasicMaterial).color.setHex(this.neonHex);
    }

    // Place narrow apex right inside front headlight lenses, angled slightly downward onto road
    this.headlightConeLeft.position.set(-halfW, 0.56, frontZ + 0.04);
    this.headlightConeRight.position.set(halfW, 0.56, frontZ + 0.04);
    this.headlightConeLeft.rotation.set(0.055, -0.02, 0);
    this.headlightConeRight.rotation.set(0.055, 0.02, 0);

    v.model.group.add(this.activeFxGroup);
  }

  private detachActiveFxRig(): void {
    this.nitroFlameLeft.visible = false;
    this.nitroFlameRight.visible = false;
    this.headlightConeLeft.visible = false;
    this.headlightConeRight.visible = false;
    this.activeFxGroup.removeFromParent();
  }

  private applyPaintToVehicle(v: ParkedVehicle, hex: number): void {
    if (v.model.paintMaterials && v.model.paintMaterials.length > 0) {
      for (const mat of v.model.paintMaterials) {
        mat.color.setHex(hex);
      }
      return;
    }
    // Fallback for vehicles that don't yet explicitly tag paintMaterials: tint the first primary physical/glossy body mat
    const painted = new Set<THREE.Material>();
    v.model.group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mat = obj.material;
      if (mat instanceof THREE.MeshPhysicalMaterial && mat.transmission === 0 && !painted.has(mat)) {
        const lum = mat.color.r * 0.299 + mat.color.g * 0.587 + mat.color.b * 0.114;
        if (lum > 0.08) {
          mat.color.setHex(hex);
          painted.add(mat);
        }
      }
    });
  }

  private persistArcadeState(): void {
    saveArcadeState({
      paintHex: this.paintHex,
      neonHex: this.neonHex,
      turboLevel: this.turboLevel,
      bestDriftScore: this.driftState.bestScore,
    });
  }

  setVehiclePaint(hex: number): void {
    this.paintHex = hex;
    if (this.activeVehicle) {
      this.applyPaintToVehicle(this.activeVehicle, hex);
    }
    this.persistArcadeState();
  }

  setNeonColor(hex: number | null): void {
    this.neonHex = hex;
    this.neonGlowMesh.visible = hex !== null && this.activeVehicle !== null;
    if (hex !== null) {
      (this.neonGlowMesh.material as THREE.MeshBasicMaterial).color.setHex(hex);
    }
    this.persistArcadeState();
  }

  toggleHeadlights(): boolean {
    this.headlightsManualOn = !this.headlightsManualOn;
    return this.headlightsManualOn;
  }

  setTurboLevel(level: number): void {
    this.turboLevel = Math.max(0, Math.min(TURBO_TIERS.length - 1, Math.floor(level)));
    this.persistArcadeState();
  }

  getTurboLevel(): number {
    return this.turboLevel;
  }

  private exitVehicle(): void {
    if (!this.activeVehicle) return;
    const v = this.activeVehicle;
    v.speedMs = 0;
    v.y = this.y;
    const exitPos = pickSafeExitPoint(
      v.x,
      v.z,
      v.yawRad,
      [
        { rightM: -2.4, fwdM: 0 },
        { rightM: 2.4, fwdM: 0 },
        { rightM: 0, fwdM: -Math.max(3.2, VEHICLE_SPECS[v.kind].lengthM * 0.65) },
        { rightM: 0, fwdM: Math.max(3.2, VEHICLE_SPECS[v.kind].lengthM * 0.65) },
      ],
      (tx, tz) => this.world.isSolidObstacleAt(tx, tz, 0.5, this.y, v.x, v.z),
    );
    const exitSurf = resolveSurfaceElevation(
      this.y,
      this.world.sampleBridgeElevation(exitPos.x, exitPos.z, this.y),
      0,
    );
    this.x = exitPos.x;
    this.y = exitSurf.y;
    this.z = exitPos.z;
    this.verticalVel = 0;
    this.wasGrounded = true;
    this.coyoteTimer = 0.12;
    this.jumpBufferTimer = 0;
    this.detachActiveFxRig();
    this.activeVehicle = null;
    this.nitroState.active = false;
    this.driftState.isDrifting = false;
    this.driftState.score = 0;
    this.driftState.multiplier = 1;
    this.sirenActive = false;
    this.audio.setSirenActive(false);
    this.mode = 'walk';
    this.currentSpeedMs = 0;
    this.displaySpeedMs = 0;
    this.suspPitch = 0;
    this.suspRoll = 0;
    this.slipYawVel = 0;
    this.lastNearbyPrompt = `[E] Drive ${v.label}`;
    this.character.group.position.set(
      this.x,
      this.y + this.visualGroundLift(exitSurf.onDeck),
      this.z,
    );
    this.character.group.rotation.y = this.yawRad;
    this.character.group.visible = true;
    this.audio.updateEngineSound(false, 0);
  }

  toggleSiren(): boolean {
    if (!this.activeVehicle || !VEHICLE_SPECS[this.activeVehicle.kind].hasSiren) {
      this.sirenActive = false;
      this.audio.setSirenActive(false);
      return false;
    }
    this.sirenActive = !this.sirenActive;
    this.audio.setSirenActive(this.sirenActive);
    return this.sirenActive;
  }

  boardTrainById(trainId: string): boolean {
    const tr = this.trainManager.getTrainById(trainId);
    if (!tr) return false;
    if (this.activeVehicle) this.exitVehicle();
    this.ridingTrainId = trainId;
    this.mode = 'train';
    this.x = tr.x;
    this.y = 2.6;
    this.z = tr.z;
    this.yawRad = tr.headingRad;
    this.character.group.visible = false;
    this.audio.updateEngineSound(false, 0);
    return true;
  }

  private exitTrain(): void {
    if (!this.ridingTrainId) return;
    const tr = this.trainManager.getTrainById(this.ridingTrainId);
    if (tr) {
      const exitPos = pickSafeExitPoint(
        tr.x,
        tr.z,
        tr.headingRad,
        [
          { rightM: 4.4, fwdM: 0 },
          { rightM: -4.4, fwdM: 0 },
          { rightM: 5.8, fwdM: 0 },
          { rightM: -5.8, fwdM: 0 },
        ],
        (tx, tz) => this.world.isSolidObstacleAt(tx, tz, 0.55, 0, tr.x, tr.z),
      );
      this.x = exitPos.x;
      this.z = exitPos.z;
    }
    this.ridingTrainId = null;
    this.lastActiveTrainName = null;
    this.lastNearbyPrompt = null;
    this.y = 0;
    this.verticalVel = 0;
    this.mode = 'walk';
    this.currentSpeedMs = 0;
    this.displaySpeedMs = 0;
    this.character.group.position.set(this.x, 0.115, this.z);
    this.character.group.visible = true;
  }

  toggleFlyMode(): ControlMode {
    if (this.mode === 'fly') {
      this.mode = 'walk';
      const surf = resolveSurfaceElevation(
        this.y,
        this.world.sampleBridgeElevation(this.x, this.z, this.y),
        0,
      );
      this.y = surf.y;
      this.verticalVel = 0;
      this.character.group.position.set(this.x, this.y + this.visualGroundLift(surf.onDeck), this.z);
      this.character.group.visible = true;
    } else {
      if (this.activeVehicle) this.exitVehicle();
      if (this.ridingTrainId) this.exitTrain();
      this.mode = 'fly';
      this.character.group.visible = false;
      this.audio.updateEngineSound(false, 0);
    }
    return this.mode;
  }

  teleportToLatLon(lat: number, lon: number): void {
    const raw = latLonToLocal(lat, lon);
    const road =
      this.mode !== 'fly' ? this.world.findNearestDrivableRoadPoint(raw.x, raw.z, 220) : null;
    const tx = road ? road.x : raw.x;
    const tz = road ? road.z : raw.z;
    const tyaw = road ? road.yawRad : this.yawRad;
    const surf = this.sampleSurfaceForGroundRoad(tx, tz);
    const ty = surf.y;
    const visY = ty + this.visualGroundLift(surf.onBridge);

    if (this.mode === 'train') this.exitTrain();
    if (this.mode === 'drive' && this.activeVehicle) {
      this.activeVehicle.x = tx;
      this.activeVehicle.y = ty;
      this.activeVehicle.z = tz;
      this.activeVehicle.yawRad = tyaw;
      this.activeVehicle.speedMs = 0;
      this.activeVehicle.steerAngle = 0;
      this.activeVehicle.model.group.position.set(tx, visY, tz);
      this.activeVehicle.model.group.rotation.set(0, tyaw, 0);
    }
    this.x = tx;
    this.y = ty;
    this.z = tz;
    this.yawRad = tyaw;
    this.verticalVel = 0;
    this.currentSpeedMs = 0;
    this.displaySpeedMs = 0;
    this.prevDriveSpeedMs = 0;
    this.suspPitch = 0;
    this.suspRoll = 0;
    this.slipYawVel = 0;
    this.character.group.position.set(tx, visY, tz);
    this.character.group.rotation.y = tyaw;
  }

  handleInteractPress(): void {
    this.audio.unlock();
    if (this.mode === 'drive') {
      this.exitVehicle();
      return;
    }
    if (this.mode === 'train') {
      this.exitTrain();
      return;
    }
    if (this.mode === 'fly') {
      this.toggleFlyMode();
      return;
    }

    // Check nearby drivable parked vehicle or moving NPC traffic vehicle (GTA carjacking!)
    let nearestV: ParkedVehicle | null = null;
    let nearestParkedDist = 6.5;
    for (const v of this.parkedVehicles) {
      const d = Math.hypot(v.x - this.x, v.z - this.z);
      if (d < nearestParkedDist) {
        nearestParkedDist = d;
        nearestV = v;
      }
    }

    const hijackTarget = this.trafficManager?.findNearestHijackable(this.x, this.z, 7.8) ?? null;
    const hijackDist = hijackTarget
      ? Math.hypot(hijackTarget.x - this.x, hijackTarget.z - this.z)
      : Infinity;

    if (hijackTarget && (!nearestV || hijackDist < nearestParkedDist)) {
      const stolen = this.trafficManager?.hijackAgent(hijackTarget.id, (tx, tz) =>
        this.world.isSolidObstacleAt(tx, tz, 0.45, this.y, hijackTarget.x, hijackTarget.z),
      );
      if (stolen) {
        stolen.model.group.rotation.order = 'YXZ';
        this.rootGroup.add(stolen.model.group);
        const rawY = stolen.model.group.position.y;
        const normalizedY = rawY < 0.35 ? 0 : Math.max(0, rawY - 0.14);
        const adopted: ParkedVehicle = {
          id: `hijacked_${stolen.kind}_${Date.now()}`,
          kind: stolen.kind,
          label: VEHICLE_SPECS[stolen.kind].label,
          x: stolen.x,
          y: normalizedY,
          z: stolen.z,
          yawRad: stolen.yawRad,
          speedMs: 4.5,
          steerAngle: 0,
          health: 100,
          model: stolen.model,
        };
        this.parkedVehicles.push(adopted);
        this.enterVehicle(adopted);
        adopted.speedMs = 4.5;
        this.displaySpeedMs = 4.5;
        this.audio.playCarStealSound();
        this.callbacks?.onVehicleHijacked?.(adopted.label, adopted.kind, stolen.wasPoliceOrVip);
        return;
      }
    }

    if (nearestV) {
      this.enterVehicle(nearestV);
      return;
    }

    // Check nearby Local or Express train at station / track
    const nearTrain: ActiveTrainTelemetry | null = this.trainManager.findNearestBoardableTrain(
      this.x,
      this.z,
      26,
    );
    if (nearTrain) {
      this.boardTrainById(nearTrain.id);
    }
  }

  update(
    dt: number,
    keys: Set<string>,
    cameraYawRad: number,
    isNightOrSunset: boolean,
  ): PlayerStateSnapshot {
    this.policePulse += dt * (this.sirenActive ? 14 : 7);

    // Update vehicle headlights & police/ambulance/fire strobes
    for (const v of this.parkedVehicles) {
      v.model.headlights.color.setHex(isNightOrSunset ? 0xffffff : 0xfef9c3);
      if (v.model.policeLightBar) {
        const isThisActiveSiren = this.activeVehicle === v && this.sirenActive;
        const speedMult = isThisActiveSiren ? 1.8 : 1.0;
        const flash = Math.sin(this.policePulse * speedMult) > 0;
        v.model.policeLightBar.red.color.setHex(flash ? 0xff2222 : 0x450a0a);
        v.model.policeLightBar.blue.color.setHex(flash ? 0x1e3a8a : 0x38bdf8);
      }
    }

    if (this.mode === 'train' && this.ridingTrainId) {
      const tr = this.trainManager.getTrainById(this.ridingTrainId);
      if (tr) {
        this.x = tr.x;
        this.y = 2.6;
        this.z = tr.z;
        this.yawRad = tr.headingRad;
        this.currentSpeedMs = tr.speedKmh / 3.6;
        this.lastActiveTrainName = tr.name;
        this.lastNearbyPrompt = `[E] Exit ${tr.name}`;
        return {
          mode: 'train',
          x: this.x,
          y: this.y,
          z: this.z,
          yawRad: this.yawRad,
          speedKmh: tr.speedKmh,
          activeVehicleKind: null,
          activeVehicleLabel: null,
          activeVehicleHasSiren: false,
          sirenActive: false,
          vehicleHealth: 100,
          activeTrainName: tr.name,
          nearbyPrompt: this.lastNearbyPrompt,
        };
      }
      this.exitTrain();
    }

    if (this.mode === 'drive' && this.activeVehicle) {
      const v = this.activeVehicle;
      const spec = VEHICLE_SPECS[v.kind];

      let throttle = 0;
      if (keys.has('KeyW') || keys.has('ArrowUp')) throttle += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) throttle -= 1;

      let steerInput = 0;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) steerInput += 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) steerInput -= 1;

      const braking = keys.has('Space');
      if (keys.has('KeyH')) {
        if (this.callbacks?.onHornPressed) {
          this.callbacks.onHornPressed();
        } else {
          this.audio.playVehicleHorn();
        }
        keys.delete('KeyH');
      }
      if (keys.has('KeyG') && spec.hasSiren) {
        this.toggleSiren();
        keys.delete('KeyG');
      }

      const wantBoost = keys.has('ShiftLeft') || keys.has('ShiftRight');
      const turbo = TURBO_TIERS[this.turboLevel] ?? TURBO_TIERS[0];
      this.nitroState = stepNitroState(
        this.nitroState,
        wantBoost,
        throttle,
        v.speedMs,
        this.driftState.isDrifting,
        dt,
      );
      const boost = this.nitroState.active;
      const effMaxMs = spec.maxSpeedMs * turbo.maxSpeedMult * (boost ? 1.15 : 1.0);
      const effAccelMs2 = spec.accelMs2 * turbo.accelMult * (boost ? 1.32 : 1.0);
      v.speedMs = applyVehicleLongitudinalPhysics(
        v.speedMs,
        throttle,
        braking,
        boost,
        effMaxMs,
        effAccelMs2,
        dt,
        this.wetGripFactor,
      );
      if (v.model.brakeLights) {
        v.model.brakeLights.color.setHex(braking || throttle < 0 ? 0xff2a22 : 0x7f1d1d);
      }

      // Twin Nitro exhaust flame cones flicker behind tailpipes while boosting
      this.nitroFlameLeft.visible = boost;
      this.nitroFlameRight.visible = boost;
      if (boost) {
        const flicker = 0.8 + Math.sin(this.policePulse * 6.5) * 0.25;
        this.nitroFlameLeft.scale.set(0.95, 0.95, flicker);
        this.nitroFlameRight.scale.set(0.95, 0.95, 0.85 + Math.cos(this.policePulse * 7.1) * 0.22);
      }

      // Update active headlight beam cones & front lenses
      const lightsActive = isNightOrSunset || this.headlightsManualOn;
      this.lastHeadlightsActive = lightsActive;
      this.headlightConeLeft.visible = lightsActive;
      this.headlightConeRight.visible = lightsActive;
      v.model.headlights.color.setHex(lightsActive ? 0xffffff : 0xfef9c3);

      v.steerAngle = THREE.MathUtils.damp(v.steerAngle, steerInput * 0.48, braking ? 11.5 : 8.5, dt);
      const speedFactor = computeSteeringSpeedFactor(v.speedMs);
      const dirSign = v.speedMs >= -0.2 ? 1 : -1;
      const driftBoost = braking && Math.abs(v.speedMs) > 6.5 ? 1.32 : 1.0;
      const wetTurnScale = 0.88 + 0.12 * this.wetGripFactor;
      const targetYawRate = v.steerAngle * 3.05 * speedFactor * driftBoost * wetTurnScale * dirSign;
      this.slipYawVel = THREE.MathUtils.damp(
        this.slipYawVel,
        targetYawRate,
        braking ? 6.5 : 10.5 * this.wetGripFactor + 2.0,
        dt,
      );
      v.yawRad += this.slipYawVel * dt;

      const prevX = v.x;
      const prevZ = v.z;
      const moveX = Math.sin(v.yawRad) * v.speedMs * dt;
      const moveZ = Math.cos(v.yawRad) * v.speedMs * dt;
      const nextX = v.x + moveX;
      const nextZ = v.z + moveZ;

      // Physically accurate y-aware collision against OSM buildings, trees/props, bollards, benches,
      // rail fences, bridge piers, ramp walls, parapets, and other parked fleet vehicles
      const colRadius = spec.widthM * 0.5;
      const hitParked = this.isBlockedByParkedVehicles(nextX, nextZ, colRadius, this.y, v.id);
      const blocked =
        hitParked !== null ||
        this.world.isSolidObstacleAt(nextX, nextZ, colRadius, this.y, prevX, prevZ);

      if (this.crashCooldown > 0) this.crashCooldown = Math.max(0, this.crashCooldown - dt);
      if (this.damageSmokeTimer > 0 || v.health <= 62) {
        if (this.damageSmokeTimer > 0) {
          this.damageSmokeTimer = Math.max(0, this.damageSmokeTimer - dt);
        }
        this.smokeAccum += dt;
        const interval = v.health <= 38 ? 0.11 : 0.18;
        if (this.smokeAccum >= interval) {
          this.smokeAccum = 0;
          const hoodX = v.x + Math.sin(v.yawRad) * (spec.lengthM * 0.34);
          const hoodZ = v.z + Math.cos(v.yawRad) * (spec.lengthM * 0.34);
          this.effectsManager?.spawnSmokePuff(hoodX, this.y + 1.0, hoodZ);
        }
      }

      if (!blocked) {
        v.x = nextX;
        v.z = nextZ;
      } else {
        if (hitParked) {
          // Separate gently off the parked car along radial normal
          const pdx = v.x - hitParked.x;
          const pdz = v.z - hitParked.z;
          const pDist = Math.hypot(pdx, pdz) || 1;
          const pMin = colRadius + Math.max(0.85, VEHICLE_SPECS[hitParked.kind].widthM * 0.52);
          if (pDist < pMin) {
            const sepX = hitParked.x + (pdx / pDist) * (pMin + 0.02);
            const sepZ = hitParked.z + (pdz / pDist) * (pMin + 0.02);
            if (!this.world.isSolidObstacleAt(sepX, sepZ, colRadius, this.y, v.x, v.z)) {
              v.x = sepX;
              v.z = sepZ;
            }
          }
        }
        if (Math.abs(v.speedMs) > 4.5 && this.crashCooldown <= 0) {
          const intensity = THREE.MathUtils.clamp(Math.abs(v.speedMs) / 14, 0.45, 1.8);
          const dmg = applyImpactDamage(v.health, intensity);
          v.health = dmg.health;
          this.effectsManager?.spawnCollisionBurst(nextX, this.y + 0.85, nextZ, intensity);
          this.damageSmokeTimer = Math.max(this.damageSmokeTimer, intensity * 3.2);
          this.crashCooldown = 0.45;
          this.callbacks?.onVehicleCrash?.(nextX, nextZ, intensity, hitParked?.kind === 'police');
        }
        // Smooth radial deflection sliding instead of dead-stopping against diagonal walls
        const slide = this.tryDeflectStep(prevX, prevZ, moveX, moveZ, colRadius, this.y, v.id);
        if (slide) {
          v.x = slide.x;
          v.z = slide.z;
          v.speedMs *= Math.max(0.38, slide.movedRatio * 0.78);
        } else {
          v.speedMs = resolveBlockedSpeedMs(v.speedMs);
        }
      }

      // Check live y-aware vehicle-vs-vehicle collisions against Mumbai traffic & VIP convoys
      const trafficHit = this.trafficManager?.checkAndApplyVehicleCollision(
        v.x,
        v.z,
        v.speedMs,
        v.yawRad,
        colRadius,
        this.y,
        (tx, tz, r, ty, px, pz) => this.isAnyObstacleAt(tx, tz, r, ty, px, pz, v.id),
      );
      if (trafficHit?.collided) {
        // Push player vehicle cleanly apart along collision normal so cars never clip/ghost together
        const sep = Math.min(1.6, Math.max(0, trafficHit.overlap));
        if (sep > 0.01) {
          const sx = v.x - trafficHit.nx * sep;
          const sz = v.z - trafficHit.nz * sep;
          if (!this.isAnyObstacleAt(sx, sz, colRadius, this.y, v.x, v.z, v.id)) {
            v.x = sx;
            v.z = sz;
          }
        }
        v.speedMs *= 0.42;
        if (this.crashCooldown <= 0) {
          const dmg = applyImpactDamage(v.health, trafficHit.intensity);
          v.health = dmg.health;
          this.crashCooldown = 0.42;
          this.effectsManager?.spawnCollisionBurst(
            trafficHit.impactX,
            this.y + 0.85,
            trafficHit.impactZ,
            trafficHit.intensity,
          );
          this.damageSmokeTimer = Math.max(this.damageSmokeTimer, trafficHit.intensity * 4.2);
          this.callbacks?.onVehicleCrash?.(
            trafficHit.impactX,
            trafficHit.impactZ,
            trafficHit.intensity,
            trafficHit.hitPoliceOrVip,
          );
        }
      }

      // Check y-aware vehicle vs NPC Pedestrians & Traffic Police Officers
      const pedHit = this.trafficManager?.checkAndApplyPedestrianCollision(
        v.x,
        v.z,
        v.speedMs,
        v.yawRad,
        colRadius,
        true,
        this.y,
      );
      if (pedHit?.hit) {
        v.speedMs *= 0.85;
        this.effectsManager?.spawnCollisionBurst(
          pedHit.impactX,
          this.y + 0.75,
          pedHit.impactZ,
          pedHit.intensity,
        );
        this.callbacks?.onPedestrianHit?.(
          pedHit.impactX,
          pedHit.impactZ,
          pedHit.intensity,
          pedHit.hitPoliceOfficer,
          pedHit.label,
        );
      }

      // Two-axle bridge surface resolution (never snaps ground cars up onto overhead flyovers!)
      const fx = Math.sin(v.yawRad);
      const fz = Math.cos(v.yawRad);
      const halfWb = Math.max(0.95, spec.lengthM * 0.34);
      const centerSurf = resolveSurfaceElevation(
        this.y,
        this.world.sampleBridgeElevation(v.x, v.z, this.y),
        0.14,
      );
      const frontSurf = resolveSurfaceElevation(
        this.y,
        this.world.sampleBridgeElevation(v.x + fx * halfWb, v.z + fz * halfWb, this.y),
        0.14,
      );
      const rearSurf = resolveSurfaceElevation(
        this.y,
        this.world.sampleBridgeElevation(v.x - fx * halfWb, v.z - fz * halfWb, this.y),
        0.14,
      );

      let targetDeckY = centerSurf.y;
      let slopePitch = 0;
      if (frontSurf.onDeck || rearSurf.onDeck) {
        const axleAvgY = (frontSurf.y + rearSurf.y) * 0.5;
        // Never allow either axle average to dip under the center road deck on convex crests
        targetDeckY = centerSurf.onDeck ? Math.max(axleAvgY, centerSurf.y - 0.04) : axleAvgY;
        // Negative rotation.x lifts +Z nose upward under YXZ Euler order
        slopePitch = THREE.MathUtils.clamp(
          -Math.atan2(frontSurf.y - rearSurf.y, halfWb * 2),
          -0.32,
          0.32,
        );
      }
      const onAnyBridgeDeck = centerSurf.onDeck || frontSurf.onDeck || rearSurf.onDeck;
      const dampedDeckY = THREE.MathUtils.damp(this.y, targetDeckY, 26, dt);
      // Hard floor on bridge decks: tires always stay ON TOP of the asphalt, never sinking inside
      const deckY = onAnyBridgeDeck ? Math.max(dampedDeckY, targetDeckY - 0.06) : dampedDeckY;

      // Dynamic suspension squat (throttle), dive (braking), and cornering body roll
      const accelMs2 = dt > 0.001 ? (v.speedMs - this.prevDriveSpeedMs) / dt : 0;
      this.prevDriveSpeedMs = v.speedMs;
      const targetSuspPitch = THREE.MathUtils.clamp(-accelMs2 * 0.0075, -0.065, 0.075);
      const targetSuspRoll = THREE.MathUtils.clamp(
        v.steerAngle * speedFactor * Math.abs(v.speedMs) * 0.009 * dirSign,
        -0.085,
        0.085,
      );
      this.suspPitch = THREE.MathUtils.damp(this.suspPitch, targetSuspPitch, 8.5, dt);
      this.suspRoll = THREE.MathUtils.damp(this.suspRoll, targetSuspRoll, 9.0, dt);

      const roadVisualLift = onAnyBridgeDeck ? 0 : 0.115;
      v.y = deckY;
      v.model.group.rotation.order = 'YXZ';
      v.model.group.position.set(v.x, deckY + roadVisualLift, v.z);
      v.model.group.rotation.y = v.yawRad;
      v.model.group.rotation.x = THREE.MathUtils.damp(
        v.model.group.rotation.x,
        slopePitch + this.suspPitch,
        12,
        dt,
      );
      v.model.group.rotation.z = this.suspRoll;
      if (v.model.wavingArm) {
        v.model.wavingArm.rotation.z = -0.35 + Math.sin(this.policePulse * 0.45) * 0.32;
      }

      // Spin wheels using exact vehicle wheel radius & pivot front steering knuckles
      const wheelRadiusM = getWheelRadiusM(v.kind);
      const wheelSpin = (v.speedMs * dt) / wheelRadiusM;
      for (const w of v.model.wheels) {
        w.rotation.x += wheelSpin;
      }
      for (const pivot of v.model.frontSteerPivots) {
        pivot.rotation.y = v.steerAngle * 0.72;
      }

      const measuredMs = computeGroundSpeedMs(prevX, prevZ, v.x, v.z, dt);
      this.displaySpeedMs = smoothSpeedMs(this.displaySpeedMs, measuredMs, dt, 10);

      this.x = v.x;
      this.y = deckY;
      this.z = v.z;
      this.yawRad = v.yawRad;
      this.currentSpeedMs = v.speedMs;

      const speedKmh = msToKmh(this.displaySpeedMs);
      this.audio.updateEngineSound(true, speedKmh);

      // Update live automatic transmission gear & tachometer RPM reading
      const reading = computeGearAndRpm(v.speedMs, spec.maxSpeedMs * turbo.maxSpeedMult, boost);
      this.currentGear = reading.gear;
      this.currentRpm01 = reading.rpm01;

      // Evaluate live street drift combo + bank cash payouts cleanly when straightening out
      const driftRes = stepDriftCombo(
        this.driftState,
        speedKmh,
        Math.abs(v.steerAngle),
        Math.abs(this.slipYawVel),
        braking,
        Boolean(blocked || trafficHit?.collided),
        dt,
      );
      this.driftState = driftRes.next;
      if (driftRes.bankedScore > 0) {
        if (driftRes.newRecord) this.persistArcadeState();
        this.callbacks?.onDriftBanked?.(driftRes.bankedScore, driftRes.rewardInr, driftRes.newRecord);
      }
      if (this.driftState.isDrifting) {
        this.driftSmokeAccum += dt;
        if (this.driftSmokeAccum >= 0.08) {
          this.driftSmokeAccum = 0;
          const rx = v.x - Math.sin(v.yawRad) * (spec.lengthM * 0.36);
          const rz = v.z - Math.cos(v.yawRad) * (spec.lengthM * 0.36);
          const sideX = Math.cos(v.yawRad) * (spec.widthM * 0.34);
          const sideZ = -Math.sin(v.yawRad) * (spec.widthM * 0.34);
          this.effectsManager?.spawnSmokePuff(rx + sideX, this.y + 0.16, rz + sideZ);
          this.effectsManager?.spawnSmokePuff(rx - sideX, this.y + 0.16, rz - sideZ);
        }
      }

      const drivePrompt = spec.hasSiren
        ? `[E] Exit ${v.label} · [G] ${this.sirenActive ? 'Siren Off' : 'Siren On'} · [H] Horn`
        : `[E] Exit ${v.label} · [H] Horn`;
      this.lastNearbyPrompt = drivePrompt;
      this.lastActiveTrainName = null;
      return {
        mode: 'drive',
        x: this.x,
        y: deckY + spec.seatHeightM,
        z: this.z,
        yawRad: this.yawRad,
        speedKmh,
        activeVehicleKind: v.kind,
        activeVehicleLabel: v.label,
        activeVehicleHasSiren: Boolean(spec.hasSiren),
        sirenActive: this.sirenActive,
        vehicleHealth: v.health,
        activeTrainName: null,
        nearbyPrompt: drivePrompt,
        nitro: Math.round(this.nitroState.amount),
        isBoosting: boost,
        gear: this.currentGear,
        rpm01: this.currentRpm01,
        headlightsOn: this.lastHeadlightsActive,
        paintHex: this.paintHex,
        neonHex: this.neonHex,
        turboLevel: this.turboLevel,
        isDrifting: this.driftState.isDrifting,
        driftScore: Math.round(this.driftState.score),
        driftMultiplier: this.driftState.multiplier,
        bestDriftScore: this.driftState.bestScore,
      };
    }

    if (this.mode === 'walk') {
      this.audio.updateEngineSound(false, 0);
      let moveFwd = 0;
      let moveRight = 0;
      if (keys.has('KeyW') || keys.has('ArrowUp')) moveFwd += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) moveFwd -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) moveRight += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) moveRight -= 1;

      const prevWalkX = this.x;
      const prevWalkZ = this.z;
      const sprinting = keys.has('ShiftLeft') || keys.has('ShiftRight');
      // Realistic human walking (1.6 m/s ≈ 6 km/h) and sprinting (5.6 m/s ≈ 20 km/h)
      const targetWalkSpeed = moveFwd !== 0 || moveRight !== 0 ? (sprinting ? 5.6 : 1.6) : 0;
      this.currentSpeedMs = THREE.MathUtils.damp(this.currentSpeedMs, targetWalkSpeed, 12, dt);

      if (moveFwd !== 0 || moveRight !== 0) {
        const fwdX = -Math.sin(cameraYawRad);
        const fwdZ = -Math.cos(cameraYawRad);
        const rightX = Math.cos(cameraYawRad);
        const rightZ = -Math.sin(cameraYawRad);

        const dirX = fwdX * moveFwd + rightX * moveRight;
        const dirZ = fwdZ * moveFwd + rightZ * moveRight;
        const mag = Math.hypot(dirX, dirZ) || 1;
        const nx = dirX / mag;
        const nz = dirZ / mag;

        const targetYaw = Math.atan2(nx, nz);
        // Shortest-angle yaw damping
        let diff = targetYaw - this.yawRad;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.yawRad += diff * Math.min(1, 14 * dt);

        const moveX = nx * this.currentSpeedMs * dt;
        const moveZ = nz * this.currentSpeedMs * dt;
        const stepX = this.x + moveX;
        const stepZ = this.z + moveZ;

        if (!this.isAnyObstacleAt(stepX, stepZ, 0.45, this.y, prevWalkX, prevWalkZ)) {
          this.x = stepX;
          this.z = stepZ;
        } else {
          const slide = this.tryDeflectStep(prevWalkX, prevWalkZ, moveX, moveZ, 0.45, this.y);
          if (slide) {
            this.x = slide.x;
            this.z = slide.z;
          }
        }

        // Physical y-aware bump against NPC pedestrians when sprinting on foot
        const walkBump = this.trafficManager?.checkAndApplyPedestrianCollision(
          this.x,
          this.z,
          this.currentSpeedMs,
          this.yawRad,
          0.45,
          false,
          this.y,
        );
        if (walkBump?.hit) {
          this.callbacks?.onPedestrianHit?.(
            walkBump.impactX,
            walkBump.impactZ,
            walkBump.intensity,
            walkBump.hitPoliceOfficer,
            walkBump.label,
          );
        }
      }

      // Ground elevation stays at y = 0 when walking UNDERNEATH elevated bridges, climbs smoothly onto ramps
      const walkSurf = resolveSurfaceElevation(
        this.y,
        this.world.sampleBridgeElevation(this.x, this.z, this.y),
        0,
      );
      const groundFloorY = walkSurf.y;
      const spaceDown = keys.has('Space');
      const freshJumpPress = spaceDown && !this.jumpWasDown;
      this.jumpWasDown = spaceDown;

      const onGroundNow = this.y <= groundFloorY + 0.08;
      if (onGroundNow) {
        this.coyoteTimer = 0.12;
      } else {
        this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
      }
      if (freshJumpPress) {
        this.jumpBufferTimer = 0.11;
      } else {
        this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
      }
      if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
        this.verticalVel = 6.7;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
      }
      this.verticalVel -= 18.8 * dt;
      this.y = Math.max(groundFloorY, this.y + this.verticalVel * dt);
      const landedThisFrame = !this.wasGrounded && this.y <= groundFloorY + 0.04;
      if (landedThisFrame) {
        this.landingSquash = Math.min(0.11, Math.abs(this.verticalVel) * 0.012);
      }
      if (this.y === groundFloorY && this.verticalVel < 0) this.verticalVel = 0;
      this.wasGrounded = this.y <= groundFloorY + 0.06;
      this.landingSquash = THREE.MathUtils.damp(this.landingSquash, 0, 14, dt);

      // Handle on-foot melee fighting (attacks dispatched immediately via triggerFightAttack, KeyK hold guards)
      const guardHeld = keys.has('KeyK');
      this.combatState = stepCombatState(this.combatState, dt, guardHeld);
      const combatPose = evaluatePlayerCombatPose(this.combatState);

      if (combatPose.lungeSpeedMs > 0) {
        const lx = Math.sin(this.yawRad) * combatPose.lungeSpeedMs * dt;
        const lz = Math.cos(this.yawRad) * combatPose.lungeSpeedMs * dt;
        if (!this.isAnyObstacleAt(this.x + lx, this.z + lz, 0.45, this.y, this.x, this.z)) {
          this.x += lx;
          this.z += lz;
        }
      }

      if (combatPose.isHitWindow && !this.combatState.hitChecked) {
        this.combatState.hitChecked = true;
        const strike = this.trafficManager?.performPlayerMeleeStrike(
          this.x,
          this.z,
          this.yawRad,
          2.45,
          combatPose.power,
          this.y,
        );
        if (strike?.hit) {
          this.effectsManager?.spawnFightImpact(strike.impactX, this.y + 1.32, strike.impactZ);
          this.audio.playFightPunchImpact(0.6);
          this.audio.speakStreetVoice(strike.hitPolice ? 'police' : 'fight', 4.5);
          this.callbacks?.onPedestrianHit?.(
            strike.impactX,
            strike.impactZ,
            strike.intensity,
            strike.hitPolice,
            strike.label,
          );
        }
      }

      // Animate arms, legs & natural torso sway using ACTUAL moved speed (never runs in place against walls!)
      const actualWalkMs = computeGroundSpeedMs(prevWalkX, prevWalkZ, this.x, this.z, dt);
      const isGrounded = this.y <= groundFloorY + 0.08;
      let walkBobY = 0;
      if (this.combatState.move !== 'none') {
        this.character.leftArm.rotation.x = combatPose.leftArmX;
        this.character.leftArm.rotation.z = combatPose.leftArmZ;
        this.character.rightArm.rotation.x = combatPose.rightArmX;
        this.character.rightArm.rotation.z = combatPose.rightArmZ;
        this.character.leftLeg.rotation.x = combatPose.leftLegX;
        this.character.rightLeg.rotation.x = combatPose.rightLegX;
        if (this.character.torsoPivot) {
          this.character.torsoPivot.rotation.x = combatPose.torsoLeanX;
          this.character.torsoPivot.rotation.y = combatPose.torsoTwistY;
          this.character.torsoPivot.rotation.z = 0;
        }
      } else if (!isGrounded) {
        // Athletic airborne jump/fall pose instead of freezing ramrod-straight
        const rising = this.verticalVel > 0.2;
        const tuck = rising ? 0.52 : 0.28;
        this.character.leftLeg.rotation.x = THREE.MathUtils.damp(this.character.leftLeg.rotation.x, -tuck, 12, dt);
        this.character.rightLeg.rotation.x = THREE.MathUtils.damp(this.character.rightLeg.rotation.x, tuck * 0.65, 12, dt);
        this.character.leftArm.rotation.x = THREE.MathUtils.damp(this.character.leftArm.rotation.x, rising ? -0.95 : -0.45, 12, dt);
        this.character.rightArm.rotation.x = THREE.MathUtils.damp(this.character.rightArm.rotation.x, rising ? -0.55 : -0.85, 12, dt);
        this.character.leftArm.rotation.z = THREE.MathUtils.damp(this.character.leftArm.rotation.z, 0.24, 12, dt);
        this.character.rightArm.rotation.z = THREE.MathUtils.damp(this.character.rightArm.rotation.z, -0.24, 12, dt);
        if (this.character.torsoPivot) {
          this.character.torsoPivot.rotation.x = THREE.MathUtils.damp(this.character.torsoPivot.rotation.x, rising ? 0.16 : 0.08, 10, dt);
          this.character.torsoPivot.rotation.z = THREE.MathUtils.damp(this.character.torsoPivot.rotation.z, 0, 10, dt);
          this.character.torsoPivot.rotation.y = THREE.MathUtils.damp(this.character.torsoPivot.rotation.y, 0, 10, dt);
        }
      } else if (actualWalkMs > 0.35 && isGrounded) {
        const speedNorm = Math.min(1.15, actualWalkMs / (sprinting ? 5.2 : 1.7));
        this.walkCycle += dt * (sprinting ? 14 : 8.5) * Math.max(0.45, speedNorm);
        const swing = Math.sin(this.walkCycle) * (sprinting ? 0.8 : 0.52) * Math.min(1, speedNorm);
        walkBobY = Math.abs(Math.sin(this.walkCycle)) * (sprinting ? 0.065 : 0.032) * Math.min(1, speedNorm);
        this.character.leftLeg.rotation.x = swing;
        this.character.rightLeg.rotation.x = -swing;
        this.character.leftArm.rotation.x = -swing * 0.85;
        this.character.rightArm.rotation.x = swing * 0.85;
        this.character.leftArm.rotation.z = THREE.MathUtils.damp(this.character.leftArm.rotation.z, 0, 12, dt);
        this.character.rightArm.rotation.z = THREE.MathUtils.damp(this.character.rightArm.rotation.z, 0, 12, dt);
        if (this.character.torsoPivot) {
          this.character.torsoPivot.rotation.x = THREE.MathUtils.damp(
            this.character.torsoPivot.rotation.x,
            sprinting ? 0.14 : 0.04,
            10,
            dt,
          );
          this.character.torsoPivot.rotation.z = Math.sin(this.walkCycle) * 0.04;
          this.character.torsoPivot.rotation.y = Math.sin(this.walkCycle) * 0.065;
        }
      } else {
        this.character.leftLeg.rotation.x = THREE.MathUtils.damp(this.character.leftLeg.rotation.x, 0, 12, dt);
        this.character.rightLeg.rotation.x = THREE.MathUtils.damp(this.character.rightLeg.rotation.x, 0, 12, dt);
        this.character.leftArm.rotation.x = THREE.MathUtils.damp(this.character.leftArm.rotation.x, 0, 12, dt);
        this.character.rightArm.rotation.x = THREE.MathUtils.damp(this.character.rightArm.rotation.x, 0, 12, dt);
        this.character.leftArm.rotation.z = THREE.MathUtils.damp(this.character.leftArm.rotation.z, 0, 12, dt);
        this.character.rightArm.rotation.z = THREE.MathUtils.damp(this.character.rightArm.rotation.z, 0, 12, dt);
        if (this.character.torsoPivot) {
          this.character.torsoPivot.rotation.x = THREE.MathUtils.damp(this.character.torsoPivot.rotation.x, 0, 10, dt);
          this.character.torsoPivot.rotation.z = THREE.MathUtils.damp(this.character.torsoPivot.rotation.z, 0, 10, dt);
          this.character.torsoPivot.rotation.y = THREE.MathUtils.damp(this.character.torsoPivot.rotation.y, 0, 10, dt);
        }
      }

      const walkVisualLift = this.visualGroundLift(walkSurf.onDeck);
      this.character.group.position.set(this.x, this.y + walkVisualLift + walkBobY - this.landingSquash, this.z);
      this.character.group.rotation.y = this.yawRad;

      // Check nearby vehicle / hijackable NPC traffic / train interaction prompt
      let nearbyPrompt: string | null = null;
      let bestDist = 6.5;
      for (const v of this.parkedVehicles) {
        const d = Math.hypot(v.x - this.x, v.z - this.z);
        if (d < bestDist) {
          bestDist = d;
          nearbyPrompt = `[E] Drive ${v.label}`;
        }
      }
      const hijackTarget = this.trafficManager?.findNearestHijackable(this.x, this.z, 7.8) ?? null;
      if (hijackTarget) {
        const hd = Math.hypot(hijackTarget.x - this.x, hijackTarget.z - this.z);
        if (hd < bestDist || !nearbyPrompt) {
          nearbyPrompt = `[E] Steal ${VEHICLE_SPECS[hijackTarget.kind].label}`;
        }
      }
      if (!nearbyPrompt) {
        const tr = this.trainManager.findNearestBoardableTrain(this.x, this.z, 26);
        if (tr) nearbyPrompt = `[E] Board ${tr.name}`;
      }

      const measuredWalkMs = computeGroundSpeedMs(prevWalkX, prevWalkZ, this.x, this.z, dt);
      this.displaySpeedMs = smoothSpeedMs(this.displaySpeedMs, measuredWalkMs, dt, 10);

      this.lastNearbyPrompt = nearbyPrompt;
      this.lastActiveTrainName = null;
      return {
        mode: 'walk',
        x: this.x,
        y: this.y,
        z: this.z,
        yawRad: this.yawRad,
        speedKmh: msToKmh(this.displaySpeedMs),
        activeVehicleKind: null,
        activeVehicleLabel: null,
        activeVehicleHasSiren: false,
        sirenActive: false,
        vehicleHealth: 100,
        activeTrainName: null,
        nearbyPrompt,
      };
    }

    this.lastNearbyPrompt = '[F] Return to Street Mode';
    this.lastActiveTrainName = null;
    return {
      mode: 'fly',
      x: this.x,
      y: this.y,
      z: this.z,
      yawRad: this.yawRad,
      speedKmh: 0,
      activeVehicleKind: null,
      activeVehicleLabel: null,
      activeVehicleHasSiren: false,
      sirenActive: false,
      vehicleHealth: 100,
      activeTrainName: null,
      nearbyPrompt: this.lastNearbyPrompt,
    };
  }

  /** Returns a pure, side-effect-free snapshot of player/vehicle state for telemetry, minimap & camera. */
  getStateSnapshot(): PlayerStateSnapshot {
    if (this.mode === 'train' && this.ridingTrainId) {
      const tr = this.trainManager.getTrainById(this.ridingTrainId);
      if (tr) {
        return {
          mode: 'train',
          x: tr.x,
          y: 2.6,
          z: tr.z,
          yawRad: tr.headingRad,
          speedKmh: tr.speedKmh,
          activeVehicleKind: null,
          activeVehicleLabel: null,
          activeVehicleHasSiren: false,
          sirenActive: false,
          vehicleHealth: 100,
          activeTrainName: tr.name,
          nearbyPrompt: `[E] Exit ${tr.name}`,
        };
      }
    }
    if (this.mode === 'drive' && this.activeVehicle) {
      const v = this.activeVehicle;
      const spec = VEHICLE_SPECS[v.kind];
      return {
        mode: 'drive',
        x: this.x,
        y: this.y + spec.seatHeightM,
        z: this.z,
        yawRad: this.yawRad,
        speedKmh: msToKmh(this.displaySpeedMs),
        activeVehicleKind: v.kind,
        activeVehicleLabel: v.label,
        activeVehicleHasSiren: Boolean(spec.hasSiren),
        sirenActive: this.sirenActive,
        vehicleHealth: v.health,
        activeTrainName: null,
        nearbyPrompt: this.lastNearbyPrompt,
        nitro: Math.round(this.nitroState.amount),
        isBoosting: this.nitroState.active,
        gear: this.currentGear,
        rpm01: this.currentRpm01,
        headlightsOn: this.lastHeadlightsActive,
        paintHex: this.paintHex,
        neonHex: this.neonHex,
        turboLevel: this.turboLevel,
        isDrifting: this.driftState.isDrifting,
        driftScore: Math.round(this.driftState.score),
        driftMultiplier: this.driftState.multiplier,
        bestDriftScore: this.driftState.bestScore,
      };
    }
    return {
      mode: this.mode,
      x: this.x,
      y: this.y,
      z: this.z,
      yawRad: this.yawRad,
      speedKmh: this.mode === 'fly' ? 0 : msToKmh(this.displaySpeedMs),
      activeVehicleKind: null,
      activeVehicleLabel: null,
      activeVehicleHasSiren: false,
      sirenActive: false,
      vehicleHealth: 100,
      activeTrainName: this.lastActiveTrainName,
      nearbyPrompt: this.lastNearbyPrompt,
      nitro: Math.round(this.nitroState.amount),
      isBoosting: false,
      gear: 'N',
      rpm01: 0.14,
      headlightsOn: this.headlightsManualOn,
      paintHex: this.paintHex,
      neonHex: this.neonHex,
      turboLevel: this.turboLevel,
      isDrifting: false,
      driftScore: 0,
      driftMultiplier: 1,
      bestDriftScore: this.driftState.bestScore,
    };
  }

  getMode(): ControlMode {
    return this.mode;
  }

  getParkedPositions(): Array<{ kind: VehicleKind; x: number; z: number; lat: number; lon: number }> {
    return this.parkedVehicles.map((v) => {
      const gps = localToLatLon(v.x, v.z);
      return { kind: v.kind, x: v.x, z: v.z, lat: gps.lat, lon: gps.lon };
    });
  }

  dispose(): void {
    this.rootGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.geometry.dispose();
    });
  }
}

function createSoftRadialGlowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    const grad = ctx.createRadialGradient(cx, cy, size * 0.06, cx, cy, size * 0.49);
    grad.addColorStop(0.0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.32, 'rgba(255,255,255,0.68)');
    grad.addColorStop(0.62, 'rgba(255,255,255,0.22)');
    grad.addColorStop(0.88, 'rgba(255,255,255,0.04)');
    grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createHeadlightBeamTexture(): THREE.CanvasTexture {
  const width = 64;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Top of canvas (y=0, UV v=1) is cone apex inside headlight lens; bottom fades smoothly to 0
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0.0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.22, 'rgba(255,255,255,0.48)');
    grad.addColorStop(0.62, 'rgba(255,255,255,0.14)');
    grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

