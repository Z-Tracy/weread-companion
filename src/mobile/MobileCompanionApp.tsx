import { BookPlus, Check, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { compressImageToDataUrl } from '../shared/imageUtils';
import { storage } from '../shared/storage';
import type { BookProfile, PageContext } from '../shared/types';
import {
  createStableBookId,
  parseWeReadCopiedText,
} from '../shared/wereadShareParser';
import { SidePanelApp, type CompanionTab } from '../sidepanel/SidePanelApp';

const DEFAULT_STARTER_BOOK: BookProfile = {
  bookId: createStableBookId('数据密集型应用系统设计'),
  bookTitle: '数据密集型应用系统设计',
  author: 'Martin Kleppmann',
  currentChapterId: 'ch_ddia_9',
  currentChapterTitle: '第 9 章 · 一致性与共识',
  chapterExcerpt:
    '线性一致性的核心思想是让分布式多副本系统表现得好像只有一个数据副本，且所有读写操作都是原子的；可串行化则是多对象事务的隔离属性。',
  lastReadAt: Date.now(),
};

function makeChapterId(bookId: string, chapterTitle: string): string {
  return `${bookId}_${createStableBookId(chapterTitle)}`;
}

export function MobileCompanionApp() {
  const [books, setBooks] = useState<BookProfile[]>([DEFAULT_STARTER_BOOK]);
  const [activeBookId, setActiveBookId] = useState<string>(DEFAULT_STARTER_BOOK.bookId);

  const [initialTab, setInitialTab] = useState<CompanionTab | undefined>(undefined);
  const [incomingSelection, setIncomingSelection] = useState<string>('');
  const [incomingScreenshot, setIncomingScreenshot] = useState<string | undefined>(undefined);
  const [autoExplainNonce, setAutoExplainNonce] = useState<number>(0);

  const [showBookSheet, setShowBookSheet] = useState(false);
  const [newBookTitle, setNewBookTitle] = useState('');
  const [newBookChapter, setNewBookChapter] = useState('第 1 章 · 导论');
  const [editingChapter, setEditingChapter] = useState('');

  const ensureAndActivateBook = useCallback(
    async (bookTitle: string, chapterTitle?: string) => {
      const cleanTitle = bookTitle.trim();
      if (!cleanTitle) return;

      const list = await storage.listBooks();
      const existing = list.find(
        (b) => b.bookTitle.trim().toLowerCase() === cleanTitle.toLowerCase(),
      );
      const now = Date.now();

      if (existing) {
        const nextChapterTitle = chapterTitle?.trim() || existing.currentChapterTitle;
        const updated: BookProfile = {
          ...existing,
          currentChapterTitle: nextChapterTitle,
          currentChapterId: makeChapterId(existing.bookId, nextChapterTitle),
          lastReadAt: now,
        };
        await storage.saveBook(updated);
        const refreshed = await storage.listBooks();
        setBooks(refreshed);
        setActiveBookId(updated.bookId);
      } else {
        const bookId = createStableBookId(cleanTitle);
        const chTitle = chapterTitle?.trim() || '当前阅读章节';
        const created: BookProfile = {
          bookId,
          bookTitle: cleanTitle,
          currentChapterId: makeChapterId(bookId, chTitle),
          currentChapterTitle: chTitle,
          lastReadAt: now,
        };
        await storage.saveBook(created);
        const refreshed = await storage.listBooks();
        setBooks(refreshed);
        setActiveBookId(created.bookId);
      }
    },
    [],
  );

  const reloadShelf = useCallback(async () => {
    let list = await storage.listBooks();
    if (list.length === 0) {
      await storage.saveBook(DEFAULT_STARTER_BOOK);
      list = [DEFAULT_STARTER_BOOK];
    }
    setBooks(list);
    setActiveBookId((prev) =>
      list.some((b) => b.bookId === prev) ? prev : list[0].bookId,
    );
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function bootstrapMobileState() {
      let list = await storage.listBooks();
      if (list.length === 0) {
        await storage.saveBook(DEFAULT_STARTER_BOOK);
        list = [DEFAULT_STARTER_BOOK];
      }
      if (cancelled) return;
      setBooks(list);
      setActiveBookId(list[0].bookId);

      // Parse URL query & Android Share Target inbox
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab') as CompanionTab | null;
      const textParam = params.get('text') || '';
      const bookParam = params.get('book') || '';
      const chapterParam = params.get('chapter') || '';
      const autoParam = params.get('auto') === '1';
      const sharedFlag = params.get('shared') === '1';

      let combinedRawText = textParam;
      let sharedImageDataUrl: string | undefined;

      if (sharedFlag && 'caches' in window) {
        try {
          const inbox = await caches.open('zhimai-share-inbox');
          const metaRes = await inbox.match('./__share_inbox__/meta.json');
          if (metaRes) {
            const meta = (await metaRes.json()) as {
              title?: string;
              text?: string;
              url?: string;
            };
            const sharedText = [meta.text, meta.title].filter(Boolean).join('\n');
            if (sharedText && !combinedRawText) {
              combinedRawText = sharedText;
            }
            await inbox.delete('./__share_inbox__/meta.json');
          }
          const imgRes = await inbox.match('./__share_inbox__/image');
          if (imgRes) {
            const blob = await imgRes.blob();
            sharedImageDataUrl = await compressImageToDataUrl(blob, 1280, 0.82);
            await inbox.delete('./__share_inbox__/image');
          }
        } catch {
          // ignore cache read failures in restricted contexts
        }
      }

      if (cancelled) return;

      const parsed = parseWeReadCopiedText(combinedRawText);
      const resolvedBook = bookParam.trim() || parsed.detectedBookTitle;
      const resolvedChapter = chapterParam.trim() || parsed.detectedChapterTitle;

      if (resolvedBook) {
        await ensureAndActivateBook(resolvedBook, resolvedChapter);
      }

      if (parsed.cleanExcerpt) {
        setIncomingSelection(parsed.cleanExcerpt);
      }
      if (sharedImageDataUrl) {
        setIncomingScreenshot(sharedImageDataUrl);
      }

      if (tabParam && ['gps', 'rescue', 'output', 'cards'].includes(tabParam)) {
        setInitialTab(tabParam);
      } else if (parsed.cleanExcerpt || sharedImageDataUrl) {
        setInitialTab('rescue');
      }

      if (autoParam && (parsed.cleanExcerpt || sharedImageDataUrl)) {
        setAutoExplainNonce((n) => n + 1);
      }

      if (window.location.search) {
        window.history.replaceState({}, '', window.location.pathname);
      }
    }

    bootstrapMobileState();
    return () => {
      cancelled = true;
    };
  }, [ensureAndActivateBook]);

  const activeBook = useMemo(
    () => books.find((b) => b.bookId === activeBookId) ?? books[0] ?? DEFAULT_STARTER_BOOK,
    [books, activeBookId],
  );

  const pageContext: PageContext = useMemo(
    () => ({
      source: 'mobile',
      url: typeof window !== 'undefined' ? window.location.href : '',
      bookId: activeBook.bookId,
      bookTitle: activeBook.bookTitle,
      author: activeBook.author,
      chapterId: activeBook.currentChapterId,
      chapterTitle: activeBook.currentChapterTitle,
      toc: [],
      chapterExcerpt:
        activeBook.chapterExcerpt ||
        `《${activeBook.bookTitle}》 · ${activeBook.currentChapterTitle}`,
      selectedText: incomingSelection,
      highlights: [],
      capturedAt: activeBook.lastReadAt,
    }),
    [activeBook, incomingSelection],
  );

  const handleOpenBookSwitcher = () => {
    setEditingChapter(activeBook.currentChapterTitle);
    setShowBookSheet(true);
  };

  const handleSelectBook = async (book: BookProfile) => {
    const updated: BookProfile = { ...book, lastReadAt: Date.now() };
    await storage.saveBook(updated);
    await reloadShelf();
    setActiveBookId(book.bookId);
    setShowBookSheet(false);
  };

  const handleSaveChapterTitle = async () => {
    const clean = editingChapter.trim();
    if (!clean) return;
    const updated: BookProfile = {
      ...activeBook,
      currentChapterTitle: clean,
      currentChapterId: makeChapterId(activeBook.bookId, clean),
      lastReadAt: Date.now(),
    };
    await storage.saveBook(updated);
    await reloadShelf();
    setShowBookSheet(false);
  };

  const handleAddBook = async () => {
    const cleanTitle = newBookTitle.trim();
    if (!cleanTitle) return;
    await ensureAndActivateBook(cleanTitle, newBookChapter.trim() || '第 1 章 · 导论');
    setNewBookTitle('');
    setNewBookChapter('第 1 章 · 导论');
    setShowBookSheet(false);
  };

  const handleDeleteBook = async (bookId: string) => {
    if (books.length <= 1) return;
    await storage.deleteBook(bookId);
    await reloadShelf();
  };

  return (
    <div className="mobile-root-frame">
      <SidePanelApp
        mode="mobile"
        initialTab={initialTab}
        autoExplainNonce={autoExplainNonce}
        externalContext={pageContext}
        externalSelection={incomingSelection}
        externalScreenshot={incomingScreenshot}
        onClearExternalScreenshot={() => setIncomingScreenshot(undefined)}
        onOpenBookSwitcher={handleOpenBookSwitcher}
        onDetectedBook={(bookTitle, chTitle) => {
          ensureAndActivateBook(bookTitle, chTitle);
        }}
        onDataSynced={reloadShelf}
      />

      {showBookSheet && (
        <div
          className="mobile-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="切换在读书籍与章节"
          onClick={() => setShowBookSheet(false)}
        >
          <div className="mobile-sheet" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '12px',
              }}
            >
              <strong style={{ fontSize: '14px' }}>书架与当前阅读章节</strong>
              <button
                id="btn-close-book-sheet"
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setShowBookSheet(false)}
              >
                <X size={16} />
              </button>
            </div>

            {/* Edit Current Chapter */}
            <div
              style={{
                padding: '10px',
                borderRadius: 'var(--radius-sm)',
                backgroundColor: 'var(--bg-subtle)',
                marginBottom: '12px',
              }}
            >
              <label htmlFor="edit-current-chapter-input" className="field-label">
                修改《{activeBook.bookTitle}》当前阅读章节
              </label>
              <div style={{ display: 'flex', gap: '6px' }}>
                <input
                  id="edit-current-chapter-input"
                  type="text"
                  className="input-control"
                  value={editingChapter}
                  onChange={(e) => setEditingChapter(e.target.value)}
                />
                <button
                  id="btn-save-chapter-title"
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleSaveChapterTitle}
                >
                  <Check size={14} />
                  更新
                </button>
              </div>
            </div>

            {/* Book Shelf List */}
            <div className="section-eyebrow">
              <span>切换书籍 ({books.length})</span>
            </div>
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
                maxHeight: '200px',
                overflowY: 'auto',
                marginBottom: '12px',
              }}
            >
              {books.map((book) => {
                const isActive = book.bookId === activeBook.bookId;
                return (
                  <div
                    key={book.bookId}
                    className="book-shelf-row"
                    data-active={isActive ? 'true' : 'false'}
                  >
                    <button
                      type="button"
                      className="book-shelf-pick"
                      onClick={() => handleSelectBook(book)}
                    >
                      <div style={{ fontWeight: 600, fontSize: '13.5px' }}>
                        {book.bookTitle}
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                        {book.currentChapterTitle}
                      </div>
                    </button>
                    {books.length > 1 && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => handleDeleteBook(book.bookId)}
                        title="移除本书"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Add New Book */}
            <div
              style={{
                paddingTop: '10px',
                borderTop: '1px solid var(--border-hairline)',
              }}
            >
              <div className="section-eyebrow">
                <span>添加一本新在读书籍</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <input
                  id="input-new-book-title"
                  type="text"
                  className="input-control"
                  placeholder="书名（如：深入理解计算机系统）"
                  value={newBookTitle}
                  onChange={(e) => setNewBookTitle(e.target.value)}
                />
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    id="input-new-book-chapter"
                    type="text"
                    className="input-control"
                    placeholder="当前章节（如：第 3 章）"
                    value={newBookChapter}
                    onChange={(e) => setNewBookChapter(e.target.value)}
                  />
                  <button
                    id="btn-add-mobile-book"
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ flexShrink: 0 }}
                    disabled={!newBookTitle.trim()}
                    onClick={handleAddBook}
                  >
                    <BookPlus size={14} />
                    添加并切换
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
