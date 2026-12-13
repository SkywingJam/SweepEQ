import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseApo } from '../src/dsp/apo';
import { DICTS } from '../src/lib/i18n';
import { STORE_KEY } from '../src/lib/store';
import { button, click, FakeWorker, heading, open, setUp, visit } from './helpers/app';

const t = DICTS.en;
const f = t.flow;

beforeEach(setUp);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const primary = () => document.querySelector<HTMLButtonElement>('.flow-foot .btn.primary')!;
const next = () => fireEvent.click(primary());
const chips = () => screen.queryAllByRole('listitem').filter((li) => li.classList.contains('chip'));
const track = () => document.querySelector('.track')!;
const pointer = { pointerId: 1, button: 0, clientX: 0 };
const stored = () => JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null');

/** From the home page through the volume and listening steps to marking. */
function toMark() {
  const opened = open();
  click(t.home.start);
  next();
  click(t.play);
  next();
  click(t.play);
  next();
  expect(heading()).toBe(f.mark.title);
  return opened;
}

describe('guided flow', () => {
  it('keeps Continue disabled until each step has happened', () => {
    open();
    click(t.home.start);
    expect(heading()).toBe(f.prep.title);
    expect(location.hash).toBe('#/flow/prep');
    next();

    expect(heading()).toBe(f.volume.title);
    expect(primary().disabled).toBe(true);
    click(t.play);
    expect(primary().disabled).toBe(false);
    next();

    expect(heading()).toBe(f.listen.title);
    expect(primary().disabled).toBe(true);
    click(t.play);
    expect(primary().disabled).toBe(false);
    next();

    expect(heading()).toBe(f.mark.title);
    expect(primary().disabled).toBe(true);
    click(new RegExp(`^${f.mark.mark}`));
    expect(chips()).toHaveLength(1);
    expect(primary().disabled).toBe(false);
  });

  it('shows the volume slider only on the volume step', () => {
    open('#/flow/prep');
    expect(screen.queryByRole('slider', { name: t.volume })).toBeNull();
    next();
    expect((screen.getByRole('slider', { name: t.volume }) as HTMLInputElement).value).toBe('0.1');
    click(t.play);
    next();
    expect(screen.queryByRole('slider', { name: t.volume })).toBeNull();
  });

  it('plays full-band noise on the volume step and stops on the way out', () => {
    const { engine, contexts } = open('#/flow/volume');
    expect(contexts).toHaveLength(0);
    click(t.play);
    expect(engine.getState().mode).toBe('noise');
    expect(contexts[0]!.of('filter')).toHaveLength(0);
    next();
    expect(engine.getState().mode).toBe('idle');
  });

  it('marks with Space, W and ArrowUp, also with focus on the play or mark button', () => {
    toMark();
    for (const key of [' ', 'w', 'ArrowUp']) fireEvent.keyDown(window, { key });
    expect(chips()).toHaveLength(3);

    const play = button(t.play);
    play.focus();
    expect(fireEvent.keyDown(play, { key: ' ' })).toBe(false);
    expect(fireEvent.keyUp(play, { key: ' ' })).toBe(false);
    expect(chips()).toHaveLength(4);
    const mark = button(new RegExp(`^${f.mark.mark}`));
    fireEvent.keyDown(mark, { key: ' ' });
    expect(chips()).toHaveLength(5);

    // Held keys, other buttons, typing and region keys do not mark here.
    fireEvent.keyDown(window, { key: 'w', repeat: true });
    fireEvent.keyDown(button(f.mark.none), { key: ' ' });
    fireEvent.keyDown(window, { key: 'a' });
    fireEvent.keyDown(window, { key: 'w', ctrlKey: true });
    expect(chips()).toHaveLength(5);
  });

  it('plays a mark for a moment, deletes it and brings it back', () => {
    vi.useFakeTimers();
    try {
      const { engine } = toMark();
      fireEvent.keyDown(window, { key: 'w' });
      const chip = chips()[0]!;
      fireEvent.click(within(chip).getAllByRole('button')[0]!);
      expect(engine.getState().mode).toBe('tone');
      act(() => void vi.advanceTimersByTime(1500));
      expect(engine.getState().mode).toBe('idle');

      fireEvent.click(within(chip).getByRole('button', { name: t.sweep.remove(1) }));
      expect(chips()).toHaveLength(0);
      expect(primary().disabled).toBe(true);
      click(t.undo);
      expect(chips()).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('plays the held spot of the track, from silence and during a sweep', () => {
    const { engine } = open('#/flow/volume');
    click(t.play);
    next();
    expect(heading()).toBe(f.listen.title);
    fireEvent.pointerDown(track(), pointer);
    expect(engine.getState().mode).toBe('tone');
    fireEvent.pointerUp(track(), pointer);
    expect(engine.getState().mode).toBe('idle');
    // Holding counts as having listened.
    expect(primary().disabled).toBe(false);

    click(t.play);
    expect(engine.getState().mode).toBe('sweep');
    fireEvent.pointerDown(track(), pointer);
    expect(engine.getState().mode).toBe('tone');
    expect(button(t.stop)).toBeTruthy();
    fireEvent.pointerUp(track(), pointer);
    expect(engine.getState().mode).toBe('sweep');
  });

  it('hides the frequency, gives each gain to the peak that was playing, keeps the noise across Next and averages another pass', () => {
    const { engine, contexts } = toMark();
    fireEvent.keyDown(window, { key: 'w' });
    for (let i = 0; i < 60; i++) fireEvent.keyDown(screen.getByRole('slider', { name: t.sweep.position }), { key: 'ArrowRight', shiftKey: true });
    fireEvent.keyDown(window, { key: 'w' });
    next();
    expect(heading()).toBe(f.tuneIntro.title);
    // With this source the shuffle puts the higher peak first, so order and storage differ.
    vi.spyOn(Math, 'random').mockReturnValue(0);
    click(f.tuneIntro.start);
    expect(heading()).toBe(f.tune.title);
    expect(screen.getByText(f.tune.count(1, 2))).toBeTruthy();
    // The frequency stays hidden.
    expect(screen.queryByText(/Hz/)).toBeNull();

    const freqs: number[] = stored().targets.map((target: { freq: number }) => target.freq);
    expect(freqs[0]).toBeLessThan(freqs[1]!);
    /** Index of the peak the noise is centred on right now, read from the audio graph. */
    const playing = () =>
      freqs.indexOf(contexts[0]!.of('filter').filter((node) => node.type === 'bandpass').at(-1)!.frequency.value);
    const tune = (gains: number[], label: string) => {
      const peak = playing();
      fireEvent.change(screen.getByRole('slider', { name: t.tune.slider }), { target: { value: String(gains[peak]) } });
      click(label);
      return peak;
    };

    click(t.play);
    expect(tune([-3, -7], f.tune.next)).toBe(1);
    expect(engine.getState().mode).toBe('noise');
    expect(tune([-3, -7], f.tune.finish)).toBe(0);
    expect(engine.getState().mode).toBe('idle');
    expect(heading()).toBe(f.result.title);
    expect(screen.getByText(f.result.lead(1))).toBeTruthy();

    click(f.result.again);
    click(t.play);
    tune([-5, -9], f.tune.next);
    tune([-5, -9], f.tune.finish);
    expect(screen.getByText(f.result.lead(2))).toBeTruthy();
    // Stored by peak from low to high, whatever order they were played in.
    expect(stored().passes).toEqual([
      [-3, -7],
      [-5, -9],
    ]);
  });

  it('skips to voicing with a flat result when nothing sticks out', () => {
    toMark();
    click(f.mark.none);
    expect(heading()).toBe(f.voicing.title);
    next();
    fireEvent.click(screen.getByRole('radio', { name: new RegExp(f.slots.unlimited.title) }));
    click(f.slots.go);
    expect(heading()).toBe(f.done.title);
    expect(screen.getByText(f.done.flat)).toBeTruthy();
  });

  it('goes back step by step and leaves for home', () => {
    toMark();
    click(t.back);
    expect(heading()).toBe(f.listen.title);
    click(t.back);
    expect(heading()).toBe(f.volume.title);
    click(t.exit);
    expect(heading()).toBe(t.home.title);
    // The browser's back button returns to the step.
    visit('#/flow/volume');
    expect(heading()).toBe(f.volume.title);
  });
});

describe('band count', () => {
  /** A pasted EQ straight to the band-count step. */
  function toSlots() {
    open();
    click(t.home.existing);
    click(t.compress.example);
    next();
    next();
    expect(heading()).toBe(f.slots.title);
  }

  it('fits a fixed number of bands in the worker with ±6 dB and balanced mode', async () => {
    toSlots();
    expect(screen.getByRole('radio', { name: new RegExp(f.slots.limited.title) }).getAttribute('aria-checked')).toBe('true');
    click(t.compress.fewer);
    expect(screen.getByText(f.slots.have(10))).toBeTruthy();
    click(f.slots.go);
    expect(primary().textContent).toContain(f.slots.busy);
    expect(primary().disabled).toBe(true);
    await waitFor(() => expect(heading()).toBe(f.done.title));
    expect(FakeWorker.created).toBe(1);
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows).toHaveLength(4);
    expect(screen.getByText(/Fitted from 10 bands into 4/)).toBeTruthy();
    const gains = rows.map((row) => Number(within(row).getAllByRole('cell')[2]!.textContent!.replace('−', '-').replace(' dB', '')));
    expect(gains.every((g) => Math.abs(g) <= 6)).toBe(true);
    expect(stored().options).toEqual({ count: 4, mode: 'balanced', limit: true });

    // The same result waits in the compress tool.
    click(f.done.toTools);
    expect(parseApo(document.querySelector('.export pre')!.textContent!).bands).toHaveLength(4);
  });

  it('keeps every band without a limit and skips the fit', () => {
    toSlots();
    fireEvent.click(screen.getByRole('radio', { name: new RegExp(f.slots.unlimited.title) }));
    expect(screen.queryByRole('button', { name: t.compress.fewer })).toBeNull();
    click(f.slots.go);
    expect(heading()).toBe(f.done.title);
    expect(FakeWorker.created).toBe(0);
    expect(screen.getAllByRole('row').slice(1)).toHaveLength(10);
    expect(screen.getByText(new RegExp(f.done.plain(10)))).toBeTruthy();
  });

  it('says so when the ±6 dB limit needs more bands than the input had', async () => {
    open();
    click(t.home.existing);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Filter 1: ON PK Fc 3000 Hz Gain -9 dB Q 2\n' } });
    next();
    next();
    click(f.slots.go);
    await waitFor(() => expect(heading()).toBe(f.done.title));
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows.length).toBeGreaterThan(1);
    expect(screen.getByText(new RegExp(`^Refitted into ${rows.length} bands`))).toBeTruthy();
    expect(screen.queryByText(/Fitted from/)).toBeNull();
    // Only cuts, so no preamp is needed, and a zero carries no sign.
    expect(document.querySelector('.preamp')!.textContent).toBe(`${f.done.preamp}0.0 dB`);
  });

  it('shows a failed or slow fit instead of moving on', async () => {
    toSlots();
    FakeWorker.mode = 'crash';
    click(f.slots.go);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain(t.compress.failed));
    expect(heading()).toBe(f.slots.title);
    expect(primary().disabled).toBe(false);

    vi.useFakeTimers();
    try {
      FakeWorker.mode = 'hang';
      click(f.slots.go);
      act(() => void vi.advanceTimersByTime(30001));
      expect(screen.getByRole('alert').textContent).toContain(t.compress.timeout);
      expect(heading()).toBe(f.slots.title);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('starting from an existing EQ', () => {
  it('needs readable text, then runs import, voicing, band count and done on two segments', () => {
    open();
    click(t.home.existing);
    expect(heading()).toBe(f.import.title);
    expect(document.querySelectorAll('.prog i')).toHaveLength(2);
    expect(primary().disabled).toBe(true);
    const text = screen.getByRole('textbox', { name: f.import.label });
    fireEvent.change(text, { target: { value: 'Filter 1: ON PK Fc 1000 Hz Gain -3 dB Q 1\nFilter 2: ON LS Fc 100 Hz' } });
    expect(screen.getByText(f.import.issues(1))).toBeTruthy();
    expect(primary().disabled).toBe(true);
    fireEvent.change(text, { target: { value: 'Preamp: -2 dB' } });
    expect(primary().disabled).toBe(true);
    click(t.compress.example);
    expect(screen.getByText(f.import.found(10))).toBeTruthy();
    next();
    expect(heading()).toBe(f.voicing.title);
    expect(document.querySelectorAll('.prog i')).toHaveLength(2);
    click(t.back);
    expect(heading()).toBe(f.import.title);
    click(t.back);
    expect(heading()).toBe(t.home.title);
  });
});

describe('saving', () => {
  it('keeps marks, results and the step, but never the volume or a half-finished pass', () => {
    toMark();
    fireEvent.keyDown(window, { key: 'w' });
    next();
    click(f.tuneIntro.start);
    fireEvent.change(screen.getByRole('slider', { name: t.tune.slider }), { target: { value: '-5' } });
    const saved = stored();
    expect(saved.markers).toHaveLength(1);
    expect(saved.step).toBe('tune');
    expect(saved.passes).toEqual([]);
    expect(JSON.stringify(saved)).not.toMatch(/volume|gain"?:\s*-5|order/);

    cleanup();
    open();
    expect(button(t.home.resume)).toBeTruthy();
    expect(screen.getByText(t.home.saved([t.home.marks(1)]))).toBeTruthy();
    click(t.home.resume);
    // A new visit checks the volume first, then returns to where it was.
    expect(heading()).toBe(f.volume.title);
    expect((screen.getByRole('slider', { name: t.volume }) as HTMLInputElement).value).toBe('0.1');
    click(t.play);
    next();
    expect(heading()).toBe(f.tune.title);
  });

  it('checks the volume again on a new visit for every step that makes sound', () => {
    for (const step of ['listen', 'mark', 'tuneIntro', 'tune']) {
      cleanup();
      localStorage.setItem(
        STORE_KEY,
        JSON.stringify({ v: 1, markers: [{ id: 1, type: 'peak', freq: 3000 }], targets: [{ freq: 3000, q: 6 }], step }),
      );
      open(`#/flow/${step}`);
      expect(heading(), step).toBe(f.volume.title);
      expect(location.hash, step).toBe('#/flow/volume');
      click(t.play);
      next();
      expect(location.hash, step).toBe(`#/flow/${step}`);
    }
    // Once checked in this visit, it is not asked again.
    click(t.back);
    click(t.back);
    expect(heading()).toBe(f.mark.title);
  });

  it('restores voicing, pasted text, compress options and the last fit', async () => {
    open('#/tools/compress');
    fireEvent.click(screen.getByRole('radio', { name: t.compress.fromText }));
    click(t.compress.example);
    fireEvent.click(screen.getByRole('radio', { name: t.compress.modes.peaks.name }));
    click(t.compress.more);
    click(t.compress.run(6));
    await waitFor(() => expect(document.querySelector('.export pre')).not.toBeNull());
    const before = document.querySelector('.export pre')!.textContent;
    click(t.compress.editVoicing);
    fireEvent.change(screen.getByRole('slider', { name: t.voicing.controls.bass.name }), { target: { value: '2' } });
    fireEvent.change(screen.getByRole('slider', { name: t.voicing.controls.bass.name }), { target: { value: '0' } });

    cleanup();
    open('#/tools/compress');
    expect(FakeWorker.created).toBe(1);
    expect((screen.getByRole('radio', { name: t.compress.modes.peaks.name }) as HTMLInputElement).checked).toBe(true);
    expect(document.querySelector('.stepper output')!.textContent).toBe('6');
    expect(document.querySelector('.export pre')!.textContent).toBe(before);
  });

  it('falls back to a clean state for malformed stored data without throwing', () => {
    for (const raw of [
      '{',
      'null',
      '[]',
      '{"v":2,"markers":[{"id":1,"type":"peak","freq":3000}]}',
      '{"v":1,"markers":[{"id":1,"type":"peak","freq":"3000"}],"step":"nowhere","voicing":{"bass":99}}',
      '{"v":1,"targets":[{"freq":3000,"q":6}],"passes":[[1,2]],"options":{"count":40,"mode":"x","limit":1}}',
      '{"v":1,"job":{"key":"","options":{"count":5,"mode":"balanced","limit":true},"result":{"bands":[{"type":"PK","freq":1e9,"gain":0,"q":1}],"keptShelf":0,"kind":"fitted"}}}',
    ]) {
      cleanup();
      localStorage.setItem(STORE_KEY, raw);
      open();
      expect(heading(), raw).toBe(t.home.title);
      expect(button(t.home.start), raw).toBeTruthy();
      expect(screen.queryByText(/Saved in this browser/), raw).toBeNull();
    }
  });

  it('clears everything it saved', () => {
    localStorage.setItem('sweepeq:guide-sweep', 'seen');
    toMark();
    fireEvent.keyDown(window, { key: 'w' });
    click(t.exit);
    expect(localStorage.getItem(STORE_KEY)).not.toBeNull();
    click(t.home.clear);
    expect(localStorage.getItem(STORE_KEY)).toBeNull();
    expect(localStorage.getItem('sweepeq:guide-sweep')).toBeNull();
    expect(button(t.home.start)).toBeTruthy();
    expect(screen.queryByRole('button', { name: t.home.clear })).toBeNull();
    cleanup();
    open();
    expect(button(t.home.start)).toBeTruthy();
  });
});

describe('results follow the marks and the settings', () => {
  it('turns the marks into filters when the tune tool is opened from the home page', () => {
    open('#/tools/sweep');
    fireEvent.keyDown(window, { key: 'w' });
    click('SweepEQ');
    click(new RegExp(`^${t.tools.tune.name}`));
    expect(heading()).toBe(t.tune.title);
    expect(screen.getByRole('slider', { name: t.tune.slider })).toBeTruthy();
    expect(stored().targets).toHaveLength(1);
  });

  it('starts the listening test over when the marks changed since the last result', () => {
    open('#/tools/sweep');
    fireEvent.keyDown(window, { key: 'w' });
    click(new RegExp(`^${t.sweep.next}`));
    fireEvent.change(screen.getByRole('slider', { name: t.tune.slider }), { target: { value: '-4' } });
    click(t.tune.finish);
    expect(heading()).toBe(t.tune.results);
    expect(stored().passes).toEqual([[-4]]);

    click(t.tools.sweep.name);
    const input = screen.getByRole('textbox', { name: t.sweep.markerFreq(t.markers.peak, 1) });
    fireEvent.change(input, { target: { value: '3000' } });
    fireEvent.blur(input);

    // Neither the guided result step nor the tune tool shows the result of the old mark.
    visit('#/flow/result');
    expect(heading()).toBe(f.volume.title);
    click(t.exit);
    click(new RegExp(`^${t.tools.tune.name}`));
    expect(heading()).toBe(t.tune.title);
    expect(stored().targets).toEqual([{ freq: 3000, q: 6 }]);
    expect(stored().passes).toEqual([]);
  });

  it('drops the earlier result when nothing sticks out after all', () => {
    toMark();
    fireEvent.keyDown(window, { key: 'w' });
    next();
    click(f.tuneIntro.start);
    fireEvent.change(screen.getByRole('slider', { name: t.tune.slider }), { target: { value: '-5' } });
    click(f.tune.finish);
    expect(heading()).toBe(f.result.title);
    click(t.back);
    click(t.back);
    expect(heading()).toBe(f.mark.title);

    click(f.mark.none);
    next();
    fireEvent.click(screen.getByRole('radio', { name: new RegExp(f.slots.unlimited.title) }));
    click(f.slots.go);
    expect(screen.getByText(f.done.flat)).toBeTruthy();
    expect(stored().targets).toEqual([]);
    expect(stored().passes).toEqual([]);
  });

  it('does not show a fit made with another band count as the current result', async () => {
    open('#/tools/compress');
    fireEvent.click(screen.getByRole('radio', { name: t.compress.fromText }));
    click(t.compress.example);
    click(t.compress.run(5));
    await waitFor(() => expect(document.querySelector('.export pre')).not.toBeNull());

    click(t.guide);
    expect(heading()).toBe(f.slots.title);
    click(t.compress.fewer);
    click(t.exit);
    click(new RegExp(`^${t.tools.compress.name}`));
    expect(document.querySelector('.stepper output')!.textContent).toBe('4');
    expect(document.querySelector('.export pre')).toBeNull();

    click(t.compress.run(4));
    // The earlier result stays on screen while the new fit runs.
    await waitFor(() => expect(parseApo(document.querySelector('.export pre')!.textContent!).bands).toHaveLength(4));
  });

  it('offers Stop for the steady tone left by moving the playhead with the keyboard', () => {
    const { engine } = open('#/flow/volume');
    click(t.play);
    next();
    click(t.play);
    expect(engine.getState().mode).toBe('sweep');
    fireEvent.keyDown(screen.getByRole('slider', { name: t.sweep.position }), { key: 'ArrowRight' });
    expect(engine.getState().mode).toBe('tone');
    click(t.stop);
    expect(engine.getState().mode).toBe('idle');
  });
});
