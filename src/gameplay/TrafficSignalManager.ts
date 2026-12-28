import * as THREE from 'three';
import type { GeoRoad } from '../map/MapDataProvider';
import { mergeStaticMeshesByMaterial } from '../utils/mergeStaticMeshes';
import {
  computeSignalPhase,
  detectSignalIntersections,
  type SignalColor,
  type SignalIntersection,
} from './trafficSignalLogic';

interface SignalRig {
  data: SignalIntersection;
  group: THREE.Group;
  axisALamps: { red: THREE.MeshBasicMaterial; yellow: THREE.MeshBasicMaterial; green: THREE.MeshBasicMaterial };
  axisBLamps: { red: THREE.MeshBasicMaterial; yellow: THREE.MeshBasicMaterial; green: THREE.MeshBasicMaterial };
  pedWalkALamp: THREE.MeshBasicMaterial;
  pedWalkBLamp: THREE.MeshBasicMaterial;
  lastAxisA: SignalColor | '';
  lastAxisB: SignalColor | '';
  lastPedA: boolean | null;
  lastPedB: boolean | null;
}

const LAMP_ON: Record<SignalColor, number> = {
  red: 0xff2b2b,
  yellow: 0xfacc15,
  green: 0x22c55e,
};

const LAMP_OFF: Record<SignalColor, number> = {
  red: 0x3b0d0d,
  yellow: 0x3d3006,
  green: 0x0b351b,
};

/**
 * Builds and animates 3D Mumbai arterial intersection traffic signals (steel cantilever poles,
 * yellow/black hazard collars, 3-lens vehicle heads + pedestrian walk boxes) positioned cleanly
 * on footpath corners so vehicles never clip into poles.
 */
export interface PolePlacement {
  localX: number;
  localZ: number;
  rotationY: number;
}

/**
 * Selects a building-free corner & kerbside offset for a cantilever traffic signal pole,
 * checking both the pole plinth and overhanging signal head tip so signals never clip inside buildings.
 */
export function selectSignalPolePlacement(
  centerX: number,
  centerZ: number,
  axisX: number,
  axisZ: number,
  halfWidthControlled: number,
  halfWidthCross: number,
  preferredPerpSign: 1 | -1,
  preferredAlongSign: 1 | -1,
  isBlocked?: (x: number, z: number, radius: number) => boolean,
): PolePlacement | null {
  const perpX = -axisZ;
  const perpZ = axisX;
  const cornerCandidates: Array<[1 | -1, 1 | -1]> = [
    [preferredPerpSign, preferredAlongSign],
    [-preferredPerpSign as 1 | -1, -preferredAlongSign as 1 | -1],
    [preferredPerpSign, -preferredAlongSign as 1 | -1],
    [-preferredPerpSign as 1 | -1, preferredAlongSign],
  ];
  const kerbPads = [1.25, 0.72, 2.05];

  for (const pad of kerbPads) {
    const offPerp = halfWidthControlled + pad;
    const offAlong = halfWidthCross + pad;
    for (const [sp, sa] of cornerCandidates) {
      const lx = perpX * (sp * offPerp) + axisX * (sa * offAlong);
      const lz = perpZ * (sp * offPerp) + axisZ * (sa * offAlong);
      // Aim cantilever arm (+local X) back toward the carriageway centerline
      const armDirX = -sp * perpX;
      const armDirZ = -sp * perpZ;
      // Three.js rotates local +X to (cos(rotY), 0, -sin(rotY))
      const rotationY = Math.atan2(-armDirZ, armDirX);
      const headX = centerX + lx + armDirX * 2.95;
      const headZ = centerZ + lz + armDirZ * 2.95;

      if (!isBlocked) {
        return { localX: lx, localZ: lz, rotationY };
      }
      if (!isBlocked(centerX + lx, centerZ + lz, 0.48) && !isBlocked(headX, headZ, 0.42)) {
        return { localX: lx, localZ: lz, rotationY };
      }
    }
  }
  return null;
}

export class TrafficSignalManager {
  readonly rootGroup = new THREE.Group();

  private readonly rigs: SignalRig[] = [];
  private signals: SignalIntersection[] = [];
  private clockSec = 0;
  private lastRefreshX = Infinity;
  private lastRefreshZ = Infinity;
  private lastRoadCount = -1;

  // Shared geometries & structural materials (low draw-call overhead)
  private readonly plinthGeo = new THREE.CylinderGeometry(0.32, 0.38, 0.42, 8);
  private readonly poleGeo = new THREE.CylinderGeometry(0.11, 0.14, 5.5, 8);
  private readonly hazardBandGeo = new THREE.CylinderGeometry(0.148, 0.152, 0.55, 8);
  private readonly armGeo = new THREE.CylinderGeometry(0.08, 0.095, 3.6, 6);
  private readonly headBoxGeo = new THREE.BoxGeometry(0.42, 1.12, 0.34);
  private readonly pedBoxGeo = new THREE.BoxGeometry(0.28, 0.46, 0.24);
  private readonly lensGeo = new THREE.CircleGeometry(0.125, 12);
  private readonly pedLensGeo = new THREE.PlaneGeometry(0.18, 0.18);

  private readonly poleMat = new THREE.MeshStandardMaterial({
    color: 0x4b5563,
    roughness: 0.46,
    metalness: 0.72,
  });
  private readonly plinthMat = new THREE.MeshStandardMaterial({
    color: 0x9ca3af,
    roughness: 0.9,
    metalness: 0.05,
  });
  private readonly hazardMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.52,
    metalness: 0.1,
  });
  private readonly headBoxMat = new THREE.MeshStandardMaterial({
    color: 0xdca014,
    roughness: 0.45,
    metalness: 0.18,
  });
  private readonly visorMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.72,
    metalness: 0.2,
  });
  private readonly braceGeo = new THREE.BoxGeometry(0.08, 0.95, 0.08);
  private readonly visorGeo = new THREE.CylinderGeometry(0.142, 0.142, 0.09, 12, 1, true, 0, Math.PI);

  constructor() {
    this.rootGroup.name = 'mumbai-traffic-signals';
  }

  getSignals(): SignalIntersection[] {
    return this.signals;
  }

  getClockSec(): number {
    return this.clockSec;
  }

  private buildLampSet(): {
    red: THREE.MeshBasicMaterial;
    yellow: THREE.MeshBasicMaterial;
    green: THREE.MeshBasicMaterial;
  } {
    return {
      red: new THREE.MeshBasicMaterial({ color: LAMP_OFF.red }),
      yellow: new THREE.MeshBasicMaterial({ color: LAMP_OFF.yellow }),
      green: new THREE.MeshBasicMaterial({ color: LAMP_OFF.green }),
    };
  }

  private createCantileverPole(
    lamps: { red: THREE.MeshBasicMaterial; yellow: THREE.MeshBasicMaterial; green: THREE.MeshBasicMaterial },
    pedLamp: THREE.MeshBasicMaterial,
  ): THREE.Group {
    const poleGroup = new THREE.Group();

    const plinth = new THREE.Mesh(this.plinthGeo, this.plinthMat);
    plinth.position.y = 0.21;
    poleGroup.add(plinth);

    const pole = new THREE.Mesh(this.poleGeo, this.poleMat);
    pole.position.y = 2.95;
    poleGroup.add(pole);

    const band = new THREE.Mesh(this.hazardBandGeo, this.hazardMat);
    band.position.y = 1.15;
    poleGroup.add(band);

    // Overhanging cantilever arm reaching +X over the edge of the carriageway
    const arm = new THREE.Mesh(this.armGeo, this.poleMat);
    arm.rotation.z = Math.PI / 2;
    arm.position.set(1.75, 5.45, 0);
    poleGroup.add(arm);

    const brace = new THREE.Mesh(this.braceGeo, this.poleMat);
    brace.position.set(0.36, 5.08, 0);
    brace.rotation.z = -Math.PI * 0.25;
    poleGroup.add(brace);

    // Hanging dual-sided amber-yellow traffic signal head with dark hoods (visible from both directions)
    const head = new THREE.Mesh(this.headBoxGeo, this.headBoxMat);
    head.position.set(2.95, 5.05, 0);
    poleGroup.add(head);

    const addLensesOnFace = (zOff: number, rotY: number) => {
      const zVisor = zOff > 0 ? zOff + 0.02 : zOff - 0.02;
      const lensOffsets = [
        [5.38, lamps.red],
        [5.05, lamps.yellow],
        [4.72, lamps.green],
      ] as const;
      for (const [ly, mat] of lensOffsets) {
        const lens = new THREE.Mesh(this.lensGeo, mat);
        lens.position.set(2.95, ly, zOff);
        lens.rotation.y = rotY;
        const visor = new THREE.Mesh(this.visorGeo, this.visorMat);
        visor.rotation.x = Math.PI / 2;
        visor.rotation.z = zOff > 0 ? Math.PI : 0;
        visor.position.set(2.95, ly + 0.015, zVisor);
        poleGroup.add(lens, visor);
      }
    };
    addLensesOnFace(0.178, 0);
    addLensesOnFace(-0.178, Math.PI);

    // Pedestrian signal box mounted at eye height (~2.7m) facing the footpath crosswalk
    const pedBox = new THREE.Mesh(this.pedBoxGeo, this.headBoxMat);
    pedBox.position.set(0.16, 2.7, 0);
    poleGroup.add(pedBox);

    const pFront = new THREE.Mesh(this.pedLensGeo, pedLamp);
    pFront.position.set(0.16, 2.7, 0.128);
    const pBack = new THREE.Mesh(this.pedLensGeo, pedLamp);
    pBack.position.set(0.16, 2.7, -0.128);
    pBack.rotation.y = Math.PI;
    poleGroup.add(pFront, pBack);

    return poleGroup;
  }

  private createRig(
    sig: SignalIntersection,
    isBlocked?: (x: number, z: number, radius: number) => boolean,
  ): SignalRig | null {
    const group = new THREE.Group();
    group.position.set(sig.x, 0, sig.z);

    const axisALamps = this.buildLampSet();
    const axisBLamps = this.buildLampSet();
    const pedWalkALamp = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const pedWalkBLamp = new THREE.MeshBasicMaterial({ color: 0xef4444 });

    const placeA = selectSignalPolePlacement(
      sig.x,
      sig.z,
      sig.axisAx,
      sig.axisAz,
      sig.halfWidthA,
      sig.halfWidthB,
      1,
      1,
      isBlocked,
    );
    const placeB = selectSignalPolePlacement(
      sig.x,
      sig.z,
      sig.axisBx,
      sig.axisBz,
      sig.halfWidthB,
      sig.halfWidthA,
      1,
      -1,
      isBlocked,
    );

    if (!placeA && !placeB) {
      axisALamps.red.dispose();
      axisALamps.yellow.dispose();
      axisALamps.green.dispose();
      axisBLamps.red.dispose();
      axisBLamps.yellow.dispose();
      axisBLamps.green.dispose();
      pedWalkALamp.dispose();
      pedWalkBLamp.dispose();
      return null;
    }

    if (placeA) {
      const poleA = this.createCantileverPole(axisALamps, pedWalkALamp);
      poleA.position.set(placeA.localX, 0, placeA.localZ);
      poleA.rotation.y = placeA.rotationY;
      group.add(poleA);
    }

    if (placeB) {
      const poleB = this.createCantileverPole(axisBLamps, pedWalkBLamp);
      poleB.position.set(placeB.localX, 0, placeB.localZ);
      poleB.rotation.y = placeB.rotationY;
      group.add(poleB);
    }

    const skipMats = new Set<THREE.Material>([
      axisALamps.red,
      axisALamps.yellow,
      axisALamps.green,
      axisBLamps.red,
      axisBLamps.yellow,
      axisBLamps.green,
      pedWalkALamp,
      pedWalkBLamp,
    ]);
    mergeStaticMeshesByMaterial(group, { skipMaterials: skipMats });
    this.rootGroup.add(group);
    return {
      data: sig,
      group,
      axisALamps,
      axisBLamps,
      pedWalkALamp,
      pedWalkBLamp,
      lastAxisA: '',
      lastAxisB: '',
      lastPedA: null,
      lastPedB: null,
    };
  }

  private clearRigs(): void {
    for (const r of this.rigs) {
      this.rootGroup.remove(r.group);
      r.axisALamps.red.dispose();
      r.axisALamps.yellow.dispose();
      r.axisALamps.green.dispose();
      r.axisBLamps.red.dispose();
      r.axisBLamps.yellow.dispose();
      r.axisBLamps.green.dispose();
      r.pedWalkALamp.dispose();
      r.pedWalkBLamp.dispose();
    }
    this.rigs.length = 0;
  }

  update(
    dt: number,
    focusX: number,
    focusZ: number,
    loadedRoads: GeoRoad[],
    isBlocked?: (x: number, z: number, radius: number) => boolean,
  ): void {
    this.clockSec += dt;

    // Refresh intersection poles cleanly when moving or when new OSM road tiles arrive
    const moved = Math.hypot(focusX - this.lastRefreshX, focusZ - this.lastRefreshZ);
    if (loadedRoads.length !== this.lastRoadCount || moved > 95) {
      this.lastRoadCount = loadedRoads.length;
      this.lastRefreshX = focusX;
      this.lastRefreshZ = focusZ;
      this.signals = detectSignalIntersections(loadedRoads, focusX, focusZ, 480, 95, 16);
      this.clearRigs();
      for (const sig of this.signals) {
        const rig = this.createRig(sig, isBlocked);
        if (rig) this.rigs.push(rig);
      }
    }

    // Update glowing lenses only when a signal changes state (almost zero CPU/GPU cost)
    for (const rig of this.rigs) {
      const phase = computeSignalPhase(this.clockSec, rig.data.phaseOffsetSec);
      if (phase.axisA !== rig.lastAxisA) {
        rig.lastAxisA = phase.axisA;
        rig.axisALamps.red.color.setHex(phase.axisA === 'red' ? LAMP_ON.red : LAMP_OFF.red);
        rig.axisALamps.yellow.color.setHex(phase.axisA === 'yellow' ? LAMP_ON.yellow : LAMP_OFF.yellow);
        rig.axisALamps.green.color.setHex(phase.axisA === 'green' ? LAMP_ON.green : LAMP_OFF.green);
      }
      if (phase.axisB !== rig.lastAxisB) {
        rig.lastAxisB = phase.axisB;
        rig.axisBLamps.red.color.setHex(phase.axisB === 'red' ? LAMP_ON.red : LAMP_OFF.red);
        rig.axisBLamps.yellow.color.setHex(phase.axisB === 'yellow' ? LAMP_ON.yellow : LAMP_OFF.yellow);
        rig.axisBLamps.green.color.setHex(phase.axisB === 'green' ? LAMP_ON.green : LAMP_OFF.green);
      }
      if (phase.pedestrianWalkA !== rig.lastPedA) {
        rig.lastPedA = phase.pedestrianWalkA;
        rig.pedWalkALamp.color.setHex(phase.pedestrianWalkA ? 0x22c55e : 0xef4444);
      }
      if (phase.pedestrianWalkB !== rig.lastPedB) {
        rig.lastPedB = phase.pedestrianWalkB;
        rig.pedWalkBLamp.color.setHex(phase.pedestrianWalkB ? 0x22c55e : 0xef4444);
      }
    }
  }

  dispose(): void {
    this.clearRigs();
    this.plinthGeo.dispose();
    this.poleGeo.dispose();
    this.hazardBandGeo.dispose();
    this.armGeo.dispose();
    this.headBoxGeo.dispose();
    this.pedBoxGeo.dispose();
    this.lensGeo.dispose();
    this.pedLensGeo.dispose();
    this.poleMat.dispose();
    this.plinthMat.dispose();
    this.hazardMat.dispose();
    this.headBoxMat.dispose();
    this.visorMat.dispose();
    this.braceGeo.dispose();
    this.visorGeo.dispose();
  }
}
