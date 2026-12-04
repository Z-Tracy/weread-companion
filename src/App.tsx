import { BookOpenCheck, Crop, Monitor, Smartphone, Sparkles } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { MobileCompanionApp } from './mobile/MobileCompanionApp';
import { SidePanelApp } from './sidepanel/SidePanelApp';
import type { PageContext } from './shared/types';

interface SimChapter {
  id: string;
  title: string;
  level: number;
  paragraphs: string[];
  highlights: string[];
  formulaCaption: string;
  formulaLatexText: string;
}

const DEMO_CHAPTERS: SimChapter[] = [
  {
    id: 'ddia_ch9_1',
    title: '第 9 章 · 线性一致性与定序保证',
    level: 1,
    paragraphs: [
      '在分布式复制系统中，“最终一致性”只承诺如果停止向数据库写入新数据，经过一段不确定的时间后所有副本终将收敛到相同的值。然而在工程实践中，应用开发者往往会在不知不觉间假设系统具备更强的“线性一致性（Linearizability，亦称强一致性或原子一致性）”。',
      '线性一致性的基本思想非常简单：让一个分布式多副本系统表现得好像只有一个数据副本，而且所有的读写操作都是原子的。一旦某个客户端成功完成了写操作，所有后续发起读操作的客户端都必须能够立即看到刚刚写入的最新值，绝不允许出现“时间倒流”式的陈旧读取（Stale Read）。',
      '要注意将「线性一致性（Linearizability）」与「可串行化（Serializability）」严格区分开：可串行化是事务的隔离属性，保证多个事务并发执行的结果等价于某种串行顺序（哪怕该顺序与真实物理墙上时钟顺序不一致）；而线性一致性是针对单个对象读写的实时新鲜度（Recency Guarantee）约束。两者结合才构成严格可串行化（Strict Serializability）。',
    ],
    highlights: [
      '线性一致性让多副本系统表现得好像只有一个数据副本，一旦某个客户端完成写入，所有后续读取都必须看到最新值。',
      '可串行化是事务的多对象隔离属性，而线性一致性是单对象读写的实时新鲜度保证。',
    ],
    formulaCaption: '图 9-4 · 读写法定人数（Quorum）重叠判定条件（Canvas 渲染示例区）',
    formulaLatexText: 'w + r > n   (其中 n 为总副本数，w 为成功写入副本数，r 为读取查询副本数)',
  },
  {
    id: 'ddia_ch9_2',
    title: '9.2 · 共识算法：Fencing Token 与脑裂防护',
    level: 2,
    paragraphs: [
      '在主从架构或分布式锁服务中，一个极其隐蔽的陷阱是：获得租约（Lease）的主节点可能因为垃圾回收暂停（GC Pause）或操作系统线程调度延迟而停顿数秒。当它醒来时，租约早已过期且新主节点已经上任，但旧主节点自己并不知道租约失效，仍继续向存储服务发送写入指令。',
      '为了彻底根治这类“僵尸主节点”破坏数据的问题，仅靠客户端自查租约剩余时间是远远不够的（因为网络传输延迟无上限）。系统必须引入单调递增的「Fencing Token（栅栏令牌）」机制：锁服务每授予一次锁或选出新一任 Leader，就将任期号（Term / Epoch）递增 1；下游存储节点在执行写请求前强制校验令牌号，拒绝一切编号小于已见过最大令牌号的滞后写入。',
    ],
    highlights: [
      '仅靠客户端检查锁过期时间无法防止 GC 停顿导致的滞后写入，必须由资源服务端校验单调递增的 Fencing Token。',
    ],
    formulaCaption: '图 9-8 · 基于 Epoch / Term 单调栅栏令牌拦截滞后写入协议',
    formulaLatexText: 'AcceptWrite(req) ⟺ req.token ≥ maxSeenToken_storage',
  },
  {
    id: 'ddia_ch9_3',
    title: '9.3 · 两阶段提交（2PC）与全序广播等价性',
    level: 2,
    paragraphs: [
      '为什么共识算法（如 Paxos、Raft、Zab）在现代分布式架构中如此核心？因为从理论上可以证明，「全序广播（Total Order Broadcast）」与「共识问题」是严格等价的。全序广播要求满足两条性质：可靠交付（消息不丢）与严格全序交付（所有节点以完全相同的顺序看到每一条消息）。',
      '相比之下，传统的两阶段提交（2PC）之所以被称为“阻塞型原子提交协议”，是因为一旦协调者（Coordinator）在发出 Prepare 请求且参与者投出“赞成票”之后宕机，所有参与者都必须持有锁原地死等协调者恢复，既不能单方面回滚也不能单方面提交。',
    ],
    highlights: [
      '全序广播要求所有节点以完全一致的顺序交付消息，这在形式化上等价于多轮共识状态机复制。',
    ],
    formulaCaption: '图 9-11 · 状态机复制日志索引与任期单调性约束',
    formulaLatexText: 'LogMatching: (idx₁ = idx₂ ∧ term₁ = term₂) ⟹ prefix(Log₁, idx₁) = prefix(Log₂, idx₂)',
  },
];

function generateDiagramDataUrl(caption: string, equation: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = 760;
  canvas.height = 170;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#f3efe5';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#c6bfb0';
  ctx.lineWidth = 2;
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);

  ctx.fillStyle = '#6b6f6b';
  ctx.font = '600 13px system-ui, sans-serif';
  ctx.fillText(caption, 24, 42);

  ctx.fillStyle = '#1b1d1b';
  ctx.font = '700 15px monospace';
  ctx.fillText(equation, 24, 94);

  ctx.fillStyle = '#9a3412';
  ctx.font = '500 12px system-ui, sans-serif';
  ctx.fillText('WeRead Canvas Diagram / Formula Snapshot', 24, 138);

  return canvas.toDataURL('image/png');
}

export function App() {
  const [isNarrowScreen, setIsNarrowScreen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 768px)').matches : false,
  );
  const [forceMobilePreview, setForceMobilePreview] = useState(false);

  const [chapterIdx, setChapterIdx] = useState(0);
  const [selectedText, setSelectedText] = useState('');
  const [capturedDiagram, setCapturedDiagram] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 768px)');
    const onChange = (ev: MediaQueryListEvent) => setIsNarrowScreen(ev.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const chapter = DEMO_CHAPTERS[chapterIdx];

  const pageContext: PageContext = useMemo(
    () => ({
      source: 'simulator',
      url: `https://weread.qq.com/web/reader/ddia_demo#${chapter.id}`,
      bookId: 'weread_ddia_demo',
      bookTitle: '数据密集型应用系统设计（DDIA）',
      author: 'Martin Kleppmann',
      chapterId: chapter.id,
      chapterTitle: chapter.title,
      toc: DEMO_CHAPTERS.map((c, idx) => ({
        id: c.id,
        title: c.title,
        level: c.level,
        active: idx === chapterIdx,
      })),
      chapterExcerpt: `${chapter.paragraphs.join('\n\n')}\n\n${chapter.formulaCaption}: ${chapter.formulaLatexText}`,
      selectedText,
      highlights: chapter.highlights,
      capturedAt: Date.now(),
    }),
    [chapter, chapterIdx, selectedText],
  );

  // Automatic phone PWA entry when visiting root / on a mobile screen
  if (isNarrowScreen) {
    return <MobileCompanionApp />;
  }

  // Desktop toggle to inspect Mobile PWA layout
  if (forceMobilePreview) {
    return (
      <div className="mobile-desktop-preview">
        <div className="mobile-preview-bar">
          <span style={{ fontSize: '13px', fontWeight: 600 }}>
            手机端 PWA 预览模式（完整手机入口：/mobile.html）
          </span>
          <button
            id="btn-exit-mobile-preview"
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setForceMobilePreview(false)}
          >
            <Monitor size={13} />
            返回双栏演练台
          </button>
        </div>
        <div className="mobile-preview-frame">
          <MobileCompanionApp />
        </div>
      </div>
    );
  }

  const handleMouseUpSelection = () => {
    const sel = window.getSelection()?.toString().replace(/\s+/g, ' ').trim() || '';
    if (sel.length >= 3) {
      setSelectedText(sel);
    }
  };

  const handleSimulateDiagramSnip = () => {
    const url = generateDiagramDataUrl(chapter.formulaCaption, chapter.formulaLatexText);
    setCapturedDiagram(url);
    setSelectedText(`${chapter.formulaCaption}：${chapter.formulaLatexText}`);
  };

  return (
    <div className="workbench-layout">
      {/* Left Pane: Simulated WeRead Web Reader */}
      <section className="sim-reader-pane" aria-label="微信读书网页版模拟阅读区">
        <div className="sim-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <BookOpenCheck size={17} style={{ color: 'var(--accent-amber)', flexShrink: 0 }} />
            <span
              style={{
                fontWeight: 600,
                fontSize: '13.5px',
                color: '#222422',
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              微信读书伴读演练台
            </span>
            <span
              style={{
                fontSize: '12px',
                color: '#6e736f',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              划选段落或框选公式，体验右侧伴读侧边栏
            </span>
          </div>

          <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
            <button
              id="btn-preview-mobile-pwa"
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setForceMobilePreview(true)}
            >
              <Smartphone size={13} />
              预览手机 PWA 模式
            </button>
            {DEMO_CHAPTERS.map((ch, idx) => (
              <button
                key={ch.id}
                id={`sim-chapter-btn-${idx}`}
                type="button"
                className={`btn btn-sm ${idx === chapterIdx ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => {
                  setChapterIdx(idx);
                  setSelectedText('');
                  setCapturedDiagram(undefined);
                }}
              >
                章节 {idx + 1}
              </button>
            ))}
          </div>
        </div>

        <div className="sim-reader-scroll" onMouseUp={handleMouseUpSelection}>
          <article className="sim-paper-page">
            <h2>{chapter.title}</h2>

            {chapter.paragraphs.map((para, idx) => {
              const hl = chapter.highlights.find((h) => para.includes(h.slice(0, 14)));
              return (
                <p key={idx}>
                  {para}
                  {hl && idx === 0 && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{
                        marginLeft: '6px',
                        fontFamily: 'var(--font-sans)',
                        color: 'var(--accent-amber)',
                        verticalAlign: 'baseline',
                      }}
                      onClick={() => setSelectedText(para)}
                    >
                      <Sparkles size={12} />
                      点击送入右侧拆解
                    </button>
                  )}
                </p>
              );
            })}

            {/* Simulated Canvas Formula / Architecture Diagram Block */}
            <div className="sim-formula-box">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  marginBottom: '8px',
                }}
              >
                <span style={{ fontSize: '12px', fontWeight: 600, color: '#5c615d' }}>
                  {chapter.formulaCaption}
                </span>
                <button
                  id="sim-btn-snip-formula"
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleSimulateDiagramSnip}
                >
                  <Crop size={12} />
                  模拟框选截图解读此图
                </button>
              </div>
              <div
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: '15px',
                  fontWeight: 600,
                  padding: '10px 12px',
                  backgroundColor: '#fcfbf8',
                  borderRadius: '6px',
                  color: '#1b1d1b',
                }}
              >
                {chapter.formulaLatexText}
              </div>
            </div>

            <div
              style={{
                marginTop: '24px',
                padding: '12px 14px',
                borderRadius: '8px',
                backgroundColor: '#efeae0',
                fontFamily: 'var(--font-sans)',
                fontSize: '12.5px',
                color: '#525753',
              }}
            >
              <strong>本页已有微信读书划线（可在右侧「卡片箱 → 抓本页划线」一键导入）：</strong>
              <ul style={{ margin: '6px 0 0', paddingLeft: '18px' }}>
                {chapter.highlights.map((h, i) => (
                  <li key={i} className="sim-underline" onClick={() => setSelectedText(h)}>
                    {h}
                  </li>
                ))}
              </ul>
            </div>
          </article>
        </div>
      </section>

      {/* Right Pane: Exact Chrome Extension Side Panel */}
      <aside className="sp-side-dock" aria-label="知脉 Chrome 侧边栏伴读工作台">
        <SidePanelApp
          externalContext={pageContext}
          externalSelection={selectedText}
          externalScreenshot={capturedDiagram}
          onClearExternalScreenshot={() => setCapturedDiagram(undefined)}
          onRequestExternalSnip={handleSimulateDiagramSnip}
        />
      </aside>
    </div>
  );
}

export default App;
