import type { PageContext, TocItem } from '../../shared/types';

function hashId(input: string): string {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash << 5) - hash + input.charCodeAt(i);
    hash |= 0;
  }
  return `web_${Math.abs(hash).toString(36)}`;
}

export function extractGenericContext(
  doc: Document = document,
  url: string = location.href,
): PageContext {
  let hostname = '网页文档';
  let pathKey = url;
  try {
    const parsed = new URL(url);
    hostname = parsed.hostname.replace(/^www\./, '');
    pathKey = `${parsed.hostname}${parsed.pathname}`;
  } catch {
    // ignore invalid URLs
  }

  const h1 = doc.querySelector('article h1, main h1, h1')?.textContent?.replace(/\s+/g, ' ').trim();
  const pageTitle = doc.title?.replace(/\s+[|\-—·]\s+.*$/, '').trim();
  const bookTitle = pageTitle || h1 || hostname;
  const chapterTitle = h1 || pageTitle || '当前技术文档章节';

  const headingNodes = Array.from(
    doc.querySelectorAll('article h1, article h2, article h3, main h1, main h2, main h3, h2, h3'),
  ).slice(0, 30);

  const toc: TocItem[] = headingNodes
    .map((node, idx) => {
      const title = node.textContent?.replace(/\s+/g, ' ').trim() || '';
      const tag = node.tagName.toLowerCase();
      const level = tag === 'h1' ? 1 : tag === 'h2' ? 2 : 3;
      return {
        id: `sec_${idx}_${hashId(title)}`,
        title,
        level,
        active: idx === 0,
      };
    })
    .filter((item) => Boolean(item.title));

  const mainEl = doc.querySelector('article, main, [role="main"], .markdown-body, body');
  const chapterExcerpt = (mainEl?.textContent || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 6000);

  const selectedText = doc.getSelection()?.toString().replace(/\s+/g, ' ').trim() || '';

  const highlights = Array.from(
    new Set(
      Array.from(doc.querySelectorAll('mark, .highlight-note'))
        .map((n) => n.textContent?.replace(/\s+/g, ' ').trim() || '')
        .filter((t) => t.length >= 4),
    ),
  ).slice(0, 15);

  return {
    source: 'generic',
    url,
    bookId: hashId(pathKey),
    bookTitle,
    chapterId: hashId(`${pathKey}::${chapterTitle}`),
    chapterTitle,
    toc,
    chapterExcerpt,
    selectedText,
    highlights,
    capturedAt: Date.now(),
  };
}
