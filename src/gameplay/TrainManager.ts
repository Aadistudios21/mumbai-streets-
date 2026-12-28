import * as THREE from 'three';
import {
  MUMBAI_RAIL_CORRIDORS,
  type RailwayCorridorConfig,
} from '../config/mapConfig';
import { latLonToLocal, localToLatLon } from '../map/CoordinateSystem';
import {
  computeClampedStationCenterArc,
  getStationSpec,
  resolvePlatformPlacementMode,
} from '../map/stationLogic';
import type { AudioService } from '../services/AudioService';
import {
  buildRealisticMumbaiStation,
  StationMaterialLibrary,
  type BuiltStationResult,
  type BuiltStationSideHandle,
} from './StationBuilder';
import { createTrainCoachModel } from './VehicleModels';

export interface ActiveTrainTelemetry {
  id: string;
  name: string;
  line: 'Western' | 'Central';
  trainKind: 'local' | 'express';
  speedKmh: number;
  state: 'running' | 'station_stop';
  stationName: string;
  lat: number;
  lon: number;
  x: number;
  z: number;
  headingRad: number;
}

export interface CrossingGateState {
  x: number;
  z: number;
  isClosed: boolean;
}

interface CorridorSpline {
  config: RailwayCorridorConfig;
  curve: THREE.CatmullRomCurve3;
  totalLength: number;
  stationArcPositions: Array<{ name: string; arcDist: number; dwellSec: number; x: number; z: number }>;
}

interface ActiveTrain {
  id: string;
  name: string;
  line: 'Western' | 'Central';
  trainKind: 'local' | 'express';
  corridor: CorridorSpline;
  coaches: THREE.Group[];
  coachLengthM: number;
  lateralOffsetM: number; // Parallel Up & Down tracks (-2.1m & +2.2m)
  arcDist: number;
  direction: 1 | -1;
  cruiseSpeedMs: number;
  currentSpeedMs: number;
  dwellTimer: number;
  lastStoppedStation: string;
  currentStation: string;
  state: 'running' | 'station_stop';
  leadPos: THREE.Vector3;
  leadHeadingRad: number;
}

interface CrossingGate {
  x: number;
  z: number;
  armPivot: THREE.Group;
  redLampMat: THREE.MeshBasicMaterial;
  closedAngle: number;
  isClosed: boolean;
  corridorId: 'western' | 'central';
}

const RAIL_HEAD_Y = 0.24;
const TRACK_OFFSETS = [-2.15, 2.15] as const;

const _pos = new THREE.Vector3();
const _tan = new THREE.Vector3();
const _right = new THREE.Vector3();
const _dummy = new THREE.Object3D();

function buildSplineRibbon(
  curve: THREE.CatmullRomCurve3,
  samples: number,
  lateralCenter: number,
  halfWidth: number,
  y: number,
): THREE.BufferGeometry {
  const positions = new Float32Array(samples * 6 * 3);
  const normals = new Float32Array(samples * 6 * 3);
  const uvs = new Float32Array(samples * 6 * 2);

  let pIdx = 0;
  let nIdx = 0;
  let uIdx = 0;

  const pushVert = (vx: number, vy: number, vz: number, u: number, v: number) => {
    positions[pIdx++] = vx;
    positions[pIdx++] = vy;
    positions[pIdx++] = vz;
    normals[nIdx++] = 0;
    normals[nIdx++] = 1;
    normals[nIdx++] = 0;
    uvs[uIdx++] = u;
    uvs[uIdx++] = v;
  };

  const totalLen = curve.getLength();
  const prevL = { x: 0, z: 0 };
  const prevR = { x: 0, z: 0 };

  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    curve.getPointAt(u, _pos);
    curve.getTangentAt(u, _tan).normalize();
    _right.set(-_tan.z, 0, _tan.x);

    const lx = _pos.x + _right.x * (lateralCenter - halfWidth);
    const lz = _pos.z + _right.z * (lateralCenter - halfWidth);
    const rx = _pos.x + _right.x * (lateralCenter + halfWidth);
    const rz = _pos.z + _right.z * (lateralCenter + halfWidth);

    if (i > 0) {
      const v0 = ((i - 1) / samples) * totalLen * 0.25;
      const v1 = (i / samples) * totalLen * 0.25;
      pushVert(prevL.x, y, prevL.z, 0, v0);
      pushVert(prevR.x, y, prevR.z, 1, v0);
      pushVert(lx, y, lz, 0, v1);

      pushVert(prevR.x, y, prevR.z, 1, v0);
      pushVert(rx, y, rz, 1, v1);
      pushVert(lx, y, lz, 0, v1);
    }
    prevL.x = lx;
    prevL.z = lz;
    prevR.x = rx;
    prevR.z = rz;
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.computeBoundingSphere();
  return geom;
}

function makeBallastTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#4a3f37';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    const x = (i * 73) % 128;
    const y = (i * 41) % 128;
    const shade = 52 + ((i * 19) % 42);
    ctx.fillStyle = `rgb(${shade + 8}, ${shade}, ${shade - 6})`;
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Manages live NPC Mumbai Local EMU trains and Indian Express trains running along
 * continuous real-world Western & Central Mumbai broad-gauge tracks, sleepers, OHE overhead catenary,
 * stations, and working crossing gates.
 */
export class TrainManager {
  readonly rootGroup = new THREE.Group();

  private readonly corridors = new Map<'western' | 'central', CorridorSpline>();
  private readonly trains: ActiveTrain[] = [];
  private readonly crossingGates: CrossingGate[] = [];
  private readonly stationPlatformSides: BuiltStationSideHandle[] = [];
  private readonly builtStations: BuiltStationResult[] = [];
  private readonly stationCullEntries: Array<{ group: THREE.Group; x: number; z: number }> = [];
  private readonly stationMaterials = new StationMaterialLibrary();
  private readonly audio?: AudioService;
  private pulseClock = 0;

  constructor(audio?: AudioService) {
    this.audio = audio;
    this.rootGroup.name = 'mumbai-rail-system';
    this.initCorridors();
    this.buildContinuousTrackInfrastructure();
    this.buildStationPlatformsAndGates();
    this.spawnMumbaiTrains();
  }

  private initCorridors(): void {
    for (const cfg of MUMBAI_RAIL_CORRIDORS) {
      const pts = cfg.waypoints.map(([lat, lon]) => {
        const p = latLonToLocal(lat, lon);
        return new THREE.Vector3(p.x, RAIL_HEAD_Y, p.z);
      });
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.45);
      const totalLength = curve.getLength();

      const samples = 240;
      const stationArcPositions = cfg.stations.map((st) => {
        const sp = latLonToLocal(st.lat, st.lon);
        let bestU = 0;
        let bestD = Infinity;
        for (let i = 0; i <= samples; i++) {
          const u = i / samples;
          curve.getPointAt(u, _pos);
          const d = Math.hypot(_pos.x - sp.x, _pos.z - sp.z);
          if (d < bestD) {
            bestD = d;
            bestU = u;
          }
        }
        const spec = getStationSpec(st.name, cfg.id);
        return {
          name: st.name,
          arcDist: computeClampedStationCenterArc(
            bestU * totalLength,
            totalLength,
            spec.platformLengthM,
          ),
          dwellSec: st.dwellSec,
          x: sp.x,
          z: sp.z,
        };
      });

      this.corridors.set(cfg.id, {
        config: cfg,
        curve,
        totalLength,
        stationArcPositions,
      });
    }
  }

  private buildContinuousTrackInfrastructure(): void {
    const ballastTex = makeBallastTexture();
    const ballastMat = new THREE.MeshStandardMaterial({
      map: ballastTex,
      roughness: 0.94,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const steelRailMat = new THREE.MeshStandardMaterial({
      color: 0xdbe2ea,
      roughness: 0.22,
      metalness: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const sleeperMat = new THREE.MeshStandardMaterial({
      color: 0x57534e,
      roughness: 0.88,
      metalness: 0.08,
    });
    const oheSteelMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.42,
      metalness: 0.78,
    });
    const catenaryWireMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.35,
      metalness: 0.82,
    });
    const insulatorMat = new THREE.MeshStandardMaterial({
      color: 0x9f1239,
      roughness: 0.4,
      metalness: 0.14,
    });
    const fenceWallMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.9,
      metalness: 0.04,
    });
    const fenceRailMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.46,
      metalness: 0.72,
    });

    const sleeperGeo = new THREE.BoxGeometry(2.55, 0.08, 0.26);
    const mastPostGeo = new THREE.BoxGeometry(0.24, 6.95, 0.24);
    mastPostGeo.translate(0, 3.475, 0);
    const portalBeamGeo = new THREE.BoxGeometry(9.8, 0.18, 0.22);
    portalBeamGeo.translate(0, 6.28, 0);
    const portalTopChordGeo = new THREE.BoxGeometry(9.8, 0.16, 0.2);
    portalTopChordGeo.translate(0, 6.86, 0);
    const dropperGeo = new THREE.BoxGeometry(0.045, 0.66, 0.045);

    // Note: Outer railway boundary fences and multi-track 25kV OHE masts are built by RoadGenerator
    // from live OpenStreetMap rail yards so fences & posts never cut between parallel tracks!

    for (const spline of this.corridors.values()) {
      const trackSamples = Math.max(220, Math.round(spline.totalLength / 18));

      // 1. Wide crushed stone ballast embankment spanning parallel Up & Down tracks
      const ballastMesh = new THREE.Mesh(
        buildSplineRibbon(spline.curve, trackSamples, 0.05, 4.4, 0.16),
        ballastMat,
      );
      ballastMesh.receiveShadow = true;
      ballastMesh.name = `${spline.config.id}-ballast`;
      this.rootGroup.add(ballastMesh);

      // 2. Gleaming Indian Broad Gauge (1.676m) twin steel rail ribbons + dual 25kV catenary wires for BOTH parallel tracks
      for (const offset of TRACK_OFFSETS) {
        const leftRail = new THREE.Mesh(
          buildSplineRibbon(spline.curve, trackSamples, offset - 0.838, 0.085, RAIL_HEAD_Y),
          steelRailMat,
        );
        const rightRail = new THREE.Mesh(
          buildSplineRibbon(spline.curve, trackSamples, offset + 0.838, 0.085, RAIL_HEAD_Y),
          steelRailMat,
        );
        // Overhead 25kV AC contact wire (5.42m) + upper messenger wire (6.08m) above track centerline
        const contactWire = new THREE.Mesh(
          buildSplineRibbon(spline.curve, trackSamples, offset, 0.04, 5.42),
          catenaryWireMat,
        );
        const messengerWire = new THREE.Mesh(
          buildSplineRibbon(spline.curve, trackSamples, offset, 0.03, 6.08),
          catenaryWireMat,
        );
        this.rootGroup.add(leftRail, rightRail, contactWire, messengerWire);
      }

      // 3. Instanced concrete sleepers along both tracks (single draw call per track)
      const sleeperStep = 1.65;
      const sleepersPerTrack = Math.floor(spline.totalLength / sleeperStep);
      const totalSleepers = sleepersPerTrack * TRACK_OFFSETS.length;
      const sleepersMesh = new THREE.InstancedMesh(sleeperGeo, sleeperMat, totalSleepers);
      sleepersMesh.receiveShadow = true;

      let sIdx = 0;
      for (let i = 0; i < sleepersPerTrack; i++) {
        const u = (i + 0.5) / sleepersPerTrack;
        spline.curve.getPointAt(u, _pos);
        spline.curve.getTangentAt(u, _tan).normalize();
        _right.set(-_tan.z, 0, _tan.x);
        const yaw = Math.atan2(_tan.x, _tan.z);

        for (const offset of TRACK_OFFSETS) {
          _dummy.position.set(_pos.x + _right.x * offset, 0.19, _pos.z + _right.z * offset);
          _dummy.rotation.set(0, yaw, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          sleepersMesh.setMatrixAt(sIdx++, _dummy.matrix);
        }
      }
      sleepersMesh.instanceMatrix.needsUpdate = true;
      sleepersMesh.computeBoundingSphere();
      this.rootGroup.add(sleepersMesh);

      // 3b. Instanced vertical catenary dropper hangers connecting contact & messenger wires
      const dropperStep = 16;
      const droppersPerTrack = Math.floor(spline.totalLength / dropperStep);
      if (droppersPerTrack > 0) {
        const droppersMesh = new THREE.InstancedMesh(
          dropperGeo,
          catenaryWireMat,
          droppersPerTrack * TRACK_OFFSETS.length,
        );
        let dIdx = 0;
        for (let i = 0; i < droppersPerTrack; i++) {
          const u = (i + 0.5) / droppersPerTrack;
          spline.curve.getPointAt(u, _pos);
          spline.curve.getTangentAt(u, _tan).normalize();
          _right.set(-_tan.z, 0, _tan.x);
          for (const offset of TRACK_OFFSETS) {
            _dummy.position.set(_pos.x + _right.x * offset, 5.75, _pos.z + _right.z * offset);
            _dummy.rotation.set(0, 0, 0);
            _dummy.scale.set(1, 1, 1);
            _dummy.updateMatrix();
            droppersMesh.setMatrixAt(dIdx++, _dummy.matrix);
          }
        }
        droppersMesh.instanceMatrix.needsUpdate = true;
        droppersMesh.computeBoundingSphere();
        this.rootGroup.add(droppersMesh);
      }

      // 4. Clean track-aligned steel rails, ballast, sleepers, and catenary wires only.
      // (Avoid blind ±4.75m masts & ±5.05m fences here so multi-track CSMT/Masjid/Dadar yards stay completely clear.)
      void oheSteelMat;
      void insulatorMat;
      void fenceWallMat;
      void fenceRailMat;
      void mastPostGeo;
      void portalBeamGeo;
      void portalTopChordGeo;
    }
  }

  private buildStationPlatformsAndGates(): void {
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.48,
      metalness: 0.16,
    });
    const gateArmMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.42,
      metalness: 0.22,
    });

    for (const spline of this.corridors.values()) {
      for (const st of spline.stationArcPositions) {
        const u = THREE.MathUtils.clamp(st.arcDist / spline.totalLength, 0.001, 0.999);
        spline.curve.getPointAt(u, _pos);
        spline.curve.getTangentAt(u, _tan).normalize();

        const spec = getStationSpec(st.name, spline.config.id);
        const built = buildRealisticMumbaiStation(spec, _pos, _tan, this.stationMaterials);
        this.rootGroup.add(built.group);
        this.stationCullEntries.push({ group: built.group, x: _pos.x, z: _pos.z });
        this.stationPlatformSides.push(...built.sides);
        this.builtStations.push(built);
      }
    }

    // Level crossing barrier gates & flashing warning beacons aligned to actual corridor heading
    const gateSpots: Array<{ corridor: 'western' | 'central'; lat: number; lon: number }> = [
      { corridor: 'western', lat: 18.9927, lon: 72.8289 },
      { corridor: 'central', lat: 18.9709, lon: 72.8331 },
    ];
    for (const spot of gateSpots) {
      const p = latLonToLocal(spot.lat, spot.lon);
      const spline = this.corridors.get(spot.corridor);
      let gx = p.x;
      let gz = p.z;
      let rightX = 1;
      let rightZ = 0;
      if (spline) {
        let bestD = Infinity;
        let bestU = 0.5;
        for (let i = 0; i <= 180; i++) {
          const u = i / 180;
          spline.curve.getPointAt(u, _pos);
          const d = Math.hypot(_pos.x - p.x, _pos.z - p.z);
          if (d < bestD) {
            bestD = d;
            bestU = u;
          }
        }
        spline.curve.getPointAt(bestU, _pos);
        spline.curve.getTangentAt(bestU, _tan).normalize();
        gx = _pos.x;
        gz = _pos.z;
        rightX = -_tan.z;
        rightZ = _tan.x;
      }

      const postX = gx + rightX * 5.6;
      const postZ = gz + rightZ * 5.6;
      const gateYaw = Math.atan2(rightZ, rightX);

      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 2.3, 8), trimMat);
      post.position.set(postX, 1.15, postZ);

      const redLampMat = new THREE.MeshBasicMaterial({ color: 0x450a0a });
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), redLampMat);
      beacon.position.set(postX, 2.45, postZ);

      // Gate pivot rotated perpendicular to the rail tracks so arm drops cleanly across the intersecting road
      const gateFrame = new THREE.Group();
      gateFrame.position.set(postX, 1.25, postZ);
      gateFrame.rotation.y = -gateYaw;

      const armPivot = new THREE.Group();
      const arm = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.16, 0.16), gateArmMat);
      arm.position.set(-3.4, 0, 0);
      const armBand = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.17, 0.17), trimMat);
      armBand.position.set(-3.4, 0, 0);
      armPivot.add(arm, armBand);
      armPivot.rotation.z = -Math.PI * 0.42;
      gateFrame.add(armPivot);

      this.rootGroup.add(post, beacon, gateFrame);
      this.crossingGates.push({
        x: gx,
        z: gz,
        armPivot,
        redLampMat,
        closedAngle: -0.02,
        isClosed: false,
        corridorId: spot.corridor,
      });
    }
  }

  private spawnMumbaiTrains(): void {
    const western = this.corridors.get('western')!;
    const central = this.corridors.get('central')!;

    this.createTrain({
      id: 'wr_local_fast',
      name: 'WR-101 Churchgate–Bandra Local',
      line: 'Western',
      trainKind: 'local',
      corridor: western,
      coachCount: 5,
      coachLengthM: 16.5,
      lateralOffsetM: -2.1,
      startArcDist: 180,
      direction: 1,
      cruiseSpeedMs: 26,
    });

    this.createTrain({
      id: 'cr_local_csmt',
      name: 'CR-204 CSMT–Dadar Local',
      line: 'Central',
      trainKind: 'local',
      corridor: central,
      coachCount: 5,
      coachLengthM: 16.5,
      lateralOffsetM: -2.1,
      startArcDist: 120,
      direction: 1,
      cruiseSpeedMs: 25,
    });

    this.createTrain({
      id: 'cr_express_12951',
      name: 'EXP-12123 Deccan Queen Express',
      line: 'Central',
      trainKind: 'express',
      corridor: central,
      coachCount: 6,
      coachLengthM: 17.5,
      lateralOffsetM: 2.2,
      startArcDist: central.totalLength * 0.24,
      direction: -1,
      cruiseSpeedMs: 32,
    });
  }

  private createTrain(opts: {
    id: string;
    name: string;
    line: 'Western' | 'Central';
    trainKind: 'local' | 'express';
    corridor: CorridorSpline;
    coachCount: number;
    coachLengthM: number;
    lateralOffsetM: number;
    startArcDist: number;
    direction: 1 | -1;
    cruiseSpeedMs: number;
  }): void {
    const coaches: THREE.Group[] = [];
    for (let i = 0; i < opts.coachCount; i++) {
      const isLead = i === 0;
      const coach = createTrainCoachModel(opts.trainKind, isLead);
      this.rootGroup.add(coach);
      coaches.push(coach);
    }

    const train: ActiveTrain = {
      id: opts.id,
      name: opts.name,
      line: opts.line,
      trainKind: opts.trainKind,
      corridor: opts.corridor,
      coaches,
      coachLengthM: opts.coachLengthM,
      lateralOffsetM: opts.lateralOffsetM,
      arcDist: opts.startArcDist,
      direction: opts.direction,
      cruiseSpeedMs: opts.cruiseSpeedMs,
      currentSpeedMs: opts.cruiseSpeedMs * 0.5,
      dwellTimer: 0,
      lastStoppedStation: '',
      currentStation: opts.corridor.stationArcPositions[0]?.name ?? 'Terminus',
      state: 'running',
      leadPos: new THREE.Vector3(),
      leadHeadingRad: 0,
    };

    this.trains.push(train);
    this.positionTrainCoaches(train);
  }

  private positionTrainCoaches(train: ActiveTrain): void {
    const total = train.corridor.totalLength;
    const spacing = train.coachLengthM + 0.42;

    for (let i = 0; i < train.coaches.length; i++) {
      const coachDist = THREE.MathUtils.clamp(
        train.arcDist - train.direction * i * spacing,
        12,
        total - 12,
      );
      const u = coachDist / total;
      train.corridor.curve.getPointAt(u, _pos);
      train.corridor.curve.getTangentAt(u, _tan).normalize();

      // Seat coach bogies directly onto the matching broad-gauge track centerline at RAIL_HEAD_Y
      _right.set(-_tan.z, 0, _tan.x);
      const px = _pos.x + _right.x * train.lateralOffsetM;
      const pz = _pos.z + _right.z * train.lateralOffsetM;

      const headingYaw = Math.atan2(
        _tan.x * train.direction,
        _tan.z * train.direction,
      );

      const coach = train.coaches[i];
      coach.position.set(px, RAIL_HEAD_Y, pz);
      coach.rotation.set(0, headingYaw, 0);

      if (i === 0) {
        train.leadPos.set(px, RAIL_HEAD_Y, pz);
        train.leadHeadingRad = headingYaw;
      }
    }
  }

  update(deltaSec: number, listenerX: number, listenerZ: number): void {
    const dt = Math.min(0.1, Math.max(0.001, deltaSec));
    this.pulseClock += dt;

    for (const train of this.trains) {
      const total = train.corridor.totalLength;
      const minBound = 110;
      const maxBound = total - 110;

      if (train.dwellTimer > 0) {
        train.dwellTimer -= dt;
        train.currentSpeedMs = THREE.MathUtils.damp(train.currentSpeedMs, 0, 6, dt);
        train.state = 'station_stop';

        if (train.dwellTimer <= 0) {
          train.state = 'running';
          const distToListener = Math.hypot(
            train.leadPos.x - listenerX,
            train.leadPos.z - listenerZ,
          );
          if (train.trainKind === 'local') {
            this.audio?.playLocalTrainHorn(distToListener);
          } else {
            this.audio?.playExpressTrainHorn(distToListener);
          }
        }
      } else {
        let targetSpeed = train.cruiseSpeedMs;
        for (const st of train.corridor.stationArcPositions) {
          if (st.name === train.lastStoppedStation) continue;
          if (train.trainKind === 'express' && st.name === 'Masjid') {
            continue;
          }

          const distAhead = (st.arcDist - train.arcDist) * train.direction;
          if (distAhead > 0 && distAhead < 110) {
            targetSpeed = Math.max(4.5, (distAhead / 110) * train.cruiseSpeedMs);
            if (distAhead < 6.5) {
              train.dwellTimer = st.dwellSec;
              train.lastStoppedStation = st.name;
              train.currentStation = st.name;
              train.currentSpeedMs = 0;
              train.state = 'station_stop';
              break;
            }
          }
        }

        if (train.state === 'running') {
          train.currentSpeedMs = THREE.MathUtils.damp(train.currentSpeedMs, targetSpeed, 2.2, dt);
          train.arcDist += train.direction * train.currentSpeedMs * dt;

          if (train.arcDist >= maxBound) {
            train.arcDist = maxBound;
            train.direction = -1;
            train.lastStoppedStation = '';
            train.dwellTimer = 3.5;
          } else if (train.arcDist <= minBound) {
            train.arcDist = minBound;
            train.direction = 1;
            train.lastStoppedStation = '';
            train.dwellTimer = 3.5;
          }
        }
      }

      this.positionTrainCoaches(train);
      const tDx = train.leadPos.x - listenerX;
      const tDz = train.leadPos.z - listenerZ;
      const showTrain = tDx * tDx + tDz * tDz <= 1250 * 1250;
      for (const c of train.coaches) {
        c.visible = showTrain;
      }
    }

    // Distance-cull distant Mumbai railway stations (well beyond fog so zero pop-in)
    const stationCullSq = 1150 * 1150;
    for (const sc of this.stationCullEntries) {
      const dx = sc.x - listenerX;
      const dz = sc.z - listenerZ;
      sc.group.visible = dx * dx + dz * dz <= stationCullSq;
    }

    const flash = Math.sin(this.pulseClock * 9.5) > 0;
    for (const gate of this.crossingGates) {
      let trainNear = false;
      for (const train of this.trains) {
        if (train.corridor.config.id !== gate.corridorId) continue;
        if (Math.hypot(train.leadPos.x - gate.x, train.leadPos.z - gate.z) < 165) {
          trainNear = true;
          break;
        }
      }
      gate.isClosed = trainNear;
      const targetAngle = trainNear ? gate.closedAngle : -Math.PI * 0.42;
      gate.armPivot.rotation.z = THREE.MathUtils.damp(
        gate.armPivot.rotation.z,
        targetAngle,
        5.5,
        dt,
      );
      gate.redLampMat.color.setHex(trainNear && flash ? 0xff2222 : 0x450a0a);
    }
  }

  /**
   * Adapts platform width and visibility when live OSM multi-track yards (CSMT, Masjid, Dadar)
   * or live drivable roads/footpaths (Churchgate / Maharshi Karve Rd, etc.) sit beside a platform.
   * Ensures concrete slabs NEVER clip across parallel tracks or active traffic lanes!
   */
  syncStationsWithOsmTracks(
    isTrackNear: (x: number, z: number, radiusM: number) => boolean,
    isRoadNear?: (x: number, z: number, radiusM: number) => boolean,
    isPublicRoadNear?: (x: number, z: number, radiusM: number) => boolean,
  ): void {
    for (const side of this.stationPlatformSides) {
      let hasAdjacentOuterTrack = false;
      for (const pt of side.outerSamplePoints) {
        if (isTrackNear(pt.x, pt.z, 1.9)) {
          hasAdjacentOuterTrack = true;
          break;
        }
      }

      let fullOuterOverlapsRoad = false;
      let slimOuterOverlapsRoad = false;
      let innerOverlapsRoad = false;
      if (isRoadNear) {
        for (const pt of side.outerSamplePoints) {
          if (isRoadNear(pt.x, pt.z, 0.55)) {
            fullOuterOverlapsRoad = true;
            break;
          }
        }
        if (fullOuterOverlapsRoad) {
          for (const pt of side.slimSamplePoints) {
            if (isRoadNear(pt.x, pt.z, 0.35)) {
              slimOuterOverlapsRoad = true;
              break;
            }
          }
        }
        for (const pt of side.innerSamplePoints) {
          if (isRoadNear(pt.x, pt.z, 0.2)) {
            innerOverlapsRoad = true;
            break;
          }
        }
      }

      const mode = resolvePlatformPlacementMode({
        hasAdjacentOuterTrack,
        fullOuterOverlapsRoad,
        slimOuterOverlapsRoad,
        innerOverlapsRoad,
      });
      side.setPlacementMode(mode);
    }

    // Extra multi-platform yard decks sample left, center, and right edges; hide any deck
    // that clips into a real public road so streets stay 100% open & drivable.
    const yardRoadCheck = isPublicRoadNear ?? isRoadNear;
    for (const station of this.builtStations) {
      for (const extraDeck of station.extraDecks) {
        let roadHits = 0;
        const probeRadius = Math.max(0.42, extraDeck.deck.widthM * 0.18);
        if (yardRoadCheck) {
          for (const pt of extraDeck.samplePoints) {
            if (yardRoadCheck(pt.x, pt.z, probeRadius)) {
              roadHits++;
              break;
            }
          }
        }
        extraDeck.setVisible(roadHits < 1);
      }
      station.refreshYardSpan();
    }
  }

  getCrossingGateStates(): CrossingGateState[] {
    return this.crossingGates.map((g) => ({
      x: g.x,
      z: g.z,
      isClosed: g.isClosed,
    }));
  }

  getTrainTelemetry(): ActiveTrainTelemetry[] {
    return this.trains.map((t) => {
      const gps = localToLatLon(t.leadPos.x, t.leadPos.z);
      return {
        id: t.id,
        name: t.name,
        line: t.line,
        trainKind: t.trainKind,
        speedKmh: Math.round(t.currentSpeedMs * 3.6),
        state: t.state,
        stationName: t.currentStation,
        lat: gps.lat,
        lon: gps.lon,
        x: t.leadPos.x,
        z: t.leadPos.z,
        headingRad: t.leadHeadingRad,
      };
    });
  }

  getTrainById(id: string): ActiveTrainTelemetry | null {
    const t = this.trains.find((tr) => tr.id === id);
    if (!t) return null;
    const gps = localToLatLon(t.leadPos.x, t.leadPos.z);
    return {
      id: t.id,
      name: t.name,
      line: t.line,
      trainKind: t.trainKind,
      speedKmh: Math.round(t.currentSpeedMs * 3.6),
      state: t.state,
      stationName: t.currentStation,
      lat: gps.lat,
      lon: gps.lon,
      x: t.leadPos.x,
      z: t.leadPos.z,
      headingRad: t.leadHeadingRad,
    };
  }

  findNearestBoardableTrain(x: number, z: number, maxDistM = 28): ActiveTrainTelemetry | null {
    let best: ActiveTrainTelemetry | null = null;
    let bestDist = maxDistM;
    for (const tr of this.getTrainTelemetry()) {
      const d = Math.hypot(tr.x - x, tr.z - z);
      if (d < bestDist) {
        bestDist = d;
        best = tr;
      }
    }
    return best;
  }

  dispose(): void {
    this.rootGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
      }
    });
    this.stationMaterials.dispose();
  }
}
