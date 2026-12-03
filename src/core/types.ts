export type SupportedEncoding = 'utf-8' | 'gb18030' | 'big5' | 'utf-16le' | 'utf-16be';

export interface DecodeResult {
  text: string;
  encoding: SupportedEncoding;
  hadBom: boolean;
  replacementCount: number;
}

export type HeadingKind = 'chapter' | 'volume' | 'special' | 'english';

/**
 * 标题的书写形态，决定编号被改写时能否安全重建 marker：
 *  - `di`：`第X章`（含 `Chapter N`），编号在单位之前；
 *  - `unit-first`：`卷一`、`卷三·归途`，单位在编号之前；
 *  - `relative`：`上卷`、`中册`、`下部`，没有可计数的序号。
 */
export type HeadingForm = 'di' | 'unit-first' | 'relative';

/** 原始编号的数字写法，`numbering: 'keep'` 下改写编号时沿用。 */
export type NumberStyle = 'arabic' | 'chinese' | 'roman';

export interface HeadingParts {
  raw: string;
  kind: HeadingKind;
  marker: string;
  unit: string;
  numberText: string;
  numberValue: number | null;
  subtitle: string;
  /**
   * 「第X章」「Chapter N」等编号之后的原文，保留原始分隔符（空格、冒号、顿号）
   * 与结尾标点。`subtitle` 已经清洗过，这里保留原样，供章节识别判断整行到底
   * 是标题还是以「第一章……」开头的叙述句。
   */
  body: string;
  special: boolean;
  form: HeadingForm;
  numberStyle: NumberStyle;
  /** `上卷 / 中册 / 下部` 这类相对卷：只作卷边界，不参与序号重排。 */
  relative?: '上' | '中' | '下';
}

export type RawChapterKind = 'chapter' | 'volume' | 'special' | 'preamble' | 'fallback';

export interface RawChapter {
  id: number;
  rawTitle: string;
  lines: string[];
  kind: RawChapterKind;
  /**
   * 解析期就确定的标题结构，供 pipeline 直接复用。早期在这里解析一次可以避免
   * 后续用清洗过的标题再解析一次，导致识别层与展示层对「这是不是标题」判断
   * 不一致（例如推广语清洗后单位发生变化）。
   */
  parts: HeadingParts | null;
}

export type TitlePreset = 'plain' | 'classic' | 'elegant' | 'modern' | 'inline';
export type NumberFormat = 'keep' | 'arabic' | 'chinese';
export type DividerStyle = 'none' | 'line' | 'ornament';

/**
 * 章号计数作用域。`auto` 会在「全书连续」与「每卷重置」之间比较异常数，
 * 取更少的一种；判定结果见 `NumberingReport.scope`。
 */
export type VolumeScope = 'auto' | 'book' | 'volume';

export interface TitleOptions {
  enabled: boolean;
  preset: TitlePreset;
  numbering: NumberFormat;
  divider: DividerStyle;
  cleanNoise: boolean;
  autofillNumber: boolean;
  numberingScope: VolumeScope;
}

export interface IndentOptions {
  enabled: boolean;
  em: number;
}

export interface ParagraphGapOptions {
  enabled: boolean;
  em: number;
}

export interface Options {
  removeImages: boolean;
  /**
   * 开启时额外清理只含零宽字符、盲文空白、`&nbsp;`、`<br>` 等不可见内容的
   * “假空行”；关闭后仍会丢弃普通空行，只是不再清理隐藏字符行。
   */
  filterBlankLines: boolean;
  /**
   * 字体精简：开启（默认）时不为导出结果嵌入字体，EPUB 源里的嵌入字体在
   * 重建时被移除；关闭时保留 EPUB 原字体整文件随书打包。TXT 无字体，仅影响 EPUB。
   */
  removeFonts: boolean;
  indent: IndentOptions;
  paragraphGap: ParagraphGapOptions;
  title: TitleOptions;
  fallbackSplit: 'single' | 'chunk';
}

export interface FormattedTitle {
  marker: string;
  subtitle: string;
  full: string;
  toc: string;
}

export type IllustrationMimeType = 'image/jpeg' | 'image/png' | 'image/gif' | 'image/svg+xml';

/**
 * A single inline illustration kept from an imported EPUB. `key` is a content
 * hash so the same picture referenced by several chapters is stored once.
 */
export interface Illustration {
  key: string;
  mimeType: IllustrationMimeType;
  bytes: Uint8Array;
  alt: string;
}

export interface ChapterIllustration {
  illustration: Illustration;
  /**
   * Where the picture sits in the chapter body: `-1` means after the heading
   * and before the first paragraph, `N` means after the Nth paragraph.
   */
  afterParagraph: number;
  /**
   * 章节头图：正文之前第一张带 logo 属性的图片，关闭「清除插图」时渲染在
   * 章节标题之前，而不是按锚点放在正文里。
   */
  header?: boolean;
}

export interface Chapter {
  id: number;
  index: number;
  rawTitle: string;
  kind: RawChapterKind;
  title: FormattedTitle;
  paragraphs: string[];
  imagesRemoved: number;
  /** Empty when the image switch removed them or the source had no pictures. */
  illustrations: ChapterIllustration[];
  /** 有效章号：只有可计数章节（章 / 分节兜底）才有，卷与特殊章为 null。 */
  number: number | null;
  /** 章号单位（章 / 回 / 节 …）；特殊章为空串。 */
  numberUnit: string;
  /** 所属分卷的 chapterId；卷自身与首个卷之前的内容为 null。 */
  volumeId: number | null;
}

export interface ChapterOverride {
  title?: string;
  paragraphs?: string[];
  /** 编辑器给出的最终有序插图列表（锚点已按保存时段落数 clamp）。 */
  illustrations?: ChapterIllustration[];
  /** 章号覆盖（绝对目标值）；与 `title` 并存时以它为准改写编号部分。 */
  number?: number;
}

/** 章号异常种类。`unit-mismatch` 只提示，不参与自动修复。 */
export type NumberingAnomalyKind =
  | 'duplicate'
  | 'regress'
  | 'gap'
  | 'missing'
  | 'unit-mismatch'
  | 'volume-duplicate'
  | 'volume-regress';

export interface NumberingAnomaly {
  chapterId: number;
  /** 章节在全书中的展示位置（0 基），用于面板排序与定位。 */
  index: number;
  kind: NumberingAnomalyKind;
  actual: number | null;
  expected: number | null;
  unit: string;
  /** 展示用标题。 */
  label: string;
}

export interface NumberingReport {
  /** 用户请求的作用域（`auto` 表示自动判定）。 */
  requested: VolumeScope;
  /** 实际采用的作用域。 */
  scope: 'book' | 'volume';
  /** 参与计数的章节数。 */
  countable: number;
  /** 分卷数。 */
  volumeCount: number;
  anomalies: NumberingAnomaly[];
  /** chapterId → 「全书重排 / 本卷重排」建议的章号。 */
  suggestions: Record<number, number>;
  /** 带序号的卷 chapterId → 建议卷号（相对卷如 `上卷` 不在其中）。 */
  volumeSuggestions: Record<number, number>;
}

export interface ImageRemoval {
  chapterId: number;
  chapterTitle: string;
  kind: string;
  snippet: string;
}

export interface BookStats {
  chapters: number;
  volumes: number;
  characters: number;
  paragraphs: number;
  imagesRemoved: number;
  readingMinutes: number;
}

/** EPUB 可嵌入的字体格式（EPUB 3 核心媒体类型 + 常用回退格式）。 */
export type FontMimeType = 'font/woff2' | 'font/woff' | 'font/ttf' | 'font/otf';

export interface EpubFont {
  /** 内容哈希，同一字体被多章节引用时只存一份。 */
  key: string;
  fileName: string;
  mimeType: FontMimeType;
  bytes: Uint8Array;
}

export interface ParseWarning {
  code:
    | 'no-headings'
    | 'bare-headings'
    | 'empty-book'
    | 'empty-chapter'
    | 'encoding-fallback'
    | 'large-file'
    | 'numbering'
    | 'epub-import';
  message: string;
}

export interface ParsedBook {
  chapters: Chapter[];
  stats: BookStats;
  warnings: ParseWarning[];
  imageRemovals: ImageRemoval[];
  /** EPUB 源里提取的嵌入字体；TXT 恒为空数组。按「字体精简」开关取舍。 */
  fonts: EpubFont[];
  /** 章号体检结果：作用域判定、异常清单与建议编号。 */
  numbering: NumberingReport;
}

export type BookLanguage = 'zh-CN' | 'zh-TW' | 'en';

export type CoverMimeType = 'image/jpeg' | 'image/png' | 'image/gif';

export interface CoverImage {
  bytes: Uint8Array;
  mimeType: CoverMimeType;
  fileName: string;
}

export interface EpubMeta {
  title: string;
  author: string;
  language: BookLanguage;
  cover?: CoverImage;
  identifier?: string;
  modified?: string;
}

export type EpubSourceMode = 'txt' | 'epub';

export interface EpubManifestItem {
  id: string;
  href: string;
  mediaType?: string;
  properties?: string;
}

export interface EpubMetadata {
  title: string;
  author: string;
  language: BookLanguage;
  identifier: string;
  modified: string;
}

export interface EpubNavigation {
  id: string;
  title: string;
  href: string;
  /** 目录层级，0 为顶层。用于识别「父级是卷」的嵌套目录。 */
  depth: number;
  /** 该目录项是否有子项；有子项的父级通常就是卷。 */
  hasChildren: boolean;
}

export type EpubChapterKind = 'chapter' | 'volume' | 'special';

export interface EpubChapter {
  id: number;
  href: string;
  title: string;
  paragraphs: string[];
  kind: EpubChapterKind;
  imageCount: number;
  /** Pictures already decoded from the archive, in reading order. */
  illustrations: ChapterIllustration[];
}

export interface EpubSource {
  mode: 'epub';
  fileName: string;
  buffer: ArrayBuffer;
  metadata: EpubMetadata;
  chapters: EpubChapter[];
  manifest: EpubManifestItem[];
  navigation: EpubNavigation[];
  navigationSource: 'nav' | 'ncx' | 'spine';
  cover: CoverImage | null;
  warnings: ParseWarning[];
  totalChapters: number;
  totalCharacters: number;
  totalParagraphs: number;
  /** 嵌入字体（按内容哈希去重），供「字体精简」开关取舍。 */
  fonts: EpubFont[];
}

export const DEFAULT_OPTIONS: Options = {
  removeImages: true,
  filterBlankLines: true,
  removeFonts: true,
  indent: { enabled: true, em: 2 },
  paragraphGap: { enabled: false, em: 0.6 },
  title: {
    enabled: true,
    preset: 'elegant',
    numbering: 'keep',
    divider: 'line',
    cleanNoise: true,
    autofillNumber: true,
    numberingScope: 'auto',
  },
  fallbackSplit: 'single',
};

export const TITLE_PRESETS: { id: TitlePreset; name: string; hint: string }[] = [
  { id: 'plain', name: '纯净', hint: '单行居中，无装饰' },
  { id: 'classic', name: '经典', hint: '章号在上，细线收尾' },
  { id: 'elegant', name: '雅致', hint: '衬线大字，花饰留白' },
  { id: 'modern', name: '现代', hint: '左对齐，朱砂竖条' },
  { id: 'inline', name: '题签', hint: '章号与标题同一行' },
];
