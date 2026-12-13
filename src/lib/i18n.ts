import type { IssueCode } from '../dsp/apo';
import type { Mode } from '../dsp/compress';
import type { VoicingId } from '../dsp/voicing';
import type { AnnotationError, MarkerType } from './annotations';
import type { Region } from './freq';
import type { Lang } from './prefs';

export interface Dict {
  title: string;
  tagline: string;
  steps: { label: string; sweep: string; tune: string; voicing: string; compress: string };
  theme: { toDark: string; toLight: string };
  otherLang: { label: string; aria: string };
  help: string;
  close: string;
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
    guide: { title: string; steps: string[]; start: string };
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
    guide: { title: string; steps: string[]; start: string };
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
  privacy: string;
}

const en: Dict = {
  title: 'SweepEQ: tune headphones by ear',
  tagline: 'Headphone EQ by ear',
  steps: { label: 'Steps', sweep: 'Sweep', tune: 'Tune', voicing: 'Voicing', compress: 'Compress' },
  theme: { toDark: 'Switch to dark theme', toLight: 'Switch to light theme' },
  otherLang: { label: '中文', aria: '切换到中文' },
  help: 'How it works',
  close: 'Close',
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
    guide: {
      title: 'Find peaks by ear',
      steps: [
        'Turn your system volume down and put your headphones on.',
        'Play the sweep. Drag on the track to go back over a spot, or hold a single tone there.',
        'Mark a peak where the tone jumps out. For a wider region, mark its start and end too.',
        'Set the gains next. You can then fit everything into fewer bands.',
      ],
      start: 'Start',
    },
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
    guide: {
      title: 'Set gains without looking',
      steps: [
        'You hear pink noise around one of your peaks. The order is random and the frequency stays hidden.',
        'Move the slider right until you recognise the harsh sound.',
        'Move it left until that sound just disappears into the noise.',
        'Go to the next peak. Repeat the whole pass if you want an average.',
      ],
      start: 'Start',
    },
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
    reset: 'Reset',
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
  privacy: 'Everything runs in this browser. Your marks and EQ settings are never uploaded or saved.',
};

const zh: Dict = {
  title: 'SweepEQ：凭耳朵调耳机',
  tagline: '凭耳朵调耳机 EQ',
  steps: { label: '步骤', sweep: '扫频', tune: '调增益', voicing: '调风格', compress: '压缩' },
  theme: { toDark: '切换到深色', toLight: '切换到浅色' },
  otherLang: { label: 'EN', aria: 'Switch to English' },
  help: '使用说明',
  close: '关闭',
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
    guide: {
      title: '用耳朵找峰值',
      steps: [
        '先调低系统音量，再戴上耳机。',
        '播放扫频。在轨道上拖动可以回听某一段，也可以停在一个单音上。',
        '在声音突然冒出来的地方标峰值。范围较宽时，再标上起点和终点。',
        '接着逐个调增益，最后可以压缩成更少的段数。',
      ],
      start: '开始',
    },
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
    guide: {
      title: '不看数值，只靠听',
      steps: [
        '你会听到某个峰附近的粉红噪声。顺序是随机的，频率不会显示。',
        '把滑块往右拉，直到认出刺耳的声音。',
        '再往左拉，直到它刚好消失在噪声里。',
        '继续下一个峰。想要平均值的话，可以整轮再测一次。',
      ],
      start: '开始',
    },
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
  privacy: '所有计算都在浏览器里完成，标记和 EQ 设置不会上传，也不会保存。',
};

export const DICTS: Record<Lang, Dict> = { en, zh };
