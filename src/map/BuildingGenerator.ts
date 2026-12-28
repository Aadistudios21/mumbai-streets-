import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BUILDING_ARCH_PALETTE } from '../config/graphicsConfig';
import { MUMBAI_RAIL_CORRIDORS, ROAD_STYLES } from '../config/mapConfig';
import { latLonToLocal, localToLatLon, type LocalPoint } from './CoordinateSystem';
import { DHARAVI_ANCHOR, DHARAVI_PLAZA_RADIUS_M, isDharaviLatLon } from './dharaviLogic';
import type { GeoBuilding, GeoPolygonFeature, GeoRoad } from './MapDataProvider';

type ArchBucket =
  | 'heritageStone'
  | 'modernGlass'
  | 'glassSkyscraper'
  | 'commercialConcrete'
  | 'warmPlaster'
  | 'tallLandmark'
  | 'slumChawl'
  | 'artDecoCream'
  | 'artDecoMint'
  | 'terracottaBrick'
  | 'coastalCoral';

export interface BuildingCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  heightM: number;
  outer?: LocalPoint[];
}

interface FacadeTextureSet {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isSrgb: boolean,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeBuildingTextures(
  baseHex: string,
  windowLitHex: string,
  windowDarkHex: string,
  mullionHex: string,
  sillHex: string,
  maxAnisotropy: number,
): FacadeTextureSet {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;

  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = size;
  emissiveCanvas.height = size;
  const eCtx = emissiveCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Matte concrete/plaster base roughness (~0.88) & neutral mid bump
  rCtx.fillStyle = '#e2e2e2';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#888888';
  bCtx.fillRect(0, 0, size, size);

  // Architectural plaster grain & subtle bump noise
  for (let i = 0; i < 2400; i++) {
    const gx = (i * 197) % size;
    const gy = (i * 113) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(15,23,42,0.05)';
    ctx.fillRect(gx, gy, 5, 2);
    bCtx.fillStyle = i % 2 === 0 ? '#969696' : '#787878';
    bCtx.fillRect(gx, gy, 4, 2);
  }

  // Subtle Mumbai monsoon weathering streaks
  for (let s = 0; s < 22; s++) {
    const sx = (s * 73) % size;
    const sw = 6 + (s % 4) * 4;
    const wg = ctx.createLinearGradient(0, 0, 0, 120);
    wg.addColorStop(0, 'rgba(30,28,24,0.09)');
    wg.addColorStop(1, 'rgba(30,28,24,0)');
    ctx.fillStyle = wg;
    ctx.fillRect(sx, 0, sw, 120);
  }

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  const rows = 4;
  const cols = 4;
  const cellW = size / cols;
  const cellH = size / rows;

  for (let r = 0; r < rows; r++) {
    const ry = r * cellH;
    // Horizontal projecting floor slab cornice & deep drop shadow band
    ctx.fillStyle = sillHex;
    ctx.fillRect(0, ry, size, 10);
    ctx.fillStyle = mullionHex;
    ctx.fillRect(0, ry + 10, size, 4);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(0, ry + 14, size, 6);

    rCtx.fillStyle = '#d4d4d4';
    rCtx.fillRect(0, ry, size, 14);
    bCtx.fillStyle = '#f0f0f0';
    bCtx.fillRect(0, ry, size, 11);
    bCtx.fillStyle = '#525252';
    bCtx.fillRect(0, ry + 11, size, 5);

    // Subtle vertical pilaster divider between bays
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(c * cellW, ry + 14, 7, cellH - 14);
      ctx.fillStyle = 'rgba(0,0,0,0.07)';
      ctx.fillRect(c * cellW + 7, ry + 14, 3, cellH - 14);
      bCtx.fillStyle = '#b4b4b4';
      bCtx.fillRect(c * cellW, ry + 14, 7, cellH - 14);

      const wx = c * cellW + 19;
      const wy = ry + 26;
      const ww = cellW - 38;
      const wh = cellH - 48;

      // Deep exterior recessed window reveal
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(wx - 5, wy - 5, ww + 10, wh + 10);
      ctx.fillStyle = mullionHex;
      ctx.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
      bCtx.fillStyle = '#242424';
      bCtx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);

      const hash = (r * 17 + c * 31) % 7;
      const litDay = hash === 0 || hash === 4;
      const litNight = hash === 0 || hash === 2 || hash === 4 || hash === 5;

      // Sky-to-interior vertical glass gradient
      const grad = ctx.createLinearGradient(wx, wy, wx, wy + wh);
      if (litDay) {
        grad.addColorStop(0, '#88929b');
        grad.addColorStop(0.42, '#4a525a');
        grad.addColorStop(1, windowDarkHex);
      } else {
        grad.addColorStop(0, '#5a636c');
        grad.addColorStop(0.32, windowDarkHex);
        grad.addColorStop(1, '#14171b');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(wx, wy, ww, wh);

      // Glossy specular glass pane roughness (~0.12)
      rCtx.fillStyle = '#1f1f1f';
      rCtx.fillRect(wx, wy, ww, wh);

      // Subtle interior curtains / blinds on alternating windows
      if ((r + c) % 3 === 0) {
        ctx.fillStyle = 'rgba(241, 232, 214, 0.28)';
        ctx.fillRect(wx + 2, wy + 2, 16, wh - 4);
        ctx.fillRect(wx + ww - 18, wy + 2, 16, wh - 4);
      } else if ((r * 2 + c) % 4 === 1) {
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        for (let bl = 0; bl < 4; bl++) {
          ctx.fillRect(wx + 2, wy + 4 + bl * 6, ww - 4, 2);
        }
      }

      // Diagonal crisp window sky glint
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.moveTo(wx + 5, wy + 2);
      ctx.lineTo(wx + 19, wy + 2);
      ctx.lineTo(wx + 4, wy + wh - 6);
      ctx.lineTo(wx + 2, wy + wh - 16);
      ctx.closePath();
      ctx.fill();

      // Center vertical window sash mullion & horizontal transom
      ctx.fillStyle = mullionHex;
      ctx.fillRect(wx + ww * 0.5 - 2, wy, 4, wh);
      ctx.fillRect(wx, wy + wh * 0.34, ww, 3);
      rCtx.fillStyle = '#a8a8a8';
      rCtx.fillRect(wx + ww * 0.5 - 2, wy, 4, wh);
      bCtx.fillStyle = '#bcbcbc';
      bCtx.fillRect(wx + ww * 0.5 - 2, wy, 4, wh);
      bCtx.fillRect(wx, wy + wh * 0.34, ww, 3);

      // Authentic Mumbai balcony / wrought-iron window safety grille at lower third
      if ((r + c * 2) % 2 === 0) {
        ctx.fillStyle = 'rgba(30, 41, 59, 0.55)';
        ctx.fillRect(wx - 2, wy + wh - 20, ww + 4, 2.5);
        for (let bar = 0; bar < 5; bar++) {
          ctx.fillRect(wx + 8 + bar * ((ww - 16) / 4), wy + wh - 20, 2, 20);
        }
      }

      // Projecting stone sill ledge & monsoon rain shadow below window
      ctx.fillStyle = sillHex;
      ctx.fillRect(wx - 7, wy + wh + 2, ww + 14, 8);
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.fillRect(wx - 6, wy + wh + 10, ww + 12, 6);
      bCtx.fillStyle = '#ededed';
      bCtx.fillRect(wx - 7, wy + wh + 2, ww + 14, 8);

      // Subtle rain drip stain beneath sill corners
      const drip = ctx.createLinearGradient(0, wy + wh + 10, 0, wy + wh + 28);
      drip.addColorStop(0, 'rgba(30,28,24,0.14)');
      drip.addColorStop(1, 'rgba(30,28,24,0)');
      ctx.fillStyle = drip;
      ctx.fillRect(wx - 4, wy + wh + 10, 7, 18);
      ctx.fillRect(wx + ww - 3, wy + wh + 10, 7, 18);

      // Exterior Mumbai split-AC condenser unit
      if ((r + c * 3) % 5 === 1) {
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(wx + ww - 23, wy + wh - 17, 21, 15);
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.arc(wx + ww - 15, wy + wh - 9.5, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(wx + ww - 7, wy + wh - 14, 3, 9);
        rCtx.fillStyle = '#989898';
        rCtx.fillRect(wx + ww - 23, wy + wh - 17, 21, 15);
        bCtx.fillStyle = '#ffffff';
        bCtx.fillRect(wx + ww - 23, wy + wh - 17, 21, 15);
      }

      if (litNight) {
        eCtx.fillStyle = hash === 2 ? '#fde68a' : windowLitHex;
        eCtx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
      }
    }
  }

  return {
    map: finalizeTexture(albedoCanvas, true, maxAnisotropy),
    emissiveMap: finalizeTexture(emissiveCanvas, true, maxAnisotropy),
    roughnessMap: finalizeTexture(roughCanvas, false, maxAnisotropy),
    bumpMap: finalizeTexture(bumpCanvas, false, maxAnisotropy),
  };
}

function makeCurtainWallTextures(maxAnisotropy: number): FacadeTextureSet {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;

  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = size;
  emissiveCanvas.height = size;
  const eCtx = emissiveCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  // Smooth cool-grey architectural concrete frame with tall dark smoky recessed glass bays (Ref 2 tower!)
  ctx.fillStyle = '#aeb3b8';
  ctx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d8d8d8';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#c8c8c8';
  bCtx.fillRect(0, 0, size, size);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 2000; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(28,32,38,0.045)';
    ctx.fillRect((i * 197) % size, (i * 113) % size, 4, 2);
  }

  const floors = 8;
  const bays = 8;
  const fh = size / floors;
  const bw = size / bays;

  for (let f = 0; f < floors; f++) {
    const y0 = f * fh;
    const spandrelH = f % 4 === 0 ? 15 : 10;
    ctx.fillStyle = '#b9bec3';
    ctx.fillRect(0, y0, size, spandrelH);
    ctx.fillStyle = 'rgba(22,26,30,0.34)';
    ctx.fillRect(0, y0 + spandrelH - 1, size, 2);
    bCtx.fillStyle = '#efefef';
    bCtx.fillRect(0, y0, size, spandrelH);

    for (let b = 0; b < bays; b++) {
      const x0 = b * bw;
      const wx = x0 + 9;
      const ww = bw - 18;
      const wy = y0 + spandrelH + 1;
      const wh = fh - spandrelH - 2;

      // Dark neutral smoky charcoal glass (no cyan/blue cartoon glow)
      const g = ctx.createLinearGradient(wx, wy, wx, wy + wh);
      g.addColorStop(0, '#545b63');
      g.addColorStop(0.32, '#2d3339');
      g.addColorStop(1, '#1b1f24');
      ctx.fillStyle = g;
      ctx.fillRect(wx, wy, ww, wh);
      rCtx.fillStyle = '#202020';
      rCtx.fillRect(wx, wy, ww, wh);
      bCtx.fillStyle = '#303030';
      bCtx.fillRect(wx, wy, ww, wh);

      // Crisp thin silver-white horizontal transom & vertical center mullion
      ctx.fillStyle = '#cfd3d8';
      ctx.fillRect(wx, wy + wh * 0.5, ww, 2);
      ctx.fillRect(wx + ww * 0.5 - 1, wy, 2, wh);
      // Soft diagonal sky sheen
      ctx.fillStyle = 'rgba(255,255,255,0.09)';
      ctx.beginPath();
      ctx.moveTo(wx + 2, wy + 1);
      ctx.lineTo(wx + 14, wy + 1);
      ctx.lineTo(wx + 2, wy + wh - 4);
      ctx.closePath();
      ctx.fill();

      // Subtle vertical concrete pier seam
      ctx.fillStyle = 'rgba(32,36,40,0.28)';
      ctx.fillRect(x0, y0, 2, fh);

      const hash = (f * 23 + b * 19) % 9;
      if (hash === 0 || hash === 3 || hash === 6) {
        eCtx.fillStyle = hash === 3 ? '#fef08a' : '#e2e8f0';
        eCtx.fillRect(wx + 3, wy + 3, ww - 6, wh - 6);
      }
    }
  }

  return {
    map: finalizeTexture(albedoCanvas, true, maxAnisotropy),
    emissiveMap: finalizeTexture(emissiveCanvas, true, maxAnisotropy),
    roughnessMap: finalizeTexture(roughCanvas, false, maxAnisotropy),
    bumpMap: finalizeTexture(bumpCanvas, false, maxAnisotropy),
  };
}

function makeArchitecturalConcreteGlassTextures(maxAnisotropy: number): FacadeTextureSet {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;

  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = size;
  emissiveCanvas.height = size;
  const eCtx = emissiveCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  // Weathered precast architectural concrete panel grid + continuous dark ribbon windows (Ref 1 & Ref 2!)
  ctx.fillStyle = '#c2c5c9';
  ctx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e0e0e0';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#c8c8c8';
  bCtx.fillRect(0, 0, size, size);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  // Concrete formwork grain & subtle rain weathering streaks
  for (let i = 0; i < 3200; i++) {
    const gx = (i * 191) % size;
    const gy = (i * 107) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(24,28,32,0.05)';
    ctx.fillRect(gx, gy, 3, 2);
  }
  for (let s = 0; s < 20; s++) {
    const sx = (s * 67) % size;
    const wg = ctx.createLinearGradient(0, 0, 0, 180);
    wg.addColorStop(0, 'rgba(32,34,38,0.12)');
    wg.addColorStop(1, 'rgba(32,34,38,0)');
    ctx.fillStyle = wg;
    ctx.fillRect(sx, 0, 10, 180);
  }

  const floors = 4;
  const fh = size / floors;
  const panelW = 64;

  for (let f = 0; f < floors; f++) {
    const ry = f * fh;
    const spandrelH = Math.round(fh * 0.44);
    const winY = ry + spandrelH;
    const winH = fh - spandrelH - 12;

    // Precast concrete spandrel band with square grid panel seams!
    ctx.fillStyle = '#bec2c6';
    ctx.fillRect(0, ry, size, spandrelH);
    for (let px = 0; px < size; px += panelW) {
      ctx.fillStyle = 'rgba(26,30,34,0.34)';
      ctx.fillRect(px, ry, 2, spandrelH);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(px + 2, ry, 1, spandrelH);
      bCtx.fillStyle = '#707070';
      bCtx.fillRect(px, ry, 2, spandrelH);
    }
    ctx.fillStyle = 'rgba(26,30,34,0.38)';
    ctx.fillRect(0, ry + spandrelH - 3, size, 3);
    ctx.fillStyle = 'rgba(0,0,0,0.24)';
    ctx.fillRect(0, winY, size, 5);
    bCtx.fillStyle = '#efefef';
    bCtx.fillRect(0, ry, size, spandrelH - 3);

    // Continuous dark smoky charcoal ribbon window band divided by crisp mullions
    const wg = ctx.createLinearGradient(0, winY, 0, winY + winH);
    wg.addColorStop(0, '#444b52');
    wg.addColorStop(0.28, '#23282e');
    wg.addColorStop(0.75, '#191d22');
    wg.addColorStop(1, '#121518');
    ctx.fillStyle = wg;
    ctx.fillRect(0, winY, size, winH);
    rCtx.fillStyle = '#1e1e1e';
    rCtx.fillRect(0, winY, size, winH);
    bCtx.fillStyle = '#242424';
    bCtx.fillRect(0, winY, size, winH);

    // Crisp aluminum vertical mullions & horizontal crossbar every 32px
    for (let mx = 0; mx < size; mx += 32) {
      ctx.fillStyle = mx % 64 === 0 ? '#cdd1d6' : '#585e66';
      ctx.fillRect(mx, winY, mx % 64 === 0 ? 3 : 2, winH);
      rCtx.fillStyle = '#888888';
      rCtx.fillRect(mx, winY, 2, winH);
      bCtx.fillStyle = '#b0b0b0';
      bCtx.fillRect(mx, winY, 2, winH);
    }
    ctx.fillStyle = '#9aa0a6';
    ctx.fillRect(0, winY + Math.round(winH * 0.56), size, 2);

    // Lower thin sill strip & subtle seam
    ctx.fillStyle = '#adb2b7';
    ctx.fillRect(0, winY + winH, size, 12);
    ctx.fillStyle = 'rgba(26,30,34,0.34)';
    ctx.fillRect(0, winY + winH + 10, size, 2);
    bCtx.fillStyle = '#e5e5e5';
    bCtx.fillRect(0, winY + winH, size, 12);

    for (let b = 0; b < 8; b++) {
      const hash = (f * 13 + b * 29) % 7;
      if (hash === 0 || hash === 3 || hash === 5) {
        eCtx.fillStyle = hash === 3 ? '#fef08a' : '#e2e8f0';
        eCtx.fillRect(b * 64 + 6, winY + 6, 52, winH - 12);
      }
    }
  }

  return {
    map: finalizeTexture(albedoCanvas, true, maxAnisotropy),
    emissiveMap: finalizeTexture(emissiveCanvas, true, maxAnisotropy),
    roughnessMap: finalizeTexture(roughCanvas, false, maxAnisotropy),
    bumpMap: finalizeTexture(bumpCanvas, false, maxAnisotropy),
  };
}

function makeTerraceRoofTexture(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const r = document.createElement('canvas');
  r.width = size;
  r.height = size;
  const rCtx = r.getContext('2d')!;

  ctx.fillStyle = '#9aa1a8';
  ctx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e0e0e0';
  rCtx.fillRect(0, 0, size, size);

  // Waterproof concrete terrace tile grid
  ctx.strokeStyle = 'rgba(55, 62, 70, 0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= size; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }
  for (let i = 0; i < 650; i++) {
    const gx = (i * 89) % size;
    const gy = (i * 53) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(30,36,42,0.08)';
    ctx.fillRect(gx, gy, 5, 5);
  }
  return {
    map: finalizeTexture(c, true, maxAnisotropy),
    roughnessMap: finalizeTexture(r, false, maxAnisotropy),
  };
}

function makeRccConcreteTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#9aa0a6';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 64) {
    ctx.fillStyle = 'rgba(28,32,38,0.28)';
    ctx.fillRect(0, y, size, 3);
    for (let x = 0; x < size; x += 64) {
      ctx.fillStyle = 'rgba(25,29,34,0.22)';
      ctx.fillRect(x, y, 2, 64);
      ctx.fillStyle = 'rgba(20,24,28,0.34)';
      ctx.beginPath();
      ctx.arc(x + 16, y + 32, 3, 0, Math.PI * 2);
      ctx.arc(x + 48, y + 32, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (let i = 0; i < 3200; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(24,28,32,0.08)';
    ctx.fillRect((i * 107) % size, (i * 179) % size, 2, 2);
  }
  return finalizeTexture(c, true, maxAnisotropy);
}

function makeGreenShadeNetTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  // Authentic Mumbai green woven HDPE construction safety net
  ctx.fillStyle = '#1f6f4a';
  ctx.fillRect(0, 0, size, size);

  // Subtle woven mesh hatch
  for (let x = 0; x < size; x += 6) {
    ctx.fillStyle = x % 12 === 0 ? 'rgba(12, 52, 34, 0.42)' : 'rgba(78, 166, 120, 0.22)';
    ctx.fillRect(x, 0, 2, size);
  }
  for (let y = 0; y < size; y += 6) {
    ctx.fillStyle = y % 12 === 0 ? 'rgba(12, 52, 34, 0.36)' : 'rgba(92, 182, 134, 0.18)';
    ctx.fillRect(0, y, size, 2);
  }

  // Faint dark floor slab shadows behind netting
  for (let y = 0; y < size; y += 64) {
    ctx.fillStyle = 'rgba(8, 22, 18, 0.38)';
    ctx.fillRect(0, y, size, 10);
  }

  // Bamboo / steel scaffolding poles crossing outside the green net
  ctx.fillStyle = '#8b6f4e';
  for (let x = 28; x < size; x += 64) {
    ctx.fillRect(x, 0, 4, size);
  }
  ctx.fillStyle = '#9ca3af';
  for (let y = 30; y < size; y += 64) {
    ctx.fillRect(0, y, size, 3);
  }
  return finalizeTexture(c, true, maxAnisotropy);
}

function makeBlueTinHoardingTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1e4f8a';
  ctx.fillRect(0, 0, size, size);
  for (let x = 0; x < size; x += 8) {
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(x, 0, 3, size);
    ctx.fillStyle = 'rgba(8,18,36,0.28)';
    ctx.fillRect(x + 4, 0, 3, size);
  }
  const drawBand = (y: number, h: number) => {
    ctx.fillStyle = '#eab308';
    ctx.fillRect(0, y, size, h);
    ctx.fillStyle = '#111827';
    for (let x = -h; x < size + h; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, y + h);
      ctx.lineTo(x + 14, y + h);
      ctx.lineTo(x + 26, y);
      ctx.lineTo(x + 12, y);
      ctx.closePath();
      ctx.fill();
    }
  };
  drawBand(0, 22);
  drawBand(size - 24, 24);
  return finalizeTexture(c, true, maxAnisotropy);
}

export class BuildingMaterialLibrary {
  readonly materials: Record<ArchBucket, THREE.MeshStandardMaterial>;
  readonly roofMaterial: THREE.MeshStandardMaterial;
  readonly facadeTrimMaterial: THREE.MeshStandardMaterial;
  readonly plinthMaterial: THREE.MeshStandardMaterial;
  readonly solarPanelMaterial: THREE.MeshStandardMaterial;
  readonly waterTankMaterial: THREE.MeshStandardMaterial;
  readonly beaconMaterial: THREE.MeshStandardMaterial;
  readonly spireMaterial: THREE.MeshStandardMaterial;
  readonly societyWallMaterial: THREE.MeshStandardMaterial;
  readonly societyCopingMaterial: THREE.MeshStandardMaterial;
  readonly parkingAsphaltMaterial: THREE.MeshStandardMaterial;
  readonly parkingLineMaterial: THREE.MeshBasicMaterial;
  readonly parkedCarGeo: THREE.BufferGeometry;
  readonly parkedCarGlassGeo: THREE.BufferGeometry;
  readonly parkedCarBodyMat: THREE.MeshStandardMaterial;
  readonly parkedCarGlassMat: THREE.MeshStandardMaterial;
  readonly rccConcreteMat: THREE.MeshStandardMaterial;
  readonly greenNetMat: THREE.MeshStandardMaterial;
  readonly blueHoardingMat: THREE.MeshStandardMaterial;
  readonly craneYellowMat: THREE.MeshStandardMaterial;
  readonly rebarMat: THREE.MeshStandardMaterial;
  readonly sitePadMat: THREE.MeshStandardMaterial;

  constructor(maxAnisotropy: number) {
    const stone = makeBuildingTextures('#b8b6b0', '#f3e5b8', '#25292e', '#7e8286', '#cccbc6', maxAnisotropy);
    const glass = makeArchitecturalConcreteGlassTextures(maxAnisotropy);
    const curtain = makeCurtainWallTextures(maxAnisotropy);
    const conc = makeArchitecturalConcreteGlassTextures(maxAnisotropy);
    const plaster = makeBuildingTextures('#c4c2bd', '#f3e5b8', '#262b31', '#888c90', '#d4d3cf', maxAnisotropy);
    const tall = makeCurtainWallTextures(maxAnisotropy);
    const decoCream = makeBuildingTextures('#c9c7c2', '#f3e5b8', '#262a2f', '#8e9296', '#d6d5d0', maxAnisotropy);
    const decoMint = makeBuildingTextures('#b4b8ba', '#e5e7eb', '#23282e', '#7e8288', '#c8cccf', maxAnisotropy);
    const terra = makeBuildingTextures('#a69e96', '#f3e5b8', '#242629', '#7d7a76', '#bab4ad', maxAnisotropy);
    const coral = makeBuildingTextures('#bab6b0', '#f3e5b8', '#25282c', '#828488', '#cdcbc6', maxAnisotropy);
    const terraceTex = makeTerraceRoofTexture(maxAnisotropy);

    this.materials = {
      heritageStone: new THREE.MeshStandardMaterial({
        color: BUILDING_ARCH_PALETTE.heritageStone,
        map: stone.map,
        emissiveMap: stone.emissiveMap,
        roughnessMap: stone.roughnessMap,
        bumpMap: stone.bumpMap,
        bumpScale: 0.16,
        emissive: new THREE.Color(0xffe7ad),
        emissiveIntensity: 0.03,
        roughness: 1.0,
        metalness: 0.06,
        envMapIntensity: 0.72,
        vertexColors: true,
      }),
      modernGlass: new THREE.MeshStandardMaterial({
        color: BUILDING_ARCH_PALETTE.modernGlass,
        map: glass.map,
        emissiveMap: glass.emissiveMap,
        roughnessMap: glass.roughnessMap,
        bumpMap: glass.bumpMap,
        bumpScale: 0.14,
        emissive: new THREE.Color(0xe2e8f0),
        emissiveIntensity: 0.03,
        roughness: 0.92,
        metalness: 0.28,
        envMapIntensity: 1.55,
        vertexColors: true,
      }),
      glassSkyscraper: new THREE.MeshStandardMaterial({
        color: BUILDING_ARCH_PALETTE.tallLandmark,
        map: curtain.map,
        emissiveMap: curtain.emissiveMap,
        roughnessMap: curtain.roughnessMap,
        bumpMap: curtain.bumpMap,
        bumpScale: 0.12,
        emissive: new THREE.Color(0xe2e8f0),
        emissiveIntensity: 0.04,
        roughness: 0.88,
        metalness: 0.36,
        envMapIntensity: 1.85,
        vertexColors: true,
      }),
      commercialConcrete: new THREE.MeshStandardMaterial({
        color: BUILDING_ARCH_PALETTE.commercialConcrete,
        map: conc.map,
        emissiveMap: conc.emissiveMap,
        roughnessMap: conc.roughnessMap,
        bumpMap: conc.bumpMap,
        bumpScale: 0.14,
        emissive: new THREE.Color(0xfef08a),
        emissiveIntensity: 0.04,
        roughness: 1.0,
        metalness: 0.14,
        envMapIntensity: 0.84,
        vertexColors: true,
      }),
      warmPlaster: new THREE.MeshStandardMaterial({
        color: BUILDING_ARCH_PALETTE.warmPlaster,
        map: plaster.map,
        emissiveMap: plaster.emissiveMap,
        roughnessMap: plaster.roughnessMap,
        bumpMap: plaster.bumpMap,
        bumpScale: 0.15,
        emissive: new THREE.Color(0xfde68a),
        emissiveIntensity: 0.04,
        roughness: 1.0,
        metalness: 0.04,
        envMapIntensity: 0.68,
        vertexColors: true,
      }),
      tallLandmark: new THREE.MeshStandardMaterial({
        color: BUILDING_ARCH_PALETTE.tallLandmark,
        map: tall.map,
        emissiveMap: tall.emissiveMap,
        roughnessMap: tall.roughnessMap,
        bumpMap: tall.bumpMap,
        bumpScale: 0.12,
        emissive: new THREE.Color(0xe0f2fe),
        emissiveIntensity: 0.06,
        roughness: 0.9,
        metalness: 0.56,
        envMapIntensity: 2.0,
        vertexColors: true,
      }),
      slumChawl: new THREE.MeshStandardMaterial({
        color: 0xd0a27a,
        map: plaster.map,
        emissiveMap: plaster.emissiveMap,
        roughnessMap: plaster.roughnessMap,
        bumpMap: plaster.bumpMap,
        bumpScale: 0.18,
        emissive: new THREE.Color(0xfcd34d),
        emissiveIntensity: 0.04,
        roughness: 1.0,
        metalness: 0.04,
        envMapIntensity: 0.62,
        vertexColors: true,
      }),
      artDecoCream: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: decoCream.map,
        emissiveMap: decoCream.emissiveMap,
        roughnessMap: decoCream.roughnessMap,
        bumpMap: decoCream.bumpMap,
        bumpScale: 0.15,
        emissive: new THREE.Color(0xffe7ad),
        emissiveIntensity: 0.04,
        roughness: 1.0,
        metalness: 0.06,
        envMapIntensity: 0.72,
        vertexColors: true,
      }),
      artDecoMint: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: decoMint.map,
        emissiveMap: decoMint.emissiveMap,
        roughnessMap: decoMint.roughnessMap,
        bumpMap: decoMint.bumpMap,
        bumpScale: 0.15,
        emissive: new THREE.Color(0xfde68a),
        emissiveIntensity: 0.04,
        roughness: 1.0,
        metalness: 0.06,
        envMapIntensity: 0.74,
        vertexColors: true,
      }),
      terracottaBrick: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: terra.map,
        emissiveMap: terra.emissiveMap,
        roughnessMap: terra.roughnessMap,
        bumpMap: terra.bumpMap,
        bumpScale: 0.18,
        emissive: new THREE.Color(0xfcd34d),
        emissiveIntensity: 0.04,
        roughness: 1.0,
        metalness: 0.04,
        envMapIntensity: 0.62,
        vertexColors: true,
      }),
      coastalCoral: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: coral.map,
        emissiveMap: coral.emissiveMap,
        roughnessMap: coral.roughnessMap,
        bumpMap: coral.bumpMap,
        bumpScale: 0.15,
        emissive: new THREE.Color(0xfde68a),
        emissiveIntensity: 0.04,
        roughness: 1.0,
        metalness: 0.05,
        envMapIntensity: 0.7,
        vertexColors: true,
      }),
    };

    this.roofMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: terraceTex.map,
      roughnessMap: terraceTex.roughnessMap,
      roughness: 1.0,
      metalness: 0.08,
    });
    // Weathered precast architectural concrete panel texture for podium overhangs & round columns
    const trimCanvas = document.createElement('canvas');
    trimCanvas.width = 256;
    trimCanvas.height = 256;
    const tCtx = trimCanvas.getContext('2d')!;
    tCtx.fillStyle = '#babfc5';
    tCtx.fillRect(0, 0, 256, 256);
    for (let g = 0; g <= 256; g += 64) {
      tCtx.fillStyle = 'rgba(26,30,36,0.38)';
      tCtx.fillRect(g, 0, 2, 256);
      tCtx.fillRect(0, g, 256, 2);
      tCtx.fillStyle = 'rgba(255,255,255,0.22)';
      tCtx.fillRect(g + 2, 0, 1, 256);
      tCtx.fillRect(0, g + 2, 256, 1);
    }
    for (let s = 0; s < 14; s++) {
      const sx = (s * 43) % 256;
      const wg = tCtx.createLinearGradient(0, 0, 0, 256);
      wg.addColorStop(0, 'rgba(30,34,40,0.12)');
      wg.addColorStop(0.5, 'rgba(30,34,40,0.03)');
      wg.addColorStop(1, 'rgba(24,28,32,0.18)');
      tCtx.fillStyle = wg;
      tCtx.fillRect(sx, 0, 8, 256);
    }
    for (let i = 0; i < 3200; i++) {
      tCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(28,32,38,0.06)';
      tCtx.fillRect((i * 113) % 256, (i * 71) % 256, 2, 2);
    }
    const trimTex = new THREE.CanvasTexture(trimCanvas);
    trimTex.colorSpace = THREE.SRGBColorSpace;
    trimTex.wrapS = THREE.RepeatWrapping;
    trimTex.wrapT = THREE.RepeatWrapping;
    trimTex.repeat.set(2, 1);
    trimTex.anisotropy = Math.min(8, maxAnisotropy);

    this.facadeTrimMaterial = new THREE.MeshStandardMaterial({
      color: 0xd8dce0,
      map: trimTex,
      bumpMap: trimTex,
      bumpScale: 0.11,
      roughness: 0.78,
      metalness: 0.08,
      envMapIntensity: 0.92,
    });
    this.plinthMaterial = new THREE.MeshStandardMaterial({
      color: 0x4c525a,
      roughness: 0.88,
      metalness: 0.08,
    });
    this.solarPanelMaterial = new THREE.MeshStandardMaterial({
      color: 0x0f2a52,
      roughness: 0.18,
      metalness: 0.72,
    });
    this.waterTankMaterial = new THREE.MeshStandardMaterial({
      color: 0x5b768c,
      roughness: 0.48,
      metalness: 0.12,
    });
    this.spireMaterial = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.3,
      metalness: 0.86,
    });
    this.beaconMaterial = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: new THREE.Color(0xff2222),
      emissiveIntensity: 1.5,
      roughness: 0.25,
    });
    this.societyWallMaterial = new THREE.MeshStandardMaterial({
      color: 0xb6b9bd,
      roughness: 0.9,
      metalness: 0.04,
    });
    this.societyCopingMaterial = new THREE.MeshStandardMaterial({
      color: 0x6c7177,
      roughness: 0.84,
      metalness: 0.08,
    });
    this.parkingAsphaltMaterial = new THREE.MeshStandardMaterial({
      color: 0x646b75,
      roughness: 0.92,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.parkingLineMaterial = new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0.82,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    // Shared compact parked car silhouette geometries for society parking bays
    const body = new THREE.BoxGeometry(1.72, 0.72, 3.85);
    body.translate(0, 0.56, 0);
    this.parkedCarGeo = body;
    const carCabinGeo = new THREE.BoxGeometry(1.5, 0.54, 2.1);
    carCabinGeo.translate(0, 1.15, -0.15);
    this.parkedCarGlassGeo = carCabinGeo;
    this.parkedCarBodyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.35,
      metalness: 0.45,
    });
    this.parkedCarGlassMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.14,
      metalness: 0.78,
    });

    const rccTex = makeRccConcreteTexture(maxAnisotropy);
    const netTex = makeGreenShadeNetTexture(maxAnisotropy);
    const hoardTex = makeBlueTinHoardingTexture(maxAnisotropy);
    this.rccConcreteMat = new THREE.MeshStandardMaterial({
      color: 0xb5bac0,
      map: rccTex,
      roughness: 0.92,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    this.greenNetMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: netTex,
      roughness: 0.88,
      metalness: 0.05,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
    });
    this.blueHoardingMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: hoardTex,
      roughness: 0.56,
      metalness: 0.36,
      side: THREE.DoubleSide,
    });
    this.craneYellowMat = new THREE.MeshStandardMaterial({
      color: 0xeab308,
      roughness: 0.44,
      metalness: 0.55,
    });
    this.rebarMat = new THREE.MeshStandardMaterial({
      color: 0x5c3d2e,
      roughness: 0.78,
      metalness: 0.65,
    });
    this.sitePadMat = new THREE.MeshStandardMaterial({
      color: 0x9b8e78,
      roughness: 0.96,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
  }

  setWindowEmissiveIntensity(intensity: number): void {
    for (const mat of Object.values(this.materials)) {
      mat.emissiveIntensity = intensity;
    }
    this.beaconMaterial.emissiveIntensity = Math.max(1.2, intensity * 2.2);
  }

  dispose(): void {
    for (const mat of Object.values(this.materials)) {
      mat.map?.dispose();
      mat.emissiveMap?.dispose();
      mat.roughnessMap?.dispose();
      mat.bumpMap?.dispose();
      mat.dispose();
    }
    this.roofMaterial.map?.dispose();
    this.roofMaterial.roughnessMap?.dispose();
    this.roofMaterial.dispose();
    this.facadeTrimMaterial.map?.dispose();
    this.facadeTrimMaterial.dispose();
    this.plinthMaterial.dispose();
    this.solarPanelMaterial.dispose();
    this.waterTankMaterial.dispose();
    this.spireMaterial.dispose();
    this.beaconMaterial.dispose();
    this.societyWallMaterial.dispose();
    this.societyCopingMaterial.dispose();
    this.parkingAsphaltMaterial.dispose();
    this.parkingLineMaterial.dispose();
    this.parkedCarGeo.dispose();
    this.parkedCarGlassGeo.dispose();
    this.parkedCarBodyMat.dispose();
    this.parkedCarGlassMat.dispose();
    this.rccConcreteMat.map?.dispose();
    this.rccConcreteMat.dispose();
    this.greenNetMat.map?.dispose();
    this.greenNetMat.dispose();
    this.blueHoardingMat.map?.dispose();
    this.blueHoardingMat.dispose();
    this.craneYellowMat.dispose();
    this.rebarMat.dispose();
    this.sitePadMat.dispose();
  }
}

function toVec2Ring(ring: LocalPoint[], wantClockwise: boolean): THREE.Vector2[] {
  const pts = ring.map((p) => new THREE.Vector2(p.x, -p.z));
  if (THREE.ShapeUtils.isClockWise(pts) !== wantClockwise) {
    pts.reverse();
  }
  return pts;
}

function hashBuilding(x: number, z: number): number {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

function pickBucket(b: GeoBuilding): ArchBucket {
  const gps = localToLatLon(b.centroid.x, b.centroid.z);
  const h = hashBuilding(b.centroid.x, b.centroid.z);
  if (isDharaviLatLon(gps.lat, gps.lon) && b.heightM < 22) {
    return 'slumChawl';
  }
  if (b.heightM >= 46) {
    return h < 0.35 ? 'tallLandmark' : 'glassSkyscraper';
  }
  if (b.heightM >= 28) {
    if (h < 0.42) return 'glassSkyscraper';
    if (h < 0.72) return 'modernGlass';
    return 'commercialConcrete';
  }
  if (b.areaM2 >= 950) {
    return h < 0.6 ? 'commercialConcrete' : 'modernGlass';
  }
  const styles: ArchBucket[] = [
    'commercialConcrete',
    'modernGlass',
    'commercialConcrete',
    'warmPlaster',
    'artDecoCream',
    'artDecoMint',
  ];
  return styles[Math.floor(h * styles.length) % styles.length];
}

function applyVertexTint(geom: THREE.BufferGeometry, color: THREE.Color): void {
  const pos = geom.getAttribute('position');
  if (!pos) return;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const j = i * 3;
    colors[j] = color.r;
    colors[j + 1] = color.g;
    colors[j + 2] = color.b;
  }
  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

function normalizeFacadeUVs(geom: THREE.BufferGeometry): void {
  const pos = geom.getAttribute('position');
  const norm = geom.getAttribute('normal');
  const uv = geom.getAttribute('uv');
  if (!pos || !norm || !uv) return;

  for (let i = 0; i < pos.count; i++) {
    const ny = Math.abs(norm.getY(i));
    if (ny > 0.7) {
      uv.setXY(i, 0.02, 0.02);
    } else {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const uCoord = Math.abs(norm.getX(i)) > 0.5 ? pz : px;
      uv.setXY(i, uCoord / 14, py / 12);
    }
  }
  uv.needsUpdate = true;
}

const HERO_EXCLUSION_ZONES: Array<{ x: number; z: number; radiusM: number; minAreaM2?: number }> = [
  { ...latLonToLocal(18.9220, 72.8347), radiusM: 34 }, // Gateway of India
  { ...latLonToLocal(18.92204, 72.83313), radiusM: 76 }, // Taj Mahal Palace Heritage Wing
  { ...latLonToLocal(18.92247, 72.83313), radiusM: 32 }, // Taj Mahal Tower Wing
  { ...latLonToLocal(18.93989, 72.83529), radiusM: 56 }, // CSMT Terminus Palace
  { ...latLonToLocal(18.92966, 72.83004), radiusM: 12 }, // Rajabai Clock Tower turret
  { ...latLonToLocal(18.98284, 72.80881), radiusM: 62 }, // Haji Ali Dargah islet
  { ...latLonToLocal(19.10039, 72.87431), radiusM: 180, minAreaM2: 4000 }, // CSIA Terminal 2 headhouse
  // Iconic Real-GPS Mumbai Skyscrapers (prevent OSM generic box overlap)
  { ...latLonToLocal(18.9685, 72.8098), radiusM: 28 }, // Antilia
  { ...latLonToLocal(18.9728, 72.8152), radiusM: 36 }, // Imperial Twin Towers
  { ...latLonToLocal(18.9986, 72.8267), radiusM: 34 }, // World One (Worli)
  { ...latLonToLocal(18.9268, 72.8229), radiusM: 26 }, // Express Towers
  { ...latLonToLocal(18.9261, 72.8214), radiusM: 25 }, // Air India Building
  { ...latLonToLocal(18.9275, 72.8209), radiusM: 30 }, // Oberoi Trident
  // Dharavi Bazaar & Essential Market District
  { ...latLonToLocal(DHARAVI_ANCHOR.lat, DHARAVI_ANCHOR.lon), radiusM: DHARAVI_PLAZA_RADIUS_M },
];

function isExcludedHeroFootprint(b: GeoBuilding): boolean {
  for (const zone of HERO_EXCLUSION_ZONES) {
    if (zone.minAreaM2 && b.areaM2 < zone.minAreaM2) continue;
    if (Math.hypot(b.centroid.x - zone.x, b.centroid.z - zone.z) < zone.radiusM) {
      return true;
    }
  }
  return false;
}

function closestPointOnSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): { x: number; z: number; distSq: number } {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) {
    const dx = px - ax;
    const dz = pz - az;
    return { x: ax, z: az, distSq: dx * dx + dz * dz };
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  const cx = ax + vx * t;
  const cz = az + vz * t;
  const dx = px - cx;
  const dz = pz - cz;
  return { x: cx, z: cz, distSq: dx * dx + dz * dz };
}

function segmentsIntersect2D(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number,
): boolean {
  const cross = (ux: number, uz: number, vx: number, vz: number) => ux * vz - uz * vx;
  const d1 = cross(dx - cx, dz - cz, ax - cx, az - cz);
  const d2 = cross(dx - cx, dz - cz, bx - cx, bz - cz);
  const d3 = cross(bx - ax, bz - az, cx - ax, cz - az);
  const d4 = cross(bx - ax, bz - az, dx - ax, dz - az);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function pointInPolygon2D(x: number, z: number, ring: LocalPoint[]): boolean {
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

/**
 * Real geospatial corridor sanitization:
 * 1) Excludes generic OSM polygons whose footprints intersect active Mumbai railway rights-of-way.
 * 2) Excludes building artifacts sitting inside drivable asphalt carriageways.
 * 3) Pushes protruding building corner vertices cleanly behind the roadside footpath kerb line.
 */
export function sanitizeBuildingsAgainstCorridors(
  buildings: GeoBuilding[],
  roads: GeoRoad[],
): GeoBuilding[] {
  const railSegs: Array<{ ax: number; az: number; bx: number; bz: number; minX: number; maxX: number; minZ: number; maxZ: number }> = [];
  const streetSegs: Array<{
    ax: number;
    az: number;
    bx: number;
    bz: number;
    clearHalfM: number;
    asphaltHalfM: number;
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  }> = [];

  for (const cfg of MUMBAI_RAIL_CORRIDORS) {
    const pts = cfg.waypoints.map(([lat, lon]) => latLonToLocal(lat, lon));
    const curve = new THREE.CatmullRomCurve3(
      pts.map((p) => new THREE.Vector3(p.x, 0, p.z)),
      false,
      'centripetal',
      0.45,
    );
    const n = 220;
    let prev = curve.getPointAt(0);
    for (let i = 1; i <= n; i++) {
      const curr = curve.getPointAt(i / n);
      railSegs.push({
        ax: prev.x,
        az: prev.z,
        bx: curr.x,
        bz: curr.z,
        minX: Math.min(prev.x, curr.x) - 8,
        maxX: Math.max(prev.x, curr.x) + 8,
        minZ: Math.min(prev.z, curr.z) - 8,
        maxZ: Math.max(prev.z, curr.z) + 8,
      });
      prev = curr;
    }
  }

  for (const r of roads) {
    if (r.points.length < 2 || r.isBridge) continue;
    const style = ROAD_STYLES[r.roadClass];
    if (!style) continue;
    if (r.roadClass === 'rail') {
      for (let i = 0; i < r.points.length - 1; i++) {
        const a = r.points[i];
        const b = r.points[i + 1];
        railSegs.push({
          ax: a.x,
          az: a.z,
          bx: b.x,
          bz: b.z,
          minX: Math.min(a.x, b.x) - 5,
          maxX: Math.max(a.x, b.x) + 5,
          minZ: Math.min(a.z, b.z) - 5,
          maxZ: Math.max(a.z, b.z) + 5,
        });
      }
    } else if (style.drivable) {
      const asphaltHalfM = style.widthM * 0.5;
      const clearHalfM = asphaltHalfM + 1.95; // preserve full road + raised footpath width
      for (let i = 0; i < r.points.length - 1; i++) {
        const a = r.points[i];
        const b = r.points[i + 1];
        streetSegs.push({
          ax: a.x,
          az: a.z,
          bx: b.x,
          bz: b.z,
          clearHalfM,
          asphaltHalfM,
          minX: Math.min(a.x, b.x) - clearHalfM - 2,
          maxX: Math.max(a.x, b.x) + clearHalfM + 2,
          minZ: Math.min(a.z, b.z) - clearHalfM - 2,
          maxZ: Math.max(a.z, b.z) + clearHalfM + 2,
        });
      }
    }
  }

  const sanitized: GeoBuilding[] = [];

  for (const b of buildings) {
    if (isExcludedHeroFootprint(b) || b.outer.length < 3) continue;

    let bMinX = Infinity;
    let bMaxX = -Infinity;
    let bMinZ = Infinity;
    let bMaxZ = -Infinity;
    for (const p of b.outer) {
      if (p.x < bMinX) bMinX = p.x;
      if (p.x > bMaxX) bMaxX = p.x;
      if (p.z < bMinZ) bMinZ = p.z;
      if (p.z > bMaxZ) bMaxZ = p.z;
    }

    // 1. Check active railway track corridor clearance (prevents buildings sitting across train tracks)
    let blocksRail = false;
    for (const rs of railSegs) {
      if (bMaxX < rs.minX || bMinX > rs.maxX || bMaxZ < rs.minZ || bMinZ > rs.maxZ) continue;
      // Check if rail midpoint or endpoints sit inside building polygon
      const midX = (rs.ax + rs.bx) * 0.5;
      const midZ = (rs.az + rs.bz) * 0.5;
      if (
        pointInPolygon2D(rs.ax, rs.az, b.outer) ||
        pointInPolygon2D(rs.bx, rs.bz, b.outer) ||
        pointInPolygon2D(midX, midZ, b.outer)
      ) {
        blocksRail = true;
        break;
      }
      // Check if any building vertex/edge comes within 3.8m of rail centerline or crosses it
      for (let i = 0; i < b.outer.length; i++) {
        const p = b.outer[i];
        const q = b.outer[(i + 1) % b.outer.length];
        if (closestPointOnSegment(p.x, p.z, rs.ax, rs.az, rs.bx, rs.bz).distSq < 3.8 * 3.8) {
          blocksRail = true;
          break;
        }
        if (segmentsIntersect2D(p.x, p.z, q.x, q.z, rs.ax, rs.az, rs.bx, rs.bz)) {
          blocksRail = true;
          break;
        }
      }
      if (blocksRail) break;
    }
    if (blocksRail) continue;

    // 2. Check drivable roads & footpaths: drop road-covering artifacts and pull encroaching corners behind kerb
    let centroidInAsphalt = false;
    let asphaltHits = 0;
    const adjustedOuter: LocalPoint[] = b.outer.map((pt) => ({ x: pt.x, z: pt.z }));

    for (const ss of streetSegs) {
      if (bMaxX < ss.minX || bMinX > ss.maxX || bMaxZ < ss.minZ || bMinZ > ss.maxZ) continue;
      const cTest = closestPointOnSegment(b.centroid.x, b.centroid.z, ss.ax, ss.az, ss.bx, ss.bz);
      if (cTest.distSq < ss.asphaltHalfM * ss.asphaltHalfM) {
        centroidInAsphalt = true;
        break;
      }

      for (let i = 0; i < adjustedOuter.length; i++) {
        const p = adjustedOuter[i];
        const hit = closestPointOnSegment(p.x, p.z, ss.ax, ss.az, ss.bx, ss.bz);
        if (hit.distSq < ss.asphaltHalfM * ss.asphaltHalfM) {
          asphaltHits++;
        }
        const clearSq = ss.clearHalfM * ss.clearHalfM;
        if (hit.distSq < clearSq && hit.distSq > 1e-5) {
          const dist = Math.sqrt(hit.distSq);
          // Push protruding corner cleanly outward away from street centerline behind footpath
          const ux = (p.x - hit.x) / dist;
          const uz = (p.z - hit.z) / dist;
          // Only push if outward vector points roughly toward the building's centroid side
          const dotSide = ux * (b.centroid.x - hit.x) + uz * (b.centroid.z - hit.z);
          if (dotSide >= 0) {
            p.x = hit.x + ux * (ss.clearHalfM + 0.25);
            p.z = hit.z + uz * (ss.clearHalfM + 0.25);
          }
        }
      }
    }

    if (centroidInAsphalt || asphaltHits >= Math.ceil(b.outer.length * 0.55)) {
      continue;
    }

    sanitized.push({
      ...b,
      outer: adjustedOuter,
    });
  }

  return sanitized;
}

export function extractBuildingColliders(buildings: GeoBuilding[]): BuildingCollider[] {
  const colliders: BuildingCollider[] = [];
  for (const b of buildings) {
    if (b.minHeightM > 3.5 || isExcludedHeroFootprint(b) || b.outer.length < 3) continue;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of b.outer) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    if (Number.isFinite(minX)) {
      colliders.push({ minX, maxX, minZ, maxZ, heightM: b.heightM, outer: b.outer });
    }
  }
  return colliders;
}

function pointInSimpleRing(x: number, z: number, ring: LocalPoint[]): boolean {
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

function makeUvWallQuad(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  yBot: number,
  yTop: number,
  uPerM = 0.18,
  vPerM = 0.16,
): THREE.BufferGeometry {
  const len = Math.hypot(bx - ax, bz - az);
  const uMax = Math.max(0.5, len * uPerM);
  const vMax = Math.max(0.5, (yTop - yBot) * vPerM);
  const pos = new Float32Array([
    ax, yBot, az, ax, yTop, az, bx, yBot, bz,
    ax, yTop, az, bx, yTop, bz, bx, yBot, bz,
  ]);
  const uv = new Float32Array([
    0, 0, 0, vMax, uMax, 0,
    0, vMax, uMax, vMax, uMax, 0,
  ]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

function pushNonIdx(arr: THREE.BufferGeometry[], g: THREE.BufferGeometry): void {
  const nonIdx = g.index ? g.toNonIndexed() : g;
  if (nonIdx !== g) g.dispose();
  arr.push(nonIdx);
}

export function buildBuildingsGroup(
  buildings: GeoBuilding[],
  materials: BuildingMaterialLibrary,
  roads: GeoRoad[] = [],
  landusePlots: GeoPolygonFeature[] = [],
  parkPolygons: GeoPolygonFeature[] = [],
  waterPolygons: GeoPolygonFeature[] = [],
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'osm-buildings';

  const buckets: Record<ArchBucket, THREE.BufferGeometry[]> = {
    heritageStone: [],
    modernGlass: [],
    glassSkyscraper: [],
    commercialConcrete: [],
    warmPlaster: [],
    tallLandmark: [],
    slumChawl: [],
    artDecoCream: [],
    artDecoMint: [],
    terracottaBrick: [],
    coastalCoral: [],
  };
  const roofDetails: THREE.BufferGeometry[] = [];
  const facadeTrims: THREE.BufferGeometry[] = [];
  const plinths: THREE.BufferGeometry[] = [];
  const solarPanels: THREE.BufferGeometry[] = [];
  const waterTanks: THREE.BufferGeometry[] = [];
  const spires: THREE.BufferGeometry[] = [];
  const beacons: THREE.BufferGeometry[] = [];
  const societyWalls: THREE.BufferGeometry[] = [];
  const societyCoping: THREE.BufferGeometry[] = [];
  const parkingAprons: THREE.BufferGeometry[] = [];
  const parkingLines: THREE.BufferGeometry[] = [];
  const parkedCars: Array<{ x: number; z: number; yaw: number; color: number }> = [];
  const rccGeoms: THREE.BufferGeometry[] = [];
  const greenNetGeoms: THREE.BufferGeometry[] = [];
  const hoardingGeoms: THREE.BufferGeometry[] = [];
  const craneGeoms: THREE.BufferGeometry[] = [];
  const rebarGeoms: THREE.BufferGeometry[] = [];
  const sitePadGeoms: THREE.BufferGeometry[] = [];

  // Lightweight road/rail segment list so society compound walls & parking never spill onto asphalt carriageways or tracks
  const clearanceSegs: Array<{ ax: number; az: number; bx: number; bz: number; halfM: number }> = [];
  for (const r of roads) {
    const style = ROAD_STYLES[r.roadClass];
    if (!style || r.points.length < 2) continue;
    const halfM = r.roadClass === 'rail' ? 6.5 : style.widthM * 0.5 + 0.9;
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

  const hitsAnyCorridor = (x: number, z: number, extraPad = 0): boolean => {
    for (let i = 0; i < clearanceSegs.length; i++) {
      const s = clearanceSegs[i];
      const r = s.halfM + extraPad;
      if (
        x < Math.min(s.ax, s.bx) - r ||
        x > Math.max(s.ax, s.bx) + r ||
        z < Math.min(s.az, s.bz) - r ||
        z > Math.max(s.az, s.bz) + r
      ) {
        continue;
      }
      if (closestPointOnSegment(x, z, s.ax, s.az, s.bx, s.bz).distSq < r * r) {
        return true;
      }
    }
    return false;
  };

  const bTint = new THREE.Color();
  const CAR_PALETTE = [0xf8fafc, 0x94a3b8, 0x1e3a5f, 0xb91c1c, 0x0f172a, 0xd97706, 0x047857, 0xd6d3d1];

  for (const b of buildings) {
    if (isExcludedHeroFootprint(b)) {
      continue;
    }
    const outerPts = toVec2Ring(b.outer, false);
    if (outerPts.length < 3) continue;

    const shape = new THREE.Shape(outerPts);
    for (const hole of b.holes) {
      if (hole.length >= 3) {
        shape.holes.push(new THREE.Path(toVec2Ring(hole, true)));
      }
    }

    const gps = localToLatLon(b.centroid.x, b.centroid.z);
    const isSlumZone = isDharaviLatLon(gps.lat, gps.lon) && b.heightM < 22;
    const hHash = hashBuilding(b.centroid.x, b.centroid.z);
    const hHash2 = hashBuilding(b.centroid.z + 11, b.centroid.x - 7);
    const effectiveHeight = isSlumZone ? Math.min(11.5, Math.max(4.2, b.heightM * 0.72)) : b.heightM;
    const extrudeDepth = Math.max(2.5, effectiveHeight - b.minHeightM);

    // ~8% of mid-size non-slum buildings become authentic Mumbai under-construction RCC redevelopment towers
    const isUnderConstruction =
      !isSlumZone &&
      b.minHeightM <= 0.1 &&
      b.heightM >= 10 &&
      b.heightM <= 70 &&
      b.areaM2 >= 95 &&
      b.areaM2 <= 2800 &&
      b.outer.length >= 3 &&
      b.outer.length <= 16 &&
      hHash > 0.918 &&
      rccGeoms.length < 3200;

    if (isUnderConstruction) {
      // Dusty construction gravel pad
      const padGeo = new THREE.ShapeGeometry(shape, 1);
      padGeo.rotateX(-Math.PI / 2);
      padGeo.translate(0, 0.04, 0);
      pushNonIdx(sitePadGeoms, padGeo);

      // Exposed poured RCC concrete floor slabs every 3.2m
      const floorStep = 3.2;
      const numFloors = Math.max(3, Math.min(16, Math.round(b.heightM / floorStep)));
      const slabTopMax = numFloors * floorStep;
      for (let f = 1; f <= numFloors; f++) {
        const slabY = f * floorStep;
        const slab = new THREE.ExtrudeGeometry(shape, {
          depth: 0.34,
          bevelEnabled: false,
          curveSegments: 1,
        });
        slab.rotateX(-Math.PI / 2);
        slab.translate(0, slabY - 0.17, 0);
        pushNonIdx(rccGeoms, slab);
      }

      // Recessed inner concrete core block through lower floors (open top 2 floors show pure frame!)
      const coreH = Math.max(3.2, (numFloors - 2) * floorStep);
      const coreW = Math.max(3.5, Math.sqrt(b.areaM2) * 0.42);
      const core = new THREE.BoxGeometry(coreW, coreH, coreW * 0.85);
      core.translate(b.centroid.x, coreH * 0.5, b.centroid.z);
      pushNonIdx(rccGeoms, core);

      // Vertical perimeter RCC columns + green woven HDPE shade-netting wrap + blue hoarding fence
      const netTop = Math.max(floorStep * 2, (numFloors - 1) * floorStep);
      for (let i = 0; i < b.outer.length; i++) {
        const a = b.outer[i];
        const c = b.outer[(i + 1) % b.outer.length];
        const dx = c.x - a.x;
        const dz = c.z - a.z;
        const len = Math.hypot(dx, dz);
        if (len < 1.5) continue;

        // Corner vertical RCC column extending slightly above top slab
        const col = new THREE.BoxGeometry(0.46, slabTopMax + 0.65, 0.46);
        col.translate(a.x, (slabTopMax + 0.65) * 0.5, a.z);
        pushNonIdx(rccGeoms, col);

        // Rusted vertical rebar starter bars rising from the unfinished roof corner
        const rb = new THREE.CylinderGeometry(0.05, 0.05, 1.35, 5);
        rb.translate(a.x, slabTopMax + 1.15, a.z);
        pushNonIdx(rebarGeoms, rb);

        let nx = -dz / len;
        let nz = dx / len;
        const mx = (a.x + c.x) * 0.5;
        const mz = (a.z + c.z) * 0.5;
        if (nx * (mx - b.centroid.x) + nz * (mz - b.centroid.z) < 0) {
          nx = -nx;
          nz = -nz;
        }

        // Green woven HDPE safety shade-netting slightly proud of the concrete slab edges
        if (len >= 2.2) {
          greenNetGeoms.push(
            makeUvWallQuad(
              a.x + nx * 0.32,
              a.z + nz * 0.32,
              c.x + nx * 0.32,
              c.z + nz * 0.32,
              2.6,
              netTop,
              0.16,
              0.12,
            ),
          );
        }

        // Blue corrugated-tin construction hoarding around ground perimeter (road-cleared!)
        const hOff = 1.65;
        const hx1 = a.x + nx * hOff;
        const hz1 = a.z + nz * hOff;
        const hx2 = c.x + nx * hOff;
        const hz2 = c.z + nz * hOff;
        if (
          len >= 2.5 &&
          !hitsAnyCorridor((hx1 + hx2) * 0.5, (hz1 + hz2) * 0.5, 0.15) &&
          !hitsAnyCorridor(hx1, hz1, 0.1) &&
          !hitsAnyCorridor(hx2, hz2, 0.1)
        ) {
          hoardingGeoms.push(makeUvWallQuad(hx1, hz1, hx2, hz2, 0, 2.55, 0.22, 0.39));
        }
      }

      // Yellow lattice tower crane rising beside larger under-construction towers
      if (b.areaM2 >= 220 && craneGeoms.length < 70) {
        const craneH = slabTopMax + 9.5;
        const yaw = hHash2 * Math.PI * 2;
        const cx = b.centroid.x;
        const cz = b.centroid.z;
        const mast = new THREE.BoxGeometry(1.15, craneH, 1.15);
        mast.translate(cx, craneH * 0.5, cz);
        pushNonIdx(craneGeoms, mast);

        const cab = new THREE.BoxGeometry(1.85, 1.85, 2.1);
        cab.rotateY(yaw);
        cab.translate(cx, craneH - 1.0, cz);
        pushNonIdx(craneGeoms, cab);

        const jibLen = Math.min(26, 15 + slabTopMax * 0.18);
        const sdx = Math.sin(yaw);
        const sdz = Math.cos(yaw);
        const jib = new THREE.BoxGeometry(0.8, 0.92, jibLen);
        jib.rotateY(yaw);
        jib.translate(cx + sdx * (jibLen * 0.5 - 1), craneH + 0.5, cz + sdz * (jibLen * 0.5 - 1));
        pushNonIdx(craneGeoms, jib);

        const cjib = new THREE.BoxGeometry(0.92, 0.72, 7.0);
        cjib.rotateY(yaw);
        cjib.translate(cx - sdx * 4.0, craneH + 0.4, cz - sdz * 4.0);
        pushNonIdx(craneGeoms, cjib);
      }

      continue;
    }
    const geom = new THREE.ExtrudeGeometry(shape, {
      depth: extrudeDepth,
      bevelEnabled: true,
      bevelThickness: 0.28,
      bevelSize: 0.2,
      bevelSegments: 1,
      curveSegments: 2,
    });

    geom.rotateX(-Math.PI / 2);
    if (b.minHeightM > 0) {
      geom.translate(0, b.minHeightM, 0);
    }

    const nonIndexed = geom.index ? geom.toNonIndexed() : geom;
    if (nonIndexed !== geom) geom.dispose();
    nonIndexed.computeVertexNormals();
    normalizeFacadeUVs(nonIndexed);

    const bucket = pickBucket(b);
    // Subtle neutral concrete / warm-stone grey tinting matching the realistic modernist city palette
    if (bucket === 'glassSkyscraper' || bucket === 'modernGlass' || bucket === 'tallLandmark') {
      bTint.setHSL(0.58, 0.02 + hHash2 * 0.04, 0.82 + hHash2 * 0.16);
    } else if (bucket === 'slumChawl') {
      const chawlHues = [0.07, 0.56, 0.38, 0.02, 0.13];
      bTint.setHSL(chawlHues[Math.floor(hHash * chawlHues.length)], 0.24, 0.72 + hHash2 * 0.2);
    } else {
      const hueShift = (hHash - 0.5) * 0.06;
      bTint.setHSL(((0.08 + hueShift) % 1 + 1) % 1, 0.02 + hHash2 * 0.05, 0.82 + hHash * 0.16);
    }
    applyVertexTint(nonIndexed, bTint);
    buckets[bucket].push(nonIndexed);

    // Track real top height including architectural setback crown
    let crownTopY = b.minHeightM + extrudeDepth;

    // 3D architectural relief: ground plinth, chajja awning lip, balcony bands, roof parapet rim & cornice crown
    if (b.outer.length >= 3 && b.outer.length <= 16) {
      const topY = b.minHeightM + extrudeDepth;
      const pushEdgeStrip = (
        arr: THREE.BufferGeometry[],
        a: LocalPoint,
        c: LocalPoint,
        yCenter: number,
        h: number,
        thick: number,
        outOffset: number,
      ) => {
        const dx = c.x - a.x;
        const dz = c.z - a.z;
        const len = Math.hypot(dx, dz);
        if (len < 1.8) return;
        let nx = -dz / len;
        let nz = dx / len;
        const mx = (a.x + c.x) * 0.5;
        const mz = (a.z + c.z) * 0.5;
        if (nx * (mx - b.centroid.x) + nz * (mz - b.centroid.z) < 0) {
          nx = -nx;
          nz = -nz;
        }
        const yaw = Math.atan2(dx, dz);
        const strip = new THREE.BoxGeometry(thick, h, len + thick * 0.6);
        strip.rotateY(yaw);
        strip.translate(mx + nx * outOffset, yCenter, mz + nz * outOffset);
        const nonIdx = strip.index ? strip.toNonIndexed() : strip;
        if (nonIdx !== strip) strip.dispose();
        arr.push(nonIdx);
      };

      const wantParapet = facadeTrims.length < 6800;
      const wantPlinth = !isSlumZone && b.minHeightM <= 0.1 && plinths.length < 2600;
      const wantChajja = !isSlumZone && topY >= 8.2 && b.outer.length <= 14 && facadeTrims.length < 6200;
      const wantBalconyBands =
        !isSlumZone &&
        bucket !== 'glassSkyscraper' &&
        topY >= 13.5 &&
        b.outer.length <= 10 &&
        facadeTrims.length < 5200;

      for (let i = 0; i < b.outer.length; i++) {
        const a = b.outer[i];
        const c = b.outer[(i + 1) % b.outer.length];
        // Ground-floor dark stone plinth grounding the building onto the footpath
        if (wantPlinth) {
          pushEdgeStrip(plinths, a, c, 0.36, 0.72, 0.28, 0.18);
        }
        // Raised roof parapet wall + overhanging top cornice ledge (breaks flat box silhouette!)
        if (wantParapet) {
          const parapetH = isSlumZone ? 0.38 : Math.min(1.05, 0.6 + (hHash * 0.35));
          pushEdgeStrip(facadeTrims, a, c, topY + 0.12, 0.26, 0.62, 0.26);
          pushEdgeStrip(facadeTrims, a, c, topY + 0.25 + parapetH * 0.5, parapetH, 0.34, 0.08);
        }
        // Ground-floor cantilevered precast concrete portico overhang + thick round cylindrical columns
        if (wantChajja) {
          if (b.areaM2 >= 120) {
            pushEdgeStrip(facadeTrims, a, c, 4.3, 0.92, 1.65, 0.82);
            if (facadeTrims.length < 6600) {
              const colGeo = new THREE.CylinderGeometry(0.5, 0.54, 4.0, 12);
              const dx = c.x - a.x;
              const dz = c.z - a.z;
              const len = Math.hypot(dx, dz) || 1;
              let nx = -dz / len;
              let nz = dx / len;
              if (nx * (a.x - b.centroid.x) + nz * (a.z - b.centroid.z) < 0) {
                nx = -nx;
                nz = -nz;
              }
              colGeo.translate(a.x + nx * 1.15, 2.0, a.z + nz * 1.15);
              const colNonIdx = colGeo.index ? colGeo.toNonIndexed() : colGeo;
              if (colNonIdx !== colGeo) colGeo.dispose();
              facadeTrims.push(colNonIdx);
            }
          } else {
            pushEdgeStrip(facadeTrims, a, c, 3.85, 0.28, 0.85, 0.4);
          }
        }
        // Horizontal projecting precast concrete floor-slab ledges casting realistic architectural shadows
        if (wantBalconyBands) {
          const bandStep = 5.4;
          for (let by = 9.0; by < topY - 2.2; by += bandStep) {
            pushEdgeStrip(facadeTrims, a, c, by, 0.56, 1.05, 0.5);
          }
        }
      }
    }

    // Stepped upper setback shaft for tall high-rises (authentic Mumbai skyline silhouette)
    if (b.heightM >= 36 && b.areaM2 >= 260 && buckets.glassSkyscraper.length < 400) {
      const footprintSpan = Math.sqrt(b.areaM2);
      const upperW = Math.min(24, Math.max(9, footprintSpan * 0.54));
      const upperD = Math.min(22, Math.max(8, footprintSpan * 0.44));
      const upperH = Math.min(26, b.heightM * 0.28);
      const upperRaw = new THREE.BoxGeometry(upperW, upperH, upperD);
      upperRaw.translate(b.centroid.x, b.heightM + upperH * 0.5, b.centroid.z);
      const upperNonIdx = upperRaw.index ? upperRaw.toNonIndexed() : upperRaw;
      if (upperNonIdx !== upperRaw) upperRaw.dispose();
      upperNonIdx.computeVertexNormals();
      normalizeFacadeUVs(upperNonIdx);
      applyVertexTint(upperNonIdx, bTint);
      buckets[b.heightM >= 46 ? 'glassSkyscraper' : bucket].push(upperNonIdx);
      crownTopY = b.heightM + upperH;

      // Subtle architectural crown cap rim atop setback tower
      if (facadeTrims.length < 4500) {
        const crownRaw = new THREE.BoxGeometry(upperW + 0.9, 0.55, upperD + 0.9);
        crownRaw.translate(b.centroid.x, crownTopY + 0.27, b.centroid.z);
        const crownNonIdx = crownRaw.index ? crownRaw.toNonIndexed() : crownRaw;
        if (crownNonIdx !== crownRaw) crownRaw.dispose();
        facadeTrims.push(crownNonIdx);
      }
    }

    // Authentic Mumbai Housing Society compound walls + corner pillars + parking bays & parked cars
    if (
      !isSlumZone &&
      b.heightM >= 5 &&
      b.areaM2 >= 55 &&
      b.areaM2 <= 4200 &&
      societyWalls.length < 4200 &&
      b.outer.length >= 3 &&
      b.outer.length <= 16
    ) {
      const offsetCandidates = [2.8, 2.15, 1.4];
      const placedEdges: Array<{
        ax: number;
        az: number;
        bx: number;
        bz: number;
        nx: number;
        nz: number;
        len: number;
        offset: number;
      }> = [];
      for (let i = 0; i < b.outer.length; i++) {
        const a = b.outer[i];
        const c = b.outer[(i + 1) % b.outer.length];
        const dx = c.x - a.x;
        const dz = c.z - a.z;
        const len = Math.hypot(dx, dz);
        if (len < 6.0) continue;
        // Outward normal away from building centroid
        let nx = -dz / len;
        let nz = dx / len;
        const midX = (a.x + c.x) * 0.5;
        const midZ = (a.z + c.z) * 0.5;
        if (nx * (midX - b.centroid.x) + nz * (midZ - b.centroid.z) < 0) {
          nx = -nx;
          nz = -nz;
        }
        // Pick the widest compound setback that stays completely clear of roads, footpaths, and rail corridors
        for (const cand of offsetCandidates) {
          const ox1 = a.x + nx * cand;
          const oz1 = a.z + nz * cand;
          const ox2 = c.x + nx * cand;
          const oz2 = c.z + nz * cand;
          const omx = (ox1 + ox2) * 0.5;
          const omz = (oz1 + oz2) * 0.5;
          if (!hitsAnyCorridor(omx, omz, 0.1) && !hitsAnyCorridor(ox1, oz1, 0.1) && !hitsAnyCorridor(ox2, oz2, 0.1)) {
            placedEdges.push({ ax: ox1, az: oz1, bx: ox2, bz: oz2, nx, nz, len, offset: cand });
            break;
          }
        }
      }

      if (placedEdges.length > 0) {
        // Leave an authentic open compound gate on the longest edge
        let gateIdx = 0;
        for (let e = 1; e < placedEdges.length; e++) {
          if (placedEdges[e].len > placedEdges[gateIdx].len) gateIdx = e;
        }

        for (let e = 0; e < placedEdges.length; e++) {
          const edge = placedEdges[e];
          const yaw = Math.atan2(edge.bx - edge.ax, edge.bz - edge.az);
          const midX = (edge.ax + edge.bx) * 0.5;
          const midZ = (edge.az + edge.bz) * 0.5;

          // Paved concrete society parking apron inside compound boundary
          if (parkingAprons.length < 1800) {
            const apron = new THREE.BoxGeometry(edge.offset + 0.2, 0.06, edge.len);
            apron.rotateY(yaw);
            apron.translate(
              midX - edge.nx * (edge.offset * 0.5),
              0.03,
              midZ - edge.nz * (edge.offset * 0.5),
            );
            const apNonIdx = apron.index ? apron.toNonIndexed() : apron;
            if (apNonIdx !== apron) apron.dispose();
            parkingAprons.push(apNonIdx);
          }

          if (e === gateIdx && edge.len >= 9.0) {
            // Two flanking wall sections leaving a wide 4.2m society gate opening
            const sideLen = (edge.len - 4.2) * 0.5;
            const ux = (edge.bx - edge.ax) / edge.len;
            const uz = (edge.bz - edge.az) / edge.len;
            for (const end of [-1, 1]) {
              const cx = midX + ux * end * (2.1 + sideLen * 0.5);
              const cz = midZ + uz * end * (2.1 + sideLen * 0.5);
              const segWall = new THREE.BoxGeometry(0.28, 1.48, sideLen);
              segWall.rotateY(yaw);
              segWall.translate(cx, 0.74, cz);
              const swN = segWall.index ? segWall.toNonIndexed() : segWall;
              if (swN !== segWall) segWall.dispose();
              societyWalls.push(swN);

              const cap = new THREE.BoxGeometry(0.38, 0.14, sideLen + 0.1);
              cap.rotateY(yaw);
              cap.translate(cx, 1.54, cz);
              const cpN = cap.index ? cap.toNonIndexed() : cap;
              if (cpN !== cap) cap.dispose();
              societyCoping.push(cpN);

              // Gate pillar
              const px = midX + ux * end * 2.18;
              const pz = midZ + uz * end * 2.18;
              const pillar = new THREE.BoxGeometry(0.58, 1.92, 0.58);
              pillar.translate(px, 0.96, pz);
              const plN = pillar.index ? pillar.toNonIndexed() : pillar;
              if (plN !== pillar) pillar.dispose();
              societyCoping.push(plN);
            }
          } else {
            const wall = new THREE.BoxGeometry(0.26, 1.48, edge.len);
            wall.rotateY(yaw);
            wall.translate(midX, 0.74, midZ);
            const wN = wall.index ? wall.toNonIndexed() : wall;
            if (wN !== wall) wall.dispose();
            societyWalls.push(wN);

            const cap = new THREE.BoxGeometry(0.36, 0.12, edge.len + 0.08);
            cap.rotateY(yaw);
            cap.translate(midX, 1.53, midZ);
            const cN = cap.index ? cap.toNonIndexed() : cap;
            if (cN !== cap) cap.dispose();
            societyCoping.push(cN);
          }

          // White parking bay stall markings + occasional parked resident cars parallel to boundary
          if (edge.offset >= 2.1 && edge.len >= 8.5 && parkingLines.length < 1800) {
            const ux = (edge.bx - edge.ax) / edge.len;
            const uz = (edge.bz - edge.az) / edge.len;
            const baySpacing = 4.6;
            const bayCount = Math.min(3, Math.floor((edge.len - 1.8) / baySpacing));
            const stallDepth = Math.min(2.1, Math.max(1.4, edge.offset - 0.35));
            const stallCenterIn = edge.offset * 0.5;
            for (let k = 0; k < bayCount; k++) {
              const offset = -((bayCount - 1) * 0.5 - k) * baySpacing;
              const bx = midX - edge.nx * stallCenterIn + ux * offset;
              const bz = midZ - edge.nz * stallCenterIn + uz * offset;
              const line = new THREE.BoxGeometry(stallDepth, 0.04, 0.1);
              line.rotateY(yaw);
              line.translate(bx, 0.075, bz);
              const lN = line.index ? line.toNonIndexed() : line;
              if (lN !== line) line.dispose();
              parkingLines.push(lN);

              if (
                e !== gateIdx &&
                parkedCars.length < 520 &&
                hashBuilding(bx, bz) < 0.65
              ) {
                parkedCars.push({
                  x: bx,
                  z: bz,
                  yaw,
                  color: CAR_PALETTE[Math.floor(hashBuilding(bz, bx) * CAR_PALETTE.length)],
                });
              }
            }
          }
        }
      }
    }

    // Authentic Mumbai rooftop elevator/stair bulkhead + HVAC penthouses
    if (b.areaM2 >= 160 && crownTopY >= 8.5 && roofDetails.length < 420) {
      const boxW = Math.min(7.5, Math.max(2.6, Math.sqrt(b.areaM2) * 0.24));
      const boxH = crownTopY > 30 ? 3.4 : 2.1;
      const boxRaw = new THREE.BoxGeometry(boxW, boxH, boxW * 0.8);
      boxRaw.translate(b.centroid.x, crownTopY + boxH * 0.5 + 0.15, b.centroid.z);
      const boxNonIdx = boxRaw.index ? boxRaw.toNonIndexed() : boxRaw;
      if (boxNonIdx !== boxRaw) boxRaw.dispose();
      roofDetails.push(boxNonIdx);
    }

    // Angled glossy dark-blue rooftop solar panel arrays on mid-rise & commercial terraces
    if (!isSlumZone && crownTopY >= 10 && b.areaM2 >= 210 && solarPanels.length < 220 && hHash > 0.42) {
      const panel = new THREE.BoxGeometry(3.4, 0.14, 1.9);
      panel.rotateX(0.32);
      panel.translate(
        b.centroid.x - Math.cos(b.centroid.x * 0.2) * 2.2,
        crownTopY + 0.95,
        b.centroid.z + Math.sin(b.centroid.z * 0.2) * 2.2,
      );
      const pNonIdx = panel.index ? panel.toNonIndexed() : panel;
      if (pNonIdx !== panel) panel.dispose();
      solarPanels.push(pNonIdx);
    }

    // Iconic blue rooftop water storage tank on residential mid-rises
    if (crownTopY >= 7.5 && crownTopY <= 34 && b.areaM2 >= 100 && waterTanks.length < 260) {
      const tankRaw = new THREE.CylinderGeometry(0.95, 0.95, 1.8, 8);
      tankRaw.translate(
        b.centroid.x + Math.sin(b.centroid.x * 0.3) * 1.9,
        crownTopY + 1.1,
        b.centroid.z + Math.cos(b.centroid.z * 0.3) * 1.9,
      );
      const tankNonIdx = tankRaw.index ? tankRaw.toNonIndexed() : tankRaw;
      if (tankNonIdx !== tankRaw) tankRaw.dispose();
      waterTanks.push(tankNonIdx);
    }

    // Rooftop antenna spires & glowing red aviation beacons on tall towers
    if (crownTopY >= 48 && spires.length < 90) {
      const spireH = crownTopY >= 68 ? 13 : 8.5;
      const spireRaw = new THREE.CylinderGeometry(0.09, 0.34, spireH, 6);
      spireRaw.translate(b.centroid.x, crownTopY + spireH * 0.5 + 2.4, b.centroid.z);
      const spireNonIdx = spireRaw.index ? spireRaw.toNonIndexed() : spireRaw;
      if (spireNonIdx !== spireRaw) spireRaw.dispose();
      spires.push(spireNonIdx);

      if (crownTopY >= 58 && beacons.length < 75) {
        const beaconRaw = new THREE.SphereGeometry(0.55, 6, 6);
        beaconRaw.translate(b.centroid.x, crownTopY + spireH + 2.6, b.centroid.z);
        const beaconNonIdx = beaconRaw.index ? beaconRaw.toNonIndexed() : beaconRaw;
        if (beaconNonIdx !== beaconRaw) beaconRaw.dispose();
        beacons.push(beaconNonIdx);
      }
    }
  }

  // Dense vacant-gap infill pass: place compact walled plots / mini blue-hoarded construction yards
  // beside smaller streets so bare unmapped gaps between city blocks feel enclosed & real like Mumbai.
  const bBoxes = buildings.map((b) => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of b.outer) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    return { minX, maxX, minZ, maxZ };
  });
  const blockedPolys = [...landusePlots, ...parkPolygons, ...waterPolygons];
  const polyBoxes = blockedPolys.map((poly) => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of poly.outer) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    return { outer: poly.outer, minX, maxX, minZ, maxZ };
  });
  const placedInfill: Array<{ x: number; z: number; r: number }> = [];
  let infillCount = 0;

  for (let rIdx = 0; rIdx < roads.length && infillCount < 28; rIdx++) {
    const r = roads[rIdx];
    if (
      r.isBridge ||
      (r.roadClass !== 'minor' &&
        r.roadClass !== 'tertiary' &&
        r.roadClass !== 'secondary' &&
        r.roadClass !== 'service')
    ) {
      continue;
    }
    const style = ROAD_STYLES[r.roadClass] ?? ROAD_STYLES.minor;
    for (let i = 0; i < r.points.length - 1 && infillCount < 28; i++) {
      const a = r.points[i];
      const b = r.points[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      if (segLen < 18) continue;
      const dx = (b.x - a.x) / segLen;
      const dz = (b.z - a.z) / segLen;
      const nx = -dz;
      const nz = dx;
      const mx = (a.x + b.x) * 0.5;
      const mz = (a.z + b.z) * 0.5;
      const seed = hashBuilding(mx, mz);
      const side = seed > 0.5 ? 1 : -1;
      const halfPlotW = 5.5 + hashBuilding(mz, mx) * 3.2; // 11m..17.4m compact city lot
      const halfPlotD = 5.0 + hashBuilding(mx + 19, mz - 13) * 3.0;
      const distOut = style.widthM * 0.5 + 2.4 + halfPlotD;
      const cx = mx + nx * side * distOut;
      const cz = mz + nz * side * distOut;
      const gps = localToLatLon(cx, cz);
      if (isDharaviLatLon(gps.lat, gps.lon)) continue;
      const plotRadius = Math.hypot(halfPlotW, halfPlotD);
      if (hitsAnyCorridor(cx, cz, plotRadius * 0.72)) continue;

      let overlaps = false;
      for (const bb of bBoxes) {
        if (cx + plotRadius > bb.minX && cx - plotRadius < bb.maxX && cz + plotRadius > bb.minZ && cz - plotRadius < bb.maxZ) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;
      for (const pb of polyBoxes) {
        if (cx + plotRadius > pb.minX && cx - plotRadius < pb.maxX && cz + plotRadius > pb.minZ && cz - plotRadius < pb.maxZ) {
          if (pointInSimpleRing(cx, cz, pb.outer)) {
            overlaps = true;
            break;
          }
        }
      }
      if (overlaps) continue;
      for (const prev of placedInfill) {
        if (Math.hypot(cx - prev.x, cz - prev.z) < plotRadius + prev.r + 2.5) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;

      const yaw = Math.atan2(dx, dz);
      const cY = Math.cos(yaw);
      const sY = Math.sin(yaw);
      const corners: LocalPoint[] = [
        { x: cx + (-halfPlotW * cY + -halfPlotD * sY), z: cz + (halfPlotW * sY + -halfPlotD * cY) },
        { x: cx + (halfPlotW * cY + -halfPlotD * sY), z: cz + (-halfPlotW * sY + -halfPlotD * cY) },
        { x: cx + (halfPlotW * cY + halfPlotD * sY), z: cz + (-halfPlotW * sY + halfPlotD * cY) },
        { x: cx + (-halfPlotW * cY + halfPlotD * sY), z: cz + (halfPlotW * sY + halfPlotD * cY) },
      ];
      // Verify no corner clips into a road
      if (corners.some((pt) => hitsAnyCorridor(pt.x, pt.z, 0.2))) continue;

      const isMiniConstruction = hashBuilding(cx + 3, cz + 7) > 0.45;
      const pad = new THREE.BoxGeometry(halfPlotW * 2, 0.05, halfPlotD * 2);
      pad.rotateY(yaw);
      pad.translate(cx, 0.03, cz);
      pushNonIdx(isMiniConstruction ? sitePadGeoms : parkingAprons, pad);

      for (let e = 0; e < 4; e++) {
        const p0 = corners[e];
        const p1 = corners[(e + 1) % 4];
        const elen = Math.hypot(p1.x - p0.x, p1.z - p0.z);
        const eyaw = Math.atan2(p1.x - p0.x, p1.z - p0.z);
        const emx = (p0.x + p1.x) * 0.5;
        const emz = (p0.z + p1.z) * 0.5;
        if (isMiniConstruction) {
          hoardingGeoms.push(makeUvWallQuad(p0.x, p0.z, p1.x, p1.z, 0, 2.35, 0.22, 0.42));
        } else {
          const w = new THREE.BoxGeometry(0.28, 1.85, elen);
          w.rotateY(eyaw);
          w.translate(emx, 0.925, emz);
          pushNonIdx(societyWalls, w);
          const cap = new THREE.BoxGeometry(0.38, 0.14, elen + 0.08);
          cap.rotateY(eyaw);
          cap.translate(emx, 1.9, emz);
          pushNonIdx(societyCoping, cap);
        }
      }
      if (isMiniConstruction) {
        // Starter RCC stub columns inside the mini hoarded redevelopment site
        for (const [ox, oz] of [
          [-2.2, -1.8],
          [2.2, -1.8],
          [-2.2, 1.8],
          [2.2, 1.8],
        ]) {
          const stub = new THREE.BoxGeometry(0.42, 4.6, 0.42);
          stub.translate(cx + ox * cY + oz * sY, 2.3, cz - ox * sY + oz * cY);
          pushNonIdx(rccGeoms, stub);
        }
      }

      placedInfill.push({ x: cx, z: cz, r: plotRadius });
      infillCount++;
    }
  }

  (Object.keys(buckets) as ArchBucket[]).forEach((bucketKey) => {
    const list = buckets[bucketKey];
    if (list.length === 0) return;

    const merged = mergeGeometries(list, false);
    for (const g of list) g.dispose();
    if (!merged) return;

    merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, materials.materials[bucketKey]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = `buildings-${bucketKey}`;
    group.add(mesh);
  });

  const appendMerged = (
    list: THREE.BufferGeometry[],
    mat: THREE.Material,
    name: string,
    castShadow: boolean,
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

  appendMerged(roofDetails, materials.roofMaterial, 'buildings-rooftop-details', true);
  appendMerged(facadeTrims, materials.facadeTrimMaterial, 'buildings-facade-trims', false);
  appendMerged(plinths, materials.plinthMaterial, 'buildings-ground-plinths', false);
  appendMerged(solarPanels, materials.solarPanelMaterial, 'buildings-solar-panels', false);
  appendMerged(waterTanks, materials.waterTankMaterial, 'buildings-water-tanks', false);
  appendMerged(spires, materials.spireMaterial, 'buildings-spires', false);
  appendMerged(beacons, materials.beaconMaterial, 'buildings-aviation-beacons', false);
  appendMerged(societyWalls, materials.societyWallMaterial, 'society-compound-walls', true);
  appendMerged(societyCoping, materials.societyCopingMaterial, 'society-pillars-coping', true);
  appendMerged(parkingAprons, materials.parkingAsphaltMaterial, 'society-parking-aprons', false);
  appendMerged(parkingLines, materials.parkingLineMaterial, 'society-parking-lines', false);
  appendMerged(sitePadGeoms, materials.sitePadMat, 'construction-site-pads', false);
  appendMerged(rccGeoms, materials.rccConcreteMat, 'construction-rcc-frames', true);
  appendMerged(greenNetGeoms, materials.greenNetMat, 'construction-green-netting', false);
  appendMerged(hoardingGeoms, materials.blueHoardingMat, 'construction-blue-hoardings', true);
  appendMerged(craneGeoms, materials.craneYellowMat, 'construction-tower-cranes', true);
  appendMerged(rebarGeoms, materials.rebarMat, 'construction-rebar-bars', false);

  if (parkedCars.length > 0) {
    const bodies = new THREE.InstancedMesh(
      materials.parkedCarGeo,
      materials.parkedCarBodyMat,
      parkedCars.length,
    );
    const glasses = new THREE.InstancedMesh(
      materials.parkedCarGlassGeo,
      materials.parkedCarGlassMat,
      parkedCars.length,
    );
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    parkedCars.forEach((c, idx) => {
      dummy.position.set(c.x, 0.06, c.z);
      dummy.rotation.set(0, c.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bodies.setMatrixAt(idx, dummy.matrix);
      glasses.setMatrixAt(idx, dummy.matrix);
      col.setHex(c.color);
      bodies.setColorAt(idx, col);
    });
    bodies.instanceMatrix.needsUpdate = true;
    glasses.instanceMatrix.needsUpdate = true;
    if (bodies.instanceColor) bodies.instanceColor.needsUpdate = true;
    bodies.computeBoundingSphere();
    glasses.computeBoundingSphere();
    bodies.name = 'society-parked-cars';
    glasses.name = 'society-parked-cars-glass';
    group.add(bodies, glasses);
  }

  return group;
}
