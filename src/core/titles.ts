import type { FormattedTitle, HeadingParts, NumberStyle, TitleOptions } from './types';

const CN_DIGITS = '零〇一二三四五六七八九十百千万亿两壹贰叁肆伍陆柒捌玖拾佰仟';
const CN_NUMBER = `[${CN_DIGITS}]+`;
const ARABIC_NUMBER = '[0-9]{1,7}';
const ANY_NUMBER = `${ARABIC_NUMBER}|${CN_NUMBER}`;

const CN_DIGIT_MAP: Record<string, number> = {
  零: 0,
  〇: 0,
  一: 1,
  壹: 1,
  二: 2,
  两: 2,
  贰: 2,
  三: 3,
  叁: 3,
  四: 4,
  肆: 4,
  五: 5,
  伍: 5,
  六: 6,
  陆: 6,
  七: 7,
  柒: 7,
  八: 8,
  捌: 8,
  九: 9,
  玖: 9,
};

const CN_UNIT_MAP: Record<string, number> = {
  十: 10,
  拾: 10,
  百: 100,
  佰: 100,
  千: 1000,
  仟: 1000,
  万: 10000,
  亿: 100000000,
};

const SIMPLE_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

/**
 * 「卷 / 册 / 部」是分卷级单元，识别为 volume（分卷目录）；「章 / 节 / 回 /
 * 集 / 篇 / 幕」是章节级单元。这样 `第一卷 / 第一册 / 第一部` 会作为分卷单独
 * 识别，而不是被当作普通章节。
 *
 * 注意单位两侧都可能出现编号：`第一卷`（编号在前）与 `卷一`（编号在后）。
 */
const VOLUME_UNITS = '卷册部';
const CHAPTER_UNITS = '章节回集篇幕';

function isVolumeUnit(unit: string): boolean {
  return VOLUME_UNITS.includes(unit);
}

/** 标题两侧常被包上装饰性括号，匹配前成对剥掉（单边不剥）。 */
const WRAPPED_PAIRS: [string, string][] = [
  ['【', '】'],
  ['「', '」'],
  ['『', '』'],
  ['〔', '〕'],
  ['《', '》'],
  ['（', '）'],
  ['(', ')'],
  ['[', ']'],
];

function stripWrapping(value: string): string {
  let result = value;
  let changed = true;
  while (changed) {
    changed = false;
    for (const [open, close] of WRAPPED_PAIRS) {
      if (result.length > open.length + close.length && result.startsWith(open) && result.endsWith(close)) {
        result = result.slice(open.length, result.length - close.length).trim();
        changed = true;
      }
    }
  }
  return result;
}

/**
 * `第X章` 分支：编号在前，宽容 `正文 / VIP` 前缀。`第X卷` 与 `第X章` 共用这条
 * 分支，单位决定 kind。
 */
const DI_HEADING_RE = new RegExp(
  `^(?:(?:正文|VIP|vip)\\s*[·:：\\-—]?\\s*)?第[\\s\\u3000]*(${ANY_NUMBER})[\\s\\u3000]*([${VOLUME_UNITS}${CHAPTER_UNITS}])` +
    '([\\s\\u3000]*[:：·\\-—、,，.。]?[\\s\\u3000]*)(.*)$',
);

/**
 * `卷一` 分支：编号在后。单位与编号之间允许空白，编号之后必须是分隔符或行尾，
 * 否则 `卷三的内容很精彩` 这类叙述句会被当成标题。
 */
const UNIT_FIRST_HEADING_RE = new RegExp(
  `^(?:(?:正文|VIP|vip)\\s*[·:：\\-—]?\\s*)?(${[...VOLUME_UNITS].join('|')})[\\s\\u3000]*(${ANY_NUMBER})` +
    `(?=[\\s\\u3000]|[:：·\\-—、,，.。]|$)([\\s\\u3000]*[:：·\\-—、,，.。]?[\\s\\u3000]*)(.*)$`,
);

/**
 * `上卷 / 中册 / 下部` 分支：没有序号，只作分卷边界。同样要求单位后是分隔符或
 * 行尾，避免 `上卷的内容` 这类正文被识别成标题。
 */
const RELATIVE_VOLUME_RE = new RegExp(
  `^([上中下])[\\s\\u3000]*([${VOLUME_UNITS}])` +
    `(?=[\\s\\u3000]|[:：·\\-—、,，.。]|$)([\\s\\u3000]*[:：·\\-—、,，.。]?[\\s\\u3000]*)(.*)$`,
);

/**
 * 特殊章节标题（序章 / 楔子 / 番外 …）。标签后只允许三种情况：紧跟分隔符
 * （空白、冒号、顿号、破折号）、紧跟括号副标题（`序章（上）`）、或只剩尾部
 * 标点（`序章。`）。否则 `序言内容。`「序章里的人」这类以特殊词打头的正文
 * 句子会被误判成标题。
 */
const SPECIAL_RE = new RegExp(
  '^(序章|序言|楔子|引子|前言|后记|尾声|终章|大结局|番外篇?|外传|完本感言|作者的话)' +
    '(?:(?:[\\s\\u3000]+|[:：·\\-—、]+)[\\s\\u3000]*(.*)|([（(【\\[].*)|[。．.！？!?；;…]+)?$',
);

const EN_CHAPTER_RE = /^chapter\s+([0-9]+|[ivxlcdm]+)\b[\s:：.\-—]*(.*)$/i;
const EN_VOLUME_RE = /^(?:volume|book|part)\s+([0-9]+|[ivxlcdm]+)\b[\s:：.\-—]*(.*)$/i;
const EN_SPECIAL_RE = /^(prologue|epilogue)(?:[\s:：.\-—]+(.*))?$/i;

const PROMO_SUFFIX =
  /[\s\u3000]*[（(【\[]\s*(?:求|感谢|加更|月票|推荐票|收藏|订阅|打赏|本章完|全文完|未完待续)[^）)】\]]*[）)】\]]\s*$/;

export function normalizeFullWidthDigits(input: string): string {
  return input.replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
}

export function charLength(input: string): number {
  return Array.from(input).length;
}

/**
 * 句末标点在 TXT 里经常被顺手敲进标题（`第一章 初入江湖。`），它属于噪声而不是
 * 标题的一部分：留在 `subtitle` 里会一路带到目录和页面上。正文句子的判定另见
 * `looksLikeSentence`，那里看的是整行，不会被这里影响。
 */
const TRAILING_TITLE_PUNCTUATION = /[\s\u3000]*[。．.！？!?；;…]+$/u;

function cleanSubtitle(value: string | undefined): string {
  return (value ?? '')
    .replace(/^[\s\u3000:：·\-—、,，.。]+/, '')
    .replace(TRAILING_TITLE_PUNCTUATION, '')
    .replace(/[\s\u3000]+$/, '')
    .trim();
}

export function chineseToNumber(input: string): number | null {
  if (!input) return null;
  if (/^[0-9]+$/.test(input)) return Number.parseInt(input, 10);

  let total = 0;
  let section = 0;
  let number = 0;
  let sawSomething = false;

  for (const ch of input) {
    const digit = CN_DIGIT_MAP[ch];
    if (digit !== undefined) {
      number = digit;
      sawSomething = true;
      continue;
    }

    const unit = CN_UNIT_MAP[ch];
    if (unit === undefined) return null;
    sawSomething = true;

    if (unit < 10000) {
      section += (number || 1) * unit;
    } else {
      section += number;
      total += (section || 1) * unit;
      section = 0;
    }
    number = 0;
  }

  if (!sawSomething) return null;
  return total + section + number;
}

export function numberToChinese(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  const n = Math.floor(value);
  if (n < 0) return String(value);
  if (n === 0) return '零';
  if (n < 10) return SIMPLE_DIGITS[n];
  if (n < 20) return `十${n % 10 ? SIMPLE_DIGITS[n % 10] : ''}`;
  if (n < 10000) return sectionToChinese(n);
  if (n < 100000000) {
    const tenThousands = Math.floor(n / 10000);
    const rest = n % 10000;
    const head = `${numberToChinese(tenThousands)}万`;
    if (rest === 0) return head;
    return rest < 1000 ? `${head}零${sectionToChinese(rest)}` : `${head}${sectionToChinese(rest)}`;
  }
  const hundredMillions = Math.floor(n / 100000000);
  const rest = n % 100000000;
  const head = `${numberToChinese(hundredMillions)}亿`;
  if (rest === 0) return head;
  if (rest < 10000000) {
    const tail = rest < 10000 ? sectionToChinese(rest) : numberToChinese(rest);
    return `${head}零${tail}`;
  }
  return `${head}${numberToChinese(rest)}`;
}

const SECTION_UNITS = ['', '十', '百', '千'];

function sectionToChinese(n: number): string {
  const digits = String(n);
  let result = '';
  let pendingZero = false;

  for (let i = 0; i < digits.length; i += 1) {
    const digit = Number(digits[i]);
    const position = digits.length - i - 1;
    if (digit === 0) {
      if (result) pendingZero = true;
      continue;
    }
    if (pendingZero) {
      result += '零';
      pendingZero = false;
    }
    result += `${SIMPLE_DIGITS[digit]}${SECTION_UNITS[position]}`;
  }

  return result;
}

function romanToNumber(input: string): number | null {
  const upper = input.toUpperCase();
  if (!/^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/.test(upper)) return null;
  const map: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
  let result = 0;
  for (let i = 0; i < upper.length; i += 1) {
    const current = map[upper[i]];
    const next = map[upper[i + 1]] ?? 0;
    result += current < next ? -current : current;
  }
  return result;
}

function parseNumberToken(token: string): number | null {
  if (/^[0-9]+$/.test(token)) return Number.parseInt(token, 10);
  if (/^[ivxlcdm]+$/i.test(token)) return romanToNumber(token);
  return chineseToNumber(token);
}

/** 依原始写法推断数字风格，`numbering: 'keep'` 下改写编号时沿用。 */
function detectNumberStyle(token: string): NumberStyle {
  if (/^[0-9]+$/.test(token)) return 'arabic';
  if (/^[ivxlcdm]+$/i.test(token)) return 'roman';
  return 'chinese';
}

function romanFromNumber(value: number): string {
  if (!Number.isFinite(value) || value <= 0 || value >= 4000) return String(value);
  const table: [number, string][] = [
    [1000, 'M'],
    [900, 'CM'],
    [500, 'D'],
    [400, 'CD'],
    [100, 'C'],
    [90, 'XC'],
    [50, 'L'],
    [40, 'XL'],
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  let remaining = Math.floor(value);
  let result = '';
  for (const [amount, glyph] of table) {
    while (remaining >= amount) {
      result += glyph;
      remaining -= amount;
    }
  }
  return result;
}

/**
 * 按指定写法渲染编号数字。`keep` 沿用标题原来的数字风格（阿拉伯 / 中文 / 罗马），
 * 因此 `第一卷` 重排成 3 时仍是 `第三卷`，而不是突兀的 `第3卷`。
 */
export function formatNumberToken(
  value: number,
  style: NumberStyle | 'keep',
  fallback: NumberStyle = 'chinese',
): string {
  if (style === 'arabic') return String(value);
  if (style === 'roman') return romanFromNumber(value);
  if (style === 'chinese') return numberToChinese(value);
  if (fallback === 'arabic') return String(value);
  if (fallback === 'roman') return romanFromNumber(value);
  return numberToChinese(value);
}

interface HeadingMatch {
  kind: 'chapter' | 'volume';
  form: 'di' | 'unit-first' | 'relative';
  unit: string;
  numberText: string;
  separator: string;
  body: string;
  relative?: '上' | '中' | '下';
}

function matchHeading(line: string): HeadingMatch | null {
  const di = DI_HEADING_RE.exec(line);
  if (di) {
    const unit = di[2];
    return {
      kind: isVolumeUnit(unit) ? 'volume' : 'chapter',
      form: 'di',
      unit,
      numberText: di[1],
      separator: di[3] ?? '',
      body: di[4] ?? '',
    };
  }

  const unitFirst = UNIT_FIRST_HEADING_RE.exec(line);
  if (unitFirst) {
    return {
      kind: 'volume',
      form: 'unit-first',
      unit: unitFirst[1],
      numberText: unitFirst[2],
      separator: unitFirst[3] ?? '',
      body: unitFirst[4] ?? '',
    };
  }

  const relative = RELATIVE_VOLUME_RE.exec(line);
  if (relative) {
    return {
      kind: 'volume',
      form: 'relative',
      unit: relative[2],
      numberText: '',
      separator: relative[3] ?? '',
      body: relative[4] ?? '',
      relative: relative[1] as '上' | '中' | '下',
    };
  }

  return null;
}

/**
 * Parse a single trimmed line as a chapter heading. Returns null for normal
 * prose. The caller is responsible for the length / punctuation heuristics.
 */
export function parseHeading(line: string): HeadingParts | null {
  const normalized = stripWrapping(normalizeFullWidthDigits(line.trim()));
  if (!normalized) return null;

  const heading = matchHeading(normalized);
  if (heading) {
    const numberValue = heading.numberText ? parseNumberToken(heading.numberText) : null;
    // `卷三` 里的 `三` 必须能解析出数；解析失败说明更像正文，直接放弃。
    if (heading.numberText && numberValue === null) return null;

    const marker =
      heading.form === 'di'
        ? `第${heading.numberText}${heading.unit}`
        : heading.form === 'unit-first'
          ? `${heading.unit}${heading.numberText}`
          : `${heading.relative}${heading.unit}`;

    return {
      raw: normalized,
      kind: heading.kind,
      marker,
      unit: heading.unit,
      numberText: heading.numberText,
      numberValue,
      subtitle: cleanSubtitle(heading.body),
      body: `${heading.separator}${heading.body}`,
      special: false,
      form: heading.form,
      numberStyle: heading.numberText ? detectNumberStyle(heading.numberText) : 'chinese',
      relative: heading.relative,
    };
  }

  if (normalized === '序') {
    return {
      raw: normalized,
      kind: 'special',
      marker: '序',
      unit: '',
      numberText: '',
      numberValue: null,
      subtitle: '',
      body: '',
      special: true,
      form: 'di',
      numberStyle: 'chinese',
    };
  }

  const specialMatch = SPECIAL_RE.exec(normalized);
  if (specialMatch) {
    const label = specialMatch[1];
    const specialBody = specialMatch[2] ?? specialMatch[3] ?? '';
    return {
      raw: normalized,
      kind: 'special',
      marker: label,
      unit: '',
      numberText: '',
      numberValue: null,
      subtitle: cleanSubtitle(specialBody),
      body: specialBody,
      special: true,
      form: 'di',
      numberStyle: 'chinese',
    };
  }

  const englishChapter = EN_CHAPTER_RE.exec(normalized);
  if (englishChapter) {
    const token = englishChapter[1];
    const numberValue = parseNumberToken(token);
    if (numberValue !== null) {
      return {
        raw: normalized,
        kind: 'english',
        marker: `Chapter ${token}`,
        unit: '',
        numberText: token,
        numberValue,
        subtitle: cleanSubtitle(englishChapter[2]),
        body: englishChapter[2] ?? '',
        special: false,
        form: 'di',
        numberStyle: detectNumberStyle(token),
      };
    }
  }

  const englishVolume = EN_VOLUME_RE.exec(normalized);
  if (englishVolume) {
    const token = englishVolume[1];
    const numberValue = parseNumberToken(token);
    if (numberValue !== null) {
      return {
        raw: normalized,
        kind: 'volume',
        marker: `${normalized.split(/\s/)[0]} ${token}`,
        unit: '',
        numberText: token,
        numberValue,
        subtitle: cleanSubtitle(englishVolume[2]),
        body: englishVolume[2] ?? '',
        special: false,
        form: 'di',
        numberStyle: detectNumberStyle(token),
      };
    }
  }

  const englishSpecial = EN_SPECIAL_RE.exec(normalized);
  if (englishSpecial) {
    const label = englishSpecial[1].toLowerCase() === 'prologue' ? 'Prologue' : 'Epilogue';
    return {
      raw: normalized,
      kind: 'special',
      marker: label,
      unit: '',
      numberText: '',
      numberValue: null,
      subtitle: cleanSubtitle(englishSpecial[2]),
      body: englishSpecial[2] ?? '',
      special: true,
      form: 'di',
      numberStyle: 'chinese',
    };
  }

  return null;
}

export function cleanTitleText(rawTitle: string, cleanNoise: boolean): string {
  let title = rawTitle.trim();
  if (!title) return '';

  if (cleanNoise) {
    title = title.replace(/^(?:正文|VIP|vip)(?:[\s\u3000]*[·:：\-—])?[\s\u3000]*/, '');
    let previous = '';
    while (previous !== title) {
      previous = title;
      title = title.replace(PROMO_SUFFIX, '').trim();
    }
    title = title
      .replace(/[\s\u3000]*(?:本章完|全文完|未完待续)[\s\u3000]*$/, '')
      .replace(/[\s\u3000]+/g, ' ');
  }

  title = title
    .replace(/^[\s\u3000:：·\-—、,，]+/, '')
    .replace(/[\s\u3000:：·\-—、,，]+$/, '');
  return title.trim();
}

/**
 * Build the title that is shown on the page and in the table of contents.
 * `assignedNumber` fills a number for headings that have none (bare titles).
 * `numberOverride` forcibly re-numbers an existing heading, which is what the
 * numbering review panel and the chapter editor use.
 */
export function formatTitle(
  rawTitle: string,
  parts: HeadingParts | null,
  options: TitleOptions,
  assignedNumber?: number,
  numberOverride?: number,
): FormattedTitle {
  const cleaned = cleanTitleText(rawTitle, options.cleanNoise) || rawTitle.trim();

  if (!options.enabled) {
    return { marker: '', subtitle: '', full: cleaned, toc: cleaned };
  }

  if (!parts) {
    if (assignedNumber !== undefined) {
      const numberText =
        options.numbering === 'arabic'
          ? String(assignedNumber)
          : numberToChinese(assignedNumber);
      const marker = `第${numberText}章`;
      const full = [marker, cleaned].filter(Boolean).join(' ');
      return { marker, subtitle: cleaned, full, toc: full };
    }
    return { marker: '', subtitle: '', full: cleaned, toc: cleaned };
  }

  let marker = parts.marker;
  const subtitle = parts.subtitle;

  if (parts.kind === 'english' || (parts.kind === 'volume' && !parts.unit)) {
    // 英文标题（`Chapter 12` / `Volume 3`）没有中文单位，重排时只换数字。
    const token = numberOverride ?? parts.numberValue;
    marker = token !== null && token !== undefined ? parts.marker.replace(/[\w]+$/, String(token)) : parts.marker;
  } else if (!parts.special && parts.form !== 'relative') {
    const n = numberOverride ?? parts.numberValue ?? assignedNumber;
    if (n !== undefined && n !== null) {
      const unit = parts.unit || '章';
      // `keep` 且没有显式改写时，原样保留作者写的数字（含全角、异体字）。
      const unchanged =
        numberOverride === undefined && parts.numberValue !== null;
      let numberText: string;
      if (options.numbering === 'arabic') {
        numberText = String(n);
      } else if (options.numbering === 'chinese') {
        numberText = numberToChinese(n);
      } else if (unchanged) {
        numberText = parts.numberText;
      } else {
        numberText = formatNumberToken(n, 'keep', parts.numberStyle);
      }
      marker = parts.form === 'unit-first' ? `${unit}${numberText}` : `第${numberText}${unit}`;
    }
  }

  const full = [marker, subtitle].filter(Boolean).join(' ') || cleaned;
  return { marker, subtitle, full, toc: full };
}
