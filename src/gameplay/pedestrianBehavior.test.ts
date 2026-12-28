import assert from 'node:assert/strict';
import test from 'node:test';
import { ROAD_STYLES } from '../config/mapConfig';
import {
  computeFootpathBand,
  computeFootpathOffsetM,
  computeFootpathWorldPos,
  evaluateBystanderResponse,
  evaluateFightExchange,
  isPedestrianAllowedRoad,
  isPointOnAnyOtherCarriageway,
  isPointOnHighwayCarriageway,
  pickHornReaction,
  pickIdleHumanAction,
  shouldBreakUpFight,
} from './pedestrianBehavior';

test('computeFootpathBand matches RoadGenerator raised footpaths outside live asphalt', () => {
  for (const roadClass of ['primary', 'secondary', 'tertiary', 'minor']) {
    const band = computeFootpathBand(roadClass);
    const halfW = ROAD_STYLES[roadClass].widthM * 0.5;
    assert.equal(band.hasRaisedFootpath, true, `${roadClass} should have a raised footpath`);
    assert.ok(band.innerM > halfW + 0.25, `${roadClass} inner edge must clear kerb & asphalt`);
    assert.ok(band.outerM > band.innerM, `${roadClass} footpath must have positive walking width`);
    const mid = computeFootpathOffsetM(roadClass, 0.5);
    assert.ok(mid >= band.innerM && mid <= band.outerM);
  }
  for (const highwayClass of ['motorway', 'trunk']) {
    const band = computeFootpathBand(highwayClass);
    assert.equal(band.hasRaisedFootpath, false, `${highwayClass} must not host pedestrians`);
  }
});

test('isPedestrianAllowedRoad excludes highways and bridges', () => {
  assert.equal(isPedestrianAllowedRoad({ roadClass: 'primary', isBridge: false }), true);
  assert.equal(isPedestrianAllowedRoad({ roadClass: 'minor', isBridge: false }), true);
  assert.equal(isPedestrianAllowedRoad({ roadClass: 'trunk', isBridge: false }), false);
  assert.equal(isPedestrianAllowedRoad({ roadClass: 'motorway', isBridge: false }), false);
  assert.equal(isPedestrianAllowedRoad({ roadClass: 'primary', isBridge: true }), false);
});

test('isPointOnHighwayCarriageway detects points inside ground trunk/motorway lanes', () => {
  const roads = [
    { roadClass: 'trunk', isBridge: false, points: [{ x: 0, z: 0 }, { x: 100, z: 0 }] },
    { roadClass: 'primary', isBridge: true, points: [{ x: 0, z: 40 }, { x: 100, z: 40 }] },
  ];
  assert.equal(isPointOnHighwayCarriageway(50, 0, roads), true);
  assert.equal(isPointOnHighwayCarriageway(50, 6.5, roads), true);
  assert.equal(isPointOnHighwayCarriageway(50, 14, roads), false);
  assert.equal(isPointOnHighwayCarriageway(50, 40, roads), false);
});

test('isPointOnAnyOtherCarriageway rejects median side between parallel divided avenues', () => {
  const northbound = { roadClass: 'primary', isBridge: false, points: [{ x: 0, z: 0 }, { x: 100, z: 0 }] };
  const southbound = { roadClass: 'primary', isBridge: false, points: [{ x: 0, z: 10 }, { x: 100, z: 10 }] };
  const roads = [northbound, southbound];
  // Northbound inner median side (+6.8m toward southbound) overlaps southbound carriageway -> true (rejected)
  assert.equal(isPointOnAnyOtherCarriageway(50, 6.8, northbound, roads), true);
  // Northbound outer footpath (-6.8m away from southbound) -> false (allowed)
  assert.equal(isPointOnAnyOtherCarriageway(50, -6.8, northbound, roads), false);
});

test('computeFootpathBand keeps pedestrians centered on path ways', () => {
  const pathBand = computeFootpathBand('path');
  assert.equal(pathBand.hasRaisedFootpath, false);
  assert.equal(pathBand.centerM, 0);
  assert.ok(computeFootpathOffsetM('path', 0.5) < 1.0);
});

test('evaluateFightExchange alternates attacker strikes and defender recoil/guard', () => {
  let sawPeakA = false;
  let sawPeakB = false;
  let sawRecoil = false;
  let sawGuard = false;
  for (let i = 0; i < 64; i++) {
    const ph = (i / 64) * Math.PI * 4;
    const poseA = evaluateFightExchange(ph, 'fighter_a');
    const poseB = evaluateFightExchange(ph, 'fighter_b');
    if (poseA.isStrikePeak) {
      sawPeakA = true;
      assert.ok(poseA.lungeZ > 0.08, 'attacker should lunge forward on strike peak');
      assert.ok(
        poseB.move === 'recoil' || poseB.move === 'guard' || poseB.move === 'stance',
        `defender should react defensively when A strikes (got ${poseB.move})`,
      );
    }
    if (poseB.isStrikePeak) sawPeakB = true;
    if (poseA.move === 'recoil') sawRecoil = true;
    if (poseA.move === 'guard') sawGuard = true;
  }
  assert.ok(sawPeakA && sawPeakB, 'both fighters must land strike peaks in alternating turns');
  assert.ok(sawRecoil && sawGuard, 'fighters must show recoil and guard reactions');
});

test('evaluateBystanderResponse gathers watchers, films on phones, and scatters for fast vehicles', () => {
  assert.equal(evaluateBystanderResponse(4, 25, 0, 0.1), 'film_phone');
  assert.equal(evaluateBystanderResponse(7, 25, 0, 0.8), 'crowd_watch');
  assert.equal(evaluateBystanderResponse(5, 6, 8, 0.5), 'scatter');
  assert.equal(evaluateBystanderResponse(18, 25, 0, 0.2), 'ignore');
});

test('pickIdleHumanAction returns varied human routines and honors crossing guard', () => {
  assert.equal(pickIdleHumanAction(0.05, true, true).action, 'pause_look');
  assert.equal(pickIdleHumanAction(0.25, true, true).action, 'phone_call');
  assert.equal(pickIdleHumanAction(0.45, true, true).action, 'chat_companion');
  assert.equal(pickIdleHumanAction(0.65, true, true).action, 'browse_stall');
  assert.equal(pickIdleHumanAction(0.78, true, true).action, 'cross_street');
  assert.equal(pickIdleHumanAction(0.78, false, true).action, 'walk');
});

test('shouldBreakUpFight breaks fights on close fast car or nearby horn', () => {
  assert.equal(shouldBreakUpFight(12, 0, true), true);
  assert.equal(shouldBreakUpFight(25, 0, true), false);
  assert.equal(shouldBreakUpFight(5.5, 6.0, false), true);
  assert.equal(shouldBreakUpFight(14, 1.5, false), false);
});

test('computeFootpathWorldPos keeps exact same footpath side regardless of travel direction', () => {
  const posA = computeFootpathWorldPos(0, 0, 100, 0, 0.4, 1, 6.5);
  const posB = computeFootpathWorldPos(0, 0, 100, 0, 0.4, 1, 6.5);
  assert.equal(posA.x, 40);
  assert.equal(posA.z, 6.5);
  assert.deepEqual(posA, posB);

  const oppSide = computeFootpathWorldPos(0, 0, 100, 0, 0.4, -1, 6.5);
  assert.equal(oppSide.x, 40);
  assert.equal(oppSide.z, -6.5);
  assert.equal(Math.hypot(posA.x - oppSide.x, posA.z - oppSide.z), 13);
});

test('pickHornReaction covers step aside, wave back, glare talk, and hurry step', () => {
  assert.equal(pickHornReaction(0.1).kind, 'step_aside');
  assert.equal(pickHornReaction(0.1).shouldTurnToPlayer, true);
  assert.equal(pickHornReaction(0.45).kind, 'wave_back');
  assert.equal(pickHornReaction(0.7).kind, 'glare_talk');
  assert.equal(pickHornReaction(0.95).kind, 'hurry_step');
  assert.equal(pickHornReaction(0.95).shouldTurnToPlayer, false);
});
