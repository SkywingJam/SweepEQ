import { bandsKey, SAMPLE_RATE, type Filters } from '../dsp/bands';
import { sections } from '../dsp/biquad';
import { DEFAULT_VOLUME } from './engine';
import { buildLiveBand, type LiveBand } from './liveband';
import { cutLoop } from './loop';

/** One way to hear the music: its filters and the gain that matches its loudness. */
export interface Version extends Filters {
  id: string;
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
  /** Changes filters or levels while the music runs on. */
  update(versions: readonly Version[], selected: string): void;
  disconnect(): void;
}

/** One version in a running deck. */
interface Lane {
  version: Version;
  key: string;
  live: LiveBand[];
  input: AudioNode;
  gate: GainNode;
}

/** New filters run unheard for this long first, so that they have settled when they fade in. */
const WARM_UP = 0.04;
/** Levels that are corrected after the fact move slowly enough not to be noticed. */
const SLOW_FADE = 0.2;
const RETIRE_MS = 400;

/** Two versions with the same key differ only in what can be moved while they play. */
const shapeOf = ({ bands, live }: Filters): string =>
  `${bandsKey(bands)}|${bandsKey(live.map((band) => ({ ...band, gain: 0 })))}`;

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
  let heard = selected;

  const level = (version: Version) => (version.id === heard ? 10 ** (version.gain / 20) : 0);
  const fade = (gate: GainNode, to: number, wait = 0, speed = FADE) => {
    gate.gain.cancelScheduledValues(ctx.currentTime);
    gate.gain.setTargetAtTime(to, ctx.currentTime + wait, speed);
  };
  const addLane = (version: Version, gain: number): Lane => {
    const gate = ctx.createGain();
    gate.gain.value = gain;
    const fixed = sections(version.bands, ctx.sampleRate).map(({ b, a }) => ctx.createIIRFilter(b, a));
    const live = version.live.map((band) => buildLiveBand(ctx, band));
    const chain = [
      ...fixed.map((node) => ({ input: node, output: node })),
      ...live,
      { input: gate, output: gate },
    ];
    for (let i = 1; i < chain.length; i++) chain[i - 1]!.output.connect(chain[i]!.input);
    source.connect(chain[0]!.input);
    gate.connect(output);
    return { version, key: shapeOf(version), live, input: chain[0]!.input, gate };
  };
  const retire = ({ input, gate }: Lane) => {
    fade(gate, 0, WARM_UP);
    setTimeout(() => {
      source.disconnect(input);
      gate.disconnect();
    }, RETIRE_MS);
  };
  let lanes = versions.map((version) => addLane(version, level(version)));

  return {
    source,
    select: (id) => {
      heard = id;
      lanes.forEach((lane) => fade(lane.gate, level(lane.version)));
    },
    update: (next, id) => {
      const last = lanes;
      const turned = id !== heard;
      heard = id;
      lanes = next.map((version) => {
        const kept = last.find((lane) => lane.version.id === version.id && lane.key === shapeOf(version));
        if (!kept) {
          const lane = addLane(version, 0);
          fade(lane.gate, level(version), WARM_UP);
          return lane;
        }
        version.live.forEach(({ gain }, i) => {
          if (kept.version.live[i]!.gain !== gain) kept.live[i]!.set(gain, FADE);
        });
        if (turned) fade(kept.gate, level(version), WARM_UP);
        else if (kept.version.gain !== version.gain) fade(kept.gate, level(version), WARM_UP, SLOW_FADE);
        return { ...kept, version };
      });
      last.filter((lane) => !lanes.some(({ gate }) => gate === lane.gate)).forEach(retire);
    },
    disconnect: () => {
      source.disconnect();
      lanes.forEach(({ gate }) => gate.disconnect());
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
    this.resumeAt = at % program.buffer.duration;
    if (this.state.playing) this.play();
  }

  /** Replaces the filters and levels only. Music that is running goes on without a gap. */
  setVersions(versions: Version[]) {
    if (!this.program) return;
    this.program = { ...this.program, versions };
    this.voice?.deck.update(versions, this.audible);
  }

  /** What is heard: the chosen version, or the first one while the chosen one is missing. */
  private get audible(): string {
    const ids = this.program?.versions.map(({ id }) => id) ?? [];
    return ids.includes(this.selected) ? this.selected : (ids[0] ?? this.selected);
  }

  select(id: string) {
    this.selected = id;
    this.voice?.deck.select(this.audible);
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
      const deck = buildDeck(ctx, this.program, this.audible, env);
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
