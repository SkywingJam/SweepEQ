import type { Band } from '../dsp/bands';
import { MAX_FREQ, MIN_FREQ, clampFreq } from '../lib/freq';
import { pinkNoise } from './noise';

export type PlayMode = 'idle' | 'tone' | 'sweep' | 'noise';
export interface EngineState {
  mode: PlayMode;
  /** True when the browser refused to start audio. */
  failed: boolean;
}

export const SWEEP_SECONDS = 10;
export const DEFAULT_VOLUME = 0.1;
export const TONE_LEVEL = 0.15;
export const NOISE_LEVEL = 0.5;
const CEILING_START = 0.4;
const CEILING = 0.6;
const FADE = 0.015;
const RELEASE_SECONDS = 0.12;
const SUSPEND_DELAY_MS = 400;

interface Voice {
  source: AudioScheduledSourceNode;
  env: GainNode;
  frequency?: AudioParam;
  activeGain?: AudioParam;
  sweep?: { from: number; startsAt: number; seconds: number };
}

export const sweepSecondsFrom = (freq: number): number =>
  (SWEEP_SECONDS * Math.log(MAX_FREQ / freq)) / Math.log(MAX_FREQ / MIN_FREQ);

/** Passes normal levels untouched and bends anything louder towards a fixed ceiling. */
export function ceilingCurve(size = 4097): Float32Array<ArrayBuffer> {
  const room = CEILING - CEILING_START;
  return Float32Array.from({ length: size }, (_, i) => {
    const x = (i / (size - 1)) * 2 - 1;
    const level = Math.abs(x);
    if (level <= CEILING_START) return x;
    return Math.sign(x) * (CEILING_START + room * Math.tanh((level - CEILING_START) / room));
  });
}

/**
 * Plays one sound at a time: a sine tone, a logarithmic sweep or filtered noise.
 * Every change is faded, and the sweep runs on the audio clock so the pitch you
 * hear and the frequency on screen agree.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private voice: Voice | null = null;
  private noise: AudioBuffer | null = null;
  private suspendTimer: ReturnType<typeof setTimeout> | undefined;
  private listeners = new Set<() => void>();
  private state: EngineState = { mode: 'idle', failed: false };
  private level = DEFAULT_VOLUME;
  private createContext: () => AudioContext;

  constructor(createContext: () => AudioContext = () => new AudioContext()) {
    this.createContext = createContext;
  }

  getState = (): EngineState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private update(state: EngineState) {
    if (state.mode === this.state.mode && state.failed === this.state.failed) return;
    this.state = state;
    this.listeners.forEach((listener) => listener());
  }

  setVolume(volume: number) {
    this.level = Math.min(1, Math.max(0, volume));
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(this.level, this.ctx.currentTime, FADE);
    }
  }

  playTone(freq: number) {
    this.start('tone', (ctx, env) => this.oscillator(ctx, env, freq), TONE_LEVEL);
  }

  playSweep(from: number) {
    const start = clampFreq(from) >= MAX_FREQ * 0.999 ? MIN_FREQ : clampFreq(from);
    this.start(
      'sweep',
      (ctx, env) => {
        const voice = this.oscillator(ctx, env, start);
        const startsAt = ctx.currentTime;
        const seconds = sweepSecondsFrom(start);
        voice.frequency!.setValueAtTime(start, startsAt);
        voice.frequency!.exponentialRampToValueAtTime(MAX_FREQ, startsAt + seconds);
        env.gain.setTargetAtTime(0, startsAt + seconds, FADE);
        return { ...voice, sweep: { from: start, startsAt, seconds } };
      },
      TONE_LEVEL,
    );
  }

  /**
   * Pink noise through every band in series. With an active band, the noise is
   * narrowed to the area around it; without one, it stays full range.
   */
  playNoise(bands: readonly Band[], active = -1) {
    this.start(
      'noise',
      (ctx, env) => {
        const source = ctx.createBufferSource();
        source.buffer = this.noise ??= this.renderNoise(ctx);
        source.loop = true;
        let last: AudioNode = source;
        let activeGain: AudioParam | undefined;
        bands.forEach((band, i) => {
          const filter = ctx.createBiquadFilter();
          filter.type = 'peaking';
          filter.frequency.value = band.freq;
          filter.Q.value = band.q;
          filter.gain.value = band.gain;
          last.connect(filter);
          last = filter;
          if (i === active) activeGain = filter.gain;
        });
        const target = bands[active];
        if (target) {
          const focus = ctx.createBiquadFilter();
          focus.type = 'bandpass';
          focus.frequency.value = target.freq;
          focus.Q.value = 0.5;
          last = last.connect(focus);
        }
        last.connect(env);
        return { source, env, activeGain };
      },
      NOISE_LEVEL,
    );
  }

  setFrequency(freq: number) {
    if (this.ctx && this.state.mode === 'tone') {
      this.voice?.frequency?.setTargetAtTime(clampFreq(freq), this.ctx.currentTime, FADE);
    }
  }

  setActiveGain(gain: number) {
    if (this.ctx) this.voice?.activeGain?.setTargetAtTime(gain, this.ctx.currentTime, FADE);
  }

  /** Where the running sweep is right now as heard, or null when nothing sweeps. */
  sweepPosition(): number | null {
    const sweep = this.voice?.sweep;
    if (!this.ctx || !sweep) return null;
    const latency = this.ctx.outputLatency || this.ctx.baseLatency || 0;
    const elapsed = this.ctx.currentTime - latency - sweep.startsAt;
    const progress = Math.min(1, Math.max(0, elapsed / sweep.seconds));
    return sweep.from * (MAX_FREQ / sweep.from) ** progress;
  }

  stop() {
    this.release();
    this.update({ mode: 'idle', failed: false });
    this.suspendSoon();
  }

  dispose() {
    this.stop();
    clearTimeout(this.suspendTimer);
    if (this.ctx) {
      this.ctx.onstatechange = null;
      void this.ctx.close().catch(() => {});
    }
    this.ctx = this.master = this.noise = null;
  }

  private context(): { ctx: AudioContext; master: GainNode } {
    if (!this.ctx || !this.master || this.ctx.state === 'closed') {
      const ctx = this.createContext();
      const master = ctx.createGain();
      master.gain.value = this.level;
      const ceiling = ctx.createWaveShaper();
      ceiling.curve = ceilingCurve();
      master.connect(ceiling).connect(ctx.destination);
      ctx.onstatechange = () => {
        // Safari reports "interrupted" for phone calls and other audio takeovers.
        const state: string = ctx.state;
        if (this.voice && (state === 'interrupted' || state === 'closed')) this.stop();
      };
      this.ctx = ctx;
      this.master = master;
      this.noise = null;
    }
    return { ctx: this.ctx, master: this.master };
  }

  private start(
    mode: PlayMode,
    build: (ctx: AudioContext, env: GainNode) => Voice,
    level: number,
  ) {
    clearTimeout(this.suspendTimer);
    try {
      const { ctx, master } = this.context();
      this.release();
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, ctx.currentTime);
      env.gain.setTargetAtTime(level, ctx.currentTime, FADE);
      env.connect(master);
      const voice = build(ctx, env);
      voice.source.onended = () => {
        voice.source.disconnect();
        env.disconnect();
        if (this.voice === voice) {
          this.voice = null;
          this.update({ mode: 'idle', failed: false });
          this.suspendSoon();
        }
      };
      this.voice = voice;
      voice.source.start();
      // Web Audio rejects stop() before start(), even for a future stop time.
      if (voice.sweep) {
        voice.source.stop(voice.sweep.startsAt + voice.sweep.seconds + RELEASE_SECONDS);
      }
      this.update({ mode, failed: false });
      if (ctx.state !== 'running') {
        ctx.resume().catch(() => {
          if (this.voice === voice) this.fail();
        });
      }
    } catch {
      this.fail();
    }
  }

  private fail() {
    this.release();
    this.update({ mode: 'idle', failed: true });
  }

  private oscillator(ctx: AudioContext, env: GainNode, freq: number): Voice {
    const source = ctx.createOscillator();
    source.type = 'sine';
    source.frequency.setValueAtTime(clampFreq(freq), ctx.currentTime);
    source.connect(env);
    return { source, env, frequency: source.frequency };
  }

  private renderNoise(ctx: AudioContext): AudioBuffer {
    const samples = pinkNoise(ctx.sampleRate);
    const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    buffer.copyToChannel(samples, 0);
    return buffer;
  }

  private release() {
    const { voice, ctx } = this;
    this.voice = null;
    if (!voice || !ctx) return;
    const now = ctx.currentTime;
    voice.env.gain.cancelScheduledValues(now);
    voice.env.gain.setTargetAtTime(0, now, FADE);
    try {
      voice.source.stop(now + RELEASE_SECONDS);
    } catch {
      // It never started, so there is nothing to stop.
      voice.env.disconnect();
    }
  }

  private suspendSoon() {
    clearTimeout(this.suspendTimer);
    this.suspendTimer = setTimeout(() => {
      if (!this.voice && this.ctx?.state === 'running') void this.ctx.suspend().catch(() => {});
    }, SUSPEND_DELAY_MS);
  }
}
