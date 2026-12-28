import test from 'node:test';
import assert from 'node:assert/strict';
import type { GeoRoad } from '../map/MapDataProvider';
import {
  buildRoadGraph,
  computeTurnGuidance,
  findRoadRoute,
  formatEta,
} from './navigationLogic';

function makeRoad(id: string, roadClass: GeoRoad['roadClass'], pts: Array<[number, number]>): GeoRoad {
  return {
    id,
    roadClass,
    points: pts.map(([x, z]) => ({ x, z })),
    isBridge: false,
    isTunnel: false,
  };
}

test('buildRoadGraph and findRoadRoute route cleanly around an L-shaped road junction', () => {
  const roads: GeoRoad[] = [
    makeRoad('r1', 'primary', [
      [0, 0],
      [0, 100],
      [0, 200],
    ]),
    makeRoad('r2', 'secondary', [
      [0, 200],
      [100, 200],
      [200, 200],
    ]),
  ];
  const graph = buildRoadGraph(roads);
  const route = findRoadRoute(graph, 2, 4, 198, 202, 'Horniman Circle');
  assert.equal(route.isHybridOffTile, false);
  assert.ok(route.totalDistanceM >= 380 && route.totalDistanceM <= 420);
  assert.ok(route.points.length >= 4);

  const guidance = computeTurnGuidance(route, 0, 140, 10);
  assert.equal(guidance.arrived, false);
  assert.equal(guidance.maneuver, 'left');
  assert.equal(guidance.nextRoadName, 'Avenue');
  assert.ok(guidance.distanceToTurnM >= 55 && guidance.distanceToTurnM <= 65);
  assert.equal(formatEta(guidance.etaSec), '25 sec');
});

test('findRoadRoute falls back to hybrid route when destination is outside loaded tiles', () => {
  const roads: GeoRoad[] = [
    makeRoad('r1', 'primary', [
      [0, 0],
      [0, 100],
    ]),
  ];
  const graph = buildRoadGraph(roads);
  const route = findRoadRoute(graph, 0, 0, 0, 1500, 'Bandra');
  assert.equal(route.isHybridOffTile, true);
  assert.ok(route.totalDistanceM >= 1490);
  assert.equal(route.points[route.points.length - 1].x, 0);
  assert.equal(route.points[route.points.length - 1].z, 1500);
});

test('computeTurnGuidance detects arrival within 26m', () => {
  const route = {
    points: [
      { x: 0, z: 0 },
      { x: 0, z: 50 },
    ],
    totalDistanceM: 50,
    isHybridOffTile: false,
    destX: 0,
    destZ: 50,
    destLabel: 'Gateway of India',
  };
  const guidance = computeTurnGuidance(route, 0, 35, 10);
  assert.equal(guidance.arrived, true);
  assert.equal(guidance.maneuver, 'arrive');
  assert.equal(formatEta(0), 'Now');
});
