export interface ParsedWeReadShare {
  cleanExcerpt: string;
  detectedBookTitle?: string;
  detectedChapterTitle?: string;
}

export function createStableBookId(bookTitle: string): string {
  const normalized = bookTitle.trim().toLowerCase();
  let hash = 0;
  for (let i = 0; i < normalized.length; i++) {
    hash = (hash << 5) - hash + normalized.charCodeAt(i);
    hash |= 0;
  }
  return `book_${Math.abs(hash).toString(36)}`;
}

function stripSurroundingQuotes(text: string): string {
  const trimmed = text.trim();
  if (
    (trimmed.startsWith('「') && trimmed.endsWith('」')) ||
    (trimmed.startsWith('“') && trimmed.endsWith('”'))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/**
 * Parses text copied or shared from the WeRead iOS/Android native app.
 */
export function parseWeReadCopiedText(raw: string): ParsedWeReadShare {
  const normalized = raw.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return { cleanExcerpt: '' };
  }

  // Pattern A: WeRead trailing attribution e.g. "「...」\n—— 摘自《书名》" or "-- 来自微信读书《书名》"
  const tailMatch = normalized.match(
    /(?:^|\n)\s*(?:——|--|—)\s*(?:摘自|来自)?\s*(?:微信读书\s*)?《([^《》\n]+)》(?:\s*[·•\-]\s*([^\n]+))?\s*$/,
  );
  if (tailMatch) {
    const body = normalized.slice(0, tailMatch.index).trim();
    return {
      cleanExcerpt: stripSurroundingQuotes(body) || normalized,
      detectedBookTitle: tailMatch[1].trim(),
      detectedChapterTitle: tailMatch[2]?.trim() || undefined,
    };
  }

  // Pattern B: Multi-line WeRead exported note format:
  // 《书名》
  // ...
  // ◆ 章节名
  // >> 正文
  const lines = normalized
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length >= 2) {
    const firstBookMatch = lines[0].match(/^《([^《》]+)》(?:\s+(.+))?$/);
    if (firstBookMatch) {
      const detectedBookTitle = firstBookMatch[1].trim();
      let detectedChapterTitle = firstBookMatch[2]?.trim() || undefined;
      const bodyLines: string[] = [];

      for (let i = 1; i < lines.length; i++) {
        const line = lines[i];
        if (/^[◆●▶]\s*/.test(line)) {
          if (!detectedChapterTitle) {
            detectedChapterTitle = line.replace(/^[◆●▶]\s*/, '').trim();
          }
          continue;
        }
        if (line.startsWith('>>')) {
          bodyLines.push(line.replace(/^>>\s*/, '').trim());
          continue;
        }
        // Skip standalone short author / timestamp metadata lines right under title
        if (i === 1 && /^\d+\s*个笔记/.test(line)) {
          continue;
        }
        bodyLines.push(line);
      }

      if (bodyLines.length > 0) {
        return {
          cleanExcerpt: stripSurroundingQuotes(bodyLines.join('\n')),
          detectedBookTitle,
          detectedChapterTitle,
        };
      }
    }
  }

  return {
    cleanExcerpt: stripSurroundingQuotes(normalized),
  };
}
