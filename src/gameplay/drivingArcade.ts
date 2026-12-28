/**
 * Pure arcade driving systems: Nitro Boost tank, Street Drift Combo tracker,
 * realistic Automatic Gearbox / RPM tachometer math, and Garage customization presets.
 */

export interface PaintPreset {
  id: string;
  label: string;
  hex: number;
  css: string;
}

export interface NeonPreset {
  id: string;
  label: string;
  hex: number | null;
  css: string;
}

export interface TurboTier {
  level: number;
  label: string;
  costInr: number;
  accelMult: number;
  maxSpeedMult: number;
}

export const VEHICLE_PAINTS: readonly PaintPreset[] = [
  { id: 'apex_teal', label: 'Apex Teal', hex: 0x0c7f8c, css: '#0c7f8c' },
  { id: 'estoril', label: 'Estoril Blue', hex: 0x1452f0, css: '#1452f0' },
  { id: 'crimson', label: 'Crimson M', hex: 0xdc2626, css: '#dc2626' },
  { id: 'kaalipeeli', label: 'Taxi Gold', hex: 0xfacc15, css: '#facc15' },
  { id: 'pearl', label: 'Pearl White', hex: 0xf1f5f9, css: '#f1f5f9' },
  { id: 'stealth', label: 'Stealth Carbon', hex: 0x1f2937, css: '#1f2937' },
  { id: 'emerald', label: 'Emerald GT', hex: 0x059669, css: '#059669' },
  { id: 'sunset', label: 'Sunset Orange', hex: 0xea580c, css: '#ea580c' },
  { id: 'violet', label: 'Royal Violet', hex: 0x7c3aed, css: '#7c3aed' },
];

export const NEON_PRESETS: readonly NeonPreset[] = [
  { id: 'off', label: 'Off', hex: null, css: '#334155' },
  { id: 'cyan', label: 'Cyan', hex: 0x22d3ee, css: '#22d3ee' },
  { id: 'amber', label: 'Amber', hex: 0xf59e0b, css: '#f59e0b' },
  { id: 'pink', label: 'Magenta', hex: 0xec4899, css: '#ec4899' },
  { id: 'lime', label: 'Lime', hex: 0x4ade80, css: '#4ade80' },
  { id: 'purple', label: 'Violet', hex: 0xa855f7, css: '#a855f7' },
];

export const TURBO_TIERS: readonly TurboTier[] = [
  { level: 0, label: 'Stock', costInr: 0, accelMult: 1.0, maxSpeedMult: 1.0 },
  { level: 1, label: 'Stage 1', costInr: 450, accelMult: 1.18, maxSpeedMult: 1.08 },
  { level: 2, label: 'Stage 2', costInr: 950, accelMult: 1.36, maxSpeedMult: 1.17 },
  { level: 3, label: 'Twin Turbo', costInr: 1650, accelMult: 1.56, maxSpeedMult: 1.26 },
];

export interface GearRpmReading {
  gear: string;
  rpm01: number; // normalized [0.12 .. 1.0]
}

/**
 * Computes a realistic automatic transmission gear label ('R', 'N', '1'..'6') and
 * sweeping tachometer RPM ratio [0.12..1.0] based on vehicle speed.
 */
export function computeGearAndRpm(
  signedSpeedMs: number,
  maxSpeedMs: number,
  isBoosting = false,
): GearRpmReading {
  const safeMax = Math.max(12, maxSpeedMs);
  if (signedSpeedMs < -0.4) {
    const revRatio = Math.min(1, Math.abs(signedSpeedMs) / (safeMax * 0.34));
    return { gear: 'R', rpm01: Math.min(1, 0.22 + revRatio * 0.72) };
  }
  const absMs = Math.abs(signedSpeedMs);
  if (absMs < 0.35) {
    return { gear: 'N', rpm01: 0.14 };
  }

  const ratio = Math.min(1.18, absMs / safeMax);
  const gearThresholds = [0, 0.16, 0.32, 0.49, 0.67, 0.85, 1.25];
  let gIdx = 1;
  for (let i = 1; i < gearThresholds.length; i++) {
    if (ratio < gearThresholds[i]) {
      gIdx = i;
      break;
    }
    gIdx = 6;
  }

  const lo = gearThresholds[gIdx - 1];
  const hi = gearThresholds[gIdx];
  const withinGear = Math.max(0, Math.min(1, (ratio - lo) / Math.max(0.05, hi - lo)));
  const boostBump = isBoosting ? 0.08 : 0;
  const rpm01 = Math.max(0.22, Math.min(1.0, 0.34 + withinGear * 0.62 + boostBump));
  return { gear: String(gIdx), rpm01 };
}

export interface NitroState {
  amount: number; // [0..100]
  active: boolean;
}

/**
 * Advances the Nitro tank: drains smoothly when boosting while moving forward,
 * recharges passively when off boost and faster while drifting.
 */
export function stepNitroState(
  prev: NitroState,
  wantBoost: boolean,
  throttle: number,
  speedMs: number,
  isDrifting: boolean,
  dt: number,
): NitroState {
  const safeDt = Math.max(0, Math.min(0.1, dt));
  const minToStart = prev.active ? 2 : 12;
  const canBoost = wantBoost && throttle > 0 && speedMs > 1.5 && prev.amount >= minToStart;

  if (canBoost) {
    const nextAmt = Math.max(0, prev.amount - 28 * safeDt);
    return { amount: nextAmt, active: nextAmt > 0.5 };
  }

  const rechargeRate = isDrifting ? 22 : 9.5;
  return { amount: Math.min(100, prev.amount + rechargeRate * safeDt), active: false };
}

export interface DriftState {
  score: number;
  multiplier: number;
  comboTimer: number;
  isDrifting: boolean;
  bestScore: number;
}

export interface DriftStepResult {
  next: DriftState;
  bankedScore: number;
  rewardInr: number;
  newRecord: boolean;
}

/**
 * Evaluates live street drifting from speed, steering angle, and handbrake/slip.
 * Banks points + cash reward when a clean drift settles after 1.15s of straight driving.
 */
export function stepDriftCombo(
  prev: DriftState,
  speedKmh: number,
  steerAbs: number,
  yawRateAbs: number,
  handbrake: boolean,
  collided: boolean,
  dt: number,
): DriftStepResult {
  const safeDt = Math.max(0, Math.min(0.1, dt));

  if (collided && prev.score > 0) {
    return {
      next: {
        score: 0,
        multiplier: 1,
        comboTimer: 0,
        isDrifting: false,
        bestScore: prev.bestScore,
      },
      bankedScore: 0,
      rewardInr: 0,
      newRecord: false,
    };
  }

  const activeSlip =
    speedKmh >= 24 &&
    ((handbrake && (steerAbs > 0.14 || yawRateAbs > 0.45)) ||
      (steerAbs > 0.34 && yawRateAbs > 0.72 && speedKmh >= 36));

  if (activeSlip) {
    const rate = (speedKmh * 1.6 + yawRateAbs * 48) * (handbrake ? 1.45 : 1.0);
    const nextScore = Math.min(99999, prev.score + rate * safeDt);
    const nextMult = Math.min(5, 1 + Math.floor(nextScore / 260));
    return {
      next: {
        score: nextScore,
        multiplier: nextMult,
        comboTimer: 1.15,
        isDrifting: true,
        bestScore: prev.bestScore,
      },
      bankedScore: 0,
      rewardInr: 0,
      newRecord: false,
    };
  }

  if (prev.score > 0) {
    const nextTimer = prev.comboTimer - safeDt;
    if (nextTimer <= 0) {
      const banked = Math.round(prev.score * prev.multiplier);
      const rewardInr = banked >= 60 ? Math.min(750, Math.round(banked * 0.22)) : 0;
      const newRecord = banked > prev.bestScore && banked >= 100;
      return {
        next: {
          score: 0,
          multiplier: 1,
          comboTimer: 0,
          isDrifting: false,
          bestScore: newRecord ? banked : prev.bestScore,
        },
        bankedScore: banked,
        rewardInr,
        newRecord,
      };
    }
    return {
      next: {
        score: prev.score,
        multiplier: prev.multiplier,
        comboTimer: nextTimer,
        isDrifting: false,
        bestScore: prev.bestScore,
      },
      bankedScore: 0,
      rewardInr: 0,
      newRecord: false,
    };
  }

  return {
    next: { ...prev, isDrifting: false },
    bankedScore: 0,
    rewardInr: 0,
    newRecord: false,
  };
}

export interface SavedArcadeState {
  paintHex: number;
  neonHex: number | null;
  turboLevel: number;
  bestDriftScore: number;
}

const ARCADE_STORAGE_KEY = 'bombay_streets_arcade_v1';

export function loadArcadeState(): SavedArcadeState {
  const defaults: SavedArcadeState = {
    paintHex: VEHICLE_PAINTS[0].hex,
    neonHex: null,
    turboLevel: 0,
    bestDriftScore: 0,
  };
  try {
    if (typeof localStorage === 'undefined') return defaults;
    const raw = localStorage.getItem(ARCADE_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<SavedArcadeState>;
    return {
      paintHex: typeof parsed.paintHex === 'number' ? parsed.paintHex : defaults.paintHex,
      neonHex:
        typeof parsed.neonHex === 'number' || parsed.neonHex === null
          ? parsed.neonHex
          : defaults.neonHex,
      turboLevel:
        typeof parsed.turboLevel === 'number'
          ? Math.max(0, Math.min(TURBO_TIERS.length - 1, Math.floor(parsed.turboLevel)))
          : defaults.turboLevel,
      bestDriftScore:
        typeof parsed.bestDriftScore === 'number' && parsed.bestDriftScore >= 0
          ? Math.round(parsed.bestDriftScore)
          : 0,
    };
  } catch {
    return defaults;
  }
}

export function saveArcadeState(state: SavedArcadeState): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(ARCADE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}
