import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ceilingCurve, DEFAULT_VOLUME, NOISE_LEVEL, sweepSecondsFrom, SWEEP_SECONDS, TONE_LEVEL } from '../src/audio/engine';
import type { Band } from '../src/dsp/bands';
import { fakeEngine } from './helpers/audio';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const bands: Band[] = [
  { type: 'PK', freq: 1000, gain: 2, q: 1 },
  { type: 'PK', freq: 5000, gain: -3, q: 4 },
];

describe('AudioEngine', () => {
  it('creates no audio context until something is played', () => {
    const { engine, contexts } = fakeEngine();
    engine.setVolume(0.5);
    engine.setFrequency(1000);
    engine.stop();
    expect(contexts).toHaveLength(0);
  });

  it('starts quiet and fades in', () => {
    const { engine, contexts } = fakeEngine();
    engine.playTone(1000);
    const [master, env] = contexts[0]!.of('gain');
    expect(DEFAULT_VOLUME).toBeLessThanOrEqual(0.1);
    expect(master!.gain.value).toBe(DEFAULT_VOLUME);
    expect(env!.gain.events).toEqual([['set', 0, 0], ['target', TONE_LEVEL, 0]]);
    expect(contexts[0]!.resume).toHaveBeenCalled();
    expect(engine.getState()).toEqual({ mode: 'tone', failed: false });
  });

  it('plays one sound at a time', () => {
    const { engine, contexts } = fakeEngine();
    engine.playTone(1000);
    engine.playSweep(20);
    engine.playNoise(bands, 1);
    const ctx = contexts[0]!;
    expect(contexts).toHaveLength(1);
    expect(ctx.sounding.map((n) => n.kind)).toEqual(['buffer']);
    for (const osc of ctx.of('oscillator')) expect(osc.outputs[0]!.gain.last).toEqual(['target', 0, 0]);
    engine.stop();
    expect(ctx.sounding).toEqual([]);
    expect(engine.getState().mode).toBe('idle');
  });

  it('sweeps on the audio clock and finishes by itself', async () => {
    const { engine, contexts } = fakeEngine();
    engine.playSweep(20);
    const ctx = contexts[0]!;
    await Promise.resolve();
    const osc = ctx.of('oscillator')[0]!;
    expect(osc.frequency.last).toEqual(['ramp', 20000, SWEEP_SECONDS]);
    expect(osc.stops[0]).toBeGreaterThan(SWEEP_SECONDS);
    expect(engine.sweepPosition()).toBeCloseTo(20);
    ctx.currentTime = 5;
    expect(engine.sweepPosition()).toBeCloseTo(Math.sqrt(20 * 20000), 3);
    ctx.currentTime = 99;
    expect(engine.sweepPosition()).toBeCloseTo(20000, 3);
    const changes = vi.fn();
    engine.subscribe(changes);
    osc.onended!();
    expect(changes).toHaveBeenCalledTimes(1);
    expect(engine.getState().mode).toBe('idle');
    expect(engine.sweepPosition()).toBeNull();
  });

  it('keeps the sweep speed when starting part way, and wraps at the top', () => {
    expect(sweepSecondsFrom(20)).toBeCloseTo(10);
    expect(sweepSecondsFrom(2000)).toBeCloseTo(10 / 3);
    const { engine, contexts } = fakeEngine();
    engine.playSweep(20000);
    expect(contexts[0]!.of('oscillator')[0]!.frequency.events[1]).toEqual(['set', 20, 0]);
  });

  it('ignores the end of a sound that was already replaced', () => {
    const { engine, contexts } = fakeEngine();
    engine.playSweep(20);
    const first = contexts[0]!.of('oscillator')[0]!;
    engine.playTone(500);
    first.onended!();
    expect(engine.getState().mode).toBe('tone');
  });

  it('runs noise through every band and changes only the active one', () => {
    const { engine, contexts } = fakeEngine();
    engine.playNoise(bands, 1);
    const [first, second, focus] = contexts[0]!.of('filter');
    expect([first!.gain.value, second!.gain.value]).toEqual([2, -3]);
    expect([focus!.type, focus!.frequency.value, focus!.Q.value]).toEqual(['bandpass', 5000, 0.5]);
    expect(focus!.outputs[0]!.gain.last![1]).toBe(NOISE_LEVEL);
    engine.setActiveGain(7);
    expect(second!.gain.last![1]).toBe(7);
    expect(first!.gain.events).toEqual([]);
  });

  it('clamps volume and tone frequency', () => {
    const { engine, contexts } = fakeEngine();
    engine.playTone(1000);
    engine.setVolume(7);
    engine.setFrequency(90000);
    expect(contexts[0]!.of('gain')[0]!.gain.last![1]).toBe(1);
    expect(contexts[0]!.of('oscillator')[0]!.frequency.last![1]).toBe(20000);
  });

  it('suspends the context once idle, but not if playback resumes first', async () => {
    const { engine, contexts } = fakeEngine();
    engine.playTone(1000);
    await Promise.resolve();
    engine.stop();
    engine.playTone(1000);
    vi.advanceTimersByTime(2000);
    expect(contexts[0]!.suspend).not.toHaveBeenCalled();
    engine.stop();
    vi.advanceTimersByTime(2000);
    expect(contexts[0]!.suspend).toHaveBeenCalledTimes(1);
  });

  it('stops when the system takes the audio device away', () => {
    const { engine, contexts } = fakeEngine();
    engine.playTone(1000);
    contexts[0]!.state = 'interrupted';
    contexts[0]!.onstatechange!();
    expect(engine.getState().mode).toBe('idle');
  });

  it('reports a refused start and recovers on the next try', async () => {
    const { engine, contexts } = fakeEngine();
    engine.playTone(1000);
    const ctx = contexts[0]!;
    engine.stop();
    ctx.state = 'suspended';
    ctx.resume.mockRejectedValueOnce(new Error('refused'));
    engine.playTone(1000);
    await vi.advanceTimersByTimeAsync(0);
    expect(engine.getState()).toEqual({ mode: 'idle', failed: true });
    expect(ctx.sounding).toEqual([]);
    engine.playTone(1000);
    expect(engine.getState()).toEqual({ mode: 'tone', failed: false });
  });
});

it('keeps normal levels linear and never exceeds the ceiling', () => {
  const curve = ceilingCurve();
  const at = (x: number) => curve[Math.round(((x + 1) / 2) * (curve.length - 1))]!;
  expect(at(0)).toBe(0);
  expect(at(0.25)).toBeCloseTo(0.25, 6);
  expect(at(-0.25)).toBeCloseTo(-0.25, 6);
  expect(Math.max(...curve)).toBeLessThanOrEqual(0.6);
  expect(Math.min(...curve)).toBeGreaterThanOrEqual(-0.6);
  for (let i = 1; i < curve.length; i++) expect(curve[i]).toBeGreaterThan(curve[i - 1]!);
});
