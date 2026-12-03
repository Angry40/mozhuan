import { describe, expect, it } from 'vitest';
import {
  chineseToNumber,
  cleanTitleText,
  formatTitle,
  numberToChinese,
  parseHeading,
} from '../../src/core/titles';
import { type TitleOptions } from '../../src/core/types';

function optionsWith(overrides: Partial<TitleOptions> = {}): TitleOptions {
  return {
    enabled: true,
    preset: 'elegant',
    numbering: 'keep',
    divider: 'line',
    cleanNoise: true,
    autofillNumber: true,
    numberingScope: 'auto',
    ...overrides,
  };
}

describe('Chinese numerals', () => {
  it.each([
    ['零', 0],
    ['一', 1],
    ['十', 10],
    ['十一', 11],
    ['二十', 20],
    ['一百零一', 101],
    ['一千零一', 1001],
    ['一万零一', 10001],
    ['十万', 100000],
    ['两百', 200],
  ])('parses %s', (input, expected) => {
    expect(chineseToNumber(input)).toBe(expected);
  });

  it('rejects non-numeral text', () => {
    expect(chineseToNumber('初入江湖')).toBeNull();
  });

  it.each([
    [1, '一'],
    [10, '十'],
    [12, '十二'],
    [20, '二十'],
    [101, '一百零一'],
    [1001, '一千零一'],
    [1010, '一千零一十'],
    [10001, '一万零一'],
    [100000, '十万'],
  ])('formats %i as %s', (input, expected) => {
    expect(numberToChinese(input)).toBe(expected);
  });
});

describe('parseHeading', () => {
  it('parses a number and subtitle', () => {
    const parts = parseHeading('第一章 初入江湖');
    expect(parts).toMatchObject({
      kind: 'chapter',
      numberText: '一',
      numberValue: 1,
      unit: '章',
      subtitle: '初入江湖',
      marker: '第一章',
    });
  });

  it('normalizes full-width digits', () => {
    const parts = parseHeading('第１２章 风起');
    expect(parts?.numberText).toBe('12');
    expect(parts?.numberValue).toBe(12);
    expect(parts?.marker).toBe('第12章');
  });

  it('parses large Chinese numbers', () => {
    expect(parseHeading('第一百零一章 归途')?.numberValue).toBe(101);
  });

  it('detects volumes', () => {
    const parts = parseHeading('第一卷 山雨欲来');
    expect(parts?.kind).toBe('volume');
    expect(parts?.unit).toBe('卷');
  });

  it('detects 册 and 部 as volume-level units', () => {
    expect(parseHeading('第一册 上篇')?.kind).toBe('volume');
    expect(parseHeading('第一册 上篇')?.unit).toBe('册');
    expect(parseHeading('第二部 风起')?.kind).toBe('volume');
    expect(parseHeading('第二部 风起')?.unit).toBe('部');
    // 章/节/回/集/篇/幕 仍是普通章节
    expect(parseHeading('第一章 初入江湖')?.kind).toBe('chapter');
    expect(parseHeading('第一回 登场')?.kind).toBe('chapter');
    expect(parseHeading('第三篇 结局')?.kind).toBe('chapter');
  });

  it('detects special chapters', () => {
    const parts = parseHeading('番外 小传');
    expect(parts).toMatchObject({
      kind: 'special',
      marker: '番外',
      subtitle: '小传',
      special: true,
    });
  });

  it('detects English chapters', () => {
    const parts = parseHeading('Chapter 12: The Rain');
    expect(parts).toMatchObject({
      kind: 'english',
      numberValue: 12,
      marker: 'Chapter 12',
      subtitle: 'The Rain',
    });
  });

  it('does not treat prose as a heading', () => {
    expect(parseHeading('他翻开第一章，又合上了书。')).toBeNull();
  });

  it('strips sentence punctuation that was typed into the title', () => {
    expect(parseHeading('第一章 初入江湖。')?.subtitle).toBe('初入江湖');
    expect(parseHeading('第一章 初入江湖。')?.marker).toBe('第一章');
    expect(parseHeading('第二章 风起！')?.subtitle).toBe('风起');
    expect(parseHeading('番外：小传。')?.subtitle).toBe('小传');
    expect(parseHeading('第一卷 山雨欲来。')?.subtitle).toBe('山雨欲来');
    expect(parseHeading('Chapter 1: The Rain.')?.subtitle).toBe('The Rain');
  });

  it('keeps the raw text after the marker so prose can be told apart', () => {
    // body 保留分隔符与结尾标点，供章节识别判断整行是不是叙述句。
    expect(parseHeading('第一章 初入江湖。')?.body).toBe(' 初入江湖。');
    expect(parseHeading('第一章：风起')?.body).toBe('：风起');
    expect(parseHeading('第一章')?.body).toBe('');
    expect(parseHeading('序章')?.body).toBe('');
    expect(parseHeading('番外：小传。')?.body).toBe('小传。');
  });

  it('still accepts special headings with a subtitle or bracketed suffix', () => {
    expect(parseHeading('序章。')?.marker).toBe('序章');
    expect(parseHeading('序章 开端')?.subtitle).toBe('开端');
    expect(parseHeading('序章（上）')?.marker).toBe('序章');
    expect(parseHeading('番外篇 往事')?.marker).toBe('番外篇');
    expect(parseHeading('作者的话')?.marker).toBe('作者的话');
  });

  it('rejects prose that merely starts with a special label', () => {
    expect(parseHeading('序言内容。')).toBeNull();
    expect(parseHeading('序言里的秘密')).toBeNull();
    expect(parseHeading('作者的话里有话')).toBeNull();
  });
});

describe('cleanTitleText', () => {
  it('removes leading 正文 and promotional suffixes', () => {
    expect(cleanTitleText('正文 第四章 灯下故人（求月票）', true)).toBe('第四章 灯下故人');
  });

  it('keeps suffixes when cleaning is disabled', () => {
    expect(cleanTitleText('第四章 灯下故人（求月票）', false)).toBe('第四章 灯下故人（求月票）');
  });

  it('collapses whitespace and trims separators', () => {
    expect(cleanTitleText('  第一章   风起： ', true)).toBe('第一章 风起');
  });
});

describe('formatTitle', () => {
  it('keeps the original number by default', () => {
    const result = formatTitle('第一章 初入江湖', parseHeading('第一章 初入江湖'), optionsWith());
    expect(result).toEqual({
      marker: '第一章',
      subtitle: '初入江湖',
      full: '第一章 初入江湖',
      toc: '第一章 初入江湖',
    });
  });

  it('converts to Arabic numerals', () => {
    const result = formatTitle(
      '第十二章 风起',
      parseHeading('第十二章 风起'),
      optionsWith({ numbering: 'arabic' }),
    );
    expect(result.marker).toBe('第12章');
    expect(result.full).toBe('第12章 风起');
  });

  it('converts to Chinese numerals', () => {
    const result = formatTitle(
      '第12章 风起',
      parseHeading('第12章 风起'),
      optionsWith({ numbering: 'chinese' }),
    );
    expect(result.marker).toBe('第十二章');
  });

  it('autofills a number for a bare title', () => {
    const result = formatTitle('初入江湖', null, optionsWith(), 3);
    expect(result.marker).toBe('第三章');
    expect(result.full).toBe('第三章 初入江湖');
  });

  it('does not autofill a special chapter', () => {
    const result = formatTitle('番外 小传', parseHeading('番外 小传'), optionsWith(), 3);
    expect(result.marker).toBe('番外');
    expect(result.full).toBe('番外 小传');
  });

  it('returns the raw title when beautification is disabled', () => {
    const result = formatTitle('第一章 初入江湖', parseHeading('第一章 初入江湖'), optionsWith({ enabled: false }));
    expect(result.full).toBe('第一章 初入江湖');
    expect(result.marker).toBe('');
  });
});

describe('parseHeading volume forms', () => {
  it('parses unit-first volume headings', () => {
    expect(parseHeading('卷一 山雨')).toMatchObject({
      kind: 'volume',
      form: 'unit-first',
      unit: '卷',
      marker: '卷一',
      numberValue: 1,
      subtitle: '山雨',
    });
    expect(parseHeading('卷三·归途')?.marker).toBe('卷三');
    expect(parseHeading('卷三·归途')?.subtitle).toBe('归途');
    expect(parseHeading('卷 3 归途')?.numberStyle).toBe('arabic');
  });

  it('parses relative volume headings', () => {
    expect(parseHeading('上部 风云')).toMatchObject({
      kind: 'volume',
      form: 'relative',
      relative: '上',
      numberValue: null,
      unit: '部',
    });
    expect(parseHeading('上卷 山雨')?.marker).toBe('上卷');
    expect(parseHeading('下卷·终局')?.subtitle).toBe('终局');
    expect(parseHeading('中册')?.relative).toBe('中');
  });

  it('strips decorative wrapping', () => {
    expect(parseHeading('【第一卷 山雨】')?.kind).toBe('volume');
    expect(parseHeading('「第二部」')?.marker).toBe('第二部');
    expect(parseHeading('(上卷)')?.marker).toBe('上卷');
  });

  it('rejects prose that starts with a volume unit', () => {
    expect(parseHeading('卷三的内容很精彩，他读了一夜。')).toBeNull();
    expect(parseHeading('上卷的内容')).toBeNull();
    expect(parseHeading('卷入了这场风波')).toBeNull();
  });

  it('parses English volume headings', () => {
    expect(parseHeading('Volume 2: Rain')).toMatchObject({
      kind: 'volume',
      numberValue: 2,
      subtitle: 'Rain',
    });
    expect(parseHeading('Book IV')?.numberValue).toBe(4);
  });
});

describe('formatTitle volume numbering', () => {
  const opts = optionsWith();

  it('keeps the original numeral style when renumbering', () => {
    expect(formatTitle('卷三·归途', parseHeading('卷三·归途'), opts, undefined, 5).marker).toBe(
      '卷五',
    );
    expect(
      formatTitle('卷三·归途', parseHeading('卷三·归途'), optionsWith({ numbering: 'arabic' }), undefined, 5)
        .marker,
    ).toBe('卷5');
  });

  it('preserves the 第X unit when renumbering chapters', () => {
    expect(formatTitle('第三章 风起', parseHeading('第三章 风起'), opts, undefined, 7).marker).toBe(
      '第七章',
    );
  });

  it('renumbers English headings without touching the prefix', () => {
    expect(formatTitle('Chapter 3: X', parseHeading('Chapter 3: X'), opts, undefined, 9).marker).toBe(
      'Chapter 9',
    );
    expect(formatTitle('Volume 2: X', parseHeading('Volume 2: X'), opts, undefined, 9).marker).toBe(
      'Volume 9',
    );
  });

  it('never renumbers a relative volume', () => {
    const result = formatTitle('上卷 山雨', parseHeading('上卷 山雨'), opts, undefined, 9);
    expect(result.marker).toBe('上卷');
    expect(result.toc).toBe('上卷 山雨');
  });
});
