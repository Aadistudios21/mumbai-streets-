import * as THREE from 'three';
import type { BuiltVehicleModel } from './VehicleModels';
import {
  addPillarBar,
  addRefContactShadow,
  addStyledWheelPair,
  buildLoftedBody,
  extrudeProfileZ,
  makeSimplePlateTexture,
} from './ReferenceVehicles';
import {
  createAutomotivePaintMaterial,
  getSharedVehiclePbrMaterials,
} from './pbrMaterials';

function makePoliceSideTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f2f5f9';
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, 62, 512, 22);
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(0, 84, 512, 26);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 34px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('MUMBAI POLICE', 256, 46);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeDarkGlassMat(): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: 0x0d1724,
    metalness: 0.25,
    roughness: 0.035,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    ior: 1.52,
    envMapIntensity: 2.05,
    side: THREE.DoubleSide,
  });
}

/**
 * White Mumbai Police Patrol SUV (`police`)
 * Red/blue flank stripe, framed glass greenhouse, black wraparound bull-bar, blue-white-red lightbar.
 */
export function buildPolicePatrolModel(): BuiltVehicleModel {
  const pbr = getSharedVehiclePbrMaterials();
  const group = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  const frontSteerPivots: THREE.Object3D[] = [];
  const headlights = new THREE.MeshBasicMaterial({ color: 0xfefce8 });
  const brakeLights = new THREE.MeshBasicMaterial({ color: 0xdc2626 });

  addRefContactShadow(group, 2.25, 4.85);

  const paintMat = createAutomotivePaintMaterial(0xf2f5f9, 'gloss_solid', {
    envMapIntensity: 1.5,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    map: makePoliceSideTexture(),
    roughness: 0.28,
    metalness: 0.12,
  });
  const blackBar = pbr.bumperTrim;
  const glassDark = makeDarkGlassMat();

  // Lower boxy utility tub BELOW beltline
  const hull = new THREE.Mesh(
    extrudeProfileZ(
      [
        [-2.14, 0.42],
        [-2.14, 1.24],
        [2.08, 1.2],
        [2.22, 0.8],
        [2.16, 0.42],
      ],
      1.78,
      0.025,
      0.62,
    ),
    paintMat,
  );
  hull.castShadow = true;
  hull.receiveShadow = true;
  group.add(hull);

  for (const sx of [-1, 1]) {
    const decal = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.56), stripeMat);
    decal.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    decal.position.set(sx * 0.92, 0.86, -0.18);
    group.add(decal);
  }

  // Framed SUV greenhouse with visible glass windows & roof cap
  const cabinGlass = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.54, 2.66), glassDark);
  cabinGlass.position.set(0, 1.51, -0.78);
  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.58, 0.64), glassDark);
  windshield.position.set(0, 1.52, 0.74);
  windshield.rotation.x = -0.46;
  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.08, 2.68), paintMat);
  roofCap.position.set(0, 1.82, -0.78);
  roofCap.castShadow = true;
  group.add(cabinGlass, windshield, roofCap);

  for (const sx of [-1, 1]) {
    addPillarBar(group, new THREE.Vector3(sx * 0.85, 1.2, 0.96), new THREE.Vector3(sx * 0.82, 1.8, 0.52), 0.08, 0.08, paintMat);
    addPillarBar(group, new THREE.Vector3(sx * 0.84, 1.2, -0.22), new THREE.Vector3(sx * 0.83, 1.8, -0.22), 0.06, 0.08, paintMat);
    addPillarBar(group, new THREE.Vector3(sx * 0.84, 1.2, -1.24), new THREE.Vector3(sx * 0.83, 1.8, -1.24), 0.06, 0.08, paintMat);
    addPillarBar(group, new THREE.Vector3(sx * 0.85, 1.2, -2.08), new THREE.Vector3(sx * 0.82, 1.8, -2.08), 0.14, 0.12, paintMat);
  }

  // Heavy black tubular wraparound front bull-bar
  const bullMain = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.14, 0.14), blackBar);
  bullMain.position.set(0, 0.58, 2.3);
  const bullTop = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.18, 10), blackBar);
  bullTop.rotation.z = Math.PI / 2;
  bullTop.position.set(0, 1.04, 2.32);
  group.add(bullMain, bullTop);
  for (const sx of [-0.56, 0.56]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.5, 10), blackBar);
    post.position.set(sx, 0.81, 2.32);
    group.add(post);
  }

  // Red / white / blue roof lightbar
  const redMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
  const blueMat = new THREE.MeshBasicMaterial({ color: 0x2563eb });
  const barBase = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.05, 0.24), blackBar);
  barBase.position.set(0, 1.88, 0.12);
  const barRed = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.2), redMat);
  barRed.position.set(-0.36, 1.94, 0.12);
  const barMid = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.12, 0.2),
    new THREE.MeshBasicMaterial({ color: 0xf8fafc }),
  );
  barMid.position.set(0, 1.94, 0.12);
  const barBlue = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.2), blueMat);
  barBlue.position.set(0.36, 1.94, 0.12);
  group.add(barBase, barRed, barMid, barBlue);

  const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.22, 18), pbr.tire);
  spare.rotation.x = Math.PI / 2;
  spare.position.set(0, 1.02, -2.26);
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.32, 0.07), blackBar);
  grille.position.set(0, 0.94, 2.21);
  for (const sx of [-0.66, 0.66]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.06), headlights);
    hl.position.set(sx, 0.95, 2.21);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.32, 0.06), brakeLights);
    tl.position.set(sx * 1.18, 0.98, -2.18);
    group.add(hl, tl);
  }
  const plateMat = new THREE.MeshStandardMaterial({
    map: makeSimplePlateTexture('MH 01 G 1100'),
    roughness: 0.35,
  });
  const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.11, 0.025), plateMat);
  frontPlate.position.set(0, 0.61, 2.38);
  const rearPlate = frontPlate.clone();
  rearPlate.position.set(0.48, 0.62, -2.18);
  group.add(spare, grille, frontPlate, rearPlate);

  addStyledWheelPair(group, wheels, frontSteerPivots, 1.38, 0.88, 0.39, 0.26, 'steelie_black', true);
  addStyledWheelPair(group, wheels, frontSteerPivots, -1.36, 0.88, 0.39, 0.26, 'steelie_black', false);

  return {
    group,
    wheels,
    frontSteerPivots,
    headlights,
    brakeLights,
    policeLightBar: { red: redMat, blue: blueMat },
    paintMaterials: [paintMat],
  };
}

/**
 * Steel-Blue 4x4 Hardtop SUV (`red_suv`)
 * Boxy Thar silhouette, 7-slot matte-black vertical grille, round chrome halo headlamps,
 * matte-black removable hardtop with real visible glass windows & rear spare tire.
 */
export function buildTharOffroaderModel(): BuiltVehicleModel {
  const pbr = getSharedVehiclePbrMaterials();
  const group = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  const frontSteerPivots: THREE.Object3D[] = [];
  const headlights = new THREE.MeshBasicMaterial({ color: 0xf0f9ff });
  const brakeLights = new THREE.MeshBasicMaterial({ color: 0xdc2626 });

  addRefContactShadow(group, 2.3, 4.45);

  const paintMat = createAutomotivePaintMaterial(0x446685, 'metallic_clearcoat', {
    envMapIntensity: 1.75,
    metalness: 0.56,
  });
  const hardtopMat = pbr.bumperTrim;
  const glassDark = makeDarkGlassMat();

  const lowerBody = new THREE.Mesh(
    extrudeProfileZ(
      [
        [-1.88, 0.44],
        [-1.88, 1.18],
        [0.64, 1.18],
        [0.68, 1.24],
        [1.92, 1.18],
        [1.96, 0.44],
      ],
      1.66,
      0.025,
      0.65,
    ),
    paintMat,
  );
  lowerBody.castShadow = true;
  lowerBody.receiveShadow = true;
  group.add(lowerBody);

  // Framed removable matte-black hardtop roof + real recessed windows
  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.1, 2.36), hardtopMat);
  roofCap.position.set(0, 1.84, -0.68);
  roofCap.castShadow = true;
  const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.58, 2.26), glassDark);
  sideGlass.position.set(0, 1.5, -0.68);
  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.48, 0.6), glassDark);
  windshield.position.set(0, 1.52, 0.58);
  windshield.rotation.x = -0.22;
  group.add(roofCap, sideGlass, windshield);

  for (const sx of [-1, 1]) {
    addPillarBar(group, new THREE.Vector3(sx * 0.81, 1.2, 0.6), new THREE.Vector3(sx * 0.8, 1.82, 0.46), 0.08, 0.08, paintMat);
    addPillarBar(group, new THREE.Vector3(sx * 0.82, 1.2, -0.46), new THREE.Vector3(sx * 0.82, 1.82, -0.46), 0.08, 0.09, hardtopMat);
    addPillarBar(group, new THREE.Vector3(sx * 0.82, 1.2, -1.8), new THREE.Vector3(sx * 0.82, 1.82, -1.8), 0.14, 0.12, hardtopMat);
  }

  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.22, 0.24), hardtopMat);
  frontBumper.position.set(0, 0.5, 2.04);
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.22, 0.22), hardtopMat);
  rearBumper.position.set(0, 0.5, -1.96);
  group.add(frontBumper, rearBumper);

  const grillePlate = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.46, 0.06), paintMat);
  grillePlate.position.set(0, 0.94, 1.98);
  group.add(grillePlate);
  for (let i = -3; i <= 3; i++) {
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.36, 0.08), hardtopMat);
    slot.position.set(i * 0.13, 0.94, 1.99);
    group.add(slot);
  }
  for (const sx of [-0.66, 0.66]) {
    const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 18), pbr.chrome);
    bezel.rotation.x = Math.PI / 2;
    bezel.position.set(sx, 0.95, 1.98);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.09, 18), headlights);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(sx, 0.95, 1.99);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.24, 0.06), brakeLights);
    tl.position.set(sx * 1.18, 0.96, -1.93);
    group.add(bezel, lens, tl);
  }

  for (const sx of [-1, 1]) {
    for (const wz of [1.28, -1.26]) {
      const flare = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.12, 0.86), hardtopMat);
      flare.position.set(sx * 0.92, 0.92, wz);
      const flareDropF = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.36, 0.12), hardtopMat);
      flareDropF.position.set(sx * 0.92, 0.72, wz + 0.38);
      const flareDropB = flareDropF.clone();
      flareDropB.position.z = wz - 0.38;
      group.add(flare, flareDropF, flareDropB);
    }
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.08), hardtopMat);
    mirror.position.set(sx * 0.98, 1.32, 0.44);
    group.add(mirror);
  }

  const spareTire = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.39, 0.26, 20), pbr.tire);
  spareTire.rotation.x = Math.PI / 2;
  spareTire.position.set(0, 1.04, -2.06);
  const spareHub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.28, 16), hardtopMat);
  spareHub.rotation.x = Math.PI / 2;
  spareHub.position.set(0, 1.04, -2.06);
  const plateMat = new THREE.MeshStandardMaterial({
    map: makeSimplePlateTexture('MH 02 TH 4040'),
    roughness: 0.36,
  });
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.11, 0.025), plateMat);
  plate.position.set(0, 0.52, 2.17);
  group.add(spareTire, spareHub, plate);

  addStyledWheelPair(group, wheels, frontSteerPivots, 1.28, 0.9, 0.42, 0.29, 'offroad_5spoke', true);
  addStyledWheelPair(group, wheels, frontSteerPivots, -1.26, 0.9, 0.42, 0.29, 'offroad_5spoke', false);

  return {
    group,
    wheels,
    frontSteerPivots,
    headlights,
    brakeLights,
    paintMaterials: [paintMat],
  };
}

/**
 * Classic Hindustan Ambassador Kaali-Peeli Taxi (`taxi`)
 * Rounded lofted vintage body, vibrant yellow dome roof with visible glass windows,
 * chrome blade bumpers with black rubber overriders, yellow TAXI roof sign.
 */
export function buildAmbassadorTaxiModel(): BuiltVehicleModel {
  const pbr = getSharedVehiclePbrMaterials();
  const group = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  const frontSteerPivots: THREE.Object3D[] = [];
  const headlights = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const brakeLights = new THREE.MeshBasicMaterial({ color: 0xdc2626 });

  addRefContactShadow(group, 2.02, 4.65);

  const blackMat = createAutomotivePaintMaterial(0x161920, 'obsidian_mirror', {
    envMapIntensity: 1.75,
  });
  const yellowMat = createAutomotivePaintMaterial(0xfacc15, 'gloss_solid', {
    envMapIntensity: 1.45,
  });
  const glassDark = makeDarkGlassMat();

  // Smooth lofted bulbous 1960s Ambassador lower body
  const hullGeo = buildLoftedBody(
    [
      [-2.04, 0.64, 0.72, 0.62, 0.34, 0.62, 0.84],
      [-1.72, 0.76, 0.84, 0.74, 0.32, 0.66, 0.96],
      [-1.22, 0.79, 0.87, 0.78, 0.31, 0.68, 1.0],
      [0.86, 0.79, 0.87, 0.78, 0.31, 0.68, 1.0],
      [1.68, 0.76, 0.84, 0.74, 0.33, 0.66, 0.98],
      [2.04, 0.66, 0.72, 0.62, 0.36, 0.62, 0.86],
    ],
    (z) => (z > 0.7 || z < -1.1 ? 0.04 : 0.01),
    0.66,
  );
  const hull = new THREE.Mesh(hullGeo, blackMat);
  hull.castShadow = true;
  hull.receiveShadow = true;
  group.add(hull);

  // Dark glass greenhouse wrapped cleanly below curved yellow dome roof
  const glassCore = new THREE.Mesh(
    extrudeProfileZ(
      [
        [-1.34, 0.98],
        [-0.94, 1.44],
        [0.44, 1.46],
        [0.88, 0.98],
      ],
      1.34,
      0.02,
      0.62,
    ),
    glassDark,
  );
  group.add(glassCore);

  // Iconic rounded yellow dome roof cap + yellow pillars
  const roofGeo = buildLoftedBody(
    [
      [-1.08, 0.64, 0.66, 0.56, 1.42, 1.46, 1.5],
      [-0.56, 0.7, 0.72, 0.62, 1.44, 1.51, 1.57],
      [0.14, 0.7, 0.72, 0.62, 1.44, 1.51, 1.56],
      [0.54, 0.64, 0.66, 0.56, 1.42, 1.46, 1.49],
    ],
    () => 0.035,
    0.6,
  );
  const roof = new THREE.Mesh(roofGeo, yellowMat);
  roof.castShadow = true;
  group.add(roof);

  for (const sx of [-1, 1]) {
    addPillarBar(group, new THREE.Vector3(sx * 0.7, 1.0, 0.88), new THREE.Vector3(sx * 0.64, 1.45, 0.48), 0.06, 0.06, yellowMat);
    addPillarBar(group, new THREE.Vector3(sx * 0.7, 1.0, -0.2), new THREE.Vector3(sx * 0.67, 1.48, -0.2), 0.055, 0.06, yellowMat);
    addPillarBar(group, new THREE.Vector3(sx * 0.7, 1.0, -1.3), new THREE.Vector3(sx * 0.64, 1.45, -0.96), 0.1, 0.09, yellowMat);
  }

  for (const bz of [2.14, -2.14]) {
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.14, 0.12), pbr.chrome);
    bumper.position.set(0, 0.44, bz);
    group.add(bumper);
    for (const sx of [-0.52, 0.52]) {
      const rider = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.15), pbr.bumperTrim);
      rider.position.set(sx, 0.48, bz + (bz > 0 ? 0.02 : -0.02));
      group.add(rider);
    }
  }

  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.28, 0.06), pbr.chrome);
  grille.position.set(0, 0.76, 2.08);
  group.add(grille);
  for (const sx of [-0.56, 0.56]) {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.155, 0.12, 18), pbr.chrome);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(sx, 0.8, 2.06);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.13, 18), headlights);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(sx, 0.8, 2.075);
    const blinker = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.042, 0.06, 12),
      new THREE.MeshBasicMaterial({ color: 0xf97316 }),
    );
    blinker.rotation.x = Math.PI / 2;
    blinker.position.set(sx, 0.6, 2.08);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.24, 0.07), brakeLights);
    tl.position.set(sx * 1.12, 0.8, -2.06);
    group.add(pod, lens, blinker, tl);
  }

  const beacon = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.15, 0.18),
    new THREE.MeshBasicMaterial({ color: 0xfde047 }),
  );
  beacon.position.set(0, 1.7, -0.05);
  const plateMat = new THREE.MeshStandardMaterial({
    map: makeSimplePlateTexture('MH 01 T 5624', '#facc15', '#0f172a', '#111827'),
    roughness: 0.38,
  });
  const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.115, 0.025), plateMat);
  frontPlate.position.set(0, 0.35, 2.18);
  const rearPlate = frontPlate.clone();
  rearPlate.position.set(0, 0.66, -2.09);
  group.add(beacon, frontPlate, rearPlate);

  addStyledWheelPair(group, wheels, frontSteerPivots, 1.28, 0.81, 0.34, 0.21, 'dish_classic', true);
  addStyledWheelPair(group, wheels, frontSteerPivots, -1.26, 0.81, 0.34, 0.21, 'dish_classic', false);

  return {
    group,
    wheels,
    frontSteerPivots,
    headlights,
    brakeLights,
    paintMaterials: [blackMat],
  };
}

/**
 * Gunmetal Luxury Garland Sedan (`vip_suv`)
 * Smooth lofted executive German sedan, framed dark glass greenhouse with chrome trim,
 * bold hexagonal chrome Singleframe grille with 4 interlocking rings,
 * and prominent white jasmine, yellow marigold & red rose hood garland with crimson bow!
 */
export function buildGarlandLuxurySedanModel(): BuiltVehicleModel {
  const pbr = getSharedVehiclePbrMaterials();
  const group = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  const frontSteerPivots: THREE.Object3D[] = [];
  const headlights = new THREE.MeshBasicMaterial({ color: 0xf0f9ff });
  const brakeLights = new THREE.MeshBasicMaterial({ color: 0xef4444 });

  addRefContactShadow(group, 2.28, 5.15);

  const paintMat = createAutomotivePaintMaterial(0x373f4b, 'metallic_clearcoat', {
    envMapIntensity: 1.9,
    metalness: 0.62,
    roughness: 0.18,
  });
  const glassDark = makeDarkGlassMat();

  // Smooth lofted executive 3-box sedan lower body (curved fenders, rounded nose, sleek trunk)
  const hullGeo = buildLoftedBody(
    [
      [-2.28, 0.72, 0.82, 0.72, 0.28, 0.58, 0.86],
      [-2.04, 0.84, 0.92, 0.84, 0.26, 0.62, 0.95],
      [-1.38, 0.88, 0.96, 0.88, 0.25, 0.64, 0.97],
      [-0.2, 0.86, 0.94, 0.86, 0.24, 0.62, 0.95],
      [0.98, 0.87, 0.95, 0.86, 0.25, 0.62, 0.93],
      [1.68, 0.84, 0.92, 0.82, 0.25, 0.58, 0.85],
      [2.12, 0.74, 0.82, 0.72, 0.26, 0.52, 0.74],
      [2.28, 0.62, 0.68, 0.58, 0.28, 0.48, 0.66],
    ],
    (z) => (z > 0.8 ? 0.025 : 0.01),
    0.66,
  );
  const hull = new THREE.Mesh(hullGeo, paintMat);
  hull.castShadow = true;
  hull.receiveShadow = true;
  group.add(hull);

  // Sleek framed greenhouse sitting cleanly ABOVE the beltline (zero metal slab over windows!)
  const glassCore = new THREE.Mesh(
    extrudeProfileZ(
      [
        [-1.38, 0.94],
        [-0.68, 1.36],
        [0.34, 1.38],
        [0.98, 0.92],
      ],
      1.42,
      0.02,
      0.64,
    ),
    glassDark,
  );
  group.add(glassCore);

  // Curved painted sedan roof cap + gunmetal A/B/C pillars + chrome window surround
  const roofCap = new THREE.Mesh(
    buildLoftedBody(
      [
        [-0.74, 0.66, 0.68, 0.58, 1.34, 1.36, 1.38],
        [-0.18, 0.7, 0.72, 0.62, 1.35, 1.38, 1.41],
        [0.38, 0.66, 0.68, 0.58, 1.34, 1.36, 1.38],
      ],
      () => 0.025,
      0.64,
    ),
    paintMat,
  );
  roofCap.castShadow = true;
  group.add(roofCap);

  for (const sx of [-1, 1]) {
    addPillarBar(group, new THREE.Vector3(sx * 0.78, 0.94, 0.96), new THREE.Vector3(sx * 0.66, 1.37, 0.36), 0.068, 0.065, paintMat);
    addPillarBar(group, new THREE.Vector3(sx * 0.74, 0.94, -0.18), new THREE.Vector3(sx * 0.7, 1.36, -0.18), 0.042, 0.06, pbr.bumperTrim);
    addPillarBar(group, new THREE.Vector3(sx * 0.78, 0.94, -1.36), new THREE.Vector3(sx * 0.66, 1.37, -0.68), 0.1, 0.09, paintMat);
    const chromeBelt = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.022, 2.26), pbr.chrome);
    chromeBelt.position.set(sx * 0.78, 0.955, -0.2);
    group.add(chromeBelt);
  }

  // Hexagonal chrome Singleframe grille + horizontal slats + 4 interlocking chrome rings
  const grilleRim = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.4, 0.06), pbr.chrome);
  grilleRim.position.set(0, 0.52, 2.27);
  const grilleCore = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.34, 0.07), pbr.bumperTrim);
  grilleCore.position.set(0, 0.52, 2.275);
  group.add(grilleRim, grilleCore);
  for (let i = -2; i <= 2; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.018, 0.078), pbr.chrome);
    slat.position.set(0, 0.52 + i * 0.062, 2.28);
    group.add(slat);
  }
  for (let i = 0; i < 4; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.009, 8, 18), pbr.chrome);
    ring.position.set((i - 1.5) * 0.062, 0.6, 2.325);
    group.add(ring);
  }

  // Matrix LED headlamps, taillights & body mirrors
  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.1, 0.06), headlights);
    hl.position.set(sx * 0.66, 0.64, 2.22);
    hl.rotation.y = sx * 0.24;
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.05), brakeLights);
    tl.position.set(sx * 0.62, 0.77, -2.28);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.09, 0.11), paintMat);
    mirror.position.set(sx * 0.96, 1.03, 0.48);
    group.add(hl, tl, mirror);
  }

  // Prominent festive Indian wedding/VIP flower garland seated CLEANLY ABOVE the sloped lofted hood!
  const jasmineMat = new THREE.MeshStandardMaterial({ color: 0xfefce8, roughness: 0.72 });
  const marigoldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.7 });
  const roseMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.64 });
  const hoodYAtZ = (z: number) => {
    // Interpolate approximate hood top surface height from our loft stations (+0.08m clearance!)
    if (z >= 1.68) return 0.85 - ((z - 1.68) / 0.6) * 0.19 + 0.09;
    return 0.93 - ((z - 0.98) / 0.7) * 0.08 + 0.09;
  };
  for (const sx of [-1, 1]) {
    for (let i = 0; i <= 9; i++) {
      const t = i / 9;
      const gx = sx * t * 0.78;
      const gz = 2.08 - t * 1.12;
      const gy = hoodYAtZ(gz);
      const flower = new THREE.Mesh(
        new THREE.SphereGeometry(i % 2 === 0 ? 0.062 : 0.052, 8, 8),
        i % 3 === 0 ? roseMat : i % 2 === 0 ? jasmineMat : marigoldMat,
      );
      flower.position.set(gx, gy, gz);
      group.add(flower);
    }
  }
  const bowCenter = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 10), roseMat);
  bowCenter.position.set(0, hoodYAtZ(2.08) + 0.01, 2.08);
  group.add(bowCenter);

  const plateMat = new THREE.MeshStandardMaterial({
    map: makeSimplePlateTexture('MH 01 V 0001'),
    roughness: 0.3,
  });
  const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.115, 0.025), plateMat);
  frontPlate.position.set(0, 0.37, 2.31);
  const rearPlate = frontPlate.clone();
  rearPlate.position.set(0, 0.66, -2.3);
  group.add(frontPlate, rearPlate);

  addStyledWheelPair(group, wheels, frontSteerPivots, 1.44, 0.89, 0.355, 0.24, 'luxury_multi', true);
  addStyledWheelPair(group, wheels, frontSteerPivots, -1.42, 0.89, 0.355, 0.24, 'luxury_multi', false);

  return {
    group,
    wheels,
    frontSteerPivots,
    headlights,
    brakeLights,
    paintMaterials: [paintMat],
  };
}

function makeHornOkTailgateTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#92400e';
    ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, 492, 236);
    ctx.fillStyle = '#15803d';
    ctx.fillRect(24, 24, 464, 72);
    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 46px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('HORN  OK  PLEASE', 256, 76);
    ctx.fillStyle = '#dc2626';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText('ALL INDIA PERMIT', 256, 152);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 28px monospace';
    ctx.fillText('USE DIPPER AT NIGHT', 256, 212);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Indian Wooden Tarpaulin Lorry (`truck` variant A)
 */
export function buildTarpaulinLorryModel(): BuiltVehicleModel {
  const pbr = getSharedVehiclePbrMaterials();
  const group = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  const frontSteerPivots: THREE.Object3D[] = [];
  const headlights = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const brakeLights = new THREE.MeshBasicMaterial({ color: 0xdc2626 });

  addRefContactShadow(group, 2.75, 7.6);

  const cabPaint = createAutomotivePaintMaterial(0x1d4ed8, 'satin_commercial');
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8b4513, roughness: 0.78 });
  const goldTrim = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.42 });
  const tarpMat = new THREE.MeshStandardMaterial({
    color: 0x4b5d3b,
    roughness: 0.92,
    metalness: 0.02,
  });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.34, 7.1), pbr.bumperTrim);
  chassis.position.set(0, 0.56, 0);
  group.add(chassis);

  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.22, 1.98, 1.92), cabPaint);
  cab.position.set(0, 1.68, 2.48);
  cab.castShadow = true;
  const crown = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.42, 1.25), goldTrim);
  crown.position.set(0, 2.86, 2.52);
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.76, 0.08), pbr.glassLaminated);
  windshield.position.set(0, 2.02, 3.44);
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.3, 0.16), pbr.bumperTrim);
  bumper.position.set(0, 0.62, 3.48);
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.54, 0.07), goldTrim);
  grille.position.set(0, 1.12, 3.46);
  group.add(cab, crown, windshield, bumper, grille);

  const bed = new THREE.Mesh(new THREE.BoxGeometry(2.36, 1.28, 4.92), woodMat);
  bed.position.set(0, 1.38, -1.04);
  bed.castShadow = true;
  const bedStripe = new THREE.Mesh(new THREE.BoxGeometry(2.39, 0.18, 4.94), goldTrim);
  bedStripe.position.set(0, 1.24, -1.04);
  const tailgate = new THREE.Mesh(
    new THREE.PlaneGeometry(2.3, 1.2),
    new THREE.MeshStandardMaterial({ map: makeHornOkTailgateTexture(), roughness: 0.55 }),
  );
  tailgate.rotation.y = Math.PI;
  tailgate.position.set(0, 1.38, -3.51);
  group.add(bed, bedStripe, tailgate);

  const tarpBody = new THREE.Mesh(new THREE.BoxGeometry(2.34, 0.88, 4.86), tarpMat);
  tarpBody.position.set(0, 2.42, -1.04);
  tarpBody.castShadow = true;
  const tarpArch = new THREE.Mesh(
    new THREE.CylinderGeometry(1.16, 1.16, 4.86, 14, 1, false, 0, Math.PI),
    tarpMat,
  );
  tarpArch.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  tarpArch.scale.set(0.42, 1, 1);
  tarpArch.position.set(0, 2.86, -1.04);
  group.add(tarpBody, tarpArch);
  for (let i = -2; i <= 2; i++) {
    const rope = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.04, 0.04), pbr.bumperTrim);
    rope.position.set(0, 2.02, -1.04 + i * 0.96);
    group.add(rope);
  }

  for (const sx of [-0.84, 0.84]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.08), headlights);
    hl.position.set(sx, 0.96, 3.47);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.06), brakeLights);
    tl.position.set(sx, 0.64, -3.52);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.36, 0.08), pbr.bumperTrim);
    mirror.position.set(sx * 1.48, 2.06, 3.16);
    group.add(hl, tl, mirror);
  }

  addStyledWheelPair(group, wheels, frontSteerPivots, 2.38, 1.08, 0.48, 0.28, 'truck_hd', true);
  addStyledWheelPair(group, wheels, frontSteerPivots, -1.25, 1.08, 0.48, 0.32, 'truck_hd', false);
  addStyledWheelPair(group, wheels, frontSteerPivots, -2.52, 1.08, 0.48, 0.32, 'truck_hd', false);

  return {
    group,
    wheels,
    frontSteerPivots,
    headlights,
    brakeLights,
    paintMaterials: [cabPaint],
  };
}

function makeContainerTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#d9531e';
    ctx.fillRect(0, 0, 512, 256);
    for (let x = 0; x < 512; x += 16) {
      ctx.fillStyle = x % 32 === 0 ? 'rgba(0,0,0,0.16)' : 'rgba(255,255,255,0.08)';
      ctx.fillRect(x, 0, 8, 256);
    }
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 148, 512, 18);
    ctx.fillRect(0, 182, 512, 12);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * White Cab + Orange Corrugated Container Semi-Trailer (`truck` variant B)
 */
export function buildContainerSemiTruckModel(): BuiltVehicleModel {
  const pbr = getSharedVehiclePbrMaterials();
  const group = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  const frontSteerPivots: THREE.Object3D[] = [];
  const headlights = new THREE.MeshBasicMaterial({ color: 0xfefce8 });
  const brakeLights = new THREE.MeshBasicMaterial({ color: 0xdc2626 });

  addRefContactShadow(group, 2.75, 8.2);

  const cabPaint = createAutomotivePaintMaterial(0xf1f5f9, 'satin_commercial');
  const containerMat = new THREE.MeshStandardMaterial({
    map: makeContainerTexture(),
    roughness: 0.56,
    metalness: 0.42,
  });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.34, 7.6), pbr.bumperTrim);
  chassis.position.set(0, 0.56, -0.1);
  group.add(chassis);

  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.34, 1.98), cabPaint);
  cab.position.set(0, 1.88, 2.66);
  cab.castShadow = true;
  const fairing = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.46, 1.24), cabPaint);
  fairing.position.set(0, 3.24, 2.36);
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.78, 0.08), pbr.glassLaminated);
  windshield.position.set(0, 2.28, 3.65);
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.76, 0.08), pbr.bumperTrim);
  grille.position.set(0, 1.22, 3.65);
  const hazardTri = new THREE.Mesh(
    new THREE.ConeGeometry(0.14, 0.22, 3),
    new THREE.MeshBasicMaterial({ color: 0xdc2626 }),
  );
  hazardTri.position.set(0, 1.24, 3.71);
  const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, 2.6, 10), pbr.chrome);
  stack.position.set(-1.16, 2.24, 1.62);
  group.add(cab, fairing, windshield, grille, hazardTri, stack);

  const container = new THREE.Mesh(new THREE.BoxGeometry(2.42, 2.54, 5.26), containerMat);
  container.position.set(0, 2.02, -1.24);
  container.castShadow = true;
  group.add(container);

  for (const sx of [-0.88, 0.88]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, 0.08), headlights);
    hl.position.set(sx, 0.86, 3.66);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.18, 0.07), brakeLights);
    tl.position.set(sx, 0.64, -3.92);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, 0.08), pbr.bumperTrim);
    mirror.position.set(sx * 1.48, 2.26, 3.36);
    group.add(hl, tl, mirror);
  }

  addStyledWheelPair(group, wheels, frontSteerPivots, 2.68, 1.1, 0.48, 0.28, 'truck_hd', true);
  addStyledWheelPair(group, wheels, frontSteerPivots, -0.95, 1.1, 0.48, 0.3, 'truck_hd', false);
  addStyledWheelPair(group, wheels, frontSteerPivots, -2.06, 1.1, 0.48, 0.3, 'truck_hd', false);
  addStyledWheelPair(group, wheels, frontSteerPivots, -3.17, 1.1, 0.48, 0.3, 'truck_hd', false);

  return {
    group,
    wheels,
    frontSteerPivots,
    headlights,
    brakeLights,
    paintMaterials: [cabPaint],
  };
}
