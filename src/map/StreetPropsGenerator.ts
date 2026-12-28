import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MUMBAI_RAIL_CORRIDORS, ROAD_STYLES } from '../config/mapConfig';
import type { BuildingCollider } from './BuildingGenerator';
import type { PropCollider } from './bridgeLogic';
import { latLonToLocal, type LocalPoint } from './CoordinateSystem';
import { DHARAVI_ANCHOR, DHARAVI_PLAZA_RADIUS_M } from './dharaviLogic';
import type { GeoPolygonFeature, GeoRoad } from './MapDataProvider';
import { getSoftContactShadowMaterials } from '../gameplay/pbrMaterials';

export type { PropCollider };

export interface BuiltStreetPropsResult {
  group: THREE.Group;
  propColliders: PropCollider[];
}

export interface LocalTileBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function toSafeNonIndexed(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!geo.index) return geo;
  const out = geo.toNonIndexed();
  geo.dispose();
  return out;
}

function makeBarkTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#5a422f';
  ctx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 160; i++) {
    const x = (i * 23) % 128;
    const y = (i * 41) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(42, 28, 18, 0.42)' : 'rgba(116, 88, 62, 0.28)';
    ctx.fillRect(x, y, 3 + (i % 4), 18 + (i % 28));
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeLeafCanopyTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#2d5e2e';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i++) {
    const px = (i * 97 + (i % 13) * 11) % 256;
    const py = (i * 151 + (i % 7) * 19) % 256;
    const rx = 5 + (i % 8);
    const ry = 3 + (i % 5);
    const pick = i % 4;
    ctx.fillStyle =
      pick === 0 ? '#427e35' : pick === 1 ? '#224a24' : pick === 2 ? '#598f3a' : '#356a2f';
    ctx.beginPath();
    ctx.ellipse(px, py, rx, ry, (i % 12) * 0.52, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export class StreetPropsMaterialLibrary {
  readonly trunkMat: THREE.MeshStandardMaterial;
  readonly palmTrunkMat: THREE.MeshStandardMaterial;
  readonly foliageMat: THREE.MeshStandardMaterial;
  readonly palmFrondMat: THREE.MeshStandardMaterial;
  readonly shrubMat: THREE.MeshStandardMaterial;
  readonly planterStoneMat: THREE.MeshStandardMaterial;
  readonly poleMat: THREE.MeshStandardMaterial;
  readonly lampGlowMat: THREE.MeshStandardMaterial;
  readonly busRedMat: THREE.MeshStandardMaterial;
  readonly benchWoodMat: THREE.MeshStandardMaterial;
  readonly kioskAwningMat: THREE.MeshStandardMaterial;
  readonly thelaWoodMat: THREE.MeshStandardMaterial;
  readonly thelaProduceMat: THREE.MeshStandardMaterial;
  readonly scooterBodyMat: THREE.MeshStandardMaterial;
  readonly scooterDarkMat: THREE.MeshStandardMaterial;
  readonly streetBinMat: THREE.MeshStandardMaterial;
  readonly lampHaloMat: THREE.MeshBasicMaterial;
  readonly lampPoolMat: THREE.MeshBasicMaterial;

  private readonly barkTex: THREE.CanvasTexture;
  private readonly leafTex: THREE.CanvasTexture;
  private readonly palmAlphaTex: THREE.CanvasTexture;
  private readonly leafCardTex: THREE.CanvasTexture;
  private readonly awningTex: THREE.CanvasTexture;
  private readonly lampHaloTex: THREE.CanvasTexture;
  private readonly lampPoolTex: THREE.CanvasTexture;

  readonly trunkGeo: THREE.BufferGeometry;
  readonly canopyGeo: THREE.BufferGeometry;
  readonly palmTrunkGeo: THREE.BufferGeometry;
  readonly palmCrownGeo: THREE.BufferGeometry;
  readonly shrubGeo: THREE.BufferGeometry;
  readonly planterGeo: THREE.BufferGeometry;
  readonly treePlanterGeo: THREE.BufferGeometry;
  readonly treeGrassGeo: THREE.BufferGeometry;
  readonly lampPoleGeo: THREE.BufferGeometry;
  readonly lampBulbGeo: THREE.BufferGeometry;
  readonly lampHaloGeo: THREE.BufferGeometry;
  readonly lampPoolGeo: THREE.BufferGeometry;
  readonly busShelterFrameGeo: THREE.BufferGeometry;
  readonly busShelterRoofGeo: THREE.BufferGeometry;
  readonly benchGeo: THREE.BufferGeometry;
  readonly bollardGeo: THREE.BufferGeometry;
  readonly kioskBaseGeo: THREE.BufferGeometry;
  readonly kioskRoofGeo: THREE.BufferGeometry;
  readonly thelaFrameGeo: THREE.BufferGeometry;
  readonly thelaProduceGeo: THREE.BufferGeometry;
  readonly thelaAwningGeo: THREE.BufferGeometry;
  readonly scooterBodyGeo: THREE.BufferGeometry;
  readonly scooterWheelGeo: THREE.BufferGeometry;
  readonly streetBinGeo: THREE.BufferGeometry;

  constructor() {
    this.barkTex = makeBarkTexture();
    this.leafTex = makeLeafCanopyTexture();
    const awningCanvas = document.createElement('canvas');
    awningCanvas.width = 128;
    awningCanvas.height = 64;
    const aCtx = awningCanvas.getContext('2d')!;
    for (let sx = 0; sx < 128; sx += 16) {
      aCtx.fillStyle = (sx / 16) % 2 === 0 ? '#fff7ed' : '#ea580c';
      aCtx.fillRect(sx, 0, 16, 64);
    }
    this.awningTex = new THREE.CanvasTexture(awningCanvas);
    this.awningTex.colorSpace = THREE.SRGBColorSpace;
    this.awningTex.wrapS = THREE.RepeatWrapping;
    this.awningTex.wrapT = THREE.RepeatWrapping;

    this.trunkMat = new THREE.MeshStandardMaterial({
      color: 0xb9a898,
      map: this.barkTex,
      roughness: 0.94,
      metalness: 0.02,
    });
    this.palmTrunkMat = new THREE.MeshStandardMaterial({
      color: 0xc2b09c,
      map: this.barkTex,
      roughness: 0.92,
      metalness: 0.02,
    });
    this.foliageMat = new THREE.MeshStandardMaterial({
      color: 0xd8e8cf,
      map: this.leafTex,
      bumpMap: this.leafTex,
      bumpScale: 0.08,
      roughness: 0.84,
      metalness: 0.02,
    });
    // Alpha-cutout feathered coconut palm frond texture (realistic individual leaflets!)
    const palmCanvas = document.createElement('canvas');
    palmCanvas.width = 256;
    palmCanvas.height = 256;
    const pCtx = palmCanvas.getContext('2d')!;
    pCtx.clearRect(0, 0, 256, 256);
    // Central rachis spine
    pCtx.strokeStyle = '#3d6e2e';
    pCtx.lineWidth = 6;
    pCtx.beginPath();
    pCtx.moveTo(128, 252);
    pCtx.lineTo(128, 8);
    pCtx.stroke();
    // 26 pairs of curved drooping pinnate palm leaflets
    for (let i = 0; i < 26; i++) {
      const t = i / 25;
      const y = 244 - t * 228;
      const reach = Math.sin(t * Math.PI * 0.92) * 116 + 14;
      const hue = 96 + (i % 3) * 6;
      const light = 24 + (i % 4) * 5;
      pCtx.fillStyle = `hsl(${hue}, 44%, ${light}%)`;
      for (const side of [-1, 1]) {
        pCtx.beginPath();
        pCtx.moveTo(128, y);
        pCtx.quadraticCurveTo(128 + side * reach * 0.55, y - 10 - t * 6, 128 + side * reach, y + 10);
        pCtx.quadraticCurveTo(128 + side * reach * 0.55, y - 2 - t * 4, 128, y + 6);
        pCtx.closePath();
        pCtx.fill();
      }
    }
    this.palmAlphaTex = new THREE.CanvasTexture(palmCanvas);
    this.palmAlphaTex.colorSpace = THREE.SRGBColorSpace;
    this.palmFrondMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.palmAlphaTex,
      alphaTest: 0.35,
      roughness: 0.72,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    // Alpha-cutout deciduous leaf cluster card texture for realistic sunlit branching trees
    const cardCanvas = document.createElement('canvas');
    cardCanvas.width = 256;
    cardCanvas.height = 256;
    const cCtx = cardCanvas.getContext('2d')!;
    cCtx.clearRect(0, 0, 256, 256);
    for (let i = 0; i < 140; i++) {
      const ang = (i * 2.39996) % (Math.PI * 2);
      const rad = Math.sqrt((i + 1) / 140) * 104;
      const lx = 128 + Math.cos(ang) * rad;
      const ly = 128 + Math.sin(ang) * rad;
      const lr = 12 + (i % 4) * 4;
      const shade = 0.72 + (i % 5) * 0.1;
      const r = Math.round((48 + (i % 4) * 9) * shade);
      const g = Math.round((96 + (i % 5) * 14) * shade);
      const b = Math.round((34 + (i % 3) * 7) * shade);
      cCtx.fillStyle = `rgb(${r},${g},${b})`;
      cCtx.beginPath();
      cCtx.ellipse(lx, ly, lr * 1.25, lr * 0.72, ang + 0.5, 0, Math.PI * 2);
      cCtx.fill();
    }
    this.leafCardTex = new THREE.CanvasTexture(cardCanvas);
    this.leafCardTex.colorSpace = THREE.SRGBColorSpace;
    this.foliageMat.map = this.leafCardTex;
    this.foliageMat.bumpMap = null;
    this.foliageMat.color.setHex(0xffffff);
    this.foliageMat.alphaTest = 0.38;
    this.foliageMat.side = THREE.DoubleSide;
    this.foliageMat.needsUpdate = true;

    this.shrubMat = new THREE.MeshStandardMaterial({
      color: 0xd0e2c5,
      map: this.leafTex,
      roughness: 0.86,
      metalness: 0.02,
    });
    this.planterStoneMat = new THREE.MeshStandardMaterial({
      color: 0xa6aab0,
      roughness: 0.88,
      metalness: 0.04,
    });
    this.poleMat = new THREE.MeshStandardMaterial({
      color: 0x222933,
      roughness: 0.32,
      metalness: 0.88,
      envMapIntensity: 1.45,
    });
    this.lampGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfff7ed,
      emissive: 0xfbbf24,
      emissiveIntensity: 0.35,
      roughness: 0.22,
    });
    const haloCanvas = document.createElement('canvas');
    haloCanvas.width = 128;
    haloCanvas.height = 128;
    const hCtx = haloCanvas.getContext('2d')!;
    const hGrad = hCtx.createRadialGradient(64, 64, 2, 64, 64, 62);
    hGrad.addColorStop(0.0, 'rgba(255, 244, 204, 0.92)');
    hGrad.addColorStop(0.24, 'rgba(255, 206, 118, 0.42)');
    hGrad.addColorStop(0.62, 'rgba(251, 165, 62, 0.12)');
    hGrad.addColorStop(1.0, 'rgba(251, 165, 62, 0.0)');
    hCtx.fillStyle = hGrad;
    hCtx.fillRect(0, 0, 128, 128);
    this.lampHaloTex = new THREE.CanvasTexture(haloCanvas);
    this.lampHaloTex.colorSpace = THREE.SRGBColorSpace;
    this.lampHaloMat = new THREE.MeshBasicMaterial({
      map: this.lampHaloTex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.lampHaloMat.visible = false;

    const poolCanvas = document.createElement('canvas');
    poolCanvas.width = 128;
    poolCanvas.height = 128;
    const poolCtx = poolCanvas.getContext('2d')!;
    const pGrad = poolCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
    pGrad.addColorStop(0.0, 'rgba(255, 214, 138, 0.48)');
    pGrad.addColorStop(0.45, 'rgba(245, 178, 86, 0.18)');
    pGrad.addColorStop(1.0, 'rgba(245, 178, 86, 0.0)');
    poolCtx.fillStyle = pGrad;
    poolCtx.fillRect(0, 0, 128, 128);
    this.lampPoolTex = new THREE.CanvasTexture(poolCanvas);
    this.lampPoolTex.colorSpace = THREE.SRGBColorSpace;
    this.lampPoolMat = new THREE.MeshBasicMaterial({
      map: this.lampPoolTex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    this.lampPoolMat.visible = false;

    const hPlaneA = new THREE.PlaneGeometry(4.2, 4.2);
    const hPlaneB = new THREE.PlaneGeometry(4.2, 4.2);
    hPlaneB.rotateY(Math.PI / 2);
    const mergedHalo = mergeGeometries([hPlaneA, hPlaneB], false);
    hPlaneA.dispose();
    hPlaneB.dispose();
    if (!mergedHalo) throw new Error('Failed to merge lamp halo geometry');
    mergedHalo.translate(0, 6.35, 1.35);
    this.lampHaloGeo = mergedHalo;

    this.lampPoolGeo = new THREE.PlaneGeometry(10.5, 10.5);
    this.lampPoolGeo.rotateX(-Math.PI / 2);
    this.lampPoolGeo.translate(0, 0.048, 2.3);
    this.busRedMat = new THREE.MeshPhysicalMaterial({
      color: 0xb91c1c,
      roughness: 0.3,
      metalness: 0.24,
      clearcoat: 0.78,
      clearcoatRoughness: 0.1,
      envMapIntensity: 1.35,
    });
    this.benchWoodMat = new THREE.MeshStandardMaterial({
      color: 0x854d27,
      roughness: 0.8,
      metalness: 0.04,
    });
    this.kioskAwningMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.awningTex,
      roughness: 0.74,
      metalness: 0.04,
    });
    this.thelaWoodMat = new THREE.MeshStandardMaterial({
      color: 0x7a4e2a,
      roughness: 0.86,
      metalness: 0.04,
    });
    this.thelaProduceMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.74,
      metalness: 0.02,
    });
    this.scooterBodyMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.22,
      metalness: 0.48,
      clearcoat: 0.96,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.75,
    });
    this.scooterDarkMat = new THREE.MeshStandardMaterial({
      color: 0x1a1f27,
      roughness: 0.76,
      metalness: 0.14,
    });
    this.streetBinMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.46,
      metalness: 0.12,
    });

    // 1. Organic Branching Banyan / Rain Tree (tapered trunk + 3 splayed limbs + multi-card alpha-cutout leaf crown)
    const trunkBase = new THREE.CylinderGeometry(0.18, 0.36, 4.4, 6);
    trunkBase.translate(0, 2.2, 0);
    const branchA = new THREE.CylinderGeometry(0.08, 0.16, 2.3, 5);
    branchA.rotateZ(0.58);
    branchA.translate(-0.78, 4.15, 0.18);
    const branchB = new THREE.CylinderGeometry(0.08, 0.15, 2.2, 5);
    branchB.rotateZ(-0.52);
    branchB.rotateY(0.6);
    branchB.translate(0.72, 4.1, -0.25);
    const branchC = new THREE.CylinderGeometry(0.07, 0.13, 1.95, 5);
    branchC.rotateX(0.48);
    branchC.translate(0.08, 4.25, 0.65);
    const trunkParts = [
      toSafeNonIndexed(trunkBase),
      toSafeNonIndexed(branchA),
      toSafeNonIndexed(branchB),
      toSafeNonIndexed(branchC),
    ];
    this.trunkGeo = mergeGeometries(trunkParts, false) ?? new THREE.CylinderGeometry(0.2, 0.35, 4.4, 6);
    for (const tp of trunkParts) tp.dispose();

    const canopyParts: THREE.BufferGeometry[] = [];
    const cardCenters: Array<[number, number, number, number]> = [
      [0, 5.6, 0, 3.6],
      [-1.7, 5.0, 0.5, 2.8],
      [1.65, 5.1, -0.6, 2.9],
      [0.35, 5.2, 1.6, 2.65],
      [-0.55, 5.2, -1.6, 2.75],
      [-1.1, 6.25, -0.35, 2.6],
      [1.15, 6.1, 0.55, 2.55],
      [0.1, 6.8, 0.08, 2.7],
      [-0.95, 4.5, -1.1, 2.3],
      [1.15, 4.65, 1.25, 2.3],
    ];
    for (let ci = 0; ci < cardCenters.length; ci++) {
      const [cx, cy, cz, sz] = cardCenters[ci];
      for (let p = 0; p < 3; p++) {
        const card = new THREE.PlaneGeometry(sz, sz * 0.88);
        card.rotateX((p === 2 ? -1.15 : -0.25) + ((ci % 3) - 1) * 0.14);
        card.rotateY(ci * 0.72 + p * 1.05);
        card.translate(cx, cy, cz);
        canopyParts.push(toSafeNonIndexed(card));
      }
    }
    this.canopyGeo = mergeGeometries(canopyParts, false) ?? new THREE.PlaneGeometry(3, 3);
    for (const c of canopyParts) c.dispose();

    // 2. Smooth Continuous Coastal Coconut Palm (curved TubeGeometry — zero seam breaks!)
    const palmCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.22, 2.8, 0.08),
      new THREE.Vector3(0.58, 5.8, 0.16),
      new THREE.Vector3(0.92, 8.6, 0.2),
    ]);
    this.palmTrunkGeo = new THREE.TubeGeometry(palmCurve, 7, 0.2, 6, false);

    // 12 graceful arching feathered alpha-cutout palm fronds radiating from crown tip (0.92, 8.6, 0.2)
    const tipX = 0.92;
    const tipY = 8.58;
    const tipZ = 0.2;
    const fronds: THREE.BufferGeometry[] = [];
    const frondCount = 12;
    for (let i = 0; i < frondCount; i++) {
      const angle = (i / frondCount) * Math.PI * 2 + (i % 2) * 0.12;
      const tier = i % 3;
      const len = tier === 0 ? 4.35 : tier === 1 ? 3.85 : 3.15;
      const blade = new THREE.PlaneGeometry(1.75, len, 1, 3);
      // After rotateX(+theta), local +Z points DOWNWARD, so positive archZ bends fronds gracefully downward!
      const pos = blade.attributes.position as THREE.BufferAttribute;
      for (let vi = 0; vi < pos.count; vi++) {
        const py = pos.getY(vi) + len * 0.5; // 0 at stem base -> len at tip
        const t = py / len;
        const archZ = t * t * (tier === 0 ? 2.15 : tier === 1 ? 1.45 : 0.92);
        pos.setY(vi, py);
        pos.setZ(vi, archZ);
      }
      blade.computeVertexNormals();
      blade.rotateX(tier === 0 ? 1.22 : tier === 1 ? 0.92 : 0.62);
      blade.rotateY(angle);
      blade.translate(tipX, tipY, tipZ);
      fronds.push(toSafeNonIndexed(blade));
    }
    this.palmCrownGeo = mergeGeometries(fronds, false) ?? new THREE.PlaneGeometry(2.2, 1.8);
    for (const f of fronds) f.dispose();

    // 3. Shrubs & Stone Planters for open urban spaces
    const s1 = new THREE.IcosahedronGeometry(0.95, 0);
    s1.scale(1.25, 0.72, 1.15);
    s1.translate(0, 0.78, 0);
    const s2 = new THREE.IcosahedronGeometry(0.7, 0);
    s2.scale(1.0, 0.76, 1.0);
    s2.translate(0.55, 0.65, 0.25);
    const sParts = [toSafeNonIndexed(s1), toSafeNonIndexed(s2)];
    this.shrubGeo = mergeGeometries(sParts, false) ?? new THREE.IcosahedronGeometry(0.85, 0);
    for (const p of sParts) p.dispose();

    this.planterGeo = new THREE.BoxGeometry(2.2, 0.42, 1.5);
    this.planterGeo.translate(0.2, 0.21, 0.1);
    this.treePlanterGeo = new THREE.BoxGeometry(2.5, 0.26, 2.5);
    this.treePlanterGeo.translate(0, 0.13, 0);
    this.treeGrassGeo = new THREE.BoxGeometry(2.14, 0.08, 2.14);
    this.treeGrassGeo.translate(0, 0.25, 0);

    // 4. Ornate Mumbai heritage streetlamp (dark cast-iron fluted post + flared white tulip shade)
    const basePlinth = new THREE.CylinderGeometry(0.18, 0.26, 0.9, 8);
    basePlinth.translate(0, 0.45, 0);
    const mast = new THREE.CylinderGeometry(0.08, 0.14, 5.2, 8);
    mast.translate(0, 3.4, 0);
    const collar = new THREE.CylinderGeometry(0.16, 0.11, 0.28, 8);
    collar.translate(0, 5.95, 0);
    const topCap = new THREE.CylinderGeometry(0.68, 0.56, 0.1, 12);
    topCap.translate(0, 6.72, 0);
    const lampParts = [
      toSafeNonIndexed(basePlinth),
      toSafeNonIndexed(mast),
      toSafeNonIndexed(collar),
      toSafeNonIndexed(topCap),
    ];
    this.lampPoleGeo =
      mergeGeometries(lampParts, false) ?? new THREE.CylinderGeometry(0.09, 0.14, 6.4, 6);
    for (const p of lampParts) p.dispose();

    // Flared white tulip luminaire globe seated atop the heritage post
    this.lampBulbGeo = new THREE.CylinderGeometry(0.56, 0.16, 0.68, 12);
    this.lampBulbGeo.translate(0, 6.38, 0);

    // 5. Iconic Mumbai BEST Bus Shelter (red curved canopy + metal frame)
    const p1 = new THREE.CylinderGeometry(0.07, 0.08, 2.7, 6);
    p1.translate(-1.85, 1.35, -0.55);
    const p2 = new THREE.CylinderGeometry(0.07, 0.08, 2.7, 6);
    p2.translate(1.85, 1.35, -0.55);
    const backPanel = new THREE.BoxGeometry(3.8, 1.7, 0.08);
    backPanel.translate(0, 1.25, -0.58);
    const seat = new THREE.BoxGeometry(3.2, 0.12, 0.48);
    seat.translate(0, 0.52, -0.25);
    const shelterParts = [
      toSafeNonIndexed(p1),
      toSafeNonIndexed(p2),
      toSafeNonIndexed(backPanel),
      toSafeNonIndexed(seat),
    ];
    this.busShelterFrameGeo =
      mergeGeometries(shelterParts, false) ?? new THREE.BoxGeometry(3.8, 2.5, 1.1);
    for (const p of shelterParts) p.dispose();

    this.busShelterRoofGeo = new THREE.BoxGeometry(4.4, 0.24, 1.75);
    this.busShelterRoofGeo.translate(0, 2.74, 0.05);

    // 6. Park / Promenade Bench
    const bSeat = new THREE.BoxGeometry(1.85, 0.1, 0.48);
    bSeat.translate(0, 0.46, 0);
    const bBack = new THREE.BoxGeometry(1.85, 0.42, 0.09);
    bBack.translate(0, 0.72, -0.22);
    const bLegL = new THREE.BoxGeometry(0.1, 0.46, 0.44);
    bLegL.translate(-0.76, 0.23, 0);
    const bLegR = new THREE.BoxGeometry(0.1, 0.46, 0.44);
    bLegR.translate(0.76, 0.23, 0);
    const benchParts = [
      toSafeNonIndexed(bSeat),
      toSafeNonIndexed(bBack),
      toSafeNonIndexed(bLegL),
      toSafeNonIndexed(bLegR),
    ];
    this.benchGeo = mergeGeometries(benchParts, false) ?? new THREE.BoxGeometry(1.8, 0.6, 0.5);
    for (const p of benchParts) p.dispose();

    // 7. Authentic Mumbai yellow-black painted sidewalk safety bollard
    this.bollardGeo = new THREE.CylinderGeometry(0.11, 0.14, 0.85, 8);
    this.bollardGeo.translate(0, 0.425, 0);

    // 8. Authentic Mumbai Chai Tapri / Vada Pav Stall (wooden counter, stainless kettle, awning poles)
    const stallBody = new THREE.BoxGeometry(2.15, 1.05, 1.35);
    stallBody.translate(0, 0.525, 0);
    const stallCounter = new THREE.BoxGeometry(2.3, 0.08, 1.5);
    stallCounter.translate(0, 1.08, 0.08);
    const kettleBody = new THREE.CylinderGeometry(0.13, 0.16, 0.24, 8);
    kettleBody.translate(-0.55, 1.24, 0.22);
    const kettleLid = new THREE.SphereGeometry(0.11, 7, 5);
    kettleLid.translate(-0.55, 1.38, 0.22);
    const stallPostL = new THREE.CylinderGeometry(0.04, 0.045, 2.08, 6);
    stallPostL.translate(-1.02, 1.04, 0.62);
    const stallPostR = new THREE.CylinderGeometry(0.04, 0.045, 2.08, 6);
    stallPostR.translate(1.02, 1.04, 0.62);
    const stallBack = new THREE.BoxGeometry(2.15, 1.92, 0.12);
    stallBack.translate(0, 0.96, -0.62);
    const kioskParts = [
      toSafeNonIndexed(stallBody),
      toSafeNonIndexed(stallCounter),
      toSafeNonIndexed(kettleBody),
      toSafeNonIndexed(kettleLid),
      toSafeNonIndexed(stallPostL),
      toSafeNonIndexed(stallPostR),
      toSafeNonIndexed(stallBack),
    ];
    this.kioskBaseGeo =
      mergeGeometries(kioskParts, false) ?? new THREE.BoxGeometry(2.1, 1.9, 1.6);
    for (const kp of kioskParts) kp.dispose();

    this.kioskRoofGeo = new THREE.BoxGeometry(2.85, 0.18, 2.35);
    this.kioskRoofGeo.rotateX(0.14);
    this.kioskRoofGeo.translate(0, 2.1, 0.14);

    // 9. Authentic Indian Handcart Fruit/Veg/Vada-Pav Thela (4 spoked wheels, deck, push-bars, poles & canopy)
    const cartDeck = new THREE.BoxGeometry(1.95, 0.14, 1.05);
    cartDeck.translate(0, 0.78, 0);
    const cartRailF = new THREE.BoxGeometry(1.98, 0.14, 0.08);
    cartRailF.translate(0, 0.91, 0.5);
    const cartRailB = new THREE.BoxGeometry(1.98, 0.14, 0.08);
    cartRailB.translate(0, 0.91, -0.5);
    const cartHandle = new THREE.CylinderGeometry(0.03, 0.03, 1.02, 6);
    cartHandle.rotateX(Math.PI / 2);
    cartHandle.translate(1.16, 0.84, 0);
    const thelaParts: THREE.BufferGeometry[] = [
      toSafeNonIndexed(cartDeck),
      toSafeNonIndexed(cartRailF),
      toSafeNonIndexed(cartRailB),
      toSafeNonIndexed(cartHandle),
    ];
    for (const wx of [-0.68, 0.68]) {
      for (const wz of [-0.46, 0.46]) {
        const wheel = new THREE.CylinderGeometry(0.28, 0.28, 0.06, 10);
        wheel.rotateX(Math.PI / 2);
        wheel.translate(wx, 0.28, wz);
        const leg = new THREE.BoxGeometry(0.07, 0.5, 0.07);
        leg.translate(wx, 0.52, wz * 0.86);
        thelaParts.push(toSafeNonIndexed(wheel), toSafeNonIndexed(leg));
      }
      for (const pz of [-0.46, 0.46]) {
        const pole = new THREE.CylinderGeometry(0.028, 0.032, 1.25, 6);
        pole.translate(wx * 1.32, 1.42, pz);
        thelaParts.push(toSafeNonIndexed(pole));
      }
    }
    this.thelaFrameGeo = mergeGeometries(thelaParts, false) ?? new THREE.BoxGeometry(1.9, 1.2, 1.0);
    for (const p of thelaParts) p.dispose();

    const prodParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const pile = new THREE.DodecahedronGeometry(0.21, 0);
      pile.scale(1.15, 0.62, 1.0);
      pile.translate(-0.62 + (i % 3) * 0.62, 0.94, i < 3 ? -0.18 : 0.22);
      prodParts.push(toSafeNonIndexed(pile));
    }
    this.thelaProduceGeo = mergeGeometries(prodParts, false) ?? new THREE.BoxGeometry(1.6, 0.24, 0.72);
    for (const p of prodParts) p.dispose();

    this.thelaAwningGeo = new THREE.BoxGeometry(2.35, 0.08, 1.38);
    this.thelaAwningGeo.rotateX(0.08);
    this.thelaAwningGeo.translate(0, 2.08, 0);

    // 10. Parked Indian Scooter (Activa/Vespa silhouette) angled neatly along footpaths
    const scFloor = new THREE.BoxGeometry(0.42, 0.14, 1.15);
    scFloor.translate(0, 0.34, 0);
    const scRear = new THREE.BoxGeometry(0.54, 0.46, 0.72);
    scRear.translate(0, 0.6, -0.34);
    const scShield = new THREE.BoxGeometry(0.44, 0.72, 0.18);
    scShield.rotateX(-0.18);
    scShield.translate(0, 0.68, 0.48);
    const scHandle = new THREE.CylinderGeometry(0.024, 0.024, 0.68, 6);
    scHandle.rotateZ(Math.PI / 2);
    scHandle.translate(0, 1.02, 0.4);
    const scParts = [
      toSafeNonIndexed(scFloor),
      toSafeNonIndexed(scRear),
      toSafeNonIndexed(scShield),
      toSafeNonIndexed(scHandle),
    ];
    this.scooterBodyGeo = mergeGeometries(scParts, false) ?? new THREE.BoxGeometry(0.5, 0.9, 1.5);
    for (const p of scParts) p.dispose();

    const fw = new THREE.CylinderGeometry(0.22, 0.22, 0.1, 10);
    fw.rotateZ(Math.PI / 2);
    fw.translate(0, 0.22, 0.6);
    const rw = new THREE.CylinderGeometry(0.22, 0.22, 0.1, 10);
    rw.rotateZ(Math.PI / 2);
    rw.translate(0, 0.22, -0.56);
    const scSeat = new THREE.BoxGeometry(0.36, 0.12, 0.64);
    scSeat.translate(0, 0.85, -0.25);
    const swParts = [toSafeNonIndexed(fw), toSafeNonIndexed(rw), toSafeNonIndexed(scSeat)];
    this.scooterWheelGeo = mergeGeometries(swParts, false) ?? new THREE.BoxGeometry(0.4, 0.3, 1.4);
    for (const p of swParts) p.dispose();

    // 11. Mumbai municipal roadside plastic bin / drum
    this.streetBinGeo = new THREE.CylinderGeometry(0.24, 0.2, 0.76, 10);
    this.streetBinGeo.translate(0, 0.38, 0);
  }

  setNightMode(emissiveIntensity: number): void {
    this.lampGlowMat.emissiveIntensity = Math.max(0.25, emissiveIntensity * 2.8);
    const active = emissiveIntensity > 0.22;
    this.lampHaloMat.visible = active;
    this.lampPoolMat.visible = active;
    if (active) {
      const k = THREE.MathUtils.clamp((emissiveIntensity - 0.22) / 1.05, 0, 1);
      this.lampHaloMat.opacity = 0.24 + k * 0.42;
      this.lampPoolMat.opacity = 0.16 + k * 0.32;
    }
  }

  dispose(): void {
    this.barkTex.dispose();
    this.leafTex.dispose();
    this.palmAlphaTex.dispose();
    this.leafCardTex.dispose();
    this.awningTex.dispose();
    this.lampHaloTex.dispose();
    this.lampPoolTex.dispose();
    this.trunkMat.dispose();
    this.palmTrunkMat.dispose();
    this.foliageMat.dispose();
    this.palmFrondMat.dispose();
    this.shrubMat.dispose();
    this.planterStoneMat.dispose();
    this.poleMat.dispose();
    this.lampGlowMat.dispose();
    this.lampHaloMat.dispose();
    this.lampPoolMat.dispose();
    this.busRedMat.dispose();
    this.benchWoodMat.dispose();
    this.kioskAwningMat.dispose();
    this.thelaWoodMat.dispose();
    this.thelaProduceMat.dispose();
    this.scooterBodyMat.dispose();
    this.scooterDarkMat.dispose();
    this.streetBinMat.dispose();

    this.trunkGeo.dispose();
    this.canopyGeo.dispose();
    this.palmTrunkGeo.dispose();
    this.palmCrownGeo.dispose();
    this.shrubGeo.dispose();
    this.planterGeo.dispose();
    this.treePlanterGeo.dispose();
    this.treeGrassGeo.dispose();
    this.lampPoleGeo.dispose();
    this.lampBulbGeo.dispose();
    this.lampHaloGeo.dispose();
    this.lampPoolGeo.dispose();
    this.busShelterFrameGeo.dispose();
    this.busShelterRoofGeo.dispose();
    this.benchGeo.dispose();
    this.bollardGeo.dispose();
    this.kioskBaseGeo.dispose();
    this.kioskRoofGeo.dispose();
    this.thelaFrameGeo.dispose();
    this.thelaProduceGeo.dispose();
    this.thelaAwningGeo.dispose();
    this.scooterBodyGeo.dispose();
    this.scooterWheelGeo.dispose();
    this.streetBinGeo.dispose();
  }
}

function pointInPolygon(x: number, z: number, ring: LocalPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x;
    const zi = ring[i].z;
    const xj = ring[j].x;
    const zj = ring[j].z;
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function hitsCollider(x: number, z: number, margin: number, colliders: BuildingCollider[]): boolean {
  for (const c of colliders) {
    if (
      x + margin > c.minX &&
      x - margin < c.maxX &&
      z + margin > c.minZ &&
      z - margin < c.maxZ
    ) {
      if (!c.outer || c.outer.length < 3) return true;
      if (pointInPolygon(x, z, c.outer)) return true;
      // Check minimal proximity to building polygon edges
      const rSq = margin * margin;
      const ring = c.outer;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        if (distToSegmentSq(x, z, a.x, a.z, b.x, b.z) < rSq) return true;
      }
    }
  }
  return false;
}

function distToSegmentSq(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) {
    const dx = px - ax;
    const dz = pz - az;
    return dx * dx + dz * dz;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  const dx = px - (ax + vx * t);
  const dz = pz - (az + vz * t);
  return dx * dx + dz * dz;
}

interface ClearanceSeg {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  halfM: number;
}

function hash2D(x: number, z: number): number {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Populates each streamed OSM tile with strictly cleared, GPU-instanced Mumbai vegetation
 * and urban street furniture:
 * - Lush Banyan/Rain trees in parks AND open empty urban lots/courtyards
 * - Curved Coastal Coconut Palms flanking major boulevards & promenades
 * - Shrubs in stone planters filling smaller gaps between buildings
 * - BEST Bus Shelters, Benches, Sidewalk Bollards, Roadside Kiosks & Streetlights
 * Guaranteed clear of water polygons, active roads/asphalt, rail tracks, and buildings.
 */
export function buildTileStreetPropsGroup(
  roads: GeoRoad[],
  parks: GeoPolygonFeature[],
  waterPolygons: GeoPolygonFeature[],
  colliders: BuildingCollider[],
  materials: StreetPropsMaterialLibrary,
  tileBounds?: LocalTileBounds,
  extraRestrictedColliders?: BuildingCollider[],
): BuiltStreetPropsResult {
  const group = new THREE.Group();
  group.name = 'tile-trees-and-props';
  const propColliders: PropCollider[] = [];
  const allColliders =
    extraRestrictedColliders && extraRestrictedColliders.length > 0
      ? [...colliders, ...extraRestrictedColliders]
      : colliders;

  // Spatial grid of road/rail clearance segments so placement checks are O(1)
  const cellSize = 42;
  const segGrid = new Map<string, ClearanceSeg[]>();
  const addSeg = (seg: ClearanceSeg) => {
    const minCX = Math.floor((Math.min(seg.ax, seg.bx) - seg.halfM - 4) / cellSize);
    const maxCX = Math.floor((Math.max(seg.ax, seg.bx) + seg.halfM + 4) / cellSize);
    const minCZ = Math.floor((Math.min(seg.az, seg.bz) - seg.halfM - 4) / cellSize);
    const maxCZ = Math.floor((Math.max(seg.az, seg.bz) + seg.halfM + 4) / cellSize);
    for (let cx = minCX; cx <= maxCX; cx++) {
      for (let cz = minCZ; cz <= maxCZ; cz++) {
        const k = `${cx}:${cz}`;
        let list = segGrid.get(k);
        if (!list) {
          list = [];
          segGrid.set(k, list);
        }
        list.push(seg);
      }
    }
  };

  const asphaltSegGrid = new Map<string, ClearanceSeg[]>();
  const addAsphaltSeg = (seg: ClearanceSeg) => {
    const minCX = Math.floor((Math.min(seg.ax, seg.bx) - seg.halfM - 2) / cellSize);
    const maxCX = Math.floor((Math.max(seg.ax, seg.bx) + seg.halfM + 2) / cellSize);
    const minCZ = Math.floor((Math.min(seg.az, seg.bz) - seg.halfM - 2) / cellSize);
    const maxCZ = Math.floor((Math.max(seg.az, seg.bz) + seg.halfM + 2) / cellSize);
    for (let cx = minCX; cx <= maxCX; cx++) {
      for (let cz = minCZ; cz <= maxCZ; cz++) {
        const k = `${cx}:${cz}`;
        let list = asphaltSegGrid.get(k);
        if (!list) {
          list = [];
          asphaltSegGrid.set(k, list);
        }
        list.push(seg);
      }
    }
  };

  for (const cfg of MUMBAI_RAIL_CORRIDORS) {
    const pts = cfg.waypoints.map(([lat, lon]) => latLonToLocal(lat, lon));
    const curve = new THREE.CatmullRomCurve3(
      pts.map((p) => new THREE.Vector3(p.x, 0, p.z)),
      false,
      'centripetal',
      0.45,
    );
    const n = 180;
    let prev = curve.getPointAt(0);
    for (let i = 1; i <= n; i++) {
      const curr = curve.getPointAt(i / n);
      addSeg({ ax: prev.x, az: prev.z, bx: curr.x, bz: curr.z, halfM: 10.5 });
      addAsphaltSeg({ ax: prev.x, az: prev.z, bx: curr.x, bz: curr.z, halfM: 7.5 });
      prev = curr;
    }
  }

  for (const r of roads) {
    if (r.points.length < 2) continue;
    const style = ROAD_STYLES[r.roadClass];
    if (!style) continue;
    const halfM =
      r.roadClass === 'rail'
        ? 11.5
        : style.drivable
          ? style.widthM * 0.5 + (r.isBridge ? 2.6 : 1.85)
          : style.widthM * 0.5 + 0.9;
    const asphaltHalfM =
      r.roadClass === 'rail' ? 6.5 : style.widthM * 0.5 + 0.55;
    for (let i = 0; i < r.points.length - 1; i++) {
      addSeg({
        ax: r.points[i].x,
        az: r.points[i].z,
        bx: r.points[i + 1].x,
        bz: r.points[i + 1].z,
        halfM,
      });
      if (!r.isBridge) {
        addAsphaltSeg({
          ax: r.points[i].x,
          az: r.points[i].z,
          bx: r.points[i + 1].x,
          bz: r.points[i + 1].z,
          halfM: asphaltHalfM,
        });
      }
    }
  }

  const hitsRoadOrRail = (x: number, z: number, extraPad = 0): boolean => {
    const k = `${Math.floor(x / cellSize)}:${Math.floor(z / cellSize)}`;
    const list = segGrid.get(k);
    if (!list) return false;
    for (const seg of list) {
      const r = seg.halfM + extraPad;
      if (distToSegmentSq(x, z, seg.ax, seg.az, seg.bx, seg.bz) < r * r) {
        return true;
      }
    }
    return false;
  };

  const hitsAsphaltOrRail = (x: number, z: number, extraPad = 0): boolean => {
    const k = `${Math.floor(x / cellSize)}:${Math.floor(z / cellSize)}`;
    const list = asphaltSegGrid.get(k);
    if (!list) return false;
    for (const seg of list) {
      const r = seg.halfM + extraPad;
      if (distToSegmentSq(x, z, seg.ax, seg.az, seg.bx, seg.bz) < r * r) {
        return true;
      }
    }
    return false;
  };

  // Precompute AABBs for fast water exclusion (including island holes)
  const waterBoxes = waterPolygons.map((w) => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of w.outer) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    return { outer: w.outer, holes: w.holes ?? [], minX, maxX, minZ, maxZ };
  });

  const hitsWater = (x: number, z: number): boolean => {
    for (const wb of waterBoxes) {
      if (x < wb.minX || x > wb.maxX || z < wb.minZ || z > wb.maxZ) continue;
      if (pointInPolygon(x, z, wb.outer)) {
        const inHole = wb.holes.some((h) => pointInPolygon(x, z, h));
        if (!inHole) return true;
      }
    }
    return false;
  };

  const treeTransforms: Array<{ x: number; z: number; scale: number; yaw: number }> = [];
  const palmTransforms: Array<{ x: number; z: number; scale: number; yaw: number }> = [];
  const shrubTransforms: Array<{ x: number; z: number; scale: number; yaw: number }> = [];
  const lampTransforms: Array<{ x: number; z: number; yaw: number }> = [];
  const shelterTransforms: Array<{ x: number; z: number; yaw: number }> = [];
  const benchTransforms: Array<{ x: number; z: number; yaw: number }> = [];
  const bollardTransforms: Array<{ x: number; z: number }> = [];
  const kioskTransforms: Array<{ x: number; z: number; yaw: number }> = [];
  const thelaTransforms: Array<{ x: number; z: number; yaw: number }> = [];
  const scooterTransforms: Array<{ x: number; z: number; yaw: number }> = [];
  const binTransforms: Array<{ x: number; z: number }> = [];

  const dharaviCenter = latLonToLocal(DHARAVI_ANCHOR.lat, DHARAVI_ANCHOR.lon);
  const treeBuckets = new Set<string>();
  const canPlaceVeg = (x: number, z: number, bucketSize: number, buildingPad: number, roadPad: number): boolean => {
    if (Math.hypot(x - dharaviCenter.x, z - dharaviCenter.z) < DHARAVI_PLAZA_RADIUS_M - 6) {
      return false;
    }
    const bk = `${Math.round(x / bucketSize)}:${Math.round(z / bucketSize)}`;
    if (treeBuckets.has(bk)) return false;
    if (hitsWater(x, z)) return false;
    if (hitsRoadOrRail(x, z, roadPad)) return false;
    if (hitsCollider(x, z, buildingPad, allColliders)) return false;
    treeBuckets.add(bk);
    return true;
  };

  // A. Dense Lush Parks (Banyan canopy trees + Coconut Palms + Shrubs + Benches)
  const MAX_TREES = 1400;
  const MAX_PALMS = 850;
  const MAX_SHRUBS = 1000;
  const MAX_LAMPS = 420;
  const MAX_SHELTERS = 80;
  const MAX_BENCHES = 180;
  const MAX_BOLLARDS = 260;
  const MAX_KIOSKS = 110;
  const MAX_THELAS = 140;
  const MAX_SCOOTERS = 180;
  const MAX_BINS = 160;

  for (const park of parks) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of park.outer) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    if (!Number.isFinite(minX) || maxX - minX < 10 || maxZ - minZ < 10) continue;

    // Adapt spacing on massive parks (e.g. Sanjay Gandhi National Park) so every park gets lush even coverage
    const areaApprox = (maxX - minX) * (maxZ - minZ);
    const step = areaApprox > 120_000 ? 32 : areaApprox > 35_000 ? 22 : 16;
    for (let x = minX + 5; x < maxX - 4 && treeTransforms.length < MAX_TREES; x += step) {
      for (let z = minZ + 5; z < maxZ - 4 && treeTransforms.length < MAX_TREES; z += step) {
        const jx = x + (hash2D(x, z) - 0.5) * step * 0.55;
        const jz = z + (hash2D(z, x) - 0.5) * step * 0.55;
        if (!pointInPolygon(jx, jz, park.outer)) continue;
        if (!canPlaceVeg(jx, jz, 8, 2.4, 0.5)) continue;

        const pick = hash2D(jx * 0.3, jz * 0.7);
        if (pick < 0.28 && palmTransforms.length < MAX_PALMS) {
          palmTransforms.push({
            x: jx,
            z: jz,
            scale: 0.92 + pick * 1.15,
            yaw: pick * Math.PI * 2,
          });
        } else {
          treeTransforms.push({
            x: jx,
            z: jz,
            scale: 0.9 + hash2D(jz, jx) * 0.62,
            yaw: pick * Math.PI * 2,
          });
        }

        if (pick > 0.55 && shrubTransforms.length < MAX_SHRUBS) {
          shrubTransforms.push({
            x: jx + 2.6,
            z: jz + 1.9,
            scale: 0.95 + pick * 0.42,
            yaw: pick * 4.2,
          });
        }
        if (pick > 0.88 && benchTransforms.length < MAX_BENCHES) {
          benchTransforms.push({ x: jx - 2.6, z: jz, yaw: pick * Math.PI });
        }
      }
    }
  }

  // B. Roadside Avenue Trees, Coconut Palms, Streetlamps, BEST Bus Shelters, Bollards & Kiosks
  const seenLampBuckets = new Set<string>();
  const seenShelterBuckets = new Set<string>();
  const seenKioskBuckets = new Set<string>();

  for (const r of roads) {
    if (r.isBridge) continue;
    if (
      r.roadClass !== 'primary' &&
      r.roadClass !== 'trunk' &&
      r.roadClass !== 'secondary' &&
      r.roadClass !== 'tertiary'
    ) {
      continue;
    }
    const style = ROAD_STYLES[r.roadClass];
    if (!style) continue;
    const isMajor = r.roadClass === 'primary' || r.roadClass === 'trunk' || r.roadClass === 'secondary';
    const lampEdge = style.widthM * 0.5 + 1.35;
    const propEdge = style.widthM * 0.5 + 2.95;

    let lampAccum = 0;
    let treeAccum = 0;
    let shelterAccum = 0;

    for (let i = 0; i < r.points.length - 1; i++) {
      const a = r.points[i];
      const b = r.points[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 6) continue;
      lampAccum += len;
      treeAccum += len;
      shelterAccum += len;

      const nx = -dz / len;
      const nz = dx / len;
      const mx = (a.x + b.x) * 0.5;
      const mz = (a.z + b.z) * 0.5;

      // Streetlights & kerb bollards (strictly outside ALL asphalt lanes, tracks, buildings & water)
      if (isMajor && lampAccum >= 52 && lampTransforms.length < MAX_LAMPS) {
        lampAccum = 0;
        const lx = mx + nx * lampEdge;
        const lz = mz + nz * lampEdge;
        const bk = `${Math.round(lx / 24)}:${Math.round(lz / 24)}`;
        if (
          !seenLampBuckets.has(bk) &&
          !hitsWater(lx, lz) &&
          !hitsAsphaltOrRail(lx, lz, 0.45) &&
          !hitsCollider(lx, lz, 1.3, allColliders)
        ) {
          seenLampBuckets.add(bk);
          const yaw = Math.atan2(nz, -nx);
          lampTransforms.push({ x: lx, z: lz, yaw });
          const bx = mx - nx * lampEdge;
          const bz = mz - nz * lampEdge;
          if (
            bollardTransforms.length < MAX_BOLLARDS &&
            hash2D(lx, lz) > 0.45 &&
            !hitsWater(bx, bz) &&
            !hitsAsphaltOrRail(bx, bz, 0.35) &&
            !hitsCollider(bx, bz, 0.95, allColliders)
          ) {
            bollardTransforms.push({ x: bx, z: bz });
          }
        }
      }

      // Avenue Palms & Canopy Trees on BOTH sides behind kerb
      if (treeAccum >= (isMajor ? 24 : 34)) {
        treeAccum = 0;
        for (const side of [-1, 1]) {
          if (treeTransforms.length >= MAX_TREES && palmTransforms.length >= MAX_PALMS) break;
          const tx = mx + nx * side * propEdge;
          const tz = mz + nz * side * propEdge;
          if (!canPlaceVeg(tx, tz, 11, 1.8, 0.25)) continue;
          const roll = hash2D(tx * 0.7, tz * 0.4);
          if ((isMajor || roll < 0.46) && palmTransforms.length < MAX_PALMS) {
            palmTransforms.push({
              x: tx,
              z: tz,
              scale: 0.94 + roll * 0.52,
              yaw: roll * Math.PI * 2,
            });
          } else if (treeTransforms.length < MAX_TREES) {
            treeTransforms.push({
              x: tx,
              z: tz,
              scale: 0.86 + roll * 0.44,
              yaw: roll * Math.PI * 2,
            });
          }
        }
      }

      // Occasional BEST Bus Shelter, Chai Tapri, Handcart Thela, Parked Scooters & Municipal Bins along footpath
      if (shelterAccum >= (isMajor ? 36 : 48)) {
        shelterAccum = 0;
        const sideSign = hash2D(mx * 0.5, mz * 0.5) > 0.5 ? 1 : -1;
        const sx = mx + nx * sideSign * (propEdge + 0.55);
        const sz = mz + nz * sideSign * (propEdge + 0.55);
        const bk = `${Math.round(sx / 22)}:${Math.round(sz / 22)}`;
        const roll = hash2D(sx, sz);
        const nearVeg =
          treeTransforms.some((t) => (t.x - sx) * (t.x - sx) + (t.z - sz) * (t.z - sz) < 3.4 * 3.4) ||
          palmTransforms.some((p) => (p.x - sx) * (p.x - sx) + (p.z - sz) * (p.z - sz) < 3.4 * 3.4);
        if (
          !nearVeg &&
          !seenShelterBuckets.has(bk) &&
          !hitsWater(sx, sz) &&
          !hitsRoadOrRail(sx, sz, 1.45) &&
          !hitsCollider(sx, sz, 1.95, allColliders)
        ) {
          seenShelterBuckets.add(bk);
          const yaw = Math.atan2(nx * -sideSign, nz * -sideSign);
          if (isMajor && roll < 0.22 && shelterTransforms.length < MAX_SHELTERS) {
            shelterTransforms.push({ x: sx, z: sz, yaw });
          } else if (roll < 0.48 && !seenKioskBuckets.has(bk) && kioskTransforms.length < MAX_KIOSKS) {
            seenKioskBuckets.add(bk);
            kioskTransforms.push({ x: sx, z: sz, yaw });
            if (binTransforms.length < MAX_BINS) {
              const bnx = sx + dx / len * 1.9;
              const bnz = sz + dz / len * 1.9;
              if (
                !hitsWater(bnx, bnz) &&
                !hitsAsphaltOrRail(bnx, bnz, 0.45) &&
                !hitsCollider(bnx, bnz, 0.75, allColliders)
              ) {
                binTransforms.push({ x: bnx, z: bnz });
              }
            }
          } else if (roll < 0.78 && thelaTransforms.length < MAX_THELAS) {
            thelaTransforms.push({ x: sx, z: sz, yaw: yaw + Math.PI * 0.5 });
            if (binTransforms.length < MAX_BINS) {
              const bnx = sx - (dx / len) * 1.5;
              const bnz = sz - (dz / len) * 1.5;
              if (
                !hitsWater(bnx, bnz) &&
                !hitsAsphaltOrRail(bnx, bnz, 0.45) &&
                !hitsCollider(bnx, bnz, 0.75, allColliders)
              ) {
                binTransforms.push({ x: bnx, z: bnz });
              }
            }
          } else if (scooterTransforms.length < MAX_SCOOTERS) {
            scooterTransforms.push({ x: sx, z: sz, yaw: yaw + (roll - 0.5) * 0.45 });
            const sc2x = sx + (dx / len) * 1.25;
            const sc2z = sz + (dz / len) * 1.25;
            if (
              scooterTransforms.length < MAX_SCOOTERS &&
              !hitsWater(sc2x, sc2z) &&
              !hitsAsphaltOrRail(sc2x, sc2z, 0.45) &&
              !hitsCollider(sc2x, sc2z, 0.95, allColliders)
            ) {
              scooterTransforms.push({ x: sc2x, z: sc2z, yaw: yaw + (roll - 0.4) * 0.5 });
            }
          }
        }
      }
    }
  }

  // C. Full-Tile Empty Lot / Courtyard Gap Filler (even 42m grid across ALL 2.3km x 2.3km!)
  if (tileBounds) {
    const gapStep = 42;
    const cols = Math.max(1, Math.floor((tileBounds.maxX - tileBounds.minX - 20) / gapStep));
    const rows = Math.max(1, Math.floor((tileBounds.maxZ - tileBounds.minZ - 20) / gapStep));
    // Stride across the grid evenly so greenery never clusters in one corner
    for (let rIdx = 0; rIdx < rows; rIdx++) {
      const z = tileBounds.minZ + 18 + rIdx * gapStep;
      for (let cIdx = 0; cIdx < cols; cIdx++) {
        if (
          treeTransforms.length >= MAX_TREES &&
          palmTransforms.length >= MAX_PALMS &&
          shrubTransforms.length >= MAX_SHRUBS
        ) {
          break;
        }
        const x = tileBounds.minX + 18 + cIdx * gapStep;
        const jx = x + (hash2D(x * 0.13, z * 0.17) - 0.5) * 20;
        const jz = z + (hash2D(z * 0.19, x * 0.11) - 0.5) * 20;
        if (!canPlaceVeg(jx, jz, 18, 2.8, 1.4)) continue;

        const r = hash2D(jx, jz);
        if (r < 0.24 && palmTransforms.length < MAX_PALMS) {
          palmTransforms.push({
            x: jx,
            z: jz,
            scale: 0.92 + r * 1.15,
            yaw: r * Math.PI * 2,
          });
        } else if (r < 0.68 && treeTransforms.length < MAX_TREES) {
          treeTransforms.push({
            x: jx,
            z: jz,
            scale: 0.88 + r * 0.52,
            yaw: r * Math.PI * 2,
          });
        } else if (shrubTransforms.length < MAX_SHRUBS) {
          shrubTransforms.push({
            x: jx,
            z: jz,
            scale: 0.95 + r * 0.48,
            yaw: r * Math.PI * 2,
          });
        }
      }
    }
  }

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const softShadows: Array<{ x: number; z: number; sx: number; sz: number; yaw: number }> = [];

  // Populate InstancedMeshes
  if (treeTransforms.length > 0) {
    const trunks = new THREE.InstancedMesh(
      materials.trunkGeo,
      materials.trunkMat,
      treeTransforms.length,
    );
    const crowns = new THREE.InstancedMesh(
      materials.canopyGeo,
      materials.foliageMat,
      treeTransforms.length,
    );
    const treePlanters = new THREE.InstancedMesh(
      materials.treePlanterGeo,
      materials.planterStoneMat,
      treeTransforms.length,
    );
    const treeGrass = new THREE.InstancedMesh(
      materials.treeGrassGeo,
      materials.shrubMat,
      treeTransforms.length,
    );
    treeTransforms.forEach((tr, i) => {
      dummy.position.set(tr.x, 0, tr.z);
      dummy.rotation.set(0, tr.yaw, 0);
      dummy.scale.set(tr.scale, tr.scale, tr.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      crowns.setMatrixAt(i, dummy.matrix);
      treePlanters.setMatrixAt(i, dummy.matrix);
      treeGrass.setMatrixAt(i, dummy.matrix);
      tint.setHSL(0.24 + (i % 6) * 0.015, 0.16, 0.8 + (i % 4) * 0.055);
      crowns.setColorAt(i, tint);
      tint.setHSL(0.27, 0.22, 0.72 + (i % 3) * 0.05);
      treeGrass.setColorAt(i, tint);
      propColliders.push({ x: tr.x, z: tr.z, radiusM: Math.max(0.45, 0.56 * tr.scale) });
      softShadows.push({ x: tr.x + 0.85 * tr.scale, z: tr.z + 0.55 * tr.scale, sx: 8.6 * tr.scale, sz: 7.8 * tr.scale, yaw: tr.yaw });
    });
    trunks.castShadow = true;
    trunks.receiveShadow = true;
    crowns.castShadow = true;
    crowns.receiveShadow = true;
    treePlanters.receiveShadow = true;
    treeGrass.receiveShadow = true;
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;
    treePlanters.instanceMatrix.needsUpdate = true;
    treeGrass.instanceMatrix.needsUpdate = true;
    if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
    if (treeGrass.instanceColor) treeGrass.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    crowns.computeBoundingSphere();
    treePlanters.computeBoundingSphere();
    treeGrass.computeBoundingSphere();
    group.add(treePlanters, treeGrass, trunks, crowns);
  }

  if (palmTransforms.length > 0) {
    const pTrunks = new THREE.InstancedMesh(
      materials.palmTrunkGeo,
      materials.palmTrunkMat,
      palmTransforms.length,
    );
    const pCrowns = new THREE.InstancedMesh(
      materials.palmCrownGeo,
      materials.palmFrondMat,
      palmTransforms.length,
    );
    const pPlanters = new THREE.InstancedMesh(
      materials.treePlanterGeo,
      materials.planterStoneMat,
      palmTransforms.length,
    );
    const pGrass = new THREE.InstancedMesh(
      materials.treeGrassGeo,
      materials.shrubMat,
      palmTransforms.length,
    );
    palmTransforms.forEach((tr, i) => {
      dummy.position.set(tr.x, 0, tr.z);
      dummy.rotation.set(0, tr.yaw, 0);
      dummy.scale.set(tr.scale, tr.scale, tr.scale);
      dummy.updateMatrix();
      pTrunks.setMatrixAt(i, dummy.matrix);
      pCrowns.setMatrixAt(i, dummy.matrix);
      pPlanters.setMatrixAt(i, dummy.matrix);
      pGrass.setMatrixAt(i, dummy.matrix);
      tint.setHSL(0.28 + (i % 4) * 0.018, 0.14, 0.84 + (i % 3) * 0.05);
      pCrowns.setColorAt(i, tint);
      tint.setHSL(0.27, 0.22, 0.72 + (i % 3) * 0.05);
      pGrass.setColorAt(i, tint);
      propColliders.push({ x: tr.x, z: tr.z, radiusM: Math.max(0.36, 0.44 * tr.scale) });
      softShadows.push({ x: tr.x + 1.15 * tr.scale, z: tr.z + 0.72 * tr.scale, sx: 6.2 * tr.scale, sz: 5.4 * tr.scale, yaw: tr.yaw });
    });
    pTrunks.castShadow = true;
    pTrunks.receiveShadow = true;
    pCrowns.castShadow = true;
    pCrowns.receiveShadow = true;
    pPlanters.receiveShadow = true;
    pGrass.receiveShadow = true;
    pTrunks.instanceMatrix.needsUpdate = true;
    pCrowns.instanceMatrix.needsUpdate = true;
    pPlanters.instanceMatrix.needsUpdate = true;
    pGrass.instanceMatrix.needsUpdate = true;
    if (pCrowns.instanceColor) pCrowns.instanceColor.needsUpdate = true;
    if (pGrass.instanceColor) pGrass.instanceColor.needsUpdate = true;
    pTrunks.computeBoundingSphere();
    pCrowns.computeBoundingSphere();
    pPlanters.computeBoundingSphere();
    pGrass.computeBoundingSphere();
    group.add(pPlanters, pGrass, pTrunks, pCrowns);
  }

  if (shrubTransforms.length > 0) {
    const shrubs = new THREE.InstancedMesh(
      materials.shrubGeo,
      materials.shrubMat,
      shrubTransforms.length,
    );
    const planters = new THREE.InstancedMesh(
      materials.planterGeo,
      materials.planterStoneMat,
      shrubTransforms.length,
    );
    shrubTransforms.forEach((tr, i) => {
      dummy.position.set(tr.x, 0, tr.z);
      dummy.rotation.set(0, tr.yaw, 0);
      dummy.scale.set(tr.scale, tr.scale, tr.scale);
      dummy.updateMatrix();
      shrubs.setMatrixAt(i, dummy.matrix);
      planters.setMatrixAt(i, dummy.matrix);
      tint.setHSL(0.31 + (i % 5) * 0.02, 0.5, 0.36 + (i % 3) * 0.04);
      shrubs.setColorAt(i, tint);
      propColliders.push({ x: tr.x, z: tr.z, radiusM: Math.max(0.75, 0.9 * tr.scale) });
    });
    shrubs.castShadow = true;
    shrubs.receiveShadow = true;
    planters.receiveShadow = true;
    shrubs.instanceMatrix.needsUpdate = true;
    planters.instanceMatrix.needsUpdate = true;
    if (shrubs.instanceColor) shrubs.instanceColor.needsUpdate = true;
    shrubs.computeBoundingSphere();
    planters.computeBoundingSphere();
    group.add(planters, shrubs);
  }

  if (lampTransforms.length > 0) {
    const poles = new THREE.InstancedMesh(
      materials.lampPoleGeo,
      materials.poleMat,
      lampTransforms.length,
    );
    const bulbs = new THREE.InstancedMesh(
      materials.lampBulbGeo,
      materials.lampGlowMat,
      lampTransforms.length,
    );
    const halos = new THREE.InstancedMesh(
      materials.lampHaloGeo,
      materials.lampHaloMat,
      lampTransforms.length,
    );
    const pools = new THREE.InstancedMesh(
      materials.lampPoolGeo,
      materials.lampPoolMat,
      lampTransforms.length,
    );
    lampTransforms.forEach((lp, i) => {
      dummy.position.set(lp.x, 0, lp.z);
      dummy.rotation.set(0, lp.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poles.setMatrixAt(i, dummy.matrix);
      bulbs.setMatrixAt(i, dummy.matrix);
      halos.setMatrixAt(i, dummy.matrix);
      pools.setMatrixAt(i, dummy.matrix);
      propColliders.push({ x: lp.x, z: lp.z, radiusM: 0.25 });
    });
    poles.castShadow = false;
    poles.instanceMatrix.needsUpdate = true;
    bulbs.instanceMatrix.needsUpdate = true;
    halos.instanceMatrix.needsUpdate = true;
    pools.instanceMatrix.needsUpdate = true;
    poles.computeBoundingSphere();
    bulbs.computeBoundingSphere();
    halos.computeBoundingSphere();
    pools.computeBoundingSphere();
    group.add(poles, bulbs, halos, pools);
  }

  if (shelterTransforms.length > 0) {
    const frames = new THREE.InstancedMesh(
      materials.busShelterFrameGeo,
      materials.poleMat,
      shelterTransforms.length,
    );
    const roofs = new THREE.InstancedMesh(
      materials.busShelterRoofGeo,
      materials.busRedMat,
      shelterTransforms.length,
    );
    shelterTransforms.forEach((s, i) => {
      dummy.position.set(s.x, 0, s.z);
      dummy.rotation.set(0, s.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      frames.setMatrixAt(i, dummy.matrix);
      roofs.setMatrixAt(i, dummy.matrix);
      propColliders.push({ x: s.x, z: s.z, radiusM: 1.75 });
      softShadows.push({ x: s.x + 0.35, z: s.z + 0.25, sx: 5.2, sz: 3.1, yaw: s.yaw });
    });
    frames.castShadow = true;
    frames.receiveShadow = true;
    roofs.castShadow = true;
    roofs.receiveShadow = true;
    frames.instanceMatrix.needsUpdate = true;
    roofs.instanceMatrix.needsUpdate = true;
    frames.computeBoundingSphere();
    roofs.computeBoundingSphere();
    group.add(frames, roofs);
  }

  if (benchTransforms.length > 0) {
    const benches = new THREE.InstancedMesh(
      materials.benchGeo,
      materials.benchWoodMat,
      benchTransforms.length,
    );
    benchTransforms.forEach((b, i) => {
      dummy.position.set(b.x, 0, b.z);
      dummy.rotation.set(0, b.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      benches.setMatrixAt(i, dummy.matrix);
      propColliders.push({ x: b.x, z: b.z, radiusM: 0.72 });
    });
    benches.castShadow = true;
    benches.receiveShadow = true;
    benches.instanceMatrix.needsUpdate = true;
    benches.computeBoundingSphere();
    group.add(benches);
  }

  if (bollardTransforms.length > 0) {
    const bollards = new THREE.InstancedMesh(
      materials.bollardGeo,
      materials.poleMat,
      bollardTransforms.length,
    );
    bollardTransforms.forEach((b, i) => {
      dummy.position.set(b.x, 0, b.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bollards.setMatrixAt(i, dummy.matrix);
      propColliders.push({ x: b.x, z: b.z, radiusM: 0.22 });
    });
    bollards.castShadow = false;
    bollards.instanceMatrix.needsUpdate = true;
    bollards.computeBoundingSphere();
    group.add(bollards);
  }

  if (kioskTransforms.length > 0) {
    const bases = new THREE.InstancedMesh(
      materials.kioskBaseGeo,
      materials.planterStoneMat,
      kioskTransforms.length,
    );
    const awnings = new THREE.InstancedMesh(
      materials.kioskRoofGeo,
      materials.kioskAwningMat,
      kioskTransforms.length,
    );
    kioskTransforms.forEach((k, i) => {
      dummy.position.set(k.x, 0, k.z);
      dummy.rotation.set(0, k.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bases.setMatrixAt(i, dummy.matrix);
      awnings.setMatrixAt(i, dummy.matrix);
      // Vibrant authentic Mumbai tarpaulin awnings (saffron, royal blue, emerald green, crimson)
      const awningPalette = [0xf59e0b, 0x0284c7, 0xdc2626, 0x16a34a, 0xea580c];
      tint.setHex(awningPalette[i % awningPalette.length]);
      awnings.setColorAt(i, tint);
      propColliders.push({ x: k.x, z: k.z, radiusM: 1.45 });
      softShadows.push({ x: k.x + 0.3, z: k.z + 0.22, sx: 4.1, sz: 3.4, yaw: k.yaw });
    });
    bases.castShadow = true;
    bases.receiveShadow = true;
    awnings.castShadow = true;
    awnings.receiveShadow = true;
    bases.instanceMatrix.needsUpdate = true;
    awnings.instanceMatrix.needsUpdate = true;
    if (awnings.instanceColor) awnings.instanceColor.needsUpdate = true;
    bases.computeBoundingSphere();
    awnings.computeBoundingSphere();
    group.add(bases, awnings);
  }

  if (thelaTransforms.length > 0) {
    const frames = new THREE.InstancedMesh(
      materials.thelaFrameGeo,
      materials.thelaWoodMat,
      thelaTransforms.length,
    );
    const produce = new THREE.InstancedMesh(
      materials.thelaProduceGeo,
      materials.thelaProduceMat,
      thelaTransforms.length,
    );
    const awnings = new THREE.InstancedMesh(
      materials.thelaAwningGeo,
      materials.kioskAwningMat,
      thelaTransforms.length,
    );
    const prodPalette = [0xf97316, 0x16a34a, 0xdc2626, 0xeab308, 0x84cc16];
    const tarpPalette = [0x0284c7, 0xea580c, 0x15803d, 0xb91c1c, 0xf59e0b];
    thelaTransforms.forEach((th, i) => {
      dummy.position.set(th.x, 0, th.z);
      dummy.rotation.set(0, th.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      frames.setMatrixAt(i, dummy.matrix);
      produce.setMatrixAt(i, dummy.matrix);
      awnings.setMatrixAt(i, dummy.matrix);
      tint.setHex(prodPalette[i % prodPalette.length]);
      produce.setColorAt(i, tint);
      tint.setHex(tarpPalette[i % tarpPalette.length]);
      awnings.setColorAt(i, tint);
      propColliders.push({ x: th.x, z: th.z, radiusM: 1.05 });
      softShadows.push({ x: th.x + 0.22, z: th.z + 0.16, sx: 2.9, sz: 2.2, yaw: th.yaw });
    });
    frames.castShadow = true;
    frames.receiveShadow = true;
    produce.castShadow = false;
    awnings.castShadow = true;
    awnings.receiveShadow = true;
    frames.instanceMatrix.needsUpdate = true;
    produce.instanceMatrix.needsUpdate = true;
    awnings.instanceMatrix.needsUpdate = true;
    if (produce.instanceColor) produce.instanceColor.needsUpdate = true;
    if (awnings.instanceColor) awnings.instanceColor.needsUpdate = true;
    frames.computeBoundingSphere();
    produce.computeBoundingSphere();
    awnings.computeBoundingSphere();
    group.add(frames, produce, awnings);
  }

  if (scooterTransforms.length > 0) {
    const bodies = new THREE.InstancedMesh(
      materials.scooterBodyGeo,
      materials.scooterBodyMat,
      scooterTransforms.length,
    );
    const trim = new THREE.InstancedMesh(
      materials.scooterWheelGeo,
      materials.scooterDarkMat,
      scooterTransforms.length,
    );
    const scPalette = [0xe2e8f0, 0x1e3a8a, 0xb91c1c, 0x334155, 0x0f766e, 0xd97706];
    scooterTransforms.forEach((sc, i) => {
      dummy.position.set(sc.x, 0, sc.z);
      dummy.rotation.set(0, sc.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bodies.setMatrixAt(i, dummy.matrix);
      trim.setMatrixAt(i, dummy.matrix);
      tint.setHex(scPalette[i % scPalette.length]);
      bodies.setColorAt(i, tint);
      propColliders.push({ x: sc.x, z: sc.z, radiusM: 0.65 });
      softShadows.push({ x: sc.x + 0.12, z: sc.z + 0.08, sx: 1.35, sz: 2.45, yaw: sc.yaw });
    });
    bodies.castShadow = true;
    bodies.receiveShadow = true;
    trim.castShadow = false;
    bodies.instanceMatrix.needsUpdate = true;
    trim.instanceMatrix.needsUpdate = true;
    if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
    bodies.computeBoundingSphere();
    trim.computeBoundingSphere();
    group.add(bodies, trim);
  }

  if (binTransforms.length > 0) {
    const bins = new THREE.InstancedMesh(
      materials.streetBinGeo,
      materials.streetBinMat,
      binTransforms.length,
    );
    const binPalette = [0x0284c7, 0x16a34a, 0xea580c];
    binTransforms.forEach((bn, i) => {
      dummy.position.set(bn.x, 0, bn.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bins.setMatrixAt(i, dummy.matrix);
      tint.setHex(binPalette[i % binPalette.length]);
      bins.setColorAt(i, tint);
      propColliders.push({ x: bn.x, z: bn.z, radiusM: 0.32 });
    });
    bins.castShadow = false;
    bins.instanceMatrix.needsUpdate = true;
    if (bins.instanceColor) bins.instanceColor.needsUpdate = true;
    bins.computeBoundingSphere();
    group.add(bins);
  }

  // Batched soft feathered ground shadows for trees, palms, shelters, kiosks, thelas, and scooters
  if (softShadows.length > 0) {
    const { unitPlaneGeo, canopyMat } = getSoftContactShadowMaterials();
    const shadowMesh = new THREE.InstancedMesh(unitPlaneGeo, canopyMat, softShadows.length);
    shadowMesh.name = 'street-props-soft-shadows';
    softShadows.forEach((sh, i) => {
      dummy.position.set(sh.x, 0.036, sh.z);
      dummy.rotation.set(0, sh.yaw, 0);
      dummy.scale.set(sh.sx, 1, sh.sz);
      dummy.updateMatrix();
      shadowMesh.setMatrixAt(i, dummy.matrix);
    });
    shadowMesh.instanceMatrix.needsUpdate = true;
    shadowMesh.computeBoundingSphere();
    group.add(shadowMesh);
  }

  return { group, propColliders };
}
