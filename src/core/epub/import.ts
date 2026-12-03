import { computeBookStats } from '../pipeline';
import { cleanParagraphs } from '../paragraphs';
import { analyzeNumbering } from '../numbering';
import { cleanTitleText, formatTitle, normalizeFullWidthDigits, parseHeading } from '../titles';
import type {
  Chapter,
  EpubSource,
  ImageRemoval,
  Options,
  ParseWarning,
  ParsedBook,
} from '../types';

/**
 * Convert the raw EPUB structure into the same Chapter model used by TXT files.
 * This is where the shared title, paragraph and image-cleanup options apply.
 *
 * This version rebuilds a text-first EPUB: inline illustrations are counted and
 * cleaned, while the extracted cover is preserved separately via EpubMeta.
 */
export function buildBookFromEpub(source: EpubSource, options: Options): ParsedBook {
  const chapters: Chapter[] = [];
  const imageRemovals: ImageRemoval[] = [];
  const warnings: ParseWarning[] = [...source.warnings];

  // 与 TXT 路径一致：无编号标题以上一章的编号为锚点补号，不跑全书自增计数器。
  let lastNumber: number | null = null;
  let currentVolumeId: number | null = null;

  for (const raw of source.chapters) {
    const cleanTitle = cleanTitleText(raw.title, options.title.cleanNoise) || raw.title;
    const parts = parseHeading(normalizeFullWidthDigits(cleanTitle));

    const countable = raw.kind !== 'volume' && raw.kind !== 'special';
    const declared = parts && !parts.special && parts.kind !== 'volume' ? parts.numberValue : null;

    if (raw.kind === 'volume') lastNumber = null;

    let assignedNumber: number | undefined;
    const needsNumber = options.title.autofillNumber && countable && declared === null;
    if (needsNumber) assignedNumber = (lastNumber ?? 0) + 1;

    const title = formatTitle(cleanTitle, parts, options.title, assignedNumber);
    const paragraphs = cleanParagraphs(raw.paragraphs, {
      dropHiddenBlankLines: options.filterBlankLines,
    });
    // 卷也保留自己的卷号（`上卷 / 下卷` 这类相对卷为 null），供卷号体检使用。
    const number: number | null =
      raw.kind === 'volume' ? declared : countable ? (declared ?? assignedNumber ?? null) : null;
    if (number !== null && raw.kind !== 'volume') lastNumber = number;

    const chapter: Chapter = {
      id: raw.id,
      index: chapters.length,
      rawTitle: raw.title,
      kind: raw.kind,
      title,
      paragraphs,
      imagesRemoved: options.removeImages ? raw.imageCount : 0,
      illustrations: options.removeImages ? [] : raw.illustrations,
      number,
      numberUnit: parts?.unit || (raw.kind === 'volume' ? '卷' : '章'),
      volumeId: raw.kind === 'volume' ? null : currentVolumeId,
    };
    chapters.push(chapter);
    if (raw.kind === 'volume') currentVolumeId = raw.id;

    if (options.removeImages && raw.imageCount > 0) {
      imageRemovals.push({
        chapterId: raw.id,
        chapterTitle: title.full || raw.title,
        kind: 'epub-inline-image',
        snippet: `${raw.imageCount} 张内联插图已连同图片文件清除`,
      });
    }
  }

  const numbering = analyzeNumbering(chapters, options.title.numberingScope);
  if (numbering.anomalies.length > 0) {
    const scopeLabel = numbering.scope === 'volume' ? '每卷重置' : '全书连续';
    warnings.push({
      code: 'numbering',
      message: `检测到 ${numbering.anomalies.length} 处章号异常（按${scopeLabel}计数）。可在“章号审校”里查看并一键修正，不会改动源文件。`,
    });
  }

  const stats = computeBookStats(chapters);
  if (stats.characters === 0) {
    warnings.push({
      code: 'empty-book',
      message: 'EPUB 中没有可导出的正文内容。',
    });
  }

  return {
    chapters,
    stats,
    warnings,
    imageRemovals,
    fonts: options.removeFonts ? [] : (source.fonts ?? []),
    numbering,
  };
}
