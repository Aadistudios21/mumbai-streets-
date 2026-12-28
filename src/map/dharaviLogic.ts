/**
 * Pure geographical coordinates, zone styling rules, and gunda AI state logic
 * for the authentic Dharavi neighborhood district in Mumbai.
 */

export const DHARAVI_ANCHOR = {
  lat: 19.0444,
  lon: 72.8582,
} as const;

export const DHARAVI_PLAZA_RADIUS_M = 74;

/** Real-world Dharavi neighborhood bounding box for low-rise chawl/slum material styling. */
export const DHARAVI_OSM_BOUNDS = {
  minLat: 19.0365,
  maxLat: 19.0515,
  minLon: 72.8485,
  maxLon: 72.8665,
} as const;

export type GundaState = 'idle' | 'taunt' | 'chase' | 'retreat' | 'knocked';

export interface GundaDecision {
  state: GundaState;
  alertMessage: string | null;
  shouldShake: boolean;
}

export function isDharaviLatLon(lat: number, lon: number): boolean {
  return (
    lat >= DHARAVI_OSM_BOUNDS.minLat &&
    lat <= DHARAVI_OSM_BOUNDS.maxLat &&
    lon >= DHARAVI_OSM_BOUNDS.minLon &&
    lon <= DHARAVI_OSM_BOUNDS.maxLon
  );
}

/**
 * Evaluates reactive Dharavi street-tough (gunda) behavior based on player distance,
 * speed, and distance from the gunda's home alley corner so they don't chase infinitely
 * out of the neighborhood.
 */
export function evaluateGundaState(
  prevState: GundaState,
  distToPlayerM: number,
  distFromHomeM: number,
  knockTimerSec: number,
  playerSpeedMs: number,
): GundaDecision {
  if (knockTimerSec > 0) {
    return { state: 'knocked', alertMessage: null, shouldShake: false };
  }

  // Retreat back to home alley if dragged too far from Dharavi lane
  if (distFromHomeM > 46) {
    return { state: 'retreat', alertMessage: null, shouldShake: false };
  }

  // Bumped/contacted player within melee reach
  if (distToPlayerM <= 2.2) {
    return {
      state: 'chase',
      alertMessage: 'DHARAVI GUNDA · WATCH YOUR STEP!',
      shouldShake: true,
    };
  }

  // Close approach triggers active chase
  if (distToPlayerM <= 9.5 || (playerSpeedMs > 6.5 && distToPlayerM <= 15)) {
    return {
      state: 'chase',
      alertMessage:
        prevState !== 'chase' ? 'DHARAVI GUNDA · CHASING YOU!' : null,
      shouldShake: false,
    };
  }

  // Mid-range warning taunt
  if (distToPlayerM <= 18.5) {
    return {
      state: 'taunt',
      alertMessage:
        prevState === 'idle' || prevState === 'retreat'
          ? 'DHARAVI LANE · LOCAL GUNDAS AHEAD'
          : null,
      shouldShake: false,
    };
  }

  if (distFromHomeM > 2.2) {
    return { state: 'retreat', alertMessage: null, shouldShake: false };
  }

  return { state: 'idle', alertMessage: null, shouldShake: false };
}

export const DHARAVI_ESSENTIAL_SPOTS = [
  { id: 'dharavi_main', name: 'Dharavi Bazaar Lane', lat: 19.0444, lon: 72.8582 },
  { id: 'dharavi_bhangar', name: 'Dharavi Bhangar Wala (Scrap)', lat: 19.04455, lon: 72.85802 },
  { id: 'dharavi_fish', name: 'Dharavi Fish Bazaar (Machhi)', lat: 19.04425, lon: 72.85818 },
  { id: 'dharavi_kirana', name: 'Dharavi Kirana Store', lat: 19.04452, lon: 72.85838 },
  { id: 'dharavi_kumbharwada', name: 'Kumbharwada Pottery Yard', lat: 19.04422, lon: 72.85845 },
] as const;
