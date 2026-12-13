import type { Band, BandType } from './bands';

export type IssueCode =
  | 'unsupportedType'
  | 'malformed'
  | 'range'
  | 'command'
  | 'tooMany';

export interface ApoIssue {
  line: number;
  code: IssueCode;
  text: string;
}

export interface ParsedApo {
  bands: Band[];
  /** Sum of the Preamp lines in dB, or null when there are none. */
  preamp: number | null;
  disabled: number;
  issues: ApoIssue[];
}

export const MAX_BANDS = 64;

const FILTER_LINE = /^Filter\s*\d*\s*:\s*(.*)$/i;
const NUMBER = String.raw`([+-]?[\d.,]+)`;
const PREAMP = new RegExp(String.raw`^Preamp\s*:\s*${NUMBER}\s*dB$`, 'i');
const BAND = new RegExp(
  String.raw`^(PK|PEQ|LSC|HSC)\s+Fc\s+${NUMBER}\s*(k?)Hz\s+Gain\s+${NUMBER}\s*dB\s+Q\s+${NUMBER}$`,
  'i',
);
// These change the sound in ways a list of bands cannot describe.
const COMMAND = /^(GraphicEQ|Include|Convolution|Copy|Delay|MultiConvolution|VSTPlugin|If|ElseIf|Else|Eval)\s*:/i;
const CHANNEL = /^Channel\s*:\s*(.*)$/i;

/** Accepts 1234.5 and 1,234.5. A decimal comma is ambiguous, so it is rejected. */
function parseNumber(text: string): number {
  if (/^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)) return Number(text.replaceAll(',', ''));
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(text) ? Number(text) : NaN;
}

const clean = (line: string): string =>
  line
    .replace(/[﻿​]/g, '')
    .replace(/[−–]/g, '-')
    .replace(/：/g, ':')
    .replace(/#.*$/, '')
    .replace(/\s+/g, ' ')
    .trim();

export function parseApo(source: string): ParsedApo {
  const result: ParsedApo = { bands: [], preamp: null, disabled: 0, issues: [] };
  source.split(/\r\n|\r|\n/).forEach((raw, index) => {
    const text = clean(raw);
    if (!text) return;
    const report = (code: IssueCode) => result.issues.push({ line: index + 1, code, text });

    if (/^Preamp\b/i.test(text)) {
      const value = parseNumber(PREAMP.exec(text)?.[1] ?? '');
      if (!Number.isFinite(value)) report('malformed');
      else if (Math.abs(value) > 100) report('range');
      else result.preamp = (result.preamp ?? 0) + value;
      return;
    }
    if (COMMAND.test(text)) return report('command');
    const channel = CHANNEL.exec(text);
    if (channel) {
      if (!/^(all|L R|R L)$/i.test(channel[1]!)) report('command');
      return;
    }

    const filter = FILTER_LINE.exec(text);
    if (!filter) {
      if (/\bFc\b/i.test(text)) report('malformed');
      return;
    }
    const body = filter[1]!;
    if (/^OFF\b/i.test(body)) {
      result.disabled++;
      return;
    }
    const on = /^ON\s+(.*)$/i.exec(body);
    if (!on) return report('malformed');
    if (/^None\b/i.test(on[1]!)) return;
    const match = BAND.exec(on[1]!);
    if (!match) {
      const type = /^\S+/.exec(on[1]!)![0].toUpperCase();
      return report(['PK', 'PEQ', 'LSC', 'HSC'].includes(type) ? 'malformed' : 'unsupportedType');
    }
    const freq = parseNumber(match[2]!) * (match[3] ? 1000 : 1);
    const gain = parseNumber(match[4]!);
    const q = parseNumber(match[5]!);
    if (![freq, gain, q].every(Number.isFinite)) return report('malformed');
    if (freq < 5 || freq > 23000 || Math.abs(gain) > 40 || q < 0.05 || q > 100) {
      return report('range');
    }
    if (result.bands.length === MAX_BANDS) return report('tooMany');
    const type = match[1]!.toUpperCase();
    result.bands.push({ type: type === 'PEQ' ? 'PK' : (type as BandType), freq, gain, q });
  });
  return result;
}

const trim = (value: number, digits: number): string => String(Number(value.toFixed(digits)));

/** At least one decimal, at most two: -3.0, 4.27. */
export const formatGain = (value: number): string => {
  const text = trim(value, 2);
  return text.includes('.') ? text : `${text}.0`;
};

export function formatApo(bands: readonly Band[], preamp: number): string {
  return [
    `Preamp: ${formatGain(preamp)} dB`,
    ...bands.map(
      (b, i) =>
        `Filter ${i + 1}: ON ${b.type} Fc ${trim(b.freq, 2)} Hz Gain ${formatGain(b.gain)} dB Q ${b.q.toFixed(2)}`,
    ),
    '',
  ].join('\n');
}
