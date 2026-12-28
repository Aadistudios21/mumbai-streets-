import * as THREE from 'three';
import type { BuiltVehicleModel } from './VehicleModels';
import {
  addSoftContactShadow,
  createAutomotivePaintMaterial,
  ensureBoxProjectedUVs,
  getSharedVehiclePbrMaterials,
} from './pbrMaterials';

export type StyledWheelStyle =
  | 'forged_black'
  | 'bronze_6spoke'
  | 'steelie_black'
  | 'dish_classic'
  | 'luxury_multi'
  | 'truck_hd'
  | 'offroad_5spoke';

export function addRefContactShadow(parent: THREE.Group, width: number, length: number): void {
  addSoftContactShadow(parent, width, length);
}

/**
 * Smooth multi-station lofted 3D automotive hull with curved fenders, tumblehome,
 * rounded nose/tail caps, guaranteed outward normals, and box-projected UVs.
 * Each station: [z, halfWidthBottom, halfWidthMid, halfWidthShoulder, yBottom, yMid, yShoulder]
 */
export function buildLoftedBody(
  stations: Array<[number, number, number, number, number, number, number]>,
  crownFn: (z: number) => number,
  uvScale = 0.72,
): THREE.BufferGeometry {
  const ringCount = 10;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let s = 0; s < stations.length; s++) {
    const [z, wb, wm, ws, yb, ym, ys] = stations[s];
    const crown = crownFn(z);
    const pts: Array<[number, number]> = [
      [0, yb],
      [wb, yb + 0.02],
      [wm, ym],
      [ws, ys],
      [ws * 0.5, ys + 0.028 + crown * 0.75],
      [0, ys + 0.04 + crown],
      [-ws * 0.5, ys + 0.028 + crown * 0.75],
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
      indices.push(a, b, c, a, c, d);
    }
  }
  const rearCenterIdx = positions.length / 3;
  const r0 = stations[0];
  positions.push(0, (r0[4] + r0[6]) * 0.5, r0[0]);
  for (let r = 0; r < ringCount; r++) {
    indices.push(rearCenterIdx, (r + 1) % ringCount, r);
  }
  const frontCenterIdx = positions.length / 3;
  const sLast = stations[stations.length - 1];
  const fBase = (stations.length - 1) * ringCount;
  positions.push(0, (sLast[4] + sLast[6]) * 0.5, sLast[0]);
  for (let r = 0; r < ringCount; r++) {
    indices.push(frontCenterIdx, fBase + r, fBase + ((r + 1) % ringCount));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  ensureBoxProjectedUVs(geo, uvScale);
  return geo;
}

/**
 * Adds a sleek solid-strut pillar between two exact 3D points so cabin greenhouses
 * have zero gaps and crystal-clear framed glass windows.
 */
export function addPillarBar(
  parent: THREE.Group,
  a: THREE.Vector3,
  b: THREE.Vector3,
  width: number,
  depth: number,
  mat: THREE.Material,
): void {
  const up = new THREE.Vector3(0, 1, 0);
  const len = a.distanceTo(b);
  if (len < 0.01) return;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, len, depth), mat);
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
  parent.add(mesh);
}

/**
 * Extrudes a 2D automotive side silhouette (zForward, yUp) symmetrically across X width,
 * rotated so +Z in local space is always vehicle forward. Small bevel prevents bloating.
 */
export function extrudeProfileZ(
  pts: Array<[number, number]>,
  width: number,
  bevel = 0.02,
  uvScale = 0.65,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: bevel > 0 ? 2 : 0,
    curveSegments: 10,
  });
  geo.translate(0, 0, -width * 0.5);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  ensureBoxProjectedUVs(geo, uvScale);
  return geo;
}

export function makeSimplePlateTexture(
  text: string,
  bgHex = '#f1f5f9',
  fgHex = '#0f172a',
  stripeHex = '#1d4ed8',
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = stripeHex;
    ctx.fillRect(0, 0, 24, 64);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(5, 14, 14, 14);
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 252, 60);
    ctx.fillStyle = fgHex;
    ctx.font = 'bold 24px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 140, 34);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildStyledWheel(
  radius: number,
  width: number,
  style: StyledWheelStyle,
  sign: 1 | -1,
  isFront: boolean,
): { pivot: THREE.Group; spin: THREE.Group } {
  const pbr = getSharedVehiclePbrMaterials();
  const pivot = new THREE.Group();
  const spin = new THREE.Group();

  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width, style === 'truck_hd' ? 22 : 28),
    pbr.tire,
  );
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  tire.receiveShadow = true;
  spin.add(tire);

  const outerX = sign * (width * 0.5 - 0.008);
  const rimR = radius * (style === 'forged_black' || style === 'luxury_multi' ? 0.74 : 0.62);

  // Shallow dark inner backing drum so spokes, drilled rotors & calipers sit clearly in front!
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(rimR * 1.0, rimR * 1.0, width * 0.32, 22),
    pbr.bumperTrim,
  );
  barrel.rotation.z = Math.PI / 2;
  barrel.position.x = -sign * (width * 0.14);
  spin.add(barrel);

  const rimMat =
    style === 'forged_black'
      ? new THREE.MeshPhysicalMaterial({
          color: 0x1b2028,
          metalness: 0.9,
          roughness: 0.24,
          clearcoat: 0.85,
          envMapIntensity: 1.65,
        })
      : style === 'bronze_6spoke'
        ? new THREE.MeshPhysicalMaterial({
            color: 0x8f6b43,
            metalness: 0.86,
            roughness: 0.3,
            clearcoat: 0.7,
            envMapIntensity: 1.55,
          })
        : style === 'steelie_black'
          ? new THREE.MeshStandardMaterial({
              color: 0x1e2229,
              metalness: 0.72,
              roughness: 0.42,
            })
          : style === 'offroad_5spoke'
            ? new THREE.MeshStandardMaterial({
                color: 0x3b424c,
                metalness: 0.82,
                roughness: 0.34,
              })
            : style === 'truck_hd'
              ? new THREE.MeshStandardMaterial({
                  color: 0xd1d5db,
                  metalness: 0.68,
                  roughness: 0.44,
                })
              : pbr.rimAlloy;

  // Match lip finish to style (subtle gold pinstripe on forged black, machined alloy on luxury)
  const lipMat =
    style === 'forged_black'
      ? new THREE.MeshStandardMaterial({ color: 0xc99c4a, metalness: 0.88, roughness: 0.26 })
      : style === 'luxury_multi'
        ? new THREE.MeshStandardMaterial({ color: 0x9aa4b2, metalness: 0.86, roughness: 0.28 })
        : rimMat;
  const lip = new THREE.Mesh(
    new THREE.TorusGeometry(rimR * 0.96, radius * (style === 'forged_black' ? 0.026 : 0.036), 10, 26),
    lipMat,
  );
  lip.rotation.y = Math.PI / 2;
  lip.position.x = outerX;
  spin.add(lip);

  if (style === 'forged_black' || style === 'luxury_multi') {
    const spokePairs = style === 'forged_black' ? 7 : 10;
    for (let i = 0; i < spokePairs; i++) {
      const a = (i / spokePairs) * Math.PI * 2;
      const spread = style === 'forged_black' ? 0.14 : 0.0;
      const legs = style === 'forged_black' ? [-spread, spread] : [0];
      for (const s of legs) {
        const spoke = new THREE.Mesh(
          new THREE.BoxGeometry(0.022, rimR * 0.94, radius * 0.055),
          rimMat,
        );
        spoke.position.set(
          outerX - sign * 0.004,
          Math.cos(a + s * 0.55) * rimR * 0.48,
          Math.sin(a + s * 0.55) * rimR * 0.48,
        );
        spoke.rotation.x = -(a + s);
        spin.add(spoke);
      }
    }
    const rotor = new THREE.Mesh(
      new THREE.CylinderGeometry(rimR * 0.72, rimR * 0.72, 0.032, 22),
      pbr.brakeDisc,
    );
    rotor.rotation.z = Math.PI / 2;
    rotor.position.x = sign * (width * 0.24);
    const caliper = new THREE.Mesh(
      new THREE.BoxGeometry(0.068, radius * 0.34, radius * 0.22),
      style === 'forged_black' ? pbr.caliper : pbr.bumperTrim,
    );
    caliper.position.set(sign * (width * 0.31), radius * 0.16, isFront ? -rimR * 0.48 : rimR * 0.48);
    pivot.add(rotor, caliper);
  } else if (style === 'bronze_6spoke' || style === 'offroad_5spoke') {
    const count = style === 'bronze_6spoke' ? 6 : 5;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(0.034, rimR * 0.92, radius * 0.14),
        rimMat,
      );
      spoke.position.set(
        outerX - sign * 0.015,
        Math.cos(a) * rimR * 0.46,
        Math.sin(a) * rimR * 0.46,
      );
      spoke.rotation.x = -a;
      spin.add(spoke);
    }
  } else if (style === 'dish_classic') {
    const dish = new THREE.Mesh(
      new THREE.CylinderGeometry(rimR * 0.92, rimR * 0.92, 0.04, 22),
      pbr.rimAlloy,
    );
    dish.rotation.z = Math.PI / 2;
    dish.position.x = outerX - sign * 0.018;
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(rimR * 0.46, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
      pbr.chrome,
    );
    cap.rotation.z = sign > 0 ? -Math.PI / 2 : Math.PI / 2;
    cap.scale.set(1, 0.42, 1);
    cap.position.x = outerX - sign * 0.005;
    spin.add(dish, cap);
  } else if (style === 'steelie_black' || style === 'truck_hd') {
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(rimR * 0.92, rimR * 0.92, 0.04, 20),
      rimMat,
    );
    disc.rotation.z = Math.PI / 2;
    disc.position.x = outerX - sign * 0.025;
    spin.add(disc);
    const lugs = style === 'truck_hd' ? 8 : 5;
    for (let i = 0; i < lugs; i++) {
      const a = (i / lugs) * Math.PI * 2;
      const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.04, 8), pbr.chrome);
      nut.rotation.z = Math.PI / 2;
      nut.position.set(
        outerX + sign * 0.005,
        Math.cos(a) * rimR * 0.36,
        Math.sin(a) * rimR * 0.36,
      );
      spin.add(nut);
    }
  }

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.16, radius * 0.16, width + 0.024, 14),
    style === 'forged_black' ? pbr.caliper : style === 'truck_hd' ? pbr.bumperTrim : pbr.chrome,
  );
  hub.rotation.z = Math.PI / 2;
  spin.add(hub);

  pivot.add(spin);
  return { pivot, spin };
}

export function addStyledWheelPair(
  group: THREE.Group,
  wheels: THREE.Object3D[],
  frontSteerPivots: THREE.Object3D[],
  zPos: number,
  halfTrack: number,
  radius: number,
  width: number,
  style: StyledWheelStyle,
  steerable: boolean,
): void {
  for (const sign of [-1, 1] as const) {
    const { pivot, spin } = buildStyledWheel(radius, width, style, sign, steerable);
    pivot.position.set(sign * halfTrack, radius, zPos);
    group.add(pivot);
    wheels.push(spin);
    if (steerable) frontSteerPivots.push(pivot);
  }
}

/**
 * Teal-Cyan & Gold Hypercar (`blue_coupe`)
 * Multi-station lofted curved supercar body, dark obsidian teardrop canopy,
 * champagne-gold blades/trim, forged black-gold rims with red calipers, swan-neck GT wing.
 */
export function buildHypercarModel(): BuiltVehicleModel {
  const pbr = getSharedVehiclePbrMaterials();
  const group = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  const frontSteerPivots: THREE.Object3D[] = [];
  const headlights = new THREE.MeshBasicMaterial({ color: 0xe6fbff });
  const brakeLights = new THREE.MeshBasicMaterial({ color: 0xef4444 });

  addRefContactShadow(group, 2.52, 5.28);

  const paintMat = createAutomotivePaintMaterial(0x0b7b89, 'metallic_clearcoat', {
    envMapIntensity: 1.95,
    metalness: 0.62,
    roughness: 0.16,
  });
  const goldTrim = createAutomotivePaintMaterial(0xd6a64d, 'metallic_clearcoat', {
    metalness: 0.88,
    roughness: 0.22,
    envMapIntensity: 1.85,
  });
  const carbonMat = new THREE.MeshPhysicalMaterial({
    color: 0x12161c,
    metalness: 0.35,
    roughness: 0.3,
    clearcoat: 0.9,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.3,
  });
  const glassDarkMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b131d,
    metalness: 0.28,
    roughness: 0.03,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    ior: 1.54,
    envMapIntensity: 2.15,
    side: THREE.DoubleSide,
  });

  // Sculpted multi-station curved supercar hull (wide flared haunches, pinched waist, low nose)
  const hullGeo = buildLoftedBody(
    [
      [-2.24, 0.72, 0.84, 0.72, 0.26, 0.56, 0.86],
      [-2.04, 0.88, 0.98, 0.88, 0.24, 0.58, 0.91],
      [-1.38, 0.94, 1.03, 0.94, 0.23, 0.60, 0.94], // wide rear haunch
      [-0.68, 0.87, 0.93, 0.84, 0.21, 0.55, 0.88], // pinched waist scoop
      [0.08, 0.86, 0.92, 0.82, 0.20, 0.54, 0.86],  // low cockpit door
      [0.72, 0.88, 0.94, 0.85, 0.21, 0.55, 0.85],
      [1.36, 0.92, 1.00, 0.90, 0.22, 0.56, 0.81],  // front fender crown
      [1.86, 0.82, 0.89, 0.78, 0.22, 0.48, 0.69],
      [2.16, 0.68, 0.74, 0.62, 0.23, 0.42, 0.56],
      [2.28, 0.54, 0.58, 0.48, 0.24, 0.36, 0.47],
    ],
    (z) => (z > 0.6 && z < 1.85 ? 0.02 : z < -0.7 ? 0.035 : 0.0),
    0.68,
  );
  const lowerHull = new THREE.Mesh(hullGeo, paintMat);
  lowerHull.castShadow = true;
  lowerHull.receiveShadow = true;
  group.add(lowerHull);

  // Dark inner wheel-well liners (open-ended so rims & red calipers remain visible)
  const archMat = new THREE.MeshBasicMaterial({ color: 0x05070a, side: THREE.DoubleSide });
  for (const wz of [1.36, -1.38]) {
    const wr = wz > 0 ? 0.37 : 0.39;
    for (const sx of [-1, 1]) {
      const liner = new THREE.Mesh(
        new THREE.CylinderGeometry(wr, wr, 0.3, 18, 1, true, 0, Math.PI),
        archMat,
      );
      liner.rotation.z = Math.PI / 2;
      liner.position.set(sx * 0.88, wr - 0.01, wz);
      const back = new THREE.Mesh(new THREE.CircleGeometry(wr, 18), archMat);
      back.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
      back.position.set(sx * 0.73, wr - 0.01, wz);
      group.add(liner, back);
    }
  }

  // Wide rocker skirts, side intake scoop & gold aero blades tucked flush against lower loft
  for (const sx of [-1, 1]) {
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.055, 1.88), carbonMat);
    skirt.position.set(sx * 0.89, 0.215, -0.02);
    const goldPin = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.022, 1.84), goldTrim);
    goldPin.position.set(sx * 0.945, 0.22, -0.02);

    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.24, 0.52), carbonMat);
    intake.position.set(sx * 0.905, 0.56, -0.58);
    intake.rotation.y = sx * 0.1;
    const intakeGold = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.22, 0.055), goldTrim);
    intakeGold.position.set(sx * 0.945, 0.56, -0.38);
    intakeGold.rotation.x = 0.25;

    const mirrorPod = new THREE.Mesh(new THREE.SphereGeometry(0.072, 14, 10), goldTrim);
    mirrorPod.scale.set(1.36, 0.6, 0.82);
    mirrorPod.position.set(sx * 0.86, 0.94, 0.52);
    const mirrorStalk = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.042), carbonMat);
    mirrorStalk.position.set(sx * 0.77, 0.9, 0.52);
    mirrorStalk.rotation.z = sx * 0.3;

    group.add(skirt, goldPin, intake, intakeGold, mirrorPod, mirrorStalk);
  }

  // Sleek curved dark-obsidian teardrop canopy dome (no boxy pale glass!)
  const canopyGeo = buildLoftedBody(
    [
      [-1.36, 0.52, 0.56, 0.44, 0.92, 0.95, 0.97],
      [-0.78, 0.64, 0.65, 0.50, 0.90, 1.06, 1.15],
      [-0.14, 0.66, 0.67, 0.52, 0.88, 1.09, 1.22],
      [0.44, 0.64, 0.64, 0.49, 0.86, 1.06, 1.17],
      [0.98, 0.58, 0.58, 0.46, 0.83, 0.90, 0.94],
    ],
    () => 0.03,
    0.7,
  );
  const canopy = new THREE.Mesh(canopyGeo, glassDarkMat);
  canopy.castShadow = true;
  group.add(canopy);

  // Subtle curved champagne-gold racing stripe seated flush along roof & hood curvature
  const roofSpine = new THREE.Mesh(new THREE.SphereGeometry(0.14, 14, 10), goldTrim);
  roofSpine.scale.set(0.45, 0.14, 3.6);
  roofSpine.position.set(0, 1.245, -0.14);
  const hoodGold = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.014, 0.88), goldTrim);
  hoodGold.position.set(0, 0.72, 1.54);
  hoodGold.rotation.x = 0.25;
  group.add(roofSpine, hoodGold);

  // Rear carbon louver engine deck slats
  for (let i = 0; i < 4; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.022, 0.08), carbonMat);
    slat.position.set(0, 0.99 - i * 0.02, -0.96 - i * 0.16);
    slat.rotation.x = -0.16;
    group.add(slat);
  }

  // Tapered carbon front splitter + gold edge + recessed cooling intake flush with curved nose
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.036, 0.24), carbonMat);
  splitter.position.set(0, 0.22, 2.2);
  const splitterGold = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.016, 0.04), goldTrim);
  splitterGold.position.set(0, 0.226, 2.31);
  const noseIntake = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.14, 0.06), carbonMat);
  noseIntake.position.set(0, 0.34, 2.265);
  group.add(splitter, splitterGold, noseIntake);

  // Swept LED blade headlights seated flush into the tapered nose shoulders
  for (const sx of [-1, 1]) {
    const hlHousing = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.072, 0.1), carbonMat);
    hlHousing.position.set(sx * 0.48, 0.56, 2.02);
    hlHousing.rotation.set(0.26, sx * 0.36, -sx * 0.08);
    const hlBlade = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.032, 0.04), headlights);
    hlBlade.position.set(sx * 0.48, 0.565, 2.065);
    hlBlade.rotation.set(0.26, sx * 0.36, -sx * 0.08);
    group.add(hlHousing, hlBlade);
  }

  // Sculpted recessed rear diffuser, tucked gold fins, full-width LED tailbar, twin center titanium exhausts
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.19, 0.12), carbonMat);
  diffuser.position.set(0, 0.29, -2.23);
  group.add(diffuser);
  for (const dx of [-0.52, -0.26, 0, 0.26, 0.52]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.17, 0.1), goldTrim);
    fin.position.set(dx, 0.285, -2.27);
    group.add(fin);
  }
  const tailStrip = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.052, 0.04), brakeLights);
  tailStrip.position.set(0, 0.72, -2.26);
  for (const tx of [-0.14, 0.14]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.056, 0.16, 16), pbr.chrome);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(tx, 0.45, -2.28);
    const bore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 0.17, 14),
      new THREE.MeshBasicMaterial({ color: 0x05070a }),
    );
    bore.rotation.x = Math.PI / 2;
    bore.position.set(tx, 0.45, -2.286);
    group.add(pipe, bore);
  }

  // Tall swan-neck rear GT wing with champagne-gold endplates
  for (const sx of [-0.46, 0.46]) {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.36, 0.16), carbonMat);
    pylon.position.set(sx, 1.07, -1.96);
    pylon.rotation.x = -0.22;
    group.add(pylon);
  }
  const wingPlane = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.032, 0.32), carbonMat);
  wingPlane.position.set(0, 1.24, -2.06);
  wingPlane.rotation.x = 0.12;
  group.add(wingPlane);
  for (const sx of [-0.95, 0.95]) {
    const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.22, 0.38), goldTrim);
    endplate.position.set(sx, 1.22, -2.06);
    group.add(endplate);
  }

  const plateMat = new THREE.MeshStandardMaterial({
    map: makeSimplePlateTexture('MH 01 AP 07'),
    roughness: 0.32,
    metalness: 0.18,
  });
  const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.115, 0.025), plateMat);
  rearPlate.position.set(0, 0.59, -2.27);
  group.add(tailStrip, rearPlate);

  addStyledWheelPair(group, wheels, frontSteerPivots, 1.36, 0.94, 0.355, 0.25, 'forged_black', true);
  addStyledWheelPair(group, wheels, frontSteerPivots, -1.38, 0.96, 0.375, 0.29, 'forged_black', false);

  return {
    group,
    wheels,
    frontSteerPivots,
    headlights,
    brakeLights,
    paintMaterials: [paintMat],
  };
}

function makeBlazeTankTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#c81e1e';
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.moveTo(0, 92);
    ctx.lineTo(256, 52);
    ctx.lineTo(256, 128);
    ctx.lineTo(0, 128);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'italic bold 44px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('BLAZE', 132, 62);
    ctx.fillStyle = '#facc15';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('125', 216, 86);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Blaze Red 125cc Street Motorcycle (`motorcycle`)
 */
export function buildBlazeMotorcycleModel(): BuiltVehicleModel {
  const pbr = getSharedVehiclePbrMaterials();
  const group = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  const frontSteerPivots: THREE.Object3D[] = [];
  const headlights = new THREE.MeshBasicMaterial({ color: 0xfefce8 });
  const brakeLights = new THREE.MeshBasicMaterial({ color: 0xdc2626 });

  addRefContactShadow(group, 0.92, 2.3);

  const paintMat = createAutomotivePaintMaterial(0xc81e1e, 'metallic_clearcoat', {
    envMapIntensity: 1.85,
  });
  const tankDecalMat = new THREE.MeshPhysicalMaterial({
    map: makeBlazeTankTexture(),
    metalness: 0.42,
    roughness: 0.16,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
  });
  const darkMetal = pbr.bumperTrim;
  const springRed = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    metalness: 0.55,
    roughness: 0.25,
  });
  const engineAlloy = new THREE.MeshStandardMaterial({
    color: 0x3b424c,
    metalness: 0.78,
    roughness: 0.36,
  });

  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 1.15), darkMetal);
  spine.position.set(0, 0.62, 0.02);
  const downTube = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.68, 8), darkMetal);
  downTube.position.set(0, 0.48, 0.34);
  downTube.rotation.x = 0.52;
  group.add(spine, downTube);

  const tank = new THREE.Mesh(
    extrudeProfileZ(
      [
        [-0.08, 0.72],
        [0.06, 0.94],
        [0.34, 0.96],
        [0.52, 0.79],
        [0.44, 0.64],
        [-0.06, 0.67],
      ],
      0.34,
      0.025,
    ),
    paintMat,
  );
  tank.castShadow = true;
  group.add(tank);
  for (const sx of [-1, 1]) {
    const decal = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.22), tankDecalMat);
    decal.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
    decal.position.set(sx * 0.2, 0.82, 0.2);
    group.add(decal);
  }

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.11, 0.7), pbr.interior);
  seat.position.set(0, 0.73, -0.44);
  seat.castShadow = true;
  const tailCowl = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.12, 0.34), paintMat);
  tailCowl.position.set(0, 0.78, -0.82);
  tailCowl.rotation.x = 0.2;
  const grabRail = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.014, 8, 14, Math.PI), darkMetal);
  grabRail.rotation.x = Math.PI / 2;
  grabRail.rotation.z = Math.PI;
  grabRail.position.set(0, 0.82, -0.92);
  group.add(seat, tailCowl, grabRail);

  const engine = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 0.38), engineAlloy);
  engine.position.set(0, 0.43, 0.08);
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.048, 0.96, 12), pbr.chrome);
  exhaust.rotation.x = Math.PI / 2 - 0.14;
  exhaust.position.set(0.18, 0.34, -0.36);
  const heatShield = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.075, 0.56), darkMetal);
  heatShield.position.set(0.225, 0.36, -0.42);
  heatShield.rotation.x = -0.14;
  group.add(engine, exhaust, heatShield);

  for (const sx of [-0.15, 0.15]) {
    const shock = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.38, 10), springRed);
    shock.position.set(sx, 0.54, -0.66);
    shock.rotation.x = 0.36;
    group.add(shock);
  }
  const sareeGuard = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.24, 0.32), darkMetal);
  sareeGuard.position.set(-0.18, 0.48, -0.78);
  group.add(sareeGuard);

  const forkPivot = new THREE.Group();
  forkPivot.position.set(0, 0.31, 0.72);
  for (const sx of [-0.095, 0.095]) {
    const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.76, 10), pbr.chrome);
    fork.position.set(sx, 0.35, -0.09);
    fork.rotation.x = -0.32;
    forkPivot.add(fork);
  }
  const handleBar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.68, 8), darkMetal);
  handleBar.rotation.z = Math.PI / 2;
  handleBar.position.set(0, 0.69, -0.2);
  const speedo = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.06, 0.08),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
  );
  speedo.position.set(0, 0.71, -0.09);
  speedo.rotation.x = -0.5;
  for (const sx of [-1, 1]) {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 6), darkMetal);
    stem.position.set(sx * 0.28, 0.78, -0.18);
    stem.rotation.z = -sx * 0.35;
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.055, 0.02), darkMetal);
    mirror.position.set(sx * 0.34, 0.85, -0.18);
    forkPivot.add(stem, mirror);
  }
  const cowl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.16), paintMat);
  cowl.position.set(0, 0.56, 0.01);
  const headLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.06, 14), headlights);
  headLamp.rotation.x = Math.PI / 2;
  headLamp.position.set(0, 0.55, 0.09);
  const fenderFront = new THREE.Mesh(
    new THREE.CylinderGeometry(0.34, 0.34, 0.14, 14, 1, false, -0.8, 1.6),
    paintMat,
  );
  fenderFront.rotation.z = Math.PI / 2;

  const makeMotoWheel = () => {
    const wp = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.058, 10, 24), pbr.tire);
    tire.rotation.y = Math.PI / 2;
    tire.castShadow = true;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.018, 6, 20), darkMetal);
    rim.rotation.y = Math.PI / 2;
    const rimAccent = new THREE.Mesh(new THREE.TorusGeometry(0.214, 0.006, 6, 20), springRed);
    rimAccent.rotation.y = Math.PI / 2;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.09, 12), engineAlloy);
    hub.rotation.z = Math.PI / 2;
    wp.add(tire, rim, rimAccent, hub);
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.39, 0.022), darkMetal);
      sp.rotation.x = (i / 6) * Math.PI;
      wp.add(sp);
    }
    return wp;
  };

  const frontWheel = makeMotoWheel();
  const frontDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.014, 18), pbr.brakeDisc);
  frontDisc.rotation.z = Math.PI / 2;
  frontDisc.position.x = -0.058;
  forkPivot.add(handleBar, speedo, cowl, headLamp, fenderFront, frontWheel, frontDisc);
  frontSteerPivots.push(forkPivot);
  wheels.push(frontWheel);

  const rearWheel = makeMotoWheel();
  rearWheel.position.set(0, 0.31, -0.74);
  wheels.push(rearWheel);

  const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.075, 0.06), brakeLights);
  tailLight.position.set(0, 0.77, -0.99);
  const rearPlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.095, 0.02),
    new THREE.MeshStandardMaterial({ map: makeSimplePlateTexture('MH 15 DF 8241'), roughness: 0.4 }),
  );
  rearPlate.position.set(0, 0.62, -1.03);
  rearPlate.rotation.x = -0.22;

  const jacket = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 0.46, 0.24),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.76 }),
  );
  jacket.position.set(0, 1.09, -0.2);
  jacket.rotation.x = 0.32;
  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.145, 14, 12),
    createAutomotivePaintMaterial(0xf8fafc, 'gloss_solid'),
  );
  helmet.position.set(0, 1.44, -0.14);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.14), pbr.glassSmoked);
  visor.position.set(0, 1.43, -0.02);

  group.add(forkPivot, rearWheel, tailLight, rearPlate, jacket, helmet, visor);
  return {
    group,
    wheels,
    frontSteerPivots,
    headlights,
    brakeLights,
    paintMaterials: [paintMat],
  };
}

function makeHoneycombGrilleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#111419';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#374151';
    ctx.lineWidth = 4;
    for (let y = 10; y < 128; y += 22) {
      for (let x = ((y / 22) % 2) * 14; x < 256; x += 28) {
        ctx.beginPath();
        ctx.moveTo(x + 7, y);
        ctx.lineTo(x + 21, y);
        ctx.lineTo(x + 28, y + 11);
        ctx.lineTo(x + 21, y + 22);
        ctx.lineTo(x + 7, y + 22);
        ctx.lineTo(x, y + 11);
        ctx.closePath();
        ctx.stroke();
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Metallic Orange Crew-Cab Pickup (`yellow_suv`)
 * Lower beltline hull, framed open-glass crew cab, TRUE recessed dark cargo bed with side rails,
 * matte-black sport roll-bar, honeycomb grille, silver skid plate, bronze 6-spoke alloys.
 */
export function buildOrangePickupModel(): BuiltVehicleModel {
  const pbr = getSharedVehiclePbrMaterials();
  const group = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  const frontSteerPivots: THREE.Object3D[] = [];
  const headlights = new THREE.MeshBasicMaterial({ color: 0xfffbeb });
  const brakeLights = new THREE.MeshBasicMaterial({ color: 0xdc2626 });

  addRefContactShadow(group, 2.38, 5.55);

  const paintMat = createAutomotivePaintMaterial(0xd95614, 'metallic_clearcoat', {
    envMapIntensity: 1.85,
    metalness: 0.54,
    roughness: 0.2,
  });
  const blackTrim = pbr.bumperTrim;
  const silverSkid = new THREE.MeshStandardMaterial({
    color: 0xb8c2cc,
    metalness: 0.82,
    roughness: 0.34,
  });
  const glassDark = new THREE.MeshPhysicalMaterial({
    color: 0x0e1925,
    metalness: 0.24,
    roughness: 0.04,
    clearcoat: 1.0,
    envMapIntensity: 2.0,
    side: THREE.DoubleSide,
  });

  // Lower sculpted pickup hull BELOW beltline (zero solid cab slab swallowing glass!)
  const hull = new THREE.Mesh(
    extrudeProfileZ(
      [
        [-2.52, 0.44],
        [-2.52, 0.88],
        [-0.78, 0.88],
        [-0.78, 1.18],
        [1.12, 1.18],
        [2.36, 1.12],
        [2.50, 0.84],
        [2.46, 0.44],
      ],
      1.84,
      0.025,
      0.62,
    ),
    paintMat,
  );
  hull.castShadow = true;
  hull.receiveShadow = true;
  group.add(hull);

  // TRUE recessed open rear cargo bed (dark bed liner + orange side walls + tailgate!)
  const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.14, 1.72), blackTrim);
  bedFloor.position.set(0, 0.86, -1.66);
  group.add(bedFloor);
  for (const sx of [-0.88, 0.88]) {
    const bedWall = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, 1.76), paintMat);
    bedWall.position.set(sx, 1.02, -1.66);
    bedWall.castShadow = true;
    const bedRail = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.04, 1.76), blackTrim);
    bedRail.position.set(sx, 1.24, -1.66);
    group.add(bedWall, bedRail);
  }
  const tailgate = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.46, 0.11), paintMat);
  tailgate.position.set(0, 1.02, -2.5);
  tailgate.castShadow = true;
  const tailCap = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.04, 0.13), blackTrim);
  tailCap.position.set(0, 1.255, -2.5);
  const tailHandle = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.04), blackTrim);
  tailHandle.position.set(0, 1.12, -2.56);
  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.18, 0.22), blackTrim);
  rearBumper.position.set(0, 0.5, -2.56);
  group.add(tailgate, tailCap, tailHandle, rearBumper);

  // Framed crew-cab greenhouse with crisp dark glass & painted roof cap + A/B/C pillars
  const roofCap = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.08, 1.32), paintMat);
  roofCap.position.set(0, 1.74, -0.14);
  roofCap.castShadow = true;
  group.add(roofCap);

  const cabinCore = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.5, 1.24), glassDark);
  cabinCore.position.set(0, 1.46, -0.16);
  const windshield = new THREE.Mesh(new THREE.PlaneGeometry(1.58, 0.66), glassDark);
  windshield.position.set(0, 1.47, 0.78);
  windshield.rotation.x = -0.58;
  group.add(cabinCore, windshield);

  for (const sx of [-1, 1]) {
    addPillarBar(
      group,
      new THREE.Vector3(sx * 0.85, 1.18, 1.04),
      new THREE.Vector3(sx * 0.78, 1.72, 0.5),
      0.08,
      0.08,
      paintMat,
    );
    addPillarBar(
      group,
      new THREE.Vector3(sx * 0.84, 1.18, -0.12),
      new THREE.Vector3(sx * 0.79, 1.72, -0.12),
      0.055,
      0.075,
      blackTrim,
    );
    addPillarBar(
      group,
      new THREE.Vector3(sx * 0.85, 1.18, -0.78),
      new THREE.Vector3(sx * 0.78, 1.72, -0.78),
      0.11,
      0.11,
      paintMat,
    );
  }

  // Matte-black sport roll-bar tubing behind crew cab inside bed rails
  for (const sx of [-0.74, 0.74]) {
    const legUp = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.54, 10), blackTrim);
    legUp.position.set(sx, 1.48, -0.94);
    const legBack = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.92, 10), blackTrim);
    legBack.position.set(sx, 1.44, -1.36);
    legBack.rotation.x = 0.88;
    group.add(legUp, legBack);
  }
  const crossBar = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 1.5, 10), blackTrim);
  crossBar.rotation.z = Math.PI / 2;
  crossBar.position.set(0, 1.74, -0.94);
  group.add(crossBar);

  // Wide matte-black off-road fender flares, side steps & mirrors
  for (const sx of [-1, 1]) {
    for (const wz of [1.56, -1.58]) {
      const flare = new THREE.Mesh(
        new THREE.TorusGeometry(0.45, 0.065, 10, 20, Math.PI * 1.04),
        blackTrim,
      );
      flare.rotation.y = Math.PI / 2;
      flare.rotation.z = -0.02 * Math.PI;
      flare.position.set(sx * 0.94, 0.43, wz);
      group.add(flare);
    }
    const step = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 2.02), blackTrim);
    step.position.set(sx * 0.98, 0.36, 0.02);
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 0.2), blackTrim);
    mirror.position.set(sx * 1.02, 1.28, 0.56);
    group.add(step, mirror);
  }

  // Honeycomb grille + silver front skid plate + headlights + taillights + flush plates
  const grilleBezel = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.38, 0.08), blackTrim);
  grilleBezel.position.set(0, 0.89, 2.51);
  const grilleMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.08, 0.32),
    new THREE.MeshStandardMaterial({ map: makeHoneycombGrilleTexture(), roughness: 0.58 }),
  );
  grilleMesh.position.set(0, 0.89, 2.56);
  const skidPlate = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.22, 0.14), silverSkid);
  skidPlate.position.set(0, 0.46, 2.48);
  skidPlate.rotation.x = 0.28;
  group.add(grilleBezel, grilleMesh, skidPlate);

  for (const sx of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.15, 0.07), headlights);
    hl.position.set(sx * 0.72, 0.93, 2.51);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.32, 0.06), brakeLights);
    tl.position.set(sx * 0.88, 1.0, -2.56);
    group.add(hl, tl);
  }

  const plateMat = new THREE.MeshStandardMaterial({
    map: makeSimplePlateTexture('MH 04 PK 4412'),
    roughness: 0.35,
  });
  const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.115, 0.025), plateMat);
  frontPlate.position.set(0, 0.61, 2.54);
  const rearPlate = frontPlate.clone();
  rearPlate.position.set(0, 0.51, -2.68);
  group.add(frontPlate, rearPlate);

  addStyledWheelPair(group, wheels, frontSteerPivots, 1.56, 0.92, 0.43, 0.29, 'bronze_6spoke', true);
  addStyledWheelPair(group, wheels, frontSteerPivots, -1.58, 0.92, 0.43, 0.29, 'bronze_6spoke', false);

  return {
    group,
    wheels,
    frontSteerPivots,
    headlights,
    brakeLights,
    paintMaterials: [paintMat],
  };
}
