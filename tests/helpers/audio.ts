import { vi } from 'vitest';
import { AudioEngine } from '../../src/audio/engine';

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
  onended: (() => void) | null = null;
  kind: string;
  constructor(kind: string) {
    this.kind = kind;
  }
  connect(node: FakeNode) {
    this.outputs.push(node);
    return node;
  }
  disconnect() {
    this.outputs = [];
  }
  start() {
    this.started = true;
  }
  stop(time: number) {
    if (!this.started) throw new DOMException('Call start before stop', 'InvalidStateError');
    this.stops.push(time);
  }
}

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
  createWaveShaper = () => this.make('shaper');
  createBuffer = () => ({ copyToChannel: () => {} });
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
