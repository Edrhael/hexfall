import type { GameEvent } from '../core/world';

/**
 * Efectos de sonido sintetizados con Web Audio: sin ficheros de audio que cargar.
 * Se sustituirán por muestras reales cuando existan; la interfaz (play por evento) se mantiene.
 */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private lastPlayed = new Map<string, number>();
  muted = false;
  private volume = 0.5;

  /** Debe llamarse desde un gesto del usuario (requisito de los navegadores). */
  unlock(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.startAmbience();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyGain();
  }

  setVolume(volume: number): void {
    this.volume = volume * 0.7;
    this.applyGain();
  }

  private applyGain(): void {
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.05);
  }

  /** Arpegio breve para la interfaz (subida de nivel, páginas). */
  jingle(notes: number[], type: OscillatorType = 'triangle'): void {
    const ctx = this.ready();
    if (!ctx) return;
    notes.forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = f;
      const g = ctx.createGain();
      const t = ctx.currentTime + i * 0.09;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.15, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      g.connect(this.master!);
      osc.connect(g);
      osc.start(t);
      osc.stop(t + 0.55);
    });
  }

  handle(ev: GameEvent): void {
    switch (ev.type) {
      case 'cast':
        if (ev.spell === 'fireball') this.whoosh(0.25, 900, 200, 0.5);
        else if (ev.spell === 'frostNova') this.chime();
        else this.crackle();
        break;
      case 'explosion':
        this.boom();
        break;
      case 'enemyHit':
        this.tone('square', 180, 90, 0.08, 0.12, 'hit');
        break;
      case 'enemyDied':
        this.tone('sawtooth', 220, 40, 0.4, 0.2);
        break;
      case 'enemyAttack':
        this.tone('triangle', 140, 110, 0.12, 0.12, 'attack');
        break;
      case 'playerHit':
        this.tone('sawtooth', 120, 60, 0.2, 0.3);
        break;
      case 'playerDied':
        this.tone('sawtooth', 200, 30, 1.6, 0.35);
        break;
      case 'descend':
        this.tone('sine', 300, 70, 1.2, 0.3);
        break;
      case 'levelUp':
        this.jingle([392, 494, 587, 784]);
        break;
      case 'pickup':
        if (ev.kind === 'lore') this.jingle([330, 415, 494], 'sine');
        else this.tone('sine', 660, 990, 0.15, 0.12);
        break;
      case 'potion':
        this.noiseBurst(0.3, 0.25, 'bandpass', 400, 1600);
        this.tone('sine', 440, 880, 0.3, 0.1);
        break;
      case 'blink':
        this.tone('sine', 1200, 200, 0.3, 0.12);
        break;
      case 'chargeWindup':
        this.tone('sawtooth', 60, 120, 0.6, 0.3);
        break;
      case 'bossAwake':
      case 'bossPhase':
        this.tone('sawtooth', 50, 35, 2.2, 0.4);
        this.noiseBurst(1.5, 0.3, 'lowpass', 400, 80);
        break;
      case 'bossDefeated':
        this.jingle([262, 330, 392, 523, 659], 'sine');
        break;
      case 'stairsSealed':
        this.tone('square', 90, 70, 0.3, 0.12, 'sealed', 0.8);
        break;
      case 'potionEmpty':
      case 'noMana':
      case 'noTarget':
        this.tone('square', 110, 100, 0.06, 0.08, 'deny', 0.5);
        break;
    }
  }

  private ready(key?: string, minGap = 0.04): AudioContext | null {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted) return null;
    if (key) {
      const last = this.lastPlayed.get(key) ?? -1;
      if (ctx.currentTime - last < minGap) return null;
      this.lastPlayed.set(key, ctx.currentTime);
    }
    return ctx;
  }

  private envelope(ctx: AudioContext, peak: number, duration: number): GainNode {
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    g.connect(this.master!);
    return g;
  }

  private tone(type: OscillatorType, from: number, to: number, duration: number, peak: number, key?: string, gap?: number): void {
    const ctx = this.ready(key, gap);
    if (!ctx) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(to, 1), ctx.currentTime + duration);
    osc.connect(this.envelope(ctx, peak, duration));
    osc.start();
    osc.stop(ctx.currentTime + duration + 0.02);
  }

  private noiseBurst(duration: number, peak: number, filterType: BiquadFilterType, from: number, to: number): void {
    const ctx = this.ready();
    if (!ctx || !this.noise) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(from, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + duration);
    src.connect(filter).connect(this.envelope(ctx, peak, duration));
    src.start();
    src.stop(ctx.currentTime + duration + 0.02);
  }

  private whoosh(duration: number, from: number, to: number, peak: number): void {
    this.noiseBurst(duration, peak, 'bandpass', from, to);
  }

  private boom(): void {
    this.noiseBurst(0.6, 0.8, 'lowpass', 1200, 60);
    this.tone('sine', 90, 30, 0.5, 0.5);
  }

  private chime(): void {
    for (const f of [1320, 1760, 2093]) this.tone('sine', f, f * 0.98, 0.6, 0.08);
    this.noiseBurst(0.4, 0.2, 'highpass', 4000, 8000);
  }

  private crackle(): void {
    this.noiseBurst(0.25, 0.5, 'highpass', 2000, 6000);
    this.tone('sawtooth', 70, 50, 0.25, 0.15);
  }

  /** Zumbido grave de fondo con modulación lenta. */
  private startAmbience(): void {
    const ctx = this.ctx!;
    const gain = ctx.createGain();
    gain.gain.value = 0.05;
    gain.connect(this.master!);
    for (const f of [55, 82.4]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = f;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.07 + f / 2000;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 2;
      lfo.connect(lfoGain).connect(osc.frequency);
      osc.connect(gain);
      osc.start();
      lfo.start();
    }
  }
}
