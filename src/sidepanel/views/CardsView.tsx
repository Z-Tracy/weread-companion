import {
  Check,
  Copy,
  Download,
  Eye,
  Highlighter,
  Layers,
  Plus,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { generateBookMarkdown } from '../../shared/markdownExport';
import {
  calculateSm2,
  formatRelativeDue,
  previewNextIntervalLabel,
} from '../../shared/sm2';
import { storage } from '../../shared/storage';
import type { KnowledgeCard, PageContext, ReviewRating } from '../../shared/types';
import { MarkdownView } from '../components/MarkdownView';

interface CardsViewProps {
  mode?: 'extension' | 'mobile' | 'simulator';
  context: PageContext;
  onCardsChanged: () => void;
}

export function CardsView({ mode = 'extension', context, onCardsChanged }: CardsViewProps) {
  const [subTab, setSubTab] = useState<'review' | 'all' | 'create'>('review');
  const [reviewScope, setReviewScope] = useState<'all' | 'book'>(
    mode === 'mobile' ? 'all' : 'book',
  );
  const [allGlobalCards, setAllGlobalCards] = useState<KnowledgeCard[]>([]);

  const [revealed, setRevealed] = useState(false);
  const [scratchAnswer, setScratchAnswer] = useState('');
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [copiedMd, setCopiedMd] = useState(false);

  // Manual card creation form
  const [newTitle, setNewTitle] = useState('');
  const [newPrompt, setNewPrompt] = useState('');
  const [newAnswer, setNewAnswer] = useState('');

  const reloadCards = async () => {
    const cards = await storage.listCards();
    setAllGlobalCards(cards);
  };

  useEffect(() => {
    reloadCards();
  }, [context.bookId]);

  const currentBookCards = useMemo(
    () => allGlobalCards.filter((c) => c.bookId === context.bookId),
    [allGlobalCards, context.bookId],
  );

  const visibleAllCards = reviewScope === 'all' ? allGlobalCards : currentBookCards;

  const dueCards = useMemo(() => {
    const now = Date.now();
    return visibleAllCards
      .filter((c) => c.nextReviewAt <= now)
      .sort((a, b) => a.nextReviewAt - b.nextReviewAt);
  }, [visibleAllCards]);

  const currentDue = dueCards[0] ?? null;

  const handleGrade = async (rating: ReviewRating) => {
    if (!currentDue) return;
    const sm2 = calculateSm2(currentDue, rating);
    const updated: KnowledgeCard = {
      ...currentDue,
      ...sm2,
    };
    await storage.saveCard(updated);
    setRevealed(false);
    setScratchAnswer('');
    await reloadCards();
    onCardsChanged();
  };

  const handleImportHighlights = async () => {
    if (context.highlights.length === 0) {
      setStatusNotice('当前页面暂未检测到已划线段落（可在微信读书中先对重点划线，或在「卡壳急救」中沉淀卡片）。');
      return;
    }

    const existingExcerpts = new Set(currentBookCards.map((c) => c.rawExcerpt).filter(Boolean));
    let importedCount = 0;

    for (const hl of context.highlights) {
      if (existingExcerpts.has(hl)) continue;
      const card: KnowledgeCard = {
        id: `card_hl_${Date.now()}_${importedCount}`,
        bookId: context.bookId,
        bookTitle: context.bookTitle,
        chapterId: context.chapterId,
        chapterTitle: context.chapterTitle,
        sourceType: 'highlight',
        conceptTitle: hl.length > 22 ? `${hl.slice(0, 22)}…` : hl,
        rawExcerpt: hl,
        structuredNote: `> ${hl}`,
        recallPrompt: `回忆《${context.bookTitle}》「${context.chapterTitle}」中的这条划线：作者在这里想强调的核心结论与适用条件是什么？`,
        referenceAnswer: hl,
        tags: ['微信读书划线'],
        easeFactor: 2.5,
        intervalDays: 0,
        repetitions: 0,
        nextReviewAt: Date.now(),
        createdAt: Date.now(),
      };
      await storage.saveCard(card);
      importedCount += 1;
    }

    await reloadCards();
    onCardsChanged();
    setStatusNotice(
      importedCount > 0
        ? `已将本页 ${importedCount} 条新划线导入为待巩固卡片！`
        : '本页划线均已在卡片箱中，无需重复导入。',
    );
  };

  const handleCreateManualCard = async () => {
    if (!newTitle.trim() || !newAnswer.trim()) return;
    const card: KnowledgeCard = {
      id: `card_manual_${Date.now()}`,
      bookId: context.bookId,
      bookTitle: context.bookTitle,
      chapterId: context.chapterId,
      chapterTitle: context.chapterTitle,
      sourceType: 'manual',
      conceptTitle: newTitle.trim(),
      structuredNote: newAnswer.trim(),
      recallPrompt:
        newPrompt.trim() || `请用自己的话解释「${newTitle.trim()}」的核心机制与边界条件。`,
      referenceAnswer: newAnswer.trim(),
      tags: ['手动提炼'],
      easeFactor: 2.5,
      intervalDays: 0,
      repetitions: 0,
      nextReviewAt: Date.now(),
      createdAt: Date.now(),
    };
    await storage.saveCard(card);
    setNewTitle('');
    setNewPrompt('');
    setNewAnswer('');
    setSubTab('review');
    await reloadCards();
    onCardsChanged();
  };

  const handleDeleteCard = async (id: string) => {
    await storage.deleteCard(id);
    await reloadCards();
    onCardsChanged();
  };

  const buildBookMarkdown = async (): Promise<string> => {
    const [gpsList, rescues, challenges, cards] = await Promise.all([
      storage.listBookGps(context.bookId),
      storage.listRescues(context.bookId),
      storage.listChallenges(context.bookId),
      storage.listCards(context.bookId),
    ]);
    return generateBookMarkdown({
      bookId: context.bookId,
      bookTitle: context.bookTitle,
      author: context.author,
      gpsList,
      rescues,
      challenges,
      cards,
    });
  };

  const handleDownloadMarkdown = async () => {
    const md = await buildBookMarkdown();
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeName = context.bookTitle.replace(/[\\/:*?"<>|]/g, '_');
    a.href = url;
    a.download = `${safeName}-伴读内化笔记.md`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusNotice('已导出 Obsidian 兼容 Markdown 笔记文件！');
  };

  const handleCopyMarkdown = async () => {
    const md = await buildBookMarkdown();
    await navigator.clipboard.writeText(md);
    setCopiedMd(true);
    setTimeout(() => setCopiedMd(false), 2000);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {/* Top Toolbar */}
      <section className="surface-card">
        {/* Cross-book vs Current-book Scope Toggle */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '6px',
            marginBottom: '10px',
            padding: '3px',
            borderRadius: 'var(--radius-sm)',
            backgroundColor: 'var(--bg-subtle)',
          }}
        >
          <button
            id="btn-cards-scope-all"
            type="button"
            className={`btn btn-sm ${reviewScope === 'all' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => {
              setReviewScope('all');
              setRevealed(false);
            }}
          >
            全部书籍 ({allGlobalCards.length})
          </button>
          <button
            id="btn-cards-scope-book"
            type="button"
            className={`btn btn-sm ${reviewScope === 'book' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => {
              setReviewScope('book');
              setRevealed(false);
            }}
          >
            仅当前书 ({currentBookCards.length})
          </button>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            marginBottom: '10px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', gap: '4px' }}>
            <button
              id="btn-cards-subtab-review"
              type="button"
              className={`btn btn-sm ${subTab === 'review' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setSubTab('review')}
            >
              待巩固 ({dueCards.length})
            </button>
            <button
              id="btn-cards-subtab-all"
              type="button"
              className={`btn btn-sm ${subTab === 'all' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setSubTab('all')}
            >
              全部 ({visibleAllCards.length})
            </button>
            <button
              id="btn-cards-subtab-create"
              type="button"
              className={`btn btn-sm ${subTab === 'create' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setSubTab('create')}
              title="手动新建概念卡"
            >
              <Plus size={13} />
              新建
            </button>
          </div>

          {mode !== 'mobile' && (
            <button
              id="btn-import-highlights"
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleImportHighlights}
              title="抓取本页已划线句子转为回忆卡"
            >
              <Highlighter size={13} />
              抓本页划线
              {context.highlights.length > 0 ? ` (${context.highlights.length})` : ''}
            </button>
          )}
        </div>

        {/* Export Bar */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '6px' }}>
          <button
            id="btn-export-markdown"
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleDownloadMarkdown}
          >
            <Download size={13} />
            导出本书 Markdown 笔记
          </button>
          <button
            id="btn-copy-markdown"
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleCopyMarkdown}
            title="复制本书 Markdown 到剪贴板（可直接粘贴进 Obsidian / Notion）"
          >
            {copiedMd ? <Check size={13} /> : <Copy size={13} />}
            {copiedMd ? '已复制' : '复制'}
          </button>
        </div>
      </section>

      {statusNotice && (
        <div className="inline-notice inline-notice-success">{statusNotice}</div>
      )}

      {/* SubTab 1: Active Recall SM-2 Queue */}
      {subTab === 'review' && (
        <>
          {currentDue ? (
            <section className="surface-card">
              <div className="section-eyebrow">
                <span>主动回忆抽查 · 剩余 {dueCards.length} 张</span>
                <span>{currentDue.chapterTitle.slice(0, 14)}</span>
              </div>

              {reviewScope === 'all' && (
                <div style={{ marginBottom: '6px' }}>
                  <span className="sp-source-tag">《{currentDue.bookTitle}》</span>
                </div>
              )}

              <h3 className="section-heading">{currentDue.conceptTitle}</h3>

              <div className="quote-excerpt" style={{ marginBottom: '12px' }}>
                <MarkdownView content={currentDue.recallPrompt} />
              </div>

              {!revealed ? (
                <>
                  <textarea
                    id="review-scratchpad"
                    className="textarea-control"
                    rows={2}
                    placeholder="可选：先在脑中或此处默写关键因果，再翻看要点…"
                    value={scratchAnswer}
                    onChange={(e) => setScratchAnswer(e.target.value)}
                    style={{ marginBottom: '10px' }}
                  />
                  <button
                    id="btn-reveal-card"
                    type="button"
                    className="btn btn-primary btn-full"
                    onClick={() => setRevealed(true)}
                  >
                    <Eye size={14} />
                    展开核对要点
                  </button>
                </>
              ) : (
                <>
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 'var(--radius-sm)',
                      backgroundColor: 'var(--bg-subtle)',
                      marginBottom: '12px',
                    }}
                  >
                    <div className="section-eyebrow">
                      <span>核心理解与核对要点</span>
                    </div>
                    <MarkdownView content={currentDue.structuredNote || currentDue.referenceAnswer} />
                  </div>

                  <div className="section-eyebrow">
                    <span>根据刚才回忆的顺畅度安排下次间隔 (SM-2)</span>
                  </div>
                  <div className="sm2-grid">
                    {(
                      [
                        { key: 'again', label: '重来' },
                        { key: 'hard', label: '吃力' },
                        { key: 'good', label: '良好' },
                        { key: 'easy', label: '通透' },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.key}
                        id={`btn-sm2-${item.key}`}
                        type="button"
                        className="sm2-btn"
                        onClick={() => handleGrade(item.key)}
                      >
                        <span className="sm2-btn-title">{item.label}</span>
                        <span className="sm2-btn-sub">
                          {previewNextIntervalLabel(currentDue, item.key)}
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </section>
          ) : (
            <section className="surface-card" style={{ textAlign: 'center', padding: '24px 16px' }}>
              <Layers
                size={24}
                style={{ color: 'var(--text-muted)', marginBottom: '6px' }}
              />
              <div style={{ fontWeight: 600, marginBottom: '4px' }}>
                {reviewScope === 'all' ? '全部书籍暂无到期复习卡片' : '本书当前没有待复习的到期卡片'}
              </div>
              <p style={{ margin: 0, fontSize: '12.5px', color: 'var(--text-secondary)' }}>
                在阅读中遇到难懂段落去「卡壳急救」沉淀，或在「输出检验」后收入卡片，系统会按遗忘曲线自动提醒巩固。
              </p>
            </section>
          )}
        </>
      )}

      {/* SubTab 2: All Cards List */}
      {subTab === 'all' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {visibleAllCards.length === 0 ? (
            <section className="surface-card" style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
              暂无卡片。你可以通过「卡壳急救」、「输出检验」或「新建」积累知识晶体。
            </section>
          ) : (
            visibleAllCards.map((card) => (
              <section key={card.id} className="surface-card" style={{ padding: '11px 13px' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: '8px',
                    marginBottom: '6px',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '13.5px' }}>{card.conceptTitle}</div>
                    <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                      {reviewScope === 'all' ? `《${card.bookTitle}》 · ` : ''}
                      {card.chapterTitle} · 下次复习：{formatRelativeDue(card.nextReviewAt)}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => handleDeleteCard(card.id)}
                    title="删除卡片"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                <MarkdownView content={card.referenceAnswer} />
              </section>
            ))
          )}
        </div>
      )}

      {/* SubTab 3: Manual Card Creation */}
      {subTab === 'create' && (
        <section className="surface-card">
          <div className="section-eyebrow">
            <span>手动沉淀一张概念卡</span>
          </div>
          <div style={{ marginBottom: '8px' }}>
            <label htmlFor="manual-card-title" className="field-label">
              核心概念 / 命题名称
            </label>
            <input
              id="manual-card-title"
              type="text"
              className="input-control"
              placeholder="例如：线性一致性 vs 顺序一致性"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />
          </div>
          <div style={{ marginBottom: '8px' }}>
            <label htmlFor="manual-card-prompt" className="field-label">
              主动回忆提问（留空则自动生成）
            </label>
            <input
              id="manual-card-prompt"
              type="text"
              className="input-control"
              placeholder="例如：两者对物理时钟顺序的要求有什么本质区别？"
              value={newPrompt}
              onChange={(e) => setNewPrompt(e.target.value)}
            />
          </div>
          <div style={{ marginBottom: '10px' }}>
            <label htmlFor="manual-card-answer" className="field-label">
              我的结构化理解（支持 Markdown 与 $LaTeX$）
            </label>
            <textarea
              id="manual-card-answer"
              className="textarea-control"
              rows={4}
              placeholder="写下你的提炼笔记…"
              value={newAnswer}
              onChange={(e) => setNewAnswer(e.target.value)}
            />
          </div>
          <button
            id="btn-save-manual-card"
            type="button"
            className="btn btn-primary btn-full"
            disabled={!newTitle.trim() || !newAnswer.trim()}
            onClick={handleCreateManualCard}
          >
            保存至卡片箱
          </button>
        </section>
      )}
    </div>
  );
}
