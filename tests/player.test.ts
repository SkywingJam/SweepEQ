import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_VOLUME } from '../src/audio/engine';
import type { Program } from '../src/audio/player';
import { firstSection, MIN_SECTION, moveSection } from '../src/lib/useTrack';
import { fakeBuffer, fakePlayer } from './helpers/audio';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const program = (seconds = 4, loop = true): Program => ({
  buffer: fakeBuffer(1, 8000 * seconds, 8000),
  loop,
  versions: [
    { id: 'original', bands: [], live: [], gain: 0 },
    { id: 'voiced', bands: [{ type: 'LSC', freq: 100, gain: 6, q: 0.7 }], live: [], gain: -20 },
  ],
});
const start = (loaded = program()) => {
  const { player, contexts } = fakePlayer();
  player.setProgram(loaded);
  player.play();
  return { player, ctx: contexts[0]! };
};

describe('MusicPlayer', () => {
  it('creates nothing until it plays, and then starts at the low default volume', () => {
    const { player, contexts } = fakePlayer();
    player.play();
    player.pause();
    expect(contexts).toHaveLength(0);
    player.setProgram(program());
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
    player.setProgram(program());
    expect(ctx.of('buffer')[1]!.offset).toBeCloseTo(3);
    player.setProgram(program(2), 0);
    expect(ctx.of('buffer')[2]!.offset).toBe(0);
    player.setProgram(null);
    expect(player.getState().playing).toBe(false);
    expect(ctx.sounding).toHaveLength(0);
  });

  it('plays the first version while the chosen one is missing, and the chosen one once it is there', () => {
    const { player, ctx } = start();
    const [first, second] = program().versions;
    player.select('voiced');
    player.setProgram({ ...program(), versions: [first!] });
    expect(ctx.of('gain').at(-1)!.gain.value).toBe(1);
    player.setVersions([first!, second!]);
    expect(ctx.of('gain').at(-1)!.gain.last).toEqual(['target', 0.1, expect.any(Number)]);
  });

  it('changes filters while the music runs on, and takes the old ones away later', async () => {
    const { player, ctx } = start();
    const [first, second] = program().versions;
    player.select('voiced');
    ctx.currentTime = 1;
    const old = ctx.of('gain').slice(2);
    const filters = ctx.of('iir').length;
    player.setVersions([first!, { ...second!, bands: [{ type: 'LSC', freq: 100, gain: 3, q: 0.7 }], gain: -6 }]);
    const fresh = ctx.of('gain').at(-1)!;
    // One source all along, and a filter only for the version that changed.
    expect(ctx.of('buffer')).toHaveLength(1);
    expect(ctx.of('iir')).toHaveLength(filters + 1);
    expect(ctx.of('gain')).toHaveLength(5);
    // The new one starts unheard, settles, and then both fade at the same moment.
    expect(fresh.gain.value).toBe(0);
    expect(fresh.gain.last![1]).toBeCloseTo(0.501, 3);
    expect(old[1]!.gain.last![1]).toBe(0);
    expect(fresh.gain.last![2]).toBe(old[1]!.gain.last![2]);
    expect(fresh.gain.last![2]).toBeGreaterThan(1);
    const source = ctx.of('buffer')[0]!;
    expect(source.outputs).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(1000);
    expect(source.outputs).toHaveLength(2);
    expect(player.position()).toBeCloseTo(1);
  });

  it('moves the gains of live bands without touching the graph', () => {
    const { player, ctx } = start();
    const [first, second] = program().versions;
    const live = (gain: number) => [{ ...second!, live: [{ type: 'HSC' as const, freq: 8000, gain, q: 0.7 }] }];
    player.setVersions([first!, ...live(0)]);
    const made = ctx.nodes.length;
    const links = () => ctx.nodes.reduce((sum, node) => sum + node.outputs.length, 0);
    const before = links();
    player.setVersions([first!, ...live(6)]);
    expect(ctx.nodes).toHaveLength(made);
    expect(links()).toBe(before);
    const targets = ctx.of('gain').flatMap((g) => g.gain.events.filter(([kind]) => kind === 'target').map(([, value]) => value));
    const A = 10 ** (6 / 40);
    expect(targets).toEqual(expect.arrayContaining([A - 1, A * A - 1]));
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

describe('a whole song', () => {
  const song = () => start(program(400, false));

  it('plays past three minutes to its end, stops there and begins again from the start', () => {
    const { player, ctx } = song();
    const [source] = ctx.of('buffer');
    expect(source!.loop).toBe(false);
    for (const at of [179, 181, 399]) {
      ctx.currentTime = at;
      expect(player.position()).toBeCloseTo(at);
      expect(player.getState().playing).toBe(true);
    }
    ctx.currentTime = 400.1;
    expect(player.position()).toBe(400);
    source!.onended!();
    expect(player.getState()).toEqual({ playing: false, failed: false });
    expect(player.position()).toBe(0);
    player.play();
    expect(ctx.of('buffer')[1]!.offset).toBe(0);
  });

  it('moves to another place, and the end of the old source stops nothing', () => {
    const { player, ctx } = song();
    player.seek(350);
    ctx.of('buffer')[0]!.onended!();
    expect(player.getState().playing).toBe(true);
    expect(ctx.of('buffer')[1]!.offset).toBe(350);
    player.pause();
    player.seek(9999);
    expect(player.position()).toBe(400);
    player.seek(-1);
    expect(player.position()).toBe(0);
    expect(player.getState().playing).toBe(false);
  });
});

describe('section', () => {
  it('starts with the whole of a short track and a part of a long one', () => {
    expect(firstSection(12)).toEqual({ from: 0, to: 12 });
    expect(firstSection(240)).toEqual({ from: 80, to: 100 });
    expect(firstSection(31).to).toBeLessThanOrEqual(31);
  });
  it('stays long enough and inside the track, with no other limit', () => {
    // Far beyond the three minutes that used to be the limit.
    expect(moveSection({ from: 100, to: 120 }, 'from', 0, 600)).toEqual({ from: 0, to: 120 });
    expect(moveSection({ from: 0, to: 120 }, 'to', 600, 600)).toEqual({ from: 0, to: 600 });
    for (const seconds of [1.5, 40, 600]) {
      for (const end of ['from', 'to'] as const) {
        for (const value of [-5, 0, 0.4, 20, seconds - 0.1, seconds, 9999]) {
          const next = moveSection({ from: 0.2, to: 1.4 }, end, value, seconds);
          expect(next.from).toBeGreaterThanOrEqual(0);
          expect(next.to).toBeLessThanOrEqual(seconds);
          expect(next.to - next.from).toBeGreaterThanOrEqual(MIN_SECTION - 1e-9);
        }
      }
    }
  });
});
