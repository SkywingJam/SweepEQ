// Checks the listening tool in real browsers with synthetic audio only.
// Nothing can be heard: the browsers are headless and muted, and a script that runs
// before the page routes every output through a gain of zero, next to a tap for measuring.
// Every check that could pass by accident also runs on a known fault and has to find it.
//
// Needs Playwright and its browsers (local, or a global @playwright/cli) and ffmpeg.
//   npm run verify:listen [-- --shots <folder>] [--short]
// With --short the long song starts shortly before three minutes instead of at its beginning.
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

/** Turns arrays into the buffer that a deck plays. */
function addBufferHelper() {
  window.toBuffer = (channels, sampleRate) => {
    const buffer = new AudioBuffer({ numberOfChannels: channels.length, length: channels[0].length, sampleRate });
    channels.forEach((samples, i) => buffer.copyToChannel(samples, i));
    return buffer;
  };
}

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
        const program = { buffer: toBuffer([impulse], rate), loop: true, versions: [{ id: 'eq', bands, gain: 0 }] };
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
  const { syntheticClip } = await import('/tests/helpers/clip.ts');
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
  const clip = syntheticClip(rate);
  const top = Math.max(...clip.map((c) => c.reduce((m, x) => Math.max(m, Math.abs(x)), 0)));
  const channels = clip.map((c) => cutLoop(c.map((x) => (x / top) * 0.99), rate, 3.1, 11.4));
  const levels = matchLevels(measure(channels, rate, Object.values(versions), true));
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
        buffer: toBuffer(channels, rate),
        loop: true,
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
    buffer: toBuffer([music], rate),
    loop: true,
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
      const one = { buffer: toBuffer([samples], rate), loop: true, versions: [{ id: 'one', bands: [], gain: 0 }] };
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

/** A song of 200 seconds and a section of 190, both past the old limit of 180, rendered to the end. */
async function longRender() {
  const { buildDeck } = await import('/src/audio/player.ts');
  const { cutLoop } = await import('/src/audio/loop.ts');
  const rate = 48000;
  const seconds = 200;
  // The pitch rises all the time, so every moment of it is different.
  const song = new Float32Array(seconds * rate);
  for (let i = 0; i < song.length; i++) {
    const t = i / rate;
    song[i] = 0.5 * Math.sin(2 * Math.PI * (200 * t + 2 * t * t));
  }
  const versions = [
    { id: 'one', bands: [], gain: 0 },
    { id: 'two', bands: [{ type: 'PK', freq: 900, gain: 9, q: 1 }], gain: -6 },
  ];
  const render = async (samples, loop, length, switches) => {
    const ctx = new OfflineAudioContext(1, length * rate, rate);
    const deck = buildDeck(ctx, { buffer: toBuffer([samples], rate), loop, versions }, 'one', ctx.destination);
    deck.source.start();
    for (const [time, id] of switches) void ctx.suspend(time).then(() => (deck.select(id), ctx.resume()));
    return (await ctx.startRendering()).getChannelData(0);
  };
  const apart = (x, y, from, to, shift = 0) => {
    let max = 0;
    for (let i = from * rate; i < to * rate; i++) max = Math.max(max, Math.abs(x[i] - (y[i - shift] ?? 0)));
    return max;
  };
  const once = await render(song, false, seconds + 3, [[100, 'two'], [170, 'one']]);
  const endless = await render(song, true, seconds + 3, []);
  const section = cutLoop(song, rate, 5, 195);
  const looped = await render(section, true, 203, []);
  return {
    before: apart(once, song, 0, 100),
    other: apart(once, song, 110, 170),
    after: apart(once, song, 171, seconds),
    tail: apart(once, [], seconds, seconds + 3),
    repeats: apart(endless, [], seconds, seconds + 3),
    sectionFrames: section.length,
    sectionRound: apart(looped, looped, 191, 203, section.length),
  };
}

async function wholeLoudness() {
  const { measure } = await import('/src/dsp/loudness.ts');
  const { channelsOf } = await import('/src/audio/player.ts');
  const [file] = document.querySelector('input').files;
  const buffer = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await file.arrayBuffer());
  return measure(channelsOf(buffer), buffer.sampleRate, [[]], false)[0];
}

/** Loudness and true peak from ffmpeg, which shares no code with the app. */
function ffmpegLevels(dir, rate, pcm) {
  const file = join(dir, 'render.f32');
  writeFileSync(file, Buffer.from(pcm, 'base64'));
  return fileLevels(file, ['-f', 'f32le', '-ar', String(rate), '-ac', '2']);
}
function fileLevels(file, format = []) {
  const { stderr, status } = spawnSync(
    'ffmpeg',
    ['-hide_banner', '-nostdin', ...format, '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'],
    { encoding: 'utf8', maxBuffer: 2 ** 26 },
  );
  const summary = stderr.slice(stderr.lastIndexOf('Summary:'));
  const lufs = Number(/I:\s+(-?[\d.]+) LUFS/.exec(summary)?.[1]);
  const peak = Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(summary)?.[1]);
  if (status !== 0 || !Number.isFinite(lufs) || !Number.isFinite(peak)) throw new Error(`ffmpeg failed: ${stderr.slice(-400)}`);
  return { lufs, peak };
}

async function signalChecks(name, browser, url, dir, longWav) {
  const page = await browser.newPage();
  await page.addInitScript(muteOutput);
  await page.addInitScript(addBufferHelper);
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

  await page.setContent('<input type="file">');
  await page.locator('input').setInputFiles(longWav);
  const app = await page.evaluate(wholeLoudness);
  const truth = fileLevels(longWav);
  check(`${name} loudness of a whole song agrees with ffmpeg`, Math.abs(app.loudness - truth.lufs) <= 0.1 && Math.abs(app.peak - truth.peak) <= 0.2, `app ${round(app.loudness, 2)} LUFS ${round(app.peak, 2)} dBFS, ffmpeg ${truth.lufs} and ${truth.peak}`);

  const long = await page.evaluate(longRender);
  check(`${name} 200 s song plays exactly, also from 180 s to its end`, long.before < 1e-6 && long.after < 1e-4, `differences ${long.before.toExponential(1)} and ${long.after.toExponential(1)}`);
  check(`${name} 200 s song: another version is caught as different`, long.other > 0.1, round(long.other));
  check(`${name} 200 s song is silent after its end`, long.tail < 1e-3, long.tail.toExponential(1));
  check(`${name} 200 s song: one that starts over is caught`, long.repeats > 0.1, round(long.repeats));
  check(`${name} loops a section of 190 s`, long.sectionFrames === 190 * 48000 && long.sectionRound < 1e-6, `${long.sectionFrames} samples`);
  await page.close();
}

/* ---------- The finished page ---------- */

const LONG_SECONDS = 200;
const STEP_SECONDS = 10;
/** The long file has a new pitch every ten seconds, so the sound itself tells the place. */
const pitchAt = (t) => 400 + 40 * Math.floor(t / STEP_SECONDS);

/** A 40 second stereo file at 44.1 kHz: two steady tones plus a beat. Or a longer one with another tone in it. */
function syntheticWav(dir, name = 'synthetic-private-name.wav', seconds = 40, tone = () => 440) {
  const rate = 44100;
  const frames = rate * seconds;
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
      const x = 0.35 * beat + 0.3 * Math.sin(2 * Math.PI * (tone(t) + side) * t) + 0.25 * Math.sin(2 * Math.PI * 3100 * t);
      data.writeInt16LE(Math.round(x * 32767), 44 + i * 4 + side * 2);
    }
  }
  const file = join(dir, name);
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

/** Strongest frequency between 300 and 1300 Hz. */
const tapPitch = () => {
  const tap = window.__tap;
  const data = new Float32Array(tap.frequencyBinCount);
  tap.smoothingTimeConstant = 0;
  tap.getFloatFrequencyData(data);
  const width = tap.context.sampleRate / tap.fftSize;
  let best = Math.ceil(300 / width);
  for (let i = best; i < 1300 / width; i++) if (data[i] > data[best]) best = i;
  return best * width;
};
const songPlace = () => ({
  at: document.querySelector('.song-place input')?.valueAsNumber ?? parseFloat(document.querySelector('.wave-playhead').style.left) * 2,
  playing: document.querySelector('.transport .button.sounding') !== null,
  clock: performance.now() / 1000,
});

/** Says what is wrong with a run that should go from one place to the end of the song without a jump. */
function runProblems(places, from) {
  const problems = [];
  if (Math.abs(places[0].at - from) > 1.5) problems.push(`began at ${round(places[0].at, 1)}`);
  if (places.at(-1).at < LONG_SECONDS - 1.5) problems.push(`ended at ${round(places.at(-1).at, 1)}`);
  places.forEach((p, i) => {
    const last = places[i - 1];
    if (last && Math.abs(p.at - last.at - (p.clock - last.clock)) > 0.3) problems.push(`jump at ${round(p.at, 1)}`);
    const into = p.at % STEP_SECONDS;
    if (into > 1.2 && into < 9.5 && Math.abs(p.pitch - pitchAt(p.at)) > 4) problems.push(`${Math.round(p.pitch)} Hz at ${round(p.at, 1)}`);
  });
  return problems;
}

/** The whole of a song longer than three minutes, in real time, with switches on the way. */
async function longChecks(name, browser, address, { longWav, trialOrder }, full) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US' });
  await context.addInitScript(muteOutput);
  const page = await context.newPage();
  const button = (label) => page.getByRole('button', { name: label });
  const radio = (label) => page.getByRole('radio', { name: label });
  const matched = () => page.waitForFunction(() => ['', 'The volume is matched across the EQs.'].includes(document.querySelector('.volume-note')?.textContent), null, { timeout: 60000 });
  const seek = async (to) => {
    const { x, y, width, height } = await page.locator('.wave').boundingBox();
    await page.mouse.click(x + (width * to) / LONG_SECONDS, y + height / 2);
  };
  const follow = async (until, each = () => {}) => {
    const places = [];
    while (places.length < 400) {
      const pitch = await page.evaluate(tapPitch);
      const place = await page.evaluate(songPlace);
      if (!place.playing) break;
      places.push({ ...place, pitch });
      await each(place.at);
      if (until && places.length >= until) break;
      await page.waitForTimeout(place.at > LONG_SECONDS - 5 ? 200 : 1000);
    }
    return places;
  };

  // Without any EQ the other versions are disabled, with no advice around them.
  await page.goto(`${address}#/tools/listen`);
  const choices = await page.getByRole('main').getByRole('button').allTextContents();
  check(`${name} offers a file and nothing else`, choices.join() === 'Choose a music file', choices.join(', '));
  await page.getByTestId('music-file').setInputFiles(longWav);
  const began = Date.now();
  await matched();
  const took = Date.now() - began;
  const off = await page.locator('.versions input').evaluateAll((all) => all.map((e) => e.disabled));
  const around = await page.getByRole('main').getByRole('button').allTextContents();
  check(`${name} disables versions without an EQ and gives no advice`, off.join() === 'false,true,true,true' && around.join() === 'Replace,Remove,Play,Restart' && (await page.locator('main details').count()) === 0, around.join(', '));

  await page.getByRole('navigation').getByRole('button', { name: 'Compress', exact: true }).click();
  await radio('Paste text').check();
  await button('Load synthetic example').click();
  await page.getByRole('navigation').getByRole('button', { name: 'Listen', exact: true }).click();
  await matched();
  await page.waitForFunction(() => !document.querySelectorAll('.versions input')[1].disabled, null, { timeout: 60000 });
  check(`${name} chooses the whole song first`, await radio('Whole song').isChecked(), `read and measured in ${took} ms`);
  const said = await page.getByRole('main').textContent();
  check(`${name} says that the volume is matched, without figures`, said.includes('The volume is matched across the EQs.') && !/LUFS|dBFS/.test(said));

  // From the first second to the last, or from shortly before three minutes.
  const from = full ? 0 : 172;
  if (from) await seek(from);
  await button('Play').click();
  await page.waitForTimeout(700);
  const marks = [[60, 1], [120, 0], [179, 1], [185, 0], [190, 1]].filter(([at]) => at > from);
  let switched = 0;
  const places = await follow(0, async (at) => {
    if (switched < marks.length && at >= marks[switched][0]) await page.locator('.versions input').nth(marks[switched++][1]).check();
  });
  const problems = runProblems(places, from);
  const late = places.filter((p) => p.at > 180).length;
  check(
    `${name} plays from ${from} s across 180 s to the end while switching`,
    problems.length === 0 && late > 5 && switched === marks.length,
    problems.slice(0, 4).join(', ') || `${places.length} places, ${late} after 180 s, last ${round(places.at(-1).at, 1)} s, ${switched} switches, ${round(places.at(-1).clock - places[0].clock, 1)} s on the clock`,
  );
  const ended = await page.evaluate(songPlace);
  check(`${name} stops at the end and goes back to the start`, !ended.playing && ended.at === 0 && (await button('Play').isEnabled()));

  // ABX in the song: every trial begins at the place that was chosen, here past three minutes.
  await seek(185);
  await page.getByRole('radio', { name: '8', exact: true }).check();
  await page.getByRole('textbox', { name: /Order code/ }).fill('5EED');
  await button('Start blind test').click();
  const order = trialOrder(0x5eed, 8);
  const starts = [];
  for (let i = 0; i < 8; i++) {
    await page.getByText(`Trial ${i + 1} of 8`).waitFor();
    starts.push((await page.evaluate(songPlace)).at);
    for (const slot of ['A', 'B', 'X']) {
      await button(`Hear ${slot}`).click();
      await page.waitForTimeout(150);
    }
    await button(`X is ${'AB'[order[i]]}`).click();
  }
  check(`${name} ABX works in the whole song`, await page.getByText('8 of 8 right').isVisible());
  check(`${name} ABX trials start over past 180 s`, starts.every((at) => at >= 184 && at < 187), starts.map((at) => round(at, 1)).join(', '));
  await button('Close').click();

  // Over to the loop and back while the music runs.
  await seek(75);
  await button('Play').click();
  await radio('Loop a section').check();
  await page.locator('.song-place').waitFor({ state: 'detached' });
  await matched();
  await page.waitForTimeout(800);
  const inLoop = await page.evaluate(songPlace);
  check(`${name} changes to the loop without stopping`, inLoop.playing && inLoop.at >= 67 && inLoop.at <= 87, `${round(inLoop.at, 1)} s`);
  await page.getByRole('slider', { name: 'Start' }).fill('181');
  await page.getByRole('slider', { name: 'End' }).fill('184');
  await page.waitForTimeout(300);
  await matched();
  await page.waitForTimeout(800);
  const rounds = await follow(8);
  const wraps = rounds.filter((p, i) => i > 0 && p.at < rounds[i - 1].at).length;
  check(`${name} loops a section chosen past 180 s`, wraps >= 2 && rounds.every((p) => p.at >= 180.9 && p.at <= 184.1 && Math.abs(p.pitch - pitchAt(p.at)) < 4), `${wraps} wraps`);
  check(`${name}: a loop is caught as not playing through`, runProblems(rounds, 181).length > 0, runProblems(rounds, 181)[0]);
  await radio('Whole song').check();
  await page.waitForFunction(() => document.querySelector('.song-place input')?.disabled === false, null, { timeout: 60000 });
  await page.waitForTimeout(300);
  const back = await page.evaluate(songPlace);
  check(`${name} changes back to the song at the same moment`, back.playing && back.at >= 180.9 && back.at < 187, `${round(back.at, 1)} s`);
  await button('Pause').click();
  await radio('Loop a section').check();
  await page.getByRole('slider', { name: 'Start' }).fill('3');
  await page.getByRole('slider', { name: 'End' }).fill('199');
  await page.waitForTimeout(300);
  await matched();
  const ends = await page.locator('.section-ends output').allTextContents();
  check(`${name} accepts a section longer than three minutes`, ends.join() === '0:03.0,3:19.0', ends.join(' to '));
  await context.close();
}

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
  const matched = () => page.waitForFunction(() => ['', 'The volume is matched across the EQs.'].includes(document.querySelector('.volume-note')?.textContent), null, { timeout: 60000 });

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
  await tool('Compress');
  await button('Compress to 5 bands').click();
  await page.getByRole('heading', { name: 'Result' }).waitFor({ timeout: 30000 });
  await tool('Listen');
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
  await page.getByRole('radio', { name: 'Loop a section' }).check();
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
      await page.getByRole('radio', { name: lang === 'en' ? 'Whole song' : '整首歌' }).check();
      await page.locator('.song-place').waitFor();
      const inSong = [...(await page.evaluate(sticksOut)), ...(await page.evaluate(cutOff))];
      check(`${name} layout ${width}x${height} ${lang} fits with the whole song`, inSong.length === 0, [...new Set(inSong)].slice(0, 4).join(', '));
      await shoot(`song-${width}-${lang}`);
      // The test below runs in the song on one half of the layouts and in the loop on the other.
      if (lang === 'en') await page.getByRole('radio', { name: 'Loop a section' }).check();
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
      if (lang === 'zh') await page.getByRole('radio', { name: '循环片段' }).check();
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
  // The page draws itself after it has loaded, sometimes a moment after this script goes on.
  await page.locator('main .panel').waitFor();
  check(`${name} a reload forgets the music`, (await button('Choose a music file').isVisible()) && (await page.locator('.track-name').count()) === 0);
  await page.getByTestId('music-file').setInputFiles(wav);
  await matched();
  check(`${name} a reload starts quiet again`, (await page.getByRole('slider', { name: /Volume/ }).inputValue()) === '0.1');
  const broken = join(dir, 'broken.mp3');
  writeFileSync(broken, 'this is not audio');
  await page.getByTestId('music-file').setInputFiles(broken);
  await page.getByRole('alert').waitFor();
  check(`${name} an unreadable file is refused and the old one stays`, await page.getByText('synthetic-private-name.wav').isVisible());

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
const longWav = syntheticWav(dir, 'synthetic-long.wav', LONG_SECONDS, pitchAt);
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
    await signalChecks(name, browser, server.resolvedUrls.local[0], dir, longWav);
    await pageChecks(`${name} offline file`, browser, pathToFileURL(offlinePage).href, { dir, trialOrder, wav });
    await longChecks(`${name} offline file`, browser, pathToFileURL(offlinePage).href, { longWav, trialOrder }, !process.argv.includes('--short'));
    if (site) {
      await pageChecks(`${name} built site`, browser, site.resolvedUrls.local[0], { dir, trialOrder, wav });
      await longChecks(`${name} built site`, browser, site.resolvedUrls.local[0], { longWav, trialOrder }, false);
    }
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
