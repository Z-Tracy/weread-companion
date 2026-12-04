import type {
  BookProfile,
  ChapterGps,
  CompanionBackupBundle,
  FeynmanChallenge,
  KnowledgeCard,
  LLMSettings,
  RescueSession,
  SyncSettings,
} from './types';

const DB_NAME = 'weread_companion_db';
const DB_VERSION = 2;
const SETTINGS_KEY = 'weread_companion_llm_settings';
const SYNC_SETTINGS_KEY = 'weread_companion_sync_settings';

export const DEFAULT_LLM_SETTINGS: LLMSettings = {
  preset: 'mock',
  baseUrl: 'https://api.deepseek.com/v1',
  apiKey: '',
  model: 'deepseek-chat',
  visionModel: 'gpt-4o-mini',
};

export const DEFAULT_SYNC_SETTINGS: SyncSettings = {
  githubToken: '',
  gistId: '',
};

export const PRESET_DEFAULTS: Record<
  LLMSettings['preset'],
  { label: string; baseUrl: string; model: string; visionModel?: string; hint: string }
> = {
  mock: {
    label: '内置演示引擎（免 API Key 即开即用）',
    baseUrl: '',
    model: 'companion-local-mock',
    hint: '无需配置密钥，自动提取当前章节与选中文本生成结构化示例拆解，方便先体验完整伴读闭环。',
  },
  deepseek: {
    label: 'DeepSeek (OpenAI 兼容)',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    hint: '中文技术书籍推理性价比极高；截图识别可搭配支持 Vision 的网关或切换至 OpenAI / Gemini。',
  },
  openai: {
    label: 'OpenAI / 兼容中转网关',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    visionModel: 'gpt-4o-mini',
    hint: '原生支持文本拆解与框选截图公式/架构图识别。',
  },
  gemini: {
    label: 'Google Gemini API',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-2.5-flash',
    visionModel: 'gemini-2.5-flash',
    hint: '长上下文理解与多模态公式/图表识别能力出色。',
  },
  ollama: {
    label: '本地 Ollama',
    baseUrl: 'http://localhost:11434/v1',
    model: 'qwen2.5:14b',
    visionModel: 'llava:latest',
    hint: '完全本地推理；启动 Ollama 时请设置 OLLAMA_ORIGINS="chrome-extension://*"。',
  },
  custom: {
    label: '自定义 OpenAI-Compatible 接口',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'Qwen/Qwen2.5-72B-Instruct',
    visionModel: 'Qwen/Qwen2-VL-72B-Instruct',
    hint: '兼容硅基流动、OpenRouter、OneAPI、vLLM 等任意标准 /chat/completions 接口。',
  },
};

function hasChromeStorage(): boolean {
  return (
    typeof chrome !== 'undefined' &&
    Boolean(chrome.storage) &&
    Boolean(chrome.storage.local)
  );
}

export async function loadLLMSettings(): Promise<LLMSettings> {
  if (hasChromeStorage()) {
    const data = await chrome.storage.local.get(SETTINGS_KEY);
    if (data && data[SETTINGS_KEY]) {
      return { ...DEFAULT_LLM_SETTINGS, ...(data[SETTINGS_KEY] as Partial<LLMSettings>) };
    }
    return { ...DEFAULT_LLM_SETTINGS };
  }

  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      return { ...DEFAULT_LLM_SETTINGS, ...(JSON.parse(raw) as Partial<LLMSettings>) };
    }
  } catch {
    // ignore storage errors in restricted environments
  }
  return { ...DEFAULT_LLM_SETTINGS };
}

export async function saveLLMSettings(settings: LLMSettings): Promise<void> {
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
    return;
  }
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

export async function loadSyncSettings(): Promise<SyncSettings> {
  if (hasChromeStorage()) {
    const data = await chrome.storage.local.get(SYNC_SETTINGS_KEY);
    if (data && data[SYNC_SETTINGS_KEY]) {
      return { ...DEFAULT_SYNC_SETTINGS, ...(data[SYNC_SETTINGS_KEY] as Partial<SyncSettings>) };
    }
    return { ...DEFAULT_SYNC_SETTINGS };
  }

  try {
    const raw = localStorage.getItem(SYNC_SETTINGS_KEY);
    if (raw) {
      return { ...DEFAULT_SYNC_SETTINGS, ...(JSON.parse(raw) as Partial<SyncSettings>) };
    }
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_SYNC_SETTINGS };
}

export async function saveSyncSettings(settings: SyncSettings): Promise<void> {
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [SYNC_SETTINGS_KEY]: settings });
    return;
  }
  localStorage.setItem(SYNC_SETTINGS_KEY, JSON.stringify(settings));
}

let dbPromise: Promise<IDBDatabase> | null = null;

export function resetDbConnectionForTests(): void {
  dbPromise = null;
}

function openCompanionDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('gps')) {
        const gpsStore = db.createObjectStore('gps', { keyPath: 'id' });
        gpsStore.createIndex('by_book', 'bookId', { unique: false });
      }
      if (!db.objectStoreNames.contains('rescues')) {
        const rescueStore = db.createObjectStore('rescues', { keyPath: 'id' });
        rescueStore.createIndex('by_book', 'bookId', { unique: false });
      }
      if (!db.objectStoreNames.contains('challenges')) {
        const challengeStore = db.createObjectStore('challenges', { keyPath: 'id' });
        challengeStore.createIndex('by_book', 'bookId', { unique: false });
      }
      if (!db.objectStoreNames.contains('cards')) {
        const cardStore = db.createObjectStore('cards', { keyPath: 'id' });
        cardStore.createIndex('by_book', 'bookId', { unique: false });
        cardStore.createIndex('by_due', 'nextReviewAt', { unique: false });
      }
      if (!db.objectStoreNames.contains('books')) {
        const booksStore = db.createObjectStore('books', { keyPath: 'bookId' });
        booksStore.createIndex('by_last_read', 'lastReadAt', { unique: false });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  return dbPromise;
}

export async function clearAllStoresForTests(): Promise<void> {
  const db = await openCompanionDb();
  const stores = ['books', 'gps', 'rescues', 'challenges', 'cards'];
  await Promise.all(
    stores.map(
      (name) =>
        new Promise<void>((resolve, reject) => {
          const tx = db.transaction(name, 'readwrite');
          tx.objectStore(name).clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        }),
    ),
  );
}

async function putRecord<T>(storeName: string, record: T): Promise<T> {
  const db = await openCompanionDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(record);
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error);
  });
}

async function deleteRecord(storeName: string, id: string): Promise<void> {
  const db = await openCompanionDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getAllFromStore<T>(storeName: string, bookId?: string): Promise<T[]> {
  const db = await openCompanionDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = bookId ? store.index('by_book').getAll(bookId) : store.getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

export interface MergeSummary {
  booksAdded: number;
  cardsAdded: number;
  cardsUpdated: number;
  rescuesAdded: number;
  gpsAdded: number;
  challengesAdded: number;
}

function shouldPreferIncomingCard(local: KnowledgeCard, incoming: KnowledgeCard): boolean {
  const localReview = local.lastReviewedAt ?? 0;
  const incomingReview = incoming.lastReviewedAt ?? 0;
  if (incomingReview !== localReview) {
    return incomingReview > localReview;
  }
  if (incoming.repetitions !== local.repetitions) {
    return incoming.repetitions > local.repetitions;
  }
  return incoming.createdAt > local.createdAt;
}

export const storage = {
  async saveBook(book: BookProfile): Promise<BookProfile> {
    return putRecord('books', book);
  },
  async listBooks(): Promise<BookProfile[]> {
    const list = await getAllFromStore<BookProfile>('books');
    return list.sort((a, b) => b.lastReadAt - a.lastReadAt);
  },
  async deleteBook(bookId: string): Promise<void> {
    return deleteRecord('books', bookId);
  },

  async saveGps(gps: ChapterGps): Promise<ChapterGps> {
    return putRecord('gps', gps);
  },
  async getChapterGps(bookId: string, chapterId: string): Promise<ChapterGps | undefined> {
    const list = await getAllFromStore<ChapterGps>('gps', bookId);
    return list.find((item) => item.chapterId === chapterId);
  },
  async listBookGps(bookId: string): Promise<ChapterGps[]> {
    const list = await getAllFromStore<ChapterGps>('gps', bookId);
    return list.sort((a, b) => a.createdAt - b.createdAt);
  },

  async saveRescue(session: RescueSession): Promise<RescueSession> {
    return putRecord('rescues', session);
  },
  async listRescues(bookId?: string): Promise<RescueSession[]> {
    const list = await getAllFromStore<RescueSession>('rescues', bookId);
    return list.sort((a, b) => b.createdAt - a.createdAt);
  },
  async deleteRescue(id: string): Promise<void> {
    return deleteRecord('rescues', id);
  },

  async saveChallenge(challenge: FeynmanChallenge): Promise<FeynmanChallenge> {
    return putRecord('challenges', challenge);
  },
  async listChallenges(bookId?: string): Promise<FeynmanChallenge[]> {
    const list = await getAllFromStore<FeynmanChallenge>('challenges', bookId);
    return list.sort((a, b) => b.createdAt - a.createdAt);
  },

  async saveCard(card: KnowledgeCard): Promise<KnowledgeCard> {
    return putRecord('cards', card);
  },
  async listCards(bookId?: string): Promise<KnowledgeCard[]> {
    const list = await getAllFromStore<KnowledgeCard>('cards', bookId);
    return list.sort((a, b) => b.createdAt - a.createdAt);
  },
  async listDueCards(now: number = Date.now(), bookId?: string): Promise<KnowledgeCard[]> {
    const list = await getAllFromStore<KnowledgeCard>('cards', bookId);
    return list
      .filter((c) => c.nextReviewAt <= now)
      .sort((a, b) => a.nextReviewAt - b.nextReviewAt);
  },
  async deleteCard(id: string): Promise<void> {
    return deleteRecord('cards', id);
  },

  async exportFullBackup(options?: { includeScreenshots?: boolean }): Promise<CompanionBackupBundle> {
    const includeScreenshots = options?.includeScreenshots ?? false;
    const [books, gps, rescues, challenges, cards] = await Promise.all([
      getAllFromStore<BookProfile>('books'),
      getAllFromStore<ChapterGps>('gps'),
      getAllFromStore<RescueSession>('rescues'),
      getAllFromStore<FeynmanChallenge>('challenges'),
      getAllFromStore<KnowledgeCard>('cards'),
    ]);

    const normalizedRescues = includeScreenshots
      ? rescues
      : rescues.map((r) => {
          const { screenshotDataUrl: _omit, ...rest } = r;
          return rest;
        });

    return {
      version: 2,
      exportedAt: Date.now(),
      books,
      gps,
      rescues: normalizedRescues,
      challenges,
      cards,
    };
  },

  async mergeBackup(remote: CompanionBackupBundle): Promise<MergeSummary> {
    const [localBooks, localGps, localRescues, localChallenges, localCards] = await Promise.all([
      getAllFromStore<BookProfile>('books'),
      getAllFromStore<ChapterGps>('gps'),
      getAllFromStore<RescueSession>('rescues'),
      getAllFromStore<FeynmanChallenge>('challenges'),
      getAllFromStore<KnowledgeCard>('cards'),
    ]);

    const summary: MergeSummary = {
      booksAdded: 0,
      cardsAdded: 0,
      cardsUpdated: 0,
      rescuesAdded: 0,
      gpsAdded: 0,
      challengesAdded: 0,
    };

    const bookMap = new Map(localBooks.map((b) => [b.bookId, b]));
    for (const incoming of remote.books ?? []) {
      const existing = bookMap.get(incoming.bookId);
      if (!existing) {
        await putRecord('books', incoming);
        summary.booksAdded += 1;
      } else if (incoming.lastReadAt > existing.lastReadAt) {
        await putRecord('books', incoming);
      }
    }

    const gpsMap = new Map(localGps.map((g) => [g.id, g]));
    for (const incoming of remote.gps ?? []) {
      const existing = gpsMap.get(incoming.id);
      if (!existing) {
        await putRecord('gps', incoming);
        summary.gpsAdded += 1;
      } else if (incoming.createdAt > existing.createdAt) {
        await putRecord('gps', incoming);
      }
    }

    const rescueMap = new Map(localRescues.map((r) => [r.id, r]));
    for (const incoming of remote.rescues ?? []) {
      const existing = rescueMap.get(incoming.id);
      if (!existing) {
        await putRecord('rescues', incoming);
        summary.rescuesAdded += 1;
      } else {
        const incomingRicher =
          incoming.messages.length > existing.messages.length ||
          (Boolean(incoming.savedToCardId) && !existing.savedToCardId) ||
          incoming.createdAt > existing.createdAt;
        if (incomingRicher) {
          await putRecord('rescues', {
            ...incoming,
            screenshotDataUrl: incoming.screenshotDataUrl ?? existing.screenshotDataUrl,
          });
        }
      }
    }

    const challengeMap = new Map(localChallenges.map((c) => [c.id, c]));
    for (const incoming of remote.challenges ?? []) {
      const existing = challengeMap.get(incoming.id);
      if (!existing) {
        await putRecord('challenges', incoming);
        summary.challengesAdded += 1;
      } else {
        const incomingRicher =
          (Boolean(incoming.evaluation) && !existing.evaluation) ||
          (Boolean(incoming.userAnswer) && !existing.userAnswer) ||
          incoming.createdAt > existing.createdAt;
        if (incomingRicher) {
          await putRecord('challenges', incoming);
        }
      }
    }

    const cardMap = new Map(localCards.map((c) => [c.id, c]));
    for (const incoming of remote.cards ?? []) {
      const existing = cardMap.get(incoming.id);
      if (!existing) {
        await putRecord('cards', incoming);
        summary.cardsAdded += 1;
      } else if (shouldPreferIncomingCard(existing, incoming)) {
        await putRecord('cards', incoming);
        summary.cardsUpdated += 1;
      }
    }

    return summary;
  },
};
