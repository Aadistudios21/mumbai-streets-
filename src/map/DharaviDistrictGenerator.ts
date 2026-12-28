import * as THREE from 'three';
import type { BuildingCollider } from './BuildingGenerator';
import { latLonToLocal } from './CoordinateSystem';
import {
  DHARAVI_ANCHOR,
  evaluateGundaState,
  type GundaState,
} from './dharaviLogic';

export interface DharaviDistrictHandle {
  group: THREE.Group;
  restrictedColliders: BuildingCollider[];
  update(
    dt: number,
    playerX: number,
    playerZ: number,
    playerSpeedMs: number,
    onGundaEvent?: (message: string, shouldShake: boolean) => void,
    playerY?: number,
  ): void;
  setNightMode(emissiveIntensity: number): void;
  dispose(): void;
}

interface ResidentActor {
  group: THREE.Group;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  mode: 'stroll' | 'stand';
  minX: number;
  maxX: number;
  laneZ: number;
  x: number;
  z: number;
  dir: 1 | -1;
  speedMs: number;
  phase: number;
  yaw: number;
}

interface GundaActor {
  group: THREE.Group;
  torso: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  homeX: number;
  homeZ: number;
  x: number;
  z: number;
  yaw: number;
  state: GundaState;
  phase: number;
  knockTimer: number;
  bumpCooldown: number;
  alertCooldown: number;
}

function makeCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return tex;
}

function makeSignboardTex(
  title: string,
  subtitle: string,
  bgHex: string,
  borderHex: string,
  textHex: string,
): THREE.CanvasTexture {
  return makeCanvasTex(512, 128, (ctx, w, h) => {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = borderHex;
    ctx.lineWidth = 10;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = textHex;
    ctx.font = 'bold 40px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, w * 0.5, h * 0.4);
    ctx.font = 'bold 22px system-ui, -apple-system, sans-serif';
    ctx.globalAlpha = 0.92;
    ctx.fillText(subtitle, w * 0.5, h * 0.74);
  });
}

function buildHumanFigure(opts: {
  shirtHex: number;
  bottomHex: number;
  skinHex: number;
  headwrapHex?: number;
  carryProp?: 'pot' | 'basket' | 'bundle' | 'none';
  isGunda?: boolean;
}): {
  group: THREE.Group;
  torso: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
} {
  const group = new THREE.Group();
  const scale = opts.isGunda ? 1.07 : 0.95;
  group.scale.set(scale, scale, scale);

  const shirtMat = new THREE.MeshStandardMaterial({ color: opts.shirtHex, roughness: 0.78 });
  const bottomMat = new THREE.MeshStandardMaterial({ color: opts.bottomHex, roughness: 0.85 });
  const skinMat = new THREE.MeshStandardMaterial({ color: opts.skinHex, roughness: 0.6 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.85 });

  const torso = new THREE.Group();
  torso.position.set(0, 0.84, 0);

  const chestW = opts.isGunda ? 0.46 : 0.36;
  const chest = new THREE.Mesh(
    new THREE.BoxGeometry(chestW, 0.52, opts.isGunda ? 0.28 : 0.22),
    shirtMat,
  );
  chest.position.y = 0.26;
  chest.castShadow = true;
  torso.add(chest);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 10, 8), skinMat);
  head.position.set(0, 0.68, 0);
  head.castShadow = true;
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.142, 9, 7, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat,
  );
  hair.position.set(0, 0.7, -0.01);
  torso.add(head, hair);

  if (opts.isGunda) {
    // Dark sunglasses + gold chain + red bandana/scarf for clear visual read
    const shades = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.055, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.15, metalness: 0.8 }),
    );
    shades.position.set(0, 0.69, 0.125);
    const bandana = new THREE.Mesh(
      new THREE.CylinderGeometry(0.145, 0.142, 0.065, 10),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.7 }),
    );
    bandana.position.set(0, 0.75, 0);
    const chain = new THREE.Mesh(
      new THREE.TorusGeometry(0.1, 0.014, 6, 12),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.2, metalness: 0.92 }),
    );
    chain.rotation.x = Math.PI / 2.2;
    chain.position.set(0, 0.45, 0.1);
    torso.add(shades, bandana, chain);
  } else if (opts.headwrapHex !== undefined) {
    const wrap = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.032, 6, 12),
      new THREE.MeshStandardMaterial({ color: opts.headwrapHex, roughness: 0.78 }),
    );
    wrap.rotation.x = Math.PI / 2;
    wrap.position.set(0, 0.8, 0);
    torso.add(wrap);
  }

  if (opts.carryProp === 'pot') {
    const pot = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.68 }),
    );
    pot.scale.set(1, 0.82, 1);
    pot.position.set(0, 0.96, 0);
    torso.add(pot);
  } else if (opts.carryProp === 'basket') {
    const basket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.15, 0.15, 10),
      new THREE.MeshStandardMaterial({ color: 0xca8a04, roughness: 0.88 }),
    );
    basket.position.set(0, 0.9, 0);
    torso.add(basket);
  } else if (opts.carryProp === 'bundle') {
    const bundle = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.22, 0.24),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.85 }),
    );
    bundle.position.set(0.26, 0.26, 0.08);
    torso.add(bundle);
  }

  const armOffset = opts.isGunda ? 0.28 : 0.23;
  const buildArm = (side: -1 | 1) => {
    const piv = new THREE.Group();
    piv.position.set(side * armOffset, 0.48, 0);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.048, 0.24, 7), shirtMat);
    sleeve.position.y = -0.11;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.038, 0.26, 7), skinMat);
    arm.position.y = -0.34;
    piv.add(sleeve, arm);
    return piv;
  };
  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);
  torso.add(leftArm, rightArm);

  const buildLeg = (side: -1 | 1) => {
    const piv = new THREE.Group();
    piv.position.set(side * 0.1, 0.84, 0);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.058, 0.78, 7), bottomMat);
    leg.position.y = -0.39;
    piv.add(leg);
    return piv;
  };
  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  group.add(torso, leftLeg, rightLeg);
  return { group, torso, leftLeg, rightLeg, leftArm, rightArm };
}

/**
 * Builds the living, detailed real-GPS Dharavi district (`19.0444°N, 72.8582°E`):
 * - Low-rise corrugated tin/asbestos & blue tarpaulin chawls with clotheslines and rooftop water drums
 * - Bhangar Wala (scrap recycling depot with cardboard bales, iron scrap, drums, weighing scale)
 * - Fish Bazaar / Machhi Market (blue tarp stalls, galvanized trays packed with shimmering iced fish)
 * - Shree Ganesh Kirana Store (grain sacks, colorful display shelves, hanging sachets, LPG cylinders)
 * - Kumbharwada Pottery Yard (drying clay matkas + domed brick kiln)
 * - Chai Tapri, Vada Pav Thela, Leather & Tailor Shop, Public Water Tap (Nal), Sulabh Toilet Block
 * - Overhead sagging utility wires, everyday local residents, and reactive street gundas
 */
export function buildDharaviDistrict(): DharaviDistrictHandle {
  const origin = latLonToLocal(DHARAVI_ANCHOR.lat, DHARAVI_ANCHOR.lon);
  const group = new THREE.Group();
  group.name = 'dharavi-real-district';
  group.position.set(origin.x, 0, origin.z);

  const restrictedColliders: BuildingCollider[] = [];
  const disposableTextures: THREE.CanvasTexture[] = [];
  const disposableMaterials: THREE.Material[] = [];
  const regTex = (t: THREE.CanvasTexture) => {
    disposableTextures.push(t);
    return t;
  };
  const regMat = <T extends THREE.Material>(m: T): T => {
    disposableMaterials.push(m);
    return m;
  };

  const addWorldBoxCollider = (lx: number, lz: number, w: number, d: number, h: number) => {
    restrictedColliders.push({
      minX: origin.x + lx - w * 0.5,
      maxX: origin.x + lx + w * 0.5,
      minZ: origin.z + lz - d * 0.5,
      maxZ: origin.z + lz + d * 0.5,
      heightM: h,
    });
  };

  // --- Shared Procedural Textures ---
  const tinRoofTex = regTex(
    makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#7b8794';
      ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 12) {
        ctx.fillStyle = x % 24 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(15,23,42,0.26)';
        ctx.fillRect(x, 0, 5, h);
      }
      // Subtle weathered rust patches
      for (let i = 0; i < 45; i++) {
        ctx.fillStyle = 'rgba(146, 64, 14, 0.25)';
        ctx.fillRect((i * 73) % w, (i * 119) % h, 26 + (i % 20), 10 + (i % 14));
      }
    }, 2, 2),
  );

  const brickTex = regTex(
    makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#9c563a';
      ctx.fillRect(0, 0, w, h);
      for (let r = 0; r < 16; r++) {
        const y = r * 16;
        const off = (r % 2) * 16;
        ctx.fillStyle = 'rgba(40,25,18,0.32)';
        ctx.fillRect(0, y, w, 2);
        for (let x = -off; x < w; x += 32) {
          ctx.fillStyle = (r + x) % 64 === 0 ? 'rgba(255,228,196,0.1)' : 'rgba(0,0,0,0.08)';
          ctx.fillRect(x + 2, y + 2, 28, 12);
        }
      }
    }, 2, 2),
  );

  // Authentic weathered Dharavi chawl facade texture (faded plaster, small barred windows, shuttered loft)
  const chawlWallTex = regTex(
    makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#d9c5a9';
      ctx.fillRect(0, 0, w, h);
      // Horizontal floor slab line & damp lower stain band
      ctx.fillStyle = 'rgba(70, 52, 36, 0.22)';
      ctx.fillRect(0, h - 54, w, 54);
      ctx.fillStyle = 'rgba(60, 48, 36, 0.26)';
      ctx.fillRect(0, 120, w, 8);
      // Subtle weathered peel patches
      for (let i = 0; i < 38; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(130, 82, 52, 0.14)' : 'rgba(255, 250, 240, 0.18)';
        ctx.fillRect((i * 67) % w, (i * 89) % h, 24 + (i % 16), 12 + (i % 14));
      }
      // Two floors of small grilled windows & wooden shutters
      for (let row = 0; row < 2; row++) {
        const wy = row === 0 ? 44 : 158;
        for (let col = 0; col < 3; col++) {
          const wx = 26 + col * 78;
          ctx.fillStyle = '#292524';
          ctx.fillRect(wx, wy, 40, 42);
          // Blue/teal wooden shutter flanks
          ctx.fillStyle = row === 0 ? '#0369a1' : '#78350f';
          ctx.fillRect(wx - 8, wy, 8, 42);
          ctx.fillRect(wx + 40, wy, 8, 42);
          // Iron window grille bars
          ctx.fillStyle = '#94a3b8';
          ctx.fillRect(wx + 12, wy, 2, 42);
          ctx.fillRect(wx + 26, wy, 2, 42);
          ctx.fillRect(wx, wy + 20, 40, 2);
          // Stone sill ledge
          ctx.fillStyle = '#57534e';
          ctx.fillRect(wx - 10, wy + 42, 60, 6);
        }
      }
    }, 1, 1),
  );

  const fishTrayTex = regTex(
    makeCanvasTex(256, 128, (ctx, w, h) => {
      // Crushed ice bed + rows of shimmering silver fish
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(0, 0, w, h);
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 6; c++) {
          const fx = 22 + c * 40;
          const fy = 22 + r * 38;
          ctx.fillStyle = (r + c) % 2 === 0 ? '#64748b' : '#94a3b8';
          ctx.beginPath();
          ctx.ellipse(fx, fy, 16, 6, -0.25, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#e2e8f0';
          ctx.beginPath();
          ctx.ellipse(fx - 2, fy - 1.5, 11, 2.5, -0.25, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }),
  );

  const kiranaShelfTex = regTex(
    makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#451a03';
      ctx.fillRect(0, 0, w, h);
      const colors = ['#ef4444', '#facc15', '#22c55e', '#3b82f6', '#f97316', '#e879f9', '#fef08a'];
      for (let r = 0; r < 6; r++) {
        const y = r * 42;
        ctx.fillStyle = '#78350f';
        ctx.fillRect(0, y + 36, w, 6);
        for (let c = 0; c < 10; c++) {
          ctx.fillStyle = colors[(r * 7 + c * 3) % colors.length];
          ctx.fillRect(4 + c * 25, y + 6, 20, 29);
          ctx.fillStyle = 'rgba(255,255,255,0.45)';
          ctx.fillRect(7 + c * 25, y + 10, 14, 6);
        }
      }
    }),
  );

  const laneConcreteTex = regTex(
    makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#6f6c66';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 600; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(20,20,20,0.09)';
        ctx.fillRect((i * 89) % w, (i * 53) % h, 8, 5);
      }
      ctx.fillStyle = 'rgba(45,42,38,0.28)';
      ctx.fillRect(0, 0, w, 12);
      ctx.fillRect(0, h - 12, w, 12);
    }, 10, 1),
  );

  // Iconic Dharavi/Kumbharwada peeled cobalt-blue plaster wall texture
  const cobaltWallTex = regTex(
    makeCanvasTex(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#0e5da8';
      ctx.fillRect(0, 0, w, h);
      // Soft tonal plaster mottling (large subtle patches)
      for (let i = 0; i < 40; i++) {
        const x = (i * 61 + 13) % w;
        const y = (i * 83 + 29) % h;
        const sz = 28 + (i % 34);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(6, 54, 108, 0.22)' : 'rgba(26, 118, 198, 0.18)';
        ctx.fillRect(x - sz * 0.5, y - sz * 0.5, sz, sz * 0.85);
      }
      // Subtle vertical damp rain streaks from roofline
      for (let s = 0; s < 32; s++) {
        ctx.fillStyle = s % 3 === 0 ? 'rgba(20, 28, 40, 0.16)' : 'rgba(182, 140, 96, 0.14)';
        ctx.fillRect((s * 17) % w, 0, 2 + (s % 5), 55 + ((s * 29) % 180));
      }
      // Authentic fine flaking ochre/lime plaster speckles concentrated along damp edges
      const rand = (n: number) => {
        const v = Math.sin(n * 91.7 + 13.3) * 43758.5453;
        return v - Math.floor(v);
      };
      for (let c = 0; c < 18; c++) {
        const cx = rand(c * 3 + 1) * w;
        const cy = 24 + rand(c * 3 + 2) * (h - 48);
        const flakes = 6 + (c % 8);
        ctx.fillStyle = c % 2 === 0 ? 'rgba(184, 134, 82, 0.52)' : 'rgba(206, 186, 152, 0.42)';
        for (let f = 0; f < flakes; f++) {
          const fx = cx + (rand(c * 17 + f * 2) - 0.5) * 34;
          const fy = cy + (rand(c * 17 + f * 2 + 1) - 0.5) * 26;
          const fw = 3 + rand(c * 19 + f) * 10;
          const fh = 2 + rand(c * 23 + f) * 9;
          ctx.fillRect(fx, fy, fw, fh);
        }
      }
      // Lower rising-damp plinth stain gradient
      const grad = ctx.createLinearGradient(0, h - 78, 0, h);
      grad.addColorStop(0, 'rgba(56, 38, 22, 0)');
      grad.addColorStop(1, 'rgba(42, 28, 16, 0.58)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, h - 78, w, 78);
      // Barred dark loft window
      ctx.fillStyle = '#1f1d1b';
      ctx.fillRect(160, 56, 48, 56);
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 3;
      ctx.strokeRect(160, 56, 48, 56);
      ctx.beginPath();
      ctx.moveTo(176, 56);
      ctx.lineTo(176, 112);
      ctx.moveTo(192, 56);
      ctx.lineTo(192, 112);
      ctx.stroke();
    }, 1, 1),
  );

  // --- Shared Materials ---
  const tinRoofMat = regMat(new THREE.MeshStandardMaterial({ map: tinRoofTex, roughness: 0.65, metalness: 0.42 }));
  const tarpBlueMat = regMat(new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.48, metalness: 0.08, side: THREE.DoubleSide }));
  const tarpSaffronMat = regMat(new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.62, metalness: 0.05, side: THREE.DoubleSide }));
  const tarpGreenMat = regMat(new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.68, side: THREE.DoubleSide }));
  const brickMat = regMat(new THREE.MeshStandardMaterial({ map: brickTex, roughness: 0.9 }));
  const cobaltPlasterMat = regMat(new THREE.MeshStandardMaterial({ map: cobaltWallTex, roughness: 0.88 }));
  const marigoldOrangeMat = regMat(new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.72 }));
  const marigoldYellowMat = regMat(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.72 }));
  const burlapMat = regMat(new THREE.MeshStandardMaterial({ color: 0x9c6626, roughness: 0.96, side: THREE.DoubleSide }));
  const darkClayMat = regMat(new THREE.MeshStandardMaterial({ color: 0x453d38, roughness: 0.82 }));
  const wallPalette = [0xd4b28a, 0xbec9bc, 0xdca580, 0x99b3b8, 0xd9c292, 0xb58062].map((hex) =>
    regMat(new THREE.MeshStandardMaterial({ color: hex, map: chawlWallTex, roughness: 0.9 })),
  );
  const darkInteriorMat = regMat(new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.95 }));
  const woodMat = regMat(new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.88 }));
  const cardboardMat = regMat(new THREE.MeshStandardMaterial({ color: 0xb08968, roughness: 0.92 }));
  const rustDrumMat = regMat(new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.72, metalness: 0.35 }));
  const steelMat = regMat(new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.45, metalness: 0.72 }));
  const clayMat = regMat(new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.78 }));
  const waterDrumMat = regMat(new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.4, metalness: 0.1 }));
  const lpgRedMat = regMat(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.38, metalness: 0.3 }));
  const bulbMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0xfbbf24,
      emissiveIntensity: 0.6,
      roughness: 0.25,
    }),
  );

  // --- 1. Ground Earth Pad + Central Bazaar Lane & Side Alleys ---
  const padMat = regMat(new THREE.MeshStandardMaterial({ color: 0x8f8576, roughness: 0.95 }));
  const groundPad = new THREE.Mesh(new THREE.PlaneGeometry(132, 108), padMat);
  groundPad.rotation.x = -Math.PI / 2;
  groundPad.position.y = 0.04;
  groundPad.receiveShadow = true;
  group.add(groundPad);

  const laneMat = regMat(new THREE.MeshStandardMaterial({ map: laneConcreteTex, roughness: 0.9 }));
  const mainLane = new THREE.Mesh(new THREE.PlaneGeometry(132, 10.8), laneMat);
  mainLane.rotation.x = -Math.PI / 2;
  mainLane.position.set(0, 0.14, 0);
  mainLane.receiveShadow = true;
  group.add(mainLane);

  // Narrow intersecting alleys leading between chawl blocks
  for (const ax of [-36, -15, 11, 31]) {
    const alley = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 88), laneMat);
    alley.rotation.x = -Math.PI / 2;
    alley.position.set(ax, 0.135, 0);
    alley.receiveShadow = true;
    group.add(alley);
  }

  // Helper to place signboard cleanly on a shop front
  const addSignboard = (
    parent: THREE.Group,
    title: string,
    sub: string,
    bg: string,
    border: string,
    fg: string,
    w: number,
    h: number,
    x: number,
    y: number,
    z: number,
    rotY = 0,
  ) => {
    const tex = regTex(makeSignboardTex(title, sub, bg, border, fg));
    const mat = regMat(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.52 }));
    const board = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.12), mat);
    board.position.set(x, y, z);
    board.rotation.y = rotY;
    parent.add(board);
  };

  // Helper to build a wooden handcart (Thela)
  const addThela = (x: number, z: number, rotY = 0, loadColor = 0xb08968) => {
    const cart = new THREE.Group();
    cart.position.set(x, 0, z);
    cart.rotation.y = rotY;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.16, 1.2), woodMat);
    deck.position.y = 0.72;
    const rim = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.24, 1.24), woodMat);
    rim.position.y = 0.88;
    for (const sx of [-0.85, 0.85]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.08, 12), steelMat);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(sx * 0.2, 0.36, sx < 0 ? -0.62 : 0.62);
      cart.add(wheel);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.08, 0.08), woodMat);
      handle.position.set(1.38, 0.78, sx < 0 ? -0.45 : 0.45);
      cart.add(handle);
    }
    const cargo = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.55, 0.9),
      regMat(new THREE.MeshStandardMaterial({ color: loadColor, roughness: 0.85 })),
    );
    cargo.position.set(-0.1, 1.15, 0);
    cart.add(deck, rim, cargo);
    group.add(cart);
  };

  // --- 2. BHANGAR WALA (Scrap Recycling Godown & Depot) · North-West ---
  {
    const bx = -26;
    const bz = -11.5;
    const g = new THREE.Group();
    g.position.set(bx, 0, bz);

    const floor = new THREE.Mesh(new THREE.BoxGeometry(12, 0.18, 8.2), steelMat);
    floor.position.y = 0.09;
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(12, 3.8, 0.35), brickMat);
    backWall.position.set(0, 1.9, -4);
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.8, 8.2), tinRoofMat);
    leftWall.position.set(-5.85, 1.9, 0);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.8, 8.2), tinRoofMat);
    rightWall.position.set(5.85, 1.9, 0);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(12.8, 0.18, 9.4), tinRoofMat);
    roof.position.set(0, 3.95, 0.3);
    roof.rotation.x = 0.12;
    roof.castShadow = true;
    const tarpCorner = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.1, 4.5), tarpBlueMat);
    tarpCorner.position.set(2.8, 4.06, 1.8);
    tarpCorner.rotation.x = 0.12;
    g.add(floor, backWall, leftWall, rightWall, roof, tarpCorner);

    // Flattened cardboard bales stacked neatly
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const bale = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.72, 1.3), cardboardMat);
        bale.position.set(-3.9 + c * 1.65, 0.54 + r * 0.72, -2.5);
        bale.rotation.y = (r + c) % 2 === 0 ? 0.08 : -0.06;
        g.add(bale);
      }
    }
    // Crushed rusted oil drums & iron scrap pipes
    for (let i = 0; i < 6; i++) {
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.92, 10), i % 2 === 0 ? rustDrumMat : steelMat);
      drum.position.set(1.6 + (i % 3) * 0.88, 0.62, -2.2 + Math.floor(i / 3) * 0.95);
      g.add(drum);
    }
    // Scrap metal beam pile & blue plastic sacks
    for (let i = 0; i < 4; i++) {
      const sack = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.55, 0),
        i % 2 === 0 ? waterDrumMat : tarpGreenMat,
      );
      sack.scale.set(1.1, 0.85, 0.9);
      sack.position.set(-1.5 + i * 1.2, 0.58, 1.8);
      g.add(sack);
    }
    // Brass hanging scrap weighing scale (Kanta)
    const scalePost = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.2, 6), steelMat);
    scalePost.position.set(4.5, 1.2, 2.8);
    const scalePan = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.35, 0.08, 10), steelMat);
    scalePan.position.set(4.5, 1.0, 2.8);
    g.add(scalePost, scalePan);

    addSignboard(g, 'BHANGAR WALA', 'SCRAP · IRON · PAPER DEPOT', '#facc15', '#18181b', '#18181b', 7.4, 1.45, 0, 4.35, 4.6);
    group.add(g);
    addThela(-26, -5.8, 0.08, 0xb08968);
    addWorldBoxCollider(bx, bz - 0.5, 12.2, 7.2, 4.2);
  }

  // --- 3. SHREE GANESH KIRANA STORE (General Provisions) · North-Center ---
  {
    const kx = -2;
    const kz = -11.2;
    const g = new THREE.Group();
    g.position.set(kx, 0, kz);

    const wallMat = wallPalette[4];
    const body = new THREE.Mesh(new THREE.BoxGeometry(10.5, 4.2, 7.4), wallMat);
    body.position.set(0, 2.1, -0.5);
    body.castShadow = true;
    body.receiveShadow = true;
    const recess = new THREE.Mesh(new THREE.BoxGeometry(8.6, 2.9, 0.4), darkInteriorMat);
    recess.position.set(0, 1.45, 3.12);
    const shelfMat = regMat(new THREE.MeshStandardMaterial({ map: kiranaShelfTex, roughness: 0.7 }));
    const shelves = new THREE.Mesh(new THREE.BoxGeometry(8.2, 2.6, 0.2), shelfMat);
    shelves.position.set(0, 1.5, 3.0);
    const counter = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.96, 1.0), woodMat);
    counter.position.set(0, 0.48, 3.7);
    const awning = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.14, 2.8), tarpSaffronMat);
    awning.position.set(0, 3.35, 4.25);
    awning.rotation.x = 0.22;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(11.0, 0.22, 8.0), tinRoofMat);
    roof.position.set(0, 4.25, -0.5);
    g.add(body, recess, shelves, counter, awning, roof);

    // Open grain sacks (Rice / Dal / Atta) sitting right in front of counter
    const sackColors = [0xfef3c7, 0xfde68a, 0xd6d3d1, 0xfed7aa, 0xe7e5e4];
    for (let i = 0; i < 6; i++) {
      const sack = new THREE.Mesh(
        new THREE.CylinderGeometry(0.36, 0.44, 0.68, 9),
        regMat(new THREE.MeshStandardMaterial({ color: sackColors[i % sackColors.length], roughness: 0.94 })),
      );
      sack.position.set(-3.2 + i * 1.15, 0.34, 4.55);
      g.add(sack);
    }
    // Red LPG gas cylinders stacked beside store
    for (let i = 0; i < 3; i++) {
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.72, 10), lpgRedMat);
      cyl.position.set(4.65, 0.36, 3.8 + i * 0.5);
      g.add(cyl);
    }

    addSignboard(g, 'SHREE GANESH KIRANA', 'RICE · DAL · OIL · RATIONS', '#b91c1c', '#facc15', '#fef08a', 8.8, 1.4, 0, 4.45, 3.5);
    group.add(g);
    addWorldBoxCollider(kx, kz - 0.3, 10.6, 7.6, 4.5);
  }

  // --- 4. DHARAVI LEATHER & TAILOR MICRO-WORKSHOP · North-East ---
  {
    const lx = 20;
    const lz = -11.4;
    const g = new THREE.Group();
    g.position.set(lx, 0, lz);
    const body = new THREE.Mesh(new THREE.BoxGeometry(9.6, 4.0, 7.2), wallPalette[3]);
    body.position.set(0, 2.0, -0.4);
    body.castShadow = true;
    const awning = new THREE.Mesh(new THREE.BoxGeometry(10.2, 0.14, 2.4), tarpGreenMat);
    awning.position.set(0, 3.2, 4.0);
    awning.rotation.x = 0.2;
    const frontOpen = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.7, 0.3), darkInteriorMat);
    frontOpen.position.set(0, 1.35, 3.15);
    // Colorful stacked fabric rolls & leather bags rack
    const bagColors = [0x78350f, 0x1e3a8a, 0x991b1b, 0x0f766e, 0xd97706];
    for (let i = 0; i < 6; i++) {
      const bag = new THREE.Mesh(
        new THREE.BoxGeometry(0.55, 0.65, 0.24),
        regMat(new THREE.MeshStandardMaterial({ color: bagColors[i % bagColors.length], roughness: 0.55 })),
      );
      bag.position.set(-2.6 + i * 1.05, 1.9, 3.4);
      g.add(bag);
    }
    g.add(body, awning, frontOpen);
    addSignboard(g, 'LEATHER & TAILOR SHOP', 'BAGS · BELTS · STITCHING', '#0f766e', '#fef08a', '#ffffff', 7.8, 1.3, 0, 4.2, 3.45);
    group.add(g);
    addWorldBoxCollider(lx, lz - 0.3, 9.8, 7.4, 4.2);
  }

  // --- 5. SULABH PUBLIC TOILET BLOCK · Far North-East ---
  {
    const sx = 39;
    const sz = -11.5;
    const g = new THREE.Group();
    g.position.set(sx, 0, sz);
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(9.0, 3.4, 6.2),
      regMat(new THREE.MeshStandardMaterial({ color: 0xe6f4ea, roughness: 0.8 })),
    );
    body.position.y = 1.7;
    body.castShadow = true;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(9.1, 0.65, 6.3), tarpGreenMat);
    stripe.position.y = 2.9;
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 1.4, 10), waterDrumMat);
    tank.position.set(-2.6, 4.1, -1.0);
    for (const dx of [-2.0, 2.0]) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.1, 0.2), darkInteriorMat);
      door.position.set(dx, 1.05, 3.12);
      g.add(door);
    }
    g.add(body, stripe, tank);
    addSignboard(g, 'SULABH SHAUCHALAY', 'PUBLIC TOILET · WATER', '#15803d', '#f8fafc', '#ffffff', 7.2, 1.15, 0, 3.9, 3.18);
    group.add(g);
    addWorldBoxCollider(sx, sz, 9.2, 6.4, 3.8);
  }

  // --- 6. MACHHI MARKET / FISH BAZAAR · South-West ---
  {
    const fx = -24;
    const fz = 11.4;
    const g = new THREE.Group();
    g.position.set(fx, 0, fz);

    // Wet concrete market plinth
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(16, 0.26, 7.6), steelMat);
    plinth.position.y = 0.13;
    g.add(plinth);
    // Blue tarpaulin overhead canopy on steel poles
    for (const px of [-7.4, -2.5, 2.5, 7.4]) {
      for (const pz of [-3.2, 3.2]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3.2, 6), steelMat);
        pole.position.set(px, 1.6, pz);
        g.add(pole);
      }
    }
    const tarpCanopy = new THREE.Mesh(new THREE.BoxGeometry(16.6, 0.12, 8.2), tarpBlueMat);
    tarpCanopy.position.set(0, 3.28, 0);
    tarpCanopy.rotation.x = -0.08;
    tarpCanopy.castShadow = true;
    g.add(tarpCanopy);

    // Tilted galvanized fish trays packed with shimmering iced fish + bamboo baskets
    const fishMat = regMat(
      new THREE.MeshStandardMaterial({ map: fishTrayTex, roughness: 0.28, metalness: 0.35 }),
    );
    for (let i = 0; i < 6; i++) {
      const tx = -6.0 + i * 2.4;
      const slab = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.72, 1.5), woodMat);
      slab.position.set(tx, 0.56, -1.5);
      const tray = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.12, 1.25), fishMat);
      tray.position.set(tx, 0.96, -1.45);
      tray.rotation.x = -0.22;
      const basket = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.28, 0.28, 10),
        regMat(new THREE.MeshStandardMaterial({ color: 0xca8a04, roughness: 0.9 })),
      );
      basket.position.set(tx, 0.38, 1.1);
      g.add(slab, tray, basket);
    }
    // Blue ice tubs beside stalls
    for (const ix of [-6.8, 0.0, 6.8]) {
      const tub = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.42, 0.65, 10), waterDrumMat);
      tub.position.set(ix, 0.55, 2.2);
      g.add(tub);
    }

    addSignboard(g, 'MACHHI MARKET', 'FRESH FISH BAZAAR · DAILY', '#0369a1', '#e0f2fe', '#ffffff', 9.2, 1.35, 0, 3.85, -3.7, Math.PI);
    group.add(g);
    addWorldBoxCollider(fx, fz + 0.5, 16.0, 6.4, 3.4);
  }

  // --- 7. CHAI TAPRI & VADA PAV THELA · South-Center ---
  {
    const cx = -3.5;
    const cz = 10.6;
    const g = new THREE.Group();
    g.position.set(cx, 0, cz);
    const stall = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.8, 4.0), wallPalette[0]);
    stall.position.y = 1.4;
    stall.castShadow = true;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.14, 5.2), tarpSaffronMat);
    roof.position.set(0, 2.95, -0.4);
    roof.rotation.x = -0.14;
    const counter = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.92, 0.7), woodMat);
    counter.position.set(0, 0.46, -2.35);
    // Aluminum chai kettle
    const kettle = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.38, 10), steelMat);
    kettle.position.set(-1.1, 1.1, -2.35);
    // Wooden customer bench
    const bench = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.45, 0.5), woodMat);
    bench.position.set(0.4, 0.225, -3.2);
    g.add(stall, roof, counter, kettle, bench);
    addSignboard(g, 'CHAI TAPRI', 'CUTTING CHAI · VADA PAV', '#78350f', '#fde68a', '#fef08a', 5.4, 1.0, 0, 3.25, -2.15, Math.PI);
    group.add(g);
    addWorldBoxCollider(cx, cz, 5.8, 4.2, 3.0);

    // Colorful umbrella Vada Pav food pushcart right beside lane
    addThela(2.6, 6.2, Math.PI, 0xea580c);
    const umbPole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.2, 6), steelMat);
    umbPole.position.set(2.6, 1.85, 6.2);
    const umb = new THREE.Mesh(new THREE.ConeGeometry(1.45, 0.55, 8), tarpSaffronMat);
    umb.position.set(2.6, 2.95, 6.2);
    group.add(umbPole, umb);
  }

  // --- 8. PUBLIC WATER TAP (NAL) & BLUE PLASTIC WATER DRUMS · South-East ---
  {
    const wx = 12;
    const wz = 8.4;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.18, 3.0), steelMat);
    slab.position.set(wx, 0.09, wz);
    const standPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.3, 7), steelMat);
    standPipe.position.set(wx, 0.72, wz);
    const spout = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.42), steelMat);
    spout.position.set(wx, 1.12, wz - 0.18);
    // Row of blue plastic water drums/jerrycans queued at tap
    for (let i = 0; i < 6; i++) {
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.62, 10), i % 3 === 0 ? lpgRedMat : waterDrumMat);
      drum.position.set(wx - 2.0 + i * 0.78, 0.46, wz + (i % 2 === 0 ? -0.75 : 0.6));
      group.add(drum);
    }
    group.add(slab, standPipe, spout);
  }

  // --- 9. KUMBHARWADA POTTERY YARD · Far South-East ---
  {
    const px = 26;
    const pz = 12.2;
    const g = new THREE.Group();
    g.position.set(px, 0, pz);
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(12.5, 0.2, 8.0), brickMat);
    plinth.position.y = 0.1;
    // Small domed earthen pottery kiln chimney
    const kilnBase = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 2.1, 2.2, 10), brickMat);
    kilnBase.position.set(3.8, 1.1, -1.6);
    const kilnChimney = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 1.1, 2.8, 10), brickMat);
    kilnChimney.position.set(3.8, 3.3, -1.6);
    g.add(plinth, kilnBase, kilnChimney);

    // Vibrant peeled cobalt-blue pottery shack backdrop behind drying matkas
    const blueWall = new THREE.Mesh(new THREE.BoxGeometry(12.4, 3.8, 0.36), cobaltPlasterMat);
    blueWall.position.set(0, 1.9, 3.82);
    blueWall.castShadow = true;
    blueWall.receiveShadow = true;
    const blueDoor = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.35, 0.14), darkInteriorMat);
    blueDoor.position.set(-2.4, 1.22, 3.6);
    const burlap = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.8), burlapMat);
    burlap.position.set(-4.1, 1.55, 3.58);
    g.add(blueWall, blueDoor, burlap);
    // Hanging orange & yellow marigold toran garland over the dark blue doorway
    for (let m = 0; m < 7; m++) {
      const mx = -3.05 + m * 0.21;
      const my = 2.46 - Math.sin((m / 6) * Math.PI) * 0.12;
      const flower = new THREE.Mesh(
        new THREE.SphereGeometry(0.085, 6, 5),
        m % 2 === 0 ? marigoldOrangeMat : marigoldYellowMat,
      );
      flower.position.set(mx, my, 3.5);
      g.add(flower);
    }

    // Rows of drying handmade terracotta & dark smoked clay pots (Matkas)
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 6; c++) {
        const pot = new THREE.Mesh(new THREE.SphereGeometry(0.32, 9, 7), (r + c) % 3 === 0 ? darkClayMat : clayMat);
        pot.scale.set(1, 0.85, 1);
        pot.position.set(-4.6 + c * 1.1, 0.46, -2.4 + r * 1.35);
        g.add(pot);
        if (r === 3 && c < 4) {
          const upperPot = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), (c % 2 === 0) ? clayMat : darkClayMat);
          upperPot.position.set(-4.3 + c * 1.1, 0.92, -2.4 + r * 1.35);
          g.add(upperPot);
        }
      }
    }
    addSignboard(g, 'KUMBHARWADA', 'CLAY POTS · MATKA POTTERY', '#9a3412', '#fde68a', '#fef3c7', 7.4, 1.25, -1.6, 3.6, -4.15, Math.PI);
    group.add(g);
    addWorldBoxCollider(px + 3.8, pz - 1.6, 4.4, 4.4, 4.8);
  }

  // --- 9b. MUMBAI GULLY CRICKET COURTYARD · East-Central Lane ---
  let cricketPhase = 0;
  const cricketBatsman = buildHumanFigure({ shirtHex: 0x1d4ed8, bottomHex: 0xf8fafc, skinHex: 0x9c623d });
  const cricketBowler = buildHumanFigure({ shirtHex: 0xf8fafc, bottomHex: 0xd6d3d1, skinHex: 0x8a5230 });
  const cricketKeeper = buildHumanFigure({ shirtHex: 0xdc2626, bottomHex: 0x1e293b, skinHex: 0xa66b46 });
  const cricketBall = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 8, 8),
    regMat(new THREE.MeshStandardMaterial({ color: 0xa3e635, emissive: 0x4d7c0f, emissiveIntensity: 0.25, roughness: 0.4 })),
  );
  {
    const cx = 38;
    const cz = -12.6;
    const cg = new THREE.Group();
    cg.position.set(cx, 0, cz);

    // Weathered paver stone courtyard floor
    const court = new THREE.Mesh(new THREE.BoxGeometry(15.5, 0.16, 11.5), laneMat);
    court.position.y = 0.08;
    court.receiveShadow = true;
    cg.add(court);

    // Wooden gully cricket stumps + bails at batting end
    const stumpX = 4.6;
    for (let s = -1; s <= 1; s++) {
      const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.85, 6), woodMat);
      stump.position.set(stumpX, 0.52, s * 0.16);
      cg.add(stump);
    }
    const chalkLine = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.02, 1.4),
      regMat(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.9 })),
    );
    chalkLine.position.set(stumpX - 0.8, 0.17, 0);
    cg.add(chalkLine);

    // Batsman holding wooden willow bat
    cricketBatsman.group.position.set(stumpX - 1.15, 0.12, 0);
    cricketBatsman.group.rotation.y = -Math.PI * 0.5;
    const bat = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.95, 0.05), woodMat);
    bat.position.set(0, -0.52, 0.12);
    cricketBatsman.rightArm.add(bat);
    cg.add(cricketBatsman.group);

    // Crouched wicketkeeper behind stumps
    cricketKeeper.group.position.set(stumpX + 1.45, -0.18, 0.05);
    cricketKeeper.group.rotation.y = -Math.PI * 0.5;
    cricketKeeper.torso.rotation.x = 0.42;
    cricketKeeper.leftLeg.rotation.x = -0.8;
    cricketKeeper.rightLeg.rotation.x = -0.8;
    cg.add(cricketKeeper.group);

    // Bowler running up from opposite end
    cricketBowler.group.position.set(-4.8, 0.12, 0);
    cricketBowler.group.rotation.y = Math.PI * 0.5;
    cg.add(cricketBowler.group);

    // Two casual side fielders watching the pitch
    const f1 = buildHumanFigure({ shirtHex: 0x0ea5e9, bottomHex: 0x1e293b, skinHex: 0x7c492a });
    f1.group.position.set(0.2, 0.12, -4.1);
    f1.group.rotation.y = 0.18;
    const f2 = buildHumanFigure({ shirtHex: 0xfacc15, bottomHex: 0x334155, skinHex: 0xa66b46 });
    f2.group.position.set(-1.1, 0.12, 4.0);
    f2.group.rotation.y = Math.PI - 0.12;
    cg.add(f1.group, f2.group);

    cricketBall.position.set(0, 0.9, 0);
    cg.add(cricketBall);
    group.add(cg);
  }

  // --- 10. Tightly Clustered Dharavi 1-2 Storey Tin/Tarp Chawls (North & South Backrows) ---
  const chawlCoords: Array<{ x: number; z: number; w: number; d: number; h: number; wallIdx: number; tarp: boolean }> = [
    // North residential lane blocks
    { x: -46, z: -26, w: 12, d: 10, h: 6.4, wallIdx: 0, tarp: true },
    { x: -29, z: -27, w: 14, d: 9.5, h: 5.8, wallIdx: 2, tarp: false },
    { x: -12, z: -26, w: 11, d: 10.5, h: 6.8, wallIdx: 1, tarp: true },
    { x: 5, z: -26.5, w: 13, d: 9.5, h: 4.4, wallIdx: 5, tarp: true },
    { x: 22, z: -27, w: 12, d: 10, h: 6.2, wallIdx: 3, tarp: false },
    { x: 39, z: -26, w: 13, d: 10, h: 5.6, wallIdx: 4, tarp: true },
    { x: -38, z: -40, w: 15, d: 10, h: 7.1, wallIdx: 2, tarp: true },
    { x: -16, z: -40, w: 14, d: 9.5, h: 6.0, wallIdx: 0, tarp: false },
    { x: 8, z: -40, w: 15, d: 10, h: 6.9, wallIdx: 4, tarp: true },
    { x: 30, z: -40, w: 14, d: 10, h: 5.5, wallIdx: 1, tarp: true },
    // South residential lane blocks
    { x: -44, z: 26, w: 12, d: 10, h: 5.9, wallIdx: 1, tarp: true },
    { x: -27, z: 27, w: 13, d: 10, h: 6.5, wallIdx: 5, tarp: false },
    { x: -9, z: 26.5, w: 11.5, d: 10.5, h: 4.6, wallIdx: 4, tarp: true },
    { x: 9, z: 27, w: 13, d: 9.5, h: 6.7, wallIdx: 0, tarp: true },
    { x: 27, z: 27, w: 12.5, d: 10, h: 5.8, wallIdx: 2, tarp: false },
    { x: 44, z: 26, w: 11, d: 10, h: 6.4, wallIdx: 3, tarp: true },
  ];

  const clothMats = [0xef4444, 0xfacc15, 0x38bdf8, 0xf97316, 0xf8fafc].map((hex) =>
    regMat(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.9, side: THREE.DoubleSide })),
  );

  for (let idx = 0; idx < chawlCoords.length; idx++) {
    const ch = chawlCoords[idx];
    const useCobalt = idx === 5 || idx === 9 || idx === 14;
    const block = new THREE.Mesh(
      new THREE.BoxGeometry(ch.w, ch.h, ch.d),
      useCobalt ? cobaltPlasterMat : wallPalette[ch.wallIdx % wallPalette.length],
    );
    block.position.set(ch.x, ch.h * 0.5, ch.z);
    block.castShadow = true;
    block.receiveShadow = true;
    group.add(block);

    // Corrugated tin sloped roof + weighted blue tarpaulin sheet
    const roof = new THREE.Mesh(new THREE.BoxGeometry(ch.w + 0.8, 0.2, ch.d + 0.9), tinRoofMat);
    roof.position.set(ch.x, ch.h + 0.18, ch.z);
    roof.rotation.x = ch.z < 0 ? 0.09 : -0.09;
    roof.castShadow = true;
    group.add(roof);

    if (ch.tarp) {
      const tarp = new THREE.Mesh(
        new THREE.BoxGeometry(ch.w * 0.62, 0.08, ch.d * 0.68),
        idx % 3 === 0 ? tarpSaffronMat : tarpBlueMat,
      );
      tarp.position.set(ch.x + (idx % 2 === 0 ? -1.4 : 1.4), ch.h + 0.34, ch.z);
      tarp.rotation.x = ch.z < 0 ? 0.09 : -0.09;
      group.add(tarp);
    }

    // Blue Sintex water tank perched on rooftop
    if (idx % 2 === 0) {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.15, 8), waterDrumMat);
      tank.position.set(ch.x + ch.w * 0.25, ch.h + 0.82, ch.z - ch.d * 0.2);
      group.add(tank);
    }

    // Shuttered doorway facing the inner bazaar lane + festive marigold toran on select doorways
    const doorZ = ch.z < 0 ? ch.z + ch.d * 0.5 + 0.05 : ch.z - ch.d * 0.5 - 0.05;
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.0, 0.12), darkInteriorMat);
    door.position.set(ch.x, 1.0, doorZ);
    group.add(door);

    if (useCobalt || idx % 4 === 0) {
      const toranZ = doorZ + (ch.z < 0 ? 0.12 : -0.12);
      for (let m = 0; m < 7; m++) {
        const mx = ch.x - 0.6 + m * 0.2;
        const my = 2.06 - Math.sin((m / 6) * Math.PI) * 0.1;
        const marigold = new THREE.Mesh(
          new THREE.SphereGeometry(0.08, 6, 5),
          m % 2 === 0 ? marigoldOrangeMat : marigoldYellowMat,
        );
        marigold.position.set(mx, my, toranZ);
        group.add(marigold);
      }
    }

    addWorldBoxCollider(ch.x, ch.z, ch.w, ch.d, ch.h);
  }

  // --- 11. Overhead Utility Poles, Sagging Cables & Drying Clotheslines ---
  const wireMat = regMat(new THREE.LineBasicMaterial({ color: 0x1e293b }));
  const poleXs = [-42, -20, 4, 24, 44];
  for (let i = 0; i < poleXs.length; i++) {
    const px = poleXs[i];
    for (const pz of [-6.0, 6.0]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 7.6, 6), steelMat);
      pole.position.set(px, 3.8, pz);
      group.add(pole);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 6), bulbMat);
      lamp.position.set(px, 7.55, pz + (pz < 0 ? 0.45 : -0.45));
      group.add(lamp);
    }
    // Cross-lane sagging power line
    const crossCurve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(px, 7.2, -6.0),
      new THREE.Vector3(px, 6.15, 0),
      new THREE.Vector3(px, 7.2, 6.0),
    );
    group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(crossCurve.getPoints(10)), wireMat));

    // Hanging clotheslines strung across lane margins
    if (i < poleXs.length - 1) {
      const nx = poleXs[i + 1];
      const lineCurve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(px, 4.9, -6.0),
        new THREE.Vector3((px + nx) * 0.5, 4.1, -6.0),
        new THREE.Vector3(nx, 4.9, -6.0),
      );
      group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(lineCurve.getPoints(12)), wireMat));
      for (let k = 1; k <= 4; k++) {
        const t = k / 5;
        const pt = lineCurve.getPoint(t);
        const cloth = new THREE.Mesh(
          new THREE.PlaneGeometry(0.75, 0.95),
          clothMats[(i + k) % clothMats.length],
        );
        cloth.position.set(pt.x, pt.y - 0.5, pt.z);
        group.add(cloth);
      }
    }
  }

  // --- 12. Everyday Local Dharavi Residents (20 lifelike walking/standing locals) ---
  const residents: ResidentActor[] = [];
  const residentSpecs: Array<{
    x: number;
    z: number;
    mode: 'stroll' | 'stand';
    minX?: number;
    maxX?: number;
    shirt: number;
    bottom: number;
    skin: number;
    carry?: 'pot' | 'basket' | 'bundle' | 'none';
    headwrap?: number;
    yaw?: number;
  }> = [
    // Strolling shoppers & workers along bazaar lane
    { x: -30, z: -2.6, mode: 'stroll', minX: -40, maxX: -6, shirt: 0xe2e8f0, bottom: 0x334155, skin: 0x9c623d, carry: 'bundle' },
    { x: -18, z: 2.8, mode: 'stroll', minX: -36, maxX: 6, shirt: 0xc2410c, bottom: 0x7c2d12, skin: 0x8a5230, carry: 'basket', headwrap: 0xfde68a },
    { x: -6, z: -3.2, mode: 'stroll', minX: -24, maxX: 18, shirt: 0x0f766e, bottom: 0x1e293b, skin: 0xa66b46 },
    { x: 6, z: 2.4, mode: 'stroll', minX: -12, maxX: 28, shirt: 0xfacc15, bottom: 0x475569, skin: 0x9c623d, carry: 'pot' },
    { x: 18, z: -2.5, mode: 'stroll', minX: -4, maxX: 40, shirt: 0x1d4ed8, bottom: 0x334155, skin: 0x7c492a },
    { x: 26, z: 3.1, mode: 'stroll', minX: 8, maxX: 42, shirt: 0xbe123c, bottom: 0x881337, skin: 0xa66b46, carry: 'basket' },
    { x: -32, z: 3.6, mode: 'stroll', minX: -44, maxX: -16, shirt: 0x64748b, bottom: 0x1e293b, skin: 0x8a5230 },
    { x: 0, z: 1.5, mode: 'stroll', minX: -18, maxX: 18, shirt: 0x15803d, bottom: 0x475569, skin: 0x9c623d },
    // Standing vendors & neighbours outside shops
    { x: -24, z: -7.5, mode: 'stand', shirt: 0x475569, bottom: 0x1e293b, skin: 0x8a5230, yaw: 0 }, // Bhangar Wala worker
    { x: -2, z: -6.8, mode: 'stand', shirt: 0xfef3c7, bottom: 0x78350f, skin: 0xa66b46, yaw: 0 }, // Kirana shopkeeper
    { x: -4.2, z: -5.4, mode: 'stand', shirt: 0xdb2777, bottom: 0x9d174d, skin: 0x9c623d, yaw: Math.PI }, // Kirana customer
    { x: -28, z: 7.4, mode: 'stand', shirt: 0x0284c7, bottom: 0x334155, skin: 0x7c492a, yaw: Math.PI }, // Fish seller
    { x: -23, z: 7.2, mode: 'stand', shirt: 0xea580c, bottom: 0x7c2d12, skin: 0x9c623d, carry: 'basket', yaw: 0 }, // Fish buyer
    { x: -20, z: 7.4, mode: 'stand', shirt: 0xf8fafc, bottom: 0x1e293b, skin: 0x8a5230, yaw: Math.PI }, // Fish seller 2
    { x: -4, z: 7.4, mode: 'stand', shirt: 0xd97706, bottom: 0x451a03, skin: 0x9c623d, yaw: Math.PI }, // Chai wallah
    { x: -2.2, z: 6.4, mode: 'stand', shirt: 0x334155, bottom: 0x1e293b, skin: 0x7c492a, yaw: -0.4 }, // Chai drinker
    { x: 11.4, z: 6.5, mode: 'stand', shirt: 0x7e22ce, bottom: 0x581c87, skin: 0xa66b46, carry: 'pot', yaw: 0.4 }, // Water tap queue
    { x: 13.0, z: 6.8, mode: 'stand', shirt: 0x0f766e, bottom: 0x115e59, skin: 0x8a5230, carry: 'pot', yaw: -0.3 }, // Water tap queue 2
    { x: 20, z: -7.0, mode: 'stand', shirt: 0x78350f, bottom: 0x1e293b, skin: 0x9c623d, yaw: 0 }, // Tailor/leather artisan
    { x: 25, z: 7.8, mode: 'stand', shirt: 0xb45309, bottom: 0x451a03, skin: 0x8a5230, yaw: Math.PI }, // Kumbharwada potter
  ];

  residentSpecs.forEach((sp, i) => {
    const built = buildHumanFigure({
      shirtHex: sp.shirt,
      bottomHex: sp.bottom,
      skinHex: sp.skin,
      carryProp: sp.carry ?? 'none',
      headwrapHex: sp.headwrap,
    });
    built.group.position.set(sp.x, 0, sp.z);
    const yaw = sp.yaw ?? (i % 2 === 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
    built.group.rotation.y = yaw;
    group.add(built.group);
    residents.push({
      group: built.group,
      leftLeg: built.leftLeg,
      rightLeg: built.rightLeg,
      leftArm: built.leftArm,
      rightArm: built.rightArm,
      mode: sp.mode,
      minX: sp.minX ?? sp.x,
      maxX: sp.maxX ?? sp.x,
      laneZ: sp.z,
      x: sp.x,
      z: sp.z,
      dir: i % 2 === 0 ? 1 : -1,
      speedMs: 1.05 + (i % 4) * 0.18,
      phase: i * 1.1,
      yaw,
    });
  });

  // --- 13. Street Gundas (6 Dynamic Reactive Local Toughs at Compound Corners) ---
  const gundas: GundaActor[] = [];
  const gundaSpawns = [
    { x: -35, z: -5.2, shirt: 0x991b1b, bottom: 0x18181b, skin: 0x8a5230 },
    { x: -15, z: 4.5, shirt: 0x18181b, bottom: 0x334155, skin: 0x7c492a },
    { x: -14, z: -4.8, shirt: 0x3f6212, bottom: 0x1c1917, skin: 0x9c623d },
    { x: 10, z: -4.6, shirt: 0x854d0e, bottom: 0x18181b, skin: 0x8a5230 },
    { x: 31, z: 4.6, shirt: 0x7f1d1d, bottom: 0x0f172a, skin: 0x7c492a },
    { x: 33, z: -5.4, shirt: 0x1e293b, bottom: 0x27272a, skin: 0x9c623d },
  ];

  gundaSpawns.forEach((gs, i) => {
    const built = buildHumanFigure({
      shirtHex: gs.shirt,
      bottomHex: gs.bottom,
      skinHex: gs.skin,
      isGunda: true,
    });
    built.group.position.set(gs.x, 0, gs.z);
    built.group.rotation.y = i % 2 === 0 ? 0.4 : -2.6;
    group.add(built.group);
    gundas.push({
      group: built.group,
      torso: built.torso,
      leftLeg: built.leftLeg,
      rightLeg: built.rightLeg,
      leftArm: built.leftArm,
      rightArm: built.rightArm,
      homeX: gs.x,
      homeZ: gs.z,
      x: gs.x,
      z: gs.z,
      yaw: i % 2 === 0 ? 0.4 : -2.6,
      state: 'idle',
      phase: i * 1.4,
      knockTimer: 0,
      bumpCooldown: 0,
      alertCooldown: 0,
    });
  });

  return {
    group,
    restrictedColliders,
    update(dt, playerX, playerZ, playerSpeedMs, onGundaEvent, playerY = 0): void {
      const safeDt = Math.max(0, Math.min(0.1, dt));
      const pLocalX = playerX - origin.x;
      const pLocalZ = playerZ - origin.z;

      // Cull Dharavi meshes when far outside view (>1.35km) and skip character simulation beyond 260m
      const pDist = Math.hypot(pLocalX, pLocalZ);
      group.visible = pDist <= 1350;
      if (pDist > 260) return;
      const playerElevated = playerY > 3.5;

      // 0. Animate Mumbai Gully Cricket loop (bowler wind-up -> bouncing ball -> batsman swing)
      cricketPhase = (cricketPhase + safeDt * 0.62) % 1.0;
      const ballX = cricketPhase < 0.55
        ? -4.4 + (cricketPhase / 0.55) * 7.8
        : 3.4 - ((cricketPhase - 0.55) / 0.45) * 7.8;
      const ballArc = cricketPhase < 0.55
        ? Math.abs(Math.sin((cricketPhase / 0.55) * Math.PI * 1.45)) * 1.15 + 0.26
        : Math.sin(((cricketPhase - 0.55) / 0.45) * Math.PI) * 2.25 + 0.42;
      cricketBall.position.set(ballX, ballArc, cricketPhase < 0.55 ? 0 : Math.sin(cricketPhase * 12) * 0.65);
      cricketBowler.rightArm.rotation.x = cricketPhase < 0.28 ? -cricketPhase * Math.PI * 7.5 : -0.4;
      cricketBatsman.rightArm.rotation.x =
        cricketPhase > 0.48 && cricketPhase < 0.66
          ? -1.45 + ((cricketPhase - 0.48) / 0.18) * 1.9
          : -0.32;
      cricketBatsman.torso.rotation.y =
        cricketPhase > 0.48 && cricketPhase < 0.66 ? 0.35 : 0;

      // 1. Animate everyday local residents
      for (const r of residents) {
        r.phase += safeDt * (r.mode === 'stroll' ? 6.5 : 2.1);
        if (r.mode === 'stroll') {
          r.x += r.dir * r.speedMs * safeDt;
          if (r.x > r.maxX) {
            r.x = r.maxX;
            r.dir = -1;
          } else if (r.x < r.minX) {
            r.x = r.minX;
            r.dir = 1;
          }
          r.yaw = r.dir === 1 ? Math.PI * 0.5 : -Math.PI * 0.5;
          const swing = Math.sin(r.phase) * 0.48;
          r.leftLeg.rotation.x = swing;
          r.rightLeg.rotation.x = -swing;
          r.leftArm.rotation.x = -swing * 0.72;
          r.rightArm.rotation.x = swing * 0.72;
        } else {
          r.leftLeg.rotation.x = 0;
          r.rightLeg.rotation.x = 0;
          r.leftArm.rotation.x = Math.sin(r.phase) * 0.14;
          r.rightArm.rotation.x = -Math.sin(r.phase) * 0.18;
        }
        r.group.position.set(r.x, 0, r.z);
        r.group.rotation.y = r.yaw;
      }

      // 2. Animate reactive Dharavi Gundas (taunt -> chase -> bump -> retreat)
      for (const g of gundas) {
        if (g.alertCooldown > 0) g.alertCooldown = Math.max(0, g.alertCooldown - safeDt);
        if (g.bumpCooldown > 0) g.bumpCooldown = Math.max(0, g.bumpCooldown - safeDt);
        if (g.knockTimer > 0) g.knockTimer = Math.max(0, g.knockTimer - safeDt);

        const dx = pLocalX - g.x;
        const dz = pLocalZ - g.z;
        const distToPlayer = Math.hypot(dx, dz);
        const distFromHome = Math.hypot(g.x - g.homeX, g.z - g.homeZ);

        // If player drives straight into a gunda fast on ground level, knock them momentarily aside
        if (!playerElevated && distToPlayer < 2.2 && playerSpeedMs > 5.0 && g.knockTimer <= 0) {
          g.knockTimer = 2.6;
          onGundaEvent?.('HIT A DHARAVI GUNDA · WATCH OUT!', true);
        }

        const decision = evaluateGundaState(
          g.state,
          playerElevated ? 999 : distToPlayer,
          distFromHome,
          g.knockTimer,
          playerElevated ? 0 : playerSpeedMs,
        );
        g.state = decision.state;
        if (decision.alertMessage && g.alertCooldown <= 0) {
          g.alertCooldown = 4.2;
          onGundaEvent?.(decision.alertMessage, decision.shouldShake && g.bumpCooldown <= 0);
          if (decision.shouldShake) g.bumpCooldown = 1.6;
        }

        g.phase += safeDt * (g.state === 'chase' ? 11 : g.state === 'taunt' ? 5.5 : 2.2);

        if (g.state === 'knocked') {
          g.group.rotation.x = -Math.PI * 0.44;
          g.group.position.set(g.x, 0.28, g.z);
          continue;
        }
        g.group.rotation.x = 0;

        if (g.state === 'chase' && distToPlayer > 1.4) {
          const speed = 4.1;
          const inv = 1 / Math.max(0.01, distToPlayer);
          const nextGx = g.x + dx * inv * speed * safeDt;
          const nextGz = g.z + dz * inv * speed * safeDt;
          const worldGx = origin.x + nextGx;
          const worldGz = origin.z + nextGz;
          const hitsStall = restrictedColliders.some(
            (c) =>
              worldGx + 0.45 > c.minX &&
              worldGx - 0.45 < c.maxX &&
              worldGz + 0.45 > c.minZ &&
              worldGz - 0.45 < c.maxZ,
          );
          if (!hitsStall) {
            g.x = nextGx;
            g.z = nextGz;
          }
          g.yaw = Math.atan2(dx, dz);
          const swing = Math.sin(g.phase) * 0.72;
          g.leftLeg.rotation.x = swing;
          g.rightLeg.rotation.x = -swing;
          g.leftArm.rotation.x = -1.1 + Math.sin(g.phase) * 0.45;
          g.rightArm.rotation.x = -1.1 - Math.sin(g.phase) * 0.45;
          g.torso.rotation.z = Math.sin(g.phase * 0.5) * 0.08;
        } else if (g.state === 'taunt') {
          g.yaw = Math.atan2(dx, dz);
          g.leftLeg.rotation.x = 0;
          g.rightLeg.rotation.x = 0;
          g.leftArm.rotation.x = -1.9 + Math.sin(g.phase) * 0.55;
          g.rightArm.rotation.x = -1.6 - Math.sin(g.phase) * 0.45;
          g.torso.rotation.z = Math.sin(g.phase) * 0.07;
        } else if (g.state === 'retreat') {
          const hx = g.homeX - g.x;
          const hz = g.homeZ - g.z;
          const hDist = Math.hypot(hx, hz) || 1;
          g.x += (hx / hDist) * 2.5 * safeDt;
          g.z += (hz / hDist) * 2.5 * safeDt;
          g.yaw = Math.atan2(hx, hz);
          const swing = Math.sin(g.phase) * 0.45;
          g.leftLeg.rotation.x = swing;
          g.rightLeg.rotation.x = -swing;
          g.leftArm.rotation.x = -swing * 0.7;
          g.rightArm.rotation.x = swing * 0.7;
          g.torso.rotation.z = 0;
        } else {
          // Menacing alley idle swagger
          g.leftLeg.rotation.x = 0;
          g.rightLeg.rotation.x = 0;
          g.leftArm.rotation.x = -0.35 + Math.sin(g.phase) * 0.1;
          g.rightArm.rotation.x = -0.35 - Math.sin(g.phase) * 0.1;
          g.torso.rotation.z = Math.sin(g.phase * 0.7) * 0.04;
        }

        g.group.position.set(g.x, 0, g.z);
        g.group.rotation.y = g.yaw;
      }
    },
    setNightMode(emissiveIntensity: number): void {
      bulbMat.emissiveIntensity = Math.max(0.55, emissiveIntensity * 2.4);
    },
    dispose(): void {
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
          obj.geometry.dispose();
        }
      });
      for (const t of disposableTextures) t.dispose();
      for (const m of disposableMaterials) m.dispose();
    },
  };
}
