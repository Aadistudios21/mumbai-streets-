import * as THREE from 'three';

type SmokeTone = 'smoke' | 'dustDry' | 'dustWet' | 'exhaust' | 'exhaustBoost';

interface Particle {
  obj: THREE.Object3D;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  kind: 'spark' | 'smoke' | 'debris';
  tone?: SmokeTone;
  baseOpacity?: number;
  bucketIdx?: number;
}

const OPACITY_BUCKETS = 8;
const MAX_PARTICLES = 96;

const TONE_SPECS: Record<SmokeTone, { color: number; maxOpacity: number }> = {
  smoke: { color: 0xe2e8f0, maxOpacity: 0.44 },
  dustDry: { color: 0xd6c7ae, maxOpacity: 0.24 },
  dustWet: { color: 0xdbeafe, maxOpacity: 0.34 },
  exhaust: { color: 0xcbd5e1, maxOpacity: 0.18 },
  exhaustBoost: { color: 0xbfdbfe, maxOpacity: 0.28 },
};

function makeSoftSmokeTexture(): THREE.CanvasTexture {
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 4, half, half, half - 2);
  grad.addColorStop(0, 'rgba(210, 218, 226, 0.72)');
  grad.addColorStop(0.45, 'rgba(148, 163, 184, 0.42)');
  grad.addColorStop(0.78, 'rgba(100, 116, 139, 0.14)');
  grad.addColorStop(1, 'rgba(71, 85, 105, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Zero-allocation-churn 3D particle FX engine for collision sparks, debris,
 * exhaust wisps, and tire dust/spray using shared SpriteMaterial opacity buckets.
 */
export class EffectsManager {
  readonly rootGroup = new THREE.Group();

  private readonly particles: Particle[] = [];
  private readonly sparkGeo = new THREE.BoxGeometry(0.11, 0.11, 0.44);
  private readonly debrisGeo = new THREE.BoxGeometry(0.22, 0.08, 0.24);
  private readonly smokeTexture = makeSoftSmokeTexture();

  private readonly sparkMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  private readonly emberMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
  private readonly debrisMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 });
  private readonly smokeMatPools: Record<SmokeTone, THREE.SpriteMaterial[]>;

  private seed = 13;

  constructor() {
    this.rootGroup.name = 'mumbai-fx-particles';
    this.smokeMatPools = {} as Record<SmokeTone, THREE.SpriteMaterial[]>;
    for (const tone of Object.keys(TONE_SPECS) as SmokeTone[]) {
      const spec = TONE_SPECS[tone];
      const buckets: THREE.SpriteMaterial[] = [];
      for (let i = 0; i < OPACITY_BUCKETS; i++) {
        const frac = (i + 1) / OPACITY_BUCKETS;
        buckets.push(
          new THREE.SpriteMaterial({
            map: this.smokeTexture,
            color: spec.color,
            transparent: true,
            opacity: spec.maxOpacity * frac,
            depthWrite: false,
          }),
        );
      }
      this.smokeMatPools[tone] = buckets;
    }
  }

  private nextRand(): number {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  private addSpriteParticle(
    tone: SmokeTone,
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    maxLife: number,
    scaleX: number,
    scaleY: number,
  ): void {
    if (this.particles.length >= MAX_PARTICLES) return;
    const startIdx = OPACITY_BUCKETS - 1;
    const sprite = new THREE.Sprite(this.smokeMatPools[tone][startIdx]);
    sprite.position.set(x, y, z);
    sprite.scale.set(scaleX, scaleY, 1);
    this.rootGroup.add(sprite);
    this.particles.push({
      obj: sprite,
      vx,
      vy,
      vz,
      life,
      maxLife,
      kind: 'smoke',
      tone,
      bucketIdx: startIdx,
    });
  }

  spawnCollisionBurst(x: number, y: number, z: number, intensity = 1.0): void {
    const clamped = THREE.MathUtils.clamp(intensity, 0.35, 2.2);
    const sparkCount = Math.round(10 * clamped);
    const smokeCount = Math.round(3 * clamped);

    for (let i = 0; i < sparkCount && this.particles.length < MAX_PARTICLES; i++) {
      const mat = i % 2 === 0 ? this.sparkMat : this.emberMat;
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      const angle = this.nextRand() * Math.PI * 2;
      const speed = (5.0 + this.nextRand() * 10.0) * clamped;
      const vx = Math.cos(angle) * speed;
      const vz = Math.sin(angle) * speed;
      const vy = (3.4 + this.nextRand() * 6.2) * clamped;
      mesh.position.set(x, y, z);
      mesh.rotation.set(this.nextRand() * 3, angle, this.nextRand() * 3);
      this.rootGroup.add(mesh);
      this.particles.push({
        obj: mesh,
        vx,
        vy,
        vz,
        life: 0.42 + this.nextRand() * 0.32,
        maxLife: 0.72,
        kind: 'spark',
      });
    }

    if (clamped >= 0.8) {
      for (let i = 0; i < 3 && this.particles.length < MAX_PARTICLES; i++) {
        const mesh = new THREE.Mesh(this.debrisGeo, this.debrisMat);
        const angle = this.nextRand() * Math.PI * 2;
        const speed = 3.2 + this.nextRand() * 6.5;
        mesh.position.set(x, y + 0.2, z);
        this.rootGroup.add(mesh);
        this.particles.push({
          obj: mesh,
          vx: Math.cos(angle) * speed,
          vy: 3.5 + this.nextRand() * 4.5,
          vz: Math.sin(angle) * speed,
          life: 0.85 + this.nextRand() * 0.4,
          maxLife: 1.25,
          kind: 'debris',
        });
      }
    }

    for (let i = 0; i < smokeCount && this.particles.length < MAX_PARTICLES; i++) {
      this.spawnSmokePuff(
        x + (this.nextRand() - 0.5) * 0.7,
        y + 0.35,
        z + (this.nextRand() - 0.5) * 0.7,
      );
    }
  }

  spawnSmokePuff(x: number, y: number, z: number): void {
    const s = 0.8 + this.nextRand() * 0.55;
    this.addSpriteParticle(
      'smoke',
      x,
      y,
      z,
      (this.nextRand() - 0.5) * 0.85,
      1.45 + this.nextRand() * 1.15,
      (this.nextRand() - 0.5) * 0.85,
      0.9 + this.nextRand() * 0.4,
      1.3,
      s,
      s,
    );
  }

  spawnFightImpact(x: number, y: number, z: number): void {
    for (let i = 0; i < 4 && this.particles.length < MAX_PARTICLES; i++) {
      const mat = i % 2 === 0 ? this.sparkMat : this.emberMat;
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      const angle = this.nextRand() * Math.PI * 2;
      const speed = 1.6 + this.nextRand() * 2.8;
      mesh.position.set(x, y, z);
      mesh.scale.setScalar(0.55);
      this.rootGroup.add(mesh);
      this.particles.push({
        obj: mesh,
        vx: Math.cos(angle) * speed,
        vy: 1.4 + this.nextRand() * 2.0,
        vz: Math.sin(angle) * speed,
        life: 0.22 + this.nextRand() * 0.14,
        maxLife: 0.34,
        kind: 'spark',
      });
    }
    if (this.particles.length < MAX_PARTICLES) {
      this.spawnSmokePuff(x, y - 0.15, z);
    }
  }

  spawnRoadDust(x: number, y: number, z: number, isWet: boolean, scaleMult = 1.0): void {
    const s = (0.42 + this.nextRand() * 0.34) * scaleMult;
    this.addSpriteParticle(
      isWet ? 'dustWet' : 'dustDry',
      x,
      y + 0.16,
      z,
      (this.nextRand() - 0.5) * 1.35,
      (isWet ? 1.1 : 0.55) + this.nextRand() * 0.6,
      (this.nextRand() - 0.5) * 1.35,
      0.42 + this.nextRand() * 0.26,
      0.68,
      s,
      s * 0.72,
    );
  }

  spawnExhaustWisp(x: number, y: number, z: number, boost = false): void {
    const s = boost ? 0.38 : 0.28;
    this.addSpriteParticle(
      boost ? 'exhaustBoost' : 'exhaust',
      x,
      y,
      z,
      (this.nextRand() - 0.5) * 0.45,
      0.45 + this.nextRand() * 0.36,
      (this.nextRand() - 0.5) * 0.45,
      0.46 + this.nextRand() * 0.22,
      0.68,
      s,
      s,
    );
  }

  update(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.rootGroup.remove(p.obj);
        this.particles.splice(i, 1);
        continue;
      }

      if (p.kind === 'smoke' && p.tone) {
        p.obj.position.x += p.vx * dt;
        p.obj.position.y += p.vy * dt;
        p.obj.position.z += p.vz * dt;
        const grow = 1 + dt * 1.1;
        p.obj.scale.x *= grow;
        p.obj.scale.y *= grow;
        const frac = THREE.MathUtils.clamp(p.life / p.maxLife, 0, 1);
        const nextBucket = Math.min(
          OPACITY_BUCKETS - 1,
          Math.max(0, Math.floor(frac * OPACITY_BUCKETS)),
        );
        if (nextBucket !== p.bucketIdx) {
          p.bucketIdx = nextBucket;
          (p.obj as THREE.Sprite).material = this.smokeMatPools[p.tone][nextBucket];
        }
      } else {
        p.vy -= 18.5 * dt;
        p.obj.position.x += p.vx * dt;
        p.obj.position.y = Math.max(0.08, p.obj.position.y + p.vy * dt);
        p.obj.position.z += p.vz * dt;
        if (p.obj.position.y <= 0.1 && p.vy < 0) {
          p.vy *= -0.38;
          p.vx *= 0.65;
          p.vz *= 0.65;
        }
        p.obj.rotation.x += dt * 9;
        p.obj.rotation.z += dt * 7;
        const frac = THREE.MathUtils.clamp(p.life / p.maxLife, 0.15, 1);
        p.obj.scale.setScalar(frac);
      }
    }
  }

  dispose(): void {
    for (const pool of Object.values(this.smokeMatPools)) {
      for (const mat of pool) {
        mat.dispose();
      }
    }
    this.smokeTexture.dispose();
    this.sparkGeo.dispose();
    this.debrisGeo.dispose();
    this.sparkMat.dispose();
    this.emberMat.dispose();
    this.debrisMat.dispose();
  }
}
