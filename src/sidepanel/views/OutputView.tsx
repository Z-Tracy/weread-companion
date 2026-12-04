import {
  BookmarkPlus,
  Check,
  CheckCircle2,
  HelpCircle,
  PenLine,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { evaluateFeynmanAnswer, generateFeynmanChallenge } from '../../services/llm';
import { storage } from '../../shared/storage';
import type {
  FeynmanChallenge,
  KnowledgeCard,
  LLMSettings,
  PageContext,
} from '../../shared/types';
import { MarkdownView } from '../components/MarkdownView';

interface OutputViewProps {
  context: PageContext;
  settings: LLMSettings;
  onCardsChanged: () => void;
}

export function OutputView({ context, settings, onCardsChanged }: OutputViewProps) {
  const [promptType, setPromptType] = useState<'feynman_explain' | 'scenario_transfer'>(
    'feynman_explain',
  );
  const [challenge, setChallenge] = useState<FeynmanChallenge | null>(null);
  const [answerText, setAnswerText] = useState('');
  const [showHint, setShowHint] = useState(false);

  const [generating, setGenerating] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    storage.listChallenges(context.bookId).then((items) => {
      const sameChapter = items.find((c) => c.chapterId === context.chapterId);
      if (sameChapter) {
        setChallenge(sameChapter);
        setAnswerText(sameChapter.userAnswer || '');
      } else {
        setChallenge(null);
        setAnswerText('');
      }
    });
  }, [context.bookId, context.chapterId]);

  const handleGenerateQuestion = async () => {
    setGenerating(true);
    setError(null);
    setShowHint(false);
    try {
      const rescues = await storage.listRescues(context.bookId);
      const chapterRescues = rescues.filter((r) => r.chapterId === context.chapterId);
      const next = await generateFeynmanChallenge(
        settings,
        context,
        chapterRescues.length > 0 ? chapterRescues : rescues,
        promptType,
      );
      await storage.saveChallenge(next);
      setChallenge(next);
      setAnswerText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : '生成检验题失败');
    } finally {
      setGenerating(false);
    }
  };

  const handleSubmitAnswer = async () => {
    if (!challenge || !answerText.trim()) return;
    setEvaluating(true);
    setError(null);
    try {
      const evaluation = await evaluateFeynmanAnswer(
        settings,
        challenge,
        answerText.trim(),
        context.chapterExcerpt,
      );
      const updated: FeynmanChallenge = {
        ...challenge,
        userAnswer: answerText.trim(),
        evaluation,
      };
      await storage.saveChallenge(updated);
      setChallenge(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : '批改失败');
    } finally {
      setEvaluating(false);
    }
  };

  const handleSaveChallengeCard = async () => {
    if (!challenge || !challenge.evaluation || challenge.savedToCardId) return;
    const cardId = `card_feynman_${Date.now()}`;
    const card: KnowledgeCard = {
      id: cardId,
      bookId: challenge.bookId,
      bookTitle: challenge.bookTitle,
      chapterId: challenge.chapterId,
      chapterTitle: challenge.chapterTitle,
      sourceType: 'feynman',
      conceptTitle:
        challenge.targetConcepts.slice(0, 2).join(' · ') || `${challenge.chapterTitle} 费曼复述`,
      structuredNote: `**我的输出总结**：\n${challenge.userAnswer}\n\n**凝练参考表达**：\n${challenge.evaluation.refinedModelAnswer}`,
      recallPrompt: challenge.question,
      referenceAnswer: challenge.evaluation.refinedModelAnswer,
      tags: challenge.targetConcepts,
      easeFactor: 2.5,
      intervalDays: challenge.evaluation.score >= 80 ? 3 : 1,
      repetitions: 1,
      nextReviewAt:
        Date.now() + (challenge.evaluation.score >= 80 ? 3 : 1) * 24 * 60 * 60 * 1000,
      createdAt: Date.now(),
    };
    await storage.saveCard(card);
    const updated: FeynmanChallenge = { ...challenge, savedToCardId: cardId };
    await storage.saveChallenge(updated);
    setChallenge(updated);
    onCardsChanged();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <section className="surface-card">
        <div className="section-eyebrow">
          <span>读后 2 分钟主动输出检验</span>
        </div>
        <p style={{ margin: '0 0 10px', fontSize: '12.5px', color: 'var(--text-secondary)' }}>
          解决「划线很多却收获寥寥」最有效的方法：合上原文，用自己的大白话讲出因果权衡，由 AI 帮你挑出理解盲区。
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', marginBottom: '10px' }}>
          <button
            id="btn-mode-feynman"
            type="button"
            className={`btn btn-sm ${promptType === 'feynman_explain' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setPromptType('feynman_explain')}
          >
            费曼大白话复述
          </button>
          <button
            id="btn-mode-transfer"
            type="button"
            className={`btn btn-sm ${promptType === 'scenario_transfer' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setPromptType('scenario_transfer')}
          >
            工程实战迁移题
          </button>
        </div>

        <button
          id="btn-generate-challenge"
          type="button"
          className={`btn ${challenge ? 'btn-secondary' : 'btn-primary'} btn-full`}
          disabled={generating}
          onClick={handleGenerateQuestion}
        >
          <RefreshCw size={14} />
          {generating
            ? '正在结合本章与你的卡点出题…'
            : challenge
              ? '换一道本章输出挑战题'
              : '生成本章 1 题输出检验'}
        </button>
      </section>

      {error && <div className="inline-notice inline-notice-error">{error}</div>}

      {challenge && (
        <section className="surface-card">
          <div className="section-eyebrow">
            <span>
              {challenge.promptType === 'feynman_explain' ? '费曼复述挑战' : '场景迁移挑战'}
            </span>
            {challenge.hint && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ padding: '2px 6px', fontSize: '11.5px' }}
                onClick={() => setShowHint((v) => !v)}
              >
                <HelpCircle size={12} />
                {showHint ? '隐藏提示' : '没思路？看脚手架'}
              </button>
            )}
          </div>

          <div className="quote-excerpt" style={{ marginBottom: '10px' }}>
            <MarkdownView content={challenge.question} />
          </div>

          {showHint && challenge.hint && (
            <div className="inline-notice inline-notice-info" style={{ marginBottom: '10px' }}>
              <span>{challenge.hint}</span>
            </div>
          )}

          <label htmlFor="feynman-answer-textarea" className="field-label">
            用你自己的话作答（不必追求术语完美，重点讲清“为什么”）：
          </label>
          <textarea
            id="feynman-answer-textarea"
            className="textarea-control"
            rows={4}
            placeholder="例如：这个机制本质上是为了防止……，它通过……做到了这一点，代价是……"
            value={answerText}
            onChange={(e) => setAnswerText(e.target.value)}
          />

          <button
            id="btn-evaluate-answer"
            type="button"
            className="btn btn-primary btn-full"
            style={{ marginTop: '10px' }}
            disabled={evaluating || !answerText.trim()}
            onClick={handleSubmitAnswer}
          >
            <PenLine size={14} />
            {evaluating ? '正在对照原文评估逻辑盲区…' : '提交输出并获取 AI 纠偏'}
          </button>
        </section>
      )}

      {challenge?.evaluation && (
        <section className="layer-stack">
          <div className="layer-item">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '6px',
              }}
            >
              <span className="layer-tag layer-tag-sage">
                <CheckCircle2 size={12} />
                内化评估得分：{challenge.evaluation.score} / 100
              </span>
              <button
                id="btn-save-challenge-card"
                type="button"
                className={`btn ${challenge.savedToCardId ? 'btn-ghost' : 'btn-secondary'} btn-sm`}
                disabled={Boolean(challenge.savedToCardId)}
                onClick={handleSaveChallengeCard}
              >
                {challenge.savedToCardId ? (
                  <>
                    <Check size={13} />
                    已入卡片箱
                  </>
                ) : (
                  <>
                    <BookmarkPlus size={13} />
                    收入复习卡
                  </>
                )}
              </button>
            </div>
            <p style={{ margin: 0, fontSize: '13px', color: 'var(--text-secondary)' }}>
              {challenge.evaluation.encouragement}
            </p>
          </div>

          {challenge.evaluation.accuratePoints.length > 0 && (
            <div className="layer-item">
              <span className="layer-tag layer-tag-sage">理解到位之处</span>
              <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '13px' }}>
                {challenge.evaluation.accuratePoints.map((pt, i) => (
                  <li key={i} style={{ marginBottom: '4px' }}>
                    <MarkdownView content={pt} />
                  </li>
                ))}
              </ul>
            </div>
          )}

          {challenge.evaluation.blindSpots.length > 0 && (
            <div className="layer-item">
              <span className="layer-tag layer-tag-amber">
                <Sparkles size={12} />
                值得补全的边界与盲区
              </span>
              <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '13px' }}>
                {challenge.evaluation.blindSpots.map((bs, i) => (
                  <li key={i} style={{ marginBottom: '4px' }}>
                    <MarkdownView content={bs} />
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="layer-item">
            <span className="layer-tag layer-tag-slate">凝练参考表达</span>
            <MarkdownView content={challenge.evaluation.refinedModelAnswer} />
          </div>
        </section>
      )}
    </div>
  );
}
