/*
 * Prozeduraler Sound-Synthesizer über WebAudio – keine Audiodateien, sofort offline verfügbar.
 * Spiele liefern „Rezepte“ (Funktionen, die Töne und Rauschen kombinieren); der Synthesizer
 * kümmert sich um Freischalten, Lautstärke, Mindestabstände und Tonhöhe (z. B. für Kombos).
 * Browser erlauben Audio erst nach einer Nutzergeste: unlock() beim ersten Antippen aufrufen.
 */

type AudioCtor = typeof AudioContext;

/** Werkzeuge, mit denen ein Rezept Klänge baut. `pitch` multipliziert alle Frequenzen. */
export interface SynthVoice {
  tone(
    delay: number,
    type: OscillatorType,
    f0: number,
    f1: number,
    duration: number,
    volume: number,
    lowpass?: number,
  ): void;
  whoosh(delay: number, f0: number, f1: number, duration: number, volume: number): void;
}

export type SoundRecipe = (voice: SynthVoice) => void;

export interface SynthOptions {
  volume?: number;
  /** Mindestabstand in Sekunden, bevor derselbe Sound erneut spielt (gegen Lärm). */
  minGap?: number;
}

export class Synth<N extends string> {
  enabled: boolean;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private readonly lastPlayed = new Map<N, number>();
  private readonly gaps: Partial<Record<N, number>>;

  constructor(
    private readonly recipes: Record<N, SoundRecipe>,
    gaps: Partial<Record<N, number>> = {},
    private readonly options: SynthOptions = {},
    enabled = true,
  ) {
    this.gaps = gaps;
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
      this.master.gain.value = this.options.volume ?? 0.55;
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp).connect(this.ctx.destination);
      this.noise = createNoise(this.ctx);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  /** Spielt einen Sound; `pitch` > 1 klingt höher (z. B. 2 ** (n / 12) für n Halbtöne). */
  play(name: N, pitch = 1): void {
    const ctx = this.ctx;
    if (!this.enabled || !ctx || !this.master || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const gap = this.gaps[name] ?? this.options.minGap ?? 0.03;
    if (now - (this.lastPlayed.get(name) ?? -1) < gap) return;
    this.lastPlayed.set(name, now);
    this.recipes[name](this.voice(now, pitch));
  }

  private voice(now: number, pitch: number): SynthVoice {
    return {
      tone: (delay, type, f0, f1, duration, volume, lowpass) =>
        this.tone(now + delay, type, f0 * pitch, f1 * pitch, duration, volume, lowpass),
      whoosh: (delay, f0, f1, duration, volume) => this.whoosh(now + delay, f0 * pitch, f1 * pitch, duration, volume),
    };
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
}

function createNoise(ctx: AudioContext): AudioBuffer {
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.3), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

/**
 * Zählt Kombos: Ereignisse, die schneller als `window` Sekunden aufeinander folgen, erhöhen
 * die Stufe (bis `max`); eine längere Pause setzt sie zurück.
 */
export class ComboCounter {
  private level = 0;
  private last = -Infinity;

  constructor(
    private readonly window = 2.5,
    private readonly max = 6,
  ) {}

  /** Meldet ein Ereignis zur Zeit `now` (Sekunden) und gibt die neue Stufe zurück (0 = erstes). */
  hit(now: number): number {
    this.level = now - this.last <= this.window ? Math.min(this.level + 1, this.max) : 0;
    this.last = now;
    return this.level;
  }

  reset(): void {
    this.level = 0;
    this.last = -Infinity;
  }
}

/** Tonhöhen-Faktor für `semitones` Halbtöne. */
export function semitones(n: number): number {
  return 2 ** (n / 12);
}
