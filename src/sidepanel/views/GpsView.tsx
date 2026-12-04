import { Compass, ListTree, RefreshCw, Sparkles, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { generateChapterGps } from '../../services/llm';
import { storage } from '../../shared/storage';
import type { ChapterGps, LLMSettings, PageContext } from '../../shared/types';
import { MarkdownView } from '../components/MarkdownView';

interface GpsViewProps {
  context: PageContext;
  settings: LLMSettings;
  onJumpToRescueWithText?: (text: string) => void;
}

export function GpsView({ context, settings, onJumpToRescueWithText }: GpsViewProps) {
  const [gps, setGps] = useState<ChapterGps | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showToc, setShowToc] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    storage.getChapterGps(context.bookId, context.chapterId).then((cached) => {
      if (!cancelled) {
        setGps(cached ?? null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [context.bookId, context.chapterId]);

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    try {
      const generated = await generateChapterGps(settings, context);
      await storage.saveGps(generated);
      setGps(generated);
    } catch (err) {
      setError(err instanceof Error ? err.message : '生成章节导读失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {/* Forest View / TOC Anchor */}
      <section className="surface-card">
        <div className="section-eyebrow">
          <span>全书森林坐标</span>
          {context.toc.length > 0 && (
            <button
              id="btn-toggle-toc"
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setShowToc((v) => !v)}
            >
              <ListTree size={13} />
              {showToc ? '收起目录' : `目录 (${context.toc.length})`}
            </button>
          )}
        </div>
        <h2 className="section-heading">{context.chapterTitle}</h2>
        <p style={{ margin: '0 0 10px', fontSize: '12.5px', color: 'var(--text-secondary)' }}>
          读专业书最忌一头扎进局部公式细节。花 60 秒明确本章要解决的根本矛盾与前置假设，阅读效率通常能翻倍。
        </p>

        {showToc && context.toc.length > 0 && (
          <ul className="toc-list" style={{ marginBottom: '10px' }}>
            {context.toc.map((item) => (
              <li
                key={item.id}
                className="toc-item"
                data-active={item.active || item.title === context.chapterTitle ? 'true' : 'false'}
                style={{ paddingLeft: `${8 + Math.max(0, item.level - 1) * 12}px` }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {item.title}
                </span>
                {(item.active || item.title === context.chapterTitle) && (
                  <span style={{ fontSize: '11px', flexShrink: 0 }}>当前章</span>
                )}
              </li>
            ))}
          </ul>
        )}

        <button
          id="btn-generate-gps"
          type="button"
          className={`btn ${gps ? 'btn-secondary' : 'btn-primary'} btn-full`}
          disabled={loading}
          onClick={handleGenerate}
        >
          {loading ? (
            <>
              <RefreshCw size={14} className="spin" />
              正在提炼本章脉络与前置概念…
            </>
          ) : gps ? (
            <>
              <RefreshCw size={14} />
              重新生成本章 GPS 导读
            </>
          ) : (
            <>
              <Compass size={15} />
              生成读前 1 分钟章节 GPS
            </>
          )}
        </button>
      </section>

      {error && <div className="inline-notice inline-notice-error">{error}</div>}

      {gps && (
        <>
          {/* Core Question & Position */}
          <section className="layer-stack">
            <div className="layer-item">
              <span className="layer-tag layer-tag-amber">
                <Sparkles size={12} />
                核心靶心问题
              </span>
              <MarkdownView content={gps.coreQuestion} />
            </div>

            <div className="layer-item">
              <span className="layer-tag layer-tag-slate">全书脉络定位</span>
              <MarkdownView content={gps.bookPosition} />
            </div>

            <div className="layer-item">
              <span className="layer-tag layer-tag-sage">抓大放小阅读策略</span>
              <MarkdownView content={gps.readingStrategy} />
            </div>
          </section>

          {/* Prerequisites */}
          {gps.prerequisites.length > 0 && (
            <section className="surface-card">
              <div className="section-eyebrow">
                <span>隐含前置知识体检</span>
                <span style={{ fontWeight: 400, textTransform: 'none' }}>点击概念可进一步拆解</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {gps.prerequisites.map((pre, idx) => (
                  <div
                    key={idx}
                    style={{
                      padding: '9px 11px',
                      borderRadius: 'var(--radius-sm)',
                      backgroundColor: 'var(--bg-subtle)',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        marginBottom: '3px',
                      }}
                    >
                      <strong style={{ fontSize: '13px' }}>{pre.concept}</strong>
                      {onJumpToRescueWithText && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: '2px 6px', fontSize: '11px' }}
                          onClick={() =>
                            onJumpToRescueWithText(`请帮我快速补课前置概念：「${pre.concept}」，以及它在「${context.chapterTitle}」中的作用。`)
                          }
                        >
                          没底？去补课 →
                        </button>
                      )}
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '3px' }}>
                      作用：{pre.whyNeeded}
                    </div>
                    <div style={{ fontSize: '12.5px', color: 'var(--text-primary)' }}>
                      {pre.quickRefresh}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Pitfalls & Takeaways */}
          <section className="surface-card">
            {gps.pitfalls.length > 0 && (
              <div style={{ marginBottom: gps.keyTakeawaysPreview.length > 0 ? '12px' : 0 }}>
                <div className="section-eyebrow">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <TriangleAlert size={12} />
                    常见迷失坑点预警
                  </span>
                </div>
                <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '13px' }}>
                  {gps.pitfalls.map((p, idx) => (
                    <li key={idx} style={{ marginBottom: '4px' }}>
                      {p}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {gps.keyTakeawaysPreview.length > 0 && (
              <div>
                <div className="section-eyebrow">
                  <span>读完本章应带走的收获</span>
                </div>
                <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '13px' }}>
                  {gps.keyTakeawaysPreview.map((item, idx) => (
                    <li key={idx} style={{ marginBottom: '4px' }}>
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
