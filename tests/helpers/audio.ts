import { vi } from 'vitest';
import { AudioEngine } from '../../src/audio/engine';
import { MusicPlayer } from '../../src/audio/player';

type ParamEvent = [kind: 'set' | 'ramp' | 'target' | 'cancel', value: number, time: number];

export class FakeParam {
  value = 0;
  events: ParamEvent[] = [];
  setValueAtTime(value: number, time: number) {
    this.events.push(['set', value, time]);
  }
  exponentialRampToValueAtTime(value: number, time: number) {
    this.events.push(['ramp', value, time]);
  }
  setTargetAtTime(value: number, time: number) {
    this.events.push(['target', value, time]);
  }
  cancelScheduledValues(time: number) {
    this.events.push(['cancel', 0, time]);
  }
  get last() {
    return this.events.at(-1);
  }
}

export class FakeNode {
  outputs: FakeNode[] = [];
  gain = new FakeParam();
  frequency = new FakeParam();
  Q = new FakeParam();
  type = '';
  loop = false;
  curve: Float32Array | null = null;
  buffer: unknown = null;
  stops: number[] = [];
  started = false;
  offset = 0;
  onended: (() => void) | null = null;
  kind: string;
  constructor(kind: string) {
    this.kind = kind;
  }
  connect(node: FakeNode) {
    this.outputs.push(node);
    return node;
  }
  disconnect(node?: FakeNode) {
    this.outputs = node ? this.outputs.filter((n) => n !== node) : [];
  }
  start(_when = 0, offset = 0) {
    this.started = true;
    this.offset = offset;
  }
  stop(time: number) {
    if (!this.started) throw new DOMException('Call start before stop', 'InvalidStateError');
    this.stops.push(time);
  }
}

export const fakeBuffer = (numberOfChannels: number, length: number, sampleRate: number) => {
  const channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
  return {
    numberOfChannels,
    length,
    sampleRate,
    duration: length / sampleRate,
    getChannelData: (i: number) => channels[i]!,
    copyToChannel: (samples: Float32Array, i: number) => channels[i]!.set(samples),
  } as unknown as AudioBuffer;
};

export class FakeContext {
  state = 'suspended';
  currentTime = 0;
  sampleRate = 8000;
  baseLatency = 0;
  destination = new FakeNode('destination');
  nodes: FakeNode[] = [];
  onstatechange: (() => void) | null = null;
  resume = vi.fn(async () => {
    this.state = 'running';
  });
  suspend = vi.fn(async () => {
    this.state = 'suspended';
  });
  close = vi.fn(async () => {
    this.state = 'closed';
  });
  private make(kind: string) {
    const node = new FakeNode(kind);
    this.nodes.push(node);
    return node;
  }
  createGain = () => this.make('gain');
  createOscillator = () => this.make('oscillator');
  createBufferSource = () => this.make('buffer');
  createBiquadFilter = () => this.make('filter');
  createIIRFilter = () => this.make('iir');
  createWaveShaper = () => this.make('shaper');
  createBuffer = fakeBuffer;
  of = (kind: string) => this.nodes.filter((n) => n.kind === kind);
  /** Sources that have started and have no stop scheduled. */
  get sounding() {
    return this.nodes.filter((n) => n.started && !n.stops.length);
  }
}

export function fakeEngine() {
  const contexts: FakeContext[] = [];
  const engine = new AudioEngine(() => {
    const ctx = new FakeContext();
    contexts.push(ctx);
    return ctx as unknown as AudioContext;
  });
  return { engine, contexts };
}

/** Every decoded file is this much quiet noise, whatever its bytes are. */
export const FILE_SECONDS = 40;

export function fakePlayer() {
  const contexts: FakeContext[] = [];
  const player = new MusicPlayer(() => {
    const ctx = new FakeContext();
    contexts.push(ctx);
    return Object.assign(ctx, {
      decodeAudioData: async (data: ArrayBuffer) => {
        if (!data.byteLength) throw new DOMException('Unable to decode', 'EncodingError');
        const samples = Float32Array.from({ length: FILE_SECONDS * ctx.sampleRate }, (_, i) =>
          0.2 * Math.sin(i * 0.31) + 0.1 * Math.sin(i * 0.013),
        );
        const buffer = fakeBuffer(1, samples.length, ctx.sampleRate);
        buffer.copyToChannel(samples, 0);
        return buffer;
      },
    }) as unknown as AudioContext;
  });
  return { player, contexts };
}
