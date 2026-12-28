import {
  canSpeakCategory,
  computeCrowdMurmurGain,
  computeVoiceVolume,
  pickStreetVoiceLine,
  selectPreferredIndianVoice,
  type StreetVoiceCategory,
} from '../gameplay/streetVoices';

/**
 * Procedural Web Audio synthesizer for Mumbai Local EMU horn, Express locomotive horn,
 * vehicle horn, engine hum, punch/crowd ambience, and real browser speech synthesis for
 * nearby pedestrian chatter & street reactions. Unlocked gracefully on user interaction.
 */
export class AudioService {
  private ctx: AudioContext | null = null;
  private muted = false;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private crowdNode: AudioBufferSourceNode | null = null;
  private crowdGain: GainNode | null = null;
  private crowdLfo: OscillatorNode | null = null;
  private lastGlobalSpeechMs = 0;
  private readonly lastCategorySpeechMs = new Map<StreetVoiceCategory, number>();
  private readonly lastCategoryLineId = new Map<StreetVoiceCategory, string>();
  private cachedVoice: SpeechSynthesisVoice | null = null;
  private unlocked = false;

  unlock(): void {
    this.unlocked = true;
    this.refreshSpeechVoice();
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ctx = new AudioCtx();
    } catch {
      this.ctx = null;
    }
  }

  private refreshSpeechVoice(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const voices = window.speechSynthesis.getVoices();
      if (voices.length > 0) {
        this.cachedVoice = selectPreferredIndianVoice(voices);
      }
    } catch {
      // Ignore browsers that restrict voice enumeration
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx) {
      if (muted) {
        if (this.engineGain) {
          this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
        }
        if (this.sirenGain) {
          this.sirenGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
        }
        if (this.rainGain) {
          this.rainGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
        }
        if (this.crowdGain) {
          this.crowdGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
        }
        this.cancelSpeech();
      } else {
        if (this.sirenActive) this.setSirenActive(true);
        if (this.rainActive) this.setRainAmbience(true);
      }
    } else if (muted) {
      this.cancelSpeech();
    }
  }

  private cancelSpeech(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore speech cleanup errors
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  playLocalTrainHorn(distanceM = 40): void {
    if (this.muted || !this.ctx || distanceM > 520) return;
    const vol = Math.max(0.01, Math.min(0.16, 0.16 * (1 - distanceM / 520)));
    const now = this.ctx.currentTime;

    for (const freq of [392, 493.88]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(vol * 0.5, now + 0.06);
      gain.gain.setValueAtTime(vol * 0.45, now + 0.38);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.62);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.65);
    }
  }

  playExpressTrainHorn(distanceM = 40): void {
    if (this.muted || !this.ctx || distanceM > 650) return;
    const vol = Math.max(0.01, Math.min(0.2, 0.2 * (1 - distanceM / 650)));
    const now = this.ctx.currentTime;

    for (const freq of [233.08, 293.66, 349.23]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(vol * 0.38, now + 0.08);
      gain.gain.setValueAtTime(vol * 0.34, now + 0.65);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.98);
    }
  }

  playVehicleHorn(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const blasts: Array<[number, number]> = [
      [0, 0.16],
      [0.2, 0.22],
    ];
    for (const [offset, dur] of blasts) {
      const start = now + offset;
      for (const freq of [398, 502]) {
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, start);
        filter.type = 'lowpass';
        filter.frequency.value = 1850;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.065, start + 0.02);
        gain.gain.setValueAtTime(0.055, start + dur - 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        osc.connect(filter).connect(gain).connect(this.ctx.destination);
        osc.start(start);
        osc.stop(start + dur + 0.02);
      }
    }
  }

  updateEngineSound(active: boolean, speedKmh: number): void {
    if (this.muted || !active || !this.ctx) {
      if (this.engineGain && this.ctx) {
        this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      }
      return;
    }

    if (!this.engineOsc || !this.engineGain) {
      this.engineOsc = this.ctx.createOscillator();
      this.engineGain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 260;

      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 54;
      this.engineGain.gain.value = 0;

      this.engineOsc.connect(filter).connect(this.engineGain).connect(this.ctx.destination);
      this.engineOsc.start();
    }

    const absSpeed = Math.abs(speedKmh);
    const freq = 52 + Math.min(110, absSpeed * 1.15);
    const vol = 0.022 + Math.min(0.035, absSpeed * 0.00035);
    this.engineOsc.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.08);
    this.engineGain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.08);
  }

  private sirenOsc: OscillatorNode | null = null;
  private sirenLfo: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private sirenActive = false;

  setSirenActive(active: boolean): void {
    this.sirenActive = active;
    if (active) this.unlock();
    if (!this.ctx) return;

    if (!active || this.muted) {
      if (this.sirenGain) {
        this.sirenGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      }
      return;
    }

    if (!this.sirenOsc || !this.sirenLfo || !this.sirenGain) {
      this.sirenOsc = this.ctx.createOscillator();
      this.sirenLfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      this.sirenGain = this.ctx.createGain();

      this.sirenOsc.type = 'sawtooth';
      this.sirenOsc.frequency.value = 720;

      this.sirenLfo.type = 'sine';
      this.sirenLfo.frequency.value = 1.6;
      lfoGain.gain.value = 180;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1500;

      this.sirenGain.gain.value = 0;
      this.sirenLfo.connect(lfoGain).connect(this.sirenOsc.frequency);
      this.sirenOsc.connect(filter).connect(this.sirenGain).connect(this.ctx.destination);
      this.sirenOsc.start();
      this.sirenLfo.start();
    }

    this.sirenGain.gain.setTargetAtTime(0.045, this.ctx.currentTime, 0.06);
  }

  isSirenActive(): boolean {
    return this.sirenActive;
  }

  playCoinPickup(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [880, 1318.5];
    notes.forEach((freq, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.06);
      gain.gain.setValueAtTime(0.001, now + idx * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.06 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.06 + 0.22);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.24);
    });
  }

  playMissionComplete(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.09;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.11, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  playCrashImpact(intensity = 1.0): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const vol = Math.min(0.28, 0.09 + intensity * 0.12);
    const now = this.ctx.currentTime;

    // Low metallic thump
    const thud = this.ctx.createOscillator();
    const thudGain = this.ctx.createGain();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(140, now);
    thud.frequency.exponentialRampToValueAtTime(36, now + 0.24);
    thudGain.gain.setValueAtTime(vol, now);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    thud.connect(thudGain).connect(this.ctx.destination);
    thud.start(now);
    thud.stop(now + 0.3);

    // Metallic crunch / glass burst via filtered noise
    const bufLen = Math.floor(this.ctx.sampleRate * 0.22);
    const noiseBuf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.32));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = noiseBuf;
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1350;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(vol * 0.85, now);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    noise.connect(band).connect(nGain).connect(this.ctx.destination);
    noise.start(now);
  }

  playCarStealSound(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    // Sharp door latch click + starter crank + engine rev
    const latch = this.ctx.createOscillator();
    const latchGain = this.ctx.createGain();
    latch.type = 'square';
    latch.frequency.setValueAtTime(185, now);
    latch.frequency.exponentialRampToValueAtTime(85, now + 0.08);
    latchGain.gain.setValueAtTime(0.09, now);
    latchGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    latch.connect(latchGain).connect(this.ctx.destination);
    latch.start(now);
    latch.stop(now + 0.1);

    const rev = this.ctx.createOscillator();
    const revGain = this.ctx.createGain();
    rev.type = 'sawtooth';
    rev.frequency.setValueAtTime(62, now + 0.1);
    rev.frequency.exponentialRampToValueAtTime(165, now + 0.35);
    rev.frequency.exponentialRampToValueAtTime(82, now + 0.65);
    revGain.gain.setValueAtTime(0.001, now + 0.1);
    revGain.gain.exponentialRampToValueAtTime(0.08, now + 0.24);
    revGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.68);
    rev.connect(revGain).connect(this.ctx.destination);
    rev.start(now + 0.1);
    rev.stop(now + 0.7);
  }

  playPoliceWhistle(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const trill = this.ctx.createOscillator();
    const trillGain = this.ctx.createGain();
    const outGain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(2850, now);
    trill.type = 'sine';
    trill.frequency.setValueAtTime(34, now);
    trillGain.gain.value = 180;

    outGain.gain.setValueAtTime(0.0001, now);
    outGain.gain.exponentialRampToValueAtTime(0.055, now + 0.04);
    outGain.gain.setValueAtTime(0.05, now + 0.26);
    outGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

    trill.connect(trillGain).connect(osc.frequency);
    osc.connect(outGain).connect(this.ctx.destination);
    osc.start(now);
    trill.start(now);
    osc.stop(now + 0.44);
    trill.stop(now + 0.44);
  }

  private rainNode: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;
  private rainActive = false;

  setRainAmbience(active: boolean): void {
    this.rainActive = active;
    if (active && !this.muted) this.unlock();
    if (!this.ctx) return;

    if (!active || this.muted) {
      if (this.rainGain) {
        this.rainGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
      }
      return;
    }

    if (!this.rainNode || !this.rainGain) {
      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1850;
      filter.Q.value = 0.55;

      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.ctx.destination);
      src.start();
      this.rainNode = src;
      this.rainGain = gain;
    }
    this.rainGain.gain.setTargetAtTime(0.032, this.ctx.currentTime, 0.3);
  }

  playRepairChime(): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    [587.33, 880, 1174.66].forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.065;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(0.075, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  /**
   * Plays a realistic nearby Mumbai pedestrian voice line via the browser's Web Speech API
   * (preferring hi-IN / en-IN voices), with spatial distance attenuation and anti-spam cooldowns.
   */
  speakStreetVoice(
    category: StreetVoiceCategory,
    distanceM: number,
    seed01 = Math.random(),
  ): string | null {
    if (this.muted || !this.unlocked) return null;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    const vol = computeVoiceVolume(distanceM, category === 'fight' ? 36 : 30);
    if (vol <= 0) return null;

    const nowMs = performance.now();
    const lastCatMs = this.lastCategorySpeechMs.get(category) ?? 0;
    if (!canSpeakCategory(category, nowMs, this.lastGlobalSpeechMs, lastCatMs)) return null;

    const synth = window.speechSynthesis;
    if (synth.speaking) {
      if (category === 'honk' || category === 'dodge') {
        try {
          synth.cancel();
        } catch {
          return null;
        }
      } else {
        return null;
      }
    }

    if (!this.cachedVoice) {
      this.refreshSpeechVoice();
    }
    const line = pickStreetVoiceLine(category, seed01, this.lastCategoryLineId.get(category));
    try {
      const utt = new SpeechSynthesisUtterance(line.text);
      if (this.cachedVoice) {
        utt.voice = this.cachedVoice;
        utt.lang = this.cachedVoice.lang || line.preferredLang;
      } else {
        utt.lang = line.preferredLang;
      }
      // Subtle per-speaker variation so crowds sound like different people
      utt.rate = Math.max(0.85, Math.min(1.42, line.rate + (seed01 - 0.5) * 0.14));
      utt.pitch = Math.max(0.7, Math.min(1.25, line.pitch + (seed01 - 0.5) * 0.18));
      utt.volume = vol;
      synth.speak(utt);

      this.lastGlobalSpeechMs = nowMs;
      this.lastCategorySpeechMs.set(category, nowMs);
      this.lastCategoryLineId.set(category, line.id);
      return line.text;
    } catch {
      // Ignore speech synthesis errors on restricted platforms
      return null;
    }
  }

  /**
   * Plays a meaty scuffle punch/shove impact sound attenuated cleanly by distance.
   */
  playFightPunchImpact(distanceM: number): void {
    if (this.muted || !this.ctx || distanceM > 32) return;
    const falloff = Math.max(0, 1 - distanceM / 32);
    const vol = Math.max(0.015, falloff * falloff * 0.16);
    const now = this.ctx.currentTime;

    const thud = this.ctx.createOscillator();
    const thudGain = this.ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(165, now);
    thud.frequency.exponentialRampToValueAtTime(52, now + 0.11);
    thudGain.gain.setValueAtTime(vol, now);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    thud.connect(thudGain).connect(this.ctx.destination);
    thud.start(now);
    thud.stop(now + 0.13);

    const len = Math.floor(this.ctx.sampleRate * 0.08);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.28));
    }
    const slap = this.ctx.createBufferSource();
    slap.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 980;
    bp.Q.value = 1.2;
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(vol * 0.72, now);
    sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    slap.connect(bp).connect(sg).connect(this.ctx.destination);
    slap.start(now);
  }

  /**
   * Scales a subtle background street-crowd chatter bed from nearby pedestrian density.
   */
  setCrowdMurmur(nearbyPedCount: number): void {
    if (!this.ctx || !this.unlocked) return;
    const target = this.muted ? 0 : computeCrowdMurmurGain(nearbyPedCount);
    if (target <= 0) {
      if (this.crowdGain) {
        this.crowdGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.25);
      }
      return;
    }

    if (!this.crowdNode || !this.crowdGain) {
      const len = this.ctx.sampleRate * 3;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      let prev = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        // Soft brown/pink slope sounds like distant human babble rather than harsh hiss
        prev = (prev + 0.08 * white) / 1.08;
        data[i] = prev * 2.8;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;

      const formant = this.ctx.createBiquadFilter();
      formant.type = 'bandpass';
      formant.frequency.value = 620;
      formant.Q.value = 1.35;

      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.value = 1.85;
      lfoGain.gain.value = 210;
      lfo.connect(lfoGain).connect(formant.frequency);

      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      src.connect(formant).connect(gain).connect(this.ctx.destination);
      src.start();
      lfo.start();
      this.crowdNode = src;
      this.crowdLfo = lfo;
      this.crowdGain = gain;
    }
    this.crowdGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.35);
  }

  dispose(): void {
    this.cancelSpeech();
    try {
      this.engineOsc?.stop();
      this.engineOsc?.disconnect();
      this.engineGain?.disconnect();
      this.sirenOsc?.stop();
      this.sirenOsc?.disconnect();
      this.sirenLfo?.stop();
      this.sirenLfo?.disconnect();
      this.sirenGain?.disconnect();
      this.rainNode?.stop();
      this.rainNode?.disconnect();
      this.rainGain?.disconnect();
      this.crowdNode?.stop();
      this.crowdNode?.disconnect();
      this.crowdLfo?.stop();
      this.crowdLfo?.disconnect();
      this.crowdGain?.disconnect();
      void this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
    this.engineOsc = null;
    this.engineGain = null;
    this.sirenOsc = null;
    this.sirenLfo = null;
    this.sirenGain = null;
    this.crowdNode = null;
    this.crowdLfo = null;
    this.crowdGain = null;
    this.ctx = null;
  }
}
