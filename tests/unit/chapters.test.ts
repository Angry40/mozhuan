import { describe, expect, it } from 'vitest';
import { splitRawChapters } from '../../src/core/chapters';

describe('splitRawChapters', () => {
  it('splits standard Chinese chapter headings', () => {
    const text = `第一章 初入江湖

　　雨下了整夜。
　　他翻到第一章，又合上了书。

第二章 风起

　　临川城起风了。`;

    const result = splitRawChapters(text);
    expect(result.hasHeadings).toBe(true);
    expect(result.bareHeadings).toBe(false);
    expect(result.chapters).toHaveLength(2);
    expect(result.chapters[0].rawTitle).toBe('第一章 初入江湖');
    expect(result.chapters[0].lines.join('\n')).toContain('雨下了整夜');
    expect(result.chapters[0].lines.join('\n')).not.toContain('第一章 初入江湖');
    expect(result.chapters[1].rawTitle).toBe('第二章 风起');
  });

  it('keeps a preamble as its own 开篇 chapter', () => {
    const text = `书名：临川
作者：某

第一章 初入江湖

　　雨下了整夜。`;

    const result = splitRawChapters(text);
    expect(result.chapters).toHaveLength(2);
    expect(result.chapters[0]).toMatchObject({ rawTitle: '开篇', kind: 'preamble' });
    expect(result.chapters[0].lines.join('\n')).toContain('书名：临川');
  });

  it('marks volume and special headings', () => {
    const text = `第一卷 山雨

　　卷首语。

第一章 初入江湖

　　正文。

番外 小传

　　许多年后。`;

    const result = splitRawChapters(text);
    expect(result.chapters.map((chapter) => chapter.kind)).toEqual([
      'volume',
      'chapter',
      'special',
    ]);
  });

  it('marks 册 and 部 headings as volumes', () => {
    const text = `第一册 上篇

　　卷首语。

第二部 风起

　　正文。

第一章 初入江湖

　　正文。`;

    const result = splitRawChapters(text);
    expect(result.chapters.map((chapter) => chapter.kind)).toEqual([
      'volume',
      'volume',
      'chapter',
    ]);
  });

  it('does not detect sentence-like lines as headings', () => {
    const text = `第一章的内容非常精彩，他读了一夜。

第一章 ${'这是一个很长的标题'.repeat(4)}`;

    const result = splitRawChapters(text);
    expect(result.hasHeadings).toBe(false);
    expect(result.chapters).toHaveLength(1);
    expect(result.chapters[0].rawTitle).toBe('全文');
  });

  it('still recognizes headings that end with sentence punctuation', () => {
    const text = `第一章 初入江湖。

　　雨下了整夜。

第二章 风起！

　　临川城起风了。`;

    const result = splitRawChapters(text);
    expect(result.hasHeadings).toBe(true);
    expect(result.chapters).toHaveLength(2);
    expect(result.chapters[0].rawTitle).toBe('第一章 初入江湖。');
    expect(result.chapters[1].rawTitle).toBe('第二章 风起！');
  });

  it('keeps punctuated headings when the file has no blank lines around them', () => {
    // 很多 TXT 不留空行，标题直接夹在正文行之间；此时标题仍应被识别。
    const text = `　　他合上书。
第一章 初入江湖。
　　雨下了整夜。
第二章 风起。
　　临川城起风了。`;

    const result = splitRawChapters(text);
    expect(result.hasHeadings).toBe(true);
    expect(result.chapters.map((chapter) => chapter.kind)).toEqual(['preamble', 'chapter', 'chapter']);
    expect(result.chapters[1].rawTitle).toBe('第一章 初入江湖。');
    expect(result.chapters[1].lines.join('\n')).toContain('雨下了整夜');
    expect(result.chapters[2].rawTitle).toBe('第二章 风起。');
  });

  it('keeps a heading whose separator and sentence punctuation were both typed', () => {
    // 冒号分隔 + 结尾感叹号：冒号属于标题分隔符，不该被当成句中标点。
    const text = `第二章：风起！

　　临川城起风了。`;

    const result = splitRawChapters(text);
    expect(result.hasHeadings).toBe(true);
    expect(result.chapters).toHaveLength(1);
    expect(result.chapters[0].rawTitle).toBe('第二章：风起！');
    expect(result.chapters[0].lines.join('\n')).toContain('临川城起风了');
  });

  it('keeps a heading whose subtitle contains a comma', () => {
    // 对仗式标题（`风波平歇，再收手下`）副标题里带逗号很常见，不能因此判成正文。
    const text = `第八章 风波平歇，再收手下！

　　回到埠头，梁渠交过两文停泊费。`;

    const result = splitRawChapters(text);
    expect(result.hasHeadings).toBe(true);
    expect(result.chapters).toHaveLength(1);
    expect(result.chapters[0].rawTitle).toBe('第八章 风波平歇，再收手下！');
    expect(result.chapters[0].lines.join('\n')).toContain('回到埠头');
  });

  it('separates a real heading from a sentence that starts with a chapter number', () => {
    // 判据是编号与后文之间有没有分隔符，而不是副标题里有没有逗号。
    const asHeading = `第一章：风起，云涌。

　　正文。`;
    const headingResult = splitRawChapters(asHeading);
    expect(headingResult.hasHeadings).toBe(true);
    expect(headingResult.chapters[0].rawTitle).toBe('第一章：风起，云涌。');

    // 编号后直接接汉字：整行是叙述，不该切出章节。
    const asSentence = `第一章里写满了风和雨。

　　正文。`;
    const sentenceResult = splitRawChapters(asSentence);
    expect(sentenceResult.hasHeadings).toBe(false);
    expect(sentenceResult.chapters[0].rawTitle).toBe('全文');
  });

  it('keeps punctuated volume and special headings', () => {
    const text = `序章。

　　序言内容。

第一卷 山雨欲来。

　　卷首语。

番外：小传。

　　许多年后。`;

    const result = splitRawChapters(text);
    expect(result.chapters.map((chapter) => chapter.kind)).toEqual([
      'special',
      'volume',
      'special',
    ]);
    expect(result.chapters[1].rawTitle).toBe('第一卷 山雨欲来。');
    expect(result.chapters[2].rawTitle).toBe('番外：小传。');
  });

  it('ignores prose that merely starts with a special label', () => {
    const text = `序言内容。

　　正文开始。

序章里的人都很安静。

　　他走进来。`;

    const result = splitRawChapters(text);
    expect(result.hasHeadings).toBe(false);
    expect(result.chapters).toHaveLength(1);
    expect(result.chapters[0].rawTitle).toBe('全文');
  });

  it('detects English chapter headings', () => {
    const text = `Chapter 1: The Rain

It rained all night.

Chapter 2: The Wind

The wind rose.`;

    const result = splitRawChapters(text);
    expect(result.chapters).toHaveLength(2);
    expect(result.chapters[0].rawTitle).toBe('Chapter 1: The Rain');
  });

  it('falls back to a single chapter when there are no headings', () => {
    const result = splitRawChapters('只是一段普通的文字。\n\n没有任何章节标题。');
    expect(result.hasHeadings).toBe(false);
    expect(result.chapters).toHaveLength(1);
    expect(result.chapters[0].rawTitle).toBe('全文');
  });

  it('can split a heading-less book by length', () => {
    const paragraph = `${'雨'.repeat(100)}。`;
    const text = Array.from({ length: 50 }, () => paragraph).join('\n\n');
    const result = splitRawChapters(text, 'chunk');
    expect(result.hasHeadings).toBe(false);
    expect(result.chapters.length).toBeGreaterThan(1);
    expect(result.chapters[0].rawTitle).toBe('第1节');
  });

  it('detects bare titles only when enabled and at least three exist', () => {
    const text = `初入江湖

他出了门。

风起

风更大了。

夜雨

雨落下来。`;

    const disabled = splitRawChapters(text, 'single', false);
    expect(disabled.chapters).toHaveLength(1);
    expect(disabled.bareHeadings).toBe(false);

    const enabled = splitRawChapters(text, 'single', true);
    expect(enabled.bareHeadings).toBe(true);
    expect(enabled.hasHeadings).toBe(true);
    expect(enabled.chapters).toHaveLength(3);
    expect(enabled.chapters[0].rawTitle).toBe('初入江湖');
  });

  it('ignores one or two bare candidates', () => {
    const text = `初入江湖

他出了门。

风起

风更大了。`;
    const result = splitRawChapters(text, 'single', true);
    expect(result.bareHeadings).toBe(false);
    expect(result.chapters).toHaveLength(1);
  });

  it('returns no chapters for empty text', () => {
    const result = splitRawChapters('   \n\n  ');
    expect(result.chapters).toHaveLength(0);
    expect(result.hasHeadings).toBe(false);
  });
});

describe('splitRawChapters volume structure', () => {
  it('records volume ids for chapters under each volume', () => {
    const text = `第一卷 山雨

第一章 初入

正文。

第二章 风起

正文。

第二卷 风停

第一章 归途

正文。`;

    const result = splitRawChapters(text);
    const volumes = result.chapters.filter((chapter) => chapter.kind === 'volume');
    expect(volumes.map((chapter) => chapter.rawTitle)).toEqual(['第一卷 山雨', '第二卷 风停']);
    expect(result.chapters.map((chapter) => chapter.parts?.kind)).toEqual([
      'volume',
      'chapter',
      'chapter',
      'volume',
      'chapter',
    ]);
  });

  it('recognizes 卷一 as a volume heading', () => {
    const text = `卷一 山雨

第一章 初入

正文。`;

    const result = splitRawChapters(text);
    expect(result.chapters[0].kind).toBe('volume');
    expect(result.chapters[0].rawTitle).toBe('卷一 山雨');
  });

  it('promotes 篇 to volume when chapter numbers restart', () => {
    const text = `第一篇 风起

第一章 初入

正文。

第二章 相争

正文。

第二篇 云涌

第一章 再入

正文。`;

    const result = splitRawChapters(text);
    expect(result.chapters.map((chapter) => chapter.kind)).toEqual([
      'volume',
      'chapter',
      'chapter',
      'volume',
      'chapter',
    ]);
  });

  it('keeps 篇 as a chapter when numbering never restarts', () => {
    const text = `第一篇 风起

第一章 初入

正文。

第二章 相争

正文。

第二篇 云涌

第三章 再入

正文。`;

    const result = splitRawChapters(text);
    expect(result.chapters.map((chapter) => chapter.kind)).toEqual([
      'chapter',
      'chapter',
      'chapter',
      'chapter',
      'chapter',
    ]);
  });

  it('does not promote a single 篇 heading', () => {
    const text = `第一篇 风起

第一章 初入

正文。

第二篇 云涌

第一章 再入

正文。`;
    // 两个篇标题才满足条件；这里改成只有一个「篇」，其余是章。
    const single = splitRawChapters(text.replace('第二篇 云涌', '第三章 云涌'));
    expect(single.chapters.every((chapter) => chapter.kind !== 'volume')).toBe(true);
  });
});
