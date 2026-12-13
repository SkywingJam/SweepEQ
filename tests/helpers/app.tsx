import { act, render, screen, fireEvent } from '@testing-library/react';
import { vi } from 'vitest';
import { App } from '../../src/App';
import { compress } from '../../src/dsp/compress';
import type { WorkerReply, WorkerRequest } from '../../src/dsp/compress.worker';
import { fakeEngine } from './audio';

/** Runs the real fit in place of the browser's worker. */
export class FakeWorker {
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

export function setUp() {
  localStorage.clear();
  history.replaceState(null, '', location.pathname);
  Object.assign(FakeWorker, { mode: 'work', created: 0, terminated: 0 });
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal('scrollTo', vi.fn());
  vi.stubGlobal('fetch', vi.fn());
}

/** Renders the app at a hash, as if the page had been opened there. */
export function open(at = '') {
  history.replaceState(null, '', at ? `${location.pathname}${at}` : location.pathname);
  const { engine, contexts } = fakeEngine();
  render(<App createEngine={() => engine} />);
  return { engine, contexts };
}

/** Follows a hash change made outside the app, such as the back button. */
export function visit(at: string) {
  act(() => {
    history.replaceState(null, '', `${location.pathname}${at}`);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}

export const button = (name: string | RegExp) => screen.getByRole('button', { name });
export const click = (name: string | RegExp) => fireEvent.click(button(name));
export const heading = () => screen.getByRole('heading', { level: 1 }).textContent;
