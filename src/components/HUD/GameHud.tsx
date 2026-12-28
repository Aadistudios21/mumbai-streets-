import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Car,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Compass,
  CornerUpLeft,
  CornerUpRight,
  Eye,
  Flag,
  Flame,
  Gamepad2,
  Lightbulb,
  Map as MapIcon,
  Maximize2,
  Menu,
  Minimize2,
  Navigation,
  Palette,
  Plane,
  RotateCcw,
  ShieldAlert,
  Siren,
  Star,
  Sun,
  TrainFront,
  Volume2,
  VolumeX,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import type { GraphicsQuality, TimeOfDayPreset } from '../../config/graphicsConfig';
import {
  MAP_DATA_SOURCES,
  MUMBAI_LANDMARKS,
  type MumbaiLandmark,
} from '../../config/mapConfig';
import type { EngineTelemetry, MinimapSnapshot } from '../../engine/GameEngine';
import { NEON_PRESETS, TURBO_TIERS, VEHICLE_PAINTS } from '../../gameplay/drivingArcade';
import { MUMBAI_MISSIONS } from '../../gameplay/MissionManager';
import { formatEta } from '../../gameplay/navigationLogic';
import { VEHICLE_SPECS, type VehicleKind } from '../../gameplay/VehicleModels';
import { WEATHER_CONFIGS, type WeatherPreset } from '../../gameplay/weatherLogic';
import type { SearchLocationResult } from '../../services/GeocodingService';
import { LocationSearch } from './LocationSearch';
import { Minimap } from './Minimap';
import { MobileControls } from './MobileControls';
import { WorldMapModal } from './WorldMapModal';

type DockTab = 'play' | 'garage' | 'missions' | 'places' | 'world';

interface GameHudProps {
  telemetry: EngineTelemetry;
  getMinimapSnapshot: () => MinimapSnapshot | null;
  onSearchLocations: (q: string) => SearchLocationResult[];
  onSelectSearchResult: (res: SearchLocationResult) => void;
  onFlyToLandmark: (landmark: MumbaiLandmark) => void;
  onTeleportToLatLon: (lat: number, lon: number) => void;
  onSetDestination: (lat: number, lon: number, label: string) => void;
  onClearDestination: () => void;
  onResetOrigin: () => void;
  onSetQuality: (quality: GraphicsQuality) => void;
  onSetTimeOfDay: (tod: TimeOfDayPreset) => void;
  onSetAutoTimeCycle: (enabled: boolean) => void;
  onSetWeather: (preset: WeatherPreset) => void;
  onRepairVehicle: () => void;
  onSpawnAndDrive: (kind: VehicleKind) => void;
  onBoardTrain: (trainId: string) => void;
  onInteract: () => void;
  onToggleFly: () => void;
  onCycleCamera: () => void;
  onToggleMute: () => void;
  onToggleSiren: () => void;
  onHonkHorn: () => void;
  onSetPaint: (hex: number) => void;
  onSetNeon: (hex: number | null) => void;
  onToggleHeadlights: () => void;
  onUpgradeTurbo: () => void;
  onSelectMission: (missionId: string) => void;
  onNextMission: () => void;
  onVirtualKey: (code: string, down: boolean) => void;
  onRetryLoad: () => void;
}

const VEHICLE_BUTTONS: VehicleKind[] = [
  'blue_coupe',
  'yellow_suv',
  'red_suv',
  'taxi',
  'auto',
  'van',
  'bus',
  'truck',
  'police',
  'vip_suv',
  'ambulance',
  'fire_truck',
  'motorcycle',
];

function formatDistance(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${meters} m`;
}

function detectMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 900;
}

export function GameHud({
  telemetry,
  getMinimapSnapshot,
  onSearchLocations,
  onSelectSearchResult,
  onFlyToLandmark,
  onTeleportToLatLon,
  onSetDestination,
  onClearDestination,
  onResetOrigin,
  onSetQuality,
  onSetTimeOfDay,
  onSetAutoTimeCycle,
  onSetWeather,
  onRepairVehicle,
  onSpawnAndDrive,
  onBoardTrain,
  onInteract,
  onToggleFly,
  onCycleCamera,
  onToggleMute,
  onToggleSiren,
  onHonkHorn,
  onSetPaint,
  onSetNeon,
  onToggleHeadlights,
  onUpgradeTurbo,
  onSelectMission,
  onNextMission,
  onVirtualKey,
  onRetryLoad,
}: GameHudProps) {
  const initialMobileRef = useRef<boolean | null>(null);
  if (initialMobileRef.current === null) {
    initialMobileRef.current = detectMobileViewport();
  }
  const [isMobile, setIsMobile] = useState<boolean>(initialMobileRef.current);
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<DockTab>('play');
  const [showTouchPad, setShowTouchPad] = useState<boolean>(initialMobileRef.current);
  const [mapOpen, setMapOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [canFullscreen, setCanFullscreen] = useState(false);
  const prevMobileRef = useRef<boolean>(initialMobileRef.current);

  useEffect(() => {
    const syncViewport = () => {
      const mobile = detectMobileViewport();
      setIsMobile(mobile);
      if (mobile !== prevMobileRef.current) {
        prevMobileRef.current = mobile;
        setShowTouchPad(mobile);
        setDockCollapsed(mobile);
      }
    };
    syncViewport();
    window.addEventListener('resize', syncViewport);
    return () => window.removeEventListener('resize', syncViewport);
  }, []);

  useEffect(() => {
    setCanFullscreen(
      typeof document !== 'undefined' &&
        Boolean(document.fullscreenEnabled || document.documentElement.requestFullscreen),
    );
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = useCallback(() => {
    try {
      if (document.fullscreenElement) {
        void document.exitFullscreen();
      } else if (document.documentElement.requestFullscreen) {
        void document.documentElement.requestFullscreen();
      }
    } catch {
      // Fullscreen may be blocked by browser policy or iframe
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (e.key === 'Escape' && mapOpen) {
        setMapOpen(false);
        return;
      }
      if (!isTyping && (e.key === 'm' || e.key === 'M')) {
        setMapOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mapOpen]);

  // Open/toggle the Garage Customize tab cleanly when pressing [C]
  const lastCustomizeNonceRef = useRef(telemetry.customizeNonce);
  useEffect(() => {
    if (telemetry.customizeNonce !== lastCustomizeNonceRef.current) {
      lastCustomizeNonceRef.current = telemetry.customizeNonce;
      setActiveTab('garage');
      setDockCollapsed((prev) => (activeTab === 'garage' ? !prev : false));
    }
  }, [telemetry.customizeNonce, activeTab]);

  const { world, mission } = telemetry;
  const isStreaming =
    world.status === 'loading' || world.status === 'idle' || world.pendingTileCount > 0;
  const useMobileLayout = isMobile || showTouchPad;
  const modeLabel =
    telemetry.activeTrainName ??
    telemetry.activeVehicleLabel ??
    (telemetry.controlMode === 'fly' ? 'Free Fly' : 'On Foot');

  const closeMenuAfterAction = (fn: () => void) => {
    fn();
    if (useMobileLayout) setDockCollapsed(true);
  };

  const renderDockBody = () => (
    <>
      {/* Dock Navigation Tabs & Core Camera Toggles */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
        <div className="flex flex-wrap items-center gap-1 rounded bg-slate-900/90 p-0.5 border border-white/10">
          <button
            type="button"
            onClick={() => setActiveTab('play')}
            className={`flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
              activeTab === 'play'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Car className="h-3 w-3" />
            <span>Vehicles & Trains</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('garage')}
            className={`flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
              activeTab === 'garage'
                ? 'bg-cyan-400 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Palette className="h-3 w-3" />
            <span>Garage</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('missions')}
            className={`flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
              activeTab === 'missions'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Flag className="h-3 w-3" />
            <span>Missions</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('places')}
            className={`flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
              activeTab === 'places'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Compass className="h-3 w-3" />
            <span>Mumbai Places</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('world')}
            className={`flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
              activeTab === 'world'
                ? 'bg-amber-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Sun className="h-3 w-3" />
            <span>World & Quality</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => closeMenuAfterAction(onCycleCamera)}
            className="flex items-center gap-1 rounded bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700 cursor-pointer whitespace-nowrap"
            title="Toggle 3rd-Person / 1st-Person View [V]"
          >
            <Eye className="h-3 w-3 text-sky-400" />
            <span>{telemetry.viewMode === 'first_person' ? '1st Person [V]' : '3rd Person [V]'}</span>
          </button>
          <button
            type="button"
            onClick={() => closeMenuAfterAction(onToggleFly)}
            className={`flex items-center gap-1 rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
              telemetry.controlMode === 'fly'
                ? 'bg-sky-500 text-slate-950 font-semibold'
                : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
            }`}
            title="Toggle Aerial Free-Fly Mode [F]"
          >
            <Plane className="h-3 w-3" />
            <span>{telemetry.controlMode === 'fly' ? 'Street Mode [F]' : 'Free Fly [F]'}</span>
          </button>
          <button
            type="button"
            onClick={() => closeMenuAfterAction(onResetOrigin)}
            className="flex items-center gap-1 rounded bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Fort</span>
          </button>
        </div>
      </div>

      {/* Tab Content */}
      {activeTab === 'play' && (
        <div className="mt-2 flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {VEHICLE_BUTTONS.map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => closeMenuAfterAction(() => onSpawnAndDrive(kind))}
                className="rounded px-2.5 py-1.5 sm:py-1 text-[11px] font-medium bg-slate-800/90 text-slate-200 hover:bg-amber-500 hover:text-slate-950 transition-colors cursor-pointer whitespace-nowrap"
              >
                {VEHICLE_SPECS[kind].label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2">
            {telemetry.trains.map((tr) => (
              <button
                key={tr.id}
                type="button"
                onClick={() => closeMenuAfterAction(() => onBoardTrain(tr.id))}
                className="flex items-center gap-1.5 rounded border border-white/10 bg-slate-900/90 px-2.5 py-1.5 sm:py-1 text-[11px] text-slate-200 hover:border-amber-400/60 hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                <TrainFront
                  className={`h-3.5 w-3.5 ${
                    tr.trainKind === 'local' ? 'text-purple-400' : 'text-rose-400'
                  }`}
                />
                <span className="font-medium">{tr.name}</span>
                <span className="font-mono-num text-[10px] text-slate-400">
                  · {tr.state === 'station_stop' ? `At ${tr.stationName}` : `${tr.speedKmh} km/h`}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'garage' && (() => {
        const currTurbo = TURBO_TIERS[telemetry.turboLevel] ?? TURBO_TIERS[0];
        const nextTurbo = TURBO_TIERS[telemetry.turboLevel + 1] ?? null;
        return (
          <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
            <div className="rounded-md border border-white/10 bg-slate-900/90 p-2.5">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="font-semibold text-cyan-300 flex items-center gap-1">
                  <Palette className="h-3 w-3" /> Body Paint
                </span>
                <span className="font-mono-num text-[10px] text-slate-400">
                  {telemetry.activeVehicleLabel ?? 'Next Vehicle'}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {VEHICLE_PAINTS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onSetPaint(p.hex)}
                    title={p.label}
                    aria-label={`Paint ${p.label}`}
                    className={`h-6 w-6 rounded-full border-2 cursor-pointer transition-transform hover:scale-110 ${
                      telemetry.paintHex === p.hex
                        ? 'border-white ring-2 ring-cyan-400 scale-105'
                        : 'border-white/25'
                    }`}
                    style={{ backgroundColor: p.css }}
                  />
                ))}
              </div>

              <div className="mt-2.5 mb-1 flex items-center justify-between">
                <span className="font-semibold text-cyan-300">Underglow Neon</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {NEON_PRESETS.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => onSetNeon(n.hex)}
                    className={`flex items-center gap-1 rounded px-2 py-1 text-[10px] font-medium cursor-pointer border ${
                      telemetry.neonHex === n.hex
                        ? 'border-cyan-400 bg-cyan-500/20 text-white'
                        : 'border-white/10 bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-full border border-white/30"
                      style={{ backgroundColor: n.css }}
                    />
                    <span>{n.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-md border border-white/10 bg-slate-900/90 p-2.5 flex flex-col justify-between gap-2">
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-amber-300 flex items-center gap-1">
                    <Zap className="h-3 w-3" /> Engine Tuning
                  </span>
                  <span className="font-mono-num text-emerald-400 font-semibold">
                    ₹{mission.walletInr}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px]">
                  <span className="text-slate-300">
                    Installed: <strong className="text-white">{currTurbo.label}</strong>
                  </span>
                  <span className="font-mono-num text-[10px] text-cyan-300">
                    +{Math.round((currTurbo.maxSpeedMult - 1) * 100)}% top speed
                  </span>
                </div>
                <div className="mt-1.5 flex gap-1">
                  {TURBO_TIERS.slice(1).map((t) => (
                    <div
                      key={t.level}
                      className={`h-1.5 flex-1 rounded-full ${
                        telemetry.turboLevel >= t.level ? 'bg-cyan-400' : 'bg-slate-700'
                      }`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={onUpgradeTurbo}
                  disabled={!nextTurbo}
                  className={`mt-2 w-full rounded py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                    !nextTurbo
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 cursor-default'
                      : mission.walletInr >= nextTurbo.costInr
                        ? 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                        : 'bg-slate-800 text-slate-400 border border-white/10'
                  }`}
                >
                  {nextTurbo
                    ? `Upgrade to ${nextTurbo.label} · ₹${nextTurbo.costInr}`
                    : 'Maxed Out · Twin Turbo Installed'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-1.5 border-t border-white/10 pt-2">
                <button
                  type="button"
                  onClick={onToggleHeadlights}
                  className={`flex flex-1 items-center justify-center gap-1 rounded py-1 text-[10px] font-medium cursor-pointer border ${
                    telemetry.headlightsOn
                      ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                      : 'border-white/10 bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  <Lightbulb className="h-3 w-3" />
                  <span>Lights [L]</span>
                </button>
                <button
                  type="button"
                  onClick={onRepairVehicle}
                  className="flex flex-1 items-center justify-center gap-1 rounded border border-emerald-400/30 bg-emerald-500/15 py-1 text-[10px] font-medium text-emerald-300 hover:bg-emerald-500 hover:text-slate-950 cursor-pointer"
                >
                  <Wrench className="h-3 w-3" />
                  <span>Repair [P]</span>
                </button>
              </div>

              <div className="flex items-center justify-between font-mono-num text-[10px] text-slate-400">
                <span>Top Speed: {Math.round(mission.topSpeedKmh)} km/h</span>
                <span>Best Drift: {telemetry.bestDriftScore}</span>
              </div>
            </div>
          </div>
        );
      })()}

      {activeTab === 'missions' && (
        <div className="mt-2 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded bg-slate-900/90 border border-white/10 px-3 py-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-amber-300">
                  {mission.activeMission.title}
                </span>
                <span className="font-mono-num text-[11px] text-emerald-400">
                  +₹{mission.activeMission.rewardInr}
                </span>
                <span className="font-mono-num text-[10px] text-sky-300">
                  · {telemetry.discoveredCount}/{telemetry.totalLandmarks} landmarks
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                {mission.activeMission.subtitle} · {formatDistance(mission.distanceM)} ({mission.bearingDeg}°)
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  closeMenuAfterAction(() =>
                    onSpawnAndDrive(mission.activeMission.recommendedVehicle),
                  )
                }
                className="rounded bg-amber-500 px-2.5 py-1.5 sm:py-1 text-[11px] font-semibold text-slate-950 hover:bg-amber-400 cursor-pointer whitespace-nowrap"
              >
                Drive {VEHICLE_SPECS[mission.activeMission.recommendedVehicle].label}
              </button>
              <button
                type="button"
                onClick={onNextMission}
                className="rounded bg-slate-800 px-2.5 py-1.5 sm:py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700 cursor-pointer whitespace-nowrap"
              >
                Next Mission
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {MUMBAI_MISSIONS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => closeMenuAfterAction(() => onSelectMission(m.id))}
                className={`rounded px-2.5 py-1.5 sm:py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                  mission.activeMission.id === m.id
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'bg-slate-800/85 text-slate-200 hover:bg-slate-700'
                }`}
              >
                {m.targetLabel} · ₹{m.rewardInr}
              </button>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'places' && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {MUMBAI_LANDMARKS.map((lm) => (
            <button
              key={lm.id}
              type="button"
              onClick={() => closeMenuAfterAction(() => onFlyToLandmark(lm))}
              className="rounded px-2.5 py-1.5 sm:py-1 text-[11px] font-medium text-slate-200 bg-slate-800/85 hover:bg-amber-500 hover:text-slate-950 transition-colors whitespace-nowrap cursor-pointer"
              title={`${lm.name} (${lm.lat.toFixed(4)}°N, ${lm.lon.toFixed(4)}°E)`}
            >
              {lm.name}
            </button>
          ))}
        </div>
      )}

      {activeTab === 'world' && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-400">Time</span>
            <div className="flex items-center gap-1 rounded bg-slate-900/90 p-0.5 border border-white/10">
              {(['day', 'sunset', 'night'] as const).map((tod) => (
                <button
                  key={tod}
                  type="button"
                  onClick={() => onSetTimeOfDay(tod)}
                  className={`rounded px-2 py-1 text-[11px] font-medium capitalize cursor-pointer whitespace-nowrap ${
                    telemetry.timeOfDay === tod && !telemetry.autoTimeCycle
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : telemetry.timeOfDay === tod
                        ? 'bg-amber-500/40 text-amber-200 font-semibold'
                        : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tod}
                </button>
              ))}
              <button
                type="button"
                onClick={() => onSetAutoTimeCycle(!telemetry.autoTimeCycle)}
                className={`rounded px-2 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                  telemetry.autoTimeCycle
                    ? 'bg-sky-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
                title="Automatically cycle Day, Sunset, and Night"
              >
                Auto
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <CloudRain className="h-3.5 w-3.5 text-sky-400" />
            <div className="flex items-center gap-1 rounded bg-slate-900/90 p-0.5 border border-white/10">
              {(['clear', 'monsoon', 'haze'] as const).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onSetWeather(preset)}
                  className={`rounded px-2 py-1 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                    telemetry.weather === preset
                      ? 'bg-sky-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {WEATHER_CONFIGS[preset].label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-400">Graphics</span>
            <div className="flex items-center gap-1 rounded bg-slate-900/90 p-0.5 border border-white/10">
              {(['low', 'medium', 'high', 'ultra'] as const).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => onSetQuality(q)}
                  className={`rounded px-2 py-1 text-[11px] font-medium capitalize cursor-pointer whitespace-nowrap ${
                    telemetry.quality === q
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5 font-mono-num text-[11px] text-slate-300">
            <span>Top {mission.topSpeedKmh} km/h</span>
            <span aria-hidden="true">·</span>
            <span>Tokens {mission.coinsCollected}</span>
            {telemetry.controlMode === 'drive' && (
              <button
                type="button"
                onClick={onHonkHorn}
                className="ml-1.5 rounded bg-slate-800 px-2 py-1 text-[11px] font-sans text-slate-200 hover:bg-slate-700 cursor-pointer"
              >
                Horn [H]
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );

  return (
    <div className="safe-hud-inset pointer-events-none fixed inset-0 z-10 flex flex-col justify-between">
      {/* Top Bar: GPS & Progress (Left), Action Buttons (+ Mobile Minimap) (Right) */}
      <div className="flex items-start justify-between gap-2 sm:gap-4">
        <div className="flex flex-col items-start gap-1.5 min-w-0 max-w-[49vw] sm:max-w-[40vw] [@media(max-height:500px)]:max-w-[32vw] lg:max-w-lg">
          <div className="pointer-events-auto w-full border border-white/10 bg-[#0f172a]/92 px-2 py-1.5 sm:px-3.5 sm:py-2 lg:px-4 lg:py-2.5 text-slate-100 rounded-lg shadow-lg">
            <div className="flex items-center justify-between gap-2 sm:gap-4">
              <span className="font-display text-xs sm:text-base lg:text-xl font-bold tracking-wide text-amber-400 whitespace-nowrap">
                BOMBAY STREETS
              </span>
              <span className="hidden lg:inline font-mono-num text-xs text-slate-300 whitespace-nowrap">
                {telemetry.lat.toFixed(4)}° N · {telemetry.lon.toFixed(4)}° E
              </span>
              <span className="lg:hidden font-mono-num text-[10px] sm:text-xs font-semibold text-emerald-400 whitespace-nowrap">
                ₹{mission.walletInr.toLocaleString()}
              </span>
            </div>

            <div className="mt-0.5 sm:mt-1 flex items-center gap-1 sm:gap-2 text-[10px] sm:text-xs text-slate-300 truncate">
              <Compass className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0 text-amber-400" />
              <span className="font-medium text-white truncate">{telemetry.areaName}</span>
              <span aria-hidden="true" className="hidden lg:inline text-slate-500">
                /
              </span>
              <span className="hidden lg:inline truncate text-slate-400">{telemetry.streetName}</span>
            </div>

            <div className="hidden lg:flex mt-1.5 flex-col gap-0.5 text-[11px] font-mono-num text-slate-400 border-t border-white/10 pt-1.5 whitespace-nowrap">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-emerald-400">
                  ₹{mission.walletInr.toLocaleString()}
                </span>
                <span aria-hidden="true">·</span>
                <span>{mission.completedMissions} missions</span>
                <span aria-hidden="true">·</span>
                <span>Elev {telemetry.terrainElevationM}m</span>
                <span aria-hidden="true">·</span>
                <span>Hdg {telemetry.headingDeg}°</span>
              </div>
              <div>
                {isStreaming ? (
                  <span className="text-amber-300">
                    Streaming ({world.loadedTileCount}/{world.totalTileCount})
                  </span>
                ) : world.status === 'error' ? (
                  <span className="text-rose-400">Tile fetch failed</span>
                ) : (
                  <span>
                    {world.buildingCount.toLocaleString()} buildings · {world.roadCount.toLocaleString()} roads
                  </span>
                )}
              </div>
            </div>

            {world.status === 'error' && (
              <div className="mt-1.5 flex items-center justify-between gap-2 rounded bg-rose-950/75 border border-rose-500/30 px-2 py-1 text-[10px] sm:text-xs text-rose-200">
                <span className="truncate">{world.errorMessage ?? 'Network error'}</span>
                <button
                  type="button"
                  onClick={onRetryLoad}
                  className="shrink-0 rounded bg-rose-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-rose-500 cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}
          </div>

          {/* Mobile compact speedometer & mission chip right below GPS badge so thumbs stay clear */}
          {useMobileLayout && (
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="pointer-events-auto flex items-baseline gap-1.5 rounded-md border border-white/10 bg-[#0f172a]/86 px-2 py-1 text-slate-100 shadow-lg backdrop-blur-sm">
                <span className="font-mono-num text-sm sm:text-base font-bold text-white leading-none">
                  {telemetry.speedKmh}
                </span>
                <span className="text-[9px] text-slate-400">km/h</span>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span className="text-[10px] font-medium text-amber-400 truncate max-w-[96px]">
                  {modeLabel}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('missions');
                  setDockCollapsed(false);
                }}
                className="pointer-events-auto flex items-center gap-1 rounded-md border border-white/10 bg-[#0f172a]/86 px-2 py-1 text-[10px] text-slate-200 shadow-lg backdrop-blur-sm max-w-[165px]"
              >
                <Navigation className="h-3 w-3 shrink-0 text-amber-400" />
                <span className="truncate font-medium">{mission.activeMission.targetLabel}</span>
                <span className="font-mono-num text-amber-300 whitespace-nowrap">
                  {formatDistance(mission.distanceM)}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Right Top Action Buttons (+ compact Minimap on mobile so bottom-right is free for thumbs) */}
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <div className="flex items-start gap-1 sm:gap-1.5">
            <LocationSearch
              onSearch={onSearchLocations}
              onSelectLocation={onSelectSearchResult}
            />
            <button
              type="button"
              onClick={() => setMapOpen(true)}
              className="pointer-events-auto flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0f172a]/92 p-1.5 sm:p-2 lg:px-2.5 lg:py-2 text-xs font-medium text-slate-100 hover:border-amber-400/60 hover:bg-slate-800 transition-colors shadow-lg cursor-pointer whitespace-nowrap"
              title="Open Full Mumbai Map [M]"
              aria-label="Open Map"
            >
              <MapIcon className="h-4 w-4 text-amber-400" />
              <span className="hidden lg:inline">Map [M]</span>
            </button>
            {telemetry.activeVehicleHasSiren && (
              <button
                type="button"
                onClick={onToggleSiren}
                className={`pointer-events-auto rounded-lg border p-1.5 sm:p-2 transition-colors shadow-lg cursor-pointer ${
                  telemetry.sirenActive
                    ? 'border-rose-400 bg-rose-600 text-white'
                    : 'border-white/10 bg-[#0f172a]/92 text-slate-200 hover:bg-slate-800'
                }`}
                title="Toggle Emergency Siren [G]"
                aria-label="Toggle Emergency Siren"
              >
                <Siren className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowTouchPad((v) => !v)}
              className={`pointer-events-auto rounded-lg border p-1.5 sm:p-2 transition-colors shadow-lg cursor-pointer ${
                showTouchPad
                  ? 'border-amber-400 bg-amber-500 text-slate-950'
                  : 'border-white/10 bg-[#0f172a]/92 text-slate-200 hover:bg-slate-800'
              }`}
              title="Show/Hide Touch Controls"
              aria-label="Toggle On-Screen Controls"
            >
              <Gamepad2 className="h-4 w-4" />
            </button>
            {canFullscreen && (
              <button
                type="button"
                onClick={toggleFullscreen}
                className="pointer-events-auto rounded-lg border border-white/10 bg-[#0f172a]/92 p-1.5 sm:p-2 text-slate-200 hover:bg-slate-800 transition-colors shadow-lg cursor-pointer"
                title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
                aria-label={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
              >
                {isFullscreen ? (
                  <Minimize2 className="h-4 w-4 text-amber-400" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onToggleMute}
              className="pointer-events-auto rounded-lg border border-white/10 bg-[#0f172a]/92 p-1.5 sm:p-2 text-slate-200 hover:bg-slate-800 transition-colors shadow-lg cursor-pointer"
              title={telemetry.muted ? 'Unmute City & Train Audio' : 'Mute Audio'}
              aria-label={telemetry.muted ? 'Unmute audio' : 'Mute audio'}
            >
              {telemetry.muted ? (
                <VolumeX className="h-4 w-4 text-slate-400" />
              ) : (
                <Volume2 className="h-4 w-4 text-amber-400" />
              )}
            </button>
            {useMobileLayout && (
              <button
                type="button"
                onClick={() => setDockCollapsed((v) => !v)}
                className={`pointer-events-auto rounded-lg border p-1.5 sm:p-2 transition-colors shadow-lg cursor-pointer ${
                  !dockCollapsed
                    ? 'border-amber-400 bg-amber-500 text-slate-950'
                    : 'border-white/10 bg-[#0f172a]/92 text-slate-200 hover:bg-slate-800'
                }`}
                title="Vehicles, Trains, Missions & Settings"
                aria-label="Open Game Menu"
              >
                <Menu className="h-4 w-4" />
              </button>
            )}
          </div>

          {useMobileLayout && (
            <Minimap
              getSnapshot={getMinimapSnapshot}
              areaName={telemetry.areaName}
              onOpenMap={() => setMapOpen(true)}
            />
          )}
        </div>
      </div>

      {/* Floating Center Police Wanted Alert, Banners & Mobile Nearby Prompt */}
      <div
        className={`pointer-events-none fixed inset-x-0 z-10 flex flex-col items-center gap-1.5 px-3 ${
          useMobileLayout
            ? 'top-[162px] [@media(max-height:500px)]:top-[58px]'
            : 'top-4'
        }`}
      >
        {telemetry.wantedStars > 0 && (
          <div className="flex items-center gap-2 rounded-lg border border-rose-500/60 bg-[#0f172a]/95 px-3 py-1 sm:px-3.5 sm:py-1.5 text-[11px] sm:text-xs font-bold tracking-wide text-rose-300 shadow-xl whitespace-nowrap">
            <ShieldAlert className="h-3.5 w-3.5 text-sky-400" />
            <span>POLICE ALERT</span>
            <span className="flex items-center gap-0.5 text-amber-400">
              {[1, 2, 3].map((idx) => (
                <Star
                  key={idx}
                  className={`h-3 w-3 sm:h-3.5 sm:w-3.5 ${
                    idx <= telemetry.wantedStars
                      ? 'fill-amber-400 text-amber-400'
                      : 'text-slate-700'
                  }`}
                />
              ))}
            </span>
          </div>
        )}
        {telemetry.navigation.active && telemetry.navigation.guidance && (
          <div
            className="pointer-events-auto flex items-center gap-2.5 rounded-xl border border-sky-400/50 bg-[#0b2a3f]/95 px-3 py-1.5 sm:px-3.5 sm:py-2 text-slate-100 shadow-xl max-w-[92vw]"
            role="status"
            aria-label="Active navigation route"
          >
            <div className="flex h-7 w-7 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-lg bg-sky-500 text-slate-950">
              {telemetry.navigation.guidance.maneuver.includes('left') ? (
                <CornerUpLeft className="h-4 w-4 sm:h-5 sm:w-5" />
              ) : telemetry.navigation.guidance.maneuver.includes('right') ? (
                <CornerUpRight className="h-4 w-4 sm:h-5 sm:w-5" />
              ) : (
                <ArrowUp className="h-4 w-4 sm:h-5 sm:w-5" />
              )}
            </div>
            <div className="min-w-0 leading-tight">
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono-num text-xs sm:text-sm font-bold text-white whitespace-nowrap">
                  {formatDistance(telemetry.navigation.guidance.distanceToTurnM)}
                </span>
                <span className="truncate text-[11px] sm:text-xs font-medium text-sky-100 max-w-[200px] sm:max-w-[280px]">
                  {telemetry.navigation.guidance.instruction}
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 font-mono-num text-[10px] text-sky-300">
                <span>{formatEta(telemetry.navigation.guidance.etaSec)}</span>
                <span aria-hidden="true">·</span>
                <span>{formatDistance(telemetry.navigation.guidance.remainingDistanceM)}</span>
                <span aria-hidden="true">·</span>
                <span className="truncate font-sans text-sky-200/90 max-w-[130px]">
                  {telemetry.navigation.destLabel}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClearDestination}
              aria-label="Clear navigation route"
              title="Clear Route"
              className="ml-1 rounded-md p-1 text-sky-200 hover:bg-sky-800 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        {telemetry.actionBanner && (
          <div className="rounded-lg border border-amber-400/50 bg-[#0f172a]/95 px-3.5 py-1.5 sm:px-4 sm:py-2 text-[11px] sm:text-xs font-semibold text-amber-300 shadow-xl text-center max-w-[90vw]">
            {telemetry.actionBanner}
          </div>
        )}
        {useMobileLayout && telemetry.controlMode === 'walk' && telemetry.nearbyPrompt && (
          <button
            type="button"
            onClick={onInteract}
            className="pointer-events-auto rounded-full border border-amber-400/70 bg-[#0f172a]/92 px-3.5 py-1.5 text-[11px] font-semibold text-amber-200 shadow-xl backdrop-blur-sm active:bg-amber-500 active:text-slate-950"
          >
            {telemetry.nearbyPrompt}
          </button>
        )}
      </div>

      {/* Mobile Menu Sheet (vehicles, trains, missions, landmarks, quality, time) */}
      {useMobileLayout && !dockCollapsed && (
        <div
          className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-black/60 p-3 backdrop-blur-[2px]"
          onClick={() => setDockCollapsed(true)}
        >
          <div
            className="w-full max-w-[680px] max-h-[78dvh] overflow-y-auto rounded-xl border border-white/15 bg-[#0f172a]/97 p-3 text-xs text-slate-200 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between border-b border-white/10 pb-2">
              <span className="font-display text-base font-bold tracking-wide text-amber-400">
                BOMBAY STREETS MENU
              </span>
              <button
                type="button"
                onClick={() => setDockCollapsed(true)}
                aria-label="Close Menu"
                className="rounded-lg bg-slate-800 p-1.5 text-slate-200 hover:bg-rose-600 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderDockBody()}
            <div className="mt-2.5 border-t border-white/10 pt-2 text-[10px] text-slate-400">
              {MAP_DATA_SOURCES.attribution}
            </div>
          </div>
        </div>
      )}

      {/* Touch Controls Overlay (Auto-enabled on mobile Chrome, toggleable via Gamepad button) */}
      {showTouchPad && (
        <MobileControls
          controlMode={telemetry.controlMode}
          viewMode={telemetry.viewMode}
          hasSiren={telemetry.activeVehicleHasSiren}
          sirenActive={telemetry.sirenActive}
          nearbyPrompt={telemetry.nearbyPrompt}
          onVirtualKey={onVirtualKey}
          onInteract={onInteract}
          onToggleFly={onToggleFly}
          onCycleCamera={onCycleCamera}
          onToggleSiren={onToggleSiren}
          onHonkHorn={onHonkHorn}
        />
      )}

      {/* Desktop Bottom Zone: Speed/Mission (Left), Collapsible Dock (Center), Vector Minimap (Right) */}
      {!useMobileLayout && (
        <div className="flex items-end justify-between gap-3">
          {/* Bottom-Left: Active Mission Strip + Prompt + Speedometer */}
          <div className="flex flex-col items-start gap-2 w-[252px] shrink-0">
            <button
              type="button"
              onClick={() => {
                setDockCollapsed(false);
                setActiveTab('missions');
              }}
              className="pointer-events-auto flex items-center gap-2 rounded-md border border-white/10 bg-[#0f172a]/92 px-3 py-1.5 text-left text-[11px] text-slate-200 hover:border-amber-400/50 transition-colors shadow-lg cursor-pointer max-w-full"
            >
              <Navigation className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span className="truncate font-medium">{mission.activeMission.targetLabel}</span>
              <span className="font-mono-num text-amber-300 whitespace-nowrap">
                · {formatDistance(mission.distanceM)}
              </span>
            </button>

            {telemetry.nearbyPrompt && (
              <button
                type="button"
                onClick={onInteract}
                className="pointer-events-auto rounded-md border border-amber-400/40 bg-[#0f172a]/95 px-3 py-1.5 text-left text-[11px] font-medium text-amber-200 hover:bg-amber-500 hover:text-slate-950 transition-colors shadow-lg cursor-pointer max-w-full leading-snug"
              >
                {telemetry.nearbyPrompt}
              </button>
            )}

            {telemetry.driftScore > 0 && telemetry.controlMode === 'drive' && (
              <div className="pointer-events-none flex items-center gap-1.5 rounded-md border border-cyan-400/70 bg-[#0b2a3f]/95 px-2.5 py-1 shadow-xl">
                <Flame className="h-3.5 w-3.5 text-cyan-300" />
                <span className="font-mono-num text-xs font-bold text-white">
                  DRIFT {telemetry.driftScore}
                </span>
                <span className="rounded bg-cyan-400 px-1 py-0.2 font-mono-num text-[10px] font-bold text-slate-950">
                  x{telemetry.driftMultiplier}
                </span>
              </div>
            )}

            <div className="pointer-events-auto w-full rounded-lg border border-white/10 bg-[#0f172a]/92 px-3 py-2 text-slate-100 shadow-lg">
              {telemetry.controlMode === 'drive' ? (
                <div className="flex items-center gap-2.5">
                  {/* Compact SVG Analog-Digital RPM Tachometer Dial */}
                  <div className="relative h-[68px] w-[68px] shrink-0">
                    <svg viewBox="0 0 80 80" className="h-full w-full">
                      <circle
                        cx="40"
                        cy="40"
                        r="32"
                        fill="rgba(2, 6, 23, 0.72)"
                        stroke="rgba(148, 163, 184, 0.25)"
                        strokeWidth="5"
                        strokeDasharray="150 52"
                        strokeDashoffset="-18"
                        transform="rotate(135 40 40)"
                      />
                      <circle
                        cx="40"
                        cy="40"
                        r="32"
                        fill="none"
                        stroke={
                          telemetry.rpm01 > 0.84
                            ? '#f43f5e'
                            : telemetry.isBoosting
                              ? '#38bdf8'
                              : telemetry.rpm01 > 0.65
                                ? '#facc15'
                                : '#22d3ee'
                        }
                        strokeWidth="5"
                        strokeLinecap="round"
                        strokeDasharray={`${Math.max(4, telemetry.rpm01 * 150)} 205`}
                        transform="rotate(135 40 40)"
                      />
                      {/* Rotating Needle */}
                      <line
                        x1="40"
                        y1="40"
                        x2="40"
                        y2="14"
                        stroke={telemetry.isBoosting ? '#38bdf8' : '#f8fafc'}
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        transform={`rotate(${-135 + telemetry.rpm01 * 270} 40 40)`}
                      />
                      <circle cx="40" cy="40" r="3.5" fill="#f59e0b" />
                    </svg>
                    <div className="pointer-events-none absolute inset-x-0 bottom-1.5 flex flex-col items-center leading-none">
                      <span className="font-mono-num text-[11px] font-bold text-amber-300">
                        {telemetry.gear}
                      </span>
                    </div>
                  </div>

                  {/* Digital Readout, Nitro, HP & Quick Actions */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-mono-num text-2xl font-bold text-white leading-none">
                        {telemetry.speedKmh}
                      </span>
                      <span className="text-[10px] font-medium text-slate-400">km/h</span>
                      {telemetry.isBoosting && (
                        <span className="ml-auto rounded bg-sky-400 px-1 text-[9px] font-bold text-slate-950">
                          NOS
                        </span>
                      )}
                    </div>
                    <div className="truncate text-[10px] font-medium text-amber-400 capitalize mt-0.5">
                      {modeLabel}
                    </div>
                    {/* Nitro Bar */}
                    <div className="mt-1 flex items-center gap-1.5">
                      <span className="text-[9px] font-bold text-cyan-300 w-5 shrink-0">NOS</span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full transition-all ${
                            telemetry.isBoosting ? 'bg-sky-300' : 'bg-cyan-500'
                          }`}
                          style={{ width: `${Math.max(0, Math.min(100, telemetry.nitro))}%` }}
                        />
                      </div>
                    </div>
                    {/* Health Bar */}
                    <div className="mt-1 flex items-center gap-1.5">
                      <span className="text-[9px] font-bold text-emerald-300 w-5 shrink-0">HP</span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full transition-all ${
                            telemetry.vehicleHealth > 62
                              ? 'bg-emerald-400'
                              : telemetry.vehicleHealth > 35
                                ? 'bg-amber-400'
                                : 'bg-rose-500'
                          }`}
                          style={{ width: `${Math.max(0, Math.min(100, telemetry.vehicleHealth))}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-baseline gap-2 min-w-0">
                  <span className="font-mono-num text-2xl font-bold text-white leading-none shrink-0">
                    {telemetry.speedKmh}
                  </span>
                  <span className="text-[11px] font-medium text-slate-400 shrink-0">km/h</span>
                  <span aria-hidden="true" className="text-slate-600 shrink-0">
                    ·
                  </span>
                  <span className="text-xs font-medium text-amber-400 capitalize truncate">
                    {modeLabel}
                  </span>
                </div>
              )}

              {telemetry.controlMode === 'drive' && (
                <div className="mt-1.5 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={onToggleHeadlights}
                    className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium border cursor-pointer ${
                      telemetry.headlightsOn
                        ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                        : 'border-white/10 bg-slate-800/90 text-slate-300 hover:bg-slate-700'
                    }`}
                    title="Toggle Headlights [L]"
                  >
                    <Lightbulb className="h-2.5 w-2.5" />
                    <span>[L]</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('garage');
                      setDockCollapsed(false);
                    }}
                    className="flex items-center gap-1 rounded border border-cyan-400/40 bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-medium text-cyan-200 hover:bg-cyan-400 hover:text-slate-950 cursor-pointer"
                    title="Open Garage & Customize [C]"
                  >
                    <Palette className="h-2.5 w-2.5" />
                    <span>Garage [C]</span>
                  </button>
                  {(telemetry.vehicleHealth < 85 || telemetry.nearRepairStop) && (
                    <button
                      type="button"
                      onClick={onRepairVehicle}
                      className="ml-auto flex shrink-0 items-center gap-1 rounded bg-emerald-500/20 border border-emerald-400/40 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300 hover:bg-emerald-500 hover:text-slate-950 cursor-pointer whitespace-nowrap"
                      title={telemetry.nearRepairStop ? `Repair at ${telemetry.nearRepairStop}` : 'Roadside Repair [P]'}
                    >
                      <Wrench className="h-2.5 w-2.5" />
                      <span>Fix [P]</span>
                    </button>
                  )}
                </div>
              )}

              <div className="mt-1 text-[10px] leading-snug text-slate-400">
                {telemetry.controlMode === 'drive'
                  ? 'WASD Drive · Shift NOS · Space Drift · L Lights · C Garage · E Exit'
                  : telemetry.controlMode === 'train'
                    ? 'Riding Real Corridor · V Cam · Q/R Orbit · E Exit'
                    : telemetry.controlMode === 'fly'
                      ? 'WASD Fly · Space/C Alt · Q/R Orbit · F Street Mode'
                      : 'WASD Walk · Shift Run · Space Jump · J Fight · K Guard · E Ride'}
              </div>
            </div>
          </div>

          {/* Bottom-Center: Collapsible Unified Control Dock */}
          <div className="pointer-events-auto flex min-w-0 flex-1 flex-col items-center max-w-[min(820px,56vw)]">
            <button
              type="button"
              onClick={() => setDockCollapsed((v) => !v)}
              className="flex items-center gap-1.5 rounded-t-md border border-b-0 border-white/10 bg-[#0f172a]/92 px-3 py-1 text-[11px] font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              {dockCollapsed ? (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  <span>Show Controls</span>
                </>
              ) : (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  <span>Hide Controls</span>
                </>
              )}
            </button>

            {!dockCollapsed && (
              <div className="w-full rounded-lg border border-white/10 bg-[#0f172a]/94 p-2.5 text-xs text-slate-200 shadow-2xl">
                {renderDockBody()}
              </div>
            )}

            <div className="mt-1 text-[10px] text-slate-400/90">
              <span className="rounded bg-[#0f172a]/85 px-2 py-0.5">
                {MAP_DATA_SOURCES.attribution}
              </span>
            </div>
          </div>

          {/* Bottom-Right: Live Vector Minimap */}
          <Minimap
            getSnapshot={getMinimapSnapshot}
            areaName={telemetry.areaName}
            onOpenMap={() => setMapOpen(true)}
          />
        </div>
      )}

      {mapOpen && (
        <WorldMapModal
          getSnapshot={getMinimapSnapshot}
          areaName={telemetry.areaName}
          streetName={telemetry.streetName}
          onTeleportToLandmark={(lm) => onFlyToLandmark(lm)}
          onTeleportToLatLon={(lat, lon) => onTeleportToLatLon(lat, lon)}
          onSetDestination={onSetDestination}
          onClearDestination={onClearDestination}
          activeRouteLabel={telemetry.navigation.active ? telemetry.navigation.destLabel : null}
          onClose={() => setMapOpen(false)}
        />
      )}
    </div>
  );
}
