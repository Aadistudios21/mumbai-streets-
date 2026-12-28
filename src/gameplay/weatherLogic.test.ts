import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyImpactDamage,
  evaluateSpeedMilestone,
  pickLatestBanner,
  pickSafeExitPoint,
  WEATHER_CONFIGS,
} from './weatherLogic';

test('WEATHER_CONFIGS defines distinct wet grip, rain density, and visibility profiles', () => {
  assert.equal(WEATHER_CONFIGS.clear.rainDensity, 0);
  assert.equal(WEATHER_CONFIGS.monsoon.rainDensity, 1);
  assert.ok(WEATHER_CONFIGS.monsoon.wetGripFactor < WEATHER_CONFIGS.clear.wetGripFactor);
  assert.ok(WEATHER_CONFIGS.monsoon.fogScale < WEATHER_CONFIGS.clear.fogScale);
  assert.ok(WEATHER_CONFIGS.haze.fogScale < WEATHER_CONFIGS.clear.fogScale);
});

test('applyImpactDamage lowers health smoothly, clamps floor at 12, and triggers smoke below 62%', () => {
  const minor = applyImpactDamage(100, 0.2);
  assert.equal(minor.health, 100);
  assert.equal(minor.damageApplied, 0);
  assert.equal(minor.isSmoking, false);

  const medium = applyImpactDamage(100, 1.5);
  assert.equal(medium.health, 79);
  assert.equal(medium.isSmoking, false);

  const heavy = applyImpactDamage(68, 1.2);
  assert.ok(heavy.health <= 62);
  assert.equal(heavy.isSmoking, true);

  const floorCheck = applyImpactDamage(18, 2.0);
  assert.equal(floorCheck.health, 12);
});

test('evaluateSpeedMilestone rewards highest unclaimed tier cleanly', () => {
  const claimed = new Set<number>();
  assert.equal(evaluateSpeedMilestone(65, claimed), null);
  const first = evaluateSpeedMilestone(92, claimed);
  assert.deepEqual(first, { milestoneKmh: 80, rewardInr: 150 });
  claimed.add(80);
  assert.equal(evaluateSpeedMilestone(105, claimed), null);
  const second = evaluateSpeedMilestone(128, claimed);
  assert.deepEqual(second, { milestoneKmh: 120, rewardInr: 250 });
  claimed.add(120);
  const third = evaluateSpeedMilestone(165, claimed);
  assert.deepEqual(third, { milestoneKmh: 160, rewardInr: 400 });
});

test('pickLatestBanner always surfaces whichever notification fired most recently', () => {
  assert.equal(pickLatestBanner(null, null), null);
  assert.equal(
    pickLatestBanner({ text: 'IMPACT', atMs: 1000 }, { text: 'MISSION +500', atMs: 1200 }),
    'MISSION +500',
  );
  assert.equal(
    pickLatestBanner({ text: 'HORN', atMs: 1500 }, { text: 'MISSION +500', atMs: 1200 }),
    'HORN',
  );
});

test('pickSafeExitPoint skips blocked doors and returns first unobstructed side', () => {
  const res = pickSafeExitPoint(
    0,
    0,
    0,
    [
      { rightM: 2.4, fwdM: 0 },
      { rightM: -2.4, fwdM: 0 },
      { rightM: 0, fwdM: -3.2 },
    ],
    (x, _z) => x > 1,
  );
  assert.deepEqual(res, { x: -2.4, z: 0 });
});
