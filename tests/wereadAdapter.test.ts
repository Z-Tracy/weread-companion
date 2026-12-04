import { describe, expect, it } from 'vitest';
import { extractWeReadContext, isWeReadUrl } from '../src/content/adapters/weread';

describe('WeRead DOM & Canvas Context Adapter', () => {
  it('recognizes weread.qq.com URLs accurately', () => {
    expect(isWeReadUrl('https://weread.qq.com/web/reader/abc12345')).toBe(true);
    expect(isWeReadUrl('https://developer.mozilla.org/en-US/')).toBe(false);
  });

  it('extracts book title, TOC, active chapter, content, and underlines from WeRead DOM', () => {
    const doc = document.implementation.createHTMLDocument('第3章 存储引擎 - 数据库内幕 - 微信读书');
    doc.body.innerHTML = `
      <div class="readerTopBar_title_link">数据库内幕</div>
      <div class="readerTopBar_title_chapter">第3章 B-Tree 与 LSM-Tree</div>
      <ul class="readerCatalog_list">
        <li class="readerCatalog_list_item readerCatalog_list_item_level_1">
          <span class="readerCatalog_list_item_title_text">第1章 导论</span>
        </li>
        <li class="readerCatalog_list_item readerCatalog_list_item_level_1 readerCatalog_list_item_selected">
          <span class="readerCatalog_list_item_title_text">第3章 B-Tree 与 LSM-Tree</span>
        </li>
      </ul>
      <div class="renderTargetContent">
        <p>LSM-Tree 通过顺序追加写 MemTable 与 WAL 将随机写转化为顺序写。</p>
        <span class="wr_underline">读写放大权衡是存储引擎设计的核心轴线。</span>
      </div>
    `;

    const ctx = extractWeReadContext(doc, 'https://weread.qq.com/web/reader/dbinternals99');
    expect(ctx.source).toBe('weread');
    expect(ctx.bookId).toBe('weread_dbinternals99');
    expect(ctx.bookTitle).toBe('数据库内幕');
    expect(ctx.chapterTitle).toBe('第3章 B-Tree 与 LSM-Tree');
    expect(ctx.toc).toHaveLength(2);
    expect(ctx.toc[1].active).toBe(true);
    expect(ctx.chapterExcerpt).toContain('LSM-Tree');
    expect(ctx.highlights).toContain('读写放大权衡是存储引擎设计的核心轴线。');
  });

  it('provides Canvas fallback guidance when WeRead renders pages via <canvas> only', () => {
    const doc = document.implementation.createHTMLDocument('深入理解计算机系统 - 微信读书');
    doc.body.innerHTML = `
      <div class="readerTopBar_title_link">深入理解计算机系统</div>
      <div class="readerTopBar_title_chapter">第6章 存储器层次结构</div>
      <div class="wr_canvasContainer"><canvas width="800" height="1000"></canvas></div>
    `;

    const ctx = extractWeReadContext(doc, 'https://weread.qq.com/web/reader/csapp01');
    expect(ctx.bookTitle).toBe('深入理解计算机系统');
    expect(ctx.chapterExcerpt).toContain('Canvas 渲染模式');
  });
});
