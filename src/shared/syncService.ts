import { storage, type MergeSummary } from './storage';
import type { CompanionBackupBundle, SyncSettings } from './types';

export const GIST_FILENAME = 'weread-companion-sync.json';

export interface SyncRunResult {
  gistId: string;
  syncedAt: number;
  summaryText: string;
  counts: MergeSummary;
  totalBooks: number;
  totalCards: number;
}

export function parseBackupJson(raw: string): CompanionBackupBundle {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('备份文件不是有效的 JSON 格式。');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('备份文件内容结构异常。');
  }

  const obj = parsed as Partial<CompanionBackupBundle>;
  if (
    !Array.isArray(obj.books) ||
    !Array.isArray(obj.gps) ||
    !Array.isArray(obj.rescues) ||
    !Array.isArray(obj.challenges) ||
    !Array.isArray(obj.cards)
  ) {
    throw new Error('备份文件缺少必需的书籍或卡片数据数组。');
  }

  return {
    version: 2,
    exportedAt: typeof obj.exportedAt === 'number' ? obj.exportedAt : Date.now(),
    books: obj.books,
    gps: obj.gps,
    rescues: obj.rescues,
    challenges: obj.challenges,
    cards: obj.cards,
  };
}

export async function syncWithGitHubGist(syncSettings: SyncSettings): Promise<SyncRunResult> {
  const token = syncSettings.githubToken.trim();
  if (!token) {
    throw new Error('请先填写拥有 gist 权限的 GitHub Token。');
  }

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  let gistId = syncSettings.gistId.trim();
  let counts: MergeSummary = {
    booksAdded: 0,
    cardsAdded: 0,
    cardsUpdated: 0,
    rescuesAdded: 0,
    gpsAdded: 0,
    challengesAdded: 0,
  };

  // 1. Pull & merge remote Gist if gistId already configured
  if (gistId) {
    const getRes = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
      method: 'GET',
      headers,
    });
    if (!getRes.ok) {
      const errText = await getRes.text();
      throw new Error(`拉取远端 Gist 失败 (${getRes.status}): ${errText.slice(0, 160)}`);
    }
    const gistData = (await getRes.json()) as {
      files?: Record<string, { content?: string; truncated?: boolean; raw_url?: string }>;
    };
    const fileEntry = gistData.files?.[GIST_FILENAME];
    if (fileEntry) {
      let rawContent = fileEntry.content || '';
      if (fileEntry.truncated && fileEntry.raw_url) {
        const rawRes = await fetch(fileEntry.raw_url);
        if (rawRes.ok) {
          rawContent = await rawRes.text();
        }
      }
      if (rawContent.trim()) {
        const remoteBundle = parseBackupJson(rawContent);
        counts = await storage.mergeBackup(remoteBundle);
      }
    }
  }

  // 2. Export merged local snapshot (without heavy screenshot base64 blobs)
  const mergedBundle = await storage.exportFullBackup({ includeScreenshots: false });
  const payload = {
    description: '知脉微信读书伴读助手多端同步数据 (WeRead Companion Sync)',
    files: {
      [GIST_FILENAME]: {
        content: JSON.stringify(mergedBundle),
      },
    },
  };

  if (gistId) {
    const patchRes = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(payload),
    });
    if (!patchRes.ok) {
      const errText = await patchRes.text();
      throw new Error(`上传合并结果到 Gist 失败 (${patchRes.status}): ${errText.slice(0, 160)}`);
    }
  } else {
    const postRes = await fetch('https://api.github.com/gists', {
      method: 'POST',
      headers,
      body: JSON.stringify({ ...payload, public: false }),
    });
    if (!postRes.ok) {
      const errText = await postRes.text();
      throw new Error(`创建私密 Gist 失败 (${postRes.status}): ${errText.slice(0, 160)}`);
    }
    const created = (await postRes.json()) as { id?: string };
    if (!created.id) {
      throw new Error('GitHub API 未返回新建 Gist ID');
    }
    gistId = created.id;
  }

  const syncedAt = Date.now();
  const summaryText = `已同步 ${mergedBundle.books.length} 本书 / ${mergedBundle.cards.length} 张卡片（本次合并新增 ${counts.cardsAdded} 卡、更新 ${counts.cardsUpdated} 复习进度）`;

  return {
    gistId,
    syncedAt,
    summaryText,
    counts,
    totalBooks: mergedBundle.books.length,
    totalCards: mergedBundle.cards.length,
  };
}
