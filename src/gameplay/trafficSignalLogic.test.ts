import test from 'node:test';
import assert from 'node:assert/strict';
import type { GeoRoad } from '../map/MapDataProvider';
import {
  canPedestrianCrossSignal,
  computeSignalPhase,
  detectSignalIntersections,
  shouldVehicleStopAtSignal,
} from './trafficSignalLogic';

function makeRoad(id: string, roadClass: GeoRoad['roadClass'], pts: Array<[number, number]>): GeoRoad {
  return {
    id,
    roadClass,
    points: pts.map(([x, z]) => ({ x, z })),
    isBridge: false,
    isTunnel: false,
  };
}

test('computeSignalPhase alternates green/yellow/red safely across axes', () => {
  const p0 = computeSignalPhase(2, 0);
  assert.equal(p0.axisA, 'green');
  assert.equal(p0.axisB, 'red');
  assert.equal(p0.pedestrianWalkA, false);
  assert.equal(p0.pedestrianWalkB, true);

  const pYellow = computeSignalPhase(14, 0);
  assert.equal(pYellow.axisA, 'yellow');
  assert.equal(pYellow.axisB, 'red');
  assert.equal(pYellow.pedestrianWalkB, false);

  const pB = computeSignalPhase(20, 0);
  assert.equal(pB.axisA, 'red');
  assert.equal(pB.axisB, 'green');
  assert.equal(pB.pedestrianWalkA, true);
  assert.equal(pB.pedestrianWalkB, false);
});

test('detectSignalIntersections finds perpendicular arterial crossing and ignores parallel roads', () => {
  const roads: GeoRoad[] = [
    makeRoad('ew', 'primary', [
      [-100, 0],
      [100, 0],
    ]),
    makeRoad('ns', 'secondary', [
      [0, -100],
      [0, 100],
    ]),
    makeRoad('parallel', 'primary', [
      [-100, 12],
      [100, 12],
    ]),
  ];
  const signals = detectSignalIntersections(roads, 0, 0, 300, 80, 10);
  assert.equal(signals.length, 1);
  assert.ok(Math.abs(signals[0].x) < 1);
  assert.ok(Math.abs(signals[0].z) < 1);
});

test('shouldVehicleStopAtSignal stops vehicles before red light and lets vehicles inside box clear it', () => {
  const sig = {
    id: 's1',
    x: 0,
    z: 0,
    axisAx: 1,
    axisAz: 0,
    axisBx: 0,
    axisBz: 1,
    halfWidthA: 5,
    halfWidthB: 5,
    phaseOffsetSec: 0,
  };
  const redForA = computeSignalPhase(20, 0); // axisA = red, axisB = green
  assert.equal(shouldVehicleStopAtSignal(-18, 0, 1, 0, sig, redForA).stop, true);
  assert.equal(shouldVehicleStopAtSignal(-3, 0, 1, 0, sig, redForA).stop, false); // inside box
  assert.equal(shouldVehicleStopAtSignal(0, -18, 0, 1, sig, redForA).stop, false); // axisB green
});

test('canPedestrianCrossSignal matches traffic red light for safe crossing', () => {
  const sig = {
    id: 's1',
    x: 0,
    z: 0,
    axisAx: 1,
    axisAz: 0,
    axisBx: 0,
    axisBz: 1,
    halfWidthA: 5,
    halfWidthB: 5,
    phaseOffsetSec: 0,
  };
  assert.deepEqual(canPedestrianCrossSignal(4, 10, 1, 0, [sig], 2), {
    hasNearbySignal: true,
    canCross: false,
  });
  assert.deepEqual(canPedestrianCrossSignal(4, 10, 1, 0, [sig], 20), {
    hasNearbySignal: true,
    canCross: true,
  });
});
