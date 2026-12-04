import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearAllStoresForTests,
  resetDbConnectionForTests,
  storage,
} from '../src/shared/storage';
import {
  GIST_FILENAME,
  parseBackupJson,
  syncWithGitHubGist,
} from '../src/shared/syncService';
import type { BookProfile, KnowledgeCard, RescueSession } from '../src/shared/types';

describe('IndexedDB v2 Bookshelf & Cross-Device Sync Merge', () => {
  beforeEach(async () => {
    resetDbConnectionForTests();
    await clearAllStoresForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('manages books in IndexedDB v2 and strips heavy screenshots on default backup export', async () => {
    const book: BookProfile = {
      bookId: 'book_ddia',
      bookTitle: '数据密集型应用系统设计',
      currentChapterId: 'ch_9',
      currentChapterTitle: '第 9 章 · 一致性与共识',
      lastReadAt: 1000,
    };
    await storage.saveBook(book);

    const rescue: RescueSession = {
      id: 'res_1',
      bookId: 'book_ddia',
      bookTitle: '数据密集型应用系统设计',
      chapterId: 'ch_9',
      chapterTitle: '第 9 章',
      excerpt: 'w + r > n',
      screenshotDataUrl: 'data:image/jpeg;base64,HEAVY_PAYLOAD',
      breakdown: {
        intuitionAnalogy: '类比',
        hiddenPrerequisite: '前提',
        rigorousBreakdown: '精讲',
        socraticCheckQuestion: '反问？',
        keyTerms: ['Quorum'],
      },
      messages: [],
      createdAt: 2000,
    };
    await storage.saveRescue(rescue);

    const books = await storage.listBooks();
    expect(books).toHaveLength(1);
    expect(books[0].bookTitle).toBe('数据密集型应用系统设计');

    const slimBackup = await storage.exportFullBackup();
    expect(slimBackup.version).toBe(2);
    expect(slimBackup.rescues[0].screenshotDataUrl).toBeUndefined();

    const fullBackup = await storage.exportFullBackup({ includeScreenshots: true });
    expect(fullBackup.rescues[0].screenshotDataUrl).toBe('data:image/jpeg;base64,HEAVY_PAYLOAD');
  });

  it('merges remote backup without losing new items and keeps latest SM-2 card review progress', async () => {
    const localCard: KnowledgeCard = {
      id: 'card_quorum',
      bookId: 'book_ddia',
      bookTitle: 'DDIA',
      chapterId: 'ch_9',
      chapterTitle: '第 9 章',
      sourceType: 'rescue',
      conceptTitle: 'Quorum 读写',
      structuredNote: 'w + r > n',
      recallPrompt: '为什么需要 w + r > n？',
      referenceAnswer: '保证交集',
      tags: ['分布式'],
      easeFactor: 2.5,
      intervalDays: 0,
      repetitions: 0,
      nextReviewAt: 1000,
      lastReviewedAt: 1000,
      createdAt: 500,
    };
    await storage.saveCard(localCard);

    const remoteBundle = parseBackupJson(
      JSON.stringify({
        version: 2,
        exportedAt: 9000,
        books: [
          {
            bookId: 'book_csapp',
            bookTitle: '深入理解计算机系统',
            currentChapterId: 'ch_6',
            currentChapterTitle: '第 6 章',
            lastReadAt: 8000,
          },
        ],
        gps: [],
        rescues: [],
        challenges: [],
        cards: [
          {
            ...localCard,
            intervalDays: 4,
            repetitions: 2,
            nextReviewAt: 500_000,
            lastReviewedAt: 8500,
          },
          {
            id: 'card_fencing',
            bookId: 'book_ddia',
            bookTitle: 'DDIA',
            chapterId: 'ch_9',
            chapterTitle: '第 9 章',
            sourceType: 'manual',
            conceptTitle: 'Fencing Token',
            structuredNote: '单调递增令牌',
            recallPrompt: '如何防脑裂？',
            referenceAnswer: '校验令牌号',
            tags: ['共识'],
            easeFactor: 2.5,
            intervalDays: 1,
            repetitions: 1,
            nextReviewAt: 200_000,
            createdAt: 8000,
          },
        ],
      }),
    );

    const summary = await storage.mergeBackup(remoteBundle);
    expect(summary.booksAdded).toBe(1);
    expect(summary.cardsAdded).toBe(1);
    expect(summary.cardsUpdated).toBe(1);

    const mergedCards = await storage.listCards();
    expect(mergedCards).toHaveLength(2);
    const updatedQuorum = mergedCards.find((c) => c.id === 'card_quorum');
    expect(updatedQuorum?.intervalDays).toBe(4);
    expect(updatedQuorum?.repetitions).toBe(2);
  });

  it('creates a new private GitHub Gist on first sync and merges existing Gist on subsequent sync', async () => {
    await storage.saveBook({
      bookId: 'book_1',
      bookTitle: 'DDIA',
      currentChapterId: 'ch_1',
      currentChapterTitle: '第 1 章',
      lastReadAt: 1000,
    });

    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    // 1. First sync: no gistId -> POST /gists
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ id: 'gist_abc123' }),
    });

    const firstRes = await syncWithGitHubGist({
      githubToken: 'ghp_test_token',
      gistId: '',
    });
    expect(firstRes.gistId).toBe('gist_abc123');
    expect(firstRes.totalBooks).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // 2. Second sync: pull existing Gist with new remote card, then PATCH back
    const remoteBundle = await storage.exportFullBackup();
    remoteBundle.cards.push({
      id: 'card_remote_new',
      bookId: 'book_1',
      bookTitle: 'DDIA',
      chapterId: 'ch_1',
      chapterTitle: '第 1 章',
      sourceType: 'manual',
      conceptTitle: '远端新增卡片',
      structuredNote: '内容',
      recallPrompt: '问题？',
      referenceAnswer: '答案',
      tags: [],
      easeFactor: 2.5,
      intervalDays: 0,
      repetitions: 0,
      nextReviewAt: 100,
      createdAt: 2000,
    });

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        files: {
          [GIST_FILENAME]: {
            content: JSON.stringify(remoteBundle),
          },
        },
      }),
    });
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ id: 'gist_abc123' }),
    });

    const secondRes = await syncWithGitHubGist({
      githubToken: 'ghp_test_token',
      gistId: 'gist_abc123',
    });
    expect(secondRes.counts.cardsAdded).toBe(1);
    expect(secondRes.totalCards).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
