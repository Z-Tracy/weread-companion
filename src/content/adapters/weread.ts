import type { PageContext, TocItem } from '../../shared/types';

function slugifyId(input: string): string {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash << 5) - hash + input.charCodeAt(i);
    hash |= 0;
  }
  return `wr_${Math.abs(hash).toString(36)}`;
}

function queryFirstText(doc: Document, selectors: string[]): string {
  for (const sel of selectors) {
    const el = doc.querySelector(sel);
    const txt = el?.textContent?.replace(/\s+/g, ' ').trim();
    if (txt) return txt;
  }
  return '';
}

export function isWeReadUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.hostname === 'weread.qq.com' || parsed.hostname.endsWith('.weread.qq.com');
  } catch {
    return false;
  }
}

export function extractWeReadContext(doc: Document = document, url: string = location.href): PageContext {
  // 1. Extract book title
  let bookTitle = queryFirstText(doc, [
    '.readerTopBar_title_link',
    '.wr_readerTopBar_title_link',
    '.readerCatalog_bookInfo_title_txt',
    '.bookInfo_right_header_title',
  ]);

  let chapterTitleFromDocTitle = '';
  if (!bookTitle && doc.title) {
    const cleanTitle = doc.title.replace(/\s*-\s*微信读书.*$/i, '').trim();
    const parts = cleanTitle.split(/\s*-\s*/);
    if (parts.length >= 2) {
      chapterTitleFromDocTitle = parts[0].trim();
      bookTitle = parts.slice(1).join(' - ').trim();
    } else if (cleanTitle) {
      bookTitle = cleanTitle;
    }
  }
  if (!bookTitle) {
    bookTitle = '微信读书当前书籍';
  }

  // Extract stable bookId from URL (/web/reader/<hash>) or title
  const readerMatch = url.match(/\/web\/reader\/([a-zA-Z0-9]+)/);
  const bookId = readerMatch ? `weread_${readerMatch[1]}` : slugifyId(bookTitle);

  // 2. Extract author if visible
  const author = queryFirstText(doc, [
    '.readerCatalog_bookInfo_author',
    '.bookInfo_author',
  ]);

  // 3. Extract TOC items
  const tocNodes = Array.from(
    doc.querySelectorAll('.readerCatalog_list_item, .chapterItem'),
  );
  const toc: TocItem[] = tocNodes
    .map((node, idx) => {
      const titleEl =
        node.querySelector('.readerCatalog_list_item_title_text, .chapterItem_text') ?? node;
      const title = titleEl.textContent?.replace(/\s+/g, ' ').trim() || '';
      const cls = node.className || '';
      const levelMatch = cls.match(/level_(\d+)/i);
      const level = levelMatch ? Number(levelMatch[1]) : 1;
      const active =
        cls.includes('selected') ||
        cls.includes('current') ||
        node.getAttribute('aria-current') === 'true';
      return {
        id: `ch_${idx}_${slugifyId(title)}`,
        title,
        level,
        active,
      };
    })
    .filter((item) => Boolean(item.title));

  // 4. Extract current chapter title
  const activeToc = toc.find((t) => t.active);
  const chapterTitle =
    queryFirstText(doc, [
      '.readerTopBar_title_chapter',
      '.wr_readerTopBar_title_chapter',
      '.readerCatalog_list_item_selected .readerCatalog_list_item_title_text',
      '.chapterItem_current .chapterItem_text',
    ]) ||
    activeToc?.title ||
    chapterTitleFromDocTitle ||
    queryFirstText(doc, ['.renderTargetContent h1', '.renderTargetContent h2', '.app_content h1']) ||
    '当前阅读章节';

  const chapterId = activeToc?.id || slugifyId(`${bookId}::${chapterTitle}`);

  // 5. Extract readable chapter text or detect Canvas mode
  const contentContainers = [
    '.renderTargetContent',
    '.readerChapterContent',
    '.app_content',
    '.wr_reader_content',
  ];
  let chapterExcerpt = '';
  for (const sel of contentContainers) {
    const el = doc.querySelector(sel);
    if (el) {
      const text = el.textContent?.replace(/\s+/g, ' ').trim() || '';
      if (text.length > chapterExcerpt.length) {
        chapterExcerpt = text;
      }
    }
  }

  const hasCanvas = doc.querySelectorAll('canvas').length > 0;
  if (!chapterExcerpt && hasCanvas) {
    chapterExcerpt = `【检测到微信读书 Canvas 渲染模式】《${bookTitle}》当前章节「${chapterTitle}」采用画布防复制排版。对于具体段落、数学公式或架构图，请直接使用侧边栏「框选截图拆解」一键识别解读。`;
  }

  // 6. Selected text & existing highlights
  const selectedText = doc.getSelection()?.toString().replace(/\s+/g, ' ').trim() || '';

  const highlightNodes = Array.from(
    doc.querySelectorAll('.wr_underline, .wr_underline_mark, .wr_myNote_text, mark'),
  );
  const highlights = Array.from(
    new Set(
      highlightNodes
        .map((n) => n.textContent?.replace(/\s+/g, ' ').trim() || '')
        .filter((t) => t.length >= 4),
    ),
  ).slice(0, 20);

  return {
    source: 'weread',
    url,
    bookId,
    bookTitle,
    author: author || undefined,
    chapterId,
    chapterTitle,
    toc,
    chapterExcerpt: chapterExcerpt.slice(0, 6000),
    selectedText,
    highlights,
    capturedAt: Date.now(),
  };
}
