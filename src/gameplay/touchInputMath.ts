export interface JoystickKeysState {
  KeyW: boolean;
  KeyS: boolean;
  KeyA: boolean;
  KeyD: boolean;
  ShiftLeft: boolean;
}

export interface ClampedStick {
  /** Normalized X offset in [-1, 1] (right positive) */
  nx: number;
  /** Normalized Y offset in [-1, 1] (down positive) */
  ny: number;
  /** Radial magnitude in [0, 1] */
  magnitude: number;
}

export function clampJoystickVector(dx: number, dy: number, maxRadiusPx: number): ClampedStick {
  const safeR = Math.max(1, maxRadiusPx);
  const rawDist = Math.hypot(dx, dy);
  if (rawDist < 1e-4) {
    return { nx: 0, ny: 0, magnitude: 0 };
  }
  const clampedDist = Math.min(safeR, rawDist);
  const scale = clampedDist / rawDist;
  return {
    nx: (dx * scale) / safeR,
    ny: (dy * scale) / safeR,
    magnitude: clampedDist / safeR,
  };
}

/**
 * Maps a normalized 2D analog stick vector into discrete WASD + optional outer-ring sprint keys.
 * Uses a clean deadzone so resting thumbs never drift, and generous diagonal overlap for natural steering.
 */
export function mapJoystickToKeys(
  nx: number,
  ny: number,
  deadzone = 0.22,
  sprintThreshold = 0.84,
  enableAutoSprint = true,
): JoystickKeysState {
  const mag = Math.hypot(nx, ny);
  if (mag < deadzone) {
    return { KeyW: false, KeyS: false, KeyA: false, KeyD: false, ShiftLeft: false };
  }

  const axisThreshold = 0.34;
  return {
    KeyW: ny < -axisThreshold,
    KeyS: ny > axisThreshold,
    KeyA: nx < -axisThreshold,
    KeyD: nx > axisThreshold,
    ShiftLeft: enableAutoSprint && mag >= sprintThreshold && (ny < -axisThreshold || Math.abs(nx) > axisThreshold),
  };
}

export function computeJoystickKeyDiff(
  prev: JoystickKeysState,
  next: JoystickKeysState,
): Array<{ code: keyof JoystickKeysState; pressed: boolean }> {
  const keys: Array<keyof JoystickKeysState> = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ShiftLeft'];
  const changes: Array<{ code: keyof JoystickKeysState; pressed: boolean }> = [];
  for (const k of keys) {
    if (prev[k] !== next[k]) {
      changes.push({ code: k, pressed: next[k] });
    }
  }
  return changes;
}
