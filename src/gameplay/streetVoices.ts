export type StreetVoiceCategory =
  | 'chat'
  | 'fight'
  | 'crowd'
  | 'honk'
  | 'dodge'
  | 'police';

export interface StreetVoiceLine {
  id: string;
  category: StreetVoiceCategory;
  /** Phonetic Hinglish/Hindi-friendly text rendered cleanly by hi-IN and en-IN speech voices. */
  text: string;
  preferredLang: 'hi-IN' | 'en-IN';
  rate: number;
  pitch: number;
}

export interface VoiceDescriptor {
  lang: string;
  name?: string;
}

export const STREET_VOICE_LINES: Record<StreetVoiceCategory, readonly StreetVoiceLine[]> = {
  chat: [
    { id: 'chat_1', category: 'chat', text: 'Arre bhai, kaise ho?', preferredLang: 'hi-IN', rate: 1.02, pitch: 0.96 },
    { id: 'chat_2', category: 'chat', text: 'Ek cutting chai dena yaar.', preferredLang: 'hi-IN', rate: 1.06, pitch: 1.0 },
    { id: 'chat_3', category: 'chat', text: 'Local train kitne baje hai?', preferredLang: 'hi-IN', rate: 1.05, pitch: 1.04 },
    { id: 'chat_4', category: 'chat', text: 'Aaj traffic bohot tight hai yaar.', preferredLang: 'hi-IN', rate: 0.98, pitch: 0.94 },
    { id: 'chat_5', category: 'chat', text: 'Chalo yaar, Dadar jaldi pahunchna hai.', preferredLang: 'hi-IN', rate: 1.08, pitch: 1.02 },
    { id: 'chat_6', category: 'chat', text: 'Bhai, yeh raasta station jaata hai kya?', preferredLang: 'hi-IN', rate: 1.0, pitch: 1.05 },
  ],
  fight: [
    { id: 'fight_1', category: 'fight', text: 'Arre oh! Dekh ke nahi chalta kya?', preferredLang: 'hi-IN', rate: 1.2, pitch: 0.88 },
    { id: 'fight_2', category: 'fight', text: 'Hath mat laga! Door reh!', preferredLang: 'hi-IN', rate: 1.24, pitch: 0.84 },
    { id: 'fight_3', category: 'fight', text: 'Kya bol raha hai? Seedha baat kar!', preferredLang: 'hi-IN', rate: 1.18, pitch: 0.86 },
    { id: 'fight_4', category: 'fight', text: 'Tujhe dikhta nahi kya? Side ho ja!', preferredLang: 'hi-IN', rate: 1.22, pitch: 0.92 },
    { id: 'fight_5', category: 'fight', text: 'Police bulaoon kya abhi?', preferredLang: 'hi-IN', rate: 1.16, pitch: 0.9 },
    { id: 'fight_6', category: 'fight', text: 'Arre ruk, tujhe abhi batata hoon!', preferredLang: 'hi-IN', rate: 1.26, pitch: 0.82 },
  ],
  crowd: [
    { id: 'crowd_1', category: 'crowd', text: 'Arre yaar, jhagda mat karo!', preferredLang: 'hi-IN', rate: 1.12, pitch: 1.08 },
    { id: 'crowd_2', category: 'crowd', text: 'Koi roko bhai inko!', preferredLang: 'hi-IN', rate: 1.14, pitch: 1.12 },
    { id: 'crowd_3', category: 'crowd', text: 'Bas karo yaar, raasta khali karo!', preferredLang: 'hi-IN', rate: 1.1, pitch: 1.04 },
    { id: 'crowd_4', category: 'crowd', text: 'Shaant ho jao dono bhai!', preferredLang: 'hi-IN', rate: 1.06, pitch: 0.98 },
  ],
  honk: [
    { id: 'honk_1', category: 'honk', text: 'Arre horn mat baja yaar!', preferredLang: 'hi-IN', rate: 1.18, pitch: 1.06 },
    { id: 'honk_2', category: 'honk', text: 'Ruk ruk, side ho raha hoon!', preferredLang: 'hi-IN', rate: 1.2, pitch: 1.02 },
    { id: 'honk_3', category: 'honk', text: 'Aaram se chala bhai!', preferredLang: 'hi-IN', rate: 1.16, pitch: 0.95 },
    { id: 'honk_4', category: 'honk', text: 'Chalo chalo, side de diya!', preferredLang: 'hi-IN', rate: 1.15, pitch: 1.04 },
    { id: 'honk_5', category: 'honk', text: 'Haan haan, nikal jao bhai!', preferredLang: 'hi-IN', rate: 1.12, pitch: 0.98 },
    { id: 'honk_6', category: 'honk', text: 'Arre dekh ke, footpath pe hoon!', preferredLang: 'hi-IN', rate: 1.18, pitch: 1.08 },
    { id: 'honk_7', category: 'honk', text: 'Horn kam baja yaar, jagah hai!', preferredLang: 'hi-IN', rate: 1.14, pitch: 0.92 },
    { id: 'honk_8', category: 'honk', text: 'Side ho gaya, aage badho!', preferredLang: 'hi-IN', rate: 1.12, pitch: 1.0 },
  ],
  dodge: [
    { id: 'dodge_1', category: 'dodge', text: 'Arre bach gaya!', preferredLang: 'hi-IN', rate: 1.28, pitch: 1.14 },
    { id: 'dodge_2', category: 'dodge', text: 'Dekh ke chala na bhai!', preferredLang: 'hi-IN', rate: 1.24, pitch: 1.0 },
    { id: 'dodge_3', category: 'dodge', text: 'Kya kar raha hai yaar!', preferredLang: 'hi-IN', rate: 1.22, pitch: 1.08 },
  ],
  police: [
    { id: 'police_1', category: 'police', text: 'Ruko! Gaadi side mein lagao!', preferredLang: 'hi-IN', rate: 1.14, pitch: 0.85 },
    { id: 'police_2', category: 'police', text: 'Aage badho, traffic jam mat karo!', preferredLang: 'hi-IN', rate: 1.12, pitch: 0.88 },
    { id: 'police_3', category: 'police', text: 'Chalo chalo, line mein raho!', preferredLang: 'hi-IN', rate: 1.1, pitch: 0.9 },
  ],
};

const CATEGORY_COOLDOWN_MS: Record<StreetVoiceCategory, number> = {
  chat: 9500,
  fight: 4800,
  crowd: 7500,
  honk: 1800,
  dodge: 2400,
  police: 6500,
};

const GLOBAL_MIN_GAP_MS = 2300;

/**
 * Picks a Mumbai street voice line deterministically from seed01 while avoiding immediate repeats.
 */
export function pickStreetVoiceLine(
  category: StreetVoiceCategory,
  seed01: number,
  lastLineId?: string | null,
): StreetVoiceLine {
  const pool = STREET_VOICE_LINES[category];
  if (pool.length === 1) return pool[0];
  const clamped = Math.max(0, Math.min(0.99999, seed01));
  let idx = Math.floor(clamped * pool.length);
  if (lastLineId && pool[idx].id === lastLineId) {
    idx = (idx + 1) % pool.length;
  }
  return pool[idx];
}

/**
 * Selects the best available browser speech synthesis voice for Mumbai Hinglish / Hindi dialogue.
 */
export function selectPreferredIndianVoice<T extends VoiceDescriptor>(voices: readonly T[]): T | null {
  if (!voices.length) return null;
  const norm = (s: string) => s.toLowerCase();
  return (
    voices.find((v) => norm(v.lang) === 'hi-in') ??
    voices.find((v) => norm(v.lang).startsWith('hi')) ??
    voices.find((v) => norm(v.lang) === 'en-in') ??
    voices.find((v) => norm(v.lang).startsWith('en-')) ??
    voices[0] ??
    null
  );
}

/**
 * Computes smooth spatial volume attenuation for a nearby pedestrian voice bark.
 */
export function computeVoiceVolume(distanceM: number, maxDistanceM = 34): number {
  if (distanceM >= maxDistanceM || maxDistanceM <= 0) return 0;
  const t = Math.max(0, Math.min(1, 1 - distanceM / maxDistanceM));
  // Gentle quadratic rolloff so voices feel noticeably close without harsh cutoff
  return Math.max(0.08, Math.min(0.92, t * t * 0.85 + 0.07));
}

/**
 * Enforces anti-spam cooldowns so pedestrians sound lively and natural rather than overlapping.
 */
export function canSpeakCategory(
  category: StreetVoiceCategory,
  nowMs: number,
  lastGlobalSpokenMs: number,
  lastCategorySpokenMs: number,
): boolean {
  if (nowMs - lastGlobalSpokenMs < GLOBAL_MIN_GAP_MS) {
    // Urgent player-triggered honks/dodges can cut through slightly sooner
    if (category !== 'honk' && category !== 'dodge') return false;
    if (nowMs - lastGlobalSpokenMs < 1100) return false;
  }
  return nowMs - lastCategorySpokenMs >= CATEGORY_COOLDOWN_MS[category];
}

/**
 * Computes gentle ambient crowd murmur gain from the number of pedestrians standing nearby.
 */
export function computeCrowdMurmurGain(nearbyPedCount: number): number {
  if (nearbyPedCount <= 1) return 0;
  return Math.min(0.055, (nearbyPedCount - 1) * 0.0055);
}
