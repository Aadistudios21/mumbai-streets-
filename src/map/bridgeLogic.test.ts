import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildLocalBridgeFrames,
  computeRampHeight,
  detectExteriorRailSides,
  isBlockedByGroundRail,
  isParapetEdgeBlockedByOtherBridge,
  isPointOnOtherBridgeDeckAtHeight,
  MUMBAI_BRIDGES,
  sampleBridgeDeckElevation,
} from './bridgeLogic.ts';

test('computeRampHeight produces smooth ascent, flat elevated deck, and descent', () => {
  const total = 200;
  const deckH = 7.6;
  const ramp = 50;

  assert.equal(computeRampHeight(0, total, deckH, ramp), 0);
  assert.equal(computeRampHeight(total, total, deckH, ramp), 0);
  assert.ok(Math.abs(computeRampHeight(25, total, deckH, ramp) - deckH * 0.5) < 0.01);
  assert.equal(computeRampHeight(100, total, deckH, ramp), deckH);
  assert.ok(Math.abs(computeRampHeight(175, total, deckH, ramp) - deckH * 0.5) < 0.01);
  assert.ok(computeRampHeight(10, total, deckH, ramp) < computeRampHeight(30, total, deckH, ramp));
});

test('all real Mumbai ROBs clear 25kV OHE catenary height (6.08m)', () => {
  const robs = MUMBAI_BRIDGES.filter((b) => b.kind === 'rob');
  assert.ok(robs.length >= 4, 'Expected at least 4 Mumbai railway overbridges');
  for (const rob of robs) {
    assert.ok(
      rob.deckHeightM >= 7.2,
      `${rob.name} deck height ${rob.deckHeightM}m must clear OHE catenary`,
    );
  }
});

test('isBlockedByGroundRail blocks ground cars on tracks but allows bridges and crossings', () => {
  const rails = [{ ax: 0, az: -100, bx: 0, bz: 100, halfBlockM: 4.5 }];
  const crossings = [{ x: 0, z: 40, radiusM: 12 }];
  const frames = buildLocalBridgeFrames([
    {
      id: 'test_rob',
      name: 'Test ROB',
      kind: 'rob',
      centerLat: 18.9322,
      centerLon: 72.8325,
      headingDeg: 90,
      lengthM: 120,
      deckHeightM: 7.5,
      widthM: 12,
      rampLenM: 30,
    },
  ]);

  // Ground vehicle trying to drive onto rail track away from bridge/crossing -> BLOCKED
  assert.equal(isBlockedByGroundRail(0, -60, 1.0, 0, rails, crossings, frames), true);
  // Vehicle well clear of tracks -> ALLOWED
  assert.equal(isBlockedByGroundRail(25, -60, 1.0, 0, rails, crossings, frames), false);
  // Vehicle elevated on bridge deck over tracks -> ALLOWED
  const deckSample = sampleBridgeDeckElevation(0, 0, frames);
  assert.equal(deckSample.onBridge, true);
  assert.ok(deckSample.y > 7.0);
  assert.equal(isBlockedByGroundRail(0, 0, 1.0, deckSample.y, rails, crossings, frames), false);
  // Vehicle inside level crossing corridor -> ALLOWED
  assert.equal(isBlockedByGroundRail(0, 40, 1.0, 0, rails, crossings, frames), false);
});

test('detectExteriorRailSides fences only outer perimeter of multi-track rail yards', () => {
  // Three parallel tracks running along Z at x = -5, 0, +5
  const segs = [
    { ax: -5, az: -50, bx: -5, bz: 50 },
    { ax: 0, az: -50, bx: 0, bz: 50 },
    { ax: 5, az: -50, bx: 5, bz: 50 },
  ];

  // Center track has neighbors on BOTH sides -> no fences between parallel lines
  const mid = detectExteriorRailSides(0, -50, 0, 50, segs);
  assert.equal(mid.fenceLeft, false);
  assert.equal(mid.fenceRight, false);

  // Outer tracks have one open side and one neighbor side
  const west = detectExteriorRailSides(-5, -50, -5, 50, segs);
  const east = detectExteriorRailSides(5, -50, 5, 50, segs);
  assert.equal(west.fenceLeft !== west.fenceRight, true);
  assert.equal(east.fenceLeft !== east.fenceRight, true);
});

import { buildOsmBridgeProfile, sampleOsmBridgeElevation } from './bridgeLogic.ts';

test('buildOsmBridgeProfile & sampleOsmBridgeElevation handle real curved OSM bridges accurately', () => {
  const pts = [
    { x: -100, z: 0 },
    { x: -50, z: 0 },
    { x: 0, z: 2 },
    { x: 50, z: 0 },
    { x: 100, z: 0 },
  ];
  const prof = buildOsmBridgeProfile(pts, 12, 0.28);
  assert.ok(prof !== null);
  const mid = sampleOsmBridgeElevation(0, 2, [prof]);
  assert.equal(mid.onBridge, true);
  assert.ok(mid.y >= 7.5, 'Long OSM ROB deck must clear 25kV OHE wires');

  const far = sampleOsmBridgeElevation(0, 40, [prof]);
  assert.equal(far.onBridge, false);
  assert.equal(far.y, 0);
});

import {
  computeDeckPitchRad,
  computeBridgeEndpointConnectivity,
  isBlockedByBridgeStructure,
  isBlockedByProps,
} from './bridgeLogic.ts';

test('isBlockedByBridgeStructure blocks piers, hollow ramp side entry, and sideways parapet exits while allowing normal driving', () => {
  const pts = [
    { x: -100, z: 0 },
    { x: -75, z: 0 },
    { x: -50, z: 0 },
    { x: -20, z: 0 },
    { x: 0, z: 0 },
    { x: 20, z: 0 },
    { x: 50, z: 0 },
    { x: 75, z: 0 },
    { x: 100, z: 0 },
  ];
  const prof = buildOsmBridgeProfile(pts, 12, 0.28);
  assert.ok(prof !== null);
  assert.ok(prof.piers.length >= 2, 'Expected concrete support piers under elevated viaduct');

  // 1. Ground vehicle hits pier at ground level, elevated vehicle passes right over it
  const p0 = prof.piers[0];
  assert.equal(isBlockedByBridgeStructure(p0.x, p0.z, p0.x + 5, p0.z, 1.0, 0, [prof]), true);
  assert.equal(isBlockedByBridgeStructure(p0.x, p0.z, p0.x + 5, p0.z, 1.0, 7.6, [prof]), false);

  // 2. Ground vehicle trying to enter sideways under low solid approach ramp (x = -82, deck ~ 3.2m) -> BLOCKED
  const rampSample = sampleOsmBridgeElevation(-82, 0, [prof]);
  assert.ok(rampSample.y > 1.5 && rampSample.y < 4.4);
  assert.equal(isBlockedByBridgeStructure(-82, 5.2, -82, 11.0, 1.0, 0, [prof]), true);

  // 3. Vehicle smoothly climbing onto ramp from mouth (x = -95 -> -90) -> ALLOWED
  assert.equal(isBlockedByBridgeStructure(-90, 0, -95, 0, 1.0, 0.4, [prof]), false);

  // 4. Ground vehicle driving freely underneath high viaduct span (between piers) -> ALLOWED
  assert.ok(prof.piers.length >= 2);
  const underX = (prof.piers[0].x + prof.piers[1].x) * 0.5;
  assert.equal(isBlockedByBridgeStructure(underX, 0, underX, 12, 1.0, 0, [prof]), false);

  // 5. Elevated vehicle trying to drive sideways off deck parapet -> BLOCKED
  const deckY = sampleOsmBridgeElevation(0, 0, [prof]).y;
  assert.equal(isBlockedByBridgeStructure(0, 6.2, 0, 3.0, 1.0, deckY, [prof]), true);
  // Staying within parapet lanes -> ALLOWED
  assert.equal(isBlockedByBridgeStructure(0, 3.2, 0, 2.0, 1.0, deckY, [prof]), false);
});

test('computeDeckPitchRad yields positive pitch uphill and negative pitch downhill', () => {
  const pts = [
    { x: -100, z: 0 },
    { x: -60, z: 0 },
    { x: 0, z: 0 },
    { x: 60, z: 0 },
    { x: 100, z: 0 },
  ];
  const prof = buildOsmBridgeProfile(pts, 12, 0.28);
  assert.ok(prof !== null);
  const upSample = sampleOsmBridgeElevation(-80, 0, [prof]);
  const pitchUp = computeDeckPitchRad(upSample, 1, 0);
  const pitchDown = computeDeckPitchRad(upSample, -1, 0);
  assert.ok(pitchUp > 0.05, 'Climbing ramp should pitch nose upward');
  assert.ok(pitchDown < -0.05, 'Descending ramp should pitch nose downward');
});

test('isBlockedByProps enforces solid tree trunk and street prop radii', () => {
  const props = [
    { x: 10, z: 10, radiusM: 0.65 },
    { x: 25, z: -5, radiusM: 1.5 },
  ];
  assert.equal(isBlockedByProps(10.8, 10, 0.5, props), true);
  assert.equal(isBlockedByProps(12.0, 10, 0.5, props), false);
  assert.equal(isBlockedByProps(25, -3.1, 0.5, props), true);
});

test('buildOsmBridgeProfile raises short or mid-segment rail-crossing bridges to clear 6.45m OHE portals', () => {
  const railSegs = [{ ax: -10, az: -60, bx: -10, bz: 60 }];
  // Short 40m 2-point bridge spanning track -> must subdivide & rise >= 8.2m above yBase
  const shortPts = [
    { x: -30, z: 0 },
    { x: 10, z: 0 },
  ];
  const shortProf = buildOsmBridgeProfile(shortPts, 10, 0.28, railSegs);
  assert.ok(shortProf !== null);
  assert.ok(shortProf.points.length > 2, 'Sparse bridge must be subdivided into smooth ramp segments');
  const shortMaxY = Math.max(...shortProf.yProfile);
  assert.ok(shortMaxY >= 8.2, `Short ROB maxY ${shortMaxY}m must clear OHE gantry beam`);

  // Long single-segment bridge where rail crosses at ~25% along span (far from endpoints & midpoint)
  const longPts = [
    { x: -40, z: 0 },
    { x: 80, z: 0 },
  ];
  const longProf = buildOsmBridgeProfile(longPts, 10, 0.28, railSegs);
  assert.ok(longProf !== null);
  assert.ok(longProf.points.length >= 10, 'Long bridge must subdivide into smooth elevated profile');
  const overRail = sampleOsmBridgeElevation(-10, 0, [longProf]);
  assert.ok(overRail.onBridge);
  assert.ok(overRail.y >= 6.8, `Deck height over rail ${overRail.y}m must clear 6.45m OHE beam`);
});

test('detectExteriorRailSides suppresses interior fences across wide 4-track yards', () => {
  const yard = [
    { ax: -18, az: -80, bx: -18, bz: 80 },
    { ax: -6, az: -80, bx: -6, bz: 80 },
    { ax: 6, az: -80, bx: 6, bz: 80 },
    { ax: 18, az: -80, bx: 18, bz: 80 },
  ];
  const innerL = detectExteriorRailSides(-6, -80, -6, 80, yard);
  const innerR = detectExteriorRailSides(6, -80, 6, 80, yard);
  assert.equal(innerL.fenceLeft, false);
  assert.equal(innerL.fenceRight, false);
  assert.equal(innerR.fenceLeft, false);
  assert.equal(innerR.fenceRight, false);

  const outerW = detectExteriorRailSides(-18, -80, -18, 80, yard);
  const outerE = detectExteriorRailSides(18, -80, 18, 80, yard);
  assert.equal(outerW.fenceLeft !== outerW.fenceRight, true);
  assert.equal(outerE.fenceLeft !== outerE.fenceRight, true);
});

import { resolveSurfaceElevation } from './bridgeLogic.ts';

test('resolveSurfaceElevation keeps ground entities underneath elevated bridges while attaching on ramps and decks', () => {
  const highBridge = {
    y: 8.2,
    slopeRad: 0,
    gradX: 0,
    gradZ: 0,
    onBridge: true,
    bridgeId: 'osm_bridge',
  };
  const underWalk = resolveSurfaceElevation(0, highBridge, 0);
  assert.equal(underWalk.onDeck, false);
  assert.equal(underWalk.y, 0);

  const underDrive = resolveSurfaceElevation(0.14, highBridge, 0.14);
  assert.equal(underDrive.onDeck, false);
  assert.equal(underDrive.y, 0);

  const rampMouth = {
    y: 0.9,
    slopeRad: 0.12,
    gradX: 0.12,
    gradZ: 0,
    onBridge: true,
    bridgeId: 'osm_bridge',
  };
  const onRamp = resolveSurfaceElevation(0, rampMouth, 0.14);
  assert.equal(onRamp.onDeck, true);
  assert.ok(Math.abs(onRamp.y - 1.04) < 0.001);

  const onDeck = resolveSurfaceElevation(8.1, highBridge, 0.14);
  assert.equal(onDeck.onDeck, true);
  assert.ok(Math.abs(onDeck.y - 8.34) < 0.001);

  const midJumpUnder = resolveSurfaceElevation(1.2, highBridge, 0);
  assert.equal(midJumpUnder.onDeck, false);
  assert.equal(midJumpUnder.y, 0);
});

import { getOsmBridgeYBase, isGantryPlacementClear } from './bridgeLogic.ts';

test('getOsmBridgeYBase aligns ramp mouth seamlessly with ground road yOffset', () => {
  assert.ok(Math.abs(getOsmBridgeYBase(0.12) - 0.16) < 0.001);
  assert.ok(Math.abs(getOsmBridgeYBase(0.14) - 0.18) < 0.001);
  assert.ok(getOsmBridgeYBase(0.06) >= 0.12);
});

test('buildOsmBridgeProfile skips support piers inside active ground roads beneath viaducts', () => {
  const pts = [
    { x: -120, z: 0 },
    { x: -80, z: 0 },
    { x: -40, z: 0 },
    { x: 0, z: 0 },
    { x: 40, z: 0 },
    { x: 80, z: 0 },
    { x: 120, z: 0 },
  ];
  const crossRoads = [{ ax: 0, az: -80, bx: 0, bz: 80, halfW: 7.0 }];
  const prof = buildOsmBridgeProfile(pts, 12, 0.16, [], crossRoads);
  assert.ok(prof !== null);
  for (const pier of prof.piers) {
    assert.ok(
      Math.abs(pier.x) >= 8.0,
      `Pier at x=${pier.x} must stay clear of ground cross road at x=0 (halfW=7m)`,
    );
  }
});

test('buildOsmBridgeProfile avoids vertical cliff ramps on short rail-crossing bridges', () => {
  const railSegs = [{ ax: 0, az: -50, bx: 0, bz: 50 }];
  const shortBridge = [
    { x: -20, z: 0 },
    { x: 20, z: 0 },
  ];
  const prof = buildOsmBridgeProfile(shortBridge, 10, 0.16, railSegs);
  assert.ok(prof !== null);
  let maxSlope = 0;
  for (let i = 0; i < prof.points.length - 1; i++) {
    const segL = Math.hypot(
      prof.points[i + 1].x - prof.points[i].x,
      prof.points[i + 1].z - prof.points[i].z,
    );
    if (segL > 0.5) {
      maxSlope = Math.max(maxSlope, Math.abs(prof.yProfile[i + 1] - prof.yProfile[i]) / segL);
    }
  }
  assert.ok(maxSlope < 1.05, `Expected smooth ramp grade, got dy/dx=${maxSlope.toFixed(2)}`);
  assert.ok(Math.max(...prof.yProfile) >= 8.2);
});

test('sampleOsmBridgeElevation keeps vehicles on lower deck beneath overlapping upper viaduct', () => {
  const lower = buildOsmBridgeProfile(
    [
      { x: -50, z: 0 },
      { x: 0, z: 0 },
      { x: 50, z: 0 },
    ],
    10,
    0.16,
  );
  const upper = buildOsmBridgeProfile(
    [
      { x: 0, z: -120 },
      { x: 0, z: 0 },
      { x: 0, z: 120 },
    ],
    12,
    0.16,
  );
  assert.ok(lower && upper);
  // Force lower viaduct to clear at ~4.8m while upper flies over at ~8.36m
  const lowerModified = { ...lower, yProfile: lower.yProfile.map(() => 4.8) };
  const stayLow = sampleOsmBridgeElevation(0, 0, [lowerModified, upper], 0.85, 4.9);
  const stayHigh = sampleOsmBridgeElevation(0, 0, [lowerModified, upper], 0.85, 8.3);
  assert.ok(Math.abs(stayLow.y - 4.8) < 0.05, `Expected lower deck 4.8m, got ${stayLow.y}`);
  assert.ok(Math.abs(stayHigh.y - 8.36) < 0.2, `Expected upper deck ~8.36m, got ${stayHigh.y}`);
});

test('isGantryPlacementClear rejects posts landing inside parallel divided carriageways or cross streets', () => {
  // Parent road runs along Z at x = 0; divided opposite carriageway runs parallel at x = 9.0 (halfW=6.5)
  const divided = [{ ax: 9.0, az: -100, bx: 9.0, bz: 100, halfW: 6.5, roadIdx: 1 }];
  assert.equal(
    isGantryPlacementClear(0, 0, 0, 1, 15.3, 0, divided, [], []),
    false,
    'Gantry right footing at x=+7.65 must NOT land inside parallel carriageway at x=9±6.5',
  );

  // Open straight highway with distant parallel road -> ALLOWED
  const clearRoad = [{ ax: 24, az: -100, bx: 24, bz: 100, halfW: 6.0, roadIdx: 1 }];
  assert.equal(isGantryPlacementClear(0, 0, 0, 1, 15.3, 0, clearRoad, [], []), true);

  // Intersecting cross street right at gantry midpoint -> REJECTED
  const cross = [{ ax: -50, az: 0, bx: 50, bz: 0, halfW: 5.0, roadIdx: 2 }];
  assert.equal(isGantryPlacementClear(0, 0, 0, 1, 15.3, 0, cross, [], []), false);
});

test('buildOsmBridgeProfile generates grounded straddle portal bents when viaduct runs along a ground road', () => {
  const flyover = [
    { x: -120, z: 0 },
    { x: -60, z: 0 },
    { x: 0, z: 0 },
    { x: 60, z: 0 },
    { x: 120, z: 0 },
  ];
  // Ground road directly underneath the entire flyover corridor
  const underRoad = [{ ax: -140, az: 0, bx: 140, bz: 0, halfW: 6.0 }];
  const prof = buildOsmBridgeProfile(flyover, 12, 0.16, [], underRoad);
  assert.ok(prof !== null);
  assert.equal(prof.piers.length, 0, 'No center pier should stand inside the underlying ground road');
  assert.ok(
    prof.portalBents.length >= 4,
    `Expected grounded straddle portal bents along viaduct over road, got ${prof.portalBents.length}`,
  );
  // Portal bent leg must be solid at ground level and clear overhead
  const bent = prof.portalBents[0];
  assert.equal(isBlockedByBridgeStructure(bent.leftX, bent.leftZ, bent.leftX + 5, bent.leftZ, 0.6, 0, [prof]), true);
  assert.equal(isBlockedByBridgeStructure(bent.leftX, bent.leftZ, bent.leftX + 5, bent.leftZ, 0.6, bent.topY + 1, [prof]), false);
});

test('computeBridgeEndpointConnectivity stitches split bridges and tile-border cuts with no mid-bridge ramp dip', () => {
  const roads = [
    {
      roadClass: 'trunk',
      isBridge: true,
      points: [
        { x: -120, z: 0 },
        { x: -60, z: 0 },
        { x: 0, z: 0 },
      ],
    },
    {
      roadClass: 'trunk',
      isBridge: true,
      points: [
        { x: 0, z: 0 },
        { x: 60, z: 0 },
        { x: 120, z: 0 },
      ],
    },
  ];
  const conn = computeBridgeEndpointConnectivity(roads);
  const pA = buildOsmBridgeProfile(roads[0].points, 12, 0.16, [], [], conn.get(0));
  const pB = buildOsmBridgeProfile(roads[1].points, 12, 0.16, [], [], conn.get(1));
  assert.ok(pA && pB);
  assert.equal(conn.get(0)?.startConnected, false);
  assert.equal(conn.get(0)?.endConnected, true);
  assert.equal(conn.get(1)?.startConnected, true);
  assert.equal(conn.get(1)?.endConnected, false);
  // Both segments meet continuously at full elevated deck height (no mid-bridge dip to ground!)
  assert.ok(pA.yProfile[pA.yProfile.length - 1] > 8.0, 'First segment end must stay elevated at seam');
  assert.ok(pB.yProfile[0] > 8.0, 'Second segment start must stay elevated at seam');
  assert.ok(
    Math.abs(pA.yProfile[pA.yProfile.length - 1] - pB.yProfile[0]) < 0.05,
    'Connected bridge seam must match elevation exactly',
  );

  // Tile-boundary cut stays elevated at tile border
  const tileConn = computeBridgeEndpointConnectivity(
    [
      {
        roadClass: 'trunk',
        isBridge: true,
        points: [
          { x: -100, z: 0 },
          { x: 0, z: 0 },
        ],
      },
    ],
    { minX: -100, maxX: 100, minZ: -100, maxZ: 100 },
  );
  const tileProf = buildOsmBridgeProfile(
    [
      { x: -100, z: 0 },
      { x: 0, z: 0 },
    ],
    12,
    0.16,
    [],
    [],
    tileConn.get(0),
  );
  assert.ok(tileProf && tileProf.yProfile[0] > 8.0 && tileProf.yProfile[tileProf.yProfile.length - 1] < 0.5);
});

test('bridge piers and portal legs never sit inside ground roads and exact wall distances block pass-through', () => {
  const flyover = [
    { x: -120, z: 0 },
    { x: -60, z: 0 },
    { x: 0, z: 0 },
    { x: 60, z: 0 },
    { x: 120, z: 0 },
  ];
  const groundRoads = [
    { ax: -140, az: 0, bx: 140, bz: 0, halfW: 5.5 },
    { ax: 0, az: -60, bx: 0, bz: 60, halfW: 6.0 },
  ];
  const prof = buildOsmBridgeProfile(flyover, 12, 0.16, [], groundRoads);
  assert.ok(prof !== null);
  assert.equal(prof.piers.length, 0);
  for (const bent of prof.portalBents) {
    const legR = bent.legRadiusM ?? 0.94;
    for (const gr of groundRoads) {
      const minClear = gr.halfW + legR;
      const dL = Math.hypot(
        bent.leftX - Math.max(gr.ax, Math.min(gr.bx, bent.leftX)),
        bent.leftZ - Math.max(gr.az, Math.min(gr.bz, bent.leftZ)),
      );
      const dR = Math.hypot(
        bent.rightX - Math.max(gr.ax, Math.min(gr.bx, bent.rightX)),
        bent.rightZ - Math.max(gr.az, Math.min(gr.bz, bent.rightZ)),
      );
      assert.ok(dL >= minClear, `Left portal leg (${dL.toFixed(2)}m) too close to road (need >= ${minClear})`);
      assert.ok(dR >= minClear, `Right portal leg (${dR.toFixed(2)}m) too close to road (need >= ${minClear})`);
    }
  }

  // Exact collision boundaries on standalone bridge
  const solo = buildOsmBridgeProfile(flyover, 12, 0.16);
  assert.ok(solo && solo.piers.length >= 2);
  const pier = solo.piers[Math.floor(solo.piers.length / 2)];
  // Just inside pier exact radius (1.05 + 0.9 = 1.95) -> BLOCKED; outside -> ALLOWED
  assert.equal(isBlockedByBridgeStructure(pier.x + 1.85, pier.z, pier.x + 4, pier.z, 0.9, 0, [solo]), true);
  assert.equal(isBlockedByBridgeStructure(pier.x + 2.05, pier.z, pier.x + 4, pier.z, 0.9, 0, [solo]), false);

  // Low ramp side wall (deck ~0.8m) must be sealed against lateral entry
  const lowSample = sampleOsmBridgeElevation(-108, 0, [solo]);
  assert.ok(lowSample.y >= 0.45 && lowSample.y < 2.0);
  assert.equal(isBlockedByBridgeStructure(-108, 7.0, -108, 12.0, 0.9, 0, [solo]), true);

  // Exact parapet inner face (hw 6.0 - 0.14 - 0.95 = 4.91) -> grazing past 4.91 blocked
  const deckY = sampleOsmBridgeElevation(0, 0, [solo]).y;
  assert.equal(isBlockedByBridgeStructure(0, 5.1, 0, 3.0, 0.95, deckY, [solo]), true);
  assert.equal(isBlockedByBridgeStructure(0, 4.7, 0, 3.0, 0.95, deckY, [solo]), false);
});

test('wide twin-avenue flyovers always receive grounded portal bents and retain deck lock at speed', () => {
  const flyover = [
    { x: -120, z: 0 },
    { x: -60, z: 0 },
    { x: 0, z: 0 },
    { x: 60, z: 0 },
    { x: 120, z: 0 },
  ];
  // Two wide parallel ground carriageways (like Marine Drive under Princess Street Flyover)
  const twinAvenue = [
    { ax: -140, az: -9, bx: 140, bz: -9, halfW: 6.5 },
    { ax: -140, az: 9, bx: 140, bz: 9, halfW: 6.5 },
  ];
  const prof = buildOsmBridgeProfile(flyover, 12, 0.16, [], twinAvenue);
  assert.ok(prof !== null);
  assert.ok(
    prof.piers.length + prof.portalBents.length >= 2,
    'Wide twin-avenue flyover must always have grounded piers or portal bents',
  );

  // High-speed car slightly lagging below deck height stays locked ON TOP of the bridge
  const highSample = sampleOsmBridgeElevation(0, 0, [prof]);
  const locked = resolveSurfaceElevation(highSample.y - 2.4, highSample, 0.14);
  assert.equal(locked.onDeck, true);
  assert.ok(locked.y > highSample.y);
});

test('computeBridgeEndpointConnectivity does not stitch perpendicular or offset slip ramps into viaducts', () => {
  const roads = [
    // Elevated east-west main viaduct
    {
      roadClass: 'trunk',
      isBridge: true,
      points: [
        { x: -120, z: 0 },
        { x: 0, z: 0 },
        { x: 120, z: 0 },
      ],
    },
    // Short perpendicular stub approaching from the south to 2m from centerline (T-bone)
    {
      roadClass: 'secondary_link',
      isBridge: true,
      points: [
        { x: 0, z: 22 },
        { x: 0, z: 2 },
      ],
    },
    // Nearby parallel stub separated by 9m laterally (previously falsely snapped by 14m endSnap!)
    {
      roadClass: 'primary',
      isBridge: true,
      points: [
        { x: -115, z: 9 },
        { x: -135, z: 9 },
      ],
    },
  ];
  const conn = computeBridgeEndpointConnectivity(roads);
  assert.equal(conn.get(1)?.startConnected, false);
  assert.equal(conn.get(1)?.endConnected, false, 'Perpendicular T-bone stub must NOT snap onto viaduct deck');
  assert.equal(conn.get(2)?.startConnected, false, '9m-offset parallel stub must NOT snap onto viaduct end');
});

test('bridge overlap helpers clear interior dividers on parallel/forking/twin decks while preserving exterior & stacked guardrails', () => {
  // Twin parallel viaducts separated by 10m center-to-center (width 12m -> 2m overlap down middle)
  const deckA = buildOsmBridgeProfile(
    [
      { x: -100, z: -5 },
      { x: 0, z: -5 },
      { x: 100, z: -5 },
    ],
    12,
    0.16,
  );
  const deckB = buildOsmBridgeProfile(
    [
      { x: -100, z: 5 },
      { x: 0, z: 5 },
      { x: 100, z: 5 },
    ],
    12,
    0.16,
  );
  assert.ok(deckA && deckB);
  const midY = sampleOsmBridgeElevation(0, -5, [deckA]).y;

  // Interior edge of A facing B (z = -5 + 6.12 = +1.12) overlaps B -> cleared!
  assert.equal(isPointOnOtherBridgeDeckAtHeight(0, 1.12, midY, 0, [deckA, deckB], 0.85, 2.0), true);
  assert.equal(isParapetEdgeBlockedByOtherBridge(0, 1.12, midY, 1, 0, 0, [deckA, deckB], 0.85, 2.0), true);

  // Exterior open edge of A (z = -5 - 6.12 = -11.12) does NOT overlap B -> keeps guardrail!
  assert.equal(isPointOnOtherBridgeDeckAtHeight(0, -11.12, midY, 0, [deckA, deckB], 0.85, 2.0), false);
  assert.equal(isParapetEdgeBlockedByOtherBridge(0, -11.12, midY, 1, 0, 0, [deckA, deckB], 0.85, 2.0), false);

  // Stacked double-decker crossing separated vertically by >= 4.5m -> keeps BOTH guardrails!
  const lowerDeck = { ...deckA, yProfile: deckA.yProfile.map(() => 3.5) };
  assert.equal(isPointOnOtherBridgeDeckAtHeight(0, 1.12, 3.5, 0, [lowerDeck, deckB], 0.85, 2.0), false);
  assert.equal(isParapetEdgeBlockedByOtherBridge(0, 1.12, 3.5, 1, 0, 0, [lowerDeck, deckB], 0.85, 2.0), false);

  // Physics containment: driving straight across from A onto overlapping B at same height -> ALLOWED
  assert.equal(isBlockedByBridgeStructure(0, 1.6, 0, 0.2, 0.9, midY, [deckA, deckB]), false);
  // Driving sideways off A's open exterior parapet -> BLOCKED
  assert.equal(isBlockedByBridgeStructure(0, -11.2, 0, -9.0, 0.9, midY, [deckA, deckB]), true);

  // Collinear end-to-end stitched seam keeps outer parapets unbroken near seam midpoint
  const seamA = buildOsmBridgeProfile(
    [
      { x: -100, z: 0 },
      { x: -50, z: 0 },
      { x: 0, z: 0 },
    ],
    12,
    0.16,
  );
  const seamB = buildOsmBridgeProfile(
    [
      { x: 0, z: 0 },
      { x: 50, z: 0 },
      { x: 100, z: 0 },
    ],
    12,
    0.16,
  );
  assert.ok(seamA && seamB);
  const seamY = sampleOsmBridgeElevation(-2, 0, [seamA]).y;
  assert.equal(
    isParapetEdgeBlockedByOtherBridge(-1.75, 6.12, seamY, 1, 0, 0, [seamA, seamB], 0.85, 2.0),
    false,
    'Straight end-to-end continuation must keep continuous exterior parapet',
  );

  // Y-fork merging ramp approaching main deck at same height clears throat divider
  const main = { ...deckA, points: [{ x: -100, z: 0 }, { x: 0, z: 0 }, { x: 100, z: 0 }], minZ: -6, maxZ: 6, yProfile: [8.0, 8.0, 8.0] };
  const ramp = buildOsmBridgeProfile(
    [
      { x: -30, z: 18 },
      { x: -10, z: 8 },
      { x: 10, z: 2 },
    ],
    8,
    0.16,
  );
  assert.ok(ramp);
  const flatRamp = { ...ramp, yProfile: ramp.yProfile.map(() => 8.0) };
  assert.equal(
    isParapetEdgeBlockedByOtherBridge(0, 5.5, 8.0, 1, 0, 0, [main, flatRamp], 0.85, 2.0),
    true,
    'Y-fork ramp joining main viaduct at same height must remove interior crossing divider',
  );
});

