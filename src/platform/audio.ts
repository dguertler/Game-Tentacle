/*
 * Kurze synthetisierte Soundeffekte über WebAudio – keine Audiodateien, sofort verfügbar.
 * Browser erlauben Audio erst nach einer Nutzergeste: unlock() beim ersten Antippen aufrufen.
 */

export type SoundName =
  | 'connect'
  | 'attach'
  | 'reject'
  | 'cut'
  | 'burst'
  | 'capture-good'
  | 'capture-bad'
  | 'win'
  | 'lose'
  | 'click';

type AudioCtor = typeof AudioContext;

const MIN_GAP: Partial<Record<SoundName, number>> = { attach: 0.06, burst: 0.05, cut: 0.04, 'capture-good': 0.08 };

export class Sfx {
  enabled: boolean;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private readonly lastPlayed = new Map<SoundName, number>();

  constructor(enabled = true) {
    this.enabled = enabled;
  }

  /** Muss in einem Gesten-Handler (pointerdown/click) aufgerufen werden. */
  unlock(): void {
    if (!this.ctx) {
      const Ctor: AudioCtor | undefined =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
      if (!Ctor) return;
      try {
        this.ctx = new Ctor();
      } catch {
        return;
      }
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.55;
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp).connect(this.ctx.destination);
      this.noise = this.createNoise(this.ctx);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  play(name: SoundName): void {
    const ctx = this.ctx;
    const out = this.master;
    if (!this.enabled || !ctx || !out || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const gap = MIN_GAP[name] ?? 0.03;
    if (now - (this.lastPlayed.get(name) ?? -1) < gap) return;
    this.lastPlayed.set(name, now);

    switch (name) {
      case 'click':
        this.tone(now, 'sine', 880, 880, 0.04, 0.05);
        break;
      case 'connect':
        this.tone(now, 'sine', 480, 760, 0.1, 0.09);
        break;
      case 'attach':
        this.tone(now, 'triangle', 700, 640, 0.06, 0.05);
        break;
      case 'reject':
        this.tone(now, 'square', 150, 120, 0.08, 0.04);
        break;
      case 'cut':
        this.whoosh(now, 2600, 500, 0.13, 0.22);
        this.tone(now, 'triangle', 1200, 300, 0.07, 0.05);
        break;
      case 'burst':
        this.tone(now, 'sine', 190, 80, 0.16, 0.18);
        break;
      case 'capture-good':
        this.tone(now, 'triangle', 523, 523, 0.12, 0.1);
        this.tone(now + 0.07, 'triangle', 784, 784, 0.16, 0.1);
        break;
      case 'capture-bad':
        this.tone(now, 'sawtooth', 330, 220, 0.22, 0.05, 900);
        break;
      case 'win':
        [523, 659, 784, 1047].forEach((f, i) => this.tone(now + i * 0.11, 'triangle', f, f, 0.22, 0.11));
        break;
      case 'lose':
        [392, 330, 262].forEach((f, i) => this.tone(now + i * 0.16, 'sawtooth', f, f * 0.97, 0.26, 0.05, 1200));
        break;
    }
  }

  private tone(
    t: number,
    type: OscillatorType,
    f0: number,
    f1: number,
    duration: number,
    volume: number,
    lowpass?: number,
  ): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + duration);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    let node: AudioNode = osc.connect(gain);
    if (lowpass) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = lowpass;
      node = gain.connect(filter);
    }
    node.connect(this.master!);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  private whoosh(t: number, f0: number, f1: number, duration: number, volume: number): void {
    const ctx = this.ctx!;
    if (!this.noise) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(f0, t);
    filter.frequency.exponentialRampToValueAtTime(f1, t + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(filter).connect(gain).connect(this.master!);
    src.start(t);
    src.stop(t + duration + 0.02);
  }

  private createNoise(ctx: AudioContext): AudioBuffer {
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.3), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }
}
