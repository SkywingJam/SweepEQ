import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { MusicPlayer } from '../src/audio/player';
import { trialOrder } from '../src/lib/blindtest';
import { DICTS } from '../src/lib/i18n';
import { STORE_KEY } from '../src/lib/store';
import { MAX_FILE_BYTES } from '../src/lib/useTrack';
import { button, click, FakeWorker, open, setUp } from './helpers/app';

const t = DICTS.en;
const l = t.listen;
const radio = (name: string | RegExp) => screen.getByRole('radio', { name }) as HTMLInputElement;
const version = (name: string) => radio(new RegExp(`^${name}`));
const nav = (name: string) =>
  fireEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name }));
const settled = () => screen.findByText(/^Matched at/, {}, { timeout: 4000 });

const choose = (file: File) => {
  const input = screen.getByTestId('music-file');
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  fireEvent.change(input);
};
const song = (name = 'secret-song.mp3', bytes = 8) => new File([new Uint8Array(bytes)], name);

/** Opens the tool with a pasted EQ and a loaded song. */
async function ready(at = '#/tools/compress') {
  const app = open(at);
  fireEvent.click(radio(t.compress.fromText));
  click(t.compress.example);
  nav(t.tools.listen.name);
  choose(song());
  await settled();
  return app;
}
const selectedIn = (player: MusicPlayer) => (player as unknown as { selected: string }).selected;

beforeEach(setUp);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('offers the versions that exist and says how to get the others', async () => {
  const { player } = await ready();
  expect(version(l.versions.original).checked).toBe(true);
  expect(version(l.versions.corrected).disabled).toBe(false);
  expect(version(l.versions.voiced).disabled).toBe(true);
  expect(version(l.versions.compressed).disabled).toBe(true);

  click(t.compress.run(5));
  await waitFor(() => expect(version(l.versions.compressed).disabled).toBe(false), { timeout: 4000 });
  fireEvent.click(version(l.versions.compressed));
  expect(selectedIn(player)).toBe('compressed');
  fireEvent.keyDown(window, { key: '2' });
  expect(selectedIn(player)).toBe('corrected');
  // There is no third version yet, so its key does nothing.
  fireEvent.keyDown(window, { key: '3' });
  expect(selectedIn(player)).toBe('corrected');
});

it('keeps the music between tools, quietly, and never stores it', async () => {
  const { player } = await ready();
  click(t.play);
  expect(player.getState().playing).toBe(true);
  nav(t.tools.voicing.name);
  expect(player.getState().playing).toBe(false);
  fireEvent.change(screen.getByRole('slider', { name: new RegExp(t.voicing.controls.bass.name) }), { target: { value: '4' } });
  nav(t.tools.listen.name);
  expect(screen.getByText('secret-song.mp3')).toBeTruthy();
  await settled();
  expect(version(l.versions.voiced).disabled).toBe(false);
  expect(localStorage.getItem(STORE_KEY)).toContain('"bass":4');
  expect(JSON.stringify({ ...localStorage })).not.toMatch(/secret|volume/);
  expect(fetch).not.toHaveBeenCalled();
  click(l.remove);
  expect(button(l.choose)).toBeTruthy();
});

it('pauses when the window loses focus', async () => {
  const { player } = await ready();
  click(t.play);
  fireEvent.blur(window);
  expect(player.getState().playing).toBe(false);
  expect(button(t.play)).toBeTruthy();
});

it('refuses files it cannot use and keeps the one it has', async () => {
  await ready();
  choose(song('empty.mp3', 0));
  expect((await screen.findByRole('alert')).textContent).toBe(l.errors.unreadable);
  const big = song('big.wav');
  Object.defineProperty(big, 'size', { value: MAX_FILE_BYTES + 1 });
  choose(big);
  expect(screen.getByRole('alert').textContent).toBe(l.errors.size);
  expect(screen.getByText('secret-song.mp3')).toBeTruthy();
});

it('reports a failed measurement and tries again', async () => {
  FakeWorker.mode = 'crash';
  open('#/tools/listen');
  click(l.demo);
  expect(await screen.findByText(l.measureFailed, { exact: false }, { timeout: 4000 })).toBeTruthy();
  expect(button(t.play)).toHaveProperty('disabled', true);
  FakeWorker.mode = 'work';
  click(t.compress.retry);
  await settled();
  expect(button(t.play)).toHaveProperty('disabled', false);
});

it('runs a blind test from a code, without naming X, and reports it', async () => {
  const { player } = await ready();
  fireEvent.click(radio('8'));
  const code = screen.getByRole('textbox', { name: new RegExp(l.test.code) });
  fireEvent.change(code, { target: { value: 'nope' } });
  expect(button(l.test.start)).toHaveProperty('disabled', true);
  fireEvent.change(code, { target: { value: 'ABC' } });
  click(l.test.start);

  // The section, the file and the versions cannot change while a test runs.
  expect(screen.queryByRole('slider', { name: l.from })).toBeNull();
  expect(screen.queryByRole('button', { name: l.remove })).toBeNull();
  expect(screen.queryByRole('radio')).toBeNull();

  const order = trialOrder(0xabc, 8);
  const names = ['original', 'corrected'];
  for (let i = 0; i < 8; i++) {
    expect(screen.getByText(l.test.trial(i + 1, 8))).toBeTruthy();
    expect(button(l.test.same('A'))).toHaveProperty('disabled', true);
    expect(selectedIn(player)).toBe('original');
    fireEvent.keyDown(window, { key: 'x' });
    expect(selectedIn(player)).toBe(names[order[i]!]);
    expect(player.getState().playing).toBe(true);
    // One wrong answer, the rest right.
    click(l.test.same(order[i] === (i === 0 ? 1 : 0) ? 'A' : 'B'));
  }
  expect(player.getState().playing).toBe(false);
  expect(screen.getByText(l.test.right(7, 8))).toBeTruthy();
  expect(screen.getByText(l.test.verdict.abx.clear)).toBeTruthy();
  expect(screen.getByText('00000ABC')).toBeTruthy();
  expect(screen.getAllByRole('img', { name: l.test.wrong })).toHaveLength(1);
});

it('drops a blind test when you leave, and stopping one gives no verdict', async () => {
  await ready();
  fireEvent.click(radio(l.test.kinds.ab.name));
  click(l.test.start);
  fireEvent.click(button(`${l.test.play} A`));
  fireEvent.click(button(`${l.test.play} B`));
  click(l.test.none);
  click(l.test.stop);
  expect(screen.getByText(l.test.stopped(1, 16))).toBeTruthy();
  expect(screen.queryByText(l.test.verdict.ab.unclear)).toBeNull();
  click(l.test.again);
  expect(screen.getByText(l.test.trial(1, 16))).toBeTruthy();
  nav(t.tools.sweep.name);
  nav(t.tools.listen.name);
  expect(button(l.test.start)).toBeTruthy();
});

it('lets the last chosen file win', async () => {
  open('#/tools/listen');
  act(() => {
    click(l.demo);
  });
  await settled();
  choose(song('first.mp3'));
  choose(song('second.mp3'));
  expect(await screen.findByText('second.mp3')).toBeTruthy();
  expect(screen.queryByText('first.mp3')).toBeNull();
});
