import * as THREE from 'three';
import churchgateFacadeUrl from '../assets/images/churchgate_facade_1797936624762.jpg';
import csmtFacadeUrl from '../assets/images/csmt_facade_1797936626291.jpg';
import stationRoofUrl from '../assets/images/mumbai_station_roof_1797936626963.jpg';
import {
  computeFobOffsetsZ,
  computePlatformSideLayout,
  computeStationYardDecks,
  FOB_DECK_Y_M,
  PLATFORM_DECK_HEIGHT_M,
  TRACK_CENTER_LEFT_M,
  TRACK_CENTER_RIGHT_M,
  type PlatformPlacementMode,
  type StationSpec,
} from '../map/stationLogic';
import { mergeStaticMeshesByMaterial } from '../utils/mergeStaticMeshes';
import {
  buildExtraIslandDeckGroup,
  buildFobDeckStairGroup,
  buildMultiPlatformTerminusExtras,
  buildStaticBayTrackGroup,
  type ExtraDeckHandle,
} from './StationYardBuilder';

export interface BuiltStationSideHandle {
  side: -1 | 1;
  fullGroup: THREE.Group;
  slimGroup: THREE.Group;
  /** World-space sample points along the OUTER edge of the full-width platform. */
  outerSamplePoints: Array<{ x: number; z: number }>;
  /** World-space sample points along the OUTER edge of the slim island platform. */
  slimSamplePoints: Array<{ x: number; z: number }>;
  /** World-space sample points along the INNER boarding edge next to the rail track. */
  innerSamplePoints: Array<{ x: number; z: number }>;
  /** Backwards-compatible wrapper for track-only sync callers. */
  setSlimMode: (useSlim: boolean) => void;
  /** Updates platform visibility/width so concrete slabs never clip roads or adjacent tracks. */
  setPlacementMode: (mode: PlatformPlacementMode) => void;
}

export interface BuiltStationResult {
  group: THREE.Group;
  sides: BuiltStationSideHandle[];
  extraDecks: ExtraDeckHandle[];
  /** Re-spans the elevated FOB bridge decks cleanly across all currently visible platform decks. */
  refreshYardSpan: () => void;
}

export class StationMaterialLibrary {
  readonly platformDeckMat: THREE.MeshStandardMaterial;
  readonly platformSideMat: THREE.MeshStandardMaterial;
  readonly platformPlinthMat: THREE.MeshStandardMaterial;
  readonly safetyYellowMat: THREE.MeshStandardMaterial;
  readonly canopyRoofMat: THREE.MeshStandardMaterial;
  readonly trainShedRoofMat: THREE.MeshStandardMaterial;
  readonly steelDarkMat: THREE.MeshStandardMaterial;
  readonly steelTrussMat: THREE.MeshStandardMaterial;
  readonly fobFloorMat: THREE.MeshStandardMaterial;
  readonly fobMeshWallMat: THREE.MeshStandardMaterial;
  readonly bufferRedMat: THREE.MeshStandardMaterial;
  readonly bufferWhiteMat: THREE.MeshStandardMaterial;
  readonly lampGlowMat: THREE.MeshBasicMaterial;
  readonly stainlessMat: THREE.MeshStandardMaterial;
  readonly binGreenMat: THREE.MeshStandardMaterial;
  readonly binBlueMat: THREE.MeshStandardMaterial;
  readonly kioskCreamMat: THREE.MeshStandardMaterial;
  readonly kioskAwningMat: THREE.MeshStandardMaterial;
  readonly heritageStoneMat: THREE.MeshStandardMaterial;
  readonly heritageTrimMat: THREE.MeshStandardMaterial;
  readonly heritageDomeMat: THREE.MeshStandardMaterial;
  readonly heritageFacadeMat: THREE.MeshStandardMaterial;
  readonly artDecoCreamMat: THREE.MeshStandardMaterial;
  readonly artDecoTealMat: THREE.MeshStandardMaterial;
  readonly artDecoFacadeMat: THREE.MeshStandardMaterial;
  readonly glassSkylightMat: THREE.MeshStandardMaterial;
  readonly goldFinialMat: THREE.MeshStandardMaterial;
  readonly clockMat: THREE.MeshBasicMaterial;
  readonly pillarWRMat: THREE.MeshStandardMaterial;
  readonly pillarCRMat: THREE.MeshStandardMaterial;
  readonly ballastMat: THREE.MeshStandardMaterial;
  readonly sleeperMat: THREE.MeshStandardMaterial;
  readonly railSteelMat: THREE.MeshStandardMaterial;

  private readonly signCache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly ledCache = new Map<string, THREE.MeshBasicMaterial>();
  private readonly pfCache = new Map<string, THREE.MeshStandardMaterial>();
  private readonly textures: THREE.Texture[] = [];
  private readonly loader = new THREE.TextureLoader();

  constructor() {
    const deckTex = this.createConcreteDeckTexture();
    const deckBump = this.createConcreteBumpTexture();
    const roofTex = this.loadHostedTexture(stationRoofUrl, true, 3, 14);
    const shedRoofTex = this.loadHostedTexture(stationRoofUrl, true, 4, 16);
    const churchgateTex = this.loadHostedTexture(churchgateFacadeUrl, false, 1, 1);
    const csmtTex = this.loadHostedTexture(csmtFacadeUrl, false, 1, 1);
    const fobMeshTex = this.createFobLouverTexture();
    this.textures.push(deckTex, deckBump, fobMeshTex);

    this.platformDeckMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: deckTex,
      bumpMap: deckBump,
      bumpScale: 0.035,
      roughness: 0.86,
      metalness: 0.04,
    });
    this.platformSideMat = new THREE.MeshStandardMaterial({
      color: 0x4b5563,
      bumpMap: deckBump,
      bumpScale: 0.04,
      roughness: 0.92,
      metalness: 0.04,
    });
    this.platformPlinthMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.9,
      metalness: 0.06,
    });
    this.safetyYellowMat = new THREE.MeshStandardMaterial({
      color: 0xeab308,
      roughness: 0.58,
      metalness: 0.05,
    });
    // Use pure white base color whenever a texture map is bound so texture is never darkened!
    this.canopyRoofMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: roofTex,
      roughness: 0.56,
      metalness: 0.38,
      side: THREE.DoubleSide,
    });
    this.trainShedRoofMat = new THREE.MeshStandardMaterial({
      color: 0xe8edf2,
      map: shedRoofTex,
      roughness: 0.58,
      metalness: 0.4,
      side: THREE.DoubleSide,
    });
    this.steelDarkMat = new THREE.MeshStandardMaterial({
      color: 0x26313f,
      roughness: 0.48,
      metalness: 0.58,
    });
    this.steelTrussMat = new THREE.MeshStandardMaterial({
      color: 0x3b4858,
      roughness: 0.52,
      metalness: 0.52,
    });
    this.fobFloorMat = new THREE.MeshStandardMaterial({
      color: 0x6b7280,
      roughness: 0.86,
      metalness: 0.1,
    });
    this.fobMeshWallMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: fobMeshTex,
      transparent: true,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
      roughness: 0.55,
      metalness: 0.45,
    });
    this.bufferRedMat = new THREE.MeshStandardMaterial({
      color: 0xb91c1c,
      roughness: 0.46,
      metalness: 0.3,
    });
    this.bufferWhiteMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.5,
      metalness: 0.12,
    });
    this.lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xfff7dc });
    this.stainlessMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.28,
      metalness: 0.82,
    });
    this.binGreenMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.52 });
    this.binBlueMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.52 });
    this.kioskCreamMat = new THREE.MeshStandardMaterial({ color: 0xf3e8d2, roughness: 0.78 });
    this.kioskAwningMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.58 });
    this.heritageStoneMat = new THREE.MeshStandardMaterial({
      color: 0xc9a876,
      roughness: 0.86,
      metalness: 0.04,
    });
    this.heritageTrimMat = new THREE.MeshStandardMaterial({
      color: 0x8f6f47,
      roughness: 0.82,
      metalness: 0.06,
    });
    this.heritageDomeMat = new THREE.MeshStandardMaterial({
      color: 0x9d7f59,
      roughness: 0.7,
      metalness: 0.16,
    });
    this.heritageFacadeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: csmtTex,
      roughness: 0.82,
      metalness: 0.04,
    });
    this.artDecoCreamMat = new THREE.MeshStandardMaterial({
      color: 0xe6dfd1,
      roughness: 0.78,
      metalness: 0.04,
    });
    this.artDecoTealMat = new THREE.MeshStandardMaterial({
      color: 0x2c6e6a,
      roughness: 0.52,
      metalness: 0.18,
    });
    this.artDecoFacadeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: churchgateTex,
      roughness: 0.74,
      metalness: 0.05,
    });
    this.glassSkylightMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.2,
      metalness: 0.25,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
    });
    this.goldFinialMat = new THREE.MeshStandardMaterial({
      color: 0xd4a437,
      roughness: 0.3,
      metalness: 0.85,
    });
    this.clockMat = new THREE.MeshBasicMaterial({ map: this.createClockTexture() });
    this.pillarWRMat = new THREE.MeshStandardMaterial({
      color: 0x1e5c57,
      roughness: 0.5,
      metalness: 0.36,
    });
    this.pillarCRMat = new THREE.MeshStandardMaterial({
      color: 0x6b2020,
      roughness: 0.5,
      metalness: 0.36,
    });
    this.ballastMat = new THREE.MeshStandardMaterial({
      color: 0x5c5850,
      roughness: 0.96,
      metalness: 0.02,
    });
    this.sleeperMat = new THREE.MeshStandardMaterial({
      color: 0x8b867d,
      roughness: 0.92,
      metalness: 0.04,
    });
    this.railSteelMat = new THREE.MeshStandardMaterial({
      color: 0x6b7280,
      roughness: 0.34,
      metalness: 0.82,
    });
  }

  private loadHostedTexture(
    url: string,
    repeat: boolean,
    repeatX: number,
    repeatY: number,
  ): THREE.Texture {
    const tex = this.loader.load(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    if (repeat) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
    } else {
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
    }
    this.textures.push(tex);
    return tex;
  }

  private createConcreteDeckTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#9ca3af';
      ctx.fillRect(0, 0, 256, 256);
      // Warm Kota-stone alternating tiles common on Mumbai platforms
      for (let gx = 0; gx < 4; gx++) {
        for (let gy = 0; gy < 4; gy++) {
          const shade = ((gx * 7 + gy * 13) % 5) * 4 - 8;
          ctx.fillStyle = `rgb(${156 + shade}, ${158 + shade}, ${154 + shade})`;
          ctx.fillRect(gx * 64 + 1, gy * 64 + 1, 62, 62);
        }
      }
      ctx.strokeStyle = 'rgba(51, 65, 85, 0.34)';
      ctx.lineWidth = 2;
      for (let i = 0; i <= 256; i += 64) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, 256);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(256, i);
        ctx.stroke();
      }
      for (let i = 0; i < 650; i++) {
        const sx = (i * 73 + 19) % 256;
        const sy = (i * 137 + 41) % 256;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(30,41,59,0.12)';
        ctx.fillRect(sx, sy, 2, 2);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 24);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  private createConcreteBumpTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 900; i++) {
        const x = (i * 43 + 11) % 128;
        const y = (i * 89 + 7) % 128;
        const v = 90 + ((i * 31) % 75);
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x, y, 2, 2);
      }
      ctx.strokeStyle = '#383838';
      ctx.lineWidth = 2;
      for (let p = 0; p <= 128; p += 32) {
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, 128);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, p);
        ctx.lineTo(128, p);
        ctx.stroke();
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 24);
    return tex;
  }

  private createFobLouverTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 256, 128);
      // Lower solid parapet kickboard
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, 88, 256, 40);
      // Top steel chord
      ctx.fillStyle = '#26313f';
      ctx.fillRect(0, 0, 256, 10);
      // Vertical truss posts + diagonal cross bracing
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 6;
      for (let x = 0; x <= 256; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 128);
        ctx.stroke();
        if (x < 256) {
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(x, 8);
          ctx.lineTo(x + 32, 90);
          ctx.moveTo(x + 32, 8);
          ctx.lineTo(x, 90);
          ctx.stroke();
          ctx.lineWidth = 6;
        }
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.repeat.set(4, 1);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createClockTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#fefce8';
      ctx.beginPath();
      ctx.arc(64, 64, 60, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 6;
      ctx.stroke();
      for (let h = 0; h < 12; h++) {
        const ang = (h / 12) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(64 + Math.sin(ang) * 44, 64 - Math.cos(ang) * 44);
        ctx.lineTo(64 + Math.sin(ang) * 53, 64 - Math.cos(ang) * 53);
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(64, 64);
      ctx.lineTo(64 + 26, 64 - 16);
      ctx.stroke();
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(64, 64);
      ctx.lineTo(64 - 6, 64 - 38);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.textures.push(tex);
    return tex;
  }

  getStationSignMaterial(stationName: string, subLabel: string): THREE.MeshStandardMaterial {
    const key = `${stationName}|${subLabel}`;
    const cached = this.signCache.get(key);
    if (cached) return cached;

    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#eab308';
      ctx.fillRect(0, 0, 512, 128);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, 502, 118);
      ctx.fillStyle = '#020617';
      ctx.font = 'bold 42px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(stationName.toUpperCase(), 256, 52);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 21px sans-serif';
      ctx.fillText(subLabel.toUpperCase(), 256, 94);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    this.textures.push(tex);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.78, metalness: 0.02 });
    this.signCache.set(key, mat);
    return mat;
  }

  getLedIndicatorMaterial(text: string): THREE.MeshBasicMaterial {
    const cached = this.ledCache.get(text);
    if (cached) return cached;

    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 96;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#090f1d';
      ctx.fillRect(0, 0, 512, 96);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 5;
      ctx.strokeRect(2, 2, 508, 92);
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 34px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text.toUpperCase(), 256, 36);
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 22px monospace';
      ctx.fillText('ARRIVING · 2 MIN', 256, 70);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.textures.push(tex);
    const mat = new THREE.MeshBasicMaterial({ map: tex });
    this.ledCache.set(text, mat);
    return mat;
  }

  getPlatformNumberMaterial(label: string): THREE.MeshStandardMaterial {
    const cached = this.pfCache.get(label);
    if (cached) return cached;

    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 96;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#1e3a8a';
      ctx.fillRect(0, 0, 160, 96);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, 154, 90);
      ctx.fillStyle = '#facc15';
      ctx.font = 'bold 42px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 80, 48);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.textures.push(tex);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45 });
    this.pfCache.set(label, mat);
    return mat;
  }

  dispose(): void {
    for (const tex of this.textures) tex.dispose();
    for (const m of this.signCache.values()) m.dispose();
    for (const m of this.ledCache.values()) m.dispose();
    for (const m of this.pfCache.values()) m.dispose();
  }
}

/**
 * Builds a realistic pitched gable corrugated steel canopy roof segment with plumb H-columns,
 * horizontal truss purlins, eaves fascia, and warm tube lighting.
 */
function buildGableCanopySegment(
  g: THREE.Group,
  centerX: number,
  innerEdgeX: number,
  side: -1 | 1,
  w: number,
  h: number,
  s0: number,
  s1: number,
  mats: StationMaterialLibrary,
  pillarMat: THREE.MeshStandardMaterial,
  isSlim: boolean,
): void {
  const segLen = s1 - s0;
  const segMid = (s0 + s1) * 0.5;
  const canopyW = w + 0.55;
  const eavesY = 4.55;
  const ridgeRise = isSlim ? 0.58 : 0.85;
  const halfSpan = canopyW * 0.5;
  const slopeLen = Math.hypot(halfSpan, ridgeRise);
  const slopeAngle = Math.atan2(ridgeRise, halfSpan);
  const roofCenterX = centerX - side * 0.08;

  // Dual pitched corrugated steel roof slopes (authentic Mumbai suburban platform shed)
  for (const s of [-1, 1] as const) {
    const slopeGeo = new THREE.BoxGeometry(slopeLen + 0.14, 0.08, segLen);
    const slope = new THREE.Mesh(slopeGeo, mats.canopyRoofMat);
    slope.position.set(roofCenterX + s * (halfSpan * 0.5), eavesY + ridgeRise * 0.5, segMid);
    slope.rotation.z = -s * slopeAngle;
    slope.castShadow = true;
    slope.receiveShadow = true;
    g.add(slope);
  }

  // Steel ridge cap beam running entire length
  const ridge = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.14, segLen + 0.1),
    mats.steelDarkMat,
  );
  ridge.position.set(roofCenterX, eavesY + ridgeRise + 0.03, segMid);
  g.add(ridge);

  // Subtle WR/CR painted eaves fascia valance strictly along boarding side
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.3, segLen), pillarMat);
  fascia.position.set(innerEdgeX + side * 0.08, eavesY - 0.1, segMid);
  g.add(fascia);

  // Outer gutter beam
  const gutter = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, segLen), mats.steelDarkMat);
  gutter.position.set(roofCenterX + side * (halfSpan - 0.05), eavesY - 0.04, segMid);
  g.add(gutter);

  // Plumb H-beam steel columns seated on chamfered concrete plinth bases inside platform deck
  const colX = isSlim ? centerX : centerX + side * (w * 0.14);
  const pCount = Math.max(2, Math.floor(segLen / 14) + 1);
  const colH = eavesY - h;

  for (let i = 0; i < pCount; i++) {
    const z = s0 + 1.4 + (i / (pCount - 1)) * Math.max(0.1, segLen - 2.8);

    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.42, 0.46),
      mats.platformPlinthMat,
    );
    plinth.position.set(colX, h + 0.21, z);
    g.add(plinth);

    const col = new THREE.Mesh(new THREE.BoxGeometry(0.22, colH, 0.22), mats.steelDarkMat);
    col.position.set(colX, h + colH * 0.5, z);
    col.castShadow = true;
    g.add(col);

    // Painted accent band at base of column
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1.15, 0.25), pillarMat);
    band.position.set(colX, h + 0.98, z);
    g.add(band);

    // Transverse steel roof truss tie-beam + slanted knee braces meeting column & tie-beam cleanly
    const tie = new THREE.Mesh(new THREE.BoxGeometry(canopyW - 0.2, 0.12, 0.12), mats.steelTrussMat);
    tie.position.set(roofCenterX, eavesY - 0.06, z);
    g.add(tie);

    const braceDx = 0.72;
    const braceDy = 0.72;
    const braceLen = Math.hypot(braceDx, braceDy);
    const braceAng = Math.atan2(braceDy, braceDx);
    for (const bs of [-1, 1] as const) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(braceLen, 0.085, 0.085), mats.steelTrussMat);
      // Runs from (colX, eavesY - 0.06 - braceDy) diagonally up-outward to (colX + bs * braceDx, eavesY - 0.06)
      brace.position.set(colX + bs * (braceDx * 0.5), eavesY - 0.06 - braceDy * 0.5, z);
      brace.rotation.z = bs * braceAng;
      g.add(brace);
    }

    // Center king-post vertical strut connecting tie-beam cleanly up into the ridge cap
    const kingPost = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, ridgeRise, 0.11),
      mats.steelTrussMat,
    );
    kingPost.position.set(roofCenterX, eavesY + ridgeRise * 0.5 - 0.03, z);
    g.add(kingPost);

    if (i < pCount - 1) {
      const nextZ = s0 + 1.4 + ((i + 1) / (pCount - 1)) * Math.max(0.1, segLen - 2.8);
      const lamp = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.06, Math.min(3.6, (nextZ - z) * 0.42)),
        mats.lampGlowMat,
      );
      lamp.position.set(roofCenterX, eavesY - 0.14, (z + nextZ) * 0.5);
      g.add(lamp);
    }
  }
}

function buildPlatformVariant(
  spec: StationSpec,
  side: -1 | 1,
  isSlim: boolean,
  mats: StationMaterialLibrary,
  pillarMat: THREE.MeshStandardMaterial,
  signMat: THREE.MeshStandardMaterial,
  ledMat: THREE.MeshBasicMaterial,
  pfMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const layout = computePlatformSideLayout(side, spec, isSlim);
  const g = new THREE.Group();
  const h = layout.heightM;
  const len = layout.lengthM;
  const w = layout.widthM;

  // Main Kota-stone concrete platform slab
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
  slab.position.set(layout.centerX, h * 0.5, 0);
  slab.receiveShadow = true;
  slab.castShadow = true;
  g.add(slab);

  // Clean recessed coping stone along boarding edge
  const coping = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, len), mats.bufferWhiteMat);
  coping.position.set(layout.innerEdgeX + side * 0.21, h - 0.04, 0);
  g.add(coping);

  // Yellow tactile safety line along entire boarding edge
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.025, len), mats.safetyYellowMat);
  stripe.position.set(layout.safetyStripeX, h + 0.013, 0);
  g.add(stripe);

  // Flush concrete sloped end ramps (4.2m) seated directly on ground datum y=0
  const rampLen = 4.2;
  for (const endSign of [-1, 1]) {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(0, h);
    shape.lineTo(rampLen, 0);
    shape.closePath();
    const wedgeGeo = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
    wedgeGeo.translate(0, 0, -w * 0.5);
    wedgeGeo.rotateY(endSign > 0 ? -Math.PI * 0.5 : Math.PI * 0.5);
    const ramp = new THREE.Mesh(wedgeGeo, mats.platformSideMat);
    ramp.position.set(layout.centerX, 0, endSign * (len * 0.5));
    ramp.receiveShadow = true;
    ramp.castShadow = true;
    g.add(ramp);
  }

  // Outer perimeter low wall + steel handrail on full-width platforms
  if (!isSlim) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.58, len - 2), mats.platformPlinthMat);
    wall.position.set(layout.outerEdgeX - side * 0.12, h + 0.29, 0);
    g.add(wall);

    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.52, len - 2), pillarMat);
    rail.position.set(layout.outerEdgeX - side * 0.12, h + 0.84, 0);
    g.add(rail);
  }

  // Partition canopy cleanly around FOBs & stair landings so stairs never pierce through roofs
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

  const canopySpans: Array<[number, number]> = [];
  let cursor = -canopyLen * 0.5;
  const canopyEnd = canopyLen * 0.5;
  for (const [b0, b1] of blocked) {
    if (b0 > cursor + 5) {
      canopySpans.push([cursor, Math.min(b0, canopyEnd)]);
    }
    cursor = Math.max(cursor, b1);
  }
  if (canopyEnd > cursor + 5) {
    canopySpans.push([cursor, canopyEnd]);
  }

  const plaqueSpots: number[] = [];
  const ledSpots: number[] = [];

  for (const [s0, s1] of canopySpans) {
    buildGableCanopySegment(
      g,
      layout.centerX,
      layout.innerEdgeX,
      side,
      w,
      h,
      s0,
      s1,
      mats,
      pillarMat,
      isSlim,
    );
    const segMid = (s0 + s1) * 0.5;
    plaqueSpots.push(segMid);
    if (s1 - s0 >= 14) {
      ledSpots.push(segMid);
    }
  }

  // Grounded yellow-and-black Indian Railways station nameboards mounted on dual posts (or under canopy)
  const boardGeo = new THREE.BoxGeometry(0.16, 1.0, 5.6);
  const candidateBoardZs = [-len * 0.36, 0, len * 0.36];
  for (const bz of candidateBoardZs) {
    const insideBlocked = blocked.some(([b0, b1]) => bz >= b0 - 2.6 && bz <= b1 + 2.6);
    if (insideBlocked) continue;
    const underCanopy = canopySpans.some(([s0, s1]) => bz >= s0 + 2.0 && bz <= s1 - 2.0);
    const board = new THREE.Mesh(boardGeo, signMat);
    const boardX = isSlim ? layout.centerX : layout.outerEdgeX - side * 1.15;
    board.position.set(boardX, underCanopy ? 3.58 : h + 2.0, bz);
    g.add(board);

    if (underCanopy) {
      // Hanger rods anchoring sign directly up into canopy roof truss
      for (const dz of [-2.1, 2.1]) {
        const hanger = new THREE.Mesh(
          new THREE.CylinderGeometry(0.035, 0.035, 0.92, 6),
          mats.steelDarkMat,
        );
        hanger.position.set(boardX, 4.18, bz + dz);
        g.add(hanger);
      }
    } else {
      // Dual concrete-footed steel posts firmly planted on platform slab
      for (const dz of [-2.2, 2.2]) {
        const post = new THREE.Mesh(
          new THREE.BoxGeometry(0.12, 2.45, 0.12),
          mats.steelDarkMat,
        );
        post.position.set(boardX, h + 1.225, bz + dz);
        g.add(post);
      }
    }
  }

  // Hanging blue PF plaques & live LED train indicator boards anchored solidly beneath roof ridge
  for (const pz of plaqueSpots.slice(0, 3)) {
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.62, 0.12), pfMat);
    plaque.position.set(layout.centerX, 3.92, pz);
    g.add(plaque);
    const rod = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.55, 0.06), mats.steelDarkMat);
    rod.position.set(layout.centerX, 4.4, pz);
    g.add(rod);
  }
  for (const lz of ledSpots.slice(0, 2)) {
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.5, 2.85), ledMat);
    led.position.set(layout.signX, 3.62, lz + 2.8);
    g.add(led);
    for (const dz of [-1.05, 1.05]) {
      const rod = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.78, 0.05), mats.steelDarkMat);
      rod.position.set(layout.signX, 4.15, lz + 2.8 + dz);
      g.add(rod);
    }
  }

  // Authentic Mumbai platform benches set safely back from yellow boarding stripe
  const propX = isSlim ? layout.centerX : layout.outerEdgeX - side * 1.15;
  const benchCount = Math.max(4, Math.floor(len / 24));
  for (let i = 0; i < benchCount; i++) {
    const bz = -len * 0.36 + (i / (benchCount - 1)) * len * 0.72;
    const inStair = blocked.some(([b0, b1]) => bz >= b0 - 1.5 && bz <= b1 + 1.5);
    if (inStair) continue;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.11, 2.3), pillarMat);
    seat.position.set(propX, h + 0.42, bz);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.42, 2.3), pillarMat);
    back.position.set(propX + side * 0.26, h + 0.66, bz);
    const legA = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.42, 0.14), mats.platformPlinthMat);
    legA.position.set(propX, h + 0.21, bz - 0.88);
    const legB = legA.clone();
    legB.position.z = bz + 0.88;
    g.add(seat, back, legA, legB);
  }

  // Full-width platform fixtures: water cooler, twin waste bins, classic tea/book stall
  if (!isSlim) {
    const coolerZ = canopyLen * 0.32;
    const cooler = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.35, 1.15), mats.stainlessMat);
    cooler.position.set(layout.outerEdgeX - side * 0.88, h + 0.675, coolerZ);
    g.add(cooler);

    const binZ = -canopyLen * 0.28;
    const binG = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.2, 0.76, 8), mats.binGreenMat);
    binG.position.set(layout.outerEdgeX - side * 0.78, h + 0.38, binZ);
    const binB = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.2, 0.76, 8), mats.binBlueMat);
    binB.position.set(layout.outerEdgeX - side * 0.78, h + 0.38, binZ + 0.7);
    g.add(binG, binB);

    if (spec.kind !== 'suburban' || side === -1) {
      const stallZ = -canopyLen * 0.1;
      const inStair = blocked.some(([b0, b1]) => stallZ >= b0 - 3 && stallZ <= b1 + 3);
      if (!inStair) {
        const stall = new THREE.Mesh(new THREE.BoxGeometry(1.65, 2.3, 4.2), mats.kioskCreamMat);
        stall.position.set(layout.outerEdgeX - side * 1.12, h + 1.15, stallZ);
        const awning = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.14, 4.55), mats.kioskAwningMat);
        awning.position.set(layout.outerEdgeX - side * 1.24, h + 2.38, stallZ);
        awning.rotation.z = side * -0.16;
        g.add(stall, awning);
      }
    }
  }

  return g;
}

interface BuiltFobHandle {
  leftStairGroup: THREE.Group;
  rightStairGroup: THREE.Group;
  /** Re-centers and widens the bridge deck + roof to span exact visible deck bounds [minX, maxX]. */
  setSpan: (minX: number, maxX: number) => void;
}

function buildFootOverBridgeWithStairs(
  zPos: number,
  spec: StationSpec,
  mats: StationMaterialLibrary,
  pillarMat: THREE.MeshStandardMaterial,
  signMat: THREE.MeshStandardMaterial,
  ledMat: THREE.MeshBasicMaterial,
): { group: THREE.Group; handle: BuiltFobHandle } {
  const fob = new THREE.Group();
  fob.position.set(0, 0, zPos);

  const deckW = 13.4;
  const deckD = 3.8;
  const deckY = FOB_DECK_Y_M;

  // Dynamic scalable span group containing bridge deck, truss walls, pitched roof & interior light
  const spanGroup = new THREE.Group();
  fob.add(spanGroup);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(deckW, 0.42, deckD), mats.fobFloorMat);
  deck.position.set(0, deckY, 0);
  deck.castShadow = true;
  spanGroup.add(deck);

  for (const dz of [-deckD * 0.49, deckD * 0.49]) {
    const trussWall = new THREE.Mesh(
      new THREE.PlaneGeometry(deckW, 2.65),
      mats.fobMeshWallMat,
    );
    trussWall.position.set(0, deckY + 1.52, dz);
    spanGroup.add(trussWall);
  }

  const slopeSpan = deckD * 0.56;
  const ridgeH = 0.55;
  const slopeAngle = Math.atan2(ridgeH, slopeSpan);
  for (const s of [-1, 1] as const) {
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(deckW + 0.6, 0.09, Math.hypot(slopeSpan, ridgeH) + 0.16),
      mats.canopyRoofMat,
    );
    roof.position.set(0, deckY + 2.86 + ridgeH * 0.5, s * slopeSpan * 0.5);
    roof.rotation.x = s * slopeAngle;
    roof.castShadow = true;
    spanGroup.add(roof);
  }

  for (const px of [-deckW * 0.48, -deckW * 0.16, deckW * 0.16, deckW * 0.48]) {
    for (const pz of [-deckD * 0.46, deckD * 0.46]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.8, 0.16), mats.steelDarkMat);
      post.position.set(px, deckY + 1.48, pz);
      spanGroup.add(post);
    }
  }

  const interiorLight = new THREE.Mesh(new THREE.BoxGeometry(deckW - 3.2, 0.08, 0.28), mats.lampGlowMat);
  interiorLight.position.set(0, deckY + 2.75, 0);
  spanGroup.add(interiorLight);

  // Station nameboards & train indicators stay unstretched at center of bridge
  for (const faceSign of [-1, 1]) {
    const sign = new THREE.Mesh(new THREE.BoxGeometry(6.6, 1.25, 0.18), signMat);
    sign.position.set(0, deckY + 1.55, faceSign * (deckD * 0.5 + 0.16));
    fob.add(sign);
    const led = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.44, 0.2), ledMat);
    led.position.set(0, deckY - 0.2, faceSign * (deckD * 0.5 + 0.14));
    fob.add(led);
  }

  const setSpan = (minX: number, maxX: number) => {
    const targetW = Math.max(deckW, maxX - minX + 1.4);
    const center = (minX + maxX) * 0.5;
    spanGroup.position.x = center;
    spanGroup.scale.x = targetW / deckW;
  };

  // Grounded vertical portal columns + enclosed stairwells landing squarely inside EACH platform deck
  const dropH = deckY - PLATFORM_DECK_HEIGHT_M;
  const stairLen = 10.4;
  const stairHyp = Math.hypot(dropH, stairLen);
  const stairPitch = Math.atan2(dropH, stairLen);
  const stairDir = zPos >= 0 ? -1 : 1;

  const leftStairGroup = new THREE.Group();
  const rightStairGroup = new THREE.Group();

  for (const side of [-1, 1] as const) {
    const sg = side < 0 ? leftStairGroup : rightStairGroup;
    // Align landing strictly inside slim/full platform footprint
    const sx = side < 0 ? -5.18 : 5.28;

    // Grounded plumb steel portal piers rising vertically from concrete footing to bridge deck
    for (const pz of [-1.45, 1.45]) {
      const col = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, deckY, 0.32),
        mats.steelDarkMat,
      );
      col.position.set(sx, deckY * 0.5, pz);
      col.castShadow = true;
      sg.add(col);
    }

    // Flush steel stair flight starting exactly at deck edge (deckD * 0.5)
    const stairTopZ = stairDir * (deckD * 0.5);
    const stairCenterZ = stairTopZ + stairDir * (stairLen * 0.5);
    const topLanding = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.36, 1.1),
      mats.fobFloorMat,
    );
    topLanding.position.set(sx, deckY, stairTopZ + stairDir * 0.15);
    sg.add(topLanding);

    const stair = new THREE.Mesh(
      new THREE.BoxGeometry(1.78, 0.32, stairHyp),
      mats.fobFloorMat,
    );
    stair.position.set(sx, PLATFORM_DECK_HEIGHT_M + dropH * 0.5, stairCenterZ);
    stair.rotation.x = stairDir * stairPitch;
    stair.castShadow = true;
    sg.add(stair);

    // Side solid stair stringers/parapets
    for (const rx of [-0.86, 0.86]) {
      const parapet = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.96, stairHyp),
        pillarMat,
      );
      parapet.position.set(
        sx + rx,
        PLATFORM_DECK_HEIGHT_M + dropH * 0.5 + 0.52,
        stairCenterZ,
      );
      parapet.rotation.x = stairDir * stairPitch;
      sg.add(parapet);
    }

    // Grounded intermediate vertical pier directly under mid-stair landing
    const midPier = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, dropH * 0.5 + PLATFORM_DECK_HEIGHT_M, 0.28),
      mats.steelDarkMat,
    );
    midPier.position.set(
      sx,
      (dropH * 0.5 + PLATFORM_DECK_HEIGHT_M) * 0.5,
      stairCenterZ,
    );
    sg.add(midPier);

    // Stair overhead rain roof
    const stairRoof = new THREE.Mesh(
      new THREE.BoxGeometry(2.05, 0.08, stairHyp + 0.4),
      mats.canopyRoofMat,
    );
    stairRoof.position.set(
      sx,
      PLATFORM_DECK_HEIGHT_M + dropH * 0.5 + 2.68,
      stairCenterZ,
    );
    stairRoof.rotation.x = stairDir * stairPitch;
    sg.add(stairRoof);

    // Bottom horizontal concrete landing apron flush with platform slab
    const landingZ = stairTopZ + stairDir * stairLen;
    const footPad = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.14, 1.4),
      mats.platformPlinthMat,
    );
    footPad.position.set(sx, PLATFORM_DECK_HEIGHT_M + 0.04, landingZ);
    sg.add(footPad);

    fob.add(sg);
  }

  // Fallback outer trackside support pier at each end when a platform side is hidden due to road clearance
  // (stays unobtrusive and keeps FOB physically grounded even if one side platform is hidden!)
  const keepNote = spec.shortCode;
  fob.name = `fob-${keepNote.toLowerCase()}`;

  return { group: fob, handle: { leftStairGroup, rightStairGroup, setSpan } };
}

/**
 * Builds the realistic architectural terminus headhouse for CSMT (Victorian Gothic heritage image)
 * and Churchgate (Western Railway HQ Art Deco heritage image).
 */
function buildTerminusHeadhouse(spec: StationSpec, mats: StationMaterialLibrary): THREE.Group {
  const hh = new THREE.Group();
  const zBack = -spec.platformLengthM * 0.5 - 11.5;
  hh.position.set(0, 0, zBack);

  const signMat = mats.getStationSignMaterial(spec.name, spec.subLabel);

  if (spec.kind === 'terminus_heritage') {
    // Authentic CSMT Victorian Gothic Revival sandstone massing using generated real-style elevation texture
    const mainW = 30.0;
    const mainH = 16.5;
    const mainD = 12.0;

    const mainMaterials = [
      mats.heritageStoneMat,
      mats.heritageStoneMat,
      mats.heritageTrimMat,
      mats.heritageStoneMat,
      mats.heritageFacadeMat, // Track-facing front (+Z)
      mats.heritageFacadeMat, // Street-facing back (-Z)
    ];
    const main = new THREE.Mesh(new THREE.BoxGeometry(mainW, mainH, mainD), mainMaterials);
    main.position.set(0, mainH * 0.5, 0);
    main.castShadow = true;
    main.receiveShadow = true;
    hh.add(main);

    // Carved stone base plinth & projecting cornice balustrade
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(mainW + 1.4, 1.5, mainD + 1.0),
      mats.heritageTrimMat,
    );
    plinth.position.set(0, 0.75, 0);
    const cornice = new THREE.Mesh(
      new THREE.BoxGeometry(mainW + 1.6, 0.95, mainD + 1.2),
      mats.heritageTrimMat,
    );
    cornice.position.set(0, mainH + 0.35, 0);
    hh.add(plinth, cornice);

    // Side wing pilaster buttresses adding real 3D architectural relief depth
    for (const bx of [-mainW * 0.5 + 1.2, -5.6, 5.6, mainW * 0.5 - 1.2]) {
      for (const bz of [-mainD * 0.5 - 0.28, mainD * 0.5 + 0.28]) {
        const pilaster = new THREE.Mesh(
          new THREE.BoxGeometry(1.15, mainH + 0.8, 0.75),
          mats.heritageStoneMat,
        );
        pilaster.position.set(bx, (mainH + 0.8) * 0.5, bz);
        hh.add(pilaster);
      }
    }

    // Iconic central octagonal drum + ribbed sandstone dome + golden finial
    const drum = new THREE.Mesh(
      new THREE.CylinderGeometry(4.4, 4.9, 4.4, 8),
      mats.heritageStoneMat,
    );
    drum.position.set(0, mainH + 2.4, 0);
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(4.55, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
      mats.heritageDomeMat,
    );
    dome.position.set(0, mainH + 4.4, 0);
    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.42, 3.6, 8), mats.goldFinialMat);
    finial.position.set(0, mainH + 10.6, 0);
    hh.add(drum, dome, finial);

    // Flanking Gothic corner spire turrets with lanterns
    for (const tx of [-13.2, 13.2]) {
      const tower = new THREE.Mesh(
        new THREE.BoxGeometry(4.0, mainH + 4.8, 4.0),
        mats.heritageStoneMat,
      );
      tower.position.set(tx, (mainH + 4.8) * 0.5, 2.5);
      const cap = new THREE.Mesh(
        new THREE.ConeGeometry(2.75, 6.4, 4),
        mats.heritageDomeMat,
      );
      cap.position.set(tx, mainH + 7.9, 2.5);
      cap.rotation.y = Math.PI * 0.25;
      hh.add(tower, cap);
    }

    // Subtle vintage clock + yellow heritage station board above concourse portico
    for (const face of [-1, 1]) {
      const clock = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.24, 20), mats.clockMat);
      clock.rotation.x = Math.PI * 0.5;
      clock.position.set(0, mainH + 2.45, face * 4.55);
      hh.add(clock);

      const frontSign = new THREE.Mesh(new THREE.BoxGeometry(9.2, 1.35, 0.28), signMat);
      frontSign.position.set(0, 6.3, face * (mainD * 0.5 + 0.35));
      if (face < 0) frontSign.rotation.y = Math.PI;
      hh.add(frontSign);
    }
  } else {
    // Authentic Churchgate Station · Western Railway HQ Art Deco facade using real-style generated image
    const mainW = 26.5;
    const mainH = 14.2;
    const mainD = 10.5;

    const mainMaterials = [
      mats.artDecoCreamMat,
      mats.artDecoCreamMat,
      mats.artDecoCreamMat,
      mats.artDecoCreamMat,
      mats.artDecoFacadeMat, // Track-facing front (+Z)
      mats.artDecoFacadeMat, // Street-facing back (-Z)
    ];
    const main = new THREE.Mesh(new THREE.BoxGeometry(mainW, mainH, mainD), mainMaterials);
    main.position.set(0, mainH * 0.5, 0);
    main.castShadow = true;
    main.receiveShadow = true;
    hh.add(main);

    // Subtle stepped Art Deco rooftop parapet + central pediment cap
    const roofParapet = new THREE.Mesh(
      new THREE.BoxGeometry(mainW + 0.6, 0.75, mainD + 0.6),
      mats.artDecoCreamMat,
    );
    roofParapet.position.set(0, mainH + 0.35, 0);
    const centerCap = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 2.2, mainD + 0.8),
      mats.artDecoCreamMat,
    );
    centerCap.position.set(0, mainH + 1.65, 0);
    const tealTrim = new THREE.Mesh(
      new THREE.BoxGeometry(mainW + 0.8, 0.34, mainD + 0.8),
      mats.artDecoTealMat,
    );
    tealTrim.position.set(0, 5.2, 0);
    hh.add(roofParapet, centerCap, tealTrim);

    // Recessed side structural piers giving authentic architectural massing
    for (const px of [-mainW * 0.5 - 0.15, mainW * 0.5 + 0.15]) {
      const wingPier = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, mainH + 0.4, mainD + 0.2),
        mats.artDecoCreamMat,
      );
      wingPier.position.set(px, (mainH + 0.4) * 0.5, 0);
      hh.add(wingPier);
    }

    // Platform entrance awning projecting toward the terminus concourse apron
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(mainW - 2.0, 0.28, 3.2),
      mats.canopyRoofMat,
    );
    awning.position.set(0, 4.95, mainD * 0.5 + 1.55);
    awning.castShadow = true;
    hh.add(awning);

    const fascia = new THREE.Mesh(
      new THREE.BoxGeometry(mainW - 1.9, 0.35, 0.18),
      mats.artDecoTealMat,
    );
    fascia.position.set(0, 4.92, mainD * 0.5 + 3.12);
    hh.add(fascia);
  }

  return hh;
}

/**
 * Builds terminus buffer stops and a REAL enclosed vaulted steel-and-corrugated-iron train shed
 * (replaces the old floating thin teal torus hoops!).
 */
function buildBufferStopsAndTrainShed(
  spec: StationSpec,
  mats: StationMaterialLibrary,
  pillarMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const g = new THREE.Group();

  // Hydraulic red-and-white buffer stops seated squarely on rail heads at terminus south end
  if (spec.hasBufferStops) {
    const zBuf = -spec.platformLengthM * 0.5 + 1.6;
    for (const tx of [TRACK_CENTER_LEFT_M, TRACK_CENTER_RIGHT_M]) {
      const base = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.88, 1.15), mats.bufferRedMat);
      base.position.set(tx, 0.52, zBuf);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.32, 0.38), mats.bufferWhiteMat);
      beam.position.set(tx, 1.05, zBuf + 0.58);
      for (const bx of [-0.78, 0.78]) {
        const cap = new THREE.Mesh(
          new THREE.CylinderGeometry(0.15, 0.15, 0.52, 8),
          mats.steelDarkMat,
        );
        cap.rotation.x = Math.PI * 0.5;
        cap.position.set(tx + bx, 1.05, zBuf + 0.86);
        g.add(cap);
      }
      g.add(base, beam);
    }
  }

  // Real enclosed arched corrugated-iron train shed spanning terminus bays (ends cleanly south of FOB!)
  if (spec.hasVaultedTrainShed && (spec.kind === 'terminus_heritage' || spec.kind === 'terminus_art_deco')) {
    const shedSpanZ = Math.min(spec.platformLengthM * 0.44, 62);
    const shedZStart = -spec.platformLengthM * 0.5 + 1.5;
    const shedZCenter = shedZStart + shedSpanZ * 0.5;
    const shedRadius = 5.45;
    const eavesY = 6.95; // Clears 25kV OHE wires + pantographs cleanly

    // Solid half-cylinder corrugated iron barrel vault shell
    const vaultGeo = new THREE.CylinderGeometry(
      shedRadius,
      shedRadius,
      shedSpanZ,
      18,
      1,
      true,
      0,
      Math.PI,
    );
    vaultGeo.rotateZ(Math.PI * 0.5);
    vaultGeo.rotateY(Math.PI * 0.5);
    const vault = new THREE.Mesh(vaultGeo, mats.trainShedRoofMat);
    vault.position.set(0.05, eavesY, shedZCenter);
    vault.castShadow = true;
    vault.receiveShadow = true;
    g.add(vault);

    // Subtle ridge skylight cap along top of barrel vault
    const skylight = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.18, shedSpanZ - 2.0),
      mats.glassSkylightMat,
    );
    skylight.position.set(0.05, eavesY + shedRadius + 0.04, shedZCenter);
    g.add(skylight);

    // Dark steel structural ribs tucked cleanly under the shell + plumb side columns down to trackside piers
    const ribCount = Math.max(5, Math.floor(shedSpanZ / 14) + 1);
    const ribGeo = new THREE.TorusGeometry(shedRadius - 0.12, 0.14, 6, 18, Math.PI);
    const gutterGeo = new THREE.BoxGeometry(0.28, 0.34, shedSpanZ + 0.4);

    for (const sideX of [-shedRadius + 0.05, shedRadius + 0.05]) {
      const gutter = new THREE.Mesh(gutterGeo, pillarMat);
      gutter.position.set(sideX, eavesY, shedZCenter);
      g.add(gutter);
    }

    for (let i = 0; i < ribCount; i++) {
      const z = shedZStart + (i / (ribCount - 1)) * shedSpanZ;
      const rib = new THREE.Mesh(ribGeo, mats.steelDarkMat);
      rib.position.set(0.05, eavesY, z);
      g.add(rib);

      // Plumb vertical support stanchions grounded cleanly beside outer track clearance (x = ±5.35m)
      for (const sideX of [-shedRadius + 0.15, shedRadius - 0.05]) {
        const stanchion = new THREE.Mesh(
          new THREE.BoxGeometry(0.28, eavesY, 0.28),
          mats.steelDarkMat,
        );
        stanchion.position.set(sideX, eavesY * 0.5, z);
        stanchion.castShadow = true;
        g.add(stanchion);
      }
    }

    // End gable transom beam framing the shed entrance cleanly
    const portalZ = shedZStart + shedSpanZ;
    const transom = new THREE.Mesh(
      new THREE.BoxGeometry(shedRadius * 2 + 0.2, 0.55, 0.34),
      pillarMat,
    );
    transom.position.set(0.05, eavesY, portalZ);
    g.add(transom);
  }

  return g;
}

/**
 * Constructs a complete, realistic Mumbai Suburban Railway station group aligned along the track spline.
 * Exposes per-side sample probes (outer, slim, inner) so live OSM road & track checks keep platforms
 * completely clear of traffic lanes, kerbs, footpaths, and adjacent yard rails.
 */
export function buildRealisticMumbaiStation(
  spec: StationSpec,
  worldPos: THREE.Vector3,
  worldTan: THREE.Vector3,
  mats: StationMaterialLibrary,
): BuiltStationResult {
  const group = new THREE.Group();
  group.name = `station-${spec.shortCode.toLowerCase()}`;
  group.position.set(worldPos.x, 0, worldPos.z);
  group.rotation.y = Math.atan2(worldTan.x, worldTan.z);

  const contentOffsetX = 0;
  const contentGroup = new THREE.Group();
  contentGroup.position.x = contentOffsetX;
  group.add(contentGroup);

  const localXx = worldTan.z;
  const localXz = -worldTan.x;
  const pillarMat = spec.line === 'Western' ? mats.pillarWRMat : mats.pillarCRMat;
  const signMat = mats.getStationSignMaterial(spec.name, spec.subLabel);

  const yard = computeStationYardDecks(spec);
  const fobEntries: Array<{ zPos: number; group: THREE.Group; handle: BuiltFobHandle }> = [];
  for (const fobZ of computeFobOffsetsZ(spec)) {
    const ledMat = mats.getLedIndicatorMaterial(spec.ledSampleText[0]);
    const builtFob = buildFootOverBridgeWithStairs(fobZ, spec, mats, pillarMat, signMat, ledMat);
    mergeStaticMeshesByMaterial(builtFob.handle.leftStairGroup);
    mergeStaticMeshesByMaterial(builtFob.handle.rightStairGroup);
    contentGroup.add(builtFob.group);
    fobEntries.push({ zPos: fobZ, group: builtFob.group, handle: builtFob.handle });
  }

  const projectSampleLine = (offsetX: number): Array<{ x: number; z: number }> => {
    const pts: Array<{ x: number; z: number }> = [];
    const half = spec.platformLengthM * 0.44;
    for (let k = -3; k <= 3; k++) {
      const sz = (k / 3) * half;
      pts.push({
        x: worldPos.x + localXx * (offsetX + contentOffsetX) + worldTan.x * sz,
        z: worldPos.z + localXz * (offsetX + contentOffsetX) + worldTan.z * sz,
      });
    }
    return pts;
  };

  const sideModes: Record<-1 | 1, PlatformPlacementMode> = { [-1]: 'full', [1]: 'full' };
  const extraDecks: ExtraDeckHandle[] = [];

  const primaryBayTrackGroups: Array<{ side: -1 | 1; group: THREE.Group }> = [];
  let trainShedGroup: THREE.Group | null = null;
  let headhouseGroup: THREE.Group | null = null;
  let terminusExtrasGroup: THREE.Group | null = null;

  const refreshYardSpan = () => {
    let minX = Infinity;
    let maxX = -Infinity;
    let anyVisibleDeck = false;
    for (const side of [-1, 1] as const) {
      const sideVisible = sideModes[side] !== 'hidden';
      if (sideVisible) {
        anyVisibleDeck = true;
        const l = computePlatformSideLayout(side, spec, sideModes[side] === 'slim');
        minX = Math.min(minX, Math.min(l.innerEdgeX, l.outerEdgeX));
        maxX = Math.max(maxX, Math.max(l.innerEdgeX, l.outerEdgeX));
      }
      for (const pbt of primaryBayTrackGroups) {
        if (pbt.side === side) pbt.group.visible = sideVisible;
      }
    }
    for (const ed of extraDecks) {
      if (ed.visible) {
        anyVisibleDeck = true;
        minX = Math.min(minX, ed.deck.leftEdgeX);
        maxX = Math.max(maxX, ed.deck.rightEdgeX);
      }
    }
    if (!Number.isFinite(minX)) {
      minX = -6.0;
      maxX = 6.0;
    }
    for (const f of fobEntries) {
      f.group.visible = anyVisibleDeck;
      if (anyVisibleDeck) f.handle.setSpan(minX, maxX);
    }
    if (trainShedGroup) trainShedGroup.visible = anyVisibleDeck;
    if (headhouseGroup) headhouseGroup.visible = anyVisibleDeck;
    if (terminusExtrasGroup) terminusExtrasGroup.visible = anyVisibleDeck;
  };

  const sides: BuiltStationSideHandle[] = [];
  for (const side of [-1, 1] as const) {
    const idx = side < 0 ? 0 : 1;
    const ledMat = mats.getLedIndicatorMaterial(spec.ledSampleText[idx]);
    const primaryDeck = yard.decks.find((d) => d.isPrimary && d.side === side);
    const primaryLabel =
      primaryDeck && primaryDeck.faceLabels.length > 1
        ? `${primaryDeck.faceLabels[0]}/${primaryDeck.faceLabels[1].replace(/^PF\s*/i, '')}`
        : primaryDeck?.faceLabels[0] ?? spec.platformLabels[idx];
    const pfMat = mats.getPlatformNumberMaterial(primaryLabel);

    const fullGroup = buildPlatformVariant(spec, side, false, mats, pillarMat, signMat, ledMat, pfMat);
    const slimGroup = buildPlatformVariant(spec, side, true, mats, pillarMat, signMat, ledMat, pfMat);
    mergeStaticMeshesByMaterial(fullGroup);
    mergeStaticMeshesByMaterial(slimGroup);
    slimGroup.visible = false;

    const fullLayout = computePlatformSideLayout(side, spec, false);
    const slimLayout = computePlatformSideLayout(side, spec, true);

    const outerSamplePoints = projectSampleLine(fullLayout.outerEdgeX - side * 0.35);
    const slimSamplePoints = projectSampleLine(slimLayout.outerEdgeX - side * 0.2);
    const innerSamplePoints = projectSampleLine(fullLayout.innerEdgeX + side * 0.25);

    const setPlacementMode = (mode: PlatformPlacementMode) => {
      sideModes[side] = mode;
      fullGroup.visible = mode === 'full';
      slimGroup.visible = mode === 'slim';
      const showStairs = mode !== 'hidden';
      for (const f of fobEntries) {
        if (side < 0) f.handle.leftStairGroup.visible = showStairs;
        else f.handle.rightStairGroup.visible = showStairs;
      }
    };

    contentGroup.add(fullGroup, slimGroup);
    sides.push({
      side,
      fullGroup,
      slimGroup,
      outerSamplePoints,
      slimSamplePoints,
      innerSamplePoints,
      setSlimMode(useSlim: boolean) {
        setPlacementMode(useSlim ? 'slim' : 'full');
      },
      setPlacementMode,
    });
  }

  // Build ALL extra real-world platform decks (CSMT 18, Dadar WR 7 / CR 7, MMCT 9, Bandra 7, Mahim 6, Churchgate 4, etc.)
  const yardGroup = new THREE.Group();
  yardGroup.name = `station-yard-${spec.shortCode.toLowerCase()}`;
  contentGroup.add(yardGroup);

  // Deduplicate static broad-gauge bay tracks across adjacent island decks to eliminate z-fighting
  const placedTrackMap = new Map<string, { group: THREE.Group; users: ExtraDeckHandle[] }>();
  const getOrCreateBayTrack = (trackX: number): { group: THREE.Group; users: ExtraDeckHandle[] } => {
    const key = trackX.toFixed(1);
    const existing = placedTrackMap.get(key);
    if (existing) return existing;
    const tg = buildStaticBayTrackGroup(trackX, spec.platformLengthM, spec.hasBufferStops, mats);
    mergeStaticMeshesByMaterial(tg);
    yardGroup.add(tg);
    const entry = { group: tg, users: [] as ExtraDeckHandle[] };
    placedTrackMap.set(key, entry);
    return entry;
  };

  for (const deck of yard.decks) {
    if (deck.isPrimary) continue;
    const deckGroup = buildExtraIslandDeckGroup(deck, spec, mats, pillarMat, signMat);
    mergeStaticMeshesByMaterial(deckGroup);
    yardGroup.add(deckGroup);

    // Add descending FOB staircases landing cleanly onto this extra island platform deck
    const deckStairs: THREE.Group[] = [];
    for (const f of fobEntries) {
      const sg = buildFobDeckStairGroup(deck.centerX, f.zPos, mats, pillarMat);
      mergeStaticMeshesByMaterial(sg);
      f.group.add(sg);
      deckStairs.push(sg);
    }

    // Add deduplicated static broad-gauge bay tracks directly beside this extra deck
    const leftTrackX = deck.leftEdgeX - 1.725;
    const rightTrackX = deck.rightEdgeX + 1.725;
    const nearestLeft = yard.extraTrackCentersX.find((tx) => Math.abs(tx - leftTrackX) < 0.6);
    const nearestRight = yard.extraTrackCentersX.find((tx) => Math.abs(tx - rightTrackX) < 0.6);

    const leftEntry = nearestLeft !== undefined ? getOrCreateBayTrack(nearestLeft) : null;
    const rightEntry = nearestRight !== undefined ? getOrCreateBayTrack(nearestRight) : null;

    const samplePoints = [
      ...projectSampleLine(deck.centerX),
      ...projectSampleLine(deck.leftEdgeX + 0.35),
      ...projectSampleLine(deck.rightEdgeX - 0.35),
    ];
    const handle: ExtraDeckHandle = {
      deck,
      group: deckGroup,
      leftTrackGroup: leftEntry?.group ?? null,
      rightTrackGroup: rightEntry?.group ?? null,
      samplePoints,
      visible: true,
      setVisible(v: boolean) {
        handle.visible = v;
        deckGroup.visible = v;
        for (const sg of deckStairs) sg.visible = v;
        if (leftEntry) {
          leftEntry.group.visible = leftEntry.users.some((u) => u.visible);
        }
        if (rightEntry) {
          rightEntry.group.visible = rightEntry.users.some((u) => u.visible);
        }
      },
    };
    if (leftEntry) leftEntry.users.push(handle);
    if (rightEntry) rightEntry.users.push(handle);
    extraDecks.push(handle);
  }

  // Also add static bay track right beside any primary island deck facing outward (e.g. Churchgate PF 3)
  for (const deck of yard.decks) {
    if (!deck.isPrimary || !deck.isIsland) continue;
    const outerTrackX =
      deck.side < 0 ? deck.leftEdgeX - 1.725 : deck.rightEdgeX + 1.725;
    const matched = yard.extraTrackCentersX.find((tx) => Math.abs(tx - outerTrackX) < 0.6);
    if (matched !== undefined) {
      const entry = getOrCreateBayTrack(matched);
      primaryBayTrackGroups.push({ side: deck.side, group: entry.group });
    }
  }

  // Terminus buffer stops & real enclosed arched iron train sheds
  trainShedGroup = buildBufferStopsAndTrainShed(spec, mats, pillarMat);
  mergeStaticMeshesByMaterial(trainShedGroup);
  contentGroup.add(trainShedGroup);

  // Grand heritage/Art Deco terminus headhouses using real architectural elevation images
  if (spec.kind === 'terminus_heritage' || spec.kind === 'terminus_art_deco') {
    headhouseGroup = buildTerminusHeadhouse(spec, mats);
    if (spec.kind === 'terminus_art_deco') {
      // Shift Churchgate headhouse slightly toward its yard center so it balances all 4 platforms
      headhouseGroup.position.x = (yard.minX + yard.maxX) * 0.5;
    }
    mergeStaticMeshesByMaterial(headhouseGroup);
    contentGroup.add(headhouseGroup);
    terminusExtrasGroup = buildMultiPlatformTerminusExtras(yard, spec, mats, pillarMat);
    mergeStaticMeshesByMaterial(terminusExtrasGroup);
    contentGroup.add(terminusExtrasGroup);
  }

  // Initialize full-width FOB bridge span & visibility across all decks immediately
  refreshYardSpan();

  return { group, sides, extraDecks, refreshYardSpan };
}
