import { describe, expect, it } from 'vitest';
import { formatApo, MAX_BANDS, parseApo } from '../src/dsp/apo';
import type { Band } from '../src/dsp/bands';

const codes = (text: string) => parseApo(text).issues.map((i) => [i.line, i.code]);

describe('parseApo', () => {
  it('reads peaks, shelves and the preamp', () => {
    const parsed = parseApo(
      '﻿# invented\r\nPreamp: -5.5 dB\r\n\r\nFilter 1: ON LSC Fc 100 Hz Gain 4.0 dB Q 0.70\r\n' +
        'Filter: ON PK Fc 1,234.5 Hz Gain −3 dB Q 1.5 # note\r\n\tfilter 3: on hsc fc 8 kHz gain +2 dB q .7',
    );
    expect(parsed).toEqual({
      preamp: -5.5,
      disabled: 0,
      issues: [],
      bands: [
        { type: 'LSC', freq: 100, gain: 4, q: 0.7 },
        { type: 'PK', freq: 1234.5, gain: -3, q: 1.5 },
        { type: 'HSC', freq: 8000, gain: 2, q: 0.7 },
      ],
    });
  });

  it('adds up several preamps and skips filters that are off', () => {
    const parsed = parseApo(
      'Preamp: -2 dB\nPreamp: -1.5 dB\nFilter 1: OFF PK Fc 100 Hz Gain 3 dB Q 1\nFilter 2: ON None\nDevice: all\nChannel: all',
    );
    expect(parsed).toEqual({ preamp: -3.5, disabled: 1, bands: [], issues: [] });
  });

  it('names the line of everything it cannot use', () => {
    expect(
      codes(
        [
          'Filter 1: ON LS Fc 100 Hz Gain 3 dB',
          'Filter 2: ON PK Fc 100 Hz Gain 3 dB',
          'Filter 3: ON PK Fc 100 Hz Gain 3,5 dB Q 1',
          'Filter 4: ON PK Fc 100000 Hz Gain 3 dB Q 1',
          'Filter 5: ON PK Fc 100 Hz Gain 3 dB Q 0',
          'GraphicEQ: 20 1; 100 2',
          'Channel: L',
          'Preamp: loud',
          'PK Fc 100 Hz Gain 3 dB Q 1',
          'Filter 6: ON PK Fc 1.2.3 Hz Gain 3 dB Q 1',
        ].join('\n'),
      ),
    ).toEqual([
      [1, 'unsupportedType'],
      [2, 'malformed'],
      [3, 'malformed'],
      [4, 'range'],
      [5, 'range'],
      [6, 'command'],
      [7, 'command'],
      [8, 'malformed'],
      [9, 'malformed'],
      [10, 'malformed'],
    ]);
  });

  it('stops at the band limit', () => {
    const line = 'Filter: ON PK Fc 100 Hz Gain 1 dB Q 1\n';
    expect(parseApo(line.repeat(MAX_BANDS)).issues).toEqual([]);
    const over = parseApo(line.repeat(MAX_BANDS + 1));
    expect(over.bands).toHaveLength(MAX_BANDS);
    expect(over.issues).toMatchObject([{ line: MAX_BANDS + 1, code: 'tooMany' }]);
  });
});

it('writes text that reads back as the same bands', () => {
  const bands: Band[] = [
    { type: 'LSC', freq: 105, gain: 4.3, q: 0.71 },
    { type: 'PK', freq: 2829.88, gain: -3.05, q: 2.5 },
    { type: 'HSC', freq: 9000, gain: -2, q: 0.7 },
  ];
  const text = formatApo(bands, -4.4);
  expect(text).toBe(
    'Preamp: -4.4 dB\n' +
      'Filter 1: ON LSC Fc 105 Hz Gain 4.3 dB Q 0.71\n' +
      'Filter 2: ON PK Fc 2829.88 Hz Gain -3.05 dB Q 2.50\n' +
      'Filter 3: ON HSC Fc 9000 Hz Gain -2.0 dB Q 0.70\n',
  );
  expect(parseApo(text)).toEqual({ bands, preamp: -4.4, disabled: 0, issues: [] });
});
