import { charLength, parseHeading } from './titles';
import type { HeadingParts, RawChapter } from './types';

interface Candidate {
  lineIndex: number;
  line: string;
  parts: HeadingParts;
}

interface BareCandidate {
  lineIndex: number;
  line: string;
}

export interface ChapterSplitResult {
  chapters: RawChapter[];
  hasHeadings: boolean;
  bareHeadings: boolean;
}

const BARE_TITLE_META_PREFIX = /^(?:书名|作者|简介|内容简介|文案|标签|字数|状态|更新时间)[:：]/;

export function isBlankLine(line: string | undefined): boolean {
  return line === undefined || line.trim() === '';
}

/** 句末标点。标题常被顺手敲上这些符号，不应因此失去标题身份。 */
const SENTENCE_END = /[。！？；…]$/u;

/**
 * 判断「第X章……」这一行其实是叙述句而不是标题。
 *
 * 关键证据是**编号与后文之间有没有分隔符**：
 *
 *  - `第一章的内容非常精彩，他读了一夜。` —— 编号后直接接汉字（`的`），说明
 *    「第一章」只是句子的开头，整行是叙述。
 *  - `第八章 风波平歇，再收手下！` —— 空格分隔；`第一章：风起，云涌。` ——
 *    冒号分隔。这类是标题，哪怕副标题里带逗号、结尾带感叹号。
 *
 * 只看“副标题里有没有逗号”是不够的：对仗式标题（`风波平歇，再收手下`）带逗号
 * 十分常见，用逗号判定会把整章判成正文。
 */
function looksLikeSentence(line: string, parts: HeadingParts): boolean {
  if (!SENTENCE_END.test(line)) return false;

  // 特殊标题（序章 / 楔子 / 番外 …）的正则本身已要求「标签后必须是分隔符、
  // 括号副标题或行尾」，`序言内容。`「序章里的人」这类伪标题在建制阶段就被
  // 排除了，这里无需再判，否则 `番外 小传。` 会被误伤。
  if (parts.special) return false;

  // 编号后没有任何内容（`序章。`、`第一章。`）不可能是叙述句。
  if (!parts.body.trim()) return false;

  // body 保留了编号后的原始分隔符：以空白/标点开头说明是标题式分隔，
  // 直接以文字开头说明「第X章」只是句子的一部分。
  const startsWithSeparator = /^[\s\u3000:：·\-—、,，.。]/u.test(parts.body);
  return !startsWithSeparator;
}

export function scoreHeading(
  line: string,
  parts: HeadingParts,
  length: number,
  previousBlank: boolean,
  nextBlank: boolean,
): number {
  let score = 2;
  if (length <= 24) score += 1;

  if (looksLikeSentence(line, parts)) {
    score -= 3;
  } else if (SENTENCE_END.test(line)) {
    // 标题被敲上了句末标点：不奖励，但也不再倒扣到失去标题身份。
    score += 0;
  } else {
    score += 1;
  }

  // 空行是最强的切分信号。有些 TXT 完全没有空行，但那种文件里标题的编号模式
  // 本身就足够可靠，上面的句子判定已经负责拦住叙述行。
  if (previousBlank) score += 1;
  if (nextBlank) score += 1;
  if (!parts.subtitle) score += 1;

  // 只统计编号之后的正文内部标点：分隔符（`第一章：小传`）和结尾句末标点
  // （`小传。`）都不该算作“读起来像句子”的证据，否则恰好是标题被多敲了标点
  // 的那一类会被再次扣分。句子判定已由 looksLikeSentence 负责。
  const inlineBody = parts.body
    .replace(/^[\s\u3000:：·\-—、,，.。]+/u, '')
    .replace(/[\s\u3000]*[。！？；…]+$/u, '');
  const punctuationCount = (inlineBody.match(/[，。！？；：“”‘’、]/g) ?? []).length;
  if (punctuationCount >= 2) score -= 1;

  return score;
}

function looksLikeBareTitle(line: string): boolean {
  const length = charLength(line);
  if (length < 2 || length > 18) return false;
  if (/[。！？；…，、]/.test(line)) return false;
  if (/[“”"「」『』]/.test(line)) return false;
  if (/^[（(【[]/.test(line)) return false;
  if (BARE_TITLE_META_PREFIX.test(line)) return false;
  if (!/[\u4e00-\u9fffA-Za-z]/.test(line)) return false;
  return true;
}

/**
 * Some TXT files use bare, unnumbered titles ("初入江湖") separated by blank
 * lines. This is only attempted when the user enabled auto-numbering and no
 * standard heading was found, so normal numbered books are never affected.
 * Requiring at least three candidates avoids turning a single stray line into
 * a chapter.
 */
function findBareHeadings(lines: string[]): BareCandidate[] {
  const candidates: BareCandidate[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) continue;
    if (!looksLikeBareTitle(line)) continue;
    if (i > 0 && !isBlankLine(lines[i - 1])) continue;
    candidates.push({ lineIndex: i, line });
  }
  return candidates.length >= 3 ? candidates : [];
}

function rawChaptersFromBareCandidates(
  lines: string[],
  candidates: BareCandidate[],
): RawChapter[] {
  const chapters: RawChapter[] = [];
  let nextId = 0;
  const first = candidates[0];

  const preambleLines = lines.slice(0, first.lineIndex);
  if (preambleLines.some((line) => line.trim())) {
    chapters.push({ id: nextId, rawTitle: '开篇', lines: preambleLines, kind: 'preamble', parts: null });
    nextId += 1;
  }

  for (let i = 0; i < candidates.length; i += 1) {
    const candidate = candidates[i];
    const next = candidates[i + 1];
    chapters.push({
      id: nextId,
      rawTitle: candidate.line,
      // 无编号短标题没有结构可解析，parts 留空，由 pipeline 自动补号。
      parts: null,
      lines: lines.slice(candidate.lineIndex + 1, next ? next.lineIndex : lines.length),
      kind: 'chapter',
    });
    nextId += 1;
  }

  return chapters;
}


function chunkByLength(lines: string[], target = 3000): RawChapter[] {
  const groups: string[][] = [];
  let current: string[] = [];
  let currentLength = 0;

  for (const line of lines) {
    if (!line.trim() && current.length === 0) continue;
    current.push(line);
    currentLength += line.replace(/\s/g, '').length;
    if (currentLength >= target) {
      groups.push(current);
      current = [];
      currentLength = 0;
    }
  }

  if (current.some((line) => line.trim())) groups.push(current);

  return groups.map((groupLines, index) => ({
    id: index,
    rawTitle: `第${index + 1}节`,
    parts: null,
    lines: groupLines,
    kind: 'fallback' as const,
  }));
}

/**
 * 「篇 / 集 / 幕」默认是章级单位（`第三篇 结局` 就是一章）。但当全书完全没有
 * `卷 / 册 / 部`，而篇级标题之间的章号出现「回到 1」的重置时，说明作者其实是在
 * 用篇当作分卷：此时把它们提升为卷，否则卷内重置的章号会被判成大量异常。
 *
 * 三个条件必须同时满足，避免把普通的分篇书误改成卷：
 *  1. 全书没有 `卷 / 册 / 部` 标题；
 *  2. `篇 / 集 / 幕` 标题至少 2 个；
 *  3. 至少一处篇内首章相对于相邻篇重新从 1（或更小）开始。
 */
function promoteStructuralUnits(chapters: RawChapter[]): void {
  if (chapters.some((chapter) => chapter.kind === 'volume')) return;

  const structural = chapters.filter(
    (chapter) => chapter.parts?.kind === 'chapter' && ['篇', '集', '幕'].includes(chapter.parts.unit),
  );
  if (structural.length < 2) return;

  const indexOf = new Map<RawChapter, number>();
  chapters.forEach((chapter, index) => indexOf.set(chapter, index));

  let resets = 0;
  for (let i = 1; i < structural.length; i += 1) {
    const previous = structural[i - 1];
    const current = structural[i];
    const firstNumber = firstCountableNumberAfter(chapters, indexOf.get(current)!);
    const previousLast = lastCountableNumberBefore(chapters, indexOf.get(previous)!);
    if (firstNumber === null) continue;
    if (firstNumber <= 1 || (previousLast !== null && firstNumber <= previousLast)) {
      resets += 1;
    }
  }
  if (resets === 0) return;

  for (const chapter of structural) {
    chapter.kind = 'volume';
    if (chapter.parts) {
      chapter.parts.kind = 'volume';
      chapter.parts.form = 'di';
    }
  }
}

function firstCountableNumberAfter(chapters: RawChapter[], from: number): number | null {
  for (let i = from + 1; i < chapters.length; i += 1) {
    const parts = chapters[i].parts;
    if (parts && !parts.special && parts.kind !== 'volume' && parts.numberValue !== null) {
      return parts.numberValue;
    }
  }
  return null;
}

function lastCountableNumberBefore(chapters: RawChapter[], from: number): number | null {
  for (let i = from - 1; i >= 0; i -= 1) {
    const parts = chapters[i].parts;
    if (!parts) continue;
    if (parts.kind === 'volume') return null;
    if (!parts.special && parts.numberValue !== null) return parts.numberValue;
  }
  return null;
}

/**
 * Split normalized text into raw chapters. The title heuristics are deliberately
 * conservative: a line must look like a heading, be reasonably short, and not
 * read like a sentence.
 */
export function splitRawChapters(
  text: string,
  fallback: 'single' | 'chunk' = 'single',
  detectBareTitles = false,
): ChapterSplitResult {
  const lines = text.split('\n');
  const candidates: Candidate[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const original = lines[i].trim();
    if (!original) continue;

    const parts = parseHeading(original);
    if (!parts) continue;

    const length = charLength(original);
    const maxLength = parts.kind === 'english' ? 60 : 30;
    if (length > maxLength) continue;

    const score = scoreHeading(
      original,
      parts,
      length,
      isBlankLine(lines[i - 1]),
      isBlankLine(lines[i + 1]),
    );

    if (score >= 3) {
      candidates.push({ lineIndex: i, line: original, parts });
    }
  }

  if (candidates.length === 0) {
    if (!text.trim()) return { chapters: [], hasHeadings: false, bareHeadings: false };

    if (detectBareTitles) {
      const bareCandidates = findBareHeadings(lines);
      if (bareCandidates.length > 0) {
        return {
          chapters: rawChaptersFromBareCandidates(lines, bareCandidates),
          hasHeadings: true,
          bareHeadings: true,
        };
      }
    }

    if (fallback === 'chunk') {
      return { chapters: chunkByLength(lines), hasHeadings: false, bareHeadings: false };
    }
    return {
      chapters: [
        {
          id: 0,
          rawTitle: '全文',
          parts: null,
          lines,
          kind: 'fallback',
        },
      ],
      hasHeadings: false,
      bareHeadings: false,
    };
  }

  const chapters: RawChapter[] = [];
  let nextId = 0;
  const first = candidates[0];

  const preambleLines = lines.slice(0, first.lineIndex);
  if (preambleLines.some((line) => line.trim())) {
    chapters.push({
      id: nextId,
      rawTitle: '开篇',
      parts: null,
      lines: preambleLines,
      kind: 'preamble',
    });
    nextId += 1;
  }

  for (let i = 0; i < candidates.length; i += 1) {
    const candidate = candidates[i];
    const next = candidates[i + 1];
    const end = next ? next.lineIndex : lines.length;
    const kind =
      candidate.parts.kind === 'volume'
        ? 'volume'
        : candidate.parts.special
          ? 'special'
          : 'chapter';

    chapters.push({
      id: nextId,
      rawTitle: candidate.line,
      parts: candidate.parts,
      lines: lines.slice(candidate.lineIndex + 1, end),
      kind,
    });
    nextId += 1;
  }

  promoteStructuralUnits(chapters);
  return { chapters, hasHeadings: true, bareHeadings: false };
}
