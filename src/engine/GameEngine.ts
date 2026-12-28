import * as THREE from 'three';
import {
  GRAPHICS_PRESETS,
  TIME_THEMES,
  type GraphicsQuality,
  type TimeOfDayPreset,
} from '../config/graphicsConfig';
import { MUMBAI_LANDMARKS, MUMBAI_ORIGIN } from '../config/mapConfig';
import { EffectsManager } from '../gameplay/EffectsManager';
import {
  CHAI_REPAIR_STOPS,
  MissionManager,
  type MissionSnapshot,
} from '../gameplay/MissionManager';
import {
  PlayerController,
  type ControlMode,
  type PlayerStateSnapshot,
} from '../gameplay/PlayerController';
import { TrafficManager } from '../gameplay/TrafficManager';
import { TrafficSignalManager } from '../gameplay/TrafficSignalManager';
import { computeSignalPhase } from '../gameplay/trafficSignalLogic';
import { NavigationManager, type ActiveNavigationState } from '../gameplay/NavigationManager';
import { TrainManager, type ActiveTrainTelemetry } from '../gameplay/TrainManager';
import { TURBO_TIERS } from '../gameplay/drivingArcade';
import type { VehicleKind } from '../gameplay/VehicleModels';
import { WeatherManager } from '../gameplay/WeatherManager';
import {
  pickLatestBanner,
  WEATHER_CONFIGS,
  type WeatherPreset,
} from '../gameplay/weatherLogic';
import { latLonToLocal, localToLatLon } from '../map/CoordinateSystem';
import { AudioService } from '../services/AudioService';
import { GeocodingService, type SearchLocationResult } from '../services/GeocodingService';
import { CameraController, type CameraViewMode } from './CameraController';
import { SceneRenderer } from './Renderer';
import { WorldManager, type WorldLoadSummary } from './WorldManager';

const LANDMARK_COORDS = MUMBAI_LANDMARKS.map((lm) => {
  const pos = latLonToLocal(lm.lat, lm.lon);
  return { id: lm.id, name: lm.name, x: pos.x, z: pos.z };
});

const REPAIR_STOP_COORDS = CHAI_REPAIR_STOPS.map((rs) => {
  const pos = latLonToLocal(rs.lat, rs.lon);
  return { id: rs.id, name: rs.name, costInr: rs.costInr, x: pos.x, z: pos.z };
});

export interface MinimapSnapshot {
  playerX: number;
  playerZ: number;
  playerYawRad: number;
  missionTargetX: number;
  missionTargetZ: number;
  trains: ActiveTrainTelemetry[];
  parkedVehicles: Array<{ kind: VehicleKind; x: number; z: number }>;
  trafficVehicles: Array<{ x: number; z: number; isPolice: boolean; isConvoy: boolean }>;
  coins: Array<{ x: number; z: number }>;
  repairStops: Array<{ x: number; z: number; name: string }>;
  roads: ReturnType<WorldManager['getLoadedSnapshot']>['roads'];
  waterPolygons: ReturnType<WorldManager['getLoadedSnapshot']>['waterPolygons'];
  parkPolygons: ReturnType<WorldManager['getLoadedSnapshot']>['parkPolygons'];
  routePoints: Array<{ x: number; z: number }>;
  trafficSignals: Array<{ x: number; z: number; axisA: 'green' | 'yellow' | 'red'; axisB: 'green' | 'yellow' | 'red' }>;
}

export interface EngineTelemetry {
  lat: number;
  lon: number;
  terrainElevationM: number;
  cameraHeightM: number;
  headingDeg: number;
  areaName: string;
  streetName: string;
  quality: GraphicsQuality;
  timeOfDay: TimeOfDayPreset;
  autoTimeCycle: boolean;
  weather: WeatherPreset;
  controlMode: ControlMode;
  viewMode: CameraViewMode;
  speedKmh: number;
  vehicleHealth: number;
  nearRepairStop: string | null;
  activeVehicleLabel: string | null;
  activeVehicleHasSiren: boolean;
  sirenActive: boolean;
  activeTrainName: string | null;
  nearbyPrompt: string | null;
  muted: boolean;
  wantedStars: number;
  actionBanner: string | null;
  discoveredCount: number;
  totalLandmarks: number;
  trains: ActiveTrainTelemetry[];
  mission: MissionSnapshot;
  navigation: ActiveNavigationState;
  world: WorldLoadSummary;
  nitro: number;
  isBoosting: boolean;
  gear: string;
  rpm01: number;
  headlightsOn: boolean;
  paintHex: number;
  neonHex: number | null;
  turboLevel: number;
  isDrifting: boolean;
  driftScore: number;
  driftMultiplier: number;
  bestDriftScore: number;
  customizeNonce: number;
}

export class GameEngine {
  private readonly sceneRenderer: SceneRenderer;
  private readonly cameraController: CameraController;
  private readonly worldManager: WorldManager;
  private readonly audioService = new AudioService();
  private readonly trainManager: TrainManager;
  private readonly playerController: PlayerController;
  private readonly trafficManager = new TrafficManager();
  private readonly trafficSignalManager = new TrafficSignalManager();
  private readonly navigationManager = new NavigationManager();
  private readonly effectsManager = new EffectsManager();
  private readonly weatherManager = new WeatherManager();
  private readonly missionManager: MissionManager;
  private readonly geocoder = new GeocodingService();
  private lastNavState: ActiveNavigationState = {
    active: false,
    destLabel: '',
    destLat: 0,
    destLon: 0,
    destX: 0,
    destZ: 0,
    isHybridOffTile: false,
    guidance: null,
  };
  private lastFrameMs = performance.now();

  private readonly onTelemetry: (telemetry: EngineTelemetry) => void;
  private readonly resizeObserver: ResizeObserver;

  private frameId = 0;
  private elapsedSec = 0;
  private disposed = false;
  private lastHudEmitMs = 0;
  private lastStreamCheckMs = 0;
  private lastSyncedTileCount = -1;
  private spawnDrySnapped = false;
  private lastPlayerX = 0;
  private lastPlayerZ = 0;
  private wantedStars = 0;
  private wantedDecayTimer = 0;
  private actionBanner: string | null = null;
  private actionBannerAtMs = 0;
  private actionBannerExpiresAtMs = 0;
  private autoTimeCycle = false;
  private autoTimeCycleTimer = 0;
  private lastRepairHintId: string | null = null;
  private customizeNonce = 0;

  private exhaustTimer = 0;
  private dustTimer = 0;

  // Automatic adaptive FPS governor state (keeps laptops smooth without manual tweaking)
  private fpsSampleSum = 0;
  private fpsSampleFrames = 0;
  private fpsCooldownSec = 5.0;
  private fpsGraceEndSec = 5.0;
  private lastPerfBreakdown: Record<string, number> = {};

  constructor(
    container: HTMLElement,
    onTelemetry: (telemetry: EngineTelemetry) => void,
    onWebGLContextLost?: () => void,
  ) {
    this.onTelemetry = onTelemetry;
    this.sceneRenderer = new SceneRenderer(container, onWebGLContextLost);

    const maxAnisotropy = Math.min(
      8,
      this.sceneRenderer.renderer.capabilities.getMaxAnisotropy(),
    );
    this.worldManager = new WorldManager(maxAnisotropy);
    this.trainManager = new TrainManager(this.audioService);
    this.playerController = new PlayerController(
      this.worldManager,
      this.trainManager,
      this.audioService,
      this.trafficManager,
      this.effectsManager,
      {
        onVehicleCrash: (_ix, _iz, intensity, hitPoliceOrVip) => {
          this.cameraController.addShake(Math.min(1.25, intensity * 0.65));
          this.audioService.playCrashImpact(intensity);
          if (hitPoliceOrVip) {
            this.wantedStars = Math.min(3, Math.max(this.wantedStars, 2));
            this.wantedDecayTimer = 0;
            this.showBanner('VIP / POLICE IMPACT · MUMBAI POLICE ALERT', 3.4);
          } else if (intensity > 0.95) {
            this.wantedStars = Math.min(3, Math.max(this.wantedStars, 1));
            this.wantedDecayTimer = 0;
            this.showBanner('HIGH-SPEED COLLISION', 2.4);
          } else {
            this.showBanner('VEHICLE IMPACT', 1.8);
          }
        },
        onVehicleHijacked: (label, _kind, wasPoliceOrVip) => {
          this.cameraController.addShake(0.42);
          this.wantedStars = Math.min(3, Math.max(this.wantedStars, wasPoliceOrVip ? 2 : 1));
          this.wantedDecayTimer = 0;
          this.showBanner(
            wasPoliceOrVip
              ? `COMMANDEERED · ${label.toUpperCase()} · POLICE CHASE`
              : `CARJACKED · ${label.toUpperCase()}`,
            3.2,
          );
        },
        onPedestrianHit: (_ix, _iz, intensity, hitPoliceOfficer, label) => {
          this.cameraController.addShake(Math.min(0.65, intensity * 0.4));
          if (intensity >= 0.35) {
            this.audioService.playCrashImpact(Math.max(0.45, intensity));
          }
          if (hitPoliceOfficer) {
            this.wantedStars = Math.min(3, Math.max(this.wantedStars, 2));
            this.wantedDecayTimer = 0;
            this.showBanner('STRUCK TRAFFIC OFFICER · WANTED', 3.2);
          } else if (intensity >= 0.35) {
            this.wantedStars = Math.min(3, Math.max(this.wantedStars, 1));
            this.wantedDecayTimer = 0;
            this.showBanner(`STRUCK ${label}`, 2.1);
          }
        },
        onHornPressed: () => this.honkHorn(),
        onDriftBanked: (bankedScore, rewardInr, newRecord) => {
          const msg = newRecord
            ? `NEW DRIFT RECORD ${bankedScore}! +₹${rewardInr}`
            : rewardInr > 0
              ? `DRIFT COMBO ${bankedScore} · +₹${rewardInr}`
              : `CLEAN DRIFT ${bankedScore}`;
          if (rewardInr > 0) {
            this.missionManager.addBonusCash(rewardInr, msg);
          } else {
            this.showBanner(msg, 2.2);
          }
        },
      },
    );
    this.missionManager = new MissionManager(this.audioService);

    this.sceneRenderer.scene.add(this.worldManager.rootGroup);
    this.sceneRenderer.scene.add(this.trainManager.rootGroup);
    this.sceneRenderer.scene.add(this.playerController.rootGroup);
    this.sceneRenderer.scene.add(this.trafficManager.rootGroup);
    this.sceneRenderer.scene.add(this.trafficSignalManager.rootGroup);
    this.sceneRenderer.scene.add(this.navigationManager.rootGroup);
    this.sceneRenderer.scene.add(this.effectsManager.rootGroup);
    this.sceneRenderer.scene.add(this.weatherManager.rootGroup);
    this.sceneRenderer.scene.add(this.missionManager.rootGroup);

    this.cameraController = new CameraController(
      this.sceneRenderer.camera,
      this.sceneRenderer.renderer.domElement,
      {
        onInteract: () => this.handleInteract(),
        onToggleFly: () => this.toggleFlyMode(),
        onToggleView: () => this.cycleCameraView(),
        onRepair: () => this.repairActiveVehicle(),
        onAttack: () => this.playerController.triggerFightAttack(),
        onToggleHeadlights: () => this.toggleHeadlights(),
        onToggleCustomize: () => {
          this.customizeNonce += 1;
          this.emitTelemetryNow();
        },
        isCameraBlocked: (x, y, z) => this.worldManager.isPointInsideBuildingVolume(x, y, z, 0.9),
      },
    );

    // Pick a smooth default quality preset for laptops / integrated GPUs / mobile
    const isConstrainedDevice =
      this.sceneRenderer.isLowPowerGpu ||
      window.matchMedia('(pointer: coarse)').matches ||
      window.innerWidth < 1024 ||
      (typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 8);
    this.setQuality(isConstrainedDevice ? 'medium' : 'high');

    this.resizeObserver = new ResizeObserver(() => {
      if (this.disposed) return;
      this.sceneRenderer.resize(container.clientWidth, container.clientHeight);
    });
    this.resizeObserver.observe(container);

    // Expose inspection hook for automated verification
    (window as unknown as Record<string, unknown>).__MUMBAI_GIS__ = {
      getTelemetry: () => this.lastTelemetrySnapshot(),
      flyTo: (lat: number, lon: number, dist = 100, heading = 315) =>
        this.teleportTo(lat, lon, dist, heading),
      setQuality: (q: GraphicsQuality) => this.setQuality(q),
      setTimeOfDay: (t: TimeOfDayPreset) => this.setTimeOfDay(t),
      setAutoTimeCycle: (on: boolean) => this.setAutoTimeCycle(on),
      setWeather: (w: WeatherPreset) => this.setWeather(w),
      repairVehicle: () => this.repairActiveVehicle(),
      boardTrain: (id: string) => this.boardTrain(id),
      spawnVehicle: (kind: VehicleKind) => this.spawnAndDrive(kind),
      toggleFlyMode: () => this.toggleFlyMode(),
      toggleSiren: () => this.toggleSiren(),
      selectMission: (id: string) => this.selectMission(id),
      nextMission: () => this.nextMission(),
      setDestination: (lat: number, lon: number, label = 'Destination') =>
        this.setNavigationDestination(lat, lon, label),
      clearDestination: () => this.clearNavigationDestination(),
      getSignals: () => this.trafficSignalManager.getSignals(),
      getStreetFights: () =>
        this.trafficManager.getActiveStreetFights().map((sf) => ({
          id: sf.id,
          x: sf.x,
          z: sf.z,
          ...localToLatLon(sf.x, sf.z),
        })),
      getPerfStats: () => {
        let meshes = 0;
        let instanced = 0;
        let shadowCasters = 0;
        let groups = 0;
        let physMats = 0;
        const matSet = new Set<THREE.Material>();
        const geoSet = new Set<THREE.BufferGeometry>();
        const topGroups: Array<{
          name: string;
          meshes: number;
          shadowCasters: number;
          instanced: number;
          visibleTris: number;
          visibleMeshes: number;
        }> = [];
        const triMeshes: Array<{ name: string; group: string; tris: number; count: number; castShadow: boolean }> = [];
        for (const child of this.sceneRenderer.scene.children) {
          let gm = 0;
          let gs = 0;
          let gi = 0;
          let gVisTris = 0;
          let gVisMeshes = 0;
          const groupLabel = child.name || child.type;
          const walk = (obj: THREE.Object3D, parentVisible: boolean) => {
            const vis = parentVisible && obj.visible;
            if (obj instanceof THREE.Mesh) {
              gm++;
              meshes++;
              const isInst = obj instanceof THREE.InstancedMesh;
              if (isInst) {
                gi++;
                instanced++;
              }
              if (obj.castShadow) {
                gs++;
                shadowCasters++;
              }
              if (obj.geometry) {
                geoSet.add(obj.geometry);
                if (vis) {
                  const idx = obj.geometry.index;
                  const pos = obj.geometry.attributes?.position;
                  const baseTris = idx ? idx.count / 3 : (pos ? pos.count / 3 : 0);
                  const count = isInst ? obj.count : 1;
                  const totalTris = Math.round(baseTris * count);
                  gVisTris += totalTris;
                  gVisMeshes++;
                  if (totalTris >= 20000) {
                    triMeshes.push({
                      name: obj.name || obj.parent?.name || obj.type,
                      group: groupLabel,
                      tris: totalTris,
                      count,
                      castShadow: obj.castShadow,
                    });
                  }
                }
              }
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
              for (const m of mats) {
                if (m && !matSet.has(m)) {
                  matSet.add(m);
                  if (m instanceof THREE.MeshPhysicalMaterial) physMats++;
                }
              }
            } else if (obj instanceof THREE.Group) {
              groups++;
            }
            for (const sub of obj.children) walk(sub, vis);
          };
          walk(child, true);
          topGroups.push({
            name: groupLabel,
            meshes: gm,
            shadowCasters: gs,
            instanced: gi,
            visibleTris: gVisTris,
            visibleMeshes: gVisMeshes,
          });
        }
        const info = this.sceneRenderer.renderer.info;
        return {
          renderCalls: info.render.calls,
          renderTriangles: info.render.triangles,
          memoryGeos: info.memory.geometries,
          memoryTextures: info.memory.textures,
          uniqueMaterials: matSet.size,
          physicalMaterials: physMats,
          uniqueGeos: geoSet.size,
          totalMeshes: meshes,
          totalInstanced: instanced,
          totalShadowCasters: shadowCasters,
          totalGroups: groups,
          topGroups: topGroups.sort((a, b) => b.visibleTris - a.visibleTris),
          topTriMeshes: triMeshes.sort((a, b) => b.tris - a.tris).slice(0, 15),
          cpuMs: this.lastPerfBreakdown,
        };
      },
    };

    void this.loadWorld();
    this.startLoop();
  }

  async loadWorld(): Promise<void> {
    await this.worldManager.loadInitialRegion(() => {
      this.emitTelemetryNow();
    });
    this.playerController.relocateToSafeStreets();
    const snap = this.playerController.getStateSnapshot();
    this.cameraController.snapBehindTarget(snap.x, snap.z, snap.yawRad, 0.92, 7.4, snap.y);
    if (!this.sceneRenderer.isSoftwareGl) {
      this.sceneRenderer.renderer.compile(
        this.sceneRenderer.scene,
        this.sceneRenderer.camera,
      );
      this.sceneRenderer.forceShadowRefresh();
    }
    this.emitTelemetryNow();
  }

  private teleportSeq = 0;

  teleportTo(lat: number, lon: number, distanceM = 100, headingDeg = 315): void {
    const seq = ++this.teleportSeq;
    this.actionBanner = null;
    this.actionBannerExpiresAtMs = 0;
    this.playerController.teleportToLatLon(lat, lon);
    const snap = this.playerController.getStateSnapshot();
    const resnapAfterStream = () => {
      if (seq !== this.teleportSeq) return;
      if (this.playerController.getMode() === 'fly') return;
      this.playerController.teleportToLatLon(lat, lon);
      const updated = this.playerController.getStateSnapshot();
      this.cameraController.snapBehindTarget(updated.x, updated.z, updated.yawRad, 0.92, 7.4, updated.y);
      this.sceneRenderer.forceShadowRefresh();
      this.emitTelemetryNow();
    };
    if (this.cameraController.getViewMode() === 'free_fly') {
      this.cameraController.flyToLatLon(lat, lon, distanceM, headingDeg);
      const focus = this.cameraController.getFocusPosition(snap);
      void this.worldManager
        .updateStreamingFocus(
          focus.focusX,
          focus.focusZ,
          GRAPHICS_PRESETS[this.sceneRenderer.getQuality()].tileStreamRadius,
          () => this.emitTelemetryNow(),
        )
        .then(resnapAfterStream);
    } else {
      this.cameraController.snapBehindTarget(snap.x, snap.z, snap.yawRad, 0.92, 7.4, snap.y);
      void this.worldManager
        .updateStreamingFocus(
          snap.x,
          snap.z,
          GRAPHICS_PRESETS[this.sceneRenderer.getQuality()].tileStreamRadius,
          () => this.emitTelemetryNow(),
        )
        .then(resnapAfterStream);
    }
    this.sceneRenderer.forceShadowRefresh();
    this.emitTelemetryNow();
  }

  resetOrigin(): void {
    this.teleportTo(MUMBAI_ORIGIN.lat, MUMBAI_ORIGIN.lon, 100, 315);
  }

  private showBanner(text: string, durationSec = 2.8): void {
    const now = performance.now();
    this.actionBanner = text;
    this.actionBannerAtMs = now;
    this.actionBannerExpiresAtMs = now + durationSec * 1000;
  }

  handleInteract(): void {
    const prevMode = this.playerController.getMode();
    this.playerController.handleInteractPress();
    const nextMode = this.playerController.getMode();
    if (nextMode === 'walk' && this.cameraController.getViewMode() === 'free_fly') {
      this.cameraController.setViewMode('third_person');
    } else if (prevMode !== 'drive' && nextMode === 'drive') {
      this.cameraController.setViewMode('third_person');
      const snap = this.playerController.getStateSnapshot();
      const kind = snap.activeVehicleKind;
      const isBus = kind === 'bus';
      const isHeavy = kind === 'van' || kind === 'truck' || kind === 'fire_truck';
      this.cameraController.snapBehindTarget(
        snap.x,
        snap.z,
        snap.yawRad,
        isBus ? 1.95 : isHeavy ? 1.28 : 0.92,
        isBus ? 14.5 : isHeavy ? 9.6 : 8.2,
        snap.y,
      );
    }
    this.emitTelemetryNow();
  }

  spawnAndDrive(kind: VehicleKind): void {
    this.cameraController.setViewMode('third_person');
    this.playerController.spawnAndEnterVehicle(kind);
    const snap = this.playerController.getStateSnapshot();
    const isBus = kind === 'bus';
    const isHeavy = kind === 'van' || kind === 'truck' || kind === 'fire_truck';
    this.cameraController.snapBehindTarget(
      snap.x,
      snap.z,
      snap.yawRad,
      isBus ? 1.95 : isHeavy ? 1.28 : 0.92,
      isBus ? 14.5 : isHeavy ? 9.6 : 8.2,
      snap.y,
    );
    this.emitTelemetryNow();
  }

  boardTrain(trainId: string): void {
    this.cameraController.setViewMode('third_person');
    this.playerController.boardTrainById(trainId);
    const snap = this.playerController.getStateSnapshot();
    this.cameraController.snapBehindTarget(snap.x, snap.z, snap.yawRad, 7.0, 24);
    this.emitTelemetryNow();
  }

  toggleFlyMode(): void {
    const nextMode = this.playerController.toggleFlyMode();
    if (nextMode === 'fly') {
      const snap = this.playerController.getStateSnapshot();
      const gps = localToLatLon(snap.x, snap.z);
      this.cameraController.setViewMode('free_fly');
      this.cameraController.flyToLatLon(gps.lat, gps.lon, 110, 315);
    } else {
      this.cameraController.setViewMode('third_person');
    }
    this.emitTelemetryNow();
  }

  cycleCameraView(): void {
    const curr = this.cameraController.getViewMode();
    if (curr === 'free_fly') {
      this.toggleFlyMode();
    } else if (curr === 'third_person') {
      this.cameraController.setViewMode('first_person');
    } else {
      this.cameraController.setViewMode('third_person');
    }
    this.emitTelemetryNow();
  }

  setQuality(quality: GraphicsQuality, isAuto = false): void {
    if (!isAuto) {
      this.sceneRenderer.setDynamicPixelRatioScale(1.0);
      this.sceneRenderer.setPostProcessingOverride(null);
      this.fpsSampleSum = 0;
      this.fpsSampleFrames = 0;
      this.fpsCooldownSec = 6.0;
    }
    this.sceneRenderer.setQuality(quality);
    const preset = GRAPHICS_PRESETS[quality];
    this.trafficManager.setLimits(preset.maxTrafficVehicles, preset.maxPedestrians);
    this.weatherManager.setAmbientDustEnabled(quality !== 'low');
    const pState = this.playerController.getStateSnapshot();
    this.worldManager.setStreamRadius(preset.tileStreamRadius, pState.x, pState.z, () => {
      this.emitTelemetryNow();
    });
    this.emitTelemetryNow();
  }

  setTimeOfDay(preset: TimeOfDayPreset, keepAutoCycle = false): void {
    if (!keepAutoCycle) {
      this.autoTimeCycle = false;
      this.autoTimeCycleTimer = 0;
    }
    this.sceneRenderer.setTimeOfDay(preset);
    this.worldManager.setNightEmissive(TIME_THEMES[preset].windowEmissiveIntensity);
    this.emitTelemetryNow();
  }

  setAutoTimeCycle(enabled: boolean): void {
    this.autoTimeCycle = enabled;
    this.autoTimeCycleTimer = 0;
    this.showBanner(enabled ? 'AUTO DAY→SUNSET→NIGHT ON' : 'AUTO TIME CYCLE PAUSED', 1.8);
    this.emitTelemetryNow();
  }

  setWeather(preset: WeatherPreset): void {
    const cfg = WEATHER_CONFIGS[preset];
    this.weatherManager.setWeather(preset);
    this.audioService.setRainAmbience(preset === 'monsoon');
    this.sceneRenderer.setWeatherAtmosphere(cfg.fogScale, cfg.exposureScale);
    this.worldManager.setRoadWetness(cfg.roadRoughness);
    this.playerController.setWetGrip(cfg.wetGripFactor);
    this.showBanner(`WEATHER · ${cfg.label.toUpperCase()}`, 2.0);
    this.emitTelemetryNow();
  }

  setVehiclePaint(hex: number): void {
    this.playerController.setVehiclePaint(hex);
    this.showBanner('PAINT APPLIED', 1.5);
    this.emitTelemetryNow();
  }

  setNeonColor(hex: number | null): void {
    this.playerController.setNeonColor(hex);
    this.showBanner(hex === null ? 'UNDERGLOW OFF' : 'UNDERGLOW NEON ON', 1.5);
    this.emitTelemetryNow();
  }

  toggleHeadlights(): void {
    const on = this.playerController.toggleHeadlights();
    this.showBanner(on ? 'HEADLIGHTS HIGH BEAM ON' : 'HEADLIGHTS AUTO', 1.5);
    this.emitTelemetryNow();
  }

  upgradeTurbo(): void {
    const curr = this.playerController.getTurboLevel();
    const next = TURBO_TIERS[curr + 1];
    if (!next) {
      this.showBanner('TURBO MAXED · TWIN TURBO', 2.0);
      return;
    }
    if (!this.missionManager.spendInr(next.costInr)) {
      this.showBanner(`NEED ₹${next.costInr} FOR ${next.label.toUpperCase()}`, 2.4);
      return;
    }
    this.playerController.setTurboLevel(next.level);
    this.audioService.playMissionComplete();
    this.showBanner(`INSTALLED ${next.label.toUpperCase()} · +POWER!`, 2.8);
    this.emitTelemetryNow();
  }

  repairActiveVehicle(): void {
    const pState = this.playerController.getStateSnapshot();
    if (pState.mode !== 'drive') return;
    if (pState.vehicleHealth >= 100) {
      this.showBanner('VEHICLE ALREADY AT 100% HP', 1.6);
      this.emitTelemetryNow();
      return;
    }
    const nearStop = this.findNearestRepairStop(pState.x, pState.z);
    const cost = nearStop ? nearStop.costInr : 50;
    const paid = this.missionManager.spendInr(cost);
    this.playerController.repairActiveVehicle();
    this.audioService.playRepairChime();
    this.showBanner(
      paid
        ? `REPAIRED 100% HP · -₹${cost}${nearStop ? ` (${nearStop.name})` : ' (Roadside)'}`
        : 'FREE MECHANIC ASSIST · 100% HP',
      2.6,
    );
    this.emitTelemetryNow();
  }

  private findNearestRepairStop(x: number, z: number): (typeof REPAIR_STOP_COORDS)[number] | null {
    for (const rs of REPAIR_STOP_COORDS) {
      if (Math.hypot(x - rs.x, z - rs.z) < 42) return rs;
    }
    return null;
  }

  toggleMute(): void {
    this.audioService.unlock();
    this.audioService.setMuted(!this.audioService.isMuted());
    this.emitTelemetryNow();
  }

  toggleSiren(): void {
    this.playerController.toggleSiren();
    this.emitTelemetryNow();
  }

  honkHorn(): void {
    this.audioService.playVehicleHorn();
    const { reacted, nearestDist } = this.trafficManager.triggerHornReaction(
      this.lastPlayerX,
      this.lastPlayerZ,
      30,
    );
    if (reacted > 0) {
      const spoken = this.audioService.speakStreetVoice(
        'honk',
        Number.isFinite(nearestDist) ? nearestDist : 8,
      );
      this.showBanner(
        spoken ? `"${spoken}"` : `HORN · ${reacted} giving side`,
        2.2,
      );
    }
  }

  selectMission(missionId: string): void {
    this.missionManager.selectMissionById(missionId);
    this.emitTelemetryNow();
  }

  nextMission(): void {
    this.missionManager.selectNextMission();
    this.emitTelemetryNow();
  }

  setNavigationDestination(lat: number, lon: number, label: string): void {
    const snap = this.playerController.getStateSnapshot();
    const loadedSnap = this.worldManager.getLoadedSnapshot();
    const route = this.navigationManager.setDestination(
      lat,
      lon,
      label,
      snap.x,
      snap.z,
      loadedSnap.roads,
    );
    this.lastNavState = this.navigationManager.update(0, snap.x, snap.z, 11, loadedSnap.roads);
    const distStr =
      route.totalDistanceM >= 1000
        ? `${(route.totalDistanceM / 1000).toFixed(1)} km`
        : `${Math.round(route.totalDistanceM)} m`;
    this.showBanner(`ROUTE SET · ${label.toUpperCase()} (${distStr})`, 2.6);
    this.emitTelemetryNow();
  }

  clearNavigationDestination(): void {
    this.navigationManager.clearDestination();
    this.lastNavState = {
      active: false,
      destLabel: '',
      destLat: 0,
      destLon: 0,
      destX: 0,
      destZ: 0,
      isHybridOffTile: false,
      guidance: null,
    };
    this.showBanner('NAVIGATION CLEARED', 1.6);
    this.emitTelemetryNow();
  }

  setVirtualKey(code: string, pressed: boolean): void {
    if (pressed) {
      this.audioService.unlock();
      if (code === 'KeyJ' || code === 'KeyZ') {
        this.playerController.triggerFightAttack();
      }
      this.cameraController.pressedKeys.add(code);
    } else {
      this.cameraController.pressedKeys.delete(code);
    }
  }

  searchLocations(query: string): SearchLocationResult[] {
    const { labels } = this.worldManager.getLoadedSnapshot();
    return this.geocoder.search(query, labels);
  }

  getMinimapSnapshot(): MinimapSnapshot {
    const snap = this.worldManager.getLoadedSnapshot();
    const player = this.playerController.getStateSnapshot();
    const focus = this.cameraController.getFocusPosition(player);
    const mSnap = this.missionManager.getSnapshot(player.x, player.z);
    return {
      playerX: focus.focusX,
      playerZ: focus.focusZ,
      playerYawRad: player.yawRad,
      missionTargetX: mSnap.targetX,
      missionTargetZ: mSnap.targetZ,
      trains: this.trainManager.getTrainTelemetry(),
      parkedVehicles: this.playerController.getParkedPositions(),
      trafficVehicles: this.trafficManager.getTrafficLocations(),
      coins: this.missionManager.getCoinPositions(),
      repairStops: REPAIR_STOP_COORDS.map((rs) => ({ x: rs.x, z: rs.z, name: rs.name })),
      roads: snap.roads,
      waterPolygons: snap.waterPolygons,
      parkPolygons: snap.parkPolygons,
      routePoints: this.navigationManager.getActiveRoute()?.points.map((pt) => ({ x: pt.x, z: pt.z })) ?? [],
      trafficSignals: this.trafficSignalManager.getSignals().map((sig) => {
        const phase = computeSignalPhase(this.trafficSignalManager.getClockSec(), sig.phaseOffsetSec);
        return { x: sig.x, z: sig.z, axisA: phase.axisA, axisB: phase.axisB };
      }),
    };
  }

  private lastTelemetrySnapshot(): EngineTelemetry {
    const p = this.playerController.getStateSnapshot();
    const focus = this.cameraController.getFocusPosition(p);
    return this.buildTelemetry(
      focus.focusX,
      focus.focusZ,
      Math.round(this.sceneRenderer.camera.position.y),
      this.cameraController.getHeadingDeg(),
      p,
    );
  }

  private buildTelemetry(
    focusX: number,
    focusZ: number,
    distanceM: number,
    headingDeg: number,
    pState: PlayerStateSnapshot,
  ): EngineTelemetry {
    const gps = localToLatLon(focusX, focusZ);
    const context = this.worldManager.findNearestContext(focusX, focusZ);
    const mSnap = this.missionManager.getSnapshot(pState.x, pState.z);
    const nearStop = pState.mode === 'drive' ? this.findNearestRepairStop(pState.x, pState.z) : null;
    const mergedBanner = pickLatestBanner(
      this.actionBanner ? { text: this.actionBanner, atMs: this.actionBannerAtMs } : null,
      mSnap.bannerText ? { text: mSnap.bannerText, atMs: mSnap.bannerAtMs } : null,
    );
    return {
      lat: gps.lat,
      lon: gps.lon,
      terrainElevationM: this.worldManager.terrainProvider.sampleElevationMeters(gps.lat, gps.lon),
      cameraHeightM: Math.round(distanceM),
      headingDeg,
      areaName: context.areaName,
      streetName: context.streetName,
      quality: this.sceneRenderer.getQuality(),
      timeOfDay: this.sceneRenderer.getTimeOfDay(),
      autoTimeCycle: this.autoTimeCycle,
      weather: this.weatherManager.getWeather(),
      controlMode: pState.mode,
      viewMode: this.cameraController.getViewMode(),
      speedKmh: pState.speedKmh,
      vehicleHealth: pState.vehicleHealth,
      nearRepairStop: nearStop?.name ?? null,
      activeVehicleLabel: pState.activeVehicleLabel,
      activeVehicleHasSiren: pState.activeVehicleHasSiren,
      sirenActive: pState.sirenActive,
      activeTrainName: pState.activeTrainName,
      nearbyPrompt: pState.nearbyPrompt,
      muted: this.audioService.isMuted(),
      wantedStars: this.wantedStars,
      actionBanner: mergedBanner,
      discoveredCount: mSnap.discoveredCount,
      totalLandmarks: LANDMARK_COORDS.length,
      trains: this.trainManager.getTrainTelemetry(),
      mission: mSnap,
      navigation: this.lastNavState,
      world: this.worldManager.getSummary(),
      nitro: pState.nitro ?? 100,
      isBoosting: Boolean(pState.isBoosting),
      gear: pState.gear ?? 'N',
      rpm01: pState.rpm01 ?? 0.14,
      headlightsOn: Boolean(pState.headlightsOn),
      paintHex: pState.paintHex ?? 0x1452f0,
      neonHex: pState.neonHex ?? null,
      turboLevel: pState.turboLevel ?? 0,
      isDrifting: Boolean(pState.isDrifting),
      driftScore: pState.driftScore ?? 0,
      driftMultiplier: pState.driftMultiplier ?? 1,
      bestDriftScore: pState.bestDriftScore ?? 0,
      customizeNonce: this.customizeNonce,
    };
  }

  private emitTelemetryNow(): void {
    const pState = this.playerController.getStateSnapshot();
    const camState = this.cameraController.update(0.001, pState);
    this.onTelemetry(
      this.buildTelemetry(
        camState.focusX,
        camState.focusZ,
        camState.distanceM,
        camState.headingDeg,
        pState,
      ),
    );
  }

  private afterDraw(cb: () => void): void {
    const gl = this.sceneRenderer.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;

      const frameNowMs = performance.now();
      const dt = Math.min(0.1, Math.max(0.001, (frameNowMs - this.lastFrameMs) * 0.001));
      this.lastFrameMs = frameNowMs;
      this.elapsedSec += dt;
      const tod = this.sceneRenderer.getTimeOfDay();
      const isNightOrSunset = tod !== 'day';

      const camYaw = this.cameraController.getYawRad();
      const keys = this.cameraController.getViewMode() === 'free_fly'
        ? new Set<string>()
        : this.cameraController.pressedKeys;

      const t0 = performance.now();
      const pState = this.playerController.update(dt, keys, camYaw, isNightOrSunset);
      this.lastPlayerX = pState.x;
      this.lastPlayerZ = pState.z;
      const camState = this.cameraController.update(dt, pState);
      const tPlayer = performance.now();

      if (this.actionBanner && frameNowMs >= this.actionBannerExpiresAtMs) {
        this.actionBanner = null;
        this.actionBannerExpiresAtMs = 0;
      }

      if (this.autoTimeCycle) {
        this.autoTimeCycleTimer += dt;
        if (this.autoTimeCycleTimer >= 45) {
          this.autoTimeCycleTimer = 0;
          const order: TimeOfDayPreset[] = ['day', 'sunset', 'night'];
          const next = order[(order.indexOf(tod) + 1) % order.length];
          this.setTimeOfDay(next, true);
        }
      }

      this.trainManager.update(dt, camState.focusX, camState.focusZ);
      this.worldManager.updateEnvironment(this.elapsedSec);
      this.worldManager.updateTileLOD(camState.focusX, camState.focusZ);
      this.worldManager.updateDharavi(
        dt,
        pState.x,
        pState.z,
        pState.speedKmh / 3.6,
        (msg, shake) => {
          this.showBanner(msg, 2.6);
          if (shake) {
            this.cameraController.addShake(0.45);
          }
        },
        pState.y,
      );
      // Subtle exhaust wisps, tire dust, and monsoon spray behind the driven vehicle (visual-only)
      if (pState.mode === 'drive') {
        const headingRad = pState.yawRad;
        const backX = -Math.sin(headingRad);
        const backZ = Math.cos(headingRad);
        const isWet = this.weatherManager.getWeather() === 'monsoon';
        const isBoost = Boolean(pState.isBoosting);
        this.exhaustTimer += dt;
        if (this.exhaustTimer >= (isBoost ? 0.08 : 0.22)) {
          this.exhaustTimer = 0;
          this.effectsManager.spawnExhaustWisp(
            pState.x + backX * 2.1,
            pState.y + 0.34,
            pState.z + backZ * 2.1,
            isBoost,
          );
        }
        if (pState.speedKmh > (isWet ? 18 : 34)) {
          this.dustTimer += dt;
          if (this.dustTimer >= (isWet ? 0.1 : 0.16)) {
            this.dustTimer = 0;
            const sideX = Math.cos(headingRad) * 0.78;
            const sideZ = Math.sin(headingRad) * 0.78;
            const scale = isWet ? 1.25 : 0.95;
            this.effectsManager.spawnRoadDust(
              pState.x + backX * 1.65 + sideX,
              pState.y,
              pState.z + backZ * 1.65 + sideZ,
              isWet,
              scale,
            );
            this.effectsManager.spawnRoadDust(
              pState.x + backX * 1.65 - sideX,
              pState.y,
              pState.z + backZ * 1.65 - sideZ,
              isWet,
              scale,
            );
          }
        }
      }

      this.effectsManager.update(dt);
      this.weatherManager.update(dt, camState.focusX, Math.max(4, pState.y), camState.focusZ);
      const tWorldFx = performance.now();

      const loadedSnap = this.worldManager.getLoadedSnapshot();
      this.trafficSignalManager.update(
        dt,
        camState.focusX,
        camState.focusZ,
        loadedSnap.roads,
        (x, z, r) => {
          if (this.worldManager.isBlockedByBuilding(x, z, r)) return true;
          const pad = Math.max(r, 0.85);
          for (const [ox, oz] of [
            [0, 0],
            [pad, 0],
            [-pad, 0],
            [0, pad],
            [0, -pad],
          ] as const) {
            const br = this.worldManager.sampleBridgeElevation(x + ox, z + oz);
            if (br.onBridge && br.y > 0.08 && br.y < 6.6) return true;
          }
          return false;
        },
      );
      this.lastNavState = this.navigationManager.update(
        dt,
        pState.x,
        pState.z,
        pState.speedKmh / 3.6,
        loadedSnap.roads,
        (arrivedLabel) => {
          this.audioService.playMissionComplete();
          this.showBanner(`ARRIVED AT ${arrivedLabel.toUpperCase()}`, 3.4);
        },
      );
      const tNav = performance.now();
      this.trafficManager.update(
        dt,
        camState.focusX,
        camState.focusZ,
        loadedSnap.roads,
        isNightOrSunset,
        pState.x,
        pState.z,
        pState.speedKmh / 3.6,
        this.trainManager.getCrossingGateStates(),
        this.wantedStars,
        () => this.audioService.playPoliceWhistle(),
        (x, z, r, y, px, pz) =>
          this.worldManager.isSolidObstacleAt(x, z, r, y ?? 0, px ?? x, pz ?? z),
        (x, z, py) => this.worldManager.sampleBridgeElevation(x, z, py),
        (x, y, z) => {
          this.effectsManager.spawnFightImpact(x, y, z);
          this.audioService.playFightPunchImpact(Math.hypot(x - pState.x, z - pState.z));
        },
        (category, distanceM) => this.audioService.speakStreetVoice(category, distanceM),
        this.trafficSignalManager.getSignals(),
        this.trafficSignalManager.getClockSec(),
      );
      const tTraffic = performance.now();
      this.audioService.setCrowdMurmur(
        this.trafficManager.getNearbyPedestrianCount(pState.x, pState.z, 26),
      );

      if (this.wantedStars > 0) {
        const nearestPoliceM = this.trafficManager.getNearestPoliceDistance(pState.x, pState.z);
        if (nearestPoliceM > 125) {
          this.wantedDecayTimer += dt;
          if (this.wantedDecayTimer >= 12) {
            this.wantedStars = Math.max(0, this.wantedStars - 1);
            this.wantedDecayTimer = 0;
            if (this.wantedStars === 0) {
              this.showBanner('POLICE EVADED · WANTED CLEARED', 2.4);
            }
          }
        } else {
          this.wantedDecayTimer = 0;
        }
      }

      // Pass actual player coords (never Free Fly camera focus) for missions & rupee tokens
      this.missionManager.update(
        dt,
        pState.x,
        pState.z,
        pState.speedKmh,
        loadedSnap.roads,
        this.worldManager,
      );

      if (pState.mode === 'drive') {
        const milestone = this.missionManager.tryClaimSpeedMilestone(pState.speedKmh);
        if (milestone) {
          this.showBanner(
            `SPEED MILESTONE ${milestone.milestoneKmh} KM/H · +₹${milestone.rewardInr}`,
            3.2,
          );
        }
        const nearStop = this.findNearestRepairStop(pState.x, pState.z);
        if (nearStop && pState.vehicleHealth < 85 && this.lastRepairHintId !== nearStop.id) {
          this.lastRepairHintId = nearStop.id;
          this.showBanner(`NEAR ${nearStop.name.toUpperCase()} · PRESS [P] TO REPAIR`, 2.8);
        } else if (!nearStop) {
          this.lastRepairHintId = null;
        }
      }

      const tPreRender = performance.now();
      this.sceneRenderer.updateLightFocus(camState.focusX, camState.focusZ);
      this.sceneRenderer.render();
      const tEnd = performance.now();
      this.lastPerfBreakdown = {
        player: Number((tPlayer - t0).toFixed(2)),
        worldFx: Number((tWorldFx - tPlayer).toFixed(2)),
        navSig: Number((tNav - tWorldFx).toFixed(2)),
        traffic: Number((tTraffic - tNav).toFixed(2)),
        mission: Number((tPreRender - tTraffic).toFixed(2)),
        render: Number((tEnd - tPreRender).toFixed(2)),
        total: Number((tEnd - t0).toFixed(2)),
      };

      // Automatic adaptive FPS scaling for slower laptops (skips software GL & hidden tabs)
      if (!this.sceneRenderer.isSoftwareGl && !document.hidden && dt < 0.095) {
        if (this.elapsedSec >= this.fpsGraceEndSec) {
          if (this.fpsCooldownSec > 0) {
            this.fpsCooldownSec -= dt;
          } else {
            this.fpsSampleSum += dt;
            this.fpsSampleFrames++;
            if (this.fpsSampleSum >= 2.2 && this.fpsSampleFrames >= 12) {
              const avgFps = this.fpsSampleFrames / this.fpsSampleSum;
              this.fpsSampleSum = 0;
              this.fpsSampleFrames = 0;
              if (avgFps < 28) {
                const currScale = this.sceneRenderer.getDynamicPixelRatioScale();
                if (currScale > 0.86) {
                  this.sceneRenderer.setDynamicPixelRatioScale(0.85);
                  this.fpsCooldownSec = 3.5;
                } else if (this.sceneRenderer.isPostProcessingActive()) {
                  this.sceneRenderer.setPostProcessingOverride(false);
                  this.showBanner('AUTO-OPTIMIZED EFFECTS FOR SMOOTHER FPS', 2.8);
                  this.fpsCooldownSec = 3.5;
                } else if (currScale > 0.76) {
                  this.sceneRenderer.setDynamicPixelRatioScale(0.75);
                  this.fpsCooldownSec = 3.5;
                } else {
                  const q = this.sceneRenderer.getQuality();
                  const nextQ: GraphicsQuality | null =
                    q === 'ultra' ? 'high' : q === 'high' ? 'medium' : q === 'medium' ? 'low' : null;
                  if (nextQ) {
                    this.setQuality(nextQ, true);
                    this.showBanner(`AUTO-OPTIMIZED GRAPHICS → ${nextQ.toUpperCase()} FOR FPS`, 3.0);
                    this.fpsCooldownSec = 4.5;
                  } else {
                    this.fpsCooldownSec = 8.0;
                  }
                }
              }
            }
          }
        }
      }

      const now = performance.now();
      const worldSummary = this.worldManager.getSummary();
      if (worldSummary.loadedTileCount !== this.lastSyncedTileCount) {
        this.lastSyncedTileCount = worldSummary.loadedTileCount;
        if (!this.spawnDrySnapped && worldSummary.loadedTileCount > 0) {
          const snapped = this.playerController.ensureDrySpawn();
          if (snapped || worldSummary.loadedTileCount >= 9) {
            this.spawnDrySnapped = true;
          }
        }
        this.trainManager.syncStationsWithOsmTracks(
          (x, z, r) => this.worldManager.isOsmRailNear(x, z, r),
          (x, z, r) => this.worldManager.isDrivableRoadNear(x, z, r),
          (x, z, r) => this.worldManager.isDrivableRoadNear(x, z, r, true),
        );
      }

      // Award first-time Mumbai Landmark Discovery Bonus (+₹150, persisted in localStorage)
      for (const lm of LANDMARK_COORDS) {
        if (this.missionManager.hasDiscoveredLandmark(lm.id)) continue;
        if (Math.hypot(pState.x - lm.x, pState.z - lm.z) < 88) {
          if (this.missionManager.awardDiscoveryBonus(lm.id, lm.name, 150)) {
            this.showBanner(`DISCOVERED ${lm.name.toUpperCase()} · +₹150`, 3.2);
          }
          break;
        }
      }

      if (now - this.lastStreamCheckMs > 450) {
        this.lastStreamCheckMs = now;
        const radius = GRAPHICS_PRESETS[this.sceneRenderer.getQuality()].tileStreamRadius;
        void this.worldManager.updateStreamingFocus(
          camState.focusX,
          camState.focusZ,
          radius,
        );
      }

      if (now - this.lastHudEmitMs > 180) {
        this.lastHudEmitMs = now;
        this.onTelemetry(
          this.buildTelemetry(
            camState.focusX,
            camState.focusZ,
            camState.distanceM,
            camState.headingDeg,
            pState,
          ),
        );
      }

      if (this.sceneRenderer.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.sceneRenderer.isSoftwareGl) {
      this.afterDraw(tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.cameraController.dispose();
    this.playerController.dispose();
    this.trainManager.dispose();
    this.trafficManager.dispose();
    this.trafficSignalManager.dispose();
    this.navigationManager.dispose();
    this.effectsManager.dispose();
    this.weatherManager.dispose();
    this.missionManager.dispose();
    this.audioService.dispose();
    this.worldManager.dispose();
    this.sceneRenderer.dispose();
  }
}
