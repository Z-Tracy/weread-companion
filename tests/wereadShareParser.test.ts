import { describe, expect, it } from 'vitest';
import {
  createStableBookId,
  parseWeReadCopiedText,
} from '../src/shared/wereadShareParser';

describe('WeRead Mobile Share & Copy Parser', () => {
  it('parses trailing WeRead attribution with 《BookTitle》 and strips wrapper quotes', () => {
    const raw = `「可串行化是事务的多对象隔离属性，而线性一致性是单对象读写的实时新鲜度保证。」\n—— 摘自《数据密集型应用系统设计》`;
    const parsed = parseWeReadCopiedText(raw);

    expect(parsed.detectedBookTitle).toBe('数据密集型应用系统设计');
    expect(parsed.cleanExcerpt).toBe(
      '可串行化是事务的多对象隔离属性，而线性一致性是单对象读写的实时新鲜度保证。',
    );
  });

  it('parses multi-line WeRead exported note format with chapter marker', () => {
    const raw = `《深入理解计算机系统》\nRandal E. Bryant\n◆ 第 6 章 存储器层次结构\n>> 局部性原理决定了缓存命中率。`;
    const parsed = parseWeReadCopiedText(raw);

    expect(parsed.detectedBookTitle).toBe('深入理解计算机系统');
    expect(parsed.detectedChapterTitle).toBe('第 6 章 存储器层次结构');
    expect(parsed.cleanExcerpt).toContain('局部性原理决定了缓存命中率。');
  });

  it('falls back cleanly on plain copied text and produces stable book IDs', () => {
    const parsed = parseWeReadCopiedText('  Fencing Token 单调递增校验机制  ');
    expect(parsed.detectedBookTitle).toBeUndefined();
    expect(parsed.cleanExcerpt).toBe('Fencing Token 单调递增校验机制');

    const idA = createStableBookId(' 数据密集型应用系统设计 ');
    const idB = createStableBookId('数据密集型应用系统设计');
    expect(idA).toBe(idB);
    expect(idA.startsWith('book_')).toBe(true);
  });
});
