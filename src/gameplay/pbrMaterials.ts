import * as THREE from 'three';

/**
 * Procedural PBR Texture & Material Library for Mumbai Streets.
 *
 * Zero external assets: generates seamless tileable CanvasTextures for
 * - Automotive metallic paint flake & clearcoat lacquer micro-relief
 * - Radial tire rubber tread & sidewall grain
 * - Brushed anisotropic alloy rims & cross-drilled brake rotors
 * - Stippled automotive trim plastic & perforated cabin leatherette
 * - Transit bus window-vs-body roughness masks
 * - Asphalt aggregate vs tire-polish roughness variation
 *
 * Color (albedo) textures use SRGBColorSpace; data maps (normal, bump, roughness)
 * stay in linear NoColorSpace per physically-based rendering standards.
 */

export type CarPaintFinish =
  | 'metallic_clearcoat'
  | 'gloss_solid'
  | 'satin_commercial'
  | 'matte_vinyl'
  | 'obsidian_mirror';

function hash2D(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function makeCanvas(size: number, height = size): [HTMLCanvasElement, CanvasRenderingContext2D | null] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = height;
  return [canvas, canvas.getContext('2d')];
}

function configureTile(
  tex: THREE.CanvasTexture,
  repeatX: number,
  repeatY: number,
  isColor: boolean,
  anisotropy = 4,
): THREE.CanvasTexture {
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/** Converts a grayscale height ImageData into a seamless tangent-space normal map. */
function heightCanvasToNormalTexture(
  heightData: Uint8ClampedArray,
  size: number,
  strength: number,
  repeatX: number,
  repeatY: number,
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(size);
  if (ctx) {
    const out = ctx.createImageData(size, size);
    const dst = out.data;
    const sample = (x: number, y: number): number => {
      const wx = ((x % size) + size) % size;
      const wy = ((y % size) + size) % size;
      return heightData[(wy * size + wx) * 4] / 255;
    };
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
        const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
        const dz = 1.0;
        const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
        const i = (y * size + x) * 4;
        dst[i] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
        dst[i + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
        dst[i + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
        dst[i + 3] = 255;
      }
    }
    ctx.putImageData(out, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  return configureTile(tex, repeatX, repeatY, false, 4);
}

let cachedFlakeNormal: THREE.CanvasTexture | null = null;
let cachedFlakeRoughness: THREE.CanvasTexture | null = null;
let cachedClearcoatNormal: THREE.CanvasTexture | null = null;
let cachedTireBump: THREE.CanvasTexture | null = null;
let cachedTireRoughness: THREE.CanvasTexture | null = null;
let cachedBrushedNormal: THREE.CanvasTexture | null = null;
let cachedBrushedRoughness: THREE.CanvasTexture | null = null;
let cachedRotorBump: THREE.CanvasTexture | null = null;
let cachedTrimBump: THREE.CanvasTexture | null = null;
let cachedTrimRoughness: THREE.CanvasTexture | null = null;
let cachedCityBusRoughness: THREE.CanvasTexture | null = null;
let cachedCoachBusRoughness: THREE.CanvasTexture | null = null;
let cachedAsphaltRoughness: THREE.CanvasTexture | null = null;

/** Micro-metallic flake normal map so sunlight catches subtle sparkle across curved panels. */
export function getCarFlakeNormalMap(): THREE.CanvasTexture {
  if (cachedFlakeNormal) return cachedFlakeNormal;
  const size = 128;
  const buf = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = hash2D(x, y, 17);
      const v = Math.round(112 + n * 130);
      const i = (y * size + x) * 4;
      buf[i] = v;
      buf[i + 1] = v;
      buf[i + 2] = v;
      buf[i + 3] = 255;
    }
  }
  cachedFlakeNormal = heightCanvasToNormalTexture(buf, size, 0.22, 10, 10);
  return cachedFlakeNormal;
}

/** Subtle base-coat flake roughness modulation (keeps clearcoat mirror-crisp on top). */
export function getCarFlakeRoughnessMap(): THREE.CanvasTexture {
  if (cachedFlakeRoughness) return cachedFlakeRoughness;
  const size = 128;
  const [canvas, ctx] = makeCanvas(size);
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        // Range ~0.16..0.28 linear grayscale for metallic base flake sparkle beneath clearcoat
        const n = hash2D(x, y, 31);
        const v = Math.round(198 + n * 48);
        const i = (y * size + x) * 4;
        d[i] = v;
        d[i + 1] = v;
        d[i + 2] = v;
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  cachedFlakeRoughness = configureTile(new THREE.CanvasTexture(canvas), 8, 8, false, 4);
  return cachedFlakeRoughness;
}

/** Subtle automotive lacquer orange-peel normal relief for authentic sky reflection ripples. */
export function getClearcoatNormalMap(): THREE.CanvasTexture {
  if (cachedClearcoatNormal) return cachedClearcoatNormal;
  const size = 128;
  const buf = new Uint8ClampedArray(size * size * 4);
  const twoPi = Math.PI * 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * twoPi;
      const v = (y / size) * twoPi;
      const wave =
        Math.sin(u * 5 + Math.cos(v * 4) * 0.6) * 0.4 +
        Math.cos(v * 6 + Math.sin(u * 5) * 0.6) * 0.4 +
        hash2D(x, y, 53) * 0.2;
      const h = Math.round(128 + wave * 34);
      const i = (y * size + x) * 4;
      buf[i] = h;
      buf[i + 1] = h;
      buf[i + 2] = h;
      buf[i + 3] = 255;
    }
  }
  cachedClearcoatNormal = heightCanvasToNormalTexture(buf, size, 0.14, 6, 6);
  return cachedClearcoatNormal;
}

/** Radial tire tread + rubber micro-grain bump & roughness textures. */
export function getTireRubberTextures(): { bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  if (cachedTireBump && cachedTireRoughness) {
    return { bumpMap: cachedTireBump, roughnessMap: cachedTireRoughness };
  }
  const size = 128;
  const [bCanvas, bCtx] = makeCanvas(size);
  const [rCanvas, rCtx] = makeCanvas(size);
  if (bCtx && rCtx) {
    bCtx.fillStyle = '#505050';
    bCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#e0e0e0';
    rCtx.fillRect(0, 0, size, size);

    // Longitudinal water-drainage channels + angled shoulder tread blocks
    for (const gx of [30, 56, 72, 98]) {
      bCtx.fillStyle = '#1c1c1c';
      bCtx.fillRect(gx - 3, 0, 6, size);
      rCtx.fillStyle = '#f5f5f5';
      rCtx.fillRect(gx - 3, 0, 6, size);
    }
    bCtx.fillStyle = '#b4b4b4';
    rCtx.fillStyle = '#cccccc';
    for (let y = 0; y < size; y += 16) {
      bCtx.fillRect(4, y + 2, 20, 10);
      bCtx.fillRect(104, y + 2, 20, 10);
      bCtx.fillRect(36, y + 4, 14, 9);
      bCtx.fillRect(78, y + 4, 14, 9);
      rCtx.fillRect(4, y + 2, 20, 10);
      rCtx.fillRect(104, y + 2, 20, 10);
    }
    // Fine vulcanized rubber grain
    for (let i = 0; i < 2400; i++) {
      const px = Math.floor(hash2D(i, 1, 7) * size);
      const py = Math.floor(hash2D(i, 2, 11) * size);
      const dark = i % 2 === 0;
      bCtx.fillStyle = dark ? 'rgba(20,20,20,0.35)' : 'rgba(220,220,220,0.25)';
      bCtx.fillRect(px, py, 1, 1);
      rCtx.fillStyle = dark ? 'rgba(255,255,255,0.25)' : 'rgba(180,180,180,0.25)';
      rCtx.fillRect(px, py, 2, 2);
    }
  }
  cachedTireBump = configureTile(new THREE.CanvasTexture(bCanvas), 2, 4, false, 4);
  cachedTireRoughness = configureTile(new THREE.CanvasTexture(rCanvas), 2, 4, false, 4);
  return { bumpMap: cachedTireBump, roughnessMap: cachedTireRoughness };
}

/** Anisotropic brushed aluminum normal & roughness textures for machined alloy rims. */
export function getBrushedMetalTextures(): {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  if (cachedBrushedNormal && cachedBrushedRoughness) {
    return { normalMap: cachedBrushedNormal, roughnessMap: cachedBrushedRoughness };
  }
  const size = 128;
  const buf = new Uint8ClampedArray(size * size * 4);
  const [rCanvas, rCtx] = makeCanvas(size);
  if (rCtx) {
    for (let y = 0; y < size; y++) {
      const streak = hash2D(0, y, 43);
      const rVal = Math.round(52 + streak * 58); // linear roughness ~0.20..0.43
      rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      rCtx.fillRect(0, y, size, 1);
      for (let x = 0; x < size; x++) {
        const h = Math.round(120 + streak * 32 + hash2D(x, y, 19) * 16);
        const i = (y * size + x) * 4;
        buf[i] = h;
        buf[i + 1] = h;
        buf[i + 2] = h;
        buf[i + 3] = 255;
      }
    }
  }
  cachedBrushedNormal = heightCanvasToNormalTexture(buf, size, 0.32, 2, 2);
  cachedBrushedRoughness = configureTile(new THREE.CanvasTexture(rCanvas), 2, 2, false, 4);
  return { normalMap: cachedBrushedNormal, roughnessMap: cachedBrushedRoughness };
}

/** Concentric lathe-turned steel texture for cross-drilled brake rotors. */
export function getBrakeRotorBumpMap(): THREE.CanvasTexture {
  if (cachedRotorBump) return cachedRotorBump;
  const size = 128;
  const [canvas, ctx] = makeCanvas(size);
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);
    for (let r = 18; r < 60; r += 2) {
      const shade = 115 + Math.round(Math.sin(r * 1.4) * 35);
      ctx.strokeStyle = `rgb(${shade},${shade},${shade})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Subtle cross-drilled cooling vents
    ctx.fillStyle = '#181818';
    for (let a = 0; a < 10; a++) {
      const ang = (a / 10) * Math.PI * 2;
      for (const rr of [30, 42, 52]) {
        const vx = cx + Math.cos(ang + rr * 0.018) * rr;
        const vy = cy + Math.sin(ang + rr * 0.018) * rr;
        ctx.beginPath();
        ctx.arc(vx, vy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  cachedRotorBump = configureTile(new THREE.CanvasTexture(canvas), 1, 1, false, 4);
  return cachedRotorBump;
}

/** Fine stippled plastic / leatherette grain for bumpers, grilles, and cabin interiors. */
export function getTrimPlasticTextures(): { bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  if (cachedTrimBump && cachedTrimRoughness) {
    return { bumpMap: cachedTrimBump, roughnessMap: cachedTrimRoughness };
  }
  const size = 128;
  const [bCanvas, bCtx] = makeCanvas(size);
  const [rCanvas, rCtx] = makeCanvas(size);
  if (bCtx && rCtx) {
    const bImg = bCtx.createImageData(size, size);
    const rImg = rCtx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const n = hash2D(x, y, 71);
        const bv = Math.round(90 + n * 110);
        const rv = Math.round(158 + n * 58); // ~0.62..0.85 roughness
        const i = (y * size + x) * 4;
        bImg.data[i] = bv;
        bImg.data[i + 1] = bv;
        bImg.data[i + 2] = bv;
        bImg.data[i + 3] = 255;
        rImg.data[i] = rv;
        rImg.data[i + 1] = rv;
        rImg.data[i + 2] = rv;
        rImg.data[i + 3] = 255;
      }
    }
    bCtx.putImageData(bImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
  }
  cachedTrimBump = configureTile(new THREE.CanvasTexture(bCanvas), 4, 4, false, 4);
  cachedTrimRoughness = configureTile(new THREE.CanvasTexture(rCanvas), 4, 4, false, 4);
  return { bumpMap: cachedTrimBump, roughnessMap: cachedTrimRoughness };
}

/** Roughness mask for Mumbai transit bus side panels: mirror-gloss windows, satin enamel body. */
export function getBusSideRoughnessTexture(isCoach: boolean): THREE.CanvasTexture {
  if (!isCoach && cachedCityBusRoughness) return cachedCityBusRoughness;
  if (isCoach && cachedCoachBusRoughness) return cachedCoachBusRoughness;

  const [c, ctx] = makeCanvas(512, 192);
  if (ctx) {
    // Satin painted aluminum body (~0.36 roughness)
    ctx.fillStyle = '#5c5c5c';
    ctx.fillRect(0, 0, 512, 192);
    // Matte dark lower rubber skirt (~0.84 roughness)
    ctx.fillStyle = '#d6d6d6';
    ctx.fillRect(0, 174, 512, 18);
    if (isCoach) {
      // Single panoramic tinted glass strip (~0.05 mirror gloss)
      ctx.fillStyle = '#0e0e0e';
      ctx.fillRect(14, 18, 484, 82);
    } else {
      for (let w = 0; w < 7; w++) {
        const wx = 18 + w * 68;
        ctx.fillStyle = '#0e0e0e';
        ctx.fillRect(wx, 22, 58, 86);
        // Satin window frames/mullions
        ctx.fillStyle = '#666666';
        ctx.fillRect(wx, 62, 58, 3);
        ctx.fillRect(wx + 28, 22, 2.5, 86);
      }
    }
  }
  const tex = configureTile(new THREE.CanvasTexture(c), 1, 1, false, 4);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  if (isCoach) cachedCoachBusRoughness = tex;
  else cachedCityBusRoughness = tex;
  return tex;
}

/** Subtle aggregate & tire-polished wheel-track roughness map for realistic asphalt sheen. */
export function getAsphaltRoughnessMap(anisotropy = 4): THREE.CanvasTexture {
  if (cachedAsphaltRoughness) return cachedAsphaltRoughness;
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  if (ctx) {
    // Matte aggregate base (~0.88)
    ctx.fillStyle = '#dfdfdf';
    ctx.fillRect(0, 0, size, size);

    // Subtle slightly smoother tire-worn wheel tracks (~0.66) so grazing sun glances off roads
    const trackGradL = ctx.createLinearGradient(size * 0.14, 0, size * 0.42, 0);
    trackGradL.addColorStop(0, 'rgba(155,155,155,0)');
    trackGradL.addColorStop(0.5, 'rgba(155,155,155,0.65)');
    trackGradL.addColorStop(1, 'rgba(155,155,155,0)');
    ctx.fillStyle = trackGradL;
    ctx.fillRect(0, 0, size, size);

    const trackGradR = ctx.createLinearGradient(size * 0.58, 0, size * 0.86, 0);
    trackGradR.addColorStop(0, 'rgba(155,155,155,0)');
    trackGradR.addColorStop(0.5, 'rgba(155,155,155,0.65)');
    trackGradR.addColorStop(1, 'rgba(155,155,155,0)');
    ctx.fillStyle = trackGradR;
    ctx.fillRect(0, 0, size, size);

    // Mineral stone grain & tiny glossy bitumen speckles
    for (let i = 0; i < 6000; i++) {
      const px = Math.floor(hash2D(i, 3, 97) * size);
      const py = Math.floor(hash2D(i, 7, 101) * size);
      const shiny = i % 9 === 0;
      ctx.fillStyle = shiny ? 'rgba(95,95,95,0.38)' : 'rgba(245,245,245,0.22)';
      ctx.fillRect(px, py, 2, 2);
    }
  }
  cachedAsphaltRoughness = configureTile(new THREE.CanvasTexture(canvas), 1, 1, false, anisotropy);
  return cachedAsphaltRoughness;
}

let cachedWetPuddleRoughness: THREE.CanvasTexture | null = null;

/** Organic monsoon rainwater puddle mask (~0.07 mirror puddles mixed with ~0.58 damp asphalt). */
export function getWetPuddleRoughnessMap(anisotropy = 4): THREE.CanvasTexture {
  if (cachedWetPuddleRoughness) return cachedWetPuddleRoughness;
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  if (ctx) {
    // Damp aggregate asphalt base (~0.50)
    ctx.fillStyle = '#7e7e7e';
    ctx.fillRect(0, 0, size, size);

    // Glossy wheel-track damp polish (~0.34)
    for (const cx of [0.28, 0.72]) {
      const g = ctx.createLinearGradient(size * (cx - 0.14), 0, size * (cx + 0.14), 0);
      g.addColorStop(0, 'rgba(72,72,72,0)');
      g.addColorStop(0.5, 'rgba(72,72,72,0.58)');
      g.addColorStop(1, 'rgba(72,72,72,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    }

    // Organic rainwater puddles with soft damp shorelines (~0.07 center specular reflection)
    const puddles: Array<[number, number, number, number]> = [
      [0.24, 0.22, 0.2, 0.15],
      [0.72, 0.36, 0.18, 0.22],
      [0.44, 0.68, 0.23, 0.16],
      [0.14, 0.78, 0.14, 0.18],
      [0.82, 0.82, 0.16, 0.13],
      [0.54, 0.16, 0.15, 0.11],
    ];
    for (const [px, py, rx, ry] of puddles) {
      for (const ox of [-1, 0, 1]) {
        for (const oy of [-1, 0, 1]) {
          const cx = (px + ox) * size;
          const cy = (py + oy) * size;
          const rad = Math.max(rx, ry) * size;
          if (cx < -rad || cx > size + rad || cy < -rad || cy > size + rad) continue;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.scale(rx / Math.max(rx, ry), ry / Math.max(rx, ry));
          const grad = ctx.createRadialGradient(0, 0, rad * 0.18, 0, 0, rad);
          grad.addColorStop(0, 'rgba(16,16,16,0.96)');
          grad.addColorStop(0.58, 'rgba(26,26,26,0.88)');
          grad.addColorStop(0.84, 'rgba(68,68,68,0.48)');
          grad.addColorStop(1, 'rgba(148,148,148,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(0, 0, rad, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    // Subtle damp mineral grain breaking up puddle rims
    for (let i = 0; i < 4200; i++) {
      const gx = Math.floor(hash2D(i, 11, 211) * size);
      const gy = Math.floor(hash2D(i, 19, 223) * size);
      ctx.fillStyle = i % 3 === 0 ? 'rgba(195,195,195,0.12)' : 'rgba(28,28,28,0.14)';
      ctx.fillRect(gx, gy, 2, 2);
    }
  }
  cachedWetPuddleRoughness = configureTile(new THREE.CanvasTexture(canvas), 1, 1, false, anisotropy);
  return cachedWetPuddleRoughness;
}

/**
 * Generates planar/box-projected UVs onto custom BufferGeometries (such as lofted car bodies)
 * so PBR flake normal maps and clearcoat micro-relief textures render accurately without stretching.
 */
export function ensureBoxProjectedUVs(geometry: THREE.BufferGeometry, uvScale = 0.65): void {
  const pos = geometry.getAttribute('position');
  if (!pos) return;
  if (!geometry.getAttribute('normal')) {
    geometry.computeVertexNormals();
  }
  const nrm = geometry.getAttribute('normal');
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = Math.abs(nrm.getX(i));
    const ay = Math.abs(nrm.getY(i));
    const az = Math.abs(nrm.getZ(i));
    if (ay >= ax && ay >= az) {
      uvs[i * 2] = x * uvScale;
      uvs[i * 2 + 1] = z * uvScale;
    } else if (ax >= az) {
      uvs[i * 2] = z * uvScale;
      uvs[i * 2 + 1] = y * uvScale;
    } else {
      uvs[i * 2] = x * uvScale;
      uvs[i * 2 + 1] = y * uvScale;
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

/**
 * Calibrated automotive PBR paint factory supporting multi-layer metallic clearcoat,
 * obsidian mirror gloss, satin commercial enamel, and matte vinyl canopy finishes.
 */
export function createAutomotivePaintMaterial(
  colorHex: number,
  finish: CarPaintFinish = 'metallic_clearcoat',
  overrides: Partial<THREE.MeshPhysicalMaterialParameters> = {},
): THREE.MeshPhysicalMaterial {
  if (finish === 'obsidian_mirror') {
    return new THREE.MeshPhysicalMaterial({
      color: colorHex,
      roughness: 0.14,
      metalness: 0.62,
      clearcoat: 1.0,
      clearcoatRoughness: 0.025,
      clearcoatNormalMap: getClearcoatNormalMap(),
      clearcoatNormalScale: new THREE.Vector2(0.08, 0.08),
      ior: 1.54,
      specularIntensity: 1.0,
      envMapIntensity: 1.9,
      ...overrides,
    });
  }
  if (finish === 'gloss_solid') {
    return new THREE.MeshPhysicalMaterial({
      color: colorHex,
      roughness: 0.22,
      metalness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.055,
      clearcoatNormalMap: getClearcoatNormalMap(),
      clearcoatNormalScale: new THREE.Vector2(0.1, 0.1),
      ior: 1.52,
      specularIntensity: 1.0,
      envMapIntensity: 1.55,
      ...overrides,
    });
  }
  if (finish === 'satin_commercial') {
    return new THREE.MeshPhysicalMaterial({
      color: colorHex,
      roughness: 0.34,
      metalness: 0.22,
      clearcoat: 0.72,
      clearcoatRoughness: 0.12,
      ior: 1.5,
      specularIntensity: 0.9,
      envMapIntensity: 1.25,
      ...overrides,
    });
  }
  if (finish === 'matte_vinyl') {
    return new THREE.MeshPhysicalMaterial({
      color: colorHex,
      roughness: 0.78,
      metalness: 0.04,
      sheen: 0.62,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color(colorHex).lerp(new THREE.Color(0xffffff), 0.35),
      envMapIntensity: 0.75,
      ...overrides,
    });
  }
  // Default: automotive metallic clearcoat with flake normal & lacquer orange-peel micro-relief
  return new THREE.MeshPhysicalMaterial({
    color: colorHex,
    roughness: 0.24,
    roughnessMap: getCarFlakeRoughnessMap(),
    metalness: 0.64,
    normalMap: getCarFlakeNormalMap(),
    normalScale: new THREE.Vector2(0.14, 0.14),
    clearcoat: 1.0,
    clearcoatRoughness: 0.032,
    clearcoatNormalMap: getClearcoatNormalMap(),
    clearcoatNormalScale: new THREE.Vector2(0.1, 0.1),
    ior: 1.53,
    specularIntensity: 1.0,
    envMapIntensity: 1.85,
    ...overrides,
  });
}

// Lazy singleton shared PBR vehicle materials (avoids texture creation at module import time in Node tests)
let sharedMaterials: {
  tire: THREE.MeshStandardMaterial;
  rimAlloy: THREE.MeshPhysicalMaterial;
  brakeDisc: THREE.MeshPhysicalMaterial;
  caliper: THREE.MeshPhysicalMaterial;
  interior: THREE.MeshPhysicalMaterial;
  glassLaminated: THREE.MeshPhysicalMaterial;
  glassSmoked: THREE.MeshPhysicalMaterial;
  bumperTrim: THREE.MeshStandardMaterial;
  chrome: THREE.MeshPhysicalMaterial;
  plateYellow: THREE.MeshPhysicalMaterial;
  plateWhite: THREE.MeshPhysicalMaterial;
} | null = null;

export function getSharedVehiclePbrMaterials() {
  if (sharedMaterials) return sharedMaterials;

  const tireTex = getTireRubberTextures();
  const brushed = getBrushedMetalTextures();
  const trim = getTrimPlasticTextures();

  sharedMaterials = {
    tire: new THREE.MeshStandardMaterial({
      color: 0x16191e,
      roughness: 1.0,
      roughnessMap: tireTex.roughnessMap,
      bumpMap: tireTex.bumpMap,
      bumpScale: 0.025,
      metalness: 0.04,
      envMapIntensity: 0.65,
    }),
    rimAlloy: new THREE.MeshPhysicalMaterial({
      color: 0xe6edf6,
      metalness: 0.94,
      roughness: 0.34,
      roughnessMap: brushed.roughnessMap,
      normalMap: brushed.normalMap,
      normalScale: new THREE.Vector2(0.18, 0.18),
      anisotropy: 0.72,
      clearcoat: 0.65,
      clearcoatRoughness: 0.09,
      envMapIntensity: 1.85,
    }),
    brakeDisc: new THREE.MeshPhysicalMaterial({
      color: 0x9aa3b0,
      metalness: 0.92,
      roughness: 0.32,
      bumpMap: getBrakeRotorBumpMap(),
      bumpScale: 0.018,
      anisotropy: 0.65,
      envMapIntensity: 1.5,
    }),
    caliper: new THREE.MeshPhysicalMaterial({
      color: 0xb91c1c,
      metalness: 0.45,
      roughness: 0.28,
      clearcoat: 0.9,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.4,
    }),
    interior: new THREE.MeshPhysicalMaterial({
      color: 0x1b1f26,
      roughness: 1.0,
      roughnessMap: trim.roughnessMap,
      bumpMap: trim.bumpMap,
      bumpScale: 0.008,
      metalness: 0.04,
      sheen: 0.38,
      sheenRoughness: 0.65,
      sheenColor: new THREE.Color(0x3a424d),
    }),
    glassLaminated: new THREE.MeshPhysicalMaterial({
      color: 0x0b1926,
      roughness: 0.025,
      metalness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      ior: 1.52,
      specularIntensity: 1.0,
      reflectivity: 1.0,
      envMapIntensity: 2.15,
    }),
    glassSmoked: new THREE.MeshPhysicalMaterial({
      color: 0x162433,
      roughness: 0.025,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      ior: 1.52,
      specularIntensity: 1.0,
      reflectivity: 1.0,
      envMapIntensity: 2.2,
      transparent: true,
      opacity: 0.54,
      depthWrite: false,
    }),
    bumperTrim: new THREE.MeshStandardMaterial({
      color: 0x171a20,
      roughness: 1.0,
      roughnessMap: trim.roughnessMap,
      bumpMap: trim.bumpMap,
      bumpScale: 0.012,
      metalness: 0.12,
      envMapIntensity: 0.78,
    }),
    chrome: new THREE.MeshPhysicalMaterial({
      color: 0xf7f9fc,
      roughness: 0.045,
      metalness: 1.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      ior: 1.8,
      envMapIntensity: 2.15,
    }),
    plateYellow: new THREE.MeshPhysicalMaterial({
      color: 0xfacc15,
      roughness: 0.32,
      metalness: 0.14,
      clearcoat: 0.45,
      clearcoatRoughness: 0.18,
    }),
    plateWhite: new THREE.MeshPhysicalMaterial({
      color: 0xf8fafc,
      roughness: 0.3,
      metalness: 0.12,
      clearcoat: 0.48,
      clearcoatRoughness: 0.16,
    }),
  };

  return sharedMaterials;
}

let cachedSoftShadows: {
  coreTex: THREE.CanvasTexture;
  penumbraTex: THREE.CanvasTexture;
  coreMat: THREE.MeshBasicMaterial;
  penumbraMat: THREE.MeshBasicMaterial;
  canopyMat: THREE.MeshBasicMaterial;
  unitPlaneGeo: THREE.PlaneGeometry;
} | null = null;

/** Creates a silky 256x256 feathered Gaussian radial shadow texture in cool slate-indigo tint. */
function makeGaussianShadowTexture(
  stops: Array<[number, string]>,
): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size);
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 4, 128, 128, 124);
    for (const [offset, color] of stops) {
      grad.addColorStop(offset, color);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Lazy singleton soft feathered contact shadow textures/materials shared across the scene. */
export function getSoftContactShadowMaterials() {
  if (cachedSoftShadows) return cachedSoftShadows;

  const coreTex = makeGaussianShadowTexture([
    [0.0, 'rgba(6, 11, 22, 0.72)'],
    [0.32, 'rgba(7, 13, 25, 0.56)'],
    [0.62, 'rgba(9, 16, 30, 0.25)'],
    [0.85, 'rgba(11, 19, 34, 0.07)'],
    [1.0, 'rgba(12, 20, 34, 0.0)'],
  ]);
  const penumbraTex = makeGaussianShadowTexture([
    [0.0, 'rgba(8, 15, 28, 0.42)'],
    [0.42, 'rgba(10, 18, 32, 0.24)'],
    [0.74, 'rgba(12, 21, 36, 0.08)'],
    [1.0, 'rgba(14, 22, 38, 0.0)'],
  ]);

  const coreMat = new THREE.MeshBasicMaterial({
    map: coreTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -5,
    polygonOffsetUnits: -5,
  });
  const penumbraMat = new THREE.MeshBasicMaterial({
    map: penumbraTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const canopyMat = new THREE.MeshBasicMaterial({
    map: penumbraTex,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });

  const unitPlaneGeo = new THREE.PlaneGeometry(1, 1);
  unitPlaneGeo.rotateX(-Math.PI / 2);

  cachedSoftShadows = {
    coreTex,
    penumbraTex,
    coreMat,
    penumbraMat,
    canopyMat,
    unitPlaneGeo,
  };
  return cachedSoftShadows;
}

/**
 * Adds a velvety dual-layer feathered contact shadow (soft wide penumbra + smooth inner AO core)
 * beneath vehicles, pedestrians, police, and animals. Works smoothly on both GPU and software WebGL.
 */
export function addSoftContactShadow(
  parent: THREE.Group,
  width: number,
  length: number,
): void {
  const { coreMat, penumbraMat, unitPlaneGeo } = getSoftContactShadowMaterials();
  const isSmall = width <= 1.25;

  const outer = new THREE.Mesh(unitPlaneGeo, penumbraMat);
  outer.scale.set(
    width * (isSmall ? 1.5 : 1.4),
    1,
    length * (isSmall ? 1.45 : 1.32),
  );
  // Subtle directional sun-aligned offset matching afternoon Mumbai sun azimuth
  outer.position.set(isSmall ? 0.08 : 0.16, 0.026, isSmall ? 0.06 : 0.12);
  parent.add(outer);

  const inner = new THREE.Mesh(unitPlaneGeo, coreMat);
  inner.scale.set(
    width * (isSmall ? 0.9 : 1.0),
    1,
    length * (isSmall ? 0.9 : 0.98),
  );
  inner.position.y = 0.032;
  parent.add(inner);
}
