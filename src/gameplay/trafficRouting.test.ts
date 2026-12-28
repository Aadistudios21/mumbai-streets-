import assert from 'node:assert/strict';
import test from 'node:test';
import type { GeoRoad } from '../map/MapDataProvider';
import {
  computeRoadLengthM,
  evaluateStuckDecision,
  findNextTrafficRoad,
  isClearForSpawn,
  isDrivableTrafficRoad,
  pushRecentRoadId,
} from './trafficRouting';

function makeRoad(
  id: string,
  roadClass: string,
  points: Array<[number, number]>,
  isBridge = false,
): GeoRoad {
  return {
    id,
    roadClass,
    points: points.map(([x, z]) => ({ x, z })),
    isBridge,
    isTunnel: false,
  };
}

test('computeRoadLengthM and isDrivableTrafficRoad filter out short median-cut stubs', () => {
  const stub = makeRoad('stub_cut', 'primary', [
    [0, 0],
    [14, 0],
  ]);
  const main = makeRoad('marine_drive', 'primary', [
    [0, 0],
    [0, 120],
    [0, 260],
  ]);
  const rail = makeRoad('wr_track', 'rail', [
    [0, 0],
    [0, 300],
  ]);

  assert.equal(computeRoadLengthM(stub), 14);
  assert.equal(computeRoadLengthM(main), 260);
  assert.equal(isDrivableTrafficRoad(stub), false);
  assert.equal(isDrivableTrafficRoad(rail), false);
  assert.equal(isDrivableTrafficRoad(main), true);
  assert.equal(isDrivableTrafficRoad(main, 300), false);
});

test('findNextTrafficRoad avoids short perpendicular cuts, recent road loops, and hairpin reversals', () => {
  const roadA = makeRoad('a', 'primary', [
    [0, 0],
    [0, 120],
  ]);
  // Short perpendicular median cut right at the end of A (the exact screenshot bug)
  const stubCross = makeRoad('stub', 'primary', [
    [0, 121],
    [12, 121],
  ]);
  // Long road going straight back (U-turn reversal)
  const reverseParallel = makeRoad('rev', 'primary', [
    [2, 120],
    [2, 0],
  ]);
  // Recently visited road
  const visited = makeRoad('prev', 'primary', [
    [1, 122],
    [1, 240],
  ]);
  // Valid forward continuation
  const roadB = makeRoad('b', 'primary', [
    [1, 123],
    [1, 280],
  ]);

  const next = findNextTrafficRoad(
    roadA,
    0,
    120,
    0,
    1,
    [roadA, stubCross, reverseParallel, visited, roadB],
    ['prev'],
  );

  assert.ok(next, 'should pick a valid forward road');
  assert.equal(next.road.id, 'b');
  assert.equal(next.dir, 1);

  // If roadB is also in recent history, return null rather than looping back!
  const deadEnd = findNextTrafficRoad(
    roadA,
    0,
    120,
    0,
    1,
    [roadA, stubCross, reverseParallel, visited, roadB],
    ['prev', 'b'],
  );
  assert.equal(deadEnd, null);
});

test('findNextTrafficRoad smoothly bridges wider 12m junctions across real OSM segments', () => {
  const roadA = makeRoad('a', 'primary', [
    [0, 0],
    [0, 100],
  ]);
  const roadB = makeRoad('b', 'primary', [
    [0, 230],
    [0, 112],
  ]);

  const next = findNextTrafficRoad(roadA, 0, 100, 0, 1, [roadA, roadB], []);
  assert.ok(next);
  assert.equal(next.road.id, 'b');
  assert.equal(next.dir, -1);
  assert.equal(next.segIdx, 0);
  assert.equal(next.t, 0.98);
});

test('pushRecentRoadId bounds cycle history and moves revisited entries to the end', () => {
  let hist: string[] = [];
  for (const id of ['r1', 'r2', 'r3', 'r4', 'r5', 'r6']) {
    hist = pushRecentRoadId(hist, id, 4);
  }
  assert.deepEqual(hist, ['r3', 'r4', 'r5', 'r6']);

  hist = pushRecentRoadId(hist, 'r4', 4);
  assert.deepEqual(hist, ['r3', 'r5', 'r6', 'r4']);
});

test('isClearForSpawn and evaluateStuckDecision prevent stacking and eternal jams', () => {
  assert.equal(isClearForSpawn(10, 10, [{ x: 15, z: 12 }], 18), false);
  assert.equal(isClearForSpawn(10, 10, [{ x: 40, z: 10 }], 18), true);

  assert.equal(evaluateStuckDecision(6, true, false), 'ok');
  assert.equal(evaluateStuckDecision(6, false, true), 'ok');
  assert.equal(evaluateStuckDecision(2.5, false, false), 'ok');
  assert.equal(evaluateStuckDecision(4.5, false, false), 'recycle');
});
