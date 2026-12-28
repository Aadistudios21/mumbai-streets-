import * as THREE from 'three';
import {
  computeFobOffsetsZ,
  FOB_DECK_Y_M,
  PLATFORM_DECK_HEIGHT_M,
  type StationSpec,
  type StationYardLayout,
  type YardPlatformDeck,
} from '../map/stationLogic';
import type { StationMaterialLibrary } from './StationBuilder';

export interface ExtraDeckHandle {
  deck: YardPlatformDeck;
  group: THREE.Group;
  leftTrackGroup: THREE.Group | null;
  rightTrackGroup: THREE.Group | null;
  samplePoints: Array<{ x: number; z: number }>;
  visible: boolean;
  setVisible: (v: boolean) => void;
}

const _dummyMat = new THREE.Matrix4();

/**
 * Builds an authentic Indian Railways broad-gauge (1.676m) static bay track with
 * crushed gravel ballast bed, instanced concrete sleepers, twin steel rails, and
 * optional terminus hydraulic buffer stop.
 */
export function buildStaticBayTrackGroup(
  trackCenterX: number,
  lengthM: number,
  hasBufferStop: boolean,
  mats: StationMaterialLibrary,
): THREE.Group {
  const g = new THREE.Group();
  g.position.x = trackCenterX;

  // Ballast bed strip seated cleanly above ground datum
  const ballast = new THREE.Mesh(
    new THREE.BoxGeometry(2.65, 0.14, lengthM + 8),
    mats.ballastMat,
  );
  ballast.position.set(0, 0.07, 0);
  ballast.receiveShadow = true;
  g.add(ballast);

  // Instanced concrete sleepers (1 single draw call per bay track!)
  const spacing = 1.9;
  const count = Math.max(8, Math.floor((lengthM + 4) / spacing));
  const sleeperGeo = new THREE.BoxGeometry(2.2, 0.11, 0.24);
  const sleepers = new THREE.InstancedMesh(sleeperGeo, mats.sleeperMat, count);
  const startZ = -lengthM * 0.5 - 1.5;
  for (let i = 0; i < count; i++) {
    _dummyMat.makeTranslation(0, 0.15, startZ + i * spacing);
    sleepers.setMatrixAt(i, _dummyMat);
  }
  sleepers.instanceMatrix.needsUpdate = true;
  sleepers.computeBoundingSphere();
  g.add(sleepers);

  // Twin broad-gauge steel rails (1.676m gauge)
  const railGeo = new THREE.BoxGeometry(0.11, 0.14, lengthM + 8);
  for (const rx of [-0.838, 0.838]) {
    const rail = new THREE.Mesh(railGeo, mats.railSteelMat);
    rail.position.set(rx, 0.23, 0);
    g.add(rail);
  }

  // Red & white hydraulic buffer stop at south terminus end
  if (hasBufferStop) {
    const zBuf = -lengthM * 0.5 + 1.6;
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.86, 1.1), mats.bufferRedMat);
    base.position.set(0, 0.52, zBuf);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.3, 0.36), mats.bufferWhiteMat);
    beam.position.set(0, 1.04, zBuf + 0.56);
    g.add(base, beam);
  }

  return g;
}

/**
 * Builds an authentic double-sided island platform deck (or outer single-sided deck) for
 * multi-platform Mumbai stations (CSMT 18, Dadar WR 7 / CR 7, Mumbai Central 9, Bandra 7, etc.).
 */
export function buildExtraIslandDeckGroup(
  deck: YardPlatformDeck,
  spec: StationSpec,
  mats: StationMaterialLibrary,
  pillarMat: THREE.MeshStandardMaterial,
  signMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const g = new THREE.Group();
  const h = PLATFORM_DECK_HEIGHT_M;
  const len = deck.lengthM;
  const w = deck.widthM;

  // Main Kota-stone platform slab
  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, len),
    [
      mats.platformSideMat,
      mats.platformSideMat,
      mats.platformDeckMat,
      mats.platformSideMat,
      mats.platformSideMat,
      mats.platformSideMat,
    ],
  );
  slab.position.set(deck.centerX, h * 0.5, 0);
  slab.receiveShadow = true;
  slab.castShadow = true;
  g.add(slab);

  // Flush sloped concrete ramp ends (4.2m) seated on ground
  const rampLen = 4.2;
  for (const endSign of [-1, 1] as const) {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(0, h);
    shape.lineTo(rampLen, 0);
    shape.closePath();
    const wedgeGeo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
    wedgeGeo.translate(0, 0, -w * 0.5);
    wedgeGeo.rotateY(endSign > 0 ? -Math.PI * 0.5 : Math.PI * 0.5);
    const ramp = new THREE.Mesh(wedgeGeo, mats.platformSideMat);
    ramp.position.set(deck.centerX, 0, endSign * (len * 0.5));
    ramp.receiveShadow = true;
    g.add(ramp);
  }

  // White coping + yellow tactile safety lines on EVERY track-facing edge!
  if (deck.hasLeftTrack) {
    const coping = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, len), mats.bufferWhiteMat);
    coping.position.set(deck.leftEdgeX + 0.18, h - 0.04, 0);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.025, len), mats.safetyYellowMat);
    stripe.position.set(deck.leftEdgeX + 0.22, h + 0.013, 0);
    g.add(coping, stripe);
  } else {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.58, len - 2), mats.platformPlinthMat);
    wall.position.set(deck.leftEdgeX + 0.11, h + 0.29, 0);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, len - 2), pillarMat);
    rail.position.set(deck.leftEdgeX + 0.11, h + 0.82, 0);
    g.add(wall, rail);
  }

  if (deck.hasRightTrack) {
    const coping = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, len), mats.bufferWhiteMat);
    coping.position.set(deck.rightEdgeX - 0.18, h - 0.04, 0);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.025, len), mats.safetyYellowMat);
    stripe.position.set(deck.rightEdgeX - 0.22, h + 0.013, 0);
    g.add(coping, stripe);
  } else {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.58, len - 2), mats.platformPlinthMat);
    wall.position.set(deck.rightEdgeX - 0.11, h + 0.29, 0);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, len - 2), pillarMat);
    rail.position.set(deck.rightEdgeX - 0.11, h + 0.82, 0);
    g.add(wall, rail);
  }

  // Partition corrugated steel gable canopy cleanly around FOBs & stair landings
  const canopyLen = Math.min(len - 10, spec.canopyLengthM);
  const fobOffsets = computeFobOffsetsZ(spec);
  const blocked: Array<[number, number]> = fobOffsets
    .map((fz): [number, number] => {
      const stairDir = fz >= 0 ? -1 : 1;
      const a = fz - stairDir * 2.4;
      const b = fz + stairDir * 12.2;
      return [Math.min(a, b), Math.max(a, b)];
    })
    .sort((p, q) => p[0] - q[0]);

  const spans: Array<[number, number]> = [];
  let cursor = -canopyLen * 0.5;
  const canopyEnd = canopyLen * 0.5;
  for (const [b0, b1] of blocked) {
    if (b0 > cursor + 5) spans.push([cursor, Math.min(b0, canopyEnd)]);
    cursor = Math.max(cursor, b1);
  }
  if (canopyEnd > cursor + 5) spans.push([cursor, canopyEnd]);

  const canopyW = w + 0.48;
  const halfSpan = canopyW * 0.5;
  const eavesY = 4.55;
  const ridgeRise = 0.72;
  const slopeLen = Math.hypot(halfSpan, ridgeRise);
  const slopeAng = Math.atan2(ridgeRise, halfSpan);
  const colH = eavesY - h;

  for (const [s0, s1] of spans) {
    const segLen = s1 - s0;
    const segMid = (s0 + s1) * 0.5;

    for (const s of [-1, 1] as const) {
      const slope = new THREE.Mesh(
        new THREE.BoxGeometry(slopeLen + 0.12, 0.08, segLen),
        mats.canopyRoofMat,
      );
      slope.position.set(deck.centerX + s * (halfSpan * 0.5), eavesY + ridgeRise * 0.5, segMid);
      slope.rotation.z = -s * slopeAng;
      slope.receiveShadow = true;
      g.add(slope);
    }

    const ridge = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.12, segLen + 0.1),
      mats.steelDarkMat,
    );
    ridge.position.set(deck.centerX, eavesY + ridgeRise + 0.03, segMid);
    g.add(ridge);

    // Subtle fascia strip along both eaves
    for (const s of [-1, 1] as const) {
      const fascia = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.24, segLen), pillarMat);
      fascia.position.set(deck.centerX + s * (halfSpan - 0.04), eavesY - 0.08, segMid);
      g.add(fascia);
    }

    // Center plumb H-beam columns + tie beam + king-post
    const pCount = Math.max(2, Math.floor(segLen / 18) + 1);
    for (let i = 0; i < pCount; i++) {
      const z = s0 + 1.5 + (i / (pCount - 1)) * Math.max(0.1, segLen - 3.0);
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.2, colH, 0.2), mats.steelDarkMat);
      col.position.set(deck.centerX, h + colH * 0.5, z);
      g.add(col);
      const tie = new THREE.Mesh(new THREE.BoxGeometry(canopyW - 0.2, 0.1, 0.1), mats.steelTrussMat);
      tie.position.set(deck.centerX, eavesY - 0.06, z);
      g.add(tie);
      const kp = new THREE.Mesh(new THREE.BoxGeometry(0.09, ridgeRise, 0.09), mats.steelTrussMat);
      kp.position.set(deck.centerX, eavesY + ridgeRise * 0.5 - 0.03, z);
      g.add(kp);
    }

    // Hanging blue PF N number plaques for EVERY numbered platform face on this deck!
    if (segLen >= 10) {
      const labels = deck.faceLabels;
      if (labels.length === 1) {
        const pfMat = mats.getPlatformNumberMaterial(labels[0]);
        const plaque = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.62, 0.12), pfMat);
        plaque.position.set(deck.centerX, 3.88, segMid);
        g.add(plaque);
      } else {
        for (let f = 0; f < Math.min(2, labels.length); f++) {
          const pfMat = mats.getPlatformNumberMaterial(labels[f]);
          const fx = f === 0 ? deck.leftEdgeX + 0.72 : deck.rightEdgeX - 0.72;
          const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.58, 0.12), pfMat);
          plaque.position.set(fx, 3.88, segMid);
          g.add(plaque);
        }
      }
    }
  }

  // Yellow station nameboard at center span
  const boardZ = 0;
  if (!blocked.some(([b0, b1]) => boardZ >= b0 - 2 && boardZ <= b1 + 2)) {
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.88, 4.6), signMat);
    board.position.set(deck.centerX, 3.56, boardZ);
    g.add(board);
  }

  // Center island benches (clear of both yellow safety stripes and FOB stairs!)
  const benchCount = Math.max(3, Math.floor(len / 32));
  for (let i = 0; i < benchCount; i++) {
    const bz = -len * 0.34 + (i / (benchCount - 1)) * len * 0.68;
    if (blocked.some(([b0, b1]) => bz >= b0 - 2 && bz <= b1 + 2)) continue;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.11, 2.2), pillarMat);
    seat.position.set(deck.centerX, h + 0.42, bz);
    const legA = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.42, 0.14), mats.platformPlinthMat);
    legA.position.set(deck.centerX, h + 0.21, bz - 0.82);
    const legB = legA.clone();
    legB.position.z = bz + 0.82;
    g.add(seat, legA, legB);
  }

  return g;
}

/**
 * Builds a single descending stair + grounded portal pier group mounted on the FOB for one deck X center.
 */
export function buildFobDeckStairGroup(
  deckCenterX: number,
  zPos: number,
  mats: StationMaterialLibrary,
  pillarMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const sg = new THREE.Group();
  const deckD = 3.8;
  const deckY = FOB_DECK_Y_M;
  const dropH = deckY - PLATFORM_DECK_HEIGHT_M;
  const stairLen = 10.4;
  const stairHyp = Math.hypot(dropH, stairLen);
  const stairPitch = Math.atan2(dropH, stairLen);
  const stairDir = zPos >= 0 ? -1 : 1;

  for (const pz of [-1.45, 1.45]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.3, deckY, 0.3), mats.steelDarkMat);
    col.position.set(deckCenterX, deckY * 0.5, pz);
    col.castShadow = true;
    sg.add(col);
  }

  const stairTopZ = stairDir * (deckD * 0.5);
  const stairCenterZ = stairTopZ + stairDir * (stairLen * 0.5);

  const topLanding = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.34, 1.1), mats.fobFloorMat);
  topLanding.position.set(deckCenterX, deckY, stairTopZ + stairDir * 0.15);
  sg.add(topLanding);

  const stair = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.3, stairHyp), mats.fobFloorMat);
  stair.position.set(deckCenterX, PLATFORM_DECK_HEIGHT_M + dropH * 0.5, stairCenterZ);
  stair.rotation.x = stairDir * stairPitch;
  sg.add(stair);

  for (const rx of [-0.78, 0.78]) {
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.92, stairHyp), pillarMat);
    parapet.position.set(
      deckCenterX + rx,
      PLATFORM_DECK_HEIGHT_M + dropH * 0.5 + 0.5,
      stairCenterZ,
    );
    parapet.rotation.x = stairDir * stairPitch;
    sg.add(parapet);
  }

  const midPier = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, dropH * 0.5 + PLATFORM_DECK_HEIGHT_M, 0.24),
    mats.steelDarkMat,
  );
  midPier.position.set(
    deckCenterX,
    (dropH * 0.5 + PLATFORM_DECK_HEIGHT_M) * 0.5,
    stairCenterZ,
  );
  sg.add(midPier);

  const stairRoof = new THREE.Mesh(
    new THREE.BoxGeometry(1.88, 0.08, stairHyp + 0.4),
    mats.canopyRoofMat,
  );
  stairRoof.position.set(
    deckCenterX,
    PLATFORM_DECK_HEIGHT_M + dropH * 0.5 + 2.66,
    stairCenterZ,
  );
  stairRoof.rotation.x = stairDir * stairPitch;
  sg.add(stairRoof);

  const landingZ = stairTopZ + stairDir * stairLen;
  const footPad = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.14, 1.35), mats.platformPlinthMat);
  footPad.position.set(deckCenterX, PLATFORM_DECK_HEIGHT_M + 0.04, landingZ);
  sg.add(footPad);

  return sg;
}

/**
 * Adds extra flanking concourse wings, south cross-apron, and twin extra iron train-shed vaults
 * so multi-platform termini (CSMT 18 platforms, Churchgate 4 platforms) span authentically across
 * their entire platform width.
 */
export function buildMultiPlatformTerminusExtras(
  yard: StationYardLayout,
  spec: StationSpec,
  mats: StationMaterialLibrary,
  pillarMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const g = new THREE.Group();
  const zSouth = -spec.platformLengthM * 0.5;
  const fullSpanW = yard.maxX - yard.minX + 3.0;
  const centerX = (yard.minX + yard.maxX) * 0.5;

  // Wide south concourse cross-passage apron connecting ALL buffer stops to the headhouse
  const apron = new THREE.Mesh(
    new THREE.BoxGeometry(fullSpanW, PLATFORM_DECK_HEIGHT_M, 6.2),
    mats.platformDeckMat,
  );
  apron.position.set(centerX, PLATFORM_DECK_HEIGHT_M * 0.5, zSouth - 3.2);
  apron.receiveShadow = true;
  g.add(apron);

  // CSMT grand Victorian Gothic flanking wings + extra vaulted iron train-shed bays
  if (spec.kind === 'terminus_heritage') {
    const zBack = zSouth - 11.5;
    const wingH = 12.6;
    const wingD = 10.6;
    const heroHalfW = 15.0;

    // Left flanking heritage wing (from yard.minX to -heroHalfW)
    const leftEdge = yard.minX - 1.5;
    if (leftEdge < -heroHalfW - 2) {
      const wL = -heroHalfW - leftEdge;
      const wingL = new THREE.Mesh(
        new THREE.BoxGeometry(wL, wingH, wingD),
        mats.heritageStoneMat,
      );
      wingL.position.set(leftEdge + wL * 0.5, wingH * 0.5, zBack);
      wingL.castShadow = true;
      wingL.receiveShadow = true;
      const cornL = new THREE.Mesh(
        new THREE.BoxGeometry(wL + 0.8, 0.75, wingD + 0.8),
        mats.heritageTrimMat,
      );
      cornL.position.set(leftEdge + wL * 0.5, wingH + 0.35, zBack);
      const turretL = new THREE.Mesh(
        new THREE.BoxGeometry(3.4, wingH + 3.6, 3.4),
        mats.heritageStoneMat,
      );
      turretL.position.set(leftEdge + 1.7, (wingH + 3.6) * 0.5, zBack + 2.6);
      const capL = new THREE.Mesh(new THREE.ConeGeometry(2.3, 4.8, 4), mats.heritageDomeMat);
      capL.position.set(leftEdge + 1.7, wingH + 5.9, zBack + 2.6);
      capL.rotation.y = Math.PI * 0.25;
      g.add(wingL, cornL, turretL, capL);

      // Arched ground-floor dark arcade bays
      const bayCount = Math.max(2, Math.floor(wL / 4.2));
      for (let b = 0; b < bayCount; b++) {
        const bx = leftEdge + 2.2 + (b / Math.max(1, bayCount - 1)) * Math.max(0.1, wL - 4.4);
        const arch = new THREE.Mesh(new THREE.BoxGeometry(2.3, 5.2, 0.35), mats.steelDarkMat);
        arch.position.set(bx, 3.2, zBack + wingD * 0.5 + 0.12);
        const archBack = arch.clone();
        archBack.position.z = zBack - wingD * 0.5 - 0.12;
        g.add(arch, archBack);
      }
    }

    // Right flanking heritage wing (from +heroHalfW to yard.maxX)
    const rightEdge = yard.maxX + 1.5;
    if (rightEdge > heroHalfW + 2) {
      const wR = rightEdge - heroHalfW;
      const wingR = new THREE.Mesh(
        new THREE.BoxGeometry(wR, wingH, wingD),
        mats.heritageStoneMat,
      );
      wingR.position.set(heroHalfW + wR * 0.5, wingH * 0.5, zBack);
      wingR.castShadow = true;
      wingR.receiveShadow = true;
      const cornR = new THREE.Mesh(
        new THREE.BoxGeometry(wR + 0.8, 0.75, wingD + 0.8),
        mats.heritageTrimMat,
      );
      cornR.position.set(heroHalfW + wR * 0.5, wingH + 0.35, zBack);
      const turretR = new THREE.Mesh(
        new THREE.BoxGeometry(3.4, wingH + 3.6, 3.4),
        mats.heritageStoneMat,
      );
      turretR.position.set(rightEdge - 1.7, (wingH + 3.6) * 0.5, zBack + 2.6);
      const capR = new THREE.Mesh(new THREE.ConeGeometry(2.3, 4.8, 4), mats.heritageDomeMat);
      capR.position.set(rightEdge - 1.7, wingH + 5.9, zBack + 2.6);
      capR.rotation.y = Math.PI * 0.25;
      g.add(wingR, cornR, turretR, capR);

      const bayCount = Math.max(2, Math.floor(wR / 4.2));
      for (let b = 0; b < bayCount; b++) {
        const bx = heroHalfW + 2.2 + (b / Math.max(1, bayCount - 1)) * Math.max(0.1, wR - 4.4);
        const arch = new THREE.Mesh(new THREE.BoxGeometry(2.3, 5.2, 0.35), mats.steelDarkMat);
        arch.position.set(bx, 3.2, zBack + wingD * 0.5 + 0.12);
        const archBack = arch.clone();
        archBack.position.z = zBack - wingD * 0.5 - 0.12;
        g.add(arch, archBack);
      }
    }

    // Iconic CSMT triple-bay arched iron train shed (2 flanking side barrel vaults matching central bay!)
    const shedSpanZ = Math.min(spec.platformLengthM * 0.44, 62);
    const shedZStart = zSouth + 1.5;
    const shedZCenter = shedZStart + shedSpanZ * 0.5;
    const sideRadius = 5.45;
    const eavesY = 6.95;

    for (const bayX of [-11.3, 11.4]) {
      const vaultGeo = new THREE.CylinderGeometry(
        sideRadius,
        sideRadius,
        shedSpanZ,
        16,
        1,
        true,
        0,
        Math.PI,
      );
      vaultGeo.rotateZ(Math.PI * 0.5);
      vaultGeo.rotateY(Math.PI * 0.5);
      const vault = new THREE.Mesh(vaultGeo, mats.trainShedRoofMat);
      vault.position.set(bayX, eavesY, shedZCenter);
      vault.castShadow = true;
      vault.receiveShadow = true;
      g.add(vault);

      const transom = new THREE.Mesh(
        new THREE.BoxGeometry(sideRadius * 2 + 0.2, 0.48, 0.3),
        pillarMat,
      );
      transom.position.set(bayX, eavesY, shedZStart + shedSpanZ);
      g.add(transom);

      const ribGeo = new THREE.TorusGeometry(sideRadius - 0.12, 0.12, 6, 16, Math.PI);
      const ribCount = Math.max(4, Math.floor(shedSpanZ / 15) + 1);
      for (let i = 0; i < ribCount; i++) {
        const z = shedZStart + (i / (ribCount - 1)) * shedSpanZ;
        const rib = new THREE.Mesh(ribGeo, mats.steelDarkMat);
        rib.position.set(bayX, eavesY, z);
        g.add(rib);

        // Grounded vertical stanchions at outer edge so every vault rib transfers load to ground
        const outerX = bayX + Math.sign(bayX) * (sideRadius - 0.12);
        const col = new THREE.Mesh(
          new THREE.BoxGeometry(0.26, eavesY, 0.26),
          mats.steelDarkMat,
        );
        col.position.set(outerX, eavesY * 0.5, z);
        g.add(col);
      }
    }
  } else if (spec.kind === 'terminus_art_deco' && yard.maxX > 10) {
    // Churchgate twin-bay Art Deco curved train shed covering west platforms PF 3 & PF 4 cleanly
    const shedSpanZ = Math.min(spec.platformLengthM * 0.44, 62);
    const shedZStart = zSouth + 1.5;
    const shedZCenter = shedZStart + shedSpanZ * 0.5;
    const sideRadius = 5.45;
    const eavesY = 6.95;
    const bayX = 10.95;

    const vaultGeo = new THREE.CylinderGeometry(
      sideRadius,
      sideRadius,
      shedSpanZ,
      16,
      1,
      true,
      0,
      Math.PI,
    );
    vaultGeo.rotateZ(Math.PI * 0.5);
    vaultGeo.rotateY(Math.PI * 0.5);
    const vault = new THREE.Mesh(vaultGeo, mats.trainShedRoofMat);
    vault.position.set(bayX, eavesY, shedZCenter);
    vault.castShadow = true;
    vault.receiveShadow = true;
    g.add(vault);

    const transom = new THREE.Mesh(
      new THREE.BoxGeometry(sideRadius * 2 + 0.2, 0.48, 0.3),
      pillarMat,
    );
    transom.position.set(bayX, eavesY, shedZStart + shedSpanZ);
    g.add(transom);

    const ribGeo = new THREE.TorusGeometry(sideRadius - 0.12, 0.12, 6, 16, Math.PI);
    const ribCount = Math.max(4, Math.floor(shedSpanZ / 15) + 1);
    for (let i = 0; i < ribCount; i++) {
      const z = shedZStart + (i / (ribCount - 1)) * shedSpanZ;
      const rib = new THREE.Mesh(ribGeo, mats.steelDarkMat);
      rib.position.set(bayX, eavesY, z);
      g.add(rib);

      const outerX = bayX + sideRadius - 0.12;
      const col = new THREE.Mesh(
        new THREE.BoxGeometry(0.26, eavesY, 0.26),
        mats.steelDarkMat,
      );
      col.position.set(outerX, eavesY * 0.5, z);
      g.add(col);
    }
  }

  return g;
}
