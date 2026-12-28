import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clampJoystickVector,
  computeJoystickKeyDiff,
  mapJoystickToKeys,
} from './touchInputMath.ts';

test('clampJoystickVector keeps output normalized within circle radius', () => {
  const out = clampJoystickVector(120, -90, 50);
  assert.ok(Math.abs(out.magnitude - 1.0) < 0.001);
  assert.ok(Math.abs(out.nx - 0.8) < 0.001);
  assert.ok(Math.abs(out.ny - -0.6) < 0.001);

  const half = clampJoystickVector(0, 25, 50);
  assert.ok(Math.abs(half.magnitude - 0.5) < 0.001);
  assert.equal(half.nx, 0);
  assert.ok(Math.abs(half.ny - 0.5) < 0.001);
});

test('mapJoystickToKeys respects deadzone, diagonals, and outer-ring sprint', () => {
  // Inside deadzone -> no keys active
  const rest = mapJoystickToKeys(0.08, -0.1);
  assert.deepEqual(rest, {
    KeyW: false,
    KeyS: false,
    KeyA: false,
    KeyD: false,
    ShiftLeft: false,
  });

  // Moderate forward -> walk forward without auto-sprint
  const walk = mapJoystickToKeys(0, -0.6);
  assert.deepEqual(walk, {
    KeyW: true,
    KeyS: false,
    KeyA: false,
    KeyD: false,
    ShiftLeft: false,
  });

  // Full forward-right diagonal -> sprint forward-right
  const sprintDiag = mapJoystickToKeys(0.7, -0.7);
  assert.deepEqual(sprintDiag, {
    KeyW: true,
    KeyS: false,
    KeyA: false,
    KeyD: true,
    ShiftLeft: true,
  });

  // Reverse -> S only, no forward sprint
  const rev = mapJoystickToKeys(0, 0.9);
  assert.equal(rev.KeyS, true);
  assert.equal(rev.KeyW, false);
  assert.equal(rev.ShiftLeft, false);

  // Key diff emits only changed keys
  const diff = computeJoystickKeyDiff(walk, sprintDiag);
  assert.deepEqual(diff, [
    { code: 'KeyD', pressed: true },
    { code: 'ShiftLeft', pressed: true },
  ]);
});
