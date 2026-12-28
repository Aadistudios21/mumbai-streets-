import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createInitialCombatState,
  evaluateMeleeHit,
  evaluatePlayerCombatPose,
  startNextComboStrike,
  stepCombatState,
} from './playerCombat';

test('startNextComboStrike cycles left_jab -> right_hook -> heavy_kick -> left_jab', () => {
  let st = createInitialCombatState();
  st = startNextComboStrike(st);
  assert.equal(st.move, 'left_jab');

  // Cannot cancel immediately at t=0
  const unchanged = startNextComboStrike(st);
  assert.equal(unchanged.move, 'left_jab');

  // Advance past cancel window and chain right hook
  st = stepCombatState(st, 0.26, false);
  st = startNextComboStrike(st);
  assert.equal(st.move, 'right_hook');

  st = stepCombatState(st, 0.3, false);
  st = startNextComboStrike(st);
  assert.equal(st.move, 'heavy_kick');

  st = stepCombatState(st, 0.4, false);
  st = startNextComboStrike(st);
  assert.equal(st.move, 'left_jab');
});

test('guard stance stays active while held and raises arms symmetrically', () => {
  const st = stepCombatState(createInitialCombatState(), 0.1, true);
  assert.equal(st.move, 'guard');
  const pose = evaluatePlayerCombatPose(st);
  assert.ok(pose.leftArmX < -1.4 && pose.rightArmX < -1.4);
  assert.equal(pose.isHitWindow, false);
});

test('evaluatePlayerCombatPose peaks with active hit window and stronger kick power', () => {
  let jab = startNextComboStrike(createInitialCombatState());
  jab = stepCombatState(jab, jab.duration * 0.5, false);
  const jabPose = evaluatePlayerCombatPose(jab);
  assert.equal(jabPose.isHitWindow, true);
  assert.ok(jabPose.lungeSpeedMs > 1.5);

  let hook = startNextComboStrike(stepCombatState(jab, jab.duration * 0.3, false));
  hook = stepCombatState(hook, hook.duration * 0.5, false);
  const hookPose = evaluatePlayerCombatPose(hook);
  assert.ok(hookPose.power > jabPose.power);
});

test('evaluateMeleeHit strikes targets in front cone and rejects targets behind or far away', () => {
  // Facing +Z (yaw = 0)
  assert.equal(evaluateMeleeHit(0, 0, 0, 0, 1.8, 2.35).hit, true);
  assert.equal(evaluateMeleeHit(0, 0, 0, 0.7, 1.6, 2.35).hit, true);
  assert.equal(evaluateMeleeHit(0, 0, 0, 0, -1.5, 2.35).hit, false);
  assert.equal(evaluateMeleeHit(0, 0, 0, 0, 3.2, 2.35).hit, false);
});
