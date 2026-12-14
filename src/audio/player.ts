import { SAMPLE_RATE, type Band } from '../dsp/bands';
import { sections } from '../dsp/biquad';
import { DEFAULT_VOLUME } from './engine';
import { cutLoop } from './loop';

/** One way to hear the music: its filters and the gain that matches its loudness. */
export interface Version {
  id: string;
  bands: readonly Band[];
  gain: number;
}

export interface Program {
  /** A whole track, or a section that was already cut. */
  buffer: AudioBuffer;
  /** Whether it repeats, or plays once and stops at its end. */
  loop: boolean;
  versions: Version[];
}

export interface PlayerState {
  playing: boolean;
  /** True when the browser refused to start audio. */
  failed: boolean;
}

/** Time constant of every fade, short enough to feel instant and long enough not to click. */
export const FADE = 0.015;
const RELEASE_SECONDS = 0.15;
const SUSPEND_DELAY_MS = 400;
const MAX_CHANNELS = 2;

/** Read them again for every use: a browser may empty the arrays once the buffer has been played. */
export const channelsOf = (buffer: AudioBuffer): Float32Array<ArrayBuffer>[] =>
  Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));

export interface Deck {
  source: AudioBufferSourceNode;
  /** Fades to another version while the music runs on. */
  select(id: string): void;
  disconnect(): void;
}

/**
 * Runs the music through every version at once and lets one of them through.
 * Switching moves two gains along the same exponential curve. They always add
 * up to one, so the change neither interrupts the music nor gets louder than
 * the louder of the two versions.
 */
export function buildDeck(ctx: BaseAudioContext, program: Program, selected: string, output: AudioNode): Deck {
  const { buffer, loop, versions } = program;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.loop = loop;
  const level = (version: Version, id: string) => (version.id === id ? 10 ** (version.gain / 20) : 0);
  const gates = versions.map((version) => {
    let last: AudioNode = source;
    for (const { b, a } of sections(version.bands, ctx.sampleRate)) last = last.connect(ctx.createIIRFilter(b, a));
    const gate = ctx.createGain();
    gate.gain.value = level(version, selected);
    last.connect(gate).connect(output);
    return gate;
  });
  return {
    source,
    select: (id) =>
      gates.forEach((gate, i) => gate.gain.setTargetAtTime(level(versions[i]!, id), ctx.currentTime, FADE)),
    disconnect: () => {
      source.disconnect();
      gates.forEach((gate) => gate.disconnect());
    },
  };
}

interface Voice {
  deck: Deck;
  env: GainNode;
  startsAt: number;
  offset: number;
}

// The curves and the fit are calculated at this rate, so playback uses it as well.
const newContext = (): AudioContext => {
  try {
    return new AudioContext({ sampleRate: SAMPLE_RATE });
  } catch {
    return new AudioContext();
  }
};

/** Plays the user's own music through one of several equalizers. */
export class MusicPlayer {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private voice: Voice | null = null;
  private program: Program | null = null;
  private selected = '';
  /** Where to carry on after a pause, in seconds from the start of what is played. */
  private resumeAt = 0;
  private suspendTimer: ReturnType<typeof setTimeout> | undefined;
  private listeners = new Set<() => void>();
  private state: PlayerState = { playing: false, failed: false };
  private level = DEFAULT_VOLUME;
  private createContext: () => AudioContext;

  constructor(createContext: () => AudioContext = newContext) {
    this.createContext = createContext;
  }

  getState = (): PlayerState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private update(state: PlayerState) {
    if (state.playing === this.state.playing && state.failed === this.state.failed) return;
    this.state = state;
    this.listeners.forEach((listener) => listener());
  }

  setVolume(volume: number) {
    this.level = Math.min(1, Math.max(0, volume));
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(this.level, this.ctx.currentTime, FADE);
  }

  /** Reads an audio file into memory. Anything beyond stereo is mixed down. */
  async decode(data: ArrayBuffer): Promise<AudioBuffer> {
    const { ctx } = this.context();
    const buffer = await ctx.decodeAudioData(data);
    if (buffer.numberOfChannels <= MAX_CHANNELS) return buffer;
    const mix = new OfflineAudioContext(MAX_CHANNELS, buffer.length, buffer.sampleRate);
    const source = mix.createBufferSource();
    source.buffer = buffer;
    source.connect(mix.destination);
    source.start();
    return mix.startRendering();
  }

  /** Copies a section out of a track so that it repeats without a click. */
  cut(track: AudioBuffer, from: number, to: number): AudioBuffer {
    const { sampleRate } = track;
    const { ctx } = this.context();
    let section: AudioBuffer | undefined;
    channelsOf(track).forEach((samples, i) => {
      const loop = cutLoop(samples, sampleRate, from, to);
      section ??= ctx.createBuffer(track.numberOfChannels, loop.length, sampleRate);
      section.copyToChannel(loop, i);
    });
    return section!;
  }

  /**
   * Replaces what is played, from the given second or else from the same place.
   * Music that is running fades over to it.
   */
  setProgram(program: Program | null, from?: number) {
    const at = from ?? this.position() ?? 0;
    this.program = program;
    if (!program) {
      this.pause();
      this.resumeAt = 0;
      return;
    }
    if (!program.versions.some((v) => v.id === this.selected)) this.selected = program.versions[0]!.id;
    this.resumeAt = at % program.buffer.duration;
    if (this.state.playing) this.play();
  }

  select(id: string) {
    this.selected = id;
    this.voice?.deck.select(id);
  }

  /** Starts or restarts, from the given second or from where it was paused. */
  play(from = this.resumeAt) {
    if (!this.program) return;
    clearTimeout(this.suspendTimer);
    try {
      const { ctx, master } = this.context();
      this.release();
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, ctx.currentTime);
      env.gain.setTargetAtTime(1, ctx.currentTime, FADE);
      env.connect(master);
      const deck = buildDeck(ctx, this.program, this.selected, env);
      this.voice = { deck, env, startsAt: ctx.currentTime, offset: from };
      const { voice } = this;
      deck.source.onended = () => {
        deck.disconnect();
        env.disconnect();
        if (this.voice === voice) this.finish();
      };
      deck.source.start(0, from);
      this.update({ playing: true, failed: false });
      if (ctx.state !== 'running') {
        ctx.resume().catch(() => {
          if (this.voice === voice) this.fail();
        });
      }
    } catch {
      this.fail();
    }
  }

  /** Moves to the given second, whether the music runs or not. */
  seek(to: number) {
    if (!this.program) return;
    const at = Math.min(Math.max(0, to), this.program.buffer.duration);
    if (this.state.playing) this.play(at);
    else this.resumeAt = at;
  }

  pause() {
    this.resumeAt = this.position() ?? 0;
    this.release();
    this.rest();
  }

  /** The music reached its own end, so the next start is from the beginning. */
  private finish() {
    this.voice = null;
    this.resumeAt = 0;
    this.rest();
  }

  private rest() {
    this.update({ playing: false, failed: false });
    clearTimeout(this.suspendTimer);
    this.suspendTimer = setTimeout(() => {
      if (!this.voice && this.ctx?.state === 'running') void this.ctx.suspend().catch(() => {});
    }, SUSPEND_DELAY_MS);
  }

  /** Seconds from the start of what is played as heard right now, or null when nothing is loaded. */
  position(): number | null {
    if (!this.program) return null;
    if (!this.voice || !this.ctx) return this.resumeAt;
    const latency = this.ctx.outputLatency || this.ctx.baseLatency || 0;
    const elapsed = Math.max(0, this.ctx.currentTime - latency - this.voice.startsAt);
    const { buffer, loop } = this.program;
    const at = this.voice.offset + elapsed;
    return loop ? at % buffer.duration : Math.min(at, buffer.duration);
  }

  private context(): { ctx: AudioContext; master: GainNode } {
    if (!this.ctx || !this.master || this.ctx.state === 'closed') {
      const ctx = this.createContext();
      const master = ctx.createGain();
      master.gain.value = this.level;
      master.connect(ctx.destination);
      ctx.onstatechange = () => {
        // Safari reports "interrupted" for phone calls and other audio takeovers.
        const state: string = ctx.state;
        if (this.voice && (state === 'interrupted' || state === 'closed')) this.pause();
      };
      this.ctx = ctx;
      this.master = master;
    }
    return { ctx: this.ctx, master: this.master };
  }

  private fail() {
    this.release();
    this.update({ playing: false, failed: true });
  }

  private release() {
    const { voice, ctx } = this;
    this.voice = null;
    if (!voice || !ctx) return;
    const now = ctx.currentTime;
    voice.env.gain.cancelScheduledValues(now);
    voice.env.gain.setTargetAtTime(0, now, FADE);
    try {
      voice.deck.source.stop(now + RELEASE_SECONDS);
    } catch {
      // It never started, so there is nothing to stop.
      voice.deck.disconnect();
      voice.env.disconnect();
    }
  }
}
