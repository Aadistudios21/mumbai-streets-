import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import {
  GRAPHICS_PRESETS,
  SCENE_COLORS,
  TIME_THEMES,
  type GraphicsQuality,
  type TimeOfDayPreset,
} from '../config/graphicsConfig';

export function detectSoftwareWebGL(): boolean {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

/** Detects typical integrated/low-power laptop or mobile GPUs using an existing WebGL context. */
export function isLowPowerWebGLRenderer(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param));
  return /Intel\(R\) (HD|UHD|Iris)|Intel.*Graphics|Radeon\(TM\) Graphics|Radeon.*Vega|Adreno|Mali|PowerVR|Mesa|SwiftShader|llvmpipe|softpipe/i.test(
    gpu,
  );
}

/** Subtle linear-HDR cinematic grade inspired by natural daytime & Mumbai dusk photography. */
const CinematicGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uContrast: { value: 1.055 },
    uSaturation: { value: 1.04 },
    uVignette: { value: 0.14 },
    uShadowTint: { value: new THREE.Color(0.975, 0.99, 1.02) },
    uHighlightTint: { value: new THREE.Color(1.015, 1.005, 0.985) },
    uWetHaze: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uContrast;
    uniform float uSaturation;
    uniform float uVignette;
    uniform vec3 uShadowTint;
    uniform vec3 uHighlightTint;
    uniform float uWetHaze;
    varying vec2 vUv;

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = max(texel.rgb, vec3(0.0));

      // Gentle filmic pivot contrast around 18% middle grey (preserves linear HDR peaks)
      const float pivot = 0.18;
      col = pivot * pow(max(col / pivot, vec3(0.0001)), vec3(uContrast));

      // Natural luminance-weighted cool-shadow / warm-highlight balance (restrained, no heavy teal/orange)
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float hiMask = smoothstep(0.18, 0.85, lum);
      vec3 tint = mix(uShadowTint, uHighlightTint, hiMask);
      col *= mix(vec3(1.0), tint, 0.55);

      // Subtle saturation calibration damped slightly in monsoon/haze
      float sat = mix(uSaturation, uSaturation * 0.9, uWetHaze);
      col = mix(vec3(lum), col, sat);

      // Soft cinematic lens vignette
      vec2 dc = vUv - 0.5;
      float vig = 1.0 - dot(dc, dc) * uVignette * 1.45;
      col *= clamp(vig, 0.78, 1.0);

      gl_FragColor = vec4(max(col, vec3(0.0)), texel.a);
    }
  `,
};

function bakeEnvironmentMap(
  renderer: THREE.WebGLRenderer,
  preset: TimeOfDayPreset,
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envScene = new THREE.Scene();
  const envSkyGeo = new THREE.SphereGeometry(60, 32, 20);

  const cfg =
    preset === 'sunset'
      ? {
          zenith: new THREE.Color(0.14, 0.11, 0.28),
          horizon: new THREE.Color(0.95, 0.52, 0.28),
          ocean: new THREE.Color(0.22, 0.18, 0.26),
          road: new THREE.Color(0.08, 0.07, 0.09),
          sunDir: new THREE.Vector3(-0.96, 0.16, -0.24).normalize(),
          sunCol: new THREE.Color(3.6, 2.05, 1.05),
          fillCol: new THREE.Color(0.45, 0.34, 0.56),
          cloudCol: new THREE.Color(1.08, 0.62, 0.38),
          cityCol: new THREE.Color(0.16, 0.12, 0.18),
        }
      : preset === 'night'
        ? {
            zenith: new THREE.Color(0.015, 0.032, 0.088),
            horizon: new THREE.Color(0.09, 0.14, 0.28),
            ocean: new THREE.Color(0.04, 0.07, 0.14),
            road: new THREE.Color(0.03, 0.035, 0.05),
            sunDir: new THREE.Vector3(0.5, 0.62, -0.6).normalize(),
            sunCol: new THREE.Color(0.85, 1.08, 1.48),
            fillCol: new THREE.Color(0.55, 0.38, 0.22),
            cloudCol: new THREE.Color(0.16, 0.21, 0.34),
            cityCol: new THREE.Color(0.26, 0.20, 0.14),
          }
        : {
            zenith: new THREE.Color(0.15, 0.40, 0.84),
            horizon: new THREE.Color(0.90, 0.94, 0.99),
            ocean: new THREE.Color(0.12, 0.29, 0.42),
            road: new THREE.Color(0.10, 0.11, 0.14),
            sunDir: new THREE.Vector3(-0.52, 0.60, -0.58).normalize(),
            sunCol: new THREE.Color(2.35, 2.12, 1.78),
            fillCol: new THREE.Color(0.62, 0.78, 1.04),
            cloudCol: new THREE.Color(1.18, 1.20, 1.26),
            cityCol: new THREE.Color(0.18, 0.20, 0.25),
          };

  const envSkyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uZenith: { value: cfg.zenith },
      uHorizon: { value: cfg.horizon },
      uOcean: { value: cfg.ocean },
      uRoad: { value: cfg.road },
      uSunDir: { value: cfg.sunDir },
      uSunCol: { value: cfg.sunCol },
      uFillCol: { value: cfg.fillCol },
      uCloudCol: { value: cfg.cloudCol },
      uCityCol: { value: cfg.cityCol },
      uIsNight: { value: preset === 'night' ? 1.0 : 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uOcean;
      uniform vec3 uRoad;
      uniform vec3 uSunDir;
      uniform vec3 uSunCol;
      uniform vec3 uFillCol;
      uniform vec3 uCloudCol;
      uniform vec3 uCityCol;
      uniform float uIsNight;
      void main() {
        vec3 d = normalize(vDir);
        float u = clamp(d.y, 0.0, 1.0);
        float l = clamp(-d.y, 0.0, 1.0);
        vec3 col = d.y >= 0.0
          ? mix(uHorizon, uZenith, pow(u, 0.48))
          : mix(mix(uHorizon * 0.38, uRoad, 0.55), uRoad, smoothstep(0.0, 0.36, l));
        float westMask = smoothstep(-0.2, 0.6, -d.x);
        if (d.y < 0.02 && d.y > -0.25) {
          col = mix(col, uOcean, westMask * smoothstep(-0.25, -0.02, d.y) * 0.58);
        }
        float cl = smoothstep(0.10, 0.62, sin(d.x * 5.8 + d.z * 4.2) * cos(d.z * 5.2 - d.x * 3.1) * 0.5 + 0.5);
        if (d.y > 0.06) col = mix(col, uCloudCol, cl * smoothstep(0.06, 0.32, d.y) * 0.58);
        float strip = exp(-pow((d.y - 0.52) * 5.5, 2.0)) * smoothstep(-0.2, 0.9, sin(d.x * 2.2 + d.z * 1.4));
        col += uCloudCol * 0.42 * strip;
        float sunDot = max(dot(d, uSunDir), 0.0);
        col += uSunCol * (pow(sunDot, 36.0) + pow(sunDot, 180.0) * 1.55);
        vec3 fillDir = normalize(vec3(0.65, 0.45, 0.58));
        col += uFillCol * pow(max(dot(d, fillDir), 0.0), 18.0);
        float cityBand = smoothstep(-0.01, 0.015, d.y) * (1.0 - smoothstep(0.06, 0.14, d.y));
        float blocks = step(0.34, fract(atan(d.z, d.x) * 7.2)) * (0.65 + 0.35 * sin(atan(d.z, d.x) * 19.0));
        col = mix(col, uCityCol, cityBand * blocks * 0.72);
        // Subtle warm sodium streetlamp bokeh specks for night automotive & wet-road reflections
        if (uIsNight > 0.5) {
          float ang = atan(d.z, d.x);
          float lampBand = exp(-pow((d.y - 0.01) * 32.0, 2.0));
          float lampSpecks = pow(max(0.0, sin(ang * 28.0) * cos(ang * 13.0)), 6.0);
          col += vec3(1.9, 1.25, 0.52) * lampBand * lampSpecks * 1.1;
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(envSkyGeo, envSkyMat));
  const tex = pmrem.fromScene(envScene, 0.014).texture;
  envSkyGeo.dispose();
  envSkyMat.dispose();
  pmrem.dispose();
  return tex;
}

export class SceneRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly isSoftwareGl: boolean;
  readonly isLowPowerGpu: boolean;
  readonly sunLight: THREE.DirectionalLight;
  readonly rimLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly groundMesh: THREE.Mesh;

  private readonly envMaps: Partial<Record<TimeOfDayPreset, THREE.Texture>> = {};
  private readonly skyDome: THREE.Mesh;
  private readonly skyMat: THREE.ShaderMaterial;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private fxaaPass: ShaderPass | null = null;
  private composerEnabled = false;
  private postProcessingOverride: boolean | null = null;
  private dynamicPixelRatioScale = 1.0;

  private quality: GraphicsQuality = 'medium';
  private timeOfDay: TimeOfDayPreset = 'day';
  private weatherFogScale = 1.0;
  private weatherExposureScale = 1.0;
  private sunOffset = new THREE.Vector3(260, 420, 200);
  private shadowFrameCounter = 0;
  private lastShadowFocusX = Infinity;
  private lastShadowFocusZ = Infinity;

  constructor(container: HTMLElement, onContextLost?: () => void) {
    this.isSoftwareGl = detectSoftwareWebGL();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.isLowPowerGpu = this.isSoftwareGl || isLowPowerWebGLRenderer(this.renderer.getContext());

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.75));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = !this.isSoftwareGl;

    if (onContextLost) {
      this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        onContextLost();
      });
    }

    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(SCENE_COLORS.fogColor);
    this.scene.fog = new THREE.Fog(SCENE_COLORS.fogColor, 1350, 4400);

    // Lazy per-time-of-day procedural HDRI-like PMREM reflections (only bake 'day' on boot)
    this.envMaps.day = bakeEnvironmentMap(this.renderer, 'day');
    this.scene.environment = this.envMaps.day;
    this.scene.environmentIntensity = TIME_THEMES.day.envIntensity;

    this.camera = new THREE.PerspectiveCamera(50, width / height, 0.75, 9000);
    this.camera.position.set(0, 14, 24);

    // Procedural Sky Gradient + Layered FBM Cumulus Clouds + Volumetric Horizon Mie Haze
    const skyGeo = new THREE.SphereGeometry(7200, 32, 20);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(SCENE_COLORS.skyTop) },
        horizonColor: { value: new THREE.Color(SCENE_COLORS.skyHorizon) },
        sunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3).normalize() },
        sunColor: { value: new THREE.Color(SCENE_COLORS.sunLight) },
        hazeDensity: { value: 0.2 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vWorldDir;
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 sunDir;
        uniform vec3 sunColor;
        uniform float hazeDensity;
        float hash2(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
            mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.52;
          for (int i = 0; i < 4; i++) {
            v += a * vnoise(p);
            p = p * 2.06 + vec2(13.7, 7.3);
            a *= 0.48;
          }
          return v;
        }
        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          float sunSide = pow(max(dot(normalize(vec3(dir.x, 0.0, dir.z) + 1e-5), normalize(vec3(sunDir.x, 0.0, sunDir.z) + 1e-5)), 0.0), 1.6);
          float isDusk = clamp(1.0 - sunDir.y * 2.3, 0.0, 1.0);
          float isNight = smoothstep(0.0, 0.12, -sunDir.y) + (1.0 - clamp(dot(topColor, vec3(0.333)) * 18.0, 0.0, 1.0));
          isDusk *= (1.0 - clamp(isNight, 0.0, 1.0));
          vec3 midBand = mix(mix(horizonColor, topColor, 0.42), vec3(0.56, 0.28, 0.38), isDusk * 0.62);
          vec3 col = mix(horizonColor, midBand, smoothstep(0.0, 0.24, h));
          col = mix(col, topColor, smoothstep(0.18, 0.72, h));
          // Silver-lined billowing cumulus clouds
          vec2 uv = dir.xz / (h + 0.19) * 1.45;
          float n = fbm(uv + vec2(3.1, -1.7));
          float nDetail = fbm(uv * 2.4 - vec2(1.2, 4.3));
          float cloudDensity = smoothstep(0.47, 0.78, n * 0.76 + nDetail * 0.24);
          float cloudBand = smoothstep(0.03, 0.20, h) * (1.0 - smoothstep(0.72, 0.96, h));
          float cloudShade = smoothstep(0.36, 0.76, nDetail);
          float silverLining = pow(max(dot(dir, normalize(sunDir)), 0.0), 4.0) * (1.0 - cloudDensity * 0.5);
          vec3 dayCloud = mix(vec3(0.70, 0.76, 0.85), vec3(1.0, 1.0, 1.02), cloudShade * 0.78 + 0.22) + sunColor * silverLining * 0.18;
          vec3 duskCloud = mix(vec3(0.13, 0.11, 0.21), vec3(0.88, 0.43, 0.25), clamp(0.30 + sunSide * 0.68 - h * 0.55, 0.0, 1.0)) + sunColor * silverLining * 0.28;
          vec3 nightCloud = mix(vec3(0.03, 0.05, 0.10), vec3(0.10, 0.15, 0.26), cloudShade);
          vec3 cloudCol = mix(mix(dayCloud, duskCloud, isDusk * 0.92), nightCloud, clamp(isNight, 0.0, 1.0));
          col = mix(col, cloudCol, cloudDensity * cloudBand * mix(0.78, 0.56, isDusk));
          // Volumetric Mie forward-scattering horizon haze driven by weather preset
          float mieBand = exp(-h * mix(8.8, 5.2, clamp(hazeDensity, 0.0, 1.0))) * (hazeDensity + sunSide * 0.16);
          col = mix(col, mix(horizonColor, sunColor, 0.16 + sunSide * 0.28), clamp(mieBand, 0.0, 0.62));
          float sunDot = max(dot(dir, normalize(sunDir)), 0.0);
          float halo = pow(sunDot, 16.0) * mix(0.24, 0.44, isDusk) + pow(sunDot, 220.0) * 1.15;
          col += sunColor * halo * (1.0 - clamp(isNight, 0.0, 0.75));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.skyDome = new THREE.Mesh(skyGeo, this.skyMat);
    this.skyDome.frustumCulled = false;
    this.scene.add(this.skyDome);

    this.hemiLight = new THREE.HemisphereLight(
      SCENE_COLORS.hemiSky,
      SCENE_COLORS.hemiGround,
      0.86,
    );
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(SCENE_COLORS.sunLight, 2.45);
    this.sunLight.castShadow = !this.isSoftwareGl;
    const maxTex = this.renderer.capabilities.maxTextureSize || 2048;
    const shadowSize = !this.isSoftwareGl && maxTex >= 2048 ? 2048 : 1024;
    this.sunLight.shadow.mapSize.set(shadowSize, shadowSize);
    const initPreset = GRAPHICS_PRESETS[this.quality];
    this.sunLight.shadow.camera.near = 50;
    this.sunLight.shadow.camera.far = 1050;
    const d = initPreset.shadowFrustumHalf;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.updateProjectionMatrix();
    this.sunLight.shadow.bias = -0.00022;
    this.sunLight.shadow.normalBias = 0.042;
    this.sunLight.shadow.radius = initPreset.shadowRadius;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Opposite architectural fill/rim light (updated dynamically inside setTimeOfDay!)
    this.rimLight = new THREE.DirectionalLight(0xa5d8ff, 0.36);
    this.rimLight.castShadow = false;
    this.scene.add(this.rimLight);
    this.scene.add(this.rimLight.target);

    // Wide Mumbai urban weathered interlocking concrete brick pavers + bump map
    const groundSize = 16000;
    const groundRepeat = 2400;
    const groundGeo = new THREE.PlaneGeometry(groundSize, groundSize, 16, 16);
    groundGeo.rotateX(-Math.PI / 2);
    const groundCanvas = document.createElement('canvas');
    groundCanvas.width = 512;
    groundCanvas.height = 512;
    const gCtx = groundCanvas.getContext('2d');
    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = 512;
    bumpCanvas.height = 512;
    const bCtx = bumpCanvas.getContext('2d');
    if (gCtx && bCtx) {
      gCtx.fillStyle = '#626468';
      gCtx.fillRect(0, 0, 512, 512);
      bCtx.fillStyle = '#383838';
      bCtx.fillRect(0, 0, 512, 512);

      const brickW = 64;
      const brickH = 32;
      const gap = 2;
      const rows = 512 / brickH;
      const cols = 512 / brickW;
      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (brickW / 2);
        for (let c = -1; c <= cols; c++) {
          const px = c * brickW + offset;
          const py = r * brickH;
          const hash = Math.abs(Math.sin((r * 13.7 + c * 47.3) * 1.91));
          const base = 148 + Math.round((hash - 0.5) * 26);
          const warm = Math.round(((r + c) % 3 === 0 ? 5 : -1) + (hash - 0.5) * 6);
          gCtx.fillStyle = `rgb(${base + warm}, ${base + Math.round(warm * 0.6)}, ${base - 2})`;
          gCtx.fillRect(px + gap, py + gap, brickW - gap * 2, brickH - gap * 2);
          const bh = 205 + Math.round((hash - 0.5) * 24);
          bCtx.fillStyle = `rgb(${bh},${bh},${bh})`;
          bCtx.fillRect(px + gap + 1, py + gap + 1, brickW - gap * 2 - 2, brickH - gap * 2 - 2);
          gCtx.strokeStyle = 'rgba(245, 244, 240, 0.24)';
          gCtx.lineWidth = 1.2;
          gCtx.beginPath();
          gCtx.moveTo(px + gap, py + brickH - gap);
          gCtx.lineTo(px + gap, py + gap);
          gCtx.lineTo(px + brickW - gap, py + gap);
          gCtx.stroke();
        }
      }
      for (let i = 0; i < 28; i++) {
        const px = (i * 97) % 512;
        const py = (i * 173) % 512;
        const rad = 30 + (i % 48);
        const grad = gCtx.createRadialGradient(px, py, 4, px, py, rad);
        grad.addColorStop(0, i % 2 === 0 ? 'rgba(54, 52, 48, 0.14)' : 'rgba(196, 192, 184, 0.09)');
        grad.addColorStop(1, 'rgba(54, 52, 48, 0)');
        gCtx.fillStyle = grad;
        gCtx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
      }
      for (let i = 0; i < 5500; i++) {
        const gx = (i * 157 + (i % 13) * 19) % 512;
        const gy = (i * 223 + (i % 17) * 11) % 512;
        gCtx.fillStyle = i % 3 === 0 ? 'rgba(245,244,240,0.06)' : 'rgba(42,40,38,0.08)';
        gCtx.fillRect(gx, gy, 2, 2);
      }
    }
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const groundTex = new THREE.CanvasTexture(groundCanvas);
    groundTex.colorSpace = THREE.SRGBColorSpace;
    groundTex.wrapS = THREE.RepeatWrapping;
    groundTex.wrapT = THREE.RepeatWrapping;
    groundTex.repeat.set(groundRepeat, groundRepeat);
    groundTex.anisotropy = maxAniso;

    const groundBumpTex = new THREE.CanvasTexture(bumpCanvas);
    groundBumpTex.wrapS = THREE.RepeatWrapping;
    groundBumpTex.wrapT = THREE.RepeatWrapping;
    groundBumpTex.repeat.set(groundRepeat, groundRepeat);
    groundBumpTex.anisotropy = maxAniso;

    const groundMat = new THREE.MeshStandardMaterial({
      color: 0xc2c0ba,
      map: groundTex,
      bumpMap: groundBumpTex,
      bumpScale: 0.065,
      roughness: 0.9,
      metalness: 0.02,
      envMapIntensity: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 2,
    });
    this.groundMesh = new THREE.Mesh(groundGeo, groundMat);
    this.groundMesh.position.y = -0.22;
    this.groundMesh.receiveShadow = true;
    this.groundMesh.name = 'mumbai-base-datum';
    this.scene.add(this.groundMesh);

    this.initPostProcessing(width, height);
    this.setTimeOfDay('day');
  }

  private initPostProcessing(width: number, height: number): void {
    if (this.isSoftwareGl) return;
    try {
      const renderTarget = new THREE.WebGLRenderTarget(width, height, {
        type: THREE.HalfFloatType,
        samples: 0,
      });
      const composer = new EffectComposer(this.renderer, renderTarget);
      const pr = this.getEffectivePixelRatio();
      composer.setPixelRatio(pr);
      composer.setSize(width, height);

      composer.addPass(new RenderPass(this.scene, this.camera));

      // Quarter-resolution subtle HDR bloom (4x cheaper than half-res with smooth soft glow)
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(width * 0.25)), Math.max(1, Math.floor(height * 0.25))),
        GRAPHICS_PRESETS[this.quality].bloomStrength * TIME_THEMES[this.timeOfDay].bloomScale,
        0.45,
        0.9,
      );
      composer.addPass(bloomPass);

      const gradePass = new ShaderPass(CinematicGradeShader);
      composer.addPass(gradePass);

      composer.addPass(new OutputPass());

      const fxaaPass = new ShaderPass(FXAAShader);
      fxaaPass.material.uniforms.resolution.value.set(1 / (width * pr), 1 / (height * pr));
      composer.addPass(fxaaPass);

      this.composer = composer;
      this.bloomPass = bloomPass;
      this.gradePass = gradePass;
      this.fxaaPass = fxaaPass;
      this.composerEnabled = this.shouldUseComposer();
    } catch {
      this.composer = null;
      this.bloomPass = null;
      this.gradePass = null;
      this.fxaaPass = null;
      this.composerEnabled = false;
    }
  }

  private updatePostProcessingTheme(): void {
    const theme = TIME_THEMES[this.timeOfDay];
    const preset = GRAPHICS_PRESETS[this.quality];
    if (this.bloomPass) {
      this.bloomPass.strength = preset.bloomStrength * theme.bloomScale;
      this.bloomPass.threshold = this.timeOfDay === 'night' ? 0.78 : this.timeOfDay === 'sunset' ? 0.86 : 0.96;
    }
    if (this.gradePass) {
      if (this.timeOfDay === 'sunset') {
        this.gradePass.uniforms.uContrast.value = 1.07;
        this.gradePass.uniforms.uSaturation.value = 1.06;
        this.gradePass.uniforms.uShadowTint.value.setRGB(0.97, 0.96, 1.02);
        this.gradePass.uniforms.uHighlightTint.value.setRGB(1.03, 0.99, 0.95);
      } else if (this.timeOfDay === 'night') {
        this.gradePass.uniforms.uContrast.value = 1.08;
        this.gradePass.uniforms.uSaturation.value = 1.05;
        this.gradePass.uniforms.uShadowTint.value.setRGB(0.94, 0.97, 1.04);
        this.gradePass.uniforms.uHighlightTint.value.setRGB(1.02, 1.0, 0.97);
      } else {
        this.gradePass.uniforms.uContrast.value = 1.05;
        this.gradePass.uniforms.uSaturation.value = 1.03;
        this.gradePass.uniforms.uShadowTint.value.setRGB(0.975, 0.99, 1.015);
        this.gradePass.uniforms.uHighlightTint.value.setRGB(1.01, 1.004, 0.99);
      }
    }
  }

  setTimeOfDay(preset: TimeOfDayPreset): void {
    this.timeOfDay = preset;
    const theme = TIME_THEMES[preset];

    this.skyMat.uniforms.topColor.value.setHex(theme.skyTop);
    this.skyMat.uniforms.horizonColor.value.setHex(theme.skyHorizon);
    this.skyMat.uniforms.sunColor.value.setHex(theme.sunLight);
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.setHex(theme.fogColor);
    }
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.setHex(theme.fogColor);
    }

    if (!this.envMaps[preset]) {
      this.envMaps[preset] = bakeEnvironmentMap(this.renderer, preset);
    }
    this.scene.environment = this.envMaps[preset] ?? this.envMaps.day ?? null;
    this.scene.environmentIntensity = theme.envIntensity;

    this.sunLight.color.setHex(theme.sunLight);
    this.sunLight.intensity = theme.sunIntensity;
    this.hemiLight.color.setHex(theme.hemiSky);
    this.hemiLight.groundColor.setHex(theme.hemiGround);
    this.hemiLight.intensity = theme.hemiIntensity;
    if (preset === 'night') {
      this.rimLight.color.setHex(0x3b5998);
      this.rimLight.intensity = 0.12;
    } else if (preset === 'sunset') {
      this.rimLight.color.setHex(0xc492b8);
      this.rimLight.intensity = 0.24;
    } else {
      this.rimLight.color.setHex(0xa5d8ff);
      this.rimLight.intensity = 0.36;
    }
    this.renderer.toneMappingExposure = theme.exposure * this.weatherExposureScale;

    const elev = THREE.MathUtils.degToRad(theme.sunElevationDeg);
    const azim = THREE.MathUtils.degToRad(theme.sunAzimuthDeg);
    const dist = 520;
    this.sunOffset.set(
      Math.cos(elev) * Math.sin(azim) * dist,
      Math.sin(elev) * dist,
      Math.cos(elev) * Math.cos(azim) * dist,
    );
    this.skyMat.uniforms.sunDir.value.copy(this.sunOffset).normalize();
    this.updatePostProcessingTheme();
    this.updateShadowSoftness();
    this.renderer.shadowMap.needsUpdate = this.renderer.shadowMap.enabled;
  }

  private updateShadowSoftness(): void {
    const baseRadius = GRAPHICS_PRESETS[this.quality].shadowRadius;
    const timeMult = this.timeOfDay === 'sunset' ? 1.42 : this.timeOfDay === 'night' ? 1.18 : 1.0;
    this.sunLight.shadow.radius = Number((baseRadius * timeMult).toFixed(2));
  }

  setWeatherAtmosphere(fogScale: number, exposureScale: number): void {
    this.weatherFogScale = fogScale;
    this.weatherExposureScale = exposureScale;
    const preset = GRAPHICS_PRESETS[this.quality];
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.near = preset.fogNear * this.weatherFogScale;
      this.scene.fog.far = preset.fogFar * this.weatherFogScale;
    }
    const hazeFactor = THREE.MathUtils.clamp((1.0 - fogScale) * 1.15, 0.0, 0.65);
    this.skyMat.uniforms.hazeDensity.value = 0.2 + hazeFactor * 0.72;
    if (this.gradePass) {
      this.gradePass.uniforms.uWetHaze.value = hazeFactor;
    }
    this.renderer.toneMappingExposure =
      TIME_THEMES[this.timeOfDay].exposure * this.weatherExposureScale;
  }

  getTimeOfDay(): TimeOfDayPreset {
    return this.timeOfDay;
  }

  private getEffectivePixelRatio(): number {
    if (this.isSoftwareGl) return 1;
    const base = Math.min(window.devicePixelRatio, GRAPHICS_PRESETS[this.quality].pixelRatioMax);
    return Math.max(0.75, Number((base * this.dynamicPixelRatioScale).toFixed(2)));
  }

  private shouldUseComposer(): boolean {
    if (this.isSoftwareGl || !this.composer) return false;
    if (this.postProcessingOverride !== null) return this.postProcessingOverride;
    return GRAPHICS_PRESETS[this.quality].postProcessing;
  }

  private applyPixelRatioAndComposerSize(): void {
    const pr = this.getEffectivePixelRatio();
    this.renderer.setPixelRatio(pr);
    this.composerEnabled = this.shouldUseComposer();
    if (this.composer) {
      const size = new THREE.Vector2();
      this.renderer.getSize(size);
      this.composer.setPixelRatio(pr);
      this.composer.setSize(size.x, size.y);
      this.bloomPass?.resolution.set(
        Math.max(1, Math.floor(size.x * 0.25)),
        Math.max(1, Math.floor(size.y * 0.25)),
      );
      this.fxaaPass?.material.uniforms.resolution.value.set(1 / (size.x * pr), 1 / (size.y * pr));
    }
  }

  setDynamicPixelRatioScale(scale: number): void {
    const clamped = THREE.MathUtils.clamp(scale, 0.7, 1.0);
    if (Math.abs(clamped - this.dynamicPixelRatioScale) < 0.01) return;
    this.dynamicPixelRatioScale = clamped;
    this.applyPixelRatioAndComposerSize();
  }

  getDynamicPixelRatioScale(): number {
    return this.dynamicPixelRatioScale;
  }

  setPostProcessingOverride(enabled: boolean | null): void {
    this.postProcessingOverride = enabled;
    this.composerEnabled = this.shouldUseComposer();
  }

  isPostProcessingActive(): boolean {
    return this.composerEnabled;
  }

  setQuality(quality: GraphicsQuality): void {
    this.quality = quality;
    const preset = GRAPHICS_PRESETS[quality];
    const enableShadows = !this.isSoftwareGl && preset.shadowsEnabled;
    this.renderer.shadowMap.enabled = enableShadows;
    this.sunLight.castShadow = enableShadows;
    if (enableShadows) {
      const maxTex = this.renderer.capabilities.maxTextureSize || 2048;
      const targetSize = Math.min(maxTex, preset.shadowMapSize);
      if (this.sunLight.shadow.mapSize.x !== targetSize) {
        this.sunLight.shadow.mapSize.set(targetSize, targetSize);
        if (this.sunLight.shadow.map) {
          this.sunLight.shadow.map.dispose();
          this.sunLight.shadow.map = null;
        }
      }
      const d = preset.shadowFrustumHalf;
      if (this.sunLight.shadow.camera.right !== d) {
        this.sunLight.shadow.camera.left = -d;
        this.sunLight.shadow.camera.right = d;
        this.sunLight.shadow.camera.top = d;
        this.sunLight.shadow.camera.bottom = -d;
        this.sunLight.shadow.camera.updateProjectionMatrix();
      }
      this.updateShadowSoftness();
      this.renderer.shadowMap.needsUpdate = true;
    }
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.near = preset.fogNear * this.weatherFogScale;
      this.scene.fog.far = preset.fogFar * this.weatherFogScale;
    }
    this.applyPixelRatioAndComposerSize();
    this.updatePostProcessingTheme();
  }

  getQuality(): GraphicsQuality {
    return this.quality;
  }

  forceShadowRefresh(): void {
    if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = true;
      this.lastShadowFocusX = Infinity;
    }
  }

  updateLightFocus(targetX: number, targetZ: number): void {
    const snapX = Math.round(targetX * 0.5) * 2;
    const snapZ = Math.round(targetZ * 0.5) * 2;
    this.sunLight.target.position.set(snapX, 0, snapZ);
    this.sunLight.position.set(
      snapX + this.sunOffset.x,
      this.sunOffset.y,
      snapZ + this.sunOffset.z,
    );
    this.rimLight.target.position.set(targetX, 0, targetZ);
    this.rimLight.position.set(
      targetX - this.sunOffset.x * 0.7,
      this.sunOffset.y * 0.55,
      targetZ - this.sunOffset.z * 0.7,
    );
    this.skyDome.position.set(targetX, 0, targetZ);
    const tilePeriod = 16000 / 2400;
    const gx = Math.round(targetX / tilePeriod) * tilePeriod;
    const gz = Math.round(targetZ / tilePeriod) * tilePeriod;
    this.groundMesh.position.set(gx, -0.22, gz);
    if (
      this.renderer.shadowMap.enabled &&
      (Math.abs(snapX - this.lastShadowFocusX) >= 6 || Math.abs(snapZ - this.lastShadowFocusZ) >= 6)
    ) {
      this.lastShadowFocusX = snapX;
      this.lastShadowFocusZ = snapZ;
      this.shadowFrameCounter = 0;
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  resize(width: number, height: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      const pr = this.renderer.getPixelRatio();
      this.composer.setSize(w, h);
      this.bloomPass?.resolution.set(Math.max(1, Math.floor(w * 0.25)), Math.max(1, Math.floor(h * 0.25)));
      this.fxaaPass?.material.uniforms.resolution.value.set(1 / (w * pr), 1 / (h * pr));
    }
  }

  render(): void {
    if (this.renderer.shadowMap.enabled) {
      this.shadowFrameCounter++;
      if (this.shadowFrameCounter >= 24) {
        this.shadowFrameCounter = 0;
        this.renderer.shadowMap.needsUpdate = true;
      }
    }
    if (this.composerEnabled && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose(): void {
    this.envMaps.day?.dispose();
    this.envMaps.sunset?.dispose();
    this.envMaps.night?.dispose();
    this.composer?.dispose();
    this.skyDome.geometry.dispose();
    this.skyMat.dispose();
    this.groundMesh.geometry.dispose();
    const gMat = this.groundMesh.material as THREE.MeshStandardMaterial;
    gMat.map?.dispose();
    gMat.bumpMap?.dispose();
    gMat.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
