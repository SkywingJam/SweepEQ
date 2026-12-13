import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_VOLUME } from '../src/audio/engine';
import type { Program } from '../src/audio/player';
import { firstSection, MAX_SECTION, MIN_SECTION, moveSection } from '../src/lib/useTrack';
import { fakePlayer } from './helpers/audio';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const program = (seconds = 4): Program => ({
  channels: [new Float32Array(8000 * seconds)],
  sampleRate: 8000,
  versions: [
    { id: 'original', bands: [], gain: 0 },
    { id: 'voiced', bands: [{ type: 'LSC', freq: 100, gain: 6, q: 0.7 }], gain: -20 },
  ],
});
const start = () => {
  const { player, contexts } = fakePlayer();
  player.setProgram(program(), true);
  player.play();
  return { player, ctx: contexts[0]! };
};

describe('MusicPlayer', () => {
  it('creates nothing until it plays, and then starts at the low default volume', () => {
    const { player, contexts } = fakePlayer();
    player.play();
    player.pause();
    expect(contexts).toHaveLength(0);
    player.setProgram(program(), true);
    expect(contexts).toHaveLength(0);
    player.play();
    const [master, env] = contexts[0]!.of('gain');
    expect(master!.gain.value).toBe(DEFAULT_VOLUME);
    expect(env!.gain.events[0]).toEqual(['set', 0, 0]);
  });

  it('runs all versions from one looping source and lets one through', () => {
    const { player, ctx } = start();
    expect(ctx.of('buffer')).toHaveLength(1);
    expect(ctx.of('buffer')[0]!.loop).toBe(true);
    const gates = ctx.of('gain').slice(2);
    expect(gates.map((g) => g.gain.value)).toEqual([1, 0]);
    player.select('voiced');
    expect(gates.map((g) => g.gain.last![1])).toEqual([0, 0.1]);
    expect(gates[0]!.gain.last![0]).toBe('target');
    // No new source: the music has not moved.
    expect(ctx.of('buffer')).toHaveLength(1);
  });

  it('wraps its position, and carries on where it was paused', () => {
    const { player, ctx } = start();
    ctx.currentTime = 5.5;
    expect(player.position()).toBeCloseTo(1.5);
    player.pause();
    ctx.currentTime = 9;
    expect(player.position()).toBeCloseTo(1.5);
    player.play();
    expect(ctx.of('buffer')[1]!.offset).toBeCloseTo(1.5);
    player.play(0);
    expect(ctx.of('buffer')[2]!.offset).toBe(0);
    expect(ctx.sounding).toHaveLength(1);
  });

  it('keeps the place for new versions and starts over for a new section', () => {
    const { player, ctx } = start();
    ctx.currentTime = 3;
    player.setProgram(program(), false);
    expect(ctx.of('buffer')[1]!.offset).toBeCloseTo(3);
    player.setProgram(program(2), true);
    expect(ctx.of('buffer')[2]!.offset).toBe(0);
    player.setProgram(null, true);
    expect(player.getState().playing).toBe(false);
    expect(ctx.sounding).toHaveLength(0);
  });

  it('falls back to the first version when the chosen one is gone', () => {
    const { player, ctx } = start();
    player.select('voiced');
    player.setProgram({ ...program(), versions: program().versions.slice(0, 1) }, false);
    expect(ctx.of('gain').at(-1)!.gain.value).toBe(1);
  });

  it('pauses for a phone call and reports a refused start', async () => {
    const { player, ctx } = start();
    ctx.state = 'interrupted';
    ctx.onstatechange!();
    expect(player.getState().playing).toBe(false);
    ctx.resume.mockRejectedValueOnce(new Error('refused'));
    player.play();
    await vi.advanceTimersByTimeAsync(0);
    expect(player.getState()).toEqual({ playing: false, failed: true });
    expect(ctx.sounding).toHaveLength(0);
  });
});

describe('section', () => {
  it('starts with the whole of a short track and a part of a long one', () => {
    expect(firstSection(12)).toEqual({ from: 0, to: 12 });
    expect(firstSection(240)).toEqual({ from: 80, to: 100 });
    expect(firstSection(31).to).toBeLessThanOrEqual(31);
  });
  it('keeps its length within the limits and inside the track', () => {
    for (const seconds of [1.5, 40, 600]) {
      for (const end of ['from', 'to'] as const) {
        for (const value of [-5, 0, 0.4, 20, seconds - 0.1, seconds, 9999]) {
          const next = moveSection({ from: 0.2, to: 1.4 }, end, value, seconds);
          expect(next.from).toBeGreaterThanOrEqual(0);
          expect(next.to).toBeLessThanOrEqual(seconds);
          expect(next.to - next.from).toBeGreaterThanOrEqual(MIN_SECTION - 1e-9);
          expect(next.to - next.from).toBeLessThanOrEqual(MAX_SECTION + 1e-9);
        }
      }
    }
  });
});
