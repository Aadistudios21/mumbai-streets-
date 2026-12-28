import * as THREE from 'three';
import {
  addSoftContactShadow,
  createAutomotivePaintMaterial,
  ensureBoxProjectedUVs,
  getBusSideRoughnessTexture,
  getSharedVehiclePbrMaterials,
} from './pbrMaterials';
import {
  buildBlazeMotorcycleModel,
  buildHypercarModel,
  buildOrangePickupModel,
} from './ReferenceVehicles';
import {
  buildAmbassadorTaxiModel,
  buildContainerSemiTruckModel,
  buildGarlandLuxurySedanModel,
  buildPolicePatrolModel,
  buildTarpaulinLorryModel,
  buildTharOffroaderModel,
} from './ReferenceVehiclesHeavy';
import { mergeStaticMeshesByMaterial } from '../utils/mergeStaticMeshes';

export type VehicleKind =
  | 'blue_coupe'
  | 'yellow_suv'
  | 'red_suv'
  | 'taxi'
  | 'auto'
  | 'bus'
  | 'police'
  | 'ambulance'
  | 'fire_truck'
  | 'truck'
  | 'van'
  | 'motorcycle'
  | 'vip_suv'
  | 'vip_escort';

export interface VehicleSpec {
  kind: VehicleKind;
  label: string;
  maxSpeedMs: number;
  accelMs2: number;
  lengthM: number;
  widthM: number;
  seatHeightM: number;
  hasSiren?: boolean;
}

export const VEHICLE_SPECS: Record<VehicleKind, VehicleSpec> = {
  blue_coupe: {
    kind: 'blue_coupe',
    label: 'Apex Teal Hypercar',
    maxSpeedMs: 52,
    accelMs2: 9.8,
    lengthM: 4.58,
    widthM: 2.02,
    seatHeightM: 0.88,
  },
  yellow_suv: {
    kind: 'yellow_suv',
    label: 'Orange Crew Pickup',
    maxSpeedMs: 37,
    accelMs2: 6.1,
    lengthM: 5.05,
    widthM: 1.94,
    seatHeightM: 1.28,
  },
  red_suv: {
    kind: 'red_suv',
    label: 'Steel-Blue 4x4 SUV',
    maxSpeedMs: 38,
    accelMs2: 6.4,
    lengthM: 4.1,
    widthM: 1.88,
    seatHeightM: 1.22,
  },
  taxi: {
    kind: 'taxi',
    label: 'Ambassador Kaali-Peeli',
    maxSpeedMs: 30,
    accelMs2: 4.3,
    lengthM: 4.25,
    widthM: 1.72,
    seatHeightM: 1.04,
  },
  auto: {
    kind: 'auto',
    label: 'Mumbai Auto-Rickshaw',
    maxSpeedMs: 19,
    accelMs2: 3.6,
    lengthM: 2.65,
    widthM: 1.32,
    seatHeightM: 0.95,
  },
  van: {
    kind: 'van',
    label: 'City Passenger Van',
    maxSpeedMs: 30,
    accelMs2: 4.4,
    lengthM: 4.15,
    widthM: 1.72,
    seatHeightM: 1.2,
  },
  bus: {
    kind: 'bus',
    label: 'BEST City Bus',
    maxSpeedMs: 22,
    accelMs2: 2.5,
    lengthM: 8.6,
    widthM: 2.45,
    seatHeightM: 1.75,
  },
  truck: {
    kind: 'truck',
    label: 'Indian Highway Lorry',
    maxSpeedMs: 24,
    accelMs2: 2.8,
    lengthM: 7.4,
    widthM: 2.42,
    seatHeightM: 1.88,
  },
  police: {
    kind: 'police',
    label: 'Mumbai Police Bolero',
    maxSpeedMs: 41,
    accelMs2: 7.2,
    lengthM: 4.42,
    widthM: 1.88,
    seatHeightM: 1.28,
    hasSiren: true,
  },
  ambulance: {
    kind: 'ambulance',
    label: 'Mumbai 108 Ambulance',
    maxSpeedMs: 37,
    accelMs2: 5.9,
    lengthM: 5.1,
    widthM: 2.05,
    seatHeightM: 1.45,
    hasSiren: true,
  },
  fire_truck: {
    kind: 'fire_truck',
    label: 'Mumbai Fire Brigade',
    maxSpeedMs: 28,
    accelMs2: 3.5,
    lengthM: 7.8,
    widthM: 2.45,
    seatHeightM: 1.85,
    hasSiren: true,
  },
  motorcycle: {
    kind: 'motorcycle',
    label: 'Blaze 125cc Bike',
    maxSpeedMs: 39,
    accelMs2: 8.5,
    lengthM: 2.1,
    widthM: 0.78,
    seatHeightM: 0.9,
  },
  vip_suv: {
    kind: 'vip_suv',
    label: 'Garland Luxury Sedan',
    maxSpeedMs: 42,
    accelMs2: 7.4,
    lengthM: 4.65,
    widthM: 1.88,
    seatHeightM: 0.98,
    hasSiren: true,
  },
  vip_escort: {
    kind: 'vip_escort',
    label: 'VIP Black Escort SUV',
    maxSpeedMs: 41,
    accelMs2: 7.0,
    lengthM: 4.35,
    widthM: 1.92,
    seatHeightM: 1.25,
    hasSiren: true,
  },
};

export interface BuiltVehicleModel {
  group: THREE.Group;
  wheels: THREE.Object3D[];
  frontSteerPivots: THREE.Object3D[];
  headlights: THREE.MeshBasicMaterial;
  brakeLights?: THREE.MeshBasicMaterial;
  policeLightBar?: { red: THREE.MeshBasicMaterial; blue: THREE.MeshBasicMaterial };
  wavingArm?: THREE.Object3D;
  paintMaterials?: THREE.MeshStandardMaterial[];
}

export interface BuiltPlayerCharacter {
  group: THREE.Group;
  head?: THREE.Object3D;
  torsoPivot?: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  heldPhone?: THREE.Object3D;
}

export interface BuiltAnimalModel {
  kind: 'dog' | 'cat';
  group: THREE.Group;
  head: THREE.Object3D;
  tail: THREE.Object3D;
  legs: [THREE.Object3D, THREE.Object3D, THREE.Object3D, THREE.Object3D];
}

const MAT_AMBER = new THREE.MeshPhysicalMaterial({
  color: 0xf97316,
  emissive: 0xc2410c,
  emissiveIntensity: 0.35,
  roughness: 0.14,
  metalness: 0.1,
  clearcoat: 1.0,
  clearcoatRoughness: 0.04,
});

function addContactShadow(parent: THREE.Group, width: number, length: number): void {
  addSoftContactShadow(parent, width, length);
}

/**
 * Extrudes a 2D automotive side profile (zForward, yUp) symmetrically across vehicle width
 * with beveled bodywork edges, oriented so +Z is always vehicle forward.
 */
function extrudeSideProfile(
  pts: Array<[number, number]>,
  width: number,
  bevel = 0.045,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();

  const innerW = Math.max(0.08, width - bevel * 2);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: innerW,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 2,
  });
  geom.translate(0, 0, -innerW * 0.5);
  geom.rotateY(-Math.PI / 2); // Maps shape X (zForward) -> +Z, shape Z -> X
  geom.computeVertexNormals();
  return geom;
}

function createWheelAssembly(radius: number, width: number, sportAlloy = false): THREE.Group {
  const {
    tire: MAT_TIRE,
    rimAlloy: MAT_RIM,
    brakeDisc: MAT_BRAKE_DISC,
    caliper: MAT_CALIPER,
    bumperTrim: MAT_BUMPER,
  } = getSharedVehiclePbrMaterials();
  const g = new THREE.Group();
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, sportAlloy ? 28 : 20);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, MAT_TIRE);
  tire.castShadow = true;

  // Rounded dark tire shoulders on both sides so wheels look sculpted, never sharp cylinders
  if (sportAlloy) {
    const shGeo = new THREE.TorusGeometry(radius * 0.89, width * 0.2, 10, 28);
    shGeo.rotateY(Math.PI / 2);
    const shL = new THREE.Mesh(shGeo, MAT_TIRE);
    shL.position.x = width * 0.34;
    const shR = new THREE.Mesh(shGeo, MAT_TIRE);
    shR.position.x = -width * 0.34;
    g.add(shL, shR);
  }

  // Recessed inner barrel (dark gap between alloy spokes)
  const barrelGeo = new THREE.CylinderGeometry(radius * 0.69, radius * 0.69, width + 0.008, 24);
  barrelGeo.rotateZ(Math.PI / 2);
  const barrel = new THREE.Mesh(barrelGeo, MAT_BUMPER);

  // Outer machined alloy lip ring — positioned proud of rounded tire shoulders (width * 0.54) so rims always pop!
  const lipOffset = sportAlloy ? width * 0.548 : width * 0.515;
  const lipGeo = new THREE.TorusGeometry(radius * (sportAlloy ? 0.7 : 0.62), radius * 0.052, 10, 24);
  lipGeo.rotateY(Math.PI / 2);
  const lipL = new THREE.Mesh(lipGeo, MAT_RIM);
  lipL.position.x = lipOffset;
  const lipR = new THREE.Mesh(lipGeo, MAT_RIM);
  lipR.position.x = -lipOffset;

  const discGeo = new THREE.CylinderGeometry(radius * 0.54, radius * 0.54, width * 0.86, 18);
  discGeo.rotateZ(Math.PI / 2);
  const disc = new THREE.Mesh(discGeo, MAT_BRAKE_DISC);

  const caliper = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.88, radius * 0.25, radius * 0.16),
    MAT_CALIPER,
  );
  caliper.position.set(0, radius * 0.08, radius * 0.39);

  g.add(tire, barrel, lipL, lipR, disc, caliper);

  // Crisp multi-spoke silver alloy face protruding clearly past the tire shoulder on both sides
  const spokeCount = sportAlloy ? 5 : 3;
  const spokeThick = sportAlloy ? radius * 0.072 : radius * 0.13;
  const spokeWidth = sportAlloy ? width * 1.13 : width * 1.07;
  const spokeGeo = new THREE.BoxGeometry(spokeWidth, radius * (sportAlloy ? 1.38 : 1.2), spokeThick);
  for (let i = 0; i < spokeCount; i++) {
    const spoke = new THREE.Mesh(spokeGeo, MAT_RIM);
    spoke.rotation.x = (i * Math.PI) / spokeCount;
    g.add(spoke);
    if (sportAlloy) {
      const twin = new THREE.Mesh(spokeGeo, MAT_RIM);
      twin.rotation.x = (i * Math.PI) / spokeCount + 0.16;
      g.add(twin);
    }
  }

  const hubGeo = new THREE.CylinderGeometry(radius * 0.19, radius * 0.19, spokeWidth + 0.016, 16);
  hubGeo.rotateZ(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, MAT_RIM);
  const capGeo = new THREE.CylinderGeometry(radius * 0.09, radius * 0.09, spokeWidth + 0.026, 14);
  capGeo.rotateZ(Math.PI / 2);
  const cap = new THREE.Mesh(
    capGeo,
    sportAlloy
      ? createAutomotivePaintMaterial(0x1d4ed8, 'gloss_solid')
      : MAT_BUMPER,
  );
  g.add(hub, cap);
  return g;
}

let cachedCityBusTex: THREE.CanvasTexture | null = null;
function getCityBusSideTexture(): THREE.CanvasTexture {
  if (cachedCityBusTex) return cachedCityBusTex;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  // Crisp white transit bus hull
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(0, 0, 512, 192);
  // Subtle panel seam lines
  ctx.strokeStyle = 'rgba(100,116,139,0.28)';
  ctx.lineWidth = 1.5;
  for (let x = 64; x < 512; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 192);
    ctx.stroke();
  }
  // Multi-color diagonal city transit livery band
  const stripes = ['#1d4ed8', '#dc2626', '#16a34a', '#eab308'];
  stripes.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(300 + i * 24, 192);
    ctx.lineTo(320 + i * 24, 192);
    ctx.lineTo(368 + i * 24, 0);
    ctx.lineTo(348 + i * 24, 0);
    ctx.closePath();
    ctx.fill();
  });
  // Lower dark rubber skirt band
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 174, 512, 18);
  // Dark panoramic window bays
  for (let w = 0; w < 7; w++) {
    const wx = 18 + w * 68;
    const g = ctx.createLinearGradient(0, 22, 0, 108);
    g.addColorStop(0, '#334155');
    g.addColorStop(0.35, '#111827');
    g.addColorStop(1, '#0b1220');
    ctx.fillStyle = g;
    ctx.fillRect(wx, 22, 58, 86);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.strokeRect(wx, 22, 58, 86);
    // Window mullion crossbar
    ctx.fillStyle = 'rgba(148,163,184,0.35)';
    ctx.fillRect(wx, 62, 58, 3);
    ctx.fillRect(wx + 28, 22, 2.5, 86);
    // Diagonal sky reflection
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    ctx.moveTo(wx + 6, 24);
    ctx.lineTo(wx + 20, 24);
    ctx.lineTo(wx + 6, 100);
    ctx.closePath();
    ctx.fill();
  }
  // Subtle fleet lettering
  ctx.fillStyle = '#1e3a8a';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText('MUMBAI EXPRESS', 24, 152);
  ctx.fillStyle = '#475569';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('507 · AC', 428, 152);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cachedCityBusTex = tex;
  return tex;
}

let cachedCoachBusTex: THREE.CanvasTexture | null = null;
function getCoachBusSideTexture(): THREE.CanvasTexture {
  if (cachedCoachBusTex) return cachedCoachBusTex;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 512, 192);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 128, 512, 64);
  // Dark tinted panoramic coach glass strip
  const g = ctx.createLinearGradient(0, 18, 0, 102);
  g.addColorStop(0, '#334155');
  g.addColorStop(0.5, '#0f172a');
  g.addColorStop(1, '#1e293b');
  ctx.fillStyle = g;
  ctx.fillRect(14, 18, 484, 82);
  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 4;
  ctx.strokeRect(14, 18, 484, 82);
  for (let x = 76; x < 490; x += 62) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x, 18, 5, 82);
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 114, 512, 10);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 174, 512, 18);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cachedCoachBusTex = tex;
  return tex;
}

let busSpawnToggle = 0;

function addWheelPair(
  parent: THREE.Group,
  wheels: THREE.Object3D[],
  frontSteerPivots: THREE.Object3D[],
  zPos: number,
  xHalfTrack: number,
  radius: number,
  width: number,
  isFront: boolean,
  sportAlloy = false,
): void {
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * xHalfTrack, radius, zPos);
    const wheel = createWheelAssembly(radius, width, sportAlloy);
    pivot.add(wheel);
    parent.add(pivot);
    wheels.push(wheel);
    if (isFront) frontSteerPivots.push(pivot);
  }
}

function addWingMirrors(
  parent: THREE.Group,
  halfWidth: number,
  yPos: number,
  zPos: number,
  mat: THREE.Material,
): void {
  const { bumperTrim: MAT_BUMPER } = getSharedVehiclePbrMaterials();
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.04, 0.05), MAT_BUMPER);
    arm.position.set(side * (halfWidth + 0.04), yPos, zPos);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.11), mat);
    cap.position.set(side * (halfWidth + 0.12), yPos + 0.02, zPos - 0.02);
    parent.add(arm, cap);
  }
}

let truckVariantToggle = 0;

function batchVehicleModel(model: BuiltVehicleModel): BuiltVehicleModel {
  const skipObjects = new Set<THREE.Object3D>();
  for (const w of model.wheels) skipObjects.add(w);
  for (const p of model.frontSteerPivots) skipObjects.add(p);
  if (model.wavingArm) skipObjects.add(model.wavingArm);

  const skipMaterials = new Set<THREE.Material>();
  skipMaterials.add(model.headlights);
  if (model.brakeLights) skipMaterials.add(model.brakeLights);
  if (model.policeLightBar) {
    skipMaterials.add(model.policeLightBar.red);
    skipMaterials.add(model.policeLightBar.blue);
  }

  mergeStaticMeshesByMaterial(model.group, { skipObjects, skipMaterials });

  // Also merge identical-material sub-meshes inside each wheel group so spinning wheels stay intact with fewer draw calls
  for (const w of model.wheels) {
    if (w instanceof THREE.Group) {
      mergeStaticMeshesByMaterial(w, { skipMaterials });
    }
  }
  return model;
}

export function createVehicleModel(kind: VehicleKind): BuiltVehicleModel {
  return batchVehicleModel(buildVehicleModel(kind));
}

function buildVehicleModel(kind: VehicleKind): BuiltVehicleModel {
  if (kind === 'blue_coupe') return buildHypercarModel();
  if (kind === 'motorcycle') return buildBlazeMotorcycleModel();
  if (kind === 'yellow_suv') return buildOrangePickupModel();
  if (kind === 'police') return buildPolicePatrolModel();
  if (kind === 'red_suv') return buildTharOffroaderModel();
  if (kind === 'taxi') return buildAmbassadorTaxiModel();
  if (kind === 'vip_suv') return buildGarlandLuxurySedanModel();
  if (kind === 'truck') {
    return truckVariantToggle++ % 2 === 0
      ? buildTarpaulinLorryModel()
      : buildContainerSemiTruckModel();
  }

  const {
    tire: MAT_TIRE,
    rimAlloy: MAT_RIM,
    interior: MAT_INTERIOR,
    glassLaminated: MAT_GLASS,
    glassSmoked: MAT_SMOKED_GLASS,
    bumperTrim: MAT_BUMPER,
    chrome: MAT_CHROME,
    plateYellow: MAT_PLATE_YELLOW,
    plateWhite: MAT_PLATE_WHITE,
  } = getSharedVehiclePbrMaterials();
  const group = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  const frontSteerPivots: THREE.Object3D[] = [];
  const headlights = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
  const brakeLights = new THREE.MeshBasicMaterial({ color: 0xdc2626 });

  if (kind === ('__legacy_blue_coupe__' as VehicleKind)) {
    addContactShadow(group, 2.38, 5.15);
    // Authentic metallic Estoril / royal blue BMW clearcoat with flake normal & lacquer orange-peel PBR!
    const paintMat = createAutomotivePaintMaterial(0x1452f0, 'metallic_clearcoat', {
      envMapIntensity: 1.95,
    });
    const darkTrim = MAT_BUMPER;
    const exhaustBoreMat = new THREE.MeshBasicMaterial({ color: 0x07090d });

    // Build photorealistic procedural taillight, headlight, kidney grille & license plate textures
    const makeTaillightTex = (isRight: boolean) => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 128;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#220608';
      ctx.fillRect(0, 0, 256, 128);
      // Deep glossy crimson lower brake cluster with subtle horizontal LED/optic ribs
      const redG = ctx.createLinearGradient(0, 52, 0, 124);
      redG.addColorStop(0, '#c81e1e');
      redG.addColorStop(0.45, '#991b1b');
      redG.addColorStop(1, '#5c0c0c');
      ctx.fillStyle = redG;
      ctx.fillRect(6, 54, 244, 68);
      ctx.fillStyle = 'rgba(255, 160, 150, 0.28)';
      for (let ry = 60; ry < 118; ry += 10) ctx.fillRect(10, ry, 236, 3);
      // Upper band: crystal reverse inner + fluted amber turn outer
      const clearX = isRight ? 8 : 96;
      const ambX = isRight ? 164 : 8;
      const clG = ctx.createLinearGradient(0, 8, 0, 50);
      clG.addColorStop(0, '#f1f5f9');
      clG.addColorStop(1, '#94a3b8');
      ctx.fillStyle = clG;
      ctx.fillRect(clearX, 8, 150, 42);
      const amG = ctx.createLinearGradient(0, 8, 0, 50);
      amG.addColorStop(0, '#fb923c');
      amG.addColorStop(1, '#c2410c');
      ctx.fillStyle = amG;
      ctx.fillRect(ambX, 8, 84, 42);
      ctx.strokeStyle = 'rgba(15, 20, 28, 0.65)';
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, 248, 120);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const makeHeadlightTex = (isRight: boolean) => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 128;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#11161e';
      ctx.fillRect(0, 0, 256, 128);
      const ambX = isRight ? 178 : 6;
      const proj1X = isRight ? 66 : 118;
      const proj2X = isRight ? 132 : 186;
      // Amber fluted corner blinker
      const ag = ctx.createLinearGradient(ambX, 0, ambX + 72, 128);
      ag.addColorStop(0, '#fb923c');
      ag.addColorStop(1, '#b45309');
      ctx.fillStyle = ag;
      ctx.fillRect(ambX, 8, 72, 112);
      // Chrome twin projector reflector bowls + halo rings
      for (const px of [proj1X, proj2X]) {
        const rg = ctx.createRadialGradient(px, 64, 6, px, 64, 34);
        rg.addColorStop(0, '#ffffff');
        rg.addColorStop(0.55, '#cbd5e1');
        rg.addColorStop(1, '#334155');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(px, 64, 32, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(px, 64, 26, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(220,235,255,0.6)';
      ctx.lineWidth = 5;
      ctx.strokeRect(4, 4, 248, 120);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const makePlateTex = () => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 64;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, 256, 64);
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(0, 0, 26, 64);
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, 252, 60);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 30px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('MH01 M0046', 142, 43);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };

    // TRUE SMOOTH MULTI-STATION LOFTED 3D AUTOMOTIVE BODY (curved fenders, rounded bumpers, tumblehome, power hood!)
    // Each station: [z, halfWidthBottom, halfWidthMid, halfWidthShoulder, yBottom, yMid, yShoulder]
    const stations: Array<[number, number, number, number, number, number, number]> = [
      [-2.14, 0.72, 0.81, 0.74, 0.30, 0.56, 0.85], // rear bumper outer curve
      [-2.02, 0.83, 0.90, 0.83, 0.28, 0.58, 0.92], // rear bumper corner wrap
      [-1.72, 0.88, 0.94, 0.87, 0.27, 0.60, 0.95], // rear deck
      [-1.34, 0.90, 0.97, 0.89, 0.27, 0.62, 0.96], // flared rear quarter arch peak!
      [-0.75, 0.86, 0.91, 0.84, 0.26, 0.60, 0.94], // hip pinch into door
      [0.0,   0.85, 0.90, 0.83, 0.25, 0.59, 0.93], // door center
      [0.72,  0.86, 0.91, 0.84, 0.25, 0.59, 0.93], // front door / fender gill
      [1.34,  0.89, 0.95, 0.87, 0.26, 0.59, 0.91], // flared front fender arch peak!
      [1.78,  0.84, 0.89, 0.80, 0.26, 0.56, 0.84], // tapering front nose
      [2.05,  0.76, 0.81, 0.72, 0.27, 0.52, 0.75], // bumper corner curve
      [2.16,  0.64, 0.68, 0.61, 0.29, 0.48, 0.69], // rounded M3 nose center
    ];
    // Closed 10-point cross-section ring going CCW looking from +Z (outward normals!)
    const ringCount = 10;
    const positions: number[] = [];
    const indices: number[] = [];
    for (let s = 0; s < stations.length; s++) {
      const [z, wb, wm, ws, yb, ym, ys] = stations[s];
      const hoodCrown = z > 0.7 && z < 1.9 ? 0.032 : 0;
      const pts: Array<[number, number]> = [
        [0, yb],
        [wb, yb + 0.02],
        [wm, ym],
        [ws, ys],
        [ws * 0.48, ys + 0.028 + hoodCrown],
        [0, ys + 0.04 + hoodCrown],
        [-ws * 0.48, ys + 0.028 + hoodCrown],
        [-ws, ys],
        [-wm, ym],
        [-wb, yb + 0.02],
      ];
      for (const [px, py] of pts) positions.push(px, py, z);
    }
    for (let s = 0; s < stations.length - 1; s++) {
      for (let r = 0; r < ringCount; r++) {
        const rn = (r + 1) % ringCount;
        const a = s * ringCount + r;
        const b = s * ringCount + rn;
        const c = (s + 1) * ringCount + rn;
        const d = (s + 1) * ringCount + r;
        // Outward-facing winding: (b - a) x (c - a) points outward
        indices.push(a, b, c, a, c, d);
      }
    }
    // Cap rear (-Z) & front (+Z) faces outward
    const rearCenterIdx = positions.length / 3;
    positions.push(0, 0.58, stations[0][0]);
    for (let r = 0; r < ringCount; r++) {
      indices.push(rearCenterIdx, (r + 1) % ringCount, r);
    }
    const frontCenterIdx = positions.length / 3;
    const fBase = (stations.length - 1) * ringCount;
    positions.push(0, 0.5, stations[stations.length - 1][0]);
    for (let r = 0; r < ringCount; r++) {
      indices.push(frontCenterIdx, fBase + r, fBase + ((r + 1) % ringCount));
    }
    const bodyGeo = new THREE.BufferGeometry();
    bodyGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    bodyGeo.setIndex(indices);
    bodyGeo.computeVertexNormals();
    ensureBoxProjectedUVs(bodyGeo, 0.72);
    const lowerHull = new THREE.Mesh(bodyGeo, paintMat);
    lowerHull.castShadow = true;
    lowerHull.receiveShadow = true;

    // Subtle E46 M3 sculpted hood power-dome bulge seated flush along sloped hood
    const hoodBulgeGeo = new THREE.SphereGeometry(0.32, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
    ensureBoxProjectedUVs(hoodBulgeGeo, 0.72);
    const hoodBulge = new THREE.Mesh(hoodBulgeGeo, paintMat);
    hoodBulge.scale.set(1.05, 0.15, 1.65);
    hoodBulge.rotation.x = 0.14;
    hoodBulge.position.set(0, 0.92, 1.36);

    // Flared sculpted wheel arch wells (open-ended arch liner so PBR alloy rims & red calipers show cleanly!)
    const wellLinerMat = darkTrim.clone();
    wellLinerMat.side = THREE.DoubleSide;
    for (const sx of [-1, 1]) {
      for (const fz of [-1.34, 1.34]) {
        const well = new THREE.Mesh(
          new THREE.CylinderGeometry(0.395, 0.395, 0.28, 22, 1, true, 0, Math.PI),
          wellLinerMat,
        );
        well.rotation.z = Math.PI / 2;
        well.position.set(sx * 0.80, 0.355, fz);
        const wellBack = new THREE.Mesh(
          new THREE.CylinderGeometry(0.39, 0.39, 0.02, 20),
          darkTrim,
        );
        wellBack.rotation.z = Math.PI / 2;
        wellBack.position.set(sx * 0.67, 0.355, fz);
        const lip = new THREE.Mesh(
          new THREE.TorusGeometry(0.405, 0.04, 10, 24, Math.PI * 1.04),
          paintMat,
        );
        lip.rotation.y = Math.PI / 2;
        lip.rotation.x = -Math.PI * 0.02;
        lip.position.set(sx * 0.92, 0.355, fz);
        group.add(well, wellBack, lip);
      }
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.135, 1.96), paintMat);
      skirt.position.set(sx * 0.89, 0.285, 0);
      const gill = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.072, 0.24), darkTrim);
      gill.position.set(sx * 0.90, 0.77, 0.84);
      const gillBar = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.02, 0.2), MAT_CHROME);
      gillBar.position.set(sx * 0.902, 0.77, 0.84);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.036, 0.19), MAT_CHROME);
      handle.position.set(sx * 0.895, 0.81, -0.34);
      const mArm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 0.065), paintMat);
      mArm.position.set(sx * 0.85, 0.99, 0.56);
      const mCap = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 10), paintMat);
      mCap.scale.set(1.28, 0.66, 0.92);
      mCap.position.set(sx * 0.95, 1.01, 0.54);
      group.add(skirt, gill, gillBar, handle, mArm, mCap);
    }

    // Detailed interior visible through smoked glass (bucket seats, headrests, dash, console, steering wheel)
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.22, 0.38), MAT_INTERIOR);
    dash.position.set(0, 0.93, 0.46);
    const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 1.12), MAT_INTERIOR);
    consoleBox.position.set(0, 0.76, -0.04);
    const steerWheel = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.022, 8, 18), darkTrim);
    steerWheel.position.set(-0.34, 1.02, 0.34);
    steerWheel.rotation.x = 0.42;
    group.add(dash, consoleBox, steerWheel);
    for (const sx of [-0.34, 0.34]) {
      const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 0.12), MAT_INTERIOR);
      seatBack.position.set(sx, 1.0, -0.14);
      seatBack.rotation.x = -0.22;
      const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.12, 0.09), MAT_INTERIOR);
      headrest.position.set(sx, 1.24, -0.21);
      group.add(seatBack, headrest);
    }

    // Smooth upward-curving coupe roof dome flush on all 4 pillar tops (guaranteed outward normals!)
    const roofGeo = new THREE.BoxGeometry(1.26, 0.055, 1.18, 10, 1, 8);
    const rPos = roofGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < rPos.count; i++) {
      const rx = rPos.getX(i) / 0.63;
      const rz = rPos.getZ(i) / 0.59;
      const dome = Math.max(0, 1 - rx * rx) * 0.052 + Math.max(0, 1 - rz * rz) * 0.025;
      rPos.setY(i, rPos.getY(i) + dome);
    }
    roofGeo.computeVertexNormals();
    ensureBoxProjectedUVs(roofGeo, 0.72);
    const roofCap = new THREE.Mesh(roofGeo, paintMat);
    roofCap.position.set(0, 1.365, -0.21);
    roofCap.castShadow = true;
    roofCap.receiveShadow = true;

    const frontGlassMat = MAT_SMOKED_GLASS.clone();
    frontGlassMat.side = THREE.DoubleSide;

    // Front windshield spanning (0.93, 0.90) -> (1.37, 0.34) flush against A-pillars & roof
    const frontGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.32, 0.72), frontGlassMat);
    frontGlass.position.set(0, 1.15, 0.62);
    frontGlass.rotation.x = -0.904;

    // Rear fastback glass spanning (1.37, -0.76) -> (0.94, -1.46) flush against C-pillars & roof
    const rearGlass = new THREE.Mesh(new THREE.PlaneGeometry(1.28, 0.83), frontGlassMat);
    rearGlass.position.set(0, 1.155, -1.11);
    rearGlass.rotation.x = -2.13;

    // Exact endpoint-to-endpoint flush A/B/C pillars + smoked side windows (zero gaps!)
    const upVec = new THREE.Vector3(0, 1, 0);
    const addPillarStrut = (
      ax: number, ay: number, az: number,
      bx: number, by: number, bz: number,
      w: number, d: number,
      mat: THREE.Material,
    ) => {
      const a = new THREE.Vector3(ax, ay, az);
      const b = new THREE.Vector3(bx, by, bz);
      const len = a.distanceTo(b);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, len, d), mat);
      mesh.position.addVectors(a, b).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(upVec, b.clone().sub(a).normalize());
      group.add(mesh);
    };
    for (const sx of [-1, 1]) {
      const winGeo = new THREE.BufferGeometry();
      const verts = new Float32Array([
        sx * 0.81, 0.94, -1.44,
        sx * 0.61, 1.365, -0.76,
        sx * 0.61, 1.365, 0.34,
        sx * 0.81, 0.94, -1.44,
        sx * 0.61, 1.365, 0.34,
        sx * 0.81, 0.94, 0.90,
      ]);
      winGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
      winGeo.computeVertexNormals();
      group.add(new THREE.Mesh(winGeo, frontGlassMat));

      addPillarStrut(sx * 0.60, 1.375, 0.34, sx * 0.79, 0.94, 0.90, 0.075, 0.065, paintMat);
      addPillarStrut(sx * 0.61, 1.36, -0.18, sx * 0.795, 0.935, -0.18, 0.04, 0.068, darkTrim);
      addPillarStrut(sx * 0.595, 1.372, -0.76, sx * 0.765, 0.935, -1.43, 0.095, 0.08, paintMat);
      addPillarStrut(sx * 0.605, 1.37, -0.76, sx * 0.605, 1.37, 0.34, 0.05, 0.05, paintMat);
    }

    // Subtle M3 trunk deck lip spoiler & shark-fin roof antenna
    const trunkLip = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.048, 0.14), paintMat);
    trunkLip.position.set(0, 0.935, -2.01);
    trunkLip.rotation.x = 0.22;
    const sharkFin = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.11, 6), paintMat);
    sharkFin.scale.set(0.45, 1, 1.85);
    sharkFin.position.set(0, 1.465, -0.62);

    // Front M3 lower mesh air dam, splitter, fog lights & twin chrome kidney grilles seated flush on curved nose
    const frontIntake = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.165, 0.08), darkTrim);
    frontIntake.position.set(0, 0.36, 2.145);
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.045, 0.12), paintMat);
    splitter.position.set(0, 0.285, 2.125);
    for (const sx of [-0.18, 0.18]) {
      const kidneyRim = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.135, 0.06), MAT_CHROME);
      kidneyRim.position.set(sx, 0.575, 2.155);
      const kidneyCore = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 0.07), darkTrim);
      kidneyCore.position.set(sx, 0.575, 2.162);
      for (const slatX of [-0.065, -0.022, 0.022, 0.065]) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(0.013, 0.095, 0.078), MAT_CHROME);
        slat.position.set(sx + slatX, 0.575, 2.166);
        group.add(slat);
      }
      group.add(kidneyRim, kidneyCore);
    }

    // Photorealistic clearcoat polycarbonate projector headlights + E46 M3 wraparound taillights
    const plateTex = makePlateTex();
    const plateMat = new THREE.MeshPhysicalMaterial({
      map: plateTex,
      roughness: 0.28,
      metalness: 0.14,
      clearcoat: 0.55,
      clearcoatRoughness: 0.12,
    });
    for (const sx of [-1, 1]) {
      const isRight = sx > 0;
      const hlMat = new THREE.MeshPhysicalMaterial({
        map: makeHeadlightTex(isRight),
        roughness: 0.06,
        metalness: 0.2,
        clearcoat: 1.0,
        clearcoatRoughness: 0.02,
        ior: 1.54,
        envMapIntensity: 1.9,
        emissive: new THREE.Color(0xfffbeb),
        emissiveIntensity: 0.24,
      });
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.125, 0.08), hlMat);
      hl.position.set(sx * 0.49, 0.575, 2.135);
      hl.rotation.y = sx * -0.26;
      const fog = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.065, 14), MAT_CHROME);
      fog.rotation.x = Math.PI / 2;
      fog.position.set(sx * 0.52, 0.37, 2.115);
      group.add(hl, fog);

      const tlMat = new THREE.MeshPhysicalMaterial({
        map: makeTaillightTex(isRight),
        roughness: 0.08,
        metalness: 0.18,
        clearcoat: 1.0,
        clearcoatRoughness: 0.025,
        ior: 1.52,
        envMapIntensity: 1.85,
        emissive: new THREE.Color(0x991b1b),
        emissiveIntensity: 0.42,
      });
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.185, 0.075), tlMat);
      tl.position.set(sx * 0.50, 0.72, -2.125);
      tl.rotation.y = sx * -0.14;
      group.add(tl);
    }

    // Rear black diffuser cutout, embossed MH plate, BMW roundel, M3 badge & hollow QUAD CHROME EXHAUST TIPS
    const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.14, 0.09), darkTrim);
    diffuser.position.set(0, 0.325, -2.135);
    for (const ex of [-0.34, -0.23, 0.23, 0.34]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.046, 0.24, 16), MAT_CHROME);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(ex, 0.325, -2.21);
      const bore = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.25, 12), exhaustBoreMat);
      bore.rotation.x = Math.PI / 2;
      bore.position.set(ex, 0.325, -2.216);
      group.add(pipe, bore);
    }
    const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.125, 0.055), plateMat);
    rearPlate.position.set(0, 0.675, -2.135);
    const roundelRim = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.03, 16), MAT_CHROME);
    roundelRim.rotation.x = Math.PI / 2;
    roundelRim.position.set(0, 0.81, -2.128);
    const roundelBlue = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.034, 16), paintMat);
    roundelBlue.rotation.x = Math.PI / 2;
    roundelBlue.position.set(0, 0.81, -2.13);
    const m3Badge = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.032, 0.03), MAT_CHROME);
    m3Badge.position.set(0.42, 0.835, -2.125);

    // 10-spoke brushed silver CSL/M3 alloys flush inside flared sculpted M3 fenders
    addWheelPair(group, wheels, frontSteerPivots, 1.34, 0.825, 0.35, 0.22, true, true);
    addWheelPair(group, wheels, frontSteerPivots, -1.34, 0.835, 0.36, 0.24, false, true);

    group.add(
      lowerHull,
      hoodBulge,
      roofCap,
      frontGlass,
      rearGlass,
      trunkLip,
      sharkFin,
      frontIntake,
      splitter,
      diffuser,
      rearPlate,
      roundelRim,
      roundelBlue,
      m3Badge,
    );
    return { group, wheels, frontSteerPivots, headlights, brakeLights, paintMaterials: [paintMat] };
  }

  if (kind === ('__legacy_motorcycle__' as VehicleKind)) {
    addContactShadow(group, 1.0, 2.3);
    const bodyMat = createAutomotivePaintMaterial(0xdc2626, 'metallic_clearcoat');
    const helmetMat = createAutomotivePaintMaterial(0xf8fafc, 'gloss_solid');
    const jacketMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e293b,
      roughness: 0.76,
      sheen: 0.42,
      sheenRoughness: 0.7,
    });

    // Sculpted frame & contoured fuel tank + tail section
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 1.28), MAT_BUMPER);
    frame.position.set(0, 0.52, 0);
    const tank = new THREE.Mesh(
      extrudeSideProfile(
        [
          [-0.22, 0.72],
          [0.02, 0.98],
          [0.36, 0.94],
          [0.44, 0.74],
          [0.12, 0.68],
        ],
        0.34,
        0.04,
      ),
      bodyMat,
    );
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.13, 0.68), MAT_TIRE);
    seat.position.set(0, 0.77, -0.35);
    const tailCowl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.32), bodyMat);
    tailCowl.position.set(0, 0.82, -0.78);
    tailCowl.rotation.x = 0.22;

    const engine = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.32, 0.44), MAT_CHROME);
    engine.position.set(0, 0.42, 0.04);
    for (const side of [-0.18, 0.18]) {
      const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.052, 0.92, 10), MAT_CHROME);
      exhaust.rotation.x = Math.PI / 2 - 0.08;
      exhaust.position.set(side, 0.32, -0.46);
      group.add(exhaust);
    }

    const forkPivot = new THREE.Group();
    forkPivot.position.set(0, 0.32, 0.74);
    for (const sx of [-0.09, 0.09]) {
      const forkTube = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.78, 8), MAT_CHROME);
      forkTube.position.set(sx, 0.36, -0.05);
      forkTube.rotation.x = -0.32;
      forkPivot.add(forkTube);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.72, 8), MAT_CHROME);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 0.72, -0.14);
    const fenderFront = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.16, 12, 1, false, -0.9, 1.8), bodyMat);
    fenderFront.rotation.z = Math.PI / 2;
    const headLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.1, 14), headlights);
    headLamp.rotation.x = Math.PI / 2;
    headLamp.position.set(0, 0.56, 0.08);
    forkPivot.add(bar, fenderFront, headLamp);

    const frontWheel = createWheelAssembly(0.32, 0.13);
    forkPivot.add(frontWheel);
    wheels.push(frontWheel);
    frontSteerPivots.push(forkPivot);

    const rearWheel = createWheelAssembly(0.32, 0.15);
    rearWheel.position.set(0, 0.32, -0.74);
    wheels.push(rearWheel);

    // Helmeted rider silhouette gripping handlebars
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.48, 0.24), jacketMat);
    torso.position.set(0, 1.15, -0.25);
    torso.rotation.x = 0.38;
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), helmetMat);
    helmet.position.set(0, 1.48, -0.14);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.1), MAT_GLASS);
    visor.position.set(0, 1.47, -0.02);

    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.08), brakeLights);
    tail.position.set(0, 0.78, -0.94);

    group.add(frame, tank, seat, tailCowl, engine, forkPivot, rearWheel, torso, helmet, visor, tail);
    return { group, wheels, frontSteerPivots, headlights, brakeLights, paintMaterials: [bodyMat] };
  }

  if (kind === 'auto') {
    addContactShadow(group, 1.55, 2.85);
    const blackMat = createAutomotivePaintMaterial(0x16181e, 'obsidian_mirror');
    const yellowMat = createAutomotivePaintMaterial(0xfacc15, 'matte_vinyl');

    // Sculpted lower chassis + contoured nose fairing
    const hull = new THREE.Mesh(
      extrudeSideProfile(
        [
          [-1.22, 0.28],
          [-1.18, 0.92],
          [-0.45, 0.98],
          [-0.2, 0.48],
          [0.42, 0.48],
          [0.62, 1.04],
          [1.04, 0.96],
          [1.24, 0.58],
          [1.2, 0.28],
        ],
        1.26,
        0.04,
      ),
      blackMat,
    );
    hull.castShadow = true;

    // Arched Mumbai Kaali-Peeli canvas canopy
    const canopy = new THREE.Mesh(
      extrudeSideProfile(
        [
          [-1.18, 0.94],
          [-1.12, 1.62],
          [-0.85, 1.78],
          [0.52, 1.76],
          [0.72, 1.6],
          [0.66, 1.48],
          [-0.95, 1.5],
          [-1.02, 0.94],
        ],
        1.28,
        0.03,
      ),
      yellowMat,
    );
    canopy.castShadow = true;

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.52, 0.06), MAT_GLASS);
    windshield.position.set(0, 1.28, 0.79);
    windshield.rotation.x = -0.26;

    const frontFender = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.22, 12, 1, false, -0.7, 1.4), blackMat);
    frontFender.rotation.z = Math.PI / 2;
    frontFender.position.set(0, 0.28, 0.98);

    const headLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12), headlights);
    headLamp.rotation.x = Math.PI / 2;
    headLamp.position.set(0, 0.78, 1.24);

    for (const sx of [-0.46, 0.46]) {
      const turn = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.06), MAT_AMBER);
      turn.position.set(sx, 0.84, 1.18);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.06), brakeLights);
      tail.position.set(sx, 0.62, -1.24);
      group.add(turn, tail);
    }

    const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.13, 0.04), MAT_PLATE_YELLOW);
    rearPlate.position.set(0, 0.56, -1.25);

    addWingMirrors(group, 0.56, 1.28, 0.78, MAT_BUMPER);

    const frontPivot = new THREE.Group();
    frontPivot.position.set(0, 0.25, 0.98);
    const fw = createWheelAssembly(0.25, 0.14);
    frontPivot.add(fw);
    wheels.push(fw);
    frontSteerPivots.push(frontPivot);

    addWheelPair(group, wheels, frontSteerPivots, -0.82, 0.6, 0.25, 0.16, false);
    group.add(hull, canopy, windshield, frontFender, headLamp, rearPlate, frontPivot);
    return { group, wheels, frontSteerPivots, headlights, brakeLights, paintMaterials: [blackMat] };
  }

  if (kind === 'bus') {
    addContactShadow(group, 2.75, 9.2);
    const isCoach = (busSpawnToggle++ % 3) === 2;
    const bodyBaseMat = createAutomotivePaintMaterial(
      isCoach ? 0xfacc15 : 0xf8fafc,
      'satin_commercial',
    );
    const sideLiveryMat = new THREE.MeshPhysicalMaterial({
      map: isCoach ? getCoachBusSideTexture() : getCityBusSideTexture(),
      roughness: 1.0,
      roughnessMap: getBusSideRoughnessTexture(isCoach),
      metalness: 0.16,
      clearcoat: 0.78,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.55,
      side: THREE.DoubleSide,
    });
    const acPodMat = createAutomotivePaintMaterial(0xe2e8f0, 'satin_commercial', { roughness: 0.46 });

    // Clean full-size transit bus hull: outer X ∈ [-1.19, 1.19], Z ∈ [-4.24, 4.24], Y ∈ [0.44, 3.08]
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.38, 2.64, 8.48), bodyBaseMat);
    body.position.set(0, 1.76, 0);
    body.castShadow = true;

    // Textured left & right side livery + panoramic gridded passenger windows (clearly outside ±1.19!)
    const sidePanelGeo = new THREE.PlaneGeometry(8.38, 2.54);
    const sideL = new THREE.Mesh(sidePanelGeo, sideLiveryMat);
    sideL.position.set(-1.21, 1.76, 0);
    sideL.rotation.y = -Math.PI / 2;
    const sideR = new THREE.Mesh(sidePanelGeo, sideLiveryMat);
    sideR.position.set(1.21, 1.76, 0);
    sideR.rotation.y = Math.PI / 2;

    // Front panoramic bus windshield & lower blue/yellow bumper accent (strictly outside +4.24!)
    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(2.24, 1.38, 0.08), MAT_GLASS);
    frontGlass.position.set(0, 2.08, 4.25);
    const frontBrow = new THREE.Mesh(
      new THREE.BoxGeometry(2.24, 0.34, 0.09),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.4 }),
    );
    frontBrow.position.set(0, 2.86, 4.25);
    const destSign = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.2, 0.1), MAT_AMBER);
    destSign.position.set(0, 2.86, 4.265);

    const frontAccent = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.44, 0.1),
      new THREE.MeshStandardMaterial({ color: isCoach ? 0xeab308 : 0x1d4ed8, roughness: 0.35 }),
    );
    frontAccent.position.set(0, 0.88, 4.25);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.26, 0.11), MAT_BUMPER);
    grille.position.set(0, 0.64, 4.26);

    // Rear engine bay glass + louver grille + LED route box + plate + chevron strip + bumper (strictly outside -4.24!)
    const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.88, 0.08), MAT_GLASS);
    rearGlass.position.set(0, 2.34, -4.25);
    const rearRouteBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.18, 0.09),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.4 }),
    );
    rearRouteBox.position.set(0, 2.91, -4.25);
    const rearDestSign = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.12, 0.1), MAT_AMBER);
    rearDestSign.position.set(0, 2.91, -4.262);
    const rearAccent = new THREE.Mesh(
      new THREE.BoxGeometry(2.38, 0.16, 0.09),
      new THREE.MeshStandardMaterial({ color: isCoach ? 0xeab308 : 0x1d4ed8, roughness: 0.38 }),
    );
    rearAccent.position.set(0, 1.72, -4.25);
    const engineVent = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.48, 0.08), MAT_BUMPER);
    engineVent.position.set(0, 1.04, -4.255);
    for (let lv = 0; lv < 4; lv++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.032, 0.095), acPodMat);
      slat.position.set(0, 0.88 + lv * 0.105, -4.26);
      group.add(slat);
    }
    const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.15, 0.08), MAT_PLATE_YELLOW);
    rearPlate.position.set(0, 1.44, -4.26);
    const safetyStrip = new THREE.Mesh(
      new THREE.BoxGeometry(2.32, 0.065, 0.09),
      new THREE.MeshBasicMaterial({ color: 0xef4444 }),
    );
    safetyStrip.position.set(0, 0.72, -4.26);
    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.24, 0.14), MAT_BUMPER);
    rearBumper.position.set(0, 0.54, -4.27);
    for (const sx of [-0.98, 0.98]) {
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.26, 0.04), MAT_TIRE);
      flap.position.set(sx, 0.29, -4.18);
      group.add(flap);
    }

    for (const podZ of [-1.7, 1.5]) {
      const acPod = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.22, 2.2), acPodMat);
      acPod.position.set(0, 3.19, podZ);
      group.add(acPod);
    }

    addWingMirrors(group, 1.22, 2.2, 4.24, MAT_BUMPER);
    for (const sx of [-0.94, 0.94]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.09), headlights);
      hl.position.set(sx, 0.72, 4.28);
      const tlPod = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.52, 0.08), MAT_BUMPER);
      tlPod.position.set(sx, 1.12, -4.255);
      const tlRed = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.095), brakeLights);
      tlRed.position.set(sx, 1.24, -4.265);
      const tlAmb = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.095), MAT_AMBER);
      tlAmb.position.set(sx, 1.05, -4.265);
      const tlRev = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.095), MAT_PLATE_WHITE);
      tlRev.position.set(sx, 0.92, -4.265);
      group.add(hl, tlPod, tlRed, tlAmb, tlRev);
    }

    addWheelPair(group, wheels, frontSteerPivots, 2.68, 1.12, 0.49, 0.3, true);
    addWheelPair(group, wheels, frontSteerPivots, -2.54, 1.12, 0.49, 0.34, false);
    if (isCoach) {
      addWheelPair(group, wheels, frontSteerPivots, -3.56, 1.12, 0.49, 0.3, false);
    }
    group.add(
      body,
      sideL,
      sideR,
      frontGlass,
      frontBrow,
      destSign,
      frontAccent,
      grille,
      rearGlass,
      rearRouteBox,
      rearDestSign,
      rearAccent,
      engineVent,
      rearPlate,
      safetyStrip,
      rearBumper,
    );
    return { group, wheels, frontSteerPivots, headlights, brakeLights, paintMaterials: [bodyBaseMat] };
  }

  if (kind === 'van') {
    addContactShadow(group, 2.1, 4.7);
    const whiteMat = createAutomotivePaintMaterial(0xf4f6f9, 'satin_commercial');
    // Clean boxy white cargo hull (NO bevel swallowing!)
    // Rear cargo box: X ∈ [-0.93, 0.93], Z ∈ [-2.18, 1.18], Y ∈ [0.36, 2.02]
    const cargoBody = new THREE.Mesh(new THREE.BoxGeometry(1.86, 1.66, 3.36), whiteMat);
    cargoBody.position.set(0, 1.19, -0.5);
    cargoBody.castShadow = true;
    const frontHood = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.64, 1.04), whiteMat);
    frontHood.position.set(0, 0.68, 1.66);
    frontHood.castShadow = true;
    const frontCabRoof = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.96, 0.62), whiteMat);
    frontCabRoof.position.set(0, 1.5, 1.38);
    frontCabRoof.rotation.x = -0.56;
    frontCabRoof.castShadow = true;

    // Front cabin side glass & windshield (strictly outside body!)
    const cabGlass = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.56, 0.88), MAT_GLASS);
    cabGlass.position.set(0, 1.48, 0.86);
    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.72, 0.08), MAT_GLASS);
    frontGlass.position.set(0, 1.56, 1.695);
    frontGlass.rotation.x = -0.56;

    // Rear cargo double-door seam, twin tinted rear windows, hinges, handle, 3rd brake light & step bumper
    const rearSeam = new THREE.Mesh(new THREE.BoxGeometry(0.036, 1.52, 0.05), MAT_BUMPER);
    rearSeam.position.set(0, 1.21, -2.195);
    const thirdBrake = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.055, 0.06), brakeLights);
    thirdBrake.position.set(0, 1.93, -2.195);
    for (const sx of [-0.42, 0.42]) {
      const rWin = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.46, 0.05), MAT_GLASS);
      rWin.position.set(sx, 1.56, -2.192);
      const rTrim = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.52, 0.04), MAT_BUMPER);
      rTrim.position.set(sx, 1.56, -2.185);
      const hingeT = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.06), MAT_BUMPER);
      hingeT.position.set(sx * 2.1, 1.68, -2.195);
      const hingeB = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.06), MAT_BUMPER);
      hingeB.position.set(sx * 2.1, 0.72, -2.195);
      group.add(rTrim, rWin, hingeT, hingeB);
    }
    const doorHandle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.045, 0.06), MAT_BUMPER);
    doorHandle.position.set(-0.14, 1.02, -2.198);
    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.16, 0.16), MAT_BUMPER);
    rearBumper.position.set(0, 0.42, -2.22);
    const slidingRail = new THREE.Mesh(new THREE.BoxGeometry(1.89, 0.045, 1.48), MAT_BUMPER);
    slidingRail.position.set(0, 1.16, -0.78);
    const sideTrim = new THREE.Mesh(new THREE.BoxGeometry(1.89, 0.09, 3.28), MAT_BUMPER);
    sideTrim.position.set(0, 0.62, -0.5);

    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.24, 0.08), MAT_BUMPER);
    grille.position.set(0, 0.72, 2.185);
    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.16, 0.12), MAT_BUMPER);
    frontBumper.position.set(0, 0.42, 2.19);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.05), MAT_PLATE_WHITE);
    plate.position.set(0, 0.5, 2.21);
    const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.125, 0.05), MAT_PLATE_WHITE);
    rearPlate.position.set(-0.42, 0.86, -2.196);

    addWingMirrors(group, 0.94, 1.32, 1.42, MAT_BUMPER);
    for (const sx of [-0.74, 0.74]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.08), headlights);
      hl.position.set(sx, 0.74, 2.185);
      const tlPod = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.44, 0.07), MAT_BUMPER);
      tlPod.position.set(sx * 1.07, 0.88, -2.192);
      const tlRed = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.24, 0.08), brakeLights);
      tlRed.position.set(sx * 1.07, 0.96, -2.2);
      const tlAmb = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.08), MAT_AMBER);
      tlAmb.position.set(sx * 1.07, 0.75, -2.2);
      group.add(hl, tlPod, tlRed, tlAmb);
    }

    addWheelPair(group, wheels, frontSteerPivots, 1.42, 0.86, 0.35, 0.24, true);
    addWheelPair(group, wheels, frontSteerPivots, -1.36, 0.86, 0.35, 0.24, false);
    group.add(
      cargoBody,
      frontHood,
      frontCabRoof,
      cabGlass,
      frontGlass,
      rearSeam,
      thirdBrake,
      doorHandle,
      rearBumper,
      slidingRail,
      sideTrim,
      grille,
      frontBumper,
      plate,
      rearPlate,
    );
    return { group, wheels, frontSteerPivots, headlights, brakeLights, paintMaterials: [whiteMat] };
  }

  if (kind === 'ambulance') {
    addContactShadow(group, 2.35, 5.4);
    const whiteMat = createAutomotivePaintMaterial(0xf8fafc, 'satin_commercial');
    const crimsonMat = createAutomotivePaintMaterial(0xdc2626, 'gloss_solid');
    const red = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const blue = new THREE.MeshBasicMaterial({ color: 0x3b82f6 });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.24, 5.05), MAT_BUMPER);
    chassis.position.set(0, 0.38, 0);
    const cab = new THREE.Mesh(
      extrudeSideProfile(
        [
          [0.95, 0.42],
          [0.95, 2.18],
          [1.62, 2.14],
          [2.16, 1.4],
          [2.52, 1.12],
          [2.52, 0.42],
        ],
        1.94,
        0.05,
      ),
      whiteMat,
    );
    cab.castShadow = true;

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.68, 0.08), MAT_GLASS);
    windshield.position.set(0, 1.72, 1.9);
    windshield.rotation.x = -0.62;

    const boxBody = new THREE.Mesh(new THREE.BoxGeometry(2.06, 1.94, 3.48), whiteMat);
    boxBody.position.set(0, 1.48, -0.78);
    boxBody.castShadow = true;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.24, 3.5), crimsonMat);
    stripe.position.set(0, 1.12, -0.78);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.18, 0.58), crimsonMat);
    crossH.position.set(0, 1.76, -0.78);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.58, 0.18), crimsonMat);
    crossV.position.set(0, 1.76, -0.78);

    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.28, 0.08), MAT_BUMPER);
    grille.position.set(0, 0.78, 2.54);
    const rBar = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.16, 0.24), red);
    rBar.position.set(-0.34, 2.52, 0.72);
    const bBar = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.16, 0.24), blue);
    bBar.position.set(0.34, 2.52, 0.72);

    addWingMirrors(group, 0.98, 1.48, 1.8, MAT_BUMPER);
    for (const sx of [-0.72, 0.72]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.08), headlights);
      hl.position.set(sx, 0.78, 2.54);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.08), brakeLights);
      tl.position.set(sx, 0.92, -2.54);
      group.add(hl, tl);
    }

    addWheelPair(group, wheels, frontSteerPivots, 1.68, 0.96, 0.38, 0.25, true);
    addWheelPair(group, wheels, frontSteerPivots, -1.55, 0.96, 0.38, 0.26, false);
    group.add(chassis, cab, windshield, boxBody, stripe, crossH, crossV, grille, rBar, bBar);
    return { group, wheels, frontSteerPivots, headlights, brakeLights, policeLightBar: { red, blue }, paintMaterials: [whiteMat] };
  }

  if (kind === 'fire_truck') {
    addContactShadow(group, 2.75, 8.2);
    const fireRed = createAutomotivePaintMaterial(0xb91c1c, 'metallic_clearcoat');
    const shutterMat = new THREE.MeshPhysicalMaterial({
      color: 0xd1d5db,
      roughness: 0.28,
      metalness: 0.88,
      anisotropy: 0.65,
      envMapIntensity: 1.55,
    });
    const red = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const blue = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.38, 0.34, 7.6), MAT_BUMPER);
    chassis.position.set(0, 0.54, 0);
    const cab = new THREE.Mesh(
      extrudeSideProfile(
        [
          [1.52, 0.56],
          [1.52, 2.74],
          [3.38, 2.74],
          [3.68, 2.28],
          [3.72, 0.56],
        ],
        2.36,
        0.06,
      ),
      fireRed,
    );
    cab.castShadow = true;

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.82, 0.1), MAT_GLASS);
    windshield.position.set(0, 2.1, 3.68);
    windshield.rotation.x = -0.15;
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.42, 0.1), MAT_CHROME);
    grille.position.set(0, 1.04, 3.74);

    const rearTank = new THREE.Mesh(new THREE.BoxGeometry(2.38, 1.92, 5.18), fireRed);
    rearTank.position.set(0, 1.66, -1.16);
    rearTank.castShadow = true;
    const shutters = new THREE.Mesh(new THREE.BoxGeometry(2.42, 1.18, 3.92), shutterMat);
    shutters.position.set(0, 1.54, -1.16);

    // Turntable aerial ladder + water cannon nozzle
    const turntable = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.78, 0.24, 14), MAT_BUMPER);
    turntable.position.set(0, 2.72, -2.5);
    const ladderBase = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.22, 5.7), MAT_RIM);
    ladderBase.position.set(0, 2.84, -0.9);
    ladderBase.rotation.x = -0.06;
    const ladderRails = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.2, 5.4), shutterMat);
    ladderRails.position.set(0, 3.04, -0.82);
    ladderRails.rotation.x = -0.06;

    const rBar = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.16, 0.26), red);
    rBar.position.set(-0.44, 2.84, 3.16);
    const bBar = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.16, 0.26), blue);
    bBar.position.set(0.44, 2.84, 3.16);

    addWingMirrors(group, 1.2, 2.08, 3.55, MAT_BUMPER);
    for (const sx of [-0.88, 0.88]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.08), headlights);
      hl.position.set(sx, 0.94, 3.74);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.08), brakeLights);
      tl.position.set(sx, 0.96, -3.76);
      group.add(hl, tl);
    }

    addWheelPair(group, wheels, frontSteerPivots, 2.45, 1.12, 0.48, 0.28, true);
    addWheelPair(group, wheels, frontSteerPivots, -1.45, 1.12, 0.48, 0.3, false);
    addWheelPair(group, wheels, frontSteerPivots, -2.75, 1.12, 0.48, 0.3, false);
    group.add(
      chassis,
      cab,
      windshield,
      grille,
      rearTank,
      shutters,
      turntable,
      ladderBase,
      ladderRails,
      rBar,
      bBar,
    );
    return { group, wheels, frontSteerPivots, headlights, brakeLights, policeLightBar: { red, blue }, paintMaterials: [fireRed] };
  }

  // VIP Black Escort SUV fallthrough with ExtrudeGeometry silhouette
  const isTaxi = false;
  const isPolice = false;
  const isVipSuv = false;
  const isVipEscort = kind === 'vip_escort';
  const isSuv = true;
  const primaryColor = 0x16181f;

  const paintMat = createAutomotivePaintMaterial(
    primaryColor,
    isVipEscort || isTaxi ? 'obsidian_mirror' : 'metallic_clearcoat',
  );
  const roofMat = createAutomotivePaintMaterial(
    isTaxi ? 0xfacc15 : isPolice ? 0x1d4ed8 : primaryColor,
    isTaxi ? 'gloss_solid' : 'metallic_clearcoat',
  );

  const width = isSuv ? 1.86 : 1.68;
  const bodyLen = isSuv ? 4.26 : 3.96;
  const wheelR = isSuv ? 0.38 : 0.33;
  addContactShadow(group, width * 1.18, bodyLen * 1.08);

  const halfL = bodyLen * 0.5;
  const sidePts: Array<[number, number]> = isSuv
    ? [
        [-halfL, 0.34],
        [-halfL + 0.04, 1.08],
        [-halfL + 0.26, 1.64], // Crisp upright SUV tailgate
        [0.48, 1.66],          // Flat roofline
        [1.06, 1.12],          // Raked A-pillar windshield
        [halfL - 0.14, 1.04],  // Muscular hood edge
        [halfL, 0.72],
        [halfL - 0.04, 0.34],
      ]
    : [
        [-halfL, 0.3],
        [-halfL + 0.05, 0.9],
        [-halfL + 0.55, 0.98], // Classic 3-box sedan boot deck
        [-0.95, 1.44],         // Fastback C-pillar
        [0.36, 1.46],          // Sedan cabin crown
        [0.92, 0.98],          // Raked windshield
        [halfL - 0.1, 0.88],   // Sloped bonnet
        [halfL, 0.56],
        [halfL - 0.04, 0.3],
      ];

  const mainShell = new THREE.Mesh(extrudeSideProfile(sidePts, width, 0.055), paintMat);
  mainShell.castShadow = true;

  // Contrasting lower rocker cladding + skid bumpers
  const lowerTrim = new THREE.Mesh(new THREE.BoxGeometry(width + 0.02, 0.2, bodyLen + 0.04), MAT_BUMPER);
  lowerTrim.position.set(0, 0.36, 0);

  // Recessed tinted glasshouse (windshield, side windows, rear glass)
  const glassSide = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.015, isSuv ? 0.44 : 0.38, isSuv ? 2.15 : 1.56),
    MAT_GLASS,
  );
  glassSide.position.set(0, isSuv ? 1.36 : 1.19, isSuv ? -0.42 : -0.32);

  const windshield = new THREE.Mesh(
    new THREE.BoxGeometry(width - 0.22, isSuv ? 0.58 : 0.54, 0.06),
    MAT_GLASS,
  );
  windshield.position.set(0, isSuv ? 1.36 : 1.18, isSuv ? 0.82 : 0.65);
  windshield.rotation.x = -0.82;

  const rearGlass = new THREE.Mesh(
    new THREE.BoxGeometry(width - 0.28, isSuv ? 0.44 : 0.42, 0.06),
    MAT_GLASS,
  );
  rearGlass.position.set(0, isSuv ? 1.37 : 1.22, isSuv ? -2.04 : -1.31);
  rearGlass.rotation.x = isSuv ? 0.24 : 0.78;

  const roofAccent = new THREE.Mesh(
    new THREE.BoxGeometry(width - 0.26, 0.06, isSuv ? 2.0 : 1.28),
    roofMat,
  );
  roofAccent.position.set(0, isSuv ? 1.68 : 1.48, isSuv ? -0.65 : -0.32);

  const grille = new THREE.Mesh(new THREE.BoxGeometry(width * 0.54, 0.24, 0.07), MAT_BUMPER);
  grille.position.set(0, isSuv ? 0.72 : 0.62, halfL + 0.01);

  const chromeBar = new THREE.Mesh(new THREE.BoxGeometry(width * 0.58, 0.05, 0.08), MAT_CHROME);
  chromeBar.position.set(0, isSuv ? 0.84 : 0.72, halfL + 0.015);

  const frontPlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.44, 0.12, 0.04),
    isTaxi ? MAT_PLATE_YELLOW : MAT_PLATE_WHITE,
  );
  frontPlate.position.set(0, 0.48, halfL + 0.025);
  const rearPlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.44, 0.12, 0.04),
    isTaxi ? MAT_PLATE_YELLOW : MAT_PLATE_WHITE,
  );
  rearPlate.position.set(0, 0.54, -halfL - 0.02);

  addWingMirrors(group, width * 0.5, isSuv ? 1.14 : 1.0, isSuv ? 0.62 : 0.52, paintMat);

  for (const sx of [-width * 0.36, width * 0.36]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.13, 0.07), headlights);
    hl.position.set(sx, isSuv ? 0.8 : 0.68, halfL + 0.01);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.13, 0.07), brakeLights);
    tl.position.set(sx, isSuv ? 0.88 : 0.74, -halfL - 0.01);
    group.add(hl, tl);
  }

  let policeLightBar: BuiltVehicleModel['policeLightBar'];
  if (isSuv) {
    for (const sx of [-width * 0.35, width * 0.35]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 1.85), MAT_CHROME);
      rail.position.set(sx, 1.72, -0.65);
      group.add(rail);
    }
  }
  if (isTaxi) {
    const taxiSign = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.16, 0.24), MAT_PLATE_YELLOW);
    taxiSign.position.set(0, 1.56, 0.05);
    group.add(taxiSign);
  }
  let wavingArm: THREE.Object3D | undefined;
  if (isPolice || isVipEscort) {
    const red = new THREE.MeshBasicMaterial({ color: 0xef4444 });
    const blue = new THREE.MeshBasicMaterial({ color: 0x3b82f6 });
    const redMesh = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.22), red);
    redMesh.position.set(-0.28, 1.78, -0.15);
    const blueMesh = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.22), blue);
    blueMesh.position.set(0.28, 1.78, -0.15);
    const bullBar = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.26, 0.1), MAT_BUMPER);
    bullBar.position.set(0, 0.56, halfL + 0.09);
    group.add(redMesh, blueMesh, bullBar);
    if (isVipEscort) {
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.85, 6), MAT_CHROME);
      ant.position.set(-0.72, 2.08, -1.65);
      group.add(ant);
    }
    policeLightBar = { red, blue };
  }
  if (isVipSuv) {
    const red = new THREE.MeshBasicMaterial({ color: 0xf97316 });
    const blue = new THREE.MeshBasicMaterial({ color: 0x3b82f6 });
    const grilleRed = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.08), red);
    grilleRed.position.set(-0.22, 0.72, halfL + 0.04);
    const grilleBlue = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.08), blue);
    grilleBlue.position.set(0.22, 0.72, halfL + 0.04);
    policeLightBar = { red, blue };

    // Hood flagstaff + Tricolor VIP pennant
    const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.48, 6), MAT_CHROME);
    staff.position.set(0, 1.24, halfL - 0.18);
    const flagSaffron = new THREE.Mesh(
      new THREE.BoxGeometry(0.02, 0.075, 0.28),
      new THREE.MeshBasicMaterial({ color: 0xff9933 }),
    );
    flagSaffron.position.set(0, 1.44, halfL - 0.32);
    const flagWhite = new THREE.Mesh(
      new THREE.BoxGeometry(0.02, 0.075, 0.28),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
    );
    flagWhite.position.set(0, 1.365, halfL - 0.32);
    const flagGreen = new THREE.Mesh(
      new THREE.BoxGeometry(0.02, 0.075, 0.28),
      new THREE.MeshBasicMaterial({ color: 0x138808 }),
    );
    flagGreen.position.set(0, 1.29, halfL - 0.32);

    // Politician Netaji waving out of open sunroof (White Kurta + Nehru Jacket)
    const kurtaMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 });
    const jacketMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.72 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xc68b59, roughness: 0.55 });
    const netaTorso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.24), jacketMat);
    netaTorso.position.set(0, 1.85, 0.08);
    const netaHead = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), skinMat);
    netaHead.position.set(0, 2.18, 0.08);
    const netaHair = new THREE.Mesh(
      new THREE.SphereGeometry(0.145, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.7 }),
    );
    netaHair.position.set(0, 2.21, 0.06);
    wavingArm = new THREE.Group();
    wavingArm.position.set(0.24, 1.98, 0.08);
    const armMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.42, 8), kurtaMat);
    armMesh.position.set(0.06, 0.18, 0.05);
    wavingArm.add(armMesh);

    group.add(
      grilleRed,
      grilleBlue,
      staff,
      flagSaffron,
      flagWhite,
      flagGreen,
      netaTorso,
      netaHead,
      netaHair,
      wavingArm,
    );
  }

  addWheelPair(group, wheels, frontSteerPivots, bodyLen * 0.32, width * 0.48, wheelR, 0.23, true);
  addWheelPair(group, wheels, frontSteerPivots, -bodyLen * 0.31, width * 0.48, wheelR, 0.23, false);

  group.add(
    mainShell,
    lowerTrim,
    glassSide,
    windshield,
    rearGlass,
    roofAccent,
    grille,
    chromeBar,
    frontPlate,
    rearPlate,
  );
  return {
    group,
    wheels,
    frontSteerPivots,
    headlights,
    brakeLights,
    policeLightBar,
    wavingArm,
    paintMaterials: isTaxi || isPolice ? [paintMat] : [paintMat, roofMat],
  };
}

/**
 * Builds an authentic multi-part Mumbai Suburban Local EMU Coach or Indian Express Locomotive/Coach
 * with flanged wheel bogies seated flush on the steel rail heads (bottom y = 0.0).
 */
export function createTrainCoachModel(
  trainKind: 'local' | 'express',
  isLeadLocomotive: boolean,
): THREE.Group {
  const {
    rimAlloy: MAT_RIM,
    glassLaminated: MAT_GLASS,
    chrome: MAT_CHROME,
  } = getSharedVehiclePbrMaterials();
  const coach = new THREE.Group();
  const isLocal = trainKind === 'local';
  const len = isLocal ? 16.2 : 17.2;
  const width = 3.1;

  const hullMat = createAutomotivePaintMaterial(
    isLocal ? 0xf3f4f6 : 0x1e3a8a,
    'metallic_clearcoat',
    { envMapIntensity: 1.55 },
  );
  const liveryBand = createAutomotivePaintMaterial(
    isLocal ? 0x6b21a8 : 0xdc2626,
    'gloss_solid',
  );
  const saffronAccent = createAutomotivePaintMaterial(
    isLocal ? 0xf59e0b : 0xeab308,
    'satin_commercial',
  );
  const roofMat = new THREE.MeshStandardMaterial({
    color: isLocal ? 0x94a3b8 : 0x334155,
    roughness: 0.48,
    metalness: 0.56,
  });
  const underframeMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.85,
    metalness: 0.36,
  });
  const steelWheelMat = new THREE.MeshPhysicalMaterial({
    color: 0xcbd5e1,
    roughness: 0.22,
    metalness: 0.94,
    anisotropy: 0.7,
    envMapIntensity: 1.65,
  });

  // 1. Undercarriage & Dual Bogie Assemblies resting directly on 1.676m Broad Gauge rail heads
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(width - 0.14, 0.46, len - 0.3), underframeMat);
  chassis.position.set(0, 0.96, 0);
  coach.add(chassis);

  for (const bz of [-len * 0.32, len * 0.32]) {
    const bogieBeam = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.3, 2.8), underframeMat);
    bogieBeam.position.set(0, 0.56, bz);
    coach.add(bogieBeam);

    for (const az of [-0.95, 0.95]) {
      const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.84, 8), steelWheelMat);
      axle.rotation.z = Math.PI / 2;
      axle.position.set(0, 0.44, bz + az);
      coach.add(axle);

      for (const sx of [-0.84, 0.84]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.13, 14), steelWheelMat);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(sx, 0.44, bz + az);
        coach.add(wheel);
      }
    }
  }

  // Inter-coach accordion gangway bellows
  const gangway = new THREE.Mesh(new THREE.BoxGeometry(1.42, 2.35, 0.5), underframeMat);
  gangway.position.set(0, 2.35, -len * 0.5 - 0.15);
  coach.add(gangway);

  // 2. Main passenger shell
  const bodyMesh = new THREE.Mesh(new THREE.BoxGeometry(width, 2.66, len - 0.12), hullMat);
  bodyMesh.position.set(0, 2.52, 0);
  bodyMesh.castShadow = true;
  coach.add(bodyMesh);

  // 3. Livery stripes
  const midStripe = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, 0.54, len - 0.08), liveryBand);
  midStripe.position.set(0, 1.98, 0);
  coach.add(midStripe);

  const lowerStripe = new THREE.Mesh(new THREE.BoxGeometry(width + 0.05, 0.22, len - 0.08), saffronAccent);
  lowerStripe.position.set(0, 1.48, 0);
  coach.add(lowerStripe);

  // 4. Side passenger windows + steel window grilles
  const winMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    emissive: 0xfde68a,
    emissiveIntensity: 0.42,
    roughness: 0.16,
    metalness: 0.52,
  });
  const winCount = isLeadLocomotive && !isLocal ? 3 : 6;
  const span = len - 2.6;
  for (let i = 0; i < winCount; i++) {
    const zOff = -span * 0.5 + (i / Math.max(1, winCount - 1)) * span;
    const winMesh = new THREE.Mesh(new THREE.BoxGeometry(width + 0.08, 0.72, 1.32), winMat);
    winMesh.position.set(0, 2.56, zOff);
    coach.add(winMesh);

    if (isLocal) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(width + 0.1, 0.04, 1.34), MAT_CHROME);
      bar.position.set(0, 2.52, zOff);
      coach.add(bar);
    }
  }

  // 5. Rounded roof shell aligned longitudinally along Z
  const roofGeom = new THREE.CylinderGeometry(
    width * 0.5,
    width * 0.5,
    len - 0.08,
    14,
    1,
    false,
    -Math.PI * 0.5,
    Math.PI,
  );
  roofGeom.rotateX(-Math.PI / 2);
  const roof = new THREE.Mesh(roofGeom, roofMat);
  roof.scale.set(1, 0.3, 1);
  roof.position.set(0, 3.85, 0);
  coach.add(roof);

  if (isLeadLocomotive) {
    // Roof pantograph reaching up toward 5.35m OHE overhead contact wire
    const pantoBase = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.14, 1.4), underframeMat);
    pantoBase.position.set(0, 4.18, -1.2);
    const pantoStrutL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.96, 0.08), MAT_RIM);
    pantoStrutL.position.set(-0.35, 4.68, -1.2);
    pantoStrutL.rotation.x = 0.28;
    const pantoStrutR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.96, 0.08), MAT_RIM);
    pantoStrutR.position.set(0.35, 4.68, -1.2);
    pantoStrutR.rotation.x = 0.28;
    const pantoBow = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.07, 0.14), MAT_CHROME);
    pantoBow.position.set(0, 5.14, -1.06);
    coach.add(pantoBase, pantoStrutL, pantoStrutR, pantoBow);

    const headMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    for (const sx of [-0.95, 0.95]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.24, 0.1), headMat);
      beam.position.set(sx, 1.42, len * 0.5 + 0.02);
      coach.add(beam);
    }
    const roofHeadlight = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.24, 0.1), headMat);
    roofHeadlight.position.set(0, 3.56, len * 0.5 + 0.03);

    const boardMat = new THREE.MeshBasicMaterial({
      color: isLocal ? 0xf59e0b : 0x38bdf8,
    });
    const destBoard = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.28, 0.08), boardMat);
    destBoard.position.set(0, 3.16, len * 0.5 + 0.03);

    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(width * 0.74, 0.72, 0.1), MAT_GLASS);
    frontGlass.position.set(0, 2.58, len * 0.5 + 0.02);

    const cowcatcher = new THREE.Mesh(new THREE.BoxGeometry(width * 0.88, 0.36, 0.42), saffronAccent);
    cowcatcher.position.set(0, 0.48, len * 0.5 + 0.12);

    coach.add(roofHeadlight, destBoard, frontGlass, cowcatcher);
  } else {
    const hvac = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.24, 2.2), MAT_RIM);
    hvac.position.set(0, 4.12, 0);
    coach.add(hvac);
  }

  return coach;
}

const PED_SHIRTS = [
  0xe8a838, 0x2563eb, 0xf4f1ea, 0x0f766e, 0xc2410c, 0x6d28d9,
  0x15803d, 0xbe123c, 0x334155, 0xd97706, 0x0284c7, 0x9333ea,
];
const PED_PANTS = [0x1e3a5f, 0x1e293b, 0x3f3f46, 0x451a03, 0x0f172a, 0x475569, 0x57534e];
const PED_SKINS = [0xc98f61, 0xb57a4c, 0xd69f74, 0x9f643a, 0xaa6f43, 0xc28558];
const PED_ACCENTS = [0xfde68a, 0xfca5a5, 0x99f6e4, 0xfdba74, 0xe9d5ff, 0xfbbf24];

function buildSculptedHumanHead(opts: {
  skinMat: THREE.MeshStandardMaterial;
  hairMat: THREE.MeshStandardMaterial;
  hasSunglasses?: boolean;
  hasMustache?: boolean;
  longHair?: boolean;
  isPoliceCap?: boolean;
}): THREE.Group {
  const headPivot = new THREE.Group();
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25, metalness: 0.3 });

  // Tapered sculpted skull (oval cranium + slightly narrower jawline)
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 14), opts.skinMat);
  skull.scale.set(0.92, 1.12, 0.96);
  skull.position.set(0, 0.145, 0);
  skull.castShadow = true;
  headPivot.add(skull);

  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 10), opts.skinMat);
  jaw.scale.set(0.95, 0.95, 0.92);
  jaw.position.set(0, 0.072, 0.025);
  headPivot.add(jaw);

  // Subtle sculpted ears
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 8), opts.skinMat);
    ear.scale.set(0.55, 1.05, 0.72);
    ear.position.set(sx * 0.112, 0.135, -0.005);
    headPivot.add(ear);
  }

  // Sculpted nose bridge
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.055, 6), opts.skinMat);
  nose.rotation.x = Math.PI * 0.42;
  nose.position.set(0, 0.122, 0.124);
  headPivot.add(nose);

  if (opts.hasSunglasses) {
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.1, metalness: 0.9 });
    for (const sx of [-1, 1]) {
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), frameMat);
      lens.scale.set(1.15, 0.72, 0.35);
      lens.position.set(sx * 0.044, 0.148, 0.108);
      headPivot.add(lens);
    }
    const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.04, 6), frameMat);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 0.155, 0.112);
    headPivot.add(bridge);
  } else {
    // Expressive dark eyes & brows
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 6), darkMat);
      eye.scale.set(1, 0.85, 0.55);
      eye.position.set(sx * 0.042, 0.15, 0.106);
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.009, 0.012), opts.hairMat);
      brow.position.set(sx * 0.042, 0.175, 0.105);
      brow.rotation.z = sx * -0.08;
      headPivot.add(eye, brow);
    }
  }

  if (opts.hasMustache) {
    const stache = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.045, 4, 8), opts.hairMat);
    stache.rotation.z = Math.PI / 2;
    stache.position.set(0, 0.088, 0.11);
    headPivot.add(stache);
  }

  if (opts.isPoliceCap) {
    const navyCapMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.5, metalness: 0.15 });
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.5 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.25, metalness: 0.85 });
    const hairBack = new THREE.Mesh(
      new THREE.SphereGeometry(0.128, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
      opts.hairMat,
    );
    hairBack.position.set(0, 0.155, -0.018);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.124, 0.085, 16), navyCapMat);
    crown.position.set(0, 0.245, 0);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.128, 0.025, 16), bandMat);
    band.position.set(0, 0.21, 0);
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.14, 0.018, 14, 1, false, -0.9, 1.8), bandMat);
    visor.position.set(0, 0.205, 0.068);
    const crest = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), goldMat);
    crest.scale.set(0.9, 1.15, 0.4);
    crest.position.set(0, 0.245, 0.132);
    headPivot.add(hairBack, crown, band, visor, crest);
  } else {
    // Sculpted hairstyle crown
    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.132, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
      opts.hairMat,
    );
    hair.scale.set(0.96, 1.08, 1.02);
    hair.position.set(0, 0.165, -0.014);
    headPivot.add(hair);

    if (opts.longHair) {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(0.072, 10, 8), opts.hairMat);
      bun.position.set(0, 0.14, -0.128);
      headPivot.add(bun);
    } else {
      const quiff = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), opts.hairMat);
      quiff.scale.set(1.25, 0.58, 0.85);
      quiff.position.set(0, 0.268, 0.055);
      headPivot.add(quiff);
    }
  }

  return headPivot;
}

function buildSculptedArm(
  side: -1 | 1,
  sleeveMat: THREE.MeshStandardMaterial,
  skinMat: THREE.MeshStandardMaterial,
  longSleeve = false,
): THREE.Group {
  const armPivot = new THREE.Group();
  armPivot.position.set(side * 0.192, 0.455, 0);

  const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), sleeveMat);
  shoulder.scale.set(0.95, 0.92, 0.95);
  armPivot.add(shoulder);

  const upper = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.048, 0.17, 6, 10),
    sleeveMat,
  );
  upper.position.set(0, -0.125, 0);
  upper.castShadow = true;
  armPivot.add(upper);

  const foreMat = longSleeve ? sleeveMat : skinMat;
  const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), foreMat);
  elbow.position.set(0, -0.23, 0.01);
  armPivot.add(elbow);

  const forearm = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.038, 0.18, 6, 10),
    foreMat,
  );
  forearm.position.set(0, -0.34, 0.032);
  forearm.rotation.x = -0.18;
  armPivot.add(forearm);

  const hand = new THREE.Mesh(new THREE.SphereGeometry(0.039, 10, 8), skinMat);
  hand.scale.set(0.85, 1.15, 0.65);
  hand.position.set(0, -0.455, 0.055);
  armPivot.add(hand);

  return armPivot;
}

function buildSculptedLeg(
  side: -1 | 1,
  pantMat: THREE.MeshStandardMaterial,
  shoeMat: THREE.MeshStandardMaterial,
  soleMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const legPivot = new THREE.Group();
  legPivot.position.set(side * 0.098, 0.85, 0);

  const hip = new THREE.Mesh(new THREE.SphereGeometry(0.082, 10, 8), pantMat);
  legPivot.add(hip);

  const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.28, 6, 10), pantMat);
  thigh.position.set(0, -0.19, 0);
  thigh.castShadow = true;
  legPivot.add(thigh);

  const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.28, 6, 10), pantMat);
  calf.position.set(0, -0.54, -0.006);
  legPivot.add(calf);

  // Rounded athletic sneaker / shoe with sole
  const shoeUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.125, 6, 10), shoeMat);
  shoeUpper.rotation.x = Math.PI / 2;
  shoeUpper.scale.set(1.05, 1, 0.82);
  shoeUpper.position.set(0, -0.785, 0.045);
  const sole = new THREE.Mesh(new THREE.BoxGeometry(0.112, 0.025, 0.23), soleMat);
  sole.position.set(0, -0.825, 0.045);
  legPivot.add(shoeUpper, sole);

  return legPivot;
}

/**
 * Natural contoured NPC pedestrians with anatomical limbs, sculpted oval heads, hairstyles,
 * varied Mumbai ethnic/commuter outfits, waist belts, bags, and grounded contact shadows.
 */
export function createPedestrianCharacter(variant: number): BuiltPlayerCharacter {
  const group = new THREE.Group();
  const hScale = 0.92 + (Math.abs(variant * 13) % 16) * 0.01;
  group.scale.set(hScale, hScale, hScale);
  addContactShadow(group, 1.05, 1.05);

  const shirtHex = PED_SHIRTS[Math.abs(variant) % PED_SHIRTS.length];
  const pantHex = PED_PANTS[Math.abs(variant * 3) % PED_PANTS.length];
  const skinHex = PED_SKINS[Math.abs(variant * 5) % PED_SKINS.length];
  const accentHex = PED_ACCENTS[Math.abs(variant * 7) % PED_ACCENTS.length];
  const isFemale = variant % 3 === 1 || variant % 4 === 2;

  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtHex, roughness: 0.72, metalness: 0.02 });
  const pantMat = new THREE.MeshStandardMaterial({ color: pantHex, roughness: 0.84, metalness: 0.02 });
  const skinMat = new THREE.MeshStandardMaterial({ color: skinHex, roughness: 0.62, metalness: 0.01 });
  const hairMat = new THREE.MeshStandardMaterial({
    color: variant % 11 === 0 ? 0x94a3b8 : 0x161414,
    roughness: 0.84,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: variant % 2 === 0 ? 0x334155 : 0x451a03,
    roughness: 0.58,
  });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.7 });
  const beltMat = new THREE.MeshStandardMaterial({ color: 0x271c15, roughness: 0.55 });

  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.86, 0);

  // Sculpted chest + collar + tapered waist + pelvis
  const chest = new THREE.Mesh(
    new THREE.CapsuleGeometry(isFemale ? 0.145 : 0.165, 0.28, 8, 14),
    shirtMat,
  );
  chest.scale.set(1.18, 1, 0.72);
  chest.position.set(0, 0.30, 0);
  chest.castShadow = true;
  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.082, 0.02, 6, 12),
    shirtMat,
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.51, 0);
  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.165, 0.14, 14), pantMat);
  pelvis.scale.set(1.12, 1, 0.74);
  pelvis.position.set(0, 0.03, 0);
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.036, 14), beltMat);
  belt.scale.set(1.13, 1, 0.76);
  belt.position.set(0, 0.095, 0);
  torsoPivot.add(chest, collar, pelvis, belt);

  // Authentic Mumbai clothing variety: Kurta tunic or Saree/Dupatta drape
  if (variant % 4 === 0) {
    const kurtaHem = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.205, 0.3, 14), shirtMat);
    kurtaHem.scale.set(1.1, 1, 0.76);
    kurtaHem.position.set(0, -0.02, 0);
    torsoPivot.add(kurtaHem);
  } else if (isFemale && variant % 2 === 0) {
    const dupattaMat = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.68 });
    const drape = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.45, 6, 10), dupattaMat);
    drape.position.set(-0.08, 0.29, 0.082);
    drape.rotation.z = -0.35;
    drape.rotation.x = 0.15;
    torsoPivot.add(drape);
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.23, 0.58, 14), shirtMat);
    skirt.position.set(0, -0.27, 0);
    torsoPivot.add(skirt);
  }

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, 0.11, 10), skinMat);
  neck.position.set(0, 0.555, 0);
  torsoPivot.add(neck);

  const headPivot = buildSculptedHumanHead({
    skinMat,
    hairMat,
    hasMustache: !isFemale && variant % 3 === 0,
    longHair: isFemale,
    hasSunglasses: variant % 9 === 0,
  });
  // Occasional authentic Indian pagdi/cap/topi on men for street diversity
  if (!isFemale && variant % 13 === 0) {
    const capColors = [0xf59e0b, 0xb91c1c, 0xf8fafc, 0x0f766e];
    const capMat = new THREE.MeshStandardMaterial({
      color: capColors[Math.abs(variant) % capColors.length],
      roughness: 0.78,
    });
    const pagdi = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.048, 8, 14), capMat);
    pagdi.rotation.x = Math.PI / 2;
    pagdi.position.set(0, 0.235, -0.005);
    headPivot.add(pagdi);
  }
  headPivot.position.set(0, 0.59, 0);
  torsoPivot.add(headPivot);

  if (variant % 3 === 0) {
    const pack = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.11, 0.19, 6, 10),
      new THREE.MeshStandardMaterial({ color: variant % 6 === 0 ? 0x334155 : 0x1e293b, roughness: 0.76 }),
    );
    pack.scale.set(1.22, 1, 0.68);
    pack.position.set(0, 0.30, -0.145);
    torsoPivot.add(pack);
  } else if (isFemale) {
    const bag = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.06, 0.12, 6, 8),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.58 }),
    );
    bag.rotation.x = Math.PI / 2;
    bag.position.set(0.22, 0.08, 0.05);
    torsoPivot.add(bag);
  }

  const leftArm = buildSculptedArm(-1, shirtMat, skinMat, variant % 5 === 0);
  const rightArm = buildSculptedArm(1, shirtMat, skinMat, variant % 5 === 0);

  // Subtle cotton jhola / grocery tote bag carried in left hand on market walkers
  if (variant % 7 === 0) {
    const jhola = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.28, 0.24),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.85 }),
    );
    jhola.position.set(0, -0.58, 0.05);
    leftArm.add(jhola);
  }

  // Handheld smartphone mesh shown only when calling or filming a street fight
  const heldPhone = new THREE.Mesh(
    new THREE.BoxGeometry(0.065, 0.125, 0.016),
    new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.85,
      roughness: 0.18,
    }),
  );
  heldPhone.position.set(0, -0.46, 0.09);
  heldPhone.visible = false;
  rightArm.add(heldPhone);

  torsoPivot.add(leftArm, rightArm);

  const leftLeg = buildSculptedLeg(-1, pantMat, shoeMat, soleMat);
  const rightLeg = buildSculptedLeg(1, pantMat, shoeMat, soleMat);

  group.add(torsoPivot, leftLeg, rightLeg);
  return { group, head: headPivot, torsoPivot, leftArm, rightArm, leftLeg, rightLeg, heldPhone };
}

/**
 * Indian Police Constable / Mumbai Traffic Inspector in sculpted Khaki Uniform, Sam Browne Cross-Belt & Peaked Cap.
 */
export function createPoliceOfficerCharacter(): BuiltPlayerCharacter {
  const group = new THREE.Group();
  addContactShadow(group, 0.88, 0.88);
  const khakiMat = new THREE.MeshStandardMaterial({ color: 0xb79563, roughness: 0.72 });
  const darkKhakiMat = new THREE.MeshStandardMaterial({ color: 0x8f7145, roughness: 0.78 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xb57948, roughness: 0.56 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x161414, roughness: 0.82 });
  const beltMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.32, metalness: 0.25 });
  const batonMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.55 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.25, metalness: 0.9 });

  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.86, 0);

  const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.175, 0.28, 8, 14), khakiMat);
  chest.scale.set(1.2, 1, 0.74);
  chest.position.set(0, 0.30, 0);
  chest.castShadow = true;
  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.175, 0.14, 14), darkKhakiMat);
  pelvis.scale.set(1.12, 1, 0.75);
  pelvis.position.set(0, 0.03, 0);
  const waistBelt = new THREE.Mesh(new THREE.CylinderGeometry(0.172, 0.172, 0.052, 14), beltMat);
  waistBelt.scale.set(1.13, 1, 0.77);
  waistBelt.position.set(0, 0.095, 0);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.048, 0.025), brassMat);
  buckle.position.set(0, 0.095, 0.132);
  const sash = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.44, 6, 8), beltMat);
  sash.position.set(0.02, 0.30, 0.125);
  sash.rotation.z = 0.58;
  torsoPivot.add(chest, pelvis, waistBelt, buckle, sash);

  // Epaulette shoulder badges
  for (const sx of [-1, 1]) {
    const ep = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.022, 0.048), brassMat);
    ep.position.set(sx * 0.165, 0.515, 0);
    torsoPivot.add(ep);
  }

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.1, 10), skinMat);
  neck.position.set(0, 0.555, 0);
  torsoPivot.add(neck);

  const headPivot = buildSculptedHumanHead({
    skinMat,
    hairMat,
    hasMustache: true,
    hasSunglasses: true,
    isPoliceCap: true,
  });
  headPivot.position.set(0, 0.59, 0);
  torsoPivot.add(headPivot);

  const leftArm = buildSculptedArm(-1, khakiMat, skinMat, false);
  const rightArm = buildSculptedArm(1, khakiMat, skinMat, false);
  const baton = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.5, 8), batonMat);
  baton.position.set(0, -0.455, 0.2);
  baton.rotation.x = Math.PI / 2;
  rightArm.add(baton);
  torsoPivot.add(leftArm, rightArm);

  const leftLeg = buildSculptedLeg(-1, darkKhakiMat, bootMat, bootMat);
  const rightLeg = buildSculptedLeg(1, darkKhakiMat, bootMat, bootMat);

  group.add(torsoPivot, leftLeg, rightLeg);
  return { group, head: headPivot, torsoPivot, leftArm, rightArm, leftLeg, rightLeg };
}

/**
 * Articulated Mumbai Street Dogs (Indian Pariah/Indie) & Street Cats with 4 walking legs & wagging tails.
 */
export function createStreetAnimalModel(kind: 'dog' | 'cat', variant: number): BuiltAnimalModel {
  const group = new THREE.Group();
  const isDog = kind === 'dog';
  addContactShadow(group, isDog ? 0.65 : 0.42, isDog ? 0.95 : 0.62);

  const dogCoats = [0xc28e54, 0xd4a373, 0x3b2f2f, 0xe7d8c5];
  const catCoats = [0xea8c3a, 0x1e293b, 0xf8fafc, 0x9ca3af];
  const coatMat = new THREE.MeshStandardMaterial({
    color: isDog ? dogCoats[variant % dogCoats.length] : catCoats[variant % catCoats.length],
    roughness: 0.86,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: variant % 2 === 0 ? 0xf5ebe0 : 0xd6ccc2,
    roughness: 0.88,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4 });

  const bodyLen = isDog ? 0.66 : 0.42;
  const bodyR = isDog ? 0.14 : 0.095;
  const hipH = isDog ? 0.4 : 0.25;

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(bodyR * 0.9, bodyLen * 0.68, 8, 12), coatMat);
  torso.rotation.x = Math.PI / 2;
  torso.position.set(0, hipH, 0);
  torso.castShadow = true;
  const chest = new THREE.Mesh(new THREE.SphereGeometry(bodyR * 1.05, 10, 8), bellyMat);
  chest.position.set(0, hipH - 0.01, bodyLen * 0.42);
  group.add(torso, chest);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, hipH + (isDog ? 0.12 : 0.07), bodyLen * 0.52);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(isDog ? 0.12 : 0.09, 12, 10), coatMat);
  skull.position.set(0, 0.06, 0.04);
  const snout = new THREE.Mesh(
    new THREE.CapsuleGeometry(isDog ? 0.042 : 0.028, isDog ? 0.08 : 0.035, 6, 8),
    coatMat,
  );
  snout.rotation.x = Math.PI / 2;
  snout.position.set(0, 0.03, isDog ? 0.14 : 0.1);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(isDog ? 0.024 : 0.015, 6, 6), darkMat);
  nose.position.set(0, 0.045, isDog ? 0.205 : 0.125);
  headPivot.add(skull, snout, nose);

  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(
      new THREE.ConeGeometry(isDog ? 0.042 : 0.034, isDog ? 0.095 : 0.07, 6),
      coatMat,
    );
    ear.position.set(sx * (isDog ? 0.085 : 0.06), isDog ? 0.16 : 0.14, 0.02);
    if (isDog) ear.rotation.z = sx * -0.35;
    headPivot.add(ear);
  }
  group.add(headPivot);

  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, hipH + 0.06, -bodyLen * 0.48);
  const tailMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(isDog ? 0.02 : 0.016, isDog ? 0.032 : 0.022, isDog ? 0.34 : 0.32, 6),
    coatMat,
  );
  tailMesh.position.set(0, 0.13, -0.06);
  tailMesh.rotation.x = isDog ? -0.65 : -0.32;
  tailPivot.add(tailMesh);
  group.add(tailPivot);

  const legOffsets: Array<[number, number]> = [
    [-bodyR * 0.72, bodyLen * 0.34],
    [bodyR * 0.72, bodyLen * 0.34],
    [-bodyR * 0.72, -bodyLen * 0.36],
    [bodyR * 0.72, -bodyLen * 0.36],
  ];
  const legPivots: THREE.Object3D[] = [];
  for (const [lx, lz] of legOffsets) {
    const lp = new THREE.Group();
    lp.position.set(lx, hipH - 0.04, lz);
    const lm = new THREE.Mesh(
      new THREE.CapsuleGeometry(isDog ? 0.026 : 0.019, hipH - 0.08, 6, 8),
      coatMat,
    );
    lm.position.set(0, -(hipH - 0.04) * 0.5, 0);
    lp.add(lm);
    group.add(lp);
    legPivots.push(lp);
  }

  return {
    kind,
    group,
    head: headPivot,
    tail: tailPivot,
    legs: [legPivots[0], legPivots[1], legPivots[2], legPivots[3]],
  };
}

/**
 * Sculpted anatomical 3D Mumbai protagonist character (bottom-center pivot at y = 0).
 */
export function createPlayerCharacter(): BuiltPlayerCharacter {
  const group = new THREE.Group();
  addContactShadow(group, 0.9, 0.9);
  const jacketMat = new THREE.MeshStandardMaterial({ color: 0xe68a19, roughness: 0.58, metalness: 0.08 });
  const teeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.72 });
  const denimMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.8, metalness: 0.04 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xc68b59, roughness: 0.54, metalness: 0.02 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x171412, roughness: 0.82, metalness: 0.06 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45, metalness: 0.06 });
  const soleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
  const packMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72, metalness: 0.14 });
  const beltMat = new THREE.MeshStandardMaterial({ color: 0x271c15, roughness: 0.5 });

  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.86, 0);

  const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.175, 0.28, 8, 16), jacketMat);
  chest.scale.set(1.2, 1, 0.75);
  chest.position.set(0, 0.30, 0);
  chest.castShadow = true;
  // Open front dark tee stripe & collar for layered realism
  const teeFront = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.42, 0.06), teeMat);
  teeFront.position.set(0, 0.28, 0.12);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.026, 8, 16), jacketMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.515, 0);

  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.162, 0.172, 0.14, 14), denimMat);
  pelvis.scale.set(1.12, 1, 0.75);
  pelvis.position.set(0, 0.03, 0);
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.168, 0.04, 14), beltMat);
  belt.scale.set(1.13, 1, 0.77);
  belt.position.set(0, 0.095, 0);

  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.12), packMat);
  backpack.position.set(0, 0.34, -0.145);
  backpack.castShadow = true;
  const packFlap = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.11, 0.13), packMat);
  packFlap.position.set(0, 0.45, -0.15);
  const packPocket = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.13, 0.045), beltMat);
  packPocket.position.set(0, 0.25, -0.215);
  torsoPivot.add(packFlap, packPocket);
  // Shoulder straps wrapping cleanly over the collar
  for (const sx of [-1, 1]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.34, 0.03), packMat);
    strap.position.set(sx * 0.11, 0.36, 0.115);
    const strapTop = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.03, 0.26), packMat);
    strapTop.position.set(sx * 0.11, 0.515, -0.01);
    torsoPivot.add(strap, strapTop);
  }

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 0.11, 10), skinMat);
  neck.position.set(0, 0.555, 0);

  const headPivot = buildSculptedHumanHead({
    skinMat,
    hairMat,
    hasSunglasses: true,
    longHair: false,
  });
  headPivot.position.set(0, 0.59, 0);

  const leftArm = buildSculptedArm(-1, jacketMat, skinMat, true);
  const rightArm = buildSculptedArm(1, jacketMat, skinMat, true);
  torsoPivot.add(chest, teeFront, collar, pelvis, belt, backpack, neck, headPivot, leftArm, rightArm);

  const leftLeg = buildSculptedLeg(-1, denimMat, shoeMat, soleMat);
  const rightLeg = buildSculptedLeg(1, denimMat, shoeMat, soleMat);

  group.add(torsoPivot, leftLeg, rightLeg);
  return { group, head: headPivot, torsoPivot, leftArm, rightArm, leftLeg, rightLeg };
}
