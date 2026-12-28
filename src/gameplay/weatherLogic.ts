export type WeatherPreset = 'clear' | 'monsoon' | 'haze';

export interface WeatherConfig {
  id: WeatherPreset;
  label: string;
  rainDensity: number;
  fogScale: number;
  wetGripFactor: number;
  exposureScale: number;
  roadRoughness: number;
}

export const WEATHER_CONFIGS: Record<WeatherPreset, WeatherConfig> = {
  clear: {
    id: 'clear',
    label: 'Clear',
    rainDensity: 0,
    fogScale: 1.0,
    wetGripFactor: 1.0,
    exposureScale: 1.0,
    roadRoughness: 0.88,
  },
  monsoon: {
    id: 'monsoon',
    label: 'Monsoon',
    rainDensity: 1.0,
    fogScale: 0.52,
    wetGripFactor: 0.78,
    exposureScale: 0.82,
    roadRoughness: 0.34,
  },
  haze: {
    id: 'haze',
    label: 'Sea Haze',
    rainDensity: 0,
    fogScale: 0.62,
    wetGripFactor: 0.94,
    exposureScale: 0.94,
    roadRoughness: 0.74,
  },
};

export interface VehicleHealthUpdate {
  health: number;
  damageApplied: number;
  isSmoking: boolean;
  needsRepair: boolean;
}

/** Computes realistic vehicle health drop after a collision impact intensity (0..2). */
export function applyImpactDamage(
  currentHealth: number,
  impactIntensity: number,
): VehicleHealthUpdate {
  const clampedHealth = Math.max(0, Math.min(100, currentHealth));
  const damage = impactIntensity >= 0.35 ? Math.min(34, Math.round(impactIntensity * 14)) : 0;
  const nextHealth = Math.max(12, clampedHealth - damage);
  return {
    health: nextHealth,
    damageApplied: clampedHealth - nextHealth,
    isSmoking: nextHealth <= 62,
    needsRepair: nextHealth <= 75,
  };
}

/** Evaluates whether a newly reached top speed crosses an unclaimed Mumbai speed milestone. */
export function evaluateSpeedMilestone(
  speedKmh: number,
  claimedMilestones: ReadonlySet<number>,
): { milestoneKmh: number; rewardInr: number } | null {
  const tiers: Array<[number, number]> = [
    [160, 400],
    [120, 250],
    [80, 150],
  ];
  for (const [tier, reward] of tiers) {
    if (speedKmh >= tier && !claimedMilestones.has(tier)) {
      return { milestoneKmh: tier, rewardInr: reward };
    }
  }
  return null;
}

/** Selects the freshest banner message so simultaneous mission and impact alerts never mask each other. */
export function pickLatestBanner(
  actionBanner: { text: string; atMs: number } | null,
  missionBanner: { text: string; atMs: number } | null,
): string | null {
  if (actionBanner && missionBanner) {
    return missionBanner.atMs >= actionBanner.atMs ? missionBanner.text : actionBanner.text;
  }
  return missionBanner?.text ?? actionBanner?.text ?? null;
}

/** Evaluates a safe spawn/exit offset around a vehicle or train using a solid-obstacle predicate. */
export function pickSafeExitPoint(
  originX: number,
  originZ: number,
  yawRad: number,
  candidates: ReadonlyArray<{ rightM: number; fwdM: number }>,
  isBlocked: (x: number, z: number) => boolean,
): { x: number; z: number } {
  const rightX = Math.cos(yawRad);
  const rightZ = -Math.sin(yawRad);
  const fwdX = Math.sin(yawRad);
  const fwdZ = Math.cos(yawRad);

  for (const c of candidates) {
    const tx = originX + rightX * c.rightM + fwdX * c.fwdM;
    const tz = originZ + rightZ * c.rightM + fwdZ * c.fwdM;
    if (!isBlocked(tx, tz)) {
      return { x: tx, z: tz };
    }
  }
  return { x: originX, z: originZ };
}
