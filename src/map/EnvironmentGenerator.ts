import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROAD_STYLES } from '../config/mapConfig';
import { pointToSegmentDistSq2D } from './bridgeLogic';
import type { LocalPoint } from './CoordinateSystem';
import type { GeoPolygonFeature, GeoRoad } from './MapDataProvider';

function makeMaidanGrassTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#3f6f36';
  ctx.fillRect(0, 0, size, size);

  // Soft natural dry/lush maidan patches
  for (let i = 0; i < 110; i++) {
    const px = (i * 73) % size;
    const py = (i * 139) % size;
    const r = 10 + (i % 22);
    ctx.fillStyle =
      i % 3 === 0
        ? 'rgba(86, 132, 62, 0.24)'
        : i % 3 === 1
          ? 'rgba(46, 86, 40, 0.22)'
          : 'rgba(128, 126, 72, 0.16)';
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Fine grass tufts and blades
  for (let i = 0; i < 3600; i++) {
    const gx = (i * 157 + (i % 11) * 7) % size;
    const gy = (i * 211 + (i % 13) * 5) % size;
    ctx.fillStyle = i % 4 === 0 ? '#5c8c42' : i % 4 === 1 ? '#2e5928' : '#4a7c3a';
    ctx.fillRect(gx, gy, 1, 3);
  }

  const bc = document.createElement('canvas');
  bc.width = 128;
  bc.height = 128;
  const bCtx = bc.getContext('2d')!;
  bCtx.fillStyle = '#787878';
  bCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 2000; i++) {
    const v = 90 + ((i * 37) % 85);
    bCtx.fillStyle = `rgb(${v},${v},${v})`;
    bCtx.fillRect((i * 53) % 128, (i * 97) % 128, 1, 2);
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(0.08, 0.08);

  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(0.14, 0.14);

  return { map, bumpMap };
}

function makeCompoundWallTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#b4b0a8';
  ctx.fillRect(0, 0, size, size);

  // Subtle base splash grime & top damp stain typical of Mumbai compound walls
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0.0, 'rgba(32, 34, 30, 0.34)');
  grad.addColorStop(0.16, 'rgba(255, 255, 255, 0.06)');
  grad.addColorStop(0.68, 'rgba(0, 0, 0, 0.0)');
  grad.addColorStop(1.0, 'rgba(42, 38, 32, 0.42)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Masonry joints & plaster streaks
  for (let x = 0; x < size; x += 64) {
    ctx.fillStyle = 'rgba(42, 42, 38, 0.22)';
    ctx.fillRect(x, 0, 2, size);
  }
  for (let i = 0; i < 24; i++) {
    const sx = (i * 41) % size;
    ctx.fillStyle = 'rgba(38, 42, 34, 0.14)';
    ctx.fillRect(sx, 0, 3 + (i % 4) * 2, 40 + (i % 7) * 20);
  }
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(24,22,20,0.06)';
    ctx.fillRect((i * 131) % size, (i * 89) % size, 2, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function makeBlueHoardingTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  // Iconic Mumbai blue corrugated GI construction hoarding sheet
  ctx.fillStyle = '#1e4f8a';
  ctx.fillRect(0, 0, w, h);

  // Vertical corrugation ribs
  for (let x = 0; x < w; x += 8) {
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(x, 0, 3, h);
    ctx.fillStyle = 'rgba(10,20,40,0.28)';
    ctx.fillRect(x + 4, 0, 3, h);
  }

  // Horizontal steel frame bars
  ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
  ctx.fillRect(0, 122, w, 10);

  // Bold yellow & black diagonal hazard safety band along top and bottom edges
  const drawHazard = (y: number, bh: number) => {
    ctx.fillStyle = '#eab308';
    ctx.fillRect(0, y, w, bh);
    ctx.fillStyle = '#111827';
    for (let x = -bh; x < w + bh; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, y + bh);
      ctx.lineTo(x + 14, y + bh);
      ctx.lineTo(x + 26, y);
      ctx.lineTo(x + 12, y);
      ctx.closePath();
      ctx.fill();
    }
  };
  drawHazard(0, 22);
  drawHazard(h - 24, 24);

  // Subtle dusty bottom splatter from site excavation
  const dust = ctx.createLinearGradient(0, h - 68, 0, h);
  dust.addColorStop(0, 'rgba(148, 126, 98, 0)');
  dust.addColorStop(1, 'rgba(124, 104, 78, 0.36)');
  ctx.fillStyle = dust;
  ctx.fillRect(0, h - 68, w, 68);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

function makeSiteSoilTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#8b7d69';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 80; i++) {
    const px = (i * 97) % size;
    const py = (i * 67) % size;
    const r = 10 + (i % 24);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(110, 96, 76, 0.28)' : 'rgba(156, 142, 120, 0.24)';
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 4200; i++) {
    const x = (i * 151) % size;
    const y = (i * 211) % size;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(72, 62, 50, 0.3)' : 'rgba(190, 178, 158, 0.22)';
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.08, 0.08);
  return tex;
}

export class EnvironmentMaterialLibrary {
  readonly oceanMaterial: THREE.MeshStandardMaterial;
  readonly parkMaterial: THREE.MeshStandardMaterial;
  readonly compoundWallMat: THREE.MeshStandardMaterial;
  readonly compoundCapMat: THREE.MeshStandardMaterial;
  readonly ironRailMat: THREE.MeshStandardMaterial;
  readonly hoardingMat: THREE.MeshStandardMaterial;
  readonly siteGroundMat: THREE.MeshStandardMaterial;
  readonly siteCabinMat: THREE.MeshStandardMaterial;
  readonly craneMat: THREE.MeshStandardMaterial;
  readonly sandPileMat: THREE.MeshStandardMaterial;
  private readonly parkMap: THREE.CanvasTexture;
  private readonly parkBumpMap: THREE.CanvasTexture;
  private readonly wallTex: THREE.CanvasTexture;
  private readonly hoardingTex: THREE.CanvasTexture;
  private readonly soilTex: THREE.CanvasTexture;
  private readonly oceanUniforms = { uTime: { value: 0 } };

  constructor() {
    this.oceanMaterial = new THREE.MeshStandardMaterial({
      color: 0x103b54,
      roughness: 0.14,
      metalness: 0.38,
      envMapIntensity: 1.65,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.oceanMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.oceanUniforms.uTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vOceanWorldPos;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vec4 oceanWp = modelMatrix * vec4(transformed, 1.0);
           vOceanWorldPos = oceanWp.xyz;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uTime;
           varying vec3 vOceanWorldPos;
           float oceanHash(vec2 p) {
             return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
           }
           float oceanNoise(vec2 p) {
             vec2 i = floor(p);
             vec2 f = fract(p);
             f = f * f * (3.0 - 2.0 * f);
             return mix(
               mix(oceanHash(i), oceanHash(i + vec2(1.0, 0.0)), f.x),
               mix(oceanHash(i + vec2(0.0, 1.0)), oceanHash(i + vec2(1.0, 1.0)), f.x),
               f.y
             );
           }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           vec2 wp = vOceanWorldPos.xz;
           float n1 = oceanNoise(wp * 0.032 + vec2(uTime * 0.14, uTime * 0.08));
           float n2 = oceanNoise(wp * 0.085 - vec2(uTime * 0.21, -uTime * 0.13));
           float n3 = oceanNoise(wp * 0.22 + vec2(-uTime * 0.31, uTime * 0.24));
           float swell = n1 * 0.52 + n2 * 0.31 + n3 * 0.17;
           float crest = smoothstep(0.68, 0.88, swell);
           float sparkle = pow(smoothstep(0.62, 0.94, n2 * 0.55 + n3 * 0.45), 2.5) * 0.16;
           vec3 viewDir = normalize(cameraPosition - vOceanWorldPos);
           float fresnel = pow(1.0 - max(dot(viewDir, vec3(0.0, 1.0, 0.0)), 0.0), 3.6);
           vec3 deepCol = vec3(0.04, 0.16, 0.25);
           vec3 midCol = vec3(0.07, 0.26, 0.37);
           vec3 skyRefl = vec3(0.56, 0.67, 0.78);
           diffuseColor.rgb = mix(deepCol, midCol, smoothstep(0.28, 0.72, swell));
           diffuseColor.rgb = mix(diffuseColor.rgb, skyRefl, fresnel * 0.42);
           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.46, 0.62, 0.72), crest * 0.18);
           diffuseColor.rgb += vec3(0.82, 0.89, 0.96) * sparkle;`,
        );
    };

    const grassTex = makeMaidanGrassTextures();
    this.parkMap = grassTex.map;
    this.parkBumpMap = grassTex.bumpMap;

    this.parkMaterial = new THREE.MeshStandardMaterial({
      color: 0xd9e8d2,
      map: this.parkMap,
      bumpMap: this.parkBumpMap,
      bumpScale: 0.06,
      roughness: 0.94,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    this.wallTex = makeCompoundWallTexture();
    this.compoundWallMat = new THREE.MeshStandardMaterial({
      color: 0xc2beb6,
      map: this.wallTex,
      roughness: 0.9,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });

    this.compoundCapMat = new THREE.MeshStandardMaterial({
      color: 0x676b70,
      roughness: 0.84,
      metalness: 0.08,
    });

    this.ironRailMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.42,
      metalness: 0.72,
    });

    this.hoardingTex = makeBlueHoardingTexture();
    this.hoardingMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this.hoardingTex,
      roughness: 0.56,
      metalness: 0.38,
      side: THREE.DoubleSide,
    });

    this.soilTex = makeSiteSoilTexture();
    this.siteGroundMat = new THREE.MeshStandardMaterial({
      color: 0xd4cab8,
      map: this.soilTex,
      roughness: 0.96,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    this.siteCabinMat = new THREE.MeshStandardMaterial({
      color: 0xdbe4ee,
      roughness: 0.62,
      metalness: 0.25,
    });

    this.craneMat = new THREE.MeshStandardMaterial({
      color: 0xeab308,
      roughness: 0.46,
      metalness: 0.52,
    });

    this.sandPileMat = new THREE.MeshStandardMaterial({
      color: 0xbfa070,
      roughness: 0.98,
      metalness: 0.0,
    });
  }

  updateWaterTime(elapsedSec: number): void {
    this.oceanUniforms.uTime.value = elapsedSec;
  }

  dispose(): void {
    this.oceanMaterial.dispose();
    this.parkMap.dispose();
    this.parkBumpMap.dispose();
    this.parkMaterial.dispose();
    this.wallTex.dispose();
    this.compoundWallMat.dispose();
    this.compoundCapMat.dispose();
    this.ironRailMat.dispose();
    this.hoardingTex.dispose();
    this.hoardingMat.dispose();
    this.soilTex.dispose();
    this.siteGroundMat.dispose();
    this.siteCabinMat.dispose();
    this.craneMat.dispose();
    this.sandPileMat.dispose();
  }
}

function toVec2Ring(ring: LocalPoint[], wantClockwise: boolean): THREE.Vector2[] {
  const pts = ring.map((p) => new THREE.Vector2(p.x, -p.z));
  if (THREE.ShapeUtils.isClockWise(pts) !== wantClockwise) {
    pts.reverse();
  }
  return pts;
}

function ringSignedArea(ring: LocalPoint[]): number {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    a += (ring[j].x + ring[i].x) * (ring[j].z - ring[i].z);
  }
  return a * 0.5;
}

function toNonIndexedSafe(g: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!g.index) return g;
  const out = g.toNonIndexed();
  g.dispose();
  return out;
}

function makeTexturedQuadWall(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  yBot: number,
  yTop: number,
  uRepeatPerM = 0.25,
): THREE.BufferGeometry {
  const len = Math.hypot(bx - ax, bz - az);
  const uMax = Math.max(0.5, len * uRepeatPerM);
  const pos = new Float32Array([
    ax, yBot, az, ax, yTop, az, bx, yBot, bz,
    ax, yTop, az, bx, yTop, bz, bx, yBot, bz,
  ]);
  const uv = new Float32Array([
    0, 0, 0, 1, uMax, 0,
    0, 1, uMax, 1, uMax, 0,
  ]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

function addTowerCraneGeoms(
  cx: number,
  cz: number,
  height: number,
  yaw: number,
  out: THREE.BufferGeometry[],
): void {
  const mast = toNonIndexedSafe(new THREE.BoxGeometry(1.15, height, 1.15));
  mast.translate(cx, height * 0.5, cz);
  out.push(mast);

  // Slewing operator cab
  const cab = toNonIndexedSafe(new THREE.BoxGeometry(1.85, 1.9, 2.1));
  cab.rotateY(yaw);
  cab.translate(cx, height - 1.1, cz);
  out.push(cab);

  // Horizontal jib boom + counter-jib + concrete counterweight
  const jibLen = Math.min(28, 16 + height * 0.22);
  const cJibLen = 7.5;
  const dx = Math.sin(yaw);
  const dz = Math.cos(yaw);

  const jib = toNonIndexedSafe(new THREE.BoxGeometry(0.82, 0.95, jibLen));
  jib.rotateY(yaw);
  jib.translate(cx + dx * (jibLen * 0.5 - 1.0), height + 0.55, cz + dz * (jibLen * 0.5 - 1.0));
  out.push(jib);

  const counterJib = toNonIndexedSafe(new THREE.BoxGeometry(0.95, 0.72, cJibLen));
  counterJib.rotateY(yaw);
  counterJib.translate(cx - dx * (cJibLen * 0.5 + 0.6), height + 0.45, cz - dz * (cJibLen * 0.5 + 0.6));
  out.push(counterJib);

  // Top A-frame apex spire
  const apex = toNonIndexedSafe(new THREE.BoxGeometry(0.55, 3.6, 0.55));
  apex.translate(cx, height + 2.4, cz);
  out.push(apex);
}

function buildFlatPolygonBatch(
  features: GeoPolygonFeature[],
  yOffset: number,
  material: THREE.Material,
  name: string,
): THREE.Mesh | null {
  const geoms: THREE.BufferGeometry[] = [];
  for (const f of features) {
    const outer = toVec2Ring(f.outer, false);
    if (outer.length < 3) continue;
    const shape = new THREE.Shape(outer);
    for (const h of f.holes) {
      if (h.length >= 3) shape.holes.push(new THREE.Path(toVec2Ring(h, true)));
    }
    const g = new THREE.ShapeGeometry(shape, 1);
    g.rotateX(-Math.PI / 2);
    g.translate(0, yOffset, 0);
    const nonIdx = g.index ? g.toNonIndexed() : g;
    if (nonIdx !== g) g.dispose();
    geoms.push(nonIdx);
  }

  if (geoms.length === 0) return null;
  const merged = mergeGeometries(geoms, false);
  for (const g of geoms) g.dispose();
  if (!merged) return null;
  merged.computeBoundingSphere();

  const mesh = new THREE.Mesh(merged, material);
  mesh.receiveShadow = true;
  mesh.name = name;
  return mesh;
}

const CONSTRUCTION_PLOT_CLASSES = new Set([
  'construction',
  'brownfield',
  'greenfield',
  'quarry',
  'sand',
  'bare_rock',
  'farmland',
]);

export function buildEnvironmentGroup(
  waterPolygons: GeoPolygonFeature[],
  parkPolygons: GeoPolygonFeature[],
  materials: EnvironmentMaterialLibrary,
  landusePlots: GeoPolygonFeature[] = [],
  roads: GeoRoad[] = [],
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'osm-environment';

  // Arabian Sea / Back Bay & Docks layered cleanly over coastal ground datum
  const waterMesh = buildFlatPolygonBatch(
    waterPolygons,
    0.02,
    materials.oceanMaterial,
    'osm-water',
  );
  if (waterMesh) group.add(waterMesh);

  // Real Mumbai Maidans, Parks & Gardens (Oval Maidan, Azad Maidan, Horniman Circle Garden)
  const parkMesh = buildFlatPolygonBatch(
    parkPolygons,
    0.03,
    materials.parkMaterial,
    'osm-parks',
  );
  if (parkMesh) group.add(parkMesh);

  // Build road/rail clearance segments so boundary walls & hoardings never cut across active streets
  const clearanceSegs: Array<{ ax: number; az: number; bx: number; bz: number; halfM: number }> = [];
  for (const r of roads) {
    const style = ROAD_STYLES[r.roadClass];
    if (!style || r.points.length < 2) continue;
    const halfM = r.roadClass === 'rail' ? 6.2 : style.widthM * 0.5 + 1.05;
    for (let i = 0; i < r.points.length - 1; i++) {
      clearanceSegs.push({
        ax: r.points[i].x,
        az: r.points[i].z,
        bx: r.points[i + 1].x,
        bz: r.points[i + 1].z,
        halfM,
      });
    }
  }
  const hitsAnyRoad = (x: number, z: number, extra = 0): boolean => {
    for (let i = 0; i < clearanceSegs.length; i++) {
      const s = clearanceSegs[i];
      const rad = s.halfM + extra;
      if (
        x < Math.min(s.ax, s.bx) - rad ||
        x > Math.max(s.ax, s.bx) + rad ||
        z < Math.min(s.az, s.bz) - rad ||
        z > Math.max(s.az, s.bz) + rad
      ) {
        continue;
      }
      if (pointToSegmentDistSq2D(x, z, s.ax, s.az, s.bx, s.bz) < rad * rad) return true;
    }
    return false;
  };

  const wallGeoms: THREE.BufferGeometry[] = [];
  const capGeoms: THREE.BufferGeometry[] = [];
  const railGeoms: THREE.BufferGeometry[] = [];
  const hoardingGeoms: THREE.BufferGeometry[] = [];
  const cabinGeoms: THREE.BufferGeometry[] = [];
  const craneGeoms: THREE.BufferGeometry[] = [];
  const sandGeoms: THREE.BufferGeometry[] = [];
  const sitePadPlots: GeoPolygonFeature[] = [];

  // 1. Road-cleared perimeter compound plinths + dark iron railings + entrance gates on every park / maidan
  for (const park of parkPolygons) {
    if (wallGeoms.length > 2600) break;
    const area = Math.abs(ringSignedArea(park.outer));
    if (area < 90 || park.outer.length < 3 || park.outer.length > 48) continue;

    let gateIdx = 0;
    let bestLen = 0;
    for (let i = 0; i < park.outer.length; i++) {
      const a = park.outer[i];
      const b = park.outer[(i + 1) % park.outer.length];
      const l = Math.hypot(b.x - a.x, b.z - a.z);
      if (l > bestLen) {
        bestLen = l;
        gateIdx = i;
      }
    }

    for (let i = 0; i < park.outer.length; i++) {
      const a = park.outer[i];
      const b = park.outer[(i + 1) % park.outer.length];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      if (segLen < 2.2) continue;
      const dx = (b.x - a.x) / segLen;
      const dz = (b.z - a.z) / segLen;
      const yaw = Math.atan2(dx, dz);

      // Subdivide long edges so individual road crossings carve clean gaps without deleting whole side walls
      const step = 12;
      const nSub = Math.max(1, Math.ceil(segLen / step));
      for (let s = 0; s < nSub; s++) {
        const t0 = s / nSub;
        const t1 = (s + 1) / nSub;
        const p0x = a.x + (b.x - a.x) * t0;
        const p0z = a.z + (b.z - a.z) * t0;
        const p1x = a.x + (b.x - a.x) * t1;
        const p1z = a.z + (b.z - a.z) * t1;
        const mx = (p0x + p1x) * 0.5;
        const mz = (p0z + p1z) * 0.5;
        const subLen = Math.hypot(p1x - p0x, p1z - p0z);
        if (subLen < 1.2) continue;
        if (hitsAnyRoad(mx, mz, 0.25) || hitsAnyRoad(p0x, p0z, 0.1) || hitsAnyRoad(p1x, p1z, 0.1)) {
          continue;
        }
        // Leave a wide open entrance gate on the middle chunk of the longest edge
        if (i === gateIdx && s === Math.floor(nSub * 0.5) && bestLen >= 10) {
          for (const endPt of [
            [p0x, p0z],
            [p1x, p1z],
          ]) {
            const pillar = toNonIndexedSafe(new THREE.BoxGeometry(0.58, 2.05, 0.58));
            pillar.translate(endPt[0], 1.025, endPt[1]);
            capGeoms.push(pillar);
          }
          continue;
        }

        wallGeoms.push(makeTexturedQuadWall(p0x, p0z, p1x, p1z, 0, 0.84, 0.28));

        const coping = toNonIndexedSafe(new THREE.BoxGeometry(0.32, 0.1, subLen + 0.08));
        coping.rotateY(yaw);
        coping.translate(mx, 0.88, mz);
        capGeoms.push(coping);

        // Dark iron grill top & mid rails
        for (const ry of [1.32, 1.72]) {
          const bar = toNonIndexedSafe(new THREE.BoxGeometry(0.06, 0.06, subLen + 0.04));
          bar.rotateY(yaw);
          bar.translate(mx, ry, mz);
          railGeoms.push(bar);
        }
        // Periodic iron pickets & concrete pillar
        const post = toNonIndexedSafe(new THREE.BoxGeometry(0.42, 1.88, 0.42));
        post.translate(p0x, 0.94, p0z);
        capGeoms.push(post);
      }
    }
  }

  // 2. Non-green landuse plots: blue-hoarded active construction sites & walled commercial/industrial yards
  for (const plot of landusePlots) {
    if (wallGeoms.length + hoardingGeoms.length > 4200) break;
    const area = Math.abs(ringSignedArea(plot.outer));
    if (area < 75 || plot.outer.length < 3 || plot.outer.length > 48) continue;

    const isConstruction = CONSTRUCTION_PLOT_CLASSES.has(plot.subClass);
    if (isConstruction) {
      sitePadPlots.push(plot);
    }

    let cx = 0;
    let cz = 0;
    let gateIdx = 0;
    let bestLen = 0;
    for (let i = 0; i < plot.outer.length; i++) {
      const a = plot.outer[i];
      const b = plot.outer[(i + 1) % plot.outer.length];
      cx += a.x;
      cz += a.z;
      const l = Math.hypot(b.x - a.x, b.z - a.z);
      if (l > bestLen) {
        bestLen = l;
        gateIdx = i;
      }
    }
    cx /= plot.outer.length;
    cz /= plot.outer.length;

    for (let i = 0; i < plot.outer.length; i++) {
      const a = plot.outer[i];
      const b = plot.outer[(i + 1) % plot.outer.length];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      if (segLen < 2.2) continue;
      const dx = (b.x - a.x) / segLen;
      const dz = (b.z - a.z) / segLen;
      const yaw = Math.atan2(dx, dz);

      const step = 10;
      const nSub = Math.max(1, Math.ceil(segLen / step));
      for (let s = 0; s < nSub; s++) {
        const t0 = s / nSub;
        const t1 = (s + 1) / nSub;
        const p0x = a.x + (b.x - a.x) * t0;
        const p0z = a.z + (b.z - a.z) * t0;
        const p1x = a.x + (b.x - a.x) * t1;
        const p1z = a.z + (b.z - a.z) * t1;
        const mx = (p0x + p1x) * 0.5;
        const mz = (p0z + p1z) * 0.5;
        const subLen = Math.hypot(p1x - p0x, p1z - p0z);
        if (subLen < 1.2) continue;
        if (hitsAnyRoad(mx, mz, 0.25) || hitsAnyRoad(p0x, p0z, 0.1) || hitsAnyRoad(p1x, p1z, 0.1)) {
          continue;
        }
        if (i === gateIdx && s === Math.floor(nSub * 0.5) && bestLen >= 10) {
          for (const endPt of [
            [p0x, p0z],
            [p1x, p1z],
          ]) {
            const p = toNonIndexedSafe(new THREE.BoxGeometry(0.54, isConstruction ? 2.85 : 2.35, 0.54));
            p.translate(endPt[0], isConstruction ? 1.425 : 1.175, endPt[1]);
            capGeoms.push(p);
          }
          continue;
        }

        if (isConstruction) {
          hoardingGeoms.push(makeTexturedQuadWall(p0x, p0z, p1x, p1z, 0, 2.6, 0.22));
          const post = toNonIndexedSafe(new THREE.BoxGeometry(0.18, 2.75, 0.18));
          post.translate(p0x, 1.375, p0z);
          railGeoms.push(post);
        } else {
          wallGeoms.push(makeTexturedQuadWall(p0x, p0z, p1x, p1z, 0, 2.05, 0.25));
          const cap = toNonIndexedSafe(new THREE.BoxGeometry(0.36, 0.14, subLen + 0.08));
          cap.rotateY(yaw);
          cap.translate(mx, 2.1, mz);
          capGeoms.push(cap);
          const pilaster = toNonIndexedSafe(new THREE.BoxGeometry(0.46, 2.25, 0.46));
          pilaster.translate(p0x, 1.125, p0z);
          capGeoms.push(pilaster);
        }
      }
    }

    // Active construction yard props (site office cabin, sand pile, tower crane on larger plots)
    if (isConstruction && !hitsAnyRoad(cx, cz, 4.0)) {
      const seed = Math.abs(Math.sin(cx * 12.9898 + cz * 78.233));
      const cabin = toNonIndexedSafe(new THREE.BoxGeometry(3.2, 2.6, 6.2));
      cabin.rotateY(seed * Math.PI);
      cabin.translate(cx + 3.2, 1.3, cz - 2.4);
      cabinGeoms.push(cabin);

      const sand = toNonIndexedSafe(new THREE.ConeGeometry(2.6, 1.55, 7));
      sand.translate(cx - 2.8, 0.77, cz + 2.2);
      sandGeoms.push(sand);

      if (area >= 700 && craneGeoms.length < 48) {
        addTowerCraneGeoms(cx, cz, 24 + seed * 14, seed * Math.PI * 2, craneGeoms);
      }
    }
  }

  if (sitePadPlots.length > 0) {
    const padMesh = buildFlatPolygonBatch(
      sitePadPlots,
      0.036,
      materials.siteGroundMat,
      'osm-construction-pads',
    );
    if (padMesh) group.add(padMesh);
  }

  const addBatch = (
    list: THREE.BufferGeometry[],
    mat: THREE.Material,
    name: string,
    castShadow = true,
  ) => {
    if (list.length === 0) return;
    const merged = mergeGeometries(list, false);
    for (const g of list) g.dispose();
    if (!merged) return;
    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.name = name;
    group.add(mesh);
  };

  addBatch(wallGeoms, materials.compoundWallMat, 'env-compound-walls', true);
  addBatch(capGeoms, materials.compoundCapMat, 'env-compound-caps', true);
  addBatch(railGeoms, materials.ironRailMat, 'env-park-railings', false);
  addBatch(hoardingGeoms, materials.hoardingMat, 'env-construction-hoardings', true);
  addBatch(cabinGeoms, materials.siteCabinMat, 'env-site-cabins', true);
  addBatch(craneGeoms, materials.craneMat, 'env-tower-cranes', true);
  addBatch(sandGeoms, materials.sandPileMat, 'env-sand-piles', false);

  return group;
}
