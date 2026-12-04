import type { ChapterGps, FeynmanChallenge, KnowledgeCard, RescueSession } from './types';

export interface BookExportBundle {
  bookId: string;
  bookTitle: string;
  author?: string;
  gpsList: ChapterGps[];
  rescues: RescueSession[];
  challenges: FeynmanChallenge[];
  cards: KnowledgeCard[];
  exportedAt?: Date;
}

function indentCallout(text: string): string {
  return text
    .trim()
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n');
}

export function generateBookMarkdown(bundle: BookExportBundle): string {
  const exportDate = (bundle.exportedAt ?? new Date()).toISOString().slice(0, 10);
  const allTags = Array.from(
    new Set(['reading-companion', 'weread', ...bundle.cards.flatMap((c) => c.tags)]),
  );

  const lines: string[] = [];
  lines.push('---');
  lines.push(`title: "${bundle.bookTitle.replace(/"/g, '\\"')}"`);
  if (bundle.author) {
    lines.push(`author: "${bundle.author.replace(/"/g, '\\"')}"`);
  }
  lines.push(`exported_at: "${exportDate}"`);
  lines.push(`cards_count: ${bundle.cards.length}`);
  lines.push(`tags: [${allTags.map((t) => `"${t}"`).join(', ')}]`);
  lines.push('---');
  lines.push('');
  lines.push(`# 《${bundle.bookTitle}》深度伴读与知识内化笔记`);
  lines.push('');
  lines.push(
    `> [!abstract] 阅读沉淀概览\n> - 章节 GPS 导读：${bundle.gpsList.length} 章\n> - 攻克卡壳概念：${bundle.rescues.length} 处\n> - 费曼输出检验：${bundle.challenges.filter((c) => c.userAnswer).length} 次\n> - 提炼知识卡片：${bundle.cards.length} 张`,
  );
  lines.push('');

  // Collect ordered chapter titles
  const chapterOrder: Array<{ id: string; title: string }> = [];
  const seenChapters = new Set<string>();
  const registerChapter = (id: string, title: string) => {
    const key = id || title || '未分类章节';
    if (!seenChapters.has(key)) {
      seenChapters.add(key);
      chapterOrder.push({ id: key, title: title || '未命名章节' });
    }
  };

  bundle.gpsList.forEach((g) => registerChapter(g.chapterId, g.chapterTitle));
  bundle.rescues.forEach((r) => registerChapter(r.chapterId, r.chapterTitle));
  bundle.challenges.forEach((c) => registerChapter(c.chapterId, c.chapterTitle));
  bundle.cards.forEach((k) => registerChapter(k.chapterId, k.chapterTitle));

  for (const chapter of chapterOrder) {
    lines.push(`## ${chapter.title}`);
    lines.push('');

    const gps = bundle.gpsList.find(
      (g) => g.chapterId === chapter.id || g.chapterTitle === chapter.title,
    );
    if (gps) {
      lines.push('### 1. 章节 GPS 脉络导读');
      lines.push('');
      lines.push(`- **核心靶心问题**：${gps.coreQuestion}`);
      lines.push(`- **全书坐标定位**：${gps.bookPosition}`);
      lines.push(`- **阅读策略建议**：${gps.readingStrategy}`);
      if (gps.prerequisites.length > 0) {
        lines.push('- **前置概念补丁**：');
        for (const pre of gps.prerequisites) {
          lines.push(`  - **${pre.concept}**（${pre.whyNeeded}）：${pre.quickRefresh}`);
        }
      }
      lines.push('');
    }

    const rescues = bundle.rescues.filter(
      (r) => r.chapterId === chapter.id || r.chapterTitle === chapter.title,
    );
    if (rescues.length > 0) {
      lines.push('### 2. 局部卡壳降维拆解');
      lines.push('');
      rescues.forEach((r, idx) => {
        lines.push(`#### 卡点 ${idx + 1}：${r.breakdown.keyTerms.join(' / ') || '核心难点拆解'}`);
        if (r.excerpt) {
          lines.push(`> [!quote] 原文片段\n${indentCallout(r.excerpt)}`);
          lines.push('');
        }
        lines.push(`- **直觉类比**：${r.breakdown.intuitionAnalogy}`);
        lines.push(`- **隐含前提**：${r.breakdown.hiddenPrerequisite}`);
        lines.push(`- **严谨精讲**：${r.breakdown.rigorousBreakdown}`);
        if (r.messages.length > 0) {
          lines.push('- **苏格拉底追问记录**：');
          for (const msg of r.messages) {
            const speaker = msg.role === 'user' ? '读者思考' : '伴读追问';
            lines.push(`  - **${speaker}**：${msg.content}`);
          }
        }
        lines.push('');
      });
    }

    const challenges = bundle.challenges.filter(
      (c) =>
        (c.chapterId === chapter.id || c.chapterTitle === chapter.title) && Boolean(c.userAnswer),
    );
    if (challenges.length > 0) {
      lines.push('### 3. 费曼输出与迁移检验');
      lines.push('');
      for (const ch of challenges) {
        lines.push(`- **检验问题**：${ch.question}`);
        lines.push(`- **我的作答**：${ch.userAnswer}`);
        if (ch.evaluation) {
          lines.push(`- **AI 掌握度评估**：${ch.evaluation.score} / 100`);
          if (ch.evaluation.blindSpots.length > 0) {
            lines.push(`- **修正盲区**：${ch.evaluation.blindSpots.join('；')}`);
          }
          lines.push(`- **参考凝练表达**：${ch.evaluation.refinedModelAnswer}`);
        }
        lines.push('');
      }
    }

    const cards = bundle.cards.filter(
      (k) => k.chapterId === chapter.id || k.chapterTitle === chapter.title,
    );
    if (cards.length > 0) {
      lines.push('### 4. 提炼知识卡片');
      lines.push('');
      for (const card of cards) {
        lines.push(`> [!tip] 概念卡：${card.conceptTitle}`);
        lines.push(indentCallout(card.structuredNote));
        lines.push('>');
        lines.push(`> **主动回忆问题**：${card.recallPrompt}`);
        lines.push(`> **核对要点**：${card.referenceAnswer}`);
        lines.push('');
      }
    }

    lines.push('---');
    lines.push('');
  }

  return lines.join('\n').trim() + '\n';
}
