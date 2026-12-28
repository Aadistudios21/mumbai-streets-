import * as THREE from 'three';
import { WEATHER_CONFIGS, type WeatherPreset } from './weatherLogic';

const DROP_COUNT = 520;
const SPLASH_COUNT = 48;
const DUST_COUNT = 120;
const BOX_W = 56;
const BOX_H = 30;
const DUST_W = 68;
const DUST_H = 18;

function makeDustMoteTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  g.addColorStop(0.0, 'rgba(255, 250, 238, 0.9)');
  g.addColorStop(0.42, 'rgba(235, 228, 214, 0.42)');
  g.addColorStop(1.0, 'rgba(235, 228, 214, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Optimised instanced Mumbai Monsoon rain streaks, expanding ground splash ripples,
 * and coastal atmospheric dust/sea-mist motes anchored around the active camera.
 */
export class WeatherManager {
  readonly rootGroup = new THREE.Group();

  private readonly rainMesh: THREE.InstancedMesh;
  private readonly rainMat: THREE.MeshBasicMaterial;
  private readonly rainGeo: THREE.PlaneGeometry;
  private readonly drops: Float32Array; // [x, y, z, speed]

  private readonly splashMesh: THREE.InstancedMesh;
  private readonly splashMat: THREE.MeshBasicMaterial;
  private readonly splashGeo: THREE.RingGeometry;
  private readonly splashes: Float32Array; // [x, z, phase, speed]

  private readonly dustPoints: THREE.Points;
  private readonly dustGeo: THREE.BufferGeometry;
  private readonly dustMat: THREE.PointsMaterial;
  private readonly dustTex: THREE.CanvasTexture;
  private readonly dustPos: Float32Array;
  private readonly dustVel: Float32Array;

  private readonly dummy = new THREE.Object3D();
  private preset: WeatherPreset = 'clear';
  private activeDrops = 0;
  private ambientDustEnabled = true;
  private dustFrameParity = false;

  constructor() {
    this.rootGroup.name = 'mumbai-weather-system';

    // Sleek wind-slanted rain streaks (single draw call)
    this.rainGeo = new THREE.PlaneGeometry(0.026, 1.85);
    this.rainMat = new THREE.MeshBasicMaterial({
      color: 0xd8e6f5,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.rainMesh = new THREE.InstancedMesh(this.rainGeo, this.rainMat, DROP_COUNT);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    this.rootGroup.add(this.rainMesh);

    // Subtle expanding ground rain-splash ripples (single draw call)
    this.splashGeo = new THREE.RingGeometry(0.17, 0.198, 16);
    this.splashGeo.rotateX(-Math.PI / 2);
    this.splashMat = new THREE.MeshBasicMaterial({
      color: 0xd8e8f6,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -5,
      polygonOffsetUnits: -5,
    });
    this.splashMesh = new THREE.InstancedMesh(this.splashGeo, this.splashMat, SPLASH_COUNT);
    this.splashMesh.frustumCulled = false;
    this.splashMesh.visible = false;
    this.rootGroup.add(this.splashMesh);

    this.drops = new Float32Array(DROP_COUNT * 4);
    this.splashes = new Float32Array(SPLASH_COUNT * 4);
    let seed = 9187;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < DROP_COUNT; i++) {
      this.drops[i * 4 + 0] = (rand() - 0.5) * BOX_W;
      this.drops[i * 4 + 1] = rand() * BOX_H;
      this.drops[i * 4 + 2] = (rand() - 0.5) * BOX_W;
      this.drops[i * 4 + 3] = 25 + rand() * 12;
    }
    for (let i = 0; i < SPLASH_COUNT; i++) {
      this.splashes[i * 4 + 0] = (rand() - 0.5) * 34;
      this.splashes[i * 4 + 1] = (rand() - 0.5) * 34;
      this.splashes[i * 4 + 2] = rand();
      this.splashes[i * 4 + 3] = 1.6 + rand() * 1.4;
    }

    // Coastal atmospheric dust / sea-mist motes (single Points draw call)
    this.dustTex = makeDustMoteTexture();
    this.dustPos = new Float32Array(DUST_COUNT * 3);
    this.dustVel = new Float32Array(DUST_COUNT * 3);
    for (let i = 0; i < DUST_COUNT; i++) {
      this.dustPos[i * 3 + 0] = (rand() - 0.5) * DUST_W;
      this.dustPos[i * 3 + 1] = 0.6 + rand() * DUST_H;
      this.dustPos[i * 3 + 2] = (rand() - 0.5) * DUST_W;
      this.dustVel[i * 3 + 0] = (rand() - 0.5) * 0.9 + 0.35;
      this.dustVel[i * 3 + 1] = (rand() - 0.5) * 0.22;
      this.dustVel[i * 3 + 2] = (rand() - 0.5) * 0.7 - 0.15;
    }
    this.dustGeo = new THREE.BufferGeometry();
    this.dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustPos, 3));
    this.dustMat = new THREE.PointsMaterial({
      map: this.dustTex,
      color: 0xf4ecdc,
      size: 0.48,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.dustPoints = new THREE.Points(this.dustGeo, this.dustMat);
    this.dustPoints.frustumCulled = false;
    this.rootGroup.add(this.dustPoints);
  }

  setWeather(preset: WeatherPreset): void {
    this.preset = preset;
    const cfg = WEATHER_CONFIGS[preset];
    this.activeDrops = Math.round(DROP_COUNT * cfg.rainDensity);
    const raining = this.activeDrops > 0;
    this.rainMesh.visible = raining;
    this.rainMesh.count = this.activeDrops;
    this.splashMesh.visible = raining;
    this.splashMesh.count = raining ? SPLASH_COUNT : 0;

    if (preset === 'haze') {
      this.dustMat.color.setHex(0xe8d5b7);
      this.dustMat.opacity = 0.36;
      this.dustMat.size = 0.72;
    } else if (preset === 'monsoon') {
      this.dustMat.color.setHex(0xcbd5e1);
      this.dustMat.opacity = 0.18;
      this.dustMat.size = 0.58;
    } else {
      this.dustMat.color.setHex(0xf4ecdc);
      this.dustMat.opacity = 0.22;
      this.dustMat.size = 0.44;
    }
  }

  getWeather(): WeatherPreset {
    return this.preset;
  }

  setAmbientDustEnabled(enabled: boolean): void {
    this.ambientDustEnabled = enabled;
    this.dustPoints.visible = enabled;
  }

  update(dt: number, focusX: number, focusY: number, focusZ: number): void {
    // Update drifting atmospheric coastal motes at half frame rate to cut CPU/GPU upload cost
    if (this.ambientDustEnabled) {
      this.dustPoints.position.set(focusX, Math.max(0, focusY - 4), focusZ);
      this.dustFrameParity = !this.dustFrameParity;
      if (this.dustFrameParity) {
        const stepDt = dt * 2;
        const halfD = DUST_W * 0.5;
        for (let i = 0; i < DUST_COUNT; i++) {
          const i3 = i * 3;
          let px = this.dustPos[i3 + 0] + this.dustVel[i3 + 0] * stepDt;
          let py = this.dustPos[i3 + 1] + this.dustVel[i3 + 1] * stepDt;
          let pz = this.dustPos[i3 + 2] + this.dustVel[i3 + 2] * stepDt;
          if (px > halfD) px -= DUST_W;
          if (px < -halfD) px += DUST_W;
          if (pz > halfD) pz -= DUST_W;
          if (pz < -halfD) pz += DUST_W;
          if (py > DUST_H) py = 0.6;
          if (py < 0.4) py = DUST_H - 0.5;
          this.dustPos[i3 + 0] = px;
          this.dustPos[i3 + 1] = py;
          this.dustPos[i3 + 2] = pz;
        }
        this.dustGeo.attributes.position.needsUpdate = true;
      }
    }

    if (this.activeDrops <= 0) return;

    const windX = 5.4;
    const windZ = -2.2;
    this.rainMesh.position.set(focusX, Math.max(0, focusY - 4), focusZ);
    this.splashMesh.position.set(focusX, Math.max(0.16, focusY - 4.0 + 0.16), focusZ);

    for (let i = 0; i < this.activeDrops; i++) {
      const base = i * 4;
      let dx = this.drops[base + 0] + windX * dt;
      let dy = this.drops[base + 1] - this.drops[base + 3] * dt;
      let dz = this.drops[base + 2] + windZ * dt;

      if (dy < -2) dy += BOX_H;
      if (dx > BOX_W * 0.5) dx -= BOX_W;
      if (dx < -BOX_W * 0.5) dx += BOX_W;
      if (dz > BOX_W * 0.5) dz -= BOX_W;
      if (dz < -BOX_W * 0.5) dz += BOX_W;

      this.drops[base + 0] = dx;
      this.drops[base + 1] = dy;
      this.drops[base + 2] = dz;

      this.dummy.position.set(dx, dy, dz);
      this.dummy.rotation.set(-0.08, (i % 6) * 0.52, -0.18);
      this.dummy.scale.set(1, 0.85 + (i % 4) * 0.14, 1);
      this.dummy.updateMatrix();
      this.rainMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.rainMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < SPLASH_COUNT; i++) {
      const base = i * 4;
      let phase = this.splashes[base + 2] + this.splashes[base + 3] * dt;
      if (phase >= 1) {
        phase -= 1;
        this.splashes[base + 0] = ((this.splashes[base + 0] + 29.3 + i * 0.17) % 34) - 17;
        this.splashes[base + 1] = ((this.splashes[base + 1] + 21.7 + i * 0.11) % 34) - 17;
      }
      this.splashes[base + 2] = phase;
      const sc = 0.25 + phase * 2.1;
      const alphaScale = phase < 0.85 ? sc : sc * (1 - (phase - 0.85) / 0.15);
      this.dummy.position.set(this.splashes[base + 0], 0.06, this.splashes[base + 1]);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(alphaScale, 1, alphaScale);
      this.dummy.updateMatrix();
      this.splashMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.splashMesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.rainGeo.dispose();
    this.rainMat.dispose();
    this.splashGeo.dispose();
    this.splashMat.dispose();
    this.dustGeo.dispose();
    this.dustMat.dispose();
    this.dustTex.dispose();
  }
}
