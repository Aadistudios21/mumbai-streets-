import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/HUD/GameHud';
import type { GraphicsQuality, TimeOfDayPreset } from './config/graphicsConfig';
import { MUMBAI_ORIGIN, PHASE1_INITIAL_TILES, type MumbaiLandmark } from './config/mapConfig';
import { GameEngine, type EngineTelemetry } from './engine/GameEngine';
import { MUMBAI_MISSIONS } from './gameplay/MissionManager';
import type { VehicleKind } from './gameplay/VehicleModels';
import type { SearchLocationResult } from './services/GeocodingService';

const INITIAL_TELEMETRY: EngineTelemetry = {
  lat: 18.9405,
  lon: 72.8234,
  terrainElevationM: 4,
  cameraHeightM: 14,
  headingDeg: 315,
  areaName: 'Marine Drive',
  streetName: 'Netaji Subhash Chandra Bose Road',
  quality: 'high',
  timeOfDay: 'day',
  autoTimeCycle: false,
  weather: 'clear',
  controlMode: 'walk',
  viewMode: 'third_person',
  speedKmh: 0,
  vehicleHealth: 100,
  nearRepairStop: null,
  activeVehicleLabel: null,
  activeVehicleHasSiren: false,
  sirenActive: false,
  activeTrainName: null,
  nearbyPrompt: null,
  muted: false,
  wantedStars: 0,
  actionBanner: null,
  discoveredCount: 0,
  totalLandmarks: 16,
  trains: [],
  mission: {
    walletInr: 250,
    completedMissions: 0,
    coinsCollected: 0,
    topSpeedKmh: 0,
    discoveredCount: 0,
    activeMission: MUMBAI_MISSIONS[0],
    distanceM: 1180,
    bearingDeg: 168,
    targetX: 0,
    targetZ: 0,
    bannerText: null,
    bannerAtMs: 0,
  },
  navigation: {
    active: false,
    destLabel: '',
    destLat: 0,
    destLon: 0,
    destX: 0,
    destZ: 0,
    isHybridOffTile: false,
    guidance: null,
  },
  world: {
    status: 'idle',
    loadedTileCount: 0,
    totalTileCount: PHASE1_INITIAL_TILES.length,
    pendingTileCount: 0,
    buildingCount: 0,
    roadCount: 0,
    osmHeightCount: 0,
    estimatedHeightCount: 0,
    errorMessage: null,
  },
  nitro: 100,
  isBoosting: false,
  gear: 'N',
  rpm01: 0.14,
  headlightsOn: false,
  paintHex: 0x1452f0,
  neonHex: null,
  turboLevel: 0,
  isDrifting: false,
  driftScore: 0,
  driftMultiplier: 1,
  bestDriftScore: 0,
  customizeNonce: 0,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [telemetry, setTelemetry] = useState<EngineTelemetry>(INITIAL_TELEMETRY);
  const [webglError, setWebglError] = useState(false);

  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    let engine: GameEngine;
    try {
      engine = new GameEngine(
        container,
        (next) => setTelemetry(next),
        () => setWebglError(true),
      );
    } catch {
      setWebglError(true);
      return;
    }

    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const getMinimapSnapshot = useCallback(
    () => engineRef.current?.getMinimapSnapshot() ?? null,
    [],
  );

  const handleSearchLocations = useCallback(
    (q: string) => engineRef.current?.searchLocations(q) ?? [],
    [],
  );

  if (webglError) {
    return (
      <main className="flex h-[100dvh] w-screen flex-col items-center justify-center bg-[#0f172a] p-8 text-center text-slate-100">
        <h1 className="font-display text-4xl font-bold tracking-wide text-amber-400">
          BOMBAY STREETS
        </h1>
        <p className="mt-3 max-w-md text-sm text-slate-300">
          WebGL2 context could not be initialized in this browser. Enable hardware acceleration or open in a modern desktop browser to explore Mumbai in 3D.
        </p>
      </main>
    );
  }

  return (
    <main className="relative h-[100dvh] w-screen overflow-hidden bg-[#0f172a]">
      <div ref={canvasMountRef} className="fixed inset-0 h-full w-full" />

      <GameHud
        telemetry={telemetry}
        getMinimapSnapshot={getMinimapSnapshot}
        onSearchLocations={handleSearchLocations}
        onSelectSearchResult={(res: SearchLocationResult) =>
          engineRef.current?.teleportTo(res.lat, res.lon, 110, 315)
        }
        onFlyToLandmark={(lm: MumbaiLandmark) =>
          engineRef.current?.teleportTo(lm.lat, lm.lon, lm.cameraHeightM, lm.lookHeadingDeg)
        }
        onTeleportToLatLon={(lat: number, lon: number) =>
          engineRef.current?.teleportTo(lat, lon, 90, 315)
        }
        onSetDestination={(lat: number, lon: number, label: string) =>
          engineRef.current?.setNavigationDestination(lat, lon, label)
        }
        onClearDestination={() => engineRef.current?.clearNavigationDestination()}
        onResetOrigin={() => engineRef.current?.resetOrigin()}
        onSetQuality={(q: GraphicsQuality) => engineRef.current?.setQuality(q)}
        onSetTimeOfDay={(tod: TimeOfDayPreset) => engineRef.current?.setTimeOfDay(tod)}
        onSetAutoTimeCycle={(enabled: boolean) => engineRef.current?.setAutoTimeCycle(enabled)}
        onSetWeather={(preset) => engineRef.current?.setWeather(preset)}
        onRepairVehicle={() => engineRef.current?.repairActiveVehicle()}
        onSpawnAndDrive={(kind: VehicleKind) => engineRef.current?.spawnAndDrive(kind)}
        onBoardTrain={(id: string) => engineRef.current?.boardTrain(id)}
        onInteract={() => engineRef.current?.handleInteract()}
        onToggleFly={() => engineRef.current?.toggleFlyMode()}
        onCycleCamera={() => engineRef.current?.cycleCameraView()}
        onToggleMute={() => engineRef.current?.toggleMute()}
        onToggleSiren={() => engineRef.current?.toggleSiren()}
        onHonkHorn={() => engineRef.current?.honkHorn()}
        onSetPaint={(hex: number) => engineRef.current?.setVehiclePaint(hex)}
        onSetNeon={(hex: number | null) => engineRef.current?.setNeonColor(hex)}
        onToggleHeadlights={() => engineRef.current?.toggleHeadlights()}
        onUpgradeTurbo={() => engineRef.current?.upgradeTurbo()}
        onSelectMission={(id: string) => engineRef.current?.selectMission(id)}
        onNextMission={() => engineRef.current?.nextMission()}
        onVirtualKey={(code: string, down: boolean) =>
          engineRef.current?.setVirtualKey(code, down)
        }
        onRetryLoad={() => void engineRef.current?.loadWorld()}
      />
    </main>
  );
}
