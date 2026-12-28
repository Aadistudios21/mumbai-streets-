import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COACH_HALF_WIDTH_M,
  computeClampedStationCenterArc,
  computeFobOffsetsZ,
  computePlatformSideLayout,
  computeStationYardDecks,
  EXTRA_TRACK_BAY_WIDTH_M,
  FOB_DECK_Y_M,
  getStationSpec,
  PLATFORM_DECK_HEIGHT_M,
  resolvePlatformPlacementMode,
  TRACK_CENTER_LEFT_M,
  TRACK_CENTER_RIGHT_M,
} from './stationLogic';

test('getStationSpec returns distinct authentic specs for termini, junctions, and suburban stops', () => {
  const csmt = getStationSpec('CSMT Terminus', 'central');
  const churchgate = getStationSpec('Churchgate', 'western');
  const dadarWR = getStationSpec('Dadar (WR)', 'western');
  const dadarCR = getStationSpec('Dadar (CR)', 'central');
  const mumbaiCentral = getStationSpec('Mumbai Central', 'western');
  const bandra = getStationSpec('Bandra', 'western');
  const mahim = getStationSpec('Mahim Junction', 'western');
  const marineLines = getStationSpec('Marine Lines', 'western');

  assert.equal(csmt.kind, 'terminus_heritage');
  assert.equal(csmt.platformCount, 18);
  assert.equal(csmt.hasBufferStops, true);
  assert.equal(csmt.hasVaultedTrainShed, true);
  assert.ok(csmt.platformLengthM >= 145);

  assert.equal(churchgate.kind, 'terminus_art_deco');
  assert.equal(churchgate.platformCount, 4);
  assert.equal(churchgate.yardSideBias, 'posX');
  assert.equal(churchgate.hasBufferStops, true);

  assert.equal(dadarWR.kind, 'major_junction');
  assert.equal(dadarWR.platformCount, 7);
  assert.equal(dadarWR.platformStartNumber, 1);
  assert.equal(dadarCR.platformCount, 7);
  assert.equal(dadarCR.platformStartNumber, 8);
  assert.equal(dadarWR.platformCount + dadarCR.platformCount, 14);

  assert.equal(mumbaiCentral.platformCount, 9);
  assert.equal(bandra.platformCount, 7);
  assert.equal(mahim.platformCount, 6);

  assert.equal(marineLines.kind, 'suburban');
  assert.equal(marineLines.platformCount, 4);
  assert.equal(marineLines.hasBufferStops, false);
  assert.ok(marineLines.platformLengthM >= 96);
});

test('computeStationYardDecks generates exact numbered platform faces with non-overlapping bay tracks', () => {
  const cases: Array<[string, string, number, number, number]> = [
    ['CSMT Terminus', 'central', 18, 1, 18],
    ['Dadar (WR)', 'western', 7, 1, 7],
    ['Dadar (CR)', 'central', 7, 8, 14],
    ['Mumbai Central', 'western', 9, 1, 9],
    ['Bandra', 'western', 7, 1, 7],
    ['Mahim Junction', 'western', 6, 1, 6],
    ['Churchgate', 'western', 4, 1, 4],
    ['Marine Lines', 'western', 4, 1, 4],
    ['Mahalaxmi', 'western', 3, 1, 3],
    ['Prabhadevi', 'western', 2, 1, 2],
  ];

  for (const [name, line, expectedCount, expectedFirst, expectedLast] of cases) {
    const spec = getStationSpec(name, line);
    const yard = computeStationYardDecks(spec);
    const allLabels = yard.decks.flatMap((d) => d.faceLabels);
    assert.equal(allLabels.length, expectedCount, `${name} face count`);
    assert.equal(allLabels[0], `PF ${expectedFirst}`, `${name} first label`);
    assert.equal(allLabels[allLabels.length - 1], `PF ${expectedLast}`, `${name} last label`);

    // Verify strictly left-to-right non-overlapping decks with real bay track clearance
    for (let i = 0; i < yard.decks.length; i++) {
      assert.ok(yard.decks[i].leftEdgeX < yard.decks[i].rightEdgeX);
      if (i > 0) {
        const gap = yard.decks[i].leftEdgeX - yard.decks[i - 1].rightEdgeX;
        assert.ok(
          gap >= EXTRA_TRACK_BAY_WIDTH_M - 0.01,
          `${name} gap between deck ${i - 1} and ${i} is ${gap.toFixed(2)}m`,
        );
      }
    }
  }
});

test('computePlatformSideLayout maintains exact boarding gap and narrows cleanly to island platform in multi-track yards', () => {
  const csmt = getStationSpec('CSMT Terminus', 'central');
  const fullLeft = computePlatformSideLayout(-1, csmt, false);
  const slimLeft = computePlatformSideLayout(-1, csmt, true);
  const fullRight = computePlatformSideLayout(1, csmt, false);

  const leftTrainOuterEdge = TRACK_CENTER_LEFT_M - COACH_HALF_WIDTH_M;
  const rightTrainOuterEdge = TRACK_CENTER_RIGHT_M + COACH_HALF_WIDTH_M;

  // Platform inner edges clear 3.1m wide coaches with exact 0.25m boarding gap
  assert.ok(Math.abs(fullLeft.innerEdgeX - (leftTrainOuterEdge - 0.25)) < 1e-6);
  assert.ok(Math.abs(fullRight.innerEdgeX - (rightTrainOuterEdge + 0.25)) < 1e-6);

  // Island platform keeps the exact same boarding edge but shrinks outer width cleanly
  assert.equal(slimLeft.innerEdgeX, fullLeft.innerEdgeX);
  assert.ok(slimLeft.widthM < fullLeft.widthM);
  assert.equal(slimLeft.isSlimIsland, true);
  assert.ok(PLATFORM_DECK_HEIGHT_M >= 0.84 && PLATFORM_DECK_HEIGHT_M <= 1.0);
  assert.ok(FOB_DECK_Y_M >= 7.0);
});

test('resolvePlatformPlacementMode keeps station platforms off live roads and footpaths', () => {
  assert.equal(
    resolvePlatformPlacementMode({
      hasAdjacentOuterTrack: false,
      fullOuterOverlapsRoad: false,
      slimOuterOverlapsRoad: false,
      innerOverlapsRoad: false,
    }),
    'full',
  );
  assert.equal(
    resolvePlatformPlacementMode({
      hasAdjacentOuterTrack: true,
      fullOuterOverlapsRoad: false,
      slimOuterOverlapsRoad: false,
      innerOverlapsRoad: false,
    }),
    'slim',
  );
  assert.equal(
    resolvePlatformPlacementMode({
      hasAdjacentOuterTrack: false,
      fullOuterOverlapsRoad: true,
      slimOuterOverlapsRoad: false,
      innerOverlapsRoad: false,
    }),
    'slim',
  );
  assert.equal(
    resolvePlatformPlacementMode({
      hasAdjacentOuterTrack: false,
      fullOuterOverlapsRoad: true,
      slimOuterOverlapsRoad: true,
      innerOverlapsRoad: false,
    }),
    'hidden',
  );
  assert.equal(
    resolvePlatformPlacementMode({
      hasAdjacentOuterTrack: true,
      fullOuterOverlapsRoad: true,
      slimOuterOverlapsRoad: true,
      innerOverlapsRoad: true,
    }),
    'hidden',
  );
});

test('computeClampedStationCenterArc fits full terminus platform inside corridor and places dual FOBs for hubs', () => {
  const csmt = getStationSpec('CSMT Terminus', 'central');
  const clampedStart = computeClampedStationCenterArc(0, 10000, csmt.platformLengthM);
  assert.equal(clampedStart, csmt.platformLengthM * 0.5 + 4);

  const clampedEnd = computeClampedStationCenterArc(10000, 10000, csmt.platformLengthM);
  assert.equal(clampedEnd, 10000 - csmt.platformLengthM * 0.5 - 4);

  assert.equal(computeFobOffsetsZ(csmt).length, 1);
  assert.equal(computeFobOffsetsZ(getStationSpec('Dadar (WR)', 'western')).length, 2);
  assert.equal(computeFobOffsetsZ(getStationSpec('Marine Lines', 'western')).length, 1);
});
