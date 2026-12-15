import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MusicPlayer } from '../src/audio/player';
import { allOf, type Band } from '../src/dsp/bands';
import { DICTS } from '../src/lib/i18n';
import { STORE_KEY } from '../src/lib/store';
import { MAX_FILE_BYTES } from '../src/lib/useTrack';
import { button, click, FakeWorker, open, setUp, visit } from './helpers/app';
import { fakeBuffer, FILE_SECONDS } from './helpers/audio';

const t = DICTS.en;
const m = t.music;
const b = t.blind;
const radio = (name: string | RegExp) => screen.getByRole('radio', { name }) as HTMLInputElement;
const nav = (name: string) =>
  fireEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name }));
const corner = () => screen.queryByRole('region', { name: m.player });
const within_ = () => within(corner()!);
const play = () => within_().getByRole('button', { name: t.play });
const pause = () => within_().getByRole('button', { name: m.pause });
const toggle = () => within_().getByRole('button', { name: /^Switch between/ });
const slow = { timeout: 4000 };
const settled = () => waitFor(() => expect(play()).toHaveProperty('disabled', false), slow);

const choose = (file: File) => {
  const input = screen.getByTestId('music-file');
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  fireEvent.change(input);
};
const song = (name = 'secret-song.mp3', bytes = 8) => new File([new Uint8Array(bytes)], name);
const move = (name: string | RegExp, value: string) => {
  const slider = screen.getByRole('slider', { name });
  fireEvent.input(slider, { target: { value } });
  fireEvent.change(slider);
};
const bass = (value: string) =>
  fireEvent.change(screen.getByRole('slider', { name: new RegExp(t.voicing.controls.bass.name) }), { target: { value } });

/** What the player lets through. */
const heardBy = (player: MusicPlayer) => {
  const inner = player as unknown as {
    audible: string;
    program: { versions: { id: string; gain: number; bands: Band[]; live: Band[] }[] } | null;
  };
  const { gain, ...filters } = inner.program!.versions.find((v) => v.id === inner.audible)!;
  return { gain, bands: allOf(filters) };
};

/** A song and a pasted EQ with ten bands, on the compress tool. */
async function ready() {
  const app = open('#/tools/compress');
  fireEvent.click(radio(t.compress.fromText));
  click(t.compress.example);
  choose(song());
  await settled();
  return { ...app, ctx: app.musicContexts[0]!, latest: () => app.musicContexts[0]!.of('buffer').at(-1)! };
}

beforeEach(setUp);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the player in the corner', () => {
  it('asks for a song only where there is an EQ to hear, and stays away from the test sounds', async () => {
    open('#/');
    expect(corner()).toBeNull();
    for (const [at, shown] of [
      ['#/tools/sweep', false],
      ['#/tools/tune', false],
      ['#/tools/voicing', true],
      ['#/tools/compress', true],
      ['#/tools/blind', false],
      ['#/flow/prep', false],
      ['#/flow/volume', false],
      ['#/flow/voicing', true],
      ['#/flow/slots', true],
    ] as const) {
      visit(at);
      expect(corner() !== null, at).toBe(shown);
    }
    choose(song());
    await settled();
    for (const at of ['#/', '#/flow/prep', '#/tools/blind']) {
      visit(at);
      expect(corner(), at).toBeTruthy();
    }
    for (const at of ['#/flow/volume', '#/tools/sweep']) {
      visit(at);
      expect(corner(), at).toBeNull();
    }
  });

  it('plays on from page to page in one go, and keeps its place through a sweep', async () => {
    const { player, ctx, latest } = await ready();
    fireEvent.click(play());
    const source = latest();
    ctx.currentTime = 7;
    nav(t.tools.voicing.name);
    click('SweepEQ');
    visit('#/flow/voicing');
    visit('#/tools/blind');
    expect(player.getState().playing).toBe(true);
    expect(latest()).toBe(source);
    expect(player.position()).toBeCloseTo(7);
    nav(t.tools.sweep.name);
    expect(player.getState().playing).toBe(false);
    nav(t.tools.compress.name);
    expect(player.getState().playing).toBe(false);
    fireEvent.click(play());
    expect(latest().offset).toBeCloseTo(7);
  });

  it('switches between no EQ and the latest EQ with one button', async () => {
    const { player } = await ready();
    expect(toggle().getAttribute('aria-label')).toBe(m.toggle(m.eqs.corrected));
    expect(heardBy(player).bands).toHaveLength(10);
    fireEvent.click(toggle());
    expect(heardBy(player).bands).toHaveLength(0);
    expect(corner()!.textContent).toContain(m.eqs.original);
    fireEvent.click(toggle());

    // It follows the EQ as it changes.
    click(t.compress.run(5));
    await waitFor(() => expect(heardBy(player).bands).toHaveLength(5), slow);
    expect(corner()!.textContent).toContain(m.eqs.compressed);
    // The compressed one is ahead of the voicing page.
    nav(t.tools.voicing.name);
    expect(heardBy(player).bands).toHaveLength(10);
    click('SweepEQ');
    click(t.home.clear);
    expect(toggle()).toHaveProperty('disabled', true);
    expect(heardBy(player).bands).toHaveLength(0);
  });

  it('lets a slider be heard at once, without starting the music over', async () => {
    const { player, ctx, latest } = await ready();
    nav(t.tools.voicing.name);
    fireEvent.click(play());
    const source = latest();
    const nodes = ctx.nodes.length;
    const measured = FakeWorker.created;
    bass('3');
    await waitFor(() => expect(heardBy(player).bands).toHaveLength(11), { timeout: 200 });
    // This came from the prediction: nothing has been measured yet.
    expect(FakeWorker.created).toBe(measured);
    const guess = heardBy(player).gain;
    bass('6');
    await waitFor(() => expect(heardBy(player).bands.at(-1)!.gain).toBe(6), { timeout: 200 });
    expect(heardBy(player).gain).toBeLessThan(guess);
    const predicted = heardBy(player).gain;
    await waitFor(() => expect(FakeWorker.created).toBe(measured + 1), slow);
    await waitFor(() => expect(heardBy(player).gain).not.toBe(predicted), slow);
    expect(latest()).toBe(source);
    // In Safari every new node would cost some of the music.
    expect(ctx.nodes).toHaveLength(nodes);
    expect(player.getState().playing).toBe(true);
  });

  it('keeps the music out of the storage and off the network', async () => {
    await ready();
    nav(t.tools.voicing.name);
    bass('4');
    expect(localStorage.getItem(STORE_KEY)).toContain('"bass":4');
    expect(JSON.stringify({ ...localStorage })).not.toMatch(/secret|volume/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('pauses when the window loses focus', async () => {
    const { player } = await ready();
    fireEvent.click(play());
    expect(pause()).toBeTruthy();
    fireEvent.blur(window);
    expect(player.getState().playing).toBe(false);
  });

  it('refuses files it cannot use and keeps the one it has', async () => {
    await ready();
    click(m.open);
    choose(song('empty.mp3', 0));
    expect((await screen.findByRole('alert')).textContent).toBe(m.errors.unreadable);
    const big = song('big.wav');
    Object.defineProperty(big, 'size', { value: MAX_FILE_BYTES + 1 });
    choose(big);
    expect(screen.getByRole('alert').textContent).toBe(m.errors.size);
    expect(corner()!.textContent).toContain('secret-song.mp3');
    choose(song('first.mp3'));
    choose(song('second.mp3'));
    await waitFor(() => expect(corner()!.textContent).toContain('second.mp3'));
    expect(screen.queryByRole('alert')).toBeNull();
    click(m.remove);
    expect(button(m.add)).toBeTruthy();
  });
});

describe('the open player', () => {
  it('opens and closes without losing the focus or the music', async () => {
    const { player } = await ready();
    fireEvent.click(play());
    click(m.open);
    expect(document.activeElement).toBe(button(m.close));
    expect(screen.getByText(m.matched)).toBeTruthy();
    expect(corner()!.textContent).not.toMatch(/LUFS|dBFS/);
    fireEvent.keyDown(button(m.close), { key: 'Escape' });
    expect(document.activeElement).toBe(button(m.open));
    expect(player.getState().playing).toBe(true);
  });

  it('changes between the song and a loop at the same moment', async () => {
    const { latest, player } = await ready();
    click(m.open);
    expect(radio(m.whole).checked).toBe(true);
    expect(Number((screen.getByRole('slider', { name: m.position }) as HTMLInputElement).max)).toBe(FILE_SECONDS);
    fireEvent.click(play());
    expect([latest().loop, latest().offset]).toEqual([false, 0]);
    // Nothing moves until the slider is let go.
    fireEvent.input(screen.getByRole('slider', { name: m.position }), { target: { value: '15' } });
    expect(latest().offset).toBe(0);
    fireEvent.change(screen.getByRole('slider', { name: m.position }));
    expect(latest().offset).toBe(15);

    // The section runs from 13 to 33 seconds, so 15 is inside.
    fireEvent.click(radio(m.loop));
    await waitFor(() => expect(latest().loop).toBe(true), slow);
    expect(latest().offset).toBeCloseTo(2);
    const measured = FakeWorker.created;
    fireEvent.click(radio(m.whole));
    await waitFor(() => expect(latest().loop).toBe(false), slow);
    expect(latest().offset).toBeCloseTo(15);
    // The song had been measured before.
    expect(FakeWorker.created).toBe(measured);
    expect(player.getState().playing).toBe(true);

    // While nothing plays, each of them starts from its beginning.
    fireEvent.click(pause());
    fireEvent.click(radio(m.loop));
    expect(play()).toHaveProperty('disabled', true);
    await settled();
    fireEvent.click(play());
    expect([latest().loop, latest().offset]).toEqual([true, 0]);
    move(new RegExp(`^${m.from}`), '20');
    await waitFor(() => expect(latest().buffer).toHaveProperty('duration', 13), slow);
  });

  it('stays at its moment when the loop is undone before it is ready', async () => {
    const { latest, player } = await ready();
    click(m.open);
    fireEvent.click(play());
    move(m.position, '15');
    const source = latest();
    fireEvent.click(radio(m.loop));
    fireEvent.click(radio(m.whole));
    // Long enough for the song to be handed over again, had it been taken for a new one.
    await act(() => new Promise((resolve) => setTimeout(resolve, 400)));
    expect(latest()).toBe(source);
    expect(player.position()).toBeCloseTo(15);
  });

  it('compares any two EQs, and simply disables what does not exist', async () => {
    const { player } = await ready();
    nav(t.tools.voicing.name);
    bass('5');
    click(m.open);
    const [a, second] = screen.getAllByRole('combobox') as [HTMLSelectElement, HTMLSelectElement];
    expect([...a.options].filter((o) => o.disabled).map((o) => o.text)).toEqual([m.eqs.compressed]);
    fireEvent.change(a, { target: { value: 'corrected' } });
    fireEvent.change(second, { target: { value: 'voiced' } });
    fireEvent.click(radio(/^A/));
    await waitFor(() => expect(heardBy(player).bands).toHaveLength(10));
    fireEvent.click(radio(/^B/));
    expect(heardBy(player).bands).toHaveLength(11);
  });

  it('reports a failed measurement and a loop that does not fit into memory', async () => {
    FakeWorker.mode = 'crash';
    const { player } = open('#/tools/voicing');
    choose(song());
    await waitFor(() => expect(corner()!.textContent).toContain(m.measureFailed), slow);
    expect(play()).toHaveProperty('disabled', true);
    FakeWorker.mode = 'work';
    click(m.open);
    click(t.compress.retry);
    await settled();
    const cut = vi.spyOn(player, 'cut').mockImplementation(() => {
      throw new RangeError('Array buffer allocation failed');
    });
    fireEvent.click(radio(m.loop));
    expect(await screen.findByText(m.measureFailed, { exact: false }, slow)).toBeTruthy();
    fireEvent.click(radio(m.whole));
    await settled();
    cut.mockRestore();
    fireEvent.click(radio(m.loop));
    await settled();
  });
});

describe('the blind test', () => {
  const hearBoth = () => {
    click(b.play('A'));
    click(b.play('B'));
  };
  const start = async () => {
    await waitFor(() => expect(button(b.start(8))).toHaveProperty('disabled', false), slow);
    click(b.start(8));
  };

  it('starts with a song and two different EQs', async () => {
    open('#/tools/blind');
    expect(button(m.choose)).toBeTruthy();
    choose(song());
    await settled();
    expect(button(b.start(8))).toHaveProperty('disabled', true);
    expect(screen.getByText(b.missing)).toBeTruthy();
    fireEvent.change(screen.getByRole('combobox', { name: b.second }), { target: { value: 'original' } });
    expect(screen.getByText(b.same)).toBeTruthy();
    expect(button(b.start(8))).toHaveProperty('disabled', true);
  });

  it('hides everything that gives an answer away, and finds the one that was preferred', async () => {
    const { player } = await ready();
    nav(t.tools.blind.name);
    await start();
    expect(corner()).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByRole('main').textContent).not.toMatch(new RegExp(`${m.eqs.corrected}|${m.eqs.original}`));
    for (let i = 0; i < 8; i++) {
      expect(screen.getByText(b.round(i + 1, 8))).toBeTruthy();
      expect(button(b.prefer('A'))).toHaveProperty('disabled', true);
      hearBoth();
      // B plays now, so its filters say which one it is. One vote goes the other way.
      const isEq = heardBy(player).bands.length > 0;
      click(b.prefer((i === 2 ? !isEq : isEq) ? 'B' : 'A'));
    }
    expect(player.getState().playing).toBe(false);
    expect(screen.getByRole('status').textContent).toBe(b.clear(m.eqs.corrected, 7, 8));
    expect(corner()).toBeTruthy();
    click(b.again);
    expect(screen.getByText(b.round(1, 8))).toBeTruthy();
  });

  it('compares two EQs from elsewhere', async () => {
    const { player } = await ready();
    nav(t.tools.blind.name);
    for (const [label, gain] of [[b.first, 3], [b.second, -5]] as const) {
      fireEvent.change(screen.getByRole('combobox', { name: label }), { target: { value: 'paste' } });
      const text = screen.getByRole('textbox', { name: new RegExp(label) });
      fireEvent.change(text, { target: { value: 'Filter 1: ON PK Fc oops' } });
      expect(screen.getByText(b.issues(1))).toBeTruthy();
      expect(button(b.start(8))).toHaveProperty('disabled', true);
      fireEvent.change(text, { target: { value: `Filter 1: ON PK Fc 1000 Hz Gain ${gain} dB Q 1` } });
    }
    await start();
    click(b.play('A'));
    const one = heardBy(player).bands[0]!.gain;
    click(b.play('B'));
    expect(new Set([one, heardBy(player).bands[0]!.gain])).toEqual(new Set([3, -5]));
    // What was pasted here is for this comparison only.
    expect(localStorage.getItem(STORE_KEY)).not.toContain('Fc 1000 Hz Gain 3');
  });

  it('tells two pasted EQs apart in the result, and only there', async () => {
    const { player } = await ready();
    nav(t.tools.blind.name);
    for (const [label, gain] of [[b.first, 3], [b.second, -5]] as const) {
      fireEvent.change(screen.getByRole('combobox', { name: label }), { target: { value: 'paste' } });
      const text = screen.getByRole('textbox', { name: new RegExp(label) });
      fireEvent.change(text, { target: { value: `Filter 1: ON PK Fc 1000 Hz Gain ${gain} dB Q 1` } });
    }
    await start();
    for (let i = 0; i < 8; i++) {
      expect(screen.getByRole('main').textContent).not.toContain(m.eqs.paste);
      hearBoth();
      // B plays now. The first one, with +3 dB, wins every round.
      click(b.prefer(heardBy(player).bands[0]!.gain === 3 ? 'B' : 'A'));
    }
    const [first, second] = [b.which(m.eqs.paste, 0), b.which(m.eqs.paste, 1)];
    expect(screen.getByRole('status').textContent).toBe(b.clear(first, 8, 8));
    expect([...document.querySelectorAll('.stats dt')].map((dt) => dt.textContent)).toEqual([first, second, b.ties]);
  });

  it('starts every round over at the chosen place in the song', async () => {
    const { player, ctx, latest } = await ready();
    click(m.open);
    move(m.position, '12');
    nav(t.tools.blind.name);
    await start();
    fireEvent.keyDown(window, { key: 'a' });
    expect(latest().offset).toBe(12);
    ctx.currentTime = 4;
    fireEvent.keyDown(window, { key: 'b' });
    expect(latest().offset).toBe(12);
    expect(player.position()).toBeCloseTo(16);
    click(b.none);
    expect(latest().offset).toBe(12);
    expect(player.position()).toBeCloseTo(12);
    move(m.position, '20');
    hearBoth();
    click(b.prefer('A'));
    expect(latest().offset).toBe(20);
    // The end of the song ends neither the test nor the round.
    act(() => latest().onended!());
    expect(player.getState().playing).toBe(false);
    expect(screen.getByText(b.round(3, 8))).toBeTruthy();
  });

  it('starts the next round at the same place after a pause', async () => {
    const { ctx, latest } = await ready();
    click(m.open);
    move(m.position, '12');
    nav(t.tools.blind.name);
    await start();
    fireEvent.keyDown(window, { key: 'a' });
    ctx.currentTime = 4;
    fireEvent.keyDown(window, { key: 'b' });
    click(m.pause);
    click(b.none);
    fireEvent.keyDown(window, { key: 'a' });
    expect(latest().offset).toBe(12);
  });

  it('starts a loop paused halfway at its beginning', async () => {
    const { ctx, latest } = await ready();
    click(m.open);
    fireEvent.click(radio(m.loop));
    await settled();
    fireEvent.click(play());
    ctx.currentTime = 5;
    fireEvent.click(pause());
    nav(t.tools.blind.name);
    await start();
    fireEvent.keyDown(window, { key: 'a' });
    expect(latest().loop).toBe(true);
    expect(latest().offset).toBe(0);
  });

  it('starts another run in the same song where the last one did, and in a new song where that is', async () => {
    const { ctx, latest } = await ready();
    click(m.open);
    move(m.position, '20');
    nav(t.tools.blind.name);
    const oneRound = () => {
      fireEvent.keyDown(window, { key: 'a' });
      hearBoth();
      click(b.prefer('A'));
      click(b.stop);
    };
    await start();
    oneRound();
    click(b.again);
    fireEvent.keyDown(window, { key: 'a' });
    expect(latest().offset).toBe(20);
    hearBoth();
    click(b.prefer('A'));
    click(b.stop);

    // A song of ten seconds: the place from the last one is past its end.
    vi.spyOn(ctx as unknown as AudioContext, 'decodeAudioData').mockImplementationOnce(async () => {
      const samples = Float32Array.from({ length: 10 * ctx.sampleRate }, (_, i) => 0.2 * Math.sin(i * 0.31));
      const buffer = fakeBuffer(1, samples.length, ctx.sampleRate);
      buffer.copyToChannel(samples, 0);
      return buffer;
    });
    choose(song('short.mp3'));
    await waitFor(() => expect(corner()!.textContent).toContain('short.mp3'), slow);
    await settled();
    click(b.again);
    fireEvent.keyDown(window, { key: 'a' });
    expect(latest().buffer).toHaveProperty('duration', 10);
    expect(latest().offset).toBe(0);
  });

  it('gives no verdict after a stop, and drops the test when you leave', async () => {
    const { player } = await ready();
    nav(t.tools.blind.name);
    await start();
    click(b.stop);
    await start();
    hearBoth();
    click(b.prefer('A'));
    click(b.stop);
    expect(screen.getByRole('status').textContent).toBe(b.stopped(1));
    click(b.change);
    await start();
    fireEvent.keyDown(window, { key: 'a' });
    expect(player.getState().playing).toBe(true);
    nav(t.tools.compress.name);
    expect(corner()).toBeTruthy();
    // The music of the test goes with it, instead of going on with another EQ.
    expect(player.getState().playing).toBe(false);
    nav(t.tools.blind.name);
    expect(button(b.start(8))).toBeTruthy();
  });

  it('is found at the address of the tool it replaced', () => {
    open('#/tools/listen');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(b.title);
  });
});
