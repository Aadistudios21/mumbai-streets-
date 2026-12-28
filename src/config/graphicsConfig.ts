export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';
export type TimeOfDayPreset = 'day' | 'sunset' | 'night';

export interface GraphicsPreset {
  pixelRatioMax: number;
  shadowMapSize: number;
  shadowsEnabled: boolean;
  shadowFrustumHalf: number;
  shadowRadius: number;
  postProcessing: boolean;
  bloomStrength: number;
  fogNear: number;
  fogFar: number;
  tileStreamRadius: number; // 1 = 3x3 (~7km), 2 = 5x5 (~11.5km)
  maxTrafficVehicles: number;
  maxPedestrians: number;
}

export const GRAPHICS_PRESETS: Record<GraphicsQuality, GraphicsPreset> = {
  low: {
    pixelRatioMax: 1,
    shadowMapSize: 512,
    shadowsEnabled: false,
    shadowFrustumHalf: 96,
    shadowRadius: 3.0,
    postProcessing: false,
    bloomStrength: 0,
    fogNear: 640,
    fogFar: 2000,
    tileStreamRadius: 1,
    maxTrafficVehicles: 10,
    maxPedestrians: 16,
  },
  medium: {
    pixelRatioMax: 1.0,
    shadowMapSize: 1024,
    shadowsEnabled: true,
    shadowFrustumHalf: 82,
    shadowRadius: 3.4,
    postProcessing: false,
    bloomStrength: 0,
    fogNear: 900,
    fogFar: 2800,
    tileStreamRadius: 1,
    maxTrafficVehicles: 14,
    maxPedestrians: 24,
  },
  high: {
    pixelRatioMax: 1.35,
    shadowMapSize: 1024,
    shadowsEnabled: true,
    shadowFrustumHalf: 80,
    shadowRadius: 4.2,
    postProcessing: true,
    bloomStrength: 0.2,
    fogNear: 1200,
    fogFar: 3600,
    tileStreamRadius: 1,
    maxTrafficVehicles: 20,
    maxPedestrians: 34,
  },
  ultra: {
    pixelRatioMax: 1.75,
    shadowMapSize: 2048,
    shadowsEnabled: true,
    shadowFrustumHalf: 74,
    shadowRadius: 4.8,
    postProcessing: true,
    bloomStrength: 0.26,
    fogNear: 1500,
    fogFar: 4600,
    tileStreamRadius: 2,
    maxTrafficVehicles: 30,
    maxPedestrians: 50,
  },
};

export interface SkyLightingTheme {
  skyTop: number;
  skyHorizon: number;
  fogColor: number;
  sunLight: number;
  sunIntensity: number;
  sunElevationDeg: number;
  sunAzimuthDeg: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  windowEmissiveIntensity: number;
  exposure: number;
  envIntensity: number;
  bloomScale: number;
}

export const TIME_THEMES: Record<TimeOfDayPreset, SkyLightingTheme> = {
  day: {
    skyTop: 0x5c90cc,
    skyHorizon: 0xdce4ed,
    fogColor: 0xd3dce6,
    sunLight: 0xfff5e4,
    sunIntensity: 2.45,
    sunElevationDeg: 38,
    sunAzimuthDeg: 235,
    hemiSky: 0xc2d5ea,
    hemiGround: 0x6c7078,
    hemiIntensity: 0.86,
    windowEmissiveIntensity: 0.03,
    exposure: 1.0,
    envIntensity: 1.18,
    bloomScale: 0.52,
  },
  sunset: {
    skyTop: 0x262147,
    skyHorizon: 0xea985d,
    fogColor: 0xc48a72,
    sunLight: 0xffb16b,
    sunIntensity: 2.55,
    sunElevationDeg: 8.5,
    sunAzimuthDeg: 256, // Sun setting low over the Arabian Sea West of Marine Drive!
    hemiSky: 0xd49eb2,
    hemiGround: 0x2a1f28,
    hemiIntensity: 0.72,
    windowEmissiveIntensity: 0.94,
    exposure: 1.04,
    envIntensity: 1.05,
    bloomScale: 0.92,
  },
  night: {
    skyTop: 0x050b1a,
    skyHorizon: 0x162447,
    fogColor: 0x0e1629,
    sunLight: 0x9ec5fe,
    sunIntensity: 0.62,
    sunElevationDeg: 38,
    sunAzimuthDeg: 140,
    hemiSky: 0x203a7a,
    hemiGround: 0x0f172a,
    hemiIntensity: 0.52,
    windowEmissiveIntensity: 1.28,
    exposure: 1.18,
    envIntensity: 0.58,
    bloomScale: 1.18,
  },
};

export const SCENE_COLORS = {
  skyTop: TIME_THEMES.day.skyTop,
  skyHorizon: TIME_THEMES.day.skyHorizon,
  fogColor: TIME_THEMES.day.fogColor,
  groundBase: 0xa2a09c,
  sidewalkPad: 0xb8b6b2,
  waterOcean: 0x205b72,
  waterPool: 0x2b849e,
  parkGreen: 0x4b6e3f,
  landusePitch: 0x527545,
  sunLight: TIME_THEMES.day.sunLight,
  hemiSky: TIME_THEMES.day.hemiSky,
  hemiGround: TIME_THEMES.day.hemiGround,
  roadCenterline: 0xedf0f4,
} as const;

export const BUILDING_ARCH_PALETTE = {
  heritageStone: 0xbcbab5,
  modernGlass: 0xaab0b6,
  commercialConcrete: 0xc2c6ca,
  warmPlaster: 0xc9c6c0,
  tallLandmark: 0xa5abb2,
  roofTrim: 0x3b4046,
} as const;
