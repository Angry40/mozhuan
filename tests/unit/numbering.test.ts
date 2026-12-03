import { describe, expect, it } from 'vitest';
import { buildBook } from '../../src/core/pipeline';
import {
  analyzeNumbering,
  renumberAll,
  renumberChapters,
  shiftedOverrides,
  withNumber,
} from '../../src/core/numbering';
import { applyChapterOverrides } from '../../src/core/review';
import { DEFAULT_OPTIONS, type Options } from '../../src/core/types';

function options(overrides: Partial<Options> = {}): Options {
  return {
    ...DEFAULT_OPTIONS,
    indent: { ...DEFAULT_OPTIONS.indent },
    paragraphGap: { ...DEFAULT_OPTIONS.paragraphGap },
    title: { ...DEFAULT_OPTIONS.title, ...(overrides.title ?? {}) },
    ...overrides,
  };
}

function book(text: string, overrides: Partial<Options> = {}) {
  return buildBook(text, options(overrides));
}

const linear = `第一章 甲

正文一。

第二章 乙

正文二。

第三章 丙

正文三。`;

describe('analyzeNumbering', () => {
  it('reports nothing for a clean book', () => {
    const report = book(linear).numbering;
    expect(report.anomalies).toEqual([]);
    expect(report.scope).toBe('book');
    expect(report.countable).toBe(3);
    expect(report.suggestions).toEqual({ 0: 1, 1: 2, 2: 3 });
  });

  it('flags duplicates, regressions and gaps', () => {
    const text = `第一章 甲

正文。

第三章 丙

正文。

第二章 乙

正文。

第二章 重复

正文。`;

    const report = analyzeNumbering(book(text).chapters, 'auto');
    expect(report.anomalies.map((anomaly) => anomaly.kind)).toEqual([
      'gap',
      'regress',
      'duplicate',
    ]);
    expect(report.anomalies.map((anomaly) => anomaly.actual)).toEqual([3, 2, 2]);
    // 建议值永远是「本作用域第 N 章」，与原文写了几无关。
    expect(report.suggestions).toEqual({ 0: 1, 1: 2, 2: 3, 3: 4 });
  });

  it('treats the first chapter as the starting point, not a gap', () => {
    const text = `第五章 甲

正文。

第六章 乙

正文。`;
    expect(book(text).numbering.anomalies).toEqual([]);
  });

  it('flags a chapter without a number', () => {
    const text = `第一章 甲

正文。

无名标题

正文。

第三章 丙

正文。`;
    const report = book(text).numbering;
    // 无编号标题会被自动补号成第二章，因此不报缺号，只报它造成的跳号。
    expect(report.anomalies.map((anomaly) => anomaly.kind)).toEqual(['gap']);
  });

  it('flags mismatched units without renumbering them', () => {
    const text = `第一章 甲

正文。

第二回 乙

正文。`;
    const report = book(text).numbering;
    expect(report.anomalies.map((anomaly) => anomaly.kind)).toContain('unit-mismatch');
  });

  it('detects per-volume numbering automatically', () => {
    const text = `第一卷 上

第一章 甲

正文。

第二章 乙

正文。

第二卷 下

第一章 丙

正文。`;

    const parsed = book(text);
    expect(parsed.numbering.scope).toBe('volume');
    expect(parsed.numbering.anomalies).toEqual([]);
    expect(parsed.numbering.volumeCount).toBe(2);
  });

  it('prefers book scope when numbering runs continuously across volumes', () => {
    const text = `第一卷 上

第一章 甲

正文。

第二章 乙

正文。

第二卷 下

第三章 丙

正文。`;

    const parsed = book(text);
    expect(parsed.numbering.scope).toBe('book');
    expect(parsed.numbering.anomalies).toEqual([]);
  });

  it('honours an explicit scope', () => {
    const text = `第一卷 上

第一章 甲

正文。

第二卷 下

第一章 乙

正文。`;
    const parsed = book(text);
    expect(analyzeNumbering(parsed.chapters, 'book').anomalies).toHaveLength(1);
    expect(analyzeNumbering(parsed.chapters, 'volume').anomalies).toHaveLength(0);
  });

  it('ignores chapters excluded from the export', () => {
    const parsed = buildBook(
      `第一章 甲

正文。

第二章 乙

正文。`,
      options(),
    );
    const kept = parsed.chapters.filter((chapter) => chapter.id !== 0);
    expect(analyzeNumbering(kept, 'auto').anomalies).toEqual([]);
  });
});

describe('renumbering', () => {
  it('renumbers every countable chapter sequentially', () => {
    const text = `第一章 甲

正文。

第三章 丙

正文。

第二章 乙

正文。`;
    const parsed = book(text);
    const fixed = renumberAll(parsed.chapters, parsed.numbering, options().title);
    expect(fixed.map((chapter) => chapter.title.toc)).toEqual([
      '第一章 甲',
      '第二章 丙',
      '第三章 乙',
    ]);
  });

  it('keeps the per-chapter unit and numeral style', () => {
    const text = `第一回 甲

正文。

第三回 丙

正文。`;
    const parsed = book(text);
    const fixed = renumberAll(parsed.chapters, parsed.numbering, options().title);
    expect(fixed.map((chapter) => chapter.title.marker)).toEqual(['第一回', '第二回']);
  });

  it('renumbers volumes too but leaves relative volumes alone', () => {
    const text = `第三卷 上

第一章 甲

正文。

第一卷 下

第一章 乙

正文。`;
    const parsed = book(text);
    expect(parsed.numbering.volumeSuggestions).toEqual({ 0: 1, 2: 2 });
    const fixed = renumberAll(parsed.chapters, parsed.numbering, options().title);
    expect(fixed[0].title.marker).toBe('第一卷');
    expect(fixed[2].title.marker).toBe('第二卷');

    const relative = book(`上卷 山雨

第一章 甲

正文。`);
    const untouched = renumberAll(relative.chapters, relative.numbering, options().title);
    expect(untouched[0].title.marker).toBe('上卷');
  });

  it('never touches special chapters or the preamble', () => {
    const text = `书名：临川

序章

序言。

第一章 甲

正文。`;
    const parsed = book(text);
    expect(parsed.chapters.map((chapter) => chapter.kind)).toEqual([
      'preamble',
      'special',
      'special',
      'chapter',
    ]);

    const fixed = renumberChapters(parsed.chapters, { 0: 9, 1: 9, 2: 9, 3: 9 }, options().title);
    expect(fixed[0].title.toc).toBe('开篇');
    expect(fixed[1].title.toc).toBe('序章');
    expect(fixed[2].title.toc).toBe('序言');
    expect(fixed[3].title.marker).toBe('第九章');
  });

  it('is idempotent', () => {
    const text = `第五章 甲

正文。

第七章 乙

正文。`;
    const parsed = book(text);
    const once = renumberAll(parsed.chapters, parsed.numbering, options().title);
    const twice = renumberAll(once, parsed.numbering, options().title);
    expect(twice.map((chapter) => chapter.title.toc)).toEqual(
      once.map((chapter) => chapter.title.toc),
    );
  });
});

describe('shiftedOverrides', () => {
  it('shifts every later chapter by the same delta', () => {
    const parsed = book(linear);
    const shifted = shiftedOverrides(parsed.chapters, 0, 5, 'book');
    expect(shifted).toEqual({ 0: 5, 1: 6, 2: 7 });
  });

  it('stops at the next volume when scoped to a volume', () => {
    const text = `第一卷 上

第一章 甲

正文。

第二章 乙

正文。

第二卷 下

第一章 丙

正文。`;
    const parsed = book(text);
    const shifted = shiftedOverrides(parsed.chapters, 1, 5, 'volume');
    expect(shifted).toEqual({ 1: 5, 2: 6 });
  });

  it('does nothing for a non-countable chapter', () => {
    const parsed = book(`序章

序言。

第一章 甲

正文。`);
    expect(shiftedOverrides(parsed.chapters, 0, 5, 'book')).toEqual({});
  });

  it('clamps the target to at least 1', () => {
    const parsed = book(linear);
    const shifted = shiftedOverrides(parsed.chapters, 0, 0, 'book');
    expect(shifted[0]).toBe(1);
  });

  it('applies through chapter overrides', () => {
    const parsed = book(linear);
    const shifted = shiftedOverrides(parsed.chapters, 0, 5, 'book');
    const overrides = Object.fromEntries(
      Object.entries(shifted).map(([id, value]) => [Number(id), { number: value }]),
    );
    const applied = applyChapterOverrides(parsed.chapters, overrides, options());
    expect(applied.map((chapter) => chapter.title.toc)).toEqual([
      '第五章 甲',
      '第六章 乙',
      '第七章 丙',
    ]);
  });
});

describe('withNumber', () => {
  it('rewrites the marker and keeps the subtitle', () => {
    const parsed = book(`第三章 灯下故人

正文。`);
    const next = withNumber(parsed.chapters[0], 12, options().title);
    expect(next.title).toMatchObject({
      marker: '第十二章',
      subtitle: '灯下故人',
      toc: '第十二章 灯下故人',
    });
    expect(next.number).toBe(12);
  });

  it('follows the numbering option', () => {
    const parsed = book(`第三章 灯下故人

正文。`);
    const next = withNumber(parsed.chapters[0], 12, options().title);
    const arabic = withNumber(parsed.chapters[0], 12, {
      ...options().title,
      numbering: 'arabic',
    });
    expect(next.title.marker).toBe('第十二章');
    expect(arabic.title.marker).toBe('第12章');
  });
});
