import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SCENE_COLORS } from '../config/graphicsConfig';
import { ROAD_STYLES } from '../config/mapConfig';
import { getAsphaltRoughnessMap, getWetPuddleRoughnessMap } from '../gameplay/pbrMaterials';
import {
  BRIDGE_SOLID_RAMP_MAX_Y,
  buildOsmBridgeProfile,
  computeBridgeEndpointConnectivity,
  detectExteriorRailSides,
  getOsmBridgeYBase,
  isGantryPlacementClear,
  isParapetEdgeBlockedByOtherBridge,
  isPointOnOtherBridgeDeckAtHeight,
  pointToSegmentDistSq2D,
  type OsmBridgeProfile,
  type TileBounds2D,
} from './bridgeLogic';
import type { LocalPoint } from './CoordinateSystem';
import type { GeoRoad } from './MapDataProvider';

function makeAsphaltTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#4e535b';
  ctx.fillRect(0, 0, size, size);
  // Subtle realistic wheel-path darkening & sun-bleached center crown
  const tireGrad = ctx.createLinearGradient(0, 0, size, 0);
  tireGrad.addColorStop(0.0, 'rgba(30,34,40,0.10)');
  tireGrad.addColorStop(0.24, 'rgba(24,28,32,0.20)');
  tireGrad.addColorStop(0.46, 'rgba(198,202,208,0.12)');
  tireGrad.addColorStop(0.74, 'rgba(24,28,32,0.19)');
  tireGrad.addColorStop(1.0, 'rgba(30,34,40,0.10)');
  ctx.fillStyle = tireGrad;
  ctx.fillRect(0, 0, size, size);
  // Soft organic asphalt weathering & subtle aggregate variation (no sharp rectangular seams)
  for (let i = 0; i < 18; i++) {
    const px = (i * 83) % size;
    const py = (i * 127) % size;
    const rad = 28 + (i % 4) * 18;
    const g = ctx.createRadialGradient(px, py, 2, px, py, rad);
    g.addColorStop(0, i % 2 === 0 ? 'rgba(34,38,44,0.11)' : 'rgba(154,158,164,0.09)');
    g.addColorStop(1, 'rgba(34,38,44,0)');
    ctx.fillStyle = g;
    ctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }
  // Subtle hashed bitumen mineral aggregate micro-grain (no grid moire or harsh dark squares)
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 22000; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const v = 108 + Math.floor(rand() * 42);
    ctx.fillStyle = `rgba(${v}, ${v + 2}, ${v + 4}, 0.18)`;
    ctx.fillRect(x, y, 1, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeAsphaltBumpTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  let seed = 4201;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 10000; i++) {
    const v = 114 + Math.floor(rand() * 28);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(Math.floor(rand() * size), Math.floor(rand() * size), 1, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeSmallLaneTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#6c7178';
  ctx.fillRect(0, 0, size, size);

  // Authentic single-carriageway wear: damp edge gutters, two subtle wheel tracks, sun-bleached crown
  const edgeGrad = ctx.createLinearGradient(0, 0, size, 0);
  edgeGrad.addColorStop(0.0, 'rgba(18, 20, 24, 0.44)');
  edgeGrad.addColorStop(0.09, 'rgba(28, 32, 36, 0.16)');
  edgeGrad.addColorStop(0.26, 'rgba(26, 30, 36, 0.18)');
  edgeGrad.addColorStop(0.5, 'rgba(166, 170, 176, 0.13)');
  edgeGrad.addColorStop(0.74, 'rgba(26, 30, 36, 0.18)');
  edgeGrad.addColorStop(0.91, 'rgba(28, 32, 36, 0.16)');
  edgeGrad.addColorStop(1.0, 'rgba(18, 20, 24, 0.44)');
  ctx.fillStyle = edgeGrad;
  ctx.fillRect(0, 0, size, size);

  // Soft seamless radial tarmac weathering (no sharp repeating squares)
  for (let i = 0; i < 22; i++) {
    const px = (i * 89 + 41) % size;
    const py = (i * 137 + 29) % size;
    const rad = 28 + (i % 5) * 16;
    const g = ctx.createRadialGradient(px, py, 2, px, py, rad);
    g.addColorStop(0, i % 2 === 0 ? 'rgba(30, 34, 40, 0.14)' : 'rgba(148, 152, 158, 0.10)');
    g.addColorStop(1, 'rgba(30, 34, 40, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }

  // Subtle irregular hairline bitumen cracks
  ctx.strokeStyle = 'rgba(24, 26, 30, 0.24)';
  ctx.lineWidth = 1.2;
  for (let c = 0; c < 4; c++) {
    let cx = 70 + c * 110;
    let cy = (c * 113) % size;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += ((c * 17 + s * 29) % 21) - 10;
      cy += 22 + ((c + s) % 14);
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  // Fine mineral aggregate micro-grain
  let seed = 9187;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 24000; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    const v = 86 + Math.floor(rand() * 62);
    ctx.fillStyle = `rgba(${v}, ${v + 1}, ${v + 2}, 0.21)`;
    ctx.fillRect(x, y, 1, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeTrackTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#928775';
  ctx.fillRect(0, 0, size, size);

  // Two slightly compacted tire ruts & dusty gravel center strip
  const g = ctx.createLinearGradient(0, 0, size, 0);
  g.addColorStop(0.0, 'rgba(66,58,46,0.34)');
  g.addColorStop(0.28, 'rgba(72,64,52,0.28)');
  g.addColorStop(0.5, 'rgba(178,166,144,0.22)');
  g.addColorStop(0.72, 'rgba(72,64,52,0.28)');
  g.addColorStop(1.0, 'rgba(66,58,46,0.34)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 5500; i++) {
    const x = (i * 151 + (i % 7) * 19) % size;
    const y = (i * 211 + (i % 13) * 11) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(60,52,40,0.32)' : 'rgba(204,192,172,0.26)';
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeSpeedBreakerTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#18181b';
  for (let x = -h; x < w + h; x += 36) {
    ctx.beginPath();
    ctx.moveTo(x, h);
    ctx.lineTo(x + 18, h);
    ctx.lineTo(x + 34, 0);
    ctx.lineTo(x + 16, 0);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function makeFootpathPaverTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  // Soft weathered concrete mortar groove base
  ctx.fillStyle = '#626468';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#383838';
  bCtx.fillRect(0, 0, size, size);

  // Authentic running-bond weathered concrete brick pavers matching reference ground!
  const brickW = 64;
  const brickH = 32;
  for (let r = 0; r < size / brickH; r++) {
    const offset = (r % 2) * (brickW / 2);
    for (let c = -1; c <= size / brickW; c++) {
      const px = c * brickW + offset;
      const py = r * brickH;
      const h = ((r * 37 + c * 91 + 17) & 15) - 7;
      const base = 152 + h * 2;
      const warm = ((r * 13 + c * 29) & 3) - 1;
      ctx.fillStyle = `rgb(${base + warm * 2}, ${base + 1}, ${base - warm})`;
      ctx.fillRect(px + 2, py + 2, brickW - 4, brickH - 4);

      bCtx.fillStyle = `rgb(${210 + h * 2}, ${210 + h * 2}, ${210 + h * 2})`;
      bCtx.fillRect(px + 2.5, py + 2.5, brickW - 5, brickH - 5);

      // Subtle bevel top/left highlight & bottom/right drop shadow for crisp tactile 3D relief
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px + 3, py + brickH - 3);
      ctx.lineTo(px + 3, py + 3);
      ctx.lineTo(px + brickW - 3, py + 3);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(20, 22, 26, 0.34)';
      ctx.beginPath();
      ctx.moveTo(px + brickW - 3, py + 3);
      ctx.lineTo(px + brickW - 3, py + brickH - 3);
      ctx.lineTo(px + 3, py + brickH - 3);
      ctx.stroke();
    }
  }
  // Surface grit & subtle weathering patches across pavers
  for (let i = 0; i < 6000; i++) {
    const x = (i * 157 + (i % 7) * 13) % size;
    const y = (i * 223 + (i % 11) * 9) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(28,30,34,0.09)' : 'rgba(250,252,255,0.065)';
    ctx.fillRect(x, y, 2, 2);
  }
  for (let i = 0; i < 12; i++) {
    const px = (i * 89) % size;
    const py = (i * 137) % size;
    const grad = ctx.createRadialGradient(px, py, 6, px, py, 56);
    grad.addColorStop(0, 'rgba(34,36,38,0.12)');
    grad.addColorStop(1, 'rgba(34,36,38,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(px - 56, py - 56, 112, 112);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1.6, 1.8);

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(1.6, 1.8);

  return { map, bumpMap };
}

function makeConcreteTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  ctx.fillStyle = '#9ea4aa';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#848484';
  bCtx.fillRect(0, 0, size, size);

  // Subtle top lip shadow & rich lower ambient-occlusion grounding grime
  const ao = ctx.createLinearGradient(0, 0, 0, size);
  ao.addColorStop(0.0, 'rgba(20,24,28,0.20)');
  ao.addColorStop(0.14, 'rgba(255,255,255,0.08)');
  ao.addColorStop(0.45, 'rgba(0,0,0,0.0)');
  ao.addColorStop(1.0, 'rgba(22,26,32,0.44)');
  ctx.fillStyle = ao;
  ctx.fillRect(0, 0, size, size);

  // Precast segmental formwork panel joints & subtle bevel highlights
  for (let gx = 0; gx < size; gx += 128) {
    ctx.fillStyle = 'rgba(26,30,36,0.36)';
    ctx.fillRect(gx, 0, 3, size);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(gx + 3, 0, 2, size);
    bCtx.fillStyle = '#383838';
    bCtx.fillRect(gx, 0, 4, size);
  }
  for (let gy = 0; gy < size; gy += 128) {
    ctx.fillStyle = 'rgba(26,30,36,0.24)';
    ctx.fillRect(0, gy, size, 3);
    bCtx.fillStyle = '#4c4c4c';
    bCtx.fillRect(0, gy, size, 3);
    // Authentic formwork tie-rod dimples inside each panel
    for (let gx = 0; gx < size; gx += 128) {
      for (const [ox, oy] of [
        [24, 24],
        [104, 24],
        [24, 104],
        [104, 104],
      ]) {
        ctx.fillStyle = 'rgba(32,36,42,0.42)';
        ctx.beginPath();
        ctx.arc(gx + ox, gy + oy, 4, 0, Math.PI * 2);
        ctx.fill();
        bCtx.fillStyle = '#202020';
        bCtx.beginPath();
        bCtx.arc(gx + ox, gy + oy, 4.5, 0, Math.PI * 2);
        bCtx.fill();
      }
    }
  }

  // Monsoon rain runoff streaks
  for (let s = 0; s < 42; s++) {
    const sx = (s * 47) % size;
    const sw = 4 + (s % 5) * 4;
    const g = ctx.createLinearGradient(0, 0, 0, size);
    g.addColorStop(0, 'rgba(28,32,38,0.22)');
    g.addColorStop(0.55, 'rgba(28,32,38,0.06)');
    g.addColorStop(1, 'rgba(18,22,26,0.26)');
    ctx.fillStyle = g;
    ctx.fillRect(sx, 0, sw, size);
  }

  // Fine mineral aggregate grain
  for (let i = 0; i < 6500; i++) {
    const x = (i * 157 + (i % 13) * 11) % size;
    const y = (i * 223 + (i % 17) * 7) % size;
    const light = i % 2 === 0;
    ctx.fillStyle = light ? 'rgba(255,255,255,0.055)' : 'rgba(26,30,36,0.07)';
    ctx.fillRect(x, y, 2, 2);
    bCtx.fillStyle = light ? '#9a9a9a' : '#6c6c6c';
    bCtx.fillRect(x, y, 2, 2);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;

  return { map, bumpMap };
}

function makeKerbTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  // Clean weathered precast grey concrete curb blocks with subtle dark expansion joints
  ctx.fillStyle = '#a6a9ad';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#92969b';
  ctx.fillRect(0, 64, 64, 64);
  ctx.fillStyle = 'rgba(34, 38, 42, 0.36)';
  ctx.fillRect(0, 62, 64, 4);
  ctx.fillRect(0, 125, 64, 3);
  const dust = ctx.createLinearGradient(0, 0, 64, 0);
  dust.addColorStop(0, 'rgba(42, 44, 48, 0.24)');
  dust.addColorStop(0.5, 'rgba(255, 255, 255, 0.08)');
  dust.addColorStop(1, 'rgba(42, 44, 48, 0.18)');
  ctx.fillStyle = dust;
  ctx.fillRect(0, 0, 64, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function makeHighwayGantryTexture(
  line1: string,
  line2: string,
  bgHex: string,
  badgeHex: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#f8fafc';
  ctx.lineWidth = 7;
  ctx.strokeRect(8, 8, 496, 144);

  // Route shield badge
  ctx.fillStyle = badgeHex;
  ctx.fillRect(24, 26, 86, 46);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('NH-MH', 67, 57);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(line1, 128, 60);

  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(line2, 28, 122);

  // Upward green highway arrows on right
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 42px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('↑   ↑', 482, 126);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class RoadMaterialLibrary {
  private readonly classMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly asphaltTexture: THREE.CanvasTexture;
  private readonly asphaltBumpTexture: THREE.CanvasTexture;
  private readonly smallLaneTexture: THREE.CanvasTexture;
  private readonly trackTexture: THREE.CanvasTexture;
  private readonly speedBreakerTexture: THREE.CanvasTexture;
  private readonly footpathTexture: THREE.CanvasTexture;
  private readonly footpathBumpTexture: THREE.CanvasTexture;
  private readonly kerbTexture: THREE.CanvasTexture;
  private readonly concreteTexture: THREE.CanvasTexture;
  private readonly concreteBumpTexture: THREE.CanvasTexture;
  private readonly highwaySignTextures: THREE.CanvasTexture[] = [];
  readonly highwaySignMaterials: THREE.MeshBasicMaterial[] = [];
  readonly centerlineMaterial: THREE.MeshBasicMaterial;
  readonly edgeLineMaterial: THREE.MeshBasicMaterial;
  readonly zebraMaterial: THREE.MeshBasicMaterial;
  readonly dividerYellowMaterial: THREE.MeshBasicMaterial;
  readonly footpathMaterial: THREE.MeshStandardMaterial;
  readonly curbMaterial: THREE.MeshStandardMaterial;
  readonly gutterMaterial: THREE.MeshStandardMaterial;
  readonly manholeMaterial: THREE.MeshStandardMaterial;
  readonly speedBreakerMaterial: THREE.MeshStandardMaterial;
  readonly steelRailMaterial: THREE.MeshStandardMaterial;
  readonly sleeperMaterial: THREE.MeshStandardMaterial;
  readonly gantrySteelMaterial: THREE.MeshStandardMaterial;
  readonly oheWireMaterial: THREE.MeshStandardMaterial;
  readonly oheInsulatorMaterial: THREE.MeshStandardMaterial;
  readonly concreteDeckMaterial: THREE.MeshStandardMaterial;
  readonly barrierMaterial: THREE.MeshStandardMaterial;
  readonly pierFootingMaterial: THREE.MeshStandardMaterial;
  readonly bearingPadMaterial: THREE.MeshStandardMaterial;
  readonly railFenceWallMaterial: THREE.MeshStandardMaterial;
  readonly railFenceMeshMaterial: THREE.MeshStandardMaterial;
  readonly bridgeLampGlowMaterial: THREE.MeshStandardMaterial;

  private readonly aniso: number;
  private readonly majorAsphaltClasses = new Set<string>();
  private readonly baseClassColors = new Map<string, number>();

  constructor(maxAnisotropy = 16) {
    const aniso = Math.max(1, Math.min(16, maxAnisotropy));
    this.aniso = aniso;
    this.asphaltTexture = makeAsphaltTexture();
    this.asphaltBumpTexture = makeAsphaltBumpTexture();
    this.smallLaneTexture = makeSmallLaneTexture();
    this.trackTexture = makeTrackTexture();
    this.speedBreakerTexture = makeSpeedBreakerTexture();
    const pavers = makeFootpathPaverTextures();
    this.footpathTexture = pavers.map;
    this.footpathBumpTexture = pavers.bumpMap;
    this.kerbTexture = makeKerbTexture();
    const concrete = makeConcreteTextures();
    this.concreteTexture = concrete.map;
    this.concreteBumpTexture = concrete.bumpMap;

    for (const tex of [
      this.asphaltTexture,
      this.asphaltBumpTexture,
      this.smallLaneTexture,
      this.trackTexture,
      this.speedBreakerTexture,
      this.footpathTexture,
      this.footpathBumpTexture,
      this.kerbTexture,
      this.concreteTexture,
      this.concreteBumpTexture,
    ]) {
      tex.anisotropy = aniso;
    }

    for (const [roadClass, style] of Object.entries(ROAD_STYLES)) {
      const isSmallLane =
        roadClass === 'tertiary' || roadClass === 'minor' || roadClass === 'service';
      const isTrack = roadClass === 'track';
      const isPath = roadClass === 'path';
      const isMajorAsphalt = style.drivable === true && !isSmallLane;
      if (isMajorAsphalt) this.majorAsphaltClasses.add(roadClass);

      const map = isSmallLane
        ? this.smallLaneTexture
        : isTrack
          ? this.trackTexture
          : isPath
            ? this.footpathTexture
            : isMajorAsphalt
              ? this.asphaltTexture
              : null;
      const bumpMap = isPath
        ? this.footpathBumpTexture
        : isMajorAsphalt || isSmallLane || isTrack
          ? this.asphaltBumpTexture
          : null;

      const asphaltRoughness = isMajorAsphalt ? getAsphaltRoughnessMap(aniso) : null;
      const mat = new THREE.MeshStandardMaterial({
        color: style.color,
        map,
        bumpMap,
        bumpScale: isPath ? 0.065 : isSmallLane ? 0.05 : isTrack ? 0.07 : isMajorAsphalt ? 0.042 : 0,
        roughness: isMajorAsphalt ? 1.0 : roadClass === 'rail' || isTrack ? 0.92 : isSmallLane ? 0.86 : 0.82,
        roughnessMap: asphaltRoughness,
        metalness: roadClass === 'rail' ? 0.08 : isMajorAsphalt ? 0.06 : 0.04,
        envMapIntensity: isMajorAsphalt ? 0.95 : 0.72,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      this.classMaterials.set(roadClass, mat);
      this.baseClassColors.set(roadClass, style.color);
    }

    this.gutterMaterial = new THREE.MeshStandardMaterial({
      color: 0x3b4046,
      roughness: 0.56,
      metalness: 0.14,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.manholeMaterial = new THREE.MeshStandardMaterial({
      color: 0x2f3338,
      roughness: 0.36,
      metalness: 0.88,
      envMapIntensity: 1.35,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.speedBreakerMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.speedBreakerTexture,
      roughness: 0.74,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });

    this.centerlineMaterial = new THREE.MeshBasicMaterial({
      color: SCENE_COLORS.roadCenterline,
      transparent: true,
      opacity: 0.84,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    this.edgeLineMaterial = new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.65,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    this.dividerYellowMaterial = new THREE.MeshBasicMaterial({
      color: 0xd4a428,
      transparent: true,
      opacity: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });

    this.zebraMaterial = new THREE.MeshBasicMaterial({
      color: 0xe6e8eb,
      transparent: true,
      opacity: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });

    this.footpathMaterial = new THREE.MeshStandardMaterial({
      color: 0xdedede,
      map: this.footpathTexture,
      bumpMap: this.footpathBumpTexture,
      bumpScale: 0.085,
      roughness: 0.9,
      metalness: 0.03,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });

    this.curbMaterial = new THREE.MeshStandardMaterial({
      color: 0xdbd5c9,
      map: this.kerbTexture,
      roughness: 0.84,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    this.steelRailMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xd4dbe4,
      roughness: 0.2,
      metalness: 0.96,
      anisotropy: 0.75,
      envMapIntensity: 1.75,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });

    this.sleeperMaterial = new THREE.MeshStandardMaterial({
      color: 0x3e2d21,
      roughness: 0.92,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    this.gantrySteelMaterial = new THREE.MeshStandardMaterial({
      color: 0x4b5563,
      roughness: 0.38,
      metalness: 0.84,
      envMapIntensity: 1.35,
    });

    this.oheWireMaterial = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.28,
      metalness: 0.92,
      side: THREE.DoubleSide,
    });

    this.oheInsulatorMaterial = new THREE.MeshPhysicalMaterial({
      color: 0x9f1239,
      roughness: 0.22,
      metalness: 0.12,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
    });

    this.concreteDeckMaterial = new THREE.MeshStandardMaterial({
      color: 0xb2b7be,
      map: this.concreteTexture,
      bumpMap: this.concreteBumpTexture,
      bumpScale: 0.11,
      roughness: 0.86,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });

    this.barrierMaterial = new THREE.MeshStandardMaterial({
      color: 0xc5cacf,
      map: this.concreteTexture,
      bumpMap: this.concreteBumpTexture,
      bumpScale: 0.12,
      roughness: 0.82,
      metalness: 0.06,
      side: THREE.DoubleSide,
    });

    this.pierFootingMaterial = new THREE.MeshStandardMaterial({
      color: 0x6f757d,
      map: this.concreteTexture,
      bumpMap: this.concreteBumpTexture,
      bumpScale: 0.14,
      roughness: 0.92,
      metalness: 0.04,
    });

    this.bearingPadMaterial = new THREE.MeshStandardMaterial({
      color: 0x262a30,
      roughness: 0.62,
      metalness: 0.45,
    });

    this.railFenceWallMaterial = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.9,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });

    this.railFenceMeshMaterial = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.48,
      metalness: 0.72,
      side: THREE.DoubleSide,
    });

    this.bridgeLampGlowMaterial = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xfbbf24,
      emissiveIntensity: 0.3,
      roughness: 0.24,
    });

    const signSpecs: Array<[string, string, string, string]> = [
      ['MUMBAI EXPRESSWAY', 'BWSL · BANDRA · CSIA AIRPORT ✈', '#065f46', '#facc15'],
      ['MARINE DRIVE · NARIMAN PT', 'CSMT FORT · GATEWAY OF INDIA', '#1e40af', '#f59e0b'],
      ['EASTERN FREEWAY', 'DADAR · CHEMBUR · SPEED 60', '#065f46', '#fbbf24'],
      ['WESTERN EXPRESS HWY', 'WORLI · MAHIM · BANDRA WEST', '#1d4ed8', '#fde047'],
    ];
    for (const [l1, l2, bg, badge] of signSpecs) {
      const tex = makeHighwayGantryTexture(l1, l2, bg, badge);
      this.highwaySignTextures.push(tex);
      this.highwaySignMaterials.push(new THREE.MeshBasicMaterial({ map: tex }));
    }
  }

  getMaterial(roadClass: string): THREE.MeshStandardMaterial {
    return this.classMaterials.get(roadClass) ?? this.classMaterials.get('minor')!;
  }

  setNightMode(intensity: number): void {
    this.bridgeLampGlowMaterial.emissiveIntensity = 0.25 + intensity * 1.5;
  }

  setRoadWetness(roughness: number): void {
    const clamped = THREE.MathUtils.clamp(roughness, 0.24, 0.95);
    const isWet = clamped < 0.5;
    const dryRoughnessMap = getAsphaltRoughnessMap(this.aniso);
    const wetRoughnessMap = getWetPuddleRoughnessMap(this.aniso);
    for (const [roadClass, mat] of this.classMaterials.entries()) {
      const baseHex = this.baseClassColors.get(roadClass) ?? 0x999999;
      const isMajor = this.majorAsphaltClasses.has(roadClass);
      if (isMajor) {
        const nextMap = isWet ? wetRoughnessMap : dryRoughnessMap;
        if (mat.roughnessMap !== nextMap) {
          mat.roughnessMap = nextMap;
          mat.needsUpdate = true;
        }
        mat.color.setHex(baseHex).multiplyScalar(isWet ? 0.52 : 1.0);
        mat.roughness = isWet ? 0.92 : 1.0;
        mat.metalness = isWet ? 0.24 : 0.06;
        mat.envMapIntensity = isWet ? 2.15 : 0.95;
      } else {
        mat.color.setHex(baseHex).multiplyScalar(isWet ? 0.64 : 1.0);
        mat.roughness = clamped;
        mat.metalness = isWet ? 0.14 : 0.04;
        mat.envMapIntensity = isWet ? 1.25 : 0.72;
      }
    }
  }

  dispose(): void {
    this.asphaltTexture.dispose();
    this.asphaltBumpTexture.dispose();
    this.smallLaneTexture.dispose();
    this.trackTexture.dispose();
    this.speedBreakerTexture.dispose();
    this.footpathTexture.dispose();
    this.footpathBumpTexture.dispose();
    this.kerbTexture.dispose();
    this.concreteTexture.dispose();
    this.concreteBumpTexture.dispose();
    for (const t of this.highwaySignTextures) t.dispose();
    for (const m of this.highwaySignMaterials) m.dispose();
    for (const m of this.classMaterials.values()) m.dispose();
    this.centerlineMaterial.dispose();
    this.edgeLineMaterial.dispose();
    this.dividerYellowMaterial.dispose();
    this.zebraMaterial.dispose();
    this.footpathMaterial.dispose();
    this.curbMaterial.dispose();
    this.gutterMaterial.dispose();
    this.manholeMaterial.dispose();
    this.speedBreakerMaterial.dispose();
    this.steelRailMaterial.dispose();
    this.sleeperMaterial.dispose();
    this.gantrySteelMaterial.dispose();
    this.oheWireMaterial.dispose();
    this.oheInsulatorMaterial.dispose();
    this.concreteDeckMaterial.dispose();
    this.barrierMaterial.dispose();
    this.pierFootingMaterial.dispose();
    this.bearingPadMaterial.dispose();
    this.railFenceWallMaterial.dispose();
    this.railFenceMeshMaterial.dispose();
    this.bridgeLampGlowMaterial.dispose();
  }
}

function buildOffsetRibbonGeometry(
  points: LocalPoint[],
  offsetCenter: number,
  halfWidth: number,
  y: number,
  uMax = 1.8,
): THREE.BufferGeometry | null {
  if (points.length < 2) return null;

  const leftVerts: LocalPoint[] = [];
  const rightVerts: LocalPoint[] = [];

  for (let i = 0; i < points.length; i++) {
    const prev = points[Math.max(0, i - 1)];
    const curr = points[i];
    const next = points[Math.min(points.length - 1, i + 1)];

    let dx = next.x - prev.x;
    let dz = next.z - prev.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) {
      dx = 1;
      dz = 0;
    } else {
      dx /= len;
      dz /= len;
    }

    const nx = -dz;
    const nz = dx;

    leftVerts.push({
      x: curr.x + nx * (offsetCenter - halfWidth),
      z: curr.z + nz * (offsetCenter - halfWidth),
    });
    rightVerts.push({
      x: curr.x + nx * (offsetCenter + halfWidth),
      z: curr.z + nz * (offsetCenter + halfWidth),
    });
  }

  const segCount = points.length - 1;
  const positions = new Float32Array(segCount * 6 * 3);
  const normals = new Float32Array(segCount * 6 * 3);
  const uvs = new Float32Array(segCount * 6 * 2);

  let pIdx = 0;
  let nIdx = 0;
  let uIdx = 0;

  const pushVert = (vx: number, vz: number, u: number, v: number) => {
    positions[pIdx++] = vx;
    positions[pIdx++] = y;
    positions[pIdx++] = vz;
    normals[nIdx++] = 0;
    normals[nIdx++] = 1;
    normals[nIdx++] = 0;
    uvs[uIdx++] = u;
    uvs[uIdx++] = v;
  };

  let distAccum = 0;
  for (let i = 0; i < segCount; i++) {
    const l0 = leftVerts[i];
    const r0 = rightVerts[i];
    const l1 = leftVerts[i + 1];
    const r1 = rightVerts[i + 1];

    const segLen = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].z - points[i].z);
    const v0 = distAccum * 0.14;
    const v1 = (distAccum + segLen) * 0.14;
    distAccum += segLen;

    pushVert(l0.x, l0.z, 0, v0);
    pushVert(r0.x, r0.z, uMax, v0);
    pushVert(l1.x, l1.z, 0, v1);

    pushVert(r0.x, r0.z, uMax, v0);
    pushVert(r1.x, r1.z, uMax, v1);
    pushVert(l1.x, l1.z, 0, v1);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geom;
}

function buildProfileOffsetRibbonGeometry(
  points: LocalPoint[],
  yAtVertex: number[],
  offsetCenter: number,
  halfWidth: number,
  yDelta = 0,
): THREE.BufferGeometry | null {
  if (points.length < 2) return null;

  const leftVerts: LocalPoint[] = [];
  const rightVerts: LocalPoint[] = [];
  for (let i = 0; i < points.length; i++) {
    const prev = points[Math.max(0, i - 1)];
    const curr = points[i];
    const next = points[Math.min(points.length - 1, i + 1)];
    let dx = next.x - prev.x;
    let dz = next.z - prev.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) {
      dx = 1;
      dz = 0;
    } else {
      dx /= len;
      dz /= len;
    }
    const nx = -dz;
    const nz = dx;
    leftVerts.push({
      x: curr.x + nx * (offsetCenter - halfWidth),
      z: curr.z + nz * (offsetCenter - halfWidth),
    });
    rightVerts.push({
      x: curr.x + nx * (offsetCenter + halfWidth),
      z: curr.z + nz * (offsetCenter + halfWidth),
    });
  }

  const segCount = points.length - 1;
  const positions = new Float32Array(segCount * 6 * 3);
  const uvs = new Float32Array(segCount * 6 * 2);
  let pIdx = 0;
  let uIdx = 0;
  const pushVert = (vx: number, vy: number, vz: number, u: number, v: number) => {
    positions[pIdx++] = vx;
    positions[pIdx++] = vy;
    positions[pIdx++] = vz;
    uvs[uIdx++] = u;
    uvs[uIdx++] = v;
  };

  let distAccum = 0;
  for (let i = 0; i < segCount; i++) {
    const l0 = leftVerts[i];
    const r0 = rightVerts[i];
    const l1 = leftVerts[i + 1];
    const r1 = rightVerts[i + 1];
    const y0 = yAtVertex[i] + yDelta;
    const y1 = yAtVertex[i + 1] + yDelta;
    const segLen = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].z - points[i].z);
    const v0 = distAccum * 0.14;
    const v1 = (distAccum + segLen) * 0.14;
    distAccum += segLen;

    pushVert(l0.x, y0, l0.z, 0, v0);
    pushVert(r0.x, y0, r0.z, 1.8, v0);
    pushVert(l1.x, y1, l1.z, 0, v1);

    pushVert(r0.x, y0, r0.z, 1.8, v0);
    pushVert(r1.x, y1, r1.z, 1.8, v1);
    pushVert(l1.x, y1, l1.z, 0, v1);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.computeVertexNormals();
  return geom;
}

function buildVerticalWallRibbonGeometry(
  points: LocalPoint[],
  offsetCenter: number,
  yBotAtVertex: number[],
  yTopAtVertex: number[],
): THREE.BufferGeometry | null {
  if (points.length < 2) return null;
  const verts: LocalPoint[] = [];
  for (let i = 0; i < points.length; i++) {
    const prev = points[Math.max(0, i - 1)];
    const curr = points[i];
    const next = points[Math.min(points.length - 1, i + 1)];
    let dx = next.x - prev.x;
    let dz = next.z - prev.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) {
      dx = 1;
      dz = 0;
    } else {
      dx /= len;
      dz /= len;
    }
    verts.push({ x: curr.x + -dz * offsetCenter, z: curr.z + dx * offsetCenter });
  }

  const segCount = points.length - 1;
  const positions = new Float32Array(segCount * 6 * 3);
  const uvs = new Float32Array(segCount * 6 * 2);
  let pIdx = 0;
  let uIdx = 0;
  const push = (vx: number, vy: number, vz: number, u: number, v: number) => {
    positions[pIdx++] = vx;
    positions[pIdx++] = vy;
    positions[pIdx++] = vz;
    uvs[uIdx++] = u;
    uvs[uIdx++] = v;
  };
  let uDist = 0;
  for (let i = 0; i < segCount; i++) {
    const a = verts[i];
    const b = verts[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    const u0 = uDist / 9.0;
    uDist += segLen;
    const u1 = uDist / 9.0;
    const b0 = yBotAtVertex[i];
    const t0 = yTopAtVertex[i];
    const b1 = yBotAtVertex[i + 1];
    const t1 = yTopAtVertex[i + 1];
    push(a.x, b0, a.z, u0, 0);
    push(a.x, t0, a.z, u0, 1);
    push(b.x, b1, b.z, u1, 0);
    push(a.x, t0, a.z, u0, 1);
    push(b.x, t1, b.z, u1, 1);
    push(b.x, b1, b.z, u1, 0);
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds an angled concrete Jersey barrier slope along a bridge parapet edge so viaducts
 * catch sunlight with authentic chamfered highway crash-wall geometry.
 */
function buildSlopedWallRibbonGeometry(
  points: LocalPoint[],
  offsetBot: number,
  offsetTop: number,
  yBotAtVertex: number[],
  yTopAtVertex: number[],
): THREE.BufferGeometry | null {
  if (points.length < 2) return null;
  const botVerts: LocalPoint[] = [];
  const topVerts: LocalPoint[] = [];
  for (let i = 0; i < points.length; i++) {
    const prev = points[Math.max(0, i - 1)];
    const curr = points[i];
    const next = points[Math.min(points.length - 1, i + 1)];
    let dx = next.x - prev.x;
    let dz = next.z - prev.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) {
      dx = 1;
      dz = 0;
    } else {
      dx /= len;
      dz /= len;
    }
    const nx = -dz;
    const nz = dx;
    botVerts.push({ x: curr.x + nx * offsetBot, z: curr.z + nz * offsetBot });
    topVerts.push({ x: curr.x + nx * offsetTop, z: curr.z + nz * offsetTop });
  }
  const segCount = points.length - 1;
  const positions = new Float32Array(segCount * 6 * 3);
  const uvs = new Float32Array(segCount * 6 * 2);
  let pIdx = 0;
  let uIdx = 0;
  let uDist = 0;
  const push = (vx: number, vy: number, vz: number, u: number, v: number) => {
    positions[pIdx++] = vx;
    positions[pIdx++] = vy;
    positions[pIdx++] = vz;
    uvs[uIdx++] = u;
    uvs[uIdx++] = v;
  };
  for (let i = 0; i < segCount; i++) {
    const ab = botVerts[i];
    const at = topVerts[i];
    const bb = botVerts[i + 1];
    const bt = topVerts[i + 1];
    const u0 = uDist / 9.0;
    uDist += Math.hypot(bb.x - ab.x, bb.z - ab.z);
    const u1 = uDist / 9.0;
    const b0 = yBotAtVertex[i];
    const t0 = yTopAtVertex[i];
    const b1 = yBotAtVertex[i + 1];
    const t1 = yTopAtVertex[i + 1];
    push(ab.x, b0, ab.z, u0, 0);
    push(at.x, t0, at.z, u0, 1);
    push(bb.x, b1, bb.z, u1, 0);
    push(at.x, t0, at.z, u0, 1);
    push(bt.x, t1, bt.z, u1, 1);
    push(bb.x, b1, bb.z, u1, 0);
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.computeVertexNormals();
  return geom;
}

function buildSingleSegmentWall(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  yBot: number,
  yTop: number,
): THREE.BufferGeometry {
  const positions = new Float32Array([
    ax, yBot, az, ax, yTop, az, bx, yBot, bz,
    ax, yTop, az, bx, yTop, bz, bx, yBot, bz,
  ]);
  const uvs = new Float32Array([
    0, 0, 0, 1, 1, 0,
    0, 1, 1, 1, 1, 0,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

function toSafeNonIndexed(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!geo.index) return geo;
  const out = geo.toNonIndexed();
  geo.dispose();
  return out;
}

function samplePolylineLengths(points: LocalPoint[]): { cumLen: number[]; totalLen: number } {
  const cumLen = [0];
  let totalLen = 0;
  for (let i = 1; i < points.length; i++) {
    totalLen += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
    cumLen.push(totalLen);
  }
  return { cumLen, totalLen };
}

function buildCenterlineDashedGeometry(
  points: LocalPoint[],
  y: number,
  offsetCenter = 0,
): THREE.BufferGeometry[] {
  const pieces: THREE.BufferGeometry[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen < 4) continue;
    const step = 9;
    const dashLen = 4.2;
    const dx = (b.x - a.x) / segLen;
    const dz = (b.z - a.z) / segLen;

    for (let d = 1.5; d + dashLen < segLen - 1.5; d += step) {
      const p0 = { x: a.x + dx * d, z: a.z + dz * d };
      const p1 = { x: a.x + dx * (d + dashLen), z: a.z + dz * (d + dashLen) };
      const g = buildOffsetRibbonGeometry([p0, p1], offsetCenter, 0.13, y + 0.016);
      if (g) pieces.push(g);
    }
  }
  return pieces;
}

function buildProfileCenterlineDashedGeometry(
  points: LocalPoint[],
  yAtVertex: number[],
  yDelta = 0.035,
): THREE.BufferGeometry[] {
  const pieces: THREE.BufferGeometry[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen < 4) continue;
    const step = 9;
    const dashLen = 4.0;
    const dx = (b.x - a.x) / segLen;
    const dz = (b.z - a.z) / segLen;
    const ya = yAtVertex[i];
    const yb = yAtVertex[i + 1];
    for (let d = 1.5; d + dashLen < segLen - 1.5; d += step) {
      const t0 = d / segLen;
      const t1 = (d + dashLen) / segLen;
      const p0 = { x: a.x + dx * d, z: a.z + dz * d };
      const p1 = { x: a.x + dx * (d + dashLen), z: a.z + dz * (d + dashLen) };
      const g = buildProfileOffsetRibbonGeometry(
        [p0, p1],
        [ya + (yb - ya) * t0, ya + (yb - ya) * t1],
        0,
        0.11,
        yDelta,
      );
      if (g) pieces.push(g);
    }
  }
  return pieces;
}

interface ClearParapetRun {
  pts: LocalPoint[];
  ys: number[];
  yKnees: number[];
  yTops: number[];
}

/**
 * Splits one side (`-1` or `+1`) of a bridge polyline into contiguous exterior sub-runs
 * where the above-deck parapet does NOT collide with another bridge deck at the same height.
 * Long segments are subdivided into ~3.5m spans so Y-forks & partial overlaps open cleanly.
 */
function subdivideEdgeForClearParapets(
  pts: LocalPoint[],
  yProfile: number[],
  side: -1 | 1,
  checkOffset: number,
  selfIdx: number,
  allProfiles: readonly OsmBridgeProfile[],
  marginM = 0.85,
  heightTolM = 2.0,
): ClearParapetRun[] {
  const runs: ClearParapetRun[] = [];
  let current: ClearParapetRun | null = null;

  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const ya = yProfile[i];
    const yb = yProfile[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const segLen = Math.hypot(dx, dz);
    if (segLen < 1e-4) continue;

    const dirX = dx / segLen;
    const dirZ = dz / segLen;
    const nx = -dirZ;
    const nz = dirX;
    const steps = segLen > 4.0 ? Math.max(2, Math.ceil(segLen / 3.5)) : 1;

    for (let s = 0; s < steps; s++) {
      const t0 = s / steps;
      const t1 = (s + 1) / steps;
      const p0: LocalPoint = { x: a.x + dx * t0, z: a.z + dz * t0 };
      const p1: LocalPoint = { x: a.x + dx * t1, z: a.z + dz * t1 };
      const y0 = ya + (yb - ya) * t0;
      const y1 = ya + (yb - ya) * t1;

      const midX = (p0.x + p1.x) * 0.5 + nx * side * checkOffset;
      const midZ = (p0.z + p1.z) * 0.5 + nz * side * checkOffset;
      const midY = (y0 + y1) * 0.5;
      const blocked = isParapetEdgeBlockedByOtherBridge(
        midX,
        midZ,
        midY,
        dirX,
        dirZ,
        selfIdx,
        allProfiles,
        marginM,
        heightTolM,
      );

      if (!blocked) {
        if (!current) {
          current = {
            pts: [p0, p1],
            ys: [y0, y1],
            yKnees: [y0 + 0.36, y1 + 0.36],
            yTops: [y0 + 1.12, y1 + 1.12],
          };
          runs.push(current);
        } else {
          current.pts.push(p1);
          current.ys.push(y1);
          current.yKnees.push(y1 + 0.36);
          current.yTops.push(y1 + 1.12);
        }
      } else {
        current = null;
      }
    }
  }
  return runs;
}

function buildZebraCrosswalkGeometry(
  points: LocalPoint[],
  widthM: number,
  y: number,
  allowStart: boolean,
  allowEnd: boolean,
): THREE.BufferGeometry[] {
  const pieces: THREE.BufferGeometry[] = [];
  if (points.length < 2) return pieces;

  // Add crisp pedestrian zebra bars only at validated street junction ends (never mid-road tile splits)
  for (const atStart of [true, false]) {
    if (atStart && !allowStart) continue;
    if (!atStart && !allowEnd) continue;
    const a = atStart ? points[0] : points[points.length - 1];
    const b = atStart ? points[1] : points[points.length - 2];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen < 22) continue;
    const dx = (b.x - a.x) / segLen;
    const dz = (b.z - a.z) / segLen;
    const nx = -dz;
    const nz = dx;

    const baseX = a.x + dx * 4.2;
    const baseZ = a.z + dz * 4.2;
    const span = widthM * 0.4;
    for (let w = -span; w <= span; w += 1.25) {
      const p0 = { x: baseX + nx * w - dx * 1.15, z: baseZ + nz * w - dz * 1.15 };
      const p1 = { x: baseX + nx * w + dx * 1.15, z: baseZ + nz * w + dz * 1.15 };
      const bar = buildOffsetRibbonGeometry([p0, p1], 0, 0.25, y + 0.019);
      if (bar) pieces.push(bar);
    }
  }
  return pieces;
}

function buildRailSleepersGeometry(points: LocalPoint[], y: number): THREE.BufferGeometry[] {
  const pieces: THREE.BufferGeometry[] = [];
  const halfTieLen = 1.15;
  const tieHalfThick = 0.16;

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen < 1.2) continue;
    const dx = (b.x - a.x) / segLen;
    const dz = (b.z - a.z) / segLen;
    const nx = -dz;
    const nz = dx;

    for (let d = 0.8; d < segLen - 0.5; d += 1.45) {
      const cx = a.x + dx * d;
      const cz = a.z + dz * d;
      const p0 = { x: cx - nx * halfTieLen, z: cz - nz * halfTieLen };
      const p1 = { x: cx + nx * halfTieLen, z: cz + nz * halfTieLen };
      const tie = buildOffsetRibbonGeometry([p0, p1], 0, tieHalfThick, y + 0.025);
      if (tie) pieces.push(tie);
    }
  }
  return pieces;
}

export interface BuildRoadsOptions {
  /** Padded cross-tile rail segments (including core corridor tracks) so bridges, OHE clearance & fences match across tile seams. */
  extraRailSegs?: readonly { ax: number; az: number; bx: number; bz: number }[];
  /** Tile world bounds so bridges sliced by vector tile borders stay continuously elevated. */
  tileBounds?: TileBounds2D;
}

export function buildRoadsGroup(
  roads: GeoRoad[],
  materials: RoadMaterialLibrary,
  options: BuildRoadsOptions = {},
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'osm-roads';

  const buckets = new Map<string, THREE.BufferGeometry[]>();
  const centerlines: THREE.BufferGeometry[] = [];
  const edgeLines: THREE.BufferGeometry[] = [];
  const yellowDividers: THREE.BufferGeometry[] = [];
  const zebras: THREE.BufferGeometry[] = [];
  const curbs: THREE.BufferGeometry[] = [];
  const footpaths: THREE.BufferGeometry[] = [];
  const gutters: THREE.BufferGeometry[] = [];
  const manholes: THREE.BufferGeometry[] = [];
  const speedBreakers: THREE.BufferGeometry[] = [];
  const steelRails: THREE.BufferGeometry[] = [];
  const railSleepers: THREE.BufferGeometry[] = [];
  const oheWires: THREE.BufferGeometry[] = [];
  const oheMasts: THREE.BufferGeometry[] = [];
  const oheInsulators: THREE.BufferGeometry[] = [];
  const bridgeSoffits: THREE.BufferGeometry[] = [];
  const bridgeBarriers: THREE.BufferGeometry[] = [];
  const bridgePiers: THREE.BufferGeometry[] = [];
  const bridgeFootings: THREE.BufferGeometry[] = [];
  const bridgeBearings: THREE.BufferGeometry[] = [];
  const bridgeLampPoles: THREE.BufferGeometry[] = [];
  const bridgeLampBulbs: THREE.BufferGeometry[] = [];
  const railFenceWalls: THREE.BufferGeometry[] = [];
  const railFenceRails: THREE.BufferGeometry[] = [];

  // Pre-collect rail segments & ground-level drivable road segments for smart yard fencing, gantry checks & pier clearance
  const allRailSegs: Array<{ ax: number; az: number; bx: number; bz: number }> = [];
  if (options.extraRailSegs) {
    for (const rs of options.extraRailSegs) {
      allRailSegs.push({ ax: rs.ax, az: rs.az, bx: rs.bx, bz: rs.bz });
    }
  }
  const groundRoadSegs: Array<{
    ax: number;
    az: number;
    bx: number;
    bz: number;
    halfW: number;
    roadIdx: number;
    roadClass: string;
  }> = [];
  const bridgeFootprintSegs: Array<{ ax: number; az: number; bx: number; bz: number; halfW: number }> = [];
  for (let rIdx = 0; rIdx < roads.length; rIdx++) {
    const r = roads[rIdx];
    if (r.points.length < 2) continue;
    const style = ROAD_STYLES[r.roadClass];
    if (r.roadClass === 'rail' && !r.isBridge) {
      for (let i = 0; i < r.points.length - 1; i++) {
        allRailSegs.push({
          ax: r.points[i].x,
          az: r.points[i].z,
          bx: r.points[i + 1].x,
          bz: r.points[i + 1].z,
        });
      }
    } else if (style?.drivable && !r.isBridge) {
      for (let i = 0; i < r.points.length - 1; i++) {
        groundRoadSegs.push({
          ax: r.points[i].x,
          az: r.points[i].z,
          bx: r.points[i + 1].x,
          bz: r.points[i + 1].z,
          halfW: style.widthM * 0.5 + 0.5,
          roadIdx: rIdx,
          roadClass: r.roadClass,
        });
      }
    } else if (style?.drivable && r.isBridge) {
      for (let i = 0; i < r.points.length - 1; i++) {
        bridgeFootprintSegs.push({
          ax: r.points[i].x,
          az: r.points[i].z,
          bx: r.points[i + 1].x,
          bz: r.points[i + 1].z,
          halfW: style.widthM * 0.5 + 0.6,
        });
      }
    }
  }

  // Only allow crosswalks where a street genuinely meets a cross-street (not at arbitrary collinear tile splits)
  const isCrosswalkEndpointValid = (
    pt: LocalPoint,
    dirX: number,
    dirZ: number,
    roadIdx: number,
    halfW: number,
  ): boolean => {
    let sawCrossRoad = false;
    for (const gr of groundRoadSegs) {
      if (gr.roadIdx === roadIdx) continue;
      const distSq = pointToSegmentDistSq2D(pt.x, pt.z, gr.ax, gr.az, gr.bx, gr.bz);
      if (distSq > (gr.halfW + halfW + 4.5) * (gr.halfW + halfW + 4.5)) continue;
      const rLen = Math.hypot(gr.bx - gr.ax, gr.bz - gr.az) || 1;
      const dot = Math.abs(((gr.bx - gr.ax) / rLen) * dirX + ((gr.bz - gr.az) / rLen) * dirZ);
      // Collinear continuation or parallel divided carriageway right beside endpoint -> skip zebra!
      if (dot > 0.78) return false;
      if (dot < 0.55) sawCrossRoad = true;
    }
    return sawCrossRoad;
  };

  const placedMastCells = new Set<string>();

  const bridgeConnectivity = computeBridgeEndpointConnectivity(roads, options.tileBounds, allRailSegs);

  // Pre-compute all bridge profiles so every bridge can suppress interior overlapping
  // above-deck parapets, edge stripes, and streetlamps where decks merge, fork, or run twin.
  const allBridgeProfiles: OsmBridgeProfile[] = [];
  const roadToBridgeProfileIdx = new Map<number, number>();
  for (let rIdx = 0; rIdx < roads.length; rIdx++) {
    const road = roads[rIdx];
    const styleKey = ROAD_STYLES[road.roadClass] ? road.roadClass : 'minor';
    const style = ROAD_STYLES[styleKey];
    if (!road.isBridge || !style.drivable) continue;
    const y = getOsmBridgeYBase(style.yOffset);
    const prof = buildOsmBridgeProfile(
      road.points,
      style.widthM,
      y,
      allRailSegs,
      groundRoadSegs,
      bridgeConnectivity.get(rIdx),
    );
    if (prof) {
      roadToBridgeProfileIdx.set(rIdx, allBridgeProfiles.length);
      allBridgeProfiles.push(prof);
    }
  }

  let gantryCount = 0;
  let highwaySeenCount = 0;

  for (let rIdx = 0; rIdx < roads.length; rIdx++) {
    const road = roads[rIdx];
    const styleKey = ROAD_STYLES[road.roadClass] ? road.roadClass : 'minor';
    const style = ROAD_STYLES[styleKey];
    const y = road.isBridge ? getOsmBridgeYBase(style.yOffset) : style.yOffset;

    const selfBridgeIdx = roadToBridgeProfileIdx.get(rIdx);
    const bridgeProfile = selfBridgeIdx !== undefined ? allBridgeProfiles[selfBridgeIdx] : null;

    if (bridgeProfile && selfBridgeIdx !== undefined) {
      const { cumLen, totalLen, yProfile, piers, portalBents } = bridgeProfile;
      const bridgePts = bridgeProfile.points as LocalPoint[];

      const ribbon = buildProfileOffsetRibbonGeometry(bridgePts, yProfile, 0, style.widthM * 0.5);
      if (!ribbon) continue;

      let arr = buckets.get(styleKey);
      if (!arr) {
        arr = [];
        buckets.set(styleKey, arr);
      }
      arr.push(ribbon);

      // Left & right sculpted beveled concrete Jersey barrier parapets + sloped girder belly skirt + solid ramp embankments
      const hw = style.widthM * 0.5;

      // Partition consecutive segments into contiguous SOLID ramp runs vs ELEVATED viaduct runs
      // so the soffit and outer fascia NEVER slope diagonally from y = 0 up to deck height across a seam.
      const runs: Array<{ solid: boolean; start: number; end: number }> = [];
      for (let i = 0; i < bridgePts.length - 1; i++) {
        const segSolid = (yProfile[i] + yProfile[i + 1]) * 0.5 < BRIDGE_SOLID_RAMP_MAX_Y;
        const last = runs[runs.length - 1];
        if (last && last.solid === segSolid) {
          last.end = i + 1;
        } else {
          runs.push({ solid: segSolid, start: i, end: i + 1 });
        }
      }

      for (const run of runs) {
        const subPts = bridgePts.slice(run.start, run.end + 1);
        const subY = yProfile.slice(run.start, run.end + 1);
        const subBot = run.solid
          ? subY.map(() => 0)
          : subY.map((py) => Math.max(0.15, py - 1.18));

        if (!run.solid) {
          // Flat elevated box-girder underside soffit strictly 1.18m beneath asphalt deck
          const soffit = buildProfileOffsetRibbonGeometry(
            subPts,
            subBot,
            0,
            hw + 0.48,
          );
          if (soffit) bridgeSoffits.push(soffit);
        }

        // Always render the BELOW-DECK fascia wall (subBot .. subY) so bridges never look hollow from below
        for (const side of [-1, 1]) {
          const fasciaWall = buildVerticalWallRibbonGeometry(
            subPts,
            side * (hw + 0.48),
            subBot,
            subY,
          );
          if (fasciaWall) bridgeBarriers.push(fasciaWall);
        }
      }

      // Emit ABOVE-DECK concrete parapet dividers, Jersey slopes, parapet cap & white shoulder lines
      // ONLY along clear exterior spans where no other same-height bridge deck overlaps or merges.
      for (const side of [-1, 1] as const) {
        const clearRuns = subdivideEdgeForClearParapets(
          bridgePts,
          yProfile,
          side,
          hw + 0.12,
          selfBridgeIdx,
          allBridgeProfiles,
          0.85,
          2.0,
        );
        for (const cRun of clearRuns) {
          const upperOuterWall = buildVerticalWallRibbonGeometry(
            cRun.pts,
            side * (hw + 0.48),
            cRun.ys,
            cRun.yTops,
          );
          const innerLowerSlope = buildSlopedWallRibbonGeometry(
            cRun.pts,
            side * (hw - 0.14),
            side * (hw + 0.08),
            cRun.ys,
            cRun.yKnees,
          );
          const innerUpperSlope = buildSlopedWallRibbonGeometry(
            cRun.pts,
            side * (hw + 0.08),
            side * (hw + 0.18),
            cRun.yKnees,
            cRun.yTops,
          );
          const cap = buildProfileOffsetRibbonGeometry(
            cRun.pts,
            cRun.yTops,
            side * (hw + 0.33),
            0.17,
          );
          if (upperOuterWall) bridgeBarriers.push(upperOuterWall);
          if (innerLowerSlope) bridgeBarriers.push(innerLowerSlope);
          if (innerUpperSlope) bridgeBarriers.push(innerUpperSlope);
          if (cap) bridgeBarriers.push(cap);

          // Cap start and end cross-sections of each parapet run so ramp mouths never look hollow
          const cLen = cRun.pts.length;
          if (cLen >= 2) {
            for (const endIdx of [0, cLen - 1]) {
              const ep = cRun.pts[endIdx];
              const other = endIdx === 0 ? cRun.pts[1] : cRun.pts[cLen - 2];
              const edx = ep.x - other.x;
              const edz = ep.z - other.z;
              const el = Math.hypot(edx, edz) || 1;
              const enx = endIdx === 0 ? edz / el : -edz / el;
              const enz = endIdx === 0 ? -edx / el : edx / el;
              bridgeBarriers.push(
                buildSingleSegmentWall(
                  ep.x + enx * side * (hw - 0.14),
                  ep.z + enz * side * (hw - 0.14),
                  ep.x + enx * side * (hw + 0.48),
                  ep.z + enz * side * (hw + 0.48),
                  cRun.ys[endIdx],
                  cRun.yTops[endIdx],
                ),
              );
            }
          }

          if (style.hasCenterline) {
            const edgeLine = buildProfileOffsetRibbonGeometry(
              cRun.pts,
              cRun.ys,
              side * (hw - 0.35),
              0.09,
              0.03,
            );
            if (edgeLine) edgeLines.push(edgeLine);
          }
        }
      }

      // Close solid vertical concrete abutment headwalls cleanly where solid ramp meets elevated box girder
      for (let rIdx2 = 0; rIdx2 < runs.length - 1; rIdx2++) {
        const cur = runs[rIdx2];
        const nextRun = runs[rIdx2 + 1];
        if (cur.solid !== nextRun.solid) {
          const seamIdx = cur.end;
          const p = bridgePts[seamIdx];
          const pPrev = bridgePts[Math.max(0, seamIdx - 1)];
          const pNext = bridgePts[Math.min(bridgePts.length - 1, seamIdx + 1)];
          const py = yProfile[seamIdx];
          const dx = pNext.x - pPrev.x;
          const dz = pNext.z - pPrev.z;
          const l = Math.hypot(dx, dz) || 1;
          const nx = -dz / l;
          const nz = dx / l;
          bridgeBarriers.push(
            buildSingleSegmentWall(
              p.x - nx * (hw + 0.48),
              p.z - nz * (hw + 0.48),
              p.x + nx * (hw + 0.48),
              p.z + nz * (hw + 0.48),
              0,
              Math.max(0.4, py - 0.08),
            ),
          );
        }
      }

      // Double yellow center divider only on wide multi-lane bridges; narrow/tertiary bridges get dashed white centerlines
      if (style.hasCenterline) {
        if (styleKey !== 'tertiary' && style.widthM >= 9.5) {
          const divL = buildProfileOffsetRibbonGeometry(bridgePts, yProfile, -0.2, 0.08, 0.04);
          const divR = buildProfileOffsetRibbonGeometry(bridgePts, yProfile, 0.2, 0.08, 0.04);
          if (divL) yellowDividers.push(divL);
          if (divR) yellowDividers.push(divR);
        } else {
          for (const dash of buildProfileCenterlineDashedGeometry(bridgePts, yProfile, 0.035)) {
            centerlines.push(dash);
          }
        }
      }

      // Parapet streetlamps along bridges >= 60m (skip any pole that would sit inside another same-height deck)
      let distSinceLamp = 16;
      for (let i = 1; i < bridgePts.length; i++) {
        if (totalLen < 60) break;
        const d = cumLen[i];
        distSinceLamp += d - cumLen[i - 1];
        const py = yProfile[i];
        if (distSinceLamp >= 36 && py > 1.2) {
          distSinceLamp = 0;
          const pt = bridgePts[i];
          const prev = bridgePts[Math.max(0, i - 1)];
          const next = bridgePts[Math.min(bridgePts.length - 1, i + 1)];
          const segL = Math.hypot(next.x - prev.x, next.z - prev.z) || 1;
          const nx = -(next.z - prev.z) / segL;
          const nz = (next.x - prev.x) / segL;
          for (const side of [-1, 1]) {
            const lx = pt.x + nx * side * (hw + 0.22);
            const lz = pt.z + nz * side * (hw + 0.22);
            if (isPointOnOtherBridgeDeckAtHeight(lx, lz, py, selfBridgeIdx, allBridgeProfiles, 1.1, 2.0)) {
              continue;
            }
            const lampYaw = Math.atan2(-nx * side, -nz * side);
            const pole = toSafeNonIndexed(new THREE.CylinderGeometry(0.075, 0.11, 4.8, 7));
            pole.translate(lx, py + 3.4, lz);
            bridgeLampPoles.push(pole);
            // Cantilevered highway luminaire arm angling inward over the carriageway
            const arm = toSafeNonIndexed(new THREE.BoxGeometry(0.09, 0.09, 1.35));
            arm.rotateX(-0.22);
            arm.rotateY(lampYaw);
            arm.translate(lx - nx * side * 0.58, py + 5.72, lz - nz * side * 0.58);
            bridgeLampPoles.push(arm);
            const bulb = toSafeNonIndexed(new THREE.BoxGeometry(0.28, 0.12, 0.52));
            bulb.rotateY(lampYaw);
            bulb.translate(lx - nx * side * 1.05, py + 5.82, lz - nz * side * 1.05);
            bridgeLampBulbs.push(bulb);
          }
        }
      }

      // Helper to append a multi-part concrete column (pile cap footing + collar + tapered shaft)
      const addConcreteColumn = (cx: number, cz: number, topY: number, radiusTop: number, radiusBot: number, footingRadius: number) => {
        const footingH = 0.95;
        const embedDepth = 1.6; // Extends cleanly below ground/sea so piers never hover
        const totalFootingH = footingH + embedDepth;
        const footing = toSafeNonIndexed(new THREE.CylinderGeometry(footingRadius * 0.92, footingRadius * 1.04, totalFootingH, 8));
        footing.translate(cx, (footingH - embedDepth) * 0.5, cz);
        bridgeFootings.push(footing);

        const collar = toSafeNonIndexed(new THREE.CylinderGeometry(radiusBot * 1.06, radiusBot * 1.24, 0.52, 10));
        collar.translate(cx, footingH + 0.24, cz);
        bridgePiers.push(collar);

        const shaftH = Math.max(0.8, topY - footingH);
        const shaft = toSafeNonIndexed(new THREE.CylinderGeometry(radiusTop, radiusBot, shaftH, 12));
        shaft.translate(cx, footingH + shaftH * 0.5, cz);
        bridgePiers.push(shaft);
      };

      // 1. Multi-part MMRDA concrete center piers (footing + collar + tapered shaft + flared capital + cap + bearings)
      for (const pierInfo of piers) {
        const capTopY = Math.max(1.2, pierInfo.topY); // Flush at py - 1.38 (0.20m below 1.18m soffit)
        let bestIdx = 0;
        let bestD = Infinity;
        for (let i = 0; i < bridgePts.length; i++) {
          const d = Math.hypot(bridgePts[i].x - pierInfo.x, bridgePts[i].z - pierInfo.z);
          if (d < bestD) {
            bestD = d;
            bestIdx = i;
          }
        }
        const prev = bridgePts[Math.max(0, bestIdx - 1)];
        const next = bridgePts[Math.min(bridgePts.length - 1, bestIdx + 1)];
        const yaw = Math.atan2(next.x - prev.x, next.z - prev.z);

        const capH = 0.78;
        const capBotY = capTopY - capH;
        addConcreteColumn(pierInfo.x, pierInfo.z, capBotY - 0.15, 0.84, 1.02, 1.62);

        // Flared hammerhead capital cleanly beneath the crosshead cap
        const flare = toSafeNonIndexed(new THREE.BoxGeometry(Math.min(style.widthM * 0.68, 5.8), 0.62, 1.95));
        flare.rotateY(yaw);
        flare.translate(pierInfo.x, capBotY - 0.24, pierInfo.z);
        bridgePiers.push(flare);

        // Full-width crosshead pier cap beam seated cleanly underneath the deck soffit
        const cap = toSafeNonIndexed(new THREE.BoxGeometry(style.widthM + 0.9, capH, 2.05));
        cap.rotateY(yaw);
        cap.translate(pierInfo.x, capBotY + capH * 0.5, pierInfo.z);
        bridgePiers.push(cap);

        // Twin elastomeric bearing pads seated snugly between cap top (py - 1.38) and soffit (py - 1.18)
        const bearingOff = Math.max(1.5, style.widthM * 0.3);
        const bxDir = Math.cos(yaw);
        const bzDir = -Math.sin(yaw);
        for (const side of [-1, 1]) {
          const pad = toSafeNonIndexed(new THREE.BoxGeometry(0.85, 0.22, 0.92));
          pad.rotateY(yaw);
          pad.translate(
            pierInfo.x + bxDir * side * bearingOff,
            capTopY + 0.11,
            pierInfo.z + bzDir * side * bearingOff,
          );
          bridgeBearings.push(pad);
        }
      }

      // 2. Twin-column straddle portal bents (clear active roads & rail tracks below without leaving floating spans!)
      for (const bent of portalBents) {
        const capTopY = Math.max(1.2, bent.topY); // Flush at py - 1.38 (strictly below deck soffit!)
        const beamH = 0.84;
        const beamBotY = capTopY - beamH;
        addConcreteColumn(bent.leftX, bent.leftZ, beamBotY + 0.12, 0.72, 0.86, 1.35);
        addConcreteColumn(bent.rightX, bent.rightZ, beamBotY + 0.12, 0.72, 0.86, 1.35);

        // Heavy overhead concrete portal crosshead beam bridging both outer columns strictly below the soffit
        const beam = toSafeNonIndexed(new THREE.BoxGeometry(bent.spanWidthM + 1.55, beamH, 1.88));
        beam.rotateY(bent.yawRad);
        beam.translate(bent.cx, beamBotY + beamH * 0.5, bent.cz);
        bridgePiers.push(beam);

        // Bearing pads under the box-girder soffit edges (centered under deck, even for asymmetric portal spans)
        const bxDir = Math.cos(bent.yawRad);
        const bzDir = -Math.sin(bent.yawRad);
        const bearingOff = Math.max(1.5, style.widthM * 0.3);
        const padCx = bent.deckCx ?? bent.cx;
        const padCz = bent.deckCz ?? bent.cz;
        for (const side of [-1, 1]) {
          const pad = toSafeNonIndexed(new THREE.BoxGeometry(0.85, 0.22, 0.92));
          pad.rotateY(bent.yawRad);
          pad.translate(
            padCx + bxDir * side * bearingOff,
            capTopY + 0.11,
            padCz + bzDir * side * bearingOff,
          );
          bridgeBearings.push(pad);
        }
      }
      continue;
    }

    const ribbon = buildOffsetRibbonGeometry(road.points, 0, style.widthM * 0.5, y, 1.0);
    if (!ribbon) continue;

    let arr = buckets.get(styleKey);
    if (!arr) {
      arr = [];
      buckets.set(styleKey, arr);
    }
    arr.push(ribbon);

    if (style.hasCenterline) {
      const isHighway = styleKey === 'motorway' || styleKey === 'trunk' || styleKey === 'primary';
      if (isHighway) {
        // Double yellow center divider + dual dashed lane markings + crisp white shoulders
        const divL = buildOffsetRibbonGeometry(road.points, -0.22, 0.09, y + 0.017);
        const divR = buildOffsetRibbonGeometry(road.points, 0.22, 0.09, y + 0.017);
        if (divL) yellowDividers.push(divL);
        if (divR) yellowDividers.push(divR);

        const edgeL = buildOffsetRibbonGeometry(road.points, -style.widthM * 0.5 + 0.35, 0.1, y + 0.015);
        const edgeR = buildOffsetRibbonGeometry(road.points, style.widthM * 0.5 - 0.35, 0.1, y + 0.015);
        if (edgeL) edgeLines.push(edgeL);
        if (edgeR) edgeLines.push(edgeR);

        for (const d of buildCenterlineDashedGeometry(road.points, y, -style.widthM * 0.24)) {
          centerlines.push(d);
        }
        for (const d of buildCenterlineDashedGeometry(road.points, y, style.widthM * 0.24)) {
          centerlines.push(d);
        }
      } else {
        for (const d of buildCenterlineDashedGeometry(road.points, y, 0)) {
          centerlines.push(d);
        }
      }

      if (!road.isBridge && (styleKey === 'primary' || styleKey === 'secondary') && rIdx % 2 === 0 && road.points.length >= 2) {
        const s0 = road.points[0];
        const s1 = road.points[1];
        const sLen = Math.hypot(s1.x - s0.x, s1.z - s0.z) || 1;
        const e0 = road.points[road.points.length - 1];
        const e1 = road.points[road.points.length - 2];
        const eLen = Math.hypot(e1.x - e0.x, e1.z - e0.z) || 1;
        const allowStart = isCrosswalkEndpointValid(
          s0,
          (s1.x - s0.x) / sLen,
          (s1.z - s0.z) / sLen,
          rIdx,
          style.widthM * 0.5,
        );
        const allowEnd = isCrosswalkEndpointValid(
          e0,
          (e1.x - e0.x) / eLen,
          (e1.z - e0.z) / eLen,
          rIdx,
          style.widthM * 0.5,
        );
        if (allowStart || allowEnd) {
          for (const z of buildZebraCrosswalkGeometry(road.points, style.widthM, y, allowStart, allowEnd)) {
            zebras.push(z);
          }
        }
      }
    }

    // Raised paved footpaths ("phut path") + concrete kerbs + small-road gutters, manholes & speed breakers
    // Kept outside `style.hasCenterline` so minor & service lanes actually get realistic edges!
    const isHighway = styleKey === 'motorway' || styleKey === 'trunk' || styleKey === 'primary';
    if (
      !road.isBridge &&
      (styleKey === 'trunk' ||
        styleKey === 'primary' ||
        styleKey === 'secondary' ||
        styleKey === 'tertiary' ||
        styleKey === 'minor')
    ) {
      const halfW = style.widthM * 0.5;
      const fpHalf = styleKey === 'minor' ? 0.56 : 1.02;
      const kerbOffset = halfW + 0.16;
      const fpOffset = halfW + 0.28 + fpHalf;

      const isDividedMedianSide = (sideSign: -1 | 1): boolean => {
        if (styleKey !== 'trunk' && styleKey !== 'primary' && styleKey !== 'secondary') {
          return false;
        }
        if (road.points.length < 2) return false;
        let hits = 0;
        let checks = 0;
        const sampleFracs = [0.25, 0.5, 0.75];
        for (const frac of sampleFracs) {
          const idx = Math.min(road.points.length - 2, Math.floor(frac * (road.points.length - 1)));
          const a = road.points[idx];
          const b = road.points[idx + 1];
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const len = Math.hypot(dx, dz);
          if (len < 2) continue;
          checks++;
          const tx = dx / len;
          const tz = dz / len;
          // Side normal matching buildOffsetRibbonGeometry convention: (-tz, tx)
          const nx = -tz * sideSign;
          const nz = tx * sideSign;
          const mx = (a.x + b.x) * 0.5;
          const mz = (a.z + b.z) * 0.5;
          for (const other of groundRoadSegs) {
            if (other.roadIdx === rIdx) continue;
            if (
              other.roadClass !== 'motorway' &&
              other.roadClass !== 'trunk' &&
              other.roadClass !== 'primary' &&
              other.roadClass !== 'secondary'
            ) {
              continue;
            }
            const odx = other.bx - other.ax;
            const odz = other.bz - other.az;
            const olen = Math.hypot(odx, odz);
            if (olen < 2) continue;
            const dot = Math.abs((odx / olen) * tx + (odz / olen) * tz);
            if (dot < 0.76) continue;
            const omx = (other.ax + other.bx) * 0.5;
            const omz = (other.az + other.bz) * 0.5;
            const relX = omx - mx;
            const relZ = omz - mz;
            const projSide = relX * nx + relZ * nz;
            const projAlong = Math.abs(relX * tx + relZ * tz);
            if (projAlong < olen * 0.65 + len * 0.65 && projSide > 1.5 && projSide < halfW + other.halfW + 6.5) {
              hits++;
              break;
            }
          }
        }
        return checks > 0 && hits >= Math.max(1, checks - 1);
      };

      const skipLeft = isDividedMedianSide(-1);
      const skipRight = isDividedMedianSide(1);

      if (!skipLeft) {
        const kerbL = buildOffsetRibbonGeometry(road.points, -kerbOffset, 0.15, y - 0.004);
        if (kerbL) curbs.push(kerbL);
        const fpL = buildOffsetRibbonGeometry(road.points, -fpOffset, fpHalf, y - 0.012);
        if (fpL) footpaths.push(fpL);
      }
      if (!skipRight) {
        const kerbR = buildOffsetRibbonGeometry(road.points, kerbOffset, 0.15, y - 0.004);
        if (kerbR) curbs.push(kerbR);
        const fpR = buildOffsetRibbonGeometry(road.points, fpOffset, fpHalf, y - 0.012);
        if (fpR) footpaths.push(fpR);
      }
    }

    // Small-road authenticity: damp storm-drain gutters, low kerbs on service lanes,
    // cast-iron circular manhole covers, and low-profile yellow/black speed breakers
    if (!road.isBridge && (styleKey === 'tertiary' || styleKey === 'minor' || styleKey === 'service')) {
      const halfW = style.widthM * 0.5;
      const gL = buildOffsetRibbonGeometry(road.points, -halfW + 0.18, 0.16, y + 0.008);
      const gR = buildOffsetRibbonGeometry(road.points, halfW - 0.18, 0.16, y + 0.008);
      if (gL) gutters.push(gL);
      if (gR) gutters.push(gR);

      if (styleKey === 'service') {
        const sKL = buildOffsetRibbonGeometry(road.points, -halfW - 0.09, 0.1, y - 0.004);
        const sKR = buildOffsetRibbonGeometry(road.points, halfW + 0.09, 0.1, y - 0.004);
        if (sKL) curbs.push(sKL);
        if (sKR) curbs.push(sKR);
      }

      let distSinceManhole = 12;
      let distSinceBreaker = 22;
      for (let i = 0; i < road.points.length - 1; i++) {
        const a = road.points[i];
        const b = road.points[i + 1];
        const segLen = Math.hypot(b.x - a.x, b.z - a.z);
        if (segLen < 6) continue;
        const dx = (b.x - a.x) / segLen;
        const dz = (b.z - a.z) / segLen;
        const nx = -dz;
        const nz = dx;
        const yaw = Math.atan2(dx, dz);

        if (manholes.length < 360) {
          for (let d = Math.max(3, 34 - distSinceManhole); d < segLen - 3; d += 34) {
            const side = ((rIdx + i + Math.floor(d)) & 1) === 0 ? -1 : 1;
            const off = Math.min(halfW - 1.0, 1.3) * side;
            const mh = toSafeNonIndexed(new THREE.CylinderGeometry(0.38, 0.4, 0.025, 10));
            mh.translate(a.x + dx * d + nx * off, y + 0.014, a.z + dz * d + nz * off);
            manholes.push(mh);
          }
          distSinceManhole = (distSinceManhole + segLen) % 34;
        }

        if (
          (styleKey === 'tertiary' || styleKey === 'minor') &&
          segLen >= 28 &&
          speedBreakers.length < 180
        ) {
          for (let d = Math.max(12, 65 - distSinceBreaker); d < segLen - 12; d += 65) {
            const hump = toSafeNonIndexed(new THREE.BoxGeometry(style.widthM - 0.5, 0.032, 0.92));
            hump.rotateY(yaw);
            hump.translate(a.x + dx * d, y + 0.018, a.z + dz * d);
            speedBreakers.push(hump);
          }
          distSinceBreaker = (distSinceBreaker + segLen) % 65;
        }
      }
    }

    if (style.hasCenterline) {
      // Overhead Mumbai Highway Gantry Signs & Expressway Billboards (strictly clear of neighboring lanes/forks/rails/bridges)
      if (isHighway && !road.isBridge && road.points.length >= 2) {
        const shouldPlaceGantry = highwaySeenCount % 4 === 0 && gantryCount < 5;
        highwaySeenCount++;
        if (shouldPlaceGantry) {
          const spanW = style.widthM + 2.8;
          let chosenMid: { x: number; z: number; dx: number; dz: number } | null = null;
          const startIdx = Math.floor(road.points.length / 2);
          for (const shift of [0, -1, 1, -2, 2]) {
            const idx = startIdx + shift;
            if (idx < 1 || idx >= road.points.length) continue;
            const p0 = road.points[idx - 1];
            const p1 = road.points[idx];
            const dx = p1.x - p0.x;
            const dz = p1.z - p0.z;
            const len = Math.hypot(dx, dz);
            if (len < 18) continue;
            const mx = (p0.x + p1.x) * 0.5;
            const mz = (p0.z + p1.z) * 0.5;
            if (
              isGantryPlacementClear(
                mx,
                mz,
                dx,
                dz,
                spanW,
                rIdx,
                groundRoadSegs,
                allRailSegs,
                bridgeFootprintSegs,
              )
            ) {
              chosenMid = { x: mx, z: mz, dx, dz };
              break;
            }
          }

          if (chosenMid) {
            const gantry = new THREE.Group();
            gantry.position.set(chosenMid.x, 0, chosenMid.z);
            gantry.rotation.y = Math.atan2(chosenMid.dx, chosenMid.dz);

            for (const sx of [-spanW * 0.5, spanW * 0.5]) {
              const post = new THREE.Mesh(
                new THREE.CylinderGeometry(0.18, 0.22, 6.2, 8),
                materials.gantrySteelMaterial,
              );
              post.position.set(sx, 3.1, 0);
              post.castShadow = true;
              gantry.add(post);
            }

            const truss = new THREE.Mesh(
              new THREE.BoxGeometry(spanW + 0.6, 0.36, 0.36),
              materials.gantrySteelMaterial,
            );
            truss.position.set(0, 6.05, 0);
            gantry.add(truss);

            const signMat =
              materials.highwaySignMaterials[gantryCount % materials.highwaySignMaterials.length];
            const board = new THREE.Mesh(new THREE.BoxGeometry(7.6, 2.25, 0.16), signMat);
            board.position.set(0, 6.45, 0);
            gantry.add(board);

            group.add(gantry);
            gantryCount++;
          }
        }
      }
    }

    if (styleKey === 'rail') {
      // Elevated railway viaducts (e.g. Harbour/Metro/river bridges) stay clear above ground streets
      const railBridgeProf =
        road.isBridge && road.points.length >= 2
          ? buildOsmBridgeProfile(road.points, style.widthM + 1.2, 0.18, [], groundRoadSegs)
          : null;
      if (railBridgeProf) {
        const rbPts = railBridgeProf.points as LocalPoint[];
        const rbY = railBridgeProf.yProfile.map((py) => Math.min(6.0, py * 0.72));
        const rbSoffitY = rbY.map((py) => Math.max(0.02, py - 0.85));
        const rbHW = style.widthM * 0.5 + 0.45;
        const deckSlab = buildProfileOffsetRibbonGeometry(rbPts, rbY, 0, rbHW, 0);
        if (deckSlab) bridgeSoffits.push(deckSlab);
        const soffit = buildProfileOffsetRibbonGeometry(rbPts, rbSoffitY, 0, rbHW + 0.25, 0);
        if (soffit) bridgeSoffits.push(soffit);
        const lRail = buildProfileOffsetRibbonGeometry(rbPts, rbY, -0.84, 0.09, 0.05);
        const rRail = buildProfileOffsetRibbonGeometry(rbPts, rbY, 0.84, 0.09, 0.05);
        if (lRail) steelRails.push(lRail);
        if (rRail) steelRails.push(rRail);
        const cWire = buildProfileOffsetRibbonGeometry(rbPts, rbY, 0, 0.045, 5.28);
        const mWire = buildProfileOffsetRibbonGeometry(rbPts, rbY, 0, 0.032, 5.94);
        if (cWire) oheWires.push(cWire);
        if (mWire) oheWires.push(mWire);
        for (const side of [-1, 1]) {
          const wall = buildVerticalWallRibbonGeometry(
            rbPts,
            side * (rbHW + 0.15),
            rbSoffitY,
            rbY.map((py) => py + 0.85),
          );
          if (wall) bridgeBarriers.push(wall);
        }
        for (const pierInfo of railBridgeProf.piers) {
          const pierH = Math.max(0.8, Math.min(5.2, pierInfo.topY * 0.72));
          const foot = toSafeNonIndexed(new THREE.CylinderGeometry(1.15, 1.32, 1.8, 8));
          foot.translate(pierInfo.x, -0.35, pierInfo.z);
          bridgeFootings.push(foot);
          const pier = toSafeNonIndexed(new THREE.CylinderGeometry(0.68, 0.86, pierH, 10));
          pier.translate(pierInfo.x, pierH * 0.5, pierInfo.z);
          bridgePiers.push(pier);
          const cap = toSafeNonIndexed(new THREE.BoxGeometry(style.widthM + 1.8, 0.62, 1.65));
          cap.translate(pierInfo.x, pierH - 0.1, pierInfo.z);
          bridgePiers.push(cap);
        }
        for (const bent of railBridgeProf.portalBents) {
          const bH = Math.max(0.8, Math.min(5.2, bent.topY * 0.72));
          for (const [lx, lz] of [
            [bent.leftX, bent.leftZ],
            [bent.rightX, bent.rightZ],
          ]) {
            const foot = toSafeNonIndexed(new THREE.CylinderGeometry(0.95, 1.12, 1.8, 8));
            foot.translate(lx, -0.35, lz);
            bridgeFootings.push(foot);
            const col = toSafeNonIndexed(new THREE.CylinderGeometry(0.56, 0.7, bH, 10));
            col.translate(lx, bH * 0.5, lz);
            bridgePiers.push(col);
          }
          const beam = toSafeNonIndexed(new THREE.BoxGeometry(bent.spanWidthM + 1.4, 0.72, 1.6));
          beam.rotateY(bent.yawRad);
          beam.translate(bent.cx, bH - 0.08, bent.cz);
          bridgePiers.push(beam);
        }
        continue;
      }

      const leftRail = buildOffsetRibbonGeometry(road.points, -0.84, 0.09, y + 0.05);
      const rightRail = buildOffsetRibbonGeometry(road.points, 0.84, 0.09, y + 0.05);
      if (leftRail) steelRails.push(leftRail);
      if (rightRail) steelRails.push(rightRail);

      const sleepers = buildRailSleepersGeometry(road.points, y);
      for (const s of sleepers) railSleepers.push(s);

      // Full multi-track 25kV AC OHE catenary & contact wires above EVERY parallel OSM rail line
      const contactWire = buildOffsetRibbonGeometry(road.points, 0, 0.045, 5.42);
      const messengerWire = buildOffsetRibbonGeometry(road.points, 0, 0.032, 6.08);
      if (contactWire) oheWires.push(contactWire);
      if (messengerWire) oheWires.push(messengerWire);

      let distSinceDropper = 0;
      let distSinceMast = 22;

      for (let i = 0; i < road.points.length - 1; i++) {
        const a = road.points[i];
        const b = road.points[i + 1];
        const segLen = Math.hypot(b.x - a.x, b.z - a.z);
        if (segLen < 1.5) continue;
        const dx = (b.x - a.x) / segLen;
        const dz = (b.z - a.z) / segLen;
        const nx = -dz;
        const nz = dx;
        const yaw = Math.atan2(dx, dz);

        // Vertical catenary droppers connecting messenger (6.08m) to contact wire (5.42m)
        for (let d = Math.max(0, 18 - distSinceDropper); d < segLen; d += 18) {
          const cx = a.x + dx * d;
          const cz = a.z + dz * d;
          const dropper = toSafeNonIndexed(new THREE.BoxGeometry(0.05, 0.68, 0.05));
          dropper.translate(cx, 5.75, cz);
          oheWires.push(dropper);
        }
        distSinceDropper = (distSinceDropper + segLen) % 18;

        // OHE portal cross-arms & masts (spatially deduplicated so yards like CSMT share clean overhead frames)
        if (!road.isBridge) {
          const { fenceLeft, fenceRight } = detectExteriorRailSides(
            a.x,
            a.z,
            b.x,
            b.z,
            allRailSegs,
            17.5,
            3.0,
          );

          // Skip fence across ground-level road crossings AND bridge ramp footprints
          const mx = (a.x + b.x) * 0.5;
          const mz = (a.z + b.z) * 0.5;
          let crossesRoadOrBridge = false;
          for (const gr of groundRoadSegs) {
            const hwSq = (gr.halfW + 1.2) * (gr.halfW + 1.2);
            if (
              pointToSegmentDistSq2D(mx, mz, gr.ax, gr.az, gr.bx, gr.bz) < hwSq ||
              pointToSegmentDistSq2D(a.x, a.z, gr.ax, gr.az, gr.bx, gr.bz) < hwSq ||
              pointToSegmentDistSq2D(b.x, b.z, gr.ax, gr.az, gr.bx, gr.bz) < hwSq
            ) {
              crossesRoadOrBridge = true;
              break;
            }
          }
          if (!crossesRoadOrBridge) {
            for (const bs of bridgeFootprintSegs) {
              const bwSq = (bs.halfW + 1.4) * (bs.halfW + 1.4);
              if (
                pointToSegmentDistSq2D(mx, mz, bs.ax, bs.az, bs.bx, bs.bz) < bwSq ||
                pointToSegmentDistSq2D(a.x, a.z, bs.ax, bs.az, bs.bx, bs.bz) < bwSq ||
                pointToSegmentDistSq2D(b.x, b.z, bs.ax, bs.az, bs.bx, bs.bz) < bwSq
              ) {
                crossesRoadOrBridge = true;
                break;
              }
            }
          }

          if (!crossesRoadOrBridge && segLen >= 3.0) {
            const fenceOffset = 2.85;
            if (fenceLeft) {
              railFenceWalls.push(
                buildSingleSegmentWall(
                  a.x - nx * fenceOffset,
                  a.z - nz * fenceOffset,
                  b.x - nx * fenceOffset,
                  b.z - nz * fenceOffset,
                  0,
                  1.05,
                ),
              );
              railFenceRails.push(
                buildSingleSegmentWall(
                  a.x - nx * fenceOffset,
                  a.z - nz * fenceOffset,
                  b.x - nx * fenceOffset,
                  b.z - nz * fenceOffset,
                  1.62,
                  1.82,
                ),
              );
              railFenceRails.push(
                buildSingleSegmentWall(
                  a.x - nx * fenceOffset,
                  a.z - nz * fenceOffset,
                  b.x - nx * fenceOffset,
                  b.z - nz * fenceOffset,
                  1.26,
                  1.42,
                ),
              );
            }
            if (fenceRight) {
              railFenceWalls.push(
                buildSingleSegmentWall(
                  a.x + nx * fenceOffset,
                  a.z + nz * fenceOffset,
                  b.x + nx * fenceOffset,
                  b.z + nz * fenceOffset,
                  0,
                  1.05,
                ),
              );
              railFenceRails.push(
                buildSingleSegmentWall(
                  a.x + nx * fenceOffset,
                  a.z + nz * fenceOffset,
                  b.x + nx * fenceOffset,
                  b.z + nz * fenceOffset,
                  1.62,
                  1.82,
                ),
              );
              railFenceRails.push(
                buildSingleSegmentWall(
                  a.x + nx * fenceOffset,
                  a.z + nz * fenceOffset,
                  b.x + nx * fenceOffset,
                  b.z + nz * fenceOffset,
                  1.26,
                  1.42,
                ),
              );
            }
          }

          for (let d = Math.max(0, 48 - distSinceMast); d < segLen; d += 48) {
            const cx = a.x + dx * d;
            const cz = a.z + dz * d;
            const cellKey = `${Math.round(cx / 18)},${Math.round(cz / 18)}`;

            // Skip masts right inside an elevated bridge footprint so poles never poke through decks/parapets
            let underBridge = false;
            for (const bs of bridgeFootprintSegs) {
              const padSq = (bs.halfW + 1.8) * (bs.halfW + 1.8);
              if (pointToSegmentDistSq2D(cx, cz, bs.ax, bs.az, bs.bx, bs.bz) < padSq) {
                underBridge = true;
                break;
              }
            }
            if (underBridge) continue;

            // Only place OHE cantilever arms & insulators where grounded exterior masts anchor them!
            // Interior tracks inside multi-track yards (CSMT, Churchgate, Dadar) keep clean
            // overhead catenary wires + droppers without floating unsupported crossarms or dots.
            if (!fenceLeft && !fenceRight) continue;

            const sideSign = fenceLeft ? -1 : 1;
            const mastX = cx + sideSign * nx * 2.65;
            const mastZ = cz + sideSign * nz * 2.65;

            if (!placedMastCells.has(cellKey)) {
              placedMastCells.add(cellKey);
              const post = toSafeNonIndexed(new THREE.BoxGeometry(0.24, 6.85, 0.24));
              post.translate(mastX, 3.425, mastZ);
              oheMasts.push(post);
            }

            // Cantilever top bracket anchored flush into the mast head and reaching over the track center
            const arm = toSafeNonIndexed(new THREE.BoxGeometry(2.9, 0.12, 0.12));
            arm.rotateY(yaw);
            arm.translate(cx + sideSign * nx * 1.3, 6.42, cz + sideSign * nz * 1.3);
            oheMasts.push(arm);

            // Slanted registration brace connecting mast lower mount up to bracket tip
            const regArm = toSafeNonIndexed(new THREE.BoxGeometry(2.4, 0.08, 0.08));
            regArm.rotateY(yaw);
            regArm.translate(cx + sideSign * nx * 1.15, 6.1, cz + sideSign * nz * 1.15);
            oheMasts.push(regArm);

            // Red porcelain insulator mounted cleanly on the mast bracket near the mast side
            const insulator = toSafeNonIndexed(new THREE.CylinderGeometry(0.085, 0.085, 0.34, 6));
            insulator.rotateZ(Math.PI * 0.5);
            insulator.rotateY(yaw);
            insulator.translate(cx + sideSign * nx * 2.05, 6.42, cz + sideSign * nz * 2.05);
            oheInsulators.push(insulator);
          }
          distSinceMast = (distSinceMast + segLen) % 48;
        }
      }
    }
  }

  for (const [roadClass, geoms] of buckets.entries()) {
    if (geoms.length === 0) continue;
    const merged = mergeGeometries(geoms, false);
    for (const g of geoms) g.dispose();
    if (!merged) continue;
    merged.computeBoundingSphere();

    const mesh = new THREE.Mesh(merged, materials.getMaterial(roadClass));
    mesh.receiveShadow = true;
    mesh.name = `roads-${roadClass}`;
    group.add(mesh);
  }

  const addMerged = (
    list: THREE.BufferGeometry[],
    mat: THREE.Material,
    name: string,
    receiveShadow = false,
    castShadow = false,
  ) => {
    if (list.length === 0) return;
    const merged = mergeGeometries(list, false);
    for (const g of list) g.dispose();
    if (!merged) return;
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, mat);
    mesh.receiveShadow = receiveShadow;
    mesh.castShadow = castShadow;
    mesh.name = name;
    group.add(mesh);
  };

  addMerged(footpaths, materials.footpathMaterial, 'roads-footpaths', true);
  addMerged(curbs, materials.curbMaterial, 'roads-curbs', true);
  addMerged(gutters, materials.gutterMaterial, 'roads-gutters', true);
  addMerged(manholes, materials.manholeMaterial, 'roads-manholes', true);
  addMerged(speedBreakers, materials.speedBreakerMaterial, 'roads-speed-breakers', true);
  addMerged(edgeLines, materials.edgeLineMaterial, 'roads-edge-lines', true);
  addMerged(yellowDividers, materials.dividerYellowMaterial, 'roads-yellow-dividers', true);
  addMerged(zebras, materials.zebraMaterial, 'roads-zebra-crosswalks', true);
  addMerged(centerlines, materials.centerlineMaterial, 'roads-centerlines', true);
  addMerged(railSleepers, materials.sleeperMaterial, 'rails-sleepers', true);
  addMerged(steelRails, materials.steelRailMaterial, 'rails-steel');
  addMerged(oheWires, materials.oheWireMaterial, 'rails-ohe-wires');
  addMerged(oheMasts, materials.gantrySteelMaterial, 'rails-ohe-masts', false, true);
  addMerged(oheInsulators, materials.oheInsulatorMaterial, 'rails-ohe-insulators');
  addMerged(bridgeSoffits, materials.concreteDeckMaterial, 'bridges-soffits', true, true);
  addMerged(bridgeBarriers, materials.barrierMaterial, 'bridges-barriers', true, true);
  addMerged(bridgePiers, materials.concreteDeckMaterial, 'bridges-piers', true, true);
  addMerged(bridgeFootings, materials.pierFootingMaterial, 'bridges-pier-footings', true, true);
  addMerged(bridgeBearings, materials.bearingPadMaterial, 'bridges-bearing-pads', false, false);
  addMerged(bridgeLampPoles, materials.gantrySteelMaterial, 'bridges-lamp-poles', false, true);
  addMerged(bridgeLampBulbs, materials.bridgeLampGlowMaterial, 'bridges-lamp-bulbs');
  addMerged(railFenceWalls, materials.railFenceWallMaterial, 'rails-boundary-walls', true);
  addMerged(railFenceRails, materials.railFenceMeshMaterial, 'rails-boundary-fences');

  return group;
}
