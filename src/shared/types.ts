export type SiteSource = 'weread' | 'generic' | 'simulator' | 'mobile';

export interface BookProfile {
  bookId: string;
  bookTitle: string;
  author?: string;
  currentChapterId: string;
  currentChapterTitle: string;
  chapterExcerpt?: string;
  lastReadAt: number;
}

export interface TocItem {
  id: string;
  title: string;
  level: number;
  active?: boolean;
}

export interface PageContext {
  source: SiteSource;
  url: string;
  bookId: string;
  bookTitle: string;
  author?: string;
  chapterId: string;
  chapterTitle: string;
  toc: TocItem[];
  chapterExcerpt: string;
  selectedText: string;
  highlights: string[];
  capturedAt: number;
}

export interface ChapterGps {
  id: string;
  bookId: string;
  chapterId: string;
  chapterTitle: string;
  coreQuestion: string;
  bookPosition: string;
  prerequisites: Array<{
    concept: string;
    whyNeeded: string;
    quickRefresh: string;
  }>;
  pitfalls: string[];
  readingStrategy: string;
  keyTakeawaysPreview: string[];
  createdAt: number;
}

export interface ThreeLayerBreakdown {
  intuitionAnalogy: string;
  hiddenPrerequisite: string;
  rigorousBreakdown: string;
  socraticCheckQuestion: string;
  keyTerms: string[];
}

export interface SocraticMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: number;
}

export interface RescueSession {
  id: string;
  bookId: string;
  bookTitle: string;
  chapterId: string;
  chapterTitle: string;
  excerpt: string;
  screenshotDataUrl?: string;
  userQuestion?: string;
  breakdown: ThreeLayerBreakdown;
  messages: SocraticMessage[];
  savedToCardId?: string;
  createdAt: number;
}

export interface FeynmanChallenge {
  id: string;
  bookId: string;
  bookTitle: string;
  chapterId: string;
  chapterTitle: string;
  promptType: 'feynman_explain' | 'scenario_transfer';
  question: string;
  hint: string;
  targetConcepts: string[];
  userAnswer?: string;
  evaluation?: FeynmanEvaluation;
  savedToCardId?: string;
  createdAt: number;
}

export interface FeynmanEvaluation {
  score: number; // 0 - 100
  suggestedRating: ReviewRating;
  accuratePoints: string[];
  blindSpots: string[];
  refinedModelAnswer: string;
  encouragement: string;
}

export type ReviewRating = 'again' | 'hard' | 'good' | 'easy';

export interface KnowledgeCard {
  id: string;
  bookId: string;
  bookTitle: string;
  chapterId: string;
  chapterTitle: string;
  sourceType: 'rescue' | 'feynman' | 'highlight' | 'manual';
  conceptTitle: string;
  rawExcerpt?: string;
  structuredNote: string;
  recallPrompt: string;
  referenceAnswer: string;
  tags: string[];
  // SM-2 scheduling fields
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  nextReviewAt: number;
  lastReviewedAt?: number;
  createdAt: number;
}

export type LLMProviderPreset = 'mock' | 'deepseek' | 'openai' | 'gemini' | 'ollama' | 'custom';

export interface LLMSettings {
  preset: LLMProviderPreset;
  baseUrl: string;
  apiKey: string;
  model: string;
  visionModel?: string;
}

export interface SyncSettings {
  githubToken: string;
  gistId: string;
  lastSyncedAt?: number;
  lastSyncSummary?: string;
}

export interface CompanionBackupBundle {
  version: 2;
  exportedAt: number;
  books: BookProfile[];
  gps: ChapterGps[];
  rescues: RescueSession[];
  challenges: FeynmanChallenge[];
  cards: KnowledgeCard[];
}

export type ExtensionMessage =
  | { type: 'GET_PAGE_CONTEXT' }
  | { type: 'START_REGION_SNIP' }
  | { type: 'REGION_SNIP_SELECTED'; rect: { x: number; y: number; width: number; height: number; dpr: number } }
  | { type: 'CAPTURE_VISIBLE_TAB' }
  | { type: 'SELECTION_CHANGED'; selectedText: string; bookTitle?: string; chapterTitle?: string }
  | { type: 'CONTEXT_MENU_EXPLAIN'; selectedText: string }
  | { type: 'SNIP_CAPTURED'; dataUrl: string; chapterTitle?: string; bookTitle?: string };
