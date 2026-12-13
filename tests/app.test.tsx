import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { parseApo } from '../src/dsp/apo';
import { compress } from '../src/dsp/compress';
import { fitError } from '../src/dsp/response';
import type { VoicingId } from '../src/dsp/voicing';
import type { WorkerReply, WorkerRequest } from '../src/dsp/compress.worker';
import { DICTS } from '../src/lib/i18n';
import { fakeEngine } from './helpers/audio';

/** Runs the real fit in place of the browser's worker. */
class FakeWorker {
  static mode: 'work' | 'crash' | 'hang' = 'work';
  static created = 0;
  static terminated = 0;
  onmessage: ((event: { data: WorkerReply }) => void) | null = null;
  onerror: (() => void) | null = null;
  onmessageerror: (() => void) | null = null;
  private dead = false;
  constructor() {
    FakeWorker.created++;
  }
  postMessage({ bands, options }: WorkerRequest) {
    const { mode } = FakeWorker;
    setTimeout(() => {
      if (this.dead || mode === 'hang') return;
      if (mode === 'crash') this.onerror?.();
      else this.onmessage?.({ data: { ok: true, result: compress(bands, options) } });
    });
  }
  terminate() {
    this.dead = true;
    FakeWorker.terminated++;
  }
}

const t = DICTS.en;
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const click = (name: string | RegExp) => fireEvent.click(button(name));
const exported = () => document.querySelector('section:not([hidden]) .export pre')!.textContent!;

function open({ guide = false } = {}) {
  if (!guide) {
    localStorage.setItem('sweepeq:guide-sweep', 'seen');
    localStorage.setItem('sweepeq:guide-tune', 'seen');
  }
  const { engine, contexts } = fakeEngine();
  render(<App createEngine={() => engine} />);
  return { engine, contexts };
}

const playheadTo = (freq: number) => {
  const slider = screen.getByRole('slider', { name: t.sweep.position });
  fireEvent.keyDown(slider, { key: 'Home' });
  for (let i = 0; i < Math.round(Math.log2(freq / 20) * 48); i++) fireEvent.keyDown(slider, { key: 'ArrowRight' });
};

beforeEach(() => {
  localStorage.clear();
  Object.assign(FakeWorker, { mode: 'work', created: 0, terminated: 0 });
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('fetch', vi.fn());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('listening test', () => {
  it('goes from marks to blind gains to a compressed EQ', async () => {
    const { engine, contexts } = open();
    expect(button(t.sweep.next)).toHaveProperty('disabled', true);

    playheadTo(1000);
    fireEvent.keyDown(window, { key: 'a' });
    playheadTo(4000);
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    playheadTo(7000);
    click(new RegExp(`^${t.markers.peak}`));
    expect(screen.getAllByRole('listitem')).toHaveLength(2);

    click(t.sweep.next);
    expect(screen.getByText(t.tune.progress(1, 2))).toBeTruthy();
    const slider = screen.getByRole('slider', { name: t.tune.slider });
    expect(contexts).toHaveLength(0);

    click(t.tune.play);
    expect(engine.getState().mode).toBe('noise');
    fireEvent.change(slider, { target: { value: '-5' } });
    click(t.tune.next);
    expect(engine.getState().mode).toBe('noise');
    expect(contexts[0]!.sounding).toHaveLength(1);
    fireEvent.change(slider, { target: { value: '-5' } });
    click(t.tune.finish);
    expect(engine.getState().mode).toBe('idle');

    const { bands } = parseApo(exported());
    expect(bands.map((b) => [Math.round(b.freq / 100), b.gain, b.q])).toEqual([
      [20, -5, 0.67],
      [70, -5, 6],
    ]);

    click(t.tune.compress(5));
    await waitFor(() => expect(screen.getByText(new RegExp(t.compress.unchanged))).toBeTruthy());
    expect(parseApo(exported()).bands).toHaveLength(2);
  });

  it('averages a second pass and keeps the first one if you turn back', () => {
    open();
    playheadTo(3000);
    fireEvent.keyDown(window, { key: 'w' });
    click(t.sweep.next);
    const measure = (gain: string) => {
      fireEvent.change(screen.getByRole('slider', { name: t.tune.slider }), { target: { value: gain } });
      click(t.tune.finish);
    };
    measure('-4');
    click(t.tune.again);
    click(t.tune.back);
    expect(parseApo(exported()).bands[0]!.gain).toBe(-4);
    click(t.tune.again);
    measure('-6');
    expect(parseApo(exported()).bands[0]!.gain).toBe(-5);
  });

  it('explains an unfinished mark instead of moving on, and undoes it', () => {
    open();
    fireEvent.keyDown(window, { key: 'a' });
    click(new RegExp(t.steps.tune));
    expect(screen.getByRole('alert').textContent).toBe(t.sweep.errors.incomplete(1));
    click(t.sweep.undo);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText(t.sweep.empty)).toBeTruthy();
  });

  it('edits a mark by typing and leaves shortcuts alone while typing', () => {
    open();
    fireEvent.keyDown(window, { key: 'w' });
    const input = screen.getByRole('textbox', { name: t.sweep.markerFreq(t.markers.peak, 1) });
    fireEvent.keyDown(input, { key: 'a' });
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    for (const [typed, shown] of [['3500', '3500'], ['99999', '20000'], ['abc', '20000']] as const) {
      fireEvent.change(input, { target: { value: typed } });
      fireEvent.blur(input);
      expect((input as HTMLInputElement).value).toBe(shown);
    }
  });

  it('holds a tone while dragging through a sweep and then carries on', () => {
    const { engine, contexts } = open();
    click(t.sweep.play);
    expect(engine.getState().mode).toBe('sweep');
    const track = document.querySelector('.track')!;
    const pointer = { pointerId: 1, button: 0, clientX: 0 };
    fireEvent.pointerDown(track, pointer);
    expect(engine.getState().mode).toBe('tone');
    expect(button(t.sweep.stop)).toBeTruthy();
    fireEvent.pointerUp(track, pointer);
    expect(engine.getState().mode).toBe('sweep');

    // Losing the window mid-drag must not start the sound again on release.
    fireEvent.pointerDown(track, pointer);
    fireEvent.blur(window);
    fireEvent.pointerUp(track, pointer);
    expect(engine.getState().mode).toBe('idle');
    expect(contexts[0]!.sounding).toEqual([]);
  });
});

describe('sound safety', () => {
  it('is silent on arrival and stops on blur, hiding, step changes and help', () => {
    const { engine, contexts } = open();
    expect(contexts).toHaveLength(0);
    const stops: [string, () => void][] = [
      ['blur', () => fireEvent.blur(window)],
      ['pagehide', () => fireEvent(window, new Event('pagehide'))],
      [
        'hidden',
        () => {
          const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
          fireEvent(document, new Event('visibilitychange'));
          hidden.mockRestore();
        },
      ],
      ['step', () => click(new RegExp(t.steps.compress))],
      ['help', () => click(t.help)],
    ];
    for (const [name, stop] of stops) {
      fireEvent.click(screen.getAllByRole('button', { name: new RegExp(t.steps.sweep) })[0]!);
      click(t.sweep.tone);
      expect(engine.getState().mode, name).toBe('tone');
      stop();
      expect(engine.getState().mode, name).toBe('idle');
    }
  });

  it('starts at ten percent volume', () => {
    open();
    const volume = screen.getByRole('slider', { name: new RegExp(t.volume) }) as HTMLInputElement;
    expect(volume.value).toBe('0.1');
  });
});

describe('voicing', () => {
  const step = (name: string) =>
    fireEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name: new RegExp(name) }));
  const slide = (id: VoicingId, value: string) =>
    fireEvent.change(screen.getByRole('slider', { name: t.voicing.controls[id].name }), { target: { value } });

  it('sits between tuning and compression and reaches the fitted result', async () => {
    open();
    playheadTo(3000);
    fireEvent.keyDown(window, { key: 'w' });
    click(t.sweep.next);
    fireEvent.change(screen.getByRole('slider', { name: t.tune.slider }), { target: { value: '-4' } });
    click(t.tune.finish);
    click(t.tune.voicing);
    expect(screen.getByText(t.voicing.base.tuned(1))).toBeTruthy();
    expect(parseApo(exported()).bands).toHaveLength(1);

    slide('bass', '3');
    slide('warmth', '2');
    expect(parseApo(exported()).bands.map((b) => [b.type, b.freq, b.gain])).toEqual([
      ['PK', expect.any(Number), -4],
      ['LSC', 100, 3],
      ['LSC', 1000, 1],
      ['HSC', 1000, -1],
    ]);
    const voiced = parseApo(exported()).bands;

    click(t.tune.compress(5));
    await waitFor(() => expect(parseApo(exported()).bands).toHaveLength(4));
    expect(fitError(voiced, parseApo(exported()).bands).max).toBeLessThan(0.01);
    expect(screen.getByText('Temperature +2.0 · Bass +3.0')).toBeTruthy();

    // A changed voicing is a different curve, so the old result has to go.
    click(t.compress.editVoicing);
    slide('stage', '4');
    step(t.steps.compress);
    expect(document.querySelector('section:not([hidden]) .export')).toBeNull();
    click(t.compress.fewer);
    click(t.compress.run(4));
    await waitFor(() => expect(parseApo(exported()).bands).toHaveLength(4));
    expect(parseApo(exported()).bands[0]).toMatchObject({ type: 'LSC', freq: 100, gain: 3 });
  });

  it('works on its own from a flat curve and resets to nothing', () => {
    open();
    step(t.steps.voicing);
    expect(screen.getByText(t.voicing.base.flat(0))).toBeTruthy();
    expect(button(t.tune.compress(5))).toHaveProperty('disabled', true);
    slide('treble', '-2.5');
    expect(parseApo(exported()).bands).toEqual([{ type: 'HSC', freq: 8000, gain: -2.5, q: 0.7 }]);
    click(t.voicing.reset);
    expect(document.querySelector('section:not([hidden]) .export')).toBeNull();
    expect(button(t.tune.compress(5))).toHaveProperty('disabled', true);
  });

  it('applies to pasted text, and waits while that text has errors', () => {
    open();
    click(t.sweep.skip);
    const text = screen.getByRole('textbox', { name: t.compress.textLabel });
    fireEvent.change(text, { target: { value: 'Filter 1: ON PK Fc 1000 Hz Gain -3 dB Q 1' } });
    click(t.compress.editVoicing);
    slide('stage', '2');
    expect(screen.getByText(t.voicing.base.paste(1))).toBeTruthy();
    expect(parseApo(exported()).bands.map((b) => b.gain)).toEqual([-3, -2]);
    fireEvent.change(text, { target: { value: 'Filter 1: ON PK Fc oops' } });
    expect(screen.getByText(t.voicing.blocked)).toBeTruthy();
    expect(button(t.tune.compress(5))).toHaveProperty('disabled', true);
    step(t.steps.compress);
    expect(button(t.compress.run(5))).toHaveProperty('disabled', true);
  });
});

describe('compressing pasted text', () => {
  const start = () => {
    open();
    click(t.sweep.skip);
    click(t.compress.example);
  };
  const paste = (value: string) =>
    fireEvent.change(screen.getByRole('textbox', { name: t.compress.textLabel }), { target: { value } });

  it('fits the example, refits when options change, and shows either curve', async () => {
    start();
    click(t.compress.run(5));
    await waitFor(() => expect(parseApo(exported()).bands).toHaveLength(5));
    expect(parseApo(exported()).bands[0]).toMatchObject({ type: 'LSC', freq: 100, gain: 4 });
    expect(exported()).toMatch(/^Preamp: -\d/);
    const curves = () => [...document.querySelectorAll('section:not([hidden]) .curve')].map((c) => c.classList[1]);
    expect(curves()).toEqual(['original', 'compressed']);
    fireEvent.click(screen.getByRole('radio', { name: t.chart.compressed }));
    expect(curves()).toEqual(['compressed']);
    expect(document.querySelector('section:not([hidden]) .curve')!.getAttribute('d')).not.toMatch(/NaN|Infinity/);

    const before = exported();
    click(t.compress.fewer);
    await waitFor(() => expect(parseApo(exported()).bands).toHaveLength(4));
    expect(exported()).not.toBe(before);
    fireEvent.click(screen.getByRole('radio', { name: t.compress.modes.tone.name }));
    await waitFor(() => expect(button(t.compress.run(4))).toHaveProperty('disabled', false));
    expect(FakeWorker.created).toBe(3);
    expect(FakeWorker.terminated).toBe(3);
  });

  it('drops the result as soon as the text no longer matches it', async () => {
    start();
    click(t.compress.run(5));
    await waitFor(() => exported());
    paste('Filter 1: ON PK Fc 1000 Hz Gain -3 dB Q 1');
    expect(document.querySelector('section:not([hidden]) .export')).toBeNull();
  });

  it('blocks text it cannot fully read and names the line', () => {
    open();
    click(t.sweep.skip);
    paste('Filter 1: ON PK Fc 1000 Hz Gain -3 dB Q 1\nFilter 2: ON LS Fc 100 Hz Gain 3 dB');
    expect(screen.getByText(t.compress.issue(2, 'unsupportedType'))).toBeTruthy();
    expect(button(t.compress.run(5))).toHaveProperty('disabled', true);
  });

  it('offers a retry after a crash', async () => {
    start();
    FakeWorker.mode = 'crash';
    click(t.compress.run(5));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain(t.compress.failed));
    FakeWorker.mode = 'work';
    click(t.compress.retry);
    await waitFor(() => expect(parseApo(exported()).bands).toHaveLength(5));
  });

  it('gives up on a fit that hangs', () => {
    vi.useFakeTimers();
    try {
      start();
      FakeWorker.mode = 'hang';
      click(t.compress.run(5));
      act(() => void vi.advanceTimersByTime(30001));
      expect(screen.getByRole('alert').textContent).toContain(t.compress.timeout);
      expect(FakeWorker.terminated).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('copies the exported text', async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    start();
    click(t.compress.run(5));
    await waitFor(() => exported());
    click(t.export.copy);
    await waitFor(() => expect(button(t.export.copied)).toBeTruthy());
    expect(writeText).toHaveBeenCalledWith(exported());
    Reflect.deleteProperty(navigator, 'clipboard');
  });
});

describe('page', () => {
  it('opens the guide once, with the page behind it out of reach', () => {
    open({ guide: true });
    const dialog = screen.getByRole('dialog');
    expect(document.querySelector('.app')!.hasAttribute('inert')).toBe(true);
    fireEvent.keyDown(window, { key: 'w' });
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: t.sweep.guide.start }));
    expect(screen.queryByRole('dialog')).toBeNull();
    cleanup();
    render(<App createEngine={() => fakeEngine().engine} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('switches language and theme and remembers both', () => {
    open();
    const theme = document.documentElement.dataset.theme;
    click(t.theme.toDark);
    expect(document.documentElement.dataset.theme).not.toBe(theme);
    click(t.otherLang.aria);
    expect(screen.getByText(DICTS.zh.sweep.title)).toBeTruthy();
    expect(document.documentElement.lang).toBe('zh-CN');
    cleanup();
    open();
    expect(screen.getByText(DICTS.zh.sweep.title)).toBeTruthy();
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('stores display choices only and never calls the network', async () => {
    open();
    playheadTo(3000);
    fireEvent.keyDown(window, { key: 'w' });
    click(t.sweep.skip);
    click(t.compress.example);
    click(t.compress.run(5));
    await waitFor(() => exported());
    click(t.theme.toDark);
    click(t.otherLang.aria);
    expect(Object.keys(localStorage).sort()).toEqual([
      'sweepeq:guide-sweep',
      'sweepeq:guide-tune',
      'sweepeq:lang',
      'sweepeq:theme',
    ]);
    expect(Object.values(localStorage).sort()).toEqual(['dark', 'seen', 'seen', 'zh']);
    expect(sessionStorage).toHaveLength(0);
    expect(fetch).not.toHaveBeenCalled();
  });
});

it('fills in every string in both languages', () => {
  const shape = (value: unknown): unknown =>
    value && typeof value === 'object'
      ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shape(v)]))
      : typeof value;
  expect(shape(DICTS.zh)).toEqual(shape(DICTS.en));
  expect(JSON.stringify([DICTS.zh, DICTS.en])).not.toContain('""');
});
