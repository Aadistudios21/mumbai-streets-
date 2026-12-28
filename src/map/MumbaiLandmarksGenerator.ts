import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BuildingCollider } from './BuildingGenerator';
import { latLonToLocal } from './CoordinateSystem';

export interface MumbaiHeroLandmarks {
  group: THREE.Group;
  restrictedColliders: BuildingCollider[];
  setNightMode: (emissiveIntensity: number) => void;
  dispose: () => void;
}

function makeTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return tex;
}

function createOnionDomeGeometry(
  maxRadius: number,
  height: number,
  radialSegments = 20,
): THREE.LatheGeometry {
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(maxRadius * 0.86, 0),
    new THREE.Vector2(maxRadius * 0.99, height * 0.16),
    new THREE.Vector2(maxRadius * 1.0, height * 0.34),
    new THREE.Vector2(maxRadius * 0.84, height * 0.56),
    new THREE.Vector2(maxRadius * 0.52, height * 0.78),
    new THREE.Vector2(maxRadius * 0.18, height * 0.93),
    new THREE.Vector2(0.01, height),
  ];
  return new THREE.LatheGeometry(profile, radialSegments);
}

function createTetrapodGeometry(armLength = 1.65): THREE.BufferGeometry {
  const dirs = [
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0.9428, -0.3333, 0),
    new THREE.Vector3(-0.4714, -0.3333, 0.8165),
    new THREE.Vector3(-0.4714, -0.3333, -0.8165),
  ];
  const up = new THREE.Vector3(0, 1, 0);
  const parts: THREE.BufferGeometry[] = [];
  for (const dir of dirs) {
    const leg = new THREE.CylinderGeometry(0.24, 0.44, armLength, 6);
    leg.translate(0, armLength * 0.42, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize());
    leg.applyQuaternion(q);
    parts.push(leg.index ? leg.toNonIndexed() : leg);
    if (leg.index) leg.dispose();
  }
  const merged = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  return merged;
}

/**
 * Builds photo-accurate multi-part 3D hero landmarks placed directly at verified
 * OpenStreetMap / GPS coordinates across Mumbai:
 * 1. Gateway of India (Apollo Bunder · 18.9220°N, 72.8347°E)
 * 2. The Taj Mahal Palace Hotel & Taj Tower (18.92204°N, 72.83313°E)
 * 3. Chhatrapati Shivaji Maharaj Terminus / CSMT (18.93989°N, 72.83529°E)
 * 4. Rajabai Clock Tower (18.92966°N, 72.83004°E) & Flora Fountain (18.93242°N, 72.83178°E)
 * 5. Marine Drive Promenade, Seawall Tetrapods & Queen's Necklace Lights
 * 6. Haji Ali Dargah & Sea Causeway (18.98284°N, 72.80881°E)
 * 7. Bandra-Worli Sea Link Twin Cable-Stayed Pylons (19.0368°N, 72.81733°E)
 * 8. CSIA Mumbai Airport Terminal 2 (SOM Canopy), HOK ATC Tower, Runway 09/27 & Airliner
 */
export function buildMumbaiHeroLandmarks(): MumbaiHeroLandmarks {
  const group = new THREE.Group();
  group.name = 'mumbai-hero-landmarks';
  const restrictedColliders: BuildingCollider[] = [];
  const disposableTextures: THREE.CanvasTexture[] = [];
  const disposableMaterials: THREE.Material[] = [];

  const regTex = (t: THREE.CanvasTexture): THREE.CanvasTexture => {
    disposableTextures.push(t);
    return t;
  };
  const regMat = <T extends THREE.Material>(m: T): T => {
    disposableMaterials.push(m);
    return m;
  };

  // --- Shared Architectural Procedural Textures ---
  const basaltTex = regTex(
    makeTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#c8aa7a';
      ctx.fillRect(0, 0, w, h);
      // Warm yellow-grey basalt ashlar courses + Indo-Saracenic carved arch bays
      for (let y = 0; y < h; y += 24) {
        ctx.fillStyle = y % 48 === 0 ? 'rgba(92, 68, 42, 0.14)' : 'rgba(255, 244, 214, 0.12)';
        ctx.fillRect(0, y, w, 2);
      }
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 3; col++) {
          const ax = col * 84 + 42;
          const ay = row * 128 + 38;
          ctx.fillStyle = '#6f5638';
          ctx.beginPath();
          ctx.arc(ax, ay, 22, Math.PI, 0);
          ctx.lineTo(ax + 22, ay + 64);
          ctx.lineTo(ax - 22, ay + 64);
          ctx.closePath();
          ctx.fill();
          // Lattice jali screen grid
          ctx.strokeStyle = '#d7be92';
          ctx.lineWidth = 2;
          for (let lx = ax - 14; lx <= ax + 14; lx += 7) {
            ctx.beginPath();
            ctx.moveTo(lx, ay - 6);
            ctx.lineTo(lx, ay + 62);
            ctx.stroke();
          }
        }
      }
    }),
  );

  const tajArcadeTex = regTex(
    makeTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#f3ece0';
      ctx.fillRect(0, 0, w, h);
      // Lower sandstone ground courses & rhythmic arched veranda loggias
      for (let r = 0; r < 5; r++) {
        const y0 = r * 50;
        ctx.fillStyle = r === 4 ? '#9c7c58' : '#e4d8c5';
        ctx.fillRect(0, y0, w, 48);
        ctx.fillStyle = '#b9a68e';
        ctx.fillRect(0, y0 + 45, w, 3);
        for (let c = 0; c < 6; c++) {
          const x = c * 42 + 21;
          ctx.fillStyle = '#1f2937';
          ctx.beginPath();
          ctx.arc(x, y0 + 18, 11, Math.PI, 0);
          ctx.lineTo(x + 11, y0 + 40);
          ctx.lineTo(x - 11, y0 + 40);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#d6c4ac';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
    }, 3, 1),
  );

  const csmtGothicTex = regTex(
    makeTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#d9b57c';
      ctx.fillRect(0, 0, w, h);
      // Alternating Porbandar buff sandstone & deep terracotta red stone bands
      for (let r = 0; r < 3; r++) {
        const y0 = r * 85;
        ctx.fillStyle = '#993e2e';
        ctx.fillRect(0, y0, w, 9);
        for (let c = 0; c < 4; c++) {
          const cx = c * 64 + 32;
          // Pointed Venetian Gothic arch & twin lancets
          ctx.fillStyle = '#8b3527';
          ctx.beginPath();
          ctx.moveTo(cx - 21, y0 + 76);
          ctx.lineTo(cx - 21, y0 + 34);
          ctx.quadraticCurveTo(cx, y0 + 8, cx + 21, y0 + 34);
          ctx.lineTo(cx + 21, y0 + 76);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = '#243447';
          for (const ox of [-9, 9]) {
            ctx.beginPath();
            ctx.arc(cx + ox, y0 + 38, 6.5, Math.PI, 0);
            ctx.lineTo(cx + ox + 6.5, y0 + 72);
            ctx.lineTo(cx + ox - 6.5, y0 + 72);
            ctx.closePath();
            ctx.fill();
          }
          // Upper quatrefoil oculus
          ctx.fillStyle = '#f5d08a';
          ctx.beginPath();
          ctx.arc(cx, y0 + 23, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }, 3, 1),
  );

  const clockDialTex = regTex(
    makeTexture(256, 256, (ctx, w, h) => {
      const cx = w * 0.5;
      const cy = h * 0.5;
      ctx.fillStyle = '#3b2e22';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#fef6dc';
      ctx.beginPath();
      ctx.arc(cx, cy, 114, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 10;
      ctx.stroke();
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6;
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = i % 3 === 0 ? 7 : 4;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 82, cy + Math.sin(a) * 82);
        ctx.lineTo(cx + Math.cos(a) * 102, cy + Math.sin(a) * 102);
        ctx.stroke();
      }
      // Classic 10:10 clock hands
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx - 52, cy - 34);
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + 68, cy - 54);
      ctx.stroke();
    }),
  );

  const roseWindowTex = regTex(
    makeTexture(256, 256, (ctx, w, h) => {
      const cx = w * 0.5;
      const cy = h * 0.5;
      ctx.fillStyle = '#7f2f23';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#1e3a5f';
      ctx.beginPath();
      ctx.arc(cx, cy, 108, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6;
        ctx.fillStyle = i % 2 === 0 ? '#f59e0b' : '#60a5fa';
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * 66, cy + Math.sin(a) * 66, 17, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = '#e7c589';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(cx, cy, 108, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 30, 0, Math.PI * 2);
      ctx.fillStyle = '#fde68a';
      ctx.fill();
    }),
  );

  const t2CanopyTex = regTex(
    makeTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(0, 0, w, h);
      // SOM Terminal 2 warm peacock-eye ocellated coffer skylight pattern
      for (let y = 16; y < h; y += 32) {
        for (let x = 16; x < w; x += 32) {
          ctx.fillStyle = '#e2e8f0';
          ctx.beginPath();
          ctx.arc(x, y, 12, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = (x + y) % 64 === 0 ? '#f59e0b' : '#38bdf8';
          ctx.beginPath();
          ctx.arc(x, y, 5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }, 8, 3),
  );

  const runwayTex = regTex(
    makeTexture(256, 1024, (ctx, w, h) => {
      ctx.fillStyle = '#1e2430';
      ctx.fillRect(0, 0, w, h);
      // Edge stripes
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(10, 0, 5, h);
      ctx.fillRect(w - 15, 0, 5, h);
      // Centerline dashes
      for (let y = 90; y < h - 90; y += 64) {
        ctx.fillRect(w * 0.5 - 4, y, 8, 36);
      }
      // Zebra thresholds at both ends
      for (const baseY of [20, h - 62]) {
        for (let x = 26; x < w - 26; x += 20) {
          ctx.fillRect(x, baseY, 10, 42);
        }
      }
      // Runway numbers 09 / 27
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 34px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('09', w * 0.5, 104);
      ctx.save();
      ctx.translate(w * 0.5, h - 92);
      ctx.rotate(Math.PI);
      ctx.fillText('27', 0, 12);
      ctx.restore();
    }),
  );

  // --- Shared Architectural Materials ---
  const basaltMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xd9be90,
      map: basaltTex,
      roughness: 0.78,
      metalness: 0.06,
    }),
  );
  const sandstoneMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xd4b27c,
      roughness: 0.8,
      metalness: 0.05,
    }),
  );
  const warmStoneMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xba905a,
      roughness: 0.84,
      metalness: 0.05,
    }),
  );
  const redTerracottaMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x9b3123,
      roughness: 0.72,
      metalness: 0.08,
    }),
  );
  const tajArcadeMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xf4ede2,
      map: tajArcadeTex,
      roughness: 0.74,
      metalness: 0.05,
    }),
  );
  const csmtBodyMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xe3c28d,
      map: csmtGothicTex,
      roughness: 0.76,
      metalness: 0.06,
    }),
  );
  const whiteMarbleMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xf6f5f0,
      roughness: 0.36,
      metalness: 0.08,
    }),
  );
  const creamStoneMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xede6d8,
      roughness: 0.65,
      metalness: 0.06,
    }),
  );
  const concretePanelTex = regTex(
    makeTexture(
      256,
      256,
      (ctx, w, h) => {
        ctx.fillStyle = '#c4cbd2';
        ctx.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 64) {
          ctx.fillStyle = 'rgba(40, 48, 56, 0.22)';
          ctx.fillRect(0, y, w, 2);
        }
        for (let x = 0; x < w; x += 64) {
          ctx.fillStyle = 'rgba(40, 48, 56, 0.16)';
          ctx.fillRect(x, 0, 2, h);
        }
        for (let i = 0; i < 1600; i++) {
          ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(25,30,36,0.06)';
          ctx.fillRect((i * 113) % w, (i * 71) % h, 2, 2);
        }
      },
      2,
      4,
    ),
  );
  const concreteMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xd0d6dc,
      map: concretePanelTex,
      roughness: 0.72,
      metalness: 0.08,
    }),
  );
  const tetrapodMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x5c646d,
      roughness: 0.92,
      metalness: 0.05,
    }),
  );
  const foamMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.6,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const csmtNightLights: Array<{ light: THREE.PointLight; maxIntensity: number }> = [];
  const stadiumLightMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0xfef9c3,
      emissiveIntensity: 0.35,
      roughness: 0.2,
    }),
  );
  const ironFenceMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x18181b,
      roughness: 0.45,
      metalness: 0.82,
    }),
  );
  const cableMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.35,
      metalness: 0.65,
    }),
  );
  const glassMat = regMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x1e3a5f,
      roughness: 0.14,
      metalness: 0.45,
      clearcoat: 0.9,
    }),
  );
  const t2RoofMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      map: t2CanopyTex,
      emissive: 0xfef3c7,
      emissiveIntensity: 0.14,
      roughness: 0.42,
      metalness: 0.18,
    }),
  );
  const clockDialMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: clockDialTex,
      emissive: 0xfde68a,
      emissiveMap: clockDialTex,
      emissiveIntensity: 0.4,
      roughness: 0.35,
    }),
  );
  const roseWindowMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: roseWindowTex,
      emissive: 0xf59e0b,
      emissiveMap: roseWindowTex,
      emissiveIntensity: 0.32,
      roughness: 0.35,
    }),
  );
  const warningMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.35,
      roughness: 0.4,
    }),
  );
  const lampGlowMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xffedd5,
      emissive: 0xf59e0b,
      emissiveIntensity: 0.45,
      roughness: 0.25,
    }),
  );
  const goldFinialMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xb45309,
      emissiveIntensity: 0.22,
      roughness: 0.24,
      metalness: 0.85,
    }),
  );
  const fenceMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.68,
      metalness: 0.4,
    }),
  );

  // =========================================================================
  // 1. GATEWAY OF INDIA (Apollo Bunder · 18.9220°N, 72.8347°E)
  // =========================================================================
  {
    const pos = latLonToLocal(18.9220, 72.8347);
    const gw = new THREE.Group();
    gw.position.set(pos.x, 0, pos.z);
    gw.rotation.y = THREE.MathUtils.degToRad(58);

    // Harbour landing ghats & stone ceremonial terrace (flush with waterfront road level)
    const plaza = new THREE.Mesh(new THREE.BoxGeometry(34, 0.36, 16), warmStoneMat);
    plaza.position.set(0, 0.18, 0);
    plaza.receiveShadow = true;
    gw.add(plaza);

    for (let step = 0; step < 3; step++) {
      const stair = new THREE.Mesh(new THREE.BoxGeometry(28 + step * 2.5, 0.18, 2.0), sandstoneMat);
      stair.position.set(0, 0.12 + (2 - step) * 0.09, 8.8 + step * 1.4);
      stair.receiveShadow = true;
      gw.add(stair);
    }

    // Twin main stone piers leaving the 9.6m central pointed portal OPEN to walk/see through!
    for (const sx of [-9.4, 9.4]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(8.8, 17.5, 9.2), basaltMat);
      pier.position.set(sx, 9.2, 0);
      pier.castShadow = true;
      pier.receiveShadow = true;
      gw.add(pier);

      // Stepped corner pilasters & 4 octagonal corner Chhatri cupolas
      for (const sz of [-3.3, 3.3]) {
        const cornerX = sx + (sx < 0 ? -3.2 : 3.2);
        const cornerShaft = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.28, 3.8, 8), sandstoneMat);
        cornerShaft.position.set(cornerX, 23.8, sz);
        const chhatriCap = new THREE.Mesh(createOnionDomeGeometry(1.55, 2.3, 12), warmStoneMat);
        chhatriCap.position.set(cornerX, 25.6, sz);
        const chhatriFinial = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.2, 6), goldFinialMat);
        chhatriFinial.position.set(cornerX, 28.4, sz);
        gw.add(cornerShaft, chhatriCap, chhatriFinial);
      }
    }

    // Sculpted central pointed arch bridge + honeycomb cornice parapet
    const upperBridge = new THREE.Mesh(new THREE.BoxGeometry(27.8, 7.2, 8.8), basaltMat);
    upperBridge.position.set(0, 18.8, 0);
    upperBridge.castShadow = true;

    const cornice = new THREE.Mesh(new THREE.BoxGeometry(29.2, 1.35, 9.8), warmStoneMat);
    cornice.position.set(0, 22.8, 0);

    // Pointed Arch Voussoirs framing the open portal on front & harbor sides
    for (const sideZ of [-4.45, 4.45]) {
      const archRing = new THREE.Mesh(
        new THREE.TorusGeometry(4.9, 0.72, 8, 18, Math.PI),
        warmStoneMat,
      );
      archRing.position.set(0, 10.6, sideZ);
      gw.add(archRing);
    }

    // Central Octagonal Drum + Authentic Indo-Saracenic Ribbed Onion Dome (~26m crown)
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.9, 3.8, 16), sandstoneMat);
    drum.position.set(0, 25.2, 0);
    const onionDome = new THREE.Mesh(createOnionDomeGeometry(4.9, 7.2, 20), warmStoneMat);
    onionDome.position.set(0, 26.8, 0);
    onionDome.castShadow = true;
    const lotusFinial = new THREE.Mesh(new THREE.ConeGeometry(0.38, 2.8, 8), goldFinialMat);
    lotusFinial.position.set(0, 35.1, 0);

    gw.add(upperBridge, cornice, drum, onionDome, lotusFinial);
    group.add(gw);

    restrictedColliders.push(
      { minX: pos.x - 16, maxX: pos.x + 16, minZ: pos.z - 16, maxZ: pos.z + 16, heightM: 34 },
    );
  }

  // =========================================================================
  // 2. THE TAJ MAHAL PALACE HOTEL & TAJ TOWER (18.92204°N, 72.83313°E)
  // =========================================================================
  {
    const palacePos = latLonToLocal(18.92204, 72.83313);
    const taj = new THREE.Group();
    taj.position.set(palacePos.x, 0, palacePos.z);
    taj.rotation.y = THREE.MathUtils.degToRad(58);

    // Symmetrical 6-story heritage palace block + projecting harbourside wings
    const mainFacade = new THREE.Mesh(new THREE.BoxGeometry(82, 24, 34), tajArcadeMat);
    mainFacade.position.set(0, 12, 0);
    mainFacade.castShadow = true;
    mainFacade.receiveShadow = true;

    // Deep burgundy-terracotta mansard roof sloping around the entire palace crown
    const mansardBody = new THREE.Mesh(new THREE.BoxGeometry(84, 5.2, 36), redTerracottaMat);
    mansardBody.position.set(0, 26.4, 0);
    mansardBody.castShadow = true;
    const roofCrest = new THREE.Mesh(new THREE.BoxGeometry(78, 2.4, 30), creamStoneMat);
    roofCrest.position.set(0, 29.6, 0);

    // Iconic Central Royal Pavilion Pediment + Huge Terracotta Ribbed Onion Dome!
    const centerPavilion = new THREE.Mesh(new THREE.BoxGeometry(20, 30, 38), tajArcadeMat);
    centerPavilion.position.set(0, 15, 0);
    centerPavilion.castShadow = true;
    const centerDrum = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.8, 6.2, 20), creamStoneMat);
    centerDrum.position.set(0, 32.5, 0);
    const centerRedDome = new THREE.Mesh(createOnionDomeGeometry(8.6, 13.5, 24), redTerracottaMat);
    centerRedDome.position.set(0, 35.2, 0);
    centerRedDome.castShadow = true;
    const lanternCap = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 3.2, 12), whiteMarbleMat);
    lanternCap.position.set(0, 49.5, 0);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.35, 4.6, 8), goldFinialMat);
    spire.position.set(0, 53.0, 0);

    taj.add(
      mainFacade,
      mansardBody,
      roofCrest,
      centerPavilion,
      centerDrum,
      centerRedDome,
      lanternCap,
      spire,
    );

    // Twin Flanking Corner Red-Domed Towers & Cantilevered Jharokha Turrets
    for (const sx of [-36, 36]) {
      const towerBase = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 7.2, 30, 16), tajArcadeMat);
      towerBase.position.set(sx, 15, 14);
      towerBase.castShadow = true;
      const towerDrum = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 5.2, 4.0, 16), creamStoneMat);
      towerDrum.position.set(sx, 31.5, 14);
      const sideDome = new THREE.Mesh(createOnionDomeGeometry(5.5, 8.8, 18), redTerracottaMat);
      sideDome.position.set(sx, 33.4, 14);
      sideDome.castShadow = true;
      const sideSpire = new THREE.Mesh(new THREE.ConeGeometry(0.24, 3.0, 8), goldFinialMat);
      sideSpire.position.set(sx, 43.2, 14);
      taj.add(towerBase, towerDrum, sideDome, sideSpire);
    }

    // Iconic foreground stone terrace flush against the palace facade (stays clear of the waterfront road)
    const plazaFloor = new THREE.Mesh(new THREE.BoxGeometry(84, 0.14, 11), sandstoneMat);
    plazaFloor.position.set(0, 0.06, 22.0);
    plazaFloor.receiveShadow = true;
    taj.add(plazaFloor);

    const fenceZ = 18.2;
    for (let px = -40; px <= 40; px += 8.0) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.5, 2.2, 0.5), warmStoneMat);
      pillar.position.set(px, 1.1, fenceZ);
      taj.add(pillar);
    }
    const railTop = new THREE.Mesh(new THREE.BoxGeometry(80, 0.12, 0.12), ironFenceMat);
    railTop.position.set(0, 1.95, fenceZ);
    const railBot = new THREE.Mesh(new THREE.BoxGeometry(80, 0.12, 0.12), ironFenceMat);
    railBot.position.set(0, 0.5, fenceZ);
    taj.add(railTop, railBot);
    const barCount = 112;
    const barInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 1.6, 0.06), ironFenceMat, barCount);
    const barDummy = new THREE.Object3D();
    for (let i = 0; i < barCount; i++) {
      barDummy.position.set(-39.5 + (i / (barCount - 1)) * 79, 1.18, fenceZ);
      barDummy.updateMatrix();
      barInst.setMatrixAt(i, barDummy.matrix);
    }
    barInst.instanceMatrix.needsUpdate = true;
    barInst.computeBoundingSphere();
    taj.add(barInst);

    // Instanced flock of ~64 pigeons gathered organically across the sunlit Taj forecourt terrace
    const pBody = new THREE.SphereGeometry(0.16, 6, 5);
    pBody.scale(1.0, 0.72, 1.55);
    const pHead = new THREE.SphereGeometry(0.085, 5, 5);
    pHead.translate(0, 0.15, 0.18);
    const pParts = [
      pBody.index ? pBody.toNonIndexed() : pBody,
      pHead.index ? pHead.toNonIndexed() : pHead,
    ];
    const pigeonGeo = mergeGeometries(pParts, false) ?? pBody;
    for (const part of pParts) part.dispose();
    const pigeonMat = regMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 }));
    const pigeonCount = 64;
    const pigeons = new THREE.InstancedMesh(pigeonGeo, pigeonMat, pigeonCount);
    const pigeonPalette = [0x64748b, 0x475569, 0x94a3b8, 0x334155, 0x78716c];
    const pColor = new THREE.Color();
    const seededHash = (n: number) => {
      const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
      return s - Math.floor(s);
    };
    for (let i = 0; i < pigeonCount; i++) {
      const rx = (seededHash(i * 3 + 1) - 0.5) * 64;
      const rz = 19.2 + seededHash(i * 3 + 2) * 7.2;
      barDummy.position.set(rx, 0.18, rz);
      barDummy.rotation.set(0, seededHash(i * 3 + 3) * Math.PI * 2, 0);
      const s = 0.88 + seededHash(i * 5) * 0.28;
      barDummy.scale.set(s, s, s);
      barDummy.updateMatrix();
      pigeons.setMatrixAt(i, barDummy.matrix);
      pColor.setHex(pigeonPalette[i % pigeonPalette.length]);
      pigeons.setColorAt(i, pColor);
    }
    pigeons.instanceMatrix.needsUpdate = true;
    if (pigeons.instanceColor) pigeons.instanceColor.needsUpdate = true;
    pigeons.computeBoundingSphere();
    taj.add(pigeons);

    group.add(taj);

    // Adjacent 20-Story Modern White-and-Glass Taj Tower Wing (18.92247, 72.83313)
    const towerPos = latLonToLocal(18.92247, 72.83313);
    const tajTower = new THREE.Group();
    tajTower.position.set(towerPos.x, 0, towerPos.z);
    tajTower.rotation.y = THREE.MathUtils.degToRad(58);
    const towerGlass = new THREE.Mesh(new THREE.BoxGeometry(34, 72, 22), glassMat);
    towerGlass.position.set(0, 36, 0);
    towerGlass.castShadow = true;
    const towerCrown = new THREE.Mesh(new THREE.BoxGeometry(36, 4.5, 24), creamStoneMat);
    towerCrown.position.set(0, 74, 0);
    const towerPodium = new THREE.Mesh(new THREE.BoxGeometry(40, 9, 28), tajArcadeMat);
    towerPodium.position.set(0, 4.5, 0);
    tajTower.add(towerGlass, towerCrown, towerPodium);
    for (let fx = -14; fx <= 14; fx += 7) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(1.1, 72, 23.4), creamStoneMat);
      fin.position.set(fx, 36, 0);
      tajTower.add(fin);
    }
    group.add(tajTower);

    restrictedColliders.push(
      { minX: palacePos.x - 44, maxX: palacePos.x + 44, minZ: palacePos.z - 46, maxZ: palacePos.z + 46, heightM: 48 },
      { minX: towerPos.x - 21, maxX: towerPos.x + 21, minZ: towerPos.z - 22, maxZ: towerPos.z + 22, heightM: 76 },
    );
  }

  // =========================================================================
  // 3. CHHATRAPATI SHIVAJI MAHARAJ TERMINUS / CSMT (18.93989°N, 72.83529°E)
  // =========================================================================
  {
    const csmtPos = latLonToLocal(18.93989, 72.83529);
    const csmt = new THREE.Group();
    csmt.position.set(csmtPos.x, 0, csmtPos.z);
    // Align C-shaped grand facade facing West toward DN Road & Horniman approach
    csmt.rotation.y = THREE.MathUtils.degToRad(-82);

    // Central grand Gothic palace spine (~88m wide)
    const centerBlock = new THREE.Mesh(new THREE.BoxGeometry(88, 25, 28), csmtBodyMat);
    centerBlock.position.set(0, 12.5, 0);
    centerBlock.castShadow = true;
    centerBlock.receiveShadow = true;
    csmt.add(centerBlock);

    // Projecting North & South C-wing pavilions framing the forecourt garden
    for (const sx of [-35, 35]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(20, 23, 44), csmtBodyMat);
      wing.position.set(sx, 11.5, 18);
      wing.castShadow = true;
      wing.receiveShadow = true;
      // Corner Turret + Terracotta Ribbed Dome + Gothic Pinnacle Finials
      const turret = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.9, 30, 8), csmtBodyMat);
      turret.position.set(sx, 15, 36);
      const tDome = new THREE.Mesh(createOnionDomeGeometry(4.8, 7.6, 12), redTerracottaMat);
      tDome.position.set(sx, 29.5, 36);
      const tSpire = new THREE.Mesh(new THREE.ConeGeometry(0.4, 4.2, 8), sandstoneMat);
      tSpire.position.set(sx, 38.8, 36);
      csmt.add(wing, turret, tDome, tSpire);
    }

    // Grand Projecting Entrance Gable + Circular Rose Window + Illuminated Clock
    const gableTower = new THREE.Mesh(new THREE.BoxGeometry(22, 34, 34), csmtBodyMat);
    gableTower.position.set(0, 17, 4);
    gableTower.castShadow = true;
    const gableRoof = new THREE.Mesh(new THREE.ConeGeometry(14, 11, 4), redTerracottaMat);
    gableRoof.rotation.y = Math.PI / 4;
    gableRoof.position.set(0, 39.2, 4);

    const roseWin = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.4, 0.5, 20), roseWindowMat);
    roseWin.rotation.x = Math.PI / 2;
    roseWin.position.set(0, 21.5, 21.2);

    const stationClock = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 0.5, 20), clockDialMat);
    stationClock.rotation.x = Math.PI / 2;
    stationClock.position.set(0, 31.2, 21.2);

    // Towering Central Octagonal Ribbed Sandstone Dome & Golden Statue of Progress Finial
    const csmtDrum = new THREE.Mesh(new THREE.CylinderGeometry(8.8, 9.8, 12, 8), csmtBodyMat);
    csmtDrum.position.set(0, 36, 0);
    csmtDrum.castShadow = true;
    const csmtDome = new THREE.Mesh(createOnionDomeGeometry(9.6, 17.5, 8), sandstoneMat);
    csmtDome.position.set(0, 41.5, 0);
    csmtDome.castShadow = true;
    const csmtLantern = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.2, 5.5, 8), sandstoneMat);
    csmtLantern.position.set(0, 60.5, 0);
    const progressStatue = new THREE.Mesh(new THREE.ConeGeometry(0.65, 5.2, 8), goldFinialMat);
    progressStatue.position.set(0, 65.5, 0);

    // Roofline Gothic pinnacles along the upper cornice
    for (const px of [-24, -14, 14, 24]) {
      const pinnacle = new THREE.Mesh(new THREE.ConeGeometry(1.0, 7.5, 4), redTerracottaMat);
      pinnacle.position.set(px, 28.5, 13);
      csmt.add(pinnacle);
    }

    // Real royal-blue & warm-amber architectural floodlights illuminating the Gothic stone facade & dome at night
    const csmtBlueLight = new THREE.PointLight(0x3b82f6, 0, 96, 1.4);
    csmtBlueLight.position.set(0, 46, 16);
    const csmtAmberL = new THREE.PointLight(0xfbbf24, 0, 82, 1.5);
    csmtAmberL.position.set(-28, 16, 48);
    const csmtAmberR = new THREE.PointLight(0xfbbf24, 0, 82, 1.5);
    csmtAmberR.position.set(28, 16, 48);
    const csmtBlueLow = new THREE.PointLight(0x2563eb, 0, 76, 1.5);
    csmtBlueLow.position.set(0, 12, 34);
    csmt.add(csmtBlueLight, csmtAmberL, csmtAmberR, csmtBlueLow);
    csmtNightLights.push(
      { light: csmtBlueLight, maxIntensity: 68 },
      { light: csmtBlueLow, maxIntensity: 48 },
      { light: csmtAmberL, maxIntensity: 42 },
      { light: csmtAmberR, maxIntensity: 42 },
    );

    csmt.add(gableTower, gableRoof, roseWin, stationClock, csmtDrum, csmtDome, csmtLantern, progressStatue);
    group.add(csmt);

    restrictedColliders.push(
      { minX: csmtPos.x - 42, maxX: csmtPos.x + 42, minZ: csmtPos.z - 46, maxZ: csmtPos.z + 46, heightM: 66 },
    );
  }

  // =========================================================================
  // 4. RAJABAI CLOCK TOWER (18.92966°N, 72.83004°E) & FLORA FOUNTAIN (18.93242°N, 72.83178°E)
  // =========================================================================
  {
    const pos = latLonToLocal(18.92966, 72.83004);
    const rj = new THREE.Group();
    rj.position.set(pos.x, 0, pos.z);

    const podium = new THREE.Mesh(new THREE.BoxGeometry(10.8, 12, 10.8), warmStoneMat);
    podium.position.set(0, 6, 0);
    podium.castShadow = true;

    const lowerShaft = new THREE.Mesh(new THREE.BoxGeometry(8.8, 34, 8.8), sandstoneMat);
    lowerShaft.position.set(0, 29, 0);
    lowerShaft.castShadow = true;

    // Open Gothic Gallery Balcony Ledge + Corner Sandstone Spire Pinnacles
    const galleryLedge = new THREE.Mesh(new THREE.BoxGeometry(10.2, 2.2, 10.2), creamStoneMat);
    galleryLedge.position.set(0, 46.5, 0);
    for (const cx of [-4.1, 4.1]) {
      for (const cz of [-4.1, 4.1]) {
        const pinnacle = new THREE.Mesh(new THREE.ConeGeometry(0.65, 6.2, 6), warmStoneMat);
        pinnacle.position.set(cx, 62.5, cz);
        rj.add(pinnacle);
      }
    }

    const upperBelfry = new THREE.Mesh(new THREE.BoxGeometry(7.6, 14, 7.6), warmStoneMat);
    upperBelfry.position.set(0, 53.5, 0);
    upperBelfry.castShadow = true;

    // 4 Illuminated Victorian Roman Clock Dials
    for (let i = 0; i < 4; i++) {
      const dial = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.35, 0.36, 20), clockDialMat);
      dial.rotation.x = Math.PI / 2;
      const pivot = new THREE.Group();
      pivot.rotation.y = (i * Math.PI) / 2;
      dial.position.set(0, 54.0, 3.85);
      pivot.add(dial);
      rj.add(pivot);
    }

    const cupola = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 4.2, 9, 8), creamStoneMat);
    cupola.position.set(0, 65, 0);
    const spire = new THREE.Mesh(new THREE.ConeGeometry(3.1, 17.5, 8), sandstoneMat);
    spire.position.set(0, 78.2, 0);
    spire.castShadow = true;
    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.25, 2.8, 6), goldFinialMat);
    finial.position.set(0, 88.0, 0);

    rj.add(podium, lowerShaft, galleryLedge, upperBelfry, cupola, spire, finial);
    group.add(rj);

    restrictedColliders.push({
      minX: pos.x - 5.2,
      maxX: pos.x + 5.2,
      minZ: pos.z - 5.2,
      maxZ: pos.z + 5.2,
      heightM: 88,
    });
  }

  // Flora Fountain (Hutatma Chowk Heritage Circle · 18.93242, 72.83178)
  {
    const ffPos = latLonToLocal(18.93242, 72.83178);
    const ff = new THREE.Group();
    ff.position.set(ffPos.x, 0, ffPos.z);

    const basinRim = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 7.2, 0.85, 24), creamStoneMat);
    basinRim.position.set(0, 0.42, 0);
    basinRim.receiveShadow = true;
    const waterPool = new THREE.Mesh(
      new THREE.CylinderGeometry(6.2, 6.2, 0.92, 24),
      regMat(
        new THREE.MeshPhysicalMaterial({
          color: 0x0ea5e9,
          roughness: 0.1,
          clearcoat: 1.0,
        }),
      ),
    );
    waterPool.position.set(0, 0.43, 0);

    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.8, 3.2, 12), creamStoneMat);
    plinth.position.set(0, 2.0, 0);
    const bowl1 = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 1.4, 0.9, 16), whiteMarbleMat);
    bowl1.position.set(0, 3.9, 0);
    const stem2 = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, 2.4, 12), creamStoneMat);
    stem2.position.set(0, 5.4, 0);
    const bowl2 = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 0.9, 0.65, 16), whiteMarbleMat);
    bowl2.position.set(0, 6.8, 0);
    const floraStatue = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.72, 2.5, 10), whiteMarbleMat);
    floraStatue.position.set(0, 8.3, 0);

    ff.add(basinRim, waterPool, plinth, bowl1, stem2, bowl2, floraStatue);
    group.add(ff);

    restrictedColliders.push({
      minX: ffPos.x - 7.0,
      maxX: ffPos.x + 7.0,
      minZ: ffPos.z - 7.0,
      maxZ: ffPos.z + 7.0,
      heightM: 10,
    });
  }

  // =========================================================================
  // 5. MARINE DRIVE PROMENADE, SEAWALL TETRAPODS & QUEEN'S NECKLACE LAMPS
  // =========================================================================
  {
    // Exact OpenFreeMap Back Bay seawall shoreline (Nariman Point -> Marine Drive -> Marine Lines -> Chowpatty)
    const seawallEdgeGps: Array<[number, number]> = [
      [18.92680, 72.82065],
      [18.92949, 72.82139],
      [18.93137, 72.82386],
      [18.93541, 72.82372],
      [18.93759, 72.82389],
      [18.93998, 72.82375],
      [18.94243, 72.82310],
      [18.94449, 72.82213],
      [18.94565, 72.82149],
      [18.94802, 72.81979],
      [18.95002, 72.81813],
      [18.95170, 72.81601],
    ];
    const pts = seawallEdgeGps.map(([lat, lon]) => {
      const p = latLonToLocal(lat, lon);
      return new THREE.Vector3(p.x, 0, p.z);
    });
    const spline = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.45);

    // Continuous raised concrete Marine Drive Promenade Deck & low stone Seawall Parapet
    // Going south->north (-z), outward normal toward Arabian Sea (west/southwest) is (tang.z, -tang.x)
    const promSamples = 96;
    const promInnerOff = -4.2; // landward side meeting Marine Drive kerb
    const promOuterOff = 1.65; // seaward edge over water
    const promDeckY = 0.24;
    const promTopY = 0.92;
    const deckPos: number[] = [];
    const deckNorm: number[] = [];
    const deckUv: number[] = [];
    const wallPos: number[] = [];
    const wallNorm: number[] = [];
    const wallUv: number[] = [];

    const pushQuad = (
      arrP: number[],
      arrN: number[],
      arrU: number[],
      a: THREE.Vector3,
      b: THREE.Vector3,
      c: THREE.Vector3,
      d: THREE.Vector3,
      nx: number,
      ny: number,
      nz: number,
      v0: number,
      v1: number,
    ) => {
      arrP.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      arrP.push(a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
      for (let k = 0; k < 6; k++) arrN.push(nx, ny, nz);
      arrU.push(0, v0, 1, v0, 1, v1, 0, v0, 1, v1, 0, v1);
    };

    const splineLen = spline.getLength();
    let prevInner = new THREE.Vector3();
    let prevOuter = new THREE.Vector3();
    let prevWallIn = new THREE.Vector3();
    let prevWallOut = new THREE.Vector3();
    for (let i = 0; i <= promSamples; i++) {
      const t = i / promSamples;
      const p = spline.getPoint(t);
      const tang = spline.getTangent(t).normalize();
      const sNx = tang.z;
      const sNz = -tang.x;
      const curInner = new THREE.Vector3(p.x + sNx * promInnerOff, promDeckY, p.z + sNz * promInnerOff);
      const curOuter = new THREE.Vector3(p.x + sNx * promOuterOff, promDeckY, p.z + sNz * promOuterOff);
      const curWallIn = new THREE.Vector3(p.x + sNx * (promOuterOff - 1.35), promTopY, p.z + sNz * (promOuterOff - 1.35));
      const curWallOut = new THREE.Vector3(p.x + sNx * promOuterOff, promTopY, p.z + sNz * promOuterOff);

      if (i > 0) {
        const v0 = ((i - 1) / promSamples) * splineLen * 0.08;
        const v1 = (i / promSamples) * splineLen * 0.08;
        // Promenade deck top surface
        pushQuad(deckPos, deckNorm, deckUv, prevInner, prevOuter, curOuter, curInner, 0, 1, 0, v0, v1);
        // Seaward vertical seawall face down below waterline
        const basePrev = new THREE.Vector3(prevOuter.x, -1.2, prevOuter.z);
        const baseCur = new THREE.Vector3(curOuter.x, -1.2, curOuter.z);
        pushQuad(wallPos, wallNorm, wallUv, basePrev, baseCur, curWallOut, prevWallOut, sNx, 0, sNz, v0, v1);
        // Parapet top bench cap
        pushQuad(wallPos, wallNorm, wallUv, prevWallIn, prevWallOut, curWallOut, curWallIn, 0, 1, 0, v0, v1);
        // Landward low parapet step down to deck
        const deckEdgePrev = new THREE.Vector3(prevWallIn.x, promDeckY, prevWallIn.z);
        const deckEdgeCur = new THREE.Vector3(curWallIn.x, promDeckY, curWallIn.z);
        pushQuad(wallPos, wallNorm, wallUv, deckEdgeCur, deckEdgePrev, prevWallIn, curWallIn, -sNx, 0, -sNz, v0, v1);
      }
      prevInner = curInner;
      prevOuter = curOuter;
      prevWallIn = curWallIn;
      prevWallOut = curWallOut;
    }

    const promDeckGeo = new THREE.BufferGeometry();
    promDeckGeo.setAttribute('position', new THREE.Float32BufferAttribute(deckPos, 3));
    promDeckGeo.setAttribute('normal', new THREE.Float32BufferAttribute(deckNorm, 3));
    promDeckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(deckUv, 2));
    const promDeckMesh = new THREE.Mesh(promDeckGeo, concreteMat);
    promDeckMesh.receiveShadow = true;

    const seawallGeo = new THREE.BufferGeometry();
    seawallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
    seawallGeo.setAttribute('normal', new THREE.Float32BufferAttribute(wallNorm, 3));
    seawallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wallUv, 2));
    const seawallMesh = new THREE.Mesh(seawallGeo, warmStoneMat);
    seawallMesh.receiveShadow = true;
    seawallMesh.castShadow = true;
    group.add(promDeckMesh, seawallMesh);

    // Dense wet-basalt Tetrapod breakwater (~360 instanced 4-pronged tetrapods hugging the seawall)
    const tetraGeo = createTetrapodGeometry(1.62);
    const tetraCount = 360;
    const tetraInst = new THREE.InstancedMesh(tetraGeo, tetrapodMat, tetraCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < tetraCount; i++) {
      const t = (i + (i % 4) * 0.16) / tetraCount;
      const p = spline.getPoint(Math.min(1, t));
      const tang = spline.getTangent(Math.min(1, t)).normalize();
      const seaNormalX = tang.z;
      const seaNormalZ = -tang.x;
      const offsetOut = 2.75 + (i % 3) * 1.85 + ((i * 7) % 5) * 0.25;
      dummy.position.set(
        p.x + seaNormalX * offsetOut,
        0.12 + (i % 2) * 0.34,
        p.z + seaNormalZ * offsetOut,
      );
      dummy.rotation.set((i * 1.37) % 6.28, (i * 2.13) % 6.28, (i * 0.91) % 6.28);
      const s = 0.88 + (i % 3) * 0.18;
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      tetraInst.setMatrixAt(i, dummy.matrix);
    }
    tetraInst.instanceMatrix.needsUpdate = true;
    tetraInst.computeBoundingSphere();
    group.add(tetraInst);

    // Shoreline white sea-foam surf ribbon curling along the outer tetrapod edge
    const foamPos: number[] = [];
    const foamNorm: number[] = [];
    const foamUv: number[] = [];
    let prevFoamIn = new THREE.Vector3();
    let prevFoamOut = new THREE.Vector3();
    for (let i = 0; i <= promSamples; i++) {
      const t = i / promSamples;
      const p = spline.getPoint(t);
      const tang = spline.getTangent(t).normalize();
      const sNx = tang.z;
      const sNz = -tang.x;
      const waveWobble = Math.sin(t * 58) * 0.9;
      const curIn = new THREE.Vector3(p.x + sNx * (6.2 + waveWobble), 0.18, p.z + sNz * (6.2 + waveWobble));
      const curOut = new THREE.Vector3(p.x + sNx * (10.2 + waveWobble * 1.3), 0.16, p.z + sNz * (10.2 + waveWobble * 1.3));
      if (i > 0) {
        pushQuad(foamPos, foamNorm, foamUv, prevFoamIn, prevFoamOut, curOut, curIn, 0, 1, 0, t - 0.01, t);
      }
      prevFoamIn = curIn;
      prevFoamOut = curOut;
    }
    const foamGeo = new THREE.BufferGeometry();
    foamGeo.setAttribute('position', new THREE.Float32BufferAttribute(foamPos, 3));
    foamGeo.setAttribute('normal', new THREE.Float32BufferAttribute(foamNorm, 3));
    foamGeo.setAttribute('uv', new THREE.Float32BufferAttribute(foamUv, 2));
    group.add(new THREE.Mesh(foamGeo, foamMat));

    // Seated Marine Drive locals perched along the curved seawall parapet facing the Arabian Sea
    const seatTorso = new THREE.BoxGeometry(0.42, 0.56, 0.28);
    seatTorso.translate(0, 0.36, 0);
    const seatHead = new THREE.SphereGeometry(0.14, 7, 6);
    seatHead.translate(0, 0.78, 0.02);
    const seatLegs = new THREE.BoxGeometry(0.38, 0.16, 0.54);
    seatLegs.translate(0, 0.06, 0.24);
    const seatShins = new THREE.BoxGeometry(0.36, 0.42, 0.16);
    seatShins.translate(0, -0.18, 0.44);
    const seatParts = [
      seatTorso.index ? seatTorso.toNonIndexed() : seatTorso,
      seatHead.index ? seatHead.toNonIndexed() : seatHead,
      seatLegs.index ? seatLegs.toNonIndexed() : seatLegs,
      seatShins.index ? seatShins.toNonIndexed() : seatShins,
    ];
    const seatedGeo = mergeGeometries(seatParts, false) ?? seatTorso;
    for (const part of seatParts) part.dispose();
    const seatedMat = regMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }));
    const seatedCount = 52;
    const seatedInst = new THREE.InstancedMesh(seatedGeo, seatedMat, seatedCount);
    const shirtPalette = [0x1e3a8a, 0xdc2626, 0xf8fafc, 0x0f766e, 0xd97706, 0xbe185d, 0x334155, 0xfacc15];
    const sColor = new THREE.Color();
    for (let i = 0; i < seatedCount; i++) {
      // Cluster naturally in pairs/small groups along the promenade parapet
      const groupIdx = Math.floor(i / 2);
      const t = 0.04 + (groupIdx / Math.ceil(seatedCount / 2)) * 0.92 + (i % 2) * 0.0022;
      const p = spline.getPoint(Math.min(0.99, t));
      const tang = spline.getTangent(Math.min(0.99, t)).normalize();
      const sNx = tang.z;
      const sNz = -tang.x;
      dummy.position.set(
        p.x + sNx * (promOuterOff - 0.55),
        promTopY + 0.06,
        p.z + sNz * (promOuterOff - 0.55),
      );
      // Face outward toward Arabian Sea (+Z local points toward (sNx, sNz))
      dummy.rotation.set(0, Math.atan2(sNx, sNz), 0);
      const sc = 0.94 + (i % 3) * 0.05;
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      seatedInst.setMatrixAt(i, dummy.matrix);
      sColor.setHex(shirtPalette[(i * 3) % shirtPalette.length]);
      seatedInst.setColorAt(i, sColor);
    }
    seatedInst.instanceMatrix.needsUpdate = true;
    if (seatedInst.instanceColor) seatedInst.instanceColor.needsUpdate = true;
    seatedInst.computeBoundingSphere();
    group.add(seatedInst);

    // Iconic Queen's Necklace Curved Promenade Streetlamps (~72 instanced lamps seated on the seawall parapet)
    const lampCount = 72;
    const plinthGeo = new THREE.BoxGeometry(0.62, 0.45, 0.62);
    const poleGeo = new THREE.CylinderGeometry(0.11, 0.16, 5.8, 6);
    const bulbGeo = new THREE.SphereGeometry(0.42, 8, 6);

    const haloCanvas = document.createElement('canvas');
    haloCanvas.width = 128;
    haloCanvas.height = 128;
    const hCtx = haloCanvas.getContext('2d')!;
    const hGrad = hCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
    hGrad.addColorStop(0.0, 'rgba(255, 240, 190, 0.95)');
    hGrad.addColorStop(0.28, 'rgba(255, 198, 102, 0.45)');
    hGrad.addColorStop(0.65, 'rgba(251, 152, 52, 0.14)');
    hGrad.addColorStop(1.0, 'rgba(251, 152, 52, 0.0)');
    hCtx.fillStyle = hGrad;
    hCtx.fillRect(0, 0, 128, 128);
    const qnHaloTex = new THREE.CanvasTexture(haloCanvas);
    qnHaloTex.colorSpace = THREE.SRGBColorSpace;
    disposableTextures.push(qnHaloTex);
    const qnHaloMat = regMat(
      new THREE.MeshBasicMaterial({
        map: qnHaloTex,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    qnHaloMat.visible = false;
    (group.userData as Record<string, unknown>).qnHaloMat = qnHaloMat;

    const poolCanvas = document.createElement('canvas');
    poolCanvas.width = 128;
    poolCanvas.height = 128;
    const poolCtx = poolCanvas.getContext('2d')!;
    const pGrad = poolCtx.createRadialGradient(64, 64, 6, 64, 64, 62);
    pGrad.addColorStop(0.0, 'rgba(255, 208, 122, 0.46)');
    pGrad.addColorStop(0.45, 'rgba(245, 170, 76, 0.18)');
    pGrad.addColorStop(1.0, 'rgba(245, 170, 76, 0.0)');
    poolCtx.fillStyle = pGrad;
    poolCtx.fillRect(0, 0, 128, 128);
    const qnPoolTex = new THREE.CanvasTexture(poolCanvas);
    qnPoolTex.colorSpace = THREE.SRGBColorSpace;
    disposableTextures.push(qnPoolTex);
    const qnPoolMat = regMat(
      new THREE.MeshBasicMaterial({
        map: qnPoolTex,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }),
    );
    qnPoolMat.visible = false;
    (group.userData as Record<string, unknown>).qnPoolMat = qnPoolMat;

    const hA = new THREE.PlaneGeometry(5.6, 5.6);
    const hB = new THREE.PlaneGeometry(5.6, 5.6);
    hB.rotateY(Math.PI / 2);
    const qnHaloGeo = mergeGeometries([hA, hB], false)!;
    hA.dispose();
    hB.dispose();
    const qnPoolGeo = new THREE.PlaneGeometry(13.5, 13.5);
    qnPoolGeo.rotateX(-Math.PI / 2);

    const plinths = new THREE.InstancedMesh(plinthGeo, concreteMat, lampCount);
    const poles = new THREE.InstancedMesh(poleGeo, cableMat, lampCount);
    const bulbs = new THREE.InstancedMesh(bulbGeo, lampGlowMat, lampCount);
    const halos = new THREE.InstancedMesh(qnHaloGeo, qnHaloMat, lampCount);
    const pools = new THREE.InstancedMesh(qnPoolGeo, qnPoolMat, lampCount);
    for (let i = 0; i < lampCount; i++) {
      const t = i / (lampCount - 1);
      const p = spline.getPoint(t);
      const tang = spline.getTangent(t).normalize();
      const seaNormalX = tang.z;
      const seaNormalZ = -tang.x;
      const lx = p.x + seaNormalX * (promOuterOff - 0.68);
      const lz = p.z + seaNormalZ * (promOuterOff - 0.68);
      dummy.rotation.set(0, Math.atan2(tang.x, tang.z), 0);
      dummy.scale.set(1, 1, 1);
      dummy.position.set(lx, promTopY + 0.12, lz);
      dummy.updateMatrix();
      plinths.setMatrixAt(i, dummy.matrix);

      dummy.position.set(lx, promTopY + 3.05, lz);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      poles.setMatrixAt(i, dummy.matrix);

      dummy.position.set(lx, promTopY + 6.02, lz);
      dummy.updateMatrix();
      bulbs.setMatrixAt(i, dummy.matrix);
      halos.setMatrixAt(i, dummy.matrix);

      dummy.position.set(lx - seaNormalX * 1.4, promTopY + 0.08, lz - seaNormalZ * 1.4);
      dummy.updateMatrix();
      pools.setMatrixAt(i, dummy.matrix);
    }
    plinths.instanceMatrix.needsUpdate = true;
    poles.instanceMatrix.needsUpdate = true;
    bulbs.instanceMatrix.needsUpdate = true;
    halos.instanceMatrix.needsUpdate = true;
    pools.instanceMatrix.needsUpdate = true;
    plinths.computeBoundingSphere();
    poles.computeBoundingSphere();
    bulbs.computeBoundingSphere();
    halos.computeBoundingSphere();
    pools.computeBoundingSphere();
    group.add(plinths, poles, bulbs, halos, pools);
  }

  // =========================================================================
  // 5b. WANKHEDE STADIUM (18.9389°N, 72.8258°E) — Iconic Oval Bowl East of Marine Drive
  // =========================================================================
  {
    const wkPos = latLonToLocal(18.9389, 72.8258);
    const wk = new THREE.Group();
    wk.position.set(wkPos.x, 0, wkPos.z);

    // Outer tiered concrete stadium bowl (oval stretched along N-S)
    const outerBowl = new THREE.Mesh(new THREE.CylinderGeometry(86, 78, 22, 32, 1, true), creamStoneMat);
    outerBowl.scale.set(0.9, 1, 1.08);
    outerBowl.position.y = 11;
    outerBowl.castShadow = true;
    outerBowl.receiveShadow = true;
    const innerDeck = new THREE.Mesh(new THREE.CylinderGeometry(82, 82, 2.2, 32), concreteMat);
    innerDeck.scale.set(0.9, 1, 1.08);
    innerDeck.position.y = 1.1;

    // Lush emerald cricket outfield + center clay pitch strip
    const turfMat = regMat(new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 0.9 }));
    const outfield = new THREE.Mesh(new THREE.CylinderGeometry(64, 64, 0.4, 32), turfMat);
    outfield.scale.set(0.88, 1, 1.06);
    outfield.position.y = 2.4;
    outfield.receiveShadow = true;
    const pitchStrip = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.14, 22), warmStoneMat);
    pitchStrip.position.y = 2.62;

    // Iconic white cantilevered roof canopy ring
    const canopyRing = new THREE.Mesh(new THREE.TorusGeometry(76, 8.2, 8, 36), whiteMarbleMat);
    canopyRing.rotation.x = Math.PI / 2;
    canopyRing.scale.set(0.9, 1.08, 0.28);
    canopyRing.position.y = 23.8;
    canopyRing.castShadow = true;

    wk.add(outerBowl, innerDeck, outfield, pitchStrip, canopyRing);

    // 4 soaring corner floodlight towers lighting the Arabian Sea skyline
    const towerAngles = [0.65, 2.48, 3.82, 5.62];
    for (const ang of towerAngles) {
      const tx = Math.cos(ang) * 82 * 0.92;
      const tz = Math.sin(ang) * 82 * 1.1;
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.5, 48, 8), cableMat);
      mast.position.set(tx, 24, tz);
      mast.castShadow = true;
      const bank = new THREE.Mesh(new THREE.BoxGeometry(11, 5.5, 2.2), stadiumLightMat);
      bank.position.set(tx, 49, tz);
      bank.lookAt(0, 4, 0);
      wk.add(mast, bank);
    }

    group.add(wk);
    restrictedColliders.push({
      minX: wkPos.x - 74,
      maxX: wkPos.x + 74,
      minZ: wkPos.z - 88,
      maxZ: wkPos.z + 88,
      heightM: 28,
    });
  }

  // =========================================================================
  // 6. HAJI ALI DARGAH & SEA CAUSEWAY (18.98284°N, 72.80881°E)
  // =========================================================================
  {
    const haPos = latLonToLocal(18.98284, 72.80881);
    const ha = new THREE.Group();
    ha.position.set(haPos.x, 0, haPos.z);

    // Dark wet-basalt stone seawall islet platform out in the Arabian Sea
    const isletPlatform = new THREE.Mesh(new THREE.BoxGeometry(58, 1.8, 76), fenceMat);
    isletPlatform.position.set(0, 0.9, 0);
    isletPlatform.receiveShadow = true;

    const shrineCourtyard = new THREE.Mesh(new THREE.BoxGeometry(36, 1.2, 42), warmStoneMat);
    shrineCourtyard.position.set(0, 2.2, 0);

    // Gleaming White Marble Sanctum + Central Fluted Onion Dome
    const sanctum = new THREE.Mesh(new THREE.BoxGeometry(20, 12, 22), whiteMarbleMat);
    sanctum.position.set(0, 8.6, 0);
    sanctum.castShadow = true;
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 6.2, 3.2, 16), whiteMarbleMat);
    drum.position.set(0, 16.0, 0);
    const marbleDome = new THREE.Mesh(createOnionDomeGeometry(6.2, 9.6, 20), whiteMarbleMat);
    marbleDome.position.set(0, 17.5, 0);
    marbleDome.castShadow = true;
    const shrineFinial = new THREE.Mesh(new THREE.ConeGeometry(0.28, 3.4, 8), goldFinialMat);
    shrineFinial.position.set(0, 28.4, 0);

    // 4 Symmetrical White Marble Corner Chhatri Domelets
    for (const sx of [-9.5, 9.5]) {
      for (const sz of [-10.5, 10.5]) {
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 4.5, 8), whiteMarbleMat);
        pillar.position.set(sx, 16.2, sz);
        const cap = new THREE.Mesh(createOnionDomeGeometry(1.75, 2.6, 12), whiteMarbleMat);
        cap.position.set(sx, 18.4, sz);
        ha.add(pillar, cap);
      }
    }

    // Iconic Tall White Marble Minaret Tower beside Courtyard
    const minaretShaft = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 2.1, 28, 12), whiteMarbleMat);
    minaretShaft.position.set(14, 16, 12);
    minaretShaft.castShadow = true;
    const minaretBalcony = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.0, 1.0, 12), creamStoneMat);
    minaretBalcony.position.set(14, 27, 12);
    const minaretCap = new THREE.Mesh(createOnionDomeGeometry(1.6, 2.8, 12), whiteMarbleMat);
    minaretCap.position.set(14, 30.0, 12);
    const minaretFinial = new THREE.Mesh(new THREE.ConeGeometry(0.2, 2.4, 6), goldFinialMat);
    minaretFinial.position.set(14, 33.8, 12);

    ha.add(
      isletPlatform,
      shrineCourtyard,
      sanctum,
      drum,
      marbleDome,
      shrineFinial,
      minaretShaft,
      minaretBalcony,
      minaretCap,
      minaretFinial,
    );
    group.add(ha);

    // Elevated Sea Causeway following real OSM causeway polyline
    const causewayPts = [
      { lat: 18.9801, lon: 72.8098 },
      { lat: 18.9808, lon: 72.8095 },
      { lat: 18.9818, lon: 72.8089 },
      { lat: 18.9824, lon: 72.80885 },
    ].map((pt) => latLonToLocal(pt.lat, pt.lon));

    for (let i = 0; i < causewayPts.length - 1; i++) {
      const a = causewayPts[i];
      const b = causewayPts[i + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(8.5, 1.35, len + 2), creamStoneMat);
      deck.position.set((a.x + b.x) * 0.5, 0.65, (a.z + b.z) * 0.5);
      deck.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
      deck.receiveShadow = true;
      group.add(deck);
    }

    restrictedColliders.push({
      minX: haPos.x - 28,
      maxX: haPos.x + 28,
      minZ: haPos.z - 36,
      maxZ: haPos.z + 36,
      heightM: 32,
    });
  }

  // =========================================================================
  // 7. BANDRA-WORLI SEA LINK CABLE-STAYED PYLONS (19.0368, 72.81733 & 19.0320, 72.81607)
  // =========================================================================
  const buildSeaLinkPylon = (lat: number, lon: number, headingDeg: number) => {
    const pos = latLonToLocal(lat, lon);
    const pylon = new THREE.Group();
    pylon.position.set(pos.x, 0, pos.z);
    pylon.rotation.y = THREE.MathUtils.degToRad(headingDeg);

    const centerMedian = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.8, 12), concreteMat);
    centerMedian.position.set(0, 7.6, 0);
    pylon.add(centerMedian);

    // Sculptural heavy crosshead pier beam supporting twin decks right at soffit elevation
    const deckCap = new THREE.Mesh(new THREE.BoxGeometry(40, 2.2, 5.4), concreteMat);
    deckCap.position.set(0, 6.4, 0);
    deckCap.castShadow = true;
    deckCap.receiveShadow = true;
    pylon.add(deckCap);

    // Sculptural twin-V Y-pier foundations rising from Arabian Sea caissons to support viaduct deck
    for (const side of [-1, 1]) {
      const caisson = new THREE.Mesh(new THREE.BoxGeometry(11.2, 5.2, 13.0), tetrapodMat);
      caisson.position.set(side * 15.2, -1.3, 0);
      pylon.add(caisson);

      const capPlinth = new THREE.Mesh(new THREE.BoxGeometry(10.0, 1.6, 11.4), concreteMat);
      capPlinth.position.set(side * 15.2, 1.6, 0);
      capPlinth.receiveShadow = true;
      pylon.add(capPlinth);

      for (const splay of [-1, 1]) {
        const yStrut = new THREE.Mesh(new THREE.BoxGeometry(2.8, 11.2, 3.8), concreteMat);
        yStrut.position.set(side * 15.2 + splay * 3.4, 4.1, 0);
        yStrut.rotation.z = -splay * 0.44;
        yStrut.castShadow = true;
        pylon.add(yStrut);
      }

      const leg = new THREE.Mesh(new THREE.BoxGeometry(3.2, 96, 4.6), concreteMat);
      leg.position.set(side * 8.4, 48, 0);
      leg.rotation.z = side * 0.168;
      leg.castShadow = true;
      pylon.add(leg);
    }

    // Horizontal pylon tie beams framing the soaring A-frame opening
    for (const [beamY, beamW] of [
      [34, 15.8],
      [62, 10.6],
    ] as const) {
      const tie = new THREE.Mesh(new THREE.BoxGeometry(beamW, 2.2, 3.6), concreteMat);
      tie.position.set(0, beamY, 0);
      tie.castShadow = true;
      pylon.add(tie);
    }

    const crown = new THREE.Mesh(new THREE.BoxGeometry(5.2, 12, 5.0), concreteMat);
    crown.position.set(0, 94, 0);
    crown.castShadow = true;
    const aviationBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.95, 8, 8), warningMat);
    aviationBeacon.position.set(0, 101.2, 0);
    pylon.add(crown, aviationBeacon);

    // Dense silvery-white stay-cable fan (10 cables per face) anchored accurately at deck parapet (y=8.48m)
    const anchorHeight = 88;
    const deckY = 8.48;
    for (const dirZ of [-1, 1]) {
      for (let i = 1; i <= 10; i++) {
        const deckZ = dirZ * (11 + i * 9.5);
        const topY = anchorHeight - i * 2.1;
        for (const deckX of [-10.8, 10.8]) {
          const dx = deckX;
          const dy = deckY - topY;
          const dz = deckZ;
          const len = Math.hypot(dx, dy, dz);
          const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, len, 4), cableMat);
          cable.position.set(dx * 0.5, (topY + deckY) * 0.5, dz * 0.5);
          cable.quaternion.setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            new THREE.Vector3(dx / len, dy / len, dz / len),
          );
          pylon.add(cable);
        }
      }
    }

    group.add(pylon);
  };

  // Secondary 3-portal H-frame towers along the Worli side viaduct span
  const buildSeaLinkHFrame = (lat: number, lon: number, headingDeg: number) => {
    const pos = latLonToLocal(lat, lon);
    const tower = new THREE.Group();
    tower.position.set(pos.x, 0, pos.z);
    tower.rotation.y = THREE.MathUtils.degToRad(headingDeg);

    // Heavy under-deck crosshead pier cap connecting both caisson piers
    const deckBeam = new THREE.Mesh(new THREE.BoxGeometry(28.5, 2.0, 4.4), concreteMat);
    deckBeam.position.set(0, 6.4, 0);
    deckBeam.castShadow = true;
    tower.add(deckBeam);

    for (const side of [-1, 1]) {
      const caisson = new THREE.Mesh(new THREE.BoxGeometry(6.4, 5.2, 7.2), tetrapodMat);
      caisson.position.set(side * 12.2, -1.2, 0);
      tower.add(caisson);
      const base = new THREE.Mesh(new THREE.BoxGeometry(5.4, 6.4, 5.8), concreteMat);
      base.position.set(side * 12.2, 3.6, 0);
      base.castShadow = true;
      const col = new THREE.Mesh(new THREE.BoxGeometry(2.6, 48, 3.2), concreteMat);
      col.position.set(side * 12.2, 24, 0);
      col.castShadow = true;
      tower.add(col, base);
    }
    const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(27, 2.8, 3.4), concreteMat);
    crossBeam.position.set(0, 41, 0);
    crossBeam.castShadow = true;
    tower.add(crossBeam);
    const deckY = 8.48;
    for (const dirZ of [-1, 1]) {
      for (let i = 1; i <= 4; i++) {
        for (const deckX of [-11.5, 11.5]) {
          const dz = dirZ * (8 + i * 7.5);
          const dy = deckY - 38;
          const len = Math.hypot(0, dy, dz);
          const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, len, 4), cableMat);
          cable.position.set(deckX, (38 + deckY) * 0.5, dz * 0.5);
          cable.quaternion.setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            new THREE.Vector3(0, dy / len, dz / len),
          );
          tower.add(cable);
        }
      }
    }
    group.add(tower);
  };

  buildSeaLinkPylon(19.0368, 72.81733, -14.2);
  buildSeaLinkPylon(19.0320, 72.81607, -14.2);
  buildSeaLinkHFrame(19.0268, 72.8152, -10.5);
  buildSeaLinkHFrame(19.0245, 72.8148, -9.0);
  buildSeaLinkHFrame(19.0222, 72.8145, -7.5);

  // =========================================================================
  // 8. CSIA MUMBAI AIRPORT: SOM Terminal 2, HOK ATC Tower, Runway 09/27 & Airliner
  // =========================================================================
  {
    // 8a. Iconic SOM Terminal 2 (T2) at exact OSM footprint (19.10039, 72.87431)
    const t2Pos = latLonToLocal(19.10039, 72.87431);
    const t2 = new THREE.Group();
    t2.position.set(t2Pos.x, 0, t2Pos.z);
    t2.rotation.y = THREE.MathUtils.degToRad(-24);

    const t2GlassBody = new THREE.Mesh(new THREE.BoxGeometry(340, 22, 56), glassMat);
    t2GlassBody.position.set(0, 11, 0);
    t2GlassBody.castShadow = true;

    // Dramatic Sweeping SOM Coffered X-Canopy Roof with Peacock Ocellated Soffit
    const t2RoofCanopy = new THREE.Mesh(new THREE.BoxGeometry(385, 3.2, 74), t2RoofMat);
    t2RoofCanopy.position.set(0, 24.5, 0);
    t2RoofCanopy.castShadow = true;
    const t2RoofRidge = new THREE.Mesh(new THREE.BoxGeometry(240, 2.2, 86), whiteMarbleMat);
    t2RoofRidge.position.set(0, 26.8, -4);

    t2.add(t2GlassBody, t2RoofCanopy, t2RoofRidge);

    // Instanced Flared Mushroom / Trumpet Structural Columns along T2 Forecourt
    const mushroomGeo = new THREE.CylinderGeometry(3.8, 1.3, 23, 12);
    const colCount = 24;
    const colInst = new THREE.InstancedMesh(mushroomGeo, whiteMarbleMat, colCount);
    const dummy = new THREE.Object3D();
    let ci = 0;
    for (const cz of [-33, 33]) {
      for (let i = 0; i < 12; i++) {
        dummy.position.set(-154 + i * 28, 11.5, cz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        colInst.setMatrixAt(ci++, dummy.matrix);
      }
    }
    colInst.instanceMatrix.needsUpdate = true;
    colInst.computeBoundingSphere();
    t2.add(colInst);
    group.add(t2);

    restrictedColliders.push({
      minX: t2Pos.x - 190,
      maxX: t2Pos.x + 190,
      minZ: t2Pos.z - 42,
      maxZ: t2Pos.z + 42,
      heightM: 28,
    });

    // 8b. CSIA Runway 09/27, HOK Aerodynamic 84m ATC Tower, Airliner & Restricted Fence
    const apPos = latLonToLocal(19.0888, 72.8678);
    const apGroup = new THREE.Group();
    apGroup.position.set(apPos.x, 0, apPos.z);

    const runwayMat = regMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: runwayTex,
        roughness: 0.85,
      }),
    );
    const runwayStrip = new THREE.Mesh(new THREE.BoxGeometry(46, 0.24, 464), runwayMat);
    runwayStrip.rotation.y = THREE.MathUtils.degToRad(88);
    runwayStrip.receiveShadow = true;
    apGroup.add(runwayStrip);

    // HOK's 84m Sleek Aerodynamic Tapered White ATC Tower with Side Wing Skirts & Angled Glass Cab
    const atcOffset = { x: -55, z: -72 };
    const atcCore = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 7.2, 68, 12), whiteMarbleMat);
    atcCore.position.set(atcOffset.x, 34, atcOffset.z);
    atcCore.castShadow = true;
    // Aerodynamic wing skirts flanking the tower shaft
    for (const sx of [-1, 1]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(2.6, 56, 13.5), creamStoneMat);
      skirt.position.set(atcOffset.x + sx * 5.2, 28, atcOffset.z);
      skirt.rotation.z = sx * 0.085;
      skirt.castShadow = true;
      apGroup.add(skirt);
    }
    const atcNeck = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 4.4, 5.2, 12), whiteMarbleMat);
    atcNeck.position.set(atcOffset.x, 70, atcOffset.z);
    const atcCab = new THREE.Mesh(new THREE.CylinderGeometry(8.8, 5.6, 6.8, 12), glassMat);
    atcCab.position.set(atcOffset.x, 75.5, atcOffset.z);
    const atcRoof = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 8.8, 1.6, 12), whiteMarbleMat);
    atcRoof.position.set(atcOffset.x, 79.6, atcOffset.z);
    const radarDome = new THREE.Mesh(new THREE.SphereGeometry(2.4, 12, 8), warningMat);
    radarDome.position.set(atcOffset.x, 82.4, atcOffset.z);
    apGroup.add(atcCore, atcNeck, atcCab, atcRoof, radarDome);

    // Detailed Parked Wide-Body Airliner (Swept Wings, Winglets, Twin Jet Engines & Saffron/Blue Tail)
    const plane = new THREE.Group();
    plane.position.set(34, 0, -4);
    plane.rotation.y = THREE.MathUtils.degToRad(88);

    const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 2.7, 42, 14), whiteMarbleMat);
    fuselage.rotation.x = Math.PI / 2;
    fuselage.position.set(0, 4.6, 0);
    fuselage.castShadow = true;
    const nose = new THREE.Mesh(new THREE.ConeGeometry(2.7, 7.5, 14), whiteMarbleMat);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 4.6, 24.6);
    const cockpitGlass = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.9, 2.2), glassMat);
    cockpitGlass.position.set(0, 5.7, 21.8);

    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(18.5, 0.48, 5.6), concreteMat);
      wing.position.set(side * 10.2, 4.0, -0.5);
      wing.rotation.y = side * -0.32;
      wing.castShadow = true;
      const winglet = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.4, 1.8), warningMat);
      winglet.position.set(side * 19.2, 5.2, -3.5);
      const engine = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.05, 4.8, 12), glassMat);
      engine.rotation.x = Math.PI / 2;
      engine.position.set(side * 7.6, 2.6, 1.8);
      const hStab = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.35, 3.0), concreteMat);
      hStab.position.set(side * 3.8, 4.8, -19.2);
      hStab.rotation.y = side * -0.25;
      plane.add(wing, winglet, engine, hStab);
    }

    const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.46, 8.6, 5.8), redTerracottaMat);
    tailFin.position.set(0, 8.8, -18.5);
    tailFin.rotation.x = -0.24;
    plane.add(fuselage, nose, cockpitGlass, tailFin);
    apGroup.add(plane);

    // Restricted Airport Runway Perimeter Boundary Fence
    const halfW = 240;
    const halfD = 52;
    const fenceHeight = 3.2;
    const wallNorth = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2, fenceHeight, 1.2), fenceMat);
    wallNorth.position.set(0, fenceHeight * 0.5, -halfD);
    const wallSouth = new THREE.Mesh(new THREE.BoxGeometry(halfW * 2, fenceHeight, 1.2), fenceMat);
    wallSouth.position.set(0, fenceHeight * 0.5, halfD);
    const wallEast = new THREE.Mesh(new THREE.BoxGeometry(1.2, fenceHeight, halfD * 2), fenceMat);
    wallEast.position.set(halfW, fenceHeight * 0.5, 0);
    const wallWest = new THREE.Mesh(new THREE.BoxGeometry(1.2, fenceHeight, halfD * 2), fenceMat);
    wallWest.position.set(-halfW, fenceHeight * 0.5, 0);
    apGroup.add(wallNorth, wallSouth, wallEast, wallWest);

    restrictedColliders.push(
      { minX: apPos.x - halfW, maxX: apPos.x + halfW, minZ: apPos.z - halfD - 2, maxZ: apPos.z - halfD + 2, heightM: 4 },
      { minX: apPos.x - halfW, maxX: apPos.x + halfW, minZ: apPos.z + halfD - 2, maxZ: apPos.z + halfD + 2, heightM: 4 },
      { minX: apPos.x + halfW - 2, maxX: apPos.x + halfW + 2, minZ: apPos.z - halfD, maxZ: apPos.z + halfD, heightM: 4 },
      { minX: apPos.x - halfW - 2, maxX: apPos.x - halfW + 2, minZ: apPos.z - halfD, maxZ: apPos.z + halfD, heightM: 4 },
    );

    group.add(apGroup);
  }

  // --- 9. Iconic Real-GPS Mumbai Skyscrapers ---
  const skyscraperCurtainTex = regTex(
    makeTexture(256, 512, (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#1e4a73');
      grad.addColorStop(0.5, '#2b6cb0');
      grad.addColorStop(1, '#0f2740');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) {
        ctx.fillStyle = y % 64 === 0 ? '#cbd5e1' : 'rgba(203, 213, 225, 0.32)';
        ctx.fillRect(0, y, w, y % 64 === 0 ? 3 : 1);
      }
      for (let x = 0; x < w; x += 24) {
        ctx.fillStyle = 'rgba(226, 232, 240, 0.38)';
        ctx.fillRect(x, 0, 2, h);
        for (let y = 0; y < h; y += 16) {
          if (((x * 7 + y * 13) % 5) === 0) {
            ctx.fillStyle = 'rgba(186, 230, 253, 0.36)';
            ctx.fillRect(x + 3, y + 2, 18, 12);
          }
        }
      }
    }, 2, 4),
  );
  const skyscraperGlassMat = regMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: skyscraperCurtainTex,
      emissive: new THREE.Color(0x93c5fd),
      emissiveIntensity: 0.14,
      roughness: 0.14,
      metalness: 0.72,
      clearcoat: 0.85,
    }),
  );
  const silverCurtainMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      map: skyscraperCurtainTex,
      emissive: new THREE.Color(0xbfdbfe),
      emissiveIntensity: 0.12,
      roughness: 0.2,
      metalness: 0.8,
    }),
  );
  const beaconRedMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: new THREE.Color(0xff1e1e),
      emissiveIntensity: 1.8,
      roughness: 0.2,
    }),
  );
  const towerSteelMat = regMat(
    new THREE.MeshStandardMaterial({
      color: 0xdbe2ea,
      roughness: 0.32,
      metalness: 0.82,
    }),
  );

  const addSpireWithBeacon = (parent: THREE.Group, x: number, baseY: number, z: number, height: number) => {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.55, height, 8), towerSteelMat);
    mast.position.set(x, baseY + height * 0.5, z);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.95, 8, 8), beaconRedMat);
    beacon.position.set(x, baseY + height + 0.6, z);
    parent.add(mast, beacon);
  };

  // 9A. Antilia (Altamount Road · 18.9685°N, 72.8098°E)
  {
    const pos = latLonToLocal(18.9685, 72.8098);
    const ant = new THREE.Group();
    ant.position.set(pos.x, 0, pos.z);

    // Stacked cantilevered luxury glass & dark-bronze terrace blocks
    const tiers: Array<{ w: number; d: number; h: number; ox: number; oz: number; glass: boolean }> = [
      { w: 30, d: 28, h: 16, ox: 0, oz: 0, glass: false },
      { w: 28, d: 24, h: 14, ox: 2, oz: -1, glass: true },
      { w: 25, d: 26, h: 14, ox: -2.5, oz: 1.5, glass: false },
      { w: 26, d: 22, h: 16, ox: 1.5, oz: 1, glass: true },
      { w: 24, d: 24, h: 14, ox: -1.5, oz: -2, glass: false },
      { w: 25, d: 21, h: 15, ox: 2.2, oz: 0.5, glass: true },
      { w: 22, d: 22, h: 14, ox: -1.0, oz: 1.0, glass: false },
      { w: 21, d: 19, h: 12, ox: 0.8, oz: -0.6, glass: true },
      { w: 19, d: 19, h: 9, ox: 0, oz: 0, glass: false },
    ];
    let y = 0;
    for (const t of tiers) {
      const blk = new THREE.Mesh(
        new THREE.BoxGeometry(t.w, t.h, t.d),
        t.glass ? skyscraperGlassMat : creamStoneMat,
      );
      blk.position.set(t.ox, y + t.h * 0.5, t.oz);
      blk.castShadow = true;
      blk.receiveShadow = true;
      ant.add(blk);
      // Terrace garden slab edge
      const slab = new THREE.Mesh(new THREE.BoxGeometry(t.w + 2.4, 0.9, t.d + 2.4), concreteMat);
      slab.position.set(t.ox, y + t.h - 0.3, t.oz);
      ant.add(slab);
      y += t.h;
    }
    // Rooftop helipad disc
    const heliPad = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 7.6, 0.8, 16), concreteMat);
    heliPad.position.set(0, y + 0.4, 0);
    const heliRing = new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.32, 6, 20), warningMat);
    heliRing.rotation.x = Math.PI / 2;
    heliRing.position.set(0, y + 0.85, 0);
    ant.add(heliPad, heliRing);
    addSpireWithBeacon(ant, -6, y, -6, 12);

    restrictedColliders.push({
      minX: pos.x - 16,
      maxX: pos.x + 16,
      minZ: pos.z - 15,
      maxZ: pos.z + 15,
      heightM: y,
    });
    group.add(ant);
  }

  // 9B. Imperial Twin Towers (Tardeo · 18.9728°N, 72.8152°E)
  {
    const pos = latLonToLocal(18.9728, 72.8152);
    const imp = new THREE.Group();
    imp.position.set(pos.x, 0, pos.z);

    // Podium base connecting the twin towers
    const podium = new THREE.Mesh(new THREE.BoxGeometry(52, 14, 24), concreteMat);
    podium.position.set(0, 7, 0);
    podium.castShadow = true;
    podium.receiveShadow = true;
    imp.add(podium);

    for (const side of [-1, 1]) {
      const tx = side * 14.5;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(9.2, 10.6, 124, 16), silverCurtainMat);
      shaft.scale.set(1.0, 1.0, 0.84);
      shaft.position.set(tx, 14 + 62, 0);
      shaft.castShadow = true;
      shaft.receiveShadow = true;

      const crown = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 9.2, 16, 16), towerSteelMat);
      crown.scale.set(1.0, 1.0, 0.84);
      crown.position.set(tx, 138 + 8, 0);

      const collar = new THREE.Mesh(new THREE.TorusGeometry(7.2, 0.65, 8, 18), towerSteelMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(tx, 154, 0);

      imp.add(shaft, crown, collar);
      addSpireWithBeacon(imp, tx, 154, 0, 22);
    }

    restrictedColliders.push({
      minX: pos.x - 27,
      maxX: pos.x + 27,
      minZ: pos.z - 13,
      maxZ: pos.z + 13,
      heightM: 154,
    });
    group.add(imp);
  }

  // 9C. World One Supertall (Lower Parel / Worli · 18.9986°N, 72.8267°E)
  {
    const pos = latLonToLocal(18.9986, 72.8267);
    const wo = new THREE.Group();
    wo.position.set(pos.x, 0, pos.z);

    // Three-lobed cloverleaf tapered supertall profile
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      const lobe = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 8.8, 158, 14), skyscraperGlassMat);
      lobe.position.set(Math.cos(a) * 6.0, 79, Math.sin(a) * 6.0);
      lobe.castShadow = true;
      lobe.receiveShadow = true;
      wo.add(lobe);
      // External vertical fin rib
      const fin = new THREE.Mesh(new THREE.BoxGeometry(1.1, 162, 1.8), towerSteelMat);
      fin.position.set(Math.cos(a) * 11.4, 81, Math.sin(a) * 11.4);
      fin.rotation.y = -a;
      wo.add(fin);
    }
    const core = new THREE.Mesh(new THREE.CylinderGeometry(8.2, 11.8, 172, 16), silverCurtainMat);
    core.position.set(0, 86, 0);
    wo.add(core);
    const crownRing = new THREE.Mesh(new THREE.CylinderGeometry(5.0, 8.2, 16, 12), towerSteelMat);
    crownRing.position.set(0, 172 + 8, 0);
    wo.add(crownRing);
    addSpireWithBeacon(wo, 0, 188, 0, 28);

    restrictedColliders.push({
      minX: pos.x - 16,
      maxX: pos.x + 16,
      minZ: pos.z - 16,
      maxZ: pos.z + 16,
      heightM: 188,
    });
    group.add(wo);
  }

  // 9D. Nariman Point Skyline Trio — Express Towers, Air India Building & Oberoi Trident
  {
    // Express Towers (18.9268°N, 72.8229°E)
    const expPos = latLonToLocal(18.9268, 72.8229);
    const exp = new THREE.Group();
    exp.position.set(expPos.x, 0, expPos.z);
    const expBody = new THREE.Mesh(new THREE.BoxGeometry(28, 86, 22), skyscraperGlassMat);
    expBody.position.y = 43;
    expBody.castShadow = true;
    expBody.receiveShadow = true;
    exp.add(expBody);
    // Iconic white vertical structural ribs
    for (let rx = -12; rx <= 12; rx += 6) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(1.1, 88, 23.2), whiteMarbleMat);
      rib.position.set(rx, 44, 0);
      exp.add(rib);
    }
    const expCrown = new THREE.Mesh(new THREE.BoxGeometry(29.5, 6, 23.5), whiteMarbleMat);
    expCrown.position.y = 89;
    exp.add(expCrown);
    addSpireWithBeacon(exp, 0, 92, 0, 16);
    restrictedColliders.push({
      minX: expPos.x - 15,
      maxX: expPos.x + 15,
      minZ: expPos.z - 12,
      maxZ: expPos.z + 12,
      heightM: 92,
    });
    group.add(exp);

    // Air India Building (18.9261°N, 72.8214°E)
    const aiPos = latLonToLocal(18.9261, 72.8214);
    const ai = new THREE.Group();
    ai.position.set(aiPos.x, 0, aiPos.z);
    const aiPodium = new THREE.Mesh(new THREE.BoxGeometry(34, 14, 24), concreteMat);
    aiPodium.position.y = 7;
    const aiSlab = new THREE.Mesh(new THREE.BoxGeometry(32, 72, 16), concreteMat);
    aiSlab.position.y = 14 + 36;
    aiSlab.castShadow = true;
    aiSlab.receiveShadow = true;
    const aiGlassBand = new THREE.Mesh(new THREE.BoxGeometry(32.5, 66, 12.5), skyscraperGlassMat);
    aiGlassBand.position.y = 14 + 35;
    const aiCrown = new THREE.Mesh(new THREE.BoxGeometry(33, 5.5, 17), redTerracottaMat);
    aiCrown.position.y = 88.5;
    ai.add(aiPodium, aiSlab, aiGlassBand, aiCrown);
    addSpireWithBeacon(ai, 10, 91, 0, 14);
    restrictedColliders.push({
      minX: aiPos.x - 18,
      maxX: aiPos.x + 18,
      minZ: aiPos.z - 13,
      maxZ: aiPos.z + 13,
      heightM: 91,
    });
    group.add(ai);

    // Oberoi Trident Tower (18.9275°N, 72.8209°E)
    const trPos = latLonToLocal(18.9275, 72.8209);
    const tr = new THREE.Group();
    tr.position.set(trPos.x, 0, trPos.z);
    const trBody = new THREE.Mesh(new THREE.BoxGeometry(38, 102, 20), creamStoneMat);
    trBody.position.y = 51;
    trBody.castShadow = true;
    trBody.receiveShadow = true;
    const trGlaze = new THREE.Mesh(new THREE.BoxGeometry(34, 94, 20.8), skyscraperGlassMat);
    trGlaze.position.y = 50;
    const trCap = new THREE.Mesh(new THREE.BoxGeometry(39.2, 6, 21.4), whiteMarbleMat);
    trCap.position.y = 105;
    tr.add(trBody, trGlaze, trCap);
    addSpireWithBeacon(tr, -12, 108, 0, 15);
    restrictedColliders.push({
      minX: trPos.x - 20,
      maxX: trPos.x + 20,
      minZ: trPos.z - 11,
      maxZ: trPos.z + 11,
      heightM: 108,
    });
    group.add(tr);
  }

  return {
    group,
    restrictedColliders,
    setNightMode(emissiveIntensity: number): void {
      const duskFactor = Math.max(0, Math.min(1, (emissiveIntensity - 0.25) / 0.8));
      clockDialMat.emissiveIntensity = Math.max(0.32, emissiveIntensity * 1.65);
      roseWindowMat.emissiveIntensity = Math.max(0.28, emissiveIntensity * 1.5);
      warningMat.emissiveIntensity = Math.max(0.28, emissiveIntensity * 1.5);
      lampGlowMat.emissiveIntensity = Math.max(0.55, emissiveIntensity * 2.65);
      t2RoofMat.emissiveIntensity = Math.max(0.1, emissiveIntensity * 0.7);
      skyscraperGlassMat.emissiveIntensity = Math.max(0.12, emissiveIntensity * 0.95);
      silverCurtainMat.emissiveIntensity = Math.max(0.1, emissiveIntensity * 0.85);
      beaconRedMat.emissiveIntensity = Math.max(1.4, emissiveIntensity * 2.4);
      stadiumLightMat.emissiveIntensity = Math.max(0.35, emissiveIntensity * 2.5);
      for (const entry of csmtNightLights) {
        entry.light.intensity = duskFactor * entry.maxIntensity;
      }
      csmtBodyMat.emissive.setHex(0x3b2412);
      csmtBodyMat.emissiveIntensity = duskFactor * 0.24;
      const qnHaloMat = (group.userData as Record<string, THREE.MeshBasicMaterial | undefined>).qnHaloMat;
      const qnPoolMat = (group.userData as Record<string, THREE.MeshBasicMaterial | undefined>).qnPoolMat;
      const qnActive = emissiveIntensity > 0.22;
      if (qnHaloMat) {
        qnHaloMat.visible = qnActive;
        qnHaloMat.opacity = qnActive ? 0.28 + duskFactor * 0.48 : 0;
      }
      if (qnPoolMat) {
        qnPoolMat.visible = qnActive;
        qnPoolMat.opacity = qnActive ? 0.18 + duskFactor * 0.34 : 0;
      }
    },
    dispose(): void {
      group.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
          obj.geometry.dispose();
        }
      });
      for (const t of disposableTextures) t.dispose();
      for (const m of disposableMaterials) m.dispose();
    },
  };
}
