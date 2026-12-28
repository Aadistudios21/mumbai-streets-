import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyVehicleLongitudinalPhysics,
  computeGroundSpeedMs,
  computeSteeringSpeedFactor,
  getWheelRadiusM,
  msToKmh,
  resolveBlockedSpeedMs,
  smoothSpeedMs,
} from './speedMath';

test('computeGroundSpeedMs derives true displacement speed and returns zero when blocked', () => {
  assert.equal(computeGroundSpeedMs(10, 20, 10, 20, 0.05), 0);
  const s = computeGroundSpeedMs(0, 0, 3, 4, 0.5);
  assert.equal(Math.round(s * 100) / 100, 10);
  assert.equal(msToKmh(s), 36);
});

test('vehicle acceleration follows realistic curve rather than instant top speed', () => {
  let v = 0;
  // Simulate 2 seconds of full throttle on an SUV (accel 5.8 m/s^2, max 36 m/s)
  for (let i = 0; i < 40; i++) {
    v = applyVehicleLongitudinalPhysics(v, 1, false, false, 36, 5.8, 0.05);
  }
  const kmh2s = msToKmh(v);
  assert.ok(kmh2s >= 34 && kmh2s <= 45, `Expected ~39 km/h after 2s, got ${kmh2s}`);

  // Coasting gradually slows down
  const afterBrake = applyVehicleLongitudinalPhysics(v, 0, true, false, 36, 5.8, 0.1);
  assert.ok(afterBrake < v);
});

test('smoothSpeedMs converges smoothly and snaps tiny drift to zero', () => {
  assert.equal(smoothSpeedMs(0.02, 0, 0.1), 0);
  const mid = smoothSpeedMs(0, 10, 0.05, 10);
  assert.ok(mid > 2 && mid < 8);
});

test('computeSteeringSpeedFactor prevents zero-speed turn and damps high-speed twitchiness', () => {
  assert.equal(computeSteeringSpeedFactor(0), 0);
  const city = computeSteeringSpeedFactor(8);
  const highway = computeSteeringSpeedFactor(42);
  assert.ok(city > 0.9, `Expected full city turn responsiveness, got ${city}`);
  assert.ok(highway < city * 0.65, `Expected damped highway steering, got ${highway} vs ${city}`);
});

test('getWheelRadiusM scales accurately across vehicle classes', () => {
  assert.ok(getWheelRadiusM('auto') < getWheelRadiusM('blue_coupe'));
  assert.ok(getWheelRadiusM('blue_coupe') < getWheelRadiusM('yellow_suv'));
  assert.ok(getWheelRadiusM('yellow_suv') < getWheelRadiusM('bus'));
});

test('resolveBlockedSpeedMs eliminates low-speed wall bounce jitter and caps high-speed rebound', () => {
  assert.equal(resolveBlockedSpeedMs(0.8), 0);
  assert.equal(resolveBlockedSpeedMs(-1.9), 0);
  const rebound = resolveBlockedSpeedMs(30);
  assert.ok(rebound < 0 && rebound >= -4.5, `Expected gentle negative rebound, got ${rebound}`);
});

