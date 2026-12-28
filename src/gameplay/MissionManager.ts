import * as THREE from 'three';
import { latLonToLocal } from '../map/CoordinateSystem';
import type { GeoRoad } from '../map/MapDataProvider';
import type { AudioService } from '../services/AudioService';
import type { WorldManager } from '../engine/WorldManager';
import type { VehicleKind } from './VehicleModels';
import { evaluateSpeedMilestone } from './weatherLogic';

export interface MumbaiMission {
  id: string;
  title: string;
  subtitle: string;
  targetLabel: string;
  targetLat: number;
  targetLon: number;
  rewardInr: number;
  recommendedVehicle: VehicleKind;
}

export interface ChaiRepairStop {
  id: string;
  name: string;
  lat: number;
  lon: number;
  costInr: number;
}

export const CHAI_REPAIR_STOPS: readonly ChaiRepairStop[] = [
  { id: 'repair_marine_drive', name: 'Marine Drive Garage & Chai', lat: 18.9384, lon: 72.8240, costInr: 50 },
  { id: 'repair_horniman', name: 'Fort Parsi Mechanic & Chai', lat: 18.9325, lon: 72.8323, costInr: 50 },
  { id: 'repair_csmt', name: 'CSMT Service Bay', lat: 18.9396, lon: 72.8350, costInr: 50 },
  { id: 'repair_dadar', name: 'Dadar Auto Works', lat: 19.0176, lon: 72.8428, costInr: 50 },
  { id: 'repair_bandra', name: 'Bandra Seafront Pit Stop', lat: 19.0548, lon: 72.8398, costInr: 50 },
  { id: 'repair_dharavi', name: 'Dharavi Bhangar & Repair Shed', lat: 19.0442, lon: 72.8578, costInr: 50 },
];

export interface MissionSnapshot {
  walletInr: number;
  completedMissions: number;
  coinsCollected: number;
  topSpeedKmh: number;
  discoveredCount: number;
  activeMission: MumbaiMission;
  distanceM: number;
  bearingDeg: number;
  targetX: number;
  targetZ: number;
  bannerText: string | null;
  bannerAtMs: number;
}

export const MUMBAI_MISSIONS: readonly MumbaiMission[] = [
  {
    id: 'gateway_fare',
    title: 'Gateway Heritage Drop',
    subtitle: 'Drive or walk south down Apollo Bunder to Gateway of India',
    targetLabel: 'Gateway of India',
    targetLat: 18.9220,
    targetLon: 72.8347,
    rewardInr: 500,
    recommendedVehicle: 'taxi',
  },
  {
    id: 'marine_drive_cruise',
    title: "Queen's Necklace Sunset",
    subtitle: 'Head west to Marine Drive Promenade overlooking Back Bay',
    targetLabel: 'Marine Drive',
    targetLat: 18.9405,
    targetLon: 72.8234,
    rewardInr: 650,
    recommendedVehicle: 'red_suv',
  },
  {
    id: 'csmt_commuter',
    title: 'CSMT Terminus Rush',
    subtitle: 'Beat peak-hour traffic to Chhatrapati Shivaji Maharaj Terminus',
    targetLabel: 'CSMT Terminus',
    targetLat: 18.9398,
    targetLon: 72.8355,
    rewardInr: 600,
    recommendedVehicle: 'auto',
  },
  {
    id: 'ambulance_byculla',
    title: '108 Emergency Medical Run',
    subtitle: 'Rush medical relief north toward JJ Hospital · Byculla',
    targetLabel: 'Byculla Hospital',
    targetLat: 18.9635,
    targetLon: 72.8338,
    rewardInr: 950,
    recommendedVehicle: 'ambulance',
  },
  {
    id: 'chowpatty_express',
    title: 'Girgaon Chowpatty Run',
    subtitle: 'Cruise past Back Bay curves up to Girgaon Chowpatty',
    targetLabel: 'Girgaon Chowpatty',
    targetLat: 18.9543,
    targetLon: 72.8130,
    rewardInr: 850,
    recommendedVehicle: 'yellow_suv',
  },
  {
    id: 'dadar_junction',
    title: 'Dadar Junction Transfer',
    subtitle: 'Reach Dadar Hub by road or ride WR-101 / CR-204 north',
    targetLabel: 'Dadar Junction',
    targetLat: 19.0178,
    targetLon: 72.8432,
    rewardInr: 1100,
    recommendedVehicle: 'bus',
  },
  {
    id: 'sealink_sprint',
    title: 'Bandra-Worli Sea Link Sprint',
    subtitle: 'Cross Mahim Bay to the twin cable-stayed pylons',
    targetLabel: 'Bandra-Worli Sea Link',
    targetLat: 19.0368,
    targetLon: 72.8172,
    rewardInr: 1350,
    recommendedVehicle: 'police',
  },
  {
    id: 'csia_airport',
    title: 'CSIA Airport Express',
    subtitle: 'Deliver international passengers to CSIA Terminal Gate',
    targetLabel: 'Mumbai Airport (CSIA)',
    targetLat: 19.0896,
    targetLon: 72.8656,
    rewardInr: 1600,
    recommendedVehicle: 'van',
  },
  {
    id: 'dharavi_bazaar',
    title: 'Dharavi Bazaar Supply Run',
    subtitle: 'Deliver goods across the lanes to Dharavi Fish & Kirana Market',
    targetLabel: 'Dharavi Bazaar',
    targetLat: 19.0444,
    targetLon: 72.8582,
    rewardInr: 900,
    recommendedVehicle: 'auto',
  },
  {
    id: 'worli_seaface',
    title: 'Haji Ali Sea Causeway',
    subtitle: 'Cruise the Arabian Sea curve to Haji Ali Dargah promenade',
    targetLabel: 'Haji Ali Dargah',
    targetLat: 18.98284,
    targetLon: 72.80881,
    rewardInr: 1050,
    recommendedVehicle: 'motorcycle',
  },
  {
    id: 'mahalaxmi_dash',
    title: 'Mahalaxmi Express Drop',
    subtitle: 'Beat peak traffic from South Mumbai to Mahalaxmi Station',
    targetLabel: 'Mahalaxmi Station',
    targetLat: 18.98109,
    targetLon: 72.82327,
    rewardInr: 800,
    recommendedVehicle: 'taxi',
  },
  {
    id: 'bandra_reclamation',
    title: 'Bandra West Promenade',
    subtitle: 'Escort VIPs north along the coast to Bandra West',
    targetLabel: 'Bandra West',
    targetLat: 19.0544,
    targetLon: 72.8402,
    rewardInr: 1250,
    recommendedVehicle: 'vip_suv',
  },
];

const STORAGE_KEY = 'bombay_streets_progress_v1';

interface SavedProgress {
  walletInr: number;
  completedMissions: number;
  coinsCollected: number;
  topSpeedKmh: number;
  missionIndex: number;
  discoveredLandmarks: string[];
  claimedSpeedMilestones: number[];
}

interface StreetCoin {
  mesh: THREE.Mesh;
  x: number;
  z: number;
  phase: number;
}

const DRIVABLE_ROAD_SET = new Set(['primary', 'secondary', 'tertiary', 'trunk', 'motorway']);

export class MissionManager {
  readonly rootGroup = new THREE.Group();

  private readonly beaconGroup = new THREE.Group();
  private readonly beaconRing: THREE.Mesh;
  private readonly beaconBeam: THREE.Mesh;
  private readonly coinGeo: THREE.CylinderGeometry;
  private readonly coinMat: THREE.MeshStandardMaterial;
  private readonly coins: StreetCoin[] = [];
  private readonly audio?: AudioService;

  private walletInr = 250;
  private completedMissions = 0;
  private coinsCollected = 0;
  private topSpeedKmh = 0;
  private missionIndex = 0;
  private readonly discoveredLandmarks = new Set<string>();
  private readonly claimedSpeedMilestones = new Set<number>();
  private topSpeedSaveTimer = 0;
  private topSpeedDirty = false;

  private targetX = 0;
  private targetZ = 0;
  private animTime = 0;
  private bannerText: string | null = null;
  private bannerAtMs = 0;
  private bannerExpiresAtMs = 0;
  private seed = 7;

  constructor(audio?: AudioService) {
    this.audio = audio;
    this.rootGroup.name = 'mumbai-missions-and-tokens';
    this.loadProgress();

    // Glowing 3D Mission Destination Beacon
    const ringGeo = new THREE.RingGeometry(4.8, 6.4, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.beaconRing = new THREE.Mesh(ringGeo, ringMat);
    this.beaconRing.position.y = 0.28;

    const beamGeo = new THREE.CylinderGeometry(2.0, 3.2, 110, 16, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    this.beaconBeam = new THREE.Mesh(beamGeo, beamMat);
    this.beaconBeam.position.y = 55;

    this.beaconGroup.add(this.beaconRing, this.beaconBeam);
    this.rootGroup.add(this.beaconGroup);

    // Golden Rupee Token geometry/material
    this.coinGeo = new THREE.CylinderGeometry(0.68, 0.68, 0.16, 16);
    this.coinGeo.rotateX(Math.PI / 2);
    this.coinMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xd97706,
      emissiveIntensity: 0.35,
      roughness: 0.22,
      metalness: 0.85,
    });

    this.syncMissionBeacon();
  }

  private loadProgress(): void {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<SavedProgress>;
      if (typeof parsed.walletInr === 'number') this.walletInr = parsed.walletInr;
      if (typeof parsed.completedMissions === 'number') {
        this.completedMissions = parsed.completedMissions;
      }
      if (typeof parsed.coinsCollected === 'number') this.coinsCollected = parsed.coinsCollected;
      if (typeof parsed.topSpeedKmh === 'number') this.topSpeedKmh = parsed.topSpeedKmh;
      if (typeof parsed.missionIndex === 'number') {
        this.missionIndex = Math.abs(Math.floor(parsed.missionIndex)) % MUMBAI_MISSIONS.length;
      }
      if (Array.isArray(parsed.discoveredLandmarks)) {
        for (const id of parsed.discoveredLandmarks) {
          if (typeof id === 'string') this.discoveredLandmarks.add(id);
        }
      }
      if (Array.isArray(parsed.claimedSpeedMilestones)) {
        for (const m of parsed.claimedSpeedMilestones) {
          if (typeof m === 'number') this.claimedSpeedMilestones.add(m);
        }
      }
    } catch {
      // Ignore storage failures in sandboxed browsers
    }
  }

  private saveProgress(): void {
    try {
      const payload: SavedProgress = {
        walletInr: this.walletInr,
        completedMissions: this.completedMissions,
        coinsCollected: this.coinsCollected,
        topSpeedKmh: this.topSpeedKmh,
        missionIndex: this.missionIndex,
        discoveredLandmarks: Array.from(this.discoveredLandmarks),
        claimedSpeedMilestones: Array.from(this.claimedSpeedMilestones),
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage errors
    }
  }

  private syncMissionBeacon(): void {
    const m = this.getActiveMission();
    const pos = latLonToLocal(m.targetLat, m.targetLon);
    this.targetX = pos.x;
    this.targetZ = pos.z;
    this.beaconGroup.position.set(this.targetX, 0, this.targetZ);
  }

  getActiveMission(): MumbaiMission {
    return MUMBAI_MISSIONS[this.missionIndex % MUMBAI_MISSIONS.length];
  }

  selectNextMission(): MumbaiMission {
    this.missionIndex = (this.missionIndex + 1) % MUMBAI_MISSIONS.length;
    this.syncMissionBeacon();
    this.saveProgress();
    return this.getActiveMission();
  }

  selectMissionById(id: string): MumbaiMission | null {
    const idx = MUMBAI_MISSIONS.findIndex((m) => m.id === id);
    if (idx < 0) return null;
    this.missionIndex = idx;
    this.syncMissionBeacon();
    this.saveProgress();
    return this.getActiveMission();
  }

  update(
    dt: number,
    playerX: number,
    playerZ: number,
    speedKmh: number,
    roads: GeoRoad[],
    world: WorldManager,
  ): void {
    this.animTime += dt;
    if (this.bannerText && performance.now() >= this.bannerExpiresAtMs) {
      this.bannerText = null;
      this.bannerExpiresAtMs = 0;
    }

    if (speedKmh > this.topSpeedKmh) {
      this.topSpeedKmh = speedKmh;
      this.topSpeedDirty = true;
    }
    if (this.topSpeedDirty) {
      this.topSpeedSaveTimer += dt;
      if (this.topSpeedSaveTimer >= 3.0) {
        this.topSpeedSaveTimer = 0;
        this.topSpeedDirty = false;
        this.saveProgress();
      }
    }

    // Animate beacon pulse & rotation
    const pulse = 1 + Math.sin(this.animTime * 3.4) * 0.14;
    this.beaconRing.scale.set(pulse, 1, pulse);
    this.beaconBeam.rotation.y += dt * 0.9;

    // Check active mission arrival
    const distToTarget = Math.hypot(playerX - this.targetX, playerZ - this.targetZ);
    if (distToTarget < 24) {
      const done = this.getActiveMission();
      this.walletInr += done.rewardInr;
      this.completedMissions += 1;
      const now = performance.now();
      this.bannerText = `Completed ${done.targetLabel}! +₹${done.rewardInr}`;
      this.bannerAtMs = now;
      this.bannerExpiresAtMs = now + 4500;
      this.audio?.playMissionComplete();
      this.selectNextMission();
    }

    // Maintain up to 14 golden rupee tokens cleanly on nearby open drivable OSM roads
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      const d = Math.hypot(c.x - playerX, c.z - playerZ);
      if (d < 4.5) {
        this.rootGroup.remove(c.mesh);
        this.coins.splice(i, 1);
        this.walletInr += 100;
        this.coinsCollected += 1;
        const now = performance.now();
        this.bannerText = 'Mumbai Token +₹100';
        this.bannerAtMs = now;
        this.bannerExpiresAtMs = now + 2400;
        this.audio?.playCoinPickup();
        this.saveProgress();
        continue;
      }
      if (d > 580) {
        this.rootGroup.remove(c.mesh);
        this.coins.splice(i, 1);
        continue;
      }
      c.phase += dt * 2.8;
      c.mesh.rotation.y = c.phase;
      c.mesh.position.y = 1.15 + Math.sin(c.phase * 1.4) * 0.22;
    }

    if (this.coins.length < 14 && roads.length > 0) {
      this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
      const road = roads[this.seed % roads.length];
      if (road && road.points.length >= 2 && DRIVABLE_ROAD_SET.has(road.roadClass)) {
        const pt = road.points[Math.floor(road.points.length / 2)];
        const d = Math.hypot(pt.x - playerX, pt.z - playerZ);
        if (
          d > 28 &&
          d < 420 &&
          !world.isBlockedByBuilding(pt.x, pt.z, 1.5) &&
          !world.isWaterAt(pt.x, pt.z)
        ) {
          const tooClose = this.coins.some((c) => Math.hypot(c.x - pt.x, c.z - pt.z) < 35);
          if (!tooClose) {
            const mesh = new THREE.Mesh(this.coinGeo, this.coinMat);
            mesh.position.set(pt.x, 1.15, pt.z);
            this.rootGroup.add(mesh);
            this.coins.push({ mesh, x: pt.x, z: pt.z, phase: this.seed % 6 });
          }
        }
      }
    }
  }

  hasDiscoveredLandmark(id: string): boolean {
    return this.discoveredLandmarks.has(id);
  }

  awardDiscoveryBonus(landmarkId: string, landmarkName: string, rewardInr = 150): boolean {
    if (this.discoveredLandmarks.has(landmarkId)) return false;
    this.discoveredLandmarks.add(landmarkId);
    this.walletInr += rewardInr;
    const now = performance.now();
    this.bannerText = `Discovered ${landmarkName}! +₹${rewardInr}`;
    this.bannerAtMs = now;
    this.bannerExpiresAtMs = now + 3200;
    this.audio?.playCoinPickup();
    this.saveProgress();
    return true;
  }

  tryClaimSpeedMilestone(speedKmh: number): { milestoneKmh: number; rewardInr: number } | null {
    const hit = evaluateSpeedMilestone(speedKmh, this.claimedSpeedMilestones);
    if (!hit) return null;
    this.claimedSpeedMilestones.add(hit.milestoneKmh);
    this.walletInr += hit.rewardInr;
    const now = performance.now();
    this.bannerText = `Speed Milestone ${hit.milestoneKmh} km/h! +₹${hit.rewardInr}`;
    this.bannerAtMs = now;
    this.bannerExpiresAtMs = now + 3200;
    this.audio?.playMissionComplete();
    this.saveProgress();
    return hit;
  }

  spendInr(amount: number): boolean {
    if (amount <= 0) return true;
    if (this.walletInr < amount) return false;
    this.walletInr -= amount;
    this.saveProgress();
    return true;
  }

  addBonusCash(amount: number, bannerText?: string): void {
    if (amount <= 0) return;
    this.walletInr += Math.round(amount);
    if (bannerText) {
      const now = performance.now();
      this.bannerText = bannerText;
      this.bannerAtMs = now;
      this.bannerExpiresAtMs = now + 2600;
    }
    this.audio?.playCoinPickup();
    this.saveProgress();
  }

  getCoinPositions(): Array<{ x: number; z: number }> {
    return this.coins.map((c) => ({ x: c.x, z: c.z }));
  }

  getSnapshot(playerX: number, playerZ: number): MissionSnapshot {
    const dx = this.targetX - playerX;
    const dz = this.targetZ - playerZ;
    const dist = Math.round(Math.hypot(dx, dz));
    // Bearing: 0° = North (-Z), 90° = East (+X), 180° = South (+Z), 270° = West (-X)
    const rawRad = Math.atan2(dx, -dz);
    const bearingDeg = Math.round(((THREE.MathUtils.radToDeg(rawRad) % 360) + 360) % 360);

    return {
      walletInr: this.walletInr,
      completedMissions: this.completedMissions,
      coinsCollected: this.coinsCollected,
      topSpeedKmh: this.topSpeedKmh,
      discoveredCount: this.discoveredLandmarks.size,
      activeMission: this.getActiveMission(),
      distanceM: dist,
      bearingDeg,
      targetX: this.targetX,
      targetZ: this.targetZ,
      bannerText: this.bannerText,
      bannerAtMs: this.bannerAtMs,
    };
  }

  dispose(): void {
    this.beaconGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        (obj.material as THREE.Material).dispose();
      }
    });
    this.coinGeo.dispose();
    this.coinMat.dispose();
  }
}
