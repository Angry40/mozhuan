import { formatNumberToken } from './titles';
import type {
  Chapter,
  NumberStyle,
  NumberingAnomaly,
  NumberingAnomalyKind,
  NumberingReport,
  TitleOptions,
  VolumeScope,
} from './types';

/**
 * 章号体检与修复。
 *
 * 设计前提：**默认不改号**。扫描只产出异常清单与建议值，真正写入要等用户点
 * 「全书重排 / 顺延 / 采用」，写入结果统一落在 `ChapterOverride.number` 上，
 * 因此随时可以整体撤销，源 TXT 不受影响。
 *
 * 所有函数都是纯函数，O(n)，不分配递归结构。
 */

/** 可计数章节：章 / 分节兜底。卷与特殊章不参与章号运算。 */
export function isCountable(chapter: Chapter): boolean {
  return chapter.kind === 'chapter' || chapter.kind === 'fallback';
}

/**
 * 可重编号的章节：可计数章节，以及**带序号**的卷（`上卷 / 中卷 / 下卷` 这类
 * 相对卷没有序号，不参与重排）。
 */
export function isRenumberable(chapter: Chapter): boolean {
  if (isCountable(chapter)) return true;
  return chapter.kind === 'volume' && chapter.number !== null;
}

function labelOf(chapter: Chapter): string {
  return chapter.title.toc || chapter.title.full || chapter.rawTitle || `第${chapter.index + 1}章`;
}

interface ScanResult {
  scope: 'book' | 'volume';
  anomalies: NumberingAnomaly[];
  countable: number;
  suggestions: Record<number, number>;
}

/**
 * 按给定作用域扫描一遍。
 *
 * 这里有两个计数器，含义不同：
 *  - `expected`：**异常判定**用的锚点。遇到错号后以实际值为锚点继续递增，这样
 *    一处错号只报一次，不会把后续所有章节都连带报错。
 *  - `ordinal`：**重排建议**用的序号，纯粹按「本作用域内的第 N 章」递增，
 *    因此「全书重排」永远得到连续的 1..N。
 *
 * 全书第一个可计数章节不参与「跳号」判断：一本书从第 5 章开始写很常见，
 * 那不是错号，而是这本书的起点。
 */
function scan(chapters: Chapter[], scope: 'book' | 'volume'): ScanResult {
  const anomalies: NumberingAnomaly[] = [];
  const suggestions: Record<number, number> = {};
  const seen = new Set<number>();

  let expected = 1;
  let ordinal = 1;
  let countable = 0;
  let countedInScope = 0;
  let scopeUnit = '';

  for (const chapter of chapters) {
    if (chapter.kind === 'volume') {
      // 每卷重置：卷标题之后重新从 1 开始，并把「本作用域首章单位」清零。
      // `seen` 也必须清空，否则新卷的「第一章」会被误判成重复卷号。
      if (scope === 'volume') {
        expected = 1;
        ordinal = 1;
        countedInScope = 0;
        scopeUnit = '';
        seen.clear();
      }
      continue;
    }
    if (!isCountable(chapter)) continue;

    countable += 1;
    countedInScope += 1;
    const actual = chapter.number;
    const unit = chapter.numberUnit || '章';

    if (!scopeUnit) scopeUnit = unit;

    const push = (kind: NumberingAnomalyKind) => {
      anomalies.push({
        chapterId: chapter.id,
        index: chapter.index,
        kind,
        actual,
        expected,
        unit,
        label: labelOf(chapter),
      });
    };

    // 重排目标始终是「本作用域的第 N 章」，与原文写的是几无关。
    suggestions[chapter.id] = ordinal;
    ordinal += 1;

    if (actual === null) {
      push('missing');
      expected += 1;
      continue;
    }

    if (seen.has(actual)) {
      push('duplicate');
    } else if (countedInScope > 1 && actual < expected) {
      push('regress');
    } else if (countedInScope > 1 && actual > expected) {
      push('gap');
    }
    if (scopeUnit && unit !== scopeUnit && countedInScope > 1) {
      push('unit-mismatch');
    }

    seen.add(actual);
    expected = actual + 1;
  }

  return { scope, anomalies, countable, suggestions };
}

/**
 * 卷号独立检查：卷号重复、倒退。卷号不参与章号作用域判定。
 * 返回异常清单与「第 N 卷」的建议卷号。
 */
function scanVolumes(chapters: Chapter[]): {
  anomalies: NumberingAnomaly[];
  suggestions: Record<number, number>;
} {
  const anomalies: NumberingAnomaly[] = [];
  const suggestions: Record<number, number> = {};
  const seen = new Set<number>();
  let expected = 1;
  let ordinal = 1;

  for (const chapter of chapters) {
    if (chapter.kind !== 'volume') continue;
    const actual = chapter.number;
    // `上卷 / 中卷 / 下卷` 这类相对卷没有序号，直接跳过。
    if (actual === null) continue;

    suggestions[chapter.id] = ordinal;
    ordinal += 1;

    const base = {
      chapterId: chapter.id,
      index: chapter.index,
      actual,
      expected,
      unit: chapter.numberUnit || '卷',
      label: labelOf(chapter),
    };

    if (seen.has(actual)) {
      anomalies.push({ ...base, kind: 'volume-duplicate' });
    } else if (actual < expected && ordinal > 2) {
      anomalies.push({ ...base, kind: 'volume-regress' });
    }

    seen.add(actual);
    expected = actual + 1;
  }

  return { anomalies, suggestions };
}

export function collectVolumes(chapters: Chapter[]): { id: number; index: number }[] {
  return chapters
    .filter((chapter) => chapter.kind === 'volume')
    .map((chapter) => ({ id: chapter.id, index: chapter.index }));
}

/**
 * 体检入口。`auto` 会分别按「全书连续」和「每卷重置」扫描，取异常更少的一种；
 * 平局时取「全书连续」（更符合多数网络小说的默认写法）。
 */
export function analyzeNumbering(chapters: Chapter[], requested: VolumeScope): NumberingReport {
  const volumeCount = chapters.filter((chapter) => chapter.kind === 'volume').length;
  const bookScan = scan(chapters, 'book');
  const volumeScan = scan(chapters, 'volume');

  let scope: 'book' | 'volume';
  if (requested === 'auto') {
    // 没有分卷时两种作用域完全等价，直接用「全书连续」。
    scope =
      volumeCount > 0 && volumeScan.anomalies.length < bookScan.anomalies.length ? 'volume' : 'book';
  } else {
    scope = requested;
  }

  const chosen = scope === 'volume' ? volumeScan : bookScan;
  const volumeScanResult = scanVolumes(chapters);

  return {
    requested,
    scope,
    countable: bookScan.countable,
    volumeCount,
    anomalies: [...volumeScanResult.anomalies, ...chosen.anomalies].sort((a, b) => a.index - b.index),
    // 建议值按最终作用域给出：`volume` 下每卷各自从 1 起。
    suggestions: chosen.suggestions,
    volumeSuggestions: volumeScanResult.suggestions,
  };
}

/**
 * 按建议值重排。`targets` 里没有的章节保留原号（不静默改号）。
 * `volumeTargets` 用于卷号；相对卷与特殊章、开篇一律不动。
 */
export function renumberChapters(
  chapters: Chapter[],
  targets: Record<number, number>,
  options: TitleOptions,
  volumeTargets: Record<number, number> = {},
): Chapter[] {
  return chapters.map((chapter) => {
    const target = chapter.kind === 'volume' ? volumeTargets[chapter.id] : targets[chapter.id];
    if (target === undefined || !isRenumberable(chapter)) return chapter;
    return withNumber(chapter, target, options);
  });
}

/** 全书重排：按当前作用域把可计数章节连续编号，卷号同样重排为 1..N。 */
export function renumberAll(
  chapters: Chapter[],
  report: NumberingReport,
  options: TitleOptions,
): Chapter[] {
  return renumberChapters(chapters, report.suggestions, options, report.volumeSuggestions);
}

/**
 * 把某一章改成 `nextNumber`，并让后续章节按差值顺延。
 *
 * 返回 `{ id: 目标章号 }` 形式的覆盖表，调用方直接合进 `ChapterOverride`。
 * `scope === 'volume'` 时只顺延同一卷内的后续章节，避免跨卷串号。
 */
export function shiftedOverrides(
  chapters: Chapter[],
  sourceId: number,
  nextNumber: number,
  scope: 'book' | 'volume',
): Record<number, number> {
  const result: Record<number, number> = {};
  const sourceIndex = chapters.findIndex((chapter) => chapter.id === sourceId);
  if (sourceIndex < 0) return result;

  const source = chapters[sourceIndex];
  if (!isCountable(source)) return result;

  const base = Math.max(1, Math.floor(nextNumber));
  result[sourceId] = base;

  const delta = source.number !== null ? base - source.number : 0;
  if (delta === 0) return result;

  const sourceVolume = source.volumeId;
  for (let i = sourceIndex + 1; i < chapters.length; i += 1) {
    const chapter = chapters[i];
    if (scope === 'volume') {
      // 进入下一卷就停止；卷标题本身不参与顺延。
      if (chapter.kind === 'volume') break;
      if (chapter.volumeId !== sourceVolume) break;
    }
    if (!isCountable(chapter)) continue;
    if (chapter.number === null) continue;
    result[chapter.id] = Math.max(1, chapter.number + delta);
  }

  return result;
}

/**
 * 只替换「编号数字」那一部分，保留标题其余内容与当前版式。
 * 单位沿用章节自身（章 / 回 / 节），不会被整本统一成「章」。
 */
export function withNumber(chapter: Chapter, number: number, options: TitleOptions): Chapter {
  const unit = chapter.numberUnit || '章';
  const marker = rebuildMarker(chapter, number, unit, options);
  const full = [marker, chapter.title.subtitle].filter(Boolean).join(' ') || chapter.title.toc;
  return {
    ...chapter,
    number,
    title: { marker, subtitle: chapter.title.subtitle, full, toc: full },
  };
}

/** `第X章` 的编号在前，`卷一` 的编号在后；依 marker 的写法决定。 */
function markerForm(chapter: Chapter): 'di' | 'unit-first' {
  return chapter.title.marker.startsWith('第') || chapter.title.marker === ''
    ? 'di'
    : 'unit-first';
}

const EN_MARKER_RE = /^(chapter|volume|book|part)\s+/i;

function rebuildMarker(
  chapter: Chapter,
  number: number,
  unit: string,
  options: TitleOptions,
): string {
  // 英文标题（`Chapter 3` / `Volume 2`）没有中文单位，只换数字，保住前缀单词。
  const english = EN_MARKER_RE.exec(chapter.title.marker);
  if (english) {
    const style = options.numbering === 'keep' ? detectStyle(chapter.title.marker) : options.numbering;
    return `${english[1]} ${formatNumberToken(number, style)}`;
  }

  const style = options.numbering === 'keep' ? detectStyle(chapter.title.marker) : options.numbering;
  const numberText = formatNumberToken(number, style);
  return markerForm(chapter) === 'unit-first' ? `${unit}${numberText}` : `第${numberText}${unit}`;
}

/** 从现有 marker 里猜原来的数字写法，`keep` 时沿用。 */
function detectStyle(marker: string): NumberStyle {
  const body = marker.replace(/^第/, '');
  if (/[0-9０-９]/.test(body)) return 'arabic';
  if (/^[ivxlcdmIVXLCDM]+$/.test(body)) return 'roman';
  return 'chinese';
}
