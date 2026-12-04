import type {
  ChapterGps,
  FeynmanChallenge,
  FeynmanEvaluation,
  LLMSettings,
  PageContext,
  RescueSession,
  ThreeLayerBreakdown,
} from '../shared/types';

function extractJsonObject<T>(raw: string): T {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as T;
    }
    throw new Error('模型返回格式无法解析为 JSON，请重试或检查模型配置。');
  }
}

interface ChatInput {
  systemPrompt: string;
  userPrompt: string;
  imageDataUrl?: string;
  jsonMode?: boolean;
}

function isMockMode(settings: LLMSettings): boolean {
  return settings.preset === 'mock' || (!settings.apiKey && settings.preset !== 'ollama');
}

async function callRemoteLLM(settings: LLMSettings, input: ChatInput): Promise<string> {
  if (settings.preset === 'gemini') {
    const modelName = input.imageDataUrl
      ? settings.visionModel || settings.model
      : settings.model;
    const base = settings.baseUrl.replace(/\/+$/, '');
    const url = `${base}/models/${modelName}:generateContent?key=${encodeURIComponent(settings.apiKey)}`;

    const parts: Array<Record<string, unknown>> = [{ text: input.userPrompt }];
    if (input.imageDataUrl) {
      const match = input.imageDataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
      if (match) {
        parts.push({
          inline_data: {
            mime_type: match[1],
            data: match[2],
          },
        });
      }
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: input.systemPrompt }] },
        contents: [{ role: 'user', parts }],
        generationConfig: input.jsonMode
          ? { responseMimeType: 'application/json', temperature: 0.35 }
          : { temperature: 0.45 },
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Gemini API 请求失败 (${res.status}): ${errText.slice(0, 180)}`);
    }
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      throw new Error('Gemini API 返回内容为空');
    }
    return text;
  }

  // OpenAI-Compatible Chat Completions
  const base = settings.baseUrl.replace(/\/+$/, '');
  const url = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
  const modelName = input.imageDataUrl
    ? settings.visionModel || settings.model
    : settings.model;

  const userContent = input.imageDataUrl
    ? [
        { type: 'text', text: input.userPrompt },
        { type: 'image_url', image_url: { url: input.imageDataUrl } },
      ]
    : input.userPrompt;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (settings.apiKey) {
    headers.Authorization = `Bearer ${settings.apiKey}`;
  }

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: modelName,
      temperature: 0.35,
      messages: [
        { role: 'system', content: input.systemPrompt },
        { role: 'user', content: userContent },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`LLM 接口请求失败 (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('LLM 接口未返回有效文本');
  }
  return content;
}

function pickKeyPhrases(text: string): string[] {
  const matches = text.match(
    /[A-Za-z][A-Za-z0-9_-]{2,}|[^在从对把将当与和由为于\s，。、“”「」（）()：:]{2,5}(?:算法|模型|机制|一致性|定理|复制|索引|事务|抽象|接口|协议|状态机|向量|分布)/g,
  );
  if (matches && matches.length > 0) {
    return Array.from(new Set(matches)).slice(0, 4);
  }
  return ['核心抽象', '约束权衡', '边界条件'];
}

export async function generateChapterGps(
  settings: LLMSettings,
  ctx: PageContext,
): Promise<ChapterGps> {
  const id = `${ctx.bookId}::${ctx.chapterId}`;

  if (isMockMode(settings)) {
    await new Promise((r) => setTimeout(r, 420));
    const tocSummary =
      ctx.toc.length > 1
        ? `位于全书 ${ctx.toc.length} 个章节脉络中，承接前置基础定义，并向后续工程落地章节过渡。`
        : `作为《${ctx.bookTitle}》的关键论述单元，负责建立核心机制的心智模型。`;
    const keywords = pickKeyPhrases(`${ctx.chapterTitle} ${ctx.chapterExcerpt}`);

    return {
      id,
      bookId: ctx.bookId,
      chapterId: ctx.chapterId,
      chapterTitle: ctx.chapterTitle,
      coreQuestion: `围绕「${ctx.chapterTitle}」，作者真正想解决的底层矛盾是什么？为什么直观朴素的做法会在规模化或异常边界下失效？`,
      bookPosition: tocSummary,
      prerequisites: [
        {
          concept: keywords[0] || '基础系统模型与假设',
          whyNeeded: '本章推导默认读者已知该概念的输入输出边界',
          quickRefresh: '无需纠结实现细枝末节，先明确它对外承诺的不变量（Invariant）是什么。',
        },
        {
          concept: keywords[1] || '代价与权衡（Trade-off）视角',
          whyNeeded: '避免把局部优化手段当成银弹',
          quickRefresh: '每看到一种新机制，先问它牺牲了延迟、吞吐还是实现复杂度。',
        },
      ],
      pitfalls: [
        '切忌一上来陷入证明细节或边缘参数，先抓住状态流转主干。',
        '注意区分“理想无故障假设下的流程”与“异常恢复分支”。',
      ],
      readingStrategy:
        '建议采用「两遍阅读法」：第一遍只看小标题、架构图与每节首尾段，在脑中画出数据/逻辑流向；第二遍再针对卡住的公式或协议步骤使用右侧「卡壳急救」逐点拆解。',
      keyTakeawaysPreview: [
        `理解「${ctx.chapterTitle}」试图解决的根本问题与适用前提`,
        `掌握核心机制（${keywords.slice(0, 2).join('、')}）的工作闭环`,
        '能够用自己的话对比它与替代方案的取舍边界',
      ],
      createdAt: Date.now(),
    };
  }

  const tocList = ctx.toc
    .slice(0, 25)
    .map((t) => `${'  '.repeat(Math.max(0, t.level - 1))}- ${t.title}${t.active ? ' [当前章节]' : ''}`)
    .join('\n');

  const systemPrompt = `你是一位精通专业技术与学术书籍伴读的认知教练。请根据书名、目录结构与当前章节正文片段，生成一份精炼、抓主线的「读前 1 分钟章节 GPS 导读」。
必须严格输出合法 JSON 对象，字段结构如下：
{
  "coreQuestion": "一句话点透本章到底要解决什么核心问题/底层矛盾",
  "bookPosition": "本章在全书知识树中的承上启下定位",
  "prerequisites": [
    { "concept": "前置概念名", "whyNeeded": "为什么读本章需要它", "quickRefresh": "一句话极速唤醒解释" }
  ],
  "pitfalls": ["阅读本章最容易迷失或误解的坑点1", "坑点2"],
  "readingStrategy": "针对本章内容特点的具体阅读抓大放小建议",
  "keyTakeawaysPreview": ["读完本章后应带走的核心收获1", "核心收获2", "核心收获3"]
}`;

  const userPrompt = `书名：《${ctx.bookTitle}》
当前章节：${ctx.chapterTitle}
全书目录参考：
${tocList || '（暂未提取到完整目录）'}

当前章节正文节选：
${ctx.chapterExcerpt.slice(0, 3200)}`;

  const raw = await callRemoteLLM(settings, {
    systemPrompt,
    userPrompt,
    jsonMode: true,
  });

  const parsed = extractJsonObject<Omit<ChapterGps, 'id' | 'bookId' | 'chapterId' | 'chapterTitle' | 'createdAt'>>(raw);
  return {
    id,
    bookId: ctx.bookId,
    chapterId: ctx.chapterId,
    chapterTitle: ctx.chapterTitle,
    coreQuestion: parsed.coreQuestion || '',
    bookPosition: parsed.bookPosition || '',
    prerequisites: Array.isArray(parsed.prerequisites) ? parsed.prerequisites : [],
    pitfalls: Array.isArray(parsed.pitfalls) ? parsed.pitfalls : [],
    readingStrategy: parsed.readingStrategy || '',
    keyTakeawaysPreview: Array.isArray(parsed.keyTakeawaysPreview) ? parsed.keyTakeawaysPreview : [],
    createdAt: Date.now(),
  };
}

export async function explainStuckPoint(
  settings: LLMSettings,
  params: {
    ctx: PageContext;
    excerpt: string;
    userQuestion?: string;
    screenshotDataUrl?: string;
  },
): Promise<ThreeLayerBreakdown> {
  const { ctx, excerpt, userQuestion, screenshotDataUrl } = params;

  if (isMockMode(settings)) {
    await new Promise((r) => setTimeout(r, 480));
    const snippet = excerpt.trim() || (screenshotDataUrl ? '框选截图中的公式/架构图区域' : ctx.chapterTitle);
    const shortFocus = snippet.length > 48 ? `${snippet.slice(0, 48)}…` : snippet;
    const terms = pickKeyPhrases(`${snippet} ${ctx.chapterTitle}`);

    return {
      intuitionAnalogy: `可以把「${shortFocus}」想象成**多人协作编辑同一份账本时的“版本号封条”**：任何人想改写状态前，必须先核对自己的封条号不落后于当前最新封条，否则旧指令就会被礼貌拦截，防止旧消息覆盖新决议。`,
      hiddenPrerequisite: `作者在这里默认跳过了一个关键前提：**网络延迟异步不可靠且节点随时可能暂停（如 GC 停顿或网络分区）**。如果假设时钟绝对同步、通信瞬间送达，这段复杂的约束根本不需要存在。`,
      rigorousBreakdown: `结合《${ctx.bookTitle}》「${ctx.chapterTitle}」的上下文，这段论述的严谨逻辑链分为三步：\n1. **输入约束**：识别出并发冲突或抽象边界（${terms.join(' / ')}）；\n2. **核心不变量**：通过显式的单调递增任期/版本或数学约束，把无序状态收敛为可判定的偏序/全序关系；\n3. **工程代价**：用一次额外的确认往返（或写入放大）换取故障切换后的确定性正确。${userQuestion ? `\n\n针对你的追问「${userQuestion}」：关键在于区分“提议阶段”与“提交生效阶段”，只有多数派落盘确认后状态才对外可见。` : ''}`,
      socraticCheckQuestion: `试着先不看原文推演一下：如果去掉这段里最核心的校验步骤，当一个刚从断网中恢复的“旧主节点”突然发来写入请求时，系统会发生什么具体灾难？`,
      keyTerms: terms,
    };
  }

  const systemPrompt = `你是一位擅长拆解硬核专业书籍的导师。读者在阅读时遇到了卡壳段落或公式图表截图。
请结合书籍章节上下文，用「三层降维拆解法」帮读者彻底打通理解，并抛出 1 个苏格拉底式自检反问。
如果有数学公式请使用标准 LaTeX（行内 $...$，独立公式 $$...$$）。
必须严格输出 JSON 对象：
{
  "intuitionAnalogy": "直觉类比层：用日常生活或直观工程场景打比方，一眼看懂本质",
  "hiddenPrerequisite": "隐含前提补丁：指出作者默认读者懂了、但没明说的背景假设或前置概念",
  "rigorousBreakdown": "原文严谨精讲：结合当前章节语境，拆解因果链条、公式变量含义或算法步骤（支持 Markdown 与 LaTeX）",
  "socraticCheckQuestion": "苏格拉底反问：提 1 个具体的边界/推演小问题，检验读者是否真懂了",
  "keyTerms": ["核心术语1", "核心术语2"]
}`;

  const userPrompt = `书名：《${ctx.bookTitle}》
当前章节：${ctx.chapterTitle}
章节上下文参考：
${ctx.chapterExcerpt.slice(0, 2200)}

读者卡住的原文/区域：
${excerpt || '（请重点解读附带的框选截图内容）'}
${userQuestion ? `\n读者补充的具体疑惑：${userQuestion}` : ''}`;

  const raw = await callRemoteLLM(settings, {
    systemPrompt,
    userPrompt,
    imageDataUrl: screenshotDataUrl,
    jsonMode: true,
  });

  const parsed = extractJsonObject<ThreeLayerBreakdown>(raw);
  return {
    intuitionAnalogy: parsed.intuitionAnalogy || '',
    hiddenPrerequisite: parsed.hiddenPrerequisite || '',
    rigorousBreakdown: parsed.rigorousBreakdown || '',
    socraticCheckQuestion: parsed.socraticCheckQuestion || '',
    keyTerms: Array.isArray(parsed.keyTerms) ? parsed.keyTerms : [],
  };
}

export async function continueSocraticChat(
  settings: LLMSettings,
  session: RescueSession,
  userReply: string,
): Promise<string> {
  if (isMockMode(settings)) {
    await new Promise((r) => setTimeout(r, 380));
    return `你的推演抓住了要害！顺着你说的「${userReply.slice(0, 32)}${userReply.length > 32 ? '…' : ''}」再往前推半步：\n\n- **准确之处**：你已经意识到不能只看单个节点的局部视角，而必须依赖全局单调条件。\n- **补充边界**：如果此时恰好发生网络抖动导致确认包丢失，客户端重试时还需要配合**幂等标识（Idempotency Key）**才能避免重复执行。\n\n觉得这个卡点已经通透的话，可以点击右上角「沉淀为知识卡」锁住收获。`;
  }

  const historyText = session.messages
    .map((m) => `${m.role === 'user' ? '读者' : '导师'}：${m.content}`)
    .join('\n');

  const systemPrompt = `你是一位温和而敏锐的苏格拉底式技术伴读教练。读者正在围绕书中卡壳点回答你的自检问题或继续追问。
请先肯定读者理解正确的部分，再精准指出任何隐含漏洞或边界情况，保持简洁凝练（150~280字以内，支持 Markdown 与 LaTeX）。`;

  const userPrompt = `书名：《${session.bookTitle}》（${session.chapterTitle}）
卡点原文：${session.excerpt}
此前拆解要点：${session.breakdown.rigorousBreakdown}
此前苏格拉底提问：${session.breakdown.socraticCheckQuestion}
${historyText ? `\n历史对话：\n${historyText}` : ''}

读者最新发言：${userReply}`;

  return callRemoteLLM(settings, {
    systemPrompt,
    userPrompt,
    jsonMode: false,
  });
}

export async function generateFeynmanChallenge(
  settings: LLMSettings,
  ctx: PageContext,
  recentRescues: RescueSession[],
  promptType: 'feynman_explain' | 'scenario_transfer',
): Promise<FeynmanChallenge> {
  const rescueContext = recentRescues
    .slice(0, 3)
    .map((r) => `- 卡点：${r.excerpt.slice(0, 100)}（关键词：${r.breakdown.keyTerms.join('、')}）`)
    .join('\n');

  if (isMockMode(settings)) {
    await new Promise((r) => setTimeout(r, 400));
    const terms = pickKeyPhrases(`${ctx.chapterTitle} ${ctx.chapterExcerpt}`);
    const isFeynman = promptType === 'feynman_explain';

    return {
      id: `ch_${Date.now()}`,
      bookId: ctx.bookId,
      bookTitle: ctx.bookTitle,
      chapterId: ctx.chapterId,
      chapterTitle: ctx.chapterTitle,
      promptType,
      question: isFeynman
        ? `假设你要向一位刚入行的同事用 3 句话讲清楚「${ctx.chapterTitle}」里最核心的设计机制（不准直接照搬书本定义），你会怎么解释它“解决了什么麻烦”以及“付出了什么代价”？`
        : `【实战迁移】假设你正在设计一个高并发业务系统，直接套用本章「${ctx.chapterTitle}」里的方案。当遇到跨机房高延迟或流量突刺时，哪一步最可能成为瓶颈？你会如何做工程折中？`,
      hint: `提示：试着围绕「${terms.slice(0, 2).join('」与「')}」之间的制约关系组织语言，不用追求措辞完美，先用大白话说出因果链。`,
      targetConcepts: terms,
      createdAt: Date.now(),
    };
  }

  const systemPrompt = `你是专业书籍「主动输出内化教练」。请结合读者当前所读章节以及他刚刚提问过的卡壳点，生成 1 道高价值的检验题，逼读者把被动输入转化为主动输出。
题型类型：${
    promptType === 'feynman_explain'
      ? '费曼大白话复述题（要求向非专家讲清机制因果与权衡）'
      : '工程/实战场景迁移题（给出具体故障或设计约束场景，要求运用本章原理解题）'
  }
严格返回 JSON：
{
  "question": "具体、有代入感的挑战问题（80~140字）",
  "hint": "思考脚手架提示（不剧透答案，只提示从哪两个维度切入）",
  "targetConcepts": ["考察概念1", "考察概念2"]
}`;

  const userPrompt = `书名：《${ctx.bookTitle}》
当前章节：${ctx.chapterTitle}
本章正文摘要：
${ctx.chapterExcerpt.slice(0, 2500)}

读者在本章曾卡壳提问过的重点：
${rescueContext || '（暂无历史卡点，请聚焦本章核心主干命题）'}`;

  const raw = await callRemoteLLM(settings, {
    systemPrompt,
    userPrompt,
    jsonMode: true,
  });

  const parsed = extractJsonObject<{ question: string; hint: string; targetConcepts: string[] }>(raw);
  return {
    id: `ch_${Date.now()}`,
    bookId: ctx.bookId,
    bookTitle: ctx.bookTitle,
    chapterId: ctx.chapterId,
    chapterTitle: ctx.chapterTitle,
    promptType,
    question: parsed.question || '',
    hint: parsed.hint || '',
    targetConcepts: Array.isArray(parsed.targetConcepts) ? parsed.targetConcepts : [],
    createdAt: Date.now(),
  };
}

export async function evaluateFeynmanAnswer(
  settings: LLMSettings,
  challenge: FeynmanChallenge,
  userAnswer: string,
  chapterExcerpt: string,
): Promise<FeynmanEvaluation> {
  if (isMockMode(settings)) {
    await new Promise((r) => setTimeout(r, 450));
    const len = userAnswer.trim().length;
    const score = len > 80 ? 86 : len > 35 ? 74 : 58;
    const suggestedRating = score >= 85 ? 'easy' : score >= 70 ? 'good' : 'hard';

    return {
      score,
      suggestedRating,
      accuratePoints: [
        '抓住了核心机制试图解决的主干问题，没有停留在表面名词背诵',
        `主动建立了「${challenge.targetConcepts[0] || '机制设计'}」与实际运行效果之间的因果联系`,
      ],
      blindSpots: [
        '还可以更明确地点出该方案成立的**边界条件/失效场景**（例如异常恢复或资源退化时的表现）',
        '对性能或复杂度代价（Trade-off）的量化描述可以再具体一层',
      ],
      refinedModelAnswer: `核心在于通过「${challenge.targetConcepts.join(' + ')}」将原本不确定的并发/复杂状态收敛为可验证的不变量：正常路径下用极小开销维持高吞吐，异常路径下宁可短暂拒绝写入也不破坏数据正确性。`,
      encouragement:
        score >= 75
          ? '输出质量很扎实！能用自己的话讲出取舍，说明这一章真正长进你的知识树里了。'
          : '很好的第一步输出！把上面补全的边界条件对照看一眼，记忆留存率会比单纯重读高出数倍。',
    };
  }

  const systemPrompt = `你是严谨而温暖的专业书伴读考官。请对照章节内容评估读者的费曼复述/场景迁移作答。
严格输出 JSON：
{
  "score": 82,
  "suggestedRating": "good",
  "accuratePoints": ["读者答对的亮点1", "亮点2"],
  "blindSpots": ["遗漏的关键边界条件或概念偏差1", "偏差2"],
  "refinedModelAnswer": "一段值得收入知识卡片的凝练参考答案（100字左右）",
  "encouragement": "一句简短真实的反馈总结"
}
注意 suggestedRating 只能取 "again" | "hard" | "good" | "easy" 之一。`;

  const userPrompt = `书名：《${challenge.bookTitle}》（${challenge.chapterTitle}）
考察问题：${challenge.question}
考察概念：${challenge.targetConcepts.join('、')}
章节原文参考：
${chapterExcerpt.slice(0, 2000)}

读者作答：
${userAnswer}`;

  const raw = await callRemoteLLM(settings, {
    systemPrompt,
    userPrompt,
    jsonMode: true,
  });

  const parsed = extractJsonObject<FeynmanEvaluation>(raw);
  const validRatings = new Set(['again', 'hard', 'good', 'easy']);
  return {
    score: typeof parsed.score === 'number' ? parsed.score : 75,
    suggestedRating: validRatings.has(parsed.suggestedRating) ? parsed.suggestedRating : 'good',
    accuratePoints: Array.isArray(parsed.accuratePoints) ? parsed.accuratePoints : [],
    blindSpots: Array.isArray(parsed.blindSpots) ? parsed.blindSpots : [],
    refinedModelAnswer: parsed.refinedModelAnswer || '',
    encouragement: parsed.encouragement || '',
  };
}

export async function testLLMConnection(settings: LLMSettings): Promise<string> {
  if (settings.preset === 'mock') {
    return '当前处于内置演示引擎模式，无需网络连接即可体验全部交互流程。';
  }
  const reply = await callRemoteLLM(settings, {
    systemPrompt: 'You are a helpful assistant.',
    userPrompt: '请仅回复「连接成功」四个字。',
    jsonMode: false,
  });
  return `连接正常，模型响应：${reply.trim().slice(0, 40)}`;
}
