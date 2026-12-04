import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDbConnectionForTests, storage } from '../src/shared/storage';
import type { KnowledgeCard } from '../src/shared/types';

describe('IndexedDB Persistence Layer', () => {
  beforeEach(() => {
    resetDbConnectionForTests();
  });

  it('stores, queries due cards, and deletes cards cleanly', async () => {
    const now = Date.now();
    const dueCard: KnowledgeCard = {
      id: 'c_due',
      bookId: 'book_1',
      bookTitle: '测试书籍',
      chapterId: 'ch_1',
      chapterTitle: '第一章',
      sourceType: 'manual',
      conceptTitle: 'CAP 定理',
      structuredNote: '网络分区发生时在 C 与 A 之间权衡',
      recallPrompt: 'P 发生时面临什么选择？',
      referenceAnswer: 'CP 或 AP',
      tags: ['分布式'],
      easeFactor: 2.5,
      intervalDays: 0,
      repetitions: 0,
      nextReviewAt: now - 1000,
      createdAt: now,
    };

    const futureCard: KnowledgeCard = {
      ...dueCard,
      id: 'c_future',
      conceptTitle: 'Paxos 协议',
      nextReviewAt: now + 86_400_000,
    };

    await storage.saveCard(dueCard);
    await storage.saveCard(futureCard);

    const all = await storage.listCards('book_1');
    expect(all).toHaveLength(2);

    const due = await storage.listDueCards(now, 'book_1');
    expect(due).toHaveLength(1);
    expect(due[0].id).toBe('c_due');

    await storage.deleteCard('c_due');
    const remaining = await storage.listCards('book_1');
    expect(remaining).toHaveLength(1);
    expect(remaining[0].id).toBe('c_future');
  });
});
