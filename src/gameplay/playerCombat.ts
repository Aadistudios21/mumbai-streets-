export type PlayerCombatMove = 'none' | 'left_jab' | 'right_hook' | 'heavy_kick' | 'guard';

export interface PlayerCombatState {
  move: PlayerCombatMove;
  timer: number;
  duration: number;
  comboStep: number; // 0, 1, 2
  comboWindow: number;
  hitChecked: boolean;
}

export interface PlayerCombatPose {
  leftArmX: number;
  leftArmZ: number;
  rightArmX: number;
  rightArmZ: number;
  leftLegX: number;
  rightLegX: number;
  torsoLeanX: number;
  torsoTwistY: number;
  lungeSpeedMs: number;
  isHitWindow: boolean;
  power: number;
}

export function createInitialCombatState(): PlayerCombatState {
  return {
    move: 'none',
    timer: 0,
    duration: 0,
    comboStep: 0,
    comboWindow: 0,
    hitChecked: false,
  };
}

/**
 * Starts the next strike in the player's 3-hit melee combo (left jab -> right hook -> heavy kick).
 * Returns a fresh state if ready, or unchanged state if mid-attack too early.
 */
export function startNextComboStrike(state: PlayerCombatState): PlayerCombatState {
  // Allow snappy combo cancel once current strike is >= 72% complete
  if (state.move !== 'none' && state.move !== 'guard' && state.timer < state.duration * 0.72) {
    return state;
  }

  const nextStep = state.comboWindow > 0 ? (state.comboStep + 1) % 3 : 0;
  const move: PlayerCombatMove =
    nextStep === 0 ? 'left_jab' : nextStep === 1 ? 'right_hook' : 'heavy_kick';
  const duration = nextStep === 0 ? 0.32 : nextStep === 1 ? 0.36 : 0.46;

  return {
    move,
    timer: 0,
    duration,
    comboStep: nextStep,
    comboWindow: 0.9,
    hitChecked: false,
  };
}

/**
 * Advances active player combat timer cleanly; returns updated state.
 */
export function stepCombatState(
  state: PlayerCombatState,
  dt: number,
  guardHeld: boolean,
): PlayerCombatState {
  const safeDt = Math.max(0, dt);
  const nextComboWindow = Math.max(0, state.comboWindow - safeDt);

  if (state.move !== 'none' && state.move !== 'guard') {
    const nextTimer = state.timer + safeDt;
    if (nextTimer >= state.duration) {
      return {
        move: guardHeld ? 'guard' : 'none',
        timer: 0,
        duration: 0,
        comboStep: state.comboStep,
        comboWindow: nextComboWindow,
        hitChecked: false,
      };
    }
    return {
      ...state,
      timer: nextTimer,
      comboWindow: nextComboWindow,
    };
  }

  return {
    move: guardHeld ? 'guard' : 'none',
    timer: 0,
    duration: 0,
    comboStep: nextComboWindow > 0 ? state.comboStep : 0,
    comboWindow: nextComboWindow,
    hitChecked: false,
  };
}

/**
 * Computes articulated limbs, torso twist, lunge speed, and strike hit window for the player.
 */
export function evaluatePlayerCombatPose(state: PlayerCombatState): PlayerCombatPose {
  if (state.move === 'guard') {
    return {
      leftArmX: -1.62,
      leftArmZ: 0.38,
      rightArmX: -1.62,
      rightArmZ: -0.38,
      leftLegX: 0.22,
      rightLegX: -0.22,
      torsoLeanX: -0.06,
      torsoTwistY: 0,
      lungeSpeedMs: 0,
      isHitWindow: false,
      power: 0,
    };
  }

  if (state.move === 'none' || state.duration <= 0) {
    return {
      leftArmX: 0,
      leftArmZ: 0,
      rightArmX: 0,
      rightArmZ: 0,
      leftLegX: 0,
      rightLegX: 0,
      torsoLeanX: 0,
      torsoTwistY: 0,
      lungeSpeedMs: 0,
      isHitWindow: false,
      power: 0,
    };
  }

  const u = Math.max(0, Math.min(1, state.timer / state.duration));
  const snap = Math.sin(u * Math.PI);
  const isHitWindow = u >= 0.3 && u <= 0.68;

  if (state.move === 'left_jab') {
    return {
      leftArmX: -1.1 - snap * 0.72,
      leftArmZ: 0.14 - snap * 0.1,
      rightArmX: -1.2 + snap * 0.25,
      rightArmZ: -0.24,
      leftLegX: 0.26 * snap,
      rightLegX: -0.28 * snap,
      torsoLeanX: 0.14 * snap,
      torsoTwistY: 0.54 * snap,
      lungeSpeedMs: snap * 2.4,
      isHitWindow,
      power: 0.75,
    };
  }

  if (state.move === 'right_hook') {
    return {
      leftArmX: -1.25 + snap * 0.22,
      leftArmZ: 0.24,
      rightArmX: -1.12 - snap * 0.78,
      rightArmZ: -0.5 + snap * 0.72,
      leftLegX: -0.24 * snap,
      rightLegX: 0.3 * snap,
      torsoLeanX: 0.18 * snap,
      torsoTwistY: -0.68 * snap,
      lungeSpeedMs: snap * 3.0,
      isHitWindow,
      power: 1.0,
    };
  }

  // Heavy kick finisher
  return {
    leftArmX: -0.85 * snap,
    leftArmZ: 0.45 * snap,
    rightArmX: -0.75 * snap,
    rightArmZ: -0.45 * snap,
    leftLegX: 0.22 * snap,
    rightLegX: -1.48 * snap,
    torsoLeanX: -0.26 * snap,
    torsoTwistY: -0.42 * snap,
    lungeSpeedMs: snap * 3.6,
    isHitWindow,
    power: 1.45,
  };
}

/**
 * Forward cone melee hit test returning whether target (tx, tz) is struck by attacker at (px, pz).
 */
export function evaluateMeleeHit(
  px: number,
  pz: number,
  attackerYawRad: number,
  tx: number,
  tz: number,
  rangeM = 2.35,
): { hit: boolean; dist: number; dot: number } {
  const dx = tx - px;
  const dz = tz - pz;
  const dist = Math.hypot(dx, dz);
  if (dist > rangeM || dist < 0.001) {
    return { hit: dist <= rangeM && dist <= 0.65, dist, dot: dist <= 0.65 ? 1 : -1 };
  }
  const fx = Math.sin(attackerYawRad);
  const fz = Math.cos(attackerYawRad);
  const dot = (dx / dist) * fx + (dz / dist) * fz;
  return {
    hit: dot >= 0.25,
    dist,
    dot,
  };
}
