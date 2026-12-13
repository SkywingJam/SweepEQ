// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';

let dist: string;
const run = () => spawnSync(process.execPath, ['scripts/check-dist.mjs', dist], { encoding: 'utf8' });
const write = (name: string, text: string) => writeFileSync(join(dist, name), text);
const page = (src = './assets/app.js') =>
  `<meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;"><script src="${src}"></script>`;

beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), 'sweepeq-'));
  mkdirSync(join(dist, 'assets'));
  write('index.html', page());
  write('assets/app.js', 'draw("http://www.w3.org/2000/svg")');
  write('assets/fit.worker-1.js', '');
});
afterEach(() => rmSync(dist, { recursive: true }));

it('accepts a clean build', () => {
  expect(run()).toMatchObject({ status: 0, stderr: '' });
});

it.each([
  ['an outside address', () => write('assets/app.js', 'fetch("https://cdn.example.com/x.js")'), 'outside address'],
  ['a local path', () => write('assets/app.js', `"/${'Users'}/someone/eq.txt"`), 'local path'],
  ['an email address', () => write('assets/app.js', '"someone@example.com"'), 'email address'],
  ['an absolute link', () => write('index.html', page('/assets/app.js')), 'is not relative'],
  ['a missing file', () => write('index.html', page('./assets/gone.js')), 'does not exist'],
  ['an unexpected file', () => write('my-eq.txt', 'Preamp: 0 dB'), 'unexpected file type'],
  ['a missing policy', () => write('index.html', '<script src="./assets/app.js"></script>'), 'security policy'],
])('rejects %s', (_, spoil, message) => {
  spoil();
  const { status, stderr } = run();
  expect(status).toBe(1);
  expect(stderr).toContain(message);
});

it('rejects an empty folder', () => {
  rmSync(dist, { recursive: true });
  mkdirSync(dist);
  expect(run().stderr).toContain('nothing to check');
});
