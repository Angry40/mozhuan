import { buildParagraphs } from './paragraphs';
import { splitRawChapters } from './chapters';
import { stripImages } from './images';
import { analyzeNumbering } from './numbering';
import { cleanTitleText, formatTitle, normalizeFullWidthDigits, parseHeading } from './titles';
import type {
  BookStats,
  Chapter,
  HeadingParts,
  ImageRemoval,
  Options,
  ParseWarning,
  ParsedBook,
} from './types';

export function computeBookStats(chapters: Chapter[]): BookStats {
  let characters = 0;
  let paragraphs = 0;
  let imagesRemoved = 0;
  let volumes = 0;
  for (const chapter of chapters) {
    if (chapter.kind === 'volume') {
      volumes += 1;
      continue;
    }
    paragraphs += chapter.paragraphs.length;
    imagesRemoved += chapter.imagesRemoved;
    characters += chapter.paragraphs.join('').replace(/\s/g, '').length;
  }
  return {
    chapters: chapters.filter((chapter) => chapter.kind !== 'volume').length,
    volumes,
    characters,
    paragraphs,
    imagesRemoved,
    readingMinutes: characters > 0 ? Math.max(1, Math.ceil(characters / 400)) : 0,
  };
}

/**
 * 章节标题结构。
 *
 * 标题识别阶段已经把**原始标题**解析好（含 `第X篇` 被提升为卷这类结构调整），
 * 那部分的结构不能在后面重算，否则提升结果会被丢掉。但推广语清洗会改变副标题
 * （`第四章 灯下故人（求月票）` → `第四章 灯下故人`），所以用清洗后的标题再解析
 * 一次以拿到干净的 subtitle，解析不出结构时才退回解析期结果。
 */
function resolveParts(rawTitle: string, cleanRaw: string, cached: HeadingParts | null): HeadingParts | null {
  const reparsed = parseHeading(normalizeFullWidthDigits(cleanRaw));
  if (cached) {
    if (cached.kind === 'volume') {
      // 结构被提升过：保留 kind 与 form，只取清洗后的副标题。
      if (reparsed && reparsed.form === cached.form) {
        return {
          ...cached,
          subtitle: reparsed.subtitle,
          body: reparsed.body,
          marker: reparsed.marker,
        };
      }
      return cached;
    }
    if (reparsed) return reparsed;
    return cached;
  }
  return reparsed ?? parseHeading(normalizeFullWidthDigits(rawTitle));
}

/** 章号单位：卷 / 章 / 回 …；无编号时给「章」。 */
function unitOf(parts: HeadingParts | null): string {
  if (!parts) return '章';
  return parts.unit || (parts.kind === 'volume' ? '卷' : '章');
}

export function buildBook(text: string, options: Options): ParsedBook {
  const {
    chapters: rawChapters,
    hasHeadings,
    bareHeadings,
  } = splitRawChapters(text, options.fallbackSplit, options.title.autofillNumber);

  const chapters: Chapter[] = [];
  const imageRemovals: ImageRemoval[] = [];
  const warnings: ParseWarning[] = [];

  // 邻接锚定的自动补号：没有编号的标题取「上一个可计数章号 + 1」，
  // 每卷重置时回到 1。旧实现用一个全书自增计数器，与原文里的章号会撞车。
  let lastNumber: number | null = null;
  // 当前所在的卷：卷标题自身为 null，其后的章节都挂在最近这一卷下。
  let currentVolumeId: number | null = null;

  for (const raw of rawChapters) {
    const titleStrip = stripImages(raw.rawTitle, options.removeImages);
    let cleanRaw = cleanTitleText(titleStrip.text, options.title.cleanNoise);
    if (!cleanRaw) cleanRaw = raw.rawTitle.trim();

    const parts = resolveParts(raw.rawTitle, cleanRaw, raw.parts);
    const unit = unitOf(parts);
    const countable = raw.kind === 'chapter' || raw.kind === 'fallback';
    const declared = parts && !parts.special ? parts.numberValue : null;

    if (raw.kind === 'volume') lastNumber = null;

    let assignedNumber: number | undefined;
    const needsNumber = options.title.autofillNumber && countable && declared === null;
    if (needsNumber) {
      assignedNumber = (lastNumber ?? 0) + 1;
    }

    const title = formatTitle(cleanRaw, parts, options.title, assignedNumber);
    const bodyStrip = stripImages(raw.lines.join('\n'), options.removeImages);
    const paragraphs = buildParagraphs(bodyStrip.text, {
      dropHiddenBlankLines: options.filterBlankLines,
    });
    const imagesRemoved = titleStrip.count + bodyStrip.count;

    // 卷也保留自己的卷号（`上卷 / 下卷` 这类相对卷为 null），供卷号体检使用。
    const number: number | null =
      raw.kind === 'volume' ? declared : countable ? (declared ?? assignedNumber ?? null) : null;
    if (number !== null && raw.kind !== 'volume') lastNumber = number;

    const chapter: Chapter = {
      id: raw.id,
      index: chapters.length,
      rawTitle: raw.rawTitle,
      kind: raw.kind,
      title,
      paragraphs,
      imagesRemoved,
      // A plain TXT carries no image payload: switching image cleanup off
      // simply keeps the original markers as text.
      illustrations: [],
      number,
      numberUnit: unit,
      volumeId: raw.kind === 'volume' ? null : currentVolumeId,
    };
    chapters.push(chapter);

    // 卷标题自身开启新卷，其后的章节挂到它下面。
    if (raw.kind === 'volume') {
      currentVolumeId = raw.id;
      chapter.volumeId = null;
    }

    const chapterLabel = title.full || cleanRaw || `第${chapters.length}章`;
    for (const snippet of [...titleStrip.snippets, ...bodyStrip.snippets]) {
      imageRemovals.push({
        chapterId: raw.id,
        chapterTitle: chapterLabel,
        kind: snippet.kind,
        snippet: snippet.snippet,
      });
    }
  }

  if (bareHeadings && chapters.length > 0) {
    const bareCount = chapters.filter((chapter) => chapter.kind === 'chapter').length;
    warnings.push({
      code: 'bare-headings',
      message: `没有找到“第X章”等标准标题，已将 ${bareCount} 个无编号短标题识别为章节并自动补号。如识别有误，可关闭“自动补全缺失章号”。`,
    });
  } else if (!hasHeadings && chapters.length > 0) {
    warnings.push({
      code: 'no-headings',
      message:
        options.fallbackSplit === 'chunk'
          ? '未识别到章节标题，已按约 3000 字在段落边界自动分节。'
          : '未识别到章节标题，已将全文作为一章。可在下方改用“按长度自动分节”。',
    });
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
      message: '没有可导出的正文内容，请检查文件或用其他编码重新读取。',
    });
  }

  return {
    chapters,
    imageRemovals,
    warnings,
    stats,
    fonts: [],
    numbering,
  };
}
