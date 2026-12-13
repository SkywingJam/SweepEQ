// Checks the listening tool in real browsers with synthetic audio only.
// Nothing can be heard: the browsers are headless and muted, and a script that runs
// before the page routes every output through a gain of zero, next to a tap for measuring.
// Every check that could pass by accident also runs on a known fault and has to find it.
//
// Needs Playwright and its browsers (local, or a global @playwright/cli) and ffmpeg.
//   npm run verify:listen [-- --shots <folder>]
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer, preview } from 'vite';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const offlinePage = join(root, 'dist-offline/sweepeq-offline.html');
const shots = process.argv.includes('--shots') ? resolve(process.argv[process.argv.indexOf('--shots') + 1]) : null;
if (shots) mkdirSync(shots, { recursive: true });

function findPlaywright() {
  const global = execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim();
  for (const from of [join(root, 'package.json'), join(global, '@playwright/cli/package.json')]) {
    try {
      return createRequire(from)('playwright-core');
    } catch {
      // Try the next place.
    }
  }
  throw new Error('Playwright was not found. Install it, or @playwright/cli globally.');
}
const { chromium, webkit } = findPlaywright();

let passed = 0;
const failures = [];
function check(name, ok, detail = '') {
  if (ok) passed++;
  else failures.push(name);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail === '' ? '' : `  [${detail}]`}`);
}
const round = (value, digits = 3) => Number(value.toFixed(digits));

/** Runs in the page before anything else. */
function muteOutput() {
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (target, ...rest) {
    const live = typeof AudioDestinationNode !== 'undefined' && target instanceof AudioDestinationNode;
    if (!live || this.context instanceof OfflineAudioContext) return connect.call(this, target, ...rest);
    const tap = this.context.createAnalyser();
    tap.fftSize = 32768;
    const silence = this.context.createGain();
    silence.gain.value = 0;
    connect.call(this, tap);
    connect.call(tap, silence);
    connect.call(silence, target);
    window.__tap = tap;
    return target;
  };
}

/* ---------- Signal checks: the app's own modules in an OfflineAudioContext ---------- */

async function responses() {
  const { buildDeck } = await import('/src/audio/player.ts');
  const { totalDb, logSpace } = await import('/src/dsp/response.ts');
  const { voicingBands } = await import('/src/dsp/voicing.ts');
  const cases = {
    tilt: voicingBands({ warmth: 6, bass: 0, treble: 0, stage: 0 }),
    voicing: voicingBands({ warmth: -4, bass: 6, treble: 5, stage: 3 }),
    peaks: [
      { type: 'PK', freq: 40, gain: 6, q: 1.5 },
      { type: 'PK', freq: 8000, gain: -12, q: 10 },
      { type: 'PK', freq: 15000, gain: 5, q: 0.7 },
    ],
    steep: [
      { type: 'LSC', freq: 100, gain: 10, q: 1.4 },
      { type: 'HSC', freq: 12000, gain: -9, q: 0.25 },
    ],
  };
  const out = [];
  for (const rate of [44100, 48000, 96000]) {
    for (const [name, bands] of Object.entries(cases)) {
      const impulse = new Float32Array(rate * 3);
      impulse[0] = 1;
      const worst = async (attach) => {
        const ctx = new OfflineAudioContext(1, rate * 2, rate);
        attach(ctx);
        const h = (await ctx.startRendering()).getChannelData(0);
        let max = 0;
        for (const f of logSpace(20, 20000, 50)) {
          let re = 0;
          let im = 0;
          for (let i = 0; i < h.length; i++) {
            re += h[i] * Math.cos((2 * Math.PI * f * i) / rate);
            im += h[i] * Math.sin((2 * Math.PI * f * i) / rate);
          }
          max = Math.max(max, Math.abs(10 * Math.log10(re * re + im * im) - totalDb(bands, f, rate)));
        }
        return max;
      };
      const ours = await worst((ctx) => {
        const program = { channels: [impulse], sampleRate: rate, versions: [{ id: 'eq', bands, gain: 0 }] };
        buildDeck(ctx, program, 'eq', ctx.destination).source.start();
      });
      // The known fault: the browser's own filter node, which ignores the Q of a shelf.
      const native = await worst((ctx) => {
        const buffer = ctx.createBuffer(1, impulse.length, rate);
        buffer.copyToChannel(impulse, 0);
        let last = ctx.createBufferSource();
        last.buffer = buffer;
        last.start();
        for (const band of bands) {
          const filter = ctx.createBiquadFilter();
          filter.type = { PK: 'peaking', LSC: 'lowshelf', HSC: 'highshelf' }[band.type];
          filter.frequency.value = band.freq;
          filter.Q.value = band.q;
          filter.gain.value = band.gain;
          last = last.connect(filter);
        }
        last.connect(ctx.destination);
      });
      out.push({ rate, name, ours, native, shelves: bands.some((b) => b.type !== 'PK') });
    }
  }
  return out;
}

async function loudnessRender(rate) {
  const { buildDeck } = await import('/src/audio/player.ts');
  const { cutLoop } = await import('/src/audio/loop.ts');
  const { demoClip } = await import('/src/audio/demo.ts');
  const { parseApo } = await import('/src/dsp/apo.ts');
  const { EXAMPLE } = await import('/src/lib/example.ts');
  const { voicingBands } = await import('/src/dsp/voicing.ts');
  const { compress } = await import('/src/dsp/compress.ts');
  const { matchLevels, measure } = await import('/src/dsp/loudness.ts');
  const corrected = parseApo(EXAMPLE).bands;
  const voiced = [...corrected, ...voicingBands({ warmth: 3, bass: 6, treble: 4, stage: -2 })];
  const { bands: compressed } = compress(voiced, { count: 5, mode: 'balanced', limit: true });
  const versions = { original: [], corrected, voiced, compressed };
  // As loud as a modern master: peaks right at full scale.
  const clip = demoClip(rate);
  const top = Math.max(...clip.map((c) => c.reduce((m, x) => Math.max(m, Math.abs(x)), 0)));
  const channels = clip.map((c) => cutLoop(c.map((x) => (x / top) * 0.99), rate, 3.1, 11.4));
  const levels = matchLevels(measure(channels, rate, Object.values(versions)));
  const pack = (data) => {
    const bytes = new Uint8Array(data.buffer);
    let text = '';
    for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return btoa(text);
  };
  const out = [];
  for (const matched of [true, false]) {
    for (const [i, id] of Object.keys(versions).entries()) {
      const ctx = new OfflineAudioContext(2, channels[0].length * 2, rate);
      const program = {
        channels,
        sampleRate: rate,
        versions: Object.entries(versions).map(([key, bands], k) => ({
          id: key,
          bands,
          gain: matched ? levels.gains[k] : 0,
        })),
      };
      buildDeck(ctx, program, id, ctx.destination).source.start();
      const result = await ctx.startRendering();
      const mix = new Float32Array(result.length * 2);
      for (const side of [0, 1]) result.getChannelData(side).forEach((x, n) => (mix[n * 2 + side] = x));
      out.push({ id, matched, gain: levels.gains[i], target: levels.target, pcm: pack(mix) });
    }
  }
  return out;
}

/** Largest bend between neighbouring samples. A click is a bend the music itself never has. */
async function continuity() {
  const { buildDeck } = await import('/src/audio/player.ts');
  const { cutLoop } = await import('/src/audio/loop.ts');
  const rate = 48000;
  const bend = (x, from = 2, to = x.length) => {
    let max = 0;
    for (let i = Math.max(2, from); i < to; i++) max = Math.max(max, Math.abs(x[i] - 2 * x[i - 1] + x[i - 2]));
    return max;
  };
  const peak = (x, from, to) => {
    let max = 0;
    for (let i = from; i < to; i++) max = Math.max(max, Math.abs(x[i]));
    return max;
  };
  const tone = (seconds, freqs) =>
    Float32Array.from({ length: seconds * rate }, (_, i) =>
      freqs.reduce((sum, f) => sum + Math.sin((2 * Math.PI * f * i) / rate) * 0.25, 0),
    );

  const music = tone(5, [100, 1000]);
  const program = {
    channels: [music],
    sampleRate: rate,
    versions: [
      { id: 'one', bands: [], gain: 0 },
      { id: 'two', bands: [{ type: 'LSC', freq: 300, gain: 9, q: 0.7 }, { type: 'PK', freq: 1000, gain: -8, q: 1 }], gain: -3 },
      { id: 'three', bands: [{ type: 'PK', freq: 100, gain: -9, q: 1 }], gain: 1 },
    ],
  };
  const render = async (start, switches, hard) => {
    const ctx = new OfflineAudioContext(1, rate * 4, rate);
    let gates = [];
    if (hard) {
      const create = ctx.createGain.bind(ctx);
      ctx.createGain = () => {
        const gate = create();
        gates.push(gate);
        return gate;
      };
    }
    const deck = buildDeck(ctx, program, start, ctx.destination);
    deck.source.start();
    for (const [time, id] of switches) {
      void ctx.suspend(time).then(() => {
        if (hard) program.versions.forEach((v, i) => (gates[i].gain.value = v.id === id ? 10 ** (v.gain / 20) : 0));
        else deck.select(id);
        void ctx.resume();
      });
    }
    return (await ctx.startRendering()).getChannelData(0);
  };
  const steady = {};
  for (const { id } of program.versions) steady[id] = await render(id, []);
  const settled = rate * 0.5;
  const steadyBend = Math.max(...Object.values(steady).map((x) => bend(x, settled)));
  const steadyPeak = Math.max(...Object.values(steady).map((x) => peak(x, settled, x.length)));
  // Four calm switches, then a burst faster than the fade.
  const plan = [[1, 'two'], [1.403, 'three'], [1.807, 'one'], [2.211, 'two']];
  for (let i = 0; i < 12; i++) plan.push([2.6 + i * 0.006, ['one', 'two', 'three'][i % 3]]);
  const soft = await render('one', plan, false);
  const hard = await render('one', plan, true);
  // After the last switch the sound is the one that never switched, in the same place.
  let drift = 0;
  for (let i = rate * 3; i < rate * 4; i++) drift = Math.max(drift, Math.abs(soft[i] - steady.three[i]));
  let quietest = Infinity;
  const floor = Math.min(...Object.values(steady).map((x) => {
    let low = Infinity;
    for (let i = settled; i < x.length - 480; i += 480) low = Math.min(low, peak(x, i, i + 480));
    return low;
  }));
  for (let i = settled; i < soft.length - 480; i += 480) quietest = Math.min(quietest, peak(soft, i, i + 480));

  const loops = [];
  const pitch = tone(6, [441.37, 93.1]);
  for (const [name, from, to] of [['middle', 1.01, 2.247], ['to the end', 3.3, 6], ['whole track', 0, 6], ['shortest', 2.2, 3.2]]) {
    const play = async (samples) => {
      const ctx = new OfflineAudioContext(1, rate * 14, rate);
      const one = { channels: [samples], sampleRate: rate, versions: [{ id: 'one', bands: [], gain: 0 }] };
      buildDeck(ctx, one, 'one', ctx.destination).source.start();
      return (await ctx.startRendering()).getChannelData(0);
    };
    const cut = cutLoop(pitch, rate, from, to);
    const sound = await play(cut);
    const naive = await play(pitch.slice(Math.round(from * rate), Math.round(to * rate)));
    let repeat = 0;
    for (let i = 0; i < rate * 7; i++) repeat = Math.max(repeat, Math.abs(sound[i] - sound[i + cut.length]));
    const reference = bend(pitch);
    loops.push({ name, seam: bend(sound) / reference, naive: bend(naive) / reference, repeat, frames: cut.length });
  }
  return {
    soft: bend(soft, settled) / steadyBend,
    hard: bend(hard, settled) / steadyBend,
    over: peak(soft, settled, soft.length) / steadyPeak,
    quietest: quietest / floor,
    drift,
    loops,
  };
}

/** Loudness and true peak from ffmpeg, which shares no code with the app. */
function ffmpegLevels(dir, rate, pcm) {
  const file = join(dir, 'render.f32');
  writeFileSync(file, Buffer.from(pcm, 'base64'));
  const { stderr, status } = spawnSync(
    'ffmpeg',
    ['-hide_banner', '-nostdin', '-f', 'f32le', '-ar', String(rate), '-ac', '2', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'],
    { encoding: 'utf8', maxBuffer: 2 ** 26 },
  );
  const summary = stderr.slice(stderr.lastIndexOf('Summary:'));
  const lufs = Number(/I:\s+(-?[\d.]+) LUFS/.exec(summary)?.[1]);
  const peak = Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(summary)?.[1]);
  if (status !== 0 || !Number.isFinite(lufs) || !Number.isFinite(peak)) throw new Error(`ffmpeg failed: ${stderr.slice(-400)}`);
  return { lufs, peak };
}

async function signalChecks(name, browser, url, dir) {
  const page = await browser.newPage();
  await page.addInitScript(muteOutput);
  await page.goto(url);
  for (const r of await page.evaluate(responses)) {
    const label = `${name} response ${r.name} at ${r.rate} Hz`;
    check(`${label} follows the curve within 0.02 dB`, r.ours < 0.02, `max error ${r.ours.toExponential(1)} dB`);
    if (r.shelves) check(`${label}: a plain filter node is caught`, r.native > 0.3, `max error ${round(r.native, 2)} dB`);
  }

  for (const rate of [44100, 48000]) {
    const renders = (await page.evaluate(loudnessRender, rate)).map((r) => ({ ...r, ...ffmpegLevels(dir, rate, r.pcm) }));
    const of = (matched) => renders.filter((r) => r.matched === matched);
    const spread = (list) => Math.max(...list.map((r) => r.lufs)) - Math.min(...list.map((r) => r.lufs));
    const label = `${name} loudness at ${rate} Hz`;
    check(`${label} is equal within 0.1 LU for ffmpeg`, spread(of(true)) <= 0.1001, of(true).map((r) => `${r.id} ${r.lufs}`).join(', '));
    check(
      `${label} agrees with ffmpeg on the level itself`,
      of(true).every((r) => Math.abs(r.lufs - r.target) <= 0.15),
      `app ${round(renders[0].target, 2)} LUFS`,
    );
    check(`${label}: unmatched versions are caught`, spread(of(false)) > 1, of(false).map((r) => `${r.id} ${r.lufs}`).join(', '));
    check(`${label} keeps 1 dB of room`, of(true).every((r) => r.peak <= -0.9), of(true).map((r) => `${r.id} ${r.peak}`).join(', '));
    check(`${label}: clipping without the room is caught`, of(false).some((r) => r.peak > 0), of(false).map((r) => `${r.id} ${r.peak}`).join(', '));
  }

  const c = await page.evaluate(continuity);
  check(`${name} switching bends the wave no more than the music does`, c.soft <= 1.05, `${round(c.soft)} x`);
  check(`${name}: a hard switch is caught`, c.hard > 3, `${round(c.hard)} x`);
  check(`${name} switching never gets louder than the louder version`, c.over <= 1.001, `${round(c.over)} x`);
  check(`${name} switching leaves no gap`, c.quietest >= 0.85, `quietest 10 ms ${round(c.quietest)} x`);
  check(`${name} switching keeps the place in the music`, c.drift < 1e-4, `difference ${c.drift.toExponential(1)}`);
  for (const l of c.loops) {
    check(`${name} loop ${l.name} has no click`, l.seam <= 1.6, `${round(l.seam)} x`);
    check(`${name} loop ${l.name} repeats exactly`, l.repeat < 1e-6, `${l.frames} samples`);
  }
  check(`${name}: a loop without a seam is caught`, c.loops.some((l) => l.naive > 5), c.loops.map((l) => round(l.naive, 1)).join(', '));
  await page.close();
}

/* ---------- The finished page ---------- */

/** A 40 second stereo file at 44.1 kHz: two tones that swell, plus a beat. */
function syntheticWav(dir) {
  const rate = 44100;
  const frames = rate * 40;
  const data = Buffer.alloc(44 + frames * 4);
  data.write('RIFF', 0);
  data.writeUInt32LE(36 + frames * 4, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(2, 22);
  data.writeUInt32LE(rate, 24);
  data.writeUInt32LE(rate * 4, 28);
  data.writeUInt16LE(4, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(frames * 4, 40);
  for (let i = 0; i < frames; i++) {
    const t = i / rate;
    const beat = Math.sin(2 * Math.PI * 60 * t) * Math.exp(-(t % 0.5) * 12);
    for (const side of [0, 1]) {
      const x = 0.35 * beat + 0.3 * Math.sin(2 * Math.PI * (440 + side) * t) + 0.25 * Math.sin(2 * Math.PI * 3100 * t);
      data.writeInt16LE(Math.round(x * 32767), 44 + i * 4 + side * 2);
    }
  }
  const file = join(dir, 'synthetic-private-name.wav');
  writeFileSync(file, data);
  return file;
}

/** Visible elements that stick out of the screen. The page itself hides such an overflow. */
const sticksOut = () =>
  [...document.querySelectorAll('#root *')]
    .filter((e) => !e.closest('.wave svg, .table-scroll, .sr-only, .export pre'))
    .filter((e) => {
      const { left, right, width } = e.getBoundingClientRect();
      return width > 0 && (right > innerWidth + 0.5 || left < -0.5);
    })
    .map((e) => `${e.tagName.toLowerCase()}.${e.className}`);

/** Controls whose content does not fit, reaches past their edge, or that are too small to tap. */
const cutOff = () =>
  [...document.querySelectorAll('.seg button, .segmented label, .button, .versions label, .slot, .test-pair select')]
    .filter((e) => e.clientWidth > 0)
    .filter((e) => {
      const box = e.getBoundingClientRect();
      const spills = [...e.querySelectorAll('*')].some((child) => {
        const { left, right, width } = child.getBoundingClientRect();
        return width > 0 && (right > box.right + 0.5 || left < box.left - 0.5);
      });
      return e.scrollWidth > e.clientWidth + 1 || spills || box.height < 36;
    })
    .map((e) => e.textContent);

const tapLevels = () => {
  const data = new Float32Array(window.__tap.fftSize);
  window.__tap.getFloatTimeDomainData(data);
  let peak = 0;
  let sum = 0;
  for (const x of data) {
    peak = Math.max(peak, Math.abs(x));
    sum += x * x;
  }
  return { peak, rms: Math.sqrt(sum / data.length), state: window.__tap.context.state, rate: window.__tap.context.sampleRate };
};

async function pageChecks(name, browser, address, { dir, trialOrder, wav }) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US' });
  await context.addInitScript(muteOutput);
  const page = await context.newPage();
  const outside = [];
  const errors = [];
  const own = new URL(address);
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (!['blob:', 'data:'].includes(u.protocol) && !(u.protocol === own.protocol && u.host === own.host)) outside.push(r.url());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  // Playwright adds a style of its own for a screenshot, which the page policy refuses.
  let shooting = false;
  page.on('console', (m) => m.type() === 'error' && !shooting && errors.push(m.text()));
  const shoot = async (file) => {
    if (!shots) return;
    shooting = true;
    await page.screenshot({ path: join(shots, `${name}-${file}.png`.replaceAll(' ', '-')), fullPage: true });
    await page.waitForTimeout(50);
    shooting = false;
  };

  const button = (label) => page.getByRole('button', { name: label });
  const tool = (label) => page.getByRole('navigation').getByRole('button', { name: label, exact: true }).click();
  const version = (label) => page.getByRole('radio', { name: label });
  const status = page.locator('.match');
  const matched = () => status.filter({ hasText: /Matched at/ }).waitFor({ timeout: 20000 });

  // Everything before the music still works: paste, voicing, compression.
  await page.goto(`${address}#/`);
  check(`${name} home lists five tools`, (await page.locator('.list-item').count()) === 5);
  await page.goto(`${address}#/tools/compress`);
  await page.getByRole('radio', { name: 'Paste text' }).check();
  await button('Load synthetic example').click();
  await button('Compress to 5 bands').click();
  await page.getByRole('heading', { name: 'Result' }).waitFor({ timeout: 30000 });
  await tool('Voicing');
  await page.getByRole('slider', { name: /Bass/ }).fill('6');

  await tool('Listen');
  await page.getByTestId('music-file').setInputFiles(wav);
  await matched();
  const volume = page.getByRole('slider', { name: /Volume/ });
  check(`${name} starts at 10% volume`, (await volume.inputValue()) === '0.1');
  check(`${name} compressed version waits for its own fit`, await version(/Compressed/).isDisabled());
  await button('Compress to 5 bands').click();
  await page.waitForFunction(() => !document.querySelectorAll('.versions input')[3].disabled, null, { timeout: 30000 });
  await matched();
  const gains = await page.locator('.versions small').allTextContents();
  check(`${name} every version has its own gain`, new Set(gains).size === 4, gains.join(' | '));

  await button('Play').click();
  await page.waitForTimeout(900);
  const quiet = await page.evaluate(tapLevels);
  check(`${name} plays through a 48 kHz context`, quiet.state === 'running' && quiet.rate === 48000 && quiet.rms > 1e-4, `rms ${round(quiet.rms, 5)}`);
  check(`${name} default volume keeps peaks below -20 dBFS`, quiet.peak < 0.1, `peak ${round(quiet.peak, 4)}`);
  await volume.fill('1');
  const heard = [];
  for (const label of [/Original/, /Corrected/, /With voicing/, /Compressed/]) {
    await version(label).check();
    await page.waitForTimeout(1000);
    heard.push(await page.evaluate(tapLevels));
  }
  check(`${name} full volume stays below -1 dBFS in every version`, heard.every((h) => h.peak > 0.01 && h.peak <= 0.8913), heard.map((h) => round(h.peak)).join(', '));
  check(`${name} versions really differ`, new Set(heard.map((h) => round(h.rms, 4))).size >= 3, heard.map((h) => round(h.rms, 4)).join(', '));
  check(`${name} keeps playing while switching`, await button('Pause').isVisible());

  // A one second loop runs past its end many times and the playhead stays inside.
  await page.getByRole('slider', { name: 'Start' }).fill('12');
  await page.getByRole('slider', { name: 'End' }).fill('13');
  await page.waitForTimeout(300);
  await matched();
  await page.waitForTimeout(300);
  const places = [];
  for (let i = 0; i < 24; i++) {
    places.push(await page.evaluate(() => parseFloat(document.querySelector('.wave-playhead').style.left) * 0.4));
    await page.waitForTimeout(137);
  }
  const wraps = places.filter((p, i) => i > 0 && p < places[i - 1]).length;
  check(`${name} loops the chosen second`, wraps >= 2 && places.every((p) => p >= 11.99 && p <= 13.01), `${wraps} wraps, ${round(Math.min(...places), 2)} to ${round(Math.max(...places), 2)} s`);
  check(`${name} still sounds after many rounds`, (await page.evaluate(tapLevels)).rms > 1e-3);

  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await button('Play').waitFor();
  await page.waitForTimeout(900);
  const paused = await page.evaluate(tapLevels);
  check(`${name} goes quiet when the window loses focus`, paused.state === 'suspended' && (await button('Pause').count()) === 0, paused.state);

  // Blind tests. The order comes from the code, so the right answers are known here only.
  const choose = async (kind, code, trials = '8') => {
    await page.getByRole('radio', { name: kind }).check();
    await page.getByRole('radio', { name: trials, exact: true }).check();
    await page.getByRole('textbox', { name: /Order code/ }).fill(code);
    await button('Start blind test').click();
  };
  const runAbx = async (answerFor) => {
    for (let i = 0; i < 8; i++) {
      await page.getByText(`Trial ${i + 1} of 8`).waitFor();
      if (i === 0) check(`${name} no answer before X was heard`, await button('X is A').isDisabled());
      await button('Hear X').click();
      await button(`X is ${answerFor(i)}`).click();
    }
  };
  const order = trialOrder(0xabc, 8);
  await choose('Can I hear it? (ABX)', 'ABC');
  await runAbx((i) => 'AB'[order[i]]);
  check(`${name} ABX counts right answers`, await page.getByText('8 of 8 right').isVisible());
  check(`${name} ABX reports the odds of guessing`, await page.getByText(/at least this well 0\.4% of the time/).isVisible());
  await button('Same order again').click();
  await runAbx((i) => 'BA'[order[i]]);
  check(`${name} the same code repeats the same order`, await page.getByText('0 of 8 right').isVisible());
  await button('Close').click();

  // Two codes whose first trial differs have to look the same on the page.
  const other = [...Array(64).keys()].map((n) => n + 1).find((seed) => trialOrder(seed, 8)[0] !== order[0]);
  for (const kind of ['Can I hear it? (ABX)', 'Which do I prefer? (A/B)']) {
    const looks = [];
    for (const code of ['ABC', other.toString(16)]) {
      await choose(kind, code);
      for (const slot of kind.includes('ABX') ? ['A', 'B', 'X'] : ['A', 'B']) await button(`Hear ${slot}`).click();
      await button('Pause').click();
      looks.push(await page.evaluate(() => document.querySelector('main').innerHTML.replace(/left: [\d.]+%/g, '')));
      await button('Stop the test').click();
      await button('Close').click();
    }
    check(`${name} ${kind.slice(-5)} page gives nothing away`, looks[0] === looks[1] && looks[0].includes('Trial 1 of 8'), `${looks[0].length} characters compared`);
  }

  const kept = await page.evaluate(async () => ({
    local: JSON.stringify(localStorage),
    session: JSON.stringify(sessionStorage),
    databases: (await indexedDB.databases?.().catch(() => []))?.length ?? 0,
  }));
  check(`${name} saves neither the music nor the volume`, kept.local.includes('LSC') && !/private-name|volume|seed/i.test(kept.local + kept.session) && kept.databases === 0, `${kept.local.length} characters kept`);

  // Layouts, with a result table and a running test on screen.
  for (const [width, height] of [[320, 568], [375, 667], [390, 844], [844, 390], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    for (const lang of ['en', 'zh']) {
      if (lang === 'zh') await button('切换到中文').click();
      const problems = [...(await page.evaluate(sticksOut)), ...(await page.evaluate(cutOff))];
      check(`${name} layout ${width}x${height} ${lang} fits`, problems.length === 0, [...new Set(problems)].slice(0, 4).join(', '));
      await shoot(`listen-${width}-${lang}`);
      await button(lang === 'en' ? 'Start blind test' : '开始盲听').click();
      const inTest = [...(await page.evaluate(sticksOut)), ...(await page.evaluate(cutOff))];
      check(`${name} layout ${width}x${height} ${lang} fits during a test`, inTest.length === 0, [...new Set(inTest)].slice(0, 4).join(', '));
      await shoot(`test-${width}-${lang}`);
      await button(lang === 'en' ? 'Hear X' : '听 X').click();
      await button(lang === 'en' ? 'X is A' : 'X 是 A').click();
      await button(lang === 'en' ? 'Stop the test' : '结束测试').click();
      const after = [...(await page.evaluate(sticksOut)), ...(await page.evaluate(cutOff))];
      check(`${name} layout ${width}x${height} ${lang} fits with results`, after.length === 0, [...new Set(after)].slice(0, 4).join(', '));
      await shoot(`result-${width}-${lang}`);
      await button(lang === 'en' ? 'Close' : '关闭').click();
      if (lang === 'zh') await button('Switch to English').click();
    }
  }
  await page.evaluate(() => {
    const box = document.createElement('div');
    box.className = 'too-wide';
    box.style.width = '3000px';
    box.style.height = '1px';
    document.querySelector('#root').append(box);
  });
  check(`${name}: an element that is too wide is caught`, (await page.evaluate(sticksOut)).includes('div.too-wide'));
  await page.evaluate(() => document.querySelector('.too-wide').remove());
  for (const [fault, selector, style] of [
    ['a label that spills out of its card', '.versions b', 'width:160%'],
    ['a menu that is too low to tap', '.test-pair select', 'min-height:0;height:22px'],
  ]) {
    const before = (await page.evaluate(cutOff)).length;
    await page.evaluate(([at, css]) => (document.querySelector(at).style.cssText = css), [selector, style]);
    check(`${name}: ${fault} is caught`, before === 0 && (await page.evaluate(cutOff)).length === 1);
    await page.evaluate((at) => (document.querySelector(at).style.cssText = ''), selector);
  }

  // The guided flow opens as before, and a reload brings back the EQ but no music and no volume.
  await page.goto(`${address}#/flow/prep`);
  check(`${name} guided flow opens`, await page.getByRole('heading', { name: 'Get your headphones ready' }).isVisible());
  await page.goto(`${address}#/tools/listen`);
  await page.reload();
  check(`${name} a reload forgets the music`, await button('Choose a music file').isVisible());
  await button('Use a synthetic clip').click();
  await matched();
  check(`${name} a reload starts quiet again`, (await page.getByRole('slider', { name: /Volume/ }).inputValue()) === '0.1');
  const broken = join(dir, 'broken.mp3');
  writeFileSync(broken, 'this is not audio');
  await page.getByTestId('music-file').setInputFiles(broken);
  await page.getByRole('alert').waitFor();
  check(`${name} an unreadable file is refused and the old one stays`, await page.getByText('Synthetic clip').isVisible());

  check(`${name} asks no other address for anything`, outside.length === 0, outside.join(', '));
  check(`${name} runs without errors`, errors.length === 0, errors.slice(0, 3).join(' | '));
  await context.close();
}

/* ---------- Run ---------- */

if (!existsSync(offlinePage)) throw new Error('Run npm run build:offline first.');
const packed = readFileSync(offlinePage, 'utf8');
const tags = packed.replace(/(<script[^>]*>)[\s\S]*?<\/script>/g, '$1').replace(/<style>[\s\S]*?<\/style>/g, '');
check(
  'offline file names no local path and loads no other file',
  tags.includes('<div id="root">') && !/\/(Users|home)\/\w/.test(packed) && !/src=|href="(?!data:)/.test(tags),
  `${packed.length} characters, tags: ${tags.length}`,
);
const dir = mkdtempSync(join(tmpdir(), 'sweepeq-listen-'));
const wav = syntheticWav(dir);
const server = await createServer({ root, logLevel: 'error', server: { host: '127.0.0.1', port: 0, hmr: false } });
await server.listen();
const { trialOrder } = await server.ssrLoadModule('/src/lib/blindtest.ts');
const site = existsSync(join(root, 'dist/index.html'))
  ? await preview({ root, logLevel: 'error', preview: { host: '127.0.0.1', port: 0 } })
  : null;
const browsers = [];
try {
  for (const [name, type, args] of [['chromium', chromium, ['--mute-audio']], ['webkit', webkit, []]]) {
    const browser = await type.launch({ headless: true, args });
    browsers.push(browser);
    await signalChecks(name, browser, server.resolvedUrls.local[0], dir);
    await pageChecks(`${name} offline file`, browser, pathToFileURL(offlinePage).href, { dir, trialOrder, wav });
    if (site) await pageChecks(`${name} built site`, browser, site.resolvedUrls.local[0], { dir, trialOrder, wav });
  }
} catch (error) {
  failures.push(`stopped early: ${error.message.split('\n')[0]}`);
  console.error(error.stack);
} finally {
  await Promise.all(browsers.map((b) => b.close()));
  await server.close();
  await site?.close();
  rmSync(dir, { recursive: true, force: true });
}
console.log(`\n${passed} passed, ${failures.length} failed`);
if (!site) console.log('The built site was skipped: run npm run build first.');
if (failures.length) {
  console.log(failures.map((f) => `  ${f}`).join('\n'));
  process.exitCode = 1;
}
