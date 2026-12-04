import { describe, expect, it } from 'vitest';
import { generateBookMarkdown } from '../src/shared/markdownExport';

describe('Obsidian Markdown Exporter', () => {
  it('exports structured YAML frontmatter, GPS, 3-layer rescue, Feynman Q&A, and cards', () => {
    const md = generateBookMarkdown({
      bookId: 'wr_ddia',
      bookTitle: '数据密集型应用系统设计',
      author: 'Martin Kleppmann',
      exportedAt: new Date('2026-12-03T00:00:00Z'),
      gpsList: [
        {
          id: 'g1',
          bookId: 'wr_ddia',
          chapterId: 'ch9',
          chapterTitle: '第9章 一致性与共识',
          coreQuestion: '如何在不可靠网络上达成多节点一致？',
          bookPosition: '分布式部分收官核心章节',
          prerequisites: [
            {
              concept: '状态机复制',
              whyNeeded: '理解 Raft 日志基础',
              quickRefresh: '相同初始状态+相同输入序列=相同最终状态',
            },
          ],
          pitfalls: ['混淆线性一致性与可串行化'],
          readingStrategy: '先看保证边界再看协议步骤',
          keyTakeawaysPreview: ['掌握 Fencing Token'],
          createdAt: 1,
        },
      ],
      rescues: [
        {
          id: 'r1',
          bookId: 'wr_ddia',
          bookTitle: '数据密集型应用系统设计',
          chapterId: 'ch9',
          chapterTitle: '第9章 一致性与共识',
          excerpt: 'Fencing Token 单调递增校验',
          breakdown: {
            intuitionAnalogy: '类似登机牌座位改签版本号',
            hiddenPrerequisite: '客户端可能发生秒级 GC 停顿',
            rigorousBreakdown: '存储层拒绝小于 maxSeenToken 的写请求：$t < t_{max}$',
            socraticCheckQuestion: '如果存储层不校验令牌会发生什么？',
            keyTerms: ['Fencing Token', 'GC Pause'],
          },
          messages: [],
          createdAt: 2,
        },
      ],
      challenges: [
        {
          id: 'c1',
          bookId: 'wr_ddia',
          bookTitle: '数据密集型应用系统设计',
          chapterId: 'ch9',
          chapterTitle: '第9章 一致性与共识',
          promptType: 'feynman_explain',
          question: '为什么单靠租约过期时间不够？',
          hint: '考虑进程暂停',
          targetConcepts: ['Fencing Token'],
          userAnswer: '因为客户端检查完时间后可能立刻 GC 暂停',
          evaluation: {
            score: 90,
            suggestedRating: 'easy',
            accuratePoints: ['点出了检查与执行之间的暂停窗口'],
            blindSpots: [],
            refinedModelAnswer: '必须由资源服务端进行令牌单调性校验。',
            encouragement: '非常精准！',
          },
          createdAt: 3,
        },
      ],
      cards: [
        {
          id: 'k1',
          bookId: 'wr_ddia',
          bookTitle: '数据密集型应用系统设计',
          chapterId: 'ch9',
          chapterTitle: '第9章 一致性与共识',
          sourceType: 'rescue',
          conceptTitle: 'Fencing Token 防脑裂',
          structuredNote: '服务端校验单调令牌号',
          recallPrompt: '如何防止暂停恢复后的旧主节点覆盖新数据？',
          referenceAnswer: '使用单调递增 Fencing Token',
          tags: ['共识', '分布式锁'],
          easeFactor: 2.5,
          intervalDays: 1,
          repetitions: 1,
          nextReviewAt: 100,
          createdAt: 4,
        },
      ],
    });

    expect(md).toContain('title: "数据密集型应用系统设计"');
    expect(md).toContain('## 第9章 一致性与共识');
    expect(md).toContain('### 1. 章节 GPS 脉络导读');
    expect(md).toContain('$t < t_{max}$');
    expect(md).toContain('> [!tip] 概念卡：Fencing Token 防脑裂');
  });
});
