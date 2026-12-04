import {
  BookmarkPlus,
  Check,
  ClipboardPaste,
  Crop,
  History,
  ImagePlus,
  Lightbulb,
  MessageSquareMore,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { continueSocraticChat, explainStuckPoint } from '../../services/llm';
import { compressImageToDataUrl } from '../../shared/imageUtils';
import { storage } from '../../shared/storage';
import type {
  KnowledgeCard,
  LLMSettings,
  PageContext,
  RescueSession,
} from '../../shared/types';
import { parseWeReadCopiedText } from '../../shared/wereadShareParser';
import { ImageCropModal } from '../components/ImageCropModal';
import { MarkdownView } from '../components/MarkdownView';

interface RescueViewProps {
  mode?: 'extension' | 'mobile' | 'simulator';
  context: PageContext;
  settings: LLMSettings;
  incomingSelection: string;
  incomingScreenshot?: string;
  autoExplainNonce?: number;
  onSetScreenshot?: (dataUrl: string) => void;
  onBookDetected?: (bookTitle: string, chapterTitle?: string) => void;
  onClearIncomingScreenshot: () => void;
  onRequestRegionSnip: () => void;
  onCardsChanged: () => void;
}

export function RescueView({
  mode = 'extension',
  context,
  settings,
  incomingSelection,
  incomingScreenshot,
  autoExplainNonce = 0,
  onSetScreenshot,
  onBookDetected,
  onClearIncomingScreenshot,
  onRequestRegionSnip,
  onCardsChanged,
}: RescueViewProps) {
  const [excerpt, setExcerpt] = useState(incomingSelection || context.selectedText || '');
  const [userQuestion, setUserQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [captureNotice, setCaptureNotice] = useState<string | null>(null);

  const [activeSession, setActiveSession] = useState<RescueSession | null>(null);
  const [history, setHistory] = useState<RescueSession[]>([]);
  const [showHistory, setShowHistory] = useState(false);

  const [replyInput, setReplyInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [showCropModal, setShowCropModal] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const handledAutoNonceRef = useRef(0);

  useEffect(() => {
    if (incomingSelection) {
      setExcerpt(incomingSelection);
    }
  }, [incomingSelection]);

  useEffect(() => {
    storage.listRescues(context.bookId).then((items) => {
      setHistory(items);
      if (!activeSession && items.length > 0 && !incomingSelection && !incomingScreenshot) {
        setActiveSession(items[0]);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [context.bookId]);

  const handleExplain = async (overrideExcerpt?: string) => {
    const targetExcerpt = (overrideExcerpt ?? excerpt).trim();
    if (!targetExcerpt && !incomingScreenshot) {
      setError(
        mode === 'mobile'
          ? '请先点击「粘贴剪贴板」或「相册/截屏识图」，也可以直接输入卡住的句子或术语。'
          : '请先在左侧阅读页划选难懂的文字，或点击「框选截图」截取公式/架构图。',
      );
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const breakdown = await explainStuckPoint(settings, {
        ctx: context,
        excerpt: targetExcerpt,
        userQuestion: userQuestion.trim() || undefined,
        screenshotDataUrl: incomingScreenshot,
      });

      const session: RescueSession = {
        id: `rescue_${Date.now()}`,
        bookId: context.bookId,
        bookTitle: context.bookTitle,
        chapterId: context.chapterId,
        chapterTitle: context.chapterTitle,
        excerpt: targetExcerpt || '（截图区域解读）',
        screenshotDataUrl: incomingScreenshot,
        userQuestion: userQuestion.trim() || undefined,
        breakdown,
        messages: [],
        createdAt: Date.now(),
      };

      await storage.saveRescue(session);
      setActiveSession(session);
      setHistory((prev) => [session, ...prev]);
      setUserQuestion('');
    } catch (err) {
      setError(err instanceof Error ? err.message : '拆解失败，请检查模型配置');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (
      autoExplainNonce > 0 &&
      autoExplainNonce !== handledAutoNonceRef.current &&
      (incomingSelection.trim() || incomingScreenshot)
    ) {
      handledAutoNonceRef.current = autoExplainNonce;
      handleExplain(incomingSelection);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoExplainNonce, incomingSelection, incomingScreenshot]);

  const handleMobilePasteClipboard = async () => {
    setError(null);
    setCaptureNotice(null);
    try {
      if (!navigator.clipboard?.readText) {
        setError('当前浏览器暂不支持一键读取剪贴板，请直接长按下方输入框粘贴。');
        return;
      }
      const raw = await navigator.clipboard.readText();
      if (!raw.trim()) {
        setError('剪贴板为空，请先在微信读书复制一段划线或文字。');
        return;
      }
      const parsed = parseWeReadCopiedText(raw);
      setExcerpt(parsed.cleanExcerpt);
      if (parsed.detectedBookTitle) {
        onBookDetected?.(parsed.detectedBookTitle, parsed.detectedChapterTitle);
        setCaptureNotice(`已识别《${parsed.detectedBookTitle}》并自动清理摘录格式`);
      } else {
        setCaptureNotice('已粘贴剪贴板文本');
      }
    } catch {
      setError('未能读取剪贴板权限，请直接在下方输入框长按粘贴。');
    }
  };

  const handleMobileImagePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError(null);
    setCaptureNotice(null);
    try {
      const compressed = await compressImageToDataUrl(file, 1280, 0.82);
      onSetScreenshot?.(compressed);
      setCaptureNotice('截屏已自动压缩优化，如需只保留局部公式可点「裁剪公式/段落」');
    } catch (err) {
      setError(err instanceof Error ? err.message : '读取截屏图片失败');
    }
  };

  const handleSendFollowUp = async () => {
    if (!activeSession || !replyInput.trim()) return;
    const text = replyInput.trim();
    setReplyInput('');
    setChatLoading(true);
    setError(null);

    const userMsg = {
      id: `m_${Date.now()}`,
      role: 'user' as const,
      content: text,
      createdAt: Date.now(),
    };
    const optimistic: RescueSession = {
      ...activeSession,
      messages: [...activeSession.messages, userMsg],
    };
    setActiveSession(optimistic);

    try {
      const coachReply = await continueSocraticChat(settings, optimistic, text);
      const updated: RescueSession = {
        ...optimistic,
        messages: [
          ...optimistic.messages,
          {
            id: `m_${Date.now() + 1}`,
            role: 'assistant',
            content: coachReply,
            createdAt: Date.now(),
          },
        ],
      };
      await storage.saveRescue(updated);
      setActiveSession(updated);
      setHistory((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
    } catch (err) {
      setError(err instanceof Error ? err.message : '追问请求失败');
    } finally {
      setChatLoading(false);
    }
  };

  const handleSaveAsCard = async (session: RescueSession) => {
    if (session.savedToCardId) return;
    const cardId = `card_${Date.now()}`;
    const title =
      session.breakdown.keyTerms.slice(0, 2).join(' · ') ||
      session.excerpt.slice(0, 22) ||
      '核心难点拆解';

    const card: KnowledgeCard = {
      id: cardId,
      bookId: session.bookId,
      bookTitle: session.bookTitle,
      chapterId: session.chapterId,
      chapterTitle: session.chapterTitle,
      sourceType: 'rescue',
      conceptTitle: title,
      rawExcerpt: session.excerpt,
      structuredNote: `**直觉类比**：${session.breakdown.intuitionAnalogy}\n\n**隐含前提**：${session.breakdown.hiddenPrerequisite}\n\n**严谨精讲**：\n${session.breakdown.rigorousBreakdown}`,
      recallPrompt: session.breakdown.socraticCheckQuestion,
      referenceAnswer: `${session.breakdown.intuitionAnalogy}\n\n关键前提：${session.breakdown.hiddenPrerequisite}`,
      tags: session.breakdown.keyTerms.slice(0, 4),
      easeFactor: 2.5,
      intervalDays: 0,
      repetitions: 0,
      nextReviewAt: Date.now(),
      createdAt: Date.now(),
    };

    await storage.saveCard(card);
    const updatedSession: RescueSession = { ...session, savedToCardId: cardId };
    await storage.saveRescue(updatedSession);
    setActiveSession(updatedSession);
    setHistory((prev) => prev.map((s) => (s.id === updatedSession.id ? updatedSession : s)));
    onCardsChanged();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {/* Input Box */}
      <section className="surface-card">
        <div className="section-eyebrow">
          <span>局部卡壳急救台</span>
          <div style={{ display: 'flex', gap: '4px' }}>
            {mode !== 'mobile' && (
              <button
                id="btn-region-snip"
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onRequestRegionSnip}
                title="适合微信读书 Canvas 排版、数学公式与架构图"
              >
                <Crop size={13} />
                框选截图
              </button>
            )}
            {history.length > 0 && (
              <button
                id="btn-rescue-history"
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowHistory((v) => !v)}
              >
                <History size={13} />
                记录 ({history.length})
              </button>
            )}
          </div>
        </div>

        {/* Mobile Quick Capture Bar */}
        {mode === 'mobile' && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '8px',
              marginBottom: '10px',
            }}
          >
            <input
              ref={fileInputRef}
              id="mobile-screenshot-input"
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={handleMobileImagePicked}
            />
            <button
              id="btn-mobile-pick-image"
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <ImagePlus size={14} />
              相册 / 截屏识图
            </button>
            <button
              id="btn-mobile-paste-clip"
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleMobilePasteClipboard}
            >
              <ClipboardPaste size={14} />
              粘贴剪贴板
            </button>
          </div>
        )}

        {captureNotice && (
          <div className="inline-notice inline-notice-success" style={{ marginBottom: '8px' }}>
            {captureNotice}
          </div>
        )}

        {incomingScreenshot && (
          <div
            style={{
              position: 'relative',
              marginBottom: '8px',
              padding: '8px',
              borderRadius: 'var(--radius-sm)',
              backgroundColor: 'var(--bg-subtle)',
              border: '1px solid var(--border-strong)',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '6px',
                fontSize: '12px',
                color: 'var(--text-secondary)',
                gap: '6px',
              }}
            >
              <span>已捕获页面公式/图表截图</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                {onSetScreenshot && (
                  <button
                    id="btn-open-crop-modal"
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ padding: '3px 7px', fontSize: '12px' }}
                    onClick={() => setShowCropModal(true)}
                  >
                    <Crop size={12} />
                    裁剪公式/段落
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '2px 4px' }}
                  onClick={onClearIncomingScreenshot}
                  aria-label="移除截图"
                >
                  <X size={13} />
                </button>
              </div>
            </div>
            <img
              src={incomingScreenshot}
              alt="框选阅读区域预览"
              style={{
                maxHeight: '140px',
                maxWidth: '100%',
                borderRadius: '4px',
                display: 'block',
              }}
            />
          </div>
        )}

        <label htmlFor="rescue-excerpt-input" className="field-label">
          {mode === 'mobile'
            ? '卡住的原文句子 / 术语（粘贴微信读书摘录自动识别书名）'
            : '卡住的原文句子 / 术语（在阅读页划词会自动同步到这里）'}
        </label>
        <textarea
          id="rescue-excerpt-input"
          className="textarea-control"
          rows={3}
          placeholder={
            mode === 'mobile'
              ? '在微信读书 App 复制或分享一段文字后粘贴到这里，或直接输入问题…'
              : '在左侧微信读书划选看不懂的段落，或直接在此粘贴句子、概念、公式…'
          }
          value={excerpt}
          onChange={(e) => setExcerpt(e.target.value)}
        />

        <div style={{ marginTop: '8px', marginBottom: '10px' }}>
          <input
            id="rescue-question-input"
            type="text"
            className="input-control"
            placeholder="可选：具体哪里别扭？（如：为什么这里非要加版本号？）"
            value={userQuestion}
            onChange={(e) => setUserQuestion(e.target.value)}
          />
        </div>

        <button
          id="btn-trigger-explain"
          type="button"
          className="btn btn-primary btn-full"
          disabled={loading}
          onClick={() => handleExplain()}
        >
          <Sparkles size={14} />
          {loading ? '正在结合本章上下文三层拆解…' : '三层降维拆解（类比 + 补前提 + 精讲）'}
        </button>
      </section>

      {error && <div className="inline-notice inline-notice-error">{error}</div>}

      {/* History Drawer */}
      {showHistory && history.length > 0 && (
        <section className="surface-card">
          <div className="section-eyebrow">
            <span>本书已攻克卡点</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '180px', overflowY: 'auto' }}>
            {history.map((item) => (
              <button
                key={item.id}
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ justifyContent: 'space-between', textAlign: 'left', width: '100%' }}
                onClick={() => {
                  setActiveSession(item);
                  setShowHistory(false);
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {item.breakdown.keyTerms.join(' · ') || item.excerpt.slice(0, 26)}
                </span>
                <span style={{ fontSize: '12px', color: 'var(--text-muted)', flexShrink: 0 }}>
                  {item.chapterTitle.slice(0, 10)}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Active Three-Layer Breakdown */}
      {activeSession && (
        <>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
              padding: '0 2px',
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
              {activeSession.breakdown.keyTerms.map((term, i) => (
                <span key={i} className="sp-source-tag">
                  #{term}
                </span>
              ))}
            </div>
            <button
              id="btn-save-rescue-card"
              type="button"
              className={`btn ${activeSession.savedToCardId ? 'btn-ghost' : 'btn-secondary'} btn-sm`}
              disabled={Boolean(activeSession.savedToCardId)}
              onClick={() => handleSaveAsCard(activeSession)}
            >
              {activeSession.savedToCardId ? (
                <>
                  <Check size={13} />
                  已存入卡片箱
                </>
              ) : (
                <>
                  <BookmarkPlus size={13} />
                  沉淀为知识卡
                </>
              )}
            </button>
          </div>

          <section className="layer-stack">
            <div className="layer-item">
              <span className="layer-tag layer-tag-amber">
                <Lightbulb size={12} />
                第一层 · 直觉类比（秒懂它是什么）
              </span>
              <MarkdownView content={activeSession.breakdown.intuitionAnalogy} />
            </div>

            <div className="layer-item">
              <span className="layer-tag layer-tag-slate">
                第二层 · 隐含前提补丁（作者默认你懂的背景）
              </span>
              <MarkdownView content={activeSession.breakdown.hiddenPrerequisite} />
            </div>

            <div className="layer-item">
              <span className="layer-tag layer-tag-sage">
                第三层 · 结合本章严谨精讲
              </span>
              <MarkdownView content={activeSession.breakdown.rigorousBreakdown} />
            </div>
          </section>

          {/* Socratic Check & Multi-turn Follow-up */}
          <section className="surface-card">
            <div className="section-eyebrow">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <MessageSquareMore size={13} />
                苏格拉底自检与追问
              </span>
            </div>
            <div className="quote-excerpt" style={{ marginBottom: '10px' }}>
              <MarkdownView content={activeSession.breakdown.socraticCheckQuestion} />
            </div>

            {activeSession.messages.length > 0 && (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  marginBottom: '10px',
                }}
              >
                {activeSession.messages.map((msg) => (
                  <div
                    key={msg.id}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 'var(--radius-sm)',
                      backgroundColor:
                        msg.role === 'user' ? 'var(--accent-amber-soft)' : 'var(--bg-subtle)',
                      fontSize: '13px',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '12px',
                        fontWeight: 600,
                        color: 'var(--text-muted)',
                        marginBottom: '3px',
                      }}
                    >
                      {msg.role === 'user' ? '我的推演 / 追问' : '伴读教练'}
                    </div>
                    <MarkdownView content={msg.content} />
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', gap: '6px' }}>
              <input
                id="socratic-reply-input"
                type="text"
                className="input-control"
                placeholder="试着用大白话回答上面的反问，或继续追问细节…"
                value={replyInput}
                onChange={(e) => setReplyInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendFollowUp();
                  }
                }}
              />
              <button
                id="btn-send-socratic"
                type="button"
                className="btn btn-primary"
                disabled={chatLoading || !replyInput.trim()}
                onClick={handleSendFollowUp}
                aria-label="发送追问"
              >
                <Send size={14} />
              </button>
            </div>
          </section>
        </>
      )}

      {showCropModal && incomingScreenshot && (
        <ImageCropModal
          imageDataUrl={incomingScreenshot}
          onConfirm={(cropped) => {
            onSetScreenshot?.(cropped);
            setShowCropModal(false);
            setCaptureNotice('已裁剪选中公式/段落区域');
          }}
          onCancel={() => setShowCropModal(false)}
        />
      )}
    </div>
  );
}
