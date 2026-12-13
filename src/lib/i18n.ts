import type { IssueCode } from '../dsp/apo';
import type { Mode } from '../dsp/compress';
import type { VoicingId } from '../dsp/voicing';
import type { AnnotationError, MarkerType } from './annotations';
import type { Region } from './freq';
import type { Lang } from './prefs';
import type { TestKind } from './blindtest';
import type { Tool } from './route';
import { MAX_SECTION, type TrackError } from './useTrack';
import type { VersionId } from './versions';

export interface Dict {
  title: string;
  tagline: string;
  tools: { label: string } & Record<Tool, { name: string; desc: string }>;
  theme: { toDark: string; toLight: string };
  otherLang: { label: string; aria: string };
  guide: string;
  back: string;
  exit: string;
  next: string;
  play: string;
  stop: string;
  undo: string;
  volume: string;
  volumeHint: string;
  audioFailed: string;
  silentHint: string;
  regions: Record<Region, string>;
  markers: Record<MarkerType, string>;
  sweep: {
    title: string;
    intro: string;
    play: string;
    stop: string;
    tone: string;
    stopTone: string;
    position: string;
    undo: string;
    list: string;
    empty: string;
    region: (n: number) => string;
    remove: (n: number) => string;
    markerFreq: (type: string, n: number) => string;
    add: string;
    nested: string;
    secondPeak: string;
    errors: Record<AnnotationError, (n: number) => string>;
    next: string;
    skip: string;
  };
  tune: {
    title: string;
    intro: string;
    emptyTitle: string;
    empty: string;
    toSweep: string;
    progress: (current: number, total: number) => string;
    pass: (n: number) => string;
    slider: string;
    softer: string;
    harsher: string;
    play: string;
    stop: string;
    next: string;
    finish: string;
    results: string;
    resultsIntro: (passes: number) => string;
    again: string;
    back: string;
    voicing: string;
    compress: (count: number) => string;
  };
  voicing: {
    title: string;
    intro: string;
    controls: Record<VoicingId, { name: string; hint: string; low: string; high: string }>;
    reset: string;
    base: Record<'tuned' | 'paste' | 'flat', (bands: number) => string>;
    blocked: string;
    options: string;
  };
  compress: {
    title: string;
    intro: string;
    source: string;
    fromTune: string;
    fromText: string;
    noTune: string;
    voicing: string;
    noVoicing: string;
    editVoicing: string;
    textLabel: string;
    example: string;
    clear: string;
    found: (bands: number, disabled: number) => string;
    preampNote: (db: string) => string;
    issue: (line: number, code: IssueCode) => string;
    moreIssues: (n: number) => string;
    bands: string;
    fewer: string;
    more: string;
    mode: string;
    modes: Record<Mode, { name: string; hint: string }>;
    limit: string;
    limitHint: string;
    run: (count: number) => string;
    running: string;
    failed: string;
    timeout: string;
    retry: string;
    waiting: string;
    result: string;
    bandChange: string;
    rms: string;
    worst: string;
    at: (freq: string) => string;
    preamp: string;
    wasPreamp: (db: string) => string;
    range: string;
    unchanged: string;
    flat: string;
    shelfKept: string;
    otherShelf: string;
    kept: string;
    columns: { type: string; freq: string; gain: string; q: string };
  };
  listen: {
    title: string;
    intro: string;
    choose: string;
    demo: string;
    local: string;
    reading: string;
    demoName: string;
    replace: string;
    remove: string;
    errors: Record<TrackError, string>;
    section: string;
    from: string;
    to: string;
    seconds: (n: string) => string;
    sectionHint: string;
    pause: string;
    restart: string;
    source: string;
    version: string;
    versions: Record<VersionId, string>;
    bands: (n: number) => string;
    missing: {
      corrected: string;
      blocked: string;
      voiced: string;
      compressed: string;
      sweep: string;
      paste: string;
      voicing: string;
    };
    measuring: string;
    matched: (lufs: string, peak: string) => string;
    tooQuiet: string;
    measureFailed: string;
    how: string;
    limits: string[];
    test: {
      title: string;
      kind: string;
      kinds: Record<TestKind, { name: string; hint: string }>;
      first: string;
      second: string;
      trials: string;
      needed: (right: number, trials: number) => string;
      code: string;
      codeHint: string;
      codeBad: string;
      start: string;
      wait: string;
      trial: (current: number, total: number) => string;
      ask: Record<TestKind, string>;
      play: string;
      same: (slot: string) => string;
      prefer: (slot: string) => string;
      none: string;
      listenFirst: Record<TestKind, string>;
      stop: string;
      right: (right: number, total: number) => string;
      votes: string;
      chance: (percent: string) => string;
      chanceAb: (percent: string) => string;
      verdict: Record<TestKind, { clear: string; unclear: string }>;
      stopped: (done: number, planned: number) => string;
      columns: { was: (slot: string) => string; said: string; preferred: string };
      correct: string;
      wrong: string;
      again: string;
      repeat: string;
      close: string;
    };
  };
  chart: {
    show: string;
    both: string;
    original: string;
    compressed: string;
    tuned: string;
    before: string;
    voiced: string;
    label: string;
  };
  export: { title: string; copy: string; copied: string; copyFailed: string; download: string };
  home: {
    title: string;
    lead: string;
    start: string;
    resume: string;
    existing: string;
    clear: string;
    saved: (parts: string[]) => string;
    marks: (n: number) => string;
    tuned: (n: number) => string;
    text: (n: number) => string;
    voicing: string;
    tools: string;
  };
  flow: {
    progress: string;
    prep: { title: string; rows: { title: string; sub?: string }[] };
    volume: { title: string; lead: string };
    listen: { title: string; lead: string; hint: string };
    mark: { title: string; lead: string; mark: string; key: string; none: string };
    tuneIntro: { title: string; lead: string; rows: string[]; note: string; start: string };
    tune: { title: string; lead: string; next: string; finish: string; count: (a: number, b: number) => string };
    result: { title: string; lead: (passes: number) => string; again: string };
    voicing: { title: string; lead: string };
    slots: {
      title: string;
      lead: string;
      limited: { title: string; sub: string };
      unlimited: { title: string; sub: string };
      have: (n: number) => string;
      go: string;
      busy: string;
    };
    done: {
      title: string;
      lead: string;
      fitted: (from: number, to: number, rms: string) => string;
      refitted: (to: number, rms: string) => string;
      plain: (n: number) => string;
      flat: string;
      preamp: string;
      copy: string;
      toTools: string;
      restart: string;
    };
    import: {
      title: string;
      lead: string;
      label: string;
      found: (n: number) => string;
      empty: string;
      issues: (n: number) => string;
    };
  };
  privacy: string;
}

const en: Dict = {
  title: 'SweepEQ: tune headphones by ear',
  tagline: 'Headphone EQ by ear',
  tools: {
    label: 'Tools',
    sweep: { name: 'Sweep', desc: 'Find what sticks out' },
    tune: { name: 'Tune', desc: 'Set each gain by listening blind' },
    voicing: { name: 'Voicing', desc: 'Warmth, bass, treble, soundstage' },
    compress: { name: 'Compress', desc: 'Fit an EQ into fewer bands' },
    listen: { name: 'Listen', desc: 'Compare with your own music, also blind' },
  },
  theme: { toDark: 'Switch to dark theme', toLight: 'Switch to light theme' },
  otherLang: { label: '中文', aria: '切换到中文' },
  guide: 'Guide',
  back: 'Back',
  exit: 'Exit',
  next: 'Continue',
  play: 'Play',
  stop: 'Stop',
  undo: 'Undo',
  volume: 'Volume',
  volumeHint: 'Starts low. Raise it slowly.',
  audioFailed: 'The browser could not start audio. Check the output device, then press play again.',
  silentHint: 'No sound on an iPhone? Turn off silent mode.',
  regions: {
    sub: 'Sub-bass',
    bass: 'Bass',
    lowMid: 'Low mids',
    mid: 'Mids',
    upperMid: 'Upper mids',
    treble: 'Treble',
    air: 'Air',
  },
  markers: { start: 'Start', peak: 'Peak', end: 'End' },
  sweep: {
    title: 'Mark what sticks out',
    intro: 'Play the sweep. When a tone suddenly gets loud or sharp, mark it.',
    play: 'Play sweep',
    stop: 'Stop',
    tone: 'Hold tone',
    stopTone: 'Stop tone',
    position: 'Frequency',
    undo: 'Undo',
    list: 'Marks',
    empty: 'No marks yet. One peak is enough to continue. Add a start and an end to set its width.',
    region: (n) => `Mark ${n}`,
    remove: (n) => `Delete mark ${n}`,
    markerFreq: (type, n) => `${type} of mark ${n}, in Hz`,
    add: 'Mark here as',
    nested: 'Two starts or two ends in a row. Check whether one is missing its partner.',
    secondPeak: 'This region already has a peak. Delete that one first.',
    errors: {
      incomplete: (n) => `Mark ${n} needs both a start and an end, or only a peak.`,
      order: (n) => `In mark ${n}, the start has to be lower than the end.`,
      bounds: (n) => `In mark ${n}, the peak has to sit between the start and the end.`,
    },
    next: 'Set the gains',
    skip: 'I already have EQ settings',
  },
  tune: {
    title: 'Set each gain by ear',
    intro: 'Raise the slider until you recognise the harsh sound. Then lower it until that sound blends into the noise.',
    emptyTitle: 'Nothing to tune yet',
    empty: 'Mark at least one peak in the sweep first.',
    toSweep: 'Go to the sweep',
    progress: (current, total) => `Peak ${current} of ${total}`,
    pass: (n) => `Pass ${n}`,
    slider: 'Gain of this peak',
    softer: 'Softer',
    harsher: 'Harsher',
    play: 'Play noise',
    stop: 'Stop',
    next: 'Next peak',
    finish: 'Show result',
    results: 'Your EQ',
    resultsIntro: (passes) =>
      passes === 1 ? 'From one pass. A second pass evens out guesses.' : `Average of ${passes} passes.`,
    again: 'Do another pass',
    back: 'Back to the result',
    voicing: 'Adjust the voicing',
    compress: (count) => `Compress to ${count} bands`,
  },
  voicing: {
    title: 'Shape it to your taste',
    intro: 'These sliders sit on top of your corrections. Leave them in the middle to change nothing.',
    controls: {
      warmth: { name: 'Temperature', hint: 'Tilts the whole curve around 1 kHz.', low: 'Cooler', high: 'Warmer' },
      bass: { name: 'Bass', hint: 'Raises or lowers everything below about 100 Hz.', low: 'Less', high: 'More' },
      treble: { name: 'Treble', hint: 'Raises or lowers everything above about 8 kHz.', low: 'Darker', high: 'Brighter' },
      stage: { name: 'Soundstage', hint: 'Moves voices closer or further back, between 1 and 2 kHz.', low: 'Closer', high: 'Wider' },
    },
    reset: 'Reset all',
    base: {
      tuned: (bands) => `On top of your listening test with ${bands} ${bands === 1 ? 'band' : 'bands'}.`,
      paste: (bands) => `On top of your pasted EQ with ${bands} ${bands === 1 ? 'band' : 'bands'}.`,
      flat: () => 'No corrections yet, so this starts from a flat curve.',
    },
    blocked: 'Some lines of the pasted text need fixing first. You find them in the last step.',
    options: 'Compression options',
  },
  compress: {
    title: 'Fit it into fewer bands',
    intro: 'Keep the sound of a long EQ on a device with only a few filter slots.',
    source: 'Curve to compress',
    fromTune: 'Listening test',
    fromText: 'Paste text',
    noTune: 'Finish a listening test first, or paste your EQ as text.',
    voicing: 'Voicing',
    noVoicing: 'none',
    editVoicing: 'Change',
    textLabel: 'Equalizer APO text',
    example: 'Load synthetic example',
    clear: 'Clear',
    found: (bands, disabled) =>
      `${bands} ${bands === 1 ? 'band' : 'bands'}${disabled ? `, ${disabled} switched off` : ''}`,
    preampNote: (db) => `The preamp of ${db} dB is not part of the curve. You get a new one with the result.`,
    issue: (line, code) =>
      `Line ${line}: ${
        {
          unsupportedType: 'only PK, LSC and HSC filters work here.',
          malformed: 'could not read this line. It needs Fc, Gain and Q.',
          range: 'a value is outside the supported range.',
          command: 'this command cannot be turned into a list of bands.',
          tooMany: 'over the limit of 64 bands.',
        }[code]
      }`,
    moreIssues: (n) => `${n} more ${n === 1 ? 'line needs' : 'lines need'} fixing.`,
    bands: 'Bands',
    fewer: 'Fewer bands',
    more: 'More bands',
    mode: 'Mode',
    modes: {
      balanced: { name: 'Balanced', hint: 'Follows the whole curve and takes extra care of narrow treble peaks.' },
      peaks: { name: 'Peak control', hint: 'Avoids leaving a harsh peak too loud, even if the rest fits less closely.' },
      tone: { name: 'Tone', hint: 'Follows the broad shape and lets small narrow peaks go.' },
    },
    limit: 'Keep each band within ±6 dB',
    limitHint: 'Steps of 1 Hz, 0.1 dB and 0.01 Q. Q ranges from 0.25 to 8 for peaks and 0.25 to 0.71 for shelves.',
    run: (count) => `Compress to ${count} bands`,
    running: 'Fitting…',
    failed: 'The fit stopped unexpectedly. Your input is still here.',
    timeout: 'The fit took too long. Try fewer bands.',
    retry: 'Try again',
    waiting: 'The result shows up here.',
    result: 'Result',
    bandChange: 'Bands',
    rms: 'Average difference',
    worst: 'Largest difference',
    at: (freq) => `at ${freq}`,
    preamp: 'Suggested preamp',
    wasPreamp: (db) => `${db} dB before compression`,
    range: 'Differences are measured from 100 Hz to 10 kHz.',
    unchanged: 'This EQ already fits, so the bands stay as they are.',
    flat: 'This curve is flat. There is nothing to correct.',
    shelfKept: 'The low shelf is carried over instead of refitted.',
    otherShelf: 'Other shelves are rebuilt from peak filters. Check both ends of the curve.',
    kept: 'kept',
    columns: { type: 'Type', freq: 'Frequency', gain: 'Gain', q: 'Q' },
  },
  listen: {
    title: 'Compare with your own music',
    intro: 'Loop a part of a song and switch between versions while it plays. All of them are brought to the same loudness.',
    choose: 'Choose a music file',
    demo: 'Use a synthetic clip',
    local: 'The file is only read into memory. It is not uploaded and not saved, and it is gone when you close the page.',
    reading: 'Reading the file…',
    demoName: 'Synthetic clip',
    replace: 'Replace',
    remove: 'Remove',
    errors: {
      size: 'This file is larger than 200 MB. Pick a single song.',
      unreadable: 'The browser cannot read this file as audio. Try MP3, M4A, WAV or FLAC.',
      short: 'This file is shorter than one second.',
      long: 'This file is longer than 20 minutes. Pick a single song.',
    },
    section: 'Looped section',
    from: 'Start',
    to: 'End',
    seconds: (n) => `${n} s`,
    sectionHint: `Loops from 1 second to ${MAX_SECTION / 60} minutes. Tap the waveform to move the section there.`,
    pause: 'Pause',
    restart: 'Restart',
    source: 'Correction from',
    version: 'Version',
    versions: { original: 'Original', corrected: 'Corrected', voiced: 'With voicing', compressed: 'Compressed' },
    bands: (n) => `${n} ${n === 1 ? 'band' : 'bands'}`,
    missing: {
      corrected: 'No correction to compare yet.',
      blocked: 'Some lines of the pasted EQ need fixing first.',
      voiced: 'The voicing is centred, so it changes nothing.',
      compressed: 'Not compressed yet.',
      sweep: 'Do a listening test',
      paste: 'Paste an EQ',
      voicing: 'Adjust the voicing',
    },
    measuring: 'Matching the loudness…',
    matched: (lufs, peak) => `Matched at ${lufs} LUFS. Highest peak ${peak} dBFS before the volume control.`,
    tooQuiet: 'This section is too quiet to measure, so the versions are not matched.',
    measureFailed: 'The loudness could not be measured.',
    how: 'How the matching works, and what it cannot do',
    limits: [
      'Each version of the section is measured with the integrated loudness of ITU-R BS.1770, then set to one shared value that is never above the original. No limiter is used.',
      'The shared value leaves every version at least 1 dB below full scale, peaks between samples included. A strong boost therefore makes all versions quieter.',
      'The measurement is an average for typical listeners. It knows nothing about your ears, your headphones or your volume. At low volume the ear hears less bass than it assumes, so a version with more bass can still seem louder or quieter.',
      'It is one number for the whole section. Single moments can still differ, above all when the music changes a lot. Pick an even section and match again for another one.',
    ],
    test: {
      title: 'Blind test',
      kind: 'Question',
      kinds: {
        abx: { name: 'Can I hear it? (ABX)', hint: 'X is secretly A or B. Say which one, several times in a row.' },
        ab: { name: 'Which do I prefer? (A/B)', hint: 'Both versions are hidden and swapped at random. Pick the one you like better.' },
      },
      first: 'First version',
      second: 'Second version',
      trials: 'Trials',
      needed: (right, trials) => `At least ${right} of ${trials} right answers would be hard to reach by guessing.`,
      code: 'Order code',
      codeHint: 'Optional. Leave it empty for a new random order.',
      codeBad: 'The code has up to eight characters, 0 to 9 and A to F.',
      start: 'Start blind test',
      wait: 'This needs two versions to compare. Make a correction or adjust the voicing first.',
      trial: (current, total) => `Trial ${current} of ${total}`,
      ask: { abx: 'Is X the same as A or as B?', ab: 'Which one do you prefer?' },
      play: 'Hear',
      same: (slot) => `X is ${slot}`,
      prefer: (slot) => `Prefer ${slot}`,
      none: 'No preference',
      listenFirst: { abx: 'Play X before you answer.', ab: 'Play both before you answer.' },
      stop: 'Stop the test',
      right: (right, total) => `${right} of ${total} right`,
      votes: 'No preference',
      chance: (percent) => `Guessing does at least this well ${percent} of the time.`,
      chanceAb: (percent) => `Without any real preference, a result at least this one-sided happens ${percent} of the time.`,
      verdict: {
        abx: {
          clear: 'You most likely heard a difference.',
          unclear: 'This run does not show that you heard a difference. It does not prove that there is none.',
        },
        ab: {
          clear: 'You preferred one version more often than chance would explain.',
          unclear: 'This run shows no clear preference.',
        },
      },
      stopped: (done, planned) => `Stopped after ${done} of ${planned} trials, so there is no conclusion.`,
      columns: { was: (slot) => `${slot} was`, said: 'You said', preferred: 'You preferred' },
      correct: 'right',
      wrong: 'wrong',
      again: 'New random run',
      repeat: 'Same order again',
      close: 'Close',
    },
  },
  chart: {
    show: 'Curves shown',
    both: 'Both',
    original: 'Uncompressed',
    compressed: 'Compressed',
    tuned: 'Your EQ',
    before: 'Without voicing',
    voiced: 'With voicing',
    label: 'EQ curve in dB from 20 Hz to 20 kHz. Use the left and right arrow keys to read values.',
  },
  export: {
    title: 'Equalizer APO',
    copy: 'Copy',
    copied: 'Copied',
    copyFailed: 'Copy was blocked. Select the text instead.',
    download: 'Download',
  },
  home: {
    title: 'Tune headphones by ear',
    lead: 'Find the frequencies that sound harsh on your headphones and turn them into EQ settings. About 10 minutes.',
    start: 'Start',
    resume: 'Continue',
    existing: 'Already have an EQ? Start from it',
    clear: 'Clear saved data',
    saved: (parts) => `Saved in this browser: ${parts.join(', ')}`,
    marks: (n) => `${n} ${n === 1 ? 'mark' : 'marks'}`,
    tuned: (n) => `${n}-band listening result`,
    text: (n) => `${n}-band imported EQ`,
    voicing: 'voicing',
    tools: 'Or use a single tool',
  },
  flow: {
    progress: 'Progress',
    prep: {
      title: 'Get your headphones ready',
      rows: [
        { title: 'Put on the headphones you want to tune' },
        { title: 'Turn off EQ and sound effects', sub: 'In the system, your player and the headphone app. Spatial audio too.' },
        { title: 'Find a quiet place' },
      ],
    },
    volume: {
      title: 'Set your usual listening volume',
      lead: 'Play the noise and raise it slowly. Keep this volume from here on.',
    },
    listen: {
      title: 'Listen through once',
      lead: 'The pitch rises from low to high in 10 seconds. Notice where it suddenly gets loud or sharp.',
      hint: 'Not hearing the two ends is normal.',
    },
    mark: {
      title: 'Mark what sticks out',
      lead: 'Press and hold the track to listen again. Tap a mark to hear it, or × to delete it.',
      mark: 'Mark',
      key: 'Space',
      none: 'Nothing sticks out',
    },
    tuneIntro: {
      title: 'Next, decide how much to cut',
      lead: 'You will hear noise that contains one of your marks.',
      rows: ['Drag right until you recognise the harsh sound', 'Drag left until you can just no longer hear it'],
      note: 'Random order, no frequencies shown. Only your ears.',
      start: 'Start',
    },
    tune: {
      title: 'Make the harshness just disappear',
      lead: 'Right to recognise it, then left until it is gone.',
      next: 'Next',
      finish: 'Done',
      count: (a, b) => `${a} / ${b}`,
    },
    result: {
      title: 'This is your correction',
      lead: (n) => (n === 1 ? 'From one pass. A second pass makes it steadier.' : `Average of ${n} passes.`),
      again: 'Do another pass',
    },
    voicing: {
      title: 'Adjust to taste',
      lead: 'Optional. If unsure, leave everything centred and continue.',
    },
    slots: {
      title: 'How many bands does your EQ have?',
      lead: 'Many headphone apps and players only have 5 or 10.',
      limited: { title: 'A fixed number', sub: 'Headphone apps, players, DACs' },
      unlimited: { title: 'No limit', sub: 'Equalizer APO, Peace and similar on a computer' },
      have: (n) => `Your correction has ${n} ${n === 1 ? 'band' : 'bands'} right now.`,
      go: 'Get my settings',
      busy: 'Fitting…',
    },
    done: {
      title: 'Your EQ settings',
      lead: 'Enter them into your EQ, or copy and import.',
      fitted: (from, to, rms) => `Fitted from ${from} bands into ${to}. Average difference ${rms} dB.`,
      refitted: (to, rms) =>
        `Refitted into ${to} ${to === 1 ? 'band' : 'bands'} that each stay within ±6 dB. Average difference ${rms} dB.`,
      plain: (n) => `${n} ${n === 1 ? 'band' : 'bands'}.`,
      flat: 'The curve is flat. There is nothing to correct.',
      preamp: 'Preamp',
      copy: 'Copy settings',
      toTools: 'Keep adjusting in the tools',
      restart: 'Start over',
    },
    import: {
      title: 'Paste your current EQ',
      lead: 'Equalizer APO text works. You can then adjust the voicing and fit it into fewer bands.',
      label: 'Equalizer APO text',
      found: (n) => `Found ${n} ${n === 1 ? 'band' : 'bands'}.`,
      empty: 'Nothing here yet.',
      issues: (n) => `${n} ${n === 1 ? 'line' : 'lines'} could not be read.`,
    },
  },
  privacy:
    'Everything runs in this browser and nothing is uploaded. Progress and results are saved only in this browser. To remove them, use Clear saved data on the home page.',
};

const zh: Dict = {
  title: 'SweepEQ：凭耳朵调耳机',
  tagline: '凭耳朵调耳机 EQ',
  tools: {
    label: '工具',
    sweep: { name: '扫频', desc: '找出突兀的频率' },
    tune: { name: '调增益', desc: '盲听决定每处减多少' },
    voicing: { name: '调风格', desc: '冷暖、低音、高音、声场' },
    compress: { name: '压缩', desc: '把 EQ 压进更少的段数' },
    listen: { name: '试听', desc: '用自己的音乐对比，也能盲听' },
  },
  theme: { toDark: '切换到深色', toLight: '切换到浅色' },
  otherLang: { label: 'EN', aria: 'Switch to English' },
  guide: '引导',
  back: '返回',
  exit: '退出',
  next: '继续',
  play: '播放',
  stop: '停止',
  undo: '撤销',
  volume: '音量',
  volumeHint: '默认很低，请慢慢调高。',
  audioFailed: '浏览器没能开始播放。请检查输出设备，再按一次播放。',
  silentHint: 'iPhone 没有声音？请关闭静音模式。',
  regions: {
    sub: '极低频',
    bass: '低频',
    lowMid: '中低频',
    mid: '中频',
    upperMid: '中高频',
    treble: '高频',
    air: '极高频',
  },
  markers: { start: '起点', peak: '峰值', end: '终点' },
  sweep: {
    title: '标出突兀的频率',
    intro: '播放扫频，听到声音突然变响或刺耳时，标记下来。',
    play: '播放扫频',
    stop: '停止',
    tone: '停在单音',
    stopTone: '停止单音',
    position: '频率',
    undo: '撤销',
    list: '标记',
    empty: '还没有标记。标一个峰值就能继续，加上起点和终点可以确定宽度。',
    region: (n) => `标记 ${n}`,
    remove: (n) => `删除标记 ${n}`,
    markerFreq: (type, n) => `标记 ${n} 的${type}，单位 Hz`,
    add: '把当前位置标为',
    nested: '连续出现了两个起点或两个终点，请检查是否漏标了另一端。',
    secondPeak: '这个区域已经有峰值了，请先删除原来的。',
    errors: {
      incomplete: (n) => `标记 ${n} 需要同时有起点和终点，或者只留一个峰值。`,
      order: (n) => `标记 ${n} 的起点必须低于终点。`,
      bounds: (n) => `标记 ${n} 的峰值必须在起点和终点之间。`,
    },
    next: '下一步：调增益',
    skip: '我已经有 EQ 设置',
  },
  tune: {
    title: '凭耳朵调增益',
    intro: '先往右拉，认出刺耳的声音；再往左拉，直到它刚好融进噪声里。',
    emptyTitle: '还没有可以调的峰值',
    empty: '请先在扫频里至少标记一个峰值。',
    toSweep: '去扫频',
    progress: (current, total) => `第 ${current} 个峰，共 ${total} 个`,
    pass: (n) => `第 ${n} 轮`,
    slider: '当前峰的增益',
    softer: '柔和',
    harsher: '刺耳',
    play: '播放噪声',
    stop: '停止',
    next: '下一个峰',
    finish: '查看结果',
    results: '你的 EQ',
    resultsIntro: (passes) =>
      passes === 1 ? '目前只测了一轮，再测一轮取平均会更稳。' : `${passes} 轮的平均值。`,
    again: '再测一轮',
    back: '返回结果',
    voicing: '下一步：调风格',
    compress: (count) => `压缩成 ${count} 段`,
  },
  voicing: {
    title: '调成你喜欢的风格',
    intro: '这些滑块叠加在前面的修正之上，停在中间就不会改变任何东西。',
    controls: {
      warmth: { name: '冷暖', hint: '以 1 kHz 为支点，倾斜整条曲线。', low: '偏冷', high: '偏暖' },
      bass: { name: '低音', hint: '整体升降约 100 Hz 以下的部分。', low: '少', high: '多' },
      treble: { name: '高音', hint: '整体升降约 8 kHz 以上的部分。', low: '暗', high: '亮' },
      stage: { name: '声场', hint: '调整 1 到 2 kHz，让人声靠近或退后。', low: '贴近', high: '宽阔' },
    },
    reset: '全部归零',
    base: {
      tuned: (bands) => `叠加在听音测试的 ${bands} 段结果上。`,
      paste: (bands) => `叠加在粘贴的 ${bands} 段 EQ 上。`,
      flat: () => '还没有修正，目前从平直曲线开始。',
    },
    blocked: '粘贴的文本里有几行需要先修改，请到最后一步查看。',
    options: '压缩选项',
  },
  compress: {
    title: '压缩成更少的段数',
    intro: '设备只有几个滤波器位置时，也能尽量保留原来的声音。',
    source: '要压缩的曲线',
    fromTune: '听音结果',
    fromText: '粘贴文本',
    noTune: '请先完成听音测试，或者直接粘贴 EQ 文本。',
    voicing: '风格',
    noVoicing: '未调整',
    editVoicing: '修改',
    textLabel: 'Equalizer APO 文本',
    example: '载入模拟示例',
    clear: '清空',
    found: (bands, disabled) => `${bands} 段${disabled ? `，另有 ${disabled} 段已关闭` : ''}`,
    preampNote: (db) => `原来的前级增益 ${db} dB 不参与拟合，结果会给出新的数值。`,
    issue: (line, code) =>
      `第 ${line} 行：${
        {
          unsupportedType: '只支持 PK、LSC 和 HSC 滤波器。',
          malformed: '无法识别，需要写明 Fc、Gain 和 Q。',
          range: '有数值超出支持范围。',
          command: '这条命令无法换算成滤波器列表。',
          tooMany: '超过了 64 段的上限。',
        }[code]
      }`,
    moreIssues: (n) => `还有 ${n} 行需要修改。`,
    bands: '段数',
    fewer: '减少段数',
    more: '增加段数',
    mode: '模式',
    modes: {
      balanced: { name: '均衡', hint: '贴合整条曲线，并额外照顾高频的窄峰。' },
      peaks: { name: '削峰', hint: '尽量不让刺耳的峰残留，其他部分可以稍微放宽。' },
      tone: { name: '音色', hint: '优先贴合整体走势，细小的窄峰可以放过。' },
    },
    limit: '每段不超过 ±6 dB',
    limitHint: '步进为 1 Hz、0.1 dB 和 0.01 Q。峰值滤波器的 Q 为 0.25 到 8，搁架滤波器为 0.25 到 0.71。',
    run: (count) => `压缩成 ${count} 段`,
    running: '正在拟合…',
    failed: '拟合意外中断，你的输入还在。',
    timeout: '拟合时间过长，请减少段数再试。',
    retry: '重试',
    waiting: '结果会显示在这里。',
    result: '结果',
    bandChange: '段数',
    rms: '平均差异',
    worst: '最大差异',
    at: (freq) => `位于 ${freq}`,
    preamp: '建议前级增益',
    wasPreamp: (db) => `压缩前需要 ${db} dB`,
    range: '差异在 100 Hz 到 10 kHz 之间计算。',
    unchanged: '这组 EQ 已经符合要求，各段保持不变。',
    flat: '这条曲线是平的，没有需要修正的地方。',
    shelfKept: '低架滤波器直接保留，没有重新拟合。',
    otherShelf: '其余的架式滤波器改用峰值滤波器近似，请留意曲线两端。',
    kept: '保留',
    columns: { type: '类型', freq: '频率', gain: '增益', q: 'Q' },
  },
  listen: {
    title: '用自己的音乐对比',
    intro: '循环播放歌曲中的一段，边听边切换版本。各版本会自动调到同样的响度。',
    choose: '选择音乐文件',
    demo: '用合成片段试试',
    local: '文件只读进内存，不上传、不保存，关掉页面就没了。',
    reading: '正在读取文件…',
    demoName: '合成片段',
    replace: '换一首',
    remove: '移除',
    errors: {
      size: '文件超过 200 MB，请选单首歌曲。',
      unreadable: '浏览器无法把这个文件当作音频读取。请试试 MP3、M4A、WAV 或 FLAC。',
      short: '音频不到 1 秒。',
      long: '音频超过 20 分钟，请选单首歌曲。',
    },
    section: '循环的片段',
    from: '起点',
    to: '终点',
    seconds: (n) => `${n} 秒`,
    sectionHint: `片段可以是 1 秒到 ${MAX_SECTION / 60} 分钟。点一下波形，片段会移到那里。`,
    pause: '暂停',
    restart: '从头播放',
    source: '修正来自',
    version: '版本',
    versions: { original: '原始', corrected: '修正后', voiced: '调风格后', compressed: '压缩后' },
    bands: (n) => `${n} 段`,
    missing: {
      corrected: '还没有可以对比的修正。',
      blocked: '粘贴的 EQ 里有几行需要先修改。',
      voiced: '风格停在中间，没有改变声音。',
      compressed: '还没有压缩。',
      sweep: '去做听音测试',
      paste: '粘贴 EQ',
      voicing: '去调风格',
    },
    measuring: '正在匹配响度…',
    matched: (lufs, peak) => `已匹配到 ${lufs} LUFS。音量控制之前，最高峰值 ${peak} dBFS。`,
    tooQuiet: '这一段太安静，测不出响度，各版本没有匹配。',
    measureFailed: '没能测出响度。',
    how: '响度是怎么匹配的，有哪些做不到',
    limits: [
      '按 ITU-R BS.1770 的综合响度测量这一段的每个版本，再统一调到同一个数值。这个数值不会高于原始版本，也不用限幅器。',
      '这个数值保证每个版本离满刻度至少 1 dB，采样点之间的峰值也算在内。所以 EQ 提升得多时，所有版本都会变轻。',
      '测量用的是一般听众的平均模型，不了解你的耳朵、耳机和音量。小音量时人耳对低音更不敏感，所以低音多的版本听起来仍可能偏响或偏轻。',
      '整段只有一个响度值，某些瞬间仍可能有差别，音乐起伏大时更明显。请尽量选平稳的片段；换片段后会重新匹配。',
    ],
    test: {
      title: '盲听测试',
      kind: '想知道什么',
      kinds: {
        abx: { name: '能不能听出区别（ABX）', hint: 'X 暗中是 A 或 B。连续多次判断它是哪一个。' },
        ab: { name: '更喜欢哪个（A/B）', hint: '两个版本都不显示名字，每次随机交换。选更喜欢的那个。' },
      },
      first: '第一个版本',
      second: '第二个版本',
      trials: '次数',
      needed: (right, trials) => `${trials} 次里至少答对 ${right} 次，才不太可能是猜的。`,
      code: '顺序码',
      codeHint: '可以不填，不填就用新的随机顺序。',
      codeBad: '顺序码最多 8 位，只含 0 到 9 和 A 到 F。',
      start: '开始盲听',
      wait: '需要两个版本才能比较。请先做出修正，或者调一下风格。',
      trial: (current, total) => `第 ${current} 次，共 ${total} 次`,
      ask: { abx: 'X 和 A 一样，还是和 B 一样？', ab: '你更喜欢哪一个？' },
      play: '听',
      same: (slot) => `X 是 ${slot}`,
      prefer: (slot) => `更喜欢 ${slot}`,
      none: '没有偏好',
      listenFirst: { abx: '先听过 X 再回答。', ab: '两个都听过再回答。' },
      stop: '结束测试',
      right: (right, total) => `${total} 次里答对 ${right} 次`,
      votes: '没有偏好',
      chance: (percent) => `全靠猜，也有 ${percent} 的机会达到这个成绩。`,
      chanceAb: (percent) => `即使没有真正的偏好，也有 ${percent} 的机会出现这么偏向一边的结果。`,
      verdict: {
        abx: {
          clear: '你很可能听出了区别。',
          unclear: '这一轮没能证明你听出了区别，但也不代表两者没有区别。',
        },
        ab: {
          clear: '你选其中一个版本的次数，明显多于碰巧。',
          unclear: '这一轮看不出明显的偏好。',
        },
      },
      stopped: (done, planned) => `计划 ${planned} 次，做了 ${done} 次就结束了，所以不下结论。`,
      columns: { was: (slot) => `${slot} 其实是`, said: '你的回答', preferred: '你更喜欢' },
      correct: '对',
      wrong: '错',
      again: '换随机顺序再测',
      repeat: '按同样顺序再测',
      close: '关闭',
    },
  },
  chart: {
    show: '显示的曲线',
    both: '两条',
    original: '压缩前',
    compressed: '压缩后',
    tuned: '你的 EQ',
    before: '调整前',
    voiced: '调整后',
    label: '20 Hz 到 20 kHz 的 EQ 曲线，单位 dB。可用左右方向键读取数值。',
  },
  export: {
    title: 'Equalizer APO',
    copy: '复制',
    copied: '已复制',
    copyFailed: '浏览器阻止了复制，请手动选择文本。',
    download: '下载',
  },
  home: {
    title: '凭耳朵调耳机',
    lead: '找出耳机里刺耳的频率，换成一组 EQ 参数。大约 10 分钟。',
    start: '开始',
    resume: '继续',
    existing: '已经有 EQ？从它开始',
    clear: '清除保存的数据',
    saved: (parts) => `已保存在这个浏览器：${parts.join('，')}`,
    marks: (n) => `${n} 处标记`,
    tuned: (n) => `${n} 段听音结果`,
    text: (n) => `${n} 段导入的 EQ`,
    voicing: '风格调整',
    tools: '或者直接用单个工具',
  },
  flow: {
    progress: '进度',
    prep: {
      title: '先准备好耳机',
      rows: [
        { title: '戴好你要调的耳机' },
        { title: '关掉 EQ 和音效', sub: '系统、播放器、耳机 App 里的都算，空间音频也关掉。' },
        { title: '找个安静的地方' },
      ],
    },
    volume: { title: '调到平时听歌的音量', lead: '播放噪声，从小慢慢调大。之后保持这个音量。' },
    listen: {
      title: '先完整听一遍',
      lead: '音调从低到高，一共 10 秒。留意哪里突然变响或刺耳。',
      hint: '两端听不见是正常的。',
    },
    mark: {
      title: '听到突兀的地方，按标记',
      lead: '按住轨道可以回听。点标记再听一次，点 × 删除。',
      mark: '标记',
      key: '空格',
      none: '没有突兀的地方',
    },
    tuneIntro: {
      title: '接下来决定每处减多少',
      lead: '你会听到一段噪声，里面有刚才标记的频率。',
      rows: ['往右拉，认出那个刺耳的声音', '往左拉，直到它刚好听不出来'],
      note: '顺序随机，不显示频率，只靠耳朵。',
      start: '开始',
    },
    tune: {
      title: '拉到刚好听不出刺耳',
      lead: '先往右认出它，再往左让它消失。',
      next: '下一处',
      finish: '完成',
      count: (a, b) => `${a} / ${b}`,
    },
    result: {
      title: '这是你的修正曲线',
      lead: (n) => (n === 1 ? '目前测了一轮。再测一轮取平均会更稳。' : `${n} 轮的平均值。`),
      again: '再测一轮',
    },
    voicing: { title: '按口味微调', lead: '可选。不确定就保持中间，直接继续。' },
    slots: {
      title: '你的 EQ 能放几段？',
      lead: '很多耳机 App 和播放器只有 5 段或 10 段。',
      limited: { title: '有段数限制', sub: '耳机 App、播放器、解码器' },
      unlimited: { title: '不限制', sub: '电脑上的 Equalizer APO、Peace 等' },
      have: (n) => `你的修正目前是 ${n} 段。`,
      go: '生成参数',
      busy: '正在计算…',
    },
    done: {
      title: '你的 EQ 参数',
      lead: '照着填进你的 EQ，或者复制后导入。',
      fitted: (from, to, rms) => `已从 ${from} 段压到 ${to} 段，平均差异 ${rms} dB。`,
      refitted: (to, rms) => `按每段不超过 ±6 dB 重新拟合成 ${to} 段，平均差异 ${rms} dB。`,
      plain: (n) => `共 ${n} 段。`,
      flat: '曲线是平的，没有需要修正的地方。',
      preamp: '前级增益',
      copy: '复制参数',
      toTools: '在工具里继续调整',
      restart: '重新开始',
    },
    import: {
      title: '粘贴你现有的 EQ',
      lead: '支持 Equalizer APO 的文本格式。接着可以微调口味、压缩段数。',
      label: 'Equalizer APO 文本',
      found: (n) => `识别到 ${n} 段。`,
      empty: '还没有内容。',
      issues: (n) => `有 ${n} 行无法识别。`,
    },
  },
  privacy: '所有计算都在浏览器里完成，不上传。进度和结果只保存在这个浏览器里，要删除的话，在首页点“清除保存的数据”。',
};

export const DICTS: Record<Lang, Dict> = { en, zh };
