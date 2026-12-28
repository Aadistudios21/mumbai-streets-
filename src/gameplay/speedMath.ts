/**
 * Pure physics helpers for realistic vehicle acceleration, drag, braking,
 * and true world-displacement speed calculation (no inflated fake speedometer values).
 */

export function computeGroundSpeedMs(
  prevX: number,
  prevZ: number,
  nextX: number,
  nextZ: number,
  dt: number,
): number {
  const safeDt = Math.max(1e-4, dt);
  const dist = Math.hypot(nextX - prevX, nextZ - prevZ);
  if (!Number.isFinite(dist)) return 0;
  return dist / safeDt;
}

export function smoothSpeedMs(
  currentMs: number,
  measuredMs: number,
  dt: number,
  responseLambda = 11,
): number {
  const safeDt = Math.max(0, Math.min(0.25, dt));
  const alpha = 1 - Math.exp(-responseLambda * safeDt);
  const next = currentMs + (measuredMs - currentMs) * alpha;
  return Math.abs(next) < 0.04 ? 0 : next;
}

export function msToKmh(speedMs: number): number {
  return Math.round(Math.max(0, Math.abs(speedMs)) * 3.6);
}

export function getWheelRadiusM(kind: string): number {
  switch (kind) {
    case 'bus':
    case 'truck':
    case 'fire_truck':
      return 0.49;
    case 'yellow_suv':
    case 'red_suv':
    case 'police':
    case 'vip_suv':
    case 'vip_escort':
    case 'ambulance':
      return 0.39;
    case 'blue_coupe':
      return 0.34;
    case 'taxi':
    case 'van':
      return 0.32;
    case 'motorcycle':
      return 0.31;
    case 'auto':
      return 0.25;
    default:
      return 0.35;
  }
}

/**
 * Returns physically true steering yaw responsiveness scalar [0..1+]:
 * - Ramps smoothly from 0 at dead stop so stationary wheels don't spin the car in place
 * - Full nimble responsiveness at urban speeds (12-40 km/h)
 * - Progressively damped at high speed (60-180 km/h) for planted, non-twitchy highway control
 */
export function computeSteeringSpeedFactor(speedMs: number): number {
  const absMs = Math.abs(speedMs);
  if (absMs < 0.08) return 0;
  const lowRamp = Math.min(1, absMs / 5.2);
  const highDamp = 1 / (1 + Math.max(0, absMs - 11) * 0.032);
  return lowRamp * highDamp;
}

/**
 * Smooth wall/barrier impact velocity response without low-speed ping-pong jitter.
 */
export function resolveBlockedSpeedMs(speedMs: number): number {
  if (Math.abs(speedMs) < 2.2) return 0;
  return Math.max(-4.5, Math.min(4.5, -speedMs * 0.22));
}

export function applyVehicleLongitudinalPhysics(
  speedMs: number,
  throttle: number,
  braking: boolean,
  boost: boolean,
  maxSpeedMs: number,
  accelMs2: number,
  dt: number,
  gripFactor = 1.0,
): number {
  const safeDt = Math.max(0, Math.min(0.1, dt));
  const grip = Math.max(0.55, Math.min(1.1, gripFactor));
  const maxEff = maxSpeedMs * (boost ? 1.12 : 1.0);
  const maxReverse = -maxSpeedMs * 0.34;

  if (braking) {
    // Crisp ABS-assisted braking (~13.2 m/s^2) down to a clean stop (reduced on wet monsoon roads)
    const decel = 13.2 * grip * safeDt;
    if (Math.abs(speedMs) <= decel) return 0;
    return speedMs - Math.sign(speedMs) * decel;
  }

  if (throttle > 0) {
    if (speedMs < 0) {
      // Pressing gas while reversing acts as braking first
      return Math.min(0, speedMs + Math.max(accelMs2 * 2.1, 10.5) * grip * safeDt);
    }
    // Realistic low-gear launch torque tapering cleanly with quadratic aero drag near top speed
    const ratio = Math.max(0, Math.min(1, speedMs / maxEff));
    const launchBoost = 1.0 + Math.max(0, 1.0 - ratio * 2.6) * 0.1;
    const torqueFactor = launchBoost * (1.0 - ratio * ratio * 0.74);
    const netAccel = accelMs2 * (boost ? 1.24 : 1.0) * (0.85 + 0.15 * grip) * torqueFactor;
    return Math.min(maxEff, speedMs + netAccel * throttle * safeDt);
  }

  if (throttle < 0) {
    if (speedMs > 0.2) {
      // Pressing S while moving forward brakes realistically (~10.2 m/s^2)
      return Math.max(0, speedMs - 10.2 * grip * safeDt);
    }
    return Math.max(maxReverse, speedMs + accelMs2 * 0.78 * throttle * safeDt);
  }

  // Rolling resistance + progressive aerodynamic coasting drag
  const rollingDecel = (0.82 + Math.abs(speedMs) * 0.095) * safeDt;
  if (Math.abs(speedMs) <= rollingDecel) return 0;
  return speedMs - Math.sign(speedMs) * rollingDecel;
}

